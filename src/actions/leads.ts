'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import { emailService } from '@/lib/email'
import { autoDetectLocationForLead } from '@/lib/location-matcher'
import { buildStudentNotesFromApplication } from '@/lib/student-notes'
import { formatFlexibleLocationChatNotice } from '@/lib/lead-location-proposal'
import { syncLineDisplayNameForLead, syncLineDisplayNameForStudent } from '@/lib/line-display-name-service'
import { getOfficialLineAccessTokenSync, hasOfficialLineAccessToken } from '@/lib/line-official-token'

// 年齢を計算するヘルパー関数
function calculateAge(birthDateString: string | null | undefined): number | null {
    if (!birthDateString) return null
    const birthDate = new Date(birthDateString)
    if (isNaN(birthDate.getTime())) return null
    const today = new Date()
    let age = today.getFullYear() - birthDate.getFullYear()
    const m = today.getMonth() - birthDate.getMonth()
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
        age--
    }
    return age
}

// 確定日時の文字列から開始時刻と終了時刻（ISO 8601）を抽出するヘルパー関数
function parseConfirmedDateTime(dateTimeStr: string): { start: string; end: string } {
    const pad = (n: number) => String(n).padStart(2, '0')
    const now = new Date()
    let parsedStartISO: string | null = null
    let parsedEndISO: string | null = null

    if (dateTimeStr) {
        // 年月日時分 例: 2026/08/30 10:00, 2026-08-30 10:00, 2026年8月30日 10:00
        const fullMatch = dateTimeStr.match(/(\d{4})[年\/\-](\d{1,2})[月\/\-](\d{1,2})[日\s]*\s*(\d{1,2}):(\d{2})/)
        let startYear = now.getFullYear()
        let startMonth = now.getMonth() + 1
        let startDay = now.getDate()
        let startHour = 10
        let startMin = 0
        let foundStart = false

        if (fullMatch) {
            startYear = parseInt(fullMatch[1], 10)
            startMonth = parseInt(fullMatch[2], 10)
            startDay = parseInt(fullMatch[3], 10)
            startHour = parseInt(fullMatch[4], 10)
            startMin = parseInt(fullMatch[5], 10)
            foundStart = true
        } else {
            // 年省略 例: 8/30 10:00, 8月30日 10:00
            const noYearMatch = dateTimeStr.match(/(\d{1,2})[月\/\-](\d{1,2})[日\s]*\s*(\d{1,2}):(\d{2})/)
            if (noYearMatch) {
                startMonth = parseInt(noYearMatch[1], 10)
                startDay = parseInt(noYearMatch[2], 10)
                startHour = parseInt(noYearMatch[3], 10)
                startMin = parseInt(noYearMatch[4], 10)
                foundStart = true
            } else {
                // 日付のみ 例: 2026/08/30, 2026-08-30
                const dateOnlyMatch = dateTimeStr.match(/(\d{4})[年\/\-](\d{1,2})[月\/\-](\d{1,2})/)
                if (dateOnlyMatch) {
                    startYear = parseInt(dateOnlyMatch[1], 10)
                    startMonth = parseInt(dateOnlyMatch[2], 10)
                    startDay = parseInt(dateOnlyMatch[3], 10)
                    startHour = 10
                    startMin = 0
                    foundStart = true
                }
            }
        }

        if (foundStart) {
            // 日本時間（+09:00）としてDateを生成
            const startDate = new Date(`${startYear}-${pad(startMonth)}-${pad(startDay)}T${pad(startHour)}:${pad(startMin)}:00+09:00`)
            if (!isNaN(startDate.getTime())) {
                parsedStartISO = startDate.toISOString()

                // 終了時刻の抽出（例: 〜11:00, -11:00）
                const endMatch = dateTimeStr.match(/[〜\-\~]\s*(\d{1,2}):(\d{2})/)
                if (endMatch) {
                    const endHour = parseInt(endMatch[1], 10)
                    const endMin = parseInt(endMatch[2], 10)
                    const endDate = new Date(`${startYear}-${pad(startMonth)}-${pad(startDay)}T${pad(endHour)}:${pad(endMin)}:00+09:00`)
                    if (!isNaN(endDate.getTime()) && endDate > startDate) {
                        parsedEndISO = endDate.toISOString()
                    }
                }
                if (!parsedEndISO) {
                    // デフォルトは開始時刻の60分後
                    parsedEndISO = new Date(startDate.getTime() + 60 * 60 * 1000).toISOString()
                }
            }
        }
    }

    if (!parsedStartISO) {
        // パースできなかった場合のフォールバック（翌日10:00〜11:00 JST）
        const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000)
        const dStr = tomorrow.toISOString().split('T')[0]
        const fallbackStart = new Date(`${dStr}T10:00:00+09:00`)
        parsedStartISO = fallbackStart.toISOString()
        parsedEndISO = new Date(fallbackStart.getTime() + 60 * 60 * 1000).toISOString()
    }

    return {
        start: parsedStartISO,
        end: parsedEndISO || new Date(new Date(parsedStartISO).getTime() + 60 * 60 * 1000).toISOString()
    }
}

// リード情報から既存生徒を安全に照合するヘルパー関数
async function findStudentForLead(supabaseAdmin: any, lead: { line_user_id?: string | null; email?: string | null; phone?: string | null; name?: string | null }): Promise<{ id: string; contact_email: string | null; full_name?: string | null; stripe_customer_id?: string | null } | null> {
    // 1. LINE User ID で照合
    if (lead.line_user_id) {
        const { data: studentsByLine } = await supabaseAdmin
            .from('students')
            .select('id, contact_email, stripe_customer_id, full_name, status')
            .eq('line_user_id', lead.line_user_id)
            .order('created_at', { ascending: false })
        if (studentsByLine && studentsByLine.length > 0) {
            const matchStd = studentsByLine.find((s: any) => s.status === 'friend_only') || studentsByLine[0]
            return {
                id: matchStd.id,
                contact_email: matchStd.contact_email,
                full_name: matchStd.full_name,
                stripe_customer_id: matchStd.stripe_customer_id
            }
        }
    }

    // 2. メールアドレスで照合
    if (lead.email && lead.email.trim()) {
        const { data: stdByEmail } = await supabaseAdmin
            .from('students')
            .select('id, contact_email, stripe_customer_id, full_name')
            .ilike('contact_email', lead.email.trim())
            .maybeSingle()
        if (stdByEmail) {
            return {
                id: stdByEmail.id,
                contact_email: stdByEmail.contact_email,
                full_name: stdByEmail.full_name,
                stripe_customer_id: stdByEmail.stripe_customer_id
            }
        }
    }

    // 3. 電話番号で照合（ハイフン除去・空白除去して5000件検索）
    if (lead.phone) {
        const cleanPhone = lead.phone.replace(/[\s\-]/g, '').trim()
        if (cleanPhone) {
            const { data: allPhoneStudents } = await supabaseAdmin
                .from('students')
                .select('id, contact_email, stripe_customer_id, full_name, contact_phone')
                .not('contact_phone', 'is', null)
                .limit(5000)
            const matchPhone = allPhoneStudents?.find((s: any) => (s.contact_phone || '').replace(/[\s\-]/g, '').trim() === cleanPhone)
            if (matchPhone) {
                return {
                    id: matchPhone.id,
                    contact_email: matchPhone.contact_email,
                    full_name: matchPhone.full_name,
                    stripe_customer_id: matchPhone.stripe_customer_id
                }
            }
        }
    }

    // 4. お名前で照合（全角半角スペース除去・100件上限を撤廃）
    if (lead.name) {
        const cleanLeadName = lead.name.replace(/[\s　]+/g, '').trim()
        if (cleanLeadName) {
            const { data: stdByName } = await supabaseAdmin
                .from('students')
                .select('id, contact_email, stripe_customer_id, full_name')
                .ilike('full_name', `%${cleanLeadName}%`)
                .limit(50)
            let matchStd = stdByName?.find((s: any) => (s.full_name || '').replace(/[\s　]+/g, '').trim() === cleanLeadName)
            if (!matchStd) {
                const { data: allStudents } = await supabaseAdmin
                    .from('students')
                    .select('id, contact_email, stripe_customer_id, full_name')
                    .limit(5000)
                matchStd = allStudents?.find((s: any) => (s.full_name || '').replace(/[\s　]+/g, '').trim() === cleanLeadName)
            }
            if (matchStd) {
                return {
                    id: matchStd.id,
                    contact_email: matchStd.contact_email,
                    full_name: matchStd.full_name,
                    stripe_customer_id: matchStd.stripe_customer_id
                }
            }
        }
    }

    return null
}

