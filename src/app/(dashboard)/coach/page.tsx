import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PlusCircle, History, User, Calendar as CalendarIcon, DollarSign, Users, Waves, FileText } from 'lucide-react'

import { createClient } from '@/lib/supabase/server'
import { getCachedProfile } from '@/lib/auth-cache'
import { redirect } from 'next/navigation'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'

import { CoachActivityWidget } from '@/components/dashboard/CoachActivityWidget'
import { calculateCoachRate, calculateMonthlyStats, type LessonData } from '@/lib/reward-system'
import { type RecentReport } from '@/components/admin/RecentReportsWidget'
import { ManualBanner } from '@/components/dashboard/ManualBanner'
import { BankAlertBanner } from '@/components/dashboard/BankAlertBanner'
import { GoogleChatInviteBanner } from '@/components/dashboard/GoogleChatInviteBanner'
import { AnnouncementsWidget } from '@/components/dashboard/AnnouncementsWidget'
import { TodayScheduleWidget } from '@/components/dashboard/TodayScheduleWidget'
import { CoachKpiCards } from '@/components/dashboard/CoachKpiCards'
import { CoachDashboardWorkspace } from '@/components/dashboard/CoachDashboardWorkspace'
import { CoachLeadsOverviewWidget } from '@/components/dashboard/CoachLeadsOverviewWidget'
import { SectionErrorBoundary } from '@/components/dashboard/SectionErrorBoundary'
import { getCoachLeadsData } from '@/lib/coach-leads'

export const dynamic = 'force-dynamic'

import { Suspense, cache } from 'react'

/** JST（UTC+9h）基準で指定年月の開始・終了UTC時刻とランク計算用基準日を算出する */
function getJstMonthBounds(year: number, monthIndex: number) {
    const jstOffsetMs = 9 * 60 * 60 * 1000
    const startUtc = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0) - jstOffsetMs)
    const nextMonthStartUtc = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0) - jstOffsetMs)
    const endUtc = new Date(nextMonthStartUtc.getTime() - 1)
    const referenceDate = new Date(Date.UTC(year, monthIndex, 15, 0, 0, 0, 0))
    return { startUtc, endUtc, referenceDate }
}

/** JST（UTC+9h）基準で当月キー（YYYY-MM）を算出する */
function getJstMonthKey(): string {
    const nowJst = new Date(Date.now() + 9 * 60 * 60 * 1000)
    const year = nowJst.getUTCFullYear()
    const month = String(nowJst.getUTCMonth() + 1).padStart(2, '0')
    return `${year}-${month}`
}

