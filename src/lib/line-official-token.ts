/**
 * 事務局代表公式LINEのチャネルアクセストークンを環境変数から取得する共通モジュール。
 * DB（app_configs）への保存・参照を廃止し、Vercel環境変数 LINE_CHANNEL_ACCESS_TOKEN に一本化する。
 */

/**
 * 環境変数 LINE_CHANNEL_ACCESS_TOKEN をトリムして取得する（未設定時は空文字）。
 * モジュールロード時のスナップショットに依存せず、呼び出し時点の環境変数を参照する。
 */
export function getOfficialLineAccessTokenSync(): string {
    return process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim() || ''
}

/**
 * 環境変数 LINE_CHANNEL_ACCESS_TOKEN を必須取得する。未設定の場合は例外を送出する。
 */
export function requireOfficialLineAccessToken(): string {
    const token = getOfficialLineAccessTokenSync()
    if (!token) {
        throw new Error(
            'LINE公式アクセストークンが設定されていません（環境変数: LINE_CHANNEL_ACCESS_TOKEN）'
        )
    }
    return token
}

/**
 * 事務局代表公式LINEトークンが環境変数に設定されているかを判定する。
 * トークン実値自体は返却せず、設定有無の判定のみに使用する。
 */
export function hasOfficialLineAccessToken(): boolean {
    return getOfficialLineAccessTokenSync().length > 0
}
