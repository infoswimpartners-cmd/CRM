import { isUndecidedDateTime } from '@/lib/trial-form-utils'
import { hasFemaleOrNominationRequest } from '@/lib/trial-booking-gchat-card'
import {
    buildConfirmedDateTime,
    isNinetyMinuteLead,
    parseLeadDateTime,
    type LessonDurationMinutes,
} from '@/lib/lead-datetime'

/**
 * 体験レッスン日程逆提案・先行担当日程相談ドメインロジック
 * - 希望日程が少ない／未定の案件の自動検知
 * - 先行担当決定・日程相談モード（status = '日程相談中'）の判定・承認要否判定
 * - 品質担保のためのコーチ定型タグ定義
 * - 提案枠の時刻・有効期限算出
 * - 顧客画面向けの同一日時・会場グルーピング
 * - 定期バッチ・自動化設定のパース
 */

/** 先行コーチアサイン（日時確定・決済前の日程相談フェーズ）を表す leads.status 値 */
export const LEAD_CONSULTATION_STATUS = '日程相談中' as const

function isSingleDatetimeUndecidedOrEmpty(dtStr: string | null | undefined): boolean {
    if (!dtStr) return true
    const trimmed = dtStr.trim()
    if (!trimmed) return true
    if (isUndecidedDateTime(trimmed)) return true
    return trimmed.includes('未定') || trimmed.includes('相談')
}

/**
 * 希望日時（datetime1..3）に具体的な希望日時が1件も存在しない（日程未定・相談希望または未入力）案件か判定する
 */
export function isUndecidedScheduleLead(lead: {
    datetime1?: string | null
    datetime2?: string | null
    datetime3?: string | null
}): boolean {
    return (
        isSingleDatetimeUndecidedOrEmpty(lead.datetime1) &&
        isSingleDatetimeUndecidedOrEmpty(lead.datetime2) &&
        isSingleDatetimeUndecidedOrEmpty(lead.datetime3)
    )
}

/**
 * コーチが「日程相談中」の先行担当を引き受ける際に事務局承認を必須とするか判定する
 * （女性コーチ希望・特定コーチ指名が含まれる案件のみ true）
 */
export function requiresConsultationAdminApproval(lead: Record<string, any>): boolean {
    if (!lead) return false
    return (
        hasFemaleOrNominationRequest(lead.notes) ||
        hasFemaleOrNominationRequest(lead.concern) ||
        hasFemaleOrNominationRequest(lead.skill_level)
    )
}

export type LeadProposalStatus =
    | 'none'
    | 'collecting'
    | 'dispatching'
    | 'pending_admin'
    | 'sent_to_customer'
    | 'customer_reproposed'
    | 'confirmed'
    | 'escalated'

export type LeadProposalMode = 'standard' | 'open_broadcast'

export type CoachGender = 'male' | 'female'

/** 全コーチ一斉募集フローのデフォルト待機時間（時間）：2日間 */
export const OPEN_BROADCAST_DEFAULT_WAIT_HOURS = 48
/** 全コーチ一斉募集フローの即自動送信しきい値（件） */
export const OPEN_BROADCAST_DEFAULT_THRESHOLD = 3
/** 全コーチ一斉募集フローの提案枠デフォルト仮押さえTTL（時間）：待機48h＋回答余裕48h */
export const OPEN_BROADCAST_DEFAULT_TTL_HOURS = 96

/**
 * コーチの性別入力文字列を正規化する（'male' / 'female' / null）
 */
export function normalizeCoachGender(raw: string | null | undefined): CoachGender | null {
    if (!raw) return null
    const cleaned = raw.trim().toLowerCase()
    if (cleaned === 'male' || cleaned === '男' || cleaned === '男性') return 'male'
    if (cleaned === 'female' || cleaned === '女' || cleaned === '女性') return 'female'
    return null
}

/**
 * コーチ性別を顧客向けの表示ラベルへ変換する
 */
export function formatCoachGenderLabel(gender: CoachGender | null | undefined): string {
    if (gender === 'male') return '男性コーチ'
    if (gender === 'female') return '女性コーチ'
    return '担当コーチ'
}

