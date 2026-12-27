import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'

const PRODUCTION_FALLBACK_URL = 'https://manager.swim-partners.com'
const MEMBER_PORTAL_PRODUCTION_URL = 'https://member.swim-partners.com'
const DEFAULT_TTL_MS = 60 * 60 * 1000 // 60分

export interface ParsedPasswordResetToken {
    uid: string
    exp: number
    sigB64: string
}

export interface TokenSignatureVerificationResult {
    valid: boolean
    reason?: 'invalid' | 'expired' | 'used_or_invalid'
    uid?: string
}

export interface SupabasePasswordResetVerificationResult {
    valid: boolean
    userId?: string
    email?: string
    fullName?: string
    role?: string
    error?: string
}

/**
 * アプリケーションのベースURLを安全に解決する
 * 本番環境では localhost / 127.0.0.1 へのフォールバックを禁止し、本番ドメインを返す
 */
export function getAppBaseUrl(): string {
    const raw = (process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || '')
        .trim()
        .replace(/\/$/, '')
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(raw)

    if (process.env.NODE_ENV === 'production') {
        if (!raw || isLocal) {
            return PRODUCTION_FALLBACK_URL
        }
        return raw
    }

    return raw || 'http://localhost:3000'
}

/**
 * 顧客マイページ専用のベースURLを安全に解決する
 * 本番環境では member.swim-partners.com を返し、localhost へのフォールバックを禁止する
 */
export function getMemberPortalBaseUrl(): string {
    const raw = (process.env.NEXT_PUBLIC_MEMBER_PORTAL_URL || '')
        .trim()
        .replace(/\/$/, '')
    const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(raw)

    if (process.env.NODE_ENV === 'production') {
        if (!raw || isLocal) {
            return MEMBER_PORTAL_PRODUCTION_URL
        }
        return raw
    }

    return raw || 'http://localhost:3000'
}

/**
 * パスワード再設定トークン署名用の秘密鍵を導出する
 */
export function deriveResetKey(secret: string): Buffer {
    return crypto.createHash('sha256').update(`sp-password-reset-v1:${secret}`).digest()
}

function resolveSigningSecret(explicitSecret?: string): string {
    const secret =
        explicitSecret ||
        process.env.PASSWORD_RESET_SECRET ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        ''
    if (!secret) {
        throw new Error('パスワード再設定トークン署名用の秘密鍵が設定されていません')
    }
    return secret
}

/**
 * ステートレス署名付きワンタイムパスワード再設定トークンを生成する
 * userUpdatedAt を署名対象に含めることで、パスワード変更後に既存トークンが自動無効化される
 */
export function signPasswordResetToken(params: {
    userId: string
    email: string
    userUpdatedAt: string
    ttlMs?: number
    nowMs?: number
    secret?: string
}): string {
    const secret = resolveSigningSecret(params.secret)
    const nowMs = params.nowMs ?? Date.now()
    const ttlMs = params.ttlMs ?? DEFAULT_TTL_MS
    const exp = nowMs + ttlMs

    const payloadB64 = Buffer.from(
        JSON.stringify({ uid: params.userId, exp }),
        'utf8'
    ).toString('base64url')

    const normalizedEmail = params.email.trim().toLowerCase()
    const signingInput = `${params.userId}|${normalizedEmail}|${params.userUpdatedAt}|${exp}`
    const sigB64 = crypto
        .createHmac('sha256', deriveResetKey(secret))
        .update(signingInput)
        .digest('base64url')

    return `${payloadB64}.${sigB64}`
}

/**
 * トークン文字列を構造解析する（署名検証はまだ行わない）
 */
