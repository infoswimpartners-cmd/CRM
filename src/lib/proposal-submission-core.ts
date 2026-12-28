import { createAdminClient } from '@/lib/supabase/admin'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import { notifyCoachCustomerConsultationMessage } from '@/lib/coach-notification-dispatcher'
import { hasFemaleOrNominationRequest } from '@/lib/trial-booking-gchat-card'
import {
    LEAD_CONSULTATION_STATUS,
    buildProposalSlotTimes,
    formatCustomerFirstDisplayName,
    formatProposalDeadlineJst,
    resolveLeadBaseDuration,
    sanitizeProposalPresetTags,
} from '@/lib/lead-schedule-proposal'
import {
    checkCoachSlotAvailability,
    createProposalCalendarHold,
    deleteProposalCalendarHold,
    type ReleasedProposalHold,
    type SlotConflictDetail,
} from '@/lib/proposal-availability'
import {
    dispatchProposalsToCustomerCore,
    getLeadProposalAutomationSettings,
    notifyAdminOfNewScheduleProposals,
    recordLeadProposalEvent,
    resolveAdminApprovalWebhookUrl,
} from '@/lib/lead-assignment-core'
import { resolveProposalAppUrl } from '@/lib/proposal-token'

/**
 * 提案枠の登録・取り下げ・顧客再調整リクエストの共通コアロジック
 * （コーチログイン画面・ログイン不要クイックURL・管理者代理登録の3経路から共用）
 */

export interface ProposalSlotSubmitInput {
    dateStr: string
    startHour: number
    startMinute: number
    location: string
    isLocationProposal?: boolean
    locationProposalNote?: string | null
    splitIndividual?: boolean
    presetTags?: string[]
    ttlHours?: number
}

export interface SubmitScheduleProposalsResult {
    success: boolean
    createdCount: number
    requiresAdminApproval: boolean
    autoDispatchedToCustomer?: boolean
    createdProposals: Array<{
        id: string
        formattedDatetime: string
        location: string
        expiresAt: string
        expiresAtLabel: string
        calendarHoldCreated: boolean
    }>
    bufferWarnings: Array<{ slotIndex: number; warnings: SlotConflictDetail[] }>
    error?: string
    conflictDetails?: Array<{ slotIndex: number; conflicts: SlotConflictDetail[] }>
}

const MAX_SLOTS_PER_SUBMISSION = 5

/**
 * コーチ（または管理者代理）による日程候補枠の一括登録
 */