// 体験アサイン時に体験スケジュールを登録し決済リンクを生成するヘルパー関数
async function createTrialScheduleForLead(params: {
    leadId: string
    coachId: string
    studentId: string | null
    studentName: string
    secondStudentName?: string | null
    confirmedDate: string
    confirmedLocation: string
    leadNotes?: string | null
    hasSecondStudent?: boolean
    splitIndividual?: boolean
}) {
    try {
        const supabaseAdmin = createAdminClient()

        // 1. 体験レッスンマスタの取得
        const { data: trialMasters } = await supabaseAdmin
            .from('lesson_masters')
            .select('id, name, unit_price, pair_unit_price')
            .eq('is_trial', true)
            .eq('active', true)
            .order('display_order', { ascending: true })

        // 2. 日時のパース
        const { start, end } = parseConfirmedDateTime(params.confirmedDate)

        // 90分対応のマスタ選定
        const trialMaster90 = trialMasters?.find(m => m.name.includes('90'))
        const trialMaster60 = trialMasters?.find(m => !m.name.includes('90') && m.unit_price === 6000) || trialMasters?.[0]

        // お友達紹介キャンペーンの判定（notesに「【ご紹介者様】」が含まれるか判定）
        const isReferral = !!(params.leadNotes && params.leadNotes.includes('【ご紹介者様】'))

        // コーチ名の取得
        let coachName = '担当コーチ'
        if (params.coachId) {
            const { data: coachProfile } = await supabaseAdmin
                .from('profiles')
                .select('full_name')
                .eq('id', params.coachId)
                .single()
            if (coachProfile?.full_name) {
                coachName = coachProfile.full_name
            }
        }

        // 既存スケジュールの確認
        const { data: existingSchedules } = await supabaseAdmin
            .from('lesson_schedules')
            .select('*')
            .ilike('notes', `%案件ID: ${params.leadId}%`)
            .order('start_time', { ascending: true })

        const shouldSplit = !!params.hasSecondStudent && (params.splitIndividual ?? true)
        let targetScheduleId: string | null = null
        let totalBillingPrice = 0

        if (shouldSplit) {
            // ==========================================
            // 【一人ずつ1時間（計2時間）登録モード】
            // ==========================================
            const startDate = new Date(start)
            const slot1Start = startDate.toISOString()
            const slot1End = new Date(startDate.getTime() + 60 * 60 * 1000).toISOString()
            const slot2Start = slot1End
            const slot2End = new Date(startDate.getTime() + 120 * 60 * 1000).toISOString()

            const perPersonPrice = isReferral ? 3500 : (trialMaster60?.unit_price || 6000)
            totalBillingPrice = perPersonPrice * 2

            const secondName = params.secondStudentName || '2人目'

            const title1 = `${params.studentName}様　担当：${coachName}`
            const notes1 = `[体験レッスンスケジュール (1人目: 60分)]\n案件ID: ${params.leadId}\n生徒: ${params.studentName} 様\n確定日時: ${params.confirmedDate}\n確定場所: ${params.confirmedLocation}\nご要望・備考: ${params.leadNotes || 'なし'}`

            const title2 = `${secondName}様　担当：${coachName}`
            const notes2 = `[体験レッスンスケジュール (2人目: 60分)]\n案件ID: ${params.leadId}\n生徒: ${secondName} 様\n確定日時: ${params.confirmedDate}\n確定場所: ${params.confirmedLocation}\nご要望・備考: ${params.leadNotes || 'なし'}`

            // 枠1の更新/登録
            const exist1 = existingSchedules?.[0]
            if (exist1) {
                targetScheduleId = exist1.id
                await supabaseAdmin
                    .from('lesson_schedules')
                    .update({
                        coach_id: params.coachId,
                        student_id: params.studentId || exist1.student_id || null,
                        lesson_master_id: trialMaster60?.id || exist1.lesson_master_id || null,
                        title: title1,
                        start_time: slot1Start,
                        end_time: slot1End,
                        location: params.confirmedLocation || null,
                        notes: notes1,
                        price: perPersonPrice,
                        billing_status: exist1.billing_status === 'paid' ? 'paid' : 'awaiting_payment',
                        attendance_type: 'single',
                        is_overage: true
                    })
                    .eq('id', exist1.id)
            } else {
                const { data: ins1 } = await supabaseAdmin
                    .from('lesson_schedules')
                    .insert({
                        coach_id: params.coachId,
                        student_id: params.studentId || null,
                        lesson_master_id: trialMaster60?.id || null,
                        title: title1,
                        start_time: slot1Start,
                        end_time: slot1End,
                        location: params.confirmedLocation || null,
                        notes: notes1,
                        price: perPersonPrice,
                        billing_status: 'awaiting_payment',
                        attendance_type: 'single',
                        is_overage: true
                    })
                    .select('id')
                    .single()
                if (ins1) targetScheduleId = ins1.id
            }

            // 枠2の更新/登録
            const exist2 = existingSchedules?.[1]
            if (exist2) {
                await supabaseAdmin
                    .from('lesson_schedules')
                    .update({
                        coach_id: params.coachId,
                        student_id: params.studentId || exist2.student_id || null,
                        lesson_master_id: trialMaster60?.id || exist2.lesson_master_id || null,
                        title: title2,
                        start_time: slot2Start,
                        end_time: slot2End,
                        location: params.confirmedLocation || null,
                        notes: notes2,
                        price: perPersonPrice,
                        billing_status: exist2.billing_status === 'paid' ? 'paid' : 'awaiting_payment',
                        attendance_type: 'student2',
                        is_overage: true
                    })
                    .eq('id', exist2.id)
            } else {
                await supabaseAdmin
                    .from('lesson_schedules')
                    .insert({
                        coach_id: params.coachId,
                        student_id: params.studentId || null,
                        lesson_master_id: trialMaster60?.id || null,
                        title: title2,
                        start_time: slot2Start,
                        end_time: slot2End,
                        location: params.confirmedLocation || null,
                        notes: notes2,
                        price: perPersonPrice,
                        billing_status: 'awaiting_payment',
                        attendance_type: 'student2',
                        is_overage: true
                    })
            }
        } else {
            // ==========================================
            // 【通常 / 2名同時ペアレッスンモード】
            // ==========================================
            const durationMinutes = Math.round((new Date(end).getTime() - new Date(start).getTime()) / (60 * 1000))
            // 体験レッスンは原則60分（6,000円）。「9:00〜12:00」等の候補時間幅の入力で誤って90分判定されるのを防ぐため、
            // 確定日時や備考に明示的に「90分」の記載がある場合のみ90分体験レッスンとして判定する
            const is90Min = params.confirmedDate.includes('90分') || (params.leadNotes || '').includes('90分')
            const trialMaster = is90Min ? (trialMaster90 || trialMaster60) : trialMaster60

            let lessonPrice = trialMaster?.unit_price || (is90Min ? 9000 : 6000)
            if (isReferral) {
                lessonPrice = params.hasSecondStudent ? (is90Min ? 10500 : 7000) : (is90Min ? 5250 : 3500)
            } else if (params.hasSecondStudent) {
                lessonPrice = trialMaster?.pair_unit_price || (is90Min ? 13500 : 9000)
            }
            totalBillingPrice = lessonPrice

            const title = `${params.studentName}様　担当：${coachName}`
            const notes = `[体験レッスンスケジュール]\n案件ID: ${params.leadId}\n確定日時: ${params.confirmedDate}\n確定場所: ${params.confirmedLocation}\nご要望・備考: ${params.leadNotes || 'なし'}`

            const existing = existingSchedules?.[0]
            if (existing) {
                targetScheduleId = existing.id
                await supabaseAdmin
                    .from('lesson_schedules')
                    .update({
                        coach_id: params.coachId,
                        student_id: params.studentId || existing.student_id || null,
                        lesson_master_id: trialMaster?.id || existing.lesson_master_id || null,
                        title: title,
                        start_time: start,
                        end_time: end,
                        location: params.confirmedLocation || null,
                        notes: notes,
                        price: lessonPrice,
                        billing_status: existing.billing_status === 'paid' ? 'paid' : 'awaiting_payment',
                        attendance_type: params.hasSecondStudent ? 'both' : 'single',
                        is_overage: true
                    })
                    .eq('id', existing.id)

                // 余剰スケジュールがあれば削除
                if (existingSchedules && existingSchedules.length > 1) {
                    for (let i = 1; i < existingSchedules.length; i++) {
                        await supabaseAdmin.from('lesson_schedules').delete().eq('id', existingSchedules[i].id)
                    }
                }
            } else {
                const { data: ins } = await supabaseAdmin
                    .from('lesson_schedules')
                    .insert({
                        coach_id: params.coachId,
                        student_id: params.studentId || null,
                        lesson_master_id: trialMaster?.id || null,
                        title: title,
                        start_time: start,
                        end_time: end,
                        location: params.confirmedLocation || null,
                        notes: notes,
                        price: lessonPrice,
                        billing_status: 'awaiting_payment',
                        attendance_type: params.hasSecondStudent ? 'both' : 'single',
                        is_overage: true
                    })
                    .select('id')
                    .single()
                if (ins) targetScheduleId = ins.id
            }
        }

        const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://manager.swim-partners.com'
        const paymentLink = `${appUrl}/pay/trial/${targetScheduleId}`

        // 4. Googleカレンダーへの同期（info.swimpartners本部カレンダーへ登録、新吉アサイン時は二重登録を抑止）
        try {
            const { 
                createCalendarEvent, 
                getAdminRefreshToken, 
                getCoachRefreshToken,
                isShinkichiOrAdminCoach
            } = await import('@/lib/google-calendar')
            const calSummary = `${params.studentName}様${params.hasSecondStudent ? ` & ${params.secondStudentName || '2人目'}様` : ''}　担当：${coachName}`
            const calDescription = `[体験レッスンスケジュール]\n案件ID: ${params.leadId}\n確定日時: ${params.confirmedDate}\n確定場所: ${params.confirmedLocation}\nご要望・備考: ${params.leadNotes || 'なし'}`

            const isShinkichi = params.coachId ? await isShinkichiOrAdminCoach(supabaseAdmin, params.coachId) : false

            const calendarSyncTasks: Promise<string | null>[] = []

            if (isShinkichi) {
                // 【新吉コーチ（代表・管理者）アサイン時】
                // 本部マスターカレンダー（info.swimpartners）への二重登録を抑止し、primaryへ1件のみ登録
                calendarSyncTasks.push(
                    (async () => {
                        try {
                            const adminRefreshToken = await getAdminRefreshToken(supabaseAdmin)
                            if (adminRefreshToken) {
                                return await createCalendarEvent(adminRefreshToken, {
                                    summary: calSummary,
                                    description: calDescription,
                                    location: params.confirmedLocation || '',
                                    start: start,
                                    end: end
                                })
                            }
                        } catch (sErr) {
                            console.error('[Google Calendar] Shinkichi calendar sync error:', sErr)
                        }
                        return null
                    })()
                )
            } else {
                // 【通常コーチアサイン時】コーチ個人カレンダーと管理者マスターカレンダーの双方へ登録
                let coachRefreshToken: string | null = null
                let adminRefreshToken: string | null = null

                if (params.coachId) {
                    try {
                        coachRefreshToken = await getCoachRefreshToken(supabaseAdmin, params.coachId)
                    } catch (cErr) {
                        console.error('Coach calendar token error:', cErr)
                    }
                }

                try {
                    adminRefreshToken = await getAdminRefreshToken(supabaseAdmin)
                } catch (aErr) {
                    console.error('Admin calendar token error:', aErr)
                }

                // a) 本部マスターカレンダー同期
                if (adminRefreshToken) {
                    calendarSyncTasks.push(
                        (async () => {
                            try {
                                return await createCalendarEvent(adminRefreshToken, {
                                    summary: calSummary,
                                    description: calDescription,
                                    location: params.confirmedLocation || '',
                                    start: start,
                                    end: end
                                })
                            } catch (aErr) {
                                console.error('Admin calendar sync error:', aErr)
                            }
                            return null
                        })()
                    )
                }

                // b) コーチ個人カレンダー同期タスク
                if (coachRefreshToken && coachRefreshToken !== adminRefreshToken) {
                    calendarSyncTasks.push(
                        (async () => {
                            try {
                                return await createCalendarEvent(coachRefreshToken, {
                                    summary: calSummary,
                                    description: calDescription,
                                    location: params.confirmedLocation || '',
                                    start: start,
                                    end: end
                                })
                            } catch (cErr) {
                                console.error('Coach calendar sync error:', cErr)
                            }
                            return null
                        })()
                    )
                }
            }

            // 並列実行で待ち時間を半減
            const calResults = await Promise.allSettled(calendarSyncTasks)
            let finalEventId: string | null = null
            for (const r of calResults) {
                if (r.status === 'fulfilled' && r.value) {
                    finalEventId = r.value
                    break
                }
            }

            if (finalEventId && targetScheduleId) {
                await supabaseAdmin
                    .from('lesson_schedules')
                    .update({ google_event_id: finalEventId })
                    .eq('id', targetScheduleId)
            }
        } catch (calErr) {
            console.error('Google Calendar sync failed for trial schedule:', calErr)
        }

        // キャッシュ再検証
        revalidatePath('/coach/schedule')
        revalidatePath('/admin/schedule')
        if (params.studentId) {
            revalidatePath(`/customers/${params.studentId}`)
        }

        return {
            scheduleId: targetScheduleId,
            paymentLink: paymentLink,
            price: totalBillingPrice
        }
    } catch (error) {
        console.error('Error in createTrialScheduleForLead:', error)
        return null
    }
}

/**
 * コーチ連絡用Google Chatスペース（Card v2対応）および担当コーチのメールへアサイン詳細通知を送信する
 */
async function sendCoachDetailNotification(params: {
    supabaseAdmin: any
    coachId: string
    coachName: string
    lead: any
    studentId?: string | null
    confirmedDate: string
    confirmedLocation: string
    amountStr: string
    paymentLink: string
}) {
    const { supabaseAdmin, coachId, coachName, lead, studentId, confirmedDate, confirmedLocation, amountStr, paymentLink } = params
    try {
        let webhookUrl: string | null = null
        let targetSpaceName: string | null = null

        // 1. line_bot_configs から該当コーチの gchat_webhook_id を取得
        const { data: botConfig } = await supabaseAdmin
            .from('line_bot_configs')
            .select('gchat_webhook_id, google_chat_webhooks(id, space_name, webhook_url)')
            .eq('coach_id', coachId)
            .maybeSingle()

        if (botConfig?.google_chat_webhooks?.webhook_url) {
            webhookUrl = botConfig.google_chat_webhooks.webhook_url
            targetSpaceName = botConfig.google_chat_webhooks.space_name
        }

        // 2. もし line_bot_configs に未設定の場合は、google_chat_webhooks の space_name からコーチ名で検索
        if (!webhookUrl && coachName) {
            const cleanCoachName = coachName.replace(/[\s　]+/g, '')
            const { data: allWebhooks } = await supabaseAdmin
                .from('google_chat_webhooks')
                .select('id, space_name, webhook_url')
                .eq('active', true)

            if (allWebhooks && allWebhooks.length > 0) {
                const lastName = cleanCoachName.substring(0, 2)
                const matched = allWebhooks.find((w: any) => 
                    w.space_name && (
                        w.space_name.includes(cleanCoachName) || 
                        (lastName.length >= 2 && w.space_name.includes(lastName))
                    )
                )
                if (matched?.webhook_url) {
                    webhookUrl = matched.webhook_url
                    targetSpaceName = matched.space_name
                }
            }
        }

        // 年齢計算
        const studentAge = calculateAge(lead.birth_date)
        const ageStr = studentAge !== null ? `${studentAge}歳` : '未設定'
        const genderStr = lead.gender || '未設定'
        const ageGender = `${genderStr} / ${ageStr}`

        // 2人目情報
        let secondStudentInfo = ''
        if (lead.second_student_name) {
            const secondAge = calculateAge(lead.second_student_birth_date)
            const secondAgeStr = secondAge !== null ? `${secondAge}歳` : '未設定'
            secondStudentInfo = `\n・2人目のお名前： ${lead.second_student_name} 様（${lead.second_student_gender || '未設定'} / ${secondAgeStr}）`
        }

        const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://manager.swim-partners.com'
        const studentUrl = studentId ? `${siteUrl}/customers/${studentId}` : `${siteUrl}/coach/schedule`
        const scheduleUrl = `${siteUrl}/coach/schedule`

        const defaultCoachTemplate = `🏊‍♂️ *【体験レッスンアサイン確定・案件詳細】*
担当コーチとして体験レッスンのアサインが確定いたしました。

*■ レッスン基本情報*
・担当コーチ： {{coach_name}}
・確定体験日時： {{confirmed_datetime}}
・確定レッスン場所： {{confirmed_location}}
・体験レッスン料金： {{amount}}円

*■ お客様（生徒）情報*
・お名前： {{name}} 様{{second_student_info}}
・性別 / 年齢： {{age_gender}}
・希望エリア： {{area}}
・現在の泳力レベル： {{skill_level}}
・お悩み・課題： {{concern}}
・希望頻度： {{frequency}}
・可能な曜日・時間帯： {{available_times}}
・ご要望・備考メモ： {{notes}}

※お客様へは公式LINEより担当コーチへのご連絡案内を自動送信しております。
集合場所等の事前確認のため、お客様からのLINE追加・ご連絡をお待ちください。`

        // テンプレート設定を取得
        const { data: templateConfig } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_assigned_coach_notification_template')
            .maybeSingle()

        const bodyTemplate = templateConfig?.value || defaultCoachTemplate

        let coachMessage = bodyTemplate
            .replace(/\{\{coach_name\}\}/g, coachName || '未設定')
            .replace(/\{\{confirmed_datetime\}\}/g, confirmedDate || '未設定')
            .replace(/\{\{confirmed_location\}\}/g, confirmedLocation || '未設定')
            .replace(/\{\{amount\}\}/g, amountStr || '6,000')
            .replace(/\{\{name\}\}/g, lead.name || '未設定')
            .replace(/\{\{second_student_info\}\}/g, secondStudentInfo)
            .replace(/\{\{age_gender\}\}/g, ageGender)
            .replace(/\{\{gender\}\}/g, genderStr)
            .replace(/\{\{age\}\}/g, ageStr)
            .replace(/\{\{area\}\}/g, lead.area || '未設定')
            .replace(/\{\{skill_level\}\}/g, lead.skill_level || '未設定')
            .replace(/\{\{concern\}\}/g, lead.concern || 'なし')
            .replace(/\{\{frequency\}\}/g, lead.frequency || '未設定')
            .replace(/\{\{available_times\}\}/g, lead.available_times || '未設定')
            .replace(/\{\{notes\}\}/g, lead.notes || 'なし')
            .replace(/\{\{phone\}\}/g, lead.phone || '未設定')
            .replace(/\{\{email\}\}/g, lead.email || '未設定')
            .replace(/\{\{payment_link\}\}/g, paymentLink || '')
            .replace(/\{\{payment_url\}\}/g, paymentLink || '')

        // 3. Google Chat 個別スペースへカード形式で送信
        if (webhookUrl) {
            const cardsV2 = [
                {
                    cardId: `assigned_detail_${lead.id || Date.now()}`,
                    card: {
                        header: {
                            title: '🏊‍♂️ 体験レッスン アサイン確定',
                            subtitle: `${lead.name || 'お客様'} 様 ｜ ${confirmedDate || '日時未設定'}`,
                        },
                        sections: [
                            {
                                header: 'レッスン基本情報',
                                widgets: [
                                    { decoratedText: { topLabel: '確定体験日時', text: confirmedDate || '未設定' } },
                                    { decoratedText: { topLabel: '確定レッスン場所', text: confirmedLocation || '未設定' } },
                                    { decoratedText: { topLabel: '体験料金', text: `${amountStr || '6,000'}円` } },
                                ],
                            },
                            {
                                header: 'お客様・カルテ情報',
                                widgets: [
                                    { decoratedText: { topLabel: 'お名前 / 属性', text: `${lead.name || '未設定'} 様（${ageGender}）${secondStudentInfo ? `\n${secondStudentInfo.trim()}` : ''}`, wrapText: true } },
                                    { decoratedText: { topLabel: '現在の泳力・目標', text: lead.skill_level || '未設定', wrapText: true } },
                                    ...(lead.concern ? [{ decoratedText: { topLabel: 'お悩み・課題', text: lead.concern, wrapText: true } }] : []),
                                    ...(lead.notes ? [{ decoratedText: { topLabel: 'ご要望・備考メモ', text: lead.notes, wrapText: true } }] : []),
                                ],
                            },
                            {
                                widgets: [
                                    {
                                        buttonList: {
                                            buttons: [
                                                {
                                                    text: '生徒カルテを開く',
                                                    onClick: { openLink: { url: studentUrl } },
                                                },
                                                {
                                                    text: 'スケジュール確認',
                                                    onClick: { openLink: { url: scheduleUrl } },
                                                },
                                            ],
                                        },
                                    },
                                ],
                            },
                        ],
                    },
                },
            ]

            console.log(`[Coach Detail Notification] Sending card notification to coach space: ${targetSpaceName}`)
            await sendGoogleChatMessage(webhookUrl, undefined, undefined, cardsV2)
        } else {
            console.log(`[Coach Detail Notification] No Google Chat webhook found for coach: ${coachName} (${coachId})`)
        }

        // 4. Google Chat未設定コーチ・移動中確認用として、担当コーチのメールアドレスにも同じ詳細を自動送信
        try {
            const { data: coachProfile } = await supabaseAdmin
                .from('profiles')
                .select('email')
                .eq('id', coachId)
                .maybeSingle()

            if (coachProfile?.email) {
                const emailText = `${coachMessage}\n\n▼ 生徒カルテを開く\n${studentUrl}\n\n▼ スケジュールを確認\n${scheduleUrl}`
                await emailService.sendEmail({
                    to: coachProfile.email,
                    subject: `【Swim Partners】アサイン確定・案件詳細（${lead.name || 'お客様'}様 / ${confirmedDate || '日程確定'}）`,
                    text: emailText,
                })
                console.log(`[Coach Detail Notification] Sent detail email to coach: ${coachProfile.email}`)
            }
        } catch (emailErr) {
            console.error('[Coach Detail Notification] Error sending email to coach:', emailErr)
        }
    } catch (err) {
        console.error('[Coach Detail Notification] Error sending notification to coach space:', err)
    }
}

