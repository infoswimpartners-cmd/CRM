import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { isGoogleChatSpaceResourceName, safeTimingEqual } from '@/lib/secret-crypto'
import { GLOBAL_COACH_CHAT_SPACE_ID } from '@/lib/google-chat-api'
import {
    computeMessageTextSha256,
    decryptGoogleChatRefreshToken,
    deriveDeterministicRequestUuid,
    encryptGoogleChatRefreshToken,
    redactGoogleChatSecrets,
    resolveGoogleChatSecretMasterKey,
} from '@/lib/google-chat-secret-crypto'
import type { GoogleChatSendActorType } from '@/lib/google-chat-user-send-auth'

/** 接続を許可する唯一の Google Workspace アカウント（環境変数による緩和を禁止し固定） */
export const STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL = 'info@swim-partners.com'

/** system_secrets テーブルにおけるユーザー認証送信用 OAuth リフレッシュトークンのキー */
export const GOOGLE_CHAT_USER_SEND_SECRET_KEY = 'google_chat_user_send_oauth_refresh_token'

/** app_configs テーブルにおけるオーナー指定テスト用スペースのキー */
export const GOOGLE_CHAT_USER_SEND_TEST_SPACE_KEY = 'google_chat_user_send_test_space'

/** OAuth CSRF 対策用 HttpOnly Cookie 名 */
export const GOOGLE_CHAT_USER_SEND_STATE_COOKIE = 'sp_gchat_user_send_oauth_state'

/** 要求する最小限の OAuth スコープ（メッセージ作成＋アカウント確認のみ） */
export const GOOGLE_CHAT_USER_SEND_REQUIRED_CHAT_SCOPE =
    'https://www.googleapis.com/auth/chat.messages.create'
export const GOOGLE_CHAT_USER_SEND_EMAIL_SCOPE =
    'https://www.googleapis.com/auth/userinfo.email'

export const GOOGLE_CHAT_USER_SEND_SCOPES = [
    GOOGLE_CHAT_USER_SEND_REQUIRED_CHAT_SCOPE,
    GOOGLE_CHAT_USER_SEND_EMAIL_SCOPE,
] as const

const MAX_MESSAGE_CHARS = 4096
const MAX_MESSAGE_UTF8_BYTES = 28000
const DEFAULT_TOKEN_TIMEOUT_MS = 10000
const DEFAULT_CHAT_SEND_TIMEOUT_MS = 15000

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type GoogleChatUserSendConnectionState =
    | 'connected'
    | 'token_expired'
    | 'disconnected'
    | 'decryption_error'

export interface GoogleChatUserSendConnectionStatus {
    allowedEmail: typeof STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL
    connectionState: GoogleChatUserSendConnectionState
    connected: boolean
    authorizedEmail: string | null
    grantedScopes: string[]
    connectedAt: string | null
    updatedAt: string | null
    lastErrorCode: string | null
    lastErrorAt: string | null
    oauthClientConfigured: boolean
    encryptionKeyConfigured: boolean
    redirectUri: string
}

export interface CoachGoogleChatSpaceMapping {
    coachId: string
    spaceName: string
    spaceDisplayName: string | null
    isEnabled: boolean
    configuredBy: string | null
    createdAt: string
    updatedAt: string
}

export interface GoogleChatTestSpaceConfig {
    spaceName: string
    spaceDisplayName: string | null
    updatedBy: string | null
    updatedAt: string
}

export interface GoogleChatApprovalInput {
    approved_by: string
    approved_at: string
    approval_reference?: string | null
    approval_channel?: string | null
}

export type GoogleChatSendLogStatus = 'in_progress' | 'sent' | 'failed' | 'unknown'

export type GoogleChatUserSendErrorCode =
    | 'invalid_payload'
    | 'text_only_violation'
    | 'missing_idempotency_key'
    | 'approval_required'
    | 'coach_not_found'
    | 'destination_not_configured'
    | 'ambiguous_destination'
    | 'destination_mismatch'
    | 'webhook_url_forbidden'
    | 'invalid_space_format'
    | 'global_space_forbidden'
    | 'test_space_not_configured'
    | 'test_space_conflicts_with_coach_space'
    | 'test_send_forbids_coach_target'
    | 'oauth_not_connected'
    | 'oauth_config_missing'
    | 'token_decryption_failed'
    | 'token_expired'
    | 'token_refresh_failed'
    | 'insufficient_scope'
    | 'sender_not_in_space'
    | 'rate_limited'
    | 'chat_api_rejected'
    | 'delivery_outcome_unknown'
    | 'upstream_timeout'
    | 'idempotency_conflict'
    | 'send_in_progress'

export interface GoogleChatSendLogRecord {
    id: string
    idempotencyKey: string
    isTest: boolean
    coachId: string | null
    spaceName: string | null
    textSha256: string
    textLength: number
    approvalInfo: GoogleChatApprovalInput
    actorType: GoogleChatSendActorType
    actorId: string | null
    senderEmail: string
    status: GoogleChatSendLogStatus
    googleChatMessageName: string | null
    googleChatCreateTime: string | null
    errorCode: string | null
    errorSummary: string | null
    createdAt: string
    updatedAt: string
}

export interface StoredSecretRow {
    encryptedValue: string
    metadata: Record<string, unknown>
    updatedAt: string | null
}

export interface CoachProfileSummary {
    id: string
    fullName: string | null
    email: string | null
    googleChatEmail: string | null
    role: string | null
}

/**
 * DBアクセス抽象インターフェース（本番は Supabase service_role、単体テストはインメモリ実装を注入可能）
 */
export interface GoogleChatUserSendStore {
    readSecretRow(): Promise<StoredSecretRow | null>
    writeSecretRow(params: {
        encryptedValue: string
        metadata: Record<string, unknown>
        updatedBy: string | null
    }): Promise<void>
    updateSecretMetadata(metadataPatch: Record<string, unknown>): Promise<void>
    deleteSecretRow(): Promise<void>

    getCoachProfile(coachId: string): Promise<CoachProfileSummary | null>
    listCoaches(): Promise<CoachProfileSummary[]>

    getCoachSpaceMappingsByCoachId(coachId: string): Promise<CoachGoogleChatSpaceMapping[]>
    getCoachSpaceMappingsBySpaceName(spaceName: string): Promise<CoachGoogleChatSpaceMapping[]>
    listAllCoachSpaceMappings(): Promise<CoachGoogleChatSpaceMapping[]>
    upsertCoachSpaceMapping(params: {
        coachId: string
        spaceName: string
        spaceDisplayName: string | null
        isEnabled: boolean
        configuredBy: string | null
    }): Promise<CoachGoogleChatSpaceMapping>
    deleteCoachSpaceMapping(coachId: string): Promise<void>

    getTestSpaceConfig(): Promise<GoogleChatTestSpaceConfig | null>
    saveTestSpaceConfig(config: GoogleChatTestSpaceConfig | null): Promise<void>

    claimSendLog(params: {
        idempotencyKey: string
        isTest: boolean
        coachId: string | null
        spaceName: string | null
        textSha256: string
        textLength: number
        approvalInfo: GoogleChatApprovalInput
        actorType: GoogleChatSendActorType
        actorId: string | null
        senderEmail: string
    }): Promise<
        | { claimed: true; record: GoogleChatSendLogRecord }
        | { claimed: false; existing: GoogleChatSendLogRecord }
    >
    updateSendLog(
        id: string,
        patch: {
            spaceName?: string | null
            status?: GoogleChatSendLogStatus
            googleChatMessageName?: string | null
            googleChatCreateTime?: string | null
            errorCode?: string | null
            errorSummary?: string | null
        }
    ): Promise<GoogleChatSendLogRecord>
    listRecentSendLogs(limit?: number): Promise<GoogleChatSendLogRecord[]>
}

function mapDbSendLogRow(row: any): GoogleChatSendLogRecord {
    const rawApproval =
        row.approval_info && typeof row.approval_info === 'object' && !Array.isArray(row.approval_info)
            ? row.approval_info
            : {}
    return {
        id: String(row.id),
        idempotencyKey: String(row.idempotency_key),
        isTest: Boolean(row.is_test),
        coachId: typeof row.coach_id === 'string' ? row.coach_id : null,
        spaceName: typeof row.space_name === 'string' ? row.space_name : null,
        textSha256: String(row.text_sha256),
        textLength: Number(row.text_length ?? 0),
        approvalInfo: {
            approved_by: typeof rawApproval.approved_by === 'string' ? rawApproval.approved_by : '',
            approved_at: typeof rawApproval.approved_at === 'string' ? rawApproval.approved_at : '',
            approval_reference:
                typeof rawApproval.approval_reference === 'string'
                    ? rawApproval.approval_reference
                    : null,
            approval_channel:
                typeof rawApproval.approval_channel === 'string'
                    ? rawApproval.approval_channel
                    : null,
        },
        actorType: row.actor_type === 'muse_api' ? 'muse_api' : 'admin',
        actorId: typeof row.actor_id === 'string' ? row.actor_id : null,
        senderEmail:
            typeof row.sender_email === 'string'
                ? row.sender_email
                : STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
        status: row.status as GoogleChatSendLogStatus,
        googleChatMessageName:
            typeof row.google_chat_message_name === 'string' ? row.google_chat_message_name : null,
        googleChatCreateTime:
            typeof row.google_chat_create_time === 'string' ? row.google_chat_create_time : null,
        errorCode: typeof row.error_code === 'string' ? row.error_code : null,
        errorSummary: typeof row.error_summary === 'string' ? row.error_summary : null,
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
    }
}

