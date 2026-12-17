import assert from 'node:assert/strict';
import test from 'node:test';
import { inferSourceMediumFromReferrer } from '../../src/lib/ga4-attribution';
import { buildKgiProgressSnapshot } from '../../src/lib/kgi-config';
import {
    evaluateSeoExperiments,
    type SeoExperimentRecord,
} from '../../src/lib/site/seo-experiments';
import {
    buildWeeklySeoGrowthSnapshot,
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

test('buildWeeklySeoGrowthSnapshot reflects KGI targets in recommendedActions', () => {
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
});

test('inferSourceMediumFromReferrer maps search, AI search, and ignores own domain', () => {
    assert.deepEqual(
        inferSourceMediumFromReferrer('https://www.google.com/search?q=swim', 'swim-partners.com'),
        { utmSource: 'google', utmMedium: 'organic' }
    );
    assert.deepEqual(
        inferSourceMediumFromReferrer('https://chatgpt.com/', 'swim-partners.com'),
        { utmSource: 'chatgpt', utmMedium: 'ai_search' }
    );
    assert.deepEqual(
        inferSourceMediumFromReferrer('https://l.instagram.com/', 'swim-partners.com'),
        { utmSource: 'instagram', utmMedium: 'social' }
    );
    assert.deepEqual(
        inferSourceMediumFromReferrer('https://swim-partners.com/articles/swimming_tips_up', 'swim-partners.com'),
        {}
    );
});

test('evaluateSeoExperiments handles measuring, improved, and stale regressed states', () => {
    const baseExperiments: SeoExperimentRecord[] = [
        {
            id: 'exp-ctr',
            title: '主力記事CTR最適化',
            category: 'ctr_title',
            implementedAt: '2026-12-14',
            targetPaths: ['/articles/swimming_tips_up'],
            targetKeywords: ['スイミング センスのある子'],
            hypothesis: 'h',
            expectedImpact: 'e',
            baseline: { clicks: 28, impressions: 400, ctrPercent: 7.0, averagePosition: 6.4 },
            status: 'active',
        },
        {
            id: 'exp-attr',
            title: '帰属計測復旧',
            category: 'attribution',
            implementedAt: '2026-12-14',
            targetPaths: ['/trial'],
            targetKeywords: [],
            hypothesis: 'h',
            expectedImpact: 'e',
            baseline: { clicks: 0, impressions: 0, ctrPercent: 0, averagePosition: 0, weeklyTrialLeads: 2, attributedRatePercent: 0 },
            status: 'active',
        },
    ];

    // 初日（measuring）
    const day0 = evaluateSeoExperiments({
        now: new Date('2026-12-14T10:00:00Z'),
        experiments: baseExperiments,
        keywordPages: [
            {
                keyword: 'スイミング センスのある子',
                pageUrl: 'https://swim-partners.com/articles/swimming_tips_up',
                clicks: 28,
                impressions: 400,
                ctr: '7.0%',
                position: 6.4,
            },
        ],
        weeklyTrialLeads: 2,
        attributedLeadsRatePercent: 0,
    });
    assert.equal(day0[0].verdict, 'measuring');
    assert.equal(day0[1].verdict, 'measuring');

    // 14日後（クリック改善 & 帰属改善）
    const day14 = evaluateSeoExperiments({
        now: new Date('2026-12-28T10:00:00Z'),
        experiments: baseExperiments,
        keywordPages: [
            {
                keyword: 'スイミング センスのある子',
                pageUrl: 'https://swim-partners.com/articles/swimming_tips_up',
                clicks: 52,
                impressions: 450,
                ctr: '11.6%',
                position: 3.1,
            },
        ],
        weeklyTrialLeads: 5,
        attributedLeadsRatePercent: 85,
    });
    assert.equal(day14[0].verdict, 'improved');
    assert.equal(day14[1].verdict, 'improved');

    // 15日後に悪化していれば buildWeeklySeoGrowthSnapshot に P1 再改善アクションが出る
    const day15Regressed = evaluateSeoExperiments({
        now: new Date('2026-12-29T10:00:00Z'),
        experiments: [baseExperiments[0]],
        keywordPages: [
            {
                keyword: 'スイミング センスのある子',
                pageUrl: 'https://swim-partners.com/articles/swimming_tips_up',
                clicks: 10,
                impressions: 300,
                ctr: '3.3%',
                position: 9.5,
            },
        ],
        weeklyTrialLeads: 2,
    });
    assert.equal(day15Regressed[0].verdict, 'regressed');

    const snapshotWithStale = buildWeeklySeoGrowthSnapshot({
        now: new Date('2026-12-29T10:00:00Z'),
        gscData: null,
        ga4Data: null,
        weeklyTrialLeads: 2,
        experimentEvaluations: day15Regressed,
    });
    assert.ok(
        snapshotWithStale.recommendedActions.some(
            (a) => a.priority === 'P1' && a.title.includes('再改善')
        )
    );
});
