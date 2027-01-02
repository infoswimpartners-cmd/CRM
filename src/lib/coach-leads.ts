import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { evaluateLeadMatchForCoach } from '@/lib/coach-matching'
import {
    detectFlexibleLocationLead,
    parseCandidateLocations,
    isPlaceholderLocation,
    type FlexibleLocationDetection,
} from '@/lib/lead-location-proposal'
import {
    LEAD_CONSULTATION_STATUS,
    detectScarceScheduleLead,
    isUndecidedScheduleLead,
    normalizeCoachGender,
    requiresConsultationAdminApproval,
    type CoachGender,
    type ScarceScheduleDetection,
} from '@/lib/lead-schedule-proposal'
import { isNinetyMinuteLead, parseLeadDateTime } from '@/lib/lead-datetime'

/** リード項目表示設定の値 */
export type LeadDisplaySettingValue = 'show' | 'mask' | 'hide'

/** コーチ向けリード項目表示設定 */
export interface LeadDisplaySettings {
    name: LeadDisplaySettingValue
    full_name_kana: LeadDisplaySettingValue
    gender: LeadDisplaySettingValue
    age: LeadDisplaySettingValue
    email: LeadDisplaySettingValue
    phone: LeadDisplaySettingValue
    area: LeadDisplaySettingValue
    lesson_location: LeadDisplaySettingValue
    frequency: LeadDisplaySettingValue
    available_times: LeadDisplaySettingValue
    skill_level: LeadDisplaySettingValue
    notes: LeadDisplaySettingValue
    datetime: LeadDisplaySettingValue
    second_student: LeadDisplaySettingValue
    [key: string]: LeadDisplaySettingValue
}

/** 既存顧客の最小サマリー（PII を含まない表示用情報のみ） */
export interface ExistingStudentSummary {
    statusLabel: string | null
    studentNumber: string | null
    membershipName: string | null
}

/** コーチ自身が提案中（仮押さえ中）の候補枠サマリー */
export interface CoachActiveProposalSummary {
    id: string
    lead_id: string
    formatted_datetime: string
    location: string
    status: string
    expires_at: string
}

/** 募集中の案件アイテム（サーバー側で表示設定・マスク適用済み） */
export interface CoachOpenLeadItem {
    id: string
    /** 表示設定を適用済みの氏名（hide時は '匿名希望'、mask時は '山*'） */
    name: string
    isNameMasked: boolean
    isNameHidden: boolean
    full_name_kana: string | null
    isKanaMasked: boolean
    gender: string | null
    ageLabel: string | null
    email: string | null
    phone: string | null
    area: string | null
    lesson_location: string | null
    frequency: string | null
    available_times: string | null
    skill_level: string | null
    concern: string | null
    notes: string | null
    datetime1: string | null
    datetime2: string | null
    datetime3: string | null
    isDatetimeMasked: boolean
    isDatetimeHidden: boolean
    isNinetyMinutes: boolean
    isUndecidedSchedule: boolean
    requiresConsultationApproval: boolean
    candidateLocations: string[]
    flexibleLocation: FlexibleLocationDetection
    scarceSchedule: ScarceScheduleDetection
    myActiveProposals: CoachActiveProposalSummary[]
    proposal_mode?: 'standard' | 'open_broadcast'
    proposal_status?: string | null
    proposal_notify_after?: string | null
    proposal_auto_send_threshold?: number | null
    second_student_name: string | null
    isSecondStudentMasked: boolean
    second_student_full_name_kana: string | null
    second_student_gender: string | null
    second_student_ageLabel: string | null
    created_at: string
    status: string | null
    /** 既存顧客判定フラグ（生生徒レコードはクライアントへ渡さない） */
    isExistingCustomer: boolean
    existingStudentSummary?: ExistingStudentSummary
    /** コーチとの適合判定結果 */
    isAreaMatched: boolean
    matchReasons: string[]
    matchScore: number
    hasPastHistoryMatch: boolean
    matchedStations: string[]
    matchedFacilities: string[]
    matchedDays: string[]
}

/** 担当案件に紐づく体験スケジュール枠 */
export interface CoachAssignedScheduleItem {
    id: string
    title: string | null
    start_time: string
    end_time: string | null
    location: string | null
    billing_status: string | null
    is_reported: boolean
    attendance_type: string | null
    student_id: string | null
    price: number | null
}

/** 担当案件の体験料決済ステータス集約値 */
export type AssignedPaymentStatus = 'paid' | 'partial' | 'awaiting_payment' | 'none'

/** 担当確定済み・または担当決定（日程相談中）案件アイテム */
export interface CoachAssignedLeadItem {
    id: string
    name: string
    full_name_kana: string | null
    gender: string | null
    ageLabel: string | null
    area: string | null
    lesson_location: string | null
    confirmed_datetime: string | null
    confirmed_location: string | null
    assigned_at: string | null
    created_at: string
    status: string | null
    isConsultationMode: boolean
    skill_level: string | null
    concern: string | null
    frequency: string | null
    available_times: string | null
    notes: string | null
    second_student_name: string | null
    second_student_gender: string | null
    second_student_ageLabel: string | null
    isLocationProposal: boolean
    proposalNote: string | null
    studentId: string | null
    schedules: CoachAssignedScheduleItem[]
    isAllReported: boolean
    unreportedCount: number
    nextUnreportedScheduleId: string | null
    paymentStatus: AssignedPaymentStatus
    sortTimestamp: number
}

