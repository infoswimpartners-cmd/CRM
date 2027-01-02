import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import { buildStudentNotesFromApplication } from '@/lib/student-notes'
import { syncLineDisplayNameForLead, syncLineDisplayNameForStudent } from '@/lib/line-display-name-service'
import { getOfficialLineAccessTokenSync } from '@/lib/line-official-token'
import {
    buildTrialProposalEmailContent,
    buildTrialProposalLineMessages,
} from '@/lib/line-trial-proposal-card'
import { applyLeadDurationTag } from '@/lib/lead-datetime'
import { dispatchOpenProposalBroadcastToAllCoaches } from '@/lib/coach-matching'
import {
    LEAD_CONSULTATION_STATUS,
    OPEN_BROADCAST_DEFAULT_THRESHOLD,
    OPEN_BROADCAST_DEFAULT_WAIT_HOURS,
    formatCustomerFirstDisplayName,
    groupProposalsForCustomer,
    isUndecidedScheduleLead,
    normalizeCoachGender,
    parseProposalAutomationSettings,
    requiresConsultationAdminApproval,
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
import {
    getScheduleCalendarEventIds,
    recordCoachNotification,
    saveScheduleCalendarEventIds,
} from '@/lib/coach-notification-store'
import {
    notifyCoachAssignmentCancelled,
    notifyCoachAssignmentConfirmed,
    notifyCoachConsultationAssigned,
    notifyCoachCustomerConsultationMessage,
    notifyCustomerConsultationAssigned,
    notifyCustomerConsultationReply,
} from '@/lib/coach-notification-dispatcher'
import {
    buildConfirmedDateTime,
    getInitialStartTime,
    hasConfirmedTimeRange,
    isNinetyMinuteLead,
    parseLeadDateTime,
    type LessonDurationMinutes,
} from '@/lib/lead-datetime'
import {
    isPlaceholderLocation,
    parseCandidateLocations,
} from '@/lib/lead-location-proposal'
import { isUndecidedDateTime } from '@/lib/trial-form-utils'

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
    skipSetProposalConfirmed?: boolean
    keepAssignedCoachOpenProposals?: boolean
}): Promise<void> {
    const supabaseAdmin = params.supabaseAdmin || createAdminClient()
    try {
        let query = supabaseAdmin
            .from('lead_schedule_proposals')
            .select('id, coach_id, calendar_hold_event_id, formatted_datetime, location')
            .eq('lead_id', params.leadId)
            .in('status', ['pending_admin', 'open'])

        if (params.keepAssignedCoachOpenProposals) {
            query = query.neq('coach_id', params.assignedCoachId)
        }

        const { data: activeProposals, error } = await query

        if (error) {
            // マイグレーション未適用環境でも既存アサイン処理を止めない
            return
        }

        if (!params.skipSetProposalConfirmed) {
            // proposal_status を confirmed に同期（カラム未追加環境は無視）
            await supabaseAdmin
                .from('leads')
                .update({ proposal_status: 'confirmed' })
                .eq('id', params.leadId)
        }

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

export interface StartOpenBroadcastResult {
    success: boolean
    sentCount: number
    totalActiveCoaches: number
    recipientCoaches: string[]
    skippedNoWebhookCount: number
    location: string
    waitHours: number
    threshold: number
    notifyAfterIso?: string
    error?: string
}

/**
 * 日程未定・提案型案件について、事務局が決定した会場で
 * 全アクティブコーチへ一斉に日程提案募集を開始する（最大48時間待機／3件即自動提案）
 */
export async function startOpenScheduleProposalBroadcastCore(params: {
    leadId: string
    location: string
    durationMinutes?: LessonDurationMinutes
    waitHours?: number
    threshold?: number
    actorId?: string | null
    siteUrl?: string
    supabaseAdmin?: ReturnType<typeof createAdminClient>
}): Promise<StartOpenBroadcastResult> {
    const supabaseAdmin = params.supabaseAdmin || createAdminClient()
    const decidedLocation = (params.location || '').trim()
    const waitHours = Math.min(
        168,
        Math.max(1, Math.round(params.waitHours ?? OPEN_BROADCAST_DEFAULT_WAIT_HOURS))
    )
    const threshold = Math.min(
        20,
        Math.max(1, Math.round(params.threshold ?? OPEN_BROADCAST_DEFAULT_THRESHOLD))
    )

    if (!decidedLocation) {
        return {
            success: false,
            sentCount: 0,
            totalActiveCoaches: 0,
            recipientCoaches: [],
            skippedNoWebhookCount: 0,
            location: '',
            waitHours,
            threshold,
            error: 'レッスン会場（プール）を決定・入力してください。',
        }
    }

    const { data: lead, error: leadErr } = await supabaseAdmin
        .from('leads')
        .select('*')
        .eq('id', params.leadId)
        .maybeSingle()

    if (leadErr || !lead) {
        return {
            success: false,
            sentCount: 0,
            totalActiveCoaches: 0,
            recipientCoaches: [],
            skippedNoWebhookCount: 0,
            location: decidedLocation,
            waitHours,
            threshold,
            error: '対象の案件（リード）が見つかりません。',
        }
    }

    if (lead.assigned_coach_id || lead.status === '体験確定') {
        return {
            success: false,
            sentCount: 0,
            totalActiveCoaches: 0,
            recipientCoaches: [],
            skippedNoWebhookCount: 0,
            location: decidedLocation,
            waitHours,
            threshold,
            error: 'この案件はすでに担当コーチが確定しています。',
        }
    }

    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString()
    const notifyAfterIso = new Date(nowMs + waitHours * 60 * 60 * 1000).toISOString()

    const updatePayload: Record<string, any> = {
        lesson_location: decidedLocation,
        status: '募集開始',
        proposal_mode: 'open_broadcast',
        proposal_status: 'collecting',
        auto_proposal_enabled: true,
        proposal_wait_hours: waitHours,
        proposal_auto_send_threshold: threshold,
        proposal_broadcast_started_at: nowIso,
        proposal_notify_after: notifyAfterIso,
        proposal_escalated_at: null,
    }
    if (params.durationMinutes) {
        updatePayload.notes = applyLeadDurationTag(lead.notes, params.durationMinutes)
    }

    const { error: updErr } = await supabaseAdmin
        .from('leads')
        .update(updatePayload)
        .eq('id', params.leadId)

    if (updErr) {
        console.error('[startOpenScheduleProposalBroadcastCore] Update error:', updErr)
        return {
            success: false,
            sentCount: 0,
            totalActiveCoaches: 0,
            recipientCoaches: [],
            skippedNoWebhookCount: 0,
            location: decidedLocation,
            waitHours,
            threshold,
            error: '案件ステータスの更新に失敗しました。',
        }
    }

    const broadcastRes = await dispatchOpenProposalBroadcastToAllCoaches(params.leadId, {
        siteUrl: params.siteUrl,
        location: decidedLocation,
        waitHours,
        threshold,
    })

    await recordLeadProposalEvent({
        supabaseAdmin,
        leadId: params.leadId,
        actorType: params.actorId ? 'admin' : 'system',
        actorId: params.actorId || null,
        eventType: 'open_broadcast_started',
        payload: {
            location: decidedLocation,
            wait_hours: waitHours,
            threshold,
            notify_after: notifyAfterIso,
            sent_count: broadcastRes.sentCount,
            total_active_coaches: broadcastRes.totalActiveCoaches,
            skipped_no_webhook_count: broadcastRes.skippedNoWebhookCount,
        },
    })

    if (!broadcastRes.success) {
        return {
            success: false,
            sentCount: broadcastRes.sentCount,
            totalActiveCoaches: broadcastRes.totalActiveCoaches,
            recipientCoaches: broadcastRes.recipientCoaches,
            skippedNoWebhookCount: broadcastRes.skippedNoWebhookCount,
            location: decidedLocation,
            waitHours,
            threshold,
            notifyAfterIso,
            error: broadcastRes.error || '全コーチへの募集通知送信に失敗しました。',
        }
    }

    return {
        success: true,
        sentCount: broadcastRes.sentCount,
        totalActiveCoaches: broadcastRes.totalActiveCoaches,
        recipientCoaches: broadcastRes.recipientCoaches,
        skippedNoWebhookCount: broadcastRes.skippedNoWebhookCount,
        location: decidedLocation,
        waitHours,
        threshold,
        notifyAfterIso,
    }
}

/**
 * お客様へ日程候補を送信する共通エンジン
 * （管理者の1タップ承認送信 / 自動送信モードのCron集約 / 3件到達時の即時自動送信 / リマインドで共通利用）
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

    if (
        lead.status === '体験確定' ||
        (lead.assigned_coach_id && lead.status !== LEAD_CONSULTATION_STATUS)
    ) {
        return {
            success: false,
            sentVia: 'none',
            sentSlotCount: 0,
            error: 'この案件はすでに担当コーチ・日程が確定しています',
        }
    }

    const nowDate = new Date()
    const nowMs = nowDate.getTime()
    const nowIso = nowDate.toISOString()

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

    // 2.5. 初回送信時は「お客様へ送信した瞬間」から max(ttlHours, 36h) の検討時間を確保できるよう expires_at を延長（レッスン30分前上限は維持）
    const normalizedRawSlots = rawSlots as Array<{
        id: string
        coach_id: string
        coach_gender?: string | null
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

    if (!params.isReminder) {
        const settings = await getLeadProposalAutomationSettings(supabaseAdmin)
        const minWindowHours = Math.max(settings.ttlHours, 36)
        const desiredTtlExpiryMs = nowMs + minWindowHours * 60 * 60 * 1000
        await Promise.allSettled(
            normalizedRawSlots.map(async (slot) => {
                const startMs = new Date(slot.start_time).getTime()
                if (isNaN(startMs) || startMs <= nowMs + 30 * 60 * 1000) return
                const cappedMs = Math.min(desiredTtlExpiryMs, startMs - 30 * 60 * 1000)
                const prevExpMs = new Date(slot.expires_at).getTime()
                if (isNaN(prevExpMs) || cappedMs > prevExpMs) {
                    const refreshedIso = new Date(cappedMs).toISOString()
                    slot.expires_at = refreshedIso
                    await supabaseAdmin
                        .from('lead_schedule_proposals')
                        .update({ expires_at: refreshedIso })
                        .eq('id', slot.id)
                }
            })
        )
    }

    // 2.6. コーチの性別のみを profiles から取得（氏名は顧客画面・送信文面に絶対に含めない）
    const coachIds = Array.from(new Set(normalizedRawSlots.map((s) => s.coach_id).filter(Boolean)))
    const coachGenderMap = new Map<string, string | null>()
    if (coachIds.length > 0) {
        const { data: coachGenderRows } = await supabaseAdmin
            .from('profiles')
            .select('id, gender')
            .in('id', coachIds)
        for (const row of (coachGenderRows || []) as Array<{ id: string; gender: string | null }>) {
            coachGenderMap.set(row.id, row.gender)
        }
    }

    const groupedSlots: CustomerVisibleProposalSlot[] = groupProposalsForCustomer(
        normalizedRawSlots.map((slot) => ({
            ...slot,
            coach_gender: normalizeCoachGender(slot.coach_gender || coachGenderMap.get(slot.coach_id)),
        })),
        nowDate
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
                leadId: lead.id,
                customerName: lead.name || 'お客様',
                requestedArea: lead.area,
                requestedDate1: lead.datetime1,
                decidedLocation: lead.lesson_location,
                isOpenBroadcast: lead.proposal_mode === 'open_broadcast',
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
                decidedLocation: lead.lesson_location,
                isOpenBroadcast: lead.proposal_mode === 'open_broadcast',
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
    /** 公式LINE Postback 経由の確定時は replyToken を渡すと無料 Reply API を優先使用（失敗時は Push フォールバック） */
    lineReplyToken?: string | null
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
        if (!proposal) {
            return {
                success: false,
                errorCode: 'PROPOSAL_NOT_FOUND',
                error: '選択された候補日程が見つかりませんでした。',
            }
        }

        const isSameCoachConsulting =
            lead.status === LEAD_CONSULTATION_STATUS &&
            Boolean(lead.assigned_coach_id) &&
            String(lead.assigned_coach_id) === String(proposal.coach_id)

        if (lead.status === '体験確定' || (lead.assigned_coach_id && !isSameCoachConsulting)) {
            return {
                success: false,
                errorCode: 'ALREADY_ASSIGNED',
                error: 'この体験レッスンはすでに日程が確定しています。',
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

        let targetCoachId = ''
        let confirmedDate = ''
        let confirmedLocation = ''
        let isLocationProposal = false
        let locationProposalNote: string | null = null
        let splitIndividual = true
        let acceptedHoldEventId: string | null = null
        let releasedHolds: ReleasedProposalHold[] = []

        const rpcRow = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows
        if (!rpcRow || !rpcRow.accepted) {
            const code = (rpcRow?.error_code || 'INTERNAL_ERROR') as AcceptProposalCoreResult['errorCode']

            // 旧RPC（20261227040000 未適用環境）では assigned_coach_id IS NOT NULL で ALREADY_ASSIGNED を返すため、
            // 「日程相談中」かつ同一担当コーチの有効提案枠であれば原子的に TS 側で体験確定へ昇格する
            if (code === 'ALREADY_ASSIGNED' && isSameCoachConsulting) {
                const nowIso = new Date().toISOString()
                const isStatusOk =
                    proposal.status === 'open' ||
                    (Boolean(params.allowPendingAdmin) && proposal.status === 'pending_admin')
                const isExpiryOk =
                    Boolean(params.allowPendingAdmin) ||
                    new Date(proposal.expires_at).getTime() > Date.now()

                if (!isStatusOk) {
                    return {
                        success: false,
                        errorCode: 'PROPOSAL_UNAVAILABLE',
                        error: 'この候補日程は現在選択できません。他の候補をお選びください。',
                    }
                }
                if (!isExpiryOk) {
                    await supabaseAdmin
                        .from('lead_schedule_proposals')
                        .update({ status: 'expired', closed_reason: 'expired_before_accept' })
                        .eq('id', proposal.id)
                    return {
                        success: false,
                        errorCode: 'PROPOSAL_EXPIRED',
                        error: 'この候補日程の回答期限を過ぎています。他の候補をお選びいただくか別日程をご希望ください。',
                    }
                }

                const { data: claimedRows, error: claimErr } = await supabaseAdmin
                    .from('leads')
                    .update({
                        assigned_coach_id: proposal.coach_id,
                        status: '体験確定',
                        confirmed_datetime: proposal.formatted_datetime,
                        confirmed_location: proposal.location,
                        proposal_status: 'confirmed',
                    })
                    .eq('id', lead.id)
                    .eq('status', LEAD_CONSULTATION_STATUS)
                    .eq('assigned_coach_id', proposal.coach_id)
                    .select('id')

                if (claimErr || !claimedRows || claimedRows.length === 0) {
                    return {
                        success: false,
                        errorCode: 'ALREADY_ASSIGNED',
                        error: 'この体験レッスンはすでに日程が確定しています。',
                    }
                }

                await supabaseAdmin
                    .from('lead_schedule_proposals')
                    .update({ status: 'accepted', accepted_at: nowIso })
                    .eq('id', proposal.id)

                const { data: siblingSlots } = await supabaseAdmin
                    .from('lead_schedule_proposals')
                    .select('id, coach_id, calendar_hold_event_id, formatted_datetime, location')
                    .eq('lead_id', lead.id)
                    .neq('id', proposal.id)
                    .in('status', ['open', 'pending_admin'])

                if (siblingSlots && siblingSlots.length > 0) {
                    await supabaseAdmin
                        .from('lead_schedule_proposals')
                        .update({ status: 'closed', closed_reason: 'other_proposal_accepted' })
                        .in(
                            'id',
                            siblingSlots.map((s: { id: string }) => s.id)
                        )
                    releasedHolds = siblingSlots.map((s: any) => ({
                        proposal_id: s.id,
                        coach_id: s.coach_id,
                        calendar_hold_event_id: s.calendar_hold_event_id || null,
                        formatted_datetime: s.formatted_datetime,
                        location: s.location,
                    }))
                }

                targetCoachId = proposal.coach_id
                confirmedDate = proposal.formatted_datetime
                confirmedLocation = proposal.location
                isLocationProposal = Boolean(proposal.is_location_proposal)
                locationProposalNote = proposal.location_proposal_note || null
                splitIndividual = proposal.split_individual !== false
                acceptedHoldEventId = proposal.calendar_hold_event_id || null
            } else {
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
        } else {
            targetCoachId = rpcRow.coach_id
            confirmedDate = rpcRow.formatted_datetime
            confirmedLocation = rpcRow.location
            isLocationProposal = Boolean(rpcRow.is_location_proposal)
            locationProposalNote = rpcRow.location_proposal_note || null
            splitIndividual = rpcRow.split_individual !== false
            acceptedHoldEventId = rpcRow.accepted_calendar_hold_event_id || null
            releasedHolds = Array.isArray(rpcRow.released_holds) ? rpcRow.released_holds : []
        }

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
                    let pushed = false
                    if (params.lineReplyToken) {
                        pushed = await lineService.replyMessages(
                            params.lineReplyToken,
                            messages,
                            token
                        )
                    }
                    if (!pushed) {
                        pushed = await lineService.pushMessages(targetLineUserId, messages, token)
                    }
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

        // 7.3 担当コーチへ確定通知（ポータルレス全情報・Google Chat + HTMLメール(.ics添付) + 個人LINE + 履歴保存）
        notificationTasks.push(
            notifyCoachAssignmentConfirmed({
                coachId: targetCoachId,
                coachName,
                coachEmail: targetCoach?.email || null,
                lead: { ...lead, notes: updatedLeadNotes },
                leadId: lead.id,
                studentId,
                studentName: lead.name || 'お客様',
                studentKana: lead.full_name_kana || null,
                scheduleId: trialSchedule?.scheduleId || null,
                confirmedDatetime: confirmedDate,
                startTimeIso: trialSchedule?.startIso || proposal.start_time,
                endTimeIso: trialSchedule?.endIso || proposal.end_time,
                confirmedLocation,
                isCoachLocationProposal: isLocationProposal,
                locationProposalNote,
                priceInfo: `${amountStr}円`,
                sourceLabel:
                    params.actorType === 'customer'
                        ? '日程提案からお客様選択により確定'
                        : '日程提案から事務局代理確定',
            }).catch((err) => {
                console.error('[acceptLeadScheduleProposalCore] Coach confirm notify error:', err)
            })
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
                            ? params.lineReplyToken
                                ? 'お客様のLINE画面から自動確定'
                                : 'お客様の日程選択ページから自動確定'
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
 * 体験レッスンスケジュール登録＋Googleカレンダー本登録（本部＋コーチ個人の両Event IDを確実に記録）
 */
export async function createTrialScheduleCore(params: {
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
}): Promise<{
    scheduleId: string | null
    paymentLink: string
    price: number
    startIso: string
    endIso: string
    adminEventId: string | null
    coachEventId: string | null
} | null> {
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
        const rawEnd = params.endIso || fallbackParsed.end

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
        let effectiveCalEnd = rawEnd

        if (shouldSplit) {
            const startDate = new Date(start)
            const slot1Start = startDate.toISOString()
            const slot1End = new Date(startDate.getTime() + 60 * 60 * 1000).toISOString()
            const slot2Start = slot1End
            const slot2End = new Date(startDate.getTime() + 120 * 60 * 1000).toISOString()
            effectiveCalEnd = slot2End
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
                        end_time: rawEnd,
                        location: params.confirmedLocation || null,
                        notes,
                        price: lessonPrice,
                        billing_status:
                            existing.billing_status === 'paid' ? 'paid' : 'awaiting_payment',
                        attendance_type: params.hasSecondStudent ? 'both' : 'single',
                        is_overage: true,
                    })
                    .eq('id', existing.id)

                if (existingSchedules && existingSchedules.length > 1) {
                    for (let i = 1; i < existingSchedules.length; i++) {
                        if (existingSchedules[i].billing_status !== 'paid') {
                            await supabaseAdmin
                                .from('lesson_schedules')
                                .delete()
                                .eq('id', existingSchedules[i].id)
                        }
                    }
                }
            } else {
                const { data: ins } = await supabaseAdmin
                    .from('lesson_schedules')
                    .insert({
                        coach_id: params.coachId,
                        student_id: params.studentId || null,
                        lesson_master_id: trialMaster?.id || null,
                        title,
                        start_time: start,
                        end_time: rawEnd,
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

        // Googleカレンダー本同期（本部マスター＋コーチ個人の両方のイベントIDを個別に記録）
        let adminEventId: string | null = null
        let coachEventId: string | null = null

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

            const eventPayload = {
                summary: calSummary,
                description: calDescription,
                location: params.confirmedLocation || '',
                start,
                end: effectiveCalEnd,
            }

            if (isShinkichi) {
                const adminToken = await getAdminRefreshToken(supabaseAdmin).catch(() => null)
                if (adminToken) {
                    adminEventId = await createCalendarEvent(adminToken, eventPayload).catch((e) => {
                        console.error('[createTrialScheduleCore] Shinkichi calendar error:', e)
                        return null
                    })
                }
            } else {
                const [adminToken, coachToken] = await Promise.all([
                    getAdminRefreshToken(supabaseAdmin).catch(() => null),
                    getCoachRefreshToken(supabaseAdmin, params.coachId).catch(() => null),
                ])
                const [adminRes, coachRes] = await Promise.all([
                    adminToken
                        ? createCalendarEvent(adminToken, eventPayload).catch((e) => {
                              console.error('[createTrialScheduleCore] Admin calendar error:', e)
                              return null
                          })
                        : Promise.resolve(null),
                    coachToken && coachToken !== adminToken
                        ? createCalendarEvent(coachToken, eventPayload).catch((e) => {
                              console.error('[createTrialScheduleCore] Coach calendar error:', e)
                              return null
                          })
                        : Promise.resolve(null),
                ])
                adminEventId = adminRes
                coachEventId = coachRes
            }

            const primaryStoredEventId = coachEventId || adminEventId
            if (targetScheduleId) {
                if (primaryStoredEventId) {
                    await supabaseAdmin
                        .from('lesson_schedules')
                        .update({ google_event_id: primaryStoredEventId })
                        .eq('id', targetScheduleId)
                }
                await saveScheduleCalendarEventIds(targetScheduleId, {
                    adminEventId,
                    coachEventId,
                    coachId: params.coachId,
                }).catch((storeErr) => {
                    console.warn('[createTrialScheduleCore] Save calendar event IDs warning:', storeErr)
                })
            }
        } catch (calErr) {
            console.error('[createTrialScheduleCore] Google Calendar sync error:', calErr)
        }

        return {
            scheduleId: targetScheduleId,
            paymentLink,
            price: totalBillingPrice,
            startIso: start,
            endIso: effectiveCalEnd,
            adminEventId,
            coachEventId,
        }
    } catch (err) {
        console.error('[createTrialScheduleCore] Error:', err)
        return null
    }
}

/**
 * スケジュールに紐づく本部カレンダー＆担当コーチ個人カレンダー双方のGoogleカレンダー予定を削除する共通ヘルパー
 */
export async function cleanupScheduleCalendarEventsCore(
    supabaseAdmin: ReturnType<typeof createAdminClient>,
    schedule: {
        id: string
        google_event_id?: string | null
        coach_id?: string | null
    }
): Promise<boolean> {
    let anyDeleted = false
    try {
        const storedIds = await getScheduleCalendarEventIds(schedule.id).catch(() => null)
        const targetCoachId = storedIds?.coachId || schedule.coach_id || null

        const hasAnyEventId = Boolean(
            storedIds?.adminEventId || storedIds?.coachEventId || schedule.google_event_id
        )
        if (!hasAnyEventId) return false

        const { deleteCalendarEvent, getAdminRefreshToken, getCoachRefreshToken } = await import(
            '@/lib/google-calendar'
        )
        const [adminToken, coachToken] = await Promise.all([
            getAdminRefreshToken(supabaseAdmin).catch(() => null),
            targetCoachId
                ? getCoachRefreshToken(supabaseAdmin, targetCoachId).catch(() => null)
                : Promise.resolve(null),
        ])

        const deleteTasks: Promise<boolean>[] = []

        if (storedIds?.adminEventId && adminToken) {
            deleteTasks.push(
                deleteCalendarEvent(adminToken, storedIds.adminEventId).catch(() => false)
            )
        }
        if (storedIds?.coachEventId && coachToken) {
            deleteTasks.push(
                deleteCalendarEvent(coachToken, storedIds.coachEventId).catch(() => false)
            )
        }

        // 旧データ（google_event_id のみ保存されていたスケジュール）の確実なフォールバック削除
        const legacyEventId = schedule.google_event_id || null
        if (
            legacyEventId &&
            legacyEventId !== storedIds?.adminEventId &&
            legacyEventId !== storedIds?.coachEventId
        ) {
            if (adminToken) {
                deleteTasks.push(
                    deleteCalendarEvent(adminToken, legacyEventId).catch(() => false)
                )
            }
            if (coachToken && coachToken !== adminToken) {
                deleteTasks.push(
                    deleteCalendarEvent(coachToken, legacyEventId).catch(() => false)
                )
            }
        }

        const results = await Promise.allSettled(deleteTasks)
        for (const r of results) {
            if (r.status === 'fulfilled' && r.value) {
                anyDeleted = true
            }
        }

        if (storedIds) {
            await saveScheduleCalendarEventIds(schedule.id, {
                adminEventId: null,
                coachEventId: null,
                coachId: null,
            }).catch(() => {})
        }
    } catch (err) {
        console.warn('[cleanupScheduleCalendarEventsCore] Non-blocking calendar delete warning:', err)
    }
    return anyDeleted
}

async function getLeadBroadcastWebhookIdsCore(
    supabaseAdmin: ReturnType<typeof createAdminClient>,
    leadId: string,
    fallbackId: string | null | undefined
): Promise<string[]> {
    try {
        const { data: config } = await supabaseAdmin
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
    } catch {
        // ignore parse errors
    }
    return fallbackId ? [fallbackId] : []
}

/**
 * コーチ自身による体験案件の即時アサイン確定コア（ポータル画面・ログイン不要クイック画面の双方から共通利用）
 */
export async function selfAssignLeadCore(params: {
    leadId: string
    coachId: string
    selectedDateChoice?: '1' | '2' | '3' | 'custom'
    customDate?: string
    customStartTime?: string
    durationMinutes?: 60 | 90
    locationMode?: 'candidate' | 'propose'
    selectedLocation?: string
    locationProposalNote?: string
    confirmedDateOverride?: string
}): Promise<{
    success: boolean
    error?: string
    studentId?: string
    scheduleId?: string | null
    confirmedDatetime?: string
    confirmedLocation?: string
}> {
    const supabaseAdmin = createAdminClient()

    try {
        // 1. コーチプロフィールの取得・検証
        const { data: coachProfile, error: profileErr } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, email, line_friend_url, role, status')
            .eq('id', params.coachId)
            .maybeSingle()

        if (profileErr || !coachProfile) {
            return { success: false, error: 'コーチのプロフィールが見つかりません。' }
        }
        if (coachProfile.status && coachProfile.status !== 'active') {
            return { success: false, error: '現在有効なコーチアカウントではありません。' }
        }

        // 2. リードの取得と競合チェック
        const { data: lead, error: leadErr } = await supabaseAdmin
            .from('leads')
            .select('*')
            .eq('id', params.leadId)
            .maybeSingle()

        if (leadErr || !lead) {
            return { success: false, error: '対象の案件が見つかりません。' }
        }
        if (lead.assigned_coach_id || lead.status === '体験確定') {
            return { success: false, error: 'この案件はすでに他のコーチがアサイン済みです。' }
        }
        if (lead.status === 'キャンセル' || lead.status === '手動完了') {
            return { success: false, error: 'この案件は募集が終了しています。' }
        }

        // 3. 確定日時の解決・検証（日程未定案件での未合意即確定をブロック）
        const baseDuration: LessonDurationMinutes =
            params.durationMinutes ?? (isNinetyMinuteLead(lead.notes) ? 90 : 60)

        const leadIsUndecided = isUndecidedScheduleLead(lead)
        const hasValidOverride = Boolean(
            params.confirmedDateOverride &&
                hasConfirmedTimeRange(params.confirmedDateOverride) &&
                !isUndecidedScheduleLead({ datetime1: params.confirmedDateOverride })
        )
        const hasExplicitCustomDateAndTime = Boolean(
            params.selectedDateChoice === 'custom' &&
                /^\d{4}-\d{2}-\d{2}$/.test((params.customDate || '').trim()) &&
                /^\d{1,2}:\d{2}$/.test((params.customStartTime || '').trim())
        )

        if (leadIsUndecided && !hasValidOverride && !hasExplicitCustomDateAndTime) {
            return {
                success: false,
                error: 'お客様が「日程相談希望（日程未定）」のため、未合意のまま即確定はできません。「担当として日程相談を開始」または「候補日程を提案」をご利用ください。',
            }
        }

        let confirmedDatetime = ''
        if (hasValidOverride && params.confirmedDateOverride) {
            confirmedDatetime = params.confirmedDateOverride.trim()
        } else {
            const defaultChoice: '1' | '2' | '3' | 'custom' =
                lead.datetime1 && !isUndecidedDateTime(lead.datetime1)
                    ? '1'
                    : lead.datetime2 && !isUndecidedDateTime(lead.datetime2)
                      ? '2'
                      : lead.datetime3 && !isUndecidedDateTime(lead.datetime3)
                        ? '3'
                        : 'custom'
            const choice = params.selectedDateChoice || defaultChoice
            const rawDt: string | null =
                choice === '1'
                    ? lead.datetime1
                    : choice === '2'
                      ? lead.datetime2
                      : choice === '3'
                        ? lead.datetime3
                        : null

            if (choice !== 'custom' && (!rawDt || isUndecidedDateTime(rawDt))) {
                return {
                    success: false,
                    error: '選択された希望日時が「未定（相談希望）」のため、直接確定できません。「担当として日程相談を開始」または「候補日程を提案」をご利用ください。',
                }
            }

            const parsed = parseLeadDateTime(rawDt)
            const dateStr = (params.customDate || '').trim() || parsed?.dateStr || ''

            let hour = 10
            let minute = 0
            const trimmedStart = (params.customStartTime || '').trim()
            const timeMatch = trimmedStart.match(/^(\d{1,2}):(\d{2})$/)
            if (timeMatch) {
                hour = Math.min(22, Math.max(6, parseInt(timeMatch[1], 10)))
                minute = Math.min(55, Math.max(0, parseInt(timeMatch[2], 10)))
            } else {
                const init = getInitialStartTime(rawDt)
                hour = init.hour
                minute = init.minute
            }

            if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
                confirmedDatetime = buildConfirmedDateTime(dateStr, hour, minute, baseDuration)
            } else if (rawDt && hasConfirmedTimeRange(rawDt) && !isUndecidedDateTime(rawDt)) {
                confirmedDatetime = rawDt.trim()
            } else if (
                params.customDate &&
                hasConfirmedTimeRange(params.customDate) &&
                !isUndecidedDateTime(params.customDate)
            ) {
                confirmedDatetime = params.customDate.trim()
            }
        }

        if (
            !confirmedDatetime ||
            !hasConfirmedTimeRange(confirmedDatetime) ||
            isUndecidedScheduleLead({ datetime1: confirmedDatetime })
        ) {
            return {
                success: false,
                error: '具体的なレッスン日時（日付および開始〜終了時刻）を選択してください。',
            }
        }

        // 4. 確定場所の解決・検証
        const isLocationProposal = params.locationMode === 'propose'
        const locationProposalNote = (params.locationProposalNote || '').trim()
        const candidateList = parseCandidateLocations(lead.lesson_location).filter(
            (loc) => !isPlaceholderLocation(loc)
        )
        const confirmedLocation =
            (params.selectedLocation || '').trim() ||
            (!isLocationProposal && candidateList.length > 0 ? candidateList[0] : '')

        if (!confirmedLocation || isPlaceholderLocation(confirmedLocation)) {
            return {
                success: false,
                error: '具体的なレッスン場所（プール）を選択または入力してください。',
            }
        }

        let updatedLeadNotes: string | null = lead.notes || null
        if (isLocationProposal) {
            const proposalRecord = `【コーチ提案会場】${confirmedLocation}${locationProposalNote ? `（${locationProposalNote}）` : ''}`
            if (!updatedLeadNotes || !updatedLeadNotes.includes(proposalRecord)) {
                updatedLeadNotes = updatedLeadNotes
                    ? `${updatedLeadNotes}\n${proposalRecord}`
                    : proposalRecord
            }
        }

        // 5. リードを排他的に「体験確定」へ更新（assigned_coach_id IS NULL 条件で同時クリック競合を防止）
        const leadUpdatePayload: Record<string, any> = {
            assigned_coach_id: coachProfile.id,
            status: '体験確定',
            assigned_at: new Date().toISOString(),
            confirmed_datetime: confirmedDatetime,
            confirmed_location: confirmedLocation,
        }
        if (isLocationProposal && updatedLeadNotes !== lead.notes) {
            leadUpdatePayload.notes = updatedLeadNotes
        }

        const { data: updatedLeadRows, error: updateLeadErr } = await supabaseAdmin
            .from('leads')
            .update(leadUpdatePayload)
            .eq('id', lead.id)
            .is('assigned_coach_id', null)
            .select('id')

        if (updateLeadErr) {
            console.error('[selfAssignLeadCore] Lead update error:', updateLeadErr)
            return { success: false, error: 'アサイン状態の更新に失敗しました。' }
        }
        if (!updatedLeadRows || updatedLeadRows.length === 0) {
            return { success: false, error: 'この案件は直前に他のコーチがアサイン済みとなりました。' }
        }

        const coachName = coachProfile.full_name || '担当コーチ'

        // 6. 生徒マスタ照合・作成・Stripe顧客・student_coaches・LINE表示名同期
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
                    coach_id: coachProfile.id,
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
                    console.error('[selfAssignLeadCore] Stripe customer error:', stripeErr)
                }
            }

            const studentUpdatePayload: Record<string, any> = {
                coach_id: coachProfile.id,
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
            if (lead.name?.trim()) studentUpdatePayload.full_name = lead.name.trim()
            if (lead.full_name_kana?.trim()) studentUpdatePayload.full_name_kana = lead.full_name_kana.trim()
            if (lead.email?.trim()) studentUpdatePayload.contact_email = lead.email.trim()
            if (lead.phone?.trim()) studentUpdatePayload.contact_phone = lead.phone.trim()
            if (lead.birth_date) studentUpdatePayload.birth_date = lead.birth_date
            if (lead.gender) studentUpdatePayload.gender = lead.gender
            if (lead.second_student_name) studentUpdatePayload.second_student_name = lead.second_student_name
            if (lead.second_student_kana) studentUpdatePayload.second_student_name_kana = lead.second_student_kana
            if (lead.second_student_birth_date) {
                studentUpdatePayload.second_student_birth_date = lead.second_student_birth_date
            }
            if (lead.second_student_gender) {
                studentUpdatePayload.second_student_gender = lead.second_student_gender
            }

            await supabaseAdmin.from('students').update(studentUpdatePayload).eq('id', studentId)

            await supabaseAdmin
                .from('student_coaches')
                .upsert(
                    { student_id: studentId, coach_id: coachProfile.id, role: 'main' },
                    { onConflict: 'student_id,coach_id' }
                )

            if (resolvedStudentLineUserId) {
                const resolvedStudentName = (
                    studentUpdatePayload.full_name ||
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
                        coachId: coachProfile.id,
                        coachName,
                    },
                    explicitNameConfirmed: Boolean(lead.name && lead.name.trim()),
                }).catch((e) => console.warn('[selfAssignLeadCore] Display name sync warning:', e))
            }
        }

        // 7. 体験スケジュール作成 ＆ Googleカレンダー本登録
        const appUrl = resolveProposalAppUrl()
        const guideUrl = `${appUrl}/for-firsttime`

        const trialSchedule = await createTrialScheduleCore({
            supabaseAdmin,
            leadId: lead.id,
            coachId: coachProfile.id,
            coachName,
            studentId,
            studentName: lead.name || 'お客様',
            secondStudentName: lead.second_student_name,
            confirmedDate: confirmedDatetime,
            confirmedLocation,
            leadNotes: updatedLeadNotes,
            hasSecondStudent: Boolean(lead.second_student_name),
            splitIndividual: true,
        })

        const paymentLink = trialSchedule?.paymentLink || ''
        const amountStr = trialSchedule?.price ? trialSchedule.price.toLocaleString() : '6,000'

        // 8. 外部通知を並列実行（顧客LINE・顧客メール・全体スペース・管理者・担当コーチ確定通知）
        const notificationTasks: Promise<unknown>[] = []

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
                        confirmedDate: confirmedDatetime,
                        confirmedLocation,
                        amountStr,
                        coachLineUrl: coachProfile.line_friend_url || null,
                        paymentLink,
                        secondStudentSummary,
                        isReassign: false,
                        isLocationProposal,
                        locationProposalNote: locationProposalNote || null,
                        guideUrl,
                    })
                    const { lineService } = await import('@/lib/line')
                    const pushed = await lineService.pushMessages(targetLineUserId, messages, token)
                    if (pushed) {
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
                                lead_id: lead.id,
                                coach_id: coachProfile.id,
                                coach_name: coachName,
                                source: 'trial_assigned_card',
                            },
                        })
                    }
                })().catch((e) => console.error('[selfAssignLeadCore] Customer LINE error:', e))
            )
        }

        if (studentEmail && lead.send_customer_notification !== false) {
            notificationTasks.push(
                (async () => {
                    const { emailService } = await import('@/lib/email')
                    await emailService.sendTriggerEmail(
                        'trial_lesson_reserved',
                        studentEmail!,
                        {
                            name: lead.name || 'お客様',
                            lesson_date: confirmedDatetime,
                            trial_date: confirmedDatetime,
                            location: confirmedLocation,
                            coach_name: coachName,
                            amount: amountStr,
                            payment_link: paymentLink,
                            payment_url: paymentLink,
                            coach_line_url: coachProfile.line_friend_url || '',
                            guide_url: guideUrl,
                        },
                        undefined,
                        { forceEmail: true }
                    )
                })().catch((e) => console.error('[selfAssignLeadCore] Customer email error:', e))
            )
        }

        // 全体スペース募集終了通知 ＆ 管理者通知
        notificationTasks.push(
            (async () => {
                const targetWebhookIds = await getLeadBroadcastWebhookIdsCore(
                    supabaseAdmin,
                    lead.id,
                    lead.notification_webhook_id
                )
                if (targetWebhookIds.length > 0) {
                    const { data: webhooks } = await supabaseAdmin
                        .from('google_chat_webhooks')
                        .select('webhook_url')
                        .in('id', targetWebhookIds)

                    if (webhooks && webhooks.length > 0) {
                        const secondStudentText = lead.second_student_name
                            ? ` / 2人目: ${lead.second_student_name} 様`
                            : ''
                        const quoteLines = [
                            `> 📋 *【募集案件】*`,
                            `> ・名前： ${lead.name || '未設定'} 様${secondStudentText}`,
                            lead.area ? `> ・希望エリア： ${lead.area}` : null,
                            lead.datetime1 ? `> ・希望日時： ${lead.datetime1}` : null,
                        ]
                            .filter(Boolean)
                            .join('\n')
                        const closedMessage = `✅ *【募集終了】アサイン確定のお知らせ*\n以下の案件は担当者が決定いたしました。ご確認ありがとうございました。\n\n${quoteLines}`
                        await Promise.allSettled(
                            webhooks
                                .filter((wh: { webhook_url?: string | null }) => Boolean(wh.webhook_url))
                                .map((wh: { webhook_url: string }) =>
                                    sendGoogleChatMessage(wh.webhook_url, closedMessage)
                                )
                        )
                    }
                }

                const { data: assignedWebhookConfig } = await supabaseAdmin
                    .from('app_configs')
                    .select('value')
                    .eq('key', 'lead_assigned_webhook_url')
                    .maybeSingle()

                const adminWebhookUrl =
                    assignedWebhookConfig?.value ||
                    (await resolveAdminApprovalWebhookUrl(supabaseAdmin))

                if (adminWebhookUrl) {
                    const { data: additionalTemplateConfig } = await supabaseAdmin
                        .from('app_configs')
                        .select('value')
                        .eq('key', 'lead_assigned_additional_webhook_template')
                        .maybeSingle()

                    const secondStudentNameInfo = lead.second_student_name
                        ? `\n・2人目の名前： ${lead.second_student_name} 様`
                        : ''
                    const defaultAdminTemplate = `✅ *【アサイン確定のお知らせ】*\n・お客様： {{name}} 様{{second_student_info}}\n・担当コーチ： {{coach_name}} コーチ\n・確定日時： {{confirmed_datetime}}\n・確定場所： {{confirmed_location}}\n・体験料金： {{amount}}円`
                    let additionalMessage = (additionalTemplateConfig?.value || defaultAdminTemplate)
                        .replace(/\{\{name\}\}/g, lead.name || '未設定')
                        .replace(/\{\{coach_name\}\}/g, coachName)
                        .replace(/\{\{confirmed_datetime\}\}/g, confirmedDatetime)
                        .replace(/\{\{confirmed_location\}\}/g, confirmedLocation)
                        .replace(/\{\{second_student_info\}\}/g, secondStudentNameInfo)
                        .replace(/\{\{amount\}\}/g, amountStr)
                        .replace(/\{\{payment_link\}\}/g, paymentLink)
                        .replace(/\{\{payment_url\}\}/g, paymentLink)

                    if (isLocationProposal) {
                        additionalMessage += `\n🚗 コーチによる場所提案アサイン：${confirmedLocation}${locationProposalNote ? `（${locationProposalNote}）` : ''}`
                    }
                    await sendGoogleChatMessage(adminWebhookUrl, additionalMessage)
                }
            })().catch((e) => console.error('[selfAssignLeadCore] Broadcast/Admin GChat error:', e))
        )

        // 担当コーチへのポータルレスアサイン確定通知
        notificationTasks.push(
            notifyCoachAssignmentConfirmed({
                coachId: coachProfile.id,
                coachName,
                coachEmail: coachProfile.email || null,
                lead: { ...lead, notes: updatedLeadNotes },
                leadId: lead.id,
                studentId,
                studentName: lead.name || 'お客様',
                studentKana: lead.full_name_kana || null,
                scheduleId: trialSchedule?.scheduleId || null,
                confirmedDatetime,
                startTimeIso: trialSchedule?.startIso || null,
                endTimeIso: trialSchedule?.endIso || null,
                confirmedLocation,
                isCoachLocationProposal: isLocationProposal,
                locationProposalNote: locationProposalNote || null,
                priceInfo: `${amountStr}円`,
                sourceLabel: 'コーチによる案件アサイン確定',
            }).catch((e) => console.error('[selfAssignLeadCore] Coach confirm notify error:', e))
        )

        await Promise.allSettled(notificationTasks)

        // 9. 同一案件の仮押さえ日程提案を一括クローズ＆他コーチ解除通知
        await closePendingProposalsOnExternalAssign({
            supabaseAdmin,
            leadId: lead.id,
            leadName: lead.name || 'お客様',
            assignedCoachId: coachProfile.id,
            reasonLabel: 'お客様の希望日程にて担当コーチが確定いたしました。',
        })

        await recordLeadProposalEvent({
            supabaseAdmin,
            leadId: lead.id,
            actorType: 'coach',
            actorId: coachProfile.id,
            eventType: 'self_assigned',
            payload: {
                coach_id: coachProfile.id,
                coach_name: coachName,
                confirmed_datetime: confirmedDatetime,
                confirmed_location: confirmedLocation,
                is_location_proposal: isLocationProposal,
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
            // API Route からの呼び出し時用保護
        }

        return {
            success: true,
            studentId: studentId || undefined,
            scheduleId: trialSchedule?.scheduleId ?? null,
            confirmedDatetime,
            confirmedLocation,
        }
    } catch (err: unknown) {
        console.error('[selfAssignLeadCore] Unexpected error:', err)
        return {
            success: false,
            error: err instanceof Error ? err.message : 'アサイン処理中にエラーが発生しました。',
        }
    }
}

