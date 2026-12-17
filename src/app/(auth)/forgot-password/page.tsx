'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { resetPassword } from '@/app/actions/auth'
import { useState } from 'react'
import { ArrowLeft, CheckCircle2, Sparkles } from 'lucide-react'
import Link from 'next/link'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { detectDomainTypo, sanitizeEmail } from '@/lib/utils/emailValidation'

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState('')
    const [error, setError] = useState<string | null>(null)
    const [success, setSuccess] = useState(false)
    const [loading, setLoading] = useState(false)

    // ドメインタイポ検知
    const typoInfo = email ? detectDomainTypo(email) : { hasTypo: false }

    const handleSubmit = async (formData: FormData) => {
        setLoading(true)
        setError(null)

        const sanitized = sanitizeEmail(email)
        formData.set('email', sanitized)

        const result = await resetPassword(formData)

        setLoading(false)

        if (result?.error) {
            setError(result.error)
        } else {
            setSuccess(true)
        }
    }

    if (success) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-gray-50 px-4">
                <Card className="w-full max-w-md">
                    <CardHeader className="text-center space-y-2">
                        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-green-100">
                            <CheckCircle2 className="h-6 w-6 text-green-600" />
                        </div>
                        <CardTitle className="text-xl sm:text-2xl font-bold">メールを送信しました</CardTitle>
                        <CardDescription className="text-xs sm:text-sm leading-relaxed">
                            入力されたメールアドレスにパスワード再設定用のリンクを送信しました。
                            <br />
                            メール内のリンクから新しいパスワードを設定してください。
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="pt-0">
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 leading-relaxed">
                            ※ メールが届かない場合は迷惑メールフォルダをご確認いただくか、事務局（Google Chat）までご連絡ください。
                        </div>
                    </CardContent>
                    <CardFooter className="justify-center">
                        <Button asChild variant="outline" className="w-full sm:w-auto whitespace-nowrap">
                            <Link href="/login">
                                <ArrowLeft className="mr-2 h-4 w-4 shrink-0" />
                                ログイン画面に戻る
                            </Link>
                        </Button>
                    </CardFooter>
                </Card>
            </div>
        )
    }

    return (
        <div className="flex items-center justify-center min-h-screen bg-gray-50 px-4">
            <Card className="w-full max-w-md">
                <CardHeader className="space-y-1.5">
                    <CardTitle className="text-xl sm:text-2xl font-bold text-center">パスワードの再設定</CardTitle>
                    <CardDescription className="text-center text-xs sm:text-sm leading-relaxed">
                        コーチ初期登録時にご自身で設定されたメールアドレスを入力してください。
                        <br className="hidden sm:inline" />
                        パスワード再設定用のリンクをお送りします。
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <form action={handleSubmit} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="email">メールアドレス</Label>
                            <Input
                                id="email"
                                name="email"
                                type="email"
                                value={email}
                                onChange={(e) => {
                                    setEmail(e.target.value)
                                    setError(null)
                                }}
                                placeholder="coach@example.com"
                                autoCapitalize="none"
                                autoComplete="email"
                                className="font-mono"
                                required
                            />
                            {typoInfo.hasTypo && typoInfo.suggestedEmail && (
                                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <Sparkles className="h-4 w-4 text-amber-600 shrink-0" />
                                        <span className="break-all">
                                            もしかして: <strong>{typoInfo.suggestedEmail}</strong>
                                        </span>
                                    </div>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => setEmail(typoInfo.suggestedEmail || '')}
                                        className="h-7 text-xs px-2.5 bg-white border-amber-300 text-amber-800 hover:bg-amber-100 shrink-0 whitespace-nowrap"
                                    >
                                        反映する
                                    </Button>
                                </div>
                            )}
                        </div>

                        {error && (
                            <Alert variant="destructive">
                                <AlertDescription>{error}</AlertDescription>
                            </Alert>
                        )}

                        <Button type="submit" className="w-full whitespace-nowrap" disabled={loading}>
                            {loading ? '送信中...' : '再設定メールを送信'}
                        </Button>
                    </form>
                </CardContent>
                <CardFooter className="justify-center">
                    <Link href="/login" className="flex items-center text-sm text-gray-500 hover:text-gray-900 transition-colors">
                        <ArrowLeft className="mr-2 h-4 w-4 shrink-0" />
                        ログイン画面に戻る
                    </Link>
                </CardFooter>
            </Card>
        </div>
    )
}
