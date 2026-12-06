/**
 * GA4 Measurement Protocol 用の client_id / session_id / UTM / ランディングページ
 * 抽出・正規化・PII除外ユーティリティ（クライアント・サーバー共用）
 */

export const SP_ATTRIBUTION_COOKIE_NAME = 'sp_ga_attribution';
export const SP_ATTRIBUTION_STORAGE_KEY = 'swim_partners_ga_attribution_v1';

export interface GA4AttributionData {
  gaClientId?: string;
  gaSessionId?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  landingPage?: string;
  capturedAt?: string;
}

// URL クエリから GA4 送信時に許可する非PIIの計測用パラメータのみをホワイトリスト管理
const ALLOWED_GA4_QUERY_KEYS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gclid',
  'fbclid',
  'yclid',
  'msclkid',
  'type',
  'pos',
]);

// GA4 イベントパラメータとして絶対に送信してはならない個人特定情報（PII）キー
const BLOCKED_PII_PARAM_KEYS = new Set([
  'email',
  'contact_email',
  'phone',
  'contact_phone',
  'tel',
  'name',
  'full_name',
  'kana',
  'full_name_kana',
  'dob',
  'birth_date',
  'birthday',
  'address',
  'ip',
  'ip_address',
  'referrer_name',
  'referrername',
  'second_student_name',
  'second_student_kana',
  'notes',
]);

const DEFAULT_PUBLIC_ORIGIN = 'https://swim-partners.com';

function cleanString(value: unknown, maxLength = 256): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

/**
 * GA4 `_ga` Cookie 値から client_id を抽出する
 * 例: "GA1.1.1234567890.1700000000" -> "1234567890.1700000000"
 *     "1234567890.1700000000" -> "1234567890.1700000000"
 */
export function parseGaClientId(rawValue?: string | null): string | undefined {
  const value = cleanString(rawValue, 128);
  if (!value) return undefined;

  // GA1.x.<part1>.<part2> 形式
  const gaPrefixMatch = value.match(/^GA\d+\.\d+\.(.+)$/i);
  const candidate = gaPrefixMatch ? gaPrefixMatch[1].trim() : value;

  // メールアドレスやスペース等を含む不正値を除外
  if (!candidate || /[\s@]/.test(candidate)) return undefined;
  // 標準的な GA4 client_id（英数字・ドット・ハイフン・アンダースコアのみ）
  if (!/^[A-Za-z0-9._-]{3,128}$/.test(candidate)) return undefined;

  return candidate;
}

/**
 * GA4 `_ga_<CONTAINER_ID>` Cookie 値または直接値から session_id（数値文字列）を抽出する
 * - GS1 形式: "GS1.1.1700000000.1.1.1700000100.0.0.0" -> "1700000000"
 * - GS2 形式: "GS2.1.s1700000000$o1$g1$t1700000100$j0$l0$h0" -> "1700000000"
 * - 数値文字列直接指定: "1700000000" -> "1700000000"
 */
export function parseGaSessionId(rawValue?: string | null): string | undefined {
  const value = cleanString(rawValue, 256);
  if (!value) return undefined;

  if (/^\d{8,15}$/.test(value)) {
    return value;
  }

  // GS2.1.s<sessionId>$... 形式
  const gs2Match = value.match(/^GS2\.\d+\.(?:[^$]*\$)*s(\d{8,15})(?:\$|$)/i);
  if (gs2Match?.[1]) {
    return gs2Match[1];
  }

  // GS1.1.<sessionId>.... 形式
  const gs1Match = value.match(/^GS1\.\d+\.(\d{8,15})(?:\.|$)/i);
  if (gs1Match?.[1]) {
    return gs1Match[1];
  }

  return undefined;
}

/**
 * Cookie 文字列（`document.cookie` や HTTP `Cookie` ヘッダ）を Map に分解する
 */
export function parseCookieHeader(cookieHeader?: string | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!cookieHeader) return map;

  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      map.set(key, decodeURIComponent(rawVal));
    } catch {
      map.set(key, rawVal);
    }
  }
  return map;
}

/**
 * ランディングページ文字列をサニタイズする（PIIクエリパラメータを完全除外）
 * パスまたは URL を受け取り、安全なパスまたは URL を返す
 */