/**
 * 体験アサイン解除（キャンセル・辞退）共通コアエンジン
 * - 管理者による解除（募集開始へ戻す / 案件キャンセル）と、担当コーチによる自己辞退の双方に対応
 * - 本部＆コーチ双方のGoogleカレンダー予定削除、決済済スケジュールの保護、proposal_status 巻き戻し、
 *   前担当コーチへのキャンセル通知（Google Chat + HTMLメール(.ics CANCEL) + 個人LINE）を一括実行
 */
export async function cancelLeadAssignmentCore(params: {
    leadId: string
    nextStatus?: '募集開始' | 'キャンセル'
    reason?: string
    notifyCoach?: boolean
    cancelledByRole: 'admin' | 'coach'
    actorCoachId?: string
}): Promise<{
    success: boolean
    error?: string
    wasPaid?: boolean
    prevCoachId?: string | null
    calendarRemoved?: boolean
}> {
    const supabaseAdmin = createAdminClient()
    const nextStatus: '募集開始' | 'キャンセル' = params.nextStatus || '募集開始'
    const shouldNotifyCoach = params.notifyCoach !== false
    const cleanReason =
        (params.reason || '').trim() ||
        (params.cancelledByRole === 'coach'
            ? '担当コーチの都合によるアサイン辞退'
            : nextStatus === 'キャンセル'
              ? '体験お申し込みのキャンセル'
              : '事務局による日程・担当再調整のため')

    try {
        // 1. リード取得＆権限検証
        const { data: lead, error: leadErr } = await supabaseAdmin
            .from('leads')
            .select('*')
            .eq('id', params.leadId)
            .maybeSingle()

        if (leadErr || !lead) {
            return { success: false, error: '対象の案件が見つかりません。' }
        }

        const prevCoachId: string | null = lead.assigned_coach_id || null
        const previousDatetime: string | null = lead.confirmed_datetime || null
        const previousLocation: string | null =
            lead.confirmed_location || lead.lesson_location || null

        if (params.cancelledByRole === 'coach') {
            if (!prevCoachId || !params.actorCoachId || prevCoachId !== params.actorCoachId) {
                return {
                    success: false,
                    error: 'ご自身が担当確定している案件のみキャンセル（辞退）できます。',
                }
            }
        }

        if (!prevCoachId) {
            if (nextStatus === 'キャンセル' && lead.status !== 'キャンセル') {
                await supabaseAdmin
                    .from('leads')
                    .update({ status: 'キャンセル', proposal_status: 'none' })
                    .eq('id', lead.id)
                try {
                    revalidatePath('/admin/leads')
                    revalidatePath('/coach/leads')
                } catch {}
            }
            return {
                success: true,
                wasPaid: false,
                prevCoachId: null,
                calendarRemoved: false,
            }
        }

        // 2. 前担当コーチのプロフィール＆紐づく生徒レコードを取得
        const [{ data: prevCoachProfile }, matchedStudent] = await Promise.all([
            supabaseAdmin
                .from('profiles')
                .select('id, full_name, email')
                .eq('id', prevCoachId)
                .maybeSingle(),
            findStudentForLeadCore(supabaseAdmin, lead),
        ])

        const prevCoachName = prevCoachProfile?.full_name || '担当コーチ'

        // 3. 該当案件の体験スケジュールを確実に検索（旧バグ `.eq('status', 'pending')` を廃止）
        let trialSchedules: Array<{
            id: string
            coach_id: string
            student_id: string | null
            start_time: string
            end_time: string | null
            location: string | null
            title: string | null
            notes: string | null
            billing_status: string | null
            payment_intent_id: string | null
            is_reported: boolean | null
            google_event_id: string | null
        }> = []

        const { data: schedulesByLeadNote } = await supabaseAdmin
            .from('lesson_schedules')
            .select(
                'id, coach_id, student_id, start_time, end_time, location, title, notes, billing_status, payment_intent_id, is_reported, google_event_id'
            )
            .ilike('notes', `%案件ID: ${params.leadId}%`)
            .order('start_time', { ascending: true })

        if (schedulesByLeadNote && schedulesByLeadNote.length > 0) {
            trialSchedules = schedulesByLeadNote as typeof trialSchedules
        } else if (matchedStudent?.id) {
            const { data: fallbackSchedules } = await supabaseAdmin
                .from('lesson_schedules')
                .select(
                    'id, coach_id, student_id, start_time, end_time, location, title, notes, billing_status, payment_intent_id, is_reported, google_event_id, lesson_masters(is_trial)'
                )
                .eq('student_id', matchedStudent.id)
                .eq('coach_id', prevCoachId)
                .order('start_time', { ascending: true })

            trialSchedules = ((fallbackSchedules || []) as any[]).filter(
                (row) => row.lesson_masters?.is_trial === true
            )
        }

        const hasReportedSchedule = trialSchedules.some((s) => s.is_reported === true)
        if (params.cancelledByRole === 'coach' && hasReportedSchedule) {
            return {
                success: false,
                error: 'すでに実施報告済みの体験レッスンはキャンセルできません。事務局までご連絡ください。',
            }
        }

        const wasPaid = trialSchedules.some((s) => s.billing_status === 'paid')
        const primarySchedule = trialSchedules[0] || null
        let calendarRemoved = false

        // 決済済みスケジュール退避用の管理者ID（前コーチのスケジュール・iCalから外しつつ決済履歴を保持）
        let fallbackAdminCoachId: string | null = null
        if (wasPaid) {
            const { data: adminProfile } = await supabaseAdmin
                .from('profiles')
                .select('id')
                .in('role', ['admin', 'owner'])
                .neq('id', prevCoachId)
                .limit(1)
                .maybeSingle()
            fallbackAdminCoachId = adminProfile?.id || null
        }

        // 4. Googleカレンダー予定（本部＋コーチ個人）の削除 ＆ スケジュール削除/退避
        for (const ts of trialSchedules) {
            if (ts.is_reported) continue

            const removed = await cleanupScheduleCalendarEventsCore(supabaseAdmin, {
                id: ts.id,
                google_event_id: ts.google_event_id,
                coach_id: ts.coach_id || prevCoachId,
            })
            if (removed) {
                calendarRemoved = true
            }

            if (ts.billing_status === 'paid') {
                const jstNow = new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })
                const updatedNotes = `${ts.notes || ''}\n[アサイン解除済 (${jstNow}): 前担当=${prevCoachName} / 理由=${cleanReason}]`
                await supabaseAdmin
                    .from('lesson_schedules')
                    .update({
                        coach_id: fallbackAdminCoachId || ts.coach_id,
                        google_event_id: null,
                        title: `[アサイン解除・再調整待ち] ${lead.name || 'お客様'}様`,
                        notes: updatedNotes,
                    })
                    .eq('id', ts.id)
            } else {
                await supabaseAdmin.from('lesson_schedules').delete().eq('id', ts.id)
            }
        }

        // 5. leads レコードの巻き戻し（proposal_status も none へリセット）
        const leadResetPayload: Record<string, any> = {
            assigned_coach_id: null,
            status: nextStatus,
            assigned_at: null,
            confirmed_datetime: null,
            confirmed_location: null,
            proposal_status: 'none',
        }

        const { error: resetErr } = await supabaseAdmin
            .from('leads')
            .update(leadResetPayload)
            .eq('id', lead.id)

        if (resetErr) {
            const { proposal_status: _ignored, ...fallbackReset } = leadResetPayload
            const { error: fallbackErr } = await supabaseAdmin
                .from('leads')
                .update(fallbackReset)
                .eq('id', lead.id)
            if (fallbackErr) {
                throw fallbackErr
            }
        }

        // 6. lead_schedule_proposals の accepted 枠・前担当コーチの提案枠（およびキャンセル時は残存全アクティブ枠）をクローズ＆仮押さえ削除
        try {
            const { data: prevCoachOpenSlots } = await supabaseAdmin
                .from('lead_schedule_proposals')
                .select('id, coach_id, calendar_hold_event_id, formatted_datetime, location')
                .eq('lead_id', lead.id)
                .in('status', ['open', 'pending_admin'])

            const slotsToRelease = (prevCoachOpenSlots || []).filter(
                (p: any) =>
                    nextStatus === 'キャンセル' || String(p.coach_id) === String(prevCoachId)
            )

            if (slotsToRelease.length > 0) {
                await supabaseAdmin
                    .from('lead_schedule_proposals')
                    .update({
                        status: 'closed',
                        closed_reason: 'assignment_cancelled',
                    })
                    .in(
                        'id',
                        slotsToRelease.map((s: any) => s.id)
                    )

                const { deleteProposalCalendarHold } = await import('@/lib/proposal-availability')
                const holdResults = await Promise.allSettled(
                    slotsToRelease
                        .filter((s: any) => Boolean(s.calendar_hold_event_id))
                        .map((s: any) =>
                            deleteProposalCalendarHold({
                                coachId: s.coach_id,
                                calendarEventId: s.calendar_hold_event_id,
                                supabaseAdmin,
                            })
                        )
                )
                if (holdResults.some((r) => r.status === 'fulfilled' && r.value)) {
                    calendarRemoved = true
                }
            }

            await supabaseAdmin
                .from('lead_schedule_proposals')
                .update({
                    status: 'closed',
                    closed_reason: 'assignment_cancelled',
                })
                .eq('lead_id', lead.id)
                .eq('status', 'accepted')
        } catch {
            // マイグレーション未適用環境でも安全に継続
        }

        await recordLeadProposalEvent({
            supabaseAdmin,
            leadId: lead.id,
            actorType: params.cancelledByRole,
            actorId: params.actorCoachId || null,
            eventType: 'assignment_cancelled',
            payload: {
                prev_coach_id: prevCoachId,
                prev_coach_name: prevCoachName,
                previous_status: lead.status || null,
                previous_datetime: previousDatetime,
                previous_location: previousLocation,
                next_status: nextStatus,
                reason: cleanReason,
                was_paid: wasPaid,
                calendar_removed: calendarRemoved,
            },
        })

        // 7. students ＆ student_coaches の安全な解除（active 会員等のステータスは破壊しない）
        if (matchedStudent?.id) {
            const { data: currentStd } = await supabaseAdmin
                .from('students')
                .select('id, full_name, status, coach_id, line_user_id')
                .eq('id', matchedStudent.id)
                .maybeSingle()

            await supabaseAdmin
                .from('student_coaches')
                .delete()
                .eq('student_id', matchedStudent.id)
                .eq('coach_id', prevCoachId)

            const isTrialStageStatus =
                !currentStd?.status ||
                [
                    'applied',
                    'trial_consulting',
                    'trial_billed',
                    'trial_pending',
                    'friend_only',
                    'inquiry',
                    'inquired',
                ].includes(currentStd.status)

            const nextStudentStatus = isTrialStageStatus
                ? 'trial_pending'
                : currentStd!.status

            let nextStudentCoachId: string | null =
                currentStd?.coach_id === prevCoachId ? null : currentStd?.coach_id || null

            if (!isTrialStageStatus && nextStudentCoachId === null) {
                const { data: remainingRel } = await supabaseAdmin
                    .from('student_coaches')
                    .select('coach_id')
                    .eq('student_id', matchedStudent.id)
                    .limit(1)
                    .maybeSingle()
                if (remainingRel?.coach_id) {
                    nextStudentCoachId = remainingRel.coach_id
                }
            }

            await supabaseAdmin
                .from('students')
                .update({
                    coach_id: nextStudentCoachId,
                    status: nextStudentStatus,
                })
                .eq('id', matchedStudent.id)

            const targetLineUserId = currentStd?.line_user_id || lead.line_user_id || null
            if (targetLineUserId) {
                await syncLineDisplayNameForStudent({
                    studentId: matchedStudent.id,
                    leadId: lead.id,
                    prev: {
                        name: currentStd?.full_name || lead.name,
                        lineUserId: targetLineUserId,
                        status: currentStd?.status || 'trial_billed',
                        coachId: currentStd?.coach_id || prevCoachId,
                    },
                    next: {
                        name: currentStd?.full_name || lead.name,
                        lineUserId: targetLineUserId,
                        status: nextStudentStatus,
                        coachId: nextStudentCoachId,
                        coachName: null,
                    },
                }).catch((e) =>
                    console.warn('[cancelLeadAssignmentCore] Student display name sync warning:', e)
                )
            }
        } else if (lead.line_user_id) {
            await syncLineDisplayNameForLead({
                leadId: lead.id,
                prev: {
                    name: lead.name,
                    lineUserId: lead.line_user_id,
                    status: lead.status,
                    coachId: prevCoachId,
                },
                next: {
                    name: lead.name,
                    lineUserId: lead.line_user_id,
                    status: nextStatus,
                    coachId: null,
                    coachName: null,
                },
            }).catch((e) =>
                console.warn('[cancelLeadAssignmentCore] Lead display name sync warning:', e)
            )
        }

        // 8. 前担当コーチへのキャンセル通知 ＆ 管理者/募集スペース通知を並列実行
        const notifyTasks: Promise<unknown>[] = []
        const wasConsultationOnly = lead.status === LEAD_CONSULTATION_STATUS

        if (shouldNotifyCoach) {
            notifyTasks.push(
                notifyCoachAssignmentCancelled({
                    coachId: prevCoachId,
                    coachName: prevCoachName,
                    coachEmail: prevCoachProfile?.email || null,
                    leadId: lead.id,
                    studentId: matchedStudent?.id || null,
                    scheduleId: primarySchedule?.id || null,
                    studentName: lead.name || 'お客様',
                    previousDatetime:
                        previousDatetime || (wasConsultationOnly ? '日程相談中（日時確定前）' : null),
                    previousStartTimeIso: primarySchedule?.start_time || null,
                    previousEndTimeIso: primarySchedule?.end_time || null,
                    previousLocation,
                    reason: cleanReason,
                    cancelledByLabel:
                        params.cancelledByRole === 'coach'
                            ? `${prevCoachName} コーチ（自己辞退）`
                            : '事務局（管理者）',
                    isReassigned: false,
                    calendarRemoved,
                }).catch((e) =>
                    console.error('[cancelLeadAssignmentCore] Coach cancel notify error:', e)
                )
            )
        }

        // 管理者スペース＆（旧式配信案件の場合の）全体スペース通知
        notifyTasks.push(
            (async () => {
                const actorSummary =
                    params.cancelledByRole === 'coach'
                        ? `🚨 *【コーチより${wasConsultationOnly ? '日程相談担当の辞退' : '体験アサイン辞退（キャンセル）'}】*`
                        : `❌ *【${wasConsultationOnly ? '日程相談担当の解除' : '体験アサイン解除'}（${nextStatus === 'キャンセル' ? '案件キャンセル' : '募集開始へ戻し'}）】*`

                const adminLines = [
                    actorSummary,
                    `・お客様： ${lead.name || '未設定'} 様`,
                    `・前担当コーチ： ${prevCoachName} コーチ`,
                    previousDatetime
                        ? `・解除前の日時： ${previousDatetime}`
                        : wasConsultationOnly
                          ? '・解除前の状態： 日程相談中（日時確定前）'
                          : null,
                    previousLocation ? `・解除前の場所： ${previousLocation}` : null,
                    `・理由： ${cleanReason}`,
                    `・解除後ステータス： ${nextStatus}`,
                    wasPaid
                        ? `⚠️ *事前決済済み（paid）の体験枠が存在します。* ${nextStatus === 'キャンセル' ? '決済管理画面より返金要否をご確認ください。' : '再アサイン時に決済情報が引き継がれます。'}`
                        : null,
                ]
                    .filter(Boolean)
                    .join('\n')

                const { data: assignedWebhookConfig } = await supabaseAdmin
                    .from('app_configs')
                    .select('value')
                    .eq('key', 'lead_assigned_webhook_url')
                    .maybeSingle()

                const adminWebhookUrl =
                    assignedWebhookConfig?.value ||
                    (await resolveAdminApprovalWebhookUrl(supabaseAdmin))

                if (adminWebhookUrl) {
                    await sendGoogleChatMessage(adminWebhookUrl, adminLines)
                }

                if (nextStatus === '募集開始') {
                    const targetWebhookIds = await getLeadBroadcastWebhookIdsCore(
                        supabaseAdmin,
                        lead.id,
                        lead.notification_webhook_id
                    )
                    if (targetWebhookIds.length > 0) {
                        const { data: webhooks } = await supabaseAdmin
                            .from('google_chat_webhooks')
                            .select('webhook_url')
                            .in('id', targetWebhookIds)

                        if (webhooks && webhooks.length > 0) {
                            const spaceMsg = `❌ *【体験アサイン解除】*\n案件のアサインが解除され、ステータスが「募集開始」に戻りました。再度アサインが可能です。\n\n・対象顧客： ${lead.name || '未設定'} 様`
                            await Promise.allSettled(
                                webhooks
                                    .filter((w: { webhook_url?: string | null }) => Boolean(w.webhook_url))
                                    .map((w: { webhook_url: string }) =>
                                        sendGoogleChatMessage(w.webhook_url, spaceMsg, `lead_${lead.id}`)
                                    )
                            )
                        }
                    }
                }
            })().catch((e) => console.error('[cancelLeadAssignmentCore] Admin GChat error:', e))
        )

        await Promise.allSettled(notifyTasks)

        try {
            revalidatePath('/coach/leads')
            revalidatePath('/admin/leads')
            revalidatePath('/coach/schedule')
            revalidatePath('/admin/schedule')
            if (matchedStudent?.id) {
                revalidatePath(`/customers/${matchedStudent.id}`)
                revalidatePath('/customers')
            }
        } catch {
            // API Route からの呼び出し時用保護
        }

        return {
            success: true,
            wasPaid,
            prevCoachId,
            calendarRemoved,
        }
    } catch (err: unknown) {
        console.error('[cancelLeadAssignmentCore] Unexpected error:', err)
        return {
            success: false,
            error: err instanceof Error ? err.message : 'アサイン解除処理中にエラーが発生しました。',
        }
    }
}

