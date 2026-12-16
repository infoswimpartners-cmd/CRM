'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import {
    buildLineBotConfigUpdatePayload,
    sanitizeLineBotConfigForClient,
    type SanitizedLineBotConfig,
} from '@/lib/line-bot-config-sanitizer'
import {
    fetchLineBotInfoWithToken,
    getCoachLineAccessTokenByBotConfigId,
    getCoachLineCredentialsSummaryMap,
    issueStatelessLineToken,
    saveCoachLineCredentials,
} from '@/lib/line-token-service'

export type LineMonitoringLog = {
    id: string
    coach_id: string
    line_user_id: string
    line_display_name: string | null
    message_text: string
    direction: 'customer_to_coach' | 'coach_to_customer'
    status: 'unread' | 'checked'
    detected_at: string
    coach_name?: string | null
}

export type LineBotConfig = SanitizedLineBotConfig

/**
 * 管理者権限を検証する内部ヘルパー
 */
async function verifyAdminRole() {
    try {
        const supabase = await createClient()
        const { data: { user }, error: authError } = await supabase.auth.getUser()
        if (authError || !user) return { isAuthorized: false, user: null }

        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        return {
            isAuthorized: profile?.role === 'admin' || profile?.role === 'owner',
            user
        }
    } catch (e) {
        console.warn('[verifyAdminRole] error:', e)
        return { isAuthorized: false, user: null }
    }
}

/**
 * 日程監視ログを一覧取得します（管理者のみ）
 */
export async function getLineMonitoringLogsAction(filters?: {
    coachId?: string
    status?: 'unread' | 'checked' | 'all'
    dateFrom?: string
    dateTo?: string
}) {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized', data: [] }
    }

    const supabase = await createClient()
    let query = supabase
        .from('line_monitoring_logs')
        .select(`
            *,
            profiles:coach_id (full_name)
        `)
        .order('detected_at', { ascending: false })

    if (filters) {
        if (filters.coachId && filters.coachId !== 'all') {
            query = query.eq('coach_id', filters.coachId)
        }
        if (filters.status && filters.status !== 'all') {
            query = query.eq('status', filters.status)
        }
        if (filters.dateFrom) {
            query = query.gte('detected_at', filters.dateFrom)
        }
        if (filters.dateTo) {
            query = query.lte('detected_at', filters.dateTo)
        }
    }

    const { data, error } = await query

    if (error) {
        console.error('getLineMonitoringLogsAction Error:', error)
        return { success: false, error: error.message, data: [] }
    }

    const formattedData = (data || []).map((log: any) => ({
        ...log,
        coach_name: log.profiles?.full_name || '不明なコーチ'
    }))

    return { success: true, data: formattedData }
}

/**
 * ログの確認ステータスを更新します（管理者・担当コーチ）
 */
export async function updateLogStatusAction(logId: string, status: 'unread' | 'checked') {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
        return { success: false, error: 'Unauthorized' }
    }

    // ユーザーが管理者か、または該当ログの担当コーチであることを確認
    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()
    
    const isAdmin = profile?.role === 'admin'

    const { data: log } = await supabase
        .from('line_monitoring_logs')
        .select('coach_id')
        .eq('id', logId)
        .single()

    const isCoachOwner = log?.coach_id === user.id

    if (!isAdmin && !isCoachOwner) {
        return { success: false, error: 'Forbidden' }
    }

    const { error } = await supabase
        .from('line_monitoring_logs')
        .update({ status })
        .eq('id', logId)

    if (error) {
        console.error('updateLogStatusAction Error:', error)
        return { success: false, error: error.message }
    }

    revalidatePath('/admin/line-monitoring')
    return { success: true }
}

/**
 * LINEボットの紐付け設定一覧を取得します（管理者のみ）
 */
export async function getLineBotConfigsAction() {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized', data: [] }
    }

    const supabase = await createClient()

    try {
        const { data, error } = await supabase
            .from('line_bot_configs')
            .select(`
                id,
                coach_id,
                bot_id,
                bot_name,
                gchat_webhook_id,
                channel_access_token,
                auth_mode,
                secret_updated_at,
                created_at,
                profiles:coach_id (full_name)
            `)
            .order('created_at', { ascending: false })

        if (error) throw error

        // 手動でスペース名と認証メタ情報（channel_id / has_secret）を取得・マッピング
        const botIds = (data || []).map((c: any) => c.id).filter(Boolean)
        const [{ data: webhooks }, credSummaryMap] = await Promise.all([
            supabase.from('google_chat_webhooks').select('id, space_name'),
            getCoachLineCredentialsSummaryMap(botIds),
        ])

        const webhookMap = new Map((webhooks || []).map(w => [w.id, w.space_name]))

        // トークン・チャネルシークレット文字列は返却せず、メタ情報とフラグのみを返す
        const formattedData = (data || []).map((config: any) => {
            const cred = credSummaryMap.get(config.id)
            return sanitizeLineBotConfigForClient(config, {
                coach_name: config.profiles?.full_name || '不明なコーチ',
                space_name: config.gchat_webhook_id ? (webhookMap.get(config.gchat_webhook_id) || null) : null,
                channel_id: cred?.channel_id ?? null,
                has_secret: cred?.has_secret ?? false,
            })
        })

        return { success: true, data: formattedData }
    } catch (error: any) {
        console.error('getLineBotConfigsAction Error:', error)
        return { success: false, error: error.message || '設定の取得に失敗しました', data: [] }
    }
}

