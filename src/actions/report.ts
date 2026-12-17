'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import * as z from 'zod'
import { emailService } from '@/lib/email'
import { stripe } from '@/lib/stripe'
import { calculateCoachRate, LessonData } from '@/lib/reward-system'
import { startOfMonth, endOfMonth, subMonths } from 'date-fns'
import { syncLineDisplayNameForStudent } from '@/lib/line-display-name-service'

// 施設名から施設利用料と精算方式（報酬込 vs 立替経費精算）を安全に解決するヘルパー
async function getFacilityFeeInfo(supabaseClient: any, locationName: string): Promise<{
    facilityId: string | null
    facilityFee: number
    feePaymentType: 'reward' | 'expense'
}> {
    if (!locationName || locationName === 'キャンセル') {
        return { facilityId: null, facilityFee: 0, feePaymentType: 'reward' }
    }

    let { data: facility, error } = await supabaseClient
        .from('facilities')
        .select('id, is_facility_fee_applied, facility_fee, fee_payment_type')
        .eq('name', locationName)
        .maybeSingle()

    // 新規カラム未適用環境へのフォールバック
    if (error && (error.code === '42703' || error.code === 'PGRST204' || error.message?.includes('facility_fee'))) {
        const fallback = await supabaseClient
            .from('facilities')
            .select('id, is_facility_fee_applied')
            .eq('name', locationName)
            .maybeSingle()
        facility = fallback.data
    }

    if (!facility) {
        return { facilityId: null, facilityFee: 0, feePaymentType: 'reward' }
    }

    const fee = typeof facility.facility_fee === 'number'
        ? facility.facility_fee
        : (facility.is_facility_fee_applied ? 1500 : 0)
    const paymentType: 'reward' | 'expense' = facility.fee_payment_type === 'expense' ? 'expense' : 'reward'

    return {
        facilityId: facility.id || null,
        facilityFee: fee,
        feePaymentType: paymentType
    }
}

export async function getCalculatedLessonAmounts(
    supabaseAdmin: any,
    coachId: string,
    studentId: string | null | undefined,
    lessonMasterId: string,
    lessonDate: string,
    location: string,
    attendanceType: string
) {
    // 1. コーチの情報を取得
    const { data: coachProfile } = await supabaseAdmin
        .from('profiles')
        .select('role, override_coach_rank, distant_reward_fee')
        .eq('id', coachId)
        .single()

    // 2. 施設情報を取得（可変利用料・精算方式対応）
    const { facilityId, facilityFee, feePaymentType } = await getFacilityFeeInfo(supabaseAdmin, location)

    // 3. レッスンマスタの取得
    const { data: master } = await supabaseAdmin
        .from('lesson_masters')
        .select('id, name, unit_price, pair_unit_price, is_trial')
        .eq('id', lessonMasterId)
        .single()

    if (!master) {
        throw new Error('指定されたレッスンマスタが見つかりません')
    }

    // 4. 生徒情報およびプランコーチ報酬の取得
    let studentInfo: any = null
    let planBaseRewardPrice: number | null = null
    let planBaseUnitPrice: number | null = null
    let planBasePairUnitPrice: number | null = null

    if (studentId) {
        const { data: student } = await supabaseAdmin
            .from('students')
            .select(`
                id,
                apply_pair_pricing,
                is_two_person_lesson,
                is_default_distant_option,
                membership_type_id
            `)
            .eq('id', studentId)
            .single()

        studentInfo = student

        if (student?.membership_type_id) {
            const { data: config } = await supabaseAdmin
                .from('membership_type_lessons')
                .select('reward_price, unit_price, pair_unit_price')
                .eq('membership_type_id', student.membership_type_id)
                .eq('lesson_master_id', lessonMasterId)
                .maybeSingle()

            if (config) {
                if (config.reward_price !== null && config.reward_price !== undefined) {
                    // プランに報酬単価が設定されている場合は、コーチレートを適用して計算する基本単価として扱う
                    planBaseRewardPrice = config.reward_price
                }
                if (config.unit_price !== null && config.unit_price !== undefined) {
                    planBaseUnitPrice = config.unit_price
                }
                if (config.pair_unit_price !== null && config.pair_unit_price !== undefined) {
                    planBasePairUnitPrice = config.pair_unit_price
                }
            }
        }
    }

    // 5. コーチの適用レート計算
    let rate = 0.50
    const referenceDate = new Date(lessonDate)
    const rankStart = startOfMonth(subMonths(referenceDate, 3))
    const rankEnd = endOfMonth(subMonths(referenceDate, 1))

    if (coachProfile?.role === 'admin' || coachProfile?.role === 'owner') {
        rate = 1.0
    } else {
        // 過去3ヶ月の実績をロード
        const { data: pastLessons } = await supabaseAdmin
            .from('lessons')
            .select('coach_id, lesson_date')
            .eq('coach_id', coachId)
            .gte('lesson_date', rankStart.toISOString())
            .lte('lesson_date', rankEnd.toISOString())

        rate = calculateCoachRate(
            coachId,
            (pastLessons as any) || [],
            referenceDate,
            coachProfile?.override_coach_rank
        )
    }

    // 6. 基本受講料（base_price）の決定
    let basePrice = planBaseUnitPrice !== null ? planBaseUnitPrice : master.unit_price
    const isPair = !!studentInfo?.is_two_person_lesson && (attendanceType === 'both' || !attendanceType)
    const applyPairPrice = !!studentInfo?.apply_pair_pricing && isPair
    if (applyPairPrice) {
        basePrice = planBasePairUnitPrice !== null ? planBasePairUnitPrice : (master.pair_unit_price ?? basePrice)
    }

    // 7. 基本報酬（base_reward）の決定
    let baseReward = 0
    if (coachProfile?.role === 'admin' || coachProfile?.role === 'owner') {
        baseReward = basePrice + facilityFee
    } else if (master.is_trial) {
        // 体験レッスン（90分体験の特別ランクは7,000円）
        const is90Min = master.name?.includes('90') || (master.unit_price && master.unit_price >= 9000)
        if (rate === 1.0) {
            baseReward = basePrice
        } else if (Math.abs(rate - 0.7000001) < 0.00000001) {
            baseReward = is90Min ? 7000 : 5000 // 特別ランク (60分: 5,000円, 90分: 7,000円)
        } else {
            baseReward = is90Min ? 6750 : 4500 // 通常ランク (60分: 4,500円, 90分: 6,750円)
        }
    } else if (planBaseRewardPrice !== null) {
        // プラン報酬設定額にコーチの報酬率を適用する
        baseReward = Math.floor(planBaseRewardPrice * rate)
    } else {
        baseReward = Math.floor(basePrice * rate)
    }

    // ペアレッスン手当 (通常レッスンかつ2人出席時のみ)
    if (studentInfo?.is_two_person_lesson && !master.is_trial && (attendanceType === 'both' || !attendanceType)) {
        baseReward += 1000
    }

    // 施設利用料（精算方式が 'expense' の場合は立替経費精算として別枠計上し、課税報酬には含めない）
    const expenseReimbursement = (facilityFee > 0 && feePaymentType === 'expense') ? facilityFee : 0
    if (facilityFee > 0 && feePaymentType !== 'expense') {
        baseReward += facilityFee
    }

    // 8. 遠方対応オプションの判定
    const isActualDistantOption = !!studentInfo?.is_default_distant_option && !master.is_trial

    return {
        base_price: basePrice,
        base_reward: baseReward,
        facility_id: facilityId,
        facility_fee: facilityFee,
        expense_reimbursement: expenseReimbursement,
        is_actual_distant_option: isActualDistantOption
    }
}


const formSchema = z.object({
    student_id: z.string().optional(),
    student_name: z.string().min(1, '生徒名は必須です'),
    lesson_date: z.string(), // ISO string from frontend
    lesson_master_id: z.string().min(1, 'レッスンの種類を選択してください'),
    location: z.string().min(1, '場所は必須です'),
    menu_description: z.string().optional(),
    coach_comment: z.string().optional(),
    price: z.number().min(0),
    billing_price: z.number().min(0).optional(),
    schedule_id: z.string().optional(),
    attendance_type: z.string().optional(),
})

type FormValues = z.infer<typeof formSchema>

