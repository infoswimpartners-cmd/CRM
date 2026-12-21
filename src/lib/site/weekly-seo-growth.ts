import { createAdminClient } from '@/lib/supabase/admin';
import {
    fetchSearchConsoleAnalytics,
    type SearchConsoleSummary,
} from '@/lib/google-search-console';
import {
    fetchGA4Analytics,
    type GA4TrafficSummary,
} from '@/lib/google-analytics';
import { containsConcretePoolName } from '@/lib/area-seo-audit';
import {
    buildKgiProgressSnapshot,
    type KgiProgressSnapshot,
} from '@/lib/kgi-config';
import {
    evaluateSeoExperiments,
    getRegisteredSeoExperiments,
    type SeoExperimentEvaluation,
} from '@/lib/site/seo-experiments';
import { isTestLead, type FunnelLeadInput } from '@/lib/site/weekly-funnel-analytics';

export const WEEKLY_SEO_GROWTH_CONFIG_KEY = 'weekly_seo_growth_history_v1';
const MAX_HISTORY_WEEKS = 52;

export interface SeoQueryOpportunity {
    keyword: string;
    pagePath: string;
    clicks: number;
    impressions: number;
    ctrPercent: number;
    position: number;
}

export interface SeoTopPageSummary {
    pagePath: string;
    clicks: number;
    impressions: number;
    ctrPercent: number;
    avgPosition: number;
}

export interface SeoRecommendedAction {
    priority: 'P0' | 'P1' | 'P2';
    category: 'integration' | 'ranking_boost' | 'ctr_title' | 'ai_search' | 'conversion';
    title: string;
    detail: string;
    targetPath?: string;
}

export interface WeeklySeoGrowthKpis {
    clicks: number;
    impressions: number;
    ctrPercent: number;
    averagePosition: number;
    totalSessions: number;
    organicSearchSessions: number;
    aiSearchSessions: number;
    weeklyTrialLeads: number;
}

export interface WeeklySeoGrowthDeltas {
    previousWeekKey: string;
    clicksDiff: number;
    impressionsDiff: number;
    averagePositionDiff: number; // 負の値ほど順位上昇（改善）
    organicSessionsDiff: number;
    weeklyTrialLeadsDiff: number;
}

export interface WeeklySeoGrowthSnapshot {
    weekKey: string; // YYYY-MM-DD (JST月曜起算)
    capturedAt: string;
    gscConnected: boolean;
    ga4Connected: boolean;
    gscError?: string;
    ga4Error?: string;
    kpis: WeeklySeoGrowthKpis;
    kgiProgress?: KgiProgressSnapshot;
    experimentEvaluations?: SeoExperimentEvaluation[];
    deltas: WeeklySeoGrowthDeltas | null;
    quickWinOpportunities: SeoQueryOpportunity[];
    lowCtrTitleCandidates: SeoQueryOpportunity[];
    topPerformingPages: SeoTopPageSummary[];
    aiSources: Array<{ source: string; sessions: number }>;
    recommendedActions: SeoRecommendedAction[];
}

export interface WeeklySeoGrowthHistoryPayload {
    version: '1.0.0';
    updatedAt: string;
    snapshots: WeeklySeoGrowthSnapshot[];
}

export interface WeeklySeoGrowthPipelineResult {
    success: boolean;
    snapshot: WeeklySeoGrowthSnapshot;
    historyLength: number;
}

/**
 * JST基準で指定日時が属する週の月曜日（YYYY-MM-DD）を返す
 */
export function resolveJstWeekKey(now: Date = new Date()): string {
    const jstMs = now.getTime() + 9 * 60 * 60 * 1000;
    const jst = new Date(jstMs);
    const dayOfWeek = jst.getUTCDay(); // 0=Sun..6=Sat
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(jstMs + diffToMonday * 24 * 60 * 60 * 1000);
    return monday.toISOString().slice(0, 10);
}

