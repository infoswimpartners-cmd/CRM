'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
    AlertCircle,
    BookOpen,
    Calendar,
    Check,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Clock,
    CreditCard,
    Loader2,
    MapPin,
    MessageCircle,
    ShieldCheck,
} from 'lucide-react'
import type { CustomerVisibleProposalSlot } from '@/lib/lead-schedule-proposal'
import { GENERAL_TIME_SLOT_OPTIONS_I18N } from '@/lib/trial-form-i18n'

interface CustomerScheduleSelectClientProps {
    token: string
    customerDisplayName: string
    requestedArea: string | null
    hasSecondStudent: boolean
    adminMessage: string | null
    slots: CustomerVisibleProposalSlot[]
    lineConsultHref: string
}

interface ConfirmedResult {
    coachName: string
    coachLineUrl: string | null
    confirmedDate: string
    confirmedLocation: string
    amountStr: string
    paymentLink: string
    guideUrl: string
}

/**
 * お客様専用・体験レッスン日程選択クライアントUI
 * - swim-partners-web-design（#F2F9FC / #D6EAF2 / #0E4D64 / #05A847・絵文字なし・ピル型CTA）
 * - japanese-mobile-ui-wrap（360px幅での途中改行・横はみ出しゼロ）
 * - Modern Web Guidance（ネイティブ <dialog> 確認モーダル、セマンティック radio、aria-live）
 */
