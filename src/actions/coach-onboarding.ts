'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { isValidEmailFormat, sanitizeEmail } from '@/lib/utils/emailValidation'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import {
    finalizeCoachInitialOnboardingIfReady,
    provisionCoachGoogleChatSpaces,
    provisionCoachLineAccount,
} from '@/lib/coach-provisioning'
import {
    sanitizeGoogleChatSpaceUrl,
    sanitizeLineAdminInviteUrl,
} from '@/lib/secret-crypto'
import {
    ONBOARDING_CONFIG_PREFIX,
    ONBOARDING_HQ_WEBHOOK_CONFIG_KEY,
    type AdminCoachOnboardingRow,
    type CoachAvailabilityItem,
    type CoachBankInfoData,
    type CoachOnboardingProgressRecord,
    type CoachTaxInfoData,
    type ComputedOnboardingSummary,
    type OnboardingStepNumber,
    type RawCoachProfileRow,
    buildAdminCoachOnboardingRows,
    computeOnboardingSummary,
    createEmptyOnboardingProgress,
    dispatchStep4ArrivalNotification,
    hasCompleteBankInfo,
    isAdminOnboardingRole,
    parseCoachBankInfo,
    parseCoachTaxInfo,
    parseOnboardingProgress,
    sanitizeHttpUrl,
    toNullableString,
    toSafeString,
} from '@/lib/coach-onboarding'

async function fetchAuthCreatedAtMap(
    adminClient: ReturnType<typeof createAdminClient>
): Promise<Map<string, string>> {
    const map = new Map<string, string>()
    try {
        const perPage = 1000
        const maxPages = 10
        for (let page = 1; page <= maxPages; page++) {
            const { data, error } = await adminClient.auth.admin.listUsers({
                page,
                perPage,
            })
            if (error || !data?.users) {
                if (error) {
                    console.warn('[coach-onboarding] auth.admin.listUsers warning:', error)
                }
                break
            }
            for (const u of data.users) {
                if (u.id && typeof u.created_at === 'string') {
                    map.set(u.id, u.created_at)
                }
            }
            if (data.users.length < perPage) {
                break
            }
        }
    } catch (err) {
        console.warn('[coach-onboarding] fetchAuthCreatedAtMap exception:', err)
    }
    return map
}

async function fetchAuthCreatedAtForUser(
    adminClient: ReturnType<typeof createAdminClient>,
    userId: string
): Promise<string | null> {
    try {
        const { data, error } = await adminClient.auth.admin.getUserById(userId)
        if (error) {
            console.warn('[coach-onboarding] auth.admin.getUserById warning:', error)
            return null
        }
        return toNullableString(data?.user?.created_at)
    } catch (err) {
        console.warn('[coach-onboarding] fetchAuthCreatedAtForUser exception:', err)
        return null
    }
}

async function readProgressRecord(
    adminClient: ReturnType<typeof createAdminClient>,
    coachId: string
): Promise<CoachOnboardingProgressRecord | null> {
    const { data } = await adminClient
        .from('app_configs')
        .select('value')
        .eq('key', `${ONBOARDING_CONFIG_PREFIX}${coachId}`)
        .maybeSingle()

    return parseOnboardingProgress(data?.value)
}

async function writeProgressRecord(
    adminClient: ReturnType<typeof createAdminClient>,
    coachId: string,
    record: CoachOnboardingProgressRecord
): Promise<{ error?: string }> {
    const { error } = await adminClient
        .from('app_configs')
        .upsert(
            {
                key: `${ONBOARDING_CONFIG_PREFIX}${coachId}`,
                value: JSON.stringify({
                    ...record,
                    schema_version: 2,
                }),
                description: `Onboarding progress & activation links for coach ${coachId}`,
                updated_at: new Date().toISOString(),
            },
            { onConflict: 'key' }
        )

    if (error) {
        console.error('[coach-onboarding] writeProgressRecord error:', error)
        return { error: error.message }
    }
    return {}
}

/**
 * 本部Google ChatスペースのWebhook URLを既存の運用設定から解決する。
 * 優先順位:
 * 1. app_configs (`coach_onboarding_hq_gchat_webhook`)
 * 2. 環境変数 `GOOGLE_CHAT_ONBOARDING_WEBHOOK_URL`
 * 3. `email_triggers` (`line_schedule_detected`) の Google Chat Webhook
 * 4. `google_chat_webhooks` のアクティブな本部スペース（「本部」優先→「公式ライン」/「日程調整」）
 * 5. 環境変数 `GOOGLE_CHAT_WEBHOOK_URL`
 */
