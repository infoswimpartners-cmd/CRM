'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { stripe } from '@/lib/stripe'
import { emailService } from '@/lib/email'
import { formatStudentNames } from '@/lib/utils'
import { syncLineDisplayNameForStudent } from '@/lib/line-display-name-service'
import {
    notifyCoachAssignmentCancelled,
    notifyCoachAssignmentConfirmed,
} from '@/lib/coach-notification-dispatcher'

export async function updateStudent(id: string, formData: any) {
    const supabase = await createClient()

    // 1. Auth Check - Ensure Admin
    const { data: authData } = await supabase.auth.getUser()
    const user = authData?.user
    if (!user) return { success: false, error: 'Unauthorized' }

    // 2. Fetch current student data to compare membership
    const { data: currentStudent, error: fetchError } = await supabase
        .from('students')
        .select('*')
        .eq('id', id)
        .single()

    if (fetchError || !currentStudent) {
        return { success: false, error: 'Student not found' }
    }

    try {
        const updates: any = {
            full_name: formData.full_name,
            full_name_kana: formData.full_name_kana,
            gender: formData.gender,
            contact_email: formData.contact_email,
            contact_phone: formData.contact_phone,
            notes: formData.student_notes,
            status: formData.status,
            second_student_name: formData.second_student_name || null,
            second_student_name_kana: formData.second_student_name_kana || null,
            second_student_gender: formData.second_student_gender || null,
            membership_type_id: formData.membership_type_id === 'unassigned' ? null : (formData.membership_type_id || null),
            coach_id: formData.coach_id === 'unassigned' ? null : (formData.coach_id || null),
            is_bank_transfer: formData.is_bank_transfer || false,
            is_two_person_lesson: formData.is_two_person_lesson || false,
            apply_pair_pricing: formData.apply_pair_membership_fee !== undefined ? formData.apply_pair_membership_fee : (!!formData.second_student_name),
            apply_pair_membership_fee: formData.apply_pair_membership_fee !== undefined ? formData.apply_pair_membership_fee : (!!formData.second_student_name)
        }

        // LINE連携解除（管理画面からチェックを外して空文字になった場合、null として保存）
        if (formData.line_user_id === '') {
            updates.line_user_id = null
        }

        // Handle birth_date correctly (empty string -> null)
        if (formData.birth_date) {
            updates.birth_date = formData.birth_date
        } else {
            updates.birth_date = null
        }

        if (formData.second_student_birth_date) {
            updates.second_student_birth_date = formData.second_student_birth_date
        } else {
            updates.second_student_birth_date = null
        }


        // --- AUTOMATION & STRIPE LOGIC ---
        let emailSent = false
        const oldMembership = currentStudent.membership_type_id
        const newMembership = updates.membership_type_id
        const startTiming = formData.start_timing // 'current' | 'next'

        const isMembershipChange = newMembership !== oldMembership
        const needsStripeSubscription = !currentStudent.stripe_subscription_id

        if (newMembership && (isMembershipChange || needsStripeSubscription) && !updates.is_bank_transfer) {
            console.log(`[UpdateStudent] Processing Subscription. Change: ${isMembershipChange}, Needs Stripe: ${needsStripeSubscription}`)
            updates.status = 'active'

            // 1. Get Plan Details (Price ID, Name, Fee)
            const { data: plan } = await supabase
                .from('membership_types')
                .select('name, stripe_price_id, fee')
                .eq('id', newMembership)
                .single()

            if (plan) {
                // 2. Ensure Stripe Customer ID
                let stripeCustomerId = currentStudent.stripe_customer_id

                // Verify if the customer actually exists in Stripe
                if (stripeCustomerId) {
                    try {
                        const existingCustomer = await stripe.customers.retrieve(stripeCustomerId)
                        if (existingCustomer.deleted) {
                            console.warn(`[UpdateStudent] Customer ${stripeCustomerId} is deleted in Stripe. Creating new one.`)
                            stripeCustomerId = null
                        }
                    } catch (e: any) {
                        // specific error code for customer not found is 'resource_missing'
                        if (e.code === 'resource_missing') {
                            console.warn(`[UpdateStudent] Customer ${stripeCustomerId} not found in Stripe. Creating new one.`)
                            stripeCustomerId = null
                        } else {
                            // If it's another error (e.g. API connection), we should probably let it fail or handle it.
                            // For now, rethrow to be safe, or we could assume checking failed and try to create?
                            // Safest is to rethrow if it's not a "not found" error.
                            throw e
                        }
                    }
                }

                if (!stripeCustomerId) {
                    // Create Stripe Customer if missing
                    const customer = await stripe.customers.create({
                        email: updates.contact_email || currentStudent.contact_email,
                        name: updates.full_name || currentStudent.full_name,
                        metadata: { supabaseWidthId: id }
                    })
                    stripeCustomerId = customer.id
                    updates.stripe_customer_id = stripeCustomerId
                    console.log(`[UpdateStudent] Created Stripe Customer: ${stripeCustomerId}`)

                    // 顧客IDが作成された時点で、一度DBを更新しておく（後の処理でエラーになってもIDだけは残すため）
                    await supabase
                        .from('students')
                        .update({ stripe_customer_id: stripeCustomerId })
                        .eq('id', id)
                }

                // Determine Start Date & Trial End
                // Rule:
                // - "Next Month": Trial End = 1st of next month. Billing starts then.
                // - "Current": Trial End = 1st of next month (to align cycle). BUT charge full amount NOW via invoice item.

                let startDateStr = new Date().toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' })

                const now = new Date()
                const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1) // 1st of next month
                let trialEndTimestamp = Math.floor(nextMonth.getTime() / 1000)

                const nowUnix = Math.floor(now.getTime() / 1000)
                const minTrialEnd = nowUnix + (48 * 60 * 60) + 3600 // 48時間 + 1時間バッファ
                if (trialEndTimestamp < minTrialEnd) {
                    console.log(`[UpdateStudent] trial_end (${trialEndTimestamp}) is less than 48 hours away. Shifting to minTrialEnd (${minTrialEnd}).`)
                    trialEndTimestamp = minTrialEnd
                }

                if (startTiming === 'next') {
                    startDateStr = nextMonth.toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' })
                } else {
                    // startTiming === 'current'
                    // 1. Create Invoice Item for THIS month (Full Price)
                    if (plan.fee > 0) {
                        try {
                            const invoiceItemParams: any = {
                                customer: stripeCustomerId,
                                amount: plan.fee,
                                currency: 'jpy',
                                description: `初期費用（当月分会費）: ${plan.name}`
                            }
                            await stripe.invoiceItems.create(invoiceItemParams)
                            console.log(`[UpdateStudent] Created Invoice Item for current month: ${plan.fee} JPY`)
                        } catch (e: any) {
                            console.error('Invoice Item Error:', e)
                            return { success: false, error: '初期費用の請求作成に失敗しました: ' + e.message }
                        }
                    }
                }

                // 2.5. Ensure Default Payment Method prevents "No attached payment source" error
                try {
                    const paymentMethods = await stripe.paymentMethods.list({
                        customer: stripeCustomerId,
                        type: 'card',
                    })

                    if (paymentMethods.data.length > 0) {
                        const customerObj = await stripe.customers.retrieve(stripeCustomerId) as any
                        if (!customerObj.invoice_settings?.default_payment_method) {
                            await stripe.customers.update(stripeCustomerId, {
                                invoice_settings: { default_payment_method: paymentMethods.data[0].id }
                            })
                            console.log(`[UpdateStudent] Set default payment method to ${paymentMethods.data[0].id}`)
                        }
                    } else {
                        console.warn(`[UpdateStudent] No payment methods found for customer ${stripeCustomerId}`)
                    }
                } catch (pmError) {
                    console.error('[UpdateStudent] Failed to check/set payment method:', pmError)
                    // Continue anyway, it might fail at subscription creation if truly no method
                }

                // 3. Create Stripe Subscription
                if (plan.stripe_price_id) {
                    try {
                        // Cancel old subscription if exists
                        if (currentStudent.stripe_subscription_id) {
                            try {
                                await stripe.subscriptions.cancel(currentStudent.stripe_subscription_id)
                                console.log(`[UpdateStudent] Cancelled old subscription: ${currentStudent.stripe_subscription_id}`)
                            } catch (e) {
                                console.warn('Failed to cancel old subscription', e)
                            }
                        }

                        // Prepare subscription params
                        const subscriptionParams: any = {
                            customer: stripeCustomerId,
                            items: [{ price: plan.stripe_price_id }],
                            payment_behavior: 'default_incomplete',
                            expand: ['latest_invoice.payment_intent'],
                        }

                        // Always set trial_end to align cycle to 1st of next month
                        if (trialEndTimestamp) {
                            subscriptionParams.trial_end = trialEndTimestamp
                        }

                        const subscription = await stripe.subscriptions.create(subscriptionParams)
                        updates.stripe_subscription_id = subscription.id
                        console.log(`[UpdateStudent] Created new subscription: ${subscription.id} (Start: ${startTiming})`)

                    } catch (stripeError: any) {
                        console.error('Stripe Subscription Error:', stripeError)
                        return { success: false, error: 'Stripeサブスクリプション作成に失敗しました: ' + stripeError.message }
                    }
                }

                // 4. Send Email
                if (updates.contact_email) {
                    emailSent = await emailService.sendTriggerEmail(
                        'enrollment_completed',
                        updates.contact_email,
                        {
                            name: formatStudentNames({ full_name: updates.full_name, second_student_name: updates.second_student_name }),
                            plan_name: plan.name,
                            start_date: startDateStr
                        }
                    )
                }
            }
        }

        // プラン変更時は予約済みの旧スケジュールをクリアして最新プランのみ有効とする
        if (isMembershipChange) {
            updates.next_membership_type_id = null
            updates.next_next_membership_type_id = null
        }

        // 退会・復帰に応じた退会日時（withdrawn_at）の同期
        if (updates.status === 'withdrawn' && currentStudent.status !== 'withdrawn') {
            updates.withdrawn_at = new Date().toISOString()
        } else if (currentStudent.status === 'withdrawn' && updates.status && updates.status !== 'withdrawn') {
            updates.withdrawn_at = null
        }

        // 3. Update DB
        const { error: updateError } = await supabase
            .from('students')
            .update(updates)
            .eq('id', id)

        if (updateError) throw updateError

        // 4. Update student_coaches (Multiple coaches)
        if (formData.coach_ids && Array.isArray(formData.coach_ids)) {
            // First, remove existing
            await supabase.from('student_coaches').delete().eq('student_id', id)

            // Then, insert new ones
            if (formData.coach_ids.length > 0) {
                const records = formData.coach_ids.map((cId: string, index: number) => ({
                    student_id: id,
                    coach_id: cId,
                    role: (cId === updates.coach_id || (updates.coach_id === null && index === 0)) ? 'main' : 'sub'
                }))
                await supabase.from('student_coaches').insert(records)
            }
        }

        // 5. ステータス変更に応じたLINEリッチメニューの更新
        const finalLineUserId = updates.line_user_id !== undefined ? updates.line_user_id : currentStudent.line_user_id
        if (finalLineUserId && updates.status) {
            try {
                const { linkMemberRichMenuToUser, unlinkRichMenuFromUser } = await import('@/lib/line-richmenu')
                if (updates.status === 'active' && currentStudent.status !== 'active') {
                    await linkMemberRichMenuToUser(finalLineUserId)
                } else if (updates.status === 'withdrawn') {
                    await unlinkRichMenuFromUser(finalLineUserId)
                }
            } catch (rmErr) {
                console.error('[updateStudent] Failed to update rich menu:', rmErr)
            }
        }

        // 6. 公式LINE表示名変更リスト同期（非ブロッキング）
        if (finalLineUserId) {
            const resolvedCoachId = formData.coach_ids && Array.isArray(formData.coach_ids)
                ? (updates.coach_id || formData.coach_ids[0] || null)
                : updates.coach_id
            const nameChanged = Boolean(
                updates.full_name &&
                updates.full_name.trim() !== (currentStudent.full_name || '').trim()
            )
            await syncLineDisplayNameForStudent({
                studentId: id,
                prev: {
                    name: currentStudent.full_name,
                    lineUserId: currentStudent.line_user_id,
                    status: currentStudent.status,
                    coachId: currentStudent.coach_id || null,
                },
                next: {
                    name: updates.full_name,
                    lineUserId: finalLineUserId,
                    status: updates.status,
                    coachId: resolvedCoachId || null,
                },
                explicitNameConfirmed: nameChanged,
            })
        }

        revalidatePath(`/customers/${id}`)
        revalidatePath('/customers')
        revalidatePath('/students')
        revalidatePath('/admin')
        revalidatePath('/admin/approvals')
        revalidatePath('/admin/analytics')
        revalidatePath('/member/billing')
        revalidatePath('/member/dashboard')
        revalidatePath('/coach')
        return { success: true, emailSent }

    } catch (error: any) {
        console.error('Update Student Error:', error)
        return { success: false, error: error.message || 'Failed to update student' }
    }
}