function toPagePath(rawPageUrl: string): string {
    try {
        const u = new URL(rawPageUrl);
        return u.pathname || '/';
    } catch {
        return rawPageUrl.startsWith('/') ? rawPageUrl : '/';
    }
}

function parsePercent(rawCtr: string): number {
    const n = parseFloat(String(rawCtr || '').replace('%', '').trim());
    return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
}

/**
 * GSC・GA4・週間リード数・前回スナップショットから週次SEO成長スナップショットを決定論的に生成する
 */
export function buildWeeklySeoGrowthSnapshot(input: {
    now?: Date;
    gscData: SearchConsoleSummary | null;
    ga4Data: GA4TrafficSummary | null;
    weeklyTrialLeads: number;
    previousSnapshot?: WeeklySeoGrowthSnapshot | null;
    kgiProgress?: KgiProgressSnapshot;
    experimentEvaluations?: SeoExperimentEvaluation[];
    gscError?: string;
    ga4Error?: string;
}): WeeklySeoGrowthSnapshot {
    const now = input.now ?? new Date();
    const weekKey = resolveJstWeekKey(now);
    const capturedAt = now.toISOString();

    const gscConnected = Boolean(input.gscData);
    const ga4Connected = Boolean(input.ga4Data);

    const kpis: WeeklySeoGrowthKpis = {
        clicks: input.gscData?.clicks ?? 0,
        impressions: input.gscData?.impressions ?? 0,
        ctrPercent: input.gscData ? parsePercent(input.gscData.ctr) : 0,
        averagePosition: input.gscData
            ? Math.round((parseFloat(input.gscData.averagePosition) || 0) * 10) / 10
            : 0,
        totalSessions: input.ga4Data?.totalSessions ?? 0,
        organicSearchSessions: input.ga4Data?.organicSearchSessions ?? 0,
        aiSearchSessions: input.ga4Data?.aiSearchSessions ?? 0,
        weeklyTrialLeads: input.weeklyTrialLeads,
    };

    const prev = input.previousSnapshot;
    const deltas: WeeklySeoGrowthDeltas | null = prev
        ? {
              previousWeekKey: prev.weekKey,
              clicksDiff: kpis.clicks - prev.kpis.clicks,
              impressionsDiff: kpis.impressions - prev.kpis.impressions,
              averagePositionDiff:
                  Math.round((kpis.averagePosition - prev.kpis.averagePosition) * 10) / 10,
              organicSessionsDiff:
                  kpis.organicSearchSessions - prev.kpis.organicSearchSessions,
              weeklyTrialLeadsDiff: kpis.weeklyTrialLeads - prev.kpis.weeklyTrialLeads,
          }
        : null;

    // 具体的な公営プール施設名を含むクエリは除外し、コンプライアンスを維持
    const cleanRows = (input.gscData?.keywordPages ?? []).filter(
        (row) =>
            containsConcretePoolName(row.keyword).length === 0 &&
            row.keyword.trim().length > 0
    );

    // 1. 伸びしろクエリ（順位 4.0〜15.5 かつ 表示回数 >= 15）
    const quickWinOpportunities: SeoQueryOpportunity[] = cleanRows
        .filter((r) => r.position >= 4.0 && r.position <= 15.5 && r.impressions >= 15)
        .map((r) => ({
            keyword: r.keyword,
            pagePath: toPagePath(r.pageUrl),
            clicks: r.clicks,
            impressions: r.impressions,
            ctrPercent: parsePercent(r.ctr),
            position: r.position,
        }))
        .sort((a, b) => b.impressions - a.impressions || a.position - b.position)
        .slice(0, 8);

    // 2. 低CTRタイトル改善候補（表示回数 >= 30 かつ 順位 <= 12 かつ CTR < 3.5%）
    const lowCtrTitleCandidates: SeoQueryOpportunity[] = cleanRows
        .filter((r) => {
            const ctr = parsePercent(r.ctr);
            return r.impressions >= 30 && r.position <= 12 && ctr < 3.5;
        })
        .map((r) => ({
            keyword: r.keyword,
            pagePath: toPagePath(r.pageUrl),
            clicks: r.clicks,
            impressions: r.impressions,
            ctrPercent: parsePercent(r.ctr),
            position: r.position,
        }))
        .sort((a, b) => b.impressions - a.impressions)
        .slice(0, 6);

    // 3. 上位獲得ページ（クリック降順）
    const pageMap = new Map<
        string,
        { clicks: number; impressions: number; weightedPos: number }
    >();
    for (const r of cleanRows) {
        const pagePath = toPagePath(r.pageUrl);
        const curr = pageMap.get(pagePath) || { clicks: 0, impressions: 0, weightedPos: 0 };
        curr.clicks += r.clicks;
        curr.impressions += r.impressions;
        curr.weightedPos += r.position * Math.max(r.impressions, 1);
        pageMap.set(pagePath, curr);
    }
    const topPerformingPages: SeoTopPageSummary[] = Array.from(pageMap.entries())
        .map(([pagePath, agg]) => ({
            pagePath,
            clicks: agg.clicks,
            impressions: agg.impressions,
            ctrPercent:
                agg.impressions > 0
                    ? Math.round((agg.clicks / agg.impressions) * 1000) / 10
                    : 0,
            avgPosition:
                agg.impressions > 0
                    ? Math.round((agg.weightedPos / agg.impressions) * 10) / 10
                    : 0,
        }))
        .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
        .slice(0, 5);

    const aiSources = input.ga4Data?.aiSources ?? [];

    // 4. 具体的な週次推奨アクションの自動生成（最大5件）
    const recommendedActions: SeoRecommendedAction[] = [];

    if (!gscConnected) {
        recommendedActions.push({
            priority: 'P0',
            category: 'integration',
            title: 'Search Console API 接続を確認してください',
            detail:
                input.gscError ||
                'SEARCH_CONSOLE_SITE_URL または GOOGLE_SERVICE_ACCOUNT_KEY の設定・権限を確認してください。',
        });
    }
    if (!ga4Connected) {
        recommendedActions.push({
            priority: 'P0',
            category: 'integration',
            title: 'GA4 Data API 接続を確認してください',
            detail:
                input.ga4Error ||
                'GA4_PROPERTY_ID または GOOGLE_SERVICE_ACCOUNT_KEY の設定・権限を確認してください。',
        });
    }

    if (input.kgiProgress && input.kgiProgress.weeklyTrialLeadsGap > 0) {
        recommendedActions.push({
            priority: 'P0',
            category: 'conversion',
            title: `2027年7月・月商220万円へ体験申込が週${input.kgiProgress.weeklyTrialLeadsGap}件不足（実績 ${kpis.weeklyTrialLeads}件 / 目標 ${input.kgiProgress.weeklyTargetTrialLeads}件）`,
            detail: `直近30日売上 ¥${input.kgiProgress.trailing30dRevenueYen.toLocaleString()}（220万円比 ${input.kgiProgress.monthlyRevenuePacePercent}%）。成約直結の地域LP・大人向けLPの導線と上位化チャンス記事の強化を最優先してください。`,
        });
    }

    if (
        input.kgiProgress &&
        input.kgiProgress.trailing30dRevenueYen > 0 &&
        input.kgiProgress.grossMarginGapPercent > 0
    ) {
        recommendedActions.push({
            priority: 'P1',
            category: 'conversion',
            title: `年所得1,000万円超へ粗利率を改善（直近 ${input.kgiProgress.trailing30dGrossMarginPercent}% / 目安 ${input.kgiProgress.requiredGrossMarginPercent}%）`,
            detail: `平均単価 ¥${input.kgiProgress.trailing30dAverageUnitPriceYen.toLocaleString()}（月200回で220万円には ¥${input.kgiProgress.targetUnitPriceFor200LessonsYen.toLocaleString()}が必要）。90分・ペア・25m完泳パッケージ訴求と自然検索比率の拡大を優先してください。`,
        });
    }

    if (quickWinOpportunities.length > 0) {
        const topQuick = quickWinOpportunities[0];
        recommendedActions.push({
            priority: 'P0',
            category: 'ranking_boost',
            title: `順位 ${topQuick.position}位の「${topQuick.keyword}」を3位以内へ引き上げ`,
            detail: `表示 ${topQuick.impressions}回に対して現在 ${topQuick.position}位（${topQuick.pagePath}）。見出し・FAQの補強と関連LPからの内部リンク追加が効果的です。`,
            targetPath: topQuick.pagePath,
        });
    }

    if (lowCtrTitleCandidates.length > 0) {
        const topCtr = lowCtrTitleCandidates[0];
        recommendedActions.push({
            priority: 'P1',
            category: 'ctr_title',
            title: `低CTR（${topCtr.ctrPercent}%）のタイトル・説明文を改善`,
            detail: `「${topCtr.keyword}」（${topCtr.position}位・表示 ${topCtr.impressions}回）は表示されているもののクリック率が低めです。記事タイトルとメタ説明文にベネフィットを追記してください。`,
            targetPath: topCtr.pagePath,
        });
    }

    if (deltas && deltas.clicksDiff < 0) {
        recommendedActions.push({
            priority: 'P1',
            category: 'conversion',
            title: `検索クリック数が前週比 ${deltas.clicksDiff}件と減少傾向です`,
            detail:
                '上位ページの順位変動と直近のタイトル変更・リダイレクト状況を確認し、落ちているクエリの見直しを行ってください。',
        });
    }

    if (kpis.aiSearchSessions > 0) {
        recommendedActions.push({
            priority: 'P2',
            category: 'ai_search',
            title: `AI検索流入（${kpis.aiSearchSessions}セッション）の受け皿を強化`,
            detail: `直近30日で ${aiSources.map((s) => s.source).slice(0, 3).join(' / ') || 'AI検索'} からの流入が発生しています。FAQ・構造化データの充実で引用率を高めましょう。`,
        });
    }

    const staleExperiment = (input.experimentEvaluations || []).find(
        (ev) =>
            ev.daysSinceImplemented >= 14 &&
            (ev.verdict === 'regressed' || ev.verdict === 'flat')
    );
    if (staleExperiment) {
        recommendedActions.push({
            priority: 'P1',
            category: 'conversion',
            title: `実施後${staleExperiment.daysSinceImplemented}日経過の「${staleExperiment.title}」を再改善（判定: ${staleExperiment.verdictLabel}）`,
            detail: staleExperiment.nextAction,
        });
    }

    if (recommendedActions.length === 0) {
        recommendedActions.push({
            priority: 'P2',
            category: 'conversion',
            title: '検索順位・アクセス指標は順調に推移しています',
            detail:
                '上位獲得ページからの体験予約導線（LINE・Webフォーム）のクリック率を継続確認し、新規体験談やFAQの追加を検討してください。',
        });
    }

    return {
        weekKey,
        capturedAt,
        gscConnected,
        ga4Connected,
        ...(input.gscError ? { gscError: input.gscError } : {}),
        ...(input.ga4Error ? { ga4Error: input.ga4Error } : {}),
        kpis,
        ...(input.kgiProgress ? { kgiProgress: input.kgiProgress } : {}),
        ...(input.experimentEvaluations && input.experimentEvaluations.length > 0
            ? { experimentEvaluations: input.experimentEvaluations }
            : {}),
        deltas,
        quickWinOpportunities,
        lowCtrTitleCandidates,
        topPerformingPages,
        aiSources,
        recommendedActions: recommendedActions.slice(0, 6),
    };
}

