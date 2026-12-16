import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';
import type { PublicArticle } from '@/lib/site/cms';
import { ARTICLE_CATEGORIES, ARTICLE_TAGS } from '@/lib/site/site-data';

interface ArticleListViewProps {
    articles: PublicArticle[];
    heading: string;
    subheading: string;
    activeCategory?: string;
    activeTag?: string;
}

export function ArticleListView({
    articles,
    heading,
    subheading,
    activeCategory,
    activeTag,
}: ArticleListViewProps) {
    return (
        <>
            <section className="bg-white/60 backdrop-blur-[2px] border-b border-[#CBE6F0]/80 py-14 sm:py-20">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
                    <p className="text-xs font-bold tracking-[0.2em] text-[#0E4D64] uppercase">
                        ARTICLES &amp; COLUMN
                    </p>
                    <h1 className="text-3xl sm:text-4xl font-bold text-[#2D3748]">
                        {heading}
                    </h1>
                    <p className="sp-body text-[#475569] max-w-2xl">
                        {subheading}
                    </p>

                    {/* カテゴリフィルター（横1行スクロール対応） */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-2 sp-no-scrollbar">
                        <Link
                            href="/articles"
                            className={`inline-flex items-center min-h-[40px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 border transition-colors ${
                                !activeCategory && !activeTag
                                    ? 'bg-[#0E4D64] text-white border-[#0E4D64]'
                                    : 'bg-white/94 text-[#475569] border-[#D6EAF2] hover:border-[#0E4D64] hover:text-[#0E4D64]'
                            }`}
                        >
                            すべて (<span className="sp-num">{articles.length}</span>)
                        </Link>
                        {ARTICLE_CATEGORIES.map((cat) => (
                            <Link
                                key={cat.slug}
                                href={`/articles/category/${cat.slug}`}
                                className={`inline-flex items-center min-h-[40px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 border transition-colors ${
                                    activeCategory === cat.slug
                                        ? 'bg-[#0E4D64] text-white border-[#0E4D64]'
                                        : 'bg-white/94 text-[#475569] border-[#D6EAF2] hover:border-[#0E4D64] hover:text-[#0E4D64]'
                                }`}
                            >
                                {cat.label}
                            </Link>
                        ))}
                    </div>

                    {/* タグフィルター */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 sp-no-scrollbar">
                        {ARTICLE_TAGS.map((tag) => (
                            <Link
                                key={tag.slug}
                                href={`/articles/tag/${tag.slug}`}
                                className={`inline-flex items-center min-h-[36px] px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                                    activeTag === tag.slug
                                        ? 'bg-[#E6F4F9] text-[#0E4D64] border-[#0E4D64] font-bold'
                                        : 'bg-white/94 text-[#475569] border-[#D6EAF2] hover:border-[#0E4D64] hover:text-[#0E4D64]'
                                }`}
                            >
                                #{tag.label}
                            </Link>
                        ))}
                    </div>
                </div>
            </section>

            <section className="bg-white/50">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
                    {articles.length === 0 ? (
                        <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-10 text-center space-y-4">
                            <p className="text-[#475569] font-medium">
                                該当する記事がまだありません。
                            </p>
                            <Link
                                href="/articles"
                                className="inline-flex items-center gap-1.5 px-6 py-3 rounded-full bg-[#0E4D64] text-white text-sm font-bold hover:bg-[#0b3e50] transition-colors"
                            >
                                <span>すべての記事を見る</span>
                            </Link>
                        </div>
                    ) : (
                        <>
                            <h2 className="sr-only">
                                記事一覧（全{articles.length}件）
                            </h2>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-10">
                                {articles.map((article) => (
                                    <Link
                                        key={article.slug}
                                        href={`/articles/${article.slug}`}
                                        className="group flex flex-col justify-between bg-white/94 border border-[#D6EAF2] rounded-2xl overflow-hidden hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                    >
                                        <div>
                                            <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F4FAFC] border-b border-[#D6EAF2]">
                                                <Image
                                                    src={article.thumbnailUrl}
                                                    alt={article.title}
                                                    fill
                                                    sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                                                    className="object-cover group-hover:scale-[1.03] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                                />
                                                <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-white/95 border border-[#D6EAF2] text-[#0E4D64] text-[11px] font-bold tracking-wide">
                                                    {article.categoryLabel}
                                                </span>
                                            </div>

                                            <div className="p-5 space-y-2.5">
                                                <time
                                                    dateTime={article.publishedAt}
                                                    className="sp-num block text-xs text-[#475569]"
                                                >
                                                    {new Date(article.publishedAt).toLocaleDateString('ja-JP')}
                                                </time>
                                                <h3 className="text-base sm:text-[17px] font-bold text-[#2D3748] group-hover:text-[#0E4D64] transition-colors leading-snug line-clamp-2">
                                                    {article.title}
                                                </h3>
                                                <p className="text-xs sm:text-sm text-[#475569] leading-relaxed line-clamp-2">
                                                    {article.excerpt}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="px-5 pb-4 pt-2 border-t border-[#D6EAF2] flex items-center justify-between text-xs">
                                            <span className="text-[#475569]">{article.authorName}</span>
                                            <span className="inline-flex items-center gap-1 font-bold text-[#0E4D64]">
                                                <span>記事を読む</span>
                                                <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200" aria-hidden="true" />
                                            </span>
                                        </div>
                                    </Link>
                                ))}
                            </div>
                        </>
                    )}
                </div>
            </section>
        </>
    );
}