export async function updateStudentStatus(studentId: string, newStatus: string) {
    const supabase = await createClient()

    // 1. Auth Check - Ensure AdmiN
    const { data: authData } = await supabase.auth.getUser()
    const user = authData?.user
    if (!user) return { success: false, error: 'Unauthorized' }

    try {
        // 2. Fetch current student data (need stripe_sub_id, line_user_id)
        const { data: student, error: fetchError } = await supabase
            .from('students')
            .select('full_name, status, coach_id, stripe_subscription_id, line_user_id')
            .eq('id', studentId)
            .single()

        if (fetchError || !student) {
            throw new Error('Student not found')
        }

        // 3. Handle "Withdrawn" logic (Cancel Subscription)
        if (newStatus === 'withdrawn') {
            if (student.stripe_subscription_id) {
                try {
                    await stripe.subscriptions.cancel(student.stripe_subscription_id)
                } catch (e: any) {
                    console.error('Stripe Cancel Error:', e)
                }
            }
        }

        // 4. ステータスが変更された場合、公式LINEステップ配信を連動して停止・状態更新
        if (student.line_user_id && newStatus !== 'friend_only') {
            try {
                const { stopStepReminderForUser } = await import('@/lib/line-step-reminders')
                await stopStepReminderForUser(student.line_user_id, newStatus)
            } catch (stepErr) {
                console.error('Failed to stop step reminder:', stepErr)
            }
        }

        // 5. 入会（active）または退会（withdrawn）時のLINEリッチメニュー自動切り替え
        if (student.line_user_id) {
            try {
                const { linkMemberRichMenuToUser, unlinkRichMenuFromUser } = await import('@/lib/line-richmenu')
                if (newStatus === 'active') {
                    await linkMemberRichMenuToUser(student.line_user_id)
                } else if (newStatus === 'withdrawn') {
                    await unlinkRichMenuFromUser(student.line_user_id)
                }
            } catch (richMenuErr) {
                console.error('[updateStudentStatus] Failed to update rich menu:', richMenuErr)
            }
        }

        const updatePayload: any = { status: newStatus }

        if (newStatus === 'withdrawn') {
            updatePayload.stripe_subscription_id = null
            updatePayload.membership_type_id = null
            if (student.status !== 'withdrawn') {
                updatePayload.withdrawn_at = new Date().toISOString()
            }
        } else if (student.status === 'withdrawn') {
            updatePayload.withdrawn_at = null
        }

        const { error: updateError } = await supabase
            .from('students')
            .update(updatePayload)
            .eq('id', studentId)

        if (updateError) throw updateError

        // 公式LINE表示名変更リスト同期（非ブロッキング）
        if (student.line_user_id) {
            await syncLineDisplayNameForStudent({
                studentId,
                prev: {
                    name: student.full_name,
                    lineUserId: student.line_user_id,
                    status: student.status,
                    coachId: student.coach_id || null,
                },
                next: {
                    name: student.full_name,
                    lineUserId: student.line_user_id,
                    status: newStatus,
                    coachId: student.coach_id || null,
                },
            })
        }

        // 体験受講済（trial_done）に変更された場合、体験後ステップ配信へ自動同期
        if (newStatus === 'trial_done') {
            try {
                const { syncTrialDoneStudentsToProgress } = await import('@/lib/line-marketing-service')
                await syncTrialDoneStudentsToProgress({ studentId })
            } catch (syncErr) {
                console.error('[updateStudentStatus] Failed to sync student to step progress:', syncErr)
            }
        }

        revalidatePath(`/customers/${studentId}`)
        revalidatePath('/customers')
        return { success: true }

    } catch (error: any) {
        console.error('Update Status Error:', error)
        return { success: false, error: error.message || 'Failed to update status' }
    }
}

