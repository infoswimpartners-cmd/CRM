import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import { GLOBAL_COACH_CHAT_SPACE_ID } from '@/lib/google-chat-api'
import { isGoogleChatSpaceResourceName } from '@/lib/secret-crypto'
import { emailService } from '@/lib/email'
import { lineService } from '@/lib/line'
import { getOfficialLineAccessTokenSync } from '@/lib/line-official-token'
import { buildSingleEventIcs } from '@/lib/ical'
import {
    buildCalendarEventIcsUrl,
    buildCoachBoardUrl,
    buildCoachCaseQuickUrl,
    buildCustomerScheduleSelectUrl,
    resolveProposalAppUrl,
} from '@/lib/proposal-token'
import {
    buildCoachReportUrl,
    buildCoachStudentUrl,
    computeAgeFromBirthDate,
    computeGradeLabelFromBirthDate,
    sanitizeCoachVisibleNotes,
} from '@/lib/quick-coach-links'
import {
    detectFlexibleLocationLead,
    isPlaceholderLocation,
    parseCandidateLocations,
} from '@/lib/lead-location-proposal'
import {
    detectScarceScheduleLead,
    isUndecidedScheduleLead,
    requiresConsultationAdminApproval,
} from '@/lib/lead-schedule-proposal'
import { isNinetyMinuteLead } from '@/lib/lead-datetime'
import {
    getCoachPersonalLineLink,
    recordCoachNotification,
    type CoachNotificationChannels,
    type CoachNotificationType,
} from '@/lib/coach-notification-store'
import { buildCustomerConsultationAssignedLineMessages } from '@/lib/line-trial-reception-card'

export { buildCustomerConsultationAssignedLineMessages }

export interface NotifyCoachAssignmentConfirmedParams {
    coachId: string
    coachName?: string | null
    coachEmail?: string | null
    lead?: Record<string, any> | null
    leadId?: string | null
    studentId?: string | null
    studentName: string
    studentKana?: string | null
    scheduleId?: string | null
    confirmedDatetime?: string | null
    startTimeIso?: string | null
    endTimeIso?: string | null
    confirmedLocation?: string | null
    isCoachLocationProposal?: boolean
    locationProposalNote?: string | null
    priceInfo?: string | null
    sourceLabel?: string | null
}

export interface NotifyCoachAssignmentCancelledParams {
    coachId: string
    coachName?: string | null
    coachEmail?: string | null
    leadId?: string | null
    studentId?: string | null
    scheduleId?: string | null
    studentName: string
    previousDatetime?: string | null
    previousStartTimeIso?: string | null
    previousEndTimeIso?: string | null
    previousLocation?: string | null
    reason?: string | null
    cancelledByLabel?: string | null
    isReassigned?: boolean
    calendarRemoved?: boolean
}

export interface NotifyCoachLeadRecruitmentParams {
    coachId: string
    coachName?: string | null
    coachEmail?: string | null
    lead: Record<string, any>
    candidateLocations: string[]
    isAdminCuratedLocation?: boolean
    matchReasons?: string[]
}

export interface CoachNotificationDispatchResult {
    notificationId: string
    gchatSent: boolean
    emailSent: boolean
    lineSent: boolean
}

const ADMIN_OR_GLOBAL_SPACE_NAME_REGEX = /(全体|公式ライン|公式LINE|承認|日程調整|テスト)/i

function safeText(value: string | null | undefined, fallback = '未設定'): string {
    const trimmed = typeof value === 'string' ? value.trim() : ''
    return trimmed.length > 0 ? trimmed : fallback
}

function escapeHtml(raw: string): string {
    return (raw || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

function isHttpUrl(url: string | null | undefined): url is string {
    if (!url || typeof url !== 'string') return false
    const trimmed = url.trim()
    return trimmed.startsWith('https://') || trimmed.startsWith('http://')
}

function ensureLoginFreeCoachUrl(url: string | null | undefined, fallbackUrl: string): string {
    if (!isHttpUrl(url)) return fallbackUrl
    try {
        const parsed = new URL(url)
        if (
            parsed.pathname.startsWith('/coach') ||
            parsed.pathname.startsWith('/customers') ||
            parsed.pathname.startsWith('/admin') ||
            parsed.pathname.startsWith('/students')
        ) {
            return fallbackUrl
        }
        return url
    } catch {
        return fallbackUrl
    }
}

function formatJstRangeLabel(startIso?: string | null, endIso?: string | null): string | null {
    if (!startIso) return null
    const startD = new Date(startIso)
    if (isNaN(startD.getTime())) return null

    const dateFmt = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        weekday: 'short',
    })
    const timeFmt = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    })

    const datePart = dateFmt.format(startD)
    const startPart = timeFmt.format(startD)

    if (endIso) {
        const endD = new Date(endIso)
        if (!isNaN(endD.getTime())) {
            return `${datePart} ${startPart}〜${timeFmt.format(endD)}`
        }
    }
    return `${datePart} ${startPart}`
}

function parseJapaneseDateTimeRangeToIso(
    dateTimeStr: string | null | undefined,
    defaultDurationMinutes = 60
): { startIso: string; endIso: string } | null {
    if (!dateTimeStr || typeof dateTimeStr !== 'string') return null
    const pad = (n: number) => String(n).padStart(2, '0')
    const nowJst = new Date(Date.now() + 9 * 60 * 60 * 1000)

    let year = nowJst.getUTCFullYear()
    let month = 0
    let day = 0
    let startHour = 10
    let startMin = 0
    let matched = false

    const fullMatch = dateTimeStr.match(
        /(\d{4})[年\/\-](\d{1,2})[月\/\-](\d{1,2})[^\d]*(\d{1,2}):(\d{2})/
    )
    if (fullMatch) {
        year = parseInt(fullMatch[1], 10)
        month = parseInt(fullMatch[2], 10)
        day = parseInt(fullMatch[3], 10)
        startHour = parseInt(fullMatch[4], 10)
        startMin = parseInt(fullMatch[5], 10)
        matched = true
    } else {
        const shortMatch = dateTimeStr.match(
            /(\d{1,2})[月\/\-](\d{1,2})[^\d]*(\d{1,2}):(\d{2})/
        )
        if (shortMatch) {
            month = parseInt(shortMatch[1], 10)
            day = parseInt(shortMatch[2], 10)
            startHour = parseInt(shortMatch[3], 10)
            startMin = parseInt(shortMatch[4], 10)
            matched = true
        }
    }

    if (!matched || month < 1 || month > 12 || day < 1 || day > 31) {
        return null
    }

    const startDate = new Date(
        `${year}-${pad(month)}-${pad(day)}T${pad(startHour)}:${pad(startMin)}:00+09:00`
    )
    if (isNaN(startDate.getTime())) return null

    let endDate: Date | null = null
    const endMatch = dateTimeStr.match(/[〜\-\~～]\s*(\d{1,2}):(\d{2})/)
    if (endMatch) {
        const endH = parseInt(endMatch[1], 10)
        const endM = parseInt(endMatch[2], 10)
        const candidateEnd = new Date(
            `${year}-${pad(month)}-${pad(day)}T${pad(endH)}:${pad(endM)}:00+09:00`
        )
        if (!isNaN(candidateEnd.getTime()) && candidateEnd > startDate) {
            endDate = candidateEnd
        }
    }

    if (!endDate) {
        const duration = dateTimeStr.includes('90分') ? 90 : defaultDurationMinutes
        endDate = new Date(startDate.getTime() + duration * 60 * 1000)
    }

    return {
        startIso: startDate.toISOString(),
        endIso: endDate.toISOString(),
    }
}

function formatGoogleCalendarUtcStamp(iso: string): string {
    const d = new Date(iso)
    const pad = (n: number) => String(n).padStart(2, '0')
    return (
        d.getUTCFullYear() +
        pad(d.getUTCMonth() + 1) +
        pad(d.getUTCDate()) +
        'T' +
        pad(d.getUTCHours()) +
        pad(d.getUTCMinutes()) +
        pad(d.getUTCSeconds()) +
        'Z'
    )
}

function buildGoogleCalendarTemplateUrl(params: {
    title: string
    startIso: string
    endIso: string
    location?: string | null
    details?: string | null
}): string {
    const qs = new URLSearchParams({
        action: 'TEMPLATE',
        text: params.title,
        dates: `${formatGoogleCalendarUtcStamp(params.startIso)}/${formatGoogleCalendarUtcStamp(params.endIso)}`,
    })
    if (params.location?.trim()) qs.set('location', params.location.trim())
    if (params.details?.trim()) qs.set('details', params.details.trim())
    return `https://calendar.google.com/calendar/render?${qs.toString()}`
}

function maskRecruitmentCustomerName(
    rawName: string | null | undefined,
    mode: 'show' | 'mask' | 'hide'
): string {
    const trimmed = (rawName || '').trim()
    if (!trimmed) return 'お客様'
    if (mode === 'hide') return '匿名希望 様'
    if (mode === 'show') return `${trimmed} 様`

    // mask モード: 姓または先頭1〜2文字のみ残して伏せ字化
    const parts = trimmed.split(/[\s　]+/).filter(Boolean)
    if (parts.length >= 2) {
        return `${parts[0]} * 様`
    }
    if (trimmed.length <= 1) return '* 様'
    return `${trimmed.slice(0, 1)}* 様`
}

async function getRecruitmentNameDisplayMode(
    supabaseAdmin: ReturnType<typeof createAdminClient>
): Promise<'show' | 'mask' | 'hide'> {
    try {
        const { data } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_display_settings')
            .maybeSingle()

        if (data?.value) {
            const parsed = JSON.parse(data.value)
            if (parsed?.name === 'hide' || parsed?.name === 'mask' || parsed?.name === 'show') {
                return parsed.name
            }
        }
    } catch {
        // パース失敗時はデフォルト（show）
    }
    return 'show'
}

function formatAgeAndGradeLabel(birthDateStr: string | null | undefined): string {
    const age = computeAgeFromBirthDate(birthDateStr)
    const grade = computeGradeLabelFromBirthDate(birthDateStr)
    if (age !== null && grade) return `${age}歳（${grade}）`
    if (age !== null) return `${age}歳`
    return '未入力'
}

async function resolveCoachProfileInfo(
    supabaseAdmin: ReturnType<typeof createAdminClient>,
    coachId: string,
    coachNameHint?: string | null,
    coachEmailHint?: string | null
): Promise<{ coachName: string; coachEmail: string | null }> {
    let coachName = (coachNameHint || '').trim()
    let coachEmail = (coachEmailHint || '').trim() || null

    if (!coachName || !coachEmail) {
        try {
            const { data: profile } = await supabaseAdmin
                .from('profiles')
                .select('full_name, email')
                .eq('id', coachId)
                .maybeSingle()

            if (!coachName && profile?.full_name) {
                coachName = String(profile.full_name).trim()
            }
            if (!coachEmail && profile?.email) {
                coachEmail = String(profile.email).trim()
            }
        } catch (err) {
            console.warn('[CoachNotificationDispatcher] resolveCoachProfileInfo warning:', err)
        }
    }

    return {
        coachName: coachName || '担当コーチ',
        coachEmail,
    }
}

async function resolveEventTimeWindow(params: {
    supabaseAdmin: ReturnType<typeof createAdminClient>
    scheduleId?: string | null
    startTimeIso?: string | null
    endTimeIso?: string | null
    datetimeText?: string | null
    defaultDurationMinutes?: number
}): Promise<{ startIso: string; endIso: string; scheduleLocation?: string | null } | null> {
    if (params.startTimeIso) {
        const s = new Date(params.startTimeIso)
        if (!isNaN(s.getTime())) {
            const e = params.endTimeIso ? new Date(params.endTimeIso) : null
            const endIso =
                e && !isNaN(e.getTime()) && e > s
                    ? e.toISOString()
                    : new Date(
                          s.getTime() + (params.defaultDurationMinutes || 60) * 60 * 1000
                      ).toISOString()
            return { startIso: s.toISOString(), endIso }
        }
    }

    if (params.scheduleId) {
        try {
            const { data: sched } = await params.supabaseAdmin
                .from('lesson_schedules')
                .select('start_time, end_time, location')
                .eq('id', params.scheduleId)
                .maybeSingle()

            if (sched?.start_time) {
                const s = new Date(sched.start_time)
                if (!isNaN(s.getTime())) {
                    const e = sched.end_time ? new Date(sched.end_time) : null
                    const endIso =
                        e && !isNaN(e.getTime()) && e > s
                            ? e.toISOString()
                            : new Date(s.getTime() + 60 * 60 * 1000).toISOString()
                    return {
                        startIso: s.toISOString(),
                        endIso,
                        scheduleLocation: sched.location || null,
                    }
                }
            }
        } catch {
            // スケジュール参照失敗時は文字列パースへフォールバック
        }
    }

    const parsed = parseJapaneseDateTimeRangeToIso(
        params.datetimeText,
        params.defaultDurationMinutes || 60
    )
    return parsed
}

/**
 * コーチ専用の Google Chat 送信先（Incoming Webhook URL または `spaces/XXXX` リソース名）を4段階で確実に解決する
 * 1. coach_google_chat_spaces テーブル（明示マッピング）
 * 2. line_bot_configs.gchat_webhook_id -> google_chat_webhooks
 * 3. app_configs の coach_onboarding:<coachId>（google_chat_webhook_id / google_chat_space_name）
 * 4. google_chat_webhooks の space_name（フルネーム完全一致優先 → 姓一致フォールバック、全体・管理用スペース除外）
 */
export async function resolveCoachGoogleChatDestination(
    coachId: string,
    coachFullName?: string | null
): Promise<string | null> {
    if (!coachId?.trim()) return null
    const supabaseAdmin = createAdminClient()

    // 1. coach_google_chat_spaces 明示マッピング
    try {
        const { data: spaceMapping } = await supabaseAdmin
            .from('coach_google_chat_spaces')
            .select('space_name, is_enabled')
            .eq('coach_id', coachId)
            .maybeSingle()

        if (
            spaceMapping &&
            spaceMapping.is_enabled !== false &&
            typeof spaceMapping.space_name === 'string' &&
            isGoogleChatSpaceResourceName(spaceMapping.space_name) &&
            spaceMapping.space_name.trim() !== GLOBAL_COACH_CHAT_SPACE_ID
        ) {
            return spaceMapping.space_name.trim()
        }
    } catch {
        // テーブル未適用環境では次へフォールバック
    }

    // 2. line_bot_configs.gchat_webhook_id
    try {
        const { data: botConfig } = await supabaseAdmin
            .from('line_bot_configs')
            .select('gchat_webhook_id, google_chat_webhooks(id, space_name, webhook_url, active)')
            .eq('coach_id', coachId)
            .maybeSingle()

        const wh = Array.isArray((botConfig as any)?.google_chat_webhooks)
            ? (botConfig as any).google_chat_webhooks[0]
            : (botConfig as any)?.google_chat_webhooks

        if (wh?.webhook_url && wh.active !== false && wh.webhook_url !== GLOBAL_COACH_CHAT_SPACE_ID) {
            return String(wh.webhook_url).trim()
        }
    } catch (err) {
        console.warn('[CoachNotificationDispatcher] line_bot_configs lookup warning:', err)
    }

    // 3. app_configs の coach_onboarding:<coachId>
    try {
        const { data: onboardingRow } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', `coach_onboarding:${coachId}`)
            .maybeSingle()

        if (onboardingRow?.value) {
            const parsed = JSON.parse(onboardingRow.value)
            if (typeof parsed?.google_chat_webhook_id === 'string' && parsed.google_chat_webhook_id) {
                const { data: whRow } = await supabaseAdmin
                    .from('google_chat_webhooks')
                    .select('webhook_url, active')
                    .eq('id', parsed.google_chat_webhook_id)
                    .maybeSingle()

                if (
                    whRow?.webhook_url &&
                    whRow.active !== false &&
                    whRow.webhook_url !== GLOBAL_COACH_CHAT_SPACE_ID
                ) {
                    return String(whRow.webhook_url).trim()
                }
            }
            if (
                typeof parsed?.google_chat_space_name === 'string' &&
                isGoogleChatSpaceResourceName(parsed.google_chat_space_name) &&
                parsed.google_chat_space_name.trim() !== GLOBAL_COACH_CHAT_SPACE_ID
            ) {
                return parsed.google_chat_space_name.trim()
            }
        }
    } catch {
        // パース失敗時は次へフォールバック
    }

    // 4. google_chat_webhooks の space_name からコーチ名検索
    let resolvedName = (coachFullName || '').trim()
    if (!resolvedName) {
        try {
            const { data: profile } = await supabaseAdmin
                .from('profiles')
                .select('full_name')
                .eq('id', coachId)
                .maybeSingle()
            resolvedName = (profile?.full_name || '').trim()
        } catch {
            // 無視
        }
    }

    const cleanCoachName = resolvedName.replace(/[\s　]+/g, '').replace(/コーチ$/, '')
    if (!cleanCoachName) return null

    try {
        const { data: allWebhooks } = await supabaseAdmin
            .from('google_chat_webhooks')
            .select('id, space_name, webhook_url')
            .eq('active', true)

        const coachSpaces = (allWebhooks || []).filter(
            (w: any) =>
                w?.webhook_url &&
                w.webhook_url !== GLOBAL_COACH_CHAT_SPACE_ID &&
                w.space_name &&
                !ADMIN_OR_GLOBAL_SPACE_NAME_REGEX.test(String(w.space_name))
        )

        // 4a. フルネーム完全包含一致を最優先
        const fullMatch = coachSpaces.find((w: any) =>
            String(w.space_name).replace(/[\s　]+/g, '').includes(cleanCoachName)
        )
        if (fullMatch?.webhook_url) {
            return String(fullMatch.webhook_url).trim()
        }

        // 4b. 姓（先頭2文字）一致
        const lastName = cleanCoachName.substring(0, 2)
        if (lastName.length >= 2) {
            const surnameMatches = coachSpaces.filter((w: any) =>
                String(w.space_name).replace(/[\s　]+/g, '').includes(lastName)
            )
            if (surnameMatches.length === 1 && surnameMatches[0]?.webhook_url) {
                return String(surnameMatches[0].webhook_url).trim()
            }
            if (surnameMatches.length > 1 && surnameMatches[0]?.webhook_url) {
                return String(surnameMatches[0].webhook_url).trim()
            }
        }
    } catch (err) {
        console.warn('[CoachNotificationDispatcher] google_chat_webhooks fallback warning:', err)
    }

    return null
}

