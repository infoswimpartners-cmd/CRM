/**
 * コーチ・オンボーディングガイド 共通型定義・ステップ定義・進捗計算ユーティリティ
 * DBスキーマ変更を避けるため、既存の app_configs テーブル（key: `coach_onboarding:${coachId}`）に
 * JSONとして進捗および本部管理リンクを保存する方式を採用している。
 */

import {
    parseContractRateSnapshots,
    type CoachContractRateSnapshot,
} from '@/lib/coach-contract-reward'

export const ONBOARDING_FEATURE_RELEASED_AT_ISO = '2026-10-25T17:00:00+09:00'
export const LINE_INVITE_EXPIRY_HOURS = 24

export type OnboardingStepNumber = 1 | 2 | 3 | 4 | 5 | 6

export type OnboardingStepStatus =
    | 'completed'
    | 'in_progress'
    | 'waiting_admin'
    | 'not_started'

export interface OnboardingStepDefinition {
    step: OnboardingStepNumber
    key: 'profile' | 'contract' | 'bank_tax' | 'line_admin' | 'google_chat' | 'availability'
    title: string
    shortTitle: string
    description: string
    estimatedMinutes: number
    requiresAdminActivation?: boolean
}

export const COACH_ONBOARDING_STEPS: readonly OnboardingStepDefinition[] = [
    {
        step: 1,
        key: 'profile',
        title: 'プロフィール・Gmail登録',
        shortTitle: 'プロフィール・Gmail',
        description: '氏名・連絡先・顔写真・基本活動エリア・Google Chat用Gmailを設定します。',
        estimatedMinutes: 2,
    },
    {
        step: 2,
        key: 'contract',
        title: '契約書の確認・電子署名',
        shortTitle: '契約・NDA',
        description: '業務委託基本契約書・報酬に関する覚書・秘密保持契約書（NDA）を確認し同意します。',
        estimatedMinutes: 3,
    },
    {
        step: 3,
        key: 'bank_tax',
        title: '報酬振込先・源泉徴収登録',
        shortTitle: '口座・税務',
        description: '報酬振込先の銀行口座と源泉徴収区分を登録します。',
        estimatedMinutes: 2,
    },
    {
        step: 4,
        key: 'availability',
        title: '稼働可能日時の登録',
        shortTitle: '稼働枠登録',
        description: '指導可能な曜日・時間帯・エリアを登録します（ここまで待ち時間なしで完了できます）。',
        estimatedMinutes: 2,
    },
    {
        step: 5,
        key: 'google_chat',
        title: 'Google Chatスペース参加',
        shortTitle: 'Google Chat',
        description: '専用連絡スペースと【全体】業務連絡スペースの両方へ参加し、「参加しました」と返信します。',
        estimatedMinutes: 2,
        requiresAdminActivation: true,
    },
    {
        step: 6,
        key: 'line_admin',
        title: '公式LINE管理者承認',
        shortTitle: '公式LINE',
        description: '本部が作成したコーチ専用公式LINEの管理者承認（24時間以内）を行います。',
        estimatedMinutes: 2,
        requiresAdminActivation: true,
    },
] as const

export type GlobalChatInviteStatus = 'invited' | 'pending_approval' | 'not_needed'

/**
 * Google Chat参加判定のソース（将来のGoogle Chat API自動判定に備えた統一列挙型）
 */
export type GoogleChatJoinVerificationMethod =
    | 'coach_self_report'
    | 'admin_manual'
    | 'api_auto'

/**
 * コーチのGoogle Chatスペース招待・参加ステータス
 * - not_invited: 未招待（スペースURL未登録・招待日時未記録）
 * - invited_pending: 招待済み・未参加（参加未確認）
 * - joined: 参加済み（手動確認 / 本人確認 / 将来のAPI自動判定）
 */
export type GoogleChatInviteStatus =
    | 'not_invited'
    | 'invited_pending'
    | 'joined'

export interface GoogleChatInviteState {
    status: GoogleChatInviteStatus
    invitedAt: string | null
    joinedAt: string | null
    isJoined: boolean
    isUnjoinedAfterInvite: boolean
    unjoinedDays: number | null
    joinSource: GoogleChatJoinVerificationMethod | null
    lastCheckedAt: string | null
    spaceUrl: string | null
    spaceName: string | null
}

export interface CoachOnboardingProgressRecord {
    schema_version?: 2
    started_at: string
    updated_at: string
    current_step: OnboardingStepNumber
    completed_steps: OnboardingStepNumber[]
    step_completed_at: Record<string, string>
    line_admin_invite_url?: string | null
    line_admin_invite_updated_at?: string | null
    google_chat_space_url?: string | null
    google_chat_space_updated_at?: string | null
    google_chat_space_name?: string | null
    google_chat_webhook_id?: string | null
    /** Google Chatスペースへの招待済み日時（未設定時は google_chat_space_updated_at 等にフォールバック） */
    google_chat_invited_at?: string | null
    global_chat_invited_at?: string | null
    global_chat_invite_status?: GlobalChatInviteStatus | null
    line_admin_confirmed_at?: string | null
    google_chat_joined_at?: string | null
    /** 参加判定ソース（admin_manual / coach_self_report / api_auto） */
    google_chat_join_source?: GoogleChatJoinVerificationMethod | null
    /** 最終参加確認日時（手動確認・将来の自動ポーリング共通） */
    google_chat_join_checked_at?: string | null
    /** 最終確認実行者（管理者ユーザーID または 'system:google_chat_api' 等） */
    google_chat_join_checked_by?: string | null
    /** 参加確認に関する任意メモ */
    google_chat_join_note?: string | null
    availability_confirmed_at?: string | null
    /** ステップ4完了時に本部Google Chatへ通知した日時（二重送信防止用） */
    step4_notified_at?: string | null
    /** ステップ4完了時にGoogle Chatスペースを自動プロビジョニングした日時 */
    step4_auto_provisioned_at?: string | null
    /** 管理者が例外的に手動でオンボーディング完了にした日時 */
    onboarding_manual_override_at?: string | null
    /** 例外手動完了を実行した管理者ID */
    onboarding_manual_override_by?: string | null
    /** 契約同意時点の報酬率スナップショット（coach_contracts 未マイグレーション時のフォールバック記録） */
    contract_rate_snapshots?: CoachContractRateSnapshot[]
}

