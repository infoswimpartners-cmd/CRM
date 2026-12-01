'use client'

import React, { useState, useEffect } from 'react'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useRouter } from 'next/navigation'
import {
    CalendarPlus,
    Smartphone,
    Copy,
    Check,
    RefreshCw,
    Loader2,
    ExternalLink,
    CheckCircle2,
    Sparkles,
    Info,
    Radio,
    ShieldCheck,
} from 'lucide-react'
import { toast } from 'sonner'
import {
    getOrCreateCoachCalendarTokenAction,
    regenerateCoachCalendarTokenAction,
} from '@/actions/calendar-feed'
import {
    getMyCalendarSyncStatusAction,
    enableMyCalendarWatchAction,
    triggerMyCalendarSyncAction,
} from '@/actions/google-calendar-sync'

interface CalendarSyncDialogProps {
    isGoogleLinked?: boolean
}

/**
 * コーチがポータルのレッスン予定を自分の普段使いのカレンダーアプリ
 * （iPhone標準 / Apple / Google / Outlook）と連携するための設定ダイアログ
 */
export function CalendarSyncDialog({ isGoogleLinked = false }: CalendarSyncDialogProps) {
    const router = useRouter()
    const [open, setOpen] = useState(false)
    const [loading, setLoading] = useState(false)
    const [regenerating, setRegenerating] = useState(false)
    const [token, setToken] = useState<string | null>(null)
    const [copied, setCopied] = useState(false)
    const [watchActive, setWatchActive] = useState(false)
    const [enablingWatch, setEnablingWatch] = useState(false)
    const [syncingNow, setSyncingNow] = useState(false)

    useEffect(() => {
        if (!open) return
        if (isGoogleLinked) {
            getMyCalendarSyncStatusAction().then(res => {
                if (res.success) setWatchActive(res.watchActive)
            }).catch(() => {})
        }
        if (token) return
        const loadToken = async () => {
            setLoading(true)
            try {
                const res = await getOrCreateCoachCalendarTokenAction()
                if (res.success && res.token) {
                    setToken(res.token)
                } else {
                    toast.error(res.error || '連携URLの取得に失敗しました')
                }
            } catch {
                toast.error('連携URLの取得中にエラーが発生しました')
            } finally {
                setLoading(false)
            }
        }
        loadToken()
    }, [open, token])

    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const httpsFeedUrl = token && origin ? `${origin}/api/calendar/feed/${token}.ics` : ''
    const webcalFeedUrl = httpsFeedUrl ? httpsFeedUrl.replace(/^https?:\/\//i, 'webcal://') : ''

    const handleCopyUrl = async () => {
        if (!httpsFeedUrl) return
        try {
            await navigator.clipboard.writeText(httpsFeedUrl)
            setCopied(true)
            toast.success('カレンダー購読URLをコピーしました')
            setTimeout(() => setCopied(false), 2500)
        } catch {
            toast.error('コピーに失敗しました')
        }
    }

    const handleRegenerate = async () => {
        if (!confirm('カレンダー連携URLを再発行しますか？\n再発行すると、以前のURLで連携していたカレンダーアプリは更新されなくなります。')) {
            return
        }
        setRegenerating(true)
        try {
            const res = await regenerateCoachCalendarTokenAction()
            if (res.success && res.token) {
                setToken(res.token)
                toast.success('新しい連携URLを発行しました')
            } else {
                toast.error(res.error || '再発行に失敗しました')
            }
        } catch {
            toast.error('再発行中にエラーが発生しました')
        } finally {
            setRegenerating(false)
        }
    }

    const handleEnableWatch = async () => {
        setEnablingWatch(true)
        try {
            const res = await enableMyCalendarWatchAction()
            if (res.success) {
                setWatchActive(true)
                toast.success('Googleカレンダー双方向同期を有効化しました')
            } else {
                toast.error(res.error || '有効化に失敗しました')
            }
        } catch {
            toast.error('エラーが発生しました')
        } finally {
            setEnablingWatch(false)
        }
    }

    const handleSyncNow = async () => {
        setSyncingNow(true)
        try {
            const res = await triggerMyCalendarSyncAction()
            if (res.success) {
                const total = res.updatedCount + res.createdCount
                if (total > 0) {
                    toast.success(`Googleカレンダーから同期しました（更新:${res.updatedCount}件 / 追加:${res.createdCount}件）`)
                    router.refresh()
                } else {
                    toast.success('最新の状態です（変更はありません）')
                }
            } else {
                toast.error(res.error || '同期に失敗しました')
            }
        } catch {
            toast.error('同期中にエラーが発生しました')
        } finally {
            setSyncingNow(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button
                    variant="outline"
                    className="h-10 sm:h-11 rounded-xl bg-gradient-to-r from-sky-50 to-indigo-50 border-sky-200 text-sky-800 font-bold hover:from-sky-100 hover:to-indigo-100 shadow-sm gap-2 whitespace-nowrap"
                >
                    <Smartphone className="h-4 w-4 text-sky-600 shrink-0" />
                    <span>カレンダーアプリ連携</span>
                    {isGoogleLinked && (
                        <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200 hover:bg-emerald-100 text-[10px] px-1.5 py-0">
                            連携中
                        </Badge>
                    )}
                </Button>
            </DialogTrigger>

            <DialogContent className="max-w-lg max-h-[90vh] flex flex-col p-0 overflow-hidden">
                <DialogHeader className="p-4 sm:p-6 pb-3 border-b bg-slate-50/80">
                    <div className="flex items-center gap-2">
                        <Badge variant="outline" className="bg-sky-100 text-sky-800 border-sky-200 text-[10px] sm:text-xs font-semibold">
                            自動同期
                        </Badge>
                        <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
                            普段お使いのカレンダーアプリで確認する
                        </DialogTitle>
                    </div>
                    <DialogDescription className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                        一度設定すると、ポータルに登録・変更されたレッスン予定が自動でスマホのカレンダーアプリに反映されます。
                    </DialogDescription>
                </DialogHeader>

                <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
                    {loading ? (
                        <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-500">
                            <Loader2 className="h-6 w-6 animate-spin text-sky-600" />
                            <span className="text-xs">専用の連携URLを準備しています...</span>
                        </div>
                    ) : (
                        <>
                            <Tabs defaultValue="apple" className="w-full">
                                <TabsList className="grid grid-cols-3 w-full h-9 sm:h-10">
                                    <TabsTrigger value="apple" className="text-xs sm:text-sm font-semibold">
                                        iPhone / Mac
                                    </TabsTrigger>
                                    <TabsTrigger value="google" className="text-xs sm:text-sm font-semibold">
                                        Google
                                    </TabsTrigger>
                                    <TabsTrigger value="other" className="text-xs sm:text-sm font-semibold">
                                        Outlook等
                                    </TabsTrigger>
                                </TabsList>

                                {/* iPhone / Mac (Appleカレンダー) */}
                                <TabsContent value="apple" className="mt-4 space-y-4">
                                    <div className="p-4 rounded-xl border border-sky-100 bg-sky-50/50 space-y-3">
                                        <div className="flex items-start gap-2.5">
                                            <Sparkles className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
                                            <div className="text-xs text-slate-700 leading-relaxed">
                                                下のボタンを押すだけで、iPhone・iPad・Mac の標準「カレンダー」アプリに自動で予定が追加・更新されるようになります。
                                            </div>
                                        </div>

                                        <Button
                                            asChild
                                            className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl shadow-sm gap-2"
                                            disabled={!webcalFeedUrl}
                                        >
                                            <a href={webcalFeedUrl || '#'}>
                                                <CalendarPlus className="h-4 w-4 shrink-0" />
                                                <span>Appleカレンダーに自動同期を追加</span>
                                            </a>
                                        </Button>

                                        <p className="text-[11px] text-slate-500 leading-relaxed">
                                            ※「このカレンダーを照会しますか？」と表示されたら<strong>「照会（または追加）」</strong>をタップしてください。
                                        </p>
                                    </div>
                                </TabsContent>

                                {/* Googleカレンダー */}
                                <TabsContent value="google" className="mt-4 space-y-4">
                                    {/* 方法1: OAuth自動連携 */}
                                    <div className="p-4 rounded-xl border border-emerald-100 bg-emerald-50/40 space-y-2.5">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold text-emerald-900">
                                                方法A：Googleアカウントで即時連携（推奨）
                                            </span>
                                            {isGoogleLinked && (
                                                <Badge className="bg-emerald-600 text-white text-[10px]">
                                                    <CheckCircle2 className="h-3 w-3 mr-1" />
                                                    連携済み
                                                </Badge>
                                            )}
                                        </div>
                                        <p className="text-xs text-slate-600 leading-relaxed">
                                            Googleアカウントを連携すると、ポータルで予定を登録・変更した瞬間に即座にGoogleカレンダーへ反映されます。
                                        </p>
                                        <Button
                                            asChild
                                            variant={isGoogleLinked ? 'outline' : 'default'}
                                            className={`w-full h-10 rounded-xl font-bold gap-2 text-xs ${
                                                isGoogleLinked
                                                    ? 'bg-white border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                            }`}
                                        >
                                            <a href={`/api/google/auth?state=${encodeURIComponent('/coach/schedule')}`}>
                                                <CalendarPlus className="h-4 w-4 shrink-0" />
                                                <span>{isGoogleLinked ? 'Googleアカウントを再連携する' : 'Googleカレンダーと連携する'}</span>
                                            </a>
                                        </Button>

                                        {isGoogleLinked && (
                                            <div className="pt-2 border-t border-emerald-200/60 space-y-2.5">
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                                                        <Radio className={`h-3.5 w-3.5 ${watchActive ? 'text-emerald-600 animate-pulse' : 'text-slate-400'}`} />
                                                        双方向同期（カレンダー側の変更をポータルへ反映）
                                                    </span>
                                                    {watchActive && (
                                                        <Badge variant="outline" className="bg-white text-emerald-700 border-emerald-300 text-[10px]">
                                                            稼働中
                                                        </Badge>
                                                    )}
                                                </div>

                                                <div className="flex flex-wrap gap-2">
                                                    {!watchActive && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            onClick={handleEnableWatch}
                                                            disabled={enablingWatch}
                                                            className="flex-1 h-8 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                                                        >
                                                            {enablingWatch ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radio className="h-3.5 w-3.5" />}
                                                            <span>双方向同期を有効化</span>
                                                        </Button>
                                                    )}
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={handleSyncNow}
                                                        disabled={syncingNow}
                                                        className="flex-1 h-8 text-xs font-semibold bg-white gap-1.5"
                                                    >
                                                        <RefreshCw className={`h-3.5 w-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
                                                        <span>{syncingNow ? '同期中...' : '今すぐ同期'}</span>
                                                    </Button>
                                                </div>

                                                <div className="p-2.5 rounded-lg bg-white/80 border border-emerald-100 text-[11px] text-slate-600 space-y-1">
                                                    <div className="font-bold text-slate-800 flex items-center gap-1">
                                                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                                                        <span>双方向同期の安全ルール</span>
                                                    </div>
                                                    <ul className="list-disc list-inside space-y-0.5 leading-relaxed">
                                                        <li>Googleカレンダーでの<strong>日時・場所・メモの変更</strong>が自動でポータルに反映されます。</li>
                                                        <li><strong>レッスンの削除（キャンセル）</strong>は誤操作防止のため、Googleカレンダーから消してもポータルは消えません。必ずポータルからキャンセルしてください。</li>
                                                        <li>報告済み・決済済みの予定は保護され上書きされません。</li>
                                                    </ul>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* 方法2: 購読URLで追加 */}
                                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5">
                                        <span className="text-xs font-bold text-slate-800 block">
                                            方法B：購読URLで追加する（認証不要）
                                        </span>
                                        <ol className="text-xs text-slate-600 space-y-1.5 list-decimal list-inside leading-relaxed">
                                            <li>下のボタンで「購読URL」をコピーします。</li>
                                            <li>PCのGoogleカレンダーを開き、左側の「他のカレンダー」横の<strong>「＋」</strong> ＞ <strong>「URLで追加」</strong> をクリックします。</li>
                                            <li>コピーしたURLを貼り付けて「カレンダーを追加」を押すと、スマホのGoogleカレンダーアプリにも自動で表示されます。</li>
                                        </ol>
                                    </div>
                                </TabsContent>

                                {/* Outlook / その他 */}
                                <TabsContent value="other" className="mt-4 space-y-4">
                                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5">
                                        <span className="text-xs font-bold text-slate-800 block">
                                            Outlook / その他カレンダーアプリでの設定手順
                                        </span>
                                        <ol className="text-xs text-slate-600 space-y-1.5 list-decimal list-inside leading-relaxed">
                                            <li>下の「購読URLをコピー」を押します。</li>
                                            <li>Outlook（Web版またはアプリ）の「カレンダーを追加」＞「Webから定期受信」を開きます。</li>
                                            <li>コピーしたURLを貼り付けて保存すると、自動的にレッスン予定が同期されます。</li>
                                        </ol>
                                    </div>
                                </TabsContent>
                            </Tabs>

                            {/* 共通：購読URLコピー領域 */}
                            <div className="space-y-2 pt-2 border-t">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold text-slate-700">
                                        あなた専用のカレンダー購読URL（.ics）
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleRegenerate}
                                        disabled={regenerating}
                                        className="text-[11px] text-slate-500 hover:text-slate-800 flex items-center gap-1 transition-colors"
                                    >
                                        <RefreshCw className={`h-3 w-3 ${regenerating ? 'animate-spin' : ''}`} />
                                        <span>URLを再発行</span>
                                    </button>
                                </div>

                                <div className="flex items-center gap-2">
                                    <div className="flex-1 min-w-0 bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 text-[11px] font-mono text-slate-700 truncate">
                                        {httpsFeedUrl || '読み込み中...'}
                                    </div>
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={handleCopyUrl}
                                        disabled={!httpsFeedUrl}
                                        className="shrink-0 h-9 gap-1.5 font-semibold"
                                    >
                                        {copied ? (
                                            <>
                                                <Check className="h-3.5 w-3.5" />
                                                <span>コピー済</span>
                                            </>
                                        ) : (
                                            <>
                                                <Copy className="h-3.5 w-3.5" />
                                                <span>コピー</span>
                                            </>
                                        )}
                                    </Button>
                                </div>

                                <div className="flex items-start gap-1.5 text-[11px] text-amber-700 bg-amber-50/70 border border-amber-100 rounded-lg p-2.5">
                                    <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
                                    <span className="leading-relaxed">
                                        このURLはあなた専用のスケジュール情報を含むため、他の方には共有しないでください。また、GoogleカレンダーやAppleカレンダーの仕様上、購読URLの自動更新には数時間〜半日ほどタイムラグが生じる場合があります（各予定カードのカレンダーボタンから1件ずつ即時追加も可能です）。
                                    </span>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    )
}
