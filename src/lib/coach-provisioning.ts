import crypto from 'crypto'
import { addHours } from 'date-fns'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import {
    GLOBAL_COACH_CHAT_SPACE_ID,
    GLOBAL_COACH_CHAT_SPACE_URL,
    createCoachDedicatedSpace,
    inviteMemberToSpace,
    postMessageToSpaceViaApi,
    sanitizeSpaceDisplayName,
} from '@/lib/google-chat-api'
import {
    isGoogleChatSpaceResourceName,
    sanitizeGoogleChatSpaceUrl,
    sanitizeLineAdminInviteUrl,
    sanitizeLineFriendUrl,
    validateCoachRank,
} from '@/lib/secret-crypto'
import {
    ONBOARDING_CONFIG_PREFIX,
    type CoachOnboardingProgressRecord,
    type GlobalChatInviteStatus,
    type OnboardingStepNumber,
    canFinalizeCoachOnboarding,
    createEmptyOnboardingProgress,
    dispatchStep4ArrivalNotification,
    hasCompleteBankInfo,
    parseCoachBankInfo,
    parseOnboardingProgress,
    toNullableString,
} from '@/lib/coach-onboarding'
import {
    buildCoachAccountInviteEmailText,
    buildCoachLineOnlyInviteMessage,
} from '@/lib/coach-line-guide'
import { emailService } from '@/lib/email'
import { isValidEmailFormat, sanitizeEmail } from '@/lib/utils/emailValidation'
import {
    fetchLineBotInfoWithToken,
    issueStatelessLineToken,
    saveCoachLineCredentials,
} from '@/lib/line-token-service'

export const LINE_WEBHOOK_FIXED_ENDPOINT = 'https://manager.swim-partners.com/api/webhooks/line'

export type ProvisioningActorType = 'admin' | 'muse_api' | 'system_onboarding'
export type ProvisioningAuditStatus = 'success' | 'partial' | 'failed' | 'pending_approval'

/**
 * 監査ログを coach_provisioning_audit_logs テーブルへ記録する
 * ※アクセストークン・Channel Secret・24h招待URLの平文は絶対に changes へ入れない
 */
