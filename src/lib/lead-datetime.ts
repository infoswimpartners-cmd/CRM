/**
 * 体験・レッスン案件の日時テキスト解析および選択候補生成ユーティリティ
 */

export type LessonDurationMinutes = 60 | 90

export interface ParsedLeadDateTime {
    /** 正規化された日付文字列 (YYYY-MM-DD)。日付が含まれない場合は null */
    dateStr: string | null
    /** 開始時刻（0時からの経過分数） */
    startMinutes: number | null
    /** 終了時刻（0時からの経過分数） */
    endMinutes: number | null
    /** 終日いつでも調整可・日付のみ・時刻レンジ未指定の場合は true */
    isFullDayOrUnspecified: boolean
    /** 元の入力文字列 */
    rawLabel: string
}

export interface LeadTimeOption {
    /** 選択肢に表示するラベル（例: "10:00〜11:00" / "10:00〜11:30（90分）"） */
    label: string
    /** 確定日時として保存する値（例: "2026-12-06 10:00〜11:00"） */
    value: string
    /** 時間帯部分のみの表示（例: "10:00〜11:00"） */
    timeRangeLabel: string
}

/**
 * 経過分数を HH:MM 形式へ変換する
 */
export function minutesToTime(totalMinutes: number): string {
    const hrs = Math.floor(totalMinutes / 60)
    const mins = totalMinutes % 60
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
}

/**
 * 時刻表記（H:MM / HH:MM）を0時からの経過分数に変換する
 */
function parseTimeToMinutes(hourStr: string, minStr: string): number | null {
    const h = parseInt(hourStr, 10)
    const m = parseInt(minStr, 10)
    if (isNaN(h) || isNaN(m) || h < 0 || h > 24 || m < 0 || m >= 60) {
        return null
    }
    const total = h * 60 + m
    return total <= 24 * 60 ? total : null
}

/**
 * 案件の希望日時文字列（例: "2026-12-06 終日いつでも調整可" / "2026-12-05 土日午後（13:00〜18:00）"）を解析する
 */
export function parseLeadDateTime(dtStr: string | null | undefined): ParsedLeadDateTime | null {
    if (!dtStr) return null
    const trimmed = dtStr.trim()
    if (!trimmed) return null

    // 1. 日付（YYYY-MM-DD / YYYY/MM/DD / YYYY年M月D日）を抽出
    let dateStr: string | null = null
    const dateMatch = trimmed.match(/(\d{4})[\/\-年](\d{1,2})[\/\-月](\d{1,2})/)
    if (dateMatch) {
        const y = dateMatch[1]
        const m = dateMatch[2].padStart(2, '0')
        const d = dateMatch[3].padStart(2, '0')
        dateStr = `${y}-${m}-${d}`
    }

    // 2. 明示的な時刻レンジ（括弧内も含む）を抽出
    let startMinutes: number | null = null
    let endMinutes: number | null = null
    let isFullDayOrUnspecified = false

    const rangeMatch = trimmed.match(/(\d{1,2}):(\d{2})\s*[〜~\-ー]\s*(\d{1,2}):(\d{2})/)
    if (rangeMatch) {
        const s = parseTimeToMinutes(rangeMatch[1], rangeMatch[2])
        const e = parseTimeToMinutes(rangeMatch[3], rangeMatch[4])
        if (s !== null && e !== null && e > s) {
            startMinutes = s
            endMinutes = e
        }
    }

    // 3. 開始時刻のみの指定（例: "2026-11-03 09:00〜" や終了時刻が00:00等の不正範囲のフォールバック）
    if (startMinutes === null) {
        const startOnlyMatch = trimmed.match(/(\d{1,2}):(\d{2})\s*[〜~\-ー]?/)
        if (startOnlyMatch) {
            const s = parseTimeToMinutes(startOnlyMatch[1], startOnlyMatch[2])
            if (s !== null) {
                startMinutes = s
                endMinutes = Math.min(22 * 60, Math.max(s + 90, 21 * 60))
            }
        }
    }

    // 4. 時刻の記載がない場合は時間帯キーワードから範囲を推定する
    if (startMinutes === null || endMinutes === null) {
        if (trimmed.includes('終日') || trimmed.includes('いつでも')) {
            isFullDayOrUnspecified = true
            startMinutes = 8 * 60
            endMinutes = 21 * 60
        } else if (trimmed.includes('午前')) {
            startMinutes = 9 * 60
            endMinutes = 12 * 60
        } else if (trimmed.includes('夕方')) {
            startMinutes = 15 * 60
            endMinutes = 18 * 60
        } else if (trimmed.includes('午後')) {
            startMinutes = 13 * 60
            endMinutes = 18 * 60
        } else if (trimmed.includes('夜間') || trimmed.includes('夜')) {
            startMinutes = 18 * 60
            endMinutes = 21 * 60
        } else {
            // 日付のみなど時刻未指定
            isFullDayOrUnspecified = true
            startMinutes = 8 * 60
            endMinutes = 21 * 60
        }
    }

    return {
        dateStr,
        startMinutes,
        endMinutes,
        isFullDayOrUnspecified,
        rawLabel: trimmed,
    }
}

