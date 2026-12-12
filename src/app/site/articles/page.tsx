import type { Metadata } from 'next';
import { getPublishedArticles } from '@/lib/site/cms';
import { SITE_CONFIG } from '@/lib/site/site-data';
import { ArticleListView } from '@/components/site/ArticleListView';
import { CtaSection } from '@/components/site/CtaSection';
import { EnrollmentStepsSection } from '@/components/site/SiteMotion';

export const revalidate = 300;

export const metadata: Metadata = {
    title: 'お役立ち記事・水泳上達コラム',
    description:
        'お子様の進級テスト対策・水恐怖症克服から、大人のクロール・平泳ぎフォーム改善、公営プール活用法まで、プロの水泳コーチが解説するお役立ち記事一覧です。',
    alternates: {
        canonical: `${SITE_CONFIG.siteUrl}/articles`,
    },
};

export default async function ArticlesIndexPage() {
    const articles = await getPublishedArticles();

    return (
        <>
            <ArticleListView
                articles={articles}
                heading="お役立ち記事・水泳上達コラム"
                subheading="マンツーマン指導の現場から、進級テスト合格・25m完泳・大人の泳ぎ直しに役立つ実践的なノウハウをお届けします。"
            />
            <EnrollmentStepsSection variant="white" />
            <CtaSection pagePath="/articles" />
        </>
    );
}
