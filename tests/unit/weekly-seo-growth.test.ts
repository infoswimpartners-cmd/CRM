import assert from 'node:assert/strict';
import test from 'node:test';
import {
    buildKgiProgressSnapshot,
    maskWebhookTarget,
    validateSeoChatWebhookTarget,
} from '../../src/lib/kgi-config';
import {
    buildWeeklySeoGrowthSnapshot,
    formatWeeklySeoGrowthChatMessage,
    resolveJstWeekKey,
    type WeeklySeoGrowthSnapshot,
} from '../../src/lib/site/weekly-seo-growth';

test('resolveJstWeekKey returns Monday YYYY-MM-DD in JST', () => {
    // 2026-12-14 05:00 JST (= 2026-12-13 20:00 UTC) は月曜日
    const mon = new Date('2026-12-13T20:00:00Z');
    assert.equal(resolveJstWeekKey(mon), '2026-12-14');

    // 2026-12-13 23:00 JST (= 2026-12-13 14:00 UTC) は日曜日 → 同週月曜日は 2026-12-07
    const sun = new Date('2026-12-13T14:00:00Z');
    assert.equal(resolveJstWeekKey(sun), '2026-12-07');
});

test('buildWeeklySeoGrowthSnapshot computes deltas, quick wins, and low-CTR candidates', () => {
    const prev: WeeklySeoGrowthSnapshot = {
        weekKey: '2026-12-07',
        capturedAt: '2026-12-07T00:00:00Z',
        gscConnected: true,
        ga4Connected: true,
        kpis: {
            clicks: 100,
            impressions: 2000,
            ctrPercent: 5.0,
            averagePosition: 12.4,
            totalSessions: 400,
            organicSearchSessions: 210,
            aiSearchSessions: 12,
            weeklyTrialLeads: 4,
        },
        deltas: null,
        quickWinOpportunities: [],
        lowCtrTitleCandidates: [],
        topPerformingPages: [],
        aiSources: [],
        recommendedActions: [],
    };

    const snapshot = buildWeeklySeoGrowthSnapshot({
        now: new Date('2026-12-14T00:00:00Z'),
        weeklyTrialLeads: 7,
        previousSnapshot: prev,
        gscData: {
            clicks: 135,
            impressions: 2450,
            ctr: '5.5%',
            averagePosition: '10.8',
            topQueries: [],
            keywordPages: [
                {
                    keyword: '水泳 個人レッスン 目黒',
                    pageUrl: 'https://swim-partners.com/personal_swim/meguro',
                    clicks: 3,
                    impressions: 120,
                    ctr: '2.5%',
                    position: 6.2,
                },
                {
                    keyword: '水泳 息継ぎ コツ 大人',
                    pageUrl: 'https://swim-partners.com/articles/adult-swimming-breathing-tips',
                    clicks: 2,
                    impressions: 90,
                    ctr: '2.2%',
                    position: 9.5,
                },
                {
                    keyword: 'スイムパートナーズ',
                    pageUrl: 'https://swim-partners.com/',
                    clicks: 40,
                    impressions: 50,
                    ctr: '80.0%',
                    position: 1.1,
                },
            ],
        },
        ga4Data: {
            totalSessions: 480,
            organicSearchSessions: 265,
            aiSearchSessions: 18,
            mapSessions: 10,
            snsSessions: 40,
            channelBreakdown: {
                aiSearch: { count: 18, share: '4%' },
                organicSearch: { count: 265, share: '55%' },
                maps: { count: 10, share: '2%' },
                sns: { count: 40, share: '8%' },
                other: { count: 147, share: '31%' },
            },
            aiSources: [{ source: 'chatgpt.com', sessions: 14 }],
        },
    });

    assert.equal(snapshot.gscConnected, true);
    assert.equal(snapshot.ga4Connected, true);
    assert.deepEqual(snapshot.deltas, {
        previousWeekKey: '2026-12-07',
        clicksDiff: 35,
        impressionsDiff: 450,
        averagePositionDiff: -1.6,
        organicSessionsDiff: 55,
        weeklyTrialLeadsDiff: 3,
    });
    assert.equal(snapshot.quickWinOpportunities.length, 2);
    assert.equal(snapshot.quickWinOpportunities[0].keyword, '水泳 個人レッスン 目黒');
    assert.equal(snapshot.lowCtrTitleCandidates.length, 2);
    assert.equal(snapshot.topPerformingPages[0].pagePath, '/');
    assert.ok(snapshot.recommendedActions.some((a) => a.category === 'ranking_boost'));
    assert.ok(snapshot.recommendedActions.some((a) => a.category === 'ctr_title'));
    assert.ok(snapshot.recommendedActions.some((a) => a.category === 'ai_search'));
});

test('buildWeeklySeoGrowthSnapshot emits P0 integration alerts when GSC/GA4 are disconnected', () => {
    const snapshot = buildWeeklySeoGrowthSnapshot({
        now: new Date('2026-12-14T00:00:00Z'),
        gscData: null,
        ga4Data: null,
        weeklyTrialLeads: 2,
        gscError: 'Missing SEARCH_CONSOLE_SITE_URL',
        ga4Error: 'Missing GA4_PROPERTY_ID',
    });

    assert.equal(snapshot.gscConnected, false);
    assert.equal(snapshot.ga4Connected, false);
    assert.equal(snapshot.recommendedActions.filter((a) => a.priority === 'P0').length, 2);
    assert.ok(snapshot.recommendedActions[0].detail.includes('SEARCH_CONSOLE_SITE_URL'));
});

