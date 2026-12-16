import assert from 'node:assert/strict';
import {
  buildBusinessExpansionAnalytics,
  normalizeMemberAnalyticsPath,
} from '../../src/lib/site/business-expansion-analytics';
import {
  buildAiAnalyticsHubPayload,
  formatAiAnalyticsMarkdown,
} from '../../src/lib/analytics/ai-analytics-hub-shared';

function runTests() {
  // 1. normalizeMemberAnalyticsPath の検証
  {
    assert.equal(normalizeMemberAnalyticsPath('/member/dashboard'), '/member/dashboard');
    assert.equal(normalizeMemberAnalyticsPath('/member/reservation/'), '/member/reservation');
    assert.equal(
      normalizeMemberAnalyticsPath('https://member.swim-partners.com/member/reports?id=1'),
      '/member/reports'
    );
    assert.equal(normalizeMemberAnalyticsPath('/withdraw'), '/withdraw');
    assert.equal(normalizeMemberAnalyticsPath('/withdraw/'), '/withdraw');

    // 公開ページ・管理ページは null
    assert.equal(normalizeMemberAnalyticsPath('/admin/analytics'), null);
    assert.equal(normalizeMemberAnalyticsPath('/personal_swim/shinagawa'), null);
    assert.equal(normalizeMemberAnalyticsPath('/site'), null);
    assert.equal(normalizeMemberAnalyticsPath('/'), null);
    assert.equal(normalizeMemberAnalyticsPath(''), null);
  }

  // 2. buildBusinessExpansionAnalytics で /member/* が公開 pages に混入せず member_pages に分離集計されること
  const expansion = buildBusinessExpansionAnalytics({
    now: new Date('2026-12-16T00:00:00.000Z'),
    days: 30,
    ga4Pages: [
      {
        hostName: 'swim-partners.com',
        pagePath: '/personal_swim/shinagawa',
        sessions: 80,
        pageviews: 110,
        engagedSessions: 60,
        averageSessionDuration: 95,
        keyEvents: 4,
      },
      {
        hostName: 'member.swim-partners.com',
        pagePath: '/member/dashboard',
        sessions: 120,
        pageviews: 250,
        engagedSessions: 105,
        averageSessionDuration: 180,
        keyEvents: 0,
      },
      {
        hostName: 'member.swim-partners.com',
        pagePath: '/withdraw',
        sessions: 5,
        pageviews: 7,
        engagedSessions: 4,
        averageSessionDuration: 60,
        keyEvents: 0,
      },
      {
        // localhost のノイズは会員ページからも除外されること
        hostName: 'localhost',
        pagePath: '/member/dashboard',
        sessions: 99,
        pageviews: 99,
        engagedSessions: 99,
        averageSessionDuration: 10,
        keyEvents: 0,
      },
    ],
    ga4Cities: null,
    gscData: null,
    accessLogs: [],
    leads: [
      {
        id: 'lead-pii',
        created_at: '2026-12-15T00:00:00.000Z',
        name: '山田花子',
        email: 'hanako.private@example.com',
        status: '体験確定',
        area: '品川区',
        landing_page: '/personal_swim/shinagawa',
      },
    ],
    coaches: [],
    availabilities: [],
    trackingHealth: {
      gtm_configured: true,
      gtm_id_preview: 'GTM-NS4WBD7K',
      ga4_configured: false,
      ga4_id_preview: null,
    },
  });

  {
    assert.equal(expansion.site_summary.total_sessions, 80);
    assert.equal(expansion.site_summary.total_pageviews, 110);
    assert.equal(
      expansion.pages.some((p) => p.page_path.startsWith('/member') || p.page_path === '/withdraw'),
      false,
      '公開 pages に会員ページが混入しないこと'
    );

    assert.equal(expansion.member_pages.total_sessions, 125);
    assert.equal(expansion.member_pages.total_pageviews, 257);
    assert.equal(expansion.member_pages.pages.length, 2);
    assert.equal(expansion.member_pages.pages[0].page_path, '/member/dashboard');
    assert.equal(expansion.member_pages.pages[0].page_label, '会員ダッシュボード');
    assert.equal(expansion.member_pages.pages[1].page_path, '/withdraw');
    assert.equal(expansion.member_pages.pages[1].page_label, '退会手続き');

    assert.equal(expansion.tracking_health.gtm_configured, true);
    assert.equal(expansion.tracking_health.gtm_id_preview, 'GTM-NS4WBD7K');
  }

  // 3. buildAiAnalyticsHubPayload と formatAiAnalyticsMarkdown の検証（PII非混入含む）
  {
    const payload = buildAiAnalyticsHubPayload({
      now: new Date('2026-12-16T00:00:00.000Z'),
      days: 30,
      revenue: {
        revenue_ytd_jpy: 1200000,
        ltv_jpy: 48000,
        unique_customers_ytd: 25,
      },
      ga4Traffic: {
        totalSessions: 200,
        organicSearchSessions: 120,
        aiSearchSessions: 18,
        mapSessions: 12,
        snsSessions: 10,
        channelBreakdown: {
          aiSearch: { count: 18, share: '9.0%' },
          organicSearch: { count: 120, share: '60.0%' },
          maps: { count: 12, share: '6.0%' },
          sns: { count: 10, share: '5.0%' },
          other: { count: 40, share: '20.0%' },
        },
        aiSources: [{ source: 'chatgpt.com', sessions: 14 }],
        googleAdsAnalytics: {
          linked: true,
          totalCost: 85000,
          totalClicks: 420,
          totalImpressions: 8000,
          totalSessions: 380,
          totalConversions: 10,
          averageCpc: 202,
          averageCpa: 8500,
          averageCtr: 5.25,
          conversionRate: 2.63,
          campaigns: [],
          keywords: [],
          dailyTrends: [],
        },
      },
      businessExpansion: expansion,
      funnelAnalytics: null,
      seoGrowthSnapshot: null,
    });

    assert.equal(payload.schema_version, '1.0.0');
    assert.equal(payload.executive_summary.revenue_ytd_jpy, 1200000);
    assert.equal(payload.executive_summary.member_pageviews, 257);
    assert.equal(payload.executive_summary.google_ads_cost_jpy, 85000);
    assert.equal(payload.executive_summary.google_ads_cpa_jpy, 8500);
    assert.ok(payload.priority_insights.length >= 2);

    const jsonText = JSON.stringify(payload);
    const mdText = formatAiAnalyticsMarkdown(payload);

    // PII（氏名・メール・電話番号）が含まれないこと
    for (const text of [jsonText, mdText]) {
      assert.equal(text.includes('山田花子'), false, 'PII氏名が混入しないこと');
      assert.equal(text.includes('hanako.private@example.com'), false, 'PIIメールが混入しないこと');
    }

    assert.ok(mdText.includes('# Swim Partners 統合アナリティクスレポート'));
    assert.ok(mdText.includes('/personal_swim/shinagawa'));
    assert.ok(mdText.includes('/member/dashboard'));
    assert.ok(mdText.includes('¥1,200,000'));
  }

  // 4. 全データ null 時でもクラッシュせず安全に出力できること
  {
    const emptyPayload = buildAiAnalyticsHubPayload({
      now: new Date('2026-12-16T00:00:00.000Z'),
      days: 7,
      revenue: null,
      ga4Traffic: null,
      businessExpansion: null,
      funnelAnalytics: null,
      seoGrowthSnapshot: null,
    });

    assert.equal(emptyPayload.period_days, 7);
    assert.equal(emptyPayload.executive_summary.total_sessions, 0);
    assert.equal(emptyPayload.member_pages.total_pageviews, 0);
    const emptyMd = formatAiAnalyticsMarkdown(emptyPayload);
    assert.ok(emptyMd.includes('直近 7 日間'));
    assert.ok(emptyMd.includes('未取得'));
  }

  console.log('✅ tests/unit/ai-analytics-hub.test.ts: All assertions passed!');
}

runTests();
