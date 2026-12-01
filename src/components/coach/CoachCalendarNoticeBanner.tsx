'use client'

import React, { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog'
import {
    Sparkles,
    BookOpen,
    CheckCircle2,
    AlertTriangle,
    CalendarPlus,
    ShieldCheck,
    X,
} from 'lucide-react'

/**
 * コーチ用スケジュールページのトップに表示するコンパクトなお知らせバー＆使い方マニュアルポップアップ
 */
export function CoachCalendarNoticeBanner() {
    const [dismissed, setDismissed] = useState(false)
    const [open, setOpen] = useState(false)

    return (
        <>
            {!dismissed && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-sky-50/90 border border-sky-200/80 text-sky-900 shadow-sm">
                    <div className="flex items-center gap-2 min-w-0">
                        <Sparkles className="h-4 w-4 text-sky-600 shrink-0" />
                        <p className="text-xs sm:text-sm font-medium leading-snug">
                            <span className="font-bold">Googleカレンダー双方向連携</span>に対応しました！
                        </p>
                    </div>

                    <div className="flex items-center gap-1.5 ml-auto">
                        <Dialog open={open} onOpenChange={setOpen}>
                            <DialogTrigger asChild>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2.5 text-xs font-bold bg-white border-sky-300 text-sky-700 hover:bg-sky-100 rounded-lg gap-1"
                                >
                                    <BookOpen className="h-3.5 w-3.5 shrink-0" />
                                    <span>設定方法・ルール</span>
                                </Button>
                            </DialogTrigger>

                            <DialogContent className="max-w-lg max-h-[88vh] flex flex-col p-0 overflow-hidden">
                                <DialogHeader className="p-4 sm:p-6 pb-3 border-b bg-slate-50/80">
                                    <div className="flex items-center gap-2">
                                        <Badge variant="outline" className="bg-sky-100 text-sky-800 border-sky-200 text-[10px] sm:text-xs font-semibold">
                                            コーチ向けガイド
                                        </Badge>
                                        <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                                            カレンダー連携の使い方・ルール
                                        </DialogTitle>
                                    </div>
                                    <DialogDescription className="text-xs sm:text-sm text-slate-600 mt-1">
                                        Googleカレンダーでの日時調整が自動でポータルにも反映されます。
                                    </DialogDescription>
                                </DialogHeader>

                                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 text-xs sm:text-sm text-slate-700">
                                    {/* 1. かんたん設定手順 */}
                                    <div className="space-y-2.5">
                                        <h3 className="font-bold text-slate-900 flex items-center gap-1.5 text-sm">
                                            <CalendarPlus className="h-4 w-4 text-sky-600 shrink-0" />
                                            <span>初回設定（30秒で完了）</span>
                                        </h3>
                                        <ol className="space-y-2 bg-slate-50 p-3.5 rounded-xl border border-slate-200 list-decimal list-inside text-xs leading-relaxed">
                                            <li>
                                                スケジュール画面の <strong>「Google自動同期を有効にする」</strong>（または「カレンダーアプリ連携」＞「Google」タブ）を押します。
                                            </li>
                                            <li>
                                                ご自身の <strong>Googleアカウント</strong> でログインし、アクセスを許可します。
                                            </li>
                                            <li>
                                                完了すると、ポータルとGoogleカレンダーの<strong>双方向同期が自動でON</strong>になります！
                                            </li>
                                        </ol>
                                        <p className="text-[11px] text-slate-500 leading-relaxed">
                                            ※ iPhone標準カレンダー（Appleカレンダー）やOutlookで確認したい場合は、「カレンダーアプリ連携」ボタンから1タップで追加できます（確認専用・片方向）。
                                        </p>
                                    </div>

                                    {/* 2. 双方向同期のルール */}
                                    <div className="space-y-2.5">
                                        <h3 className="font-bold text-slate-900 flex items-center gap-1.5 text-sm">
                                            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                                            <span>ご利用上の大切なルール</span>
                                        </h3>

                                        <div className="space-y-2">
                                            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-emerald-200 bg-emerald-50/50">
                                                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                                                <div className="text-xs leading-relaxed">
                                                    <div className="font-bold text-emerald-900">日時・場所・メモの変更は自動反映</div>
                                                    <p className="text-slate-600 mt-0.5">
                                                        生徒様と日程調整をしてGoogleカレンダー上で日時や場所を変更すると、ポータル側も自動で更新されます。
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-200 bg-amber-50/60">
                                                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                                                <div className="text-xs leading-relaxed">
                                                    <div className="font-bold text-amber-900">キャンセル（削除）は必ずポータルから！</div>
                                                    <p className="text-slate-600 mt-0.5">
                                                        誤削除を防ぐため、<strong>Googleカレンダー上で予定を消してもポータルからは削除されません</strong>。レッスンをキャンセルする際は、必ずポータルから削除してください。
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-600 space-y-1 leading-relaxed">
                                                <div className="font-bold text-slate-800">その他のご注意</div>
                                                <ul className="list-disc list-inside space-y-1">
                                                    <li>すでに<strong>レッスン報告済み・決済済み</strong>の予定は保護され、Google側から上書きされません。</li>
                                                    <li>新規のレッスン登録は、生徒紐づけや回数計算のため<strong>原則ポータルからご登録</strong>ください。</li>
                                                    <li>前日リマインド（朝送信）以降に日時を変更した場合は、生徒様へ公式LINE等から直接ご連絡をお願いいたします。</li>
                                                </ul>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </DialogContent>
                        </Dialog>

                        <button
                            type="button"
                            onClick={() => setDismissed(true)}
                            title="お知らせを閉じる"
                            className="p-1 rounded-md text-sky-500 hover:text-sky-800 hover:bg-sky-100 transition-colors"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </div>
                </div>
            )}
        </>
    )
}
