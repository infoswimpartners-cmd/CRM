import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    containsConcretePoolName,
    containsFalseVideoClaims,
    getAllAreaStaticParams,
    getAreaBySlugOrId,
    getOfficialMunicipalityNames,
} from '../../src/lib/area-seo-audit';
import {
    CANCEL_DEADLINE_LABEL,
    CHUO_CAMPAIGN_ID,
    CHUO_KOTO_AREA_STRENGTHS,
    CHUO_KOTO_LINE_BROADCAST_PRESET,
    CHUO_MAJOR_STATIONS,
    CHUO_QUICK_STATION_OPTIONS,
    KOTO_CAMPAIGN_ID,
    KOTO_MAJOR_STATIONS,
    KOTO_QUICK_STATION_OPTIONS,
    TRIAL_REGULAR_PRICE,
    buildChuoKotoLineBroadcastTrialUrl,
    buildChuoKotoTrialUrl,
} from '../../src/lib/campaigns/chuo-koto-campaign';
import {
    TEST_TARO_LINE_USER_ID,
    TEST_TARO_STUDENT_NAME,
    TEST_TARO_STUDENT_NUMBER,
    assertTestPreviewSecurityGuard,
    matchesMarketingTargetAreas,
    renderLineMessage,
    resolveMarketingArea,
} from '../../src/lib/line-marketing-service';
import { suggestCandidateLocations } from '../../src/lib/location-matcher';

