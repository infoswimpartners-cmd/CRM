import { createAdminClient } from '@/lib/supabase/admin';
import { AREA_SEO_AUDIT_DATA } from '@/lib/area-seo-audit';
import { extractLandingPagePath } from '@/lib/ga4-attribution';
import {
  fetchGA4DetailedCityAnalytics,
  fetchGA4PageConversionAnalytics,
  getPageNameJa,
  type GA4CityAnalyticsRow,
  type GA4PagePerformanceRow,
} from '@/lib/google-analytics';
import {
  fetchSearchConsoleAnalytics,
  type SearchConsoleSummary,
} from '@/lib/google-search-console';
import { resolveClarityProjectId } from '@/components/analytics/MicrosoftClarity';
import { resolveGaMeasurementId } from '@/components/analytics/GoogleAnalytics';
import { resolveGtmId } from '@/lib/gtm';
import {
  resolveGoogleAdsId,
  resolveGoogleAdsLineLabel,
} from '@/lib/google-ads-tag';
import {
  classifyPageCategory,
  type PageCategory,
} from '@/lib/site/engagement-tracking';
import {
  isNoiseAccessLog,
  isTestLead,
  type FunnelAccessLogInput,
} from '@/lib/site/weekly-funnel-analytics';
import { resolveJstWeekKey } from '@/lib/site/weekly-seo-growth';

export const WEEKLY_BUSINESS_EXPANSION_CONFIG_KEY =
  'weekly_business_expansion_history_v1';
const MAX_EXPANSION_HISTORY_WEEKS = 52;

export type PagePerformanceStatus =
  | 'high_performer'
  | 'needs_cvr_fix'
  | 'needs_traffic'
  | 'low_volume';

export type AreaExpansionAction =
  | 'create_new_area_lp'
  | 'recruit_coaches'
  | 'optimize_lp_cvr'
  | 'scale_acquisition'
  | 'monitor';

export interface SitePagePerformanceItem {
  page_path: string;
  page_label: string;
  category: PageCategory;
  host_name: string;
  sessions: number;
  pageviews: number;
  avg_duration_sec: number;
  engagement_rate_percent: number;
  line_clicks: number;
  trial_applications: number;
  ga4_key_events: number;
  total_conversions: number;
  trial_cvr_percent: number;
  total_cvr_percent: number;
  status: PagePerformanceStatus;
}

export interface HostSummaryItem {
  host_name: string;
  sessions: number;
  pageviews: number;
  key_events: number;
}

export interface UntappedAreaOpportunity {
  city_name: string;
  region_name: string;
  ga4_sessions: number;
  ga4_pageviews: number;
  ga4_key_events: number;
  gsc_impressions: number;
  gsc_clicks: number;
  gsc_avg_position: number | null;
  top_queries: string[];
  crm_applications: number;
  active_coaches_count: number;
  opportunity_score: number;
  recommended_action: AreaExpansionAction;
  action_reason: string;
  suggested_slug: string;
}

export interface ExistingAreaPerformanceItem {
  area_slug: string;
  area_label: string;
  prefecture_ja: string;
  lp_path: string;
  ga4_lp_sessions: number;
  ga4_region_sessions: number;
  gsc_impressions: number;
  gsc_clicks: number;
  line_clicks: number;
  crm_applications: number;
  active_coaches_count: number;
  lp_cvr_percent: number;
  recommended_action: AreaExpansionAction;
  action_reason: string;
}

export interface TrackingHealthStatus {
  gtm_configured: boolean;
  gtm_id_preview: string | null;
  ga4_configured: boolean;
  ga4_id_preview: string | null;
  google_ads_configured: boolean;
  google_ads_line_label_configured: boolean;
  clarity_configured: boolean;
  ga4_mp_configured: boolean;
  ga4_data_api_connected: boolean;
  gsc_api_connected: boolean;
  site_engagement_events_enabled: boolean;
  form_dropoff_tracking_enabled: boolean;
}

export interface MemberPageUsageItem {
  page_path: string;
  page_label: string;
  sessions: number;
  pageviews: number;
  avg_duration_sec: number;
  engagement_rate_percent: number;
}

export interface MemberPagesSummary {
  total_sessions: number;
  total_pageviews: number;
  pages: MemberPageUsageItem[];
}

export interface BusinessExpansionAnalytics {
  generated_at: string;
  period_days: number;
  site_summary: {
    total_sessions: number;
    total_pageviews: number;
    total_line_clicks: number;
    total_trial_applications: number;
    attributed_applications: number;
    unattributed_applications: number;
    attribution_rate_percent: number;
    overall_line_ctr_percent: number;
    overall_trial_cvr_percent: number;
    overall_total_cvr_percent: number;
    by_host: HostSummaryItem[];
  };
  pages: SitePagePerformanceItem[];
  member_pages: MemberPagesSummary;
  untapped_opportunities: UntappedAreaOpportunity[];
  existing_area_performance: ExistingAreaPerformanceItem[];
  tracking_health: TrackingHealthStatus;
}

export interface ExpansionLeadInput {
  id: string;
  created_at: string;
  name?: string | null;
  email?: string | null;
  status?: string | null;
  area?: string | null;
  lesson_location?: string | null;
  confirmed_location?: string | null;
  landing_page?: string | null;
}

export interface ExpansionCoachInput {
  id: string;
  role?: string | null;
  status?: string | null;
  base_area?: string | null;
}

export interface ExpansionAvailabilityInput {
  coach_id: string;
  area: string;
}

export interface BuildBusinessExpansionInput {
  now?: Date;
  days?: number;
  ga4Pages: GA4PagePerformanceRow[] | null;
  ga4Cities: GA4CityAnalyticsRow[] | null;
  gscData: SearchConsoleSummary | null;
  accessLogs: FunnelAccessLogInput[];
  leads: ExpansionLeadInput[];
  coaches: ExpansionCoachInput[];
  availabilities: ExpansionAvailabilityInput[];
  trackingHealth?: Partial<TrackingHealthStatus>;
}

// 既存エリアLP（slug）とカバーする主要自治体の対応表（個別LPを持つ自治体を厳密に識別）
const EXISTING_AREA_COVERED_CITIES: Record<string, string[]> = {
  chiyoda: ['千代田区'],
  chuo: ['中央区'],
  meguro: ['目黒区'],
  minato: ['港区'],
  shinagawa: ['品川区'],
  setagaya: ['世田谷区'],
  shibuya: ['渋谷区'],
  shinjuku: ['新宿区'],
  suginami: ['杉並区'],
  edogawa: ['江戸川区'],
  koto: ['江東区'],
  arakawa: ['荒川区'],
  hachioji: ['八王子市', '町田市', '多摩市'],
  'ome-hamura': ['青梅市', '羽村市'],
  yokohama: ['横浜市'],
  hakkei: ['横須賀市'],
  kawasaki: ['川崎市'],
  chiba: ['千葉市'],
  funabashi: ['船橋市'],
  ichikawa: ['市川市'],
  urayasu: ['浦安市'],
  matsudo: ['松戸市'],
  saitama: ['さいたま市', '川口市'],
  osaka: ['大阪市'],
  settsu: ['摂津市'],
  takatsuki: ['高槻市'],
  toyonaka: ['豊中市'],
  ikeda: ['池田市'],
  suita: ['吹田市'],
  ibaraki: ['茨木市'],
  kobe: ['神戸市'],
  // tokyo は東京都全域の広域LPのため、未開拓の個別23区・市部（大田区・練馬区等）を隠さないよう個別自治体には割り当てない
  tokyo: [],
};

