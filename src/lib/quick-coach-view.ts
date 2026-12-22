import { createAdminClient } from '@/lib/supabase/admin'
import { verifyCoachStudentViewToken } from '@/lib/report-token'
import {
    COACH_ACTIVITY_STATUS_PREFIX,
    normalizeCoachActivityStatus,
} from '@/lib/coach-activity-status'
import {
    computeAgeFromBirthDate,
    computeGradeLabelFromBirthDate,
    formatQuickStudentDisplayName,
    sanitizeCoachVisibleNotes,
} from '@/lib/quick-coach-links'

export {
    computeAgeFromBirthDate,
    computeGradeLabelFromBirthDate,
    formatQuickStudentDisplayName,
    sanitizeCoachVisibleNotes,
}

type OneOrMany<T> = T | T[] | null | undefined

function unwrapOne<T>(value: OneOrMany<T>): T | null {
    if (!value) return null
    return Array.isArray(value) ? (value[0] ?? null) : value
}

interface RawProfileInfo {
    id?: string
    full_name?: string | null
    role?: string | null
}

interface RawLessonMasterName {
    id?: string
    name?: string | null
}

interface RawStudentForChart {
    id: string
    full_name?: string | null
    full_name_kana?: string | null
    gender?: string | null
    birth_date?: string | null
    second_student_name?: string | null
    second_student_name_kana?: string | null
    second_student_gender?: string | null
    second_student_birth_date?: string | null
    is_two_person_lesson?: boolean | null
    status?: string | null
    notes?: string | null
}

interface RawLessonRow {
    id: string
    lesson_date: string
    location?: string | null
    menu_description?: string | null
    coach_comment?: string | null
    feedback_good?: string | null
    feedback_next?: string | null
    profiles?: OneOrMany<RawProfileInfo>
    lesson_masters?: OneOrMany<RawLessonMasterName>
}

interface RawStudentScheduleRow {
    id: string
    start_time: string
    end_time?: string | null
    location?: string | null
    billing_status?: string | null
    notes?: string | null
    is_reported?: boolean | null
}

export interface QuickStudentChartLesson {
    id: string
    lessonDate: string
    lessonName: string
    coachName: string
    location: string
    menuDescription: string | null
    coachComment: string | null
    feedbackGood: string | null
    feedbackNext: string | null
}

export interface QuickStudentChartSchedule {
    id: string
    startTime: string
    endTime: string | null
    location: string
    notes: string
    isReported: boolean
    isTargetSchedule: boolean
}

export interface QuickStudentChartCounseling {
    swimmingExperience: string
    goals: string
    healthConditions: string
}

export interface QuickStudentChartData {
    coachName: string
    targetSchedule: {
        startTime: string
        endTime: string | null
        location: string
        lessonTypeName: string | null
        notes: string
        isReported: boolean
        attendeeDisplayName: string
    }
    student: {
        fullName: string
        fullNameKana: string | null
        gender: string | null
        age: number | null
        gradeLabel: string | null
        secondStudentName: string | null
        secondStudentNameKana: string | null
        secondStudentGender: string | null
        secondStudentAge: number | null
        secondStudentGradeLabel: string | null
        isTwoPersonLesson: boolean
        isTrial: boolean
        notes: string
    }
    counseling: QuickStudentChartCounseling
    lessons: QuickStudentChartLesson[]
    upcomingOwnSchedules: QuickStudentChartSchedule[]
}

export type QuickStudentChartLoadResult =
    | { status: 'ok'; data: QuickStudentChartData }
    | { status: 'expired' }
    | { status: 'invalid' }

const ALLOWED_COACH_ROLES = new Set(['coach', 'admin', 'owner'])
const TRIAL_STATUSES = new Set([
    'inquired',
    'applied',
    'trial_pending',
    'trial_billed',
    'trial_confirmed',
    'trial_done',
])

