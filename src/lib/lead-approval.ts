import { createAdminClient } from '@/lib/supabase/admin'
import { autoDetectLocationForLead } from '@/lib/location-matcher'
import { dispatchNewLeadToMatchingCoaches } from '@/lib/coach-matching'
import { applyLeadDurationTag, LessonDurationMinutes } from '@/lib/lead-datetime'
import { hasFemaleOrNominationRequest } from '@/lib/trial-booking-gchat-card'
import { getLeadProposalAutomationSettings } from '@/lib/lead-assignment-core'

export interface ApproveAndDispatchResult {
    success: boolean
    alreadyAssigned?: boolean
    assignedCoachName?: string
    leadName?: string
    sentIndividualCount: number
    sentGeneralCount: number
    matchedCoachNames?: string[]
    reason?: string
    location: string
    error?: string
}

/**
 * 事務局による案件承認および条件合致コーチ（稼働可能エリア・過去実績）への案内配信
 */
export async function approveAndDispatchLead(
    leadId: string,
    options?: { customLocation?: string; siteUrl?: string; durationMinutes?: LessonDurationMinutes }
): Promise<ApproveAndDispatchResult> {
    try {
        const supabase = createAdminClient()
        const siteUrl = options?.siteUrl || process.env.NEXT_PUBLIC_SITE_URL || 'https://crm.swim-partners.com'

        // 1. リード情報の取得
        const { data: lead, error: leadError } = await supabase
            .from('leads')
            .select('*')
            .eq('id', leadId)
            .single()

        if (leadError || !lead) {
            console.error('[approveAndDispatchLead] Lead fetch error:', leadError)
            return {
                success: false,
                sentIndividualCount: 0,
                sentGeneralCount: 0,
                location: '',
                error: '対象の案件（リード）が見つかりません。',
            }
        }

        // 既にアサイン済みの場合は配信を防止
        if (lead.assigned_coach_id) {
            let coachName = '他のコーチ'
            const { data: coachProfile } = await supabase
                .from('profiles')
                .select('full_name')
                .eq('id', lead.assigned_coach_id)
                .maybeSingle()
            if (coachProfile?.full_name) {
                coachName = coachProfile.full_name
            }

            return {
                success: false,
                alreadyAssigned: true,
                assignedCoachName: coachName,
                leadName: lead.name,
                sentIndividualCount: 0,
                sentGeneralCount: 0,
                location: lead.lesson_location || '',
                error: `この案件は既に ${coachName} コーチにアサインされています。`,
            }
        }

        // 2. レッスン予定場所の選定（カスタム指定 > 既存設定 > マスタ施設から自動選定）
        let finalLocation = options?.customLocation?.trim() || lead.lesson_location?.trim() || ''
        if (!finalLocation) {
            finalLocation = await autoDetectLocationForLead(supabase, lead.area)
        }

        // 3. リードステータスを「募集開始」に更新し、場所（および承認時の90分希望指定・日程提案の自動送信可否）を保存
        const proposalSettings = await getLeadProposalAutomationSettings(supabase)
        const isFemaleOrNomination = hasFemaleOrNominationRequest(lead.notes)
        const autoProposalEnabled = proposalSettings.autoSendEnabled && !isFemaleOrNomination

        const updatePayload: {
            lesson_location: string
            status: string
            notes?: string | null
            auto_proposal_enabled?: boolean
        } = {
            lesson_location: finalLocation,
            status: '募集開始',
            auto_proposal_enabled: autoProposalEnabled,
        }
        if (options?.durationMinutes) {
            updatePayload.notes = applyLeadDurationTag(lead.notes, options.durationMinutes)
        }

        const { error: approveUpdateErr } = await supabase
            .from('leads')
            .update(updatePayload)
            .eq('id', leadId)

        // マイグレーション未適用環境への後方互換フォールバック
        if (approveUpdateErr) {
            const { auto_proposal_enabled: _ignored, ...fallbackPayload } = updatePayload
            await supabase
                .from('leads')
                .update(fallbackPayload)
                .eq('id', leadId)
        }

        // 4. 通知配信の実行（稼働可能エリア・過去レッスン実績に合致するコーチのみへ個別送信）
        const dispatchResult = await dispatchNewLeadToMatchingCoaches(leadId, { siteUrl })

        if (!dispatchResult.success) {
            return {
                success: false,
                leadName: lead.name,
                sentIndividualCount: 0,
                sentGeneralCount: 0,
                matchedCoachNames: [],
                reason: dispatchResult.reason,
                location: finalLocation,
                error: dispatchResult.error || dispatchResult.reason || 'マッチングコーチへの案件案内配信に失敗しました。',
            }
        }

        return {
            success: true,
            leadName: lead.name,
            sentIndividualCount: dispatchResult.sentCount,
            sentGeneralCount: 0,
            matchedCoachNames: dispatchResult.recipientCoaches,
            reason: dispatchResult.reason,
            location: finalLocation,
        }
    } catch (error: unknown) {
        const errorMsg = error instanceof Error ? error.message : '承認・案内配信中にエラーが発生しました。'
        console.error('[approveAndDispatchLead] Unexpected error:', error)
        return {
            success: false,
            sentIndividualCount: 0,
            sentGeneralCount: 0,
            location: '',
            error: errorMsg,
        }
    }
}