export async function submitLessonReport(values: FormValues) {
    const supabase = await createClient()

    // 1. Authenticate User
    const { data: authData } = await supabase.auth.getUser()
    const user = authData?.user
    if (!user) {
        return { success: false, error: 'Unauthorized' }
    }

    // 2. Validate Input
    const parsed = formSchema.safeParse(values)
    if (!parsed.success) {
        const errors = parsed.error.flatten().fieldErrors
        const firstError = Object.values(errors).flat()[0]
        return { success: false, error: firstError || '入力内容が正しくありません' }
    }
    const data = parsed.data

    // 2.2 Add Facility Fee based on location
    const { facilityFee } = await getFacilityFeeInfo(supabase, data.location)
    data.price = data.price + facilityFee

    // 2.5 Determine Billing Price
    let billingPrice = data.price
    let isMonthlyMember = false
    if (data.student_id) {
        // PGRST201 回避のため外部キー制約名を明示する
        const { data: student } = await supabase
            .from('students')
            .select('membership_types!students_membership_type_id_fkey ( name, fee, is_package )')
            .eq('id', data.student_id)
            .single()

        const membership = Array.isArray(student?.membership_types)
            ? student.membership_types[0]
            : student?.membership_types

        // 単発（年額システム管理料あり）やパッケージは月謝会員ではないため除外する
        const isSingleOrPackage = Boolean(membership?.is_package) || Boolean(membership?.name?.includes('単発'))
        // If Monthly Member (Fee > 0), Billing Price is 0 (Included in Sub) plus facility fee
        if (membership && membership.fee > 0 && !isSingleOrPackage) {
            billingPrice = facilityFee
            isMonthlyMember = true
        }
    }

    try {
        const { createAdminClient } = await import('@/lib/supabase/admin')
        const supabaseAdmin = createAdminClient()

        // 報酬・請求金額の計算
        const { base_price, base_reward, facility_id, facility_fee, expense_reimbursement, is_actual_distant_option } = 
            await getCalculatedLessonAmounts(
                supabaseAdmin,
                user.id,
                data.student_id,
                data.lesson_master_id,
                data.lesson_date,
                data.location,
                data.attendance_type || 'both'
            )

        // 3. Insert into Supabase using Admin Client
        const insertPayload: any = {
            coach_id: user.id,
            student_id: data.student_id || null,
            student_name: data.student_name,
            lesson_master_id: data.lesson_master_id,
            lesson_date: data.lesson_date, // Already ISO string
            location: data.location,
            menu_description: data.menu_description || '',
            coach_comment: data.coach_comment || '',
            price: data.price,
            billing_price: billingPrice,
            attendance_type: data.attendance_type || 'both',
            base_price,
            base_reward,
            facility_id,
            facility_fee,
            expense_reimbursement,
            is_actual_distant_option
        }

        let { data: insertedLesson, error: dbError } = await supabaseAdmin.from('lessons').insert(insertPayload).select('id').single()

        if (dbError && (dbError.code === '42703' || dbError.code === 'PGRST204' || dbError.message?.includes('expense_reimbursement'))) {
            delete insertPayload.facility_fee
            delete insertPayload.expense_reimbursement
            const fallbackRes = await supabaseAdmin.from('lessons').insert(insertPayload).select('id').single()
            insertedLesson = fallbackRes.data
            dbError = fallbackRes.error
        }

        if (dbError) {
            console.error('Database Insertion Error:', dbError)
            throw new Error(`データベース保存エラー: ${dbError.message}`)
        }

        const newLessonId = insertedLesson?.id

        // Mark the original schedule as reported
        if (data.schedule_id) {
            const { createAdminClient } = await import('@/lib/supabase/admin')
            const supabaseAdmin = createAdminClient()
            
            // スケジュールに設定する price を決定する
            // 月謝会員なら基本料 (base_price)、単発会員（isMonthlyMemberがfalse）なら総額 (billingPrice = data.price)
            const schedulePrice = isMonthlyMember ? base_price : billingPrice

            await supabaseAdmin.from('lesson_schedules').update({ 
                is_reported: true,
                price: schedulePrice,
                lesson_master_id: data.lesson_master_id
            }).eq('id', data.schedule_id)

            // 単発レッスン・追加レッスンの自動請求追加
            try {
                const { data: schedule, error: scheduleError } = await supabaseAdmin
                    .from('lesson_schedules')
                    .select(`
                        id,
                        is_overage,
                        billing_status,
                        stripe_invoice_id,
                        lesson_master:lesson_masters (
                            is_trial
                        )
                    `)
                    .eq('id', data.schedule_id)
                    .single()

                if (scheduleError) {
                    console.error('Error fetching schedule for auto-billing check:', scheduleError)
                } else if (schedule) {
                    const isOverage = schedule.is_overage
                    const isTrial = (schedule.lesson_master as any)?.is_trial === true
                    const isAlreadyPaid = schedule.billing_status === 'paid'
                    const hasPreIssuedInvoice = !!schedule.stripe_invoice_id || schedule.billing_status === 'awaiting_payment'

                    console.log(`[Auto-Billing Check] Schedule ${data.schedule_id}: isOverage=${isOverage}, isTrial=${isTrial}, isAlreadyPaid=${isAlreadyPaid}, hasPreIssuedInvoice=${hasPreIssuedInvoice}`)

                    // 二重請求防止: 既に事前決済済み・または個別請求書発行済みのスケジュールや体験レッスンは自動請求から除外
                    if (isOverage && !isTrial && !isAlreadyPaid && !hasPreIssuedInvoice) {
                        console.log(`[Auto-Billing] Triggering createStripeInvoiceItemOnly for schedule ${data.schedule_id}`)
                        const { createStripeInvoiceItemOnly } = await import('@/actions/stripe')
                        const billingResult = await createStripeInvoiceItemOnly(data.schedule_id)
                        if (billingResult.success) {
                            console.log(`[Auto-Billing] Successfully registered invoice item for schedule ${data.schedule_id}`)
                            
                            // 単発会員の場合は、Stripeで作成された請求アイテムIDを lessons テーブル側にも保存して二重請求を防ぐ
                            if (!isMonthlyMember && billingResult.invoiceItemId) {
                                await supabaseAdmin.from('lessons')
                                    .update({ stripe_invoice_item_id: billingResult.invoiceItemId })
                                    .eq('id', newLessonId)
                                console.log(`[Auto-Billing] Synced stripe_invoice_item_id to lesson ${newLessonId}`)
                            }
                        } else {
                            console.error(`[Auto-Billing] Failed to register invoice item:`, billingResult.error)
                        }
                    }
                }
            } catch (autoBillingError) {
                console.error('[Auto-Billing] Error in auto-billing process:', autoBillingError)
            }
        }

        // 4. 管理者通知（メール設定のlesson_report_sentトリガー経由）
        try {
            const toAddress = process.env.REPORT_NOTIFICATION_EMAIL || process.env.SMTP_USER

            if (toAddress) {
                // レッスン名・コーチ名を取得
                const { data: lessonMaster } = await supabase
                    .from('lesson_masters')
                    .select('name, is_trial')
                    .eq('id', data.lesson_master_id)
                    .single()

                const { data: profile } = await supabase
                    .from('profiles')
                    .select('full_name')
                    .eq('id', user.id)
                    .single()

                const lessonName = lessonMaster?.name || '不明なレッスン'
                const coachName = profile?.full_name || 'コーチ'
                const dateStr = new Date(data.lesson_date).toLocaleDateString('ja-JP', {
                    year: 'numeric', month: 'long', day: 'numeric', weekday: 'short'
                })

                // lesson_report_sentトリガー経由で送信
                // テンプレート変数として以下が利用可能:
                // {{coach_name}} {{student_name}} {{lesson_date}} {{location}} {{lesson_type}} {{price}} {{description}}
                await emailService.sendTriggerEmail('lesson_report_sent', toAddress, {
                    coach_name: coachName,
                    student_name: data.student_name,
                    lesson_date: dateStr,
                    location: data.location,
                    lesson_type: lessonName,
                    price: data.price.toLocaleString() + '円',
                    description: data.menu_description || '(なし)',
                })
            }
        } catch (emailError) {
            console.error('Error sending report notification email:', emailError)
            // メール失敗しても処理を続行
        }

        // 4.5 コーチ専用チャットスペースへの受付完了・控え通知
        try {
            const { notifyCoachLessonReportSubmitted } = await import('@/lib/coach-notifications')
            await notifyCoachLessonReportSubmitted(supabaseAdmin, {
                coachId: user.id,
                studentName: data.student_name,
                studentId: data.student_id,
                lessonDate: data.lesson_date,
                location: data.location,
                lessonMasterId: data.lesson_master_id,
                menuDescription: data.menu_description,
                scheduleId: data.schedule_id,
                attendanceType: data.attendance_type
            })
        } catch (coachChatError) {
            console.error('Error sending coach report notification:', coachChatError)
        }

        // 4.6 生徒へのLINEフィードバック自動通知（LINE連携済みの場合）
        if (data.student_id && newLessonId) {
            try {
                await sendLessonReportLineNotification({
                    supabaseAdmin,
                    studentId: data.student_id,
                    studentName: data.student_name,
                    coachId: user.id,
                    lessonDate: data.lesson_date,
                    location: data.location,
                    comment: data.menu_description || data.coach_comment || '',
                    lessonId: newLessonId,
                })
            } catch (feedbackLineErr) {
                console.error('[Lesson Report] Failed to send feedback LINE notification:', feedbackLineErr)
            }
        }

        // 5. 体験レッスンの場合、生徒のステータスを更新
        if (data.student_id) {
            const { createAdminClient } = await import('@/lib/supabase/admin')
            const supabaseAdmin = createAdminClient()

            // lesson_masters の情報を取得（メール通知ブロックの外で取得している場合もあるが、確実を期す）
            const { data: masterInfo } = await supabaseAdmin
                .from('lesson_masters')
                .select('name, is_trial')
                .eq('id', data.lesson_master_id)
                .single()

            if (masterInfo?.is_trial) {
                const { data: student } = await supabaseAdmin
                    .from('students')
                    .select('full_name, status, coach_id, line_user_id')
                    .eq('id', data.student_id)
                    .single()

                if (student && student.status !== 'trial_done' && student.status !== 'active') {
                    await supabaseAdmin
                        .from('students')
                        .update({ status: 'trial_done' })
                        .eq('id', data.student_id)
                    console.log(`[Status Update] Student ${data.student_id} status updated to trial_done`)

                    if (student.line_user_id) {
                        await syncLineDisplayNameForStudent({
                            studentId: data.student_id,
                            prev: {
                                name: student.full_name,
                                lineUserId: student.line_user_id,
                                status: student.status,
                                coachId: student.coach_id || null,
                            },
                            next: {
                                name: student.full_name,
                                lineUserId: student.line_user_id,
                                status: 'trial_done',
                                coachId: student.coach_id || null,
                            },
                        })
                    }

                    // Make Webhookをトリガー
                    await triggerMakeTrialDoneWebhook(data.student_id, user.id, {
                        student_name: data.student_name,
                        lesson_date: data.lesson_date,
                        location: data.location,
                        lesson_type: masterInfo?.name || '体験レッスン',
                        price: data.price,
                        description: data.menu_description || ''
                    });
                }

                // 5.4 体験後ステップ配信の進行テーブルへ自動同期（冪等・非ブロッキング）
                try {
                    const { syncTrialDoneStudentsToProgress } = await import('@/lib/line-marketing-service');
                    await syncTrialDoneStudentsToProgress({ studentId: data.student_id });
                } catch (syncErr) {
                    console.error('[Lesson Report] Failed to sync student to step progress:', syncErr);
                }

                // 5.5 体験レッスン終了後フォローメッセージを生徒のLINEへ自動送信
                try {
                    const { sendTrialLessonFollowupLineMessage } = await import('@/lib/line-trial-followup');
                    await sendTrialLessonFollowupLineMessage({
                        studentId: data.student_id,
                        coachId: user.id,
                        lessonId: newLessonId,
                        lessonDate: data.lesson_date,
                        location: data.location,
                    });
                } catch (followupErr) {
                    console.error('[Lesson Report] Failed to send trial followup LINE message:', followupErr);
                }
            }
        }

        // 6. Googleスプレッドシートへのレッスン報告記録（非ブロッキング）
        await recordLessonReportToSpreadsheetAsync({
            lessonId: newLessonId,
            lessonDate: data.lesson_date,
            coachId: user.id,
            studentId: data.student_id,
            studentName: data.student_name,
            lessonMasterId: data.lesson_master_id,
            location: data.location,
            price: data.price,
            billingPrice: billingPrice,
            attendanceType: data.attendance_type || 'both',
            menuDescription: data.menu_description || '',
        })

        revalidatePath('/coach')
        revalidatePath('/coach/leads')
        return { success: true, lessonId: newLessonId }


    } catch (error: any) {
        console.error('Submission Error:', error)
        return { success: false, error: error.message || 'データ保存中にエラーが発生しました' }
    }
}

