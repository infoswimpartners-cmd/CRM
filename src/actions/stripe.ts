'use server'

import { createClient } from '@/lib/supabase/server'
import { stripe } from '@/lib/stripe'
import Stripe from 'stripe'
import { revalidatePath } from 'next/cache'
import * as fs from 'fs'
import * as path from 'path'

function debugLog(msg: string) {
    try {
        const logPath = path.join(process.cwd(), 'debug_membership.log')
        const time = new Date().toISOString()
        fs.appendFileSync(logPath, `[${time}] ${msg}\n`)
    } catch (e) {
        console.error('Failed to write debug log:', e)
    }
}

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://member.swim-partners.com'

export async function createStripeCustomer(studentId: string) {
    try {
        const supabase = await createClient()

        // Auth Check
        const { data: authData, error: authError } = await supabase.auth.getUser()
        if (authError || !authData?.user) return { success: false, error: 'Unauthorized' }

        // Fetch Student
        const { data: student } = await supabase
            .from('students')
            .select('*')
            .eq('id', studentId)
            .single()

        if (!student) return { success: false, error: 'Student not found' }
        if (student.stripe_customer_id) return { success: false, error: 'Already registered' }

        const customer = await stripe.customers.create({
            name: student.full_name || undefined,
            email: student.contact_email || undefined,
            metadata: {
                studentId: student.id,
                studentNumber: student.student_number
            }
        })

        const { error } = await supabase
            .from('students')
            .update({ stripe_customer_id: customer.id })
            .eq('id', studentId)

        if (error) throw error

        revalidatePath(`/admin/students/${studentId}`)
        return { success: true, customerId: customer.id }
    } catch (error: any) {
        console.error('Stripe Create Customer Error:', error)
        return { success: false, error: error?.message || 'Failed to create Stripe customer' }
    }
}

export async function updateStudentStripeId(studentId: string, stripeCustomerId: string) {
    try {
        const supabase = await createClient()

        // Auth Check (Admin Only recommended, assuming user is admin/staff)
        const { data: authData, error: authError } = await supabase.auth.getUser()
        if (authError || !authData?.user) return { success: false, error: 'Unauthorized' }

        // Fetch Student
        const { data: student } = await supabase
            .from('students')
            .select('id')
            .eq('id', studentId)
            .single()

        if (!student) return { success: false, error: 'Student not found' }

        const { error } = await supabase
            .from('students')
            .update({ stripe_customer_id: stripeCustomerId })
            .eq('id', studentId)

        if (error) throw error

        revalidatePath(`/customers/${studentId}`)
        return { success: true }
    } catch (error: any) {
        console.error('Update Stripe ID Error:', error)
        return { success: false, error: error?.message || 'Failed to update Stripe ID' }
    }
}

export async function createPaymentSetupLink(studentId: string) {
    try {
        const supabase = await createClient()

        // Fetch Student
        const { data: student } = await supabase
            .from('students')
            .select('stripe_customer_id')
            .eq('id', studentId)
            .single()

        if (!student?.stripe_customer_id) return { success: false, error: 'No Stripe Customer ID' }

        const session = await stripe.checkout.sessions.create({
            customer: student.stripe_customer_id,
            mode: 'setup',
            currency: 'jpy',
            success_url: `${APP_URL}/customers/${studentId}?payment_setup=success`,
            cancel_url: `${APP_URL}/customers/${studentId}?payment_setup=cancel`,
            payment_method_types: ['card'],
        })

        return { success: true, url: session.url }
    } catch (error: any) {
        console.error('Stripe Setup Link Error:', error)
        return { success: false, error: error?.message || 'Failed to create setup link' }
    }
}