function mapDbSpaceMappingRow(row: any): CoachGoogleChatSpaceMapping {
    return {
        coachId: String(row.coach_id),
        spaceName: String(row.space_name),
        spaceDisplayName:
            typeof row.space_display_name === 'string' ? row.space_display_name : null,
        isEnabled: row.is_enabled !== false,
        configuredBy: typeof row.configured_by === 'string' ? row.configured_by : null,
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
    }
}

/**
 * 本番用 Supabase（service_role）ストアを生成する
 */
export function createSupabaseGoogleChatUserSendStore(): GoogleChatUserSendStore {
    const adminClient = createAdminClient()

    return {
        async readSecretRow() {
            const { data, error } = await adminClient
                .from('system_secrets')
                .select('encrypted_value, metadata, updated_at')
                .eq('key', GOOGLE_CHAT_USER_SEND_SECRET_KEY)
                .maybeSingle()

            if (error || !data?.encrypted_value) {
                return null
            }
            const metadata =
                data.metadata && typeof data.metadata === 'object' && !Array.isArray(data.metadata)
                    ? (data.metadata as Record<string, unknown>)
                    : {}
            return {
                encryptedValue: String(data.encrypted_value),
                metadata,
                updatedAt: typeof data.updated_at === 'string' ? data.updated_at : null,
            }
        },

        async writeSecretRow({ encryptedValue, metadata, updatedBy }) {
            const nowIso = new Date().toISOString()
            const { error } = await adminClient.from('system_secrets').upsert(
                {
                    key: GOOGLE_CHAT_USER_SEND_SECRET_KEY,
                    encrypted_value: encryptedValue,
                    metadata,
                    updated_by: updatedBy,
                    updated_at: nowIso,
                },
                { onConflict: 'key' }
            )
            if (error) {
                throw new Error('OAuthトークンの暗号化保存に失敗しました。')
            }
        },

        async updateSecretMetadata(metadataPatch) {
            const current = await this.readSecretRow()
            if (!current) return
            const nextMetadata = {
                ...current.metadata,
                ...metadataPatch,
            }
            await adminClient
                .from('system_secrets')
                .update({
                    metadata: nextMetadata,
                    updated_at: new Date().toISOString(),
                })
                .eq('key', GOOGLE_CHAT_USER_SEND_SECRET_KEY)
        },

        async deleteSecretRow() {
            const { error } = await adminClient
                .from('system_secrets')
                .delete()
                .eq('key', GOOGLE_CHAT_USER_SEND_SECRET_KEY)
            if (error) {
                throw new Error('保存トークンの削除に失敗しました。')
            }
        },

        async getCoachProfile(coachId) {
            const { data, error } = await adminClient
                .from('profiles')
                .select('id, full_name, email, google_chat_email, role')
                .eq('id', coachId)
                .maybeSingle()
            if (error || !data) return null
            return {
                id: String(data.id),
                fullName: typeof data.full_name === 'string' ? data.full_name : null,
                email: typeof data.email === 'string' ? data.email : null,
                googleChatEmail:
                    typeof data.google_chat_email === 'string' ? data.google_chat_email : null,
                role: typeof data.role === 'string' ? data.role : null,
            }
        },

        async listCoaches() {
            const { data, error } = await adminClient
                .from('profiles')
                .select('id, full_name, email, google_chat_email, role')
                .in('role', ['coach', 'admin', 'owner'])
                .order('full_name', { ascending: true })
            if (error || !data) return []
            return data.map((row: any) => ({
                id: String(row.id),
                fullName: typeof row.full_name === 'string' ? row.full_name : null,
                email: typeof row.email === 'string' ? row.email : null,
                googleChatEmail:
                    typeof row.google_chat_email === 'string' ? row.google_chat_email : null,
                role: typeof row.role === 'string' ? row.role : null,
            }))
        },

        async getCoachSpaceMappingsByCoachId(coachId) {
            const { data, error } = await adminClient
                .from('coach_google_chat_spaces')
                .select('*')
                .eq('coach_id', coachId)
            if (error || !data) return []
            return data.map(mapDbSpaceMappingRow)
        },

        async getCoachSpaceMappingsBySpaceName(spaceName) {
            const { data, error } = await adminClient
                .from('coach_google_chat_spaces')
                .select('*')
                .eq('space_name', spaceName)
            if (error || !data) return []
            return data.map(mapDbSpaceMappingRow)
        },

        async listAllCoachSpaceMappings() {
            const { data, error } = await adminClient
                .from('coach_google_chat_spaces')
                .select('*')
                .order('updated_at', { ascending: false })
            if (error || !data) return []
            return data.map(mapDbSpaceMappingRow)
        },

        async upsertCoachSpaceMapping({
            coachId,
            spaceName,
            spaceDisplayName,
            isEnabled,
            configuredBy,
        }) {
            const nowIso = new Date().toISOString()
            const { data, error } = await adminClient
                .from('coach_google_chat_spaces')
                .upsert(
                    {
                        coach_id: coachId,
                        space_name: spaceName,
                        space_display_name: spaceDisplayName,
                        is_enabled: isEnabled,
                        configured_by: configuredBy,
                        updated_at: nowIso,
                    },
                    { onConflict: 'coach_id' }
                )
                .select('*')
                .single()

            if (error || !data) {
                if (error?.code === '23505') {
                    throw new Error('指定されたスペース（spaces/{space}）は既に別のコーチへ設定されています。')
                }
                throw new Error('コーチ別スペース設定の保存に失敗しました。')
            }
            return mapDbSpaceMappingRow(data)
        },

        async deleteCoachSpaceMapping(coachId) {
            const { error } = await adminClient
                .from('coach_google_chat_spaces')
                .delete()
                .eq('coach_id', coachId)
            if (error) {
                throw new Error('コーチ別スペース設定の解除に失敗しました。')
            }
        },

        async getTestSpaceConfig() {
            const { data, error } = await adminClient
                .from('app_configs')
                .select('value, updated_at')
                .eq('key', GOOGLE_CHAT_USER_SEND_TEST_SPACE_KEY)
                .maybeSingle()

            if (error || !data?.value) return null
            try {
                const parsed = JSON.parse(data.value)
                if (!parsed || typeof parsed.space_name !== 'string') return null
                if (!isGoogleChatSpaceResourceName(parsed.space_name)) return null
                return {
                    spaceName: parsed.space_name.trim(),
                    spaceDisplayName:
                        typeof parsed.space_display_name === 'string'
                            ? parsed.space_display_name
                            : null,
                    updatedBy: typeof parsed.updated_by === 'string' ? parsed.updated_by : null,
                    updatedAt:
                        typeof parsed.updated_at === 'string'
                            ? parsed.updated_at
                            : String(data.updated_at || new Date().toISOString()),
                }
            } catch {
                return null
            }
        },

        async saveTestSpaceConfig(config) {
            if (!config) {
                const { error } = await adminClient
                    .from('app_configs')
                    .delete()
                    .eq('key', GOOGLE_CHAT_USER_SEND_TEST_SPACE_KEY)
                if (error) {
                    throw new Error('テスト送信先スペース設定の削除に失敗しました。')
                }
                return
            }

            const payload = JSON.stringify({
                space_name: config.spaceName,
                space_display_name: config.spaceDisplayName,
                updated_by: config.updatedBy,
                updated_at: config.updatedAt,
            })

            const { error } = await adminClient.from('app_configs').upsert(
                {
                    key: GOOGLE_CHAT_USER_SEND_TEST_SPACE_KEY,
                    value: payload,
                    description: 'Owner test-only Google Chat space for user-authenticated send verification',
                    updated_at: config.updatedAt,
                },
                { onConflict: 'key' }
            )
            if (error) {
                throw new Error('テスト送信先スペース設定の保存に失敗しました。')
            }
        },

        async claimSendLog(params) {
            const { data: existingBefore } = await adminClient
                .from('google_chat_user_send_logs')
                .select('*')
                .eq('idempotency_key', params.idempotencyKey)
                .maybeSingle()

            if (existingBefore) {
                return { claimed: false, existing: mapDbSendLogRow(existingBefore) }
            }

            const nowIso = new Date().toISOString()
            const { data: inserted, error: insertErr } = await adminClient
                .from('google_chat_user_send_logs')
                .insert({
                    idempotency_key: params.idempotencyKey,
                    is_test: params.isTest,
                    coach_id: params.coachId,
                    space_name: params.spaceName,
                    text_sha256: params.textSha256,
                    text_length: params.textLength,
                    approval_info: params.approvalInfo,
                    actor_type: params.actorType,
                    actor_id: params.actorId,
                    sender_email: params.senderEmail,
                    status: 'in_progress',
                    created_at: nowIso,
                    updated_at: nowIso,
                })
                .select('*')
                .single()

            if (insertErr) {
                if (insertErr.code === '23505') {
                    const { data: existingAfter } = await adminClient
                        .from('google_chat_user_send_logs')
                        .select('*')
                        .eq('idempotency_key', params.idempotencyKey)
                        .single()
                    if (existingAfter) {
                        return { claimed: false, existing: mapDbSendLogRow(existingAfter) }
                    }
                }
                throw new Error('送信ログ（idempotency）の記録に失敗しました。')
            }

            return { claimed: true, record: mapDbSendLogRow(inserted) }
        },

        async updateSendLog(id, patch) {
            const updatePayload: Record<string, unknown> = {
                updated_at: new Date().toISOString(),
            }
            if (patch.spaceName !== undefined) updatePayload.space_name = patch.spaceName
            if (patch.status !== undefined) updatePayload.status = patch.status
            if (patch.googleChatMessageName !== undefined) {
                updatePayload.google_chat_message_name = patch.googleChatMessageName
            }
            if (patch.googleChatCreateTime !== undefined) {
                updatePayload.google_chat_create_time = patch.googleChatCreateTime
            }
            if (patch.errorCode !== undefined) updatePayload.error_code = patch.errorCode
            if (patch.errorSummary !== undefined) updatePayload.error_summary = patch.errorSummary

            const { data, error } = await adminClient
                .from('google_chat_user_send_logs')
                .update(updatePayload)
                .eq('id', id)
                .select('*')
                .single()

            if (error || !data) {
                throw new Error('送信ログ状態の更新に失敗しました。')
            }
            return mapDbSendLogRow(data)
        },

        async listRecentSendLogs(limit = 30) {
            const safeLimit = Math.min(Math.max(1, limit), 100)
            const { data, error } = await adminClient
                .from('google_chat_user_send_logs')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(safeLimit)
            if (error || !data) return []
            return data.map(mapDbSendLogRow)
        },
    }
}