async function resolveHqOnboardingWebhookUrl(
    adminClient: ReturnType<typeof createAdminClient>
): Promise<string | null> {
    // 1. 専用 app_configs キー（DBスキーマ変更なし・テストスペース切替にも利用可）
    try {
        const { data: dedicatedCfg } = await adminClient
            .from('app_configs')
            .select('value')
            .eq('key', ONBOARDING_HQ_WEBHOOK_CONFIG_KEY)
            .maybeSingle()

        const dedicatedUrl = sanitizeHttpUrl(dedicatedCfg?.value)
        if (dedicatedUrl) return dedicatedUrl
    } catch (err) {
        console.warn('[coach-onboarding] app_configs webhook lookup error:', err)
    }

    // 2. オンボーディング専用環境変数
    const envDedicated = sanitizeHttpUrl(process.env.GOOGLE_CHAT_ONBOARDING_WEBHOOK_URL)
    if (envDedicated) return envDedicated

    // 3. 既存の本部通知トリガー設定（email_triggers: line_schedule_detected）
    try {
        const { data: adminTrigger } = await adminClient
            .from('email_triggers')
            .select('google_chat_webhook_url, google_chat_enabled')
            .eq('id', 'line_schedule_detected')
            .maybeSingle()

        if (adminTrigger && adminTrigger.google_chat_enabled !== false) {
            const triggerUrl = sanitizeHttpUrl(adminTrigger.google_chat_webhook_url)
            if (triggerUrl) return triggerUrl
        }
    } catch (err) {
        console.warn('[coach-onboarding] email_triggers webhook lookup error:', err)
    }

    // 4. google_chat_webhooks マスタから本部スペースを検索
    try {
        const { data: webhooks } = await adminClient
            .from('google_chat_webhooks')
            .select('space_name, webhook_url')
            .eq('active', true)

        const validWebhooks = (webhooks ?? []).filter((wh) => {
            const name = wh.space_name || ''
            if (!name || name.startsWith('SP_') || name.includes('SP-Tracker') || name.includes('テスト')) {
                return false
            }
            return Boolean(sanitizeHttpUrl(wh.webhook_url))
        })

        const hqSpace = validWebhooks.find((wh) => (wh.space_name || '').includes('本部'))
        if (hqSpace) {
            return sanitizeHttpUrl(hqSpace.webhook_url)
        }

        const lineOrScheduleSpace = validWebhooks.find((wh) => {
            const name = wh.space_name || ''
            return name.includes('公式ライン') || name.includes('日程調整')
        })
        if (lineOrScheduleSpace) {
            return sanitizeHttpUrl(lineOrScheduleSpace.webhook_url)
        }
    } catch (err) {
        console.warn('[coach-onboarding] google_chat_webhooks lookup error:', err)
    }

    // 5. 既存の環境変数フォールバック
    return sanitizeHttpUrl(process.env.GOOGLE_CHAT_WEBHOOK_URL)
}

/**
 * ステップ3完了→ステップ4到達時に本部Google Chatへ通知する（状態遷移時のみ・二重送信防止）
 */
async function notifyStep4ArrivalIfNeeded(
    adminClient: ReturnType<typeof createAdminClient>,
    params: {
        coachId: string
        coachName: string
        coachEmail?: string | null
        googleChatEmail?: string | null
        previousProgress: CoachOnboardingProgressRecord | null
        nextProgress: CoachOnboardingProgressRecord
        justCompletedStep: OnboardingStepNumber
        isOverallCompleted?: boolean
        chatProvisionStatus?: 'created' | 'already_exists' | 'skipped' | 'failed'
        globalChatStatus?: 'invited' | 'pending_approval' | 'not_needed' | null
        chatSpaceUrl?: string | null
    }
) {
    return dispatchStep4ArrivalNotification({
        coachId: params.coachId,
        coachName: params.coachName,
        coachEmail: params.coachEmail,
        googleChatEmail: params.googleChatEmail,
        previousProgress: params.previousProgress,
        nextProgress: params.nextProgress,
        justCompletedStep: params.justCompletedStep,
        isOverallCompleted: params.isOverallCompleted,
        chatProvisionStatus: params.chatProvisionStatus,
        globalChatStatus: params.globalChatStatus,
        chatSpaceUrl: params.chatSpaceUrl,
        siteUrl: process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || null,
        resolveWebhookUrl: () => resolveHqOnboardingWebhookUrl(adminClient),
        sendMessage: (webhookUrl, messageText) => sendGoogleChatMessage(webhookUrl, messageText),
        onNotified: async (notifiedAtIso) => {
            const latest = (await readProgressRecord(adminClient, params.coachId)) ?? params.nextProgress
            await writeProgressRecord(adminClient, params.coachId, {
                ...latest,
                step4_notified_at: notifiedAtIso,
            })
        },
    })
}

function mergeStepCompletion(
    existing: CoachOnboardingProgressRecord | null,
    completedStep: OnboardingStepNumber,
    nextStep?: OnboardingStepNumber,
    extra?: Partial<CoachOnboardingProgressRecord>
): CoachOnboardingProgressRecord {
    const nowIso = new Date().toISOString()
    const base = existing ?? createEmptyOnboardingProgress(nowIso)
    const isV2 = base.schema_version === 2
    const initialSteps = (base.completed_steps || []).filter((s) => (isV2 ? true : s <= 3))
    const completedSet = new Set<OnboardingStepNumber>(initialSteps)
    if (base.availability_confirmed_at) completedSet.add(4)
    if (base.google_chat_joined_at) completedSet.add(5)
    if (base.line_admin_confirmed_at) completedSet.add(6)
    completedSet.add(completedStep)

    const sortedCompleted = Array.from(completedSet).sort((a, b) => a - b) as OnboardingStepNumber[]
    const derivedNext =
        nextStep ??
        (([1, 2, 3, 4, 5, 6] as OnboardingStepNumber[]).find((s) => !completedSet.has(s)) ?? 6)

    return {
        ...base,
        ...extra,
        schema_version: 2,
        updated_at: nowIso,
        current_step: derivedNext,
        completed_steps: sortedCompleted,
        step_completed_at: {
            ...base.step_completed_at,
            [String(completedStep)]: nowIso,
        },
    }
}

export interface FullCoachOnboardingData {
    profile: {
        id: string
        full_name: string | null
        full_name_kana: string | null
        email: string
        phone_number: string | null
        address: string | null
        avatar_url: string | null
        base_area: string | null
        line_admin_invite_url: string | null
        google_chat_email: string | null
        onboarding_completed_at: string | null
        created_at: string | null
        role: string | null
    }
    bankInfo: CoachBankInfoData
    taxInfo: CoachTaxInfoData
    availabilities: CoachAvailabilityItem[]
    contractTypes: string[]
    summary: ComputedOnboardingSummary
}

/**
 * コーチ自身のオンボーディング状態（全6ステップの進捗・口座・税務・契約・稼働枠・本部登録リンク）を取得する
 */