function buildHtmlEmailShell(params: {
    accentColor: string
    badgeText: string
    heading: string
    subheading: string
    coachName: string
    introHtml: string
    sections: Array<{
        title: string
        rows: Array<{ label: string; value: string; highlight?: boolean }>
    }>
    noticeHtml?: string | null
    buttons: Array<{ label: string; url: string; primary?: boolean; color?: string }>
}): string {
    const sectionsHtml = params.sections
        .filter((sec) => sec.rows.length > 0)
        .map((sec) => {
            const rowsHtml = sec.rows
                .map(
                    (row) => `
                    <tr>
                        <td style="padding:10px 12px;border-bottom:1px solid #F1F5F9;width:34%;font-size:12px;color:#64748B;vertical-align:top;font-weight:600;">
                            ${escapeHtml(row.label)}
                        </td>
                        <td style="padding:10px 12px;border-bottom:1px solid #F1F5F9;font-size:14px;color:${row.highlight ? params.accentColor : '#0F172A'};font-weight:${row.highlight ? '700' : '500'};white-space:pre-wrap;line-height:1.55;">
                            ${escapeHtml(row.value)}
                        </td>
                    </tr>`
                )
                .join('')

            return `
            <div style="margin-top:18px;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;background:#FFFFFF;">
                <div style="background:#F8FAFC;padding:9px 14px;border-bottom:1px solid #E2E8F0;font-size:12px;font-weight:700;color:#334155;letter-spacing:0.03em;">
                    ${escapeHtml(sec.title)}
                </div>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
                    ${rowsHtml}
                </table>
            </div>`
        })
        .join('')

    const buttonsHtml = params.buttons
        .filter((btn) => isHttpUrl(btn.url))
        .map((btn) => {
            const bg = btn.primary ? btn.color || params.accentColor : '#F8FAFC'
            const fg = btn.primary ? '#FFFFFF' : '#0F172A'
            const border = btn.primary ? bg : '#CBD5E1'
            return `
            <div style="margin-top:10px;">
                <a href="${escapeHtml(btn.url)}" target="_blank" rel="noopener noreferrer"
                   style="display:block;text-align:center;text-decoration:none;padding:13px 16px;border-radius:10px;font-size:14px;font-weight:700;background:${bg};color:${fg};border:1px solid ${border};">
                    ${escapeHtml(btn.label)}
                </a>
            </div>`
        })
        .join('')

    return `<!DOCTYPE html>
<html lang="ja">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:16px;background:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Hiragino Sans','Noto Sans JP',sans-serif;color:#0F172A;">
    <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(15,23,42,0.06);border:1px solid #E2E8F0;">
        <div style="background:${params.accentColor};height:6px;"></div>
        <div style="padding:22px 20px 24px 20px;">
            <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:#F1F5F9;color:${params.accentColor};font-size:11px;font-weight:700;">
                ${escapeHtml(params.badgeText)}
            </div>
            <h1 style="margin:10px 0 4px 0;font-size:19px;line-height:1.4;color:#0F172A;">
                ${escapeHtml(params.heading)}
            </h1>
            <p style="margin:0 0 14px 0;font-size:13px;color:#64748B;">
                ${escapeHtml(params.subheading)}
            </p>
            <div style="font-size:14px;line-height:1.65;color:#1E293B;">
                <p style="margin:0 0 8px 0;font-weight:700;">${escapeHtml(params.coachName)} コーチ</p>
                ${params.introHtml}
            </div>
            ${sectionsHtml}
            ${
                params.noticeHtml
                    ? `<div style="margin-top:16px;padding:12px 14px;border-radius:10px;background:#F8FAFC;border:1px solid #E2E8F0;font-size:12px;line-height:1.6;color:#475569;">${params.noticeHtml}</div>`
                    : ''
            }
            <div style="margin-top:20px;">
                <div style="font-size:11px;color:#64748B;font-weight:700;margin-bottom:6px;">
                    ▼ ポータルログイン不要でそのまま確認・操作できます
                </div>
                ${buttonsHtml}
            </div>
            <div style="margin-top:22px;padding-top:14px;border-top:1px solid #E2E8F0;font-size:11px;color:#94A3B8;line-height:1.6;">
                Swim Partners コーチ通知システム（この通知のボタンはすべてログイン不要でご利用いただけます）
            </div>
        </div>
    </div>
</body>
</html>`
}

function buildLineFlexRow(label: string, value: string, highlightColor?: string): Record<string, any> {
    return {
        type: 'box',
        layout: 'vertical',
        spacing: 'none',
        contents: [
            {
                type: 'text',
                text: safeText(label, '項目'),
                color: '#64748B',
                size: 'xxs',
            },
            {
                type: 'text',
                text: safeText(value, '-'),
                color: highlightColor || '#0F172A',
                size: 'sm',
                weight: 'bold',
                margin: 'xs',
                wrap: true,
            },
        ],
    }
}

function buildCoachLineFlexCard(params: {
    altText: string
    accentColor: string
    badgeLabel: string
    title: string
    subtitle: string
    rows: Array<{ label: string; value: string; highlightColor?: string }>
    noteText?: string | null
    buttons: Array<
        | { kind: 'uri'; label: string; uri: string; primary?: boolean }
        | { kind: 'postback'; label: string; data: string; displayText?: string }
    >
}): Record<string, any> {
    const footerContents: Record<string, any>[] = []

    for (const btn of params.buttons) {
        if (btn.kind === 'uri') {
            if (!isHttpUrl(btn.uri)) continue
            footerContents.push({
                type: 'box',
                layout: 'vertical',
                backgroundColor: btn.primary ? params.accentColor : '#F8FAFC',
                borderColor: btn.primary ? params.accentColor : '#CBD5E1',
                borderWidth: '1px',
                cornerRadius: '8px',
                paddingAll: '12px',
                action: {
                    type: 'uri',
                    label: btn.label.slice(0, 20),
                    uri: btn.uri,
                },
                contents: [
                    {
                        type: 'text',
                        text: btn.label,
                        color: btn.primary ? '#FFFFFF' : '#0F172A',
                        size: 'sm',
                        weight: 'bold',
                        align: 'center',
                        wrap: true,
                    },
                ],
            })
        } else {
            footerContents.push({
                type: 'box',
                layout: 'vertical',
                backgroundColor: '#F1F5F9',
                borderColor: '#94A3B8',
                borderWidth: '1px',
                cornerRadius: '8px',
                paddingAll: '11px',
                action: {
                    type: 'postback',
                    label: btn.label.slice(0, 20),
                    data: btn.data,
                    ...(btn.displayText ? { displayText: btn.displayText } : {}),
                },
                contents: [
                    {
                        type: 'text',
                        text: btn.label,
                        color: '#334155',
                        size: 'xs',
                        weight: 'bold',
                        align: 'center',
                    },
                ],
            })
        }
    }

    if (params.noteText?.trim()) {
        footerContents.push({
            type: 'text',
            text: params.noteText.trim(),
            size: 'xxs',
            color: '#64748B',
            wrap: true,
            margin: 'sm',
        })
    }

    return {
        type: 'flex',
        altText: params.altText.slice(0, 390),
        contents: {
            type: 'bubble',
            size: 'mega',
            header: {
                type: 'box',
                layout: 'vertical',
                backgroundColor: params.accentColor,
                paddingAll: '4px',
                contents: [{ type: 'filler' }],
            },
            body: {
                type: 'box',
                layout: 'vertical',
                backgroundColor: '#FFFFFF',
                paddingAll: '20px',
                contents: [
                    {
                        type: 'text',
                        text: params.badgeLabel,
                        size: 'xxs',
                        color: params.accentColor,
                        weight: 'bold',
                    },
                    {
                        type: 'text',
                        text: params.title,
                        size: 'lg',
                        color: '#0F172A',
                        weight: 'bold',
                        margin: 'xs',
                        wrap: true,
                    },
                    {
                        type: 'text',
                        text: params.subtitle,
                        size: 'xs',
                        color: '#64748B',
                        margin: 'xs',
                        wrap: true,
                    },
                    {
                        type: 'separator',
                        color: '#E2E8F0',
                        margin: 'lg',
                    },
                    {
                        type: 'box',
                        layout: 'vertical',
                        spacing: 'md',
                        margin: 'lg',
                        contents: params.rows.map((r) =>
                            buildLineFlexRow(r.label, r.value, r.highlightColor)
                        ),
                    },
                ],
            },
            ...(footerContents.length > 0
                ? {
                      footer: {
                          type: 'box',
                          layout: 'vertical',
                          backgroundColor: '#FFFFFF',
                          paddingTop: '4px',
                          paddingBottom: '18px',
                          paddingStart: '20px',
                          paddingEnd: '20px',
                          spacing: 'sm',
                          contents: footerContents,
                      },
                  }
                : {}),
        },
    }
}

/**
 * 1. アサイン確定（体験レッスン確定・担当生徒アサイン確定）をコーチへマルチチャネル配信＆記録する
 */
