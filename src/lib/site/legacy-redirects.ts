/**
 * 公開サイト（swim-partners.com）のマルチドメイン判定および
 * Studio旧URLからの301リダイレクト解決ロジック
 */

/** 公開サイトのサブパス一覧（プレビュー時や管理ドメインアクセス時にも /site 配下へリライトする） */
export const PUBLIC_SITE_SUBPATHS = [
    '/course-price',
    '/swimmingcoach',
    '/faq',
    '/articles',
    '/voices',
    '/hiring',
    '/corporate',
    '/legal',
    '/adult',
] as const;

/** 管理システム・会員ポータル専用パス一覧（公開ドメインからアクセスされた場合は manager ドメインへ逃がす） */
export const MANAGER_ONLY_PATHS = [
    '/admin',
    '/coach',
    '/customers',
    '/member',
    '/line-chat',
    '/login',
    '/auth',
] as const;

/** Studioの旧カテゴリIDから新カテゴリスラッグへのマッピング */
export const LEGACY_CATEGORY_MAP: Record<string, string> = {
    blog: '/articles/category/blog',
    news: '/articles/category/news',
    casestudy: '/articles/category/casestudy',
    JPVZcAaK: '/articles/category/guide',
    FGc6bsyW: '/voices',
};

/** Studioの旧タグIDから新タグスラッグへのマッピング */
export const LEGACY_TAG_MAP: Record<string, string> = {
    adult: '/articles/tag/adult',
    vALcwx8t: '/articles/tag/beginner',
    'XHBU-nhx': '/articles/tag/elementary',
    '-ZGO1Fva': '/articles/tag/school-pool',
    B1Ujcx3Y: '/articles/tag/25m-complete',
    '_tQZN61x': '/articles/tag/junior',
    TjDaUGaR: '/articles/tag/breaststroke',
    tQZeQyDq: '/articles/tag/crawl',
    'dI9_bClv': '/articles/tag/form-improvement',
    jiH2VE5i: '/articles/tag/water-phobia',
    C6ZELKAj: '/articles/tag/private-lesson',
    Atf6yTed: '/articles/tag/diet',
    '9BYOUyUa': '/articles/tag/school-exam',
};

/**
 * www付きの公開ホストかどうかを判定
 */
export function isWwwPublicHost(host: string): boolean {
    return host === 'www.swim-partners.com';
}

/**
 * 公開サイトとして振る舞うホストかどうかを判定
 */
export function isPublicSiteHost(host: string): boolean {
    if (process.env.FORCE_PUBLIC_SITE === 'true') {
        return true;
    }
    return host === 'swim-partners.com' || host === 'site.localhost';
}

/**
 * LINE専用チャットアプリとして振る舞うホストかどうかを判定
 */
export function isLineChatHost(host: string): boolean {
    return host === 'line.swim-partners.com' || host === 'line.localhost';
}

/**
 * 顧客マイページ専用ポータルとして振る舞うホストかどうかを判定
 */
export function isMemberPortalHost(host: string): boolean {
    return host === 'member.swim-partners.com' || host === 'member.localhost';
}

/**
 * 公開サイト専用のサブパスかどうかを判定
 */
export function isPublicSiteSubpath(pathname: string): boolean {
    return PUBLIC_SITE_SUBPATHS.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );
}

/**
 * 管理画面・会員専用パスかどうかを判定
 */
export function isManagerOnlyPath(pathname: string): boolean {
    return MANAGER_ONLY_PATHS.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    );
}

/** 商圏LPとキーワード競合する旧地域記事の301統合マップ */
export const AREA_ARTICLE_REDIRECT_MAP: Record<string, string> = {
    '/articles/personal-swim-hakkei_kanazawa': '/personal_swim/hakkei',
    '/articles/personal-swim-ichikawa': '/personal_swim/ichikawa',
    '/articles/personal-swim-urayasu': '/personal_swim/urayasu',
    '/articles/personal-swim-hachioji_machida': '/personal_swim/hachioji',
    '/articles/personal-swim-funabashi': '/personal_swim/funabashi',
    '/articles/personal-swim-shinagawa': '/personal_swim/shinagawa',
    '/articles/personal-swim-kawasaki_kosugi': '/personal_swim/kawasaki',
    '/articles/personal-swim-saitama_kawaguchi': '/personal_swim/saitama',
    '/articles/personal-swim-meguro_minato': '/personal_swim/meguro',
    '/articles/personal-swim-chiba_city': '/personal_swim/chiba',
    '/articles/personal-swim-yokohama': '/personal_swim/yokohama',
    '/articles/personal-swim-setagaya_shibuya': '/personal_swim/setagaya',
};

