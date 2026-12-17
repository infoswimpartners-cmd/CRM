import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    containsConcretePoolName,
    containsFalseVideoClaims,
} from '../../src/lib/area-seo-audit';
import {
    SHINAGAWA_AREA_STRENGTHS,
    SHINAGAWA_CAMPAIGN_ID,
    SHINAGAWA_LINE_BROADCAST_PATTERNS,
    SHINAGAWA_LINE_BROADCAST_PRESET,
    SHINAGAWA_MAJOR_STATIONS,
    SHINAGAWA_QUICK_STATION_OPTIONS,
    buildShinagawaLineBroadcastTrialUrl,
    buildShinagawaTrialUrl,
} from '../../src/lib/campaigns/shinagawa-campaign';
import { suggestCandidateLocations } from '../../src/lib/location-matcher';

function runTests() {
    // 1. 品川主要駅の内部CRM施設マッチング検証（港南プールが先頭にならないこと）
    const masterFacilities = [
        '港南プール',
        '品川学園温水プール',
        '日野学園温水プール',
        'ワールドシティータワーズ（品川駅）',
        'ワールドシティータワーズ',
        '三田中学校',
        '御成門中学校',
        '高松中学校',
        '目黒区民センター屋内プール',
    ];

    const shinagawaStations = [
        '大崎駅',
        '大井町駅',
        '五反田駅',
        '武蔵小山',
        '戸越銀座',
        '品川シーサイド',
        '西大井',
        '品川区',
    ];

    for (const station of shinagawaStations) {
        const result = suggestCandidateLocations(station, masterFacilities);
        assert.ok(
            result.includes('日野学園温水プール'),
            `${station} では日野学園温水プールが候補に含まれること（実際: ${result}）`
        );
        assert.ok(
            !result.startsWith('港南プール'),
            `${station} では港南プールが先頭に来ないこと（実際: ${result}）`
        );
        assert.ok(
            result.includes('品川学園温水プール'),
            `${station} では品川学園温水プールが候補に含まれること（実際: ${result}）`
        );
    }

    // 港区キーワードは港区施設が優先されること
    const minatoResult = suggestCandidateLocations('田町駅', masterFacilities);
    assert.ok(
        minatoResult.startsWith('三田中学校'),
        `田町駅では三田中学校が最優先になること（実際: ${minatoResult}）`
    );

    // 2. 品川キャンペーンURL生成の検証
    const stationUrl = buildShinagawaTrialUrl({
        station: '大崎駅',
        content: 'station_chip',
    });
    const parsedStationUrl = new URL(`https://example.com${stationUrl}`);
    assert.equal(parsedStationUrl.pathname, '/trial');
    assert.equal(parsedStationUrl.searchParams.get('area'), 'shinagawa');
    assert.equal(parsedStationUrl.searchParams.get('station'), '大崎駅');
    assert.equal(parsedStationUrl.searchParams.get('campaign'), SHINAGAWA_CAMPAIGN_ID);
    assert.equal(parsedStationUrl.searchParams.get('utm_source'), 'site');
    assert.equal(parsedStationUrl.searchParams.get('utm_medium'), 'area_lp');
    assert.equal(parsedStationUrl.searchParams.get('utm_campaign'), SHINAGAWA_CAMPAIGN_ID);
    assert.equal(parsedStationUrl.searchParams.get('utm_content'), 'station_chip');

    const lineBroadcastUrl = buildShinagawaLineBroadcastTrialUrl('https://member.swim-partners.com');
    const parsedLineUrl = new URL(lineBroadcastUrl);
    assert.equal(parsedLineUrl.origin, 'https://member.swim-partners.com');
    assert.equal(parsedLineUrl.pathname, '/trial');
    assert.equal(parsedLineUrl.searchParams.get('area'), 'shinagawa');
    assert.equal(parsedLineUrl.searchParams.get('utm_source'), 'line');
    assert.equal(parsedLineUrl.searchParams.get('utm_medium'), 'broadcast');
    assert.equal(parsedLineUrl.searchParams.get('utm_campaign'), SHINAGAWA_CAMPAIGN_ID);

    // 3. 公開画面・公開文面コンプライアンス検証（具体的公営プール名ゼロ・虚偽動画訴求ゼロ）
    const publicTextsToCheck: { label: string; text: string }[] = [
        { label: 'SHINAGAWA_AREA_STRENGTHS.headlineSummary', text: SHINAGAWA_AREA_STRENGTHS.headlineSummary },
        ...SHINAGAWA_MAJOR_STATIONS.map((s) => ({ label: `station:${s}`, text: s })),
        ...SHINAGAWA_QUICK_STATION_OPTIONS.flatMap((o) => [
            { label: `quick_label:${o.label}`, text: o.label },
            { label: `quick_value:${o.stationValue}`, text: o.stationValue },
            { label: `quick_note:${o.note}`, text: o.note },
        ]),
        { label: 'SHINAGAWA_LINE_BROADCAST_PRESET.title', text: SHINAGAWA_LINE_BROADCAST_PRESET.title },
        { label: 'SHINAGAWA_LINE_BROADCAST_PRESET.body', text: SHINAGAWA_LINE_BROADCAST_PRESET.body },
        ...Object.values(SHINAGAWA_LINE_BROADCAST_PATTERNS).flatMap((p) => [
            { label: `pattern_title:${p.key}`, text: p.title },
            { label: `pattern_body:${p.key}`, text: p.body },
        ]),
    ];

    const bandPath = path.resolve(
        __dirname,
        '../../src/components/personal-swim/ShinagawaCampaignSections.tsx'
    );
    publicTextsToCheck.push({
        label: 'ShinagawaCampaignSections.tsx',
        text: fs.readFileSync(bandPath, 'utf-8'),
    });

    for (const item of publicTextsToCheck) {
        const concretePools = containsConcretePoolName(item.text);
        assert.deepEqual(
            concretePools,
            [],
            `${item.label} に具体的な公営プール施設名が含まれていないこと（検出: ${concretePools.join(', ')}）`
        );
        const videoClaims = containsFalseVideoClaims(item.text);
        assert.deepEqual(
            videoClaims,
            [],
            `${item.label} に事実と異なる動画訴求が含まれていないこと（検出: ${videoClaims.join(', ')}）`
        );
    }

    console.log('✅ shinagawa-campaign.test.ts: すべてのテストがパスしました');
}

runTests();
