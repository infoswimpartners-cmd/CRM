import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, Calendar, MapPin, User } from 'lucide-react';
import {
    getAllArticleSlugs,
    getArticleBySlug,
    getPublishedArticles,
    getTagLabel,
} from '@/lib/site/cms';
import { PRICING_DATA, SITE_CONFIG, buildLineCtaHref } from '@/lib/site/site-data';
import { FaqAccordion } from '@/components/site/FaqAccordion';
import { CtaSection } from '@/components/site/CtaSection';
import { EnrollmentStepsSection, LineIcon } from '@/components/site/SiteMotion';

export const revalidate = 300;

interface PageProps {
    params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
    const slugs = await getAllArticleSlugs();
    return slugs.map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    const article = await getArticleBySlug(slug);
    if (!article) {
        return { title: '記事が見つかりません' };
    }
    // layout.tsx の title.template（「%s｜スイムパートナーズ」）と重複しないよう末尾ブランド名を除去
    const cleanTitle = article.title
        .replace(/\s*[｜|]\s*(?:スイムパートナーズ|Swim Partners(?:（スイムパートナーズ）)?)\s*$/i, '')
        .trim();
    return {
        title: cleanTitle,
        description: article.metaDescription,
        alternates: {
            canonical: `${SITE_CONFIG.siteUrl}/articles/${article.slug}`,
        },
        openGraph: {
            type: 'article',
            title: cleanTitle,
            description: article.metaDescription,
            url: `${SITE_CONFIG.siteUrl}/articles/${article.slug}`,
            publishedTime: article.publishedAt,
            images: article.thumbnailUrl ? [{ url: article.thumbnailUrl }] : undefined,
        },
    };
}

