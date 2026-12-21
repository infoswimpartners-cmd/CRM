import { createAdminClient } from '@/lib/supabase/admin'
import {
    createCalendarEvent,
    deleteCalendarEvent,
    getCoachRefreshToken,
    getFreeBusy,
} from '@/lib/google-calendar'
import { getCoachGoogleChatWebhookUrl } from '@/lib/coach-notifications'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import { formatProposalDeadlineJst } from '@/lib/lead-schedule-proposal'

/**
 * 日程逆提案の空き枠重複チェック ＆ Googleカレンダー自動仮押さえ・自動解除ヘルパー
 */

export interface SlotConflictDetail {
    source: 'lesson_schedule' | 'other_proposal' | 'google_calendar'
    summary: string
    startTime: string
    endTime: string
}

export interface CoachSlotAvailabilityResult {
    available: boolean
    /** 完全に時間が重なるハード競合（原則ブロック） */
    hardConflicts: SlotConflictDetail[]
    /** 前後30分以内の移動バッファ注意（警告のみ） */
    bufferWarnings: SlotConflictDetail[]
    checkedGoogleCalendar: boolean
}

const TRAVEL_BUFFER_MS = 30 * 60 * 1000
const GOOGLE_FREEBUSY_TIMEOUT_MS = 2500

function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
    return aStart < bEnd && bStart < aEnd
}

/**
 * タイムアウト保護付きで Google Calendar FreeBusy を取得する
 */
async function getFreeBusyWithTimeout(
    refreshToken: string,
    timeMinIso: string,
    timeMaxIso: string
): Promise<Array<{ start: string; end: string }> | null> {
    try {
        const result = await Promise.race([
            getFreeBusy(refreshToken, timeMinIso, timeMaxIso),
            new Promise<null>((resolve) =>
                setTimeout(() => resolve(null), GOOGLE_FREEBUSY_TIMEOUT_MS)
            ),
        ])
        if (!Array.isArray(result)) return null
        return result as Array<{ start: string; end: string }>
    } catch {
        return null
    }
}

/**
 * 指定コーチの特定時間帯に重複予定（確定スケジュール・他案件仮提案・Googleカレンダー）がないか検証する
 */