/**
 * LINEボット紐付け設定を新規登録・更新します（管理者のみ）
 */
export async function saveLineBotConfigAction(data: {
    id?: string
    coach_id: string
    bot_id: string
    bot_name: string
    gchat_webhook_id?: string | null
    custom_webhook_url?: string | null
    custom_space_name?: string | null
    channel_id?: string | null
    channel_secret?: string | null
    channel_access_token?: string | null
    clear_channel_access_token?: boolean
}) {
    const { isAuthorized, user: adminUser } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized' }
    }

    const supabase = await createClient()
    let cleanBotId = data.bot_id.trim()
    let cleanBotName = data.bot_name.trim()
    let gchatWebhookId = data.gchat_webhook_id || null
    const cleanChannelId = data.channel_id?.trim() || null
    const cleanChannelSecret = data.channel_secret?.trim() || null
    const channelAccessToken = data.channel_access_token?.trim() || null
    const customWebhookUrl = data.custom_webhook_url?.trim() || null
    const customSpaceName = data.custom_space_name?.trim() || null

    if (cleanChannelSecret && !cleanChannelId) {
        return {
            success: false,
            error: 'チャネルシークレットを登録・更新する場合はチャネルIDもあわせて入力してください。',
        }
    }

    // 0-1a. チャネルID + チャネルシークレット入力時は 15分ステートレストークン発行＆bot/info検証
    if (cleanChannelId && cleanChannelSecret) {
        try {
            const issued = await issueStatelessLineToken(cleanChannelId, cleanChannelSecret)
            const botInfoResult = await fetchLineBotInfoWithToken(issued.accessToken)
            if (!botInfoResult.success) {
                return { success: false, error: botInfoResult.error }
            }
            if (botInfoResult.botInfo.userId) {
                cleanBotId = botInfoResult.botInfo.userId
            }
            if (!cleanBotName && botInfoResult.botInfo.displayName) {
                cleanBotName = botInfoResult.botInfo.displayName
            }
        } catch (e: any) {
            return {
                success: false,
                error: e?.message || 'チャネルID・チャネルシークレットの検証に失敗しました',
            }
        }
    } else if (channelAccessToken) {
        // 0-1b. 移行期間互換：長期トークンが渡された場合のみ従来どおり /v2/bot/info から解決
        try {
            const botInfoRes = await fetch('https://api.line.me/v2/bot/info', {
                headers: { Authorization: `Bearer ${channelAccessToken}` },
                cache: 'no-store'
            })
            if (botInfoRes.ok) {
                const botInfo = await botInfoRes.json()
                if (botInfo.userId) {
                    cleanBotId = botInfo.userId
                }
            }
        } catch (e) {
            console.error('saveLineBotConfigAction: Failed to fetch bot userId from LINE:', e)
        }
    }

    // 0-2. 直接 Webhook URL が入力されている場合の処理
    if (customWebhookUrl) {
        if (!customWebhookUrl.startsWith('https://chat.googleapis.com/')) {
            return { success: false, error: 'Google Chatの有効なWebhook URLを入力してください (https://chat.googleapis.com/...)' }
        }

        const targetSpaceName = customSpaceName || `${cleanBotName || 'コーチ'} 連絡用`

        // 既存の webhook_url があるか確認
        const { data: existingWebhook } = await supabase
            .from('google_chat_webhooks')
            .select('id, space_name')
            .eq('webhook_url', customWebhookUrl)
            .maybeSingle()

        if (existingWebhook) {
            gchatWebhookId = existingWebhook.id
            // スペース名が指定されていて変更がある場合は更新
            if (customSpaceName && existingWebhook.space_name !== customSpaceName) {
                await supabase
                    .from('google_chat_webhooks')
                    .update({ space_name: customSpaceName, active: true })
                    .eq('id', existingWebhook.id)
            }
        } else {
            // 新規作成
            const { data: newWebhook, error: webhookError } = await supabase
                .from('google_chat_webhooks')
                .insert({
                    space_name: targetSpaceName,
                    webhook_url: customWebhookUrl,
                    active: true
                })
                .select('id')
                .single()

            if (webhookError) {
                console.error('saveLineBotConfigAction webhook insert error:', webhookError)
                return { success: false, error: 'Webhookの登録に失敗しました: ' + webhookError.message }
            }
            gchatWebhookId = newWebhook.id
        }
    } else if (data.custom_webhook_url !== undefined && !customWebhookUrl) {
        // 空文字が明示的に渡された場合は未設定（null）にする
        gchatWebhookId = null
    }

    // 1. 同一 bot_id が自分以外で既に登録されていないか事前チェック
    let checkQuery = supabase
        .from('line_bot_configs')
        .select('id, bot_name, profiles:coach_id(full_name)')
        .eq('bot_id', cleanBotId)

    if (data.id) {
        checkQuery = checkQuery.neq('id', data.id)
    }

    const { data: existingConfig } = await checkQuery.maybeSingle()

    if (existingConfig) {
        const coachName = (existingConfig as any).profiles?.full_name || '他のアカウント'
        return { 
            success: false, 
            error: `このボットID（${cleanBotId}）はすでに「${coachName}」の設定（${existingConfig.bot_name}）として登録されています。一覧の「編集」ボタンから変更するか、別のボットIDを指定してください。` 
        }
    }

    let savedBotConfigId = data.id || ''
    if (data.id) {
        // 更新（Write-Only: 空入力時は既存の channel_access_token を維持する）
        const updatePayload = buildLineBotConfigUpdatePayload({
            coach_id: data.coach_id,
            bot_id: cleanBotId,
            bot_name: cleanBotName,
            gchat_webhook_id: gchatWebhookId,
            channel_access_token: data.channel_access_token,
            clear_channel_access_token: data.clear_channel_access_token,
        })
        const { error } = await supabase
            .from('line_bot_configs')
            .update(updatePayload)
            .eq('id', data.id)

        if (error) {
            console.error('saveLineBotConfigAction Update Error:', error)
            return { success: false, error: '設定の更新に失敗しました: ' + error.message }
        }
        savedBotConfigId = data.id
    } else {
        // 新規作成
        const { data: insertedRow, error } = await supabase
            .from('line_bot_configs')
            .insert({
                coach_id: data.coach_id,
                bot_id: cleanBotId,
                bot_name: cleanBotName,
                gchat_webhook_id: gchatWebhookId,
                channel_access_token: cleanChannelId && cleanChannelSecret ? null : channelAccessToken,
            })
            .select('id')
            .single()

        if (error || !insertedRow) {
            console.error('saveLineBotConfigAction Insert Error:', error)
            if (error?.code === '23505') {
                return { success: false, error: 'このボットIDは既に登録されています。既存の設定を編集してください。' }
            }
            return { success: false, error: '設定の保存に失敗しました: ' + (error?.message || '') }
        }
        savedBotConfigId = insertedRow.id
    }

    // 2. チャネルID + チャネルシークレットが入力された場合は AES-256-GCM 暗号化保存＆長期トークン廃止
    if (cleanChannelId && cleanChannelSecret && savedBotConfigId) {
        try {
            await saveCoachLineCredentials({
                botConfigId: savedBotConfigId,
                channelId: cleanChannelId,
                channelSecret: cleanChannelSecret,
                updatedBy: adminUser?.id ?? null,
                clearLegacyToken: true,
            })
        } catch (credErr: any) {
            console.error('saveLineBotConfigAction saveCoachLineCredentials Error:', credErr)
            return {
                success: false,
                error: credErr?.message || '暗号化シークレットの保存に失敗しました',
            }
        }
    }

    revalidatePath('/admin/line-monitoring')
    revalidatePath('/admin/coaches')
    revalidatePath(`/admin/coaches/${data.coach_id}`)
    return { success: true }
}

