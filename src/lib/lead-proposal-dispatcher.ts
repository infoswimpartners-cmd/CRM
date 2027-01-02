import { createAdminClient } from '@/lib/supabase/admin'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import {
    dispatchProposalsToCustomerCore,
    getLeadProposalAutomationSettings,
    recordLeadProposalEvent,
    resolveAdminApprovalWebhookUrl,
} from '@/lib/lead-assignment-core'
import {
    releaseCoachProposalHolds,
    type ReleasedProposalHold,
} from '@/lib/proposal-availability'
import {
    LEAD_CONSULTATION_STATUS,
    formatCustomerFirstDisplayName,
} from '@/lib/lead-schedule-proposal'
import { resolveProposalAppUrl } from '@/lib/proposal-token'
import { notifyCoachConsultationStalled } from '@/lib/coach-notification-dispatcher'

/**
 * 体験レッスン日程逆提案システム 定期バッチ処理（/api/cron/lead-proposal-dispatcher）
 *
 * 5つのジョブを冪等・安全に順次実行する:
 *   1. 期限切れ枠の自動失効 ＋ Googleカレンダー仮押さえ削除 ＋ コーチ解除通知
 *   2. 自動送信モード案件の集約ディスパッチ（proposal_notify_after <= now）
 *   3. 未回答かつ公式LINE返信なしの顧客への期限前リマインド（最大1回）
 *   4. 例外エスカレーション（24h提案0件 / 48h無反応・全失効）の管理者通知
 *   5. 「日程相談中」のまま48時間以上体験確定に至っていない案件の担当コーチ催促＋管理者通知（冪等1回）
 */

export interface LeadProposalBatchSummary {
    dryRun: boolean
    executedAt: string
    expiredSlotsCount: number
    deletedCalendarHoldsCount: number
    notifiedExpiredCoachesCount: number
    autoDispatchedLeadsCount: number
    remindedLeadsCount: number
    escalatedLeadsCount: number
    stalledConsultationLeadsCount?: number
    skippedDetails: string[]
    errors: string[]
}

/**
 * お客様が公式LINEへ1通でも返信した際に呼び出し、
 * 日程提案の自動リマインド対象から即座に除外する（誤爆リマインド防止）
 */
export async function markProposalCustomerLineReplied(
    lineUserId: string,
    supabaseAdmin?: ReturnType<typeof createAdminClient>
): Promise<number> {
    if (!lineUserId) return 0
    const client = supabaseAdmin || createAdminClient()
    const nowIso = new Date().toISOString()

    try {
        const { data: activeLeads, error } = await client
            .from('leads')
            .select('id')
            .eq('line_user_id', lineUserId)
            .is('assigned_coach_id', null)
            .in('proposal_status', ['sent_to_customer', 'collecting', 'pending_admin'])
            .is('proposal_customer_replied_at', null)

        if (error || !activeLeads || activeLeads.length === 0) {
            return 0
        }

        const ids = activeLeads.map((l: { id: string }) => l.id)
        await client
            .from('leads')
            .update({ proposal_customer_replied_at: nowIso })
            .in('id', ids)

        await Promise.allSettled(
            ids.map((leadId: string) =>
                recordLeadProposalEvent({
                    supabaseAdmin: client,
                    leadId,
                    actorType: 'customer',
                    eventType: 'customer_replied_on_line_reminder_stopped',
                    payload: { line_user_id: lineUserId },
                })
            )
        )

        return ids.length
    } catch (err) {
        // マイグレーション未適用環境でもLINE Webhookを止めない
        console.warn('[markProposalCustomerLineReplied] Non-blocking warning:', err)
        return 0
    }
}

/**
 * 顧客への期限前リマインド送信対象かどうかの純粋判定ヘルパー（単体テスト対象）
 */