export async function deleteLessonReport(lessonId: string) {
    const supabase = await createClient()
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const supabaseAdmin = createAdminClient()

    const { data: authData } = await supabase.auth.getUser()
    const user = authData?.user
    if (!user) return { success: false, error: 'Unauthorized' }

    // Admin Check
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
    if (profile?.role !== 'admin' && profile?.role !== 'owner') {
        return { success: false, error: '権限がありません' }
    }

    try {
        // 1. Check for Stripe Invoice Item
        const { data: lesson } = await supabaseAdmin
            .from('lessons')
            .select('stripe_invoice_item_id')
            .eq('id', lessonId)
            .single()

        if (lesson?.stripe_invoice_item_id) {
            try {
                await stripe.invoiceItems.del(lesson.stripe_invoice_item_id)
            } catch (stripeError: any) {
                console.error('Stripe Delete Error:', stripeError)
                if (stripeError.code !== 'resource_missing') {
                    throw new Error('Stripe請求項目の削除に失敗しました（すでに請求書が確定している可能性があります）')
                }
            }
        }

        const { error } = await supabaseAdmin.from('lessons').delete().eq('id', lessonId)
        if (error) throw error

        revalidatePath('/admin/reports')
        return { success: true }
    } catch (error: any) {
        console.error('Delete Error:', error)
        return { success: false, error: error.message || '削除に失敗しました' }
    }
}


export async function updateLessonReport(lessonId: string, values: FormValues) {
    const supabase = await createClient()
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const supabaseAdmin = createAdminClient()

    const { data: authData } = await supabase.auth.getUser()
    const user = authData?.user
    if (!user) return { success: false, error: 'Unauthorized' }

    // Admin or Owner Check
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
    const isAdmin = profile?.role === 'admin'

    // Fetch the lesson to check ownership
    const { data: lesson } = await supabaseAdmin
        .from('lessons')
        .select('coach_id')
        .eq('id', lessonId)
        .single()

    if (!isAdmin && lesson?.coach_id !== user.id) {
        return { success: false, error: '権限がありません' }
    }

    const parsed = formSchema.safeParse(values)
    if (!parsed.success) {
        console.error('Validation error:', parsed.error.flatten())
        return { success: false, error: '入力内容に誤りがあります: ' + JSON.stringify(parsed.error.flatten().fieldErrors) }
    }
    const data = parsed.data

    const { data: master } = await supabaseAdmin
        .from('lesson_masters')
        .select('unit_price, pair_unit_price')
        .eq('id', data.lesson_master_id)
        .single()

    const { facilityFee } = await getFacilityFeeInfo(supabaseAdmin, data.location)

    // ペア価格を適用するか判定
    let basePrice = master?.unit_price ?? data.price
    if (data.student_id) {
        const { data: student } = await supabaseAdmin
            .from('students')
            .select('apply_pair_pricing')
            .eq('id', data.student_id)
            .single()

        const applyPairPrice = !!student?.apply_pair_pricing && (data.attendance_type === 'both' || !data.attendance_type)
        if (applyPairPrice && master?.pair_unit_price) {
            basePrice = master.pair_unit_price
        }
    }

    data.price = basePrice + facilityFee

    // Recalculate billing price only if not provided
    let billingPrice = data.billing_price

    if (billingPrice === undefined) {
        billingPrice = data.price
        if (data.student_id) {
            // PGRST201 回避のため外部キー制約名を明示し、単発・パッケージ除外用の項目を取得する
            const { data: student } = await supabaseAdmin
                .from('students')
                .select('membership_types!students_membership_type_id_fkey ( name, fee, is_package )')
                .eq('id', data.student_id)
                .single()

            const membership = Array.isArray(student?.membership_types)
                ? student.membership_types[0]
                : student?.membership_types

            // 単発（年額システム管理料あり）やパッケージは月謝会員ではないため除外する
            const isSingleOrPackage = Boolean(membership?.is_package) || Boolean(membership?.name?.includes('単発'))
            if (membership && membership.fee > 0 && !isSingleOrPackage) {
                billingPrice = facilityFee
            }
        }
    }

    try {
        console.log('Updating lesson report:', lessonId, {
            lesson_master_id: data.lesson_master_id,
            price: data.price,
            billing_price: billingPrice,
            attendance_type: data.attendance_type
        })

        // 報酬・請求金額の計算
        const { base_price, base_reward, facility_id, is_actual_distant_option } = 
            await getCalculatedLessonAmounts(
                supabaseAdmin,
                lesson?.coach_id || user.id,
                data.student_id,
                data.lesson_master_id,
                data.lesson_date,
                data.location,
                data.attendance_type || 'both'
            )

        const { error } = await supabaseAdmin.from('lessons').update({
            student_id: data.student_id || null,
            student_name: data.student_name,
            lesson_master_id: data.lesson_master_id,
            lesson_date: data.lesson_date,
            location: data.location,
            menu_description: data.menu_description || '',
            coach_comment: data.coach_comment || '',
            price: data.price,
            billing_price: billingPrice,
            attendance_type: data.attendance_type || 'both',
            base_price,
            base_reward,
            facility_id,
            is_actual_distant_option
        }).eq('id', lessonId)

        if (error) {
            console.error('Supabase Update Error:', error)
            return { success: false, error: 'DBエラー: ' + error.message }
        }

        // Googleスプレッドシートへのレッスン報告記録（非ブロッキング）
        await recordLessonReportToSpreadsheetAsync({
            lessonId,
            lessonDate: data.lesson_date,
            coachId: lesson?.coach_id || user.id,
            studentId: data.student_id,
            studentName: data.student_name,
            lessonMasterId: data.lesson_master_id,
            location: data.location,
            price: data.price,
            billingPrice,
            attendanceType: data.attendance_type || 'both',
            menuDescription: data.menu_description || '',
        })

        revalidatePath('/admin/reports')
        revalidatePath('/admin/finance/payouts')
        revalidatePath('/coach')
        revalidatePath('/finance')
        return { success: true }
    } catch (error: any) {
        console.error('Update Error:', error)
        return { success: false, error: error.message || '予期せぬエラーが発生しました' }
    }
}

