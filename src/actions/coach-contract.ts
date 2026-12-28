'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { sanitizeEmail } from '@/lib/utils/emailValidation'
import { persistCoachContractAgreementCore } from '@/lib/coach-contract-agreement'
import {
    normalizeOverrideCoachRank,
    type AgreedRewardRateMode,
    type CoachContractRateSnapshot,
} from '@/lib/coach-contract-reward'

export interface AgreeContractsInput {
    signerName: string
    signerAddress: string
    includeNda?: boolean
    /** 画面表示時点の override_coach_rank（任意：指定時はサーバー値との不整合を検知） */
    expectedOverrideCoachRank?: number | null
}

export interface ContractAgreementRecord {
    id: string
    contract_type: string
    version: string
    signer_name: string
    signer_address: string
    ip_address: string
    user_agent: string
    agreed_at: string
    agreed_reward_rate?: number | null
    agreed_rate_mode?: AgreedRewardRateMode | null
}

/**
 * 業務委託基本契約書・報酬に関する覚書・秘密保持契約書（NDA）への同意ログを安全に記録する
 * 改ざん防止のため、サーバー側でService Roleを用いて正確なタイムスタンプ・IP・UAとともに挿入する
 */
export async function agreeToCoachContracts(input: AgreeContractsInput) {
    try {
        const supabase = await createClient()
        const { data: { user }, error: authError } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証情報が見つかりません。再度ログインしてください。' }
        }

        const trimmedName = input.signerName?.trim()
        const trimmedAddress = input.signerAddress?.trim()

        if (!trimmedName || !trimmedAddress) {
            return { success: false, error: '署名者氏名と現住所を入力してください。' }
        }

        if (trimmedName.length > 100) {
            return { success: false, error: '氏名は100文字以内で入力してください。' }
        }

        if (trimmedAddress.length > 300) {
            return { success: false, error: '現住所は300文字以内で入力してください。' }
        }

        // リクエストヘッダーからIPアドレスとユーザーエージェントを正確に取得（x-real-ip優先）
        const headersList = await headers()
        const realIp = headersList.get('x-real-ip')
        const forwardedFor = headersList.get('x-forwarded-for')
        const ipAddress = realIp || (forwardedFor ? forwardedFor.split(',')[0].trim() : 'unknown')
        const userAgent = headersList.get('user-agent') || 'unknown'
        const agreedAt = new Date().toISOString()
        const version = '2026-06'
        const includeNda = input.includeNda !== false

        // 改ざん防止のため、Service Role経由でサーバー保存済みの override_coach_rank を取得し coach_contracts へ挿入
        const adminClient = createAdminClient()
        const persistRes = await persistCoachContractAgreementCore({
            coachId: user.id,
            signerName: trimmedName,
            signerAddress: trimmedAddress,
            includeNda,
            ipAddress,
            userAgent,
            agreedAt,
            version,
            expectedOverrideCoachRank: input.expectedOverrideCoachRank,
            fetchCoachOverrideRank: async (coachId) => {
                const { data: coachProfile, error: profileFetchError } = await adminClient
                    .from('profiles')
                    .select('override_coach_rank')
                    .eq('id', coachId)
                    .maybeSingle()

                if (profileFetchError || !coachProfile) {
                    console.error('Failed to fetch coach override_coach_rank:', profileFetchError)
                    return {
                        overrideCoachRank: null,
                        error: profileFetchError?.message || 'profile_not_found',
                    }
                }
                return {
                    overrideCoachRank: normalizeOverrideCoachRank(coachProfile.override_coach_rank),
                }
            },
            insertContracts: async (rows) => {
                const { error: insertError } = await adminClient
                    .from('coach_contracts')
                    .insert(rows)
                if (insertError) {
                    console.error('Failed to insert coach_contracts:', insertError)
                }
                return { error: insertError }
            },
            appendFallbackRateSnapshot: async (snapshot: CoachContractRateSnapshot) => {
                try {
                    const { parseOnboardingProgress, createEmptyOnboardingProgress, ONBOARDING_CONFIG_PREFIX } =
                        await import('@/lib/coach-onboarding')
                    const configKey = `${ONBOARDING_CONFIG_PREFIX}${user.id}`
                    const { data: existingCfg } = await adminClient
                        .from('app_configs')
                        .select('value')
                        .eq('key', configKey)
                        .maybeSingle()

                    const base = parseOnboardingProgress(existingCfg?.value) ?? createEmptyOnboardingProgress(agreedAt)
                    const existingSnapshots = base.contract_rate_snapshots ?? []
                    const deduped = existingSnapshots.filter((s) => s.agreed_at !== snapshot.agreed_at)
                    const nextRecord = {
                        ...base,
                        schema_version: 2 as const,
                        updated_at: agreedAt,
                        contract_rate_snapshots: [...deduped, snapshot],
                    }
                    const { error: upsertError } = await adminClient.from('app_configs').upsert(
                        {
                            key: configKey,
                            value: JSON.stringify(nextRecord),
                            description: `Onboarding progress & activation links for coach ${user.id}`,
                            updated_at: agreedAt,
                        },
                        { onConflict: 'key' }
                    )
                    return { error: upsertError?.message || null }
                } catch (err: unknown) {
                    const message = err instanceof Error ? err.message : 'fallback_snapshot_error'
                    return { error: message }
                }
            },
        })

        if (!persistRes.success) {
            return { success: false, error: persistRes.error || '契約同意ログの保存に失敗しました。管理者に連絡してください。' }
        }

        // profiles テーブルの氏名・現住所を同期更新
        const { error: profileError } = await adminClient
            .from('profiles')
            .update({
                full_name: trimmedName,
                address: trimmedAddress,
            })
            .eq('id', user.id)

        if (profileError) {
            console.warn('Failed to update profiles address:', profileError)
        }

        // オンボーディング進捗（ステップ2完了）を app_configs に同期保存（NDA含む3通完了時のみSTEP 2完了扱い）
        if (includeNda) {
            try {
                const { parseOnboardingProgress, createEmptyOnboardingProgress } = await import('@/lib/coach-onboarding')
                const { finalizeCoachInitialOnboardingIfReady, tryFinalizeOverallOnboardingIfMet } = await import('@/lib/coach-provisioning')
                const configKey = `coach_onboarding:${user.id}`
                const { data: existingCfg } = await adminClient
                    .from('app_configs')
                    .select('value')
                    .eq('key', configKey)
                    .maybeSingle()

                const existingParsed = parseOnboardingProgress(existingCfg?.value)
                const base = existingParsed ?? createEmptyOnboardingProgress(agreedAt)
                const isV2 = base.schema_version === 2
                const completedSet = new Set(
                    (base.completed_steps ?? []).filter((s) => (isV2 ? true : s <= 3))
                )
                if (base.availability_confirmed_at) completedSet.add(4)
                if (base.google_chat_joined_at) completedSet.add(5)
                if (base.line_admin_confirmed_at) completedSet.add(6)
                completedSet.add(2)
                const sortedCompleted = Array.from(completedSet).sort((a, b) => a - b)
                const nextStep = ([1, 2, 3, 4, 5, 6] as const).find((s) => !completedSet.has(s)) ?? 6

                const savedRecord = {
                    ...base,
                    schema_version: 2 as const,
                    updated_at: agreedAt,
                    current_step: nextStep,
                    completed_steps: sortedCompleted,
                    step_completed_at: {
                        ...base.step_completed_at,
                        '2': agreedAt,
                    },
                }

                await adminClient.from('app_configs').upsert(
                    {
                        key: configKey,
                        value: JSON.stringify(savedRecord),
                        description: `Onboarding progress & activation links for coach ${user.id}`,
                        updated_at: agreedAt,
                    },
                    { onConflict: 'key' }
                )

                // STEP 1・3・4が既に完了していて最後にSTEP 2（契約）を完了した場合の補完自動作成＆通知
                await finalizeCoachInitialOnboardingIfReady({
                    coachId: user.id,
                    justCompletedStep: 2,
                    previousProgress: existingParsed,
                    nextProgress: savedRecord,
                })
                await tryFinalizeOverallOnboardingIfMet(user.id, savedRecord)
            } catch (progressErr) {
                console.warn('Failed to sync step 2 onboarding progress:', progressErr)
            }
        }

        revalidatePath('/coach')
        revalidatePath('/coach/onboarding')
        revalidatePath('/settings')
        revalidatePath('/admin/coaches/onboarding')
        revalidatePath(`/admin/coaches/${user.id}`)
        return {
            success: true,
            agreedAt,
            agreedRewardRate: persistRes.agreedRewardRate ?? null,
            agreedRateMode: persistRes.agreedRateMode,
        }
    } catch (err: any) {
        console.error('agreeToCoachContracts error:', err)
        return { success: false, error: err?.message || '契約同意処理に失敗しました。' }
    }
}

