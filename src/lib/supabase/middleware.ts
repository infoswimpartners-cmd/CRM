import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * Supabase Auth のセッションCookieが存在するか判定する
 */
function hasSupabaseAuthCookie(request: NextRequest): boolean {
    return request.cookies.getAll().some(
        (cookie) =>
            cookie.name.startsWith('sb-') &&
            cookie.name.includes('-auth-token') &&
            Boolean(cookie.value)
    )
}

/**
 * 公開・API・ログイン不要署名付きルートか判定する
 */
function isSessionSkipPath(pathname: string): boolean {
    return (
        pathname === '/site' ||
        pathname.startsWith('/site/') ||
        pathname.startsWith('/go/') ||
        pathname.startsWith('/report/quick') ||
        pathname.startsWith('/propose/quick') ||
        pathname.startsWith('/trial/select') ||
        pathname.startsWith('/api/') ||
        pathname === '/personal_swim' ||
        pathname.startsWith('/personal_swim/') ||
        pathname === '/english-swim' ||
        pathname.startsWith('/english-swim/') ||
        pathname === '/cases' ||
        pathname.startsWith('/cases/') ||
        pathname === '/trial' ||
        pathname.startsWith('/trial/') ||
        pathname === '/enroll' ||
        pathname.startsWith('/enroll/') ||
        pathname === '/swim-step' ||
        pathname.startsWith('/swim-step/') ||
        pathname === '/for-firsttime' ||
        pathname.startsWith('/for-firsttime/')
    )
}

export async function updateSession(request: NextRequest) {
    const pathname = request.nextUrl.pathname

    // DashboardLayout 等が参照するリクエストヘッダーを付与
    const requestHeaders = new Headers(request.headers)
    requestHeaders.set('x-pathname', pathname)
    requestHeaders.set('x-full-path', pathname + request.nextUrl.search)

    let supabaseResponse = NextResponse.next({
        request: {
            headers: requestHeaders,
        },
    })

    // 公開ページ・API・ログイン不要エンドポイントは createServerClient を生成せず即座にスキップ
    if (isSessionSkipPath(pathname)) {
        return supabaseResponse
    }

    // 会員ルートの保護（Supabase Auth または NextAuth LINE セッションCookieを許可）
    const isMemberPage = pathname.startsWith('/member') &&
        !pathname.startsWith('/member/login') &&
        !pathname.startsWith('/member/activate') &&
        !pathname.startsWith('/member/signup') &&
        !pathname.startsWith('/member/forgot-password') &&
        !pathname.startsWith('/member/update-password') &&
        !pathname.startsWith('/member/link-error') &&
        !pathname.startsWith('/member/billing/stripe-portal')

    const isMemberLoginPage = pathname.startsWith('/member/login')

    // 認証不要ページ（リダイレクト判定が不要なログイン前ページ）
    const isAuthPage = pathname.startsWith('/login') ||
        pathname.startsWith('/forgot-password') ||
        pathname.startsWith('/reset-password') ||
        pathname.startsWith('/member/activate') ||
        pathname.startsWith('/member/signup') ||
        pathname.startsWith('/member/forgot-password') ||
        pathname.startsWith('/member/update-password') ||
        pathname.startsWith('/member/link-error') ||
        pathname.startsWith('/member/billing/stripe-portal') ||
        pathname.startsWith('/auth/callback')

    if (isAuthPage) {
        return supabaseResponse
    }

    const hasNextAuthSession = Boolean(
        request.cookies.get('next-auth.session-token')?.value ||
        request.cookies.get('__Secure-next-auth.session-token')?.value
    )

    // Supabase Auth Cookie が無い場合はクライアント生成・getSession・getUser を一切行わない
    if (!hasSupabaseAuthCookie(request)) {
        if (isMemberPage && !hasNextAuthSession) {
            const url = request.nextUrl.clone()
            url.pathname = '/member/login'
            return NextResponse.redirect(url)
        }
        return supabaseResponse
    }

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll()
                },
                setAll(cookiesToSet) {
                    const rememberMeCookie = request.cookies.get('sb-remember-me')
                    const isRememberMe = rememberMeCookie ? rememberMeCookie.value === 'true' : true

                    cookiesToSet.forEach(({ name, value }) =>
                        request.cookies.set(name, value)
                    )
                    supabaseResponse = NextResponse.next({
                        request: {
                            headers: requestHeaders,
                        },
                    })
                    cookiesToSet.forEach(({ name, value, options }) => {
                        const finalOptions = isRememberMe ? options : { ...options, maxAge: undefined, expires: undefined }
                        supabaseResponse.cookies.set(name, value, finalOptions)
                    })
                },
            },
        }
    )

    // セッション確認（Cookieから高速読み取り）
    const { data: sessionData } = await supabase.auth.getSession()
    const session = sessionData?.session
    let user = session?.user ?? null

    // プリフェッチ時はネットワーク通信（トークンリフレッシュ）をスキップし本遷移時に実行する
    const isPrefetch =
        request.headers.get('next-router-prefetch') === '1' ||
        request.headers.get('purpose') === 'prefetch'

    // アクセストークンの期限切れが近い（残り5分未満）場合のみ Middleware 側で getUser() によるリフレッシュを実行
    // ※ 保護ページ側の Server Component (DashboardLayout / MemberLayout / Page) では必ず getUser() による厳格な検証を行う
    if (session && !isPrefetch) {
        const nowSec = Math.floor(Date.now() / 1000)
        const expiresAt = session.expires_at ?? 0
        const needsRefresh = expiresAt - nowSec < 300
        if (needsRefresh) {
            const { data: userData } = await supabase.auth.getUser()
            user = userData?.user ?? null
        }
    }

    if (isMemberPage) {
        if (user || hasNextAuthSession) {
            return supabaseResponse
        }
        const url = request.nextUrl.clone()
        url.pathname = '/member/login'
        return NextResponse.redirect(url)
    }

    if (isMemberLoginPage && user) {
        const url = request.nextUrl.clone()
        url.pathname = '/member/dashboard'
        return NextResponse.redirect(url)
    }

    return supabaseResponse
}
