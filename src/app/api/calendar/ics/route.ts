import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { buildSingleEventIcs } from '@/lib/ical'
import {
    buildCoachBoardUrl,
    verifyCalendarEventIcsToken,
} from '@/lib/proposal-token'
import { listCoachNotifications } from '@/lib/coach-notification-store'
import {
    buildCoachReportUrl,
    buildCoachStudentUrl,
    sanitizeCoachVisibleNotes,
} from '@/lib/quick-coach-links'

export const dynamic = 'force-dynamic'

/**
 * コーチ向け・ログイン不要の単一レッスン予定 .ics ダウンロードAPI
 * GET /api/calendar/ics?t=<token>
 * - PUBLISH: アサイン確定レッスンをカレンダーへ1タップ追加
 * - CANCEL: アサイン解除された予定をカレンダーからキャンセル更新
 */
export async function GET(request: NextRequest) {
    try {
        const token = (request.nextUrl.searchParams.get('t') || '').trim()
        const verified = verifyCalendarEventIcsToken(token)

        if (!verified.ok) {
            return new NextResponse(
                verified.reason === 'expired'
                    ? 'Calendar link expired'
                    : 'Invalid calendar link',
                { status: 401 }
            )
        }

        const supabaseAdmin = createAdminClient()
        const { data: schedule } = await supabaseAdmin
            .from('lesson_schedules')
            .select(`
                id,
                coach_id,
                student_id,
                title,
                start_time,
                end_time,
                location,
                notes,
                status,
                billing_status,
                is_reported,
                students (
                    full_name,
                    second_student_name
                )
            `)
            .eq('id', verified.scheduleId)
            .maybeSingle()

        const boardUrl = buildCoachBoardUrl({ coachId: verified.coachId })
        const isCancelRequested =
            verified.method === 'CANCEL' ||
            schedule?.status === 'cancelled' ||
            schedule?.billing_status === 'cancelled'

        // スケジュールが存在する場合はコーチ本人確認（CANCEL時は解除後でも許可）
        if (schedule && schedule.coach_id && schedule.coach_id !== verified.coachId && !isCancelRequested) {
            return new NextResponse('Calendar event not authorized', { status: 403 })
        }

        let summary = 'Swim Partners レッスン'
        let location = ''
        let startTime: string = new Date().toISOString()
        let endTime: string = new Date(Date.now() + 60 * 60 * 1000).toISOString()
        const descLines: string[] = []
        let eventUrl = boardUrl

        if (schedule && schedule.start_time) {
            const student = Array.isArray(schedule.students)
                ? schedule.students[0]
                : schedule.students
            if (student?.full_name) {
                const studentLabel = student.second_student_name
                    ? `${student.full_name} & ${student.second_student_name}様`
                    : `${student.full_name}様`
                summary = schedule.location ? `${studentLabel}@${schedule.location}` : studentLabel
                descLines.push(`生徒: ${studentLabel}`)
            } else if (schedule.title) {
                summary = schedule.title
            }

            location = schedule.location || ''
            startTime = schedule.start_time
            endTime =
                schedule.end_time ||
                new Date(new Date(schedule.start_time).getTime() + 60 * 60 * 1000).toISOString()

            if (location) {
                descLines.push(`場所: ${location}`)
            }
            const cleanNotes = sanitizeCoachVisibleNotes(schedule.notes)
            if (cleanNotes) {
                descLines.push(`メモ: ${cleanNotes}`)
            }
            if (!isCancelRequested) {
                if (schedule.student_id) {
                    descLines.push(
                        `生徒カルテ(ログイン不要): ${buildCoachStudentUrl(
                            schedule.id,
                            verified.coachId,
                            schedule.student_id,
                            'chart',
                            schedule.start_time
                        )}`
                    )
                }
                const reportUrl = buildCoachReportUrl(schedule.id, verified.coachId)
                if (!schedule.is_reported) {
                    descLines.push(`レッスン報告(ログイン不要): ${reportUrl}`)
                    eventUrl = reportUrl
                }
            } else {
                summary = `【キャンセル】${summary}`
                descLines.unshift('※このレッスンアサインは解除（キャンセル）されました。')
            }
            descLines.push(`通知・案件ボード(ログイン不要): ${boardUrl}`)
        } else if (isCancelRequested) {
            // アサイン解除で lesson_schedules 行が削除済みの場合、通知履歴から直前の日時・会場を復元
            const recentNotifications = await listCoachNotifications(verified.coachId, 50).catch(
                () => []
            )
            const matchedNotif = recentNotifications.find(
                (n) => n.scheduleId === verified.scheduleId
            )
            const d = matchedNotif?.details || {}
            const studentName =
                typeof d.studentName === 'string' && d.studentName.trim()
                    ? `${d.studentName.trim()}様`
                    : '体験レッスン'
            location =
                (typeof d.previousLocation === 'string' && d.previousLocation) ||
                (typeof d.confirmedLocation === 'string' && d.confirmedLocation) ||
                ''
            summary = `【キャンセル】${location ? `${studentName}@${location}` : studentName}`
            if (typeof d.previousStartTimeIso === 'string' && d.previousStartTimeIso) {
                startTime = d.previousStartTimeIso
            } else if (typeof d.startTimeIso === 'string' && d.startTimeIso) {
                startTime = d.startTimeIso
            }
            if (typeof d.previousEndTimeIso === 'string' && d.previousEndTimeIso) {
                endTime = d.previousEndTimeIso
            } else if (typeof d.endTimeIso === 'string' && d.endTimeIso) {
                endTime = d.endTimeIso
            } else {
                endTime = new Date(new Date(startTime).getTime() + 60 * 60 * 1000).toISOString()
            }
            descLines.push('※このレッスンアサインは解除（キャンセル）されました。')
            if (typeof d.reason === 'string' && d.reason.trim()) {
                descLines.push(`理由: ${d.reason.trim()}`)
            }
            descLines.push(`通知・案件ボード(ログイン不要): ${boardUrl}`)
        } else {
            return new NextResponse('Schedule not found', { status: 404 })
        }

        const icsText = buildSingleEventIcs(
            {
                id: verified.scheduleId,
                summary,
                location,
                description: descLines.join('\n'),
                startTime,
                endTime,
                url: eventUrl,
            },
            {
                method: isCancelRequested ? 'CANCEL' : 'PUBLISH',
                status: isCancelRequested ? 'CANCELLED' : 'CONFIRMED',
            }
        )

        const safeId = verified.scheduleId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'event'
        const filename = isCancelRequested
            ? `lesson-cancel-${safeId}.ics`
            : `lesson-${safeId}.ics`

        return new NextResponse(icsText, {
            status: 200,
            headers: {
                'Content-Type': 'text/calendar; charset=utf-8',
                'Content-Disposition': `attachment; filename="${filename}"`,
                'Cache-Control': 'no-store, private',
                'X-Robots-Tag': 'noindex, nofollow',
            },
        })
    } catch (error) {
        console.error('[API /api/calendar/ics GET] Unexpected error:', error)
        return new NextResponse('Internal Server Error', { status: 500 })
    }
}