// 自治体名 → 標準名・都道府県・slug候補・検索/CRM一致パターン
interface CityDictionaryEntry {
  city: string;
  region: string;
  suggestedSlug: string;
  pattern: RegExp;
}

const CITY_DICTIONARY: CityDictionaryEntry[] = [
  // 東京23区
  { city: '千代田区', region: '東京都', suggestedSlug: 'chiyoda', pattern: /千代田|麹町|神田|秋葉原|大手町/ },
  { city: '中央区', region: '東京都', suggestedSlug: 'chuo', pattern: /中央区|月島|勝どき|晴海|銀座|日本橋|築地/ },
  { city: '港区', region: '東京都', suggestedSlug: 'minato', pattern: /港区|田町|芝浦|白金|麻布|六本木|赤坂|浜松町|青山/ },
  { city: '新宿区', region: '東京都', suggestedSlug: 'shinjuku', pattern: /新宿|高田馬場|四ツ谷|神楽坂|落合|早稲田/ },
  { city: '文京区', region: '東京都', suggestedSlug: 'bunkyo', pattern: /文京|茗荷谷|本郷|後楽園|護国寺|千駄木/ },
  { city: '台東区', region: '東京都', suggestedSlug: 'taito', pattern: /台東|上野|浅草|蔵前|入谷/ },
  { city: '墨田区', region: '東京都', suggestedSlug: 'sumida', pattern: /墨田|錦糸町|押上|両国|曳舟/ },
  { city: '江東区', region: '東京都', suggestedSlug: 'koto', pattern: /江東|豊洲|東陽町|辰巳|有明|門前仲町|清澄|亀戸/ },
  { city: '品川区', region: '東京都', suggestedSlug: 'shinagawa', pattern: /品川|大崎|五反田|大井町|武蔵小山|戸越|荏原/ },
  { city: '目黒区', region: '東京都', suggestedSlug: 'meguro', pattern: /目黒|中目黒|自由が丘|学芸大学|都立大学|祐天寺|駒場/ },
  { city: '大田区', region: '東京都', suggestedSlug: 'ota', pattern: /大田|蒲田|大森|田園調布|池上|平和島|雪谷/ },
  { city: '世田谷区', region: '東京都', suggestedSlug: 'setagaya', pattern: /世田谷|二子玉川|三軒茶屋|用賀|成城|駒沢|千歳船橋|祖師ヶ谷/ },
  { city: '渋谷区', region: '東京都', suggestedSlug: 'shibuya', pattern: /渋谷|恵比寿|代々木|千駄ヶ谷|広尾|笹塚|幡ヶ谷/ },
  { city: '中野区', region: '東京都', suggestedSlug: 'nakano', pattern: /中野|東中野|鷺ノ宮|野方/ },
  { city: '杉並区', region: '東京都', suggestedSlug: 'suginami', pattern: /杉並|荻窪|阿佐ヶ谷|高円寺|高井戸|浜田山|西荻窪/ },
  { city: '豊島区', region: '東京都', suggestedSlug: 'toshima', pattern: /豊島|池袋|巣鴨|大塚|目白|駒込/ },
  { city: '北区', region: '東京都', suggestedSlug: 'kita', pattern: /北区|赤羽|王子|十条|田端/ },
  { city: '荒川区', region: '東京都', suggestedSlug: 'arakawa', pattern: /荒川|日暮里|西日暮里|町屋|南千住/ },
  { city: '板橋区', region: '東京都', suggestedSlug: 'itabashi', pattern: /板橋|成増|高島平|大山|志村/ },
  { city: '練馬区', region: '東京都', suggestedSlug: 'nerima', pattern: /練馬|大泉学園|石神井|光が丘|江古田/ },
  { city: '足立区', region: '東京都', suggestedSlug: 'adachi', pattern: /足立|北千住|綾瀬|竹ノ塚|西新井/ },
  { city: '葛飾区', region: '東京都', suggestedSlug: 'katsushika', pattern: /葛飾|亀有|金町|新小岩|青砥|柴又/ },
  { city: '江戸川区', region: '東京都', suggestedSlug: 'edogawa', pattern: /江戸川|葛西|西葛西|小岩|船堀|一之江|瑞江/ },
  // 東京多摩
  { city: '八王子市', region: '東京都', suggestedSlug: 'hachioji', pattern: /八王子|高尾|南大沢/ },
  { city: '町田市', region: '東京都', suggestedSlug: 'machida', pattern: /町田|成瀬|鶴川/ },
  { city: '多摩市', region: '東京都', suggestedSlug: 'tama', pattern: /多摩センター|多摩市|聖蹟桜ヶ丘/ },
  { city: '調布市', region: '東京都', suggestedSlug: 'chofu', pattern: /調布|仙川|つつじヶ丘|国領/ },
  { city: '府中市', region: '東京都', suggestedSlug: 'fuchu', pattern: /府中|分倍河原/ },
  { city: '三鷹市', region: '東京都', suggestedSlug: 'mitaka', pattern: /三鷹/ },
  { city: '武蔵野市', region: '東京都', suggestedSlug: 'musashino', pattern: /武蔵野|吉祥寺/ },
  { city: '立川市', region: '東京都', suggestedSlug: 'tachikawa', pattern: /立川/ },
  { city: '国分寺市', region: '東京都', suggestedSlug: 'kokubunji', pattern: /国分寺|西国分寺/ },
  { city: '小金井市', region: '東京都', suggestedSlug: 'koganei', pattern: /小金井|武蔵小金井/ },
  { city: '西東京市', region: '東京都', suggestedSlug: 'nishitokyo', pattern: /西東京|田無|ひばりヶ丘/ },
  { city: '青梅市', region: '東京都', suggestedSlug: 'ome-hamura', pattern: /青梅|河辺/ },
  { city: '羽村市', region: '東京都', suggestedSlug: 'ome-hamura', pattern: /羽村/ },
  // 神奈川
  { city: '横浜市', region: '神奈川県', suggestedSlug: 'yokohama', pattern: /横浜|港北|都筑|青葉|青葉台|日吉|センター北|新横浜|たまプラーザ|金沢八景|磯子|戸塚|上大岡/ },
  { city: '川崎市', region: '神奈川県', suggestedSlug: 'kawasaki', pattern: /川崎|武蔵小杉|中原|溝の口|高津|新百合ヶ丘|登戸/ },
  { city: '横須賀市', region: '神奈川県', suggestedSlug: 'yokosuka', pattern: /横須賀|追浜|久里浜/ },
  { city: '藤沢市', region: '神奈川県', suggestedSlug: 'fujisawa', pattern: /藤沢|湘南台|辻堂|江ノ島/ },
  { city: '鎌倉市', region: '神奈川県', suggestedSlug: 'kamakura', pattern: /鎌倉|大船/ },
  { city: '相模原市', region: '神奈川県', suggestedSlug: 'sagamihara', pattern: /相模原|橋本|相模大野/ },
  { city: '大和市', region: '神奈川県', suggestedSlug: 'yamato', pattern: /大和市|中央林間/ },
  // 千葉
  { city: '千葉市', region: '千葉県', suggestedSlug: 'chiba', pattern: /千葉市|幕張|稲毛|美浜|海浜幕張|蘇我/ },
  { city: '船橋市', region: '千葉県', suggestedSlug: 'funabashi', pattern: /船橋|西船橋|津田沼/ },
  { city: '市川市', region: '千葉県', suggestedSlug: 'ichikawa', pattern: /市川|本八幡|行徳|妙典/ },
  { city: '浦安市', region: '千葉県', suggestedSlug: 'urayasu', pattern: /浦安|新浦安|舞浜/ },
  { city: '松戸市', region: '千葉県', suggestedSlug: 'matsudo', pattern: /松戸|新松戸|北松戸/ },
  { city: '柏市', region: '千葉県', suggestedSlug: 'kashiwa', pattern: /柏市|柏駅|柏の葉|南柏/ },
  { city: '習志野市', region: '千葉県', suggestedSlug: 'narashino', pattern: /習志野|新習志野/ },
  { city: '流山市', region: '千葉県', suggestedSlug: 'nagareyama', pattern: /流山|おおたかの森/ },
  // 埼玉
  { city: 'さいたま市', region: '埼玉県', suggestedSlug: 'saitama', pattern: /さいたま|大宮|浦和|与野|南浦和|武蔵浦和/ },
  { city: '川口市', region: '埼玉県', suggestedSlug: 'kawaguchi', pattern: /川口|西川口|鳩ヶ谷/ },
  { city: '所沢市', region: '埼玉県', suggestedSlug: 'tokorozawa', pattern: /所沢|新所沢/ },
  { city: '越谷市', region: '埼玉県', suggestedSlug: 'koshigaya', pattern: /越谷|南越谷|レイクタウン/ },
  { city: '草加市', region: '埼玉県', suggestedSlug: 'soka', pattern: /草加|獨協大学前/ },
  { city: '戸田市', region: '埼玉県', suggestedSlug: 'toda', pattern: /戸田|戸田公園/ },
  { city: '和光市', region: '埼玉県', suggestedSlug: 'wako', pattern: /和光/ },
  // 大阪・関西
  { city: '大阪市', region: '大阪府', suggestedSlug: 'osaka', pattern: /大阪市|梅田|難波|なんば|天王寺|新大阪|京橋|淀屋橋/ },
  { city: '吹田市', region: '大阪府', suggestedSlug: 'suita', pattern: /吹田|江坂|千里山|万博/ },
  { city: '豊中市', region: '大阪府', suggestedSlug: 'toyonaka', pattern: /豊中|千里中央|庄内/ },
  { city: '高槻市', region: '大阪府', suggestedSlug: 'takatsuki', pattern: /高槻/ },
  { city: '池田市', region: '大阪府', suggestedSlug: 'ikeda', pattern: /池田市|池田駅|石橋阪大/ },
  { city: '摂津市', region: '大阪府', suggestedSlug: 'settsu', pattern: /摂津|千里丘/ },
  { city: '堺市', region: '大阪府', suggestedSlug: 'sakai', pattern: /堺市|なかもず|三国ヶ丘/ },
  { city: '茨木市', region: '大阪府', suggestedSlug: 'ibaraki-osaka', pattern: /茨木/ },
  { city: '枚方市', region: '大阪府', suggestedSlug: 'hirakata', pattern: /枚方|樟葉/ },
  { city: '箕面市', region: '大阪府', suggestedSlug: 'minoh', pattern: /箕面/ },
  { city: '神戸市', region: '兵庫県', suggestedSlug: 'kobe', pattern: /神戸|三宮|住吉|垂水/ },
  { city: '西宮市', region: '兵庫県', suggestedSlug: 'nishinomiya', pattern: /西宮|甲子園|夙川/ },
  { city: '芦屋市', region: '兵庫県', suggestedSlug: 'ashiya', pattern: /芦屋/ },
  { city: '尼崎市', region: '兵庫県', suggestedSlug: 'amagasaki', pattern: /尼崎|武庫之荘/ },
  { city: '京都市', region: '京都府', suggestedSlug: 'kyoto', pattern: /京都/ },
  // その他主要都市
  { city: '名古屋市', region: '愛知県', suggestedSlug: 'nagoya', pattern: /名古屋/ },
  { city: '福岡市', region: '福岡県', suggestedSlug: 'fukuoka', pattern: /福岡|博多|天神/ },
];

