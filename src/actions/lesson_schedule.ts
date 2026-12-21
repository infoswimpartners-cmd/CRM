'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { stripe } from '@/lib/stripe'
import { startOfMonth, endOfMonth, differenceInDays, format, addMonths } from 'date-fns'
import { emailService } from '@/lib/email'
import { processLessonBilling } from '@/actions/billing'
import { createStripeInvoiceItemOnly } from '@/actions/stripe'

import { formatStudentNames, calculateLessonPrice } from '@/lib/utils'
import { normalizeMembershipLimits } from '@/lib/membership-utils'


interface CreateLessonScheduleParams {
    coach_id: string
    student_id?: string | null
    lesson_master_id?: string | null
    start_time: string
    end_time: string
    title: string
    location?: string
    notes?: string
    attendance_type?: string
}


interface MonthlyUsageResult {
    currentTotal: number
    rollover: number
    effectiveLimit: number
}

async function calculateMonthlyUsage(
    supabaseAdmin: any,
    studentId: string,
    targetDate: Date,
    monthlyLimit: number,
    maxRollover: number,
    membershipStartedAt?: string | null,
    createdAt?: string | null
): Promise<MonthlyUsageResult> {
    // [NEW] 1. Pre-membership Check
    // If targetDate is before membershipStartedAt (by month), return 0 limit.
    const JST_OFFSET = 9 * 60 * 60 * 1000
    if (membershipStartedAt) {
        const startUtcTime = new Date(membershipStartedAt).getTime()
        const startJstTime = startUtcTime + JST_OFFSET
        const startJstDate = new Date(startJstTime)

        const targetUtcTime = targetDate.getTime()
        const targetJstTime = targetUtcTime + JST_OFFSET
        const targetJstDate = new Date(targetJstTime)

        const startMonthCode = startJstDate.getUTCFullYear() * 100 + startJstDate.getUTCMonth()
        const targetMonthCode = targetJstDate.getUTCFullYear() * 100 + targetJstDate.getUTCMonth()

        if (targetMonthCode < startMonthCode) {
            console.log(`[CalcUsage] Target Date is before Membership Start Date. Limit is 0.`)
            return {
                currentTotal: 0,
                rollover: 0,
                effectiveLimit: 0
            }
        }
    }

    // 2. Current Month Usage (Scheduled frames before targetDate only to ensure chronological order)
    const targetJstDateForUsage = new Date(targetDate.getTime() + JST_OFFSET)
    const jstYear = targetJstDateForUsage.getUTCFullYear()
    const jstMonth = targetJstDateForUsage.getUTCMonth()

    // JSTの月初(1日0時0分0秒)
    const start = new Date(Date.UTC(jstYear, jstMonth, 1, -9, 0, 0)).toISOString()
    const end = targetDate.toISOString()

    const { data: scheduledList, error: schedError } = await supabaseAdmin
        .from('lesson_schedules')
        .select(`
            id,
            lesson_master:lesson_masters (
                is_trial
            )
        `)
        .eq('student_id', studentId)
        .gte('start_time', start)
        .lt('start_time', end)

    if (schedError) throw schedError

    // 体験レッスン(is_trial === true)はカウントから除外する
    const nonTrialScheduled = (scheduledList || []).filter((s: any) => {
        const isTrial = s.lesson_master?.is_trial === true
        return !isTrial
    })

    const currentTotal = nonTrialScheduled.length

    // 3. Previous Month Rollover calculation
    let rollover = 0
    // 繰越枠上限の計算（月1回・月2回プランは翌月末まで最大1回、月4回プランは最大2回）
    let appliedMaxRollover = maxRollover
    if (monthlyLimit === 4) {
        appliedMaxRollover = maxRollover > 0 ? Math.min(maxRollover, 2) : 2
    } else if (monthlyLimit === 2) {
        appliedMaxRollover = maxRollover > 0 ? Math.min(maxRollover, 1) : 1
    } else if (monthlyLimit === 1) {
        // 特例プラン（maxRollover === 0）を保護しつつ、通常月1回プラン（maxRollover >= 1）は最大1回に制限
        appliedMaxRollover = maxRollover > 0 ? Math.min(maxRollover, 1) : 0
    }

    if (monthlyLimit > 0 && appliedMaxRollover > 0) {
        const prevStart = new Date(Date.UTC(jstYear, jstMonth - 1, 1, -9, 0, 0)).toISOString()

        let canHaveRollover = true
        const refStartDate = membershipStartedAt || createdAt
        if (refStartDate) {
            const startUtcTime = new Date(refStartDate).getTime()
            const startJstTime = startUtcTime + JST_OFFSET
            const startJstDate = new Date(startJstTime)

            const targetUtcTime = targetDate.getTime()
            const targetJstTime = targetUtcTime + JST_OFFSET
            const targetJstDate = new Date(targetJstTime)

            const startMonthCode = startJstDate.getUTCFullYear() * 100 + startJstDate.getUTCMonth()
            const targetMonthCode = targetJstDate.getUTCFullYear() * 100 + targetJstDate.getUTCMonth()

            if (startMonthCode >= targetMonthCode) {
                canHaveRollover = false
                console.log(`[CalcUsage] No rollover: StartMonth(JST) ${startMonthCode} >= TargetMonth(JST) ${targetMonthCode}`)
            } else {
                console.log(`[CalcUsage] Rollover ALLOWED: StartMonth(JST) ${startMonthCode} < TargetMonth(JST) ${targetMonthCode}`)
            }
        } else {
            canHaveRollover = false
        }

        console.log(`[CalcUsage] canHaveRollover: ${canHaveRollover}, StartedAt: ${membershipStartedAt}, CreatedAt: ${createdAt}`)

        if (canHaveRollover) {
            // A. Count from schedules（過去の月の未受講・キャンセル枠を誤カウントしないよう、報告済みのみ対象）
            const { data: prevSchedulesList, error: prevError } = await supabaseAdmin
                .from('lesson_schedules')
                .select(`
                    id,
                    lesson_master_id,
                    is_reported,
                    lesson_master:lesson_masters (
                        is_trial
                    )
                `)
                .eq('student_id', studentId)
                .eq('is_reported', true)
                .gte('start_time', prevStart)
                .lt('start_time', start)

            if (prevError) throw prevError

            const prevNonTrialScheduled = (prevSchedulesList || []).filter((s: any) => {
                const isTrial = s.lesson_master?.is_trial === true
                return !isTrial
            })
            const scheduleCount = prevNonTrialScheduled.length

            // B. Count from actual lessons (in case schedules were not created but lesson report exists)
            const { data: prevLessonsList, error: prevLessonError } = await supabaseAdmin
                .from('lessons')
                .select(`
                    id,
                    lesson_master_id,
                    lesson_master:lesson_masters (
                        is_trial
                    )
                `)
                .eq('student_id', studentId)
                .gte('lesson_date', prevStart)
                .lt('lesson_date', start)

            if (prevLessonError) throw prevLessonError

            const prevNonTrialLessons = (prevLessonsList || []).filter((l: any) => {
                const isTrial = l.lesson_master?.is_trial === true
                return !isTrial
            })
            const lessonCount = prevNonTrialLessons.length

            // Extract primary lesson_master_id in the previous month to find the previous plan limit
            let prevLessonMasterId: string | null = null
            const lmIds = [
                ...(prevNonTrialScheduled || []).map((s: any) => s.lesson_master_id),
                ...(prevNonTrialLessons || []).map((l: any) => l.lesson_master_id)
            ].filter(Boolean) as string[]

            if (lmIds.length > 0) {
                const counts = lmIds.reduce((acc, id) => {
                    acc[id] = (acc[id] || 0) + 1
                    return acc
                }, {} as Record<string, number>)
                prevLessonMasterId = Object.keys(counts).reduce((a, b) => counts[a] > counts[b] ? a : b)
            }

            let prevMonthlyLimit = monthlyLimit
            if (prevLessonMasterId) {
                const { data: mt } = await supabaseAdmin
                    .from('membership_types')
                    .select('monthly_lesson_limit, max_rollover_limit, name, is_package')
                    .eq('default_lesson_master_id', prevLessonMasterId)
                    .maybeSingle()
                
                if (mt) {
                    const { limit: normLimit } = normalizeMembershipLimits(mt)
                    if (normLimit > 0) {
                        prevMonthlyLimit = normLimit
                    } else if (mt.monthly_lesson_limit !== null && mt.monthly_lesson_limit !== undefined) {
                        prevMonthlyLimit = mt.monthly_lesson_limit
                    }
                }
            }

            const prevTotal = Math.max(scheduleCount, lessonCount)
            console.log(`[CalcUsage] Previous month count - Schedules: ${scheduleCount}, Lessons: ${lessonCount}, Selected Total: ${prevTotal}, Previous Limit: ${prevMonthlyLimit}`)

            const unused = Math.max(0, prevMonthlyLimit - prevTotal)
            rollover = Math.min(unused, appliedMaxRollover)
        }
    }

    return {
        currentTotal,
        rollover,
        effectiveLimit: monthlyLimit + rollover
    }
}