export async function notifyCoachAssignmentConfirmed(
    params: NotifyCoachAssignmentConfirmedParams
): Promise<CoachNotificationDispatchResult> {
    const supabaseAdmin = createAdminClient()
    const notificationId = crypto.randomUUID()
    const baseUrl = resolveProposalAppUrl()

    const { coachName, coachEmail } = await resolveCoachProfileInfo(
        supabaseAdmin,
        params.coachId,
        params.coachName,
        params.coachEmail
    )

    // lead 情報が未渡しで leadId がある場合は補完取得
    let leadRecord: Record<string, any> | null = params.lead || null
    const effectiveLeadId = (params.leadId || leadRecord?.id || '').trim() || null
    if (!leadRecord && effectiveLeadId) {
        try {
            const { data } = await supabaseAdmin
                .from('leads')
                .select('*')
                .eq('id', effectiveLeadId)
                .maybeSingle()
            if (data) leadRecord = data
        } catch {
            // 無視
        }
    }

    // 生徒属性の補完（studentId 指定かつ lead が無い通常生徒アサイン時にも対応）
    let studentRecord: Record<string, any> | null = null
    if (params.studentId && !leadRecord) {
        try {
            const { data } = await supabaseAdmin
                .from('students')
                .select(
                    'id, full_name, full_name_kana, gender, birth_date, second_student_name, second_student_gender, second_student_birth_date, notes'
                )
                .eq('id', params.studentId)
                .maybeSingle()
            if (data) studentRecord = data
        } catch {
            // 無視
        }
    }

    const timeWindow = await resolveEventTimeWindow({
        supabaseAdmin,
        scheduleId: params.scheduleId,
        startTimeIso: params.startTimeIso,
        endTimeIso: params.endTimeIso,
        datetimeText: params.confirmedDatetime || leadRecord?.confirmed_datetime || null,
        defaultDurationMinutes: isNinetyMinuteLead(leadRecord?.notes) ? 90 : 60,
    })

    const studentName = safeText(
        params.studentName || leadRecord?.name || studentRecord?.full_name,
        'お客様'
    )
    const studentKana =
        (
            params.studentKana ||
            leadRecord?.full_name_kana ||
            studentRecord?.full_name_kana ||
            ''
        ).trim() || null
    const studentNameDisplay = studentKana
        ? `${studentName} 様（${studentKana}）`
        : `${studentName} 様`

    const genderLabel = safeText(leadRecord?.gender || studentRecord?.gender, '未設定')
    const ageGradeLabel = formatAgeAndGradeLabel(
        leadRecord?.birth_date || studentRecord?.birth_date
    )

    const secondName = (
        leadRecord?.second_student_name ||
        studentRecord?.second_student_name ||
        ''
    ).trim()
    let secondStudentSummary: string | null = null
    if (secondName) {
        const secGender = safeText(
            leadRecord?.second_student_gender || studentRecord?.second_student_gender,
            '未設定'
        )
        const secAge = formatAgeAndGradeLabel(
            leadRecord?.second_student_birth_date || studentRecord?.second_student_birth_date
        )
        secondStudentSummary = `${secondName} 様（${secGender} / ${secAge}）`
    }

    const isTrialOrScheduled = Boolean(
        effectiveLeadId || params.scheduleId || params.confirmedDatetime || timeWindow
    )
    const notificationType: CoachNotificationType = effectiveLeadId
        ? 'assignment_confirmed'
        : isTrialOrScheduled
          ? 'assignment_confirmed'
          : 'student_coach_assigned'

    const datetimeLabel = safeText(
        params.confirmedDatetime ||
            leadRecord?.confirmed_datetime ||
            formatJstRangeLabel(timeWindow?.startIso, timeWindow?.endIso),
        isTrialOrScheduled ? '日程確定' : '担当生徒アサイン（日程は個別調整）'
    )
    const locationBase = safeText(
        params.confirmedLocation ||
            leadRecord?.confirmed_location ||
            timeWindow?.scheduleLocation ||
            leadRecord?.lesson_location,
        isTrialOrScheduled ? '指定プール' : '生徒様と相談の上決定'
    )
    const locationLabel = params.isCoachLocationProposal
        ? `${locationBase}（コーチ提案会場${params.locationProposalNote ? `：${params.locationProposalNote}` : ''}）`
        : locationBase

    const normalizedPrice = params.priceInfo
        ? params.priceInfo.includes('円') || params.priceInfo.includes('¥')
            ? params.priceInfo
            : `${params.priceInfo}円`
        : null

    const skillLevel = (leadRecord?.skill_level || '').trim() || null
    const concern = (leadRecord?.concern || '').trim() || null
    const requestedArea = (leadRecord?.area || '').trim() || null
    const frequency = (leadRecord?.frequency || '').trim() || null
    const availableTimes = (leadRecord?.available_times || '').trim() || null
    const cleanNotes = sanitizeCoachVisibleNotes(leadRecord?.notes || studentRecord?.notes)

    // ログイン不要URL群の組み立て
    const boardUrl = buildCoachBoardUrl({
        coachId: params.coachId,
        tab: 'assigned',
        baseUrl,
    })
    const caseQuickUrl = effectiveLeadId
        ? buildCoachCaseQuickUrl({
              leadId: effectiveLeadId,
              coachId: params.coachId,
              mode: 'view',
              nid: notificationId,
              baseUrl,
          })
        : null
    const primaryActionUrl = caseQuickUrl || boardUrl

    const studentQuickUrl =
        params.scheduleId && params.studentId
            ? ensureLoginFreeCoachUrl(
                  buildCoachStudentUrl(
                      params.scheduleId,
                      params.coachId,
                      params.studentId,
                      'chart',
                      timeWindow?.startIso || params.startTimeIso || null
                  ),
                  primaryActionUrl
              )
            : null

    const reportQuickUrl = params.scheduleId
        ? ensureLoginFreeCoachUrl(
              buildCoachReportUrl(params.scheduleId, params.coachId),
              primaryActionUrl
          )
        : null

    const icsDownloadUrl = params.scheduleId
        ? buildCalendarEventIcsUrl({
              scheduleId: params.scheduleId,
              coachId: params.coachId,
              method: 'PUBLISH',
              baseUrl,
          })
        : null

    const gcalTemplateUrl = timeWindow
        ? buildGoogleCalendarTemplateUrl({
              title: `[Swim Partners] ${studentName}様${secondName ? ` & ${secondName}様` : ''} レッスン`,
              startIso: timeWindow.startIso,
              endIso: timeWindow.endIso,
              location: locationBase,
              details: [
                  `生徒: ${studentNameDisplay}`,
                  secondStudentSummary ? `2人目: ${secondStudentSummary}` : null,
                  skillLevel ? `泳力・目標: ${skillLevel}` : null,
                  cleanNotes ? `備考: ${cleanNotes}` : null,
                  `詳細(ログイン不要): ${primaryActionUrl}`,
              ]
                  .filter(Boolean)
                  .join('\n'),
          })
        : null

    // .ics カレンダー添付の生成（日時が解決できた場合のみ）
    const icsContent = timeWindow
        ? buildSingleEventIcs(
              {
                  id: params.scheduleId || effectiveLeadId || notificationId,
                  summary: `[Swim Partners] ${studentName}様${secondName ? ` & ${secondName}様` : ''}（${locationBase}）`,
                  location: locationBase,
                  description: [
                      `生徒: ${studentNameDisplay}`,
                      `属性: ${genderLabel} / ${ageGradeLabel}`,
                      secondStudentSummary ? `2人目: ${secondStudentSummary}` : null,
                      skillLevel ? `泳力・目標: ${skillLevel}` : null,
                      concern ? `お悩み・課題: ${concern}` : null,
                      cleanNotes ? `備考: ${cleanNotes}` : null,
                      '',
                      `▼ 案件詳細・確認（ログイン不要）: ${primaryActionUrl}`,
                      reportQuickUrl ? `▼ レッスン報告（ログイン不要）: ${reportQuickUrl}` : null,
                  ]
                      .filter(Boolean)
                      .join('\n'),
                  startTime: timeWindow.startIso,
                  endTime: timeWindow.endIso,
                  url: primaryActionUrl,
              },
              { method: 'PUBLISH', status: 'CONFIRMED' }
          )
        : null

    const titleText =
        notificationType === 'student_coach_assigned'
            ? `担当コーチアサイン確定（${studentName}様）`
            : `体験レッスン アサイン確定（${studentName}様 / ${datetimeLabel}）`

    const summaryText =
        notificationType === 'student_coach_assigned'
            ? `${studentName} 様のメイン担当コーチにアサインされました。`
            : `${studentName} 様｜${datetimeLabel}＠${locationBase}`

    const channels: CoachNotificationChannels = {
        gchat: 'skipped',
        email: 'skipped',
        line: 'skipped',
    }

    const [gchatDest, personalLine] = await Promise.all([
        resolveCoachGoogleChatDestination(params.coachId, coachName),
        getCoachPersonalLineLink(params.coachId),
    ])

    const tasks: Promise<void>[] = []

    // --- Channel 1: Google Chat (Push Summary Text + Card v2) ---
    if (gchatDest) {
        tasks.push(
            (async () => {
                try {
                    const pushTextLines = [
                        `✅ *【アサイン確定】${studentName} 様*`,
                        isTrialOrScheduled
                            ? `・日時：${datetimeLabel}\n・会場：${locationLabel}`
                            : `・区分：担当生徒アサイン${params.sourceLabel ? `（${params.sourceLabel}）` : ''}`,
                        `・属性：${genderLabel} / ${ageGradeLabel}${secondStudentSummary ? `（2人目：${secondStudentSummary}）` : ''}`,
                        skillLevel ? `・泳力/目標：${skillLevel}` : null,
                        `▼ 詳細確認・既読（ログイン不要）\n${primaryActionUrl}`,
                    ].filter(Boolean)

                    const scheduleWidgets: Record<string, any>[] = [
                        {
                            decoratedText: {
                                topLabel: isTrialOrScheduled ? '確定日時' : 'アサイン種別',
                                text: datetimeLabel,
                                wrapText: true,
                            },
                        },
                        {
                            decoratedText: {
                                topLabel: '確定プール・会場',
                                text: locationLabel,
                                wrapText: true,
                            },
                        },
                    ]
                    if (normalizedPrice) {
                        scheduleWidgets.push({
                            decoratedText: {
                                topLabel: '体験料金',
                                text: normalizedPrice,
                            },
                        })
                    }
                    if (params.sourceLabel) {
                        scheduleWidgets.push({
                            decoratedText: {
                                topLabel: '確定経路',
                                text: params.sourceLabel,
                                wrapText: true,
                            },
                        })
                    }

                    const studentWidgets: Record<string, any>[] = [
                        {
                            decoratedText: {
                                topLabel: 'お客様名 / 属性',
                                text: `${studentNameDisplay}\n${genderLabel} / ${ageGradeLabel}${secondStudentSummary ? `\n2人目: ${secondStudentSummary}` : ''}`,
                                wrapText: true,
                            },
                        },
                    ]
                    if (requestedArea) {
                        studentWidgets.push({
                            decoratedText: {
                                topLabel: '希望エリア・最寄駅',
                                text: requestedArea,
                                wrapText: true,
                            },
                        })
                    }
                    if (skillLevel) {
                        studentWidgets.push({
                            decoratedText: {
                                topLabel: '現在の泳力・目標',
                                text: skillLevel,
                                wrapText: true,
                            },
                        })
                    }
                    if (concern) {
                        studentWidgets.push({
                            decoratedText: {
                                topLabel: 'お悩み・課題',
                                text: concern,
                                wrapText: true,
                            },
                        })
                    }
                    if (frequency || availableTimes) {
                        studentWidgets.push({
                            decoratedText: {
                                topLabel: '希望頻度 / 可能曜日・時間帯',
                                text: [
                                    frequency ? `頻度: ${frequency}` : null,
                                    availableTimes ? `時間帯: ${availableTimes}` : null,
                                ]
                                    .filter(Boolean)
                                    .join(' / '),
                                wrapText: true,
                            },
                        })
                    }
                    if (cleanNotes) {
                        studentWidgets.push({
                            decoratedText: {
                                topLabel: 'ご要望・備考メモ',
                                text: cleanNotes,
                                wrapText: true,
                            },
                        })
                    }

                    const gchatButtons: Record<string, any>[] = [
                        {
                            text: '✅ 詳細確認・確認済にする（ログイン不要）',
                            onClick: { openLink: { url: primaryActionUrl } },
                        },
                    ]
                    if (studentQuickUrl && studentQuickUrl !== primaryActionUrl) {
                        gchatButtons.push({
                            text: '👤 生徒カルテを開く',
                            onClick: { openLink: { url: studentQuickUrl } },
                        })
                    }
                    if (icsDownloadUrl) {
                        gchatButtons.push({
                            text: '📅 カレンダー追加(.ics)',
                            onClick: { openLink: { url: icsDownloadUrl } },
                        })
                    } else if (gcalTemplateUrl) {
                        gchatButtons.push({
                            text: '📅 Googleカレンダー追加',
                            onClick: { openLink: { url: gcalTemplateUrl } },
                        })
                    }
                    if (reportQuickUrl && reportQuickUrl !== primaryActionUrl) {
                        gchatButtons.push({
                            text: '📝 レッスン報告フォーム',
                            onClick: { openLink: { url: reportQuickUrl } },
                        })
                    }
                    gchatButtons.push({
                        text: '🗂 マイ通知・担当ボード',
                        onClick: { openLink: { url: boardUrl } },
                    })

                    const cardsV2 = [
                        {
                            cardId: `coach_assign_confirmed_${notificationId}`,
                            card: {
                                header: {
                                    title:
                                        notificationType === 'student_coach_assigned'
                                            ? '🏊‍♂️ 担当コーチ アサイン確定'
                                            : '🏊‍♂️ 体験レッスン アサイン確定',
                                    subtitle: `${studentName} 様 ｜ ${datetimeLabel}`,
                                },
                                sections: [
                                    {
                                        header: '確定レッスン情報',
                                        widgets: scheduleWidgets,
                                    },
                                    {
                                        header: 'お客様・指導カルテ情報',
                                        widgets: studentWidgets,
                                    },
                                    {
                                        widgets: [
                                            {
                                                buttonList: {
                                                    buttons: gchatButtons,
                                                },
                                            },
                                        ],
                                    },
                                ],
                            },
                        },
                    ]

                    const ok = await sendGoogleChatMessage(
                        gchatDest,
                        pushTextLines.join('\n'),
                        undefined,
                        cardsV2
                    )
                    channels.gchat = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] GChat confirmed error:', err)
                    channels.gchat = 'failed'
                }
            })()
        )
    }

    // --- Channel 2: Rich HTML + Plain-Text Email (+ .ics Calendar Invite) ---
    if (coachEmail) {
        tasks.push(
            (async () => {
                try {
                    const subject =
                        notificationType === 'student_coach_assigned'
                            ? `【Swim Partners】担当コーチアサイン確定（${studentName}様）`
                            : `【Swim Partners】アサイン確定・案件詳細（${studentName}様 / ${datetimeLabel}）`

                    const plainLines = [
                        `${coachName} コーチ`,
                        '',
                        notificationType === 'student_coach_assigned'
                            ? `${studentName} 様の担当コーチとしてアサインが確定いたしました。`
                            : '担当コーチとして体験レッスンのアサインが確定いたしました。',
                        '（ポータルへログインせず、このメールおよび下記ボタンのみで全詳細をご確認いただけます）',
                        '',
                        '■ 確定レッスン情報',
                        `・担当コーチ： ${coachName} コーチ`,
                        `・確定日時： ${datetimeLabel}`,
                        `・確定会場： ${locationLabel}`,
                        normalizedPrice ? `・体験料金： ${normalizedPrice}` : null,
                        params.sourceLabel ? `・確定経路： ${params.sourceLabel}` : null,
                        '',
                        '■ お客様（生徒）情報',
                        `・お名前： ${studentNameDisplay}`,
                        `・性別 / 年齢： ${genderLabel} / ${ageGradeLabel}`,
                        secondStudentSummary ? `・2人目： ${secondStudentSummary}` : null,
                        requestedArea ? `・希望エリア： ${requestedArea}` : null,
                        skillLevel ? `・現在の泳力・目標： ${skillLevel}` : null,
                        concern ? `・お悩み・課題： ${concern}` : null,
                        frequency ? `・希望頻度： ${frequency}` : null,
                        availableTimes ? `・可能な曜日・時間帯： ${availableTimes}` : null,
                        cleanNotes ? `・ご要望・備考： ${cleanNotes}` : null,
                        '',
                        '※お客様へは公式LINEより担当コーチのLINE追加案内を自動送信しております。集合場所等の事前確認をお願いいたします。',
                        icsContent
                            ? '※このメールにカレンダー登録ファイル（.ics）を添付しております。'
                            : null,
                        '',
                        `▼ 案件詳細・確認済にする（ログイン不要）\n${primaryActionUrl}`,
                        studentQuickUrl && studentQuickUrl !== primaryActionUrl
                            ? `\n▼ 生徒カルテを開く（ログイン不要）\n${studentQuickUrl}`
                            : null,
                        icsDownloadUrl
                            ? `\n▼ カレンダーに追加 (.ics)\n${icsDownloadUrl}`
                            : null,
                        reportQuickUrl && reportQuickUrl !== primaryActionUrl
                            ? `\n▼ レッスン報告フォーム（終了後・ログイン不要）\n${reportQuickUrl}`
                            : null,
                        `\n▼ マイ通知・担当ボード（ブックマーク推奨・ログイン不要）\n${boardUrl}`,
                    ].filter(Boolean)

                    const emailButtons: Array<{
                        label: string
                        url: string
                        primary?: boolean
                        color?: string
                    }> = [
                        {
                            label: '✅ 案件詳細を確認・既読にする（ログイン不要）',
                            url: primaryActionUrl,
                            primary: true,
                            color: '#059669',
                        },
                    ]
                    if (icsDownloadUrl) {
                        emailButtons.push({
                            label: '📅 カレンダーに追加する (.ics)',
                            url: icsDownloadUrl,
                        })
                    } else if (gcalTemplateUrl) {
                        emailButtons.push({
                            label: '📅 Googleカレンダーに追加する',
                            url: gcalTemplateUrl,
                        })
                    }
                    if (studentQuickUrl && studentQuickUrl !== primaryActionUrl) {
                        emailButtons.push({
                            label: '👤 生徒カルテを開く（ログイン不要）',
                            url: studentQuickUrl,
                        })
                    }
                    if (reportQuickUrl && reportQuickUrl !== primaryActionUrl) {
                        emailButtons.push({
                            label: '📝 レッスン報告フォーム（終了後・ログイン不要）',
                            url: reportQuickUrl,
                        })
                    }
                    emailButtons.push({
                        label: '🗂 マイ通知・担当ボードを開く（ログイン不要）',
                        url: boardUrl,
                    })

                    const html = buildHtmlEmailShell({
                        accentColor: '#059669',
                        badgeText: 'ASSIGNMENT CONFIRMED ｜ アサイン確定',
                        heading:
                            notificationType === 'student_coach_assigned'
                                ? `${studentName} 様の担当アサインが確定しました`
                                : `${studentName} 様の体験レッスン担当が確定しました`,
                        subheading: `${datetimeLabel} ｜ ${locationBase}`,
                        coachName,
                        introHtml:
                            '<p style="margin:0;">担当アサインが確定いたしました。ポータルにログインせず、このメールおよび下のワンタップボタンからすべての情報をご確認いただけます。</p>',
                        sections: [
                            {
                                title: '確定レッスン情報',
                                rows: [
                                    { label: '確定日時', value: datetimeLabel, highlight: true },
                                    { label: '確定プール・会場', value: locationLabel, highlight: true },
                                    ...(normalizedPrice
                                        ? [{ label: '体験料金', value: normalizedPrice }]
                                        : []),
                                    ...(params.sourceLabel
                                        ? [{ label: '確定経路', value: params.sourceLabel }]
                                        : []),
                                ],
                            },
                            {
                                title: 'お客様・カルテ情報',
                                rows: [
                                    { label: 'お名前', value: studentNameDisplay },
                                    { label: '性別 / 年齢', value: `${genderLabel} / ${ageGradeLabel}` },
                                    ...(secondStudentSummary
                                        ? [{ label: '2人目生徒', value: secondStudentSummary }]
                                        : []),
                                    ...(requestedArea
                                        ? [{ label: '希望エリア', value: requestedArea }]
                                        : []),
                                    ...(skillLevel
                                        ? [{ label: '現在の泳力・目標', value: skillLevel }]
                                        : []),
                                    ...(concern ? [{ label: 'お悩み・課題', value: concern }] : []),
                                    ...(frequency ? [{ label: '希望頻度', value: frequency }] : []),
                                    ...(availableTimes
                                        ? [{ label: '可能な曜日・時間帯', value: availableTimes }]
                                        : []),
                                    ...(cleanNotes
                                        ? [{ label: 'ご要望・備考', value: cleanNotes }]
                                        : []),
                                ],
                            },
                        ],
                        noticeHtml:
                            'お客様へは公式LINEより担当コーチのLINE追加案内を自動送信しております。集合場所等の事前連絡をお願いいたします。' +
                            (icsContent
                                ? '<br>📅 このメールにカレンダー予定ファイル（.ics）を添付しております（Googleカレンダー連携済みの場合は自動登録済みです）。'
                                : ''),
                        buttons: emailButtons,
                    })

                    const ok = await emailService.sendEmail({
                        to: coachEmail,
                        subject,
                        text: plainLines.join('\n'),
                        html,
                        ...(icsContent
                            ? {
                                  icalEvent: {
                                      filename: `swim-partners-lesson-${params.scheduleId || effectiveLeadId || 'confirmed'}.ics`,
                                      method: 'PUBLISH',
                                      content: icsContent,
                                  },
                              }
                            : {}),
                    })
                    channels.email = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] Email confirmed error:', err)
                    channels.email = 'failed'
                }
            })()
        )
    }

    // --- Channel 3: Coach Personal LINE Flex Message (when linked) ---
    if (personalLine?.lineUserId) {
        tasks.push(
            (async () => {
                try {
                    const token = getOfficialLineAccessTokenSync()
                    if (!token) {
                        channels.line = 'failed'
                        return
                    }
                    const rows: Array<{ label: string; value: string; highlightColor?: string }> = [
                        { label: '確定日時', value: datetimeLabel, highlightColor: '#059669' },
                        { label: '確定会場', value: locationLabel, highlightColor: '#059669' },
                        {
                            label: 'お客様',
                            value: `${studentNameDisplay}（${genderLabel} / ${ageGradeLabel}）`,
                        },
                    ]
                    if (secondStudentSummary) {
                        rows.push({ label: '2人目', value: secondStudentSummary })
                    }
                    if (skillLevel) {
                        rows.push({ label: '泳力・目標', value: skillLevel })
                    }
                    if (cleanNotes) {
                        rows.push({ label: 'ご要望・備考', value: cleanNotes.slice(0, 180) })
                    }

                    const flexButtons: Parameters<typeof buildCoachLineFlexCard>[0]['buttons'] = [
                        {
                            kind: 'uri',
                            label: '詳細・カルテを見る（ログイン不要）',
                            uri: primaryActionUrl,
                            primary: true,
                        },
                    ]
                    if (icsDownloadUrl) {
                        flexButtons.push({
                            kind: 'uri',
                            label: 'カレンダーに追加 (.ics)',
                            uri: icsDownloadUrl,
                        })
                    }
                    flexButtons.push({
                        kind: 'postback',
                        label: '✅ 通知を確認済みにする',
                        data: `action=coach_notif_ack&nid=${encodeURIComponent(notificationId)}&cid=${encodeURIComponent(params.coachId)}`,
                        displayText: 'アサイン確定通知を確認しました',
                    })

                    const flexMsg = buildCoachLineFlexCard({
                        altText: `【アサイン確定】${studentName}様｜${datetimeLabel}＠${locationBase}`,
                        accentColor: '#059669',
                        badgeLabel: 'ASSIGNMENT CONFIRMED',
                        title: 'アサイン確定のお知らせ',
                        subtitle: `${studentName} 様の担当が確定しました`,
                        rows,
                        noteText:
                            'ログイン不要で全詳細・カルテ・レッスン報告をご利用いただけます。',
                        buttons: flexButtons,
                    })

                    const ok = await lineService.pushMessages(
                        personalLine.lineUserId,
                        [flexMsg],
                        token
                    )
                    channels.line = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] LINE confirmed error:', err)
                    channels.line = 'failed'
                }
            })()
        )
    }

    await Promise.allSettled(tasks)

    await recordCoachNotification({
        id: notificationId,
        coachId: params.coachId,
        leadId: effectiveLeadId,
        studentId: params.studentId || null,
        scheduleId: params.scheduleId || null,
        type: notificationType,
        title: titleText,
        summary: summaryText,
        details: {
            coachName,
            studentName,
            studentKana,
            gender: genderLabel,
            ageGrade: ageGradeLabel,
            secondStudentSummary,
            confirmedDatetime: datetimeLabel,
            confirmedLocation: locationLabel,
            isCoachLocationProposal: Boolean(params.isCoachLocationProposal),
            locationProposalNote: params.locationProposalNote || null,
            priceInfo: normalizedPrice,
            sourceLabel: params.sourceLabel || null,
            skillLevel,
            concern,
            area: requestedArea,
            frequency,
            availableTimes,
            notes: cleanNotes || null,
            icsDownloadUrl,
            studentQuickUrl,
            reportQuickUrl,
        },
        channels,
        quickUrl: primaryActionUrl,
    })

    return {
        notificationId,
        gchatSent: channels.gchat === 'sent',
        emailSent: channels.email === 'sent',
        lineSent: channels.line === 'sent',
    }
}

