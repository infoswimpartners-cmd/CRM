'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
    AlertCircle,
    AlertTriangle,
    Bell,
    Building2,
    Calendar,
    CalendarPlus,
    Car,
    Check,
    CheckCircle2,
    ExternalLink,
    FileText,
    Info,
    LayoutDashboard,
    Loader2,
    MapPin,
    PenLine,
    Search,
    Sparkles,
    UserCheck,
    Users,
    XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { isUndecidedDateTime } from '@/lib/trial-form-utils'
import {
    START_HOUR_OPTIONS,
    START_MINUTE_OPTIONS,
    buildConfirmedDateTime,
    formatLeadDateLabel,
    getInitialStartTime,
    hasConfirmedTimeRange,
    isOutsideRequestedRange,
    minutesToTime,
    parseLeadDateTime,
    type LessonDurationMinutes,
} from '@/lib/lead-datetime'
import {
    QuickScheduleProposalForm,
    type QuickProposalLeadSummary,
} from '@/components/forms/QuickScheduleProposalForm'

export type QuickCaseInitialMode = 'view' | 'assign' | 'propose' | 'cancel'

export type QuickCaseStateKind =
    | 'open'
    | 'assigned_self'
    | 'assigned_other'
    | 'cancelled'

export interface QuickCaseScheduleItem {
    id: string
    title: string | null
    startTime: string
    endTime: string | null
    location: string | null
    billingStatus: string | null
    isReported: boolean
    attendanceType: string | null
    calendarIcsUrl: string
    googleCalendarTemplateUrl: string | null
    reportUrl: string
    studentUrl: string | null
}

export interface QuickCaseAssignedDetail {
    studentFullName: string
    studentKana: string | null
    gender: string | null
    ageLabel: string | null
    gradeLabel: string | null
    area: string | null
    confirmedDatetime: string | null
    confirmedLocation: string | null
    isLocationProposal: boolean
    proposalNote: string | null
    skillLevel: string | null
    concern: string | null
    frequency: string | null
    availableTimes: string | null
    sanitizedNotes: string | null
    secondStudentName: string | null
    secondStudentGender: string | null
    secondStudentAgeLabel: string | null
    assignedAt: string | null
    studentId: string | null
    isAllReported: boolean
    schedules: QuickCaseScheduleItem[]
}

export interface QuickCaseCancelSummary {
    notificationId: string | null
    title: string
    reason: string | null
    previousDatetime: string | null
    previousLocation: string | null
    isReassigned: boolean
    calendarRemoved: boolean
    cancelledAt: string
    cancelIcsUrl: string | null
}

export interface QuickCoachCasePortalClientProps {
    token: string
    proposalToken: string
    coachName: string
    boardUrl: string
    initialMode: QuickCaseInitialMode
    notificationId: string | null
    initialAcknowledged: boolean
    unreadLeadNotificationCount: number
    caseState: QuickCaseStateKind
    hasGoogleCalendarConnected: boolean
    leadSummary: QuickProposalLeadSummary & {
        concern?: string | null
        frequency?: string | null
        secondStudentSummary?: string | null
    }
    assignedDetail: QuickCaseAssignedDetail | null
    cancelSummary: QuickCaseCancelSummary | null
    coachFacilities: string[]
    allFacilities: Array<{ id: string; name: string }>
    existingProposals: Array<{
        id: string
        formatted_datetime: string
        location: string
        status: string
        expires_at: string
        preset_tags?: string[] | null
        is_location_proposal?: boolean
    }>
}

const CANCEL_REASON_PRESETS = [
    '急用・体調不良のため担当できなくなった',
    '施設（プール）の利用制限・休館が判明したため',
    '既存スケジュールとの重複が判明したため',
    'お客様から別日程・再調整のご相談があったため',
] as const

function getJstTomorrowDateStr(): string {
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Tokyo',
    }).format(new Date(Date.now() + 24 * 60 * 60 * 1000))
}