export async function createLessonSchedule(params: CreateLessonScheduleParams) {
    try {
        const supabase = await createClient()
        const supabaseAdmin = createAdminClient()

        // 1. Auth Check (Admin or Coach)
        const { data: authData, error: authError } = await supabase.auth.getUser()
        if (authError || !authData?.user) return { success: false, error: 'Unauthorized' }
        const user = authData.user

        let isOverage = false
        let billingStatus = 'pending'
        let billingScheduledAt: string | null = null
        let notificationSentAt: string | null = null
        let stripeInvoiceItemId: string | null = null
        let overagePrice = 0
        let studentNameForEmail = ''
        let priceReasonForEmail = ''
        // 2. Check Monthly Limit (Only if student is assigned)
        if (params.student_id) {
            const studentId = params.student_id
            const date = new Date(params.start_time)

            // Get Membership Limit (Use Admin Client)
            const { data: student, error: studentError } = await supabaseAdmin
                .from('students')
                .select(`
                    id, 
                    membership_type_id,
                    next_membership_type_id,
                    stripe_customer_id,
                    contact_email,
                    membership_started_at,
                    created_at,
                    full_name,
                    second_student_name,
                    is_two_person_lesson,
                    apply_pair_pricing,
                    status,
                    membership:membership_types!students_membership_type_id_fkey (
                        id,
                        monthly_lesson_limit,
                        max_rollover_limit,
                        fee,
                        name,
                        is_package,
                        default_lesson_master_id,
                        membership_type_lessons(lesson_master_id),
                        default_lesson:lesson_masters!default_lesson_master_id(unit_price, pair_unit_price)
                    ),
                    next_membership:membership_types!students_next_membership_type_id_fkey (
                        id,
                        monthly_lesson_limit,
                        max_rollover_limit,
                        fee,
                        name,
                        is_package,
                        default_lesson_master_id,
                        membership_type_lessons(lesson_master_id),
                        default_lesson:lesson_masters!default_lesson_master_id(unit_price, pair_unit_price)
                    ),
                    current_tickets
                `)
                .eq('id', studentId)
                .single()

            if (studentError) {
                console.error('Student fetch error:', studentError)
            } else if (student) {
                // @ts-ignore
                const membershipSource = student.membership || student.next_membership
                const membership = Array.isArray(membershipSource) ? membershipSource[0] : membershipSource
                const { limit, maxRollover } = normalizeMembershipLimits(membership)
                const membershipName = membership?.name

                // Logic: 
                // A. If limit > 0, check count. If count >= limit -> Overage.
                // B. If Membership includes '単発' -> Always Overage (Single Fee).
                // C. If limit == 0 and NOT Single? -> Overage (No plan).
                // [NEW] D. If Student has NO membership (e.g. Trial or Deleted) -> Overage (Single Fee).

                let checkOverage = false

                // 2.5 Handle Missing Membership explicitly
                // If membership is null/undefined, treat as "No Plan" (Overage = true)
                if (!membership) {
                    checkOverage = true
                    console.log(`[CreateLesson] Student ${studentId} has NO membership. Defaulting to Overage.`)
                }
                else if (membershipName?.includes('単発')) {
                    checkOverage = true
                } else if (limit > 0) {
                    const { currentTotal, effectiveLimit } = await calculateMonthlyUsage(
                        supabaseAdmin,
                        studentId,
                        date,
                        limit,
                        maxRollover,
                        student.membership_started_at,
                        student.created_at
                    )

                    if (currentTotal >= effectiveLimit) checkOverage = true
                } else {
                    // Limit is 0 or undefined, but not '単発' explicit name?
                    // Treat as Overage if limit is 0.
                    if (!limit || limit === 0) {
                        checkOverage = true
                    }
                }

                // 2.6 チケット残数による超過救済処理
                if (checkOverage) {
                    const isSinglePlan = !membership || !limit || limit === 0 || (membershipName && membershipName.includes('単発'))
                    const isPackage = !!membership?.is_package
                    if (student.current_tickets && student.current_tickets > 0) {
                        if (!isSinglePlan || isPackage) {
                            checkOverage = false
                            console.log(`[CreateLesson] Overage prevented by available tickets: ${student.current_tickets}`)
                        }
                    }
                }

                // 2.7 誤ったレッスンマスタ登録を防ぐ検証・自動補正ガード
                let effectiveLessonMasterId: string | null = params.lesson_master_id || null
                const isTrialStatus = ['trial_pending', 'trial_confirmed', 'trial_billed', 'applied'].includes(student.status) && !membership

                if (!isTrialStatus) {
                    if (membership) {
                        const allowedIds = (membership as any).membership_type_lessons?.map((mtl: any) => mtl.lesson_master_id) || []
                        const defaultMasterId = (membership as any).default_lesson_master_id || null

                        let isValidForPlan = true
                        if (effectiveLessonMasterId) {
                            const { data: lmCheck } = await supabaseAdmin
                                .from('lesson_masters')
                                .select('id, active')
                                .eq('id', effectiveLessonMasterId)
                                .maybeSingle()
                            if (!lmCheck || lmCheck.active === false) {
                                isValidForPlan = false
                            } else if (allowedIds.length > 0 && !allowedIds.includes(effectiveLessonMasterId) && effectiveLessonMasterId !== defaultMasterId) {
                                isValidForPlan = false
                            }
                        } else {
                            isValidForPlan = false
                        }

                        if (!isValidForPlan && defaultMasterId) {
                            console.warn(`[CreateLesson] Invalid/mismatched lesson_master_id (${effectiveLessonMasterId}) for membership ${membership.name}. Auto-correcting to default: ${defaultMasterId}`)
                            effectiveLessonMasterId = defaultMasterId
                        } else if (!isValidForPlan && allowedIds.length > 0) {
                            effectiveLessonMasterId = allowedIds[0]
                        }
                    } else if (!effectiveLessonMasterId) {
                        // プラン未設定の非体験生徒は新料金「単発（60分）10,000円」をデフォルトにする
                        effectiveLessonMasterId = 'd5c6f390-ad26-43b8-a4e3-72431df304a0'
                    }
                }

                if (checkOverage) {
                    isOverage = true

                    // 3. Billing Logic (Immediate)
                    // Calculate Price
                    let pairUnitPrice: number | null = null
                    if (effectiveLessonMasterId) {
                        const { data: lm } = await supabaseAdmin
                            .from('lesson_masters')
                            .select('unit_price, pair_unit_price')
                            .eq('id', effectiveLessonMasterId)
                            .single()
                        if (lm && lm.unit_price) {
                            overagePrice = lm.unit_price
                            pairUnitPrice = lm.pair_unit_price
                        }
                    }

                    if (overagePrice === 0) {
                        // [FIX] 会員区分の標準レッスン単価を適用
                        // @ts-ignore
                        const defaultLesson = Array.isArray(membership?.default_lesson) ? membership.default_lesson[0] : membership?.default_lesson
                        const defaultUnitPrice = defaultLesson?.unit_price
                        // @ts-ignore
                        const defaultPairPrice = defaultLesson?.pair_unit_price

                        if (defaultUnitPrice) {
                            overagePrice = defaultUnitPrice
                            pairUnitPrice = defaultPairPrice
                            console.log(`[CreateLesson] Using default lesson unit price: ${overagePrice}`)
                        } else if (membership?.fee && limit > 0) {
                            // Fallback to average if no default lesson price
                            overagePrice = Math.floor(membership.fee / limit)
                        } else {
                            // Final safety fallback
                            overagePrice = 10000
                        }
                    }

                    // Link with master pair price manually managed by apply_pair_pricing flag
                    // [MODIFIED] 受講形式によってペア単価を適用するか判定
                    const applyPairPrice = !!student.apply_pair_pricing && (params.attendance_type === 'both' || !params.attendance_type)
                    
                    // @ts-ignore (pairUnitPrice defined above)
                    overagePrice = calculateLessonPrice(overagePrice, applyPairPrice, pairUnitPrice)

                    // 承認フロー撤廃に伴い、直接次月合算（ready_to_invoice）に設定
                    billingStatus = 'ready_to_invoice'
                    console.log(`[CreateLesson] Overage Detected. Price: ${overagePrice} (Attendance: ${params.attendance_type}). Status: ${billingStatus}`)
                } // End if (checkOverage)

                // 4. Insert Schedule (Always)
                const { data: inserted, error: insertError } = await supabaseAdmin
                    .from('lesson_schedules')
                    .insert({
                        coach_id: params.coach_id,
                        student_id: params.student_id ? params.student_id : null,
                        lesson_master_id: effectiveLessonMasterId,
                        start_time: params.start_time,
                        end_time: params.end_time,
                        title: params.title,
                        location: params.location,
                        notes: params.notes,
                        is_overage: isOverage,
                        attendance_type: params.attendance_type || 'both',
                        billing_status: billingStatus,
                        billing_scheduled_at: billingScheduledAt,
                        notification_sent_at: notificationSentAt,
                        stripe_invoice_item_id: stripeInvoiceItemId,
                        price: isOverage ? overagePrice : null
                    })
                    .select()
                    .single()

                if (insertError) throw insertError

                // 5. Google Calendar Sync（info.swimpartners本部カレンダーへ登録、新吉アサイン時は二重登録を抑止）
                try {
                    const { 
                        createCalendarEvent, 
                        getAdminRefreshToken, 
                        getCoachRefreshToken,
                        isShinkichiOrAdminCoach
                    } = await import('@/lib/google-calendar')

                    const isShinkichi = params.coach_id ? await isShinkichiOrAdminCoach(supabaseAdmin, params.coach_id) : false

                    let finalEventId: string | null = null

                    if (isShinkichi) {
                        // 新吉コーチアサイン時は本部マスターカレンダー（primary）へ1件のみ登録
                        const adminRefreshToken = await getAdminRefreshToken(supabaseAdmin)
                        if (adminRefreshToken) {
                            finalEventId = await createCalendarEvent(adminRefreshToken, {
                                summary: params.title,
                                description: params.notes || '',
                                location: params.location || '',
                                start: params.start_time,
                                end: params.end_time,
                            })
                        }
                    } else {
                        // 通常コーチアサイン時
                        let coachRefreshToken: string | null = null
                        if (params.coach_id) {
                            coachRefreshToken = await getCoachRefreshToken(supabaseAdmin, params.coach_id)
                        }

                        const adminRefreshToken = await getAdminRefreshToken(supabaseAdmin)

                        // a) 本部マスターカレンダー同期
                        let adminEventId: string | null = null;
                        if (adminRefreshToken) {
                            adminEventId = await createCalendarEvent(adminRefreshToken, {
                                summary: params.title,
                                description: params.notes || '',
                                location: params.location || '',
                                start: params.start_time,
                                end: params.end_time,
                            })
                        }

                        // b) コーチ個人カレンダー同期（coachRefreshTokenとadminRefreshTokenが異なる場合のみ）
                        let coachEventId: string | null = null;
                        if (coachRefreshToken && coachRefreshToken !== adminRefreshToken) {
                            coachEventId = await createCalendarEvent(coachRefreshToken, {
                                summary: params.title,
                                description: params.notes || '',
                                location: params.location || '',
                                start: params.start_time,
                                end: params.end_time,
                            })
                        }

                        finalEventId = adminEventId || coachEventId
                    }

                    if (finalEventId) {
                        await supabaseAdmin
                            .from('lesson_schedules')
                            .update({ google_event_id: finalEventId })
                            .eq('id', inserted.id)
                    }
                } catch (calErr) {
                    console.error('[createLessonSchedule] Googleカレンダー同期失敗:', calErr)
                }

                revalidatePath('/coach/schedule')
                revalidatePath('/admin/schedule')
                revalidatePath('/admin/billing')
                revalidatePath(`/customers/${studentId}`)
                revalidatePath('/customers')

                const isTrial = (student.status === 'trial_pending' || student.status === 'trial_confirmed') && !membership

                return { success: true, data: inserted, isOverage, isTrial }

            } else {
                // Should not happen if student_id is valid, but handle case where student not found
                return { success: false, error: 'Student not found or system error' }
            }
        } else {
            // No student_id provided (e.g. blocking out time?)
            // If logic allows schedule without student:
            const { data: inserted, error: insertError } = await supabaseAdmin
                .from('lesson_schedules')
                .insert({
                    coach_id: params.coach_id,
                    student_id: null,
                    lesson_master_id: null,
                    start_time: params.start_time,
                    end_time: params.end_time,
                    title: params.title,
                    location: params.location,
                    notes: params.notes,
                    is_overage: false,
                    billing_status: 'pending',
                    price: null
                })
                .select()
                .single()

            if (insertError) throw insertError

            // Google Calendar Sync
            try {
                const { createCalendarEvent, getAdminRefreshToken } = await import('@/lib/google-calendar')
                const adminRefreshToken = await getAdminRefreshToken(supabaseAdmin)

                if (adminRefreshToken) {
                    const newEventId = await createCalendarEvent(adminRefreshToken, {
                        summary: params.title,
                        description: params.notes || '',
                        location: params.location || '',
                        start: params.start_time,
                        end: params.end_time,
                    })
                    if (newEventId) {
                        await supabaseAdmin
                            .from('lesson_schedules')
                            .update({ google_event_id: newEventId })
                            .eq('id', inserted.id)
                    }
                }
            } catch (calErr) {
                console.error('[createLessonSchedule] Googleカレンダー同期失敗:', calErr)
            }

            revalidatePath('/coach/schedule')
            revalidatePath('/admin/schedule')
            revalidatePath('/customers')
            return { success: true, data: inserted }
        }
    } catch (error: any) {
        console.error('createLessonSchedule Error:', error)
        return { success: false, error: error.message }
    }
}