export function sanitizeLandingPage(rawLandingPage?: string | null): string | undefined {
  const value = cleanString(rawLandingPage, 1024);
  if (!value) return undefined;

  try {
    const isAbsolute = /^https?:\/\//i.test(value);
    const parsed = new URL(value, DEFAULT_PUBLIC_ORIGIN);

    // 許可された非PIIクエリパラメータのみ残す
    const safeParams = new URLSearchParams();
    parsed.searchParams.forEach((v, k) => {
      const lowerKey = k.toLowerCase();
      if (ALLOWED_GA4_QUERY_KEYS.has(lowerKey) && v.trim()) {
        safeParams.set(lowerKey, v.trim().slice(0, 200));
      }
    });

    const queryString = safeParams.toString();
    if (isAbsolute) {
      return `${parsed.origin}${parsed.pathname}${queryString ? `?${queryString}` : ''}`;
    }
    return `${parsed.pathname}${queryString ? `?${queryString}` : ''}`;
  } catch {
    // URL パース不可時はクエリ部分を落としてパスだけ安全に残す
    const withoutQuery = value.split('?')[0]?.split('#')[0]?.trim();
    if (!withoutQuery) return undefined;
    return withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`;
  }
}

/**
 * ランディングページのパス部分のみを取得する（クエリなし・PIIなし）
 */
export function extractLandingPagePath(rawLandingPage?: string | null): string | undefined {
  const sanitized = sanitizeLandingPage(rawLandingPage);
  if (!sanitized) return undefined;

  try {
    const parsed = new URL(sanitized, DEFAULT_PUBLIC_ORIGIN);
    return parsed.pathname || '/';
  } catch {
    return sanitized.split('?')[0] || undefined;
  }
}

/**
 * URL または Referer 文字列から UTM パラメータを抽出する
 */
export function extractUtmFromUrl(rawUrl?: string | null): Partial<GA4AttributionData> {
  const value = cleanString(rawUrl, 2048);
  if (!value) return {};

  try {
    const parsed = new URL(value, DEFAULT_PUBLIC_ORIGIN);
    return {
      utmSource: cleanString(parsed.searchParams.get('utm_source'), 128),
      utmMedium: cleanString(parsed.searchParams.get('utm_medium'), 128),
      utmCampaign: cleanString(parsed.searchParams.get('utm_campaign'), 128),
      utmTerm: cleanString(parsed.searchParams.get('utm_term'), 128),
      utmContent: cleanString(parsed.searchParams.get('utm_content'), 128),
    };
  } catch {
    return {};
  }
}

/**
 * URLSearchParams からアトリビューション情報を抽出する
 */
export function extractAttributionFromSearchParams(
  searchParams: URLSearchParams,
  fallbackLandingPage?: string | null
): GA4AttributionData {
  const gaClientId = parseGaClientId(
    searchParams.get('client_id') ||
      searchParams.get('ga_client_id') ||
      searchParams.get('cid')
  );
  const gaSessionId = parseGaSessionId(
    searchParams.get('session_id') ||
      searchParams.get('ga_session_id')
  );
  const rawLanding =
    searchParams.get('landing_page') ||
    searchParams.get('lp') ||
    searchParams.get('page') ||
    fallbackLandingPage ||
    undefined;

  return {
    gaClientId,
    gaSessionId,
    utmSource: cleanString(searchParams.get('utm_source'), 128),
    utmMedium: cleanString(searchParams.get('utm_medium'), 128),
    utmCampaign: cleanString(searchParams.get('utm_campaign'), 128),
    utmTerm: cleanString(searchParams.get('utm_term'), 128),
    utmContent: cleanString(searchParams.get('utm_content'), 128),
    landingPage: sanitizeLandingPage(rawLanding),
  };
}

/**
 * Cookie マップから `_ga`, `_ga_<ID>`, `sp_ga_attribution` を抽出・統合する
 */
export function extractAttributionFromCookieMap(
  cookieMap: Map<string, string>,
  measurementId?: string | null
): GA4AttributionData {
  const gaCookieClientId = parseGaClientId(cookieMap.get('_ga'));

  // _ga_<CONTAINER_ID> の優先検索
  let gaCookieSessionId: string | undefined;
  const containerSuffix = measurementId?.trim().replace(/^G-/i, '');
  if (containerSuffix) {
    gaCookieSessionId = parseGaSessionId(cookieMap.get(`_ga_${containerSuffix}`));
  }
  if (!gaCookieSessionId) {
    for (const [key, val] of cookieMap.entries()) {
      if (key.startsWith('_ga_') && key.length > 4) {
        const parsed = parseGaSessionId(val);
        if (parsed) {
          gaCookieSessionId = parsed;
          break;
        }
      }
    }
  }

  const savedCookieAttr = deserializeAttributionCookie(cookieMap.get(SP_ATTRIBUTION_COOKIE_NAME));

  // 実ブラウザの最新 _ga / _ga_* Cookie を優先しつつ、保存済み UTM・landingPage を補完
  return mergeAttribution(
    {
      gaClientId: gaCookieClientId,
      gaSessionId: gaCookieSessionId,
    },
    savedCookieAttr
  );
}

/**
 * Cookie 保存用に非PIIのアトリビューション情報をシリアライズする
 */
export function serializeAttributionCookie(data: GA4AttributionData): string {
  const compact: Record<string, string> = {};
  if (data.gaClientId) compact.cid = data.gaClientId;
  if (data.gaSessionId) compact.sid = data.gaSessionId;
  if (data.utmSource) compact.us = data.utmSource;
  if (data.utmMedium) compact.um = data.utmMedium;
  if (data.utmCampaign) compact.uc = data.utmCampaign;
  if (data.utmTerm) compact.ut = data.utmTerm;
  if (data.utmContent) compact.uo = data.utmContent;
  const safeLp = sanitizeLandingPage(data.landingPage);
  if (safeLp) compact.lp = safeLp;
  compact.at = data.capturedAt || new Date().toISOString();
  return JSON.stringify(compact);
}

/**
 * `sp_ga_attribution` Cookie の値をデシリアライズする
 */
export function deserializeAttributionCookie(rawValue?: string | null): GA4AttributionData {
  if (!rawValue) return {};
  try {
    const parsed = JSON.parse(rawValue);
    if (!parsed || typeof parsed !== 'object') return {};
    return {
      gaClientId: parseGaClientId(parsed.cid || parsed.gaClientId || parsed.ga_client_id),
      gaSessionId: parseGaSessionId(parsed.sid || parsed.gaSessionId || parsed.ga_session_id),
      utmSource: cleanString(parsed.us || parsed.utmSource || parsed.utm_source, 128),
      utmMedium: cleanString(parsed.um || parsed.utmMedium || parsed.utm_medium, 128),
      utmCampaign: cleanString(parsed.uc || parsed.utmCampaign || parsed.utm_campaign, 128),
      utmTerm: cleanString(parsed.ut || parsed.utmTerm || parsed.utm_term, 128),
      utmContent: cleanString(parsed.uo || parsed.utmContent || parsed.utm_content, 128),
      landingPage: sanitizeLandingPage(parsed.lp || parsed.landingPage || parsed.landing_page),
      capturedAt: cleanString(parsed.at || parsed.capturedAt, 64),
    };
  } catch {
    return {};
  }
}

/**
 * 複数のアトリビューション情報源を優先順位付きでマージする（先頭の非空値を採用）
 */
export function mergeAttribution(...sources: Array<GA4AttributionData | null | undefined>): GA4AttributionData {
  const result: GA4AttributionData = {};
  for (const src of sources) {
    if (!src) continue;
    if (!result.gaClientId && src.gaClientId) result.gaClientId = parseGaClientId(src.gaClientId);
    if (!result.gaSessionId && src.gaSessionId) result.gaSessionId = parseGaSessionId(src.gaSessionId);
    if (!result.utmSource && src.utmSource) result.utmSource = cleanString(src.utmSource, 128);
    if (!result.utmMedium && src.utmMedium) result.utmMedium = cleanString(src.utmMedium, 128);
    if (!result.utmCampaign && src.utmCampaign) result.utmCampaign = cleanString(src.utmCampaign, 128);
    if (!result.utmTerm && src.utmTerm) result.utmTerm = cleanString(src.utmTerm, 128);
    if (!result.utmContent && src.utmContent) result.utmContent = cleanString(src.utmContent, 128);
    if (!result.landingPage && src.landingPage) result.landingPage = sanitizeLandingPage(src.landingPage);
    if (!result.capturedAt && src.capturedAt) result.capturedAt = cleanString(src.capturedAt, 64);
  }
  return result;
}

/**
 * GA4 Measurement Protocol 用の `page_location` URL を構築する
 * - ランディングページと UTM パラメータを安全に結合し、GA4 の標準レポート
 *   （トラフィック獲得・ランディングページ）で流入元・LP が正しく帰属されるようにする
 * - 個人特定情報（PII）を含むクエリは一切含めない
 */
export function buildGA4PageLocation(
  attribution: GA4AttributionData,
  fallbackPath = '/trial',
  baseOrigin = DEFAULT_PUBLIC_ORIGIN
): string {
  const sanitizedLp = sanitizeLandingPage(attribution.landingPage) || fallbackPath;
  const parsed = new URL(sanitizedLp, baseOrigin);

  // UTM パラメータを page_location に補完（既存の UTM がない場合）
  if (attribution.utmSource && !parsed.searchParams.has('utm_source')) {
    parsed.searchParams.set('utm_source', attribution.utmSource);
  }
  if (attribution.utmMedium && !parsed.searchParams.has('utm_medium')) {
    parsed.searchParams.set('utm_medium', attribution.utmMedium);
  }
  if (attribution.utmCampaign && !parsed.searchParams.has('utm_campaign')) {
    parsed.searchParams.set('utm_campaign', attribution.utmCampaign);
  }
  if (attribution.utmTerm && !parsed.searchParams.has('utm_term')) {
    parsed.searchParams.set('utm_term', attribution.utmTerm);
  }
  if (attribution.utmContent && !parsed.searchParams.has('utm_content')) {
    parsed.searchParams.set('utm_content', attribution.utmContent);
  }

  return parsed.toString();
}

/**
 * GA4 Measurement Protocol イベントに付与する流入元・ランディングページパラメータを生成する
 * - `source` / `medium` / `campaign` は実際の UTM が存在する場合のみ設定する
 *   （日本語のフォーム名等を `source` に入れると GA4 のデフォルトチャネルグループが
 *     Unassigned になるため、フォーム種別は呼び出し側で `booking_source` として渡す）
 */
export function buildGA4AttributionEventParams(
  attribution: GA4AttributionData,
  options?: { fallbackPath?: string; baseOrigin?: string }
): Record<string, string | number> {
  const params: Record<string, string | number> = {};

  const landingPagePath = extractLandingPagePath(attribution.landingPage);
  if (landingPagePath) {
    params.landing_page = landingPagePath;
  }

  if (
    attribution.landingPage ||
    attribution.utmSource ||
    attribution.utmMedium ||
    attribution.utmCampaign
  ) {
    params.page_location = buildGA4PageLocation(
      attribution,
      options?.fallbackPath || '/trial',
      options?.baseOrigin || DEFAULT_PUBLIC_ORIGIN
    );
  }

  if (attribution.utmSource) {
    params.utm_source = attribution.utmSource;
    params.source = attribution.utmSource;
  }
  if (attribution.utmMedium) {
    params.utm_medium = attribution.utmMedium;
    params.medium = attribution.utmMedium;
  }
  if (attribution.utmCampaign) {
    params.utm_campaign = attribution.utmCampaign;
    params.campaign = attribution.utmCampaign;
  }
  if (attribution.utmTerm) {
    params.utm_term = attribution.utmTerm;
    params.term = attribution.utmTerm;
  }
  if (attribution.utmContent) {
    params.utm_content = attribution.utmContent;
    params.content = attribution.utmContent;
  }

  return params;
}

/**
 * GA4 送信直前の安全フィルタ：PII キーおよび未定義・空値を除去する
 */
export function stripPiiAndEmptyParams(
  params: Record<string, string | number | boolean | undefined | null>
): Record<string, string | number | boolean> {
  const safe: Record<string, string | number | boolean> = {};
  for (const [key, val] of Object.entries(params)) {
    if (val === undefined || val === null) continue;
    if (typeof val === 'string' && val.trim() === '') continue;
    if (BLOCKED_PII_PARAM_KEYS.has(key.toLowerCase())) continue;
    safe[key] = typeof val === 'string' ? val.trim() : val;
  }
  return safe;
}
