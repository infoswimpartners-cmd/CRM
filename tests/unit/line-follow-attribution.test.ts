import assert from 'node:assert/strict'
import {
    AREA_PROMPT_CHOICES,
    LineClickLog,
    buildAreaPromptMessage,
    buildAreaSelectedReplyMessage,
    convertVercelRegionToJapanese,
    deduplicateClickCandidates,
    extractPagePathFromReferer,
    formatVercelIpCity,
    inferAreaFromPagePath,
    inferAreaFromText,
    isAllowedLineTargetUrl,
    parseAreaSelectionPostback,
    resolveAttributionFromCandidates,
} from '../../src/lib/line-follow-attribution'

function makeClick(overrides: Partial<LineClickLog> = {}): LineClickLog {
    return {
        id: 'click-1',
        created_at: '2026-12-19T14:00:00.000Z',
        cta_type: 'apply',
        cta_position: 'hero',
        page_path: '/personal_swim/shinagawa',
        page_url: 'https://swim-partners.com/personal_swim/shinagawa',
        button_label: null,
        page_area: '品川区',
        ip_country: 'JP',
        ip_region: '13',
        ip_city: 'Shinagawa',
        utm_source: null,
        utm_medium: null,
        utm_campaign: null,
        user_agent: 'Mozilla/5.0',
        matched_line_user_id: null,
        matched_at: null,
        metadata: {},
        ...overrides,
    }
}