/**
 * LINEボット紐付け設定を削除します（管理者のみ）
 */
export async function deleteLineBotConfigAction(configId: string) {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized' }
    }

    const supabase = await createClient()
    const { error } = await supabase
        .from('line_bot_configs')
        .delete()
        .eq('id', configId)

    if (error) {
        console.error('deleteLineBotConfigAction Error:', error)
        return { success: false, error: error.message }
    }

    revalidatePath('/admin/line-monitoring')
    return { success: true }
}

/**
 * 監視対象になりうるコーチおよび管理者の一覧を取得します（管理者のみ）
 */
export async function getCoachesListAction() {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized', data: [] }
    }

    const supabase = await createClient()
    const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, role')
        .or('role.eq.coach,role.eq.admin')
        .order('full_name', { ascending: true })

    if (error) {
        console.error('getCoachesListAction Error:', error)
        return { success: false, error: error.message, data: [] }
    }

    return { success: true, data }
}

/**
 * LINEのユーザーIDまたは表示名から生徒を検索・特定します（管理者およびコーチのみ）
 */
export async function findStudentByLineInfoAction(lineUserId: string, displayName?: string | null) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    // 1. LINEのユーザーIDで完全一致検索
    const { data: directMatch, error: directError } = await supabase
        .from('students')
        .select('id, full_name, line_user_id')
        .eq('line_user_id', lineUserId)
        .maybeSingle()

    if (directError) {
        console.error('findStudentByLineInfoAction directMatch error:', directError)
    }

    if (directMatch) {
        return { success: true, match: directMatch, candidates: [] }
    }

    // 2. 一致しない場合は、表示名（displayName）で部分一致する生徒を候補として検索
    let candidates: any[] = []
    if (displayName) {
        const { data: matched, error: matchError } = await supabase
            .from('students')
            .select('id, full_name, line_user_id')
            .or(`full_name.ilike.%${displayName}%,second_student_name.ilike.%${displayName}%`)
            .limit(5)

        if (matchError) {
            console.error('findStudentByLineInfoAction candidates error:', matchError)
        } else {
            candidates = matched || []
        }
    }

    return { success: true, match: null, candidates }
}