const publicFormSchema = z.object({
    coach_id: z.string().min(1, 'コーチを選択してください'),
    student_id: z.string().optional(),
    student_name: z.string().min(1, '生徒名は必須です'),
    lesson_date: z.string(), // ISO string
    lesson_master_id: z.string().min(1, 'レッスンの種類を選択してください'),
    location: z.string().min(1, '場所は必須です'),
    menu_description: z.string().optional(),
    price: z.number().min(0),
})

type PublicFormValues = z.infer<typeof publicFormSchema>

export async function submitPublicLessonReport(values: PublicFormValues) {
    const supabase = await createClient()

    // 1. Validate Input
    const parsed = publicFormSchema.safeParse(values)
    if (!parsed.success) {
        return { success: false, error: '入力内容が正しくありません', details: parsed.error.flatten() }
    }
    const data = parsed.data

    const { facilityFee } = await getFacilityFeeInfo(supabase, data.location)
    data.price = data.price + facilityFee

    try {
        const { createAdminClient } = await import('@/lib/supabase/admin')
        const supabaseAdmin = createAdminClient()

        // 報酬・請求金額の計算
        const { base_price, base_reward, facility_id, facility_fee, expense_reimbursement, is_actual_distant_option } = 
            await getCalculatedLessonAmounts(
                supabaseAdmin,
                data.coach_id,
                data.student_id,
                data.lesson_master_id,
                data.lesson_date,
                data.location,
                'both'
            )

        // 請求金額計算（月会員は施設利用料のみ）
        let billingPrice = data.price
        if (data.student_id) {
            // PGRST201 回避のため外部キー制約名を明示する
            const { data: student } = await supabaseAdmin
                .from('students')
                .select('membership_types!students_membership_type_id_fkey ( name, fee, is_package )')
                .eq('id', data.student_id)
                .single()

            const membership = Array.isArray(student?.membership_types)
                ? student.membership_types[0]
                : student?.membership_types

            const isSingleOrPackage = Boolean(membership?.is_package) || Boolean(membership?.name?.includes('単発'))
            if (membership && membership.fee > 0 && !isSingleOrPackage) {
                billingPrice = facilityFee
            }
        }

        // 2. Insert into Supabase using Admin Client directly
        const { data: insertedLesson, error: dbError } = await supabaseAdmin.from('lessons').insert({
            coach_id: data.coach_id,
            student_id: data.student_id || null,
            student_name: data.student_name,
            lesson_master_id: data.lesson_master_id,
            lesson_date: data.lesson_date,
            location: data.location,
            menu_description: data.menu_description || '',
            coach_comment: '',
            price: data.price,
            billing_price: billingPrice,
            attendance_type: 'both',
            base_price,
            base_reward,
            facility_id,
            facility_fee,
            expense_reimbursement,
            is_actual_distant_option
        }).select('id').single()

        if (dbError) throw dbError

        const newId = insertedLesson?.id

        const { data: lessonMaster } = await supabaseAdmin
            .from('lesson_masters')
            .select('name, is_trial')
            .eq('id', data.lesson_master_id)
            .single()

        // 3. 体験レッスンの場合、生徒のステータスを更新
        if (data.student_id) {
            const { createAdminClient } = await import('@/lib/supabase/admin')
            const supabaseAdmin = createAdminClient()

            if (lessonMaster?.is_trial) {
                const { data: student } = await supabaseAdmin
                    .from('students')
                    .select('full_name, status, coach_id, line_user_id')
                    .eq('id', data.student_id)
                    .single()

                if (student && student.status !== 'trial_done' && student.status !== 'active') {
                    await supabaseAdmin
                        .from('students')
                        .update({ status: 'trial_done' })
                        .eq('id', data.student_id)
                    console.log(`[Public Status Update] Student ${data.student_id} status updated to trial_done`)

                    if (student.line_user_id) {
                        await syncLineDisplayNameForStudent({
                            studentId: data.student_id,
                            prev: {
                                name: student.full_name,
                                lineUserId: student.line_user_id,
                                status: student.status,
                                coachId: student.coach_id || null,
                            },
                            next: {
                                name: student.full_name,
                                lineUserId: student.line_user_id,
                                status: 'trial_done',
                                coachId: student.coach_id || null,
                            },
                        })
                    }

                    // Make Webhookをトリガー
                    await triggerMakeTrialDoneWebhook(data.student_id, data.coach_id, {
                        student_name: data.student_name,
                        lesson_date: data.lesson_date,
                        location: data.location,
                        lesson_type: lessonMaster?.name || '体験レッスン',
                        price: data.price,
                        description: data.menu_description || ''
                    });
                }

                // 体験後ステップ配信の進行テーブルへ自動同期（冪等・非ブロッキング）
                try {
                    const { syncTrialDoneStudentsToProgress } = await import('@/lib/line-marketing-service');
                    await syncTrialDoneStudentsToProgress({ studentId: data.student_id });
                } catch (syncErr) {
                    console.error('[Public Lesson Report] Failed to sync student to step progress:', syncErr);
                }

                // 体験レッスン終了後フォローメッセージを生徒のLINEへ自動送信
                try {
                    const { sendTrialLessonFollowupLineMessage } = await import('@/lib/line-trial-followup');
                    await sendTrialLessonFollowupLineMessage({
                        studentId: data.student_id,
                        coachId: data.coach_id,
                        lessonId: newId,
                        lessonDate: data.lesson_date,
                        location: data.location,
                    });
                } catch (followupErr) {
                    console.error('[Public Lesson Report] Failed to send trial followup LINE message:', followupErr);
                }
            }
        }

        // 4. 管理者通知（メール設定のlesson_report_sentトリガー経由）
        const toAddress = process.env.REPORT_NOTIFICATION_EMAIL || process.env.SMTP_USER

        if (toAddress) {

            const { data: coach } = await supabase
                .from('profiles')
                .select('full_name')
                .eq('id', data.coach_id)
                .single()

            const lessonName = lessonMaster?.name || '不明なレッスン'
            const coachName = coach?.full_name || 'コーチ'
            const dateStr = new Date(data.lesson_date).toLocaleDateString('ja-JP', {
                year: 'numeric', month: 'long', day: 'numeric', weekday: 'short'
            })

            // lesson_report_sentトリガー経由で送信
            await emailService.sendTriggerEmail('lesson_report_sent', toAddress, {
                coach_name: coachName,
                student_name: data.student_name,
                lesson_date: dateStr,
                location: data.location,
                lesson_type: lessonName,
                price: data.price.toLocaleString() + '円',
                description: data.menu_description || '(なし)',
            })
        }

        // 5. コーチ専用チャットスペースへの受付完了・控え通知
        try {
            const { notifyCoachLessonReportSubmitted } = await import('@/lib/coach-notifications')
            await notifyCoachLessonReportSubmitted(supabaseAdmin, {
                coachId: data.coach_id,
                studentName: data.student_name,
                studentId: data.student_id,
                lessonDate: data.lesson_date,
                location: data.location,
                lessonMasterId: data.lesson_master_id,
                menuDescription: data.menu_description,
                scheduleId: null,
                attendanceType: 'both'
            })
        } catch (coachChatError) {
            console.error('Error sending coach report notification in public report:', coachChatError)
        }

        // 6. Googleスプレッドシートへのレッスン報告記録（非ブロッキング）
        await recordLessonReportToSpreadsheetAsync({
            lessonId: newId,
            lessonDate: data.lesson_date,
            coachId: data.coach_id,
            studentId: data.student_id,
            studentName: data.student_name,
            lessonMasterId: data.lesson_master_id,
            location: data.location,
            price: data.price,
            billingPrice: billingPrice,
            attendanceType: 'both',
            menuDescription: data.menu_description || '',
        })

        return { success: true }
    } catch (error: any) {
        console.error('Public Submission Error:', error)
        return { success: false, error: '送信に失敗しました' }
    }
}

