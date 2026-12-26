'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
    ArrowRight,
    Briefcase,
    Calendar,
    CheckCircle2,
    ChevronRight,
    Clock,
    Edit,
    MapPin,
    Settings,
    Sparkles,
    UserCheck,
    Users,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { classifyLeadArea } from '@/lib/lead-area-grouping'
import type {
    CoachLeadsData,
    CoachOpenLeadItem,
    CoachAssignedLeadItem,
    AssignedPaymentStatus,
} from '@/lib/coach-leads'

interface CoachLeadsOverviewWidgetProps {
    data: CoachLeadsData
}

type LeadsSubTab = 'open' | 'assigned'

/** プレビュー表示する最大件数 */
const PREVIEW_LIMIT = 4

/** 決済ステータス表示用ラベルとスタイル */
function getPaymentBadge(status: AssignedPaymentStatus) {
    switch (status) {
        case 'paid':
            return {
                label: '決済済',
                className: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
            }
        case 'partial':
            return {
                label: '一部決済待ち',
                className: 'bg-amber-50 text-amber-700 border-amber-200/80',
            }
        case 'awaiting_payment':
            return {
                label: '決済待ち',
                className: 'bg-rose-50 text-rose-700 border-rose-200/80',
            }
        default:
            return null
    }
}

/** 確定日時の表示整形（JST基準） */
function formatAssignedDatetime(lead: CoachAssignedLeadItem): string {
    if (lead.confirmed_datetime) {
        return lead.confirmed_datetime
    }
    if (lead.schedules.length > 0 && lead.schedules[0].start_time) {
        const d = new Date(lead.schedules[0].start_time)
        if (!isNaN(d.getTime())) {
            return new Intl.DateTimeFormat('ja-JP', {
                timeZone: 'Asia/Tokyo',
                month: 'numeric',
                day: 'numeric',
                weekday: 'short',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
            }).format(d)
        }
    }
    return '日時調整中'
}

/** 募集案件の第1希望日時サマリー */
function getOpenLeadScheduleSummary(lead: CoachOpenLeadItem): string | null {
    if (lead.isDatetimeHidden) return null
    if (lead.isDatetimeMasked) return '希望日時あり（詳細は案件一覧で確認）'
    return lead.datetime1 || lead.available_times || null
}

interface CoachLeadsCountsPayload {
    matchingCount: number
    pendingAssignedCount: number
    totalOpenCount: number
    totalAssignedCount: number
}

type WindowWithCoachLeads = Window & {
    __spCoachLeadsCounts?: CoachLeadsCountsPayload
}

/**
 * コーチダッシュボード用の案件即時確認ウィジェット
 * ・募集中（エリア適合優先）と担当確定（未報告優先）をサブタブでプレビュー表示
 * ・未設定時のプロフィール設定リマインド（UX-11）を表示
 */
