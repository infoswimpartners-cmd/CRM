import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import { getCoachGoogleChatWebhookUrl } from '@/lib/coach-notifications'
import { buildStudentNotesFromApplication } from '@/lib/student-notes'
import { syncLineDisplayNameForStudent } from '@/lib/line-display-name-service'
import { getOfficialLineAccessTokenSync } from '@/lib/line-official-token'
import {
    buildTrialProposalEmailContent,
    buildTrialProposalLineMessages,
} from '@/lib/line-trial-proposal-card'
import {
    formatCustomerFirstDisplayName,
    groupProposalsForCustomer,
    parseProposalAutomationSettings,
    type CustomerVisibleProposalSlot,
    type LeadProposalAutomationSettings,
} from '@/lib/lead-schedule-proposal'
import {
    checkCoachSlotAvailability,
    releaseCoachProposalHolds,
    type ReleasedProposalHold,
} from '@/lib/proposal-availability'
import {
    buildCustomerScheduleSelectUrl,
    resolveProposalAppUrl,
} from '@/lib/proposal-token'

/**
 * 体験日程逆提案・確定共通コアエンジン
 * - 既存の通常アサイン／管理者アサインとの整合維持（残存仮押さえ自動解除）
 * - 提案承認・顧客への統合候補送信（LINE Flex + 履歴保存 / メールフォールバック）
 * - お客様ワンタップ選択／管理者代理確定時の原子的排他確定＆既存連動パイプライン実行
 */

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

function parseConfirmedDateTimeToIso(dateTimeStr: string): { start: string; end: string } {
    const pad = (n: number) => String(n).padStart(2, '0')
    const now = new Date()
    let parsedStartISO: string | null = null
    let parsedEndISO: string | null = null

    if (dateTimeStr) {
        const fullMatch = dateTimeStr.match(
            /(\d{4})[年\/\-](\d{1,2})[月\/\-](\d{1,2})[日\s]*\s*(\d{1,2}):(\d{2})/
        )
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
            const noYearMatch = dateTimeStr.match(
                /(\d{1,2})[月\/\-](\d{1,2})[日\s]*\s*(\d{1,2}):(\d{2})/
            )
            if (noYearMatch) {
                startMonth = parseInt(noYearMatch[1], 10)
                startDay = parseInt(noYearMatch[2], 10)
                startHour = parseInt(noYearMatch[3], 10)
                startMin = parseInt(noYearMatch[4], 10)
                foundStart = true
            }
        }

        if (foundStart) {
            const startDate = new Date(
                `${startYear}-${pad(startMonth)}-${pad(startDay)}T${pad(startHour)}:${pad(startMin)}:00+09:00`
            )
            if (!isNaN(startDate.getTime())) {
                parsedStartISO = startDate.toISOString()
                const endMatch = dateTimeStr.match(/[〜\-\~]\s*(\d{1,2}):(\d{2})/)
                if (endMatch) {
                    const endHour = parseInt(endMatch[1], 10)
                    const endMin = parseInt(endMatch[2], 10)
                    const endDate = new Date(
                        `${startYear}-${pad(startMonth)}-${pad(startDay)}T${pad(endHour)}:${pad(endMin)}:00+09:00`
                    )
                    if (!isNaN(endDate.getTime()) && endDate > startDate) {
                        parsedEndISO = endDate.toISOString()
                    }
                }
                if (!parsedEndISO) {
                    parsedEndISO = new Date(startDate.getTime() + 60 * 60 * 1000).toISOString()
                }
            }
        }
    }

    if (!parsedStartISO) {
        const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000)
        const dStr = tomorrow.toISOString().split('T')[0]
        const fallbackStart = new Date(`${dStr}T10:00:00+09:00`)
        parsedStartISO = fallbackStart.toISOString()
        parsedEndISO = new Date(fallbackStart.getTime() + 60 * 60 * 1000).toISOString()
    }

    return {
        start: parsedStartISO,
        end: parsedEndISO || new Date(new Date(parsedStartISO).getTime() + 60 * 60 * 1000).toISOString(),
    }
}

/**
 * 事務局の承認通知先 Google Chat Webhook URL を解決する
 */
export async function resolveAdminApprovalWebhookUrl(
    supabaseAdmin: ReturnType<typeof createAdminClient>
): Promise<string | null> {
    try {
        const { data: approvalConfig } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_approval_webhook_id')
            .maybeSingle()

        if (approvalConfig?.value) {
            const { data: targetWebhook } = await supabaseAdmin
                .from('google_chat_webhooks')
                .select('webhook_url')
                .eq('id', approvalConfig.value)
                .maybeSingle()
            if (targetWebhook?.webhook_url) return targetWebhook.webhook_url
        }

        const { data: adminTrigger } = await supabaseAdmin
            .from('email_triggers')
            .select('google_chat_webhook_url, google_chat_enabled')
            .eq('id', 'line_schedule_detected')
            .maybeSingle()

        if (
            adminTrigger &&
            adminTrigger.google_chat_enabled !== false &&
            adminTrigger.google_chat_webhook_url
        ) {
            return adminTrigger.google_chat_webhook_url
        }

        const { data: defaultWebhook } = await supabaseAdmin
            .from('google_chat_webhooks')
            .select('webhook_url')
            .or('space_name.ilike.%公式ライン%,space_name.ilike.%日程調整%')
            .eq('active', true)
            .limit(1)
            .maybeSingle()

        if (defaultWebhook?.webhook_url) return defaultWebhook.webhook_url
    } catch (err) {
        console.error('[resolveAdminApprovalWebhookUrl] Error:', err)
    }

    return process.env.GOOGLE_CHAT_WEBHOOK_URL || null
}

/**
 * 日程逆提案の自動化設定を app_configs から取得する
 */
export async function getLeadProposalAutomationSettings(
    supabaseAdmin?: ReturnType<typeof createAdminClient>
): Promise<LeadProposalAutomationSettings> {
    const client = supabaseAdmin || createAdminClient()
    try {
        const { data } = await client
            .from('app_configs')
            .select('key, value')
            .in('key', [
                'lead_proposal_auto_send_enabled',
                'lead_proposal_batch_delay_minutes',
                'lead_proposal_ttl_hours',
                'lead_proposal_reminder_hours',
                'lead_proposal_no_offer_escalate_hours',
            ])
        return parseProposalAutomationSettings(
            (data || []) as Array<{ key: string; value: string | null }>
        )
    } catch {
        return parseProposalAutomationSettings([])
    }
}

/**
 * 提案イベント監査ログを記録する（テーブル未移行でも処理本体を止めない）
 */
