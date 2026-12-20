import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { PRICING_DATA, SITE_CONFIG } from '../../src/lib/site/site-data'
import { TRIAL_REGULAR_PRICE } from '../../src/lib/constants/pricing'

/**
 * PR #30（AEO/SEO監査対応）の回帰・整合性テスト
 * - 体験申込の認知経路項目と保存処理が既存申込フローを壊さないこと
 * - 現行料金・入会条件との一致（旧料金が残っていないこと）
 * - PR #32 の記事可読性・関連記事・サムネイル改善が維持されていること
 */

// route.ts と同等の結合ロジック検証用ヘルパー
function buildTrialBookingNotesAndChannel(payload: {
    referrerName?: string
    discoveryChannel?: string
    discoveryChannelDetail?: string
    channel?: string
    notes?: string
}) {
    const referrer = (payload.referrerName || '').trim()
    const referrerNote = referrer
        ? `【ご紹介者様】${referrer} 様（お友達紹介キャンペーン対象: 特別価格3,500円）`
        : ''
    const discoveryChannel = (payload.discoveryChannel || '').trim()
    const discoveryDetail = (payload.discoveryChannelDetail || '').trim()
    const discoveryNote =
        discoveryChannel || discoveryDetail
            ? `【知ったきっかけ】${discoveryChannel || '未選択'}${discoveryDetail ? `（${discoveryDetail}）` : ''}`
            : ''
    const combinedNotes = [referrerNote, discoveryNote, payload.notes].filter(Boolean).join('\n\n') || null
    const sheetChannel = referrer ? 'ご紹介' : discoveryChannel || payload.channel || 'WEB申込'
    const searchIntent = discoveryDetail || discoveryChannel || payload.notes || ''
    const ga4DiscoveryChannel = discoveryChannel || '未選択'

    return { combinedNotes, sheetChannel, searchIntent, ga4DiscoveryChannel }
}