/**
 * レッスン種別（マスタ）の一覧を取得します（管理者およびコーチのみ）
 */
export async function getLessonMastersListAction() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized', data: [] }

    const { data, error } = await supabase
        .from('lesson_masters')
        .select('id, name, price, is_trial')
        .order('name', { ascending: true })

    if (error) {
        console.error('getLessonMastersListAction Error:', error)
        return { success: false, error: error.message, data: [] }
    }

    return { success: true, data }
}

/**
 * 生徒の簡易一覧を取得します（退会ステータスは除外、coach_id付き）
 */
export async function getStudentsSimpleListAction() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized', data: [] }

    const { data, error } = await supabase
        .from('students')
        .select('id, full_name, coach_id, status')
        .neq('status', 'withdrawn')
        .order('full_name', { ascending: true })

    if (error) {
        console.error('getStudentsSimpleListAction Error:', error)
        return { success: false, error: error.message, data: [] }
    }

    return { success: true, data: data || [] }
}

/**
 * 前日連絡Cronを手動実行・テスト実行します（管理者のみ）
 */
export async function executeLessonReminderCronAction(options?: { dryRun?: boolean; targetDate?: string }) {
    try {
        const { isAuthorized } = await verifyAdminRole()
        if (!isAuthorized) {
            return { success: false, error: 'Unauthorized' }
        }

        const { processLessonReminders } = await import('@/lib/reminders')
        const result = await processLessonReminders(options)
        return result
    } catch (e: any) {
        console.error('executeLessonReminderCronAction Error:', e)
        return { success: false, error: e?.message || '前日連絡の実行中にエラーが発生しました' }
    }
}

/**
 * 管理者用 LINE日程調整検知 Google Chat Webhook設定を取得します
 */
export async function getScheduleMonitoringWebhookAction() {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized', data: null }
    }

    const supabase = await createClient()
    const { data, error } = await supabase
        .from('email_triggers')
        .select('google_chat_webhook_url, google_chat_enabled')
        .eq('id', 'line_schedule_detected')
        .maybeSingle()

    if (error) {
        console.error('getScheduleMonitoringWebhookAction Error:', error)
        return { success: false, error: error.message, data: null }
    }

    return { 
        success: true, 
        data: {
            webhook_url: data?.google_chat_webhook_url || '',
            enabled: data?.google_chat_enabled ?? true
        }
    }
}

/**
 * 管理者用 LINE日程調整検知 Google Chat Webhook設定を保存します
 */
export async function saveScheduleMonitoringWebhookAction(data: { webhook_url: string; enabled: boolean }) {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized' }
    }

    const supabase = await createClient()
    const { error } = await supabase
        .from('email_triggers')
        .upsert({
            id: 'line_schedule_detected',
            name: '公式ラインチャットグループ（チャット相談＆日程調整検知）',
            description: '公式LINEでの顧客からのチャット相談や、生徒・コーチ間の日程調整が検知された際に、管理者専用の公式ラインチャットグループへ自動通知します。',
            google_chat_webhook_url: data.webhook_url.trim() || null,
            google_chat_enabled: data.enabled,
            updated_at: new Date().toISOString()
        })

    if (error) {
        console.error('saveScheduleMonitoringWebhookAction Error:', error)
        return { success: false, error: error.message }
    }

    revalidatePath('/admin/line-monitoring')
    return { success: true }
}

/**
 * 管理者用 公式ラインチャットグループ Google Chat Webhookのテスト送信を行います
 */
export async function testScheduleMonitoringWebhookAction(webhookUrl: string) {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized' }
    }

    if (!webhookUrl || !webhookUrl.trim()) {
        return { success: false, error: 'Webhook URLが入力されていません' }
    }

    try {
        const { sendGoogleChatMessage } = await import('@/lib/google-chat')
        const testMessage = `💬 *【テスト送信: 公式ラインチャットグループ通知】*\n` +
                            `・*対象アカウント*: スイムパートナーズ公式LINE\n` +
                            `・*担当コーチ/事務局*: 事務局管理者\n` +
                            `・*顧客名*: テスト太郎 様\n` +
                            `・*受信内容*: 「体験レッスンの場所について相談したいのですが、空きはありますか？」\n` +
                            `・*送信日時*: ${new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}\n` +
                            `※このメッセージは公式ラインチャットグループ通知のWebhook疎通テストです。`

        const success = await sendGoogleChatMessage(webhookUrl.trim(), testMessage)
        if (!success) {
            return { success: false, error: 'Google Chatへの送信に失敗しました。URLをご確認ください。' }
        }

        return { success: true }
    } catch (e: any) {
        console.error('testScheduleMonitoringWebhookAction Error:', e)
        return { success: false, error: e.message }
    }
}