export interface CoachBankInfoData {
    bank_name: string
    branch_name: string
    account_type: string
    account_number: string
    account_holder_name: string
}

export interface CoachTaxInfoData {
    enabled: boolean
    rate: number
    entity_type?: 'individual' | 'corporation'
    invoice_number?: string
}

export interface CoachAvailabilityItem {
    id: string
    day_of_week: string
    time_of_day: string
    area: string
    notes?: string | null
}

export interface ComputedStepState {
    step: OnboardingStepNumber
    key: OnboardingStepDefinition['key']
    title: string
    shortTitle: string
    description: string
    estimatedMinutes: number
    status: OnboardingStepStatus
    completedAt: string | null
    requiresAdminActivation: boolean
    isActivated: boolean
}

export interface ComputedOnboardingSummary {
    steps: ComputedStepState[]
    completedCount: number
    totalSteps: number
    remainingSteps: number
    progressPercent: number
    currentStep: OnboardingStepNumber
    isCompleted: boolean
    isManualOverride: boolean
    stagnantDays: number
    waitingAdminStep: 5 | 6 | null
    effectiveLineAdminUrl: string | null
    lineUrlUpdatedAt: string | null
    isLineUrlExpired: boolean
    effectiveGoogleChatSpaceUrl: string | null
    googleChatUrlUpdatedAt: string | null
    googleChatSpaceName: string | null
    globalChatInviteStatus: GlobalChatInviteStatus | null
    globalChatInvitedAt: string | null
    googleChatInvite: GoogleChatInviteState
    lastActivityAt: string | null
    step4NotifiedAt: string | null
}

export interface AdminCoachOnboardingRow {
    coachId: string
    fullName: string
    email: string
    avatarUrl: string | null
    status: string | null
    createdAt: string | null
    onboardingCompletedAt: string | null
    googleChatEmail: string | null
    summary: ComputedOnboardingSummary
}

/**
 * 任意の値を安全に文字列へ変換する（本番DBに数値やnullが混在してもクラッシュさせない）
 */
export function toSafeString(value: unknown, fallback = ''): string {
    if (typeof value === 'string') return value
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
    return fallback
}

export function toNullableString(value: unknown): string | null {
    if (typeof value === 'string') return value.length > 0 ? value : null
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
    return null
}

/**
 * 安全な http / https URL のみ許可（javascript: 等の悪意あるスキームを遮断）
 */
export function sanitizeHttpUrl(url?: unknown): string | null {
    if (typeof url !== 'string') return null
    const trimmed = url.trim()
    if (!trimmed) return null
    if (!/^https?:\/\//i.test(trimmed)) return null
    try {
        const parsed = new URL(trimmed)
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return null
        }
        return parsed.toString()
    } catch {
        return null
    }
}

/**
 * LINE管理者招待URLが登録から24時間以上経過しているか判定
 */
export function isLineInviteUrlExpired(
    updatedAt?: string | null,
    now: Date = new Date()
): boolean {
    if (!updatedAt) return false
    const updatedMs = new Date(updatedAt).getTime()
    if (Number.isNaN(updatedMs)) return false
    const diffHours = (now.getTime() - updatedMs) / (1000 * 60 * 60)
    return diffHours >= LINE_INVITE_EXPIRY_HOURS
}

/**
 * 最終更新日時からの滞留日数を算出
 */
export function calculateStagnantDays(
    referenceIso?: string | null,
    now: Date = new Date()
): number {
    if (!referenceIso) return 0
    const refMs = new Date(referenceIso).getTime()
    if (Number.isNaN(refMs)) return 0
    const diffMs = Math.max(0, now.getTime() - refMs)
    return Math.floor(diffMs / (1000 * 60 * 60 * 24))
}

export function createEmptyOnboardingProgress(
    nowIso: string = new Date().toISOString()
): CoachOnboardingProgressRecord {
    return {
        schema_version: 2,
        started_at: nowIso,
        updated_at: nowIso,
        current_step: 1,
        completed_steps: [],
        step_completed_at: {},
    }
}

