import {
    isGoogleChatSpaceResourceName,
    readSystemSecret,
    sanitizeGoogleChatSpaceUrl,
} from '@/lib/secret-crypto'

/** 全コーチ共通：【全体】業務連絡スペース（2026-12-07 オーナー指示ルール） */
export const GLOBAL_COACH_CHAT_SPACE_ID = 'spaces/AAQApUyscrc'
export const GLOBAL_COACH_CHAT_SPACE_URL = 'https://chat.google.com/room/AAQApUyscrc'

/** system_secrets テーブルにおける管理者OAuthリフレッシュトークンのキー */
export const GOOGLE_CHAT_ADMIN_SECRET_KEY = 'google_chat_admin_oauth_refresh_token'

/** 認可を許可する Google Workspace 管理者アカウント */
export const ALLOWED_GOOGLE_CHAT_ADMIN_EMAIL = (
    process.env.GOOGLE_CHAT_ADMIN_EMAIL || 'info@swim-partners.com'
)
    .trim()
    .toLowerCase()

const GOOGLE_CHAT_OAUTH_SCOPES = [
    'https://www.googleapis.com/auth/chat.spaces.create',
    'https://www.googleapis.com/auth/chat.memberships',
    'https://www.googleapis.com/auth/chat.messages.create',
    'https://www.googleapis.com/auth/userinfo.email',
].join(' ')

function getGoogleChatOAuthConfig() {
    const clientId =
        process.env.GOOGLE_CHAT_CLIENT_ID?.trim() ||
        process.env.GOOGLE_CLIENT_ID?.trim() ||
        ''
    const clientSecret =
        process.env.GOOGLE_CHAT_CLIENT_SECRET?.trim() ||
        process.env.GOOGLE_CLIENT_SECRET?.trim() ||
        ''
    const appBaseUrl = (
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXT_PUBLIC_SITE_URL ||
        'https://manager.swim-partners.com'
    ).replace(/\/+$/, '')

    return {
        clientId,
        clientSecret,
        redirectUri: `${appBaseUrl}/api/admin/google-chat/callback`,
        authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: 'https://oauth2.googleapis.com/token',
    }
}

/**
 * 管理者専用 Google Chat OAuth 認可URLを生成する
 */
export function getGoogleChatAdminAuthUrl(state: string): string {
    const cfg = getGoogleChatOAuthConfig()
    if (!cfg.clientId || !cfg.clientSecret) {
        throw new Error('GOOGLE_CLIENT_ID または GOOGLE_CLIENT_SECRET が未設定です。')
    }

    const params = new URLSearchParams({
        client_id: cfg.clientId,
        redirect_uri: cfg.redirectUri,
        response_type: 'code',
        scope: GOOGLE_CHAT_OAUTH_SCOPES,
        access_type: 'offline',
        prompt: 'consent',
        login_hint: ALLOWED_GOOGLE_CHAT_ADMIN_EMAIL,
        state,
    })

    return `${cfg.authUrl}?${params.toString()}`
}

/**
 * 認可コードをアクセストークン・リフレッシュトークンへ交換する
 */
export async function exchangeGoogleChatAuthCode(code: string): Promise<{
    access_token: string
    refresh_token?: string
    expires_in?: number
    scope?: string
}> {
    const cfg = getGoogleChatOAuthConfig()
    if (!cfg.clientId || !cfg.clientSecret) {
        throw new Error('Google OAuth クライアント設定が不足しています。')
    }

    const params = new URLSearchParams({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: cfg.redirectUri,
        grant_type: 'authorization_code',
    })

    const res = await fetch(cfg.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        cache: 'no-store',
    })

    const data = await res.json()
    if (!res.ok) {
        throw new Error(data.error_description || data.error || 'Googleトークン交換に失敗しました。')
    }
    return data
}

/**
 * アクセストークンに紐づく Google アカウントのメールアドレスを検証取得する
 */
