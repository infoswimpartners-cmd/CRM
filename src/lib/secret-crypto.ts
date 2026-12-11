import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'

const SECRET_FORMAT_PREFIX = 'v1'

/**
 * サーバー側暗号化キー（32バイト）を導出する。
 * SYSTEM_SECRETS_ENCRYPTION_KEY を優先し、未設定時は SUPABASE_SERVICE_ROLE_KEY から導出する。
 */
function deriveAes256Key(): Buffer {
    const rawKey =
        process.env.SYSTEM_SECRETS_ENCRYPTION_KEY?.trim() ||
        process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()

    if (!rawKey) {
        throw new Error('シークレット暗号化キー（SYSTEM_SECRETS_ENCRYPTION_KEY または SUPABASE_SERVICE_ROLE_KEY）が未設定です。')
    }

    return crypto.createHash('sha256').update(rawKey, 'utf8').digest()
}

/**
 * 平文シークレットを AES-256-GCM で暗号化し、"v1:<iv>:<tag>:<ciphertext>" 形式で返す
 */
export function encryptSecret(plaintext: string): string {
    if (!plaintext) {
        throw new Error('空のシークレットは暗号化できません。')
    }
    const key = deriveAes256Key()
    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
    const authTag = cipher.getAuthTag()

    return [
        SECRET_FORMAT_PREFIX,
        iv.toString('base64'),
        authTag.toString('base64'),
        encrypted.toString('base64'),
    ].join(':')
}

/**
 * AES-256-GCM 暗号文（"v1:<iv>:<tag>:<ciphertext>"）を復号する。改ざん時は例外を送出する。
 */
export function decryptSecret(payload: string): string {
    const parts = payload.split(':')
    if (parts.length !== 4 || parts[0] !== SECRET_FORMAT_PREFIX) {
        throw new Error('不正な暗号化シークレット形式です。')
    }

    const [, ivB64, tagB64, ctB64] = parts
    const key = deriveAes256Key()
    const iv = Buffer.from(ivB64, 'base64')
    const authTag = Buffer.from(tagB64, 'base64')
    const ciphertext = Buffer.from(ctB64, 'base64')

    if (iv.length !== 12 || authTag.length !== 16) {
        throw new Error('暗号化パラメータ長が不正です。')
    }

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(authTag)
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()])
    return decrypted.toString('utf8')
}

/**
 * タイミング攻撃を防ぐ定数時間比較
 */
export function safeTimingEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8')
    const bufB = Buffer.from(b, 'utf8')
    if (bufA.length !== bufB.length) {
        // 長さ差の漏えいを最小化するためダミー比較を行う
        crypto.timingSafeEqual(bufA, bufA)
        return false
    }
    return crypto.timingSafeEqual(bufA, bufB)
}

export interface StoredSystemSecret {
    value: string
    metadata: Record<string, unknown>
    updatedAt: string | null
}

/**
 * service_role 専用テーブル `system_secrets` から暗号化シークレットを読み取る
 */
export async function readSystemSecret(key: string): Promise<StoredSystemSecret | null> {
    const adminClient = createAdminClient()
    const { data, error } = await adminClient
        .from('system_secrets')
        .select('encrypted_value, metadata, updated_at')
        .eq('key', key)
        .maybeSingle()

    if (error || !data?.encrypted_value) {
        return null
    }

    const value = decryptSecret(data.encrypted_value)
    const metadata =
        data.metadata && typeof data.metadata === 'object' && !Array.isArray(data.metadata)
            ? (data.metadata as Record<string, unknown>)
            : {}

    return {
        value,
        metadata,
        updatedAt: typeof data.updated_at === 'string' ? data.updated_at : null,
    }
}

/**
 * `system_secrets` へシークレットを暗号化して保存する（app_configs には絶対に書かない）
 */