const CITY_REGION_MAP = new Map(CITY_DICTIONARY.map((c) => [c.city, c.region]));
const CITY_SLUG_MAP = new Map(CITY_DICTIONARY.map((c) => [c.city, c.suggestedSlug]));

const CITY_TO_EXISTING_SLUG = new Map<string, string>();
for (const [slug, cities] of Object.entries(EXISTING_AREA_COVERED_CITIES)) {
  for (const city of cities) {
    if (!CITY_TO_EXISTING_SLUG.has(city)) {
      CITY_TO_EXISTING_SLUG.set(city, slug);
    }
  }
}

const TOKYO_23_CITIES = CITY_DICTIONARY.filter((c) => c.region === '東京都' && c.city.endsWith('区')).map(
  (c) => c.city
);

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * 公開サイト・フォーム分析用にパス文字列を正規化する（管理画面・API等は null を返す）
 */
export function normalizePublicAnalyticsPath(rawPath: string | null | undefined): string | null {
  const input = (rawPath || '').trim();
  if (!input) return null;

  let pathname = input;
  if (/^https?:\/\//i.test(input)) {
    try {
      pathname = new URL(input).pathname || '/';
    } catch {
      return null;
    }
  } else {
    pathname = input.split('?')[0].split('#')[0] || '/';
  }

  if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }

  // 内部 /site ルートは公開ドメインの正規パスへ寄せる
  if (pathname === '/site') {
    pathname = '/';
  } else if (pathname.startsWith('/site/')) {
    pathname = pathname.slice(5);
  }

  // 管理画面・コーチ・会員マイページ・API・認証等の非公開ルートは除外
  if (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/coach') ||
    pathname.startsWith('/member') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/auth') ||
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/go/') ||
    pathname === '/go'
  ) {
    return null;
  }

  return pathname;
}

/**
 * 会員マイページ・退会パスの正規化（/member*, /withdraw* のみ対象とし、それ以外は null）
 */