export async function checkCoachSlotAvailability(params: {
    coachId: string
    startTimeIso: string
    endTimeIso: string
    excludeProposalId?: string | null
    excludeLeadId?: string | null
    skipGoogleCalendar?: boolean
    supabaseAdmin?: ReturnType<typeof createAdminClient>
}): Promise<CoachSlotAvailabilityResult> {
    const supabaseAdmin = params.supabaseAdmin || createAdminClient()
    const targetStartMs = new Date(params.startTimeIso).getTime()
    const targetEndMs = new Date(params.endTimeIso).getTime()

    if (isNaN(targetStartMs) || isNaN(targetEndMs) || targetEndMs <= targetStartMs) {
        return {
            available: false,
            hardConflicts: [
                {
                    source: 'lesson_schedule',
                    summary: '指定された時間範囲が不正です',
                    startTime: params.startTimeIso,
                    endTime: params.endTimeIso,
                },
            ],
            bufferWarnings: [],
            checkedGoogleCalendar: false,
        }
    }

    const windowStartIso = new Date(targetStartMs - TRAVEL_BUFFER_MS).toISOString()
    const windowEndIso = new Date(targetEndMs + TRAVEL_BUFFER_MS).toISOString()

    // 1. 確定済み lesson_schedules ＆ 他アクティブ提案枠を並列取得
    const [schedulesRes, otherProposalsRes, refreshToken] = await Promise.all([
        supabaseAdmin
            .from('lesson_schedules')
            .select('id, title, start_time, end_time, status, location')
            .eq('coach_id', params.coachId)
            .neq('status', 'cancelled')
            .lt('start_time', windowEndIso)
            .gt('end_time', windowStartIso),
        supabaseAdmin
            .from('lead_schedule_proposals')
            .select('id, lead_id, start_time, end_time, location, status, expires_at')
            .eq('coach_id', params.coachId)
            .in('status', ['pending_admin', 'open'])
            .gt('expires_at', new Date().toISOString())
            .lt('start_time', windowEndIso)
            .gt('end_time', windowStartIso),
        params.skipGoogleCalendar
            ? Promise.resolve(null)
            : getCoachRefreshToken(supabaseAdmin, params.coachId).catch(() => null),
    ])

    const hardConflicts: SlotConflictDetail[] = []
    const bufferWarnings: SlotConflictDetail[] = []

    // 2. lesson_schedules 照合
    for (const sched of (schedulesRes.data || []) as Array<{
        id: string
        title: string | null
        start_time: string
        end_time: string | null
        location: string | null
    }>) {
        const sStart = new Date(sched.start_time).getTime()
        const sEnd = sched.end_time ? new Date(sched.end_time).getTime() : sStart + 60 * 60 * 1000
        if (isNaN(sStart) || isNaN(sEnd)) continue

        const summary = sched.title || sched.location || '登録済みレッスン'
        if (rangesOverlap(targetStartMs, targetEndMs, sStart, sEnd)) {
            hardConflicts.push({
                source: 'lesson_schedule',
                summary,
                startTime: sched.start_time,
                endTime: new Date(sEnd).toISOString(),
            })
        } else if (
            rangesOverlap(
                targetStartMs - TRAVEL_BUFFER_MS,
                targetEndMs + TRAVEL_BUFFER_MS,
                sStart,
                sEnd
            )
        ) {
            bufferWarnings.push({
                source: 'lesson_schedule',
                summary: `${summary}（移動時間30分未満）`,
                startTime: sched.start_time,
                endTime: new Date(sEnd).toISOString(),
            })
        }
    }

    // 3. 他案件へのアクティブな提案枠（仮押さえ中）照合
    for (const prop of (otherProposalsRes.data || []) as Array<{
        id: string
        lead_id: string
        start_time: string
        end_time: string
        location: string | null
    }>) {
        if (params.excludeProposalId && prop.id === params.excludeProposalId) continue
        if (params.excludeLeadId && prop.lead_id === params.excludeLeadId) continue

        const pStart = new Date(prop.start_time).getTime()
        const pEnd = new Date(prop.end_time).getTime()
        if (isNaN(pStart) || isNaN(pEnd)) continue

        const summary = `他案件への仮提案（${prop.location || '場所未定'}）`
        if (rangesOverlap(targetStartMs, targetEndMs, pStart, pEnd)) {
            hardConflicts.push({
                source: 'other_proposal',
                summary,
                startTime: prop.start_time,
                endTime: prop.end_time,
            })
        } else if (
            rangesOverlap(
                targetStartMs - TRAVEL_BUFFER_MS,
                targetEndMs + TRAVEL_BUFFER_MS,
                pStart,
                pEnd
            )
        ) {
            bufferWarnings.push({
                source: 'other_proposal',
                summary: `${summary}（前後30分以内）`,
                startTime: prop.start_time,
                endTime: prop.end_time,
            })
        }
    }

    // 4. Googleカレンダー FreeBusy 照合（連携済みコーチのみ・タイムアウト保護）
    // ※ 自分が作成した仮押さえ予定そのものと誤判定しないよう、呼び出し元が確定直前チェックする際は
    //   excludeProposalId に紐づく自身の仮押さえ時間帯と完全一致する busy 枠を1件だけ除外する
    let checkedGoogleCalendar = false
    if (refreshToken) {
        const busySlots = await getFreeBusyWithTimeout(refreshToken, windowStartIso, windowEndIso)
        if (busySlots !== null) {
            checkedGoogleCalendar = true
            let skippedSelfHold = false
            for (const busy of busySlots) {
                const bStart = new Date(busy.start).getTime()
                const bEnd = new Date(busy.end).getTime()
                if (isNaN(bStart) || isNaN(bEnd)) continue

                // 確定直前チェック時、本提案の仮押さえ予定自身（完全一致）を1回だけスキップ
                if (
                    params.excludeProposalId &&
                    !skippedSelfHold &&
                    Math.abs(bStart - targetStartMs) < 60_000 &&
                    Math.abs(bEnd - targetEndMs) < 60_000
                ) {
                    skippedSelfHold = true
                    continue
                }

                if (rangesOverlap(targetStartMs, targetEndMs, bStart, bEnd)) {
                    hardConflicts.push({
                        source: 'google_calendar',
                        summary: 'Googleカレンダーの既存予定',
                        startTime: busy.start,
                        endTime: busy.end,
                    })
                }
            }
        }
    }

    return {
        available: hardConflicts.length === 0,
        hardConflicts,
        bufferWarnings,
        checkedGoogleCalendar,
    }
}

