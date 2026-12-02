/**
 * コーチ・オンボーディングガイド 共通型定義・ステップ定義・進捗計算ユーティリティ
 * DBスキーマ変更を避けるため、既存の app_configs テーブル（key: `coach_onboarding:${coachId}`）に
 * JSONとして進捗および本部管理リンクを保存する方式を採用している。
 */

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
        title: 'プロフィール登録',
        shortTitle: 'プロフィール',
        description: '氏名・連絡先・顔写真・基本活動エリアを設定します。',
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
        key: 'line_admin',
        title: '公式LINE管理者承認',
        shortTitle: '公式LINE',
        description: '本部が発行した招待URLからコーチ専用公式LINEの管理者承認を行います。',
        estimatedMinutes: 2,
        requiresAdminActivation: true,
    },
    {
        step: 5,
        key: 'google_chat',
        title: 'Google Chatスペース参加',
        shortTitle: 'Google Chat',
        description: '本部連絡用Gmailを確認し、案内されたGoogle Chatスペースへ参加します。',
        estimatedMinutes: 2,
        requiresAdminActivation: true,
    },
    {
        step: 6,
        key: 'availability',
        title: '稼働可能日時の登録',
        shortTitle: '稼働枠登録',
        description: '指導可能な曜日・時間帯・エリアを登録してセットアップを完了します。',
        estimatedMinutes: 2,
    },
] as const

export interface CoachOnboardingProgressRecord {
    started_at: string
    updated_at: string
    current_step: OnboardingStepNumber
    completed_steps: OnboardingStepNumber[]
    step_completed_at: Record<string, string>
    line_admin_invite_url?: string | null
    line_admin_invite_updated_at?: string | null
    google_chat_space_url?: string | null
    google_chat_space_updated_at?: string | null
    line_admin_confirmed_at?: string | null
    google_chat_joined_at?: string | null
    availability_confirmed_at?: string | null
    /** ステップ3完了→ステップ4到達時に本部Google Chatへ通知した日時（二重送信防止用） */
    step4_notified_at?: string | null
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
    stagnantDays: number
    waitingAdminStep: 4 | 5 | null
    effectiveLineAdminUrl: string | null
    lineUrlUpdatedAt: string | null
    isLineUrlExpired: boolean
    effectiveGoogleChatSpaceUrl: string | null
    googleChatUrlUpdatedAt: string | null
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
 * 安全な http / https URL のみ許可（javascript: 等の悪意あるスキームを遮断）
 */
export function sanitizeHttpUrl(url?: string | null): string | null {
    if (!url) return null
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
        started_at: nowIso,
        updated_at: nowIso,
        current_step: 1,
        completed_steps: [],
        step_completed_at: {},
    }
}

export function parseOnboardingProgress(raw: string | null | undefined): CoachOnboardingProgressRecord | null {
    if (!raw) return null
    try {
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object') return null
        return {
            started_at: typeof parsed.started_at === 'string' ? parsed.started_at : new Date().toISOString(),
            updated_at: typeof parsed.updated_at === 'string' ? parsed.updated_at : new Date().toISOString(),
            current_step: ([1, 2, 3, 4, 5, 6].includes(parsed.current_step) ? parsed.current_step : 1) as OnboardingStepNumber,
            completed_steps: Array.isArray(parsed.completed_steps)
                ? parsed.completed_steps.filter((s: unknown): s is OnboardingStepNumber =>
                    typeof s === 'number' && s >= 1 && s <= 6
                )
                : [],
            step_completed_at: parsed.step_completed_at && typeof parsed.step_completed_at === 'object'
                ? parsed.step_completed_at
                : {},
            line_admin_invite_url: typeof parsed.line_admin_invite_url === 'string' ? parsed.line_admin_invite_url : null,
            line_admin_invite_updated_at: typeof parsed.line_admin_invite_updated_at === 'string' ? parsed.line_admin_invite_updated_at : null,
            google_chat_space_url: typeof parsed.google_chat_space_url === 'string' ? parsed.google_chat_space_url : null,
            google_chat_space_updated_at: typeof parsed.google_chat_space_updated_at === 'string' ? parsed.google_chat_space_updated_at : null,
            line_admin_confirmed_at: typeof parsed.line_admin_confirmed_at === 'string' ? parsed.line_admin_confirmed_at : null,
            google_chat_joined_at: typeof parsed.google_chat_joined_at === 'string' ? parsed.google_chat_joined_at : null,
            availability_confirmed_at: typeof parsed.availability_confirmed_at === 'string' ? parsed.availability_confirmed_at : null,
            step4_notified_at: typeof parsed.step4_notified_at === 'string' ? parsed.step4_notified_at : null,
        }
    } catch {
        return null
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
    const completedSet = new Set<OnboardingStepNumber>(progress?.completed_steps ?? [])

    // 既存DBデータからの自動補完（別画面や旧フローで完了済みの項目を反映）
    const hasBasic = input.contractTypes.includes('basic_agreement')
    const hasMemo = input.contractTypes.includes('compensation_memorandum')
    const hasNda = input.contractTypes.includes('nda')
    if (hasBasic && hasMemo && (hasNda || !!input.profile.onboarding_completed_at)) {
        completedSet.add(2)
    }
    if (input.hasBankInfo && completedSet.has(3)) {
        completedSet.add(3)
    }
    if (progress?.line_admin_confirmed_at) {
        completedSet.add(4)
    }
    if (progress?.google_chat_joined_at) {
        completedSet.add(5)
    }
    if (progress?.availability_confirmed_at || (input.profile.onboarding_completed_at && input.availabilityCount > 0)) {
        completedSet.add(6)
    }

    // 既にオンボーディング全体が完了している場合は全ステップ完了扱い
    const isOverallCompleted = !!input.profile.onboarding_completed_at
    if (isOverallCompleted) {
        for (const s of [1, 2, 3, 4, 5, 6] as OnboardingStepNumber[]) {
            completedSet.add(s)
        }
    }

    // 有効な招待URLの解決（app_configs優先、profiles.line_admin_invite_urlへフォールバック）
    const effectiveLineAdminUrl = sanitizeHttpUrl(
        progress?.line_admin_invite_url ?? input.profile.line_admin_invite_url ?? null
    )
    const lineUrlUpdatedAt = progress?.line_admin_invite_updated_at ?? null
    const lineExpired = effectiveLineAdminUrl ? isLineInviteUrlExpired(lineUrlUpdatedAt, now) : false

    const effectiveGoogleChatSpaceUrl = sanitizeHttpUrl(
        progress?.google_chat_space_url ?? null
    )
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
            def.step === 4
                ? Boolean(effectiveLineAdminUrl)
                : def.step === 5
                    ? Boolean(effectiveGoogleChatSpaceUrl)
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

        return {
            step: def.step,
            key: def.key,
            title: def.title,
            shortTitle: def.shortTitle,
            description: def.description,
            estimatedMinutes: def.estimatedMinutes,
            status,
            completedAt: progress?.step_completed_at?.[String(def.step)] ?? (isOverallCompleted ? input.profile.onboarding_completed_at ?? null : null),
            requiresAdminActivation: Boolean(def.requiresAdminActivation),
            isActivated,
        }
    })

    const completedCount = steps.filter((s) => s.status === 'completed').length
    const totalSteps = COACH_ONBOARDING_STEPS.length
    const remainingSteps = Math.max(0, totalSteps - completedCount)
    const progressPercent = Math.round((completedCount / totalSteps) * 100)

    const waitingAdminStep: 4 | 5 | null = isOverallCompleted
        ? null
        : currentStep === 4 && !effectiveLineAdminUrl
            ? 4
            : currentStep === 5 && !effectiveGoogleChatSpaceUrl
                ? 5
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
        stagnantDays,
        waitingAdminStep,
        effectiveLineAdminUrl,
        lineUrlUpdatedAt,
        isLineUrlExpired: lineExpired,
        effectiveGoogleChatSpaceUrl,
        googleChatUrlUpdatedAt,
        lastActivityAt,
        step4NotifiedAt: progress?.step4_notified_at ?? null,
    }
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
 * ステップ3完了→ステップ4到達の状態遷移で本部Google Chat通知を発火すべきか判定する。
 * - 既に通知済み（step4_notified_at が存在）なら二度と送信しない
 * - 既にステップ4完了済み / オンボーディング全体完了済みなら送信しない
 * - 進捗の状態遷移（ステップ3の初回完了、または current_step が 4 に遷移した初回）でのみ true を返す
 */
