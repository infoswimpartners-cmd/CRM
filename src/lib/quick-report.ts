import { createAdminClient } from '@/lib/supabase/admin'
import { verifyCoachReportToken } from '@/lib/report-token'
import { normalizeMembershipLimits } from '@/lib/membership-utils'

export interface QuickReportLessonMaster {
    id: string
    name: string
    unit_price: number
    pair_unit_price?: number | null
    is_trial: boolean
}

export interface QuickReportFacility {
    id: string
    name: string
    is_facility_fee_applied?: boolean | null
}

export interface QuickReportUsageStatus {
    isPackage?: boolean
    packageTotalCount?: number
    packageUsedCount?: number
    packageRemainingCount?: number
    membershipName?: string | null
    limit?: number
    count?: number
    currentTickets?: number
}

export interface QuickReportSummary {
    coachName: string
    studentDisplayName: string
    startTime: string
    endTime: string | null
    location: string
}

export interface QuickReportInitialData {
    token: string
    scheduleId: string
    coachName: string
    startTime: string
    endTime: string | null
    lessonDateStr: string // JST YYYY-MM-DD
    location: string
    attendanceType: 'both' | 'student1' | 'student2'
    student: {
        fullName: string
        secondStudentName: string | null
        isTwoPersonLesson: boolean
    }
    initialLessonMasterId: string
    restrictedLessonIds: string[] | null
    lessonMasters: QuickReportLessonMaster[]
    facilities: QuickReportFacility[]
    usageStatus: QuickReportUsageStatus | null
}

export type QuickReportLoadResult =
    | { status: 'ok'; data: QuickReportInitialData }
    | { status: 'already_reported'; summary: QuickReportSummary }
    | { status: 'expired' }
    | { status: 'invalid' }

/**
 * ISO日時文字列を JST の YYYY-MM-DD 形式へ変換
 */
function toJstDateString(dateInput: string | Date | null | undefined): string {
    if (!dateInput) {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Tokyo',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date())
    }
    const d = new Date(dateInput)
    if (isNaN(d.getTime())) {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Tokyo',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        }).format(new Date())
    }
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(d)
}

/**
 * 体験レッスンの最適な lesson_master_id を自動判定するヘルパー
 */
export function determineQuickTrialMasterId(
    schedule: {
        lesson_master_id?: string | null
        start_time?: string | null
        end_time?: string | null
        title?: string | null
        notes?: string | null
        lesson_master?: { id: string; name: string; is_trial?: boolean; unit_price?: number } | null
    } | null,
    masters: QuickReportLessonMaster[]
): string {
    const trialMasters = masters.filter((m) => m.is_trial)
    if (trialMasters.length === 0) return ''

    const linkedMaster =
        schedule?.lesson_master ||
        (schedule?.lesson_master_id
            ? masters.find((m) => m.id === schedule.lesson_master_id)
            : null)

    let is90Min = false
    if (schedule?.start_time && schedule?.end_time) {
        const start = new Date(schedule.start_time).getTime()
        const end = new Date(schedule.end_time).getTime()
        const duration = Math.round((end - start) / 60000)
        if (duration >= 80) is90Min = true
    }
    if (schedule?.title?.includes('90') || schedule?.notes?.includes('90')) {
        is90Min = true
    }
    if (
        linkedMaster?.name?.includes('90') ||
        (linkedMaster?.unit_price &&
            linkedMaster.unit_price >= 9000 &&
            !linkedMaster.name?.includes('2名'))
    ) {
        is90Min = true
    }

    const master90 = trialMasters.find(
        (m) =>
            m.name.includes('90') ||
            (m.unit_price && m.unit_price >= 9000 && !m.name.includes('2名'))
    )
    const master60 =
        trialMasters.find((m) => !m.name.includes('90') && m.name.includes('初回') && !m.name.includes('2名')) ||
        trialMasters.find((m) => !m.name.includes('90') && !m.name.includes('2名')) ||
        trialMasters[0]

    if (is90Min) {
        if (schedule?.lesson_master_id) {
            const matched = trialMasters.find((m) => m.id === schedule.lesson_master_id)
            if (matched && (matched.name.includes('90') || matched.unit_price >= 9000)) {
                return matched.id
            }
        }
        return master90?.id || master60?.id || ''
    }

    if (schedule?.lesson_master_id) {
        const matched = trialMasters.find((m) => m.id === schedule.lesson_master_id)
        if (
            matched &&
            !matched.name.includes('90') &&
            matched.id !== '9e4e15a8-38f0-47b5-b548-831377bdf427'
        ) {
            return matched.id
        }
    }
    return master60?.id || ''
}