function formatJstDateTime(iso: string | null | undefined): string {
    if (!iso) return '-'
    const d = new Date(iso)
    if (isNaN(d.getTime())) return '-'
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

function formatJstRange(startIso: string, endIso: string | null): string {
    const startText = formatJstDateTime(startIso)
    if (!endIso) return startText
    const end = new Date(endIso)
    if (isNaN(end.getTime())) return startText
    const endTime = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(end)
    return `${startText}〜${endTime}`
}

export function QuickCoachCasePortalClient({
    token,
    proposalToken,
    coachName,
    boardUrl,
    initialMode,
    notificationId,
    initialAcknowledged,
    unreadLeadNotificationCount,
    caseState,
    hasGoogleCalendarConnected,
    leadSummary,
    assignedDetail,
    cancelSummary,
    coachFacilities,
    allFacilities,
    existingProposals,
}: QuickCoachCasePortalClientProps) {
    const router = useRouter()

    // 既読確認ステータス
    const [acknowledged, setAcknowledged] = useState(
        initialAcknowledged && unreadLeadNotificationCount === 0
    )
    const [ackLoading, setAckLoading] = useState(false)

    // 募集中時のアクションタブ ('assign' | 'propose')
    const hasValidCustomerDatetime = Boolean(
        (leadSummary.datetime1 && !isUndecidedDateTime(leadSummary.datetime1)) ||
            (leadSummary.datetime2 && !isUndecidedDateTime(leadSummary.datetime2)) ||
            (leadSummary.datetime3 && !isUndecidedDateTime(leadSummary.datetime3))
    )
    const defaultOpenTab: 'assign' | 'propose' =
        initialMode === 'propose'
            ? 'propose'
            : initialMode === 'assign'
              ? 'assign'
              : hasValidCustomerDatetime
                ? 'assign'
                : 'propose'
    const [openActionTab, setOpenActionTab] = useState<'assign' | 'propose'>(defaultOpenTab)

    // 即アサインフォーム用ステート
    const resolveDefaultDateChoice = (): '1' | '2' | '3' | 'custom' => {
        if (leadSummary.datetime1 && !isUndecidedDateTime(leadSummary.datetime1)) return '1'
        if (leadSummary.datetime2 && !isUndecidedDateTime(leadSummary.datetime2)) return '2'
        if (leadSummary.datetime3 && !isUndecidedDateTime(leadSummary.datetime3)) return '3'
        return 'custom'
    }

    const initialChoice = resolveDefaultDateChoice()
    const getTargetDtByChoice = (choice: '1' | '2' | '3' | 'custom'): string | null => {
        if (choice === '1') return leadSummary.datetime1
        if (choice === '2') return leadSummary.datetime2
        if (choice === '3') return leadSummary.datetime3
        return null
    }

    const initialTargetDt = getTargetDtByChoice(initialChoice)
    const initialParsedDt = parseLeadDateTime(initialTargetDt)
    const initialTime = getInitialStartTime(initialTargetDt)

    const [dateChoice, setDateChoice] = useState<'1' | '2' | '3' | 'custom'>(initialChoice)
    const [customDateStr, setCustomDateStr] = useState<string>(
        initialParsedDt?.dateStr || getJstTomorrowDateStr()
    )
    const [startHour, setStartHour] = useState<number>(initialTime.hour)
    const [startMinute, setStartMinute] = useState<number>(initialTime.minute)

    const candidates = leadSummary.candidateLocations
    const [locationMode, setLocationMode] = useState<'candidate' | 'propose'>(
        candidates.length > 0 ? 'candidate' : 'propose'
    )
    const [selectedCandidateLoc, setSelectedCandidateLoc] = useState<string>(candidates[0] || '')
    const [proposedLoc, setProposedLoc] = useState<string>(coachFacilities[0] || '')
    const [facilitySearch, setFacilitySearch] = useState<string>('')
    const [useCustomFacilityInput, setUseCustomFacilityInput] = useState<boolean>(false)
    const [locationProposalNote, setLocationProposalNote] = useState<string>('')

    const [assignSubmitting, setAssignSubmitting] = useState<boolean>(false)
    const [assignCompletedResult, setAssignCompletedResult] = useState<{
        confirmedDatetime: string
        confirmedLocation: string
        links: {
            boardUrl: string
            calendarIcsUrl: string | null
            reportUrl: string | null
            studentUrl: string | null
        }
    } | null>(null)

    // キャンセル用ネイティブ <dialog> モーダル
    const cancelDialogRef = useRef<HTMLDialogElement | null>(null)
    const [cancelReason, setCancelReason] = useState<string>('')
    const [cancelSubmitting, setCancelSubmitting] = useState<boolean>(false)
    const [justCancelledInfo, setJustCancelledInfo] = useState<{
        reason: string
        calendarRemoved: boolean
    } | null>(null)

    // initialMode === 'cancel' のとき、未報告の自己担当案件であれば確認モーダルを自動表示
    useEffect(() => {
        if (
            initialMode === 'cancel' &&
            caseState === 'assigned_self' &&
            assignedDetail &&
            !assignedDetail.isAllReported &&
            cancelDialogRef.current &&
            !cancelDialogRef.current.open
        ) {
            cancelDialogRef.current.showModal()
        }
    }, [initialMode, caseState, assignedDetail])

    const handleAcknowledge = async () => {
        if (ackLoading || acknowledged) return
        setAckLoading(true)
        try {
            const res = await fetch('/api/proposals/coach-case-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'ack',
                    token,
                    notificationId,
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                setAcknowledged(true)
                toast.success('内容を確認済みにしました')
            } else {
                toast.error(data.error || '確認状態の更新に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setAckLoading(false)
        }
    }

    const handleDateChoiceChange = (nextChoice: '1' | '2' | '3' | 'custom') => {
        setDateChoice(nextChoice)
        const dt = getTargetDtByChoice(nextChoice)
        const parsed = parseLeadDateTime(dt)
        const nextTime = getInitialStartTime(dt)
        setCustomDateStr(parsed?.dateStr || customDateStr || getJstTomorrowDateStr())
        setStartHour(nextTime.hour)
        setStartMinute(nextTime.minute)
    }

    const durationMinutes: LessonDurationMinutes = leadSummary.isNinetyMinutes ? 90 : 60
    const confirmedDateTimePreview = buildConfirmedDateTime(
        customDateStr,
        startHour,
        startMinute,
        durationMinutes
    )
    const currentTargetDt = getTargetDtByChoice(dateChoice)
    const parsedTargetDt = parseLeadDateTime(currentTargetDt)
    const needsDateInput = dateChoice === 'custom' || !parsedTargetDt?.dateStr
    const endTimeLabel = minutesToTime(startHour * 60 + startMinute + durationMinutes)
    const outsideRequested = isOutsideRequestedRange(
        currentTargetDt,
        startHour,
        startMinute,
        durationMinutes
    )

    const handleSelfAssign = async () => {
        if (!customDateStr || !hasConfirmedTimeRange(confirmedDateTimePreview)) {
            toast.error('具体的なレッスン実施日と開始時刻を選択してください')
            return
        }
        const finalLocation = (
            locationMode === 'candidate' ? selectedCandidateLoc : proposedLoc
        ).trim()
        if (!finalLocation) {
            toast.error('レッスン場所（プール）を選択または入力してください')
            return
        }

        setAssignSubmitting(true)
        try {
            const customStartTime = `${String(startHour).padStart(2, '0')}:${String(
                startMinute
            ).padStart(2, '0')}`
            const res = await fetch('/api/proposals/coach-case-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'assign',
                    token,
                    selectedDateChoice: dateChoice,
                    customDate: customDateStr,
                    customStartTime,
                    durationMinutes,
                    locationMode,
                    selectedLocation: finalLocation,
                    locationProposalNote:
                        locationMode === 'propose' && locationProposalNote.trim()
                            ? locationProposalNote.trim()
                            : undefined,
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                setAcknowledged(true)
                setAssignCompletedResult({
                    confirmedDatetime: data.confirmedDatetime || confirmedDateTimePreview,
                    confirmedLocation: data.confirmedLocation || finalLocation,
                    links: data.links,
                })
                toast.success('アサインが確定しました！')
                router.refresh()
            } else {
                toast.error(data.error || 'アサイン処理に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました。時間をおいて再度お試しください。')
        } finally {
            setAssignSubmitting(false)
        }
    }

    const openCancelModal = () => {
        if (cancelDialogRef.current && !cancelDialogRef.current.open) {
            cancelDialogRef.current.returnValue = ''
            cancelDialogRef.current.showModal()
        }
    }

    const closeCancelModal = () => {
        if (cancelDialogRef.current && cancelDialogRef.current.open) {
            cancelDialogRef.current.returnValue = ''
            cancelDialogRef.current.close()
        }
    }

    const handleCancelAssignment = async () => {
        const trimmedReason = cancelReason.trim()
        if (!trimmedReason) {
            toast.error('キャンセル（辞退）の理由を選択または入力してください')
            return
        }

        setCancelSubmitting(true)
        try {
            const res = await fetch('/api/proposals/coach-case-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'cancel',
                    token,
                    reason: trimmedReason,
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                closeCancelModal()
                setJustCancelledInfo({
                    reason: trimmedReason,
                    calendarRemoved: Boolean(data.calendarRemoved),
                })
                toast.success('アサインをキャンセル（解除）し、本部へ通知しました')
                router.refresh()
            } else {
                toast.error(data.error || 'キャンセル処理に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setCancelSubmitting(false)
        }
    }

    return (
        <div className="space-y-4">
            {/* 上部ナビゲーション＆既読ステータスバー（すべてログイン不要） */}
            <div className="rounded-2xl bg-white border border-slate-200/90 p-3.5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0">
                    {acknowledged ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            通知・内容を確認済み
                        </span>
                    ) : (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={handleAcknowledge}
                            disabled={ackLoading}
                            className="min-h-[44px] sm:min-h-[38px] text-xs font-semibold border-emerald-300 text-emerald-800 bg-emerald-50/70 hover:bg-emerald-100/80"
                        >
                            {ackLoading ? (
                                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin shrink-0" />
                            ) : (
                                <Check className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                            )}
                            内容を確認済みにする
                        </Button>
                    )}
                </div>

                <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] text-xs font-semibold border-sky-200 text-sky-800 bg-sky-50/60 hover:bg-sky-100/70"
                >
                    <a href={boardUrl}>
                        <LayoutDashboard className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                        マイ通知・担当ボード（ログイン不要）
                    </a>
                </Button>
            </div>

            {/* 直前にキャンセル完了した際の完了カード */}
            {justCancelledInfo && (
                <Card className="border-rose-300 bg-rose-50/70 overflow-hidden">
                    <CardHeader className="pb-3 space-y-2">
                        <div className="flex items-center gap-2 text-rose-800">
                            <XCircle className="h-5 w-5 shrink-0" />
                            <CardTitle className="text-base font-bold">
                                アサインをキャンセル（解除）しました
                            </CardTitle>
                        </div>
                        <CardDescription className="text-xs text-rose-900 leading-relaxed">
                            本部への連絡およびあなたへの控え通知を自動送信しました。
                            {justCancelledInfo.calendarRemoved &&
                                ' 連携済みGoogleカレンダーの予定も自動削除しました。'}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="text-xs text-rose-900 space-y-2">
                        <div className="rounded-lg bg-white/90 border border-rose-200 p-3">
                            <span className="font-semibold">申告理由：</span>
                            {justCancelledInfo.reason}
                        </div>
                        <Button asChild variant="outline" className="w-full min-h-[44px] bg-white text-xs font-semibold">
                            <a href={boardUrl}>マイ通知・担当ボードへ戻る</a>
                        </Button>
                    </CardContent>
                </Card>
            )}

            {/* キャンセル履歴・解除通知がある場合の明示バナー */}
            {!justCancelledInfo && cancelSummary && caseState !== 'assigned_self' && (
                <Card className="border-rose-300 bg-rose-50/60 overflow-hidden">
                    <CardHeader className="pb-2.5 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <Badge className="bg-rose-600 text-white text-[11px] hover:bg-rose-600">
                                {cancelSummary.isReassigned ? '担当変更・アサイン解除' : 'アサインキャンセル済'}
                            </Badge>
                            <span className="text-[11px] text-rose-800 font-medium tabular-nums">
                                {formatJstDateTime(cancelSummary.cancelledAt)}
                            </span>
                        </div>
                        <CardTitle className="text-base font-bold text-rose-950">
                            {cancelSummary.title}
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2.5 text-xs text-rose-950">
                        <div className="rounded-xl bg-white/90 border border-rose-200 p-3 space-y-1.5">
                            {cancelSummary.previousDatetime && (
                                <div>
                                    <span className="text-slate-500 mr-1.5">旧予定日時:</span>
                                    <span className="font-semibold line-through">
                                        {cancelSummary.previousDatetime}
                                    </span>
                                </div>
                            )}
                            {cancelSummary.previousLocation && (
                                <div>
                                    <span className="text-slate-500 mr-1.5">旧予定会場:</span>
                                    <span className="font-semibold">{cancelSummary.previousLocation}</span>
                                </div>
                            )}
                            {cancelSummary.reason && (
                                <div>
                                    <span className="text-slate-500 mr-1.5">理由:</span>
                                    <span className="font-bold text-rose-800">{cancelSummary.reason}</span>
                                </div>
                            )}
                            {cancelSummary.calendarRemoved && (
                                <div className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-1 mt-1">
                                    ✓ 連携Googleカレンダーおよび購読カレンダーから自動削除済みです
                                </div>
                            )}
                        </div>
                        {cancelSummary.cancelIcsUrl && (
                            <Button
                                asChild
                                variant="outline"
                                size="sm"
                                className="w-full min-h-[44px] bg-white border-rose-200 text-rose-800 text-xs font-semibold"
                            >
                                <a href={cancelSummary.cancelIcsUrl}>
                                    <Calendar className="h-4 w-4 mr-1.5 shrink-0" />
                                    カレンダー取消ファイル (.ics) をダウンロード
                                </a>
                            </Button>
                        )}
                    </CardContent>
                </Card>
            )}

            {/* 直前に即アサインが成功した場合の完了カード */}
            {assignCompletedResult && caseState === 'open' && (
                <Card className="border-emerald-300 bg-emerald-50/70 overflow-hidden">
                    <CardHeader className="space-y-2 pb-3">
                        <div className="flex items-center gap-2 text-emerald-800">
                            <CheckCircle2 className="h-6 w-6 shrink-0" />
                            <CardTitle className="text-lg font-bold">
                                アサインが確定しました！
                            </CardTitle>
                        </div>
                        <CardDescription className="text-xs text-emerald-900 leading-relaxed">
                            あなた宛ての確認メール・チャット通知およびお客様へのご案内を自動送信しました。
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3 text-xs">
                        <div className="rounded-xl bg-white border border-emerald-200 p-3.5 space-y-1.5">
                            <div>
                                <span className="text-slate-500 mr-1.5">確定日時:</span>
                                <span className="font-bold text-slate-900">
                                    {assignCompletedResult.confirmedDatetime}
                                </span>
                            </div>
                            <div>
                                <span className="text-slate-500 mr-1.5">確定プール:</span>
                                <span className="font-bold text-slate-900">
                                    {assignCompletedResult.confirmedLocation}
                                </span>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {assignCompletedResult.links.calendarIcsUrl && (
                                <Button
                                    asChild
                                    variant="outline"
                                    className="min-h-[44px] bg-white text-xs font-semibold"
                                >
                                    <a href={assignCompletedResult.links.calendarIcsUrl}>
                                        <CalendarPlus className="h-4 w-4 mr-1.5 shrink-0" />
                                        カレンダーに追加 (.ics)
                                    </a>
                                </Button>
                            )}
                            {assignCompletedResult.links.studentUrl && (
                                <Button
                                    asChild
                                    variant="outline"
                                    className="min-h-[44px] bg-white text-xs font-semibold"
                                >
                                    <a href={assignCompletedResult.links.studentUrl}>
                                        <UserCheck className="h-4 w-4 mr-1.5 shrink-0" />
                                        生徒カルテを見る
                                    </a>
                                </Button>
                            )}
                            {assignCompletedResult.links.reportUrl && (
                                <Button
                                    asChild
                                    className="min-h-[44px] bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold sm:col-span-2"
                                >
                                    <a href={assignCompletedResult.links.reportUrl}>
                                        <FileText className="h-4 w-4 mr-1.5 shrink-0" />
                                        レッスン終了後の報告フォームを開く（ログイン不要）
                                    </a>
                                </Button>
                            )}
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* =========================================================
                状態1: あなたの担当でアサイン確定中 (assigned_self)
               ========================================================= */}
            {!justCancelledInfo && caseState === 'assigned_self' && assignedDetail && (
                <Card className="border-emerald-300 shadow-xs overflow-hidden">
                    <CardHeader className="bg-emerald-50/80 border-b border-emerald-200/80 py-4 px-4 sm:px-5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <Badge className="bg-emerald-600 text-white hover:bg-emerald-600 text-xs font-bold gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                あなたの担当で確定しています
                            </Badge>
                            {assignedDetail.assignedAt && (
                                <span className="text-xs text-emerald-900 font-medium tabular-nums">
                                    確定: {formatJstDateTime(assignedDetail.assignedAt)}
                                </span>
                            )}
                        </div>
                        <CardTitle className="text-lg font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                            <span>{assignedDetail.studentFullName} 様</span>
                            {assignedDetail.secondStudentName && (
                                <Badge
                                    variant="outline"
                                    className="bg-indigo-50 text-indigo-800 border-indigo-200 text-xs"
                                >
                                    2名同時申込
                                </Badge>
                            )}
                        </CardTitle>
                        {assignedDetail.studentKana && (
                            <p className="text-xs text-slate-600">{assignedDetail.studentKana}</p>
                        )}
                    </CardHeader>

                    <CardContent className="p-4 sm:p-5 space-y-4 text-sm">
                        {/* 確定日時・確定プール */}
                        <div className="rounded-xl bg-sky-50/80 border border-sky-200 p-3.5 space-y-2.5">
                            <div className="flex items-start gap-2.5">
                                <Calendar className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" />
                                <div className="min-w-0 flex-1">
                                    <div className="text-[11px] font-semibold text-sky-700">
                                        確定レッスン日時
                                    </div>
                                    <div className="font-bold text-slate-900 break-words tabular-nums">
                                        {assignedDetail.confirmedDatetime || 'スケジュール枠をご確認ください'}
                                    </div>
                                </div>
                            </div>
                            <div className="flex items-start gap-2.5 border-t border-sky-200/70 pt-2.5">
                                <MapPin className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" />
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="text-[11px] font-semibold text-sky-700">
                                            確定レッスン会場（プール）
                                        </span>
                                        {assignedDetail.isLocationProposal && (
                                            <Badge
                                                variant="outline"
                                                className="text-[10px] bg-amber-50 text-amber-800 border-amber-200"
                                            >
                                                コーチ提案会場
                                            </Badge>
                                        )}
                                    </div>
                                    <div className="font-bold text-slate-900 break-words">
                                        {assignedDetail.confirmedLocation || '未設定'}
                                    </div>
                                    {assignedDetail.proposalNote && (
                                        <div className="mt-1 text-xs text-amber-900 bg-amber-50 border border-amber-200/80 rounded px-2.5 py-1">
                                            提案メモ: {assignedDetail.proposalNote}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* 連動スケジュール枠とカレンダー追加・報告導線 */}
                        {assignedDetail.schedules.length > 0 && (
                            <div className="space-y-2">
                                <div className="text-xs font-semibold text-slate-600">
                                    登録スケジュール枠（{assignedDetail.schedules.length}枠）
                                </div>
                                {assignedDetail.schedules.map((sch, idx) => (
                                    <div
                                        key={sch.id}
                                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="font-semibold text-xs sm:text-sm text-slate-900 tabular-nums">
                                                {assignedDetail.schedules.length > 1 && (
                                                    <span className="mr-1.5 px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[11px]">
                                                        {sch.attendanceType === 'student2'
                                                            ? '2人目'
                                                            : `枠${idx + 1}`}
                                                    </span>
                                                )}
                                                {formatJstRange(sch.startTime, sch.endTime)}
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <Badge
                                                    variant="outline"
                                                    className={
                                                        sch.billingStatus === 'paid'
                                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 text-[11px]'
                                                            : 'bg-amber-50 text-amber-800 border-amber-200 text-[11px]'
                                                    }
                                                >
                                                    {sch.billingStatus === 'paid' ? '体験料:決済済' : '体験料:未決済'}
                                                </Badge>
                                                <Badge
                                                    variant="outline"
                                                    className={
                                                        sch.isReported
                                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 text-[11px]'
                                                            : 'bg-rose-50 text-rose-800 border-rose-200 text-[11px]'
                                                    }
                                                >
                                                    {sch.isReported ? '報告済' : '未報告'}
                                                </Badge>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                                            {sch.googleCalendarTemplateUrl && (
                                                <Button
                                                    asChild
                                                    variant="outline"
                                                    size="sm"
                                                    className="min-h-[44px] bg-white text-xs font-semibold"
                                                >
                                                    <a
                                                        href={sch.googleCalendarTemplateUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                    >
                                                        <ExternalLink className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                                        Googleカレンダーへ追加
                                                    </a>
                                                </Button>
                                            )}
                                            {sch.studentUrl && (
                                                <Button
                                                    asChild
                                                    variant="outline"
                                                    size="sm"
                                                    className="min-h-[44px] bg-white text-xs font-semibold"
                                                >
                                                    <a href={sch.studentUrl}>
                                                        <UserCheck className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                                        生徒カルテ（ログイン不要）
                                                    </a>
                                                </Button>
                                            )}
                                            {!sch.isReported && (
                                                <Button
                                                    asChild
                                                    size="sm"
                                                    className="min-h-[44px] bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold"
                                                >
                                                    <a href={sch.reportUrl}>
                                                        <FileText className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                                        レッスン報告を送る
                                                    </a>
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* 生徒プロフィール・お悩み・要望詳細 */}
                        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5 text-xs">
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700">
                                <div>
                                    <span className="text-slate-400 mr-1">性別:</span>
                                    <span className="font-semibold">{assignedDetail.gender || '未設定'}</span>
                                </div>
                                <div>
                                    <span className="text-slate-400 mr-1">年齢:</span>
                                    <span className="font-semibold">
                                        {assignedDetail.ageLabel || '-'}
                                        {assignedDetail.gradeLabel ? `（${assignedDetail.gradeLabel}）` : ''}
                                    </span>
                                </div>
                                {assignedDetail.area && (
                                    <div>
                                        <span className="text-slate-400 mr-1">希望エリア:</span>
                                        <span className="font-semibold">{assignedDetail.area}</span>
                                    </div>
                                )}
                            </div>

                            {assignedDetail.secondStudentName && (
                                <div className="border-t border-slate-200/80 pt-2">
                                    <span className="font-semibold text-slate-700 flex items-center gap-1">
                                        <Users className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                                        2人目: {assignedDetail.secondStudentName} 様（
                                        {assignedDetail.secondStudentGender || '未設定'} /{' '}
                                        {assignedDetail.secondStudentAgeLabel || '-'}）
                                    </span>
                                </div>
                            )}

                            {assignedDetail.skillLevel && (
                                <div className="border-t border-slate-200/80 pt-2 space-y-0.5">
                                    <div className="text-slate-500 font-medium">泳力・目標</div>
                                    <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">
                                        {assignedDetail.skillLevel}
                                    </p>
                                </div>
                            )}
                            {assignedDetail.concern && (
                                <div className="border-t border-slate-200/80 pt-2 space-y-0.5">
                                    <div className="text-slate-500 font-medium">お悩み・課題</div>
                                    <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">
                                        {assignedDetail.concern}
                                    </p>
                                </div>
                            )}
                            {assignedDetail.sanitizedNotes && (
                                <div className="border-t border-slate-200/80 pt-2 space-y-0.5">
                                    <div className="text-slate-500 font-medium">備考・ご要望</div>
                                    <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">
                                        {assignedDetail.sanitizedNotes}
                                    </p>
                                </div>
                            )}
                        </div>

                        {/* アサインキャンセル（辞退）ボタン（未報告のみ） */}
                        {!assignedDetail.isAllReported && (
                            <div className="border-t border-slate-100 pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <span className="text-[11px] text-slate-500">
                                    やむを得ない事情で担当できなくなった場合は、こちらから解除・本部連絡が行えます。
                                </span>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={openCancelModal}
                                    className="min-h-[44px] sm:min-h-[38px] border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold shrink-0"
                                >
                                    <XCircle className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                    アサインをキャンセル（辞退）する
                                </Button>
                            </div>
                        )}
                    </CardContent>
                </Card>
            )}

            {/* =========================================================
                状態2: 他コーチで確定済み / 案件自体がキャンセル終了
               ========================================================= */}
            {!justCancelledInfo && (caseState === 'assigned_other' || caseState === 'cancelled') && (
                <Card className="overflow-hidden border-slate-200">
                    <CardHeader className="text-center space-y-3 py-6">
                        <div
                            className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${
                                caseState === 'cancelled'
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-slate-100 text-slate-700'
                            }`}
                        >
                            {caseState === 'cancelled' ? (
                                <XCircle className="h-6 w-6 shrink-0" />
                            ) : (
                                <Info className="h-6 w-6 shrink-0" />
                            )}
                        </div>
                        <CardTitle className="text-lg font-bold text-slate-900">
                            {caseState === 'cancelled'
                                ? 'この案件はキャンセルされました'
                                : 'この案件は他コーチで確定しました（募集終了）'}
                        </CardTitle>
                        <CardDescription className="text-xs sm:text-sm leading-relaxed">
                            {caseState === 'cancelled'
                                ? '申込の取消または日程白紙化により、現在の募集・アサインは終了しています。'
                                : '別の日程・担当コーチにて体験レッスンが確定いたしました。ご確認ありがとうございました。'}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="pb-6">
                        <Button asChild className="w-full min-h-[44px] text-xs sm:text-sm font-semibold">
                            <a href={boardUrl}>
                                <Bell className="h-4 w-4 mr-2 shrink-0" />
                                マイ通知・他の募集案件を確認する（ログイン不要）
                            </a>
                        </Button>
                    </CardContent>
                </Card>
            )}

            {/* =========================================================
                状態3: 募集中（未アサイン） -> 選定プール明示 ＋ 即アサイン or 別日程提案
               ========================================================= */}
            {caseState === 'open' && !assignCompletedResult && (
                <>
                    {/* 案件概要＋本部選定プール強調カード */}
                    <Card className="border-sky-200 shadow-xs overflow-hidden">
                        <CardHeader className="bg-sky-50/70 border-b border-sky-100 py-3.5 px-4 sm:px-5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge className="bg-sky-600 text-white hover:bg-sky-600 text-[11px]">
                                        募集中
                                    </Badge>
                                    {leadSummary.isNinetyMinutes && (
                                        <Badge
                                            variant="outline"
                                            className="bg-amber-50 text-amber-800 border-amber-200 text-[11px] font-bold"
                                        >
                                            90分体験希望
                                        </Badge>
                                    )}
                                    {leadSummary.hasSecondStudent && (
                                        <Badge
                                            variant="outline"
                                            className="bg-indigo-50 text-indigo-800 border-indigo-200 text-[11px] font-bold"
                                        >
                                            2名同時
                                        </Badge>
                                    )}
                                    {leadSummary.isFlexibleLocation && (
                                        <Badge
                                            variant="outline"
                                            className="bg-emerald-50 text-emerald-800 border-emerald-200 text-[11px] font-bold gap-1"
                                        >
                                            <Car className="h-3 w-3 shrink-0" />
                                            移動・会場提案歓迎
                                        </Badge>
                                    )}
                                </div>
                            </div>
                            <CardTitle className="text-base sm:text-lg font-bold text-slate-900">
                                {leadSummary.displayName}
                                <span className="ml-2 text-xs font-normal text-slate-600">
                                    （{leadSummary.gender || '性別未設定'} / {leadSummary.ageLabel || '年齢未設定'}）
                                </span>
                            </CardTitle>
                        </CardHeader>

                        <CardContent className="p-4 sm:p-5 space-y-3.5 text-xs sm:text-sm">
                            {/* 本部選定・予定プール（候補施設）ハイライト */}
                            <div className="rounded-xl bg-sky-50/90 border border-sky-200 p-3.5 space-y-2">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <span className="text-xs font-bold text-sky-900 flex items-center gap-1.5">
                                        <MapPin className="h-4 w-4 text-sky-600 shrink-0" />
                                        予定プール（候補施設）
                                    </span>
                                    {leadSummary.area && (
                                        <span className="text-[11px] text-sky-800 font-medium">
                                            希望エリア/駅: {leadSummary.area}
                                        </span>
                                    )}
                                </div>

                                {candidates.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5">
                                        {candidates.map((loc, idx) => (
                                            <span
                                                key={loc}
                                                className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-sky-300 px-2.5 py-1.5 text-xs font-bold text-slate-900 shadow-2xs"
                                            >
                                                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-sky-600 text-[10px] font-bold text-white shrink-0">
                                                    {idx + 1}
                                                </span>
                                                {loc}
                                            </span>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-slate-700 font-medium">
                                        {leadSummary.lessonLocation || '近隣施設（対応可能なプールをご提案いただけます）'}
                                    </p>
                                )}
                            </div>

                            {/* お客様の希望日時 */}
                            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5">
                                <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                                    <Calendar className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                    お客様の希望日時
                                </div>
                                <div className="space-y-1 text-xs text-slate-800 font-medium">
                                    <div>① {leadSummary.datetime1 || '未指定'}</div>
                                    {leadSummary.datetime2 && <div>② {leadSummary.datetime2}</div>}
                                    {leadSummary.datetime3 && <div>③ {leadSummary.datetime3}</div>}
                                    {leadSummary.availableTimes && (
                                        <div className="text-slate-600 pt-1 border-t border-slate-200/70">
                                            可能な曜日・時間帯: {leadSummary.availableTimes}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* 泳力・メモ */}
                            {(leadSummary.skillLevel || leadSummary.concern || leadSummary.notes) && (
                                <div className="space-y-1.5 text-xs text-slate-700 bg-slate-50/60 rounded-xl border border-slate-100 p-3">
                                    {leadSummary.skillLevel && (
                                        <div>
                                            <span className="font-semibold text-slate-500">泳力・目標: </span>
                                            {leadSummary.skillLevel}
                                        </div>
                                    )}
                                    {leadSummary.concern && (
                                        <div>
                                            <span className="font-semibold text-slate-500">お悩み: </span>
                                            {leadSummary.concern}
                                        </div>
                                    )}
                                    {leadSummary.notes && (
                                        <div className="whitespace-pre-wrap">
                                            <span className="font-semibold text-slate-500">備考: </span>
                                            {leadSummary.notes}
                                        </div>
                                    )}
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    {/* アクション切替タブ（即アサイン確定 vs 別日程・別会場提案） */}
                    <div
                        role="tablist"
                        aria-label="案件への回答方法を選択"
                        className="flex overflow-x-auto bg-white rounded-xl border border-slate-200 p-1 gap-1"
                    >
                        <button
                            type="button"
                            role="tab"
                            id="quick-tab-assign"
                            aria-selected={openActionTab === 'assign'}
                            onClick={() => setOpenActionTab('assign')}
                            className={`flex-1 min-w-[150px] min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors relative whitespace-nowrap ${
                                openActionTab === 'assign'
                                    ? 'bg-slate-900 text-white after:content-[""] after:absolute after:inset-x-3 after:bottom-1 after:border-b-2 after:border-sky-400'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                            }`}
                        >
                            ✅ 希望日時で即アサイン
                        </button>
                        <button
                            type="button"
                            role="tab"
                            id="quick-tab-propose"
                            aria-selected={openActionTab === 'propose'}
                            onClick={() => setOpenActionTab('propose')}
                            className={`flex-1 min-w-[150px] min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors relative whitespace-nowrap ${
                                openActionTab === 'propose'
                                    ? 'bg-sky-700 text-white after:content-[""] after:absolute after:inset-x-3 after:bottom-1 after:border-b-2 after:border-white'
                                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                            }`}
                        >
                            📅 別日程・別会場を提案
                        </button>
                    </div>

                    {openActionTab === 'assign' ? (
                        <div role="tabpanel" aria-labelledby="quick-tab-assign">
                            <Card className="border-slate-200 shadow-xs overflow-hidden">
                                <CardHeader className="pb-3">
                                    <CardTitle className="text-base font-bold text-slate-900">
                                        希望日時・選定プールで即アサイン確定
                                    </CardTitle>
                                    <CardDescription className="text-xs leading-relaxed">
                                        ポータルへのログイン不要で、その場であなたの担当として体験レッスンを確定します。
                                    </CardDescription>
                                </CardHeader>

                                <CardContent className="space-y-4">
                                    {/* 1. 希望日の選択 */}
                                    <div className="space-y-2">
                                        <label className="text-xs font-bold text-slate-800 block">
                                            1. 実施する希望日を選択
                                        </label>
                                        <Select
                                            value={dateChoice}
                                            onValueChange={(v) =>
                                                handleDateChoiceChange(v as '1' | '2' | '3' | 'custom')
                                            }
                                        >
                                            <SelectTrigger className="h-11 min-h-[44px] text-xs sm:text-sm bg-slate-50/70">
                                                <SelectValue placeholder="希望日を選択" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {leadSummary.datetime1 && (
                                                    <SelectItem value="1" className="text-xs sm:text-sm py-2.5">
                                                        ① {formatLeadDateLabel(leadSummary.datetime1)}
                                                    </SelectItem>
                                                )}
                                                {leadSummary.datetime2 && (
                                                    <SelectItem value="2" className="text-xs sm:text-sm py-2.5">
                                                        ② {formatLeadDateLabel(leadSummary.datetime2)}
                                                    </SelectItem>
                                                )}
                                                {leadSummary.datetime3 && (
                                                    <SelectItem value="3" className="text-xs sm:text-sm py-2.5">
                                                        ③ {formatLeadDateLabel(leadSummary.datetime3)}
                                                    </SelectItem>
                                                )}
                                                <SelectItem value="custom" className="text-xs sm:text-sm py-2.5">
                                                    日付を直接指定する（調整済み等）
                                                </SelectItem>
                                            </SelectContent>
                                        </Select>

                                        {needsDateInput && (
                                            <div className="pt-1 space-y-1">
                                                <label className="text-xs font-medium text-slate-600 block">
                                                    レッスン実施日
                                                </label>
                                                <Input
                                                    type="date"
                                                    value={customDateStr}
                                                    onChange={(e) => setCustomDateStr(e.target.value)}
                                                    className="h-11 min-h-[44px] text-sm bg-white"
                                                />
                                            </div>
                                        )}
                                    </div>

                                    {/* 2. 開始時刻の選択 */}
                                    <div className="space-y-2">
                                        <label className="text-xs font-bold text-slate-800 block">
                                            2. レッスン開始時刻（{durationMinutes}分枠）
                                        </label>
                                        <div className="grid grid-cols-[1fr_auto_1fr] sm:flex items-center gap-2">
                                            <Select
                                                value={String(startHour)}
                                                onValueChange={(v) => setStartHour(Number(v))}
                                            >
                                                <SelectTrigger className="w-full sm:w-[100px] h-11 min-h-[44px] text-xs sm:text-sm bg-white">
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
                                            <span className="text-xs font-bold text-slate-500">:</span>
                                            <Select
                                                value={String(startMinute)}
                                                onValueChange={(v) => setStartMinute(Number(v))}
                                            >
                                                <SelectTrigger className="w-full sm:w-[100px] h-11 min-h-[44px] text-xs sm:text-sm bg-white">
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
                                            <span className="col-span-3 sm:col-span-1 text-xs font-semibold text-slate-700 tabular-nums">
                                                → {endTimeLabel}終了
                                            </span>
                                        </div>

                                        {confirmedDateTimePreview && (
                                            <div className="rounded-lg bg-sky-50 border border-sky-200 px-3 py-2 text-xs font-bold text-sky-900 tabular-nums">
                                                確定予定日時: {confirmedDateTimePreview}
                                            </div>
                                        )}
                                        {outsideRequested && (
                                            <p className="text-[11px] text-amber-700 flex items-center gap-1">
                                                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                                希望時間帯外の場合は「別日程・別会場を提案」タブからの提案もご利用いただけます。
                                            </p>
                                        )}
                                    </div>

                                    {/* 3. 実施プールの選択 */}
                                    <div className="space-y-2.5">
                                        <label className="text-xs font-bold text-slate-800 block">
                                            3. 実施プール（レッスン場所）の選択
                                        </label>

                                        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                                            <button
                                                type="button"
                                                disabled={candidates.length === 0}
                                                onClick={() => setLocationMode('candidate')}
                                                className={`min-h-[44px] px-2 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                                                    candidates.length === 0
                                                        ? 'text-slate-400 opacity-60 cursor-not-allowed'
                                                        : locationMode === 'candidate'
                                                          ? 'bg-white text-slate-900 shadow-2xs'
                                                          : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                            >
                                                選定候補から選ぶ
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setLocationMode('propose')}
                                                className={`min-h-[44px] px-2 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                                                    locationMode === 'propose'
                                                        ? 'bg-white text-sky-700 shadow-2xs'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                            >
                                                別プールを提案する
                                            </button>
                                        </div>

                                        {locationMode === 'candidate' && candidates.length > 0 ? (
                                            <div className="grid grid-cols-1 gap-2">
                                                {candidates.map((loc) => {
                                                    const selected = selectedCandidateLoc === loc
                                                    return (
                                                        <button
                                                            key={loc}
                                                            type="button"
                                                            onClick={() => setSelectedCandidateLoc(loc)}
                                                            className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 transition-colors ${
                                                                selected
                                                                    ? 'bg-sky-600 text-white border-sky-600'
                                                                    : 'bg-white text-slate-800 border-slate-200 hover:bg-sky-50'
                                                            }`}
                                                        >
                                                            <span className="flex items-center gap-2 min-w-0">
                                                                <MapPin className="h-4 w-4 shrink-0" />
                                                                <span className="break-words">{loc}</span>
                                                            </span>
                                                            {selected && <Check className="h-4 w-4 shrink-0" />}
                                                        </button>
                                                    )
                                                })}
                                            </div>
                                        ) : (
                                            <div className="rounded-xl border border-sky-200 bg-sky-50/30 p-3 space-y-3">
                                                {coachFacilities.length > 0 && (
                                                    <div className="space-y-1.5">
                                                        <span className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                                                            <Building2 className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                                                            あなたの対応可能・実績プール
                                                        </span>
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {coachFacilities.map((fac) => {
                                                                const selected = proposedLoc === fac
                                                                return (
                                                                    <button
                                                                        key={fac}
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setProposedLoc(fac)
                                                                            setUseCustomFacilityInput(false)
                                                                        }}
                                                                        className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs flex items-center gap-1.5 text-left transition-colors ${
                                                                            selected
                                                                                ? 'bg-sky-600 text-white border-sky-600 font-bold'
                                                                                : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-50'
                                                                        }`}
                                                                    >
                                                                        {selected && (
                                                                            <Check className="h-3.5 w-3.5 shrink-0" />
                                                                        )}
                                                                        <span>{fac}</span>
                                                                    </button>
                                                                )
                                                            })}
                                                        </div>
                                                    </div>
                                                )}

                                                <div className="space-y-1.5">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                                                            <Search className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                                            {useCustomFacilityInput
                                                                ? '施設名を直接入力'
                                                                : '全登録施設から検索'}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setUseCustomFacilityInput((prev) => !prev)
                                                            }
                                                            className="min-h-[44px] px-2 text-xs text-sky-700 font-semibold hover:underline flex items-center gap-1"
                                                        >
                                                            <PenLine className="h-3.5 w-3.5 shrink-0" />
                                                            {useCustomFacilityInput
                                                                ? 'リストから選ぶ'
                                                                : '手入力に切替'}
                                                        </button>
                                                    </div>

                                                    {useCustomFacilityInput ? (
                                                        <Input
                                                            type="text"
                                                            value={proposedLoc}
                                                            onChange={(e) => setProposedLoc(e.target.value)}
                                                            placeholder="例：東京体育館プール、〇〇市民プール"
                                                            className="h-11 min-h-[44px] text-xs sm:text-sm bg-white"
                                                        />
                                                    ) : (
                                                        <div className="space-y-1.5">
                                                            <Input
                                                                type="text"
                                                                value={facilitySearch}
                                                                onChange={(e) =>
                                                                    setFacilitySearch(e.target.value)
                                                                }
                                                                placeholder="プール名で検索..."
                                                                className="h-11 min-h-[44px] text-xs sm:text-sm bg-white"
                                                            />
                                                            <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                                                                {allFacilities
                                                                    .filter(
                                                                        (f) =>
                                                                            !facilitySearch.trim() ||
                                                                            f.name
                                                                                .toLowerCase()
                                                                                .includes(
                                                                                    facilitySearch
                                                                                        .trim()
                                                                                        .toLowerCase()
                                                                                )
                                                                    )
                                                                    .map((fac) => {
                                                                        const selected =
                                                                            proposedLoc === fac.name
                                                                        return (
                                                                            <button
                                                                                key={fac.id}
                                                                                type="button"
                                                                                onClick={() =>
                                                                                    setProposedLoc(fac.name)
                                                                                }
                                                                                className={`w-full min-h-[44px] px-3 py-2 text-left text-xs flex items-center justify-between gap-2 ${
                                                                                    selected
                                                                                        ? 'bg-sky-50 text-sky-800 font-bold'
                                                                                        : 'text-slate-700 hover:bg-slate-50'
                                                                                }`}
                                                                            >
                                                                                <span className="truncate">
                                                                                    {fac.name}
                                                                                </span>
                                                                                {selected && (
                                                                                    <Check className="h-4 w-4 text-sky-600 shrink-0" />
                                                                                )}
                                                                            </button>
                                                                        )
                                                                    })}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="space-y-1">
                                                    <label className="text-xs font-semibold text-slate-600 block">
                                                        会場提案メモ（任意）
                                                    </label>
                                                    <Input
                                                        type="text"
                                                        value={locationProposalNote}
                                                        onChange={(e) =>
                                                            setLocationProposalNote(e.target.value)
                                                        }
                                                        placeholder="例：駐車場あり・最寄駅から徒歩5分です"
                                                        className="h-11 min-h-[44px] text-xs sm:text-sm bg-white"
                                                    />
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    <Button
                                        type="button"
                                        onClick={handleSelfAssign}
                                        disabled={assignSubmitting}
                                        className="w-full min-h-[48px] bg-slate-900 text-white hover:bg-slate-800 text-sm font-bold rounded-xl"
                                    >
                                        {assignSubmitting ? (
                                            <>
                                                <Loader2 className="h-4 w-4 mr-2 animate-spin shrink-0" />
                                                アサインを確定しています...
                                            </>
                                        ) : (
                                            <>
                                                <Sparkles className="h-4 w-4 mr-2 shrink-0" />
                                                この日時・プールでアサインを確定する
                                            </>
                                        )}
                                    </Button>
                                </CardContent>
                            </Card>
                        </div>
                    ) : (
                        <div role="tabpanel" aria-labelledby="quick-tab-propose">
                            <QuickScheduleProposalForm
                                token={proposalToken}
                                coachName={coachName}
                                hasGoogleCalendarConnected={hasGoogleCalendarConnected}
                                leadSummary={leadSummary}
                                coachFacilities={coachFacilities}
                                allFacilities={allFacilities}
                                existingProposals={existingProposals}
                            />
                        </div>
                    )}
                </>
            )}

            {/* ネイティブ <dialog> によるアサインキャンセル（辞退）確認モーダル */}
            <dialog
                ref={cancelDialogRef}
                aria-labelledby="quick-cancel-dialog-title"
                className="m-auto w-[calc(100vw-1.5rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/50 [overscroll-behavior:contain] backdrop:[overscroll-behavior:contain]"
            >
                <div className="p-5 space-y-4">
                    <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-100 text-rose-700 shrink-0">
                            <AlertTriangle className="h-5 w-5" />
                        </div>
                        <div className="space-y-1">
                            <h1 id="quick-cancel-dialog-title" className="text-base font-bold text-slate-900">
                                アサインをキャンセル（辞退）しますか？
                            </h1>
                            <p className="text-xs text-slate-600 leading-relaxed">
                                解除すると案件は「募集開始」へ戻り、本部およびあなたの通知履歴・メールへキャンセル控えが自動送信されます。
                            </p>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <span className="text-xs font-bold text-slate-700 block">
                            よく使う理由から選択（または下欄に入力）
                        </span>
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
                    </div>

                    <div className="space-y-1.5">
                        <label
                            htmlFor="quick-cancel-reason-input"
                            className="text-xs font-bold text-slate-700 block"
                        >
                            キャンセル理由（必須）
                        </label>
                        <Input
                            id="quick-cancel-reason-input"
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
                            onClick={closeCancelModal}
                            className="min-h-[44px] text-xs font-semibold"
                        >
                            戻る（維持する）
                        </Button>
                        <Button
                            type="button"
                            disabled={cancelSubmitting || !cancelReason.trim()}
                            onClick={handleCancelAssignment}
                            className="min-h-[44px] bg-rose-600 text-white hover:bg-rose-700 text-xs font-bold"
                        >
                            {cancelSubmitting ? (
                                <>
                                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin shrink-0" />
                                    解除処理中...
                                </>
                            ) : (
                                'アサインを解除して本部へ通知'
                            )}
                        </Button>
                    </div>
                </div>
            </dialog>
        </div>
    )
}