/**
 * Studio旧URLから新URLへの301リダイレクト先を解決する
 * 該当しない場合は null を返す
 */
export function resolveLegacyStudioRedirect(pathname: string): string | null {
    // 末尾スラッシュを除去して正規化（ルート '/' はそのまま）
    const normalized =
        pathname.length > 1 && pathname.endsWith('/')
            ? pathname.slice(0, -1)
            : pathname;

    // 0. 商圏LPと重複する旧地域記事は対応する商圏LPへ301統合
    if (AREA_ARTICLE_REDIRECT_MAP[normalized]) {
        return AREA_ARTICLE_REDIRECT_MAP[normalized];
    }

    // 1. 完全一致マッピング
    switch (normalized) {
        case '/QandA':
        case '/qanda':
            return '/faq';
        case '/search':
            return '/articles';
        case '/privacy-1':
            return '/legal/tokushoho';
        case '/rule':
            return '/terms';
        case '/personal_swim':
            return '/';
        case '/personal_swim/hachiouji':
            return '/personal_swim/hachioji';
        case '/aboutus':
            return '/';
        case '/posts':
            return '/articles';
        case '/category/interview':
            return '/articles/category/casestudy';
        default:
            break;
    }

    // 2. 記事詳細 (/zUHb45xV/:slug -> /articles/:slug)
    if (normalized.startsWith('/zUHb45xV/')) {
        const slug = normalized.slice('/zUHb45xV/'.length);
        return slug ? `/articles/${slug}` : '/articles';
    }

    // 3. お客様の声 (/zUHb45xV-1/:slug -> /voices/:slug)
    if (normalized.startsWith('/zUHb45xV-1/')) {
        const slug = normalized.slice('/zUHb45xV-1/'.length);
        return slug ? `/voices/${slug}` : '/voices';
    }

    // 4. カテゴリ (/IDUH9gH2/:slug)
    if (normalized.startsWith('/IDUH9gH2/')) {
        const slug = normalized.slice('/IDUH9gH2/'.length);
        if (!slug) return '/articles';
        return LEGACY_CATEGORY_MAP[slug] ?? `/articles/category/${slug}`;
    }

    // 5. タグ (/IDUH9gH2-1/:slug)
    if (normalized.startsWith('/IDUH9gH2-1/')) {
        const slug = normalized.slice('/IDUH9gH2-1/'.length);
        if (!slug) return '/articles';
        return LEGACY_TAG_MAP[slug] ?? `/articles/tag/${slug}`;
    }

    // 6. 旧ブログパス (/posts/:slug -> /articles/:slug)
    if (normalized.startsWith('/posts/')) {
        const slug = normalized.slice('/posts/'.length);
        return slug ? `/articles/${slug}` : '/articles';
    }

    return null;
}

type NextConfigRouteHas =
    | { type: 'header' | 'cookie' | 'query'; key: string; value?: string }
    | { type: 'host'; key?: undefined; value: string };

export interface NextConfigRedirectRule {
    source: string;
    destination: string;
    permanent: boolean;
    has?: NextConfigRouteHas[];
    missing?: NextConfigRouteHas[];
}

export interface NextConfigRewriteRule {
    source: string;
    destination: string;
    has?: NextConfigRouteHas[];
    missing?: NextConfigRouteHas[];
}

const PUBLIC_SITE_HOSTS = ['swim-partners.com', 'site.localhost'] as const;

/**
 * next.config.ts の redirects() 用に Edge Routing で処理する
 * www正規化・地域記事統合・Studio旧URL 301リダイレクト配列を生成する
 */
