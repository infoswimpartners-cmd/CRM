import { MetadataRoute } from 'next';
import { AREA_SEO_AUDIT_DATA } from '@/lib/area-seo-audit';

export const revalidate = 3600;

/**
 * Googleクローラー向け動的サイトマップ (/sitemap.xml)
 * 主要商圏LPを通知（指導事例記事はSTUDIO公式サイトへ一本化するため除外）
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://swim-partners.com').trim().replace(/\/$/, '');

    // 1. 静的・主要ページ
    const staticRoutes: MetadataRoute.Sitemap = [
        {
            url: baseUrl,
            lastModified: new Date(),
            changeFrequency: 'daily',
            priority: 1.0,
        },
        {
            url: `${baseUrl}/trial`,
            lastModified: new Date(),
            changeFrequency: 'weekly',
            priority: 0.9,
        },
    ];

    // 2. 商圏エリアLP (/personal_swim/[area])
    const areaRoutes: MetadataRoute.Sitemap = AREA_SEO_AUDIT_DATA.map((area) => ({
        url: `${baseUrl}/personal_swim/${area.slug}`,
        lastModified: new Date(),
        changeFrequency: 'weekly',
        priority: 0.8,
    }));

    return [...staticRoutes, ...areaRoutes];
}
