'use client'

import { useState } from 'react'
import {
    Building2,
    Calendar,
    Clock,
    Loader2,
    MapPin,
    Plus,
    Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import {
    submitCoachScheduleProposalsAction,
    withdrawCoachScheduleProposalAction,
} from '@/actions/lead-proposals'
import {
    PROPOSAL_PRESET_TAGS,
    formatProposalDeadlineJst,
    type ProposalPresetTagId,
} from '@/lib/lead-schedule-proposal'
import {
    START_HOUR_OPTIONS,
    START_MINUTE_OPTIONS,
    minutesToTime,
} from '@/lib/lead-datetime'
import type { CoachOpenLeadItem } from '@/lib/coach-leads'

interface CoachProposeScheduleDialogProps {
    lead: CoachOpenLeadItem
    coachFacilities: string[]
    allFacilities: Array<{ id: string; name: string }>
    onCompleted: () => void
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

function getJstDateAfterDays(days: number): string {
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Tokyo',
    }).format(new Date(Date.now() + days * 24 * 60 * 60 * 1000))
}

/**
 * コーチ案件紹介ページ（/coach/leads）用の「別日程を提案する」ダイアログ
 * - 希望日が合わない・希望が少ない案件に対して、最大5枠の候補日時と定型タグを提案できる
 * - 自分が現在提案中（仮押さえ中）の枠の1タップ取り下げも同モーダル内で行える
 */
