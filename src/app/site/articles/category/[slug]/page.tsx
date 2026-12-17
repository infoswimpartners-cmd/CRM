import type { Metadata } from 'next';
import { getCategoryLabel, getPublishedArticles } from '@/lib/site/cms';
import { ARTICLE_CATEGORIES, SITE_CONFIG } from '@/lib/site/site-data';
import { ArticleListView } from '@/components/site/ArticleListView';
import { CtaSection } from '@/components/site/CtaSection';
import { EnrollmentStepsSection } from '@/components/site/SiteMotion';

export const revalidate = 300;

interface PageProps {
    params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
    return ARTICLE_CATEGORIES.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    const label = getCategoryLabel(slug);
    return {
        title: `${label}の記事一覧`,
        description: `Swim Partnersの「${label}」に関するお役立ち記事・指導コラム一覧です。`,
        alternates: {
            canonical: `${SITE_CONFIG.siteUrl}/articles/category/${slug}`,
        },
    };
}

export default async function ArticlesByCategoryPage({ params }: PageProps) {
    const { slug } = await params;
    const articles = await getPublishedArticles({ category: slug });
    const label = getCategoryLabel(slug);

    return (
        <>
            <ArticleListView
                articles={articles}
                heading={`${label}の記事一覧`}
                subheading={`「${label}」カテゴリーの水泳個人指導コラム・事例をまとめています。`}
                activeCategory={slug}
            />
            <EnrollmentStepsSection variant="white" />
            <CtaSection pagePath={`/articles/category/${slug}`} />
        </>
    );
}