export async function getStudentsForCoachPublicAction(coachId: string) {
    // Use the admin client to bypass RLS since public (anon) users cannot read the students table
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const supabaseAdmin = createAdminClient()

    // Fetch direct associations
    const { data: directData, error: directError } = await supabaseAdmin
        .from('students')
        .select(`
            id, 
            full_name, 
            second_student_name,
            status,
            membership_types!students_membership_type_id_fkey ( default_lesson_master_id )
        `)
        .eq('coach_id', coachId)
        .neq('status', 'withdrawn')

    // Fetch associations via junction table
    const { data: junctionData, error: junctionError } = await supabaseAdmin
        .from('student_coaches')
        .select(`
            students (
                id, 
                full_name, 
                second_student_name,
                status,
                membership_types!students_membership_type_id_fkey ( default_lesson_master_id )
            )
        `)
        .eq('coach_id', coachId)

    if (directError || junctionError) {
        console.error('Error fetching students server action:', directError || junctionError)
        return { success: false, data: [] }
    }

    type StudentData = {
        id: string;
        full_name: string;
        second_student_name?: string | null;
        default_master_id?: string;
    }

    const extractMembership = (s: any): StudentData => {
        const membership = Array.isArray(s.membership_types) ? s.membership_types[0] : s.membership_types;
        return {
            id: s.id,
            full_name: s.full_name,
            second_student_name: s.second_student_name,
            default_master_id: membership?.default_lesson_master_id
        }
    }

    const combined: StudentData[] = (directData || []).map(extractMembership)

    if (junctionData) {
        for (const item of junctionData) {
            // relationship is many-to-one, returning a single object via junction
            const student = item.students as any
            if (student && student.status !== 'withdrawn' && !combined.find(s => s.id === student.id)) {
                combined.push(extractMembership(student))
            }
        }
    }

    // sort by full_name
    combined.sort((a, b) => a.full_name.localeCompare(b.full_name))

    return { success: true, data: combined }
}


// ── 管理者代理レッスン報告作成 ──────────────────────────────────────────
// RLS をバイパスするため Admin Client を使用（管理者のみ実行可能）

const adminProxySchema = z.object({
    coach_id: z.string().min(1, 'コーチを選択してください'),
    student_id: z.string().optional(),
    student_name: z.string().min(1, '生徒名は必須です'),
    lesson_date: z.string().min(1, 'レッスン日は必須です'),
    lesson_master_id: z.string().min(1, 'レッスンの種類を選択してください'),
    location: z.string().min(1, '場所は必須です'),
    menu_description: z.string().optional(),
    coach_comment: z.string().optional(),
    price: z.number().min(0),
    attendance_type: z.string().optional(),
})

type AdminProxyValues = z.infer<typeof adminProxySchema>

export async function submitAdminProxyReport(values: AdminProxyValues) {
    const supabase = await createClient()
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const supabaseAdmin = createAdminClient()

    // 1. 認証チェック
    const { data: authData } = await supabase.auth.getUser()
    const user = authData?.user
    if (!user) return { success: false, error: 'Unauthorized' }

    // 2. 管理者権限チェック
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
    if (profile?.role !== 'admin' && profile?.role !== 'owner') {
        return { success: false, error: '管理者のみが代理報告を作成できます' }
    }

    // 3. バリデーション
    const parsed = adminProxySchema.safeParse(values)
    if (!parsed.success) {
        const firstError = Object.values(parsed.error.flatten().fieldErrors).flat()[0]
        return { success: false, error: firstError || '入力内容が正しくありません' }
    }
    const data = parsed.data

    // 4. 施設利用料チェック
    const { facilityFee } = await getFacilityFeeInfo(supabaseAdmin, data.location)

    // 5. レッスン単価を取得して最終金額を計算
    const { data: master } = await supabaseAdmin
        .from('lesson_masters')
        .select('unit_price, pair_unit_price, is_trial, name')
        .eq('id', data.lesson_master_id)
        .single()

    // ペア価格を適用するか判定
    let basePrice = master?.unit_price ?? data.price
    if (data.student_id) {
        const { data: student } = await supabaseAdmin
            .from('students')
            .select('apply_pair_pricing')
            .eq('id', data.student_id)
            .single()

        const applyPairPrice = !!student?.apply_pair_pricing && (data.attendance_type === 'both' || !data.attendance_type)
        if (applyPairPrice && master?.pair_unit_price) {
            basePrice = master.pair_unit_price
        }
    }
    const finalPrice = basePrice + facilityFee

    // 6. 請求金額計算（月会員は施設利用料のみ）
    let billingPrice = finalPrice
    if (data.student_id) {
        // PGRST201 回避のため外部キー制約名を明示する
        const { data: student } = await supabaseAdmin
            .from('students')
            .select('membership_types!students_membership_type_id_fkey ( name, fee, is_package )')
            .eq('id', data.student_id)
            .single()
        const membership = Array.isArray((student as any)?.membership_types)
            ? (student as any).membership_types[0]
            : (student as any)?.membership_types
        const isSingleOrPackage = Boolean(membership?.is_package) || Boolean(membership?.name?.includes('単発'))
        if (membership && membership.fee > 0 && !isSingleOrPackage) {
            billingPrice = facilityFee
        }
    }

    try {
        // 報酬・請求金額の計算
        const { base_price, base_reward, facility_id, facility_fee, expense_reimbursement, is_actual_distant_option } = 
            await getCalculatedLessonAmounts(
                supabaseAdmin,
                data.coach_id,
                data.student_id,
                data.lesson_master_id,
                data.lesson_date,
                data.location,
                data.attendance_type || 'both'
            )

        // 7. Admin Client で RLS バイパスして INSERT
        const { data: insertedLesson, error } = await supabaseAdmin.from('lessons').insert({
            coach_id: data.coach_id,
            student_id: data.student_id || null,
            student_name: data.student_name,
            lesson_master_id: data.lesson_master_id,
            lesson_date: data.lesson_date,
            location: data.location,
            menu_description: data.menu_description || '',
            coach_comment: data.coach_comment || '',
            price: finalPrice,
            billing_price: billingPrice,
            attendance_type: data.attendance_type || 'both',
            base_price,
            base_reward,
            facility_id,
            facility_fee,
            expense_reimbursement,
            is_actual_distant_option
        }).select('id').maybeSingle()

        if (error) throw new Error(error.message)

        // 8. 体験レッスンの場合、生徒のステータスを更新
        if (data.student_id && master?.is_trial) {
            const { data: student } = await supabaseAdmin
                .from('students')
                .select('full_name, status, coach_id, line_user_id')
                .eq('id', data.student_id)
                .single()

            if (student && student.status !== 'trial_done' && student.status !== 'active') {
                await supabaseAdmin
                    .from('students')
                    .update({ status: 'trial_done' })
                    .eq('id', data.student_id)
                console.log(`[Admin Proxy Status Update] Student ${data.student_id} status updated to trial_done`)

                if (student.line_user_id) {
                    await syncLineDisplayNameForStudent({
                        studentId: data.student_id,
                        prev: {
                            name: student.full_name,
                            lineUserId: student.line_user_id,
                            status: student.status,
                            coachId: student.coach_id || null,
                        },
                        next: {
                            name: student.full_name,
                            lineUserId: student.line_user_id,
                            status: 'trial_done',
                            coachId: student.coach_id || null,
                        },
                    })
                }

                // Make Webhookをトリガー
                await triggerMakeTrialDoneWebhook(data.student_id, data.coach_id, {
                    student_name: data.student_name,
                    lesson_date: data.lesson_date,
                    location: data.location,
                    lesson_type: master?.name || '体験レッスン',
                    price: finalPrice,
                    description: data.menu_description || ''
                });
            }

            // 体験後ステップ配信の進行テーブルへ自動同期（冪等・非ブロッキング）
            try {
                const { syncTrialDoneStudentsToProgress } = await import('@/lib/line-marketing-service');
                await syncTrialDoneStudentsToProgress({ studentId: data.student_id });
            } catch (syncErr) {
                console.error('[Admin Proxy Report] Failed to sync student to step progress:', syncErr);
            }

            // 体験レッスン終了後フォローメッセージを生徒のLINEへ自動送信
            try {
                const { sendTrialLessonFollowupLineMessage } = await import('@/lib/line-trial-followup');
                await sendTrialLessonFollowupLineMessage({
                    studentId: data.student_id,
                    coachId: data.coach_id,
                    lessonId: insertedLesson?.id,
                    lessonDate: data.lesson_date,
                    location: data.location,
                });
            } catch (followupErr) {
                console.error('[Admin Proxy Report] Failed to send trial followup LINE message:', followupErr);
            }
        }

        // 8.5 生徒へのLINEフィードバック自動通知（LINE連携済みの場合）
        if (data.student_id && insertedLesson?.id) {
            try {
                await sendLessonReportLineNotification({
                    supabaseAdmin,
                    studentId: data.student_id,
                    studentName: data.student_name,
                    coachId: data.coach_id,
                    lessonDate: data.lesson_date,
                    location: data.location,
                    comment: data.menu_description || data.coach_comment || '',
                    lessonId: insertedLesson.id,
                })
            } catch (adminFeedbackLineErr) {
                console.error('[Admin Proxy Report] Failed to send feedback LINE notification:', adminFeedbackLineErr)
            }
        }

        // 9. Googleスプレッドシートへのレッスン報告記録（非ブロッキング）
        await recordLessonReportToSpreadsheetAsync({
            lessonId: insertedLesson?.id,
            lessonDate: data.lesson_date,
            coachId: data.coach_id,
            studentId: data.student_id,
            studentName: data.student_name,
            lessonMasterId: data.lesson_master_id,
            location: data.location,
            price: finalPrice,
            billingPrice: billingPrice,
            attendanceType: data.attendance_type || 'both',
            menuDescription: data.menu_description || '',
        })

        revalidatePath('/admin/reports')
        return { success: true }
    } catch (error: any) {
        console.error('[AdminProxyReport] Error:', error)
        return { success: false, error: error.message || '作成に失敗しました' }
    }
}

