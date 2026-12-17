/**
 * 体験予約フォーム（/trial）の動作モード判定ユーティリティ
 * 公開Webサイトドメインからの直接アクセス時は LIFF 初期化・LINEログイン遷移を行わず、
 * 即時にWeb直接予約モードとして動作させる。
 */

const PUBLIC_WEB_HOSTS = new Set([
  "swim-partners.com",
  "www.swim-partners.com",
  "site.localhost",
]);

/**
 * 指定されたホスト名で LIFF 初期化をスキップすべきかを判定する
 * - 公開サイトホスト（swim-partners.com / www.swim-partners.com / site.localhost）: true
 * - 会員・管理・ローカル検証ホスト（member.swim-partners.com / manager.swim-partners.com / localhost 等）: false
 */
export function shouldSkipLiffInitOnHost(hostname: string): boolean {
  const normalized = (hostname || "").trim().toLowerCase().split(":")[0];
  if (!normalized) return false;
  return PUBLIC_WEB_HOSTS.has(normalized);
}