export function shouldSendProposalReminder(params: {
    proposalStatus: string | null | undefined
    proposalLastSentAt: string | null | undefined
    proposalReminderSentAt: string | null | undefined
    proposalCustomerRepliedAt: string | null | undefined
    earliestSlotExpiresAt: string | null | undefined
    reminderHours: number
    nowDate?: Date
}): boolean {
    if (params.proposalStatus !== 'sent_to_customer') return false
    // すでにリマインド送信済みなら二度送らない
    if (params.proposalReminderSentAt) return false
    // 公式LINEへ直接返信済みの顧客には絶対にリマインドしない
    if (params.proposalCustomerRepliedAt) return false
    if (!params.proposalLastSentAt || !params.earliestSlotExpiresAt) return false

    const nowMs = (params.nowDate || new Date()).getTime()
    const sentMs = new Date(params.proposalLastSentAt).getTime()
    const expMs = new Date(params.earliestSlotExpiresAt).getTime()

    if (isNaN(sentMs) || isNaN(expMs) || expMs <= nowMs) return false

    const elapsedMs = nowMs - sentMs
    const remainingMs = expMs - nowMs

    // 送信から reminderHours（既定24h）経過、または回答期限まで残り6〜12時間（かつ送信から最低6時間経過）
    const reachedElapsed = elapsedMs >= params.reminderHours * 60 * 60 * 1000
    const nearDeadline =
        elapsedMs >= 6 * 60 * 60 * 1000 &&
        remainingMs <= 12 * 60 * 60 * 1000 &&
        remainingMs >= 60 * 60 * 1000

    return reachedElapsed || nearDeadline
}

/**
 * 例外エスカレーション対象かどうかの純粋判定ヘルパー（単体テスト対象）
 */
export function evaluateLeadEscalationReason(params: {
    leadStatus: string | null | undefined
    assignedCoachId: string | null | undefined
    proposalStatus: string | null | undefined
    proposalMode?: string | null
    proposalNotifyAfter?: string | null
    proposalEscalatedAt: string | null | undefined
    proposalLastSentAt: string | null | undefined
    proposalCustomerRepliedAt: string | null | undefined
    createdAt: string
    activeProposalCount: number
    totalProposalCount: number
    noOfferEscalateHours: number
    nowDate?: Date
}): { shouldEscalate: boolean; reasonCode: string | null; reasonLabel: string | null } {
    if (params.assignedCoachId || params.leadStatus === '体験確定') {
        return { shouldEscalate: false, reasonCode: null, reasonLabel: null }
    }
    if (
        params.proposalEscalatedAt ||
        params.proposalStatus === 'escalated' ||
        params.proposalStatus === 'dispatching'
    ) {
        return { shouldEscalate: false, reasonCode: null, reasonLabel: null }
    }

    const nowMs = (params.nowDate || new Date()).getTime()

    // 全コーチ一斉募集の待機期限内は24時間無提案エスカレーションで誤通知しない
    if (params.proposalMode === 'open_broadcast' && params.proposalStatus === 'collecting') {
        if (params.proposalNotifyAfter) {
            const notifyMs = new Date(params.proposalNotifyAfter).getTime()
            if (!isNaN(notifyMs) && notifyMs > nowMs) {
                return { shouldEscalate: false, reasonCode: null, reasonLabel: null }
            }
        }
    }

    // ケースA: 募集開始から一定時間（既定24h）経過してもアサインも提案も0件
    if (
        params.leadStatus === '募集開始' &&
        (params.proposalStatus === 'none' || !params.proposalStatus) &&
        params.totalProposalCount === 0
    ) {
        const createdMs = new Date(params.createdAt).getTime()
        if (!isNaN(createdMs) && nowMs - createdMs >= params.noOfferEscalateHours * 60 * 60 * 1000) {
            return {
                shouldEscalate: true,
                reasonCode: 'no_offer_timeout',
                reasonLabel: `募集開始から${params.noOfferEscalateHours}時間以上経過してもコーチからのアサイン・日程提案が0件です。`,
            }
        }
    }

    // ケースB: お客様へ提案送信後、全候補が期限切れまたは48時間無反応（LINE返信なし）
    if (params.proposalStatus === 'sent_to_customer' && !params.proposalCustomerRepliedAt) {
        if (params.activeProposalCount === 0) {
            return {
                shouldEscalate: true,
                reasonCode: 'all_proposals_expired',
                reasonLabel: 'お客様へお送りしたすべての候補日程が回答期限切れとなりました。',
            }
        }
        if (params.proposalLastSentAt) {
            const sentMs = new Date(params.proposalLastSentAt).getTime()
            if (!isNaN(sentMs) && nowMs - sentMs >= 48 * 60 * 60 * 1000) {
                return {
                    shouldEscalate: true,
                    reasonCode: 'customer_no_response_48h',
                    reasonLabel: '候補日程の送信から48時間以上経過していますが、お客様からのご回答・LINE返信が確認できていません。',
                }
            }
        }
    }

    return { shouldEscalate: false, reasonCode: null, reasonLabel: null }
}

