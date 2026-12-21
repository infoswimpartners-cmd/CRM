/**
 * クローラー・ボット・プリフェッチ判定ユーティリティ
 *
 * 公開サイトの `/go/line` や `/api/liff-tracking` に対して
 * SNS・検索エンジン・AIクローラー・ヘッドレス監視ツール・プリフェッチが
 * アクセスログや GA4 計測を汚染するのを防ぐために使用する。
 *
 * 注意:
 * - LINE アプリ内ブラウザ（Line/14.x や LIFF）、iOS Safari、Android Chrome、
 *   CriOS、GSA 等を誤って除外しないこと（LINE のリンクプレビューは `line-poker` のみ除外）。
 */

const BOT_USER_AGENT_PATTERN = new RegExp(
  [
    // Meta / SNS プレビュー・クローラー
    'meta-externalagent',
    'meta-webindexer',
    'facebookexternalhit',
    'facebot',
    'twitterbot',
    'slackbot',
    'discordbot',
    'line-poker',
    'linkedinbot',
    'whatsapp',
    'telegrambot',
    'pinterestbot',
    // 検索エンジン / SEO クローラー
    'googlebot',
    'googleother',
    'google-inspectiontool',
    'adsbot-google',
    'mediapartners-google',
    'bingbot',
    'bingpreview',
    'yandex',
    'baiduspider',
    'duckduckbot',
    'applebot',
    'amazonbot',
    'semrushbot',
    'ahrefsbot',
    'mj12bot',
    'dotbot',
    'petalbot',
    'bytespider',
    'sogou',
    'exabot',
    'rogerbot',
    'screaming frog',
    'atevesearch',
    'sourceurldiscovery',
    'urldiscovery',
    // AI クローラー
    'gptbot',
    'chatgpt-user',
    'oai-searchbot',
    'claudebot',
    'claude-web',
    'anthropic-ai',
    'perplexitybot',
    'ccbot',
    'cohere-ai',
    'diffbot',
    'omgili',
    'openai\\.com\\/bot',
    // 自動化 / チェッカー / HTTP クライアント
    'headlesschrome',
    'phantomjs',
    'puppeteer',
    'playwright',
    'selenium',
    'lighthouse',
    'pagespeed',
    'gtmetrix',
    'pingdom',
    'uptimerobot',
    'statuscake',
    'mail-outreach-check',
    'linkchecker',
    'curl\\/',
    'wget\\/',
    'python-requests',
    'python-urllib',
    'go-http-client',
    'axios\\/',
    'node-fetch',
    'undici',
    'okhttp',
    'apache-httpclient',
    'scrapy',
    'antigravity\\/',
    // 汎用ボット・クローラートークン
    '(?:^|[\\s(/;])(?:bot|crawler|spider|slurp|scraper|archiver|fetcher|indexer)(?:[\\s)/;0-9._-]|$)',
  ].join('|'),
  'i'
);

/**
 * User-Agent がクローラー・ボット・自動化ツールかどうかを判定する
 */
export function isBotUserAgent(userAgent?: string | null): boolean {
  if (!userAgent) return false;
  const trimmed = userAgent.trim();
  if (!trimmed) return false;
  return BOT_USER_AGENT_PATTERN.test(trimmed);
}

/**
 * リクエストヘッダからボットまたはプリフェッチ／プリレンダーかどうかを判定する
 */
export function isPrefetchOrBotRequest(headers: Headers): boolean {
  if (isBotUserAgent(headers.get('user-agent'))) {
    return true;
  }

  const purpose = (headers.get('purpose') || '').toLowerCase();
  if (purpose === 'prefetch') {
    return true;
  }

  const secPurpose = (headers.get('sec-purpose') || '').toLowerCase();
  if (secPurpose.includes('prefetch') || secPurpose.includes('prerender')) {
    return true;
  }

  if (headers.get('next-router-prefetch') === '1') {
    return true;
  }

  if (headers.get('x-middleware-prefetch') === '1') {
    return true;
  }

  return false;
}

export interface StealthBotCheckOptions {
  hasGaClientId?: boolean;
  hasAttributionCookie?: boolean;
  hasUtm?: boolean;
}

