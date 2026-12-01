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
import { ChevronLeft } from 'lucide-react'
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
        <div className="space-y-6">
            <div className="flex items-center gap-4">
                <Button variant="ghost" size="icon" asChild>
                    <Link href="/coach">
                        <ChevronLeft className="h-4 w-4" />
                    </Link>
                </Button>
                <div>
                    <h1 className="text-2xl font-bold tracking-tight">レッスン報告一覧</h1>
                    <p className="text-slate-500 text-sm mt-1">自分もしくは担当生徒のレッスン報告が全て閲覧できます。</p>
                </div>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-2">
                <Button
                    variant={!monthParam ? "default" : "outline"}
                    asChild
                >
                    <Link href="/coach/history">全期間</Link>
                </Button>
                <Button
                    variant={monthParam === thisMonth ? "default" : "outline"}
                    asChild
                >
                    <Link href={`/coach/history?month=${thisMonth}`}>今月</Link>
                </Button>
                <Button
                    variant={monthParam === lastMonth ? "default" : "outline"}
                    asChild
                >
                    <Link href={`/coach/history?month=${lastMonth}`}>先月</Link>
                </Button>
                <Button
                    variant={monthParam === twoMonthsAgo ? "default" : "outline"}
                    asChild
                >
                    <Link href={`/coach/history?month=${twoMonthsAgo}`}>先々月</Link>
                </Button>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle className="text-base">
                        {monthParam ? `${format(new Date(monthParam), 'yyyy年M月', { locale: ja })}のレッスン` : '全期間のレッスン'}
                        <span className="ml-2 text-sm font-normal text-muted-foreground">
                            {displayTotalCount}件
                            {isAllPeriod && totalPages > 1 && lessons && lessons.length > 0 && (
                                <>（{rangeFrom + 1}〜{rangeFrom + lessons.length}件目を表示）</>
                            )}
                        </span>
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    {lessons && lessons.length > 0 ? (
                        <div className="space-y-4">
                            <div className="rounded-md border">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="w-[120px]">日時</TableHead>
                                            <TableHead>生徒名</TableHead>
                                            <TableHead className="hidden md:table-cell">場所</TableHead>
                                            <TableHead className="hidden md:table-cell">内容</TableHead>
                                            <TableHead className="text-right">金額</TableHead>
                                            <TableHead className="w-[50px]"></TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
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
                                <div className="flex items-center justify-between pt-2">
                                    <span className="text-xs text-muted-foreground">
                                        {currentPage} / {totalPages} ページ
                                    </span>
                                    <div className="flex items-center gap-2">
                                        {currentPage > 1 ? (
                                            <Button variant="outline" size="sm" asChild>
                                                <Link href={currentPage === 2 ? '/coach/history' : `/coach/history?page=${currentPage - 1}`}>
                                                    前へ
                                                </Link>
                                            </Button>
                                        ) : (
                                            <Button variant="outline" size="sm" disabled>
                                                前へ
                                            </Button>
                                        )}
                                        {currentPage < totalPages ? (
                                            <Button variant="outline" size="sm" asChild>
                                                <Link href={`/coach/history?page=${currentPage + 1}`}>
                                                    次へ
                                                </Link>
                                            </Button>
                                        ) : (
                                            <Button variant="outline" size="sm" disabled>
                                                次へ
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="text-center py-10 text-muted-foreground">
                            該当するレッスン履歴はありません。
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
