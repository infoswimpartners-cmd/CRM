import Link from 'next/link'
import { Calendar as CalendarIcon, DollarSign, Users, ChevronRight } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export interface CoachKpiCardsProps {
    netReward: number
    lessonCount: number
    lessonDiff: number
    studentCount: number
    newStudentsCount: number
    currentMonthKey?: string
}

/** JST基準の当月キー（YYYY-MM）フォールバック */
function getJstMonthKey(): string {
    const nowJst = new Date(Date.now() + 9 * 60 * 60 * 1000)
    const y = nowJst.getUTCFullYear()
    const m = String(nowJst.getUTCMonth() + 1).padStart(2, '0')
    return `${y}-${m}`
}

/**
 * コーチダッシュボード 今月の実績KPIカード
 * モバイルでは「報酬合計(全幅コンパクトバー) + 実施レッスン/担当生徒数(2列)」で1画面に集約し、
 * タブレット/PCでは3列カードとして表示する。
 */
export function CoachKpiCards({
    netReward,
    lessonCount,
    lessonDiff,
    studentCount,
    newStudentsCount,
    currentMonthKey,
}: CoachKpiCardsProps) {
    const monthKey = currentMonthKey || getJstMonthKey()

    return (
        <section aria-label="今月の実績" className="w-full">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 md:gap-4">
                {/* 1. 報酬合計カード（モバイル全幅スリムバー / PC 1列カード） */}
                <Link href="/finance" className="block group col-span-2 md:col-span-1 min-w-0">
                    <Card className="h-full border-0 shadow-sm hover:shadow-md transition-all duration-200 bg-gradient-to-br from-sky-500 via-sky-600 to-blue-600 text-white relative overflow-hidden rounded-2xl cursor-pointer">
                        <div className="absolute right-0 top-0 h-full w-24 bg-white/10 -skew-x-12 transform translate-x-12 transition-transform group-hover:translate-x-6 pointer-events-none" />
                        <CardContent className="px-4 py-3 sm:p-5 relative z-10 min-w-0 flex items-center justify-between gap-3 md:flex-col md:items-start md:justify-between md:h-full">
                            <div className="min-w-0">
                                <div className="flex items-center gap-1">
                                    <p className="text-sky-100 text-xs sm:text-sm font-bold leading-snug">
                                        今月の報酬（振込予定）
                                    </p>
                                    <ChevronRight className="md:hidden w-3.5 h-3.5 text-sky-100/90 shrink-0" aria-hidden="true" />
                                </div>
                                <p className="text-[11px] text-sky-100/90 mt-0.5 md:hidden leading-tight">
                                    確定待ち・源泉徴収税引き後
                                </p>
                            </div>
                            <div className="text-right md:text-left shrink-0 md:w-full">
                                <h3 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight tabular-nums leading-none md:mt-1.5 whitespace-nowrap">
                                    ¥{netReward.toLocaleString()}
                                </h3>
                                <div className="hidden md:flex items-center justify-between gap-2 mt-3">
                                    <p className="text-xs text-sky-100/90 font-normal truncate">
                                        確定までお待ちください（源泉徴収税引き後）
                                    </p>
                                    <span className="text-white text-xs font-bold group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                                        明細 ➔
                                    </span>
                                </div>
                            </div>
                        </CardContent>
                        <DollarSign className="hidden md:block absolute right-4 bottom-4 text-white/15 w-24 h-24 -mb-8 -mr-8 pointer-events-none" aria-hidden="true" />
                    </Card>
                </Link>

                {/* 2. 実施レッスンカード */}
                <Link href={`/coach/history?month=${monthKey}`} className="block group min-w-0">
                    <Card className="h-full hover:shadow-md hover:border-indigo-200 transition-all duration-200 border border-slate-200/80 bg-white rounded-2xl shadow-2xs overflow-hidden cursor-pointer">
                        <CardContent className="p-3 sm:p-4 md:p-5 h-full flex flex-col justify-between">
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1">
                                        <p className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">
                                            実施レッスン
                                        </p>
                                        <ChevronRight className="sm:hidden w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                                    </div>
                                    <div className="flex items-baseline gap-1 mt-1 sm:mt-1.5">
                                        <span className="text-lg sm:text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight tabular-nums leading-tight">
                                            {lessonCount.toLocaleString()}
                                        </span>
                                        <span className="text-[11px] sm:text-xs font-semibold text-slate-500 shrink-0">件</span>
                                    </div>
                                </div>
                                <div className="w-8 h-8 sm:w-9 sm:h-9 bg-indigo-50 rounded-xl text-indigo-600 group-hover:bg-indigo-100 transition-colors flex items-center justify-center shrink-0">
                                    <CalendarIcon className="w-4 h-4 sm:w-4.5 sm:h-4.5" aria-hidden="true" />
                                </div>
                            </div>
                            <div className="mt-2 sm:mt-3 flex flex-wrap items-center justify-between gap-1.5 text-xs">
                                <div className="flex items-center gap-1.5">
                                    <span
                                        className={cn(
                                            'font-bold text-[11px] sm:text-xs px-2 py-0.5 rounded-md tabular-nums whitespace-nowrap shrink-0 border',
                                            lessonDiff >= 0
                                                ? 'text-emerald-700 bg-emerald-50 border-emerald-200/80'
                                                : 'text-rose-600 bg-rose-50 border-rose-200/80'
                                        )}
                                    >
                                        {lessonDiff >= 0 ? '+' : ''}{lessonDiff}
                                    </span>
                                    <span className="text-slate-400 text-[11px] sm:text-xs whitespace-nowrap">前月比</span>
                                </div>
                                <span className="hidden sm:inline text-indigo-600 text-xs font-bold group-hover:translate-x-0.5 transition-transform whitespace-nowrap ml-auto">
                                    履歴へ ➔
                                </span>
                            </div>
                        </CardContent>
                    </Card>
                </Link>

                {/* 3. 担当生徒数カード */}
                <Link href="/students" className="block group min-w-0">
                    <Card className="h-full hover:shadow-md hover:border-sky-200 transition-all duration-200 border border-slate-200/80 bg-white rounded-2xl shadow-2xs cursor-pointer relative overflow-hidden">
                        <CardContent className="p-3 sm:p-4 md:p-5 h-full flex flex-col justify-between">
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1">
                                        <p className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">
                                            担当生徒数
                                        </p>
                                        <ChevronRight className="sm:hidden w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                                    </div>
                                    <div className="flex items-baseline gap-1 mt-1 sm:mt-1.5">
                                        <span className="text-lg sm:text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight tabular-nums leading-tight">
                                            {studentCount.toLocaleString()}
                                        </span>
                                        <span className="text-[11px] sm:text-xs font-semibold text-slate-500 shrink-0">名</span>
                                    </div>
                                </div>
                                <div className="w-8 h-8 sm:w-9 sm:h-9 bg-sky-50 rounded-xl text-sky-600 group-hover:bg-sky-100 transition-colors flex items-center justify-center shrink-0">
                                    <Users className="w-4 h-4 sm:w-4.5 sm:h-4.5" aria-hidden="true" />
                                </div>
                            </div>
                            <div className="mt-2 sm:mt-3 flex flex-wrap items-center justify-between gap-1.5 text-xs">
                                {newStudentsCount > 0 ? (
                                    <span className="text-emerald-700 font-bold bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md text-[11px] sm:text-xs tabular-nums whitespace-nowrap shrink-0">
                                        +{newStudentsCount} 新規
                                    </span>
                                ) : (
                                    <span className="text-slate-400 text-[11px] sm:text-xs">登録生徒</span>
                                )}
                                <span className="hidden sm:inline text-sky-600 text-xs font-bold group-hover:translate-x-0.5 transition-transform whitespace-nowrap ml-auto">
                                    一覧へ ➔
                                </span>
                            </div>
                        </CardContent>
                    </Card>
                </Link>
            </div>
        </section>
    )
}
