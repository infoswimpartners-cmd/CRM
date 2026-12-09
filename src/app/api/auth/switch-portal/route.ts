import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    ALLOWED_SWITCH_ADMIN_EMAIL,
    SWITCH_TARGET_COACH_EMAIL,
    PORTAL_RETURN_COOKIE_NAME,
    PORTAL_RETURN_TTL_SECONDS,
    canSwitchToCoachPortal,
    createReturnToken,
    verifyReturnToken,
} from '@/lib/portal-switch'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
    try {
        let body: { target?: string } = {}
        try {
            body = await request.json()
        } catch {
            return NextResponse.json({ error: '不正なリクエスト形式です' }, { status: 400 })
        }

        const target = body?.target
        if (target !== 'coach' && target !== 'admin') {
            return NextResponse.json({ error: '切替先が不正です' }, { status: 400 })
        }

        const supabase = await createClient()
        const cookieStore = await cookies()

        const {
            data: { user },
            error: userError,
        } = await supabase.auth.getUser()

        if (!user || userError) {
            return NextResponse.json({ error: 'ログインが必要です' }, { status: 401 })
        }

        if (target === 'coach') {
            // 1. 切替元が許可された管理者アカウント（新吉）であることを厳格検証
            const { data: profile, error: profileError } = await supabase
                .from('profiles')
                .select('role, email')
                .eq('id', user.id)
                .single()

            if (profileError || !canSwitchToCoachPortal(profile)) {
                return NextResponse.json(
                    { error: 'このアカウントにはコーチポータルへの切替権限がありません' },
                    { status: 403 }
                )
            }

            // 2. 切替先コーチ（shinworking980312@gmail.com）のマジックリンクトークンを先に発行
            const supabaseAdmin = createAdminClient()
            const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
                type: 'magiclink',
                email: SWITCH_TARGET_COACH_EMAIL,
            })

            const hashedToken = linkData?.properties?.hashed_token
            const coachUserId = linkData?.user?.id

            if (linkError || !hashedToken || !coachUserId) {
                console.error('[switch-portal] Failed to generate coach link:', linkError)
                return NextResponse.json(
                    { error: 'コーチアカウントの切替トークン発行に失敗しました' },
                    { status: 500 }
                )
            }

            // 3. 他端末セッションを維持したまま現在ブラウザのセッションのみクリアし、コーチセッション確立
            await supabase.auth.signOut({ scope: 'local' })

            const { error: verifyError } = await supabase.auth.verifyOtp({
                token_hash: hashedToken,
                type: 'magiclink',
            })

            if (verifyError) {
                console.error('[switch-portal] Failed to verify coach OTP:', verifyError)
                return NextResponse.json(
                    { error: 'コーチアカウントでのログイン切替に失敗しました' },
                    { status: 500 }
                )
            }

            // 4. 元の管理者アカウントへ戻るための署名付き HttpOnly Cookie をセット
            const returnToken = createReturnToken({
                adminEmail: ALLOWED_SWITCH_ADMIN_EMAIL,
                coachUserId,
                exp: Date.now() + PORTAL_RETURN_TTL_SECONDS * 1000,
            })

            cookieStore.set(PORTAL_RETURN_COOKIE_NAME, returnToken, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'lax',
                path: '/',
                maxAge: PORTAL_RETURN_TTL_SECONDS,
            })

            return NextResponse.json({ ok: true, redirectTo: '/coach' })
        }

        // target === 'admin'（管理者ポータルへ復帰）
        const rawCookie = cookieStore.get(PORTAL_RETURN_COOKIE_NAME)?.value
        const verified = verifyReturnToken(rawCookie, user.id)

        if (!verified) {
            cookieStore.delete(PORTAL_RETURN_COOKIE_NAME)
            return NextResponse.json(
                { error: '管理者復帰トークンが無効または期限切れです' },
                { status: 403 }
            )
        }

        const supabaseAdmin = createAdminClient()
        const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
            type: 'magiclink',
            email: verified.adminEmail,
        })

        const hashedToken = linkData?.properties?.hashed_token
        if (linkError || !hashedToken) {
            console.error('[switch-portal] Failed to generate admin link:', linkError)
            return NextResponse.json(
                { error: '管理者アカウントの復帰トークン発行に失敗しました' },
                { status: 500 }
            )
        }

        await supabase.auth.signOut({ scope: 'local' })

        const { error: verifyError } = await supabase.auth.verifyOtp({
            token_hash: hashedToken,
            type: 'magiclink',
        })

        if (verifyError) {
            console.error('[switch-portal] Failed to verify admin OTP:', verifyError)
            return NextResponse.json(
                { error: '管理者アカウントへの復帰に失敗しました' },
                { status: 500 }
            )
        }

        cookieStore.delete(PORTAL_RETURN_COOKIE_NAME)

        return NextResponse.json({ ok: true, redirectTo: '/admin' })
    } catch (error) {
        console.error('[switch-portal] Unexpected error:', error)
        return NextResponse.json(
            { error: 'ポータル切替中に予期せぬエラーが発生しました' },
            { status: 500 }
        )
    }
}
