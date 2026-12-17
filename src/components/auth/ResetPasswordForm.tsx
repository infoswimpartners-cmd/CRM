'use client'

import { useActionState, useEffect, useState } from 'react'
import { completePasswordResetWithToken } from '@/app/actions/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, Lock } from 'lucide-react'
import Link from 'next/link'

interface ResetPasswordFormProps {
    token: string
    email: string
    name: string
}

const initialState: {
    success?: boolean
    error?: string
    autoLoginFailed?: boolean
    redirectPath?: string
    email?: string
} = {}

export function ResetPasswordForm({ token, email, name }: ResetPasswordFormProps) {
    const [state, formAction, isPending] = useActionState(completePasswordResetWithToken, initialState)
    const [password, setPassword] = useState('')
    const [confirmPassword, setConfirmPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [showConfirmPassword, setShowConfirmPassword] = useState(false)
    const [clientError, setClientError] = useState<string | null>(null)

    useEffect(() => {
        if (state.success && !state.autoLoginFailed && state.redirectPath) {
            const timer = setTimeout(() => {
                window.location.href = state.redirectPath!
            }, 1800)
            return () => clearTimeout(timer)
        }
    }, [state.success, state.autoLoginFailed, state.redirectPath])

    const handleSubmit = (formData: FormData) => {
        setClientError(null)
        const pw = (formData.get('password') as string) || ''
        const confirmPw = (formData.get('confirmPassword') as string) || ''

        if (pw.length < 8) {
            setClientError('パスワードは8文字以上で設定してください。')
            return
        }
        if (pw !== confirmPw) {
            setClientError('入力されたパスワードが一致しません。')
            return
        }

        formAction(formData)
    }

    if (state.success) {
        return (
            <div className="text-center py-4 space-y-5">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100">
                    <CheckCircle2 className="h-8 w-8 text-emerald-600" />
                </div>
                <div className="space-y-1.5">
                    <h2 className="text-xl font-bold text-slate-800">パスワードを変更しました</h2>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        新しいパスワードの設定が完了しました。
                        <br />
                        今後はメールアドレスと新しいパスワードでログインできます。
                    </p>
                </div>

                {!state.autoLoginFailed && state.redirectPath ? (
                    <div className="space-y-3 pt-1">
                        <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
                            <Loader2 className="h-4 w-4 animate-spin text-emerald-600 shrink-0" />
                            <span>自動でポータルへ移動しています...</span>
                        </div>
                        <Button asChild className="w-full h-11 text-sm whitespace-nowrap">
                            <Link href={state.redirectPath}>今すぐポータルへ進む</Link>
                        </Button>
                    </div>
                ) : (
                    <Button asChild className="w-full h-11 text-sm whitespace-nowrap">
                        <Link href="/login">ログイン画面へ進む</Link>
                    </Button>
                )}
            </div>
        )
    }

    const displayError = clientError || state.error

    return (
        <form action={handleSubmit} className="space-y-5">
            <input type="hidden" name="token" value={token} />

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-left space-y-1">
                {name && (
                    <p className="text-sm font-bold text-slate-800">{name} 様</p>
                )}
                <p className="text-xs text-slate-500">対象メールアドレス（ログインID）</p>
                <p className="text-xs sm:text-sm font-mono font-semibold text-slate-800 break-all">
                    {email}
                </p>
            </div>

            <div className="space-y-4">
                <div className="space-y-2">
                    <Label htmlFor="password" className="text-xs font-semibold text-slate-700">
                        新しいパスワード
                    </Label>
                    <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <Input
                            id="password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => {
                                setPassword(e.target.value)
                                setClientError(null)
                            }}
                            placeholder="8文字以上で入力"
                            required
                            minLength={8}
                            autoComplete="new-password"
                            className="pl-9 pr-10 h-11"
                        />
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="absolute right-1 top-1 h-9 w-9 p-0 text-slate-400 hover:text-slate-600 hover:bg-transparent"
                            onClick={() => setShowPassword(!showPassword)}
                        >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            <span className="sr-only">
                                {showPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                            </span>
                        </Button>
                    </div>
                    <p className="text-[11px] text-slate-500">8文字以上で設定してください</p>
                </div>

                <div className="space-y-2">
                    <Label htmlFor="confirmPassword" className="text-xs font-semibold text-slate-700">
                        新しいパスワード（確認用再入力）
                    </Label>
                    <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <Input
                            id="confirmPassword"
                            name="confirmPassword"
                            type={showConfirmPassword ? 'text' : 'password'}
                            value={confirmPassword}
                            onChange={(e) => {
                                setConfirmPassword(e.target.value)
                                setClientError(null)
                            }}
                            placeholder="もう一度入力してください"
                            required
                            minLength={8}
                            autoComplete="new-password"
                            className="pl-9 pr-10 h-11"
                        />
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="absolute right-1 top-1 h-9 w-9 p-0 text-slate-400 hover:text-slate-600 hover:bg-transparent"
                            onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        >
                            {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            <span className="sr-only">
                                {showConfirmPassword ? 'パスワードを隠す' : 'パスワードを表示'}
                            </span>
                        </Button>
                    </div>
                </div>
            </div>

            {displayError && (
                <Alert variant="destructive" className="bg-red-50 border-red-200 text-red-700">
                    <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                    <AlertDescription className="text-xs sm:text-sm leading-relaxed">
                        {displayError}
                    </AlertDescription>
                </Alert>
            )}

            <Button
                type="submit"
                className="w-full h-11 text-sm font-bold whitespace-nowrap"
                disabled={isPending}
            >
                {isPending ? (
                    <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin shrink-0" />
                        更新中...
                    </>
                ) : (
                    '新しいパスワードを保存する'
                )}
            </Button>
        </form>
    )
}