function runTests() {
    // 1. 中央区・江東区エリアマスタ＆静的生成パラメータ検証
    const chuoArea = getAreaBySlugOrId('chuo');
    const kotoArea = getAreaBySlugOrId('koto');
    assert.ok(chuoArea, '中央区エリア（chuo）が取得できること');
    assert.ok(kotoArea, '江東区エリア（koto）が取得できること');
    assert.equal(chuoArea.dedicatedLpPath, '/personal_swim/chuo');
    assert.equal(kotoArea.dedicatedLpPath, '/personal_swim/koto');
    assert.deepEqual(getOfficialMunicipalityNames(chuoArea), ['東京都中央区']);
    assert.deepEqual(getOfficialMunicipalityNames(kotoArea), ['東京都江東区']);

    const staticParams = getAllAreaStaticParams();
    assert.ok(staticParams.some((p) => p.area === 'chuo'), 'chuoがgenerateStaticParamsに含まれること');
    assert.ok(staticParams.some((p) => p.area === 'koto'), 'kotoがgenerateStaticParamsに含まれること');

    // 2. URL生成＆SSoT料金・締切基準検証
    assert.equal(TRIAL_REGULAR_PRICE, 6000);
    assert.ok(CANCEL_DEADLINE_LABEL.includes('前日12:00'));

    const chuoUrl = buildChuoKotoTrialUrl('chuo', {
        station: '勝どき駅',
        content: 'station_chip',
    });
    const parsedChuoUrl = new URL(`https://example.com${chuoUrl}`);
    assert.equal(parsedChuoUrl.pathname, '/trial');
    assert.equal(parsedChuoUrl.searchParams.get('area'), 'chuo');
    assert.equal(parsedChuoUrl.searchParams.get('station'), '勝どき駅');
    assert.equal(parsedChuoUrl.searchParams.get('campaign'), CHUO_CAMPAIGN_ID);
    assert.equal(parsedChuoUrl.searchParams.get('utm_campaign'), CHUO_CAMPAIGN_ID);

    const kotoUrl = buildChuoKotoTrialUrl('koto', {
        station: '豊洲駅',
        content: 'station_chip',
    });
    const parsedKotoUrl = new URL(`https://example.com${kotoUrl}`);
    assert.equal(parsedKotoUrl.searchParams.get('area'), 'koto');
    assert.equal(parsedKotoUrl.searchParams.get('station'), '豊洲駅');
    assert.equal(parsedKotoUrl.searchParams.get('campaign'), KOTO_CAMPAIGN_ID);

    const lineBroadcastUrl = buildChuoKotoLineBroadcastTrialUrl('chuo', 'https://member.swim-partners.com');
    const parsedLineUrl = new URL(lineBroadcastUrl);
    assert.equal(parsedLineUrl.origin, 'https://member.swim-partners.com');
    assert.equal(parsedLineUrl.searchParams.get('area'), 'chuo');
    assert.equal(parsedLineUrl.searchParams.get('utm_source'), 'line');
    assert.equal(parsedLineUrl.searchParams.get('utm_medium'), 'broadcast');
    assert.equal(parsedLineUrl.searchParams.get('utm_campaign'), CHUO_CAMPAIGN_ID);

    // 3. 公開画面・公開文面コンプライアンス検証（具体プール名ゼロ・虚偽動画訴求ゼロ）
    const areaTexts = [chuoArea, kotoArea].flatMap((area) => [
        { label: `${area.slug}:areaName`, text: area.areaName },
        { label: `${area.slug}:diagnosisSummary`, text: area.diagnosisSummary },
        { label: `${area.slug}:actionAdvice`, text: area.actionAdvice },
        ...area.nearestStations.flatMap((s, i) => [
            { label: `${area.slug}:station[${i}]`, text: `${s.stationName} ${s.lineInfo} ${s.areaNote} ${s.targetHint}` },
        ]),
        ...area.majorFacilities.flatMap((f, i) => [
            { label: `${area.slug}:facility[${i}]`, text: `${f.name} ${f.address} ${f.poolSpecs} ${f.features}` },
        ]),
    ]);

    const bandPath = path.resolve(
        __dirname,
        '../../src/components/personal-swim/ChuoKotoCampaignSections.tsx'
    );

    const publicTextsToCheck: { label: string; text: string }[] = [
        ...areaTexts,
        { label: 'chuoHeadlineSummary', text: CHUO_KOTO_AREA_STRENGTHS.chuoHeadlineSummary },
        { label: 'kotoHeadlineSummary', text: CHUO_KOTO_AREA_STRENGTHS.kotoHeadlineSummary },
        ...CHUO_MAJOR_STATIONS.map((s) => ({ label: `chuo_station:${s}`, text: s })),
        ...KOTO_MAJOR_STATIONS.map((s) => ({ label: `koto_station:${s}`, text: s })),
        ...[...CHUO_QUICK_STATION_OPTIONS, ...KOTO_QUICK_STATION_OPTIONS].flatMap((o) => [
            { label: `quick_label:${o.label}`, text: o.label },
            { label: `quick_value:${o.stationValue}`, text: o.stationValue },
            { label: `quick_note:${o.note}`, text: o.note },
        ]),
        { label: 'preset_title', text: CHUO_KOTO_LINE_BROADCAST_PRESET.title },
        { label: 'preset_body', text: CHUO_KOTO_LINE_BROADCAST_PRESET.body },
        { label: 'ChuoKotoCampaignSections.tsx', text: fs.readFileSync(bandPath, 'utf-8') },
    ];

    for (const item of publicTextsToCheck) {
        const concretePools = containsConcretePoolName(item.text);
        assert.deepEqual(
            concretePools,
            [],
            `${item.label} に具体的な公営プール施設名が含まれないこと（検出: ${concretePools.join(', ')}）`
        );
        const videoClaims = containsFalseVideoClaims(item.text);
        assert.deepEqual(
            videoClaims,
            [],
            `${item.label} に事実と異なる動画訴求が含まれないこと（検出: ${videoClaims.join(', ')}）`
        );
    }

    // 4. 内部CRM施設マッチング検証（晴海西小学校の誤字修正含む）
    const masterFacilities = [
        '城東小学校',
        '中央区立総合スポーツセンター',
        '日本橋小学校',
        '晴海西小学校',
        '有明スポーツセンター',
        '深川北スポーツセンター',
        '江東区スポーツ会館',
        '東京アクアティクスセンター',
        'BumB東京スポーツ文化館',
    ];

    for (const station of ['勝どき駅', '晴海フラッグ', '月島駅', '築地']) {
        const matched = suggestCandidateLocations(station, masterFacilities);
        assert.ok(
            matched.includes('晴海西小学校') && matched.includes('中央区立総合スポーツセンター'),
            `${station} で湾岸中央区施設（晴海西小学校含む）が候補に返ること（実際: ${matched}）`
        );
        assert.ok(!matched.includes('晴美西小学校'), '誤字「晴美西小学校」が混入しないこと');
    }

    for (const station of ['水天宮前駅', '人形町', '日本橋', '銀座']) {
        const matched = suggestCandidateLocations(station, masterFacilities);
        assert.ok(
            matched.includes('中央区立総合スポーツセンター') && matched.includes('日本橋小学校'),
            `${station} で中央区施設（日本橋・総合スポーツセンター）が候補に返ること（実際: ${matched}）`
        );
        assert.ok(!matched.includes('晴美西小学校'), '誤字「晴美西小学校」が混入しないこと');
    }

    for (const station of ['豊洲駅', '有明', '東雲', '門前仲町', '清澄白河', '木場', '東陽町', '亀戸', '住吉']) {
        const matched = suggestCandidateLocations(station, masterFacilities);
        assert.ok(
            matched.includes('有明スポーツセンター') && matched.includes('深川北スポーツセンター'),
            `${station} で江東区施設が候補に返ること（実際: ${matched}）`
        );
    }

    // 5. LINEセグメント抽出＆テスト太郎（0035）テスト送信展開検証
    assert.doesNotThrow(() => {
        assertTestPreviewSecurityGuard({
            deliveryType: 'test_preview',
            isTestPreview: true,
            lineUserId: TEST_TARO_LINE_USER_ID,
            studentNumber: TEST_TARO_STUDENT_NUMBER,
            studentName: TEST_TARO_STUDENT_NAME,
        });
    });

    const renderedPreset = renderLineMessage(CHUO_KOTO_LINE_BROADCAST_PRESET.body, {
        name: TEST_TARO_STUDENT_NAME,
        student_number: TEST_TARO_STUDENT_NUMBER,
        area: '東京都 (中央区・江東区)',
        trial_url: lineBroadcastUrl,
    });
    assert.ok(renderedPreset.includes(`${TEST_TARO_STUDENT_NAME} 様`));
    assert.ok(!renderedPreset.includes('{{') && !renderedPreset.includes('}}'));
    assert.ok(renderedPreset.includes('area=chuo'));
    assert.ok(renderedPreset.includes('6,000円'));
    assert.deepEqual(containsConcretePoolName(renderedPreset), []);

    const chuoKeywords = [
        '勝どき駅',
        '晴海西小学校',
        '月島',
        '日本橋',
        '水天宮前',
        '人形町',
        '銀座',
        '築地',
        '八丁堀',
        '茅場町',
    ];
    for (const loc of chuoKeywords) {
        const info = resolveMarketingArea(loc);
        assert.equal(info.subAreaName, '中央区', `拠点 "${loc}" が中央区に解決されること`);
        assert.equal(
            matchesMarketingTargetAreas(info, loc, ['中央区・江東区']),
            true,
            `拠点 "${loc}" が「中央区・江東区」フィルタに一致すること`
        );
    }

    const kotoKeywords = [
        '豊洲駅',
        '有明スポーツセンター',
        '東雲',
        '門前仲町',
        '清澄白河',
        '木場',
        '東陽町',
        '亀戸',
        '辰巳',
        '越中島',
        '森下',
        '住吉',
        '深川北スポーツセンター',
    ];
    for (const loc of kotoKeywords) {
        const info = resolveMarketingArea(loc);
        assert.equal(info.subAreaName, '江東区', `拠点 "${loc}" が江東区に解決されること`);
        assert.equal(
            matchesMarketingTargetAreas(info, loc, ['中央区・江東区']),
            true,
            `拠点 "${loc}" が「中央区・江東区」フィルタに一致すること`
        );
    }

    for (const other of ['渋谷区 ひがし健康プラザ', '目黒区民センター', '世田谷区立総合運動場', '船橋アリーナ', '横浜国際プール']) {
        const info = resolveMarketingArea(other);
        assert.equal(
            matchesMarketingTargetAreas(info, other, ['中央区・江東区']),
            false,
            `他エリア "${other}" が「中央区・江東区」フィルタに誤一致しないこと`
        );
    }

    console.log('✅ chuo-koto-campaign.test.ts: すべてのテストがパスしました');
}

runTests();