export async function approveLessonSchedule(scheduleId: string, forceManualEmail: boolean = false) {
    try {
        const supabase = await createClient()
        const supabaseAdmin = createAdminClient()

        // Auth Check
        const { data: authData, error: authError } = await supabase.auth.getUser()
        if (authError || !authData?.user) return { success: false, error: 'Unauthorized' }
        const user = authData.user

        // Admin Check
        const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
        if (profile?.role !== 'admin' && profile?.role !== 'owner') {
            return { success: false, error: 'Permission denied' }
        }


        console.log('[ApproveLesson] Starting approval for:', scheduleId)
        console.log('[ApproveLesson] Type of ID:', typeof scheduleId)
        console.log('[ApproveLesson] Has Service Role Key:', !!process.env.SUPABASE_SERVICE_ROLE_KEY)

        // Debug: Check if ANY schedule exists
        const { count, error: countError } = await supabaseAdmin.from('lesson_schedules').select('*', { count: 'exact', head: true })


        console.log('[ApproveLesson] Total Schedules in DB:', count)
        if (countError) console.error('[ApproveLesson] Count Error:', countError)

        // 1. Fetch Schedule (Raw)
        const { data: scheduleRaw, error: scheduleError } = await supabaseAdmin
            .from('lesson_schedules')
            .select('*')
            .eq('id', scheduleId)
            .single()

        if (scheduleError || !scheduleRaw) {
            // debugLog removed
            throw new Error(`Schedule not found: ${scheduleError?.message || 'No data'}`)
        }



        // 2. Fetch Student Details
        // We know student_id exists on scheduleRaw
        const { data: student, error: studentError } = await supabaseAdmin
            .from('students')
            .select('id, stripe_customer_id, contact_email, full_name, second_student_name, membership_type_id, next_membership_type_id, next_next_membership_type_id, membership_started_at')
            .eq('id', scheduleRaw.student_id)
            .single()

        if (studentError || !student) {

            return { success: false, error: 'Student not found or missing details' }
        }

        if (!student.stripe_customer_id) {

            return { success: false, error: 'Stripe Customer ID not found' }
        }

        // Combine for existing logic compatibility
        const schedule = {
            ...scheduleRaw,
            student
        }

        // --- 3. Billing Logic (Plan A: 次月合算モデル) ---
        // デフォルトは次月のサブスクリプション請求への合算（Invoice Item）
        let shouldDeferBilling = false;
        let deferMessage = '承認完了：次回の月会費と合算して請求されます';

        if (student.membership_type_id) {
            shouldDeferBilling = true;
            // 入会前のレッスンの場合
            if (student.membership_started_at) {
                const startDate = new Date(student.membership_started_at)
                const lessonDate = new Date(schedule.start_time)
                if (lessonDate < startDate) {
                    deferMessage = '承認完了：入会初月の月会費と合算して請求されます';
                }
            }
        } else if (student.next_membership_type_id || student.next_next_membership_type_id) {
            // アクティブなプランがないが、入会（予約）はしている場合
            shouldDeferBilling = true;
            deferMessage = '承認完了：入会初月の月会費と合算して請求されます';
        }

        if (shouldDeferBilling && !forceManualEmail) {
            console.log(`[ApproveLesson] Deferring billing for Schedule ${scheduleId}. User has membership.`);
            // 次回の請求に含めるだけの Invoice Item を作成
            const billingResult = await createStripeInvoiceItemOnly(schedule.id)
            if (!billingResult.success) {
                return { success: false, error: billingResult.error }
            }
            // 画面を更新して完了を返す
            revalidatePath('/admin/billing')
            return { success: true, message: deferMessage }
        } else {
            // [MODIFIED] 体験以外の単発利用は、翌月1日のまとめ請求（Invoice Item作成）に変更
            const isTrial = schedule.title && (schedule.title.includes('体験') || schedule.title.includes('トライアル'))

            if (isTrial) {
                console.log(`[ApproveLesson] Trial Lesson detected. Forcing Immediate Billing for Schedule ${scheduleId}.`);
                const billingResult = await processLessonBilling(schedule.id, forceManualEmail)
                if (!billingResult.success) {
                    return { success: false, error: billingResult.error }
                }
                revalidatePath('/admin/billing')
                return { success: true, message: '体験レッスンの承認および決済処理が完了しました' }
            } else {
                console.log(`[ApproveLesson] Single Lesson (non-trial) detected. Deferring to next month...`);
                // 会員と同様、保留中項目を作成してステータスを ready_to_invoice に更新
                const billingResult = await createStripeInvoiceItemOnly(schedule.id)
                if (!billingResult.success) {
                    return { success: false, error: billingResult.error }
                }
                
                revalidatePath('/admin/billing')
                return { success: true, message: '承認完了：翌月5日にまとめて請求されます' }
            }
        }

    } catch (error: any) {
        console.error('[ApproveLesson] Error:', error)
        return { success: false, error: error.message }
    }
}

