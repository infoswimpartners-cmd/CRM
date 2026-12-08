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
import { CoachKpiCards } from '@/components/dashboard/CoachKpiCards'
import { CoachDashboardWorkspace } from '@/components/dashboard/CoachDashboardWorkspace'

export const dynamic = 'force-dynamic'

import { Suspense, cache } from 'react'

export default async function CoachDashboard() {
    const { user, profile } = await getCachedProfile()

    if (!user) {
        redirect('/login')
    }

    return (
        <div className="space-y-3 sm:space-y-4 md:space-y-6 animate-fade-in-up pb-6 md:pb-10 min-w-0 overflow-x-clip">
            {/* Manual Banner (スリム1行バー) */}
            <ManualBanner />

            {/* Bank Info Alert Banner（メイン描画をブロックしないよう Suspense 化） */}
            <Suspense fallback={null}>
                <BankAlertBanner userId={user.id} />
            </Suspense>

            {/* 今月の実績 KPI（モバイルは報酬全幅＋2列コンパクトグリッド） */}
            <Suspense fallback={<CoachKpiSkeleton />}>
                <CoachKpiSection
                    userId={user.id}
                    role={profile?.role}
                    overrideCoachRank={profile?.override_coach_rank}
                    fullName={profile?.full_name}
                    avatarUrl={profile?.avatar_url}
                />
            </Suspense>

            {/* メインエリア：モバイルは Sticky 3タブ切替、PCは2カラム構成 */}
            <CoachDashboardWorkspace
                todaySlot={
                    <Suspense fallback={<TodayScheduleSkeleton />}>
                        <TodayScheduleWidget coachId={user.id} />
                    </Suspense>
                }
                activitySlot={
                    <Suspense fallback={<CoachActivitySkeleton />}>
                        <CoachActivitySection
                            userId={user.id}
                            role={profile?.role}
                            overrideCoachRank={profile?.override_coach_rank}
                            fullName={profile?.full_name}
                            avatarUrl={profile?.avatar_url}
                        />
                    </Suspense>
                }
                announcementsSlot={
                    <Suspense fallback={<AnnouncementsSkeleton />}>
                        <AnnouncementsWidget />
                    </Suspense>
                }
            />
        </div>
    )
}

function CoachKpiSkeleton() {
    return (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 md:gap-4 animate-pulse">
            <div className="col-span-2 md:col-span-1 h-[62px] md:h-[136px] rounded-2xl bg-sky-100/80" />
            <div className="h-[88px] md:h-[136px] rounded-2xl bg-white border border-slate-200/70 p-3.5" />
            <div className="h-[88px] md:h-[136px] rounded-2xl bg-white border border-slate-200/70 p-3.5" />
        </div>
    )
}

function TodayScheduleSkeleton() {
    return (
        <div className="bg-white rounded-2xl md:rounded-3xl border border-slate-200/70 p-4 sm:p-5 animate-pulse space-y-3">
            <div className="flex items-center justify-between gap-3">
                <div className="h-5 w-36 rounded-lg bg-slate-200/80" />
                <div className="h-6 w-20 rounded-full bg-sky-100/80" />
            </div>
            <div className="space-y-2">
                <div className="h-14 w-full rounded-xl bg-slate-100/80" />
                <div className="h-14 w-full rounded-xl bg-slate-100/60" />
            </div>
        </div>
    )
}

function CoachActivitySkeleton() {
    return (
        <div className="bg-white rounded-2xl md:rounded-3xl border border-slate-200/70 p-4 sm:p-5 animate-pulse space-y-3">
            <div className="h-10 w-full sm:w-64 rounded-xl bg-slate-100" />
            <div className="space-y-2.5">
                <div className="h-14 w-full rounded-2xl bg-slate-100/80" />
                <div className="h-14 w-full rounded-2xl bg-slate-100/60" />
                <div className="h-14 w-full rounded-2xl bg-slate-100/50" />
            </div>
        </div>
    )
}

function AnnouncementsSkeleton() {
    return (
        <div className="bg-white rounded-2xl md:rounded-3xl border border-slate-200/70 p-4 sm:p-5 animate-pulse space-y-3">
            <div className="h-5 w-40 rounded-lg bg-slate-200/80" />
            <div className="space-y-2">
                <div className="h-14 w-full rounded-xl bg-slate-100/80" />
                <div className="h-14 w-full rounded-xl bg-slate-100/60" />
            </div>
        </div>
    )
}

const getCoachDashboardData = cache(async (
    userId: string,
    role?: string | null,
    overrideCoachRank?: number | null,
    fullName?: string | null,
    avatarUrl?: string | null
) => {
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
    const isAdmin = role === 'admin'
    const currentRate = isAdmin ? 1.0 : calculateCoachRate(userId, allLessons as any || [], today, overrideCoachRank)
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
    const lastMonthRate = isAdmin ? 1.0 : calculateCoachRate(userId, allLessons as any || [], lastMonthDate, overrideCoachRank)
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
            full_name: fullName || '名称未設定',
            avatar_url: avatarUrl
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

    return {
        netReward,
        lessonCount: thisMonthStats.lessonCount,
        lessonDiff,
        studentCount: studentCount || 0,
        newStudentsCount,
        upcomingSchedules,
        recentLessons,
    }
})

async function CoachKpiSection({
    userId,
    role,
    overrideCoachRank,
    fullName,
    avatarUrl,
}: {
    userId: string
    role?: string | null
    overrideCoachRank?: number | null
    fullName?: string | null
    avatarUrl?: string | null
}) {
    const data = await getCoachDashboardData(userId, role, overrideCoachRank, fullName, avatarUrl)

    return (
        <CoachKpiCards
            netReward={data.netReward}
            lessonCount={data.lessonCount}
            lessonDiff={data.lessonDiff}
            studentCount={data.studentCount}
            newStudentsCount={data.newStudentsCount}
        />
    )
}

async function CoachActivitySection({
    userId,
    role,
    overrideCoachRank,
    fullName,
    avatarUrl,
}: {
    userId: string
    role?: string | null
    overrideCoachRank?: number | null
    fullName?: string | null
    avatarUrl?: string | null
}) {
    const data = await getCoachDashboardData(userId, role, overrideCoachRank, fullName, avatarUrl)

    return (
        <CoachActivityWidget
            // @ts-ignore
            schedules={data.upcomingSchedules || []}
            // @ts-ignore
            reports={data.recentLessons || []}
            coachId={userId}
        />
    )
}
