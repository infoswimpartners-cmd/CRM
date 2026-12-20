import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, Calendar, Clock, MapPin, User } from 'lucide-react';
import {
    getAllArticleSlugs,
    getArticleBySlug,
    getPublishedArticles,
    getTagLabel,
} from '@/lib/site/cms';
import { selectRelatedArticles } from '@/lib/site/related-articles';
import { PRICING_DATA, SITE_CONFIG, buildLineCtaHref } from '@/lib/site/site-data';
import { prepareArticleForReading, splitArticleHtmlForMidCta } from '@/lib/site/article-html';
import { ArticleToc } from '@/components/site/ArticleToc';
import { ArticleTrialCtaBlock } from '@/components/site/ArticleTrialCtaBlock';
import { ReadingProgressBar } from '@/components/site/ReadingProgressBar';
import { FaqAccordion } from '@/components/site/FaqAccordion';
import { CtaSection } from '@/components/site/CtaSection';
import { EnrollmentStepsSection } from '@/components/site/SiteMotion';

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

    // 全公開記事（5分キャッシュ済み）から読者層・タグ・トピック関連度順かつサムネイル重複回避で3件を選出
    const allArticles = await getPublishedArticles();
    const relatedArticles = selectRelatedArticles(article, allArticles, 3);

    const isEnglishSwimDedicatedArticle = article.tags.includes('english-swim');
    const isAdultRelatedArticle = article.tags.includes('adult');
    const isEnglishSwimRelatedArticle =
        isEnglishSwimDedicatedArticle ||
        (!isAdultRelatedArticle &&
            article.tags.some((t) =>
                ['elementary', 'junior', 'beginner', 'water-phobia'].includes(t)
            ));
    // 記事本文を読みやすく整形（静的目次・重複FAQ除去、H2へのid付与、tableラップ、読了時間算出）
    const prepared = prepareArticleForReading(article.contentHtml, {
        hasStructuredFaq: article.faqItems.length > 0,
    });
    const { firstHalfHtml, secondHalfHtml } = splitArticleHtmlForMidCta(prepared.html);
    // 本文内に既存の中盤CTA（pos=article_mid）がある場合は自動挿入を抑止して二重表示を防ぐ
    const showAutoMidCta = Boolean(secondHalfHtml && !prepared.hasInlineMidCta);
    const articleTrialPrice = isEnglishSwimDedicatedArticle ? 8000 : PRICING_DATA.trial.price;
    const articleMidTrialHref = isEnglishSwimDedicatedArticle
        ? `/trial?course=english_swim&pos=article_mid_trial&from=${encodeURIComponent(article.slug)}`
        : `/trial?pos=article_mid_trial&from=${encodeURIComponent(article.slug)}`;
    const articleEndTrialHref = isEnglishSwimDedicatedArticle
        ? `/trial?course=english_swim&pos=article_end_trial&from=${encodeURIComponent(article.slug)}`
        : `/trial?pos=article_inline&from=${encodeURIComponent(article.slug)}`;
    const articleEndLineHref = buildLineCtaHref({
        type: 'inquiry',
        pos: 'article_end_line',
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

            <ReadingProgressBar />

            <article className="bg-transparent">
                <header className="bg-white/60 backdrop-blur-[2px] border-b border-[#CBE6F0]/80 py-8 sm:py-14">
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
                            <span className="inline-flex items-center gap-1 text-xs text-[#475569]">
                                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span className="sp-num tabular-nums">約{prepared.readingMinutes}分</span>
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
                    <div className="max-w-3xl mx-auto px-3 sm:px-6 py-8 sm:py-12 space-y-8">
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

                        <ArticleToc items={prepared.tocItems} />

                        <div className="bg-white/95 rounded-2xl border border-[#D6EAF2] px-4 py-6 sm:p-10">
                            <div
                                className="sp-article-prose"
                                dangerouslySetInnerHTML={{ __html: firstHalfHtml }}
                            />

                            {/* 記事本文中 体験誘導ブロック（本文HTML自体は書き換えずに途中挿入） */}
                            {secondHalfHtml && (
                                <>
                                    {showAutoMidCta && (
                                        <ArticleTrialCtaBlock
                                            variant="mid"
                                            trialHref={articleMidTrialHref}
                                            trialCtaPos="article_mid_trial"
                                            trialPrice={articleTrialPrice}
                                        />
                                    )}
                                    <div
                                        className="sp-article-prose"
                                        dangerouslySetInnerHTML={{ __html: secondHalfHtml }}
                                    />
                                </>
                            )}
                        </div>

                        {/* 記事本文末尾 体験誘導ブロック＋対応エリア・大人LP導線 */}
                        <ArticleTrialCtaBlock
                            variant="end"
                            trialHref={articleEndTrialHref}
                            trialCtaPos="article_end_trial"
                            lineHref={articleEndLineHref}
                            lineCtaPos="article_end_line"
                            trialPrice={articleTrialPrice}
                            footerSlot={
                                <>
                                    <div className="space-y-2">
                                        <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0E4D64] tracking-wider">
                                            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                            <span>対応エリア別の詳細を見る</span>
                                        </p>
                                        <div className="flex flex-wrap gap-1.5">
                                            {quickAreaLinks.map((area) => (
                                                <Link
                                                    key={area.href}
                                                    href={area.href}
                                                    data-cta-pos="article_end_area"
                                                    className="inline-flex items-center px-3 py-1.5 rounded-full bg-white border border-[#D6EAF2] hover:border-[#0E4D64] hover:text-[#0E4D64] text-xs font-medium text-[#2D3748] transition-colors whitespace-nowrap"
                                                >
                                                    {area.label}
                                                </Link>
                                            ))}
                                        </div>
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
                                </>
                            }
                        />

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
                                            <h3 className="text-sm sm:text-base font-bold text-[#2D3748] group-hover:text-[#0E4D64] leading-[1.5] line-clamp-2">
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
                ctaPosPrefix="article_bottom"
                trialHref={
                    isEnglishSwimDedicatedArticle
                        ? `/trial?course=english_swim&pos=article_bottom_trial&from=${encodeURIComponent(article.slug)}`
                        : `/trial?pos=article_bottom_trial&from=${encodeURIComponent(article.slug)}`
                }
            />
        </>
    );
}