export async function getStripeCustomerStatus(stripeCustomerId: string) {
    try {
        const customer = await stripe.customers.retrieve(stripeCustomerId, {
            expand: ['invoice_settings.default_payment_method']
        })

        if (customer.deleted) return { deleted: true }

        let paymentMethod = customer.invoice_settings.default_payment_method

        // If no default, check if any exists and set it
        if (!paymentMethod) {
            const paymentMethods = await stripe.paymentMethods.list({
                customer: stripeCustomerId,
                type: 'card',
                limit: 1,
            })

            if (paymentMethods.data.length > 0) {
                paymentMethod = paymentMethods.data[0]
                // Auto-set as default
                await stripe.customers.update(stripeCustomerId, {
                    invoice_settings: { default_payment_method: paymentMethod.id }
                })
            }
        }

        return {
            hasPaymentMethod: !!paymentMethod,
            paymentMethod: typeof paymentMethod === 'object' ? paymentMethod : null
        }
    } catch (error) {
        console.error('Stripe Get Status Error:', error)
        return null
    }
}

export async function assignMembership(studentId: string, membershipTypeId: string | null, startTiming: 'immediate' | 'next' | 'next_next' = 'immediate') {
    try {
        const supabase = await createClient()

        // 1. Auth Check
        const { data: authData, error: authError } = await supabase.auth.getUser()
        if (authError || !authData?.user) return { success: false, error: 'Unauthorized' }

        // --- RESERVATION MODE ---
        // 2. Fetch Student with subscription info
        const { data: student } = await supabase
            .from('students')
            .select('stripe_customer_id, stripe_subscription_id, membership_type_id, apply_pair_pricing, is_two_person_lesson, apply_pair_membership_fee')
            .eq('id', studentId)
            .single()

        if (!student) return { success: false, error: 'Student not found' }

        // --- CASE: Unassign (Remove Membership) ---
        if (!membershipTypeId) {
            if (startTiming === 'next_next') {
                // 再来月からの予約を解除
                await supabase.from('students').update({
                    next_next_membership_type_id: null
                }).eq('id', studentId)

                revalidatePath(`/customers/${studentId}`)
                return { success: true }
            }

            if (startTiming === 'next') {
                // 来月からの予約を解除
                await supabase.from('students').update({
                    next_membership_type_id: null
                }).eq('id', studentId)

                revalidatePath(`/customers/${studentId}`)
                return { success: true }
            }

            if (student.stripe_subscription_id) {
                try {
                    await stripe.subscriptions.cancel(student.stripe_subscription_id)
                } catch (e) {
                    console.error('Error cancelling subscription:', e)
                }
            }

            await supabase.from('students').update({
                membership_type_id: null,
                stripe_subscription_id: null,
                next_membership_type_id: null,
                next_next_membership_type_id: null
            }).eq('id', studentId)

            revalidatePath(`/customers/${studentId}`)
            revalidatePath('/customers')
            revalidatePath('/students')
            revalidatePath('/admin')
            revalidatePath('/admin/approvals')
            revalidatePath('/admin/analytics')
            revalidatePath('/member/billing')
            revalidatePath('/member/dashboard')
            revalidatePath('/coach')
            return { success: true }
        }

        // --- CASE: Assign/Change Membership ---
        if (!student.stripe_customer_id) {
            return { success: false, error: '支払い方法が登録されていません。先にカード登録を完了してください。' }
        }

        if (startTiming === 'next_next') {
            // 再来月の場合はStripeには触らずデータベースのみ更新
            const { error: dbError } = await supabase.from('students')
                .update({ next_next_membership_type_id: membershipTypeId })
                .eq('id', studentId)

            if (dbError) throw dbError

            revalidatePath(`/customers/${studentId}`)
            return { success: true }
        }

        const { data: membership } = await supabase
            .from('membership_types')
            .select('name, stripe_price_id, fee, pair_fee, stripe_pair_price_id')
            .eq('id', membershipTypeId)
            .single()

        if (!membership?.stripe_price_id) {
            return { success: false, error: 'この会員種別はStripeと連携されていません。' }
        }

        // 生徒がペア受講対象かつ、ペア月謝会費適用フラグが有効（デフォルト）であるかを判定
        const isPairStudent = !!student.apply_pair_pricing || !!student.is_two_person_lesson
        const applyPairFee = isPairStudent && (student.apply_pair_membership_fee !== false)

        let targetPriceId = membership.stripe_price_id
        let targetFee = membership.fee

        if (applyPairFee && membership.stripe_pair_price_id) {
            targetPriceId = membership.stripe_pair_price_id
            targetFee = membership.pair_fee || Math.round(membership.fee * 1.5) // マスタにペア会費が未登録の場合はフォールバックとして1.5倍
            debugLog(`[AssignMembership] Using Pair Price ID: ${targetPriceId} (fee: ${targetFee}) for student ${studentId}`)
        } else {
            debugLog(`[AssignMembership] Using Normal Price ID: ${targetPriceId} (fee: ${targetFee}) for student ${studentId}`)
        }

        // --- ENVIRONMENT MAPPING (TEST MODE ONLY) ---
        const isTestMode = process.env.NODE_ENV !== 'production' && !targetPriceId.startsWith('price_live')
        
        // テスト環境で本番用価格ID（price_1TN...）を検知した場合、テスト用IDに差し替える
        if (isTestMode && targetPriceId === 'price_1TNtfKP0UQGtpYXmwzZ3Bp4s') {
            targetPriceId = 'price_1SwGXsP0UQGtpYXmHVVBOKjm'; // テスト用: テスト月2回会員
            debugLog(`[AssignMembership] Mapping Live Price to Test Price: ${targetPriceId}`);
        }

        let subscriptionId = student.stripe_subscription_id

        // Validate current subscription
        if (subscriptionId) {
            try {
                const sub = await stripe.subscriptions.retrieve(subscriptionId)
                if (sub.status === 'canceled') {
                    subscriptionId = null
                }
            } catch (e) {
                subscriptionId = null
            }
        }

        if (subscriptionId) {
            // Update existing subscription
            const subscription = await stripe.subscriptions.retrieve(subscriptionId)
            const itemId = subscription.items.data[0].id

            await stripe.subscriptions.update(subscriptionId, {
                items: [{
                    id: itemId,
                    price: targetPriceId
                }],
                // 来月からの場合は案分なし（次期から適用）、今すぐの場合は即時適用（即時決済は行わず、次月に合算請求）
                proration_behavior: startTiming === 'next' ? 'none' : 'create_prorations'
            })
        } else {
            // Create new subscription
            const nowUtc = new Date();
            const nowJst = new Date(nowUtc.getTime() + 9 * 60 * 60 * 1000);
            const nextMonthJst = new Date(Date.UTC(
                nowJst.getUTCFullYear(),
                nowJst.getUTCMonth() + 1, // 翌月
                1,                        // 1日
                -9, 0, 0                  // UTC基準で -9時間 = JSTの0時
            ));
            let anchorTimestamp = Math.floor(nextMonthJst.getTime() / 1000);

            const nowUnix = Math.floor(Date.now() / 1000);
            const minTrialEnd = nowUnix + (48 * 60 * 60) + 3600; // 48時間 + 1時間バッファ
            if (anchorTimestamp < minTrialEnd) {
                debugLog(`[AssignMembership] trial_end (${anchorTimestamp}) is less than 48 hours away. Shifting to minTrialEnd (${minTrialEnd}).`);
                anchorTimestamp = minTrialEnd;
            }

            const subscriptionParams: any = {
                customer: student.stripe_customer_id,
                items: [{ price: targetPriceId }],
                trial_end: anchorTimestamp,
                payment_behavior: 'default_incomplete',
                payment_settings: { save_default_payment_method: 'on_subscription' },
                expand: ['latest_invoice.payment_intent'],
            }

            // 「今すぐ変更（即時決済）」かつ初期費用が発生する場合
            // 即時での引き落としは行わず、インボイスアイテム（保留状態）としてStripeに登録し、次月の月謝請求と自動的に合算されるようにします。
            if (startTiming === 'immediate' && targetFee > 0) {
                try {
                    await stripe.invoiceItems.create({
                        customer: student.stripe_customer_id,
                        amount: targetFee,
                        currency: 'jpy',
                        description: `初期費用（初月分会費）: ${membership.name}${applyPairFee ? '（ペア）' : ''}`
                    })
                    debugLog(`[AssignMembership] Created pending invoice item for fee: ${targetFee}. This will be combined with the next monthly invoice.`)
                } catch (e) {
                    console.error('Pending Charge Invoice Item Error:', e)
                }
            }

            debugLog(`[AssignMembership] Creating Sub (startTiming=${startTiming}): ${JSON.stringify(subscriptionParams)}`)
            const subscription = await stripe.subscriptions.create(subscriptionParams)
            subscriptionId = subscription.id
        }

        // Update DB
        const updates: any = {
            stripe_subscription_id: subscriptionId,
        }

        if (startTiming === 'next') {
            updates.next_membership_type_id = membershipTypeId
            updates.next_next_membership_type_id = null
        } else {
            updates.membership_type_id = membershipTypeId
            updates.next_membership_type_id = null
            updates.next_next_membership_type_id = null
        }

        const { error: dbError } = await supabase.from('students')
            .update(updates)
            .eq('id', studentId)

        if (dbError) throw dbError

        revalidatePath(`/customers/${studentId}`)
        revalidatePath('/customers')
        revalidatePath('/students')
        revalidatePath('/admin')
        revalidatePath('/admin/approvals')
        revalidatePath('/admin/analytics')
        revalidatePath('/member/billing')
        revalidatePath('/member/dashboard')
        revalidatePath('/coach')
        return { success: true }

    } catch (error: any) {
        console.error('[AssignMembership] Error:', error)
        return { success: false, error: error.message || 'プランの割り当てに失敗しました' }
    }
}