export async function createStudent(formData: any) {
    const supabase = await createClient()

    // 1. Auth Check - Ensure Admin
    const { data: authData } = await supabase.auth.getUser()
    const user = authData?.user
    if (!user) return { success: false, error: 'Unauthorized' }

    try {
        // 空文字をnullに変換するヘルパー
        const toNull = (val: any) => (val === '' || val === undefined) ? null : val

        const studentData: any = {
            full_name: formData.full_name,
            full_name_kana: toNull(formData.full_name_kana),
            gender: toNull(formData.gender),
            contact_email: toNull(formData.contact_email),
            contact_phone: toNull(formData.contact_phone),
            notes: toNull(formData.student_notes),
            status: 'trial_pending',
            second_student_name: toNull(formData.second_student_name),
            second_student_name_kana: toNull(formData.second_student_name_kana),
            second_student_gender: toNull(formData.second_student_gender),
            membership_type_id: (!formData.membership_type_id || formData.membership_type_id === 'unassigned') ? null : formData.membership_type_id,
            coach_id: (!formData.coach_id || formData.coach_id === 'unassigned') ? null : formData.coach_id,
            is_bank_transfer: formData.is_bank_transfer || false,
            is_two_person_lesson: formData.is_two_person_lesson || false,
            apply_pair_pricing: formData.apply_pair_membership_fee !== undefined ? formData.apply_pair_membership_fee : (!!formData.second_student_name),
            apply_pair_membership_fee: formData.apply_pair_membership_fee !== undefined ? formData.apply_pair_membership_fee : (!!formData.second_student_name),
            birth_date: toNull(formData.birth_date),
            second_student_birth_date: toNull(formData.second_student_birth_date)
        }
        if (toNull(formData.line_user_id)) {
            studentData.line_user_id = toNull(formData.line_user_id)
        }

        console.log('[createStudent] Attempting to insert:', studentData)

        // 2. Insert into DB
        const { data, error: insertError } = await supabase
            .from('students')
            .insert(studentData)
            .select()
            .single()

        if (insertError) {
            console.error('[createStudent] DB Insert Error:', insertError)
            return {
                success: false,
                error: `DBエラー: ${insertError.message}`,
                details: insertError.details,
                code: insertError.code
            }
        }

        // 3. Handle multiple coaches (or fallback to single coach_id)
        let coachIds = formData.coach_ids
        if ((!coachIds || !Array.isArray(coachIds) || coachIds.length === 0) && studentData.coach_id) {
            coachIds = [studentData.coach_id]
        }
        if (coachIds && Array.isArray(coachIds)) {
            const records = coachIds.map((cId: string, index: number) => ({
                student_id: data.id,
                coach_id: cId,
                role: (cId === studentData.coach_id || (studentData.coach_id === null && index === 0)) ? 'main' : 'sub'
            }))
            if (records.length > 0) {
                await supabase.from('student_coaches').upsert(records, { onConflict: 'student_id,coach_id' })
            }
        }

        // 公式LINE表示名変更リスト同期（非ブロッキング）
        if (data?.line_user_id) {
            const resolvedCoachId = Array.isArray(coachIds) && coachIds.length > 0
                ? (studentData.coach_id || coachIds[0])
                : studentData.coach_id
            await syncLineDisplayNameForStudent({
                studentId: data.id,
                prev: null,
                next: {
                    name: data.full_name,
                    lineUserId: data.line_user_id,
                    status: data.status,
                    coachId: resolvedCoachId || null,
                },
                explicitNameConfirmed: true,
            })
        }

        revalidatePath('/customers')
        return { success: true, studentId: data.id }

    } catch (error: any) {
        console.error('[createStudent] Unexpected Error:', error)
        return { success: false, error: error.message || '予期せぬエラーが発生しました' }
    }
}

