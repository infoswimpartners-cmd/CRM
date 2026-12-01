'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { sanitizeEmail } from '@/lib/utils/emailValidation'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import {
    type AdminCoachOnboardingRow,
    type CoachAvailabilityItem,
    type CoachBankInfoData,
    type CoachOnboardingProgressRecord,
    type CoachTaxInfoData,
    type ComputedOnboardingSummary,
    type OnboardingStepNumber,
    ONBOARDING_HQ_WEBHOOK_CONFIG_KEY,
    computeOnboardingSummary,
    createEmptyOnboardingProgress,
    dispatchStep4ArrivalNotification,
    parseOnboardingProgress,
    sanitizeHttpUrl,
} from '@/lib/coach-onboarding'

const ONBOARDING_CONFIG_PREFIX = 'coach_onboarding:'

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
                value: JSON.stringify(record),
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
        previousProgress: CoachOnboardingProgressRecord | null
        nextProgress: CoachOnboardingProgressRecord
        justCompletedStep: OnboardingStepNumber
        isOverallCompleted?: boolean
    }
) {
    return dispatchStep4ArrivalNotification({
        coachId: params.coachId,
        coachName: params.coachName,
        coachEmail: params.coachEmail,
        previousProgress: params.previousProgress,
        nextProgress: params.nextProgress,
        justCompletedStep: params.justCompletedStep,
        isOverallCompleted: params.isOverallCompleted,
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
    const completedSet = new Set<OnboardingStepNumber>(base.completed_steps)
    completedSet.add(completedStep)

    const sortedCompleted = Array.from(completedSet).sort((a, b) => a - b) as OnboardingStepNumber[]
    const derivedNext =
        nextStep ??
        (([1, 2, 3, 4, 5, 6] as OnboardingStepNumber[]).find((s) => !completedSet.has(s)) ?? 6)

    return {
        ...base,
        ...extra,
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

            if (requester?.role !== 'admin') {
                return { success: false, error: '権限がありません。' }
            }
            coachId = targetCoachId
        }

        const [
            { data: profile, error: profileError },
            { data: configs },
            { data: contracts },
            { data: availabilities },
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
        ])

        if (profileError || !profile) {
            return { success: false, error: 'プロフィール情報が見つかりません。' }
        }

        const configMap = new Map<string, string>()
        for (const c of configs ?? []) {
            if (c.key && typeof c.value === 'string') {
                configMap.set(c.key, c.value)
            }
        }

        const progress = parseOnboardingProgress(configMap.get(`${ONBOARDING_CONFIG_PREFIX}${coachId}`))

        let bankInfo: CoachBankInfoData = {
            bank_name: '',
            branch_name: '',
            account_type: '普通',
            account_number: '',
            account_holder_name: profile.full_name_kana || '',
        }
        const rawBank = configMap.get(`coach_bank:${coachId}`)
        if (rawBank) {
            try {
                const parsedBank = JSON.parse(rawBank)
                bankInfo = {
                    bank_name: parsedBank.bank_name || '',
                    branch_name: parsedBank.branch_name || '',
                    account_type: parsedBank.account_type || '普通',
                    account_number: parsedBank.account_number || '',
                    account_holder_name: parsedBank.account_holder_name || profile.full_name_kana || '',
                }
            } catch {
                // ignore malformed json
            }
        }

        let taxInfo: CoachTaxInfoData = {
            enabled: true,
            rate: 10.21,
            entity_type: 'individual',
            invoice_number: '',
        }
        const rawTax = configMap.get(`coach_tax:${coachId}`)
        if (rawTax) {
            try {
                const parsedTax = JSON.parse(rawTax)
                const enabled = parsedTax.enabled !== false
                taxInfo = {
                    enabled,
                    rate: typeof parsedTax.rate === 'number' ? parsedTax.rate : 10.21,
                    entity_type:
                        parsedTax.entity_type === 'corporation' || !enabled
                            ? 'corporation'
                            : 'individual',
                    invoice_number: typeof parsedTax.invoice_number === 'string' ? parsedTax.invoice_number : '',
                }
            } catch {
                // ignore malformed json
            }
        }

        const contractTypes = (contracts ?? []).map((c) => c.contract_type).filter(Boolean)
        const hasBankInfo = Boolean(bankInfo.bank_name.trim() && bankInfo.account_number.trim())
        const availabilityList: CoachAvailabilityItem[] = (availabilities ?? []).map((a) => ({
            id: a.id,
            day_of_week: a.day_of_week,
            time_of_day: a.time_of_day,
            area: a.area,
            notes: a.notes,
        }))

        const summary = computeOnboardingSummary({
            progress,
            profile: {
                full_name: profile.full_name,
                full_name_kana: profile.full_name_kana,
                phone_number: profile.phone_number,
                base_area: profile.base_area,
                line_admin_invite_url: profile.line_admin_invite_url,
                google_chat_email: profile.google_chat_email,
                onboarding_completed_at: profile.onboarding_completed_at,
                created_at: profile.created_at,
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
                    full_name: profile.full_name,
                    full_name_kana: profile.full_name_kana,
                    email: profile.email || user.email || '',
                    phone_number: profile.phone_number,
                    address: profile.address,
                    avatar_url: profile.avatar_url,
                    base_area: profile.base_area,
                    line_admin_invite_url: profile.line_admin_invite_url,
                    google_chat_email: profile.google_chat_email,
                    onboarding_completed_at: profile.onboarding_completed_at,
                    created_at: profile.created_at,
                    role: profile.role,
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
 * ステップ1: プロフィール登録を保存し、サーバー側進捗を更新する
 */
export async function saveOnboardingProfileStep(input: {
    full_name: string
    full_name_kana?: string
    phone_number?: string
    avatar_url?: string
    base_area?: string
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

        const adminClient = createAdminClient()
        const { error: updateError } = await adminClient
            .from('profiles')
            .update({
                full_name: fullName,
                full_name_kana: input.full_name_kana?.trim() || null,
                phone_number: input.phone_number?.trim() || null,
                avatar_url: input.avatar_url?.trim() || null,
                base_area: input.base_area?.trim() || null,
            })
            .eq('id', user.id)

        if (updateError) {
            console.error('[coach-onboarding] profile update error:', updateError)
            return { success: false, error: 'プロフィールの保存に失敗しました。' }
        }

        const [{ data: profileMeta }, existing] = await Promise.all([
            adminClient
                .from('profiles')
                .select('email, onboarding_completed_at')
                .eq('id', user.id)
                .maybeSingle(),
            readProgressRecord(adminClient, user.id),
        ])
        const nextRecord = mergeStepCompletion(existing, 1)
        const writeRes = await writeProgressRecord(adminClient, user.id, nextRecord)
        if (writeRes.error) {
            return { success: false, error: '進捗の保存に失敗しました。' }
        }

        // ステップ3が既に完了していて今回ステップ4へ遷移した場合の補完通知（二重送信防止付き）
        await notifyStep4ArrivalIfNeeded(adminClient, {
            coachId: user.id,
            coachName: fullName,
            coachEmail: profileMeta?.email || user.email || null,
            previousProgress: existing,
            nextProgress: nextRecord,
            justCompletedStep: 1,
            isOverallCompleted: Boolean(profileMeta?.onboarding_completed_at),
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

        // 3. 進捗更新 & コーチ情報取得
        const [{ data: coachProfile }, existing] = await Promise.all([
            adminClient
                .from('profiles')
                .select('full_name, email, onboarding_completed_at')
                .eq('id', user.id)
                .maybeSingle(),
            readProgressRecord(adminClient, user.id),
        ])
        const nextRecord = mergeStepCompletion(existing, 3)
        const writeRes = await writeProgressRecord(adminClient, user.id, nextRecord)
        if (writeRes.error) {
            return { success: false, error: '進捗の保存に失敗しました。' }
        }

        // 4. ステップ3完了→ステップ4到達の本部Google Chat通知（状態遷移時のみ・二重送信防止）
        const notifyRes = await notifyStep4ArrivalIfNeeded(adminClient, {
            coachId: user.id,
            coachName: coachProfile?.full_name?.trim() || accountHolderName || '名称未設定のコーチ',
            coachEmail: coachProfile?.email || user.email || null,
            previousProgress: existing,
            nextProgress: nextRecord,
            justCompletedStep: 3,
            isOverallCompleted: Boolean(coachProfile?.onboarding_completed_at),
        })

        revalidatePath('/coach/onboarding')
        revalidatePath('/admin/coaches/onboarding')
        return {
            success: true,
            step4Notified: notifyRes.sent,
            step4NotifiedAt: notifyRes.notifiedAt ?? nextRecord.step4_notified_at ?? null,
        }
    } catch (err: any) {
        console.error('[coach-onboarding] saveOnboardingBankAndTaxStep error:', err)
        return { success: false, error: err?.message || '口座・税務情報の保存に失敗しました。' }
    }
}

/**
 * ステップ4: 公式LINE管理者承認の完了をサーバーに記録する
 * 本部が有効な招待URLを登録済みの場合のみ完了可能
 */
export async function confirmOnboardingLineAdminStep() {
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
            adminClient
                .from('profiles')
                .select('line_admin_invite_url')
                .eq('id', user.id)
                .single(),
            readProgressRecord(adminClient, user.id),
        ])

        const effectiveUrl = sanitizeHttpUrl(
            existing?.line_admin_invite_url ?? profile?.line_admin_invite_url ?? null
        )

        if (!effectiveUrl) {
            return {
                success: false,
                error: '公式LINEの管理者招待URLがまだ本部から登録されていません。登録完了後にお試しください。',
            }
        }

        const nowIso = new Date().toISOString()
        const nextRecord = mergeStepCompletion(existing, 4, undefined, {
            line_admin_confirmed_at: nowIso,
        })
        const writeRes = await writeProgressRecord(adminClient, user.id, nextRecord)
        if (writeRes.error) {
            return { success: false, error: '進捗の保存に失敗しました。' }
        }

        revalidatePath('/coach/onboarding')
        revalidatePath('/admin/coaches/onboarding')
        return { success: true }
    } catch (err: any) {
        console.error('[coach-onboarding] confirmOnboardingLineAdminStep error:', err)
        return { success: false, error: err?.message || '更新に失敗しました。' }
    }
}

/**
 * ステップ5: Google Chatスペース参加（Gmail保存＆参加完了記録）
 */
export async function saveOnboardingGoogleChatStep(input: {
    googleChatEmail: string
    confirmJoined: boolean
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

        const sanitized = sanitizeEmail(input.googleChatEmail)
        if (!sanitized || !sanitized.includes('@')) {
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

        const existing = await readProgressRecord(adminClient, user.id)
        const spaceUrl = sanitizeHttpUrl(existing?.google_chat_space_url ?? null)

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
        } else {
            // Gmail保存のみの場合でも最終更新日時を更新しておく
            const nowIso = new Date().toISOString()
            const base = existing ?? createEmptyOnboardingProgress(nowIso)
            await writeProgressRecord(adminClient, user.id, {
                ...base,
                updated_at: nowIso,
            })
        }

        revalidatePath('/coach/onboarding')
        revalidatePath('/admin/coaches/onboarding')
        revalidatePath('/admin/coaches')
        return { success: true }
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
        const nextRecord = mergeStepCompletion(existing, 6, 6, {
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

        if (adminProfile?.role !== 'admin') {
            return { success: false, error: '管理者権限が必要です。' }
        }

        const adminClient = createAdminClient()

        const [
            { data: coaches, error: coachesError },
            { data: onboardingConfigs },
            { data: bankConfigs },
            { data: allContracts },
            { data: allAvailabilities },
        ] = await Promise.all([
            adminClient
                .from('profiles')
                .select(
                    'id, full_name, full_name_kana, email, avatar_url, status, role, created_at, onboarding_completed_at, phone_number, base_area, line_admin_invite_url, google_chat_email'
                )
                .eq('role', 'coach')
                .order('created_at', { ascending: false }),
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
        ])

        if (coachesError) {
            console.error('[coach-onboarding] getAdminCoachesOnboardingList error:', coachesError)
            return { success: false, error: 'コーチ一覧の取得に失敗しました。' }
        }

        const progressMap = new Map<string, CoachOnboardingProgressRecord>()
        for (const cfg of onboardingConfigs ?? []) {
            const coachId = cfg.key.replace(ONBOARDING_CONFIG_PREFIX, '')
            const parsed = parseOnboardingProgress(cfg.value)
            if (parsed) progressMap.set(coachId, parsed)
        }

        const bankSet = new Set<string>()
        for (const cfg of bankConfigs ?? []) {
            const coachId = cfg.key.replace('coach_bank:', '')
            try {
                const parsed = JSON.parse(cfg.value)
                if (parsed?.bank_name && parsed?.account_number) {
                    bankSet.add(coachId)
                }
            } catch {
                // ignore
            }
        }

        const contractsMap = new Map<string, string[]>()
        for (const c of allContracts ?? []) {
            const list = contractsMap.get(c.coach_id) ?? []
            list.push(c.contract_type)
            contractsMap.set(c.coach_id, list)
        }

        const availabilityCountMap = new Map<string, number>()
        for (const a of allAvailabilities ?? []) {
            availabilityCountMap.set(a.coach_id, (availabilityCountMap.get(a.coach_id) ?? 0) + 1)
        }

        const now = new Date()
        const rows: AdminCoachOnboardingRow[] = (coaches ?? []).map((coach) => {
            const summary = computeOnboardingSummary({
                progress: progressMap.get(coach.id) ?? null,
                profile: {
                    full_name: coach.full_name,
                    full_name_kana: coach.full_name_kana,
                    phone_number: coach.phone_number,
                    base_area: coach.base_area,
                    line_admin_invite_url: coach.line_admin_invite_url,
                    google_chat_email: coach.google_chat_email,
                    onboarding_completed_at: coach.onboarding_completed_at,
                    created_at: coach.created_at,
                },
                contractTypes: contractsMap.get(coach.id) ?? [],
                hasBankInfo: bankSet.has(coach.id),
                availabilityCount: availabilityCountMap.get(coach.id) ?? 0,
                now,
            })

            return {
                coachId: coach.id,
                fullName: coach.full_name || '名称未設定',
                email: coach.email || '',
                avatarUrl: coach.avatar_url || null,
                status: coach.status || null,
                createdAt: coach.created_at || null,
                onboardingCompletedAt: coach.onboarding_completed_at || null,
                googleChatEmail: coach.google_chat_email || null,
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
            return b.summary.stagnantDays - a.summary.stagnantDays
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

        if (adminProfile?.role !== 'admin') {
            return { success: false, error: 'この操作には管理者権限が必要です。' }
        }

        const rawLine = input.lineAdminInviteUrl?.trim() ?? ''
        const rawChat = input.googleChatSpaceUrl?.trim() ?? ''

        const sanitizedLine = rawLine ? sanitizeHttpUrl(rawLine) : null
        const sanitizedChat = rawChat ? sanitizeHttpUrl(rawChat) : null

        if (rawLine && !sanitizedLine) {
            return {
                success: false,
                error: '公式LINE管理者招待URLは https:// から始まる有効なURLを入力してください。',
            }
        }
        if (rawChat && !sanitizedChat) {
            return {
                success: false,
                error: 'Google Chatスペースリンクは https:// から始まる有効なURLを入力してください。',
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