function runTests() {
    // 1. convertVercelRegionToJapanese
    assert.equal(convertVercelRegionToJapanese('13', 'JP'), '東京都')
    assert.equal(convertVercelRegionToJapanese('14', 'JP'), '神奈川県')
    assert.equal(convertVercelRegionToJapanese('11', 'JP'), '埼玉県')
    assert.equal(convertVercelRegionToJapanese('12', 'JP'), '千葉県')
    assert.equal(convertVercelRegionToJapanese('01', 'JP'), '北海道')
    assert.equal(convertVercelRegionToJapanese('1', 'JP'), '北海道')
    assert.equal(convertVercelRegionToJapanese('JP-13', 'JP'), '東京都')
    assert.equal(convertVercelRegionToJapanese('Tokyo', 'JP'), '東京都')
    assert.equal(convertVercelRegionToJapanese('Kanagawa', 'JP'), '神奈川県')
    assert.equal(convertVercelRegionToJapanese('Saitama', null), '埼玉県')
    assert.equal(convertVercelRegionToJapanese('Chiba', undefined), '千葉県')
    assert.equal(convertVercelRegionToJapanese('CA', 'US'), 'US (CA)')
    assert.equal(convertVercelRegionToJapanese(null, 'JP'), null)
    assert.equal(convertVercelRegionToJapanese('', 'JP'), null)

    // 2. formatVercelIpCity
    assert.equal(formatVercelIpCity('Shinagawa'), '品川区付近')
    assert.equal(formatVercelIpCity('Yokohama'), '横浜市付近')
    assert.equal(formatVercelIpCity('Minato%20City'), '港区付近')
    assert.equal(formatVercelIpCity('UnknownTown'), 'UnknownTown付近')
    assert.equal(formatVercelIpCity('%E0%A4%A'), '%E0%A4%A付近') // 不正なエンコードでも例外を出さない
    assert.equal(formatVercelIpCity(null), null)
    assert.equal(formatVercelIpCity('   '), null)

    // 3. inferAreaFromPagePath
    assert.equal(inferAreaFromPagePath('/personal_swim/shinagawa'), '品川区')
    assert.equal(inferAreaFromPagePath('/meguro'), '目黒区')
    assert.equal(inferAreaFromPagePath('/yokohama-swim'), '横浜市')
    assert.equal(inferAreaFromPagePath('https://swim-partners.com/area/setagaya?foo=1'), '世田谷区')
    assert.equal(inferAreaFromPagePath('/trial'), null)
    assert.equal(inferAreaFromPagePath(null), null)

    // 4. extractPagePathFromReferer
    assert.equal(
        extractPagePathFromReferer('https://swim-partners.com/personal_swim/meguro?utm=abc'),
        '/personal_swim/meguro'
    )
    assert.equal(extractPagePathFromReferer('invalid-url'), null)
    assert.equal(extractPagePathFromReferer(null), null)

    // 5. deduplicateClickCandidates（30秒以内の同一クリック連打を1件にまとめる）
    const baseMs = new Date('2026-12-19T14:00:00.000Z').getTime()
    const dup1 = makeClick({ id: 'c1', created_at: new Date(baseMs).toISOString() })
    const dup2 = makeClick({ id: 'c2', created_at: new Date(baseMs + 10_000).toISOString() })
    const otherBtn = makeClick({
        id: 'c3',
        cta_position: 'sticky',
        created_at: new Date(baseMs + 12_000).toISOString(),
    })
    const deduped = deduplicateClickCandidates([dup1, dup2, otherBtn])
    assert.equal(deduped.length, 2, '同一ボタン連打はまとまり、別ボタンは残ること')
    assert.equal(deduped[0].id, 'c3', '新しい順で先頭に来ること')
    assert.equal(deduped[1].id, 'c2', '重複のうち最新レコードが残ること')

    // 6. resolveAttributionFromCandidates
    const nowMs = baseMs + 60_000 // 1分後
    // 6-1. 0件 → none
    const noneRes = resolveAttributionFromCandidates([], nowMs, 5)
    assert.equal(noneRes.matched, false)
    assert.equal(noneRes.confidence, 'none')
    assert.equal(noneRes.click, null)
    assert.equal(noneRes.candidateCount, 0)
    assert.equal(noneRes.areaSource, 'none')

    // 6-2. 1件 → high & ページ由来＋IP推定エリアの合成表示
    const highRes = resolveAttributionFromCandidates([dup1], nowMs, 5)
    assert.equal(highRes.matched, true)
    assert.equal(highRes.confidence, 'high')
    assert.equal(highRes.candidateCount, 1)
    assert.equal(highRes.areaSource, 'both')
    assert.equal(highRes.estimatedArea, '品川区（ページ由来） / IP推定: 東京都 品川区付近')
    assert.match(highRes.sourceSummary, /\/personal_swim\/shinagawa/)
    assert.match(highRes.sourceSummary, /ファーストビュー\(hero\)/)
    assert.match(highRes.sourceSummary, /種別:申込/)

    // 6-3. 5分超えは対象外
    const expiredClick = makeClick({
        id: 'old',
        created_at: new Date(nowMs - 6 * 60_000).toISOString(),
    })
    const expiredRes = resolveAttributionFromCandidates([expiredClick], nowMs, 5)
    assert.equal(expiredRes.matched, false)
    assert.equal(expiredRes.confidence, 'none')

    // 6-4. 既マッチは対象外
    const alreadyMatched = makeClick({
        id: 'matched',
        matched_line_user_id: 'U123456',
        matched_at: new Date(nowMs - 10_000).toISOString(),
    })
    const matchedRes = resolveAttributionFromCandidates([alreadyMatched], nowMs, 5)
    assert.equal(matchedRes.matched, false)

    // 6-5. 別ページ2件 → ambiguous & candidateCount: 2
    const anotherPageClick = makeClick({
        id: 'c-meguro',
        page_path: '/personal_swim/meguro',
        page_area: '目黒区',
        ip_city: 'Meguro',
        created_at: new Date(baseMs + 5_000).toISOString(),
    })
    const ambRes = resolveAttributionFromCandidates([dup1, anotherPageClick], nowMs, 5)
    assert.equal(ambRes.matched, true)
    assert.equal(ambRes.confidence, 'ambiguous')
    assert.equal(ambRes.candidateCount, 2)
    assert.match(ambRes.sourceSummary, /計2件/)

    // 6-6. IPのみ（ページ由来エリアなし）& 「東京都 東京付近」冗長表現の抑制
    const ipOnlyClick = makeClick({
        id: 'ip-only',
        page_path: '/trial',
        page_area: null,
        ip_region: '13',
        ip_city: 'Tokyo',
    })
    const ipOnlyRes = resolveAttributionFromCandidates([ipOnlyClick], nowMs, 5)
    assert.equal(ipOnlyRes.areaSource, 'ip')
    assert.equal(ipOnlyRes.estimatedArea, 'IP推定: 東京都')

    // 7. buildAreaPromptMessage & QuickReply 制約チェック
    const promptMsg = buildAreaPromptMessage('テスト太郎')
    assert.equal(promptMsg.type, 'text')
    assert.match(promptMsg.text, /テスト太郎 様/)
    assert.ok(promptMsg.quickReply && Array.isArray(promptMsg.quickReply.items))
    assert.ok(promptMsg.quickReply.items.length > 0 && promptMsg.quickReply.items.length <= 13, 'QuickReplyは1〜13項目以内であること')
    assert.equal(promptMsg.quickReply.items.length, AREA_PROMPT_CHOICES.length)

    for (const item of promptMsg.quickReply.items) {
        assert.equal(item.type, 'action')
        assert.equal(item.action.type, 'postback')
        assert.ok(
            item.action.label.length > 0 && item.action.label.length <= 20,
            `QuickReply label が20文字以内であること: "${item.action.label}" (${item.action.label.length}文字)`
        )
        const parsed = parseAreaSelectionPostback(item.action.data)
        assert.equal(parsed.isAreaSelection, true)
        assert.ok(parsed.area && parsed.area.length > 0)
    }

    // 8. parseAreaSelectionPostback（正常系・無関係・空文字）
    assert.deepEqual(
        parseAreaSelectionPostback('action=select_area&area=%E5%9F%BC%E7%8E%89%E7%9C%8C'),
        { isAreaSelection: true, area: '埼玉県' }
    )
    assert.deepEqual(
        parseAreaSelectionPostback('action=other&foo=bar'),
        { isAreaSelection: false, area: null }
    )
    assert.deepEqual(
        parseAreaSelectionPostback(''),
        { isAreaSelection: false, area: null }
    )
    assert.deepEqual(
        parseAreaSelectionPostback(null),
        { isAreaSelection: false, area: null }
    )

    // 9. buildAreaSelectedReplyMessage
    const replyMsg = buildAreaSelectedReplyMessage('埼玉県', 'https://liff.line.me/example')
    assert.equal(replyMsg.type, 'text')
    assert.match(replyMsg.text, /埼玉県/)
    assert.match(replyMsg.text, /https:\/\/liff\.line\.me\/example/)

    // 10. isAllowedLineTargetUrl
    assert.equal(isAllowedLineTargetUrl('https://lin.ee/Va5wa9s'), true)
    assert.equal(isAllowedLineTargetUrl('https://line.me/R/ti/p/@607ekntf'), true)
    assert.equal(isAllowedLineTargetUrl('https://liff.line.me/2009159689-dWjvcfS7'), true)
    assert.equal(isAllowedLineTargetUrl('https://evil.example.com/?next=https://lin.ee/abc'), false)
    assert.equal(isAllowedLineTargetUrl('javascript:alert(1)'), false)
    assert.equal(isAllowedLineTargetUrl(''), false)
    assert.equal(isAllowedLineTargetUrl(null), false)

    // 11. inferAreaFromText
    assert.equal(inferAreaFromText('品川区の水泳個人レッスン｜スイムパートナーズ'), '品川区')
    assert.equal(inferAreaFromText('東京都横浜市の出張プール指導'), '横浜市') // 市区を都道府県より優先
    assert.equal(inferAreaFromText('浦和エリアのお子様水泳指導'), 'さいたま市（浦和）')
    assert.equal(inferAreaFromText('神奈川県のスイミングコーチ'), '神奈川県')
    assert.equal(inferAreaFromText('大阪府の出張水泳個人レッスン'), '大阪府')
    assert.equal(inferAreaFromText('大阪市の公営プール個人指導'), '大阪市')
    assert.equal(inferAreaFromText('水泳個人レッスン公式サイト'), null)
    assert.equal(inferAreaFromText(null), null)

    // 12. 大阪エリア対応確認（IP都市・パス・cases種別）
    assert.equal(formatVercelIpCity('Osaka'), '大阪市付近')
    assert.equal(inferAreaFromPagePath('/personal_swim/osaka'), '大阪府')
    const casesClick = makeClick({
        id: 'c-osaka-cases',
        cta_type: 'cases',
        page_path: '/personal_swim/osaka',
        page_area: '大阪府',
        ip_region: '27',
        ip_city: 'Osaka',
    })
    const casesRes = resolveAttributionFromCandidates([casesClick], nowMs, 5)
    assert.equal(casesRes.estimatedArea, '大阪府（ページ由来） / IP推定: 大阪府 大阪市付近')
    assert.match(casesRes.sourceSummary, /種別:事例・相談/)

    console.log('✅ All line-follow-attribution unit tests passed!')
}

runTests()
