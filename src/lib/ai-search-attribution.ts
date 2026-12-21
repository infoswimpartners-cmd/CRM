/**
 * AI検索流入・獲得チャネル判定モジュール（クライアント・サーバー共用）
 *
 * ChatGPT Search / Perplexity / Gemini / Claude / Copilot / Genspark / Felo /
 * You.com / Phind 等からの流入を utm_source および外部リファラーURLから判定し、
 * スプレッドシート・Google Chat通知・GA4計測パラメータ向けの統一チャネル名を返す。
 */

export interface AiSearchDetectionResult {
  isAiSearch: boolean;
  provider: string | null;
  channelLabel: string | null;
}

export interface ResolveChannelInput {
  referrerName?: string | null;
  explicitChannel?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  referrerUrl?: string | null;
  isLiff?: boolean;
}

export interface ResolveChannelResult {
  channel: string;
  isAiSearch: boolean;
  aiProvider: string | null;
}

// AI検索プロバイダー判定ルール
const AI_PROVIDER_RULES: Array<{
  provider: string;
  hosts: string[];
  utmKeywords: string[];
}> = [
  {
    provider: 'ChatGPT',
    hosts: ['chatgpt.com', 'chat.openai.com', 'openai.com'],
    utmKeywords: ['chatgpt', 'openai'],
  },
  {
    provider: 'Perplexity',
    hosts: ['perplexity.ai'],
    utmKeywords: ['perplexity'],
  },
  {
    provider: 'Gemini',
    hosts: ['gemini.google.com', 'bard.google.com'],
    utmKeywords: ['gemini'],
  },
  {
    provider: 'Claude',
    hosts: ['claude.ai', 'anthropic.com'],
    utmKeywords: ['claude', 'anthropic'],
  },
  {
    provider: 'Copilot',
    hosts: ['copilot.microsoft.com'],
    utmKeywords: ['copilot'],
  },
  {
    provider: 'Genspark',
    hosts: ['genspark.ai'],
    utmKeywords: ['genspark'],
  },
  {
    provider: 'Felo',
    hosts: ['felo.ai'],
    utmKeywords: ['felo'],
  },
  {
    provider: 'You.com',
    hosts: ['you.com'],
    utmKeywords: ['you.com'],
  },
  {
    provider: 'Phind',
    hosts: ['phind.com'],
    utmKeywords: ['phind'],
  },
];

// 主要検索エンジンホスト判定用リスト
const ORGANIC_SEARCH_HOSTS = [
  'google.',
  'yahoo.co.jp',
  'bing.com',
  'duckduckgo.com',
  'search.yahoo.',
];

// 主要SNSホスト判定用リスト
const SOCIAL_HOSTS = [
  'instagram.com',
  'threads.net',
  'x.com',
  'twitter.com',
  'facebook.com',
  'tiktok.com',
  'youtube.com',
  'line.me',
];

// 制御文字を除去し、指定最大文字数にトリムする
function sanitizeText(value?: string | null, maxLength = 200): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\x00-\x1F\x7F]/g, '').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLength);
}

// URL文字列からホスト名（小文字）を安全に抽出する
function extractHostname(urlStr?: string | null): string | null {
  const cleaned = sanitizeText(urlStr, 500);
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

// ホスト名が対象ドメインに一致またはサブドメインであるか判定する
function matchesHost(hostname: string, target: string): boolean {
  if (target.endsWith('.')) {
    return hostname.includes(target);
  }
  return hostname === target || hostname.endsWith(`.${target}`);
}

/**
 * utm_source または外部リファラーURLからAI検索プロバイダーを判定する
 */
export function detectAiSearchProvider(input: {
  utmSource?: string | null;
  referrerUrl?: string | null;
}): AiSearchDetectionResult {
  const utmLower = (sanitizeText(input.utmSource, 120) || '').toLowerCase();
  const hostname = extractHostname(input.referrerUrl);

  for (const rule of AI_PROVIDER_RULES) {
    const hitByUtm =
      utmLower.length > 0 && rule.utmKeywords.some((kw) => utmLower.includes(kw));
    const hitByHost =
      hostname !== null && rule.hosts.some((h) => matchesHost(hostname, h));

    if (hitByUtm || hitByHost) {
      return {
        isAiSearch: true,
        provider: rule.provider,
        channelLabel: `AI検索（${rule.provider}）`,
      };
    }
  }

  return {
    isAiSearch: false,
    provider: null,
    channelLabel: null,
  };
}

/**
 * 申込情報・流入情報から最終的な獲得チャネル名を優先順位に従って解決する
 */
export function resolveAcquisitionChannel(
  input: ResolveChannelInput
): ResolveChannelResult {
  const aiDetection = detectAiSearchProvider({
    utmSource: input.utmSource,
    referrerUrl: input.referrerUrl,
  });

  // 1. ご紹介者様ありの場合は最優先で「ご紹介」（AI検索判定フラグ自体は保持）
  if (sanitizeText(input.referrerName, 120)) {
    return {
      channel: 'ご紹介',
      isAiSearch: aiDetection.isAiSearch,
      aiProvider: aiDetection.provider,
    };
  }

  // 2. AI検索流入
  if (aiDetection.isAiSearch && aiDetection.channelLabel) {
    return {
      channel: aiDetection.channelLabel,
      isAiSearch: true,
      aiProvider: aiDetection.provider,
    };
  }

  // 3. 明示指定チャネル（既定の 'WEB申込' 以外）
  const explicit = sanitizeText(input.explicitChannel, 60);
  if (explicit && explicit !== 'WEB申込') {
    return {
      channel: explicit,
      isAiSearch: false,
      aiProvider: null,
    };
  }

  // 4. LIFF（公式LINE）経由
  if (input.isLiff) {
    return {
      channel: '公式LINE（LIFF）',
      isAiSearch: false,
      aiProvider: null,
    };
  }

  // 5. UTMパラメータあり
  const utmSource = sanitizeText(input.utmSource, 60);
  if (utmSource) {
    const utmMediumLower = (sanitizeText(input.utmMedium, 60) || '').toLowerCase();
    const isPaid = ['cpc', 'ppc', 'paid', 'ads'].some((kw) =>
      utmMediumLower.includes(kw)
    );
    const label = isPaid ? `Web広告（${utmSource}）` : `WEB申込（${utmSource}）`;
    return {
      channel: label.slice(0, 60),
      isAiSearch: false,
      aiProvider: null,
    };
  }

  // 6. 主要検索エンジン（自然検索）
  const hostname = extractHostname(input.referrerUrl);
  if (hostname && ORGANIC_SEARCH_HOSTS.some((h) => matchesHost(hostname, h))) {
    return {
      channel: '自然検索（SEO）',
      isAiSearch: false,
      aiProvider: null,
    };
  }

  // 7. 主要SNS
  if (hostname && SOCIAL_HOSTS.some((h) => matchesHost(hostname, h))) {
    return {
      channel: 'SNS経由',
      isAiSearch: false,
      aiProvider: null,
    };
  }

  // 8. デフォルト
  return {
    channel: 'WEB申込',
    isAiSearch: false,
    aiProvider: null,
  };
}