export async function recordLeadProposalEvent(params: {
    supabaseAdmin?: ReturnType<typeof createAdminClient>
    leadId: string
    proposalId?: string | null
    actorType: 'coach' | 'customer' | 'admin' | 'system'
    actorId?: string | null
    eventType: string
    payload?: Record<string, unknown>
}): Promise<void> {
    try {
        const client = params.supabaseAdmin || createAdminClient()
        await client.from('lead_proposal_events').insert({
            lead_id: params.leadId,
            proposal_id: params.proposalId || null,
            actor_type: params.actorType,
            actor_id: params.actorId || null,
            event_type: params.eventType,
            payload: params.payload || {},
        })
    } catch (err) {
        console.warn('[recordLeadProposalEvent] Non-blocking log error:', err)
    }
}

/**
 * 既存の通常アサイン／管理者アサインで案件が確定した際、
 * 同一案件に紐づく未確定の日程提案枠を一括クローズし、
 * 仮押さえGoogleカレンダー削除＋他コーチへ自動解除通知を送る。
 */
export async function closePendingProposalsOnExternalAssign(params: {
    supabaseAdmin?: ReturnType<typeof createAdminClient>
    leadId: string
    leadName: string
    assignedCoachId: string
    reasonLabel?: string
}): Promise<void> {
    const supabaseAdmin = params.supabaseAdmin || createAdminClient()
    try {
        const { data: activeProposals, error } = await supabaseAdmin
            .from('lead_schedule_proposals')
            .select('id, coach_id, calendar_hold_event_id, formatted_datetime, location')
            .eq('lead_id', params.leadId)
            .in('status', ['pending_admin', 'open'])

        if (error) {
            // マイグレーション未適用環境でも既存アサイン処理を止めない
            return
        }

        // proposal_status を confirmed に同期（カラム未追加環境は無視）
        await supabaseAdmin
            .from('leads')
            .update({ proposal_status: 'confirmed' })
            .eq('id', params.leadId)

        if (!activeProposals || activeProposals.length === 0) {
            return
        }

        const ids = activeProposals.map((p: { id: string }) => p.id)
        await supabaseAdmin
            .from('lead_schedule_proposals')
            .update({
                status: 'closed',
                closed_reason: 'lead_assigned_directly',
            })
            .in('id', ids)

        const holds: ReleasedProposalHold[] = activeProposals.map((p: any) => ({
            proposal_id: p.id,
            coach_id: p.coach_id,
            calendar_hold_event_id: p.calendar_hold_event_id || null,
            formatted_datetime: p.formatted_datetime,
            location: p.location,
        }))

        await releaseCoachProposalHolds({
            leadId: params.leadId,
            leadDisplayName: params.leadName || 'お客様',
            reasonLabel:
                params.reasonLabel || '他日程（またはお客様希望日）にて担当が確定いたしました。',
            holds,
            winnerCoachId: params.assignedCoachId,
            supabaseAdmin,
        })

        await recordLeadProposalEvent({
            supabaseAdmin,
            leadId: params.leadId,
            actorType: 'system',
            eventType: 'released_other_coaches',
            payload: {
                reason: 'lead_assigned_directly',
                closed_count: ids.length,
            },
        })
    } catch (err) {
        console.warn('[closePendingProposalsOnExternalAssign] Non-blocking warning:', err)
    }
}

/**
 * コーチから新しい日程提案が登録された際、管理者（事務局Google Chat）へ
 * 品質ゲート確認＆1タップ送信用の通知カードを送る
 */
