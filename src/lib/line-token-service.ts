import { createAdminClient } from '@/lib/supabase/admin'
import { isOfficialBotDestination } from '@/lib/line-step-reminders'
import {
    decryptLineChannelSecret,
    encryptLineChannelSecret,
    verifyLineWebhookSignature,
} from '@/lib/line-secret-crypto'

export const LINE_STATELESS_TOKEN_ENDPOINT = 'https://api.line.me/oauth2/v3/token'
export const LINE_TOKEN_CACHE_TTL_MS = 10 * 60 * 1000 // 15分有効に対し5分の安全マージン

interface CachedStatelessToken {
    accessToken: string
    expiresAtMs: number
}

const tokenCache = new Map<string, CachedStatelessToken>()

export function clearCoachLineTokenCache(botConfigId?: string): void {
    if (botConfigId) {
        tokenCache.delete(botConfigId)
        return
    }
    tokenCache.clear()
}

function sleep(ms: number): Promise<void> {
    if (ms <= 0) return Promise.resolve()
    return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * LINE Messaging API の 15分有効ステートレスチャネルアクセストークンを発行する。
 * 429（レート制限）および 5xx 一時障害時は指数バックオフでリトライする。
 * ※ エラー文面にチャネルシークレットやトークン文字列を含めない。
 */
export async function issueStatelessLineToken(
    channelId: string,
    channelSecret: string,
    options?: {
        fetchImpl?: typeof fetch
        retryDelaysMs?: number[]
    }
): Promise<{ accessToken: string; expiresIn: number }> {
    const cleanChannelId = channelId?.trim()
    const cleanChannelSecret = channelSecret?.trim()
    if (!cleanChannelId || !cleanChannelSecret) {
        throw new Error('LINE Channel ID と Channel Secret は必須です。')
    }

    const fetchFn = options?.fetchImpl ?? fetch
    const retryDelays = options?.retryDelaysMs ?? [200, 500]
    const formBody = new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: cleanChannelId,
        client_secret: cleanChannelSecret,
    })

    let lastStatus = 0
    let lastErrorDescription = ''

    for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
        try {
            const res = await fetchFn(LINE_STATELESS_TOKEN_ENDPOINT, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: formBody.toString(),
                cache: 'no-store',
            })

            const json = await res.json().catch(() => ({}))
            if (res.ok && typeof json?.access_token === 'string' && json.access_token.trim()) {
                return {
                    accessToken: json.access_token.trim(),
                    expiresIn: typeof json?.expires_in === 'number' ? json.expires_in : 900,
                }
            }

            lastStatus = res.status
            lastErrorDescription =
                typeof json?.error_description === 'string'
                    ? json.error_description
                    : typeof json?.error === 'string'
                        ? json.error
                        : `HTTP ${res.status}`

            const shouldRetry =
                (res.status === 429 || res.status >= 500) && attempt < retryDelays.length
            if (shouldRetry) {
                await sleep(retryDelays[attempt])
                continue
            }
            break
        } catch (err: any) {
            lastErrorDescription = err?.message || 'ネットワークエラー'
            if (attempt < retryDelays.length) {
                await sleep(retryDelays[attempt])
                continue
            }
            break
        }
    }

    throw new Error(
        `LINEステートレストークン発行に失敗しました（${lastStatus ? `HTTP ${lastStatus}: ` : ''}${lastErrorDescription || '認証エラー'}）`
    )
}

export interface LineBotInfo {
    userId: string
    basicId: string | null
    displayName: string
    pictureUrl?: string
    chatMode?: string
    markAsReadMode?: string
}

/**
 * 有効なアクセストークンを用いて LINE Bot 情報（GET /v2/bot/info）を取得する
 */