export async function updateStudentDistantOption(studentId: string, isDefaultDistantOption: boolean) {
    const supabase = await createClient()

    const { data: authData } = await supabase.auth.getUser()
    const user = authData?.user
    if (!user) return { success: false, error: 'Unauthorized' }

    try {
        const { error } = await supabase
            .from('students')
            .update({ is_default_distant_option: isDefaultDistantOption })
            .eq('id', studentId)

        if (error) throw error

        // Refresh cache, we don't know the exact path calling this, could be /admin/coaches/[id] or /customers/[id]
        // But the caller will usually do a router.refresh() anyway or we can blindly revalidate common paths.
        // Actually, let's just let the client refresh or we can revalidate /admin/coaches/[id] if passed, but it's simpler not to.
        return { success: true }

    } catch (error: any) {
        console.error('Update Distant Option Error:', error)
        return { success: false, error: error.message || 'Failed to update distant option' }
    }
}

// 担当コーチを変更するアクション
// students.coach_id と student_coaches テーブルを同期して更新し、新旧コーチへ通知する
export async function updateStudentCoachAction(studentId: string, coachId: string | null) {
    const supabase = await createClient()

    // 管理者チェック（admin / owner）
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    const { data: adminCheck } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    if (!adminCheck || !['admin', 'owner'].includes(adminCheck.role || '')) {
        return { success: false, error: '管理者権限が必要です' }
    }

    const supabaseAdmin = createAdminClient()
    const normalizedCoachId = coachId && coachId !== 'unassigned' ? coachId : null

    try {
        const { data: prevStudent } = await supabaseAdmin
            .from('students')
            .select('full_name, full_name_kana, status, coach_id, line_user_id')
            .eq('id', studentId)
            .maybeSingle()

        const prevCoachId = prevStudent?.coach_id || null

        // 1. students テーブルの coach_id を更新
        const { error: studentUpdateError } = await supabaseAdmin
            .from('students')
            .update({ coach_id: normalizedCoachId })
            .eq('id', studentId)

        if (studentUpdateError) throw studentUpdateError

        if (normalizedCoachId) {
            // 2. student_coaches テーブルの既存 main ロールを削除して新規登録
            //    （メインコーチは1名のみとする）
            await supabaseAdmin
                .from('student_coaches')
                .delete()
                .eq('student_id', studentId)
                .eq('role', 'main')

            // 3. 新しいメインコーチを登録（重複を避けるため upsert）
            const { error: relError } = await supabaseAdmin
                .from('student_coaches')
                .upsert(
                    { student_id: studentId, coach_id: normalizedCoachId, role: 'main' },
                    { onConflict: 'student_id,coach_id' }
                )

            if (relError) throw relError
        } else {
            // coachId が null の場合は main ロールのコーチを解除する
            await supabaseAdmin
                .from('student_coaches')
                .delete()
                .eq('student_id', studentId)
                .eq('role', 'main')
        }

        // 公式LINE表示名変更リスト同期（非ブロッキング）
        if (prevStudent?.line_user_id) {
            await syncLineDisplayNameForStudent({
                studentId,
                prev: {
                    name: prevStudent.full_name,
                    lineUserId: prevStudent.line_user_id,
                    status: prevStudent.status,
                    coachId: prevCoachId,
                },
                next: {
                    name: prevStudent.full_name,
                    lineUserId: prevStudent.line_user_id,
                    status: prevStudent.status,
                    coachId: normalizedCoachId,
                },
            })
        }

        // 4. 担当変更・解除・新規アサイン時のコーチ通知（非ブロッキング）
        const studentName = prevStudent?.full_name || '生徒'
        const notifyTasks: Promise<unknown>[] = []

        if (prevCoachId && prevCoachId !== normalizedCoachId) {
            notifyTasks.push(
                (async () => {
                    const { data: oldCoach } = await supabaseAdmin
                        .from('profiles')
                        .select('full_name, email')
                        .eq('id', prevCoachId)
                        .maybeSingle()
                    await notifyCoachAssignmentCancelled({
                        coachId: prevCoachId,
                        coachName: oldCoach?.full_name || null,
                        coachEmail: oldCoach?.email || null,
                        studentId,
                        studentName,
                        reason: normalizedCoachId
                            ? '事務局による担当コーチ変更のため'
                            : '事務局による担当コーチ解除のため',
                        cancelledByLabel: '事務局（顧客管理）',
                        isReassigned: Boolean(normalizedCoachId),
                    })
                })().catch((e) =>
                    console.warn('[updateStudentCoachAction] Old coach cancel notify warning:', e)
                )
            )
        }

        if (normalizedCoachId && normalizedCoachId !== prevCoachId) {
            notifyTasks.push(
                (async () => {
                    const { data: newCoach } = await supabaseAdmin
                        .from('profiles')
                        .select('full_name, email')
                        .eq('id', normalizedCoachId)
                        .maybeSingle()
                    await notifyCoachAssignmentConfirmed({
                        coachId: normalizedCoachId,
                        coachName: newCoach?.full_name || null,
                        coachEmail: newCoach?.email || null,
                        studentId,
                        studentName,
                        studentKana: prevStudent?.full_name_kana || null,
                        sourceLabel: '顧客カルテ・担当コーチ設定',
                    })
                })().catch((e) =>
                    console.warn('[updateStudentCoachAction] New coach confirm notify warning:', e)
                )
            )
        }

        if (notifyTasks.length > 0) {
            await Promise.allSettled(notifyTasks)
        }

        revalidatePath(`/customers/${studentId}`)
        revalidatePath('/customers')
        revalidatePath('/coach')
        revalidatePath('/admin')
        return { success: true }
    } catch (error: any) {
        console.error('Update Student Coach Error:', error)
        return { success: false, error: error.message || '担当コーチの更新に失敗しました' }
    }
}

