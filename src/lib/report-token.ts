import crypto from 'crypto'

interface CoachReportTokenPayload {
    v: 1
    sid: string
    cid: string
    exp: number
}

export type VerifyCoachReportTokenResult =
    | {
        valid: true
        scheduleId: string
        coachId: string
        exp: number
    }
    | {
        valid: false
        reason: 'invalid' | 'expired' | 'config_error'
    }

const DEFAULT_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60 // 30日間
const TOKEN_DOMAIN = 'coach-quick-report-token-v1'

/**
 * トークン署名に使用するベースシークレットを取得
 */
function getBaseSecret(): string | null {
    const secret =
        process.env.REPORT_TOKEN_SECRET?.trim() ||
        process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
        process.env.NEXTAUTH_SECRET?.trim()

    return secret || null
}

/**
 * ドメイン分離された HMAC 署名鍵を導出
 */
function deriveSigningKey(baseSecret: string): Buffer {
    return crypto.createHmac('sha256', baseSecret).update(TOKEN_DOMAIN).digest()
}

/**
 * 署名用シークレットが利用可能か判定
 */
export function hasReportTokenSecret(): boolean {
    return getBaseSecret() !== null
}

/**
 * コーチ専用ワンクリックレッスン報告URL向けの HMAC-SHA256 署名付きトークンを生成
 */
export function createCoachReportToken(
    scheduleId: string,
    coachId: string,
    ttlSeconds: number = DEFAULT_TOKEN_TTL_SECONDS
): string {
    const baseSecret = getBaseSecret()
    if (!baseSecret) {
        throw new Error('報告トークン用のシークレットが設定されていません')
    }
    if (!scheduleId || !coachId) {
        throw new Error('scheduleId と coachId は必須です')
    }

    const payload: CoachReportTokenPayload = {
        v: 1,
        sid: scheduleId,
        cid: coachId,
        exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    }

    const payloadBase64Url = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
    const key = deriveSigningKey(baseSecret)
    const signatureBase64Url = crypto
        .createHmac('sha256', key)
        .update(payloadBase64Url)
        .digest('base64url')

    return `${payloadBase64Url}.${signatureBase64Url}`
}

/**
 * HMAC-SHA256 署名付きトークンを検証し、スケジュールIDとコーチIDを抽出
 */
export function verifyCoachReportToken(token: string): VerifyCoachReportTokenResult {
    const baseSecret = getBaseSecret()
    if (!baseSecret) {
        return { valid: false, reason: 'config_error' }
    }

    if (!token || typeof token !== 'string') {
        return { valid: false, reason: 'invalid' }
    }

    const parts = token.trim().split('.')
    if (parts.length !== 2) {
        return { valid: false, reason: 'invalid' }
    }

    const [payloadBase64Url, signatureBase64Url] = parts
    if (!payloadBase64Url || !signatureBase64Url) {
        return { valid: false, reason: 'invalid' }
    }

    try {
        const key = deriveSigningKey(baseSecret)
        const expectedSignature = crypto
            .createHmac('sha256', key)
            .update(payloadBase64Url)
            .digest()

        const actualSignature = Buffer.from(signatureBase64Url, 'base64url')

        // 長さ不一致を先に弾いた上で定数時間比較を行う
        if (expectedSignature.length !== actualSignature.length) {
            return { valid: false, reason: 'invalid' }
        }
        if (!crypto.timingSafeEqual(expectedSignature, actualSignature)) {
            return { valid: false, reason: 'invalid' }
        }

        const decodedJson = Buffer.from(payloadBase64Url, 'base64url').toString('utf8')
        const parsed = JSON.parse(decodedJson) as Partial<CoachReportTokenPayload>

        if (
            parsed.v !== 1 ||
            typeof parsed.sid !== 'string' ||
            !parsed.sid ||
            typeof parsed.cid !== 'string' ||
            !parsed.cid ||
            typeof parsed.exp !== 'number' ||
            !Number.isFinite(parsed.exp)
        ) {
            return { valid: false, reason: 'invalid' }
        }

        const nowSec = Math.floor(Date.now() / 1000)
        if (parsed.exp < nowSec) {
            return { valid: false, reason: 'expired' }
        }

        return {
            valid: true,
            scheduleId: parsed.sid,
            coachId: parsed.cid,
            exp: parsed.exp,
        }
    } catch {
        return { valid: false, reason: 'invalid' }
    }
}