export function parseOnboardingProgress(raw: unknown): CoachOnboardingProgressRecord | null {
    if (raw === null || raw === undefined || raw === '') return null
    try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
        const record = parsed as Record<string, unknown>
        const rawStepCompletedAt = record.step_completed_at
        const stepCompletedAt: Record<string, string> = {}
        if (
            rawStepCompletedAt &&
            typeof rawStepCompletedAt === 'object' &&
            !Array.isArray(rawStepCompletedAt)
        ) {
            for (const [k, v] of Object.entries(rawStepCompletedAt as Record<string, unknown>)) {
                if (typeof v === 'string') {
                    stepCompletedAt[k] = v
                }
            }
        }
        const validGlobalStatus =
            record.global_chat_invite_status === 'invited' ||
            record.global_chat_invite_status === 'pending_approval' ||
            record.global_chat_invite_status === 'not_needed'
                ? record.global_chat_invite_status
                : null

        const validJoinSource: GoogleChatJoinVerificationMethod | null =
            record.google_chat_join_source === 'coach_self_report' ||
            record.google_chat_join_source === 'admin_manual' ||
            record.google_chat_join_source === 'api_auto'
                ? record.google_chat_join_source
                : null

        return {
            schema_version: record.schema_version === 2 ? 2 : undefined,
            started_at: typeof record.started_at === 'string' ? record.started_at : new Date().toISOString(),
            updated_at: typeof record.updated_at === 'string' ? record.updated_at : new Date().toISOString(),
            current_step: ([1, 2, 3, 4, 5, 6].includes(record.current_step as number) ? record.current_step : 1) as OnboardingStepNumber,
            completed_steps: Array.isArray(record.completed_steps)
                ? record.completed_steps.filter((s: unknown): s is OnboardingStepNumber =>
                    typeof s === 'number' && s >= 1 && s <= 6
                )
                : [],
            step_completed_at: stepCompletedAt,
            line_admin_invite_url: typeof record.line_admin_invite_url === 'string' ? record.line_admin_invite_url : null,
            line_admin_invite_updated_at: typeof record.line_admin_invite_updated_at === 'string' ? record.line_admin_invite_updated_at : null,
            google_chat_space_url: typeof record.google_chat_space_url === 'string' ? record.google_chat_space_url : null,
            google_chat_space_updated_at: typeof record.google_chat_space_updated_at === 'string' ? record.google_chat_space_updated_at : null,
            google_chat_space_name: typeof record.google_chat_space_name === 'string' ? record.google_chat_space_name : null,
            google_chat_webhook_id: typeof record.google_chat_webhook_id === 'string' ? record.google_chat_webhook_id : null,
            google_chat_invited_at: typeof record.google_chat_invited_at === 'string' ? record.google_chat_invited_at : null,
            global_chat_invited_at: typeof record.global_chat_invited_at === 'string' ? record.global_chat_invited_at : null,
            global_chat_invite_status: validGlobalStatus,
            line_admin_confirmed_at: typeof record.line_admin_confirmed_at === 'string' ? record.line_admin_confirmed_at : null,
            google_chat_joined_at: typeof record.google_chat_joined_at === 'string' ? record.google_chat_joined_at : null,
            google_chat_join_source: validJoinSource,
            google_chat_join_checked_at: typeof record.google_chat_join_checked_at === 'string' ? record.google_chat_join_checked_at : null,
            google_chat_join_checked_by: typeof record.google_chat_join_checked_by === 'string' ? record.google_chat_join_checked_by : null,
            google_chat_join_note: typeof record.google_chat_join_note === 'string' ? record.google_chat_join_note : null,
            availability_confirmed_at: typeof record.availability_confirmed_at === 'string' ? record.availability_confirmed_at : null,
            step4_notified_at: typeof record.step4_notified_at === 'string' ? record.step4_notified_at : null,
            step4_auto_provisioned_at: typeof record.step4_auto_provisioned_at === 'string' ? record.step4_auto_provisioned_at : null,
            onboarding_manual_override_at: typeof record.onboarding_manual_override_at === 'string' ? record.onboarding_manual_override_at : null,
            onboarding_manual_override_by: typeof record.onboarding_manual_override_by === 'string' ? record.onboarding_manual_override_by : null,
            ...(Array.isArray(record.contract_rate_snapshots)
                ? { contract_rate_snapshots: parseContractRateSnapshots(record.contract_rate_snapshots) }
                : {}),
        }
    } catch {
        return null
    }
}

/**
 * Google Chat参加判定ソースの日本語ラベルを返す
 */
export function getGoogleChatJoinSourceLabel(
    source?: GoogleChatJoinVerificationMethod | null
): string {
    switch (source) {
        case 'admin_manual':
            return '管理者手動確認'
        case 'coach_self_report':
            return 'コーチ本人確認'
        case 'api_auto':
            return 'API自動判定'
        default:
            return '参加確認済'
    }
}

/**
 * Google Chatスペースへの参加確認が完了しているかを厳格に判定する
 */
export function hasConfirmedGoogleChatJoin(
    progress?: CoachOnboardingProgressRecord | null
): boolean {
    return Boolean(progress?.google_chat_joined_at)
}

/**
 * CoachOnboardingProgressRecord から Google Chat 招待・参加ステータスと未参加経過日数を算出する純粋関数。
 * 既存データ（google_chat_invited_at 未設定で google_chat_space_updated_at 等のみ存在）にも後方互換で対応する。
 */
export function computeGoogleChatInviteState(
    progress?: CoachOnboardingProgressRecord | null,
    now: Date = new Date()
): GoogleChatInviteState {
    const spaceUrl = sanitizeHttpUrl(progress?.google_chat_space_url ?? null)
    const spaceName = toNullableString(progress?.google_chat_space_name)
    const joinedAt = toNullableString(progress?.google_chat_joined_at)

    const invitedAt =
        toNullableString(progress?.google_chat_invited_at) ??
        (spaceUrl ? toNullableString(progress?.google_chat_space_updated_at) : null) ??
        toNullableString(progress?.global_chat_invited_at) ??
        (spaceUrl ? toNullableString(progress?.step4_auto_provisioned_at) : null) ??
        null

    const isJoined = Boolean(joinedAt)
    let status: GoogleChatInviteStatus
    if (isJoined) {
        status = 'joined'
    } else if (invitedAt || spaceUrl) {
        status = 'invited_pending'
    } else {
        status = 'not_invited'
    }

    const isUnjoinedAfterInvite = status === 'invited_pending'
    const unjoinedDays =
        isUnjoinedAfterInvite && invitedAt ? calculateStagnantDays(invitedAt, now) : null

    const joinSource: GoogleChatJoinVerificationMethod | null = isJoined
        ? progress?.google_chat_join_source ?? 'coach_self_report'
        : null

    const lastCheckedAt =
        toNullableString(progress?.google_chat_join_checked_at) ?? joinedAt ?? null

    return {
        status,
        invitedAt,
        joinedAt,
        isJoined,
        isUnjoinedAfterInvite,
        unjoinedDays,
        joinSource,
        lastCheckedAt,
        spaceUrl,
        spaceName,
    }
}

export interface GoogleChatJoinCheckResult {
    joined: boolean
    source: GoogleChatJoinVerificationMethod
    checkedBy?: string | null
    checkedAtIso?: string
    note?: string | null
    /** 招待済み日時が未記録の場合に補完する日時 */
    invitedAtIso?: string | null
}

