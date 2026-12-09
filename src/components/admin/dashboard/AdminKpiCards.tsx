import React from 'react'
import Link from 'next/link'
import { Users, CalendarCheck, UserCheck, DollarSign, TrendingUp, TrendingDown, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface AdminKpiCardsProps {
    totalStudents: number
    todayLessonsCount: number
    activeCoachesCount: number
    totalCoachesCount?: number
    totalSales: number
    grossProfit?: number
    uncollectedAmount?: number
    uncollectedCount?: number
    diffSales?: number
    diffGrossProfit?: number
    targetMonth?: string
}

/**
 * 管理者ダッシュボード SchoolHub 4大KPI統計カード
 * 在籍生徒数、本日のレッスン数、稼働コーチ数、今月売上・未回収
 */
export function AdminKpiCards({
    totalStudents,
    todayLessonsCount,
    activeCoachesCount,
    totalCoachesCount,
    totalSales,
    grossProfit,
    uncollectedAmount = 0,
    uncollectedCount = 0,
    diffSales = 0,
    diffGrossProfit = 0,
    targetMonth,
}: AdminKpiCardsProps) {
    return (
        <section aria-label="4大KPI統計" className="w-full">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 md:gap-5">
                {/* 1. 在籍生徒数カード */}
                <Link href="/customers" className="block group focus-visible:outline-none min-w-0">
                    <div className="h-full bg-white rounded-2xl md:rounded-3xl p-3 sm:p-5 md:p-6 border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-[0_8px_24px_rgba(0,0,0,0.06)] hover:border-sky-200 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between overflow-hidden">
                        <div className="min-w-0">
                            <div className="flex items-center justify-between gap-1.5 mb-2 sm:mb-4">
                                <div className="w-8 h-8 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-sky-50 text-sky-600 ring-1 ring-sky-100/80 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 duration-300">
                                    <Users className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" aria-hidden="true" />
                                </div>
                                <span className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-bold text-sky-700 bg-sky-50 px-2 py-0.5 sm:py-1 rounded-full ring-1 ring-sky-100 whitespace-nowrap shrink-0">
                                    <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse shrink-0" aria-hidden="true" />
                                    受講中
                                </span>
                            </div>
                            <div className="flex items-center justify-between gap-1 mb-0.5 sm:mb-1">
                                <p className="text-[11px] sm:text-xs font-bold text-slate-500 tracking-wider truncate">
                                    在籍生徒数
                                </p>
                                <ChevronRight className="sm:hidden w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                            </div>
                            <div className="flex items-baseline gap-1 sm:gap-1.5 min-w-0">
                                <span className="text-lg sm:text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight tabular-nums leading-tight truncate">
                                    {totalStudents.toLocaleString()}
                                </span>
                                <span className="text-[11px] sm:text-sm font-semibold text-slate-500 shrink-0">名</span>
                            </div>
                        </div>
                        <div className="hidden sm:flex mt-5 pt-3 border-t border-slate-100 items-center justify-between gap-2 text-xs text-slate-500">
                            <span className="min-w-0 truncate">会員カルテ管理</span>
                            <span className="text-sky-600 font-bold group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                                一覧へ ➔
                            </span>
                        </div>
                    </div>
                </Link>

                {/* 2. 本日のレッスン数カード */}
                <Link href="/coach/schedule" className="block group focus-visible:outline-none min-w-0">
                    <div className="h-full bg-white rounded-2xl md:rounded-3xl p-3 sm:p-5 md:p-6 border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-[0_8px_24px_rgba(0,0,0,0.06)] hover:border-emerald-200 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between overflow-hidden">
                        <div className="min-w-0">
                            <div className="flex items-center justify-between gap-1.5 mb-2 sm:mb-4">
                                <div className="w-8 h-8 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100/80 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 duration-300">
                                    <CalendarCheck className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" aria-hidden="true" />
                                </div>
                                {todayLessonsCount > 0 ? (
                                    <span className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 sm:py-1 rounded-full ring-1 ring-emerald-100 whitespace-nowrap shrink-0">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                                        本日稼働
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center text-[10px] sm:text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 sm:py-1 rounded-full ring-1 ring-slate-200/80 whitespace-nowrap shrink-0">
                                        予定なし
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center justify-between gap-1 mb-0.5 sm:mb-1">
                                <p className="text-[11px] sm:text-xs font-bold text-slate-500 tracking-wider truncate">
                                    本日のレッスン数
                                </p>
                                <ChevronRight className="sm:hidden w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                            </div>
                            <div className="flex items-baseline gap-1 sm:gap-1.5 min-w-0">
                                <span className="text-lg sm:text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight tabular-nums leading-tight truncate">
                                    {todayLessonsCount.toLocaleString()}
                                </span>
                                <span className="text-[11px] sm:text-sm font-semibold text-slate-500 shrink-0">件</span>
                            </div>
                        </div>
                        <div className="hidden sm:flex mt-5 pt-3 border-t border-slate-100 items-center justify-between gap-2 text-xs text-slate-500">
                            <span className="min-w-0 truncate">タイムライン連動</span>
                            <span className="text-emerald-600 font-bold group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                                予定表へ ➔
                            </span>
                        </div>
                    </div>
                </Link>

                {/* 3. 稼働コーチ数カード */}
                <Link href="/admin/coaches" className="block group focus-visible:outline-none min-w-0">
                    <div className="h-full bg-white rounded-2xl md:rounded-3xl p-3 sm:p-5 md:p-6 border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-[0_8px_24px_rgba(0,0,0,0.06)] hover:border-indigo-200 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between overflow-hidden">
                        <div className="min-w-0">
                            <div className="flex items-center justify-between gap-1.5 mb-2 sm:mb-4">
                                <div className="w-8 h-8 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100/80 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 duration-300">
                                    <UserCheck className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" aria-hidden="true" />
                                </div>
                                <span className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 sm:py-1 rounded-full ring-1 ring-indigo-100 whitespace-nowrap shrink-0">
                                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" aria-hidden="true" />
                                    Active
                                </span>
                            </div>
                            <div className="flex items-center justify-between gap-1 mb-0.5 sm:mb-1">
                                <p className="text-[11px] sm:text-xs font-bold text-slate-500 tracking-wider truncate">
                                    稼働コーチ数
                                </p>
                                <ChevronRight className="sm:hidden w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                            </div>
                            <div className="flex items-baseline gap-1 sm:gap-1.5 min-w-0">
                                <span className="text-lg sm:text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight tabular-nums leading-tight truncate">
                                    {activeCoachesCount.toLocaleString()}
                                </span>
                                <span className="text-[11px] sm:text-sm font-semibold text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                                    {totalCoachesCount ? `/ ${totalCoachesCount.toLocaleString()} 名` : '名'}
                                </span>
                            </div>
                        </div>
                        <div className="hidden sm:flex mt-5 pt-3 border-t border-slate-100 items-center justify-between gap-2 text-xs text-slate-500">
                            <span className="min-w-0 truncate">コーチシフト管理</span>
                            <span className="text-indigo-600 font-bold group-hover:translate-x-0.5 transition-transform whitespace-nowrap shrink-0">
                                詳細 ➔
                            </span>
                        </div>
                    </div>
                </Link>

                {/* 4. 今月売上・未回収カード */}
                <Link href="/admin/analytics" className="block group focus-visible:outline-none min-w-0">
                    <div className="h-full bg-white rounded-2xl md:rounded-3xl p-3 sm:p-5 md:p-6 border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-[0_8px_24px_rgba(0,0,0,0.06)] hover:border-amber-200 hover:-translate-y-0.5 transition-all duration-300 flex flex-col justify-between overflow-hidden">
                        <div className="min-w-0">
                            <div className="flex items-center justify-between gap-1.5 mb-2 sm:mb-4">
                                <div className="w-8 h-8 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-amber-50 text-amber-600 ring-1 ring-amber-100/80 flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 duration-300">
                                    <DollarSign className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" aria-hidden="true" />
                                </div>
                                {diffSales !== undefined && (
                                    <span
                                        className={cn(
                                            "inline-flex items-center gap-0.5 text-[10px] sm:text-xs font-bold px-1.5 sm:px-2.5 py-0.5 rounded-full tabular-nums whitespace-nowrap shrink-0 max-w-full",
                                            diffSales >= 0
                                                ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100"
                                                : "bg-rose-50 text-rose-700 ring-1 ring-rose-100"
                                        )}
                                    >
                                        {diffSales >= 0 ? (
                                            <TrendingUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                                        ) : (
                                            <TrendingDown className="w-3 h-3 shrink-0" aria-hidden="true" />
                                        )}
                                        {diffSales >= 0 ? '+' : ''}{diffSales.toLocaleString()}
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center justify-between gap-1 mb-0.5 sm:mb-1">
                                <p className="text-[11px] sm:text-xs font-bold text-slate-500 tracking-wider truncate">
                                    今月売上
                                    {targetMonth && (
                                        <span className="hidden sm:inline whitespace-nowrap tabular-nums"> ({targetMonth})</span>
                                    )}
                                </p>
                                <ChevronRight className="sm:hidden w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                            </div>
                            <div className="flex items-baseline gap-1 min-w-0">
                                <span className="text-lg sm:text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight tabular-nums leading-tight truncate">
                                    ¥{totalSales.toLocaleString()}
                                </span>
                            </div>
                        </div>
                        <div className="mt-2 sm:mt-4 pt-2 sm:pt-3 border-t border-slate-100 space-y-1 text-[11px] sm:text-xs">
                            {grossProfit !== undefined && (
                                <div className="flex items-center justify-between gap-1 text-slate-500">
                                    <span className="shrink-0">粗利</span>
                                    <span className="font-bold text-slate-700 tabular-nums whitespace-nowrap truncate">
                                        ¥{grossProfit.toLocaleString()}
                                    </span>
                                </div>
                            )}
                            <div
                                className={cn(
                                    "items-center justify-between gap-1",
                                    uncollectedAmount > 0 ? "flex" : "hidden sm:flex"
                                )}
                            >
                                <span className="text-slate-500 min-w-0 truncate">未回収額</span>
                                <span
                                    className={cn(
                                        "font-bold tabular-nums whitespace-nowrap shrink-0",
                                        uncollectedAmount > 0 ? "text-amber-600" : "text-slate-500"
                                    )}
                                >
                                    ¥{uncollectedAmount.toLocaleString()}
                                    {uncollectedCount > 0 && ` (${uncollectedCount.toLocaleString()}件)`}
                                </span>
                            </div>
                        </div>
                    </div>
                </Link>
            </div>
        </section>
    )
}
