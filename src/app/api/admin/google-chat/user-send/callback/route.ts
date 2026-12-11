import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { authenticateAdminSessionOnly } from '@/lib/google-chat-user-send-auth'
import {
    GOOGLE_CHAT_USER_SEND_STATE_COOKIE,
    completeGoogleChatUserSendOAuthCallback,
    getGoogleChatUserSendOAuthConfig,
    verifyGoogleChatOAuthState,
} from '@/lib/google-chat-user-send'

function redirectToUserSendConsole(params: Record<string, string>): NextResponse {
    const { appBaseUrl } = getGoogleChatUserSendOAuthConfig()
    const url = new URL('/admin/google-chat-user-send', appBaseUrl)
    for (const [k, v] of Object.entries(params)) {
        if (v) {
            url.searchParams.set(k, v)
        }
    }

    const res = NextResponse.redirect(url)
    res.cookies.delete({
        name: GOOGLE_CHAT_USER_SEND_STATE_COOKIE,
        path: '/api/admin/google-chat/user-send/callback',
    })
    res.headers.set('Cache-Control', 'no-store')
    return res
}

/**
 * GET /api/admin/google-chat/user-send/callback
 * 【管理者専用】Google Chat ユーザー認証送信 OAuth コールバック
 * - 管理者セッション検証
 * - HttpOnly Cookie と query state の定数時間一致検証（CSRF対策）
 * - info@swim-partners.com 以外のアカウントは一切保存せず拒否・一時トークン破棄
 * - refresh_token のみを AES-256-GCM 暗号化して system_secrets へ保存
 */
export async function GET(req: NextRequest) {
    const searchParams = req.nextUrl.searchParams
    const code = searchParams.get('code') || ''
    const state = searchParams.get('state') || ''
    const oauthError = searchParams.get('error') || ''

    if (oauthError) {
        return redirectToUserSendConsole({ oauth_error: 'oauth_denied' })
    }

    if (!code || !state) {
        return redirectToUserSendConsole({ oauth_error: 'missing_params' })
    }

    const auth = await authenticateAdminSessionOnly()
    if (!auth.authorized || !auth.userId) {
        return redirectToUserSendConsole({
            oauth_error: auth.statusCode === 403 ? 'forbidden' : 'unauthenticated',
        })
    }

    const cookieValue = req.cookies.get(GOOGLE_CHAT_USER_SEND_STATE_COOKIE)?.value || ''
    const validState = verifyGoogleChatOAuthState({
        cookieValue,
        queryState: state,
        currentAdminUserId: auth.userId,
    })

    if (!validState) {
        return redirectToUserSendConsole({ oauth_error: 'invalid_state' })
    }

    const result = await completeGoogleChatUserSendOAuthCallback({
        code,
        adminUserId: auth.userId,
    })

    if (!result.success) {
        const redirectParams: Record<string, string> = {
            oauth_error: result.errorCode,
        }
        if (
            result.errorCode === 'unauthorized_google_account' &&
            result.rejectedEmail &&
            result.rejectedEmail.length <= 120
        ) {
            redirectParams.rejected_email = result.rejectedEmail
        }
        return redirectToUserSendConsole(redirectParams)
    }

    revalidatePath('/admin/google-chat-user-send')
    revalidatePath('/admin/settings')

    return redirectToUserSendConsole({ oauth_success: 'connected' })
}