/**
 * 希望日程がない（未定・または3枠すべて空/未定）リードかどうかを判定する
 */
export function isNoScheduleLead(lead: {
    datetime1?: string | null
    datetime2?: string | null
    datetime3?: string | null
}): boolean {
    const dt1 = (lead.datetime1 || '').trim()
    const dt2 = (lead.datetime2 || '').trim()
    const dt3 = (lead.datetime3 || '').trim()

    if (isUndecidedDateTime(dt1)) return true

    const validDates = [dt1, dt2, dt3].filter((v) => v.length > 0 && !isUndecidedDateTime(v))
    return validDates.length === 0
}

export type ProposalSlotStatus =
    | 'pending_admin'
    | 'open'
    | 'accepted'
    | 'closed'
    | 'withdrawn'
    | 'declined_by_customer'
    | 'expired'

/** 品質事故防止のため、コーチが選べる定型補足タグ（自由記述は廃止） */
export const PROPOSAL_PRESET_TAGS = [
    { id: 'indoor_heated', label: '屋内温水プール' },
    { id: 'station_near', label: '駅から徒歩圏内' },
    { id: 'parking_available', label: '駐車場あり' },
    { id: 'kids_friendly', label: 'お子様向けコースあり' },
    { id: 'beginner_friendly', label: '初心者も安心の環境' },
    { id: 'time_flexible', label: '開始時間の前後相談可' },
] as const

export type ProposalPresetTagId = (typeof PROPOSAL_PRESET_TAGS)[number]['id']

const VALID_PRESET_TAG_IDS = new Set<string>(PROPOSAL_PRESET_TAGS.map((t) => t.id))
const PRESET_TAG_LABEL_MAP = new Map<string, string>(
    PROPOSAL_PRESET_TAGS.map((t) => [t.id, t.label])
)

/**
 * 定型タグID配列をホワイトリストでサニタイズする
 */
export function sanitizeProposalPresetTags(rawTags: unknown): ProposalPresetTagId[] {
    if (!Array.isArray(rawTags)) return []
    const unique: ProposalPresetTagId[] = []
    for (const item of rawTags) {
        if (typeof item === 'string' && VALID_PRESET_TAG_IDS.has(item)) {
            const typed = item as ProposalPresetTagId
            if (!unique.includes(typed)) {
                unique.push(typed)
            }
        }
    }
    return unique
}

/**
 * 定型タグID配列を顧客表示用ラベル配列に変換する
 */
export function formatProposalPresetTagLabels(tags: string[] | null | undefined): string[] {
    if (!Array.isArray(tags)) return []
    return tags
        .map((id) => PRESET_TAG_LABEL_MAP.get(id))
        .filter((label): label is string => Boolean(label))
}

export interface ScarceScheduleDetection {
    /** 日程提案を積極推奨すべき案件か */
    isScarce: boolean
    /** 日程未定（相談して決めたい）か */
    isUndecided: boolean
    /** 有効な希望日時数（0〜3） */
    validDateCount: number
    /** すべての希望日が過去または48時間以内か */
    allDatesTooSoonOrPast: boolean
    /** 画面・通知用バッジ文言 */
    badgeLabel: string | null
    /** 検知理由 */
    reason: string | null
}

/**
 * 申込情報（リード）の希望日程が少なく調整が難しい案件かを自動検知する
 */