/**
 * 生徒カルテ・レッスン履歴閲覧専用の短寿命トークンを検証し、対象生徒1名分の最小限指導情報を取得する（サーバー専用）
 *
 * コンプライアンス・安全管理措置：
 * - 報告用トークンとはドメイン分離された専用短寿命トークン（最大72時間）のみ許可
 * - 非稼働コーチ（inactive）・無効ロール・キャンセル済み予定・退会済み生徒は即時遮断
 * - 連絡先・生年月日（日付）・会員番号・LINE ID・Stripe情報・契約/チケット情報・料金/報酬は一切取得・返却しない
 * - 自由記述欄に含まれるメール・電話番号・住所・案件IDは自動マスキング
 * - 予定一覧は当該コーチ自身が担当する今後の予定のみ（他コーチ・他生徒の情報は返却しない）
 */
export async function loadQuickStudentChartContext(token: string): Promise<QuickStudentChartLoadResult> {
    const verified = verifyCoachStudentViewToken(token)
    if (!verified.valid) {
        return {
            status: verified.reason === 'expired' ? 'expired' : 'invalid',
        }
    }

    const supabaseAdmin = createAdminClient()

    // 1. 対象スケジュールとコーチ稼働設定を並列取得
    const [scheduleRes, coachActivityConfigRes] = await Promise.all([
        supabaseAdmin
            .from('lesson_schedules')
            .select(`
                id,
                coach_id,
                student_id,
                start_time,
                end_time,
                location,
                notes,
                billing_status,
                attendance_type,
                is_reported,
                students (
                    id,
                    full_name,
                    full_name_kana,
                    gender,
                    birth_date,
                    second_student_name,
                    second_student_name_kana,
                    second_student_gender,
                    second_student_birth_date,
                    is_two_person_lesson,
                    status,
                    notes
                ),
                profiles:coach_id (
                    id,
                    full_name,
                    role
                ),
                lesson_master:lesson_masters (
                    id,
                    name
                )
            `)
            .eq('id', verified.scheduleId)
            .maybeSingle(),
        supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', `${COACH_ACTIVITY_STATUS_PREFIX}${verified.coachId}`)
            .maybeSingle(),
    ])

    const { data: schedule, error: scheduleError } = scheduleRes
    if (scheduleError || !schedule) {
        if (scheduleError) {
            console.error('[QuickStudentChart] Schedule fetch error:', scheduleError.message)
        }
        return { status: 'invalid' }
    }

    // 担当コーチ一致・キャンセル予定除外を厳格に検証
    if (schedule.coach_id !== verified.coachId || schedule.billing_status === 'cancelled') {
        return { status: 'invalid' }
    }

    // 非稼働（退任・休止中）コーチの即時遮断
    const activityStatus = normalizeCoachActivityStatus(coachActivityConfigRes.data?.value)
    if (activityStatus === 'inactive') {
        return { status: 'invalid' }
    }

    const coach = unwrapOne<RawProfileInfo>(schedule.profiles as OneOrMany<RawProfileInfo>)
    if (!coach?.role || !ALLOWED_COACH_ROLES.has(coach.role)) {
        return { status: 'invalid' }
    }

    const student = unwrapOne<RawStudentForChart>(schedule.students as OneOrMany<RawStudentForChart>)
    const lessonMaster = unwrapOne<RawLessonMasterName>(
        schedule.lesson_master as OneOrMany<RawLessonMasterName>
    )

    // 対象生徒が存在しない、または退会済みの場合は閲覧遮断
    if (!student?.id || student.status === 'withdrawn') {
        return { status: 'invalid' }
    }

    // 2. カウンセリング・レッスン履歴・対象生徒かつ自分担当の今後予定のみ並列取得
    const nowIso = new Date().toISOString()
    const [counselingRes, lessonsRes, ownSchedulesRes] = await Promise.all([
        supabaseAdmin
            .from('counseling_sheets')
            .select('swimming_experience, goals, health_conditions')
            .eq('student_id', student.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
        supabaseAdmin
            .from('lessons')
            .select(`
                id,
                lesson_date,
                location,
                menu_description,
                coach_comment,
                feedback_good,
                feedback_next,
                profiles:coach_id (
                    full_name
                ),
                lesson_masters (
                    name
                )
            `)
            .eq('student_id', student.id)
            .order('lesson_date', { ascending: false })
            .limit(50),
        supabaseAdmin
            .from('lesson_schedules')
            .select(`
                id,
                start_time,
                end_time,
                location,
                billing_status,
                notes,
                is_reported
            `)
            .eq('student_id', student.id)
            .eq('coach_id', verified.coachId)
            .gte('start_time', nowIso)
            .order('start_time', { ascending: true })
            .limit(10),
    ])

    const rawAttendanceType = schedule.attendance_type
    const attendanceType: 'both' | 'student1' | 'student2' =
        rawAttendanceType === 'student1' || rawAttendanceType === 'student2'
            ? rawAttendanceType
            : 'both'

    const lessonRows = (lessonsRes.data || []) as RawLessonRow[]
    const formattedLessons: QuickStudentChartLesson[] = lessonRows.map((row) => {
        const lCoach = unwrapOne<RawProfileInfo>(row.profiles)
        const lMaster = unwrapOne<RawLessonMasterName>(row.lesson_masters)
        const menu = sanitizeCoachVisibleNotes(row.menu_description)
        const comment = sanitizeCoachVisibleNotes(row.coach_comment)
        const good = sanitizeCoachVisibleNotes(row.feedback_good)
        const next = sanitizeCoachVisibleNotes(row.feedback_next)
        return {
            id: row.id,
            lessonDate: row.lesson_date,
            lessonName: lMaster?.name || 'レッスン',
            coachName: lCoach?.full_name || '担当コーチ',
            location: row.location || '',
            menuDescription: menu || null,
            coachComment: comment || null,
            feedbackGood: good || null,
            feedbackNext: next || null,
        }
    })

    const ownScheduleRows = (ownSchedulesRes.data || []) as RawStudentScheduleRow[]
    const upcomingOwnSchedules: QuickStudentChartSchedule[] = ownScheduleRows
        .filter((row) => row.billing_status !== 'cancelled')
        .map((row) => ({
            id: row.id,
            startTime: row.start_time,
            endTime: row.end_time || null,
            location: row.location || '',
            notes: sanitizeCoachVisibleNotes(row.notes),
            isReported: row.is_reported === true,
            isTargetSchedule: row.id === schedule.id,
        }))

    return {
        status: 'ok',
        data: {
            coachName: coach.full_name || '担当コーチ',
            targetSchedule: {
                startTime: schedule.start_time,
                endTime: schedule.end_time || null,
                location: schedule.location || 'ご指定のプール',
                lessonTypeName: lessonMaster?.name || null,
                notes: sanitizeCoachVisibleNotes(schedule.notes),
                isReported: schedule.is_reported === true,
                attendeeDisplayName: formatQuickStudentDisplayName({
                    fullName: student.full_name,
                    secondStudentName: student.second_student_name,
                    attendanceType,
                }),
            },
            student: {
                fullName: student.full_name || '生徒',
                fullNameKana: student.full_name_kana || null,
                gender: student.gender || null,
                age: computeAgeFromBirthDate(student.birth_date),
                gradeLabel: computeGradeLabelFromBirthDate(student.birth_date),
                secondStudentName: student.second_student_name?.trim() || null,
                secondStudentNameKana: student.second_student_name_kana?.trim() || null,
                secondStudentGender: student.second_student_gender || null,
                secondStudentAge: computeAgeFromBirthDate(student.second_student_birth_date),
                secondStudentGradeLabel: computeGradeLabelFromBirthDate(
                    student.second_student_birth_date
                ),
                isTwoPersonLesson: !!student.is_two_person_lesson,
                isTrial: Boolean(student.status && TRIAL_STATUSES.has(student.status)),
                notes: sanitizeCoachVisibleNotes(student.notes),
            },
            counseling: {
                swimmingExperience: sanitizeCoachVisibleNotes(
                    counselingRes.data?.swimming_experience
                ),
                goals: sanitizeCoachVisibleNotes(counselingRes.data?.goals),
                healthConditions: sanitizeCoachVisibleNotes(counselingRes.data?.health_conditions),
            },
            lessons: formattedLessons,
            upcomingOwnSchedules,
        },
    }
}