export function normalizeMemberAnalyticsPath(rawPath?: string | null): string | null {
  const input = (rawPath || '').trim();
  if (!input) return null;

  let pathname = input;
  if (input.startsWith('http://') || input.startsWith('https://')) {
    try {
      pathname = new URL(input).pathname || '/';
    } catch {
      return null;
    }
  } else {
    pathname = input.split('?')[0].split('#')[0] || '/';
  }

  if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }

  if (
    pathname === '/member' ||
    pathname.startsWith('/member/') ||
    pathname === '/withdraw' ||
    pathname.startsWith('/withdraw/')
  ) {
    return pathname;
  }

  return null;
}

/**
 * 会員ページパスに対応する日本語ラベルを返す
 */
export function getMemberPageLabel(path: string): string {
  if (path === '/member' || path === '/member/dashboard') return '会員ダッシュボード';
  if (path.startsWith('/member/reservation')) return '会員レッスン予約';
  if (path.startsWith('/member/schedule')) return '会員スケジュール';
  if (path.startsWith('/member/reports')) return '会員レッスンレポート';
  if (path.startsWith('/member/billing')) return '会員お支払い・契約';
  if (path.startsWith('/member/tickets')) return '会員チケット';
  if (path.startsWith('/member/profile')) return '会員プロフィール';
  if (path.startsWith('/member/contact')) return '会員お問い合わせ';
  if (path.startsWith('/member/login')) return '会員ログイン';
  if (path.startsWith('/member/signup')) return '会員新規登録';
  if (path.startsWith('/member/activate')) return '会員アカウント有効化';
  if (path.startsWith('/member/cancel')) return '会員予約キャンセル';
  if (path.startsWith('/member/skills')) return '会員スキル';
  if (path.startsWith('/member/news')) return '会員お知らせ';
  if (path.startsWith('/member/articles')) return '会員向け記事';
  if (path.startsWith('/member/lessons')) return '会員レッスン詳細';
  if (path.startsWith('/withdraw')) return '退会手続き';
  return path;
}

function isNoiseGa4Row(row: GA4PagePerformanceRow): boolean {
  const host = (row.hostName || '').toLowerCase();
  if (host.includes('localhost') || host.includes('127.0.0.1') || host.includes('vercel.app')) {
    return true;
  }
  const path = (row.pagePath || '').toLowerCase();
  if (path.includes('debug_mode=1') || path.includes('test_cv')) {
    return true;
  }
  return false;
}

function resolveLineCtaPagePath(log: FunnelAccessLogInput): string | null {
  const meta =
    log.metadata && typeof log.metadata === 'object' && !Array.isArray(log.metadata)
      ? log.metadata
      : {};
  const metaPath = typeof meta.page_path === 'string' ? meta.page_path.trim() : '';
  if (metaPath) {
    return normalizePublicAnalyticsPath(metaPath);
  }
  const pageUrl = (log.page_url || '').trim();
  if (!pageUrl) return null;
  try {
    const parsed = new URL(pageUrl, 'https://swim-partners.com');
    const queryPage = parsed.searchParams.get('page');
    return normalizePublicAnalyticsPath(queryPage || parsed.pathname);
  } catch {
    return normalizePublicAnalyticsPath(pageUrl);
  }
}

/**
 * テキスト（検索クエリ・希望エリア・コーチ対応エリア）から該当する自治体名リストを抽出する
 */
export function extractCitiesFromText(
  rawText: string | null | undefined,
  options?: { expandTokyo23?: boolean }
): string[] {
  const text = (rawText || '').trim();
  if (!text) return [];

  const matched = new Set<string>();
  for (const entry of CITY_DICTIONARY) {
    if (entry.pattern.test(text)) {
      matched.add(entry.city);
    }
  }

  if (options?.expandTokyo23 && /東京23区|23区/.test(text)) {
    for (const ward of TOKYO_23_CITIES) {
      matched.add(ward);
    }
  }

  return Array.from(matched);
}

function resolveSlugFromQueryOrPage(keyword: string, pageUrl: string): string | null {
  const path = normalizePublicAnalyticsPath(pageUrl);
  if (path && path.startsWith('/personal_swim/')) {
    const slug = path.replace('/personal_swim/', '').split('/')[0];
    if (slug && slug !== 'tokyo') {
      return slug;
    }
  }
  const cities = extractCitiesFromText(keyword);
  for (const city of cities) {
    const existingSlug = CITY_TO_EXISTING_SLUG.get(city);
    if (existingSlug) return existingSlug;
  }
  return null;
}

/**
 * GA4・GSC・CRM（アクセスログ・リード・コーチ需給）を統合し、
 * サイト別/ページ別CVR分析および事業拡大（未開拓有望エリア発掘）データを決定論的に構築する
 */
