import assert from 'node:assert/strict';
import {
  buildGtmInitScript,
  getPageGroup,
  isExcludedPath,
  isTrackablePath,
  isValidGtmId,
  resolveGtmId,
} from '../../src/lib/gtm';

function runTests() {
  // 1. resolveGtmId / isValidGtmId の検証
  assert.equal(
    resolveGtmId({ NEXT_PUBLIC_GTM_ID: 'GTM-NS4WBD7K' }),
    'GTM-NS4WBD7K',
    'NEXT_PUBLIC_GTM_ID が妥当な場合はそのまま返ること'
  );
  assert.equal(
    resolveGtmId({ NEXT_PUBLIC_GTM_ID: '  GTM-NS4WBD7K  ' }),
    'GTM-NS4WBD7K',
    '前後の空白をトリムして返ること'
  );
  assert.equal(
    resolveGtmId({ GTM_ID: 'GTM-ABC1234' }),
    'GTM-ABC1234',
    'フォールバックとして GTM_ID を解決できること'
  );
  assert.equal(resolveGtmId({}), null, '未設定時は null を返すこと');
  assert.equal(
    resolveGtmId({ NEXT_PUBLIC_GTM_ID: 'G-JQVL8T3X7W' }),
    null,
    'GA4 測定ID（G-）は GTM ID として無効であること'
  );
  assert.equal(isValidGtmId('GTM-NS4WBD7K'), true);
  assert.equal(isValidGtmId('GTM-XXXX<script>'), false);

  // 2. isExcludedPath / isTrackablePath の検証
  // 公開サイト（swim-partners.com 等）の '/' は計測対象
  assert.equal(isExcludedPath('/', 'swim-partners.com'), false, '公開サイトのトップは対象');
  assert.equal(isTrackablePath('/', 'swim-partners.com'), true);

  // 管理ポータル（manager.swim-partners.com）の '/' は除外
  assert.equal(
    isExcludedPath('/', 'manager.swim-partners.com'),
    true,
    '管理ポータルのルートは除外であること'
  );
  assert.equal(isTrackablePath('/', 'manager.swim-partners.com'), false);

  // 公開LP・フォーム・会員マイページは計測対象
  const trackablePaths = [
    '/site',
    '/english-swim',
    '/pricing',
    '/personal_swim/shinagawa',
    '/trial',
    '/swim-step',
    '/swim-step/success',
    '/enroll',
    '/enroll/success',
    '/trio',
    '/member/dashboard',
    '/member/reservation',
    '/withdraw',
    '/privacy',
    '/terms',
  ];
  for (const path of trackablePaths) {
    assert.equal(isExcludedPath(path, 'swim-partners.com'), false, `${path} は除外されないこと`);
    assert.equal(isTrackablePath(path, 'swim-partners.com'), true, `${path} は計測対象であること`);
  }

  // 管理画面・コーチ画面・認証画面は常に除外
  const excludedPaths = [
    '/admin',
    '/admin/analytics',
    '/coach',
    '/coach/schedule',
    '/customers',
    '/customers/123',
    '/students',
    '/finance',
    '/settings',
    '/login',
    '/forgot-password',
    '/change-password',
    '/update-password',
    '/auth/callback',
    '/test-modal',
  ];
  for (const path of excludedPaths) {
    assert.equal(isExcludedPath(path, 'manager.swim-partners.com'), true, `${path} は除外であること`);
    assert.equal(isTrackablePath(path, 'manager.swim-partners.com'), false, `${path} は非計測であること`);
  }
  assert.equal(isExcludedPath(''), true);
  assert.equal(isExcludedPath(null), true);

  // 3. getPageGroup の検証
  assert.equal(getPageGroup('/'), 'public_home');
  assert.equal(getPageGroup('/site'), 'public_home');
  assert.equal(getPageGroup('/english-swim'), 'lp_english_swim');
  assert.equal(getPageGroup('/personal_swim/shinagawa'), 'area_lp');
  assert.equal(getPageGroup('/trial'), 'form_trial');
  assert.equal(getPageGroup('/swim-step'), 'form_swim_step');
  assert.equal(getPageGroup('/swim-step/success'), 'form_swim_step');
  assert.equal(getPageGroup('/enroll'), 'form_enroll');
  assert.equal(getPageGroup('/enroll/success'), 'form_enroll');
  assert.equal(getPageGroup('/trio'), 'form_trio');
  assert.equal(getPageGroup('/member/dashboard'), 'member');
  assert.equal(getPageGroup('/withdraw'), 'member');
  assert.equal(getPageGroup('/pricing'), 'public');
  assert.equal(getPageGroup('/site/pricing'), 'public');
  assert.equal(getPageGroup('/privacy'), 'public');

  // 4. buildGtmInitScript の検証
  const initScript = buildGtmInitScript('GTM-NS4WBD7K', 'area_lp', '/personal_swim/shinagawa');
  const pageGroupPushIndex = initScript.indexOf('page_group: "area_lp"');
  const gtmStartIndex = initScript.indexOf('"gtm.start"');
  const spPageViewIndex = initScript.indexOf('event: "sp_page_view"');

  assert.ok(pageGroupPushIndex !== -1, 'page_group がスクリプト内に含まれること');
  assert.ok(gtmStartIndex !== -1, 'gtm.start がスクリプト内に含まれること');
  assert.ok(spPageViewIndex !== -1, '初回 sp_page_view イベントがスクリプト内に含まれること');
  assert.ok(
    pageGroupPushIndex < gtmStartIndex && gtmStartIndex < spPageViewIndex,
    'page_group 先行プッシュ → gtm.start → 初回 sp_page_view の順で送出されること'
  );
  assert.ok(
    initScript.includes('window.__spGtmInitialized'),
    'レイアウト跨ぎ遷移の二重注入防止ガードが含まれること'
  );
  assert.ok(
    initScript.includes('window.__spLastGtmUrl'),
    '初回と遷移時の二重発火防止用の URL 記録が含まれること'
  );
  assert.ok(
    initScript.includes('window.gtag = window.gtag ||'),
    'SiteEngagementTracker 向けの window.gtag フォールバックが含まれること'
  );
  assert.ok(
    initScript.includes('"GTM-NS4WBD7K"'),
    'GTM コンテナID が JSON 文字列として安全に埋め込まれること'
  );

  console.log('✅ tests/unit/gtm.test.ts: All assertions passed!');
}

runTests();