/**
 * 2. アサイン解除（キャンセル・他コーチへの再アサイン解除・担当生徒解除）をコーチへマルチチャネル配信＆記録する
 */
export async function notifyCoachAssignmentCancelled(
    params: NotifyCoachAssignmentCancelledParams
): Promise<CoachNotificationDispatchResult> {
    const supabaseAdmin = createAdminClient()
    const notificationId = crypto.randomUUID()
    const baseUrl = resolveProposalAppUrl()

    const { coachName, coachEmail } = await resolveCoachProfileInfo(
        supabaseAdmin,
        params.coachId,
        params.coachName,
        params.coachEmail
    )

    const effectiveLeadId = (params.leadId || '').trim() || null
    const isPureStudentUnassign = Boolean(
        !effectiveLeadId && !params.previousDatetime && !params.scheduleId && params.studentId
    )
    const notificationType: CoachNotificationType = isPureStudentUnassign
        ? 'student_coach_unassigned'
        : params.isReassigned
          ? 'assignment_reassigned_away'
          : 'assignment_cancelled'

    const timeWindow = await resolveEventTimeWindow({
        supabaseAdmin,
        scheduleId: params.scheduleId,
        startTimeIso: params.previousStartTimeIso,
        endTimeIso: params.previousEndTimeIso,
        datetimeText: params.previousDatetime,
    })

    const studentName = safeText(params.studentName, 'お客様')
    const previousDatetimeLabel = safeText(
        params.previousDatetime ||
            formatJstRangeLabel(timeWindow?.startIso, timeWindow?.endIso),
        isPureStudentUnassign ? '担当解除' : '日程未設定'
    )
    const previousLocationLabel = safeText(
        params.previousLocation || timeWindow?.scheduleLocation,
        '未設定'
    )
    const reasonLabel = safeText(
        params.reason,
        params.isReassigned
            ? '本部による担当コーチ変更のため'
            : '日程変更またはキャンセルのため'
    )
    const cancelledByText = (params.cancelledByLabel || '').trim() || null
    const calendarStatusText = params.calendarRemoved
        ? 'Googleカレンダーの予定およびスケジュールは自動で削除済みです。'
        : '担当スケジュールから解除されました（念のためカレンダーのご確認をお願いいたします）。'

    const boardUrl = buildCoachBoardUrl({
        coachId: params.coachId,
        tab: 'notifications',
        baseUrl,
    })
    const caseQuickUrl = effectiveLeadId
        ? buildCoachCaseQuickUrl({
              leadId: effectiveLeadId,
              coachId: params.coachId,
              mode: 'view',
              nid: notificationId,
              baseUrl,
          })
        : null
    const primaryActionUrl = caseQuickUrl || boardUrl

    // キャンセル用 .ics (METHOD:CANCEL, STATUS:CANCELLED) の生成
    const cancelIcsContent = timeWindow
        ? buildSingleEventIcs(
              {
                  id: params.scheduleId || effectiveLeadId || notificationId,
                  summary: `[キャンセル] ${studentName}様 レッスン`,
                  location: previousLocationLabel,
                  description: [
                      `${studentName} 様のレッスンアサインが解除（キャンセル）されました。`,
                      `理由: ${reasonLabel}`,
                      calendarStatusText,
                  ].join('\n'),
                  startTime: timeWindow.startIso,
                  endTime: timeWindow.endIso,
                  url: primaryActionUrl,
                  status: 'CANCELLED',
                  sequence: 2,
              },
              { method: 'CANCEL', status: 'CANCELLED', sequence: 2 }
          )
        : null

    const headingPrefix = params.isReassigned ? '担当変更（アサイン解除）' : 'アサイン解除（キャンセル）'
    const titleText = `${headingPrefix}のお知らせ（${studentName}様${!isPureStudentUnassign ? ` / ${previousDatetimeLabel}` : ''}）`
    const summaryText = `${studentName} 様｜${!isPureStudentUnassign ? `${previousDatetimeLabel}＠${previousLocationLabel}｜` : ''}理由：${reasonLabel}`

    const channels: CoachNotificationChannels = {
        gchat: 'skipped',
        email: 'skipped',
        line: 'skipped',
    }

    const [gchatDest, personalLine] = await Promise.all([
        resolveCoachGoogleChatDestination(params.coachId, coachName),
        getCoachPersonalLineLink(params.coachId),
    ])

    const tasks: Promise<void>[] = []

    // --- Channel 1: Google Chat ---
    if (gchatDest) {
        tasks.push(
            (async () => {
                try {
                    const pushText = [
                        `🚫 *【${headingPrefix}のお知らせ】${studentName} 様*`,
                        !isPureStudentUnassign
                            ? `・対象日時：${previousDatetimeLabel}\n・対象会場：${previousLocationLabel}`
                            : null,
                        `・解除理由：${reasonLabel}`,
                        `・${calendarStatusText}`,
                        `▼ 確認済にする・通知ボード（ログイン不要）\n${primaryActionUrl}`,
                    ]
                        .filter(Boolean)
                        .join('\n')

                    const widgets: Record<string, any>[] = [
                        {
                            decoratedText: {
                                topLabel: '対象のお客様',
                                text: `${studentName} 様`,
                                wrapText: true,
                            },
                        },
                    ]
                    if (!isPureStudentUnassign) {
                        widgets.push(
                            {
                                decoratedText: {
                                    topLabel: '解除された日時',
                                    text: previousDatetimeLabel,
                                    wrapText: true,
                                },
                            },
                            {
                                decoratedText: {
                                    topLabel: '解除された会場',
                                    text: previousLocationLabel,
                                    wrapText: true,
                                },
                            }
                        )
                    }
                    widgets.push({
                        decoratedText: {
                            topLabel: '解除・キャンセル理由',
                            text: reasonLabel,
                            wrapText: true,
                        },
                    })
                    if (cancelledByText) {
                        widgets.push({
                            decoratedText: {
                                topLabel: '手続き区分',
                                text: cancelledByText,
                                wrapText: true,
                            },
                        })
                    }
                    widgets.push({
                        decoratedText: {
                            topLabel: 'カレンダー・スケジュール状態',
                            text: calendarStatusText,
                            wrapText: true,
                        },
                    })

                    const cardsV2 = [
                        {
                            cardId: `coach_assign_cancelled_${notificationId}`,
                            card: {
                                header: {
                                    title: `🚫 ${headingPrefix}のお知らせ`,
                                    subtitle: `${studentName} 様${!isPureStudentUnassign ? ` ｜ ${previousDatetimeLabel}` : ''}`,
                                },
                                sections: [
                                    {
                                        header: '解除されたアサイン内容',
                                        widgets,
                                    },
                                    {
                                        widgets: [
                                            {
                                                buttonList: {
                                                    buttons: [
                                                        {
                                                            text: '✅ 内容を確認済みにする（ログイン不要）',
                                                            onClick: {
                                                                openLink: { url: primaryActionUrl },
                                                            },
                                                        },
                                                        {
                                                            text: '🗂 マイ通知・案件ボード',
                                                            onClick: { openLink: { url: boardUrl } },
                                                        },
                                                    ],
                                                },
                                            },
                                        ],
                                    },
                                ],
                            },
                        },
                    ]

                    const ok = await sendGoogleChatMessage(gchatDest, pushText, undefined, cardsV2)
                    channels.gchat = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] GChat cancelled error:', err)
                    channels.gchat = 'failed'
                }
            })()
        )
    }

    // --- Channel 2: Email (+ METHOD:CANCEL .ics) ---
    if (coachEmail) {
        tasks.push(
            (async () => {
                try {
                    const subject = `【Swim Partners】${headingPrefix}のお知らせ（${studentName}様${!isPureStudentUnassign ? ` / ${previousDatetimeLabel}` : ''}）`
                    const plainLines = [
                        `${coachName} コーチ`,
                        '',
                        `担当予定となっておりました ${studentName} 様のアサインが解除（キャンセル）となりましたのでお知らせいたします。`,
                        '',
                        '■ 解除されたアサイン内容',
                        `・お客様： ${studentName} 様`,
                        !isPureStudentUnassign ? `・対象日時： ${previousDatetimeLabel}` : null,
                        !isPureStudentUnassign ? `・対象会場： ${previousLocationLabel}` : null,
                        `・理由： ${reasonLabel}`,
                        cancelledByText ? `・手続き区分： ${cancelledByText}` : null,
                        '',
                        `※${calendarStatusText}`,
                        '',
                        `▼ 通知を確認済みにする（ログイン不要）\n${primaryActionUrl}`,
                        `\n▼ マイ通知・案件ボード（ログイン不要）\n${boardUrl}`,
                    ].filter(Boolean)

                    const rows: Array<{ label: string; value: string; highlight?: boolean }> = [
                        { label: '対象のお客様', value: `${studentName} 様` },
                    ]
                    if (!isPureStudentUnassign) {
                        rows.push(
                            { label: '解除された日時', value: previousDatetimeLabel, highlight: true },
                            { label: '解除された会場', value: previousLocationLabel }
                        )
                    }
                    rows.push({ label: '解除・キャンセル理由', value: reasonLabel, highlight: true })
                    if (cancelledByText) {
                        rows.push({ label: '手続き区分', value: cancelledByText })
                    }
                    rows.push({ label: 'カレンダー同期', value: calendarStatusText })

                    const html = buildHtmlEmailShell({
                        accentColor: '#E11D48',
                        badgeText: 'ASSIGNMENT CANCELLED ｜ アサイン解除',
                        heading: `${studentName} 様のアサインが解除されました`,
                        subheading: !isPureStudentUnassign
                            ? `${previousDatetimeLabel} ｜ ${previousLocationLabel}`
                            : '担当コーチ解除のお知らせ',
                        coachName,
                        introHtml:
                            '<p style="margin:0;">予定されていたアサインが解除（キャンセル）となりました。当日のご対応は不要です。</p>',
                        sections: [
                            {
                                title: '解除されたアサイン内容',
                                rows,
                            },
                        ],
                        noticeHtml: escapeHtml(calendarStatusText),
                        buttons: [
                            {
                                label: '✅ 通知を確認済みにする（ログイン不要）',
                                url: primaryActionUrl,
                                primary: true,
                                color: '#E11D48',
                            },
                            {
                                label: '🗂 マイ通知・案件ボードを開く（ログイン不要）',
                                url: boardUrl,
                            },
                        ],
                    })

                    const ok = await emailService.sendEmail({
                        to: coachEmail,
                        subject,
                        text: plainLines.join('\n'),
                        html,
                        ...(cancelIcsContent
                            ? {
                                  icalEvent: {
                                      filename: `cancel-lesson-${params.scheduleId || effectiveLeadId || 'cancelled'}.ics`,
                                      method: 'CANCEL',
                                      content: cancelIcsContent,
                                  },
                              }
                            : {}),
                    })
                    channels.email = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] Email cancelled error:', err)
                    channels.email = 'failed'
                }
            })()
        )
    }

    // --- Channel 3: Personal LINE Flex Message (when linked) ---
    if (personalLine?.lineUserId) {
        tasks.push(
            (async () => {
                try {
                    const token = getOfficialLineAccessTokenSync()
                    if (!token) {
                        channels.line = 'failed'
                        return
                    }
                    const rows: Array<{ label: string; value: string; highlightColor?: string }> = [
                        { label: '対象のお客様', value: `${studentName} 様` },
                    ]
                    if (!isPureStudentUnassign) {
                        rows.push(
                            {
                                label: '解除された日時',
                                value: previousDatetimeLabel,
                                highlightColor: '#E11D48',
                            },
                            { label: '解除された会場', value: previousLocationLabel }
                        )
                    }
                    rows.push({
                        label: '解除理由',
                        value: reasonLabel,
                        highlightColor: '#E11D48',
                    })

                    const flexMsg = buildCoachLineFlexCard({
                        altText: `【${headingPrefix}】${studentName}様｜理由：${reasonLabel}`,
                        accentColor: '#E11D48',
                        badgeLabel: 'ASSIGNMENT CANCELLED',
                        title: `${headingPrefix}のお知らせ`,
                        subtitle: `${studentName} 様の担当が解除されました`,
                        rows,
                        noteText: calendarStatusText,
                        buttons: [
                            {
                                kind: 'postback',
                                label: '✅ 確認しました（既読にする）',
                                data: `action=coach_notif_ack&nid=${encodeURIComponent(notificationId)}&cid=${encodeURIComponent(params.coachId)}`,
                                displayText: 'アサイン解除通知を確認しました',
                            },
                            {
                                kind: 'uri',
                                label: '詳細・通知ボードを開く（ログイン不要）',
                                uri: primaryActionUrl,
                            },
                        ],
                    })

                    const ok = await lineService.pushMessages(
                        personalLine.lineUserId,
                        [flexMsg],
                        token
                    )
                    channels.line = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] LINE cancelled error:', err)
                    channels.line = 'failed'
                }
            })()
        )
    }

    await Promise.allSettled(tasks)

    await recordCoachNotification({
        id: notificationId,
        coachId: params.coachId,
        leadId: effectiveLeadId,
        studentId: params.studentId || null,
        scheduleId: params.scheduleId || null,
        type: notificationType,
        title: titleText,
        summary: summaryText,
        details: {
            coachName,
            studentName,
            previousDatetime: previousDatetimeLabel,
            previousLocation: previousLocationLabel,
            reason: reasonLabel,
            cancelledByLabel: cancelledByText,
            isReassigned: Boolean(params.isReassigned),
            calendarRemoved: Boolean(params.calendarRemoved),
        },
        channels,
        quickUrl: primaryActionUrl,
    })

    return {
        notificationId,
        gchatSent: channels.gchat === 'sent',
        emailSent: channels.email === 'sent',
        lineSent: channels.line === 'sent',
    }
}

/**
 * 3. 新規募集案件（本部で確認・選定された候補プール付き）を適格コーチへマルチチャネル配信＆記録する
 */