export async function submitScheduleProposalsCore(params: {
    leadId: string
    coachId: string
    proposedByRole: 'coach' | 'admin'
    proposedByUserId: string
    slots: ProposalSlotSubmitInput[]
    /** コーチからお客様へ添える補足コメント（日程相談回答や時間帯アドバイス等） */
    coachComment?: string | null
    /** 管理者代理登録時に即座に open 状態で登録するか */
    forceOpenStatus?: boolean
    skipAdminNotification?: boolean
    siteUrl?: string
    supabaseAdmin?: ReturnType<typeof createAdminClient>
}): Promise<SubmitScheduleProposalsResult> {
    const supabaseAdmin = params.supabaseAdmin || createAdminClient()

    if (!Array.isArray(params.slots) || params.slots.length === 0) {
        return {
            success: false,
            createdCount: 0,
            requiresAdminApproval: true,
            createdProposals: [],
            bufferWarnings: [],
            error: '提案する日程候補を1件以上入力してください。',
        }
    }

    if (params.slots.length > MAX_SLOTS_PER_SUBMISSION) {
        return {
            success: false,
            createdCount: 0,
            requiresAdminApproval: true,
            createdProposals: [],
            bufferWarnings: [],
            error: `一度に提案できる候補枠は最大${MAX_SLOTS_PER_SUBMISSION}件までです。`,
        }
    }

    // 1. リード・コーチ・設定を並列取得
    const [leadRes, coachRes, settings] = await Promise.all([
        supabaseAdmin.from('leads').select('*').eq('id', params.leadId).maybeSingle(),
        supabaseAdmin
            .from('profiles')
            .select('id, full_name, status')
            .eq('id', params.coachId)
            .maybeSingle(),
        getLeadProposalAutomationSettings(supabaseAdmin),
    ])

    const lead = leadRes.data
    const coach = coachRes.data

    if (!lead) {
        return {
            success: false,
            createdCount: 0,
            requiresAdminApproval: true,
            createdProposals: [],
            bufferWarnings: [],
            error: '対象の案件が見つかりません。',
        }
    }

    const isAssignedConsultingCoach =
        lead.status === LEAD_CONSULTATION_STATUS &&
        Boolean(lead.assigned_coach_id) &&
        String(lead.assigned_coach_id) === String(params.coachId)

    if (lead.status === '体験確定' || (lead.assigned_coach_id && !isAssignedConsultingCoach)) {
        return {
            success: false,
            createdCount: 0,
            requiresAdminApproval: true,
            createdProposals: [],
            bufferWarnings: [],
            error: 'この案件はすでに担当コーチ・日程が確定しています。',
        }
    }

    if (!coach) {
        return {
            success: false,
            createdCount: 0,
            requiresAdminApproval: true,
            createdProposals: [],
            bufferWarnings: [],
            error: '指定されたコーチ情報が見つかりません。',
        }
    }

    const baseDuration = resolveLeadBaseDuration(lead.notes)
    const hasSecondStudent = Boolean(lead.second_student_name)
    const roundNo =
        typeof lead.proposal_round === 'number' && lead.proposal_round >= 1
            ? lead.proposal_round
            : 1

    // 2. 各枠の時刻計算・基本バリデーション・空き重複チェック
    const preparedSlots: Array<{
        slotIndex: number
        input: ProposalSlotSubmitInput
        location: string
        presetTags: string[]
        times: ReturnType<typeof buildProposalSlotTimes>
    }> = []

    const conflictDetails: Array<{ slotIndex: number; conflicts: SlotConflictDetail[] }> = []
    const bufferWarnings: Array<{ slotIndex: number; warnings: SlotConflictDetail[] }> = []

    for (let i = 0; i < params.slots.length; i++) {
        const slot = params.slots[i]
        const trimmedLocation = (slot.location || '').trim()
        if (!trimmedLocation) {
            return {
                success: false,
                createdCount: 0,
                requiresAdminApproval: true,
                createdProposals: [],
                bufferWarnings: [],
                error: `候補${i + 1}のレッスン会場を入力または選択してください。`,
            }
        }

        let times: ReturnType<typeof buildProposalSlotTimes>
        try {
            times = buildProposalSlotTimes({
                dateStr: slot.dateStr,
                startHour: slot.startHour,
                startMinute: slot.startMinute,
                baseDurationMinutes: baseDuration,
                hasSecondStudent,
                splitIndividual: slot.splitIndividual !== false,
                ttlHours: slot.ttlHours ?? settings.ttlHours,
            })
        } catch (err: unknown) {
            return {
                success: false,
                createdCount: 0,
                requiresAdminApproval: true,
                createdProposals: [],
                bufferWarnings: [],
                error: `候補${i + 1}：${err instanceof Error ? err.message : '日時設定が不正です'}`,
            }
        }

        // 同一送信内での枠重複チェック
        const selfOverlap = preparedSlots.some((prev) => {
            const pS = new Date(prev.times.startTimeIso).getTime()
            const pE = new Date(prev.times.endTimeIso).getTime()
            const cS = new Date(times.startTimeIso).getTime()
            const cE = new Date(times.endTimeIso).getTime()
            return cS < pE && pS < cE
        })
        if (selfOverlap) {
            return {
                success: false,
                createdCount: 0,
                requiresAdminApproval: true,
                createdProposals: [],
                bufferWarnings: [],
                error: `候補${i + 1}が他の入力候補と時間帯が重複しています。`,
            }
        }

        // コーチの既存予定・他案件仮提案・Googleカレンダーとの重複チェック
        const availability = await checkCoachSlotAvailability({
            coachId: params.coachId,
            startTimeIso: times.startTimeIso,
            endTimeIso: times.endTimeIso,
            supabaseAdmin,
        })

        if (!availability.available) {
            conflictDetails.push({ slotIndex: i, conflicts: availability.hardConflicts })
        }
        if (availability.bufferWarnings.length > 0) {
            bufferWarnings.push({ slotIndex: i, warnings: availability.bufferWarnings })
        }

        preparedSlots.push({
            slotIndex: i,
            input: slot,
            location: trimmedLocation,
            presetTags: sanitizeProposalPresetTags(slot.presetTags),
            times,
        })
    }

    if (conflictDetails.length > 0) {
        const first = conflictDetails[0]
        const summary = first.conflicts[0]?.summary || '既存予定'
        return {
            success: false,
            createdCount: 0,
            requiresAdminApproval: true,
            createdProposals: [],
            bufferWarnings,
            conflictDetails,
            error: `候補${first.slotIndex + 1}は「${summary}」と時間帯が重複しているため登録できません。別の日時をお選びください。`,
        }
    }

    // 3. 安全品質ゲート判定（「日程相談中」の担当コーチ本人からの送信は即時 open にして自動送信）
    const isFemaleOrNomination = hasFemaleOrNominationRequest(lead.notes)
    const allowAutoMode =
        !params.forceOpenStatus &&
        settings.autoSendEnabled &&
        lead.auto_proposal_enabled === true &&
        !isFemaleOrNomination
    const requiresAdminApproval =
        params.forceOpenStatus || isAssignedConsultingCoach ? false : !allowAutoMode
    const initialSlotStatus = requiresAdminApproval ? 'pending_admin' : 'open'

    // 4. Googleカレンダー仮押さえイベントを作成してDBへ保存
    const customerShortName = formatCustomerFirstDisplayName(lead.name)
    const createdProposals: SubmitScheduleProposalsResult['createdProposals'] = []

    for (const item of preparedSlots) {
        const calendarHoldEventId = await createProposalCalendarHold({
            coachId: params.coachId,
            leadId: lead.id,
            customerDisplayName: customerShortName,
            startTimeIso: item.times.startTimeIso,
            endTimeIso: item.times.endTimeIso,
            location: item.location,
            expiresAtIso: item.times.expiresAtIso,
            supabaseAdmin,
        })

        const { data: inserted, error: insertErr } = await supabaseAdmin
            .from('lead_schedule_proposals')
            .insert({
                lead_id: lead.id,
                coach_id: params.coachId,
                round_no: roundNo,
                start_time: item.times.startTimeIso,
                end_time: item.times.endTimeIso,
                duration_minutes: item.times.durationMinutes,
                formatted_datetime: item.times.formattedDatetime,
                location: item.location,
                is_location_proposal: Boolean(item.input.isLocationProposal),
                location_proposal_note: item.input.locationProposalNote?.trim() || null,
                split_individual: item.input.splitIndividual !== false,
                preset_tags: item.presetTags,
                calendar_hold_event_id: calendarHoldEventId,
                proposed_by_role: params.proposedByRole,
                proposed_by_user_id: params.proposedByUserId,
                status: initialSlotStatus,
                expires_at: item.times.expiresAtIso,
            })
            .select('id')
            .single()

        if (insertErr || !inserted) {
            // DB保存失敗時は作成したカレンダー仮押さえをロールバック削除
            if (calendarHoldEventId) {
                await deleteProposalCalendarHold({
                    coachId: params.coachId,
                    calendarEventId: calendarHoldEventId,
                    supabaseAdmin,
                })
            }
            console.error('[submitScheduleProposalsCore] Insert error:', insertErr)
            return {
                success: false,
                createdCount: createdProposals.length,
                requiresAdminApproval,
                createdProposals,
                bufferWarnings,
                error: '日程提案の保存に失敗しました。時間をおいて再度お試しください。',
            }
        }

        createdProposals.push({
            id: inserted.id,
            formattedDatetime: item.times.formattedDatetime,
            location: item.location,
            expiresAt: item.times.expiresAtIso,
            expiresAtLabel: formatProposalDeadlineJst(item.times.expiresAtIso),
            calendarHoldCreated: Boolean(calendarHoldEventId),
        })
    }

    // 4.5. コーチからの補足コメントがあれば proposal_batch_comment イベントに保存
    const cleanCoachComment = (params.coachComment || '').trim().slice(0, 400)
    if (cleanCoachComment && createdProposals.length > 0) {
        await recordLeadProposalEvent({
            supabaseAdmin,
            leadId: lead.id,
            proposalId: createdProposals[0]?.id || null,
            actorType: params.proposedByRole,
            actorId: params.proposedByUserId,
            eventType: 'proposal_batch_comment',
            payload: {
                proposal_ids: createdProposals.map((p) => p.id),
                coach_id: params.coachId,
                coach_name: coach.full_name || 'コーチ',
                comment: cleanCoachComment,
            },
        })
    }

    // 5. 「日程相談中」の担当コーチからの提案は即座にお客様へディスパッチ
    let autoDispatchedToCustomer = false
    if (isAssignedConsultingCoach && !params.forceOpenStatus && createdProposals.length > 0) {
        const dispatchRes = await dispatchProposalsToCustomerCore({
            leadId: lead.id,
            proposalIds: createdProposals.map((p) => p.id),
            adminMessage: cleanCoachComment || undefined,
            isReminder: false,
            actorType: 'system',
            actorId: params.coachId,
            siteUrl: params.siteUrl,
            supabaseAdmin,
        })
        autoDispatchedToCustomer = dispatchRes.success
    } else {
        // 通常募集モード時の leads.proposal_status 更新
        const now = new Date()
        const leadUpdates: Record<string, any> = {}
        if (requiresAdminApproval) {
            if (lead.proposal_status !== 'sent_to_customer') {
                leadUpdates.proposal_status = 'pending_admin'
            }
        } else if (!params.forceOpenStatus) {
            // 自動集約モード：初回提案なら集約タイマー（+batchDelayMinutes分）を設定
            if (lead.proposal_status !== 'sent_to_customer') {
                leadUpdates.proposal_status = 'collecting'
                if (!lead.proposal_notify_after) {
                    leadUpdates.proposal_notify_after = new Date(
                        now.getTime() + settings.batchDelayMinutes * 60 * 1000
                    ).toISOString()
                }
            }
        }

        if (Object.keys(leadUpdates).length > 0) {
            await supabaseAdmin.from('leads').update(leadUpdates).eq('id', lead.id)
        }
    }

    // 6. 監査ログ記録＆管理者への品質ゲート通知
    await recordLeadProposalEvent({
        supabaseAdmin,
        leadId: lead.id,
        proposalId: createdProposals[0]?.id || null,
        actorType: params.proposedByRole,
        actorId: params.proposedByUserId,
        eventType: 'proposed',
        payload: {
            coach_id: params.coachId,
            coach_name: coach.full_name,
            created_count: createdProposals.length,
            requires_admin_approval: requiresAdminApproval,
            auto_dispatched_to_customer: autoDispatchedToCustomer,
            coach_comment: cleanCoachComment || null,
            round_no: roundNo,
        },
    })

    if (!params.skipAdminNotification && params.proposedByRole === 'coach' && !autoDispatchedToCustomer) {
        await notifyAdminOfNewScheduleProposals({
            supabaseAdmin,
            lead,
            coachName: coach.full_name || 'コーチ',
            slots: createdProposals.map((p, idx) => ({
                formattedDatetime: p.formattedDatetime,
                location: p.location,
                isLocationProposal: Boolean(preparedSlots[idx]?.input.isLocationProposal),
                expiresAtLabel: p.expiresAtLabel,
            })),
            requiresAdminApproval,
            batchDelayMinutes: settings.batchDelayMinutes,
            siteUrl: params.siteUrl,
        })
    }

    return {
        success: true,
        createdCount: createdProposals.length,
        requiresAdminApproval,
        autoDispatchedToCustomer,
        createdProposals,
        bufferWarnings,
    }
}