/** DBから取得する leads テーブルの行型 */
interface RawLeadRow {
    id: string
    name: string | null
    full_name_kana?: string | null
    gender?: string | null
    birth_date?: string | null
    email?: string | null
    phone?: string | null
    area?: string | null
    lesson_location?: string | null
    frequency?: string | null
    available_times?: string | null
    skill_level?: string | null
    concern?: string | null
    notes?: string | null
    status?: string | null
    created_at: string
    datetime1?: string | null
    datetime2?: string | null
    datetime3?: string | null
    line_user_id?: string | null
    assigned_coach_id?: string | null
    assigned_at?: string | null
    confirmed_datetime?: string | null
    confirmed_location?: string | null
    proposal_mode?: string | null
    proposal_status?: string | null
    proposal_notify_after?: string | null
    proposal_auto_send_threshold?: number | null
    second_student_name?: string | null
    second_student_full_name_kana?: string | null
    second_student_kana?: string | null
    second_student_gender?: string | null
    second_student_birth_date?: string | null
}

/** コーチ向け案件データ集約レスポンス */
export interface CoachLeadsData {
    openLeads: CoachOpenLeadItem[]
    myAssignedLeads: CoachAssignedLeadItem[]
    matchingCount: number
    pendingAssignedCount: number
    totalOpenCount: number
    totalAssignedCount: number
    hasLocationPreferences: boolean
    hasLineUrl: boolean
    coachGender: CoachGender | null
    displaySettings: LeadDisplaySettings
}

/** 表示設定のデフォルト値（src/actions/leads.ts と統一） */
const DEFAULT_DISPLAY_SETTINGS: LeadDisplaySettings = {
    name: 'mask',
    full_name_kana: 'mask',
    gender: 'show',
    age: 'show',
    email: 'mask',
    phone: 'mask',
    area: 'show',
    lesson_location: 'show',
    frequency: 'show',
    available_times: 'show',
    skill_level: 'show',
    notes: 'show',
    datetime: 'show',
    second_student: 'show',
}

// ------------------------------------------------------------
// サーバー側マスク・整形ユーティリティ
// ------------------------------------------------------------

function calculateAge(birthDateString: string | null | undefined): number | null {
    if (!birthDateString) return null
    const birthDate = new Date(birthDateString)
    if (isNaN(birthDate.getTime())) return null
    const today = new Date()
    let age = today.getFullYear() - birthDate.getFullYear()
    const m = today.getMonth() - birthDate.getMonth()
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
        age--
    }
    return age
}

function formatAgeLabel(birthDateString: string | null | undefined, mode: LeadDisplaySettingValue): string | null {
    if (mode === 'hide') return null
    const age = calculateAge(birthDateString)
    if (age === null) return null
    if (mode === 'mask') {
        return `${Math.floor(age / 10) * 10}代`
    }
    return `${age}歳`
}

function maskName(name: string | null | undefined): string {
    if (!name) return '-'
    const trimmed = name.trim()
    if (trimmed.length === 0) return '-'
    return `${trimmed[0]}*`
}

function maskPhone(phone: string | null | undefined): string {
    if (!phone) return '-'
    const p = phone.trim()
    if (p.length < 8) return '****'
    return `${p.substring(0, 3)}****${p.substring(p.length - 4)}`
}

function maskEmail(email: string | null | undefined): string {
    if (!email) return '-'
    const e = email.trim()
    const parts = e.split('@')
    if (parts.length !== 2) return '****'
    const [local, domain] = parts
    if (local.length <= 2) {
        return `${local[0] || ''}***@${domain}`
    }
    return `${local.substring(0, 2)}***@${domain}`
}

function applyTextSetting(
    rawValue: string | null | undefined,
    mode: LeadDisplaySettingValue,
    maskedFallback = '***'
): string | null {
    if (mode === 'hide') return null
    if (mode === 'mask') return rawValue ? maskedFallback : null
    return rawValue ?? null
}

function normalizeDisplaySetting(val: unknown, fallback: LeadDisplaySettingValue): LeadDisplaySettingValue {
    if (val === 'show' || val === 'mask' || val === 'hide') {
        return val
    }
    return fallback
}

function parseDisplaySettings(rawJson: string | null | undefined): LeadDisplaySettings {
    if (!rawJson) return { ...DEFAULT_DISPLAY_SETTINGS }
    try {
        const parsed = JSON.parse(rawJson) as Record<string, unknown>
        const result: LeadDisplaySettings = { ...DEFAULT_DISPLAY_SETTINGS }
        for (const key of Object.keys(DEFAULT_DISPLAY_SETTINGS)) {
            result[key] = normalizeDisplaySetting(parsed[key], DEFAULT_DISPLAY_SETTINGS[key])
        }
        return result
    } catch {
        return { ...DEFAULT_DISPLAY_SETTINGS }
    }
}