/**
 * コーチのGoogleカレンダーへ「【仮押さえ】体験候補」予定を自動登録する
 * （ダブルブッキング防止のため、確定・落選・取り下げ・期限切れ時に自動削除する）
 */
export async function createProposalCalendarHold(params: {
    coachId: string
    leadId: string
    customerDisplayName: string
    startTimeIso: string
    endTimeIso: string
    location: string
    expiresAtIso: string
    supabaseAdmin?: ReturnType<typeof createAdminClient>
}): Promise<string | null> {
    try {
        const supabaseAdmin = params.supabaseAdmin || createAdminClient()
        const refreshToken = await getCoachRefreshToken(supabaseAdmin, params.coachId)
        if (!refreshToken) return null

        const deadlineLabel = formatProposalDeadlineJst(params.expiresAtIso)
        const eventId = await createCalendarEvent(refreshToken, {
            summary: `【仮押さえ】体験候補（${params.customerDisplayName}様）`,
            description: [
                'Swim Partners 体験レッスン日程提案の仮押さえ枠です。',
                `回答期限: ${deadlineLabel}`,
                `予定会場: ${params.location}`,
                `案件ID: ${params.leadId}`,
                '※お客様が別日程を選択された場合や期限切れ時は自動で削除されます。',
            ].join('\n'),
            location: params.location,
            start: params.startTimeIso,
            end: params.endTimeIso,
        })

        return eventId
    } catch (err) {
        console.error('[Proposal Calendar Hold] Failed to create hold event:', err)
        return null
    }
}

/**
 * コーチのGoogleカレンダーから仮押さえイベントを安全に削除する
 */
export async function deleteProposalCalendarHold(params: {
    coachId: string
    calendarEventId: string | null | undefined
    supabaseAdmin?: ReturnType<typeof createAdminClient>
}): Promise<boolean> {
    if (!params.calendarEventId) return false
    try {
        const supabaseAdmin = params.supabaseAdmin || createAdminClient()
        const refreshToken = await getCoachRefreshToken(supabaseAdmin, params.coachId)
        if (!refreshToken) return false

        return await deleteCalendarEvent(refreshToken, params.calendarEventId)
    } catch (err) {
        console.error('[Proposal Calendar Hold] Failed to delete hold event:', err)
        return false
    }
}

export interface ReleasedProposalHold {
    proposal_id: string
    coach_id: string
    calendar_hold_event_id: string | null
    formatted_datetime: string
    location: string
}

/**
 * 落選・別コーチ確定・期限切れとなった提案枠について、
 * 1) コーチGoogleカレンダーの仮押さえ予定を自動削除
 * 2) 該当コーチの個別Google Chatスペースへ「仮押さえ解除のお知らせ」を自動通知
 */
