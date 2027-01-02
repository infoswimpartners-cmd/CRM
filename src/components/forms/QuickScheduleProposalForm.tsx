'use client'

import { useState } from 'react'
import {
    AlertCircle,
    Building2,
    Calendar,
    CheckCircle2,
    Clock,
    Loader2,
    MapPin,
    MessageSquare,
    Plus,
    Trash2,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import {
    PROPOSAL_PRESET_TAGS,
    formatProposalDeadlineJst,
    type CoachGender,
    type ProposalPresetTagId,
} from '@/lib/lead-schedule-proposal'
import {
    START_HOUR_OPTIONS,
    START_MINUTE_OPTIONS,
    minutesToTime,
} from '@/lib/lead-datetime'

interface ExistingProposalItem {
    id: string
    formatted_datetime: string
    location: string
    status: string
    expires_at: string
    preset_tags?: string[] | null
    is_location_proposal?: boolean
}

export interface QuickProposalLeadSummary {
    id: string
    displayName: string
    gender: string | null
    ageLabel: string | null
    area: string | null
    lessonLocation: string | null
    datetime1: string | null
    datetime2: string | null
    datetime3: string | null
    availableTimes: string | null
    skillLevel: string | null
    notes: string | null
    isNinetyMinutes: boolean
    hasSecondStudent: boolean
    candidateLocations: string[]
    isFlexibleLocation: boolean
    scarceBadgeLabel: string | null
    proposalMode?: 'standard' | 'open_broadcast'
    proposalNotifyAfter?: string | null
    proposalAutoSendThreshold?: number
    activeTotalProposalCount?: number
}

interface QuickScheduleProposalFormProps {
    token: string
    coachName: string
    coachGender?: CoachGender | null
    hasGoogleCalendarConnected: boolean
    leadSummary: QuickProposalLeadSummary
    coachFacilities: string[]
    allFacilities: Array<{ id: string; name: string }>
    existingProposals: ExistingProposalItem[]
    hideLeadSummaryCard?: boolean
}

interface DraftSlot {
    dateStr: string
    startHour: number
    startMinute: number
    location: string
    isLocationProposal: boolean
    splitIndividual: boolean
    presetTags: ProposalPresetTagId[]
}

const COACH_COMMENT_PRESETS = [
    '開始時間の前後30分は柔軟に調整可能です',
    '比較的空いていて泳ぎやすい時間帯です',
    '他のお時間帯・曜日もご相談いただけます',
    '無料または近隣駐車場が使いやすい施設です',
] as const

function getJstDateInfo(daysOffset: number): { dateStr: string; dayOfWeek: number } {
    const targetMs = Date.now() + daysOffset * 24 * 60 * 60 * 1000
    const dateStr = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Tokyo',
    }).format(new Date(targetMs))
    const [y, m, d] = dateStr.split('-').map(Number)
    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
    return { dateStr, dayOfWeek }
}

/**
 * お客様の available_times（「土日午前」「平日夕方」「水曜・木曜」等）を解析して
 * 提案しやすい直近の曜日・時間帯をスマート初期値として算出する
 */
function computeSmartInitialSlot(
    availableTimes: string | null | undefined,
    slotOrderIndex: number
): { dateStr: string; startHour: number; startMinute: number } {
    const text = (availableTimes || '').trim()

    // 時間帯ヒント
    let startHour = 16
    let startMinute = 0
    if (text.includes('午前')) {
        startHour = 10
    } else if (text.includes('夕方') || text.includes('15:') || text.includes('16:')) {
        startHour = 16
    } else if (text.includes('午後') || text.includes('13:') || text.includes('14:')) {
        startHour = 14
    } else if (text.includes('夜') || text.includes('18:') || text.includes('19:')) {
        startHour = 18
        startMinute = 30
    }

    // 曜日ヒント（0:日 〜 6:土）
    const allowedDays = new Set<number>()
    if (text.includes('土日') || text.includes('週末')) {
        allowedDays.add(0)
        allowedDays.add(6)
    }
    if (text.includes('平日')) {
        allowedDays.add(1)
        allowedDays.add(2)
        allowedDays.add(3)
        allowedDays.add(4)
        allowedDays.add(5)
    }
    const dayMap: Array<[string, number]> = [
        ['日曜', 0],
        ['月曜', 1],
        ['火曜', 2],
        ['水曜', 3],
        ['木曜', 4],
        ['金曜', 5],
        ['土曜', 6],
    ]
    for (const [kw, dow] of dayMap) {
        if (text.includes(kw)) allowedDays.add(dow)
    }

    if (allowedDays.size > 0) {
        let matchedCount = 0
        for (let offset = 2; offset <= 28; offset++) {
            const info = getJstDateInfo(offset)
            if (allowedDays.has(info.dayOfWeek)) {
                if (matchedCount === slotOrderIndex) {
                    return { dateStr: info.dateStr, startHour, startMinute }
                }
                matchedCount++
            }
        }
    }

    const fallback = getJstDateInfo(2 + slotOrderIndex)
    return { dateStr: fallback.dateStr, startHour, startMinute }
}