function runTests() {
    const rootDir = process.cwd()

    // 1. 体験申込の認知経路保存ロジック（既存フローとの互換性検証）
    // 1-a. 認知経路未選択（既存フローそのまま）
    const existingFlow = buildTrialBookingNotesAndChannel({
        notes: 'クロールの息継ぎを直したいです（テスト太郎・会員番号0035）',
    })
    assert.equal(existingFlow.combinedNotes, 'クロールの息継ぎを直したいです（テスト太郎・会員番号0035）')
    assert.equal(existingFlow.sheetChannel, 'WEB申込')
    assert.equal(existingFlow.searchIntent, 'クロールの息継ぎを直したいです（テスト太郎・会員番号0035）')
    assert.equal(existingFlow.ga4DiscoveryChannel, '未選択')

    // 1-b. 認知経路＋備考すべて未入力
    const emptyFlow = buildTrialBookingNotesAndChannel({})
    assert.equal(emptyFlow.combinedNotes, null)
    assert.equal(emptyFlow.sheetChannel, 'WEB申込')
    assert.equal(emptyFlow.searchIntent, '')
    assert.equal(emptyFlow.ga4DiscoveryChannel, '未選択')

    // 1-c. AI検索選択＋詳細あり
    const aiSearchFlow = buildTrialBookingNotesAndChannel({
        discoveryChannel: 'ChatGPT・GeminiなどのAI検索',
        discoveryChannelDetail: 'ChatGPTで東京 水泳 個人レッスンと検索',
        notes: '水恐怖症を克服したい',
    })
    assert.equal(
        aiSearchFlow.combinedNotes,
        '【知ったきっかけ】ChatGPT・GeminiなどのAI検索（ChatGPTで東京 水泳 個人レッスンと検索）\n\n水恐怖症を克服したい'
    )
    assert.equal(aiSearchFlow.sheetChannel, 'ChatGPT・GeminiなどのAI検索')
    assert.equal(aiSearchFlow.searchIntent, 'ChatGPTで東京 水泳 個人レッスンと検索')
    assert.equal(aiSearchFlow.ga4DiscoveryChannel, 'ChatGPT・GeminiなどのAI検索')

    // 1-d. 紹介者あり＋認知経路あり（紹介者優先・備考結合が壊れないこと）
    const referralFlow = buildTrialBookingNotesAndChannel({
        referrerName: 'テスト 太郎',
        discoveryChannel: '知人・お友達の紹介',
        notes: '土日午前希望',
    })
    assert.ok(referralFlow.combinedNotes?.includes('【ご紹介者様】テスト 太郎 様'))
    assert.ok(referralFlow.combinedNotes?.includes('【知ったきっかけ】知人・お友達の紹介'))
    assert.ok(referralFlow.combinedNotes?.includes('土日午前希望'))
    assert.equal(referralFlow.sheetChannel, 'ご紹介')

    // 2. 体験フォームとAPIルートに必要実装があり、DB新カラムを追加していないこと
    const trialPageSrc = fs.readFileSync(path.join(rootDir, 'src/app/trial/page.tsx'), 'utf8')
    const trialApiSrc = fs.readFileSync(path.join(rootDir, 'src/app/api/trial-booking/route.ts'), 'utf8')
    assert.ok(trialPageSrc.includes('DISCOVERY_CHANNEL_OPTIONS'), '認知経路の選択肢定義があること')
    assert.ok(trialPageSrc.includes('ChatGPT・GeminiなどのAI検索'), 'AI検索選択肢が含まれること')
    assert.ok(trialPageSrc.includes('discoveryChannel: formData.discoveryChannel'), '送信ペイロードにdiscoveryChannelがあること')
    assert.ok(trialApiSrc.includes('const discoveryChannel = (payload.discoveryChannel || "").trim();'), 'API側でdiscoveryChannelを受け取ること')
    assert.ok(trialApiSrc.includes('discovery_channel: discoveryChannel || \'未選択\''), 'GA4 MPへdiscovery_channelを送ること')
    assert.equal(trialApiSrc.includes('discovery_channel: discoveryChannel,\n'), false, 'DBテーブルに未定義カラムを直接insertしないこと')

    // 3. 現行料金・入会条件の一致確認
    assert.equal(TRIAL_REGULAR_PRICE, 6000)
    assert.equal(PRICING_DATA.trial.price, 6000)
    assert.equal(PRICING_DATA.trial.durationMinutes, 60)
    assert.equal(SITE_CONFIG.trialPrice, 6000)
    assert.equal(PRICING_DATA.spotSystemFeeYearly, 3300)

    const monthly60x4 = PRICING_DATA.monthlyPlans.find((p) => p.id === 'monthly-60-4')
    const monthly60x2 = PRICING_DATA.monthlyPlans.find((p) => p.id === 'monthly-60-2')
    const monthly90x2 = PRICING_DATA.monthlyPlans.find((p) => p.id === 'monthly-90-2')
    assert.equal(monthly60x4?.monthlyPrice, 36000)
    assert.equal(monthly60x2?.monthlyPrice, 19000)
    assert.equal(monthly90x2?.monthlyPrice, 27000)

    const enrollmentFormSrc = fs.readFileSync(path.join(rootDir, 'src/components/forms/EnrollmentForm.tsx'), 'utf8')
    assert.equal(enrollmentFormSrc.includes('8,500円/回'), false, 'EnrollmentFormに旧単価8,500円/回が残っていないこと')
    assert.equal(enrollmentFormSrc.includes('8,700円/回'), false, 'EnrollmentFormに旧単価8,700円/回が残っていないこと')
    assert.equal(enrollmentFormSrc.includes('最大4回分'), false, 'EnrollmentFormに旧補講回数(最大4回分)が残っていないこと')

    const withdrawalFormSrc = fs.readFileSync(path.join(rootDir, 'src/components/forms/WithdrawalForm.tsx'), 'utf8')
    assert.equal(withdrawalFormSrc.includes('17,400円'), false, 'WithdrawalFormに旧月額17,400円が残っていないこと')
    assert.ok(withdrawalFormSrc.includes('19,000円'), 'WithdrawalFormに現行月額19,000円が設定されていること')

    // 4. PR #32 の記事可読性・関連記事・サムネイル改善と PR #30 の大人記事バナー除外が共存していること
    const articlePageSrc = fs.readFileSync(path.join(rootDir, 'src/app/site/articles/[slug]/page.tsx'), 'utf8')
    assert.ok(articlePageSrc.includes('prepareArticleForReading('), 'PR #32 の記事可読性整形が維持されていること')
    assert.ok(articlePageSrc.includes('selectRelatedArticles('), 'PR #32 の関連記事選定が維持されていること')
    assert.ok(articlePageSrc.includes('<ArticleToc '), 'PR #32 の目次コンポーネントが維持されていること')
    assert.ok(articlePageSrc.includes('<ReadingProgressBar />'), 'PR #32 の読了プログレスバーが維持されていること')
    assert.ok(articlePageSrc.includes('!isAdultRelatedArticle'), 'PR #30 のadult記事英語水泳バナー除外が維持されていること')

    console.log('✅ All PR #30 trial-discovery-channel, pricing & PR #32 coexistence tests passed!')
}

runTests()