export function buildBusinessExpansionAnalytics(
  input: BuildBusinessExpansionInput
): BusinessExpansionAnalytics {
  const now = input.now ?? new Date();
  const periodDays = input.days ?? 30;

  // 1. サイト・ページ別パフォーマンス集計
  interface PageAccum {
    sessions: number;
    pageviews: number;
    engagedSessions: number;
    durationSum: number;
    keyEvents: number;
    hostSessions: Map<string, number>;
    lineClicks: number;
    trialApplications: number;
  }

  const pageMap = new Map<string, PageAccum>();
  const memberPageMap = new Map<
    string,
    { sessions: number; pageviews: number; engagedSessions: number; durationSum: number }
  >();
  const hostMap = new Map<string, { sessions: number; pageviews: number; keyEvents: number }>();

  const getOrCreatePage = (path: string): PageAccum => {
    let acc = pageMap.get(path);
    if (!acc) {
      acc = {
        sessions: 0,
        pageviews: 0,
        engagedSessions: 0,
        durationSum: 0,
        keyEvents: 0,
        hostSessions: new Map<string, number>(),
        lineClicks: 0,
        trialApplications: 0,
      };
      pageMap.set(path, acc);
    }
    return acc;
  };

  for (const row of input.ga4Pages || []) {
    if (isNoiseGa4Row(row)) continue;

    // 会員マイページ（/member/*, /withdraw）は公開集客ページとは別枠で集計する
    const memberPath = normalizeMemberAnalyticsPath(row.pagePath);
    if (memberPath) {
      const mAcc = memberPageMap.get(memberPath) || {
        sessions: 0,
        pageviews: 0,
        engagedSessions: 0,
        durationSum: 0,
      };
      mAcc.sessions += row.sessions;
      mAcc.pageviews += row.pageviews;
      mAcc.engagedSessions += row.engagedSessions;
      mAcc.durationSum += row.averageSessionDuration * Math.max(row.sessions, 0);
      memberPageMap.set(memberPath, mAcc);
      continue;
    }

    const normalizedPath = normalizePublicAnalyticsPath(row.pagePath);
    if (!normalizedPath) continue;

    const acc = getOrCreatePage(normalizedPath);
    acc.sessions += row.sessions;
    acc.pageviews += row.pageviews;
    acc.engagedSessions += row.engagedSessions;
    acc.durationSum += row.averageSessionDuration * Math.max(row.sessions, 0);
    acc.keyEvents += row.keyEvents;

    const host = (row.hostName || 'swim-partners.com').trim().toLowerCase();
    acc.hostSessions.set(host, (acc.hostSessions.get(host) || 0) + row.sessions);

    const hostEntry = hostMap.get(host) || { sessions: 0, pageviews: 0, keyEvents: 0 };
    hostEntry.sessions += row.sessions;
    hostEntry.pageviews += row.pageviews;
    hostEntry.keyEvents += row.keyEvents;
    hostMap.set(host, hostEntry);
  }

  let totalLineClicks = 0;
  for (const log of input.accessLogs) {
    if (isNoiseAccessLog(log)) continue;
    if ((log.form_type || '').trim() !== 'line_cta') continue;

    totalLineClicks += 1;
    const path = resolveLineCtaPagePath(log);
    if (path) {
      getOrCreatePage(path).lineClicks += 1;
    }
  }

  const validLeads = input.leads.filter((lead) => !isTestLead(lead));
  let attributedApplications = 0;
  let unattributedApplications = 0;

  for (const lead of validLeads) {
    const lp = extractLandingPagePath(lead.landing_page);
    const normalizedLp = lp ? normalizePublicAnalyticsPath(lp) : null;
    if (normalizedLp) {
      attributedApplications += 1;
      getOrCreatePage(normalizedLp).trialApplications += 1;
    } else {
      unattributedApplications += 1;
    }
  }

  const pages: SitePagePerformanceItem[] = [];
  let totalSessions = 0;
  let totalPageviews = 0;

  for (const [path, acc] of pageMap.entries()) {
    totalSessions += acc.sessions;
    totalPageviews += acc.pageviews;

    let topHost = 'swim-partners.com';
    let topHostSessions = -1;
    for (const [host, cnt] of acc.hostSessions.entries()) {
      if (cnt > topHostSessions) {
        topHost = host;
        topHostSessions = cnt;
      }
    }

    const totalConversions = acc.lineClicks + acc.trialApplications;
    const trialCvr =
      acc.sessions > 0 ? round1((acc.trialApplications / acc.sessions) * 100) : 0;
    const totalCvr =
      acc.sessions > 0 ? round1((totalConversions / acc.sessions) * 100) : 0;
    const engagementRate =
      acc.sessions > 0 ? round1((acc.engagedSessions / acc.sessions) * 100) : 0;
    const avgDurationSec =
      acc.sessions > 0 ? Math.round(acc.durationSum / acc.sessions) : 0;

    let status: PagePerformanceStatus = 'low_volume';
    if (acc.sessions >= 20 && totalCvr >= 3) {
      status = 'high_performer';
    } else if (acc.sessions >= 30 && totalCvr < 1.5) {
      status = 'needs_cvr_fix';
    } else if (acc.sessions < 20 && totalConversions >= 1) {
      status = 'needs_traffic';
    }

    pages.push({
      page_path: path,
      page_label: getPageNameJa(path),
      category: classifyPageCategory(path),
      host_name: topHost,
      sessions: acc.sessions,
      pageviews: acc.pageviews,
      avg_duration_sec: avgDurationSec,
      engagement_rate_percent: engagementRate,
      line_clicks: acc.lineClicks,
      trial_applications: acc.trialApplications,
      ga4_key_events: acc.keyEvents,
      total_conversions: totalConversions,
      trial_cvr_percent: trialCvr,
      total_cvr_percent: totalCvr,
      status,
    });
  }

  pages.sort((a, b) => {
    if (b.sessions !== a.sessions) return b.sessions - a.sessions;
    return b.total_conversions - a.total_conversions;
  });

  const byHost: HostSummaryItem[] = Array.from(hostMap.entries())
    .map(([host_name, stats]) => ({
      host_name,
      sessions: stats.sessions,
      pageviews: stats.pageviews,
      key_events: stats.keyEvents,
    }))
    .sort((a, b) => b.sessions - a.sessions);

  const totalTrialApplications = validLeads.length;
  const attributionRate =
    totalTrialApplications > 0
      ? round1((attributedApplications / totalTrialApplications) * 100)
      : 0;
  const overallLineCtr =
    totalSessions > 0 ? round1((totalLineClicks / totalSessions) * 100) : 0;
  const overallTrialCvr =
    totalSessions > 0 ? round1((totalTrialApplications / totalSessions) * 100) : 0;
  const overallTotalCvr =
    totalSessions > 0
      ? round1(((totalLineClicks + totalTrialApplications) / totalSessions) * 100)
      : 0;

  // 2. 市区町村別 需給＆検索ポテンシャル集計（GA4 × GSC × CRM × コーチ）
  interface CityAccum {
    cityName: string;
    regionName: string;
    ga4Sessions: number;
    ga4Pageviews: number;
    ga4KeyEvents: number;
    gscImpressions: number;
    gscClicks: number;
    gscPositionWeightedSum: number;
    queries: Map<string, number>;
    crmApplications: number;
    coachIds: Set<string>;
  }

  const cityMap = new Map<string, CityAccum>();
  const getOrCreateCity = (cityName: string, regionHint?: string): CityAccum => {
    let acc = cityMap.get(cityName);
    if (!acc) {
      acc = {
        cityName,
        regionName: CITY_REGION_MAP.get(cityName) || regionHint || '未分類',
        ga4Sessions: 0,
        ga4Pageviews: 0,
        ga4KeyEvents: 0,
        gscImpressions: 0,
        gscClicks: 0,
        gscPositionWeightedSum: 0,
        queries: new Map<string, number>(),
        crmApplications: 0,
        coachIds: new Set<string>(),
      };
      cityMap.set(cityName, acc);
    }
    return acc;
  };

  // GA4市区町村データ反映
  for (const row of input.ga4Cities || []) {
    if (!row.cityJa || row.cityJa === 'エリア未特定') continue;
    const acc = getOrCreateCity(row.cityJa, row.regionJa);
    acc.ga4Sessions += row.sessions;
    acc.ga4Pageviews += row.pageviews;
    acc.ga4KeyEvents += row.keyEvents;
  }

  // GSC 検索クエリ・ページ別データ反映（市区町村単位＋既存エリアLP集計用）
  const gscBySlug = new Map<string, { impressions: number; clicks: number }>();
  for (const kp of input.gscData?.keywordPages || []) {
    const matchedCities = extractCitiesFromText(kp.keyword);
    for (const cityName of matchedCities) {
      const acc = getOrCreateCity(cityName);
      acc.gscImpressions += kp.impressions;
      acc.gscClicks += kp.clicks;
      acc.gscPositionWeightedSum += kp.position * Math.max(kp.impressions, 1);
      acc.queries.set(kp.keyword, (acc.queries.get(kp.keyword) || 0) + kp.impressions);
    }

    const slug = resolveSlugFromQueryOrPage(kp.keyword, kp.pageUrl);
    if (slug) {
      const prev = gscBySlug.get(slug) || { impressions: 0, clicks: 0 };
      prev.impressions += kp.impressions;
      prev.clicks += kp.clicks;
      gscBySlug.set(slug, prev);
    }
  }

  // CRM 申込リード（希望駅・エリア）反映
  for (const lead of validLeads) {
    const locationText = [lead.area, lead.lesson_location, lead.confirmed_location]
      .filter(Boolean)
      .join(' ');
    const matchedCities = extractCitiesFromText(locationText);
    for (const cityName of matchedCities) {
      getOrCreateCity(cityName).crmApplications += 1;
    }
  }

  // 稼働コーチの対応可能自治体反映
  const availabilitiesByCoach = new Map<string, string[]>();
  for (const av of input.availabilities) {
    const list = availabilitiesByCoach.get(av.coach_id) || [];
    if (av.area) list.push(av.area);
    availabilitiesByCoach.set(av.coach_id, list);
  }

  for (const coach of input.coaches) {
    if ((coach.role && coach.role !== 'coach') || coach.status === 'inactive') {
      continue;
    }
    const coachAreaTexts = [
      coach.base_area || '',
      ...(availabilitiesByCoach.get(coach.id) || []),
    ].join(' ');
    const coveredCities = extractCitiesFromText(coachAreaTexts, { expandTokyo23: true });
    for (const cityName of coveredCities) {
      getOrCreateCity(cityName).coachIds.add(coach.id);
    }
  }

  // 3. 未開拓エリア（専用LPなし）の発掘ランキング作成
  const untappedOpportunities: UntappedAreaOpportunity[] = [];
  for (const acc of cityMap.values()) {
    if (CITY_TO_EXISTING_SLUG.has(acc.cityName)) continue;

    // 需要シグナルが一切ない自治体は除外
    const hasDemand =
      acc.ga4Sessions >= 3 || acc.gscImpressions >= 10 || acc.crmApplications >= 1;
    if (!hasDemand) continue;

    const accessScore = Math.min(35, Math.round(acc.ga4Sessions * 1.2));
    const searchScore = Math.min(
      35,
      Math.round(acc.gscImpressions * 0.15 + acc.gscClicks * 2.5)
    );
    const leadScore = Math.min(20, acc.crmApplications * 10);
    const untappedBonus = 10;
    const opportunityScore = Math.min(
      100,
      accessScore + searchScore + leadScore + untappedBonus
    );

    const gscAvgPosition =
      acc.gscImpressions > 0
        ? round1(acc.gscPositionWeightedSum / acc.gscImpressions)
        : null;

    const topQueries = Array.from(acc.queries.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([q]) => q);

    const coachCount = acc.coachIds.size;
    let recommendedAction: AreaExpansionAction = 'create_new_area_lp';
    let actionReason = `専用LP未整備ながらGA4 ${acc.ga4Sessions}件・検索表示 ${acc.gscImpressions}回・申込 ${acc.crmApplications}件の需要あり`;

    if (coachCount === 0 && (acc.crmApplications > 0 || acc.ga4Sessions >= 10)) {
      recommendedAction = 'recruit_coaches';
      actionReason = `需要あり（アクセス ${acc.ga4Sessions} / 申込 ${acc.crmApplications}）だが稼働コーチ0名。コーチ採用＋専用LP新設を優先`;
    }

    untappedOpportunities.push({
      city_name: acc.cityName,
      region_name: acc.regionName,
      ga4_sessions: acc.ga4Sessions,
      ga4_pageviews: acc.ga4Pageviews,
      ga4_key_events: acc.ga4KeyEvents,
      gsc_impressions: acc.gscImpressions,
      gsc_clicks: acc.gscClicks,
      gsc_avg_position: gscAvgPosition,
      top_queries: topQueries,
      crm_applications: acc.crmApplications,
      active_coaches_count: coachCount,
      opportunity_score: opportunityScore,
      recommended_action: recommendedAction,
      action_reason: actionReason,
      suggested_slug: CITY_SLUG_MAP.get(acc.cityName) || 'new-area',
    });
  }

  untappedOpportunities.sort((a, b) => {
    if (b.opportunity_score !== a.opportunity_score) {
      return b.opportunity_score - a.opportunity_score;
    }
    return b.crm_applications - a.crm_applications || b.ga4_sessions - a.ga4_sessions;
  });

  // 4. 既存エリアLP別のアクセス×検索×申込×コーチ需給まとめ
  const pageLookup = new Map(pages.map((p) => [p.page_path, p]));
  const existingAreaPerformance: ExistingAreaPerformanceItem[] = AREA_SEO_AUDIT_DATA.map(
    (areaItem) => {
      const lpPath = `/personal_swim/${areaItem.slug}`;
      const lpPerf = pageLookup.get(lpPath);
      const coveredCities = EXISTING_AREA_COVERED_CITIES[areaItem.slug] || [];

      let regionSessions = 0;
      let crmApps = 0;
      const coachIdSet = new Set<string>();

      for (const cityName of coveredCities) {
        const cityAcc = cityMap.get(cityName);
        if (!cityAcc) continue;
        regionSessions += cityAcc.ga4Sessions;
        crmApps += cityAcc.crmApplications;
        for (const cid of cityAcc.coachIds) {
          coachIdSet.add(cid);
        }
      }

      // LPへの直接流入に基づく申込・LINEクリックも補完
      const lpSessions = lpPerf?.sessions ?? 0;
      const lpApps = lpPerf?.trial_applications ?? 0;
      const lineClicks = lpPerf?.line_clicks ?? 0;
      const effectiveApps = Math.max(crmApps, lpApps);
      const gscStats = gscBySlug.get(areaItem.slug) || { impressions: 0, clicks: 0 };

      const lpCvr =
        lpSessions > 0 ? round1(((lineClicks + lpApps) / lpSessions) * 100) : 0;

      const coachesCount = coachIdSet.size;
      let recommendedAction: AreaExpansionAction = 'monitor';
      let actionReason = 'アクセス・申込データの蓄積を継続計測中';

      if (coachesCount === 0 && (effectiveApps > 0 || regionSessions >= 10)) {
        recommendedAction = 'recruit_coaches';
        actionReason = `商圏需要に対し稼働コーチが0名（地域アクセス ${regionSessions}件・申込 ${effectiveApps}件）`;
      } else if (lpSessions >= 25 && lineClicks + lpApps === 0) {
        recommendedAction = 'optimize_lp_cvr';
        actionReason = `LP閲覧 ${lpSessions}件に対しCV 0件。ファーストビュー・CTA導線の検証が必要`;
      } else if (effectiveApps > 0 && coachesCount > 0) {
        recommendedAction = 'scale_acquisition';
        actionReason = `コーチ ${coachesCount}名稼働・申込 ${effectiveApps}件。記事強化や広告で拡大余地あり`;
      }

      return {
        area_slug: areaItem.slug,
        area_label: areaItem.areaName.split('（')[0],
        prefecture_ja: areaItem.prefectureJa,
        lp_path: lpPath,
        ga4_lp_sessions: lpSessions,
        ga4_region_sessions: regionSessions,
        gsc_impressions: gscStats.impressions,
        gsc_clicks: gscStats.clicks,
        line_clicks: lineClicks,
        crm_applications: effectiveApps,
        active_coaches_count: coachesCount,
        lp_cvr_percent: lpCvr,
        recommended_action: recommendedAction,
        action_reason: actionReason,
      };
    }
  ).sort((a, b) => {
    if (b.crm_applications !== a.crm_applications) {
      return b.crm_applications - a.crm_applications;
    }
    return b.ga4_lp_sessions + b.ga4_region_sessions - (a.ga4_lp_sessions + a.ga4_region_sessions);
  });

  const memberPagesList: MemberPageUsageItem[] = [];
  let memberTotalSessions = 0;
  let memberTotalPageviews = 0;

  for (const [path, acc] of memberPageMap.entries()) {
    memberTotalSessions += acc.sessions;
    memberTotalPageviews += acc.pageviews;
    memberPagesList.push({
      page_path: path,
      page_label: getMemberPageLabel(path),
      sessions: acc.sessions,
      pageviews: acc.pageviews,
      avg_duration_sec: acc.sessions > 0 ? Math.round(acc.durationSum / acc.sessions) : 0,
      engagement_rate_percent:
        acc.sessions > 0 ? round1((acc.engagedSessions / acc.sessions) * 100) : 0,
    });
  }

  memberPagesList.sort((a, b) => {
    if (b.pageviews !== a.pageviews) return b.pageviews - a.pageviews;
    return b.sessions - a.sessions;
  });

  const defaultHealth: TrackingHealthStatus = {
    gtm_configured: false,
    gtm_id_preview: null,
    ga4_configured: false,
    ga4_id_preview: null,
    google_ads_configured: false,
    google_ads_line_label_configured: false,
    clarity_configured: false,
    ga4_mp_configured: false,
    ga4_data_api_connected: input.ga4Pages !== null || input.ga4Cities !== null,
    gsc_api_connected: input.gscData !== null,
    site_engagement_events_enabled: true,
    form_dropoff_tracking_enabled: true,
    ...input.trackingHealth,
  };

  return {
    generated_at: now.toISOString(),
    period_days: periodDays,
    site_summary: {
      total_sessions: totalSessions,
      total_pageviews: totalPageviews,
      total_line_clicks: totalLineClicks,
      total_trial_applications: totalTrialApplications,
      attributed_applications: attributedApplications,
      unattributed_applications: unattributedApplications,
      attribution_rate_percent: attributionRate,
      overall_line_ctr_percent: overallLineCtr,
      overall_trial_cvr_percent: overallTrialCvr,
      overall_total_cvr_percent: overallTotalCvr,
      by_host: byHost,
    },
    pages,
    member_pages: {
      total_sessions: memberTotalSessions,
      total_pageviews: memberTotalPageviews,
      pages: memberPagesList,
    },
    untapped_opportunities: untappedOpportunities.slice(0, 15),
    existing_area_performance: existingAreaPerformance,
    tracking_health: defaultHealth,
  };
}