test('buildKgiProgressSnapshot computes gaps, remaining months, and projected annual income', () => {
    const kgi = buildKgiProgressSnapshot({
        now: new Date('2026-12-14T00:00:00Z'),
        trailing30dRevenueYen: 616_300,
        trailing30dGrossProfitYen: 215_705,
        trailing30dLessonCount: 72,
        weeklyTrialLeads: 2,
    });

    assert.equal(kgi.targetMonthlyRevenueYen, 2_200_000);
    assert.equal(kgi.targetAnnualIncomeYen, 10_000_000);
    assert.equal(kgi.targetAchievementMonth, '2027-07');
    assert.equal(kgi.monthsRemainingToTarget, 7);
    assert.equal(kgi.monthlyRevenuePacePercent, 28.0);
    assert.equal(kgi.revenueGapToTargetYen, 1_583_700);
    assert.equal(kgi.trailing30dGrossMarginPercent, 35.0);
    assert.equal(kgi.grossMarginGapPercent, 11.0);
    assert.equal(kgi.weeklyTrialLeadsGap, 5);
    assert.equal(kgi.trailing30dAverageUnitPriceYen, 8_560);
    assert.equal(kgi.requiredMonthlyLessonsAtCurrentUnitPrice, 258);
    assert.ok(kgi.projectedAnnualIncomeYen > 0 && kgi.projectedAnnualIncomeYen < 2_000_000);
});

test('buildWeeklySeoGrowthSnapshot and formatWeeklySeoGrowthChatMessage reflect KGI targets', () => {
    const kgi = buildKgiProgressSnapshot({
        now: new Date('2026-12-14T00:00:00Z'),
        trailing30dRevenueYen: 616_300,
        trailing30dGrossProfitYen: 215_705,
        trailing30dLessonCount: 72,
        weeklyTrialLeads: 2,
    });

    const snapshot = buildWeeklySeoGrowthSnapshot({
        now: new Date('2026-12-14T00:00:00Z'),
        gscData: {
            clicks: 91,
            impressions: 777,
            ctr: '11.7%',
            averagePosition: '12.0',
            topQueries: [],
            keywordPages: [
                {
                    keyword: '水泳 個人レッスン 港区',
                    pageUrl: 'https://swim-partners.com/personal_swim/meguro',
                    clicks: 12,
                    impressions: 110,
                    ctr: '10.9%',
                    position: 5.4,
                },
            ],
        },
        ga4Data: {
            totalSessions: 1052,
            organicSearchSessions: 709,
            aiSearchSessions: 14,
            mapSessions: 20,
            snsSessions: 80,
            channelBreakdown: {
                aiSearch: { count: 14, share: '1%' },
                organicSearch: { count: 709, share: '67%' },
                maps: { count: 20, share: '2%' },
                sns: { count: 80, share: '8%' },
                other: { count: 229, share: '22%' },
            },
            aiSources: [{ source: 'chatgpt.com', sessions: 10 }],
        },
        weeklyTrialLeads: 2,
        kgiProgress: kgi,
    });

    assert.ok(
        snapshot.recommendedActions.some(
            (a) => a.priority === 'P0' && a.title.includes('月商220万円') && a.title.includes('週5件不足')
        )
    );
    assert.ok(
        snapshot.recommendedActions.some(
            (a) => a.priority === 'P1' && a.title.includes('年所得1,000万円超')
        )
    );

    const chatText = formatWeeklySeoGrowthChatMessage(snapshot, { isTest: true });
    assert.ok(chatText.includes('[テスト送信]'));
    assert.ok(chatText.includes('¥2,200,000'));
    assert.ok(chatText.includes('¥10,000,000+'));
    assert.ok(chatText.includes('46%'));
    assert.ok(chatText.includes('検索クリック: *91*'));
    assert.ok(chatText.includes('水泳 個人レッスン 港区'));
});

test('validateSeoChatWebhookTarget and maskWebhookTarget enforce allowlist and redact secrets', () => {
    const validUrl =
        'https://chat.googleapis.com/v1/spaces/AAQA1234abcd/messages?key=AIzaDummyKey&token=SecretTokenVal';
    const resValid = validateSeoChatWebhookTarget(validUrl);
    assert.equal(resValid.valid, true);
    assert.equal(resValid.normalized, validUrl);

    const masked = maskWebhookTarget(validUrl);
    assert.ok(masked.includes('AAQA1234abcd'));
    assert.ok(!masked.includes('SecretTokenVal'));
    assert.ok(!masked.includes('AIzaDummyKey'));

    const resSpace = validateSeoChatWebhookTarget('spaces/AAQATestSpace123');
    assert.equal(resSpace.valid, true);
    assert.equal(maskWebhookTarget('spaces/AAQATestSpace123'), 'spaces/AAQATestSpace123');

    assert.equal(validateSeoChatWebhookTarget('https://evil.example.com/webhook').valid, false);
    assert.equal(
        validateSeoChatWebhookTarget('https://chat.googleapis.com/v1/spaces/AAQA1234abcd/messages').valid,
        false
    );
});
