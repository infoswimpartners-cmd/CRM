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

const DEFAULT_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60 // 30日間（レッスン報告フォーム用）
const DEFAULT_STUDENT_VIEW_TTL_SECONDS = 72 * 60 * 60 // 最大72時間（カルテ・レッスン履歴閲覧専用）
const TOKEN_DOMAIN = 'coach-quick-report-token-v1'
const STUDENT_VIEW_TOKEN_DOMAIN = 'coach-quick-student-view-token-v1'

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
function deriveSigningKey(baseSecret: string, domain: string = TOKEN_DOMAIN): Buffer {
    return crypto.createHmac('sha256', baseSecret).update(domain).digest()
}

/**
 * 署名用シークレットが利用可能か判定
 */
export function hasReportTokenSecret(): boolean {
    return getBaseSecret() !== null
}

function createSignedScheduleToken(
    scheduleId: string,
    coachId: string,
    ttlSeconds: number,
    domain: string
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
    const key = deriveSigningKey(baseSecret, domain)
    const signatureBase64Url = crypto
        .createHmac('sha256', key)
        .update(payloadBase64Url)
        .digest('base64url')

    return `${payloadBase64Url}.${signatureBase64Url}`
}

function verifySignedScheduleToken(
    token: string,
    domain: string
): VerifyCoachReportTokenResult {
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
        const key = deriveSigningKey(baseSecret, domain)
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

/**
 * コーチ専用ワンクリックレッスン報告URL向けの HMAC-SHA256 署名付きトークンを生成
 */
export function createCoachReportToken(
    scheduleId: string,
    coachId: string,
    ttlSeconds: number = DEFAULT_TOKEN_TTL_SECONDS
): string {
    return createSignedScheduleToken(scheduleId, coachId, ttlSeconds, TOKEN_DOMAIN)
}

/**
 * HMAC-SHA256 署名付きレッスン報告トークンを検証し、スケジュールIDとコーチIDを抽出
 */
export function verifyCoachReportToken(token: string): VerifyCoachReportTokenResult {
    return verifySignedScheduleToken(token, TOKEN_DOMAIN)
}

/**
 * コーチ向け 生徒カルテ・レッスン履歴閲覧専用の短寿命トークンを生成（最大72時間・報告トークンとドメイン分離）
 */
export function createCoachStudentViewToken(
    scheduleId: string,
    coachId: string,
    ttlSeconds: number = DEFAULT_STUDENT_VIEW_TTL_SECONDS
): string {
    const safeTtl = Math.min(Math.max(60, Math.floor(ttlSeconds)), DEFAULT_STUDENT_VIEW_TTL_SECONDS)
    return createSignedScheduleToken(scheduleId, coachId, safeTtl, STUDENT_VIEW_TOKEN_DOMAIN)
}

/**
 * 生徒カルテ・レッスン履歴閲覧専用の短寿命トークンを検証（レッスン報告トークンの流用は拒否）
 */
export function verifyCoachStudentViewToken(token: string): VerifyCoachReportTokenResult {
    return verifySignedScheduleToken(token, STUDENT_VIEW_TOKEN_DOMAIN)
}
