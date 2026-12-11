'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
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
import { Label } from '@/components/ui/label'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import { PlusCircle, Loader2, Check, Copy, Link2 } from 'lucide-react'
import { useFormStatus } from 'react-dom'
import { createCoach } from '@/app/actions/coach'
import { detectDomainTypo } from '@/lib/utils/emailValidation'

function SubmitButton() {
    const { pending } = useFormStatus()
    return (
        <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            追加する
        </Button>
    )
}

export function AddCoachDialog() {
    const [open, setOpen] = useState(false)
    const [state, setState] = useState<{ success?: boolean; error?: string; invitationUrl?: string }>({})
    const [email, setEmail] = useState('')
    const [overrideCoachRank, setOverrideCoachRank] = useState('auto')
    const [copied, setCopied] = useState(false)

    // ドメインタイポ検知
    const typoInfo = email ? detectDomainTypo(email) : { hasTypo: false }

    const handleSubmit = async (formData: FormData) => {
        const result = await createCoach({}, formData)
        setState(result)

        // Do not close automatically if success, showing the URL step
    }

    const handleCopy = async () => {
        if (!state.invitationUrl) return
        try {
            await navigator.clipboard.writeText(state.invitationUrl)
            setCopied(true)
            setTimeout(() => setCopied(false), 3000)
        } catch {
            toast.error('クリップボードへのコピーに失敗しました。URLを手動でコピーしてください。')
        }
    }

    const handleClose = () => {
        setOpen(false)
        setState({}) // Reset on close
        setEmail('')
        setOverrideCoachRank('auto')
        setCopied(false)
    }

    return (
        <Dialog open={open} onOpenChange={(val) => {
            if (!val) handleClose()
            else setOpen(true)
        }}>
            <DialogTrigger asChild>
                <Button>
                    <PlusCircle className="mr-2 h-4 w-4" />
                    コーチを追加
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[500px]">
                {!state.success ? (
                    <form action={handleSubmit}>
                        <DialogHeader>
                            <DialogTitle>新しいコーチを追加</DialogTitle>
                            <DialogDescription>
                                追加するコーチの情報を入力してください。
                                <br />
                                <span className="text-xs text-muted-foreground">※招待メールが送信されます。コーチはリンクからパスワードを設定して登録を完了します。</span>
                            </DialogDescription>
                        </DialogHeader>
                        <div className="grid gap-4 py-4">
                            <div className="grid grid-cols-1 sm:grid-cols-4 sm:items-center gap-1.5 sm:gap-4">
                                <Label htmlFor="fullName" className="text-left sm:text-right">
                                    氏名
                                </Label>
                                <Input
                                    id="fullName"
                                    name="fullName"
                                    placeholder="山田 太郎"
                                    className="sm:col-span-3"
                                    required
                                />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-4 sm:items-center gap-1.5 sm:gap-4">
                                <Label htmlFor="email" className="text-left sm:text-right">
                                    Email
                                </Label>
                                <div className="sm:col-span-3 space-y-1.5">
                                    <Input
                                        id="email"
                                        name="email"
                                        type="email"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        placeholder="coach@example.com"
                                        required
                                        autoCapitalize="none"
                                        className="font-mono"
                                    />
                                    {typoInfo.hasTypo && typoInfo.suggestedEmail && (
                                        <div className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-1">
                                            <span className="truncate">もしかして: <strong>{typoInfo.suggestedEmail}</strong></span>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() => setEmail(typoInfo.suggestedEmail || '')}
                                                className="h-6 text-[11px] px-2 bg-white border-amber-300 text-amber-800 shrink-0"
                                            >
                                                反映
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-4 sm:items-center gap-1.5 sm:gap-4">
                                <Label htmlFor="overrideCoachRank" className="text-left sm:text-right text-xs">
                                    報酬ランク
                                </Label>
                                <div className="sm:col-span-3 space-y-1">
                                    <input type="hidden" name="overrideCoachRank" value={overrideCoachRank} />
                                    <Select value={overrideCoachRank} onValueChange={setOverrideCoachRank}>
                                        <SelectTrigger id="overrideCoachRank">
                                            <SelectValue placeholder="自動判定" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="auto">自動判定 (実績ベース)</SelectItem>
                                            <SelectItem value="0.5">Regular (50%固定)</SelectItem>
                                            <SelectItem value="0.55">B (55%固定)</SelectItem>
                                            <SelectItem value="0.6">A (60%固定)</SelectItem>
                                            <SelectItem value="0.65">S (65%固定)</SelectItem>
                                            <SelectItem value="0.7">Special (70%固定)</SelectItem>
                                            <SelectItem value="0.7000001">特例 (70% + 体験¥5,000 / 90分¥7,000)</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <p className="text-[11px] text-muted-foreground">
                                        ※採用条件（例：50%固定）をここで直接設定できます
                                    </p>
                                </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-4 sm:items-center gap-1.5 sm:gap-4">
                                <Label htmlFor="lineAdminInviteUrl" className="text-left sm:text-right text-xs">
                                    公式LINE招待URL
                                </Label>
                                <Input
                                    id="lineAdminInviteUrl"
                                    name="lineAdminInviteUrl"
                                    type="url"
                                    placeholder="https://manager.line.biz/invitation/... (任意)"
                                    className="sm:col-span-3 text-xs"
                                />
                            </div>
                            <div className="text-left sm:text-right">
                                <span className="text-[11px] text-muted-foreground">
                                    ※設定するとコーチの初期設定画面で管理者追加ボタンが直接案内されます
                                </span>
                            </div>
                        </div>
                        {state.error && (
                            <p className="text-sm text-red-500 mb-4 text-center">{state.error}</p>
                        )}
                        <DialogFooter>
                            <SubmitButton />
                        </DialogFooter>
                    </form>
                ) : (
                    <div className="space-y-6">
                        <DialogHeader>
                            <div className="mx-auto bg-green-100 p-3 rounded-full mb-4">
                                <Check className="h-6 w-6 text-green-600" />
                            </div>
                            <DialogTitle className="text-center">コーチを追加しました</DialogTitle>
                            <DialogDescription className="text-center">
                                招待メールが送信されました。<br />以下のリンクを直接共有することも可能です。
                            </DialogDescription>
                        </DialogHeader>

                        <div className="bg-slate-50 p-4 rounded-lg border flex items-center gap-3">
                            <div className="bg-white p-2 rounded border">
                                <Link2 className="h-4 w-4 text-slate-400" />
                            </div>
                            <code className="flex-1 text-xs text-slate-600 break-all font-mono">
                                {state.invitationUrl}
                            </code>
                            <Button
                                size="icon"
                                variant="outline"
                                className="shrink-0"
                                onClick={handleCopy}
                            >
                                {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
                            </Button>
                        </div>

                        <DialogFooter className="sm:justify-center">
                            <Button onClick={handleClose} className="w-full sm:w-auto">
                                閉じる
                            </Button>
                        </DialogFooter>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    )
}
