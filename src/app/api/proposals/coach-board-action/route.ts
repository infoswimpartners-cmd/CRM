import { randomBytes } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    resolveProposalAppUrl,
    verifyCoachBoardToken,
} from '@/lib/proposal-token'
import {
    createCoachLineLinkCode,
    getCoachPersonalLineLink,
    markAllCoachNotificationsRead,
    markCoachNotificationRead,
    unlinkCoachPersonalLine,
} from '@/lib/coach-notification-store'
import { cancelLeadAssignmentCore } from '@/lib/lead-assignment-core'

export const dynamic = 'force-dynamic'

const ICAL_CONFIG_PREFIX = 'coach_ical_token:'

/**
 * コーチ向け・ログイン不要通知＆案件ボード操作API (/propose/board および /coach/leads 共用)
 * POST actions:
 * - 'mark_read': 単一通知を既読にする
 * - 'mark_all_read': 全通知を一括既読にする
 * - 'create_line_link': 個人LINE通知連携用のワンタップURL＆連携コードを発行
 * - 'check_line_link': 個人LINE通知連携の最新状態を取得
 * - 'unlink_line': 個人LINE通知連携を解除
 * - 'get_or_create_ical_url': カレンダー自動同期（iCal購読）URLを取得・発行
 * - 'cancel_assignment': 担当案件のアサインをキャンセル（辞退）
 */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json()
        const token = typeof body?.token === 'string' ? body.token.trim() : ''
        const action = typeof body?.action === 'string' ? body.action.trim() : ''

        const verified = verifyCoachBoardToken(token)
        if (!verified.ok) {
            return NextResponse.json(
                {
                    success: false,
                    error:
                        verified.reason === 'expired'
                            ? 'ボードリンクの有効期限が切れています。コーチ画面または最新の通知リンクから再度お開きください。'
                            : '無効なボードリンクです。',
                },
                { status: 401 }
            )
        }

        const coachId = verified.coachId

        if (action === 'mark_read') {
            const notificationId =
                typeof body?.notificationId === 'string' ? body.notificationId.trim() : ''
            if (!notificationId) {
                return NextResponse.json(
                    { success: false, error: '通知IDが指定されていません。' },
                    { status: 400 }
                )
            }
            const ok = await markCoachNotificationRead(coachId, notificationId)
            return NextResponse.json({ success: true, marked: ok })
        }

        if (action === 'mark_all_read') {
            const count = await markAllCoachNotificationsRead(coachId)
            return NextResponse.json({ success: true, count })
        }

        if (action === 'create_line_link') {
            const linkInfo = await createCoachLineLinkCode(coachId)
            return NextResponse.json({
                success: true,
                code: linkInfo.code,
                expiresAt: linkInfo.expiresAt,
                lineDeepLinkUrl: linkInfo.lineDeepLinkUrl,
            })
        }

        if (action === 'check_line_link') {
            const personalLine = await getCoachPersonalLineLink(coachId)
            return NextResponse.json({
                success: true,
                personalLine,
            })
        }

        if (action === 'unlink_line') {
            await unlinkCoachPersonalLine(coachId)
            return NextResponse.json({ success: true })
        }

        if (action === 'get_or_create_ical_url') {
            const supabaseAdmin = createAdminClient()
            const configKey = `${ICAL_CONFIG_PREFIX}${coachId}`
            const { data: existing } = await supabaseAdmin
                .from('app_configs')
                .select('value')
                .eq('key', configKey)
                .maybeSingle()

            let icalToken = existing?.value?.trim() || ''
            if (!icalToken) {
                icalToken = randomBytes(24).toString('hex')
                await supabaseAdmin.from('app_configs').upsert(
                    {
                        key: configKey,
                        value: icalToken,
                        description: `コーチ用iCalendar購読トークン (${coachId})`,
                        updated_at: new Date().toISOString(),
                    },
                    { onConflict: 'key' }
                )
            }

            const appUrl = resolveProposalAppUrl()
            const httpsUrl = `${appUrl}/api/calendar/feed/${icalToken}.ics`
            const webcalUrl = httpsUrl.replace(/^https?:\/\//i, 'webcal://')

            return NextResponse.json({
                success: true,
                httpsUrl,
                webcalUrl,
            })
        }

        if (action === 'cancel_assignment') {
            const leadId = typeof body?.leadId === 'string' ? body.leadId.trim() : ''
            const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''
            if (!leadId || !reason) {
                return NextResponse.json(
                    { success: false, error: '対象案件とキャンセル理由を指定してください。' },
                    { status: 400 }
                )
            }

            const supabaseAdmin = createAdminClient()
            const { data: lead } = await supabaseAdmin
                .from('leads')
                .select('id, assigned_coach_id')
                .eq('id', leadId)
                .maybeSingle()

            if (!lead || lead.assigned_coach_id !== coachId) {
                return NextResponse.json(
                    { success: false, error: '現在あなたの担当として確定している案件ではありません。' },
                    { status: 403 }
                )
            }

            const result = await cancelLeadAssignmentCore({
                leadId,
                nextStatus: '募集開始',
                reason,
                notifyCoach: true,
                cancelledByRole: 'coach',
                actorCoachId: coachId,
            })

            if (!result.success) {
                return NextResponse.json(
                    {
                        success: false,
                        error: result.error || 'アサインのキャンセルに失敗しました。',
                    },
                    { status: 400 }
                )
            }

            return NextResponse.json({
                success: true,
                wasPaid: Boolean(result.wasPaid),
                calendarRemoved: Boolean(result.calendarRemoved),
            })
        }

        return NextResponse.json(
            { success: false, error: '不正な操作が指定されました。' },
            { status: 400 }
        )
    } catch (error) {
        console.error('[API /api/proposals/coach-board-action POST] Error:', error)
        return NextResponse.json(
            { success: false, error: '処理中にエラーが発生しました。時間をおいて再度お試しください。' },
            { status: 500 }
        )
    }
}