/**
 * 定期バッチ処理のメインエントリポイント
 */
export async function runLeadProposalDispatcherBatch(options?: {
    dryRun?: boolean
    nowDate?: Date
    siteUrl?: string
}): Promise<LeadProposalBatchSummary> {
    const dryRun = Boolean(options?.dryRun)
    const now = options?.nowDate || new Date()
    const nowIso = now.toISOString()
    const supabaseAdmin = createAdminClient()

    const summary: LeadProposalBatchSummary = {
        dryRun,
        executedAt: nowIso,
        expiredSlotsCount: 0,
        deletedCalendarHoldsCount: 0,
        notifiedExpiredCoachesCount: 0,
        autoDispatchedLeadsCount: 0,
        remindedLeadsCount: 0,
        escalatedLeadsCount: 0,
        skippedDetails: [],
        errors: [],
    }

    const settings = await getLeadProposalAutomationSettings(supabaseAdmin)
    const appUrl = resolveProposalAppUrl(options?.siteUrl)

    // =========================================================================
    // Job 1: 期限切れ枠の自動失効 ＋ Googleカレンダー仮押さえ削除 ＋ コーチ解除通知
    // =========================================================================
    try {
        const { data: expiredProposals, error: expErr } = await supabaseAdmin
            .from('lead_schedule_proposals')
            .select('id, lead_id, coach_id, calendar_hold_event_id, formatted_datetime, location')
            .in('status', ['pending_admin', 'open'])
            .lte('expires_at', nowIso)
            .limit(200)

        if (expErr) {
            summary.errors.push(`Job1(expire) query error: ${expErr.message}`)
        } else if (expiredProposals && expiredProposals.length > 0) {
            summary.expiredSlotsCount = expiredProposals.length

            if (!dryRun) {
                const expIds = expiredProposals.map((p: { id: string }) => p.id)
                await supabaseAdmin
                    .from('lead_schedule_proposals')
                    .update({
                        status: 'expired',
                        closed_reason: 'ttl_expired',
                    })
                    .in('id', expIds)

                // リードごとにグルーピングして仮押さえカレンダー削除＆コーチ解除通知
                const byLead = new Map<string, ReleasedProposalHold[]>()
                for (const p of expiredProposals as any[]) {
                    const list = byLead.get(p.lead_id) || []
                    list.push({
                        proposal_id: p.id,
                        coach_id: p.coach_id,
                        calendar_hold_event_id: p.calendar_hold_event_id || null,
                        formatted_datetime: p.formatted_datetime,
                        location: p.location,
                    })
                    byLead.set(p.lead_id, list)
                }

                const leadIds = Array.from(byLead.keys())
                const { data: leadsData } = await supabaseAdmin
                    .from('leads')
                    .select('id, name')
                    .in('id', leadIds)
                const leadNameMap = new Map<string, string>()
                for (const l of (leadsData || []) as Array<{ id: string; name: string | null }>) {
                    leadNameMap.set(l.id, formatCustomerFirstDisplayName(l.name))
                }

                for (const [leadId, holds] of byLead.entries()) {
                    const released = await releaseCoachProposalHolds({
                        leadId,
                        leadDisplayName: leadNameMap.get(leadId) || 'お客様',
                        reasonLabel: '回答期限を過ぎたため、仮押さえ枠を自動解除いたしました。',
                        holds,
                        supabaseAdmin,
                    })
                    summary.deletedCalendarHoldsCount += released.deletedCalendarCount
                    summary.notifiedExpiredCoachesCount += released.notifiedCoachCount

                    await recordLeadProposalEvent({
                        supabaseAdmin,
                        leadId,
                        actorType: 'system',
                        eventType: 'expired',
                        payload: { expired_count: holds.length },
                    })
                }
            }
        }
    } catch (err: any) {
        summary.errors.push(`Job1(expire) exception: ${err?.message || String(err)}`)
    }

    // =========================================================================
    // Job 2: 自動送信モード案件の集約ディスパッチ（proposal_notify_after <= now）
    //        全コーチ募集（2日間待機）満了時は 1件以上なら自動送信、0件なら管理者へエスカレーション
    // =========================================================================
    try {
        const { data: collectingLeads, error: colErr } = await supabaseAdmin
            .from('leads')
            .select('id, name, area, lesson_location, proposal_mode, proposal_wait_hours')
            .is('assigned_coach_id', null)
            .eq('proposal_status', 'collecting')
            .eq('auto_proposal_enabled', true)
            .lte('proposal_notify_after', nowIso)
            .limit(50)

        if (colErr) {
            summary.errors.push(`Job2(autoDispatch) query error: ${colErr.message}`)
        } else if (collectingLeads && collectingLeads.length > 0) {
            const adminWebhookForTimeout = await resolveAdminApprovalWebhookUrl(supabaseAdmin)

            for (const lead of collectingLeads as Array<{
                id: string
                name: string | null
                area: string | null
                lesson_location: string | null
                proposal_mode?: string | null
                proposal_wait_hours?: number | null
            }>) {
                const { count: openCount } = await supabaseAdmin
                    .from('lead_schedule_proposals')
                    .select('id', { count: 'exact', head: true })
                    .eq('lead_id', lead.id)
                    .eq('status', 'open')
                    .gt('expires_at', nowIso)

                if ((openCount || 0) === 0) {
                    if (lead.proposal_mode === 'open_broadcast') {
                        if (dryRun) {
                            summary.escalatedLeadsCount++
                            continue
                        }
                        await supabaseAdmin
                            .from('leads')
                            .update({
                                proposal_status: 'escalated',
                                proposal_escalated_at: nowIso,
                                proposal_notify_after: null,
                            })
                            .eq('id', lead.id)
                            .eq('proposal_status', 'collecting')

                        if (adminWebhookForTimeout) {
                            const waitHours = lead.proposal_wait_hours || 48
                            const adminUrl = `${appUrl}/admin/leads?proposal_lead=${encodeURIComponent(lead.id)}`
                            await sendGoogleChatMessage(
                                adminWebhookForTimeout,
                                [
                                    '⚠️ *【要確認：全コーチ募集の待機期限終了（提案0件）】*',
                                    `・お客様：${lead.name || '未設定'} 様`,
                                    `・予定会場：${lead.lesson_location || '未設定'}`,
                                    `・状況：募集開始から${waitHours}時間待機しましたが、コーチからの日程提案が0件でした。`,
                                    '',
                                    `▼ 管理画面で代理提案・個別調整を行う\n${adminUrl}`,
                                ].join('\n')
                            )
                        }

                        await recordLeadProposalEvent({
                            supabaseAdmin,
                            leadId: lead.id,
                            actorType: 'system',
                            eventType: 'escalated',
                            payload: {
                                reason_code: 'open_broadcast_timeout_no_offer',
                                wait_hours: lead.proposal_wait_hours || 48,
                            },
                        })
                        summary.escalatedLeadsCount++
                    } else {
                        summary.skippedDetails.push(`autoDispatch lead=${lead.id}: no open proposals`)
                    }
                    continue
                }

                if (dryRun) {
                    summary.autoDispatchedLeadsCount++
                    continue
                }

                // 同時送信レース防止のため collecting -> dispatching へ原子的クレーム
                const { data: claimed } = await supabaseAdmin
                    .from('leads')
                    .update({ proposal_status: 'dispatching' })
                    .eq('id', lead.id)
                    .eq('proposal_status', 'collecting')
                    .select('id')

                if (!claimed || claimed.length === 0) {
                    summary.skippedDetails.push(`autoDispatch lead=${lead.id}: already claimed`)
                    continue
                }

                const res = await dispatchProposalsToCustomerCore({
                    leadId: lead.id,
                    isReminder: false,
                    actorType: 'system',
                    siteUrl: appUrl,
                    supabaseAdmin,
                })
                if (res.success) {
                    summary.autoDispatchedLeadsCount++
                } else {
                    // 送信失敗時はcollectingへ戻す
                    await supabaseAdmin
                        .from('leads')
                        .update({ proposal_status: 'collecting' })
                        .eq('id', lead.id)
                        .eq('proposal_status', 'dispatching')
                    summary.skippedDetails.push(
                        `autoDispatch lead=${lead.id}: ${res.error || 'skipped'}`
                    )
                }
            }
        }
    } catch (err: any) {
        summary.errors.push(`Job2(autoDispatch) exception: ${err?.message || String(err)}`)
    }

    // =========================================================================
    // Job 3: 未回答かつ公式LINE未返信の顧客への期限前リマインド（最大1回）
    // =========================================================================
    try {
        const { data: sentLeads, error: sentErr } = await supabaseAdmin
            .from('leads')
            .select(
                'id, name, proposal_status, proposal_last_sent_at, proposal_reminder_sent_at, proposal_customer_replied_at'
            )
            .is('assigned_coach_id', null)
            .eq('proposal_status', 'sent_to_customer')
            .is('proposal_reminder_sent_at', null)
            .is('proposal_customer_replied_at', null)
            .limit(100)

        if (sentErr) {
            summary.errors.push(`Job3(reminder) query error: ${sentErr.message}`)
        } else if (sentLeads && sentLeads.length > 0) {
            for (const lead of sentLeads as any[]) {
                const { data: openSlots } = await supabaseAdmin
                    .from('lead_schedule_proposals')
                    .select('id, expires_at')
                    .eq('lead_id', lead.id)
                    .eq('status', 'open')
                    .gt('expires_at', nowIso)
                    .order('expires_at', { ascending: true })

                const earliestExpiresAt = openSlots?.[0]?.expires_at || null
                const shouldRemind = shouldSendProposalReminder({
                    proposalStatus: lead.proposal_status,
                    proposalLastSentAt: lead.proposal_last_sent_at,
                    proposalReminderSentAt: lead.proposal_reminder_sent_at,
                    proposalCustomerRepliedAt: lead.proposal_customer_replied_at,
                    earliestSlotExpiresAt: earliestExpiresAt,
                    reminderHours: settings.reminderHours,
                    nowDate: now,
                })

                if (!shouldRemind) continue

                if (dryRun) {
                    summary.remindedLeadsCount++
                    continue
                }

                const res = await dispatchProposalsToCustomerCore({
                    leadId: lead.id,
                    isReminder: true,
                    actorType: 'system',
                    siteUrl: appUrl,
                    supabaseAdmin,
                })
                if (res.success) {
                    summary.remindedLeadsCount++
                } else {
                    summary.skippedDetails.push(`reminder lead=${lead.id}: ${res.error || 'skipped'}`)
                }
            }
        }
    } catch (err: any) {
        summary.errors.push(`Job3(reminder) exception: ${err?.message || String(err)}`)
    }

    // =========================================================================
    // Job 4: 例外エスカレーション（24h提案0件 / 48h無反応・全期限切れ）
    // =========================================================================
    try {
        // 直近14日以内の未アサイン・未エスカレーション案件のみを対象（古い過去案件の誤通知を防止）
        const fourteenDaysAgoIso = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString()

        const { data: candidateLeads, error: escErr } = await supabaseAdmin
            .from('leads')
            .select(
                'id, name, area, datetime1, status, assigned_coach_id, created_at, proposal_mode, proposal_status, proposal_notify_after, proposal_last_sent_at, proposal_escalated_at, proposal_customer_replied_at'
            )
            .is('assigned_coach_id', null)
            .is('proposal_escalated_at', null)
            .in('status', ['募集開始', '調整中'])
            .gte('created_at', fourteenDaysAgoIso)
            .limit(100)

        if (escErr) {
            summary.errors.push(`Job4(escalate) query error: ${escErr.message}`)
        } else if (candidateLeads && candidateLeads.length > 0) {
            const adminWebhookUrl = await resolveAdminApprovalWebhookUrl(supabaseAdmin)

            for (const lead of candidateLeads as any[]) {
                const { data: leadProposals } = await supabaseAdmin
                    .from('lead_schedule_proposals')
                    .select('id, status, expires_at')
                    .eq('lead_id', lead.id)

                const allList = leadProposals || []
                const activeCount = allList.filter(
                    (p: any) =>
                        ['open', 'pending_admin'].includes(p.status) &&
                        new Date(p.expires_at).getTime() > now.getTime()
                ).length

                const evalRes = evaluateLeadEscalationReason({
                    leadStatus: lead.status,
                    assignedCoachId: lead.assigned_coach_id,
                    proposalStatus: lead.proposal_status,
                    proposalMode: lead.proposal_mode,
                    proposalNotifyAfter: lead.proposal_notify_after,
                    proposalEscalatedAt: lead.proposal_escalated_at,
                    proposalLastSentAt: lead.proposal_last_sent_at,
                    proposalCustomerRepliedAt: lead.proposal_customer_replied_at,
                    createdAt: lead.created_at,
                    activeProposalCount: activeCount,
                    totalProposalCount: allList.length,
                    noOfferEscalateHours: settings.noOfferEscalateHours,
                    nowDate: now,
                })

                if (!evalRes.shouldEscalate || !evalRes.reasonLabel) continue

                if (dryRun) {
                    summary.escalatedLeadsCount++
                    continue
                }

                await supabaseAdmin
                    .from('leads')
                    .update({
                        proposal_status: 'escalated',
                        proposal_escalated_at: nowIso,
                    })
                    .eq('id', lead.id)

                if (adminWebhookUrl) {
                    const adminUrl = `${appUrl}/admin/leads?proposal_lead=${encodeURIComponent(lead.id)}`
                    await sendGoogleChatMessage(
                        adminWebhookUrl,
                        [
                            '⚠️ *【要確認：体験日程調整のエスカレーション】*',
                            `・お客様：${lead.name || '未設定'} 様`,
                            `・エリア：${lead.area || '未設定'}`,
                            `・第1希望：${lead.datetime1 || '未定'}`,
                            `・理由：${evalRes.reasonLabel}`,
                            '',
                            `▼ 管理画面で代理提案・直接調整を行う\n${adminUrl}`,
                        ].join('\n')
                    )
                }

                await recordLeadProposalEvent({
                    supabaseAdmin,
                    leadId: lead.id,
                    actorType: 'system',
                    eventType: 'escalated',
                    payload: {
                        reason_code: evalRes.reasonCode,
                        reason_label: evalRes.reasonLabel,
                    },
                })

                summary.escalatedLeadsCount++
            }
        }
    } catch (err: any) {
        summary.errors.push(`Job4(escalate) exception: ${err?.message || String(err)}`)
    }

    // =========================================================================
    // Job 5: 「日程相談中」48h停滞チェック（担当コーチへ本確定リマインド＋本部共有・冪等1回）
    // =========================================================================
    summary.stalledConsultationLeadsCount = 0
    try {
        const fortyEightHoursAgoIso = new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString()
        const fourteenDaysAgoIso = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString()

        const { data: stalledCandidates, error: stallErr } = await supabaseAdmin
            .from('leads')
            .select('*')
            .eq('status', LEAD_CONSULTATION_STATUS)
            .not('assigned_coach_id', 'is', null)
            .lte('assigned_at', fortyEightHoursAgoIso)
            .gte('created_at', fourteenDaysAgoIso)
            .limit(50)

        if (stallErr) {
            summary.errors.push(`Job5(stalledConsultation) query error: ${stallErr.message}`)
        } else if (stalledCandidates && stalledCandidates.length > 0) {
            const candidateLeadIds = stalledCandidates.map((l: any) => String(l.id))
            const { data: existingReminders } = await supabaseAdmin
                .from('lead_proposal_events')
                .select('lead_id')
                .in('lead_id', candidateLeadIds)
                .eq('event_type', 'consultation_stalled_reminder')

            const alreadyRemindedSet = new Set<string>(
                ((existingReminders || []) as any[]).map((r) => String(r.lead_id))
            )
            const adminWebhookUrl = await resolveAdminApprovalWebhookUrl(supabaseAdmin)

            for (const lead of stalledCandidates as any[]) {
                if (alreadyRemindedSet.has(String(lead.id))) continue

                const assignedMs = new Date(lead.assigned_at || lead.created_at).getTime()
                if (isNaN(assignedMs)) continue
                const elapsedHours = Math.max(
                    48,
                    Math.floor((now.getTime() - assignedMs) / (60 * 60 * 1000))
                )

                if (dryRun) {
                    summary.stalledConsultationLeadsCount =
                        (summary.stalledConsultationLeadsCount || 0) + 1
                    continue
                }

                const { data: coachProf } = await supabaseAdmin
                    .from('profiles')
                    .select('id, full_name, email')
                    .eq('id', lead.assigned_coach_id)
                    .maybeSingle()

                const coachName = coachProf?.full_name || '担当コーチ'

                await notifyCoachConsultationStalled({
                    coachId: String(lead.assigned_coach_id),
                    coachName,
                    coachEmail: coachProf?.email || null,
                    lead,
                    elapsedHours,
                })

                await recordLeadProposalEvent({
                    supabaseAdmin,
                    leadId: lead.id,
                    actorType: 'system',
                    eventType: 'consultation_stalled_reminder',
                    payload: {
                        coach_id: lead.assigned_coach_id,
                        coach_name: coachName,
                        elapsed_hours: elapsedHours,
                    },
                })

                if (adminWebhookUrl) {
                    const adminUrl = `${appUrl}/admin/leads?adjust_lead=${encodeURIComponent(lead.id)}`
                    await sendGoogleChatMessage(
                        adminWebhookUrl,
                        [
                            `⏰ *【要確認：「日程相談中」から${elapsedHours}時間未確定】*`,
                            `・お客様：${lead.name || '未設定'} 様（エリア：${lead.area || '未設定'}）`,
                            `・担当コーチ：${coachName} コーチ`,
                            `・担当コーチへ確定入力リマインドを自動送信しました。公式LINEのやり取り状況をご確認いただくか、必要に応じて再募集へ戻してください。`,
                            `▼ 管理画面で確認・操作する\n${adminUrl}`,
                        ].join('\n')
                    )
                }

                summary.stalledConsultationLeadsCount =
                    (summary.stalledConsultationLeadsCount || 0) + 1
            }
        }
    } catch (err: any) {
        summary.errors.push(`Job5(stalledConsultation) exception: ${err?.message || String(err)}`)
    }

    return summary
}