export async function createImmediatePaymentInvoice(scheduleId: string) {
    try {
        const supabase = await createClient()

        // 1. Fetch Schedule & Student
        const { data: schedule } = await supabase
            .from('lesson_schedules')
            .select(`
                id,
                title,
                start_time,
                price,
                student:students (
                    id,
                    stripe_customer_id,
                    email:contact_email
                )
            `)
            .eq('id', scheduleId)
            .single()

        if (!schedule) throw new Error('Schedule not found')
        // @ts-ignore
        if (!schedule.student?.stripe_customer_id) throw new Error('No Stripe Customer ID')
        if (!schedule.price) throw new Error('Price not set')

        // 2. Create Invoice Item
        // @ts-ignore
        const customerId = schedule.student.stripe_customer_id
        const itemDescription = `追加レッスン料 (${new Date(schedule.start_time).toLocaleDateString()}): ${schedule.title}`

        const invoiceItem = await stripe.invoiceItems.create({
            customer: customerId,
            amount: schedule.price,
            currency: 'jpy',
            description: itemDescription,
            metadata: {
                schedule_id: schedule.id,
                type: 'immediate_overage'
            }
        })

        // 顧客の領収書メモ（但書）設定を確認（体験以降ベース「◯月分水泳レッスン費として」を自動適用）
        let receiptMemo: string | undefined
        try {
            const { resolveInvoiceMemo } = await import('@/lib/billing-memo')
            const cus = await stripe.customers.retrieve(customerId)
            if (cus && !('deleted' in cus && cus.deleted)) {
                receiptMemo = resolveInvoiceMemo(cus.metadata, { isTrial: false })
            }
        } catch {}

        // 3. Create Invoice (Collection Method: send_invoice)
        const invoice = await stripe.invoices.create({
            customer: customerId,
            collection_method: 'send_invoice',
            days_until_due: 1, // Due tomorrow basically
            auto_advance: true, // Auto-finalize
            ...(receiptMemo ? { description: receiptMemo } : {}),
            metadata: {
                schedule_id: schedule.id,
                type: 'immediate_overage'
            }
        })

        // 4. Finalize
        const finalized = await stripe.invoices.finalizeInvoice(invoice.id)

        // [FIX] Casting to any to avoid "payment_intent does not exist on type Response<Invoice>" error
        const paymentIntentId = (finalized as any).payment_intent

        // 5. Update DB
        await supabase
            .from('lesson_schedules')
            .update({
                billing_status: 'awaiting_payment', // Confirmed status
                stripe_invoice_item_id: invoiceItem.id,
                // Handle payment_intent id extraction (string or object)
                payment_intent_id: typeof paymentIntentId === 'string' ? paymentIntentId : paymentIntentId?.id ?? null
            })
            .eq('id', scheduleId)

        return {
            success: true,
            invoiceUrl: finalized.hosted_invoice_url,
            paymentIntentId: typeof paymentIntentId === 'string' ? paymentIntentId : paymentIntentId?.id ?? null
        }

    } catch (error: any) {
        console.error('Create Immediate Invoice Error:', error)
        return { success: false, error: error?.message || '即時インボイス作成に失敗しました' }
    }
}