/**
 * レッスン報告データをGoogleスプレッドシートへ非同期で安全に記録するヘルパー
 */
async function recordLessonReportToSpreadsheetAsync(params: {
    lessonId?: string
    lessonDate: string
    coachId: string
    studentId?: string | null
    studentName: string
    lessonMasterId: string
    location: string
    price: number
    billingPrice?: number
    attendanceType?: string
    menuDescription?: string
}) {
    try {
        const { createAdminClient } = await import('@/lib/supabase/admin')
        const supabaseAdmin = createAdminClient()

        let coachName = 'コーチ'
        if (params.coachId) {
            const { data: profile } = await supabaseAdmin
                .from('profiles')
                .select('full_name')
                .eq('id', params.coachId)
                .maybeSingle()
            if (profile?.full_name) coachName = profile.full_name
        }

        let lessonTypeName = '通常レッスン'
        if (params.lessonMasterId) {
            const { data: master } = await supabaseAdmin
                .from('lesson_masters')
                .select('name')
                .eq('id', params.lessonMasterId)
                .maybeSingle()
            if (master?.name) lessonTypeName = master.name
        }

        let studentNumber = ''
        if (params.studentId) {
            const { data: studentRecord } = await supabaseAdmin
                .from('students')
                .select('student_number')
                .eq('id', params.studentId)
                .maybeSingle()
            if (studentRecord?.student_number) studentNumber = studentRecord.student_number
        }

        const { appendLessonReportToSpreadsheet } = await import('@/lib/google-sheets')
        await appendLessonReportToSpreadsheet({
            lessonId: params.lessonId,
            lessonDate: params.lessonDate,
            coachName,
            studentName: params.studentName,
            studentNumber,
            lessonType: lessonTypeName,
            location: params.location,
            price: params.price,
            billingPrice: params.billingPrice,
            attendanceType: params.attendanceType || '通常',
            menuDescription: params.menuDescription || '',
        })
    } catch (sheetErr) {
        console.warn('[Lesson Report] Google Sheets recording failed (non-blocking):', sheetErr)
    }
}

// ── Make Webhook トリガー（体験レッスン終了時） ──────────────────────────────────────────
async function triggerMakeTrialDoneWebhook(studentId: string, coachId: string, lessonData: {
    student_name: string,
    lesson_date: string,
    location: string,
    lesson_type: string,
    price: number,
    description: string
}) {
    const webhookUrl = process.env.MAKE_TRIAL_DONE_WEBHOOK_URL;
    if (!webhookUrl) {
        console.warn("MAKE_TRIAL_DONE_WEBHOOK_URL is not set. Skipping Webhook trigger.");
        return;
    }

    try {
        const { createAdminClient } = await import('@/lib/supabase/admin');
        const supabaseAdmin = createAdminClient();

        // 1. 生徒の情報を取得（line_user_id や連絡先）
        const { data: student } = await supabaseAdmin
            .from('students')
            .select('line_user_id, contact_email, contact_phone')
            .eq('id', studentId)
            .single();

        // 2. コーチの名前を取得
        const { data: coach } = await supabaseAdmin
            .from('profiles')
            .select('full_name')
            .eq('id', coachId)
            .single();

        const payload = {
            student_id: studentId,
            student_name: lessonData.student_name,
            line_user_id: student?.line_user_id || null,
            contact_email: student?.contact_email || null,
            contact_phone: student?.contact_phone || null,
            coach_id: coachId,
            coach_name: coach?.full_name || 'コーチ',
            lesson_date: lessonData.lesson_date,
            location: lessonData.location,
            lesson_type: lessonData.lesson_type,
            price: lessonData.price,
            menu_description: lessonData.description || ''
        };

        const response = await fetch(webhookUrl, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error(`Make Trial Done Webhook Error (${response.status}):`, errorText);
        } else {
            console.log(`Successfully triggered Make Trial Done Webhook for student: ${studentId}`);
        }
    } catch (error) {
        console.error("Error triggering Make Trial Done Webhook:", error);
    }
}

/**
 * 生徒へのレッスン報告LINE自動通知
 * 生徒がLINE連携済み（line_user_idあり）の場合、コーチからのコメントとマイページURLをLINEプッシュ送信
 */