export async function rejectLessonSchedule(scheduleId: string) {
    try {
        const supabase = await createClient()
        const supabaseAdmin = createAdminClient()

        // Auth Check
        const { data: authData, error: authError } = await supabase.auth.getUser()
        if (authError || !authData?.user) return { success: false, error: 'Unauthorized' }
        const user = authData.user

        // Admin Check
        const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
        if (profile?.role !== 'admin' && profile?.role !== 'owner') {
            return { success: false, error: 'Permission denied' }
        }
        // [MODIFIED] Delete from Google Calendar first
        const { data: existing } = await supabaseAdmin
            .from('lesson_schedules')
            .select('google_event_id, coach_id')
            .eq('id', scheduleId)
            .single()

        if (existing?.google_event_id) {
            try {
                const { deleteCalendarEvent, getAdminRefreshToken, getCoachRefreshToken } = await import('@/lib/google-calendar')
                // 優先的にそのコーチ自身のトークンを取得
                let token = await getCoachRefreshToken(supabaseAdmin, existing.coach_id)
                
                // 未連携の場合は管理者のトークンをフォールバックとして使用
                if (!token) {
                    token = await getAdminRefreshToken(supabaseAdmin)
                }

                if (token) {
                    await deleteCalendarEvent(token, existing.google_event_id)
                }
            } catch (calErr) {
                console.error('[rejectLessonSchedule] Googleカレンダー削除失敗:', calErr)
            }
        }

        // User requested to DELETE the schedule if rejected.
        const { error } = await supabaseAdmin
            .from('lesson_schedules')
            .delete()
            .eq('id', scheduleId)

        if (error) throw error

        revalidatePath('/admin/billing')
        // Also revalidate schedule pages since it's gone
        revalidatePath('/admin/schedule')
        revalidatePath('/coach/schedule')
        revalidatePath('/customers')

        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message }
    }
}

