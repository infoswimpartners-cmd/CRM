/**
 * コーチ別 LINE Bot 設定（line_bot_configs）のクライアント返却サニタイズと
 * Write-Only 更新ペイロード構築を行う純粋ヘルパー。
 */

export interface RawLineBotConfigRow {
    id: string
    coach_id: string
    bot_id: string
    bot_name: string
    gchat_webhook_id?: string | null
    channel_access_token?: string | null
    channel_secret?: string | null
    auth_mode?: string | null
    secret_updated_at?: string | null
    created_at?: string
}

export interface SanitizedLineBotConfig {
    id: string
    coach_id: string
    bot_id: string
    bot_name: string
    gchat_webhook_id: string | null
    has_token: boolean
    channel_id?: string | null
    has_secret?: boolean
    auth_mode?: 'stateless' | 'legacy_token'
    secret_updated_at?: string | null
    created_at?: string
    coach_name?: string | null
    space_name?: string | null
}

export interface LineBotConfigUpdateInput {
    coach_id: string
    bot_id: string
    bot_name: string
    gchat_webhook_id: string | null
    channel_access_token?: string | null
    clear_channel_access_token?: boolean
}

export interface LineBotConfigUpdatePayload {
    coach_id: string
    bot_id: string
    bot_name: string
    gchat_webhook_id: string | null
    channel_access_token?: string | null
}

/**
 * トークン文字列が空白以外の有効な値を持つか判定する。
 */
export function hasNonEmptyToken(token?: string | null): boolean {
    return typeof token === 'string' && token.trim().length > 0
}

/**
 * クライアント（RSC / Server Actionレスポンス）返却用にレコードをサニタイズする。
 * channel_access_token / channel_secret は絶対に含めず、設定有無フラグ・メタ情報のみを付与する。
 */
export function sanitizeLineBotConfigForClient(
    row: RawLineBotConfigRow,
    extra?: {
        coach_name?: string | null
        space_name?: string | null
        channel_id?: string | null
        has_secret?: boolean
    }
): SanitizedLineBotConfig {
    const resolvedAuthMode: 'stateless' | 'legacy_token' =
        row.auth_mode === 'stateless' || extra?.has_secret ? 'stateless' : 'legacy_token'

    const sanitized: SanitizedLineBotConfig = {
        id: row.id,
        coach_id: row.coach_id,
        bot_id: row.bot_id,
        bot_name: row.bot_name,
        gchat_webhook_id: row.gchat_webhook_id ?? null,
        has_token: hasNonEmptyToken(row.channel_access_token),
        has_secret: Boolean(extra?.has_secret),
        auth_mode: resolvedAuthMode,
    }

    if (extra?.channel_id !== undefined) {
        sanitized.channel_id = extra.channel_id
    }
    if (row.secret_updated_at !== undefined) {
        sanitized.secret_updated_at = row.secret_updated_at
    }
    if (row.created_at !== undefined) {
        sanitized.created_at = row.created_at
    }
    if (extra?.coach_name !== undefined) {
        sanitized.coach_name = extra.coach_name
    }
    if (extra?.space_name !== undefined) {
        sanitized.space_name = extra.space_name
    }

    return sanitized
}

/**
 * Write-Only 更新用のペイロードを構築する。
 * - clear_channel_access_token === true の場合のみ channel_access_token: null を設定
 * - 非空の channel_access_token が指定された場合のみトリムして上書き
 * - 空文字 / null / undefined の場合は channel_access_token プロパティを含めず既存値を保持する
 */
export function buildLineBotConfigUpdatePayload(
    input: LineBotConfigUpdateInput
): LineBotConfigUpdatePayload {
    const payload: LineBotConfigUpdatePayload = {
        coach_id: input.coach_id,
        bot_id: input.bot_id,
        bot_name: input.bot_name,
        gchat_webhook_id: input.gchat_webhook_id,
    }

    if (input.clear_channel_access_token === true) {
        payload.channel_access_token = null
    } else if (hasNonEmptyToken(input.channel_access_token)) {
        payload.channel_access_token = input.channel_access_token!.trim()
    }

    return payload
}