// リードに紐付く全通知先Webhook IDを取得するヘルパー関数
export async function getLeadWebhookIds(supabase: any, leadId: string, fallbackId: string | null): Promise<string[]> {
    try {
        const { data: config } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', `lead_webhooks_${leadId}`)
            .maybeSingle()

        if (config?.value) {
            const parsed = JSON.parse(config.value)
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed
            }
        }
    } catch (e) {
        console.error('Error fetching lead_webhooks config:', e)
    }
    return fallbackId ? [fallbackId] : []
}

// 全リードの通知先スペース（Webhook）マッピングを一括取得するサーバーアクション
export async function getLeadWebhookMappingsAction(): Promise<Record<string, string[]>> {
    try {
        const supabase = await createClient()
        const { data: configs } = await supabase
            .from('app_configs')
            .select('key, value')
            .like('key', 'lead_webhooks_%')

        const mapping: Record<string, string[]> = {}
        if (configs) {
            configs.forEach(c => {
                const leadId = c.key.replace('lead_webhooks_', '')
                try {
                    const ids = JSON.parse(c.value)
                    if (Array.isArray(ids)) {
                        mapping[leadId] = ids
                    }
                } catch (e) {}
            })
        }
        return mapping
    } catch (e) {
        console.error('Failed to get lead webhook mappings:', e)
        return {}
    }
}

// 1. Google Chatへ案件情報を通知し、リードを募集開始ステータスにする（複数スペース対応）
export async function sendLeadNotificationAction(
    leadId: string,
    location: string,
    webhookIds: string | string[]
) {
    const supabase = await createClient()
    const supabaseAdmin = createAdminClient()

    try {
        const ids = (Array.isArray(webhookIds) ? webhookIds : [webhookIds]).filter(Boolean)
        if (ids.length === 0) {
            throw new Error('通知先スペース（Webhook）を選択してください')
        }

        // リード情報の取得
        const { data: lead, error: leadError } = await supabaseAdmin
            .from('leads')
            .select('*')
            .eq('id', leadId)
            .single()

        if (leadError || !lead) {
            throw new Error('リードが見つかりません')
        }

        // Webhook URLをすべて取得
        const { data: webhooks, error: webhookError } = await supabaseAdmin
            .from('google_chat_webhooks')
            .select('id, webhook_url, space_name')
            .in('id', ids)

        if (webhookError || !webhooks || webhooks.length === 0) {
            throw new Error('通知先スペース（Webhook）が見つかりません')
        }

        // 代表のWebhook ID（UUID）
        const primaryWebhookId = ids[0]

        // レッスン予定場所の選定（未入力の場合は顧客の希望エリアから自動選定）
        let finalLocation = location?.trim() || lead.lesson_location?.trim() || ''
        if (!finalLocation) {
            finalLocation = await autoDetectLocationForLead(supabaseAdmin, lead.area)
        }

        // リードの場所を設定し、ステータスを「募集開始」に更新
        const { error: updateError } = await supabaseAdmin
            .from('leads')
            .update({
                lesson_location: finalLocation,
                status: '募集開始',
                notification_webhook_id: primaryWebhookId
            })
            .eq('id', leadId)

        if (updateError) {
            throw updateError
        }

        // 複数Webhook ID一覧を app_configs に保存
        await supabaseAdmin
            .from('app_configs')
            .upsert({
                key: `lead_webhooks_${leadId}`,
                value: JSON.stringify(ids),
                description: `リード ${leadId} の通知先Google Chat Webhook IDリスト`
            }, { onConflict: 'key' })

        // app_configs から lead_notification_template を取得
        const { data: configData } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_notification_template')
            .single()

        const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
        const assignUrl = `${siteUrl}/coach/leads`

        const defaultTemplate = `📢 *【新規レッスン案件のお知らせ】*
コーチの皆様、新規のレッスン案件が登録されました。
担当をご希望の方は、案件紹介ページよりアサインを行ってください。

*■ 案件詳細*
名前： {{name}}
性別： {{gender}}
年齢： {{age}}
レベル・目標： {{skill_level}}
希望エリア/最寄駅： {{area}}
予定プール（候補）： {{location}}
希望頻度： {{frequency}}
可能な曜日・時間帯： {{available_times}}
その他： {{notes}}

希望日時：
① {{datetime1}}
② {{datetime2}}
③ {{datetime3}}
{{second_student_info}}

※予定プールは生徒様の希望エリアから算出した推奨候補です。当日の実施場所はアサイン後に生徒様とご相談・変更可能です。

▼ 案件確認・アサインはこちら
{{assign_url}}`

        const age = calculateAge(lead.birth_date)
        const ageStr = age !== null ? `${age}歳` : '未設定'

        let secondStudentInfo = ''
        if (lead.second_student_name) {
            const secondAge = calculateAge(lead.second_student_birth_date)
            const secondAgeStr = secondAge !== null ? `${secondAge}歳` : '未設定'
            secondStudentInfo = `\n\n【2人目の情報】\n名前： ${lead.second_student_name}\n性別： ${lead.second_student_gender || '未設定'}\n年齢： ${secondAgeStr}`
        }

        const template = configData?.value || defaultTemplate

        const flexibleNotice = formatFlexibleLocationChatNotice(lead)
        const message =
            template
                .replace(/\{\{area\}\}/g, lead.area || '未設定')
                .replace(/\{\{location\}\}/g, finalLocation || lead.area || '近隣公営プール（相談可能）')
                .replace(/\{\{datetime1\}\}/g, lead.datetime1 || '未設定')
                .replace(/\{\{datetime2\}\}/g, lead.datetime2 || '未設定')
                .replace(/\{\{datetime3\}\}/g, lead.datetime3 || '未設定')
                .replace(/\{\{skill_level\}\}/g, lead.skill_level || lead.concern || '未設定')
                .replace(/\{\{frequency\}\}/g, lead.frequency || '未設定')
                .replace(/\{\{notes\}\}/g, lead.notes || 'なし')
                .replace(/\{\{assign_url\}\}/g, assignUrl)
                .replace(/\{\{name\}\}/g, lead.name || '未設定')
                .replace(/\{\{gender\}\}/g, lead.gender || '未設定')
                .replace(/\{\{age\}\}/g, ageStr)
                .replace(/\{\{second_student_info\}\}/g, secondStudentInfo)
                .replace(/\{\{available_times\}\}/g, lead.available_times || '未設定') + flexibleNotice

        // 選択されたすべてのスペース（Webhook）に送信
        let anySent = false
        for (const wh of webhooks) {
            try {
                const sent = await sendGoogleChatMessage(wh.webhook_url, message, `lead_${leadId}`)
                if (sent) anySent = true
            } catch (err) {
                console.error(`Failed to send to space ${wh.space_name}:`, err)
            }
        }

        if (!anySent) {
            throw new Error('Google Chatへの通知送信に失敗しました')
        }

        revalidatePath('/admin/leads')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to send lead notification:', error)
        return { success: false, error: error.message || '通知送信に失敗しました' }
    }
}

