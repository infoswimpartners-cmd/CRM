import crypto from 'crypto'

const MIN_ENCRYPTION_KEY_CHARS = 16
const SUPPORTED_KEY_VERSIONS = [1, 2] as const
export type GoogleChatSecretKeyVersion = (typeof SUPPORTED_KEY_VERSIONS)[number]

/**
 * Google Chat OAuth リフレッシュトークン暗号化用の 32バイト AES-256 鍵を解決する。
 * - v1: GOOGLE_CHAT_SECRET_ENCRYPTION_KEY を優先し、未設定時は SYSTEM_SECRETS_ENCRYPTION_KEY を参照
 * - v2: GOOGLE_CHAT_SECRET_ENCRYPTION_KEY_V2 を参照
 * ※ SUPABASE_SERVICE_ROLE_KEY への暗黙フォールバックは行わない
 */
export function resolveGoogleChatSecretMasterKey(
    keyVersion: GoogleChatSecretKeyVersion = 1
): Buffer {
    const rawKey =
        keyVersion === 2
            ? process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY_V2?.trim()
            : process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY?.trim() ||
              process.env.SYSTEM_SECRETS_ENCRYPTION_KEY?.trim()

    if (!rawKey) {
        const expectedEnvName =
            keyVersion === 2
                ? 'GOOGLE_CHAT_SECRET_ENCRYPTION_KEY_V2'
                : 'GOOGLE_CHAT_SECRET_ENCRYPTION_KEY（または SYSTEM_SECRETS_ENCRYPTION_KEY）'
        throw new Error(`Google Chatトークン暗号化キーが未設定です（${expectedEnvName}）。`)
    }

    if (rawKey.length < MIN_ENCRYPTION_KEY_CHARS) {
        throw new Error(
            `Google Chatトークン暗号化キーが短すぎます（${MIN_ENCRYPTION_KEY_CHARS}文字以上、推奨32文字以上を設定してください）。`
        )
    }

    // 64桁Hex形式（32バイト）
    if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
        return Buffer.from(rawKey, 'hex')
    }

    // Base64形式（デコード結果がちょうど32バイトの場合）
    if (/^[A-Za-z0-9+/]+={0,2}$/.test(rawKey) && rawKey.length >= 43 && rawKey.length <= 48) {
        const decoded = Buffer.from(rawKey, 'base64')
        if (decoded.length === 32) {
            return decoded
        }
    }

    // 任意長のパスフレーズ/高エントロピー文字列は SHA-256 で32バイトへ導出
    return crypto.createHash('sha256').update(rawKey, 'utf8').digest()
}

function buildSecretAad(secretKey: string): Buffer {
    const cleanKey = secretKey?.trim()
    if (!cleanKey) {
        throw new Error('AADバインド用の secretKey が不正です。')
    }
    return Buffer.from(`system_secrets:${cleanKey}`, 'utf8')
}

/**
 * リフレッシュトークンを AES-256-GCM（AADバインド付き）で暗号化し、
 * "v1:<iv_b64>:<tag_b64>:<ciphertext_b64>" 形式で返す。
 */
export function encryptGoogleChatRefreshToken(
    plaintext: string,
    secretKey: string,
    keyVersion: GoogleChatSecretKeyVersion = 1
): string {
    const cleanPlaintext = plaintext?.trim()
    if (!cleanPlaintext) {
        throw new Error('空のリフレッシュトークンは暗号化できません。')
    }
    if (!SUPPORTED_KEY_VERSIONS.includes(keyVersion)) {
        throw new Error(`未対応の暗号化鍵バージョンです: v${keyVersion}`)
    }

    const key = resolveGoogleChatSecretMasterKey(keyVersion)
    const iv = crypto.randomBytes(12)
    const aad = buildSecretAad(secretKey)

    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
    cipher.setAAD(aad)
    const encrypted = Buffer.concat([cipher.update(cleanPlaintext, 'utf8'), cipher.final()])
    const authTag = cipher.getAuthTag()

    return [
        `v${keyVersion}`,
        iv.toString('base64'),
        authTag.toString('base64'),
        encrypted.toString('base64'),
    ].join(':')
}

/**
 * AES-256-GCM（AADバインド付き）暗号文を復号する。
 * 改ざん・別キーへの差し替え（AAD不一致）・鍵不一致・不正フォーマット時は例外を送出する。
 */