/**
 * app_configs から最新の週次SEO成長履歴を取得する
 */
export async function getLatestWeeklySeoGrowthHistory(): Promise<WeeklySeoGrowthHistoryPayload | null> {
    try {
        const supabase = createAdminClient();
        if (!supabase) return null;
        const { data, error } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', WEEKLY_SEO_GROWTH_CONFIG_KEY)
            .maybeSingle();

        if (error || !data?.value) return null;
        const parsed =
            typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
        if (parsed && Array.isArray(parsed.snapshots)) {
            return parsed as WeeklySeoGrowthHistoryPayload;
        }
        return null;
    } catch (err) {
        console.warn('[WeeklySeoGrowth] Failed to read history:', err);
        return null;
    }
}

/**
 * 週次SEO・KGI分析を実行してスナップショットを蓄積する
 */
export async function runWeeklySeoGrowthPipeline(): Promise<WeeklySeoGrowthPipelineResult> {
    const now = new Date();
    const supabase = createAdminClient();
    const sevenDaysAgoIso = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const thirtyDaysAgoIso = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const nowIso = now.toISOString();

    let gscError: string | undefined;
    let ga4Error: string | undefined;

    const [
        gscData,
        ga4Data,
        existingHistory,
        leadsCountResult,
        recentLessonsResult,
        targets2027Result,
        registeredExperiments,
        recentLeadsAttrResult,
    ] = await Promise.all([
        fetchSearchConsoleAnalytics().catch((err) => {
            gscError = err instanceof Error ? err.message : String(err);
            console.error('[WeeklySeoGrowth] GSC error:', gscError);
            return null;
        }),
        fetchGA4Analytics().catch((err) => {
            ga4Error = err instanceof Error ? err.message : String(err);
            console.error('[WeeklySeoGrowth] GA4 error:', ga4Error);
            return null;
        }),
        getLatestWeeklySeoGrowthHistory(),
        supabase
            ? supabase
                  .from('leads')
                  .select('id, created_at, name, email, line_user_id, status')
                  .gte('created_at', sevenDaysAgoIso)
            : Promise.resolve({ data: [], error: null }),
        supabase
            ? supabase
                  .from('lessons')
                  .select('price, final_reward_amount, status, cancelled_at, profiles(role), students(student_number, full_name)')
                  .gte('lesson_date', thirtyDaysAgoIso)
                  .lte('lesson_date', nowIso)
            : Promise.resolve({ data: [], error: null }),
        supabase
            ? supabase
                  .from('app_configs')
                  .select('value')
                  .eq('key', 'analytics_targets_2027')
                  .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
        getRegisteredSeoExperiments(supabase),
        supabase
            ? supabase
                  .from('leads')
                  .select('id, created_at, name, email, line_user_id, status, utm_source, landing_page')
                  .gte('created_at', thirtyDaysAgoIso)
            : Promise.resolve({ data: [], error: null }),
    ]);

    if (!gscData && !gscError) {
        gscError = 'Search Console データが取得できませんでした（認証または設定不足）';
    }
    if (!ga4Data && !ga4Error) {
        ga4Error = 'GA4 データが取得できませんでした（認証または設定不足）';
    }

    const rawWeeklyLeads = (leadsCountResult?.data ?? []) as FunnelLeadInput[];
    const weeklyTrialLeads = rawWeeklyLeads.filter((row) => !isTestLead(row)).length;

    // 直近30日売上・粗利・レッスン回数を集計（テスト顧客0035・テスト表記を除外）
    let trailing30dRevenueYen = 0;
    let trailing30dGrossProfitYen = 0;
    let trailing30dLessonCount = 0;
    const rawLessons = (recentLessonsResult?.data ?? []) as Array<{
        price?: number | null;
        final_reward_amount?: number | null;
        status?: string | null;
        cancelled_at?: string | null;
        profiles?: { role?: string | null } | Array<{ role?: string | null }> | null;
        students?:
            | { student_number?: string | null; full_name?: string | null }
            | Array<{ student_number?: string | null; full_name?: string | null }>
            | null;
    }>;

    for (const lesson of rawLessons) {
        if (lesson.cancelled_at || lesson.status === 'cancelled') continue;
        const student = Array.isArray(lesson.students) ? lesson.students[0] : lesson.students;
        const studentNumber = (student?.student_number || '').trim();
        const studentName = (student?.full_name || '').trim();
        if (studentNumber === '0035' || (studentName && studentName.includes('テスト'))) {
            continue;
        }
        const price = Math.max(0, Number(lesson.price || 0));
        const profile = Array.isArray(lesson.profiles) ? lesson.profiles[0] : lesson.profiles;
        const role = profile?.role;
        const isStaff = role === 'admin' || role === 'owner';
        const reward = isStaff
            ? 0
            : Number(lesson.final_reward_amount ?? Math.round(price * 0.55));
        trailing30dRevenueYen += price;
        trailing30dGrossProfitYen += Math.max(0, price - reward);
        trailing30dLessonCount += 1;
    }

    let monthlyTargets2027: Record<number, number> | null = null;
    const rawTargets2027 = targets2027Result?.data?.value;
    if (typeof rawTargets2027 === 'string' && rawTargets2027.trim()) {
        try {
            monthlyTargets2027 = JSON.parse(rawTargets2027) as Record<number, number>;
        } catch {
            monthlyTargets2027 = null;
        }
    }

    const kgiProgress = buildKgiProgressSnapshot({
        now,
        trailing30dRevenueYen,
        trailing30dGrossProfitYen,
        trailing30dLessonCount,
        weeklyTrialLeads,
        monthlyTargets2027,
    });

    // 直近30日の体験リードにおける UTM/LP 帰属計測率を算出（テストリード除外）
    const recentLeadRows = ((recentLeadsAttrResult?.data ?? []) as Array<
        FunnelLeadInput & {
            utm_source?: string | null;
            landing_page?: string | null;
        }
    >).filter((row) => !isTestLead(row));
    let attributedLeadsRatePercent = 0;
    if (recentLeadRows.length > 0) {
        const attributedCount = recentLeadRows.filter((row) => {
            const hasUtm = Boolean(row.utm_source && row.utm_source.trim());
            const lp = (row.landing_page || '').trim();
            const hasMeaningfulLp = Boolean(lp && lp !== '/trial' && lp !== '(direct)');
            return hasUtm || hasMeaningfulLp;
        }).length;
        attributedLeadsRatePercent =
            Math.round((attributedCount / recentLeadRows.length) * 1000) / 10;
    }

    const experimentEvaluations = evaluateSeoExperiments({
        now,
        experiments: registeredExperiments,
        keywordPages: gscData?.keywordPages ?? [],
        kgiProgress,
        weeklyTrialLeads,
        attributedLeadsRatePercent,
    });

    const currentWeekKey = resolveJstWeekKey(now);
    const existingSnapshots = existingHistory?.snapshots ?? [];
    const previousSnapshot =
        existingSnapshots.find((s) => s.weekKey !== currentWeekKey) ?? null;

    const snapshot = buildWeeklySeoGrowthSnapshot({
        now,
        gscData,
        ga4Data,
        weeklyTrialLeads,
        previousSnapshot,
        kgiProgress,
        experimentEvaluations,
        gscError,
        ga4Error,
    });

    const filteredOtherWeeks = existingSnapshots.filter(
        (s) => s.weekKey !== snapshot.weekKey
    );
    const updatedSnapshots = [snapshot, ...filteredOtherWeeks].slice(0, MAX_HISTORY_WEEKS);

    const payload: WeeklySeoGrowthHistoryPayload = {
        version: '1.0.0',
        updatedAt: snapshot.capturedAt,
        snapshots: updatedSnapshots,
    };

    if (supabase) {
        const { error } = await supabase.from('app_configs').upsert(
            {
                key: WEEKLY_SEO_GROWTH_CONFIG_KEY,
                value: JSON.stringify(payload),
                description: '週次SEO成長スナップショット履歴（GSC/GA4/体験リード・KGI進捗・改善アクション）',
                updated_at: snapshot.capturedAt,
            },
            { onConflict: 'key' }
        );
        if (error) {
            console.warn('[WeeklySeoGrowth] app_configs upsert warning:', error.message);
        }
    }

    return {
        success: true,
        snapshot,
        historyLength: updatedSnapshots.length,
    };
}
