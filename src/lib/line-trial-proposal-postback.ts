import { createAdminClient } from '@/lib/supabase/admin'
import { lineService } from '@/lib/line'
import { getOfficialLineAccessTokenSync } from '@/lib/line-official-token'
import { recordLineChatMessage } from '@/lib/line-chat-service'
import {
    groupProposalsForCustomer,
    normalizeCoachGender,
} from '@/lib/lead-schedule-proposal'
import {
    buildTrialProposalConfirmLineFlex,
    buildTrialProposalLineMessages,
    parseTrialProposalPostbackData,
} from '@/lib/line-trial-proposal-card'
import { acceptLeadScheduleProposalCore } from '@/lib/lead-assignment-core'
import { buildCustomerScheduleSelectUrl } from '@/lib/proposal-token'

export interface HandleTrialProposalPostbackResult {
    handled: boolean
    action?: 'pick' | 'confirm' | 'cancel' | 'rejected'
    summaryText?: string
}

/**
 * リードの本人照合を行う（leads.line_user_id または紐付き students.line_user_id の一致確認）
 */
async function isLeadOwnedByLineUser(
    supabaseAdmin: ReturnType<typeof createAdminClient>,
    lead: { id: string; line_user_id?: string | null; email?: string | null },
    lineUserId: string
): Promise<boolean> {
    if (lead.line_user_id && lead.line_user_id === lineUserId) {
        return true
    }

    if (lead.email && lead.email.trim()) {
        const { data: matchedStudent } = await supabaseAdmin
            .from('students')
            .select('id, line_user_id')
            .eq('line_user_id', lineUserId)
            .ilike('contact_email', lead.email.trim())
            .limit(1)
            .maybeSingle()

        if (matchedStudent?.id) {
            return true
        }
    }

    return false
}

/**
 * 対象リードの有効な open 候補枠一覧を取得する（コーチ氏名は一切取得しない）
 */