export function decryptGoogleChatRefreshToken(
    encryptedPayload: string,
    secretKey: string
): string {
    if (!encryptedPayload || typeof encryptedPayload !== 'string') {
        throw new Error('暗号化済みトークンが空です。')
    }

    const parts = encryptedPayload.trim().split(':')
    if (parts.length !== 4) {
        throw new Error('暗号化済みトークンの形式が不正です。')
    }

    const [versionPart, ivB64, tagB64, ctB64] = parts
    let keyVersion: GoogleChatSecretKeyVersion
    if (versionPart === 'v1') {
        keyVersion = 1
    } else if (versionPart === 'v2') {
        keyVersion = 2
    } else {
        throw new Error(`未対応の暗号化フォーマットバージョンです: ${versionPart}`)
    }

    const iv = Buffer.from(ivB64, 'base64')
    const authTag = Buffer.from(tagB64, 'base64')
    const ciphertext = Buffer.from(ctB64, 'base64')

    if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
        throw new Error('暗号化パラメータ長が不正です。')
    }

    const key = resolveGoogleChatSecretMasterKey(keyVersion)
    const aad = buildSecretAad(secretKey)

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAAD(aad)
    decipher.setAuthTag(authTag)
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()])
    return decrypted.toString('utf8')
}

/**
 * ログ・DBエラーサマリ・HTTPレスポンスへ秘密情報（トークン・シークレット・Webhook key/token等）が
 * 絶対に出力されないようマスキングする。
 */
export function redactGoogleChatSecrets(
    rawMessage: unknown,
    extraSecrets: Array<string | null | undefined> = []
): string {
    const base =
        typeof rawMessage === 'string'
            ? rawMessage
            : rawMessage instanceof Error
              ? rawMessage.message
              : String(rawMessage ?? '')

    let sanitized = base

    // 環境変数に設定され得る秘密値および呼び出し元指定の秘密値を優先置換
    const dynamicSecrets = [
        ...extraSecrets,
        process.env.GOOGLE_CHAT_USER_SEND_CLIENT_SECRET,
        process.env.GOOGLE_CHAT_CLIENT_SECRET,
        process.env.GOOGLE_CLIENT_SECRET,
        process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY,
        process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY_V2,
        process.env.SYSTEM_SECRETS_ENCRYPTION_KEY,
        process.env.MUSE_GOOGLE_CHAT_API_KEY,
        process.env.MUSE_PROVISION_API_KEY,
        process.env.GOOGLE_CHAT_ADMIN_REFRESH_TOKEN,
    ]

    for (const secret of dynamicSecrets) {
        const trimmed = secret?.trim()
        if (trimmed && trimmed.length >= 6) {
            sanitized = sanitized.split(trimmed).join('[REDACTED]')
        }
    }

    // 代表的なGoogleトークン・Webhookクエリ・Bearerヘッダーパターンを網羅的にマスク
    sanitized = sanitized
        .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
        .replace(/\bya29\.[A-Za-z0-9._~+/=-]+/g, '[REDACTED_ACCESS_TOKEN]')
        .replace(/\b1\/\/[A-Za-z0-9._~+/=-]+/g, '[REDACTED_REFRESH_TOKEN]')
        .replace(/\bGOCSPX-[A-Za-z0-9._~+/=-]+/g, '[REDACTED_CLIENT_SECRET]')
        .replace(
            /([?&](?:key|token|access_token|refresh_token|client_secret|code)=)[^&\s"']+/gi,
            '$1[REDACTED]'
        )
        .replace(
            /(["']?(?:access_token|refresh_token|client_secret|encrypted_value|x-muse-api-key)["']?\s*[:=]\s*["']?)[^"',\s}]+/gi,
            '$1[REDACTED]'
        )

    return sanitized.slice(0, 500)
}

/**
 * メッセージ本文の SHA-256 ハッシュ（64桁小文字hex）を計算する
 */
export function computeMessageTextSha256(text: string): string {
    return crypto.createHash('sha256').update(text, 'utf8').digest('hex')
}

/**
 * idempotency_key から Google Chat API `requestId` 用の決定論的 UUID（v4形式互換）を生成する
 */
export function deriveDeterministicRequestUuid(idempotencyKey: string): string {
    const hash = crypto.createHash('sha256').update(`gchat-user-send:${idempotencyKey}`, 'utf8').digest()
    const bytes = Buffer.from(hash.subarray(0, 16))
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    const hex = bytes.toString('hex')
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}
