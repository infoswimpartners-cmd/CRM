import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedProfile } from '@/lib/auth-cache'
import {
    getCachedCoaches,
    getCachedLessonMasters,
    getCachedStudentStatuses,
} from '@/lib/master-cache'
import { notFound } from 'next/navigation'
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { StudentChart } from '@/components/customers/StudentChart'
import { StudentCounseling } from '@/components/customers/StudentCounseling'
import { StudentLessonHistory } from '@/components/customers/StudentLessonHistory'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { ChevronLeft } from 'lucide-react'
import { StudentCoachAssigner } from '@/components/admin/StudentCoachAssigner'
import { CoachChangeButton } from '@/components/admin/CoachChangeButton'
import { StudentStatusSelect } from '@/components/admin/StudentStatusSelect'
import { TrialConfirmButton } from '@/components/admin/TrialConfirmButton'
import { StripeManagerSection, StripeManagerSkeleton } from '@/components/customers/StripeManagerSection'
import { Badge } from '@/components/ui/badge'
import { Landmark, Users, MessageCircle, Calendar, Ticket, Cake, User2 } from 'lucide-react'
import { UnlinkLineButton } from '@/components/admin/UnlinkLineButton'
import { StudentAccountLinker } from '@/components/admin/StudentAccountLinker'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { calculateAge, cn } from '@/lib/utils'
import { StudentCoachCardContainer } from '@/components/customers/StudentCoachCardContainer'
import { StudentScheduleButton } from '@/components/students/StudentScheduleButton'
import { StudentScheduleSection } from '@/components/customers/StudentScheduleSection'
import { StudentMembershipAssigner } from '@/components/admin/StudentMembershipAssigner'
import { checkStudentLessonStatus } from '@/actions/lesson_schedule'
import { UsageStatusCard } from '@/components/customers/UsageStatusCard'
import MembershipChangeRequestApproval from '@/components/admin/MembershipChangeRequestApproval'
import { StudentLeaveCard } from '@/components/customers/StudentLeaveCard'
import { getStudentLeaveSetting } from '@/actions/leave'
import { StudentWithdrawalCard } from '@/components/customers/StudentWithdrawalCard'
import { getStudentWithdrawalSetting } from '@/actions/withdrawal'

export const dynamic = 'force-dynamic'