export async function checkStudentLessonStatus(studentId: string, dateStr: string, attendanceType?: string) {
    try {
        const supabase = await createClient()
        const supabaseAdmin = createAdminClient()
        const { data: authData, error: authError } = await supabase.auth.getUser()
        if (authError || !authData?.user) return { success: false, error: 'Unauthorized' }
        const user = authData.user
        const date = new Date(dateStr)
        const start = startOfMonth(date).toISOString()
        const end = endOfMonth(date).toISOString()

        const { data: student, error: studentError } = await supabaseAdmin
            .from('students')
            .select(`
                id,
                status,
                membership_started_at,
                created_at,
                current_tickets,
                second_student_name,
                is_two_person_lesson,
                apply_pair_pricing,
                membership_types!students_membership_type_id_fkey (
                    name,
                    id,
                    default_lesson_master_id,
                    monthly_lesson_limit,
                    max_rollover_limit,
                    is_package,
                    ticket_count,
                    default_lesson: lesson_masters!default_lesson_master_id (
                        id,
                        name,
                        unit_price,
                        pair_unit_price
                    ),
                    membership_type_lessons (
                        lesson_master_id,
                        unit_price,
                        pair_unit_price,
                        lesson_masters (
                            id,
                            name,
                            unit_price,
                            pair_unit_price
                        )
                    )
                )
            `).eq('id', studentId)
            .single()

        if (studentError || !student) throw new Error('Student not found')

        console.log(`[CheckStatus] Student: ${student.id} (${studentId}), Status: ${student.status}`)

        // @ts-ignore
        const membership = Array.isArray(student.membership_types) ? student.membership_types[0] : student.membership_types
        const { limit, maxRollover } = normalizeMembershipLimits(membership)
        let membershipName = membership?.name

        // Count
        const { currentTotal, effectiveLimit, rollover } = await calculateMonthlyUsage(
            supabaseAdmin,
            studentId,
            date,
            limit,
            maxRollover,
            student.membership_started_at, // Pass start date
            student.created_at // Pass created_at
        )

        let isOverage = false
        let availableLessons: any[] = []

        // [NEW] Trial Logic: If student is trial status (and no membership), return Trial Lessons
        const isTrialStudent = (student.status === 'trial_pending' || student.status === 'trial_confirmed' || student.status === 'trial_billed' || student.status === 'applied') && !membership
        if (isTrialStudent) {
            console.log(`[CheckStatus] Student is ${student.status}. Fetching Trial Lessons.`)

            // Fetch lessons with "体験" in name, ordered by display_order
            const { data: trialLessons, error: trialError } = await supabaseAdmin
                .from('lesson_masters')
                .select('id, name, unit_price, pair_unit_price')
                .ilike('name', '%体験%')
                .eq('active', true)
                .order('display_order', { ascending: true })

            if (trialError) {
                console.error('[CheckStatus] Error fetching trial lessons:', trialError)
            } else {
                console.log(`[CheckStatus] Found ${trialLessons?.length} trial lessons`)
            }

            availableLessons = trialLessons || []
            membershipName = '体験利用' // Override for UI display
            isOverage = true
        } else {
            // Normal Logic (Existing)

            // Logic Update:
            // 1. If active limit reached: Overage
            // 2. If 'Single Plan' or No Plan: Always Overage (Show selector)
            // [NEW] 3. If target date is BEFORE membership_started_at: Always Overage (Single Ticket behavior)

            // Check Start Date
            if (student.membership_started_at) {
                const startDate = new Date(student.membership_started_at)
                if (date < startDate) {
                    isOverage = true
                    console.log(`[CheckStatus] Pre-membership lesson. Date: ${date.toISOString()}, Start: ${startDate.toISOString()}`)
                }
            } else if (!membership && student.status !== 'trial_pending' && student.status !== 'trial_confirmed') {
                // [NEW] No active membership and not a trial -> Definitely Overage (Visitor or Next Month Starter)
                isOverage = true
                console.log(`[CheckStatus] No active membership. Setting to overage.`)
            }

            const isPackage = !!membership?.is_package

            if (!isOverage) {
                if (isPackage) {
                    // パッケージプランは、チケット残数が0以下の場合は超過（単発扱い）
                    isOverage = (student.current_tickets || 0) <= 0
                } else if (!membership || !limit || limit === 0 || (membershipName && membershipName.includes('単発'))) {
                    // 単発やプランなしは常に超過（単発扱い）
                    isOverage = true
                } else if (limit > 0 && currentTotal >= effectiveLimit) {
                    // 月謝プラン上限に達していても、振替チケットがあれば超過とはみなさない
                    isOverage = (student.current_tickets || 0) <= 0
                }
            } else {
                // すでに isOverage = true の場合（未入会期間など）も、チケットがあれば救済する（単発以外）
                if (student.current_tickets && student.current_tickets > 0) {
                    const isSinglePlan = !membership || !limit || limit === 0 || (membershipName && membershipName.includes('単発'))
                    // パッケージプラン、または通常の月謝プランの場合はチケットで救済可能
                    if (!isSinglePlan || isPackage) {
                        isOverage = false
                        console.log(`[CheckStatus] Overage prevented by available tickets: ${student.current_tickets}`)
                    }
                }
            }

            // Extract active lessons for this membership, prioritizing custom prices defined in recruitment
            // @ts-ignore
            const linkedLessons = membership?.membership_type_lessons?.map((mtl: any) => {
                if (!mtl.lesson_masters) return null
                return {
                    ...mtl.lesson_masters,
                    // Override with custom prices if defined
                    unit_price: mtl.unit_price !== null ? mtl.unit_price : mtl.lesson_masters.unit_price,
                    pair_unit_price: mtl.pair_unit_price !== null ? mtl.pair_unit_price : mtl.lesson_masters.pair_unit_price
                }
            }) || []

            availableLessons = linkedLessons.filter((l: any) => l) // filter nulls

            if (availableLessons.length === 0 && !membership) {
                // [NEW] If NO membership and NO linked lessons, show ALL active lessons
                console.log(`[CheckStatus] No membership found for student ${studentId}. Fetching all active lessons.`)
                const { data: allLessons } = await supabaseAdmin
                    .from('lesson_masters')
                    .select('id, name, unit_price, pair_unit_price')
                    .eq('active', true)
                    .order('display_order', { ascending: true })

                availableLessons = allLessons || []
            } else {
                // Ensure default lesson is included if exists
                // @ts-ignore
                const defaultLesson = membership?.default_lesson
                // @ts-ignore
                if (defaultLesson && !availableLessons.find(l => l.id === defaultLesson.id)) {
                    availableLessons.push(defaultLesson)
                }

                // [MODIFIED] 受講形式がペアの場合のみペア単価を適用
                const applyPairPrice = !!student.apply_pair_pricing && (attendanceType === 'both' || !attendanceType)
                if (applyPairPrice) {
                    availableLessons = availableLessons.map((l: any) => ({
                        ...l,
                        unit_price: calculateLessonPrice(l.unit_price, true, l.pair_unit_price)
                    }))
                }

                // Sort by name for consistency
                availableLessons.sort((a: any, b: any) => a.name.localeCompare(b.name))
            }
        }

        const isPackage = !!membership?.is_package
        const isSinglePlan = !membership || !limit || limit === 0 || (membershipName && membershipName.includes('単発')) || isPackage

        // パッケージ受講回数・残回数の集計
        let packageTotalCount = 0
        let packageUsedCount = 0
        let packageRemainingCount = 0

        if (isPackage) {
            // パッケージの総レッスン回数（ticket_count または プラン名から推論）
            const ticketCountFromPlan = (membership as any)?.ticket_count || 0
            if (ticketCountFromPlan > 0) {
                packageTotalCount = ticketCountFromPlan
            } else {
                const match = membershipName?.match(/全?(\d+)回/)
                if (match) {
                    packageTotalCount = parseInt(match[1], 10)
                } else {
                    packageTotalCount = 12
                }
            }

            // 1. 体験レッスンとlessonsテーブルの集計をPromise.allで並列実行して高速化
            const [schedulesRes, lessonsRes] = await Promise.all([
                supabaseAdmin
                    .from('lesson_schedules')
                    .select(`
                        id, start_time, notes, lesson_master_id,
                        lesson_masters ( is_trial )
                    `)
                    .eq('student_id', studentId),
                supabaseAdmin
                    .from('lessons')
                    .select(`
                        id, lesson_date, coach_comment, menu_description, lesson_master_id,
                        lesson_masters ( is_trial )
                    `)
                    .eq('student_id', studentId)
            ])

            const allStudentSchedules = schedulesRes.data
            const nonTrialSchedules = (allStudentSchedules || []).filter((s: any) => {
                const isTrialMaster = s.lesson_masters?.is_trial === true
                const isTrialNote = (s.notes || '').includes('体験レッスン') || (s.notes || '').includes('体験予約')
                return !isTrialMaster && !isTrialNote
            })

            const allStudentLessons = lessonsRes.data
            const nonTrialLessons = (allStudentLessons || []).filter((l: any) => {
                const isTrialMaster = l.lesson_masters?.is_trial === true
                const isTrialContent = (l.coach_comment || '').includes('体験') || (l.menu_description || '').includes('体験')
                return !isTrialMaster && !isTrialContent
            })

            // 日付単位で重複排除して正確な消化回数を算出
            const uniqueLessonDates = new Set<string>()
            nonTrialSchedules.forEach((s: any) => {
                if (s.start_time) {
                    const datePart = s.start_time.split('T')[0]
                    uniqueLessonDates.add(datePart)
                }
            })
            nonTrialLessons.forEach((l: any) => {
                if (l.lesson_date) {
                    const datePart = l.lesson_date.split('T')[0]
                    uniqueLessonDates.add(datePart)
                }
            })

            packageUsedCount = uniqueLessonDates.size
            packageRemainingCount = Math.max(0, packageTotalCount - packageUsedCount)
        }

        return {
            success: true,
            isOverage,
            limit: isSinglePlan ? 0 : effectiveLimit,
            baseLimit: isSinglePlan ? 0 : limit,
            rollover: isSinglePlan ? 0 : rollover,
            count: currentTotal,
            currentTickets: student.current_tickets || 0,
            membershipName,
            defaultLessonId: membership?.default_lesson_master_id,
            availableLessons,
            isPackage,
            packageTotalCount,
            packageUsedCount,
            packageRemainingCount
        }

    } catch (error: any) {
        console.error('checkStatus Error:', error)
        return { success: false, error: error.message }
    }
}

