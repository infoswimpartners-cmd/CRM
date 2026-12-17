import type { MetadataRoute } from 'next';
import { SITE_CONFIG } from '@/lib/site/site-data';

/**
 * 検索エンジンクローラー向け robots.txt
 * 公開サイトはクロール許可し、管理画面・会員ポータル・内部リライトプレフィックス(/site)を除外
 */
export default function robots(): MetadataRoute.Robots {
    return {
        rules: [
            {
                userAgent: '*',
                allow: '/',
                disallow: [
                    '/admin',
                    '/coach',
                    '/member',
                    '/api',
                    '/go',
                    '/login',
                    '/auth',
                    '/site',
                ],
            },
        ],
        sitemap: `${SITE_CONFIG.siteUrl}/sitemap.xml`,
    };
}
