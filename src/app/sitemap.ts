import { MetadataRoute } from 'next';
import { AREA_SEO_AUDIT_DATA } from '@/lib/area-seo-audit';
import { getPublishedCaseStudies } from '@/lib/aio-case-studies';
import { getAllArticleSlugs, getPublishedVoices } from '@/lib/site/cms';
import { ARTICLE_CATEGORIES, SITE_CONFIG } from '@/lib/site/site-data';

/**
 * Googleクローラー向け動的サイトマップ (/sitemap.xml)
 * 公開サイト・主要商圏LP・CMS公開記事・お客様の声を自動出力
 */
export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const baseUrl = SITE_CONFIG.siteUrl;
    const now = new Date();

    // 1. コア公開ページ
    const staticPaths: { path: string; priority: number; changeFrequency: 'daily' | 'weekly' | 'monthly' }[] = [
        { path: '/', priority: 1.0, changeFrequency: 'daily' },
        { path: '/english-swim', priority: 0.9, changeFrequency: 'weekly' },
        { path: '/course-price', priority: 0.9, changeFrequency: 'weekly' },
        { path: '/swimmingcoach', priority: 0.85, changeFrequency: 'weekly' },
        { path: '/faq', priority: 0.8, changeFrequency: 'weekly' },
        { path: '/articles', priority: 0.9, changeFrequency: 'daily' },
        { path: '/voices', priority: 0.8, changeFrequency: 'weekly' },
        { path: '/corporate', priority: 0.8, changeFrequency: 'monthly' },
        { path: '/hiring', priority: 0.75, changeFrequency: 'monthly' },
        { path: '/adult/tokyo-minato-shibuya-shinagawa-meguro', priority: 0.85, changeFrequency: 'weekly' },
        { path: '/privacy', priority: 0.3, changeFrequency: 'monthly' },
        { path: '/terms', priority: 0.3, changeFrequency: 'monthly' },
        { path: '/legal/tokushoho', priority: 0.3, changeFrequency: 'monthly' },
    ];

    const staticRoutes: MetadataRoute.Sitemap = staticPaths.map((item) => ({
        url: item.path === '/' ? `${baseUrl}/` : `${baseUrl}${item.path}`,
        lastModified: now,
        changeFrequency: item.changeFrequency,
        priority: item.priority,
    }));

    // 2. 商圏エリアLP (/personal_swim/[slug])
    const areaRoutes: MetadataRoute.Sitemap = AREA_SEO_AUDIT_DATA.map((area) => ({
        url: `${baseUrl}/personal_swim/${area.slug}`,
        lastModified: now,
        changeFrequency: 'weekly',
        priority: 0.85,
    }));

    // 3. 記事カテゴリ
    const categoryRoutes: MetadataRoute.Sitemap = ARTICLE_CATEGORIES.map((cat) => ({
        url: `${baseUrl}/articles/category/${cat.slug}`,
        lastModified: now,
        changeFrequency: 'weekly',
        priority: 0.65,
    }));

    // 4. CMS公開済み記事 (/articles/[slug])
    const articles = await getAllArticleSlugs();
    const articleRoutes: MetadataRoute.Sitemap = articles.map((art) => ({
        url: `${baseUrl}/articles/${art.slug}`,
        lastModified: new Date(art.publishedAt),
        changeFrequency: 'weekly',
        priority: 0.75,
    }));

    // 5. お客様の声 (/voices/[slug])
    const voices = await getPublishedVoices();
    const voiceRoutes: MetadataRoute.Sitemap = voices.map((v) => ({
        url: `${baseUrl}/voices/${v.slug}`,
        lastModified: now,
        changeFrequency: 'monthly',
        priority: 0.7,
    }));

    // 6. 公開済みAIO指導事例 (/cases, /cases/[slug]) — 1件以上公開されている場合のみ出力
    const caseStudies = await getPublishedCaseStudies({ limit: 500 });
    const caseRoutes: MetadataRoute.Sitemap =
        caseStudies.length > 0
            ? [
                  {
                      url: `${baseUrl}/cases`,
                      lastModified: now,
                      changeFrequency: 'weekly',
                      priority: 0.85,
                  },
                  ...caseStudies.map((c) => ({
                      url: `${baseUrl}/cases/${c.slug}`,
                      lastModified: new Date(c.updated_at || c.published_at || c.created_at),
                      changeFrequency: 'monthly' as const,
                      priority: 0.8,
                  })),
              ]
            : [];

    return [
        ...staticRoutes,
        ...areaRoutes,
        ...categoryRoutes,
        ...articleRoutes,
        ...voiceRoutes,
        ...caseRoutes,
    ];
}