export function buildNextConfigLegacyRedirects(): NextConfigRedirectRule[] {
    const forcePublicSite = process.env.FORCE_PUBLIC_SITE === 'true';
    const rules: NextConfigRedirectRule[] = [];

    // 1. www付き公開ドメインをルートドメインへ301正規化
    rules.push({
        source: '/:path*',
        destination: 'https://swim-partners.com/:path*',
        permanent: true,
        has: [{ type: 'host', value: 'www.swim-partners.com' }],
    });

    // 2. 商圏LPと重複する旧地域記事の301統合
    for (const [oldPath, newPath] of Object.entries(AREA_ARTICLE_REDIRECT_MAP)) {
        rules.push({
            source: oldPath,
            destination: newPath,
            permanent: true,
        });
    }

    // 3. 完全一致のStudio旧URLリダイレクト
    const exactRedirects: Array<[string, string]> = [
        ['/QandA', '/faq'],
        ['/qanda', '/faq'],
        ['/search', '/articles'],
        ['/privacy-1', '/legal/tokushoho'],
        ['/rule', '/terms'],
        ['/personal_swim/hachiouji', '/personal_swim/hachioji'],
        ['/posts', '/articles'],
        ['/category/interview', '/articles/category/casestudy'],
    ];
    for (const [source, destination] of exactRedirects) {
        rules.push({ source, destination, permanent: true });
    }

    // 4. ホスト別にトップ遷移先が変わる旧URL (/personal_swim, /aboutus)
    for (const source of ['/personal_swim', '/aboutus']) {
        if (forcePublicSite) {
            rules.push({ source, destination: '/', permanent: true });
        } else {
            for (const host of PUBLIC_SITE_HOSTS) {
                rules.push({
                    source,
                    destination: '/',
                    permanent: true,
                    has: [{ type: 'host', value: host }],
                });
            }
            rules.push({
                source,
                destination: '/site',
                permanent: true,
                missing: PUBLIC_SITE_HOSTS.map((host) => ({ type: 'host', value: host })),
            });
        }
    }

    // 5. 記事詳細・お客様の声の旧プレフィックス
    rules.push(
        { source: '/zUHb45xV', destination: '/articles', permanent: true },
        { source: '/zUHb45xV/:slug+', destination: '/articles/:slug+', permanent: true },
        { source: '/zUHb45xV-1', destination: '/voices', permanent: true },
        { source: '/zUHb45xV-1/:slug+', destination: '/voices/:slug+', permanent: true }
    );

    // 6. 旧カテゴリ（個別マッピングを先に評価）
    for (const [key, destination] of Object.entries(LEGACY_CATEGORY_MAP)) {
        rules.push({
            source: `/IDUH9gH2/${key}`,
            destination,
            permanent: true,
        });
    }
    rules.push(
        { source: '/IDUH9gH2', destination: '/articles', permanent: true },
        { source: '/IDUH9gH2/:slug+', destination: '/articles/category/:slug+', permanent: true }
    );

    // 7. 旧タグ（個別マッピングを先に評価）
    for (const [key, destination] of Object.entries(LEGACY_TAG_MAP)) {
        rules.push({
            source: `/IDUH9gH2-1/${key}`,
            destination,
            permanent: true,
        });
    }
    rules.push(
        { source: '/IDUH9gH2-1', destination: '/articles', permanent: true },
        { source: '/IDUH9gH2-1/:slug+', destination: '/articles/tag/:slug+', permanent: true }
    );

    // 8. 旧ブログ記事パス
    rules.push({
        source: '/posts/:slug+',
        destination: '/articles/:slug+',
        permanent: true,
    });

    return rules;
}

/**
 * next.config.ts の rewrites().beforeFiles 用に
 * 公開サイト向け /site/* リライト配列を生成する
 */
export function buildNextConfigSiteRewrites(): NextConfigRewriteRule[] {
    const forcePublicSite = process.env.FORCE_PUBLIC_SITE === 'true';
    const rules: NextConfigRewriteRule[] = [];

    // 1. 公開ホスト限定のルート・法務ページリライト
    const hostScopedMappings: Array<[string, string]> = [
        ['/', '/site'],
        ['/privacy', '/site/privacy'],
        ['/terms', '/site/terms'],
    ];
    if (forcePublicSite) {
        for (const [source, destination] of hostScopedMappings) {
            rules.push({ source, destination });
        }
    } else {
        for (const host of PUBLIC_SITE_HOSTS) {
            for (const [source, destination] of hostScopedMappings) {
                rules.push({
                    source,
                    destination,
                    has: [{ type: 'host', value: host }],
                });
            }
        }
    }

    // 2. 全ホスト共通の公開サブパスリライト
    for (const subpath of PUBLIC_SITE_SUBPATHS) {
        rules.push(
            {
                source: subpath,
                destination: `/site${subpath}`,
            },
            {
                source: `${subpath}/:path*`,
                destination: `/site${subpath}/:path*`,
            }
        );
    }

    return rules;
}