const LINE_ACCESS_LOGS_PAGE_SIZE = 1000;

/**
 * PostgREST のデフォルト1,000行上限を回避するため、line_cta アクセスログを range ページングで全件取得する
 */
export async function fetchLineCtaAccessLogsPaginated(
  supabase: ReturnType<typeof createAdminClient>,
  startIso: string,
  maxRows = 5000
): Promise<FunnelAccessLogInput[]> {
  const results: FunnelAccessLogInput[] = [];
  const safeMaxRows = Math.max(LINE_ACCESS_LOGS_PAGE_SIZE, maxRows);

  for (let from = 0; from < safeMaxRows; from += LINE_ACCESS_LOGS_PAGE_SIZE) {
    const to = Math.min(from + LINE_ACCESS_LOGS_PAGE_SIZE - 1, safeMaxRows - 1);
    const { data, error } = await supabase
      .from('line_access_logs')
      .select('id, created_at, line_user_id, form_type, page_url, user_agent, metadata')
      .eq('form_type', 'line_cta')
      .gte('created_at', startIso)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error || !data || data.length === 0) {
      break;
    }

    results.push(...(data as FunnelAccessLogInput[]));
    if (data.length < to - from + 1) {
      break;
    }
  }

  return results;
}

/**
 * Supabase・GA4・Search Console から直近N日間の実データを取得し、事業拡大・ページ別CVR分析を組み立てる
 */