export async function releaseCoachProposalHolds(params: {
    leadId: string
    leadDisplayName: string
    reasonLabel: string
    holds: ReleasedProposalHold[]
    /** 採用確定した本人のコーチID（本人の仮押さえカレンダーは削除するが落選通知は送らない） */
    winnerCoachId?: string | null
    /** 採用枠自身の仮押さえカレンダーイベントID（本予定作成前に削除） */
    winnerCalendarHoldEventId?: string | null
    supabaseAdmin?: ReturnType<typeof createAdminClient>
}): Promise<{ deletedCalendarCount: number; notifiedCoachCount: number }> {
    const supabaseAdmin = params.supabaseAdmin || createAdminClient()
    let deletedCalendarCount = 0
    let notifiedCoachCount = 0

    // 1. カレンダー仮押さえの並列削除（当選枠＋全落選枠）
    const deleteTasks: Promise<boolean>[] = []
    if (params.winnerCoachId && params.winnerCalendarHoldEventId) {
        deleteTasks.push(
            deleteProposalCalendarHold({
                coachId: params.winnerCoachId,
                calendarEventId: params.winnerCalendarHoldEventId,
                supabaseAdmin,
            })
        )
    }
    for (const hold of params.holds) {
        if (hold.calendar_hold_event_id) {
            deleteTasks.push(
                deleteProposalCalendarHold({
                    coachId: hold.coach_id,
                    calendarEventId: hold.calendar_hold_event_id,
                    supabaseAdmin,
                })
            )
        }
    }

    const deleteResults = await Promise.allSettled(deleteTasks)
    for (const r of deleteResults) {
        if (r.status === 'fulfilled' && r.value) {
            deletedCalendarCount++
        }
    }

    // 2. 落選・解除となった他コーチごとに枠をまとめてGoogle Chat通知（1コーチ1通）
    const holdsByCoach = new Map<string, ReleasedProposalHold[]>()
    for (const hold of params.holds) {
        if (params.winnerCoachId && hold.coach_id === params.winnerCoachId) {
            continue
        }
        const list = holdsByCoach.get(hold.coach_id) || []
        list.push(hold)
        holdsByCoach.set(hold.coach_id, list)
    }

    if (holdsByCoach.size > 0) {
        const coachIds = Array.from(holdsByCoach.keys())
        const { data: profiles } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name')
            .in('id', coachIds)

        const coachNameMap = new Map<string, string>()
        for (const p of (profiles || []) as Array<{ id: string; full_name: string | null }>) {
            coachNameMap.set(p.id, p.full_name || 'コーチ')
        }

        const notifyTasks = Array.from(holdsByCoach.entries()).map(async ([coachId, coachHolds]) => {
            try {
                const { webhookUrl } = await getCoachGoogleChatWebhookUrl(
                    supabaseAdmin,
                    coachId,
                    coachNameMap.get(coachId)
                )
                if (!webhookUrl) return false

                const slotLines = coachHolds
                    .map((h) => `・${h.formatted_datetime}（${h.location}）`)
                    .join('\n')

                const message = [
                    '🔓 *【仮押さえ自動解除のお知らせ】*',
                    `${params.leadDisplayName} 様の体験案件につきまして、${params.reasonLabel}`,
                    '',
                    '*■ 解除された仮押さえ枠*',
                    slotLines,
                    '',
                    'Googleカレンダーに仮押さえ予定が登録されていた場合は自動で削除しております。ご提案いただきありがとうございました。',
                ].join('\n')

                return await sendGoogleChatMessage(webhookUrl, message)
            } catch (notifyErr) {
                console.error(`[Release Proposal Holds] Failed to notify coach ${coachId}:`, notifyErr)
                return false
            }
        })

        const notifyResults = await Promise.allSettled(notifyTasks)
        for (const r of notifyResults) {
            if (r.status === 'fulfilled' && r.value) {
                notifiedCoachCount++
            }
        }
    }

    return { deletedCalendarCount, notifiedCoachCount }
}