export async function createStripeInvoiceItemOnly(scheduleId: string) {
    try {
        const { createAdminClient } = await import('@/lib/supabase/admin')
        const supabase = createAdminClient()
        // 1. Fetch Schedule, Lesson Master & Student Membership details
        const { data: schedule } = await supabase
            .from('lesson_schedules')
            .select(`
                id,
                title,
                start_time,
                price,
                lesson_master:lesson_masters (
                    name
                ),
                student:students (
                    id,
                    stripe_customer_id,
                    stripe_subscription_id,
                    is_bank_transfer,
                    email:contact_email,
                    membership:membership_types!students_membership_type_id_fkey (
                        name,
                        fee
                    )
                )
            `)
            .eq('id', scheduleId)
            .single()

        if (!schedule) throw new Error('Schedule not found')
        // @ts-ignore
        if (!schedule.student?.stripe_customer_id) throw new Error('No Stripe Customer ID')
        if (!schedule.price) throw new Error('Price not set')

        // 新しい単発会員（年額サブスクが有効な会員）の場合は Stripe に保留中アイテムを事前作成せず、
        // 報告済み実績（lessons）をもとに毎月5日のまとめ請求バッチで一括請求する（年会費更新への混入防止）
        const { isAnnualSingleSubscriptionStudent } = await import('@/lib/single-monthly-billing')
        // @ts-ignore
        const isAnnualSingle = await isAnnualSingleSubscriptionStudent(schedule.student)

        if (isAnnualSingle) {
            await supabase
                .from('lesson_schedules')
                .update({
                    billing_status: 'ready_to_invoice',
                })
                .eq('id', scheduleId)

            return {
                success: true,
                invoiceItemId: null as string | null,
                deferredToMonthlyBatch: true,
            }
        }

        // 2. Create Invoice Item (Pending, will be picked up by the next invoice/subscription)
        // @ts-ignore
        const customerId = schedule.student.stripe_customer_id

        // 日時フォーマットの構築 (例: 2026年5月28日(木))
        const startDate = new Date(schedule.start_time)
        const dateStr = startDate.toLocaleDateString('ja-JP', {
            timeZone: 'Asia/Tokyo',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            weekday: 'short'
        })

        // 単発会員かどうかの判定
        // @ts-ignore
        const membershipSource = schedule.student?.membership
        const membership = Array.isArray(membershipSource) ? membershipSource[0] : membershipSource
        const membershipName = membership?.name || ''
        const isSinglePlan = membershipName.includes('単発')

        let itemDescription = ''
        if (isSinglePlan) {
            // @ts-ignore
            const lessonTypeName = schedule.lesson_master?.name || 'レッスン'
            itemDescription = `${lessonTypeName} [受講日: ${dateStr}]`
        } else {
            itemDescription = `追加レッスン料 [受講日: ${dateStr}]`
        }

        const invoiceItem = await stripe.invoiceItems.create({
            customer: customerId,
            amount: schedule.price,
            currency: 'jpy',
            description: itemDescription,
            metadata: {
                schedule_id: schedule.id,
                type: 'deferred_overage'
            }
        })

        // 3. Update DB
        await supabase
            .from('lesson_schedules')
            .update({
                billing_status: 'ready_to_invoice', // Waiting for the next monthly invoice
                stripe_invoice_item_id: invoiceItem.id
            })
            .eq('id', scheduleId)

        return {
            success: true,
            invoiceItemId: invoiceItem.id as string | null,
            deferredToMonthlyBatch: false,
        }

    } catch (error: any) {
        console.error('Create Invoice Item Only Error:', error)
        return { success: false, error: error.message }
    }
}

