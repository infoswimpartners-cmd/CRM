import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PlusCircle, History, User, Calendar as CalendarIcon, DollarSign, Users, Waves, FileText } from 'lucide-react'

import { createClient } from '@/lib/supabase/server'
import { getCachedProfile } from '@/lib/auth-cache'
import { redirect } from 'next/navigation'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'

import { startOfMonth, subMonths, endOfMonth, format } from 'date-fns'
import { CoachActivityWidget } from '@/components/dashboard/CoachActivityWidget'
import { calculateCoachRate, calculateMonthlyStats } from '@/lib/reward-system'
import { ManualBanner } from '@/components/dashboard/ManualBanner'
import { BankAlertBanner } from '@/components/dashboard/BankAlertBanner'
import { AnnouncementsWidget } from '@/components/dashboard/AnnouncementsWidget'
import { TodayScheduleWidget } from '@/components/dashboard/TodayScheduleWidget'

export const dynamic = 'force-dynamic'

import { Suspense } from 'react'

export default async function CoachDashboard() {
    const { user, profile } = await getCachedProfile()

    if (!user) {
        redirect('/login')
    }

    return (
        <div className="space-y-5 md:space-y-8 animate-fade-in-up pb-10 min-w-0">
            {/* Manual Banner (Highest Priority) */}
            <ManualBanner />

            {/* Bank Info Alert Banner（メイン描画をブロックしないよう Suspense 化） */}
            <Suspense fallback={null}>
                <BankAlertBanner userId={user.id} />
            </Suspense>

            {/* 本日のスケジュール（独立した Suspense で並列ストリーミング描画） */}
            <Suspense fallback={<TodayScheduleSkeleton />}>
                <TodayScheduleWidget coachId={user.id} />
            </Suspense>

            <Suspense fallback={<CoachDashboardSkeleton />}>
                <CoachDashboardContent userId={user.id} profile={profile} />
            </Suspense>
        </div>
    )
}

function TodayScheduleSkeleton() {
    return (
        <div className="bg-white rounded-2xl border border-slate-200/70 p-5 md:p-6 animate-pulse space-y-4">
            <div className="flex items-center justify-between gap-3">
                <div className="h-5 w-36 rounded-lg bg-slate-200/80" />
                <div className="h-6 w-16 rounded-full bg-sky-100/80" />
            </div>
            <div className="space-y-2.5">
                <div className="h-14 w-full rounded-xl bg-slate-100/80" />
                <div className="h-14 w-full rounded-xl bg-slate-100/60" />
            </div>
        </div>
    )
}