async function fetchActiveSlotsForLine(
    supabaseAdmin: ReturnType<typeof createAdminClient>,
    leadId: string
) {
    const nowIso = new Date().toISOString()
    const { data: rawProposals } = await supabaseAdmin
        .from('lead_schedule_proposals')
        .select(
            'id, coach_id, coach_gender, start_time, end_time, duration_minutes, formatted_datetime, location, is_location_proposal, location_proposal_note, split_individual, preset_tags, expires_at'
        )
        .eq('lead_id', leadId)
        .eq('status', 'open')
        .gt('expires_at', nowIso)
        .order('start_time', { ascending: true })

    const list = (rawProposals || []) as Array<{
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

    // 枠に性別未保存の場合のみ profiles から id, gender のみを取得（full_name は取得しない）
    const needGenderCoachIds = Array.from(
        new Set(list.filter((p) => !p.coach_gender).map((p) => p.coach_id).filter(Boolean))
    )
    const genderMap = new Map<string, string | null>()
    if (needGenderCoachIds.length > 0) {
        const { data: genderRows } = await supabaseAdmin
            .from('profiles')
            .select('id, gender')
            .in('id', needGenderCoachIds)
        for (const row of (genderRows || []) as Array<{ id: string; gender: string | null }>) {
            genderMap.set(row.id, row.gender)
        }
    }

    return groupProposalsForCustomer(
        list.map((p) => ({
            ...p,
            coach_gender: normalizeCoachGender(p.coach_gender || genderMap.get(p.coach_id)),
        }))
    )
}

/**
 * 公式LINEトーク画面上での体験日程候補 Postback 操作（選択・確認・確定・選び直し）を処理する
 */
export async function handleTrialProposalLinePostback(params: {
    postbackData: string
    lineUserId: string
    replyToken?: string | null
    displayName?: string | null
    supabaseAdmin?: ReturnType<typeof createAdminClient>
}): Promise<HandleTrialProposalPostbackResult> {
    const parsed = parseTrialProposalPostbackData(params.postbackData)
    if (!parsed) {
        return { handled: false }
    }

    const supabaseAdmin = params.supabaseAdmin || createAdminClient()
    const accessToken = getOfficialLineAccessTokenSync()
    const replyToken = params.replyToken?.trim() || ''

    const replyTextSafely = async (text: string) => {
        if (replyToken) {
            const ok = await lineService.replyMessage(replyToken, text, accessToken)
            if (ok) return true
        }
        return await lineService.pushMessage(params.lineUserId, text, accessToken)
    }

    const replyMessagesSafely = async (messages: Record<string, any>[]) => {
        if (replyToken) {
            const ok = await lineService.replyMessages(replyToken, messages, accessToken)
            if (ok) return true
        }
        return await lineService.pushMessages(params.lineUserId, messages, accessToken)
    }

    const { data: lead } = await supabaseAdmin
        .from('leads')
        .select(
            'id, name, email, area, lesson_location, datetime1, status, assigned_coach_id, line_user_id, proposal_mode, proposal_round, confirmed_datetime, confirmed_location'
        )
        .eq('id', parsed.leadId)
        .maybeSingle()

    if (!lead) {
        await replyTextSafely(
            '恐れ入りますが、対象のお申し込み情報が見つかりませんでした。公式LINEへメッセージにてご連絡ください。'
        )
        return { handled: true, action: 'rejected', summaryText: '対象リード未発見' }
    }

    // 本人照合（他人のリードID操作を完全遮断）
    const isOwner = await isLeadOwnedByLineUser(supabaseAdmin, lead, params.lineUserId)
    if (!isOwner) {
        await replyTextSafely(
            '恐れ入りますが、ご本人様確認ができなかったため操作を受け付けられませんでした。お送りした公式LINEトークから再度お試しください。'
        )
        return { handled: true, action: 'rejected', summaryText: '本人照合不一致' }
    }

    // すでに確定済みの場合は全アクション共通で案内のみ返す
    if (lead.assigned_coach_id || lead.status === '体験確定') {
        await replyTextSafely(
            `こちらの体験レッスンはすでに日程が確定しております。\n確定日時：${lead.confirmed_datetime || '調整済み'}\n予定会場：${lead.confirmed_location || 'ご案内済み'}\n\n変更やご相談がございましたら、このままLINEでご返信ください。`
        )
        return {
            handled: true,
            action: parsed.action,
            summaryText: '既に確定済みの案内を返信',
        }
    }

    // 1. 候補枠タップ（確認カードを即時返信）
    if (parsed.action === 'pick') {
        const slots = await fetchActiveSlotsForLine(supabaseAdmin, lead.id)
        const targetSlot = slots.find(
            (s) =>
                s.proposalId === parsed.proposalId ||
                s.mergedProposalIds.includes(parsed.proposalId)
        )

        if (!targetSlot) {
            await replyTextSafely(
                '申し訳ございません。先ほどこちらの候補日程が埋まったか、回答期限を過ぎたため選択できませんでした。\n恐れ入りますが、他の候補日程をお選びいただくか、ご希望の曜日・時間帯をこのままLINEでご返信ください。'
            )
            return {
                handled: true,
                action: 'pick',
                summaryText: '候補期限切れ・満枠を返信',
            }
        }

        const { message: confirmFlex, historyText } = buildTrialProposalConfirmLineFlex({
            leadId: lead.id,
            slot: targetSlot,
        })
        const sent = await replyMessagesSafely([confirmFlex])
        if (sent) {
            await recordLineChatMessage({
                lineUserId: params.lineUserId,
                displayName: params.displayName || lead.name || 'お客様',
                direction: 'outbound',
                senderType: 'system_auto',
                messageType: 'direct_chat',
                messageText: historyText,
                senderLabel: '日程確定の確認',
                status: 'sent',
                metadata: {
                    lead_id: lead.id,
                    proposal_id: targetSlot.proposalId,
                    source: 'trial_proposal_confirm_card',
                },
            })
        }

        return {
            handled: true,
            action: 'pick',
            summaryText: `確認カード送信（${targetSlot.displayDateLabel} ${targetSlot.displayTimeRange} / ${targetSlot.coachGenderLabel}）`,
        }
    }

    // 2. 確認カードから「この日程で確定する」（原子的確定＋担当開示＋LINE/メール/GChat通知）
    if (parsed.action === 'confirm') {
        const result = await acceptLeadScheduleProposalCore({
            leadId: lead.id,
            proposalId: parsed.proposalId,
            allowPendingAdmin: false,
            actorType: 'customer',
            actorId: null,
            lineReplyToken: replyToken || null,
            supabaseAdmin,
        })

        if (!result.success) {
            await replyTextSafely(
                result.error ||
                    '申し訳ございません。日程を確定できませんでした。他の候補をお選びいただくか、このままLINEでご返信ください。'
            )
            return {
                handled: true,
                action: 'confirm',
                summaryText: `確定不可（${result.errorCode || 'error'}）`,
            }
        }

        return {
            handled: true,
            action: 'confirm',
            summaryText: `LINE画面上で確定完了（${result.confirmed?.confirmedDate || ''}）`,
        }
    }

    // 3. 確認カードから「選び直す」（候補カードを再返信）
    const slots = await fetchActiveSlotsForLine(supabaseAdmin, lead.id)
    if (slots.length === 0) {
        await replyTextSafely(
            '現在お選びいただける候補日程がございません。\nご希望の曜日・時間帯をこのままLINEでご返信いただけますと、改めて調整してご案内いたします。'
        )
        return {
            handled: true,
            action: 'cancel',
            summaryText: '有効候補なしのためテキスト返信',
        }
    }

    const roundNo =
        typeof lead.proposal_round === 'number' && lead.proposal_round >= 1
            ? lead.proposal_round
            : 1
    const selectUrl = buildCustomerScheduleSelectUrl(lead.id, roundNo)
    const { messages } = buildTrialProposalLineMessages({
        leadId: lead.id,
        customerName: lead.name || 'お客様',
        requestedArea: lead.area,
        requestedDate1: lead.datetime1,
        decidedLocation: lead.lesson_location,
        isOpenBroadcast: lead.proposal_mode === 'open_broadcast',
        slots,
        selectUrl,
    })

    // 選び直し時はFlexカード（2通目）を返信してトーク画面をスッキリ保つ
    const flexOnly = messages[1] ? [messages[1]] : messages
    await replyMessagesSafely(flexOnly)

    return {
        handled: true,
        action: 'cancel',
        summaryText: '候補一覧カードを再表示',
    }
}
