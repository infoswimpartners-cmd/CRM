import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import {
    ALLOWED_GOOGLE_CHAT_ADMIN_EMAIL,
    GOOGLE_CHAT_ADMIN_SECRET_KEY,
    exchangeGoogleChatAuthCode,
    fetchGoogleUserEmail,
} from '@/lib/google-chat-api'
import { safeTimingEqual, writeSystemSecret } from '@/lib/secret-crypto'
import { isAdminOnboardingRole } from '@/lib/coach-onboarding'

const OAUTH_STATE_COOKIE = 'sp_gchat_admin_oauth_state'

function redirectToSettings(params: Record<string, string>): NextResponse {
    const baseUrl = (
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXT_PUBLIC_SITE_URL ||
        'https://manager.swim-partners.com'
    ).replace(/\/+$/, '')

    const url = new URL('/admin/settings', baseUrl)
    for (const [k, v] of Object.entries(params)) {
        url.searchParams.set(k, v)
    }

    const res = NextResponse.redirect(url)
    res.cookies.delete({
        name: OAUTH_STATE_COOKIE,
        path: '/api/admin/google-chat/callback',
    })
    return res
}

/**
 * 【管理者専用】Google Chat OAuth コールバック
 * - 管理者セッション検証
 * - HttpOnly Cookie の state と定数時間比較（CSRF対策）
 * - 認可アカウントが info@swim-partners.com であることを userinfo で検証
 * - system_secrets テーブルへ AES-256-GCM 暗号化保存（app_configs には書かない）
 * - リダイレクト先は /admin/settings 固定（Open Redirect防止）
 */
export async function GET(req: NextRequest) {
    const searchParams = req.nextUrl.searchParams
    const code = searchParams.get('code')
    const state = searchParams.get('state') || ''
    const oauthError = searchParams.get('error')

    if (oauthError) {
        return redirectToSettings({ gchat_error: 'oauth_denied' })
    }
    if (!code || !state) {
        return redirectToSettings({ gchat_error: 'missing_params' })
    }

    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return redirectToSettings({ gchat_error: 'unauthenticated' })
        }

        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .maybeSingle()

        if (!isAdminOnboardingRole(profile?.role)) {
            return redirectToSettings({ gchat_error: 'forbidden' })
        }

        const cookieState = req.cookies.get(OAUTH_STATE_COOKIE)?.value || ''
        const expectedCookieValue = `${user.id}:${state}`
        if (!cookieState || !safeTimingEqual(cookieState, expectedCookieValue)) {
            return redirectToSettings({ gchat_error: 'invalid_state' })
        }

        const tokens = await exchangeGoogleChatAuthCode(code)
        if (!tokens.access_token) {
            return redirectToSettings({ gchat_error: 'token_exchange_failed' })
        }

        const userInfo = await fetchGoogleUserEmail(tokens.access_token)
        if (!userInfo.verifiedEmail || userInfo.email !== ALLOWED_GOOGLE_CHAT_ADMIN_EMAIL) {
            console.warn(
                `[admin/google-chat/callback] Rejected unauthorized Google account: ${userInfo.email}`
            )
            return redirectToSettings({
                gchat_error: 'unauthorized_google_account',
                gchat_email: userInfo.email,
            })
        }

        if (!tokens.refresh_token) {
            // 既に保存済みのリフレッシュトークンがある場合はエラーにせず維持、無ければ再同意が必要
            return redirectToSettings({ gchat_error: 'no_refresh_token' })
        }

        await writeSystemSecret(
            GOOGLE_CHAT_ADMIN_SECRET_KEY,
            tokens.refresh_token,
            {
                email: userInfo.email,
                scope: tokens.scope || null,
            },
            user.id
        )

        return redirectToSettings({ gchat_success: 'connected' })
    } catch (err) {
        console.error('[admin/google-chat/callback] Exception:', err)
        return redirectToSettings({ gchat_error: 'exception' })
    }
}
