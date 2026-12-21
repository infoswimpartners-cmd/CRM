import crypto from 'crypto'

/**
 * 体験日程逆提案システム向け HMAC-SHA256 署名付きステートレストークン基盤
 * - コーチ用クイック提案URL (/propose/quick?t=...)
 * - お客様用日程選択URL (/trial/select?t=...)
 * 既存 report-token.ts と同様にドメイン分離鍵と定数時間比較を使用する
 */

interface CoachQuickProposeTokenPayload {
    v: 1
    lid: string
    cid: string
    exp: number
}

interface CustomerScheduleSelectTokenPayload {
    v: 1
    lid: string
    r: number
    exp: number
}

export type VerifyCoachQuickProposeTokenResult =
    | {
          valid: true
          leadId: string
          coachId: string
          exp: number
      }
    | {
          valid: false
          reason: 'invalid' | 'expired' | 'config_error'
      }

export type VerifyCustomerScheduleSelectTokenResult =
    | {
          valid: true
          leadId: string
          roundNo: number
          exp: number
      }
    | {
          valid: false
          reason: 'invalid' | 'expired' | 'config_error'
      }

const DEFAULT_TOKEN_TTL_SECONDS = 14 * 24 * 60 * 60 // 14日間
const COACH_PROPOSE_TOKEN_DOMAIN = 'coach-quick-propose-v1'
const CUSTOMER_SELECT_TOKEN_DOMAIN = 'customer-schedule-select-v1'

/**
 * トークン署名用ベースシークレットを取得する
 */
function getBaseSecret(): string | null {
    const secret =
        process.env.PROPOSAL_TOKEN_SECRET?.trim() ||
        process.env.REPORT_TOKEN_SECRET?.trim() ||
        process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
        process.env.NEXTAUTH_SECRET?.trim()

    return secret || null
}

/**
 * ドメイン分離された HMAC-SHA256 署名鍵を導出する
 */
function deriveSigningKey(baseSecret: string, domain: string): Buffer {
    return crypto.createHmac('sha256', baseSecret).update(domain).digest()
}

/**
 * 署名用シークレットが設定されているか判定する
 */
export function hasProposalTokenSecret(): boolean {
    return getBaseSecret() !== null
}

/**
 * ベースURLを解決する
 */
export function resolveProposalAppUrl(explicitSiteUrl?: string | null): string {
    return (
        explicitSiteUrl ||
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXT_PUBLIC_SITE_URL ||
        'https://manager.swim-partners.com'
    )
        .trim()
        .replace(/\/$/, '')
}

function signPayload(payloadObj: object, domain: string): string {
    const baseSecret = getBaseSecret()
    if (!baseSecret) {
        throw new Error('提案トークン用のシークレットが設定されていません')
    }
    const payloadBase64Url = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url')
    const key = deriveSigningKey(baseSecret, domain)
    const signatureBase64Url = crypto
        .createHmac('sha256', key)
        .update(payloadBase64Url)
        .digest('base64url')
    return `${payloadBase64Url}.${signatureBase64Url}`
}

function verifySignedPayload<T>(
    token: string,
    domain: string
): { ok: true; payload: T } | { ok: false; reason: 'invalid' | 'config_error' } {
    const baseSecret = getBaseSecret()
    if (!baseSecret) {
        return { ok: false, reason: 'config_error' }
    }
    if (!token || typeof token !== 'string') {
        return { ok: false, reason: 'invalid' }
    }

    const parts = token.trim().split('.')
    if (parts.length !== 2) {
        return { ok: false, reason: 'invalid' }
    }
    const [payloadBase64Url, signatureBase64Url] = parts
    if (!payloadBase64Url || !signatureBase64Url) {
        return { ok: false, reason: 'invalid' }
    }

    try {
        const key = deriveSigningKey(baseSecret, domain)
        const expectedSignature = crypto.createHmac('sha256', key).update(payloadBase64Url).digest()
        const actualSignature = Buffer.from(signatureBase64Url, 'base64url')

        if (expectedSignature.length !== actualSignature.length) {
            return { ok: false, reason: 'invalid' }
        }
        if (!crypto.timingSafeEqual(expectedSignature, actualSignature)) {
            return { ok: false, reason: 'invalid' }
        }

        const decodedJson = Buffer.from(payloadBase64Url, 'base64url').toString('utf8')
        const parsed = JSON.parse(decodedJson) as T
        return { ok: true, payload: parsed }
    } catch {
        return { ok: false, reason: 'invalid' }
    }
}