// ============================================================================
// Wave 3: 先行担当決定・日程相談モード（status = '日程相談中'）共通コア（Contract E）
// ============================================================================

export interface ConsultationMessageItem {
    id: string
    senderRole: 'customer' | 'coach' | 'admin' | 'system'
    senderName?: string | null
    message: string
    updatedAvailableTimes?: string | null
    createdAt: string
}

/**
 * Step 1: 担当コーチを先行決定して「日程相談中」へ移行する（請求・確定スケジュールはまだ作らず、コーチ公式LINEを開示）
 * - 女性コーチ希望・指名あり案件でコーチからの自己申告の場合は `pendingAdminApproval: true` で本部承認待ちにする
 */
export async function assignCoachForConsultationCore(params: {
    leadId: string
    coachId: string
    assignedByRole: 'coach' | 'admin'
    allowSensitiveOverride?: boolean
    note?: string | null
}): Promise<{
    success: boolean
    pendingAdminApproval?: boolean
    error?: string
    coachName?: string
    coachLineFriendUrl?: string | null
}> {
    const supabaseAdmin = createAdminClient()

    try {
        const [{ data: coachProfile, error: profileErr }, { data: lead, error: leadErr }] =
            await Promise.all([
                supabaseAdmin
                    .from('profiles')
                    .select('id, full_name, email, line_friend_url, role, status')
                    .eq('id', params.coachId)
                    .maybeSingle(),
                supabaseAdmin.from('leads').select('*').eq('id', params.leadId).maybeSingle(),
            ])

        if (profileErr || !coachProfile) {
            return { success: false, error: '指定されたコーチのプロフィールが見つかりません。' }
        }
        if (coachProfile.status && coachProfile.status !== 'active') {
            return { success: false, error: '現在有効なコーチアカウントではありません。' }
        }
        if (leadErr || !lead) {
            return { success: false, error: '対象の案件が見つかりません。' }
        }

        const coachName = coachProfile.full_name || '担当コーチ'
        const coachLineFriendUrl: string | null = coachProfile.line_friend_url || null
        const cleanNote = (params.note || '').trim() || null

        if (lead.status === '体験確定') {
            return { success: false, error: 'この案件はすでに体験日時が確定しています。' }
        }
        if (lead.status === 'キャンセル' || lead.status === '手動完了') {
            return { success: false, error: 'この案件は募集が終了しています。' }
        }

        // すでに同一コーチが「日程相談中」として担当している場合は冪等成功
        if (
            lead.status === LEAD_CONSULTATION_STATUS &&
            lead.assigned_coach_id &&
            String(lead.assigned_coach_id) === String(coachProfile.id)
        ) {
            return {
                success: true,
                coachName,
                coachLineFriendUrl,
            }
        }

        if (params.assignedByRole === 'coach' && lead.assigned_coach_id) {
            return {
                success: false,
                error: 'この案件はすでに他のコーチが担当しています。',
            }
        }

        // 女性コーチ希望・指名あり案件でのコーチ立候補は事務局承認待ちとして記録
        if (
            params.assignedByRole === 'coach' &&
            requiresConsultationAdminApproval(lead) &&
            !params.allowSensitiveOverride
        ) {
            await recordLeadProposalEvent({
                supabaseAdmin,
                leadId: lead.id,
                actorType: 'coach',
                actorId: coachProfile.id,
                eventType: 'consultation_claim_requested',
                payload: {
                    coach_id: coachProfile.id,
                    coach_name: coachName,
                    note: cleanNote,
                },
            })

            await recordCoachNotification({
                id: crypto.randomUUID(),
                coachId: coachProfile.id,
                leadId: lead.id,
                type: 'consultation_claim_requested',
                title: `日程相談の担当立候補（本部承認待ち）：${lead.name || 'お客様'} 様`,
                summary: `${coachName} コーチから日程相談の担当立候補が送信されました（女性希望・指名案件のため承認制）`,
                details: {
                    coachName,
                    customerName: lead.name || 'お客様',
                    area: lead.area || null,
                    note: cleanNote,
                },
                channels: { gchat: 'sent', email: 'skipped', line: 'skipped' },
            }).catch(() => {})

            try {
                const appUrl = resolveProposalAppUrl()
                const adminUrl = `${appUrl}/admin/leads?adjust_lead=${encodeURIComponent(lead.id)}`
                const { data: assignedWebhookConfig } = await supabaseAdmin
                    .from('app_configs')
                    .select('value')
                    .eq('key', 'lead_assigned_webhook_url')
                    .maybeSingle()
                const adminWebhookUrl =
                    assignedWebhookConfig?.value ||
                    (await resolveAdminApprovalWebhookUrl(supabaseAdmin))

                if (adminWebhookUrl) {
                    const msg = [
                        `🙋 *【承認待ち：日程相談の担当立候補】*`,
                        `・お客様：${lead.name || 'お客様'} 様（エリア：${lead.area || '未指定'}）`,
                        `・立候補コーチ：*${coachName} コーチ*`,
                        cleanNote ? `・コーチ補足：${cleanNote}` : null,
                        `・備考：女性コーチ希望または指名の記載があるため、事務局承認待ちとして受付しました。`,
                        `▼ 管理画面からワンクリックで担当承認する`,
                        adminUrl,
                    ]
                        .filter(Boolean)
                        .join('\n')
                    await sendGoogleChatMessage(adminWebhookUrl, msg)
                }
            } catch (adminChatErr) {
                console.warn('[assignCoachForConsultationCore] Admin GChat warning:', adminChatErr)
            }

            try {
                revalidatePath('/admin/leads')
                revalidatePath('/coach/leads')
            } catch {}

            return {
                success: true,
                pendingAdminApproval: true,
                coachName,
                coachLineFriendUrl,
            }
        }

        // 管理者による担当変更の場合、旧担当コーチがいればカレンダー・スケジュール退避と旧コーチ解除通知を行う
        const oldCoachId: string | null = lead.assigned_coach_id || null
        const isReassign = Boolean(oldCoachId && String(oldCoachId) !== String(coachProfile.id))
        let oldCoachProfile: { id: string; full_name: string | null; email: string | null } | null =
            null
        if (isReassign && oldCoachId) {
            const { data: oldProf } = await supabaseAdmin
                .from('profiles')
                .select('id, full_name, email')
                .eq('id', oldCoachId)
                .maybeSingle()
            oldCoachProfile = oldProf || null
        }

        const nowIso = new Date().toISOString()
        let claimQuery = supabaseAdmin
            .from('leads')
            .update({
                assigned_coach_id: coachProfile.id,
                status: LEAD_CONSULTATION_STATUS,
                assigned_at: nowIso,
                confirmed_datetime: null,
                confirmed_location: null,
            })
            .eq('id', lead.id)

        if (params.assignedByRole === 'coach') {
            claimQuery = claimQuery.is('assigned_coach_id', null)
        }

        const { data: updatedLeadRows, error: updateLeadErr } = await claimQuery.select('*')
        if (updateLeadErr) {
            console.error('[assignCoachForConsultationCore] Lead update error:', updateLeadErr)
            return { success: false, error: '担当状態の更新に失敗しました。' }
        }
        if (!updatedLeadRows || updatedLeadRows.length === 0) {
            return {
                success: false,
                error: 'この案件は直前に他のコーチが担当決定となりました。',
            }
        }

        const updatedLead = updatedLeadRows[0] || {
            ...lead,
            assigned_coach_id: coachProfile.id,
            status: LEAD_CONSULTATION_STATUS,
            assigned_at: nowIso,
            confirmed_datetime: null,
            confirmed_location: null,
        }

        // 生徒マスタ照合・作成（まだ決済発生前のため status は trial_pending を維持し、active 等は保護）
        let studentId: string | null = null
        const matchedStudent = await findStudentForLeadCore(supabaseAdmin, lead)
        if (matchedStudent) {
            studentId = matchedStudent.id
            const { data: currentStd } = await supabaseAdmin
                .from('students')
                .select('id, full_name, status, coach_id, line_user_id, notes')
                .eq('id', studentId)
                .maybeSingle()

            if (!lead.line_user_id && currentStd?.line_user_id) {
                updatedLead.line_user_id = currentStd.line_user_id
                await supabaseAdmin
                    .from('leads')
                    .update({ line_user_id: currentStd.line_user_id })
                    .eq('id', lead.id)
            }

            const isTrialStage =
                !currentStd?.status ||
                [
                    'applied',
                    'trial_pending',
                    'trial_consulting',
                    'friend_only',
                    'inquiry',
                    'inquired',
                ].includes(currentStd.status)

            await supabaseAdmin
                .from('students')
                .update({
                    coach_id: coachProfile.id,
                    status: isTrialStage ? 'trial_pending' : currentStd!.status,
                    notes: buildStudentNotesFromApplication(currentStd?.notes, {
                        skillLevel: lead.skill_level,
                        concern: lead.concern,
                        area: lead.area,
                        frequency: lead.frequency,
                        availableTimes: lead.available_times,
                        notes: lead.notes,
                    }),
                })
                .eq('id', studentId)

            if (isReassign && oldCoachId) {
                await supabaseAdmin
                    .from('student_coaches')
                    .delete()
                    .eq('student_id', studentId)
                    .eq('coach_id', oldCoachId)
            }
        } else {
            const { data: newStudent } = await supabaseAdmin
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
                    status: 'trial_pending',
                    coach_id: coachProfile.id,
                })
                .select('id')
                .maybeSingle()

            if (newStudent?.id) {
                studentId = newStudent.id
            }
        }

        if (studentId) {
            await supabaseAdmin
                .from('student_coaches')
                .upsert(
                    { student_id: studentId, coach_id: coachProfile.id, role: 'main' },
                    { onConflict: 'student_id,coach_id' }
                )
        }

        // 他コーチの競合日程提案のみクローズし、自身の提案枠は残す（proposal_status は confirmed にしない）
        await closePendingProposalsOnExternalAssign({
            supabaseAdmin,
            leadId: lead.id,
            leadName: lead.name || 'お客様',
            assignedCoachId: coachProfile.id,
            reasonLabel: '担当コーチが決定し、個別の体験日程相談に入りました。',
            skipSetProposalConfirmed: true,
            keepAssignedCoachOpenProposals: true,
        })

        const roundNo =
            typeof lead.proposal_round === 'number' && lead.proposal_round >= 1
                ? lead.proposal_round
                : 1
        const customerSelectUrl = buildCustomerScheduleSelectUrl(lead.id, roundNo)
        const assignedByLabel =
            params.assignedByRole === 'coach'
                ? `${coachName} コーチによる日程相談引き受け`
                : '事務局による日程相談担当アサイン'

        // コーチ通知・顧客（コーチ公式LINE先行案内＋Web相談URL）通知・全体スペース＆本部通知を並列実行
        const notifyTasks: Promise<unknown>[] = [
            notifyCoachConsultationAssigned({
                coachId: coachProfile.id,
                coachName,
                coachEmail: coachProfile.email || null,
                lead: updatedLead,
                studentId,
                assignedByLabel,
            }).catch((e) =>
                console.error('[assignCoachForConsultationCore] Coach notify error:', e)
            ),
            notifyCustomerConsultationAssigned({
                lead: updatedLead,
                coachId: coachProfile.id,
                coachName,
                coachLineFriendUrl,
                coachTitle: null,
                customerSelectUrl,
            }).catch((e) =>
                console.error('[assignCoachForConsultationCore] Customer notify error:', e)
            ),
            (async () => {
                const targetWebhookIds = await getLeadBroadcastWebhookIdsCore(
                    supabaseAdmin,
                    lead.id,
                    lead.notification_webhook_id
                )
                if (targetWebhookIds.length > 0) {
                    const { data: webhooks } = await supabaseAdmin
                        .from('google_chat_webhooks')
                        .select('webhook_url')
                        .in('id', targetWebhookIds)

                    if (webhooks && webhooks.length > 0) {
                        const quoteLines = [
                            `> 📋 *【募集案件】*`,
                            `> ・名前： ${lead.name || '未設定'} 様`,
                            lead.area ? `> ・希望エリア： ${lead.area}` : null,
                            lead.datetime1 ? `> ・希望日時： ${lead.datetime1}` : null,
                        ]
                            .filter(Boolean)
                            .join('\n')
                        const closedMessage = `🤝 *【担当決定・日程相談開始】*\n以下の案件は担当コーチが決定し、日程相談を開始いたしました。ご確認ありがとうございました。\n\n${quoteLines}`
                        await Promise.allSettled(
                            webhooks
                                .filter((wh: { webhook_url?: string | null }) =>
                                    Boolean(wh.webhook_url)
                                )
                                .map((wh: { webhook_url: string }) =>
                                    sendGoogleChatMessage(wh.webhook_url, closedMessage)
                                )
                        )
                    }
                }

                const { data: assignedWebhookConfig } = await supabaseAdmin
                    .from('app_configs')
                    .select('value')
                    .eq('key', 'lead_assigned_webhook_url')
                    .maybeSingle()
                const adminWebhookUrl =
                    assignedWebhookConfig?.value ||
                    (await resolveAdminApprovalWebhookUrl(supabaseAdmin))

                if (adminWebhookUrl) {
                    const adminMsg = [
                        `🤝 *【担当決定・日程相談開始（決済前）】*（${assignedByLabel}）`,
                        `・お客様： ${lead.name || 'お客様'} 様`,
                        `・担当コーチ： *${coachName} コーチ*`,
                        `・希望エリア： ${lead.area || '未指定'}`,
                        lead.available_times ? `・可能時間帯： ${lead.available_times}` : null,
                        coachLineFriendUrl
                            ? `・お客様へ担当コーチ公式LINE（${coachLineFriendUrl}）およびWeb日程相談ページを自動案内済みです。`
                            : `⚠️ 担当コーチの公式LINE URLが未設定のため、Web日程相談ページのみ案内しました。`,
                    ]
                        .filter(Boolean)
                        .join('\n')
                    await sendGoogleChatMessage(adminWebhookUrl, adminMsg)
                }
            })().catch((e) =>
                console.error('[assignCoachForConsultationCore] GChat notify error:', e)
            ),
        ]

        if (isReassign && oldCoachId) {
            notifyTasks.push(
                notifyCoachAssignmentCancelled({
                    coachId: oldCoachId,
                    coachName: oldCoachProfile?.full_name || '前担当コーチ',
                    coachEmail: oldCoachProfile?.email || null,
                    leadId: lead.id,
                    studentId,
                    studentName: lead.name || 'お客様',
                    previousDatetime: lead.confirmed_datetime || '日程相談中',
                    previousLocation: lead.confirmed_location || lead.lesson_location || null,
                    reason: '事務局による日程相談担当コーチの変更のため',
                    cancelledByLabel: '事務局（担当変更）',
                    isReassigned: true,
                    calendarRemoved: false,
                }).catch((e) =>
                    console.error('[assignCoachForConsultationCore] Old coach notify error:', e)
                )
            )
        }

        await Promise.allSettled(notifyTasks)

        await recordLeadProposalEvent({
            supabaseAdmin,
            leadId: lead.id,
            actorType: params.assignedByRole,
            actorId: coachProfile.id,
            eventType: 'consultation_assigned',
            payload: {
                coach_id: coachProfile.id,
                coach_name: coachName,
                coach_line_friend_url: coachLineFriendUrl,
                assigned_by_role: params.assignedByRole,
                note: cleanNote,
            },
        })

        if (cleanNote) {
            await recordLeadProposalEvent({
                supabaseAdmin,
                leadId: lead.id,
                actorType: params.assignedByRole,
                actorId: coachProfile.id,
                eventType: 'consultation_message',
                payload: {
                    sender_role: params.assignedByRole,
                    sender_name: params.assignedByRole === 'coach' ? `${coachName} コーチ` : '事務局',
                    message: cleanNote,
                    updated_available_times: null,
                },
            })
        }

        try {
            revalidatePath('/coach/leads')
            revalidatePath('/admin/leads')
            if (studentId) {
                revalidatePath(`/customers/${studentId}`)
                revalidatePath('/customers')
            }
        } catch {}

        return {
            success: true,
            pendingAdminApproval: false,
            coachName,
            coachLineFriendUrl,
        }
    } catch (err: unknown) {
        console.error('[assignCoachForConsultationCore] Unexpected error:', err)
        return {
            success: false,
            error:
                err instanceof Error ? err.message : '日程相談担当の設定中にエラーが発生しました。',
        }
    }
}