/**
 * スケジュール・生徒・プラン情報から初期選択レッスン種別と選択肢制限を解決する
 */
export function resolveInitialLessonSelection(
    schedule: any,
    student: any,
    lessonMasters: QuickReportLessonMaster[]
): {
    initialLessonMasterId: string
    restrictedLessonIds: string[] | null
} {
    const membership = Array.isArray(student?.membership_types)
        ? student.membership_types[0]
        : student?.membership_types

    const isTrialStudent =
        ['trial_pending', 'trial_confirmed', 'trial_billed', 'trial_done', 'applied', 'inquired'].includes(
            student?.status
        ) ||
        (!student?.membership_type_id &&
            !membership?.id &&
            student?.status !== 'active' &&
            student?.status !== 'withdrawn')

    const isTrial =
        schedule?.lesson_master?.is_trial === true ||
        (schedule?.lesson_master_id &&
            lessonMasters.find((m) => m.id === schedule.lesson_master_id)?.is_trial) ||
        schedule?.title?.includes('体験') ||
        schedule?.notes?.includes('体験') ||
        isTrialStudent

    if (isTrial) {
        const trialIds = lessonMasters.filter((m) => m.is_trial).map((m) => m.id)
        const targetMasterId = determineQuickTrialMasterId(schedule, lessonMasters)
        return {
            initialLessonMasterId: targetMasterId,
            restrictedLessonIds: trialIds.length > 0 ? trialIds : null,
        }
    }

    if (membership?.id) {
        const allowed = membership.membership_type_lessons || []
        const ids: string[] = allowed.map((a: any) => a.lesson_master_id).filter(Boolean)
        if (ids.length > 0) {
            const allowedMasters = lessonMasters.filter((m) => ids.includes(m.id))
            const defaultMaster =
                membership.default_lesson_master_id && ids.includes(membership.default_lesson_master_id)
                    ? allowedMasters.find((m) => m.id === membership.default_lesson_master_id)
                    : null
            const sixtyMinMaster = defaultMaster || allowedMasters.find((m) => m.name?.includes('60'))

            const linkedMaster = schedule?.lesson_master_id
                ? lessonMasters.find((m) => m.id === schedule.lesson_master_id)
                : null
            const isExplicitLongLesson =
                linkedMaster && (linkedMaster.name?.includes('90') || linkedMaster.name?.includes('120'))

            let selectedId = ids[0]
            if (isExplicitLongLesson && schedule.lesson_master_id && ids.includes(schedule.lesson_master_id)) {
                selectedId = schedule.lesson_master_id
            } else if (sixtyMinMaster) {
                selectedId = sixtyMinMaster.id
            } else if (schedule?.lesson_master_id && ids.includes(schedule.lesson_master_id)) {
                selectedId = schedule.lesson_master_id
            } else if (membership.default_lesson_master_id && ids.includes(membership.default_lesson_master_id)) {
                selectedId = membership.default_lesson_master_id
            }

            return {
                initialLessonMasterId: selectedId,
                restrictedLessonIds: ids,
            }
        }
    }

    const sixtyMin =
        lessonMasters.find(
            (m) =>
                !m.is_trial &&
                m.name?.includes('60') &&
                (m.unit_price === 10000 || m.id === 'd5c6f390-ad26-43b8-a4e3-72431df304a0')
        ) || lessonMasters.find((m) => !m.is_trial && m.name?.includes('60'))

    const fallbackId =
        schedule?.lesson_master_id && lessonMasters.some((m) => m.id === schedule.lesson_master_id)
            ? schedule.lesson_master_id
            : sixtyMin?.id || ''

    return {
        initialLessonMasterId: fallbackId,
        restrictedLessonIds: null,
    }
}

/**
 * 生徒の受講状況サマリーを取得（失敗時は null で非ブロッキング）
 */