/**
 * Google Chat ユーザー認証送信用 OAuth クライアント設定を解決する
 */
export function getGoogleChatUserSendOAuthConfig() {
    const clientId =
        process.env.GOOGLE_CHAT_USER_SEND_CLIENT_ID?.trim() ||
        process.env.GOOGLE_CHAT_CLIENT_ID?.trim() ||
        process.env.GOOGLE_CLIENT_ID?.trim() ||
        ''
    const clientSecret =
        process.env.GOOGLE_CHAT_USER_SEND_CLIENT_SECRET?.trim() ||
        process.env.GOOGLE_CHAT_CLIENT_SECRET?.trim() ||
        process.env.GOOGLE_CLIENT_SECRET?.trim() ||
        ''
    const appBaseUrl = (
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXT_PUBLIC_SITE_URL ||
        'https://manager.swim-partners.com'
    ).replace(/\/+$/, '')

    return {
        clientId,
        clientSecret,
        appBaseUrl,
        redirectUri: `${appBaseUrl}/api/admin/google-chat/user-send/callback`,
        authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: 'https://oauth2.googleapis.com/token',
        userInfoUrl: 'https://www.googleapis.com/oauth2/v2/userinfo',
        revokeUrl: 'https://oauth2.googleapis.com/revoke',
    }
}

export function isEncryptionKeyConfigured(): boolean {
    try {
        resolveGoogleChatSecretMasterKey(1)
        return true
    } catch {
        return false
    }
}

/**
 * OAuth CSRF state を生成する（32バイト = 64桁hex）
 */
export function generateGoogleChatOAuthState(): string {
    return crypto.randomBytes(32).toString('hex')
}

export function formatOAuthStateCookieValue(adminUserId: string, state: string): string {
    return `${adminUserId}:${state}`
}

/**
 * OAuth コールバック時の state と HttpOnly Cookie（管理者IDバインド）を定数時間検証する
 */
export function verifyGoogleChatOAuthState(params: {
    cookieValue: string | null | undefined
    queryState: string | null | undefined
    currentAdminUserId: string | null | undefined
}): boolean {
    const cookieVal = params.cookieValue?.trim() || ''
    const stateVal = params.queryState?.trim() || ''
    const adminId = params.currentAdminUserId?.trim() || ''

    if (!cookieVal || !stateVal || !adminId) {
        return false
    }
    if (!/^[0-9a-f]{32,128}$/i.test(stateVal)) {
        return false
    }

    const expected = formatOAuthStateCookieValue(adminId, stateVal)
    return safeTimingEqual(cookieVal, expected)
}

/**
 * info@swim-partners.com 専用の最小スコープ Google OAuth 認可URLを生成する
 */
export function buildGoogleChatUserSendAuthUrl(state: string): string {
    const cfg = getGoogleChatUserSendOAuthConfig()
    if (!cfg.clientId || !cfg.clientSecret) {
        throw new Error('Google OAuth クライアント環境変数が未設定です。')
    }
    if (!isEncryptionKeyConfigured()) {
        throw new Error('トークン暗号化キー環境変数が未設定です。')
    }
    if (!state || !/^[0-9a-f]{32,128}$/i.test(state)) {
        throw new Error('OAuth state が不正です。')
    }

    const params = new URLSearchParams({
        client_id: cfg.clientId,
        redirect_uri: cfg.redirectUri,
        response_type: 'code',
        scope: GOOGLE_CHAT_USER_SEND_SCOPES.join(' '),
        access_type: 'offline',
        prompt: 'consent',
        include_granted_scopes: 'false',
        login_hint: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
        state,
    })

    return `${cfg.authUrl}?${params.toString()}`
}

/**
 * OAuth コールバックで認可コードを交換し、info@swim-partners.com 本人確認＋必須スコープ確認のうえ
 * refresh_token のみを AES-256-GCM 暗号化して保存する（access_token は永続保存しない）。
 */
export async function completeGoogleChatUserSendOAuthCallback(params: {
    code: string
    adminUserId: string
    store?: GoogleChatUserSendStore
    fetchImpl?: FetchLike
}): Promise<
    | {
          success: true
          email: typeof STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL
          grantedScopes: string[]
      }
    | {
          success: false
          errorCode:
              | 'oauth_config_missing'
              | 'token_exchange_failed'
              | 'userinfo_failed'
              | 'unauthorized_google_account'
              | 'missing_required_scope'
              | 'no_refresh_token'
              | 'storage_failed'
          error: string
          rejectedEmail?: string
      }
> {
    const cfg = getGoogleChatUserSendOAuthConfig()
    const fetchFn = params.fetchImpl ?? fetch
    const store = params.store ?? createSupabaseGoogleChatUserSendStore()

    if (!cfg.clientId || !cfg.clientSecret || !isEncryptionKeyConfigured()) {
        return {
            success: false,
            errorCode: 'oauth_config_missing',
            error: 'サーバー側の Google OAuth または暗号化キー設定が不足しています。',
        }
    }

    // 1. 認可コードをトークンへ交換
    const tokenParams = new URLSearchParams({
        code: params.code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: cfg.redirectUri,
        grant_type: 'authorization_code',
    })

    let accessToken = ''
    let refreshToken = ''
    let rawScope = ''

    try {
        const tokenRes = await fetchFn(cfg.tokenUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: tokenParams.toString(),
            cache: 'no-store',
            signal: AbortSignal.timeout(DEFAULT_TOKEN_TIMEOUT_MS),
        })
        const tokenJson: any = await tokenRes.json().catch(() => ({}))
        if (!tokenRes.ok || typeof tokenJson?.access_token !== 'string' || !tokenJson.access_token) {
            return {
                success: false,
                errorCode: 'token_exchange_failed',
                error: 'Google OAuth トークン交換に失敗しました。',
            }
        }
        accessToken = tokenJson.access_token
        refreshToken = typeof tokenJson.refresh_token === 'string' ? tokenJson.refresh_token : ''
        rawScope = typeof tokenJson.scope === 'string' ? tokenJson.scope : ''
    } catch {
        return {
            success: false,
            errorCode: 'token_exchange_failed',
            error: 'Google OAuth トークンエンドポイントへの通信に失敗しました。',
        }
    }

    const bestEffortRevokeTempToken = async () => {
        const tokenToRevoke = refreshToken || accessToken
        if (!tokenToRevoke) return
        try {
            await fetchFn(cfg.revokeUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({ token: tokenToRevoke }).toString(),
                cache: 'no-store',
                signal: AbortSignal.timeout(5000),
            })
        } catch {
            // 失効要求の通信失敗は握りつぶし、トークン値は一切出力しない
        }
    }

    // 2. 認可アカウントのメールアドレス検証（info@swim-partners.com のみ許可）
    let email = ''
    let verifiedEmail = false
    try {
        const infoRes = await fetchFn(cfg.userInfoUrl, {
            method: 'GET',
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: 'no-store',
            signal: AbortSignal.timeout(DEFAULT_TOKEN_TIMEOUT_MS),
        })
        const infoJson: any = await infoRes.json().catch(() => ({}))
        if (!infoRes.ok || typeof infoJson?.email !== 'string') {
            await bestEffortRevokeTempToken()
            return {
                success: false,
                errorCode: 'userinfo_failed',
                error: 'Google アカウント情報の確認に失敗しました。',
            }
        }
        email = infoJson.email.trim().toLowerCase()
        verifiedEmail = infoJson.verified_email === true
    } catch {
        await bestEffortRevokeTempToken()
        return {
            success: false,
            errorCode: 'userinfo_failed',
            error: 'Google アカウント確認通信に失敗しました。',
        }
    }

    if (!verifiedEmail || email !== STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL) {
        await bestEffortRevokeTempToken()
        return {
            success: false,
            errorCode: 'unauthorized_google_account',
            error: `${STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL} 以外のアカウントは接続できません。トークンは保存されませんでした。`,
            rejectedEmail: email || undefined,
        }
    }

    // 3. 必須スコープ（chat.messages.create）が付与されていることを確認
    const grantedScopes = rawScope
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean)

    if (
        grantedScopes.length > 0 &&
        !grantedScopes.includes(GOOGLE_CHAT_USER_SEND_REQUIRED_CHAT_SCOPE)
    ) {
        await bestEffortRevokeTempToken()
        return {
            success: false,
            errorCode: 'missing_required_scope',
            error: 'Google Chat メッセージ送信権限（chat.messages.create）が許可されませんでした。同意画面でチェックを入れて再実行してください。',
        }
    }

    // 4. refresh_token の存在確認
    if (!refreshToken) {
        return {
            success: false,
            errorCode: 'no_refresh_token',
            error: 'Google から refresh_token が発行されませんでした。再度「接続する」から同意を実行してください。',
        }
    }

    // 5. refresh_token のみを AES-256-GCM（AADバインド）で暗号化保存（access_token は破棄）
    try {
        const nowIso = new Date().toISOString()
        const encryptedValue = encryptGoogleChatRefreshToken(
            refreshToken,
            GOOGLE_CHAT_USER_SEND_SECRET_KEY,
            1
        )
        const scopesToStore =
            grantedScopes.length > 0 ? grantedScopes : [...GOOGLE_CHAT_USER_SEND_SCOPES]

        await store.writeSecretRow({
            encryptedValue,
            metadata: {
                email: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
                scopes: scopesToStore,
                connected_at: nowIso,
                key_version: 1,
                token_status: 'active',
                last_error_code: null,
                last_error_at: null,
            },
            updatedBy: params.adminUserId,
        })

        return {
            success: true,
            email: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            grantedScopes: scopesToStore,
        }
    } catch {
        return {
            success: false,
            errorCode: 'storage_failed',
            error: 'リフレッシュトークンの暗号化保存に失敗しました。',
        }
    }
}

