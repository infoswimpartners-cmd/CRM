import crypto from 'crypto'

export const ALLOWED_SWITCH_ADMIN_EMAIL = 'shinshin980312kodai@gmail.com'
export const SWITCH_TARGET_COACH_EMAIL = 'shinworking980312@gmail.com'
export const PORTAL_RETURN_COOKIE_NAME = 'sp_portal_return'
export const PORTAL_RETURN_TTL_SECONDS = 60 * 60 * 4 // 4時間

export interface PortalReturnTokenPayload {
    adminEmail: string
    coachUserId: string
    exp: number
}

/**
 * 管理者ポータルからコーチ確認アカウントへ切り替え可能なユーザーか判定する。
 * ロールが admin / owner かつ、メールアドレスが新吉管理者アカウントと完全一致する場合のみ許可。
 */
export function canSwitchToCoachPortal(
    profile: { role?: string | null; email?: string | null } | null | undefined
): boolean {
    if (!profile) return false
    const isAdminRole = profile.role === 'admin' || profile.role === 'owner'
    const normalizedEmail = (profile.email || '').trim().toLowerCase()
    return isAdminRole && normalizedEmail === ALLOWED_SWITCH_ADMIN_EMAIL
}

function getSigningSecret(): Buffer {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!serviceKey || serviceKey.trim().length === 0) {
        throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured')
    }
    return crypto.createHash('sha256').update(serviceKey).digest()
}

function signData(encodedPayload: string): string {
    return crypto
        .createHmac('sha256', getSigningSecret())
        .update(encodedPayload)
        .digest('base64url')
}

/**
 * コーチ確認モードから元の管理者アカウントへ戻るための署名付きトークンを生成する。
 */
export function createReturnToken(payload: PortalReturnTokenPayload): string {
    const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
    const signature = signData(encodedPayload)
    return `${encodedPayload}.${signature}`
}

/**
 * 復帰用 Cookie トークンを検証し、現在のログインユーザーと紐づく場合のみペイロードを返す。
 */
export function verifyReturnToken(
    token: string | undefined,
    currentUserId: string
): PortalReturnTokenPayload | null {
    if (!token || !currentUserId) return null

    try {
        const parts = token.split('.')
        if (parts.length !== 2) return null

        const [encodedPayload, providedSig] = parts
        if (!encodedPayload || !providedSig) return null

        const expectedSig = signData(encodedPayload)
        const providedBuf = Buffer.from(providedSig, 'utf8')
        const expectedBuf = Buffer.from(expectedSig, 'utf8')

        if (providedBuf.length !== expectedBuf.length) {
            return null
        }
        if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
            return null
        }

        const decoded = JSON.parse(
            Buffer.from(encodedPayload, 'base64url').toString('utf8')
        ) as Partial<PortalReturnTokenPayload>

        if (
            typeof decoded.adminEmail !== 'string' ||
            typeof decoded.coachUserId !== 'string' ||
            typeof decoded.exp !== 'number'
        ) {
            return null
        }

        if (decoded.exp < Date.now()) {
            return null
        }
        if (decoded.adminEmail.trim().toLowerCase() !== ALLOWED_SWITCH_ADMIN_EMAIL) {
            return null
        }
        if (decoded.coachUserId !== currentUserId) {
            return null
        }

        return {
            adminEmail: decoded.adminEmail,
            coachUserId: decoded.coachUserId,
            exp: decoded.exp,
        }
    } catch {
        return null
    }
}
