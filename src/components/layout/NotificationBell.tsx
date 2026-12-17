import { Bell, CreditCard, Receipt, UserPlus, ClipboardList, Megaphone, ChevronRight, Briefcase } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedProfile } from '@/lib/auth-cache'
import { getCoachLeadsData } from '@/lib/coach-leads'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import Link from 'next/link'

interface NotificationBellProps {
    isAdmin: boolean
    userId?: string
    role?: string
}

interface RecentAnnouncementItem {
    id: string
    title: string
    published_at: string
    priority: string | null
}

/**
 * JST基準の当月1日・現在時刻・7日前の ISO 文字列を返す
 */
function getCoachNotificationTimeBounds(): {
    jstMonthStartIso: string
    nowIso: string
    sevenDaysAgoIso: string
} {
    const nowMs = Date.now()
    const nowJst = new Date(nowMs + 9 * 60 * 60 * 1000)
    const jstMonthStartIso = new Date(
        Date.UTC(nowJst.getUTCFullYear(), nowJst.getUTCMonth(), 1, -9, 0, 0)
    ).toISOString()
    return {
        jstMonthStartIso,
        nowIso: new Date(nowMs).toISOString(),
        sevenDaysAgoIso: new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString(),
    }
}

export async function NotificationBell({ isAdmin, userId, role }: NotificationBellProps) {
    if (isAdmin) {
        const supabase = createAdminClient()

        // 1. 保留中のプラン変更・解約申請
        const { count: planCount } = await supabase
            .from('membership_change_requests')
            .select('*', { count: 'exact', head: true })
            .eq('status', 'pending')

        // 2. 承認待ちのコーチ立替経費申請
        const { count: rawExpenseCount, error: expenseErr } = await supabase
            .from('coach_expenses')
            .select('*', { count: 'exact', head: true })
            .eq('status', 'pending')

        const expenseCount = expenseErr ? 0 : (rawExpenseCount || 0)
        const totalCount = (planCount || 0) + expenseCount
        const hasNotifications = totalCount > 0

        return (
            <Popover>
                <PopoverTrigger asChild>
                    <button
                        type="button"
                        aria-label={hasNotifications ? `通知（${totalCount}件）` : '通知'}
                        className="relative p-2 rounded-full hover:bg-gray-100 transition-colors text-gray-600 cursor-pointer"
                    >
                        <Bell className="w-6 h-6" />
                        {hasNotifications && (
                            <span className="absolute top-1 right-1 flex h-3 w-3">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500 border-2 border-white"></span>
                            </span>
                        )}
                    </button>
                </PopoverTrigger>
                <PopoverContent className="w-80 p-0" align="end">
                    <div className="bg-slate-50 px-4 py-3 border-b flex justify-between items-center">
                        <h4 className="font-semibold text-sm text-slate-700">通知</h4>
                        {hasNotifications && (
                            <span className="bg-red-100 text-red-600 text-xs px-2 py-0.5 rounded-full font-bold">
                                {totalCount}件
                            </span>
                        )}
                    </div>
                    <div className="p-4 space-y-3">
                        {!hasNotifications ? (
                            <div className="text-center text-slate-500 text-sm py-4">
                                新しい通知はありません
                            </div>
                        ) : (
                            <>
                                <div className="flex justify-between items-center text-sm">
                                    <div className="flex items-center gap-2 text-slate-600">
                                        <CreditCard className="h-4 w-4" />
                                        <span>プラン変更申請</span>
                                    </div>
                                    <span className={`font-bold ${planCount && planCount > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                                        {planCount || 0}件
                                    </span>
                                </div>
                                <div className="flex justify-between items-center text-sm">
                                    <div className="flex items-center gap-2 text-slate-600">
                                        <Receipt className="h-4 w-4" />
                                        <span>立替経費申請</span>
                                    </div>
                                    <span className={`font-bold ${expenseCount > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                                        {expenseCount}件
                                    </span>
                                </div>
                            </>
                        )}
                    </div>
                    <div className="p-3 bg-slate-50 border-t space-y-2">
                        <Button asChild className="w-full text-xs" size="sm" variant="outline">
                            <Link href="/admin/approvals?tab=plans">プラン変更申請を確認</Link>
                        </Button>
                        {expenseCount > 0 && (
                            <Button asChild className="w-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white" size="sm">
                                <Link href="/admin/finance/expenses">立替経費申請を承認する</Link>
                            </Button>
                        )}
                    </div>
                </PopoverContent>
            </Popover>
        )
    }

    // コーチ向け通知ベル（デスクトップヘッダー専用）
    if (role !== 'coach' || !userId) {
        return null
    }

    // セキュリティ境界：リクエスト認証ユーザーと userId の一致をサーバー側で厳格検証
    const { user, profile } = await getCachedProfile()
    if (!user || user.id !== userId || profile?.role !== 'coach') {
        return null
    }

    const supabaseAdmin = createAdminClient()
    const { jstMonthStartIso, nowIso, sevenDaysAgoIso } = getCoachNotificationTimeBounds()

    let matchingCount = 0
    let pendingAssignedCount = 0
    let unreportedPastCount = 0
    let recentImportantNews: RecentAnnouncementItem[] = []

    try {
        const [leadsData, unreportedRes, announcementsRes] = await Promise.all([
            getCoachLeadsData(userId),
            supabaseAdmin
                .from('lesson_schedules')
                .select('id')
                .eq('coach_id', userId)
                .eq('is_reported', false)
                .not('student_id', 'is', null)
                .gte('start_time', jstMonthStartIso)
                .lt('start_time', nowIso),
            supabaseAdmin
                .from('announcements')
                .select('id, title, published_at, priority')
                .eq('priority', 'high')
                .gte('published_at', sevenDaysAgoIso)
                .order('published_at', { ascending: false })
                .limit(3),
        ])

        matchingCount = leadsData.matchingCount
        pendingAssignedCount = leadsData.pendingAssignedCount

        // 担当確定案件に紐づく体験スケジュールIDは「未報告の担当案件」側でカウント済みのため、二重計上を除外
        const assignedScheduleIds = new Set(
            leadsData.myAssignedLeads.flatMap((lead) => lead.schedules.map((s) => s.id))
        )
        const unreportedIds = (unreportedRes.data || []) as Array<{ id: string }>
        unreportedPastCount = unreportedIds.filter((s) => !assignedScheduleIds.has(s.id)).length

        recentImportantNews = (announcementsRes.data || []) as RecentAnnouncementItem[]
    } catch (err) {
        console.error('[NotificationBell] Failed to fetch coach notifications:', err)
    }

    const totalCount =
        matchingCount + pendingAssignedCount + unreportedPastCount + recentImportantNews.length
    const hasNotifications = totalCount > 0

    return (
        <Popover>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    aria-label={hasNotifications ? `通知（${totalCount}件）` : '通知'}
                    className="relative p-2 rounded-full hover:bg-slate-100 transition-colors text-slate-600 cursor-pointer"
                >
                    <Bell className="w-5 h-5" />
                    {hasNotifications && (
                        <span className="absolute top-1 right-1 flex h-3 w-3">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-500 border-2 border-white"></span>
                        </span>
                    )}
                </button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0 overflow-hidden" align="end">
                <div className="bg-slate-50 px-4 py-3 border-b border-slate-200/80 flex justify-between items-center">
                    <h4 className="font-bold text-sm text-slate-800">お知らせ・要対応</h4>
                    {hasNotifications && (
                        <span className="bg-rose-100 text-rose-700 text-xs px-2 py-0.5 rounded-full font-bold tabular-nums">
                            {totalCount}件
                        </span>
                    )}
                </div>

                <div className="p-2.5 space-y-1.5 max-h-[340px] overflow-y-auto">
                    {!hasNotifications ? (
                        <div className="text-center text-slate-500 text-xs py-6">
                            現在、対応が必要な通知はありません
                        </div>
                    ) : (
                        <>
                            {matchingCount > 0 && (
                                <Link
                                    href="/coach/leads?tab=open"
                                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl hover:bg-sky-50/70 border border-transparent hover:border-sky-200/70 transition-colors group"
                                >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <span className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                                            <UserPlus className="w-4 h-4" />
                                        </span>
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold text-slate-800 group-hover:text-sky-700 truncate">
                                                エリア適合の募集案件
                                            </p>
                                            <p className="text-[11px] text-slate-500 truncate">
                                                案件紹介を確認・アサイン
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <span className="text-xs font-bold text-sky-700 bg-sky-100 px-2 py-0.5 rounded-full tabular-nums">
                                            {matchingCount}件
                                        </span>
                                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                                    </div>
                                </Link>
                            )}

                            {pendingAssignedCount > 0 && (
                                <Link
                                    href="/coach/leads?tab=assigned"
                                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl hover:bg-amber-50/70 border border-transparent hover:border-amber-200/70 transition-colors group"
                                >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                                            <Briefcase className="w-4 h-4" />
                                        </span>
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold text-slate-800 group-hover:text-amber-800 truncate">
                                                未報告の担当案件
                                            </p>
                                            <p className="text-[11px] text-slate-500 truncate">
                                                担当体験の対応状況を確認
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <span className="text-xs font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full tabular-nums">
                                            {pendingAssignedCount}件
                                        </span>
                                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                                    </div>
                                </Link>
                            )}

                            {unreportedPastCount > 0 && (
                                <Link
                                    href="/coach/report"
                                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl hover:bg-rose-50/70 border border-transparent hover:border-rose-200/70 transition-colors group"
                                >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <span className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                                            <ClipboardList className="w-4 h-4" />
                                        </span>
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold text-slate-800 group-hover:text-rose-700 truncate">
                                                未報告の過去レッスン
                                            </p>
                                            <p className="text-[11px] text-slate-500 truncate">
                                                実施済みレッスンの報告を入力
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <span className="text-xs font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full tabular-nums">
                                            {unreportedPastCount}件
                                        </span>
                                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                                    </div>
                                </Link>
                            )}

                            {recentImportantNews.length > 0 && (
                                <div className="pt-1 border-t border-slate-100 space-y-1">
                                    <div className="px-2 py-1 flex items-center justify-between">
                                        <span className="text-[11px] font-bold text-slate-500">
                                            直近7日の重要お知らせ
                                        </span>
                                        <Link
                                            href="/coach?tab=news"
                                            className="text-[11px] font-semibold text-sky-600 hover:underline"
                                        >
                                            一覧を見る
                                        </Link>
                                    </div>
                                    {recentImportantNews.map((item) => (
                                        <Link
                                            key={item.id}
                                            href={`/coach?tab=news&announcementId=${item.id}`}
                                            className="flex items-start gap-2.5 p-2 rounded-xl hover:bg-slate-50 transition-colors group"
                                        >
                                            <Megaphone className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                                            <div className="min-w-0 flex-1">
                                                <p className="text-xs font-semibold text-slate-800 group-hover:text-sky-700 line-clamp-1">
                                                    {item.title}
                                                </p>
                                                <p className="text-[10px] text-slate-400">
                                                    {new Date(item.published_at).toLocaleDateString('ja-JP', {
                                                        timeZone: 'Asia/Tokyo',
                                                    })}
                                                </p>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                </div>

                <div className="p-2.5 bg-slate-50 border-t border-slate-200/80 grid grid-cols-2 gap-2">
                    <Button asChild className="w-full text-xs" size="sm" variant="outline">
                        <Link href="/coach/leads?tab=open">案件一覧へ</Link>
                    </Button>
                    <Button asChild className="w-full text-xs" size="sm" variant="outline">
                        <Link href="/coach?tab=news">お知らせへ</Link>
                    </Button>
                </div>
            </PopoverContent>
        </Popover>
    )
}
