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
    ChevronDown,
    ChevronUp,
    Clock,
    ExternalLink,
    FileText,
    Hand,
    Info,
    LayoutDashboard,
    Loader2,
    MapPin,
    MessageCircle,
    PenLine,
    Search,
    Send,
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
import type { CoachGender } from '@/lib/lead-schedule-proposal'
import type { ConsultationMessageItem } from '@/lib/lead-assignment-core'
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

export type QuickCaseInitialMode =
    | 'view'
    | 'assign'
    | 'propose'
    | 'cancel'
    | 'consult'
    | 'finalize'

export type QuickCaseStateKind =
    | 'open'
    | 'consultation_self'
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
    coachGender?: CoachGender | null
    coachHasLineFriendUrl: boolean
    boardUrl: string
    initialMode: QuickCaseInitialMode
    notificationId: string | null
    initialAcknowledged: boolean
    unreadLeadNotificationCount: number
    caseState: QuickCaseStateKind
    hasGoogleCalendarConnected: boolean
    isUndecidedSchedule: boolean
    requiresConsultationApproval: boolean
    hasPendingConsultationClaimByMe: boolean
    initialConsultationThread: ConsultationMessageItem[]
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

function getJstDateAfterDays(days: number): string {
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Tokyo',
    }).format(new Date(Date.now() + days * 24 * 60 * 60 * 1000))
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
    coachGender = null,
    coachHasLineFriendUrl,
    boardUrl,
    initialMode,
    notificationId,
    initialAcknowledged,
    unreadLeadNotificationCount,
    caseState,
    hasGoogleCalendarConnected,
    isUndecidedSchedule,
    requiresConsultationApproval,
    hasPendingConsultationClaimByMe,
    initialConsultationThread,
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

    // 募集中時のアクションタブ
    // - 日程未定案件: 'consult'（担当として日程相談を開始） | 'propose'（候補日程を提案）
    // - 通常希望日時あり案件: 'assign'（希望日時で即アサイン） | 'propose'（別日程提案） | 'consult'（日程相談で引き受ける）
    const resolveDefaultOpenTab = (): 'assign' | 'consult' | 'propose' => {
        if (initialMode === 'propose') return 'propose'
        if (isUndecidedSchedule) {
            return 'consult'
        }
        if (initialMode === 'consult') return 'consult'
        return 'assign'
    }
    const [openActionTab, setOpenActionTab] = useState<'assign' | 'consult' | 'propose'>(
        resolveDefaultOpenTab
    )

    // 日程未定案件で「既に合意済みの場合のみ直接確定」アコーディオン
    const [showUndecidedDirectAssign, setShowUndecidedDirectAssign] = useState(false)
    const [agreedWithCustomer, setAgreedWithCustomer] = useState(false)

    // 日程相談引き受け（先行担当アサイン）用ステート
    const [claimNote, setClaimNote] = useState('')
    const [claimSubmitting, setClaimSubmitting] = useState(false)
    const [claimPendingSubmitted, setClaimPendingSubmitted] = useState(
        hasPendingConsultationClaimByMe
    )

    // 「日程相談中（あなたの担当）」時のアクションタブ ('finalize' | 'consult')
    const [consultSelfTab, setConsultSelfTab] = useState<'finalize' | 'consult'>(
        initialMode === 'consult' ? 'consult' : 'finalize'
    )
    const [consultationThread, setConsultationThread] = useState<ConsultationMessageItem[]>(
        initialConsultationThread
    )
    const [replyMessage, setReplyMessage] = useState('')
    const [replySending, setReplySending] = useState(false)

    // 即アサイン / 合意日時での本確定フォーム共用ステート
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
        initialParsedDt?.dateStr || (isUndecidedSchedule ? '' : getJstDateAfterDays(1))
    )
    const [finalizeDateStr, setFinalizeDateStr] = useState<string>(getJstDateAfterDays(2))
    const [startHour, setStartHour] = useState<number>(initialTime.hour)
    const [startMinute, setStartMinute] = useState<number>(initialTime.minute)
    const [splitIndividual, setSplitIndividual] = useState<boolean>(true)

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

    useEffect(() => {
        if (
            initialMode === 'cancel' &&
            (caseState === 'assigned_self' || caseState === 'consultation_self') &&
            (!assignedDetail || !assignedDetail.isAllReported) &&
            cancelDialogRef.current &&
            !cancelDialogRef.current.open
        ) {
            cancelDialogRef.current.returnValue = ''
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

    const handleClaimConsultation = async () => {
        if (claimSubmitting) return
        setClaimSubmitting(true)
        try {
            const res = await fetch('/api/proposals/coach-case-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'claim_consultation',
                    token,
                    note: claimNote.trim() || null,
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                setAcknowledged(true)
                if (data.pendingAdminApproval) {
                    setClaimPendingSubmitted(true)
                    toast.success('本部へ日程相談の担当立候補を送信しました！承認後に通知が届きます。')
                } else {
                    toast.success('あなたが担当コーチに決定し、お客様へ日程相談の案内を送信しました！')
                    router.refresh()
                }
            } else {
                toast.error(data.error || '担当の引き受けに失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setClaimSubmitting(false)
        }
    }

    const handleFinalizeConsultation = async () => {
        if (!finalizeDateStr) {
            toast.error('お客様と合意したレッスン実施日を選択してください')
            return
        }
        const finalLocation = (
            locationMode === 'candidate' ? selectedCandidateLoc : proposedLoc
        ).trim()
        if (!finalLocation) {
            toast.error('確定した実施プールを選択または入力してください')
            return
        }

        setAssignSubmitting(true)
        try {
            const confirmedStartTime = `${String(startHour).padStart(2, '0')}:${String(
                startMinute
            ).padStart(2, '0')}`
            const durationMinutes: LessonDurationMinutes = leadSummary.isNinetyMinutes ? 90 : 60
            const res = await fetch('/api/proposals/coach-case-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'finalize_consultation',
                    token,
                    confirmedDate: finalizeDateStr,
                    confirmedStartTime,
                    durationMinutes,
                    splitIndividual: leadSummary.hasSecondStudent ? splitIndividual : undefined,
                    confirmedLocation: finalLocation,
                    isLocationProposal: locationMode === 'propose',
                    locationProposalNote:
                        locationMode === 'propose' && locationProposalNote.trim()
                            ? locationProposalNote.trim()
                            : null,
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                setAcknowledged(true)
                setAssignCompletedResult({
                    confirmedDatetime:
                        data.confirmedDatetime ||
                        buildConfirmedDateTime(finalizeDateStr, startHour, startMinute, durationMinutes),
                    confirmedLocation: data.confirmedLocation || finalLocation,
                    links: data.links,
                })
                toast.success('体験レッスンが本確定し、お客様へ予約確定・事前決済リンクを送信しました！')
                router.refresh()
            } else {
                toast.error(data.error || '体験確定への更新に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setAssignSubmitting(false)
        }
    }

    const handleSendConsultationReply = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!replyMessage.trim() || replySending) return
        setReplySending(true)
        try {
            const res = await fetch('/api/proposals/coach-case-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'send_consultation_message',
                    token,
                    message: replyMessage.trim(),
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                if (Array.isArray(data.thread)) {
                    setConsultationThread(data.thread)
                }
                setReplyMessage('')
                toast.success('お客様へ相談メッセージを送信しました（LINE・メールへ自動転送）')
            } else {
                toast.error(data.error || 'メッセージの送信に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setReplySending(false)
        }
    }

    const handleDateChoiceChange = (nextChoice: '1' | '2' | '3' | 'custom') => {
        setDateChoice(nextChoice)
        const dt = getTargetDtByChoice(nextChoice)
        const parsed = parseLeadDateTime(dt)
        const nextTime = getInitialStartTime(dt)
        setCustomDateStr(parsed?.dateStr || customDateStr || getJstDateAfterDays(1))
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
    const finalizeDurationPreview =
        leadSummary.hasSecondStudent && splitIndividual ? 120 : durationMinutes
    const finalizeEndLabel = minutesToTime(
        startHour * 60 + startMinute + finalizeDurationPreview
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
        if (isUndecidedSchedule && !agreedWithCustomer) {
            toast.error('お客様と具体的な日時・会場が合意済みであることを確認チェックしてください')
            return
        }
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
                    agreedWithCustomer: isUndecidedSchedule ? agreedWithCustomer : true,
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
                toast.success('担当を解除し、本部へ通知しました')
                router.refresh()
            } else {
                toast.error(data.error || '解除処理に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setCancelSubmitting(false)
        }
    }

    // 共通プール選択ピッカー
    const renderLocationPicker = () => (
        <div className="space-y-2.5">
            <label className="text-xs font-bold text-slate-800 block">
                実施プール（レッスン場所）の選択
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
                    別プールを指定・提案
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
                                            {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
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
                                {useCustomFacilityInput ? '施設名を直接入力' : '全登録施設から検索'}
                            </span>
                            <button
                                type="button"
                                onClick={() => setUseCustomFacilityInput((prev) => !prev)}
                                className="min-h-[44px] px-2 text-xs text-sky-700 font-semibold hover:underline flex items-center gap-1"
                            >
                                <PenLine className="h-3.5 w-3.5 shrink-0" />
                                {useCustomFacilityInput ? 'リストから選ぶ' : '手入力に切替'}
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
                                    onChange={(e) => setFacilitySearch(e.target.value)}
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
                                                    .includes(facilitySearch.trim().toLowerCase())
                                        )
                                        .map((fac) => {
                                            const selected = proposedLoc === fac.name
                                            return (
                                                <button
                                                    key={fac.id}
                                                    type="button"
                                                    onClick={() => setProposedLoc(fac.name)}
                                                    className={`w-full min-h-[44px] px-3 py-2 text-left text-xs flex items-center justify-between gap-2 ${
                                                        selected
                                                            ? 'bg-sky-50 text-sky-800 font-bold'
                                                            : 'text-slate-700 hover:bg-slate-50'
                                                    }`}
                                                >
                                                    <span className="truncate">{fac.name}</span>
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
                            会場メモ（任意）
                        </label>
                        <Input
                            type="text"
                            value={locationProposalNote}
                            onChange={(e) => setLocationProposalNote(e.target.value)}
                            placeholder="例：駐車場あり・最寄駅から徒歩5分です"
                            className="h-11 min-h-[44px] text-xs sm:text-sm bg-white"
                        />
                    </div>
                </div>
            )}
        </div>
    )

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
                                担当をキャンセル（解除）しました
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
                        <Button
                            asChild
                            variant="outline"
                            className="w-full min-h-[44px] bg-white text-xs font-semibold"
                        >
                            <a href={boardUrl}>マイ通知・担当ボードへ戻る</a>
                        </Button>
                    </CardContent>
                </Card>
            )}

            {/* キャンセル履歴・解除通知がある場合の明示バナー */}
            {!justCancelledInfo &&
                cancelSummary &&
                caseState !== 'assigned_self' &&
                caseState !== 'consultation_self' && (
                    <Card className="border-rose-300 bg-rose-50/60 overflow-hidden">
                        <CardHeader className="pb-2.5 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <Badge className="bg-rose-600 text-white text-[11px] hover:bg-rose-600">
                                    {cancelSummary.isReassigned
                                        ? '担当変更・アサイン解除'
                                        : 'アサインキャンセル済'}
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
                                        <span className="font-semibold">
                                            {cancelSummary.previousLocation}
                                        </span>
                                    </div>
                                )}
                                {cancelSummary.reason && (
                                    <div>
                                        <span className="text-slate-500 mr-1.5">理由:</span>
                                        <span className="font-bold text-rose-800">
                                            {cancelSummary.reason}
                                        </span>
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

            {/* 直前に即アサインまたは日程相談からの本確定が成功した場合の完了カード */}
            {assignCompletedResult && (
                <Card className="border-emerald-300 bg-emerald-50/70 overflow-hidden">
                    <CardHeader className="space-y-2 pb-3">
                        <div className="flex items-center gap-2 text-emerald-800">
                            <CheckCircle2 className="h-6 w-6 shrink-0" />
                            <CardTitle className="text-lg font-bold">
                                体験レッスンが確定しました！
                            </CardTitle>
                        </div>
                        <CardDescription className="text-xs text-emerald-900 leading-relaxed">
                            あなた宛ての確認通知およびお客様へのご予約確定・事前決済リンクを自動送信しました。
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
                状態A: 日程相談中（あなたの担当・決済前） (consultation_self)
               ========================================================= */}
            {!justCancelledInfo &&
                !assignCompletedResult &&
                caseState === 'consultation_self' &&
                assignedDetail && (
                    <>
                        <Card className="border-indigo-300 shadow-xs overflow-hidden">
                            <CardHeader className="bg-indigo-50/80 border-b border-indigo-200/80 py-4 px-4 sm:px-5 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <Badge className="bg-indigo-600 text-white hover:bg-indigo-600 text-xs font-bold gap-1">
                                        <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                                        日程相談中（あなたの担当・決済リンク送信前）
                                    </Badge>
                                    {assignedDetail.assignedAt && (
                                        <span className="text-xs text-indigo-900 font-medium tabular-nums">
                                            担当開始: {formatJstDateTime(assignedDetail.assignedAt)}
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

                            <CardContent className="p-4 sm:p-5 space-y-4 text-xs sm:text-sm">
                                <div className="rounded-xl bg-emerald-50/90 border border-emerald-200 p-3.5 space-y-1.5 text-xs text-emerald-950">
                                    <p className="font-bold flex items-center gap-1.5">
                                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                                        {coachHasLineFriendUrl
                                            ? 'お客様へあなたの公式LINE追加URLを自動案内済みです'
                                            : 'お客様へあなたの担当決定案内とWeb相談ページを送信済みです'}
                                    </p>
                                    <p className="leading-relaxed text-emerald-900">
                                        LINEまたは下のWeb相談欄で日時とプールが決まりましたら、下の
                                        <strong>「合意日時で体験確定にする」</strong>
                                        から確定してください（確定した時点でお客様へ予約確定案内と事前決済リンクが自動送信されます）。
                                    </p>
                                </div>

                                {/* 予定プール（選定候補）＆お客様の希望時間帯 */}
                                <div className="rounded-xl bg-sky-50/80 border border-sky-200 p-3.5 space-y-2 text-xs">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <span className="font-bold text-sky-900 flex items-center gap-1">
                                            <MapPin className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                                            予定プール候補
                                        </span>
                                        {assignedDetail.area && (
                                            <span className="text-sky-800 font-medium">
                                                希望エリア: {assignedDetail.area}
                                            </span>
                                        )}
                                    </div>
                                    {candidates.length > 0 ? (
                                        <div className="flex flex-wrap gap-1.5">
                                            {candidates.map((loc) => (
                                                <span
                                                    key={loc}
                                                    className="rounded-lg bg-white border border-sky-200 px-2.5 py-1 font-bold text-slate-900"
                                                >
                                                    {loc}
                                                </span>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="text-slate-700">
                                            {leadSummary.lessonLocation || '近隣施設（お客様と相談して決定）'}
                                        </p>
                                    )}
                                    {assignedDetail.availableTimes && (
                                        <div className="border-t border-sky-200/70 pt-2 text-slate-800 whitespace-pre-wrap">
                                            <span className="font-bold text-sky-900 block mb-0.5">
                                                お客様の調整しやすい曜日・時間帯:
                                            </span>
                                            {assignedDetail.availableTimes}
                                        </div>
                                    )}
                                </div>

                                {/* 生徒詳細情報 */}
                                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2 text-xs">
                                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700">
                                        <div>
                                            <span className="text-slate-400 mr-1">性別:</span>
                                            <span className="font-semibold">
                                                {assignedDetail.gender || '未設定'}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="text-slate-400 mr-1">年齢:</span>
                                            <span className="font-semibold">
                                                {assignedDetail.ageLabel || '-'}
                                                {assignedDetail.gradeLabel
                                                    ? `（${assignedDetail.gradeLabel}）`
                                                    : ''}
                                            </span>
                                        </div>
                                    </div>
                                    {assignedDetail.secondStudentName && (
                                        <div className="border-t border-slate-200/80 pt-2 font-semibold text-slate-700 flex items-center gap-1">
                                            <Users className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                                            2人目: {assignedDetail.secondStudentName} 様（
                                            {assignedDetail.secondStudentGender || '未設定'} /{' '}
                                            {assignedDetail.secondStudentAgeLabel || '-'}）
                                        </div>
                                    )}
                                    {assignedDetail.skillLevel && (
                                        <div className="border-t border-slate-200/80 pt-2">
                                            <span className="text-slate-500 font-medium">泳力・目標: </span>
                                            <span className="text-slate-800">{assignedDetail.skillLevel}</span>
                                        </div>
                                    )}
                                    {assignedDetail.concern && (
                                        <div className="border-t border-slate-200/80 pt-2">
                                            <span className="text-slate-500 font-medium">お悩み: </span>
                                            <span className="text-slate-800">{assignedDetail.concern}</span>
                                        </div>
                                    )}
                                    {assignedDetail.sanitizedNotes && (
                                        <div className="border-t border-slate-200/80 pt-2 whitespace-pre-wrap">
                                            <span className="text-slate-500 font-medium">備考: </span>
                                            <span className="text-slate-800">
                                                {assignedDetail.sanitizedNotes}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                {/* 担当辞退ボタン */}
                                <div className="border-t border-slate-100 pt-2 flex justify-end">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={openCancelModal}
                                        className="min-h-[40px] border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold"
                                    >
                                        <XCircle className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                        日程が合わないため担当を辞退して再募集に戻す
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>

                        {/* 日程相談中アクション切替タブ（合意日時で本確定 vs Web相談返信・候補枠送信） */}
                        <div
                            role="tablist"
                            aria-label="日程相談中の操作を選択"
                            className="flex overflow-x-auto bg-white rounded-xl border border-slate-200 p-1 gap-1"
                        >
                            <button
                                type="button"
                                role="tab"
                                id="consult-tab-finalize"
                                aria-selected={consultSelfTab === 'finalize'}
                                onClick={() => setConsultSelfTab('finalize')}
                                className={`flex-1 min-w-[150px] min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors relative whitespace-nowrap ${
                                    consultSelfTab === 'finalize'
                                        ? 'bg-slate-900 text-white after:content-[""] after:absolute after:inset-x-3 after:bottom-1 after:border-b-2 after:border-emerald-400'
                                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                                }`}
                            >
                                📅 合意日時で体験確定にする
                            </button>
                            <button
                                type="button"
                                role="tab"
                                id="consult-tab-message"
                                aria-selected={consultSelfTab === 'consult'}
                                onClick={() => setConsultSelfTab('consult')}
                                className={`flex-1 min-w-[150px] min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors relative whitespace-nowrap ${
                                    consultSelfTab === 'consult'
                                        ? 'bg-indigo-700 text-white after:content-[""] after:absolute after:inset-x-3 after:bottom-1 after:border-b-2 after:border-white'
                                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                                }`}
                            >
                                💬 Web相談・候補枠を送る
                            </button>
                        </div>

                        {consultSelfTab === 'finalize' ? (
                            <div role="tabpanel" aria-labelledby="consult-tab-finalize">
                                <Card className="border-slate-200 shadow-xs overflow-hidden">
                                    <CardHeader className="pb-3">
                                        <CardTitle className="text-base font-bold text-slate-900">
                                            相談で決まった日時・プールで「体験確定」にする
                                        </CardTitle>
                                        <CardDescription className="text-xs leading-relaxed">
                                            確定するとスケジュール＆Googleカレンダーへ自動登録され、お客様へ正式な予約確定案内と事前決済URLが自動送信されます。
                                        </CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-4">
                                        <div className="space-y-1.5">
                                            <label
                                                htmlFor="finalize-date-input"
                                                className="text-xs font-bold text-slate-800 block"
                                            >
                                                1. 合意したレッスン実施日
                                            </label>
                                            <Input
                                                id="finalize-date-input"
                                                type="date"
                                                value={finalizeDateStr}
                                                onChange={(e) => setFinalizeDateStr(e.target.value)}
                                                className="h-11 min-h-[44px] text-sm bg-white"
                                            />
                                        </div>

                                        <div className="space-y-2">
                                            <label className="text-xs font-bold text-slate-800 block">
                                                2. レッスン開始時刻（{finalizeDurationPreview}分）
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
                                                    → {finalizeEndLabel}終了
                                                </span>
                                            </div>
                                        </div>

                                        {leadSummary.hasSecondStudent && (
                                            <div className="space-y-1.5">
                                                <span className="text-xs font-bold text-slate-800 block">
                                                    2名受講の実施形式
                                                </span>
                                                <div className="grid grid-cols-2 gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => setSplitIndividual(true)}
                                                        className={`min-h-[42px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                                                            splitIndividual
                                                                ? 'bg-slate-900 text-white border-slate-900'
                                                                : 'bg-white text-slate-700 border-slate-200'
                                                        }`}
                                                    >
                                                        1人ずつ60分×2（120分）
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setSplitIndividual(false)}
                                                        className={`min-h-[42px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                                                            !splitIndividual
                                                                ? 'bg-slate-900 text-white border-slate-900'
                                                                : 'bg-white text-slate-700 border-slate-200'
                                                        }`}
                                                    >
                                                        2名同時ペア（60分）
                                                    </button>
                                                </div>
                                            </div>
                                        )}

                                        {renderLocationPicker()}

                                        <Button
                                            type="button"
                                            onClick={handleFinalizeConsultation}
                                            disabled={assignSubmitting}
                                            className="w-full min-h-[48px] bg-emerald-600 text-white hover:bg-emerald-700 text-sm font-bold rounded-xl"
                                        >
                                            {assignSubmitting ? (
                                                <>
                                                    <Loader2 className="h-4 w-4 mr-2 animate-spin shrink-0" />
                                                    体験確定・決済案内を送信中...
                                                </>
                                            ) : (
                                                <>
                                                    <CheckCircle2 className="h-4 w-4 mr-2 shrink-0" />
                                                    この合意日時・プールで「体験確定」にする
                                                </>
                                            )}
                                        </Button>
                                    </CardContent>
                                </Card>
                            </div>
                        ) : (
                            <div role="tabpanel" aria-labelledby="consult-tab-message">
                                <div className="space-y-4">
                                    {/* Web相談メッセージスレッド＆返信ボックス */}
                                    <Card className="border-indigo-200 shadow-xs overflow-hidden">
                                        <CardHeader className="pb-3">
                                            <CardTitle className="text-base font-bold text-slate-900">
                                                お客様とのWeb相談メッセージ（公式LINE・メール自動転送）
                                            </CardTitle>
                                            <CardDescription className="text-xs leading-relaxed">
                                                お客様がコーチ公式LINEをまだ追加していない場合でも、ここから送ったメッセージはお客様のLINE／メールへ直接届きます。
                                            </CardDescription>
                                        </CardHeader>
                                        <CardContent className="space-y-3">
                                            {consultationThread.length > 0 ? (
                                                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-2 max-h-64 overflow-y-auto text-xs">
                                                    {consultationThread.map((msg) => {
                                                        const isCoachSide =
                                                            msg.senderRole === 'coach' ||
                                                            msg.senderRole === 'admin'
                                                        return (
                                                            <div
                                                                key={msg.id}
                                                                className={`rounded-xl p-2.5 space-y-1 ${
                                                                    isCoachSide
                                                                        ? 'bg-indigo-600 text-white ml-4'
                                                                        : 'bg-white border border-slate-200 text-slate-800 mr-4'
                                                                }`}
                                                            >
                                                                <div className="flex items-center justify-between gap-2 text-[10px] opacity-80">
                                                                    <span className="font-bold">
                                                                        {msg.senderRole === 'customer'
                                                                            ? `${assignedDetail.studentFullName} 様`
                                                                            : msg.senderName || '担当コーチ'}
                                                                    </span>
                                                                    <span className="tabular-nums">
                                                                        {formatJstDateTime(msg.createdAt)}
                                                                    </span>
                                                                </div>
                                                                {msg.updatedAvailableTimes && (
                                                                    <p className="font-semibold whitespace-pre-wrap">
                                                                        {msg.updatedAvailableTimes}
                                                                    </p>
                                                                )}
                                                                {msg.message && (
                                                                    <p className="whitespace-pre-wrap leading-relaxed">
                                                                        {msg.message}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        )
                                                    })}
                                                </div>
                                            ) : (
                                                <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-3 border border-slate-100">
                                                    まだWeb上のメッセージ履歴はありません。
                                                </p>
                                            )}

                                            <form
                                                onSubmit={handleSendConsultationReply}
                                                className="space-y-2"
                                            >
                                                <textarea
                                                    rows={3}
                                                    maxLength={500}
                                                    value={replyMessage}
                                                    onChange={(e) => setReplyMessage(e.target.value)}
                                                    placeholder="例：お申し込みありがとうございます！来週土曜の10時または11時はいかがでしょうか？"
                                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                                                />
                                                <Button
                                                    type="submit"
                                                    disabled={replySending || !replyMessage.trim()}
                                                    className="w-full min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                                                >
                                                    {replySending ? (
                                                        <>
                                                            <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                                                            送信中...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Send className="h-4 w-4 mr-1.5" />
                                                            お客様へ相談メッセージを送信する
                                                        </>
                                                    )}
                                                </Button>
                                            </form>
                                        </CardContent>
                                    </Card>

                                    {/* お客様が1タップで選べる候補枠を送るフォーム */}
                                    <QuickScheduleProposalForm
                                        token={proposalToken}
                                        coachName={coachName}
                                        coachGender={coachGender}
                                        hasGoogleCalendarConnected={hasGoogleCalendarConnected}
                                        leadSummary={leadSummary}
                                        coachFacilities={coachFacilities}
                                        allFacilities={allFacilities}
                                        existingProposals={existingProposals}
                                        hideLeadSummaryCard
                                    />
                                </div>
                            </div>
                        )}
                    </>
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
                                                            : 'bg-amber-50 text-amber-800 border-emerald-200 text-[11px]'
                                                    }
                                                >
                                                    {sch.billingStatus === 'paid'
                                                        ? '体験料:決済済'
                                                        : '体験料:未決済'}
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

                        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5 text-xs">
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700">
                                <div>
                                    <span className="text-slate-400 mr-1">性別:</span>
                                    <span className="font-semibold">
                                        {assignedDetail.gender || '未設定'}
                                    </span>
                                </div>
                                <div>
                                    <span className="text-slate-400 mr-1">年齢:</span>
                                    <span className="font-semibold">
                                        {assignedDetail.ageLabel || '-'}
                                        {assignedDetail.gradeLabel
                                            ? `（${assignedDetail.gradeLabel}）`
                                            : ''}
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
                状態2: 他コーチで確定・相談中 / 案件自体がキャンセル終了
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
                                : 'この案件は他コーチで担当が決まりました（募集終了）'}
                        </CardTitle>
                        <CardDescription className="text-xs sm:text-sm leading-relaxed">
                            {caseState === 'cancelled'
                                ? '申込の取消または日程白紙化により、現在の募集・アサインは終了しています。'
                                : '他のコーチにて日程相談または体験日時が確定いたしました。ご確認ありがとうございました。'}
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
                状態3: 募集中（未アサイン）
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
                                    {isUndecidedSchedule && (
                                        <Badge className="bg-indigo-600 text-white hover:bg-indigo-600 text-[11px] font-bold">
                                            日程未定（相談希望）
                                        </Badge>
                                    )}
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
                                    （{leadSummary.gender || '性別未設定'} /{' '}
                                    {leadSummary.ageLabel || '年齢未設定'}）
                                </span>
                            </CardTitle>
                        </CardHeader>

                        <CardContent className="p-4 sm:p-5 space-y-3.5 text-xs sm:text-sm">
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
                                        {leadSummary.lessonLocation ||
                                            '近隣施設（対応可能なプールをご提案いただけます）'}
                                    </p>
                                )}
                            </div>

                            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 space-y-1.5">
                                <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                                    <Calendar className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                    お客様の希望日時・時間帯
                                </div>
                                <div className="space-y-1 text-xs text-slate-800 font-medium">
                                    <div>① {leadSummary.datetime1 || '未指定'}</div>
                                    {leadSummary.datetime2 && <div>② {leadSummary.datetime2}</div>}
                                    {leadSummary.datetime3 && <div>③ {leadSummary.datetime3}</div>}
                                    {leadSummary.availableTimes && (
                                        <div className="text-indigo-900 bg-indigo-50/70 border border-indigo-100 rounded-lg p-2.5 mt-1.5 whitespace-pre-wrap">
                                            <span className="font-bold block mb-0.5">
                                                調整しやすい曜日・時間帯：
                                            </span>
                                            {leadSummary.availableTimes}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {(leadSummary.skillLevel || leadSummary.concern || leadSummary.notes) && (
                                <div className="space-y-1.5 text-xs text-slate-700 bg-slate-50/60 rounded-xl border border-slate-100 p-3">
                                    {leadSummary.skillLevel && (
                                        <div>
                                            <span className="font-semibold text-slate-500">
                                                泳力・目標:{' '}
                                            </span>
                                            {leadSummary.skillLevel}
                                        </div>
                                    )}
                                    {leadSummary.concern && (
                                        <div>
                                            <span className="font-semibold text-slate-500">
                                                お悩み:{' '}
                                            </span>
                                            {leadSummary.concern}
                                        </div>
                                    )}
                                    {leadSummary.notes && (
                                        <div className="whitespace-pre-wrap">
                                            <span className="font-semibold text-slate-500">
                                                備考:{' '}
                                            </span>
                                            {leadSummary.notes}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* お客様からの最新追記メッセージ（募集開始中） */}
                            {consultationThread.length > 0 && (
                                <div className="rounded-xl bg-amber-50/80 border border-amber-200 p-3 space-y-1.5 text-xs">
                                    <div className="font-bold text-amber-900">
                                        お客様からの追記・ご相談メモ
                                    </div>
                                    {consultationThread.slice(-3).map((msg) => (
                                        <div
                                            key={msg.id}
                                            className="rounded-lg bg-white border border-amber-200/70 p-2 text-slate-800 space-y-0.5"
                                        >
                                            {msg.updatedAvailableTimes && (
                                                <p className="font-semibold whitespace-pre-wrap">
                                                    {msg.updatedAvailableTimes}
                                                </p>
                                            )}
                                            {msg.message && (
                                                <p className="whitespace-pre-wrap">{msg.message}</p>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    {/* アクション切替タブ */}
                    <div
                        role="tablist"
                        aria-label="案件への回答方法を選択"
                        className="flex overflow-x-auto bg-white rounded-xl border border-slate-200 p-1 gap-1"
                    >
                        {isUndecidedSchedule ? (
                            <>
                                <button
                                    type="button"
                                    role="tab"
                                    id="quick-tab-consult"
                                    aria-selected={openActionTab === 'consult'}
                                    onClick={() => setOpenActionTab('consult')}
                                    className={`flex-1 min-w-[155px] min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors relative whitespace-nowrap ${
                                        openActionTab === 'consult'
                                            ? 'bg-indigo-700 text-white after:content-[""] after:absolute after:inset-x-3 after:bottom-1 after:border-b-2 after:border-white'
                                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                                    }`}
                                >
                                    {requiresConsultationApproval
                                        ? '🙋 日程相談に立候補'
                                        : '🙋 担当として日程相談を開始'}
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
                                    📅 候補日程を提案する
                                </button>
                            </>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    role="tab"
                                    id="quick-tab-assign"
                                    aria-selected={openActionTab === 'assign'}
                                    onClick={() => setOpenActionTab('assign')}
                                    className={`flex-1 min-w-[140px] min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors relative whitespace-nowrap ${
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
                                    className={`flex-1 min-w-[140px] min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors relative whitespace-nowrap ${
                                        openActionTab === 'propose'
                                            ? 'bg-sky-700 text-white after:content-[""] after:absolute after:inset-x-3 after:bottom-1 after:border-b-2 after:border-white'
                                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                                    }`}
                                >
                                    📅 別日程・別会場を提案
                                </button>
                            </>
                        )}
                    </div>

                    {/* パネルA: 担当として日程相談を開始（案A × 案A） */}
                    {openActionTab === 'consult' && (
                        <div role="tabpanel" aria-labelledby="quick-tab-consult">
                            <Card className="border-indigo-200 shadow-xs overflow-hidden">
                                <CardHeader className="pb-3 space-y-1.5">
                                    <CardTitle className="text-base font-bold text-slate-900">
                                        {requiresConsultationApproval
                                            ? '日程相談の担当コーチに立候補する（本部承認制）'
                                            : '担当コーチとして日程相談を引き受ける（ログイン不要）'}
                                    </CardTitle>
                                    <CardDescription className="text-xs leading-relaxed">
                                        {requiresConsultationApproval
                                            ? '女性コーチ希望・ご指名等の条件が含まれる案件のため、立候補を本部へ送信し、承認後に担当決定＆お客様へあなたの公式LINEが案内されます。'
                                            : 'お客様とまだ日時が決まっていなくても、先にあなたが担当コーチに決定し、お客様へあなたの公式LINE追加URLを自動案内します（この時点では請求枠やカレンダー本予定は作られません）。'}
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4 text-xs">
                                    {claimPendingSubmitted ? (
                                        <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-1.5 text-amber-950">
                                            <div className="font-bold flex items-center gap-1.5 text-sm">
                                                <Clock className="h-4 w-4 text-amber-600 shrink-0" />
                                                本部へ担当立候補を送信済みです
                                            </div>
                                            <p className="leading-relaxed">
                                                事務局が確認のうえ担当決定すると、Google Chat・メール・個人LINEへすぐに通知が届きます。
                                            </p>
                                        </div>
                                    ) : (
                                        <>
                                            <div className="rounded-xl bg-indigo-50/70 border border-indigo-200/80 p-3.5 space-y-1.5 text-indigo-950 leading-relaxed">
                                                <p className="font-bold">担当開始後の流れ（3ステップ）</p>
                                                <p>
                                                    1. お客様へ<strong>あなたの公式LINE URL</strong>
                                                    （およびWeb相談リンク）が即座に案内されます。
                                                </p>
                                                <p>
                                                    2. LINE（またはこのページ）でお客様とご希望日時・プールをすり合わせます。
                                                </p>
                                                <p>
                                                    3. 日時が決まったらこのページから10秒で
                                                    <strong>「体験確定」</strong>
                                                    にすると、お客様へ決済リンクが自動送信されます。
                                                </p>
                                            </div>

                                            <div className="space-y-1.5">
                                                <label
                                                    htmlFor="claim-consult-note"
                                                    className="text-xs font-bold text-slate-700 block"
                                                >
                                                    対応しやすい曜日・一言メモ（任意）
                                                </label>
                                                <Input
                                                    id="claim-consult-note"
                                                    type="text"
                                                    maxLength={200}
                                                    value={claimNote}
                                                    onChange={(e) => setClaimNote(e.target.value)}
                                                    placeholder="例：土曜午前・水曜夕方で柔軟に調整可能です"
                                                    className="h-11 bg-white text-xs sm:text-sm"
                                                />
                                            </div>

                                            <Button
                                                type="button"
                                                disabled={claimSubmitting}
                                                onClick={handleClaimConsultation}
                                                className="w-full min-h-[48px] bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl"
                                            >
                                                {claimSubmitting ? (
                                                    <>
                                                        <Loader2 className="h-4 w-4 mr-2 animate-spin shrink-0" />
                                                        送信中...
                                                    </>
                                                ) : (
                                                    <>
                                                        <Hand className="h-4 w-4 mr-2 shrink-0" />
                                                        {requiresConsultationApproval
                                                            ? '日程相談の担当に立候補する'
                                                            : '担当コーチとして日程相談を開始する'}
                                                    </>
                                                )}
                                            </Button>
                                        </>
                                    )}
                                </CardContent>
                            </Card>

                            {/* 日程未定案件で既に合意済みの場合のみ開ける直接確定アコーディオン（誤確定防止ガード付き） */}
                            {isUndecidedSchedule && (
                                <div className="mt-3 rounded-xl border border-slate-200 bg-white overflow-hidden">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setShowUndecidedDirectAssign((prev) => !prev)
                                        }
                                        className="w-full min-h-[44px] px-4 py-3 flex items-center justify-between gap-2 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50"
                                    >
                                        <span>
                                            既にお客様と具体的な日時・プールが合意済みの場合はこちら
                                        </span>
                                        {showUndecidedDirectAssign ? (
                                            <ChevronUp className="h-4 w-4 shrink-0" />
                                        ) : (
                                            <ChevronDown className="h-4 w-4 shrink-0" />
                                        )}
                                    </button>
                                    {showUndecidedDirectAssign && (
                                        <div className="p-4 border-t border-slate-100 space-y-4">
                                            <label className="flex items-start gap-2.5 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={agreedWithCustomer}
                                                    onChange={(e) =>
                                                        setAgreedWithCustomer(e.target.checked)
                                                    }
                                                    className="mt-0.5 h-4 w-4 accent-slate-900 shrink-0"
                                                />
                                                <span className="leading-relaxed font-semibold">
                                                    お客様（または事務局）と下記の日時・会場で合意済みであることを確認しました（確定すると即時決済リンクが送信されます）
                                                </span>
                                            </label>

                                            <div className="space-y-1.5">
                                                <label className="text-xs font-bold text-slate-800 block">
                                                    合意済みのレッスン実施日
                                                </label>
                                                <Input
                                                    type="date"
                                                    value={customDateStr}
                                                    onChange={(e) => setCustomDateStr(e.target.value)}
                                                    className="h-11 bg-white text-sm"
                                                />
                                            </div>

                                            <div className="space-y-1.5">
                                                <label className="text-xs font-bold text-slate-800 block">
                                                    開始時刻（{durationMinutes}分）
                                                </label>
                                                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                                                    <Select
                                                        value={String(startHour)}
                                                        onValueChange={(v) => setStartHour(Number(v))}
                                                    >
                                                        <SelectTrigger className="h-11 bg-white text-xs sm:text-sm">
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
                                                    <span className="text-xs font-bold text-slate-500">
                                                        :
                                                    </span>
                                                    <Select
                                                        value={String(startMinute)}
                                                        onValueChange={(v) =>
                                                            setStartMinute(Number(v))
                                                        }
                                                    >
                                                        <SelectTrigger className="h-11 bg-white text-xs sm:text-sm">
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

                                            {renderLocationPicker()}

                                            <Button
                                                type="button"
                                                disabled={
                                                    assignSubmitting ||
                                                    !agreedWithCustomer ||
                                                    !customDateStr
                                                }
                                                onClick={handleSelfAssign}
                                                className="w-full min-h-[46px] bg-slate-900 text-white hover:bg-slate-800 text-xs sm:text-sm font-bold"
                                            >
                                                {assignSubmitting
                                                    ? '確定中...'
                                                    : '合意済み日時で体験確定にする'}
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* パネルB: 希望日時で即アサイン（具体的な希望日がある案件用） */}
                    {openActionTab === 'assign' && !isUndecidedSchedule && (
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
                                    <div className="space-y-2">
                                        <label className="text-xs font-bold text-slate-800 block">
                                            1. 実施する希望日を選択
                                        </label>
                                        <Select
                                            value={dateChoice}
                                            onValueChange={(v) =>
                                                handleDateChoiceChange(
                                                    v as '1' | '2' | '3' | 'custom'
                                                )
                                            }
                                        >
                                            <SelectTrigger className="h-11 min-h-[44px] text-xs sm:text-sm bg-slate-50/70">
                                                <SelectValue placeholder="希望日を選択" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {leadSummary.datetime1 && (
                                                    <SelectItem
                                                        value="1"
                                                        className="text-xs sm:text-sm py-2.5"
                                                    >
                                                        ① {formatLeadDateLabel(leadSummary.datetime1)}
                                                    </SelectItem>
                                                )}
                                                {leadSummary.datetime2 && (
                                                    <SelectItem
                                                        value="2"
                                                        className="text-xs sm:text-sm py-2.5"
                                                    >
                                                        ② {formatLeadDateLabel(leadSummary.datetime2)}
                                                    </SelectItem>
                                                )}
                                                {leadSummary.datetime3 && (
                                                    <SelectItem
                                                        value="3"
                                                        className="text-xs sm:text-sm py-2.5"
                                                    >
                                                        ③ {formatLeadDateLabel(leadSummary.datetime3)}
                                                    </SelectItem>
                                                )}
                                                <SelectItem
                                                    value="custom"
                                                    className="text-xs sm:text-sm py-2.5"
                                                >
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

                                    {renderLocationPicker()}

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
                    )}

                    {/* パネルC: 候補日程を提案 */}
                    {openActionTab === 'propose' && (
                        <div role="tabpanel" aria-labelledby="quick-tab-propose">
                            <QuickScheduleProposalForm
                                token={proposalToken}
                                coachName={coachName}
                                coachGender={coachGender}
                                hasGoogleCalendarConnected={hasGoogleCalendarConnected}
                                leadSummary={leadSummary}
                                coachFacilities={coachFacilities}
                                allFacilities={allFacilities}
                                existingProposals={existingProposals}
                                hideLeadSummaryCard
                            />
                        </div>
                    )}
                </>
            )}

            {/* ネイティブ <dialog> によるアサイン／担当キャンセル確認モーダル */}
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
                            <h1
                                id="quick-cancel-dialog-title"
                                className="text-base font-bold text-slate-900"
                            >
                                担当をキャンセル（辞退）しますか？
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
                                '担当を解除して本部へ通知'
                            )}
                        </Button>
                    </div>
                </div>
            </dialog>
        </div>
    )
}