export async function notifyCoachLeadRecruitment(
    params: NotifyCoachLeadRecruitmentParams
): Promise<CoachNotificationDispatchResult> {
    const supabaseAdmin = createAdminClient()
    const notificationId = crypto.randomUUID()
    const baseUrl = resolveProposalAppUrl()

    const { coachName, coachEmail } = await resolveCoachProfileInfo(
        supabaseAdmin,
        params.coachId,
        params.coachName,
        params.coachEmail
    )

    const lead = params.lead || {}
    const leadId = String(lead.id || '').trim()

    const nameMode = await getRecruitmentNameDisplayMode(supabaseAdmin)
    const displayCustomerName = maskRecruitmentCustomerName(lead.name, nameMode)

    const genderLabel = safeText(lead.gender, '未設定')
    const ageGradeLabel = formatAgeAndGradeLabel(lead.birth_date)
    const is90Min = isNinetyMinuteLead(lead.notes)

    let secondStudentSummary: string | null = null
    if (lead.second_student_name) {
        const secNameDisplay = maskRecruitmentCustomerName(lead.second_student_name, nameMode)
        const secGender = safeText(lead.second_student_gender, '未設定')
        const secAge = formatAgeAndGradeLabel(lead.second_student_birth_date)
        secondStudentSummary = `${secNameDisplay}（${secGender} / ${secAge}）`
    }

    const rawCandidates =
        Array.isArray(params.candidateLocations) && params.candidateLocations.length > 0
            ? params.candidateLocations
            : parseCandidateLocations(lead.lesson_location)
    const concreteCandidates = rawCandidates
        .map((c) => (c || '').trim())
        .filter((c) => c.length > 0 && !isPlaceholderLocation(c))

    const candidateListDisplay =
        concreteCandidates.length > 0
            ? concreteCandidates.map((loc, idx) => `①②③④⑤⑥`[idx] ? `${'①②③④⑤⑥'[idx]} ${loc}` : `・${loc}`).join('\n')
            : safeText(lead.lesson_location || lead.area, '近隣公営プール（会場提案・相談可）')

    const candidateInlineLabel =
        concreteCandidates.length > 0
            ? concreteCandidates.join(' / ')
            : safeText(lead.lesson_location || lead.area, '近隣公営プール（相談可）')

    const locationHeaderLabel = params.isAdminCuratedLocation
        ? '📍 本部選定プール（確認済）'
        : '📍 予定プール（候補施設）'

    const areaLabel = safeText(lead.area, 'エリア未指定')
    const dt1 = safeText(lead.datetime1, '未指定（日程相談希望）')
    const dt2 = (lead.datetime2 || '').trim() || null
    const dt3 = (lead.datetime3 || '').trim() || null
    const desiredDatetimesText = [
        `第1希望: ${dt1}`,
        dt2 ? `第2希望: ${dt2}` : null,
        dt3 ? `第3希望: ${dt3}` : null,
        is90Min ? '※90分レッスン希望' : null,
    ]
        .filter(Boolean)
        .join('\n')

    const availableTimes = (lead.available_times || '').trim() || null
    const frequency = (lead.frequency || '').trim() || null
    const skillLevel = safeText(lead.skill_level || lead.concern, '未入力')
    const cleanNotes = sanitizeCoachVisibleNotes(lead.notes)

    const flexDetect = detectFlexibleLocationLead(lead)
    const scarceDetect = detectScarceScheduleLead(lead)
    const isUndecidedLead = isUndecidedScheduleLead(lead)
    const needsConsultationApproval = isUndecidedLead && requiresConsultationAdminApproval(lead)
    const matchReasonsText =
        params.matchReasons && params.matchReasons.length > 0
            ? params.matchReasons.join(' / ')
            : null

    const quickPrimaryMode = isUndecidedLead ? 'consult' : 'assign'
    const quickPrimaryUrl = leadId
        ? buildCoachCaseQuickUrl({
              leadId,
              coachId: params.coachId,
              mode: quickPrimaryMode,
              nid: notificationId,
              baseUrl,
          })
        : buildCoachBoardUrl({ coachId: params.coachId, tab: 'open', baseUrl })

    const quickProposeUrl = leadId
        ? buildCoachCaseQuickUrl({
              leadId,
              coachId: params.coachId,
              mode: 'propose',
              nid: notificationId,
              baseUrl,
          })
        : quickPrimaryUrl

    const primaryCtaLabel = isUndecidedLead
        ? needsConsultationApproval
            ? '🙋 日程相談の担当に立候補する（本部承認制）'
            : '🙋 担当として日程相談を引き受ける（ログイン不要）'
        : '✅ 希望日時・選定プールで即アサイン（ログイン不要）'

    const secondaryCtaLabel = isUndecidedLead
        ? '📅 候補日程を提案（ログイン不要）'
        : '📅 別日程・別プールを提案（ログイン不要）'

    const boardUrl = buildCoachBoardUrl({
        coachId: params.coachId,
        tab: 'open',
        baseUrl,
    })

    const titleText = `新規レッスン案件（${areaLabel} / ${candidateInlineLabel}）`
    const summaryText = `${displayCustomerName}｜エリア：${areaLabel}｜プール：${candidateInlineLabel}｜第1希望：${dt1}`

    const channels: CoachNotificationChannels = {
        gchat: 'skipped',
        email: 'skipped',
        line: 'skipped',
    }

    const [gchatDest, personalLine] = await Promise.all([
        resolveCoachGoogleChatDestination(params.coachId, coachName),
        getCoachPersonalLineLink(params.coachId),
    ])

    const tasks: Promise<void>[] = []

    // --- Channel 1: Google Chat (Push Summary + Rich Card v2) ---
    if (gchatDest) {
        tasks.push(
            (async () => {
                try {
                    const badges: string[] = []
                    if (isUndecidedLead) badges.push('💬日程相談希望')
                    if (params.isAdminCuratedLocation) badges.push('📍本部プール選定済')
                    if (is90Min) badges.push('⏱90分希望')
                    if (flexDetect.badgeLabel) badges.push(`🚗${flexDetect.badgeLabel}`)
                    if (scarceDetect.badgeLabel && !isUndecidedLead) {
                        badges.push(`📅${scarceDetect.badgeLabel}`)
                    }

                    const pushTextLines = [
                        `📢 *【新規レッスン案件】${areaLabel}（${displayCustomerName}）*`,
                        badges.length > 0 ? `[${badges.join(' / ')}]` : null,
                        `・${locationHeaderLabel}：${candidateInlineLabel}`,
                        `・希望日時：${dt1}${dt2 ? ` / ${dt2}` : ''}`,
                        availableTimes ? `・可能な曜日・時間帯：${availableTimes}` : null,
                        `・属性/目標：${genderLabel}・${ageGradeLabel} ｜ ${skillLevel}`,
                        '',
                        `▼ ${primaryCtaLabel}\n${quickPrimaryUrl}`,
                        `▼ ${secondaryCtaLabel}\n${quickProposeUrl}`,
                    ].filter(Boolean)

                    const locationAndDateWidgets: Record<string, any>[] = [
                        {
                            decoratedText: {
                                topLabel: locationHeaderLabel,
                                text: candidateListDisplay,
                                wrapText: true,
                            },
                        },
                        {
                            decoratedText: {
                                topLabel: '希望エリア / 最寄駅',
                                text: areaLabel,
                                wrapText: true,
                            },
                        },
                        {
                            decoratedText: {
                                topLabel: 'お客様の希望日時',
                                text: desiredDatetimesText,
                                wrapText: true,
                            },
                        },
                    ]
                    if (availableTimes || frequency) {
                        locationAndDateWidgets.push({
                            decoratedText: {
                                topLabel: '可能な曜日・時間帯 / 希望頻度',
                                text: [
                                    availableTimes ? `可能枠: ${availableTimes}` : null,
                                    frequency ? `頻度: ${frequency}` : null,
                                ]
                                    .filter(Boolean)
                                    .join('\n'),
                                wrapText: true,
                            },
                        })
                    }
                    if (isUndecidedLead || flexDetect.isFlexible || scarceDetect.isScarce) {
                        const tips: string[] = []
                        if (isUndecidedLead) {
                            tips.push(
                                needsConsultationApproval
                                    ? '💬 日程相談ご希望案件です（ご要望ありのため担当立候補は本部承認後に開始となります）。候補日程のご提案も歓迎です。'
                                    : '💬 日程相談ご希望案件です。ワンタップで担当を引き受けるとお客様へあなたの公式LINEが案内され、直接日程をすり合わせてから本確定できます。'
                            )
                        } else if (scarceDetect.reason) {
                            tips.push(`📅 ${scarceDetect.reason}`)
                        }
                        if (flexDetect.badgeLabel) {
                            tips.push(`🚗 ${flexDetect.badgeLabel}（対応可能な別プールの提案も歓迎）`)
                        }
                        locationAndDateWidgets.push({
                            textParagraph: {
                                text: tips.join('<br>'),
                            },
                        })
                    }

                    const customerWidgets: Record<string, any>[] = [
                        {
                            decoratedText: {
                                topLabel: 'お客様 / 属性',
                                text: `${displayCustomerName}（${genderLabel} / ${ageGradeLabel}）${secondStudentSummary ? `\n2人目: ${secondStudentSummary}` : ''}`,
                                wrapText: true,
                            },
                        },
                        {
                            decoratedText: {
                                topLabel: '泳力レベル・目標',
                                text: skillLevel,
                                wrapText: true,
                            },
                        },
                    ]
                    if (cleanNotes) {
                        customerWidgets.push({
                            decoratedText: {
                                topLabel: 'その他ご要望・備考',
                                text: cleanNotes,
                                wrapText: true,
                            },
                        })
                    }
                    if (matchReasonsText) {
                        customerWidgets.push({
                            decoratedText: {
                                topLabel: 'あなたへのご案内理由',
                                text: matchReasonsText,
                                wrapText: true,
                            },
                        })
                    }

                    const cardsV2 = [
                        {
                            cardId: `coach_lead_recruit_${notificationId}`,
                            card: {
                                header: {
                                    title: isUndecidedLead
                                        ? '📢 新規案件のご案内（日程相談希望）'
                                        : '📢 新規レッスン案件のご案内',
                                    subtitle: `${areaLabel} ｜ ${candidateInlineLabel}`,
                                },
                                sections: [
                                    {
                                        header: '場所・希望スケジュール',
                                        widgets: locationAndDateWidgets,
                                    },
                                    {
                                        header: 'お客様情報・目標',
                                        widgets: customerWidgets,
                                    },
                                    {
                                        widgets: [
                                            {
                                                buttonList: {
                                                    buttons: [
                                                        {
                                                            text: primaryCtaLabel,
                                                            onClick: {
                                                                openLink: { url: quickPrimaryUrl },
                                                            },
                                                        },
                                                        {
                                                            text: secondaryCtaLabel,
                                                            onClick: {
                                                                openLink: { url: quickProposeUrl },
                                                            },
                                                        },
                                                        {
                                                            text: '🗂 マイ通知・案件ボード',
                                                            onClick: { openLink: { url: boardUrl } },
                                                        },
                                                    ],
                                                },
                                            },
                                        ],
                                    },
                                ],
                            },
                        },
                    ]

                    const ok = await sendGoogleChatMessage(
                        gchatDest,
                        pushTextLines.join('\n'),
                        leadId ? `lead_${leadId}` : undefined,
                        cardsV2
                    )
                    channels.gchat = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] GChat recruitment error:', err)
                    channels.gchat = 'failed'
                }
            })()
        )
    }

    // --- Channel 2: Rich HTML + Plain-Text Email ---
    if (coachEmail) {
        tasks.push(
            (async () => {
                try {
                    const subject = isUndecidedLead
                        ? `【Swim Partners】新規案件・日程相談希望（${areaLabel} / ${candidateInlineLabel}）`
                        : `【Swim Partners】新規レッスン案件（${areaLabel} / ${candidateInlineLabel}）`
                    const plainLines = [
                        `${coachName} コーチ`,
                        '',
                        '担当エリア・実績に合致する新規体験レッスン案件が登録されました。',
                        isUndecidedLead
                            ? 'お客様は「日程を相談して決めたい」をご希望です。下記リンク（ログイン不要）から先行して担当を引き受け、お客様とLINE等で日程を相談してから本確定できます。'
                            : 'ポータルにログインせず、下記リンクからそのまま「即アサイン」または「別日程・別プール提案」が可能です。',
                        '',
                        `■ ${locationHeaderLabel}`,
                        candidateListDisplay,
                        `・希望エリア/最寄駅： ${areaLabel}`,
                        '',
                        '■ お客様の希望スケジュール',
                        desiredDatetimesText,
                        availableTimes ? `・可能な曜日・時間帯： ${availableTimes}` : null,
                        frequency ? `・希望頻度： ${frequency}` : null,
                        '',
                        '■ お客様情報・目標',
                        `・お名前： ${displayCustomerName}`,
                        `・性別 / 年齢： ${genderLabel} / ${ageGradeLabel}`,
                        secondStudentSummary ? `・2人目： ${secondStudentSummary}` : null,
                        `・泳力レベル・目標： ${skillLevel}`,
                        cleanNotes ? `・備考・ご要望： ${cleanNotes}` : null,
                        matchReasonsText ? `・適合理由： ${matchReasonsText}` : null,
                        '',
                        `▼ ${primaryCtaLabel}\n${quickPrimaryUrl}`,
                        `\n▼ ${secondaryCtaLabel}\n${quickProposeUrl}`,
                        `\n▼ マイ通知・案件ボード（ログイン不要）\n${boardUrl}`,
                    ].filter(Boolean)

                    const noticeParts: string[] = []
                    if (isUndecidedLead) {
                        noticeParts.push(
                            needsConsultationApproval
                                ? '💬 <b>日程相談ご希望案件（本部承認制）</b>：ご要望（女性コーチ希望・指名等）が含まれるため、立候補後に本部が確認して担当確定いたします。'
                                : '💬 <b>日程相談ご希望案件</b>：担当を引き受けるとお客様へあなたの公式LINEが案内され、直接日程をすり合わせてから体験確定（決済案内送信）へ進められます。'
                        )
                    } else if (scarceDetect.reason) {
                        noticeParts.push(`📅 ${escapeHtml(scarceDetect.reason)}`)
                    }
                    if (flexDetect.badgeLabel) {
                        noticeParts.push(
                            `🚗 <b>${escapeHtml(flexDetect.badgeLabel)}</b>：対応可能な別プールを指定して提案いただくことも可能です。`
                        )
                    }

                    const html = buildHtmlEmailShell({
                        accentColor: '#0284C7',
                        badgeText: isUndecidedLead
                            ? 'NEW CASE ｜ 日程相談希望'
                            : params.isAdminCuratedLocation
                              ? 'NEW CASE ｜ 本部選定プール確認済'
                              : 'NEW CASE ｜ 新規募集案件',
                        heading: `新規レッスン案件（${areaLabel}）`,
                        subheading: `${locationHeaderLabel}：${candidateInlineLabel}`,
                        coachName,
                        introHtml: isUndecidedLead
                            ? '<p style="margin:0;">お客様が日程相談をご希望の新規案件です。ログイン不要で下のボタンから「担当として日程相談を開始」または「候補日程の提案」が行えます。</p>'
                            : '<p style="margin:0;">稼働エリア・実績に合致する新規案件のご案内です。ポータルへのログイン不要で、下のボタンから即アサインまたは別日程提案が行えます。</p>',
                        sections: [
                            {
                                title: '場所・希望スケジュール',
                                rows: [
                                    {
                                        label: locationHeaderLabel,
                                        value: candidateListDisplay,
                                        highlight: true,
                                    },
                                    { label: '希望エリア / 最寄駅', value: areaLabel },
                                    {
                                        label: '希望日時',
                                        value: desiredDatetimesText,
                                        highlight: true,
                                    },
                                    ...(availableTimes
                                        ? [{ label: '可能な曜日・時間帯', value: availableTimes }]
                                        : []),
                                    ...(frequency ? [{ label: '希望頻度', value: frequency }] : []),
                                ],
                            },
                            {
                                title: 'お客様情報・目標',
                                rows: [
                                    { label: 'お客様', value: displayCustomerName },
                                    { label: '性別 / 年齢', value: `${genderLabel} / ${ageGradeLabel}` },
                                    ...(secondStudentSummary
                                        ? [{ label: '2人目生徒', value: secondStudentSummary }]
                                        : []),
                                    { label: '泳力・目標', value: skillLevel },
                                    ...(cleanNotes
                                        ? [{ label: 'ご要望・備考', value: cleanNotes }]
                                        : []),
                                    ...(matchReasonsText
                                        ? [{ label: '適合理由', value: matchReasonsText }]
                                        : []),
                                ],
                            },
                        ],
                        noticeHtml: noticeParts.length > 0 ? noticeParts.join('<br>') : null,
                        buttons: [
                            {
                                label: primaryCtaLabel,
                                url: quickPrimaryUrl,
                                primary: true,
                                color: '#0284C7',
                            },
                            {
                                label: secondaryCtaLabel,
                                url: quickProposeUrl,
                            },
                            {
                                label: '🗂 マイ通知・案件ボードを開く（ログイン不要）',
                                url: boardUrl,
                            },
                        ],
                    })

                    const ok = await emailService.sendEmail({
                        to: coachEmail,
                        subject,
                        text: plainLines.join('\n'),
                        html,
                    })
                    channels.email = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] Email recruitment error:', err)
                    channels.email = 'failed'
                }
            })()
        )
    }

    // --- Channel 3: Personal LINE Flex Message (when linked) ---
    if (personalLine?.lineUserId) {
        tasks.push(
            (async () => {
                try {
                    const token = getOfficialLineAccessTokenSync()
                    if (!token) {
                        channels.line = 'failed'
                        return
                    }

                    const rows: Array<{ label: string; value: string; highlightColor?: string }> = [
                        {
                            label: locationHeaderLabel,
                            value: candidateListDisplay,
                            highlightColor: '#0284C7',
                        },
                        { label: '希望エリア', value: areaLabel },
                        {
                            label: '希望日時',
                            value: desiredDatetimesText,
                            highlightColor: '#0F172A',
                        },
                        {
                            label: 'お客様 / 属性',
                            value: `${displayCustomerName}（${genderLabel} / ${ageGradeLabel}）${secondStudentSummary ? `\n2人目: ${secondStudentSummary}` : ''}`,
                        },
                        { label: '泳力・目標', value: skillLevel },
                    ]
                    if (availableTimes) {
                        rows.push({ label: '可能な曜日・時間帯', value: availableTimes })
                    }
                    if (cleanNotes) {
                        rows.push({ label: '備考', value: cleanNotes.slice(0, 160) })
                    }

                    const flexMsg = buildCoachLineFlexCard({
                        altText: `【新規案件】${areaLabel}｜${candidateInlineLabel}｜第1希望:${dt1}`,
                        accentColor: '#0284C7',
                        badgeLabel: isUndecidedLead
                            ? 'NEW CASE ｜ 日程相談希望'
                            : params.isAdminCuratedLocation
                              ? 'NEW CASE ｜ 本部選定プール確認済'
                              : 'NEW CASE ｜ 新規募集案件',
                        title: `新規案件（${areaLabel}）`,
                        subtitle: `${displayCustomerName} ｜ ${genderLabel}・${ageGradeLabel}`,
                        rows,
                        noteText: isUndecidedLead
                            ? 'ログイン不要で「担当として日程相談を開始」または「候補日程の提案」が行えます。'
                            : 'ログイン不要でそのまま即アサイン確定または別日程提案が行えます。',
                        buttons: [
                            {
                                kind: 'uri',
                                label: isUndecidedLead
                                    ? needsConsultationApproval
                                        ? '🙋 日程相談の担当に立候補'
                                        : '🙋 担当として日程相談を開始'
                                    : '✅ 希望日時・プールで即アサイン',
                                uri: quickPrimaryUrl,
                                primary: true,
                            },
                            {
                                kind: 'uri',
                                label: isUndecidedLead
                                    ? '📅 候補日程を提案する'
                                    : '📅 別日程・別プールを提案する',
                                uri: quickProposeUrl,
                            },
                            {
                                kind: 'uri',
                                label: '🗂 マイ通知・案件ボード',
                                uri: boardUrl,
                            },
                        ],
                    })

                    const ok = await lineService.pushMessages(
                        personalLine.lineUserId,
                        [flexMsg],
                        token
                    )
                    channels.line = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] LINE recruitment error:', err)
                    channels.line = 'failed'
                }
            })()
        )
    }

    await Promise.allSettled(tasks)

    await recordCoachNotification({
        id: notificationId,
        coachId: params.coachId,
        leadId: leadId || null,
        type: 'lead_recruiting',
        title: titleText,
        summary: summaryText,
        details: {
            coachName,
            customerName: displayCustomerName,
            area: areaLabel,
            candidateLocations: concreteCandidates.length > 0 ? concreteCandidates : rawCandidates,
            candidateInlineLabel,
            isAdminCuratedLocation: Boolean(params.isAdminCuratedLocation),
            isUndecidedLead,
            needsConsultationApproval,
            datetime1: dt1,
            datetime2: dt2,
            datetime3: dt3,
            availableTimes,
            frequency,
            gender: genderLabel,
            ageGrade: ageGradeLabel,
            secondStudentSummary,
            skillLevel,
            notes: cleanNotes || null,
            matchReasons: params.matchReasons || [],
            quickAssignUrl: quickPrimaryUrl,
            quickProposeUrl,
        },
        channels,
        quickUrl: quickPrimaryUrl,
    })

    return {
        notificationId,
        gchatSent: channels.gchat === 'sent',
        emailSent: channels.email === 'sent',
        lineSent: channels.line === 'sent',
    }
}