type VerifyCoachLineTokenResult =
    | {
          success: true
          botInfo: {
              userId: any
              basicId: any
              displayName: any
              pictureUrl?: any
              chatMode?: any
              markAsReadMode?: any
          }
      }
    | {
          success: false
          error: string
      }

/**
 * トークンを用いて LINE Bot 情報を取得する内部共通ヘルパー
 */
async function fetchLineBotInfoByToken(cleanToken: string): Promise<VerifyCoachLineTokenResult> {
    const res = await fetch('https://api.line.me/v2/bot/info', {
        headers: {
            Authorization: `Bearer ${cleanToken}`
        },
        cache: 'no-store'
    })

    if (!res.ok) {
        const errJson = await res.json().catch(() => ({}))
        const errMsg = errJson?.message || `認証エラー (ステータス: ${res.status})`
        return {
            success: false as const,
            error: `LINEアクセストークンの認証に失敗しました: ${errMsg}。トークンが正しくコピーされているかご確認ください。`
        }
    }

    const botInfo = await res.json()
    return {
        success: true as const,
        botInfo: {
            userId: botInfo.userId,
            basicId: botInfo.basicId,
            displayName: botInfo.displayName,
            pictureUrl: botInfo.pictureUrl,
            chatMode: botInfo.chatMode,
            markAsReadMode: botInfo.markAsReadMode
        }
    }
}

/**
 * チャネルID + チャネルシークレットで 15分ステートレストークン発行＆LINEボット接続検証を行います（管理者のみ）
 * ※シークレットおよび発行したトークン文字列はレスポンスに絶対に含めません。
 */
export async function verifyCoachLineCredentialsAction(
    channelId: string,
    channelSecret: string
): Promise<VerifyCoachLineTokenResult> {
    try {
        const { isAuthorized } = await verifyAdminRole()
        if (!isAuthorized) {
            return { success: false, error: 'Unauthorized' }
        }

        const cleanId = channelId?.trim()
        const cleanSecret = channelSecret?.trim()
        if (!cleanId || !cleanSecret) {
            return { success: false, error: 'チャネルIDとチャネルシークレットの両方を入力してください' }
        }

        const issued = await issueStatelessLineToken(cleanId, cleanSecret)
        return await fetchLineBotInfoWithToken(issued.accessToken)
    } catch (e: any) {
        console.error('verifyCoachLineCredentialsAction Error:', e)
        return {
            success: false,
            error: e?.message || 'LINE認証情報の検証中にエラーが発生しました',
        }
    }
}

/**
 * LINE チャネルアクセストークンの有効性をAPI検証します（移行互換用）
 * ※生徒へのメッセージ送信は一切行わず、LINEサーバーに対するボット情報の読み取り確認のみを行います。
 */
export async function verifyCoachLineTokenAction(token: string): Promise<VerifyCoachLineTokenResult> {
    try {
        const { isAuthorized } = await verifyAdminRole()
        if (!isAuthorized) {
            return { success: false, error: 'Unauthorized' }
        }

        const cleanToken = token?.trim()
        if (!cleanToken) {
            return { success: false, error: 'チャネルアクセストークンが入力されていません' }
        }

        return await fetchLineBotInfoByToken(cleanToken)
    } catch (e: any) {
        console.error('verifyCoachLineTokenAction Error:', e)
        return { success: false, error: 'LINEサーバーとの通信中にエラーが発生しました: ' + (e?.message || '') }
    }
}

/**
 * DBに保存済みのコーチLINE認証情報（15分自動発行シークレット優先・旧トークンフォールバック）を
 * サーバー側でのみ参照して接続確認を行います（トークン/シークレット文字列は返却しない）
 */
export async function verifySavedCoachLineTokenAction(botConfigId: string): Promise<VerifyCoachLineTokenResult> {
    try {
        const { isAuthorized } = await verifyAdminRole()
        if (!isAuthorized) {
            return { success: false, error: 'Unauthorized' }
        }

        if (!botConfigId?.trim()) {
            return { success: false, error: '設定IDが指定されていません' }
        }

        const resolved = await getCoachLineAccessTokenByBotConfigId(botConfigId.trim())
        if (!resolved?.accessToken) {
            return {
                success: false,
                error: '保存済みのLINE認証情報（チャネルシークレットまたはトークン）がありません',
            }
        }

        return await fetchLineBotInfoWithToken(resolved.accessToken)
    } catch (e: any) {
        console.error('verifySavedCoachLineTokenAction Error:', e)
        return { success: false, error: 'LINEサーバーとの通信中にエラーが発生しました: ' + (e?.message || '') }
    }
}

/**
 * コーチ連絡用 Google Chat Webhook の接続テストを行います
 * ※コーチ専用の社内Google Chatスペースにのみ確認通知を送信します。
 */
