'use client'

import React, { useState } from 'react'
import { toast } from 'sonner'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import {
    BookOpen,
    Copy,
    Check,
    MessageCircle,
    Mail,
    Sparkles,
    AlertCircle,
    ExternalLink,
    CheckCircle2,
    Smartphone,
    FileText,
} from 'lucide-react'
import {
    buildCoachLineOnlyInviteMessage,
    buildCoachOnboardingFullMessage,
    LINE_ADMIN_INVITE_URL_PLACEHOLDER,
} from '@/lib/coach-line-guide'

interface CoachOnboardingGuideDialogProps {
    defaultCoachName?: string
}

export function CoachOnboardingGuideDialog({ defaultCoachName = '' }: CoachOnboardingGuideDialogProps) {
    const [open, setOpen] = useState(false)
    const [copied, setCopied] = useState(false)
    const [templateMode, setTemplateMode] = useState<'full' | 'line_only'>('full')

    // テンプレートカスタマイズ用ステート
    const [coachName, setCoachName] = useState(defaultCoachName)
    const [lineInviteUrl, setLineInviteUrl] = useState('')

    const generateTemplate = () => {
        if (templateMode === 'line_only') {
            return buildCoachLineOnlyInviteMessage({ coachName, lineInviteUrl })
        }
        return buildCoachOnboardingFullMessage({ coachName, lineInviteUrl })
    }

    const handleCopy = async () => {
        const text = generateTemplate()
        try {
            await navigator.clipboard.writeText(text)
            setCopied(true)
            setTimeout(() => setCopied(false), 2500)
        } catch {
            toast.error('クリップボードへのコピーに失敗しました。手動で選択してコピーしてください。')
        }
    }

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button variant="outline" className="gap-1.5 border-emerald-200 text-emerald-800 bg-emerald-50/60 hover:bg-emerald-100 font-semibold shadow-sm">
                    <BookOpen className="h-4 w-4 text-emerald-600" />
                    採用・契約案内手順
                </Button>
            </DialogTrigger>
            <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden">
                <DialogHeader className="p-4 sm:p-6 pb-3 sm:pb-4 border-b bg-gray-50/80">
                    <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="bg-emerald-100 text-emerald-800 border-emerald-300 font-semibold text-[10px] sm:text-xs">
                            運用マニュアル
                        </Badge>
                        <DialogTitle className="text-base sm:text-xl font-bold text-gray-900 leading-snug">
                            <span className="inline-block">面談後コーチ案内手順</span> ＆{' '}
                            <span className="inline-block">送信文作成</span>
                        </DialogTitle>
                    </div>
                    <DialogDescription className="text-gray-600 text-xs sm:text-sm mt-1 leading-relaxed">
                        <span className="inline-block">採用となったコーチへ契約締結・初期設定を</span>
                        <span className="inline-block">案内する手順と送信文テンプレートです。</span>
                    </DialogDescription>
                </DialogHeader>

                <Tabs defaultValue="steps" className="flex-1 flex flex-col overflow-hidden">
                    <div className="px-4 sm:px-6 pt-3 border-b bg-white">
                        <TabsList className="grid grid-cols-2 w-full max-w-md h-9 sm:h-10">
                            <TabsTrigger value="steps" className="font-semibold text-xs sm:text-sm whitespace-nowrap">
                                ① オンボーディング運用手順
                            </TabsTrigger>
                            <TabsTrigger value="template" className="font-semibold text-xs sm:text-sm whitespace-nowrap">
                                ② 案内文作成・コピー
                            </TabsTrigger>
                        </TabsList>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-6">
                        {/* タブ1: 運用手順 */}
                        <TabsContent value="steps" className="mt-0 space-y-6">
                            <div className="grid gap-4">
                                <div className="flex items-start gap-3 p-4 rounded-xl border border-indigo-100 bg-indigo-50/50">
                                    <div className="flex items-center justify-center w-7 h-7 rounded-full bg-indigo-600 text-white font-bold text-xs shrink-0 mt-0.5">
                                        1
                                    </div>
                                    <div className="space-y-1">
                                        <h4 className="font-bold text-gray-900 text-sm">コーチ一覧からアカウント招待・初期報酬ランク設定</h4>
                                        <p className="text-xs text-gray-600 leading-relaxed">
                                            コーチ管理（<code>/admin/coaches</code>）の「コーチを追加」から、メールアドレス・氏名・報酬ランク（例：50%固定など）を設定して招待メールを送信します（必要に応じて「② 案内文作成・コピー」タブで初回案内文も送付できます）。
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-start gap-3 p-4 rounded-xl border border-blue-100 bg-blue-50/50">
                                    <div className="flex items-center justify-center w-7 h-7 rounded-full bg-blue-600 text-white font-bold text-xs shrink-0 mt-0.5">
                                        2
                                    </div>
                                    <div className="space-y-1">
                                        <h4 className="font-bold text-gray-900 text-sm">コーチのSTEP 1〜4完了時にGoogle Chat自動作成＆本部通知</h4>
                                        <p className="text-xs text-gray-600 leading-relaxed">
                                            コーチが初期設定画面で STEP 1〜4（プロフィール＆Gmail・契約3通・振込口座・稼働枠）を完了すると、専用Google Chatスペースの作成・招待と本部への完了通知が自動実行されます（※登録時と別のGmailが指定された場合は【全体】スペースのみ管理画面の「承認して実行」が必要です）。
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-start gap-3 p-4 rounded-xl border border-emerald-100 bg-emerald-50/50">
                                    <div className="flex items-center justify-center w-7 h-7 rounded-full bg-emerald-600 text-white font-bold text-xs shrink-0 mt-0.5">
                                        3
                                    </div>
                                    <div className="space-y-1">
                                        <h4 className="font-bold text-gray-900 text-sm">公式LINE作成 → 「LINE 3項目クイック登録」で自動設定＆通知</h4>
                                        <p className="text-xs text-gray-600 leading-relaxed">
                                            STEP 4通知が届いたら LINE Official Account Manager で専用アカウントを作成し、本ページの「URL登録・自動設定」モーダルへ 3項目（アクセストークン・友だちURL・管理者招待URL）を登録します。Webhook検証とコーチへのLINE案内（Chat＋メール）まで自動で完了します。
                                        </p>
                                        <div className="flex items-center gap-1.5 pt-1 text-xs text-amber-700 font-medium">
                                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                            <span>管理者招待URLは発行後<strong>24時間</strong>で期限切れとなるため、STEP 4完了通知後に発行するとスムーズです。</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-start gap-3 p-4 rounded-xl border border-purple-100 bg-purple-50/50">
                                    <div className="flex items-center justify-center w-7 h-7 rounded-full bg-purple-600 text-white font-bold text-xs shrink-0 mt-0.5">
                                        4
                                    </div>
                                    <div className="space-y-1">
                                        <h4 className="font-bold text-gray-900 text-sm">完了確認（契約同意ログとステータス）</h4>
                                        <p className="text-xs text-gray-600 leading-relaxed">
                                            コーチが全6ステップを完了すると、コーチ詳細画面（<code>/admin/coaches/[id]</code>）に<strong>締結日時・IPアドレス・署名者名・住所</strong>の法的な証跡ログが自動記録され、一覧のバッジが「稼働可能」に更新されます。
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="p-4 rounded-lg bg-gray-50 border text-xs text-gray-600 space-y-2">
                                <h5 className="font-semibold text-gray-800 flex items-center gap-1.5">
                                    <Sparkles className="h-4 w-4 text-amber-500" />
                                    オンボーディング体験デモについて
                                </h5>
                                <p>
                                    コーチが体験する画面フロー（プロフィール・Gmail → 契約同意 → 口座・税務 → 稼働枠登録 → Google Chat → 公式LINE）は、画面右上の「オンボーディング体験デモ」ボタンからいつでも管理者のまま安全に試すことができます。
                                </p>
                            </div>
                        </TabsContent>

                        {/* タブ2: ご案内文作成・コピー */}
                        <TabsContent value="template" className="mt-0 space-y-4">
                            {/* テンプレート種別切替 */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <Button
                                    type="button"
                                    variant={templateMode === 'full' ? 'default' : 'outline'}
                                    onClick={() => {
                                        setTemplateMode('full')
                                        setCopied(false)
                                    }}
                                    className={`h-10 text-xs font-semibold justify-start gap-2 ${
                                        templateMode === 'full'
                                            ? 'bg-slate-900 hover:bg-slate-800 text-white'
                                            : 'bg-white text-slate-700'
                                    }`}
                                >
                                    <FileText className="h-4 w-4 shrink-0" />
                                    <span className="truncate">初回フル案内（全6ステップ）</span>
                                </Button>
                                <Button
                                    type="button"
                                    variant={templateMode === 'line_only' ? 'default' : 'outline'}
                                    onClick={() => {
                                        setTemplateMode('line_only')
                                        setCopied(false)
                                    }}
                                    className={`h-10 text-xs font-semibold justify-start gap-2 ${
                                        templateMode === 'line_only'
                                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                            : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50'
                                    }`}
                                >
                                    <Smartphone className="h-4 w-4 shrink-0" />
                                    <span className="truncate">公式LINE招待のみ（手順・FAQ付き）</span>
                                </Button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl border bg-gray-50">
                                <div className="space-y-1.5">
                                    <Label htmlFor="coach-name" className="text-xs font-semibold text-gray-700">
                                        コーチのお名前（姓またはフルネーム）
                                    </Label>
                                    <Input
                                        id="coach-name"
                                        placeholder="例: 佐藤"
                                        value={coachName}
                                        onChange={(e) => setCoachName(e.target.value)}
                                        className="h-9 text-sm bg-white"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="line-url" className="text-xs font-semibold text-gray-700">
                                        公式LINE 管理者招待URL
                                    </Label>
                                    <Input
                                        id="line-url"
                                        placeholder={LINE_ADMIN_INVITE_URL_PLACEHOLDER}
                                        value={lineInviteUrl}
                                        onChange={(e) => setLineInviteUrl(e.target.value)}
                                        className="h-9 text-sm bg-white font-mono"
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                                        <MessageCircle className="h-4 w-4 text-emerald-600" />
                                        メッセージ本文プレビュー
                                    </span>
                                    <Button
                                        onClick={handleCopy}
                                        size="sm"
                                        className={`gap-1.5 text-xs font-semibold transition-all ${
                                            copied
                                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                                : 'bg-gray-900 hover:bg-gray-800 text-white'
                                        }`}
                                    >
                                        {copied ? (
                                            <>
                                                <Check className="h-3.5 w-3.5" />
                                                コピーしました！
                                            </>
                                        ) : (
                                            <>
                                                <Copy className="h-3.5 w-3.5" />
                                                全文をコピー
                                            </>
                                        )}
                                    </Button>
                                </div>

                                <textarea
                                    readOnly
                                    rows={13}
                                    value={generateTemplate()}
                                    className="w-full text-xs font-mono p-3 rounded-lg border bg-gray-50/50 text-gray-800 focus:outline-none resize-none leading-relaxed"
                                />
                            </div>
                        </TabsContent>
                    </div>
                </Tabs>
            </DialogContent>
        </Dialog>
    )
}
