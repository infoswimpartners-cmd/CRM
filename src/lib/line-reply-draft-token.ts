import crypto from 'crypto';

/**
 * 公式LINE AI返信下書きの Google Chat 承認リンク用
 * HMAC-SHA256 署名付きステートレストークン基盤
 * （ドメイン分離鍵・timingSafeEqual 定数時間比較・既定72時間有効）
 */

interface LineReplyDraftApprovalTokenPayload {
    v: 1;
    uid: string; // lineUserId
    did: string; // draftId
    exp: number; // UNIX秒
}

export type VerifyLineReplyDraftTokenResult =
    | {
          valid: true;
          lineUserId: string;
          draftId: string;
          exp: number;
      }
    | {
          valid: false;
          reason: 'invalid' | 'expired' | 'config_error';
      };

const TOKEN_DOMAIN = 'line-reply-draft-approve-v1';
const DEFAULT_TTL_SECONDS = 72 * 60 * 60; // 72時間

function getBaseSecret(): string | null {
    const secret =
        process.env.LINE_REPLY_DRAFT_TOKEN_SECRET?.trim() ||
        process.env.PROPOSAL_TOKEN_SECRET?.trim() ||
        process.env.REPORT_TOKEN_SECRET?.trim() ||
        process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
        process.env.NEXTAUTH_SECRET?.trim();
    return secret || null;
}

function deriveSigningKey(baseSecret: string): Buffer {
    return crypto.createHmac('sha256', baseSecret).update(TOKEN_DOMAIN).digest();
}

export function resolveReplyDraftAppUrl(explicitBaseUrl?: string | null): string {
    return (
        explicitBaseUrl ||
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXT_PUBLIC_SITE_URL ||
        'https://manager.swim-partners.com'
    )
        .trim()
        .replace(/\/$/, '');
}

/**
 * AI返信下書き承認・破棄リンク用の署名付きトークンを生成する
 */
export function signLineReplyDraftApprovalToken(params: {
    lineUserId: string;
    draftId: string;
    ttlSeconds?: number;
}): string {
    const baseSecret = getBaseSecret();
    if (!baseSecret) {
        throw new Error('返信下書き承認トークン用のシークレットが設定されていません');
    }

    const ttl = Math.max(60, Math.round(params.ttlSeconds ?? DEFAULT_TTL_SECONDS));
    const payload: LineReplyDraftApprovalTokenPayload = {
        v: 1,
        uid: params.lineUserId.trim(),
        did: params.draftId.trim(),
        exp: Math.floor(Date.now() / 1000) + ttl,
    };

    const payloadBase64Url = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const signatureBase64Url = crypto
        .createHmac('sha256', deriveSigningKey(baseSecret))
        .update(payloadBase64Url)
        .digest('base64url');

    return `${payloadBase64Url}.${signatureBase64Url}`;
}

/**
 * 承認トークンの署名・有効期限を定数時間で厳格検証する
 */
export function verifyLineReplyDraftApprovalToken(
    token: string
): VerifyLineReplyDraftTokenResult {
    const baseSecret = getBaseSecret();
    if (!baseSecret) {
        return { valid: false, reason: 'config_error' };
    }
    if (!token || typeof token !== 'string') {
        return { valid: false, reason: 'invalid' };
    }

    const parts = token.trim().split('.');
    if (parts.length !== 2) {
        return { valid: false, reason: 'invalid' };
    }

    const [payloadBase64Url, sigBase64Url] = parts;
    if (!payloadBase64Url || !sigBase64Url) {
        return { valid: false, reason: 'invalid' };
    }

    try {
        const expectedSig = crypto
            .createHmac('sha256', deriveSigningKey(baseSecret))
            .update(payloadBase64Url)
            .digest();
        const providedSig = Buffer.from(sigBase64Url, 'base64url');

        if (expectedSig.length !== providedSig.length) {
            return { valid: false, reason: 'invalid' };
        }
        if (!crypto.timingSafeEqual(expectedSig, providedSig)) {
            return { valid: false, reason: 'invalid' };
        }

        const decoded = JSON.parse(
            Buffer.from(payloadBase64Url, 'base64url').toString('utf8')
        ) as Partial<LineReplyDraftApprovalTokenPayload>;

        if (
            decoded.v !== 1 ||
            typeof decoded.uid !== 'string' ||
            !decoded.uid.trim() ||
            typeof decoded.did !== 'string' ||
            !decoded.did.trim() ||
            typeof decoded.exp !== 'number' ||
            !Number.isFinite(decoded.exp)
        ) {
            return { valid: false, reason: 'invalid' };
        }

        const nowSec = Math.floor(Date.now() / 1000);
        if (decoded.exp <= nowSec) {
            return { valid: false, reason: 'expired' };
        }

        return {
            valid: true,
            lineUserId: decoded.uid.trim(),
            draftId: decoded.did.trim(),
            exp: decoded.exp,
        };
    } catch {
        return { valid: false, reason: 'invalid' };
    }
}

/**
 * Google Chat 承認／破棄確認画面への完全URLを組み立てる
 */
export function buildLineReplyDraftApprovalUrl(params: {
    lineUserId: string;
    draftId: string;
    mode?: 'approve' | 'dismiss';
    baseUrl?: string | null;
}): string {
    const token = signLineReplyDraftApprovalToken({
        lineUserId: params.lineUserId,
        draftId: params.draftId,
    });
    const base = resolveReplyDraftAppUrl(params.baseUrl);
    const modeQuery = params.mode === 'dismiss' ? '&mode=dismiss' : '';
    return `${base}/api/line/reply-draft/approve?t=${encodeURIComponent(token)}${modeQuery}`;
}
