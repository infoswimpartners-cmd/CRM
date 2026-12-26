import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { buildCalendarFeedIcs, IcsEventItem } from '@/lib/ical'
import { buildCoachBoardUrl } from '@/lib/proposal-token'
import {
    buildCoachReportUrl,
    buildCoachStudentUrl,
    sanitizeCoachVisibleNotes,
} from '@/lib/quick-coach-links'

export const dynamic = 'force-dynamic'

/**
 * コーチ専用のiCalendar (.ics) 購読フィードAPI
 * Appleカレンダー / Googleカレンダー / Outlook 等の「URLでカレンダーを追加(webcal/https)」に対応
 * - キャンセル済みスケジュール (status === 'cancelled' / billing_status === 'cancelled') を確実に除外
 * - カレンダー予定内のURL・詳細リンクをログイン不要のトークンURL（報告・カルテ・通知ボード）へ統一
 */
export async function GET(
    request: Request,
    context: { params: Promise<{ token: string }> }
) {
    try {
        const { token: rawToken } = await context.params
        const cleanToken = (rawToken || '').replace(/\.ics$/i, '').trim()

        // フォーマットチェック（不正トークンを早期弾き）
        if (!cleanToken || !/^[a-f0-9]{16,64}$/i.test(cleanToken)) {
            return new NextResponse('Calendar feed not found', { status: 404 })
        }

        const supabaseAdmin = createAdminClient()

        // トークンから該当コーチIDを特定
        const { data: tokenRow, error: tokenError } = await supabaseAdmin
            .from('app_configs')
            .select('key')
            .like('key', 'coach_ical_token:%')
            .eq('value', cleanToken)
            .maybeSingle()

        if (tokenError || !tokenRow?.key) {
            return new NextResponse('Calendar feed not found', { status: 404 })
        }

        const coachId = tokenRow.key.replace('coach_ical_token:', '').trim()
        if (!coachId) {
            return new NextResponse('Calendar feed not found', { status: 404 })
        }

        // コーチ情報取得
        const { data: coach } = await supabaseAdmin
            .from('profiles')
            .select('full_name')
            .eq('id', coachId)
            .maybeSingle()

        const coachName = coach?.full_name || '担当コーチ'

        // 過去90日〜今後の対象スケジュールを取得
        // ※ Postgres の <> 'cancelled' は NULL 行まで除外するため、全行取得後に JS で安全にキャンセル行を除外する
        const ninetyDaysAgo = new Date()
        ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90)

        const { data: schedules, error: schedError } = await supabaseAdmin
            .from('lesson_schedules')
            .select(`
                id,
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
            .eq('coach_id', coachId)
            .gte('start_time', ninetyDaysAgo.toISOString())
            .order('start_time', { ascending: true })

        if (schedError) {
            console.error('[Calendar Feed API] Schedule fetch error:', schedError)
            return new NextResponse('Failed to load schedule', { status: 500 })
        }

        const appUrl =
            process.env.NEXT_PUBLIC_APP_URL ||
            process.env.NEXT_PUBLIC_SITE_URL ||
            'https://manager.swim-partners.com'
        const boardUrl = buildCoachBoardUrl({ coachId, baseUrl: appUrl })

        const events: IcsEventItem[] = (schedules || [])
            .filter(
                (s: any) =>
                    s.start_time &&
                    s.end_time &&
                    s.status !== 'cancelled' &&
                    s.billing_status !== 'cancelled'
            )
            .map((s: any) => {
                const student = Array.isArray(s.students) ? s.students[0] : s.students
                let summary = s.title || 'レッスン'
                if (student?.full_name) {
                    const studentLabel = student.second_student_name
                        ? `${student.full_name} & ${student.second_student_name}様`
                        : `${student.full_name}様`
                    summary = s.location ? `${studentLabel}@${s.location}` : studentLabel
                }

                const reportUrl = buildCoachReportUrl(s.id, coachId)
                const descLines: string[] = []
                if (student?.full_name) {
                    descLines.push(
                        `生徒: ${
                            student.second_student_name
                                ? `${student.full_name} & ${student.second_student_name}`
                                : student.full_name
                        } 様`
                    )
                }
                if (s.location) {
                    descLines.push(`場所: ${s.location}`)
                }
                const cleanNotes = sanitizeCoachVisibleNotes(s.notes)
                if (cleanNotes) {
                    descLines.push(`メモ: ${cleanNotes}`)
                }
                if (s.student_id) {
                    const studentUrl = buildCoachStudentUrl(
                        s.id,
                        coachId,
                        s.student_id,
                        'chart',
                        s.start_time
                    )
                    descLines.push(`生徒カルテ(ログイン不要): ${studentUrl}`)
                }
                if (!s.is_reported) {
                    descLines.push(`レッスン報告(ログイン不要): ${reportUrl}`)
                }
                descLines.push(`通知・案件ボード(ログイン不要): ${boardUrl}`)

                return {
                    id: s.id,
                    summary,
                    location: s.location || '',
                    description: descLines.join('\n'),
                    startTime: s.start_time,
                    endTime: s.end_time,
                    url: s.is_reported ? boardUrl : reportUrl,
                }
            })

        const icsText = buildCalendarFeedIcs(`Swim Partners (${coachName})`, events)

        return new NextResponse(icsText, {
            status: 200,
            headers: {
                'Content-Type': 'text/calendar; charset=utf-8',
                'Content-Disposition': 'inline; filename="swim-partners-schedule.ics"',
                'Cache-Control': 'no-cache, no-store, must-revalidate',
            },
        })
    } catch (error) {
        console.error('[Calendar Feed API] Unexpected error:', error)
        return new NextResponse('Internal Server Error', { status: 500 })
    }
}
