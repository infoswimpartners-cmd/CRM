import { createAdminClient } from '@/lib/supabase/admin';
import { AREA_SEO_AUDIT_DATA } from '@/lib/area-seo-audit';
import { extractLandingPagePath } from '@/lib/ga4-attribution';
import type { AioCaseStudyStatus } from '@/lib/aio-case-studies';
import {
  getLatestWeeklySeoGrowthHistory,
  type WeeklySeoGrowthSnapshot,
} from '@/lib/site/weekly-seo-growth';
import {
  fetchWeeklyFunnelAnalytics,
  type WeeklyFunnelAnalytics,
} from '@/lib/site/weekly-funnel-analytics';
import {
  fetchBusinessExpansionAnalytics,
  getLatestWeeklyBusinessExpansionHistory,
  type BusinessExpansionAnalytics,
  type WeeklyBusinessExpansionSnapshot,
} from '@/lib/site/business-expansion-analytics';

export const MONTHLY_TARGET_LESSONS = 200;

const TRIAL_CONFIRMED_STATUSES = new Set([
  '体験確定',
  '体験予約確定',
  '月謝契約完了',
]);

export interface WeeklyAnalyticsAreaDefinition {
  area_slug: string;
  area_label: string;
  has_dedicated_lp: boolean;
  monthly_search_volume: number;
}

const AREA_DEFINITIONS: WeeklyAnalyticsAreaDefinition[] = [
  ...AREA_SEO_AUDIT_DATA.map((item) => ({
    area_slug: item.slug,
    area_label: item.areaName.split('（')[0],
    has_dedicated_lp: item.hasDedicatedLp,
    monthly_search_volume: item.monthlySearchVolume,
  })),
  {
    area_slug: 'other',
    area_label: 'その他・未分類',
    has_dedicated_lp: false,
    monthly_search_volume: 0,
  },
];

const AREA_KEYWORD_RULES: Array<{ slug: string; pattern: RegExp }> = [
  { slug: 'meguro', pattern: /目黒|中目黒|自由が丘|学芸大学|都立大学|祐天寺|不動前|洗足/ },
  { slug: 'minato', pattern: /港|芝浦|田町|麻布|六本木|青山|白金|表参道|浜松町|赤坂|港南|高輪/ },
  { slug: 'chuo', pattern: /中央区|勝どき|晴海|月島|日本橋|水天宮前|人形町|銀座|築地|八丁堀|茅場町/ },
  { slug: 'shinagawa', pattern: /品川|大崎|五反田|大井町|武蔵小山|戸越|荏原|新馬場/ },
  { slug: 'setagaya', pattern: /世田谷|三軒茶屋|池尻|二子玉川|成城|駒場|用賀|等々力|駒沢|桜新町|祖師ヶ谷大蔵|千歳船橋/ },
  { slug: 'shibuya', pattern: /渋谷|代々木|恵比寿|千駄ヶ谷|原宿|広尾|初台|笹塚/ },
  { slug: 'shinjuku', pattern: /新宿|高田馬場|四ツ谷|神楽坂|落合|早稲田|飯田橋|市ヶ谷/ },
  { slug: 'suginami', pattern: /荻窪|杉並|阿佐ヶ谷|高井戸|高円寺|上井草|西荻窪|方南町|永福町/ },
  { slug: 'chiyoda', pattern: /千代田|麹町|九段下|神田|秋葉原|大手町|永田町|半蔵門/ },
  { slug: 'arakawa', pattern: /荒川|日暮里|西日暮里|町屋|南千住|三河島/ },
  { slug: 'edogawa', pattern: /江戸川|葛西|西葛西|小岩|船堀|平井|一之江|瑞江/ },
  { slug: 'koto', pattern: /江東|豊洲|有明|東雲|清澄|門前仲町|亀戸|木場|東陽町|大島|森下/ },
  { slug: 'urayasu', pattern: /浦安|新浦安|舞浜/ },
  { slug: 'ichikawa', pattern: /市川|本八幡|行徳|妙典|下総中山/ },
  { slug: 'matsudo', pattern: /松戸|新松戸|北松戸|東松戸|馬橋/ },
  { slug: 'funabashi', pattern: /船橋|西船橋|津田沼|八千代/ },
  { slug: 'chiba', pattern: /千葉|幕張|稲毛|美浜|花見川|若葉/ },
  { slug: 'yokohama', pattern: /横浜|港北|都筑|青葉|青葉台|長津田|日吉|センター北|新横浜|たまプラーザ|北山田|あざみ野/ },
  { slug: 'kawasaki', pattern: /川崎|武蔵小杉|中原|溝の口|高津|幸区|久地|武蔵中原/ },
  { slug: 'hakkei', pattern: /八景|金沢|磯子|横須賀|新杉田|金沢文庫/ },
  { slug: 'hachioji', pattern: /八王子|町田|多摩|調布|府中|国分寺|立川|三鷹|吉祥寺|西東京/ },
  { slug: 'saitama', pattern: /さいたま|埼玉|大宮|浦和|川口|草加|越谷|三郷|八潮/ },
  { slug: 'ome-hamura', pattern: /青梅|羽村|福生|あきる野/ },
  { slug: 'suita', pattern: /吹田|江坂|千里山|万博|北千里/ },
  { slug: 'toyonaka', pattern: /豊中|千里中央|庄内|曽根/ },
  { slug: 'takatsuki', pattern: /高槻|富田/ },
  { slug: 'ibaraki', pattern: /茨木|南茨木|彩都西/ },
  { slug: 'ikeda', pattern: /池田|石橋阪大/ },
  { slug: 'settsu', pattern: /摂津|千里丘|正雀/ },
  { slug: 'osaka', pattern: /大阪|梅田|難波|なんば|天王寺|新大阪|京橋|淀屋橋/ },
  { slug: 'kobe', pattern: /神戸|三宮|元町|六甲道|岡本|住吉|灘|東灘/ },
];

