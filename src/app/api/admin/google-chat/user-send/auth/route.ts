import { NextRequest, NextResponse } from 'next/server'
import { authenticateAdminSessionOnly } from '@/lib/google-chat-user-send-auth'
import {
    GOOGLE_CHAT_USER_SEND_STATE_COOKIE,
    buildGoogleChatUserSendAuthUrl,
    formatOAuthStateCookieValue,
    generateGoogleChatOAuthState,
    getGoogleChatUserSendOAuthConfig,
} from '@/lib/google-chat-user-send'

/**
 * GET /api/admin/google-chat/user-send/auth
 * 【管理者専用】info@swim-partners.com ユーザー認証送信用の最小スコープ Google OAuth 認可開始エンドポイント
 */
export async function GET(req: NextRequest) {
    const wantsJson = req.headers.get('accept')?.includes('application/json') ?? false
    const auth = await authenticateAdminSessionOnly()

    if (!auth.authorized || !auth.userId) {
        if (auth.statusCode === 403 || wantsJson) {
            return NextResponse.json(
                {
                    success: false,
                    errorCode: auth.errorCode || 'unauthenticated',
                    error: auth.error || '管理者権限が必要です。',
                },
                {
                    status: auth.statusCode || 401,
                    headers: { 'Cache-Control': 'no-store' },
                }
            )
        }

        const { appBaseUrl } = getGoogleChatUserSendOAuthConfig()
        return NextResponse.redirect(new URL('/login', appBaseUrl))
    }

    try {
        const state = generateGoogleChatOAuthState()
        const authUrl = buildGoogleChatUserSendAuthUrl(state)
        const response = NextResponse.redirect(authUrl)

        response.cookies.set(
            GOOGLE_CHAT_USER_SEND_STATE_COOKIE,
            formatOAuthStateCookieValue(auth.userId, state),
            {
                httpOnly: true,
                sameSite: 'lax',
                secure: process.env.NODE_ENV === 'production',
                path: '/api/admin/google-chat/user-send/callback',
                maxAge: 600,
            }
        )
        response.headers.set('Cache-Control', 'no-store')
        return response
    } catch {
        const { appBaseUrl } = getGoogleChatUserSendOAuthConfig()
        const dest = new URL('/admin/google-chat-user-send', appBaseUrl)
        dest.searchParams.set('oauth_error', 'oauth_config_missing')
        return NextResponse.redirect(dest)
    }
}