export async function getCoachOnboardingData(
    targetCoachId?: string
): Promise<{ success: boolean; data?: FullCoachOnboardingData; error?: string }> {
    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証情報が見つかりません。' }
        }

        const adminClient = createAdminClient()
        let coachId = user.id

        if (targetCoachId && targetCoachId !== user.id) {
            const { data: requester } = await supabase
                .from('profiles')
                .select('role')
                .eq('id', user.id)
                .single()

            if (!isAdminOnboardingRole(requester?.role)) {
                return { success: false, error: '権限がありません。' }
            }
            coachId = targetCoachId
        }

        const [
            { data: profile, error: profileError },
            { data: configs, error: configsError },
            { data: contracts, error: contractsError },
            { data: availabilities, error: availabilitiesError },
            authCreatedAt,
        ] = await Promise.all([
            adminClient.from('profiles').select('*').eq('id', coachId).single(),
            adminClient
                .from('app_configs')
                .select('key, value')
                .in('key', [
                    `${ONBOARDING_CONFIG_PREFIX}${coachId}`,
                    `coach_bank:${coachId}`,
                    `coach_tax:${coachId}`,
                ]),
            adminClient
                .from('coach_contracts')
                .select('contract_type')
                .eq('coach_id', coachId),
            adminClient
                .from('coach_availabilities')
                .select('id, day_of_week, time_of_day, area, notes')
                .eq('coach_id', coachId)
                .order('created_at', { ascending: true }),
            coachId === user.id
                ? Promise.resolve(toNullableString(user.created_at))
                : fetchAuthCreatedAtForUser(adminClient, coachId),
        ])

        if (profileError || !profile) {
            console.error('[coach-onboarding] getCoachOnboardingData profile error:', profileError)
            return { success: false, error: 'プロフィール情報が見つかりません。' }
        }

        if (configsError) {
            console.warn('[coach-onboarding] getCoachOnboardingData app_configs warning:', configsError)
        }
        if (contractsError) {
            console.warn('[coach-onboarding] getCoachOnboardingData coach_contracts warning:', contractsError)
        }
        if (availabilitiesError) {
            console.warn('[coach-onboarding] getCoachOnboardingData coach_availabilities warning:', availabilitiesError)
        }

        const configMap = new Map<string, unknown>()
        for (const c of configs ?? []) {
            if (typeof c?.key === 'string') {
                configMap.set(c.key, c.value)
            }
        }

        const progress = parseOnboardingProgress(configMap.get(`${ONBOARDING_CONFIG_PREFIX}${coachId}`))

        const fullName = toNullableString(profile.full_name)
        const fullNameKana = toNullableString(profile.full_name_kana)
        const email = toSafeString(profile.email) || toSafeString(user.email)
        const phoneNumber = toNullableString(profile.phone_number)
        const address = toNullableString(profile.address)
        const avatarUrl = toNullableString(profile.avatar_url)
        const baseArea = toNullableString(profile.base_area)
        const lineAdminInviteUrl = toNullableString(profile.line_admin_invite_url)
        const googleChatEmail = toNullableString(profile.google_chat_email)
        const onboardingCompletedAt = toNullableString(profile.onboarding_completed_at)
        const createdAt =
            toNullableString(profile.created_at) ??
            authCreatedAt ??
            toNullableString(profile.updated_at) ??
            null
        const role = toNullableString(profile.role)

        const bankInfo = parseCoachBankInfo(configMap.get(`coach_bank:${coachId}`), {
            bank_name: profile.bank_name,
            branch_name: profile.branch_name,
            account_type: profile.account_type,
            account_number: profile.account_number,
            account_holder_name: profile.account_holder_name ?? fullNameKana,
        })

        const taxInfo = parseCoachTaxInfo(configMap.get(`coach_tax:${coachId}`))

        const contractTypes = (contracts ?? [])
            .map((c) => toSafeString(c?.contract_type))
            .filter((t) => t.length > 0)
        const hasBankInfo = hasCompleteBankInfo(bankInfo)
        const availabilityList: CoachAvailabilityItem[] = (availabilities ?? [])
            .filter((a) => Boolean(a && typeof a.id === 'string'))
            .map((a) => ({
                id: a.id,
                day_of_week: toSafeString(a.day_of_week),
                time_of_day: toSafeString(a.time_of_day),
                area: toSafeString(a.area),
                notes: toNullableString(a.notes),
            }))

        const summary = computeOnboardingSummary({
            progress,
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
            contractTypes,
            hasBankInfo,
            availabilityCount: availabilityList.length,
        })

        return {
            success: true,
            data: {
                profile: {
                    id: profile.id,
                    full_name: fullName,
                    full_name_kana: fullNameKana,
                    email,
                    phone_number: phoneNumber,
                    address,
                    avatar_url: avatarUrl,
                    base_area: baseArea,
                    line_admin_invite_url: lineAdminInviteUrl,
                    google_chat_email: googleChatEmail,
                    onboarding_completed_at: onboardingCompletedAt,
                    created_at: createdAt,
                    role,
                },
                bankInfo,
                taxInfo,
                availabilities: availabilityList,
                contractTypes,
                summary,
            },
        }
    } catch (err: any) {
        console.error('[coach-onboarding] getCoachOnboardingData error:', err)
        return { success: false, error: err?.message || 'オンボーディング情報の取得に失敗しました。' }
    }
}

/**
 * ステップ1: プロフィール＆Google Chat用Gmail登録を保存し、サーバー側進捗を更新する
 */