export function CustomerScheduleSelectClient({
    token,
    customerDisplayName,
    requestedArea,
    hasSecondStudent,
    adminMessage,
    slots,
    lineConsultHref,
}: CustomerScheduleSelectClientProps) {
    const [selectedProposalId, setSelectedProposalId] = useState<string>(
        slots.length === 1 ? slots[0].proposalId : ''
    )
    const [submitting, setSubmitting] = useState(false)
    const [errorMsg, setErrorMsg] = useState<string | null>(null)
    const [confirmed, setConfirmed] = useState<ConfirmedResult | null>(null)

    // 「どれも合わない」再調整フォーム
    const [showDeclinePanel, setShowDeclinePanel] = useState(slots.length === 0)
    const [preferredTimeSlots, setPreferredTimeSlots] = useState<string[]>([])
    const [preferredNote, setPreferredNote] = useState('')
    const [declineSubmitted, setDeclineSubmitted] = useState(false)
    const [declineEscalated, setDeclineEscalated] = useState(false)

    // ネイティブ <dialog> 確認モーダル制御
    const confirmDialogRef = useRef<HTMLDialogElement | null>(null)
    const selectedSlot = slots.find((s) => s.proposalId === selectedProposalId) || null

    useEffect(() => {
        const dialogEl = confirmDialogRef.current
        if (!dialogEl) return
        const handleCancel = () => {
            if (submitting) return
        }
        dialogEl.addEventListener('cancel', handleCancel)
        return () => dialogEl.removeEventListener('cancel', handleCancel)
    }, [submitting])

    const openConfirmDialog = () => {
        if (!selectedSlot) {
            setErrorMsg('ご希望の日程候補を1つお選びください。')
            return
        }
        setErrorMsg(null)
        confirmDialogRef.current?.showModal()
    }

    const closeConfirmDialog = () => {
        if (submitting) return
        confirmDialogRef.current?.close()
    }

    const handleConfirmSelection = async () => {
        if (!selectedSlot || submitting) return
        setSubmitting(true)
        setErrorMsg(null)

        try {
            const res = await fetch('/api/proposals/customer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token,
                    action: 'accept',
                    proposalId: selectedSlot.proposalId,
                }),
            })
            const data = await res.json()

            if (res.ok && data.success && data.confirmed) {
                confirmDialogRef.current?.close()
                setConfirmed(data.confirmed)
                window.scrollTo({ top: 0, behavior: 'smooth' })
                return
            }

            confirmDialogRef.current?.close()
            setErrorMsg(
                data.error ||
                    '日程を確定できませんでした。恐れ入りますが画面を再読み込みの上、別の候補をお選びください。'
            )
        } catch {
            confirmDialogRef.current?.close()
            setErrorMsg('通信エラーが発生しました。電波状況をご確認のうえ再度お試しください。')
        } finally {
            setSubmitting(false)
        }
    }

    const togglePreferredSlot = (val: string) => {
        setPreferredTimeSlots((prev) =>
            prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val]
        )
    }

    const handleSubmitDecline = async (e: React.FormEvent) => {
        e.preventDefault()
        if (submitting) return
        if (preferredTimeSlots.length === 0 && !preferredNote.trim()) {
            setErrorMsg('ご希望の曜日・時間帯、またはご要望を1つ以上ご入力ください。')
            return
        }

        setSubmitting(true)
        setErrorMsg(null)
        try {
            const res = await fetch('/api/proposals/customer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    token,
                    action: 'decline',
                    preferredTimeSlots,
                    preferredNote: preferredNote.trim() || null,
                }),
            })
            const data = await res.json()

            if (res.ok && data.success) {
                setDeclineSubmitted(true)
                setDeclineEscalated(Boolean(data.escalated))
                window.scrollTo({ top: 0, behavior: 'smooth' })
                return
            }

            setErrorMsg(data.error || 'ご希望の送信に失敗しました。')
        } catch {
            setErrorMsg('通信エラーが発生しました。時間をおいて再度お試しください。')
        } finally {
            setSubmitting(false)
        }
    }

    // 1. 確定完了画面
    if (confirmed) {
        return (
            <section className="bg-white/94 border border-[#D6EAF2] rounded-2xl overflow-hidden">
                <div className="bg-[#0E4D64] p-6 text-white text-center space-y-2">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-white/15 border border-white/25">
                        <Check className="h-7 w-7 text-white stroke-[3]" aria-hidden="true" />
                    </div>
                    <p className="text-[11px] font-bold tracking-widest uppercase text-[#A5D8E8]">
                        RESERVATION CONFIRMED
                    </p>
                    <h1 className="text-xl sm:text-2xl font-bold">体験レッスンの日程が確定しました</h1>
                    <p className="text-xs sm:text-sm text-[#E6F4F9] leading-relaxed">
                        ご選択ありがとうございます。公式LINE・メールにも同じご案内をお送りしております。
                    </p>
                </div>

                <div className="p-5 sm:p-7 space-y-5">
                    <div className="rounded-xl bg-[#F4FAFC] border border-[#CBE6F0] p-4 space-y-3 text-sm">
                        <div className="space-y-0.5">
                            <span className="text-xs text-[#64748B] block">担当コーチ</span>
                            <span className="font-bold text-[#2D3748]">
                                {confirmed.coachName} コーチ
                            </span>
                        </div>
                        <div className="space-y-0.5 border-t border-[#E2EFF4] pt-2.5">
                            <span className="text-xs text-[#64748B] block">確定日時</span>
                            <span className="font-bold text-[#0E4D64] tabular-nums">
                                {confirmed.confirmedDate}
                            </span>
                        </div>
                        <div className="space-y-0.5 border-t border-[#E2EFF4] pt-2.5">
                            <span className="text-xs text-[#64748B] block">会場</span>
                            <span className="font-bold text-[#2D3748] break-words">
                                {confirmed.confirmedLocation}
                            </span>
                        </div>
                        <div className="space-y-0.5 border-t border-[#E2EFF4] pt-2.5">
                            <span className="text-xs text-[#64748B] block">体験レッスン料（税込）</span>
                            <span className="font-bold text-[#0E4D64] tabular-nums">
                                ¥{confirmed.amountStr}
                            </span>
                        </div>
                    </div>

                    <div className="rounded-xl bg-[#F3F9FB] border border-[#D6EAF2] p-4 text-xs text-[#475569] leading-relaxed space-y-1.5">
                        <p className="font-bold text-[#0E4D64]">当日までのステップ</p>
                        <p>
                            1. 下のボタンから担当コーチのLINEを追加し、お名前をお送りください（当日の集合場所をご案内します）。
                        </p>
                        <p>
                            2. 体験料はレッスン前日までにクレジットカードにて事前決済をお願いいたします。
                        </p>
                    </div>

                    <div className="flex flex-col gap-3">
                        {confirmed.coachLineUrl && (
                            <a
                                href={confirmed.coachLineUrl}
                                target="_blank"
                                rel="nofollow noopener noreferrer"
                                className="w-full min-h-[48px] px-5 py-3.5 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                            >
                                <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>担当コーチのLINEを追加する</span>
                            </a>
                        )}
                        {confirmed.paymentLink && (
                            <a
                                href={confirmed.paymentLink}
                                className="w-full min-h-[48px] px-5 py-3.5 rounded-full bg-[#0E4D64] hover:bg-[#0B394F] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                            >
                                <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>体験料の決済へ進む（¥{confirmed.amountStr}）</span>
                            </a>
                        )}
                        <Link
                            href="/for-firsttime"
                            className="w-full min-h-[48px] px-5 py-3 rounded-full bg-white border border-[#0E4D64] text-[#0E4D64] hover:bg-[#E6F4F9] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                        >
                            <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>初めての方へガイド（持ち物・注意事項）</span>
                        </Link>
                    </div>
                </div>
            </section>
        )
    }

    // 2. 別日程希望の送信完了画面
    if (declineSubmitted) {
        return (
            <section className="bg-white/94 border border-[#D6EAF2] rounded-2xl p-6 sm:p-8 text-center space-y-5">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E6F4F9] text-[#0E4D64]">
                    <CheckCircle2 className="h-7 w-7 shrink-0" aria-hidden="true" />
                </div>
                <div className="space-y-2">
                    <h1 className="text-lg sm:text-xl font-bold text-[#2D3748]">
                        ご希望の日時・時間帯を受け付けました
                    </h1>
                    <p className="text-sm text-[#475569] leading-relaxed">
                        {declineEscalated
                            ? '事務局スタッフにてご希望内容を確認のうえ、公式LINEまたはメールより改めて個別にご案内いたします。'
                            : 'いただいたご希望をもとに、担当コーチのスケジュールを再度確認し、改めて候補日程をお送りいたします。'}
                    </p>
                </div>
                <div className="pt-1">
                    <a
                        href={lineConsultHref}
                        target="_blank"
                        rel="nofollow noopener noreferrer"
                        className="w-full min-h-[48px] px-5 py-3 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                        <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>公式LINEを開く</span>
                    </a>
                </div>
            </section>
        )
    }

    // 3. メインの日程選択UI
    return (
        <div className="space-y-5">
            {/* 導入・安心メッセージ */}
            <section className="bg-white/94 border border-[#D6EAF2] rounded-2xl p-5 sm:p-6 space-y-3">
                <div className="space-y-1">
                    <h1 className="text-lg sm:text-xl font-bold text-[#2D3748] leading-snug">
                        {customerDisplayName} 様への
                        <br className="sm:hidden" />
                        体験レッスン候補日程
                    </h1>
                    {requestedArea && (
                        <p className="text-xs text-[#64748B] flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-[#0E4D64] shrink-0" aria-hidden="true" />
                            <span>ご希望エリア：{requestedArea}</span>
                        </p>
                    )}
                </div>

                <p className="text-sm text-[#475569] leading-relaxed whitespace-pre-wrap">
                    {adminMessage ||
                        '担当コーチのスケジュールを確認し、ご案内可能な候補日程をご用意いたしました。ご都合のよい日時を1つお選びください。'}
                </p>

                <div className="rounded-xl bg-[#F3F9FB] border border-[#D6EAF2] p-3.5 flex items-start gap-2.5 text-xs text-[#475569] leading-relaxed">
                    <ShieldCheck className="h-4 w-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-0.5 min-w-0 flex-1">
                        <p className="font-bold text-[#0E4D64]">
                            この時点で料金は発生いたしません
                        </p>
                        <p>
                            お支払いはレッスン前日までの事前決済です。確定後も集合場所や細かなご不安は担当コーチ・事務局へLINEでお気軽にご相談いただけます。
                        </p>
                    </div>
                </div>
            </section>

            {/* エラー通知 */}
            {errorMsg && (
                <div
                    role="alert"
                    aria-live="assertive"
                    className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-2.5 text-xs sm:text-sm text-rose-800"
                >
                    <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="leading-relaxed min-w-0 flex-1">{errorMsg}</span>
                </div>
            )}

            {/* 候補日程リスト */}
            {slots.length > 0 ? (
                <section className="bg-white/94 border border-[#D6EAF2] rounded-2xl p-5 sm:p-6 space-y-4">
                    <fieldset className="space-y-3">
                        <legend className="text-sm font-bold text-[#2D3748] mb-2">
                            ご案内可能な候補日程（{slots.length}件）
                        </legend>

                        <div className="space-y-3">
                            {slots.map((slot, index) => {
                                const isSelected = selectedProposalId === slot.proposalId
                                const inputId = `proposal-slot-${slot.proposalId}`
                                return (
                                    <label
                                        key={slot.proposalId}
                                        htmlFor={inputId}
                                        className={`block rounded-2xl border-2 p-4 cursor-pointer transition-all ${
                                            isSelected
                                                ? 'border-[#0E4D64] bg-[#F3F9FB]'
                                                : 'border-[#D6EAF2] bg-white hover:border-[#5CB6D6]'
                                        }`}
                                    >
                                        <div className="flex items-start gap-3">
                                            <input
                                                id={inputId}
                                                type="radio"
                                                name="selectedProposal"
                                                value={slot.proposalId}
                                                checked={isSelected}
                                                onChange={() => {
                                                    setSelectedProposalId(slot.proposalId)
                                                    setErrorMsg(null)
                                                }}
                                                className="mt-1 h-5 w-5 shrink-0 accent-[#0E4D64]"
                                            />
                                            <div className="min-w-0 flex-1 space-y-2">
                                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E6F4F9] text-[#0E4D64]">
                                                        候補 {index + 1}
                                                    </span>
                                                    <span className="text-[11px] text-[#64748B] tabular-nums">
                                                        {slot.durationMinutes === 120 && hasSecondStudent
                                                            ? '60分×2名（計120分）'
                                                            : `${slot.durationMinutes}分レッスン`}
                                                    </span>
                                                </div>

                                                <div className="space-y-0.5">
                                                    <div className="text-base sm:text-lg font-bold text-[#2D3748] tabular-nums">
                                                        {slot.displayDateLabel} {slot.displayTimeRange}
                                                    </div>
                                                    <div className="flex items-start gap-1.5 text-xs sm:text-sm text-[#475569]">
                                                        <MapPin
                                                            className="h-4 w-4 text-[#0E4D64] shrink-0 mt-0.5"
                                                            aria-hidden="true"
                                                        />
                                                        <span className="font-medium break-words min-w-0 flex-1">
                                                            {slot.location}
                                                        </span>
                                                    </div>
                                                </div>

                                                {slot.locationProposalNote && (
                                                    <p className="text-xs text-[#475569] bg-white/80 border border-[#E2EFF4] rounded-lg px-2.5 py-1.5 leading-relaxed">
                                                        {slot.locationProposalNote}
                                                    </p>
                                                )}

                                                {slot.presetTagLabels.length > 0 && (
                                                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                                                        {slot.presetTagLabels.map((tag) => (
                                                            <span
                                                                key={tag}
                                                                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white border border-[#CBE6F0] text-[#0E4D64]"
                                                            >
                                                                {tag}
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}

                                                <div className="flex items-center gap-1 text-[11px] text-[#64748B] pt-0.5 tabular-nums">
                                                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                                    <span>ご回答目安：{slot.expiresAtLabel}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </label>
                                )
                            })}
                        </div>
                    </fieldset>

                    <div className="pt-2 space-y-2.5">
                        <button
                            type="button"
                            onClick={openConfirmDialog}
                            disabled={submitting}
                            className="w-full min-h-[52px] px-5 py-3.5 rounded-full bg-[#0E4D64] hover:bg-[#0B394F] disabled:bg-slate-300 text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                        >
                            <span>選んだ日程の内容を確認する</span>
                        </button>
                        <p className="text-[11px] text-center text-[#64748B]">
                            ボタンを押すと確認画面が開きます（まだ確定されません）
                        </p>
                    </div>
                </section>
            ) : (
                <section className="bg-white/94 border border-[#D6EAF2] rounded-2xl p-5 sm:p-6 text-center space-y-2">
                    <p className="text-sm font-bold text-[#2D3748]">
                        現在選択可能な候補日程がございません
                    </p>
                    <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                        回答期限を過ぎたか、別の日程で調整中です。下よりご希望の曜日・時間帯をお知らせいただくか、公式LINEよりご連絡ください。
                    </p>
                </section>
            )}

            {/* 「どれも合わない」別日程希望・LINE相談導線 */}
            <section className="bg-white/94 border border-[#D6EAF2] rounded-2xl overflow-hidden">
                <button
                    type="button"
                    aria-expanded={showDeclinePanel}
                    aria-controls="customer-repropose-panel"
                    onClick={() => setShowDeclinePanel((prev) => !prev)}
                    className="w-full min-h-[48px] px-5 py-4 flex items-center justify-between gap-2 text-left text-xs sm:text-sm font-bold text-[#0E4D64] hover:bg-[#F3F9FB] transition-colors"
                >
                    <span>ご都合が合う日程がない場合（別の日程・時間帯を伝える）</span>
                    {showDeclinePanel ? (
                        <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                </button>

                {showDeclinePanel && (
                    <form
                        id="customer-repropose-panel"
                        onSubmit={handleSubmitDecline}
                        className="px-5 pb-6 pt-2 border-t border-[#E2EFF4] space-y-4"
                    >
                        <p className="text-xs text-[#475569] leading-relaxed">
                            ご都合のつきやすい曜日や時間帯を選んで送信いただくと、担当コーチの予定を再度お調べしてご案内いたします。
                        </p>

                        <div className="space-y-2">
                            <span className="text-xs font-bold text-[#2D3748] block">
                                ご希望の曜日・時間帯（複数選択可）
                            </span>
                            <div className="flex flex-wrap gap-2">
                                {GENERAL_TIME_SLOT_OPTIONS_I18N.map((opt) => {
                                    const checked = preferredTimeSlots.includes(opt.value)
                                    return (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            aria-pressed={checked}
                                            onClick={() => togglePreferredSlot(opt.value)}
                                            className={`min-h-[40px] px-3.5 py-2 rounded-full border text-xs font-medium transition-colors whitespace-nowrap ${
                                                checked
                                                    ? 'bg-[#0E4D64] border-[#0E4D64] text-white font-bold'
                                                    : 'bg-white border-[#CBE6F0] text-[#2D3748] hover:border-[#0E4D64]'
                                            }`}
                                        >
                                            {checked ? `✓ ${opt.ja}` : opt.ja}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <label
                                htmlFor="customer-preferred-note"
                                className="text-xs font-bold text-[#2D3748] block"
                            >
                                具体的なご希望日やご要望（任意）
                            </label>
                            <textarea
                                id="customer-preferred-note"
                                name="preferredNote"
                                rows={3}
                                maxLength={500}
                                value={preferredNote}
                                onChange={(e) => setPreferredNote(e.target.value)}
                                placeholder="例：来週の水曜・木曜の16:30以降、または来月の日曜午前なら調整しやすいです"
                                className="w-full rounded-xl border border-[#CBE6F0] bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#2D3748] focus:outline-none focus:ring-2 focus:ring-[#0E4D64]"
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={submitting}
                            className="w-full min-h-[48px] px-5 py-3 rounded-full bg-white border-2 border-[#0E4D64] text-[#0E4D64] hover:bg-[#E6F4F9] disabled:opacity-50 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                        >
                            {submitting ? (
                                <>
                                    <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                                    <span>送信しています...</span>
                                </>
                            ) : (
                                <span>別の日程・時間帯で再調整を依頼する</span>
                            )}
                        </button>
                    </form>
                )}
            </section>

            {/* まずはLINEで相談する逃げ道 */}
            <div className="bg-white/80 border border-[#D6EAF2] rounded-2xl p-4 sm:p-5 text-center space-y-2.5">
                <p className="text-xs text-[#475569] leading-relaxed">
                    会場の雰囲気やお子様のご様子など、確定前に相談したいことがある場合は公式LINEへ直接メッセージをお送りください。
                </p>
                <a
                    href={lineConsultHref}
                    target="_blank"
                    rel="nofollow noopener noreferrer"
                    className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                    <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>公式LINEで直接相談する</span>
                </a>
            </div>

            {/* ネイティブ <dialog> 確認モーダル（Modern Web Guidance 準拠） */}
            <dialog
                ref={confirmDialogRef}
                aria-labelledby="confirm-schedule-title"
                className="w-[calc(100vw-2rem)] max-w-md rounded-2xl border border-[#D6EAF2] bg-white p-0 text-[#2D3748] backdrop:bg-slate-900/45 overscroll-contain m-auto"
            >
                {selectedSlot && (
                    <div className="p-5 sm:p-6 space-y-5">
                        <div className="space-y-1.5">
                            <h1
                                id="confirm-schedule-title"
                                className="text-lg font-bold text-[#2D3748]"
                            >
                                こちらの日程で確定してよろしいですか？
                            </h1>
                            <p className="text-xs text-[#475569] leading-relaxed">
                                確定すると担当コーチの名前・LINE追加URLおよび当日のご案内がすぐに表示されます（この時点での課金はありません）。
                            </p>
                        </div>

                        <div className="rounded-xl bg-[#F4FAFC] border border-[#CBE6F0] p-4 space-y-2 text-sm">
                            <div>
                                <span className="text-[11px] text-[#64748B] block">選択した日時</span>
                                <span className="font-bold text-[#0E4D64] tabular-nums">
                                    {selectedSlot.displayDateLabel} {selectedSlot.displayTimeRange}
                                </span>
                            </div>
                            <div className="border-t border-[#E2EFF4] pt-2">
                                <span className="text-[11px] text-[#64748B] block">会場</span>
                                <span className="font-bold text-[#2D3748] break-words">
                                    {selectedSlot.location}
                                </span>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <button
                                type="button"
                                onClick={closeConfirmDialog}
                                disabled={submitting}
                                className="w-full min-h-[48px] px-4 py-3 rounded-full border border-slate-300 bg-white text-[#475569] hover:bg-slate-50 text-xs sm:text-sm font-bold whitespace-nowrap"
                            >
                                戻って選び直す
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmSelection}
                                disabled={submitting}
                                className="w-full min-h-[48px] px-4 py-3 rounded-full bg-[#0E4D64] hover:bg-[#0B394F] disabled:bg-slate-300 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap"
                            >
                                {submitting ? (
                                    <>
                                        <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                                        <span>確定処理中...</span>
                                    </>
                                ) : (
                                    <span>この日程で確定する</span>
                                )}
                            </button>
                        </div>
                    </div>
                )}
            </dialog>
        </div>
    )
}
