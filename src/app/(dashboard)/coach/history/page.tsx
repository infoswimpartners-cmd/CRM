import { createClient } from '@/lib/supabase/server'
import { getCachedProfile } from '@/lib/auth-cache'
import { redirect } from 'next/navigation'
import { format, subMonths, startOfMonth, endOfMonth } from 'date-fns'
import { ja } from 'date-fns/locale'
import { Button } from '@/components/ui/button'
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { LessonHistoryRow } from '@/components/coach/LessonHistoryRow'

// 全期間表示時の1ページあたり上限件数（無制限フルスキャン防止）
const ALL_PERIOD_PAGE_SIZE = 100

export default async function CoachHistoryPage({
    searchParams,
}: {
    searchParams: Promise<{ month?: string; page?: string }>
}) {
    const { month: monthParam, page: pageParam } = await searchParams
    // 認証ユーザーとプロフィールをリクエスト内キャッシュ経由で取得
    const { user, profile } = await getCachedProfile()

    if (!user) {
        redirect('/login')
    }

    const supabase = await createClient()
    const isAdmin = profile?.role === 'admin'

    // ページ番号を安全にパース（全期間表示時のページネーション用）
    const parsedPage = Number(pageParam)
    const currentPage = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1

    // Determine date range for filtering
    const today = new Date()
    let startDate: Date | null = null
    let endDate: Date | null = null

    if (monthParam) {
        // format: yyyy-MM
        const [year, month] = monthParam.split('-').map(Number)
        if (!isNaN(year) && !isNaN(month)) {
            const date = new Date(year, month - 1)
            startDate = startOfMonth(date)
            endDate = endOfMonth(date)
        }
    }

    // Get assigned student IDs
    const { data: assigned } = await supabase
        .from('student_coaches')
        .select('student_id')
        .eq('coach_id', user.id)
    const assignedStudentIds = assigned?.map(a => a.student_id) || []

    // 表示および LessonHistoryRow / 編集ダイアログに必要なカラムのみを取得
    const isAllPeriod = !(startDate && endDate)
    let query = supabase
        .from('lessons')
        .select(
            `
                id,
                student_id,
                student_name,
                lesson_date,
                lesson_master_id,
                coach_id,
                location,
                menu_description,
                coach_comment,
                price,
                lesson_masters ( unit_price )
            `,
            isAllPeriod ? { count: 'exact' } : undefined
        )

    // Filter by either direct coach_id or assigned students
    if (assignedStudentIds.length > 0) {
        query = query.or(`coach_id.eq.${user.id},student_id.in.(${assignedStudentIds.join(',')})`)
    } else {
        query = query.eq('coach_id', user.id)
    }

    query = query.order('lesson_date', { ascending: false })

    const rangeFrom = (currentPage - 1) * ALL_PERIOD_PAGE_SIZE
    const rangeTo = rangeFrom + ALL_PERIOD_PAGE_SIZE - 1

    if (startDate && endDate) {
        query = query
            .gte('lesson_date', startDate.toISOString())
            .lte('lesson_date', endDate.toISOString())
    } else {
        // 全期間表示時は100件単位のページネーションで安全な上限を設定
        query = query.range(rangeFrom, rangeTo)
    }

    const { data: lessons, count: totalLessonsCount } = await query
    const displayTotalCount = isAllPeriod ? (totalLessonsCount ?? lessons?.length ?? 0) : (lessons?.length ?? 0)
    const totalPages = isAllPeriod ? Math.max(1, Math.ceil(displayTotalCount / ALL_PERIOD_PAGE_SIZE)) : 1

    // Calculate months for navigation links
    const thisMonth = format(today, 'yyyy-MM')
    const lastMonth = format(subMonths(today, 1), 'yyyy-MM')
    const twoMonthsAgo = format(subMonths(today, 2), 'yyyy-MM')

    return (
        <div className="space-y-5 sm:space-y-6 min-w-0">
            <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0">
                <Button variant="ghost" size="icon" className="shrink-0 rounded-xl" asChild>
                    <Link href="/coach" aria-label="ダッシュボードに戻る">
                        <ChevronLeft className="h-4 w-4 shrink-0" />
                    </Link>
                </Button>
                <div className="min-w-0 flex-1">
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">レッスン報告一覧</h1>
                    <p className="text-slate-500 text-xs sm:text-sm mt-1 leading-relaxed">
                        自分もしくは担当生徒のレッスン報告が<br className="sm:hidden" />全て閲覧できます。
                    </p>
                </div>
            </div>

            {/* 月フィルタピル（スマホ幅でも崩れない1行横スクロール） */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1.5 -mx-1 px-1">
                <Button
                    variant={!monthParam ? "default" : "outline"}
                    size="sm"
                    className="whitespace-nowrap shrink-0 rounded-full h-9 px-4 text-xs sm:text-sm font-semibold"
                    asChild
                >
                    <Link href="/coach/history">全期間</Link>
                </Button>
                <Button
                    variant={monthParam === thisMonth ? "default" : "outline"}
                    size="sm"
                    className="whitespace-nowrap shrink-0 rounded-full h-9 px-4 text-xs sm:text-sm font-semibold"
                    asChild
                >
                    <Link href={`/coach/history?month=${thisMonth}`}>今月</Link>
                </Button>
                <Button
                    variant={monthParam === lastMonth ? "default" : "outline"}
                    size="sm"
                    className="whitespace-nowrap shrink-0 rounded-full h-9 px-4 text-xs sm:text-sm font-semibold"
                    asChild
                >
                    <Link href={`/coach/history?month=${lastMonth}`}>先月</Link>
                </Button>
                <Button
                    variant={monthParam === twoMonthsAgo ? "default" : "outline"}
                    size="sm"
                    className="whitespace-nowrap shrink-0 rounded-full h-9 px-4 text-xs sm:text-sm font-semibold"
                    asChild
                >
                    <Link href={`/coach/history?month=${twoMonthsAgo}`}>先々月</Link>
                </Button>
            </div>

            <Card className="rounded-2xl border-slate-200/80 shadow-xs overflow-hidden">
                <CardHeader className="p-4 sm:p-6 pb-3 sm:pb-4">
                    <CardTitle className="text-sm sm:text-base flex flex-wrap items-center justify-between gap-2">
                        <span className="tabular-nums">
                            {monthParam ? `${format(new Date(monthParam), 'yyyy年M月', { locale: ja })}のレッスン` : '全期間のレッスン'}
                        </span>
                        <span className="text-xs sm:text-sm font-medium text-slate-500 tabular-nums whitespace-nowrap">
                            {displayTotalCount}件
                            {isAllPeriod && totalPages > 1 && lessons && lessons.length > 0 && (
                                <>（{rangeFrom + 1}〜{rangeFrom + lessons.length}件目を表示）</>
                            )}
                        </span>
                    </CardTitle>
                </CardHeader>
                <CardContent className="p-4 sm:p-6 pt-0">
                    {lessons && lessons.length > 0 ? (
                        <div className="space-y-4">
                            <div className="rounded-xl border border-slate-200/80 overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-slate-50/70">
                                            <TableHead className="w-[92px] sm:w-[120px] whitespace-nowrap">日時</TableHead>
                                            <TableHead className="whitespace-nowrap">生徒名</TableHead>
                                            <TableHead className="hidden md:table-cell whitespace-nowrap">場所</TableHead>
                                            <TableHead className="hidden md:table-cell whitespace-nowrap">内容</TableHead>
                                            <TableHead className="text-right whitespace-nowrap">金額</TableHead>
                                            <TableHead className="w-[48px]"></TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    {/* 日時・金額カラムに等幅数字を適用 */}
                                    <TableBody className="[&_td:first-child]:tabular-nums [&_td:nth-child(5)]:tabular-nums">
                                        {lessons.map((lesson) => (
                                            <LessonHistoryRow
                                                key={lesson.id}
                                                lesson={lesson as any}
                                                currentUserId={user.id}
                                                isAdmin={isAdmin}
                                            />
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>

                            {/* 全期間表示で上限件数を超える場合のみページネーションを表示 */}
                            {isAllPeriod && totalPages > 1 && (
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
                                    <span className="text-xs sm:text-sm font-medium text-slate-600 tabular-nums text-center sm:text-left">
                                        {currentPage} / {totalPages} ページ
                                        <span className="text-slate-400 ml-1.5">（全{displayTotalCount}件）</span>
                                    </span>
                                    <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
                                        {currentPage > 1 ? (
                                            <Button variant="outline" size="sm" className="h-9 px-4 rounded-xl font-semibold text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-1" asChild>
                                                <Link href={currentPage === 2 ? '/coach/history' : `/coach/history?page=${currentPage - 1}`}>
                                                    <ChevronLeft className="h-4 w-4 shrink-0" />
                                                    <span>前へ</span>
                                                </Link>
                                            </Button>
                                        ) : (
                                            <Button variant="outline" size="sm" className="h-9 px-4 rounded-xl font-semibold text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-1" disabled>
                                                <ChevronLeft className="h-4 w-4 shrink-0" />
                                                <span>前へ</span>
                                            </Button>
                                        )}
                                        {currentPage < totalPages ? (
                                            <Button variant="outline" size="sm" className="h-9 px-4 rounded-xl font-semibold text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-1" asChild>
                                                <Link href={`/coach/history?page=${currentPage + 1}`}>
                                                    <span>次へ</span>
                                                    <ChevronRight className="h-4 w-4 shrink-0" />
                                                </Link>
                                            </Button>
                                        ) : (
                                            <Button variant="outline" size="sm" className="h-9 px-4 rounded-xl font-semibold text-xs sm:text-sm whitespace-nowrap inline-flex items-center justify-center gap-1" disabled>
                                                <span>次へ</span>
                                                <ChevronRight className="h-4 w-4 shrink-0" />
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="text-center py-10 text-sm text-muted-foreground">
                            該当するレッスン履歴はありません。
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