/**
 * 初回オンボーディング完了をマークする
 * セキュリティ検証: DB内に基本契約・覚書の両方の同意ログが実在することを検証した上で完了を認める
 */
export async function completeCoachOnboarding(googleChatEmail?: string) {
    try {
        const supabase = await createClient()
        const { data: { user }, error: authError } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証情報が見つかりません。' }
        }

        const adminClient = createAdminClient()
        if (googleChatEmail?.trim()) {
            await adminClient
                .from('profiles')
                .update({ google_chat_email: googleChatEmail.trim().toLowerCase() })
                .eq('id', user.id)
        }

        const { parseOnboardingProgress, createEmptyOnboardingProgress } = await import('@/lib/coach-onboarding')
        const { tryFinalizeOverallOnboardingIfMet } = await import('@/lib/coach-provisioning')
        const { data: cfg } = await adminClient
            .from('app_configs')
            .select('value')
            .eq('key', `coach_onboarding:${user.id}`)
            .maybeSingle()

        const currentProgress = parseOnboardingProgress(cfg?.value) ?? createEmptyOnboardingProgress()
        const completedAll = await tryFinalizeOverallOnboardingIfMet(user.id, currentProgress)

        if (!completedAll) {
            return {
                success: false,
                error: '全6ステップ（プロフィール・契約3通(NDA含む)・振込口座・稼働枠・Google Chat・公式LINE）の完了が必要です。',
            }
        }

        revalidatePath('/coach')
        revalidatePath('/coach/onboarding')
        revalidatePath('/admin/coaches')
        return { success: true }
    } catch (err: any) {
        console.error('completeCoachOnboarding error:', err)
        return { success: false, error: err?.message || '処理中にエラーが発生しました。' }
    }
}

