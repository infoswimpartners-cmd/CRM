'use client'

import { useEffect, useState } from 'react'
import {
    Calendar,
    CalendarCheck,
    CalendarX2,
    CheckCircle2,
    Clock,
    Copy,
    Hand,
    Loader2,
    MessageCircle,
    Plus,
    Send,
    Settings2,
    Trash2,
    UserCheck,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { adminApproveConsultationClaimAction } from '@/actions/leads'
import {
    adminApproveAndSendProposalsAction,
    adminConfirmProposalOnBehalfAction,
    adminCreateProxyScheduleProposalAction,
    adminSendLeadConsultationMessageAction,
    adminStartOpenProposalBroadcastAction,
    adminWithdrawProposalAction,
    getAdminLeadProposalConsultationDetailsAction,
    getAdminLeadProposalsAction,
    getProposalAutomationSettingsAction,
    saveProposalAutomationSettingsAction,
} from '@/actions/lead-proposals'
import type { ConsultationMessageItem } from '@/lib/lead-assignment-core'
import { suggestCandidateLocations } from '@/lib/location-matcher'
import {
    DEFAULT_PROPOSAL_AUTOMATION_SETTINGS,
    LEAD_CONSULTATION_STATUS,
    OPEN_BROADCAST_DEFAULT_THRESHOLD,
    OPEN_BROADCAST_DEFAULT_WAIT_HOURS,
    PROPOSAL_PRESET_TAGS,
    formatProposalDeadlineJst,
    formatProposalPresetTagLabels,
    type LeadProposalAutomationSettings,
    type ProposalPresetTagId,
} from '@/lib/lead-schedule-proposal'
import { START_HOUR_OPTIONS, START_MINUTE_OPTIONS, isNinetyMinuteLead, type LessonDurationMinutes } from '@/lib/lead-datetime'

export interface AdminProposalRow {
    id: string
    lead_id: string
    coach_id: string
    coach_gender?: string | null
    round_no: number
    start_time: string
    end_time: string
    duration_minutes: number
    formatted_datetime: string
    location: string
    is_location_proposal?: boolean
    preset_tags?: string[] | null
    status: string
    expires_at: string
    notified_to_customer_at?: string | null
    proposed_by_role?: string
}

interface AdminLeadMinimal {
    id: string
    name: string
    area: string | null
    lesson_location: string | null
    datetime1: string | null
    datetime2: string | null
    datetime3: string | null
    available_times: string | null
    notes: string | null
    status?: string | null
    assigned_coach_id?: string | null
    confirmed_datetime?: string | null
    confirmed_location?: string | null
    proposal_mode?: string | null
    proposal_status?: string | null
    proposal_notify_after?: string | null
    proposal_auto_send_threshold?: number | null
    proposal_wait_hours?: number | null
    proposal_admin_message?: string | null
    proposal_customer_replied_at?: string | null
    second_student_name?: string | null
}

interface LeadProposalsDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    lead: AdminLeadMinimal | null
    coaches: Array<{ id: string; full_name: string | null; role?: string | null; gender?: string | null }>
    facilities: Array<{ id: string; name: string }>
    onUpdated: () => void
    onRequestCancelAssignment?: () => void
    onRequestFinalizeConsultation?: () => void
}

function getJstTomorrow(): string {
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Tokyo',
    }).format(new Date(Date.now() + 2 * 24 * 60 * 60 * 1000))
}

/**
 * 管理者向け：日程提案の品質ゲート確認・1タップお客様送信・代理提案登録・1クリック代理確定・日程相談スレッド管理モーダル
 */
