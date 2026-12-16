'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { format } from 'date-fns'
import { ja } from 'date-fns/locale'
import { toast } from 'sonner'
import {
    CalendarClock,
    CheckCircle2,
    RefreshCw,
    Play,
    Loader2,
    CreditCard,
    Clock,
    ShieldCheck,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table'
import { formatCurrency } from '@/lib/utils'
import { formatErrorToastMessage, sanitizeErrorMessage } from '@/lib/error-formatter'
import {
    fetchSingleMemberPendingBilling,
    triggerSingleMemberBilling,
} from '@/actions/single_billing'
import type {
    SingleMemberPendingBillingPreview,
    SingleMemberPreviewStudent,
} from '@/lib/single-monthly-billing'

interface SingleMonthlyBillingPanelProps {
    initialPreview: SingleMemberPendingBillingPreview | null
}

function formatJstDate(iso: string): string {
    try {
        return format(new Date(iso), 'yyyy/MM/dd (eee)', { locale: ja })
    } catch {
        return iso
    }
}

export function SingleMonthlyBillingPanel({ initialPreview }: SingleMonthlyBillingPanelProps) {
    const router = useRouter()
    const [preview, setPreview] = useState<SingleMemberPendingBillingPreview | null>(initialPreview)
    const [processingStudentId, setProcessingStudentId] = useState<string | null>(null)
    const [isBulkRunning, setIsBulkRunning] = useState(false)
    const [isRefreshing, startRefreshTransition] = useTransition()

    const handleRefresh = () => {
        startRefreshTransition(async () => {
            try {
                const res = await fetchSingleMemberPendingBilling()
                if (res.success && res.data) {
                    setPreview(res.data)
                    toast.success('単発・未請求データを最新に更新しました')
                } else {
                    toast.error('データの更新に失敗しました: ' + sanitizeErrorMessage(res.error))
                }
            } catch (err) {
                toast.error(formatErrorToastMessage(err))
            }
        })
    }

    const handleBillStudent = async (student: SingleMemberPreviewStudent) => {
        const msg = `${student.studentName}様の前月実施分（${student.lessons.length}件・合計 ${formatCurrency(student.totalAmount)}）の請求書を今すぐ発行・決済しますか？`
        if (!confirm(msg)) return

        setProcessingStudentId(student.studentId)
        try {
            const res = await triggerSingleMemberBilling({
                studentIds: [student.studentId],
                force: true,
            })

            if (!res.success || !res.result) {
                toast.error('請求実行に失敗しました: ' + sanitizeErrorMessage(res.error))
                return
            }

            const targetRes = res.result.results.find((r) => r.studentId === student.studentId)
            if (!targetRes) {
                toast.info('対象の未請求レッスン実績が見つかりませんでした')
            } else if (targetRes.status === 'billed_paid') {
                toast.success(`${student.studentName}様の決済が完了しました（${formatCurrency(targetRes.totalAmount)}）`)
            } else if (targetRes.status === 'billed_open') {
                toast.warning(
                    `${student.studentName}様の請求書を発行しました（未決済: ${targetRes.error || '確認が必要です'}）`
                )
            } else if (targetRes.status === 'error') {
                toast.error(`${student.studentName}様の請求に失敗しました: ${targetRes.error}`)
            } else {
                toast.info(`${student.studentName}様はスキップされました（${targetRes.reason || ''}）`)
            }

            const refreshed = await fetchSingleMemberPendingBilling()
            if (refreshed.success && refreshed.data) {
                setPreview(refreshed.data)
            }
            router.refresh()
        } catch (err) {
            toast.error(formatErrorToastMessage(err))
        } finally {
            setProcessingStudentId(null)
        }
    }

    const billableStudents = (preview?.prevMonthBillableStudents || []).filter((s) => s.canBill)
    const totalBillableAmount = billableStudents.reduce((sum, s) => sum + s.totalAmount, 0)

    const handleBulkBilling = async () => {
        if (billableStudents.length === 0) return

        const msg = `前月実施の未請求分（対象 ${billableStudents.length}名・合計 ${formatCurrency(totalBillableAmount)}）を一括で請求書発行・自動決済します。\n\nよろしいですか？`
        if (!confirm(msg)) return

        setIsBulkRunning(true)
        try {
            const res = await triggerSingleMemberBilling({
                studentIds: billableStudents.map((s) => s.studentId),
                force: true,
            })

            if (!res.success || !res.result) {
                toast.error('一括請求に失敗しました: ' + sanitizeErrorMessage(res.error))
                return
            }

            const paidCount = res.result.results.filter((r) => r.status === 'billed_paid').length
            const openCount = res.result.results.filter((r) => r.status === 'billed_open').length
            const errCount = res.result.results.filter((r) => r.status === 'error').length

            if (errCount > 0 || openCount > 0) {
                toast.warning(
                    `一括精算を実行しました（決済完了: ${paidCount}名 / 未決済: ${openCount}名 / エラー: ${errCount}名）`
                )
            } else {
                toast.success(`一括精算が完了しました（決済完了: ${paidCount}名）`)
            }

            const refreshed = await fetchSingleMemberPendingBilling()
            if (refreshed.success && refreshed.data) {
                setPreview(refreshed.data)
            }
            router.refresh()
        } catch (err) {
            toast.error(formatErrorToastMessage(err))
        } finally {
            setIsBulkRunning(false)
        }
    }

    if (!preview) {
        return (
            <Card>
                <CardContent className="py-10 text-center text-sm text-slate-500">
                    未請求データの読み込みに失敗しました。「更新」ボタンをお試しください。
                </CardContent>
            </Card>
        )
    }

    const {
        window: billingWindow,
        prevMonthBillableStudents,
        prevMonthAlreadyBilledStudents,
        currentMonthReportedStudents,
    } = preview

    return (
        <div className="space-y-6">
            {/* ルール説明・サマリーバナー */}
            <Card className="border-blue-200/80 bg-gradient-to-r from-blue-50/80 to-slate-50">
                <CardContent className="pt-5 pb-5">
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                        <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                                <CalendarClock className="h-5 w-5 text-blue-600" />
                                <h2 className="text-sm font-bold text-slate-900">
                                    単発会員（年額サブスク）の毎月5日まとめ請求ルール
                                </h2>
                                <Badge variant="outline" className="bg-white text-blue-700 border-blue-200 text-[11px]">
                                    対象月: {billingWindow.prevYear}年{billingWindow.prevMonth}月（1日〜末日）
                                </Badge>
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed">
                                <strong>参照元：報告されたレッスン実績（lessons）のみ</strong> ／{' '}
                                <strong>対象：年額サブスク契約中の新しい単発会員のみ</strong> ／{' '}
                                <strong>対象期間：前月1日〜前月末日の1ヶ月分のみ</strong>。
                                毎月5日（JST 18:00頃の自動Cron）に前月分のみをまとめて請求書化・カード自動決済します（既請求明細は3重ガードで自動除外）。
                            </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={handleRefresh}
                                disabled={isRefreshing || isBulkRunning}
                                className="gap-1.5 bg-white"
                            >
                                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                                更新
                            </Button>
                            <Button
                                size="sm"
                                onClick={handleBulkBilling}
                                disabled={billableStudents.length === 0 || isBulkRunning || Boolean(processingStudentId)}
                                className="gap-1.5 bg-blue-600 hover:bg-blue-700 text-white"
                            >
                                {isBulkRunning ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                    <Play className="h-3.5 w-3.5" />
                                )}
                                前月分を一括精算（{billableStudents.length}名 / {formatCurrency(totalBillableAmount)}）
                            </Button>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* 1. 前月実施分の未請求実績（請求対象） */}
            <Card>
                <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                        <div>
                            <CardTitle className="text-base flex items-center gap-2">
                                <CreditCard className="h-4 w-4 text-blue-600" />
                                {billingWindow.prevYear}年{billingWindow.prevMonth}月実施分：未請求（請求対象）
                            </CardTitle>
                            <CardDescription className="text-xs mt-1">
                                年額サブスクが有効な単発会員の、{billingWindow.prevYear}年{billingWindow.prevMonth}月1日〜末日に実施・報告されたレッスンのうち未請求の実績です。
                            </CardDescription>
                        </div>
                        <Badge variant="secondary" className="text-xs">
                            {prevMonthBillableStudents.length}名
                        </Badge>
                    </div>
                </CardHeader>
                <CardContent>
                    {prevMonthBillableStudents.length === 0 ? (
                        <div className="py-8 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
                            <CheckCircle2 className="h-6 w-6 text-emerald-500" />
                            <span>前月実施分の未請求レッスン実績はありません。</span>
                        </div>
                    ) : (
                        <div className="rounded-lg border overflow-hidden">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-slate-50">
                                        <TableHead>生徒</TableHead>
                                        <TableHead>プラン</TableHead>
                                        <TableHead>対象レッスン実績</TableHead>
                                        <TableHead className="text-right">合計請求額</TableHead>
                                        <TableHead className="text-center w-[150px]">操作</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {prevMonthBillableStudents.map((st) => (
                                        <TableRow key={st.studentId}>
                                            <TableCell className="align-top">
                                                <div className="font-semibold text-sm text-slate-900">
                                                    <Link
                                                        href={`/customers/${st.studentId}`}
                                                        className="hover:underline text-blue-700"
                                                    >
                                                        {st.studentName}
                                                    </Link>
                                                </div>
                                                <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                                                    <span>No. {st.studentNumber || '-'}</span>
                                                    {st.studentStatus && st.studentStatus !== 'active' && (
                                                        <Badge variant="outline" className="text-[10px] py-0 px-1.5">
                                                            {st.studentStatus}
                                                        </Badge>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="align-top text-xs text-slate-700">
                                                {st.membershipName}
                                            </TableCell>
                                            <TableCell className="align-top">
                                                <ul className="space-y-1 text-xs">
                                                    {st.lessons.map((ls) => (
                                                        <li
                                                            key={ls.id}
                                                            className="flex items-center justify-between gap-3 text-slate-700"
                                                        >
                                                            <span className="flex flex-wrap items-center gap-1.5">
                                                                <span>{formatJstDate(ls.lessonDate)}</span>
                                                                <span className="text-slate-500">
                                                                    ({ls.lessonName} / {ls.location})
                                                                </span>
                                                                {ls.statusNote && (
                                                                    <Badge
                                                                        variant="outline"
                                                                        className="text-[10px] border-amber-300 bg-amber-50 text-amber-800"
                                                                    >
                                                                        {ls.statusNote}
                                                                    </Badge>
                                                                )}
                                                            </span>
                                                            <span className="font-medium tabular-nums">
                                                                {formatCurrency(ls.amount)}
                                                            </span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </TableCell>
                                            <TableCell className="align-top text-right font-bold text-slate-900 tabular-nums">
                                                {formatCurrency(st.totalAmount)}
                                            </TableCell>
                                            <TableCell className="align-top text-center">
                                                {st.canBill ? (
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={() => handleBillStudent(st)}
                                                        disabled={
                                                            isBulkRunning ||
                                                            processingStudentId === st.studentId
                                                        }
                                                        className="gap-1.5 text-xs"
                                                    >
                                                        {processingStudentId === st.studentId ? (
                                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                        ) : (
                                                            <Play className="h-3.5 w-3.5" />
                                                        )}
                                                        今すぐ請求
                                                    </Button>
                                                ) : (
                                                    <span className="text-[11px] text-amber-700 bg-amber-50 px-2 py-1 rounded inline-block">
                                                        {st.skipReason}
                                                    </span>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* 2. 前月実施分のうち既にStripeで請求／決済済みの実績（二重請求ガード対象） */}
            {prevMonthAlreadyBilledStudents.length > 0 && (
                <Card className="border-emerald-200">
                    <CardHeader className="pb-3">
                        <div className="flex items-center justify-between">
                            <div>
                                <CardTitle className="text-base flex items-center gap-2 text-emerald-900">
                                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                                    {billingWindow.prevYear}年{billingWindow.prevMonth}月実施分：請求・決済済み（自動スキップ対象）
                                </CardTitle>
                                <CardDescription className="text-xs mt-1 text-emerald-800/80">
                                    すでにStripe上で請求書作成・決済済みのため、二重請求防止ガードにより今回の請求対象から自動除外されています。
                                </CardDescription>
                            </div>
                            <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-emerald-800 text-xs">
                                {prevMonthAlreadyBilledStudents.length}名
                            </Badge>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <div className="rounded-lg border border-emerald-200/80 overflow-hidden">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-emerald-50/50">
                                        <TableHead>生徒</TableHead>
                                        <TableHead>確認済みレッスン実績・除外理由</TableHead>
                                        <TableHead className="text-right">金額</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {prevMonthAlreadyBilledStudents.map((st) => (
                                        <TableRow key={st.studentId}>
                                            <TableCell className="align-top">
                                                <Link
                                                    href={`/customers/${st.studentId}`}
                                                    className="font-semibold text-sm text-blue-700 hover:underline"
                                                >
                                                    {st.studentName}
                                                </Link>
                                                <div className="text-xs text-slate-500">
                                                    No. {st.studentNumber || '-'}
                                                </div>
                                            </TableCell>
                                            <TableCell className="align-top">
                                                <ul className="space-y-1 text-xs">
                                                    {st.lessons.map((ls) => (
                                                        <li
                                                            key={ls.id}
                                                            className="flex flex-wrap items-center gap-2 text-slate-700"
                                                        >
                                                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                                            <span>
                                                                {formatJstDate(ls.lessonDate)} ({ls.lessonName})
                                                            </span>
                                                            {ls.statusNote && (
                                                                <span className="text-[11px] text-emerald-700">
                                                                    — {ls.statusNote}
                                                                </span>
                                                            )}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </TableCell>
                                            <TableCell className="align-top text-right font-semibold text-slate-800 tabular-nums">
                                                {formatCurrency(st.totalAmount)}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* 3. 当月実施の報告済み実績（翌月5日請求予定） */}
            <Card>
                <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                        <div>
                            <CardTitle className="text-base flex items-center gap-2">
                                <Clock className="h-4 w-4 text-slate-600" />
                                {billingWindow.jstYear}年{billingWindow.jstMonth}月実施分（翌月5日請求予定）
                            </CardTitle>
                            <CardDescription className="text-xs mt-1">
                                当月に実施・報告された実績です。翌月5日の自動請求まで待機します。
                            </CardDescription>
                        </div>
                        <Badge variant="outline" className="text-xs">
                            {currentMonthReportedStudents.length}名
                        </Badge>
                    </div>
                </CardHeader>
                <CardContent>
                    {currentMonthReportedStudents.length === 0 ? (
                        <div className="py-6 text-center text-xs text-slate-500">
                            当月分の報告済み単発実績はまだありません。
                        </div>
                    ) : (
                        <div className="rounded-lg border overflow-hidden">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-slate-50">
                                        <TableHead>生徒</TableHead>
                                        <TableHead>当月レッスン実績</TableHead>
                                        <TableHead className="text-right">予定合計額</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {currentMonthReportedStudents.map((st) => (
                                        <TableRow key={st.studentId}>
                                            <TableCell className="align-top">
                                                <Link
                                                    href={`/customers/${st.studentId}`}
                                                    className="font-semibold text-sm text-blue-700 hover:underline"
                                                >
                                                    {st.studentName}
                                                </Link>
                                                <div className="text-xs text-slate-500">
                                                    No. {st.studentNumber || '-'}
                                                </div>
                                            </TableCell>
                                            <TableCell className="align-top">
                                                <ul className="space-y-1 text-xs">
                                                    {st.lessons.map((ls) => (
                                                        <li
                                                            key={ls.id}
                                                            className="flex items-center justify-between gap-3 text-slate-700"
                                                        >
                                                            <span>
                                                                {formatJstDate(ls.lessonDate)} ({ls.lessonName} /{' '}
                                                                {ls.location})
                                                            </span>
                                                            <span className="tabular-nums">{formatCurrency(ls.amount)}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </TableCell>
                                            <TableCell className="align-top text-right font-semibold text-slate-800 tabular-nums">
                                                {formatCurrency(st.totalAmount)}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