/**
 * コーチのGoogleチャット招待用Gmailアドレスを保存する
 */
export async function updateCoachGoogleChatEmail(email: string) {
    try {
        const supabase = await createClient()
        const { data: { user }, error: authError } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証情報が見つかりません。' }
        }

        const sanitized = sanitizeEmail(email)
        if (!sanitized) {
            return { success: false, error: '有効なメールアドレスを入力してください。' }
        }

        const adminClient = createAdminClient()
        const { error } = await adminClient
            .from('profiles')
            .update({
                google_chat_email: sanitized
            })
            .eq('id', user.id)

        if (error) {
            console.error('Failed to update google_chat_email:', error)
            return { success: false, error: 'Googleチャット用メールアドレスの保存に失敗しました。' }
        }

        revalidatePath('/coach/onboarding')
        revalidatePath('/admin/coaches')
        return { success: true }
    } catch (err: any) {
        console.error('updateCoachGoogleChatEmail error:', err)
        return { success: false, error: err?.message || '処理中にエラーが発生しました。' }
    }
}

/**
 * コーチの契約同意ステータスを取得する
 */
export async function getCoachContractStatus(coachId: string) {
    try {
        const supabase = await createClient()

        const { data, error } = await supabase
            .from('coach_contracts')
            .select('*')
            .eq('coach_id', coachId)
            .order('agreed_at', { ascending: false })

        if (error) {
            return { success: false, contracts: [] as ContractAgreementRecord[], error: error.message }
        }

        return { success: true, contracts: (data || []) as ContractAgreementRecord[] }
    } catch (err: any) {
        return { success: false, contracts: [] as ContractAgreementRecord[], error: err?.message }
    }
}

/**
 * 【管理者専用】コーチのオンボーディング完了ステータスを手動で切り替える
 * （既存コーチの救済や、面談済みコーチの個別対応用）
 */
export async function toggleCoachOnboardingStatusByAdmin(coachId: string, completed: boolean) {
    try {
        const supabase = await createClient()
        const { data: { user }, error: authError } = await supabase.auth.getUser()

        if (authError || !user) {
            return { success: false, error: '認証エラーが発生しました。' }
        }

        // 管理者権限チェック
        const { data: adminProfile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        const { isAdminOnboardingRole, ONBOARDING_CONFIG_PREFIX, parseOnboardingProgress, createEmptyOnboardingProgress } =
            await import('@/lib/coach-onboarding')

        if (!adminProfile || !isAdminOnboardingRole(adminProfile.role)) {
            return { success: false, error: 'この操作には管理者権限が必要です。' }
        }

        const nowIso = new Date().toISOString()
        const adminClient = createAdminClient()
        const { error: updateError } = await adminClient
            .from('profiles')
            .update({
                onboarding_completed_at: completed ? nowIso : null
            })
            .eq('id', coachId)

        if (updateError) {
            console.error('Failed to toggle onboarding status:', updateError)
            return { success: false, error: 'オンボーディング状態の更新に失敗しました。' }
        }

        // 例外手動完了の監査メタデータを app_configs に記録（google_chat_joined_at は偽装しない）
        try {
            const configKey = `${ONBOARDING_CONFIG_PREFIX}${coachId}`
            const { data: existingCfg } = await adminClient
                .from('app_configs')
                .select('value')
                .eq('key', configKey)
                .maybeSingle()

            const existingParsed = parseOnboardingProgress(existingCfg?.value)
            if (existingParsed || completed) {
                const base = existingParsed ?? createEmptyOnboardingProgress(nowIso)
                const nextRecord = {
                    ...base,
                    schema_version: 2 as const,
                    updated_at: nowIso,
                    onboarding_manual_override_at: completed ? nowIso : null,
                    onboarding_manual_override_by: completed ? user.id : null,
                }
                await adminClient.from('app_configs').upsert(
                    {
                        key: configKey,
                        value: JSON.stringify(nextRecord),
                        description: `Onboarding progress & activation links for coach ${coachId}`,
                        updated_at: nowIso,
                    },
                    { onConflict: 'key' }
                )
            }
        } catch (metaErr) {
            console.warn('Failed to update manual override metadata:', metaErr)
        }

        revalidatePath(`/admin/coaches/${coachId}`)
        revalidatePath('/admin/coaches')
        revalidatePath('/admin/coaches/onboarding')
        revalidatePath('/coach')
        revalidatePath('/coach/onboarding')
        return { success: true }
    } catch (err: any) {
        console.error('toggleCoachOnboardingStatusByAdmin error:', err)
        return { success: false, error: err?.message || '処理中にエラーが発生しました。' }
    }
}