// 2. コーチをアサインし、自動顧客連絡を送信する
export async function assignLeadAction(
    leadId: string,
    confirmedDate: string,
    confirmedLocation: string,
    options?: {
        isLocationProposal?: boolean
        locationProposalNote?: string
    }
) {
    const supabase = await createClient()

    try {
        const isLocationProposal = !!options?.isLocationProposal
        const locationProposalNote = options?.locationProposalNote?.trim() || ''

        // 1. ログインコーチ情報の取得
        const { data: { user }, error: authError } = await supabase.auth.getUser()
        if (authError || !user) {
            throw new Error('認証エラー: ログインしてください')
        }

        // コーチのプロフィールを取得
        const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('id, full_name, line_friend_url')
            .eq('id', user.id)
            .single()

        if (profileError || !profile) {
            throw new Error('コーチのプロフィールが見つかりません')
        }

        // 2. リードの競合アサインチェック
        const { data: lead, error: leadError } = await supabase
            .from('leads')
            .select('*')
            .eq('id', leadId)
            .single()

        if (leadError || !lead) {
            throw new Error('案件が見つかりません')
        }

        if (lead.assigned_coach_id) {
            throw new Error('この案件はすでに他のコーチがアサイン済みです')
        }

        // コーチによる場所提案アサイン時はリードの備考にも提案履歴を残す
        let updatedLeadNotes: string | null = lead.notes || null
        if (isLocationProposal) {
            const proposalRecord = `【コーチ提案会場】${confirmedLocation}${locationProposalNote ? `（${locationProposalNote}）` : ''}`
            if (!updatedLeadNotes || !updatedLeadNotes.includes(proposalRecord)) {
                updatedLeadNotes = updatedLeadNotes
                    ? `${updatedLeadNotes}\n${proposalRecord}`
                    : proposalRecord
            }
        }

        // 3. リードレコードをアサイン完了状態に更新
        const leadUpdatePayload: Record<string, any> = {
            assigned_coach_id: profile.id,
            status: '体験確定',
            assigned_at: new Date().toISOString(),
            confirmed_datetime: confirmedDate,
            confirmed_location: confirmedLocation,
        }
        if (isLocationProposal && updatedLeadNotes !== lead.notes) {
            leadUpdatePayload.notes = updatedLeadNotes
        }

        const { error: updateError } = await supabase
            .from('leads')
            .update(leadUpdatePayload)
            .eq('id', leadId)

        if (updateError) {
            throw updateError
        }

        // 3.5. 顧客マスタ（students）および紐付けテーブル（student_coaches）へのアサインコーチ紐付け
        const supabaseAdmin = createAdminClient()
        let studentId: string | null = null
        let studentEmail: string | null = lead.email || null
        let wasNewStudent = false

        // 既存生徒をLINE / メール / 電話番号 / 氏名から安全に照合（100件制限撤廃・電話番号照合対応）
        const matchedStudent = await findStudentForLead(supabaseAdmin, lead)
        if (matchedStudent) {
            studentId = matchedStudent.id
            if (matchedStudent.contact_email) studentEmail = matchedStudent.contact_email
        }

        // 生徒マスタに存在しない場合は、リード情報から新規生徒を自動作成
        if (!studentId) {
            const { data: newStudent, error: createStudentErr } = await supabaseAdmin
                .from('students')
                .insert({
                    full_name: lead.name || 'お客様',
                    full_name_kana: lead.full_name_kana || null,
                    contact_email: lead.email || null,
                    contact_phone: lead.phone || null,
                    line_user_id: lead.line_user_id || null,
                    gender: lead.gender || null,
                    birth_date: lead.birth_date || null,
                    second_student_name: lead.second_student_name || null,
                    second_student_kana: lead.second_student_kana || null,
                    second_student_gender: lead.second_student_gender || null,
                    second_student_birth_date: lead.second_student_birth_date || null,
                    notes: buildStudentNotesFromApplication(null, {
                        skillLevel: lead.skill_level,
                        concern: lead.concern,
                        area: lead.area,
                        frequency: lead.frequency,
                        availableTimes: lead.available_times,
                        notes: lead.notes,
                    }),
                    status: 'trial_billed',
                    coach_id: profile.id
                })
                .select('id, contact_email, full_name')
                .single()

            if (!createStudentErr && newStudent) {
                studentId = newStudent.id
                wasNewStudent = true
                if (newStudent.contact_email) studentEmail = newStudent.contact_email
            } else {
                console.error('Failed to auto-create student from lead in confirmLeadCoachAction:', createStudentErr)
            }
        }

        // 生徒側の LINE User ID をフォールバック参照できるように保持する
        let resolvedStudentLineUserId: string | null = lead.line_user_id || null

        if (studentId) {
            // Stripe Customer ID の確認・自動作成
            const { data: currentStd } = await supabaseAdmin
                .from('students')
                .select('stripe_customer_id, full_name, contact_email, line_user_id, status, coach_id, notes')
                .eq('id', studentId)
                .single()

            if (!resolvedStudentLineUserId && currentStd?.line_user_id) {
                resolvedStudentLineUserId = currentStd.line_user_id
                await supabaseAdmin
                    .from('leads')
                    .update({ line_user_id: resolvedStudentLineUserId })
                    .eq('id', leadId)
            }

            let stripeCustomerId = currentStd?.stripe_customer_id
            if (!stripeCustomerId) {
                try {
                    const { stripe } = await import('@/lib/stripe')
                    const targetEmail = (lead.email || currentStd?.contact_email || '').trim()

                    // 同一メールアドレスのStripe顧客が既に存在するか確認して再利用（二重作成を防止）
                    if (targetEmail) {
                        const existingCustomers = await stripe.customers.list({ email: targetEmail, limit: 1 })
                        if (existingCustomers.data && existingCustomers.data.length > 0) {
                            stripeCustomerId = existingCustomers.data[0].id
                        }
                    }

                    if (!stripeCustomerId) {
                        const customer = await stripe.customers.create({
                            email: targetEmail || undefined,
                            name: lead.name || currentStd?.full_name || undefined,
                            metadata: { studentId: studentId }
                        })
                        stripeCustomerId = customer.id
                    }
                } catch (stripeErr) {
                    console.error('Failed to create Stripe customer on lead confirm:', stripeErr)
                }
            }

            // students テーブルの coach_id, status, stripe_customer_id, 氏名・連絡先を更新
            const updatePayload: any = {
                coach_id: profile.id,
                status: 'trial_billed',
                stripe_customer_id: stripeCustomerId || null
            }
            if (lead.name && lead.name.trim()) updatePayload.full_name = lead.name.trim()
            if (lead.full_name_kana && lead.full_name_kana.trim()) updatePayload.full_name_kana = lead.full_name_kana.trim()
            if (lead.email && lead.email.trim()) updatePayload.contact_email = lead.email.trim()
            if (lead.phone && lead.phone.trim()) updatePayload.contact_phone = lead.phone.trim()
            if (lead.birth_date) updatePayload.birth_date = lead.birth_date
            if (lead.gender) updatePayload.gender = lead.gender
            if (lead.second_student_name) updatePayload.second_student_name = lead.second_student_name
            if (lead.second_student_kana) updatePayload.second_student_name_kana = lead.second_student_kana
            if (lead.second_student_birth_date) updatePayload.second_student_birth_date = lead.second_student_birth_date
            if (lead.second_student_gender) updatePayload.second_student_gender = lead.second_student_gender
            // 「公式LINE友だち追加（未申込）」を削除し、目標などの申込情報をカルテに反映
            updatePayload.notes = buildStudentNotesFromApplication(currentStd?.notes, {
                skillLevel: lead.skill_level,
                concern: lead.concern,
                area: lead.area,
                frequency: lead.frequency,
                availableTimes: lead.available_times,
                notes: updatedLeadNotes,
            })

            const { error: studentUpdateError } = await supabaseAdmin
                .from('students')
                .update(updatePayload)
                .eq('id', studentId)

            if (studentUpdateError) {
                console.error('Failed to update student coach_id and status:', studentUpdateError)
                // フォールバック: Stripe顧客IDのみ単独で保存を試みる（二重作成防止の徹底）
                if (stripeCustomerId) {
                    await supabaseAdmin
                        .from('students')
                        .update({ stripe_customer_id: stripeCustomerId })
                        .eq('id', studentId)
                }
            }

            // student_coaches テーブルに確実に upsert
            const { error: relError } = await supabaseAdmin
                .from('student_coaches')
                .upsert({
                    student_id: studentId,
                    coach_id: profile.id,
                    role: 'main'
                }, { onConflict: 'student_id,coach_id' })

            if (relError) {
                console.error('Failed to upsert student_coaches relation:', relError)
            }

            // 公式LINE表示名変更リスト同期（非ブロッキング）
            if (resolvedStudentLineUserId) {
                const resolvedStudentName = (updatePayload.full_name || currentStd?.full_name || lead.name || '').trim()
                await syncLineDisplayNameForStudent({
                    studentId,
                    leadId,
                    prev: wasNewStudent
                        ? null
                        : {
                              name: currentStd?.full_name,
                              lineUserId: currentStd?.line_user_id,
                              status: currentStd?.status,
                              coachId: currentStd?.coach_id || null,
                          },
                    next: {
                        name: resolvedStudentName,
                        lineUserId: resolvedStudentLineUserId,
                        status: 'trial_billed',
                        coachId: profile.id,
                        coachName: profile.full_name,
                    },
                    explicitNameConfirmed: Boolean(lead.name && lead.name.trim()),
                })
            }

            // 関連画面のキャッシュ再検証
            revalidatePath(`/customers/${studentId}`)
            revalidatePath('/customers')
        }

        // 3.6. 体験レッスンスケジュールを登録し、決済リンクを生成
        const trialResult = await createTrialScheduleForLead({
            leadId: lead.id,
            coachId: profile.id,
            studentId: studentId,
            studentName: lead.name || 'お客様',
            secondStudentName: lead.second_student_name,
            confirmedDate: confirmedDate,
            confirmedLocation: confirmedLocation,
            leadNotes: updatedLeadNotes,
            hasSecondStudent: !!lead.second_student_name,
            splitIndividual: true
        })

        const paymentLink = trialResult?.paymentLink || ''
        const amountStr = trialResult?.price ? trialResult.price.toLocaleString() : '6,000'

        // 4. 顧客への自動確定通知（LINEプッシュメッセージ：挨拶テキスト＋1枚完結Flexカード）
        // ※体験アサイン時点では担当コーチのLINEはまだ未追加のため、必ず「SWIM PARTNERS 公式LINE」から送信します
        const targetLineUserId = lead.line_user_id || resolvedStudentLineUserId
        if (targetLineUserId && lead.send_customer_notification !== false) {
            // SWIM PARTNERS 公式LINEのアクセストークンを環境変数から取得
            const token = getOfficialLineAccessTokenSync()

            // 2人目の情報の組み立て
            let secondStudentSummary: string | null = null
            if (lead.second_student_name) {
                const secondAge = calculateAge(lead.second_student_birth_date)
                const secondAgeStr = secondAge !== null ? `${secondAge}歳` : '未設定'
                secondStudentSummary = `${lead.second_student_name}（${lead.second_student_gender || '未設定'} / ${secondAgeStr}）`
            }

            const { buildTrialAssignedLineMessages } = await import('@/lib/line-trial-assigned-card')
            const { messages: lineMessages, historyText } = buildTrialAssignedLineMessages({
                customerName: lead.name || 'お客様',
                coachName: profile.full_name || '',
                confirmedDate,
                confirmedLocation,
                amountStr,
                coachLineUrl: profile.line_friend_url || null,
                paymentLink,
                secondStudentSummary,
                isReassign: false,
                isLocationProposal,
                locationProposalNote: locationProposalNote || null,
            })

            const { lineService } = await import('@/lib/line')
            const pushSuccess = await lineService.pushMessages(targetLineUserId, lineMessages, token)
            if (!pushSuccess) {
                console.error('Failed to send LINE assigned card message to client')
            } else {
                try {
                    const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                    await recordLineChatMessage({
                        lineUserId: targetLineUserId,
                        studentId: studentId || null,
                        displayName: lead.name || 'お客様',
                        direction: 'outbound',
                        senderType: 'system_auto',
                        messageType: 'direct_chat',
                        messageText: historyText,
                        senderLabel: '体験確定・お支払い案内',
                        status: 'sent',
                        metadata: {
                            lead_id: leadId,
                            coach_id: profile.id,
                            coach_name: profile.full_name || '',
                            source: 'trial_assigned_card',
                        },
                    })
                } catch (chatLogErr) {
                    console.error('Failed to record LINE assigned card to chat history:', chatLogErr)
                }
            }
        }

        // 4.5. 顧客へのメール通知送信（メールアドレスが存在する場合）
        if (studentEmail) {
            try {
                const { emailService } = await import('@/lib/email')
                await emailService.sendTriggerEmail('trial_lesson_reserved', studentEmail, {
                    name: lead.name || 'お客様',
                    lesson_date: confirmedDate,
                    trial_date: confirmedDate,
                    location: confirmedLocation,
                    coach_name: profile.full_name || '',
                    amount: amountStr,
                    payment_link: paymentLink,
                    payment_url: paymentLink,
                    coach_line_url: profile.line_friend_url || '',
                    guide_url: `${(process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://manager.swim-partners.com').replace(/\/$/, '')}/for-firsttime`,
                }, undefined, { forceEmail: true })
            } catch (mailErr) {
                console.error('Failed to send trial reservation email:', mailErr)
            }
        }

        // 5. アサイン確定の Google Chat 通知を、通知元スペースに送信（スレッド返信）
        const targetWebhookIds = await getLeadWebhookIds(supabase, leadId, lead.notification_webhook_id)
        if (targetWebhookIds.length > 0) {
            try {
                const { data: webhooks } = await supabase
                    .from('google_chat_webhooks')
                    .select('webhook_url')
                    .in('id', targetWebhookIds)
                
                if (webhooks && webhooks.length > 0) {
                    const { data: templateConfig } = await supabase
                        .from('app_configs')
                        .select('value')
                        .eq('key', 'lead_assigned_notification_template')
                        .maybeSingle()

                    // 元案件情報の引用ブロック（Google Chat引用構文: 先頭に > ）
                    let secondStudentText = ''
                    if (lead.second_student_name) {
                        secondStudentText = ` / 2人目: ${lead.second_student_name} 様`
                    }
                    const quoteLines = [
                        `> 📋 *【募集案件】*`,
                        `> ・名前： ${lead.name || '未設定'} 様${secondStudentText}`,
                        lead.area ? `> ・希望エリア： ${lead.area}` : null,
                        lead.datetime1 ? `> ・希望日時： ${lead.datetime1}` : null,
                    ].filter(Boolean).join('\n')

                    const defaultTemplate = `*アサイン確定のお知らせ*`
                    const bodyTemplate = templateConfig?.value || defaultTemplate

                    let secondStudentNameInfo = ''
                    if (lead.second_student_name) {
                        secondStudentNameInfo = `\n・2人目の名前： ${lead.second_student_name} 様`
                    }

                    let mainBody = bodyTemplate
                        .replace(/\{\{name\}\}/g, lead.name || '未設定')
                        .replace(/\{\{coach_name\}\}/g, profile.full_name || '未設定')
                        .replace(/\{\{confirmed_datetime\}\}/g, confirmedDate || '未設定')
                        .replace(/\{\{confirmed_location\}\}/g, confirmedLocation || '未設定')
                        .replace(/\{\{second_student_info\}\}/g, secondStudentNameInfo)
                        .replace(/\{\{amount\}\}/g, amountStr)
                        .replace(/\{\{payment_link\}\}/g, paymentLink)
                        .replace(/\{\{payment_url\}\}/g, paymentLink)

                    // 全体スペースへは「どの案件が決まったかのみ（担当コーチ名非表示）」を通知
                    const closedMessage = `✅ *【募集終了】アサイン確定のお知らせ*\n以下の案件は担当者が決定いたしました。ご確認ありがとうございました。\n\n${quoteLines}`

                    // 紐づくすべての通知先スペース（メインチャット）に送信
                    for (const wh of webhooks) {
                        if (wh.webhook_url) {
                            try {
                                await sendGoogleChatMessage(wh.webhook_url, closedMessage)
                            } catch (singleErr) {
                                console.error('Failed to send assign notification to space:', singleErr)
                            }
                        }
                    }

                    // 指定のWebhook（追加通知先：管理者向け）への新規送信
                    try {
                        const { data: assignedWebhookConfig } = await supabase
                            .from('app_configs')
                            .select('value')
                            .eq('key', 'lead_assigned_webhook_url')
                            .maybeSingle()

                        if (assignedWebhookConfig?.value) {
                            // 追加通知用のテンプレートを取得
                            const { data: additionalTemplateConfig } = await supabase
                                .from('app_configs')
                                .select('value')
                                .eq('key', 'lead_assigned_additional_webhook_template')
                                .maybeSingle()

                            const defaultAdminTemplate = `*アサイン確定のお知らせ*`
                            let additionalMessage = (additionalTemplateConfig?.value || defaultAdminTemplate)
                                .replace(/\{\{name\}\}/g, lead.name || '未設定')
                                .replace(/\{\{coach_name\}\}/g, profile.full_name || '未設定')
                                .replace(/\{\{confirmed_datetime\}\}/g, confirmedDate || '未設定')
                                .replace(/\{\{confirmed_location\}\}/g, confirmedLocation || '未設定')
                                .replace(/\{\{second_student_info\}\}/g, secondStudentNameInfo)
                                .replace(/\{\{amount\}\}/g, amountStr)
                                .replace(/\{\{payment_link\}\}/g, paymentLink)
                                .replace(/\{\{payment_url\}\}/g, paymentLink)

                            if (isLocationProposal) {
                                additionalMessage += `\n🚗 コーチによる場所提案アサイン：${confirmedLocation}${locationProposalNote ? `（${locationProposalNote}）` : ''}`
                            }

                            await sendGoogleChatMessage(assignedWebhookConfig.value, additionalMessage)
                        }
                    } catch (additionalWebhookErr) {
                        console.error('Failed to send to additional webhook:', additionalWebhookErr)
                    }
                }
            } catch (gchatErr) {
                console.error('Failed to send assign notification to google chat:', gchatErr)
            }
        }

        // 6. コーチ連絡用Google Chatスペース（カード）＋担当コーチメールへアサイン詳細通知を送信
        await sendCoachDetailNotification({
            supabaseAdmin,
            coachId: profile.id,
            coachName: profile.full_name || '',
            lead,
            studentId,
            confirmedDate,
            confirmedLocation,
            amountStr,
            paymentLink
        })

        // 6.5. 同一案件に仮押さえ中の日程提案があれば一括クローズ＆他コーチ仮押さえ解除
        try {
            const { closePendingProposalsOnExternalAssign } = await import('@/lib/lead-assignment-core')
            await closePendingProposalsOnExternalAssign({
                supabaseAdmin,
                leadId: lead.id,
                leadName: lead.name || 'お客様',
                assignedCoachId: profile.id,
                reasonLabel: 'お客様の希望日程にて担当コーチが確定いたしました。',
            })
        } catch (proposalCloseErr) {
            console.warn('[assignLeadAction] Non-blocking proposal close warning:', proposalCloseErr)
        }

        revalidatePath('/coach/leads')
        revalidatePath('/admin/leads')
        return { success: true, coachName: profile.full_name }
    } catch (error: any) {
        console.error('Failed to assign lead:', error)
        return { success: false, error: error.message || 'アサイン処理に失敗しました' }
    }
}