export async function verifyCoachGChatWebhookAction(webhookUrl: string, coachName: string = 'コーチ') {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized' }
    }

    const cleanUrl = webhookUrl?.trim()
    if (!cleanUrl) {
        return { success: false, error: 'Webhook URLが入力されていません' }
    }

    if (!cleanUrl.startsWith('https://chat.googleapis.com/')) {
        return { success: false, error: 'Google Chatの有効なWebhook URLを入力してください (https://chat.googleapis.com/...)' }
    }

    try {
        const { sendGoogleChatMessage } = await import('@/lib/google-chat')
        const testMessage = `【Swim Partners】連絡用Google Chat接続確認\n\n` +
                            `・対象コーチ: ${coachName}\n` +
                            `・ステータス: 接続正常\n` +
                            `・送信日時: ${new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}\n\n` +
                            `※このメッセージはコーチ連絡用スペースの設定確認テストです。前日レッスンリマインド時にこのスペースへ通知されます。`

        const success = await sendGoogleChatMessage(cleanUrl, testMessage)
        if (!success) {
            return { success: false, error: 'Google Chatスペースへの送信に失敗しました。Webhook URLが正しいかご確認ください。' }
        }

        return { success: true }
    } catch (e: any) {
        console.error('verifyCoachGChatWebhookAction Error:', e)
        return { success: false, error: e.message }
    }
}

/**
 * 事務局公式LINEのステップ配信リード一覧を取得します（管理者のみ）
 */
export async function getOfficialLineStepLeadsAction() {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized', data: [] }
    }

    const supabase = await createClient()

    try {
        // app_configs から line_step:* を全件取得
        const { data: configs } = await supabase
            .from('app_configs')
            .select('key, value, updated_at')
            .like('key', 'line_step:%')

        // students から status: friend_only の生徒も取得してマージ
        const { data: students } = await supabase
            .from('students')
            .select('id, full_name, line_user_id, status, created_at')
            .not('line_user_id', 'is', null)

        const studentMap = new Map((students || []).map(s => [s.line_user_id, s]))

        const leads: any[] = []

        for (const cfg of configs || []) {
            try {
                const parsed = JSON.parse(cfg.value)
                const student = studentMap.get(parsed.line_user_id)
                leads.push({
                    ...parsed,
                    student_id: student?.id || null,
                    full_name: student?.full_name || parsed.display_name || '公式LINE友だち',
                    current_student_status: student?.status || parsed.status
                })
            } catch {}
        }

        // configs にないが students で friend_only なユーザーも補完
        for (const s of students || []) {
            if (s.status === 'friend_only' && s.line_user_id && !leads.some(l => l.line_user_id === s.line_user_id)) {
                leads.push({
                    line_user_id: s.line_user_id,
                    display_name: s.full_name,
                    full_name: s.full_name,
                    student_id: s.id,
                    status: 'friend_only',
                    step_stage: 0,
                    followed_at: s.created_at,
                    next_send_at: null,
                    last_sent_at: null,
                    is_blocked: false,
                    current_student_status: 'friend_only'
                })
            }
        }

        // 新しい順にソート
        leads.sort((a, b) => new Date(b.followed_at || 0).getTime() - new Date(a.followed_at || 0).getTime())

        return { success: true, data: leads }
    } catch (e: any) {
        console.error('getOfficialLineStepLeadsAction Error:', e)
        return { success: false, error: e.message, data: [] }
    }
}

/**
 * 事務局公式LINEステップ配信のステータスまたは配信停止を手動更新します（管理者のみ）
 */
export async function updateStepLeadStatusAction(lineUserId: string, newStatus: string, stopDelivery: boolean = false) {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized' }
    }

    try {
        const { getStepLeadState, saveStepLeadState } = await import('@/lib/line-step-reminders')
        const state = await getStepLeadState(lineUserId)

        if (state) {
            state.status = newStatus as any
            if (stopDelivery || newStatus !== 'friend_only') {
                state.step_stage = -1
                state.next_send_at = null
            } else if (newStatus === 'friend_only' && state.step_stage === -1) {
                // 再開
                state.step_stage = 0
                state.next_send_at = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
            }
            await saveStepLeadState(state)
        }

        // students テーブルも更新
        const supabase = await createClient()
        const { data: prevStudents } = await supabase
            .from('students')
            .select('id, full_name, status, coach_id, line_user_id')
            .eq('line_user_id', lineUserId)

        await supabase
            .from('students')
            .update({ status: newStatus })
            .eq('line_user_id', lineUserId)

        if (prevStudents && prevStudents.length > 0) {
            const { syncLineDisplayNameForStudent } = await import('@/lib/line-display-name-service')
            for (const prevStd of prevStudents) {
                await syncLineDisplayNameForStudent({
                    studentId: prevStd.id,
                    prev: {
                        name: prevStd.full_name,
                        lineUserId: prevStd.line_user_id,
                        status: prevStd.status,
                        coachId: prevStd.coach_id || null,
                    },
                    next: {
                        name: prevStd.full_name,
                        lineUserId: prevStd.line_user_id,
                        status: newStatus,
                        coachId: prevStd.coach_id || null,
                    },
                })
            }
        }

        revalidatePath('/admin/line-monitoring')
        revalidatePath('/customers')
        return { success: true }
    } catch (e: any) {
        console.error('updateStepLeadStatusAction Error:', e)
        return { success: false, error: e.message }
    }
}