export default async function CoachDashboard() {
    const { user, profile } = await getCachedProfile()

    if (!user) {
        redirect('/login')
    }

    const currentMonthKey = getJstMonthKey()

    return (
        <div className="space-y-3 sm:space-y-4 md:space-y-6 animate-fade-in-up pb-6 md:pb-10 min-w-0 overflow-x-clip">
            {/* Manual Banner (スリム1行バー) */}
            <ManualBanner />

            {/* Google Chat 未参加コーチ向け参加導線バナー（参加リンク登録済＆未参加時のみ表示） */}
            <SectionErrorBoundary sectionTitle="Google Chatスペース参加">
                <Suspense fallback={null}>
                    <GoogleChatInviteBanner userId={user.id} />
                </Suspense>
            </SectionErrorBoundary>

            {/* Bank Info Alert Banner（メイン描画をブロックしないよう Suspense 化） */}
            <SectionErrorBoundary sectionTitle="振込先口座の確認">
                <Suspense fallback={null}>
                    <BankAlertBanner userId={user.id} />
                </Suspense>
            </SectionErrorBoundary>

            {/* 今月の実績 KPI（モバイルは報酬全幅＋2列コンパクトグリッド） */}
            <SectionErrorBoundary sectionTitle="今月の実績">
                <Suspense fallback={<CoachKpiSkeleton />}>
                    <CoachKpiSection
                        userId={user.id}
                        role={profile?.role}
                        overrideCoachRank={profile?.override_coach_rank}
                        fullName={profile?.full_name}
                        avatarUrl={profile?.avatar_url}
                        currentMonthKey={currentMonthKey}
                    />
                </Suspense>
            </SectionErrorBoundary>

            {/* メインエリア：モバイルは Sticky 4タブ切替、PCは2カラム構成 */}
            <CoachDashboardWorkspace
                todaySlot={
                    <SectionErrorBoundary sectionTitle="本日のスケジュール">
                        <Suspense fallback={<TodayScheduleSkeleton />}>
                            <TodayScheduleWidget coachId={user.id} />
                        </Suspense>
                    </SectionErrorBoundary>
                }
                leadsSlot={
                    <SectionErrorBoundary sectionTitle="案件・体験対応">
                        <Suspense fallback={<CoachLeadsSkeleton />}>
                            <CoachLeadsSection userId={user.id} />
                        </Suspense>
                    </SectionErrorBoundary>
                }
                activitySlot={
                    <SectionErrorBoundary sectionTitle="今後の予定・最新のメモ">
                        <Suspense fallback={<CoachActivitySkeleton />}>
                            <CoachActivitySection
                                userId={user.id}
                                role={profile?.role}
                                overrideCoachRank={profile?.override_coach_rank}
                                fullName={profile?.full_name}
                                avatarUrl={profile?.avatar_url}
                            />
                        </Suspense>
                    </SectionErrorBoundary>
                }
                announcementsSlot={
                    <SectionErrorBoundary sectionTitle="事務局からのお知らせ">
                        <Suspense fallback={<AnnouncementsSkeleton />}>
                            <AnnouncementsWidget />
                        </Suspense>
                    </SectionErrorBoundary>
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
    // 空状態の1行バー（高さ約74px）に近づけてCLSを抑制
    return (
        <div className="bg-white rounded-2xl md:rounded-3xl border border-slate-200/70 p-4 sm:p-5 animate-pulse flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-sky-100/80 shrink-0" />
                <div className="space-y-1.5 flex-1 max-w-[200px]">
                    <div className="h-4 w-3/4 rounded-md bg-slate-200/80" />
                    <div className="h-3 w-1/2 rounded-md bg-slate-100" />
                </div>
            </div>
            <div className="h-11 w-24 rounded-xl bg-sky-100/70 shrink-0" />
        </div>
    )
}

function CoachLeadsSkeleton() {
    return (
        <div className="bg-white rounded-2xl md:rounded-3xl border border-slate-200/70 p-4 sm:p-5 animate-pulse space-y-3">
            <div className="flex items-center justify-between gap-2">
                <div className="h-5 w-36 rounded-lg bg-amber-100/80" />
                <div className="h-5 w-16 rounded-full bg-amber-100/60" />
            </div>
            <div className="h-11 w-full rounded-xl bg-slate-100" />
            <div className="space-y-2">
                <div className="h-20 w-full rounded-2xl bg-slate-100/80" />
                <div className="h-20 w-full rounded-2xl bg-slate-100/60" />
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
    const now = new Date().toISOString()
    const nowJst = new Date(Date.now() + 9 * 60 * 60 * 1000)
    const jstYear = nowJst.getUTCFullYear()
    const jstMonth = nowJst.getUTCMonth()

    const { startUtc: thisMonthStart, endUtc: thisMonthEnd, referenceDate: thisMonthRef } =
        getJstMonthBounds(jstYear, jstMonth)
    const { startUtc: lastMonthStart, endUtc: lastMonthEnd, referenceDate: lastMonthRef } =
        getJstMonthBounds(jstYear, jstMonth - 1)
    const { startUtc: fourMonthsStart } = getJstMonthBounds(jstYear, jstMonth - 4)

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
                student_id, coach_id, notes, status, attendance_type,
                students (
                    id,
                    full_name,
                    second_student_name,
                    is_default_distant_option,
                    default_transport_option_fee
                )
            `)
            .eq('coach_id', userId)
            .not('student_id', 'is', null)
            .gte('start_time', now)
            .order('start_time', { ascending: true })
            .limit(5),
        supabase
            .from('app_configs')
            .select('value')
            .eq('key', `coach_tax:${userId}`)
            .maybeSingle()
    ])

    const assignedIds = assignedStudents?.map(a => a.student_id) || []

    // 2. レッスンデータ取得（今月・先月のランク計算[各過去3ヶ月]と実績集計に必要なJST 4ヶ月前〜に限定）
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

    // 2. Calculate Stats for this month and past months (すべてJST月境界で統一)
    const isAdmin = role === 'admin'
    const typedLessons = (allLessons ?? []) as unknown as LessonData[]
    const currentRate = isAdmin ? 1.0 : calculateCoachRate(userId, typedLessons, thisMonthRef, overrideCoachRank)

    const thisMonthLessons = typedLessons.filter(l => {
        const d = new Date(l.lesson_date)
        return d >= thisMonthStart && d <= thisMonthEnd
    })

    const thisMonthStats = calculateMonthlyStats(userId, thisMonthLessons, currentRate)

    // Calculate Last Month Stats for KPI Diff
    const lastMonthRate = isAdmin ? 1.0 : calculateCoachRate(userId, typedLessons, lastMonthRef, overrideCoachRank)
    const lastMonthLessons = typedLessons.filter(l => {
        const d = new Date(l.lesson_date)
        return d >= lastMonthStart && d <= lastMonthEnd
    })
    const lastMonthStats = calculateMonthlyStats(userId, lastMonthLessons, lastMonthRate)

    const upcomingSchedules = upcomingSchedulesRaw?.map(s => {
        const studentObj = Array.isArray(s.students) ? s.students[0] : s.students
        const displayStudentName = studentObj?.second_student_name
            ? s.attendance_type === 'student2'
                ? studentObj.second_student_name
                : s.attendance_type === 'student1'
                ? studentObj.full_name
                : `${studentObj.full_name} & ${studentObj.second_student_name}`
            : studentObj?.full_name

        return {
            id: s.id,
            title: s.title || 'レッスン',
            start_time: s.start_time,
            end_time: s.end_time,
            location: s.location,
            student_id: s.student_id || studentObj?.id,
            coach_id: s.coach_id,
            notes: s.notes,
            status: s.status,
            attendance_type: s.attendance_type,
            student: studentObj || undefined,
            students: studentObj || undefined,
            student_name: displayStudentName,
            coach: {
                full_name: fullName || '名称未設定',
                avatar_url: avatarUrl
            }
        }
    }) || []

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
    const recentLessons: RecentReport[] = (allLessons?.slice(0, 5) || []).map((r) => {
        const profileObj = Array.isArray(r.profiles) ? r.profiles[0] ?? null : r.profiles ?? null
        return {
            id: r.id,
            coach_id: r.coach_id,
            lesson_date: r.lesson_date,
            student_name: r.student_name,
            menu_description: r.menu_description,
            profiles: profileObj ? { full_name: profileObj.full_name ?? null, avatar_url: profileObj.avatar_url ?? null } : null,
        }
    })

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
    currentMonthKey,
}: {
    userId: string
    role?: string | null
    overrideCoachRank?: number | null
    fullName?: string | null
    avatarUrl?: string | null
    currentMonthKey: string
}) {
    const data = await getCoachDashboardData(userId, role, overrideCoachRank, fullName, avatarUrl)

    return (
        <CoachKpiCards
            netReward={data.netReward}
            lessonCount={data.lessonCount}
            lessonDiff={data.lessonDiff}
            studentCount={data.studentCount}
            newStudentsCount={data.newStudentsCount}
            currentMonthKey={currentMonthKey}
        />
    )
}

async function CoachLeadsSection({ userId }: { userId: string }) {
    const leadsData = await getCoachLeadsData(userId)

    return <CoachLeadsOverviewWidget data={leadsData} />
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
            schedules={data.upcomingSchedules || []}
            reports={data.recentLessons || []}
            coachId={userId}
        />
    )
}