/**
 * Step 3: 「日程相談中」の案件について、合意した日時・プールで「体験確定」へ本確定する
 * - lesson_schedules（awaiting_payment）＋ 本部・コーチGoogleカレンダー本登録 ＋ 顧客への予約確定＆¥6,000決済リンク送信
 */
export async function finalizeConsultedLeadCore(params: {
    leadId: string
    coachId: string
    confirmedDate: string
    confirmedStartTime: string
    durationMinutes?: 60 | 90
    splitIndividual?: boolean
    confirmedLocation: string
    isLocationProposal?: boolean
    locationProposalNote?: string | null
    finalizedByRole: 'coach' | 'admin'
}): Promise<{
    success: boolean
    error?: string
    studentId?: string
    scheduleId?: string | null
    confirmedDatetime?: string
    confirmedLocation?: string
}> {
    const supabaseAdmin = createAdminClient()

    try {
        const [{ data: coachProfile, error: profileErr }, { data: lead, error: leadErr }] =
            await Promise.all([
                supabaseAdmin
                    .from('profiles')
                    .select('id, full_name, email, line_friend_url, role, status')
                    .eq('id', params.coachId)
                    .maybeSingle(),
                supabaseAdmin.from('leads').select('*').eq('id', params.leadId).maybeSingle(),
            ])

        if (profileErr || !coachProfile) {
            return { success: false, error: '担当コーチのプロフィールが見つかりません。' }
        }
        if (leadErr || !lead) {
            return { success: false, error: '対象の案件が見つかりません。' }
        }

        if (lead.status === '体験確定') {
            return { success: false, error: 'この案件はすでに体験確定済みです。' }
        }
        if (lead.status === 'キャンセル' || lead.status === '手動完了') {
            return { success: false, error: 'この案件は終了しています。' }
        }

        if (params.finalizedByRole === 'coach') {
            if (
                lead.status !== LEAD_CONSULTATION_STATUS ||
                !lead.assigned_coach_id ||
                String(lead.assigned_coach_id) !== String(coachProfile.id)
            ) {
                return {
                    success: false,
                    error: 'ご自身が「日程相談中」として担当している案件のみ本確定できます。',
                }
            }
        }

        const baseDuration: LessonDurationMinutes =
            params.durationMinutes ?? (isNinetyMinuteLead(lead.notes) ? 90 : 60)
        const rawDate = (params.confirmedDate || '').trim()
        const rawStart = (params.confirmedStartTime || '').trim()

        let confirmedDatetime = ''
        const dateMatch = rawDate.match(/^(\d{4}-\d{2}-\d{2})$/)
        const timeMatch = rawStart.match(/^(\d{1,2}):(\d{2})$/)

        if (dateMatch && timeMatch) {
            const hour = Math.min(22, Math.max(6, parseInt(timeMatch[1], 10)))
            const minute = Math.min(55, Math.max(0, parseInt(timeMatch[2], 10)))
            confirmedDatetime = buildConfirmedDateTime(dateMatch[1], hour, minute, baseDuration)
        } else if (hasConfirmedTimeRange(rawDate) && !isUndecidedScheduleLead({ datetime1: rawDate })) {
            confirmedDatetime = rawDate
        } else {
            const parsed = parseLeadDateTime(rawDate)
            if (parsed?.dateStr && timeMatch) {
                const hour = Math.min(22, Math.max(6, parseInt(timeMatch[1], 10)))
                const minute = Math.min(55, Math.max(0, parseInt(timeMatch[2], 10)))
                confirmedDatetime = buildConfirmedDateTime(
                    parsed.dateStr,
                    hour,
                    minute,
                    baseDuration
                )
            }
        }

        if (
            !confirmedDatetime ||
            !hasConfirmedTimeRange(confirmedDatetime) ||
            isUndecidedScheduleLead({ datetime1: confirmedDatetime })
        ) {
            return {
                success: false,
                error: 'お客様と合意した具体的なレッスン日（YYYY-MM-DD）および開始時刻（HH:MM）を指定してください。',
            }
        }

        const confirmedLocation = (params.confirmedLocation || '').trim()
        if (!confirmedLocation || isPlaceholderLocation(confirmedLocation)) {
            return {
                success: false,
                error: '具体的なレッスン会場（プール）を選択または入力してください。',
            }
        }

        const isLocationProposal = Boolean(params.isLocationProposal)
        const locationProposalNote = (params.locationProposalNote || '').trim() || null
        let updatedLeadNotes: string | null = lead.notes || null
        if (isLocationProposal) {
            const proposalRecord = `【コーチ提案会場】${confirmedLocation}${locationProposalNote ? `（${locationProposalNote}）` : ''}`
            if (!updatedLeadNotes || !updatedLeadNotes.includes(proposalRecord)) {
                updatedLeadNotes = updatedLeadNotes
                    ? `${updatedLeadNotes}\n${proposalRecord}`
                    : proposalRecord
            }
        }

        const nowIso = new Date().toISOString()
        const leadUpdatePayload: Record<string, any> = {
            assigned_coach_id: coachProfile.id,
            status: '体験確定',
            assigned_at: lead.assigned_at || nowIso,
            confirmed_datetime: confirmedDatetime,
            confirmed_location: confirmedLocation,
            proposal_status: 'confirmed',
        }
        if (isLocationProposal && updatedLeadNotes !== lead.notes) {
            leadUpdatePayload.notes = updatedLeadNotes
        }

        let finalizeQuery = supabaseAdmin
            .from('leads')
            .update(leadUpdatePayload)
            .eq('id', lead.id)
            .neq('status', '体験確定')

        if (params.finalizedByRole === 'coach') {
            finalizeQuery = finalizeQuery
                .eq('status', LEAD_CONSULTATION_STATUS)
                .eq('assigned_coach_id', coachProfile.id)
        }

        const { data: finalizedRows, error: finalizeErr } = await finalizeQuery.select('id')
        if (finalizeErr) {
            console.error('[finalizeConsultedLeadCore] Lead update error:', finalizeErr)
            return { success: false, error: '本確定の保存に失敗しました。' }
        }
        if (!finalizedRows || finalizedRows.length === 0) {
            return { success: false, error: 'この案件はすでに確定済みか、担当状態が変更されています。' }
        }

        const coachName = coachProfile.full_name || '担当コーチ'

        // 生徒マスタ更新（status: 'trial_billed' + Stripe Customer + student_coaches + LINE表示名）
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
            const { data: newStudent } = await supabaseAdmin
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
                    coach_id: coachProfile.id,
                })
                .select('id, contact_email, full_name')
                .maybeSingle()

            if (newStudent) {
                studentId = newStudent.id
                wasNewStudent = true
                if (newStudent.contact_email) studentEmail = newStudent.contact_email
            }
        }

        if (studentId) {
            const { data: currentStd } = await supabaseAdmin
                .from('students')
                .select(
                    'stripe_customer_id, full_name, contact_email, line_user_id, status, coach_id, notes'
                )
                .eq('id', studentId)
                .maybeSingle()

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
                    console.error('[finalizeConsultedLeadCore] Stripe customer error:', stripeErr)
                }
            }

            const isActiveRegular = ['active', 'paused'].includes(currentStd?.status || '')
            const nextStudentStatus = isActiveRegular ? currentStd!.status : 'trial_billed'

            const studentUpdatePayload: Record<string, any> = {
                coach_id: coachProfile.id,
                status: nextStudentStatus,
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
            if (lead.name?.trim()) studentUpdatePayload.full_name = lead.name.trim()
            if (lead.full_name_kana?.trim()) {
                studentUpdatePayload.full_name_kana = lead.full_name_kana.trim()
            }
            if (lead.email?.trim()) studentUpdatePayload.contact_email = lead.email.trim()
            if (lead.phone?.trim()) studentUpdatePayload.contact_phone = lead.phone.trim()
            if (lead.birth_date) studentUpdatePayload.birth_date = lead.birth_date
            if (lead.gender) studentUpdatePayload.gender = lead.gender
            if (lead.second_student_name) {
                studentUpdatePayload.second_student_name = lead.second_student_name
            }
            if (lead.second_student_kana) {
                studentUpdatePayload.second_student_name_kana = lead.second_student_kana
            }
            if (lead.second_student_birth_date) {
                studentUpdatePayload.second_student_birth_date = lead.second_student_birth_date
            }
            if (lead.second_student_gender) {
                studentUpdatePayload.second_student_gender = lead.second_student_gender
            }

            await supabaseAdmin.from('students').update(studentUpdatePayload).eq('id', studentId)

            await supabaseAdmin
                .from('student_coaches')
                .upsert(
                    { student_id: studentId, coach_id: coachProfile.id, role: 'main' },
                    { onConflict: 'student_id,coach_id' }
                )

            if (resolvedStudentLineUserId) {
                const resolvedStudentName = (
                    studentUpdatePayload.full_name ||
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
                        status: nextStudentStatus,
                        coachId: coachProfile.id,
                        coachName,
                    },
                    explicitNameConfirmed: Boolean(lead.name && lead.name.trim()),
                }).catch((e) =>
                    console.warn('[finalizeConsultedLeadCore] Display name sync warning:', e)
                )
            }
        }

        // 体験スケジュール作成＆Googleカレンダー本登録
        const appUrl = resolveProposalAppUrl()
        const guideUrl = `${appUrl}/for-firsttime`
        const splitIndividual = params.splitIndividual ?? true

        const trialSchedule = await createTrialScheduleCore({
            supabaseAdmin,
            leadId: lead.id,
            coachId: coachProfile.id,
            coachName,
            studentId,
            studentName: lead.name || 'お客様',
            secondStudentName: lead.second_student_name,
            confirmedDate: confirmedDatetime,
            confirmedLocation,
            leadNotes: updatedLeadNotes,
            hasSecondStudent: Boolean(lead.second_student_name),
            splitIndividual,
        })

        const paymentLink = trialSchedule?.paymentLink || ''
        const amountStr = trialSchedule?.price ? trialSchedule.price.toLocaleString() : '6,000'

        // 残存する仮押さえ提案枠（担当コーチ自身の仮押さえも含む）を一括クローズ＆カレンダー仮押さえ削除
        await closePendingProposalsOnExternalAssign({
            supabaseAdmin,
            leadId: lead.id,
            leadName: lead.name || 'お客様',
            assignedCoachId: coachProfile.id,
            reasonLabel: '日程相談にて体験日時が正式確定いたしました。',
        })

        // 顧客（予約確定＆決済カード・メール）・担当コーチ（.ics付確定通知）・本部へ並列通知
        const notifyTasks: Promise<unknown>[] = []
        const targetLineUserId = lead.line_user_id || resolvedStudentLineUserId

        if (targetLineUserId && lead.send_customer_notification !== false) {
            notifyTasks.push(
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
                        confirmedDate: confirmedDatetime,
                        confirmedLocation,
                        amountStr,
                        coachLineUrl: coachProfile.line_friend_url || null,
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
                            studentId: studentId || null,
                            displayName: lead.name || 'お客様',
                            direction: 'outbound',
                            senderType: 'system_auto',
                            messageType: 'direct_chat',
                            messageText: historyText,
                            senderLabel: '体験確定・お支払い案内',
                            status: 'sent',
                            metadata: {
                                lead_id: lead.id,
                                coach_id: coachProfile.id,
                                coach_name: coachName,
                                source: 'trial_consultation_finalized_card',
                            },
                        })
                    }
                })().catch((e) =>
                    console.error('[finalizeConsultedLeadCore] Customer LINE error:', e)
                )
            )
        }

        if (studentEmail && lead.send_customer_notification !== false) {
            notifyTasks.push(
                (async () => {
                    const { emailService } = await import('@/lib/email')
                    await emailService.sendTriggerEmail(
                        'trial_lesson_reserved',
                        studentEmail!,
                        {
                            name: lead.name || 'お客様',
                            lesson_date: confirmedDatetime,
                            trial_date: confirmedDatetime,
                            location: confirmedLocation,
                            coach_name: coachName,
                            amount: amountStr,
                            payment_link: paymentLink,
                            payment_url: paymentLink,
                            coach_line_url: coachProfile.line_friend_url || '',
                            guide_url: guideUrl,
                        },
                        undefined,
                        { forceEmail: true }
                    )
                })().catch((e) =>
                    console.error('[finalizeConsultedLeadCore] Customer email error:', e)
                )
            )
        }

        notifyTasks.push(
            notifyCoachAssignmentConfirmed({
                coachId: coachProfile.id,
                coachName,
                coachEmail: coachProfile.email || null,
                lead: { ...lead, notes: updatedLeadNotes },
                leadId: lead.id,
                studentId,
                studentName: lead.name || 'お客様',
                studentKana: lead.full_name_kana || null,
                scheduleId: trialSchedule?.scheduleId || null,
                confirmedDatetime,
                startTimeIso: trialSchedule?.startIso || null,
                endTimeIso: trialSchedule?.endIso || null,
                confirmedLocation,
                isCoachLocationProposal: isLocationProposal,
                locationProposalNote,
                priceInfo: `${amountStr}円`,
                sourceLabel:
                    params.finalizedByRole === 'coach'
                        ? '日程相談からの体験日時本確定（コーチ確定）'
                        : '日程相談からの体験日時本確定（事務局確定）',
            }).catch((e) =>
                console.error('[finalizeConsultedLeadCore] Coach confirm notify error:', e)
            )
        )

        notifyTasks.push(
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
                        params.finalizedByRole === 'coach'
                            ? `${coachName} コーチが確定入力`
                            : '管理画面より本確定'
                    const msg = [
                        `✅ *【日程相談完了 → 体験確定】*（${viaLabel}）`,
                        `・お客様：${lead.name || 'お客様'} 様`,
                        `・担当コーチ：${coachName} コーチ`,
                        `・確定日時：${confirmedDatetime}`,
                        `・確定場所：${confirmedLocation}`,
                        `・体験料金：${amountStr}円（お客様へ決済リンク送信済）`,
                    ].join('\n')
                    await sendGoogleChatMessage(adminWebhookUrl, msg)
                }
            })().catch((e) => console.error('[finalizeConsultedLeadCore] Admin GChat error:', e))
        )

        await Promise.allSettled(notifyTasks)

        await recordLeadProposalEvent({
            supabaseAdmin,
            leadId: lead.id,
            actorType: params.finalizedByRole,
            actorId: coachProfile.id,
            eventType: 'consultation_finalized',
            payload: {
                coach_id: coachProfile.id,
                coach_name: coachName,
                confirmed_datetime: confirmedDatetime,
                confirmed_location: confirmedLocation,
                schedule_id: trialSchedule?.scheduleId || null,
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
        } catch {}

        return {
            success: true,
            studentId: studentId || undefined,
            scheduleId: trialSchedule?.scheduleId ?? null,
            confirmedDatetime,
            confirmedLocation,
        }
    } catch (err: unknown) {
        console.error('[finalizeConsultedLeadCore] Unexpected error:', err)
        return {
            success: false,
            error: err instanceof Error ? err.message : '本確定処理中にエラーが発生しました。',
        }
    }
}