/**
 * 手動チェック・コーチ本人確認・将来のGoogle Chat API自動判定の結果を
 * CoachOnboardingProgressRecord へ反映する純粋関数。
 */
export function applyGoogleChatJoinCheckResult(
    existing: CoachOnboardingProgressRecord | null,
    result: GoogleChatJoinCheckResult
): CoachOnboardingProgressRecord {
    const nowIso = result.checkedAtIso ?? new Date().toISOString()
    const base = existing ?? createEmptyOnboardingProgress(nowIso)
    const isV2 = base.schema_version === 2
    const initialSteps = (base.completed_steps ?? []).filter((s) => (isV2 ? true : s <= 3))
    const completedSet = new Set<OnboardingStepNumber>(initialSteps)
    if (base.availability_confirmed_at) completedSet.add(4)
    if (base.line_admin_confirmed_at) completedSet.add(6)

    const nextStepCompletedAt: Record<string, string> = { ...base.step_completed_at }

    const resolvedInvitedAt =
        result.invitedAtIso ??
        base.google_chat_invited_at ??
        base.google_chat_space_updated_at ??
        base.global_chat_invited_at ??
        base.step4_auto_provisioned_at ??
        null

    if (result.joined) {
        completedSet.add(5)
        nextStepCompletedAt['5'] = base.google_chat_joined_at ?? nowIso
    } else {
        completedSet.delete(5)
        delete nextStepCompletedAt['5']
    }

    const sortedCompleted = Array.from(completedSet).sort((a, b) => a - b) as OnboardingStepNumber[]
    const derivedNext =
        (([1, 2, 3, 4, 5, 6] as OnboardingStepNumber[]).find((s) => !completedSet.has(s)) ??
            6) as OnboardingStepNumber

    return {
        ...base,
        schema_version: 2,
        updated_at: nowIso,
        current_step: derivedNext,
        completed_steps: sortedCompleted,
        step_completed_at: nextStepCompletedAt,
        google_chat_invited_at: resolvedInvitedAt,
        google_chat_joined_at: result.joined ? base.google_chat_joined_at ?? nowIso : null,
        google_chat_join_source: result.joined ? result.source : null,
        google_chat_join_checked_at: nowIso,
        google_chat_join_checked_by: result.checkedBy ?? null,
        google_chat_join_note:
            result.note !== undefined ? result.note : base.google_chat_join_note ?? null,
    }
}

export interface CanFinalizeOnboardingInput {
    progress: CoachOnboardingProgressRecord | null
    hasFullName: boolean
    hasBasicAgreement: boolean
    hasCompensationMemorandum: boolean
    hasNda: boolean
    hasBankInfo: boolean
    availabilityCount: number
}

/**
 * オンボーディング全体完了（profiles.onboarding_completed_at 自動確定）の必須条件を判定する純粋関数。
 * 要件4: 「Chat参加確認（google_chat_joined_at）」を必須とし、未参加のまま完了扱いにしない。
 * （例外は管理者による手動完了 toggleCoachOnboardingStatusByAdmin のみ）
 */
export function canFinalizeCoachOnboarding(input: CanFinalizeOnboardingInput): boolean {
    const progress = input.progress
    if (!progress) return false

    const hasStep1 = progress.completed_steps.includes(1) && input.hasFullName
    const hasChatJoined = hasConfirmedGoogleChatJoin(progress)
    const hasLineConfirmed =
        Boolean(progress.line_admin_confirmed_at) || progress.completed_steps.includes(6)

    return Boolean(
        hasStep1 &&
            input.hasBasicAgreement &&
            input.hasCompensationMemorandum &&
            input.hasNda &&
            input.hasBankInfo &&
            input.availabilityCount >= 1 &&
            hasChatJoined &&
            hasLineConfirmed
    )
}

/**
 * app_configs (`coach_bank:{coachId}`) または既存 profiles カラムから口座情報を安全に復元する
 */
export function parseCoachBankInfo(
    raw: unknown,
    fallback?: {
        bank_name?: unknown
        branch_name?: unknown
        account_type?: unknown
        account_number?: unknown
        account_holder_name?: unknown
    }
): CoachBankInfoData {
    const base: CoachBankInfoData = {
        bank_name: toSafeString(fallback?.bank_name),
        branch_name: toSafeString(fallback?.branch_name),
        account_type: toSafeString(fallback?.account_type, '普通') || '普通',
        account_number: toSafeString(fallback?.account_number),
        account_holder_name: toSafeString(fallback?.account_holder_name),
    }

    if (raw === null || raw === undefined || raw === '') return base
    try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base
        const rec = parsed as Record<string, unknown>
        return {
            bank_name: toSafeString(rec.bank_name) || base.bank_name,
            branch_name: toSafeString(rec.branch_name) || base.branch_name,
            account_type: toSafeString(rec.account_type) || base.account_type || '普通',
            account_number: toSafeString(rec.account_number) || base.account_number,
            account_holder_name: toSafeString(rec.account_holder_name) || base.account_holder_name,
        }
    } catch {
        return base
    }
}

export function hasCompleteBankInfo(bankInfo: CoachBankInfoData): boolean {
    return Boolean(
        toSafeString(bankInfo.bank_name).trim() &&
        toSafeString(bankInfo.account_number).trim()
    )
}

/**
 * app_configs (`coach_tax:{coachId}`) から源泉徴収設定を安全に復元する
 */
export function parseCoachTaxInfo(raw: unknown): CoachTaxInfoData {
    const base: CoachTaxInfoData = {
        enabled: true,
        rate: 10.21,
        entity_type: 'individual',
        invoice_number: '',
    }
    if (raw === null || raw === undefined || raw === '') return base
    try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return base
        const rec = parsed as Record<string, unknown>
        const enabled = rec.enabled !== false
        return {
            enabled,
            rate: typeof rec.rate === 'number' && Number.isFinite(rec.rate) ? rec.rate : 10.21,
            entity_type: rec.entity_type === 'corporation' || !enabled ? 'corporation' : 'individual',
            invoice_number: toSafeString(rec.invoice_number),
        }
    } catch {
        return base
    }
}

