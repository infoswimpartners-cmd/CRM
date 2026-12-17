/**
 * Google Tag Manager (GTM) 計測ユーティリティ
 *
 * 公開サイト・商圏LP・申込フォーム・会員マイページを計測対象とし、
 * 管理画面・コーチ画面・認証画面ではタグを読み込まないようパス判定を行います。
 */

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __spGtmInitialized?: boolean;
    __spLastGtmUrl?: string;
  }
}

export type PageGroup =
  | 'public_home'
  | 'area_lp'
  | 'lp_english_swim'
  | 'form_trial'
  | 'form_swim_step'
  | 'form_enroll'
  | 'form_trio'
  | 'member'
  | 'public';

export const GTM_ID_PATTERN = /^GTM-[A-Z0-9]+$/i;

/** 計測対象外とする業務用・認証用パスプレフィックス */
const EXCLUDED_PATH_PREFIXES = [
  '/admin',
  '/coach',
  '/customers',
  '/students',
  '/finance',
  '/settings',
  '/login',
  '/forgot-password',
  '/change-password',
  '/update-password',
  '/auth',
  '/test-modal',
] as const;

const MANAGER_PORTAL_HOST = 'manager.swim-partners.com';

/**
 * 指定された GTM コンテナIDが妥当な形式（GTM-XXXX）か検証する
 */
export function isValidGtmId(id: string | null | undefined): boolean {
  if (!id) return false;
  return GTM_ID_PATTERN.test(id.trim());
}

/**
 * 環境変数から GTM コンテナID（GTM-XXXXXXX）を解決する
 * NEXT_PUBLIC_GTM_ID を優先し、未設定時は GTM_ID を参照する
 */
export function resolveGtmId(
  env: Record<string, string | undefined> = process.env
): string | null {
  const rawId = env.NEXT_PUBLIC_GTM_ID?.trim() || env.GTM_ID?.trim();
  if (!rawId || !GTM_ID_PATTERN.test(rawId)) {
    return null;
  }
  return rawId;
}

/**
 * パスが対象プレフィックスに完全一致または配下パスとして該当するか判定する
 */
function matchesPathPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * 指定パス・ホスト名がアクセス解析（GTM）の除外対象かどうかを判定する
 */
export function isExcludedPath(
  pathname: string | null | undefined,
  hostname?: string | null
): boolean {
  if (!pathname) return true;
  const normalized = pathname.trim();
  if (!normalized) return true;

  if (normalized === '/') {
    const cleanHost = (hostname || '').toLowerCase().split(':')[0];
    return cleanHost === MANAGER_PORTAL_HOST;
  }

  return EXCLUDED_PATH_PREFIXES.some((prefix) =>
    matchesPathPrefix(normalized, prefix)
  );
}

/**
 * 指定パスがアクセス解析（GTM）の計測対象かどうかを判定する
 */
export function isTrackablePath(
  pathname: string | null | undefined,
  hostname?: string | null
): boolean {
  if (!pathname || !pathname.trim()) return false;
  return !isExcludedPath(pathname, hostname);
}

/**
 * パスに応じたページグループ分類を返す
 */
export function getPageGroup(pathname: string | null | undefined): PageGroup {
  const normalized = (pathname || '').trim();
  if (normalized === '/' || normalized === '/site') return 'public_home';
  if (matchesPathPrefix(normalized, '/english-swim')) return 'lp_english_swim';
  if (matchesPathPrefix(normalized, '/personal_swim')) return 'area_lp';
  if (matchesPathPrefix(normalized, '/trial')) return 'form_trial';
  if (matchesPathPrefix(normalized, '/swim-step')) return 'form_swim_step';
  if (matchesPathPrefix(normalized, '/enroll')) return 'form_enroll';
  if (matchesPathPrefix(normalized, '/trio')) return 'form_trio';
  if (
    matchesPathPrefix(normalized, '/member') ||
    matchesPathPrefix(normalized, '/withdraw')
  ) {
    return 'member';
  }
  return 'public';
}

/**
 * GTM 初期化スクリプト文字列を生成する
 * - gtm.start の直前に初回 page_group と page_path を dataLayer へ同期プッシュする
 * - window.__spGtmInitialized によりレイアウト跨ぎ遷移時の二重注入を抑止する
 * - GTM 単独運用時でも SiteEngagementTracker 等の window.gtag('event', ...) が届くよう互換関数を定義する
 */
export function buildGtmInitScript(
  gtmId: string,
  initialPageGroup: PageGroup,
  initialPagePath: string
): string {
  const safeGtmId = JSON.stringify(gtmId.trim());
  const safePageGroup = JSON.stringify(initialPageGroup);
  const safePagePath = JSON.stringify(initialPagePath);

  return [
    'window.dataLayer = window.dataLayer || [];',
    'window.gtag = window.gtag || function(){window.dataLayer.push(arguments);};',
    'if (!window.__spGtmInitialized) {',
    '  window.__spGtmInitialized = true;',
    `  var __spInitialPath = (window.location.pathname + window.location.search) || ${safePagePath};`,
    `  window.dataLayer.push({ page_group: ${safePageGroup}, page_path: __spInitialPath });`,
    '  (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({"gtm.start":',
    '  new Date().getTime(),event:"gtm.js"});var f=d.getElementsByTagName(s)[0],',
    '  j=d.createElement(s),dl=l!="dataLayer"?"&l="+l:"";j.async=true;j.src=',
    '  "https://www.googletagmanager.com/gtm.js?id="+i+dl;f.parentNode.insertBefore(j,f);',
    `  })(window,document,"script","dataLayer",${safeGtmId});`,
    '  window.dataLayer.push({',
    '    event: "sp_page_view",',
    '    page_path: __spInitialPath,',
    '    page_location: window.location.href,',
    '    page_title: document.title,',
    `    page_group: ${safePageGroup},`,
    '  });',
    '  window.__spLastGtmUrl = __spInitialPath;',
    '}',
  ].join('\n');
}

/**
 * 計測対象ページでのみ window.dataLayer へペイロードを送信する
 */
export function pushDataLayer(payload: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    if (!isTrackablePath(window.location.pathname, window.location.hostname)) {
      return;
    }
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(payload);
  } catch {
    // 計測エラーで本体のUI操作を妨げない
  }
}

export interface FormStepEventParams {
  formType: string;
  step: string;
  isLiff?: boolean;
  metadata?: Record<string, string | number | boolean | undefined>;
}

/**
 * フォームのステップ遷移・離脱イベントを GTM dataLayer へ送信する（PII は含めない）
 */
export function pushFormStepEvent(params: FormStepEventParams): void {
  pushDataLayer({
    event: 'sp_form_event',
    form_type: params.formType,
    form_step: params.step,
    is_liff: Boolean(params.isLiff),
    ...(params.metadata || {}),
  });
}
