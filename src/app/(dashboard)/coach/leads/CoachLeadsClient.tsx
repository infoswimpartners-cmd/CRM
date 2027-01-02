'use client'

import { useState, useEffect, useTransition, useMemo, useCallback, useRef } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
    ChevronLeft,
    MapPin,
    Calendar,
    Info,
    Lock,
    Car,
    Search,
    Sparkles,
    Building2,
    PenLine,
    Check,
    CheckCircle2,
    CreditCard,
    FileText,
    History,
    UserCheck,
    Users,
    RefreshCw,
    SlidersHorizontal,
    AlertCircle,
    AlertTriangle,
    Bookmark,
    Copy,
    ExternalLink,
    Hand,
    Loader2,
    MessageCircle,
    Unlink,
    XCircle,
} from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { isUndecidedDateTime } from '@/lib/trial-form-utils'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'

import { assignLeadAction, coachCancelOwnLeadAssignmentAction } from '@/actions/leads'
import { CoachProposeScheduleDialog } from '@/components/coach/CoachProposeScheduleDialog'
import { LeadAreaFilterBar } from '@/components/leads/LeadAreaFilterBar'
import {
    OSAKA_SUB_AREA_ORDER,
    classifyLeadArea,
    countLeadsByRegion,
    countOsakaSubAreas,
    filterLeadsByRegion,
    groupLeadsByRegion,
    type LeadAreaInput,
    type LeadRegionKey,
    type OsakaSubAreaKey,
} from '@/lib/lead-area-grouping'
import {
    LessonDurationMinutes,
    parseLeadDateTime,
    formatLeadDateLabel,
    hasConfirmedTimeRange,
    START_HOUR_OPTIONS,
    START_MINUTE_OPTIONS,
    getInitialStartTime,
    buildConfirmedDateTime,
    minutesToTime,
    isOutsideRequestedRange,
} from '@/lib/lead-datetime'
import type {
    CoachLeadsData,
    CoachOpenLeadItem,
    CoachAssignedLeadItem,
    AssignedPaymentStatus,
} from '@/lib/coach-leads'

interface CoachLeadsClientProps {
    initialData: CoachLeadsData
    coachFacilities: string[]
    allFacilities: Array<{ id: string; name: string }>
    coachBoardUrl?: string
    coachBoardToken?: string
    initialPersonalLine?: {
        lineUserId: string
        displayName?: string | null
        linkedAt: string
    } | null
    quickUrlsByLeadId?: Record<
        string,
        {
            consultUrl: string
            finalizeUrl: string
            proposeUrl: string
        }
    >
}

type ActiveTab = 'open' | 'assigned'
type OpenFilter = 'all' | 'matched'

/** JST（Asia/Tokyo）基準で翌日の日付文字列（YYYY-MM-DD）を取得する */
function getJstTomorrowDateStr(): string {
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Tokyo',
    }).format(new Date(Date.now() + 24 * 60 * 60 * 1000))
}

/** JST固定で日付（YYYY/M/D）を整形するヘルパー */
function formatJstDate(isoString: string | null | undefined): string {
    if (!isoString) return '-'
    const d = new Date(isoString)
    if (isNaN(d.getTime())) return '-'
    return new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
    }).format(d)
}

/** JST固定で月日時分（M/D HH:mm）を整形するヘルパー */
function formatJstDateTimeRange(startIso: string, endIso: string | null): string {
    const start = new Date(startIso)
    if (isNaN(start.getTime())) return '-'
    const datePart = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        month: 'numeric',
        day: 'numeric',
        weekday: 'short',
    }).format(start)
    const startTime = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(start)

    if (!endIso) return `${datePart} ${startTime}`
    const end = new Date(endIso)
    if (isNaN(end.getTime())) return `${datePart} ${startTime}`
    const endTime = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(end)
    return `${datePart} ${startTime}〜${endTime}`
}

/** 決済ステータス表示用メタ情報 */
function getPaymentBadgeMeta(status: AssignedPaymentStatus): {
    label: string
    className: string
} {
    switch (status) {
        case 'paid':
            return {
                label: '体験料：決済済',
                className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            }
        case 'partial':
            return {
                label: '体験料：一部決済待ち',
                className: 'bg-amber-50 text-amber-800 border-amber-200',
            }
        case 'awaiting_payment':
            return {
                label: '体験料：決済待ち',
                className: 'bg-rose-50 text-rose-700 border-rose-200',
            }
        default:
            return {
                label: '体験枠：未作成',
                className: 'bg-slate-100 text-slate-600 border-slate-200',
            }
    }
}

/** 読み込み・更新中のカード型スケルトン */
export function CoachLeadsCardSkeleton() {
    return (
        <div className="grid gap-4 md:grid-cols-2 animate-pulse" aria-busy="true" aria-label="案件データを読み込み中">
            {[0, 1, 2, 3].map((idx) => (
                <div
                    key={idx}
                    className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-xs"
                >
                    <div className="bg-slate-50 border-b border-slate-100 p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <div className="h-5 w-32 rounded-md bg-slate-200/80" />
                            <div className="h-4 w-24 rounded-md bg-slate-200/60" />
                        </div>
                        <div className="flex gap-1.5">
                            <div className="h-5 w-20 rounded-full bg-sky-100/80" />
                            <div className="h-5 w-24 rounded-full bg-slate-200/70" />
                        </div>
                    </div>
                    <div className="p-4 space-y-3">
                        <div className="h-8 w-full rounded-lg bg-slate-100/80" />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="h-12 rounded-lg bg-slate-100/70" />
                            <div className="h-12 rounded-lg bg-slate-100/70" />
                        </div>
                        <div className="h-16 w-full rounded-lg bg-slate-100/60" />
                    </div>
                    <div className="bg-slate-50 border-t border-slate-100 p-4 flex justify-end">
                        <div className="h-11 w-full sm:w-32 rounded-xl bg-slate-200/80" />
                    </div>
                </div>
            ))}
        </div>
    )
}