async function fetchStudentUsageSummary(
    supabaseAdmin: any,
    student: any,
    startTimeIso: string
): Promise<QuickReportUsageStatus | null> {
    if (!student?.id) return null

    try {
        const membership = Array.isArray(student.membership_types)
            ? student.membership_types[0]
            : student.membership_types

        const isPackage = !!membership?.is_package
        const membershipName = membership?.name || null
        const currentTickets = student.current_tickets || 0

        if (isPackage) {
            const ticketCountFromPlan = membership?.ticket_count || 0
            let packageTotalCount = 12
            if (ticketCountFromPlan > 0) {
                packageTotalCount = ticketCountFromPlan
            } else {
                const match = membershipName?.match(/全?(\d+)回/)
                if (match) packageTotalCount = parseInt(match[1], 10)
            }

            const [schedulesRes, lessonsRes] = await Promise.all([
                supabaseAdmin
                    .from('lesson_schedules')
                    .select('id, start_time, notes, lesson_masters ( is_trial )')
                    .eq('student_id', student.id),
                supabaseAdmin
                    .from('lessons')
                    .select('id, lesson_date, coach_comment, menu_description, lesson_masters ( is_trial )')
                    .eq('student_id', student.id),
            ])

            const nonTrialSchedules = (schedulesRes.data || []).filter((s: any) => {
                const isTrialMaster = s.lesson_masters?.is_trial === true
                const isTrialNote =
                    (s.notes || '').includes('体験レッスン') || (s.notes || '').includes('体験予約')
                return !isTrialMaster && !isTrialNote
            })
            const nonTrialLessons = (lessonsRes.data || []).filter((l: any) => {
                const isTrialMaster = l.lesson_masters?.is_trial === true
                const isTrialContent =
                    (l.coach_comment || '').includes('体験') || (l.menu_description || '').includes('体験')
                return !isTrialMaster && !isTrialContent
            })

            const uniqueDates = new Set<string>()
            nonTrialSchedules.forEach((s: any) => {
                if (s.start_time) uniqueDates.add(toJstDateString(s.start_time))
            })
            nonTrialLessons.forEach((l: any) => {
                if (l.lesson_date) uniqueDates.add(toJstDateString(l.lesson_date))
            })

            const packageUsedCount = uniqueDates.size
            const packageRemainingCount = Math.max(0, packageTotalCount - packageUsedCount)

            return {
                isPackage: true,
                membershipName,
                packageTotalCount,
                packageUsedCount,
                packageRemainingCount,
                currentTickets,
            }
        }

        const { limit } = normalizeMembershipLimits(membership)
        if (!membership || !limit || limit === 0 || (membershipName && membershipName.includes('単発'))) {
            return {
                isPackage: false,
                membershipName,
                limit: 0,
                count: 0,
                currentTickets,
            }
        }

        // 当月の受講回数（lessons + 未報告の lesson_schedules を重複日付なく合算せず参考値として集計）
        const targetDate = startTimeIso ? new Date(startTimeIso) : new Date()
        const jstMs = targetDate.getTime() + 9 * 60 * 60 * 1000
        const jstDate = new Date(jstMs)
        const jstYear = jstDate.getUTCFullYear()
        const jstMonth = jstDate.getUTCMonth()

        const monthStartIso = new Date(Date.UTC(jstYear, jstMonth, 1, -9, 0, 0)).toISOString()
        const monthEndIso = new Date(Date.UTC(jstYear, jstMonth + 1, 1, -9, 0, 0)).toISOString()
        const monthStartDateStr = `${jstYear}-${String(jstMonth + 1).padStart(2, '0')}-01`
        const nextMonthYear = jstMonth === 11 ? jstYear + 1 : jstYear
        const nextMonthNum = jstMonth === 11 ? 1 : jstMonth + 2
        const monthEndDateStr = `${nextMonthYear}-${String(nextMonthNum).padStart(2, '0')}-01`

        const [lessonsRes, pendingSchedRes] = await Promise.all([
            supabaseAdmin
                .from('lessons')
                .select('id, lesson_masters ( is_trial )')
                .eq('student_id', student.id)
                .gte('lesson_date', monthStartDateStr)
                .lt('lesson_date', monthEndDateStr),
            supabaseAdmin
                .from('lesson_schedules')
                .select('id, lesson_masters ( is_trial )')
                .eq('student_id', student.id)
                .gte('start_time', monthStartIso)
                .lt('start_time', monthEndIso)
                .or('is_reported.is.null,is_reported.eq.false'),
        ])

        const reportedCount = (lessonsRes.data || []).filter((l: any) => !l.lesson_masters?.is_trial).length
        const pendingCount = (pendingSchedRes.data || []).filter((s: any) => !s.lesson_masters?.is_trial).length

        return {
            isPackage: false,
            membershipName,
            limit,
            count: reportedCount + pendingCount,
            currentTickets,
        }
    } catch (err) {
        console.warn('[QuickReport] Failed to compute student usage summary:', err)
        return null
    }
}

/**
 * 署名付きトークンを検証し、ワンクリック報告フォームの初期表示データを取得する（サーバー専用）
 */
