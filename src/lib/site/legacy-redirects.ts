/**
 * 公開サイト（swim-partners.com）のマルチドメイン判定および
 * Studio旧URLからの301リダイレクト解決ロジック
 */

/** 公開サイトのサブパス一覧（プレビュー時や管理ドメインアクセス時にも /site 配下へリライトする） */
const PUBLIC_SITE_SUBPATHS = [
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
const MANAGER_ONLY_PATHS = [
    '/admin',
    '/coach',
    '/member',
    '/login',
    '/auth',
] as const;

/** Studioの旧カテゴリIDから新カテゴリスラッグへのマッピング */
const LEGACY_CATEGORY_MAP: Record<string, string> = {
    blog: '/articles/category/blog',
    news: '/articles/category/news',
    casestudy: '/articles/category/casestudy',
    JPVZcAaK: '/articles/category/guide',
    FGc6bsyW: '/voices',
};

/** Studioの旧タグIDから新タグスラッグへのマッピング */
const LEGACY_TAG_MAP: Record<string, string> = {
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
const AREA_ARTICLE_REDIRECT_MAP: Record<string, string> = {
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
        case '/price':
        case '/plan':
            return '/course-price';
        case '/area':
            return '/';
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
