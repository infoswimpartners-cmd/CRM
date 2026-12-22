import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { AlertCircle, Clock, LogIn } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { loadQuickStudentChartContext } from '@/lib/quick-coach-view'
import { QuickStudentChartView } from '@/components/forms/QuickStudentChartView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
    title: '生徒カルテ・レッスン履歴 | Swim Partners',
    robots: {
        index: false,
        follow: false,
    },
}

export default async function QuickStudentChartPage({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
    const params = await searchParams
    const token = typeof params.t === 'string' ? params.t.trim() : ''
    const initialTab = params.tab === 'history' ? 'history' : 'chart'

    const context = token
        ? await loadQuickStudentChartContext(token)
        : ({ status: 'invalid' } as const)

    return (
        <div className="min-h-screen bg-slate-50 py-6 md:py-10 px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mx-auto space-y-5 sm:space-y-6">
                <div className="flex flex-col items-center text-center space-y-2">
                    <div className="relative h-12 w-56">
                        <Image
                            src="/logo_wide.png"
                            alt="Swim Partners"
                            fill
                            className="object-contain"
                            priority
                        />
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                        <p className="text-sm font-medium text-slate-700">担当生徒カルテ・レッスン履歴</p>
                        <Badge
                            variant="secondary"
                            className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px]"
                        >
                            ログイン不要・閲覧専用
                        </Badge>
                    </div>
                </div>

                {context.status === 'ok' && (
                    <QuickStudentChartView data={context.data} initialTab={initialTab} />
                )}

                {context.status === 'expired' && (
                    <Card className="overflow-hidden">
                        <CardHeader className="text-center space-y-3">
                            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100">
                                <Clock className="h-7 w-7 text-amber-600 shrink-0" />
                            </div>
                            <CardTitle className="text-lg sm:text-xl">
                                閲覧リンクの有効期限が切れています
                            </CardTitle>
                            <CardDescription className="text-xs sm:text-sm leading-relaxed">
                                個人情報保護のため、ログイン不要リンクはレッスン翌日（最大72時間）で自動失効します。
                                <br className="hidden sm:inline" />
                                引き続き確認が必要な場合は、コーチポータルへログインしてご確認ください。
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <Button asChild className="w-full h-11 text-xs sm:text-sm">
                                <Link href="/login?redirectTo=%2Fcoach">
                                    <LogIn className="mr-2 h-4 w-4 shrink-0" />
                                    コーチポータルにログインする
                                </Link>
                            </Button>
                        </CardContent>
                    </Card>
                )}

                {context.status === 'invalid' && (
                    <Card className="overflow-hidden">
                        <CardHeader className="text-center space-y-3">
                            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100">
                                <AlertCircle className="h-7 w-7 text-red-600 shrink-0" />
                            </div>
                            <CardTitle className="text-lg sm:text-xl">このリンクは表示できません</CardTitle>
                            <CardDescription className="text-xs sm:text-sm leading-relaxed">
                                リンクが無効または閲覧対象外（キャンセル済み・担当変更等）のため表示できません。
                                <br className="hidden sm:inline" />
                                恐れ入りますが、コーチポータルへログインしてご確認ください。
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <Button asChild className="w-full h-11 text-xs sm:text-sm">
                                <Link href="/login?redirectTo=%2Fcoach">
                                    <LogIn className="mr-2 h-4 w-4 shrink-0" />
                                    コーチポータルにログインする
                                </Link>
                            </Button>
                        </CardContent>
                    </Card>
                )}

                <div className="text-center text-xs sm:text-sm pt-1">
                    <Link href="/login?redirectTo=%2Fcoach" className="text-blue-600 hover:text-blue-500">
                        コーチポータルログインはこちら
                    </Link>
                </div>
            </div>
        </div>
    )
}