export function detectScarceScheduleLead(
    lead: {
        datetime1?: string | null
        datetime2?: string | null
        datetime3?: string | null
        available_times?: string | null
    },
    nowDate: Date = new Date()
): ScarceScheduleDetection {
    const dt1 = (lead.datetime1 || '').trim()
    const dt2 = (lead.datetime2 || '').trim()
    const dt3 = (lead.datetime3 || '').trim()

    const isUndecided = isUndecidedDateTime(dt1)
    if (isUndecided) {
        return {
            isScarce: true,
            isUndecided: true,
            validDateCount: 0,
            allDatesTooSoonOrPast: false,
            badgeLabel: '日程未定・日程提案OK',
            reason: 'お客様が「日程未定（相談して決めたい）」で申込されています',
        }
    }

    const candidates = [dt1, dt2, dt3].filter((v) => v.length > 0 && !isUndecidedDateTime(v))
    const validDateCount = candidates.length

    const thresholdMs = nowDate.getTime() + 48 * 60 * 60 * 1000
    let parsedDateCount = 0
    let futureEnoughCount = 0

    for (const raw of candidates) {
        const parsed = parseLeadDateTime(raw)
        if (parsed?.dateStr) {
            parsedDateCount++
            const startMin = parsed.startMinutes ?? 10 * 60
            const hh = String(Math.floor(startMin / 60)).padStart(2, '0')
            const mm = String(startMin % 60).padStart(2, '0')
            const ts = new Date(`${parsed.dateStr}T${hh}:${mm}:00+09:00`).getTime()
            if (!isNaN(ts) && ts > thresholdMs) {
                futureEnoughCount++
            }
        }
    }

    const allDatesTooSoonOrPast = parsedDateCount > 0 && futureEnoughCount === 0

    if (validDateCount === 0) {
        return {
            isScarce: true,
            isUndecided: false,
            validDateCount: 0,
            allDatesTooSoonOrPast: false,
            badgeLabel: '希望日未入力・日程提案OK',
            reason: '希望日時が未入力のため、対応可能な日時を提案できます',
        }
    }

    if (validDateCount === 1) {
        return {
            isScarce: true,
            isUndecided: false,
            validDateCount: 1,
            allDatesTooSoonOrPast,
            badgeLabel: '希望日1件のみ・別日程提案OK',
            reason: 'お客様の希望日が1件のみのため、ご都合が合わない場合は別日程を提案できます',
        }
    }

    if (allDatesTooSoonOrPast) {
        return {
            isScarce: true,
            isUndecided: false,
            validDateCount,
            allDatesTooSoonOrPast: true,
            badgeLabel: '希望日直近・別日程提案OK',
            reason: '希望日時が直近または過去のため、別日程のご提案を推奨します',
        }
    }

    return {
        isScarce: false,
        isUndecided: false,
        validDateCount,
        allDatesTooSoonOrPast: false,
        badgeLabel: null,
        reason: null,
    }
}

/**
 * コーチ案件通知（Google Chat）に添える日程逆提案の案内テキスト
 */
export function formatScarceScheduleChatNotice(
    lead: Parameters<typeof detectScarceScheduleLead>[0],
    quickProposeUrl?: string | null
): string {
    const detection = detectScarceScheduleLead(lead)
    const proposeLinkLine = quickProposeUrl
        ? `\n📅 *別日程を提案する（ログイン不要・10秒入力）*\n${quickProposeUrl}`
        : ''

    if (detection.isScarce) {
        return `\n\n📅 *【${detection.badgeLabel}】* ${detection.reason}。ご希望日に合わない場合でも、対応可能な日時を下記からご提案いただけます。${proposeLinkLine}`
    }

    return quickProposeUrl
        ? `\n\n📅 希望日時が合わない場合は、対応可能な別日程をこちらから提案できます：\n${quickProposeUrl}`
        : ''
}

export interface LeadProposalAutomationSettings {
    /** コーチ提案を事務局承認なしで自動集約送信するか（安全デフォルト: false = 管理者1タップ承認制） */
    autoSendEnabled: boolean
    /** 自動送信モード時の複数コーチ集約待ち時間（分） */
    batchDelayMinutes: number
    /** 提案枠の仮押さえ有効期限（時間） */
    ttlHours: number
    /** 未回答・LINE未返信顧客へのリマインド送信経過時間（時間） */
    reminderHours: number
    /** 募集開始後に提案・アサイン0件で管理者へエスカレーションする経過時間（時間） */
    noOfferEscalateHours: number
}

export const DEFAULT_PROPOSAL_AUTOMATION_SETTINGS: LeadProposalAutomationSettings = {
    autoSendEnabled: false,
    batchDelayMinutes: 15,
    ttlHours: 36,
    reminderHours: 24,
    noOfferEscalateHours: 24,
}

function parsePositiveInt(val: string | null | undefined, fallback: number, min: number, max: number): number {
    if (!val) return fallback
    const n = parseInt(val.trim(), 10)
    if (!Number.isFinite(n)) return fallback
    return Math.min(max, Math.max(min, n))
}