export async function saveOnboardingProfileStep(input: {
    full_name: string
    full_name_kana?: string
    phone_number?: string
    avatar_url?: string
    base_area?: string
    google_chat_email?: string
}) {
    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証情報が見つかりません。再度ログインしてください。' }
        }

        const fullName = input.full_name?.trim()
        if (!fullName) {
            return { success: false, error: 'お名前（漢字）を入力してください。' }
        }

        let sanitizedGoogleChatEmail: string | undefined
        if (typeof input.google_chat_email === 'string' && input.google_chat_email.trim()) {
            const cleaned = sanitizeEmail(input.google_chat_email).toLowerCase()
            if (!isValidEmailFormat(cleaned)) {
                return { success: false, error: '有効なGoogleアカウント（Gmail）を入力してください。' }
            }
            sanitizedGoogleChatEmail = cleaned
        }

        const adminClient = createAdminClient()
        const updatePayload: Record<string, unknown> = {
            full_name: fullName,
            full_name_kana: input.full_name_kana?.trim() || null,
            phone_number: input.phone_number?.trim() || null,
            avatar_url: input.avatar_url?.trim() || null,
            base_area: input.base_area?.trim() || null,
        }
        if (sanitizedGoogleChatEmail) {
            updatePayload.google_chat_email = sanitizedGoogleChatEmail
        }

        const { error: updateError } = await adminClient
            .from('profiles')
            .update(updatePayload)
            .eq('id', user.id)

        if (updateError) {
            console.error('[coach-onboarding] profile update error:', updateError)
            return { success: false, error: 'プロフィールの保存に失敗しました。' }
        }

        const existing = await readProgressRecord(adminClient, user.id)
        const nextRecord = mergeStepCompletion(existing, 1)
        const writeRes = await writeProgressRecord(adminClient, user.id, nextRecord)
        if (writeRes.error) {
            return { success: false, error: '進捗の保存に失敗しました。' }
        }

        // STEP 2〜4が既に完了していて最後にSTEP 1を保存した場合の補完自動作成＆通知
        await finalizeCoachInitialOnboardingIfReady({
            coachId: user.id,
            justCompletedStep: 1,
            previousProgress: existing,
            nextProgress: nextRecord,
            googleChatEmailOverride: sanitizedGoogleChatEmail || null,
        })

        revalidatePath('/coach/onboarding')
        revalidatePath('/admin/coaches/onboarding')
        return { success: true }
    } catch (err: any) {
        console.error('[coach-onboarding] saveOnboardingProfileStep error:', err)
        return { success: false, error: err?.message || 'プロフィールの保存に失敗しました。' }
    }
}

/**
 * ステップ3: 報酬振込先口座および源泉徴収設定を保存し、サーバー側進捗を更新する
 */
export async function saveOnboardingBankAndTaxStep(input: {
    bank_name: string
    branch_name: string
    account_type: string
    account_number: string
    account_holder_name: string
    entity_type: 'individual' | 'corporation'
    invoice_number?: string
}) {
    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証情報が見つかりません。再度ログインしてください。' }
        }

        const bankName = input.bank_name?.trim()
        const branchName = input.branch_name?.trim()
        const accountNumber = input.account_number?.trim()
        const accountHolderName = input.account_holder_name?.trim()

        if (!bankName || !branchName || !accountNumber || !accountHolderName) {
            return { success: false, error: '銀行口座の必須項目をすべて入力してください。' }
        }

        const adminClient = createAdminClient()

        // 1. 口座情報を app_configs (`coach_bank:${user.id}`) に保存
        const bankPayload: CoachBankInfoData = {
            bank_name: bankName,
            branch_name: branchName,
            account_type: input.account_type || '普通',
            account_number: accountNumber,
            account_holder_name: accountHolderName,
        }

        const { error: bankError } = await adminClient.from('app_configs').upsert(
            {
                key: `coach_bank:${user.id}`,
                value: JSON.stringify(bankPayload),
                description: `Bank info for coach ${user.id} (Onboarding)`,
                updated_at: new Date().toISOString(),
            },
            { onConflict: 'key' }
        )

        if (bankError) {
            console.error('[coach-onboarding] bank save error:', bankError)
            return { success: false, error: '口座情報の保存に失敗しました。' }
        }

        // 2. 源泉徴収情報を app_configs (`coach_tax:${user.id}`) に保存（既存フォーマット互換）
        const taxEnabled = input.entity_type !== 'corporation'
        const invoiceNumber = input.invoice_number?.trim() || ''
        const taxPayload: CoachTaxInfoData = {
            enabled: taxEnabled,
            rate: 10.21,
            entity_type: input.entity_type,
            ...(invoiceNumber ? { invoice_number: invoiceNumber } : {}),
        }

        const { error: taxError } = await adminClient.from('app_configs').upsert(
            {
                key: `coach_tax:${user.id}`,
                value: JSON.stringify(taxPayload),
                description: `Tax settings for coach ${user.id} (Onboarding)`,
                updated_at: new Date().toISOString(),
            },
            { onConflict: 'key' }
        )

        if (taxError) {
            console.error('[coach-onboarding] tax save error:', taxError)
            return { success: false, error: '源泉徴収設定の保存に失敗しました。' }
        }

        // 3. 進捗更新 & STEP1〜4揃い時の補完発火
        const existing = await readProgressRecord(adminClient, user.id)
        const nextRecord = mergeStepCompletion(existing, 3)
        const writeRes = await writeProgressRecord(adminClient, user.id, nextRecord)
        if (writeRes.error) {
            return { success: false, error: '進捗の保存に失敗しました。' }
        }

        const initRes = await finalizeCoachInitialOnboardingIfReady({
            coachId: user.id,
            justCompletedStep: 3,
            previousProgress: existing,
            nextProgress: nextRecord,
        })

        revalidatePath('/coach/onboarding')
        revalidatePath('/admin/coaches/onboarding')
        return {
            success: true,
            step4Notified: initRes.step4Notified,
            step4NotifiedAt: initRes.step4NotifiedAt,
        }
    } catch (err: any) {
        console.error('[coach-onboarding] saveOnboardingBankAndTaxStep error:', err)
        return { success: false, error: err?.message || '口座・税務情報の保存に失敗しました。' }
    }
}

/**
 * ステップ4（稼働可能日時の登録完了）:
 * 稼働枠を確定し、条件を満たしていれば Google Chat 2スペースを自動作成・招待＆本部へ一括通知する
 */