export async function recordProvisioningAuditLog(params: {
    coachId: string
    actorType: ProvisioningActorType
    actorId?: string | null
    action: string
    changes?: Record<string, unknown>
    status: ProvisioningAuditStatus
    errorMessage?: string | null
}): Promise<void> {
    try {
        const adminClient = createAdminClient()
        const { error } = await adminClient.from('coach_provisioning_audit_logs').insert({
            coach_id: params.coachId,
            actor_type: params.actorType,
            actor_id: params.actorId ?? null,
            action: params.action,
            changes: params.changes ?? {},
            status: params.status,
            error_message: params.errorMessage ?? null,
        })
        if (error) {
            console.warn('[coach-provisioning] audit log insert warning:', error.message)
        }
    } catch (err) {
        console.warn('[coach-provisioning] audit log exception:', err)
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
): Promise<void> {
    const { error } = await adminClient.from('app_configs').upsert(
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
        throw new Error(`オンボーディング進捗の保存に失敗しました: ${error.message}`)
    }
}

/**
 * 本部Google Chatへの通知用Webhook URLを解決する（google_chat_space_name ではなく既存の通知スペース）
 */
async function resolveHqChatWebhookUrl(
    adminClient: ReturnType<typeof createAdminClient>
): Promise<string | null> {
    try {
        const { data: dedicatedCfg } = await adminClient
            .from('app_configs')
            .select('value')
            .eq('key', 'coach_onboarding_hq_gchat_webhook')
            .maybeSingle()
        if (dedicatedCfg?.value && dedicatedCfg.value.startsWith('https://chat.googleapis.com/')) {
            return dedicatedCfg.value.trim()
        }
    } catch {
        // 無視してフォールバック
    }

    const envDedicated = process.env.GOOGLE_CHAT_ONBOARDING_WEBHOOK_URL?.trim()
    if (envDedicated && envDedicated.startsWith('https://chat.googleapis.com/')) {
        return envDedicated
    }

    try {
        const { data: adminTrigger } = await adminClient
            .from('email_triggers')
            .select('google_chat_webhook_url, google_chat_enabled')
            .eq('id', 'line_schedule_detected')
            .maybeSingle()
        if (
            adminTrigger &&
            adminTrigger.google_chat_enabled !== false &&
            typeof adminTrigger.google_chat_webhook_url === 'string' &&
            (adminTrigger.google_chat_webhook_url.startsWith('https://chat.googleapis.com/') ||
                isGoogleChatSpaceResourceName(adminTrigger.google_chat_webhook_url))
        ) {
            return adminTrigger.google_chat_webhook_url.trim()
        }
    } catch {
        // 無視してフォールバック
    }

    try {
        const { data: webhooks } = await adminClient
            .from('google_chat_webhooks')
            .select('space_name, webhook_url')
            .eq('active', true)

        const valid = (webhooks ?? []).filter((w) => {
            const name = w.space_name || ''
            return (
                name &&
                !name.startsWith('SP_') &&
                !name.includes('SP-Tracker') &&
                !name.includes('テスト') &&
                typeof w.webhook_url === 'string' &&
                (w.webhook_url.startsWith('https://chat.googleapis.com/') ||
                    isGoogleChatSpaceResourceName(w.webhook_url))
            )
        })

        const hq = valid.find((w) => (w.space_name || '').includes('本部'))
        if (hq?.webhook_url) return hq.webhook_url
        const fallback = valid.find(
            (w) => (w.space_name || '').includes('公式ライン') || (w.space_name || '').includes('日程調整')
        )
        if (fallback?.webhook_url) return fallback.webhook_url
    } catch {
        // フォールバック
    }

    const envDefault = process.env.GOOGLE_CHAT_WEBHOOK_URL?.trim()
    return envDefault && envDefault.startsWith('https://chat.googleapis.com/') ? envDefault : null
}

/**
 * コーチのGoogle Chat専用スペース作成＆【全体】業務連絡スペース招待を自動実行する
 *
 * セキュリティ仕様:
 * - system_onboarding（コーチ自身のSTEP 4完了）時は role='coach' と契約3通同意ログを必須検証
 * - 採用時登録メール（profiles.email）と一致するGmailなら【全体】スペースも即自動招待
 * - 別のGmailが指定された場合は専用スペース作成まで自動実行し、【全体】スペース招待は 'pending_approval' に留めて本部/ミュース承認を要求
 * - 既存作成済みの場合は冪等に再利用し、重複作成しない
 */
export async function provisionCoachGoogleChatSpaces(params: {
    coachId: string
    actorType: ProvisioningActorType
    actorId?: string | null
    googleChatEmailOverride?: string | null
    approveGlobalInvite?: boolean
}): Promise<{
    success: boolean
    spaceStatus?: 'created' | 'already_exists'
    spaceName?: string
    spaceUrl?: string
    webhookId?: string | null
    globalInviteStatus?: GlobalChatInviteStatus
    targetGmail?: string
    error?: string
}> {
    const adminClient = createAdminClient()
    const nowIso = new Date().toISOString()

    try {
        const { data: profile, error: profileErr } = await adminClient
            .from('profiles')
            .select('id, full_name, email, role, google_chat_email')
            .eq('id', params.coachId)
            .maybeSingle()

        if (profileErr || !profile) {
            return { success: false, error: '対象コーチのプロフィールが見つかりません。' }
        }

        if (profile.role !== 'coach' && params.actorType === 'system_onboarding') {
            return { success: false, error: 'コーチアカウントのみ自動作成の対象です。' }
        }

        // コーチ自身トリガーの場合は契約3通の同意完了を必須検証
        if (params.actorType === 'system_onboarding') {
            const { data: agreements } = await adminClient
                .from('coach_contracts')
                .select('contract_type')
                .eq('coach_id', params.coachId)

            const types = new Set((agreements ?? []).map((a) => a.contract_type))
            if (
                !types.has('basic_agreement') ||
                !types.has('compensation_memorandum') ||
                !types.has('nda')
            ) {
                return {
                    success: false,
                    error: '契約書3通（基本契約・覚書・NDA）の同意完了後にGoogle Chatスペースが作成されます。',
                }
            }
        }

        // Gmailアドレス解決（上書き前の設定値も保持し、Gmail変更時の再招待を判定する）
        const previousStoredGmail = sanitizeEmail(profile.google_chat_email || '').toLowerCase()
        let targetGmail = ''
        if (params.googleChatEmailOverride?.trim()) {
            const sanitizedOverride = sanitizeEmail(params.googleChatEmailOverride)
            if (!isValidEmailFormat(sanitizedOverride)) {
                return { success: false, error: '有効なGoogle Chat用Gmailアドレスを指定してください。' }
            }
            targetGmail = sanitizedOverride.toLowerCase()
            if (targetGmail !== previousStoredGmail) {
                await adminClient
                    .from('profiles')
                    .update({ google_chat_email: targetGmail })
                    .eq('id', params.coachId)
            }
        } else if (profile.google_chat_email?.trim()) {
            targetGmail = sanitizeEmail(profile.google_chat_email).toLowerCase()
        } else if (profile.email?.trim().toLowerCase().endsWith('@gmail.com')) {
            targetGmail = sanitizeEmail(profile.email).toLowerCase()
        }

        if (!targetGmail || !isValidEmailFormat(targetGmail)) {
            return {
                success: false,
                error: 'Google Chat用Gmailアドレスが未登録です。STEP 1または管理画面でGmailを登録してください。',
            }
        }

        const existingProgress = await readProgressRecord(adminClient, params.coachId)
        const baseProgress = existingProgress ?? createEmptyOnboardingProgress(nowIso)

        let spaceName = baseProgress.google_chat_space_name ?? null
        let spaceUrl = sanitizeGoogleChatSpaceUrl(baseProgress.google_chat_space_url) ?? null
        let webhookId = baseProgress.google_chat_webhook_id ?? null
        let spaceStatus: 'created' | 'already_exists' = 'already_exists'
        const coachName = profile.full_name?.trim() || '新規コーチ'
        const isTargetEmailChanged = Boolean(
            previousStoredGmail && targetGmail !== previousStoredGmail
        )

        // 1. 専用スペースが未作成なら Google Chat API で自動作成＋コーチGmail招待
        if (!spaceName || !spaceUrl) {
            const created = await createCoachDedicatedSpace({
                coachName,
                coachGmail: targetGmail,
            })
            spaceName = created.spaceName
            spaceUrl = created.spaceUrl
            spaceStatus = 'created'

            // google_chat_webhooks テーブルへ spaces/XXXX 形式で登録（手動Webhook発行を不要化）
            const { data: existingWh } = await adminClient
                .from('google_chat_webhooks')
                .select('id')
                .eq('webhook_url', spaceName)
                .maybeSingle()

            if (existingWh?.id) {
                webhookId = existingWh.id
            } else {
                const { data: insertedWh, error: whErr } = await adminClient
                    .from('google_chat_webhooks')
                    .insert({
                        space_name: created.displayName || sanitizeSpaceDisplayName(coachName),
                        webhook_url: spaceName,
                        active: true,
                    })
                    .select('id')
                    .single()

                if (!whErr && insertedWh?.id) {
                    webhookId = insertedWh.id
                }
            }

            // 既存の line_bot_configs に通知先スペースが未紐付けなら自動紐付け
            if (webhookId) {
                await adminClient
                    .from('line_bot_configs')
                    .update({ gchat_webhook_id: webhookId })
                    .eq('coach_id', params.coachId)
                    .is('gchat_webhook_id', null)
            }

            // 専用スペースへ初回ウェルカムメッセージ（新吉本人の口調）を投稿
            await postMessageToSpaceViaApi(
                spaceName,
                [
                    `${coachName} コーチ`,
                    '',
                    'スイムパートナーズの新吉です！',
                    'こちらの専用連絡スペースをご準備いたしました（体験案件のご案内や日程連絡に利用します）。',
                    '',
                    'スペースへ参加できましたら、以下の2点をお願いいたします：',
                    '① スペース名のタップ ＞ 通知設定を「すべて」に変更',
                    '② このメッセージへ「参加しました」と一言返信',
                    '',
                    `あわせて【全体】業務連絡スペース（ ${GLOBAL_COACH_CHAT_SPACE_URL} ）へのご参加もお願いいたします！`,
                ].join('\n')
            )
        } else if (isTargetEmailChanged) {
            // 既存専用スペース作成後にコーチが別Gmailへ変更した場合は新しいGmailを専用スペースへ再招待
            const reinviteRes = await inviteMemberToSpace(spaceName, targetGmail)
            if (!reinviteRes.success) {
                console.warn('[coach-provisioning] dedicated space reinvite warning:', reinviteRes.error)
            }
        }

        // 2. 【全体】業務連絡スペース（spaces/AAQApUyscrc）への招待判定
        const registeredEmail = sanitizeEmail(profile.email || '').toLowerCase()
        const isSameEmailAsAccount = Boolean(registeredEmail && targetGmail === registeredEmail)
        const wasAlreadyGlobalInvited = baseProgress.global_chat_invite_status === 'invited'
        const wasAlreadyPendingApproval =
            baseProgress.global_chat_invite_status === 'pending_approval'
        let globalInviteStatus: GlobalChatInviteStatus =
            baseProgress.global_chat_invite_status ?? 'not_needed'
        let globalInvitedAt = baseProgress.global_chat_invited_at ?? null

        if (globalInviteStatus !== 'invited' || isTargetEmailChanged) {
            if (isSameEmailAsAccount || params.approveGlobalInvite === true) {
                const inviteRes = await inviteMemberToSpace(GLOBAL_COACH_CHAT_SPACE_ID, targetGmail)
                if (inviteRes.success) {
                    globalInviteStatus = 'invited'
                    globalInvitedAt = nowIso
                } else if (params.approveGlobalInvite === true) {
                    await recordProvisioningAuditLog({
                        coachId: params.coachId,
                        actorType: params.actorType,
                        actorId: params.actorId,
                        action: 'approve_global_google_chat_invite',
                        changes: { spaceName, targetGmail },
                        status: 'failed',
                        errorMessage: inviteRes.error || '【全体】業務連絡スペースへの招待に失敗しました。',
                    })
                    return {
                        success: false,
                        error: inviteRes.error || '【全体】業務連絡スペースへの招待に失敗しました。',
                    }
                } else {
                    // 専用スペース作成は成功しているため pending_approval として記録
                    globalInviteStatus = 'pending_approval'
                    console.warn('[coach-provisioning] global space invite warning:', inviteRes.error)
                }
            } else {
                // 採用時登録メールと異なるGmailが指定された場合は管理者/ミュース承認待ち
                globalInviteStatus = 'pending_approval'
            }
        }

        // 3. 進捗レコードを更新
        const nextInvitedAt =
            isTargetEmailChanged && !baseProgress.google_chat_joined_at
                ? nowIso
                : baseProgress.google_chat_invited_at ||
                  baseProgress.google_chat_space_updated_at ||
                  nowIso
        const nextProgress: CoachOnboardingProgressRecord = {
            ...baseProgress,
            schema_version: 2,
            updated_at: nowIso,
            google_chat_space_url: spaceUrl,
            google_chat_space_updated_at: baseProgress.google_chat_space_updated_at || nowIso,
            google_chat_space_name: spaceName,
            google_chat_webhook_id: webhookId,
            google_chat_invited_at: nextInvitedAt,
            global_chat_invite_status: globalInviteStatus,
            global_chat_invited_at: globalInvitedAt,
            step4_auto_provisioned_at: baseProgress.step4_auto_provisioned_at || nowIso,
        }
        await writeProgressRecord(adminClient, params.coachId, nextProgress)

        // 別Gmailの本部承認で【全体】スペース招待が完了した際、専用スペースへ案内を自動投稿する
        if (
            params.approveGlobalInvite === true &&
            !wasAlreadyGlobalInvited &&
            globalInviteStatus === 'invited' &&
            spaceName
        ) {
            try {
                await postMessageToSpaceViaApi(
                    spaceName,
                    [
                        `${coachName} コーチ`,
                        '',
                        'スイムパートナーズの新吉です！',
                        '【全体】業務連絡スペースへの招待承認が完了しました。',
                        '',
                        '下記リンクよりご参加いただき、通知設定を「すべて」に変更のうえ「参加しました」と一言ご返信ください。',
                        GLOBAL_COACH_CHAT_SPACE_URL,
                    ].join('\n')
                )
            } catch (notifyErr) {
                console.warn('[coach-provisioning] global invite notice warning:', notifyErr)
            }
        }

        // 別Gmail承認待ちになった場合は本部Chatへ確認依頼を通知（重複通知を抑止）
        if (
            globalInviteStatus === 'pending_approval' &&
            params.actorType === 'system_onboarding' &&
            (!wasAlreadyPendingApproval || isTargetEmailChanged)
        ) {
            const hqWebhook = await resolveHqChatWebhookUrl(adminClient)
            if (hqWebhook) {
                const siteUrl = (
                    process.env.NEXT_PUBLIC_SITE_URL ||
                    process.env.NEXT_PUBLIC_APP_URL ||
                    'https://manager.swim-partners.com'
                ).replace(/\/+$/, '')
                await sendGoogleChatMessage(
                    hqWebhook,
                    [
                        `🟡 *【全体】業務連絡スペース招待の承認依頼（${coachName} コーチ）*`,
                        `採用時メール（${registeredEmail || '未設定'}）とは別のGmail（${targetGmail}）が指定されました。`,
                        '専用スペースは自動作成済みです。問題なければ管理画面から「【全体】スペース招待を承認して実行」を押してください。',
                        `${siteUrl}/admin/coaches/onboarding`,
                    ].join('\n')
                )
            }
        }

        await recordProvisioningAuditLog({
            coachId: params.coachId,
            actorType: params.actorType,
            actorId: params.actorId,
            action: params.approveGlobalInvite
                ? 'approve_global_google_chat_invite'
                : 'provision_google_chat_spaces',
            changes: {
                spaceStatus,
                spaceName,
                webhookId,
                globalInviteStatus,
                emailMatchesAccount: isSameEmailAsAccount,
            },
            status: globalInviteStatus === 'pending_approval' ? 'pending_approval' : 'success',
        })

        return {
            success: true,
            spaceStatus,
            spaceName,
            spaceUrl,
            webhookId,
            globalInviteStatus,
            targetGmail,
        }
    } catch (err: any) {
        const message = err?.message || 'Google Chatスペースの自動作成に失敗しました。'
        console.error('[coach-provisioning] provisionCoachGoogleChatSpaces error:', err)
        await recordProvisioningAuditLog({
            coachId: params.coachId,
            actorType: params.actorType,
            actorId: params.actorId,
            action: 'provision_google_chat_spaces',
            status: 'failed',
            errorMessage: message,
        })
        return { success: false, error: message }
    }
}

/**
 * 初期入力ステップ（STEP 1〜4）がすべて揃ったタイミングで、
 * Google Chat 自動作成＆本部Google Chat完了通知を一括実行する共通ヘルパー
 */
export async function finalizeCoachInitialOnboardingIfReady(params: {
    coachId: string
    justCompletedStep: OnboardingStepNumber
    previousProgress: CoachOnboardingProgressRecord | null
    nextProgress: CoachOnboardingProgressRecord
    googleChatEmailOverride?: string | null
}): Promise<{
    triggered: boolean
    chatProvisioned: boolean
    chatProvisionStatus: 'created' | 'already_exists' | 'skipped' | 'failed'
    chatSpaceUrl: string | null
    globalChatStatus: GlobalChatInviteStatus | null
    step4Notified: boolean
    step4NotifiedAt: string | null
}> {
    const hasAllInitialSteps = [1, 2, 3, 4].every((s) =>
        params.nextProgress.completed_steps.includes(s as OnboardingStepNumber)
    )
    if (!hasAllInitialSteps) {
        return {
            triggered: false,
            chatProvisioned: false,
            chatProvisionStatus: 'skipped',
            chatSpaceUrl: params.nextProgress.google_chat_space_url ?? null,
            globalChatStatus: params.nextProgress.global_chat_invite_status ?? null,
            step4Notified: false,
            step4NotifiedAt: params.nextProgress.step4_notified_at ?? null,
        }
    }

    const adminClient = createAdminClient()
    const { data: coachProfile } = await adminClient
        .from('profiles')
        .select('full_name, email, google_chat_email, onboarding_completed_at')
        .eq('id', params.coachId)
        .maybeSingle()

    let chatProvisioned = false
    let chatProvisionStatus: 'created' | 'already_exists' | 'skipped' | 'failed' = 'skipped'
    let chatSpaceUrl: string | null = params.nextProgress.google_chat_space_url ?? null
    let globalChatStatus: GlobalChatInviteStatus | null =
        params.nextProgress.global_chat_invite_status ?? null

    try {
        const provRes = await provisionCoachGoogleChatSpaces({
            coachId: params.coachId,
            actorType: 'system_onboarding',
            googleChatEmailOverride:
                params.googleChatEmailOverride || coachProfile?.google_chat_email || null,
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
        console.warn('[coach-provisioning] finalizeCoachInitialOnboardingIfReady Chat warning:', provErr)
        chatProvisionStatus = 'failed'
    }

    const latestProgress = (await readProgressRecord(adminClient, params.coachId)) ?? params.nextProgress
    const notifyRes = await dispatchStep4ArrivalNotification({
        coachId: params.coachId,
        coachName: coachProfile?.full_name?.trim() || '名称未設定のコーチ',
        coachEmail: coachProfile?.email || null,
        googleChatEmail:
            params.googleChatEmailOverride || coachProfile?.google_chat_email || null,
        previousProgress: params.previousProgress,
        nextProgress: latestProgress,
        justCompletedStep: params.justCompletedStep,
        isOverallCompleted: Boolean(coachProfile?.onboarding_completed_at),
        chatProvisionStatus,
        globalChatStatus,
        chatSpaceUrl,
        siteUrl: process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || null,
        resolveWebhookUrl: () => resolveHqChatWebhookUrl(adminClient),
        sendMessage: (webhookUrl, messageText) => sendGoogleChatMessage(webhookUrl, messageText),
        onNotified: async (notifiedAtIso) => {
            const latest = (await readProgressRecord(adminClient, params.coachId)) ?? latestProgress
            await writeProgressRecord(adminClient, params.coachId, {
                ...latest,
                step4_notified_at: notifiedAtIso,
            })
        },
    })

    return {
        triggered: true,
        chatProvisioned,
        chatProvisionStatus,
        chatSpaceUrl,
        globalChatStatus,
        step4Notified: notifyRes.sent,
        step4NotifiedAt: notifyRes.notifiedAt ?? latestProgress.step4_notified_at ?? null,
    }
}

/**
 * コーチのLINE設定（新方式: Channel ID ＋ Channel Secret で 15分トークン自動発行＆暗号化保存、
 * または移行互換の長期トークン）を一括登録し、以下を完全自動実行する：
 * 1. LINE Bot API (/v2/bot/info) で bot_id, bot_name, basicId を自動取得
 * 2. LINE Webhook URL（固定定数）を自動登録＆疎通テスト
 * 3. CRM（profiles, line_bot_configs, line_bot_credentials, coach_onboarding）へ保存＆専用Google Chatスペースへ自動紐付け
 * 4. 案A（完全自動）：新吉本人の口調で専用Google Chat＆登録メールへ「公式LINE招待案内」を自動送信
 */
export async function provisionCoachLineAccount(params: {
    coachId: string
    channelId?: string | null
    channelSecret?: string | null
    channelAccessToken?: string | null
    lineFriendUrl: string
    lineAdminInviteUrl: string
    actorType: ProvisioningActorType
    actorId?: string | null
    sendCoachNotification?: boolean
}): Promise<{
    success: boolean
    botId?: string
    botName?: string
    basicId?: string | null
    authMode?: 'stateless' | 'legacy_token'
    webhookConfigured?: boolean
    webhookTestPassed?: boolean
    webhookTestWarning?: string | null
    gchatWebhookId?: string | null
    notifiedViaChat?: boolean
    notifiedViaEmail?: boolean
    error?: string
}> {
    const adminClient = createAdminClient()
    const nowIso = new Date().toISOString()

    try {
        const cleanChannelId = params.channelId?.trim() || null
        const cleanSecret = params.channelSecret?.trim() || null
        const legacyTokenInput = params.channelAccessToken?.trim() || null
        const useStatelessCredentials = Boolean(cleanChannelId && cleanSecret)

        if (cleanSecret && !cleanChannelId) {
            return {
                success: false,
                error: 'Channel Secret を暗号化保存するには Channel ID も指定してください。',
            }
        }
        if (!useStatelessCredentials && !legacyTokenInput) {
            return {
                success: false,
                error: 'LINE Channel ID と Channel Secret（またはチャネルアクセストークン）を入力してください。',
            }
        }

        const sanitizedFriendUrl = sanitizeLineFriendUrl(params.lineFriendUrl)
        if (!sanitizedFriendUrl) {
            return {
                success: false,
                error: '友だち追加URLは https://lin.ee/... または https://line.me/... 形式で入力してください。',
            }
        }

        const sanitizedInviteUrl = sanitizeLineAdminInviteUrl(params.lineAdminInviteUrl)
        if (!sanitizedInviteUrl) {
            return {
                success: false,
                error: '公式LINE管理者招待URLは https://manager.line.biz/invitation/... 形式で入力してください。',
            }
        }

        const { data: profile, error: profileErr } = await adminClient
            .from('profiles')
            .select('id, full_name, email')
            .eq('id', params.coachId)
            .maybeSingle()

        if (profileErr || !profile) {
            return { success: false, error: '対象コーチのプロフィールが見つかりません。' }
        }

        // 0. 利用する LINE アクセストークンを解決（Channel ID + Channel Secret なら 15分 stateless トークン発行）
        let activeToken = legacyTokenInput || ''
        if (useStatelessCredentials && cleanChannelId && cleanSecret) {
            try {
                const issued = await issueStatelessLineToken(cleanChannelId, cleanSecret)
                activeToken = issued.accessToken
            } catch (issueErr: any) {
                return {
                    success: false,
                    error: issueErr?.message || 'LINEステートレストークンの発行に失敗しました。',
                }
            }
        }

        // 1. LINE Bot API (/v2/bot/info) から表示名・Bot ID・ベーシックIDを自動取得
        const botInfoResult = await fetchLineBotInfoWithToken(activeToken)
        if (!botInfoResult.success) {
            return {
                success: false,
                error: botInfoResult.error,
            }
        }

        const botId: string = botInfoResult.botInfo.userId
        const botName: string = botInfoResult.botInfo.displayName
        const basicId: string | null = botInfoResult.botInfo.basicId

        // 2. LINE Webhook URL（固定エンドポイント）を API で自動設定＆アクティブ化
        let webhookConfigured = false
        let webhookTestPassed = false
        let webhookTestWarning: string | null = null

        const setWebhookRes = await fetch('https://api.line.me/v2/bot/channel/webhook/endpoint', {
            method: 'PUT',
            headers: {
                Authorization: `Bearer ${activeToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                endpoint: LINE_WEBHOOK_FIXED_ENDPOINT,
                active: true,
            }),
            cache: 'no-store',
        })

        if (setWebhookRes.ok) {
            webhookConfigured = true
            // 疎通テスト実行
            const testRes = await fetch('https://api.line.me/v2/bot/channel/webhook/test', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${activeToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ endpoint: LINE_WEBHOOK_FIXED_ENDPOINT }),
                cache: 'no-store',
            })
            const testJson = await testRes.json().catch(() => ({}))
            if (testRes.ok && testJson?.success) {
                webhookTestPassed = true
            } else {
                webhookTestWarning =
                    testJson?.reason || testJson?.detail || 'Webhook疎通テストが成功しませんでした。LINE Developersコンソールで「Webhookの利用」をご確認ください。'
            }
        } else {
            const errJson = await setWebhookRes.json().catch(() => ({}))
            webhookTestWarning = `Webhook自動設定に失敗しました（${errJson?.message || `HTTP ${setWebhookRes.status}`}）。`
        }

        // 3. 既存ボットの重複チェック（他コーチに同一 bot_id が紐付いていないか）
        const { data: conflictingBot } = await adminClient
            .from('line_bot_configs')
            .select('id, coach_id, bot_name')
            .eq('bot_id', botId)
            .neq('coach_id', params.coachId)
            .maybeSingle()

        if (conflictingBot) {
            return {
                success: false,
                error: `このLINE公式アカウント（${botName}）は既に別コーチへ紐付けられています。`,
            }
        }

        // 4. 通知先 Google Chat スペースIDを自動解決
        const existingProgress = await readProgressRecord(adminClient, params.coachId)
        let gchatWebhookId: string | null = existingProgress?.google_chat_webhook_id ?? null

        if (!gchatWebhookId && existingProgress?.google_chat_space_name) {
            const { data: bySpace } = await adminClient
                .from('google_chat_webhooks')
                .select('id')
                .eq('webhook_url', existingProgress.google_chat_space_name)
                .maybeSingle()
            gchatWebhookId = bySpace?.id ?? null
        }

        if (!gchatWebhookId && profile.full_name) {
            const surname = profile.full_name.trim().split(/[\s　]+/)[0]
            if (surname) {
                const { data: matchedWebhooks } = await adminClient
                    .from('google_chat_webhooks')
                    .select('id, space_name')
                    .eq('active', true)
                    .ilike('space_name', `%${surname}%`)
                const coachMatches = (matchedWebhooks ?? []).filter((w) =>
                    (w.space_name || '').includes('コーチ')
                )
                // 同姓の他コーチスペースへの誤紐付け・誤送信を防ぐため、完全一意（1件のみ）のときだけ採用する
                gchatWebhookId = coachMatches.length === 1 ? coachMatches[0].id : null
            }
        }

        // 5. profiles テーブル更新（友だち追加URL＆管理者招待URL）
        const { error: profileUpdateErr } = await adminClient
            .from('profiles')
            .update({
                line_friend_url: sanitizedFriendUrl,
                line_admin_invite_url: sanitizedInviteUrl,
            })
            .eq('id', params.coachId)

        if (profileUpdateErr) {
            return { success: false, error: `プロフィール更新に失敗しました: ${profileUpdateErr.message}` }
        }

        // 6. line_bot_configs テーブルへ保存（既存の同コーチ設定または bot_id 一致を更新、無ければ新規作成）
        const { data: existingBotForCoach } = await adminClient
            .from('line_bot_configs')
            .select('id, gchat_webhook_id')
            .or(`coach_id.eq.${params.coachId},bot_id.eq.${botId}`)
            .limit(1)
            .maybeSingle()

        const resolvedGchatWebhookId = gchatWebhookId || existingBotForCoach?.gchat_webhook_id || null
        let savedBotConfigId = existingBotForCoach?.id || ''

        if (existingBotForCoach?.id) {
            const updatePayload: Record<string, unknown> = {
                coach_id: params.coachId,
                bot_id: botId,
                bot_name: botName,
                gchat_webhook_id: resolvedGchatWebhookId,
                channel_secret: null,
            }
            if (useStatelessCredentials) {
                updatePayload.channel_access_token = null
            } else if (legacyTokenInput) {
                updatePayload.channel_access_token = legacyTokenInput
            }

            const { error: botUpdateErr } = await adminClient
                .from('line_bot_configs')
                .update(updatePayload)
                .eq('id', existingBotForCoach.id)

            if (botUpdateErr) {
                return { success: false, error: `LINEボット設定の更新に失敗しました: ${botUpdateErr.message}` }
            }
        } else {
            const { data: insertedBot, error: botInsertErr } = await adminClient
                .from('line_bot_configs')
                .insert({
                    coach_id: params.coachId,
                    bot_id: botId,
                    bot_name: botName,
                    channel_access_token: useStatelessCredentials ? null : legacyTokenInput,
                    channel_secret: null,
                    gchat_webhook_id: resolvedGchatWebhookId,
                })
                .select('id')
                .single()

            if (botInsertErr || !insertedBot) {
                return {
                    success: false,
                    error: `LINEボット設定の登録に失敗しました: ${botInsertErr?.message || ''}`,
                }
            }
            savedBotConfigId = insertedBot.id
        }

        // 6-2. Channel ID + Channel Secret 指定時は AES-256-GCM で line_bot_credentials へ暗号化保存
        if (useStatelessCredentials && cleanChannelId && cleanSecret && savedBotConfigId) {
            await saveCoachLineCredentials({
                botConfigId: savedBotConfigId,
                channelId: cleanChannelId,
                channelSecret: cleanSecret,
                updatedBy: params.actorId ?? null,
                clearLegacyToken: true,
            })
        }

        // 7. coach_onboarding進捗に24h招待URLを反映（v2スキーマ維持）
        const baseProgress = existingProgress ?? createEmptyOnboardingProgress(nowIso)
        const nextProgress: CoachOnboardingProgressRecord = {
            ...baseProgress,
            schema_version: 2,
            updated_at: nowIso,
            line_admin_invite_url: sanitizedInviteUrl,
            line_admin_invite_updated_at: nowIso,
            google_chat_webhook_id: resolvedGchatWebhookId || baseProgress.google_chat_webhook_id || null,
        }
        await writeProgressRecord(adminClient, params.coachId, nextProgress)

        // 8. 案A（完全自動）：新吉本人の口調で専用Google Chat＆メールへ自動送信
        let notifiedViaChat = false
        let notifiedViaEmail = false
        if (params.sendCoachNotification !== false) {
            const coachName = profile.full_name?.trim() || ''
            const inviteMessage = buildCoachLineOnlyInviteMessage({
                coachName,
                lineInviteUrl: sanitizedInviteUrl,
            })

            // 8-1. 専用Google Chatスペースへ自動送信
            let chatTarget: string | null = nextProgress.google_chat_space_name ?? null
            if (!chatTarget && resolvedGchatWebhookId) {
                const { data: whRow } = await adminClient
                    .from('google_chat_webhooks')
                    .select('webhook_url')
                    .eq('id', resolvedGchatWebhookId)
                    .maybeSingle()
                chatTarget = whRow?.webhook_url ?? null
            }

            if (chatTarget) {
                notifiedViaChat = await sendGoogleChatMessage(chatTarget, inviteMessage)
            }

            // 8-2. コーチ登録メールへ自動送信（24時間有効なURLのため即時配信）
            if (profile.email?.trim()) {
                notifiedViaEmail = await emailService.sendEmail({
                    to: profile.email.trim(),
                    subject: '【スイムパートナーズ】専用公式LINEの管理者招待をお送りしました',
                    text: inviteMessage,
                })
            }
        }

        await recordProvisioningAuditLog({
            coachId: params.coachId,
            actorType: params.actorType,
            actorId: params.actorId,
            action: 'provision_line_account',
            changes: {
                botId,
                botName,
                basicId,
                webhookConfigured,
                webhookTestPassed,
                gchatWebhookId: resolvedGchatWebhookId,
                notifiedViaChat,
                notifiedViaEmail,
                hasChannelSecret: Boolean(cleanSecret),
            },
            status: webhookConfigured ? 'success' : 'partial',
            errorMessage: webhookTestWarning,
        })

        return {
            success: true,
            botId,
            botName,
            basicId,
            authMode: useStatelessCredentials ? 'stateless' : 'legacy_token',
            webhookConfigured,
            webhookTestPassed,
            webhookTestWarning,
            gchatWebhookId: resolvedGchatWebhookId,
            notifiedViaChat,
            notifiedViaEmail,
        }
    } catch (err: any) {
        const message = err?.message || 'LINE設定の自動登録中にエラーが発生しました。'
        console.error('[coach-provisioning] provisionCoachLineAccount error:', err)
        await recordProvisioningAuditLog({
            coachId: params.coachId,
            actorType: params.actorType,
            actorId: params.actorId,
            action: 'provision_line_account',
            status: 'failed',
            errorMessage: message,
        })
        return { success: false, error: message }
    }
}

/**
 * コーチの報酬ランク（override_coach_rank）を許可リスト検証付きで更新し、監査ログを記録する
 */
export async function updateCoachRankByProvisioning(params: {
    coachId: string
    overrideCoachRank: unknown
    actorType: ProvisioningActorType
    actorId?: string | null
}): Promise<{ success: boolean; overrideCoachRank?: number | null; error?: string }> {
    const rankCheck = validateCoachRank(params.overrideCoachRank)
    if (!rankCheck.valid) {
        return { success: false, error: rankCheck.error }
    }

    const adminClient = createAdminClient()
    const { data: before } = await adminClient
        .from('profiles')
        .select('override_coach_rank')
        .eq('id', params.coachId)
        .maybeSingle()

    const { error } = await adminClient
        .from('profiles')
        .update({ override_coach_rank: rankCheck.value })
        .eq('id', params.coachId)

    if (error) {
        await recordProvisioningAuditLog({
            coachId: params.coachId,
            actorType: params.actorType,
            actorId: params.actorId,
            action: 'update_coach_rank',
            status: 'failed',
            errorMessage: error.message,
        })
        return { success: false, error: `報酬ランクの更新に失敗しました: ${error.message}` }
    }

    await recordProvisioningAuditLog({
        coachId: params.coachId,
        actorType: params.actorType,
        actorId: params.actorId,
        action: 'update_coach_rank',
        changes: {
            before: before?.override_coach_rank ?? null,
            after: rankCheck.value,
        },
        status: 'success',
    })

    return { success: true, overrideCoachRank: rankCheck.value }
}

/**
 * コーチアカウント作成〜招待メール送信（＋任意の報酬ランク・LINE 3項目一括セットアップ）を実行する共通コア関数
 * 管理画面（createCoach）およびミュース一括API（/api/admin/coaches/invite）から共用する
 */
export async function inviteCoachAccountCore(params: {
    email: string
    fullName: string
    overrideCoachRank?: unknown
    lineAdminInviteUrl?: string | null
    lineConfig?: {
        channelId?: string | null
        channelSecret?: string | null
        channelAccessToken?: string | null
        lineFriendUrl: string
        lineAdminInviteUrl: string
        sendCoachNotification?: boolean
    }
    actorType: ProvisioningActorType
    actorId?: string | null
}): Promise<{
    success: boolean
    coachId?: string
    invitationUrl?: string
    overrideCoachRank?: number | null
    lineResult?: Awaited<ReturnType<typeof provisionCoachLineAccount>>
    error?: string
}> {
    const rawEmail = params.email || ''
    const fullName = (params.fullName || '').trim()

    if (!rawEmail || !fullName) {
        return { success: false, error: 'メールアドレスと氏名は必須です。' }
    }

    const email = sanitizeEmail(rawEmail)
    if (!isValidEmailFormat(email)) {
        return { success: false, error: '正しいメールアドレスの形式で入力してください。' }
    }

    const rankCheck = validateCoachRank(params.overrideCoachRank)
    if (!rankCheck.valid) {
        return { success: false, error: rankCheck.error }
    }

    const rawInviteUrl = params.lineAdminInviteUrl?.trim() || ''
    let sanitizedStandaloneLineUrl: string | null = null
    if (rawInviteUrl) {
        sanitizedStandaloneLineUrl = sanitizeLineAdminInviteUrl(rawInviteUrl)
        if (!sanitizedStandaloneLineUrl) {
            return {
                success: false,
                error: '公式LINE管理者招待URLは https://manager.line.biz/invitation/... 形式で入力してください。',
            }
        }
    }

    try {
        const adminClient = createAdminClient()

        // 1. 既存プロフィール重複チェック
        const { data: existingProfile } = await adminClient
            .from('profiles')
            .select('id')
            .eq('email', email)
            .maybeSingle()

        if (existingProfile) {
            return { success: false, error: 'このメールアドレスは既に登録されています。' }
        }

        // 2. Authユーザー作成（ランダム一時パスワード、本人が招待URLから設定）
        const tempPassword = crypto.randomUUID() + crypto.randomUUID()
        const { data: authUser, error: authError } = await adminClient.auth.admin.createUser({
            email,
            password: tempPassword,
            email_confirm: true,
            user_metadata: { full_name: fullName },
        })

        if (authError || !authUser.user) {
            return {
                success: false,
                error: `ユーザー作成エラー: ${authError?.message || 'ユーザー作成に失敗しました。'}`,
            }
        }

        const userId = authUser.user.id
        const invitationToken = crypto.randomUUID()
        const expiresAt = addHours(new Date(), 24).toISOString()

        // 3. profiles upsert（失敗時はAuthユーザーをロールバック）
        const { error: profileError } = await adminClient.from('profiles').upsert(
            {
                id: userId,
                email,
                full_name: fullName,
                role: 'coach',
                status: 'pending',
                invitation_token: invitationToken,
                invitation_expires_at: expiresAt,
                must_change_password: false,
                override_coach_rank: rankCheck.value,
                line_admin_invite_url: sanitizedStandaloneLineUrl,
            },
            { onConflict: 'id' }
        )

        if (profileError) {
            try {
                await adminClient.auth.admin.deleteUser(userId)
            } catch (cleanupErr) {
                console.error('[coach-provisioning] auth cleanup error:', cleanupErr)
            }
            return { success: false, error: `プロフィール作成エラー: ${profileError.message}` }
        }

        const appBaseUrl = (
            process.env.NEXT_PUBLIC_APP_URL ||
            process.env.NEXT_PUBLIC_SITE_URL ||
            'https://manager.swim-partners.com'
        ).replace(/\/+$/, '')
        const invitationUrl = `${appBaseUrl}/auth/invite?token=${invitationToken}`

        // 4. 新吉本人の口調でSPポータル招待メール送信
        const emailSent = await emailService.sendEmail({
            to: email,
            subject: '【スイムパートナーズ】コーチアカウント招待のお知らせ',
            text: buildCoachAccountInviteEmailText({
                coachName: fullName,
                inviteUrl: invitationUrl,
            }),
        })
        if (!emailSent) {
            console.warn('[coach-provisioning] invite email failed to send for:', email)
        }

        // 5. 任意のLINE 3項目一括セットアップ（採用時点で作成済みの場合）
        let lineResult: Awaited<ReturnType<typeof provisionCoachLineAccount>> | undefined
        if (params.lineConfig) {
            lineResult = await provisionCoachLineAccount({
                coachId: userId,
                channelId: params.lineConfig.channelId,
                channelAccessToken: params.lineConfig.channelAccessToken,
                lineFriendUrl: params.lineConfig.lineFriendUrl,
                lineAdminInviteUrl: params.lineConfig.lineAdminInviteUrl,
                channelSecret: params.lineConfig.channelSecret,
                actorType: params.actorType,
                actorId: params.actorId,
                sendCoachNotification: params.lineConfig.sendCoachNotification,
            })
        }

        await recordProvisioningAuditLog({
            coachId: userId,
            actorType: params.actorType,
            actorId: params.actorId,
            action: 'invite_coach',
            changes: {
                overrideCoachRank: rankCheck.value,
                hasStandaloneLineInviteUrl: Boolean(sanitizedStandaloneLineUrl),
                hasLineConfig: Boolean(params.lineConfig),
                emailSent,
                lineSuccess: lineResult?.success ?? null,
            },
            status: !emailSent || (lineResult && !lineResult.success) ? 'partial' : 'success',
            errorMessage: lineResult && !lineResult.success ? lineResult.error : !emailSent ? '招待メール送信に失敗しました。' : null,
        })

        return {
            success: true,
            coachId: userId,
            invitationUrl,
            overrideCoachRank: rankCheck.value,
            lineResult,
        }
    } catch (err: any) {
        console.error('[coach-provisioning] inviteCoachAccountCore error:', err)
        return { success: false, error: err?.message || '予期せぬエラーが発生しました。' }
    }
}

/**
 * 全6ステップの必須要件（STEP1〜6・契約3通(NDA含む)・振込口座・稼働枠）を検証し、
 * すべて満たしている場合にのみ profiles.onboarding_completed_at を設定する
 */
export async function tryFinalizeOverallOnboardingIfMet(
    coachId: string,
    nextRecord: CoachOnboardingProgressRecord
): Promise<boolean> {
    const adminClient = createAdminClient()
    const { data: profile } = await adminClient
        .from('profiles')
        .select(
            'onboarding_completed_at, full_name, bank_name, branch_name, account_type, account_number, account_holder_name'
        )
        .eq('id', coachId)
        .maybeSingle()

    if (!profile) return false
    if (profile.onboarding_completed_at) return true

    const [{ data: agreements }, { data: bankCfg }, { count: availabilityCount }] =
        await Promise.all([
            adminClient.from('coach_contracts').select('contract_type').eq('coach_id', coachId),
            adminClient
                .from('app_configs')
                .select('value')
                .eq('key', `coach_bank:${coachId}`)
                .maybeSingle(),
            adminClient
                .from('coach_availabilities')
                .select('id', { count: 'exact', head: true })
                .eq('coach_id', coachId),
        ])

    const hasBasic = (agreements ?? []).some((a) => a.contract_type === 'basic_agreement')
    const hasMemo = (agreements ?? []).some((a) => a.contract_type === 'compensation_memorandum')
    const hasNda = (agreements ?? []).some((a) => a.contract_type === 'nda')
    const bankInfo = parseCoachBankInfo(bankCfg?.value, profile)
    const hasBank = hasCompleteBankInfo(bankInfo)

    if (
        !canFinalizeCoachOnboarding({
            progress: nextRecord,
            hasFullName: Boolean(toNullableString(profile.full_name)),
            hasBasicAgreement: hasBasic,
            hasCompensationMemorandum: hasMemo,
            hasNda,
            hasBankInfo: hasBank,
            availabilityCount: availabilityCount ?? 0,
        })
    ) {
        return false
    }

    const nowIso = new Date().toISOString()
    const { error } = await adminClient
        .from('profiles')
        .update({ onboarding_completed_at: nowIso })
        .eq('id', coachId)
        .is('onboarding_completed_at', null)

    return !error
}
