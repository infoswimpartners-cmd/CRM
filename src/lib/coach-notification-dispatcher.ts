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
import { detectScarceScheduleLead } from '@/lib/lead-schedule-proposal'
import { isNinetyMinuteLead } from '@/lib/lead-datetime'
import {
    getCoachPersonalLineLink,
    recordCoachNotification,
    type CoachNotificationChannels,
    type CoachNotificationType,
} from '@/lib/coach-notification-store'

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
    const matchReasonsText =
        params.matchReasons && params.matchReasons.length > 0
            ? params.matchReasons.join(' / ')
            : null

    const quickAssignUrl = leadId
        ? buildCoachCaseQuickUrl({
              leadId,
              coachId: params.coachId,
              mode: 'assign',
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
        : quickAssignUrl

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
                    if (params.isAdminCuratedLocation) badges.push('📍本部プール選定済')
                    if (is90Min) badges.push('⏱90分希望')
                    if (flexDetect.badgeLabel) badges.push(`🚗${flexDetect.badgeLabel}`)
                    if (scarceDetect.badgeLabel) badges.push(`📅${scarceDetect.badgeLabel}`)

                    const pushTextLines = [
                        `📢 *【新規レッスン案件】${areaLabel}（${displayCustomerName}）*`,
                        badges.length > 0 ? `[${badges.join(' / ')}]` : null,
                        `・${locationHeaderLabel}：${candidateInlineLabel}`,
                        `・希望日時：${dt1}${dt2 ? ` / ${dt2}` : ''}`,
                        `・属性/目標：${genderLabel}・${ageGradeLabel} ｜ ${skillLevel}`,
                        '',
                        `▼ 希望日時・選定プールで即アサイン（ログイン不要）\n${quickAssignUrl}`,
                        `▼ 別日程・別プールを提案する（ログイン不要）\n${quickProposeUrl}`,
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
                    if (flexDetect.isFlexible || scarceDetect.isScarce) {
                        const tips: string[] = []
                        if (flexDetect.badgeLabel) {
                            tips.push(`🚗 ${flexDetect.badgeLabel}（対応可能な別プールの提案アサインも歓迎）`)
                        }
                        if (scarceDetect.reason) {
                            tips.push(`📅 ${scarceDetect.reason}`)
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
                                    title: '📢 新規レッスン案件のご案内',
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
                                                            text: '✅ 希望日時・プールで即アサイン（ログイン不要）',
                                                            onClick: {
                                                                openLink: { url: quickAssignUrl },
                                                            },
                                                        },
                                                        {
                                                            text: '📅 別日程・別プールを提案（ログイン不要）',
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
                    const subject = `【Swim Partners】新規レッスン案件（${areaLabel} / ${candidateInlineLabel}）`
                    const plainLines = [
                        `${coachName} コーチ`,
                        '',
                        '担当エリア・実績に合致する新規体験レッスン案件が登録されました。',
                        'ポータルにログインせず、下記リンクからそのまま「即アサイン」または「別日程・別プール提案」が可能です。',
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
                        `▼ 希望日時・選定プールで即アサインする（ログイン不要）\n${quickAssignUrl}`,
                        `\n▼ 別日程・別プールを提案する（ログイン不要）\n${quickProposeUrl}`,
                        `\n▼ マイ通知・案件ボード（ログイン不要）\n${boardUrl}`,
                    ].filter(Boolean)

                    const noticeParts: string[] = []
                    if (flexDetect.badgeLabel) {
                        noticeParts.push(
                            `🚗 <b>${escapeHtml(flexDetect.badgeLabel)}</b>：対応可能な別プールを指定してアサイン・提案いただくことも可能です。`
                        )
                    }
                    if (scarceDetect.reason) {
                        noticeParts.push(`📅 ${escapeHtml(scarceDetect.reason)}`)
                    }

                    const html = buildHtmlEmailShell({
                        accentColor: '#0284C7',
                        badgeText: params.isAdminCuratedLocation
                            ? 'NEW CASE ｜ 本部選定プール確認済'
                            : 'NEW CASE ｜ 新規募集案件',
                        heading: `新規レッスン案件（${areaLabel}）`,
                        subheading: `${locationHeaderLabel}：${candidateInlineLabel}`,
                        coachName,
                        introHtml:
                            '<p style="margin:0;">稼働エリア・実績に合致する新規案件のご案内です。ポータルへのログイン不要で、下のボタンから即アサインまたは別日程提案が行えます。</p>',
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
                                label: '✅ 希望日時・選定プールで即アサイン（ログイン不要）',
                                url: quickAssignUrl,
                                primary: true,
                                color: '#0284C7',
                            },
                            {
                                label: '📅 別日程・別プールを提案する（ログイン不要）',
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
                        badgeLabel: params.isAdminCuratedLocation
                            ? 'NEW CASE ｜ 本部選定プール確認済'
                            : 'NEW CASE ｜ 新規募集案件',
                        title: `新規案件（${areaLabel}）`,
                        subtitle: `${displayCustomerName} ｜ ${genderLabel}・${ageGradeLabel}`,
                        rows,
                        noteText:
                            'ログイン不要でそのまま即アサイン確定または別日程提案が行えます。',
                        buttons: [
                            {
                                kind: 'uri',
                                label: '✅ 希望日時・プールで即アサイン',
                                uri: quickAssignUrl,
                                primary: true,
                            },
                            {
                                kind: 'uri',
                                label: '📅 別日程・別プールを提案する',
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
            quickAssignUrl,
            quickProposeUrl,
        },
        channels,
        quickUrl: quickAssignUrl,
    })

    return {
        notificationId,
        gchatSent: channels.gchat === 'sent',
        emailSent: channels.email === 'sent',
        lineSent: channels.line === 'sent',
    }
}