/**
 * ステップ配信を手動即時実行（テストまたは手動トリガー）
 */
export async function triggerStepRemindersNowAction(dryRun: boolean = false) {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized' }
    }

    try {
        const { processLineStepReminders } = await import('@/lib/line-step-reminders')
        const result = await processLineStepReminders({ dryRun })
        revalidatePath('/admin/line-monitoring')
        return { success: true, ...result }
    } catch (e: any) {
        console.error('triggerStepRemindersNowAction Error:', e)
        return { success: false, error: e.message }
    }
}

/**
 * ステップ配信のメッセージテンプレート設定を取得（管理者のみ）
 */
export async function getStepTemplatesAction() {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized', data: null }
    }

    try {
        const { getStepMessageTemplates, DEFAULT_STEP_TEMPLATES } = await import('@/lib/line-step-reminders')
        const templates = await getStepMessageTemplates()
        return { success: true, data: templates, defaultTemplates: DEFAULT_STEP_TEMPLATES }
    } catch (e: any) {
        console.error('getStepTemplatesAction Error:', e)
        return { success: false, error: e.message, data: null }
    }
}

/**
 * ステップ配信のメッセージテンプレート設定を保存（管理者のみ）
 */
export async function saveStepTemplatesAction(templates: any) {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized' }
    }

    try {
        const { saveStepMessageTemplates } = await import('@/lib/line-step-reminders')
        const success = await saveStepMessageTemplates(templates)
        if (!success) {
            return { success: false, error: 'テンプレートの保存に失敗しました' }
        }
        revalidatePath('/admin/line-monitoring')
        return { success: true }
    } catch (e: any) {
        console.error('saveStepTemplatesAction Error:', e)
        return { success: false, error: e.message }
    }
}

/**
 * Geminiを用いたステップ配信メッセージ自然化プレビュー生成（管理者のみ・テスト太郎デフォルト）
 */
export async function previewGeminiStepMessageAction(params: {
    stepStage: 1 | 2 | 3
    templateBody: string
    customerName?: string
    customInstructions?: string
}) {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized', naturalizedText: '' }
    }

    try {
        const { generateNaturalStepMessage } = await import('@/lib/line-step-gemini')
        const appUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://manager.swim-partners.com'
        const trialLiffId = process.env.NEXT_PUBLIC_TRIAL_LIFF_ID || process.env.NEXT_PUBLIC_LIFF_ID || '2009159689-dWjvcfS7'
        const trialFormUrl = trialLiffId ? `https://liff.line.me/${trialLiffId}` : `${appUrl}/trial`

        // テスト・プレビュー時は指定がなければ安全規約に従い会員番号0035（テスト太郎）を使用
        const targetName = params.customerName || 'テスト太郎'

        const res = await generateNaturalStepMessage({
            stepStage: params.stepStage,
            originalTemplateText: params.templateBody,
            customerName: targetName,
            trialUrl: trialFormUrl,
            customInstructions: params.customInstructions,
        })

        return {
            success: true,
            naturalizedText: res.text,
            wasAiGenerated: res.wasAiGenerated,
            modelUsed: res.modelUsed,
            error: res.error,
        }
    } catch (e: any) {
        console.error('previewGeminiStepMessageAction Error:', e)
        return { success: false, error: e.message, naturalizedText: '' }
    }
}

/**
 * 体験レッスン終了後フォロー設定（ON/OFFおよびテンプレート文面）を取得
 */
export async function getTrialFollowupConfigAction() {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false as const, error: 'Unauthorized', enabled: true, template: '', gchatWebhookUrl: null as string | null }
    }

    try {
        const { getTrialFollowupConfig } = await import('@/lib/line-trial-followup')
        const config = await getTrialFollowupConfig()
        return { success: true as const, ...config }
    } catch (e: any) {
        console.error('getTrialFollowupConfigAction Error:', e)
        return { success: false as const, error: e.message, enabled: true, template: '', gchatWebhookUrl: null as string | null }
    }
}

/**
 * 体験レッスン終了後フォロー設定を保存
 */
export async function saveTrialFollowupConfigAction(params: {
    enabled: boolean
    template: string
    gchatWebhookUrl?: string | null
}) {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized' }
    }

    try {
        const { saveTrialFollowupConfig } = await import('@/lib/line-trial-followup')
        const res = await saveTrialFollowupConfig(params)
        revalidatePath('/admin/line-monitoring')
        return res
    } catch (e: any) {
        console.error('saveTrialFollowupConfigAction Error:', e)
        return { success: false, error: e.message }
    }
}

/**
 * 体験レッスン終了後フォローメッセージのテスト送信（厳格ルール: 会員番号0035、テスト太郎様限定）
 */
