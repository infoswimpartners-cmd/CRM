/**
 * 会員ログイン後のリダイレクト先パス（?next=...）を安全に検証・正規化する
 * オープンリダイレクトを防止し、許可プレフィックス以外は '/member/dashboard' へ戻す
 */
const ALLOWED_NEXT_PREFIXES = ['/member/', '/enroll', '/trio/'] as const;
const DEFAULT_MEMBER_REDIRECT_PATH = '/member/dashboard';

export function sanitizeMemberNextPath(next?: string | null): string {
    if (!next) return DEFAULT_MEMBER_REDIRECT_PATH;
    const trimmed = next.trim();
    if (!trimmed) return DEFAULT_MEMBER_REDIRECT_PATH;

    // 同一オリジン相対パスのみ許可（//・\・スキーム記号を禁止）
    if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\') || trimmed.includes(':')) {
        return DEFAULT_MEMBER_REDIRECT_PATH;
    }

    const pathname = trimmed.split('?')[0].split('#')[0];
    const isAllowed = ALLOWED_NEXT_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(prefix)
    );
    return isAllowed ? trimmed : DEFAULT_MEMBER_REDIRECT_PATH;
}