export async function sendLessonReportLineNotification(params: {
    supabaseAdmin: any;
    studentId?: string | null;
    studentName: string;
    coachId: string;
    lessonDate: string;
    location: string;
    comment?: string;
    lessonId: string;
}) {
    if (!params.studentId) return;

    try {
        const { data: student } = await params.supabaseAdmin
            .from('students')
            .select('student_number, full_name, line_user_id')
            .eq('id', params.studentId)
            .maybeSingle();

        if (!student?.line_user_id) {
            console.log(`[LessonReport LINE] Student ${params.studentId} has no LINE user ID. Skipping LINE notification.`);
            return;
        }

        const { data: coachProfile } = await params.supabaseAdmin
            .from('profiles')
            .select('full_name')
            .eq('id', params.coachId)
            .maybeSingle();

        const coachName = coachProfile?.full_name || '担当コーチ';

        const { sendSingleLineMessage } = await import('@/lib/line-marketing-service');
        const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://manager.swim-partners.com';
        const reportUrl = `${siteUrl}/member/reports/${params.lessonId}`;

        const formattedDate = new Date(params.lessonDate).toLocaleDateString('ja-JP', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            weekday: 'short',
        });

        const feedbackText = (params.comment || '').trim();
        // フィードバック機能は任意のため、未入力の場合はLINE送信をスキップ
        if (!feedbackText) {
            console.log(`[LessonReport LINE] Feedback comment is empty for ${params.studentName}. Skipping LINE notification.`);
            return;
        }

        // 送信するのはコーチが入力したフィードバック本文のみ
        const lineMessage = feedbackText;

        // 配信モード設定を取得（デフォルトは 'draft': シナリオ自体が下書き・準備中のためメッセージ送信・保存は行わない）
        const { data: modeConfig } = await params.supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', 'line_lesson_report_feedback_mode')
            .maybeSingle();

        const feedbackMode = modeConfig?.value || 'draft';

        // シナリオが下書き（draft）または無効（disabled）の場合:
        // メッセージは送信せず、個別チャットにも記録しない（シナリオ下書きとして待機）
        if (feedbackMode !== 'auto_send') {
            console.log(`[LessonReport LINE] Scenario is held as DRAFT (${feedbackMode}). Skipping message sending and chat logging for ${params.studentName}.`);
            return;
        }

        // auto_send（シナリオ稼働中）の場合のみ生徒のLINEへ実送信
        await sendSingleLineMessage({
            studentId: params.studentId,
            studentNumber: student.student_number,
            studentName: params.studentName,
            lineUserId: student.line_user_id,
            rawMessage: lineMessage,
            deliveryType: 'direct_chat',
            stepName: 'レッスン報告（フィードバック）',
        });

        console.log(`[LessonReport LINE] Successfully sent lesson report LINE notification to ${params.studentName} (${student.student_number})`);
    } catch (lineErr) {
        console.error('[LessonReport LINE] Failed to send LINE notification:', lineErr);
    }
}

// ── ログイン不要・署名付きURL経由のワンクリックレッスン報告 ──────────────────────────────────
const quickReportFormSchema = z.object({
    token: z.string().min(1, '認証トークンが不足しています'),
    lesson_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'レッスン日時が正しくありません'),
    lesson_master_id: z.string().min(1, 'レッスンの種類を選択してください'),
    location: z.string().min(1, '場所は必須です'),
    attendance_type: z.enum(['both', 'student1', 'student2']).optional(),
    menu_description: z.string().optional(),
    coach_comment: z.string().optional(),
    is_cancellation: z.boolean().optional(),
})

export type QuickReportFormValues = z.infer<typeof quickReportFormSchema>

