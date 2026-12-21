import { NextResponse, type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'
import {
    isManagerOnlyPath,
    isPublicSiteHost,
    isPublicSiteSubpath,
    isWwwPublicHost,
    resolveLegacyStudioRedirect,
} from '@/lib/site/legacy-redirects'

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

        // 順序2: Studio旧URLからの301リダイレクト解決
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
                const managerUrl = new URL(
                    `https://manager.swim-partners.com${pathname}${search}`
                )
                return NextResponse.redirect(managerUrl, { status: 307 })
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

            // エリアLPや英語水泳LP・指導事例・サイトマップ・llms.txt・LINE中継等はセッション検証をスキップして高速応答
            if (
                pathname === '/personal_swim' ||
                pathname.startsWith('/personal_swim/') ||
                pathname === '/english-swim' ||
                pathname.startsWith('/english-swim/') ||
                pathname === '/cases' ||
                pathname.startsWith('/cases/') ||
                pathname === '/sitemap.xml' ||
                pathname === '/robots.txt' ||
                pathname === '/llms.txt' ||
                pathname.startsWith('/go/')
            ) {
                const requestHeaders = new Headers(request.headers)
                requestHeaders.set('x-site-host', 'public')
                requestHeaders.set('x-pathname', pathname)
                return NextResponse.next({
                    request: { headers: requestHeaders },
                })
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

        if (pathname === '/site' || pathname.startsWith('/site/')) {
            const requestHeaders = new Headers(request.headers)
            requestHeaders.set('x-site-host', 'preview')
            requestHeaders.set('x-pathname', pathname)
            return NextResponse.next({
                request: { headers: requestHeaders },
            })
        }

        const response = await updateSession(request)
        // Relax CSP to allow 'eval' in development to fix HMR/UI update issues
        response.headers.set('Content-Security-Policy', "script-src 'self' 'unsafe-eval' 'unsafe-inline' https:; object-src 'none';")
        return response
    } catch (e: any) {
        console.error("Proxy caught error:", e)
        return new NextResponse("Proxy Error: " + String(e.message) + " | Stack: " + String(e.stack), { status: 500 })
    }
}

export const config = {
    matcher: [
        /*
         * 下記のパス以外すべてにミドルウェアを適用:
         * - _next/static (静的ファイル)
         * - _next/image (画像最適化)
         * - favicon.ico (ファビコン)
         * - publicフォルダ内の画像、PDF、manifest.jsonなど
         */
        '/((?!_next/static|_next/image|favicon.ico|manifest.json|.*\\.(?:svg|png|jpg|jpeg|gif|webp|pdf)$).*)',
    ],
}
