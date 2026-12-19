/**
 * 公開サイト行動計測（スクロール深度・主要CTAクリック・FAQ展開）用の純粋ヘルパー
 */

export const SCROLL_DEPTH_THRESHOLDS = [25, 50, 75, 90] as const;

export type PageCategory =
  | 'top'
  | 'area_lp'
  | 'article'
  | 'pricing'
  | 'coach'
  | 'faq'
  | 'voices'
  | 'corporate'
  | 'hiring'
  | 'adult_lp'
  | 'form'
  | 'other';

export type CtaType =
  | 'line'
  | 'trial_form'
  | 'enroll'
  | 'swim_step'
  | 'pricing'
  | 'area_lp';

export interface CtaTargetClassification {
  ctaType: CtaType;
  destination: string;
  posFromQuery?: string;
}

const DEFAULT_BASE_ORIGIN = 'https://swim-partners.com';

const OWN_SITE_HOSTNAMES = new Set([
  'swim-partners.com',
  'www.swim-partners.com',
  'manager.swim-partners.com',
  'member.swim-partners.com',
  'crm.swim-partners.com',
  'localhost',
  '127.0.0.1',
]);

/**
 * 公開サイトのパスからページ種別カテゴリを判定する
 */
export function classifyPageCategory(pathname: string): PageCategory {
  const cleanPath = (pathname || '/').split('?')[0].trim() || '/';
  const normalized =
    cleanPath.length > 1 && cleanPath.endsWith('/')
      ? cleanPath.slice(0, -1)
      : cleanPath;

  if (normalized === '/' || normalized === '/site') return 'top';
  if (normalized.startsWith('/personal_swim')) return 'area_lp';
  if (normalized.startsWith('/articles') || normalized.startsWith('/site/articles')) {
    return 'article';
  }
  if (normalized.startsWith('/course-price') || normalized.startsWith('/site/course-price')) {
    return 'pricing';
  }
  if (normalized.startsWith('/swimmingcoach') || normalized.startsWith('/site/swimmingcoach')) {
    return 'coach';
  }
  if (normalized.startsWith('/faq') || normalized.startsWith('/site/faq')) {
    return 'faq';
  }
  if (normalized.startsWith('/voices') || normalized.startsWith('/site/voices')) {
    return 'voices';
  }
  if (normalized.startsWith('/corporate') || normalized.startsWith('/site/corporate')) {
    return 'corporate';
  }
  if (normalized.startsWith('/hiring') || normalized.startsWith('/site/hiring')) {
    return 'hiring';
  }
  if (normalized.startsWith('/adult') || normalized.startsWith('/site/adult')) {
    return 'adult_lp';
  }
  if (
    normalized.startsWith('/trial') ||
    normalized.startsWith('/enroll') ||
    normalized.startsWith('/swim-step') ||
    normalized.startsWith('/trio')
  ) {
    return 'form';
  }
  return 'other';
}

/**
 * クリックされたリンクの href が主要CTA遷移先かどうかを判定し、種別と遷移先を返す
 */
export function classifyCtaTarget(
  href: string | null | undefined,
  baseOrigin: string = DEFAULT_BASE_ORIGIN
): CtaTargetClassification | null {
  const trimmed = href?.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('mailto:') || trimmed.startsWith('tel:') || trimmed.startsWith('javascript:')) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, baseOrigin);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname || '/';

  // LINE公式アカウント直リンクまたは /go/line 中継リンク
  if (host === 'lin.ee' || host.endsWith('.lin.ee')) {
    return {
      ctaType: 'line',
      destination: `https://${host}${path}`,
    };
  }

  if (!OWN_SITE_HOSTNAMES.has(host)) {
    return null;
  }

  const posParam = parsed.searchParams.get('pos')?.trim();

  if (path === '/go/line' || path.startsWith('/go/line/')) {
    return {
      ctaType: 'line',
      destination: '/go/line',
      ...(posParam ? { posFromQuery: posParam } : {}),
    };
  }

  if (path === '/trial' || path.startsWith('/trial/')) {
    return {
      ctaType: 'trial_form',
      destination: '/trial',
      ...(posParam ? { posFromQuery: posParam } : {}),
    };
  }
  if (path === '/enroll' || path.startsWith('/enroll/')) {
    return {
      ctaType: 'enroll',
      destination: '/enroll',
      ...(posParam ? { posFromQuery: posParam } : {}),
    };
  }
  if (path === '/swim-step' || path.startsWith('/swim-step/')) {
    return {
      ctaType: 'swim_step',
      destination: '/swim-step',
      ...(posParam ? { posFromQuery: posParam } : {}),
    };
  }
  if (path === '/course-price' || path.startsWith('/course-price/')) {
    return { ctaType: 'pricing', destination: '/course-price' };
  }
  if (path.startsWith('/personal_swim/')) {
    return { ctaType: 'area_lp', destination: path };
  }

  return null;
}

/**
 * イベントパラメータとして送信する前に個人情報を除外・短縮整形する
 */
export function sanitizeEventLabel(
  text: string | null | undefined,
  maxLength: number = 50
): string {
  if (!text) return '';
  const collapsed = text
    .replace(/\s+/g, ' ')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/0\d{1,4}[-\s]?\d{1,4}[-\s]?\d{3,4}/g, '[tel]')
    .trim();

  if (collapsed.length <= maxLength) {
    return collapsed;
  }
  return collapsed.slice(0, maxLength);
}