/**
 * 現在の Google Chat ユーザー認証送信 OAuth 接続状態を返す（トークン実値は一切含めない）
 */
export async function getGoogleChatUserSendConnectionStatus(options: {
    store?: GoogleChatUserSendStore
} = {}): Promise<GoogleChatUserSendConnectionStatus> {
    const store = options.store ?? createSupabaseGoogleChatUserSendStore()
    const cfg = getGoogleChatUserSendOAuthConfig()
    const oauthClientConfigured = Boolean(cfg.clientId && cfg.clientSecret)
    const encryptionKeyConfigured = isEncryptionKeyConfigured()

    const row = await store.readSecretRow().catch(() => null)
    if (!row?.encryptedValue) {
        return {
            allowedEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            connectionState: 'disconnected',
            connected: false,
            authorizedEmail: null,
            grantedScopes: [],
            connectedAt: null,
            updatedAt: null,
            lastErrorCode: null,
            lastErrorAt: null,
            oauthClientConfigured,
            encryptionKeyConfigured,
            redirectUri: cfg.redirectUri,
        }
    }

    // 復号可能か検証（平文は即座にスコープ外へ破棄し返却しない）
    let canDecrypt = false
    try {
        const plain = decryptGoogleChatRefreshToken(
            row.encryptedValue,
            GOOGLE_CHAT_USER_SEND_SECRET_KEY
        )
        canDecrypt = plain.length > 0
    } catch {
        canDecrypt = false
    }

    const emailMeta =
        typeof row.metadata.email === 'string'
            ? row.metadata.email.trim().toLowerCase()
            : STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL
    const scopesMeta = Array.isArray(row.metadata.scopes)
        ? row.metadata.scopes.filter((s): s is string => typeof s === 'string')
        : typeof row.metadata.scope === 'string'
          ? row.metadata.scope.split(/\s+/).filter(Boolean)
          : []
    const connectedAt =
        typeof row.metadata.connected_at === 'string' ? row.metadata.connected_at : row.updatedAt
    const lastErrorCode =
        typeof row.metadata.last_error_code === 'string' ? row.metadata.last_error_code : null
    const lastErrorAt =
        typeof row.metadata.last_error_at === 'string' ? row.metadata.last_error_at : null
    const tokenStatus =
        typeof row.metadata.token_status === 'string' ? row.metadata.token_status : 'active'

    if (!canDecrypt || emailMeta !== STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL) {
        return {
            allowedEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            connectionState: 'decryption_error',
            connected: false,
            authorizedEmail: emailMeta === STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL ? emailMeta : null,
            grantedScopes: scopesMeta,
            connectedAt,
            updatedAt: row.updatedAt,
            lastErrorCode: lastErrorCode || 'token_decryption_failed',
            lastErrorAt,
            oauthClientConfigured,
            encryptionKeyConfigured,
            redirectUri: cfg.redirectUri,
        }
    }

    if (tokenStatus === 'expired') {
        return {
            allowedEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            connectionState: 'token_expired',
            connected: false,
            authorizedEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            grantedScopes: scopesMeta,
            connectedAt,
            updatedAt: row.updatedAt,
            lastErrorCode: lastErrorCode || 'token_expired',
            lastErrorAt,
            oauthClientConfigured,
            encryptionKeyConfigured,
            redirectUri: cfg.redirectUri,
        }
    }

    return {
        allowedEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
        connectionState: 'connected',
        connected: true,
        authorizedEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
        grantedScopes: scopesMeta,
        connectedAt,
        updatedAt: row.updatedAt,
        lastErrorCode,
        lastErrorAt,
        oauthClientConfigured,
        encryptionKeyConfigured,
        redirectUri: cfg.redirectUri,
    }
}

/**
 * 保存済みリフレッシュトークンを削除して切断する（ベストエフォートでGoogle側失効も実行）
 */
export async function disconnectGoogleChatUserSend(options: {
    store?: GoogleChatUserSendStore
    fetchImpl?: FetchLike
} = {}): Promise<{ success: boolean; disconnected: boolean }> {
    const store = options.store ?? createSupabaseGoogleChatUserSendStore()
    const fetchFn = options.fetchImpl ?? fetch
    const cfg = getGoogleChatUserSendOAuthConfig()

    const existing = await store.readSecretRow().catch(() => null)
    if (existing?.encryptedValue) {
        try {
            const refreshToken = decryptGoogleChatRefreshToken(
                existing.encryptedValue,
                GOOGLE_CHAT_USER_SEND_SECRET_KEY
            )
            if (refreshToken) {
                await fetchFn(cfg.revokeUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: new URLSearchParams({ token: refreshToken }).toString(),
                    cache: 'no-store',
                    signal: AbortSignal.timeout(5000),
                }).catch(() => undefined)
            }
        } catch {
            // 復号不能な場合でもDB削除は確実に続行する
        }
    }

    await store.deleteSecretRow()
    return { success: true, disconnected: true }
}

/**
 * Google Chat space resource name (`spaces/{space}`) の厳格検証。
 * Webhook URL（https://chat.googleapis.com/...?key=...&token=...）は一切受け付けず、
 * エラーメッセージへ入力値（key等を含む文字列）を絶対にエコーバックしない。
 */
export function validateExplicitGoogleChatSpaceInput(rawSpaceName: unknown):
    | { valid: true; spaceName: string }
    | {
          valid: false
          errorCode: 'webhook_url_forbidden' | 'invalid_space_format' | 'global_space_forbidden'
          error: string
      } {
    if (typeof rawSpaceName !== 'string') {
        return {
            valid: false,
            errorCode: 'invalid_space_format',
            error: 'スペース名は spaces/{space} 形式の文字列で指定してください。',
        }
    }

    const trimmed = rawSpaceName.trim()
    if (!trimmed) {
        return {
            valid: false,
            errorCode: 'invalid_space_format',
            error: 'スペース名（spaces/{space}）を入力してください。',
        }
    }

    // Webhook URL・一般URL・クエリパラメータ（key/token等）を厳格拒否（入力値は絶対に返さない）
    if (
        /^https?:\/\//i.test(trimmed) ||
        trimmed.includes('chat.googleapis.com') ||
        trimmed.includes('chat.google.com') ||
        trimmed.includes('?') ||
        trimmed.includes('&') ||
        /\b(?:key|token)=/i.test(trimmed) ||
        trimmed.includes('/messages')
    ) {
        return {
            valid: false,
            errorCode: 'webhook_url_forbidden',
            error: 'Webhook URLやURL形式は登録・使用できません。key等を含まない spaces/{space} 形式のみ指定してください。',
        }
    }

    if (!isGoogleChatSpaceResourceName(trimmed)) {
        return {
            valid: false,
            errorCode: 'invalid_space_format',
            error: 'スペースリソース名の形式が不正です。spaces/{space}（例: spaces/AAAA1234567）形式で入力してください。',
        }
    }

    if (trimmed === GLOBAL_COACH_CHAT_SPACE_ID) {
        return {
            valid: false,
            errorCode: 'global_space_forbidden',
            error: '【全体】業務連絡スペース（spaces/AAQApUyscrc）は個別送信先またはテスト送信先に設定できません。',
        }
    }

    return { valid: true, spaceName: trimmed }
}

function sanitizeDisplayNameMemo(raw: unknown): string | null {
    if (raw === null || raw === undefined) return null
    if (typeof raw !== 'string') return null
    const trimmed = raw.replace(/[\r\n\t]+/g, ' ').trim()
    if (!trimmed) return null
    // メモ欄にも万一 Webhook URL / key= / token= が貼られた場合は拒否できるよう検出可能にするためサニタイズ
    return redactGoogleChatSecrets(trimmed).slice(0, 100)
}

/**
 * コーチへ明示的な Google Chat space (`spaces/{space}`) を登録・更新する
 */
export async function configureCoachGoogleChatSpace(params: {
    coachId: string
    spaceName: unknown
    spaceDisplayName?: unknown
    isEnabled?: boolean
    adminUserId: string
    store?: GoogleChatUserSendStore
}): Promise<
    | { success: true; mapping: CoachGoogleChatSpaceMapping }
    | {
          success: false
          errorCode:
              | 'coach_not_found'
              | 'webhook_url_forbidden'
              | 'invalid_space_format'
              | 'global_space_forbidden'
              | 'ambiguous_destination'
          error: string
      }