export function CoachProposeScheduleDialog({
    lead,
    coachFacilities,
    allFacilities,
    onCompleted,
}: CoachProposeScheduleDialogProps) {
    const [open, setOpen] = useState(false)
    const defaultLoc = lead.candidateLocations[0] || coachFacilities[0] || ''

    const makeDraft = (daysOffset = 2): DraftSlot => ({
        dateStr: getJstDateAfterDays(daysOffset),
        startHour: 16,
        startMinute: 0,
        location: defaultLoc,
        isLocationProposal: lead.candidateLocations.length === 0,
        splitIndividual: true,
        presetTags: [],
    })

    const [draftSlots, setDraftSlots] = useState<DraftSlot[]>([makeDraft(2)])
    const [submitting, setSubmitting] = useState(false)
    const [withdrawingId, setWithdrawingId] = useState<string | null>(null)

    const myProposals = lead.myActiveProposals || []
    const hasSecondStudent = Boolean(lead.second_student_name)

    const updateSlot = (idx: number, patch: Partial<DraftSlot>) => {
        setDraftSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)))
    }

    const toggleTag = (idx: number, tagId: ProposalPresetTagId) => {
        setDraftSlots((prev) =>
            prev.map((s, i) => {
                if (i !== idx) return s
                const exists = s.presetTags.includes(tagId)
                return {
                    ...s,
                    presetTags: exists
                        ? s.presetTags.filter((t) => t !== tagId)
                        : [...s.presetTags, tagId],
                }
            })
        )
    }

    const handleSubmit = async () => {
        if (submitting) return
        for (let i = 0; i < draftSlots.length; i++) {
            if (!draftSlots[i].dateStr) {
                toast.error(`候補${i + 1}の日付を選択してください`)
                return
            }
            if (!draftSlots[i].location.trim()) {
                toast.error(`候補${i + 1}の会場を入力または選択してください`)
                return
            }
        }

        setSubmitting(true)
        try {
            const res = await submitCoachScheduleProposalsAction({
                leadId: lead.id,
                slots: draftSlots.map((s) => ({
                    dateStr: s.dateStr,
                    startHour: s.startHour,
                    startMinute: s.startMinute,
                    location: s.location.trim(),
                    isLocationProposal: s.isLocationProposal,
                    splitIndividual: s.splitIndividual,
                    presetTags: s.presetTags,
                })),
            })

            if (res.success) {
                toast.success(
                    'createdCount' in res
                        ? `${res.createdCount}件の日程候補を提案しました（事務局確認後にお客様へ案内されます）`
                        : '日程候補を提案しました'
                )
                setOpen(false)
                setDraftSlots([makeDraft(2)])
                onCompleted()
            } else {
                toast.error(res.error || '日程提案の登録に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setSubmitting(false)
        }
    }

    const handleWithdraw = async (proposalId: string) => {
        if (withdrawingId) return
        setWithdrawingId(proposalId)
        try {
            const res = await withdrawCoachScheduleProposalAction(proposalId)
            if (res.success) {
                toast.success('仮押さえ枠を取り下げました')
                onCompleted()
            } else {
                toast.error(res.error || '取り下げに失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setWithdrawingId(null)
        }
    }

    const getDuration = (splitIndividual: boolean) =>
        hasSecondStudent && splitIndividual ? 120 : lead.isNinetyMinutes ? 90 : 60

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                setOpen(next)
                if (next) {
                    setDraftSlots([makeDraft(2)])
                }
            }}
        >
            <DialogTrigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    className="w-full sm:w-auto min-h-[44px] px-4 font-semibold border-sky-300 text-sky-800 bg-sky-50/70 hover:bg-sky-100 rounded-xl whitespace-nowrap"
                >
                    <Calendar className="h-4 w-4 mr-1.5 shrink-0" />
                    <span>
                        {myProposals.length > 0
                            ? `別日程を提案（提案中 ${myProposals.length}件）`
                            : '別日程を提案する'}
                    </span>
                </Button>
            </DialogTrigger>
            <DialogContent className="w-[calc(100vw-1.5rem)] max-w-[500px] max-h-[90vh] overflow-y-auto bg-white p-4 sm:p-6 rounded-2xl">
                <DialogHeader className="text-left">
                    <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                        対応可能な別日程を提案する
                    </DialogTitle>
                    <DialogDescription className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                        お客様の希望日に合わない場合でも、ご自身が対応可能な日時（最大5枠）を提案できます。登録枠は事務局確認後にお客様へご案内されます。
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-2 min-w-0">
                    {/* 既存の自分の提案枠 */}
                    {myProposals.length > 0 && (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2">
                            <div className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                                <Clock className="h-3.5 w-3.5 shrink-0" />
                                <span>あなたが提案中（仮押さえ中）の枠</span>
                            </div>
                            {myProposals.map((p) => (
                                <div
                                    key={p.id}
                                    className="rounded-lg bg-white border border-emerald-200/80 p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                >
                                    <div className="min-w-0 flex-1 space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="font-bold text-slate-900 tabular-nums">
                                                {p.formatted_datetime}
                                            </span>
                                            <Badge
                                                variant="outline"
                                                className="text-[10px] bg-slate-50 text-slate-700"
                                            >
                                                {p.status === 'pending_admin'
                                                    ? '事務局確認待ち'
                                                    : 'お客様回答待ち'}
                                            </Badge>
                                        </div>
                                        <div className="text-slate-600 break-words">
                                            会場：{p.location}
                                        </div>
                                        <div className="text-[11px] text-slate-400 tabular-nums">
                                            期限：{formatProposalDeadlineJst(p.expires_at)}
                                        </div>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={withdrawingId === p.id}
                                        onClick={() => handleWithdraw(p.id)}
                                        className="min-h-[38px] border-rose-200 text-rose-700 hover:bg-rose-50 text-xs shrink-0"
                                    >
                                        {withdrawingId === p.id ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                                        ) : (
                                            <Trash2 className="h-3.5 w-3.5 mr-1 shrink-0" />
                                        )}
                                        取り下げ
                                    </Button>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* 新規提案枠入力 */}
                    {draftSlots.map((slot, idx) => {
                        const dur = getDuration(slot.splitIndividual)
                        const endLabel = minutesToTime(slot.startHour * 60 + slot.startMinute + dur)
                        return (
                            <div
                                key={idx}
                                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3"
                            >
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold text-sky-900 bg-sky-100 px-2.5 py-0.5 rounded-full">
                                        追加候補 {idx + 1}
                                    </span>
                                    {draftSlots.length > 1 && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() =>
                                                setDraftSlots((prev) =>
                                                    prev.filter((_, i) => i !== idx)
                                                )
                                            }
                                            className="h-7 px-2 text-xs text-rose-600"
                                        >
                                            <Trash2 className="h-3.5 w-3.5 mr-1" />
                                            削除
                                        </Button>
                                    )}
                                </div>

                                <div className="space-y-1">
                                    <label className="text-xs font-semibold text-slate-700 block">
                                        実施日
                                    </label>
                                    <Input
                                        type="date"
                                        value={slot.dateStr}
                                        onChange={(e) =>
                                            updateSlot(idx, { dateStr: e.target.value })
                                        }
                                        className="h-11 bg-white text-sm"
                                    />
                                </div>

                                <div className="space-y-1">
                                    <span className="text-xs font-semibold text-slate-700 block tabular-nums">
                                        開始時刻（→ {endLabel} / {dur}分）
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

                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                                        <MapPin className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                                        <span>会場（プール）</span>
                                    </label>
                                    <div className="flex flex-wrap gap-1.5">
                                        {lead.candidateLocations.map((loc) => (
                                            <button
                                                key={loc}
                                                type="button"
                                                onClick={() =>
                                                    updateSlot(idx, {
                                                        location: loc,
                                                        isLocationProposal: false,
                                                    })
                                                }
                                                className={`text-[11px] px-2.5 py-1 rounded-lg border ${
                                                    slot.location === loc
                                                        ? 'bg-sky-600 text-white border-sky-600 font-bold'
                                                        : 'bg-white text-slate-700 border-slate-200'
                                                }`}
                                            >
                                                {loc}
                                            </button>
                                        ))}
                                        {coachFacilities
                                            .filter((f) => !lead.candidateLocations.includes(f))
                                            .slice(0, 5)
                                            .map((fac) => (
                                                <button
                                                    key={fac}
                                                    type="button"
                                                    onClick={() =>
                                                        updateSlot(idx, {
                                                            location: fac,
                                                            isLocationProposal: true,
                                                        })
                                                    }
                                                    className={`text-[11px] px-2.5 py-1 rounded-lg border inline-flex items-center gap-1 ${
                                                        slot.location === fac
                                                            ? 'bg-sky-600 text-white border-sky-600 font-bold'
                                                            : 'bg-white text-slate-600 border-slate-200'
                                                    }`}
                                                >
                                                    <Building2 className="h-3 w-3 shrink-0" />
                                                    <span>{fac}</span>
                                                </button>
                                            ))}
                                    </div>
                                    <Input
                                        type="text"
                                        list={`coach-modal-facilities-${idx}`}
                                        value={slot.location}
                                        onChange={(e) =>
                                            updateSlot(idx, {
                                                location: e.target.value,
                                                isLocationProposal:
                                                    !lead.candidateLocations.includes(
                                                        e.target.value.trim()
                                                    ),
                                            })
                                        }
                                        placeholder="プール名を選択または入力"
                                        className="h-11 bg-white text-sm"
                                    />
                                    <datalist id={`coach-modal-facilities-${idx}`}>
                                        {allFacilities.map((f) => (
                                            <option key={f.id} value={f.name} />
                                        ))}
                                    </datalist>
                                </div>

                                <div className="space-y-1.5">
                                    <span className="text-xs font-semibold text-slate-700 block">
                                        補足タグ（任意・定型選択）
                                    </span>
                                    <div className="flex flex-wrap gap-1.5">
                                        {PROPOSAL_PRESET_TAGS.map((tag) => {
                                            const active = slot.presetTags.includes(tag.id)
                                            return (
                                                <button
                                                    key={tag.id}
                                                    type="button"
                                                    onClick={() => toggleTag(idx, tag.id)}
                                                    className={`text-[11px] px-2.5 py-1 rounded-full border ${
                                                        active
                                                            ? 'bg-slate-900 text-white border-slate-900 font-bold'
                                                            : 'bg-white text-slate-600 border-slate-200'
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
                            onClick={() =>
                                setDraftSlots((prev) => [
                                    ...prev,
                                    {
                                        ...makeDraft(prev.length + 2),
                                        location:
                                            prev[prev.length - 1]?.location || defaultLoc,
                                    },
                                ])
                            }
                            className="w-full min-h-[42px] border-dashed border-sky-300 text-sky-700 text-xs font-bold"
                        >
                            <Plus className="h-4 w-4 mr-1.5 shrink-0" />
                            候補枠を追加する（残り {5 - draftSlots.length} 枠）
                        </Button>
                    )}
                </div>

                <DialogFooter className="flex flex-col-reverse sm:flex-row gap-2 pt-2">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => setOpen(false)}
                        disabled={submitting}
                        className="w-full sm:w-auto min-h-[44px]"
                    >
                        キャンセル
                    </Button>
                    <Button
                        type="button"
                        onClick={handleSubmit}
                        disabled={submitting}
                        className="w-full sm:w-auto min-h-[44px] bg-sky-700 hover:bg-sky-800 text-white font-semibold"
                    >
                        {submitting ? (
                            <>
                                <Loader2 className="h-4 w-4 animate-spin mr-1.5 shrink-0" />
                                登録中...
                            </>
                        ) : (
                            `${draftSlots.length}件の日程を提案する`
                        )}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
