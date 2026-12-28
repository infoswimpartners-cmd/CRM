import { NextRequest, NextResponse } from 'next/server'
import { verifyCustomerScheduleSelectToken } from '@/lib/proposal-token'
import {
    acceptLeadScheduleProposalCore,
    listConsultationThreadCore,
    postConsultationMessageCore,
} from '@/lib/lead-assignment-core'
import { submitCustomerDeclineAndReproposeCore } from '@/lib/proposal-submission-core'
import { formatTrialAvailableTimes } from '@/lib/trial-form-utils'

export const dynamic = 'force-dynamic'

/**
 * お客様専用・日程選択＆日程相談API (/trial/select 用)
 * - action = 'accept': 選択された候補枠を排他ロック付きで確定し、確定パイプラインを発火
 * - action = 'decline': 提示された候補枠がどれも合わない場合の再調整リクエスト
 * - action = 'consultation_message': 候補到着前または「日程相談中」の希望条件追記・相談メッセージ送信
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

        if (action === 'consultation_message') {
            const preferredTimeSlots = Array.isArray(body?.preferredTimeSlots)
                ? (body.preferredTimeSlots as string[]).filter(
                      (s): s is string => typeof s === 'string' && Boolean(s.trim())
                  )
                : []
            const preferredStartTiming =
                typeof body?.preferredStartTiming === 'string' && body.preferredStartTiming.trim()
                    ? body.preferredStartTiming.trim()
                    : null
            const message =
                typeof body?.message === 'string' && body.message.trim()
                    ? body.message.trim()
                    : null

            const updatedAvailableTimes =
                preferredTimeSlots.length > 0 || preferredStartTiming
                    ? formatTrialAvailableTimes({
                          selectedTimeSlots: preferredTimeSlots,
                          selectedStartTiming: preferredStartTiming,
                      })
                    : null

            if (!updatedAvailableTimes && !message) {
                return NextResponse.json(
                    {
                        success: false,
                        error: 'ご希望の曜日・時間帯、またはご相談メッセージを1つ以上ご入力ください。',
                    },
                    { status: 400 }
                )
            }

            const result = await postConsultationMessageCore({
                leadId: verified.leadId,
                senderRole: 'customer',
                senderId: null,
                senderName: null,
                message,
                updatedAvailableTimes,
            })

            if (!result.success) {
                return NextResponse.json(
                    {
                        success: false,
                        error: result.error || 'メッセージの送信に失敗しました。',
                    },
                    { status: 400 }
                )
            }

            const thread = await listConsultationThreadCore(verified.leadId).catch(() => [])
            return NextResponse.json({
                success: true,
                notifiedCount: result.notifiedCount ?? 0,
                updatedAvailableTimes,
                thread,
            })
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
