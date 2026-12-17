'use client'

import { useActionState, useState, useEffect, Suspense } from 'react'
import { login } from './actions'
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AlertCircle, Loader2, Eye, EyeOff, Info, KeyRound } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import Image from 'next/image'
import { Checkbox } from '@/components/ui/checkbox'

const initialState = {
    error: '',
}

function LoginForm() {
    const [state, formAction, isPending] = useActionState(login, initialState)
    const [showPassword, setShowPassword] = useState(false)
    const router = useRouter()
    const searchParams = useSearchParams()
    const redirectTo = searchParams.get('redirectTo') || ''

    useEffect(() => {
        router.prefetch('/admin')
        router.prefetch('/coach')
    }, [router])

    return (
        <div className="relative min-h-screen flex items-center justify-center p-4 overflow-hidden bg-slate-50 font-sans">
            {/* Background Orbs */}
            <div className="absolute top-[-20%] right-[-10%] w-[800px] h-[800px] bg-primary/10 rounded-full blur-[120px] animate-pulse" style={{ animationDuration: '8s' }} />
            <div className="absolute bottom-[-20%] left-[10%] w-[600px] h-[600px] bg-blue-400/10 rounded-full blur-[100px] animate-pulse" style={{ animationDuration: '12s' }} />

            {/* Login Card */}
            <div className="glass-card w-full max-w-md p-8 relative z-10 animate-fade-in-up border-white/60 shadow-xl">

                <div className="text-center mb-6 space-y-2">
                    <div className="flex items-center justify-center mb-4">
                        <div className="relative w-64 h-16">
                            <Image
                                src="/logo.png"
                                alt="Swim Partners"
                                fill
                                className="object-contain"
                                priority
                            />
                        </div>
                    </div>
                </div>

                {redirectTo.startsWith('/coach/report') && (
                    <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 text-left space-y-1">
                        <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-blue-900">
                            <Info className="h-4 w-4 text-blue-600 shrink-0" />
                            <span>レッスン報告フォームへのログイン</span>
                        </div>
                        <p className="text-xs text-blue-800 leading-relaxed">
                            コーチ初期登録時にご自身で設定されたメールアドレスとパスワードでログインしてください。ログイン後、自動でレッスン報告画面へ移動します。
                        </p>
                    </div>
                )}

                <form action={formAction} className="space-y-5">
                    <input type="hidden" name="redirectTo" value={redirectTo} />
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="email" className="text-slate-600 text-xs uppercase tracking-wider font-semibold ml-1">メールアドレス</Label>
                            <Input
                                id="email"
                                name="email"
                                type="email"
                                placeholder="coach@example.com"
                                autoCapitalize="none"
                                autoComplete="email"
                                required
                                className="bg-white/50 border-white/40 text-slate-800 placeholder:text-slate-400 focus:border-primary/50 focus:ring-primary/20 h-12 rounded-xl transition-all"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="password" className="text-slate-600 text-xs uppercase tracking-wider font-semibold ml-1">パスワード</Label>
                            <div className="relative">
                                <Input
                                    id="password"
                                    name="password"
                                    type={showPassword ? "text" : "password"}
                                    autoComplete="current-password"
                                    required
                                    className="bg-white/50 border-white/40 text-slate-800 placeholder:text-slate-400 focus:border-primary/50 focus:ring-primary/20 h-12 rounded-xl pr-10 transition-all"
                                />
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="absolute right-1 top-1 h-10 w-10 text-slate-400 hover:text-primary hover:bg-transparent"
                                    onClick={() => setShowPassword(!showPassword)}
                                >
                                    {showPassword ? (
                                        <EyeOff className="h-4 w-4" />
                                    ) : (
                                        <Eye className="h-4 w-4" />
                                    )}
                                    <span className="sr-only">{showPassword ? 'パスワードを隠す' : 'パスワードを表示'}</span>
                                </Button>
                            </div>
                        </div>
                        <p className="text-[11px] text-slate-500 leading-relaxed px-1">
                            ※初期登録時にご自身で設定したメールアドレス・パスワードを入力してください。
                        </p>
                    </div>

                    <div className="flex items-center space-x-2">
                        <Checkbox
                            id="remember"
                            name="remember"
                            value="true"
                            defaultChecked
                            className="border-slate-300 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                        />
                        <Label
                            htmlFor="remember"
                            className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 text-slate-500 cursor-pointer"
                        >
                            ログイン状態を維持する
                        </Label>
                    </div>

                    {state?.error && (
                        <Alert variant="destructive" className="bg-red-50 border-red-200 text-red-600">
                            <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />
                            <AlertTitle>ログインできませんでした</AlertTitle>
                            <AlertDescription className="text-xs sm:text-sm leading-relaxed">{state.error}</AlertDescription>
                        </Alert>
                    )}

                    <Button
                        type="submit"
                        className="w-full h-12 bg-gradient-to-r from-primary to-blue-500 hover:from-primary/90 hover:to-blue-600 text-white font-bold tracking-wide rounded-xl shadow-lg shadow-primary/20 hover:shadow-primary/40 transition-all duration-300"
                        disabled={isPending}
                    >
                        {isPending ? (
                            <>
                                <Loader2 className="mr-2 h-4 w-4 animate-spin shrink-0" />
                                認証中...
                            </>
                        ) : (
                            'ログイン'
                        )}
                    </Button>
                </form>

                <div className="mt-6 pt-5 border-t border-slate-200/70 text-center">
                    <Link
                        href="/forgot-password"
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-white hover:text-primary hover:border-primary/30 transition-all"
                    >
                        <KeyRound className="h-4 w-4 shrink-0 text-slate-500" />
                        <span>パスワードをお忘れ・分からない方はこちら（再設定）</span>
                    </Link>
                </div>
            </div >
        </div >
    )
}

export default function LoginPage() {
    return (
        <Suspense fallback={
            <div className="relative min-h-screen flex items-center justify-center p-4 bg-slate-50 font-sans">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        }>
            <LoginForm />
        </Suspense>
    )
}

