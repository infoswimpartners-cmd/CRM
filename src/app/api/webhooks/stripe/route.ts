import { NextRequest, NextResponse } from 'next/server'
import { stripe } from '@/lib/stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { emailService } from '@/lib/email'
import { lineService } from '@/lib/line'
import { syncLineDisplayNameForStudent } from '@/lib/line-display-name-service'
import Stripe from 'stripe'

export async function POST(req: NextRequest) {
    const body = await req.text()
    const signature = req.headers.get('stripe-signature') as string

    if (!process.env.STRIPE_WEBHOOK_SECRET) {
        console.error('Missing STRIPE_WEBHOOK_SECRET')
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
    const secret = process.env.STRIPE_WEBHOOK_SECRET;

    let event: Stripe.Event

    try {
        event = stripe.webhooks.constructEvent(
            body,
            signature,
            secret
        )
    } catch (err: any) {
        console.error(`Webhook Signature Verification Failed: ${err.message}`)
        return NextResponse.json({ error: 'Webhook Error' }, { status: 400 })
    }

    const supabaseAdmin = createAdminClient()

    try {
        switch (event.type) {
            case 'checkout.session.completed': {
                const session = event.data.object as Stripe.Checkout.Session
                const { studentId, type, lessonDate, location, line_user_id, membership_type_id } = session.metadata || {}

                if (type === 'trial_fee' && studentId) {
                    const { scheduleId } = session.metadata || {}
                    console.log(`[Stripe Webhook] Processing Trial Confirmation for Student: ${studentId}, Schedule: ${scheduleId}`)

                    const { data: prevStudent } = await supabaseAdmin
                        .from('students')
                        .select('full_name, status, coach_id, line_user_id')
                        .eq('id', studentId)
                        .maybeSingle()

                    // 1. Update Student Status
                    const { error: dbError } = await supabaseAdmin
                        .from('students')
                        .update({ status: 'trial_confirmed' })
                        .eq('id', studentId)

                    if (dbError) {
                        console.error('[Stripe Webhook] Student Status Update Failed:', dbError)
                    } else {
                        console.log(`[Stripe Webhook] Student ${studentId} status updated to trial_confirmed`)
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
                                    status: 'trial_confirmed',
                                    coachId: prevStudent.coach_id || null,
                                },
                            })
                        }
                    }

                    // 2. Update Lesson Schedule Status
                    let scheduleIdsToUpdate: string[] = scheduleId ? [scheduleId] : []
                    if (session.metadata?.relatedScheduleIds) {
                        try {
                            const parsed = JSON.parse(session.metadata.relatedScheduleIds)
                            if (Array.isArray(parsed) && parsed.length > 0) {
                                scheduleIdsToUpdate = parsed
                            }
                        } catch {}
                    }

                    if (scheduleIdsToUpdate.length > 0) {
                        const { error: schedError } = await supabaseAdmin
                            .from('lesson_schedules')
                            .update({ 
                                billing_status: 'paid',
                                payment_intent_id: session.payment_intent as string || null 
                            })
                            .in('id', scheduleIdsToUpdate)
                        
                        if (schedError) {
                            console.error('[Stripe Webhook] Schedule Status Update Failed:', schedError)
                        } else {
                            console.log(`[Stripe Webhook] Schedules [${scheduleIdsToUpdate.join(', ')}] marked as paid`)
                        }
                    }

                    // 3. Fetch Student Info for Email and LINE
                    const { data: student, error: fetchError } = await supabaseAdmin
                        .from('students')
                        .select('contact_email, full_name, line_user_id')
                        .eq('id', studentId)
                        .single()

                    let coachName = '未定';
                    if (scheduleId) {
                        const { data: sched } = await supabaseAdmin
                            .from('lesson_schedules')
                            .select('coach_id')
                            .eq('id', scheduleId)
                            .single();
                        if (sched?.coach_id) {
                            const { data: p } = await supabaseAdmin
                                .from('profiles')
                                .select('full_name')
                                .eq('id', sched.coach_id)
                                .single();
                            if (p?.full_name) {
                                coachName = p.full_name;
                            }
                        }
                    }

                    if (student && !fetchError) {
                        const formattedDate = lessonDate
                            ? new Date(lessonDate).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })
                            : '未定'
                        const lessonLocation = location || '未定'

                        // 4. お礼メール送信 (パーソナル体験専用トリガー)
                        const appUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://manager.swim-partners.com').replace(/\/$/, '')
                        const firstTimeGuideUrl = `${appUrl}/for-firsttime`

                        await emailService.sendTriggerEmail(
                            'trial_payment_completed',
                            student.contact_email,
                            {
                                name: student.full_name,
                                full_name: student.full_name,
                                lesson_date: formattedDate,
                                location: lessonLocation,
                                coach_name: coachName,
                                title: '体験レッスン',
                                amount: (session.amount_total || 0).toLocaleString(),
                                guide_url: firstTimeGuideUrl,
                            }
                        )

                    }
                } else if (type === 'ticket_purchase' && studentId) {
                    // --- TICKET PURCHASE LOGIC ---
                    const amount = parseInt(session.metadata?.ticketAmount || '0', 10);
                    console.log(`[Stripe Webhook] Processing Ticket Purchase for Student: ${studentId}, Amount: ${amount}`);

                    if (amount > 0) {
                        // 1. Fetch current tickets
                        const { data: student, error: fetchError } = await supabaseAdmin
                            .from('students')
                            .select('current_tickets')
                            .eq('id', studentId)
                            .single();

                        if (fetchError || !student) {
                            console.error('[Stripe Webhook] Failed to fetch student for ticket update:', fetchError);
                            throw fetchError;
                        }

                        const currentBalance = student.current_tickets || 0;
                        const newBalance = currentBalance + amount;

                        // 2. Update Student Balance
                        const { error: updateError } = await supabaseAdmin
                            .from('students')
                            .update({ current_tickets: newBalance })
                            .eq('id', studentId);

                        if (updateError) {
                            console.error('[Stripe Webhook] Failed to update ticket balance:', updateError);
                            throw updateError;
                        }

                        // 3. Record Transaction
                        try {
                            const { error: txError } = await supabaseAdmin
                                .from('ticket_transactions')
                                .insert({
                                    student_id: studentId,
                                    change_amount: amount,
                                    balance_after: newBalance,
                                    reason: 'チケット購入',
                                    related_id: session.id // Store Stripe Session ID
                                });

                            if (txError) {
                                console.error('[Stripe Webhook] Failed to insert transaction record:', txError);
                            }

                            // 4. お礼メール送信 (payment_success トリガー)
                            try {
                                const { data: stdInfo } = await supabaseAdmin.from('students').select('contact_email, full_name').eq('id', studentId).single();
                                if (stdInfo?.contact_email) {
                                    await emailService.sendTriggerEmail('payment_success', stdInfo.contact_email, {
                                        name: stdInfo.full_name,
                                        title: session.metadata?.ticket_name || 'チケット購入',
                                        amount: (session.amount_total || 0).toLocaleString() + '円'
                                    });
                                }
                            } catch (e) {
                                console.error('[Stripe Webhook] Email error:', e);
                            }

                        } catch (e) {
                            console.error('[Stripe Webhook] Transaciton insert failed (Unknown error):', e);
                        }

                        console.log(`[Stripe Webhook] Successfully added ${amount} tickets to Student ${studentId}. New Balance: ${newBalance}`);
                    }
                } else if (type === 'trio_trial' && studentId) {
                    // --- THE TRIO TRIAL PAYMENT LOGIC ---
                    const slotId = session.metadata?.slotId;
                    console.log(`[Stripe Webhook] Processing THE TRIO Trial Payment for Student: ${studentId}, Slot: ${slotId}`);

                    if (slotId) {
                        // Update payment_status in trio_entries and clear expiration
                        const { error: updateError } = await supabaseAdmin
                            .from('trio_entries')
                            .update({ 
                                payment_status: 'paid',
                                expires_at: null 
                            })
                            .eq('student_id', studentId)
                            .eq('slot_id', slotId);

                        if (updateError) {
                            console.error('[Stripe Webhook] Failed to update TRIO trial payment status:', updateError);
                            throw updateError;
                        }

                        console.log(`[Stripe Webhook] Successfully marked TRIO Trial Payment as paid for Student ${studentId}`);

                        // 2. お礼メール送信 (payment_success トリガー)
                        try {
                            const [{ data: stdInfo }, { data: slotInfo }] = await Promise.all([
                                supabaseAdmin.from('students').select('contact_email, full_name').eq('id', studentId).single(),
                                supabaseAdmin.from('trio_slots').select('start_at').eq('id', slotId).single()
                            ]);

                            if (stdInfo?.contact_email && slotInfo) {
                                const formattedDate = new Date(slotInfo.start_at).toLocaleString('ja-JP', { 
                                    timeZone: 'Asia/Tokyo',
                                    year: 'numeric',
                                    month: '2-digit',
                                    day: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit'
                                });

                                await emailService.sendTriggerEmail('trio_trial_payment_completed', stdInfo.contact_email, {
                                    name: stdInfo.full_name,
                                    lesson_date: formattedDate,
                                    title: 'THE TRIO 体験レッスン',
                                    amount: (session.amount_total || 0).toLocaleString() + '円'
                                });
                            }
                        } catch (e) {
                            console.error('[Stripe Webhook] TRIO Email error:', e);
                        }
                    }
                } else if (type === 'trio_ticket_purchase' && studentId) {
                    // --- THE TRIO TICKET PURCHASE LOGIC ---
                    const amount = parseInt(session.metadata?.ticketAmount || '0', 10);
                    console.log(`[Stripe Webhook] Processing THE TRIO Ticket Purchase for Student: ${studentId}, Amount: ${amount}`);

                    if (amount > 0) {
                        // 1. Fetch current TRIO tickets
                        const { data: student, error: fetchError } = await supabaseAdmin
                            .from('students')
                            .select('trio_ticket_balance')
                            .eq('id', studentId)
                            .single();

                        if (fetchError || !student) {
                            console.error('[Stripe Webhook] Failed to fetch student for TRIO ticket update:', fetchError);
                            throw fetchError;
                        }

                        const currentBalance = student.trio_ticket_balance || 0;
                        const newBalance = currentBalance + amount;

                        // 2. Update Student Balance
                        const { error: updateError } = await supabaseAdmin
                            .from('students')
                            .update({ trio_ticket_balance: newBalance })
                            .eq('id', studentId);

                        if (updateError) {
                            console.error('[Stripe Webhook] Failed to update TRIO ticket balance:', updateError);
                            throw updateError;
                        }

                        console.log(`[Stripe Webhook] Successfully added ${amount} TRIO tickets to Student ${studentId}. New Balance: ${newBalance}`);
                    }
                } else if (type === 'trio_enrollment' && studentId) {
                    // --- THE TRIO ENROLLMENT LOGIC ---
                    console.log(`[Stripe Webhook] Processing THE TRIO Enrollment for Student: ${studentId}`);
                    const trioUpdateData: Record<string, unknown> = {
                        is_trio: true,
                        status: 'active',
                    };
                    if (typeof session.customer === 'string') {
                        trioUpdateData.stripe_customer_id = session.customer;
                    }
                    if (typeof session.subscription === 'string') {
                        trioUpdateData.stripe_subscription_id = session.subscription;
                    }

                    const { error: trioUpdateError } = await supabaseAdmin
                        .from('students')
                        .update(trioUpdateData)
                        .eq('id', studentId);

                    if (trioUpdateError) {
                        console.error('[Stripe Webhook] Failed to update student for TRIO enrollment:', trioUpdateError);
                        throw trioUpdateError;
                    }

                    try {
                        const { data: stdInfo } = await supabaseAdmin
                            .from('students')
                            .select('contact_email, full_name')
                            .eq('id', studentId)
                            .single();

                        if (stdInfo?.contact_email) {
                            await emailService.sendTriggerEmail(
                                'enrollment_completed',
                                stdInfo.contact_email,
                                {
                                    name: stdInfo.full_name,
                                    plan_name: 'THE TRIO',
                                    start_date: new Date().toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' }),
                                },
                                { studentId }
                            );
                        }
                    } catch (e) {
                        console.error('[Stripe Webhook] TRIO Enrollment Email error:', e);
                    }
                } else if (type === 'swim_step') {
                    // --- スイムステップ（城東小学校プール）事前決済完了処理 ---
                    const {
                        bookingId,
                        lineUserId,
                        parentName,
                        parentKana,
                        childName,
                        childKana,
                        childAge,
                        phone,
                        email,
                        planType,
                        planName,
                        amount,
                        selectedSlotsJson
                    } = session.metadata || {};

                    console.log(`[Stripe Webhook] Processing Swim Step Payment: Booking ID: ${bookingId}, Parent: ${parentName}, Child: ${childName}`);

                    let selectedSlots: any[] = [];
                    try {
                        if (selectedSlotsJson) {
                            selectedSlots = JSON.parse(selectedSlotsJson);
                        }
                    } catch (e) {
                        console.error('[Stripe Webhook] Failed to parse selectedSlotsJson:', e);
                    }

                    // 1. DB (swim_step_bookings) のステータスを paid に更新または新規登録
                    try {
                        if (bookingId) {
                            await supabaseAdmin
                                .from('swim_step_bookings')
                                .update({
                                    payment_status: 'paid',
                                    stripe_payment_intent_id: session.payment_intent as string || null,
                                    stripe_session_id: session.id,
                                    updated_at: new Date().toISOString()
                                })
                                .eq('id', bookingId);
                        } else {
                            // bookingIdがない場合のフォールバック作成
                            await supabaseAdmin
                                .from('swim_step_bookings')
                                .insert({
                                    line_user_id: lineUserId || null,
                                    parent_name: parentName || '未登録',
                                    parent_kana: parentKana || '',
                                    phone: phone || '',
                                    email: email || session.customer_details?.email || '',
                                    child_name: childName || '未登録',
                                    child_kana: childKana || '',
                                    child_age: childAge || '',
                                    plan_type: planType || 'single',
                                    amount: parseInt(amount || '0', 10),
                                    payment_status: 'paid',
                                    stripe_session_id: session.id,
                                    stripe_payment_intent_id: session.payment_intent as string || null,
                                    selected_slots: selectedSlots,
                                    status: 'confirmed'
                                });
                        }
                    } catch (dbErr) {
                        console.error('[Stripe Webhook] Swim Step DB Update Error:', dbErr);
                    }

                    // 2. 選択日程テキストの整形
                    const slotsListText = selectedSlots.length > 0
                        ? selectedSlots.map(s => `・${s.dateLabel || ''} ${s.className || ''}`).join('\n')
                        : '・10月限定クラス';

                    // 3. LINE公式アカウントへ予約完了メッセージをプッシュ送信
                    const targetLineUserId = lineUserId || session.metadata?.line_user_id;
                    if (targetLineUserId) {
                        const lineMessage = `【予約完了】ご参加ありがとうございます！🎉

スイムステップ（城東小学校プール）へのお申し込み・決済が完了いたしました。

━━━━━━━━━━━━━━━━━━━
■ ご予約内容
・保護者様：${parentName || '保護者'} 様
・お子様名：${childName || 'お子様'}（${childAge || ''}）
・参加プラン：${planName || 'スイムステップチケット'}
・ご参加日程：
${slotsListText}
━━━━━━━━━━━━━━━━━━━

■ 会場アクセス
城東小学校プール（受付はプール棟入口）
※開始10分前までにお集まりください。

■ 当日の持ち物
・水着（指定なし）
・水泳帽（スイムキャップ）
・ゴーグル
・バスタオル
・飲み物（水分補給用）

■ キャンセル・日程変更について
キャンセルや日程変更をご希望の場合は、前日正午までにこのLINEトーク画面へメッセージにてご連絡ください。
（※前日正午以降のキャンセルは規定により100%のキャンセル料が発生いたします）

ご不明な点やお子様の体調不良等ございましたら、このLINEトーク画面よりお気軽にご連絡ください。
当日お会いできるのをコーチ一同楽しみにしております！`;

                        try {
                            const lineSent = await lineService.pushMessage(targetLineUserId, lineMessage);
                            console.log(`[Stripe Webhook] Swim Step LINE Push Sent: ${lineSent}`);
                        } catch (lineErr) {
                            console.error('[Stripe Webhook] Swim Step LINE Push Error:', lineErr);
                        }
                    }

                    // 4. お礼メール送信
                    const customerEmail = email || session.customer_details?.email;
                    if (customerEmail) {
                        try {
                            await emailService.sendTriggerEmail('payment_success', customerEmail, {
                                name: parentName || '保護者様',
                                title: `スイムステップ（${planName || '10月限定クラス'}）`,
                                amount: (session.amount_total || 0).toLocaleString() + '円'
                            });
                        } catch (mailErr) {
                            console.error('[Stripe Webhook] Swim Step Email Send Error:', mailErr);
                        }
                    }
                } else if (type === 'membership_enrollment') {
                    const studentId = session.metadata?.studentId
                    const lineUserId = line_user_id || session.metadata?.line_user_id
                    const authUserId = (session.metadata?.auth_user_id || '').trim()
                    const checkoutName = (session.customer_details?.name || (session.metadata as any)?.name || '').trim()
                    const checkoutEmail = (session.customer_details?.email || (session.metadata as any)?.email || '').trim()
                    const checkoutPhone = (session.customer_details?.phone || (session.metadata as any)?.phone || '').trim()
                    let planId = membership_type_id || session.metadata?.membership_type_id
                    // Payment Link経由（plan_code: 'monthly_1_60'）の場合は月1回プラン（60分）をDBから解決
                    if (!planId && session.metadata?.plan_code === 'monthly_1_60') {
                        const { data: m1Plan } = await supabaseAdmin
                            .from('membership_types')
                            .select('id')
                            .eq('name', '月1回プラン（60分）')
                            .eq('active', true)
                            .maybeSingle()
                        planId = m1Plan?.id
                    }
                    console.log(`[Stripe Webhook] Processing Membership Enrollment. studentId: ${studentId}, authUserId: ${authUserId}, LINE User: ${lineUserId}, Plan: ${planId}`)

                    if ((studentId || lineUserId || authUserId || checkoutEmail) && planId) {
                        // DBからプランのis_package / ticket_count / feeを取得
                        const { data: planData } = await supabaseAdmin
                            .from('membership_types')
                            .select('is_package, ticket_count, name, fee')
                            .eq('id', planId)
                            .maybeSingle()

                        const isPackage = planData?.is_package ?? false
                        const ticketCount = planData?.ticket_count ?? 0
                        const planFee = typeof planData?.fee === 'number' ? planData.fee : null
                        const planDisplayName = planData?.name || (isPackage ? 'パッケージプラン（一括）入会' : 'Swim Partners 月謝プラン入会')

                        // 適用開始日（翌月1日）の文字列を計算（パッケージの場合は本日）
                        const now = new Date()
                        const jstNow = new Date(now.getTime() + (9 * 60 * 60 * 1000))
                        let nextYear = jstNow.getUTCFullYear()
                        let nextMonth = jstNow.getUTCMonth() + 2
                        if (nextMonth > 12) {
                            nextMonth = 1
                            nextYear += 1
                        }
                        const isSingle = planDisplayName.includes('単発')
                        const startDateStr = (isPackage || isSingle)
                            ? `${jstNow.getUTCFullYear()}年${jstNow.getUTCMonth() + 1}月${jstNow.getUTCDate()}日`
                            : `${nextYear}年${nextMonth}月1日`

                        let student = null
                        if (studentId) {
                            console.log(`[Stripe Webhook] Searching student by metadata studentId: ${studentId}`)
                            const { data: fetchedStudent } = await supabaseAdmin
                                .from('students')
                                .select('*')
                                .eq('id', studentId)
                                .maybeSingle()
                            student = fetchedStudent
                        }

                        if (!student && authUserId) {
                            console.log(`[Stripe Webhook] Student not found by studentId. Searching by authUserId: ${authUserId}`)
                            const { data: fetchedStudent } = await supabaseAdmin
                                .from('students')
                                .select('*')
                                .eq('auth_user_id', authUserId)
                                .maybeSingle()
                            student = fetchedStudent
                        }

                        if (!student && lineUserId) {
                            console.log(`[Stripe Webhook] Student not found by authUserId. Searching by lineUserId: ${lineUserId}`)
                            const { data: fetchedStudent } = await supabaseAdmin
                                .from('students')
                                .select('*')
                                .eq('line_user_id', lineUserId)
                                .maybeSingle()
                            student = fetchedStudent
                        }

                        if (!student && authUserId && checkoutEmail) {
                            // メールOTP等で所有確認済みのauthUserIdがある場合のみメール完全一致で既存生徒を統合
                            const { data: matchedStudents } = await supabaseAdmin
                                .from('students')
                                .select('*')
                                .ilike('contact_email', checkoutEmail)
                                .limit(2)
                            if (matchedStudents && matchedStudents.length === 1) {
                                student = matchedStudents[0]
                            }
                        }

                        const nowStr = new Date().toISOString()

                        const updateData: any = {
                            status: 'active',
                            membership_type_id: planId,  // 月次・パッケージ共通でDBのIDを設定
                            next_membership_type_id: null,
                            next_next_membership_type_id: null,
                            stripe_customer_id: session.customer as string || null,
                            stripe_subscription_id: session.subscription as string || null,
                            membership_started_at: nowStr,
                            is_bank_transfer: false
                        }

                        if (student) {
                            console.log(`[Stripe Webhook] Found existing student: ${student.id} (${student.full_name}). Updating to active...`)

                            if (authUserId && !student.auth_user_id) {
                                updateData.auth_user_id = authUserId
                            }
                            // 既存生徒の名前が '公式LINE友だち' や '新規LINEユーザー' や friend_only だった場合、またはチェックアウト名がある場合は正式氏名に更新
                            if (checkoutName && (student.status === 'friend_only' || student.full_name === '公式LINE友だち' || student.full_name === '新規LINEユーザー' || student.full_name === '新規Web会員' || !student.full_name)) {
                                updateData.full_name = checkoutName
                            }
                            if (checkoutEmail && !student.contact_email) {
                                updateData.contact_email = checkoutEmail
                            }
                            if (checkoutPhone && !student.contact_phone) {
                                updateData.contact_phone = checkoutPhone
                            }

                            // パッケージの場合はチケットも付与
                            if (isPackage && ticketCount > 0) {
                                const currentTickets = student.current_tickets || 0
                                const newTickets = currentTickets + ticketCount
                                updateData.current_tickets = newTickets
                                console.log(`[Stripe Webhook] Granting ${ticketCount} tickets to Student ${student.id}. ${currentTickets} → ${newTickets}`)
                            }

                            const { error: updateError } = await supabaseAdmin
                                .from('students')
                                .update(updateData)
                                .eq('id', student.id)

                            if (updateError) {
                                console.error('[Stripe Webhook] Failed to update student details:', updateError)
                                throw updateError
                            }

                            // パッケージの場合はチケットトランザクション記録
                            if (isPackage && ticketCount > 0) {
                                const currentTickets = student.current_tickets || 0
                                const newTickets = currentTickets + ticketCount
                                await supabaseAdmin
                                    .from('ticket_transactions')
                                    .insert({
                                        student_id: student.id,
                                        change_amount: ticketCount,
                                        balance_after: newTickets,
                                        reason: `パッケージ入会（${planDisplayName}）`,
                                        related_id: null
                                    })
                            }

                            if (student.contact_email) {
                                try {
                                    await emailService.sendTriggerEmail('enrollment_completed', student.contact_email, {
                                        name: student.full_name,
                                        plan_name: planDisplayName,
                                        start_date: startDateStr
                                    }, {
                                        studentId: student.id
                                    })
                                } catch (e) {
                                    console.error('[Stripe Webhook] Failed to send enrollment email:', e)
                                }
                            }

                            // LINE会員用リッチメニューの自動適用 & 表示名変更リスト同期
                            const resolvedLineId = student.line_user_id || lineUserId
                            if (resolvedLineId) {
                                try {
                                    const { linkMemberRichMenuToUser } = await import('@/lib/line-richmenu')
                                    await linkMemberRichMenuToUser(resolvedLineId)
                                } catch (rmErr) {
                                    console.error('[Stripe Webhook] Failed to link member rich menu:', rmErr)
                                }

                                await syncLineDisplayNameForStudent({
                                    studentId: student.id,
                                    prev: {
                                        name: student.full_name,
                                        lineUserId: student.line_user_id,
                                        status: student.status,
                                        coachId: student.coach_id || null,
                                    },
                                    next: {
                                        name: updateData.full_name || student.full_name,
                                        lineUserId: resolvedLineId,
                                        status: 'active',
                                        coachId: student.coach_id || null,
                                    },
                                    explicitNameConfirmed: Boolean(updateData.full_name),
                                })
                            }

                            // Google広告オフラインCV連携: 月謝/パッケージ契約完了をリードへ反映（非ブロッキング）
                            if (!isSingle) {
                                try {
                                    const { markLeadMonthlyContractConfirmed } = await import('@/lib/google-ads-offline-cv')
                                    await markLeadMonthlyContractConfirmed(supabaseAdmin, {
                                        lineUserId: lineUserId || student.line_user_id,
                                        email: student.contact_email || checkoutEmail,
                                        phone: student.contact_phone || checkoutPhone,
                                        planFee,
                                        isPackage,
                                    })
                                } catch (adsCvErr) {
                                    console.warn('[Stripe Webhook] Failed to update lead for Google Ads offline CV:', adsCvErr)
                                }
                            }
                        } else {
                            console.log(`[Stripe Webhook] Student not found (LINE: ${lineUserId || 'none'}, Auth: ${authUserId || 'none'}). Creating a new student record...`)
                            const customerName = checkoutName || (lineUserId ? '新規LINEユーザー' : '新規Web会員')
                            const customerEmail = checkoutEmail
                            const customerPhone = checkoutPhone
                            const tempStudentNumber = (lineUserId ? 'L' : 'W') + Math.floor(1000 + Math.random() * 9000).toString()

                            // パッケージの場合は初期チケット付与
                            if (isPackage && ticketCount > 0) {
                                updateData.current_tickets = ticketCount
                            }

                            const { data: newStudent, error: insertError } = await supabaseAdmin
                                .from('students')
                                .insert({
                                    full_name: customerName,
                                    contact_email: customerEmail,
                                    contact_phone: customerPhone,
                                    line_user_id: lineUserId || null,
                                    auth_user_id: authUserId || null,
                                    student_number: tempStudentNumber,
                                    ...updateData
                                })
                                .select('id')
                                .single()

                            if (insertError) {
                                console.error('[Stripe Webhook] Failed to insert new student details:', insertError)
                                throw insertError
                            }

                            if (newStudent && lineUserId) {
                                await syncLineDisplayNameForStudent({
                                    studentId: newStudent.id,
                                    prev: null,
                                    next: {
                                        name: customerName,
                                        lineUserId,
                                        status: 'active',
                                        coachId: null,
                                    },
                                })
                            }

                            // 新規作成時もチケットトランザクション記録
                            if (isPackage && ticketCount > 0 && newStudent) {
                                await supabaseAdmin
                                    .from('ticket_transactions')
                                    .insert({
                                        student_id: newStudent.id,
                                        change_amount: ticketCount,
                                        balance_after: ticketCount,
                                        reason: `パッケージ入会（${planDisplayName}）`,
                                        related_id: null
                                    })
                            }

                            if (customerEmail) {
                                try {
                                    await emailService.sendTriggerEmail('enrollment_completed', customerEmail, {
                                        name: customerName,
                                        plan_name: planDisplayName,
                                        start_date: startDateStr
                                    }, {
                                        studentId: newStudent?.id
                                    })
                                } catch (e) {
                                    console.error('[Stripe Webhook] Failed to send enrollment email to new student:', e)
                                }
                            }

                            // LINE会員用リッチメニューの自動適用
                            if (lineUserId) {
                                try {
                                    const { linkMemberRichMenuToUser } = await import('@/lib/line-richmenu')
                                    await linkMemberRichMenuToUser(lineUserId)
                                } catch (rmErr) {
                                    console.error('[Stripe Webhook] Failed to link member rich menu for new student:', rmErr)
                                }
                            }

                            // Google広告オフラインCV連携: 月謝/パッケージ契約完了をリードへ反映（非ブロッキング）
                            if (!isSingle) {
                                try {
                                    const { markLeadMonthlyContractConfirmed } = await import('@/lib/google-ads-offline-cv')
                                    await markLeadMonthlyContractConfirmed(supabaseAdmin, {
                                        lineUserId,
                                        email: customerEmail || checkoutEmail,
                                        phone: customerPhone || checkoutPhone,
                                        planFee,
                                        isPackage,
                                    })
                                } catch (adsCvErr) {
                                    console.warn('[Stripe Webhook] Failed to update lead for Google Ads offline CV (new student):', adsCvErr)
                                }
                            }
                        }
                    }
                }
                break
            }
            case 'invoice.created': {
                // サブスクリプション等の自動生成請求書（draft状態）のメモ欄に「◯月分水泳レッスン費として」等を設定
                const invoice = event.data.object as Stripe.Invoice
                if (invoice.status === 'draft' && !invoice.description && invoice.customer) {
                    try {
                        const customerId = typeof invoice.customer === 'string' ? invoice.customer : invoice.customer.id
                        const cus = await stripe.customers.retrieve(customerId)
                        if (cus && !('deleted' in cus && cus.deleted)) {
                            const { resolveInvoiceMemo } = await import('@/lib/billing-memo')
                            const memo = resolveInvoiceMemo(cus.metadata, { isTrial: false })
                            if (memo) {
                                await stripe.invoices.update(invoice.id, { description: memo })
                                console.log(`[Stripe Webhook] Auto-applied receipt memo to draft invoice ${invoice.id}: ${memo}`)
                            }
                        }
                    } catch (invMemoErr) {
                        console.warn('[Stripe Webhook] Failed to auto-apply memo on invoice.created:', invMemoErr)
                    }
                }
                break
            }
            case 'invoice.paid': {
                const invoice = event.data.object as Stripe.Invoice
                const mainScheduleId = invoice.metadata?.schedule_id
                const paymentIntentId = typeof (invoice as any).payment_intent === 'string'
                    ? (invoice as any).payment_intent
                    : (invoice as any).payment_intent?.id

                // 1. Process Main Schedule (Legacy/Direct Invoice)
                if (mainScheduleId) {
                    console.log(`[Stripe Webhook] Invoice paid for main schedule: ${mainScheduleId}`)
                    await supabaseAdmin
                        .from('lesson_schedules')
                        .update({
                            billing_status: 'paid',
                            payment_intent_id: paymentIntentId ?? null
                        })
                        .eq('id', mainScheduleId)
                }

                // 2. Process Deferred Schedules (Consolidated Overage Billing)
                // Consolidated items (InvoiceItems) will have schedule_id in their metadata
                const lineItems = invoice.lines.data
                for (const line of lineItems) {
                    const sid = line.metadata?.schedule_id
                    if (sid && sid !== mainScheduleId) {
                        console.log(`[Stripe Webhook] Invoice paid for consolidated schedule: ${sid}`)
                        await supabaseAdmin
                            .from('lesson_schedules')
                            .update({
                                billing_status: 'paid',
                                payment_intent_id: paymentIntentId ?? null
                            })
                            .eq('id', sid)
                    }
                }

                // 3. Send Payment Success Email and LINE (Invoice Paid)
                const stripeCustomerId = invoice.customer as string
                if (stripeCustomerId) {
                    const { data: student } = await supabaseAdmin
                        .from('students')
                        .select('id, full_name, contact_email')
                        .eq('stripe_customer_id', stripeCustomerId)
                        .single()

                    if (student?.contact_email) {
                        const itemNames = invoice.lines.data
                            .map(line => line.description)
                            .filter(Boolean)
                            .join('、')
                        const lessonNames = itemNames || 'レッスン料金'

                        console.log(`[Stripe Webhook] Sending Payment Success (Invoice Paid) email/LINE to: ${student.contact_email}`)
                        await emailService.sendTriggerEmail('payment_success', student.contact_email, {
                            name: student.full_name,
                            student_name: student.full_name,
                            title: lessonNames,
                            amount: (invoice.amount_paid || 0).toLocaleString() + '円'
                        })
                    }
                }
                break
            }
            case 'charge.refunded': {
                const charge = event.data.object as Stripe.Charge
                const paymentIntentId = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id

                if (paymentIntentId) {
                    const { data: schedule } = await supabaseAdmin
                        .from('lesson_schedules')
                        .select('id')
                        .eq('payment_intent_id', paymentIntentId)
                        .single()

                    if (schedule) {
                        const isFull = charge.refunded // Boolean on charge object
                        // or check amount_refunded

                        await supabaseAdmin
                            .from('lesson_schedules')
                            .update({
                                billing_status: charge.refunded ? 'refunded' : 'partially_refunded',
                                refund_status: charge.refunded ? 'full' : 'partial'
                                // if partially refunded, status might just be partially_refunded?
                                // charge.refunded is true if fully refunded? No, it means "has been refunded".
                                // We should check amount_refunded vs amount.
                            })
                            .eq('id', schedule.id)

                        // Refined Logic:
                        const isFullyRefunded = charge.amount_refunded >= charge.amount
                        await supabaseAdmin
                            .from('lesson_schedules')
                            .update({
                                billing_status: isFullyRefunded ? 'refunded' : 'partially_refunded',
                                refund_status: isFullyRefunded ? 'full' : 'partial'
                            })
                            .eq('id', schedule.id)

                        console.log(`[Stripe Webhook] Refund processed for schedule ${schedule.id}. Status: ${isFullyRefunded ? 'refunded' : 'partially_refunded'}`)
                    }
                }
                break
            }
            default:
            // Unhandled event type
        }
    } catch (error) {
        console.error('[Stripe Webhook] Processing Error:', error)
        return NextResponse.json({ error: 'Webhook Processing Error' }, { status: 500 })
    }

    return NextResponse.json({ received: true })
}