export default async function StudentDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const supabase = await createClient()

    // 1. 生徒情報とキャッシュ済みプロフィールを並列取得（DashboardLayoutとリクエスト内共有）
    const [studentRes, profileRes] = await Promise.all([
        supabase
            .from('students')
            .select(`
                *,
                membership_types:membership_types!students_membership_type_id_fkey (
                    name
                )
            `)
            .eq('id', id)
            .single(),
        getCachedProfile()
    ])

    const student = studentRes.data
    const isAdmin = profileRes.profile?.role === 'admin'

    if (!student) {
        notFound()
    }

    const supabaseAdmin = createAdminClient()

    // 2. 関連データを並列取得（外部Stripe API呼び出しはStripeManagerSectionへSuspense分離、マスタ類はサーバーキャッシュ利用）
    const [
        lessonsRes,
        statusRes,
        cachedCoaches,
        cachedLessonMasters,
        cachedStudentStatuses,
        assignedCoachesRes,
        schedulesRes,
        changeRequestRes,
        leaveSettingRes,
        withdrawalSettingRes
    ] = await Promise.all([
        // Fetch Lesson History via RPC (Bypasses RLS)
        supabase.rpc('get_student_lesson_history_public', {
            p_student_id: student.id
        }),
        // Fetch Usage Status for Current Month
        checkStudentLessonStatus(student.id, new Date().toISOString()),
        // コーチ一覧をサーバーキャッシュから取得
        getCachedCoaches(),
        // レッスンマスタをサーバーキャッシュから取得
        getCachedLessonMasters(),
        // 顧客ステータスマスタをサーバーキャッシュから取得
        getCachedStudentStatuses(),
        // Fetch All Assigned Coaches
        supabase.from('student_coaches').select(`
            role,
            coach_id,
            option_reward_fee,
            option_reward_note,
            profiles (
                id,
                full_name,
                avatar_url
            )
        `).eq('student_id', student.id),
        // Fetch Student Schedules (予定一覧)
        supabaseAdmin.from('lesson_schedules').select(`
            id,
            title,
            start_time,
            end_time,
            location,
            status:billing_status,
            notes,
            student_id,
            coach_id,
            profiles (
                full_name
            )
        `).eq('student_id', student.id).order('start_time', { ascending: false }).limit(100),
        // Fetch Membership Change Request
        supabase
            .from('membership_change_requests')
            .select('*, requested:membership_types!requested_membership_type_id(name)')
            .eq('student_id', student.id)
            .eq('status', 'pending')
            .limit(1),
        // Fetch Student Leave Setting
        getStudentLeaveSetting(student.id),
        // Fetch Student Withdrawal Setting
        getStudentWithdrawalSetting(student.id)
    ])

    const lessons = lessonsRes.data
    const lessonsError = lessonsRes.error
    if (lessonsError) {
        console.error('Error fetching student lesson history via RPC:', lessonsError.message, lessonsError)
    }

    const usageData = statusRes.success ? statusRes : null
    const coaches = cachedCoaches.map((c) => ({
        id: c.id,
        full_name: c.full_name || '名称未設定',
        avatar_url: c.avatar_url,
    }))
    const trialMasters = cachedLessonMasters
        .filter((m) => m.is_trial && m.active)
        .map((m) => ({
            id: m.id,
            name: m.name,
            unit_price: m.unit_price,
            pair_unit_price: m.pair_unit_price ?? null,
            email_template_id: m.email_template_id ?? null,
        }))
    const studentStatusMasters = cachedStudentStatuses
    const assignedCoaches = assignedCoachesRes.data
    const schedules = schedulesRes.data
    const rawChangeRequest = changeRequestRes.data && changeRequestRes.data.length > 0 ? changeRequestRes.data[0] : null
    // すでに新プランへ変更済みの変更申請バナーは表示しない（履歴レコード自体はDBに保持）
    const changeRequest = rawChangeRequest &&
        rawChangeRequest.request_type === 'change_plan' &&
        rawChangeRequest.requested_membership_type_id &&
        rawChangeRequest.requested_membership_type_id === student.membership_type_id
        ? null
        : rawChangeRequest
    const currentMembershipName = Array.isArray(student.membership_types)
        ? student.membership_types[0]?.name
        : (student.membership_types as { name?: string } | null)?.name
    const leaveSetting = leaveSettingRes
    const withdrawalSetting = withdrawalSettingRes

    // 担当コーチ情報のフォールバック：student_coachesテーブルが空でstudents.coach_idがある場合
    let finalAssignedCoaches: any[] = assignedCoaches || []
    if (finalAssignedCoaches.length === 0 && student.coach_id) {
        const primaryCoach = (coaches || []).find(c => c.id === student.coach_id)
        if (primaryCoach) {
            finalAssignedCoaches = [{
                role: 'main',
                coach_id: primaryCoach.id,
                option_reward_fee: 0,
                option_reward_note: null,
                profiles: primaryCoach
            }]
        }
    }

    const statusLabels: Record<string, string> = {}
    const statusColors: Record<string, string> = {}
    studentStatusMasters?.forEach((s) => {
        statusLabels[s.id] = s.name
        statusColors[s.id] = s.color_class
    })

    // プロフィール名をフラット化
    const formattedSchedules = (schedules || []).map((s: any) => ({
        ...s,
        coach_full_name: Array.isArray(s.profiles) ? s.profiles[0]?.full_name : s.profiles?.full_name,
    }))

    return (
        <div className="space-y-6">
            <div className="flex justify-between items-center">
                <Button variant="ghost" className="pl-0 gap-2" asChild>
                    <Link href="/customers">
                        <ChevronLeft className="h-4 w-4" /> 生徒一覧に戻る
                    </Link>
                </Button>
                {isAdmin && (
                    <div className="flex items-center gap-2">
                        <StudentScheduleButton studentId={student.id} />
                        <TrialConfirmButton
                            studentId={student.id}
                            studentName={student.full_name}
                            coaches={coaches || []}
                            assignedCoachId={student.coach_id}
                            trialMasters={trialMasters || []}
                            isPair={!!student.apply_pair_pricing}
                        />
                        <Button variant="outline" asChild>
                            <Link href={`/customers/${student.id}/edit`}>
                                編集
                            </Link>
                        </Button>
                    </div>
                )}
            </div>

            {/* プラン変更申請バナー (管理者のみ) */}
            {isAdmin && changeRequest && (
                <MembershipChangeRequestApproval 
                    request={{
                        ...changeRequest,
                        student_lock_until: student.membership_lock_until
                    }} 
                />
            )}

            {/* Main Content Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

                {/* Left Column: Basic Info & 2nd Student */}
                <div className="lg:col-span-2 space-y-6">
                    {/* Header Section */}
                    <div>
                        <div className="flex items-center gap-3 mb-2">
                            <span className="text-sm font-mono text-gray-500 bg-gray-100 px-2 py-0.5 rounded">ID: {student.student_number || '未設定'}</span>
                            {isAdmin ? (
                                <StudentStatusSelect
                                    studentId={student.id}
                                    currentStatus={student.status || 'trial_pending'}
                                />
                            ) : (
                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statusLabels[student.status || 'trial_pending'] ? statusColors[student.status || 'trial_pending'] : 'bg-gray-100 text-gray-800'}`}>
                                    {statusLabels[student.status || 'trial_pending'] || '不明'}
                                </span>
                            )}
                            {/* Membership Type Badge */}
                            <Badge variant="outline" className="border-indigo-200 text-indigo-700 bg-indigo-50/50">
                                {currentMembershipName || '会員種別: 未選択'}
                            </Badge>
                            {student.status === 'trial_billed' && (
                                <span className="text-xs font-semibold text-blue-600 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                                    体験日程確定 & 請求送信済み
                                </span>
                            )}
                            {student.status === 'trial_confirmed' && (
                                <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                                    体験代金決済完了・実施確定
                                </span>
                            )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-2">
                            {/* 1人目の情報ブロック */}
                            <div className="space-y-4">
                                <div>
                                    <h1 className="text-3xl font-bold tracking-tight text-slate-900">
                                        {student.full_name}
                                    </h1>
                                    <p className="text-sm text-slate-500 font-medium mt-1">
                                        {student.full_name_kana}
                                    </p>
                                </div>
                                <div className="flex items-center gap-3 text-sm p-3 bg-slate-50/80 rounded-2xl border border-slate-100/50 w-full shadow-sm">
                                    <Badge variant="outline" className="bg-white text-slate-500 border-slate-200 font-bold px-2.5 py-0.5 shadow-sm">1人目</Badge>
                                    <div className="flex items-center gap-3">
                                        {student.gender && (
                                            <span className="flex items-center gap-1.5 text-slate-700 font-semibold">
                                                <User2 className="h-4 w-4 text-slate-400" />
                                                {student.gender}
                                            </span>
                                        )}
                                        {student.birth_date && (
                                            <span className="flex items-center gap-1.5 text-slate-700 font-semibold border-l border-slate-200 pl-3">
                                                <Cake className="h-4 w-4 text-slate-400" />
                                                {new Date(student.birth_date).toLocaleDateString('ja-JP')}
                                                <span className="text-slate-400 font-normal ml-0.5">({calculateAge(new Date(student.birth_date))}歳)</span>
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>
                            
                            {/* 2人目の情報ブロック (存在する場合のみ) */}
                            {student.second_student_name && (
                                <div className="space-y-4">
                                    <div>
                                        <h1 className="text-3xl font-bold tracking-tight text-slate-900">
                                            {student.second_student_name}
                                        </h1>
                                        <p className="text-sm text-slate-500 font-medium mt-1">
                                            {student.second_student_name_kana || '-'}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-3 text-sm p-3 bg-blue-50/30 rounded-2xl border border-blue-100/30 w-full shadow-sm">
                                        <Badge variant="outline" className="bg-white text-blue-600 border-blue-100 font-bold px-2.5 py-0.5 shadow-sm">2人目</Badge>
                                        <div className="flex items-center gap-3">
                                            <span className="flex items-center gap-1.5 text-slate-700 font-semibold">
                                                <User2 className="h-4 w-4 text-blue-300" />
                                                {student.second_student_gender || '性別未設定'}
                                            </span>
                                            {student.second_student_birth_date && (
                                                <span className="flex items-center gap-1.5 text-slate-700 font-semibold border-l border-slate-200 pl-3">
                                                    <Cake className="h-4 w-4 text-blue-300" />
                                                    {new Date(student.second_student_birth_date).toLocaleDateString('ja-JP')}
                                                    <span className="text-slate-400 font-normal ml-0.5">({calculateAge(new Date(student.second_student_birth_date))}歳)</span>
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Contact & Basic Info Card */}
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base font-bold flex items-center gap-2">
                                基本情報・連絡先
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="grid sm:grid-cols-2 gap-4">
                            <div>
                                <Label className="text-xs text-slate-500">メールアドレス</Label>
                                <div className="font-medium">{isAdmin ? (student.contact_email || '-') : '***'}</div>
                            </div>
                            <div>
                                <Label className="text-xs text-slate-500">電話番号</Label>
                                <div className="font-medium">{isAdmin ? (student.contact_phone || '-') : '***'}</div>
                            </div>
                            <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                                <Label className="text-xs text-slate-500 mb-1 flex items-center gap-1"><MessageCircle className="h-3.5 w-3.5 text-emerald-500" />LINE連携状況</Label>
                                {student.line_user_id ? (
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-emerald-50 border border-emerald-100 rounded-lg mt-1">
                                        <div>
                                            <div className="font-bold text-emerald-800 text-sm">連携済み</div>
                                            {isAdmin && (
                                                <div className="text-xs text-emerald-600 font-mono hidden sm:block">
                                                    ID: {student.line_user_id.slice(0, 10)}...
                                                </div>
                                            )}
                                        </div>
                                        {isAdmin && (
                                            <div className="w-full sm:w-auto">
                                                <UnlinkLineButton studentId={student.id} />
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="text-sm text-slate-500 italic p-2 bg-slate-50 rounded mt-1 border border-slate-100">
                                        未連携
                                    </div>
                                )}
                            </div>

                            {/* システムアカウント連携 (手動) */}
                            {isAdmin && (
                                <div className="sm:col-span-2 mt-2">
                                    <StudentAccountLinker 
                                        studentId={student.id}
                                        currentAuthUserId={student.auth_user_id}
                                        studentEmail={student.contact_email}
                                    />
                                </div>
                            )}

                            {student.notes && (
                                <div className="sm:col-span-2 mt-2 pt-2 border-t border-slate-100">
                                    <Label className="text-xs text-slate-500">備考</Label>
                                    <div className="text-sm text-gray-700 whitespace-pre-wrap">{student.notes}</div>
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    {/* 2nd Student Card (Conditional) */}
                    {student.second_student_name && (
                        <Card className="border-blue-100 bg-blue-50/20">
                            <CardHeader className="pb-3">
                                <CardTitle className="text-base font-bold flex items-center gap-2 text-blue-800">
                                    <Users className="h-4 w-4" /> 2人目の生徒情報
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="grid sm:grid-cols-2 gap-4">
                                <div>
                                    <Label className="text-xs text-slate-500">氏名</Label>
                                    <div className="font-medium text-lg">{student.second_student_name}</div>
                                    <div className="text-xs text-gray-500">{student.second_student_name_kana}</div>
                                </div>
                                <div className="space-y-1">
                                    <div>
                                        <Label className="text-xs text-slate-500">性別</Label>
                                        <div className="text-sm">{student.second_student_gender || '-'}</div>
                                    </div>
                                    <div>
                                        <Label className="text-xs text-slate-500">生年月日</Label>
                                        <div className="text-sm">
                                            {student.second_student_birth_date
                                                ? `${new Date(student.second_student_birth_date).toLocaleDateString('ja-JP')} (${calculateAge(new Date(student.second_student_birth_date))}歳)`
                                                : '-'}
                                        </div>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    )}
                </div>

                {/* Right Column: Contract & Assignment */}
                <div className="space-y-6">
                    {/* Coach Assignment Card */}
                    <StudentCoachCardContainer
                        studentId={student.id}
                        initialAssignedCoaches={finalAssignedCoaches}
                        coaches={coaches || []}
                        isAdmin={isAdmin}
                    />

                    {/* Student Leave Card (休会管理) */}
                    <StudentLeaveCard
                        studentId={student.id}
                        studentName={student.full_name}
                        initialSetting={leaveSetting}
                        currentStatus={student.status || ''}
                        hasStripeSubscription={!!student.stripe_subscription_id}
                        isAdmin={isAdmin}
                    />

                    {/* Student Withdrawal Card (退会管理・再開リマインド) */}
                    <StudentWithdrawalCard
                        studentId={student.id}
                        studentName={student.full_name}
                        initialSetting={withdrawalSetting}
                        currentStatus={student.status || ''}
                        hasStripeSubscription={!!student.stripe_subscription_id}
                        isAdmin={isAdmin}
                    />

                    {/* Contract & Payment Card */}
                    <Card>
                        <CardHeader className="pb-3">
                            <CardTitle className="text-base font-bold flex items-center gap-2">
                                <Landmark className="h-4 w-4" /> 契約・支払い情報
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div>
                                <Label className="text-xs text-slate-500">現在のプラン</Label>
                                {isAdmin ? (
                                    <div className="mt-1">
                                        <StudentMembershipAssigner
                                            key={`assigner-${student.id}-${student.membership_type_id || 'unassigned'}`}
                                            studentId={student.id}
                                            currentMembershipTypeId={student.membership_type_id}
                                        />
                                    </div>
                                ) : (
                                    <div className="font-bold text-lg text-slate-800">
                                        {currentMembershipName || '未選択'}
                                    </div>
                                )}
                            </div>

                            <div className="flex flex-col gap-2">
                                <div className="flex items-center justify-between p-2 rounded border border-slate-100 bg-slate-50">
                                    <span className="text-sm font-medium text-slate-600">支払方法</span>
                                    {student.is_bank_transfer ? (
                                        <Badge variant="outline" className="border-orange-200 text-orange-700 bg-orange-50">
                                            銀行振込 (特例)
                                        </Badge>
                                    ) : (
                                        <Badge variant="outline" className="border-slate-200 text-slate-700 bg-white">
                                            クレジットカード (Stripe)
                                        </Badge>
                                    )}
                                </div>

                                {student.is_two_person_lesson && (
                                    <div className="flex items-center justify-between p-2 rounded border border-blue-100 bg-blue-50">
                                        <span className="text-sm font-medium text-blue-800">オプション</span>
                                        <Badge className="bg-blue-600 text-white border-none">
                                            2人同時レッスン適用
                                        </Badge>
                                    </div>
                                )}

                                {/* 利用状況・チケット (Client Component for monthly switching) */}
                                <UsageStatusCard 
                                    key={`usage-${student.id}-${student.membership_type_id || 'unassigned'}`}
                                    studentId={student.id} 
                                    initialUsageData={usageData} 
                                    currentTickets={student.current_tickets || 0} 
                                />
                            </div>

                            {isAdmin && (
                                <div className="pt-2 border-t border-slate-100">
                                    <Suspense fallback={<StripeManagerSkeleton />}>
                                        <StripeManagerSection
                                            studentId={student.id}
                                            stripeCustomerId={student.stripe_customer_id}
                                        />
                                    </Suspense>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>

            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold flex items-center gap-2">
                        <span className="w-1.5 h-6 bg-purple-500 rounded-full"></span>
                        登録された予定
                    </h3>
                    {isAdmin && (
                        <StudentScheduleButton studentId={student.id} />
                    )}
                </div>
                <StudentScheduleSection schedules={formattedSchedules} isAdmin={isAdmin} />
            </div>

            <Tabs defaultValue="chart" className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="chart">カルテ・カウンセリング</TabsTrigger>
                    <TabsTrigger value="history">レッスン履歴</TabsTrigger>
                </TabsList>
                <TabsContent value="chart" className="mt-4 space-y-8">
                    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                        <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                            <span className="w-1.5 h-6 bg-cyan-500 rounded-full"></span>
                            カウンセリング内容
                        </h3>
                        <StudentCounseling studentId={student.id} />
                    </div>

                    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                        <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                            <span className="w-1.5 h-6 bg-blue-500 rounded-full"></span>
                            カルテ・備考
                        </h3>
                        <StudentChart student={student} />
                    </div>
                </TabsContent>
                <TabsContent value="history" className="mt-4">
                    <StudentLessonHistory lessons={lessons || []} />
                </TabsContent>
            </Tabs>
        </div>
    )
}