export async function testSendTrialFollowupAction(params?: {
    template?: string
}) {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized' }
    }

    try {
        const { createAdminClient } = await import('@/lib/supabase/admin')
        const { sendTrialLessonFollowupLineMessage, TEST_TARO_STUDENT_NUMBER } = await import('@/lib/line-trial-followup')
        const supabaseAdmin = createAdminClient()

        // 厳格ルール: テスト太郎（会員番号0035）のみを取得
        const { data: testStudent, error: findErr } = await supabaseAdmin
            .from('students')
            .select('id, full_name, student_number, line_user_id')
            .eq('student_number', TEST_TARO_STUDENT_NUMBER)
            .maybeSingle()

        if (findErr || !testStudent) {
            return {
                success: false,
                error: `テスト対象顧客（会員番号: ${TEST_TARO_STUDENT_NUMBER}、テスト太郎）が見つかりませんでした`,
            }
        }

        if (!testStudent.line_user_id) {
            return {
                success: false,
                error: `テスト太郎（会員番号: ${TEST_TARO_STUDENT_NUMBER}）にLINE User IDが連携されていません`,
            }
        }

        const sendResult = await sendTrialLessonFollowupLineMessage({
            studentId: testStudent.id,
            forceSend: true,
            customTemplate: params?.template,
            lessonDate: new Date().toISOString(),
            location: '東京体育館プール',
        })

        if (!sendResult.success) {
            return {
                success: false,
                error: sendResult.error || sendResult.skipReason || 'テスト送信に失敗しました',
            }
        }

        revalidatePath('/admin/line-monitoring')
        return {
            success: true,
            messageText: sendResult.messageText,
            recipient: `${testStudent.full_name} 様 (${testStudent.student_number})`,
        }
    } catch (e: any) {
        console.error('testSendTrialFollowupAction Error:', e)
        return { success: false, error: e.message }
    }
}

/**
 * 体験レッスンフォロー未送信時のGoogle Chat手動送信用通知テスト（厳格ルール: 会員番号0035、テスト太郎様限定）
 */
export async function testSendTrialFollowupGChatAction(params?: {
    template?: string
    gchatWebhookUrl?: string | null
}) {
    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return { success: false, error: 'Unauthorized' }
    }

    try {
        const { createAdminClient } = await import('@/lib/supabase/admin')
        const {
            notifyTrialFollowupExclusionToGoogleChat,
            DEFAULT_TRIAL_FOLLOWUP_TEMPLATE,
            TEST_TARO_STUDENT_NUMBER,
        } = await import('@/lib/line-trial-followup')
        const supabaseAdmin = createAdminClient()

        // 厳格ルール: テスト太郎（会員番号0035）のみを検索
        const { data: testStudent, error: findErr } = await supabaseAdmin
            .from('students')
            .select(`
                id,
                full_name,
                student_number,
                contact_email,
                contact_phone,
                coach:coach_id(full_name)
            `)
            .eq('student_number', TEST_TARO_STUDENT_NUMBER)
            .maybeSingle()

        if (findErr || !testStudent) {
            return {
                success: false,
                error: `テスト対象顧客（会員番号: ${TEST_TARO_STUDENT_NUMBER}、テスト太郎）が見つかりませんでした`,
            }
        }

        const rawTemplate = params?.template || DEFAULT_TRIAL_FOLLOWUP_TEMPLATE
        const coachName = (testStudent.coach as any)?.full_name || '担当コーチ'
        const lessonDate = new Date().toISOString()
        const location = '東京体育館プール（テスト）'

        const variables: Record<string, string> = {
            name: testStudent.full_name,
            student_name: testStudent.full_name,
            student_number: testStudent.student_number || '',
            coach_name: coachName,
            lesson_date: new Date().toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }),
            location,
            enroll_url: 'https://liff.line.me/2009159689-Ugq1NLXe',
            survey_url: 'https://forms.gle/nNJMpU9TwQ4hkmPR7',
        }

        let renderedMessage = rawTemplate
        for (const [k, v] of Object.entries(variables)) {
            renderedMessage = renderedMessage.replace(new RegExp(`[{｛]{1,2}\\s*${k}\\s*[}｝]{1,2}`, 'gi'), v)
        }

        const sent = await notifyTrialFollowupExclusionToGoogleChat({
            studentName: testStudent.full_name,
            studentNumber: testStudent.student_number,
            studentId: testStudent.id,
            lineUserId: null,
            contactPhone: testStudent.contact_phone,
            contactEmail: testStudent.contact_email,
            coachName,
            lessonDate,
            location,
            reason: '【テスト通知】LINE送信除外時のGoogle Chat通知テスト（会員番号: 0035 テスト太郎様）',
            messageText: renderedMessage,
        })

        if (!sent) {
            return {
                success: false,
                error: 'Google Chatへの通知送信に失敗しました。Webhook URLが正しく設定されているかご確認ください。',
            }
        }

        return {
            success: true,
            recipient: `${testStudent.full_name} 様 (${testStudent.student_number})`,
            messageText: renderedMessage,
        }
    } catch (e: any) {
        console.error('testSendTrialFollowupGChatAction Error:', e)
        return { success: false, error: e.message }
    }
}






