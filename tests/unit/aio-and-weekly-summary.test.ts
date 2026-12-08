import assert from 'node:assert/strict';
import {
  buildAioCaseStudyJsonLd,
  detectAbstractExpressions,
  detectPiiViolations,
  getMatchingAreaSlugsForLp,
  resolveAreaLpPath,
  sanitizeSlug,
  scrubPiiFromInput,
  serializeJsonLd,
  verifyCronBearerToken,
  type AioCaseStudyRecord,
  type AioGeneratedDraft,
} from '../../src/lib/aio-case-studies';
import {
  buildWeeklyAnalyticsSummary,
  classifyAreaSlugFromText,
  extractCoveredAreaSlugsFromText,
} from '../../src/lib/weekly-analytics-summary';

function runTests() {
  const originalCronSecret = process.env.CRON_SECRET;

  try {
    // 1. 個人情報マスキング & 違反検出ガード
    {
      const dirtyInput =
        '山田花子ちゃん（連絡先: 090-1234-5678 / test.yamada@example.com / 〒108-0023 港区芝浦3-1-2 芝浦タワー305号室 / U0123456789abcdef0123456789abcdef）の指導。お子様と保護者様も安心。';
      const scrubbed = scrubPiiFromInput(dirtyInput, ['山田 花子']);
      assert.ok(!scrubbed.includes('山田花子'), '氏名が除去されること');
      assert.ok(!scrubbed.includes('090-1234-5678'), '電話番号が除去されること');
      assert.ok(!scrubbed.includes('test.yamada@example.com'), 'メールアドレスが除去されること');
      assert.ok(!scrubbed.includes('305号室'), '部屋番号が除去されること');
      assert.ok(!scrubbed.includes('108-0023'), '郵便番号が除去されること');
      assert.ok(!scrubbed.includes('U0123456789abcdef0123456789abcdef'), 'LINE IDが除去されること');
      assert.ok(scrubbed.includes('お子様'), '一般的な敬称「お子様」は保持されること');
      assert.ok(scrubbed.includes('保護者様'), '一般的な敬称「保護者様」は保持されること');

      const badDraft: AioGeneratedDraft = {
        slug: 'minato-test',
        area_slug: 'minato',
        area_label: '港区芝浦',
        target_profile: '小学3年生・男児',
        title: '山田太郎くんがすぐに25m泳げるようになった事例',
        meta_description: '連絡は test@example.com まで。短期間でクロールを習得。',
        fact_summary: {
          age_grade: '小学3年生・男児',
          before_issue: '顔つけが苦手',
          facility_type: '公営温水プール',
          sessions_count: '数回',
          period: '少しの間',
          after_result: '25m完泳',
        },
        body_sections: {
          before_challenge: '080-9999-8888 芝浦マンション402号室からの受講',
          coach_analysis_and_approach: '息吐きリズムの修正',
          after_change: '25m完泳',
          parent_voice: '佐藤さんにも勧めたいです',
        },
        faq_items: [{ question: '質問?', answer: '回答。' }],
      };

      const piiViolations = detectPiiViolations(badDraft, ['山田 太郎']);
      assert.ok(piiViolations.some((v) => v.includes('禁止氏名トークン')));
      assert.ok(piiViolations.some((v) => v.includes('メールアドレス')));
      assert.ok(piiViolations.some((v) => v.includes('電話番号')));
      assert.ok(piiViolations.some((v) => v.includes('部屋番号')));
      assert.ok(piiViolations.some((v) => v.includes('個人名敬称パターン')));

      const abstractWarnings = detectAbstractExpressions(badDraft);
      assert.ok(abstractWarnings.some((w) => w.includes('すぐに')));
      assert.ok(abstractWarnings.some((w) => w.includes('短期間で')));
      assert.ok(abstractWarnings.some((w) => w.includes('sessions_count')));
      assert.ok(abstractWarnings.some((w) => w.includes('period')));
    }

    // 2. スラッグ正規化・エリア紐付け・JSON-LD生成
    {
      assert.equal(sanitizeSlug('Minato Shibaura / Grade3!'), 'minato-shibaura-grade3');
      assert.deepEqual(getMatchingAreaSlugsForLp('meguro'), ['meguro', 'minato', 'meguro_minato']);
      assert.equal(resolveAreaLpPath('minato'), '/personal_swim/meguro');
      assert.equal(resolveAreaLpPath('setagaya'), '/personal_swim/setagaya');

      const record: AioCaseStudyRecord = {
        id: '11111111-1111-4111-8111-111111111111',
        source_record_id: 'memo:test-1',
        slug: 'minato-shibaura-grade3-crawl-25m',
        area_slug: 'minato',
        area_label: '港区芝浦',
        target_profile: '小学3年生・男児',
        title: '【港区・小3男児】顔つけ恐怖から全4回でクロール25m完泳',
        meta_description: '港区芝浦の公営温水プールで全4回（約1ヶ月）でクロール25m完泳を達成したマンツーマン指導事例。',
        fact_summary: {
          age_grade: '小学3年生・男児',
          before_issue: '顔つけに恐怖心があり5mで立っていた',
          facility_type: '港区立公営温水プール',
          sessions_count: '全4回（各60分）',
          period: '約1ヶ月',
          after_result: '息継ぎ付きクロール25m完泳',
        },
        body_sections: {
          before_challenge: '受講前の課題',
          coach_analysis_and_approach: '動作修正 </script><script>alert(1)</script>',
          after_change: '25m完泳',
          parent_voice: '満足しています',
        },
        faq_items: [
          { question: '何回で25m泳げましたか？', answer: '全4回（約1ヶ月）で完泳しました。' },
        ],
        status: 'published',
        published_at: '2026-12-08T00:00:00.000Z',
        created_at: '2026-12-08T00:00:00.000Z',
        updated_at: '2026-12-08T00:00:00.000Z',
      };

      const jsonLd = buildAioCaseStudyJsonLd(record, 'https://swim-partners.com') as {
        '@context': string;
        '@graph': Array<Record<string, unknown>>;
      };
      assert.equal(jsonLd['@context'], 'https://schema.org');
      const types = jsonLd['@graph'].map((node) => node['@type']);
      assert.ok(types.includes('Article'));
      assert.ok(types.includes('FAQPage'));
      assert.ok(types.includes('Service'));
      assert.ok(types.includes('BreadcrumbList'));

      const serialized = serializeJsonLd(jsonLd);
      assert.ok(!serialized.includes('</script>'), 'JSON-LDに</script>が含まれないこと');
    }

    // 3. CRON_SECRET Bearer 認証検証
    {
      delete process.env.CRON_SECRET;
      assert.equal(verifyCronBearerToken('Bearer anything'), false);
      process.env.CRON_SECRET = 'cron_secret_test_value';
      assert.equal(verifyCronBearerToken(null), false);
      assert.equal(verifyCronBearerToken('Bearer wrong'), false);
      assert.equal(verifyCronBearerToken('Bearer cron_secret_test_value'), true);
    }

    // 4. 週次3軸分析サマリー（KPI / エリア需給 / LP別CV / AIO資産）
    {
      assert.equal(classifyAreaSlugFromText('港区芝浦'), 'meguro');
      assert.equal(classifyAreaSlugFromText('新浦安'), 'urayasu');
      assert.deepEqual(extractCoveredAreaSlugsFromText('渋谷、品川、港'), [
        'meguro',
        'shinagawa',
        'setagaya',
      ]);

      const now = new Date('2026-12-08T12:00:00.000Z');
      const summary = buildWeeklyAnalyticsSummary({
        days: 7,
        now,
        lessons: [
          { id: 'l1', lesson_date: '2026-12-07T02:00:00.000Z', location: '港区スポーツセンター', status: 'scheduled', cancelled_at: null },
          { id: 'l2', lesson_date: '2026-12-06T02:00:00.000Z', location: '新浦安プール', status: 'completed', cancelled_at: null },
          { id: 'l3', lesson_date: '2026-12-05T02:00:00.000Z', location: '港区スポーツセンター', status: 'cancelled', cancelled_at: '2026-12-04T00:00:00.000Z' },
        ],
        leads: [
          {
            id: 'lead1',
            created_at: '2026-12-06T00:00:00.000Z',
            assigned_at: '2026-12-07T00:00:00.000Z',
            status: '体験確定',
            area: '港区',
            email: 'a@example.com',
            landing_page: '/personal_swim/meguro?gclid=123',
            utm_source: 'google',
            utm_medium: 'cpc',
          },
          {
            id: 'lead2',
            created_at: '2026-12-05T00:00:00.000Z',
            assigned_at: '2026-12-06T00:00:00.000Z',
            status: '月謝契約完了',
            area: '新浦安',
            email: 'b@example.com',
            landing_page: '/cases/urayasu-case',
            utm_source: 'perplexity',
            utm_medium: 'referral',
          },
        ],
        students: [
          {
            id: 's1',
            status: 'active',
            membership_started_at: '2026-12-07T00:00:00.000Z',
            membership_type_id: 'm_monthly',
            contact_email: 'b@example.com',
          },
          {
            id: 's2',
            status: 'active',
            membership_started_at: '2026-12-07T00:00:00.000Z',
            membership_type_id: 'm_single',
            contact_email: 'single@example.com',
          },
        ],
        membershipTypes: [
          { id: 'm_monthly', name: '月2回プラン（60分）' },
          { id: 'm_single', name: '単発プラン' },
        ],
        coaches: [
          { id: 'c1', role: 'coach', status: 'active', base_area: '港区、品川区' },
        ],
        availabilities: [
          { coach_id: 'c1', area: '港区、渋谷' },
        ],
        aioCases: [
          {
            slug: 'minato-case-1',
            area_slug: 'minato',
            status: 'published',
            published_at: '2026-12-07T00:00:00.000Z',
            created_at: '2026-12-07T00:00:00.000Z',
          },
          {
            slug: 'setagaya-draft-1',
            area_slug: 'setagaya',
            status: 'draft',
            published_at: null,
            created_at: '2026-12-07T00:00:00.000Z',
          },
        ],
      });

      assert.equal(summary.kpi_summary.lessons_completed_count, 2);
      assert.equal(summary.kpi_summary.monthly_target_lessons, 200);
      assert.equal(summary.kpi_summary.trial_applications_count, 2);
      assert.equal(summary.kpi_summary.trial_confirmed_count, 2);
      // lead2 と s1 が同じ email なので重複カウントせず 1 件になること（単発の s2 は除外）
      assert.equal(summary.kpi_summary.monthly_contracts_count, 1);
      assert.equal(summary.kpi_summary.trial_to_member_conversion_rate_percent, 50);

      const meguroArea = summary.area_demand_supply.find((a) => a.area_slug === 'meguro');
      assert.ok(meguroArea);
      assert.equal(meguroArea.active_coaches_count, 1);
      assert.equal(meguroArea.published_aio_cases_count, 1);
      assert.equal(meguroArea.applications_count, 1);

      const caseLp = summary.landing_page_cv.by_landing_page_and_utm.find(
        (x) => x.landing_page === '/cases/urayasu-case'
      );
      assert.ok(caseLp);
      assert.equal(caseLp.utm_source, 'perplexity');
      assert.equal(caseLp.monthly_contracts_count, 1);

      assert.equal(summary.aio_assets.published_count, 1);
      assert.equal(summary.aio_assets.draft_count, 1);
      assert.deepEqual(summary.aio_assets.recent_published_slugs, ['minato-case-1']);
    }

    console.log('✅ All AIO case study & weekly analytics summary tests passed!');
  } finally {
    if (originalCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalCronSecret;
  }
}

runTests();