/**
 * app_configs 行一覧から日程逆提案の自動化設定を安全にパースする
 */
export function parseProposalAutomationSettings(
    rows: Array<{ key: string; value: string | null }> | null | undefined
): LeadProposalAutomationSettings {
    const map = new Map<string, string | null>()
    for (const row of rows || []) {
        map.set(row.key, row.value)
    }

    return {
        autoSendEnabled: map.get('lead_proposal_auto_send_enabled') === 'true',
        batchDelayMinutes: parsePositiveInt(
            map.get('lead_proposal_batch_delay_minutes'),
            DEFAULT_PROPOSAL_AUTOMATION_SETTINGS.batchDelayMinutes,
            1,
            180
        ),
        ttlHours: parsePositiveInt(
            map.get('lead_proposal_ttl_hours'),
            DEFAULT_PROPOSAL_AUTOMATION_SETTINGS.ttlHours,
            6,
            120
        ),
        reminderHours: parsePositiveInt(
            map.get('lead_proposal_reminder_hours'),
            DEFAULT_PROPOSAL_AUTOMATION_SETTINGS.reminderHours,
            6,
            72
        ),
        noOfferEscalateHours: parsePositiveInt(
            map.get('lead_proposal_no_offer_escalate_hours'),
            DEFAULT_PROPOSAL_AUTOMATION_SETTINGS.noOfferEscalateHours,
            6,
            72
        ),
    }
}

export interface BuildProposalSlotInput {
    /** YYYY-MM-DD (JST) */
    dateStr: string
    startHour: number
    startMinute: number
    /** 単発60分 or 90分（2人目個別時は内部で120分枠を確保） */
    baseDurationMinutes: LessonDurationMinutes
    hasSecondStudent: boolean
    splitIndividual: boolean
    ttlHours?: number
    /** 最低限確保したい仮押さえ有効期限ISO（全コーチ募集の待機48h中の失効防止用） */
    minExpiresAtIso?: string | null
    nowDate?: Date
}

export interface BuiltProposalSlotTimes {
    startTimeIso: string
    endTimeIso: string
    durationMinutes: 60 | 90 | 120
    formattedDatetime: string
    expiresAtIso: string
}

/**
 * コーチの提案入力（日付・開始時刻・所要時間・2人目有無）から
 * DB保存用の UTC ISO時刻、既存互換の日時ラベル、安全な有効期限を算出する
 */