// ============================================================================
// Wave 3: 先行コーチ担当（status = '日程相談中'）＆ 双方向日程相談ディスパッチャ
// ============================================================================

/**
 * 4. コーチ向け：先行担当決定（status = '日程相談中'）の確定・顧客カルテ詳細＆本確定導線通知
 */
export async function notifyCoachConsultationAssigned(params: {
    coachId: string
    coachName?: string | null
    coachEmail?: string | null
    lead: Record<string, any>
    studentId?: string | null
    assignedByLabel?: string | null
}): Promise<CoachNotificationDispatchResult> {
    const supabaseAdmin = createAdminClient()
    const notificationId = crypto.randomUUID()
    const baseUrl = resolveProposalAppUrl()

    const { coachName, coachEmail } = await resolveCoachProfileInfo(
        supabaseAdmin,
        params.coachId,
        params.coachName,
        params.coachEmail
    )

    const lead = params.lead || {}
    const leadId = String(lead.id || '').trim()
    const studentName = safeText(lead.name, 'お客様')
    const studentKana = (lead.full_name_kana || '').trim() || null
    const studentNameDisplay = studentKana
        ? `${studentName} 様（${studentKana}）`
        : `${studentName} 様`

    const genderLabel = safeText(lead.gender, '未設定')
    const ageGradeLabel = formatAgeAndGradeLabel(lead.birth_date)

    let secondStudentSummary: string | null = null
    if (lead.second_student_name) {
        const secGender = safeText(lead.second_student_gender, '未設定')
        const secAge = formatAgeAndGradeLabel(lead.second_student_birth_date)
        secondStudentSummary = `${lead.second_student_name} 様（${secGender} / ${secAge}）`
    }

    const areaLabel = safeText(lead.area, '未設定')
    const candidatePools = parseCandidateLocations(lead.lesson_location)
        .filter((c) => !isPlaceholderLocation(c))
        .join(' / ')
    const poolLabel = candidatePools || safeText(lead.lesson_location, 'お客様と相談して決定')
    const availableTimes = safeText(lead.available_times, '未入力（LINEまたはWeb相談にて調整）')
    const frequency = (lead.frequency || '').trim() || null
    const skillLevel = safeText(lead.skill_level || lead.concern, '未設定')
    const cleanNotes = sanitizeCoachVisibleNotes(lead.notes)
    const assignedBy = (params.assignedByLabel || '').trim() || '担当決定'

    const finalizeUrl = leadId
        ? buildCoachCaseQuickUrl({
              leadId,
              coachId: params.coachId,
              mode: 'finalize',
              nid: notificationId,
              baseUrl,
          })
        : buildCoachBoardUrl({ coachId: params.coachId, tab: 'assigned', baseUrl })

    const consultUrl = leadId
        ? buildCoachCaseQuickUrl({
              leadId,
              coachId: params.coachId,
              mode: 'consult',
              nid: notificationId,
              baseUrl,
          })
        : finalizeUrl

    const boardUrl = buildCoachBoardUrl({
        coachId: params.coachId,
        tab: 'assigned',
        baseUrl,
    })

    const titleText = `担当決定・日程相談開始（${studentName}様 / ${areaLabel}）`
    const summaryText = `${studentName} 様の担当コーチ（日程相談中）に決定しました。日時合意後に「体験確定」へ進めてください。`

    const channels: CoachNotificationChannels = {
        gchat: 'skipped',
        email: 'skipped',
        line: 'skipped',
    }

    const [gchatDest, personalLine] = await Promise.all([
        resolveCoachGoogleChatDestination(params.coachId, coachName),
        getCoachPersonalLineLink(params.coachId),
    ])

    const tasks: Promise<void>[] = []

    // --- Channel 1: Google Chat ---
    if (gchatDest) {
        tasks.push(
            (async () => {
                try {
                    const pushText = [
                        `🤝 *【担当決定・日程相談中】${studentName} 様（${areaLabel}）*`,
                        'お客様へあなたの公式LINE追加URLをご案内しました（まだ体験料の請求枠は発行されていません）。',
                        `・希望曜日/時間帯：${availableTimes}`,
                        `・予定プール候補：${poolLabel}`,
                        '',
                        `▼ 合意した日時・プールで「体験確定」にする（ログイン不要）\n${finalizeUrl}`,
                        `▼ Web相談メッセージ・選択用候補枠を送る（ログイン不要）\n${consultUrl}`,
                    ].join('\n')

                    const widgets: Record<string, any>[] = [
                        {
                            decoratedText: {
                                topLabel: 'お客様 / 属性',
                                text: `${studentNameDisplay}\n${genderLabel} / ${ageGradeLabel}${secondStudentSummary ? `\n2人目: ${secondStudentSummary}` : ''}`,
                                wrapText: true,
                            },
                        },
                        {
                            decoratedText: {
                                topLabel: '希望エリア / 候補プール',
                                text: `エリア: ${areaLabel}\n候補: ${poolLabel}`,
                                wrapText: true,
                            },
                        },
                        {
                            decoratedText: {
                                topLabel: 'ご希望の曜日・時間帯',
                                text: `${availableTimes}${frequency ? `\n希望頻度: ${frequency}` : ''}`,
                                wrapText: true,
                            },
                        },
                        {
                            decoratedText: {
                                topLabel: '現在の泳力・目標',
                                text: skillLevel,
                                wrapText: true,
                            },
                        },
                    ]
                    if (cleanNotes) {
                        widgets.push({
                            decoratedText: {
                                topLabel: 'ご要望・備考メモ',
                                text: cleanNotes,
                                wrapText: true,
                            },
                        })
                    }
                    widgets.push({
                        textParagraph: {
                            text: '💡 <b>次のステップ</b>：お客様からあなたの公式LINEへ連絡が入ります（LINE未追加のお客様へも下の「Web相談・候補送信」から直接連絡・候補日提示が可能です）。日時とプールが決まりましたら<b>「合意した日時・プールで体験確定する」</b>を押してください（その時点で決済リンクが自動送信されます）。',
                        },
                    })

                    const cardsV2 = [
                        {
                            cardId: `coach_consult_assigned_${notificationId}`,
                            card: {
                                header: {
                                    title: '🤝 担当決定（日程相談中）',
                                    subtitle: `${studentName} 様 ｜ ${areaLabel}`,
                                },
                                sections: [
                                    {
                                        header: `お客様詳細（${assignedBy}）`,
                                        widgets,
                                    },
                                    {
                                        widgets: [
                                            {
                                                buttonList: {
                                                    buttons: [
                                                        {
                                                            text: '📅 合意した日時・プールで体験確定する',
                                                            onClick: { openLink: { url: finalizeUrl } },
                                                        },
                                                        {
                                                            text: '💬 Web相談・候補送信（ログイン不要）',
                                                            onClick: { openLink: { url: consultUrl } },
                                                        },
                                                        {
                                                            text: '🗂 マイ通知・担当ボード',
                                                            onClick: { openLink: { url: boardUrl } },
                                                        },
                                                    ],
                                                },
                                            },
                                        ],
                                    },
                                ],
                            },
                        },
                    ]

                    const ok = await sendGoogleChatMessage(gchatDest, pushText, undefined, cardsV2)
                    channels.gchat = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] GChat consultation assigned error:', err)
                    channels.gchat = 'failed'
                }
            })()
        )
    }

    // --- Channel 2: Email ---
    if (coachEmail) {
        tasks.push(
            (async () => {
                try {
                    const subject = `【Swim Partners】担当決定・日程相談開始（${studentName}様 / ${areaLabel}）`
                    const plainLines = [
                        `${coachName} コーチ`,
                        '',
                        `${studentName} 様の体験レッスン担当コーチ（ステータス：日程相談中）に決定いたしました。`,
                        'お客様へはあなたの公式LINE追加URLをご案内しております（まだ体験料の請求枠・カレンダー本予定は作成されていません）。',
                        '',
                        '■ お客様（生徒）情報',
                        `・お名前： ${studentNameDisplay}`,
                        `・性別 / 年齢： ${genderLabel} / ${ageGradeLabel}`,
                        secondStudentSummary ? `・2人目： ${secondStudentSummary}` : null,
                        `・希望エリア： ${areaLabel}`,
                        `・候補プール： ${poolLabel}`,
                        `・希望曜日・時間帯： ${availableTimes}`,
                        frequency ? `・希望頻度： ${frequency}` : null,
                        `・泳力・目標： ${skillLevel}`,
                        cleanNotes ? `・ご要望・備考： ${cleanNotes}` : null,
                        '',
                        '■ 今後の進め方（ログイン不要）',
                        '1. お客様からのLINE連絡（または下記「Web相談・候補送信」）にて実施日時とプールをご相談ください。',
                        '2. 日時が決まりましたら、下記「合意した日時・プールで体験確定する」から本確定してください（自動でお客様へ予約確定＆決済リンクが送信されます）。',
                        '',
                        `▼ 合意した日時・プールで体験確定する（ログイン不要）\n${finalizeUrl}`,
                        `\n▼ Web相談・候補送信（ログイン不要）\n${consultUrl}`,
                        `\n▼ マイ通知・担当ボード\n${boardUrl}`,
                    ].filter(Boolean)

                    const html = buildHtmlEmailShell({
                        accentColor: '#0D9488',
                        badgeText: 'CONSULTATION ASSIGNED ｜ 担当決定・日程相談中',
                        heading: `${studentName} 様の担当（日程相談中）に決定しました`,
                        subheading: `${areaLabel} ｜ ${poolLabel}`,
                        coachName,
                        introHtml:
                            '<p style="margin:0;">お客様へあなたの公式LINE追加URLをご案内いたしました。LINEまたは下のWeb相談画面で日時・プールが決まりましたら、「合意した日時・プールで体験確定する」ボタンから本確定へお進みください。</p>',
                        sections: [
                            {
                                title: 'お客様・ご希望条件',
                                rows: [
                                    { label: 'お名前', value: studentNameDisplay, highlight: true },
                                    { label: '性別 / 年齢', value: `${genderLabel} / ${ageGradeLabel}` },
                                    ...(secondStudentSummary
                                        ? [{ label: '2人目生徒', value: secondStudentSummary }]
                                        : []),
                                    { label: '希望エリア', value: areaLabel },
                                    { label: '候補プール', value: poolLabel },
                                    {
                                        label: '希望曜日・時間帯',
                                        value: availableTimes,
                                        highlight: true,
                                    },
                                    ...(frequency ? [{ label: '希望頻度', value: frequency }] : []),
                                    { label: '泳力・目標', value: skillLevel },
                                    ...(cleanNotes
                                        ? [{ label: 'ご要望・備考', value: cleanNotes }]
                                        : []),
                                ],
                            },
                        ],
                        noticeHtml:
                            '※この時点ではまだお客様への体験料請求（決済URL）は発行されていません。日時合意後に「体験確定」を実行すると、予約確定カード・決済リンク・Googleカレンダー予定が自動作成されます。',
                        buttons: [
                            {
                                label: '📅 合意した日時・プールで体験確定する（ログイン不要）',
                                url: finalizeUrl,
                                primary: true,
                                color: '#0D9488',
                            },
                            {
                                label: '💬 Web相談・候補送信を開く（ログイン不要）',
                                url: consultUrl,
                            },
                            {
                                label: '🗂 マイ通知・担当ボードを開く',
                                url: boardUrl,
                            },
                        ],
                    })

                    const ok = await emailService.sendEmail({
                        to: coachEmail,
                        subject,
                        text: plainLines.join('\n'),
                        html,
                    })
                    channels.email = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] Email consultation assigned error:', err)
                    channels.email = 'failed'
                }
            })()
        )
    }

    // --- Channel 3: Personal LINE Flex ---
    if (personalLine?.lineUserId) {
        tasks.push(
            (async () => {
                try {
                    const token = getOfficialLineAccessTokenSync()
                    if (!token) {
                        channels.line = 'failed'
                        return
                    }

                    const rows: Array<{ label: string; value: string; highlightColor?: string }> = [
                        {
                            label: 'お客様',
                            value: `${studentNameDisplay}（${genderLabel} / ${ageGradeLabel}）`,
                            highlightColor: '#0D9488',
                        },
                        { label: 'エリア / 候補プール', value: `${areaLabel} / ${poolLabel}` },
                        { label: '希望曜日・時間帯', value: availableTimes, highlightColor: '#0F172A' },
                        { label: '泳力・目標', value: skillLevel },
                    ]
                    if (cleanNotes) {
                        rows.push({ label: '備考', value: cleanNotes.slice(0, 160) })
                    }

                    const flexMsg = buildCoachLineFlexCard({
                        altText: `【担当決定・日程相談中】${studentName}様（${areaLabel}）`,
                        accentColor: '#0D9488',
                        badgeLabel: 'CONSULTATION ASSIGNED',
                        title: '担当決定（日程相談中）',
                        subtitle: `${studentName} 様へあなたの公式LINEを案内しました`,
                        rows,
                        noteText:
                            '日時・プールが決まりましたら「合意した日時で体験確定」を押すと決済案内が自動送信されます。',
                        buttons: [
                            {
                                kind: 'uri',
                                label: '📅 合意した日時・プールで体験確定',
                                uri: finalizeUrl,
                                primary: true,
                            },
                            {
                                kind: 'uri',
                                label: '💬 Web相談・候補送信（ログイン不要）',
                                uri: consultUrl,
                            },
                            {
                                kind: 'postback',
                                label: '✅ 通知を確認済みにする',
                                data: `action=coach_notif_ack&nid=${encodeURIComponent(notificationId)}&cid=${encodeURIComponent(params.coachId)}`,
                                displayText: '担当決定（日程相談中）を確認しました',
                            },
                        ],
                    })

                    const ok = await lineService.pushMessages(
                        personalLine.lineUserId,
                        [flexMsg],
                        token
                    )
                    channels.line = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] LINE consultation assigned error:', err)
                    channels.line = 'failed'
                }
            })()
        )
    }

    await Promise.allSettled(tasks)

    await recordCoachNotification({
        id: notificationId,
        coachId: params.coachId,
        leadId: leadId || null,
        studentId: params.studentId || null,
        type: 'consultation_assigned',
        title: titleText,
        summary: summaryText,
        details: {
            coachName,
            studentName,
            studentKana,
            area: areaLabel,
            poolLabel,
            availableTimes,
            skillLevel,
            notes: cleanNotes || null,
            assignedByLabel: assignedBy,
            finalizeUrl,
            consultUrl,
        },
        channels,
        quickUrl: finalizeUrl,
    })

    return {
        notificationId,
        gchatSent: channels.gchat === 'sent',
        emailSent: channels.email === 'sent',
        lineSent: channels.line === 'sent',
    }
}


/**
 * 5. 顧客向け：先行担当決定（status = '日程相談中'）時に担当コーチの公式LINE URL＆Web相談ページを案内する（案A）
 */