export interface ComputeOnboardingInput {
    progress: CoachOnboardingProgressRecord | null
    profile: {
        full_name?: string | null
        full_name_kana?: string | null
        phone_number?: string | null
        base_area?: string | null
        line_admin_invite_url?: string | null
        google_chat_email?: string | null
        onboarding_completed_at?: string | null
        created_at?: string | null
    }
    contractTypes: string[]
    hasBankInfo: boolean
    availabilityCount: number
    now?: Date
}

/**
 * サーバー保存された進捗と実DBデータ（契約ログ・口座・稼働枠等）を統合し、
 * 6ステップの状態・残りステップ数・滞留日数・本部対応待ち状態を算出する。
 */
export function computeOnboardingSummary(input: ComputeOnboardingInput): ComputedOnboardingSummary {
    const now = input.now ?? new Date()
    const progress = input.progress
    const isV2 = progress?.schema_version === 2

    // 後方互換性: 旧v1データの completed_steps は 4/5/6 の意味が異なるため、1〜3 のみ引き継ぎ、
    // 4(稼働枠)・5(Google Chat)・6(公式LINE) は明示タイムスタンプおよび実DBデータ基準で判定する。
    // STEP 5 は必ず google_chat_joined_at（Chat参加確認）がある場合のみ完了扱いとする。
    const completedSet = new Set<OnboardingStepNumber>(
        (progress?.completed_steps ?? []).filter((s) => (isV2 ? s !== 5 : s <= 3))
    )

    // 既存DBデータからの自動補完（別画面や旧フローで完了済みの項目を反映）
    const hasBasic = input.contractTypes.includes('basic_agreement')
    const hasMemo = input.contractTypes.includes('compensation_memorandum')
    const hasNda = input.contractTypes.includes('nda')
    if (hasBasic && hasMemo && (hasNda || !!input.profile.onboarding_completed_at)) {
        completedSet.add(2)
    }
    if (input.hasBankInfo) {
        completedSet.add(3)
    }
    if (progress?.availability_confirmed_at || (input.profile.onboarding_completed_at && input.availabilityCount > 0)) {
        completedSet.add(4)
    }
    if (hasConfirmedGoogleChatJoin(progress)) {
        completedSet.add(5)
    }
    if (progress?.line_admin_confirmed_at) {
        completedSet.add(6)
    }

    // 既にオンボーディング全体が完了している場合は全ステップ完了扱い
    const isOverallCompleted = !!input.profile.onboarding_completed_at
    const isManualOverride = Boolean(progress?.onboarding_manual_override_at)
    if (isOverallCompleted) {
        for (const s of [1, 2, 3, 4, 5, 6] as OnboardingStepNumber[]) {
            completedSet.add(s)
        }
    }

    // Google Chat 招待・参加ステータスを算出（手動完了例外時も実際のChat参加状態をそのまま保持）
    const googleChatInvite = computeGoogleChatInviteState(progress, now)

    // 有効な招待URLの解決（app_configs優先、profiles.line_admin_invite_urlへフォールバック）
    const effectiveLineAdminUrl = sanitizeHttpUrl(
        progress?.line_admin_invite_url ?? input.profile.line_admin_invite_url ?? null
    )
    const lineUrlUpdatedAt = progress?.line_admin_invite_updated_at ?? null
    const lineExpired = effectiveLineAdminUrl ? isLineInviteUrlExpired(lineUrlUpdatedAt, now) : false

    const effectiveGoogleChatSpaceUrl = googleChatInvite.spaceUrl
    const googleChatUrlUpdatedAt = progress?.google_chat_space_updated_at ?? null

    // 次に進むべき未完了ステップを特定
    const firstIncompleteStep =
        COACH_ONBOARDING_STEPS.find((s) => !completedSet.has(s.step))?.step ?? 6

    const currentStep: OnboardingStepNumber = isOverallCompleted
        ? 6
        : firstIncompleteStep

    const steps: ComputedStepState[] = COACH_ONBOARDING_STEPS.map((def) => {
        const isDone = completedSet.has(def.step)
        const isActivated =
            def.step === 5
                ? Boolean(effectiveGoogleChatSpaceUrl)
                : def.step === 6
                    ? Boolean(effectiveLineAdminUrl)
                    : true

        let status: OnboardingStepStatus
        if (isDone) {
            status = 'completed'
        } else if (def.step === currentStep) {
            status = def.requiresAdminActivation && !isActivated ? 'waiting_admin' : 'in_progress'
        } else if (def.requiresAdminActivation && !isActivated) {
            status = 'waiting_admin'
        } else {
            status = 'not_started'
        }

        // 旧v1保存時の completedAt 誤対応を防止
        const explicitCompletedAt =
            def.step === 4
                ? progress?.availability_confirmed_at ?? (isV2 ? progress?.step_completed_at?.['4'] : null)
                : def.step === 5
                    ? progress?.google_chat_joined_at ?? null
                    : def.step === 6
                        ? progress?.line_admin_confirmed_at ?? (isV2 ? progress?.step_completed_at?.['6'] : null)
                        : progress?.step_completed_at?.[String(def.step)]

        return {
            step: def.step,
            key: def.key,
            title: def.title,
            shortTitle: def.shortTitle,
            description: def.description,
            estimatedMinutes: def.estimatedMinutes,
            status,
            completedAt: explicitCompletedAt ?? (isOverallCompleted ? input.profile.onboarding_completed_at ?? null : null),
            requiresAdminActivation: Boolean(def.requiresAdminActivation),
            isActivated,
        }
    })

    const completedCount = steps.filter((s) => s.status === 'completed').length
    const totalSteps = COACH_ONBOARDING_STEPS.length
    const remainingSteps = Math.max(0, totalSteps - completedCount)
    const progressPercent = Math.round((completedCount / totalSteps) * 100)

    const waitingAdminStep: 5 | 6 | null = isOverallCompleted
        ? null
        : currentStep === 5 && !effectiveGoogleChatSpaceUrl
            ? 5
            : currentStep === 6 && !effectiveLineAdminUrl
                ? 6
                : null

    const lastActivityAt =
        progress?.updated_at ??
        progress?.started_at ??
        input.profile.created_at ??
        null

    const stagnantDays = isOverallCompleted
        ? 0
        : calculateStagnantDays(lastActivityAt, now)

    return {
        steps,
        completedCount,
        totalSteps,
        remainingSteps,
        progressPercent,
        currentStep,
        isCompleted: isOverallCompleted,
        isManualOverride,
        stagnantDays,
        waitingAdminStep,
        effectiveLineAdminUrl,
        lineUrlUpdatedAt,
        isLineUrlExpired: lineExpired,
        effectiveGoogleChatSpaceUrl,
        googleChatUrlUpdatedAt,
        googleChatSpaceName: progress?.google_chat_space_name ?? null,
        globalChatInviteStatus: progress?.global_chat_invite_status ?? null,
        globalChatInvitedAt: progress?.global_chat_invited_at ?? null,
        googleChatInvite,
        lastActivityAt,
        step4NotifiedAt: progress?.step4_notified_at ?? null,
    }
}

