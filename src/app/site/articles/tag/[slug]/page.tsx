import type { Metadata } from 'next';
import { getPublishedArticles, getTagLabel } from '@/lib/site/cms';
import { ARTICLE_TAGS, SITE_CONFIG } from '@/lib/site/site-data';
import { ArticleListView } from '@/components/site/ArticleListView';
import { CtaSection } from '@/components/site/CtaSection';
import { EnrollmentStepsSection } from '@/components/site/SiteMotion';

export const revalidate = 300;

interface PageProps {
    params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
    return ARTICLE_TAGS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    const label = getTagLabel(slug);
    return {
        title: `#${label} の記事一覧`,
        description: `Swim Partnersの「#${label}」タグが付いた水泳上達記事・アドバイス一覧です。`,
        alternates: {
            canonical: `${SITE_CONFIG.siteUrl}/articles/tag/${slug}`,
        },
    };
}

export default async function ArticlesByTagPage({ params }: PageProps) {
    const { slug } = await params;
    const articles = await getPublishedArticles({ tag: slug });
    const label = getTagLabel(slug);

    return (
        <>
            <ArticleListView
                articles={articles}
                heading={`#${label} の記事一覧`}
                subheading={`「#${label}」に関連するマンツーマン指導のコツ・事例を掲載しています。`}
                activeTag={slug}
            />
            <EnrollmentStepsSection variant="white" />
            <CtaSection pagePath={`/articles/tag/${slug}`} />
        </>
    );
}
