import crypto from 'crypto'

/**
 * 体験日程逆提案・ログイン不要コーチ案件/通知ポータル向け HMAC-SHA256 署名付きステートレストークン基盤
 * - コーチ用クイック案件確認・即アサイン・別日程提案・キャンセルURL (/propose/quick?t=...)
 * - コーチ用ログイン不要通知・担当ボードURL (/propose/board?t=...)
 * - 単一レッスン予定 .ics ダウンロードURL (/api/calendar/ics?t=...)
 * - お客様用日程選択URL (/trial/select?t=...)
 * 既存 report-token.ts と同様にドメイン分離鍵と定数時間比較を使用する
 */

interface CoachQuickProposeTokenPayload {
    v: 1
    lid: string
    cid: string
    exp: number
}

interface CoachBoardTokenPayload {
    v: 1
    cid: string
    exp: number
}

interface CalendarEventIcsTokenPayload {
    v: 1
    sid: string
    cid: string
    m: 'PUBLISH' | 'CANCEL'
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

export type TokenFailureReason = 'malformed' | 'invalid_signature' | 'expired'

export type VerifyCoachCaseQuickTokenResult =
    | {
          ok: true
          leadId: string
          coachId: string
          exp: number
      }
    | {
          ok: false
          reason: TokenFailureReason
      }

export type VerifyCoachBoardTokenResult =
    | {
          ok: true
          coachId: string
          exp: number
      }
    | {
          ok: false
          reason: TokenFailureReason
      }

export type VerifyCalendarEventIcsTokenResult =
    | {
          ok: true
          scheduleId: string
          coachId: string
          method: 'PUBLISH' | 'CANCEL'
          exp: number
      }
    | {
          ok: false
          reason: TokenFailureReason
      }

const DEFAULT_TOKEN_TTL_SECONDS = 14 * 24 * 60 * 60 // 14日間
const DEFAULT_CASE_QUICK_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30日間
const DEFAULT_COACH_BOARD_TTL_MS = 180 * 24 * 60 * 60 * 1000 // 180日間（ブックマーク用）
const DEFAULT_CALENDAR_ICS_TTL_MS = 90 * 24 * 60 * 60 * 1000 // 90日間

const COACH_PROPOSE_TOKEN_DOMAIN = 'coach-quick-propose-v1'
const COACH_CASE_QUICK_TOKEN_DOMAIN = 'coach-case-quick-v1'
const COACH_BOARD_TOKEN_DOMAIN = 'coach-portal-free-board-v1'
const CALENDAR_ICS_TOKEN_DOMAIN = 'coach-calendar-event-ics-v1'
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

function verifySignedPayloadDetailed<T>(
    token: string,
    domain: string
):
    | { ok: true; payload: T }
    | { ok: false; reason: 'malformed' | 'invalid_signature' | 'config_error' } {
    const baseSecret = getBaseSecret()
    if (!baseSecret) {
        return { ok: false, reason: 'config_error' }
    }
    if (!token || typeof token !== 'string') {
        return { ok: false, reason: 'malformed' }
    }

    const parts = token.trim().split('.')
    if (parts.length !== 2) {
        return { ok: false, reason: 'malformed' }
    }
    const [payloadBase64Url, signatureBase64Url] = parts
    if (!payloadBase64Url || !signatureBase64Url) {
        return { ok: false, reason: 'malformed' }
    }

    let actualSignature: Buffer
    try {
        actualSignature = Buffer.from(signatureBase64Url, 'base64url')
    } catch {
        return { ok: false, reason: 'malformed' }
    }

    const key = deriveSigningKey(baseSecret, domain)
    const expectedSignature = crypto.createHmac('sha256', key).update(payloadBase64Url).digest()

    if (expectedSignature.length !== actualSignature.length) {
        return { ok: false, reason: 'invalid_signature' }
    }
    if (!crypto.timingSafeEqual(expectedSignature, actualSignature)) {
        return { ok: false, reason: 'invalid_signature' }
    }

    try {
        const decodedJson = Buffer.from(payloadBase64Url, 'base64url').toString('utf8')
        const parsed = JSON.parse(decodedJson) as T
        if (!parsed || typeof parsed !== 'object') {
            return { ok: false, reason: 'malformed' }
        }
        return { ok: true, payload: parsed }
    } catch {
        return { ok: false, reason: 'malformed' }
    }
}

function verifySignedPayload<T>(
    token: string,
    domain: string
): { ok: true; payload: T } | { ok: false; reason: 'invalid' | 'config_error' } {
    const res = verifySignedPayloadDetailed<T>(token, domain)
    if (res.ok) return res
    if (res.reason === 'config_error') return { ok: false, reason: 'config_error' }
    return { ok: false, reason: 'invalid' }
}

function resolveTtlSecondsFromMs(ttlMs: number | undefined, defaultTtlMs: number): number {
    const rawMs = typeof ttlMs === 'number' && Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : defaultTtlMs
    return Math.max(60, Math.floor(rawMs / 1000))
}

/**
 * コーチ用クイック日程提案トークンを生成する（レガシー互換）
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
 * （新ドメイン coach-case-quick-v1 で発行されたトークンもシームレスに受け入れる）
 */
export function verifyCoachQuickProposeToken(token: string): VerifyCoachQuickProposeTokenResult {
    let verified = verifySignedPayload<Partial<CoachQuickProposeTokenPayload>>(
        token,
        COACH_PROPOSE_TOKEN_DOMAIN
    )
    if (!verified.ok && verified.reason !== 'config_error') {
        verified = verifySignedPayload<Partial<CoachQuickProposeTokenPayload>>(
            token,
            COACH_CASE_QUICK_TOKEN_DOMAIN
        )
    }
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
 * コーチ用・案件詳細確認＆即アサイン／別日程提案／キャンセル用トークンを生成する
 */
export function createCoachCaseQuickToken(params: {
    leadId: string
    coachId: string
    ttlMs?: number
}): string {
    const leadId = (params.leadId || '').trim()
    const coachId = (params.coachId || '').trim()
    if (!leadId || !coachId) {
        throw new Error('leadId と coachId は必須です')
    }
    const ttlSec = resolveTtlSecondsFromMs(params.ttlMs, DEFAULT_CASE_QUICK_TTL_MS)
    const payload: CoachQuickProposeTokenPayload = {
        v: 1,
        lid: leadId,
        cid: coachId,
        exp: Math.floor(Date.now() / 1000) + ttlSec,
    }
    return signPayload(payload, COACH_CASE_QUICK_TOKEN_DOMAIN)
}

/**
 * コーチ用・案件クイックトークンを検証する
 * （既存の coach-quick-propose-v1 トークンも互換検証可能）
 */
export function verifyCoachCaseQuickToken(token: string): VerifyCoachCaseQuickTokenResult {
    let verified = verifySignedPayloadDetailed<Partial<CoachQuickProposeTokenPayload>>(
        token,
        COACH_CASE_QUICK_TOKEN_DOMAIN
    )
    if (!verified.ok && verified.reason === 'invalid_signature') {
        const legacy = verifySignedPayloadDetailed<Partial<CoachQuickProposeTokenPayload>>(
            token,
            COACH_PROPOSE_TOKEN_DOMAIN
        )
        if (legacy.ok) {
            verified = legacy
        }
    }

    if (!verified.ok) {
        return {
            ok: false,
            reason: verified.reason === 'config_error' ? 'malformed' : verified.reason,
        }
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
        return { ok: false, reason: 'malformed' }
    }

    const nowSec = Math.floor(Date.now() / 1000)
    if (parsed.exp < nowSec) {
        return { ok: false, reason: 'expired' }
    }

    return {
        ok: true,
        leadId: parsed.lid,
        coachId: parsed.cid,
        exp: parsed.exp,
    }
}

/**
 * コーチ用・ログイン不要の案件詳細＆即アサイン／別日程提案／日程相談担当／本確定／キャンセルURLを生成する
 */
export function buildCoachCaseQuickUrl(params: {
    leadId: string
    coachId: string
    mode?: 'view' | 'assign' | 'propose' | 'cancel' | 'consult' | 'finalize'
    nid?: string
    baseUrl?: string
}): string {
    const appUrl = resolveProposalAppUrl(params.baseUrl)
    const leadId = (params.leadId || '').trim()
    const coachId = (params.coachId || '').trim()
    if (leadId && coachId && hasProposalTokenSecret()) {
        const token = createCoachCaseQuickToken({ leadId, coachId })
        const qs = new URLSearchParams()
        qs.set('t', token)
        if (params.mode) qs.set('mode', params.mode)
        if (params.nid && params.nid.trim()) qs.set('nid', params.nid.trim())
        return `${appUrl}/propose/quick?${qs.toString()}`
    }
    return `${appUrl}/coach/leads?leadId=${encodeURIComponent(leadId)}`
}

/**
 * コーチ用・ログイン不要のマイ通知・案件ボード用トークンを生成する
 */
export function createCoachBoardToken(params: { coachId: string; ttlMs?: number }): string {
    const coachId = (params.coachId || '').trim()
    if (!coachId) {
        throw new Error('coachId は必須です')
    }
    const ttlSec = resolveTtlSecondsFromMs(params.ttlMs, DEFAULT_COACH_BOARD_TTL_MS)
    const payload: CoachBoardTokenPayload = {
        v: 1,
        cid: coachId,
        exp: Math.floor(Date.now() / 1000) + ttlSec,
    }
    return signPayload(payload, COACH_BOARD_TOKEN_DOMAIN)
}

/**
 * コーチ用・ログイン不要のマイ通知・案件ボード用トークンを検証する
 */
export function verifyCoachBoardToken(token: string): VerifyCoachBoardTokenResult {
    const verified = verifySignedPayloadDetailed<Partial<CoachBoardTokenPayload>>(
        token,
        COACH_BOARD_TOKEN_DOMAIN
    )
    if (!verified.ok) {
        return {
            ok: false,
            reason: verified.reason === 'config_error' ? 'malformed' : verified.reason,
        }
    }

    const parsed = verified.payload
    if (
        parsed.v !== 1 ||
        typeof parsed.cid !== 'string' ||
        !parsed.cid ||
        typeof parsed.exp !== 'number' ||
        !Number.isFinite(parsed.exp)
    ) {
        return { ok: false, reason: 'malformed' }
    }

    const nowSec = Math.floor(Date.now() / 1000)
    if (parsed.exp < nowSec) {
        return { ok: false, reason: 'expired' }
    }

    return {
        ok: true,
        coachId: parsed.cid,
        exp: parsed.exp,
    }
}

/**
 * コーチ用・ログイン不要のマイ通知・案件ボードURLを生成する
 */
export function buildCoachBoardUrl(params: {
    coachId: string
    tab?: 'notifications' | 'assigned' | 'open'
    baseUrl?: string
}): string {
    const appUrl = resolveProposalAppUrl(params.baseUrl)
    const coachId = (params.coachId || '').trim()
    if (coachId && hasProposalTokenSecret()) {
        const token = createCoachBoardToken({ coachId })
        const qs = new URLSearchParams()
        qs.set('t', token)
        if (params.tab) qs.set('tab', params.tab)
        return `${appUrl}/propose/board?${qs.toString()}`
    }
    return `${appUrl}/coach/leads`
}

/**
 * 単一イベント .ics ダウンロード用トークンを生成する
 */
export function createCalendarEventIcsToken(params: {
    scheduleId: string
    coachId: string
    method?: 'PUBLISH' | 'CANCEL'
    ttlMs?: number
}): string {
    const scheduleId = (params.scheduleId || '').trim()
    const coachId = (params.coachId || '').trim()
    if (!scheduleId || !coachId) {
        throw new Error('scheduleId と coachId は必須です')
    }
    const method: 'PUBLISH' | 'CANCEL' = params.method === 'CANCEL' ? 'CANCEL' : 'PUBLISH'
    const ttlSec = resolveTtlSecondsFromMs(params.ttlMs, DEFAULT_CALENDAR_ICS_TTL_MS)
    const payload: CalendarEventIcsTokenPayload = {
        v: 1,
        sid: scheduleId,
        cid: coachId,
        m: method,
        exp: Math.floor(Date.now() / 1000) + ttlSec,
    }
    return signPayload(payload, CALENDAR_ICS_TOKEN_DOMAIN)
}

/**
 * 単一イベント .ics ダウンロード用トークンを検証する
 */
export function verifyCalendarEventIcsToken(token: string): VerifyCalendarEventIcsTokenResult {
    const verified = verifySignedPayloadDetailed<Partial<CalendarEventIcsTokenPayload>>(
        token,
        CALENDAR_ICS_TOKEN_DOMAIN
    )
    if (!verified.ok) {
        return {
            ok: false,
            reason: verified.reason === 'config_error' ? 'malformed' : verified.reason,
        }
    }

    const parsed = verified.payload
    if (
        parsed.v !== 1 ||
        typeof parsed.sid !== 'string' ||
        !parsed.sid ||
        typeof parsed.cid !== 'string' ||
        !parsed.cid ||
        (parsed.m !== 'PUBLISH' && parsed.m !== 'CANCEL') ||
        typeof parsed.exp !== 'number' ||
        !Number.isFinite(parsed.exp)
    ) {
        return { ok: false, reason: 'malformed' }
    }

    const nowSec = Math.floor(Date.now() / 1000)
    if (parsed.exp < nowSec) {
        return { ok: false, reason: 'expired' }
    }

    return {
        ok: true,
        scheduleId: parsed.sid,
        coachId: parsed.cid,
        method: parsed.m,
        exp: parsed.exp,
    }
}

/**
 * 単一イベント .ics ダウンロードURLを生成する
 */
export function buildCalendarEventIcsUrl(params: {
    scheduleId: string
    coachId: string
    method?: 'PUBLISH' | 'CANCEL'
    baseUrl?: string
}): string {
    const appUrl = resolveProposalAppUrl(params.baseUrl)
    const scheduleId = (params.scheduleId || '').trim()
    const coachId = (params.coachId || '').trim()
    if (scheduleId && coachId && hasProposalTokenSecret()) {
        const token = createCalendarEventIcsToken({
            scheduleId,
            coachId,
            method: params.method,
        })
        return `${appUrl}/api/calendar/ics?t=${encodeURIComponent(token)}`
    }
    return `${appUrl}/coach/schedule`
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
 * お客様用日程選択URLを生成する（シークレット未設定のテスト環境等では安全なフォールバックURLを返す）
 */
export function buildCustomerScheduleSelectUrl(
    leadId: string,
    roundNo: number = 1,
    siteUrl?: string | null
): string {
    const appUrl = resolveProposalAppUrl(siteUrl)
    if (leadId && hasProposalTokenSecret()) {
        const token = createCustomerScheduleSelectToken(leadId, roundNo)
        return `${appUrl}/trial/select?t=${encodeURIComponent(token)}`
    }
    return `${appUrl}/trial/select`
}

// 互換エイリアス
export const createProposalQuickToken = createCoachQuickProposeToken
export const verifyProposalQuickToken = verifyCoachQuickProposeToken
export const buildProposalQuickUrl = buildCoachQuickProposeUrl