export const ONBOARDING_CONFIG_PREFIX = 'coach_onboarding:'

export function isAdminOnboardingRole(role?: unknown): boolean {
    return role === 'admin' || role === 'owner'
}

export function formatOnboardingDateTime(iso?: string | null): string | null {
    if (!iso) return null
    try {
        const d = new Date(iso)
        if (Number.isNaN(d.getTime())) return null
        return d.toLocaleString('ja-JP', {
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        })
    } catch {
        return null
    }
}

export interface RawCoachProfileRow {
    id: string
    full_name?: unknown
    full_name_kana?: unknown
    email?: unknown
    avatar_url?: unknown
    status?: unknown
    role?: unknown
    created_at?: unknown
    updated_at?: unknown
    onboarding_completed_at?: unknown
    phone_number?: unknown
    base_area?: unknown
    line_admin_invite_url?: unknown
    google_chat_email?: unknown
    bank_name?: unknown
    branch_name?: unknown
    account_type?: unknown
    account_number?: unknown
    account_holder_name?: unknown
}

export interface BuildAdminCoachOnboardingRowsInput {
    coaches: RawCoachProfileRow[]
    onboardingConfigs?: Array<{ key?: unknown; value?: unknown }> | null
    bankConfigs?: Array<{ key?: unknown; value?: unknown }> | null
    contracts?: Array<{ coach_id?: unknown; contract_type?: unknown }> | null
    availabilities?: Array<{ coach_id?: unknown }> | null
    authCreatedAtByCoachId?: ReadonlyMap<string, string> | Record<string, string | null | undefined>
    now?: Date
}

/**
 * DB取得結果から管理画面オンボーディング進捗一覧行を構築・優先順ソートする純粋関数。
 * profiles テーブルに created_at カラムが存在しない本番スキーマや、
 * NULL・不正JSON・型ゆらぎのある既存コーチデータでも例外を投げずに安全に集計する。
 */