// 2.5. 管理者が指定したコーチ（新吉航大等の管理者含む）でアサインを実行する
export async function adminAssignLeadAction(
    leadId: string,
    coachId: string,
    confirmedDate: string,
    confirmedLocation: string,
    splitIndividual: boolean = true
) {
    const supabase = await createClient()

    try {
        // 1. ログインユーザーが管理者か確認
        const { data: { user }, error: authError } = await supabase.auth.getUser()
        if (authError || !user) {
            throw new Error('認証エラー: ログインしてください')
        }

        const { data: currentProfile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        if (!currentProfile || (currentProfile.role !== 'admin' && currentProfile.role !== 'owner')) {
            throw new Error('権限エラー: 管理者のみ実行できます')
        }

        // アサイン先コーチのプロフィールを取得
        const { data: targetCoach, error: profileError } = await supabase
            .from('profiles')
            .select('id, full_name, line_friend_url')
            .eq('id', coachId)
            .single()

        if (profileError || !targetCoach) {
            throw new Error('指定されたコーチのプロフィールが見つかりません')
        }

        // 2. リードの存在チェック
        const supabaseAdmin = createAdminClient()
        const { data: lead, error: leadError } = await supabaseAdmin
            .from('leads')
            .select('*')
            .eq('id', leadId)
            .single()

        if (leadError || !lead) {
            throw new Error('案件が見つかりません')
        }

        // 旧アサインコーチの確認（再アサイン判定）
        const oldCoachId = lead.assigned_coach_id
        const isReassign = !!(oldCoachId && oldCoachId !== targetCoach.id)
        let oldCoachName = ''
        if (isReassign && oldCoachId) {
            const { data: oldCoachProfile } = await supabaseAdmin
                .from('profiles')
                .select('full_name')
                .eq('id', oldCoachId)
                .single()
            oldCoachName = oldCoachProfile?.full_name || '前担当コーチ'
        }

        // 3. リードレコードをアサイン完了状態に更新
        const { error: updateError } = await supabaseAdmin
            .from('leads')
            .update({
                assigned_coach_id: targetCoach.id,
                status: '体験確定',
                assigned_at: new Date().toISOString(),
                confirmed_datetime: confirmedDate,
                confirmed_location: confirmedLocation
            })
            .eq('id', leadId)

        if (updateError) {
            throw updateError
        }

        // 3.5. 顧客マスタ（students）および紐付けテーブル（student_coaches）へのアサインコーチ紐付け
        let studentId: string | null = null
        let studentEmail: string | null = lead.email || null
        let wasNewStudent = false

        // 既存生徒をLINE / メール / 電話番号 / 氏名から安全に照合（100件制限撤廃・電話番号照合対応）
        const matchedStudent = await findStudentForLead(supabaseAdmin, lead)
        if (matchedStudent) {
            studentId = matchedStudent.id
            if (matchedStudent.contact_email) studentEmail = matchedStudent.contact_email
        }

        // 生徒マスタに存在しない場合は、リード情報から新規生徒を自動作成
        if (!studentId) {
            const { data: newStudent, error: createStudentErr } = await supabaseAdmin
                .from('students')
                .insert({
                    full_name: lead.name || 'お客様',
                    full_name_kana: lead.full_name_kana || null,
                    contact_email: lead.email || null,
                    contact_phone: lead.phone || null,
                    line_user_id: lead.line_user_id || null,
                    gender: lead.gender || null,
                    birth_date: lead.birth_date || null,
                    second_student_name: lead.second_student_name || null,
                    second_student_kana: lead.second_student_kana || null,
                    second_student_gender: lead.second_student_gender || null,
                    second_student_birth_date: lead.second_student_birth_date || null,
                    notes: buildStudentNotesFromApplication(null, {
                        skillLevel: lead.skill_level,
                        concern: lead.concern,
                        area: lead.area,
                        frequency: lead.frequency,
                        availableTimes: lead.available_times,
                        notes: lead.notes,
                    }),
                    status: 'trial_billed',
                    coach_id: targetCoach.id
                })
                .select('id, contact_email, full_name')
                .single()

            if (!createStudentErr && newStudent) {
                studentId = newStudent.id
                wasNewStudent = true
                if (newStudent.contact_email) studentEmail = newStudent.contact_email
            } else {
                console.error('Failed to auto-create student from lead in adminAssignLeadAction:', createStudentErr)
            }
        }

        // 生徒側の LINE User ID をフォールバック参照できるように保持する
        let resolvedStudentLineUserId: string | null = lead.line_user_id || null

        if (studentId) {
            // Stripe Customer ID の確認・自動作成
            const { data: currentStd } = await supabaseAdmin
                .from('students')
                .select('stripe_customer_id, full_name, contact_email, line_user_id, status, coach_id, notes')
                .eq('id', studentId)
                .single()

            if (!resolvedStudentLineUserId && currentStd?.line_user_id) {
                resolvedStudentLineUserId = currentStd.line_user_id
                await supabaseAdmin
                    .from('leads')
                    .update({ line_user_id: resolvedStudentLineUserId })
                    .eq('id', leadId)
            }

            let stripeCustomerId = currentStd?.stripe_customer_id
            if (!stripeCustomerId) {
                try {
                    const { stripe } = await import('@/lib/stripe')
                    const targetEmail = (lead.email || currentStd?.contact_email || '').trim()

                    // 同一メールアドレスのStripe顧客が既に存在するか確認して再利用（二重作成を防止）
                    if (targetEmail) {
                        const existingCustomers = await stripe.customers.list({ email: targetEmail, limit: 1 })
                        if (existingCustomers.data && existingCustomers.data.length > 0) {
                            stripeCustomerId = existingCustomers.data[0].id
                        }
                    }

                    if (!stripeCustomerId) {
                        const customer = await stripe.customers.create({
                            email: targetEmail || undefined,
                            name: lead.name || currentStd?.full_name || undefined,
                            metadata: { studentId: studentId }
                        })
                        stripeCustomerId = customer.id
                    }
                } catch (stripeErr) {
                    console.error('Failed to create Stripe customer on admin assign:', stripeErr)
                }
            }

            // students テーブルの coach_id, status, stripe_customer_id, 氏名・連絡先を更新
            const updatePayload: any = {
                coach_id: targetCoach.id,
                status: 'trial_billed',
                stripe_customer_id: stripeCustomerId || null
            }
            if (lead.name && lead.name.trim()) updatePayload.full_name = lead.name.trim()
            if (lead.full_name_kana && lead.full_name_kana.trim()) updatePayload.full_name_kana = lead.full_name_kana.trim()
            if (lead.email && lead.email.trim()) updatePayload.contact_email = lead.email.trim()
            if (lead.phone && lead.phone.trim()) updatePayload.contact_phone = lead.phone.trim()
            if (lead.birth_date) updatePayload.birth_date = lead.birth_date
            if (lead.gender) updatePayload.gender = lead.gender
            if (lead.second_student_name) updatePayload.second_student_name = lead.second_student_name
            if (lead.second_student_kana) updatePayload.second_student_name_kana = lead.second_student_kana
            if (lead.second_student_birth_date) updatePayload.second_student_birth_date = lead.second_student_birth_date
            if (lead.second_student_gender) updatePayload.second_student_gender = lead.second_student_gender
            // 「公式LINE友だち追加（未申込）」を削除し、目標などの申込情報をカルテに反映
            updatePayload.notes = buildStudentNotesFromApplication(currentStd?.notes, {
                skillLevel: lead.skill_level,
                concern: lead.concern,
                area: lead.area,
                frequency: lead.frequency,
                availableTimes: lead.available_times,
                notes: lead.notes,
            })

            const { error: studentUpdateError } = await supabaseAdmin
                .from('students')
                .update(updatePayload)
                .eq('id', studentId)

            if (studentUpdateError) {
                console.error('Failed to update student coach_id and status:', studentUpdateError)
                // フォールバック: Stripe顧客IDのみ単独で保存を試みる（二重作成防止の徹底）
                if (stripeCustomerId) {
                    await supabaseAdmin
                        .from('students')
                        .update({ stripe_customer_id: stripeCustomerId })
                        .eq('id', studentId)
                }
            }

            // 旧コーチの紐付けが存在し再アサインされた場合は、旧コーチの紐付けを解除
            if (isReassign && oldCoachId && oldCoachId !== targetCoach.id) {
                const { error: delError } = await supabaseAdmin
                    .from('student_coaches')
                    .delete()
                    .eq('student_id', studentId)
                    .eq('coach_id', oldCoachId)

                if (delError) {
                    console.error('Failed to remove old coach relation from student_coaches:', delError)
                }
            }

            // student_coaches テーブルに確実に upsert
            const { error: relError } = await supabaseAdmin
                .from('student_coaches')
                .upsert({
                    student_id: studentId,
                    coach_id: targetCoach.id,
                    role: 'main'
                }, { onConflict: 'student_id,coach_id' })

            if (relError) {
                console.error('Failed to upsert student_coaches relation:', relError)
            }

            // 公式LINE表示名変更リスト同期（非ブロッキング）
            if (resolvedStudentLineUserId) {
                const resolvedStudentName = (updatePayload.full_name || currentStd?.full_name || lead.name || '').trim()
                await syncLineDisplayNameForStudent({
                    studentId,
                    leadId,
                    prev: wasNewStudent
                        ? null
                        : {
                              name: currentStd?.full_name,
                              lineUserId: currentStd?.line_user_id,
                              status: currentStd?.status,
                              coachId: currentStd?.coach_id || null,
                          },
                    next: {
                        name: resolvedStudentName,
                        lineUserId: resolvedStudentLineUserId,
                        status: 'trial_billed',
                        coachId: targetCoach.id,
                        coachName: targetCoach.full_name,
                    },
                    explicitNameConfirmed: Boolean(lead.name && lead.name.trim()),
                })
            }

            // 関連画面のキャッシュ再検証
            revalidatePath(`/customers/${studentId}`)
            revalidatePath('/customers')
        }

        // 3.6. 体験レッスンスケジュールを登録し、決済リンクを生成
        const trialResult = await createTrialScheduleForLead({
            leadId: lead.id,
            coachId: targetCoach.id,
            studentId: studentId,
            studentName: lead.name || 'お客様',
            secondStudentName: lead.second_student_name,
            confirmedDate: confirmedDate,
            confirmedLocation: confirmedLocation,
            leadNotes: lead.notes,
            hasSecondStudent: !!lead.second_student_name,
            splitIndividual: splitIndividual
        })

        const paymentLink = trialResult?.paymentLink || ''
        const amountStr = trialResult?.price ? trialResult.price.toLocaleString() : '6,000'

        // 4. 外部通知処理を並列実行（LINE、メール、Google Chat、コーチ通知を同時送信して大幅に高速化）
        const notificationPromises: Promise<any>[] = []

        // 4.1. 顧客へのLINE通知タスク（挨拶テキスト＋1枚完結Flexカード）
        const targetLineUserId = lead.line_user_id || resolvedStudentLineUserId
        if (targetLineUserId && lead.send_customer_notification !== false) {
            notificationPromises.push(
                (async () => {
                    try {
                        const token = getOfficialLineAccessTokenSync()

                        let secondStudentSummary: string | null = null
                        if (lead.second_student_name) {
                            const secondAge = calculateAge(lead.second_student_birth_date)
                            const secondAgeStr = secondAge !== null ? `${secondAge}歳` : '未設定'
                            secondStudentSummary = `${lead.second_student_name}（${lead.second_student_gender || '未設定'} / ${secondAgeStr}）`
                        }

                        const { buildTrialAssignedLineMessages } = await import('@/lib/line-trial-assigned-card')
                        const { messages: lineMessages, historyText } = buildTrialAssignedLineMessages({
                            customerName: lead.name || 'お客様',
                            coachName: targetCoach.full_name || '',
                            confirmedDate,
                            confirmedLocation,
                            amountStr,
                            coachLineUrl: targetCoach.line_friend_url || null,
                            paymentLink,
                            secondStudentSummary,
                            isReassign,
                        })

                        const { lineService } = await import('@/lib/line')
                        const pushSuccess = await lineService.pushMessages(targetLineUserId, lineMessages, token)
                        if (pushSuccess) {
                            try {
                                const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                                await recordLineChatMessage({
                                    lineUserId: targetLineUserId,
                                    studentId: studentId || null,
                                    displayName: lead.name || 'お客様',
                                    direction: 'outbound',
                                    senderType: 'system_auto',
                                    messageType: 'direct_chat',
                                    messageText: historyText,
                                    senderLabel: isReassign ? '体験変更・お支払い案内' : '体験確定・お支払い案内',
                                    status: 'sent',
                                    metadata: {
                                        lead_id: leadId,
                                        coach_id: targetCoach.id,
                                        coach_name: targetCoach.full_name || '',
                                        is_reassign: isReassign,
                                        source: 'trial_assigned_card_admin',
                                    },
                                })
                            } catch (chatLogErr) {
                                console.error('Failed to record admin LINE assigned card to chat history:', chatLogErr)
                            }
                        }
                    } catch (lineErr) {
                        console.error('Failed to send LINE notification:', lineErr)
                    }
                })()
            )
        }

        // 4.2. 顧客へのメール通知タスク
        if (studentEmail) {
            notificationPromises.push(
                (async () => {
                    try {
                        const { emailService } = await import('@/lib/email')
                        await emailService.sendTriggerEmail('trial_lesson_reserved', studentEmail, {
                            name: lead.name || 'お客様',
                            lesson_date: confirmedDate,
                            trial_date: confirmedDate,
                            location: confirmedLocation,
                            coach_name: targetCoach.full_name || '',
                            amount: amountStr,
                            payment_link: paymentLink,
                            payment_url: paymentLink,
                            coach_line_url: targetCoach.line_friend_url || '',
                            guide_url: `${(process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://manager.swim-partners.com').replace(/\/$/, '')}/for-firsttime`,
                        }, undefined, { forceEmail: true })
                    } catch (mailErr) {
                        console.error('Failed to send trial reservation email:', mailErr)
                    }
                })()
            )
        }

        // 4.3. Google Chat 通知タスク（紐づくスペース + 追加Webhookを並列送信）
        notificationPromises.push(
            (async () => {
                try {
                    const targetWebhookIds = await getLeadWebhookIds(supabase, leadId, lead.notification_webhook_id)
                    if (targetWebhookIds.length === 0) return

                    const { data: webhooks } = await supabase
                        .from('google_chat_webhooks')
                        .select('webhook_url')
                        .in('id', targetWebhookIds)

                    if (!webhooks || webhooks.length === 0) return

                    const { data: templateConfig } = await supabase
                        .from('app_configs')
                        .select('value')
                        .eq('key', 'lead_assigned_notification_template')
                        .maybeSingle()

                    let secondStudentText = ''
                    if (lead.second_student_name) {
                        secondStudentText = ` / 2人目: ${lead.second_student_name} 様`
                    }
                    const quoteLines = [
                        `> 📋 *【募集案件】*`,
                        `> ・名前： ${lead.name || '未設定'} 様${secondStudentText}`,
                        lead.area ? `> ・希望エリア： ${lead.area}` : null,
                        lead.datetime1 ? `> ・希望日時： ${lead.datetime1}` : null,
                    ].filter(Boolean).join('\n')

                    const defaultTemplate = isReassign
                        ? `🔄 *【担当コーチ変更（再アサイン）のお知らせ】*\n※担当コーチが *${oldCoachName} コーチ* から *${targetCoach.full_name || '未設定'} コーチ* に変更されました。`
                        : `*アサイン確定のお知らせ*`
                    const bodyTemplate = templateConfig?.value
                        ? (isReassign ? `🔄 *【担当コーチ変更（再アサイン）】*\n※担当コーチ: *${oldCoachName} コーチ* ➔ *${targetCoach.full_name || '未設定'} コーチ*\n\n${templateConfig.value}` : templateConfig.value)
                        : defaultTemplate

                    let secondStudentNameInfo = ''
                    if (lead.second_student_name) {
                        secondStudentNameInfo = `\n・2人目の名前： ${lead.second_student_name} 様`
                    }

                    const mainBody = bodyTemplate
                        .replace(/\{\{name\}\}/g, lead.name || '未設定')
                        .replace(/\{\{coach_name\}\}/g, targetCoach.full_name || '未設定')
                        .replace(/\{\{confirmed_datetime\}\}/g, confirmedDate || '未設定')
                        .replace(/\{\{confirmed_location\}\}/g, confirmedLocation || '未設定')
                        .replace(/\{\{second_student_info\}\}/g, secondStudentNameInfo)
                        .replace(/\{\{amount\}\}/g, amountStr)
                        .replace(/\{\{payment_link\}\}/g, paymentLink)
                        .replace(/\{\{payment_url\}\}/g, paymentLink)

                    // 全体スペースへは「どの案件が決まったかのみ（担当コーチ名非表示）」を通知
                    const closedMessage = isReassign
                        ? `🔄 *【募集終了・担当変更】アサイン確定のお知らせ*\n以下の案件の担当者が変更・確定されました。\n\n${quoteLines}`
                        : `✅ *【募集終了】アサイン確定のお知らせ*\n以下の案件は担当者が決定いたしました。ご確認ありがとうございました。\n\n${quoteLines}`

                    const gchatSubTasks: Promise<any>[] = []
                    // 各スペースへの送信を並列化
                    for (const wh of webhooks) {
                        if (wh.webhook_url) {
                            gchatSubTasks.push(
                                sendGoogleChatMessage(wh.webhook_url, closedMessage).catch(err => {
                                    console.error('Failed to send admin assign notification to space:', err)
                                })
                            )
                        }
                    }

                    // 追加Webhookへの送信
                    gchatSubTasks.push(
                        (async () => {
                            try {
                                const { data: assignedWebhookConfig } = await supabase
                                    .from('app_configs')
                                    .select('value')
                                    .eq('key', 'lead_assigned_webhook_url')
                                    .maybeSingle()

                                if (assignedWebhookConfig?.value) {
                                    const { data: additionalTemplateConfig } = await supabase
                                        .from('app_configs')
                                        .select('value')
                                        .eq('key', 'lead_assigned_additional_webhook_template')
                                        .maybeSingle()

                                    const additionalMessage = (additionalTemplateConfig?.value || defaultTemplate)
                                        .replace(/\{\{name\}\}/g, lead.name || '未設定')
                                        .replace(/\{\{coach_name\}\}/g, targetCoach.full_name || '未設定')
                                        .replace(/\{\{confirmed_datetime\}\}/g, confirmedDate || '未設定')
                                        .replace(/\{\{confirmed_location\}\}/g, confirmedLocation || '未設定')
                                        .replace(/\{\{second_student_info\}\}/g, secondStudentNameInfo)
                                        .replace(/\{\{amount\}\}/g, amountStr)
                                        .replace(/\{\{payment_link\}\}/g, paymentLink)
                                        .replace(/\{\{payment_url\}\}/g, paymentLink)

                                    await sendGoogleChatMessage(assignedWebhookConfig.value, additionalMessage)
                                }
                            } catch (additionalGchatErr) {
                                console.error('Failed to send additional assign notification:', additionalGchatErr)
                            }
                        })()
                    )

                    await Promise.allSettled(gchatSubTasks)
                } catch (gchatErr) {
                    console.error('Failed to send assign notification to Google Chat:', gchatErr)
                }
            })()
        )

        // 4.4. コーチ連絡用Google Chatスペース（カード）＋担当コーチメールへアサイン詳細通知タスク
        notificationPromises.push(
            sendCoachDetailNotification({
                supabaseAdmin,
                coachId: targetCoach.id,
                coachName: targetCoach.full_name || '',
                lead,
                studentId,
                confirmedDate,
                confirmedLocation,
                amountStr,
                paymentLink
            }).catch(coachErr => {
                console.error('Failed to send coach detail notification:', coachErr)
            })
        )

        // 全ての通知を並列に待機（最長処理時間のみに短縮）
        await Promise.allSettled(notificationPromises)

        // 4.5. 同一案件に仮押さえ中の日程提案があれば一括クローズ＆他コーチ仮押さえ解除
        try {
            const { closePendingProposalsOnExternalAssign } = await import('@/lib/lead-assignment-core')
            await closePendingProposalsOnExternalAssign({
                supabaseAdmin,
                leadId: lead.id,
                leadName: lead.name || 'お客様',
                assignedCoachId: targetCoach.id,
                reasonLabel: '事務局の調整により担当コーチ・日程が確定いたしました。',
            })
        } catch (proposalCloseErr) {
            console.warn('[adminAssignLeadAction] Non-blocking proposal close warning:', proposalCloseErr)
        }

        revalidatePath('/coach/leads')
        revalidatePath('/admin/leads')
        return {
            success: true,
            coachName: targetCoach.full_name,
            isReassign,
            oldCoachName: oldCoachName || undefined
        }
    } catch (error: any) {
        console.error('Failed to admin assign lead:', error)
        return { success: false, error: error.message || '管理者アサイン処理に失敗しました' }
    }
}

// 3. Webhookの追加
export async function createWebhookAction(spaceName: string, webhookUrl: string) {
    const supabase = await createClient()

    try {
        const { error } = await supabase
            .from('google_chat_webhooks')
            .insert({ space_name: spaceName, webhook_url: webhookUrl, active: true })

        if (error) throw error
        revalidatePath('/admin/leads')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to create webhook:', error)
        return { success: false, error: error.message || 'Webhookの登録に失敗しました' }
    }
}

// 4. Webhookの削除
export async function deleteWebhookAction(id: string) {
    const supabase = await createClient()

    try {
        const { error } = await supabase
            .from('google_chat_webhooks')
            .delete()
            .eq('id', id)

        if (error) throw error
        revalidatePath('/admin/leads')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to delete webhook:', error)
        return { success: false, error: error.message || 'Webhookの削除に失敗しました' }
    }
}

// 5. Webhookの有効・無効切り替え
export async function toggleWebhookAction(id: string, active: boolean) {
    const supabase = await createClient()

    try {
        const { error } = await supabase
            .from('google_chat_webhooks')
            .update({ active })
            .eq('id', id)

        if (error) throw error
        revalidatePath('/admin/leads')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to toggle webhook:', error)
        return { success: false, error: error.message || 'Webhookの更新に失敗しました' }
    }
}

// 6. 体験レッスン案件通知テンプレートの取得
export async function getLeadNotificationTemplateAction() {
    const supabase = await createClient()

    try {
        const { data, error } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_notification_template')
            .single()

        if (error) throw error
        return { success: true, value: data?.value || '' }
    } catch (error: any) {
        console.error('Failed to get template:', error)
        return { success: false, error: error.message || 'テンプレートの取得に失敗しました' }
    }
}

// 6.5. 体験レッスンアサイン確定通知（Google Chat）のメッセージテンプレートの取得
export async function getLeadAssignedNotificationTemplateAction() {
    const supabase = await createClient()

    try {
        const { data, error } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_assigned_notification_template')
            .single()

        if (error && error.code !== 'PGRST116') throw error // PGRST116 is single row empty
        return { success: true, value: data?.value || '' }
    } catch (error: any) {
        console.error('Failed to get lead assigned template:', error)
        return { success: false, error: error.message || 'アサイン確定通知テンプレートの取得に失敗しました' }
    }
}

// 6.6. 体験レッスンアサイン確定通知（Google Chat）のメッセージテンプレートの保存
export async function saveLeadAssignedNotificationTemplateAction(template: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user?.id || '')
            .single()

        if (profile?.role !== 'admin') {
            return { success: false, error: '管理者権限が必要です。' }
        }

        const supabaseAdmin = createAdminClient()
        const { error } = await supabaseAdmin
            .from('app_configs')
            .upsert({ 
                key: 'lead_assigned_notification_template', 
                value: template,
                description: '体験レッスンアサイン確定時のGoogle Chat向け通知メッセージテンプレート（変数: {{name}}, {{coach_name}}, {{confirmed_datetime}}, {{confirmed_location}}, {{second_student_info}}）'
            }, { onConflict: 'key' })

        if (error) throw error
        revalidatePath('/admin/leads')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to save lead assigned template:', error)
        return { success: false, error: error.message || 'アサイン確定通知テンプレートの保存に失敗しました' }
    }
}