/**
 * コーチ用・ログイン不要の日程候補提案フォーム
 * - お客様の希望曜日・時間帯に応じたスマート初期日時プリセット
 * - 定型タグ＋コーチからの丁寧な補足コメント送信に対応
 */
export function QuickScheduleProposalForm({
    token,
    coachGender: initialCoachGender = null,
    hasGoogleCalendarConnected,
    leadSummary,
    coachFacilities,
    allFacilities,
    existingProposals: initialExisting,
    hideLeadSummaryCard = false,
}: QuickScheduleProposalFormProps) {
    const isOpenBroadcast = leadSummary.proposalMode === 'open_broadcast'
    const defaultLocation =
        leadSummary.candidateLocations[0] || leadSummary.lessonLocation || coachFacilities[0] || ''

    const createInitialDraft = (slotOrderIndex = 0): DraftSlot => {
        const smart = computeSmartInitialSlot(leadSummary.availableTimes, slotOrderIndex)
        return {
            dateStr: smart.dateStr,
            startHour: smart.startHour,
            startMinute: smart.startMinute,
            location: defaultLocation,
            isLocationProposal: !isOpenBroadcast && leadSummary.candidateLocations.length === 0,
            splitIndividual: true,
            presetTags: [],
        }
    }

    const [draftSlots, setDraftSlots] = useState<DraftSlot[]>(() => [createInitialDraft(0)])
    const [coachComment, setCoachComment] = useState<string>('')
    const [selectedCoachGender, setSelectedCoachGender] = useState<CoachGender | null>(
        initialCoachGender
    )
    const [existingProposals, setExistingProposals] =
        useState<ExistingProposalItem[]>(initialExisting)
    const [submitting, setSubmitting] = useState(false)
    const [withdrawingId, setWithdrawingId] = useState<string | null>(null)
    const [errorMsg, setErrorMsg] = useState<string | null>(null)
    const [successInfo, setSuccessInfo] = useState<{
        count: number
        requiresAdminApproval: boolean
        autoDispatchedToCustomer?: boolean
        collectedSlotCount?: number
        autoSendThreshold?: number
        warnings: string[]
    } | null>(null)

    const updateSlot = (idx: number, patch: Partial<DraftSlot>) => {
        setDraftSlots((prev) =>
            prev.map((slot, i) => (i === idx ? { ...slot, ...patch } : slot))
        )
    }

    const toggleTag = (idx: number, tagId: ProposalPresetTagId) => {
        setDraftSlots((prev) =>
            prev.map((slot, i) => {
                if (i !== idx) return slot
                const exists = slot.presetTags.includes(tagId)
                return {
                    ...slot,
                    presetTags: exists
                        ? slot.presetTags.filter((t) => t !== tagId)
                        : [...slot.presetTags, tagId],
                }
            })
        )
    }

    const addSlot = () => {
        if (draftSlots.length >= 5) return
        const last = draftSlots[draftSlots.length - 1]
        setDraftSlots((prev) => [
            ...prev,
            {
                ...createInitialDraft(prev.length),
                location: last?.location || defaultLocation,
                isLocationProposal: last?.isLocationProposal ?? false,
                presetTags: [...(last?.presetTags || [])],
            },
        ])
    }

    const removeSlot = (idx: number) => {
        if (draftSlots.length <= 1) return
        setDraftSlots((prev) => prev.filter((_, i) => i !== idx))
    }

    const toggleCommentPreset = (preset: string) => {
        setCoachComment((prev) => {
            const cur = prev.trim()
            if (!cur) return preset
            if (cur.includes(preset)) {
                return cur
                    .split('／')
                    .map((s) => s.trim())
                    .filter((s) => s && s !== preset)
                    .join(' ／ ')
            }
            return `${cur} ／ ${preset}`.slice(0, 300)
        })
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (submitting) return
        setErrorMsg(null)
        setSuccessInfo(null)

        for (let i = 0; i < draftSlots.length; i++) {
            if (!draftSlots[i].dateStr) {
                setErrorMsg(`候補${i + 1}の日付を選択してください。`)
                return
            }
            if (!draftSlots[i].location.trim()) {
                setErrorMsg(`候補${i + 1}の会場を選択または入力してください。`)
                return
            }
        }

        if (!selectedCoachGender) {
            setErrorMsg('お客様への日程提案に載せるため、性別（男性／女性）を選択してください（一度選択すると次回以降は自動適用されます）。')
            return
        }

        setSubmitting(true)
        try {
            const res = await fetch('/api/proposals/coach-quick', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token,
                    coachComment: coachComment.trim() || null,
                    coachGender: selectedCoachGender,
                    slots: draftSlots.map((s) => ({
                        dateStr: s.dateStr,
                        startHour: s.startHour,
                        startMinute: s.startMinute,
                        location: s.location.trim(),
                        isLocationProposal: s.isLocationProposal,
                        splitIndividual: s.splitIndividual,
                        presetTags: s.presetTags,
                    })),
                }),
            })
            const data = await res.json()

            if (!res.ok || !data.success) {
                setErrorMsg(data.error || '日程提案の登録に失敗しました。')
                return
            }

            const newItems: ExistingProposalItem[] = (data.createdProposals || []).map(
                (p: any) => ({
                    id: p.id,
                    formatted_datetime: p.formattedDatetime,
                    location: p.location,
                    status: data.requiresAdminApproval ? 'pending_admin' : 'open',
                    expires_at: p.expiresAt,
                })
            )
            setExistingProposals((prev) => [...prev, ...newItems])
            const warningTexts = (data.bufferWarnings || []).flatMap((w: any) =>
                (w.warnings || []).map(
                    (detail: any) => `候補${w.slotIndex + 1}：${detail.summary}`
                )
            )
            setSuccessInfo({
                count: data.createdCount || newItems.length,
                requiresAdminApproval: Boolean(data.requiresAdminApproval),
                autoDispatchedToCustomer: Boolean(data.autoDispatchedToCustomer),
                collectedSlotCount:
                    typeof data.collectedSlotCount === 'number'
                        ? data.collectedSlotCount
                        : undefined,
                autoSendThreshold:
                    typeof data.autoSendThreshold === 'number'
                        ? data.autoSendThreshold
                        : undefined,
                warnings: warningTexts,
            })
            setDraftSlots([createInitialDraft(1)])
            setCoachComment('')
        } catch {
            setErrorMsg('通信エラーが発生しました。時間をおいて再度お試しください。')
        } finally {
            setSubmitting(false)
        }
    }

    const handleWithdraw = async (proposalId: string) => {
        if (withdrawingId) return
        setWithdrawingId(proposalId)
        setErrorMsg(null)
        try {
            const res = await fetch('/api/proposals/coach-quick', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token, proposalId }),
            })
            const data = await res.json()
            if (res.ok && data.success) {
                setExistingProposals((prev) => prev.filter((p) => p.id !== proposalId))
            } else {
                setErrorMsg(data.error || '取り下げに失敗しました。')
            }
        } catch {
            setErrorMsg('通信エラーが発生しました。')
        } finally {
            setWithdrawingId(null)
        }
    }

    const durationPreview = (splitIndividual: boolean) =>
        leadSummary.hasSecondStudent && splitIndividual
            ? 120
            : leadSummary.isNinetyMinutes
              ? 90
              : 60

    return (
        <div className="space-y-4">
            {/* 案件サマリーカード（単独表示時のみ） */}
            {!hideLeadSummaryCard && (
                <Card className="overflow-hidden border-slate-200">
                    <CardHeader className="bg-sky-50/60 border-b border-sky-100 py-3.5 px-4 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <CardTitle className="text-base font-bold text-slate-900">
                                {leadSummary.displayName}
                            </CardTitle>
                            <div className="flex flex-wrap gap-1.5">
                                {leadSummary.scarceBadgeLabel && (
                                    <Badge
                                        variant="outline"
                                        className="bg-amber-50 text-amber-800 border-amber-200 text-[11px]"
                                    >
                                        {leadSummary.scarceBadgeLabel}
                                    </Badge>
                                )}
                                {leadSummary.isNinetyMinutes && (
                                    <Badge
                                        variant="outline"
                                        className="bg-amber-50 text-amber-800 border-amber-200 text-[11px]"
                                    >
                                        90分体験希望
                                    </Badge>
                                )}
                                {leadSummary.hasSecondStudent && (
                                    <Badge
                                        variant="outline"
                                        className="bg-sky-50 text-sky-800 border-sky-200 text-[11px]"
                                    >
                                        2名受講
                                    </Badge>
                                )}
                            </div>
                        </div>
                        <CardDescription className="text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
                            {leadSummary.gender && <span>性別：{leadSummary.gender}</span>}
                            {leadSummary.ageLabel && <span>年齢：{leadSummary.ageLabel}</span>}
                            {leadSummary.area && <span>エリア：{leadSummary.area}</span>}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="p-4 space-y-3 text-xs">
                        <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3 space-y-1">
                            <div className="font-semibold text-slate-700 flex items-center gap-1">
                                <Calendar className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                                <span>お客様の元希望日時・可能な時間帯</span>
                            </div>
                            <div className="font-mono text-slate-700 space-y-0.5">
                                <div>① {leadSummary.datetime1 || '未指定'}</div>
                                {leadSummary.datetime2 && <div>② {leadSummary.datetime2}</div>}
                                {leadSummary.datetime3 && <div>③ {leadSummary.datetime3}</div>}
                            </div>
                            {leadSummary.availableTimes && (
                                <div className="pt-1 border-t border-slate-200/70 text-slate-700 whitespace-pre-wrap">
                                    <span className="font-semibold">調整可能な曜日・時間：</span>
                                    {leadSummary.availableTimes}
                                </div>
                            )}
                        </div>

                        {leadSummary.skillLevel && (
                            <div className="text-slate-700 leading-relaxed">
                                <span className="font-semibold text-slate-500">泳力・目標：</span>
                                {leadSummary.skillLevel}
                            </div>
                        )}
                        {leadSummary.notes && (
                            <div className="text-slate-700 leading-relaxed whitespace-pre-wrap bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                                <span className="font-semibold text-slate-500 block mb-0.5">ご要望・備考：</span>
                                {leadSummary.notes}
                            </div>
                        )}
                    </CardContent>
                </Card>
            )}

            {/* 登録済みの自分の提案枠（仮押さえ中） */}
            {existingProposals.length > 0 && (
                <Card className="border-emerald-200 bg-emerald-50/40">
                    <CardHeader className="py-3 px-4">
                        <CardTitle className="text-sm font-bold text-emerald-900 flex items-center gap-1.5">
                            <Clock className="h-4 w-4 text-emerald-700 shrink-0" />
                            <span>あなたが現在提案中（仮押さえ中）の候補枠（{existingProposals.length}件）</span>
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-4 pt-0 space-y-2">
                        {existingProposals.map((prop) => (
                            <div
                                key={prop.id}
                                className="rounded-xl bg-white border border-emerald-200/80 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                            >
                                <div className="space-y-0.5 min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-bold text-slate-900 tabular-nums">
                                            {prop.formatted_datetime}
                                        </span>
                                        <Badge
                                            variant="outline"
                                            className={
                                                prop.status === 'pending_admin'
                                                    ? 'bg-amber-50 text-amber-800 border-amber-200 text-[10px]'
                                                    : 'bg-sky-50 text-sky-800 border-sky-200 text-[10px]'
                                            }
                                        >
                                            {prop.status === 'pending_admin'
                                                ? '事務局確認待ち'
                                                : 'お客様回答待ち'}
                                        </Badge>
                                    </div>
                                    <div className="text-slate-600 break-words">会場：{prop.location}</div>
                                    <div className="text-[11px] text-slate-400 tabular-nums">
                                        仮押さえ期限：{formatProposalDeadlineJst(prop.expires_at)}
                                    </div>
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={withdrawingId === prop.id}
                                    onClick={() => handleWithdraw(prop.id)}
                                    className="w-full sm:w-auto min-h-[40px] border-rose-200 text-rose-700 hover:bg-rose-50 text-xs shrink-0 whitespace-nowrap"
                                >
                                    {withdrawingId === prop.id ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                                    ) : (
                                        <Trash2 className="h-3.5 w-3.5 mr-1 shrink-0" />
                                    )}
                                    取り下げる
                                </Button>
                            </div>
                        ))}
                    </CardContent>
                </Card>
            )}

            {/* 全コーチ一斉募集モード案内バナー */}
            {isOpenBroadcast && (
                <div className="rounded-xl bg-sky-50 border border-sky-200 p-4 space-y-2 text-xs text-sky-950">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-sm text-sky-900">
                            全コーチ一斉募集・日程提案案件
                        </span>
                        <Badge
                            variant="outline"
                            className="bg-white border-sky-300 text-sky-800 text-[11px] tabular-nums"
                        >
                            現在 {leadSummary.activeTotalProposalCount ?? 0} /{' '}
                            {leadSummary.proposalAutoSendThreshold ?? 3} 件
                        </Badge>
                    </div>
                    <div className="rounded-lg bg-white border border-sky-200/80 px-3 py-2 text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-sky-700 shrink-0" />
                        <span>予定会場：{leadSummary.lessonLocation || defaultLocation}</span>
                    </div>
                    <p className="leading-relaxed text-sky-900/90">
                        候補が{leadSummary.proposalAutoSendThreshold ?? 3}
                        件集まるか、募集開始から2日間経過した時点でお客様へ自動でご案内します。お客様画面にはコーチ名は表示されず、「男性コーチ／女性コーチ」の性別のみ表示されます。
                    </p>
                </div>
            )}

            {/* 登録完了メッセージ */}
            {successInfo && (
                <div
                    role="status"
                    aria-live="polite"
                    className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-2 text-xs text-emerald-900"
                >
                    <div className="flex items-center gap-2 font-bold text-sm">
                        <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                        <span>{successInfo.count}件の日程候補を提案登録しました！</span>
                    </div>
                    <p className="leading-relaxed">
                        {successInfo.autoDispatchedToCustomer
                            ? isOpenBroadcast
                                ? `候補が${successInfo.autoSendThreshold ?? 3}件集まったため、ご提案いただいた日程が「${selectedCoachGender === 'female' ? '女性コーチ' : '男性コーチ'}」としてお客様への日程提案に載り自動送信されました（お名前は確定まで非公開）。`
                                : 'お客様の日程選択ページ・LINE／メールへご案内されました！お客様がタップして確定すると予約確定通知が届きます。'
                            : successInfo.requiresAdminApproval
                              ? `事務局へ通知しました。確認後、ご提案いただいた日程が「${selectedCoachGender === 'female' ? '女性コーチ' : '男性コーチ'}」としてお客様への日程提案に載ります。`
                              : typeof successInfo.collectedSlotCount === 'number' &&
                                  typeof successInfo.autoSendThreshold === 'number'
                                ? `現在 ${successInfo.collectedSlotCount} / ${successInfo.autoSendThreshold} 件集まっています。${successInfo.autoSendThreshold}件集まるか待機期限到来で「${selectedCoachGender === 'female' ? '女性コーチ' : '男性コーチ'}」としてお客様への日程提案に載ります。`
                                : `ご提案いただいた日程が「${selectedCoachGender === 'female' ? '女性コーチ' : '男性コーチ'}」としてお客様への日程提案に載ります。確定または解除時はGoogle Chatへ自動通知されます。`}
                    </p>
                    {successInfo.warnings.length > 0 && (
                        <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-amber-900 space-y-1">
                            <p className="font-bold">移動時間に関する注意：</p>
                            {successInfo.warnings.map((w, i) => (
                                <p key={i}>・{w}</p>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* エラー通知 */}
            {errorMsg && (
                <div
                    role="alert"
                    aria-live="assertive"
                    className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 flex items-start gap-2 text-xs text-rose-800"
                >
                    <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{errorMsg}</span>
                </div>
            )}

            {/* 新規提案入力フォーム */}
            <Card className="border-slate-200">
                <CardHeader className="pb-3 px-4 pt-4">
                    <CardTitle className="text-base font-bold text-slate-900">
                        対応可能な候補日程を入力（最大5枠）
                    </CardTitle>
                    <CardDescription className="text-xs leading-relaxed">
                        {hasGoogleCalendarConnected
                            ? '登録した候補枠は自動でGoogleカレンダーに【仮押さえ】として登録され、落選・期限切れ時は自動で削除されます。'
                            : '提案から最大36時間（または実施24時間前まで）を仮押さえ目安としてご案内します。予定が変わった場合はいつでも取り下げできます。'}
                    </CardDescription>
                </CardHeader>
                <CardContent className="px-4 pb-5">
                    <form onSubmit={handleSubmit} className="space-y-4">
                        {/* コーチ性別の確認・初回未登録時のみ2択必須（一度選ぶとプロフィールへ自動保存） */}
                        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900">
                                    お客様への日程提案に載る性別（お名前は非公開）
                                    {!initialCoachGender && <span className="text-red-500 ml-0.5">*</span>}
                                </span>
                                {initialCoachGender && (
                                    <Badge
                                        variant="outline"
                                        className={
                                            initialCoachGender === 'female'
                                                ? 'bg-pink-50 text-pink-800 border-pink-200 text-[11px]'
                                                : 'bg-white text-sky-800 border-sky-300 text-[11px]'
                                        }
                                    >
                                        {initialCoachGender === 'female' ? '女性コーチ' : '男性コーチ'}
                                    </Badge>
                                )}
                            </div>
                            {!initialCoachGender ? (
                                <>
                                    <div className="grid grid-cols-2 gap-2">
                                        <button
                                            type="button"
                                            aria-pressed={selectedCoachGender === 'male'}
                                            onClick={() => setSelectedCoachGender('male')}
                                            className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                                                selectedCoachGender === 'male'
                                                    ? 'bg-sky-700 text-white border-sky-700'
                                                    : 'bg-white text-sky-800 border-sky-200 hover:bg-sky-50'
                                            }`}
                                        >
                                            男性コーチとして提案
                                        </button>
                                        <button
                                            type="button"
                                            aria-pressed={selectedCoachGender === 'female'}
                                            onClick={() => setSelectedCoachGender('female')}
                                            className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                                                selectedCoachGender === 'female'
                                                    ? 'bg-pink-700 text-white border-pink-700'
                                                    : 'bg-white text-pink-800 border-pink-200 hover:bg-pink-50'
                                            }`}
                                        >
                                            女性コーチとして提案
                                        </button>
                                    </div>
                                    <p className="text-[11px] text-sky-900/85 leading-relaxed">
                                        初回のみ選択が必要です。選んだ性別はプロフィールに保存され、次回以降は自動で適用されます。
                                    </p>
                                </>
                            ) : (
                                <p className="text-[11px] text-sky-900/85 leading-relaxed">
                                    ご提案いただいた日程は、このままお客様への日程提案に載ります（確定後に初めてお名前と連絡先が開示されます）。
                                </p>
                            )}
                        </div>
                        {draftSlots.map((slot, idx) => {
                            const dur = durationPreview(slot.splitIndividual)
                            const endLabel = minutesToTime(
                                slot.startHour * 60 + slot.startMinute + dur
                            )

                            return (
                                <div
                                    key={idx}
                                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-bold text-sky-900 bg-sky-100 px-2.5 py-0.5 rounded-full">
                                            候補 {idx + 1}
                                        </span>
                                        {draftSlots.length > 1 && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => removeSlot(idx)}
                                                className="h-8 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2"
                                            >
                                                <Trash2 className="h-3.5 w-3.5 mr-1" />
                                                削除
                                            </Button>
                                        )}
                                    </div>

                                    {/* 日付 */}
                                    <div className="space-y-1">
                                        <label
                                            htmlFor={`quick-date-${idx}`}
                                            className="text-xs font-semibold text-slate-700 block"
                                        >
                                            レッスン実施日
                                        </label>
                                        <Input
                                            id={`quick-date-${idx}`}
                                            type="date"
                                            value={slot.dateStr}
                                            onChange={(e) =>
                                                updateSlot(idx, { dateStr: e.target.value })
                                            }
                                            className="h-11 bg-white text-base sm:text-sm"
                                            required
                                        />
                                    </div>

                                    {/* 開始時刻 */}
                                    <div className="space-y-1">
                                        <span className="text-xs font-semibold text-slate-700 block">
                                            開始時刻（自動計算：→ {endLabel} / {dur}分）
                                        </span>
                                        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                                            <Select
                                                value={String(slot.startHour)}
                                                onValueChange={(v) =>
                                                    updateSlot(idx, { startHour: Number(v) })
                                                }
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
                                            <span className="text-xs font-bold text-slate-500">:</span>
                                            <Select
                                                value={String(slot.startMinute)}
                                                onValueChange={(v) =>
                                                    updateSlot(idx, { startMinute: Number(v) })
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

                                    {/* 2名受講時の形式 */}
                                    {leadSummary.hasSecondStudent && (
                                        <div className="space-y-1">
                                            <span className="text-xs font-semibold text-slate-700 block">
                                                2名受講の実施形式
                                            </span>
                                            <div className="grid grid-cols-2 gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        updateSlot(idx, { splitIndividual: true })
                                                    }
                                                    className={`min-h-[40px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                                                        slot.splitIndividual
                                                            ? 'bg-slate-900 text-white border-slate-900'
                                                            : 'bg-white text-slate-700 border-slate-200'
                                                    }`}
                                                >
                                                    1人ずつ60分×2（120分）
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        updateSlot(idx, { splitIndividual: false })
                                                    }
                                                    className={`min-h-[40px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                                                        !slot.splitIndividual
                                                            ? 'bg-slate-900 text-white border-slate-900'
                                                            : 'bg-white text-slate-700 border-slate-200'
                                                    }`}
                                                >
                                                    2名同時ペア（60分）
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {/* 会場選択 */}
                                    <div className="space-y-1.5">
                                        <label
                                            htmlFor={`quick-loc-${idx}`}
                                            className="text-xs font-semibold text-slate-700 flex items-center gap-1"
                                        >
                                            <MapPin className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                                            <span>実施会場（プール）</span>
                                        </label>

                                        {(leadSummary.candidateLocations.length > 0 ||
                                            coachFacilities.length > 0) && (
                                            <div className="flex flex-wrap gap-1.5">
                                                {leadSummary.candidateLocations.map((loc) => (
                                                    <button
                                                        key={`cand-${loc}`}
                                                        type="button"
                                                        onClick={() =>
                                                            updateSlot(idx, {
                                                                location: loc,
                                                                isLocationProposal: false,
                                                            })
                                                        }
                                                        className={`text-[11px] px-2.5 py-1.5 rounded-lg border font-medium ${
                                                            slot.location === loc
                                                                ? 'bg-sky-600 text-white border-sky-600 font-bold'
                                                                : 'bg-white text-slate-700 border-slate-200 hover:border-sky-300'
                                                        }`}
                                                    >
                                                        {loc}
                                                    </button>
                                                ))}
                                                {coachFacilities
                                                    .filter(
                                                        (f) =>
                                                            !leadSummary.candidateLocations.includes(f)
                                                    )
                                                    .slice(0, 6)
                                                    .map((fac) => (
                                                        <button
                                                            key={`coach-${fac}`}
                                                            type="button"
                                                            onClick={() =>
                                                                updateSlot(idx, {
                                                                    location: fac,
                                                                    isLocationProposal: true,
                                                                })
                                                            }
                                                            className={`text-[11px] px-2.5 py-1.5 rounded-lg border font-medium inline-flex items-center gap-1 ${
                                                                slot.location === fac
                                                                    ? 'bg-sky-600 text-white border-sky-600 font-bold'
                                                                    : 'bg-white text-slate-600 border-slate-200 hover:border-sky-300'
                                                            }`}
                                                        >
                                                            <Building2 className="h-3 w-3 shrink-0" />
                                                            <span>{fac}</span>
                                                        </button>
                                                    ))}
                                            </div>
                                        )}

                                        <Input
                                            id={`quick-loc-${idx}`}
                                            type="text"
                                            list={`quick-facilities-list-${idx}`}
                                            value={slot.location}
                                            onChange={(e) =>
                                                updateSlot(idx, {
                                                    location: e.target.value,
                                                    isLocationProposal:
                                                        !leadSummary.candidateLocations.includes(
                                                            e.target.value.trim()
                                                        ),
                                                })
                                            }
                                            placeholder="プール名を選択または入力"
                                            className="h-11 bg-white text-base sm:text-sm"
                                            required
                                        />
                                        <datalist id={`quick-facilities-list-${idx}`}>
                                            {allFacilities.map((f) => (
                                                <option key={f.id} value={f.name} />
                                            ))}
                                        </datalist>
                                    </div>

                                    {/* 品質担保のための定型補足タグ */}
                                    <div className="space-y-1.5">
                                        <span className="text-xs font-semibold text-slate-700 block">
                                            会場・条件の補足タグ（任意・定型選択）
                                        </span>
                                        <div className="flex flex-wrap gap-1.5">
                                            {PROPOSAL_PRESET_TAGS.map((tag) => {
                                                const active = slot.presetTags.includes(tag.id)
                                                return (
                                                    <button
                                                        key={tag.id}
                                                        type="button"
                                                        aria-pressed={active}
                                                        onClick={() => toggleTag(idx, tag.id)}
                                                        className={`text-[11px] px-2.5 py-1.5 rounded-full border font-medium transition-colors ${
                                                            active
                                                                ? 'bg-slate-900 text-white border-slate-900 font-bold'
                                                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                                        }`}
                                                    >
                                                        {active ? `✓ ${tag.label}` : `＋ ${tag.label}`}
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </div>
                                </div>
                            )
                        })}

                        {draftSlots.length < 5 && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={addSlot}
                                className="w-full min-h-[44px] border-dashed border-sky-300 text-sky-700 hover:bg-sky-50 text-xs font-bold"
                            >
                                <Plus className="h-4 w-4 mr-1.5 shrink-0" />
                                別の候補日時を追加する（残り {5 - draftSlots.length} 枠）
                            </Button>
                        )}

                        {/* コーチからの補足コメント（定型チップ＋任意テキスト） */}
                        <div className="rounded-xl border border-sky-200/80 bg-sky-50/40 p-3.5 space-y-2.5">
                            <label
                                htmlFor="quick-coach-comment"
                                className="text-xs font-bold text-slate-800 flex items-center gap-1.5"
                            >
                                <MessageSquare className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                                <span>お客様への補足コメント（任意・日程相談の参考に表示されます）</span>
                            </label>
                            <div className="flex flex-wrap gap-1.5">
                                {COACH_COMMENT_PRESETS.map((preset) => {
                                    const active = coachComment.includes(preset)
                                    return (
                                        <button
                                            key={preset}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() => toggleCommentPreset(preset)}
                                            className={`text-[11px] px-2.5 py-1.5 rounded-full border font-medium transition-colors text-left ${
                                                active
                                                    ? 'bg-sky-600 text-white border-sky-600 font-bold'
                                                    : 'bg-white text-slate-700 border-slate-200 hover:border-sky-300'
                                            }`}
                                        >
                                            {active ? `✓ ${preset}` : `＋ ${preset}`}
                                        </button>
                                    )
                                })}
                            </div>
                            <Input
                                id="quick-coach-comment"
                                type="text"
                                maxLength={300}
                                value={coachComment}
                                onChange={(e) => setCoachComment(e.target.value)}
                                placeholder="例：水曜・金曜の17時以降も調整可能です"
                                className="h-11 bg-white text-xs sm:text-sm"
                            />
                        </div>

                        {/* お客様への日程提案 掲載プレビュー */}
                        {draftSlots[0] && (
                            <div className="rounded-xl border border-[#CBE6F0] bg-[#F4FAFC] p-3.5 space-y-2">
                                <div className="text-[11px] font-bold text-[#0E4D64]">
                                    お客様への日程提案にこのように載ります（表示プレビュー）
                                </div>
                                <div className="rounded-lg bg-white border border-[#D6EAF2] p-3 space-y-1.5 text-xs">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E6F4F9] text-[#0E4D64]">
                                            候補 1
                                        </span>
                                        <span
                                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                selectedCoachGender === 'female'
                                                    ? 'bg-[#FDF2F8] border border-[#FBCFE8] text-[#9D174D]'
                                                    : selectedCoachGender === 'male'
                                                      ? 'bg-[#E6F4F9] border border-[#CBE6F0] text-[#0E4D64]'
                                                      : 'bg-slate-100 text-slate-600'
                                            }`}
                                        >
                                            {selectedCoachGender === 'female'
                                                ? '女性コーチ'
                                                : selectedCoachGender === 'male'
                                                  ? '男性コーチ'
                                                  : '性別を選択してください'}
                                        </span>
                                    </div>
                                    <div className="font-bold text-slate-900 tabular-nums">
                                        {draftSlots[0].dateStr || 'YYYY-MM-DD'}{' '}
                                        {String(draftSlots[0].startHour).padStart(2, '0')}:
                                        {String(draftSlots[0].startMinute).padStart(2, '0')}〜
                                        {minutesToTime(
                                            draftSlots[0].startHour * 60 +
                                                draftSlots[0].startMinute +
                                                durationPreview(draftSlots[0].splitIndividual)
                                        )}
                                    </div>
                                    <div className="text-slate-600 break-words">
                                        予定会場：{draftSlots[0].location || '未入力'}
                                    </div>
                                </div>
                                <p className="text-[11px] text-[#475569] leading-relaxed">
                                    お名前は非公開のまま提案に載り、お客様がこの候補を選ぶとそのままあなたの担当としてアサインが確定します。
                                </p>
                            </div>
                        )}

                        <Button
                            type="submit"
                            disabled={submitting}
                            className="w-full min-h-[48px] bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-xl"
                        >
                            {submitting ? (
                                <>
                                    <Loader2 className="h-4 w-4 animate-spin mr-2 shrink-0" />
                                    登録・重複チェック中...
                                </>
                            ) : (
                                `この ${draftSlots.length} 件の日程候補を提案する`
                            )}
                        </Button>
                    </form>
                </CardContent>
            </Card>
        </div>
    )
}
