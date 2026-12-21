import { detectAiSearchProvider } from '@/lib/ai-search-attribution';

/**
 * GA4 Measurement Protocol 用の client_id / session_id / UTM / ランディングページ
 * 抽出・正規化・PII除外ユーティリティ（クライアント・サーバー共用）
 */

export const SP_ATTRIBUTION_COOKIE_NAME = 'sp_ga_attribution';
export const SP_ATTRIBUTION_STORAGE_KEY = 'swim_partners_ga_attribution_v1';
export const SP_ATTRIBUTION_COOKIE_MAX_AGE = 60 * 60 * 24 * 90; // 90日

export interface GA4AttributionData {
  gaClientId?: string;
  gaSessionId?: string;
  gclid?: string;
  wbraid?: string;
  gbraid?: string;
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
  'wbraid',
  'gbraid',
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
 * Google広告のクリックID（gclid / wbraid / gbraid）を検証・正規化する
 */
export function parseGoogleAdsClickId(rawValue?: string | null): string | undefined {
  const value = cleanString(rawValue, 256);
  if (!value) return undefined;
  if (/[\s@]/.test(value)) return undefined;
  if (!/^[A-Za-z0-9._~-]{3,256}$/.test(value)) return undefined;
  return value;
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
 * URL または Referer 文字列から UTM・Google広告クリックIDパラメータを抽出する
 */
export function extractUtmFromUrl(rawUrl?: string | null): Partial<GA4AttributionData> {
  const value = cleanString(rawUrl, 2048);
  if (!value) return {};

  try {
    const parsed = new URL(value, DEFAULT_PUBLIC_ORIGIN);
    return {
      gclid: parseGoogleAdsClickId(parsed.searchParams.get('gclid')),
      wbraid: parseGoogleAdsClickId(parsed.searchParams.get('wbraid')),
      gbraid: parseGoogleAdsClickId(parsed.searchParams.get('gbraid')),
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
    gclid: parseGoogleAdsClickId(searchParams.get('gclid')),
    wbraid: parseGoogleAdsClickId(searchParams.get('wbraid')),
    gbraid: parseGoogleAdsClickId(searchParams.get('gbraid')),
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
  if (data.gclid) compact.gc = data.gclid;
  if (data.wbraid) compact.wb = data.wbraid;
  if (data.gbraid) compact.gb = data.gbraid;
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
      gclid: parseGoogleAdsClickId(parsed.gc || parsed.gclid),
      wbraid: parseGoogleAdsClickId(parsed.wb || parsed.wbraid),
      gbraid: parseGoogleAdsClickId(parsed.gb || parsed.gbraid),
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
    if (!result.gclid && src.gclid) result.gclid = parseGoogleAdsClickId(src.gclid);
    if (!result.wbraid && src.wbraid) result.wbraid = parseGoogleAdsClickId(src.wbraid);
    if (!result.gbraid && src.gbraid) result.gbraid = parseGoogleAdsClickId(src.gbraid);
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
 * First-Party Cookie 設定用の文字列を生成する（有効期限90日、SameSite=Lax）
 */
export function buildAttributionCookieString(
  data: GA4AttributionData,
  options?: { hostname?: string; isSecure?: boolean; maxAgeSeconds?: number }
): string {
  const maxAge = options?.maxAgeSeconds ?? SP_ATTRIBUTION_COOKIE_MAX_AGE;
  const encoded = encodeURIComponent(serializeAttributionCookie(data));
  const parts = [
    `${SP_ATTRIBUTION_COOKIE_NAME}=${encoded}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'SameSite=Lax',
  ];

  if (options?.isSecure) {
    parts.push('Secure');
  }

  const host = options?.hostname?.split(':')[0]?.toLowerCase() || '';
  if (host === 'swim-partners.com' || host.endsWith('.swim-partners.com')) {
    parts.push('Domain=.swim-partners.com');
  }

  return parts.join('; ');
}

/**
 * クライアント側でアトリビューション情報を First-Party Cookie（90日・SameSite=Lax）および localStorage に保存する
 */
export function persistClientAttribution(data: GA4AttributionData): void {
  if (typeof window === 'undefined') return;

  const payload: GA4AttributionData = {
    ...data,
    capturedAt: data.capturedAt || new Date().toISOString(),
  };

  try {
    document.cookie = buildAttributionCookieString(payload, {
      hostname: window.location.hostname,
      isSecure: window.location.protocol === 'https:',
    });
  } catch {
    // Cookie 書き込み失敗は無視
  }

  try {
    window.localStorage.setItem(SP_ATTRIBUTION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // localStorage 書き込み失敗は無視
  }
}

function isOwnSiteHostname(hostname: string): boolean {
  const host = hostname.split(':')[0].toLowerCase();
  return host === 'swim-partners.com' || host.endsWith('.swim-partners.com');
}

function isOwnSiteLandingPage(rawLandingPage?: string): boolean {
  if (!rawLandingPage) return false;
  if (rawLandingPage.startsWith('/')) return true;
  try {
    const parsed = new URL(rawLandingPage);
    return isOwnSiteHostname(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * 外部リファラーURLから流入元（utmSource / utmMedium）を推論する
 * 自社ドメイン間の遷移や空値の場合は空オブジェクトを返す
 */
export function inferSourceMediumFromReferrer(
  referrerUrl?: string | null,
  currentHost = ''
): Partial<GA4AttributionData> {
  const raw = cleanString(referrerUrl, 2048);
  if (!raw) return {};

  try {
    const parsed = new URL(raw);
    const refHost = parsed.hostname.toLowerCase();
    const normalizedCurrentHost = currentHost.split(':')[0].toLowerCase();
    if (!refHost || refHost === normalizedCurrentHost || isOwnSiteHostname(refHost)) {
      return {};
    }

    if (refHost === 'gemini.google.com') {
      return { utmSource: 'gemini', utmMedium: 'ai_search' };
    }
    if (refHost.includes('google.')) {
      return { utmSource: 'google', utmMedium: 'organic' };
    }
    if (refHost === 'search.yahoo.co.jp' || refHost.endsWith('.yahoo.co.jp') || refHost === 'yahoo.co.jp') {
      return { utmSource: 'yahoo', utmMedium: 'organic' };
    }
    if (refHost === 'bing.com' || refHost.endsWith('.bing.com')) {
      return { utmSource: 'bing', utmMedium: 'organic' };
    }
    if (refHost === 'duckduckgo.com' || refHost.endsWith('.duckduckgo.com')) {
      return { utmSource: 'duckduckgo', utmMedium: 'organic' };
    }
    if (
      refHost === 'chatgpt.com' ||
      refHost === 'chat.openai.com' ||
      refHost.endsWith('.chatgpt.com')
    ) {
      return { utmSource: 'chatgpt', utmMedium: 'ai_search' };
    }
    if (refHost === 'perplexity.ai' || refHost.endsWith('.perplexity.ai')) {
      return { utmSource: 'perplexity', utmMedium: 'ai_search' };
    }
    if (refHost === 'claude.ai' || refHost.endsWith('.claude.ai')) {
      return { utmSource: 'claude', utmMedium: 'ai_search' };
    }
    if (refHost === 'copilot.microsoft.com' || refHost.endsWith('.copilot.microsoft.com')) {
      return { utmSource: 'copilot', utmMedium: 'ai_search' };
    }
    if (refHost === 'genspark.ai' || refHost.endsWith('.genspark.ai')) {
      return { utmSource: 'genspark', utmMedium: 'ai_search' };
    }
    if (refHost === 'felo.ai' || refHost.endsWith('.felo.ai')) {
      return { utmSource: 'felo', utmMedium: 'ai_search' };
    }
    if (refHost === 'you.com' || refHost.endsWith('.you.com')) {
      return { utmSource: 'you.com', utmMedium: 'ai_search' };
    }
    if (refHost === 'phind.com' || refHost.endsWith('.phind.com')) {
      return { utmSource: 'phind', utmMedium: 'ai_search' };
    }
    if (refHost === 'instagram.com' || refHost.endsWith('.instagram.com') || refHost === 'l.instagram.com') {
      return { utmSource: 'instagram', utmMedium: 'social' };
    }
    if (refHost === 'line.me' || refHost === 'liff.line.me' || refHost.endsWith('.line.me')) {
      return { utmSource: 'line', utmMedium: 'referral' };
    }

    return { utmSource: refHost, utmMedium: 'referral' };
  } catch {
    return {};
  }
}

/**
 * LP着地時・フォーム利用時に URL クエリ / Cookie / localStorage / referrer から
 * gclid / wbraid / gbraid / UTM / GA4 client_id / ランディングページを統合取得し永続化する
 */
export function captureAndPersistClientAttribution(): GA4AttributionData {
  if (typeof window === 'undefined') return {};

  try {
    const urlParams = new URLSearchParams(window.location.search);
    const fromQuery = extractAttributionFromSearchParams(urlParams);
    const fromCookies = extractAttributionFromCookieMap(parseCookieHeader(document.cookie));
    if (fromCookies.landingPage && !isOwnSiteLandingPage(fromCookies.landingPage)) {
      delete fromCookies.landingPage;
    }

    let fromStorage: GA4AttributionData = {};
    try {
      const rawStored = window.localStorage.getItem(SP_ATTRIBUTION_STORAGE_KEY);
      if (rawStored) {
        const parsed = JSON.parse(rawStored);
        if (parsed && typeof parsed === 'object') {
          const storedLp = sanitizeLandingPage(
            parsed.landingPage || parsed.landing_page || parsed.lp
          );
          fromStorage = {
            gaClientId: parseGaClientId(parsed.gaClientId || parsed.ga_client_id || parsed.cid),
            gaSessionId: parseGaSessionId(parsed.gaSessionId || parsed.ga_session_id || parsed.sid),
            gclid: parseGoogleAdsClickId(parsed.gclid || parsed.gc),
            wbraid: parseGoogleAdsClickId(parsed.wbraid || parsed.wb),
            gbraid: parseGoogleAdsClickId(parsed.gbraid || parsed.gb),
            utmSource: cleanString(parsed.utmSource || parsed.utm_source || parsed.us, 128),
            utmMedium: cleanString(parsed.utmMedium || parsed.utm_medium || parsed.um, 128),
            utmCampaign: cleanString(parsed.utmCampaign || parsed.utm_campaign || parsed.uc, 128),
            utmTerm: cleanString(parsed.utmTerm || parsed.utm_term || parsed.ut, 128),
            utmContent: cleanString(parsed.utmContent || parsed.utm_content || parsed.uo, 128),
            landingPage: isOwnSiteLandingPage(storedLp) ? storedLp : undefined,
            capturedAt: cleanString(parsed.capturedAt || parsed.at, 64),
          };
        }
      }
    } catch {
      // localStorage 読み込み失敗は無視
    }

    const referrer = document.referrer || '';
    const inferredFromReferrer = inferSourceMediumFromReferrer(
      referrer,
      window.location.hostname
    );
    const sanitizedRefLp = referrer ? sanitizeLandingPage(referrer) : undefined;
    const fromReferrer: GA4AttributionData = referrer
      ? {
          ...inferredFromReferrer,
          ...extractUtmFromUrl(referrer),
          ...(isOwnSiteLandingPage(sanitizedRefLp) ? { landingPage: sanitizedRefLp } : {}),
        }
      : {};

    const fallbackCurrentPage: GA4AttributionData = {
      landingPage: sanitizeLandingPage(window.location.pathname + window.location.search),
    };

    const merged = mergeAttribution(
      fromQuery,
      fromCookies,
      fromStorage,
      fromReferrer,
      fallbackCurrentPage
    );

    if ((merged.gclid || merged.wbraid || merged.gbraid) && !merged.utmSource) {
      merged.utmSource = 'google';
      merged.utmMedium = merged.utmMedium || 'cpc';
    } else if (!merged.utmSource && inferredFromReferrer.utmSource) {
      merged.utmSource = inferredFromReferrer.utmSource;
      merged.utmMedium = merged.utmMedium || inferredFromReferrer.utmMedium;
    }

    // utm_source のみ付与された AI検索流入（例: ?utm_source=chatgpt.com）にも medium=ai_search を自動補完
    if (merged.utmSource && !merged.utmMedium) {
      if (detectAiSearchProvider({ utmSource: merged.utmSource }).isAiSearch) {
        merged.utmMedium = 'ai_search';
      }
    }

    const hasNewQueryCampaignOrClick = Boolean(
      fromQuery.gclid ||
        fromQuery.wbraid ||
        fromQuery.gbraid ||
        fromQuery.utmSource ||
        fromQuery.utmMedium ||
        fromQuery.utmCampaign ||
        fromQuery.utmTerm
    );

    if (hasNewQueryCampaignOrClick || !merged.capturedAt) {
      merged.capturedAt = new Date().toISOString();
    }

    if (
      merged.gclid ||
      merged.wbraid ||
      merged.gbraid ||
      merged.gaClientId ||
      merged.utmSource ||
      merged.utmMedium ||
      merged.utmCampaign ||
      merged.utmTerm ||
      merged.landingPage
    ) {
      persistClientAttribution(merged);
    }

    return merged;
  } catch {
    return {};
  }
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