export async function approveLessonScheduleManually(scheduleId: string) {
    try {
        const supabase = await createClient()
        const supabaseAdmin = createAdminClient()

        // Auth Check
        const { data: authData, error: authError } = await supabase.auth.getUser()
        if (authError || !authData?.user) return { success: false, error: 'Unauthorized' }
        const user = authData.user

        // Admin Check
        const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
        if (profile?.role !== 'admin' && profile?.role !== 'owner') {
            return { success: false, error: 'Permission denied' }
        }

        console.log('[ApproveManually] Updating to paid status:', scheduleId)

        const { error } = await supabaseAdmin
            .from('lesson_schedules')
            .update({
                billing_status: 'paid',
                payment_intent_id: 'manual_approval', // Track that it was manual
                notes: `[手動承認] ${new Date().toLocaleString('ja-JP')} に管理者により手動で決済済みに更新されました。`
            })
            .eq('id', scheduleId)

        if (error) throw error

        try {
            revalidatePath('/admin/billing')
            revalidatePath('/admin/approvals')
        } catch {
            // ignore revalidate errors
        }
        return { success: true }
    } catch (error: any) {
        console.error('[ApproveManually] Error:', error)
        return { success: false, error: error?.message || '手動決済承認処理に失敗しました' }
    }
}
