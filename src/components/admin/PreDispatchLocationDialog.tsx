'use client'

import { useEffect, useId, useMemo, useState } from 'react'
import {
    AlertTriangle,
    Building2,
    Check,
    Loader2,
    MapPin,
    Plus,
    Save,
    Search,
    Send,
    Sparkles,
    Users,
    X,
} from 'lucide-react'
import { toast } from 'sonner'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
    approveAndDispatchLeadAction,
    previewMatchingCoachesForLocationsAction,
    updateLeadCandidateLocationsAction,
} from '@/actions/leads'
import { suggestCandidateLocations } from '@/lib/location-matcher'
import {
    detectFlexibleLocationLead,
    isPlaceholderLocation,
    parseCandidateLocations,
} from '@/lib/lead-location-proposal'
import { isNinetyMinuteLead, type LessonDurationMinutes } from '@/lib/lead-datetime'
import { hasFemaleOrNominationRequest } from '@/lib/trial-booking-gchat-card'

export interface PreDispatchFacilityItem {
    id: string
    name: string
    facility_fee?: number | null
    is_facility_fee_applied?: boolean | null
}

export interface PreDispatchLeadMinimal {
    id: string
    name: string
    area: string | null
    lesson_location: string | null
    datetime1: string | null
    datetime2: string | null
    datetime3: string | null
    available_times: string | null
    skill_level: string | null
    notes: string | null
    status: string | null
    second_student_name?: string | null
}

interface PreDispatchLocationDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    lead: PreDispatchLeadMinimal | null
    facilities: PreDispatchFacilityItem[]
    mode?: 'dispatch' | 'save_only'
    initialDurationMinutes?: LessonDurationMinutes
    onCompleted: () => void
}

const CONSULT_PLACEHOLDER = '近隣施設（生徒様と相談の上決定）'

function getFacilityFeeAmount(facility: PreDispatchFacilityItem): number {
    if (typeof facility.facility_fee === 'number' && facility.facility_fee > 0) {
        return facility.facility_fee
    }
    return facility.is_facility_fee_applied ? 1500 : 0
}

/**
 * 案件通知前の場所（予定プール・施設・エリア候補）確認・選択＆配信対象コーチプレビューモーダル
 */
