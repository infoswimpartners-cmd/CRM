'use client'

import React, { useState } from 'react'
import {
    CalendarCheck,
    Car,
    CheckCircle,
    CreditCard,
    Gift,
    Hand,
    Loader2,
    MapPin,
    MessageCircle,
    Pencil,
    RotateCcw,
    Send,
    UserCheck,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table'
import type { LeadNotificationSummaryItem } from '@/actions/leads'
import type { AdminProposalRow } from '@/components/admin/LeadProposalsPanel'
import {
    classifyLeadArea,
    groupLeadsByRegion,
    type LeadRegionKey,
} from '@/lib/lead-area-grouping'
import { isNinetyMinuteLead, type LessonDurationMinutes } from '@/lib/lead-datetime'
import { isNoScheduleLead } from '@/lib/lead-schedule-proposal'
import { detectFlexibleLocationLead } from '@/lib/lead-location-proposal'
import { LEAD_CONSULTATION_STATUS } from '@/lib/lead-schedule-proposal'
import { suggestCandidateLocations } from '@/lib/location-matcher'
import { isUndecidedDateTime } from '@/lib/trial-form-utils'
import { cn } from '@/lib/utils'

/** 管理者用リード一覧で扱うリードデータ型 */
export interface AdminLeadRecord {
    id: string
    name: string
    full_name_kana: string | null
    gender: string | null
    birth_date: string | null
    email: string | null
    phone: string | null
    area: string | null
    datetime1: string | null
    datetime2: string | null
    datetime3: string | null
    available_times: string | null
    frequency: string | null
    skill_level: string | null
    notes: string | null
    status: string | null
    lesson_location: string | null
    assigned_coach_id: string | null
    assigned_at: string | null
    confirmed_datetime: string | null
    confirmed_location: string | null
    notification_webhook_id?: string | null
    line_user_id?: string | null
    second_student_name?: string | null
    second_student_full_name_kana?: string | null
    second_student_gender?: string | null
    second_student_birth_date?: string | null
    proposal_status?: string | null
    proposal_mode?: string | null
    proposal_notify_after?: string | null
    proposal_auto_send_threshold?: number | null
    proposal_wait_hours?: number | null
    proposal_broadcast_started_at?: string | null
    proposal_admin_message?: string | null
    proposal_customer_replied_at?: string | null
    created_at: string
}

/** 管理者画面で参照するコーチ選択肢型 */
export interface AdminCoachOption {
    id: string
    full_name: string | null
    full_name_kana?: string | null
    role?: string | null
    gender?: string | null
}

/** 管理者画面で参照する施設選択肢型 */
export interface AdminFacilityOption {
    id: string
    name: string
    facility_fee?: number | null
    is_facility_fee_applied?: boolean | null
}

export interface PendingConsultationClaimItem {
    coachId: string
    coachName: string
    note?: string | null
    requestedAt: string
}

export interface AdminLeadsDesktopTableProps {
    loading: boolean
    leads: AdminLeadRecord[]
    coaches: AdminCoachOption[]
    facilities: AdminFacilityOption[]
    allLeadProposals: AdminProposalRow[]
    leadNotificationSummaries?: Record<string, LeadNotificationSummaryItem[]>
    pendingConsultationClaims?: Record<string, PendingConsultationClaimItem[]>
    approvingClaimStates?: Record<string, boolean>
    onApproveConsultationClaim?: (leadId: string, coachId: string, coachName: string) => void
    regionFilter: 'all' | LeadRegionKey
    onSelectRegionFilter: (region: 'all' | LeadRegionKey) => void
    onResetAllFilters?: () => void
    hasActiveFilter?: boolean
    highlightedLeadId?: string | null
    approvalDurations: Record<string, LessonDurationMinutes>
    onApprovalDurationChange: (leadId: string, duration: LessonDurationMinutes) => void
    sendingStates: Record<string, boolean>
    completingStates: Record<string, boolean>
    cancelingStates: Record<string, boolean>
    copyingPaymentUrl: Record<string, boolean>
    onOpenEditDialog: (lead: AdminLeadRecord) => void
    onOpenAssignDialog: (lead: AdminLeadRecord) => void
    onOpenProposalDialog: (lead: AdminLeadRecord) => void
    onOpenPreDispatchDialog?: (lead: AdminLeadRecord, mode?: 'dispatch' | 'save_only') => void
    onOpenBroadcastDialog: (lead: AdminLeadRecord) => void
    onApproveAndDispatch: (leadId: string) => void
    onCompleteManually: (leadId: string) => void
    onCancelAssignment: (leadId: string) => void
    onCopyPaymentUrl: (leadId: string) => void
}

/**
 * 管理者用 体験申込リード一覧（デスクトップ向けテーブルビュー）
 *
 * - hidden md:block で768px以上に表示
 * - regionFilter === 'all' かつ2地域以上存在時は地域グループごとに見出し付きテーブルを分離表示
 * - 既存の全操作ボタン・バッジ・提案ステータス表示を完全維持
 */
export function AdminLeadsDesktopTable({
    loading,
    leads,
    coaches,
    facilities,
    allLeadProposals,
    leadNotificationSummaries = {},
    pendingConsultationClaims = {},
    approvingClaimStates = {},
    onApproveConsultationClaim,
    regionFilter,
    onSelectRegionFilter,
    onResetAllFilters,
    hasActiveFilter = false,
    highlightedLeadId = null,
    approvalDurations,
    onApprovalDurationChange,
    sendingStates,
    completingStates,
    cancelingStates,
    copyingPaymentUrl,
    onOpenEditDialog,
    onOpenAssignDialog,
    onOpenProposalDialog,
    onOpenPreDispatchDialog,
    onOpenBroadcastDialog,
    onApproveAndDispatch,
    onCompleteManually,
    onCancelAssignment,
    onCopyPaymentUrl,
}: AdminLeadsDesktopTableProps) {
    const [nowMs] = useState(() => Date.now())
    const facilityNames = facilities.map((f) => f.name.trim())

    const renderLeadRow = (lead: AdminLeadRecord) => {
        const areaClassification = classifyLeadArea({
            area: lead.area,
            lesson_location: lead.lesson_location,
            confirmed_location: lead.confirmed_location,
        })
        const autoLoc =
            lead.lesson_location?.trim() || suggestCandidateLocations(lead.area, facilityNames)
        const flexInfo = detectFlexibleLocationLead(lead)
        const isHighlighted = highlightedLeadId === lead.id

        return (
            <TableRow
                key={lead.id}
                id={`admin-lead-row-${lead.id}`}
                className={cn(
                    'border-b border-gray-100 last:border-b-0 transition-colors',
                    isHighlighted
                        ? 'bg-sky-50/90 ring-2 ring-inset ring-sky-500'
                        : 'hover:bg-gray-50/30'
                )}
            >
                {/* 顧客情報 */}
                <TableCell className="align-middle whitespace-normal">
                    <div className="flex flex-col gap-0.5 w-[174px] min-w-[174px]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-xs text-gray-950 break-words">
                                {lead.name}
                            </span>
                            {lead.notes?.includes('【ご紹介者様】') && (
                                <span
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-50 text-amber-800 border border-amber-300 shadow-2xs"
                                    title={lead.notes.split('\n')[0]}
                                >
                                    <Gift className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                    <span>紹介</span>
                                </span>
                            )}
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`${lead.name}のリード情報を編集`}
                                className="h-6 w-6 text-gray-400 hover:text-primary rounded shrink-0"
                                onClick={() => onOpenEditDialog(lead)}
                            >
                                <Pencil className="h-3 w-3" aria-hidden="true" />
                            </Button>
                        </div>
                        <span className="text-[10px] text-gray-400 break-words">
                            {lead.full_name_kana || '-'}
                        </span>
                        <span className="text-[10px] text-gray-500 mt-0.5 tabular-nums">
                            {lead.phone || '-'}
                        </span>
                    </div>
                </TableCell>

                {/* 希望日時/エリア */}
                <TableCell className="align-middle whitespace-normal">
                    <div className="text-[10px] space-y-1.5 w-[224px] min-w-[224px]">
                        <Badge
                            variant="outline"
                            className={cn(
                                'text-[10px] font-bold px-2 py-0.5 gap-1 whitespace-nowrap w-fit [&>svg]:size-3',
                                areaClassification.badgeClassName
                            )}
                        >
                            <MapPin className="shrink-0" aria-hidden="true" />
                            <span>{areaClassification.badgeLabel}</span>
                        </Badge>
                        <div className="flex items-start gap-1 text-gray-600 min-w-0">
                            <MapPin className="h-3 w-3 shrink-0 text-gray-400 mt-0.5" aria-hidden="true" />
                            <span className="break-words">エリア: {lead.area || '未設定'}</span>
                        </div>
                        <div className="text-gray-500 font-mono leading-relaxed">
                            {isUndecidedDateTime(lead.datetime1) && (
                                <span className="inline-block mb-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 font-sans font-bold text-[10px]">
                                    日程未定
                                </span>
                            )}
                            <div>① {lead.datetime1 || '-'}</div>
                            <div>② {lead.datetime2 || '-'}</div>
                            <div>③ {lead.datetime3 || '-'}</div>
                        </div>
                    </div>
                </TableCell>

                {/* 予定プール（候補） */}
                <TableCell className="align-middle whitespace-normal">
                    <div className="w-[194px] min-w-[194px] flex flex-col gap-1">
                        <button
                            type="button"
                            onClick={() => onOpenPreDispatchDialog?.(lead, 'save_only')}
                            title="クリックして予定プール（候補施設）を確認・選択"
                            className="w-full text-left flex items-start gap-1.5 text-xs text-gray-800 bg-gray-50/80 hover:bg-sky-50/70 border border-gray-200/80 hover:border-sky-300 rounded-md p-2 transition-colors cursor-pointer group"
                        >
                            <MapPin className="h-3.5 w-3.5 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <div className="flex-1 flex flex-col gap-0.5 overflow-hidden min-w-0">
                                <span className="font-medium text-[11px] leading-tight break-words">
                                    {autoLoc || '近隣施設より自動選定中'}
                                </span>
                                <span className="text-[9px] text-sky-700 font-semibold flex items-center gap-1">
                                    <span>
                                        {lead.lesson_location ? '選定済・変更する' : 'エリア推定・場所を選ぶ'}
                                    </span>
                                    <Pencil className="h-2.5 w-2.5 opacity-70 group-hover:opacity-100 shrink-0" aria-hidden="true" />
                                </span>
                            </div>
                        </button>
                        {flexInfo.isFlexible && (
                            <span
                                className={cn(
                                    'inline-flex items-center gap-1 w-fit px-1.5 py-0.5 rounded text-[9px] font-bold border',
                                    flexInfo.isCarAvailable
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                )}
                            >
                                {flexInfo.isCarAvailable ? (
                                    <>
                                        <Car className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                        <span>車移動OK</span>
                                    </>
                                ) : (
                                    <>
                                        <MapPin className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                        <span>場所相談可</span>
                                    </>
                                )}
                            </span>
                        )}
                    </div>
                </TableCell>

                {/* ステータス */}
                <TableCell className="align-middle whitespace-normal">
                    <div className="w-[84px] min-w-[84px]">
                        <span
                            className={cn(
                                'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-semibold',
                                lead.status === '新規'
                                    ? 'bg-green-50 text-green-700 border border-green-200/60'
                                    : lead.status === '募集開始'
                                      ? 'bg-blue-50 text-blue-700 border border-blue-200/60'
                                      : lead.status === LEAD_CONSULTATION_STATUS
                                        ? 'bg-indigo-50 text-indigo-800 border border-indigo-300 font-bold'
                                        : lead.status === '体験確定'
                                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/80'
                                          : lead.status === 'キャンセル'
                                            ? 'bg-rose-50 text-rose-700 border border-rose-200/60'
                                            : 'bg-gray-50 text-gray-700 border border-gray-200/60'
                            )}
                        >
                            {lead.status === LEAD_CONSULTATION_STATUS && (
                                <MessageCircle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                            )}
                            <span>{lead.status}</span>
                        </span>
                        {lead.proposal_mode === 'open_broadcast' &&
                            lead.proposal_status === 'collecting' &&
                            (() => {
                                const openCnt = allLeadProposals.filter(
                                    (p) =>
                                        p.lead_id === lead.id &&
                                        p.status === 'open' &&
                                        new Date(p.expires_at).getTime() > nowMs
                                ).length
                                const threshold = lead.proposal_auto_send_threshold || 3
                                return (
                                    <span className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-50 text-sky-800 border border-sky-200 tabular-nums">
                                        全コーチ募集 {openCnt}/{threshold}
                                    </span>
                                )
                            })()}
                    </div>
                </TableCell>

                {/* アサインコーチ */}
                <TableCell className="align-middle whitespace-normal">
                    <div className="w-[150px] min-w-[150px]">
                        {lead.assigned_coach_id ? (
                            (() => {
                                const coach = coaches.find((c) => c.id === lead.assigned_coach_id)
                                const isConsultationMode = lead.status === LEAD_CONSULTATION_STATUS
                                const notifList = leadNotificationSummaries[lead.id] || []
                                const targetNotifType = isConsultationMode
                                    ? 'consultation_assigned'
                                    : 'assignment_confirmed'
                                const confirmedNotif =
                                    notifList.find(
                                        (n) =>
                                            n.type === targetNotifType &&
                                            n.coachId === lead.assigned_coach_id
                                    ) || notifList.find((n) => n.type === targetNotifType)
                                const channelSummary = confirmedNotif
                                    ? [
                                          confirmedNotif.channels.gchat === 'sent' ? 'Chat送信済' : null,
                                          confirmedNotif.channels.email === 'sent' ? 'メール送信済' : null,
                                          confirmedNotif.channels.line === 'sent' ? 'LINE送信済' : null,
                                      ]
                                          .filter(Boolean)
                                          .join(' / ')
                                    : ''

                                return (
                                    <div className="flex flex-col gap-0.5">
                                        <span className="font-semibold text-xs text-gray-950 break-words">
                                            {coach?.full_name || '不明なコーチ'}
                                        </span>
                                        <span className="text-[9px] text-gray-400">
                                            {coach?.role === 'admin'
                                                ? '管理者'
                                                : coach?.role === 'owner'
                                                  ? 'オーナー'
                                                  : 'コーチ'}
                                        </span>
                                        {confirmedNotif && (
                                            <span
                                                title={
                                                    confirmedNotif.readAt
                                                        ? `コーチ確認済 (${new Date(confirmedNotif.readAt).toLocaleString('ja-JP')}) ${channelSummary}`
                                                        : `${isConsultationMode ? '日程相談担当' : 'アサイン確定'}通知済 (${channelSummary || '履歴記録済'})`
                                                }
                                                className={cn(
                                                    'inline-flex items-center gap-1 w-fit px-1.5 py-0.5 rounded text-[9px] font-bold border mt-0.5',
                                                    confirmedNotif.readAt
                                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                                        : isConsultationMode
                                                          ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                                          : 'bg-sky-50 text-sky-800 border-sky-200'
                                                )}
                                            >
                                                {confirmedNotif.readAt ? (
                                                    <CheckCircle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                                ) : (
                                                    <Send className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                                )}
                                                <span>
                                                    {isConsultationMode
                                                        ? confirmedNotif.readAt
                                                            ? '相談担当確認済'
                                                            : '相談担当通知済'
                                                        : confirmedNotif.readAt
                                                          ? '確定通知確認済'
                                                          : '確定通知済'}
                                                </span>
                                            </span>
                                        )}
                                        {isConsultationMode ? (
                                            <span className="text-[10px] text-indigo-700 font-semibold mt-0.5 leading-snug">
                                                日時：お客様と相談中（決済前・コーチLINE開示済）
                                            </span>
                                        ) : (
                                            <>
                                                {lead.confirmed_datetime && (
                                                    <span
                                                        className="text-[10px] text-emerald-700 font-semibold mt-0.5 leading-normal break-words"
                                                        title="確定体験日時"
                                                    >
                                                        確定: {lead.confirmed_datetime}
                                                    </span>
                                                )}
                                                {lead.confirmed_location && (
                                                    <span
                                                        className="text-[10px] text-emerald-700 font-semibold leading-normal break-words"
                                                        title="確定体験場所"
                                                    >
                                                        場所: {lead.confirmed_location}
                                                    </span>
                                                )}
                                            </>
                                        )}
                                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                            {isConsultationMode ? (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className="h-6 text-[10px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white px-2 shadow-2xs flex items-center gap-1 cursor-pointer"
                                                    onClick={() => onOpenAssignDialog(lead)}
                                                    title="相談で決まった日時・プールを入力して体験確定（決済案内送信）にする"
                                                >
                                                    <CalendarCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                                                    <span>本確定（日時入力）</span>
                                                </Button>
                                            ) : (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-6 text-[11px] font-semibold text-blue-700 bg-blue-50/80 border-blue-200 hover:bg-blue-100 hover:text-blue-900 px-2 shadow-2xs flex items-center gap-1 cursor-pointer"
                                                    onClick={() => onOpenAssignDialog(lead)}
                                                    title="別のコーチに再アサインする"
                                                >
                                                    <UserCheck className="h-3 w-3 text-blue-600 shrink-0" aria-hidden="true" />
                                                    <span>再アサイン</span>
                                                </Button>
                                            )}
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                className="h-6 text-[10px] text-rose-600 hover:bg-rose-50 hover:text-rose-700 px-1.5 font-semibold cursor-pointer"
                                                disabled={cancelingStates[lead.id]}
                                                onClick={() => onCancelAssignment(lead.id)}
                                                title="アサインを解除・キャンセルして前担当コーチへ通知する"
                                            >
                                                解除
                                            </Button>
                                        </div>
                                        {isConsultationMode ? (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="h-6 mt-1 text-[10px] font-semibold text-indigo-800 border-indigo-200 bg-indigo-50/50 hover:bg-indigo-100 px-2"
                                                onClick={() => onOpenProposalDialog(lead)}
                                            >
                                                相談スレッド・提案管理
                                            </Button>
                                        ) : (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="h-6 mt-1 text-[10px] font-bold text-emerald-700 bg-emerald-50/80 border-emerald-300 hover:bg-emerald-100 hover:text-emerald-900 px-2 flex items-center gap-1 shadow-2xs"
                                                disabled={copyingPaymentUrl[lead.id]}
                                                onClick={() => onCopyPaymentUrl(lead.id)}
                                            >
                                                {copyingPaymentUrl[lead.id] ? (
                                                    <Loader2 className="h-3 w-3 animate-spin shrink-0" aria-hidden="true" />
                                                ) : (
                                                    <CreditCard className="h-3 w-3 text-emerald-600 shrink-0" aria-hidden="true" />
                                                )}
                                                <span>決済URLコピー</span>
                                            </Button>
                                        )}
                                    </div>
                                )
                            })()
                        ) : (
                            <div className="flex flex-col gap-1.5 items-start">
                                <span className="text-xs text-gray-400">未アサイン</span>
                                {(() => {
                                    const claims = pendingConsultationClaims[lead.id] || []
                                    const notifList = leadNotificationSummaries[lead.id] || []
                                    const latestCancel = notifList.find(
                                        (n) =>
                                            n.type === 'assignment_cancelled' ||
                                            n.type === 'assignment_reassigned_away'
                                    )
                                    const recruitingNotifs = notifList.filter(
                                        (n) => n.type === 'lead_recruiting'
                                    )
                                    const uniqueRecruitedCoaches = new Set(
                                        recruitingNotifs.map((n) => n.coachId)
                                    ).size
                                    const readRecruitedCount = new Set(
                                        recruitingNotifs
                                            .filter((n) => Boolean(n.readAt))
                                            .map((n) => n.coachId)
                                    ).size

                                    return (
                                        <>
                                            {claims.map((claim) => {
                                                const claimKey = `${lead.id}:${claim.coachId}`
                                                const isApproving = approvingClaimStates[claimKey]
                                                return (
                                                    <div
                                                        key={claim.coachId}
                                                        className="w-full rounded-md border border-amber-300 bg-amber-50 p-1.5 space-y-1"
                                                    >
                                                        <div className="text-[10px] font-bold text-amber-950 flex items-center gap-1 break-words">
                                                            <Hand className="h-3 w-3 text-amber-700 shrink-0" aria-hidden="true" />
                                                            <span>立候補: {claim.coachName}</span>
                                                        </div>
                                                        {onApproveConsultationClaim && (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                disabled={isApproving}
                                                                onClick={() =>
                                                                    onApproveConsultationClaim(
                                                                        lead.id,
                                                                        claim.coachId,
                                                                        claim.coachName
                                                                    )
                                                                }
                                                                className="h-6 w-full text-[10px] font-bold bg-indigo-600 hover:bg-indigo-700 text-white px-2"
                                                            >
                                                                {isApproving ? (
                                                                    <Loader2 className="h-2.5 w-2.5 animate-spin mr-1" />
                                                                ) : null}
                                                                承認して相談開始
                                                            </Button>
                                                        )}
                                                    </div>
                                                )
                                            })}
                                            {latestCancel && (
                                                <span
                                                    title={`前担当（${latestCancel.coachName || 'コーチ'}）へ解除通知送信済`}
                                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-50 text-rose-700 border border-rose-200"
                                                >
                                                    {latestCancel.readAt && (
                                                        <CheckCircle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                                    )}
                                                    <span>
                                                        {latestCancel.readAt
                                                            ? 'キャンセル通知既読'
                                                            : 'キャンセル通知済'}
                                                    </span>
                                                </span>
                                            )}
                                            {uniqueRecruitedCoaches > 0 && (
                                                <span
                                                    title="案件案内通知を配信済みのコーチ数"
                                                    className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-semibold bg-slate-100 text-slate-700 border border-slate-200"
                                                >
                                                    案内済 {uniqueRecruitedCoaches}名
                                                    {readRecruitedCount > 0
                                                        ? ` (既読${readRecruitedCount})`
                                                        : ''}
                                                </span>
                                            )}
                                        </>
                                    )
                                })()}
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-6 text-[11px] font-semibold text-blue-700 border-blue-200 hover:bg-blue-50 px-2 shadow-2xs"
                                    onClick={() => onOpenAssignDialog(lead)}
                                >
                                    アサインする
                                </Button>
                                {(() => {
                                    const leadProps = allLeadProposals.filter(
                                        (p) =>
                                            p.lead_id === lead.id &&
                                            ['pending_admin', 'open'].includes(p.status) &&
                                            new Date(p.expires_at).getTime() > nowMs
                                    )
                                    const pendingCount = leadProps.filter(
                                        (p) => p.status === 'pending_admin'
                                    ).length
                                    const openCount = leadProps.filter(
                                        (p) => p.status === 'open'
                                    ).length
                                    const isEscalated = lead.proposal_status === 'escalated'

                                    return (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className={cn(
                                                'h-6 text-[11px] font-semibold px-2 shadow-2xs whitespace-nowrap',
                                                pendingCount > 0
                                                    ? 'text-amber-800 border-amber-300 bg-amber-50 hover:bg-amber-100'
                                                    : isEscalated
                                                      ? 'text-rose-700 border-rose-300 bg-rose-50 hover:bg-rose-100'
                                                      : openCount > 0
                                                        ? 'text-sky-800 border-sky-300 bg-sky-50 hover:bg-sky-100'
                                                        : 'text-slate-700 border-slate-200 hover:bg-slate-50'
                                            )}
                                            onClick={() => onOpenProposalDialog(lead)}
                                        >
                                            {pendingCount > 0
                                                ? `提案確認(${pendingCount})`
                                                : isEscalated
                                                  ? '要介入・提案'
                                                  : openCount > 0
                                                    ? `回答待ち(${openCount})`
                                                    : '日程提案管理'}
                                        </Button>
                                    )
                                })()}
                            </div>
                        )}
                    </div>
                </TableCell>

                {/* アクション */}
                <TableCell className="text-right align-middle whitespace-normal">
                    <div className="w-[134px] min-w-[134px] inline-flex flex-col gap-1.5">
                        {!lead.assigned_coach_id && (
                            <>
                                <label className="inline-flex items-center justify-end gap-1.5 text-[11px] font-medium text-amber-800 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        className="h-3.5 w-3.5 rounded border-amber-300 text-amber-600 accent-amber-600 cursor-pointer"
                                        checked={
                                            (approvalDurations[lead.id] ??
                                                (isNinetyMinuteLead(lead.notes) ? 90 : 60)) === 90
                                        }
                                        onChange={(e) =>
                                            onApprovalDurationChange(
                                                lead.id,
                                                e.target.checked ? 90 : 60
                                            )
                                        }
                                    />
                                    <span>90分希望として承認</span>
                                </label>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={isNoScheduleLead(lead) ? 'default' : 'outline'}
                                    className={cn(
                                        'h-8 w-full gap-1 text-[11px] font-semibold whitespace-nowrap shadow-2xs',
                                        isNoScheduleLead(lead)
                                            ? 'bg-sky-700 hover:bg-sky-800 text-white'
                                            : 'border-sky-300 text-sky-800 bg-sky-50/70 hover:bg-sky-100'
                                    )}
                                    onClick={() => onOpenBroadcastDialog(lead)}
                                >
                                    <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span>
                                        {lead.proposal_mode === 'open_broadcast' &&
                                        lead.proposal_status === 'collecting'
                                            ? '会場変更・再募集'
                                            : '場所決定・全募集'}
                                    </span>
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    className="h-8 w-full gap-1 text-xs font-semibold whitespace-nowrap bg-blue-600 hover:bg-blue-700 text-white shadow-2xs"
                                    disabled={sendingStates[lead.id]}
                                    onClick={() => onApproveAndDispatch(lead.id)}
                                >
                                    {sendingStates[lead.id] ? (
                                        <Loader2 className="h-3 w-3 animate-spin shrink-0" aria-hidden="true" />
                                    ) : (
                                        <Send className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    )}
                                    <span>
                                        {lead.status === '募集開始' ? 'コーチへ再案内' : '承認して案内'}
                                    </span>
                                </Button>
                            </>
                        )}
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 w-full gap-1 text-xs font-medium whitespace-nowrap border-emerald-200 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800"
                            disabled={completingStates[lead.id]}
                            onClick={() => onCompleteManually(lead.id)}
                        >
                            <CheckCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>手動完了</span>
                        </Button>
                        {lead.status === '体験確定' && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 w-full gap-1 text-[11px] font-bold whitespace-nowrap border-emerald-300 text-emerald-700 bg-emerald-50/60 hover:bg-emerald-100 hover:text-emerald-900 shadow-2xs"
                                disabled={copyingPaymentUrl[lead.id]}
                                onClick={() => onCopyPaymentUrl(lead.id)}
                            >
                                {copyingPaymentUrl[lead.id] ? (
                                    <Loader2 className="h-3 w-3 animate-spin shrink-0" aria-hidden="true" />
                                ) : (
                                    <CreditCard className="h-3 w-3 text-emerald-600 shrink-0" aria-hidden="true" />
                                )}
                                <span>決済URL</span>
                            </Button>
                        )}
                    </div>
                </TableCell>
            </TableRow>
        )
    }

    const renderTableShell = (rows: AdminLeadRecord[]) => (
        <div className="border rounded-lg bg-white shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
                <Table className="min-w-[1080px] table-fixed">
                    <TableHeader className="bg-gray-50/70 border-b border-gray-100">
                        <TableRow>
                            <TableHead className="w-[190px] min-w-[190px]">顧客情報</TableHead>
                            <TableHead className="w-[240px] min-w-[240px]">希望日時/エリア</TableHead>
                            <TableHead className="w-[210px] min-w-[210px]">予定プール（候補）</TableHead>
                            <TableHead className="w-[100px] min-w-[100px]">ステータス</TableHead>
                            <TableHead className="w-[160px] min-w-[160px]">アサインコーチ</TableHead>
                            <TableHead className="text-right w-[150px] min-w-[150px]">アクション</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>{rows.map((lead) => renderLeadRow(lead))}</TableBody>
                </Table>
            </div>
        </div>
    )

    if (loading) {
        return (
            <div className="hidden md:block border rounded-lg bg-white shadow-xs overflow-hidden">
                <Table className="min-w-[1080px] table-fixed">
                    <TableHeader className="bg-gray-50/70 border-b border-gray-100">
                        <TableRow>
                            <TableHead className="w-[190px] min-w-[190px]">顧客情報</TableHead>
                            <TableHead className="w-[240px] min-w-[240px]">希望日時/エリア</TableHead>
                            <TableHead className="w-[210px] min-w-[210px]">予定プール（候補）</TableHead>
                            <TableHead className="w-[100px] min-w-[100px]">ステータス</TableHead>
                            <TableHead className="w-[160px] min-w-[160px]">アサインコーチ</TableHead>
                            <TableHead className="text-right w-[150px] min-w-[150px]">アクション</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        <TableRow>
                            <TableCell colSpan={6} className="h-24 text-center text-xs text-gray-500">
                                読み込み中...
                            </TableCell>
                        </TableRow>
                    </TableBody>
                </Table>
            </div>
        )
    }

    if (leads.length === 0) {
        return (
            <div className="hidden md:flex flex-col items-center justify-center py-12 px-4 border rounded-xl bg-white shadow-xs text-center space-y-3">
                <p className="text-xs font-medium text-gray-500">
                    {hasActiveFilter
                        ? '条件に一致する体験申込リードはありません'
                        : '体験申込リードはありません'}
                </p>
                {hasActiveFilter && onResetAllFilters && (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onResetAllFilters}
                        className="min-h-[44px] gap-1.5 text-xs font-semibold"
                    >
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>絞り込み・検索をリセット</span>
                    </Button>
                )}
            </div>
        )
    }

    const regionGroups =
        regionFilter === 'all'
            ? groupLeadsByRegion(leads, (lead) => ({
                  area: lead.area,
                  lesson_location: lead.lesson_location,
                  confirmed_location: lead.confirmed_location,
              }))
            : []

    if (regionFilter === 'all' && regionGroups.length >= 2) {
        return (
            <div className="hidden md:block space-y-6 min-w-0">
                {regionGroups.map((group) => (
                    <section
                        key={group.region}
                        aria-label={`${group.label}の申込リード`}
                        className="space-y-2.5 min-w-0"
                    >
                        <div className="flex items-center justify-between gap-2 rounded-xl bg-white border border-slate-200/80 px-3.5 py-2 shadow-2xs">
                            <div className="flex items-center gap-2 min-w-0">
                                <span
                                    className={cn(
                                        'w-1.5 h-5 rounded-full shrink-0',
                                        group.accentBarClassName
                                    )}
                                    aria-hidden="true"
                                />
                                <MapPin className="h-4 w-4 text-slate-600 shrink-0" aria-hidden="true" />
                                <h2 className="text-sm font-bold text-slate-900 truncate">
                                    {group.label}
                                </h2>
                                <Badge
                                    variant="outline"
                                    className={cn(
                                        'text-[11px] font-bold tabular-nums',
                                        group.badgeClassName
                                    )}
                                >
                                    {group.items.length}件
                                </Badge>
                            </div>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => onSelectRegionFilter(group.region)}
                                className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-sky-700 hover:bg-sky-50 hover:text-sky-800 whitespace-nowrap shrink-0"
                            >
                                このエリアのみ表示
                            </Button>
                        </div>
                        {renderTableShell(group.items)}
                    </section>
                ))}
            </div>
        )
    }

    return <div className="hidden md:block min-w-0">{renderTableShell(leads)}</div>
}