export async function saveOnboardingAvailabilityStep4(): Promise<{
    success: boolean
    error?: string
    chatProvisioned?: boolean
    chatSpaceUrl?: string | null
    globalChatInviteStatus?: 'invited' | 'pending_approval' | 'not_needed' | null
    step4Notified?: boolean
    step4NotifiedAt?: string | null
}> {
    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証情報が見つかりません。再度ログインしてください。' }
        }

        const adminClient = createAdminClient()

        const { count: availabilityCount } = await adminClient
            .from('coach_availabilities')
            .select('id', { count: 'exact', head: true })
            .eq('coach_id', user.id)

        if (!availabilityCount || availabilityCount < 1) {
            return {
                success: false,
                error: '稼働可能日時を1件以上登録してから次へ進んでください。',
            }
        }

        const [{ data: coachProfile }, existing] = await Promise.all([
            adminClient
                .from('profiles')
                .select('full_name, email, google_chat_email, onboarding_completed_at')
                .eq('id', user.id)
                .maybeSingle(),
            readProgressRecord(adminClient, user.id),
        ])

        const nowIso = new Date().toISOString()
        const nextRecord = mergeStepCompletion(existing, 4, 5, {
            availability_confirmed_at: nowIso,
        })
        const writeRes = await writeProgressRecord(adminClient, user.id, nextRecord)
        if (writeRes.error) {
            return { success: false, error: '進捗の保存に失敗しました。' }
        }

        // Google Chat 2スペースの自動プロビジョニングを実行（失敗しても稼働枠保存は成功させる）
        let chatProvisioned = false
        let chatProvisionStatus: 'created' | 'already_exists' | 'skipped' | 'failed' = 'skipped'
        let chatSpaceUrl: string | null = nextRecord.google_chat_space_url ?? null
        let globalChatStatus: 'invited' | 'pending_approval' | 'not_needed' | null =
            nextRecord.global_chat_invite_status ?? null

        try {
            const provRes = await provisionCoachGoogleChatSpaces({
                coachId: user.id,
                actorType: 'system_onboarding',
            })
            if (provRes.success) {
                chatProvisioned = true
                chatProvisionStatus = provRes.spaceStatus || 'created'
                chatSpaceUrl = provRes.spaceUrl ?? chatSpaceUrl
                globalChatStatus = provRes.globalInviteStatus ?? globalChatStatus
            } else {
                chatProvisionStatus = 'failed'
            }
        } catch (provErr) {
            console.warn('[coach-onboarding] auto provision Google Chat warning:', provErr)
            chatProvisionStatus = 'failed'
        }

        // 本部Google Chatへの完了通知（STEP1〜4完了の初回遷移時のみ）
        const latestProgress = (await readProgressRecord(adminClient, user.id)) ?? nextRecord
        const notifyRes = await notifyStep4ArrivalIfNeeded(adminClient, {
            coachId: user.id,
            coachName: coachProfile?.full_name?.trim() || '名称未設定のコーチ',
            coachEmail: coachProfile?.email || user.email || null,
            googleChatEmail: coachProfile?.google_chat_email || null,
            previousProgress: existing,
            nextProgress: latestProgress,
            justCompletedStep: 4,
            isOverallCompleted: Boolean(coachProfile?.onboarding_completed_at),
            chatProvisionStatus,
            globalChatStatus,
            chatSpaceUrl,
        })

        revalidatePath('/coach/onboarding')
        revalidatePath('/admin/coaches/onboarding')
        revalidatePath(`/admin/coaches/${user.id}`)

        return {
            success: true,
            chatProvisioned,
            chatSpaceUrl,
            globalChatInviteStatus: globalChatStatus,
            step4Notified: notifyRes.sent,
            step4NotifiedAt: notifyRes.notifiedAt ?? latestProgress.step4_notified_at ?? null,
        }
    } catch (err: any) {
        console.error('[coach-onboarding] saveOnboardingAvailabilityStep4 error:', err)
        return { success: false, error: err?.message || '稼働枠の保存に失敗しました。' }
    }
}

/**
 * オンボーディング全体の最終完了（onboarding_completed_at 付与）に必要な全6ステップ要件をサーバー側で厳格検証する
 */
async function hasCompletedAllOnboardingRequirements(
    adminClient: ReturnType<typeof createAdminClient>,
    userId: string,
    nextRecord: CoachOnboardingProgressRecord,
    profile: {
        full_name?: unknown
        bank_name?: unknown
        branch_name?: unknown
        account_type?: unknown
        account_number?: unknown
        account_holder_name?: unknown
    } | null
): Promise<boolean> {
    const hasStep1 =
        nextRecord.completed_steps.includes(1) || Boolean(toNullableString(profile?.full_name))
    const hasChat =
        Boolean(nextRecord.google_chat_joined_at) || nextRecord.completed_steps.includes(5)
    const hasLine =
        Boolean(nextRecord.line_admin_confirmed_at) || nextRecord.completed_steps.includes(6)

    if (!hasStep1 || !hasChat || !hasLine) {
        return false
    }

    const [{ data: agreements }, { data: bankCfg }, { count: availabilityCount }] =
        await Promise.all([
            adminClient.from('coach_contracts').select('contract_type').eq('coach_id', userId),
            adminClient
                .from('app_configs')
                .select('value')
                .eq('key', `coach_bank:${userId}`)
                .maybeSingle(),
            adminClient
                .from('coach_availabilities')
                .select('id', { count: 'exact', head: true })
                .eq('coach_id', userId),
        ])

    const hasBasic = (agreements ?? []).some((a) => a.contract_type === 'basic_agreement')
    const hasMemo = (agreements ?? []).some((a) => a.contract_type === 'compensation_memorandum')
    const hasNda = (agreements ?? []).some((a) => a.contract_type === 'nda')
    const bankInfo = parseCoachBankInfo(bankCfg?.value, profile ?? undefined)
    const hasBank = hasCompleteBankInfo(bankInfo)
    const hasAvail = Boolean(availabilityCount && availabilityCount >= 1)

    return hasBasic && hasMemo && hasNda && hasBank && hasAvail
}

/**
 * ステップ6（最終ステップ）: 公式LINE管理者承認の完了を記録し、全条件が揃っていればオンボーディングを完了する
 * 本部が有効な招待URLを登録済みの場合のみ完了可能
 */