export async function fetchBusinessExpansionAnalytics(
  days = 30
): Promise<BusinessExpansionAnalytics> {
  const safeDays = Math.min(Math.max(Math.round(days), 1), 365);
  const now = new Date();
  const startIso = new Date(now.getTime() - safeDays * 24 * 60 * 60 * 1000).toISOString();

  const supabase = createAdminClient();

  const [
    ga4Pages,
    ga4Cities,
    gscData,
    accessLogs,
    leadsRes,
    coachesRes,
    availabilitiesRes,
  ] = await Promise.all([
    fetchGA4PageConversionAnalytics(safeDays).catch(() => null),
    fetchGA4DetailedCityAnalytics(safeDays).catch(() => null),
    fetchSearchConsoleAnalytics().catch(() => null),
    fetchLineCtaAccessLogsPaginated(supabase, startIso, 5000),
    supabase
      .from('leads')
      .select(
        'id, created_at, name, email, status, area, lesson_location, confirmed_location, landing_page'
      )
      .gte('created_at', startIso)
      .order('created_at', { ascending: false })
      .limit(2000),
    supabase
      .from('profiles')
      .select('id, role, status, base_area')
      .eq('role', 'coach'),
    supabase
      .from('coach_availabilities')
      .select('coach_id, area'),
  ]);

  const gtmId = resolveGtmId();
  const gaMeasurementId = resolveGaMeasurementId();
  const googleAdsId = resolveGoogleAdsId();
  const googleAdsLineLabel = resolveGoogleAdsLineLabel();
  const clarityId = resolveClarityProjectId();
  const ga4MpConfigured = Boolean(
    process.env.GA4_MEASUREMENT_ID?.trim() && process.env.GA4_API_SECRET?.trim()
  );

  return buildBusinessExpansionAnalytics({
    now,
    days: safeDays,
    ga4Pages,
    ga4Cities,
    gscData,
    accessLogs,
    leads: (leadsRes.data || []) as ExpansionLeadInput[],
    coaches: (coachesRes.data || []) as ExpansionCoachInput[],
    availabilities: (availabilitiesRes.data || []) as ExpansionAvailabilityInput[],
    trackingHealth: {
      gtm_configured: Boolean(gtmId),
      gtm_id_preview: gtmId,
      ga4_configured: Boolean(gaMeasurementId),
      ga4_id_preview: gaMeasurementId,
      google_ads_configured: Boolean(googleAdsId),
      google_ads_line_label_configured: Boolean(googleAdsLineLabel),
      clarity_configured: Boolean(clarityId),
      ga4_mp_configured: ga4MpConfigured,
      ga4_data_api_connected: ga4Pages !== null || ga4Cities !== null,
      gsc_api_connected: gscData !== null,
      site_engagement_events_enabled: true,
      form_dropoff_tracking_enabled: true,
    },
  });
}