/**
 * 単一のエリア・駅・施設文字列を標準 area_slug へ分類する
 */
export function classifyAreaSlugFromText(rawText?: string | null): string {
  const text = (rawText || '').trim();
  if (!text) return 'other';
  const normalized = text.toLowerCase();

  for (const def of AREA_DEFINITIONS) {
    if (def.area_slug !== 'other' && normalized === def.area_slug) {
      return def.area_slug;
    }
  }
  if (normalized === 'minato' || normalized === 'meguro_minato') return 'meguro';
  if (normalized === 'shibuya' || normalized === 'shinjuku' || normalized === 'setagaya_shibuya') return 'setagaya';
  if (normalized === 'chiba_city') return 'chiba';
  if (normalized === 'hakkei_kanazawa') return 'hakkei';
  if (normalized === 'kawasaki_kosugi') return 'kawasaki';
  if (normalized === 'hachioji_machida') return 'hachioji';
  if (normalized === 'saitama_kawaguchi') return 'saitama';

  for (const rule of AREA_KEYWORD_RULES) {
    if (rule.pattern.test(text)) {
      return rule.slug;
    }
  }
  return 'other';
}

/**
 * コーチの対応エリア文字列（複数列挙や広域指定を含む）から該当する全 area_slug を抽出する
 */
export function extractCoveredAreaSlugsFromText(rawText?: string | null): string[] {
  const text = (rawText || '').trim();
  if (!text) return [];
  const matched = new Set<string>();

  for (const rule of AREA_KEYWORD_RULES) {
    if (rule.pattern.test(text)) {
      matched.add(rule.slug);
    }
  }

  if (/東京23区|23区/.test(text)) {
    matched.add('meguro');
    matched.add('minato');
    matched.add('chuo');
    matched.add('shinagawa');
    matched.add('setagaya');
    matched.add('shibuya');
    matched.add('shinjuku');
    matched.add('suginami');
    matched.add('chiyoda');
    matched.add('arakawa');
    matched.add('koto');
    matched.add('edogawa');
  }

  if (matched.size === 0) {
    const single = classifyAreaSlugFromText(text);
    if (single !== 'other') matched.add(single);
  }

  return Array.from(matched);
}

export interface SummaryLessonInput {
  id: string;
  lesson_date: string;
  location?: string | null;
  status?: string | null;
  cancelled_at?: string | null;
}

