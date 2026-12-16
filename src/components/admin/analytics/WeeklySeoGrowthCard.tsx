import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { WeeklySeoGrowthSnapshot } from '@/lib/site/weekly-seo-growth';
import {
    AlertTriangle,
    ArrowUpRight,
    CheckCircle2,
    Search,
    Sparkles,
    Target,
    TrendingUp,
} from 'lucide-react';

interface WeeklySeoGrowthCardProps {
    snapshot: WeeklySeoGrowthSnapshot | null;
    historyCount: number;
}

function formatDiff(diff: number, suffix = '', invertGood = false): string {
    if (diff === 0) return `±0${suffix}`;
    const sign = diff > 0 ? '+' : '';
    const arrow = invertGood ? (diff < 0 ? ' (改善)' : '') : '';
    return `${sign}${diff}${suffix}${arrow}`;
}

/**
 * 管理画面（/admin/analytics）用：週次SEO成長スナップショット＆改善アクションカード
 */
export function WeeklySeoGrowthCard({
    snapshot,
    historyCount,
}: WeeklySeoGrowthCardProps) {
    return (
        <Card className="bg-white border-slate-200 shadow-sm">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div className="space-y-1">
                    <CardTitle className="flex items-center gap-2 text-base sm:text-lg text-slate-900">
                        <Search className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                        <span>週次SEO成長分析・改善アクション</span>
                    </CardTitle>
                    <p className="text-xs text-slate-500">
                        {snapshot
                            ? `対象週: ${snapshot.weekKey}〜（記録履歴: ${historyCount}週分 / 最終取得: ${new Date(snapshot.capturedAt).toLocaleString('ja-JP')}）`
                            : '毎週のSearch Console・GA4・体験申込データの蓄積を開始すると、ここに先週比と改善提案が表示されます。'}
                    </p>
                </div>

                {snapshot && (
                    <div className="flex flex-wrap items-center gap-2">
                        <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${
                                snapshot.gscConnected
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                        >
                            {snapshot.gscConnected ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>GSC: {snapshot.gscConnected ? '接続中' : '未接続'}</span>
                        </span>
                        <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${
                                snapshot.ga4Connected
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                        >
                            {snapshot.ga4Connected ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>GA4: {snapshot.ga4Connected ? '接続中' : '未接続'}</span>
                        </span>
                    </div>
                )}
            </CardHeader>

            <CardContent className="pt-5 space-y-6">
                {!snapshot ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
                        まだ週次SEOスナップショットが記録されていません。毎週の自動Cron（`/api/cron/optimize-area-lps`）実行後に自動で履歴が蓄積されます。
                    </div>
                ) : (
                    <>
                        {/* 2027年7月必達 KGIロードマップ進捗 */}
                        {snapshot.kgiProgress && (
                            <div className="rounded-xl border border-[#0E4D64]/20 bg-[#F4FAFC] p-4 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="text-sm font-bold text-[#0E4D64] flex items-center gap-1.5">
                                        <Target className="w-4 h-4 shrink-0" />
                                        <span>
                                            2027年7月必達 KGIロードマップ進捗（月商220万円 / 年所得1,000万円超）
                                        </span>
                                    </h3>
                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white text-[#0E4D64] border border-[#0E4D64]/20">
                                        目標月まで残り {snapshot.kgiProgress.monthsRemainingToTarget}ヶ月
                                    </span>
                                </div>

                                <div className="space-y-1">
                                    <div className="flex justify-between text-xs text-slate-600 tabular-nums">
                                        <span>
                                            直近30日売上: ¥{snapshot.kgiProgress.trailing30dRevenueYen.toLocaleString()}
                                        </span>
                                        <span className="font-semibold text-[#0E4D64]">
                                            {snapshot.kgiProgress.monthlyRevenuePacePercent}% / 目標 ¥{snapshot.kgiProgress.targetMonthlyRevenueYen.toLocaleString()}
                                        </span>
                                    </div>
                                    <div className="w-full h-2 rounded-full bg-white border border-slate-200 overflow-hidden">
                                        <div
                                            className="h-full bg-[#0E4D64] transition-all"
                                            style={{
                                                width: `${Math.min(100, Math.max(2, snapshot.kgiProgress.monthlyRevenuePacePercent))}%`,
                                            }}
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                                    <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-0.5">
                                        <p className="text-[11px] text-slate-500 font-medium">
                                            直近30日売上 vs 月商220万
                                        </p>
                                        <p className="text-base font-bold text-slate-900 tabular-nums">
                                            ¥{snapshot.kgiProgress.trailing30dRevenueYen.toLocaleString()}
                                        </p>
                                        <p className="text-[11px] text-slate-500 tabular-nums">
                                            残ギャップ: ¥{snapshot.kgiProgress.revenueGapToTargetYen.toLocaleString()}
                                        </p>
                                    </div>

                                    <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-0.5">
                                        <p className="text-[11px] text-slate-500 font-medium">
                                            粗利率 vs 目安 {snapshot.kgiProgress.requiredGrossMarginPercent}%
                                        </p>
                                        <p className="text-base font-bold text-slate-900 tabular-nums">
                                            {snapshot.kgiProgress.trailing30dGrossMarginPercent}%
                                            <span className="text-xs font-normal text-slate-500 ml-1">
                                                (¥{snapshot.kgiProgress.trailing30dGrossProfitYen.toLocaleString()})
                                            </span>
                                        </p>
                                        <p className="text-[11px] text-slate-500 tabular-nums">
                                            年所得見込: ¥{snapshot.kgiProgress.projectedAnnualIncomeYen.toLocaleString()}
                                        </p>
                                    </div>

                                    <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-0.5">
                                        <p className="text-[11px] text-slate-500 font-medium">
                                            平均単価 vs ¥{snapshot.kgiProgress.targetUnitPriceFor200LessonsYen.toLocaleString()}
                                        </p>
                                        <p className="text-base font-bold text-slate-900 tabular-nums">
                                            ¥{snapshot.kgiProgress.trailing30dAverageUnitPriceYen.toLocaleString()}
                                        </p>
                                        <p className="text-[11px] text-slate-500 tabular-nums">
                                            現単価必要回数: {snapshot.kgiProgress.requiredMonthlyLessonsAtCurrentUnitPrice}回/月
                                        </p>
                                    </div>

                                    <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-0.5">
                                        <p className="text-[11px] text-slate-500 font-medium">
                                            週間体験申込 vs 週{snapshot.kgiProgress.weeklyTargetTrialLeads}件
                                        </p>
                                        <div className="flex items-center gap-2">
                                            <p className="text-base font-bold text-[#0E4D64] tabular-nums">
                                                {snapshot.kpis.weeklyTrialLeads}件
                                            </p>
                                            <span
                                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                                    snapshot.kgiProgress.weeklyTrialLeadsGap === 0
                                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                                                }`}
                                            >
                                                {snapshot.kgiProgress.weeklyTrialLeadsGap === 0
                                                    ? '達成'
                                                    : `不足 ${snapshot.kgiProgress.weeklyTrialLeadsGap}件`}
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-slate-500 tabular-nums">
                                            当月ロードマップ: ¥{snapshot.kgiProgress.currentMonthTargetRevenueYen.toLocaleString()}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* 主要KPI＋前週比 */}
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
                                <p className="text-xs text-slate-500 font-medium">検索クリック数（30日）</p>
                                <p className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
                                    {snapshot.kpis.clicks.toLocaleString()}
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                    {snapshot.deltas
                                        ? `前週比: ${formatDiff(snapshot.deltas.clicksDiff)}`
                                        : '初回ベースライン'}
                                </p>
                            </div>

                            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
                                <p className="text-xs text-slate-500 font-medium">検索表示回数 / 平均順位</p>
                                <p className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
                                    {snapshot.kpis.impressions.toLocaleString()}
                                    <span className="text-xs font-medium text-slate-500 ml-1.5">
                                        ({snapshot.kpis.averagePosition}位)
                                    </span>
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                    {snapshot.deltas
                                        ? `順位前週比: ${formatDiff(snapshot.deltas.averagePositionDiff, '位', true)}`
                                        : `平均CTR: ${snapshot.kpis.ctrPercent}%`}
                                </p>
                            </div>

                            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
                                <p className="text-xs text-slate-500 font-medium">自然検索 / AI検索セッション</p>
                                <p className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
                                    {snapshot.kpis.organicSearchSessions.toLocaleString()}
                                    <span className="text-xs font-medium text-[#0E4D64] ml-1.5">
                                        / AI {snapshot.kpis.aiSearchSessions}
                                    </span>
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                    {snapshot.deltas
                                        ? `自然検索前週比: ${formatDiff(snapshot.deltas.organicSessionsDiff)}`
                                        : `総セッション: ${snapshot.kpis.totalSessions.toLocaleString()}`}
                                </p>
                            </div>

                            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
                                <p className="text-xs text-slate-500 font-medium">週間体験申込数（直近7日）</p>
                                <p className="text-xl sm:text-2xl font-bold text-[#0E4D64] tabular-nums">
                                    {snapshot.kpis.weeklyTrialLeads}件
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                    {snapshot.deltas
                                        ? `前週比: ${formatDiff(snapshot.deltas.weeklyTrialLeadsDiff, '件')}`
                                        : 'リードDB実測値'}
                                </p>
                            </div>
                        </div>

                        {/* 実施済み施策の週次効果検証（ベースライン比較） */}
                        {snapshot.experimentEvaluations &&
                            snapshot.experimentEvaluations.length > 0 && (
                                <div className="space-y-2.5">
                                    <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                                        <CheckCircle2 className="w-4 h-4 text-[#0E4D64] shrink-0" />
                                        <span>実施済み施策の週次効果検証（ベースライン比較）</span>
                                    </h3>
                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                        {snapshot.experimentEvaluations.map((ev) => (
                                            <div
                                                key={ev.experimentId}
                                                className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5"
                                            >
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <p className="text-xs font-bold text-slate-900">
                                                        {ev.title}
                                                    </p>
                                                    <span
                                                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${
                                                            ev.verdict === 'improved'
                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                : ev.verdict === 'regressed'
                                                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                                : ev.verdict === 'flat'
                                                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                                : 'bg-sky-50 text-sky-700 border-sky-200'
                                                        }`}
                                                    >
                                                        {ev.verdictLabel}
                                                    </span>
                                                </div>
                                                <p className="text-[11px] text-slate-500">
                                                    実施日: {ev.implementedAt}（経過 {ev.daysSinceImplemented}日）
                                                </p>
                                                <p className="text-xs text-slate-700 leading-relaxed">
                                                    {ev.summary}
                                                </p>
                                                <p className="text-[11px] text-[#0E4D64] font-medium">
                                                    次アクション: {ev.nextAction}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                        {/* 今週の優先改善アクション */}
                        <div className="space-y-2.5">
                            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                                <Sparkles className="w-4 h-4 text-[#0E4D64] shrink-0" />
                                <span>今週の優先改善アクション</span>
                            </h3>
                            <div className="space-y-2">
                                {snapshot.recommendedActions.map((act, idx) => (
                                    <div
                                        key={`${act.category}-${idx}`}
                                        className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                                    >
                                        <div className="space-y-1 min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span
                                                    className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold ${
                                                        act.priority === 'P0'
                                                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                                            : act.priority === 'P1'
                                                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                                            : 'bg-sky-50 text-sky-700 border border-sky-200'
                                                    }`}
                                                >
                                                    {act.priority}
                                                </span>
                                                <p className="text-sm font-bold text-slate-900">
                                                    {act.title}
                                                </p>
                                            </div>
                                            <p className="text-xs text-slate-600 leading-relaxed">
                                                {act.detail}
                                            </p>
                                        </div>
                                        {act.targetPath && (
                                            <span className="shrink-0 inline-flex items-center gap-1 text-xs font-mono text-[#0E4D64] bg-[#E6F4F9] px-2.5 py-1 rounded-md">
                                                {act.targetPath}
                                                <ArrowUpRight className="w-3 h-3 shrink-0" />
                                            </span>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* 順位4〜15位 伸びしろクエリ & 低CTRタイトル改善候補 */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                            <div className="space-y-2">
                                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                                    <TrendingUp className="w-4 h-4 text-[#0E4D64] shrink-0" />
                                    <span>上位化チャンス（順位 4〜15.5位）</span>
                                </h3>
                                {snapshot.quickWinOpportunities.length === 0 ? (
                                    <p className="text-xs text-slate-500 rounded-xl border border-slate-200 p-4">
                                        該当条件（順位4.0〜15.5位・表示15回以上）のクエリはありません。
                                    </p>
                                ) : (
                                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-slate-50 text-slate-600 font-semibold">
                                                <tr>
                                                    <th className="p-2.5">クエリ / ページ</th>
                                                    <th className="p-2.5 text-right whitespace-nowrap">順位</th>
                                                    <th className="p-2.5 text-right whitespace-nowrap">表示</th>
                                                    <th className="p-2.5 text-right whitespace-nowrap">Click</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {snapshot.quickWinOpportunities.map((item) => (
                                                    <tr key={`${item.keyword}-${item.pagePath}`}>
                                                        <td className="p-2.5 min-w-[180px]">
                                                            <p className="font-semibold text-slate-800">
                                                                {item.keyword}
                                                            </p>
                                                            <p className="text-[11px] text-slate-500 font-mono truncate max-w-[240px]">
                                                                {item.pagePath}
                                                            </p>
                                                        </td>
                                                        <td className="p-2.5 text-right font-bold text-[#0E4D64] tabular-nums whitespace-nowrap">
                                                            {item.position}位
                                                        </td>
                                                        <td className="p-2.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                                                            {item.impressions}
                                                        </td>
                                                        <td className="p-2.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                                                            {item.clicks}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>

                            <div className="space-y-2">
                                <h3 className="text-sm font-bold text-slate-800">
                                    タイトル・CTR改善候補（順位12位以内・CTR 3.5%未満）
                                </h3>
                                {snapshot.lowCtrTitleCandidates.length === 0 ? (
                                    <p className="text-xs text-slate-500 rounded-xl border border-slate-200 p-4">
                                        該当条件（表示30回以上・CTR 3.5%未満）の低CTRクエリはありません。
                                    </p>
                                ) : (
                                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-slate-50 text-slate-600 font-semibold">
                                                <tr>
                                                    <th className="p-2.5">クエリ / ページ</th>
                                                    <th className="p-2.5 text-right whitespace-nowrap">順位</th>
                                                    <th className="p-2.5 text-right whitespace-nowrap">表示</th>
                                                    <th className="p-2.5 text-right whitespace-nowrap">CTR</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {snapshot.lowCtrTitleCandidates.map((item) => (
                                                    <tr key={`${item.keyword}-${item.pagePath}`}>
                                                        <td className="p-2.5 min-w-[180px]">
                                                            <p className="font-semibold text-slate-800">
                                                                {item.keyword}
                                                            </p>
                                                            <p className="text-[11px] text-slate-500 font-mono truncate max-w-[240px]">
                                                                {item.pagePath}
                                                            </p>
                                                        </td>
                                                        <td className="p-2.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                                                            {item.position}位
                                                        </td>
                                                        <td className="p-2.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                                                            {item.impressions}
                                                        </td>
                                                        <td className="p-2.5 text-right font-bold text-amber-700 tabular-nums whitespace-nowrap">
                                                            {item.ctrPercent}%
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        </div>
                    </>
                )}
            </CardContent>
        </Card>
    );
}
