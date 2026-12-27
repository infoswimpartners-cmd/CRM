import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'
import {
    isLineChatHost,
    isManagerOnlyPath,
    isMemberPortalHost,
    isPublicSiteHost,
    isPublicSiteSubpath,
    isWwwPublicHost,
    resolveLegacyStudioRedirect,
} from '@/lib/site/legacy-redirects'

/**
 * 認証・セッション更新が不要な公開パスを判定する防御的スキップ関数
 * （matcher外のパスが万一到達した場合でもupdateSessionを呼ばず即返却する）
 */
function isPublicBypassPath(pathname: string): boolean {
    return (
        pathname === '/site' ||
        pathname.startsWith('/site/') ||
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
        pathname.startsWith('/for-firsttime/') ||
        pathname === '/withdraw' ||
        pathname.startsWith('/withdraw/') ||
        pathname === '/cancel' ||
        pathname.startsWith('/cancel/') ||
        pathname.startsWith('/go/') ||
        pathname.startsWith('/pay/') ||
        pathname === '/report' ||
        pathname.startsWith('/report/') ||
        pathname === '/propose' ||
        pathname.startsWith('/propose/') ||
        pathname === '/success' ||
        pathname.startsWith('/success/') ||
        pathname.startsWith('/api/') ||
        pathname === '/sitemap.xml' ||
        pathname === '/robots.txt' ||
        pathname === '/llms.txt'
    )
}