export async function submitQuickLessonReport(values: QuickReportFormValues): Promise<{
    success: boolean
    lessonId?: string
    alreadyReported?: boolean
    error?: string
}> {
    // 1. 入力バリデーション
    const parsed = quickReportFormSchema.safeParse(values)
    if (!parsed.success) {
        const errors = parsed.error.flatten().fieldErrors
        const firstError = Object.values(errors).flat()[0]
        return { success: false, error: firstError || '入力内容が正しくありません' }
    }
    const data = parsed.data

    // 2. トークンの署名・有効期限検証
    const { verifyCoachReportToken } = await import('@/lib/report-token')
    const verified = verifyCoachReportToken(data.token)
    if (!verified.valid) {
        if (verified.reason === 'expired') {
            return {
                success: false,
                error: 'リンクの有効期限が切れています。ログイン版フォームからご報告ください。',
            }
        }
        return { success: false, error: '無効なリンクです。' }
    }

    const { createAdminClient } = await import('@/lib/supabase/admin')
    const supabaseAdmin = createAdminClient()

    // 3. スケジュールと担当コーチの一致を検証
    const { data: schedule, error: scheduleFetchError } = await supabaseAdmin
        .from('lesson_schedules')
        .select(`
            id,
            coach_id,
            student_id,
            attendance_type,
            is_reported,
            is_overage,
            billing_status,
            stripe_invoice_id,
            students (
                id,
                full_name,
                second_student_name,
                membership_types!students_membership_type_id_fkey ( name, fee, is_package )
            )
        `)
        .eq('id', verified.scheduleId)
        .maybeSingle()

    if (scheduleFetchError || !schedule) {
        return { success: false, error: '対象のレッスン予定が見つかりません。' }
    }

    if (schedule.coach_id !== verified.coachId) {
        return { success: false, error: '無効なリンクです（担当コーチが一致しません）。' }
    }

    // 4. レッスンマスタの存在検証
    const { data: lessonMaster, error: masterError } = await supabaseAdmin
        .from('lesson_masters')
        .select('id, name, is_trial')
        .eq('id', data.lesson_master_id)
        .maybeSingle()

    if (masterError || !lessonMaster) {
        return { success: false, error: '選択されたレッスン種別が見つかりません。' }
    }

    if (schedule.is_reported === true) {
        return {
            success: false,
            alreadyReported: true,
            error: 'このレッスンはすでに報告済みです。',
        }
    }

    // 5. アトミックな二重送信ロック（未報告のものだけ is_reported = true を取得）
    const { data: claimedSchedule, error: claimError } = await supabaseAdmin
        .from('lesson_schedules')
        .update({ is_reported: true })
        .eq('id', schedule.id)
        .or('is_reported.is.null,is_reported.eq.false')
        .select('id')
        .maybeSingle()

    if (claimError) {
        console.error('[QuickReport] Failed to claim schedule lock:', claimError)
        return { success: false, error: '報告処理の開始に失敗しました。もう一度お試しください。' }
    }

    if (!claimedSchedule) {
        return {
            success: false,
            alreadyReported: true,
            error: 'このレッスンはすでに報告済みです。',
        }
    }

    let insertedLessonId: string | undefined

    try {
        const studentRaw: any = schedule.students
        const studentObj = Array.isArray(studentRaw) ? studentRaw[0] : studentRaw

        const attendanceType: 'both' | 'student1' | 'student2' =
            data.attendance_type ||
            (schedule.attendance_type === 'student1' || schedule.attendance_type === 'student2'
                ? schedule.attendance_type
                : 'both')

        let studentName = studentObj?.full_name || '生徒'
        if (studentObj?.second_student_name) {
            if (attendanceType === 'student2') {
                studentName = studentObj.second_student_name
            } else if (attendanceType === 'both') {
                studentName = `${studentObj.full_name} & ${studentObj.second_student_name}`
            }
        }

        const isCancel = !!data.is_cancellation || data.location === 'キャンセル'
        const resolvedLocation = isCancel ? 'キャンセル' : data.location
        const resolvedMenuDescription = isCancel
            ? (data.menu_description?.trim() || '前日12時以降のキャンセル')
            : (data.menu_description || '')
        const resolvedCoachComment = isCancel ? '' : (data.coach_comment || '')

        // 6. サーバー側で金額・報酬を厳密算出
        const {
            base_price,
            base_reward,
            facility_id,
            facility_fee,
            expense_reimbursement,
            is_actual_distant_option,
        } = await getCalculatedLessonAmounts(
            supabaseAdmin,
            verified.coachId,
            schedule.student_id,
            data.lesson_master_id,
            data.lesson_date,
            resolvedLocation,
            attendanceType
        )

        const finalPrice = base_price + facility_fee
        const membership = Array.isArray(studentObj?.membership_types)
            ? studentObj.membership_types[0]
            : studentObj?.membership_types
        const isSingleOrPackage = Boolean(membership?.is_package) || Boolean(membership?.name?.includes('単発'))
        const isMonthlyMember = !!(membership && membership.fee > 0 && !isSingleOrPackage)
        const billingPrice = isMonthlyMember ? facility_fee : finalPrice

        // 7. lessons テーブルへ INSERT
        const insertPayload: any = {
            coach_id: verified.coachId,
            student_id: schedule.student_id || null,
            student_name: studentName,
            lesson_master_id: data.lesson_master_id,
            lesson_date: data.lesson_date,
            location: resolvedLocation,
            menu_description: resolvedMenuDescription,
            coach_comment: resolvedCoachComment,
            price: finalPrice,
            billing_price: billingPrice,
            attendance_type: attendanceType,
            base_price,
            base_reward,
            facility_id,
            facility_fee,
            expense_reimbursement,
            is_actual_distant_option,
        }

        let { data: insertedLesson, error: dbError } = await supabaseAdmin
            .from('lessons')
            .insert(insertPayload)
            .select('id')
            .single()

        if (
            dbError &&
            (dbError.code === '42703' ||
                dbError.code === 'PGRST204' ||
                dbError.message?.includes('expense_reimbursement'))
        ) {
            delete insertPayload.facility_fee
            delete insertPayload.expense_reimbursement
            const fallbackRes = await supabaseAdmin
                .from('lessons')
                .insert(insertPayload)
                .select('id')
                .single()
            insertedLesson = fallbackRes.data
            dbError = fallbackRes.error
        }

        if (dbError) {
            throw new Error(`データベース保存エラー: ${dbError.message}`)
        }

        insertedLessonId = insertedLesson?.id

        // 8. スケジュールの請求価格・種別・出席区分を反映
        const schedulePrice = isMonthlyMember ? base_price : billingPrice
        await supabaseAdmin
            .from('lesson_schedules')
            .update({
                price: schedulePrice,
                lesson_master_id: data.lesson_master_id,
                attendance_type: attendanceType,
            })
            .eq('id', schedule.id)

        // 9. 単発・追加レッスンの自動請求処理
        try {
            const isOverage = schedule.is_overage
            const isTrial = lessonMaster.is_trial === true
            const isAlreadyPaid = schedule.billing_status === 'paid'
            const hasPreIssuedInvoice =
                !!schedule.stripe_invoice_id || schedule.billing_status === 'awaiting_payment'

            if (isOverage && !isTrial && !isAlreadyPaid && !hasPreIssuedInvoice) {
                const { createStripeInvoiceItemOnly } = await import('@/actions/stripe')
                const billingResult = await createStripeInvoiceItemOnly(schedule.id)
                if (billingResult.success && !isMonthlyMember && billingResult.invoiceItemId && insertedLessonId) {
                    await supabaseAdmin
                        .from('lessons')
                        .update({ stripe_invoice_item_id: billingResult.invoiceItemId })
                        .eq('id', insertedLessonId)
                } else if (!billingResult.success) {
                    console.error('[QuickReport Auto-Billing] Failed to register invoice item:', billingResult.error)
                }
            }
        } catch (autoBillingError) {
            console.error('[QuickReport Auto-Billing] Error:', autoBillingError)
        }

        // 10. 管理者メール通知
        try {
            const toAddress = process.env.REPORT_NOTIFICATION_EMAIL || process.env.SMTP_USER
            if (toAddress) {
                const { data: coachProfile } = await supabaseAdmin
                    .from('profiles')
                    .select('full_name')
                    .eq('id', verified.coachId)
                    .maybeSingle()

                const coachName = coachProfile?.full_name || 'コーチ'
                const dateStr = new Date(data.lesson_date).toLocaleDateString('ja-JP', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                    weekday: 'short',
                })

                await emailService.sendTriggerEmail('lesson_report_sent', toAddress, {
                    coach_name: coachName,
                    student_name: studentName,
                    lesson_date: dateStr,
                    location: resolvedLocation,
                    lesson_type: lessonMaster.name || '不明なレッスン',
                    price: finalPrice.toLocaleString() + '円',
                    description: resolvedMenuDescription || '(なし)',
                })
            }
        } catch (emailError) {
            console.error('[QuickReport] Error sending report notification email:', emailError)
        }

        // 11. コーチ専用 Google Chat スペースへの受付完了・控え通知
        try {
            const { notifyCoachLessonReportSubmitted } = await import('@/lib/coach-notifications')
            await notifyCoachLessonReportSubmitted(supabaseAdmin, {
                coachId: verified.coachId,
                studentName,
                studentId: schedule.student_id,
                lessonDate: data.lesson_date,
                location: resolvedLocation,
                lessonMasterId: data.lesson_master_id,
                menuDescription: resolvedMenuDescription,
                scheduleId: schedule.id,
                attendanceType,
            })
        } catch (coachChatError) {
            console.error('[QuickReport] Error sending coach report notification:', coachChatError)
        }

        // 12. 生徒への LINE フィードバック自動通知（社内カルテ誤送信防止のため resolvedCoachComment のみ送信）
        if (schedule.student_id && insertedLessonId) {
            try {
                await sendLessonReportLineNotification({
                    supabaseAdmin,
                    studentId: schedule.student_id,
                    studentName,
                    coachId: verified.coachId,
                    lessonDate: data.lesson_date,
                    location: resolvedLocation,
                    comment: resolvedCoachComment,
                    lessonId: insertedLessonId,
                })
            } catch (feedbackLineErr) {
                console.error('[QuickReport] Failed to send feedback LINE notification:', feedbackLineErr)
            }
        }

        // 13. 体験レッスンの場合、ステータス更新とステップ配信連携
        if (schedule.student_id && lessonMaster.is_trial) {
            const { data: studentStatusRow } = await supabaseAdmin
                .from('students')
                .select('full_name, status, coach_id, line_user_id')
                .eq('id', schedule.student_id)
                .maybeSingle()

            if (
                studentStatusRow &&
                studentStatusRow.status !== 'trial_done' &&
                studentStatusRow.status !== 'active'
            ) {
                await supabaseAdmin
                    .from('students')
                    .update({ status: 'trial_done' })
                    .eq('id', schedule.student_id)

                if (studentStatusRow.line_user_id) {
                    await syncLineDisplayNameForStudent({
                        studentId: schedule.student_id,
                        prev: {
                            name: studentStatusRow.full_name,
                            lineUserId: studentStatusRow.line_user_id,
                            status: studentStatusRow.status,
                            coachId: studentStatusRow.coach_id || null,
                        },
                        next: {
                            name: studentStatusRow.full_name,
                            lineUserId: studentStatusRow.line_user_id,
                            status: 'trial_done',
                            coachId: studentStatusRow.coach_id || null,
                        },
                    })
                }

                await triggerMakeTrialDoneWebhook(schedule.student_id, verified.coachId, {
                    student_name: studentName,
                    lesson_date: data.lesson_date,
                    location: resolvedLocation,
                    lesson_type: lessonMaster.name || '体験レッスン',
                    price: finalPrice,
                    description: resolvedMenuDescription,
                })
            }

            try {
                const { syncTrialDoneStudentsToProgress } = await import('@/lib/line-marketing-service')
                await syncTrialDoneStudentsToProgress({ studentId: schedule.student_id })
            } catch (syncErr) {
                console.error('[QuickReport] Failed to sync student to step progress:', syncErr)
            }

            try {
                const { sendTrialLessonFollowupLineMessage } = await import('@/lib/line-trial-followup')
                await sendTrialLessonFollowupLineMessage({
                    studentId: schedule.student_id,
                    coachId: verified.coachId,
                    lessonId: insertedLessonId,
                    lessonDate: data.lesson_date,
                    location: resolvedLocation,
                })
            } catch (followupErr) {
                console.error('[QuickReport] Failed to send trial followup LINE message:', followupErr)
            }
        }

        // 14. Googleスプレッドシートへのレッスン報告記録（非ブロッキング）
        await recordLessonReportToSpreadsheetAsync({
            lessonId: insertedLessonId,
            lessonDate: data.lesson_date,
            coachId: verified.coachId,
            studentId: schedule.student_id,
            studentName,
            lessonMasterId: data.lesson_master_id,
            location: resolvedLocation,
            price: finalPrice,
            billingPrice,
            attendanceType,
            menuDescription: resolvedMenuDescription,
        })

        revalidatePath('/coach')
        revalidatePath('/coach/leads')
        revalidatePath('/admin/reports')

        return { success: true, lessonId: insertedLessonId }
    } catch (error: any) {
        // lessons INSERT に失敗した場合は排他ロックを元に戻す
        if (!insertedLessonId) {
            await supabaseAdmin
                .from('lesson_schedules')
                .update({ is_reported: false })
                .eq('id', schedule.id)
        }
        console.error('[QuickReport] Submission Error:', error)
        return {
            success: false,
            error: error?.message || 'データ保存中にエラーが発生しました',
        }
    }
}
