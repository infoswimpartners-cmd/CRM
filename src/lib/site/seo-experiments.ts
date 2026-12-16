import { createAdminClient } from '@/lib/supabase/admin';
import type { KgiProgressSnapshot } from '@/lib/kgi-config';

export const WEEKLY_SEO_EXPERIMENTS_CONFIG_KEY = 'weekly_seo_experiments_v1';

export type SeoExperimentCategory =
    | 'ctr_title'
    | 'ranking_boost'
    | 'internal_link'
    | 'pricing_cvr'
    | 'attribution';

export type SeoExperimentVerdict = 'measuring' | 'improved' | 'flat' | 'regressed';

export interface SeoExperimentBaseline {
    clicks: number;
    impressions: number;
    ctrPercent: number;
    averagePosition: number;
    grossMarginPercent?: number;
    averageUnitPriceYen?: number;
    weeklyTrialLeads?: number;
    attributedRatePercent?: number;
}

export interface SeoExperimentRecord {
    id: string;
    title: string;
    category: SeoExperimentCategory;
    implementedAt: string; // YYYY-MM-DD または ISO文字列
    targetPaths: string[];
    targetKeywords: string[];
    hypothesis: string;
    expectedImpact: string;
    baseline: SeoExperimentBaseline;
    status: 'active' | 'completed' | 'archived';
}

export interface SeoExperimentEvaluationMetrics {
    baselineClicks: number;
    currentClicks: number;
    clicksDiff: number;
    baselineImpressions: number;
    currentImpressions: number;
    baselineCtrPercent: number;
    currentCtrPercent: number;
    ctrDiffPercent: number;
    baselinePosition: number;
    currentPosition: number;
    positionDiff: number; // 負の値ほど順位改善
    baselineGrossMarginPercent?: number;
    currentGrossMarginPercent?: number;
    baselineAverageUnitPriceYen?: number;
    currentAverageUnitPriceYen?: number;
    baselineWeeklyTrialLeads?: number;
    currentWeeklyTrialLeads?: number;
    baselineAttributedRatePercent?: number;
    currentAttributedRatePercent?: number;
}

export interface SeoExperimentEvaluation {
    experimentId: string;
    title: string;
    category: SeoExperimentCategory;
    implementedAt: string;
    daysSinceImplemented: number;
    verdict: SeoExperimentVerdict;
    verdictLabel: string;
    summary: string;
    metrics: SeoExperimentEvaluationMetrics;
    nextAction: string;
}

export interface GscKeywordPageRow {
    keyword: string;
    pageUrl: string;
    clicks: number;
    impressions: number;
    ctr: string;
    position: number;
}

function round1(val: number): number {
    return Math.round(val * 10) / 10;
}

function toPathname(rawUrl: string): string {
    try {
        return new URL(rawUrl).pathname || '/';
    } catch {
        return rawUrl.startsWith('/') ? rawUrl.split('?')[0] : '/';
    }
}

function normalizePath(p: string): string {
    const trimmed = String(p || '').trim();
    if (!trimmed) return '/';
    if (trimmed.length > 1 && trimmed.endsWith('/')) {
        return trimmed.slice(0, -1);
    }
    return trimmed;
}

function verdictToLabel(verdict: SeoExperimentVerdict): string {
    switch (verdict) {
        case 'improved':
            return '効果あり';
        case 'flat':
            return '横ばい';
        case 'regressed':
            return '要見直し';
        case 'measuring':
        default:
            return '計測中（初週）';
    }
}

/**
 * 登録済み施策リストと最新GSC・KGI・帰属計測率から各施策の週次評価を算出する
 */