export async function proxy(request: NextRequest) {
    try {
        const { pathname, search } = request.nextUrl
        const rawHost =
            request.headers.get('x-forwarded-host') ||
            request.headers.get('host') ||
            ''
        const host = rawHost.toLowerCase().split(':')[0]

        // 順序1: www付き公開ドメインをルートドメインへ301正規化
        if (isWwwPublicHost(host)) {
            const targetUrl = new URL(`https://swim-partners.com${pathname}${search}`)
            return NextResponse.redirect(targetUrl, { status: 301 })
        }

        const isPublicHost = isPublicSiteHost(host)

        // 順序2: Studio旧URLからの301リダイレクト解決（Edge Routingすり抜け時の安全弁）
        const legacyRedirectPath = resolveLegacyStudioRedirect(pathname)
        if (legacyRedirectPath) {
            const finalPath =
                !isPublicHost && legacyRedirectPath === '/'
                    ? '/site'
                    : legacyRedirectPath
            const targetUrl = new URL(`${finalPath}${search}`, request.url)
            return NextResponse.redirect(targetUrl, { status: 301 })
        }

        // 順序3: 公開サイトホスト（swim-partners.com / site.localhost）の場合の振り分け
        if (isPublicHost) {
            if (isManagerOnlyPath(pathname)) {
                const isMemberPath = pathname === '/member' || pathname.startsWith('/member/')
                const targetOrigin = isMemberPath
                    ? 'https://member.swim-partners.com'
                    : 'https://manager.swim-partners.com'
                const targetUrl = new URL(`${targetOrigin}${pathname}${search}`)
                return NextResponse.redirect(targetUrl, { status: 307 })
            }

            if (
                pathname === '/' ||
                pathname === '/privacy' ||
                pathname === '/terms' ||
                isPublicSiteSubpath(pathname)
            ) {
                const rewriteUrl = request.nextUrl.clone()
                rewriteUrl.pathname = `/site${pathname === '/' ? '' : pathname}`
                const requestHeaders = new Headers(request.headers)
                requestHeaders.set('x-site-host', 'public')
                requestHeaders.set('x-pathname', pathname)
                return NextResponse.rewrite(rewriteUrl, {
                    request: { headers: requestHeaders },
                })
            }

            if (isPublicBypassPath(pathname)) {
                return NextResponse.next()
            }
        }

        // 順序4: 非公開ホスト（manager.swim-partners.com / localhost）での公開サブパス・プレビューアクセス
        if (isPublicSiteSubpath(pathname)) {
            const rewriteUrl = request.nextUrl.clone()
            rewriteUrl.pathname = `/site${pathname}`
            const requestHeaders = new Headers(request.headers)
            requestHeaders.set('x-site-host', 'preview')
            requestHeaders.set('x-pathname', pathname)
            return NextResponse.rewrite(rewriteUrl, {
                request: { headers: requestHeaders },
            })
        }

        // 公開・非認証パスはupdateSession（認証・DB参照）を実行せず即座に透過
        if (isPublicBypassPath(pathname)) {
            return NextResponse.next()
        }

        const response = await updateSession(request)

        // 順序5: LINE専用チャットサブドメイン（line.swim-partners.com / line.localhost）の振り分け
        if (isLineChatHost(host)) {
            const isAllowedLineChatPath =
                pathname === '/line-chat' ||
                pathname.startsWith('/line-chat/') ||
                pathname === '/login' ||
                pathname.startsWith('/login/') ||
                pathname.startsWith('/auth/') ||
                pathname.startsWith('/forgot-password') ||
                pathname.startsWith('/reset-password') ||
                pathname.startsWith('/api/')

            if (pathname === '/') {
                const rewriteUrl = request.nextUrl.clone()
                rewriteUrl.pathname = '/line-chat'
                const requestHeaders = new Headers(request.headers)
                requestHeaders.set('x-line-chat-host', 'dedicated')
                requestHeaders.set('x-pathname', '/line-chat')
                requestHeaders.set('x-full-path', `/line-chat${search}`)
                const rewriteResponse = NextResponse.rewrite(rewriteUrl, {
                    request: { headers: requestHeaders },
                })
                for (const cookie of response.cookies.getAll()) {
                    rewriteResponse.cookies.set(cookie)
                }
                if (process.env.NODE_ENV === 'development') {
                    rewriteResponse.headers.set('Content-Security-Policy', "script-src 'self' 'unsafe-eval' 'unsafe-inline' https:; object-src 'none';")
                }
                return rewriteResponse
            }

            if (!isAllowedLineChatPath) {
                const redirectUrl = request.nextUrl.clone()
                redirectUrl.pathname = '/line-chat'
                const redirectResponse = NextResponse.redirect(redirectUrl, { status: 307 })
                for (const cookie of response.cookies.getAll()) {
                    redirectResponse.cookies.set(cookie)
                }
                return redirectResponse
            }
        }

        // 順序6: 顧客マイページ専用サブドメイン（member.swim-partners.com / member.localhost）の振り分け
        if (isMemberPortalHost(host)) {
            const isAllowedMemberPortalPath =
                pathname === '/member' ||
                pathname.startsWith('/member/') ||
                pathname === '/trio' ||
                pathname.startsWith('/trio/') ||
                pathname.startsWith('/auth/') ||
                pathname.startsWith('/api/')

            if (pathname === '/' || !isAllowedMemberPortalPath) {
                const redirectUrl = request.nextUrl.clone()
                redirectUrl.pathname = '/member/dashboard'
                redirectUrl.search = ''
                const redirectResponse = NextResponse.redirect(redirectUrl, { status: 307 })
                for (const cookie of response.cookies.getAll()) {
                    redirectResponse.cookies.set(cookie)
                }
                return redirectResponse
            }
        }

        // 開発環境のHMR動作維持用CSPのみローカル開発時に付与
        if (process.env.NODE_ENV === 'development') {
            response.headers.set('Content-Security-Policy', "script-src 'self' 'unsafe-eval' 'unsafe-inline' https:; object-src 'none';")
        }
        return response
    } catch (e: any) {
        console.error("Proxy caught error:", e)
        return new NextResponse("Proxy Error: " + String(e.message) + " | Stack: " + String(e.stack), { status: 500 })
    }
}

export const config = {
    matcher: [
        /*
         * 認証・セッション更新・管理画面ドメイン転送が必要なルートのみをホワイトリスト指定。
         * 公開ページ（/site/*, /articles/*, /personal_swim/*, /cases/* 等）や
         * /api/*, /sitemap.xml, /robots.txt, /llms.txt, 静的アセット, 404ボットスキャンでは
         * Middlewareを起動しない。
         */
        '/admin',
        '/admin/:path*',
        '/coach',
        '/coach/:path*',
        '/customers',
        '/customers/:path*',
        '/students',
        '/students/:path*',
        '/finance',
        '/finance/:path*',
        '/settings',
        '/settings/:path*',
        '/change-password',
        '/change-password/:path*',
        '/update-password',
        '/update-password/:path*',
        '/member',
        '/member/:path*',
        '/line-chat',
        '/line-chat/:path*',
        '/login',
        '/login/:path*',
        '/auth',
        '/auth/:path*',
        '/forgot-password',
        '/forgot-password/:path*',
        '/reset-password',
        '/reset-password/:path*',
        {
            source: '/',
            missing: [
                { type: 'host', value: 'swim-partners.com' },
                { type: 'host', value: 'www.swim-partners.com' },
                { type: 'host', value: 'site.localhost' },
            ],
        },
    ],
}
