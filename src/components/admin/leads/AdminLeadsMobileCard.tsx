'use client'

import React, { useState } from 'react'
import {
    Calendar,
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
    Phone,
    RotateCcw,
    Send,
    UserCheck,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type {
    AdminCoachOption,
    AdminLeadRecord,
    AdminLeadsDesktopTableProps,
} from '@/components/admin/leads/AdminLeadsDesktopTable'
import type { AdminProposalRow } from '@/components/admin/LeadProposalsPanel'
import { classifyLeadArea, groupLeadsByRegion } from '@/lib/lead-area-grouping'
import { isNinetyMinuteLead } from '@/lib/lead-datetime'
import { isNoScheduleLead } from '@/lib/lead-schedule-proposal'
import { detectFlexibleLocationLead } from '@/lib/lead-location-proposal'
import { LEAD_CONSULTATION_STATUS } from '@/lib/lead-schedule-proposal'
import { suggestCandidateLocations } from '@/lib/location-matcher'
import { isUndecidedDateTime } from '@/lib/trial-form-utils'
import { cn } from '@/lib/utils'

export type AdminLeadsMobileCardProps = AdminLeadsDesktopTableProps

/**
 * 管理者用 体験申込リード一覧（スマートフォン・タブレット向けカードビュー）
 *
 * - md:hidden で360px〜767px幅に最適化して表示
 * - 横はみ出しゼロ（min-w-0, break-words, overflow-hidden）かつタップ領域 min-h-[44px] を確保
 * - デスクトップテーブルと同一の地域バッジ・グループ分離・全操作アクションを提供
 */
export function AdminLeadsMobileCard({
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
}: AdminLeadsMobileCardProps) {
    const [nowMs] = useState(() => Date.now())
    const facilityNames = facilities.map((f) => f.name.trim())

    const renderLeadCard = (lead: AdminLeadRecord) => {
        const areaClassification = classifyLeadArea({
            area: lead.area,
            lesson_location: lead.lesson_location,
            confirmed_location: lead.confirmed_location,
        })
        const autoLoc =
            lead.lesson_location?.trim() || suggestCandidateLocations(lead.area, facilityNames)
        const flexInfo = detectFlexibleLocationLead(lead)
        const isHighlighted = highlightedLeadId === lead.id
        const coach: AdminCoachOption | undefined = lead.assigned_coach_id
            ? coaches.find((c) => c.id === lead.assigned_coach_id)
            : undefined

        const leadProps: AdminProposalRow[] = allLeadProposals.filter(
            (p) =>
                p.lead_id === lead.id &&
                ['pending_admin', 'open'].includes(p.status) &&
                new Date(p.expires_at).getTime() > nowMs
        )
        const pendingCount = leadProps.filter((p) => p.status === 'pending_admin').length
        const openCount = leadProps.filter((p) => p.status === 'open').length
        const isEscalated = lead.proposal_status === 'escalated'

        return (
            <article
                key={lead.id}
                id={`admin-lead-card-${lead.id}`}
                className={cn(
                    'rounded-2xl bg-white border shadow-2xs overflow-hidden min-w-0 transition-all',
                    isHighlighted
                        ? 'border-sky-500 ring-2 ring-sky-400/50 bg-sky-50/20'
                        : 'border-slate-200/80'
                )}
            >
                {/* カードヘッダー：顧客基本情報 + 編集ボタン + 地域/ステータスバッジ */}
                <div className="bg-slate-50/80 border-b border-slate-100 p-3.5 space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1 space-y-0.5">
                            <h3 className="text-sm font-bold text-slate-950 break-words leading-snug">
                                {lead.name}
                            </h3>
                            <p className="text-[11px] text-slate-500 break-words">
                                {lead.full_name_kana || '-'}
                            </p>
                            <div className="flex items-center gap-1 text-xs text-slate-600 tabular-nums min-w-0">
                                <Phone className="h-3 w-3 text-slate-400 shrink-0" aria-hidden="true" />
                                <span className="truncate">{lead.phone || '-'}</span>
                            </div>
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            aria-label={`${lead.name}のリード情報を編集`}
                            className="h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 rounded-xl bg-white border-slate-200 text-slate-600 hover:text-slate-900"
                            onClick={() => onOpenEditDialog(lead)}
                        >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                    </div>

                    {/* バッジ行（地域・ステータス・紹介・場所相談・日程未定） */}
                    <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                        <Badge
                            variant="outline"
                            className={cn(
                                'text-[10px] font-bold px-2 py-0.5 gap-1 whitespace-nowrap [&>svg]:size-3',
                                areaClassification.badgeClassName
                            )}
                        >
                            <MapPin className="shrink-0" aria-hidden="true" />
                            <span>{areaClassification.badgeLabel}</span>
                        </Badge>
                        <span
                            className={cn(
                                'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap',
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
                                            : 'bg-gray-100 text-gray-700 border border-gray-200/60'
                            )}
                        >
                            {lead.status === LEAD_CONSULTATION_STATUS && (
                                <MessageCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                            )}
                            <span>{lead.status || '未設定'}</span>
                        </span>
                        {lead.notes?.includes('【ご紹介者様】') && (
                            <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300 whitespace-nowrap"
                                title={lead.notes.split('\n')[0]}
                            >
                                <Gift className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>紹介</span>
                            </span>
                        )}
                        {flexInfo.isFlexible && (
                            <span
                                className={cn(
                                    'inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border whitespace-nowrap',
                                    flexInfo.isCarAvailable
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                )}
                            >
                                {flexInfo.isCarAvailable ? (
                                    <>
                                        <Car className="h-3 w-3 shrink-0" aria-hidden="true" />
                                        <span>車移動OK</span>
                                    </>
                                ) : (
                                    <>
                                        <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                                        <span>場所相談可</span>
                                    </>
                                )}
                            </span>
                        )}
                        {isUndecidedDateTime(lead.datetime1) && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 font-bold text-[10px] whitespace-nowrap">
                                日程未定
                            </span>
                        )}
                        {lead.proposal_mode === 'open_broadcast' &&
                            lead.proposal_status === 'collecting' && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 font-bold text-[10px] whitespace-nowrap tabular-nums">
                                    全コーチ募集{' '}
                                    {leadProps.filter((p) => p.status === 'open').length}/
                                    {lead.proposal_auto_send_threshold || 3}
                                </span>
                            )}
                    </div>
                </div>

                {/* カードボディ：希望エリア/日時・予定プール・アサインコーチ */}
                <div className="p-3.5 space-y-3 min-w-0">
                    {/* 希望エリア＆希望日時 */}
                    <div className="rounded-xl bg-slate-50/70 border border-slate-200/70 p-2.5 space-y-1.5 min-w-0">
                        <div className="flex items-start gap-1.5 text-xs text-slate-700 min-w-0">
                            <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                            <div className="min-w-0 flex-1 break-words">
                                <span className="font-semibold text-slate-500">希望エリア: </span>
                                <span className="font-medium text-slate-900">
                                    {lead.area || '未設定'}
                                </span>
                            </div>
                        </div>
                        <div className="flex items-start gap-1.5 text-[11px] text-slate-600 min-w-0">
                            <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                            <div className="min-w-0 flex-1 font-mono leading-relaxed break-words space-y-0.5">
                                <div>① {lead.datetime1 || '-'}</div>
                                <div>② {lead.datetime2 || '-'}</div>
                                <div>③ {lead.datetime3 || '-'}</div>
                            </div>
                        </div>
                    </div>

                    {/* 予定プール（候補） */}
                    <button
                        type="button"
                        onClick={() => onOpenPreDispatchDialog?.(lead, 'save_only')}
                        className="w-full min-h-[44px] text-left rounded-xl bg-slate-50/70 hover:bg-sky-50/70 border border-slate-200/70 hover:border-sky-300 p-2.5 space-y-1 min-w-0 transition-colors cursor-pointer"
                    >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
                            <span>予定プール（候補）</span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700">
                                <span>{lead.lesson_location ? '選定済・変更する' : 'エリア推定・場所を選ぶ'}</span>
                                <Pencil className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </span>
                        </div>
                        <div className="flex items-start gap-1.5 text-xs text-slate-800 min-w-0">
                            <MapPin className="h-3.5 w-3.5 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <div className="min-w-0 flex-1">
                                <p className="font-medium text-xs leading-snug break-words">
                                    {autoLoc || '近隣施設より自動選定中'}
                                </p>
                            </div>
                        </div>
                    </button>

                    {/* アサインコーチ状態・管理アクション */}
                    <div className="rounded-xl border border-slate-200/80 p-2.5 space-y-2 min-w-0">
                        <div className="text-[11px] font-semibold text-slate-500">
                            アサイン状況
                        </div>
                        {lead.assigned_coach_id ? (
                            (() => {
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

                                return (
                                    <div className="space-y-2 min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                            <span className="font-bold text-xs text-slate-950 break-words">
                                                {coach?.full_name || '不明なコーチ'}
                                            </span>
                                            <span className="text-[10px] text-slate-500">
                                                ({coach?.role === 'admin'
                                                    ? '管理者'
                                                    : coach?.role === 'owner'
                                                      ? 'オーナー'
                                                      : 'コーチ'})
                                            </span>
                                            {confirmedNotif && (
                                                <span
                                                    className={cn(
                                                        'inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border',
                                                        confirmedNotif.readAt
                                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                                            : isConsultationMode
                                                              ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                                              : 'bg-sky-50 text-sky-800 border-sky-200'
                                                    )}
                                                >
                                                    {confirmedNotif.readAt ? (
                                                        <CheckCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                                    ) : (
                                                        <Send className="h-3 w-3 shrink-0" aria-hidden="true" />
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
                                        </div>
                                        {isConsultationMode ? (
                                            <p className="text-[11px] text-indigo-700 font-semibold leading-snug">
                                                日時：お客様と相談中（決済前・コーチLINE開示済）
                                            </p>
                                        ) : (
                                            <>
                                                {lead.confirmed_datetime && (
                                                    <p className="text-[11px] text-emerald-700 font-semibold leading-snug break-words">
                                                        確定: {lead.confirmed_datetime}
                                                    </p>
                                                )}
                                                {lead.confirmed_location && (
                                                    <p className="text-[11px] text-emerald-700 font-semibold leading-snug break-words">
                                                        場所: {lead.confirmed_location}
                                                    </p>
                                                )}
                                            </>
                                        )}
                                        <div className="grid grid-cols-2 gap-2 pt-1">
                                            {isConsultationMode ? (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className="min-h-[44px] text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white px-2 gap-1 whitespace-nowrap"
                                                    onClick={() => onOpenAssignDialog(lead)}
                                                >
                                                    <CalendarCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                                    <span>本確定（日時入力）</span>
                                                </Button>
                                            ) : (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="min-h-[44px] text-xs font-semibold text-blue-700 bg-blue-50/80 border-blue-200 hover:bg-blue-100 px-2 gap-1 whitespace-nowrap"
                                                    onClick={() => onOpenAssignDialog(lead)}
                                                >
                                                    <UserCheck className="h-3.5 w-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                                                    <span>再アサイン</span>
                                                </Button>
                                            )}
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="min-h-[44px] text-xs font-semibold text-rose-600 border-rose-200 hover:bg-rose-50 px-2 whitespace-nowrap"
                                                disabled={cancelingStates[lead.id]}
                                                onClick={() => onCancelAssignment(lead.id)}
                                            >
                                                解除
                                            </Button>
                                        </div>
                                        {isConsultationMode ? (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="min-h-[44px] w-full text-xs font-semibold text-indigo-800 bg-indigo-50/60 border-indigo-200 hover:bg-indigo-100 whitespace-nowrap"
                                                onClick={() => onOpenProposalDialog(lead)}
                                            >
                                                相談スレッド・提案管理
                                            </Button>
                                        ) : (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="min-h-[44px] w-full text-xs font-bold text-emerald-700 bg-emerald-50/80 border-emerald-300 hover:bg-emerald-100 gap-1.5 whitespace-nowrap"
                                                disabled={copyingPaymentUrl[lead.id]}
                                                onClick={() => onCopyPaymentUrl(lead.id)}
                                            >
                                                {copyingPaymentUrl[lead.id] ? (
                                                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                                                ) : (
                                                    <CreditCard className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                                                )}
                                                <span>決済URLコピー</span>
                                            </Button>
                                        )}
                                    </div>
                                )
                            })()
                        ) : (
                            <div className="space-y-2 min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="text-xs text-slate-400">未アサイン</p>
                                    {(() => {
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
                                                {latestCancel && (
                                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                                        {latestCancel.readAt && (
                                                            <CheckCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                                        )}
                                                        <span>
                                                            {latestCancel.readAt
                                                                ? 'キャンセル通知既読'
                                                                : 'キャンセル通知済'}
                                                        </span>
                                                    </span>
                                                )}
                                                {uniqueRecruitedCoaches > 0 && (
                                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                                        案内済 {uniqueRecruitedCoaches}名
                                                        {readRecruitedCount > 0
                                                            ? ` (既読${readRecruitedCount})`
                                                            : ''}
                                                    </span>
                                                )}
                                            </>
                                        )
                                    })()}
                                </div>
                                {(pendingConsultationClaims[lead.id] || []).map((claim) => {
                                    const claimKey = `${lead.id}:${claim.coachId}`
                                    const isApproving = approvingClaimStates[claimKey]
                                    return (
                                        <div
                                            key={claim.coachId}
                                            className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 flex items-center justify-between gap-2"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <p className="text-xs font-bold text-amber-950 flex items-center gap-1">
                                                    <Hand className="h-3.5 w-3.5 text-amber-700 shrink-0" aria-hidden="true" />
                                                    <span className="truncate">立候補: {claim.coachName}</span>
                                                </p>
                                                {claim.note && (
                                                    <p className="text-[11px] text-amber-900 truncate">
                                                        {claim.note}
                                                    </p>
                                                )}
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
                                                    className="min-h-[40px] text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
                                                >
                                                    {isApproving ? (
                                                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                                                    ) : null}
                                                    承認して相談開始
                                                </Button>
                                            )}
                                        </div>
                                    )
                                })}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="min-h-[44px] w-full text-xs font-semibold text-blue-700 border-blue-200 hover:bg-blue-50 whitespace-nowrap"
                                        onClick={() => onOpenAssignDialog(lead)}
                                    >
                                        アサインする
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className={cn(
                                            'min-h-[44px] w-full text-xs font-semibold whitespace-nowrap',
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
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* カードフッター：承認・手動完了・決済URLアクション */}
                <div className="bg-slate-50/70 border-t border-slate-100 p-3.5 space-y-2 min-w-0">
                    {!lead.assigned_coach_id && (
                        <>
                            <label className="min-h-[44px] flex items-center gap-2 text-xs font-medium text-amber-800 cursor-pointer select-none px-1">
                                <input
                                    type="checkbox"
                                    className="h-4 w-4 rounded border-amber-300 text-amber-600 accent-amber-600 cursor-pointer shrink-0"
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
                                    'min-h-[44px] w-full gap-1.5 text-xs font-semibold whitespace-nowrap shadow-2xs',
                                    isNoScheduleLead(lead)
                                        ? 'bg-sky-700 hover:bg-sky-800 text-white'
                                        : 'border-sky-300 text-sky-800 bg-sky-50/70 hover:bg-sky-100'
                                )}
                                onClick={() => onOpenBroadcastDialog(lead)}
                            >
                                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                    {lead.proposal_mode === 'open_broadcast' &&
                                    lead.proposal_status === 'collecting'
                                        ? '会場変更・全コーチ再募集'
                                        : '場所を決めて全コーチ募集'}
                                </span>
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                className="min-h-[44px] w-full gap-1.5 text-xs font-semibold whitespace-nowrap bg-blue-600 hover:bg-blue-700 text-white shadow-2xs"
                                disabled={sendingStates[lead.id]}
                                onClick={() => onApproveAndDispatch(lead.id)}
                            >
                                {sendingStates[lead.id] ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                                ) : (
                                    <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
                        className="min-h-[44px] w-full gap-1.5 text-xs font-medium whitespace-nowrap border-emerald-200 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 bg-white"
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
                            className="min-h-[44px] w-full gap-1.5 text-xs font-bold whitespace-nowrap border-emerald-300 text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100"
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
            </article>
        )
    }

    if (loading) {
        return (
            <div className="md:hidden space-y-3 min-w-0" aria-busy="true" aria-label="案件データを読み込み中">
                {[0, 1, 2].map((idx) => (
                    <div
                        key={idx}
                        className="rounded-2xl bg-white border border-slate-200/80 p-4 space-y-3 animate-pulse"
                    >
                        <div className="h-5 w-32 rounded bg-slate-200" />
                        <div className="h-4 w-24 rounded bg-slate-100" />
                        <div className="h-16 w-full rounded-xl bg-slate-100" />
                        <div className="h-11 w-full rounded-xl bg-slate-200" />
                    </div>
                ))}
            </div>
        )
    }

    if (leads.length === 0) {
        return (
            <div className="md:hidden flex flex-col items-center justify-center py-10 px-4 border rounded-2xl bg-white shadow-xs text-center space-y-3 min-w-0">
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
                        className="w-full min-h-[44px] gap-1.5 text-xs font-semibold"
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
            <div className="md:hidden space-y-5 min-w-0">
                {regionGroups.map((group) => (
                    <section
                        key={group.region}
                        aria-label={`${group.label}の申込リード`}
                        className="space-y-3 min-w-0"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-slate-200/80 px-3 py-2 shadow-2xs min-w-0">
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
                                        'text-[11px] font-bold tabular-nums shrink-0',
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
                        <div className="space-y-3 min-w-0">
                            {group.items.map((lead) => renderLeadCard(lead))}
                        </div>
                    </section>
                ))}
            </div>
        )
    }

    return (
        <div className="md:hidden space-y-3 min-w-0">
            {leads.map((lead) => renderLeadCard(lead))}
        </div>
    )
}