export interface SummaryLeadInput {
  id: string;
  created_at: string;
  assigned_at?: string | null;
  status: string;
  area?: string | null;
  lesson_location?: string | null;
  confirmed_location?: string | null;
  email?: string | null;
  phone?: string | null;
  line_user_id?: string | null;
  landing_page?: string | null;
  utm_source?: string | null;
  utm_medium?: string | null;
}

export interface SummaryStudentInput {
  id: string;
  status?: string | null;
  membership_started_at?: string | null;
  membership_type_id?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  line_user_id?: string | null;
}

export interface SummaryMembershipTypeInput {
  id: string;
  name?: string | null;
}

export interface SummaryCoachInput {
  id: string;
  role?: string | null;
  status?: string | null;
  base_area?: string | null;
}

export interface SummaryAvailabilityInput {
  coach_id: string;
  area: string;
}

export interface SummaryAioCaseInput {
  slug: string;
  area_slug: string;
  status: AioCaseStudyStatus;
  published_at?: string | null;
  created_at: string;
}

export interface WeeklyAnalyticsSummaryResponse {
  generated_at: string;
  period: {
    days: number;
    start_iso: string;
    end_iso: string;
  };
  kpi_summary: {
    lessons_completed_count: number;
    monthly_target_lessons: number;
    projected_monthly_lessons: number;
    monthly_200_pace_rate_percent: number;
    trial_applications_count: number;
    trial_confirmed_count: number;
    monthly_contracts_count: number;
    trial_to_member_conversion_rate_percent: number;
  };
  area_demand_supply: Array<{
    area_slug: string;
    area_label: string;
    applications_count: number;
    trial_confirmed_count: number;
    monthly_contracts_count: number;
    lessons_count: number;
    active_coaches_count: number;
    available_slots_count: number;
    has_dedicated_lp: boolean;
    monthly_search_volume: number;
    published_aio_cases_count: number;
    demand_to_coach_ratio: number | null;
    coach_capacity_headroom: number;
    priority_seo_score_raw: number;
  }>;
  landing_page_cv: {
    by_landing_page_and_utm: Array<{
      landing_page: string;
      utm_source: string;
      utm_medium: string;
      leads_count: number;
      trial_confirmed_count: number;
      monthly_contracts_count: number;
      trial_cvr_percent: number;
      contract_cvr_percent: number;
    }>;
    by_channel_summary: Array<{
      utm_source: string;
      utm_medium: string;
      leads_count: number;
      trial_confirmed_count: number;
      monthly_contracts_count: number;
    }>;
  };
  aio_assets: {
    published_count: number;
    draft_count: number;
    archived_count: number;
    published_in_period_count: number;
    recent_published_slugs: string[];
    published_by_area: Record<string, number>;
  };
  seo_growth_snapshot?: WeeklySeoGrowthSnapshot | null;
  funnel_analytics?: WeeklyFunnelAnalytics | null;
  business_expansion?: BusinessExpansionAnalytics | null;
  business_expansion_snapshot?: WeeklyBusinessExpansionSnapshot | null;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function inRange(dateStr: string | null | undefined, startMs: number, endMs: number): boolean {
  if (!dateStr) return false;
  const ms = new Date(dateStr).getTime();
  return !Number.isNaN(ms) && ms >= startMs && ms <= endMs;
}

function buildStudentIdentityKeys(row: {
  line_user_id?: string | null;
  email?: string | null;
  phone?: string | null;
}): string[] {
  const keys: string[] = [];
  if (row.line_user_id?.trim()) keys.push(`line:${row.line_user_id.trim()}`);
  if (row.email?.trim()) keys.push(`email:${row.email.trim().toLowerCase()}`);
  const cleanPhone = (row.phone || '').replace(/[^\d]/g, '');
  if (cleanPhone.length >= 9) keys.push(`phone:${cleanPhone}`);
  return keys;
}

/**
 * 週次3軸分析サマリーを計算する純粋集計関数
 */
export function buildWeeklyAnalyticsSummary(params: {
  days: number;
  now?: Date;
  lessons: SummaryLessonInput[];
  leads: SummaryLeadInput[];
  students: SummaryStudentInput[];
  membershipTypes: SummaryMembershipTypeInput[];
  coaches: SummaryCoachInput[];
  availabilities: SummaryAvailabilityInput[];
  aioCases: SummaryAioCaseInput[];
}): WeeklyAnalyticsSummaryResponse {
  const days = params.days;
  const now = params.now || new Date();
  const endMs = now.getTime();
  const startMs = endMs - days * 24 * 60 * 60 * 1000;

  const membershipNameMap = new Map<string, string>();
  for (const mt of params.membershipTypes) {
    membershipNameMap.set(mt.id, mt.name || '');
  }

  // 1. KPI集計
  const completedLessonsInPeriod = params.lessons.filter(
    (l) => !l.cancelled_at && l.status !== 'cancelled' && inRange(l.lesson_date, startMs, endMs)
  );
  const lessonsCompletedCount = completedLessonsInPeriod.length;
  const projectedMonthlyLessons = round1((lessonsCompletedCount / days) * 30);
  const monthlyPaceRate = round1((projectedMonthlyLessons / MONTHLY_TARGET_LESSONS) * 100);

  const leadsCreatedInPeriod = params.leads.filter((lead) =>
    inRange(lead.created_at, startMs, endMs)
  );
  const trialConfirmedInPeriod = params.leads.filter(
    (lead) =>
      TRIAL_CONFIRMED_STATUSES.has(lead.status) &&
      inRange(lead.assigned_at || lead.created_at, startMs, endMs)
  );

  // 期間内に月謝・パッケージ入会した生徒（単発プランを除く）
  const activeContractsInPeriod = params.students.filter((s) => {
    if (s.status !== 'active' || !inRange(s.membership_started_at, startMs, endMs)) {
      return false;
    }
    const planName = s.membership_type_id ? membershipNameMap.get(s.membership_type_id) || '' : '';
    return !planName.includes('単発');
  });

  const contractedStudentKeys = new Set<string>();
  for (const st of activeContractsInPeriod) {
    for (const k of buildStudentIdentityKeys({
      line_user_id: st.line_user_id,
      email: st.contact_email,
      phone: st.contact_phone,
    })) {
      contractedStudentKeys.add(k);
    }
  }

  const leadIsMonthlyContracted = (lead: SummaryLeadInput): boolean => {
    if (lead.status === '月謝契約完了') return true;
    const keys = buildStudentIdentityKeys(lead);
    return keys.some((k) => contractedStudentKeys.has(k));
  };

  // 重複を除いた期間内月謝契約件数
  const extraMonthlyLeads = params.leads.filter((lead) => {
    if (lead.status !== '月謝契約完了') return false;
    if (!inRange(lead.assigned_at || lead.created_at, startMs, endMs)) return false;
    const keys = buildStudentIdentityKeys(lead);
    return !keys.some((k) => contractedStudentKeys.has(k));
  });

  const monthlyContractsCount = activeContractsInPeriod.length + extraMonthlyLeads.length;
  const trialConfirmedCount = trialConfirmedInPeriod.length;
  const trialToMemberRate =
    trialConfirmedCount > 0 ? round1((monthlyContractsCount / trialConfirmedCount) * 100) : 0;

  // 2. エリア別需給・成約集計
  const activeCoaches = params.coaches.filter(
    (c) => c.role === 'coach' && c.status !== 'inactive'
  );
  const activeCoachIdSet = new Set(activeCoaches.map((c) => c.id));

  const areaCoachesMap = new Map<string, Set<string>>();
  const areaSlotsMap = new Map<string, number>();

  for (const coach of activeCoaches) {
    const covered = extractCoveredAreaSlugsFromText(coach.base_area);
    for (const slug of covered) {
      if (!areaCoachesMap.has(slug)) areaCoachesMap.set(slug, new Set());
      areaCoachesMap.get(slug)!.add(coach.id);
    }
  }

  for (const slot of params.availabilities) {
    if (!activeCoachIdSet.has(slot.coach_id)) continue;
    const covered = extractCoveredAreaSlugsFromText(slot.area);
    for (const slug of covered) {
      if (!areaCoachesMap.has(slug)) areaCoachesMap.set(slug, new Set());
      areaCoachesMap.get(slug)!.add(slot.coach_id);
      areaSlotsMap.set(slug, (areaSlotsMap.get(slug) || 0) + 1);
    }
  }

  const areaAppsMap = new Map<string, number>();
  const areaConfirmedMap = new Map<string, number>();
  const areaContractsMap = new Map<string, number>();
  const areaLessonsMap = new Map<string, number>();

  for (const lead of leadsCreatedInPeriod) {
    const slug = classifyAreaSlugFromText(
      lead.confirmed_location || lead.lesson_location || lead.area
    );
    areaAppsMap.set(slug, (areaAppsMap.get(slug) || 0) + 1);
  }
  for (const lead of trialConfirmedInPeriod) {
    const slug = classifyAreaSlugFromText(
      lead.confirmed_location || lead.lesson_location || lead.area
    );
    areaConfirmedMap.set(slug, (areaConfirmedMap.get(slug) || 0) + 1);
    if (leadIsMonthlyContracted(lead)) {
      areaContractsMap.set(slug, (areaContractsMap.get(slug) || 0) + 1);
    }
  }
  for (const lesson of completedLessonsInPeriod) {
    const slug = classifyAreaSlugFromText(lesson.location);
    areaLessonsMap.set(slug, (areaLessonsMap.get(slug) || 0) + 1);
  }

  // 4. AIO資産集計
  const publishedCases = params.aioCases.filter((c) => c.status === 'published');
  const draftCases = params.aioCases.filter((c) => c.status === 'draft');
  const archivedCases = params.aioCases.filter((c) => c.status === 'archived');
  const publishedInPeriod = publishedCases.filter((c) =>
    inRange(c.published_at || c.created_at, startMs, endMs)
  );

  const publishedByArea: Record<string, number> = {};
  for (const c of publishedCases) {
    const normalizedSlug = classifyAreaSlugFromText(c.area_slug);
    const key = normalizedSlug !== 'other' ? normalizedSlug : c.area_slug;
    publishedByArea[key] = (publishedByArea[key] || 0) + 1;
  }

  const areaDemandSupply = AREA_DEFINITIONS.map((def) => {
    const applicationsCount = areaAppsMap.get(def.area_slug) || 0;
    const confirmedCount = areaConfirmedMap.get(def.area_slug) || 0;
    const contractsCount = areaContractsMap.get(def.area_slug) || 0;
    const lessonsCount = areaLessonsMap.get(def.area_slug) || 0;
    const coachesCount = areaCoachesMap.get(def.area_slug)?.size || 0;
    const slotsCount = areaSlotsMap.get(def.area_slug) || 0;
    const publishedAioCount = publishedByArea[def.area_slug] || 0;

    const demandToCoachRatio =
      coachesCount > 0 ? round1(applicationsCount / coachesCount) : null;
    const coachCapacityHeadroom = Math.max(0, coachesCount * 4 - applicationsCount);
    const prioritySeoScoreRaw = round1(
      (def.monthly_search_volume / 100) *
        (coachesCount > 0 ? 1.5 : 0.3) *
        (def.has_dedicated_lp ? 1.0 : 1.2) +
        coachCapacityHeadroom * 0.5 -
        publishedAioCount * 0.2
    );

    return {
      area_slug: def.area_slug,
      area_label: def.area_label,
      applications_count: applicationsCount,
      trial_confirmed_count: confirmedCount,
      monthly_contracts_count: contractsCount,
      lessons_count: lessonsCount,
      active_coaches_count: coachesCount,
      available_slots_count: slotsCount,
      has_dedicated_lp: def.has_dedicated_lp,
      monthly_search_volume: def.monthly_search_volume,
      published_aio_cases_count: publishedAioCount,
      demand_to_coach_ratio: demandToCoachRatio,
      coach_capacity_headroom: coachCapacityHeadroom,
      priority_seo_score_raw: prioritySeoScoreRaw,
    };
  }).sort((a, b) => b.priority_seo_score_raw - a.priority_seo_score_raw);

  // 3. landing_page × utm_source × utm_medium 別 CV 集計
  const lpBucketMap = new Map<
    string,
    {
      landing_page: string;
      utm_source: string;
      utm_medium: string;
      leads_count: number;
      trial_confirmed_count: number;
      monthly_contracts_count: number;
    }
  >();

  const channelBucketMap = new Map<
    string,
    {
      utm_source: string;
      utm_medium: string;
      leads_count: number;
      trial_confirmed_count: number;
      monthly_contracts_count: number;
    }
  >();

  for (const lead of leadsCreatedInPeriod) {
    const lpPath = extractLandingPagePath(lead.landing_page) || '(direct_or_unknown)';
    const utmSource = lead.utm_source?.trim() || '(none)';
    const utmMedium = lead.utm_medium?.trim() || '(none)';
    const isConfirmed = TRIAL_CONFIRMED_STATUSES.has(lead.status);
    const isMonthly = leadIsMonthlyContracted(lead);

    const lpKey = `${lpPath}||${utmSource}||${utmMedium}`;
    const lpEntry = lpBucketMap.get(lpKey) || {
      landing_page: lpPath,
      utm_source: utmSource,
      utm_medium: utmMedium,
      leads_count: 0,
      trial_confirmed_count: 0,
      monthly_contracts_count: 0,
    };
    lpEntry.leads_count += 1;
    if (isConfirmed) lpEntry.trial_confirmed_count += 1;
    if (isMonthly) lpEntry.monthly_contracts_count += 1;
    lpBucketMap.set(lpKey, lpEntry);

    const chKey = `${utmSource}||${utmMedium}`;
    const chEntry = channelBucketMap.get(chKey) || {
      utm_source: utmSource,
      utm_medium: utmMedium,
      leads_count: 0,
      trial_confirmed_count: 0,
      monthly_contracts_count: 0,
    };
    chEntry.leads_count += 1;
    if (isConfirmed) chEntry.trial_confirmed_count += 1;
    if (isMonthly) chEntry.monthly_contracts_count += 1;
    channelBucketMap.set(chKey, chEntry);
  }

  const byLandingPageAndUtm = Array.from(lpBucketMap.values())
    .map((entry) => ({
      ...entry,
      trial_cvr_percent:
        entry.leads_count > 0
          ? round1((entry.trial_confirmed_count / entry.leads_count) * 100)
          : 0,
      contract_cvr_percent:
        entry.leads_count > 0
          ? round1((entry.monthly_contracts_count / entry.leads_count) * 100)
          : 0,
    }))
    .sort((a, b) => b.leads_count - a.leads_count || b.monthly_contracts_count - a.monthly_contracts_count);

  const byChannelSummary = Array.from(channelBucketMap.values()).sort(
    (a, b) => b.leads_count - a.leads_count
  );

  const recentPublishedSlugs = [...publishedCases]
    .sort((a, b) => {
      const aTime = new Date(a.published_at || a.created_at).getTime();
      const bTime = new Date(b.published_at || b.created_at).getTime();
      return bTime - aTime;
    })
    .slice(0, 10)
    .map((c) => c.slug);

  return {
    generated_at: now.toISOString(),
    period: {
      days,
      start_iso: new Date(startMs).toISOString(),
      end_iso: now.toISOString(),
    },
    kpi_summary: {
      lessons_completed_count: lessonsCompletedCount,
      monthly_target_lessons: MONTHLY_TARGET_LESSONS,
      projected_monthly_lessons: projectedMonthlyLessons,
      monthly_200_pace_rate_percent: monthlyPaceRate,
      trial_applications_count: leadsCreatedInPeriod.length,
      trial_confirmed_count: trialConfirmedCount,
      monthly_contracts_count: monthlyContractsCount,
      trial_to_member_conversion_rate_percent: trialToMemberRate,
    },
    area_demand_supply: areaDemandSupply,
    landing_page_cv: {
      by_landing_page_and_utm: byLandingPageAndUtm,
      by_channel_summary: byChannelSummary,
    },
    aio_assets: {
      published_count: publishedCases.length,
      draft_count: draftCases.length,
      archived_count: archivedCases.length,
      published_in_period_count: publishedInPeriod.length,
      recent_published_slugs: recentPublishedSlugs,
      published_by_area: publishedByArea,
    },
  };
}

/**
 * Supabase から実データを並列取得し、週次3軸分析サマリーを構築する（読み取り専用）
 */
export async function fetchWeeklyAnalyticsSummary(
  days = 7
): Promise<WeeklyAnalyticsSummaryResponse> {
  const supabase = createAdminClient();
  const now = new Date();
  const sinceIso = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

  const [
    lessonsRes,
    leadsRes,
    studentsRes,
    membershipRes,
    coachesRes,
    availabilitiesRes,
    aioCasesRes,
    seoGrowthHistory,
    funnelAnalytics,
    businessExpansion,
    businessExpansionHistory,
  ] = await Promise.all([
    supabase
      .from('lessons')
      .select('id, lesson_date, location, status, cancelled_at')
      .gte('lesson_date', sinceIso),
    supabase
      .from('leads')
      .select(
        'id, created_at, assigned_at, status, area, lesson_location, confirmed_location, email, phone, line_user_id, landing_page, utm_source, utm_medium'
      )
      .order('created_at', { ascending: false })
      .limit(2000),
    supabase
      .from('students')
      .select(
        'id, status, membership_started_at, membership_type_id, contact_email, contact_phone, line_user_id'
      )
      .eq('status', 'active')
      .gte('membership_started_at', sinceIso),
    supabase.from('membership_types').select('id, name'),
    supabase
      .from('profiles')
      .select('id, role, status, base_area')
      .eq('role', 'coach'),
    supabase.from('coach_availabilities').select('coach_id, area'),
    supabase
      .from('aio_case_studies')
      .select('slug, area_slug, status, published_at, created_at')
      .order('created_at', { ascending: false })
      .limit(1000),
    getLatestWeeklySeoGrowthHistory(),
    fetchWeeklyFunnelAnalytics({ days, now }).catch((err) => {
      console.warn('[WeeklyAnalyticsSummary] funnel_analytics warning:', err);
      return null;
    }),
    fetchBusinessExpansionAnalytics(Math.max(days, 30)).catch((err) => {
      console.warn('[WeeklyAnalyticsSummary] business_expansion warning:', err);
      return null;
    }),
    getLatestWeeklyBusinessExpansionHistory().catch((err) => {
      console.warn('[WeeklyAnalyticsSummary] business_expansion_history warning:', err);
      return null;
    }),
  ]);

  if (lessonsRes.error) throw new Error(`lessons query failed: ${lessonsRes.error.message}`);
  if (leadsRes.error) throw new Error(`leads query failed: ${leadsRes.error.message}`);
  if (studentsRes.error) throw new Error(`students query failed: ${studentsRes.error.message}`);
  if (membershipRes.error) {
    throw new Error(`membership_types query failed: ${membershipRes.error.message}`);
  }
  if (coachesRes.error) throw new Error(`profiles query failed: ${coachesRes.error.message}`);
  if (availabilitiesRes.error) {
    throw new Error(`coach_availabilities query failed: ${availabilitiesRes.error.message}`);
  }
  if (aioCasesRes.error) {
    throw new Error(`aio_case_studies query failed: ${aioCasesRes.error.message}`);
  }

  const summary = buildWeeklyAnalyticsSummary({
    days,
    now,
    lessons: (lessonsRes.data || []) as SummaryLessonInput[],
    leads: (leadsRes.data || []) as SummaryLeadInput[],
    students: (studentsRes.data || []) as SummaryStudentInput[],
    membershipTypes: (membershipRes.data || []) as SummaryMembershipTypeInput[],
    coaches: (coachesRes.data || []) as SummaryCoachInput[],
    availabilities: (availabilitiesRes.data || []) as SummaryAvailabilityInput[],
    aioCases: (aioCasesRes.data || []) as SummaryAioCaseInput[],
  });

  return {
    ...summary,
    seo_growth_snapshot: seoGrowthHistory?.snapshots?.[0] ?? null,
    funnel_analytics: funnelAnalytics,
    business_expansion: businessExpansion,
    business_expansion_snapshot: businessExpansionHistory?.snapshots?.[0] ?? null,
  };
}