/**
 * 解析済みの希望日時・所要時間・全時間帯オプションに基づき、10分刻みのレッスン時間候補を生成する
 */
export function generateLeadTimeOptions(
    dtStr: string | null | undefined,
    options?: {
        durationMinutes?: LessonDurationMinutes
        showAllHours?: boolean
        overrideDateStr?: string | null
        stepMinutes?: number
    }
): LeadTimeOption[] {
    const durationMinutes: LessonDurationMinutes = options?.durationMinutes ?? 60
    const stepMinutes = options?.stepMinutes ?? 10
    const parsed = parseLeadDateTime(dtStr)

    const effectiveDate = options?.overrideDateStr?.trim() || parsed?.dateStr || ''
    if (!effectiveDate) {
        return []
    }

    let rangeStart = options?.showAllHours ? 7 * 60 : (parsed?.startMinutes ?? 8 * 60)
    let rangeEnd = options?.showAllHours ? 22 * 60 : (parsed?.endMinutes ?? 21 * 60)

    if (rangeEnd - rangeStart < durationMinutes) {
        rangeEnd = Math.min(22 * 60, rangeStart + durationMinutes)
        if (rangeEnd - rangeStart < durationMinutes) {
            rangeStart = Math.max(0, rangeEnd - durationMinutes)
        }
    }

    const durationSuffix = durationMinutes === 90 ? '（90分）' : ''
    const results: LeadTimeOption[] = []

    for (let current = rangeStart; current + durationMinutes <= rangeEnd; current += stepMinutes) {
        const startLabel = minutesToTime(current)
        const endLabel = minutesToTime(current + durationMinutes)
        const timeRangeLabel = `${startLabel}〜${endLabel}`
        const label = `${timeRangeLabel}${durationSuffix}`
        const value = `${effectiveDate} ${timeRangeLabel}${durationSuffix}`
        results.push({
            label,
            value,
            timeRangeLabel,
        })
    }

    return results
}

/**
 * 希望日選択ドロップダウン用の表示ラベルを整形する
 */
export function formatLeadDateLabel(dtStr: string | null | undefined): string {
    if (!dtStr) return '未設定'
    const parsed = parseLeadDateTime(dtStr)
    if (!parsed) return dtStr

    if (!parsed.dateStr) {
        return parsed.rawLabel
    }

    const rest = parsed.rawLabel
        .replace(/(\d{4})[\/\-年](\d{1,2})[\/\-月](\d{1,2})日?/, '')
        .trim()

    if (!rest) {
        return parsed.dateStr
    }

    // 括弧で既に囲まれた時間帯等を含む場合は見やすく整形
    if (/^\d{1,2}:\d{2}\s*[〜~\-ー]\s*\d{1,2}:\d{2}$/.test(rest)) {
        return `${parsed.dateStr} (${rest})`
    }

    return `${parsed.dateStr}（${rest}）`
}