function formatStudentStatusLabel(status: string | null | undefined): string {
    if (status === 'trial_done') return '体験終了'
    if (status === 'active') return '本会員'
    return status || '未設定'
}

interface MinimalStudentRecord {
    id: string
    full_name: string | null
    line_user_id: string | null
    contact_email: string | null
    contact_phone: string | null
    status: string | null
    student_number: string | null
    membership_types: { name: string } | Array<{ name: string }> | null
}

/**
 * リード情報から既存生徒を最小カラムのみで安全に照合する
 */
function matchStudentFromList(
    lead: {
        line_user_id?: string | null
        email?: string | null
        phone?: string | null
        name?: string | null
    },
    students: MinimalStudentRecord[]
): MinimalStudentRecord | null {
    if (students.length === 0) return null

    if (lead.line_user_id) {
        const byLine = students.find((s) => s.line_user_id === lead.line_user_id)
        if (byLine) return byLine
    }

    const emailTrimmed = (lead.email || '').trim().toLowerCase()
    if (emailTrimmed) {
        const byEmail = students.find((s) => (s.contact_email || '').trim().toLowerCase() === emailTrimmed)
        if (byEmail) return byEmail
    }

    const cleanPhone = (lead.phone || '').replace(/[\s\-]/g, '').trim()
    if (cleanPhone) {
        const byPhone = students.find(
            (s) => (s.contact_phone || '').replace(/[\s\-]/g, '').trim() === cleanPhone
        )
        if (byPhone) return byPhone
    }

    const cleanName = (lead.name || '').replace(/[\s　]+/g, '').trim()
    if (cleanName) {
        const byName = students.find(
            (s) => (s.full_name || '').replace(/[\s　]+/g, '').trim() === cleanName
        )
        if (byName) return byName
    }

    return null
}

/**
 * 確定日時文字列からソート用のタイムスタンプ（ミリ秒）を算出する
 */
function resolveConfirmedDateTimestamp(
    confirmedDatetime: string | null | undefined,
    schedules: CoachAssignedScheduleItem[],
    fallbackDateStr: string | null | undefined
): number {
    if (schedules.length > 0 && schedules[0].start_time) {
        const ts = new Date(schedules[0].start_time).getTime()
        if (!isNaN(ts)) return ts
    }

    if (confirmedDatetime) {
        const parsed = parseLeadDateTime(confirmedDatetime)
        if (parsed?.dateStr) {
            const startMin = parsed.startMinutes ?? 10 * 60
            const hh = String(Math.floor(startMin / 60)).padStart(2, '0')
            const mm = String(startMin % 60).padStart(2, '0')
            const ts = new Date(`${parsed.dateStr}T${hh}:${mm}:00+09:00`).getTime()
            if (!isNaN(ts)) return ts
        }
    }

    if (fallbackDateStr) {
        const ts = new Date(fallbackDateStr).getTime()
        if (!isNaN(ts)) return ts
    }

    return Number.MAX_SAFE_INTEGER
}

/**
 * 日時入力を JST（Asia/Tokyo）基準の YYYY-MM-DD 文字列に正規化する
 */
export function toJstDateString(dateInput: string | Date | null | undefined): string {
    if (!dateInput) return ''
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
    if (isNaN(d.getTime())) return ''
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Tokyo',
    }).format(d)
}

/**
 * 氏名比較用に半角・全角スペースを除去して正規化する
 */
export function normalizePersonName(name: string | null | undefined): string {
    if (!name) return ''
    return name.replace(/[\s　]+/g, '').trim()
}

/** 担当案件の報告済み判定に用いるレッスン実績の最小型 */
export interface CoachLessonReportSummary {
    student_id: string | null
    student_name: string | null
    lesson_date: string | null
}

/** 担当案件の報告済み判定パラメータ */
export interface EvaluateAssignedLeadReportedParams {
    lead: {
        id: string
        name: string | null
        second_student_name?: string | null
        assigned_at?: string | null
        created_at: string
    }
    linkedSchedules: CoachAssignedScheduleItem[]
    matchedStudent: Pick<MinimalStudentRecord, 'id' | 'status'> | null
    coachLessons: CoachLessonReportSummary[]
}

/** 担当案件の報告済み判定結果 */
export interface AssignedLeadReportEvaluation {
    isAllReported: boolean
    unreportedCount: number
    nextUnreportedScheduleId: string | null
}

const COMPLETED_STUDENT_STATUSES = new Set(['trial_done', 'active', 'resting', 'withdrawn'])

/**
 * 担当確定案件がすでに実施・報告済みかどうかを判定する
 * 1. 紐付く体験スケジュールが1件以上あり、すべて報告済み（is_reported = true）
 * 2. スケジュール未紐付けや手動報告等で未連携でも、アサイン日以降の lessons 報告実績が一致する
 * 3. スケジュール未紐付けの過去案件で、対象生徒のステータスが完了済み（trial_done 等）になっている
 */