export function CoachLeadsClient({
    initialData,
    coachFacilities,
    allFacilities,
    coachBoardUrl,
    coachBoardToken,
    initialPersonalLine,
    quickUrlsByLeadId,
}: CoachLeadsClientProps) {
    const router = useRouter()
    const searchParams = useSearchParams()
    const [isRefreshing, startTransition] = useTransition()

    const tabParam = searchParams.get('tab')
    const leadIdParam = searchParams.get('leadId')

    // 初期タブ判定（leadId がある場合は該当案件が存在するタブを優先）
    const resolveInitialTab = (): ActiveTab => {
        if (leadIdParam) {
            if (initialData.myAssignedLeads.some((l) => l.id === leadIdParam)) {
                return 'assigned'
            }
            if (initialData.openLeads.some((l) => l.id === leadIdParam)) {
                return 'open'
            }
        }
        return tabParam === 'assigned' ? 'assigned' : 'open'
    }

    const [activeTab, setActiveTab] = useState<ActiveTab>(resolveInitialTab)
    const [openFilter, setOpenFilter] = useState<OpenFilter>('all')
    // 募集タブ・担当タブそれぞれでエリアフィルタ状態を独立管理する
    const [openRegionFilter, setOpenRegionFilter] = useState<'all' | LeadRegionKey>('all')
    const [openOsakaSubFilter, setOpenOsakaSubFilter] = useState<'all' | OsakaSubAreaKey>('all')
    const [assignedRegionFilter, setAssignedRegionFilter] = useState<'all' | LeadRegionKey>('all')
    const [assignedOsakaSubFilter, setAssignedOsakaSubFilter] = useState<'all' | OsakaSubAreaKey>('all')
    const [highlightedLeadId, setHighlightedLeadId] = useState<string | null>(leadIdParam)

    // ログイン不要ボード・個人LINE通知連携用の状態
    const [personalLine, setPersonalLine] = useState(initialPersonalLine || null)
    const [lineLinkDraft, setLineLinkDraft] = useState<{
        code: string
        expiresAt: string
        lineDeepLinkUrl: string
    } | null>(null)
    const [lineLoading, setLineLoading] = useState(false)

    // 担当アサインキャンセル（辞退）モーダル用の状態
    const cancelDialogRef = useRef<HTMLDialogElement | null>(null)
    const [cancelTargetLead, setCancelTargetLead] = useState<CoachAssignedLeadItem | null>(null)
    const [cancelReason, setCancelReason] = useState('')
    const [cancelling, setCancelling] = useState(false)

    // 日程相談引き受け・未定誤確定ガード用の状態
    const [claimingLeadId, setClaimingLeadId] = useState<string | null>(null)
    const [pendingClaimLeadIds, setPendingClaimLeadIds] = useState<Set<string>>(() => new Set())
    const [agreedWithCustomer, setAgreedWithCustomer] = useState(false)

    // アサインダイアログ用の状態
    const [selectedLead, setSelectedLead] = useState<CoachOpenLeadItem | null>(null)
    const [selectedDateKey, setSelectedDateKey] = useState<string>('datetime1')
    const [startHour, setStartHour] = useState<number>(10)
    const [startMinute, setStartMinute] = useState<number>(0)
    const [customDateStr, setCustomDateStr] = useState('')
    const [selectedDate, setSelectedDate] = useState('')
    const [selectedLocation, setSelectedLocation] = useState('')
    const [assigning, setAssigning] = useState(false)
    const [dialogOpen, setDialogOpen] = useState(false)

    // コーチの場所提案用状態
    const [locationMode, setLocationMode] = useState<'candidate' | 'propose'>('candidate')
    const [proposedLocation, setProposedLocation] = useState('')
    const [facilitySearch, setFacilitySearch] = useState('')
    const [locationProposalNote, setLocationProposalNote] = useState('')
    const [useCustomLocationInput, setUseCustomLocationInput] = useState(false)

    // URLクエリ変化（ディープリンク遷移）に応じたタブ・フィルタ同期とスクロール
    useEffect(() => {
        if (leadIdParam) {
            // ディープリンク遷移時はエリアフィルタを解除し、対象カードが確実に表示されるようにする
            setOpenRegionFilter('all')
            setOpenOsakaSubFilter('all')
            setAssignedRegionFilter('all')
            setAssignedOsakaSubFilter('all')

            const inAssigned = initialData.myAssignedLeads.some((l) => l.id === leadIdParam)
            const inOpen = initialData.openLeads.some((l) => l.id === leadIdParam)
            if (inAssigned) {
                setActiveTab('assigned')
            } else if (inOpen) {
                setActiveTab('open')
                setOpenFilter('all')
            }
            setHighlightedLeadId(leadIdParam)
        } else if (tabParam === 'assigned' || tabParam === 'open') {
            setActiveTab(tabParam)
        }
    }, [leadIdParam, tabParam, initialData.myAssignedLeads, initialData.openLeads])

    // ハイライト対象の案件カードへスクロールし、一定時間後にリングを解除する
    useEffect(() => {
        if (!highlightedLeadId) return
        const scrollTimer = window.setTimeout(() => {
            const targetEl = document.getElementById(`lead-card-${highlightedLeadId}`)
            if (targetEl) {
                targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }
        }, 120)

        const clearTimer = window.setTimeout(() => {
            setHighlightedLeadId(null)
        }, 3500)

        return () => {
            window.clearTimeout(scrollTimer)
            window.clearTimeout(clearTimer)
        }
    }, [highlightedLeadId, activeTab])

    // タブ切替時に URL クエリも同期（スクロール位置を維持）
    const handleTabChange = (nextTab: ActiveTab) => {
        setActiveTab(nextTab)
        const params = new URLSearchParams(searchParams.toString())
        params.set('tab', nextTab)
        params.delete('leadId')
        router.replace(`/coach/leads?${params.toString()}`, { scroll: false })
    }

    // 手動リフレッシュ
    const handleRefresh = () => {
        startTransition(() => {
            router.refresh()
        })
    }

    const { displaySettings } = initialData
    const isLessonLocationShown = (displaySettings.lesson_location || 'show') === 'show'

    // 募集案件・担当案件それぞれのエリア分類用入力抽出ヘルパー（サーバー側PIIマスク設定を尊重）
    const getOpenLeadAreaInput = useCallback(
        (lead: CoachOpenLeadItem): LeadAreaInput => ({
            area: lead.area,
            lesson_location: lead.lesson_location,
            candidateLocations: isLessonLocationShown ? lead.candidateLocations : [],
        }),
        [isLessonLocationShown]
    )

    const getAssignedLeadAreaInput = useCallback(
        (lead: CoachAssignedLeadItem): LeadAreaInput => ({
            area: lead.area,
            lesson_location: lead.lesson_location,
            confirmed_location: lead.confirmed_location,
        }),
        []
    )

    // 募集タブ：まず「すべて / エリア適合のみ」を適用してから地域別件数・サブエリアを算出（直交設計）
    const baseOpenLeads = useMemo(() => {
        if (openFilter === 'matched') {
            return initialData.openLeads.filter((l) => l.isAreaMatched)
        }
        return initialData.openLeads
    }, [initialData.openLeads, openFilter])

    const openRegionCounts = useMemo(
        () => countLeadsByRegion(baseOpenLeads, getOpenLeadAreaInput),
        [baseOpenLeads, getOpenLeadAreaInput]
    )

    const openOsakaSubCounts = useMemo(
        () => countOsakaSubAreas(baseOpenLeads, getOpenLeadAreaInput),
        [baseOpenLeads, getOpenLeadAreaInput]
    )

    const openActiveSubAreaCount = useMemo(
        () => OSAKA_SUB_AREA_ORDER.filter((key) => openOsakaSubCounts[key] > 0).length,
        [openOsakaSubCounts]
    )

    const effectiveOpenOsakaSubFilter: 'all' | OsakaSubAreaKey =
        openRegionFilter === 'osaka' && openActiveSubAreaCount >= 2 ? openOsakaSubFilter : 'all'

    // 大阪の有効サブエリアが2未満で下段バー非表示時は選択中サブフィルタを自動リセットして0件固着を防ぐ
    useEffect(() => {
        if (
            openOsakaSubFilter !== 'all' &&
            (openRegionFilter !== 'osaka' || openActiveSubAreaCount < 2)
        ) {
            setOpenOsakaSubFilter('all')
        }
    }, [openOsakaSubFilter, openRegionFilter, openActiveSubAreaCount])

    const filteredOpenLeads = useMemo(
        () =>
            filterLeadsByRegion(
                baseOpenLeads,
                getOpenLeadAreaInput,
                openRegionFilter,
                effectiveOpenOsakaSubFilter
            ),
        [baseOpenLeads, getOpenLeadAreaInput, openRegionFilter, effectiveOpenOsakaSubFilter]
    )

    const openRegionGroups = useMemo(() => {
        if (openRegionFilter !== 'all') return []
        return groupLeadsByRegion(filteredOpenLeads, getOpenLeadAreaInput)
    }, [filteredOpenLeads, getOpenLeadAreaInput, openRegionFilter])

    // 担当タブ：担当案件が2件以上ある場合のみエリアフィルタを有効化
    const showAssignedAreaFilter = initialData.myAssignedLeads.length >= 2

    const assignedRegionCounts = useMemo(
        () => countLeadsByRegion(initialData.myAssignedLeads, getAssignedLeadAreaInput),
        [initialData.myAssignedLeads, getAssignedLeadAreaInput]
    )

    const assignedOsakaSubCounts = useMemo(
        () => countOsakaSubAreas(initialData.myAssignedLeads, getAssignedLeadAreaInput),
        [initialData.myAssignedLeads, getAssignedLeadAreaInput]
    )

    const assignedActiveSubAreaCount = useMemo(
        () => OSAKA_SUB_AREA_ORDER.filter((key) => assignedOsakaSubCounts[key] > 0).length,
        [assignedOsakaSubCounts]
    )

    const effectiveAssignedOsakaSubFilter: 'all' | OsakaSubAreaKey =
        assignedRegionFilter === 'osaka' && assignedActiveSubAreaCount >= 2
            ? assignedOsakaSubFilter
            : 'all'

    useEffect(() => {
        if (
            assignedOsakaSubFilter !== 'all' &&
            (!showAssignedAreaFilter ||
                assignedRegionFilter !== 'osaka' ||
                assignedActiveSubAreaCount < 2)
        ) {
            setAssignedOsakaSubFilter('all')
        }
    }, [
        assignedOsakaSubFilter,
        showAssignedAreaFilter,
        assignedRegionFilter,
        assignedActiveSubAreaCount,
    ])

    const filteredAssignedLeads = useMemo(() => {
        if (!showAssignedAreaFilter) {
            return initialData.myAssignedLeads
        }
        return filterLeadsByRegion(
            initialData.myAssignedLeads,
            getAssignedLeadAreaInput,
            assignedRegionFilter,
            effectiveAssignedOsakaSubFilter
        )
    }, [
        showAssignedAreaFilter,
        initialData.myAssignedLeads,
        getAssignedLeadAreaInput,
        assignedRegionFilter,
        effectiveAssignedOsakaSubFilter,
    ])

    const assignedRegionGroups = useMemo(() => {
        if (!showAssignedAreaFilter || assignedRegionFilter !== 'all') return []
        return groupLeadsByRegion(filteredAssignedLeads, getAssignedLeadAreaInput)
    }, [
        showAssignedAreaFilter,
        assignedRegionFilter,
        filteredAssignedLeads,
        getAssignedLeadAreaInput,
    ])

    // 指定された日付・開始時刻・所要時間から確定日時文字列を再計算・同期するヘルパー
    const syncConfirmedDateTime = (
        dateStr: string,
        hour: number,
        minute: number,
        duration: LessonDurationMinutes
    ) => {
        setSelectedDate(buildConfirmedDateTime(dateStr, hour, minute, duration))
    }

    // ダイアログを開く際の初期状態をセットアップするヘルパー
    const initializeDialogForLead = (lead: CoachOpenLeadItem) => {
        setSelectedLead(lead)
        setAgreedWithCustomer(false)
        let defaultKey = 'datetime1'
        if (!lead.datetime1 || isUndecidedDateTime(lead.datetime1)) {
            if (lead.datetime2 && !isUndecidedDateTime(lead.datetime2)) defaultKey = 'datetime2'
            else if (lead.datetime3 && !isUndecidedDateTime(lead.datetime3)) defaultKey = 'datetime3'
            else defaultKey = 'custom'
        }
        setSelectedDateKey(defaultKey)

        const duration: LessonDurationMinutes = lead.isNinetyMinutes ? 90 : 60
        const targetDateTime =
            defaultKey === 'custom'
                ? null
                : (lead[defaultKey as 'datetime1' | 'datetime2' | 'datetime3'] as string | null)
        const parsed = parseLeadDateTime(targetDateTime)
        const fallbackTomorrow = getJstTomorrowDateStr()
        // 日程未定案件では勝手に翌日を仮セットせず、合意済み日付の明示入力を必須にする
        const initDateStr =
            parsed?.dateStr ||
            (defaultKey === 'custom' && !lead.isUndecidedSchedule ? fallbackTomorrow : '')
        const initTime = getInitialStartTime(targetDateTime)

        setCustomDateStr(initDateStr)
        setStartHour(initTime.hour)
        setStartMinute(initTime.minute)
        syncConfirmedDateTime(initDateStr, initTime.hour, initTime.minute, duration)

        const candidates = lead.candidateLocations
        if (candidates.length > 0) {
            setLocationMode('candidate')
            setSelectedLocation(candidates[0])
        } else {
            setLocationMode('propose')
            setSelectedLocation('')
        }
        setProposedLocation('')
        setFacilitySearch('')
        setLocationProposalNote('')
        setUseCustomLocationInput(false)
    }

    const handleDateKeyChange = (key: string, lead: CoachOpenLeadItem) => {
        setSelectedDateKey(key)
        const targetDateTime =
            key === 'custom'
                ? null
                : (lead[key as 'datetime1' | 'datetime2' | 'datetime3'] as string | null)
        const parsed = parseLeadDateTime(targetDateTime)
        const fallbackTomorrow = getJstTomorrowDateStr()
        const nextDateStr =
            parsed?.dateStr ||
            (key === 'custom'
                ? customDateStr || (lead.isUndecidedSchedule ? '' : fallbackTomorrow)
                : '')
        const nextTime = getInitialStartTime(targetDateTime)
        const duration: LessonDurationMinutes = lead.isNinetyMinutes ? 90 : 60

        setCustomDateStr(nextDateStr)
        setStartHour(nextTime.hour)
        setStartMinute(nextTime.minute)
        syncConfirmedDateTime(nextDateStr, nextTime.hour, nextTime.minute, duration)
    }

    const handleCustomDateChange = (nextDateStr: string, lead: CoachOpenLeadItem) => {
        const duration: LessonDurationMinutes = lead.isNinetyMinutes ? 90 : 60
        setCustomDateStr(nextDateStr)
        syncConfirmedDateTime(nextDateStr, startHour, startMinute, duration)
    }

    const handleStartHourChange = (nextHour: number, lead: CoachOpenLeadItem) => {
        const duration: LessonDurationMinutes = lead.isNinetyMinutes ? 90 : 60
        setStartHour(nextHour)
        syncConfirmedDateTime(customDateStr, nextHour, startMinute, duration)
    }

    const handleStartMinuteChange = (nextMinute: number, lead: CoachOpenLeadItem) => {
        const duration: LessonDurationMinutes = lead.isNinetyMinutes ? 90 : 60
        setStartMinute(nextMinute)
        syncConfirmedDateTime(customDateStr, startHour, nextMinute, duration)
    }

    const handleAssign = async () => {
        if (!selectedLead) return

        if (selectedLead.isUndecidedSchedule && !agreedWithCustomer) {
            toast.error('日程未定案件のため、お客様と日時・会場が合意済みであることの確認チェックを入れてください')
            return
        }

        if (!selectedDate || !hasConfirmedTimeRange(selectedDate)) {
            toast.error('具体的なレッスン日時（開始〜終了時間）を選択してください')
            return
        }

        const isProposal = locationMode === 'propose'
        const finalLocation = (isProposal ? proposedLocation : selectedLocation).trim()
        if (!finalLocation) {
            toast.error('具体的なレッスン場所を選択または入力してください')
            return
        }

        setAssigning(true)
        try {
            const res = await assignLeadAction(selectedLead.id, selectedDate, finalLocation, {
                isLocationProposal: isProposal,
                locationProposalNote:
                    isProposal && locationProposalNote.trim() ? locationProposalNote.trim() : undefined,
            })
            if (res.success) {
                const assignedId = selectedLead.id
                toast.success('アサインが確定しました！担当案件タブへ移動します。')
                setDialogOpen(false)
                setSelectedLead(null)
                setActiveTab('assigned')
                setHighlightedLeadId(assignedId)
                startTransition(() => {
                    router.replace(`/coach/leads?tab=assigned&leadId=${assignedId}`, { scroll: false })
                    router.refresh()
                })
            } else {
                toast.error(res.error || 'アサインに失敗しました')
            }
        } catch (error) {
            toast.error('エラーが発生しました')
            console.error(error)
        } finally {
            setAssigning(false)
        }
    }

    const handleClaimConsultation = async (lead: CoachOpenLeadItem) => {
        if (!coachBoardToken) {
            const fallbackUrl = quickUrlsByLeadId?.[lead.id]?.consultUrl
            if (fallbackUrl) {
                window.location.href = fallbackUrl
            }
            return
        }
        if (claimingLeadId) return
        setClaimingLeadId(lead.id)
        try {
            const res = await fetch('/api/proposals/coach-case-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    boardToken: coachBoardToken,
                    leadId: lead.id,
                    action: 'claim_consultation',
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                if (data.pendingAdminApproval) {
                    setPendingClaimLeadIds((prev) => new Set(prev).add(lead.id))
                    toast.success('本部へ日程相談の担当立候補を送信しました！承認後に通知が届きます。')
                } else {
                    toast.success(
                        'あなたが担当コーチに決定し、お客様へ公式LINE・日程相談案内を送信しました！'
                    )
                    setActiveTab('assigned')
                    setHighlightedLeadId(lead.id)
                    startTransition(() => {
                        router.replace(`/coach/leads?tab=assigned&leadId=${lead.id}`, {
                            scroll: false,
                        })
                        router.refresh()
                    })
                }
            } else {
                toast.error(data.error || '日程相談の担当登録に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setClaimingLeadId(null)
        }
    }

    const handleOpenRegionFilterChange = (next: 'all' | LeadRegionKey) => {
        setOpenRegionFilter(next)
        if (next !== 'osaka') {
            setOpenOsakaSubFilter('all')
        }
    }

    const handleAssignedRegionFilterChange = (next: 'all' | LeadRegionKey) => {
        setAssignedRegionFilter(next)
        if (next !== 'osaka') {
            setAssignedOsakaSubFilter('all')
        }
    }

    const renderOpenLeadCard = (lead: CoachOpenLeadItem) => (
        <OpenLeadCard
            key={lead.id}
            lead={lead}
            displaySettings={displaySettings}
            isHighlighted={highlightedLeadId === lead.id}
            dialogOpen={dialogOpen && selectedLead?.id === lead.id}
            onDialogOpenChange={(open) => {
                setDialogOpen(open)
                if (open) {
                    initializeDialogForLead(lead)
                } else {
                    setSelectedLead(null)
                    setSelectedDate('')
                    setSelectedLocation('')
                    setProposedLocation('')
                    setFacilitySearch('')
                    setLocationProposalNote('')
                    setUseCustomLocationInput(false)
                    setAgreedWithCustomer(false)
                }
            }}
            onTriggerClick={() => {
                initializeDialogForLead(lead)
                setDialogOpen(true)
            }}
            claimingConsultation={claimingLeadId === lead.id}
            hasPendingClaim={pendingClaimLeadIds.has(lead.id)}
            onClaimConsultation={() => handleClaimConsultation(lead)}
            agreedWithCustomer={agreedWithCustomer}
            setAgreedWithCustomer={setAgreedWithCustomer}
            // モーダル制御用 props
            selectedLead={selectedLead}
            selectedDateKey={selectedDateKey}
            startHour={startHour}
            startMinute={startMinute}
            customDateStr={customDateStr}
            selectedDate={selectedDate}
            selectedLocation={selectedLocation}
            setSelectedLocation={setSelectedLocation}
            assigning={assigning}
            coachFacilities={coachFacilities}
            allFacilities={allFacilities}
            locationMode={locationMode}
            setLocationMode={setLocationMode}
            proposedLocation={proposedLocation}
            setProposedLocation={setProposedLocation}
            facilitySearch={facilitySearch}
            setFacilitySearch={setFacilitySearch}
            locationProposalNote={locationProposalNote}
            setLocationProposalNote={setLocationProposalNote}
            useCustomLocationInput={useCustomLocationInput}
            setUseCustomLocationInput={setUseCustomLocationInput}
            onDateKeyChange={(key) => handleDateKeyChange(key, lead)}
            onCustomDateChange={(val) => handleCustomDateChange(val, lead)}
            onStartHourChange={(val) => handleStartHourChange(val, lead)}
            onStartMinuteChange={(val) => handleStartMinuteChange(val, lead)}
            onAssign={handleAssign}
            coachGender={initialData.coachGender}
            onProposalCompleted={handleRefresh}
        />
    )

    const copyToClipboard = async (text: string, label: string) => {
        try {
            await navigator.clipboard.writeText(text)
            toast.success(label)
        } catch {
            toast.error('コピーに失敗しました。URLを長押ししてコピーしてください。')
        }
    }

    const handleCreateLineLink = async () => {
        if (!coachBoardToken) return
        setLineLoading(true)
        try {
            const res = await fetch('/api/proposals/coach-board-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token: coachBoardToken,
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
        if (!coachBoardToken) return
        setLineLoading(true)
        try {
            const res = await fetch('/api/proposals/coach-board-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token: coachBoardToken,
                    action: 'check_line_link',
                }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                if (data.personalLine) {
                    setPersonalLine(data.personalLine)
                    setLineLinkDraft(null)
                    toast.success('個人LINE通知の連携が完了しました！')
                } else {
                    toast.info('まだ連携メッセージが確認できていません。LINEで送信後にもう一度押してください。')
                }
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setLineLoading(false)
        }
    }

    const handleUnlinkLine = async () => {
        if (!coachBoardToken) return
        setLineLoading(true)
        try {
            const res = await fetch('/api/proposals/coach-board-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token: coachBoardToken,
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

    const openCancelModalForLead = (lead: CoachAssignedLeadItem) => {
        setCancelTargetLead(lead)
        setCancelReason('')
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
        setCancelTargetLead(null)
    }

    const handleConfirmCancelAssignment = async () => {
        if (!cancelTargetLead || !cancelReason.trim()) {
            toast.error('キャンセル（辞退）の理由を選択または入力してください')
            return
        }
        setCancelling(true)
        try {
            let ok = false
            let errMsg = ''
            if (coachBoardToken) {
                const res = await fetch('/api/proposals/coach-board-action', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        token: coachBoardToken,
                        action: 'cancel_assignment',
                        leadId: cancelTargetLead.id,
                        reason: cancelReason.trim(),
                    }),
                })
                const data = await res.json()
                ok = res.ok && Boolean(data.success)
                errMsg = data.error || ''
            } else {
                const res = await coachCancelOwnLeadAssignmentAction({
                    leadId: cancelTargetLead.id,
                    reason: cancelReason.trim(),
                })
                ok = Boolean(res.success)
                errMsg = res.error || ''
            }

            if (ok) {
                closeCancelModal()
                toast.success('アサインを解除し、本部へ通知しました')
                startTransition(() => {
                    router.refresh()
                })
            } else {
                toast.error(errMsg || 'アサイン解除に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setCancelling(false)
        }
    }

    return (
        <div className="space-y-4 sm:space-y-6 pb-8 min-w-0">
            {/* ヘッダー行 */}
            <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <Button
                        variant="ghost"
                        size="icon"
                        asChild
                        className="h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 rounded-xl border border-slate-200/80 bg-white hover:bg-slate-50"
                    >
                        <Link href="/coach" aria-label="ダッシュボードに戻る">
                            <ChevronLeft className="h-5 w-5 text-slate-700" />
                        </Link>
                    </Button>
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 leading-tight">
                            案件紹介・担当管理
                        </h1>
                        <p className="text-xs sm:text-sm text-slate-500 leading-snug">
                            募集中の体験案件への応募と、担当確定案件の確認
                        </p>
                    </div>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={handleRefresh}
                    disabled={isRefreshing}
                    aria-label="最新の案件情報を再読み込み"
                    className="h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 rounded-xl bg-white"
                >
                    <RefreshCw className={`h-4 w-4 text-slate-600 ${isRefreshing ? 'animate-spin' : ''}`} />
                </Button>
            </div>

            {/* ログイン不要の通知・案件ボード ＆ 個人LINE通知連携バー */}
            {coachBoardUrl && (
                <div className="rounded-2xl border border-sky-200/90 bg-white p-3.5 sm:p-4 shadow-xs space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-900">
                                <Bookmark className="h-4 w-4 text-sky-600 shrink-0" />
                                <span>ログイン不要の通知・案件ボード（ブックマーク推奨）</span>
                            </div>
                            <p className="text-[11px] sm:text-xs text-slate-500 leading-relaxed">
                                ポータルに毎回ログインしなくても、アサイン確定・解除通知の履歴や担当案件を1タップで確認できます。
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                    copyToClipboard(
                                        coachBoardUrl,
                                        'ログイン不要ボードのURLをコピーしました（ブックマークやLINE Keepメモに保存できます）'
                                    )
                                }
                                className="min-h-[40px] text-xs font-semibold bg-white"
                            >
                                <Copy className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                URLをコピー
                            </Button>
                            <Button
                                asChild
                                size="sm"
                                className="min-h-[40px] bg-sky-600 text-white hover:bg-sky-700 text-xs font-bold"
                            >
                                <a href={coachBoardUrl} target="_blank" rel="noopener noreferrer">
                                    <ExternalLink className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                    ボードを開く
                                </a>
                            </Button>
                            {coachBoardToken &&
                                (personalLine ? (
                                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-900">
                                        <MessageCircle className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                        <span>
                                            個人LINE通知：連携済
                                            {personalLine.displayName
                                                ? `（${personalLine.displayName}）`
                                                : ''}
                                        </span>
                                        <button
                                            type="button"
                                            disabled={lineLoading}
                                            onClick={handleUnlinkLine}
                                            className="ml-1 text-[11px] text-slate-500 hover:text-rose-700 underline"
                                        >
                                            解除
                                        </button>
                                    </div>
                                ) : (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={lineLoading}
                                        onClick={handleCreateLineLink}
                                        className="min-h-[40px] border-emerald-300 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100/80 text-xs font-bold"
                                    >
                                        {lineLoading ? (
                                            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin shrink-0" />
                                        ) : (
                                            <MessageCircle className="h-3.5 w-3.5 mr-1.5 text-emerald-600 shrink-0" />
                                        )}
                                        個人LINE通知を連携
                                    </Button>
                                ))}
                        </div>
                    </div>

                    {lineLinkDraft && !personalLine && (
                        <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3 space-y-2 text-xs text-emerald-950">
                            <p className="font-bold">
                                下のボタンから公式LINEを開き、表示される連携メッセージをそのまま送信すると完了します。
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button
                                    asChild
                                    size="sm"
                                    className="min-h-[40px] bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-bold"
                                >
                                    <a
                                        href={lineLinkDraft.lineDeepLinkUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        <ExternalLink className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                        LINEを開いて連携送信
                                    </a>
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={lineLoading}
                                    onClick={handleCheckLineLink}
                                    className="min-h-[40px] bg-white border-emerald-300 text-emerald-900 text-xs font-semibold"
                                >
                                    連携完了を確認
                                </Button>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                        copyToClipboard(
                                            `コーチ通知連携:${lineLinkDraft.code}`,
                                            '連携コードをコピーしました。公式LINEに貼り付けて送信してください'
                                        )
                                    }
                                    className="min-h-[40px] text-xs font-semibold"
                                >
                                    <Copy className="h-3.5 w-3.5 mr-1" />
                                    コード({lineLinkDraft.code})をコピー
                                </Button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* 設定未完了時の控えめなリマインド（マッチング精度・自動通知向上） */}
            {(!initialData.hasLocationPreferences || !initialData.hasLineUrl) && (
                <div className="rounded-xl border border-amber-200/90 bg-amber-50/80 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1 text-xs text-amber-900">
                        <SlidersHorizontal className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        <span className="leading-relaxed">
                            {!initialData.hasLocationPreferences && !initialData.hasLineUrl
                                ? '対応エリア（最寄駅・プール）と公式LINE追加URLを設定すると、適合案件の優先表示と自動連絡が有効になります。'
                                : !initialData.hasLocationPreferences
                                ? '対応エリア（最寄駅・プール）を設定すると、あなたに合った案件が優先表示されます。'
                                : 'コーチのLINE友だち追加URLを設定すると、アサイン確定時にお客様へ自動案内されます。'}
                        </span>
                    </div>
                    <Button
                        variant="outline"
                        size="sm"
                        asChild
                        className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px] bg-white border-amber-300 text-amber-900 hover:bg-amber-100/70 shrink-0 font-semibold text-xs whitespace-nowrap"
                    >
                        <Link href="/coach/profile">設定を確認する</Link>
                    </Button>
                </div>
            )}

            {/* メイン 2タブ切替バー */}
            <div
                role="tablist"
                aria-label="案件表示切替"
                className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200/70"
            >
                <button
                    type="button"
                    role="tab"
                    id="tab-open-leads"
                    aria-selected={activeTab === 'open'}
                    aria-controls="panel-open-leads"
                    onClick={() => handleTabChange('open')}
                    className={`min-h-[44px] px-2 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        activeTab === 'open'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                    <span>募集中の案件</span>
                    <span
                        className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums ${
                            activeTab === 'open'
                                ? 'bg-sky-600 text-white'
                                : 'bg-slate-200 text-slate-700'
                        }`}
                    >
                        {initialData.totalOpenCount}
                    </span>
                </button>
                <button
                    type="button"
                    role="tab"
                    id="tab-assigned-leads"
                    aria-selected={activeTab === 'assigned'}
                    aria-controls="panel-assigned-leads"
                    onClick={() => handleTabChange('assigned')}
                    className={`min-h-[44px] px-2 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        activeTab === 'assigned'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                    }`}
                >
                    <span>
                        <span className="hidden sm:inline">あなたの</span>担当案件
                    </span>
                    <span
                        className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums ${
                            initialData.pendingAssignedCount > 0
                                ? 'bg-rose-600 text-white'
                                : activeTab === 'assigned'
                                ? 'bg-slate-800 text-white'
                                : 'bg-slate-200 text-slate-700'
                        }`}
                    >
                        {initialData.pendingAssignedCount}
                    </span>
                </button>
            </div>

            {/* 更新中スケルトン */}
            {isRefreshing ? (
                <CoachLeadsCardSkeleton />
            ) : activeTab === 'open' ? (
                /* ========================================
                   タブ1：募集中の案件
                   ======================================== */
                <div
                    role="tabpanel"
                    id="panel-open-leads"
                    aria-labelledby="tab-open-leads"
                    className="space-y-4"
                >
                    {/* 共通エリアフィルタバー ＋ 1タップ適合絞り込みチップ */}
                    <LeadAreaFilterBar
                        regionFilter={openRegionFilter}
                        onRegionFilterChange={handleOpenRegionFilterChange}
                        osakaSubFilter={effectiveOpenOsakaSubFilter}
                        onOsakaSubFilterChange={setOpenOsakaSubFilter}
                        regionCounts={openRegionCounts}
                        osakaSubCounts={openOsakaSubCounts}
                        totalCount={baseOpenLeads.length}
                        extraControls={
                            <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                    type="button"
                                    aria-pressed={openFilter === 'all'}
                                    onClick={() => setOpenFilter('all')}
                                    className={`min-h-[44px] px-3.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                                        openFilter === 'all'
                                            ? 'bg-slate-900 text-white border-slate-900'
                                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                    }`}
                                >
                                    <span>すべて</span>
                                    <span className="tabular-nums opacity-85">
                                        ({initialData.totalOpenCount})
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={openFilter === 'matched'}
                                    onClick={() => setOpenFilter('matched')}
                                    className={`min-h-[44px] px-3.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                                        openFilter === 'matched'
                                            ? 'bg-sky-600 text-white border-sky-600'
                                            : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-50 hover:border-sky-200'
                                    }`}
                                >
                                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                                    <span>エリア適合のみ</span>
                                    <span className="tabular-nums opacity-90">
                                        ({initialData.matchingCount})
                                    </span>
                                </button>
                            </div>
                        }
                    />

                    {filteredOpenLeads.length === 0 ? (
                        <div className="text-center py-12 px-4 border border-slate-200 rounded-2xl bg-white text-slate-500 space-y-3">
                            <p className="text-sm font-medium text-slate-700">
                                {openRegionFilter !== 'all'
                                    ? '選択中のエリアに該当する募集案件はありません。'
                                    : openFilter === 'matched'
                                    ? '現在、あなたの登録エリアに適合する募集案件はありません。'
                                    : '現在アサイン可能な募集案件はありません。'}
                            </p>
                            <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
                                {openRegionFilter !== 'all' && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => {
                                            setOpenRegionFilter('all')
                                            setOpenOsakaSubFilter('all')
                                        }}
                                        className="w-full sm:w-auto min-h-[44px] text-xs font-semibold"
                                    >
                                        すべてのエリアを見る
                                    </Button>
                                )}
                                {openFilter === 'matched' && initialData.totalOpenCount > 0 && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => setOpenFilter('all')}
                                        className="w-full sm:w-auto min-h-[44px] text-xs font-semibold"
                                    >
                                        すべての募集案件（{initialData.totalOpenCount}件）を見る
                                    </Button>
                                )}
                            </div>
                        </div>
                    ) : openRegionFilter === 'all' && openRegionGroups.length >= 2 ? (
                        <div className="space-y-6">
                            {openRegionGroups.map((group) => (
                                <section
                                    key={group.region}
                                    aria-label={`${group.label}の募集案件`}
                                    className="space-y-3"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-slate-200/80 px-3.5 py-2 shadow-2xs">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span
                                                className={`w-1.5 h-5 rounded-full shrink-0 ${group.accentBarClassName}`}
                                                aria-hidden="true"
                                            />
                                            <MapPin
                                                className="h-4 w-4 text-slate-600 shrink-0"
                                                aria-hidden="true"
                                            />
                                            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                                                {group.label}
                                            </h2>
                                            <Badge
                                                variant="outline"
                                                className={`text-[11px] font-bold tabular-nums ${group.badgeClassName}`}
                                            >
                                                {group.items.length}件
                                            </Badge>
                                        </div>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => {
                                                setOpenRegionFilter(group.region)
                                                setOpenOsakaSubFilter('all')
                                            }}
                                            className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-sky-700 hover:bg-sky-50 hover:text-sky-800 whitespace-nowrap shrink-0"
                                        >
                                            このエリアだけ見る
                                        </Button>
                                    </div>
                                    <div className="grid gap-4 md:grid-cols-2">
                                        {group.items.map((lead) => renderOpenLeadCard(lead))}
                                    </div>
                                </section>
                            ))}
                        </div>
                    ) : (
                        <div className="grid gap-4 md:grid-cols-2">
                            {filteredOpenLeads.map((lead) => renderOpenLeadCard(lead))}
                        </div>
                    )}
                </div>
            ) : (
                /* ========================================
                   タブ2：あなたの担当案件（未報告・対応中のみ表示）
                   ======================================== */
                <div
                    role="tabpanel"
                    id="panel-assigned-leads"
                    aria-labelledby="tab-assigned-leads"
                    className="space-y-4"
                >
                    {initialData.myAssignedLeads.length === 0 ? (
                        <div className="text-center py-12 px-4 border border-slate-200 rounded-2xl bg-white text-slate-500 space-y-4">
                            <div className="space-y-1.5">
                                <p className="text-sm font-semibold text-slate-800">
                                    現在、対応中（未報告）の担当案件はありません。
                                </p>
                                <p className="text-xs text-slate-500">
                                    過去の実施・報告済みレッスンは「レッスン履歴」からご確認いただけます。
                                </p>
                            </div>
                            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
                                <Button
                                    type="button"
                                    variant="outline"
                                    asChild
                                    className="w-full sm:w-auto min-h-[44px] text-xs font-semibold"
                                >
                                    <Link href="/coach/history">
                                        <History className="h-4 w-4 mr-1.5 shrink-0" />
                                        レッスン履歴を見る
                                    </Link>
                                </Button>
                                {initialData.totalOpenCount > 0 && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => handleTabChange('open')}
                                        className="w-full sm:w-auto min-h-[44px] text-xs font-semibold"
                                    >
                                        募集中の案件（{initialData.totalOpenCount}件）を確認する
                                    </Button>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {showAssignedAreaFilter && (
                                <LeadAreaFilterBar
                                    regionFilter={assignedRegionFilter}
                                    onRegionFilterChange={handleAssignedRegionFilterChange}
                                    osakaSubFilter={effectiveAssignedOsakaSubFilter}
                                    onOsakaSubFilterChange={setAssignedOsakaSubFilter}
                                    regionCounts={assignedRegionCounts}
                                    osakaSubCounts={assignedOsakaSubCounts}
                                    totalCount={initialData.myAssignedLeads.length}
                                />
                            )}

                            {filteredAssignedLeads.length === 0 ? (
                                <div className="text-center py-12 px-4 border border-slate-200 rounded-2xl bg-white text-slate-500 space-y-3">
                                    <p className="text-sm font-medium text-slate-700">
                                        選択中のエリアに該当する担当案件はありません。
                                    </p>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => {
                                            setAssignedRegionFilter('all')
                                            setAssignedOsakaSubFilter('all')
                                        }}
                                        className="min-h-[44px] text-xs font-semibold"
                                    >
                                        すべてのエリアを見る
                                    </Button>
                                </div>
                            ) : assignedRegionFilter === 'all' && assignedRegionGroups.length >= 2 ? (
                                <div className="space-y-6">
                                    {assignedRegionGroups.map((group) => (
                                        <section
                                            key={group.region}
                                            aria-label={`${group.label}の担当案件`}
                                            className="space-y-3"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-slate-200/80 px-3.5 py-2 shadow-2xs">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <span
                                                        className={`w-1.5 h-5 rounded-full shrink-0 ${group.accentBarClassName}`}
                                                        aria-hidden="true"
                                                    />
                                                    <MapPin
                                                        className="h-4 w-4 text-slate-600 shrink-0"
                                                        aria-hidden="true"
                                                    />
                                                    <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                                                        {group.label}
                                                    </h2>
                                                    <Badge
                                                        variant="outline"
                                                        className={`text-[11px] font-bold tabular-nums ${group.badgeClassName}`}
                                                    >
                                                        {group.items.length}件
                                                    </Badge>
                                                </div>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => {
                                                        setAssignedRegionFilter(group.region)
                                                        setAssignedOsakaSubFilter('all')
                                                    }}
                                                    className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-sky-700 hover:bg-sky-50 hover:text-sky-800 whitespace-nowrap shrink-0"
                                                >
                                                    このエリアだけ見る
                                                </Button>
                                            </div>
                                            <div className="grid gap-4 md:grid-cols-2">
                                                {group.items.map((lead) => (
                                                    <AssignedLeadCard
                                                        key={lead.id}
                                                        lead={lead}
                                                        isHighlighted={highlightedLeadId === lead.id}
                                                        quickUrls={quickUrlsByLeadId?.[lead.id]}
                                                        onCancelRequest={() => openCancelModalForLead(lead)}
                                                    />
                                                ))}
                                            </div>
                                        </section>
                                    ))}
                                </div>
                            ) : (
                                <div className="grid gap-4 md:grid-cols-2">
                                    {filteredAssignedLeads.map((lead) => (
                                        <AssignedLeadCard
                                            key={lead.id}
                                            lead={lead}
                                            isHighlighted={highlightedLeadId === lead.id}
                                            quickUrls={quickUrlsByLeadId?.[lead.id]}
                                            onCancelRequest={() => openCancelModalForLead(lead)}
                                        />
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* 担当アサインキャンセル（辞退）確認モーダル（ネイティブ <dialog>） */}
            <dialog
                ref={cancelDialogRef}
                aria-labelledby="coach-portal-cancel-title"
                className="m-auto w-[calc(100vw-1.5rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/50 [overscroll-behavior:contain] backdrop:[overscroll-behavior:contain]"
            >
                <div className="p-5 space-y-4">
                    <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-100 text-rose-700 shrink-0">
                            <AlertTriangle className="h-5 w-5" />
                        </div>
                        <div className="space-y-1">
                            <h1 id="coach-portal-cancel-title" className="text-base font-bold text-slate-900">
                                {cancelTargetLead
                                    ? `${cancelTargetLead.name} 様のアサインを解除しますか？`
                                    : 'アサインをキャンセル（辞退）しますか？'}
                            </h1>
                            <p className="text-xs text-slate-600 leading-relaxed">
                                解除すると案件は「募集開始」へ戻り、本部およびあなた宛てにキャンセル通知が自動送信されます。
                            </p>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <span className="text-xs font-bold text-slate-700 block">
                            よく使う理由から選択（または下欄に入力）
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                            {[
                                '急用・体調不良のため担当できなくなった',
                                '施設（プール）の利用制限・休館が判明したため',
                                '既存スケジュールとの重複が判明したため',
                                'お客様から別日程・再調整のご相談があったため',
                            ].map((preset) => (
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
                            htmlFor="coach-portal-cancel-reason"
                            className="text-xs font-bold text-slate-700 block"
                        >
                            キャンセル理由（必須）
                        </label>
                        <Input
                            id="coach-portal-cancel-reason"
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
                            disabled={cancelling}
                            onClick={closeCancelModal}
                            className="min-h-[44px] text-xs font-semibold"
                        >
                            戻る（担当を維持）
                        </Button>
                        <Button
                            type="button"
                            disabled={cancelling || !cancelReason.trim()}
                            onClick={handleConfirmCancelAssignment}
                            className="min-h-[44px] bg-rose-600 text-white hover:bg-rose-700 text-xs font-bold"
                        >
                            {cancelling ? (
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

/* =====================================================================
   募集中の案件カード（＋アサインモーダル）
   ===================================================================== */
interface OpenLeadCardProps {
    lead: CoachOpenLeadItem
    displaySettings: CoachLeadsData['displaySettings']
    isHighlighted: boolean
    dialogOpen: boolean
    onDialogOpenChange: (open: boolean) => void
    onTriggerClick: () => void
    claimingConsultation: boolean
    hasPendingClaim: boolean
    onClaimConsultation: () => void
    agreedWithCustomer: boolean
    setAgreedWithCustomer: (checked: boolean) => void
    selectedLead: CoachOpenLeadItem | null
    selectedDateKey: string
    startHour: number
    startMinute: number
    customDateStr: string
    selectedDate: string
    selectedLocation: string
    setSelectedLocation: (loc: string) => void
    assigning: boolean
    coachFacilities: string[]
    allFacilities: Array<{ id: string; name: string }>
    locationMode: 'candidate' | 'propose'
    setLocationMode: (mode: 'candidate' | 'propose') => void
    proposedLocation: string
    setProposedLocation: (loc: string) => void
    facilitySearch: string
    setFacilitySearch: (val: string) => void
    locationProposalNote: string
    setLocationProposalNote: (val: string) => void
    useCustomLocationInput: boolean
    setUseCustomLocationInput: (updater: (prev: boolean) => boolean) => void
    onDateKeyChange: (key: string) => void
    onCustomDateChange: (val: string) => void
    onStartHourChange: (val: number) => void
    onStartMinuteChange: (val: number) => void
    onAssign: () => void
    coachGender?: CoachLeadsData['coachGender']
    onProposalCompleted: () => void
}

function OpenLeadCard({
    lead,
    displaySettings,
    isHighlighted,
    dialogOpen,
    onDialogOpenChange,
    onTriggerClick,
    claimingConsultation,
    hasPendingClaim,
    onClaimConsultation,
    agreedWithCustomer,
    setAgreedWithCustomer,
    selectedLead,
    selectedDateKey,
    startHour,
    startMinute,
    customDateStr,
    selectedDate,
    selectedLocation,
    setSelectedLocation,
    assigning,
    coachFacilities,
    allFacilities,
    locationMode,
    setLocationMode,
    proposedLocation,
    setProposedLocation,
    facilitySearch,
    setFacilitySearch,
    locationProposalNote,
    setLocationProposalNote,
    useCustomLocationInput,
    setUseCustomLocationInput,
    onDateKeyChange,
    onCustomDateChange,
    onStartHourChange,
    onStartMinuteChange,
    onAssign,
    coachGender = null,
    onProposalCompleted,
}: OpenLeadCardProps) {
    const genderMode = displaySettings.gender || 'show'
    const ageMode = displaySettings.age || 'show'
    const emailMode = displaySettings.email || 'show'
    const phoneMode = displaySettings.phone || 'show'
    const areaMode = displaySettings.area || 'show'
    const locationDisplayMode = displaySettings.lesson_location || 'show'
    const frequencyMode = displaySettings.frequency || 'show'
    const availableTimesMode = displaySettings.available_times || 'show'
    const skillLevelMode = displaySettings.skill_level || 'show'
    const notesMode = displaySettings.notes || 'show'
    const datetimeMode = displaySettings.datetime || 'show'
    const secondStudentMode = displaySettings.second_student || 'show'

    const flexInfo = lead.flexibleLocation
    const candidates = lead.candidateLocations
    const areaClassification = classifyLeadArea({
        area: lead.area,
        lesson_location: lead.lesson_location,
        candidateLocations: locationDisplayMode === 'show' ? lead.candidateLocations : [],
    })

    return (
        <Card
            id={`lead-card-${lead.id}`}
            className={`bg-white shadow-xs overflow-hidden flex flex-col rounded-2xl transition-all ${
                isHighlighted
                    ? 'border-sky-500 ring-2 ring-sky-500 ring-offset-2'
                    : lead.isAreaMatched
                    ? 'border-sky-200 ring-1 ring-sky-100/80'
                    : 'border-slate-200'
            }`}
        >
            <CardHeader
                className={`border-b py-3.5 px-4 sm:px-5 space-y-2 ${
                    lead.isAreaMatched ? 'bg-sky-50/50 border-sky-100' : 'bg-slate-50 border-slate-100'
                }`}
            >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 min-w-0">
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                        <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                            {lead.isNameHidden ? (
                                <span>匿名希望</span>
                            ) : lead.isNameMasked ? (
                                <>
                                    <Lock className="h-4 w-4 text-slate-400 shrink-0" />
                                    <span>{lead.name} 氏</span>
                                </>
                            ) : (
                                <span>{lead.name} 様</span>
                            )}
                            {lead.isExistingCustomer && (
                                <Badge
                                    variant="outline"
                                    className="text-[11px] bg-amber-50 text-amber-800 border-amber-200 font-semibold"
                                >
                                    既存顧客
                                </Badge>
                            )}
                        </CardTitle>
                        {lead.full_name_kana && (
                            <span className="text-[11px] text-slate-500 truncate">{lead.full_name_kana}</span>
                        )}
                    </div>
                    <span className="text-xs text-slate-500 font-medium whitespace-nowrap shrink-0 tabular-nums">
                        申込日: {formatJstDate(lead.created_at)}
                    </span>
                </div>

                {/* 地域識別バッジ（常時表示）＋ 適合理由・柔軟移動バッジ群 */}
                <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                        variant="outline"
                        className={`text-[11px] font-bold gap-1 whitespace-nowrap ${areaClassification.badgeClassName}`}
                    >
                        <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{areaClassification.badgeLabel}</span>
                    </Badge>
                    {lead.isAreaMatched && (
                        <Badge
                            variant="outline"
                            className="text-[11px] font-bold bg-sky-100/80 text-sky-800 border-sky-300 gap-1 whitespace-nowrap"
                        >
                            <Sparkles className="h-3 w-3 shrink-0" />
                            <span>エリア一致</span>
                        </Badge>
                    )}
                    {lead.hasPastHistoryMatch && (
                        <Badge
                            variant="outline"
                            className="text-[11px] font-bold bg-emerald-50 text-emerald-800 border-emerald-200 gap-1 whitespace-nowrap"
                        >
                            <Check className="h-3 w-3 shrink-0" />
                            <span>実績あり</span>
                        </Badge>
                    )}
                    {lead.matchedDays.length > 0 && (
                        <Badge
                            variant="outline"
                            className="text-[11px] font-semibold bg-indigo-50 text-indigo-700 border-indigo-200 whitespace-nowrap"
                        >
                            曜日一致 ({lead.matchedDays.join('・')})
                        </Badge>
                    )}
                    {flexInfo.isFlexible && flexInfo.badgeLabel && (
                        <Badge
                            variant="outline"
                            className={
                                flexInfo.isCarAvailable
                                    ? 'text-[11px] font-bold bg-amber-50 text-amber-800 border-amber-200 gap-1 whitespace-normal break-words'
                                    : 'text-[11px] font-bold bg-emerald-50 text-emerald-800 border-emerald-200 gap-1 whitespace-normal break-words'
                            }
                        >
                            {flexInfo.isCarAvailable ? (
                                <Car className="h-3 w-3 shrink-0" />
                            ) : (
                                <MapPin className="h-3 w-3 shrink-0" />
                            )}
                            <span>{flexInfo.badgeLabel}</span>
                        </Badge>
                    )}
                    {lead.scarceSchedule?.isScarce && lead.scarceSchedule.badgeLabel && (
                        <Badge
                            variant="outline"
                            className="text-[11px] font-bold bg-sky-50 text-sky-800 border-sky-200 gap-1 whitespace-normal break-words"
                        >
                            <Calendar className="h-3 w-3 shrink-0" />
                            <span>{lead.scarceSchedule.badgeLabel}</span>
                        </Badge>
                    )}
                </div>

                {lead.matchReasons.length > 0 && (
                    <p className="text-[11px] text-sky-800 bg-white/80 border border-sky-200/70 rounded-md px-2 py-1 leading-relaxed break-words">
                        一致理由: {lead.matchReasons.join(' ／ ')}
                    </p>
                )}
            </CardHeader>

            <CardContent className="p-4 sm:p-5 flex-1 space-y-3.5 text-sm min-w-0">
                {/* 基本プロフィール：性別・年齢 */}
                {(genderMode !== 'hide' || ageMode !== 'hide') && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 bg-slate-50/70 px-3 py-2 rounded-lg border border-slate-100">
                        {genderMode !== 'hide' && (
                            <div>
                                <span className="text-slate-400 mr-1">性別:</span>
                                <span className="font-semibold text-slate-700">{lead.gender || '未設定'}</span>
                            </div>
                        )}
                        {ageMode !== 'hide' && (
                            <div>
                                <span className="text-slate-400 mr-1">年齢:</span>
                                <span className="font-semibold text-slate-700">{lead.ageLabel || '-'}</span>
                            </div>
                        )}
                        {lead.isNinetyMinutes && (
                            <span className="font-bold text-amber-700">90分体験希望</span>
                        )}
                    </div>
                )}

                {/* 希望エリア・予定場所（スマホ360pxでは1列表示で文字切れ防止） */}
                {(areaMode !== 'hide' || locationDisplayMode !== 'hide') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {areaMode !== 'hide' && (
                            <div className="space-y-1 min-w-0">
                                <span className="text-xs text-slate-500 font-medium">希望エリア/駅</span>
                                <div className="flex items-start gap-1.5 text-slate-800 min-w-0">
                                    <MapPin className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                                    <span className="font-medium break-words min-w-0 flex-1">
                                        {lead.area || '未設定'}
                                    </span>
                                </div>
                            </div>
                        )}
                        {locationDisplayMode !== 'hide' && (
                            <div className="space-y-1.5 min-w-0">
                                <span className="text-xs text-slate-500 font-medium">
                                    レッスン予定場所（選定プール）
                                </span>
                                {candidates.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5">
                                        {candidates.map((loc, idx) => (
                                            <span
                                                key={loc}
                                                className="inline-flex items-center gap-1 rounded-lg bg-sky-50 border border-sky-200 px-2 py-1 text-xs font-bold text-sky-900"
                                            >
                                                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-sky-600 text-[10px] font-bold text-white shrink-0">
                                                    {idx + 1}
                                                </span>
                                                <span className="break-words">{loc}</span>
                                            </span>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="flex items-start gap-1.5 text-slate-800 min-w-0">
                                        <MapPin className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
                                        <span className="font-semibold text-sky-700 break-words min-w-0 flex-1">
                                            {lead.lesson_location || '未設定'}
                                        </span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {/* 希望日時リスト */}
                {datetimeMode !== 'hide' && (
                    <div className="space-y-1.5 border-t border-slate-100 pt-3">
                        <span className="text-xs text-slate-500 font-medium flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 shrink-0" />
                            希望日時リスト
                        </span>
                        <div className="bg-slate-50 rounded-lg p-2.5 font-mono text-xs text-slate-700 space-y-1 break-words">
                            {lead.isDatetimeMasked ? (
                                <div>***</div>
                            ) : (
                                <>
                                    {isUndecidedDateTime(lead.datetime1) && (
                                        <span className="inline-block mb-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 font-sans font-bold text-[10px]">
                                            日程未定（相談して決めたい）
                                        </span>
                                    )}
                                    <div>① {lead.datetime1 || '-'}</div>
                                    <div>② {lead.datetime2 || '-'}</div>
                                    <div>③ {lead.datetime3 || '-'}</div>
                                </>
                            )}
                        </div>
                    </div>
                )}

                {/* 連絡先（表示設定で許可されている項目のみ、マスク済み値を表示） */}
                {(phoneMode !== 'hide' || emailMode !== 'hide') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-slate-100 pt-3">
                        {phoneMode !== 'hide' && (
                            <div className="space-y-0.5 min-w-0">
                                <span className="text-xs text-slate-500 font-medium">電話番号</span>
                                <div className="text-slate-700 font-medium text-xs sm:text-sm break-all">
                                    {lead.phone || '-'}
                                </div>
                            </div>
                        )}
                        {emailMode !== 'hide' && (
                            <div className="space-y-0.5 min-w-0">
                                <span className="text-xs text-slate-500 font-medium">メールアドレス</span>
                                <div className="text-slate-700 font-medium text-xs sm:text-sm break-all">
                                    {lead.email || '-'}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* 希望頻度・可能な曜日・時間帯 */}
                {(frequencyMode !== 'hide' || availableTimesMode !== 'hide') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-slate-100 pt-3">
                        {frequencyMode !== 'hide' && (
                            <div className="space-y-0.5 min-w-0">
                                <span className="text-xs text-slate-500 font-medium">希望頻度</span>
                                <div className="text-slate-700 font-medium text-xs sm:text-sm break-words">
                                    {lead.frequency || '未設定'}
                                </div>
                            </div>
                        )}
                        {availableTimesMode !== 'hide' && (
                            <div className="space-y-0.5 min-w-0">
                                <span className="text-xs text-slate-500 font-medium">可能な曜日・時間帯</span>
                                <div className="text-slate-700 font-medium text-xs sm:text-sm break-words">
                                    {lead.available_times || '未設定'}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* 泳力・メモ */}
                {(skillLevelMode !== 'hide' || notesMode !== 'hide') && (lead.skill_level || lead.notes) && (
                    <div className="border-t border-slate-100 pt-3 space-y-2">
                        {skillLevelMode !== 'hide' && lead.skill_level && (
                            <div className="space-y-1">
                                <span className="text-xs text-slate-500 font-medium">泳力/スキル</span>
                                <p className="text-slate-700 text-xs bg-slate-50 p-2.5 rounded-lg leading-relaxed break-words">
                                    {lead.skill_level}
                                </p>
                            </div>
                        )}
                        {notesMode !== 'hide' && lead.notes && (
                            <div className="space-y-1">
                                <span className="text-xs text-slate-500 font-medium">その他要望・メモ</span>
                                <p className="text-slate-700 text-xs bg-slate-50 p-2.5 rounded-lg whitespace-pre-wrap leading-relaxed break-words">
                                    {lead.notes}
                                </p>
                            </div>
                        )}
                    </div>
                )}

                {/* 2人目の顧客情報 */}
                {secondStudentMode !== 'hide' && lead.second_student_name && (
                    <div className="border-t border-slate-100 pt-3 space-y-2">
                        <span className="text-xs text-slate-500 font-bold flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                            2人目の顧客情報
                        </span>
                        <div className="bg-slate-50 p-3 rounded-lg text-xs space-y-1.5 border border-slate-100">
                            <div>
                                <span className="text-slate-400 mr-1.5">氏名:</span>
                                <span className="font-semibold text-slate-700">
                                    {lead.isSecondStudentMasked ? `${lead.second_student_name} 氏` : `${lead.second_student_name} 様`}
                                </span>
                            </div>
                            {lead.second_student_full_name_kana && (
                                <div>
                                    <span className="text-slate-400 mr-1.5">フリガナ:</span>
                                    <span className="text-slate-600">{lead.second_student_full_name_kana}</span>
                                </div>
                            )}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div>
                                    <span className="text-slate-400 mr-1.5">性別:</span>
                                    <span className="font-semibold text-slate-700">
                                        {lead.second_student_gender || '未設定'}
                                    </span>
                                </div>
                                <div>
                                    <span className="text-slate-400 mr-1.5">年齢:</span>
                                    <span className="font-semibold text-slate-700">
                                        {lead.second_student_ageLabel || '-'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {flexInfo.isFlexible && (
                    <div className="bg-amber-50/80 border border-amber-200/80 rounded-lg p-2.5 text-xs text-amber-900 flex items-start gap-2 min-w-0">
                        <Sparkles className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        <span className="leading-relaxed break-words min-w-0 flex-1">
                            車等で移動可能な案件です。アサイン時にご自身の対応可能プールを提案できます。
                        </span>
                    </div>
                )}
                {lead.proposal_mode === 'open_broadcast' && (
                    <div className="bg-sky-50 border border-sky-200 rounded-lg p-3 text-xs text-sky-950 space-y-1 min-w-0">
                        <div className="font-bold flex items-center gap-1.5 text-sky-900">
                            <Calendar className="h-3.5 w-3.5 text-sky-700 shrink-0" />
                            <span>
                                日程提案募集中（2日間待機／{lead.proposal_auto_send_threshold || 3}件で即案内）
                            </span>
                        </div>
                        <p className="text-[11px] text-sky-900/85 leading-relaxed">
                            予定会場で対応可能な日時をご提案ください。お客様画面にはコーチ名は表示されず、「男性コーチ／女性コーチ」の性別のみ表示されます。
                        </p>
                    </div>
                )}
                {lead.myActiveProposals && lead.myActiveProposals.length > 0 && (
                    <div className="bg-emerald-50/80 border border-emerald-200 rounded-lg p-2.5 text-xs text-emerald-900 space-y-1">
                        <div className="font-bold flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                            <span>あなたが別日程を提案中（{lead.myActiveProposals.length}枠）</span>
                        </div>
                        {lead.myActiveProposals.slice(0, 2).map((p) => (
                            <div key={p.id} className="text-[11px] text-emerald-800 tabular-nums">
                                ・{p.formatted_datetime}（{p.location}）
                            </div>
                        ))}
                    </div>
                )}
            </CardContent>

            <CardFooter className="bg-slate-50 border-t border-slate-100 p-4 grid grid-cols-1 sm:flex sm:flex-row sm:flex-wrap sm:items-center sm:justify-end gap-2">
                {lead.isUndecidedSchedule && (
                    hasPendingClaim ? (
                        <span className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold whitespace-nowrap">
                            本部確認待ち（立候補済）
                        </span>
                    ) : (
                        <Button
                            type="button"
                            disabled={claimingConsultation}
                            onClick={onClaimConsultation}
                            className="w-full sm:w-auto min-h-[44px] px-4 font-bold bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl whitespace-nowrap text-xs sm:text-sm"
                        >
                            {claimingConsultation ? (
                                <>
                                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin shrink-0" />
                                    登録中...
                                </>
                            ) : (
                                <>
                                    <Hand className="h-4 w-4 mr-1.5 shrink-0" />
                                    {lead.requiresConsultationApproval
                                        ? '日程相談に立候補'
                                        : '担当として日程相談を開始'}
                                </>
                            )}
                        </Button>
                    )
                )}
                <CoachProposeScheduleDialog
                    lead={lead}
                    coachGender={coachGender}
                    coachFacilities={coachFacilities}
                    allFacilities={allFacilities}
                    onCompleted={onProposalCompleted}
                />
                <Dialog open={dialogOpen} onOpenChange={onDialogOpenChange}>
                    <DialogTrigger asChild>
                        <Button
                            type="button"
                            variant={lead.isUndecidedSchedule ? 'outline' : 'default'}
                            className={
                                lead.isUndecidedSchedule
                                    ? 'w-full sm:w-auto min-h-[44px] px-4 font-semibold bg-white border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl whitespace-nowrap text-xs'
                                    : 'w-full sm:w-auto min-h-[44px] px-6 font-semibold bg-slate-900 text-white hover:bg-slate-800 rounded-xl whitespace-nowrap'
                            }
                            onClick={onTriggerClick}
                        >
                            {lead.isUndecidedSchedule ? '合意済日時で確定' : 'アサインする'}
                        </Button>
                    </DialogTrigger>
                    <DialogContent className="w-[calc(100vw-1.5rem)] max-w-[460px] max-h-[90vh] overflow-y-auto bg-white p-4 sm:p-6 rounded-2xl">
                        {(() => {
                            const isExisting = Boolean(selectedLead?.isExistingCustomer)
                            const summary = selectedLead?.existingStudentSummary
                            const currentTargetDt =
                                selectedDateKey === 'custom'
                                    ? null
                                    : (lead[selectedDateKey as 'datetime1' | 'datetime2' | 'datetime3'] as string | null)
                            const parsedTarget = parseLeadDateTime(currentTargetDt)
                            const needsDatePicker = selectedDateKey === 'custom' || !parsedTarget?.dateStr
                            const lessonDuration: LessonDurationMinutes = lead.isNinetyMinutes ? 90 : 60
                            const endTimeLabel = minutesToTime(startHour * 60 + startMinute + lessonDuration)
                            const outsideRequested = isOutsideRequestedRange(
                                currentTargetDt,
                                startHour,
                                startMinute,
                                lessonDuration
                            )

                            return (
                                <>
                                    <DialogHeader className="text-left">
                                        <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                                            {isExisting ? 'レッスン案件のアサイン（既存顧客）' : '案件のアサイン'}
                                        </DialogTitle>
                                        <DialogDescription className="text-xs sm:text-sm text-slate-500">
                                            {lead.isUndecidedSchedule
                                                ? '※日程未定案件のため、既にお客様または事務局と具体的な日時・プールが合意済みの場合のみ直接確定してください（確定すると即時決済リンクが送信されます）。'
                                                : isExisting
                                                ? '既存のレッスン案件をご自身が担当すること（アサイン）を確定します。'
                                                : 'この体験レッスン案件をご自身が担当すること（アサイン）を確定します。'}
                                        </DialogDescription>
                                    </DialogHeader>

                                    <div className="grid gap-4 py-3 min-w-0">
                                        {lead.isUndecidedSchedule && (
                                            <label className="flex items-start gap-2.5 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={agreedWithCustomer}
                                                    onChange={(e) => setAgreedWithCustomer(e.target.checked)}
                                                    className="mt-0.5 h-4 w-4 accent-slate-900 shrink-0"
                                                />
                                                <span className="font-semibold leading-relaxed">
                                                    お客様（または事務局）と下記の日時・会場で合意済みであることを確認しました
                                                </span>
                                            </label>
                                        )}
                                        {isExisting && summary ? (
                                            <div className="flex flex-col gap-1.5 bg-amber-50 border border-amber-200/80 rounded-xl p-3 text-xs text-amber-900">
                                                <div className="flex items-center gap-1.5 font-bold">
                                                    <Info className="h-4 w-4 shrink-0 text-amber-600" />
                                                    <span>【体験終了済み・既存顧客情報】</span>
                                                </div>
                                                <div className="space-y-1 pl-5">
                                                    <div>
                                                        ・現在のステータス:{' '}
                                                        <span className="font-semibold">{summary.statusLabel || '未設定'}</span>
                                                    </div>
                                                    {summary.studentNumber && (
                                                        <div>
                                                            ・会員番号:{' '}
                                                            <span className="font-semibold">{summary.studentNumber}</span>
                                                        </div>
                                                    )}
                                                    <div>
                                                        ・会員区分:{' '}
                                                        <span className="font-semibold">{summary.membershipName || '未設定'}</span>
                                                    </div>
                                                    <div className="text-[11px] text-amber-800/90 mt-1">
                                                        ※この顧客は体験レッスンが終了しているため、通常レッスン日時として確定されます。
                                                    </div>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="flex items-start gap-2 bg-sky-50 border border-sky-200/70 rounded-xl p-3 text-xs text-sky-900">
                                                <Info className="h-4 w-4 shrink-0 mt-0.5 text-sky-600" />
                                                <div className="leading-relaxed">
                                                    確定後、お客様へ自動的に「担当コーチ決定通知」が送信されます。
                                                    <br />
                                                    また、案件は「あなたの担当案件」タブからいつでも確認できます。
                                                </div>
                                            </div>
                                        )}

                                        {/* 日時決定セクション */}
                                        <div className="space-y-3 min-w-0">
                                            <div className="space-y-1.5">
                                                <label className="text-xs font-semibold text-slate-700 block">
                                                    {isExisting ? '希望レッスン日の選択' : '希望日の選択'}
                                                </label>
                                                <Select value={selectedDateKey} onValueChange={onDateKeyChange}>
                                                    <SelectTrigger className="h-11 min-h-[44px] text-xs sm:text-sm bg-slate-50/70 border-slate-200">
                                                        <SelectValue placeholder="希望日を選択してください" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {lead.datetime1 && (
                                                            <SelectItem value="datetime1" className="text-xs sm:text-sm py-2.5">
                                                                ① {formatLeadDateLabel(lead.datetime1)}
                                                            </SelectItem>
                                                        )}
                                                        {lead.datetime2 && (
                                                            <SelectItem value="datetime2" className="text-xs sm:text-sm py-2.5">
                                                                ② {formatLeadDateLabel(lead.datetime2)}
                                                            </SelectItem>
                                                        )}
                                                        {lead.datetime3 && (
                                                            <SelectItem value="datetime3" className="text-xs sm:text-sm py-2.5">
                                                                ③ {formatLeadDateLabel(lead.datetime3)}
                                                            </SelectItem>
                                                        )}
                                                        <SelectItem value="custom" className="text-xs sm:text-sm py-2.5">
                                                            別の日程を指定する
                                                        </SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            </div>

                                            {needsDatePicker && (
                                                <div className="space-y-1.5">
                                                    <label className="text-xs font-semibold text-slate-700 block">
                                                        レッスン実施日の指定
                                                    </label>
                                                    <Input
                                                        type="date"
                                                        value={customDateStr}
                                                        onChange={(e) => onCustomDateChange(e.target.value)}
                                                        className="h-11 min-h-[44px] text-sm bg-white border-slate-200"
                                                    />
                                                </div>
                                            )}

                                            <div className="space-y-2">
                                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                    <label className="text-xs font-semibold text-slate-700">
                                                        {isExisting ? 'レッスン時間の決定' : '体験時間の決定'}
                                                    </label>
                                                    {lessonDuration === 90 && (
                                                        <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded whitespace-nowrap">
                                                            90分希望案件（自動設定）
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="grid grid-cols-[1fr_auto_1fr] sm:flex items-center gap-2">
                                                    <Select
                                                        value={String(startHour)}
                                                        onValueChange={(val) => onStartHourChange(Number(val))}
                                                    >
                                                        <SelectTrigger className="w-full sm:w-[94px] h-11 min-h-[44px] text-xs sm:text-sm bg-white border-slate-200">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent className="max-h-60">
                                                            {START_HOUR_OPTIONS.map((h) => (
                                                                <SelectItem key={h} value={String(h)} className="text-xs sm:text-sm py-2">
                                                                    {String(h).padStart(2, '0')}時
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                    <span className="text-xs font-bold text-slate-500 text-center">:</span>
                                                    <Select
                                                        value={String(startMinute)}
                                                        onValueChange={(val) => onStartMinuteChange(Number(val))}
                                                    >
                                                        <SelectTrigger className="w-full sm:w-[90px] h-11 min-h-[44px] text-xs sm:text-sm bg-white border-slate-200">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent className="max-h-60">
                                                            {START_MINUTE_OPTIONS.map((m) => (
                                                                <SelectItem key={m} value={String(m)} className="text-xs sm:text-sm py-2">
                                                                    {String(m).padStart(2, '0')}分
                                                                </SelectItem>
                                                            ))}
                                                        </SelectContent>
                                                    </Select>
                                                    <span className="col-span-3 sm:col-span-1 text-xs font-semibold text-slate-700 whitespace-nowrap tabular-nums">
                                                        → {endTimeLabel}（{lessonDuration}分）
                                                    </span>
                                                </div>

                                                {customDateStr ? (
                                                    <div className="rounded-lg bg-sky-50/80 border border-sky-200 px-3 py-2 text-xs font-semibold text-sky-900 tabular-nums">
                                                        確定日時: {selectedDate}
                                                    </div>
                                                ) : (
                                                    <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                                                        先にレッスン実施日を選択してください
                                                    </div>
                                                )}

                                                {outsideRequested && (
                                                    <div className="text-xs text-amber-700 leading-snug">
                                                        ※お客様の希望時間帯外ですが、調整済みの場合はこのまま確定できます
                                                    </div>
                                                )}

                                                {(currentTargetDt || lead.available_times) && (
                                                    <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2 text-[11px] text-slate-600 space-y-0.5 leading-relaxed break-words">
                                                        {currentTargetDt && <div>選択中の希望: {currentTargetDt}</div>}
                                                        {lead.available_times && (
                                                            <div className="whitespace-pre-wrap">可能な曜日・時間: {lead.available_times}</div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* レッスン場所の決定セクション */}
                                        <div className="space-y-2.5 min-w-0">
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <label className="text-xs font-semibold text-slate-700">
                                                    レッスン場所の決定
                                                </label>
                                                {flexInfo.isFlexible && (
                                                    <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded flex items-center gap-1 whitespace-nowrap">
                                                        <Car className="h-3 w-3 shrink-0" />
                                                        場所提案推奨
                                                    </span>
                                                )}
                                            </div>

                                            {flexInfo.isFlexible && (
                                                <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-xs text-amber-900 leading-relaxed">
                                                    お車等で移動可能なため、対応しやすいプールをご提案いただけます。
                                                </div>
                                            )}

                                            {/* モード切替タブ（360px幅でも折り返し・溢れしない構成） */}
                                            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                                                <button
                                                    type="button"
                                                    disabled={candidates.length === 0}
                                                    onClick={() => {
                                                        setLocationMode('candidate')
                                                        if (!selectedLocation && candidates.length > 0) {
                                                            setSelectedLocation(candidates[0])
                                                        }
                                                    }}
                                                    className={`min-h-[44px] py-1.5 px-2 rounded-lg text-xs font-medium transition-all flex flex-col items-center justify-center leading-tight whitespace-nowrap ${
                                                        candidates.length === 0
                                                            ? 'text-slate-400 cursor-not-allowed opacity-60'
                                                            : locationMode === 'candidate'
                                                            ? 'bg-white text-slate-900 shadow-xs font-bold'
                                                            : 'text-slate-600 hover:text-slate-900'
                                                    }`}
                                                >
                                                    <span>候補から選択</span>
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setLocationMode('propose')}
                                                    className={`min-h-[44px] py-1.5 px-2 rounded-lg text-xs font-medium transition-all flex flex-col items-center justify-center leading-tight whitespace-nowrap ${
                                                        locationMode === 'propose'
                                                            ? 'bg-white text-sky-700 shadow-xs font-bold'
                                                            : 'text-slate-600 hover:text-slate-900'
                                                    }`}
                                                >
                                                    {flexInfo.isFlexible && (
                                                        <span className="text-[10px] leading-none bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-bold mb-0.5">
                                                            推奨
                                                        </span>
                                                    )}
                                                    <span>別会場を提案</span>
                                                </button>
                                            </div>

                                            {locationMode === 'candidate' && candidates.length > 0 ? (
                                                <Select value={selectedLocation} onValueChange={setSelectedLocation}>
                                                    <SelectTrigger className="h-11 min-h-[44px] text-xs sm:text-sm bg-slate-50/70 border-slate-200">
                                                        <SelectValue placeholder="場所を選択してください" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {candidates.map((loc, idx) => (
                                                            <SelectItem key={idx} value={loc} className="text-xs sm:text-sm py-2.5">
                                                                {loc}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            ) : (
                                                <div className="space-y-3 border border-sky-200/80 bg-sky-50/30 rounded-xl p-3">
                                                    {/* 1. コーチ自身の対応可能・実績プール */}
                                                    {coachFacilities.length > 0 && (
                                                        <div className="space-y-1.5">
                                                            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                                                                <Building2 className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                                                                あなたの対応可能・実績プール
                                                            </span>
                                                            <div className="flex flex-wrap gap-1.5">
                                                                {coachFacilities.map((facName) => {
                                                                    const isSelected = proposedLocation === facName
                                                                    return (
                                                                        <button
                                                                            key={facName}
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setProposedLocation(facName)
                                                                                setUseCustomLocationInput(() => false)
                                                                            }}
                                                                            className={`min-h-[44px] text-xs px-3 py-2 rounded-lg border transition-colors flex items-center gap-1.5 text-left ${
                                                                                isSelected
                                                                                    ? 'bg-sky-600 text-white border-sky-600 font-bold'
                                                                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-50 hover:border-sky-300'
                                                                            }`}
                                                                        >
                                                                            {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                                                                            <span className="break-words">{facName}</span>
                                                                        </button>
                                                                    )
                                                                })}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* 2. 全登録施設マスタ検索 or 自由入力切替 */}
                                                    <div className="space-y-1.5">
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <span className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                                                                <Search className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                                                {useCustomLocationInput ? '施設名を手入力' : '全登録プールから検索'}
                                                            </span>
                                                            <button
                                                                type="button"
                                                                onClick={() => setUseCustomLocationInput((prev) => !prev)}
                                                                className="min-h-[44px] px-2 text-xs text-sky-700 hover:underline flex items-center gap-1 font-semibold whitespace-nowrap"
                                                            >
                                                                <PenLine className="h-3.5 w-3.5 shrink-0" />
                                                                {useCustomLocationInput ? '登録リストから選ぶ' : 'リストにない施設を手入力'}
                                                            </button>
                                                        </div>

                                                        {useCustomLocationInput ? (
                                                            <Input
                                                                type="text"
                                                                value={proposedLocation}
                                                                onChange={(e) => setProposedLocation(e.target.value)}
                                                                placeholder="例：横浜国際プール、〇〇市民プールなど"
                                                                className="h-11 min-h-[44px] text-xs sm:text-sm bg-white"
                                                            />
                                                        ) : (
                                                            <div className="space-y-1.5">
                                                                <Input
                                                                    type="text"
                                                                    value={facilitySearch}
                                                                    onChange={(e) => setFacilitySearch(e.target.value)}
                                                                    placeholder="プール名で絞り込み..."
                                                                    className="h-11 min-h-[44px] text-xs sm:text-sm bg-white"
                                                                />
                                                                <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                                                                    {(() => {
                                                                        const kw = facilitySearch.trim().toLowerCase()
                                                                        const filtered = allFacilities.filter(
                                                                            (f) => !kw || f.name.toLowerCase().includes(kw)
                                                                        )
                                                                        if (filtered.length === 0) {
                                                                            return (
                                                                                <div className="p-3 text-center text-xs text-slate-400">
                                                                                    一致する登録プールがありません（「手入力」切替で自由入力できます）
                                                                                </div>
                                                                            )
                                                                        }
                                                                        return filtered.map((fac) => {
                                                                            const isSelected = proposedLocation === fac.name
                                                                            return (
                                                                                <button
                                                                                    key={fac.id}
                                                                                    type="button"
                                                                                    onClick={() => setProposedLocation(fac.name)}
                                                                                    className={`w-full min-h-[44px] text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors ${
                                                                                        isSelected
                                                                                            ? 'bg-sky-50 text-sky-800 font-bold'
                                                                                            : 'text-slate-700 hover:bg-slate-50'
                                                                                    }`}
                                                                                >
                                                                                    <span className="truncate">{fac.name}</span>
                                                                                    {isSelected && <Check className="h-4 w-4 text-sky-600 shrink-0" />}
                                                                                </button>
                                                                            )
                                                                        })
                                                                    })()}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* 選択中の提案場所プレビュー */}
                                                    {proposedLocation.trim() && (
                                                        <div className="rounded-lg bg-white border border-sky-200 px-3 py-2 text-xs flex items-center gap-1.5 text-sky-900 min-w-0">
                                                            <MapPin className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                                                            <span className="text-slate-500 shrink-0">提案する会場:</span>
                                                            <span className="font-bold truncate">{proposedLocation.trim()}</span>
                                                        </div>
                                                    )}

                                                    {/* 提案メモ（任意） */}
                                                    <div className="space-y-1">
                                                        <label className="text-xs font-semibold text-slate-600 block">
                                                            お客様への提案メモ（任意）
                                                        </label>
                                                        <Input
                                                            type="text"
                                                            value={locationProposalNote}
                                                            onChange={(e) => setLocationProposalNote(e.target.value)}
                                                            placeholder="例：無料駐車場あり・お車で約20分です"
                                                            className="h-11 min-h-[44px] text-xs sm:text-sm bg-white"
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <DialogFooter className="flex-col-reverse sm:flex-row gap-2 pt-2">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => onDialogOpenChange(false)}
                                            disabled={assigning}
                                            className="w-full sm:w-auto min-h-[44px]"
                                        >
                                            キャンセル
                                        </Button>
                                        <Button
                                            type="button"
                                            onClick={onAssign}
                                            disabled={assigning}
                                            className="w-full sm:w-auto min-h-[44px] bg-slate-900 text-white hover:bg-slate-800 font-semibold"
                                        >
                                            {assigning
                                                ? '処理中...'
                                                : isExisting
                                                ? 'アサインを確定する（既存生徒）'
                                                : 'アサインを確定する'}
                                        </Button>
                                    </DialogFooter>
                                </>
                            )
                        })()}
                    </DialogContent>
                </Dialog>
            </CardFooter>
        </Card>
    )
}

/* =====================================================================
   あなたの担当案件カード
   ===================================================================== */
function AssignedLeadCard({
    lead,
    isHighlighted,
    quickUrls,
    onCancelRequest,
}: {
    lead: CoachAssignedLeadItem
    isHighlighted: boolean
    quickUrls?: {
        consultUrl: string
        finalizeUrl: string
        proposeUrl: string
    }
    onCancelRequest?: () => void
}) {
    const paymentBadge = getPaymentBadgeMeta(lead.paymentStatus)
    const areaClassification = classifyLeadArea({
        area: lead.area,
        lesson_location: lead.lesson_location,
        confirmed_location: lead.confirmed_location,
    })
    const reportHref = lead.nextUnreportedScheduleId
        ? `/coach/report?scheduleId=${lead.nextUnreportedScheduleId}`
        : '/coach/report'

    return (
        <Card
            id={`lead-card-${lead.id}`}
            className={`bg-white shadow-xs overflow-hidden flex flex-col rounded-2xl transition-all ${
                isHighlighted
                    ? 'border-sky-500 ring-2 ring-sky-500 ring-offset-2'
                    : lead.isConsultationMode
                    ? 'border-indigo-300 ring-1 ring-indigo-100'
                    : !lead.isAllReported
                    ? 'border-sky-200 ring-1 ring-sky-100/80'
                    : 'border-slate-200 opacity-95'
            }`}
        >
            <CardHeader
                className={`border-b py-3.5 px-4 sm:px-5 space-y-2 ${
                    lead.isConsultationMode
                        ? 'bg-indigo-50/60 border-indigo-100'
                        : !lead.isAllReported
                        ? 'bg-sky-50/40 border-sky-100'
                        : 'bg-slate-50 border-slate-100'
                }`}
            >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 min-w-0">
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                        <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                            <span>{lead.name} 様</span>
                            {lead.second_student_name && (
                                <Badge
                                    variant="outline"
                                    className="text-[11px] bg-indigo-50 text-indigo-700 border-indigo-200 font-semibold"
                                >
                                    2名同時
                                </Badge>
                            )}
                        </CardTitle>
                        {lead.full_name_kana && (
                            <span className="text-[11px] text-slate-500 truncate">{lead.full_name_kana}</span>
                        )}
                    </div>
                    <span className="text-xs text-slate-500 font-medium whitespace-nowrap shrink-0 tabular-nums">
                        {lead.isConsultationMode ? '担当開始' : '確定日'}:{' '}
                        {formatJstDate(lead.assigned_at || lead.created_at)}
                    </span>
                </div>

                {/* 地域識別・報告ステータス・決済ステータスバッジ */}
                <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                        variant="outline"
                        className={`text-[11px] font-bold gap-1 whitespace-nowrap ${areaClassification.badgeClassName}`}
                    >
                        <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{areaClassification.badgeLabel}</span>
                    </Badge>
                    {lead.isConsultationMode ? (
                        <Badge className="text-[11px] font-bold bg-indigo-600 text-white hover:bg-indigo-600 gap-1 whitespace-nowrap">
                            <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                            <span>日程相談中（決済前）</span>
                        </Badge>
                    ) : lead.isAllReported ? (
                        <Badge
                            variant="outline"
                            className="text-[11px] font-bold bg-emerald-50 text-emerald-700 border-emerald-200 gap-1 whitespace-nowrap"
                        >
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span>報告済み ✓</span>
                        </Badge>
                    ) : (
                        <Badge
                            variant="outline"
                            className="text-[11px] font-bold bg-rose-50 text-rose-700 border-rose-200 gap-1 whitespace-nowrap"
                        >
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                            <span>
                                未報告（対応中
                                {lead.schedules.length > 1 ? `・残${lead.unreportedCount}枠` : ''}）
                            </span>
                        </Badge>
                    )}

                    {!lead.isConsultationMode && (
                        <Badge
                            variant="outline"
                            className={`text-[11px] font-semibold gap-1 whitespace-nowrap ${paymentBadge.className}`}
                        >
                            <CreditCard className="h-3 w-3 shrink-0" />
                            <span>{paymentBadge.label}</span>
                        </Badge>
                    )}

                    {lead.isLocationProposal && (
                        <Badge
                            variant="outline"
                            className="text-[11px] font-semibold bg-amber-50 text-amber-800 border-amber-200 gap-1 whitespace-nowrap"
                        >
                            <Building2 className="h-3 w-3 shrink-0" />
                            <span>コーチ提案会場</span>
                        </Badge>
                    )}
                </div>
            </CardHeader>

            <CardContent className="p-4 sm:p-5 flex-1 space-y-3.5 text-sm min-w-0">
                {lead.isConsultationMode && (
                    <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-3 text-xs text-emerald-950 leading-relaxed">
                        お客様へあなたの公式LINE URL（およびWeb相談リンク）を案内済みです。日程・プールが合意できたら下の<strong>「合意日時で体験確定へ」</strong>から本確定してください（その時点で決済リンクが自動送信されます）。
                    </div>
                )}

                {/* 確定日時・確定場所ハイライトボックス */}
                <div className="rounded-xl bg-sky-50/70 border border-sky-200/80 p-3 space-y-2">
                    <div className="flex items-start gap-2 text-xs sm:text-sm min-w-0">
                        <Calendar className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" />
                        <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-semibold text-sky-700">
                                {lead.isConsultationMode ? 'お客様のご希望時間帯' : '確定日時'}
                            </div>
                            <div className="font-bold text-slate-900 break-words tabular-nums whitespace-pre-wrap">
                                {lead.isConsultationMode
                                    ? lead.available_times || 'お客様と相談中'
                                    : lead.confirmed_datetime || '未設定'}
                            </div>
                        </div>
                    </div>
                    <div className="flex items-start gap-2 text-xs sm:text-sm min-w-0 border-t border-sky-200/60 pt-2">
                        <MapPin className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" />
                        <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-semibold text-sky-700">
                                {lead.isConsultationMode ? '予定プール候補' : '確定レッスン場所'}
                            </div>
                            <div className="font-bold text-slate-900 break-words">
                                {lead.confirmed_location || lead.lesson_location || '未設定'}
                            </div>
                            {lead.proposalNote && (
                                <div className="mt-1 text-[11px] text-amber-900 bg-amber-50/90 border border-amber-200/70 rounded px-2 py-1 break-words">
                                    提案メモ: {lead.proposalNote}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* 連動スケジュール枠（複数枠・個別分割対応） */}
                {lead.schedules.length > 0 && (
                    <div className="space-y-1.5">
                        <span className="text-xs font-semibold text-slate-500">連動レッスン予定枠</span>
                        <div className="space-y-1.5">
                            {lead.schedules.map((sch, idx) => {
                                const slotLabel =
                                    sch.attendance_type === 'student2'
                                        ? '2人目枠'
                                        : lead.schedules.length > 1 && sch.attendance_type === 'single'
                                        ? '1人目枠'
                                        : lead.schedules.length > 1
                                        ? `枠${idx + 1}`
                                        : null

                                return (
                                    <div
                                        key={sch.id}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs"
                                    >
                                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                            {slotLabel && (
                                                <span className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 font-semibold text-[11px] shrink-0">
                                                    {slotLabel}
                                                </span>
                                            )}
                                            <span className="font-medium text-slate-800 tabular-nums truncate">
                                                {formatJstDateTimeRange(sch.start_time, sch.end_time)}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <span
                                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                                    sch.billing_status === 'paid'
                                                        ? 'bg-emerald-100 text-emerald-800'
                                                        : 'bg-amber-100 text-amber-800'
                                                }`}
                                            >
                                                {sch.billing_status === 'paid' ? '決済済' : '未決済'}
                                            </span>
                                            <span
                                                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                                    sch.is_reported
                                                        ? 'bg-emerald-100 text-emerald-800'
                                                        : 'bg-rose-100 text-rose-800'
                                                }`}
                                            >
                                                {sch.is_reported ? '報告済' : '未報告'}
                                            </span>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </div>
                )}

                {/* お客様属性・希望内容 */}
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 bg-slate-50/70 px-3 py-2 rounded-lg border border-slate-100">
                    <div>
                        <span className="text-slate-400 mr-1">性別:</span>
                        <span className="font-semibold text-slate-700">{lead.gender || '未設定'}</span>
                    </div>
                    <div>
                        <span className="text-slate-400 mr-1">年齢:</span>
                        <span className="font-semibold text-slate-700">{lead.ageLabel || '-'}</span>
                    </div>
                    {lead.area && (
                        <div>
                            <span className="text-slate-400 mr-1">希望エリア:</span>
                            <span className="font-semibold text-slate-700">{lead.area}</span>
                        </div>
                    )}
                </div>

                {/* 2人目情報 */}
                {lead.second_student_name && (
                    <div className="bg-slate-50 p-2.5 rounded-lg text-xs border border-slate-100 space-y-1">
                        <div className="font-semibold text-slate-700 flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                            <span>2人目: {lead.second_student_name} 様</span>
                        </div>
                        <div className="text-slate-600 pl-5">
                            {lead.second_student_gender || '未設定'} / {lead.second_student_ageLabel || '-'}
                        </div>
                    </div>
                )}

                {/* 泳力・お悩み・備考 */}
                {(lead.skill_level || lead.concern || lead.notes) && (
                    <div className="border-t border-slate-100 pt-3 space-y-2">
                        {lead.skill_level && (
                            <div className="space-y-0.5">
                                <span className="text-xs text-slate-500 font-medium">泳力・目標</span>
                                <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-lg leading-relaxed break-words">
                                    {lead.skill_level}
                                </p>
                            </div>
                        )}
                        {lead.concern && (
                            <div className="space-y-0.5">
                                <span className="text-xs text-slate-500 font-medium">お悩み・課題</span>
                                <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-lg leading-relaxed break-words">
                                    {lead.concern}
                                </p>
                            </div>
                        )}
                        {lead.notes && (
                            <div className="space-y-0.5">
                                <span className="text-xs text-slate-500 font-medium">備考・提案履歴</span>
                                <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-lg whitespace-pre-wrap leading-relaxed break-words">
                                    {lead.notes}
                                </p>
                            </div>
                        )}
                    </div>
                )}
            </CardContent>

            {/* フッター導線（すべて44px以上のタップ領域確保） */}
            <CardFooter className="bg-slate-50 border-t border-slate-100 p-4">
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center justify-between gap-2 w-full">
                    <div>
                        {!lead.isAllReported && onCancelRequest && (
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={onCancelRequest}
                                className="w-full sm:w-auto min-h-[44px] rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50 hover:text-rose-800 whitespace-nowrap"
                            >
                                <XCircle className="h-4 w-4 mr-1.5 shrink-0" />
                                {lead.isConsultationMode ? '担当を辞退する' : 'アサインをキャンセル（辞退）'}
                            </Button>
                        )}
                    </div>
                    <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center justify-end gap-2">
                        {lead.isConsultationMode ? (
                            <>
                                {quickUrls?.consultUrl && (
                                    <Button
                                        variant="outline"
                                        asChild
                                        className="w-full sm:w-auto min-h-[44px] rounded-xl text-xs font-semibold bg-white border-indigo-200 text-indigo-800 hover:bg-indigo-50 whitespace-nowrap"
                                    >
                                        <a href={quickUrls.consultUrl}>
                                            <MessageCircle className="h-4 w-4 mr-1.5 shrink-0" />
                                            Web相談・候補枠を送る
                                        </a>
                                    </Button>
                                )}
                                {quickUrls?.finalizeUrl && (
                                    <Button
                                        asChild
                                        className="w-full sm:w-auto min-h-[44px] rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap"
                                    >
                                        <a href={quickUrls.finalizeUrl}>
                                            <CheckCircle2 className="h-4 w-4 mr-1.5 shrink-0" />
                                            合意日時で体験確定へ
                                        </a>
                                    </Button>
                                )}
                            </>
                        ) : (
                            <>
                                {lead.studentId && (
                                    <Button
                                        variant="outline"
                                        asChild
                                        className="w-full sm:w-auto min-h-[44px] rounded-xl text-xs font-semibold bg-white whitespace-nowrap"
                                    >
                                        <Link href={`/students?studentId=${lead.studentId}`}>
                                            <UserCheck className="h-4 w-4 mr-1.5 shrink-0" />
                                            カルテを見る
                                        </Link>
                                    </Button>
                                )}
                                <Button
                                    variant="outline"
                                    asChild
                                    className="w-full sm:w-auto min-h-[44px] rounded-xl text-xs font-semibold bg-white whitespace-nowrap"
                                >
                                    <Link href="/coach/schedule">
                                        <Calendar className="h-4 w-4 mr-1.5 shrink-0" />
                                        スケジュールで確認
                                    </Link>
                                </Button>
                                {!lead.isAllReported && (
                                    <Button
                                        asChild
                                        className="w-full sm:w-auto min-h-[44px] rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap"
                                    >
                                        <Link href={reportHref}>
                                            <FileText className="h-4 w-4 mr-1.5 shrink-0" />
                                            報告を入力
                                        </Link>
                                    </Button>
                                )}
                            </>
                        )}
                    </div>
                </div>
            </CardFooter>
        </Card>
    )
}