/**
 * 確定日時に「日付（YYYY-MM-DD / YYYY/MM/DD）」と「開始〜終了時刻（HH:MM〜HH:MM）」の両方が含まれるか判定する
 */
export function hasConfirmedTimeRange(dateTimeStr: string | null | undefined): boolean {
    if (!dateTimeStr) return false
    const hasDate = /\d{4}[\/\-年]\d{1,2}[\/\-月]\d{1,2}/.test(dateTimeStr)
    const hasRange = /\d{1,2}:\d{2}\s*[〜~\-ー]\s*\d{1,2}:\d{2}/.test(dateTimeStr)
    return hasDate && hasRange
}

export const NINETY_MIN_TAG = '【90分体験希望】'

/**
 * 備考テキストから90分体験希望案件かどうかを判定する
 */
export function isNinetyMinuteLead(notes: string | null | undefined): boolean {
    return Boolean(notes && notes.includes('90分'))
}

/**
 * 所要時間（60分 / 90分）に応じて備考欄へ90分体験希望タグを付与または除去する
 */
export function applyLeadDurationTag(
    notes: string | null | undefined,
    durationMinutes: LessonDurationMinutes
): string | null {
    const trimmed = (notes || '').trim()

    if (durationMinutes === 90) {
        if (trimmed.includes('90分')) {
            return trimmed
        }
        return trimmed ? `${NINETY_MIN_TAG}\n${trimmed}` : NINETY_MIN_TAG
    }

    if (!trimmed) {
        return null
    }

    const cleaned = trimmed
        .replace(new RegExp(`${NINETY_MIN_TAG}\\n?`, 'g'), '')
        .trim()
    return cleaned || null
}

/** 開始時刻選択用の「時」候補（07時〜22時） */
export const START_HOUR_OPTIONS: number[] = Array.from({ length: 16 }, (_, i) => i + 7)

/** 開始時刻選択用の「分」候補（5分刻み） */
export const START_MINUTE_OPTIONS: number[] = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]

/**
 * 希望日時文字列から開始時刻（時・分）の初期値を算出する
 */
export function getInitialStartTime(dtStr: string | null | undefined): { hour: number; minute: number } {
    const parsed = parseLeadDateTime(dtStr)
    if (!parsed || parsed.isFullDayOrUnspecified || parsed.startMinutes === null) {
        return { hour: 10, minute: 0 }
    }

    const rawHour = Math.floor(parsed.startMinutes / 60)
    const hour = Math.min(22, Math.max(7, rawHour))
    const minute = Math.floor((parsed.startMinutes % 60) / 5) * 5
    return { hour, minute }
}

/**
 * 日付・開始時刻（時・分）・所要時間から確定日時文字列を組み立てる
 */
export function buildConfirmedDateTime(
    dateStr: string,
    startHour: number,
    startMinute: number,
    durationMinutes: LessonDurationMinutes
): string {
    const trimmedDate = dateStr.trim()
    if (!trimmedDate) {
        return ''
    }

    const startTotal = startHour * 60 + startMinute
    const endTotal = startTotal + durationMinutes
    const timeRange = `${minutesToTime(startTotal)}〜${minutesToTime(endTotal)}`

    return durationMinutes === 90
        ? `${trimmedDate} ${timeRange}（90分）`
        : `${trimmedDate} ${timeRange}`
}

/**
 * 選択中の時間枠がお客様の希望時間帯の範囲外かどうかを判定する
 */
export function isOutsideRequestedRange(
    dtStr: string | null | undefined,
    startHour: number,
    startMinute: number,
    durationMinutes: LessonDurationMinutes
): boolean {
    const parsed = parseLeadDateTime(dtStr)
    if (!parsed || parsed.isFullDayOrUnspecified || parsed.startMinutes === null || parsed.endMinutes === null) {
        return false
    }

    const startTotal = startHour * 60 + startMinute
    const endTotal = startTotal + durationMinutes
    return startTotal < parsed.startMinutes || endTotal > parsed.endMinutes
}