/**
 * コーチ用クイック日程提案トークンを生成する
 */
export function createCoachQuickProposeToken(
    leadId: string,
    coachId: string,
    ttlSeconds: number = DEFAULT_TOKEN_TTL_SECONDS
): string {
    if (!leadId || !coachId) {
        throw new Error('leadId と coachId は必須です')
    }
    const payload: CoachQuickProposeTokenPayload = {
        v: 1,
        lid: leadId,
        cid: coachId,
        exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    }
    return signPayload(payload, COACH_PROPOSE_TOKEN_DOMAIN)
}

/**
 * コーチ用クイック日程提案トークンを検証する
 */
export function verifyCoachQuickProposeToken(token: string): VerifyCoachQuickProposeTokenResult {
    const verified = verifySignedPayload<Partial<CoachQuickProposeTokenPayload>>(
        token,
        COACH_PROPOSE_TOKEN_DOMAIN
    )
    if (!verified.ok) {
        return { valid: false, reason: verified.reason }
    }

    const parsed = verified.payload
    if (
        parsed.v !== 1 ||
        typeof parsed.lid !== 'string' ||
        !parsed.lid ||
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
        leadId: parsed.lid,
        coachId: parsed.cid,
        exp: parsed.exp,
    }
}

/**
 * お客様用日程選択トークンを生成する
 */
export function createCustomerScheduleSelectToken(
    leadId: string,
    roundNo: number = 1,
    ttlSeconds: number = DEFAULT_TOKEN_TTL_SECONDS
): string {
    if (!leadId) {
        throw new Error('leadId は必須です')
    }
    const safeRound = Number.isInteger(roundNo) && roundNo >= 1 ? roundNo : 1
    const payload: CustomerScheduleSelectTokenPayload = {
        v: 1,
        lid: leadId,
        r: safeRound,
        exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    }
    return signPayload(payload, CUSTOMER_SELECT_TOKEN_DOMAIN)
}

/**
 * お客様用日程選択トークンを検証する
 */
export function verifyCustomerScheduleSelectToken(
    token: string
): VerifyCustomerScheduleSelectTokenResult {
    const verified = verifySignedPayload<Partial<CustomerScheduleSelectTokenPayload>>(
        token,
        CUSTOMER_SELECT_TOKEN_DOMAIN
    )
    if (!verified.ok) {
        return { valid: false, reason: verified.reason }
    }

    const parsed = verified.payload
    if (
        parsed.v !== 1 ||
        typeof parsed.lid !== 'string' ||
        !parsed.lid ||
        typeof parsed.r !== 'number' ||
        !Number.isInteger(parsed.r) ||
        parsed.r < 1 ||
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
        leadId: parsed.lid,
        roundNo: parsed.r,
        exp: parsed.exp,
    }
}

/**
 * コーチ用クイック日程提案URLを生成する（シークレット未設定時は通常の /coach/leads へフォールバック）
 */
export function buildCoachQuickProposeUrl(
    leadId: string,
    coachId: string,
    siteUrl?: string | null
): string {
    const appUrl = resolveProposalAppUrl(siteUrl)
    if (leadId && coachId && hasProposalTokenSecret()) {
        const token = createCoachQuickProposeToken(leadId, coachId)
        return `${appUrl}/propose/quick?t=${encodeURIComponent(token)}`
    }
    return `${appUrl}/coach/leads?leadId=${encodeURIComponent(leadId)}`
}

/**
 * お客様用日程選択URLを生成する
 */
export function buildCustomerScheduleSelectUrl(
    leadId: string,
    roundNo: number = 1,
    siteUrl?: string | null
): string {
    const appUrl = resolveProposalAppUrl(siteUrl)
    const token = createCustomerScheduleSelectToken(leadId, roundNo)
    return `${appUrl}/trial/select?t=${encodeURIComponent(token)}`
}
