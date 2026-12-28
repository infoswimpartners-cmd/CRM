import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    buildCalendarEventIcsUrl,
    buildCoachBoardUrl,
    verifyCoachBoardToken,
    verifyCoachCaseQuickToken,
} from '@/lib/proposal-token'
import {
    assignCoachForConsultationCore,
    cancelLeadAssignmentCore,
    finalizeConsultedLeadCore,
    listConsultationThreadCore,
    postConsultationMessageCore,
    selfAssignLeadCore,
} from '@/lib/lead-assignment-core'
import {
    LEAD_CONSULTATION_STATUS,
    isUndecidedScheduleLead,
} from '@/lib/lead-schedule-proposal'
import {
    markCoachLeadNotificationsRead,
    markCoachNotificationRead,
} from '@/lib/coach-notification-store'
import {
    buildCoachReportUrl,
    buildCoachStudentUrl,
} from '@/lib/quick-coach-links'

export const dynamic = 'force-dynamic'

/**
 * コーチ向け・ログイン不要の案件クイック操作API (/propose/quick, /propose/board, /coach/leads 共用)
 * POST actions:
 * - 'ack': 通知・案件内容の確認済（既読）記録
 * - 'claim_consultation': 日程未定案件を「日程相談中」として先行担当引受（または本部承認制立候補）
 * - 'finalize_consultation': 「日程相談中」案件で合意した日時・プールを入力して「体験確定」へ昇格
 * - 'send_consultation_message': 「日程相談中」案件でお客様へWeb相談メッセージを送信（LINE・メール連動）
 * - 'assign': 希望日時・候補プール（または合意済み日時）での即アサイン確定
 * - 'cancel': 担当中（日程相談中／体験確定・未報告）案件のアサインキャンセル（辞退）
 */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json()
        const action = typeof body?.action === 'string' ? body.action.trim() : ''
        const token = typeof body?.token === 'string' ? body.token.trim() : ''
        const boardToken = typeof body?.boardToken === 'string' ? body.boardToken.trim() : ''

        let coachId = ''
        let leadId = ''

        if (token) {
            const verified = verifyCoachCaseQuickToken(token)
            if (!verified.ok) {
                return NextResponse.json(
                    {
                        success: false,
                        error:
                            verified.reason === 'expired'
                                ? 'このリンクの有効期限が切れています。最新の通知リンクまたはコーチ画面から操作してください。'
                                : '無効なリンクです。通知内のURLから再度お開きください。',
                    },
                    { status: 401 }
                )
            }
            coachId = verified.coachId
            leadId = verified.leadId
        } else if (boardToken) {
            const verifiedBoard = verifyCoachBoardToken(boardToken)
            if (!verifiedBoard.ok) {
                return NextResponse.json(
                    {
                        success: false,
                        error:
                            verifiedBoard.reason === 'expired'
                                ? 'ボードリンクの有効期限が切れています。'
                                : '無効なボードリンクです。',
                    },
                    { status: 401 }
                )
            }
            coachId = verifiedBoard.coachId
            leadId = typeof body?.leadId === 'string' ? body.leadId.trim() : ''
            if (!leadId) {
                return NextResponse.json(
                    { success: false, error: '対象案件IDが指定されていません。' },
                    { status: 400 }
                )
            }
        } else {
            return NextResponse.json(
                { success: false, error: '認証トークンが見つかりません。' },
                { status: 401 }
            )
        }

        if (action === 'ack') {
            const notificationId =
                typeof body?.notificationId === 'string' ? body.notificationId.trim() : ''
            let singleMarked = false
            if (notificationId) {
                singleMarked = await markCoachNotificationRead(coachId, notificationId).catch(
                    () => false
                )
            }
            const leadMarkedCount = await markCoachLeadNotificationsRead(coachId, leadId).catch(
                () => 0
            )
            return NextResponse.json({
                success: true,
                marked: singleMarked || leadMarkedCount > 0,
                readCount: leadMarkedCount,
            })
        }

        if (action === 'claim_consultation') {
            const note =
                typeof body?.note === 'string' && body.note.trim() ? body.note.trim() : null

            const result = await assignCoachForConsultationCore({
                leadId,
                coachId,
                assignedByRole: 'coach',
                note,
            })

            if (!result.success) {
                return NextResponse.json(
                    {
                        success: false,
                        error: result.error || '日程相談の担当登録に失敗しました。',
                    },
                    { status: 400 }
                )
            }

            await markCoachLeadNotificationsRead(coachId, leadId).catch(() => 0)

            return NextResponse.json({
                success: true,
                pendingAdminApproval: Boolean(result.pendingAdminApproval),
                coachName: result.coachName || null,
                coachLineFriendUrl: result.coachLineFriendUrl || null,
            })
        }

        if (action === 'finalize_consultation') {
            const confirmedDate =
                typeof body?.confirmedDate === 'string' ? body.confirmedDate.trim() : ''
            const confirmedStartTime =
                typeof body?.confirmedStartTime === 'string' ? body.confirmedStartTime.trim() : ''
            const durationMinutes: 60 | 90 | undefined =
                body?.durationMinutes === 90 ? 90 : body?.durationMinutes === 60 ? 60 : undefined
            const splitIndividual =
                typeof body?.splitIndividual === 'boolean' ? body.splitIndividual : undefined
            const confirmedLocation =
                typeof body?.confirmedLocation === 'string' ? body.confirmedLocation.trim() : ''
            const isLocationProposal = Boolean(body?.isLocationProposal)
            const locationProposalNote =
                typeof body?.locationProposalNote === 'string' && body.locationProposalNote.trim()
                    ? body.locationProposalNote.trim()
                    : null

            if (!confirmedDate || !confirmedStartTime) {
                return NextResponse.json(
                    { success: false, error: 'お客様と合意した実施日と開始時刻を選択してください。' },
                    { status: 400 }
                )
            }
            if (!confirmedLocation) {
                return NextResponse.json(
                    { success: false, error: '確定した実施プールを選択または入力してください。' },
                    { status: 400 }
                )
            }

            const result = await finalizeConsultedLeadCore({
                leadId,
                coachId,
                confirmedDate,
                confirmedStartTime,
                durationMinutes,
                splitIndividual,
                confirmedLocation,
                isLocationProposal,
                locationProposalNote,
                finalizedByRole: 'coach',
            })

            if (!result.success) {
                return NextResponse.json(
                    {
                        success: false,
                        error: result.error || '体験確定への更新に失敗しました。',
                    },
                    { status: 400 }
                )
            }

            await markCoachLeadNotificationsRead(coachId, leadId).catch(() => 0)

            const scheduleId = result.scheduleId || null
            const studentId = result.studentId || null
            return NextResponse.json({
                success: true,
                studentId,
                scheduleId,
                confirmedDatetime: result.confirmedDatetime || null,
                confirmedLocation: result.confirmedLocation || confirmedLocation,
                links: {
                    boardUrl: buildCoachBoardUrl({ coachId, tab: 'assigned' }),
                    calendarIcsUrl: scheduleId
                        ? buildCalendarEventIcsUrl({ scheduleId, coachId, method: 'PUBLISH' })
                        : null,
                    reportUrl: scheduleId ? buildCoachReportUrl(scheduleId, coachId) : null,
                    studentUrl:
                        scheduleId && studentId
                            ? buildCoachStudentUrl(scheduleId, coachId, studentId, 'chart')
                            : null,
                },
            })
        }

        if (action === 'send_consultation_message') {
            const message =
                typeof body?.message === 'string' ? body.message.trim() : ''
            if (!message) {
                return NextResponse.json(
                    { success: false, error: '送信するメッセージを入力してください。' },
                    { status: 400 }
                )
            }

            const supabaseAdmin = createAdminClient()
            const [leadRes, coachRes] = await Promise.all([
                supabaseAdmin
                    .from('leads')
                    .select('id, assigned_coach_id, status')
                    .eq('id', leadId)
                    .maybeSingle(),
                supabaseAdmin
                    .from('profiles')
                    .select('full_name')
                    .eq('id', coachId)
                    .maybeSingle(),
            ])

            if (
                !leadRes.data ||
                leadRes.data.assigned_coach_id !== coachId ||
                leadRes.data.status !== LEAD_CONSULTATION_STATUS
            ) {
                return NextResponse.json(
                    {
                        success: false,
                        error: '現在あなたが日程相談を担当している案件ではありません。',
                    },
                    { status: 403 }
                )
            }

            const result = await postConsultationMessageCore({
                leadId,
                senderRole: 'coach',
                senderId: coachId,
                senderName: coachRes.data?.full_name
                    ? `${coachRes.data.full_name} コーチ`
                    : '担当コーチ',
                message,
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

            const thread = await listConsultationThreadCore(leadId).catch(() => [])
            return NextResponse.json({
                success: true,
                thread,
            })
        }

        if (action === 'assign') {
            const rawChoice = body?.selectedDateChoice
            const selectedDateChoice: '1' | '2' | '3' | 'custom' | undefined =
                rawChoice === '1' || rawChoice === '2' || rawChoice === '3' || rawChoice === 'custom'
                    ? rawChoice
                    : undefined
            const customDate =
                typeof body?.customDate === 'string' ? body.customDate.trim() : undefined
            const customStartTime =
                typeof body?.customStartTime === 'string' ? body.customStartTime.trim() : undefined
            const durationMinutes: 60 | 90 | undefined =
                body?.durationMinutes === 90 ? 90 : body?.durationMinutes === 60 ? 60 : undefined
            const locationMode: 'candidate' | 'propose' | undefined =
                body?.locationMode === 'propose'
                    ? 'propose'
                    : body?.locationMode === 'candidate'
                      ? 'candidate'
                      : undefined
            const selectedLocation =
                typeof body?.selectedLocation === 'string' ? body.selectedLocation.trim() : ''
            const locationProposalNote =
                typeof body?.locationProposalNote === 'string' && body.locationProposalNote.trim()
                    ? body.locationProposalNote.trim()
                    : undefined

            if (!selectedLocation) {
                return NextResponse.json(
                    { success: false, error: 'レッスン場所（プール）を選択または入力してください。' },
                    { status: 400 }
                )
            }

            // 日程未定案件で未合意のまま誤確定（翌日10時等）される事故を防止
            const supabaseAdmin = createAdminClient()
            const { data: targetLead } = await supabaseAdmin
                .from('leads')
                .select('id, datetime1, datetime2, datetime3')
                .eq('id', leadId)
                .maybeSingle()

            if (targetLead && isUndecidedScheduleLead(targetLead)) {
                if (!body?.agreedWithCustomer || !customDate || !customStartTime) {
                    return NextResponse.json(
                        {
                            success: false,
                            error:
                                '日程未定の案件です。「担当として日程相談を開始」または「候補日程を提案」をご利用ください（合意済みの場合は確認チェックを入れてください）。',
                        },
                        { status: 400 }
                    )
                }
            }

            const result = await selfAssignLeadCore({
                leadId,
                coachId,
                selectedDateChoice,
                customDate,
                customStartTime,
                durationMinutes,
                locationMode,
                selectedLocation,
                locationProposalNote,
            })

            if (!result.success) {
                return NextResponse.json(
                    {
                        success: false,
                        error: result.error || 'アサイン処理に失敗しました。',
                    },
                    { status: 400 }
                )
            }

            await markCoachLeadNotificationsRead(coachId, leadId).catch(() => 0)

            const scheduleId = result.scheduleId || null
            const studentId = result.studentId || null
            return NextResponse.json({
                success: true,
                studentId,
                scheduleId,
                confirmedDatetime: result.confirmedDatetime || null,
                confirmedLocation: result.confirmedLocation || selectedLocation,
                links: {
                    boardUrl: buildCoachBoardUrl({ coachId, tab: 'assigned' }),
                    calendarIcsUrl: scheduleId
                        ? buildCalendarEventIcsUrl({ scheduleId, coachId, method: 'PUBLISH' })
                        : null,
                    reportUrl: scheduleId ? buildCoachReportUrl(scheduleId, coachId) : null,
                    studentUrl:
                        scheduleId && studentId
                            ? buildCoachStudentUrl(scheduleId, coachId, studentId, 'chart')
                            : null,
                },
            })
        }

        if (action === 'cancel') {
            const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''
            if (!reason) {
                return NextResponse.json(
                    { success: false, error: 'キャンセル（辞退）の理由を入力または選択してください。' },
                    { status: 400 }
                )
            }

            const supabaseAdmin = createAdminClient()
            const { data: lead } = await supabaseAdmin
                .from('leads')
                .select('id, assigned_coach_id, status')
                .eq('id', leadId)
                .maybeSingle()

            if (!lead) {
                return NextResponse.json(
                    { success: false, error: '対象の案件が見つかりません。' },
                    { status: 404 }
                )
            }

            if (lead.assigned_coach_id !== coachId) {
                return NextResponse.json(
                    {
                        success: false,
                        error: '現在あなたの担当になっている案件ではありません。',
                    },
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
                        error: result.error || 'アサインのキャンセル処理に失敗しました。',
                    },
                    { status: 400 }
                )
            }

            await markCoachLeadNotificationsRead(coachId, leadId).catch(() => 0)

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
        console.error('[API /api/proposals/coach-case-action POST] Error:', error)
        return NextResponse.json(
            { success: false, error: '処理中にエラーが発生しました。時間をおいて再度お試しください。' },
            { status: 500 }
        )
    }
}