> {
    const store = params.store ?? createSupabaseGoogleChatUserSendStore()

    if (!params.coachId || !/^[0-9a-f-]{32,40}$/i.test(params.coachId)) {
        return {
            success: false,
            errorCode: 'coach_not_found',
            error: 'コーチIDが不正です。',
        }
    }

    const spaceCheck = validateExplicitGoogleChatSpaceInput(params.spaceName)
    if (!spaceCheck.valid) {
        return {
            success: false,
            errorCode: spaceCheck.errorCode,
            error: spaceCheck.error,
        }
    }

    if (
        typeof params.spaceDisplayName === 'string' &&
        (/chat\.googleapis\.com/i.test(params.spaceDisplayName) ||
            /\b(?:key|token)=/i.test(params.spaceDisplayName))
    ) {
        return {
            success: false,
            errorCode: 'webhook_url_forbidden',
            error: '表示メモ欄にWebhook URLやkey/tokenを含めることはできません。',
        }
    }

    const coach = await store.getCoachProfile(params.coachId)
    if (!coach) {
        return {
            success: false,
            errorCode: 'coach_not_found',
            error: '対象コーチが見つかりません。',
        }
    }

    // 他コーチの space およびテスト専用 space と重複していないか確認
    const existingBySpace = await store.getCoachSpaceMappingsBySpaceName(spaceCheck.spaceName)
    const conflictingCoach = existingBySpace.find((m) => m.coachId !== params.coachId)
    if (conflictingCoach) {
        return {
            success: false,
            errorCode: 'ambiguous_destination',
            error: '指定された spaces/{space} は既に別のコーチに対応付けられています。同一スペースの複数コーチ共有はできません。',
        }
    }

    const testSpace = await store.getTestSpaceConfig()
    if (testSpace && testSpace.spaceName === spaceCheck.spaceName) {
        return {
            success: false,
            errorCode: 'ambiguous_destination',
            error: '現在テスト送信先として登録されているスペースは実コーチの送信先に設定できません。',
        }
    }

    const mapping = await store.upsertCoachSpaceMapping({
        coachId: params.coachId,
        spaceName: spaceCheck.spaceName,
        spaceDisplayName: sanitizeDisplayNameMemo(params.spaceDisplayName),
        isEnabled: params.isEnabled !== false,
        configuredBy: params.adminUserId,
    })

    return { success: true, mapping }
}

/**
 * オーナー指定のテスト用スペースを設定・解除する（実コーチのスペースとの衝突を禁止）
 */
export async function configureGoogleChatTestSpace(params: {
    spaceName: unknown
    spaceDisplayName?: unknown
    adminUserId: string
    store?: GoogleChatUserSendStore
}): Promise<
    | { success: true; config: GoogleChatTestSpaceConfig | null }
    | {
          success: false
          errorCode:
              | 'webhook_url_forbidden'
              | 'invalid_space_format'
              | 'global_space_forbidden'
              | 'test_space_conflicts_with_coach_space'
          error: string
      }
> {
    const store = params.store ?? createSupabaseGoogleChatUserSendStore()

    if (params.spaceName === null || params.spaceName === '') {
        await store.saveTestSpaceConfig(null)
        return { success: true, config: null }
    }

    const spaceCheck = validateExplicitGoogleChatSpaceInput(params.spaceName)
    if (!spaceCheck.valid) {
        return {
            success: false,
            errorCode: spaceCheck.errorCode,
            error: spaceCheck.error,
        }
    }

    if (
        typeof params.spaceDisplayName === 'string' &&
        (/chat\.googleapis\.com/i.test(params.spaceDisplayName) ||
            /\b(?:key|token)=/i.test(params.spaceDisplayName))
    ) {
        return {
            success: false,
            errorCode: 'webhook_url_forbidden',
            error: 'テストスペース表示メモ欄にWebhook URLやkey/tokenを含めることはできません。',
        }
    }

    // 実コーチのスペースと一致する場合は絶対に設定させない
    const coachMappings = await store.getCoachSpaceMappingsBySpaceName(spaceCheck.spaceName)
    if (coachMappings.length > 0) {
        return {
            success: false,
            errorCode: 'test_space_conflicts_with_coach_space',
            error: '実コーチに対応付けられているスペースはテスト送信先に指定できません。オーナー確認用のテスト専用スペースを指定してください。',
        }
    }

    const config: GoogleChatTestSpaceConfig = {
        spaceName: spaceCheck.spaceName,
        spaceDisplayName: sanitizeDisplayNameMemo(params.spaceDisplayName) || 'テスト送信確認用スペース',
        updatedBy: params.adminUserId,
        updatedAt: new Date().toISOString(),
    }

    await store.saveTestSpaceConfig(config)
    return { success: true, config }
}

/**
 * 送信前にコーチの明示的 space (`spaces/{space}`) を一意解決する。
 * - 表示名による自動一致や google_chat_webhooks からの流用は一切行わない。
 * - 未設定・無効・複数重複・テストスペース衝突時は拒否する。
 */
export async function resolveVerifiedCoachDestinationSpace(params: {
    coachId: string
    expectedSpaceName?: string | null
    store: GoogleChatUserSendStore
}): Promise<
    | {
          ok: true
          coachId: string
          coachName: string | null
          spaceName: string
      }
    | {
          ok: false
          errorCode:
              | 'coach_not_found'
              | 'destination_not_configured'
              | 'ambiguous_destination'
              | 'destination_mismatch'
          error: string
      }
> {
    const coach = await params.store.getCoachProfile(params.coachId)
    if (!coach) {
        return {
            ok: false,
            errorCode: 'coach_not_found',
            error: '指定されたコーチが存在しません。',
        }
    }

    const rowsForCoach = await params.store.getCoachSpaceMappingsByCoachId(params.coachId)
    if (rowsForCoach.length === 0) {
        return {
            ok: false,
            errorCode: 'destination_not_configured',
            error: 'このコーチには送信先の Google Chat space（spaces/{space}）が設定されていません。管理画面で明示的に設定してください。',
        }
    }

    if (rowsForCoach.length > 1) {
        return {
            ok: false,
            errorCode: 'ambiguous_destination',
            error: 'このコーチに複数のスペース設定が存在し送信先が曖昧なため送信を拒否しました。',
        }
    }

    const mapping = rowsForCoach[0]
    if (!mapping.isEnabled) {
        return {
            ok: false,
            errorCode: 'destination_not_configured',
            error: 'このコーチの Google Chat space 送信設定は現在無効化されています。',
        }
    }

    const spaceValidation = validateExplicitGoogleChatSpaceInput(mapping.spaceName)
    if (!spaceValidation.valid) {
        return {
            ok: false,
            errorCode: 'destination_not_configured',
            error: '登録されているスペース名の形式が不正または許可外のため送信を拒否しました。',
        }
    }

    // 他コーチとの重複チェック（一意性保証）
    const rowsSharingSpace = await params.store.getCoachSpaceMappingsBySpaceName(
        spaceValidation.spaceName
    )
    if (rowsSharingSpace.some((r) => r.coachId !== params.coachId)) {
        return {
            ok: false,
            errorCode: 'ambiguous_destination',
            error: '同一の Google Chat space が複数のコーチに登録されており送信先が曖昧なため送信を拒否しました。',
        }
    }

    // テストスペースとの重複チェック
    const testSpace = await params.store.getTestSpaceConfig()
    if (testSpace && testSpace.spaceName === spaceValidation.spaceName) {
        return {
            ok: false,
            errorCode: 'ambiguous_destination',
            error: 'テスト送信先と同じスペースがコーチに設定されているため送信を拒否しました。',
        }
    }

    if (
        params.expectedSpaceName &&
        params.expectedSpaceName.trim() !== spaceValidation.spaceName
    ) {
        return {
            ok: false,
            errorCode: 'destination_mismatch',
            error: '指定された expected_space_name がコーチの登録済みスペースと一致しません。',
        }
    }

    return {
        ok: true,
        coachId: coach.id,
        coachName: coach.fullName,
        spaceName: spaceValidation.spaceName,
    }
}

function mapErrorCodeToHttpStatus(errorCode: string | null | undefined): number {
    switch (errorCode) {
        case 'invalid_payload':
        case 'text_only_violation':
        case 'missing_idempotency_key':
        case 'approval_required':
        case 'webhook_url_forbidden':
        case 'invalid_space_format':
        case 'global_space_forbidden':
        case 'test_send_forbids_coach_target':
            return 400
        case 'coach_not_found':
            return 404
        case 'idempotency_conflict':
        case 'send_in_progress':
            return 409
        case 'destination_not_configured':
        case 'ambiguous_destination':
        case 'destination_mismatch':
        case 'test_space_not_configured':
        case 'test_space_conflicts_with_coach_space':
        case 'oauth_not_connected':
        case 'token_expired':
        case 'insufficient_scope':
        case 'sender_not_in_space':
        case 'chat_api_rejected':
            return 422
        case 'rate_limited':
            return 429
        case 'upstream_timeout':
            return 504
        case 'delivery_outcome_unknown':
        case 'token_refresh_failed':
            return 502
        default:
            return 500
    }
}

const FORBIDDEN_NON_TEXT_PAYLOAD_KEYS = [
    'cards',
    'cardsV2',
    'cards_v2',
    'accessoryWidgets',
    'accessory_widgets',
    'attachment',
    'attachments',
    'slashCommand',
    'actionResponse',
] as const