export function PreDispatchLocationDialog({
    open,
    onOpenChange,
    lead,
    facilities,
    mode = 'dispatch',
    initialDurationMinutes,
    onCompleted,
}: PreDispatchLocationDialogProps) {
    const baseId = useId()
    const [selectedLocations, setSelectedLocations] = useState<string[]>([])
    const [searchQuery, setSearchQuery] = useState('')
    const [customInput, setCustomInput] = useState('')
    const [durationMinutes, setDurationMinutes] = useState<LessonDurationMinutes>(60)

    const [savingOnly, setSavingOnly] = useState(false)
    const [dispatching, setDispatching] = useState(false)

    // 配信対象コーチのライブプレビュー
    const [previewLoading, setPreviewLoading] = useState(false)
    const [matchedCoaches, setMatchedCoaches] = useState<
        Array<{ coachId: string; coachName: string; score: number; matchedReasons: string[] }>
    >([])
    const [matchReason, setMatchReason] = useState('')

    const recommendedFacilityNames = useMemo(() => {
        if (!lead) return []
        const raw = suggestCandidateLocations(lead.area, facilities)
        return parseCandidateLocations(raw).filter((loc) => !isPlaceholderLocation(loc))
    }, [lead, facilities])

    useEffect(() => {
        if (open && lead) {
            setSearchQuery('')
            setCustomInput('')
            const defaultDuration: LessonDurationMinutes =
                initialDurationMinutes ?? (isNinetyMinuteLead(lead.notes) ? 90 : 60)
            setDurationMinutes(defaultDuration)

            const savedList = parseCandidateLocations(lead.lesson_location)
            if (savedList.length > 0) {
                setSelectedLocations(savedList)
            } else if (recommendedFacilityNames.length > 0) {
                setSelectedLocations(recommendedFacilityNames)
            } else {
                setSelectedLocations([CONSULT_PLACEHOLDER])
            }
        }
    }, [open, lead, recommendedFacilityNames, initialDurationMinutes])

    const candidateLocationText = useMemo(
        () => selectedLocations.join(', '),
        [selectedLocations]
    )

    // 選択された場所が変わるたびに配信対象コーチをデバウンス付きでプレビュー取得
    useEffect(() => {
        if (!open || !lead) return
        let cancelled = false
        setPreviewLoading(true)

        const timer = window.setTimeout(async () => {
            try {
                const res = await previewMatchingCoachesForLocationsAction({
                    leadId: lead.id,
                    candidateLocationText,
                })
                if (!cancelled && res.success) {
                    setMatchedCoaches(res.coaches)
                    setMatchReason(res.reason)
                }
            } finally {
                if (!cancelled) {
                    setPreviewLoading(false)
                }
            }
        }, 220)

        return () => {
            cancelled = true
            window.clearTimeout(timer)
        }
    }, [open, lead, candidateLocationText])

    if (!lead) return null

    const flexInfo = detectFlexibleLocationLead(lead)
    const hasFemaleAlert = hasFemaleOrNominationRequest(lead.notes)
    const recommendedSet = new Set(recommendedFacilityNames)
    const facilityMapByName = new Map(
        facilities.map((f) => [f.name.trim(), f] as const)
    )

    const toggleLocation = (locName: string) => {
        const clean = locName.trim()
        if (!clean) return
        setSelectedLocations((prev) => {
            if (prev.includes(clean)) {
                return prev.filter((item) => item !== clean)
            }
            // 具体施設を選択した際はプレースホルダを自動解除して分かりやすくする
            const withoutPlaceholder = isPlaceholderLocation(clean)
                ? [clean]
                : prev.filter((item) => !isPlaceholderLocation(item)).concat(clean)
            return Array.from(new Set(withoutPlaceholder))
        })
    }

    const handleAddCustom = () => {
        const tokens = parseCandidateLocations(customInput)
        if (tokens.length === 0) return
        setSelectedLocations((prev) => {
            const base = prev.filter((item) => !isPlaceholderLocation(item))
            return Array.from(new Set([...base, ...tokens]))
        })
        setCustomInput('')
    }

    const filteredOtherFacilities = facilities.filter((f) => {
        const cleanName = f.name.trim()
        if (recommendedSet.has(cleanName)) return false
        const q = searchQuery.trim().toLowerCase()
        if (!q) return true
        return cleanName.toLowerCase().includes(q)
    })

    const handleSaveOnly = async () => {
        if (selectedLocations.length === 0) {
            toast.error('予定プールを1つ以上選択するか、「相談の上決定」を選択してください')
            return
        }
        setSavingOnly(true)
        try {
            const res = await updateLeadCandidateLocationsAction({
                leadId: lead.id,
                locations: selectedLocations,
            })
            if (res.success) {
                toast.success('予定プール（候補施設）を保存しました')
                onCompleted()
                onOpenChange(false)
            } else {
                toast.error(res.error || '予定プールの保存に失敗しました')
            }
        } finally {
            setSavingOnly(false)
        }
    }

    const handleDispatchSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (selectedLocations.length === 0) {
            toast.error('コーチへ通知する予定プールを1つ以上選択してください')
            return
        }
        setDispatching(true)
        try {
            const res = await approveAndDispatchLeadAction(
                lead.id,
                undefined,
                durationMinutes,
                {
                    overrideLocations: selectedLocations,
                    isAdminCuratedLocation: true,
                }
            )
            if (res.success) {
                if (res.sentIndividualCount > 0) {
                    toast.success(
                        `選定した場所（${res.location}）で ${res.sentIndividualCount} 名のコーチへ案件通知を配信しました！`
                    )
                } else {
                    toast.warning(
                        '予定プールを保存して募集開始に更新しましたが、条件合致コーチが0名のため配信は行われませんでした'
                    )
                }
                onCompleted()
                onOpenChange(false)
            } else {
                toast.error(res.error || '案件通知の配信に失敗しました')
            }
        } finally {
            setDispatching(false)
        }
    }

    const isRecruiting = lead.status === '募集開始'

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="w-[calc(100vw-1.5rem)] max-w-2xl max-h-[92vh] overflow-y-auto bg-white p-5 sm:p-6 rounded-2xl">
                <DialogHeader>
                    <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                        <MapPin className="h-5 w-5 text-sky-600 shrink-0" />
                        <span>
                            {mode === 'save_only'
                                ? `予定プール（候補施設）の確認・選択（${lead.name} 様）`
                                : `案件通知前の場所（予定プール）確認・配信（${lead.name} 様）`}
                        </span>
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-500">
                        お客様の希望エリアから抽出した推奨プールや施設マスタから、コーチへ提示する候補施設を簡単に選択・調整できます。
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleDispatchSubmit} className="space-y-4 py-1">
                    {/* 女性コーチ・指名アラート */}
                    {hasFemaleAlert && (
                        <div
                            role="alert"
                            className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 flex items-start gap-2"
                        >
                            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                            <div>
                                <p className="font-bold">女性コーチ希望・または指名の記載があります</p>
                                <p className="text-[11px] text-rose-800 mt-0.5">
                                    備考欄をご確認の上、一斉通知ではなく管理画面からの個別直接アサインもご検討ください。
                                </p>
                            </div>
                        </div>
                    )}

                    {/* 案件のエリア・希望条件サマリー */}
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5 text-slate-700">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900">
                                希望エリア・最寄駅：{lead.area || '未指定'}
                            </span>
                            {flexInfo.isFlexible && (
                                <Badge
                                    variant="outline"
                                    className={
                                        flexInfo.isCarAvailable
                                            ? 'bg-amber-50 text-amber-800 border-amber-200 text-[10px]'
                                            : 'bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]'
                                    }
                                >
                                    {flexInfo.isCarAvailable ? '🚗 車移動OK・広域可' : '📍 広域移動・場所相談可'}
                                </Badge>
                            )}
                            {lead.second_student_name && (
                                <Badge
                                    variant="outline"
                                    className="bg-sky-50 text-sky-800 border-sky-200 text-[10px]"
                                >
                                    2名申込（2人目: {lead.second_student_name} 様）
                                </Badge>
                            )}
                        </div>
                        <div className="text-[11px] text-slate-600">
                            <span className="font-semibold text-slate-500">希望日時：</span>
                            ① {lead.datetime1 || '未定'}
                            {lead.datetime2 ? ` ／ ② ${lead.datetime2}` : ''}
                            {lead.datetime3 ? ` ／ ③ ${lead.datetime3}` : ''}
                        </div>
                        {lead.notes && (
                            <div className="text-[11px] text-slate-600 whitespace-pre-wrap line-clamp-2">
                                <span className="font-semibold text-slate-500">備考：</span>
                                {lead.notes}
                            </div>
                        )}
                    </div>

                    {/* 現在選択中の予定プール一覧チップ */}
                    <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-sky-950 flex items-center gap-1.5">
                                <Check className="h-3.5 w-3.5 text-sky-700" />
                                選択中の予定プール（{selectedLocations.length}件）
                            </span>
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setSelectedLocations([CONSULT_PLACEHOLDER])}
                                    className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-md px-2 py-1 cursor-pointer"
                                >
                                    「生徒様と相談の上決定」にする
                                </button>
                                {recommendedFacilityNames.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setSelectedLocations(recommendedFacilityNames)}
                                        className="text-[11px] font-semibold text-sky-700 hover:text-sky-900 bg-white border border-sky-200 rounded-md px-2 py-1 cursor-pointer"
                                    >
                                        エリア推奨に戻す
                                    </button>
                                )}
                            </div>
                        </div>

                        {selectedLocations.length === 0 ? (
                            <p className="text-xs text-rose-600 font-medium">
                                予定プールが未選択です。下の候補から1つ以上チェックしてください。
                            </p>
                        ) : (
                            <div className="flex flex-wrap gap-1.5">
                                {selectedLocations.map((loc) => {
                                    const fac = facilityMapByName.get(loc)
                                    const fee = fac ? getFacilityFeeAmount(fac) : 0
                                    return (
                                        <span
                                            key={loc}
                                            className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-sky-300 px-2.5 py-1 text-xs font-semibold text-slate-900 shadow-2xs"
                                        >
                                            <span>{loc}</span>
                                            {fee > 0 && (
                                                <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded">
                                                    施設料¥{fee.toLocaleString()}
                                                </span>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => toggleLocation(loc)}
                                                className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                                                aria-label={`${loc} を選択解除`}
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </button>
                                        </span>
                                    )
                                })}
                            </div>
                        )}
                    </div>

                    {/* 1. エリアから自動抽出した推奨プール候補 */}
                    <fieldset className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                        <legend className="px-1.5 text-xs font-bold text-slate-800 flex items-center gap-1">
                            <Sparkles className="h-3.5 w-3.5 text-amber-500 inline" />
                            <span>希望エリアからの推奨プール候補</span>
                        </legend>
                        {recommendedFacilityNames.length === 0 ? (
                            <p className="text-xs text-slate-500">
                                希望エリア「{lead.area || '未指定'}」に直接一致する推奨プールはありません。下の施設マスタから選択してください。
                            </p>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {recommendedFacilityNames.map((name, idx) => {
                                    const checked = selectedLocations.includes(name)
                                    const fac = facilityMapByName.get(name)
                                    const fee = fac ? getFacilityFeeAmount(fac) : 0
                                    const checkId = `${baseId}-rec-${idx}`
                                    return (
                                        <div
                                            key={name}
                                            className={`flex items-center gap-2.5 rounded-lg border p-2.5 min-h-[44px] transition-colors ${
                                                checked
                                                    ? 'border-sky-400 bg-sky-50/60'
                                                    : 'border-slate-200 bg-white hover:bg-slate-50'
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                id={checkId}
                                                checked={checked}
                                                onChange={() => toggleLocation(name)}
                                                className="h-4 w-4 accent-sky-600 shrink-0 cursor-pointer"
                                            />
                                            <label
                                                htmlFor={checkId}
                                                className="flex-1 text-xs font-semibold text-slate-900 cursor-pointer flex flex-wrap items-center justify-between gap-1"
                                            >
                                                <span>{name}</span>
                                                {fee > 0 && (
                                                    <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                                        ¥{fee.toLocaleString()}
                                                    </span>
                                                )}
                                            </label>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </fieldset>

                    {/* 2. 全施設マスタ検索・複数選択 */}
                    <fieldset className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                        <legend className="px-1.5 text-xs font-bold text-slate-800 flex items-center gap-1">
                            <Building2 className="h-3.5 w-3.5 text-slate-600 inline" />
                            <span>施設マスタから検索して追加選択（全{facilities.length}施設）</span>
                        </legend>
                        <div className="relative">
                            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                            <label htmlFor={`${baseId}-facility-search`} className="sr-only">
                                施設マスタを検索
                            </label>
                            <Input
                                id={`${baseId}-facility-search`}
                                type="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="プール・施設名で絞り込み（例: 東京体育館、品川、渋谷...）"
                                className="h-9 pl-8 text-xs bg-slate-50/60"
                                autoCorrect="off"
                                spellCheck={false}
                            />
                        </div>

                        <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                            {filteredOtherFacilities.length === 0 ? (
                                <p className="col-span-2 py-3 text-center text-xs text-slate-400">
                                    該当する施設が見つかりません
                                </p>
                            ) : (
                                filteredOtherFacilities.map((fac) => {
                                    const cleanName = fac.name.trim()
                                    const checked = selectedLocations.includes(cleanName)
                                    const fee = getFacilityFeeAmount(fac)
                                    const checkId = `${baseId}-fac-${fac.id}`
                                    return (
                                        <div
                                            key={fac.id}
                                            className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 min-h-[40px] ${
                                                checked
                                                    ? 'border-sky-400 bg-sky-50/60'
                                                    : 'border-slate-200/80 bg-white hover:bg-slate-50'
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                id={checkId}
                                                checked={checked}
                                                onChange={() => toggleLocation(cleanName)}
                                                className="h-4 w-4 accent-sky-600 shrink-0 cursor-pointer"
                                            />
                                            <label
                                                htmlFor={checkId}
                                                className="flex-1 text-xs text-slate-800 cursor-pointer flex items-center justify-between gap-1 min-w-0"
                                            >
                                                <span className="truncate font-medium">{cleanName}</span>
                                                {fee > 0 && (
                                                    <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded shrink-0">
                                                        ¥{fee.toLocaleString()}
                                                    </span>
                                                )}
                                            </label>
                                        </div>
                                    )
                                })
                            )}
                        </div>

                        {/* マスタ外施設の自由追加 */}
                        <div className="pt-1.5 border-t border-slate-100 flex items-center gap-2">
                            <label htmlFor={`${baseId}-custom-loc`} className="sr-only">
                                マスタ未登録のプール・場所を自由入力で追加
                            </label>
                            <Input
                                id={`${baseId}-custom-loc`}
                                type="text"
                                value={customInput}
                                onChange={(e) => setCustomInput(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                        e.preventDefault()
                                        handleAddCustom()
                                    }
                                }}
                                placeholder="マスタ未登録のプール名・エリアを自由入力して追加..."
                                className="h-8 text-xs flex-1"
                            />
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={handleAddCustom}
                                disabled={!customInput.trim()}
                                className="h-8 text-xs px-2.5 shrink-0"
                            >
                                <Plus className="h-3.5 w-3.5 mr-1" />
                                追加
                            </Button>
                        </div>
                    </fieldset>

                    {/* 3. レッスン時間設定（配信時） */}
                    <fieldset className="rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
                        <legend className="px-1.5 text-xs font-bold text-slate-800">
                            体験レッスン時間枠
                        </legend>
                        <div className="flex flex-wrap items-center gap-4 text-xs">
                            <div className="inline-flex items-center gap-2">
                                <input
                                    type="radio"
                                    id={`${baseId}-dur-60`}
                                    name={`${baseId}-duration`}
                                    checked={durationMinutes === 60}
                                    onChange={() => setDurationMinutes(60)}
                                    className="h-4 w-4 accent-sky-600 cursor-pointer"
                                />
                                <label
                                    htmlFor={`${baseId}-dur-60`}
                                    className="font-semibold text-slate-800 cursor-pointer"
                                >
                                    60分（標準）
                                </label>
                            </div>
                            <div className="inline-flex items-center gap-2">
                                <input
                                    type="radio"
                                    id={`${baseId}-dur-90`}
                                    name={`${baseId}-duration`}
                                    checked={durationMinutes === 90}
                                    onChange={() => setDurationMinutes(90)}
                                    className="h-4 w-4 accent-amber-600 cursor-pointer"
                                />
                                <label
                                    htmlFor={`${baseId}-dur-90`}
                                    className="font-semibold text-amber-900 cursor-pointer"
                                >
                                    90分体験希望として募集
                                </label>
                            </div>
                        </div>
                    </fieldset>

                    {/* 4. リアルタイム配信対象コーチプレビュー */}
                    <div
                        role="status"
                        aria-live="polite"
                        className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                            matchedCoaches.length > 0
                                ? 'border-emerald-200 bg-emerald-50/50 text-emerald-950'
                                : 'border-amber-200 bg-amber-50/60 text-amber-950'
                        }`}
                    >
                        <div className="flex items-center justify-between gap-2">
                            <span className="font-bold flex items-center gap-1.5">
                                <Users className="h-4 w-4 shrink-0" />
                                <span>
                                    この場所設定での通知対象コーチ：{matchedCoaches.length}名
                                </span>
                            </span>
                            {previewLoading && (
                                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                    再計算中...
                                </span>
                            )}
                        </div>
                        {matchedCoaches.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {matchedCoaches.map((c) => (
                                    <span
                                        key={c.coachId}
                                        title={c.matchedReasons.join(' / ')}
                                        className="inline-flex items-center gap-1 rounded-full bg-white border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900"
                                    >
                                        {c.coachName}
                                    </span>
                                ))}
                            </div>
                        ) : (
                            <p className="text-[11px] text-amber-800">
                                {matchReason ||
                                    '現在のエリア・予定プールに合致する稼働コーチが見つかりません。近隣の対応プールを追加すると対象コーチが広がります。'}
                            </p>
                        )}
                    </div>

                    <DialogFooter className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={savingOnly || dispatching}
                            onClick={handleSaveOnly}
                            className="h-10 text-xs font-semibold border-slate-300 text-slate-800 gap-1.5"
                        >
                            {savingOnly ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                                <Save className="h-3.5 w-3.5" />
                            )}
                            場所のみ保存（まだ通知しない）
                        </Button>

                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={savingOnly || dispatching}
                                onClick={() => onOpenChange(false)}
                                className="h-10 text-xs"
                            >
                                閉じる
                            </Button>
                            <Button
                                type="submit"
                                size="sm"
                                disabled={savingOnly || dispatching || selectedLocations.length === 0}
                                className="h-10 px-4 bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold gap-1.5"
                            >
                                {dispatching ? (
                                    <>
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        通知配信中...
                                    </>
                                ) : (
                                    <>
                                        <Send className="h-3.5 w-3.5" />
                                        {isRecruiting
                                            ? `この場所でコーチへ再通知（${matchedCoaches.length}名）`
                                            : `この場所で承認・案件通知（${matchedCoaches.length}名）`}
                                    </>
                                )}
                            </Button>
                        </div>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