// THE TRIO専用 チケット購入 (Checkout Session作成)
export async function createTrioTicketCheckoutSession(studentId: string, ticketCount: number = 1) {
    try {
        const supabase = await createClient()

        // 1. Fetch Student
        const { data: student } = await supabase
            .from('students')
            .select('stripe_customer_id, contact_email, full_name')
            .eq('id', studentId)
            .single()

        if (!student) return { success: false, error: 'Student not found' }
        if (!student.stripe_customer_id) return { success: false, error: 'クレジットカードの登録がありません。マイページより登録を完了してください。' }

        // 仮の決済価格 (本番はProduct/Price IDを用いるかDB設定から引く)
        const TRIO_TICKET_PRICE = 5000;
        const totalAmount = TRIO_TICKET_PRICE * ticketCount;

        const session = await stripe.checkout.sessions.create({
            customer: student.stripe_customer_id,
            mode: 'payment',
            currency: 'jpy',
            line_items: [
                {
                    price_data: {
                        currency: 'jpy',
                        product_data: {
                            name: 'THE TRIO レッスンチケット',
                            description: '最大3名のマッチング・ファースト型プレミアム水泳教室参加チケット',
                        },
                        unit_amount: TRIO_TICKET_PRICE,
                    },
                    quantity: ticketCount,
                }
            ],
            success_url: `${APP_URL}/trio/dashboard?ticket_purchase=success`,
            cancel_url: `${APP_URL}/trio/dashboard?ticket_purchase=cancel`,
            metadata: {
                studentId: studentId,
                type: 'trio_ticket_purchase',
                ticketAmount: ticketCount.toString()
            }
        })

        return { success: true, url: session.url }
    } catch (error: any) {
        console.error('Create Trio Ticket Checkout Session Error:', error)
        return { success: false, error: error.message || 'チケット購入画面の生成に失敗しました' }
    }
}

