import { NextRequest, NextResponse } from 'next/server'
import { verifyCustomerScheduleSelectToken } from '@/lib/proposal-token'
import { acceptLeadScheduleProposalCore } from '@/lib/lead-assignment-core'
import { submitCustomerDeclineAndReproposeCore } from '@/lib/proposal-submission-core'

export const dynamic = 'force-dynamic'

/**
 * お客様専用・日程選択API (/trial/select 用)
 * - action = 'accept': 選択された候補枠を排他ロック付きで確定し、既存確定パイプラインを自動発火
 * - action = 'decline': どれも合わない場合の追加希望条件を受け付け、2周目再募集へ回す
 */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json()
        const token = typeof body?.token === 'string' ? body.token.trim() : ''
        const action = typeof body?.action === 'string' ? body.action.trim() : ''

        const verified = verifyCustomerScheduleSelectToken(token)
        if (!verified.valid) {
            return NextResponse.json(
                {
                    success: false,
                    error:
                        verified.reason === 'expired'
                            ? 'この日程選択リンクの有効期限が切れています。恐れ入りますが公式LINEまたはメールよりご連絡ください。'
                            : '無効なリンクです。公式LINEまたはメールに記載されたURLから再度お開きください。',
                },
                { status: 401 }
            )
        }

        if (action === 'accept') {
            const proposalId = typeof body?.proposalId === 'string' ? body.proposalId.trim() : ''
            if (!proposalId) {
                return NextResponse.json(
                    { success: false, error: 'ご希望の日程候補を選択してください。' },
                    { status: 400 }
                )
            }

            const result = await acceptLeadScheduleProposalCore({
                leadId: verified.leadId,
                proposalId,
                allowPendingAdmin: false,
                actorType: 'customer',
                actorId: null,
            })

            const status = result.success
                ? 200
                : result.errorCode === 'ALREADY_ASSIGNED' ||
                    result.errorCode === 'COACH_SCHEDULE_CONFLICT' ||
                    result.errorCode === 'PROPOSAL_EXPIRED' ||
                    result.errorCode === 'PROPOSAL_UNAVAILABLE'
                  ? 409
                  : 400

            return NextResponse.json(result, { status })
        }

        if (action === 'decline') {
            const preferredTimeSlots = Array.isArray(body?.preferredTimeSlots)
                ? (body.preferredTimeSlots as string[])
                : []
            const preferredNote =
                typeof body?.preferredNote === 'string' ? body.preferredNote : null

            const result = await submitCustomerDeclineAndReproposeCore({
                leadId: verified.leadId,
                preferredTimeSlots,
                preferredNote,
            })

            return NextResponse.json(result, { status: result.success ? 200 : 400 })
        }

        return NextResponse.json(
            { success: false, error: '不正な操作が指定されました。' },
            { status: 400 }
        )
    } catch (err) {
        console.error('[API /api/proposals/customer POST] Error:', err)
        return NextResponse.json(
            { success: false, error: '処理中にエラーが発生しました。時間をおいて再度お試しください。' },
            { status: 500 }
        )
    }
}