export interface WeeklyBusinessExpansionDeltas {
  previous_week_key: string;
  sessions_diff: number;
  line_clicks_diff: number;
  trial_applications_diff: number;
  total_cvr_diff_percent: number;
  newly_surfaced_areas: string[];
}

export interface WeeklyBusinessExpansionSnapshot {
  week_key: string;
  captured_at: string;
  period_days: number;
  site_summary: BusinessExpansionAnalytics['site_summary'];
  top_pages: SitePagePerformanceItem[];
  needs_cvr_fix_pages: SitePagePerformanceItem[];
  untapped_opportunities: UntappedAreaOpportunity[];
  top_existing_areas: ExistingAreaPerformanceItem[];
  tracking_health: TrackingHealthStatus;
  deltas: WeeklyBusinessExpansionDeltas | null;
}

export interface WeeklyBusinessExpansionHistoryPayload {
  version: '1.0.0';
  updated_at: string;
  snapshots: WeeklyBusinessExpansionSnapshot[];
}

export interface WeeklyBusinessExpansionPipelineResult {
  success: boolean;
  snapshot: WeeklyBusinessExpansionSnapshot;
  historyLength: number;
}

/**
 * 事業拡大分析データと前回スナップショットから週次スナップショット（前週比・新登場エリア含む）を構築する
 */
export function buildWeeklyBusinessExpansionSnapshot(
  analytics: BusinessExpansionAnalytics,
  previousSnapshot?: WeeklyBusinessExpansionSnapshot | null,
  now: Date = new Date()
): WeeklyBusinessExpansionSnapshot {
  const weekKey = resolveJstWeekKey(now);
  const capturedAt = now.toISOString();

  const topPages = analytics.pages.slice(0, 15);
  const needsCvrFixPages = analytics.pages
    .filter((p) => p.status === 'needs_cvr_fix')
    .slice(0, 10);
  const untappedTop15 = analytics.untapped_opportunities.slice(0, 15);
  const topExistingAreas = analytics.existing_area_performance.slice(0, 15);

  let deltas: WeeklyBusinessExpansionDeltas | null = null;
  if (previousSnapshot) {
    const prevUntappedSet = new Set(
      previousSnapshot.untapped_opportunities.map((a) => a.city_name)
    );
    const newlySurfacedAreas = untappedTop15
      .filter((a) => !prevUntappedSet.has(a.city_name))
      .map((a) => a.city_name);

    deltas = {
      previous_week_key: previousSnapshot.week_key,
      sessions_diff:
        analytics.site_summary.total_sessions -
        previousSnapshot.site_summary.total_sessions,
      line_clicks_diff:
        analytics.site_summary.total_line_clicks -
        previousSnapshot.site_summary.total_line_clicks,
      trial_applications_diff:
        analytics.site_summary.total_trial_applications -
        previousSnapshot.site_summary.total_trial_applications,
      total_cvr_diff_percent: round1(
        analytics.site_summary.overall_total_cvr_percent -
          previousSnapshot.site_summary.overall_total_cvr_percent
      ),
      newly_surfaced_areas: newlySurfacedAreas,
    };
  }

  return {
    week_key: weekKey,
    captured_at: capturedAt,
    period_days: analytics.period_days,
    site_summary: analytics.site_summary,
    top_pages: topPages,
    needs_cvr_fix_pages: needsCvrFixPages,
    untapped_opportunities: untappedTop15,
    top_existing_areas: topExistingAreas,
    tracking_health: analytics.tracking_health,
    deltas,
  };
}

/**
 * app_configs から最新の週次事業拡大スナップショット履歴を取得する
 */
export async function getLatestWeeklyBusinessExpansionHistory(): Promise<WeeklyBusinessExpansionHistoryPayload | null> {
  try {
    const supabase = createAdminClient();
    if (!supabase) return null;
    const { data, error } = await supabase
      .from('app_configs')
      .select('value')
      .eq('key', WEEKLY_BUSINESS_EXPANSION_CONFIG_KEY)
      .maybeSingle();

    if (error || !data?.value) return null;
    const parsed =
      typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
    if (parsed && Array.isArray(parsed.snapshots)) {
      return parsed as WeeklyBusinessExpansionHistoryPayload;
    }
    return null;
  } catch (err) {
    console.warn('[WeeklyBusinessExpansion] Failed to read history:', err);
    return null;
  }
}

/**
 * 週次事業拡大分析を実行し、app_configs へ最新52週分の履歴スナップショットを保存する
 */
export async function runWeeklyBusinessExpansionPipeline(
  days = 30
): Promise<WeeklyBusinessExpansionPipelineResult> {
  const now = new Date();
  const currentWeekKey = resolveJstWeekKey(now);

  const [analytics, existingHistory] = await Promise.all([
    fetchBusinessExpansionAnalytics(days),
    getLatestWeeklyBusinessExpansionHistory(),
  ]);

  const existingSnapshots = existingHistory?.snapshots ?? [];
  const previousSnapshot =
    existingSnapshots.find((s) => s.week_key !== currentWeekKey) ?? null;

  const snapshot = buildWeeklyBusinessExpansionSnapshot(
    analytics,
    previousSnapshot,
    now
  );

  const otherWeeks = existingSnapshots.filter(
    (s) => s.week_key !== snapshot.week_key
  );
  const updatedSnapshots = [snapshot, ...otherWeeks].slice(
    0,
    MAX_EXPANSION_HISTORY_WEEKS
  );

  const payload: WeeklyBusinessExpansionHistoryPayload = {
    version: '1.0.0',
    updated_at: snapshot.captured_at,
    snapshots: updatedSnapshots,
  };

  try {
    const supabase = createAdminClient();
    if (supabase) {
      const { error } = await supabase.from('app_configs').upsert(
        {
          key: WEEKLY_BUSINESS_EXPANSION_CONFIG_KEY,
          value: JSON.stringify(payload),
          description:
            '週次事業拡大スナップショット履歴（ページ別CVR・未開拓有望エリア・タグ稼働）',
          updated_at: snapshot.captured_at,
        },
        { onConflict: 'key' }
      );
      if (error) {
        console.warn(
          '[WeeklyBusinessExpansion] app_configs upsert warning:',
          error.message
        );
      }
    }
  } catch (err) {
    console.warn('[WeeklyBusinessExpansion] Failed to persist snapshot:', err);
  }

  return {
    success: true,
    snapshot,
    historyLength: updatedSnapshots.length,
  };
}