export interface StripeInvoiceItemSummary {
    id: string
    description: string | null
    amount: number
    quantity: number | null
    period_start?: number
    period_end?: number
}

export interface StripeInvoiceSummary {
    id: string
    number: string | null
    customer_id: string | null
    customer_name: string | null
    customer_email: string | null
    student?: {
        id: string
        full_name: string | null
        second_student_name?: string | null
        student_number: string | null
    } | null
    amount_due: number
    amount_paid: number
    currency: string
    status: string | null
    created: number // unix timestamp (seconds)
    due_date: number | null
    billing_reason: string | null
    hosted_invoice_url: string | null
    invoice_pdf: string | null
    lines: StripeInvoiceItemSummary[]
}

export interface GetStripeInvoicesOptions {
    limit?: number
    customerId?: string
    status?: string // 'all' | 'paid' | 'open' | 'void' | 'draft' | 'uncollectible'
    startingAfter?: string
    endingBefore?: string
}

/**
 * Stripeで請求を行った履歴（インボイス履歴）を取得する
 */
export async function getStripeInvoices(options: GetStripeInvoicesOptions = {}) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
            return { success: false, error: 'Unauthorized', data: [], hasMore: false }
        }

        const stripeClient = process.env.STRIPE_SECRET_KEY_LIVE
            ? new Stripe(process.env.STRIPE_SECRET_KEY_LIVE, { apiVersion: '2025-12-15.clover' as any })
            : stripe

        const params: any = {
            limit: Math.min(options.limit || 50, 100),
        }
        if (options.customerId) {
            params.customer = options.customerId
        }
        if (options.status && options.status !== 'all') {
            params.status = options.status
        }
        if (options.startingAfter) {
            params.starting_after = options.startingAfter
        }
        if (options.endingBefore) {
            params.ending_before = options.endingBefore
        }

        const invoicesList = await stripeClient.invoices.list(params)

        // Supabaseの生徒テーブルと突合して生徒名・会員番号を取得
        const customerIds = [...new Set(invoicesList.data.map(i => typeof i.customer === 'string' ? i.customer : (i.customer as any)?.id).filter(Boolean))] as string[]
        const studentMap: Record<string, { id: string; full_name: string | null; second_student_name?: string | null; student_number: string | null }> = {}

        if (customerIds.length > 0) {
            const { createAdminClient } = await import('@/lib/supabase/admin')
            const adminClient = createAdminClient()
            const { data: students } = await adminClient
                .from('students')
                .select('id, full_name, second_student_name, student_number, stripe_customer_id')
                .in('stripe_customer_id', customerIds)

            if (students) {
                for (const st of students) {
                    if (st.stripe_customer_id) {
                        studentMap[st.stripe_customer_id] = {
                            id: st.id,
                            full_name: st.full_name,
                            second_student_name: st.second_student_name,
                            student_number: st.student_number,
                        }
                    }
                }
            }
        }

        const formattedInvoices: StripeInvoiceSummary[] = invoicesList.data.map(inv => {
            const cusId = typeof inv.customer === 'string' ? inv.customer : (inv.customer as any)?.id || null
            return {
                id: inv.id,
                number: inv.number || null,
                customer_id: cusId,
                customer_name: inv.customer_name || null,
                customer_email: inv.customer_email || null,
                student: cusId ? studentMap[cusId] || null : null,
                amount_due: inv.amount_due,
                amount_paid: inv.amount_paid,
                currency: inv.currency,
                status: inv.status || null,
                created: inv.created,
                due_date: inv.due_date || null,
                billing_reason: inv.billing_reason || null,
                hosted_invoice_url: inv.hosted_invoice_url || null,
                invoice_pdf: inv.invoice_pdf || null,
                lines: (inv.lines?.data || []).map(line => ({
                    id: line.id,
                    description: line.description ?? null,
                    amount: line.amount,
                    quantity: line.quantity ?? null,
                    period_start: line.period?.start ?? null,
                    period_end: line.period?.end ?? null,
                })),
            }
        })

        // RSC境界での非シリアライズ値防止のためJSONシリアライズ可能に整形
        const safeData: StripeInvoiceSummary[] = JSON.parse(JSON.stringify(formattedInvoices))

        return {
            success: true,
            data: safeData,
            hasMore: Boolean(invoicesList.has_more),
        }
    } catch (error: any) {
        console.error('[getStripeInvoices] Error:', error)
        return {
            success: false,
            error: error?.message || 'インボイス履歴の取得に失敗しました',
            data: [],
            hasMore: false,
        }
    }
}