/**
 * Web日程相談スレッドへのメッセージ・希望条件追記投稿（顧客 ⇄ 担当コーチ／募集コーチ／管理者）
 */
export async function postConsultationMessageCore(params: {
    leadId: string
    senderRole: 'customer' | 'coach' | 'admin'
    senderId?: string | null
    senderName?: string | null
    message?: string | null
    updatedAvailableTimes?: string | null
}): Promise<{
    success: boolean
    error?: string
    notifiedCount?: number
}> {
    const supabaseAdmin = createAdminClient()
    const cleanMessage = (params.message || '').trim()
    const cleanAvail = (params.updatedAvailableTimes || '').trim()

    if (!cleanMessage && !cleanAvail) {
        return {
            success: false,
            error: 'メッセージまたはご希望の曜日・時間帯を入力してください。',
        }
    }

    try {
        const { data: lead, error: leadErr } = await supabaseAdmin
            .from('leads')
            .select('*')
            .eq('id', params.leadId)
            .maybeSingle()

        if (leadErr || !lead) {
            return { success: false, error: '対象の体験申込が見つかりませんでした。' }
        }

        let resolvedSenderName = (params.senderName || '').trim()
        let senderCoachLineUrl: string | null = null

        if (params.senderRole === 'customer') {
            if (!resolvedSenderName) {
                resolvedSenderName = `${formatCustomerFirstDisplayName(lead.name)} 様`
            }
        } else if (params.senderId) {
            const { data: senderProfile } = await supabaseAdmin
                .from('profiles')
                .select('id, full_name, line_friend_url')
                .eq('id', params.senderId)
                .maybeSingle()

            if (params.senderRole === 'coach') {
                if (
                    !lead.assigned_coach_id ||
                    String(lead.assigned_coach_id) !== String(params.senderId)
                ) {
                    return {
                        success: false,
                        error: '担当中の案件のみお客様へ返信メッセージを送信できます。',
                    }
                }
            }
            if (!resolvedSenderName) {
                resolvedSenderName =
                    senderProfile?.full_name ||
                    (params.senderRole === 'admin' ? '事務局' : '担当コーチ')
            }
            senderCoachLineUrl = senderProfile?.line_friend_url || null
        } else if (!resolvedSenderName) {
            resolvedSenderName = params.senderRole === 'admin' ? '事務局' : '担当コーチ'
        }

        let updatedLead = { ...lead }
        const nowIso = new Date().toISOString()

        if (params.senderRole === 'customer') {
            const mergedAvail = cleanAvail
                ? lead.available_times
                    ? `${lead.available_times}\n【追記】${cleanAvail}`
                    : cleanAvail
                : lead.available_times || null

            const noteSummary = [
                cleanAvail ? `希望条件：${cleanAvail}` : null,
                cleanMessage ? `相談内容：${cleanMessage}` : null,
            ]
                .filter(Boolean)
                .join(' / ')

            const leadPatch: Record<string, any> = {
                available_times: mergedAvail,
                proposal_customer_replied_at: nowIso,
                customer_reproposal_note: noteSummary || lead.customer_reproposal_note || null,
            }

            const { error: patchErr } = await supabaseAdmin
                .from('leads')
                .update(leadPatch)
                .eq('id', lead.id)
            if (patchErr && cleanAvail) {
                await supabaseAdmin
                    .from('leads')
                    .update({ available_times: mergedAvail })
                    .eq('id', lead.id)
            }

            updatedLead = { ...updatedLead, ...leadPatch }
        }

        await recordLeadProposalEvent({
            supabaseAdmin,
            leadId: lead.id,
            actorType: params.senderRole,
            actorId: params.senderRole === 'customer' ? null : params.senderId || null,
            eventType: 'consultation_message',
            payload: {
                sender_role: params.senderRole,
                sender_name: resolvedSenderName,
                message: cleanMessage,
                updated_available_times: cleanAvail || null,
            },
        })

        let notifiedCount = 0

        if (params.senderRole === 'customer') {
            // 1) 担当コーチが「日程相談中」として決定済ならその担当コーチへダイレクト通知
            if (lead.assigned_coach_id && lead.status === LEAD_CONSULTATION_STATUS) {
                const { data: assignedCoach } = await supabaseAdmin
                    .from('profiles')
                    .select('id, full_name, email')
                    .eq('id', lead.assigned_coach_id)
                    .maybeSingle()

                if (assignedCoach) {
                    await notifyCoachCustomerConsultationMessage({
                        coachId: assignedCoach.id,
                        coachName: assignedCoach.full_name || null,
                        coachEmail: assignedCoach.email || null,
                        lead: updatedLead,
                        message: cleanMessage || null,
                        updatedAvailableTimes: cleanAvail || null,
                        isBroadcastUpdate: false,
                    })
                    notifiedCount = 1
                }
            } else if (!lead.assigned_coach_id && lead.status === '募集開始') {
                // 2) 未アサイン募集中の場合は、最新条件で適合する全コーチへ条件追記ブロードキャスト通知
                const { selectMatchingCoachesForLead } = await import('@/lib/coach-matching')
                const matchRes = await selectMatchingCoachesForLead(updatedLead, supabaseAdmin)
                const results = await Promise.allSettled(
                    matchRes.selectedCoaches.map((cand) =>
                        notifyCoachCustomerConsultationMessage({
                            coachId: cand.coachId,
                            coachName: cand.coachName,
                            coachEmail: cand.coachEmail || null,
                            lead: updatedLead,
                            message: cleanMessage || null,
                            updatedAvailableTimes: cleanAvail || null,
                            isBroadcastUpdate: true,
                        })
                    )
                )
                notifiedCount = results.filter((r) => r.status === 'fulfilled').length
            }

            // 本部Google Chatへも共有
            try {
                const adminWebhookUrl = await resolveAdminApprovalWebhookUrl(supabaseAdmin)
                if (adminWebhookUrl) {
                    const appUrl = resolveProposalAppUrl()
                    const adminUrl = `${appUrl}/admin/leads?proposal_lead=${encodeURIComponent(lead.id)}`
                    await sendGoogleChatMessage(
                        adminWebhookUrl,
                        [
                            `💬 *【お客様よりWeb日程相談メッセージ・条件追記】*`,
                            `・お客様：${lead.name || 'お客様'} 様（状態：${lead.status || '新規'}）`,
                            cleanAvail ? `・追記された希望時間帯：${cleanAvail}` : null,
                            cleanMessage ? `・メッセージ：${cleanMessage}` : null,
                            notifiedCount > 0
                                ? `・コーチ（${notifiedCount}名）へ即時自動共有しました。`
                                : null,
                            `▼ 管理画面で確認: ${adminUrl}`,
                        ]
                            .filter(Boolean)
                            .join('\n')
                    )
                }
            } catch {}
        } else {
            // コーチまたは管理者からお客様への返信
            if (!senderCoachLineUrl && lead.assigned_coach_id) {
                const { data: assignedCoach } = await supabaseAdmin
                    .from('profiles')
                    .select('line_friend_url')
                    .eq('id', lead.assigned_coach_id)
                    .maybeSingle()
                senderCoachLineUrl = assignedCoach?.line_friend_url || null
            }

            const roundNo =
                typeof lead.proposal_round === 'number' && lead.proposal_round >= 1
                    ? lead.proposal_round
                    : 1
            const customerSelectUrl = buildCustomerScheduleSelectUrl(lead.id, roundNo)
            const replyText =
                cleanMessage || (cleanAvail ? `ご希望時間帯の確認：${cleanAvail}` : '')

            const sentRes = await notifyCustomerConsultationReply({
                lead: updatedLead,
                coachName: resolvedSenderName,
                coachLineFriendUrl: senderCoachLineUrl,
                message: replyText,
                customerSelectUrl,
            })
            notifiedCount = sentRes.lineSent || sentRes.emailSent ? 1 : 0
        }

        try {
            revalidatePath('/admin/leads')
            revalidatePath('/coach/leads')
            revalidatePath('/trial/select')
        } catch {}

        return {
            success: true,
            notifiedCount,
        }
    } catch (err: unknown) {
        console.error('[postConsultationMessageCore] Error:', err)
        return {
            success: false,
            error: err instanceof Error ? err.message : 'メッセージの送信に失敗しました。',
        }
    }
}