export async function writeSystemSecret(
    key: string,
    plaintext: string,
    metadata: Record<string, unknown> = {},
    updatedBy: string | null = null
): Promise<void> {
    const encryptedValue = encryptSecret(plaintext)
    const adminClient = createAdminClient()
    const { error } = await adminClient
        .from('system_secrets')
        .upsert(
            {
                key,
                encrypted_value: encryptedValue,
                metadata,
                updated_by: updatedBy,
                updated_at: new Date().toISOString(),
            },
            { onConflict: 'key' }
        )

    if (error) {
        throw new Error(`シークレットの保存に失敗しました: ${error.message}`)
    }
}

/**
 * URLを安全にパースして HTTPS のみ許可する共通ヘルパー
 */
function parseStrictHttpsUrl(raw: unknown): URL | null {
    if (typeof raw !== 'string') return null
    const trimmed = raw.trim()
    if (!trimmed) return null
    try {
        const parsed = new URL(trimmed)
        if (parsed.protocol !== 'https:') return null
        return parsed
    } catch {
        return null
    }
}

/**
 * LINE公式アカウント管理者招待URLの厳格検証（https://manager.line.biz/invitation/... のみ許可）
 */
export function sanitizeLineAdminInviteUrl(url: unknown): string | null {
    const parsed = parseStrictHttpsUrl(url)
    if (!parsed) return null
    if (parsed.hostname.toLowerCase() !== 'manager.line.biz') return null
    if (!parsed.pathname.startsWith('/invitation/') || parsed.pathname.length <= '/invitation/'.length) {
        return null
    }
    return parsed.toString()
}

/**
 * LINE友だち追加URLの厳格検証（https://lin.ee/... または https://line.me/... のみ許可）
 */
export function sanitizeLineFriendUrl(url: unknown): string | null {
    const parsed = parseStrictHttpsUrl(url)
    if (!parsed) return null
    const host = parsed.hostname.toLowerCase()
    if (host !== 'lin.ee' && host !== 'line.me' && host !== 'www.line.me') {
        return null
    }
    if (!parsed.pathname || parsed.pathname === '/') return null
    return parsed.toString()
}

/**
 * Google ChatスペースURLの厳格検証（https://chat.google.com/... のみ許可）
 */
export function sanitizeGoogleChatSpaceUrl(url: unknown): string | null {
    const parsed = parseStrictHttpsUrl(url)
    if (!parsed) return null
    if (parsed.hostname.toLowerCase() !== 'chat.google.com') return null
    if (!parsed.pathname || parsed.pathname === '/') return null
    return parsed.toString()
}

/**
 * Google Chat API のスペースリソース名（"spaces/AAAA..."）形式かを厳格判定する
 */
export function isGoogleChatSpaceResourceName(value: unknown): boolean {
    if (typeof value !== 'string') return false
    return /^spaces\/[A-Za-z0-9_-]{4,64}$/.test(value.trim())
}

/**
 * コーチへ設定可能な報酬ランクの許可リスト（管理者100% = 1.0 は権限昇格防止のため拒否）
 */
export const ALLOWED_COACH_RANKS = [0.5, 0.55, 0.6, 0.65, 0.7, 0.7000001] as const
export type AllowedCoachRank = (typeof ALLOWED_COACH_RANKS)[number]

export type CoachRankValidationResult =
    | { valid: true; value: number | null }
    | { valid: false; error: string }

/**
 * コーチ報酬ランクの入力値を厳格検証する（null / 'auto' または許可リスト値のみ許可）
 */
export function validateCoachRank(rawValue: unknown): CoachRankValidationResult {
    if (rawValue === null || rawValue === undefined || rawValue === '' || rawValue === 'auto') {
        return { valid: true, value: null }
    }

    const parsed = typeof rawValue === 'number' ? rawValue : Number(String(rawValue).trim())
    if (!Number.isFinite(parsed)) {
        return { valid: false, error: '報酬ランクの値が不正です。' }
    }

    const matched = ALLOWED_COACH_RANKS.find((allowed) => Math.abs(allowed - parsed) < 1e-9)
    if (matched === undefined) {
        return {
            valid: false,
            error: '指定された報酬ランクは許可されていません（50%〜70%特例または自動判定のみ指定可能です）。',
        }
    }

    return { valid: true, value: matched }
}