export async function notifyAdminOfNewScheduleProposals(params: {
    supabaseAdmin?: ReturnType<typeof createAdminClient>
    lead: {
        id: string
        name?: string | null
        area?: string | null
        datetime1?: string | null
        notes?: string | null
        proposal_round?: number | null
    }
    coachName: string
    slots: Array<{
        formattedDatetime: string
        location: string
        isLocationProposal?: boolean
        expiresAtLabel: string
    }>
    requiresAdminApproval: boolean
    batchDelayMinutes?: number
    siteUrl?: string
}): Promise<boolean> {
    try {
        const supabaseAdmin = params.supabaseAdmin || createAdminClient()
        const webhookUrl = await resolveAdminApprovalWebhookUrl(supabaseAdmin)
        if (!webhookUrl) return false

        const appUrl = resolveProposalAppUrl(params.siteUrl)
        const adminUrl = `${appUrl}/admin/leads?proposal_lead=${encodeURIComponent(params.lead.id)}`
        const slotLines = params.slots
            .map(
                (s, i) =>
                    `候補${i + 1}: ${s.formattedDatetime} / ${s.location}${s.isLocationProposal ? '（会場提案）' : ''}（期限: ${s.expiresAtLabel}）`
            )
            .join('\n')

        const headerTitle = params.requiresAdminApproval
            ? '📅 コーチから日程提案（確認・1タップ送信待ち）'
            : '📅 コーチから日程提案（自動集約送信予定）'

        const statusGuide = params.requiresAdminApproval
            ? '管理画面でコーチ・会場との相性を確認し、「お客様へ送信」を1タップしてください。'
            : `自動送信モードのため、約${params.batchDelayMinutes || 15}分後に他コーチ分とまとめてお客様へ送信されます（管理画面から即時送信・停止も可能です）。`

        const cardsV2 = [
            {
                cardId: `lead-proposal-new-${params.lead.id}-${Date.now()}`,
                card: {
                    header: {
                        title: headerTitle,
                        subtitle: `${params.lead.name || 'お客様'} 様 ｜ 提案コーチ：${params.coachName}`,
                    },
                    sections: [
                        {
                            header: '提案された候補枠',
                            widgets: [
                                {
                                    decoratedText: {
                                        topLabel: '担当立候補コーチ',
                                        text: `${params.coachName} コーチ`,
                                    },
                                },
                                {
                                    decoratedText: {
                                        topLabel: '提案日時・会場',
                                        text: slotLines,
                                        wrapText: true,
                                    },
                                },
                                {
                                    decoratedText: {
                                        topLabel: 'お客様の元希望条件',
                                        text: `エリア：${params.lead.area || '未設定'} / 第1希望：${params.lead.datetime1 || '未定'}`,
                                        wrapText: true,
                                    },
                                },
                                {
                                    textParagraph: {
                                        text: statusGuide,
                                    },
                                },
                            ],
                        },
                        {
                            widgets: [
                                {
                                    buttonList: {
                                        buttons: [
                                            {
                                                text: params.requiresAdminApproval
                                                    ? '✅ 確認してお客様へ送信'
                                                    : '🔍 提案一覧を確認・即時送信',
                                                onClick: {
                                                    openLink: { url: adminUrl },
                                                },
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

        return await sendGoogleChatMessage(webhookUrl, undefined, undefined, cardsV2)
    } catch (err) {
        console.error('[notifyAdminOfNewScheduleProposals] Error:', err)
        return false
    }
}

/**
 * お客様へ日程候補を送信する共通エンジン
 * （管理者の1タップ承認送信 / 自動送信モードのCron集約 / リマインドで共通利用）
 */
export async function dispatchProposalsToCustomerCore(params: {
    leadId: string
    /** 承認・送信対象とする proposal ID 配列（省略時は該当リードの全 open 枠） */
    proposalIds?: string[]
    /** 事務局が添える任意の個別挨拶文 */
    adminMessage?: string | null
    isReminder?: boolean
    actorType: 'admin' | 'system'
    actorId?: string | null
    siteUrl?: string
    supabaseAdmin?: ReturnType<typeof createAdminClient>
}): Promise<{
    success: boolean
    sentVia: 'line' | 'email' | 'none'
    sentSlotCount: number
    selectUrl?: string
    error?: string
}> {
    const supabaseAdmin = params.supabaseAdmin || createAdminClient()

    const { data: lead, error: leadErr } = await supabaseAdmin
        .from('leads')
        .select('*')
        .eq('id', params.leadId)
        .single()

    if (leadErr || !lead) {
        return { success: false, sentVia: 'none', sentSlotCount: 0, error: '対象案件が見つかりません' }
    }

    if (lead.assigned_coach_id || lead.status === '体験確定') {
        return {
            success: false,
            sentVia: 'none',
            sentSlotCount: 0,
            error: 'この案件はすでに担当コーチ・日程が確定しています',
        }
    }

    const nowIso = new Date().toISOString()

    // 1. 管理者承認で特定IDが指定された場合、選択された pending_admin 枠を open に昇格
    if (params.proposalIds && params.proposalIds.length > 0 && !params.isReminder) {
        await supabaseAdmin
            .from('lead_schedule_proposals')
            .update({
                status: 'open',
                notified_to_customer_at: nowIso,
            })
            .eq('lead_id', params.leadId)
            .in('id', params.proposalIds)
            .in('status', ['pending_admin', 'open'])
    }

    // 2. 有効な open 枠を取得
    let query = supabaseAdmin
        .from('lead_schedule_proposals')
        .select('*')
        .eq('lead_id', params.leadId)
        .eq('status', 'open')
        .gt('expires_at', nowIso)
        .order('start_time', { ascending: true })

    if (params.proposalIds && params.proposalIds.length > 0 && !params.isReminder) {
        query = query.in('id', params.proposalIds)
    }

    const { data: rawSlots, error: slotsErr } = await query
    if (slotsErr || !rawSlots || rawSlots.length === 0) {
        return {
            success: false,
            sentVia: 'none',
            sentSlotCount: 0,
            error: 'お客様へ送信可能な有効な候補枠がありません',
        }
    }

    const groupedSlots: CustomerVisibleProposalSlot[] = groupProposalsForCustomer(
        rawSlots as Array<{
            id: string
            coach_id: string
            start_time: string
            end_time: string
            duration_minutes: number
            formatted_datetime: string
            location: string
            is_location_proposal?: boolean | null
            location_proposal_note?: string | null
            split_individual?: boolean | null
            preset_tags?: string[] | null
            expires_at: string
        }>
    )

    if (groupedSlots.length === 0) {
        return {
            success: false,
            sentVia: 'none',
            sentSlotCount: 0,
            error: '有効期限内の候補枠が見つかりませんでした',
        }
    }

    const roundNo = typeof lead.proposal_round === 'number' && lead.proposal_round >= 1 ? lead.proposal_round : 1
    const selectUrl = buildCustomerScheduleSelectUrl(lead.id, roundNo, params.siteUrl)

    // 3. 顧客の LINE User ID / メールアドレスを解決（既存生徒レコードからも補完）
    let targetLineUserId: string | null = lead.line_user_id || null
    let targetEmail: string | null = lead.email || null
    let matchedStudentId: string | null = null

    if (!targetLineUserId || !targetEmail) {
        const matchedStudent = await findStudentForLeadCore(supabaseAdmin, lead)
        if (matchedStudent) {
            matchedStudentId = matchedStudent.id
            if (!targetLineUserId && matchedStudent.line_user_id) {
                targetLineUserId = matchedStudent.line_user_id
            }
            if (!targetEmail && matchedStudent.contact_email) {
                targetEmail = matchedStudent.contact_email
            }
        }
    }

    const resolvedAdminMessage =
        params.adminMessage !== undefined
            ? params.adminMessage
            : lead.proposal_admin_message || null

    let sentVia: 'line' | 'email' | 'none' = 'none'

    // 4. 公式LINE Flexカード送信を最優先で試行
    if (targetLineUserId && lead.send_customer_notification !== false) {
        try {
            const token = getOfficialLineAccessTokenSync()
            const { messages, historyText } = buildTrialProposalLineMessages({
                customerName: lead.name || 'お客様',
                requestedArea: lead.area,
                requestedDate1: lead.datetime1,
                slots: groupedSlots,
                selectUrl,
                adminMessage: resolvedAdminMessage,
                isReminder: Boolean(params.isReminder),
            })

            const { lineService } = await import('@/lib/line')
            const ok = await lineService.pushMessages(targetLineUserId, messages, token)
            if (ok) {
                sentVia = 'line'
                try {
                    const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                    await recordLineChatMessage({
                        lineUserId: targetLineUserId,
                        studentId: matchedStudentId,
                        displayName: lead.name || 'お客様',
                        direction: 'outbound',
                        senderType: 'system_auto',
                        messageType: 'direct_chat',
                        messageText: historyText,
                        senderLabel: params.isReminder
                            ? '体験日程候補の再確認'
                            : '体験レッスン日程のご提案',
                        status: 'sent',
                        metadata: {
                            lead_id: lead.id,
                            round_no: roundNo,
                            slot_count: groupedSlots.length,
                            source: params.isReminder
                                ? 'trial_proposal_reminder_card'
                                : 'trial_proposal_card',
                        },
                    })
                } catch (logErr) {
                    console.error('[dispatchProposalsToCustomerCore] Chat log error:', logErr)
                }
            }
        } catch (lineErr) {
            console.error('[dispatchProposalsToCustomerCore] LINE send error:', lineErr)
        }
    }

    // 5. LINE未連携またはLINE送信失敗時は自動でメールへフォールバック送信
    if (sentVia === 'none' && targetEmail && lead.send_customer_notification !== false) {
        try {
            const { emailService } = await import('@/lib/email')
            const { subject, text } = buildTrialProposalEmailContent({
                customerName: lead.name || 'お客様',
                requestedArea: lead.area,
                requestedDate1: lead.datetime1,
                slots: groupedSlots,
                selectUrl,
                adminMessage: resolvedAdminMessage,
                isReminder: Boolean(params.isReminder),
            })
            const mailOk = await emailService.sendEmail({
                to: targetEmail,
                subject,
                text,
            })
            if (mailOk) {
                sentVia = 'email'
            }
        } catch (mailErr) {
            console.error('[dispatchProposalsToCustomerCore] Email send error:', mailErr)
        }
    }

    if (sentVia === 'none') {
        return {
            success: false,
            sentVia: 'none',
            sentSlotCount: 0,
            error: 'お客様のLINEおよびメールアドレスへの送信ができませんでした（連絡先未登録または送信エラー）',
        }
    }

    // 6. リード＆提案枠の送信済みタイムスタンプを更新
    const sentProposalIds = rawSlots.map((s: { id: string }) => s.id)
    await supabaseAdmin
        .from('lead_schedule_proposals')
        .update({ notified_to_customer_at: nowIso })
        .in('id', sentProposalIds)

    const leadUpdatePayload: Record<string, any> = {
        proposal_status: 'sent_to_customer',
        proposal_notify_after: null,
    }
    if (params.isReminder) {
        leadUpdatePayload.proposal_reminder_sent_at = nowIso
    } else {
        leadUpdatePayload.proposal_last_sent_at = nowIso
        leadUpdatePayload.proposal_reminder_sent_at = null
        leadUpdatePayload.proposal_customer_replied_at = null
        if (params.adminMessage !== undefined) {
            leadUpdatePayload.proposal_admin_message = params.adminMessage || null
        }
    }

    await supabaseAdmin.from('leads').update(leadUpdatePayload).eq('id', lead.id)

    await recordLeadProposalEvent({
        supabaseAdmin,
        leadId: lead.id,
        actorType: params.actorType,
        actorId: params.actorId || null,
        eventType: params.isReminder ? 'reminded_customer' : 'sent_to_customer',
        payload: {
            sent_via: sentVia,
            slot_count: groupedSlots.length,
            proposal_ids: sentProposalIds,
            round_no: roundNo,
        },
    })

    return {
        success: true,
        sentVia,
        sentSlotCount: groupedSlots.length,
        selectUrl,
    }
}

async function findStudentForLeadCore(
    supabaseAdmin: ReturnType<typeof createAdminClient>,
    lead: {
        line_user_id?: string | null
        email?: string | null
        phone?: string | null
        name?: string | null
    }
): Promise<{
    id: string
    contact_email: string | null
    full_name?: string | null
    line_user_id?: string | null
    stripe_customer_id?: string | null
} | null> {
    if (lead.line_user_id) {
        const { data: studentsByLine } = await supabaseAdmin
            .from('students')
            .select('id, contact_email, stripe_customer_id, full_name, line_user_id, status')
            .eq('line_user_id', lead.line_user_id)
            .order('created_at', { ascending: false })
        if (studentsByLine && studentsByLine.length > 0) {
            const matchStd =
                studentsByLine.find((s: any) => s.status === 'friend_only') || studentsByLine[0]
            return matchStd
        }
    }

    if (lead.email && lead.email.trim()) {
        const { data: stdByEmail } = await supabaseAdmin
            .from('students')
            .select('id, contact_email, stripe_customer_id, full_name, line_user_id')
            .ilike('contact_email', lead.email.trim())
            .maybeSingle()
        if (stdByEmail) return stdByEmail
    }

    if (lead.phone) {
        const cleanPhone = lead.phone.replace(/[\s\-]/g, '').trim()
        if (cleanPhone) {
            const { data: allPhoneStudents } = await supabaseAdmin
                .from('students')
                .select('id, contact_email, stripe_customer_id, full_name, line_user_id, contact_phone')
                .not('contact_phone', 'is', null)
                .limit(5000)
            const matchPhone = allPhoneStudents?.find(
                (s: any) => (s.contact_phone || '').replace(/[\s\-]/g, '').trim() === cleanPhone
            )
            if (matchPhone) return matchPhone
        }
    }

    if (lead.name) {
        const cleanLeadName = lead.name.replace(/[\s　]+/g, '').trim()
        if (cleanLeadName) {
            const { data: stdByName } = await supabaseAdmin
                .from('students')
                .select('id, contact_email, stripe_customer_id, full_name, line_user_id')
                .ilike('full_name', `%${cleanLeadName}%`)
                .limit(50)
            const matchStd = stdByName?.find(
                (s: any) => (s.full_name || '').replace(/[\s　]+/g, '').trim() === cleanLeadName
            )
            if (matchStd) return matchStd
        }
    }

    return null
}

export interface AcceptProposalCoreResult {
    success: boolean
    errorCode?:
        | 'LEAD_NOT_FOUND'
        | 'ALREADY_ASSIGNED'
        | 'PROPOSAL_NOT_FOUND'
        | 'PROPOSAL_UNAVAILABLE'
        | 'PROPOSAL_EXPIRED'
        | 'COACH_SCHEDULE_CONFLICT'
        | 'INTERNAL_ERROR'
    error?: string
    confirmed?: {
        leadId: string
        coachId: string
        coachName: string
        coachLineUrl: string | null
        confirmedDate: string
        confirmedLocation: string
        amountStr: string
        paymentLink: string
        guideUrl: string
    }
}

/**
 * お客様の候補選択（または管理者の1クリック代理確定）を実行する原子的確定コア
 * 1. 直前の空き重複チェック（lesson_schedules + Google Calendar）
 * 2. Postgres RPC accept_lead_schedule_proposal による排他ロック＆原子的更新
 * 3. 当選・落選のGoogleカレンダー仮押さえ自動削除＆落選コーチ自動通知
 * 4. 既存確定パイプライン（生徒マスタ・Stripe顧客・体験スケジュール・Googleカレンダー本登録・LINE確定カード・メール・Google Chat通知）
 */
export async function acceptLeadScheduleProposalCore(params: {
    leadId: string
    proposalId: string
    /** 管理者代理確定時は pending_admin 枠からの直接確定も許可 */
    allowPendingAdmin?: boolean
    actorType: 'customer' | 'admin'
    actorId?: string | null
    skipCoachConflictCheck?: boolean
    supabaseAdmin?: ReturnType<typeof createAdminClient>
}): Promise<AcceptProposalCoreResult> {
    const supabaseAdmin = params.supabaseAdmin || createAdminClient()

    try {
        // 0. 対象提案枠とリードの事前読み込み（空きチェック用）
        const [leadRes, propRes] = await Promise.all([
            supabaseAdmin.from('leads').select('*').eq('id', params.leadId).maybeSingle(),
            supabaseAdmin
                .from('lead_schedule_proposals')
                .select('*')
                .eq('id', params.proposalId)
                .eq('lead_id', params.leadId)
                .maybeSingle(),
        ])

        const lead = leadRes.data
        const proposal = propRes.data

        if (!lead) {
            return {
                success: false,
                errorCode: 'LEAD_NOT_FOUND',
                error: '対象の体験申込情報が見つかりませんでした。',
            }
        }
        if (lead.assigned_coach_id || lead.status === '体験確定') {
            return {
                success: false,
                errorCode: 'ALREADY_ASSIGNED',
                error: 'この体験レッスンはすでに日程が確定しています。',
            }
        }
        if (!proposal) {
            return {
                success: false,
                errorCode: 'PROPOSAL_NOT_FOUND',
                error: '選択された候補日程が見つかりませんでした。',
            }
        }

        // 1. 確定直前のリアルタイム空きチェック（ダブルブッキング事故を防止）
        if (!params.skipCoachConflictCheck && proposal.status === 'open') {
            const avail = await checkCoachSlotAvailability({
                coachId: proposal.coach_id,
                startTimeIso: proposal.start_time,
                endTimeIso: proposal.end_time,
                excludeProposalId: proposal.id,
                excludeLeadId: lead.id,
                supabaseAdmin,
            })

            if (!avail.available) {
                // 直前に埋まっていた枠は自動撤回し、コーチへ通知
                await supabaseAdmin
                    .from('lead_schedule_proposals')
                    .update({
                        status: 'withdrawn',
                        closed_reason: 'coach_schedule_conflict',
                    })
                    .eq('id', proposal.id)

                await releaseCoachProposalHolds({
                    leadId: lead.id,
                    leadDisplayName: formatCustomerFirstDisplayName(lead.name),
                    reasonLabel:
                        'お客様が選択された直前に別予定との重複が検知されたため、該当の仮押さえ枠を自動取り下げいたしました。',
                    holds: [
                        {
                            proposal_id: proposal.id,
                            coach_id: proposal.coach_id,
                            calendar_hold_event_id: proposal.calendar_hold_event_id || null,
                            formatted_datetime: proposal.formatted_datetime,
                            location: proposal.location,
                        },
                    ],
                    supabaseAdmin,
                })

                await recordLeadProposalEvent({
                    supabaseAdmin,
                    leadId: lead.id,
                    proposalId: proposal.id,
                    actorType: 'system',
                    eventType: 'conflict_auto_withdrawn',
                    payload: { hard_conflicts: avail.hardConflicts },
                })

                return {
                    success: false,
                    errorCode: 'COACH_SCHEDULE_CONFLICT',
                    error: '申し訳ございません。直前にこちらの日程枠が埋まってしまいました。お手数ですが、他の候補日程をお選びいただくか別の日程をご希望ください。',
                }
            }
        }

        // 2. Postgres RPC で排他ロック＆原子的確定
        const { data: rpcRows, error: rpcErr } = await supabaseAdmin.rpc(
            'accept_lead_schedule_proposal',
            {
                p_lead_id: params.leadId,
                p_proposal_id: params.proposalId,
                p_allow_pending_admin: Boolean(params.allowPendingAdmin),
            }
        )

        if (rpcErr) {
            console.error('[acceptLeadScheduleProposalCore] RPC error:', rpcErr)
            return {
                success: false,
                errorCode: 'INTERNAL_ERROR',
                error: '日程確定の処理中にエラーが発生しました。時間をおいて再度お試しください。',
            }
        }

        const rpcRow = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows
        if (!rpcRow || !rpcRow.accepted) {
            const code = (rpcRow?.error_code || 'INTERNAL_ERROR') as AcceptProposalCoreResult['errorCode']
            const errorMessages: Record<string, string> = {
                LEAD_NOT_FOUND: '対象の体験申込情報が見つかりませんでした。',
                ALREADY_ASSIGNED: 'この体験レッスンはすでに日程が確定しています。',
                PROPOSAL_NOT_FOUND: '選択された候補日程が見つかりませんでした。',
                PROPOSAL_UNAVAILABLE: 'この候補日程は現在選択できません。他の候補をお選びください。',
                PROPOSAL_EXPIRED: 'この候補日程の回答期限を過ぎています。他の候補をお選びいただくか別日程をご希望ください。',
            }
            return {
                success: false,
                errorCode: code,
                error: errorMessages[code || ''] || '日程を確定できませんでした。',
            }
        }

        const targetCoachId: string = rpcRow.coach_id
        const confirmedDate: string = rpcRow.formatted_datetime
        const confirmedLocation: string = rpcRow.location
        const isLocationProposal = Boolean(rpcRow.is_location_proposal)
        const locationProposalNote: string | null = rpcRow.location_proposal_note || null
        const splitIndividual = rpcRow.split_individual !== false
        const acceptedHoldEventId: string | null = rpcRow.accepted_calendar_hold_event_id || null
        const releasedHolds: ReleasedProposalHold[] = Array.isArray(rpcRow.released_holds)
            ? rpcRow.released_holds
            : []

        // 3. 担当コーチのプロフィール取得
        const { data: targetCoach } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, line_friend_url, email')
            .eq('id', targetCoachId)
            .single()

        const coachName = targetCoach?.full_name || '担当コーチ'
        const coachLineUrl = targetCoach?.line_friend_url || null

        // 4. 仮押さえカレンダー削除（当選分＋落選分）＆落選コーチ自動通知
        await releaseCoachProposalHolds({
            leadId: lead.id,
            leadDisplayName: formatCustomerFirstDisplayName(lead.name),
            reasonLabel: '別の日程枠でお客様のご予約が確定いたしました。',
            holds: releasedHolds,
            winnerCoachId: targetCoachId,
            winnerCalendarHoldEventId: acceptedHoldEventId,
            supabaseAdmin,
        })

        // 会場提案時の備考追記
        let updatedLeadNotes: string | null = lead.notes || null
        if (isLocationProposal) {
            const proposalRecord = `【コーチ提案会場】${confirmedLocation}${locationProposalNote ? `（${locationProposalNote}）` : ''}`
            if (!updatedLeadNotes || !updatedLeadNotes.includes(proposalRecord)) {
                updatedLeadNotes = updatedLeadNotes
                    ? `${updatedLeadNotes}\n${proposalRecord}`
                    : proposalRecord
                await supabaseAdmin
                    .from('leads')
                    .update({ notes: updatedLeadNotes })
                    .eq('id', lead.id)
            }
        }

        // 5. 生徒マスタ照合・作成・Stripe顧客・student_coaches・LINE表示名同期
        let studentId: string | null = null
        let studentEmail: string | null = lead.email || null
        let resolvedStudentLineUserId: string | null = lead.line_user_id || null
        let wasNewStudent = false

        const matchedStudent = await findStudentForLeadCore(supabaseAdmin, lead)
        if (matchedStudent) {
            studentId = matchedStudent.id
            if (matchedStudent.contact_email) studentEmail = matchedStudent.contact_email
            if (!resolvedStudentLineUserId && matchedStudent.line_user_id) {
                resolvedStudentLineUserId = matchedStudent.line_user_id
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
                        notes: updatedLeadNotes,
                    }),
                    status: 'trial_billed',
                    coach_id: targetCoachId,
                })
                .select('id, contact_email, full_name')
                .single()

            if (!createStudentErr && newStudent) {
                studentId = newStudent.id
                wasNewStudent = true
                if (newStudent.contact_email) studentEmail = newStudent.contact_email
            }
        }

        if (studentId) {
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
                    .eq('id', lead.id)
            }

            let stripeCustomerId = currentStd?.stripe_customer_id
            if (!stripeCustomerId) {
                try {
                    const { stripe } = await import('@/lib/stripe')
                    const targetEmail = (lead.email || currentStd?.contact_email || '').trim()
                    if (targetEmail) {
                        const existingCustomers = await stripe.customers.list({
                            email: targetEmail,
                            limit: 1,
                        })
                        if (existingCustomers.data && existingCustomers.data.length > 0) {
                            stripeCustomerId = existingCustomers.data[0].id
                        }
                    }
                    if (!stripeCustomerId) {
                        const customer = await stripe.customers.create({
                            email: targetEmail || undefined,
                            name: lead.name || currentStd?.full_name || undefined,
                            metadata: { studentId },
                        })
                        stripeCustomerId = customer.id
                    }
                } catch (stripeErr) {
                    console.error('[acceptLeadScheduleProposalCore] Stripe customer error:', stripeErr)
                }
            }

            const updatePayload: Record<string, any> = {
                coach_id: targetCoachId,
                status: 'trial_billed',
                stripe_customer_id: stripeCustomerId || null,
                notes: buildStudentNotesFromApplication(currentStd?.notes, {
                    skillLevel: lead.skill_level,
                    concern: lead.concern,
                    area: lead.area,
                    frequency: lead.frequency,
                    availableTimes: lead.available_times,
                    notes: updatedLeadNotes,
                }),
            }
            if (lead.name?.trim()) updatePayload.full_name = lead.name.trim()
            if (lead.full_name_kana?.trim()) updatePayload.full_name_kana = lead.full_name_kana.trim()
            if (lead.email?.trim()) updatePayload.contact_email = lead.email.trim()
            if (lead.phone?.trim()) updatePayload.contact_phone = lead.phone.trim()
            if (lead.birth_date) updatePayload.birth_date = lead.birth_date
            if (lead.gender) updatePayload.gender = lead.gender
            if (lead.second_student_name) updatePayload.second_student_name = lead.second_student_name
            if (lead.second_student_kana) updatePayload.second_student_name_kana = lead.second_student_kana
            if (lead.second_student_birth_date) {
                updatePayload.second_student_birth_date = lead.second_student_birth_date
            }
            if (lead.second_student_gender) {
                updatePayload.second_student_gender = lead.second_student_gender
            }

            await supabaseAdmin.from('students').update(updatePayload).eq('id', studentId)

            await supabaseAdmin
                .from('student_coaches')
                .upsert(
                    { student_id: studentId, coach_id: targetCoachId, role: 'main' },
                    { onConflict: 'student_id,coach_id' }
                )

            if (resolvedStudentLineUserId) {
                const resolvedStudentName = (
                    updatePayload.full_name ||
                    currentStd?.full_name ||
                    lead.name ||
                    ''
                ).trim()
                await syncLineDisplayNameForStudent({
                    studentId,
                    leadId: lead.id,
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
                        coachId: targetCoachId,
                        coachName,
                    },
                    explicitNameConfirmed: Boolean(lead.name && lead.name.trim()),
                }).catch((e) =>
                    console.warn('[acceptLeadScheduleProposalCore] Display name sync warning:', e)
                )
            }
        }

        // 6. 体験スケジュール作成 ＆ Googleカレンダー本登録
        const appUrl = resolveProposalAppUrl()
        const guideUrl = `${appUrl}/for-firsttime`

        const trialSchedule = await createTrialScheduleCore({
            supabaseAdmin,
            leadId: lead.id,
            coachId: targetCoachId,
            coachName,
            studentId,
            studentName: lead.name || 'お客様',
            secondStudentName: lead.second_student_name,
            confirmedDate,
            confirmedLocation,
            leadNotes: updatedLeadNotes,
            hasSecondStudent: Boolean(lead.second_student_name),
            splitIndividual,
            startIso: proposal.start_time,
            endIso: proposal.end_time,
        })

        const paymentLink = trialSchedule?.paymentLink || ''
        const amountStr = trialSchedule?.price ? trialSchedule.price.toLocaleString() : '6,000'

        // 7. 外部通知を並列実行（顧客LINE・顧客メール・管理者通知・担当コーチ確定通知）
        const notificationTasks: Promise<unknown>[] = []

        // 7.1 顧客LINE Flex確定カード
        const targetLineUserId = lead.line_user_id || resolvedStudentLineUserId
        if (targetLineUserId && lead.send_customer_notification !== false) {
            notificationTasks.push(
                (async () => {
                    const token = getOfficialLineAccessTokenSync()
                    let secondStudentSummary: string | null = null
                    if (lead.second_student_name) {
                        const secondAge = calculateAge(lead.second_student_birth_date)
                        const secondAgeStr = secondAge !== null ? `${secondAge}歳` : '未設定'
                        secondStudentSummary = `${lead.second_student_name}（${lead.second_student_gender || '未設定'} / ${secondAgeStr}）`
                    }
                    const { buildTrialAssignedLineMessages } = await import(
                        '@/lib/line-trial-assigned-card'
                    )
                    const { messages, historyText } = buildTrialAssignedLineMessages({
                        customerName: lead.name || 'お客様',
                        coachName,
                        confirmedDate,
                        confirmedLocation,
                        amountStr,
                        coachLineUrl,
                        paymentLink,
                        secondStudentSummary,
                        isReassign: false,
                        isLocationProposal,
                        locationProposalNote,
                        guideUrl,
                    })
                    const { lineService } = await import('@/lib/line')
                    const pushed = await lineService.pushMessages(targetLineUserId, messages, token)
                    if (pushed) {
                        const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                        await recordLineChatMessage({
                            lineUserId: targetLineUserId,
                            studentId,
                            displayName: lead.name || 'お客様',
                            direction: 'outbound',
                            senderType: 'system_auto',
                            messageType: 'direct_chat',
                            messageText: historyText,
                            senderLabel: '体験確定・お支払い案内（日程提案から確定）',
                            status: 'sent',
                            metadata: {
                                lead_id: lead.id,
                                proposal_id: proposal.id,
                                coach_id: targetCoachId,
                                coach_name: coachName,
                                source: 'trial_assigned_card_from_proposal',
                            },
                        })
                    }
                })()
            )
        }

        // 7.2 顧客確認メール
        if (studentEmail && lead.send_customer_notification !== false) {
            notificationTasks.push(
                (async () => {
                    const { emailService } = await import('@/lib/email')
                    await emailService.sendTriggerEmail(
                        'trial_lesson_reserved',
                        studentEmail!,
                        {
                            name: lead.name || 'お客様',
                            lesson_date: confirmedDate,
                            trial_date: confirmedDate,
                            location: confirmedLocation,
                            coach_name: coachName,
                            amount: amountStr,
                            payment_link: paymentLink,
                            payment_url: paymentLink,
                            coach_line_url: coachLineUrl || '',
                            guide_url: guideUrl,
                        },
                        undefined,
                        { forceEmail: true }
                    )
                })()
            )
        }

        // 7.3 担当コーチへ確定通知（Google Chat カード＋メール）
        notificationTasks.push(
            (async () => {
                const { webhookUrl } = await getCoachGoogleChatWebhookUrl(
                    supabaseAdmin,
                    targetCoachId,
                    coachName
                )
                const studentAge = calculateAge(lead.birth_date)
                const ageGender = `${lead.gender || '未設定'} / ${studentAge !== null ? `${studentAge}歳` : '未設定'}`
                const studentUrl = studentId ? `${appUrl}/customers/${studentId}` : `${appUrl}/coach/schedule`
                const scheduleUrl = `${appUrl}/coach/schedule`

                if (webhookUrl) {
                    const cardsV2 = [
                        {
                            cardId: `proposal_confirmed_${lead.id}_${Date.now()}`,
                            card: {
                                header: {
                                    title: '🎉 ご提案日程でお客様が確定しました！',
                                    subtitle: `${lead.name || 'お客様'} 様 ｜ ${confirmedDate}`,
                                },
                                sections: [
                                    {
                                        header: '確定レッスン情報',
                                        widgets: [
                                            { decoratedText: { topLabel: '確定体験日時', text: confirmedDate } },
                                            { decoratedText: { topLabel: '確定レッスン場所', text: confirmedLocation } },
                                            { decoratedText: { topLabel: '体験料金', text: `${amountStr}円` } },
                                        ],
                                    },
                                    {
                                        header: 'お客様情報',
                                        widgets: [
                                            {
                                                decoratedText: {
                                                    topLabel: 'お名前 / 属性',
                                                    text: `${lead.name || 'お客様'} 様（${ageGender}）`,
                                                    wrapText: true,
                                                },
                                            },
                                            {
                                                decoratedText: {
                                                    topLabel: '現在の泳力・目標',
                                                    text: lead.skill_level || '未設定',
                                                    wrapText: true,
                                                },
                                            },
                                            ...(updatedLeadNotes
                                                ? [
                                                      {
                                                          decoratedText: {
                                                              topLabel: 'ご要望・備考',
                                                              text: updatedLeadNotes,
                                                              wrapText: true,
                                                          },
                                                      },
                                                  ]
                                                : []),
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
                    await sendGoogleChatMessage(webhookUrl, undefined, undefined, cardsV2)
                }

                if (targetCoach?.email) {
                    const { emailService } = await import('@/lib/email')
                    await emailService.sendEmail({
                        to: targetCoach.email,
                        subject: `【Swim Partners】ご提案日程で体験レッスン確定（${lead.name || 'お客様'}様 / ${confirmedDate}）`,
                        text: [
                            `${coachName} コーチ`,
                            '',
                            'ご提案いただいた候補日程でお客様のご予約が確定いたしました。',
                            `（Googleカレンダーの仮押さえ予定は本予定へ更新されています）`,
                            '',
                            `・お客様：${lead.name || 'お客様'} 様（${ageGender}）`,
                            `・確定日時：${confirmedDate}`,
                            `・確定会場：${confirmedLocation}`,
                            `・体験料金：${amountStr}円`,
                            `・泳力・目標：${lead.skill_level || '未設定'}`,
                            '',
                            `▼ 生徒カルテ: ${studentUrl}`,
                            `▼ スケジュール: ${scheduleUrl}`,
                        ].join('\n'),
                    })
                }
            })()
        )

        // 7.4 管理者（追加通知先 or 承認通知先）へ確定報告
        notificationTasks.push(
            (async () => {
                const { data: assignedWebhookConfig } = await supabaseAdmin
                    .from('app_configs')
                    .select('value')
                    .eq('key', 'lead_assigned_webhook_url')
                    .maybeSingle()
                const adminWebhookUrl =
                    assignedWebhookConfig?.value ||
                    (await resolveAdminApprovalWebhookUrl(supabaseAdmin))

                if (adminWebhookUrl) {
                    const viaLabel =
                        params.actorType === 'customer'
                            ? 'お客様の日程選択ページから自動確定'
                            : '管理画面より代理確定'
                    const message = [
                        `✅ *【日程逆提案 → 体験確定】*（${viaLabel}）`,
                        `・お客様：${lead.name || 'お客様'} 様`,
                        `・担当コーチ：${coachName} コーチ`,
                        `・確定日時：${confirmedDate}`,
                        `・確定場所：${confirmedLocation}`,
                        `・体験料金：${amountStr}円`,
                        releasedHolds.length > 0
                            ? `・他コーチの仮押さえ（${releasedHolds.length}枠）も自動解除しました。`
                            : null,
                    ]
                        .filter(Boolean)
                        .join('\n')
                    await sendGoogleChatMessage(adminWebhookUrl, message)
                }
            })()
        )

        await Promise.allSettled(notificationTasks)

        await recordLeadProposalEvent({
            supabaseAdmin,
            leadId: lead.id,
            proposalId: proposal.id,
            actorType: params.actorType,
            actorId: params.actorId || null,
            eventType: 'accepted',
            payload: {
                coach_id: targetCoachId,
                coach_name: coachName,
                confirmed_datetime: confirmedDate,
                confirmed_location: confirmedLocation,
                released_holds_count: releasedHolds.length,
            },
        })

        try {
            revalidatePath('/coach/leads')
            revalidatePath('/admin/leads')
            revalidatePath('/coach/schedule')
            revalidatePath('/admin/schedule')
            if (studentId) {
                revalidatePath(`/customers/${studentId}`)
                revalidatePath('/customers')
            }
        } catch {
            // API Route / Cron 実行コンテキストでは revalidatePath が不要な場合があるため保護
        }

        return {
            success: true,
            confirmed: {
                leadId: lead.id,
                coachId: targetCoachId,
                coachName,
                coachLineUrl,
                confirmedDate,
                confirmedLocation,
                amountStr,
                paymentLink,
                guideUrl,
            },
        }
    } catch (err: unknown) {
        console.error('[acceptLeadScheduleProposalCore] Unexpected error:', err)
        return {
            success: false,
            errorCode: 'INTERNAL_ERROR',
            error: '確定処理中に予期せぬエラーが発生しました。',
        }
    }
}

/**
 * 体験レッスンスケジュール登録＋Googleカレンダー本登録（既存 createTrialScheduleForLead と同仕様）
 */
async function createTrialScheduleCore(params: {
    supabaseAdmin: ReturnType<typeof createAdminClient>
    leadId: string
    coachId: string
    coachName: string
    studentId: string | null
    studentName: string
    secondStudentName?: string | null
    confirmedDate: string
    confirmedLocation: string
    leadNotes?: string | null
    hasSecondStudent?: boolean
    splitIndividual?: boolean
    startIso?: string | null
    endIso?: string | null
}): Promise<{ scheduleId: string | null; paymentLink: string; price: number } | null> {
    try {
        const { supabaseAdmin } = params
        const { data: trialMasters } = await supabaseAdmin
            .from('lesson_masters')
            .select('id, name, unit_price, pair_unit_price')
            .eq('is_trial', true)
            .eq('active', true)
            .order('display_order', { ascending: true })

        const fallbackParsed = parseConfirmedDateTimeToIso(params.confirmedDate)
        const start = params.startIso || fallbackParsed.start
        const end = params.endIso || fallbackParsed.end

        const trialMaster90 = trialMasters?.find((m) => m.name.includes('90'))
        const trialMaster60 =
            trialMasters?.find((m) => !m.name.includes('90') && m.unit_price === 6000) ||
            trialMasters?.[0]
        const isReferral = Boolean(params.leadNotes && params.leadNotes.includes('【ご紹介者様】'))

        const { data: existingSchedules } = await supabaseAdmin
            .from('lesson_schedules')
            .select('*')
            .ilike('notes', `%案件ID: ${params.leadId}%`)
            .order('start_time', { ascending: true })

        const shouldSplit = Boolean(params.hasSecondStudent) && (params.splitIndividual ?? true)
        let targetScheduleId: string | null = null
        let totalBillingPrice = 0

        if (shouldSplit) {
            const startDate = new Date(start)
            const slot1Start = startDate.toISOString()
            const slot1End = new Date(startDate.getTime() + 60 * 60 * 1000).toISOString()
            const slot2Start = slot1End
            const slot2End = new Date(startDate.getTime() + 120 * 60 * 1000).toISOString()
            const perPersonPrice = isReferral ? 3500 : trialMaster60?.unit_price || 6000
            totalBillingPrice = perPersonPrice * 2
            const secondName = params.secondStudentName || '2人目'

            const title1 = `${params.studentName}様　担当：${params.coachName}`
            const notes1 = `[体験レッスンスケジュール (1人目: 60分)]\n案件ID: ${params.leadId}\n生徒: ${params.studentName} 様\n確定日時: ${params.confirmedDate}\n確定場所: ${params.confirmedLocation}\nご要望・備考: ${params.leadNotes || 'なし'}`
            const title2 = `${secondName}様　担当：${params.coachName}`
            const notes2 = `[体験レッスンスケジュール (2人目: 60分)]\n案件ID: ${params.leadId}\n生徒: ${secondName} 様\n確定日時: ${params.confirmedDate}\n確定場所: ${params.confirmedLocation}\nご要望・備考: ${params.leadNotes || 'なし'}`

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
                        is_overage: true,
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
                        is_overage: true,
                    })
                    .select('id')
                    .single()
                if (ins1) targetScheduleId = ins1.id
            }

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
                        is_overage: true,
                    })
                    .eq('id', exist2.id)
            } else {
                await supabaseAdmin.from('lesson_schedules').insert({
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
                    is_overage: true,
                })
            }
        } else {
            const is90Min =
                params.confirmedDate.includes('90分') || (params.leadNotes || '').includes('90分')
            const trialMaster = is90Min ? trialMaster90 || trialMaster60 : trialMaster60

            let lessonPrice = trialMaster?.unit_price || (is90Min ? 9000 : 6000)
            if (isReferral) {
                lessonPrice = params.hasSecondStudent
                    ? is90Min
                        ? 10500
                        : 7000
                    : is90Min
                      ? 5250
                      : 3500
            } else if (params.hasSecondStudent) {
                lessonPrice = trialMaster?.pair_unit_price || (is90Min ? 13500 : 9000)
            }
            totalBillingPrice = lessonPrice

            const title = `${params.studentName}様　担当：${params.coachName}`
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
                        title,
                        start_time: start,
                        end_time: end,
                        location: params.confirmedLocation || null,
                        notes,
                        price: lessonPrice,
                        billing_status:
                            existing.billing_status === 'paid' ? 'paid' : 'awaiting_payment',
                        attendance_type: params.hasSecondStudent ? 'both' : 'single',
                        is_overage: true,
                    })
                    .eq('id', existing.id)
            } else {
                const { data: ins } = await supabaseAdmin
                    .from('lesson_schedules')
                    .insert({
                        coach_id: params.coachId,
                        student_id: params.studentId || null,
                        lesson_master_id: trialMaster?.id || null,
                        title,
                        start_time: start,
                        end_time: end,
                        location: params.confirmedLocation || null,
                        notes,
                        price: lessonPrice,
                        billing_status: 'awaiting_payment',
                        attendance_type: params.hasSecondStudent ? 'both' : 'single',
                        is_overage: true,
                    })
                    .select('id')
                    .single()
                if (ins) targetScheduleId = ins.id
            }
        }

        const appUrl = resolveProposalAppUrl()
        const paymentLink = targetScheduleId ? `${appUrl}/pay/trial/${targetScheduleId}` : ''

        // Googleカレンダー本同期
        try {
            const {
                createCalendarEvent,
                getAdminRefreshToken,
                getCoachRefreshToken,
                isShinkichiOrAdminCoach,
            } = await import('@/lib/google-calendar')
            const calSummary = `${params.studentName}様${params.hasSecondStudent ? ` & ${params.secondStudentName || '2人目'}様` : ''}　担当：${params.coachName}`
            const calDescription = `[体験レッスンスケジュール]\n案件ID: ${params.leadId}\n確定日時: ${params.confirmedDate}\n確定場所: ${params.confirmedLocation}\nご要望・備考: ${params.leadNotes || 'なし'}`
            const isShinkichi = await isShinkichiOrAdminCoach(supabaseAdmin, params.coachId)

            const calTasks: Promise<string | null>[] = []
            if (isShinkichi) {
                const adminToken = await getAdminRefreshToken(supabaseAdmin).catch(() => null)
                if (adminToken) {
                    calTasks.push(
                        createCalendarEvent(adminToken, {
                            summary: calSummary,
                            description: calDescription,
                            location: params.confirmedLocation || '',
                            start,
                            end,
                        })
                    )
                }
            } else {
                const [adminToken, coachToken] = await Promise.all([
                    getAdminRefreshToken(supabaseAdmin).catch(() => null),
                    getCoachRefreshToken(supabaseAdmin, params.coachId).catch(() => null),
                ])
                if (adminToken) {
                    calTasks.push(
                        createCalendarEvent(adminToken, {
                            summary: calSummary,
                            description: calDescription,
                            location: params.confirmedLocation || '',
                            start,
                            end,
                        })
                    )
                }
                if (coachToken && coachToken !== adminToken) {
                    calTasks.push(
                        createCalendarEvent(coachToken, {
                            summary: calSummary,
                            description: calDescription,
                            location: params.confirmedLocation || '',
                            start,
                            end,
                        })
                    )
                }
            }

            const calResults = await Promise.allSettled(calTasks)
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
            console.error('[createTrialScheduleCore] Google Calendar sync error:', calErr)
        }

        return {
            scheduleId: targetScheduleId,
            paymentLink,
            price: totalBillingPrice,
        }
    } catch (err) {
        console.error('[createTrialScheduleCore] Error:', err)
        return null
    }
}