/**
 * 提案枠を取り下げる（コーチ本人または管理者）
 * Googleカレンダーの仮押さえ予定も確実に削除する
 */
export async function withdrawScheduleProposalCore(params: {
    proposalId: string
    actorType: 'coach' | 'admin'
    actorId: string
    reason?: string
    supabaseAdmin?: ReturnType<typeof createAdminClient>
}): Promise<{ success: boolean; error?: string }> {
    const supabaseAdmin = params.supabaseAdmin || createAdminClient()

    const { data: proposal, error } = await supabaseAdmin
        .from('lead_schedule_proposals')
        .select('*')
        .eq('id', params.proposalId)
        .maybeSingle()

    if (error || !proposal) {
        return { success: false, error: '対象の提案枠が見つかりません。' }
    }

    if (params.actorType === 'coach' && proposal.coach_id !== params.actorId) {
        return { success: false, error: '他のコーチの提案枠は取り下げできません。' }
    }

    if (!['pending_admin', 'open'].includes(proposal.status)) {
        return { success: false, error: 'この提案枠はすでに確定または終了しています。' }
    }

    const { error: updateErr } = await supabaseAdmin
        .from('lead_schedule_proposals')
        .update({
            status: 'withdrawn',
            closed_reason:
                params.reason ||
                (params.actorType === 'admin' ? 'withdrawn_by_admin' : 'withdrawn_by_coach'),
        })
        .eq('id', proposal.id)

    if (updateErr) {
        return { success: false, error: '取り下げの更新に失敗しました。' }
    }

    if (proposal.calendar_hold_event_id) {
        await deleteProposalCalendarHold({
            coachId: proposal.coach_id,
            calendarEventId: proposal.calendar_hold_event_id,
            supabaseAdmin,
        })
    }

    // 同一リードに残存アクティブ枠が0件になった場合は proposal_status を整理
    const { count: remainingActive } = await supabaseAdmin
        .from('lead_schedule_proposals')
        .select('id', { count: 'exact', head: true })
        .eq('lead_id', proposal.lead_id)
        .in('status', ['pending_admin', 'open'])
        .gt('expires_at', new Date().toISOString())

    if ((remainingActive || 0) === 0) {
        await supabaseAdmin
            .from('leads')
            .update({
                proposal_status: 'none',
                proposal_notify_after: null,
            })
            .eq('id', proposal.lead_id)
            .is('assigned_coach_id', null)
    }

    await recordLeadProposalEvent({
        supabaseAdmin,
        leadId: proposal.lead_id,
        proposalId: proposal.id,
        actorType: params.actorType,
        actorId: params.actorId,
        eventType: 'withdrawn',
        payload: { reason: params.reason || null },
    })

    return { success: true }
}