export function buildProposalSlotTimes(input: BuildProposalSlotInput): BuiltProposalSlotTimes {
    const trimmedDate = (input.dateStr || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
        throw new Error('日付は YYYY-MM-DD 形式で指定してください')
    }

    if (
        !Number.isInteger(input.startHour) ||
        input.startHour < 6 ||
        input.startHour > 22 ||
        !Number.isInteger(input.startMinute) ||
        input.startMinute < 0 ||
        input.startMinute > 55
    ) {
        throw new Error('開始時刻が有効な範囲外です')
    }

    const hh = String(input.startHour).padStart(2, '0')
    const mm = String(input.startMinute).padStart(2, '0')
    const startDate = new Date(`${trimmedDate}T${hh}:${mm}:00+09:00`)
    if (isNaN(startDate.getTime())) {
        throw new Error('無効な日時が指定されました')
    }

    const now = input.nowDate || new Date()
    if (startDate.getTime() <= now.getTime() + 60 * 60 * 1000) {
        throw new Error('レッスン開始時刻は現在から1時間以上先の日時を指定してください')
    }

    const isSplitTwoHours = input.hasSecondStudent && input.splitIndividual
    const durationMinutes: 60 | 90 | 120 = isSplitTwoHours
        ? 120
        : input.baseDurationMinutes === 90
          ? 90
          : 60

    const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000)

    // 既存 parseConfirmedDateTime / createTrialScheduleForLead と互換の表記を生成
    // 2人目1時間ずつ（splitIndividual）の場合は 1人目開始時刻基準の60分表記または2時間表記に整合
    const formattedDatetime = isSplitTwoHours
        ? `${trimmedDate} ${hh}:${mm}〜${String(Math.floor((input.startHour * 60 + input.startMinute + 120) / 60)).padStart(2, '0')}:${String((input.startHour * 60 + input.startMinute + 120) % 60).padStart(2, '0')}`
        : buildConfirmedDateTime(trimmedDate, input.startHour, input.startMinute, input.baseDurationMinutes)

    const ttlHours = input.ttlHours ?? DEFAULT_PROPOSAL_AUTOMATION_SETTINGS.ttlHours
    let ttlLimitMs = now.getTime() + ttlHours * 60 * 60 * 1000
    // 待機期間中（例: 全コーチ募集48時間）に仮押さえが失効しないよう下限期限を考慮する
    if (input.minExpiresAtIso) {
        const minTargetMs = new Date(input.minExpiresAtIso).getTime()
        if (!isNaN(minTargetMs)) {
            ttlLimitMs = Math.max(ttlLimitMs, minTargetMs)
        }
    }
    // 実施24時間前を上限とする（直近枠の場合は実施2時間前まで確保）
    const beforeLesson24hMs = startDate.getTime() - 24 * 60 * 60 * 1000
    const beforeLesson2hMs = startDate.getTime() - 2 * 60 * 60 * 1000
    const minExpiryMs = now.getTime() + 2 * 60 * 60 * 1000

    let expiresMs = Math.min(ttlLimitMs, beforeLesson24hMs)
    if (expiresMs < minExpiryMs) {
        expiresMs = Math.min(ttlLimitMs, Math.max(beforeLesson2hMs, minExpiryMs))
    }
    // 絶対に開始時刻を超えない（開始30分前を最終上限）
    expiresMs = Math.min(expiresMs, startDate.getTime() - 30 * 60 * 1000)

    return {
        startTimeIso: startDate.toISOString(),
        endTimeIso: endDate.toISOString(),
        durationMinutes,
        formattedDatetime,
        expiresAtIso: new Date(expiresMs).toISOString(),
    }
}

/**
 * リード備考等から体験レッスン基本時間（60分 or 90分）を解決する
 */
export function resolveLeadBaseDuration(notes: string | null | undefined): LessonDurationMinutes {
    return isNinetyMinuteLead(notes) ? 90 : 60
}

export interface CustomerVisibleProposalSlot {
    /** 代表となる proposal ID（確定時に送信するID） */
    proposalId: string
    /** 同一日時・同一会場で統合された候補ID一覧 */
    mergedProposalIds: string[]
    startTime: string
    endTime: string
    durationMinutes: number
    formattedDatetime: string
    /** 顧客向けの見やすい日本語日時ラベル（例: 12月28日(月) 16:00〜17:00） */
    displayDateLabel: string
    displayTimeRange: string
    location: string
    isLocationProposal: boolean
    locationProposalNote: string | null
    splitIndividual: boolean
    presetTagLabels: string[]
    /** コーチ性別（顧客画面へはコーチ名を出さず性別のみ明記・選択可能にする） */
    coachGender: CoachGender | null
    coachGenderLabel: string
    expiresAt: string
    expiresAtLabel: string
}

/**
 * ISO文字列を JST の「M月D日(曜)」と「HH:MM〜HH:MM」へ整形する
 */
export function formatProposalSlotForJapaneseDisplay(
    startIso: string,
    endIso: string
): { displayDateLabel: string; displayTimeRange: string; fullLabel: string } {
    const start = new Date(startIso)
    const end = new Date(endIso)
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return { displayDateLabel: '', displayTimeRange: '', fullLabel: '' }
    }

    const displayDateLabel = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        month: 'numeric',
        day: 'numeric',
        weekday: 'short',
    }).format(start)

    const timeFmt = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    })

    const displayTimeRange = `${timeFmt.format(start)}〜${timeFmt.format(end)}`
    return {
        displayDateLabel,
        displayTimeRange,
        fullLabel: `${displayDateLabel} ${displayTimeRange}`,
    }
}

/**
 * 回答期限ISO文字列を JST 表示（例: 12月23日(水) 18:00まで）へ整形する
 */
export function formatProposalDeadlineJst(expiresAtIso: string): string {
    const d = new Date(expiresAtIso)
    if (isNaN(d.getTime())) return ''
    const datePart = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        month: 'numeric',
        day: 'numeric',
        weekday: 'short',
    }).format(d)
    const timePart = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(d)
    return `${datePart} ${timePart}まで`
}