export async function confirmOnboardingLineAdminStep(): Promise<{
    success: boolean
    completedAll?: boolean
    error?: string
}> {
    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証情報が見つかりません。再度ログインしてください。' }
        }

        const adminClient = createAdminClient()
        const [{ data: profile }, existing] = await Promise.all([
            adminClient.from('profiles').select('*').eq('id', user.id).single(),
            readProgressRecord(adminClient, user.id),
        ])

        const effectiveUrl = sanitizeHttpUrl(
            existing?.line_admin_invite_url ?? toNullableString(profile?.line_admin_invite_url) ?? null
        )

        if (!effectiveUrl) {
            return {
                success: false,
                error: '公式LINEの管理者招待URLがまだ本部から登録されていません。登録完了後にお試しください。',
            }
        }

        const nowIso = new Date().toISOString()
        const nextRecord = mergeStepCompletion(existing, 6, undefined, {
            line_admin_confirmed_at: nowIso,
        })
        const writeRes = await writeProgressRecord(adminClient, user.id, nextRecord)
        if (writeRes.error) {
            return { success: false, error: '進捗の保存に失敗しました。' }
        }

        // 全6ステップ完了要件（STEP1・契約3通(NDA含む)・振込口座・稼働枠・Chat・LINE）を検証
        const isReadyToComplete = await hasCompletedAllOnboardingRequirements(
            adminClient,
            user.id,
            nextRecord,
            profile
        )

        let completedAll = false
        if (isReadyToComplete) {
            const { error: profileUpdateError } = await adminClient
                .from('profiles')
                .update({ onboarding_completed_at: nowIso })
                .eq('id', user.id)

            if (!profileUpdateError) {
                completedAll = true
            }
        }

        revalidatePath('/coach')
        revalidatePath('/coach/onboarding')
        revalidatePath('/admin/coaches')
        revalidatePath('/admin/coaches/onboarding')
        return { success: true, completedAll }
    } catch (err: any) {
        console.error('[coach-onboarding] confirmOnboardingLineAdminStep error:', err)
        return { success: false, error: err?.message || '更新に失敗しました。' }
    }
}

/**
 * ステップ5: Google Chatスペース参加（Gmail保存・未作成時自動作成＆参加完了記録）
 */
export async function saveOnboardingGoogleChatStep(input: {
    googleChatEmail: string
    confirmJoined: boolean
}): Promise<{
    success: boolean
    completedAll?: boolean
    chatSpaceUrl?: string | null
    error?: string
}> {
    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証情報が見つかりません。再度ログインしてください。' }
        }

        const sanitized = sanitizeEmail(input.googleChatEmail).toLowerCase()
        if (!sanitized || !isValidEmailFormat(sanitized)) {
            return { success: false, error: '有効なGoogleアカウント（Gmail）を入力してください。' }
        }

        const adminClient = createAdminClient()
        const { error: profileError } = await adminClient
            .from('profiles')
            .update({ google_chat_email: sanitized })
            .eq('id', user.id)

        if (profileError) {
            console.error('[coach-onboarding] google_chat_email update error:', profileError)
            return { success: false, error: 'Gmailアドレスの保存に失敗しました。' }
        }

        let existing = await readProgressRecord(adminClient, user.id)
        let spaceUrl = sanitizeHttpUrl(existing?.google_chat_space_url ?? null)

        // Gmailを保存したタイミングでまだ専用スペースが無ければ自動作成を試みる
        if (!spaceUrl) {
            try {
                const provRes = await provisionCoachGoogleChatSpaces({
                    coachId: user.id,
                    actorType: 'system_onboarding',
                    googleChatEmailOverride: sanitized,
                })
                if (provRes.success && provRes.spaceUrl) {
                    spaceUrl = provRes.spaceUrl
                    existing = await readProgressRecord(adminClient, user.id)
                }
            } catch {
                // 自動作成未準備時は既存フローへフォールバック
            }
        }

        if (input.confirmJoined) {
            if (!spaceUrl) {
                return {
                    success: false,
                    error: 'Google Chatスペースの参加リンクがまだ本部から登録されていません。Gmailのみ保存しました。',
                }
            }
            const nowIso = new Date().toISOString()
            const nextRecord = mergeStepCompletion(existing, 5, undefined, {
                google_chat_joined_at: nowIso,
            })
            const writeRes = await writeProgressRecord(adminClient, user.id, nextRecord)
            if (writeRes.error) {
                return { success: false, error: '進捗の保存に失敗しました。' }
            }

            // すでにSTEP6（LINE）等もすべて完了済みなら全体完了を確定
            let completedAll = false
            if (Boolean(nextRecord.line_admin_confirmed_at) || nextRecord.completed_steps.includes(6)) {
                const { data: profileForCheck } = await adminClient
                    .from('profiles')
                    .select('*')
                    .eq('id', user.id)
                    .maybeSingle()

                const isReadyToComplete = await hasCompletedAllOnboardingRequirements(
                    adminClient,
                    user.id,
                    nextRecord,
                    profileForCheck
                )
                if (isReadyToComplete) {
                    const { error: doneErr } = await adminClient
                        .from('profiles')
                        .update({ onboarding_completed_at: nowIso })
                        .eq('id', user.id)
                    if (!doneErr) completedAll = true
                }
            }

            revalidatePath('/coach')
            revalidatePath('/coach/onboarding')
            revalidatePath('/admin/coaches/onboarding')
            revalidatePath('/admin/coaches')
            return { success: true, completedAll, chatSpaceUrl: spaceUrl }
        } else {
            // Gmail保存のみの場合でも最終更新日時を更新しておく
            const nowIso = new Date().toISOString()
            const base = existing ?? createEmptyOnboardingProgress(nowIso)
            await writeProgressRecord(adminClient, user.id, {
                ...base,
                schema_version: 2,
                updated_at: nowIso,
            })
        }

        revalidatePath('/coach/onboarding')
        revalidatePath('/admin/coaches/onboarding')
        revalidatePath('/admin/coaches')
        return { success: true, chatSpaceUrl: spaceUrl }
    } catch (err: any) {
        console.error('[coach-onboarding] saveOnboardingGoogleChatStep error:', err)
        return { success: false, error: err?.message || '保存に失敗しました。' }
    }
}