// 6.6.5. 体験レッスンアサイン確定追加通知（Google Chat指定Webhook）のメッセージテンプレートの取得
export async function getLeadAssignedAdditionalWebhookTemplateAction() {
    const supabase = await createClient()

    try {
        const { data, error } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_assigned_additional_webhook_template')
            .single()

        if (error && error.code !== 'PGRST116') throw error // PGRST116 is single row empty
        return { success: true, value: data?.value || '' }
    } catch (error: any) {
        console.error('Failed to get lead assigned additional template:', error)
        return { success: false, error: error.message || '追加通知テンプレートの取得に失敗しました' }
    }
}

// 6.6.6. 体験レッスンアサイン確定追加通知（Google Chat指定Webhook）のメッセージテンプレートの保存
export async function saveLeadAssignedAdditionalWebhookTemplateAction(template: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user?.id || '')
            .single()

        if (profile?.role !== 'admin') {
            return { success: false, error: '管理者権限が必要です。' }
        }

        const supabaseAdmin = createAdminClient()
        const { error } = await supabaseAdmin
            .from('app_configs')
            .upsert({ 
                key: 'lead_assigned_additional_webhook_template', 
                value: template,
                description: '体験レッスンアサイン確定追加通知（指定Webhook）のメッセージテンプレート（変数: {{name}}, {{coach_name}}, {{confirmed_datetime}}, {{confirmed_location}}, {{second_student_info}}）'
            }, { onConflict: 'key' })

        if (error) throw error
        revalidatePath('/admin/leads')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to save lead assigned additional template:', error)
        return { success: false, error: error.message || '追加通知テンプレートの保存に失敗しました' }
    }
}

// 6.6.7. コーチ連絡用スペース宛てアサイン詳細通知（Google Chat）のメッセージテンプレートの取得
export async function getLeadAssignedCoachNotificationTemplateAction() {
    const supabase = await createClient()

    try {
        const { data, error } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_assigned_coach_notification_template')
            .single()

        if (error && error.code !== 'PGRST116') throw error // PGRST116 is single row empty
        return { success: true, value: data?.value || '' }
    } catch (error: any) {
        console.error('Failed to get lead assigned coach template:', error)
        return { success: false, error: error.message || 'コーチ宛て詳細通知テンプレートの取得に失敗しました' }
    }
}

// 6.6.8. コーチ連絡用スペース宛てアサイン詳細通知（Google Chat）のメッセージテンプレートの保存
export async function saveLeadAssignedCoachNotificationTemplateAction(template: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user?.id || '')
            .single()

        if (profile?.role !== 'admin') {
            return { success: false, error: '管理者権限が必要です。' }
        }

        const supabaseAdmin = createAdminClient()
        const { error } = await supabaseAdmin
            .from('app_configs')
            .upsert({ 
                key: 'lead_assigned_coach_notification_template', 
                value: template,
                description: 'コーチ連絡用スペース宛てアサイン詳細通知（Google Chat）のメッセージテンプレート'
            }, { onConflict: 'key' })

        if (error) throw error
        revalidatePath('/admin/leads')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to save lead assigned coach template:', error)
        return { success: false, error: error.message || 'コーチ宛て詳細通知テンプレートの保存に失敗しました' }
    }
}

// 6.7. アサイン確定追加通知先 Webhook URL の取得
export async function getLeadAssignedWebhookUrlAction() {
    const supabase = await createClient()

    try {
        const { data, error } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_assigned_webhook_url')
            .single()

        if (error && error.code !== 'PGRST116') throw error // PGRST116 is single row empty
        return { success: true, value: data?.value || '' }
    } catch (error: any) {
        console.error('Failed to get lead assigned webhook url:', error)
        return { success: false, error: error.message || '追加通知先Webhook URLの取得に失敗しました' }
    }
}

// 6.8. アサイン確定追加通知先 Webhook URL の保存
export async function saveLeadAssignedWebhookUrlAction(url: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user?.id || '')
            .single()

        if (profile?.role !== 'admin') {
            return { success: false, error: '管理者権限が必要です。' }
        }

        const supabaseAdmin = createAdminClient()
        const { error } = await supabaseAdmin
            .from('app_configs')
            .upsert({ 
                key: 'lead_assigned_webhook_url', 
                value: url,
                description: '体験レッスンアサイン確定時の追加送信先Google Chat Webhook URL（スレッド指定なしで新規送信されます）'
            }, { onConflict: 'key' })

        if (error) throw error
        revalidatePath('/admin/leads')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to save lead assigned webhook url:', error)
        return { success: false, error: error.message || '追加通知先Webhook URLの保存に失敗しました' }
    }
}


// 7. 体験レッスン案件通知テンプレートの保存
export async function saveLeadNotificationTemplateAction(template: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user?.id || '')
            .single()

        if (profile?.role !== 'admin') {
            return { success: false, error: '管理者権限が必要です。' }
        }

        const supabaseAdmin = createAdminClient()
        const { error } = await supabaseAdmin
            .from('app_configs')
            .upsert({ 
                key: 'lead_notification_template', 
                value: template,
                description: '体験レッスン案件通知（Google Chat）のメッセージテンプレート（変数: {{area}}, {{location}}, {{datetime1}}, {{datetime2}}, {{datetime3}}, {{skill_level}}, {{frequency}}, {{notes}}, {{assign_url}}, {{name}}, {{gender}}, {{age}}, {{second_student_info}}, {{available_times}}）'
            }, { onConflict: 'key' })

        if (error) throw error
        revalidatePath('/admin/leads')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to save template:', error)
        return { success: false, error: error.message || 'テンプレートの保存に失敗しました' }
    }
}

// 8. コーチページ個人情報マスク設定の取得
export async function getHidePersonalInfoAction() {
    const supabase = await createClient()

    try {
        const { data, error } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'hide_lead_personal_info')
            .single()

        if (error) throw error
        return { success: true, value: data?.value === 'true' }
    } catch (error: any) {
        console.error('Failed to get hide config:', error)
        return { success: false, error: error.message || '設定の取得に失敗しました' }
    }
}

// 9. コーチページ個人情報マスク設定の保存
export async function saveHidePersonalInfoAction(hide: boolean) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user?.id || '')
            .single()

        if (profile?.role !== 'admin') {
            return { success: false, error: '管理者権限が必要です。' }
        }

        const supabaseAdmin = createAdminClient()
        const { error } = await supabaseAdmin
            .from('app_configs')
            .upsert({ 
                key: 'hide_lead_personal_info', 
                value: hide ? 'true' : 'false',
                description: 'コーチ用案件紹介ページでリードの個人情報（氏名、電話番号、メールアドレスなど）をマスクするかどうか（true/false）'
            }, { onConflict: 'key' })

        if (error) throw error
        revalidatePath('/admin/leads')
        revalidatePath('/coach/leads')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to save hide config:', error)
        return { success: false, error: error.message || '設定の保存に失敗しました' }
    }
}

const defaultDisplaySettings = {
    name: 'mask',
    full_name_kana: 'mask',
    gender: 'show',
    age: 'show',
    email: 'mask',
    phone: 'mask',
    area: 'show',
    lesson_location: 'show',
    frequency: 'show',
    available_times: 'show',
    skill_level: 'show',
    notes: 'show',
    datetime: 'show',
    second_student: 'show'
}

// 10. コーチページ項目ごと表示設定の取得
export async function getDisplaySettingsAction() {
    const supabase = await createClient()

    try {
        const { data, error } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_display_settings')
            .single()

        if (error) {
            // レコードがない場合はデフォルト値を返す
            return { success: true, value: defaultDisplaySettings }
        }
        
        const settings = JSON.parse(data.value)
        return { success: true, value: { ...defaultDisplaySettings, ...settings } }
    } catch (error: any) {
        console.error('Failed to get display settings:', error)
        return { success: false, error: error.message || '表示設定の取得に失敗しました' }
    }
}