/**
 * お客様が「どの日程も合わない（別の日程・時間帯を希望）」を送信した際の自動2周目ループ処理
 * - 既存 open 枠を declined_by_customer へ更新＆全仮押さえカレンダー削除
 * - 新希望条件を leads に追記し proposal_round + 1
 * - 2周目まではコーチへ再提案リンク通知、2回連続不成立（round >= 3）は管理者へエスカレーション
 */
export async function submitCustomerDeclineAndReproposeCore(params: {
    leadId: string
    preferredTimeSlots: string[]
    preferredNote?: string | null
    siteUrl?: string
    supabaseAdmin?: ReturnType<typeof createAdminClient>
}): Promise<{
    success: boolean
    escalated: boolean
    notifiedCoachCount: number
    error?: string
}> {
    const supabaseAdmin = params.supabaseAdmin || createAdminClient()

    const { data: lead, error: leadErr } = await supabaseAdmin
        .from('leads')
        .select('*')
        .eq('id', params.leadId)
        .maybeSingle()

    if (leadErr || !lead) {
        return {
            success: false,
            escalated: false,
            notifiedCoachCount: 0,
            error: '対象の体験申込が見つかりませんでした。',
        }
    }

    const isConsultingMode =
        lead.status === LEAD_CONSULTATION_STATUS && Boolean(lead.assigned_coach_id)

    if (lead.status === '体験確定' || (lead.assigned_coach_id && !isConsultingMode)) {
        return {
            success: false,
            escalated: false,
            notifiedCoachCount: 0,
            error: 'すでに日程が確定しているため変更できません。',
        }
    }

    const cleanedSlots = (params.preferredTimeSlots || [])
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 8)
    const cleanedNote = (params.preferredNote || '').trim().slice(0, 500)

    if (cleanedSlots.length === 0 && !cleanedNote) {
        return {
            success: false,
            escalated: false,
            notifiedCoachCount: 0,
            error: 'ご希望の曜日・時間帯、またはご要望を1つ以上入力してください。',
        }
    }

    // 1. 既存の open / pending_admin 枠をすべて辞退済みに更新し、仮押さえを解放
    const { data: activeProposals } = await supabaseAdmin
        .from('lead_schedule_proposals')
        .select('id, coach_id, calendar_hold_event_id, formatted_datetime, location')
        .eq('lead_id', lead.id)
        .in('status', ['open', 'pending_admin'])

    const involvedCoachIds = Array.from(
        new Set((activeProposals || []).map((p: { coach_id: string }) => p.coach_id))
    )

    if (activeProposals && activeProposals.length > 0) {
        const ids = activeProposals.map((p: { id: string }) => p.id)
        await supabaseAdmin
            .from('lead_schedule_proposals')
            .update({
                status: 'declined_by_customer',
                closed_reason: 'customer_requested_other_dates',
            })
            .in('id', ids)

        const holds: ReleasedProposalHold[] = activeProposals.map((p: any) => ({
            proposal_id: p.id,
            coach_id: p.coach_id,
            calendar_hold_event_id: p.calendar_hold_event_id || null,
            formatted_datetime: p.formatted_datetime,
            location: p.location,
        }))

        // 仮押さえカレンダーだけ先に自動削除（コーチ通知は下の再提案依頼に統合して1通にまとめる）
        await Promise.allSettled(
            holds
                .filter((h) => Boolean(h.calendar_hold_event_id))
                .map((h) =>
                    deleteProposalCalendarHold({
                        coachId: h.coach_id,
                        calendarEventId: h.calendar_hold_event_id,
                        supabaseAdmin,
                    })
                )
        )
    }

    // 2. ラウンド進行＆追加希望条件の保存
    const currentRound =
        typeof lead.proposal_round === 'number' && lead.proposal_round >= 1
            ? lead.proposal_round
            : 1
    const nextRound = currentRound + 1
    const shouldEscalate = !isConsultingMode && nextRound >= 3

    const summaryText = [
        cleanedSlots.length > 0 ? `希望時間帯：${cleanedSlots.join('、')}` : null,
        cleanedNote ? `補足：${cleanedNote}` : null,
    ]
        .filter(Boolean)
        .join(' / ')

    const mergedAvailableTimes = lead.available_times
        ? `${lead.available_times}\n【再希望(${currentRound}回目)】${summaryText}`
        : `【再希望(${currentRound}回目)】${summaryText}`

    const nowIso = new Date().toISOString()
    const nextLeadStatus = isConsultingMode
        ? LEAD_CONSULTATION_STATUS
        : shouldEscalate
          ? '調整中'
          : '募集開始'

    await supabaseAdmin
        .from('leads')
        .update({
            status: nextLeadStatus,
            proposal_round: nextRound,
            proposal_status: shouldEscalate ? 'escalated' : 'customer_reproposed',
            proposal_notify_after: null,
            proposal_escalated_at: shouldEscalate ? nowIso : lead.proposal_escalated_at,
            customer_reproposal_note: summaryText,
            available_times: mergedAvailableTimes,
        })
        .eq('id', lead.id)

    await recordLeadProposalEvent({
        supabaseAdmin,
        leadId: lead.id,
        actorType: 'customer',
        eventType: shouldEscalate ? 'escalated' : 'customer_declined',
        payload: {
            prev_round: currentRound,
            next_round: nextRound,
            preferred_time_slots: cleanedSlots,
            preferred_note: cleanedNote,
            escalated: shouldEscalate,
        },
    })

    const appUrl = resolveProposalAppUrl(params.siteUrl)
    const updatedLeadForMatch = {
        ...lead,
        status: nextLeadStatus,
        available_times: mergedAvailableTimes,
        customer_reproposal_note: summaryText,
    }

    // 3. 2回連続不成立時は管理者へエスカレーション
    if (shouldEscalate) {
        const adminWebhook = await resolveAdminApprovalWebhookUrl(supabaseAdmin)
        if (adminWebhook) {
            const adminUrl = `${appUrl}/admin/leads?proposal_lead=${encodeURIComponent(lead.id)}`
            await sendGoogleChatMessage(
                adminWebhook,
                [
                    '🚨 *【要介入：日程再調整エスカレーション】*',
                    `${lead.name || 'お客様'} 様の体験日程提案が2回連続でご都合に合いませんでした。`,
                    `・エリア：${lead.area || '未設定'}`,
                    `・お客様からの最新ご希望：${summaryText}`,
                    `▼ 管理画面で個別調整する\n${adminUrl}`,
                ].join('\n')
            )
        }
        return { success: true, escalated: true, notifiedCoachCount: 0 }
    }

    let notifiedCoachCount = 0
    if (isConsultingMode && lead.assigned_coach_id) {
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
                lead: updatedLeadForMatch,
                message: cleanedNote || '別の日程・時間帯での再提案リクエストが届きました。',
                updatedAvailableTimes: cleanedSlots.length > 0 ? cleanedSlots.join('、') : null,
                isBroadcastUpdate: false,
            })
            notifiedCoachCount = 1
        }
    } else {
        // 未アサイン募集開始時：1周目の参加コーチだけでなく、最新条件に適合する全エリア・曜日適合コーチへマルチチャネル通知
        const { selectMatchingCoachesForLead } = await import('@/lib/coach-matching')
        const matchRes = await selectMatchingCoachesForLead(updatedLeadForMatch, supabaseAdmin)
        const targetCoachMap = new Map<
            string,
            { coachId: string; coachName: string; coachEmail: string | null }
        >()

        for (const cand of matchRes.selectedCoaches) {
            targetCoachMap.set(cand.coachId, {
                coachId: cand.coachId,
                coachName: cand.coachName,
                coachEmail: cand.coachEmail || null,
            })
        }

        const missingInvolvedIds = involvedCoachIds.filter((id) => !targetCoachMap.has(id))
        if (missingInvolvedIds.length > 0) {
            const { data: extraProfiles } = await supabaseAdmin
                .from('profiles')
                .select('id, full_name, email')
                .in('id', missingInvolvedIds)
            for (const p of (extraProfiles || []) as Array<{
                id: string
                full_name: string | null
                email: string | null
            }>) {
                targetCoachMap.set(p.id, {
                    coachId: p.id,
                    coachName: p.full_name || 'コーチ',
                    coachEmail: p.email || null,
                })
            }
        }

        const targets = Array.from(targetCoachMap.values())
        const results = await Promise.allSettled(
            targets.map((t) =>
                notifyCoachCustomerConsultationMessage({
                    coachId: t.coachId,
                    coachName: t.coachName,
                    coachEmail: t.coachEmail,
                    lead: updatedLeadForMatch,
                    message:
                        cleanedNote ||
                        'お客様からご希望の曜日・時間帯が届きました。対応可能な候補日程のご提案または日程相談の担当引き受けをお願いします。',
                    updatedAvailableTimes: cleanedSlots.length > 0 ? cleanedSlots.join('、') : null,
                    isBroadcastUpdate: true,
                })
            )
        )
        notifiedCoachCount = results.filter((r) => r.status === 'fulfilled').length
    }

    // 管理者にも情報共有（対応状況の見える化）
    const adminWebhook = await resolveAdminApprovalWebhookUrl(supabaseAdmin)
    if (adminWebhook) {
        const adminUrl = `${appUrl}/admin/leads?proposal_lead=${encodeURIComponent(lead.id)}`
        await sendGoogleChatMessage(
            adminWebhook,
            [
                `🔄 *【日程再調整（${isConsultingMode ? '担当コーチへ共有' : `${nextRound}周目開始`}）】* ${lead.name || 'お客様'} 様`,
                `・お客様からの追加希望：${summaryText}`,
                `・対象コーチ（${notifiedCoachCount}名）へ条件更新＆再提案リンクを自動通知済みです。`,
                `▼ 管理画面で確認: ${adminUrl}`,
            ].join('\n')
        )
    }

    return {
        success: true,
        escalated: false,
        notifiedCoachCount,
    }
}