/**
 * 指定リードの日程相談メッセージスレッドを時系列昇順で取得する
 */
export async function listConsultationThreadCore(
    leadId: string
): Promise<ConsultationMessageItem[]> {
    if (!leadId) return []
    const supabaseAdmin = createAdminClient()

    try {
        const { data: rows, error } = await supabaseAdmin
            .from('lead_proposal_events')
            .select('id, actor_type, event_type, payload, created_at')
            .eq('lead_id', leadId)
            .in('event_type', [
                'consultation_message',
                'customer_declined',
                'proposal_batch_comment',
            ])
            .order('created_at', { ascending: true })
            .limit(100)

        if (error || !rows) return []

        const items: ConsultationMessageItem[] = []
        for (const row of rows as any[]) {
            const payload = (row.payload || {}) as Record<string, any>

            if (row.event_type === 'consultation_message') {
                const role = (payload.sender_role ||
                    row.actor_type ||
                    'system') as ConsultationMessageItem['senderRole']
                const msg = String(payload.message || '').trim()
                const avail =
                    typeof payload.updated_available_times === 'string' &&
                    payload.updated_available_times.trim()
                        ? payload.updated_available_times.trim()
                        : null
                if (!msg && !avail) continue
                items.push({
                    id: String(row.id),
                    senderRole: role,
                    senderName: payload.sender_name || null,
                    message: msg || (avail ? `ご希望曜日・時間帯を追記しました` : ''),
                    updatedAvailableTimes: avail,
                    createdAt: String(row.created_at),
                })
            } else if (row.event_type === 'customer_declined') {
                const slots = Array.isArray(payload.preferred_time_slots)
                    ? payload.preferred_time_slots.join('、')
                    : ''
                const note = String(payload.preferred_note || '').trim()
                if (!slots && !note) continue
                items.push({
                    id: String(row.id),
                    senderRole: 'customer',
                    senderName: 'お客様（別日程リクエスト）',
                    message: note || '別の日程・時間帯での再調整を希望されました',
                    updatedAvailableTimes: slots || null,
                    createdAt: String(row.created_at),
                })
            } else if (row.event_type === 'proposal_batch_comment') {
                const comment = String(payload.comment || '').trim()
                if (!comment) continue
                items.push({
                    id: String(row.id),
                    senderRole: 'coach',
                    senderName: payload.coach_name ? `${payload.coach_name} コーチ` : '担当コーチ',
                    message: comment,
                    updatedAvailableTimes: null,
                    createdAt: String(row.created_at),
                })
            }
        }

        return items
    } catch (err) {
        console.warn('[listConsultationThreadCore] Non-blocking warning:', err)
        return []
    }
}