export async function loadQuickReportContext(token: string): Promise<QuickReportLoadResult> {
    const verified = verifyCoachReportToken(token)
    if (!verified.valid) {
        return {
            status: verified.reason === 'expired' ? 'expired' : 'invalid',
        }
    }

    const supabaseAdmin = createAdminClient()

    const { data: schedule, error: scheduleError } = await supabaseAdmin
        .from('lesson_schedules')
        .select(`
            id,
            coach_id,
            student_id,
            lesson_master_id,
            start_time,
            end_time,
            title,
            location,
            notes,
            attendance_type,
            is_reported,
            students (
                id,
                full_name,
                second_student_name,
                is_two_person_lesson,
                is_default_distant_option,
                status,
                membership_type_id,
                apply_pair_pricing,
                current_tickets,
                membership_started_at,
                created_at,
                membership_types!students_membership_type_id_fkey (
                    id,
                    name,
                    fee,
                    default_lesson_master_id,
                    monthly_lesson_limit,
                    max_rollover_limit,
                    is_package,
                    ticket_count,
                    membership_type_lessons (lesson_master_id, reward_price)
                )
            ),
            profiles:coach_id (
                id,
                full_name
            ),
            lesson_master:lesson_masters (
                id,
                name,
                unit_price,
                pair_unit_price,
                is_trial
            )
        `)
        .eq('id', verified.scheduleId)
        .maybeSingle()

    if (scheduleError || !schedule) {
        if (scheduleError) {
            console.error('[QuickReport] Schedule fetch error:', scheduleError)
        }
        return { status: 'invalid' }
    }

    // トークン内のコーチIDと対象スケジュールの担当コーチが一致することを厳格に検証
    if (schedule.coach_id !== verified.coachId) {
        return { status: 'invalid' }
    }

    const studentRaw: any = schedule.students
    const student = Array.isArray(studentRaw) ? studentRaw[0] : studentRaw
    const coachRaw: any = schedule.profiles
    const coach = Array.isArray(coachRaw) ? coachRaw[0] : coachRaw

    if (!student) {
        return { status: 'invalid' }
    }

    const coachName = coach?.full_name || '担当コーチ'
    const rawAttendanceType = schedule.attendance_type
    const attendanceType: 'both' | 'student1' | 'student2' =
        rawAttendanceType === 'student1' || rawAttendanceType === 'student2'
            ? rawAttendanceType
            : 'both'

    const secondStudentName: string | null = student.second_student_name?.trim() || null
    let studentDisplayName = student.full_name || '生徒'
    if (secondStudentName) {
        if (attendanceType === 'student2') {
            studentDisplayName = secondStudentName
        } else if (attendanceType === 'both') {
            studentDisplayName = `${student.full_name} & ${secondStudentName}`
        }
    }

    if (schedule.is_reported === true) {
        return {
            status: 'already_reported',
            summary: {
                coachName,
                studentDisplayName,
                startTime: schedule.start_time,
                endTime: schedule.end_time || null,
                location: schedule.location || '未設定',
            },
        }
    }

    const [mastersRes, facilitiesRes, usageStatus] = await Promise.all([
        supabaseAdmin
            .from('lesson_masters')
            .select('id, name, unit_price, pair_unit_price, is_trial')
            .eq('active', true)
            .order('display_order', { ascending: true }),
        supabaseAdmin
            .from('facilities')
            .select('id, name, is_facility_fee_applied')
            .order('name', { ascending: true }),
        fetchStudentUsageSummary(supabaseAdmin, student, schedule.start_time),
    ])

    const lessonMasters: QuickReportLessonMaster[] = (mastersRes.data || []) as QuickReportLessonMaster[]
    const facilities: QuickReportFacility[] = (facilitiesRes.data || []) as QuickReportFacility[]

    const { initialLessonMasterId, restrictedLessonIds } = resolveInitialLessonSelection(
        schedule,
        student,
        lessonMasters
    )

    return {
        status: 'ok',
        data: {
            token,
            scheduleId: schedule.id,
            coachName,
            startTime: schedule.start_time,
            endTime: schedule.end_time || null,
            lessonDateStr: toJstDateString(schedule.start_time),
            location: schedule.location || '',
            attendanceType,
            student: {
                fullName: student.full_name || '',
                secondStudentName,
                isTwoPersonLesson: !!student.is_two_person_lesson,
            },
            initialLessonMasterId,
            restrictedLessonIds,
            lessonMasters,
            facilities,
            usageStatus,
        },
    }
}
