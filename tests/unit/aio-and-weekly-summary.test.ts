import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildAioCaseStudyJsonLd,
  detectAbstractExpressions,
  detectPiiViolations,
  getMatchingAreaSlugsForLp,
  normalizeStudioUrl,
  parseExternalAioCaseStudyInput,
  resolveAreaLpPath,
  sanitizeSlug,
  scrubPiiFromInput,
  serializeJsonLd,
  verifyCronBearerToken,
  type AioCaseStudyRecord,
  type AioGeneratedDraft,
} from '../../src/lib/aio-case-studies';
import { buildAioCaseStudyStudioHtml, escapeHtml } from '../../src/lib/aio-studio-html';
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
        studio_url: null,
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

    // 6. STUDIO用HTML生成 & HTMLエスケープ & JSON-LD検証
    {
      assert.equal(
        escapeHtml('<script>alert("x&y")</script>'),
        '&lt;script&gt;alert(&quot;x&amp;y&quot;)&lt;/script&gt;'
      );

      const sampleRecord: AioCaseStudyRecord = {
        id: 'case-studio-1',
        source_record_id: null,
        studio_url: null,
        slug: 'minato-shibaura-crawl-25m',
        area_slug: 'minato',
        area_label: '港区芝浦',
        target_profile: '小学3年生・男児',
        title: '【港区芝浦・小3】息継ぎ苦手から全4回でクロール25m完泳<script>alert(1)</script>',
        meta_description: '港区芝浦の公営プールで全4回・約1ヶ月の指導によりクロール25m完泳を達成。',
        fact_summary: {
          age_grade: '小学3年生・男児',
          before_issue: '息継ぎ時に頭が上がり5mで失速',
          facility_type: '港区内の公営温水プール',
          sessions_count: '全4回（各60分）',
          period: '約1ヶ月',
          after_result: '息継ぎ付きクロール25mを余裕を持って完泳',
        },
        body_sections: {
          before_challenge: '1段目の課題説明\n2行目 <img src=x onerror=alert(1)>\n\n2段目の補足',
          coach_analysis_and_approach: '片手クロールと呼吸タイミングを修正。',
          after_change: '4回目終了時に25m完泳を達成。',
          parent_voice: '親御様の声テスト </script><script>alert(2)</script>',
        },
        faq_items: [
          {
            question: '何回で25m泳げるようになりますか？',
            answer: '本事例では全4回（約1ヶ月）で25m完泳に至りました。',
          },
        ],
        status: 'published',
        published_at: '2026-12-08T00:00:00Z',
        created_at: '2026-12-08T00:00:00Z',
        updated_at: '2026-12-08T00:00:00Z',
      };

      const html = buildAioCaseStudyStudioHtml(sampleRecord);
      assert.ok(html.includes('30秒ファクトサマリー'), '30秒ファクトサマリーが含まれること');
      assert.ok(html.includes('受講前の課題（Before）'), 'Before見出しが含まれること');
      assert.ok(html.includes('プロコーチのフォーム分析と指導アプローチ'), '分析見出しが含まれること');
      assert.ok(html.includes('受講後の変化と成果（After）'), 'After見出しが含まれること');
      assert.ok(html.includes('受講者・保護者の声'), '保護者の声見出しが含まれること');
      assert.ok(html.includes('よくある質問（Q&amp;A）'), 'FAQ見出しが含まれること');
      assert.ok(
        html.includes('https://manager.swim-partners.com/trial?area=minato'),
        '体験申込URLが含まれること'
      );
      assert.ok(html.includes('https://lin.ee/qBxQj0v'), '公式LINE URLが含まれること');
      assert.ok(!html.includes('<script>alert'), '生の<script>タグが混入しないこと');
      assert.ok(!html.includes('<img src=x'), '生のHTMLタグが混入しないこと');
      assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), 'タイトル内scriptがエスケープされること');
      assert.ok(html.includes('<p style="margin: 0 0 1em;">1段目の課題説明<br>'), '単一改行が<br>に変換されること');

      // JSON-LD scriptタグが末尾1つのみで安全にパース可能であること
      const scriptMatches = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) || [];
      assert.equal(scriptMatches.length, 1, 'JSON-LD scriptタグが1つのみ出力されること');
      const jsonText = scriptMatches[0]
        .replace('<script type="application/ld+json">', '')
        .replace('</script>', '');
      const parsedJsonLd = JSON.parse(jsonText) as { '@graph': Array<Record<string, unknown>> };
      const types = parsedJsonLd['@graph'].map((node) => node['@type']);
      assert.ok(types.includes('Article'), 'Articleスキーマが含まれること');
      assert.ok(types.includes('Service'), 'Serviceスキーマが含まれること');
      assert.ok(types.includes('FAQPage'), 'FAQPageスキーマが含まれること');
      assert.ok(
        jsonText.includes('https://swim-partners.com/cases/minato-shibaura-crawl-25m'),
        'STUDIO公式サイトURLがJSON-LDに含まれること'
      );

      // studio_url 設定時は JSON-LD の正規 URL が studio_url に優先されること
      const customStudioHtml = buildAioCaseStudyStudioHtml({
        ...sampleRecord,
        studio_url: 'https://swim-partners.com/voice/minato-custom',
      });
      assert.ok(
        customStudioHtml.includes('https://swim-partners.com/voice/minato-custom'),
        '保存済みstudio_urlがJSON-LDの正規URLとして出力されること'
      );
    }

    // 7. /cases の noindex 設定および sitemap.ts からの除外検証
    {
      const repoRoot = path.resolve(__dirname, '../..');
      const casesIndexSrc = fs.readFileSync(path.join(repoRoot, 'src/app/cases/page.tsx'), 'utf8');
      const casesSlugSrc = fs.readFileSync(
        path.join(repoRoot, 'src/app/cases/[slug]/page.tsx'),
        'utf8'
      );
      const sitemapSrc = fs.readFileSync(path.join(repoRoot, 'src/app/sitemap.ts'), 'utf8');

      assert.match(casesIndexSrc, /robots:\s*\{\s*index:\s*false,\s*follow:\s*false/, '/cases に noindex/nofollow が設定されていること');

      const indexFalseMatches = casesSlugSrc.match(/index:\s*false/g) || [];
      const followFalseMatches = casesSlugSrc.match(/follow:\s*false/g) || [];
      assert.equal(indexFalseMatches.length, 2, '/cases/[slug] の両方の metadata 返却箇所に index: false があること');
      assert.equal(followFalseMatches.length, 2, '/cases/[slug] の両方の metadata 返却箇所に follow: false があること');

      assert.ok(!sitemapSrc.includes('/cases'), 'sitemap.ts に /cases が含まれないこと');
      assert.ok(
        !sitemapSrc.includes('getPublishedCaseStudies'),
        'sitemap.ts が getPublishedCaseStudies を参照しないこと'
      );
    }

    // 8. normalizeStudioUrl & parseExternalAioCaseStudyInput（外部生成済み記事の直接登録）
    {
      assert.deepEqual(normalizeStudioUrl(''), { url: null });
      assert.deepEqual(normalizeStudioUrl(null), { url: null });
      assert.deepEqual(normalizeStudioUrl(' https://swim-partners.com/cases/a '), {
        url: 'https://swim-partners.com/cases/a',
      });
      const badUrl = normalizeStudioUrl('javascript:alert(1)');
      assert.ok(badUrl.error, 'http/https以外はエラーになること');

      // JSONコードブロック貼り付け + PII自動マスキング
      const jsonInput = parseExternalAioCaseStudyInput({
        rawText: `\`\`\`json
{
  "title": "【目黒区・小2】鈴木花子ちゃんの顔つけ克服と全3回でバタ足10m",
  "slug": "meguro-grade2-kick-10m",
  "fact_summary": {
    "age_grade": "小学2年生・女児",
    "before_issue": "水に顔をつけることが苦手",
    "facility_type": "目黒区内の公営プール",
    "sessions_count": "全3回（各60分）",
    "period": "3週間",
    "after_result": "バタ足10mを笑顔で完泳"
  },
  "body_sections": {
    "before_challenge": "鈴木花子ちゃん（連絡先: 090-1111-2222）は水への恐怖がありました。",
    "coach_analysis_and_approach": "段階的な水中呼吸と姿勢修正を行いました。",
    "after_change": "3回目終了時に10m完泳を達成。",
    "parent_voice": "すぐに効果が出て嬉しいです。"
  },
  "faq_items": [
    { "question": "何回で慣れますか？", "answer": "本事例では全3回（3週間）で10m完泳しました。" }
  ]
}
\`\`\``,
        areaSlug: 'meguro',
        areaLabel: '目黒区',
        forbiddenNames: ['鈴木 花子'],
      });
      assert.equal(jsonInput.draft.area_slug, 'meguro');
      assert.equal(jsonInput.draft.slug, 'meguro-grade2-kick-10m');
      assert.ok(!jsonInput.draft.title.includes('鈴木花子'), 'タイトル内の氏名がマスクされること');
      assert.ok(!jsonInput.draft.body_sections.before_challenge.includes('090-1111-2222'), '電話番号がマスクされること');
      assert.ok(!jsonInput.draft.body_sections.parent_voice.includes('すぐに'), '抽象語が置換されること');
      assert.equal(jsonInput.draft.faq_items.length, 1);

      // Markdownテキスト貼り付け
      const mdInput = parseExternalAioCaseStudyInput({
        rawText: `# 【世田谷区・小4】呼吸時の沈み込み改善から全5回で25m完泳

受講回数: 全5回（各60分）
達成期間: 約1ヶ月半
受講場所: 世田谷区の公営温水プール

## 受講前の課題
息継ぎのたびに足が止まり、10mで苦しくなっていました。

## プロコーチの指導アプローチ
ローリング角度と吐く息のリズムを修正しました。

## 受講後の変化
5回目でクロール25m完泳を達成しました。

## 保護者の声
「原因がはっきり分かりました。」

## よくある質問
Q. 体験レッスンだけでも受けられますか？
A. はい、初回60分の体験レッスンをご案内しています。`,
        areaSlug: 'setagaya',
        areaLabel: '世田谷区',
        targetProfile: '小学4年生',
      });
      assert.equal(mdInput.draft.title, '【世田谷区・小4】呼吸時の沈み込み改善から全5回で25m完泳');
      assert.equal(mdInput.draft.fact_summary.sessions_count, '全5回（各60分）');
      assert.equal(mdInput.draft.fact_summary.period, '約1ヶ月半');
      assert.ok(mdInput.draft.body_sections.before_challenge.includes('10mで苦しく'));
      assert.ok(mdInput.draft.body_sections.coach_analysis_and_approach.includes('ローリング角度'));
      assert.ok(mdInput.draft.body_sections.after_change.includes('25m完泳'));
      assert.ok(mdInput.draft.body_sections.parent_voice.includes('原因がはっきり'));
      assert.equal(mdInput.draft.faq_items.length, 1);
    }

    console.log('✅ All AIO case study & weekly analytics summary tests passed!');
  } finally {
    if (originalCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalCronSecret;
  }
}

runTests();