export function evaluateSeoExperiments(input: {
    now?: Date;
    experiments: SeoExperimentRecord[];
    keywordPages: GscKeywordPageRow[];
    kgiProgress?: KgiProgressSnapshot;
    weeklyTrialLeads: number;
    attributedLeadsRatePercent?: number;
}): SeoExperimentEvaluation[] {
    const now = input.now ?? new Date();
    const activeExperiments = (input.experiments || []).filter(
        (exp) => exp.status !== 'archived'
    );

    return activeExperiments.map((exp) => {
        const implMs = new Date(exp.implementedAt).getTime();
        const daysSinceImplemented = Number.isNaN(implMs)
            ? 0
            : Math.max(0, Math.floor((now.getTime() - implMs) / (24 * 60 * 60 * 1000)));

        const targetPathSet = new Set(
            (exp.targetPaths || []).map((p) => normalizePath(p))
        );
        const targetKwList = (exp.targetKeywords || [])
            .map((k) => k.trim().toLowerCase())
            .filter(Boolean);

        const matchedRows = (input.keywordPages || []).filter((row) => {
            const path = normalizePath(toPathname(row.pageUrl));
            const pathMatched = targetPathSet.has(path);
            const kw = String(row.keyword || '').trim().toLowerCase();
            const kwMatched =
                targetKwList.length > 0 && targetKwList.some((tk) => kw.includes(tk));
            return pathMatched || kwMatched;
        });

        let currentClicks = 0;
        let currentImpressions = 0;
        let weightedPositionSum = 0;

        for (const row of matchedRows) {
            currentClicks += Number(row.clicks || 0);
            const imp = Number(row.impressions || 0);
            currentImpressions += imp;
            weightedPositionSum += Number(row.position || 0) * Math.max(imp, 1);
        }

        const currentCtrPercent =
            currentImpressions > 0
                ? round1((currentClicks / currentImpressions) * 100)
                : 0;
        const currentPosition =
            currentImpressions > 0
                ? round1(weightedPositionSum / currentImpressions)
                : matchedRows.length > 0
                ? round1(
                      matchedRows.reduce((s, r) => s + Number(r.position || 0), 0) /
                          matchedRows.length
                  )
                : exp.baseline.averagePosition;

        const clicksDiff = currentClicks - exp.baseline.clicks;
        const ctrDiffPercent = round1(currentCtrPercent - exp.baseline.ctrPercent);
        const positionDiff = round1(currentPosition - exp.baseline.averagePosition);

        const currentGrossMarginPercent = input.kgiProgress?.trailing30dGrossMarginPercent;
        const currentAverageUnitPriceYen = input.kgiProgress?.trailing30dAverageUnitPriceYen;
        const currentWeeklyTrialLeads = input.weeklyTrialLeads;
        const currentAttributedRatePercent = input.attributedLeadsRatePercent;

        let verdict: SeoExperimentVerdict = 'measuring';
        let summary = '';
        let nextAction = '';

        if (exp.category === 'attribution') {
            const baseRate = exp.baseline.attributedRatePercent ?? 0;
            const currRate = currentAttributedRatePercent ?? baseRate;
            if (currRate >= 50 && currRate > baseRate) {
                verdict = 'improved';
                summary = `体験リードの流入元・LP帰属率が ${baseRate}% → ${currRate}% へ改善しました。`;
                nextAction =
                    '取得できたUTM・LP別の成約率をもとに、獲得単価の良いページへ集中配分してください。';
            } else if (daysSinceImplemented < 7) {
                verdict = 'measuring';
                summary = `実施${daysSinceImplemented}日目（ベースライン帰属率 ${baseRate}% → 現在 ${currRate}%）。次回体験申込の計測データ蓄積待ちです。`;
                nextAction = '次回の体験申込時に utm_source と landing_page が自動記録されるか確認します。';
            } else if (currRate < 20) {
                verdict = 'regressed';
                summary = `実施後${daysSinceImplemented}日経過しましたが帰属率が ${currRate}% に留まっています。`;
                nextAction =
                    'LINEアプリ内遷移やリファラー欠落時の計測フォールバック（LIFF / Cookieドメイン設定）を再点検してください。';
            } else {
                verdict = 'flat';
                summary = `帰属率は ${baseRate}% → ${currRate}% です。`;
                nextAction = 'LP別のボタンUTM付与を追加して計測カバレッジをさらに高めてください。';
            }
        } else if (exp.category === 'pricing_cvr') {
            const baseMargin = exp.baseline.grossMarginPercent ?? 0;
            const currMargin = currentGrossMarginPercent ?? baseMargin;
            const basePrice = exp.baseline.averageUnitPriceYen ?? 0;
            const currPrice = currentAverageUnitPriceYen ?? basePrice;
            const baseLeads = exp.baseline.weeklyTrialLeads ?? 0;

            const marginImproved = currMargin - baseMargin >= 2.0;
            const priceImproved = currPrice - basePrice >= 500;
            const leadsImproved = currentWeeklyTrialLeads - baseLeads >= 2;
            const marginRegressed = currMargin - baseMargin <= -2.0;

            if (daysSinceImplemented < 7) {
                verdict = 'measuring';
                summary = `実施${daysSinceImplemented}日目（粗利率 ${baseMargin}% → ${currMargin}% / 単価 ¥${basePrice.toLocaleString()} → ¥${currPrice.toLocaleString()} / 週間体験 ${currentWeeklyTrialLeads}件）。`;
                nextAction = '7日・14日時点で90分プラン・25m完泳パッケージ比率と体験申込数の変化を評価します。';
            } else if (marginImproved || priceImproved || leadsImproved) {
                verdict = 'improved';
                summary = `収益・CV指標が改善しました（粗利率 ${baseMargin}% → ${currMargin}% / 単価 ¥${basePrice.toLocaleString()} → ¥${currPrice.toLocaleString()} / 週間体験 ${baseLeads} → ${currentWeeklyTrialLeads}件）。`;
                nextAction = '反応が良いプラン訴求を主要地域LPの料金セクションにも横展開してください。';
            } else if (marginRegressed) {
                verdict = 'regressed';
                summary = `実施後${daysSinceImplemented}日で粗利率が ${baseMargin}% → ${currMargin}% へ低下しています。`;
                nextAction = '料金ページのCTA文言と体験時フォロー案内（90分・パッケージ提案）を見直してください。';
            } else {
                verdict = 'flat';
                summary = `実施後${daysSinceImplemented}日で大きな変動はまだ出ていません（粗利率 ${currMargin}% / 単価 ¥${currPrice.toLocaleString()}）。`;
                nextAction =
                    daysSinceImplemented >= 14
                        ? 'プラン比較表の見せ方とファーストビューCTA導線の再改善を実施してください。'
                        : '2週目の成約データ反映まで継続観測します。';
            }
        } else {
            // ctr_title / ranking_boost / internal_link
            const clickBoostThreshold = Math.max(3, Math.ceil(exp.baseline.clicks * 0.2));
            const improved =
                clicksDiff >= clickBoostThreshold ||
                ctrDiffPercent >= 1.5 ||
                positionDiff <= -1.5;
            const regressed = clicksDiff <= -3 && positionDiff >= 1.5;

            if (daysSinceImplemented < 7) {
                verdict = 'measuring';
                summary = `実施${daysSinceImplemented}日目（クリック ${exp.baseline.clicks} → ${currentClicks} / CTR ${exp.baseline.ctrPercent}% → ${currentCtrPercent}% / 順位 ${exp.baseline.averagePosition}位 → ${currentPosition}位）。Google再クロール反映待ちです。`;
                nextAction = 'Search Console のクロール・CTR反映が進む7〜14日後に成果を確定判定します。';
            } else if (improved) {
                verdict = 'improved';
                summary = `検索指標が改善しました（クリック ${exp.baseline.clicks} → ${currentClicks} / CTR ${exp.baseline.ctrPercent}% → ${currentCtrPercent}% / 平均順位 ${exp.baseline.averagePosition}位 → ${currentPosition}位）。`;
                nextAction = '好調な訴求パターンを他記事・他エリアLPにも適用してクリックをさらに伸ばしてください。';
            } else if (regressed) {
                verdict = 'regressed';
                summary = `実施後${daysSinceImplemented}日で検索指標が低下しています（クリック ${exp.baseline.clicks} → ${currentClicks} / 順位 ${exp.baseline.averagePosition}位 → ${currentPosition}位）。`;
                nextAction = '変更したタイトル・見出しの検索クエリ一致度を再点検し、改善案を作成してください。';
            } else {
                verdict = 'flat';
                summary = `実施後${daysSinceImplemented}日で指標は横ばいです（クリック ${exp.baseline.clicks} → ${currentClicks} / CTR ${exp.baseline.ctrPercent}% → ${currentCtrPercent}%）。`;
                nextAction =
                    daysSinceImplemented >= 14
                        ? 'タイトル先頭の検索語句一致と冒頭リード文・FAQの追加補強を再実施してください。'
                        : '14日経過時点の再クロール結果を待って再評価します。';
            }
        }

        return {
            experimentId: exp.id,
            title: exp.title,
            category: exp.category,
            implementedAt: exp.implementedAt,
            daysSinceImplemented,
            verdict,
            verdictLabel: verdictToLabel(verdict),
            summary,
            metrics: {
                baselineClicks: exp.baseline.clicks,
                currentClicks,
                clicksDiff,
                baselineImpressions: exp.baseline.impressions,
                currentImpressions,
                baselineCtrPercent: exp.baseline.ctrPercent,
                currentCtrPercent,
                ctrDiffPercent,
                baselinePosition: exp.baseline.averagePosition,
                currentPosition,
                positionDiff,
                ...(typeof exp.baseline.grossMarginPercent === 'number'
                    ? {
                          baselineGrossMarginPercent: exp.baseline.grossMarginPercent,
                          currentGrossMarginPercent,
                      }
                    : {}),
                ...(typeof exp.baseline.averageUnitPriceYen === 'number'
                    ? {
                          baselineAverageUnitPriceYen: exp.baseline.averageUnitPriceYen,
                          currentAverageUnitPriceYen,
                      }
                    : {}),
                ...(typeof exp.baseline.weeklyTrialLeads === 'number'
                    ? {
                          baselineWeeklyTrialLeads: exp.baseline.weeklyTrialLeads,
                          currentWeeklyTrialLeads,
                      }
                    : {}),
                ...(typeof exp.baseline.attributedRatePercent === 'number'
                    ? {
                          baselineAttributedRatePercent: exp.baseline.attributedRatePercent,
                          currentAttributedRatePercent,
                      }
                    : {}),
            },
            nextAction,
        };
    });
}

/**
 * Supabase app_configs から登録済みの実施施策一覧を取得する
 */
export async function getRegisteredSeoExperiments(
    supabaseClient?: ReturnType<typeof createAdminClient> | null
): Promise<SeoExperimentRecord[]> {
    try {
        const supabase = supabaseClient ?? createAdminClient();
        if (!supabase) return [];

        const { data, error } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', WEEKLY_SEO_EXPERIMENTS_CONFIG_KEY)
            .maybeSingle();

        if (error || !data?.value) return [];
        const parsed =
            typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
        if (Array.isArray(parsed)) {
            return parsed as SeoExperimentRecord[];
        }
        if (parsed && Array.isArray(parsed.experiments)) {
            return parsed.experiments as SeoExperimentRecord[];
        }
        return [];
    } catch (err) {
        console.warn('[SeoExperiments] Failed to fetch registered experiments:', err);
        return [];
    }
}