export function parsePasswordResetToken(token: string): ParsedPasswordResetToken | null {
    if (!token || typeof token !== 'string') {
        return null
    }

    const parts = token.split('.')
    if (parts.length !== 2) {
        return null
    }

    const [payloadB64, sigB64] = parts
    if (!payloadB64 || !sigB64) {
        return null
    }

    try {
        const decoded = Buffer.from(payloadB64, 'base64url').toString('utf8')
        const parsed = JSON.parse(decoded)
        if (
            !parsed ||
            typeof parsed.uid !== 'string' ||
            parsed.uid.length === 0 ||
            typeof parsed.exp !== 'number' ||
            !Number.isFinite(parsed.exp)
        ) {
            return null
        }

        return {
            uid: parsed.uid,
            exp: parsed.exp,
            sigB64,
        }
    } catch {
        return null
    }
}

/**
 * ユーザー情報と突き合わせてトークンの有効期限およびHMAC署名を検証する
 */
export function verifyTokenSignature(params: {
    token: string
    email: string
    userUpdatedAt: string
    nowMs?: number
    secret?: string
}): TokenSignatureVerificationResult {
    const parsed = parsePasswordResetToken(params.token)
    if (!parsed) {
        return { valid: false, reason: 'invalid' }
    }

    const nowMs = params.nowMs ?? Date.now()
    if (nowMs > parsed.exp) {
        return { valid: false, reason: 'expired' }
    }

    const secret = resolveSigningSecret(params.secret)
    const normalizedEmail = params.email.trim().toLowerCase()
    const signingInput = `${parsed.uid}|${normalizedEmail}|${params.userUpdatedAt}|${parsed.exp}`
    const expectedSigB64 = crypto
        .createHmac('sha256', deriveResetKey(secret))
        .update(signingInput)
        .digest('base64url')

    const actualBuf = Buffer.from(parsed.sigB64, 'utf8')
    const expectedBuf = Buffer.from(expectedSigB64, 'utf8')
    if (actualBuf.length !== expectedBuf.length) {
        return { valid: false, reason: 'used_or_invalid' }
    }

    if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) {
        return { valid: false, reason: 'used_or_invalid' }
    }

    return { valid: true, uid: parsed.uid }
}

/**
 * Supabase Auth / profiles と照合してパスワード再設定トークンを検証する
 * GET表示時（リンクプレビュー・スキャナ先読み含む）ではトークンを消費しない
 */
export async function verifyPasswordResetTokenWithSupabase(
    token: string
): Promise<SupabasePasswordResetVerificationResult> {
    const parsed = parsePasswordResetToken(token)
    if (!parsed) {
        return {
            valid: false,
            error: 'パスワード再設定リンクが無効です。再度「パスワード再設定」画面からメールを送信してください。',
        }
    }

    if (Date.now() > parsed.exp) {
        return {
            valid: false,
            error: 'パスワード再設定リンクの有効期限（60分）が切れています。お手数ですが、再度メールを送信してください。',
        }
    }

    try {
        const supabaseAdmin = createAdminClient()
        const { data: authData, error: authError } = await supabaseAdmin.auth.admin.getUserById(parsed.uid)

        if (authError || !authData?.user || !authData.user.email) {
            return {
                valid: false,
                error: '対象のアカウントが見つかりませんでした。管理者にお問い合わせください。',
            }
        }

        const userUpdatedAt = authData.user.updated_at || authData.user.created_at || ''
        const sigResult = verifyTokenSignature({
            token,
            email: authData.user.email,
            userUpdatedAt,
        })

        if (!sigResult.valid) {
            if (sigResult.reason === 'expired') {
                return {
                    valid: false,
                    error: 'パスワード再設定リンクの有効期限（60分）が切れています。お手数ですが、再度メールを送信してください。',
                }
            }
            return {
                valid: false,
                error: 'このリンクは既に使用済みか無効です。再度パスワード再設定メールを送信してください。',
            }
        }

        const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('full_name, role')
            .eq('id', authData.user.id)
            .maybeSingle()

        return {
            valid: true,
            userId: authData.user.id,
            email: authData.user.email,
            fullName: profile?.full_name || '',
            role: profile?.role || 'coach',
        }
    } catch (err) {
        console.error('[password-reset-token] Verification error:', err)
        return {
            valid: false,
            error: 'リンクの確認中にエラーが発生しました。時間をおいて再度お試しください。',
        }
    }
}