export function evaluateAssignedLeadReported(
    params: EvaluateAssignedLeadReportedParams
): AssignedLeadReportEvaluation {
    const { lead, linkedSchedules, matchedStudent, coachLessons } = params

    const unreportedSchedules = linkedSchedules.filter((s) => !s.is_reported)

    // 1. 紐付く体験スケジュールが全件報告済みの場合は完了扱い
    if (linkedSchedules.length > 0 && unreportedSchedules.length === 0) {
        return {
            isAllReported: true,
            unreportedCount: 0,
            nextUnreportedScheduleId: null,
        }
    }

    // 2. lessons テーブルによる報告実績照合（スケジュール未紐付け・手動報告へのフォールバック）
    const baseDateStr = toJstDateString(lead.assigned_at || lead.created_at)
    const resolvedStudentId =
        linkedSchedules.find((s) => Boolean(s.student_id))?.student_id ??
        matchedStudent?.id ??
        null
    const leadName = normalizePersonName(lead.name)
    const secondName = normalizePersonName(lead.second_student_name)
    const candidateNames = [leadName, secondName].filter(Boolean)

    const matchedLessonsCount = coachLessons.filter((lesson) => {
        const lessonDateStr = toJstDateString(lesson.lesson_date)
        if (!lessonDateStr) return false
        if (baseDateStr && lessonDateStr < baseDateStr) return false

        if (resolvedStudentId && lesson.student_id === resolvedStudentId) {
            return true
        }

        const lessonStudentName = normalizePersonName(lesson.student_name)
        if (!lessonStudentName || candidateNames.length === 0) return false

        return candidateNames.some((target) => {
            if (lessonStudentName === target) return true
            return (
                lessonStudentName.length >= 2 &&
                target.length >= 2 &&
                (lessonStudentName.includes(target) || target.includes(lessonStudentName))
            )
        })
    }).length

    const requiredCount = linkedSchedules.length > 0 ? linkedSchedules.length : 1
    if (matchedLessonsCount >= requiredCount) {
        return {
            isAllReported: true,
            unreportedCount: 0,
            nextUnreportedScheduleId: null,
        }
    }

    // 3. スケジュール未紐付けの過去案件で、対象生徒ステータスが既に体験完了以降の場合
    if (
        linkedSchedules.length === 0 &&
        matchedStudent?.status &&
        COMPLETED_STUDENT_STATUSES.has(matchedStudent.status)
    ) {
        return {
            isAllReported: true,
            unreportedCount: 0,
            nextUnreportedScheduleId: null,
        }
    }

    // 4. 上記以外は未報告（対応中）
    return {
        isAllReported: false,
        unreportedCount: linkedSchedules.length === 0 ? 1 : unreportedSchedules.length,
        nextUnreportedScheduleId: unreportedSchedules[0]?.id ?? null,
    }
}

/**
 * 担当コーチ向けの案件データ（募集中の案件＋担当確定済み案件＋設定状況）をリクエスト単位でキャッシュ取得する。
 * セキュリティ: 呼び出し元で getCachedProfile() により認証済みユーザーID (user.id === coachId) を検証した上で呼び出すこと。
 */
