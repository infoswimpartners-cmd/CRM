/**
 * iCalendar (RFC 5545) 形式のカレンダーデータ生成ユーティリティ
 * Appleカレンダー / Googleカレンダー / Outlook 等すべての主要カレンダーアプリに対応
 */

export interface IcsEventItem {
    id: string
    summary: string
    description?: string | null
    location?: string | null
    startTime: string | Date
    endTime: string | Date
    url?: string
    updatedAt?: string | Date | null
    status?: 'CONFIRMED' | 'CANCELLED' | 'TENTATIVE'
    sequence?: number
}

export interface BuildSingleEventIcsOptions {
    calendarName?: string
    method?: 'PUBLISH' | 'REQUEST' | 'CANCEL'
    status?: 'CONFIRMED' | 'CANCELLED' | 'TENTATIVE'
    sequence?: number
}

/**
 * ISO文字列やDateをRFC 5545 UTC日時フォーマット (YYYYMMDDTHHMMSSZ) に変換
 */
function formatIcsDateUtc(dateInput: string | Date): string {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput
    if (isNaN(d.getTime())) {
        return formatIcsDateUtc(new Date())
    }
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

/**
 * RFC 5545準拠のテキストエスケープ
 */
function escapeIcsText(text: string): string {
    return text
        .replace(/\\/g, '\\\\')
        .replace(/\r\n/g, '\\n')
        .replace(/\r/g, '\\n')
        .replace(/\n/g, '\\n')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
}

/**
 * RFC 5545準拠の75オクテット行折り返し (UTF-8のマルチバイト文字途中で切れないよう配慮)
 */
function foldIcsLine(line: string): string {
    const encoder = new TextEncoder()
    if (encoder.encode(line).length <= 75) {
        return line
    }

    const result: string[] = []
    let current = ''
    let currentBytes = 0
    const maxBytesFirst = 75
    const maxBytesCont = 74 // 先頭スペース(1バイト)分を引く

    for (const char of line) {
        const charBytes = encoder.encode(char).length
        const limit = result.length === 0 ? maxBytesFirst : maxBytesCont
        if (currentBytes + charBytes > limit) {
            result.push(current)
            current = char
            currentBytes = charBytes
        } else {
            current += char
            currentBytes += charBytes
        }
    }
    if (current) {
        result.push(current)
    }

    return result.join('\r\n ')
}

/**
 * イベント1件分の VEVENT ブロックを生成
 */
function buildVEvent(
    event: IcsEventItem,
    overrides?: { status?: 'CONFIRMED' | 'CANCELLED' | 'TENTATIVE'; sequence?: number }
): string[] {
    const dtStamp = formatIcsDateUtc(event.updatedAt || new Date())
    const dtStart = formatIcsDateUtc(event.startTime)
    const dtEnd = formatIcsDateUtc(event.endTime)
    const resolvedStatus = overrides?.status || event.status || 'CONFIRMED'
    const resolvedSequence =
        overrides?.sequence !== undefined
            ? overrides.sequence
            : event.sequence !== undefined
              ? event.sequence
              : resolvedStatus === 'CANCELLED'
                ? 1
                : 0

    const lines: string[] = [
        'BEGIN:VEVENT',
        foldIcsLine(`UID:${event.id}@swim-partners.com`),
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        `SEQUENCE:${resolvedSequence}`,
        foldIcsLine(`SUMMARY:${escapeIcsText(event.summary)}`),
    ]

    if (event.location && event.location.trim()) {
        lines.push(foldIcsLine(`LOCATION:${escapeIcsText(event.location.trim())}`))
    }

    if (event.description && event.description.trim()) {
        lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(event.description.trim())}`))
    }

    if (event.url) {
        lines.push(foldIcsLine(`URL:${event.url}`))
    }

    lines.push(`STATUS:${resolvedStatus}`)
    lines.push('END:VEVENT')
    return lines
}

/**
 * 複数スケジュールを含む iCalendar フィード全文を生成
 */
export function buildCalendarFeedIcs(
    calendarName: string,
    events: IcsEventItem[],
    options?: {
        method?: 'PUBLISH' | 'REQUEST' | 'CANCEL'
        status?: 'CONFIRMED' | 'CANCELLED' | 'TENTATIVE'
        sequence?: number
    }
): string {
    const method = options?.method || 'PUBLISH'
    const lines: string[] = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Swim Partners//Coach Schedule//JP',
        'CALSCALE:GREGORIAN',
        `METHOD:${method}`,
        foldIcsLine(`X-WR-CALNAME:${escapeIcsText(calendarName)}`),
        'X-WR-TIMEZONE:Asia/Tokyo',
        'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
        'X-PUBLISHED-TTL:PT1H',
    ]

    for (const ev of events) {
        lines.push(
            ...buildVEvent(ev, {
                status: options?.status,
                sequence: options?.sequence,
            })
        )
    }

    lines.push('END:VCALENDAR')
    return lines.join('\r\n') + '\r\n'
}

/**
 * 単一イベントの .ics ファイル文字列を生成
 * method: 'PUBLISH' | 'REQUEST' | 'CANCEL', status: 'CONFIRMED' | 'CANCELLED' に対応
 */
export function buildSingleEventIcs(
    event: IcsEventItem,
    optionsOrMethod?: BuildSingleEventIcsOptions | 'PUBLISH' | 'REQUEST' | 'CANCEL'
): string {
    const opts: BuildSingleEventIcsOptions =
        typeof optionsOrMethod === 'string'
            ? { method: optionsOrMethod }
            : optionsOrMethod || {}

    const method = opts.method || 'PUBLISH'
    const status =
        opts.status ||
        event.status ||
        (method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED')
    const calendarName = opts.calendarName || 'Swim Partners レッスン予定'

    return buildCalendarFeedIcs(calendarName, [event], {
        method,
        status,
        sequence: opts.sequence,
    })
}

/**
 * ブラウザ上で単一イベントの .ics ファイルをダウンロードするヘルパー
 */
export function downloadSingleEventIcs(event: IcsEventItem, filename?: string) {
    if (typeof window === 'undefined') return
    const icsContent = buildSingleEventIcs(event)
    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename || `lesson-${event.id}.ics`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
}
