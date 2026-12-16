import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft, ArrowRight, BookOpen, HelpCircle } from 'lucide-react';
import { getCachedMemberData } from '@/lib/member-data';
import {
    getMemberArticleDetail,
    getMemberRecordsAndVideos,
    getMemberStepsData,
} from '@/lib/member-portal-data';
import { inferRecommendationStage } from '@/lib/member-article-recommender';
import MemberArticleBody from '@/components/member/MemberArticleBody';
import type { SwimStageNumber } from '@/lib/swim-steps-master';

export const metadata: Metadata = {
    robots: {
        index: false,
        follow: false,
    },
};

function formatJapaneseDate(dateStr: string | null): string {
    if (!dateStr) return '';
    const parsed = new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) return '';
    return new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    }).format(parsed);
}

export default async function MemberArticleDetailPage({
    params,
}: {
    params: Promise<{ slug: string }>;
}) {
    const { user, student } = await getCachedMemberData();

    if (!user) {
        redirect('/member/login');
    }

    if (!student) {
        redirect('/member/dashboard');
    }

    const { slug } = await params;
    const [stepsData, recordsAndVideos] = await Promise.all([
        getMemberStepsData(student.id, student.birth_date),
        getMemberRecordsAndVideos(student.id),
    ]);
    const stepMetaByNumber = new Map(stepsData.steps.map((s) => [s.step_number, s]));
    const matchedStageNumbers = stepsData.matchedGuides
        .map((g) => stepMetaByNumber.get(g.stepNumber)?.stage_number)
        .filter((s): s is SwimStageNumber => Boolean(s));
    const recommendationStage = inferRecommendationStage(
        matchedStageNumbers,
        stepsData.studentGradeBand
    );
    const recentCoachMessages = recordsAndVideos.records
        .slice(0, 5)
        .map((r) => r.coachMessage)
        .filter((msg): msg is string => Boolean(msg));

    const detail = await getMemberArticleDetail(
        decodeURIComponent(slug),
        student,
        stepsData.currentStep,
        recommendationStage,
        recentCoachMessages
    );

    if (!detail) {
        notFound();
    }

    const { article, relatedArticles } = detail;

    return (
        <div className="space-y-6 pb-8">
            <header className="space-y-3">
                <Link
                    href="/member/news"
                    className="inline-flex items-center gap-1.5 min-h-[44px] -my-2 text-xs sm:text-sm font-medium text-[#4A657C] hover:text-[#0369A1] whitespace-nowrap transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>お知らせ・お役立ち記事一覧へ戻る</span>
                </Link>
            </header>

            <article className="bg-white border border-[#CFE7F5] rounded-2xl p-5 sm:p-8 space-y-6">
                <div className="space-y-3 pb-5 border-b border-[#CFE7F5]">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-xs font-semibold text-[#0369A1]">
                            {article.categoryLabel}
                        </span>
                        {article.recommendReason && (
                            <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-[#0277B6] text-white text-xs font-semibold">
                                {article.recommendReason}
                            </span>
                        )}
                    </div>

                    <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#0F2940]">
                        {article.title}
                    </h1>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4A657C]">
                        {article.publishedAt && (
                            <span className="member-tabular tabular-nums">
                                公開日: {formatJapaneseDate(article.publishedAt)}
                            </span>
                        )}
                        <span>監修・執筆: {article.authorName}</span>
                    </div>
                </div>

                {/* 記事本文（安全レンダラー） */}
                <MemberArticleBody
                    contentMd={article.contentMd}
                    contentHtml={article.contentHtml}
                />

                {/* よくあるご質問（FAQ） */}
                {article.faqItems.length > 0 && (
                    <section
                        aria-labelledby="article-faq-heading"
                        className="pt-6 border-t border-[#CFE7F5] space-y-4"
                    >
                        <div className="flex items-center gap-2">
                            <HelpCircle className="w-4 h-4 text-[#0277B6] shrink-0" aria-hidden="true" />
                            <h2
                                id="article-faq-heading"
                                className="member-heading text-base sm:text-lg font-bold text-[#0F2940]"
                            >
                                よくあるご質問
                            </h2>
                        </div>

                        <div className="space-y-3">
                            {article.faqItems.map((faq, idx) => (
                                <div
                                    key={idx}
                                    className="rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] p-4 sm:p-5 space-y-2"
                                >
                                    <p className="text-sm font-bold text-[#0369A1]">
                                        Q. {faq.question}
                                    </p>
                                    <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#0F2940]">
                                        {faq.answer}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </section>
                )}
            </article>

            {/* 関連するおすすめ記事 */}
            {relatedArticles.length > 0 && (
                <section
                    aria-labelledby="related-articles-heading"
                    className="bg-white border border-[#CFE7F5] rounded-2xl p-5 sm:p-6 space-y-4"
                >
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#CFE7F5]">
                        <div className="flex items-center gap-2.5">
                            <BookOpen className="w-4 h-4 text-[#0277B6] shrink-0" aria-hidden="true" />
                            <div>
                                <p className="text-[11px] font-semibold tracking-widest uppercase text-[#0369A1]">
                                    Related Articles
                                </p>
                                <h2
                                    id="related-articles-heading"
                                    className="member-heading text-base sm:text-lg font-bold text-[#0F2940]"
                                >
                                    あわせて読みたいおすすめ記事
                                </h2>
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        {relatedArticles.map((rel) => (
                            <Link
                                key={rel.id}
                                href={`/member/articles/${rel.slug}`}
                                className="member-card-hover group rounded-2xl border border-[#CFE7F5] bg-[#F3FAFE] p-5 flex flex-col justify-between gap-3"
                            >
                                <div className="space-y-2">
                                    <span className="inline-block px-3 py-1 rounded-full bg-white border border-[#CFE7F5] text-[11px] font-semibold text-[#0369A1]">
                                        {rel.recommendReason || rel.categoryLabel}
                                    </span>
                                    <h3 className="member-heading text-sm font-bold text-[#0F2940] line-clamp-3 leading-relaxed">
                                        {rel.title}
                                    </h3>
                                </div>
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0369A1]">
                                    <span>記事を読む</span>
                                    <ArrowRight className="w-3.5 h-3.5 member-arrow-shift" />
                                </span>
                            </Link>
                        ))}
                    </div>
                </section>
            )}

            <div className="flex justify-center pt-2">
                <Link
                    href="/member/news"
                    className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-4 sm:px-6 py-3 rounded-full border border-[#CFE7F5] bg-white hover:bg-[#E8F6FD] active:bg-[#D9F0FC] text-xs sm:text-sm font-semibold leading-snug text-center text-[#0F2940] sm:whitespace-nowrap transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>お知らせ・記事一覧へ戻る</span>
                </Link>
            </div>
        </div>
    );
}