export async function notifyCustomerConsultationAssigned(params: {
    lead: Record<string, any>
    coachId: string
    coachName: string
    coachLineFriendUrl?: string | null
    coachTitle?: string | null
    customerSelectUrl?: string | null
}): Promise<{ lineSent: boolean; emailSent: boolean }> {
    const supabaseAdmin = createAdminClient()
    const lead = params.lead || {}
    if (lead.send_customer_notification === false) {
        return { lineSent: false, emailSent: false }
    }

    const leadId = String(lead.id || '').trim()
    let coachLineUrl = (params.coachLineFriendUrl || '').trim() || null
    let coachTitle = (params.coachTitle || '').trim() || null

    if (!coachLineUrl || !coachTitle) {
        try {
            let coachProfile: Record<string, any> | null = null
            const primaryRes = await supabaseAdmin
                .from('profiles')
                .select('line_friend_url, coach_title')
                .eq('id', params.coachId)
                .maybeSingle()

            if (primaryRes.error) {
                const fallbackRes = await supabaseAdmin
                    .from('profiles')
                    .select('line_friend_url')
                    .eq('id', params.coachId)
                    .maybeSingle()
                coachProfile = fallbackRes.data
            } else {
                coachProfile = primaryRes.data
            }

            if (!coachLineUrl && coachProfile?.line_friend_url) {
                coachLineUrl = String(coachProfile.line_friend_url).trim()
            }
            if (!coachTitle && coachProfile?.coach_title) {
                coachTitle = String(coachProfile.coach_title).trim()
            }
        } catch {
            // 無視
        }
    }

    const selectUrl =
        (params.customerSelectUrl || '').trim() ||
        (leadId ? buildCustomerScheduleSelectUrl(leadId, lead.proposal_round || 1) : null)

    let targetLineUserId: string | null = (lead.line_user_id || '').trim() || null
    let targetEmail: string | null = (lead.email || '').trim() || null
    let matchedStudentId: string | null = null

    if (!targetLineUserId || !targetEmail) {
        try {
            if (targetEmail) {
                const { data: std } = await supabaseAdmin
                    .from('students')
                    .select('id, line_user_id, contact_email')
                    .ilike('contact_email', targetEmail)
                    .limit(1)
                    .maybeSingle()
                if (std) {
                    matchedStudentId = String(std.id)
                    if (!targetLineUserId && std.line_user_id) {
                        targetLineUserId = String(std.line_user_id).trim()
                    }
                }
            } else if (targetLineUserId) {
                const { data: std } = await supabaseAdmin
                    .from('students')
                    .select('id, contact_email')
                    .eq('line_user_id', targetLineUserId)
                    .limit(1)
                    .maybeSingle()
                if (std) {
                    matchedStudentId = String(std.id)
                    if (!targetEmail && std.contact_email) {
                        targetEmail = String(std.contact_email).trim()
                    }
                }
            }
        } catch {
            // 無視
        }
    }

    const customerName = safeText(lead.name, 'お客様')
    const cleanCoachName = safeText(params.coachName, '担当').replace(/\s*コーチ$/, '')
    const candidatePools = parseCandidateLocations(lead.lesson_location)
        .filter((c) => !isPlaceholderLocation(c))
        .join(' / ')

    let lineSent = false
    let emailSent = false

    const tasks: Promise<void>[] = []

    if (targetLineUserId) {
        tasks.push(
            (async () => {
                try {
                    const token = getOfficialLineAccessTokenSync()
                    if (!token) return
                    const built = buildCustomerConsultationAssignedLineMessages({
                        customerName,
                        coachName: cleanCoachName,
                        coachTitle,
                        coachLineFriendUrl: coachLineUrl,
                        requestedArea: lead.area || null,
                        candidatePool: candidatePools || null,
                        customerSelectUrl: selectUrl,
                    })
                    const ok = await lineService.pushMessages(
                        targetLineUserId!,
                        built.messages,
                        token
                    )
                    if (ok) {
                        lineSent = true
                        try {
                            const { recordLineChatMessage } = await import(
                                '@/lib/line-chat-service'
                            )
                            await recordLineChatMessage({
                                lineUserId: targetLineUserId!,
                                studentId: matchedStudentId,
                                displayName: customerName,
                                direction: 'outbound',
                                senderType: 'system_auto',
                                messageType: 'direct_chat',
                                messageText: built.historyText,
                                senderLabel: '担当コーチ決定・日程相談のご案内',
                                status: 'sent',
                                metadata: {
                                    lead_id: leadId || null,
                                    coach_id: params.coachId,
                                    source: 'customer_consultation_assigned',
                                },
                            })
                        } catch (logErr) {
                            console.warn(
                                '[CoachNotificationDispatcher] Failed to log customer consultation LINE card:',
                                logErr
                            )
                        }
                    }
                } catch (err) {
                    console.error(
                        '[CoachNotificationDispatcher] Customer consultation LINE error:',
                        err
                    )
                }
            })()
        )
    }

    if (targetEmail) {
        tasks.push(
            (async () => {
                try {
                    const subject = `【Swim Partners】担当コーチ決定・体験レッスン日程ご相談のご案内（${cleanCoachName}コーチ）`
                    const plainLines = [
                        `${customerName} 様`,
                        '',
                        'このたびは Swim Partners の体験レッスンにお申し込みいただき、誠にありがとうございます。',
                        `体験レッスンの担当コーチが「${cleanCoachName} コーチ」に決定いたしました。`,
                        '',
                        'ご希望の日時や実施プールにつきまして、担当コーチと直接ご相談のうえ決定いただけます。',
                        coachLineUrl
                            ? [
                                  '',
                                  '▼ 担当コーチの公式LINEを追加して日程・場所を相談する',
                                  coachLineUrl,
                                  '※追加後、「お名前（フルネーム）」と「ご都合のよい曜日・時間帯」を1通お送りください。',
                              ].join('\n')
                            : null,
                        selectUrl
                            ? [
                                  '',
                                  '▼ Web画面で希望条件を送る・候補を見る（ログイン不要）',
                                  selectUrl,
                              ].join('\n')
                            : null,
                        '',
                        '※体験日時が確定するまで料金は発生いたしません。日時が決まり次第、ご予約確定案内と事前決済リンクをお送りいたします。',
                        '',
                        '────────────────────',
                        'Swim Partners（スイムパートナーズ）事務局',
                        'https://swim-partners.com/',
                    ].filter(Boolean)

                    const buttonsHtml = [
                        coachLineUrl && isHttpUrl(coachLineUrl)
                            ? `<div style="margin-top:12px;"><a href="${escapeHtml(coachLineUrl)}" target="_blank" rel="noopener noreferrer" style="display:block;text-align:center;text-decoration:none;padding:14px 18px;border-radius:999px;font-size:14px;font-weight:700;background:#05A847;color:#FFFFFF;">💬 担当コーチの公式LINEを追加して日程・場所を相談する</a></div>`
                            : '',
                        selectUrl && isHttpUrl(selectUrl)
                            ? `<div style="margin-top:10px;"><a href="${escapeHtml(selectUrl)}" target="_blank" rel="noopener noreferrer" style="display:block;text-align:center;text-decoration:none;padding:13px 18px;border-radius:999px;font-size:13px;font-weight:700;background:#F3F9FB;color:#0E4D64;border:1px solid #0E4D64;">📅 Web画面で希望条件を送る・候補を見る</a></div>`
                            : '',
                    ]
                        .filter(Boolean)
                        .join('')

                    const html = `<!DOCTYPE html>
<html lang="ja">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:16px;background:#F2F9FC;font-family:-apple-system,BlinkMacSystemFont,'Hiragino Sans','Noto Sans JP',sans-serif;color:#2D3748;">
    <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #D6EAF2;">
        <div style="background:#0EA5E9;height:5px;"></div>
        <div style="padding:24px 22px;">
            <div style="font-size:11px;font-weight:700;color:#0284C7;letter-spacing:0.06em;">SWIM PARTNERS</div>
            <h1 style="margin:6px 0 12px 0;font-size:19px;color:#0C4A6E;line-height:1.4;">担当コーチ決定・日程ご相談のご案内</h1>
            <p style="margin:0 0 12px 0;font-size:14px;line-height:1.7;">${escapeHtml(customerName)} 様<br><br>体験レッスンの担当コーチが <b>${escapeHtml(cleanCoachName)} コーチ</b>${coachTitle ? `（${escapeHtml(coachTitle)}）` : ''} に決定いたしました。<br>ご希望の日時や実施プールにつきまして、担当コーチと直接ご相談いただけます。</p>
            <div style="margin:16px 0;padding:14px;border-radius:12px;background:#F4FAFC;border:1px solid #CBE6F0;font-size:13px;line-height:1.65;">
                <div><b>担当コーチ：</b>${escapeHtml(cleanCoachName)} コーチ</div>
                ${lead.area ? `<div style="margin-top:4px;"><b>ご希望エリア：</b>${escapeHtml(String(lead.area))}</div>` : ''}
                ${candidatePools ? `<div style="margin-top:4px;"><b>候補プール：</b>${escapeHtml(candidatePools)}</div>` : ''}
                <div style="margin-top:6px;color:#0E4D64;font-size:12px;">※体験日時が決まるまで料金は発生いたしません。日時決定後にご予約確定案内とお支払いリンクをお送りいたします。</div>
            </div>
            ${buttonsHtml}
            ${coachLineUrl ? '<p style="margin:12px 0 0 0;font-size:12px;color:#64748B;line-height:1.6;">※担当コーチのLINE追加後、「お名前（フルネーム）」と「ご都合のよい曜日・時間帯」を1通お送りいただくとスムーズです。</p>' : ''}
        </div>
    </div>
</body>
</html>`

                    emailSent = await emailService.sendEmail({
                        to: targetEmail,
                        subject,
                        text: plainLines.join('\n'),
                        html,
                    })
                } catch (err) {
                    console.error(
                        '[CoachNotificationDispatcher] Customer consultation email error:',
                        err
                    )
                }
            })()
        )
    }

    await Promise.allSettled(tasks)
    return { lineSent, emailSent }
}

/**
 * 6. コーチ向け：顧客からの相談メッセージ受信／希望曜日・時間帯更新のマルチチャネル通知
 */
export async function notifyCoachCustomerConsultationMessage(params: {
    coachId: string
    coachName?: string | null
    coachEmail?: string | null
    lead: Record<string, any>
    message?: string | null
    updatedAvailableTimes?: string | null
    isBroadcastUpdate?: boolean
}): Promise<CoachNotificationDispatchResult> {
    const supabaseAdmin = createAdminClient()
    const notificationId = crypto.randomUUID()
    const baseUrl = resolveProposalAppUrl()

    const { coachName, coachEmail } = await resolveCoachProfileInfo(
        supabaseAdmin,
        params.coachId,
        params.coachName,
        params.coachEmail
    )

    const lead = params.lead || {}
    const leadId = String(lead.id || '').trim()
    const isBroadcast = Boolean(params.isBroadcastUpdate || !lead.assigned_coach_id)
    const notificationType: CoachNotificationType = isBroadcast
        ? 'lead_conditions_updated'
        : 'consultation_customer_message'

    const nameMode = isBroadcast
        ? await getRecruitmentNameDisplayMode(supabaseAdmin)
        : 'show'
    const customerDisplay = isBroadcast
        ? maskRecruitmentCustomerName(lead.name, nameMode)
        : `${safeText(lead.name, 'お客様')} 様`

    const areaLabel = safeText(lead.area, 'エリア未指定')
    const msgText = (params.message || '').trim() || null
    const availText =
        (params.updatedAvailableTimes || lead.available_times || '').trim() || null

    const consultUrl = leadId
        ? buildCoachCaseQuickUrl({
              leadId,
              coachId: params.coachId,
              mode: 'consult',
              nid: notificationId,
              baseUrl,
          })
        : buildCoachBoardUrl({ coachId: params.coachId, tab: 'notifications', baseUrl })

    const secondaryUrl = leadId
        ? buildCoachCaseQuickUrl({
              leadId,
              coachId: params.coachId,
              mode: isBroadcast ? 'propose' : 'finalize',
              nid: notificationId,
              baseUrl,
          })
        : consultUrl

    const boardUrl = buildCoachBoardUrl({
        coachId: params.coachId,
        tab: isBroadcast ? 'open' : 'assigned',
        baseUrl,
    })

    const titleText = isBroadcast
        ? `ご希望条件の追記・更新（${areaLabel} / ${customerDisplay}）`
        : `お客様からの日程相談メッセージ（${customerDisplay}）`

    const summaryText = [
        customerDisplay,
        availText ? `希望枠: ${availText}` : null,
        msgText ? `「${msgText.slice(0, 80)}」` : null,
    ]
        .filter(Boolean)
        .join(' ｜ ')

    const primaryBtnLabel = isBroadcast
        ? requiresConsultationAdminApproval(lead)
            ? '🙋 日程相談の担当に立候補する'
            : '🙋 担当として日程相談を引き受ける'
        : '💬 Web相談に返信・候補を送る（ログイン不要）'

    const secondaryBtnLabel = isBroadcast
        ? '📅 候補日程を提案する（ログイン不要）'
        : '📅 合意した日時で体験確定する'

    const channels: CoachNotificationChannels = {
        gchat: 'skipped',
        email: 'skipped',
        line: 'skipped',
    }

    const [gchatDest, personalLine] = await Promise.all([
        resolveCoachGoogleChatDestination(params.coachId, coachName),
        getCoachPersonalLineLink(params.coachId),
    ])

    const tasks: Promise<void>[] = []

    if (gchatDest) {
        tasks.push(
            (async () => {
                try {
                    const pushText = [
                        isBroadcast
                            ? `📝 *【案件の希望条件が更新されました】${areaLabel}（${customerDisplay}）*`
                            : `💬 *【お客様から相談メッセージ】${customerDisplay}*`,
                        availText ? `・希望曜日/時間帯：${availText}` : null,
                        msgText ? `・メッセージ：「${msgText}」` : null,
                        `▼ ${primaryBtnLabel}\n${consultUrl}`,
                        `▼ ${secondaryBtnLabel}\n${secondaryUrl}`,
                    ]
                        .filter(Boolean)
                        .join('\n')

                    const widgets: Record<string, any>[] = [
                        {
                            decoratedText: {
                                topLabel: 'お客様 / エリア',
                                text: `${customerDisplay}（${areaLabel}）`,
                                wrapText: true,
                            },
                        },
                    ]
                    if (availText) {
                        widgets.push({
                            decoratedText: {
                                topLabel: 'ご希望の曜日・時間帯',
                                text: availText,
                                wrapText: true,
                            },
                        })
                    }
                    if (msgText) {
                        widgets.push({
                            decoratedText: {
                                topLabel: 'お客様からのメッセージ',
                                text: msgText,
                                wrapText: true,
                            },
                        })
                    }

                    const cardsV2 = [
                        {
                            cardId: `coach_consult_msg_${notificationId}`,
                            card: {
                                header: {
                                    title: isBroadcast
                                        ? '📝 案件のご希望条件が更新されました'
                                        : '💬 お客様から日程相談の連絡',
                                    subtitle: `${customerDisplay} ｜ ${areaLabel}`,
                                },
                                sections: [
                                    { widgets },
                                    {
                                        widgets: [
                                            {
                                                buttonList: {
                                                    buttons: [
                                                        {
                                                            text: primaryBtnLabel,
                                                            onClick: { openLink: { url: consultUrl } },
                                                        },
                                                        {
                                                            text: secondaryBtnLabel,
                                                            onClick: { openLink: { url: secondaryUrl } },
                                                        },
                                                    ],
                                                },
                                            },
                                        ],
                                    },
                                ],
                            },
                        },
                    ]

                    const ok = await sendGoogleChatMessage(gchatDest, pushText, undefined, cardsV2)
                    channels.gchat = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] GChat consult msg error:', err)
                    channels.gchat = 'failed'
                }
            })()
        )
    }

    if (coachEmail) {
        tasks.push(
            (async () => {
                try {
                    const subject = `【Swim Partners】${titleText}`
                    const plainLines = [
                        `${coachName} コーチ`,
                        '',
                        isBroadcast
                            ? `募集中の案件（${areaLabel}）にて、お客様より希望曜日・相談内容が追記・更新されました。`
                            : `担当中（日程相談中）の ${customerDisplay} より日程・場所に関するメッセージが届きました。`,
                        '',
                        `・お客様： ${customerDisplay}`,
                        `・エリア： ${areaLabel}`,
                        availText ? `・ご希望の曜日・時間帯： ${availText}` : null,
                        msgText ? `・メッセージ内容：\n${msgText}` : null,
                        '',
                        `▼ ${primaryBtnLabel}\n${consultUrl}`,
                        `\n▼ ${secondaryBtnLabel}\n${secondaryUrl}`,
                        `\n▼ マイ通知・案件ボード\n${boardUrl}`,
                    ].filter(Boolean)

                    const html = buildHtmlEmailShell({
                        accentColor: isBroadcast ? '#0284C7' : '#0D9488',
                        badgeText: isBroadcast
                            ? 'CONDITIONS UPDATED ｜ 条件更新'
                            : 'CUSTOMER MESSAGE ｜ 相談メッセージ受信',
                        heading: titleText,
                        subheading: `${customerDisplay} ｜ ${areaLabel}`,
                        coachName,
                        introHtml: `<p style="margin:0;">${
                            isBroadcast
                                ? 'お客様より希望条件が追記されました。ログイン不要で担当引き受け・候補提案が可能です。'
                                : 'お客様よりメッセージが届きました。下のボタンからログイン不要で返信・候補提示・体験確定が行えます。'
                        }</p>`,
                        sections: [
                            {
                                title: '更新・メッセージ内容',
                                rows: [
                                    { label: 'お客様', value: customerDisplay },
                                    { label: '希望エリア', value: areaLabel },
                                    ...(availText
                                        ? [
                                              {
                                                  label: '希望曜日・時間帯',
                                                  value: availText,
                                                  highlight: true,
                                              },
                                          ]
                                        : []),
                                    ...(msgText
                                        ? [
                                              {
                                                  label: 'メッセージ',
                                                  value: msgText,
                                                  highlight: true,
                                              },
                                          ]
                                        : []),
                                ],
                            },
                        ],
                        buttons: [
                            {
                                label: primaryBtnLabel,
                                url: consultUrl,
                                primary: true,
                                color: isBroadcast ? '#0284C7' : '#0D9488',
                            },
                            {
                                label: secondaryBtnLabel,
                                url: secondaryUrl,
                            },
                        ],
                    })

                    const ok = await emailService.sendEmail({
                        to: coachEmail,
                        subject,
                        text: plainLines.join('\n'),
                        html,
                    })
                    channels.email = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] Email consult msg error:', err)
                    channels.email = 'failed'
                }
            })()
        )
    }

    if (personalLine?.lineUserId) {
        tasks.push(
            (async () => {
                try {
                    const token = getOfficialLineAccessTokenSync()
                    if (!token) {
                        channels.line = 'failed'
                        return
                    }

                    const rows: Array<{ label: string; value: string; highlightColor?: string }> = [
                        { label: 'お客様 / エリア', value: `${customerDisplay}（${areaLabel}）` },
                    ]
                    if (availText) {
                        rows.push({
                            label: '希望曜日・時間帯',
                            value: availText,
                            highlightColor: '#0284C7',
                        })
                    }
                    if (msgText) {
                        rows.push({
                            label: 'メッセージ',
                            value: msgText.slice(0, 220),
                            highlightColor: '#0F172A',
                        })
                    }

                    const flexMsg = buildCoachLineFlexCard({
                        altText: `${titleText}`,
                        accentColor: isBroadcast ? '#0284C7' : '#0D9488',
                        badgeLabel: isBroadcast ? 'CONDITIONS UPDATED' : 'CUSTOMER MESSAGE',
                        title: isBroadcast ? '希望条件が更新されました' : 'お客様から相談メッセージ',
                        subtitle: `${customerDisplay}（${areaLabel}）`,
                        rows,
                        buttons: [
                            {
                                kind: 'uri',
                                label: isBroadcast ? '🙋 担当して日程相談を開始' : '💬 返信・候補を送る',
                                uri: consultUrl,
                                primary: true,
                            },
                            {
                                kind: 'uri',
                                label: isBroadcast ? '📅 候補日程を提案する' : '📅 合意日時で体験確定',
                                uri: secondaryUrl,
                            },
                        ],
                    })

                    const ok = await lineService.pushMessages(
                        personalLine.lineUserId,
                        [flexMsg],
                        token
                    )
                    channels.line = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] LINE consult msg error:', err)
                    channels.line = 'failed'
                }
            })()
        )
    }

    await Promise.allSettled(tasks)

    await recordCoachNotification({
        id: notificationId,
        coachId: params.coachId,
        leadId: leadId || null,
        type: notificationType,
        title: titleText,
        summary: summaryText,
        details: {
            coachName,
            customerDisplay,
            area: areaLabel,
            message: msgText,
            updatedAvailableTimes: availText,
            isBroadcastUpdate: isBroadcast,
            consultUrl,
            secondaryUrl,
        },
        channels,
        quickUrl: consultUrl,
    })

    return {
        notificationId,
        gchatSent: channels.gchat === 'sent',
        emailSent: channels.email === 'sent',
        lineSent: channels.line === 'sent',
    }
}

