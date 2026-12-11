import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getGoogleChatAdminAuthUrl } from '@/lib/google-chat-api'
import { isAdminOnboardingRole } from '@/lib/coach-onboarding'

const OAUTH_STATE_COOKIE = 'sp_gchat_admin_oauth_state'

/**
 * 【管理者専用】Google Chat スペース自動作成・招待用の OAuth 認可開始ルート
 * 既存のカレンダー用 OAuth とは分離し、admin 権限とランダム state（CSRF防止）を強制する
 */
export async function GET() {
    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return NextResponse.redirect(
                new URL('/login', process.env.NEXT_PUBLIC_APP_URL || 'https://manager.swim-partners.com')
            )
        }

        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .maybeSingle()

        if (!isAdminOnboardingRole(profile?.role)) {
            return NextResponse.json({ error: 'Forbidden: Admin role required' }, { status: 403 })
        }

        const state = crypto.randomBytes(32).toString('hex')
        const authUrl = getGoogleChatAdminAuthUrl(state)
        const response = NextResponse.redirect(authUrl)

        response.cookies.set(OAUTH_STATE_COOKIE, `${user.id}:${state}`, {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/api/admin/google-chat/callback',
            maxAge: 600,
        })

        return response
    } catch (err: any) {
        console.error('[admin/google-chat/auth] Error:', err)
        const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://manager.swim-partners.com'
        return NextResponse.redirect(new URL('/admin/settings?gchat_error=config_missing', baseUrl))
    }
}
