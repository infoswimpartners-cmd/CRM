import Image from 'next/image'
import Link from 'next/link'
import { AlertCircle } from 'lucide-react'
import { verifyPasswordResetTokenWithSupabase } from '@/lib/auth/password-reset-token'
import { ResetPasswordForm } from '@/components/auth/ResetPasswordForm'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export const dynamic = 'force-dynamic'

export default async function ResetPasswordPage(props: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
    const searchParams = await props.searchParams
    const token = typeof searchParams.token === 'string' ? searchParams.token : ''

    const verification = await verifyPasswordResetTokenWithSupabase(token)

    return (
        <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 relative overflow-hidden font-sans">
            {/* 背景装飾 */}
            <div
                className="absolute top-[-20%] right-[-10%] w-[800px] h-[800px] bg-primary/10 rounded-full blur-[120px] animate-pulse"
                style={{ animationDuration: '8s' }}
            />
            <div
                className="absolute bottom-[-20%] left-[10%] w-[600px] h-[600px] bg-blue-400/10 rounded-full blur-[100px] animate-pulse"
                style={{ animationDuration: '12s' }}
            />

            <Card className="w-full max-w-md relative z-10 border-white/60 shadow-xl bg-white/90 backdrop-blur-xl">
                <CardHeader className="text-center pb-3 space-y-3">
                    <div className="flex justify-center">
                        <div className="relative w-48 h-12">
                            <Image
                                src="/logo.png"
                                alt="Swim Partners"
                                fill
                                className="object-contain"
                                priority
                            />
                        </div>
                    </div>
                    {verification.valid && (
                        <div className="space-y-1">
                            <CardTitle className="text-xl font-bold text-slate-800">
                                パスワードの再設定
                            </CardTitle>
                            <CardDescription className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                                コーチポータル・レッスン報告フォーム共通の
                                <br className="hidden sm:inline" />
                                新しいパスワードを設定してください。
                            </CardDescription>
                        </div>
                    )}
                </CardHeader>

                <CardContent>
                    {!verification.valid ? (
                        <div className="text-center py-4 space-y-5">
                            <div className="flex justify-center">
                                <div className="rounded-full bg-red-50 p-3">
                                    <AlertCircle className="h-10 w-10 text-red-500" />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <h1 className="text-lg font-bold text-slate-800">
                                    再設定リンクが無効です
                                </h1>
                                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                                    {verification.error ||
                                        'この再設定リンクは無効か、有効期限が切れています。'}
                                </p>
                            </div>
                            <div className="grid grid-cols-1 gap-2.5 pt-1">
                                <Button asChild className="w-full h-11 text-xs sm:text-sm font-bold whitespace-nowrap">
                                    <Link href="/forgot-password">
                                        パスワード再設定メールを再送する
                                    </Link>
                                </Button>
                                <Button asChild variant="outline" className="w-full h-11 text-xs sm:text-sm whitespace-nowrap">
                                    <Link href="/login">ログイン画面へ戻る</Link>
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <ResetPasswordForm
                            token={token}
                            email={verification.email!}
                            name={verification.fullName || ''}
                        />
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
