import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { config as proxyConfig, proxy } from '../../src/proxy'
import { updateSession } from '../../src/lib/supabase/middleware'
import {
    AREA_ARTICLE_REDIRECT_MAP,
    PUBLIC_SITE_SUBPATHS,
    buildNextConfigLegacyRedirects,
    buildNextConfigSiteRewrites,
} from '../../src/lib/site/legacy-redirects'

/**
 * proxy config.matcher のエントリが指定パスにマッチするか判定する簡易ヘルパー
 * （Next.jsの :path* 構文および missing: [{ type: 'host' }] を検証）
 */
function matchesProxyConfig(pathname: string, host = 'manager.swim-partners.com'): boolean {
    return proxyConfig.matcher.some((entry) => {
        if (typeof entry === 'string') {
            if (entry.endsWith('/:path*')) {
                const prefix = entry.slice(0, -'/:path*'.length)
                return pathname === prefix || pathname.startsWith(`${prefix}/`)
            }
            return pathname === entry
        }

        if (entry.source === pathname) {
            if (entry.missing) {
                const anyMissingMatches = entry.missing.some(
                    (cond) => cond.type === 'host' && cond.value === host
                )
                if (anyMissingMatches) return false
            }
            return true
        }
        return false
    })
}

async function runTests() {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    const prevForce = process.env.FORCE_PUBLIC_SITE

    try {
        // Supabase環境変数をダミーにせず未設定のままにすることで、
        // 初期化が走れば即座にエラーになる形で「スキップされたこと」を厳密に検証する
        delete process.env.NEXT_PUBLIC_SUPABASE_URL
        delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        delete process.env.FORCE_PUBLIC_SITE

        // 1. config.matcher が公開ページ・API・クローラー・404ボットスキャンを除外すること
        const excludedPaths = [
            '/site',
            '/site/articles/a',
            '/articles/a',
            '/course-price',
            '/voices/sample',
            '/personal_swim/shinagawa',
            '/cases',
            '/cases/a',
            '/english-swim',
            '/trial',
            '/enroll',
            '/swim-step',
            '/for-firsttime',
            '/go/line',
            '/api/webhooks/line',
            '/api/cron/reminders',
            '/sitemap.xml',
            '/robots.txt',
            '/llms.txt',
            '/wp-login.php',
        ]
        for (const p of excludedPaths) {
            assert.equal(
                matchesProxyConfig(p, 'swim-partners.com'),
                false,
                `公開ホストで ${p} は matcher にマッチしないこと`
            )
            assert.equal(
                matchesProxyConfig(p, 'manager.swim-partners.com'),
                false,
                `管理ホストで ${p} は matcher にマッチしないこと`
            )
        }

        // 公開ドメインの '/' も matcher 対象外、管理ドメインの '/' は対象
        assert.equal(matchesProxyConfig('/', 'swim-partners.com'), false)
        assert.equal(matchesProxyConfig('/', 'www.swim-partners.com'), false)
        assert.equal(matchesProxyConfig('/', 'site.localhost'), false)
        assert.equal(matchesProxyConfig('/', 'manager.swim-partners.com'), true)

        // 2. 保護・認証・管理ルートが matcher にマッチすること
        const includedPaths = [
            '/admin',
            '/admin/leads',
            '/coach',
            '/coach/report',
            '/customers',
            '/students',
            '/finance',
            '/settings',
            '/change-password',
            '/update-password',
            '/member/dashboard',
            '/login',
            '/auth/callback',
            '/forgot-password',
            '/reset-password',
        ]
        for (const p of includedPaths) {
            assert.equal(
                matchesProxyConfig(p, 'manager.swim-partners.com'),
                true,
                `${p} は matcher にマッチすること`
            )
        }

        // 3. buildNextConfigLegacyRedirects() が必要ルールをすべて生成すること
        const redirects = buildNextConfigLegacyRedirects()
        assert.ok(
            redirects.some(
                (r) =>
                    r.source === '/:path*' &&
                    r.destination === 'https://swim-partners.com/:path*' &&
                    r.permanent === true &&
                    r.has?.some((h) => h.type === 'host' && h.value === 'www.swim-partners.com')
            ),
            'www.swim-partners.com の301正規化ルールが含まれること'
        )
        for (const [oldPath, newPath] of Object.entries(AREA_ARTICLE_REDIRECT_MAP)) {
            assert.ok(
                redirects.some((r) => r.source === oldPath && r.destination === newPath && r.permanent === true),
                `地域記事統合 ${oldPath} -> ${newPath} が含まれること`
            )
        }
        assert.ok(
            redirects.some((r) => r.source === '/QandA' && r.destination === '/faq' && r.permanent === true),
            'Studio旧URL /QandA -> /faq が含まれること'
        )
        assert.ok(
            redirects.some((r) => r.source === '/zUHb45xV/:slug+' && r.destination === '/articles/:slug+' && r.permanent === true),
            'Studio旧記事プレフィックスが含まれること'
        )
        assert.ok(
            redirects.some((r) => r.source === '/IDUH9gH2/blog' && r.destination === '/articles/category/blog' && r.permanent === true),
            'Studio旧カテゴリ個別マップが含まれること'
        )
        assert.ok(
            redirects.some((r) => r.source === '/IDUH9gH2-1/adult' && r.destination === '/articles/tag/adult' && r.permanent === true),
            'Studio旧タグ個別マップが含まれること'
        )
        assert.ok(
            redirects.some(
                (r) =>
                    r.source === '/personal_swim' &&
                    r.destination === '/site' &&
                    r.missing?.some((m) => m.type === 'host' && m.value === 'swim-partners.com')
            ),
            '非公開ホスト向け /personal_swim -> /site ルールが含まれること'
        )

        // 4. buildNextConfigSiteRewrites() が公開ホストルートと全公開サブパスをマッピングすること
        const rewrites = buildNextConfigSiteRewrites()
        for (const host of ['swim-partners.com', 'site.localhost']) {
            for (const [source, destination] of [
                ['/', '/site'],
                ['/privacy', '/site/privacy'],
                ['/terms', '/site/terms'],
            ] as const) {
                assert.ok(
                    rewrites.some(
                        (r) =>
                            r.source === source &&
                            r.destination === destination &&
                            r.has?.some((h) => h.type === 'host' && h.value === host)
                    ),
                    `${host} の ${source} -> ${destination} リライトが含まれること`
                )
            }
        }
        for (const subpath of PUBLIC_SITE_SUBPATHS) {
            assert.ok(
                rewrites.some((r) => r.source === subpath && r.destination === `/site${subpath}`),
                `公開サブパス ${subpath} のリライトが含まれること`
            )
            assert.ok(
                rewrites.some((r) => r.source === `${subpath}/:path*` && r.destination === `/site${subpath}/:path*`),
                `公開サブパス ${subpath}/:path* のリライトが含まれること`
            )
        }

        // 5. updateSession() が公開・API・未ログイン・LINE NextAuthのみでSupabaseを初期化せず動作すること
        const skipUrls = [
            'https://manager.swim-partners.com/site',
            'https://manager.swim-partners.com/site/articles/test',
            'https://manager.swim-partners.com/go/line',
            'https://manager.swim-partners.com/report/quick?token=abc',
            'https://manager.swim-partners.com/propose/quick?token=abc',
            'https://manager.swim-partners.com/trial/select?token=abc',
            'https://manager.swim-partners.com/api/webhooks/line',
            'https://manager.swim-partners.com/login',
            'https://manager.swim-partners.com/admin/leads',
        ]
        for (const url of skipUrls) {
            const req = new NextRequest(url)
            const res = await updateSession(req)
            assert.equal(res.status, 200, `${url} がSupabase未初期化のまま200で通過すること`)
            assert.equal(
                res.headers.get('x-middleware-request-x-pathname'),
                new URL(url).pathname,
                `${url} に x-pathname ヘッダーが付与されること`
            )
        }

        // LINE NextAuth Cookie のみ保有の /member/dashboard はリダイレクトせず通過
        const lineMemberReq = new NextRequest('https://manager.swim-partners.com/member/dashboard', {
            headers: { cookie: 'next-auth.session-token=dummy-token' },
        })
        const lineMemberRes = await updateSession(lineMemberReq)
        assert.equal(lineMemberRes.status, 200, 'NextAuthセッション保有会員はそのまま通過すること')

        // 未認証の /member/dashboard は /member/login へリダイレクト
        const anonMemberReq = new NextRequest('https://manager.swim-partners.com/member/dashboard')
        const anonMemberRes = await updateSession(anonMemberReq)
        assert.equal(anonMemberRes.status, 307, '未認証の /member/dashboard は307リダイレクトされること')
        assert.equal(
            new URL(anonMemberRes.headers.get('location')!).pathname,
            '/member/login',
            'リダイレクト先が /member/login であること'
        )

        // 6. proxy() が swim-partners.com/admin を manager ドメインへ307リダイレクトすること
        const publicAdminReq = new NextRequest('https://swim-partners.com/admin/leads?tab=new', {
            headers: { host: 'swim-partners.com' },
        })
        const publicAdminRes = await proxy(publicAdminReq)
        assert.equal(publicAdminRes.status, 307, '公開ドメインの /admin は307転送されること')
        assert.equal(
            publicAdminRes.headers.get('location'),
            'https://manager.swim-partners.com/admin/leads?tab=new',
            '転送先URLがmanagerドメインでクエリも維持されること'
        )

        console.log('✅ middleware-lightweight.test.ts: 全テスト PASS')
    } finally {
        if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
        else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl
        if (prevKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey
        if (prevForce === undefined) delete process.env.FORCE_PUBLIC_SITE
        else process.env.FORCE_PUBLIC_SITE = prevForce
    }
}

runTests().catch((err) => {
    console.error(err)
    process.exit(1)
})