const IN_APP_OR_IOS_WEBVIEW_UA_PATTERN = /Line\/|LIFF|CriOS|FxiOS|EdgiOS|GSA\/|FBAN|FBAV|Instagram|\bwv\b/i;
const MOBILE_UA_PATTERN = /Mobile|Android|iPhone|iPad|iPod/i;

/**
 * 既知クローラーUA、または非実在の将来Chromeバージョン偽装UA（Chrome/150+）を判定する
 */
export function isSuspectedSpoofedBotUserAgent(userAgent?: string | null): boolean {
  if (!userAgent) return false;
  const trimmed = userAgent.trim();
  if (!trimmed) return false;
  if (isBotUserAgent(trimmed)) {
    return true;
  }
  const chromeMatch = trimmed.match(/Chrome\/(\d+)/i);
  const chromeMajor = chromeMatch ? Number.parseInt(chromeMatch[1], 10) : 0;
  return chromeMajor >= 150;
}

/**
 * 通常のブラウザ UA に偽装したステルスボット／リンクチェッカーのナビゲーションか判定する
 *
 * GA4 の `_ga` Cookie やアトリビューション Cookie が確認できる場合は実ブラウザとして許可し、
 * 未保持かつ Fetch Metadata・Accept・将来Chrome偽装・デスクトップ直接叩き等に不整合があるアクセスを除外する。
 */
export function isLikelyStealthBotNavigationRequest(
  headers: Headers,
  options?: StealthBotCheckOptions
): boolean {
  if (isPrefetchOrBotRequest(headers)) {
    return true;
  }

  const userAgent = (headers.get('user-agent') || '').trim();
  if (!userAgent) {
    return true;
  }

  // 実ブラウザ由来の GA4 Cookie または自社アトリビューション Cookie がある場合は許可
  if (options?.hasGaClientId || options?.hasAttributionCookie) {
    return false;
  }

  const hasUtm = Boolean(options?.hasUtm);

  // Fetch Metadata 整合性チェック
  const secFetchMode = (headers.get('sec-fetch-mode') || '').trim().toLowerCase();
  const secFetchDest = (headers.get('sec-fetch-dest') || '').trim().toLowerCase();
  const secFetchSite = (headers.get('sec-fetch-site') || '').trim().toLowerCase();

  if (secFetchMode && secFetchMode !== 'navigate') {
    return true;
  }
  if (secFetchDest && secFetchDest !== 'document') {
    return true;
  }

  // モダン Chrome / Edge（WebView・iOSアプリ内ブラウザ除く）では HTTPS ナビゲーション時に Fetch Metadata が付与される
  const chromeMatch = userAgent.match(/Chrome\/(\d+)/i);
  const chromeMajor = chromeMatch ? Number.parseInt(chromeMatch[1], 10) : 0;
  if (
    chromeMajor >= 80 &&
    !IN_APP_OR_IOS_WEBVIEW_UA_PATTERN.test(userAgent) &&
    !secFetchMode &&
    !secFetchDest
  ) {
    return true;
  }

  // 非実在の将来Chromeバージョン偽装（例: Chrome/156・Chrome/157）かつ Cookie/UTM なしはボット扱い
  if (chromeMajor >= 150 && !hasUtm) {
    return true;
  }

  // HTML ナビゲーションを期待しない Accept ヘッダはクローラー／スクリプト扱い
  const accept = (headers.get('accept') || '').trim().toLowerCase();
  if (accept && !accept.includes('text/html') && !accept.includes('*/*')) {
    return true;
  }

  // デスクトップUAで Cookie・UTM・自社リファラ・same-origin/same-site のいずれも欠如する直接叩きを除外
  const referer = (headers.get('referer') || '').toLowerCase();
  const isMobileOrInApp =
    IN_APP_OR_IOS_WEBVIEW_UA_PATTERN.test(userAgent) ||
    MOBILE_UA_PATTERN.test(userAgent);
  if (
    !isMobileOrInApp &&
    !hasUtm &&
    !referer.includes('swim-partners.com') &&
    secFetchSite !== 'same-origin' &&
    secFetchSite !== 'same-site'
  ) {
    return true;
  }

  // Puppeteer / Playwright の既知エミュレータ既定 iPhone UA かつ自社リファラなしは除外
  if (
    userAgent.includes('iPhone OS 13_2_3') &&
    userAgent.includes('Version/13.0.3') &&
    !referer.includes('swim-partners.com')
  ) {
    return true;
  }

  return false;
}