function normalizeLocationForGrouping(location: string): string {
    return location.replace(/[\s　]+/g, '').trim().toLowerCase()
}

/**
 * 複数コーチから提案された候補枠を、顧客画面で迷わないように
 * 「日時昇順」かつ「同一日時・同一会場は1枠へ統合（スコア上位優先）」して返す
 */
export function groupProposalsForCustomer(
    proposals: Array<{
        id: string
        coach_id: string
        coach_gender?: string | null
        start_time: string
        end_time: string
        duration_minutes: number
        formatted_datetime: string
        location: string
        is_location_proposal?: boolean | null
        location_proposal_note?: string | null
        split_individual?: boolean | null
        preset_tags?: string[] | null
        expires_at: string
        coachScore?: number
    }>,
    nowDate: Date = new Date()
): CustomerVisibleProposalSlot[] {
    const nowMs = nowDate.getTime()
    const valid = proposals.filter((p) => {
        const expMs = new Date(p.expires_at).getTime()
        const startMs = new Date(p.start_time).getTime()
        return !isNaN(expMs) && !isNaN(startMs) && expMs > nowMs && startMs > nowMs
    })

    // まず開始時刻昇順、同時刻ならコーチ適合スコア降順で並べる
    const sorted = [...valid].sort((a, b) => {
        const startDiff = new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
        if (startDiff !== 0) return startDiff
        return (b.coachScore ?? 0) - (a.coachScore ?? 0)
    })

    const groupedMap = new Map<string, CustomerVisibleProposalSlot>()

    for (const item of sorted) {
        const startMs = new Date(item.start_time).getTime()
        const endMs = new Date(item.end_time).getTime()
        const normalizedGender = normalizeCoachGender(item.coach_gender)
        const genderKey = normalizedGender || 'unknown'
        // 同一日時・同一会場でも男性コーチと女性コーチは別選択肢として保持する
        const key = `${startMs}|${endMs}|${normalizeLocationForGrouping(item.location)}|${genderKey}`
        const existing = groupedMap.get(key)
        const tagLabels = formatProposalPresetTagLabels(item.preset_tags)

        if (existing) {
            existing.mergedProposalIds.push(item.id)
            for (const lbl of tagLabels) {
                if (!existing.presetTagLabels.includes(lbl)) {
                    existing.presetTagLabels.push(lbl)
                }
            }
            // より長い有効期限を表示
            if (new Date(item.expires_at).getTime() > new Date(existing.expiresAt).getTime()) {
                existing.expiresAt = item.expires_at
                existing.expiresAtLabel = formatProposalDeadlineJst(item.expires_at)
            }
            continue
        }

        const display = formatProposalSlotForJapaneseDisplay(item.start_time, item.end_time)
        groupedMap.set(key, {
            proposalId: item.id,
            mergedProposalIds: [item.id],
            startTime: item.start_time,
            endTime: item.end_time,
            durationMinutes: item.duration_minutes,
            formattedDatetime: item.formatted_datetime,
            displayDateLabel: display.displayDateLabel,
            displayTimeRange: display.displayTimeRange,
            location: item.location,
            isLocationProposal: Boolean(item.is_location_proposal),
            locationProposalNote: item.location_proposal_note?.trim() || null,
            splitIndividual: item.split_individual !== false,
            presetTagLabels: tagLabels,
            coachGender: normalizedGender,
            coachGenderLabel: formatCoachGenderLabel(normalizedGender),
            expiresAt: item.expires_at,
            expiresAtLabel: formatProposalDeadlineJst(item.expires_at),
        })
    }

    return Array.from(groupedMap.values())
}

/**
 * 顧客名を公開日程選択画面向けに安全な表示名（苗字のみまたは「お客様」）へ整形する
 */
export function formatCustomerFirstDisplayName(rawName: string | null | undefined): string {
    const trimmed = (rawName || '').trim()
    if (!trimmed) return 'お客様'
    const parts = trimmed.split(/[\s　]+/).filter(Boolean)
    return parts[0] || trimmed
}
