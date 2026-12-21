import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AREA_SEO_AUDIT_DATA,
  containsConcretePoolName,
  getAllAreaStaticParams,
  getAllStructuredAreaServedNames,
  getAreaBySlugOrId,
  getAreaRegionGroups,
  getOfficialMunicipalityNames,
} from '../../src/lib/area-seo-audit';
import { buildBusinessExpansionAnalytics } from '../../src/lib/site/business-expansion-analytics';
import { resolveArticleSkillPreset } from '../../src/lib/trial-form-utils';

function runTests() {
  const newSlugs = ['chiyoda', 'arakawa', 'matsudo', 'ibaraki', 'kobe'] as const;

  // 1. 新規5商圏の解決・静的パラメータ・構造化自治体名検証
  assert.equal(AREA_SEO_AUDIT_DATA.length, 32, '既存27商圏 + 新規5商圏 = 32商圏であること');

  const staticParams = new Set(getAllAreaStaticParams().map((p) => p.area));
  const allServedNames = getAllStructuredAreaServedNames();
  assert.ok(allServedNames.includes('兵庫県'), '全構造化エリア名に兵庫県が含まれること');

  for (const slug of newSlugs) {
    const area = getAreaBySlugOrId(slug);
    assert.ok(area, `${slug} が getAreaBySlugOrId で取得できること`);
    assert.equal(area.hasDedicatedLp, true, `${slug} は専用LP有効であること`);
    assert.equal(area.dedicatedLpPath, `/personal_swim/${slug}`);
    assert.ok(staticParams.has(slug), `${slug} が generateStaticParams に含まれること`);
    const municipalities = getOfficialMunicipalityNames(area);
    assert.ok(municipalities.length > 0, `${slug} の正式自治体名が定義されていること`);
    for (const m of municipalities) {
      assert.ok(allServedNames.includes(m), `${m} が全構造化エリア名に含まれること`);
    }
  }

  // 地域グループ振り分け（神戸が関西グループに含まれること）
  const regionGroups = getAreaRegionGroups();
  const kansaiGroup = regionGroups.find((g) => g.groupId === 'osaka');
  assert.ok(kansaiGroup, '関西グループが存在すること');
  assert.ok(kansaiGroup.areas.some((a) => a.slug === 'ibaraki'), '茨木市が関西グループに含まれること');
  assert.ok(kansaiGroup.areas.some((a) => a.slug === 'kobe'), '神戸市が関西グループに含まれること');

  // 2. 全32商圏の公開フィールドにおける具体プール施設名ゼロ（コンプライアンス厳守）
  for (const area of AREA_SEO_AUDIT_DATA) {
    const textChunks = [
      area.areaName,
      area.diagnosisSummary,
      area.actionAdvice,
      ...area.nearestStations.flatMap((s) => [s.stationName, s.lineInfo, s.areaNote, s.targetHint]),
      ...area.majorFacilities.flatMap((f) => [f.name, f.address, f.poolSpecs, f.features]),
    ].join(' ');
    const violations = containsConcretePoolName(textChunks);
    assert.deepEqual(
      violations,
      [],
      `${area.slug} に具体的な公営プール施設名が混入しないこと: ${violations.join(', ')}`
    );
  }

  // 3. business-expansion-analytics で新規5商圏＋中央区が未開拓一覧から除外されること
  const result = buildBusinessExpansionAnalytics({
    now: new Date('2026-12-21T00:00:00Z'),
    days: 30,
    ga4Pages: [],
    ga4Cities: [
      { region: 'Tokyo', regionJa: '東京都', city: 'Chiyoda City', cityJa: '千代田区', sessions: 12, engagedSessions: 8, pageviews: 15, keyEvents: 0 },
      { region: 'Tokyo', regionJa: '東京都', city: 'Chuo City', cityJa: '中央区', sessions: 20, engagedSessions: 14, pageviews: 28, keyEvents: 0 },
      { region: 'Tokyo', regionJa: '東京都', city: 'Arakawa City', cityJa: '荒川区', sessions: 8, engagedSessions: 5, pageviews: 10, keyEvents: 0 },
      { region: 'Chiba', regionJa: '千葉県', city: 'Matsudo', cityJa: '松戸市', sessions: 7, engagedSessions: 5, pageviews: 10, keyEvents: 0 },
      { region: 'Osaka', regionJa: '大阪府', city: 'Ibaraki', cityJa: '茨木市', sessions: 4, engagedSessions: 3, pageviews: 6, keyEvents: 0 },
      { region: 'Hyogo', regionJa: '兵庫県', city: 'Kobe', cityJa: '神戸市', sessions: 10, engagedSessions: 7, pageviews: 14, keyEvents: 0 },
      { region: 'Tokyo', regionJa: '東京都', city: 'Ota City', cityJa: '大田区', sessions: 15, engagedSessions: 10, pageviews: 20, keyEvents: 0 },
    ],
    gscData: null,
    accessLogs: [],
    leads: [],
    coaches: [],
    availabilities: [],
  });

  const untappedCities = result.untapped_opportunities.map((u) => u.city_name);
  for (const covered of ['千代田区', '中央区', '荒川区', '松戸市', '茨木市', '神戸市']) {
    assert.equal(
      untappedCities.includes(covered),
      false,
      `既存LPカバー済みの ${covered} は untapped_opportunities に含まれないこと`
    );
  }
  assert.ok(untappedCities.includes('大田区'), '未開拓の大田区は引き続き検知されること');

  // 4. /faq ヒーロー2択CTAおよび /swimmingcoach メタ最適化の静的確認
  const faqSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/site/faq/page.tsx'),
    'utf8'
  );
  assert.ok(faqSource.includes('/trial?pos=faq_hero'), '/faq ヒーローに体験予約CTAがあること');
  assert.ok(faqSource.includes("page: '/faq'"), '/faq ヒーローにLINE相談CTAがあること');
  assert.ok(faqSource.includes('rel="nofollow noopener noreferrer"'), '/faq LINEリンクにnofollowが付いていること');

  const coachSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/site/swimmingcoach/page.tsx'),
    'utf8'
  );
  assert.ok(
    coachSource.includes("title: 'プロ水泳コーチのご紹介（指導歴10年〜34年・初回体験6,000円）'"),
    '/swimmingcoach のメタタイトルが最適化されていること'
  );
  assert.ok(coachSource.includes('兵庫'), '/swimmingcoach の対応エリアに兵庫が追記されていること');

  // 5. resolveArticleSkillPreset の機会KW記事対応検証
  assert.equal(
    resolveArticleSkillPreset('swim-school-level-test-stuck')?.presetSkill,
    '25mを完泳したい'
  );
  assert.equal(
    resolveArticleSkillPreset('kids-swim-guarantee-package')?.presetSkill,
    '25mを完泳したい'
  );
  assert.equal(
    resolveArticleSkillPreset('adult-private-swimming')?.presetSkill,
    '大人・健康維持・マスターズ'
  );
  assert.equal(
    resolveArticleSkillPreset('flutter-kick-technique-adult')?.presetSkill,
    '大人・健康維持・マスターズ'
  );
  assert.equal(
    resolveArticleSkillPreset('swimming_tips_up')?.presetSkill,
    'フォーム改善・楽に泳ぐ'
  );
  assert.equal(resolveArticleSkillPreset('unknown-slug'), null);

  console.log('✅ All P1 SEO & area LP tests passed!');
}

runTests();