export function CoachLeadsOverviewWidget({ data }: CoachLeadsOverviewWidgetProps) {
    const initialTab: LeadsSubTab =
        data.openLeads.length === 0 && data.myAssignedLeads.length > 0
            ? 'assigned'
            : data.pendingAssignedCount > 0 && data.matchingCount === 0
            ? 'assigned'
            : 'open'

    const [subTab, setSubTab] = useState<LeadsSubTab>(initialTab)
    const openTabRef = useRef<HTMLButtonElement | null>(null)
    const assignedTabRef = useRef<HTMLButtonElement | null>(null)

    const handleSubTabKeyDown = (
        e: React.KeyboardEvent<HTMLButtonElement>,
        current: LeadsSubTab
    ) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault()
            const next: LeadsSubTab = current === 'open' ? 'assigned' : 'open'
            setSubTab(next)
            if (next === 'open') {
                openTabRef.current?.focus()
            } else {
                assignedTabRef.current?.focus()
            }
        } else if (e.key === 'Home') {
            e.preventDefault()
            setSubTab('open')
            openTabRef.current?.focus()
        } else if (e.key === 'End') {
            e.preventDefault()
            setSubTab('assigned')
            assignedTabRef.current?.focus()
        }
    }

    // ダッシュボード上のタブバッジ・クイックアクションバッジと件数を同期
    useEffect(() => {
        if (typeof window === 'undefined') return
        const counts: CoachLeadsCountsPayload = {
            matchingCount: data.matchingCount,
            pendingAssignedCount: data.pendingAssignedCount,
            totalOpenCount: data.totalOpenCount,
            totalAssignedCount: data.totalAssignedCount,
        }
        ;(window as WindowWithCoachLeads).__spCoachLeadsCounts = counts
        window.dispatchEvent(
            new CustomEvent('sp-coach-leads-counts', {
                detail: counts,
            })
        )
    }, [
        data.matchingCount,
        data.pendingAssignedCount,
        data.totalOpenCount,
        data.totalAssignedCount,
    ])

    const openPreview = data.openLeads.slice(0, PREVIEW_LIMIT)
    const assignedPreview = data.myAssignedLeads.slice(0, PREVIEW_LIMIT)
    const needsProfileSetup = !data.hasLocationPreferences || !data.hasLineUrl

    return (
        <Card className="bg-white rounded-2xl md:rounded-3xl border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden w-full">
            <CardHeader className="bg-gradient-to-r from-amber-50/80 via-orange-50/50 to-white border-b border-slate-100 px-4 py-3 sm:px-5 sm:py-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm sm:text-base font-extrabold flex items-center gap-2 text-slate-900 min-w-0 truncate">
                        <span className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                            <Briefcase className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="truncate">案件・体験対応</span>
                    </CardTitle>
                    <div className="flex items-center gap-1.5 shrink-0">
                        {data.matchingCount > 0 && (
                            <Badge className="bg-amber-500 hover:bg-amber-500 text-white border-none text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap tabular-nums">
                                適合 {data.matchingCount}件
                            </Badge>
                        )}
                        {data.pendingAssignedCount > 0 && (
                            <Badge className="bg-rose-600 hover:bg-rose-600 text-white border-none text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap tabular-nums">
                                未報告 {data.pendingAssignedCount}件
                            </Badge>
                        )}
                    </div>
                </div>

                {/* サブタブ切替（募集中 / 担当確定） */}
                <div
                    role="tablist"
                    aria-label="案件表示切替"
                    className="grid grid-cols-2 gap-1 bg-slate-200/70 p-1 rounded-xl"
                >
                    <button
                        ref={openTabRef}
                        id="leads-subtab-open"
                        type="button"
                        role="tab"
                        aria-selected={subTab === 'open'}
                        aria-controls="leads-subpanel-open"
                        tabIndex={subTab === 'open' ? 0 : -1}
                        onClick={() => setSubTab('open')}
                        onKeyDown={(e) => handleSubTabKeyDown(e, 'open')}
                        className={cn(
                            'min-h-[44px] px-2 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500',
                            subTab === 'open'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                        )}
                    >
                        <span>募集中</span>
                        <span
                            className={cn(
                                'px-1.5 py-0.5 rounded-full text-[11px] leading-none tabular-nums',
                                subTab === 'open'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-300/70 text-slate-700'
                            )}
                        >
                            {data.totalOpenCount}
                        </span>
                    </button>
                    <button
                        ref={assignedTabRef}
                        id="leads-subtab-assigned"
                        type="button"
                        role="tab"
                        aria-selected={subTab === 'assigned'}
                        aria-controls="leads-subpanel-assigned"
                        tabIndex={subTab === 'assigned' ? 0 : -1}
                        onClick={() => setSubTab('assigned')}
                        onKeyDown={(e) => handleSubTabKeyDown(e, 'assigned')}
                        className={cn(
                            'min-h-[44px] px-2 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500',
                            subTab === 'assigned'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                        )}
                    >
                        <span>担当確定</span>
                        <span
                            className={cn(
                                'px-1.5 py-0.5 rounded-full text-[11px] leading-none tabular-nums',
                                data.pendingAssignedCount > 0
                                    ? 'bg-rose-100 text-rose-700'
                                    : subTab === 'assigned'
                                    ? 'bg-sky-100 text-sky-800'
                                    : 'bg-slate-300/70 text-slate-700'
                            )}
                        >
                            {data.totalAssignedCount}
                        </span>
                    </button>
                </div>
            </CardHeader>

            <CardContent className="p-3 sm:p-4 space-y-3">
                {/* UX-11: 対応エリア・LINE URL 未設定時の控えめなリマインド */}
                {needsProfileSetup && (
                    <Link
                        href="/coach/profile"
                        className="group flex items-center justify-between gap-2.5 p-3 rounded-xl bg-sky-50/80 hover:bg-sky-100/70 border border-sky-200/80 transition-colors min-h-[44px]"
                    >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <Settings className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <p className="text-xs text-sky-900 font-medium leading-snug">
                                案件マッチング精度を高めるには対応エリア・LINE URLを設定してください
                            </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-sky-600 shrink-0 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                    </Link>
                )}

                {/* タブ1: 募集中（エリア適合優先） */}
                {subTab === 'open' && (
                    <div
                        id="leads-subpanel-open"
                        role="tabpanel"
                        aria-labelledby="leads-subtab-open"
                        className="space-y-2.5"
                    >
                        {openPreview.length === 0 ? (
                            <div className="py-6 px-3 text-center rounded-2xl bg-slate-50/70 border border-dashed border-slate-200">
                                <p className="text-xs sm:text-sm font-bold text-slate-600">
                                    現在募集中の案件はありません
                                </p>
                                <p className="text-xs text-slate-500 mt-1">
                                    新しい体験案件が公開されるとここに表示されます
                                </p>
                            </div>
                        ) : (
                            openPreview.map((lead) => {
                                const scheduleSummary = getOpenLeadScheduleSummary(lead)
                                const locationText =
                                    lead.candidateLocations.length > 0
                                        ? lead.candidateLocations.join(' / ')
                                        : lead.area || lead.lesson_location || 'エリア未指定'
                                // 募集案件の広域エリア・大阪サブエリア分類（一覧画面と同一ロジック）
                                const areaClassification = classifyLeadArea({
                                    area: lead.area,
                                    lesson_location: lead.lesson_location,
                                    candidateLocations: lead.candidateLocations,
                                })

                                return (
                                    <Link
                                        key={lead.id}
                                        href={`/coach/leads?tab=open&leadId=${lead.id}`}
                                        className={cn(
                                            'group block p-3 rounded-2xl border transition-all min-h-[44px]',
                                            lead.isAreaMatched
                                                ? 'bg-amber-50/40 hover:bg-amber-50/80 border-amber-200/80'
                                                : 'bg-white hover:bg-slate-50 border-slate-200/70'
                                        )}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0 flex-1 space-y-1.5">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    {/* 地域識別バッジ（スマホ幅での崩れ防止のため whitespace-nowrap shrink-0 指定） */}
                                                    <span
                                                        className={cn(
                                                            'inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0',
                                                            areaClassification.badgeClassName
                                                        )}
                                                    >
                                                        <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                                                        <span>{areaClassification.badgeLabel}</span>
                                                    </span>
                                                    {lead.isAreaMatched && (
                                                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 whitespace-nowrap shrink-0">
                                                            <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                                                            エリア適合
                                                        </span>
                                                    )}
                                                    {lead.isNinetyMinutes && (
                                                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80 whitespace-nowrap shrink-0">
                                                            90分体験
                                                        </span>
                                                    )}
                                                    {lead.second_student_name && (
                                                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap shrink-0">
                                                            <Users className="w-3 h-3 shrink-0" aria-hidden="true" />
                                                            2名
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="flex items-center gap-2 min-w-0">
                                                    <h4 className="text-sm font-extrabold text-slate-900 group-hover:text-amber-700 transition-colors truncate">
                                                        {lead.name} 様
                                                    </h4>
                                                    {lead.ageLabel && (
                                                        <span className="text-xs text-slate-500 font-medium whitespace-nowrap shrink-0">
                                                            {lead.ageLabel}
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="flex items-center gap-1.5 text-xs text-slate-600 min-w-0">
                                                    <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                                                    <span className="truncate">{locationText}</span>
                                                </div>

                                                {scheduleSummary && (
                                                    <div className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
                                                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                                                        <span className="truncate">{scheduleSummary}</span>
                                                    </div>
                                                )}

                                                {lead.isAreaMatched && lead.matchReasons.length > 0 && (
                                                    <p className="text-[11px] text-amber-800 font-medium truncate">
                                                        一致理由: {lead.matchReasons[0]}
                                                    </p>
                                                )}
                                            </div>

                                            <ChevronRight
                                                className="w-4 h-4 text-slate-400 group-hover:text-amber-600 group-hover:translate-x-0.5 transition-all shrink-0 mt-1"
                                                aria-hidden="true"
                                            />
                                        </div>
                                    </Link>
                                )
                            })
                        )}
                    </div>
                )}

                {/* タブ2: 担当確定（未報告優先） */}
                {subTab === 'assigned' && (
                    <div
                        id="leads-subpanel-assigned"
                        role="tabpanel"
                        aria-labelledby="leads-subtab-assigned"
                        className="space-y-2.5"
                    >
                        {assignedPreview.length === 0 ? (
                            <div className="py-6 px-3 text-center rounded-2xl bg-slate-50/70 border border-dashed border-slate-200">
                                <p className="text-xs sm:text-sm font-bold text-slate-600">
                                    現在、未報告の担当案件はありません
                                </p>
                                <p className="text-xs text-slate-500 mt-1">
                                    実施・報告済みのレッスンは「レッスン履歴」から確認できます
                                </p>
                            </div>
                        ) : (
                            assignedPreview.map((lead) => {
                                const paymentBadge = getPaymentBadge(lead.paymentStatus)
                                const datetimeLabel = formatAssignedDatetime(lead)
                                const locationText =
                                    lead.confirmed_location ||
                                    lead.lesson_location ||
                                    lead.area ||
                                    '場所未設定'
                                // 担当確定案件の広域エリア・大阪サブエリア分類
                                const areaClassification = classifyLeadArea({
                                    area: lead.area,
                                    lesson_location: lead.lesson_location,
                                    confirmed_location: lead.confirmed_location,
                                })

                                return (
                                    <div
                                        key={lead.id}
                                        className={cn(
                                            'p-3 rounded-2xl border transition-colors space-y-2.5',
                                            !lead.isAllReported
                                                ? 'bg-rose-50/30 border-rose-200/80'
                                                : 'bg-white border-slate-200/70'
                                        )}
                                    >
                                        <Link
                                            href={`/coach/leads?tab=assigned&leadId=${lead.id}`}
                                            className="group block min-h-[44px]"
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0 flex-1 space-y-1.5">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        {lead.isAllReported ? (
                                                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap shrink-0">
                                                                <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                                                                報告済み ✓
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0">
                                                                <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                                                未報告
                                                            </span>
                                                        )}
                                                        {/* 地域識別バッジ（一覧画面と同じ配色・ラベルで統一） */}
                                                        <span
                                                            className={cn(
                                                                'inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0',
                                                                areaClassification.badgeClassName
                                                            )}
                                                        >
                                                            <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                                                            <span>{areaClassification.badgeLabel}</span>
                                                        </span>
                                                        {paymentBadge && (
                                                            <span
                                                                className={cn(
                                                                    'text-[11px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap shrink-0',
                                                                    paymentBadge.className
                                                                )}
                                                            >
                                                                {paymentBadge.label}
                                                            </span>
                                                        )}
                                                        {lead.second_student_name && (
                                                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200/80 whitespace-nowrap shrink-0">
                                                                <Users className="w-3 h-3 shrink-0" aria-hidden="true" />
                                                                2名
                                                            </span>
                                                        )}
                                                    </div>

                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <UserCheck className="w-4 h-4 text-sky-600 shrink-0" aria-hidden="true" />
                                                        <h4 className="text-sm font-extrabold text-slate-900 group-hover:text-sky-700 transition-colors truncate">
                                                            {lead.name}
                                                            {lead.second_student_name ? ` / ${lead.second_student_name}` : ''} 様
                                                        </h4>
                                                    </div>

                                                    <div className="flex items-center gap-1.5 text-xs text-slate-600 min-w-0">
                                                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                                                        <span className="truncate">{datetimeLabel}</span>
                                                    </div>
                                                    <div className="flex items-center gap-1.5 text-xs text-slate-600 min-w-0">
                                                        <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0" aria-hidden="true" />
                                                        <span className="truncate">{locationText}</span>
                                                    </div>
                                                </div>
                                                <ChevronRight
                                                    className="w-4 h-4 text-slate-400 group-hover:text-sky-600 shrink-0 mt-1"
                                                    aria-hidden="true"
                                                />
                                            </div>
                                        </Link>

                                        {/* 未報告の担当案件は直接「報告を入力」へ遷移可能にする */}
                                        {!lead.isAllReported && lead.nextUnreportedScheduleId && (
                                            <div className="pt-1 border-t border-rose-100/80 flex items-center justify-end">
                                                <Button
                                                    asChild
                                                    size="sm"
                                                    className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-cyan-600 text-white text-xs font-bold whitespace-nowrap"
                                                >
                                                    <Link href={`/coach/report?scheduleId=${lead.nextUnreportedScheduleId}`}>
                                                        <Edit className="w-3.5 h-3.5 mr-1.5 shrink-0" aria-hidden="true" />
                                                        報告を入力
                                                    </Link>
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                )
                            })
                        )}
                    </div>
                )}

                {/* フッター導線: 案件一覧へ */}
                <div className="pt-2 border-t border-slate-100">
                    <Link
                        href={subTab === 'assigned' ? '/coach/leads?tab=assigned' : '/coach/leads'}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100/80 text-amber-800 border border-amber-200/80 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                        <span>すべて見る・応募する</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </Link>
                </div>
            </CardContent>
        </Card>
    )
}