export function buildAdminCoachOnboardingRows(
    input: BuildAdminCoachOnboardingRowsInput
): AdminCoachOnboardingRow[] {
    const progressMap = new Map<string, CoachOnboardingProgressRecord>()
    for (const cfg of input.onboardingConfigs ?? []) {
        if (typeof cfg?.key !== 'string' || !cfg.key.startsWith(ONBOARDING_CONFIG_PREFIX)) continue
        const coachId = cfg.key.slice(ONBOARDING_CONFIG_PREFIX.length)
        if (!coachId) continue
        const parsed = parseOnboardingProgress(cfg.value)
        if (parsed) progressMap.set(coachId, parsed)
    }

    const bankSet = new Set<string>()
    for (const cfg of input.bankConfigs ?? []) {
        if (typeof cfg?.key !== 'string' || !cfg.key.startsWith('coach_bank:')) continue
        const coachId = cfg.key.slice('coach_bank:'.length)
        if (!coachId) continue
        const parsedBank = parseCoachBankInfo(cfg.value)
        if (hasCompleteBankInfo(parsedBank)) {
            bankSet.add(coachId)
        }
    }

    const contractsMap = new Map<string, string[]>()
    for (const c of input.contracts ?? []) {
        if (typeof c?.coach_id !== 'string' || typeof c?.contract_type !== 'string' || !c.contract_type) {
            continue
        }
        const list = contractsMap.get(c.coach_id) ?? []
        list.push(c.contract_type)
        contractsMap.set(c.coach_id, list)
    }

    const availabilityCountMap = new Map<string, number>()
    for (const a of input.availabilities ?? []) {
        if (typeof a?.coach_id !== 'string' || !a.coach_id) continue
        availabilityCountMap.set(a.coach_id, (availabilityCountMap.get(a.coach_id) ?? 0) + 1)
    }

    const getAuthCreatedAt = (coachId: string): string | null => {
        const source = input.authCreatedAtByCoachId
        if (!source) return null
        if (source instanceof Map) {
            return toNullableString(source.get(coachId))
        }
        return toNullableString((source as Record<string, string | null | undefined>)[coachId])
    }

    const now = input.now ?? new Date()
    const rows: AdminCoachOnboardingRow[] = (input.coaches ?? [])
        .filter((coach): coach is RawCoachProfileRow => Boolean(coach && typeof coach.id === 'string' && coach.id))
        .map((coach) => {
            const fullName = toNullableString(coach.full_name)
            const fullNameKana = toNullableString(coach.full_name_kana)
            const email = toSafeString(coach.email)
            const avatarUrl = toNullableString(coach.avatar_url)
            const status = toNullableString(coach.status)
            const onboardingCompletedAt = toNullableString(coach.onboarding_completed_at)
            const phoneNumber = toNullableString(coach.phone_number)
            const baseArea = toNullableString(coach.base_area)
            const lineAdminInviteUrl = toNullableString(coach.line_admin_invite_url)
            const googleChatEmail = toNullableString(coach.google_chat_email)

            // profiles には created_at がないため auth.users.created_at → profiles.updated_at の順でフォールバック
            const createdAt =
                toNullableString(coach.created_at) ??
                getAuthCreatedAt(coach.id) ??
                toNullableString(coach.updated_at) ??
                null

            const hasLegacyProfileBank = hasCompleteBankInfo(
                parseCoachBankInfo(null, {
                    bank_name: coach.bank_name,
                    branch_name: coach.branch_name,
                    account_type: coach.account_type,
                    account_number: coach.account_number,
                    account_holder_name: coach.account_holder_name,
                })
            )

            const summary = computeOnboardingSummary({
                progress: progressMap.get(coach.id) ?? null,
                profile: {
                    full_name: fullName,
                    full_name_kana: fullNameKana,
                    phone_number: phoneNumber,
                    base_area: baseArea,
                    line_admin_invite_url: lineAdminInviteUrl,
                    google_chat_email: googleChatEmail,
                    onboarding_completed_at: onboardingCompletedAt,
                    created_at: createdAt,
                },
                contractTypes: contractsMap.get(coach.id) ?? [],
                hasBankInfo: bankSet.has(coach.id) || hasLegacyProfileBank,
                availabilityCount: availabilityCountMap.get(coach.id) ?? 0,
                now,
            })

            return {
                coachId: coach.id,
                fullName: fullName || '名称未設定',
                email,
                avatarUrl,
                status,
                createdAt,
                onboardingCompletedAt,
                googleChatEmail,
                summary,
            }
        })

    // 未完了＆本部対応待ち＆滞留日数が長い順に優先表示
    rows.sort((a, b) => {
        if (a.summary.isCompleted !== b.summary.isCompleted) {
            return a.summary.isCompleted ? 1 : -1
        }
        const aWaiting = a.summary.waitingAdminStep ? 1 : 0
        const bWaiting = b.summary.waitingAdminStep ? 1 : 0
        if (aWaiting !== bWaiting) {
            return bWaiting - aWaiting
        }
        if (b.summary.stagnantDays !== a.summary.stagnantDays) {
            return b.summary.stagnantDays - a.summary.stagnantDays
        }
        return a.fullName.localeCompare(b.fullName, 'ja')
    })

    return rows
}

/**
 * ステップ4到達通知（機能A）の本部Google Chat Webhook URLを app_configs で上書き指定する際のキー
 */
export const ONBOARDING_HQ_WEBHOOK_CONFIG_KEY = 'coach_onboarding_hq_gchat_webhook'

export interface Step4ArrivalTransitionInput {
    previousProgress: CoachOnboardingProgressRecord | null
    nextProgress: CoachOnboardingProgressRecord
    justCompletedStep: OnboardingStepNumber
    isOverallCompleted?: boolean
}

/**
 * ステップ4（稼働可能日時）完了時に本部Google Chat通知を発火すべきか判定する。
 * - 既に通知済み（step4_notified_at が存在）なら二度と送信しない
 * - 既にステップ6（公式LINE）完了済み / オンボーディング全体完了済みなら送信しない
 * - ステップ1〜4（プロフィール＆Gmail・契約・口座・稼働枠）が完了した初回遷移時のみ true を返す
 */
export function shouldTriggerStep4ArrivalNotification(
    input: Step4ArrivalTransitionInput
): boolean {
    if (input.isOverallCompleted) return false
    if (input.previousProgress?.step4_notified_at) return false
    if (input.nextProgress.step4_notified_at) return false
    if (
        input.nextProgress.completed_steps.includes(6) ||
        Boolean(input.nextProgress.line_admin_confirmed_at)
    ) {
        return false
    }

    const hadAllInitialSteps = [1, 2, 3, 4].every((s) =>
        input.previousProgress?.completed_steps.includes(s as OnboardingStepNumber)
    )
    const hasAllInitialSteps = [1, 2, 3, 4].every((s) =>
        input.nextProgress.completed_steps.includes(s as OnboardingStepNumber)
    )

    if (!hadAllInitialSteps && hasAllInitialSteps) {
        return true
    }

    return false
}

export interface Step4ArrivalMessageInput {
    coachName: string
    coachEmail?: string | null
    googleChatEmail?: string | null
    coachId?: string | null
    siteUrl?: string | null
    reachedAt?: Date
    chatProvisionStatus?: 'created' | 'already_exists' | 'skipped' | 'failed'
    globalChatStatus?: GlobalChatInviteStatus | null
    chatSpaceUrl?: string | null
}

/**
 * ステップ4（稼働枠登録）完了時の本部Google Chat通知メッセージを生成する
 * ※トークンや24h招待URLなどの機密値は絶対に含めない
 */