export const getCoachLeadsData = cache(async (coachId: string): Promise<CoachLeadsData> => {
    const supabaseAdmin = createAdminClient()

    // 1. 必要なテーブルデータを並列取得
    const [
        openLeadsRes,
        assignedLeadsRes,
        consultationLeadsRes,
        coachProfileRes,
        configsRes,
        availabilitiesRes,
        pastLessonsRes,
        facilitiesRes,
        assignedSchedulesRes,
        myProposalsRes,
    ] = await Promise.all([
        // 募集中の案件（status = '募集開始' かつ assigned_coach_id IS NULL）
        supabaseAdmin
            .from('leads')
            .select('*')
            .eq('status', '募集開始')
            .is('assigned_coach_id', null)
            .order('created_at', { ascending: false }),
        // 自分の担当確定済み案件（assigned_coach_id = coachId かつ status = '体験確定'）
        supabaseAdmin
            .from('leads')
            .select('*')
            .eq('assigned_coach_id', coachId)
            .eq('status', '体験確定')
            .order('assigned_at', { ascending: false }),
        // 自分の担当先行・日程相談中案件（assigned_coach_id = coachId かつ status = '日程相談中'）
        supabaseAdmin
            .from('leads')
            .select('*')
            .eq('assigned_coach_id', coachId)
            .eq('status', LEAD_CONSULTATION_STATUS)
            .order('assigned_at', { ascending: false }),
        // コーチのエリア設定・LINE URL・性別
        supabaseAdmin
            .from('profiles')
            .select('id, base_area, line_friend_url, gender')
            .eq('id', coachId)
            .maybeSingle(),
        // 表示設定 & コーチ位置設定
        supabaseAdmin
            .from('app_configs')
            .select('key, value')
            .in('key', ['lead_display_settings', `coach_locations:${coachId}`]),
        // コーチの登録稼働枠
        supabaseAdmin
            .from('coach_availabilities')
            .select('day_of_week, time_of_day, area')
            .eq('coach_id', coachId),
        // コーチの過去レッスン実績場所および担当案件の報告済みフォールバック照合用レコード
        supabaseAdmin
            .from('lessons')
            .select('location, student_id, student_name, lesson_date')
            .eq('coach_id', coachId),
        // 施設マスタ（ID→名称解決用）
        supabaseAdmin
            .from('facilities')
            .select('id, name'),
        // コーチに紐づく体験案件スケジュール（notes に '案件ID:' を含むもの）
        supabaseAdmin
            .from('lesson_schedules')
            .select('id, title, start_time, end_time, location, billing_status, is_reported, attendance_type, student_id, price, notes')
            .eq('coach_id', coachId)
            .ilike('notes', '%案件ID:%')
            .order('start_time', { ascending: true }),
        // コーチ自身のアクティブな日程提案枠（テーブル未移行環境でも空配列でフォールバック）
        supabaseAdmin
            .from('lead_schedule_proposals')
            .select('id, lead_id, formatted_datetime, location, status, expires_at')
            .eq('coach_id', coachId)
            .in('status', ['pending_admin', 'open'])
            .gt('expires_at', new Date().toISOString())
            .order('start_time', { ascending: true }),
    ])

    const myActiveProposalsByLead = new Map<string, CoachActiveProposalSummary[]>()
    if (!myProposalsRes.error && Array.isArray(myProposalsRes.data)) {
        for (const p of myProposalsRes.data as CoachActiveProposalSummary[]) {
            const list = myActiveProposalsByLead.get(p.lead_id) || []
            list.push(p)
            myActiveProposalsByLead.set(p.lead_id, list)
        }
    }

    const rawOpenLeads = (openLeadsRes.data || []) as RawLeadRow[]
    const rawAssignedMap = new Map<string, RawLeadRow>()
    for (const row of [
        ...((consultationLeadsRes.data || []) as RawLeadRow[]),
        ...((assignedLeadsRes.data || []) as RawLeadRow[]),
    ]) {
        if (!rawAssignedMap.has(row.id)) {
            rawAssignedMap.set(row.id, row)
        }
    }
    const rawAssignedLeads = Array.from(rawAssignedMap.values())
    const coachProfile = coachProfileRes.data as {
        id: string
        base_area: string | null
        line_friend_url: string | null
        gender?: string | null
    } | null

    // 2. 設定値のパース
    const configsMap = new Map<string, string | null>()
    for (const row of (configsRes.data || []) as Array<{ key: string; value: string | null }>) {
        configsMap.set(row.key, row.value)
    }

    const displaySettings = parseDisplaySettings(configsMap.get('lead_display_settings'))

    let coachStations: string[] = []
    let coachFacilityIds: string[] = []
    let coachCustomLocations: string[] = []
    const rawLocConfig = configsMap.get(`coach_locations:${coachId}`)
    if (rawLocConfig) {
        try {
            const parsedLoc = JSON.parse(rawLocConfig)
            coachStations = Array.isArray(parsedLoc.stations) ? parsedLoc.stations : []
            coachFacilityIds = Array.isArray(parsedLoc.facilityIds) ? parsedLoc.facilityIds : []
            coachCustomLocations = Array.isArray(parsedLoc.customLocations) ? parsedLoc.customLocations : []
        } catch {
            // パース失敗時は空配列を維持
        }
    }

    const facilityNameMap = new Map<string, string>()
    for (const f of (facilitiesRes.data || []) as Array<{ id: string; name: string }>) {
        facilityNameMap.set(f.id, f.name.trim())
    }
    const coachFacilityNames = coachFacilityIds
        .map((id) => facilityNameMap.get(id) || '')
        .filter(Boolean)

    const rawCoachLessons = (pastLessonsRes.data || []) as Array<{
        location: string | null
        student_id: string | null
        student_name: string | null
        lesson_date: string | null
    }>

    const pastLessonLocations = Array.from(
        new Set(
            rawCoachLessons
                .map((l) => (l.location || '').trim())
                .filter((loc) => loc.length > 0 && loc !== 'キャンセル' && loc !== '未定')
        )
    )

    const coachAvailabilities = (availabilitiesRes.data || []) as Array<{
        day_of_week: string
        time_of_day: string | null
        area: string | null
    }>

    const hasLocationPreferences = Boolean(
        coachProfile?.base_area?.trim() ||
            coachStations.length > 0 ||
            coachFacilityNames.length > 0 ||
            coachCustomLocations.length > 0
    )
    const hasLineUrl = Boolean(coachProfile?.line_friend_url?.trim())

    // 3. スケジュールマップの事前構築（1案件に対して最大2行の分割枠を集約）
    const rawSchedules = (assignedSchedulesRes.data || []) as Array<
        CoachAssignedScheduleItem & { notes: string | null }
    >

    // 4. 既存顧客判定およびカルテID解決用の最小生徒レコード取得（該当リードが存在するときのみ）
    let minimalStudents: MinimalStudentRecord[] = []
    const needsStudentLookup = rawOpenLeads.length > 0 || rawAssignedLeads.length > 0
    if (needsStudentLookup) {
        const { data: studentsData } = await supabaseAdmin
            .from('students')
            .select(`
                id,
                full_name,
                line_user_id,
                contact_email,
                contact_phone,
                status,
                student_number,
                membership_types:membership_types!students_membership_type_id_fkey (
                    name
                )
            `)
            .limit(5000)

        minimalStudents = (studentsData || []) as MinimalStudentRecord[]
    }

    // 5. 募集中の案件：マッチング評価＋サーバー側表示設定マスク適用
    const openLeads: CoachOpenLeadItem[] = rawOpenLeads.map((lead) => {
        const evaluation = evaluateLeadMatchForCoach(
            {
                id: lead.id,
                area: lead.area,
                lesson_location: lead.lesson_location,
                notes: lead.notes,
                datetime1: lead.datetime1,
                datetime2: lead.datetime2,
                datetime3: lead.datetime3,
                available_times: lead.available_times,
            },
            {
                coachId,
                baseArea: coachProfile?.base_area ?? null,
                stations: coachStations,
                facilityNames: coachFacilityNames,
                customLocations: coachCustomLocations,
                pastLessonLocations,
                availabilities: coachAvailabilities,
            }
        )

        // 表示設定（lead_display_settings）の読み込み
        const nameMode = displaySettings.name
        const kanaMode = displaySettings.full_name_kana
        const genderMode = displaySettings.gender
        const ageMode = displaySettings.age
        const emailMode = displaySettings.email
        const phoneMode = displaySettings.phone
        const areaMode = displaySettings.area
        const locationMode = displaySettings.lesson_location
        const frequencyMode = displaySettings.frequency
        const availableTimesMode = displaySettings.available_times
        const skillLevelMode = displaySettings.skill_level
        const notesMode = displaySettings.notes
        const datetimeMode = displaySettings.datetime
        const secondStudentMode = displaySettings.second_student

        // サーバー側で既存顧客判定（ブラウザへ生レコードは返さない）
        // 氏名や連絡先がマスク・非表示の場合は会員番号による個人特定を防ぐため studentNumber を null にする
        const shouldHideStudentNumber =
            nameMode !== 'show' || emailMode !== 'show' || phoneMode !== 'show'
        const matchedStudent = matchStudentFromList(lead, minimalStudents)
        let isExistingCustomer = false
        let existingStudentSummary: ExistingStudentSummary | undefined

        if (matchedStudent) {
            const membershipObj = Array.isArray(matchedStudent.membership_types)
                ? matchedStudent.membership_types[0]
                : matchedStudent.membership_types
            const membershipName = membershipObj?.name || null
            const isStatusTrialDoneOrActive =
                matchedStudent.status === 'trial_done' || matchedStudent.status === 'active'
            const hasStudentNumber = Boolean(matchedStudent.student_number?.trim())
            const isNotTrialMembership = membershipName ? !membershipName.includes('体験') : false

            isExistingCustomer = isStatusTrialDoneOrActive || hasStudentNumber || isNotTrialMembership
            if (isExistingCustomer) {
                existingStudentSummary = {
                    statusLabel: formatStudentStatusLabel(matchedStudent.status),
                    studentNumber: shouldHideStudentNumber
                        ? null
                        : matchedStudent.student_number || null,
                    membershipName,
                }
            }
        }

        const isNameHidden = nameMode === 'hide'
        const isNameMasked = nameMode === 'mask'
        const displayName = isNameHidden
            ? '匿名希望'
            : isNameMasked
            ? maskName(lead.name)
            : (lead.name || '名称未設定')

        const rawKana = (lead.full_name_kana as string | null | undefined) ?? null
        const displayKana =
            kanaMode === 'hide'
                ? null
                : kanaMode === 'mask'
                ? rawKana
                    ? maskName(rawKana)
                    : null
                : rawKana

        const displayGender =
            genderMode === 'hide' ? null : genderMode === 'mask' ? '*' : (lead.gender || '未設定')

        const displayEmail =
            emailMode === 'hide'
                ? null
                : emailMode === 'mask'
                ? lead.email
                    ? maskEmail(lead.email)
                    : null
                : (lead.email || null)

        const displayPhone =
            phoneMode === 'hide'
                ? null
                : phoneMode === 'mask'
                ? lead.phone
                    ? maskPhone(lead.phone)
                    : null
                : (lead.phone || null)

        // 柔軟移動判定と90分判定・候補場所は生値から算出して機能整合性を維持
        const flexibleLocation = detectFlexibleLocationLead({
            area: lead.area,
            lesson_location: lead.lesson_location,
            notes: lead.notes,
            available_times: lead.available_times,
            skill_level: lead.skill_level,
            concern: lead.concern,
        })
        const scarceSchedule = detectScarceScheduleLead({
            datetime1: lead.datetime1,
            datetime2: lead.datetime2,
            datetime3: lead.datetime3,
            available_times: lead.available_times,
        })
        const myActiveProposals = myActiveProposalsByLead.get(lead.id) || []
        const isNinetyMinutes = isNinetyMinuteLead(lead.notes)
        const candidateLocations =
            locationMode === 'show'
                ? parseCandidateLocations(lead.lesson_location).filter((loc) => !isPlaceholderLocation(loc))
                : []

        // 2人目情報（second_student_kana / second_student_full_name_kana 両対応）
        const rawSecondName = (lead.second_student_name as string | null | undefined) ?? null
        const rawSecondKana =
            (lead.second_student_full_name_kana as string | null | undefined) ??
            (lead.second_student_kana as string | null | undefined) ??
            null

        const displaySecondName =
            secondStudentMode === 'hide' || !rawSecondName
                ? null
                : secondStudentMode === 'mask'
                ? maskName(rawSecondName)
                : rawSecondName

        const displaySecondKana =
            secondStudentMode === 'hide' || !rawSecondKana
                ? null
                : secondStudentMode === 'mask'
                ? maskName(rawSecondKana)
                : rawSecondKana

        const displaySecondGender =
            secondStudentMode === 'hide' || !rawSecondName
                ? null
                : secondStudentMode === 'mask'
                ? '*'
                : (lead.second_student_gender || '未設定')

        const displaySecondAgeLabel =
            secondStudentMode === 'hide' || !rawSecondName
                ? null
                : formatAgeLabel(lead.second_student_birth_date, secondStudentMode)

        // 表示設定（hide / mask）に応じてマッチ理由・駅・施設名・曜日から生の非公開情報を除去する
        const sanitizeMatchReason = (reason: string): string => {
            if (
                reason.startsWith('最寄駅一致') ||
                reason.startsWith('プール・実績一致') ||
                reason.startsWith('近隣エリア実績あり')
            ) {
                return locationMode !== 'show' ? '希望条件に一致' : reason
            }
            if (reason.startsWith('稼働枠エリア一致') || reason.startsWith('基本エリア一致')) {
                return areaMode !== 'show' ? '希望エリア一致' : reason
            }
            if (reason.startsWith('隣接エリア一致')) {
                return areaMode !== 'show' ? '近隣エリア一致' : reason
            }
            if (reason.startsWith('希望曜日一致')) {
                return datetimeMode !== 'show' ? '希望日程条件に一致' : reason
            }
            return reason
        }

        const sanitizedMatchReasons = Array.from(
            new Set(evaluation.matchedReasons.map(sanitizeMatchReason))
        )
        const sanitizedMatchedStations = locationMode === 'show' ? evaluation.matchedStations : []
        const sanitizedMatchedFacilities = locationMode === 'show' ? evaluation.matchedFacilities : []
        const sanitizedMatchedDays = datetimeMode === 'show' ? evaluation.matchedDays : []

        return {
            id: lead.id,
            name: displayName,
            isNameMasked,
            isNameHidden,
            full_name_kana: displayKana,
            isKanaMasked: kanaMode === 'mask',
            gender: displayGender,
            ageLabel: formatAgeLabel(lead.birth_date, ageMode),
            email: displayEmail,
            phone: displayPhone,
            area: applyTextSetting(lead.area, areaMode),
            lesson_location: applyTextSetting(lead.lesson_location, locationMode),
            frequency: applyTextSetting(lead.frequency, frequencyMode),
            available_times: applyTextSetting(lead.available_times, availableTimesMode),
            skill_level: applyTextSetting(lead.skill_level, skillLevelMode),
            concern: applyTextSetting(lead.concern, skillLevelMode),
            notes: applyTextSetting(lead.notes, notesMode),
            datetime1: datetimeMode === 'show' ? (lead.datetime1 ?? null) : null,
            datetime2: datetimeMode === 'show' ? (lead.datetime2 ?? null) : null,
            datetime3: datetimeMode === 'show' ? (lead.datetime3 ?? null) : null,
            isDatetimeMasked: datetimeMode === 'mask',
            isDatetimeHidden: datetimeMode === 'hide',
            isNinetyMinutes,
            isUndecidedSchedule: isUndecidedScheduleLead({
                datetime1: lead.datetime1,
                datetime2: lead.datetime2,
                datetime3: lead.datetime3,
            }),
            requiresConsultationApproval: requiresConsultationAdminApproval(
                lead as unknown as Record<string, any>
            ),
            candidateLocations,
            flexibleLocation,
            scarceSchedule,
            myActiveProposals,
            proposal_mode: lead.proposal_mode === 'open_broadcast' ? 'open_broadcast' : 'standard',
            proposal_status: lead.proposal_status ?? null,
            proposal_notify_after: lead.proposal_notify_after ?? null,
            proposal_auto_send_threshold: lead.proposal_auto_send_threshold ?? 3,
            second_student_name: displaySecondName,
            isSecondStudentMasked: secondStudentMode === 'mask',
            second_student_full_name_kana: displaySecondKana,
            second_student_gender: displaySecondGender,
            second_student_ageLabel: displaySecondAgeLabel,
            created_at: lead.created_at,
            status: lead.status ?? null,
            isExistingCustomer,
            existingStudentSummary,
            isAreaMatched: evaluation.isAreaMatched,
            matchReasons: sanitizedMatchReasons,
            matchScore: evaluation.score,
            hasPastHistoryMatch: evaluation.hasPastHistoryMatch,
            matchedStations: sanitizedMatchedStations,
            matchedFacilities: sanitizedMatchedFacilities,
            matchedDays: sanitizedMatchedDays,
        }
    })

    // 適合案件を上位に、同ランクならスコア降順・申込日降順でソート
    openLeads.sort((a, b) => {
        if (a.isAreaMatched !== b.isAreaMatched) {
            return a.isAreaMatched ? -1 : 1
        }
        if (a.matchScore !== b.matchScore) {
            return b.matchScore - a.matchScore
        }
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })

    // 6. 自分の担当確定・日程相談中案件：連動スケジュール集約（1対多）＆報告・決済状態算出
    const allAssignedLeads: CoachAssignedLeadItem[] = rawAssignedLeads.map((lead) => {
        const isConsultationMode = lead.status === LEAD_CONSULTATION_STATUS
        const linkedSchedules: CoachAssignedScheduleItem[] = rawSchedules
            .filter((s) => (s.notes || '').includes(`案件ID: ${lead.id}`))
            .map((s) => ({
                id: s.id,
                title: s.title,
                start_time: s.start_time,
                end_time: s.end_time,
                location: s.location,
                billing_status: s.billing_status,
                is_reported: s.is_reported,
                attendance_type: s.attendance_type,
                student_id: s.student_id,
                price: s.price,
            }))

        let paymentStatus: AssignedPaymentStatus = 'none'
        if (linkedSchedules.length > 0) {
            if (linkedSchedules.every((s) => s.billing_status === 'paid')) {
                paymentStatus = 'paid'
            } else if (linkedSchedules.some((s) => s.billing_status === 'paid')) {
                paymentStatus = 'partial'
            } else if (linkedSchedules.some((s) => s.billing_status === 'awaiting_payment')) {
                paymentStatus = 'awaiting_payment'
            }
        }

        // コーチ提案会場メモの抽出
        const proposalMatch = (lead.notes || '').match(/【コーチ提案会場】([^\n]+)/)
        const isLocationProposal = Boolean(proposalMatch)
        const proposalNote = proposalMatch ? proposalMatch[1].trim() : null

        // カルテ導線・報告済みフォールバック照合用に生徒レコードを解決
        const matchedStudent = matchStudentFromList(lead, minimalStudents)
        const studentId =
            linkedSchedules.find((s) => Boolean(s.student_id))?.student_id ??
            matchedStudent?.id ??
            null

        const reportEval = isConsultationMode
            ? {
                  isAllReported: false,
                  unreportedCount: 0,
                  nextUnreportedScheduleId: null,
              }
            : evaluateAssignedLeadReported({
                  lead,
                  linkedSchedules,
                  matchedStudent,
                  coachLessons: rawCoachLessons,
              })
        const { isAllReported, unreportedCount, nextUnreportedScheduleId } = reportEval

        const baseTimestamp = resolveConfirmedDateTimestamp(
            lead.confirmed_datetime,
            linkedSchedules,
            lead.assigned_at || lead.created_at
        )
        // 日程相談中（未確定）の担当案件は最上部に並ぶよう負オフセットを付与
        const sortTimestamp = isConsultationMode
            ? Math.floor(baseTimestamp / 1000)
            : baseTimestamp

        return {
            id: lead.id,
            name: lead.name || 'お客様',
            full_name_kana: lead.full_name_kana ?? null,
            gender: lead.gender ?? null,
            ageLabel: formatAgeLabel(lead.birth_date, 'show'),
            area: lead.area ?? null,
            lesson_location: lead.lesson_location ?? null,
            confirmed_datetime: lead.confirmed_datetime ?? null,
            confirmed_location: lead.confirmed_location ?? null,
            assigned_at: lead.assigned_at ?? null,
            created_at: lead.created_at,
            status: lead.status ?? null,
            isConsultationMode,
            skill_level: lead.skill_level ?? null,
            concern: lead.concern ?? null,
            frequency: lead.frequency ?? null,
            available_times: lead.available_times ?? null,
            notes: lead.notes ?? null,
            second_student_name: lead.second_student_name ?? null,
            second_student_gender: lead.second_student_gender ?? null,
            second_student_ageLabel: lead.second_student_name
                ? formatAgeLabel(lead.second_student_birth_date, 'show')
                : null,
            isLocationProposal,
            proposalNote,
            studentId,
            schedules: linkedSchedules,
            isAllReported,
            unreportedCount,
            nextUnreportedScheduleId,
            paymentStatus,
            sortTimestamp,
        }
    })

    // 報告済みの過去案件は一覧から完全に除外し、未報告（対応中）のみを実施日時昇順で返す
    const myAssignedLeads = allAssignedLeads
        .filter((l) => !l.isAllReported)
        .sort((a, b) => a.sortTimestamp - b.sortTimestamp)

    const matchingCount = openLeads.filter((l) => l.isAreaMatched).length
    const pendingAssignedCount = myAssignedLeads.length

    return {
        openLeads,
        myAssignedLeads,
        matchingCount,
        pendingAssignedCount,
        totalOpenCount: openLeads.length,
        totalAssignedCount: myAssignedLeads.length,
        hasLocationPreferences,
        hasLineUrl,
        coachGender: normalizeCoachGender(coachProfile?.gender),
        displaySettings,
    }
})
