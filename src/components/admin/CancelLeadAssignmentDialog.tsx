'use client'

import { useEffect, useId, useState } from 'react'
import {
    AlertTriangle,
    Ban,
    CalendarX2,
    CreditCard,
    Loader2,
    RefreshCw,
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
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
    cancelLeadAssignmentAction,
    getLeadAssignmentCancelPreviewAction,
} from '@/actions/leads'

export interface CancelAssignmentLeadMinimal {
    id: string
    name: string
    area: string | null
    assigned_coach_id: string | null
    confirmed_datetime: string | null
    confirmed_location: string | null
    status: string | null
}

interface CancelLeadAssignmentDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    lead: CancelAssignmentLeadMinimal | null
    coachName?: string | null
    onCancelled: (result: {
        leadId: string
        nextStatus: '募集開始' | 'キャンセル'
        openRedispatchDialog: boolean
    }) => void
}

const CANCEL_REASON_PRESETS = [
    'お客様のご都合による日程再調整のため',
    '担当コーチの都合による担当再調整のため',
    'お客様からの体験キャンセルお申し出のため',
    '誤操作・誤アサインの修正のため',
]

/**
 * 管理者向け：体験レッスンアサイン解除（キャンセル）＆コーチ通知ダイアログ
 */
export function CancelLeadAssignmentDialog({
    open,
    onOpenChange,
    lead,
    coachName,
    onCancelled,
}: CancelLeadAssignmentDialogProps) {
    const baseId = useId()
    const [nextStatus, setNextStatus] = useState<'募集開始' | 'キャンセル'>('募集開始')
    const [reason, setReason] = useState('お客様のご都合による日程再調整のため')
    const [notifyCoach, setNotifyCoach] = useState(true)
    const [openRedispatchAfter, setOpenRedispatchAfter] = useState(false)
    const [submitting, setSubmitting] = useState(false)

    // 事前決済・報告状況プレビュー
    const [previewLoading, setPreviewLoading] = useState(false)
    const [isPaid, setIsPaid] = useState(false)
    const [totalPaidAmount, setTotalPaidAmount] = useState(0)
    const [isReported, setIsReported] = useState(false)

    useEffect(() => {
        if (open && lead) {
            setNextStatus('募集開始')
            setReason('お客様のご都合による日程再調整のため')
            setNotifyCoach(true)
            setOpenRedispatchAfter(false)
            setIsPaid(false)
            setTotalPaidAmount(0)
            setIsReported(false)

            setPreviewLoading(true)
            getLeadAssignmentCancelPreviewAction(lead.id)
                .then((res) => {
                    if (res.success) {
                        setIsPaid(res.isPaid)
                        setTotalPaidAmount(res.totalPaidAmount)
                        setIsReported(res.isReported)
                    }
                })
                .finally(() => setPreviewLoading(false))
        }
    }, [open, lead])

    if (!lead) return null

    const displayCoachName = coachName || '担当コーチ'

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setSubmitting(true)
        try {
            const res = await cancelLeadAssignmentAction({
                leadId: lead.id,
                nextStatus,
                reason: reason.trim() || undefined,
                notifyCoach,
            })

            if (res.success) {
                const notifyLabel = notifyCoach
                    ? `（${displayCoachName} コーチへキャンセル通知・カレンダー削除済）`
                    : '（コーチ通知なし）'
                toast.success(
                    nextStatus === 'キャンセル'
                        ? `アサインを解除し、案件をキャンセルにしました${notifyLabel}`
                        : `アサインを解除し、募集開始に戻しました${notifyLabel}`
                )
                const shouldOpenRedispatch = nextStatus === '募集開始' && openRedispatchAfter
                onOpenChange(false)
                onCancelled({
                    leadId: lead.id,
                    nextStatus,
                    openRedispatchDialog: shouldOpenRedispatch,
                })
            } else {
                toast.error(res.error || 'アサイン解除に失敗しました')
            }
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="w-[calc(100vw-1.5rem)] max-w-lg max-h-[90vh] overflow-y-auto bg-white p-5 sm:p-6 rounded-2xl">
                <DialogHeader>
                    <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                        <CalendarX2 className="h-5 w-5 text-rose-600 shrink-0" />
                        <span>アサイン解除（キャンセル）の確認</span>
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-500">
                        担当コーチの紐付けとGoogleカレンダー予定を解除し、コーチへキャンセル通知を送信します。
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4 py-1">
                    {/* 現在のアサイン内容 */}
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5 text-slate-700">
                        <div className="flex items-center justify-between">
                            <span className="text-slate-500 font-semibold">対象のお客様</span>
                            <span className="font-bold text-slate-900">{lead.name} 様</span>
                        </div>
                        <div className="flex items-center justify-between">
                            <span className="text-slate-500 font-semibold">現在の担当コーチ</span>
                            <span className="font-bold text-slate-900">{displayCoachName} コーチ</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 font-semibold shrink-0">確定日時</span>
                            <span className="font-medium text-slate-800 text-right">
                                {lead.confirmed_datetime || '未設定'}
                            </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 font-semibold shrink-0">確定場所</span>
                            <span className="font-medium text-slate-800 text-right">
                                {lead.confirmed_location || '未設定'}
                            </span>
                        </div>
                    </div>

                    {/* 決済済み・報告済み警告バナー */}
                    {previewLoading ? (
                        <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            体験枠の決済・報告状況を確認中...
                        </div>
                    ) : (
                        <>
                            {isPaid && (
                                <div
                                    role="alert"
                                    className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2"
                                >
                                    <CreditCard className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                                    <div className="space-y-0.5">
                                        <p className="font-bold">
                                            事前決済済み（¥{totalPaidAmount.toLocaleString()}）の体験レッスンです
                                        </p>
                                        <p className="text-[11px] text-amber-900 leading-relaxed">
                                            「募集開始に戻す」場合は決済履歴が保持され、別コーチへ再アサインした際にそのまま引き継がれます。「案件自体をキャンセル」する場合は、解除後に請求・決済管理画面から返金手続きをご確認ください。
                                        </p>
                                    </div>
                                </div>
                            )}
                            {isReported && (
                                <div
                                    role="alert"
                                    className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-950 flex items-start gap-2"
                                >
                                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                                    <div>
                                        <p className="font-bold">すでに実施報告済みのスケジュールがあります</p>
                                        <p className="text-[11px] text-rose-800 mt-0.5">
                                            報告済みの実績レコードは削除されず保護されます。
                                        </p>
                                    </div>
                                </div>
                            )}
                        </>
                    )}

                    {/* 解除後のステータス選択（2択なのでラジオボタンで明示） */}
                    <fieldset className="space-y-2">
                        <legend className="text-xs font-bold text-slate-800 mb-1">
                            解除後の案件ステータス
                        </legend>
                        <div
                            className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer ${
                                nextStatus === '募集開始'
                                    ? 'border-sky-400 bg-sky-50/50'
                                    : 'border-slate-200 bg-white'
                            }`}
                        >
                            <input
                                type="radio"
                                id={`${baseId}-status-reopen`}
                                name={`${baseId}-next-status`}
                                checked={nextStatus === '募集開始'}
                                onChange={() => setNextStatus('募集開始')}
                                className="mt-0.5 h-4 w-4 accent-sky-600 shrink-0 cursor-pointer"
                            />
                            <label
                                htmlFor={`${baseId}-status-reopen`}
                                className="flex-1 text-xs cursor-pointer space-y-0.5"
                            >
                                <span className="font-bold text-slate-900 flex items-center gap-1">
                                    <RefreshCw className="h-3.5 w-3.5 text-sky-600" />
                                    募集開始に戻す（日程再調整・別コーチで再募集）
                                </span>
                                <span className="block text-[11px] text-slate-500">
                                    生徒ステータスを「体験予定」に戻し、再度コーチのアサインや日程提案を受け付けられる状態にします。
                                </span>
                            </label>
                        </div>

                        <div
                            className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer ${
                                nextStatus === 'キャンセル'
                                    ? 'border-rose-400 bg-rose-50/40'
                                    : 'border-slate-200 bg-white'
                            }`}
                        >
                            <input
                                type="radio"
                                id={`${baseId}-status-cancel`}
                                name={`${baseId}-next-status`}
                                checked={nextStatus === 'キャンセル'}
                                onChange={() => {
                                    setNextStatus('キャンセル')
                                    if (reason === 'お客様のご都合による日程再調整のため') {
                                        setReason('お客様からの体験キャンセルお申し出のため')
                                    }
                                }}
                                className="mt-0.5 h-4 w-4 accent-rose-600 shrink-0 cursor-pointer"
                            />
                            <label
                                htmlFor={`${baseId}-status-cancel`}
                                className="flex-1 text-xs cursor-pointer space-y-0.5"
                            >
                                <span className="font-bold text-rose-900 flex items-center gap-1">
                                    <Ban className="h-3.5 w-3.5 text-rose-600" />
                                    案件自体をキャンセルにする（体験申込の取消）
                                </span>
                                <span className="block text-[11px] text-slate-500">
                                    アサインを解除した上で案件を「キャンセル」としてクローズし、再募集を行いません。
                                </span>
                            </label>
                        </div>
                    </fieldset>

                    {/* キャンセル理由入力（定型チップ＋自由記述） */}
                    <div className="space-y-2">
                        <Label htmlFor={`${baseId}-cancel-reason`} className="text-xs font-bold text-slate-800">
                            解除・キャンセル理由（コーチへの通知に記載されます）
                        </Label>
                        <div className="flex flex-wrap gap-1.5">
                            {CANCEL_REASON_PRESETS.map((preset) => (
                                <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setReason(preset)}
                                    className={`text-[11px] px-2.5 py-1 rounded-full border transition-colors cursor-pointer ${
                                        reason === preset
                                            ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                    }`}
                                >
                                    {preset}
                                </button>
                            ))}
                        </div>
                        <Textarea
                            id={`${baseId}-cancel-reason`}
                            rows={2}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder="キャンセルや再調整の理由を入力してください"
                            className="text-xs bg-white"
                        />
                    </div>

                    {/* 通知・再募集オプション */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                        <div className="flex items-start gap-2.5">
                            <input
                                type="checkbox"
                                id={`${baseId}-notify-coach`}
                                checked={notifyCoach}
                                onChange={(e) => setNotifyCoach(e.target.checked)}
                                className="mt-0.5 h-4 w-4 accent-sky-600 shrink-0 cursor-pointer"
                            />
                            <label
                                htmlFor={`${baseId}-notify-coach`}
                                className="text-xs text-slate-800 cursor-pointer space-y-0.5"
                            >
                                <span className="font-bold block">
                                    {displayCoachName} コーチへキャンセル通知を送る（推奨）
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                    Google Chat・メール（カレンダー取消.ics付）・連携済LINEへ、ポータルログイン不要で詳細が確認できる解除通知を送信します。
                                </span>
                            </label>
                        </div>

                        {nextStatus === '募集開始' && (
                            <div className="flex items-start gap-2.5 pt-2 border-t border-slate-200/80">
                                <input
                                    type="checkbox"
                                    id={`${baseId}-redispatch`}
                                    checked={openRedispatchAfter}
                                    onChange={(e) => setOpenRedispatchAfter(e.target.checked)}
                                    className="mt-0.5 h-4 w-4 accent-sky-600 shrink-0 cursor-pointer"
                                />
                                <label
                                    htmlFor={`${baseId}-redispatch`}
                                    className="text-xs font-semibold text-sky-900 cursor-pointer"
                                >
                                    解除完了後、続けて「場所確認・コーチへの再案内」画面を開く
                                </label>
                            </div>
                        )}
                    </div>

                    <DialogFooter className="gap-2 pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={submitting}
                            onClick={() => onOpenChange(false)}
                            className="h-10 text-xs"
                        >
                            やめる
                        </Button>
                        <Button
                            type="submit"
                            size="sm"
                            disabled={submitting}
                            className="h-10 px-5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold gap-1.5"
                        >
                            {submitting ? (
                                <>
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    アサイン解除中...
                                </>
                            ) : nextStatus === 'キャンセル' ? (
                                'アサインを解除して案件キャンセル'
                            ) : (
                                'アサインを解除して募集開始に戻す'
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