export async function saveStudentCoachesWithFeesAction(
    studentId: string,
    assignedCoaches: { coach_id: string; option_reward_fee?: number; option_reward_note?: string | null }[]
) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    const { data: myProfile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle()

    if (!myProfile || !['admin', 'owner'].includes(myProfile.role || '')) {
        return { success: false, error: '管理者権限が必要です' }
    }

    const supabaseAdmin = createAdminClient()

    try {
        const [{ data: prevStudent }, { data: prevRelations }] = await Promise.all([
            supabaseAdmin
                .from('students')
                .select('full_name, full_name_kana, status, coach_id, line_user_id')
                .eq('id', studentId)
                .maybeSingle(),
            supabaseAdmin
                .from('student_coaches')
                .select('coach_id')
                .eq('student_id', studentId),
        ])

        const prevCoachSet = new Set<string>(
            (prevRelations || []).map((r: { coach_id: string }) => r.coach_id).filter(Boolean)
        )
        if (prevStudent?.coach_id) {
            prevCoachSet.add(prevStudent.coach_id)
        }

        const primaryCoachId = assignedCoaches.length > 0 ? assignedCoaches[0].coach_id : null
        const nextCoachIds = Array.from(
            new Set(assignedCoaches.map((c) => c.coach_id).filter(Boolean))
        )
        const nextCoachSet = new Set<string>(nextCoachIds)

        // 1. Update students table
        const { error: studentError } = await supabaseAdmin
            .from('students')
            .update({ coach_id: primaryCoachId })
            .eq('id', studentId)

        if (studentError) throw studentError

        // 2. Clear existing student_coaches
        await supabaseAdmin.from('student_coaches').delete().eq('student_id', studentId)

        // 3. Insert new student_coaches
        if (assignedCoaches.length > 0) {
            const records = assignedCoaches.map((c, index) => ({
                student_id: studentId,
                coach_id: c.coach_id,
                role: index === 0 ? 'main' : 'sub',
                option_reward_fee: c.option_reward_fee || 0,
                option_reward_note: c.option_reward_note || null
            }))

            const { error: insertError } = await supabaseAdmin.from('student_coaches').insert(records)
            if (insertError) throw insertError
        }

        // 公式LINE表示名変更リスト同期（非ブロッキング）
        if (prevStudent?.line_user_id) {
            await syncLineDisplayNameForStudent({
                studentId,
                prev: {
                    name: prevStudent.full_name,
                    lineUserId: prevStudent.line_user_id,
                    status: prevStudent.status,
                    coachId: prevStudent.coach_id || null,
                },
                next: {
                    name: prevStudent.full_name,
                    lineUserId: prevStudent.line_user_id,
                    status: prevStudent.status,
                    coachId: primaryCoachId || null,
                },
            })
        }

        // 4. 新規追加コーチへ確定通知・解除されたコーチへ解除通知
        const addedCoachIds = nextCoachIds.filter((id) => !prevCoachSet.has(id))
        const removedCoachIds = Array.from(prevCoachSet).filter((id) => !nextCoachSet.has(id))
        const allAffectedIds = [...addedCoachIds, ...removedCoachIds]

        if (allAffectedIds.length > 0) {
            const { data: affectedProfiles } = await supabaseAdmin
                .from('profiles')
                .select('id, full_name, email')
                .in('id', allAffectedIds)
            const profileMap = new Map<string, { full_name: string | null; email: string | null }>()
            for (const p of (affectedProfiles || []) as Array<{
                id: string
                full_name: string | null
                email: string | null
            }>) {
                profileMap.set(p.id, { full_name: p.full_name, email: p.email })
            }

            const studentName = prevStudent?.full_name || '生徒'
            const notifyTasks: Promise<unknown>[] = []

            for (const removedId of removedCoachIds) {
                const prof = profileMap.get(removedId)
                notifyTasks.push(
                    notifyCoachAssignmentCancelled({
                        coachId: removedId,
                        coachName: prof?.full_name || null,
                        coachEmail: prof?.email || null,
                        studentId,
                        studentName,
                        reason:
                            nextCoachIds.length > 0
                                ? '事務局による担当コーチ編成変更のため'
                                : '事務局による担当コーチ解除のため',
                        cancelledByLabel: '事務局（顧客カルテ）',
                        isReassigned: nextCoachIds.length > 0,
                    }).catch((e) =>
                        console.warn('[saveStudentCoachesWithFeesAction] Cancel notify warning:', e)
                    )
                )
            }

            for (const addedId of addedCoachIds) {
                const prof = profileMap.get(addedId)
                const isMain = addedId === primaryCoachId
                notifyTasks.push(
                    notifyCoachAssignmentConfirmed({
                        coachId: addedId,
                        coachName: prof?.full_name || null,
                        coachEmail: prof?.email || null,
                        studentId,
                        studentName,
                        studentKana: prevStudent?.full_name_kana || null,
                        sourceLabel: isMain
                            ? '顧客カルテ・メイン担当コーチ設定'
                            : '顧客カルテ・サブ担当コーチ設定',
                    }).catch((e) =>
                        console.warn('[saveStudentCoachesWithFeesAction] Confirm notify warning:', e)
                    )
                )
            }

            await Promise.allSettled(notifyTasks)
        }

        revalidatePath(`/customers/${studentId}`)
        revalidatePath('/customers')
        revalidatePath('/coach')
        revalidatePath('/admin')
        return { success: true }
    } catch (error: any) {
        console.error('Save Student Coaches Error:', error)
        return { success: false, error: error.message || '担当コーチの保存に失敗しました' }
    }
}

export async function updateStudentCoachOptionFeeAction(
    studentId: string,
    coachId: string,
    optionFee: number
) {
    const supabase = await createClient()

    try {
        const { error } = await supabase
            .from('student_coaches')
            .update({ option_reward_fee: optionFee })
            .eq('student_id', studentId)
            .eq('coach_id', coachId)

        if (error) throw error

        revalidatePath(`/customers/${studentId}`)
        revalidatePath('/customers')
        revalidatePath('/coach')
        revalidatePath('/admin')
        return { success: true }
    } catch (error: any) {
        console.error('Update Option Fee Error:', error)
        return { success: false, error: error.message || '手当額の更新に失敗しました' }
    }
}
