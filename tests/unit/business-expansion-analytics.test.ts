import assert from 'node:assert/strict';
import {
  classifyCtaTarget,
  classifyPageCategory,
  sanitizeEventLabel,
} from '../../src/lib/site/engagement-tracking';
import { resolveClarityProjectId } from '../../src/components/analytics/MicrosoftClarity';
import {
  buildBusinessExpansionAnalytics,
  buildWeeklyBusinessExpansionSnapshot,
  extractCitiesFromText,
  normalizePublicAnalyticsPath,
} from '../../src/lib/site/business-expansion-analytics';

function runTests() {
  // 1. Clarity Project ID 解決ヘルパー
  {
    assert.equal(resolveClarityProjectId({}), null);
    assert.equal(
      resolveClarityProjectId({ NEXT_PUBLIC_CLARITY_PROJECT_ID: 'abc' }),
      null
    );
    assert.equal(
      resolveClarityProjectId({ NEXT_PUBLIC_CLARITY_PROJECT_ID: 'p1a2b3c4d5' }),
      'p1a2b3c4d5'
    );
    assert.equal(
      resolveClarityProjectId({ CLARITY_PROJECT_ID: 'clarity99' }),
      'clarity99'
    );
  }

  // 2. 公開ページカテゴリ判定 & CTA判定 & PIIサニタイズ
  {
    assert.equal(classifyPageCategory('/'), 'top');
    assert.equal(classifyPageCategory('/site'), 'top');
    assert.equal(classifyPageCategory('/personal_swim/osaka'), 'area_lp');
    assert.equal(classifyPageCategory('/articles/crawl-breathing'), 'article');
    assert.equal(classifyPageCategory('/course-price'), 'pricing');
    assert.equal(classifyPageCategory('/trial'), 'form');
    assert.equal(classifyPageCategory('/enroll'), 'form');
    assert.equal(classifyPageCategory('/swim-step'), 'form');

    assert.deepEqual(
      classifyCtaTarget('/go/line?type=apply&pos=hero&page=%2F'),
      {
        ctaType: 'line',
        destination: '/go/line',
        posFromQuery: 'hero',
      }
    );
    assert.deepEqual(classifyCtaTarget('https://lin.ee/qBxQj0v'), {
      ctaType: 'line',
      destination: 'https://lin.ee/qBxQj0v',
    });
    assert.deepEqual(classifyCtaTarget('/trial?area=meguro'), {
      ctaType: 'trial_form',
      destination: '/trial',
    });
    assert.deepEqual(classifyCtaTarget('/personal_swim/suita'), {
      ctaType: 'area_lp',
      destination: '/personal_swim/suita',
    });
    assert.equal(classifyCtaTarget('#faq'), null);
    assert.equal(classifyCtaTarget('https://www.instagram.com/swim_partners/'), null);
    assert.equal(classifyCtaTarget('/admin/analytics'), null);

    assert.equal(
      sanitizeEventLabel('お問い合わせは test@example.com または 090-1234-5678 までお願いします'),
      'お問い合わせは [email] または [tel] までお願いします'
    );
  }

  // 3. パス正規化 & 市区町村抽出
  {
    assert.equal(normalizePublicAnalyticsPath('/site/course-price/'), '/course-price');
    assert.equal(normalizePublicAnalyticsPath('/site'), '/');
    assert.equal(normalizePublicAnalyticsPath('https://swim-partners.com/personal_swim/meguro?gclid=abc'), '/personal_swim/meguro');
    assert.equal(normalizePublicAnalyticsPath('/admin/analytics'), null);
    assert.equal(normalizePublicAnalyticsPath('/coach/schedule'), null);

    assert.deepEqual(extractCitiesFromText('水泳 個人レッスン 大田区 蒲田'), ['大田区']);
    assert.deepEqual(extractCitiesFromText('西宮市 甲子園 プール'), ['西宮市']);
    assert.deepEqual(extractCitiesFromText('吹田市 江坂'), ['吹田市']);
  }

  // 4. ページ別CVR集計・未開拓エリア発掘・既存エリア需給・null耐性
  {
    const result = buildBusinessExpansionAnalytics({
      now: new Date('2026-12-15T00:00:00.000Z'),
      days: 30,
      ga4Pages: [
        {
          hostName: 'swim-partners.com',
          pagePath: '/',
          sessions: 100,
          pageviews: 150,
          engagedSessions: 70,
          averageSessionDuration: 85,
          keyEvents: 4,
        },
        {
          hostName: 'swim-partners.com',
          pagePath: '/personal_swim/meguro',
          sessions: 40,
          pageviews: 55,
          engagedSessions: 30,
          averageSessionDuration: 110,
          keyEvents: 3,
        },
        {
          hostName: 'swim-partners.com',
          pagePath: '/articles/crawl-breathing',
          sessions: 60,
          pageviews: 70,
          engagedSessions: 40,
          averageSessionDuration: 120,
          keyEvents: 0,
        },
        {
          // localhost ノイズは除外されること
          hostName: 'localhost:3000',
          pagePath: '/trial',
          sessions: 999,
          pageviews: 999,
          engagedSessions: 999,
          averageSessionDuration: 10,
          keyEvents: 99,
        },
      ],
      ga4Cities: [
        {
          region: 'Tokyo',
          regionJa: '東京都',
          city: 'Meguro City',
          cityJa: '目黒区',
          sessions: 35,
          engagedSessions: 25,
          pageviews: 50,
          keyEvents: 3,
        },
        {
          region: 'Tokyo',
          regionJa: '東京都',
          city: 'Ota City',
          cityJa: '大田区',
          sessions: 28,
          engagedSessions: 20,
          pageviews: 42,
          keyEvents: 1,
        },
        {
          region: 'Hyogo',
          regionJa: '兵庫県',
          city: 'Nishinomiya',
          cityJa: '西宮市',
          sessions: 14,
          engagedSessions: 10,
          pageviews: 20,
          keyEvents: 0,
        },
        {
          region: 'Osaka',
          regionJa: '大阪府',
          city: 'Suita',
          cityJa: '吹田市',
          sessions: 12,
          engagedSessions: 8,
          pageviews: 18,
          keyEvents: 1,
        },
      ],
      gscData: {
        clicks: 50,
        impressions: 1200,
        ctr: '4.2%',
        averagePosition: '6.5',
        topQueries: [],
        keywordPages: [
          {
            keyword: '水泳 個人レッスン 大田区',
            pageUrl: 'https://swim-partners.com/',
            clicks: 8,
            impressions: 140,
            ctr: '5.7%',
            position: 7.2,
          },
          {
            keyword: '水泳 マンツーマン 西宮',
            pageUrl: 'https://swim-partners.com/personal_swim/osaka',
            clicks: 2,
            impressions: 45,
            ctr: '4.4%',
            position: 9.8,
          },
          {
            keyword: 'スイミング 個人指導 吹田',
            pageUrl: 'https://swim-partners.com/personal_swim/suita',
            clicks: 6,
            impressions: 90,
            ctr: '6.7%',
            position: 4.1,
          },
        ],
      },
      accessLogs: [
        {
          id: 'cta-1',
          created_at: '2026-12-10T00:00:00.000Z',
          form_type: 'line_cta',
          page_url: '/go/line?type=apply&pos=hero&page=%2F',
          metadata: { page_path: '/', cta_position: 'hero' },
        },
        {
          id: 'cta-2',
          created_at: '2026-12-11T00:00:00.000Z',
          form_type: 'line_cta',
          page_url: '/go/line?type=apply&pos=bottom&page=%2Fpersonal_swim%2Fmeguro',
          metadata: { page_path: '/personal_swim/meguro', cta_position: 'bottom' },
        },
        {
          // localhost のクリックは除外されること
          id: 'cta-noise',
          created_at: '2026-12-11T00:00:00.000Z',
          form_type: 'line_cta',
          page_url: 'http://localhost:3000/go/line',
          metadata: { page_path: '/' },
        },
      ],
      leads: [
        {
          id: 'lead-1',
          created_at: '2026-12-12T00:00:00.000Z',
          name: '山田 花子',
          email: 'hanako@gmail.com',
          status: '体験確定',
          area: '目黒区',
          landing_page: '/personal_swim/meguro?utm_source=google',
        },
        {
          id: 'lead-2',
          created_at: '2026-12-13T00:00:00.000Z',
          name: '鈴木 健太',
          email: 'kenta@gmail.com',
          status: '調整中',
          area: '蒲田（大田区）',
          landing_page: '/',
        },
        {
          // テストリードは除外されること
          id: 'lead-test',
          created_at: '2026-12-14T00:00:00.000Z',
          name: 'テスト太郎',
          email: 'test@example.com',
          status: '新規',
          area: '大田区',
          landing_page: '/',
        },
      ],
      coaches: [
        { id: 'c1', role: 'coach', status: 'active', base_area: '目黒区・品川区' },
        { id: 'c2', role: 'coach', status: 'inactive', base_area: '大田区' },
      ],
      availabilities: [
        { coach_id: 'c1', area: '吹田市' },
      ],
    });

    // 全体サマリー検証（localhost 999セッション・テストリード除外）
    assert.equal(result.site_summary.total_sessions, 200);
    assert.equal(result.site_summary.total_line_clicks, 2);
    assert.equal(result.site_summary.total_trial_applications, 2);
    assert.equal(result.site_summary.attributed_applications, 2);
    assert.equal(result.site_summary.attribution_rate_percent, 100);
    assert.equal(result.site_summary.overall_trial_cvr_percent, 1);

    // ページ別CVR検証
    const meguroPage = result.pages.find((p) => p.page_path === '/personal_swim/meguro');
    assert.ok(meguroPage);
    assert.equal(meguroPage.sessions, 40);
    assert.equal(meguroPage.line_clicks, 1);
    assert.equal(meguroPage.trial_applications, 1);
    assert.equal(meguroPage.total_conversions, 2);
    assert.equal(meguroPage.total_cvr_percent, 5);
    assert.equal(meguroPage.status, 'high_performer');

    const articlePage = result.pages.find((p) => p.page_path === '/articles/crawl-breathing');
    assert.ok(articlePage);
    assert.equal(articlePage.status, 'needs_cvr_fix');

    // 未開拓エリア発掘（大田区・西宮市が抽出され、大田区が1位になること。inactiveコーチは0名扱い）
    assert.equal(result.untapped_opportunities.length, 2);
    assert.equal(result.untapped_opportunities[0].city_name, '大田区');
    assert.equal(result.untapped_opportunities[0].crm_applications, 1);
    assert.equal(result.untapped_opportunities[0].active_coaches_count, 0);
    assert.equal(result.untapped_opportunities[0].recommended_action, 'recruit_coaches');
    assert.equal(result.untapped_opportunities[0].suggested_slug, 'ota');
    assert.ok(
      result.untapped_opportunities[0].opportunity_score >
        result.untapped_opportunities[1].opportunity_score
    );
    assert.equal(result.untapped_opportunities[1].city_name, '西宮市');

    // 既存エリアLP（吹田市・目黒区は未開拓ではなく既存エリアへ）
    assert.equal(
      result.untapped_opportunities.some((u) => u.city_name === '目黒区' || u.city_name === '吹田市'),
      false
    );
    const suitaArea = result.existing_area_performance.find((a) => a.area_slug === 'suita');
    assert.ok(suitaArea);
    assert.equal(suitaArea.ga4_region_sessions, 12);
    assert.equal(suitaArea.active_coaches_count, 1);
  }

  // 5. GA4 / GSC が null でもクラッシュせず安全に動くこと
  {
    const fallbackResult = buildBusinessExpansionAnalytics({
      now: new Date('2026-12-15T00:00:00.000Z'),
      days: 30,
      ga4Pages: null,
      ga4Cities: null,
      gscData: null,
      accessLogs: [],
      leads: [
        {
          id: 'lead-fb',
          created_at: '2026-12-12T00:00:00.000Z',
          name: '佐藤 次郎',
          email: 'jiro@gmail.com',
          area: '柏市',
          landing_page: null,
        },
      ],
      coaches: [],
      availabilities: [],
    });

    assert.equal(fallbackResult.tracking_health.ga4_data_api_connected, false);
    assert.equal(fallbackResult.tracking_health.gsc_api_connected, false);
    assert.equal(fallbackResult.site_summary.total_trial_applications, 1);
    assert.equal(fallbackResult.site_summary.unattributed_applications, 1);
    assert.equal(fallbackResult.untapped_opportunities.length, 1);
    assert.equal(fallbackResult.untapped_opportunities[0].city_name, '柏市');
  }

  // 6. 週次スナップショット＆前週比・新登場エリア算出
  {
    const week1Analytics = buildBusinessExpansionAnalytics({
      now: new Date('2026-12-08T00:00:00.000Z'),
      days: 30,
      ga4Pages: [
        {
          hostName: 'swim-partners.com',
          pagePath: '/',
          sessions: 100,
          pageviews: 140,
          engagedSessions: 60,
          averageSessionDuration: 70,
          keyEvents: 1,
        },
      ],
      ga4Cities: [
        {
          region: 'Tokyo',
          regionJa: '東京都',
          city: 'Ota City',
          cityJa: '大田区',
          sessions: 12,
          engagedSessions: 8,
          pageviews: 15,
          keyEvents: 0,
        },
      ],
      gscData: null,
      accessLogs: [
        {
          id: 'w1-cta-1',
          created_at: '2026-12-07T00:00:00.000Z',
          form_type: 'line_cta',
          page_url: '/go/line?type=apply&pos=hero&page=%2F',
          metadata: { page_path: '/' },
        },
      ],
      leads: [
        {
          id: 'w1-lead-1',
          created_at: '2026-12-07T00:00:00.000Z',
          name: '鈴木 花子',
          email: 'hanako@gmail.com',
          area: '大田区',
          landing_page: '/',
        },
      ],
      coaches: [],
      availabilities: [],
    });

    const week1Snapshot = buildWeeklyBusinessExpansionSnapshot(
      week1Analytics,
      null,
      new Date('2026-12-08T00:00:00.000Z')
    );
    assert.equal(week1Snapshot.week_key, '2026-12-07');
    assert.equal(week1Snapshot.deltas, null);

    const week2Analytics = buildBusinessExpansionAnalytics({
      now: new Date('2026-12-15T00:00:00.000Z'),
      days: 30,
      ga4Pages: [
        {
          hostName: 'swim-partners.com',
          pagePath: '/',
          sessions: 150,
          pageviews: 210,
          engagedSessions: 100,
          averageSessionDuration: 85,
          keyEvents: 3,
        },
      ],
      ga4Cities: [
        {
          region: 'Tokyo',
          regionJa: '東京都',
          city: 'Ota City',
          cityJa: '大田区',
          sessions: 18,
          engagedSessions: 12,
          pageviews: 24,
          keyEvents: 1,
        },
        {
          region: 'Hyogo',
          regionJa: '兵庫県',
          city: 'Nishinomiya',
          cityJa: '西宮市',
          sessions: 10,
          engagedSessions: 7,
          pageviews: 12,
          keyEvents: 0,
        },
      ],
      gscData: null,
      accessLogs: [
        {
          id: 'w2-cta-1',
          created_at: '2026-12-14T00:00:00.000Z',
          form_type: 'line_cta',
          page_url: '/go/line?type=apply&pos=hero&page=%2F',
          metadata: { page_path: '/' },
        },
        {
          id: 'w2-cta-2',
          created_at: '2026-12-14T00:00:00.000Z',
          form_type: 'line_cta',
          page_url: '/go/line?type=apply&pos=bottom&page=%2F',
          metadata: { page_path: '/' },
        },
      ],
      leads: [
        {
          id: 'w2-lead-1',
          created_at: '2026-12-14T00:00:00.000Z',
          name: '鈴木 花子',
          email: 'hanako@gmail.com',
          area: '大田区',
          landing_page: '/',
        },
        {
          id: 'w2-lead-2',
          created_at: '2026-12-14T00:00:00.000Z',
          name: '高橋 健',
          email: 'ken@gmail.com',
          area: '西宮市',
          landing_page: '/',
        },
      ],
      coaches: [],
      availabilities: [],
    });

    const week2Snapshot = buildWeeklyBusinessExpansionSnapshot(
      week2Analytics,
      week1Snapshot,
      new Date('2026-12-15T00:00:00.000Z')
    );
    assert.equal(week2Snapshot.week_key, '2026-12-14');
    assert.ok(week2Snapshot.deltas);
    assert.equal(week2Snapshot.deltas.previous_week_key, '2026-12-07');
    assert.equal(week2Snapshot.deltas.sessions_diff, 50);
    assert.equal(week2Snapshot.deltas.line_clicks_diff, 1);
    assert.equal(week2Snapshot.deltas.trial_applications_diff, 1);
    assert.equal(week2Snapshot.deltas.total_cvr_diff_percent, 0.7);
    assert.deepEqual(week2Snapshot.deltas.newly_surfaced_areas, ['西宮市']);
  }

  console.log('All business-expansion-analytics unit tests passed!');
}

runTests();