/**
 * Stripe顧客の請求先宛名および領収書メモ（体験用・通常用但書）を取得する
 */
export async function getStripeCustomerBillingSettings(stripeCustomerId: string) {
    try {
        if (!stripeCustomerId) {
            return { success: false, error: 'Stripe顧客IDがありません' }
        }
        const customer = await stripe.customers.retrieve(stripeCustomerId)
        if (!customer || ('deleted' in customer && customer.deleted)) {
            return { success: false, error: 'Stripe上に顧客データが存在しません' }
        }
        const { extractCustomerMemoSettings } = await import('@/lib/billing-memo')
        const { trialMemo, regularMemo } = extractCustomerMemoSettings(customer.metadata)
        return {
            success: true,
            billingName: customer.name || '',
            trialMemo,
            regularMemo,
            receiptMemo: regularMemo || trialMemo,
        }
    } catch (error: any) {
        console.error('[getStripeCustomerBillingSettings] Error:', error)
        return { success: false, error: error?.message || '取得に失敗しました' }
    }
}

/**
 * Stripe顧客の請求先宛名および領収書メモ（体験用・通常用但書）を更新する（CRM上の生徒名は変更しない）
 */
export async function updateStripeCustomerBillingSettings(
    studentId: string,
    stripeCustomerId: string,
    billingName: string,
    trialMemo: string,
    regularMemo: string = ''
) {
    try {
        if (!stripeCustomerId) {
            return { success: false, error: 'Stripe顧客IDがありません' }
        }
        const customer = await stripe.customers.retrieve(stripeCustomerId)
        if (!customer || ('deleted' in customer && customer.deleted)) {
            return { success: false, error: 'Stripe上に顧客データが存在しません' }
        }

        const trimmedName = billingName.trim()
        const trimmedTrial = trialMemo.trim()
        const trimmedRegular = regularMemo.trim()

        await stripe.customers.update(stripeCustomerId, {
            ...(trimmedName ? { name: trimmedName } : {}),
            metadata: {
                ...(customer.metadata || {}),
                trial_receipt_memo: trimmedTrial,
                regular_receipt_memo: trimmedRegular,
                receipt_memo: trimmedRegular || trimmedTrial,
            },
        })

        revalidatePath(`/customers/${studentId}`)
        return { success: true }
    } catch (error: any) {
        console.error('[updateStripeCustomerBillingSettings] Error:', error)
        return { success: false, error: error?.message || '更新に失敗しました' }
    }
}