/**
 * 未アサインのセンシティブ案件（女性希望・指名あり）に対するコーチからの「日程相談の担当立候補」一覧を取得する
 */
export async function listPendingConsultationClaimsCore(
    leadIds: string[]
): Promise<
    Record<
        string,
        Array<{ coachId: string; coachName: string; note?: string | null; requestedAt: string }>
    >
> {
    if (!Array.isArray(leadIds) || leadIds.length === 0) return {}
    const supabaseAdmin = createAdminClient()

    try {
        const targetIds = Array.from(new Set(leadIds.filter(Boolean))).slice(0, 300)
        const [{ data: leadsData }, { data: eventsData }] = await Promise.all([
            supabaseAdmin
                .from('leads')
                .select('id, assigned_coach_id, status')
                .in('id', targetIds),
            supabaseAdmin
                .from('lead_proposal_events')
                .select('lead_id, actor_id, payload, created_at')
                .in('lead_id', targetIds)
                .eq('event_type', 'consultation_claim_requested')
                .order('created_at', { ascending: true }),
        ])

        const openLeadIdSet = new Set<string>(
            ((leadsData || []) as any[])
                .filter(
                    (l) =>
                        !l.assigned_coach_id &&
                        l.status !== '体験確定' &&
                        l.status !== 'キャンセル' &&
                        l.status !== '手動完了'
                )
                .map((l) => String(l.id))
        )

        const result: Record<
            string,
            Array<{ coachId: string; coachName: string; note?: string | null; requestedAt: string }>
        > = {}

        for (const ev of (eventsData || []) as any[]) {
            const leadId = String(ev.lead_id || '')
            if (!openLeadIdSet.has(leadId)) continue
            const payload = (ev.payload || {}) as Record<string, any>
            const coachId = String(payload.coach_id || ev.actor_id || '')
            if (!coachId) continue

            const list = result[leadId] || []
            const existingIdx = list.findIndex((item) => item.coachId === coachId)
            const entry = {
                coachId,
                coachName: String(payload.coach_name || 'コーチ'),
                note: typeof payload.note === 'string' ? payload.note : null,
                requestedAt: String(ev.created_at),
            }
            if (existingIdx >= 0) {
                list[existingIdx] = entry
            } else {
                list.push(entry)
            }
            result[leadId] = list
        }

        return result
    } catch (err) {
        console.warn('[listPendingConsultationClaimsCore] Non-blocking warning:', err)
        return {}
    }
}

