import type { MetadataRoute } from 'next';
import { SITE_CONFIG } from '@/lib/site/site-data';

/**
 * 検索エンジンおよびAI検索クローラー向け robots.txt
 * 公開サイトはクロール許可し、管理画面・会員ポータル・内部リライトプレフィックス(/site)を除外
 */
export default function robots(): MetadataRoute.Robots {
    const disallowPaths = [
        '/admin',
        '/coach',
        '/member',
        '/api',
        '/go',
        '/login',
        '/auth',
        '/site',
    ];

    return {
        rules: [
            {
                userAgent: '*',
                allow: '/',
                disallow: disallowPaths,
            },
            {
                userAgent: [
                    'OAI-SearchBot',
                    'ChatGPT-User',
                    'GPTBot',
                    'PerplexityBot',
                    'ClaudeBot',
                    'Claude-Web',
                    'Google-Extended',
                ],
                allow: '/',
                disallow: disallowPaths,
            },
        ],
        sitemap: `${SITE_CONFIG.siteUrl}/sitemap.xml`,
    };
}