export function buildStep4ArrivalNotificationMessage(
    input: Step4ArrivalMessageInput
): string {
    const safeName = input.coachName?.trim() || '名称未設定のコーチ'
    const baseUrl = (input.siteUrl || 'https://manager.swim-partners.com').replace(/\/+$/, '')
    const onboardingAdminUrl = `${baseUrl}/admin/coaches/onboarding`
    const coachDetailUrl = input.coachId ? `${baseUrl}/admin/coaches/${input.coachId}` : null
    const timestamp = (input.reachedAt ?? new Date()).toLocaleString('ja-JP', {
        timeZone: 'Asia/Tokyo',
    })

    const chatLine =
        input.chatProvisionStatus === 'created'
            ? `✅ Google Chat専用スペースを自動作成しました${input.chatSpaceUrl ? `（${input.chatSpaceUrl}）` : ''}`
            : input.chatProvisionStatus === 'already_exists'
                ? '✅ Google Chat専用スペースは既に作成済みです'
                : input.chatProvisionStatus === 'failed'
                    ? '⚠️ Google Chat自動作成が未完了です（管理画面から1クリック再実行してください）'
                    : 'ℹ️ Google Chat自動作成は保留中です（管理画面から実行してください）'

    const globalLine =
        input.globalChatStatus === 'invited'
            ? '✅ 【全体】業務連絡スペースへの自動招待を完了しました'
            : input.globalChatStatus === 'pending_approval'
                ? '🟡 登録メールと異なるGmailが指定されたため、【全体】業務連絡スペース招待は管理画面で1クリック承認待ちです'
                : null

    const lines = [
        '📣 *【コーチオンボーディング】初期入力（STEP1〜4）が完了しました*',
        '────────────────────────',
        `${safeName} コーチがプロフィール・契約3通・振込口座・稼働可能日時の入力をすべて完了しました。`,
        '*LINE管理者招待URLを発行してください*（CRMのLINE 3項目クイック登録へ入力すると自動でコーチへ案内が届きます）。',
        '',
        `*■ 対象コーチ*: ${safeName}`,
        ...(input.coachEmail ? [`*■ 登録メール*: ${input.coachEmail}`] : []),
        ...(input.googleChatEmail ? [`*■ Google Chat用Gmail*: ${input.googleChatEmail}`] : []),
        `*■ Google Chat自動処理*: ${chatLine}`,
        ...(globalLine ? [`*■ 【全体】スペース*: ${globalLine}`] : []),
        `*■ 完了日時*: ${timestamp}`,
        '',
        '━━━━━━━━━━━━━━━━━━━━━━━━',
        '▼ オンボーディング進捗・LINE 3項目登録／Chat承認画面',
        onboardingAdminUrl,
        ...(coachDetailUrl ? ['▼ コーチ詳細画面', coachDetailUrl] : []),
        '━━━━━━━━━━━━━━━━━━━━━━━━',
    ]

    return lines.join('\n')
}

export type Step4NotificationDispatchReason =
    | 'sent'
    | 'not_transition'
    | 'already_in_flight'
    | 'webhook_not_configured'
    | 'send_failed'

export interface Step4NotificationDispatchResult {
    sent: boolean
    reason: Step4NotificationDispatchReason
    notifiedAt?: string
    message?: string
}

export interface DispatchStep4ArrivalNotificationParams {
    coachId: string
    coachName: string
    coachEmail?: string | null
    googleChatEmail?: string | null
    previousProgress: CoachOnboardingProgressRecord | null
    nextProgress: CoachOnboardingProgressRecord
    justCompletedStep: OnboardingStepNumber
    isOverallCompleted?: boolean
    siteUrl?: string | null
    now?: Date
    chatProvisionStatus?: 'created' | 'already_exists' | 'skipped' | 'failed'
    globalChatStatus?: GlobalChatInviteStatus | null
    chatSpaceUrl?: string | null
    inFlightCoaches?: Set<string>
    resolveWebhookUrl: () => Promise<string | null>
    sendMessage: (webhookUrl: string, messageText: string) => Promise<boolean>
    onNotified: (notifiedAtIso: string) => Promise<void>
}

const defaultInFlightStep4Coaches = new Set<string>()

/**
 * ステップ4到達時の本部Google Chat通知を状態遷移・二重送信防止付きで実行するディスパッチャ。
 * 通知失敗時もオンボーディング保存フロー自体を破壊しないよう例外を外に漏らさない。
 */
export async function dispatchStep4ArrivalNotification(
    params: DispatchStep4ArrivalNotificationParams
): Promise<Step4NotificationDispatchResult> {
    const shouldNotify = shouldTriggerStep4ArrivalNotification({
        previousProgress: params.previousProgress,
        nextProgress: params.nextProgress,
        justCompletedStep: params.justCompletedStep,
        isOverallCompleted: params.isOverallCompleted,
    })

    if (!shouldNotify) {
        return { sent: false, reason: 'not_transition' }
    }

    const inFlight = params.inFlightCoaches ?? defaultInFlightStep4Coaches
    if (inFlight.has(params.coachId)) {
        return { sent: false, reason: 'already_in_flight' }
    }

    inFlight.add(params.coachId)
    try {
        const rawWebhookUrl = await params.resolveWebhookUrl()
        const trimmedRawWebhook = typeof rawWebhookUrl === 'string' ? rawWebhookUrl.trim() : ''
        const webhookUrl =
            sanitizeHttpUrl(trimmedRawWebhook) ??
            (/^spaces\/[A-Za-z0-9_-]{4,64}$/.test(trimmedRawWebhook) ? trimmedRawWebhook : null)
        if (!webhookUrl) {
            return { sent: false, reason: 'webhook_not_configured' }
        }

        const now = params.now ?? new Date()
        const message = buildStep4ArrivalNotificationMessage({
            coachName: params.coachName,
            coachEmail: params.coachEmail,
            googleChatEmail: params.googleChatEmail,
            coachId: params.coachId,
            siteUrl: params.siteUrl,
            reachedAt: now,
            chatProvisionStatus: params.chatProvisionStatus,
            globalChatStatus: params.globalChatStatus,
            chatSpaceUrl: params.chatSpaceUrl,
        })

        const sent = await params.sendMessage(webhookUrl, message)
        if (!sent) {
            return { sent: false, reason: 'send_failed', message }
        }

        const notifiedAtIso = now.toISOString()
        await params.onNotified(notifiedAtIso)

        return {
            sent: true,
            reason: 'sent',
            notifiedAt: notifiedAtIso,
            message,
        }
    } catch (err) {
        console.error('[coach-onboarding] dispatchStep4ArrivalNotification error:', err)
        return { sent: false, reason: 'send_failed' }
    } finally {
        inFlight.delete(params.coachId)
    }
}