/**
 * 指定リードの各提案枠（proposalId）に紐づくコーチからの補足コメントマップを取得する
 */
export async function getProposalCoachCommentsCore(
    leadId: string
): Promise<Record<string, string>> {
    if (!leadId) return {}
    const supabaseAdmin = createAdminClient()

    try {
        const { data: rows, error } = await supabaseAdmin
            .from('lead_proposal_events')
            .select('proposal_id, payload, created_at')
            .eq('lead_id', leadId)
            .eq('event_type', 'proposal_batch_comment')
            .order('created_at', { ascending: true })

        if (error || !rows) return {}

        const map: Record<string, string> = {}
        for (const row of rows as any[]) {
            const payload = (row.payload || {}) as Record<string, any>
            const comment = typeof payload.comment === 'string' ? payload.comment.trim() : ''
            if (!comment) continue

            if (Array.isArray(payload.proposal_ids)) {
                for (const pid of payload.proposal_ids) {
                    if (typeof pid === 'string' && pid) {
                        map[pid] = comment
                    }
                }
            }
            if (typeof row.proposal_id === 'string' && row.proposal_id) {
                map[row.proposal_id] = comment
            }
        }
        return map
    } catch (err) {
        console.warn('[getProposalCoachCommentsCore] Non-blocking warning:', err)
        return {}
    }
}