/**
 * 7. 顧客向け：担当コーチまたは事務局からのWeb日程相談返信通知（公式LINE Flex ＋ メール）
 */
export async function notifyCustomerConsultationReply(params: {
    lead: Record<string, any>
    coachName: string
    coachLineFriendUrl?: string | null
    message: string
    customerSelectUrl?: string | null
}): Promise<{ lineSent: boolean; emailSent: boolean }> {
    const supabaseAdmin = createAdminClient()
    const lead = params.lead || {}
    const cleanMessage = (params.message || '').trim()
    if (!cleanMessage || lead.send_customer_notification === false) {
        return { lineSent: false, emailSent: false }
    }

    const leadId = String(lead.id || '').trim()
    const customerName = safeText(lead.name, 'お客様')
    const senderCoachLabel = safeText(params.coachName, '担当コーチ').endsWith('コーチ') ||
        safeText(params.coachName, '').includes('事務局')
        ? safeText(params.coachName, '担当コーチ')
        : `${safeText(params.coachName, '担当')} コーチ`

    const selectUrl =
        (params.customerSelectUrl || '').trim() ||
        (leadId ? buildCustomerScheduleSelectUrl(leadId, lead.proposal_round || 1) : null)
    const coachLineUrl = isHttpUrl(params.coachLineFriendUrl)
        ? params.coachLineFriendUrl.trim()
        : null

    const targetLineUserId = (lead.line_user_id || '').trim() || null
    const targetEmail = (lead.email || '').trim() || null

    let lineSent = false
    let emailSent = false
    const tasks: Promise<void>[] = []

    if (targetLineUserId) {
        tasks.push(
            (async () => {
                try {
                    const token = getOfficialLineAccessTokenSync()
                    if (!token) return

                    const footerButtons: Record<string, any>[] = []
                    if (selectUrl && isHttpUrl(selectUrl)) {
                        footerButtons.push({
                            type: 'box',
                            layout: 'vertical',
                            backgroundColor: '#0E4D64',
                            cornerRadius: '999px',
                            paddingAll: '12px',
                            action: {
                                type: 'uri',
                                label: '日程相談・候補画面を開く',
                                uri: selectUrl,
                            },
                            contents: [
                                {
                                    type: 'text',
                                    text: 'Web画面で返信・候補日を確認する',
                                    color: '#FFFFFF',
                                    size: 'sm',
                                    weight: 'bold',
                                    align: 'center',
                                    wrap: true,
                                },
                            ],
                        })
                    }
                    if (coachLineUrl) {
                        footerButtons.push({
                            type: 'box',
                            layout: 'vertical',
                            backgroundColor: '#05A847',
                            cornerRadius: '999px',
                            paddingAll: '12px',
                            action: {
                                type: 'uri',
                                label: '担当コーチの公式LINEを開く',
                                uri: coachLineUrl,
                            },
                            contents: [
                                {
                                    type: 'text',
                                    text: '担当コーチの公式LINEで相談する',
                                    color: '#FFFFFF',
                                    size: 'xs',
                                    weight: 'bold',
                                    align: 'center',
                                    wrap: true,
                                },
                            ],
                        })
                    }

                    const flexMsg: Record<string, any> = {
                        type: 'flex',
                        altText: `${senderCoachLabel}から日程調整のメッセージが届きました`,
                        contents: {
                            type: 'bubble',
                            size: 'mega',
                            header: {
                                type: 'box',
                                layout: 'vertical',
                                backgroundColor: '#0EA5E9',
                                paddingAll: '3px',
                                contents: [{ type: 'filler' }],
                            },
                            body: {
                                type: 'box',
                                layout: 'vertical',
                                paddingAll: '20px',
                                contents: [
                                    {
                                        type: 'text',
                                        text: 'SWIM PARTNERS',
                                        size: 'xxs',
                                        color: '#0284C7',
                                        weight: 'bold',
                                    },
                                    {
                                        type: 'text',
                                        text: `${senderCoachLabel}からのメッセージ`,
                                        size: 'md',
                                        color: '#0C4A6E',
                                        weight: 'bold',
                                        margin: 'xs',
                                        wrap: true,
                                    },
                                    {
                                        type: 'separator',
                                        color: '#E0F2FE',
                                        margin: 'md',
                                    },
                                    {
                                        type: 'text',
                                        text: cleanMessage,
                                        size: 'sm',
                                        color: '#1E293B',
                                        margin: 'md',
                                        wrap: true,
                                        lineSpacing: '5px',
                                    },
                                ],
                            },
                            ...(footerButtons.length > 0
                                ? {
                                      footer: {
                                          type: 'box',
                                          layout: 'vertical',
                                          paddingTop: '4px',
                                          paddingBottom: '18px',
                                          paddingStart: '20px',
                                          paddingEnd: '20px',
                                          spacing: 'sm',
                                          contents: footerButtons,
                                      },
                                  }
                                : {}),
                        },
                    }

                    const ok = await lineService.pushMessages(targetLineUserId, [flexMsg], token)
                    if (ok) {
                        lineSent = true
                        try {
                            const { recordLineChatMessage } = await import(
                                '@/lib/line-chat-service'
                            )
                            await recordLineChatMessage({
                                lineUserId: targetLineUserId,
                                displayName: customerName,
                                direction: 'outbound',
                                senderType: 'system_auto',
                                messageType: 'direct_chat',
                                messageText: `【${senderCoachLabel}からの日程相談メッセージ】\n${cleanMessage}${selectUrl ? `\n\n日程相談ページ: ${selectUrl}` : ''}`,
                                senderLabel: `${senderCoachLabel}（日程相談）`,
                                status: 'sent',
                                metadata: {
                                    lead_id: leadId || null,
                                    source: 'customer_consultation_reply',
                                },
                            })
                        } catch {
                            // 無視
                        }
                    }
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] Customer reply LINE error:', err)
                }
            })()
        )
    }

    if (targetEmail) {
        tasks.push(
            (async () => {
                try {
                    const subject = `【Swim Partners】${senderCoachLabel}より体験レッスン日程のご連絡`
                    const plainLines = [
                        `${customerName} 様`,
                        '',
                        `体験レッスンの日程調整につきまして、${senderCoachLabel}よりメッセージが届いております。`,
                        '',
                        '━━━━━━━━━━━━━━━━━━',
                        cleanMessage,
                        '━━━━━━━━━━━━━━━━━━',
                        selectUrl ? `\n▼ ご返信・候補日程の確認はこちら（ログイン不要）\n${selectUrl}` : null,
                        coachLineUrl ? `\n▼ 担当コーチの公式LINEはこちら\n${coachLineUrl}` : null,
                        '',
                        'Swim Partners（スイムパートナーズ）事務局',
                    ].filter(Boolean)

                    emailSent = await emailService.sendEmail({
                        to: targetEmail,
                        subject,
                        text: plainLines.join('\n'),
                    })
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] Customer reply email error:', err)
                }
            })()
        )
    }

    await Promise.allSettled(tasks)
    return { lineSent, emailSent }
}

/**
 * 8. コーチ向け：日程相談中（status = '日程相談中'）が48時間以上未確定の場合の進捗確認リマインド
 */
export async function notifyCoachConsultationStalled(params: {
    coachId: string
    coachName?: string | null
    coachEmail?: string | null
    lead: Record<string, any>
    elapsedHours: number
}): Promise<CoachNotificationDispatchResult> {
    const supabaseAdmin = createAdminClient()
    const notificationId = crypto.randomUUID()
    const baseUrl = resolveProposalAppUrl()

    const { coachName, coachEmail } = await resolveCoachProfileInfo(
        supabaseAdmin,
        params.coachId,
        params.coachName,
        params.coachEmail
    )

    const lead = params.lead || {}
    const leadId = String(lead.id || '').trim()
    const studentName = safeText(lead.name, 'お客様')
    const areaLabel = safeText(lead.area, 'エリア未設定')
    const hours = Math.max(1, Math.round(params.elapsedHours || 48))

    const finalizeUrl = leadId
        ? buildCoachCaseQuickUrl({
              leadId,
              coachId: params.coachId,
              mode: 'finalize',
              nid: notificationId,
              baseUrl,
          })
        : buildCoachBoardUrl({ coachId: params.coachId, tab: 'assigned', baseUrl })

    const consultUrl = leadId
        ? buildCoachCaseQuickUrl({
              leadId,
              coachId: params.coachId,
              mode: 'consult',
              nid: notificationId,
              baseUrl,
          })
        : finalizeUrl

    const cancelUrl = leadId
        ? buildCoachCaseQuickUrl({
              leadId,
              coachId: params.coachId,
              mode: 'cancel',
              nid: notificationId,
              baseUrl,
          })
        : finalizeUrl

    const titleText = `日程相談の進捗確認（${studentName}様 / 約${hours}時間経過）`
    const summaryText = `${studentName} 様の日程相談開始から約${hours}時間が経過しています。日時合意済みの場合は「体験確定」へ、未連絡の場合は「Web相談・候補送信」をご利用ください。`

    const channels: CoachNotificationChannels = {
        gchat: 'skipped',
        email: 'skipped',
        line: 'skipped',
    }

    const [gchatDest, personalLine] = await Promise.all([
        resolveCoachGoogleChatDestination(params.coachId, coachName),
        getCoachPersonalLineLink(params.coachId),
    ])

    const tasks: Promise<void>[] = []

    if (gchatDest) {
        tasks.push(
            (async () => {
                try {
                    const pushText = [
                        `⏰ *【日程相談の進捗確認】${studentName} 様（${areaLabel}）*`,
                        `担当決定から約${hours}時間が経過しております。`,
                        '・すでにLINEで日時が決まっている場合 ➔ 下の「体験確定」より登録してください（お客様へ決済リンクが送られます）。',
                        '・お客様からまだLINE追加がない場合 ➔ 下の「Web相談・候補送信」からメッセージや候補日を送るとお客様の公式LINE/メールへ直接届きます。',
                        `▼ 合意日時で体験確定する\n${finalizeUrl}`,
                        `▼ Web相談・候補日程を送る\n${consultUrl}`,
                    ].join('\n')

                    const cardsV2 = [
                        {
                            cardId: `coach_consult_stalled_${notificationId}`,
                            card: {
                                header: {
                                    title: '⏰ 日程相談の進捗確認',
                                    subtitle: `${studentName} 様 ｜ 約${hours}時間経過`,
                                },
                                sections: [
                                    {
                                        widgets: [
                                            {
                                                textParagraph: {
                                                    text: `${escapeHtml(studentName)} 様（${escapeHtml(areaLabel)}）の日程相談状況はいかがでしょうか？<br>・LINEで日時が決まっている場合は<b>「合意日時で体験確定」</b>へお進みください。<br>・お客様からLINE追加がない場合は<b>「Web相談・候補送信」</b>から公式LINE・メール経由でご連絡いただけます。`,
                                                },
                                            },
                                        ],
                                    },
                                    {
                                        widgets: [
                                            {
                                                buttonList: {
                                                    buttons: [
                                                        {
                                                            text: '📅 合意した日時で体験確定する',
                                                            onClick: { openLink: { url: finalizeUrl } },
                                                        },
                                                        {
                                                            text: '💬 Web相談・候補日程を送る',
                                                            onClick: { openLink: { url: consultUrl } },
                                                        },
                                                        {
                                                            text: '🚫 調整困難のため担当を辞退する',
                                                            onClick: { openLink: { url: cancelUrl } },
                                                        },
                                                    ],
                                                },
                                            },
                                        ],
                                    },
                                ],
                            },
                        },
                    ]

                    const ok = await sendGoogleChatMessage(gchatDest, pushText, undefined, cardsV2)
                    channels.gchat = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] GChat stalled reminder error:', err)
                    channels.gchat = 'failed'
                }
            })()
        )
    }

    if (coachEmail) {
        tasks.push(
            (async () => {
                try {
                    const subject = `【Swim Partners】日程相談の進捗確認（${studentName}様）`
                    const plainLines = [
                        `${coachName} コーチ`,
                        '',
                        `${studentName} 様（${areaLabel}）の担当決定（日程相談中）から約${hours}時間が経過いたしました。`,
                        '',
                        '・すでにLINEで日時が決まっている場合：下記より「体験確定」へ進めてください（お客様へ予約確定・決済リンクが自動送信されます）。',
                        '・お客様からまだコーチLINEへの連絡がない場合：下記「Web相談・候補送信」からメッセージや候補日をお送りいただくと、お客様の公式LINEおよびメールへ直接届きます。',
                        '',
                        `▼ 合意した日時で体験確定する（ログイン不要）\n${finalizeUrl}`,
                        `\n▼ Web相談・候補日程を送る（ログイン不要）\n${consultUrl}`,
                        `\n▼ 調整困難な場合（担当辞退）\n${cancelUrl}`,
                    ]

                    const html = buildHtmlEmailShell({
                        accentColor: '#D97706',
                        badgeText: 'PROGRESS CHECK ｜ 日程相談の進捗確認',
                        heading: `${studentName} 様の日程相談進捗のご確認`,
                        subheading: `${areaLabel} ｜ 担当決定から約${hours}時間経過`,
                        coachName,
                        introHtml:
                            '<p style="margin:0;">LINEで日時が決まっていれば「体験確定」へお進みください。お客様からLINE追加がまだない場合も、「Web相談・候補送信」から直接お客様の公式LINE・メールへ候補日をご案内いただけます。</p>',
                        sections: [
                            {
                                title: '対象案件',
                                rows: [
                                    { label: 'お客様', value: `${studentName} 様`, highlight: true },
                                    { label: '希望エリア', value: areaLabel },
                                ],
                            },
                        ],
                        buttons: [
                            {
                                label: '📅 合意した日時・プールで体験確定する',
                                url: finalizeUrl,
                                primary: true,
                                color: '#D97706',
                            },
                            {
                                label: '💬 Web相談・候補日程をお客様へ送る',
                                url: consultUrl,
                            },
                            {
                                label: '🚫 調整困難のため担当を辞退する',
                                url: cancelUrl,
                            },
                        ],
                    })

                    const ok = await emailService.sendEmail({
                        to: coachEmail,
                        subject,
                        text: plainLines.join('\n'),
                        html,
                    })
                    channels.email = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] Email stalled reminder error:', err)
                    channels.email = 'failed'
                }
            })()
        )
    }

    if (personalLine?.lineUserId) {
        tasks.push(
            (async () => {
                try {
                    const token = getOfficialLineAccessTokenSync()
                    if (!token) {
                        channels.line = 'failed'
                        return
                    }

                    const flexMsg = buildCoachLineFlexCard({
                        altText: `【日程相談の進捗確認】${studentName}様（約${hours}時間経過）`,
                        accentColor: '#D97706',
                        badgeLabel: 'PROGRESS CHECK',
                        title: '日程相談の進捗確認',
                        subtitle: `${studentName} 様（担当決定から約${hours}時間経過）`,
                        rows: [
                            { label: '対象のお客様', value: `${studentName} 様（${areaLabel}）` },
                            {
                                label: 'ご案内',
                                value: '日時決定済みなら「体験確定」、LINE未連絡なら「Web相談・候補送信」からご連絡可能です。',
                            },
                        ],
                        buttons: [
                            {
                                kind: 'uri',
                                label: '📅 合意日時で体験確定する',
                                uri: finalizeUrl,
                                primary: true,
                            },
                            {
                                kind: 'uri',
                                label: '💬 Web相談・候補日程を送る',
                                uri: consultUrl,
                            },
                        ],
                    })

                    const ok = await lineService.pushMessages(
                        personalLine.lineUserId,
                        [flexMsg],
                        token
                    )
                    channels.line = ok ? 'sent' : 'failed'
                } catch (err) {
                    console.error('[CoachNotificationDispatcher] LINE stalled reminder error:', err)
                    channels.line = 'failed'
                }
            })()
        )
    }

    await Promise.allSettled(tasks)

    await recordCoachNotification({
        id: notificationId,
        coachId: params.coachId,
        leadId: leadId || null,
        type: 'consultation_stalled_reminder',
        title: titleText,
        summary: summaryText,
        details: {
            coachName,
            studentName,
            area: areaLabel,
            elapsedHours: hours,
            finalizeUrl,
            consultUrl,
        },
        channels,
        quickUrl: finalizeUrl,
    })

    return {
        notificationId,
        gchatSent: channels.gchat === 'sent',
        emailSent: channels.email === 'sent',
        lineSent: channels.line === 'sent',
    }
}