export interface CustomerReceiptItem {
    id: string
    kind: 'invoice' | 'charge'
    number: string | null
    amount: number
    status: string
    created: number
    description: string | null
    customerName: string | null
    invoicePdfUrl: string | null
    hostedUrl: string | null
    receiptUrl: string | null
}

/**
 * Stripe顧客の請求書・領収書・レシート一覧を取得する
 */
export async function getCustomerReceiptsAndInvoices(stripeCustomerId: string) {
    try {
        if (!stripeCustomerId) {
            return { success: false, error: 'Stripe顧客IDがありません', items: [] as CustomerReceiptItem[] }
        }

        const [invoicesRes, chargesRes] = await Promise.all([
            stripe.invoices.list({ customer: stripeCustomerId, limit: 15 }),
            stripe.charges.list({ customer: stripeCustomerId, limit: 15 }),
        ])

        const invoicePaymentIntentIds = new Set<string>()
        const items: CustomerReceiptItem[] = []

        for (const inv of invoicesRes.data) {
            const piId = typeof (inv as any).payment_intent === 'string'
                ? (inv as any).payment_intent
                : (inv as any).payment_intent?.id
            if (piId) invoicePaymentIntentIds.add(piId)

            items.push({
                id: inv.id,
                kind: 'invoice',
                number: inv.number || null,
                amount: inv.amount_paid || inv.amount_due || 0,
                status: inv.status || 'unknown',
                created: inv.created,
                description: inv.description || inv.lines?.data?.[0]?.description || null,
                customerName: inv.customer_name || null,
                invoicePdfUrl: inv.invoice_pdf || null,
                hostedUrl: inv.hosted_invoice_url || null,
                receiptUrl: null,
            })
        }

        // Invoiceに紐づかない単発決済（体験事前決済の通常Checkoutなど）のレシートも追加
        for (const ch of chargesRes.data) {
            const piId = typeof ch.payment_intent === 'string' ? ch.payment_intent : ch.payment_intent?.id
            const invId = (ch as any).invoice
            if (invId || (piId && invoicePaymentIntentIds.has(piId))) {
                continue
            }
            if (!ch.paid) continue

            items.push({
                id: ch.id,
                kind: 'charge',
                number: null,
                amount: ch.amount,
                status: ch.refunded ? 'refunded' : 'paid',
                created: ch.created,
                description: ch.description || null,
                customerName: ch.billing_details?.name || null,
                invoicePdfUrl: null,
                hostedUrl: null,
                receiptUrl: ch.receipt_url || null,
            })
        }

        items.sort((a, b) => b.created - a.created)

        return {
            success: true,
            items: JSON.parse(JSON.stringify(items)) as CustomerReceiptItem[],
        }
    } catch (error: any) {
        console.error('[getCustomerReceiptsAndInvoices] Error:', error)
        return {
            success: false,
            error: error?.message || '領収書履歴の取得に失敗しました',
            items: [] as CustomerReceiptItem[],
        }
    }
}

