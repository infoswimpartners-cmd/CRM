import crypto from 'crypto'
import { safeTimingEqual } from '@/lib/secret-crypto'

const MIN_ENCRYPTION_KEY_CHARS = 16
const SUPPORTED_KEY_VERSIONS = [1, 2] as const
export type LineSecretKeyVersion = (typeof SUPPORTED_KEY_VERSIONS)[number]

/**
 * 環境変数から AES-256-GCM 用の32バイト鍵を導出する。
 * - v1: LINE_SECRET_ENCRYPTION_KEY を優先し、未設定時は SYSTEM_SECRETS_ENCRYPTION_KEY を共用フォールバック
 * - v2: LINE_SECRET_ENCRYPTION_KEY_V2 を使用
 * ※ SUPABASE_SERVICE_ROLE_KEY へのフォールバックは意図的に行わない
 */
export function resolveLineSecretMasterKey(keyVersion: LineSecretKeyVersion = 1): Buffer {
    const rawKey =
        keyVersion === 2
            ? process.env.LINE_SECRET_ENCRYPTION_KEY_V2?.trim()
            : process.env.LINE_SECRET_ENCRYPTION_KEY?.trim() ||
              process.env.SYSTEM_SECRETS_ENCRYPTION_KEY?.trim()

    if (!rawKey) {
        const expectedEnvName =
            keyVersion === 2
                ? 'LINE_SECRET_ENCRYPTION_KEY_V2'
                : 'LINE_SECRET_ENCRYPTION_KEY（またはフォールバック用 SYSTEM_SECRETS_ENCRYPTION_KEY）'
        throw new Error(`LINEチャネルシークレット暗号化キーが未設定です（${expectedEnvName}）。`)
    }

    if (rawKey.length < MIN_ENCRYPTION_KEY_CHARS) {
        throw new Error(
            `LINEチャネルシークレット暗号化キーが短すぎます（${MIN_ENCRYPTION_KEY_CHARS}文字以上、推奨32文字以上を設定してください）。`
        )
    }

    // 64桁Hex形式（ちょうど32バイト）
    if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
        return Buffer.from(rawKey, 'hex')
    }

    // Base64形式（デコード結果がちょうど32バイトの場合のみ採用）
    if (/^[A-Za-z0-9+/]+={0,2}$/.test(rawKey) && rawKey.length >= 43 && rawKey.length <= 48) {
        const decoded = Buffer.from(rawKey, 'base64')
        if (decoded.length === 32) {
            return decoded
        }
    }

    // 任意長のパスフレーズ/ランダム文字列は SHA-256 で32バイトへ導出
    return crypto.createHash('sha256').update(rawKey, 'utf8').digest()
}

function buildLineSecretAad(botConfigId: string): Buffer {
    const cleanId = botConfigId?.trim()
    if (!cleanId) {
        throw new Error('AADバインド用の botConfigId が不正です。')
    }
    return Buffer.from(`line_bot_credentials:${cleanId}`, 'utf8')
}

/**
 * チャネルシークレットを AES-256-GCM で暗号化する。
 * AAD に botConfigId を束縛し、他レコードへの暗号文差し替えを検知する。
 */
export function encryptLineChannelSecret(
    plaintext: string,
    botConfigId: string,
    keyVersion: LineSecretKeyVersion = 1
): string {
    const cleanPlaintext = plaintext?.trim()
    if (!cleanPlaintext) {
        throw new Error('空のチャネルシークレットは暗号化できません。')
    }
    if (!SUPPORTED_KEY_VERSIONS.includes(keyVersion)) {
        throw new Error(`未対応の暗号化鍵バージョンです: v${keyVersion}`)
    }

    const key = resolveLineSecretMasterKey(keyVersion)
    const iv = crypto.randomBytes(12)
    const aad = buildLineSecretAad(botConfigId)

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
 * 暗号化済みチャネルシークレットを復号する。
 * 改ざん・AAD不一致（別 botConfigId への流用）・鍵不一致・不正フォーマット時は例外を送出する。
 */
export function decryptLineChannelSecret(encryptedPayload: string, botConfigId: string): string {
    if (!encryptedPayload || typeof encryptedPayload !== 'string') {
        throw new Error('暗号化済みチャネルシークレットが空です。')
    }

    const parts = encryptedPayload.trim().split(':')
    if (parts.length !== 4) {
        throw new Error('暗号化済みチャネルシークレットの形式が不正です。')
    }

    const [versionPart, ivB64, tagB64, ctB64] = parts
    let keyVersion: LineSecretKeyVersion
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

    const key = resolveLineSecretMasterKey(keyVersion)
    const aad = buildLineSecretAad(botConfigId)

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAAD(aad)
    decipher.setAuthTag(authTag)
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()])
    return decrypted.toString('utf8')
}

/**
 * LINE Webhook 署名（X-Line-Signature）を HMAC-SHA256 + 定数時間比較で検証する
 */
export function verifyLineWebhookSignature(
    rawBody: string,
    signature: string,
    channelSecret: string
): boolean {
    if (!rawBody && rawBody !== '') return false
    if (!signature || !channelSecret) return false

    const expectedSignature = crypto
        .createHmac('SHA256', channelSecret)
        .update(rawBody, 'utf8')
        .digest('base64')

    return safeTimingEqual(expectedSignature, signature.trim())
}