function CoachDashboardSkeleton() {
    return (
        <div className="space-y-5 md:space-y-8 animate-pulse">
            <div className="bg-white rounded-2xl border border-slate-200/70 p-5 md:p-6 space-y-4">
                <div className="h-5 w-44 rounded-lg bg-slate-200/80" />
                <div className="space-y-2.5">
                    <div className="h-12 w-full rounded-xl bg-slate-100/80" />
                    <div className="h-12 w-full rounded-xl bg-slate-100/60" />
                    <div className="h-12 w-full rounded-xl bg-slate-100/50" />
                </div>
            </div>
            <div className="space-y-3.5">
                <div className="h-5 w-28 rounded-lg bg-slate-200/80" />
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 md:gap-4">
                    {[0, 1, 2].map((idx) => (
                        <div key={idx} className="bg-white rounded-2xl border border-slate-200/70 p-5 sm:p-6 space-y-3">
                            <div className="h-4 w-28 rounded bg-slate-200/70" />
                            <div className="h-8 w-32 rounded-lg bg-slate-200/90" />
                            <div className="h-3.5 w-40 rounded bg-slate-100" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    )
}

async function CoachDashboardContent({ userId, profile }: { userId: string, profile: any }) {
    const supabase = await createClient()
    const today = new Date()
    const now = today.toISOString()

    // 1. 依存関係のないクエリ（担当生徒一覧＋件数・今後の予定・源泉徴収設定）を最初から並列取得
    const [
        { data: assignedStudents, count: studentCount },
        { data: upcomingSchedulesRaw },
        { data: taxConfig }
    ] = await Promise.all([
        supabase
            .from('student_coaches')
            .select('student_id', { count: 'exact' })
            .eq('coach_id', userId),
        supabase
            .from('lesson_schedules')
            .select(`
                id, title, start_time, end_time, location,
                students ( full_name )
            `)
            .eq('coach_id', userId)
            .gte('start_time', now)
            .order('start_time', { ascending: true })
            .limit(5),
        supabase
            .from('app_configs')
            .select('value')
            .eq('key', `coach_tax:${userId}`)
            .single()
    ])

    const assignedIds = assignedStudents?.map(a => a.student_id) || []

    // 2. レッスンデータ取得（今月・先月のランク計算[各過去3ヶ月]と実績集計に必要な4ヶ月前〜に限定）
    const fourMonthsStart = startOfMonth(subMonths(today, 4))
    let lessonsQuery = supabase
        .from('lessons')
        .select(`
            id, coach_id, student_id, student_name, lesson_date, menu_description,
            price, base_price, base_reward, final_reward_amount, attendance_type,
            lesson_masters ( id, name, unit_price, is_trial ),
            profiles ( full_name, avatar_url, distant_reward_fee ),
            students (
                id, full_name, is_two_person_lesson, is_default_distant_option,
                membership_types!students_membership_type_id_fkey (
                    id,
                    membership_type_lessons (lesson_master_id, reward_price)
                )
            )
        `)
        .gte('lesson_date', fourMonthsStart.toISOString())

    if (assignedIds.length > 0) {
        lessonsQuery = lessonsQuery.or(`coach_id.eq.${userId},student_id.in.(${assignedIds.join(',')})`)
    } else {
        lessonsQuery = lessonsQuery.eq('coach_id', userId)
    }

    const { data: allLessons } = await lessonsQuery
        .order('lesson_date', { ascending: false })

    // DATA PROCESSING AFTER FETCH

    // 2. Calculate Stats for this month and past months
    const isAdmin = profile?.role === 'admin'
    const currentRate = isAdmin ? 1.0 : calculateCoachRate(userId, allLessons as any || [], today, profile?.override_coach_rank)
    const thisMonthStart = startOfMonth(today)
    const thisMonthEnd = endOfMonth(today)

    const thisMonthLessons = allLessons?.filter(l => {
        const d = new Date(l.lesson_date)
        return d >= thisMonthStart && d <= thisMonthEnd
    }) || []

    const thisMonthStats = calculateMonthlyStats(userId, thisMonthLessons as any[], currentRate)

    // Calculate Last Month Stats for KPI Diff
    const lastMonthDate = subMonths(today, 1)
    const lastMonthStart = startOfMonth(lastMonthDate)
    const lastMonthEnd = endOfMonth(lastMonthDate)
    const lastMonthRate = isAdmin ? 1.0 : calculateCoachRate(userId, allLessons as any || [], lastMonthDate, profile?.override_coach_rank)
    const lastMonthLessons = allLessons?.filter(l => {
        const d = new Date(l.lesson_date)
        return d >= lastMonthStart && d <= lastMonthEnd
    }) || []
    const lastMonthStats = calculateMonthlyStats(userId, lastMonthLessons as any[], lastMonthRate)

    const upcomingSchedules = upcomingSchedulesRaw?.map(s => ({
        id: s.id,
        title: s.title || 'レッスン',
        start_time: s.start_time,
        end_time: s.end_time,
        location: s.location,
        // @ts-ignore
        student_name: Array.isArray(s.students) ? s.students[0]?.full_name : s.students?.full_name,
        coach: {
            full_name: profile?.full_name || '名称未設定',
            avatar_url: profile?.avatar_url
        }
    })) || []

    // Calculate Active & New Students
    // Note: activeStudents is now replaced by registered students count (studentCount)
    // const threeMonthsStart = startOfMonth(subMonths(today, 2))
    // const activeStudents = new Set(
    //     allLessons?.filter(l => new Date(l.lesson_date) >= threeMonthsStart)
    //         .map(l => l.student_id)
    // ).size

    // 直近4ヶ月分のデータから今月以前の実施生徒を抽出
    const previousStudents = new Set(
        allLessons?.filter(l => new Date(l.lesson_date) < thisMonthStart)
            .map(l => l.student_id)
    )
    const thisMonthStudentIds = new Set(thisMonthLessons.map(l => l.student_id))

    // 4ヶ月前より前にのみ受講履歴がある復帰生徒を新規と誤判定しないよう、候補生徒のみ軽量クエリで確認
    const candidateNewStudentIds = Array.from(thisMonthStudentIds).filter(
        (id): id is string => Boolean(id) && !previousStudents.has(id)
    )
    if (candidateNewStudentIds.length > 0) {
        let olderLessonsQuery = supabase
            .from('lessons')
            .select('student_id')
            .in('student_id', candidateNewStudentIds)
            .lt('lesson_date', fourMonthsStart.toISOString())

        if (assignedIds.length > 0) {
            olderLessonsQuery = olderLessonsQuery.or(`coach_id.eq.${userId},student_id.in.(${assignedIds.join(',')})`)
        } else {
            olderLessonsQuery = olderLessonsQuery.eq('coach_id', userId)
        }

        const { data: olderLessons } = await olderLessonsQuery
        olderLessons?.forEach(l => {
            if (l.student_id) previousStudents.add(l.student_id)
        })
    }

    let newStudentsCount = 0
    thisMonthStudentIds.forEach(id => {
        if (!previousStudents.has(id)) newStudentsCount++
    })

    // Calculate Lesson Diff
    const lessonDiff = thisMonthStats.lessonCount - lastMonthStats.lessonCount

    // 源泉徴収設定の反映（並列取得済み）
    let taxEnabled = true
    if (taxConfig) {
        try {
            const taxInfo = JSON.parse(taxConfig.value)
            if (taxInfo.enabled === false) taxEnabled = false
        } catch { }
    }

    // 確定までお待ちください の表示はそのままに、源泉徴収分を差し引いた額を計算
    const withholdingTax = taxEnabled ? Math.floor(thisMonthStats.totalReward * 0.1021) : 0
    const netReward = thisMonthStats.totalReward - withholdingTax

    // Recent Lessons for Activity Widget
    const recentLessons = allLessons?.slice(0, 5) || []

    return (
        <div className="space-y-5 md:space-y-8 animate-fade-in-up min-w-0">
            {/* Activity Timeline / Upcoming Schedule */}
            <CoachActivityWidget
                // @ts-ignore
                schedules={upcomingSchedules || []}
                // @ts-ignore
                reports={recentLessons || []}
                coachId={userId}
            />

            {/* News（独立した Suspense でコンテンツ描画をブロックしない） */}
            <Suspense fallback={null}>
                <AnnouncementsWidget />
            </Suspense>

            {/* KPI Cards (Performance Info - Lower Priority) */}
            <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold text-slate-800 mb-3 sm:mb-4 flex items-center gap-2">
                    <DollarSign className="h-5 w-5 text-slate-400 shrink-0" />
                    <span>今月の実績</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 md:gap-4">
                    {/* 報酬合計カード (SchoolHub スカイ調グラデーション) */}
                    <Card className="border-0 shadow-sm bg-gradient-to-br from-sky-500 via-sky-600 to-blue-600 text-white relative overflow-hidden group rounded-2xl">
                        <div className="absolute right-0 top-0 h-full w-24 bg-white/10 -skew-x-12 transform translate-x-12 transition-transform group-hover:translate-x-6" />
                        <CardContent className="p-5 sm:p-6 relative z-10 min-w-0">
                            <p className="text-sky-100 text-xs sm:text-sm font-medium">報酬合計（振込予定額）</p>
                            <h3 className="text-2xl md:text-3xl font-extrabold tracking-tight mt-2 tabular-nums">¥{netReward.toLocaleString()}</h3>
                            <p className="text-xs text-sky-100/90 mt-3.5 sm:mt-4 font-normal leading-relaxed">
                                確定までお待ちください<br className="sm:hidden" />（源泉徴収税引き後）
                            </p>
                        </CardContent>
                        <DollarSign className="absolute right-4 bottom-4 text-white/15 w-24 h-24 -mb-8 -mr-8 pointer-events-none" />
                    </Card>

                    {/* 実施レッスンカード (SchoolHub ペリウィンクル/パープルアクセント) */}
                    <Card className="group hover:shadow-md transition-all duration-200 border border-slate-200/80 bg-white rounded-2xl shadow-xs overflow-hidden">
                        <CardContent className="p-5 sm:p-6">
                            <div className="flex justify-between items-start gap-3">
                                <div className="min-w-0 flex-1">
                                    <p className="text-xs sm:text-sm font-medium text-slate-500">実施レッスン</p>
                                    <h3 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight mt-2 tabular-nums">{thisMonthStats.lessonCount}</h3>
                                </div>
                                <div className="p-2.5 bg-indigo-50 rounded-xl text-indigo-600 group-hover:bg-indigo-100 transition-colors shadow-2xs shrink-0">
                                    <CalendarIcon className="w-5 h-5" />
                                </div>
                            </div>
                            <div className="mt-3.5 sm:mt-4 flex flex-wrap items-center gap-2 text-sm">
                                <span className={`${lessonDiff >= 0 ? 'text-emerald-600 font-bold' : 'text-rose-500 font-bold'} text-xs px-2 py-0.5 rounded-md tabular-nums whitespace-nowrap shrink-0 ${lessonDiff >= 0 ? 'bg-emerald-50 border border-emerald-200/80' : 'bg-rose-50 border border-rose-200/80'}`}>
                                    {lessonDiff >= 0 ? '+' : ''}{lessonDiff}
                                </span>
                                <span className="text-slate-400 text-xs">前月比</span>
                            </div>
                        </CardContent>
                    </Card>

                    {/* 生徒数カード (SchoolHub スカイアクセント) */}
                    <Link href="/students" className="block group min-w-0">
                        <Card className="h-full hover:shadow-md transition-all duration-200 border border-slate-200/80 bg-white rounded-2xl shadow-xs cursor-pointer relative overflow-hidden">
                            <div className="absolute top-0 right-0 p-3 opacity-0 group-hover:opacity-100 transition-opacity">
                                <div className="bg-slate-100 rounded-full p-1 text-slate-400">
                                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
                                </div>
                            </div>
                            <CardContent className="p-5 sm:p-6">
                                <div className="flex justify-between items-start gap-3">
                                    <div className="min-w-0 flex-1">
                                        <p className="text-xs sm:text-sm font-medium text-slate-500">生徒数</p>
                                        <h3 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight mt-2 tabular-nums">{studentCount || 0}</h3>
                                    </div>
                                    <div className="p-2.5 bg-sky-50 rounded-xl text-sky-600 group-hover:bg-sky-100 transition-colors shadow-2xs shrink-0">
                                        <Users className="w-5 h-5" />
                                    </div>
                                </div>
                                <div className="mt-3.5 sm:mt-4 flex flex-wrap items-center gap-2 text-sm">
                                    {newStudentsCount > 0 && (
                                        <span className="text-emerald-700 font-bold bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md text-xs shadow-2xs tabular-nums whitespace-nowrap shrink-0">
                                            +{newStudentsCount} 新規
                                        </span>
                                    )}
                                    <span className="text-slate-400 text-xs text-right ml-auto">登録生徒</span>
                                </div>
                            </CardContent>
                        </Card>
                    </Link>
                </div>

            </div>
        </div>
    )
}
