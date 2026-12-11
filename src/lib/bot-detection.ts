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