export default async function ArticleDetailPage({ params }: PageProps) {
    const { slug } = await params;
    const article = await getArticleBySlug(slug);
    if (!article) {
        notFound();
    }

    const allArticles = await getPublishedArticles({ limit: 8 });
    const relatedArticles = allArticles
        .filter((a) => a.slug !== article.slug)
        .slice(0, 3);

    const isEnglishSwimRelatedArticle = article.tags.some((t) =>
        ['english-swim', 'elementary', 'junior', 'beginner', 'water-phobia'].includes(t)
    );
    const isEnglishSwimDedicatedArticle = article.tags.includes('english-swim');
    const isAdultRelatedArticle = article.tags.includes('adult');
    const articleInlineLineHref = buildLineCtaHref({
        type: 'inquiry',
        pos: 'article_inline',
        page: `/articles/${article.slug}`,
    });
    const quickAreaLinks = [
        { label: '東京都内全域', href: '/personal_swim/tokyo' },
        { label: '中央（勝どき・日本橋）', href: '/personal_swim/chuo' },
        { label: '江東（豊洲・有明）', href: '/personal_swim/koto' },
        { label: '港', href: '/personal_swim/minato' },
        { label: '目黒', href: '/personal_swim/meguro' },
        { label: '品川', href: '/personal_swim/shinagawa' },
        { label: '世田谷', href: '/personal_swim/setagaya' },
        { label: '千葉', href: '/personal_swim/chiba' },
        { label: '横浜', href: '/personal_swim/yokohama' },
        { label: '川崎', href: '/personal_swim/kawasaki' },
        { label: '大阪', href: '/personal_swim/osaka' },
    ];

    const articleJsonLd: Record<string, any> = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Article',
                headline: article.title,
                description: article.metaDescription,
                datePublished: article.publishedAt,
                image: article.thumbnailUrl.startsWith('http')
                    ? article.thumbnailUrl
                    : `${SITE_CONFIG.siteUrl}${article.thumbnailUrl}`,
                author: {
                    '@type': 'Organization',
                    name: article.authorName,
                },
                publisher: {
                    '@type': 'Organization',
                    name: 'Swim Partners（スイムパートナーズ）',
                    url: SITE_CONFIG.siteUrl,
                },
                mainEntityOfPage: `${SITE_CONFIG.siteUrl}/articles/${article.slug}`,
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    {
                        '@type': 'ListItem',
                        position: 1,
                        name: 'ホーム',
                        item: `${SITE_CONFIG.siteUrl}/`,
                    },
                    {
                        '@type': 'ListItem',
                        position: 2,
                        name: 'お役立ち記事',
                        item: `${SITE_CONFIG.siteUrl}/articles`,
                    },
                    {
                        '@type': 'ListItem',
                        position: 3,
                        name: article.categoryLabel,
                        item: `${SITE_CONFIG.siteUrl}/articles/category/${article.categorySlug}`,
                    },
                    {
                        '@type': 'ListItem',
                        position: 4,
                        name: article.title,
                        item: `${SITE_CONFIG.siteUrl}/articles/${article.slug}`,
                    },
                ],
            },
        ],
    };

    if (article.faqItems.length > 0) {
        articleJsonLd['@graph'].push({
            '@type': 'FAQPage',
            mainEntity: article.faqItems.map((item) => ({
                '@type': 'Question',
                name: item.question,
                acceptedAnswer: {
                    '@type': 'Answer',
                    text: item.answer,
                },
            })),
        });
    }

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
            />

            <article className="bg-transparent">
                <header className="bg-white/60 backdrop-blur-[2px] border-b border-[#CBE6F0]/80 py-12 sm:py-16">
                    <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-5">
                        <nav aria-label="パンくずリスト" className="text-xs text-[#475569] flex flex-wrap items-center gap-1.5">
                            <Link href="/" className="hover:text-[#0E4D64]">
                                ホーム
                            </Link>
                            <span>/</span>
                            <Link href="/articles" className="hover:text-[#0E4D64]">
                                お役立ち記事
                            </Link>
                            <span>/</span>
                            <Link
                                href={`/articles/category/${article.categorySlug}`}
                                className="hover:text-[#0E4D64]"
                            >
                                {article.categoryLabel}
                            </Link>
                        </nav>

                        <div className="flex flex-wrap items-center gap-3 pt-1">
                            <Link
                                href={`/articles/category/${article.categorySlug}`}
                                className="px-3 py-1 rounded-full bg-[#E6F4F9] border border-[#CBE6F0] text-[#0E4D64] text-xs font-bold"
                            >
                                {article.categoryLabel}
                            </Link>
                            <span className="inline-flex items-center gap-1 text-xs text-[#475569]">
                                <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <time dateTime={article.publishedAt} className="sp-num">
                                    {new Date(article.publishedAt).toLocaleDateString('ja-JP')}
                                </time>
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs text-[#475569]">
                                <User className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>{article.authorName}</span>
                            </span>
                        </div>

                        <h1 className="text-2xl sm:text-4xl font-bold text-[#2D3748]">
                            {article.title}
                        </h1>

                        {article.metaDescription && (
                            <p className="sp-body text-[#475569]">
                                {article.metaDescription}
                            </p>
                        )}

                        {article.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                                {article.tags.map((tagSlug) => (
                                    <Link
                                        key={tagSlug}
                                        href={`/articles/tag/${tagSlug}`}
                                        className="inline-flex items-center min-h-[36px] px-3 py-1.5 rounded-full bg-white/94 border border-[#D6EAF2] hover:border-[#0E4D64] hover:text-[#0E4D64] text-xs text-[#475569] transition-colors"
                                    >
                                        #{getTagLabel(tagSlug)}
                                    </Link>
                                ))}
                            </div>
                        )}
                    </div>
                </header>

                <div className="bg-white/50">
                    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-10">
                        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-[#D6EAF2] bg-[#F4FAFC]">
                            <Image
                                src={article.thumbnailUrl}
                                alt={article.title}
                                fill
                                priority
                                sizes="(max-width: 768px) 100vw, 768px"
                                className="object-cover"
                            />
                        </div>

                        <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-9">
                            <div
                                className="prose prose-slate max-w-none prose-headings:font-bold prose-headings:text-[#2D3748] prose-h2:text-xl sm:prose-h2:text-2xl prose-h2:mt-10 prose-h2:mb-4 prose-h2:pb-2 prose-h2:border-b prose-h2:border-[#D6EAF2] prose-h3:text-lg prose-h3:mt-6 prose-h3:mb-2 prose-p:text-[15px] sm:prose-p:text-[16px] prose-p:text-[#475569] prose-p:leading-[1.85] prose-li:text-[15px] sm:prose-li:text-[16px] prose-li:text-[#475569] prose-strong:text-[#2D3748]"
                                dangerouslySetInnerHTML={{ __html: article.contentHtml }}
                            />
                        </div>

                        {/* 記事読了後のエリア別マンツーマン体験・LINE相談導線カード */}
                        <section className="rounded-2xl border border-[#CBE6F0] bg-[#F4FAFC]/95 p-5 sm:p-7 space-y-4">
                            <div className="space-y-1.5">
                                <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0E4D64] tracking-wider uppercase">
                                    <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span>エリア別 マンツーマン体験レッスン</span>
                                </p>
                                <h2 className="text-lg sm:text-xl font-bold text-[#2D3748]">
                                    お近くのプールで1対1の体験レッスン
                                </h2>
                                <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                                    東京・神奈川・千葉・埼玉・大阪の公営・共用プールに出張対応しています。入会金0円・初回体験60分
                                    <span className="sp-num font-bold text-[#0E4D64] mx-1">
                                        ¥{PRICING_DATA.trial.price.toLocaleString()}
                                    </span>
                                    で、現在の課題をプロコーチが診断します。
                                </p>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                                {quickAreaLinks.map((area) => (
                                    <Link
                                        key={area.href}
                                        href={area.href}
                                        className="inline-flex items-center px-3 py-1.5 rounded-full bg-white border border-[#D6EAF2] hover:border-[#0E4D64] hover:text-[#0E4D64] text-xs font-medium text-[#2D3748] transition-colors whitespace-nowrap"
                                    >
                                        {area.label}
                                    </Link>
                                ))}
                            </div>

                            {isAdultRelatedArticle && (
                                <Link
                                    href="/adult/tokyo-minato-shibuya-shinagawa-meguro"
                                    className="group flex items-center justify-between gap-3 rounded-xl border border-[#CBE6F0] bg-white px-4 py-3 hover:border-[#0E4D64] transition-colors"
                                >
                                    <span className="text-xs sm:text-sm font-bold text-[#0E4D64] group-hover:text-[#2D3748] transition-colors">
                                        大人向けマンツーマン水泳の詳細を見る
                                    </span>
                                    <ArrowRight className="w-4 h-4 shrink-0 text-[#0E4D64] group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                                </Link>
                            )}

                            <div className="grid grid-cols-1 sm:flex sm:flex-row items-stretch sm:items-center gap-2.5 pt-1 w-full sm:w-auto">
                                <Link
                                    href={`/trial?pos=article_inline&from=${encodeURIComponent(article.slug)}`}
                                    className="w-full sm:w-auto px-5 py-3 rounded-full bg-[#0E4D64] hover:bg-[#093647] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                                >
                                    <span className="sp-num">
                                        体験レッスンを予約する（¥{PRICING_DATA.trial.price.toLocaleString()}）
                                    </span>
                                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                                </Link>
                                <a
                                    href={articleInlineLineHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-full sm:w-auto px-5 py-3 rounded-full bg-[#06C755] hover:bg-[#05b34c] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                                >
                                    <LineIcon className="w-4 h-4 shrink-0" />
                                    <span>LINEで無料相談する</span>
                                </a>
                            </div>
                        </section>

                        {isEnglishSwimRelatedArticle && (
                            <Link
                                href="/english-swim"
                                className="group block rounded-2xl border border-[#CBE6F0] bg-[#E6F4F9]/85 p-5 sm:p-6 hover:border-[#0E4D64] transition-colors"
                            >
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="space-y-1">
                                        <p className="text-[11px] font-bold text-[#0E4D64]">
                                            NEW・モニター体験受付中｜東京都内全域＆横浜エリア出張
                                        </p>
                                        <p className="text-sm sm:text-base font-bold text-[#2D3748] group-hover:text-[#0E4D64] transition-colors">
                                            子ども初心者向け「英語 × マンツーマン水泳」コース
                                        </p>
                                        <p className="sp-num text-xs text-[#475569] leading-relaxed">
                                            専任講師のオールイングリッシュ1対1指導。モニター体験 8,000円・入会金0円・保護者窓口は日本語対応。
                                        </p>
                                    </div>
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0E4D64] shrink-0 whitespace-nowrap">
                                        <span>LP・料金を見る</span>
                                        <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200" aria-hidden="true" />
                                    </span>
                                </div>
                            </Link>
                        )}

                        {article.faqItems.length > 0 && (
                            <section className="space-y-4 pt-6 border-t border-[#D6EAF2]">
                                <h2 className="text-xl font-bold text-[#2D3748]">
                                    この記事に関連するよくあるご質問
                                </h2>
                                <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] px-4 sm:px-6">
                                    <FaqAccordion items={article.faqItems} idPrefix={`art-${article.slug}`} />
                                </div>
                            </section>
                        )}

                        <div className="pt-4 border-t border-[#D6EAF2]">
                            <Link
                                href="/articles"
                                className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0E4D64] hover:text-[#2D3748]"
                            >
                                <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>お役立ち記事一覧へ戻る</span>
                            </Link>
                        </div>
                    </div>
                </div>
            </article>

            {relatedArticles.length > 0 && (
                <section className="py-16 bg-transparent border-t border-[#CBE6F0]/80">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
                        <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                            あわせて読みたい記事
                        </h2>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            {relatedArticles.map((rel) => (
                                <Link
                                    key={rel.slug}
                                    href={`/articles/${rel.slug}`}
                                    className="group bg-white/94 rounded-2xl border border-[#D6EAF2] overflow-hidden hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col justify-between"
                                >
                                    <div>
                                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F4FAFC] border-b border-[#D6EAF2]">
                                            <Image
                                                src={rel.thumbnailUrl}
                                                alt={rel.title}
                                                fill
                                                sizes="(max-width: 768px) 100vw, 33vw"
                                                className="object-cover group-hover:scale-[1.03] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                            />
                                        </div>
                                        <div className="p-4 space-y-1.5">
                                            <span className="text-[11px] font-bold text-[#0E4D64]">
                                                {rel.categoryLabel}
                                            </span>
                                            <h3 className="text-sm sm:text-base font-bold text-[#2D3748] group-hover:text-[#0E4D64] line-clamp-2">
                                                {rel.title}
                                            </h3>
                                        </div>
                                    </div>
                                    <div className="px-4 pb-4">
                                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0E4D64]">
                                            <span>記事を読む</span>
                                            <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200" aria-hidden="true" />
                                        </span>
                                    </div>
                                </Link>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            <EnrollmentStepsSection variant="white" />

            <CtaSection
                pagePath={`/articles/${article.slug}`}
                trialHref={
                    isEnglishSwimDedicatedArticle
                        ? '/trial?course=english_swim&pos=article_bottom'
                        : '/trial'
                }
            />
        </>
    );
}