export function shouldTriggerStep4ArrivalNotification(
    input: Step4ArrivalTransitionInput
): boolean {
    if (input.isOverallCompleted) return false
    if (input.previousProgress?.step4_notified_at) return false
    if (input.nextProgress.step4_notified_at) return false
    if (
        input.nextProgress.completed_steps.includes(4) ||
        Boolean(input.nextProgress.line_admin_confirmed_at)
    ) {
        return false
    }

    const prevCompleted3 = input.previousProgress?.completed_steps.includes(3) ?? false
    const nextCompleted3 = input.nextProgress.completed_steps.includes(3)
    const prevCurrentStep = input.previousProgress?.current_step ?? 1
    const nextCurrentStep = input.nextProgress.current_step

    // ステップ3が未完了→完了に状態遷移した場合
    if (input.justCompletedStep === 3 && !prevCompleted3 && nextCompleted3) {
        return true
    }

    // ステップ3完了済みの状態で、他ステップ完了により current_step が 4 へ状態遷移した場合
    if (prevCurrentStep !== 4 && nextCurrentStep === 4 && nextCompleted3) {
        return true
    }

    return false
}

export interface Step4ArrivalMessageInput {
    coachName: string
    coachEmail?: string | null
    coachId?: string | null
    siteUrl?: string | null
    reachedAt?: Date
}

/**
 * ステップ4到達時の本部Google Chat通知メッセージを生成する
 * （コーチ名と「LINE管理者招待URLを発行してください」を必ず含む）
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

    const lines = [
        '📣 *【コーチオンボーディング】ステップ4（公式LINE管理者承認）に到達しました*',
        '────────────────────────',
        `${safeName} コーチがステップ3（報酬振込先・源泉徴収登録）を完了し、ステップ4に到達しました。`,
        '*LINE管理者招待URLを発行してください*（有効期限24時間のため、管理画面からご登録ください）。',
        '',
        `*■ 対象コーチ*: ${safeName}`,
        ...(input.coachEmail ? [`*■ メールアドレス*: ${input.coachEmail}`] : []),
        `*■ 到達日時*: ${timestamp}`,
        '',
        '━━━━━━━━━━━━━━━━━━━━━━━━',
        '▼ オンボーディング進捗・招待URL登録画面',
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
    previousProgress: CoachOnboardingProgressRecord | null
    nextProgress: CoachOnboardingProgressRecord
    justCompletedStep: OnboardingStepNumber
    isOverallCompleted?: boolean
    siteUrl?: string | null
    now?: Date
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
        const webhookUrl = sanitizeHttpUrl(rawWebhookUrl)
        if (!webhookUrl) {
            return { sent: false, reason: 'webhook_not_configured' }
        }

        const now = params.now ?? new Date()
        const message = buildStep4ArrivalNotificationMessage({
            coachName: params.coachName,
            coachEmail: params.coachEmail,
            coachId: params.coachId,
            siteUrl: params.siteUrl,
            reachedAt: now,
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

