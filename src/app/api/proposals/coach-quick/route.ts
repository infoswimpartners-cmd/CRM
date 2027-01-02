import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { verifyCoachQuickProposeToken } from '@/lib/proposal-token'
import { normalizeCoachGender } from '@/lib/lead-schedule-proposal'
import {
    submitScheduleProposalsCore,
    withdrawScheduleProposalCore,
    type ProposalSlotSubmitInput,
} from '@/lib/proposal-submission-core'

export const dynamic = 'force-dynamic'

/**
 * コーチ用ログイン不要クイック日程提案 API (/propose/quick 用)
 * POST: 署名付きトークンを検証し、日程候補枠（最大5枠）＋補足コメントを登録する
 * DELETE: 署名付きトークンを検証し、自身の提案枠を取り下げる
 */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json()
        const token = typeof body?.token === 'string' ? body.token.trim() : ''
        const slots = Array.isArray(body?.slots) ? (body.slots as ProposalSlotSubmitInput[]) : []
        const coachComment =
            typeof body?.coachComment === 'string' && body.coachComment.trim()
                ? body.coachComment.trim()
                : null
        const coachGender = normalizeCoachGender(
            typeof body?.coachGender === 'string' ? body.coachGender : null
        )

        const verified = verifyCoachQuickProposeToken(token)
        if (!verified.valid) {
            return NextResponse.json(
                {
                    success: false,
                    error:
                        verified.reason === 'expired'
                            ? 'この提案リンクの有効期限が切れています。コーチ画面へログインして操作してください。'
                            : '無効な提案リンクです。',
                },
                { status: 401 }
            )
        }

        const result = await submitScheduleProposalsCore({
            leadId: verified.leadId,
            coachId: verified.coachId,
            proposedByRole: 'coach',
            proposedByUserId: verified.coachId,
            slots,
            coachComment,
            coachGender,
        })

        return NextResponse.json(result, { status: result.success ? 200 : 400 })
    } catch (err) {
        console.error('[API /api/proposals/coach-quick POST] Error:', err)
        return NextResponse.json(
            { success: false, error: '提案の送信中にエラーが発生しました。' },
            { status: 500 }
        )
    }
}

export async function DELETE(request: NextRequest) {
    try {
        const body = await request.json()
        const token = typeof body?.token === 'string' ? body.token.trim() : ''
        const proposalId = typeof body?.proposalId === 'string' ? body.proposalId.trim() : ''

        const verified = verifyCoachQuickProposeToken(token)
        if (!verified.valid) {
            return NextResponse.json(
                { success: false, error: 'リンクの検証に失敗しました。' },
                { status: 401 }
            )
        }

        if (!proposalId) {
            return NextResponse.json(
                { success: false, error: '取り下げ対象の枠が指定されていません。' },
                { status: 400 }
            )
        }

        const supabaseAdmin = createAdminClient()
        // 該当トークンの leadId に属する提案枠であることを確認
        const { data: target } = await supabaseAdmin
            .from('lead_schedule_proposals')
            .select('id, lead_id, coach_id')
            .eq('id', proposalId)
            .eq('lead_id', verified.leadId)
            .eq('coach_id', verified.coachId)
            .maybeSingle()

        if (!target) {
            return NextResponse.json(
                { success: false, error: '対象の提案枠が見つかりません。' },
                { status: 404 }
            )
        }

        const result = await withdrawScheduleProposalCore({
            proposalId,
            actorType: 'coach',
            actorId: verified.coachId,
            supabaseAdmin,
        })

        return NextResponse.json(result, { status: result.success ? 200 : 400 })
    } catch (err) {
        console.error('[API /api/proposals/coach-quick DELETE] Error:', err)
        return NextResponse.json(
            { success: false, error: '取り下げ処理中にエラーが発生しました。' },
            { status: 500 }
        )
    }
}