/**
 * ステップ6: 稼働可能日時の登録完了＆オンボーディング全体の完了を確定する
 */
export async function completeOnboardingGuideStep6() {
    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証情報が見つかりません。再度ログインしてください。' }
        }

        const adminClient = createAdminClient()

        // 1. 契約同意ログ（基本契約・覚書）の存在を検証
        const { data: agreements, error: verifyError } = await adminClient
            .from('coach_contracts')
            .select('contract_type')
            .eq('coach_id', user.id)

        if (verifyError || !agreements) {
            return { success: false, error: '契約同意情報の確認に失敗しました。' }
        }

        const hasBasic = agreements.some((a) => a.contract_type === 'basic_agreement')
        const hasMemo = agreements.some((a) => a.contract_type === 'compensation_memorandum')
        if (!hasBasic || !hasMemo) {
            return {
                success: false,
                error: 'ステップ2の契約書・覚書への同意が完了していません。',
            }
        }

        // 2. 稼働可能枠が1件以上登録されているか確認
        const { count: availabilityCount } = await adminClient
            .from('coach_availabilities')
            .select('id', { count: 'exact', head: true })
            .eq('coach_id', user.id)

        if (!availabilityCount || availabilityCount < 1) {
            return {
                success: false,
                error: '稼働可能日時を1件以上登録してから完了してください。',
            }
        }

        const nowIso = new Date().toISOString()
        const existing = await readProgressRecord(adminClient, user.id)
        const nextRecord = mergeStepCompletion(existing, 4, 5, {
            availability_confirmed_at: nowIso,
        })

        const writeRes = await writeProgressRecord(adminClient, user.id, nextRecord)
        if (writeRes.error) {
            return { success: false, error: '進捗の保存に失敗しました。' }
        }

        const { error: profileUpdateError } = await adminClient
            .from('profiles')
            .update({ onboarding_completed_at: nowIso })
            .eq('id', user.id)

        if (profileUpdateError) {
            console.error('[coach-onboarding] onboarding_completed_at update error:', profileUpdateError)
            return { success: false, error: '完了ステータスの更新に失敗しました。' }
        }

        revalidatePath('/coach')
        revalidatePath('/coach/onboarding')
        revalidatePath('/admin/coaches')
        revalidatePath('/admin/coaches/onboarding')
        return { success: true }
    } catch (err: any) {
        console.error('[coach-onboarding] completeOnboardingGuideStep6 error:', err)
        return { success: false, error: err?.message || '完了処理に失敗しました。' }
    }
}

/**
 * 【管理者専用】全コーチのオンボーディング進捗一覧を取得する
 */
export async function getAdminCoachesOnboardingList(): Promise<{
    success: boolean
    rows?: AdminCoachOnboardingRow[]
    error?: string
}> {
    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証エラーが発生しました。' }
        }

        const { data: adminProfile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        if (!isAdminOnboardingRole(adminProfile?.role)) {
            return { success: false, error: '管理者権限が必要です。' }
        }

        const adminClient = createAdminClient()

        // profiles テーブルには created_at カラムが存在しないため、select('*') + full_name 順で取得し
        // 作成日時は auth.users.created_at（および profiles.updated_at）から安全に補完する
        const [
            { data: coaches, error: coachesError },
            { data: onboardingConfigs, error: onboardingConfigsError },
            { data: bankConfigs, error: bankConfigsError },
            { data: allContracts, error: contractsError },
            { data: allAvailabilities, error: availabilitiesError },
            authCreatedAtMap,
        ] = await Promise.all([
            adminClient
                .from('profiles')
                .select('*')
                .eq('role', 'coach')
                .order('full_name', { ascending: true }),
            adminClient
                .from('app_configs')
                .select('key, value')
                .like('key', `${ONBOARDING_CONFIG_PREFIX}%`),
            adminClient
                .from('app_configs')
                .select('key, value')
                .like('key', 'coach_bank:%'),
            adminClient.from('coach_contracts').select('coach_id, contract_type'),
            adminClient.from('coach_availabilities').select('coach_id'),
            fetchAuthCreatedAtMap(adminClient),
        ])

        if (coachesError) {
            console.error('[coach-onboarding] getAdminCoachesOnboardingList error:', coachesError)
            return { success: false, error: 'コーチ一覧の取得に失敗しました。' }
        }

        if (onboardingConfigsError) {
            console.warn('[coach-onboarding] onboardingConfigs warning:', onboardingConfigsError)
        }
        if (bankConfigsError) {
            console.warn('[coach-onboarding] bankConfigs warning:', bankConfigsError)
        }
        if (contractsError) {
            console.warn('[coach-onboarding] coach_contracts warning:', contractsError)
        }
        if (availabilitiesError) {
            console.warn('[coach-onboarding] coach_availabilities warning:', availabilitiesError)
        }

        const rows = buildAdminCoachOnboardingRows({
            coaches: (coaches ?? []) as RawCoachProfileRow[],
            onboardingConfigs,
            bankConfigs,
            contracts: allContracts,
            availabilities: allAvailabilities,
            authCreatedAtByCoachId: authCreatedAtMap,
            now: new Date(),
        })

        return { success: true, rows }
    } catch (err: any) {
        console.error('[coach-onboarding] getAdminCoachesOnboardingList exception:', err)
        return { success: false, error: err?.message || '一覧の取得に失敗しました。' }
    }
}

/**
 * 【管理者専用】コーチのステップ④（公式LINE管理者招待URL）とステップ⑤（Google Chatスペースリンク）を登録・更新する
 */