function validateAndSanitizeCommonSendPayload(rawBody: unknown):
    | {
          ok: true
          text: string
          idempotencyKey: string
          approval: GoogleChatApprovalInput
      }
    | {
          ok: false
          httpStatus: 400
          errorCode: GoogleChatUserSendErrorCode
          error: string
      } {
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
        return {
            ok: false,
            httpStatus: 400,
            errorCode: 'invalid_payload',
            error: 'リクエストボディはJSONオブジェクトである必要があります。',
        }
    }

    const body = rawBody as Record<string, unknown>

    // ユーザー認証送信のため、テキスト以外の要素（cards / cardsV2 / attachments 等）が含まれていれば即拒否
    for (const forbiddenKey of FORBIDDEN_NON_TEXT_PAYLOAD_KEYS) {
        if (body[forbiddenKey] !== undefined && body[forbiddenKey] !== null) {
            return {
                ok: false,
                httpStatus: 400,
                errorCode: 'text_only_violation',
                error: `ユーザー認証送信はテキスト（text）のみ対応しています（${forbiddenKey} は指定できません）。`,
            }
        }
    }

    // idempotency_key 検証
    const rawIdempotencyKey =
        typeof body.idempotency_key === 'string' ? body.idempotency_key.trim() : ''
    if (!rawIdempotencyKey || !/^[A-Za-z0-9._:-]{1,128}$/.test(rawIdempotencyKey)) {
        return {
            ok: false,
            httpStatus: 400,
            errorCode: 'missing_idempotency_key',
            error: 'idempotency_key は必須です（1〜128文字の英数字・記号 . _ : - で指定してください）。',
        }
    }

    // text 検証
    if (typeof body.text !== 'string') {
        return {
            ok: false,
            httpStatus: 400,
            errorCode: 'invalid_payload',
            error: '送信本文（text）を文字列で指定してください。',
        }
    }

    const normalizedText = body.text.replace(/\r\n/g, '\n')
    if (normalizedText.trim().length === 0) {
        return {
            ok: false,
            httpStatus: 400,
            errorCode: 'invalid_payload',
            error: '空のメッセージ本文は送信できません。',
        }
    }
    if (
        normalizedText.length > MAX_MESSAGE_CHARS ||
        Buffer.byteLength(normalizedText, 'utf8') > MAX_MESSAGE_UTF8_BYTES
    ) {
        return {
            ok: false,
            httpStatus: 400,
            errorCode: 'invalid_payload',
            error: `メッセージ本文が長すぎます（${MAX_MESSAGE_CHARS}文字以内にしてください）。`,
        }
    }

    // 承認情報（approval）検証
    if (!body.approval || typeof body.approval !== 'object' || Array.isArray(body.approval)) {
        return {
            ok: false,
            httpStatus: 400,
            errorCode: 'approval_required',
            error: '承認情報（approval: { approved_by, approved_at }）が必須です。未承認のメッセージは送信できません。',
        }
    }

    const rawApproval = body.approval as Record<string, unknown>
    const approvedBy =
        typeof rawApproval.approved_by === 'string' ? rawApproval.approved_by.trim() : ''
    const approvedAtRaw =
        typeof rawApproval.approved_at === 'string' ? rawApproval.approved_at.trim() : ''
    const parsedApprovedAt = approvedAtRaw ? Date.parse(approvedAtRaw) : Number.NaN

    if (!approvedBy || approvedBy.length > 128 || Number.isNaN(parsedApprovedAt)) {
        return {
            ok: false,
            httpStatus: 400,
            errorCode: 'approval_required',
            error: 'approval.approved_by（承認者）および有効なISO日時 approval.approved_at（承認時刻）を指定してください。',
        }
    }

    const approvalReference =
        typeof rawApproval.approval_reference === 'string' && rawApproval.approval_reference.trim()
            ? redactGoogleChatSecrets(rawApproval.approval_reference.trim()).slice(0, 200)
            : null
    const approvalChannel =
        typeof rawApproval.approval_channel === 'string' && rawApproval.approval_channel.trim()
            ? redactGoogleChatSecrets(rawApproval.approval_channel.trim()).slice(0, 64)
            : null

    return {
        ok: true,
        text: normalizedText,
        idempotencyKey: rawIdempotencyKey,
        approval: {
            approved_by: redactGoogleChatSecrets(approvedBy).slice(0, 128),
            approved_at: new Date(parsedApprovedAt).toISOString(),
            approval_reference: approvalReference,
            approval_channel: approvalChannel,
        },
    }
}

/**
 * 暗号化保存された refresh_token から都度一時的な access_token をメモリ上でのみ発行する
 */
async function obtainFreshUserSendAccessToken(params: {
    store: GoogleChatUserSendStore
    fetchFn: FetchLike
    tokenTimeoutMs: number
}): Promise<
    | { ok: true; accessToken: string }
    | {
          ok: false
          errorCode:
              | 'oauth_not_connected'
              | 'oauth_config_missing'
              | 'token_decryption_failed'
              | 'token_expired'
              | 'token_refresh_failed'
          error: string
      }
> {
    const cfg = getGoogleChatUserSendOAuthConfig()
    if (!cfg.clientId || !cfg.clientSecret || !isEncryptionKeyConfigured()) {
        return {
            ok: false,
            errorCode: 'oauth_config_missing',
            error: 'Google OAuth クライアント設定またはトークン暗号化キーが未設定です。',
        }
    }

    const secretRow = await params.store.readSecretRow()
    if (!secretRow?.encryptedValue) {
        return {
            ok: false,
            errorCode: 'oauth_not_connected',
            error: `${STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL} の Google OAuth が未接続です。管理画面からOAuth接続を実行してください。`,
        }
    }

    const storedEmail =
        typeof secretRow.metadata.email === 'string'
            ? secretRow.metadata.email.trim().toLowerCase()
            : STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL
    if (storedEmail !== STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL) {
        return {
            ok: false,
            errorCode: 'oauth_not_connected',
            error: `保存済みトークンのアカウントが ${STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL} と一致しないため停止しました。再接続してください。`,
        }
    }

    let refreshToken = ''
    try {
        refreshToken = decryptGoogleChatRefreshToken(
            secretRow.encryptedValue,
            GOOGLE_CHAT_USER_SEND_SECRET_KEY
        )
    } catch {
        return {
            ok: false,
            errorCode: 'token_decryption_failed',
            error: '保存済みOAuthトークンの復号に失敗しました。暗号化キー設定を確認するか管理画面で再接続してください。',
        }
    }

    const formBody = new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
    })

    try {
        const res = await params.fetchFn(cfg.tokenUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: formBody.toString(),
            cache: 'no-store',
            signal: AbortSignal.timeout(params.tokenTimeoutMs),
        })

        const data: any = await res.json().catch(() => ({}))
        if (!res.ok || typeof data?.access_token !== 'string' || !data.access_token) {
            const oauthErr = typeof data?.error === 'string' ? data.error : ''
            if (
                res.status === 400 ||
                res.status === 401
            ) {
                if (
                    oauthErr === 'invalid_grant' ||
                    oauthErr === 'invalid_token' ||
                    oauthErr === 'unauthorized_client' ||
                    res.status === 401
                ) {
                    await params.store
                        .updateSecretMetadata({
                            token_status: 'expired',
                            last_error_code: 'token_expired',
                            last_error_at: new Date().toISOString(),
                        })
                        .catch(() => undefined)

                    return {
                        ok: false,
                        errorCode: 'token_expired',
                        error: `${STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL} の Google OAuth トークンが失効または取り消されています。管理画面から再接続してください。`,
                    }
                }
            }

            return {
                ok: false,
                errorCode: 'token_refresh_failed',
                error: 'Google OAuth アクセストークンの一時発行に失敗しました。',
            }
        }

        // トークン状態が expired だった場合は回復させる
        if (secretRow.metadata.token_status === 'expired') {
            await params.store
                .updateSecretMetadata({
                    token_status: 'active',
                    last_error_code: null,
                    last_error_at: null,
                })
                .catch(() => undefined)
        }

        return { ok: true, accessToken: data.access_token }
    } catch {
        // トークン更新段階での失敗はまだ spaces.messages.create を一切呼んでいないため確実に未送信（failed）
        return {
            ok: false,
            errorCode: 'token_refresh_failed',
            error: 'Google OAuth トークンサーバーへの通信に失敗しました（メッセージは送信されていません）。',
        }
    }
}

export interface GoogleChatUserSendResponse {
    success: boolean
    httpStatus: number
    status: GoogleChatSendLogStatus
    idempotentReplay: boolean
    logId?: string
    coachId?: string | null
    spaceName?: string | null
    senderEmail: typeof STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL
    messageName?: string | null
    createTime?: string | null
    textSha256?: string
    errorCode?: GoogleChatUserSendErrorCode | string
    error?: string
}

