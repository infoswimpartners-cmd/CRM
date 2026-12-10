'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    ArrowRight,
    Bell,
    BookOpen,
    CheckCheck,
    Loader2,
    Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    markAllMemberAnnouncementsAsRead,
    markAnnouncementAsRead,
} from '@/actions/member/announcements';
import type {
    PortalArticleCard,
    PortalMemberAnnouncement,
} from '@/lib/member-portal-data';
import type { MemberArticleTheme } from '@/lib/member-article-recommender';

interface MemberNewsAndArticlesViewProps {
    announcements: PortalMemberAnnouncement[];
    articles: PortalArticleCard[];
    initialTab?: 'articles' | 'announcements';
}

type ActiveTab = 'articles' | 'announcements';
type ArticleFilter = 'all' | 'recommended' | MemberArticleTheme;

const ARTICLE_FILTER_OPTIONS: ReadonlyArray<{ value: ArticleFilter; label: string }> = [
    { value: 'all', label: 'すべて' },
    { value: 'recommended', label: 'おすすめ' },
    { value: 'water_comfort', label: '水慣れ・基礎' },
    { value: 'crawl', label: 'クロール' },
    { value: 'four_strokes', label: '平泳ぎ・4泳法' },
    { value: 'case_and_news', label: '事例・ご案内' },
];

const ANNOUNCEMENT_CATEGORY_LABELS: Record<PortalMemberAnnouncement['category'], string> = {
    notice: 'お知らせ',
    campaign: 'キャンペーン',
    schedule: 'スケジュール',
    important: '重要なお知らせ',
};

function formatDateLabel(dateStr: string | null): string {
    if (!dateStr) return '';
    const parsed = new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) return '';
    return new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
    }).format(parsed);
}

/**
 * 会員向け「お役立ち記事」＋「お知らせ」の2タブ画面（LPデザイン準拠）
 */