export function LeadProposalsDialog({
    open,
    onOpenChange,
    lead,
    coaches,
    facilities,
    onUpdated,
    onRequestCancelAssignment,
    onRequestFinalizeConsultation,
}: LeadProposalsDialogProps) {
    const [proposals, setProposals] = useState<AdminProposalRow[]>([])
    const [loading, setLoading] = useState(false)
    const [selectedIds, setSelectedIds] = useState<string[]>([])
    const [adminMessage, setAdminMessage] = useState('')
    const [sending, setSending] = useState(false)
    const [confirmingId, setConfirmingId] = useState<string | null>(null)
    const [withdrawingId, setWithdrawingId] = useState<string | null>(null)
    const [lastSelectUrl, setLastSelectUrl] = useState<string | null>(null)

    // 日程相談スレッド・立候補承認・提案補足コメント用ステート
    const [consultationThread, setConsultationThread] = useState<ConsultationMessageItem[]>([])
    const [coachComments, setCoachComments] = useState<Record<string, string>>({})
    const [pendingClaims, setPendingClaims] = useState<
        Array<{ coachId: string; coachName: string; note?: string | null; requestedAt: string }>
    >([])
    const [approvingClaimCoachId, setApprovingClaimCoachId] = useState<string | null>(null)
    const [replyMessage, setReplyMessage] = useState('')
    const [sendingReply, setSendingReply] = useState(false)

    // 管理者代理登録フォーム
    const [showProxyForm, setShowProxyForm] = useState(false)
    const [proxyCoachId, setProxyCoachId] = useState('')
    const [proxyDateStr, setProxyDateStr] = useState(getJstTomorrow())
    const [proxyHour, setProxyHour] = useState(16)
    const [proxyMinute, setProxyMinute] = useState(0)
    const [proxyLocation, setProxyLocation] = useState('')
    const [proxyTags, setProxyTags] = useState<ProposalPresetTagId[]>([])
    const [proxySendImmediately, setProxySendImmediately] = useState(true)
    const [creatingProxy, setCreatingProxy] = useState(false)

    const coachNameMap = new Map(coaches.map((c) => [c.id, c.full_name || 'コーチ']))
    const coachGenderMap = new Map(coaches.map((c) => [c.id, c.gender || null]))

    const loadProposals = async (leadId: string) => {
        setLoading(true)
        try {
            const [res, consultRes] = await Promise.all([
                getAdminLeadProposalsAction(leadId),
                getAdminLeadProposalConsultationDetailsAction(leadId),
            ])
            if (res.success) {
                const list = (res.proposals || []) as AdminProposalRow[]
                setProposals(list)
                const activeIds = list
                    .filter(
                        (p) =>
                            ['pending_admin', 'open'].includes(p.status) &&
                            new Date(p.expires_at).getTime() > Date.now()
                    )
                    .map((p) => p.id)
                setSelectedIds(activeIds)
            }
            if (consultRes.success) {
                setConsultationThread(consultRes.thread || [])
                setCoachComments(consultRes.coachComments || {})
                setPendingClaims(consultRes.pendingClaims || [])
            }
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        if (open && lead) {
            setAdminMessage(lead.proposal_admin_message || '')
            setProxyLocation(lead.lesson_location?.split(/[,、]/)[0]?.trim() || '')
            if (lead.assigned_coach_id) setProxyCoachId(lead.assigned_coach_id)
            setLastSelectUrl(null)
            setShowProxyForm(false)
            setReplyMessage('')
            loadProposals(lead.id)
        }
    }, [open, lead])

    if (!lead) return null

    const activeProposals = proposals.filter(
        (p) =>
            ['pending_admin', 'open'].includes(p.status) &&
            new Date(p.expires_at).getTime() > Date.now()
    )

    const toggleSelect = (id: string) => {
        setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
        )
    }

    const handleApproveAndSend = async () => {
        if (selectedIds.length === 0) {
            toast.error('お客様へ送信する候補枠を1件以上チェックしてください')
            return
        }
        setSending(true)
        try {
            const res = await adminApproveAndSendProposalsAction({
                leadId: lead.id,
                proposalIds: selectedIds,
                adminMessage: adminMessage.trim() || null,
            })
            if (res.success && 'sentVia' in res) {
                const viaLabel = res.sentVia === 'line' ? '公式LINE' : 'メール'
                toast.success(
                    `${res.sentSlotCount}件の候補日程を${viaLabel}でお客様へ送信しました！`
                )
                if (res.selectUrl) setLastSelectUrl(res.selectUrl)
                await loadProposals(lead.id)
                onUpdated()
            } else {
                toast.error(res.error || 'お客様への送信に失敗しました')
            }
        } finally {
            setSending(false)
        }
    }

    const handleConfirmOnBehalf = async (proposalId: string) => {
        if (confirmingId) return
        setConfirmingId(proposalId)
        try {
            const res = await adminConfirmProposalOnBehalfAction({
                leadId: lead.id,
                proposalId,
            })
            if (res.success) {
                toast.success('この候補枠で体験レッスンを確定しました！（確定通知・カレンダー同期・他枠解除完了）')
                onOpenChange(false)
                onUpdated()
            } else {
                toast.error(res.error || '代理確定に失敗しました')
            }
        } finally {
            setConfirmingId(null)
        }
    }

    const handleWithdraw = async (proposalId: string) => {
        if (withdrawingId) return
        setWithdrawingId(proposalId)
        try {
            const res = await adminWithdrawProposalAction(proposalId)
            if (res.success) {
                toast.success('候補枠を取り下げました（カレンダー仮押さえ削除済）')
                await loadProposals(lead.id)
                onUpdated()
            } else {
                toast.error(res.error || '取り下げに失敗しました')
            }
        } finally {
            setWithdrawingId(null)
        }
    }

    const handleCreateProxy = async () => {
        if (!proxyCoachId) {
            toast.error('担当候補コーチを選択してください')
            return
        }
        if (!proxyDateStr || !proxyLocation.trim()) {
            toast.error('日付と会場を入力してください')
            return
        }
        setCreatingProxy(true)
        try {
            const res = await adminCreateProxyScheduleProposalAction({
                leadId: lead.id,
                coachId: proxyCoachId,
                slots: [
                    {
                        dateStr: proxyDateStr,
                        startHour: proxyHour,
                        startMinute: proxyMinute,
                        location: proxyLocation.trim(),
                        isLocationProposal: true,
                        presetTags: proxyTags,
                    },
                ],
                sendImmediately: proxySendImmediately,
                adminMessage: adminMessage.trim() || null,
            })
            if (res.success) {
                toast.success(
                    proxySendImmediately
                        ? '候補枠を代理登録し、お客様へ送信しました！'
                        : '候補枠を代理登録しました（下の一覧からまとめて送信できます）'
                )
                if ('selectUrl' in res && res.selectUrl) {
                    setLastSelectUrl(res.selectUrl)
                }
                setShowProxyForm(false)
                await loadProposals(lead.id)
                onUpdated()
            } else {
                toast.error(res.error || '代理登録に失敗しました')
            }
        } finally {
            setCreatingProxy(false)
        }
    }

    const handleApproveClaim = async (coachId: string, coachName: string) => {
        if (approvingClaimCoachId) return
        setApprovingClaimCoachId(coachId)
        try {
            const res = await adminApproveConsultationClaimAction({
                leadId: lead.id,
                coachId,
            })
            if (res.success) {
                toast.success(
                    `${coachName} コーチを「日程相談中」の担当として承認しました！（コーチLINE案内送信済）`
                )
                onOpenChange(false)
                onUpdated()
            } else {
                toast.error(res.error || '立候補の承認に失敗しました')
            }
        } finally {
            setApprovingClaimCoachId(null)
        }
    }

    const handleSendConsultationReply = async () => {
        if (!replyMessage.trim() || sendingReply) return
        setSendingReply(true)
        try {
            const res = await adminSendLeadConsultationMessageAction({
                leadId: lead.id,
                message: replyMessage.trim(),
            })
            if (res.success) {
                toast.success('お客様へ日程相談メッセージを送信しました')
                setReplyMessage('')
                await loadProposals(lead.id)
                onUpdated()
            } else {
                toast.error(res.error || 'メッセージの送信に失敗しました')
            }
        } finally {
            setSendingReply(false)
        }
    }

    const isConsultationMode = lead.status === LEAD_CONSULTATION_STATUS

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="w-[calc(100vw-1.5rem)] max-w-2xl max-h-[90vh] overflow-y-auto bg-white p-5 sm:p-6 rounded-2xl">
                <DialogHeader>
                    <DialogTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
                        <Calendar className="h-5 w-5 text-sky-600 shrink-0" />
                        <span>日程提案・日程相談の管理（{lead.name} 様）</span>
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-500">
                        コーチからの提案枠確認・お客様送信、担当立候補の承認、およびWeb日程相談スレッドの確認・返信が行えます。
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2">
                    {/* アサイン状態バナー（日程相談中 vs 体験確定済） */}
                    {lead.assigned_coach_id &&
                        (isConsultationMode ? (
                            <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="space-y-0.5 text-indigo-950">
                                    <div className="font-bold flex items-center gap-1.5">
                                        <MessageCircle className="h-4 w-4 text-indigo-600 shrink-0" />
                                        <span>
                                            日程相談中（決済前・コーチLINE開示済）：
                                            {coachNameMap.get(lead.assigned_coach_id) || '担当コーチ'}{' '}
                                            コーチ
                                        </span>
                                    </div>
                                    <div className="text-[11px] text-indigo-800">
                                        お客様と日時・プールが決まり次第、「本確定（日時入力）」または下の提案枠「代理確定」で体験確定＆決済案内を送信できます。
                                    </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                    {onRequestFinalizeConsultation && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={() => {
                                                onOpenChange(false)
                                                onRequestFinalizeConsultation()
                                            }}
                                            className="h-8 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white gap-1"
                                        >
                                            <CalendarCheck className="h-3.5 w-3.5" />
                                            本確定（日時入力）
                                        </Button>
                                    )}
                                    {onRequestCancelAssignment && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => {
                                                onOpenChange(false)
                                                onRequestCancelAssignment()
                                            }}
                                            className="h-8 text-xs font-bold border-rose-300 text-rose-700 bg-white hover:bg-rose-50 gap-1"
                                        >
                                            解除
                                        </Button>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="space-y-0.5 text-emerald-950">
                                    <div className="font-bold flex items-center gap-1.5">
                                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                                        <span>
                                            担当確定済：
                                            {coachNameMap.get(lead.assigned_coach_id) || '担当コーチ'}{' '}
                                            コーチ
                                        </span>
                                    </div>
                                    <div className="text-[11px] text-emerald-800">
                                        日時：{lead.confirmed_datetime || '未設定'} ／ 会場：
                                        {lead.confirmed_location || '未設定'}
                                    </div>
                                </div>
                                {onRequestCancelAssignment && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => {
                                            onOpenChange(false)
                                            onRequestCancelAssignment()
                                        }}
                                        className="h-8 text-xs font-bold border-rose-300 text-rose-700 bg-white hover:bg-rose-50 shrink-0 gap-1"
                                    >
                                        <CalendarX2 className="h-3.5 w-3.5" />
                                        アサインを解除して再調整
                                    </Button>
                                )}
                            </div>
                        ))}

                    {/* 女性希望・指名あり案件でのコーチ担当立候補（承認待ち） */}
                    {!lead.assigned_coach_id && pendingClaims.length > 0 && (
                        <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-3.5 space-y-2.5 text-xs">
                            <div className="font-bold text-amber-950 flex items-center gap-1.5">
                                <Hand className="h-4 w-4 text-amber-700 shrink-0" />
                                <span>
                                    日程相談の担当立候補が届いています（{pendingClaims.length}名・承認待ち）
                                </span>
                            </div>
                            <div className="space-y-2">
                                {pendingClaims.map((claim) => (
                                    <div
                                        key={claim.coachId}
                                        className="rounded-lg bg-white border border-amber-200 p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                    >
                                        <div className="space-y-0.5">
                                            <div className="font-bold text-slate-900">
                                                {claim.coachName} コーチ
                                            </div>
                                            {claim.note && (
                                                <div className="text-[11px] text-slate-600">
                                                    補足：{claim.note}
                                                </div>
                                            )}
                                        </div>
                                        <Button
                                            type="button"
                                            size="sm"
                                            disabled={approvingClaimCoachId === claim.coachId}
                                            onClick={() =>
                                                handleApproveClaim(claim.coachId, claim.coachName)
                                            }
                                            className="h-8 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shrink-0 gap-1"
                                        >
                                            {approvingClaimCoachId === claim.coachId ? (
                                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            ) : (
                                                <UserCheck className="h-3.5 w-3.5" />
                                            )}
                                            承認して日程相談を開始
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* 案件の元条件サマリー */}
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1 text-slate-700">
                        <div>
                            <span className="font-semibold text-slate-500">エリア：</span>
                            {lead.area || '未設定'} ／{' '}
                            <span className="font-semibold text-slate-500">予定会場：</span>
                            {lead.lesson_location || '未設定'}
                        </div>
                        <div>
                            <span className="font-semibold text-slate-500">元希望日時：</span>
                            ① {lead.datetime1 || '未定'}
                            {lead.datetime2 ? ` / ② ${lead.datetime2}` : ''}
                            {lead.datetime3 ? ` / ③ ${lead.datetime3}` : ''}
                        </div>
                        {lead.available_times && (
                            <div className="whitespace-pre-wrap">
                                <span className="font-semibold text-slate-500">可能時間帯：</span>
                                {lead.available_times}
                            </div>
                        )}
                        {lead.proposal_mode === 'open_broadcast' && lead.proposal_status === 'collecting' && (
                            <div className="mt-1.5 rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-1.5 text-[11px] text-sky-900 space-y-0.5">
                                <div className="font-bold">
                                    全コーチ一斉募集中：{activeProposals.length} /{' '}
                                    {lead.proposal_auto_send_threshold || OPEN_BROADCAST_DEFAULT_THRESHOLD} 件
                                </div>
                                {lead.proposal_notify_after && (
                                    <div className="text-sky-800 tabular-nums">
                                        待機期限（自動送信予定）：{formatProposalDeadlineJst(lead.proposal_notify_after)}
                                    </div>
                                )}
                            </div>
                        )}
                        {lead.proposal_customer_replied_at && (
                            <div className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-1 text-[11px] font-bold text-emerald-800">
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                お客様から日程相談・返信あり（自動リマインド停止済）
                            </div>
                        )}
                    </div>

                    {/* 発行済みURLコピー欄 */}
                    {lastSelectUrl && (
                        <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                            <span className="text-sky-900 font-medium truncate">
                                お客様用選択URL：{lastSelectUrl}
                            </span>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs shrink-0 bg-white"
                                onClick={async () => {
                                    await navigator.clipboard.writeText(lastSelectUrl)
                                    toast.success('選択URLをコピーしました')
                                }}
                            >
                                <Copy className="h-3.5 w-3.5 mr-1" />
                                URLコピー
                            </Button>
                        </div>
                    )}

                    {/* 提案枠一覧 */}
                    <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold text-slate-800">
                                コーチからの有効な候補枠（{activeProposals.length}件）
                            </h3>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setShowProxyForm((prev) => !prev)}
                                className="h-8 text-xs border-sky-300 text-sky-800"
                            >
                                <Plus className="h-3.5 w-3.5 mr-1" />
                                {showProxyForm ? '代理登録を閉じる' : 'コーチ候補を代理登録'}
                            </Button>
                        </div>

                        {/* 管理者代理登録ミニフォーム */}
                        {showProxyForm && (
                            <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 space-y-3 text-xs">
                                <p className="font-bold text-sky-900">
                                    口頭・チャットで受け取ったコーチの空き枠を代理登録
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <Label className="text-xs">担当候補コーチ</Label>
                                        <Select
                                            value={proxyCoachId}
                                            onValueChange={setProxyCoachId}
                                        >
                                            <SelectTrigger className="h-9 bg-white text-xs">
                                                <SelectValue placeholder="コーチを選択" />
                                            </SelectTrigger>
                                            <SelectContent className="max-h-60">
                                                {coaches.map((c) => (
                                                    <SelectItem key={c.id} value={c.id}>
                                                        {c.full_name || '名称未設定'}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs">実施日</Label>
                                        <Input
                                            type="date"
                                            value={proxyDateStr}
                                            onChange={(e) => setProxyDateStr(e.target.value)}
                                            className="h-9 bg-white text-xs"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs">開始時刻</Label>
                                        <div className="flex items-center gap-1.5">
                                            <Select
                                                value={String(proxyHour)}
                                                onValueChange={(v) => setProxyHour(Number(v))}
                                            >
                                                <SelectTrigger className="h-9 bg-white text-xs">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent className="max-h-60">
                                                    {START_HOUR_OPTIONS.map((h) => (
                                                        <SelectItem key={h} value={String(h)}>
                                                            {String(h).padStart(2, '0')}時
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <span>:</span>
                                            <Select
                                                value={String(proxyMinute)}
                                                onValueChange={(v) => setProxyMinute(Number(v))}
                                            >
                                                <SelectTrigger className="h-9 bg-white text-xs">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent className="max-h-60">
                                                    {START_MINUTE_OPTIONS.map((m) => (
                                                        <SelectItem key={m} value={String(m)}>
                                                            {String(m).padStart(2, '0')}分
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs">会場（プール）</Label>
                                        <Input
                                            type="text"
                                            list="admin-proxy-facilities"
                                            value={proxyLocation}
                                            onChange={(e) => setProxyLocation(e.target.value)}
                                            placeholder="プール名を入力"
                                            className="h-9 bg-white text-xs"
                                        />
                                        <datalist id="admin-proxy-facilities">
                                            {facilities.map((f) => (
                                                <option key={f.id} value={f.name} />
                                            ))}
                                        </datalist>
                                    </div>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    {PROPOSAL_PRESET_TAGS.map((tag) => {
                                        const active = proxyTags.includes(tag.id)
                                        return (
                                            <button
                                                key={tag.id}
                                                type="button"
                                                onClick={() =>
                                                    setProxyTags((prev) =>
                                                        prev.includes(tag.id)
                                                            ? prev.filter((t) => t !== tag.id)
                                                            : [...prev, tag.id]
                                                    )
                                                }
                                                className={`text-[11px] px-2.5 py-1 rounded-full border ${
                                                    active
                                                        ? 'bg-slate-900 text-white border-slate-900'
                                                        : 'bg-white text-slate-600 border-slate-200'
                                                }`}
                                            >
                                                {tag.label}
                                            </button>
                                        )
                                    })}
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={proxySendImmediately}
                                            onChange={(e) =>
                                                setProxySendImmediately(e.target.checked)
                                            }
                                        />
                                        <span>登録と同時にそのままお客様へ送信する</span>
                                    </label>
                                    <Button
                                        type="button"
                                        size="sm"
                                        disabled={creatingProxy}
                                        onClick={handleCreateProxy}
                                        className="h-8 bg-sky-700 hover:bg-sky-800 text-white text-xs"
                                    >
                                        {creatingProxy ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                                        ) : null}
                                        {proxySendImmediately ? '代理登録して送信' : '代理登録のみ'}
                                    </Button>
                                </div>
                            </div>
                        )}

                        {loading ? (
                            <div className="py-8 text-center text-xs text-slate-400">
                                読み込み中...
                            </div>
                        ) : activeProposals.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-slate-200 py-6 px-4 text-center text-xs text-slate-500">
                                現在、有効な日程提案枠はありません。コーチからの提案を待つか、「コーチ候補を代理登録」から追加してください。
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {activeProposals.map((prop) => {
                                    const checked = selectedIds.includes(prop.id)
                                    const tagLabels = formatProposalPresetTagLabels(prop.preset_tags)
                                    return (
                                        <div
                                            key={prop.id}
                                            className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                                                checked
                                                    ? 'border-sky-300 bg-sky-50/30'
                                                    : 'border-slate-200 bg-white'
                                            }`}
                                        >
                                            <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => toggleSelect(prop.id)}
                                                    className="mt-1 h-4 w-4 accent-sky-600"
                                                />
                                                <div className="space-y-1 min-w-0 flex-1">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-bold text-slate-900 tabular-nums">
                                                            {prop.formatted_datetime}
                                                        </span>
                                                        <Badge
                                                            variant="outline"
                                                            className="bg-white text-slate-700 text-[10px]"
                                                        >
                                                            {coachNameMap.get(prop.coach_id) || 'コーチ'}
                                                        </Badge>
                                                        {(() => {
                                                            const g = prop.coach_gender || coachGenderMap.get(prop.coach_id)
                                                            if (g === 'female') {
                                                                return (
                                                                    <Badge
                                                                        variant="outline"
                                                                        className="bg-pink-50 text-pink-800 border-pink-200 text-[10px]"
                                                                    >
                                                                        女性
                                                                    </Badge>
                                                                )
                                                            }
                                                            if (g === 'male') {
                                                                return (
                                                                    <Badge
                                                                        variant="outline"
                                                                        className="bg-sky-50 text-sky-800 border-sky-200 text-[10px]"
                                                                    >
                                                                        男性
                                                                    </Badge>
                                                                )
                                                            }
                                                            return (
                                                                <Badge
                                                                    variant="outline"
                                                                    className="bg-slate-50 text-slate-500 border-slate-200 text-[10px]"
                                                                >
                                                                    性別未設定
                                                                </Badge>
                                                            )
                                                        })()}
                                                        <Badge
                                                            variant="outline"
                                                            className={
                                                                prop.status === 'pending_admin'
                                                                    ? 'bg-amber-50 text-amber-800 border-amber-200 text-[10px]'
                                                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]'
                                                            }
                                                        >
                                                            {prop.status === 'pending_admin'
                                                                ? '承認待ち'
                                                                : '顧客送信済'}
                                                        </Badge>
                                                    </div>
                                                    <div className="text-slate-600">
                                                        会場：{prop.location}
                                                    </div>
                                                    {coachComments[prop.id] && (
                                                        <div className="rounded-lg bg-indigo-50/70 border border-indigo-200/70 px-2.5 py-1 text-[11px] text-indigo-950">
                                                            💬 コーチ補足：{coachComments[prop.id]}
                                                        </div>
                                                    )}
                                                    {tagLabels.length > 0 && (
                                                        <div className="flex flex-wrap gap-1">
                                                            {tagLabels.map((lbl) => (
                                                                <span
                                                                    key={lbl}
                                                                    className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600"
                                                                >
                                                                    {lbl}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                    <div className="text-[11px] text-slate-400 flex items-center gap-1 tabular-nums">
                                                        <Clock className="h-3 w-3 shrink-0" />
                                                        <span>
                                                            期限：{formatProposalDeadlineJst(prop.expires_at)}
                                                        </span>
                                                    </div>
                                                </div>
                                            </label>

                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={confirmingId === prop.id}
                                                    onClick={() => handleConfirmOnBehalf(prop.id)}
                                                    className="h-8 text-[11px] font-bold border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 whitespace-nowrap"
                                                >
                                                    {confirmingId === prop.id ? (
                                                        <Loader2 className="h-3 w-3 animate-spin mr-1" />
                                                    ) : (
                                                        <UserCheck className="h-3 w-3 mr-1" />
                                                    )}
                                                    代理確定
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="ghost"
                                                    disabled={withdrawingId === prop.id}
                                                    onClick={() => handleWithdraw(prop.id)}
                                                    className="h-8 w-8 p-0 text-rose-600 hover:bg-rose-50"
                                                    aria-label="候補枠を取り下げ"
                                                >
                                                    {withdrawingId === prop.id ? (
                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                    ) : (
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    )}
                                                </Button>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </div>

                    {/* お客様への温かい添え文（任意）＋ 1タップ送信ボタン */}
                    {activeProposals.length > 0 && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                            <div className="space-y-1">
                                <Label htmlFor="admin-proposal-msg" className="text-xs font-bold">
                                    お客様へ添える個別メッセージ（任意・空欄なら丁寧な標準文面を自動適用）
                                </Label>
                                <Textarea
                                    id="admin-proposal-msg"
                                    rows={3}
                                    value={adminMessage}
                                    onChange={(e) => setAdminMessage(e.target.value)}
                                    placeholder="例：ご希望日の調整が難しく恐れ入ります。お子様の水慣れ指導が得意な担当コーチで下記の日程をご用意いたしました。"
                                    className="bg-white text-xs"
                                />
                            </div>
                            <Button
                                type="button"
                                disabled={sending || selectedIds.length === 0}
                                onClick={handleApproveAndSend}
                                className="w-full min-h-[44px] bg-sky-700 hover:bg-sky-800 text-white text-xs sm:text-sm font-bold"
                            >
                                {sending ? (
                                    <>
                                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                                        LINE / メール送信中...
                                    </>
                                ) : (
                                    <>
                                        <Send className="h-4 w-4 mr-2" />
                                        チェックした {selectedIds.length} 件の候補をお客様へ送信する
                                    </>
                                )}
                            </Button>
                        </div>
                    )}

                    {/* 日程相談スレッド（顧客のWeb追記・LINE転送・コーチ/事務局返信） */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3 text-xs">
                        <div className="font-bold text-slate-800 flex items-center gap-1.5">
                            <MessageCircle className="h-4 w-4 text-indigo-600 shrink-0" />
                            <span>日程相談メッセージ・条件追記履歴（{consultationThread.length}件）</span>
                        </div>

                        {consultationThread.length === 0 ? (
                            <p className="text-[11px] text-slate-500">
                                まだWeb日程相談メッセージはありません。下からお客様へ確認メッセージ（LINE/メール自動通知）を送ることができます。
                            </p>
                        ) : (
                            <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                                {consultationThread.map((item) => (
                                    <div
                                        key={item.id}
                                        className={`rounded-lg border p-2.5 space-y-1 ${
                                            item.senderRole === 'customer'
                                                ? 'bg-amber-50/70 border-amber-200'
                                                : 'bg-white border-slate-200'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                                            <span className="font-bold text-slate-800">
                                                {item.senderName ||
                                                    (item.senderRole === 'customer'
                                                        ? 'お客様'
                                                        : item.senderRole === 'admin'
                                                          ? '事務局'
                                                          : '担当コーチ')}
                                            </span>
                                            <span className="tabular-nums">
                                                {new Date(item.createdAt).toLocaleString('ja-JP')}
                                            </span>
                                        </div>
                                        {item.updatedAvailableTimes && (
                                            <div className="text-[11px] font-semibold text-amber-900">
                                                希望曜日・時間帯：{item.updatedAvailableTimes}
                                            </div>
                                        )}
                                        {item.message && (
                                            <p className="text-xs text-slate-700 whitespace-pre-wrap">
                                                {item.message}
                                            </p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}

                        {lead.status !== '体験確定' && lead.status !== 'キャンセル' && (
                            <div className="flex items-center gap-2 pt-1">
                                <Label htmlFor="admin-consult-reply" className="sr-only">
                                    お客様への日程相談メッセージ
                                </Label>
                                <Input
                                    id="admin-consult-reply"
                                    type="text"
                                    value={replyMessage}
                                    onChange={(e) => setReplyMessage(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                            e.preventDefault()
                                            handleSendConsultationReply()
                                        }
                                    }}
                                    placeholder="事務局からお客様へ日程確認メッセージを送信（LINE/メール）..."
                                    className="h-9 bg-white text-xs flex-1"
                                />
                                <Button
                                    type="button"
                                    size="sm"
                                    disabled={sendingReply || !replyMessage.trim()}
                                    onClick={handleSendConsultationReply}
                                    className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shrink-0 gap-1"
                                >
                                    {sendingReply ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                        <Send className="h-3.5 w-3.5" />
                                    )}
                                    送信
                                </Button>
                            </div>
                        )}
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    )
}

/**
 * 管理画面の設定タブ用：「日程逆提案・定期バッチ自動化設定」カード
 */
export function ProposalAutomationSettingsCard() {
    const [settings, setSettings] = useState<LeadProposalAutomationSettings>(
        DEFAULT_PROPOSAL_AUTOMATION_SETTINGS
    )
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        getProposalAutomationSettingsAction()
            .then((res) => {
                if (res.success && res.settings) {
                    setSettings(res.settings)
                }
            })
            .finally(() => setLoading(false))
    }, [])

    const handleSave = async () => {
        setSaving(true)
        try {
            const res = await saveProposalAutomationSettingsAction(settings)
            if (res.success) {
                toast.success('日程逆提案・定期バッチ自動化設定を保存しました')
            } else {
                toast.error(res.error || '設定の保存に失敗しました')
            }
        } finally {
            setSaving(false)
        }
    }

    if (loading) {
        return (
            <div className="bg-white p-6 rounded-lg border border-gray-200 text-xs text-slate-400">
                日程逆提案の自動化設定を読み込み中...
            </div>
        )
    }

    return (
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-xs space-y-5 max-w-2xl">
            <div className="flex items-start gap-2.5">
                <Settings2 className="h-5 w-5 text-sky-700 shrink-0 mt-0.5" />
                <div>
                    <h2 className="text-sm font-bold text-gray-950">
                        コーチ日程逆提案・定期バッチ自動化設定
                    </h2>
                    <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">
                        希望日程が少ない・未定の案件に対するコーチからの別日程提案、定期バッチ（15分間隔）の集約送信・リマインド・エスカレーション条件を設定します。
                    </p>
                </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                    <div className="text-xs font-bold text-slate-900">
                        コーチ提案の自動集約送信（品質ゲートをスキップ）
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                        OFF（推奨）の場合、コーチからの提案は管理画面の1タップ承認後にお客様へ送信されます。ONでも女性コーチ希望・指名案件は常に管理者承認が必須となります。
                    </p>
                </div>
                <Switch
                    checked={settings.autoSendEnabled}
                    onCheckedChange={(checked) =>
                        setSettings((prev) => ({ ...prev, autoSendEnabled: checked }))
                    }
                />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1">
                    <Label htmlFor="batch-delay-min" className="text-xs font-semibold">
                        自動送信時の集約待機時間（分）
                    </Label>
                    <Input
                        id="batch-delay-min"
                        type="number"
                        min={1}
                        max={180}
                        value={settings.batchDelayMinutes}
                        onChange={(e) =>
                            setSettings((prev) => ({
                                ...prev,
                                batchDelayMinutes: Number(e.target.value) || 15,
                            }))
                        }
                        className="h-9"
                    />
                </div>
                <div className="space-y-1">
                    <Label htmlFor="proposal-ttl-hours" className="text-xs font-semibold">
                        仮押さえ有効期限（時間）
                    </Label>
                    <Input
                        id="proposal-ttl-hours"
                        type="number"
                        min={6}
                        max={120}
                        value={settings.ttlHours}
                        onChange={(e) =>
                            setSettings((prev) => ({
                                ...prev,
                                ttlHours: Number(e.target.value) || 36,
                            }))
                        }
                        className="h-9"
                    />
                </div>
                <div className="space-y-1">
                    <Label htmlFor="proposal-reminder-hours" className="text-xs font-semibold">
                        未回答リマインド経過時間（時間・LINE返信時は自動停止）
                    </Label>
                    <Input
                        id="proposal-reminder-hours"
                        type="number"
                        min={6}
                        max={72}
                        value={settings.reminderHours}
                        onChange={(e) =>
                            setSettings((prev) => ({
                                ...prev,
                                reminderHours: Number(e.target.value) || 24,
                            }))
                        }
                        className="h-9"
                    />
                </div>
                <div className="space-y-1">
                    <Label htmlFor="proposal-escalate-hours" className="text-xs font-semibold">
                        提案0件時の管理者エスカレーション時間（時間）
                    </Label>
                    <Input
                        id="proposal-escalate-hours"
                        type="number"
                        min={6}
                        max={72}
                        value={settings.noOfferEscalateHours}
                        onChange={(e) =>
                            setSettings((prev) => ({
                                ...prev,
                                noOfferEscalateHours: Number(e.target.value) || 24,
                            }))
                        }
                        className="h-9"
                    />
                </div>
            </div>

            <div className="flex justify-end">
                <Button
                    type="button"
                    disabled={saving}
                    onClick={handleSave}
                    className="h-9 px-6 text-xs font-semibold"
                >
                    {saving ? '保存中...' : '自動化設定を保存'}
                </Button>
            </div>
        </div>
    )
}

interface OpenProposalBroadcastDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    lead: AdminLeadMinimal | null
    facilities: Array<{ id: string; name: string }>
    onStarted: () => void
}

/**
 * 管理者向け：日程未定の体験申込について会場を決定し、全アクティブコーチへ日程提案募集を一斉送信するモーダル
 */
export function OpenProposalBroadcastDialog({
    open,
    onOpenChange,
    lead,
    facilities,
    onStarted,
}: OpenProposalBroadcastDialogProps) {
    const [location, setLocation] = useState('')
    const [is90Min, setIs90Min] = useState(false)
    const [waitHours, setWaitHours] = useState(OPEN_BROADCAST_DEFAULT_WAIT_HOURS)
    const [threshold, setThreshold] = useState(OPEN_BROADCAST_DEFAULT_THRESHOLD)
    const [submitting, setSubmitting] = useState(false)

    const facilityNames = facilities.map((f) => f.name.trim())

    useEffect(() => {
        if (open && lead) {
            const suggested =
                lead.lesson_location?.trim() ||
                suggestCandidateLocations(lead.area, facilityNames) ||
                ''
            setLocation(suggested)
            setIs90Min(isNinetyMinuteLead(lead.notes))
            setWaitHours(lead.proposal_wait_hours || OPEN_BROADCAST_DEFAULT_WAIT_HOURS)
            setThreshold(lead.proposal_auto_send_threshold || OPEN_BROADCAST_DEFAULT_THRESHOLD)
        }
    }, [open, lead])

    if (!lead) return null

    const suggestedChips = (
        suggestCandidateLocations(lead.area, facilityNames) || ''
    )
        .split(/[,、\/／]+/)
        .map((s) => s.trim())
        .filter(Boolean)

    const handleSubmit = async () => {
        if (!location.trim()) {
            toast.error('レッスン会場（プール）を決定・入力してください')
            return
        }
        setSubmitting(true)
        try {
            const durationMinutes: LessonDurationMinutes = is90Min ? 90 : 60
            const res = await adminStartOpenProposalBroadcastAction({
                leadId: lead.id,
                location: location.trim(),
                durationMinutes,
                waitHours,
                threshold,
            })

            if (res.success && 'location' in res) {
                toast.success(
                    `会場「${res.location}」で全コーチ（${res.sentCount} / ${res.totalActiveCoaches}名）へ日程提案募集を送信しました！`
                )
                onOpenChange(false)
                onStarted()
            } else {
                toast.error(res.error || '全コーチへの募集送信に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="w-[calc(100vw-1.5rem)] max-w-lg max-h-[90vh] overflow-y-auto bg-white p-5 sm:p-6 rounded-2xl">
                <DialogHeader>
                    <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                        予定会場を設定して全コーチへ日程提案募集
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-500 leading-relaxed">
                        {lead.name} 様の予定会場を提案し、全アクティブコーチへ日程提案を募集します。最大{waitHours}時間待機し、候補が{threshold}件集まり次第すぐにお客様へ自動提案します（コーチ名非公開・男女明記）。
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2 text-xs">
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1 text-slate-700">
                        <div>
                            <span className="font-semibold text-slate-500">希望エリア：</span>
                            {lead.area || '未設定'}
                        </div>
                        <div>
                            <span className="font-semibold text-slate-500">希望日時：</span>
                            {lead.datetime1 || '未定'}
                        </div>
                        {lead.available_times && (
                            <div className="whitespace-pre-wrap">
                                <span className="font-semibold text-slate-500">可能時間帯：</span>
                                {lead.available_times}
                            </div>
                        )}
                        {lead.notes && (
                            <div className="whitespace-pre-wrap">
                                <span className="font-semibold text-slate-500">備考：</span>
                                {lead.notes}
                            </div>
                        )}
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="broadcast-location" className="text-xs font-bold text-slate-800">
                            予定会場（プール） *
                        </Label>
                        {suggestedChips.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                                {suggestedChips.map((chip) => (
                                    <button
                                        key={chip}
                                        type="button"
                                        onClick={() => setLocation(chip)}
                                        className={`px-2.5 py-1 rounded-full border text-[11px] font-medium ${
                                            location === chip
                                                ? 'bg-sky-700 text-white border-sky-700 font-bold'
                                                : 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100'
                                        }`}
                                    >
                                        推奨：{chip}
                                    </button>
                                ))}
                            </div>
                        )}
                        <Input
                            id="broadcast-location"
                            type="text"
                            list="broadcast-facilities-list"
                            value={location}
                            onChange={(e) => setLocation(e.target.value)}
                            placeholder="プール名を選択または入力"
                            className="h-11 bg-white text-sm"
                        />
                        <datalist id="broadcast-facilities-list">
                            {facilities.map((f) => (
                                <option key={f.id} value={f.name} />
                            ))}
                        </datalist>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <Label htmlFor="broadcast-wait-hours" className="text-xs font-semibold">
                                最大待機時間（時間）
                            </Label>
                            <Input
                                id="broadcast-wait-hours"
                                type="number"
                                min={1}
                                max={168}
                                value={waitHours}
                                onChange={(e) =>
                                    setWaitHours(
                                        Math.min(168, Math.max(1, Number(e.target.value) || 48))
                                    )
                                }
                                className="h-10 bg-white"
                            />
                            <p className="text-[10px] text-slate-400">既定 48時間（2日間）</p>
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="broadcast-threshold" className="text-xs font-semibold">
                                即自動送信の件数（しきい値）
                            </Label>
                            <Input
                                id="broadcast-threshold"
                                type="number"
                                min={1}
                                max={20}
                                value={threshold}
                                onChange={(e) =>
                                    setThreshold(
                                        Math.min(20, Math.max(1, Number(e.target.value) || 3))
                                    )
                                }
                                className="h-10 bg-white"
                            />
                            <p className="text-[10px] text-slate-400">既定 3件集まり次第すぐ送信</p>
                        </div>
                    </div>

                    <label className="flex items-center gap-2 text-xs font-medium text-amber-800 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            className="h-4 w-4 accent-amber-600"
                            checked={is90Min}
                            onChange={(e) => setIs90Min(e.target.checked)}
                        />
                        <span>90分体験レッスンとして募集する</span>
                    </label>

                    <Button
                        type="button"
                        disabled={submitting || !location.trim()}
                        onClick={handleSubmit}
                        className="w-full min-h-[46px] bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold"
                    >
                        {submitting ? (
                            <>
                                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                                全コーチへ送信中...
                            </>
                        ) : (
                            <>
                                <Send className="h-4 w-4 mr-2" />
                                この予定会場で全コーチへ募集を送信
                            </>
                        )}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    )
}