// 11. コーチページ項目ごと表示設定の保存
export async function saveDisplaySettingsAction(settings: any) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user?.id || '')
            .single()

        if (profile?.role !== 'admin') {
            return { success: false, error: '管理者権限が必要です。' }
        }

        const supabaseAdmin = createAdminClient()
        const { error } = await supabaseAdmin
            .from('app_configs')
            .upsert({ 
                key: 'lead_display_settings', 
                value: JSON.stringify(settings),
                description: 'コーチ用案件紹介ページで表示するリードの各項目の公開設定（show:表示 / mask:隠して一部表示 / hide:非表示）'
            }, { onConflict: 'key' })

        if (error) throw error
        revalidatePath('/admin/leads')
        revalidatePath('/coach/leads')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to save display settings:', error)
        return { success: false, error: error.message || '表示設定の保存に失敗しました' }
    }
}

// 12. LINE通知設定（テンプレートおよび環境変数トークン設定状況）の取得（管理者のみ）
export async function getLineConfigAction() {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
            return { success: false, error: '管理者権限が必要です。' }
        }

        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        if (profile?.role !== 'admin' && profile?.role !== 'owner') {
            return { success: false, error: '管理者権限が必要です。' }
        }

        const supabaseAdmin = createAdminClient()

        const { data: templateData } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', 'line_assigned_template')
            .maybeSingle()

        const { data: paymentTemplateData } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', 'line_payment_template')
            .maybeSingle()

        const defaultLineAssignedTemplate = `{{name}} 様

スイムパートナーズにお申し込みいただきありがとうございます。
体験レッスンの担当コーチおよび日程が確定いたしました。

■ 担当コーチ: {{coach_name}}
■ 確定日時: {{lesson_date}}
■ レッスン場所: {{location}}
{{second_student_info}}

【担当コーチへご連絡のお願い】
当日の集合場所や事前打ち合わせのため、下記URLより担当コーチのLINEを追加いただき、メッセージをお送りいただけますようお願いいたします。
▼ 担当コーチLINE追加URL
{{coach_line_url}}

ご不明な点がございましたら、本メッセージまたは本部までお気軽にお問い合わせください。

Swim Partners`

        const defaultLinePaymentTemplate = `{{name}} 様

体験レッスンの確定に伴い、体験料のお支払いについてご案内いたします。

■ 体験レッスン料金: {{amount}}円

【体験料お支払いのお願い】
体験レッスン料金のお支払いは、下記の専用決済URL（クレジットカード）よりお願いいたします。
▼ 体験レッスン事前決済URL
{{payment_link}}

※レッスン前日までにお手続きいただけますようお願い申し上げます。
ご不明な点がございましたら、本部までお気軽にお問い合わせください。

Swim Partners`

        return {
            success: true,
            hasEnvToken: hasOfficialLineAccessToken(),
            template: templateData?.value || defaultLineAssignedTemplate,
            paymentTemplate: paymentTemplateData?.value || defaultLinePaymentTemplate
        }
    } catch (error: any) {
        console.error('Failed to get LINE config:', error)
        return { success: false, error: error.message || 'LINE設定の取得に失敗しました' }
    }
}

// 13. LINE通知設定（各種テンプレート）の保存（トークンは環境変数管理のためDB保存しない）
export async function saveLineConfigAction(template: string, paymentTemplate?: string) {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user?.id || '')
            .single()

        if (profile?.role !== 'admin' && profile?.role !== 'owner') {
            return { success: false, error: '管理者権限が必要です。' }
        }

        const supabaseAdmin = createAdminClient()

        // アサイン確定時テンプレートの upsert
        const { error: templateError } = await supabaseAdmin
            .from('app_configs')
            .upsert({ 
                key: 'line_assigned_template', 
                value: template,
                description: '体験レッスンの担当コーチ決定時（アサイン確定時）に顧客のLINEに送信するメッセージテンプレート（変数: {{name}}, {{coach_name}}, {{coach_line_url}}, {{lesson_date}}, {{location}}, {{second_student_info}}）'
            }, { onConflict: 'key' })

        if (templateError) throw templateError

        // お支払い案内テンプレートの upsert
        if (paymentTemplate !== undefined) {
            const { error: paymentTemplateError } = await supabaseAdmin
                .from('app_configs')
                .upsert({ 
                    key: 'line_payment_template', 
                    value: paymentTemplate,
                    description: '体験レッスン確定時に顧客のLINEに送信する体験料お支払い案内のメッセージテンプレート（変数: {{name}}, {{amount}}, {{payment_link}}）'
                }, { onConflict: 'key' })

            if (paymentTemplateError) throw paymentTemplateError
        }

        revalidatePath('/admin/leads')
        revalidatePath('/admin/email-templates')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to save LINE config:', error)
        return { success: false, error: error.message || 'LINE設定の保存に失敗しました' }
    }
}

// 14. リードを手動で完了状態にする（アサイン未完了でも管理者が手動でクローズする）
export async function completeLeadManuallyAction(leadId: string) {
    const supabase = await createClient()

    try {
        // 管理者チェック
        const { data: { user }, error: authError } = await supabase.auth.getUser()
        if (authError || !user) throw new Error('認証エラー: ログインしてください')

        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        if (profile?.role !== 'admin') {
            throw new Error('管理者権限が必要です')
        }

        // リードのステータスを「手動完了」に更新
        // assigned_coach_id に管理者のIDを設定することで一覧から非表示になる
        const { error: updateError } = await supabase
            .from('leads')
            .update({
                status: '手動完了',
                assigned_coach_id: user.id,
                assigned_at: new Date().toISOString()
            })
            .eq('id', leadId)

        if (updateError) throw updateError

        revalidatePath('/admin/leads')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to manually complete lead:', error)
        return { success: false, error: error.message || '完了処理に失敗しました' }
    }
}

// 15. 体験レッスン案件（リード）を手動で新規作成する
export async function createLeadManuallyAction(leadData: {
    name: string
    full_name_kana?: string | null
    gender?: string | null
    birth_date?: string | null
    email?: string | null
    phone?: string | null
    line_user_id?: string | null
    area?: string | null
    lesson_location?: string | null
    datetime1?: string | null
    datetime2?: string | null
    datetime3?: string | null
    available_times?: string | null
    frequency?: string | null
    skill_level?: string | null
    notes?: string | null
    second_student_name?: string | null
    second_student_kana?: string | null
    second_student_gender?: string | null
    second_student_birth_date?: string | null
    send_customer_notification?: boolean
}) {
    const supabase = await createClient()

    try {
        // 管理者チェック
        const { data: { user }, error: authError } = await supabase.auth.getUser()
        if (authError || !user) throw new Error('認証エラー: ログインしてください')

        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        if (profile?.role !== 'admin') {
            throw new Error('管理者権限が必要です')
        }

        // 空文字列はnullに置換するクリーンアップ処理（boolean値はそのまま保持）
        const cleanData: any = {}
        for (const [key, value] of Object.entries(leadData)) {
            if (typeof value === 'boolean') {
                cleanData[key] = value
            } else {
                cleanData[key] = value === '' ? null : value
            }
        }

        // leadsにインサート
        const { data, error } = await supabase
            .from('leads')
            .insert({
                ...cleanData,
                status: '新規',
                created_at: new Date().toISOString()
            })
            .select()
            .single()

        if (error) throw error

        if (data?.line_user_id) {
            await syncLineDisplayNameForLead({
                leadId: data.id,
                prev: null,
                next: {
                    name: data.name,
                    lineUserId: data.line_user_id,
                    status: data.status || '新規',
                    coachId: data.assigned_coach_id || null,
                },
                explicitNameConfirmed: true,
            })
        }

        revalidatePath('/admin/leads')
        return { success: true, lead: data }
    } catch (error: any) {
        console.error('Failed to create lead manually:', error)
        return { success: false, error: error.message || '手動案件の作成に失敗しました' }
    }
}

// 16. 体験レッスン案件（リード）を手動で更新する
export async function updateLeadAction(leadId: string, leadData: {
    name: string
    full_name_kana?: string | null
    gender?: string | null
    birth_date?: string | null
    email?: string | null
    phone?: string | null
    line_user_id?: string | null
    area?: string | null
    lesson_location?: string | null
    datetime1?: string | null
    datetime2?: string | null
    datetime3?: string | null
    available_times?: string | null
    frequency?: string | null
    skill_level?: string | null
    notes?: string | null
    second_student_name?: string | null
    second_student_kana?: string | null
    second_student_gender?: string | null
    second_student_birth_date?: string | null
    send_customer_notification?: boolean
    status?: string | null
}) {
    const supabase = await createClient()

    try {
        // 管理者チェック
        const { data: { user }, error: authError } = await supabase.auth.getUser()
        if (authError || !user) throw new Error('認証エラー: ログインしてください')

        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        if (profile?.role !== 'admin') {
            throw new Error('管理者権限が必要です')
        }

        // 空文字列はnullに置換するクリーンアップ処理（boolean値はそのまま保持）
        const cleanData: any = {}
        for (const [key, value] of Object.entries(leadData)) {
            if (typeof value === 'boolean') {
                cleanData[key] = value
            } else {
                cleanData[key] = value === '' ? null : value
            }
        }

        const { data: prevLead } = await supabase
            .from('leads')
            .select('id, name, line_user_id, status, assigned_coach_id')
            .eq('id', leadId)
            .maybeSingle()

        // leadsを更新
        const { data, error } = await supabase
            .from('leads')
            .update({
                ...cleanData
            })
            .eq('id', leadId)
            .select()
            .single()

        if (error) throw error

        if (data?.line_user_id && data?.status !== '手動完了') {
            const nameChanged = Boolean(
                data.name &&
                data.name.trim() !== (prevLead?.name || '').trim()
            )
            await syncLineDisplayNameForLead({
                leadId,
                prev: prevLead
                    ? {
                          name: prevLead.name,
                          lineUserId: prevLead.line_user_id,
                          status: prevLead.status,
                          coachId: prevLead.assigned_coach_id || null,
                      }
                    : null,
                next: {
                    name: data.name,
                    lineUserId: data.line_user_id,
                    status: data.status,
                    coachId: data.assigned_coach_id || null,
                },
                explicitNameConfirmed: nameChanged,
            })
        }

        revalidatePath('/admin/leads')
        return { success: true, lead: data }
    } catch (error: any) {
        console.error('Failed to update lead manually:', error)
        return { success: false, error: error.message || '案件の更新に失敗しました' }
    }
}

// 17. アサインをキャンセル（解除）し、ステータスを募集開始に戻す
export async function cancelLeadAssignmentAction(leadId: string) {
    const supabase = await createClient()

    try {
        // 1. 管理者チェック
        const { data: { user }, error: authError } = await supabase.auth.getUser()
        if (authError || !user) {
            throw new Error('認証エラー: ログインしてください')
        }

        const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        if (profileError || !profile) {
            throw new Error('プロファイルが見つかりません')
        }

        if (profile.role !== 'admin') {
            throw new Error('管理者権限が必要です')
        }

        // 2. リード情報の取得
        const { data: lead, error: leadError } = await supabase
            .from('leads')
            .select('*')
            .eq('id', leadId)
            .single()

        if (leadError || !lead) {
            throw new Error('案件が見つかりません')
        }

        const prevCoachId = lead.assigned_coach_id
        if (!prevCoachId) {
            return { success: true } // すでにアサイン解除されている場合は正常終了扱いとする
        }

        // 3. リードレコードをアサイン解除状態に更新（ステータスは「募集開始」に戻す）
        const { error: updateError } = await supabase
            .from('leads')
            .update({
                assigned_coach_id: null,
                status: '募集開始',
                assigned_at: null,
                confirmed_datetime: null,
                confirmed_location: null
            })
            .eq('id', leadId)

        if (updateError) {
            throw updateError
        }

        // 4. 紐付けられている生徒（students）と student_coaches の関係を解除
        let studentId: string | null = null
        let matchedStudent: { id: string; full_name: string | null; status: string | null; coach_id: string | null; line_user_id: string | null } | null = null

        // LINE ID での生徒検索
        if (lead.line_user_id) {
            const { data: stdByLine } = await supabase
                .from('students')
                .select('id, full_name, status, coach_id, line_user_id')
                .eq('line_user_id', lead.line_user_id)
                .maybeSingle()
            if (stdByLine) {
                studentId = stdByLine.id
                matchedStudent = stdByLine
            }
        }

        // メールアドレスでの生徒検索
        if (!studentId && lead.email) {
            const { data: stdByEmail } = await supabase
                .from('students')
                .select('id, full_name, status, coach_id, line_user_id')
                .eq('contact_email', lead.email)
                .maybeSingle()
            if (stdByEmail) {
                studentId = stdByEmail.id
                matchedStudent = stdByEmail
            }
        }

        // お名前での生徒検索
        if (!studentId && lead.name) {
            const { data: stdByName } = await supabase
                .from('students')
                .select('id, full_name, status, coach_id, line_user_id')
                .eq('full_name', lead.name)
                .maybeSingle()
            if (stdByName) {
                studentId = stdByName.id
                matchedStudent = stdByName
            }
        }

        if (studentId) {
            // students テーブルの coach_id をクリアし、ステータスを体験予定（trial_pending）に戻す
            const { error: studentUpdateError } = await supabase
                .from('students')
                .update({
                    coach_id: null,
                    status: 'trial_pending'
                })
                .eq('id', studentId)

            if (studentUpdateError) {
                console.error('Failed to clear student coach_id and status:', studentUpdateError)
            }

            // student_coaches テーブルから紐付けレコードを削除
            const { error: relDeleteError } = await supabase
                .from('student_coaches')
                .delete()
                .eq('student_id', studentId)
                .eq('coach_id', prevCoachId)

            if (relDeleteError) {
                console.error('Failed to delete student_coaches relation:', relDeleteError)
            }

            const targetLineUserId = matchedStudent?.line_user_id || lead.line_user_id
            if (targetLineUserId) {
                await syncLineDisplayNameForStudent({
                    studentId,
                    leadId,
                    prev: {
                        name: matchedStudent?.full_name || lead.name,
                        lineUserId: targetLineUserId,
                        status: matchedStudent?.status || 'trial_billed',
                        coachId: matchedStudent?.coach_id || prevCoachId,
                    },
                    next: {
                        name: matchedStudent?.full_name || lead.name,
                        lineUserId: targetLineUserId,
                        status: 'trial_pending',
                        coachId: null,
                        coachName: null,
                    },
                })
            }

            revalidatePath(`/customers/${studentId}`)
        } else if (lead.line_user_id) {
            await syncLineDisplayNameForLead({
                leadId,
                prev: {
                    name: lead.name,
                    lineUserId: lead.line_user_id,
                    status: lead.status,
                    coachId: prevCoachId,
                },
                next: {
                    name: lead.name,
                    lineUserId: lead.line_user_id,
                    status: '募集開始',
                    coachId: null,
                    coachName: null,
                },
            })
        }

        // 4.5. 該当リード/生徒の未実施の体験仮スケジュール（status: 'pending'）を削除
        try {
            const supabaseAdmin = createAdminClient()
            let scheduleQuery = supabaseAdmin
                .from('lesson_schedules')
                .select('id, google_event_id, coach_id')
                .eq('status', 'pending')

            if (studentId) {
                scheduleQuery = scheduleQuery.eq('student_id', studentId)
            } else {
                scheduleQuery = scheduleQuery.ilike('notes', `%${leadId}%`)
            }

            const { data: trialSchedules } = await scheduleQuery

            if (trialSchedules && trialSchedules.length > 0) {
                for (const ts of trialSchedules) {
                    if (ts.google_event_id) {
                        try {
                            const { deleteCalendarEvent, getAdminRefreshToken, getCoachRefreshToken } = await import('@/lib/google-calendar')
                            let token = await getCoachRefreshToken(supabaseAdmin, ts.coach_id)
                            if (!token) token = await getAdminRefreshToken(supabaseAdmin)
                            if (token) {
                                await deleteCalendarEvent(token, ts.google_event_id)
                            }
                        } catch (calErr) {
                            console.error('Failed to delete Google Calendar event on assign cancel:', calErr)
                        }
                    }

                    await supabaseAdmin
                        .from('lesson_schedules')
                        .delete()
                        .eq('id', ts.id)
                }
            }

            revalidatePath('/coach/schedule')
            revalidatePath('/admin/schedule')
        } catch (schedErr) {
            console.error('Failed to delete trial schedule on assign cancel:', schedErr)
        }

        // 5. アサインキャンセルの Google Chat 通知を送信（スレッド返信）
        const targetWebhookIds = await getLeadWebhookIds(supabase, leadId, lead.notification_webhook_id)
        if (targetWebhookIds.length > 0) {
            try {
                const { data: webhooks } = await supabase
                    .from('google_chat_webhooks')
                    .select('webhook_url')
                    .in('id', targetWebhookIds)
                
                if (webhooks && webhooks.length > 0) {
                    const gchatMessage = `❌ *【体験アサイン解除】*
案件のアサインがキャンセル（解除）されました。
ステータスを「募集開始」に戻しました。再度アサインが可能です。

*■ 対象顧客*
・名前： ${lead.name || '未設定'} 様`

                    // 紐づくすべての通知先スペース（スレッド）に送信
                    for (const wh of webhooks) {
                        if (wh.webhook_url) {
                            try {
                                await sendGoogleChatMessage(wh.webhook_url, gchatMessage, `lead_${leadId}`)
                            } catch (singleErr) {
                                console.error('Failed to send cancel notification to space:', singleErr)
                            }
                        }
                    }

                    // 指定のWebhook（追加通知先）への新規送信
                    try {
                        const { data: assignedWebhookConfig } = await supabase
                            .from('app_configs')
                            .select('value')
                            .eq('key', 'lead_assigned_webhook_url')
                            .maybeSingle()

                        if (assignedWebhookConfig?.value) {
                            await sendGoogleChatMessage(assignedWebhookConfig.value, gchatMessage)
                        }
                    } catch (additionalGchatErr) {
                        console.error('Failed to send additional cancel notification:', additionalGchatErr)
                    }
                }
            } catch (gchatErr) {
                console.error('Failed to send cancel notification to Google Chat:', gchatErr)
            }
        }

        revalidatePath('/coach/leads')
        revalidatePath('/admin/leads')
        return { success: true }
    } catch (error: any) {
        console.error('Failed to cancel assignment:', error)
        return { success: false, error: error.message || 'アサイン解除処理に失敗しました' }
    }
}