function buildReplayResponseFromExistingLog(
    existing: GoogleChatSendLogRecord
): GoogleChatUserSendResponse {
    if (existing.status === 'sent') {
        return {
            success: true,
            httpStatus: 200,
            status: 'sent',
            idempotentReplay: true,
            logId: existing.id,
            coachId: existing.coachId,
            spaceName: existing.spaceName,
            senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            messageName: existing.googleChatMessageName,
            createTime: existing.googleChatCreateTime,
            textSha256: existing.textSha256,
        }
    }

    if (existing.status === 'unknown') {
        const errCode = existing.errorCode || 'delivery_outcome_unknown'
        return {
            success: false,
            httpStatus: mapErrorCodeToHttpStatus(errCode),
            status: 'unknown',
            idempotentReplay: true,
            logId: existing.id,
            coachId: existing.coachId,
            spaceName: existing.spaceName,
            senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            textSha256: existing.textSha256,
            errorCode: errCode,
            error:
                existing.errorSummary ||
                '前回送信時にタイムアウト等で成否不明（unknown）となったため、二重送信防止のため再送を停止しています。Google Chatスペース上の着信を確認してください。',
        }
    }

    if (existing.status === 'in_progress') {
        return {
            success: false,
            httpStatus: 409,
            status: 'in_progress',
            idempotentReplay: true,
            logId: existing.id,
            coachId: existing.coachId,
            spaceName: existing.spaceName,
            senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            textSha256: existing.textSha256,
            errorCode: 'send_in_progress',
            error: '同一 idempotency_key の送信処理が現在実行中です。二重送信防止のため待機・停止しました。',
        }
    }

    const errCode = existing.errorCode || 'chat_api_rejected'
    return {
        success: false,
        httpStatus: mapErrorCodeToHttpStatus(errCode),
        status: 'failed',
        idempotentReplay: true,
        logId: existing.id,
        coachId: existing.coachId,
        spaceName: existing.spaceName,
        senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
        textSha256: existing.textSha256,
        errorCode: errCode,
        error: existing.errorSummary || '同一 idempotency_key の前回送信はエラーで停止しています。',
    }
}

/**
 * Google Chat API `spaces.messages.create` を info@swim-partners.com のユーザー認証で1回だけ呼び出す内部実行共通関数。
 * - Webhook／アプリ認証へは絶対にフォールバックしない。
 * - タイムアウト・通信断・5xx・不正2xx時は自動再送せず `unknown` として記録・返却する。
 */
async function executeVerifiedUserSend(params: {
    isTest: boolean
    coachId: string | null
    resolveDestination: () => Promise<
        | { ok: true; spaceName: string }
        | { ok: false; errorCode: GoogleChatUserSendErrorCode; error: string }
    >
    text: string
    idempotencyKey: string
    approval: GoogleChatApprovalInput
    actorType: GoogleChatSendActorType
    actorId: string | null
    store: GoogleChatUserSendStore
    fetchFn: FetchLike
    tokenTimeoutMs: number
    chatSendTimeoutMs: number
}): Promise<GoogleChatUserSendResponse> {
    const textSha256 = computeMessageTextSha256(params.text)
    const textLength = params.text.length

    // 1. idempotency_key をアトミックに確保
    const claim = await params.store.claimSendLog({
        idempotencyKey: params.idempotencyKey,
        isTest: params.isTest,
        coachId: params.coachId,
        spaceName: null,
        textSha256,
        textLength,
        approvalInfo: params.approval,
        actorType: params.actorType,
        actorId: params.actorId,
        senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
    })

    if (!claim.claimed) {
        const existing = claim.existing
        // 異なるターゲットや異なる本文で同一 idempotency_key が使い回された場合も再送せず 409 で停止
        if (
            existing.isTest !== params.isTest ||
            existing.coachId !== params.coachId ||
            existing.textSha256 !== textSha256
        ) {
            return {
                success: false,
                httpStatus: 409,
                status: existing.status,
                idempotentReplay: true,
                logId: existing.id,
                coachId: existing.coachId,
                spaceName: existing.spaceName,
                senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
                messageName: existing.googleChatMessageName,
                textSha256: existing.textSha256,
                errorCode: 'idempotency_conflict',
                error: '指定された idempotency_key は別の送信先または別の本文で既に使用されています。二重送信防止のため停止しました。',
            }
        }

        return buildReplayResponseFromExistingLog(existing)
    }

    const logId = claim.record.id

    // 2. 送信先スペース（spaces/{space}）の検証・解決
    const dest = await params.resolveDestination()
    if (!dest.ok) {
        const safeErr = redactGoogleChatSecrets(dest.error)
        await params.store.updateSendLog(logId, {
            status: 'failed',
            errorCode: dest.errorCode,
            errorSummary: safeErr,
        })
        return {
            success: false,
            httpStatus: mapErrorCodeToHttpStatus(dest.errorCode),
            status: 'failed',
            idempotentReplay: false,
            logId,
            coachId: params.coachId,
            spaceName: null,
            senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            textSha256,
            errorCode: dest.errorCode,
            error: safeErr,
        }
    }

    const spaceName = dest.spaceName
    await params.store.updateSendLog(logId, { spaceName })

    // 3. 暗号化DBからリフレッシュトークンを復号し、一時アクセストークンを発行
    const tokenRes = await obtainFreshUserSendAccessToken({
        store: params.store,
        fetchFn: params.fetchFn,
        tokenTimeoutMs: params.tokenTimeoutMs,
    })

    if (!tokenRes.ok) {
        const safeErr = redactGoogleChatSecrets(tokenRes.error)
        await params.store.updateSendLog(logId, {
            status: 'failed',
            errorCode: tokenRes.errorCode,
            errorSummary: safeErr,
        })
        return {
            success: false,
            httpStatus: mapErrorCodeToHttpStatus(tokenRes.errorCode),
            status: 'failed',
            idempotentReplay: false,
            logId,
            coachId: params.coachId,
            spaceName,
            senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            textSha256,
            errorCode: tokenRes.errorCode,
            error: safeErr,
        }
    }

    const accessToken = tokenRes.accessToken
    const requestUuid = deriveDeterministicRequestUuid(params.idempotencyKey)
    const chatApiUrl = `https://chat.googleapis.com/v1/${spaceName}/messages?requestId=${encodeURIComponent(requestUuid)}`

    // 4. Google Chat API spaces.messages.create をユーザー認証で1回のみ呼び出す（自動再送禁止・フォールバック禁止）
    let res: Response
    try {
        res = await params.fetchFn(chatApiUrl, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json; charset=UTF-8',
            },
            body: JSON.stringify({
                text: params.text,
            }),
            cache: 'no-store',
            signal: AbortSignal.timeout(params.chatSendTimeoutMs),
        })
    } catch (err: any) {
        const isTimeout =
            err?.name === 'TimeoutError' ||
            err?.name === 'AbortError' ||
            /timeout|aborted/i.test(String(err?.message || ''))
        const unknownCode: GoogleChatUserSendErrorCode = isTimeout
            ? 'upstream_timeout'
            : 'delivery_outcome_unknown'
        const safeSummary = isTimeout
            ? 'Google Chat API の応答がタイムアウトしたため成否不明（unknown）として停止しました。二重送信防止のため自動再送は行いません。'
            : 'Google Chat API 通信中にネットワーク切断が発生したため成否不明（unknown）として停止しました。二重送信防止のため自動再送は行いません。'

        await params.store.updateSendLog(logId, {
            status: 'unknown',
            errorCode: unknownCode,
            errorSummary: safeSummary,
        })

        return {
            success: false,
            httpStatus: mapErrorCodeToHttpStatus(unknownCode),
            status: 'unknown',
            idempotentReplay: false,
            logId,
            coachId: params.coachId,
            spaceName,
            senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            textSha256,
            errorCode: unknownCode,
            error: safeSummary,
        }
    }

    // 5. HTTP ステータス別の厳密な成否判定
    if (res.status >= 500) {
        const safeSummary = `Google Chat API がサーバーエラー（HTTP ${res.status}）を返したため成否不明（unknown）として停止しました。二重送信防止のため自動再送は行いません。`
        await params.store.updateSendLog(logId, {
            status: 'unknown',
            errorCode: 'delivery_outcome_unknown',
            errorSummary: safeSummary,
        })
        return {
            success: false,
            httpStatus: 502,
            status: 'unknown',
            idempotentReplay: false,
            logId,
            coachId: params.coachId,
            spaceName,
            senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            textSha256,
            errorCode: 'delivery_outcome_unknown',
            error: safeSummary,
        }
    }

    const rawJson: any = await res.json().catch(() => null)

    if (!res.ok) {
        const upstreamReason = redactGoogleChatSecrets(
            rawJson?.error?.message || rawJson?.error?.status || `HTTP ${res.status}`,
            [accessToken]
        )

        let errorCode: GoogleChatUserSendErrorCode = 'chat_api_rejected'
        let errorMessage = `Google Chat API がリクエストを拒否しました（HTTP ${res.status}）。`

        if (res.status === 401) {
            errorCode = 'token_expired'
            errorMessage = `${STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL} の認証トークンが無効または期限切れです。管理画面から再接続してください。`
            await params.store
                .updateSecretMetadata({
                    token_status: 'expired',
                    last_error_code: 'token_expired',
                    last_error_at: new Date().toISOString(),
                })
                .catch(() => undefined)
        } else if (res.status === 403) {
            const detailsStr = JSON.stringify(rawJson?.error?.details ?? '')
            if (
                /ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes/i.test(
                    `${upstreamReason} ${detailsStr}`
                )
            ) {
                errorCode = 'insufficient_scope'
                errorMessage =
                    'OAuth トークンに chat.messages.create スコープが不足しています。管理画面から再接続してください。'
            } else {
                errorCode = 'sender_not_in_space'
                errorMessage = `${STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL} が対象スペース（${spaceName}）に参加していないか、投稿権限がありません。`
            }
        } else if (res.status === 404) {
            errorCode = 'sender_not_in_space'
            errorMessage = `${STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL} が対象スペース（${spaceName}）に参加していないか、スペースまたはGoogle Chat API構成が存在しません。`
        } else if (res.status === 429) {
            errorCode = 'rate_limited'
            errorMessage = 'Google Chat API のレート制限に達しました。時間をおいて確認してください。'
        }

        const safeErrorMessage = redactGoogleChatSecrets(errorMessage, [accessToken])
        await params.store.updateSendLog(logId, {
            status: 'failed',
            errorCode,
            errorSummary: safeErrorMessage,
        })

        return {
            success: false,
            httpStatus: mapErrorCodeToHttpStatus(errorCode),
            status: 'failed',
            idempotentReplay: false,
            logId,
            coachId: params.coachId,
            spaceName,
            senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            textSha256,
            errorCode,
            error: safeErrorMessage,
        }
    }

    // 6. 2xx 応答のメッセージリソース名検証
    const messageName = typeof rawJson?.name === 'string' ? rawJson.name.trim() : ''
    if (!messageName || !messageName.startsWith(`${spaceName}/messages/`)) {
        const safeSummary =
            'Google Chat API から HTTP 2xx が返りましたが message resource name を確認できなかったため、成否不明（unknown）として停止しました。'
        await params.store.updateSendLog(logId, {
            status: 'unknown',
            errorCode: 'delivery_outcome_unknown',
            errorSummary: safeSummary,
        })
        return {
            success: false,
            httpStatus: 502,
            status: 'unknown',
            idempotentReplay: false,
            logId,
            coachId: params.coachId,
            spaceName,
            senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            textSha256,
            errorCode: 'delivery_outcome_unknown',
            error: safeSummary,
        }
    }

    const createTime =
        typeof rawJson?.createTime === 'string' ? rawJson.createTime : new Date().toISOString()

    await params.store.updateSendLog(logId, {
        status: 'sent',
        googleChatMessageName: messageName,
        googleChatCreateTime: createTime,
        errorCode: null,
        errorSummary: null,
    })

    return {
        success: true,
        httpStatus: 200,
        status: 'sent',
        idempotentReplay: false,
        logId,
        coachId: params.coachId,
        spaceName,
        senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
        messageName,
        createTime,
        textSha256,
    }
}