export default function MemberNewsAndArticlesView({
    announcements: initialAnnouncements,
    articles,
    initialTab = 'articles',
}: MemberNewsAndArticlesViewProps) {
    const router = useRouter();
    const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab);
    const [articleFilter, setArticleFilter] = useState<ArticleFilter>('all');
    const [announcements, setAnnouncements] = useState<PortalMemberAnnouncement[]>(initialAnnouncements);
    const [expandedAnnouncementIds, setExpandedAnnouncementIds] = useState<string[]>(() =>
        initialAnnouncements.slice(0, 1).map((a) => a.id)
    );
    const [isMarkingAll, setIsMarkingAll] = useState(false);

    useEffect(() => {
        setAnnouncements(initialAnnouncements);
    }, [initialAnnouncements]);

    useEffect(() => {
        setActiveTab(initialTab);
    }, [initialTab]);

    const tabListRef = useRef<HTMLDivElement | null>(null);
    const articlesTabRef = useRef<HTMLButtonElement | null>(null);
    const announcementsTabRef = useRef<HTMLButtonElement | null>(null);
    const [indicatorStyle, setIndicatorStyle] = useState<{ left: number; width: number }>({
        left: 0,
        width: 0,
    });

    const updateIndicator = useCallback(() => {
        const target =
            activeTab === 'articles' ? articlesTabRef.current : announcementsTabRef.current;
        if (!target) return;
        setIndicatorStyle({
            left: target.offsetLeft,
            width: target.offsetWidth,
        });
    }, [activeTab]);

    useEffect(() => {
        updateIndicator();
        const container = tabListRef.current;
        if (!container || typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', updateIndicator);
            return () => window.removeEventListener('resize', updateIndicator);
        }
        const observer = new ResizeObserver(() => updateIndicator());
        observer.observe(container);
        return () => observer.disconnect();
    }, [updateIndicator]);

    const unreadCount = useMemo(
        () => announcements.filter((a) => !a.isRead).length,
        [announcements]
    );

    const recommendedTop = useMemo(
        () => articles.filter((a) => a.isRecommended).slice(0, 3),
        [articles]
    );

    const filteredArticles = useMemo(() => {
        if (articleFilter === 'all') return articles;
        if (articleFilter === 'recommended') return articles.filter((a) => a.isRecommended);
        return articles.filter((a) => a.theme === articleFilter);
    }, [articles, articleFilter]);

    const handleTabChange = (nextTab: ActiveTab) => {
        setActiveTab(nextTab);
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (nextTab === 'announcements') {
                url.searchParams.set('tab', 'announcements');
            } else {
                url.searchParams.delete('tab');
            }
            window.history.replaceState(null, '', url.toString());
        }
    };

    const handleToggleAnnouncement = async (item: PortalMemberAnnouncement) => {
        setExpandedAnnouncementIds((prev) =>
            prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id]
        );

        if (!item.isRead) {
            setAnnouncements((prev) =>
                prev.map((a) => (a.id === item.id ? { ...a, isRead: true } : a))
            );
            const res = await markAnnouncementAsRead(item.id);
            if (res.error) {
                setAnnouncements((prev) =>
                    prev.map((a) => (a.id === item.id ? { ...a, isRead: false } : a))
                );
            } else {
                router.refresh();
            }
        }
    };

    const handleMarkAllRead = async () => {
        if (isMarkingAll || unreadCount === 0) return;
        setIsMarkingAll(true);
        const prevSnapshot = announcements;
        setAnnouncements((prev) => prev.map((a) => ({ ...a, isRead: true })));

        const res = await markAllMemberAnnouncementsAsRead();
        setIsMarkingAll(false);

        if (res.error) {
            setAnnouncements(prevSnapshot);
            toast.error(res.error);
            return;
        }
        toast.success('すべてのお知らせを既読にしました。');
        router.refresh();
    };

    return (
        <div className="space-y-6">
            {/* タブ切り替えヘッダー */}
            <div className="bg-white border border-[#CFE7F5] rounded-2xl p-1.5">
                <div
                    ref={tabListRef}
                    role="tablist"
                    aria-label="記事とお知らせの切り替え"
                    className="relative grid grid-cols-2"
                >
                    {indicatorStyle.width > 0 && (
                        <span
                            aria-hidden="true"
                            className="member-tab-indicator pointer-events-none absolute bottom-0 left-0 h-[2.5px] bg-[#0277B6] rounded-full"
                            style={{
                                width: `${indicatorStyle.width}px`,
                                transform: `translateX(${indicatorStyle.left}px)`,
                            }}
                        />
                    )}

                    <button
                        ref={articlesTabRef}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'articles'}
                        id="tab-articles"
                        aria-controls="panel-articles"
                        onClick={() => handleTabChange('articles')}
                        className={`min-w-0 min-h-[48px] overflow-hidden flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2.5 sm:py-3 px-2 sm:px-4 rounded-xl transition-colors duration-300 ${
                            activeTab === 'articles'
                                ? 'text-[#0277B6] bg-[#E8F6FD]'
                                : 'text-[#4A657C] hover:text-[#0F2940]'
                        }`}
                    >
                        <span className="inline-flex items-center gap-1.5 sm:contents">
                            <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="sm:order-3 member-tabular tabular-nums text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white text-[#4A657C] border border-[#CFE7F5] leading-none shrink-0">
                                {articles.length}
                            </span>
                        </span>
                        <span className="sm:order-2 text-[11px] sm:text-sm font-bold whitespace-nowrap leading-tight">
                            お役立ち記事
                        </span>
                    </button>

                    <button
                        ref={announcementsTabRef}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'announcements'}
                        id="tab-announcements"
                        aria-controls="panel-announcements"
                        onClick={() => handleTabChange('announcements')}
                        className={`min-w-0 min-h-[48px] overflow-hidden flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2.5 sm:py-3 px-2 sm:px-4 rounded-xl transition-colors duration-300 ${
                            activeTab === 'announcements'
                                ? 'text-[#0277B6] bg-[#E8F6FD]'
                                : 'text-[#4A657C] hover:text-[#0F2940]'
                        }`}
                    >
                        <span className="inline-flex items-center gap-1.5 sm:contents">
                            <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span
                                className={`sm:order-3 member-tabular tabular-nums text-[11px] font-semibold px-2.5 py-0.5 rounded-full leading-none shrink-0 ${
                                    unreadCount > 0
                                        ? 'bg-[#0277B6] text-white border border-[#0277B6]'
                                        : 'bg-white text-[#4A657C] border border-[#CFE7F5]'
                                }`}
                            >
                                {unreadCount > 0 ? `未読 ${unreadCount}` : announcements.length}
                            </span>
                        </span>
                        <span className="sm:order-2 text-[11px] sm:text-sm font-bold whitespace-nowrap leading-tight">
                            お知らせ
                        </span>
                    </button>
                </div>
            </div>

            {/* 1. お役立ち記事タブ */}
            {activeTab === 'articles' && (
                <section
                    id="panel-articles"
                    role="tabpanel"
                    aria-labelledby="tab-articles"
                    className="space-y-6"
                >
                    {/* あなたへのおすすめピックアップ */}
                    {articleFilter === 'all' && recommendedTop.length > 0 && (
                        <div className="bg-white border border-[#CFE7F5] rounded-2xl p-4 sm:p-6 space-y-4 overflow-hidden">
                            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#CFE7F5]">
                                <div>
                                    <p className="text-[11px] font-semibold tracking-widest uppercase text-[#0369A1]">
                                        For You
                                    </p>
                                    <h2 className="member-heading text-base sm:text-lg font-bold text-[#0F2940] mt-0.5">
                                        ご受講中の方におすすめの記事
                                    </h2>
                                </div>
                                <Sparkles className="w-4 h-4 text-[#0277B6] shrink-0" aria-hidden="true" />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                                {recommendedTop.map((article) => (
                                    <Link
                                        key={article.id}
                                        href={`/member/articles/${article.slug}`}
                                        className="member-card-hover group flex flex-col justify-between gap-3 rounded-2xl border border-[#CFE7F5] bg-[#F3FAFE] p-5"
                                    >
                                        <div className="space-y-2.5">
                                            {article.recommendReason && (
                                                <span className="inline-block px-3 py-1 rounded-full bg-[#0277B6] text-white text-[11px] font-semibold">
                                                    {article.recommendReason}
                                                </span>
                                            )}
                                            <h3 className="member-heading text-sm font-bold text-[#0F2940] line-clamp-3 leading-relaxed">
                                                {article.title}
                                            </h3>
                                        </div>

                                        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#0369A1] pt-2.5 border-t border-[#CFE7F5]">
                                            <span>記事を読む</span>
                                            <ArrowRight className="w-3.5 h-3.5 shrink-0 member-arrow-shift" />
                                        </div>
                                    </Link>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* テーマ別フィルタ（横1行スクロール） */}
                    <div
                        role="group"
                        aria-label="記事テーマフィルタ"
                        className="member-no-scrollbar flex items-center gap-2 overflow-x-auto pb-1 pr-2"
                    >
                        {ARTICLE_FILTER_OPTIONS.map((option) => {
                            const isSelected = articleFilter === option.value;
                            const count =
                                option.value === 'all'
                                    ? articles.length
                                    : option.value === 'recommended'
                                      ? articles.filter((a) => a.isRecommended).length
                                      : articles.filter((a) => a.theme === option.value).length;

                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    onClick={() => setArticleFilter(option.value)}
                                    aria-pressed={isSelected}
                                    className={`min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full border text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors duration-300 ${
                                        isSelected
                                            ? 'bg-[#0277B6] border-[#0277B6] text-white'
                                            : 'bg-white border-[#CFE7F5] text-[#4A657C] hover:bg-[#E8F6FD] hover:text-[#0F2940]'
                                    }`}
                                >
                                    <span>{option.label}</span>
                                    <span
                                        className={`member-tabular tabular-nums text-[11px] px-2 py-0.5 rounded-full ${
                                            isSelected
                                                ? 'bg-white/20 text-white'
                                                : 'bg-[#E8F6FD] text-[#4A657C]'
                                        }`}
                                    >
                                        {count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {/* 記事一覧 */}
                    {filteredArticles.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {filteredArticles.map((article) => (
                                <Link
                                    key={article.id}
                                    href={`/member/articles/${article.slug}`}
                                    className="member-card-hover group bg-white border border-[#CFE7F5] rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-4 overflow-hidden"
                                >
                                    <div className="space-y-2.5 min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-[11px] font-semibold text-[#0369A1]">
                                                {article.categoryLabel}
                                            </span>
                                            {article.recommendReason && (
                                                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E8F6FD] border border-[#7DD3FC] text-[11px] font-semibold text-[#0369A1]">
                                                    {article.recommendReason}
                                                </span>
                                            )}
                                        </div>

                                        <h3 className="member-heading text-base font-bold text-[#0F2940] line-clamp-2">
                                            {article.title}
                                        </h3>

                                        <p className="text-[14px] leading-[1.8] tracking-[0.02em] text-[#4A657C] line-clamp-3">
                                            {article.summary}
                                        </p>
                                    </div>

                                    <div className="pt-3 border-t border-[#CFE7F5] flex items-center justify-between gap-2 text-xs">
                                        <span className="text-[#4A657C] member-tabular tabular-nums">
                                            {formatDateLabel(article.publishedAt)}
                                        </span>
                                        <span className="inline-flex items-center gap-1 font-bold text-[#0369A1] whitespace-nowrap">
                                            <span>記事を読む</span>
                                            <ArrowRight className="w-3.5 h-3.5 shrink-0 member-arrow-shift" />
                                        </span>
                                    </div>
                                </Link>
                            ))}
                        </div>
                    ) : (
                        <div className="bg-white border border-[#CFE7F5] rounded-2xl p-8 text-center space-y-2">
                            <p className="text-base font-bold text-[#0F2940]">
                                該当する記事はありません
                            </p>
                            <p className="text-sm text-[#4A657C]">
                                他のテーマをお選びいただくか、「すべて」から記事をご覧ください。
                            </p>
                        </div>
                    )}
                </section>
            )}

            {/* 2. お知らせタブ */}
            {activeTab === 'announcements' && (
                <section
                    id="panel-announcements"
                    role="tabpanel"
                    aria-labelledby="tab-announcements"
                    className="space-y-4"
                >
                    {unreadCount > 0 && (
                        <div className="flex justify-end">
                            <button
                                type="button"
                                onClick={handleMarkAllRead}
                                disabled={isMarkingAll}
                                className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full border border-[#CFE7F5] bg-white hover:bg-[#E8F6FD] active:bg-[#D9F0FC] text-xs font-bold text-[#0369A1] whitespace-nowrap transition-colors"
                            >
                                {isMarkingAll ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                ) : (
                                    <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span>すべて既読にする</span>
                            </button>
                        </div>
                    )}

                    {announcements.length > 0 ? (
                        <div className="space-y-3">
                            {announcements.map((item) => {
                                const isExpanded = expandedAnnouncementIds.includes(item.id);
                                return (
                                    <article
                                        key={item.id}
                                        className={`bg-white border rounded-2xl overflow-hidden transition-colors duration-300 ${
                                            !item.isRead ? 'border-[#0277B6]' : 'border-[#CFE7F5]'
                                        }`}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => handleToggleAnnouncement(item)}
                                            aria-expanded={isExpanded}
                                            className="w-full text-left p-4 sm:p-6 hover:bg-[#F3FAFE] active:bg-[#E8F6FD] transition-colors space-y-2.5"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    {item.priority === 'high' && (
                                                        <span className="px-3 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold">
                                                            重要
                                                        </span>
                                                    )}
                                                    <span className="px-3 py-0.5 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-[#0369A1] text-[11px] font-semibold">
                                                        {ANNOUNCEMENT_CATEGORY_LABELS[item.category]}
                                                    </span>
                                                    {!item.isRead && (
                                                        <span className="px-3 py-0.5 rounded-full bg-[#0277B6] text-white text-[11px] font-bold">
                                                            未読
                                                        </span>
                                                    )}
                                                </div>
                                                <span className="text-xs text-[#4A657C] member-tabular tabular-nums">
                                                    {formatDateLabel(item.publishedAt)}
                                                </span>
                                            </div>

                                            <h3 className="member-heading text-base font-bold text-[#0F2940]">
                                                {item.title}
                                            </h3>
                                        </button>

                                        {isExpanded && (
                                            <div className="px-5 pb-6 pt-4 sm:px-6 border-t border-[#CFE7F5] bg-[#F3FAFE]">
                                                <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#0F2940] whitespace-pre-wrap">
                                                    {item.content}
                                                </p>
                                            </div>
                                        )}
                                    </article>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="bg-white border border-[#CFE7F5] rounded-2xl p-8 sm:p-12 text-center space-y-3">
                            <Bell className="w-8 h-8 text-[#0277B6] mx-auto opacity-80" aria-hidden="true" />
                            <h2 className="member-heading text-lg font-bold text-[#0F2940]">
                                現在お知らせはありません
                            </h2>
                            <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#4A657C]">
                                会員の皆様へのご案内やキャンペーン情報がある場合、こちらに表示されます。
                            </p>
                        </div>
                    )}
                </section>
            )}
        </div>
    );
}