export async function fetchGoogleUserEmail(accessToken: string): Promise<{
    email: string
    verifiedEmail: boolean
}> {
    const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
    })
    const data = await res.json()
    if (!res.ok || typeof data.email !== 'string') {
        throw new Error('Googleアカウントのメールアドレス確認に失敗しました。')
    }
    return {
        email: data.email.trim().toLowerCase(),
        verifiedEmail: data.verified_email !== false,
    }
}

/**
 * 管理者 Google Chat OAuth の接続状態のみを返す（トークン自体は絶対に返さない）
 */
export async function getGoogleChatAdminConnectionStatus(): Promise<{
    connected: boolean
    source: 'system_secrets' | 'env' | 'none'
    authorizedEmail: string | null
    updatedAt: string | null
}> {
    try {
        const stored = await readSystemSecret(GOOGLE_CHAT_ADMIN_SECRET_KEY)
        if (stored?.value) {
            const email =
                typeof stored.metadata.email === 'string'
                    ? stored.metadata.email
                    : ALLOWED_GOOGLE_CHAT_ADMIN_EMAIL
            return {
                connected: true,
                source: 'system_secrets',
                authorizedEmail: email,
                updatedAt: stored.updatedAt,
            }
        }
    } catch (err) {
        console.warn('[google-chat-api] readSystemSecret warning:', err)
    }

    if (process.env.GOOGLE_CHAT_ADMIN_REFRESH_TOKEN?.trim()) {
        return {
            connected: true,
            source: 'env',
            authorizedEmail: ALLOWED_GOOGLE_CHAT_ADMIN_EMAIL,
            updatedAt: null,
        }
    }

    return {
        connected: false,
        source: 'none',
        authorizedEmail: null,
        updatedAt: null,
    }
}

/**
 * 保存済みリフレッシュトークンから最新のアクセストークンを取得する
 */
export async function getGoogleChatAdminAccessToken(): Promise<string> {
    const cfg = getGoogleChatOAuthConfig()
    if (!cfg.clientId || !cfg.clientSecret) {
        throw new Error('GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET が未設定です。')
    }

    let refreshToken = ''
    try {
        const stored = await readSystemSecret(GOOGLE_CHAT_ADMIN_SECRET_KEY)
        if (stored?.value) {
            refreshToken = stored.value
        }
    } catch (err) {
        console.warn('[google-chat-api] system_secrets read warning:', err)
    }

    if (!refreshToken) {
        refreshToken = process.env.GOOGLE_CHAT_ADMIN_REFRESH_TOKEN?.trim() || ''
    }

    if (!refreshToken) {
        throw new Error(
            'Google Chat自動作成用の管理者連携（info@swim-partners.com）が未完了です。システム設定画面から連携を実行してください。'
        )
    }

    const params = new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
    })

    const res = await fetch(cfg.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        cache: 'no-store',
    })

    const data = await res.json()
    if (!res.ok || typeof data.access_token !== 'string') {
        throw new Error(data.error_description || data.error || 'Google Chatアクセストークンの更新に失敗しました。')
    }

    return data.access_token
}

/**
 * スペース表示名を安全に正規化する（「〇〇コーチ連絡スペース」）
 */
export function sanitizeSpaceDisplayName(coachName: string): string {
    const cleaned = (coachName || '')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40)

    if (!cleaned) return '新規コーチ連絡スペース'
    return cleaned.includes('コーチ') ? `${cleaned}連絡スペース` : `${cleaned}コーチ連絡スペース`
}