export async function updateCoachOnboardingLinksByAdmin(
    coachId: string,
    input: {
        lineAdminInviteUrl?: string | null
        googleChatSpaceUrl?: string | null
    }
): Promise<{ success: boolean; error?: string }> {
    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証エラーが発生しました。' }
        }

        const { data: adminProfile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        if (!isAdminOnboardingRole(adminProfile?.role)) {
            return { success: false, error: 'この操作には管理者権限が必要です。' }
        }

        const rawLine = input.lineAdminInviteUrl?.trim() ?? ''
        const rawChat = input.googleChatSpaceUrl?.trim() ?? ''

        const sanitizedLine = rawLine ? sanitizeLineAdminInviteUrl(rawLine) : null
        const sanitizedChat = rawChat ? sanitizeGoogleChatSpaceUrl(rawChat) : null

        if (rawLine && !sanitizedLine) {
            return {
                success: false,
                error: '公式LINE管理者招待URLは https://manager.line.biz/invitation/... から始まる有効なURLを入力してください。',
            }
        }
        if (rawChat && !sanitizedChat) {
            return {
                success: false,
                error: 'Google Chatスペースリンクは https://chat.google.com/... から始まる有効なURLを入力してください。',
            }
        }

        const adminClient = createAdminClient()
        const existing = await readProgressRecord(adminClient, coachId)
        const nowIso = new Date().toISOString()
        const base = existing ?? createEmptyOnboardingProgress(nowIso)

        const lineChanged = sanitizedLine !== (base.line_admin_invite_url ?? null)
        const chatChanged = sanitizedChat !== (base.google_chat_space_url ?? null)

        const nextRecord: CoachOnboardingProgressRecord = {
            ...base,
            line_admin_invite_url: sanitizedLine,
            line_admin_invite_updated_at: sanitizedLine
                ? lineChanged || !base.line_admin_invite_updated_at
                    ? nowIso
                    : base.line_admin_invite_updated_at
                : null,
            google_chat_space_url: sanitizedChat,
            google_chat_space_updated_at: sanitizedChat
                ? chatChanged || !base.google_chat_space_updated_at
                    ? nowIso
                    : base.google_chat_space_updated_at
                : null,
        }

        const writeRes = await writeProgressRecord(adminClient, coachId, nextRecord)
        if (writeRes.error) {
            return { success: false, error: '招待リンクの保存に失敗しました。' }
        }

        // 既存の profiles.line_admin_invite_url とも同期（既存画面との互換性を維持）
        const { error: profileSyncError } = await adminClient
            .from('profiles')
            .update({ line_admin_invite_url: sanitizedLine })
            .eq('id', coachId)

        if (profileSyncError) {
            console.warn('[coach-onboarding] profiles line_admin_invite_url sync warning:', profileSyncError)
        }

        revalidatePath('/admin/coaches')
        revalidatePath('/admin/coaches/onboarding')
        revalidatePath(`/admin/coaches/${coachId}`)
        revalidatePath('/coach/onboarding')
        return { success: true }
    } catch (err: any) {
        console.error('[coach-onboarding] updateCoachOnboardingLinksByAdmin error:', err)
        return { success: false, error: err?.message || '招待リンクの保存に失敗しました。' }
    }
}

/**
 * 【管理者専用】指定コーチのGoogle Chat 2スペースを自動作成・招待（または【全体】スペース招待を承認実行）する
 */
export async function triggerCoachGoogleChatProvisionByAdmin(
    coachId: string,
    options?: {
        googleChatEmail?: string | null
        approveGlobalInvite?: boolean
    }
) {
    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証エラーが発生しました。' }
        }

        const { data: adminProfile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        if (!isAdminOnboardingRole(adminProfile?.role)) {
            return { success: false, error: 'この操作には管理者権限が必要です。' }
        }

        const res = await provisionCoachGoogleChatSpaces({
            coachId,
            actorType: 'admin',
            actorId: user.id,
            googleChatEmailOverride: options?.googleChatEmail,
            approveGlobalInvite: options?.approveGlobalInvite,
        })

        if (res.success) {
            revalidatePath('/admin/coaches')
            revalidatePath('/admin/coaches/onboarding')
            revalidatePath(`/admin/coaches/${coachId}`)
            revalidatePath('/coach/onboarding')
            revalidatePath('/admin/webhooks')
        }

        return res
    } catch (err: any) {
        console.error('[coach-onboarding] triggerCoachGoogleChatProvisionByAdmin error:', err)
        return { success: false, error: err?.message || 'Google Chat自動作成に失敗しました。' }
    }
}

/**
 * 【管理者専用】LINE 3項目（＋任意Channel Secret）を一括登録し、Bot情報取得・Webhook設定＆検証・Chat紐付け・コーチ自動通知まで実行する
 */
export async function quickSetupCoachLineByAdmin(
    coachId: string,
    input: {
        channelAccessToken: string
        lineFriendUrl: string
        lineAdminInviteUrl: string
        channelSecret?: string | null
        sendCoachNotification?: boolean
    }
) {
    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証エラーが発生しました。' }
        }

        const { data: adminProfile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        if (!isAdminOnboardingRole(adminProfile?.role)) {
            return { success: false, error: 'この操作には管理者権限が必要です。' }
        }

        const res = await provisionCoachLineAccount({
            coachId,
            channelAccessToken: input.channelAccessToken,
            lineFriendUrl: input.lineFriendUrl,
            lineAdminInviteUrl: input.lineAdminInviteUrl,
            channelSecret: input.channelSecret,
            actorType: 'admin',
            actorId: user.id,
            sendCoachNotification: input.sendCoachNotification,
        })

        if (res.success) {
            revalidatePath('/admin/coaches')
            revalidatePath('/admin/coaches/onboarding')
            revalidatePath(`/admin/coaches/${coachId}`)
            revalidatePath('/coach/onboarding')
            revalidatePath('/admin/line-monitoring')
        }

        return res
    } catch (err: any) {
        console.error('[coach-onboarding] quickSetupCoachLineByAdmin error:', err)
        return { success: false, error: err?.message || 'LINE一括セットアップに失敗しました。' }
    }
}