export async function fetchLineBotInfoWithToken(
    accessToken: string,
    fetchImpl?: typeof fetch
): Promise<{ success: true; botInfo: LineBotInfo } | { success: false; error: string }> {
    const cleanToken = accessToken?.trim()
    if (!cleanToken) {
        return { success: false, error: 'アクセストークンが空です。' }
    }

    const fetchFn = fetchImpl ?? fetch
    try {
        const res = await fetchFn('https://api.line.me/v2/bot/info', {
            headers: { Authorization: `Bearer ${cleanToken}` },
            cache: 'no-store',
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.userId) {
            return {
                success: false,
                error:
                    typeof data?.message === 'string' && data.message
                        ? `LINE認証エラー: ${data.message}`
                        : `LINE認証エラー（HTTP ${res.status}）`,
            }
        }

        return {
            success: true,
            botInfo: {
                userId: String(data.userId),
                basicId: typeof data.basicId === 'string' ? data.basicId : null,
                displayName: typeof data.displayName === 'string' ? data.displayName : '公式LINE',
                pictureUrl: typeof data.pictureUrl === 'string' ? data.pictureUrl : undefined,
                chatMode: typeof data.chatMode === 'string' ? data.chatMode : undefined,
                markAsReadMode:
                    typeof data.markAsReadMode === 'string' ? data.markAsReadMode : undefined,
            },
        }
    } catch (err: any) {
        return {
            success: false,
            error: `LINEサーバーとの通信に失敗しました: ${err?.message || '不明なエラー'}`,
        }
    }
}

export interface CoachAccessTokenResolutionInput {
    botConfigId: string
    credentials?: {
        channel_id: string
        channel_secret_encrypted: string
    } | null
    legacyAccessToken?: string | null
}

/**
 * コーチ別 LINE アクセストークンを解決する純粋コア関数。
 * 1. キャッシュが有効なら即返却（10分TTL）
 * 2. 暗号化認証情報（channel_id + channel_secret_encrypted）があれば復号して 15分 stateless トークンを発行
 * 3. 未移行ボットに限り、移行期間フォールバックとして既存長期トークンを返却
 */
export async function resolveCoachAccessToken(
    input: CoachAccessTokenResolutionInput,
    options?: {
        fetchImpl?: typeof fetch
        nowMs?: number
        retryDelaysMs?: number[]
    }
): Promise<{ accessToken: string; source: 'stateless' | 'legacy_token' } | null> {
    const nowMs = options?.nowMs ?? Date.now()

    if (
        input.credentials?.channel_id?.trim() &&
        input.credentials?.channel_secret_encrypted?.trim()
    ) {
        const cached = tokenCache.get(input.botConfigId)
        if (cached && cached.expiresAtMs > nowMs) {
            return { accessToken: cached.accessToken, source: 'stateless' }
        }

        const plainSecret = decryptLineChannelSecret(
            input.credentials.channel_secret_encrypted,
            input.botConfigId
        )
        const issued = await issueStatelessLineToken(
            input.credentials.channel_id.trim(),
            plainSecret,
            {
                fetchImpl: options?.fetchImpl,
                retryDelaysMs: options?.retryDelaysMs,
            }
        )

        const ttlMs = Math.min(
            LINE_TOKEN_CACHE_TTL_MS,
            Math.max(60_000, issued.expiresIn * 1000 - 300_000)
        )
        tokenCache.set(input.botConfigId, {
            accessToken: issued.accessToken,
            expiresAtMs: nowMs + ttlMs,
        })

        return { accessToken: issued.accessToken, source: 'stateless' }
    }

    const legacy = input.legacyAccessToken?.trim()
    if (legacy) {
        return { accessToken: legacy, source: 'legacy_token' }
    }

    return null
}

/**
 * line_bot_configs.id をキーにコーチ別 LINE アクセストークンを取得する（15分 stateless 優先＋未移行フォールバック）
 */
export async function getCoachLineAccessTokenByBotConfigId(
    botConfigId: string
): Promise<{ accessToken: string; source: 'stateless' | 'legacy_token' } | null> {
    if (!botConfigId?.trim()) return null
    const adminClient = createAdminClient()

    const [{ data: botRow }, { data: credRow }] = await Promise.all([
        adminClient
            .from('line_bot_configs')
            .select('id, channel_access_token')
            .eq('id', botConfigId.trim())
            .maybeSingle(),
        adminClient
            .from('line_bot_credentials')
            .select('channel_id, channel_secret_encrypted')
            .eq('bot_config_id', botConfigId.trim())
            .maybeSingle(),
    ])

    if (!botRow) return null

    return resolveCoachAccessToken({
        botConfigId: botRow.id,
        credentials: credRow,
        legacyAccessToken: botRow.channel_access_token,
    })
}

/**
 * coach_id をキーにコーチ別 LINE アクセストークンを取得する
 */
export async function getCoachLineAccessTokenByCoachId(
    coachId: string
): Promise<{ accessToken: string; botConfigId: string; source: 'stateless' | 'legacy_token' } | null> {
    if (!coachId?.trim()) return null
    const adminClient = createAdminClient()

    const { data: botRow } = await adminClient
        .from('line_bot_configs')
        .select('id, channel_access_token')
        .eq('coach_id', coachId.trim())
        .maybeSingle()

    if (!botRow) return null

    const { data: credRow } = await adminClient
        .from('line_bot_credentials')
        .select('channel_id, channel_secret_encrypted')
        .eq('bot_config_id', botRow.id)
        .maybeSingle()

    const resolved = await resolveCoachAccessToken({
        botConfigId: botRow.id,
        credentials: credRow,
        legacyAccessToken: botRow.channel_access_token,
    })

    if (!resolved) return null
    return {
        ...resolved,
        botConfigId: botRow.id,
    }
}

/**
 * コーチ別 LINE チャネルシークレットを AES-256-GCM で暗号化して line_bot_credentials へ保存し、
 * line_bot_configs を auth_mode = 'stateless' へ更新する（旧長期トークン・旧平文シークレットはデフォルトで消去）
 */
export async function saveCoachLineCredentials(params: {
    botConfigId: string
    channelId: string
    channelSecret: string
    updatedBy?: string | null
    clearLegacyToken?: boolean
}): Promise<void> {
    const cleanBotId = params.botConfigId?.trim()
    const cleanChannelId = params.channelId?.trim()
    const cleanSecret = params.channelSecret?.trim()

    if (!cleanBotId || !cleanChannelId || !cleanSecret) {
        throw new Error('認証情報の保存には botConfigId・Channel ID・Channel Secret が必須です。')
    }

    const encryptedSecret = encryptLineChannelSecret(cleanSecret, cleanBotId, 1)
    const nowIso = new Date().toISOString()
    const adminClient = createAdminClient()

    const { error: credErr } = await adminClient.from('line_bot_credentials').upsert(
        {
            bot_config_id: cleanBotId,
            channel_id: cleanChannelId,
            channel_secret_encrypted: encryptedSecret,
            key_version: 1,
            updated_by: params.updatedBy ?? null,
            updated_at: nowIso,
        },
        { onConflict: 'bot_config_id' }
    )

    if (credErr) {
        throw new Error(`暗号化認証情報の保存に失敗しました: ${credErr.message}`)
    }

    const configUpdate: Record<string, unknown> = {
        auth_mode: 'stateless',
        secret_updated_at: nowIso,
        channel_secret: null,
    }
    if (params.clearLegacyToken !== false) {
        configUpdate.channel_access_token = null
    }

    const { error: cfgErr } = await adminClient
        .from('line_bot_configs')
        .update(configUpdate)
        .eq('id', cleanBotId)

    if (cfgErr) {
        throw new Error(`ボット認証方式の更新に失敗しました: ${cfgErr.message}`)
    }

    clearCoachLineTokenCache(cleanBotId)
}

export interface CoachLineCredentialsSummary {
    channel_id: string
    has_secret: boolean
    updated_at: string | null
}

/**
 * 管理画面表示用の認証メタ情報（channel_id / has_secret / updated_at）のみを取得する。
 * ※ channel_secret_encrypted は絶対に SELECT・返却しない。
 */
export async function getCoachLineCredentialsSummaryMap(
    botConfigIds: string[]
): Promise<Map<string, CoachLineCredentialsSummary>> {
    const map = new Map<string, CoachLineCredentialsSummary>()
    const validIds = botConfigIds.map((id) => id?.trim()).filter(Boolean)
    if (validIds.length === 0) return map

    const adminClient = createAdminClient()
    const { data, error } = await adminClient
        .from('line_bot_credentials')
        .select('bot_config_id, channel_id, updated_at')
        .in('bot_config_id', validIds)

    if (error) {
        // マイグレーション未適用環境でも画面がクラッシュしないよう警告に留める
        console.warn('[line-token-service] getCoachLineCredentialsSummaryMap warning:', error.message)
        return map
    }

    for (const row of data ?? []) {
        if (row?.bot_config_id) {
            map.set(row.bot_config_id, {
                channel_id: row.channel_id || '',
                has_secret: true,
                updated_at: typeof row.updated_at === 'string' ? row.updated_at : null,
            })
        }
    }
    return map
}

export interface WebhookLookupBot {
    botConfigId: string
    coachId: string
    botName: string
    gchatWebhookId: string | null
    channelSecretEncrypted: string | null
}

export type VerifyIncomingWebhookResult =
    | {
          ok: true
          isOfficial: boolean
          bot?: {
              botConfigId: string
              coachId: string
              botName: string
              gchatWebhookId: string | null
          }
      }
    | {
          ok: false
          status: 401
          reason: string
      }

/**
 * 受信 LINE Webhook の署名検証コア（即時 Fail-Closed・共有シークレット廃止）。
 * - 公式ボット宛: LINE_CHANNEL_SECRET のみで検証
 * - コーチ別ボット宛: line_bot_credentials.channel_secret_encrypted を復号して検証
 * - 署名欠落・未設定・シークレット未登録・復号エラー・署名不一致はすべて 401 で拒否
 */
export async function verifyIncomingLineWebhook(params: {
    rawBody: string
    signature: string
    destination: string
    officialChannelSecret?: string | null
    lookupCoachBot: (destination: string) => Promise<WebhookLookupBot | null>
}): Promise<VerifyIncomingWebhookResult> {
    const cleanDest = params.destination?.trim() || ''
    const cleanSig = params.signature?.trim() || ''

    if (!cleanDest || !cleanSig) {
        return { ok: false, status: 401, reason: 'missing_destination_or_signature' }
    }

    if (isOfficialBotDestination(cleanDest)) {
        const officialSecret = params.officialChannelSecret?.trim() || ''
        if (!officialSecret) {
            return { ok: false, status: 401, reason: 'official_secret_not_configured' }
        }
        const valid = verifyLineWebhookSignature(params.rawBody, cleanSig, officialSecret)
        if (!valid) {
            return { ok: false, status: 401, reason: 'invalid_official_signature' }
        }
        return { ok: true, isOfficial: true }
    }

    const bot = await params.lookupCoachBot(cleanDest)
    if (!bot) {
        return { ok: false, status: 401, reason: 'unknown_bot_destination' }
    }
    if (!bot.channelSecretEncrypted?.trim()) {
        return { ok: false, status: 401, reason: 'coach_secret_not_configured' }
    }

    let plainSecret = ''
    try {
        plainSecret = decryptLineChannelSecret(bot.channelSecretEncrypted, bot.botConfigId)
    } catch {
        return { ok: false, status: 401, reason: 'coach_secret_decrypt_failed' }
    }

    const valid = verifyLineWebhookSignature(params.rawBody, cleanSig, plainSecret)
    if (!valid) {
        return { ok: false, status: 401, reason: 'invalid_coach_signature' }
    }

    return {
        ok: true,
        isOfficial: false,
        bot: {
            botConfigId: bot.botConfigId,
            coachId: bot.coachId,
            botName: bot.botName,
            gchatWebhookId: bot.gchatWebhookId,
        },
    }
}

/**
 * DB参照付きの LINE Webhook 署名検証エントリーポイント
 */
export async function verifyIncomingLineWebhookWithDb(params: {
    rawBody: string
    signature: string
    destination: string
    officialChannelSecret?: string | null
}): Promise<VerifyIncomingWebhookResult> {
    const adminClient = createAdminClient()

    return verifyIncomingLineWebhook({
        rawBody: params.rawBody,
        signature: params.signature,
        destination: params.destination,
        officialChannelSecret: params.officialChannelSecret,
        lookupCoachBot: async (dest) => {
            const { data: botConfig } = await adminClient
                .from('line_bot_configs')
                .select('id, coach_id, bot_name, gchat_webhook_id')
                .eq('bot_id', dest)
                .maybeSingle()

            if (!botConfig) return null

            const { data: cred } = await adminClient
                .from('line_bot_credentials')
                .select('channel_secret_encrypted')
                .eq('bot_config_id', botConfig.id)
                .maybeSingle()

            return {
                botConfigId: botConfig.id,
                coachId: botConfig.coach_id,
                botName: botConfig.bot_name,
                gchatWebhookId: botConfig.gchat_webhook_id || null,
                channelSecretEncrypted: cred?.channel_secret_encrypted || null,
            }
        },
    })
}