/**
 * 【本番API】承認済みテキストをコーチの明示設定された Google Chat space へユーザー認証で送信する
 */
export async function sendApprovedGoogleChatMessageToCoach(params: {
    rawBody: unknown
    actorType: GoogleChatSendActorType
    actorId: string | null
    store?: GoogleChatUserSendStore
    fetchImpl?: FetchLike
    tokenTimeoutMs?: number
    chatSendTimeoutMs?: number
}): Promise<GoogleChatUserSendResponse> {
    const commonCheck = validateAndSanitizeCommonSendPayload(params.rawBody)
    if (!commonCheck.ok) {
        return {
            success: false,
            httpStatus: commonCheck.httpStatus,
            status: 'failed',
            idempotentReplay: false,
            senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            errorCode: commonCheck.errorCode,
            error: commonCheck.error,
        }
    }

    const body = params.rawBody as Record<string, unknown>
    const coachId = typeof body.coach_id === 'string' ? body.coach_id.trim() : ''
    if (!coachId || !/^[0-9a-f-]{32,40}$/i.test(coachId)) {
        return {
            success: false,
            httpStatus: 400,
            status: 'failed',
            idempotentReplay: false,
            senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            errorCode: 'invalid_payload',
            error: '有効な coach_id（UUID）を指定してください。',
        }
    }

    const expectedSpaceName =
        typeof body.expected_space_name === 'string' ? body.expected_space_name.trim() : null

    if (expectedSpaceName !== null) {
        const expectedCheck = validateExplicitGoogleChatSpaceInput(expectedSpaceName)
        if (!expectedCheck.valid) {
            return {
                success: false,
                httpStatus: 400,
                status: 'failed',
                idempotentReplay: false,
                senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
                errorCode: expectedCheck.errorCode,
                error: expectedCheck.error,
            }
        }
    }

    const store = params.store ?? createSupabaseGoogleChatUserSendStore()
    const fetchFn = params.fetchImpl ?? fetch

    return executeVerifiedUserSend({
        isTest: false,
        coachId,
        resolveDestination: async () => {
            const resolved = await resolveVerifiedCoachDestinationSpace({
                coachId,
                expectedSpaceName,
                store,
            })
            if (!resolved.ok) {
                return {
                    ok: false,
                    errorCode: resolved.errorCode,
                    error: resolved.error,
                }
            }
            return {
                ok: true,
                spaceName: resolved.spaceName,
            }
        },
        text: commonCheck.text,
        idempotencyKey: commonCheck.idempotencyKey,
        approval: commonCheck.approval,
        actorType: params.actorType,
        actorId: params.actorId,
        store,
        fetchFn,
        tokenTimeoutMs: params.tokenTimeoutMs ?? DEFAULT_TOKEN_TIMEOUT_MS,
        chatSendTimeoutMs: params.chatSendTimeoutMs ?? DEFAULT_CHAT_SEND_TIMEOUT_MS,
    })
}

/**
 * 【管理画面専用】オーナーが指定したテスト用スペースだけを対象に本人表示確認メッセージを送信する。
 * 実コーチのスペースおよび全体スペースへは絶対に送信しない。
 */
export async function sendGoogleChatTestMessageToOwnerSpace(params: {
    rawBody: unknown
    adminUserId: string
    store?: GoogleChatUserSendStore
    fetchImpl?: FetchLike
    tokenTimeoutMs?: number
    chatSendTimeoutMs?: number
}): Promise<GoogleChatUserSendResponse> {
    if (
        params.rawBody &&
        typeof params.rawBody === 'object' &&
        !Array.isArray(params.rawBody) &&
        (params.rawBody as Record<string, unknown>).coach_id !== undefined &&
        (params.rawBody as Record<string, unknown>).coach_id !== null
    ) {
        return {
            success: false,
            httpStatus: 400,
            status: 'failed',
            idempotentReplay: false,
            senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            errorCode: 'test_send_forbids_coach_target',
            error: 'テスト送信では coach_id を指定できません。オーナー設定済みのテスト専用スペースのみが対象です。',
        }
    }

    const bodyObj =
        params.rawBody && typeof params.rawBody === 'object' && !Array.isArray(params.rawBody)
            ? (params.rawBody as Record<string, unknown>)
            : {}

    const rawText =
        typeof bodyObj.text === 'string' && bodyObj.text.trim()
            ? bodyObj.text.trim()
            : 'Google Chat ユーザー認証送信（info@swim-partners.com 本人表示）の疎通確認テストです。'

    const prefixedText = rawText.startsWith('[テスト送信]')
        ? rawText
        : `[テスト送信] ${rawText}`

    const normalizedForCommon = {
        ...bodyObj,
        text: prefixedText,
        idempotency_key:
            typeof bodyObj.idempotency_key === 'string' && bodyObj.idempotency_key.trim()
                ? bodyObj.idempotency_key.trim()
                : `test-${crypto.randomUUID()}`,
        approval:
            bodyObj.approval && typeof bodyObj.approval === 'object'
                ? bodyObj.approval
                : {
                      approved_by: `admin:${params.adminUserId}`,
                      approved_at: new Date().toISOString(),
                      approval_channel: 'admin_test_ui',
                  },
    }

    const commonCheck = validateAndSanitizeCommonSendPayload(normalizedForCommon)
    if (!commonCheck.ok) {
        return {
            success: false,
            httpStatus: commonCheck.httpStatus,
            status: 'failed',
            idempotentReplay: false,
            senderEmail: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
            errorCode: commonCheck.errorCode,
            error: commonCheck.error,
        }
    }

    const store = params.store ?? createSupabaseGoogleChatUserSendStore()
    const fetchFn = params.fetchImpl ?? fetch

    return executeVerifiedUserSend({
        isTest: true,
        coachId: null,
        resolveDestination: async () => {
            const testCfg = await store.getTestSpaceConfig()
            if (!testCfg?.spaceName) {
                return {
                    ok: false,
                    errorCode: 'test_space_not_configured',
                    error: 'テスト送信先スペース（spaces/{space}）が設定されていません。管理画面でテスト専用スペースを先に登録してください。',
                }
            }

            const spaceValid = validateExplicitGoogleChatSpaceInput(testCfg.spaceName)
            if (!spaceValid.valid) {
                return {
                    ok: false,
                    errorCode: spaceValid.errorCode,
                    error: spaceValid.error,
                }
            }

            // 送信直前にも実コーチのスペースと衝突していないことを二重検証
            const coachConflicts = await store.getCoachSpaceMappingsBySpaceName(
                spaceValid.spaceName
            )
            if (coachConflicts.length > 0) {
                return {
                    ok: false,
                    errorCode: 'test_space_conflicts_with_coach_space',
                    error: 'テスト送信先スペースが実コーチのスペースと重複しているため、誤送信防止のため停止しました。',
                }
            }

            return {
                ok: true,
                spaceName: spaceValid.spaceName,
            }
        },
        text: commonCheck.text,
        idempotencyKey: commonCheck.idempotencyKey,
        approval: commonCheck.approval,
        actorType: 'admin',
        actorId: params.adminUserId,
        store,
        fetchFn,
        tokenTimeoutMs: params.tokenTimeoutMs ?? DEFAULT_TOKEN_TIMEOUT_MS,
        chatSendTimeoutMs: params.chatSendTimeoutMs ?? DEFAULT_CHAT_SEND_TIMEOUT_MS,
    })
}
