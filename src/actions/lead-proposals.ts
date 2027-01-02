'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    acceptLeadScheduleProposalCore,
    dispatchProposalsToCustomerCore,
    getLeadProposalAutomationSettings,
    getProposalCoachCommentsCore,
    listConsultationThreadCore,
    listPendingConsultationClaimsCore,
    postConsultationMessageCore,
    startOpenScheduleProposalBroadcastCore,
    type ConsultationMessageItem,
} from '@/lib/lead-assignment-core'
import {
    submitScheduleProposalsCore,
    withdrawScheduleProposalCore,
    type ProposalSlotSubmitInput,
} from '@/lib/proposal-submission-core'
import {
    normalizeCoachGender,
    type CoachGender,
    type LeadProposalAutomationSettings,
} from '@/lib/lead-schedule-proposal'
import type { LessonDurationMinutes } from '@/lib/lead-datetime'

/**
 * 体験レッスン日程逆提案システム向け Server Actions（認証済みコーチ・管理者用）
 */

async function getAuthenticatedUserAndRole() {
    const supabase = await createClient()
    const {
        data: { user },
        error: authErr,
    } = await supabase.auth.getUser()

    if (authErr || !user) {
        return { user: null, role: null as string | null }
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('id, role, full_name')
        .eq('id', user.id)
        .maybeSingle()

    return {
        user,
        role: (profile?.role as string | null) || null,
        fullName: (profile?.full_name as string | null) || null,
    }
}

function isAdminRole(role: string | null): boolean {
    return role === 'admin' || role === 'owner'
}

/**
 * コーチ本人が /coach/leads から日程提案枠（1〜5件）を登録する
 */
export async function submitCoachScheduleProposalsAction(params: {
    leadId: string
    slots: ProposalSlotSubmitInput[]
    coachComment?: string | null
    coachGender?: CoachGender | null
}) {
    const { user, role } = await getAuthenticatedUserAndRole()
    if (!user || !['coach', 'admin', 'owner'].includes(role || '')) {
        return { success: false, error: '認証エラー：ログインしてください。' }
    }

    const result = await submitScheduleProposalsCore({
        leadId: params.leadId,
        coachId: user.id,
        proposedByRole: 'coach',
        proposedByUserId: user.id,
        slots: params.slots,
        coachComment: params.coachComment ?? null,
        coachGender: normalizeCoachGender(params.coachGender),
    })

    if (result.success) {
        revalidatePath('/coach/leads')
        revalidatePath('/admin/leads')
    }
    return result
}

/**
 * 管理者用：希望日程がない体験申込について、会場を決定して全アクティブコーチへ日程提案募集を開始する
 */
export async function adminStartOpenProposalBroadcastAction(params: {
    leadId: string
    location: string
    durationMinutes?: LessonDurationMinutes
    waitHours?: number
    threshold?: number
}) {
    const { user, role } = await getAuthenticatedUserAndRole()
    if (!user || !isAdminRole(role)) {
        return { success: false, error: '権限エラー：管理者のみ実行できます。' }
    }

    const result = await startOpenScheduleProposalBroadcastCore({
        leadId: params.leadId,
        location: params.location,
        durationMinutes: params.durationMinutes,
        waitHours: params.waitHours,
        threshold: params.threshold,
        actorId: user.id,
    })

    if (result.success) {
        revalidatePath('/admin/leads')
        revalidatePath('/coach/leads')
    }
    return result
}

/**
 * コーチ本人が自分の提案枠を取り下げる
 */
export async function withdrawCoachScheduleProposalAction(proposalId: string) {
    const { user, role } = await getAuthenticatedUserAndRole()
    if (!user || !['coach', 'admin', 'owner'].includes(role || '')) {
        return { success: false, error: '認証エラー：ログインしてください。' }
    }

    const result = await withdrawScheduleProposalCore({
        proposalId,
        actorType: isAdminRole(role) ? 'admin' : 'coach',
        actorId: user.id,
    })

    if (result.success) {
        revalidatePath('/coach/leads')
        revalidatePath('/admin/leads')
    }
    return result
}

/**
 * ログインコーチ自身のアクティブな提案枠一覧を取得する（/coach/leads 表示用）
 */
export async function getMyActiveScheduleProposalsAction() {
    const { user, role } = await getAuthenticatedUserAndRole()
    if (!user || !['coach', 'admin', 'owner'].includes(role || '')) {
        return { success: false, proposals: [] as any[], error: '認証エラー' }
    }

    const supabaseAdmin = createAdminClient()
    const { data, error } = await supabaseAdmin
        .from('lead_schedule_proposals')
        .select(
            'id, lead_id, coach_id, round_no, start_time, end_time, duration_minutes, formatted_datetime, location, is_location_proposal, location_proposal_note, preset_tags, status, expires_at, created_at'
        )
        .eq('coach_id', user.id)
        .in('status', ['pending_admin', 'open'])
        .gt('expires_at', new Date().toISOString())
        .order('start_time', { ascending: true })

    if (error) {
        return { success: true, proposals: [] as any[] }
    }

    return { success: true, proposals: data || [] }
}

/**
 * 管理画面用：全未確定リードの提案枠サマリーおよび指定リードの提案詳細を取得する
 */
export async function getAdminLeadProposalsAction(leadId?: string) {
    const { user, role } = await getAuthenticatedUserAndRole()
    if (!user || !isAdminRole(role)) {
        return { success: false, proposals: [] as any[], error: '権限エラー：管理者のみ実行できます。' }
    }

    const supabaseAdmin = createAdminClient()
    let query = supabaseAdmin
        .from('lead_schedule_proposals')
        .select('*')
        .order('start_time', { ascending: true })

    if (leadId) {
        query = query.eq('lead_id', leadId)
    } else {
        query = query.in('status', ['pending_admin', 'open', 'accepted']).limit(500)
    }

    const { data, error } = await query
    if (error) {
        // マイグレーション未適用環境でも管理画面全体を壊さない
        return { success: true, proposals: [] as any[] }
    }

    return { success: true, proposals: data || [] }
}

/**
 * 管理者品質ゲート：チェック選択した候補枠（＋任意挨拶文）をお客様へ1タップ送信する
 */
export async function adminApproveAndSendProposalsAction(params: {
    leadId: string
    proposalIds: string[]
    adminMessage?: string | null
}) {
    const { user, role } = await getAuthenticatedUserAndRole()
    if (!user || !isAdminRole(role)) {
        return { success: false, error: '権限エラー：管理者のみ実行できます。' }
    }

    if (!params.proposalIds || params.proposalIds.length === 0) {
        return { success: false, error: 'お客様へ送信する候補枠を1件以上選択してください。' }
    }

    const result = await dispatchProposalsToCustomerCore({
        leadId: params.leadId,
        proposalIds: params.proposalIds,
        adminMessage: params.adminMessage ?? null,
        isReminder: false,
        actorType: 'admin',
        actorId: user.id,
    })

    if (result.success) {
        revalidatePath('/admin/leads')
        revalidatePath('/coach/leads')
    }
    return result
}

/**
 * 管理者代理登録：チャット等で口頭報告を受けたコーチの候補枠を管理画面から登録し、
 * 必要に応じてそのままお客様へ送信する
 */
export async function adminCreateProxyScheduleProposalAction(params: {
    leadId: string
    coachId: string
    slots: ProposalSlotSubmitInput[]
    sendImmediately?: boolean
    adminMessage?: string | null
}) {
    const { user, role } = await getAuthenticatedUserAndRole()
    if (!user || !isAdminRole(role)) {
        return { success: false, error: '権限エラー：管理者のみ実行できます。' }
    }

    const created = await submitScheduleProposalsCore({
        leadId: params.leadId,
        coachId: params.coachId,
        proposedByRole: 'admin',
        proposedByUserId: user.id,
        slots: params.slots,
        forceOpenStatus: Boolean(params.sendImmediately),
        skipAdminNotification: true,
    })

    if (!created.success) {
        return { success: false, error: created.error || '代理提案の登録に失敗しました。' }
    }

    if (params.sendImmediately && created.createdProposals.length > 0) {
        const dispatchRes = await dispatchProposalsToCustomerCore({
            leadId: params.leadId,
            proposalIds: created.createdProposals.map((p) => p.id),
            adminMessage: params.adminMessage ?? null,
            isReminder: false,
            actorType: 'admin',
            actorId: user.id,
        })
        revalidatePath('/admin/leads')
        revalidatePath('/coach/leads')
        return {
            success: dispatchRes.success,
            createdCount: created.createdCount,
            sentVia: dispatchRes.sentVia,
            selectUrl: dispatchRes.selectUrl,
            error: dispatchRes.error,
        }
    }

    revalidatePath('/admin/leads')
    revalidatePath('/coach/leads')
    return {
        success: true,
        createdCount: created.createdCount,
        sentVia: 'none' as const,
    }
}

/**
 * 管理者代理確定：お客様がLINEトーク等でテキスト返信された際に、
 * 該当の提案枠を管理画面から1クリックで確定する（他コーチの仮押さえも自動解除）
 */
export async function adminConfirmProposalOnBehalfAction(params: {
    leadId: string
    proposalId: string
}) {
    const { user, role } = await getAuthenticatedUserAndRole()
    if (!user || !isAdminRole(role)) {
        return { success: false, error: '権限エラー：管理者のみ実行できます。' }
    }

    const result = await acceptLeadScheduleProposalCore({
        leadId: params.leadId,
        proposalId: params.proposalId,
        allowPendingAdmin: true,
        actorType: 'admin',
        actorId: user.id,
        skipCoachConflictCheck: false,
    })

    if (result.success) {
        revalidatePath('/admin/leads')
        revalidatePath('/coach/leads')
    }
    return result
}

/**
 * 管理者が特定の提案枠を却下・取り下げる
 */
export async function adminWithdrawProposalAction(proposalId: string) {
    const { user, role } = await getAuthenticatedUserAndRole()
    if (!user || !isAdminRole(role)) {
        return { success: false, error: '権限エラー：管理者のみ実行できます。' }
    }

    const result = await withdrawScheduleProposalCore({
        proposalId,
        actorType: 'admin',
        actorId: user.id,
        reason: 'withdrawn_by_admin',
    })

    if (result.success) {
        revalidatePath('/admin/leads')
        revalidatePath('/coach/leads')
    }
    return result
}

/**
 * 日程逆提案の自動化設定を取得する（管理者用）
 */
export async function getProposalAutomationSettingsAction(): Promise<{
    success: boolean
    settings?: LeadProposalAutomationSettings
    error?: string
}> {
    const { user, role } = await getAuthenticatedUserAndRole()
    if (!user || !isAdminRole(role)) {
        return { success: false, error: '権限エラー：管理者のみ実行できます。' }
    }

    const settings = await getLeadProposalAutomationSettings()
    return { success: true, settings }
}

/**
 * 日程逆提案の自動化設定を app_configs に保存する（管理者用）
 */
export async function saveProposalAutomationSettingsAction(
    settings: LeadProposalAutomationSettings
): Promise<{ success: boolean; error?: string }> {
    const { user, role } = await getAuthenticatedUserAndRole()
    if (!user || !isAdminRole(role)) {
        return { success: false, error: '権限エラー：管理者のみ実行できます。' }
    }

    const supabaseAdmin = createAdminClient()
    const nowIso = new Date().toISOString()

    const rows = [
        {
            key: 'lead_proposal_auto_send_enabled',
            value: settings.autoSendEnabled ? 'true' : 'false',
            description: 'コーチからの日程提案を事務局承認なしで自動集約送信するか',
            updated_at: nowIso,
        },
        {
            key: 'lead_proposal_batch_delay_minutes',
            value: String(Math.min(180, Math.max(1, Math.round(settings.batchDelayMinutes)))),
            description: '自動送信モード時の複数コーチ集約待機分数',
            updated_at: nowIso,
        },
        {
            key: 'lead_proposal_ttl_hours',
            value: String(Math.min(120, Math.max(6, Math.round(settings.ttlHours)))),
            description: 'コーチ提案枠の仮押さえ有効期限（時間）',
            updated_at: nowIso,
        },
        {
            key: 'lead_proposal_reminder_hours',
            value: String(Math.min(72, Math.max(6, Math.round(settings.reminderHours)))),
            description: '未回答かつLINE未返信顧客へのリマインド送信経過時間（時間）',
            updated_at: nowIso,
        },
        {
            key: 'lead_proposal_no_offer_escalate_hours',
            value: String(Math.min(72, Math.max(6, Math.round(settings.noOfferEscalateHours)))),
            description: '募集開始後に提案・アサイン0件で管理者へエスカレーションする経過時間（時間）',
            updated_at: nowIso,
        },
    ]

    const { error } = await supabaseAdmin.from('app_configs').upsert(rows, { onConflict: 'key' })
    if (error) {
        return { success: false, error: '設定の保存に失敗しました。' }
    }

    revalidatePath('/admin/leads')
    return { success: true }
}

/**
 * 管理画面用：指定リードの相談スレッド・提案補足コメント・立候補一覧を一括取得する
 */
export async function getAdminLeadProposalConsultationDetailsAction(leadId: string): Promise<{
    success: boolean
    thread: ConsultationMessageItem[]
    coachComments: Record<string, string>
    pendingClaims: Array<{
        coachId: string
        coachName: string
        note?: string | null
        requestedAt: string
    }>
    error?: string
}> {
    const { user, role } = await getAuthenticatedUserAndRole()
    if (!user || !isAdminRole(role)) {
        return {
            success: false,
            thread: [],
            coachComments: {},
            pendingClaims: [],
            error: '権限エラー：管理者のみ実行できます。',
        }
    }

    const [thread, coachComments, claimsMap] = await Promise.all([
        listConsultationThreadCore(leadId),
        getProposalCoachCommentsCore(leadId),
        listPendingConsultationClaimsCore([leadId]),
    ])

    return {
        success: true,
        thread,
        coachComments,
        pendingClaims: claimsMap[leadId] || [],
    }
}

/**
 * 管理画面からお客様へWeb日程相談メッセージを送信する
 */
export async function adminSendLeadConsultationMessageAction(params: {
    leadId: string
    message: string
}): Promise<{ success: boolean; notifiedCount?: number; error?: string }> {
    const { user, role, fullName } = await getAuthenticatedUserAndRole()
    if (!user || !isAdminRole(role)) {
        return { success: false, error: '権限エラー：管理者のみ実行できます。' }
    }

    const res = await postConsultationMessageCore({
        leadId: params.leadId,
        senderRole: 'admin',
        senderId: user.id,
        senderName: fullName ? `事務局（${fullName}）` : '事務局',
        message: params.message,
    })

    if (res.success) {
        revalidatePath('/admin/leads')
    }
    return res
}

