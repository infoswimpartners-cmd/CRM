'use client'

import { useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
    AlertTriangle,
    Bookmark,
    Calendar,
    CalendarPlus,
    Car,
    Check,
    CheckCheck,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Copy,
    ExternalLink,
    FileText,
    Hand,
    Loader2,
    MapPin,
    MessageCircle,
    RefreshCw,
    Sparkles,
    Unlink,
    UserCheck,
    Users,
    XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { CoachNotificationRecord, CoachNotificationType } from '@/lib/coach-notification-store'
import type { AssignedPaymentStatus } from '@/lib/coach-leads'

export type CoachBoardTab = 'notifications' | 'assigned' | 'open'

export interface BoardAssignedScheduleView {
    id: string
    rangeLabel: string
    billingStatus: string | null
    isReported: boolean
    attendanceType: string | null
    calendarIcsUrl: string
    googleCalendarTemplateUrl: string | null
    reportUrl: string
    studentUrl: string | null
}

export interface BoardAssignedLeadView {
    id: string
    name: string
    fullNameKana: string | null
    gender: string | null
    ageLabel: string | null
    area: string | null
    isConsultationMode: boolean
    availableTimes: string | null
    confirmedDatetime: string | null
    confirmedLocation: string | null
    isLocationProposal: boolean
    proposalNote: string | null
    skillLevel: string | null
    concern: string | null
    sanitizedNotes: string | null
    secondStudentName: string | null
    secondStudentGender: string | null
    secondStudentAgeLabel: string | null
    paymentStatus: AssignedPaymentStatus
    isAllReported: boolean
    quickCaseUrl: string
    quickFinalizeUrl: string
    quickConsultUrl: string
    schedules: BoardAssignedScheduleView[]
}

export interface BoardOpenLeadView {
    id: string
    displayName: string
    gender: string | null
    ageLabel: string | null
    area: string | null
    lessonLocation: string | null
    candidateLocations: string[]
    datetime1: string | null
    datetime2: string | null
    datetime3: string | null
    availableTimes: string | null
    skillLevel: string | null
    isNinetyMinutes: boolean
    isUndecidedSchedule: boolean
    requiresConsultationApproval: boolean
    hasSecondStudent: boolean
    isAreaMatched: boolean
    matchReasons: string[]
    isFlexibleLocation: boolean
    activeProposalCount: number
    quickAssignUrl: string
    quickConsultClaimUrl: string
    quickProposeUrl: string
}

export interface CoachPortalFreeBoardClientProps {
    boardToken: string
    boardUrl: string
    coachName: string
    initialTab: CoachBoardTab
    initialNotifications: Array<
        CoachNotificationRecord & {
            resolvedQuickUrl: string | null
        }
    >
    assignedLeads: BoardAssignedLeadView[]
    openLeads: BoardOpenLeadView[]
    matchingOpenCount: number
    initialPersonalLine: {
        lineUserId: string
        displayName?: string | null
        linkedAt: string
    } | null
    initialIcalUrls: {
        httpsUrl: string
        webcalUrl: string
    } | null
}

type NotificationFilter =
    | 'all'
    | 'unread'
    | 'consultation'
    | 'confirmed'
    | 'cancelled'
    | 'recruiting'

const CANCEL_REASON_PRESETS = [
    '急用・体調不良のため担当できなくなった',
    '施設（プール）の利用制限・休館が判明したため',
    '既存スケジュールとの重複が判明したため',
    'お客様から別日程・再調整のご相談があったため',
] as const

function formatJstTimestamp(iso: string | null | undefined): string {
    if (!iso) return '-'
    const d = new Date(iso)
    if (isNaN(d.getTime())) return '-'
    return new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(d)
}

function getNotificationTypeMeta(type: CoachNotificationType): {
    label: string
    badgeClass: string
    borderClass: string
} {
    switch (type) {
        case 'assignment_confirmed':
        case 'student_coach_assigned':
            return {
                label: 'アサイン確定',
                badgeClass: 'bg-emerald-600 text-white hover:bg-emerald-600',
                borderClass: 'border-emerald-200',
            }
        case 'consultation_assigned':
            return {
                label: '担当決定・日程相談中',
                badgeClass: 'bg-indigo-600 text-white hover:bg-indigo-600',
                borderClass: 'border-indigo-200',
            }
        case 'consultation_claim_requested':
            return {
                label: '日程相談・立候補中',
                badgeClass: 'bg-indigo-500 text-white hover:bg-indigo-500',
                borderClass: 'border-indigo-200',
            }
        case 'consultation_customer_message':
        case 'lead_conditions_updated':
            return {
                label: type === 'consultation_customer_message' ? 'お客様から相談返信' : '希望条件の更新',
                badgeClass: 'bg-amber-600 text-white hover:bg-amber-600',
                borderClass: 'border-amber-200',
            }
        case 'consultation_stalled_reminder':
            return {
                label: '日程相談リマインド',
                badgeClass: 'bg-amber-700 text-white hover:bg-amber-700',
                borderClass: 'border-amber-300',
            }
        case 'assignment_cancelled':
        case 'assignment_reassigned_away':
        case 'student_coach_unassigned':
            return {
                label: type === 'assignment_reassigned_away' ? '担当変更・解除' : 'アサイン解除',
                badgeClass: 'bg-rose-600 text-white hover:bg-rose-600',
                borderClass: 'border-rose-200',
            }
        case 'lead_recruiting':
            return {
                label: '新規案件募集',
                badgeClass: 'bg-sky-600 text-white hover:bg-sky-600',
                borderClass: 'border-sky-200',
            }
        case 'proposal_hold_released':
        default:
            return {
                label: '仮押さえ解除',
                badgeClass: 'bg-slate-600 text-white hover:bg-slate-600',
                borderClass: 'border-slate-200',
            }
    }
}

function getPaymentLabel(status: AssignedPaymentStatus): { label: string; className: string } {
    switch (status) {
        case 'paid':
            return {
                label: '体験料:決済済',
                className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
            }
        case 'partial':
            return {
                label: '一部決済待ち',
                className: 'bg-amber-50 text-amber-800 border-amber-200',
            }
        case 'awaiting_payment':
            return {
                label: '体験料:未決済',
                className: 'bg-rose-50 text-rose-800 border-rose-200',
            }
        default:
            return {
                label: '枠確認中',
                className: 'bg-slate-100 text-slate-600 border-slate-200',
            }
    }
}

export function CoachPortalFreeBoardClient({
    boardToken,
    boardUrl,
    coachName,
    initialTab,
    initialNotifications,
    assignedLeads,
    openLeads,
    matchingOpenCount,
    initialPersonalLine,
    initialIcalUrls,
}: CoachPortalFreeBoardClientProps) {
    const router = useRouter()
    const [isRefreshing, startTransition] = useTransition()

    const [activeTab, setActiveTab] = useState<CoachBoardTab>(initialTab)
    const [notifications, setNotifications] = useState(initialNotifications)
    const [notifFilter, setNotifFilter] = useState<NotificationFilter>('all')
    const [expandedNotifIds, setExpandedNotifIds] = useState<Set<string>>(() => new Set())
    const [markingId, setMarkingId] = useState<string | null>(null)
    const [markingAll, setMarkingAll] = useState<boolean>(false)

    const [openLeadsFilter, setOpenLeadsFilter] = useState<'matched' | 'all'>(
        matchingOpenCount > 0 ? 'matched' : 'all'
    )

    // 個人LINE通知連携ステート
    const [personalLine, setPersonalLine] = useState(initialPersonalLine)
    const [lineLinkDraft, setLineLinkDraft] = useState<{
        code: string
        expiresAt: string
        lineDeepLinkUrl: string
    } | null>(null)
    const [lineLoading, setLineLoading] = useState<boolean>(false)

    // iCal カレンダー同期ステート
    const [icalUrls, setIcalUrls] = useState(initialIcalUrls)
    const [icalPanelOpen, setIcalPanelOpen] = useState<boolean>(false)
    const [icalLoading, setIcalLoading] = useState<boolean>(false)

    // キャンセル確認用ネイティブ <dialog>
    const cancelDialogRef = useRef<HTMLDialogElement | null>(null)
    const [cancelTargetLead, setCancelTargetLead] = useState<BoardAssignedLeadView | null>(null)
    const [cancelReason, setCancelReason] = useState<string>('')
    const [cancelSubmitting, setCancelSubmitting] = useState<boolean>(false)
    const [cancelledLeadIds, setCancelledLeadIds] = useState<Set<string>>(() => new Set())

    const unreadCount = useMemo(
        () => notifications.filter((n) => !n.readAt).length,
        [notifications]
    )

    const filteredNotifications = useMemo(() => {
        return notifications.filter((n) => {
            if (notifFilter === 'unread') return !n.readAt
            if (notifFilter === 'consultation') {
                return (
                    n.type === 'consultation_assigned' ||
                    n.type === 'consultation_claim_requested' ||
                    n.type === 'consultation_customer_message' ||
                    n.type === 'lead_conditions_updated' ||
                    n.type === 'consultation_stalled_reminder'
                )
            }
            if (notifFilter === 'confirmed') {
                return n.type === 'assignment_confirmed' || n.type === 'student_coach_assigned'
            }
            if (notifFilter === 'cancelled') {
                return (
                    n.type === 'assignment_cancelled' ||
                    n.type === 'assignment_reassigned_away' ||
                    n.type === 'student_coach_unassigned'
                )
            }
            if (notifFilter === 'recruiting') return n.type === 'lead_recruiting'
            return true
        })
    }, [notifications, notifFilter])

    const visibleAssignedLeads = useMemo(
        () => assignedLeads.filter((l) => !cancelledLeadIds.has(l.id)),
        [assignedLeads, cancelledLeadIds]
    )

    const filteredOpenLeads = useMemo(() => {
        if (openLeadsFilter === 'matched') {
            return openLeads.filter((l) => l.isAreaMatched)
        }
        return openLeads
    }, [openLeads, openLeadsFilter])

    const copyText = async (text: string, successMessage: string) => {
        try {
            await navigator.clipboard.writeText(text)
            toast.success(successMessage)
        } catch {
            toast.error('コピーに失敗しました。URLを長押ししてコピーしてください。')
        }
    }

    const handleMarkRead = async (notificationId: string) => {
        setMarkingId(notificationId)
        try {
            const res = await fetch('/api/proposals/coach-board-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token: boardToken,
                    action: 'mark_read',
                    notificationId,
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                const nowIso = new Date().toISOString()
                setNotifications((prev) =>
                    prev.map((n) => (n.id === notificationId ? { ...n, readAt: nowIso } : n))
                )
                toast.success('通知を確認済みにしました')
            } else {
                toast.error(data.error || '既読更新に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setMarkingId(null)
        }
    }

    const handleMarkAllRead = async () => {
        if (unreadCount === 0 || markingAll) return
        setMarkingAll(true)
        try {
            const res = await fetch('/api/proposals/coach-board-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token: boardToken,
                    action: 'mark_all_read',
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                const nowIso = new Date().toISOString()
                setNotifications((prev) =>
                    prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso }))
                )
                toast.success('すべての通知を既読にしました')
            } else {
                toast.error(data.error || '一括既読に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setMarkingAll(false)
        }
    }

    const handleCreateLineLink = async () => {
        setLineLoading(true)
        try {
            const res = await fetch('/api/proposals/coach-board-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token: boardToken,
                    action: 'create_line_link',
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                setLineLinkDraft({
                    code: data.code,
                    expiresAt: data.expiresAt,
                    lineDeepLinkUrl: data.lineDeepLinkUrl,
                })
            } else {
                toast.error(data.error || 'LINE連携コードの発行に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setLineLoading(false)
        }
    }

    const handleCheckLineLink = async () => {
        setLineLoading(true)
        try {
            const res = await fetch('/api/proposals/coach-board-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token: boardToken,
                    action: 'check_line_link',
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                if (data.personalLine) {
                    setPersonalLine(data.personalLine)
                    setLineLinkDraft(null)
                    toast.success('個人LINE通知の連携が確認できました！')
                } else {
                    toast.info(
                        'まだ連携メッセージが確認できていません。LINEで送信後にもう一度お試しください。'
                    )
                }
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setLineLoading(false)
        }
    }

    const handleUnlinkLine = async () => {
        setLineLoading(true)
        try {
            const res = await fetch('/api/proposals/coach-board-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token: boardToken,
                    action: 'unlink_line',
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                setPersonalLine(null)
                toast.success('個人LINE通知の連携を解除しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setLineLoading(false)
        }
    }

    const handleToggleIcalPanel = async () => {
        if (icalPanelOpen) {
            setIcalPanelOpen(false)
            return
        }
        setIcalPanelOpen(true)
        if (icalUrls) return
        setIcalLoading(true)
        try {
            const res = await fetch('/api/proposals/coach-board-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token: boardToken,
                    action: 'get_or_create_ical_url',
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                setIcalUrls({
                    httpsUrl: data.httpsUrl,
                    webcalUrl: data.webcalUrl,
                })
            } else {
                toast.error(data.error || 'カレンダー購読URLの取得に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setIcalLoading(false)
        }
    }

    const openCancelDialogForLead = (lead: BoardAssignedLeadView) => {
        setCancelTargetLead(lead)
        setCancelReason('')
        if (cancelDialogRef.current && !cancelDialogRef.current.open) {
            cancelDialogRef.current.returnValue = ''
            cancelDialogRef.current.showModal()
        }
    }

    const closeCancelDialog = () => {
        if (cancelDialogRef.current && cancelDialogRef.current.open) {
            cancelDialogRef.current.returnValue = ''
            cancelDialogRef.current.close()
        }
        setCancelTargetLead(null)
    }

    const handleConfirmCancelAssignment = async () => {
        if (!cancelTargetLead || !cancelReason.trim()) {
            toast.error('キャンセル理由を入力または選択してください')
            return
        }
        setCancelSubmitting(true)
        try {
            const res = await fetch('/api/proposals/coach-board-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token: boardToken,
                    action: 'cancel_assignment',
                    leadId: cancelTargetLead.id,
                    reason: cancelReason.trim(),
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                const targetId = cancelTargetLead.id
                setCancelledLeadIds((prev) => new Set(prev).add(targetId))
                closeCancelDialog()
                toast.success('担当を解除し、本部へ通知しました')
                startTransition(() => {
                    router.refresh()
                })
            } else {
                toast.error(data.error || '解除処理に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setCancelSubmitting(false)
        }
    }

    const toggleExpandNotif = (id: string) => {
        setExpandedNotifIds((prev) => {
            const next = new Set(prev)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            return next
        })
    }

    return (
        <div className="space-y-4">
            {/* ポータルレス確認手段ユーティリティバー */}
            <Card className="border-slate-200/90 bg-white shadow-xs overflow-hidden">
                <CardContent className="p-3.5 sm:p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900">
                                {coachName} 様専用・ログイン不要ボード
                            </p>
                            <p className="text-[11px] text-slate-500">
                                ホーム画面追加やブックマークで、いつでも通知・担当案件を確認できます
                            </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                    copyText(
                                        boardUrl,
                                        'このボードのブックマーク用URLをコピーしました'
                                    )
                                }
                                className="min-h-[40px] text-xs font-semibold"
                            >
                                <Bookmark className="h-3.5 w-3.5 mr-1 shrink-0" />
                                URL保存
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                aria-label="最新情報に更新"
                                disabled={isRefreshing}
                                onClick={() => startTransition(() => router.refresh())}
                                className="h-10 w-10 min-h-[40px] min-w-[40px]"
                            >
                                <RefreshCw
                                    className={`h-4 w-4 text-slate-600 ${
                                        isRefreshing ? 'animate-spin' : ''
                                    }`}
                                />
                            </Button>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-slate-100">
                        {personalLine ? (
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0 text-xs text-emerald-900">
                                    <MessageCircle className="h-4 w-4 text-emerald-600 shrink-0" />
                                    <div className="min-w-0">
                                        <div className="font-bold truncate">
                                            個人LINE通知：連携中
                                        </div>
                                        {personalLine.displayName && (
                                            <div className="text-[11px] text-emerald-700 truncate">
                                                {personalLine.displayName}
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={lineLoading}
                                    onClick={handleUnlinkLine}
                                    className="h-9 text-[11px] text-slate-600 hover:text-rose-700 shrink-0"
                                >
                                    <Unlink className="h-3.5 w-3.5 mr-1" />
                                    解除
                                </Button>
                            </div>
                        ) : (
                            <Button
                                type="button"
                                variant="outline"
                                disabled={lineLoading}
                                onClick={handleCreateLineLink}
                                className="min-h-[44px] justify-start border-emerald-300 bg-emerald-50/60 text-emerald-900 hover:bg-emerald-100/70 text-xs font-bold"
                            >
                                {lineLoading ? (
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin shrink-0" />
                                ) : (
                                    <MessageCircle className="h-4 w-4 mr-2 text-emerald-600 shrink-0" />
                                )}
                                個人LINEで案件・確定通知を受け取る
                            </Button>
                        )}

                        <Button
                            type="button"
                            variant="outline"
                            onClick={handleToggleIcalPanel}
                            className="min-h-[44px] justify-between border-sky-200 bg-sky-50/50 text-sky-900 hover:bg-sky-100/60 text-xs font-bold"
                        >
                            <span className="flex items-center">
                                <Calendar className="h-4 w-4 mr-2 text-sky-600 shrink-0" />
                                カレンダー自動同期（iCal購読）
                            </span>
                            {icalPanelOpen ? (
                                <ChevronUp className="h-4 w-4 shrink-0" />
                            ) : (
                                <ChevronDown className="h-4 w-4 shrink-0" />
                            )}
                        </Button>
                    </div>

                    {lineLinkDraft && !personalLine && (
                        <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3.5 space-y-2.5 text-xs text-emerald-950">
                            <p className="font-bold">
                                1タップであなたの個人LINEへ案件・確定・キャンセル通知が届くようになります
                            </p>
                            <div className="flex flex-col sm:flex-row gap-2">
                                <Button
                                    asChild
                                    className="min-h-[44px] bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-bold flex-1"
                                >
                                    <a
                                        href={lineLinkDraft.lineDeepLinkUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        <ExternalLink className="h-4 w-4 mr-1.5 shrink-0" />
                                        LINEを開いて連携メッセージを送信
                                    </a>
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={lineLoading}
                                    onClick={handleCheckLineLink}
                                    className="min-h-[44px] bg-white border-emerald-300 text-emerald-900 text-xs font-semibold"
                                >
                                    連携完了を確認
                                </Button>
                            </div>
                            <div className="flex items-center justify-between gap-2 rounded-lg bg-white border border-emerald-200 px-2.5 py-1.5">
                                <code className="text-[11px] font-mono text-slate-800 truncate">
                                    コーチ通知連携:{lineLinkDraft.code}
                                </code>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                        copyText(
                                            `コーチ通知連携:${lineLinkDraft.code}`,
                                            '連携メッセージをコピーしました。公式LINEのトークへ貼り付けて送信してください'
                                        )
                                    }
                                    className="h-8 text-[11px] font-semibold shrink-0"
                                >
                                    <Copy className="h-3.5 w-3.5 mr-1" />
                                    コピー
                                </Button>
                            </div>
                        </div>
                    )}

                    {icalPanelOpen && (
                        <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 space-y-2.5 text-xs text-sky-950">
                            <p className="leading-relaxed">
                                iPhone標準カレンダーやGoogleカレンダーに登録すると、アサイン確定・キャンセルが自動でカレンダーに反映されます（ログイン不要）。
                            </p>
                            {icalLoading ? (
                                <div className="flex items-center gap-2 text-sky-700 py-1">
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    購読URLを準備中...
                                </div>
                            ) : icalUrls ? (
                                <div className="flex flex-col sm:flex-row gap-2">
                                    <Button
                                        asChild
                                        className="min-h-[44px] bg-sky-600 text-white hover:bg-sky-700 text-xs font-bold flex-1"
                                    >
                                        <a href={icalUrls.webcalUrl}>
                                            <CalendarPlus className="h-4 w-4 mr-1.5 shrink-0" />
                                            カレンダーアプリで自動購読する
                                        </a>
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() =>
                                            copyText(
                                                icalUrls.httpsUrl,
                                                'iCal購読URLをコピーしました（Googleカレンダーの「URLで追加」に貼り付けられます）'
                                            )
                                        }
                                        className="min-h-[44px] bg-white border-sky-200 text-sky-900 text-xs font-semibold"
                                    >
                                        <Copy className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                        購読URLをコピー
                                    </Button>
                                </div>
                            ) : null}
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* メイン 3タブ切替 */}
            <div
                role="tablist"
                aria-label="通知と案件の表示切り替え"
                className="flex overflow-x-auto bg-white rounded-xl border border-slate-200 p-1 gap-1"
            >
                <button
                    type="button"
                    role="tab"
                    id="board-tab-notifications"
                    aria-selected={activeTab === 'notifications'}
                    onClick={() => setActiveTab('notifications')}
                    className={`flex-1 min-w-[112px] min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap relative transition-colors ${
                        activeTab === 'notifications'
                            ? 'bg-slate-900 text-white after:content-[""] after:absolute after:inset-x-3 after:bottom-1 after:border-b-2 after:border-sky-400'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                >
                    <span>通知履歴</span>
                    <span
                        className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums ${
                            unreadCount > 0
                                ? 'bg-rose-600 text-white'
                                : activeTab === 'notifications'
                                  ? 'bg-slate-700 text-white'
                                  : 'bg-slate-200 text-slate-700'
                        }`}
                    >
                        {unreadCount}
                    </span>
                </button>

                <button
                    type="button"
                    role="tab"
                    id="board-tab-assigned"
                    aria-selected={activeTab === 'assigned'}
                    onClick={() => setActiveTab('assigned')}
                    className={`flex-1 min-w-[112px] min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap relative transition-colors ${
                        activeTab === 'assigned'
                            ? 'bg-slate-900 text-white after:content-[""] after:absolute after:inset-x-3 after:bottom-1 after:border-b-2 after:border-emerald-400'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                >
                    <span>担当中</span>
                    <span
                        className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums ${
                            activeTab === 'assigned'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-200 text-slate-700'
                        }`}
                    >
                        {visibleAssignedLeads.length}
                    </span>
                </button>

                <button
                    type="button"
                    role="tab"
                    id="board-tab-open"
                    aria-selected={activeTab === 'open'}
                    onClick={() => setActiveTab('open')}
                    className={`flex-1 min-w-[112px] min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap relative transition-colors ${
                        activeTab === 'open'
                            ? 'bg-slate-900 text-white after:content-[""] after:absolute after:inset-x-3 after:bottom-1 after:border-b-2 after:border-sky-400'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                >
                    <span>募集中</span>
                    <span
                        className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums ${
                            activeTab === 'open'
                                ? 'bg-sky-600 text-white'
                                : 'bg-slate-200 text-slate-700'
                        }`}
                    >
                        {openLeads.length}
                    </span>
                </button>
            </div>

            {/* =========================================================
                タブ1: 通知履歴 (notifications)
               ========================================================= */}
            {activeTab === 'notifications' && (
                <div role="tabpanel" aria-labelledby="board-tab-notifications">
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                                {(
                                    [
                                        { id: 'all', label: 'すべて' },
                                        { id: 'unread', label: `未読 (${unreadCount})` },
                                        { id: 'consultation', label: '日程相談・返信' },
                                        { id: 'confirmed', label: 'アサイン確定' },
                                        { id: 'cancelled', label: 'キャンセル・解除' },
                                        { id: 'recruiting', label: '新規案件' },
                                    ] as Array<{ id: NotificationFilter; label: string }>
                                ).map((chip) => (
                                    <button
                                        key={chip.id}
                                        type="button"
                                        onClick={() => setNotifFilter(chip.id)}
                                        className={`min-h-[38px] px-3 rounded-full text-xs font-semibold border whitespace-nowrap transition-colors ${
                                            notifFilter === chip.id
                                                ? 'bg-slate-900 text-white border-slate-900'
                                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                        }`}
                                    >
                                        {chip.label}
                                    </button>
                                ))}
                            </div>

                            {unreadCount > 0 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={markingAll}
                                    onClick={handleMarkAllRead}
                                    className="min-h-[38px] bg-white text-xs font-semibold"
                                >
                                    {markingAll ? (
                                        <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                                    ) : (
                                        <CheckCheck className="h-3.5 w-3.5 mr-1" />
                                    )}
                                    すべて既読にする
                                </Button>
                            )}
                        </div>

                        {filteredNotifications.length === 0 ? (
                            <Card className="border-slate-200">
                                <CardContent className="py-10 text-center text-xs sm:text-sm text-slate-500">
                                    該当する通知はありません。アサイン確定・日程相談・解除・新規案件案内が届くとここに即時表示されます。
                                </CardContent>
                            </Card>
                        ) : (
                            <div className="space-y-3">
                                {filteredNotifications.map((notif) => {
                                    const meta = getNotificationTypeMeta(notif.type)
                                    const isUnread = !notif.readAt
                                    const isExpanded = expandedNotifIds.has(notif.id)
                                    const d = notif.details || {}

                                    return (
                                        <Card
                                            key={notif.id}
                                            className={`overflow-hidden transition-all ${
                                                isUnread
                                                    ? `${meta.borderClass} ring-1 ring-sky-200/80 bg-white`
                                                    : 'border-slate-200 bg-white/95'
                                            }`}
                                        >
                                            <CardContent className="p-4 space-y-2.5">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        {isUnread && (
                                                            <span
                                                                className="h-2.5 w-2.5 rounded-full bg-rose-600 shrink-0"
                                                                aria-label="未読"
                                                            />
                                                        )}
                                                        <Badge className={`text-[11px] ${meta.badgeClass}`}>
                                                            {meta.label}
                                                        </Badge>
                                                        {notif.readAt && (
                                                            <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-0.5">
                                                                <Check className="h-3 w-3" />
                                                                確認済
                                                            </span>
                                                        )}
                                                    </div>
                                                    <span className="text-[11px] text-slate-500 tabular-nums">
                                                        {formatJstTimestamp(notif.createdAt)}
                                                    </span>
                                                </div>

                                                <div className="space-y-1">
                                                    <h3 className="text-sm font-bold text-slate-900 leading-snug">
                                                        {notif.title}
                                                    </h3>
                                                    <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                                                        {notif.summary}
                                                    </p>
                                                </div>

                                                {(d.confirmedDatetime ||
                                                    d.confirmedLocation ||
                                                    d.previousDatetime ||
                                                    d.previousLocation ||
                                                    d.reason ||
                                                    d.updatedAvailableTimes ||
                                                    d.message ||
                                                    Array.isArray(d.candidateLocations)) && (
                                                    <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-xs space-y-1">
                                                        {d.studentName && (
                                                            <div>
                                                                <span className="text-slate-500 mr-1.5">
                                                                    対象:
                                                                </span>
                                                                <span className="font-semibold text-slate-900">
                                                                    {String(d.studentName)} 様
                                                                </span>
                                                            </div>
                                                        )}
                                                        {d.confirmedDatetime && (
                                                            <div>
                                                                <span className="text-slate-500 mr-1.5">
                                                                    確定日時:
                                                                </span>
                                                                <span className="font-bold text-slate-900">
                                                                    {String(d.confirmedDatetime)}
                                                                </span>
                                                            </div>
                                                        )}
                                                        {d.confirmedLocation && (
                                                            <div>
                                                                <span className="text-slate-500 mr-1.5">
                                                                    確定会場:
                                                                </span>
                                                                <span className="font-bold text-sky-800">
                                                                    {String(d.confirmedLocation)}
                                                                </span>
                                                            </div>
                                                        )}
                                                        {d.previousDatetime && (
                                                            <div>
                                                                <span className="text-slate-500 mr-1.5">
                                                                    旧予定日時:
                                                                </span>
                                                                <span className="line-through text-slate-700">
                                                                    {String(d.previousDatetime)}
                                                                </span>
                                                            </div>
                                                        )}
                                                        {d.previousLocation && (
                                                            <div>
                                                                <span className="text-slate-500 mr-1.5">
                                                                    旧予定会場:
                                                                </span>
                                                                <span className="text-slate-700">
                                                                    {String(d.previousLocation)}
                                                                </span>
                                                            </div>
                                                        )}
                                                        {d.reason && (
                                                            <div>
                                                                <span className="text-slate-500 mr-1.5">
                                                                    理由:
                                                                </span>
                                                                <span className="font-bold text-rose-700">
                                                                    {String(d.reason)}
                                                                </span>
                                                            </div>
                                                        )}
                                                        {d.updatedAvailableTimes && (
                                                            <div className="whitespace-pre-wrap">
                                                                <span className="text-slate-500 mr-1.5">
                                                                    希望時間帯:
                                                                </span>
                                                                <span className="font-semibold text-indigo-900">
                                                                    {String(d.updatedAvailableTimes)}
                                                                </span>
                                                            </div>
                                                        )}
                                                        {d.message && (
                                                            <div className="whitespace-pre-wrap">
                                                                <span className="text-slate-500 mr-1.5">
                                                                    メッセージ:
                                                                </span>
                                                                <span className="text-slate-800">
                                                                    {String(d.message)}
                                                                </span>
                                                            </div>
                                                        )}
                                                        {Array.isArray(d.candidateLocations) &&
                                                            d.candidateLocations.length > 0 && (
                                                                <div>
                                                                    <span className="text-slate-500 mr-1.5">
                                                                        選定プール:
                                                                    </span>
                                                                    <span className="font-semibold text-sky-800">
                                                                        {d.candidateLocations.join(' / ')}
                                                                    </span>
                                                                </div>
                                                            )}
                                                    </div>
                                                )}

                                                {isExpanded && Object.keys(d).length > 0 && (
                                                    <div className="rounded-lg bg-slate-50/70 border border-slate-100 p-2.5 text-[11px] text-slate-600 space-y-1">
                                                        <div>
                                                            配信チャネル: Chat({notif.channels.gchat}) /
                                                            メール({notif.channels.email}) / LINE(
                                                            {notif.channels.line})
                                                        </div>
                                                        {d.area && <div>エリア: {String(d.area)}</div>}
                                                        {d.skillLevel && (
                                                            <div>泳力・目標: {String(d.skillLevel)}</div>
                                                        )}
                                                    </div>
                                                )}

                                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleExpandNotif(notif.id)}
                                                        className="min-h-[38px] px-2 text-xs text-slate-500 hover:text-slate-800 font-medium flex items-center gap-1"
                                                    >
                                                        {isExpanded ? (
                                                            <>
                                                                <ChevronUp className="h-3.5 w-3.5" />
                                                                閉じる
                                                            </>
                                                        ) : (
                                                            <>
                                                                <ChevronDown className="h-3.5 w-3.5" />
                                                                配信詳細
                                                            </>
                                                        )}
                                                    </button>

                                                    <div className="flex flex-wrap items-center gap-2">
                                                        {isUnread && (
                                                            <Button
                                                                type="button"
                                                                variant="outline"
                                                                size="sm"
                                                                disabled={markingId === notif.id}
                                                                onClick={() => handleMarkRead(notif.id)}
                                                                className="min-h-[40px] text-xs font-semibold border-emerald-300 text-emerald-800 bg-emerald-50/60 hover:bg-emerald-100/70"
                                                            >
                                                                {markingId === notif.id ? (
                                                                    <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                                                                ) : (
                                                                    <Check className="h-3.5 w-3.5 mr-1" />
                                                                )}
                                                                確認済にする
                                                            </Button>
                                                        )}
                                                        {notif.resolvedQuickUrl && (
                                                            <Button
                                                                asChild
                                                                size="sm"
                                                                className="min-h-[40px] bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold"
                                                            >
                                                                <a href={notif.resolvedQuickUrl}>
                                                                    案件詳細・操作を開く
                                                                </a>
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                            </CardContent>
                                        </Card>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* =========================================================
                タブ2: 担当中案件 (assigned: 日程相談中 ＋ 体験確定)
               ========================================================= */}
            {activeTab === 'assigned' && (
                <div role="tabpanel" aria-labelledby="board-tab-assigned">
                    <div className="space-y-3">
                        {visibleAssignedLeads.length === 0 ? (
                            <Card className="border-slate-200">
                                <CardContent className="py-10 text-center space-y-2">
                                    <p className="text-sm font-semibold text-slate-800">
                                        現在、対応中の担当案件はありません
                                    </p>
                                    <p className="text-xs text-slate-500">
                                        日程相談の担当決定やアサイン確定があると、ここに表示されます。
                                    </p>
                                </CardContent>
                            </Card>
                        ) : (
                            visibleAssignedLeads.map((lead) => {
                                const payMeta = getPaymentLabel(lead.paymentStatus)

                                if (lead.isConsultationMode) {
                                    return (
                                        <Card
                                            key={lead.id}
                                            className="border-indigo-300 bg-white shadow-xs overflow-hidden"
                                        >
                                            <CardHeader className="bg-indigo-50/70 border-b border-indigo-100 py-3.5 px-4 space-y-1.5">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <Badge className="bg-indigo-600 text-white hover:bg-indigo-600 text-[11px] font-bold">
                                                            💬 日程相談中（決済前）
                                                        </Badge>
                                                        {lead.secondStudentName && (
                                                            <Badge
                                                                variant="outline"
                                                                className="bg-indigo-50 text-indigo-800 border-indigo-200 text-[11px]"
                                                            >
                                                                2名同時
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <a
                                                        href={lead.quickCaseUrl}
                                                        className="text-xs font-semibold text-indigo-700 hover:underline"
                                                    >
                                                        詳細を開く →
                                                    </a>
                                                </div>
                                                <CardTitle className="text-base font-bold text-slate-900">
                                                    {lead.name} 様
                                                    {lead.fullNameKana && (
                                                        <span className="ml-2 text-xs font-normal text-slate-500">
                                                            ({lead.fullNameKana})
                                                        </span>
                                                    )}
                                                </CardTitle>
                                            </CardHeader>

                                            <CardContent className="p-4 space-y-3 text-xs">
                                                <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-2.5 text-emerald-950 leading-relaxed">
                                                    お客様へあなたの公式LINE URL（＋Web相談ページ）をご案内済みです。日時が決まったら下のボタンから「体験確定」にしてください。
                                                </div>

                                                <div className="rounded-xl bg-sky-50/80 border border-sky-200 p-3 space-y-1.5">
                                                    {lead.confirmedLocation && (
                                                        <div className="flex items-start gap-2">
                                                            <MapPin className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" />
                                                            <div>
                                                                <span className="text-sky-700 font-semibold block text-[11px]">
                                                                    予定プール候補
                                                                </span>
                                                                <span className="font-bold text-slate-900">
                                                                    {lead.confirmedLocation}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    )}
                                                    {lead.availableTimes && (
                                                        <div className="whitespace-pre-wrap text-slate-800 pt-1 border-t border-sky-200/60">
                                                            <span className="font-bold text-sky-900 block">
                                                                ご希望の曜日・時間帯:
                                                            </span>
                                                            {lead.availableTimes}
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                                    <Button
                                                        asChild
                                                        className="min-h-[44px] bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-bold"
                                                    >
                                                        <a href={lead.quickFinalizeUrl}>
                                                            <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                                            合意日時で「体験確定」へ
                                                        </a>
                                                    </Button>
                                                    <Button
                                                        asChild
                                                        variant="outline"
                                                        className="min-h-[44px] border-indigo-300 text-indigo-800 bg-indigo-50/50 hover:bg-indigo-100/70 text-xs font-bold"
                                                    >
                                                        <a href={lead.quickConsultUrl}>
                                                            <MessageCircle className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                                            Web相談・候補枠を送る
                                                        </a>
                                                    </Button>
                                                </div>

                                                <div className="border-t border-slate-100 pt-2 flex justify-end">
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => openCancelDialogForLead(lead)}
                                                        className="min-h-[40px] text-xs font-semibold text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                                                    >
                                                        <XCircle className="h-3.5 w-3.5 mr-1 shrink-0" />
                                                        担当を辞退して再募集に戻す
                                                    </Button>
                                                </div>
                                            </CardContent>
                                        </Card>
                                    )
                                }

                                return (
                                    <Card
                                        key={lead.id}
                                        className="border-emerald-200 bg-white shadow-xs overflow-hidden"
                                    >
                                        <CardHeader className="bg-emerald-50/60 border-b border-emerald-100 py-3.5 px-4 space-y-1.5">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <Badge className="bg-emerald-600 text-white hover:bg-emerald-600 text-[11px]">
                                                        体験確定
                                                    </Badge>
                                                    <Badge
                                                        variant="outline"
                                                        className={`text-[11px] font-semibold ${payMeta.className}`}
                                                    >
                                                        {payMeta.label}
                                                    </Badge>
                                                    {lead.secondStudentName && (
                                                        <Badge
                                                            variant="outline"
                                                            className="bg-indigo-50 text-indigo-800 border-indigo-200 text-[11px]"
                                                        >
                                                            2名同時
                                                        </Badge>
                                                    )}
                                                </div>
                                                <a
                                                    href={lead.quickCaseUrl}
                                                    className="text-xs font-semibold text-sky-700 hover:underline"
                                                >
                                                    個別ページを開く →
                                                </a>
                                            </div>
                                            <CardTitle className="text-base font-bold text-slate-900">
                                                {lead.name} 様
                                                {lead.fullNameKana && (
                                                    <span className="ml-2 text-xs font-normal text-slate-500">
                                                        ({lead.fullNameKana})
                                                    </span>
                                                )}
                                            </CardTitle>
                                        </CardHeader>

                                        <CardContent className="p-4 space-y-3 text-xs">
                                            <div className="rounded-xl bg-sky-50/80 border border-sky-200 p-3 space-y-1.5">
                                                <div className="flex items-start gap-2">
                                                    <Calendar className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" />
                                                    <div>
                                                        <span className="text-sky-700 font-semibold block text-[11px]">
                                                            確定日時
                                                        </span>
                                                        <span className="font-bold text-slate-900 text-sm">
                                                            {lead.confirmedDatetime || '未設定'}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="flex items-start gap-2 border-t border-sky-200/60 pt-1.5">
                                                    <MapPin className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" />
                                                    <div>
                                                        <span className="text-sky-700 font-semibold block text-[11px]">
                                                            確定プール
                                                        </span>
                                                        <span className="font-bold text-slate-900 text-sm">
                                                            {lead.confirmedLocation || '未設定'}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600 bg-slate-50 px-3 py-2 rounded-lg">
                                                <span>性別: {lead.gender || '未設定'}</span>
                                                <span>年齢: {lead.ageLabel || '-'}</span>
                                                {lead.area && <span>エリア: {lead.area}</span>}
                                            </div>

                                            {lead.skillLevel && (
                                                <div className="text-slate-700 bg-slate-50/70 p-2.5 rounded-lg">
                                                    <span className="font-semibold text-slate-500">
                                                        泳力・目標:{' '}
                                                    </span>
                                                    {lead.skillLevel}
                                                </div>
                                            )}

                                            {lead.schedules.map((sch) => (
                                                <div
                                                    key={sch.id}
                                                    className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1"
                                                >
                                                    <Button
                                                        asChild
                                                        variant="outline"
                                                        size="sm"
                                                        className="min-h-[44px] bg-white text-xs font-semibold"
                                                    >
                                                        <a href={sch.calendarIcsUrl}>
                                                            <CalendarPlus className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                                            カレンダー追加 (.ics)
                                                        </a>
                                                    </Button>
                                                    {sch.studentUrl && (
                                                        <Button
                                                            asChild
                                                            variant="outline"
                                                            size="sm"
                                                            className="min-h-[44px] bg-white text-xs font-semibold"
                                                        >
                                                            <a href={sch.studentUrl}>
                                                                <UserCheck className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                                                生徒カルテを見る
                                                            </a>
                                                        </Button>
                                                    )}
                                                    {!sch.isReported && (
                                                        <Button
                                                            asChild
                                                            size="sm"
                                                            className="min-h-[44px] bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold sm:col-span-2"
                                                        >
                                                            <a href={sch.reportUrl}>
                                                                <FileText className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                                                レッスン報告フォーム（ログイン不要）
                                                            </a>
                                                        </Button>
                                                    )}
                                                </div>
                                            ))}

                                            {!lead.isAllReported && (
                                                <div className="border-t border-slate-100 pt-2 flex justify-end">
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => openCancelDialogForLead(lead)}
                                                        className="min-h-[40px] text-xs font-semibold text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                                                    >
                                                        <XCircle className="h-3.5 w-3.5 mr-1 shrink-0" />
                                                        アサインをキャンセル（辞退）
                                                    </Button>
                                                </div>
                                            )}
                                        </CardContent>
                                    </Card>
                                )
                            })
                        )}
                    </div>
                </div>
            )}

            {/* =========================================================
                タブ3: 募集中案件 (open)
               ========================================================= */}
            {activeTab === 'open' && (
                <div role="tabpanel" aria-labelledby="board-tab-open">
                    <div className="space-y-3">
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setOpenLeadsFilter('matched')}
                                className={`min-h-[40px] px-3.5 rounded-full text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                                    openLeadsFilter === 'matched'
                                        ? 'bg-sky-600 text-white border-sky-600'
                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-50'
                                }`}
                            >
                                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                                エリア適合 ({matchingOpenCount})
                            </button>
                            <button
                                type="button"
                                onClick={() => setOpenLeadsFilter('all')}
                                className={`min-h-[40px] px-3.5 rounded-full text-xs font-bold border transition-colors ${
                                    openLeadsFilter === 'all'
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                }`}
                            >
                                すべて ({openLeads.length})
                            </button>
                        </div>

                        {filteredOpenLeads.length === 0 ? (
                            <Card className="border-slate-200">
                                <CardContent className="py-10 text-center space-y-3 text-xs sm:text-sm text-slate-500">
                                    <p>
                                        {openLeadsFilter === 'matched'
                                            ? '現在、あなたの対応エリアに一致する募集案件はありません。'
                                            : '現在募集中の案件はありません。'}
                                    </p>
                                    {openLeadsFilter === 'matched' && openLeads.length > 0 && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => setOpenLeadsFilter('all')}
                                            className="min-h-[44px] text-xs font-semibold"
                                        >
                                            すべての募集案件（{openLeads.length}件）を表示
                                        </Button>
                                    )}
                                </CardContent>
                            </Card>
                        ) : (
                            filteredOpenLeads.map((lead) => (
                                <Card
                                    key={lead.id}
                                    className={`bg-white shadow-xs overflow-hidden ${
                                        lead.isAreaMatched
                                            ? 'border-sky-200 ring-1 ring-sky-100'
                                            : 'border-slate-200'
                                    }`}
                                >
                                    <CardHeader className="bg-slate-50/80 border-b border-slate-100 py-3 px-4 space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {lead.isAreaMatched && (
                                                <Badge className="bg-sky-600 text-white hover:bg-sky-600 text-[11px]">
                                                    エリア適合
                                                </Badge>
                                            )}
                                            {lead.isUndecidedSchedule && (
                                                <Badge className="bg-indigo-600 text-white hover:bg-indigo-600 text-[11px] font-bold">
                                                    日程未定（相談希望）
                                                </Badge>
                                            )}
                                            {lead.isNinetyMinutes && (
                                                <Badge
                                                    variant="outline"
                                                    className="bg-amber-50 text-amber-800 border-amber-200 text-[11px] font-bold"
                                                >
                                                    90分体験
                                                </Badge>
                                            )}
                                            {lead.hasSecondStudent && (
                                                <Badge
                                                    variant="outline"
                                                    className="bg-indigo-50 text-indigo-800 border-indigo-200 text-[11px]"
                                                >
                                                    <Users className="h-3 w-3 mr-1" />
                                                    2名同時
                                                </Badge>
                                            )}
                                            {lead.isFlexibleLocation && (
                                                <Badge
                                                    variant="outline"
                                                    className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[11px]"
                                                >
                                                    <Car className="h-3 w-3 mr-1" />
                                                    会場提案歓迎
                                                </Badge>
                                            )}
                                            {lead.activeProposalCount > 0 && (
                                                <Badge
                                                    variant="outline"
                                                    className="bg-emerald-50 text-emerald-800 border-emerald-300 text-[11px] font-bold"
                                                >
                                                    提案中 ({lead.activeProposalCount}枠)
                                                </Badge>
                                            )}
                                        </div>
                                        <CardTitle className="text-base font-bold text-slate-900">
                                            {lead.displayName}
                                            <span className="ml-2 text-xs font-normal text-slate-500">
                                                ({lead.gender || '未設定'} / {lead.ageLabel || '-'})
                                            </span>
                                        </CardTitle>
                                        {lead.matchReasons.length > 0 && (
                                            <p className="text-[11px] text-sky-800">
                                                一致: {lead.matchReasons.join(' ／ ')}
                                            </p>
                                        )}
                                    </CardHeader>

                                    <CardContent className="p-4 space-y-3 text-xs">
                                        <div className="rounded-xl bg-sky-50/80 border border-sky-200/80 p-3 space-y-1.5">
                                            <div className="font-bold text-sky-900 flex items-center justify-between gap-2 flex-wrap">
                                                <span className="flex items-center gap-1">
                                                    <MapPin className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                                                    予定プール（候補）
                                                </span>
                                                {lead.area && (
                                                    <span className="text-[11px] font-medium text-sky-800">
                                                        希望エリア: {lead.area}
                                                    </span>
                                                )}
                                            </div>
                                            {lead.candidateLocations.length > 0 ? (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {lead.candidateLocations.map((loc) => (
                                                        <span
                                                            key={loc}
                                                            className="rounded-md bg-white border border-sky-200 px-2 py-1 font-semibold text-slate-900"
                                                        >
                                                            {loc}
                                                        </span>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div className="text-slate-700">
                                                    {lead.lessonLocation || '近隣施設（提案可）'}
                                                </div>
                                            )}
                                        </div>

                                        <div className="rounded-lg bg-slate-50 p-2.5 space-y-1 text-slate-700">
                                            <div>① {lead.datetime1 || '-'}</div>
                                            {lead.datetime2 && <div>② {lead.datetime2}</div>}
                                            {lead.datetime3 && <div>③ {lead.datetime3}</div>}
                                            {lead.availableTimes && (
                                                <div className="text-indigo-900 pt-1 border-t border-slate-200/70 whitespace-pre-wrap">
                                                    <span className="font-semibold">希望時間帯: </span>
                                                    {lead.availableTimes}
                                                </div>
                                            )}
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                            {lead.isUndecidedSchedule ? (
                                                <Button
                                                    asChild
                                                    className="min-h-[44px] bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-bold"
                                                >
                                                    <a href={lead.quickConsultClaimUrl}>
                                                        <Hand className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                                        {lead.requiresConsultationApproval
                                                            ? '日程相談の担当に立候補'
                                                            : '担当として日程相談を開始'}
                                                    </a>
                                                </Button>
                                            ) : (
                                                <Button
                                                    asChild
                                                    className="min-h-[44px] bg-slate-900 text-white hover:bg-slate-800 text-xs font-bold"
                                                >
                                                    <a href={lead.quickAssignUrl}>
                                                        <CheckCircle2 className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                                        希望日時で即アサイン
                                                    </a>
                                                </Button>
                                            )}
                                            <Button
                                                asChild
                                                variant="outline"
                                                className="min-h-[44px] border-sky-300 text-sky-800 bg-sky-50/50 hover:bg-sky-100/70 text-xs font-bold"
                                            >
                                                <a href={lead.quickProposeUrl}>
                                                    <Calendar className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                                    候補日程を提案する
                                                </a>
                                            </Button>
                                        </div>
                                    </CardContent>
                                </Card>
                            ))
                        )}
                    </div>
                </div>
            )}

            {/* ネイティブ <dialog> によるキャンセルモーダル */}
            <dialog
                ref={cancelDialogRef}
                aria-labelledby="board-cancel-dialog-title"
                className="m-auto w-[calc(100vw-1.5rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/50 [overscroll-behavior:contain] backdrop:[overscroll-behavior:contain]"
            >
                <div className="p-5 space-y-4">
                    <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-100 text-rose-700 shrink-0">
                            <AlertTriangle className="h-5 w-5" />
                        </div>
                        <div className="space-y-1">
                            <h1
                                id="board-cancel-dialog-title"
                                className="text-base font-bold text-slate-900"
                            >
                                {cancelTargetLead
                                    ? `${cancelTargetLead.name} 様の担当を解除しますか？`
                                    : '担当を解除しますか？'}
                            </h1>
                            <p className="text-xs text-slate-600 leading-relaxed">
                                解除すると案件は「募集開始」へ戻り、本部およびあなたの通知履歴・メールへキャンセル通知が送信されます。
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                        {CANCEL_REASON_PRESETS.map((preset) => (
                            <button
                                key={preset}
                                type="button"
                                onClick={() => setCancelReason(preset)}
                                className={`min-h-[40px] px-2.5 py-1.5 rounded-lg border text-left text-xs transition-colors ${
                                    cancelReason === preset
                                        ? 'bg-rose-600 text-white border-rose-600 font-semibold'
                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                            >
                                {preset}
                            </button>
                        ))}
                    </div>

                    <div className="space-y-1.5">
                        <label
                            htmlFor="board-cancel-reason-input"
                            className="text-xs font-bold text-slate-700 block"
                        >
                            キャンセル理由（必須）
                        </label>
                        <Input
                            id="board-cancel-reason-input"
                            type="text"
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            placeholder="理由を入力してください"
                            className="h-11 min-h-[44px] text-xs sm:text-sm"
                        />
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            autoFocus
                            disabled={cancelSubmitting}
                            onClick={closeCancelDialog}
                            className="min-h-[44px] text-xs font-semibold"
                        >
                            戻る
                        </Button>
                        <Button
                            type="button"
                            disabled={cancelSubmitting || !cancelReason.trim()}
                            onClick={handleConfirmCancelAssignment}
                            className="min-h-[44px] bg-rose-600 text-white hover:bg-rose-700 text-xs font-bold"
                        >
                            {cancelSubmitting ? (
                                <>
                                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                                    処理中...
                                </>
                            ) : (
                                '担当を解除する'
                            )}
                        </Button>
                    </div>
                </div>
            </dialog>
        </div>
    )
}
