import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ArrowUpRight, Users, Layers } from 'lucide-react'
import type { PaidConversionAnalyticsResult, ConversionPeriodSummary } from '@/lib/paid-conversion-analytics'

interface PaidConversionRateCardProps {
    data: PaidConversionAnalyticsResult
}

function PeriodSummaryBox({
    title,
    subtitle,
    summary,
}: {
    title: string
    subtitle: string
    summary: ConversionPeriodSummary
}) {
    const monthlyBarWidth = Math.min(100, Math.max(0, summary.monthlyConversionRate))
    const singleBarWidth = Math.min(100 - monthlyBarWidth, Math.max(0, summary.singleConversionRate))

    return (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h3 className="text-sm font-bold text-slate-800">{title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
                </div>
                <div className="text-right">
                    <div className="text-2xl sm:text-3xl font-bold text-cyan-700 tabular-nums">
                        {summary.paidConversionRate.toFixed(1)}%
                    </div>
                    <p className="text-xs text-slate-500 tabular-nums">
                        有料 {summary.paidTotalCount}名 ／ 体験 {summary.trialCount}名
                    </p>
                </div>
            </div>

            {/* 月会員・単発入会の転換構成バー */}
            <div className="space-y-1.5">
                <div
                    className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden flex"
                    role="img"
                    aria-label={`月会員 ${summary.monthlyConversionRate.toFixed(1)}%、単発入会 ${summary.singleConversionRate.toFixed(1)}%`}
                >
                    <div
                        className="h-full bg-cyan-600 transition-all"
                        style={{ width: `${monthlyBarWidth}%` }}
                    />
                    <div
                        className="h-full bg-emerald-500 transition-all"
                        style={{ width: `${singleBarWidth}%` }}
                    />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-cyan-600" aria-hidden="true" />
                        月会員 {summary.monthlyMemberCount}名（{summary.monthlyConversionRate.toFixed(1)}%）
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                        単発入会 {summary.singleMemberCount}名（{summary.singleConversionRate.toFixed(1)}%）
                    </span>
                    <span className="text-slate-500">
                        未転換 {summary.unconvertedCount}名
                    </span>
                </div>
            </div>

            {/* 会員区分別の内訳 */}
            <dl className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 text-xs">
                <div className="rounded-lg border border-cyan-200 bg-cyan-50/70 px-2.5 py-2">
                    <dt className="text-[11px] font-medium text-cyan-800">月1回</dt>
                    <dd className="text-sm font-bold text-cyan-900 tabular-nums mt-0.5">
                        {summary.monthly1Count}名
                    </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                    <dt className="text-[11px] text-slate-500">月2回</dt>
                    <dd className="text-sm font-bold text-slate-800 tabular-nums mt-0.5">
                        {summary.monthly2Count}名
                    </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                    <dt className="text-[11px] text-slate-500">月4回</dt>
                    <dd className="text-sm font-bold text-slate-800 tabular-nums mt-0.5">
                        {summary.monthly4Count}名
                    </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                    <dt className="text-[11px] text-slate-500">パッケージ他</dt>
                    <dd className="text-sm font-bold text-slate-800 tabular-nums mt-0.5">
                        {summary.packageOtherCount}名
                    </dd>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-2.5 py-2 col-span-2 sm:col-span-1">
                    <dt className="text-[11px] font-medium text-emerald-800">単発入会</dt>
                    <dd className="text-sm font-bold text-emerald-900 tabular-nums mt-0.5">
                        {summary.singleMemberCount}名
                    </dd>
                </div>
            </dl>
        </div>
    )
}

export function PaidConversionRateCard({ data }: PaidConversionRateCardProps) {
    const { selectedYear, yearly, cumulative, monthlyTrend, activeBreakdown, excludedTestStudentCount } = data

    return (
        <Card className="bg-white border-slate-200 shadow-sm">
            <CardHeader className="pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                        <CardTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
                            <ArrowUpRight className="h-5 w-5 text-cyan-600 shrink-0" aria-hidden="true" />
                            <span>有料転換率（体験 → 有料会員）</span>
                        </CardTitle>
                        <p className="text-xs text-slate-500">
                            算出式：（月会員 ＋ 単発入会）÷ 体験者数 × 100
                            {excludedTestStudentCount > 0 && (
                                <span className="ml-2 text-slate-400">
                                    ※テスト会員（{excludedTestStudentCount}名）除外
                                </span>
                            )}
                        </p>
                    </div>
                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-cyan-50 border border-cyan-200 text-xs font-bold text-cyan-800 whitespace-nowrap tabular-nums">
                        全期間累計 {cumulative.paidConversionRate.toFixed(1)}%
                    </span>
                </div>
            </CardHeader>

            <CardContent className="space-y-6">
                {/* 年度・全期間サマリー */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <PeriodSummaryBox
                        title={`${selectedYear}年 有料転換率`}
                        subtitle={`${selectedYear}年 体験コホート対象`}
                        summary={yearly}
                    />
                    <PeriodSummaryBox
                        title="全期間累計 有料転換率"
                        subtitle="全体験者ベースの累計転換実績"
                        summary={cumulative}
                    />
                </div>

                {/* 現在在籍中会員のプラン構成（ストック化モニタリング） */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                            <Layers className="h-4 w-4 text-cyan-600 shrink-0" aria-hidden="true" />
                            <span>現在在籍中（アクティブ）会員の区分構成</span>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-slate-600 tabular-nums">
                            <span className="inline-flex items-center gap-1">
                                <Users className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                                在籍計 {activeBreakdown.totalActive}名
                            </span>
                            <span className="font-bold text-cyan-700">
                                月会員ストック比率 {activeBreakdown.stockRatio.toFixed(1)}%
                            </span>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                        <div className="rounded-lg border border-cyan-200 bg-cyan-50/70 p-2.5">
                            <div className="text-[11px] font-medium text-cyan-800">月1回（新設）</div>
                            <div className="text-base font-bold text-cyan-900 tabular-nums mt-0.5">
                                {activeBreakdown.monthly1Count}名
                            </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                            <div className="text-[11px] text-slate-500">月2回</div>
                            <div className="text-base font-bold text-slate-800 tabular-nums mt-0.5">
                                {activeBreakdown.monthly2Count}名
                            </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                            <div className="text-[11px] text-slate-500">月4回</div>
                            <div className="text-base font-bold text-slate-800 tabular-nums mt-0.5">
                                {activeBreakdown.monthly4Count}名
                            </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                            <div className="text-[11px] text-slate-500">パッケージ他</div>
                            <div className="text-base font-bold text-slate-800 tabular-nums mt-0.5">
                                {activeBreakdown.packageOtherCount}名
                            </div>
                        </div>
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5">
                            <div className="text-[11px] font-medium text-emerald-800">単発会員</div>
                            <div className="text-base font-bold text-emerald-900 tabular-nums mt-0.5">
                                {activeBreakdown.singleCount}名
                            </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                            <div className="text-[11px] text-slate-500">月会員合計</div>
                            <div className="text-base font-bold text-cyan-700 tabular-nums mt-0.5">
                                {activeBreakdown.monthlyMemberTotal}名
                            </div>
                        </div>
                    </div>
                </div>

                {/* 選択年度の月別推移テーブル */}
                <div className="space-y-2">
                    <h3 className="text-sm font-bold text-slate-800">
                        {selectedYear}年 月別 有料転換推移
                    </h3>
                    <div
                        className="overflow-x-auto rounded-xl border border-slate-200"
                        tabIndex={0}
                        role="region"
                        aria-label={`${selectedYear}年 月別有料転換推移テーブル`}
                    >
                        <table className="w-full text-left border-collapse text-xs sm:text-sm">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                    <th scope="col" className="py-2.5 px-3 font-bold whitespace-nowrap">月</th>
                                    <th scope="col" className="py-2.5 px-3 font-bold text-right whitespace-nowrap">体験者数</th>
                                    <th scope="col" className="py-2.5 px-3 font-bold text-right whitespace-nowrap">月会員（うち月1回）</th>
                                    <th scope="col" className="py-2.5 px-3 font-bold text-right whitespace-nowrap">単発入会</th>
                                    <th scope="col" className="py-2.5 px-3 font-bold text-right whitespace-nowrap">有料転換計</th>
                                    <th scope="col" className="py-2.5 px-3 font-bold text-right whitespace-nowrap">有料転換率</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {monthlyTrend.map((row) => (
                                    <tr key={row.month} className={row.trialCount > 0 ? 'bg-white' : 'bg-slate-50/40 text-slate-400'}>
                                        <th scope="row" className="py-2 px-3 font-medium text-slate-700 whitespace-nowrap">
                                            {row.label}
                                        </th>
                                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                                            {row.trialCount}名
                                        </td>
                                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                                            {row.monthlyMemberCount}名
                                            <span className="text-[11px] text-cyan-700 ml-1">
                                                ({row.monthly1Count})
                                            </span>
                                        </td>
                                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                                            {row.singleMemberCount}名
                                        </td>
                                        <td className="py-2 px-3 text-right font-semibold tabular-nums whitespace-nowrap">
                                            {row.paidTotalCount}名
                                        </td>
                                        <td className="py-2 px-3 text-right font-bold tabular-nums whitespace-nowrap text-cyan-700">
                                            {row.trialCount > 0 ? `${row.paidConversionRate.toFixed(1)}%` : '—'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </CardContent>
        </Card>
    )
}
