import { MetadataRoute } from 'next';
import { AREA_SEO_AUDIT_DATA } from '@/lib/area-seo-audit';
import { getPublishedCaseStudies } from '@/lib/aio-case-studies';

export const revalidate = 3600;

/**
 * Googleクローラー向け動的サイトマップ (/sitemap.xml)
 * 主要商圏LPおよび公開済みAIO指導事例URLをGoogleに自動通知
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
        {
            url: `${baseUrl}/cases`,
            lastModified: new Date(),
            changeFrequency: 'daily',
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

    // 3. 公開済みAIO指導事例 (/cases/[slug])
    const publishedCases = await getPublishedCaseStudies({ limit: 500 });
    const caseRoutes: MetadataRoute.Sitemap = publishedCases.map((item) => ({
        url: `${baseUrl}/cases/${item.slug}`,
        lastModified: new Date(item.updated_at || item.published_at || item.created_at),
        changeFrequency: 'weekly',
        priority: 0.8,
    }));

    return [...staticRoutes, ...areaRoutes, ...caseRoutes];
}