function buildRoomUrlFromSpaceName(spaceName: string): string {
    const spaceId = spaceName.replace(/^spaces\//, '').trim()
    return `https://chat.google.com/room/${encodeURIComponent(spaceId)}`
}

/**
 * コーチ専用の Google Chat スペースを新規作成し、コーチGmailを同時招待する
 * （externalUserAllowed: true で外部Gmail招待を許可）
 */
export async function createCoachDedicatedSpace(input: {
    coachName: string
    coachGmail: string
}): Promise<{
    spaceName: string
    spaceUrl: string
    displayName: string
}> {
    const accessToken = await getGoogleChatAdminAccessToken()
    const displayName = sanitizeSpaceDisplayName(input.coachName)
    const normalizedGmail = input.coachGmail.trim().toLowerCase()

    const memberships =
        normalizedGmail && normalizedGmail !== ALLOWED_GOOGLE_CHAT_ADMIN_EMAIL
            ? [
                  {
                      member: {
                          name: `users/${normalizedGmail}`,
                          type: 'HUMAN',
                      },
                  },
              ]
            : []

    const res = await fetch('https://chat.googleapis.com/v1/spaces:setup', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            space: {
                spaceType: 'SPACE',
                displayName,
                externalUserAllowed: true,
            },
            memberships,
        }),
        cache: 'no-store',
    })

    const data = await res.json().catch(() => ({}))
    if (!res.ok || !isGoogleChatSpaceResourceName(data.name)) {
        const msg = data?.error?.message || `HTTP ${res.status}`
        throw new Error(`Google Chat専用スペースの作成に失敗しました: ${msg}`)
    }

    const rawSpaceUri = sanitizeGoogleChatSpaceUrl(data.spaceUri)
    const spaceUrl = rawSpaceUri || buildRoomUrlFromSpaceName(data.name)

    return {
        spaceName: data.name,
        spaceUrl,
        displayName: typeof data.displayName === 'string' && data.displayName ? data.displayName : displayName,
    }
}

/**
 * 指定の Google Chat スペースへメールアドレス（外部Gmail可）をメンバー招待する
 */
export async function inviteMemberToSpace(
    spaceName: string,
    email: string
): Promise<{ success: boolean; alreadyMember?: boolean; error?: string }> {
    if (!isGoogleChatSpaceResourceName(spaceName)) {
        return { success: false, error: '不正なスペースIDです。' }
    }

    const normalizedEmail = email.trim().toLowerCase()
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
        return { success: false, error: '有効なメールアドレスを指定してください。' }
    }

    try {
        const accessToken = await getGoogleChatAdminAccessToken()
        const res = await fetch(`https://chat.googleapis.com/v1/${spaceName}/members`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                member: {
                    name: `users/${normalizedEmail}`,
                    type: 'HUMAN',
                },
            }),
            cache: 'no-store',
        })

        if (res.status === 409) {
            return { success: true, alreadyMember: true }
        }

        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
            const msg = data?.error?.message || `HTTP ${res.status}`
            return { success: false, error: `スペースへの招待に失敗しました: ${msg}` }
        }

        return { success: true, alreadyMember: false }
    } catch (err: any) {
        return { success: false, error: err?.message || 'スペース招待中にエラーが発生しました。' }
    }
}

/**
 * Google Chat API 経由でスペース（"spaces/XXXX"）へメッセージを直接投稿する
 */
export async function postMessageToSpaceViaApi(
    spaceName: string,
    text?: string,
    threadKey?: string,
    cardsV2?: unknown[]
): Promise<boolean> {
    if (!isGoogleChatSpaceResourceName(spaceName)) {
        console.error('[GoogleChatAPI] Invalid space resource name:', spaceName)
        return false
    }

    try {
        const accessToken = await getGoogleChatAdminAccessToken()
        let url = `https://chat.googleapis.com/v1/${spaceName}/messages`
        const payload: Record<string, unknown> = {}

        if (text) {
            payload.text = text
        }
        if (cardsV2 && cardsV2.length > 0) {
            payload.cardsV2 = cardsV2
        }
        if (threadKey) {
            url += `?threadKey=${encodeURIComponent(threadKey)}&messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD`
            payload.thread = { threadKey }
        }

        const res = await fetch(url, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
            cache: 'no-store',
        })

        if (!res.ok) {
            console.error('[GoogleChatAPI] Failed to post message:', res.status, await res.text())
            return false
        }

        return true
    } catch (err) {
        console.error('[GoogleChatAPI] postMessageToSpaceViaApi error:', err)
        return false
    }
}
