import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { AlertCircle, CheckCircle2, Clock, LogIn } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { loadQuickReportContext } from '@/lib/quick-report'
import { QuickLessonReportForm } from '@/components/forms/QuickLessonReportForm'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
    title: 'レッスン報告フォーム | Swim Partners',
    robots: {
        index: false,
        follow: false,
    },
}

function formatSummaryDateTime(startIso: string, endIso: string | null): string {
    try {
        const start = new Date(startIso)
        if (isNaN(start.getTime())) return ''
        const dateFormatter = new Intl.DateTimeFormat('ja-JP', {
            timeZone: 'Asia/Tokyo',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            weekday: 'short',
        })
        const timeFormatter = new Intl.DateTimeFormat('ja-JP', {
            timeZone: 'Asia/Tokyo',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        })
        const datePart = dateFormatter.format(start)
        const startPart = timeFormatter.format(start)
        if (endIso) {
            const end = new Date(endIso)
            if (!isNaN(end.getTime())) {
                return `${datePart} ${startPart}〜${timeFormatter.format(end)}`
            }
        }
        return `${datePart} ${startPart}`
    } catch {
        return ''
    }
}

export default async function QuickReportPage({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
    const params = await searchParams
    const token = typeof params.t === 'string' ? params.t.trim() : ''

    const context = token ? await loadQuickReportContext(token) : ({ status: 'invalid' } as const)

    return (
        <div className="min-h-screen bg-slate-50 py-6 md:py-10 px-4 sm:px-6 lg:px-8">
            <div className="max-w-xl mx-auto space-y-6">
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
                        <p className="text-sm font-medium text-slate-700">レッスン報告フォーム</p>
                        <Badge
                            variant="secondary"
                            className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px]"
                        >
                            ログイン不要
                        </Badge>
                    </div>
                </div>

                {context.status === 'ok' && (
                    <Card className="overflow-hidden">
                        <CardHeader className="pb-4">
                            <CardTitle className="text-lg sm:text-xl">レッスン報告</CardTitle>
                            <CardDescription className="text-xs sm:text-sm leading-relaxed">
                                予定情報が自動入力されています。内容をご確認の上、そのままご報告ください。
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <QuickLessonReportForm initialData={context.data} />
                        </CardContent>
                    </Card>
                )}

                {context.status === 'already_reported' && (
                    <Card className="overflow-hidden">
                        <CardHeader className="text-center space-y-3">
                            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100">
                                <CheckCircle2 className="h-7 w-7 text-emerald-600 shrink-0" />
                            </div>
                            <CardTitle className="text-lg sm:text-xl">すでに報告済みです</CardTitle>
                            <CardDescription className="text-xs sm:text-sm leading-relaxed">
                                このレッスンはすでに報告が完了しています。
                                <br className="hidden sm:inline" />
                                内容の修正が必要な場合は、管理画面へログインしてください。
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-5">
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-sm">
                                <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                                    <span className="text-xs text-slate-500">担当コーチ</span>
                                    <span className="font-semibold">{context.summary.coachName}</span>
                                </div>
                                <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                                    <span className="text-xs text-slate-500">生徒名</span>
                                    <span className="font-semibold break-words">
                                        {context.summary.studentDisplayName} 様
                                    </span>
                                </div>
                                <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                                    <span className="text-xs text-slate-500">予定日時</span>
                                    <span className="font-medium">
                                        {formatSummaryDateTime(
                                            context.summary.startTime,
                                            context.summary.endTime
                                        )}
                                    </span>
                                </div>
                                <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                                    <span className="text-xs text-slate-500">場所</span>
                                    <span className="font-medium break-words">
                                        {context.summary.location}
                                    </span>
                                </div>
                            </div>

                            <Button asChild className="w-full h-11 text-xs sm:text-sm">
                                <Link href="/login">
                                    <LogIn className="mr-2 h-4 w-4 shrink-0" />
                                    管理画面にログインする
                                </Link>
                            </Button>
                        </CardContent>
                    </Card>
                )}

                {context.status === 'expired' && (
                    <Card className="overflow-hidden">
                        <CardHeader className="text-center space-y-3">
                            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100">
                                <Clock className="h-7 w-7 text-amber-600 shrink-0" />
                            </div>
                            <CardTitle className="text-lg sm:text-xl">
                                リンクの有効期限が切れています
                            </CardTitle>
                            <CardDescription className="text-xs sm:text-sm leading-relaxed">
                                安全のため報告URLの有効期限（30日間）を過ぎています。
                                <br className="hidden sm:inline" />
                                お手数ですが、管理画面へログインしてご報告ください。
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <Button asChild className="w-full h-11 text-xs sm:text-sm">
                                <Link href="/login?redirectTo=%2Fcoach%2Freport">
                                    <LogIn className="mr-2 h-4 w-4 shrink-0" />
                                    ログインして報告する
                                </Link>
                            </Button>
                            <Button asChild variant="outline" className="w-full h-11 text-xs sm:text-sm">
                                <Link href="/report">コーチID入力フォームを開く</Link>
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
                            <CardTitle className="text-lg sm:text-xl">無効なリンクです</CardTitle>
                            <CardDescription className="text-xs sm:text-sm leading-relaxed">
                                URLが途中できれているか、対象のスケジュールが見つかりませんでした。
                                <br className="hidden sm:inline" />
                                恐れ入りますが、管理画面へログインしてご報告ください。
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <Button asChild className="w-full h-11 text-xs sm:text-sm">
                                <Link href="/login?redirectTo=%2Fcoach%2Freport">
                                    <LogIn className="mr-2 h-4 w-4 shrink-0" />
                                    ログインして報告する
                                </Link>
                            </Button>
                            <Button asChild variant="outline" className="w-full h-11 text-xs sm:text-sm">
                                <Link href="/report">コーチID入力フォームを開く</Link>
                            </Button>
                        </CardContent>
                    </Card>
                )}

                <div className="text-center text-xs sm:text-sm pt-2">
                    <Link href="/login" className="text-blue-600 hover:text-blue-500">
                        管理者・コーチログインはこちら
                    </Link>
                </div>
            </div>
        </div>
    )
}