/**
 * リードの体験料決済URLを取得、またはオンデマンドで生成する
 */
export async function getOrCreateTrialPaymentUrlAction(leadId: string): Promise<{
    success: boolean
    paymentLink?: string
    amount?: number
    scheduleId?: string | null
    studentName?: string
    confirmedDate?: string
    error?: string
}> {
    try {
        const supabaseAdmin = createAdminClient()

        // 1. リード情報の取得
        const { data: lead, error: leadError } = await supabaseAdmin
            .from('leads')
            .select('*')
            .eq('id', leadId)
            .single()

        if (leadError || !lead) {
            return { success: false, error: '案件が見つかりません' }
        }

        // 2. 既存スケジュールの確認
        const { data: existingSchedules } = await supabaseAdmin
            .from('lesson_schedules')
            .select('*')
            .ilike('notes', `%案件ID: ${leadId}%`)
            .order('created_at', { ascending: false })
            .limit(1)

        const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://manager.swim-partners.com'

        if (existingSchedules && existingSchedules.length > 0) {
            const schedule = existingSchedules[0]
            return {
                success: true,
                paymentLink: `${appUrl}/pay/trial/${schedule.id}`,
                amount: schedule.price || 6000,
                scheduleId: schedule.id,
                studentName: lead.name || undefined,
                confirmedDate: lead.confirmed_datetime || undefined
            }
        }

        // 3. アサインコーチの確認
        const coachId = lead.assigned_coach_id
        if (!coachId) {
            return {
                success: false,
                error: '担当コーチがまだアサインされていません。先にコーチをアサインしてください。'
            }
        }

        // 4. 生徒マスタの検索・自動作成（LINE / メール / 電話番号 / 氏名から安全に照合、100件制限撤廃）
        let studentId: string | null = null
        let wasNewStudent = false
        let prevStudentSnapshot: {
            full_name?: string | null
            line_user_id?: string | null
            status?: string | null
            coach_id?: string | null
        } | null = null
        const matchedStudent = await findStudentForLead(supabaseAdmin, lead)
        if (matchedStudent) {
            studentId = matchedStudent.id
            const { data: prevStd } = await supabaseAdmin
                .from('students')
                .select('full_name, line_user_id, status, coach_id')
                .eq('id', studentId)
                .maybeSingle()
            if (prevStd) {
                prevStudentSnapshot = prevStd
            }
        }

        if (!studentId) {
            const { data: newStudent, error: createStudentErr } = await supabaseAdmin
                .from('students')
                .insert({
                    full_name: lead.name || 'お客様',
                    full_name_kana: lead.full_name_kana || null,
                    contact_email: lead.email || null,
                    contact_phone: lead.phone || null,
                    line_user_id: lead.line_user_id || null,
                    gender: lead.gender || null,
                    birth_date: lead.birth_date || null,
                    second_student_name: lead.second_student_name || null,
                    second_student_kana: lead.second_student_kana || null,
                    second_student_gender: lead.second_student_gender || null,
                    second_student_birth_date: lead.second_student_birth_date || null,
                    notes: buildStudentNotesFromApplication(null, {
                        skillLevel: lead.skill_level,
                        concern: lead.concern,
                        area: lead.area,
                        frequency: lead.frequency,
                        availableTimes: lead.available_times,
                        notes: lead.notes,
                    }),
                    status: 'trial_billed',
                    coach_id: coachId
                })
                .select('id')
                .single()

            if (!createStudentErr && newStudent) {
                studentId = newStudent.id
                wasNewStudent = true
            }
        } else {
            // 既存生徒の氏名・フリガナ・連絡先を申し込み情報で確実に更新
            const updatePayload: any = {
                coach_id: coachId,
                status: 'trial_billed'
            }
            if (lead.name && lead.name.trim()) updatePayload.full_name = lead.name.trim()
            if (lead.full_name_kana && lead.full_name_kana.trim()) updatePayload.full_name_kana = lead.full_name_kana.trim()
            if (lead.email && lead.email.trim()) updatePayload.contact_email = lead.email.trim()
            if (lead.phone && lead.phone.trim()) updatePayload.contact_phone = lead.phone.trim()
            if (lead.birth_date) updatePayload.birth_date = lead.birth_date
            if (lead.gender) updatePayload.gender = lead.gender
            if (lead.second_student_name) updatePayload.second_student_name = lead.second_student_name
            if (lead.second_student_kana) updatePayload.second_student_name_kana = lead.second_student_kana
            if (lead.second_student_birth_date) updatePayload.second_student_birth_date = lead.second_student_birth_date
            if (lead.second_student_gender) updatePayload.second_student_gender = lead.second_student_gender

            await supabaseAdmin.from('students').update(updatePayload).eq('id', studentId)
        }

        const effectiveLineUserId = prevStudentSnapshot?.line_user_id || lead.line_user_id || null
        if (studentId && effectiveLineUserId) {
            const resolvedName = (
                (lead.name && lead.name.trim()) ||
                prevStudentSnapshot?.full_name ||
                ''
            ).trim()
            await syncLineDisplayNameForStudent({
                studentId,
                leadId: lead.id,
                prev: wasNewStudent || !prevStudentSnapshot
                    ? null
                    : {
                          name: prevStudentSnapshot.full_name,
                          lineUserId: prevStudentSnapshot.line_user_id,
                          status: prevStudentSnapshot.status,
                          coachId: prevStudentSnapshot.coach_id || null,
                      },
                next: {
                    name: resolvedName,
                    lineUserId: effectiveLineUserId,
                    status: 'trial_billed',
                    coachId,
                },
                explicitNameConfirmed: Boolean(lead.name && lead.name.trim()),
            })
        }

        // 5. 体験レッスンスケジュールを作成
        const confirmedDate = lead.confirmed_datetime || lead.datetime1 || '日時未定'
        const confirmedLocation = lead.confirmed_location || lead.lesson_location || lead.area || ''

        const trialResult = await createTrialScheduleForLead({
            leadId: lead.id,
            coachId: coachId,
            studentId: studentId,
            studentName: lead.name || 'お客様',
            secondStudentName: lead.second_student_name,
            confirmedDate: confirmedDate,
            confirmedLocation: confirmedLocation,
            leadNotes: lead.notes,
            hasSecondStudent: !!lead.second_student_name,
            splitIndividual: true
        })

        if (!trialResult) {
            return { success: false, error: '決済URLの発行に失敗しました' }
        }

        return {
            success: true,
            paymentLink: trialResult.paymentLink,
            amount: trialResult.price,
            scheduleId: trialResult.scheduleId,
            studentName: lead.name || undefined,
            confirmedDate: confirmedDate || undefined
        }
    } catch (error: any) {
        console.error('Failed to get or create trial payment url:', error)
        return { success: false, error: error.message || '体験料決済URLの発行に失敗しました' }
    }
}

/**
 * 案件に対応可能なコーチの選定結果をプレビューする Server Action
 */
export async function previewMatchingCoachesAction(leadId: string) {
    try {
        const { selectMatchingCoachesForLead } = await import('@/lib/coach-matching')
        const supabaseAdmin = createAdminClient()
        const { data: lead } = await supabaseAdmin
            .from('leads')
            .select('*')
            .eq('id', leadId)
            .single()

        if (!lead) return { success: false, error: 'リードが見つかりません' }

        const result = await selectMatchingCoachesForLead(lead, supabaseAdmin)
        return { success: true, result }
    } catch (error: any) {
        return { success: false, error: error.message || 'コーチ選定プレビューに失敗しました' }
    }
}

/**
 * 案件に対応可能なコーチの個別スペースへ手動で一括自動送信する Server Action
 */
export async function dispatchLeadToMatchingCoachesAction(leadId: string) {
    try {
        const { dispatchNewLeadToMatchingCoaches } = await import('@/lib/coach-matching')
        const result = await dispatchNewLeadToMatchingCoaches(leadId)
        revalidatePath('/admin/leads')
        return result
    } catch (error: any) {
        return { success: false, error: error.message || 'コーチ個別スペースへの自動送信に失敗しました' }
    }
}

/**
 * 事務局による案件承認・一斉案内配信 Server Action
 * （マスタ施設からの自動場所補完＋マッチングコーチ個別スペース＋全体スペースへ送信）
 */
export async function approveAndDispatchLeadAction(
    leadId: string,
    customLocation?: string,
    durationMinutes?: 60 | 90
) {
    try {
        const { approveAndDispatchLead } = await import('@/lib/lead-approval')
        const result = await approveAndDispatchLead(leadId, { customLocation, durationMinutes })
        revalidatePath('/admin/leads')
        return result
    } catch (error: any) {
        return {
            success: false,
            sentIndividualCount: 0,
            sentGeneralCount: 0,
            location: '',
            error: error.message || '案件の承認・案内の配信に失敗しました',
        }
    }
}

/**
 * 事務局向け承認確認メッセージ送信先スペース（Webhook ID）の取得
 */
export async function getLeadApprovalWebhookConfigAction() {
    try {
        const supabase = await createClient()
        const { data, error } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_approval_webhook_id')
            .maybeSingle()

        if (error) {
            console.error('Failed to get lead approval webhook config:', error)
            return { success: false, webhookId: null }
        }

        return { success: true, webhookId: data?.value || null }
    } catch (error: any) {
        return { success: false, error: error.message || '設定の取得に失敗しました', webhookId: null }
    }
}

/**
 * 事務局向け承認確認メッセージ送信先スペース（Webhook ID）の保存
 */
export async function saveLeadApprovalWebhookConfigAction(webhookId: string) {
    try {
        const supabaseAdmin = createAdminClient()
        const { error } = await supabaseAdmin
            .from('app_configs')
            .upsert({
                key: 'lead_approval_webhook_id',
                value: webhookId,
                description: '体験レッスン申込時に承認確認・調整リンクを通知するGoogle Chat Webhook ID'
            }, { onConflict: 'key' })

        if (error) throw error

        revalidatePath('/admin/leads')
        return { success: true }
    } catch (error: any) {
        return { success: false, error: error.message || '送信先スペースの保存に失敗しました' }
    }
}

/**
 * 事務局向け承認確認メッセージのテスト送信
 */
export async function testSendLeadApprovalMessageAction(webhookId: string) {
    try {
        const supabase = createAdminClient()
        const { data: webhook, error } = await supabase
            .from('google_chat_webhooks')
            .select('webhook_url, space_name')
            .eq('id', webhookId)
            .single()

        if (error || !webhook?.webhook_url) {
            return { success: false, error: '指定されたスペース（Webhook）が見つかりません' }
        }

        const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://crm.swim-partners.com').trim().replace(/\/$/, '')
        const { buildTrialBookingApprovalGChatCard } = await import('@/lib/trial-booking-gchat-card')
        const testCardsV2 = buildTrialBookingApprovalGChatCard({
            customerName: 'テスト 太郎',
            customerKana: 'テスト タロウ',
            gender: '男性',
            ageText: '30歳',
            station: '渋谷駅',
            autoCandidateLocation: '渋谷区立代々木西原温水プール',
            datetime1: '今週土曜日 10:00〜11:00',
            skillLevel: 'クロールで25m泳げるようになりたい',
            notes: '※女性コーチ希望などの特記事項がここに表示されます',
            approveUrl: `${siteUrl}/admin/leads`,
            adjustUrl: `${siteUrl}/admin/leads`,
            isTest: true,
            testSpaceName: webhook.space_name,
        })

        const { sendGoogleChatMessage } = await import('@/lib/google-chat')
        const sent = await sendGoogleChatMessage(webhook.webhook_url, undefined, undefined, testCardsV2)

        if (!sent) {
            return { success: false, error: 'Google Chatへの送信に失敗しました。Webhook URLが正しいかご確認ください。' }
        }

        return { success: true, spaceName: webhook.space_name }
    } catch (error: any) {
        return { success: false, error: error.message || 'テスト送信中にエラーが発生しました' }
    }
}




