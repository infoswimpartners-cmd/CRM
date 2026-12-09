'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
    FileText,
    Plus,
    Sparkles,
    Search,
    CheckCircle2,
    Clock,
    ExternalLink,
    Edit3,
    Trash2,
    Globe,
    Database,
    Bot,
    PenTool,
    HelpCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { GeneratedArticle, ArticleStatus } from '@/lib/generated-articles-storage';
import { ARTICLE_CATEGORIES } from '@/lib/site/site-data';
import {
    getGeneratedArticlesAction,
    updateArticleStatusAction,
    deleteArticleAction,
} from '@/actions/seo-content-actions';
import { SeoArticleGeneratorModal } from '@/components/admin/geo-seo/SeoArticleGeneratorModal';

interface CmsArticleManagerProps {
    initialArticles: GeneratedArticle[];
}

const CATEGORY_MAP = Object.fromEntries(
    ARTICLE_CATEGORIES.map((c) => [c.slug, c.label])
);

function resolveArticleSlug(art: GeneratedArticle): string {
    if (art.slug && art.slug.trim()) return art.slug.trim();
    const lastSeg = art.target_path?.split('/').filter(Boolean).pop();
    return lastSeg || art.id;
}

function getSourceBadge(source?: string | null) {
    if (source === 'studio_migrated') {
        return {
            label: 'Studio移行',
            className: 'bg-sky-50 text-sky-700 border-sky-200',
            icon: Database,
        };
    }
    if (source === 'cms_manual') {
        return {
            label: 'CMS執筆',
            className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            icon: PenTool,
        };
    }
    return {
        label: 'AI生成',
        className: 'bg-indigo-50 text-indigo-700 border-indigo-200',
        icon: Bot,
    };
}

export function CmsArticleManager({ initialArticles }: CmsArticleManagerProps) {
    const [articles, setArticles] = useState<GeneratedArticle[]>(initialArticles);
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | ArticleStatus>('all');
    const [categoryFilter, setCategoryFilter] = useState<string>('all');
    const [sourceFilter, setSourceFilter] = useState<'all' | 'studio_migrated' | 'ai_generated' | 'cms_manual'>('all');
    const [isGeneratorOpen, setIsGeneratorOpen] = useState(false);
    const [busyId, setBusyId] = useState<string | null>(null);

    const refreshList = async () => {
        try {
            const latest = await getGeneratedArticlesAction();
            setArticles(latest);
        } catch {
            toast.error('記事一覧の再読み込みに失敗しました');
        }
    };

    const stats = useMemo(() => {
        const published = articles.filter((a) => a.status === 'published').length;
        const draft = articles.filter((a) => a.status === 'draft').length;
        const studio = articles.filter((a) => a.source === 'studio_migrated').length;
        const others = articles.length - studio;
        return { total: articles.length, published, draft, studio, others };
    }, [articles]);

    const filteredArticles = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return articles.filter((art) => {
            if (statusFilter !== 'all' && art.status !== statusFilter) return false;
            if (categoryFilter !== 'all' && (art.category_slug || 'blog') !== categoryFilter) {
                return false;
            }
            if (sourceFilter !== 'all') {
                const artSource =
                    art.source === 'studio_migrated' || art.source === 'cms_manual'
                        ? art.source
                        : 'ai_generated';
                if (artSource !== sourceFilter) return false;
            }
            if (q) {
                const slug = resolveArticleSlug(art).toLowerCase();
                const haystack = `${art.title} ${art.keyword} ${slug}`.toLowerCase();
                if (!haystack.includes(q)) return false;
            }
            return true;
        });
    }, [articles, searchQuery, statusFilter, categoryFilter, sourceFilter]);

    const handleToggleStatus = async (art: GeneratedArticle) => {
        const nextStatus: ArticleStatus = art.status === 'published' ? 'draft' : 'published';
        setBusyId(art.id);
        try {
            const res = await updateArticleStatusAction(art.id, nextStatus);
            if (res.success) {
                setArticles((prev) =>
                    prev.map((a) =>
                        a.id === art.id
                            ? {
                                  ...a,
                                  status: nextStatus,
                                  published_at:
                                      nextStatus === 'published'
                                          ? a.published_at || new Date().toISOString()
                                          : a.published_at,
                              }
                            : a
                    )
                );
                toast.success(
                    nextStatus === 'published'
                        ? '記事を公開サイトへ反映しました'
                        : '記事を下書きに戻しました'
                );
            } else {
                toast.error(res.error || 'ステータスの更新に失敗しました');
            }
        } finally {
            setBusyId(null);
        }
    };

    const handleDelete = async (art: GeneratedArticle) => {
        if (!confirm(`記事「${art.title}」を削除してもよろしいですか？\n（この操作は取り消せません）`)) {
            return;
        }
        setBusyId(art.id);
        try {
            const res = await deleteArticleAction(art.id);
            if (res.success) {
                setArticles((prev) => prev.filter((a) => a.id !== art.id));
                toast.success('記事を削除しました');
            } else {
                toast.error(res.error || '削除に失敗しました');
            }
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div className="space-y-6">
            {/* ヘッダー */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                        <span className="p-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-700">
                            <FileText className="w-5 h-5" />
                        </span>
                        <div>
                            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                                記事CMS・SEOブログ管理
                            </h1>
                            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                                Studio引き継ぎ記事・AI生成記事・新規コラムを一元管理し、公開サイトとサイトマップへ即時反映します（追加費用0円）
                            </p>
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Link
                        href="/articles"
                        target="_blank"
                        className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                        <Globe className="w-3.5 h-3.5 text-sky-600" />
                        <span>公開ブログを見る</span>
                        <ExternalLink className="w-3 h-3 text-slate-400" />
                    </Link>

                    <button
                        type="button"
                        onClick={() => setIsGeneratorOpen(true)}
                        className="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                    >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>AIで記事を自動生成</span>
                    </button>

                    <Link
                        href="/admin/cms/new"
                        className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-colors"
                    >
                        <Plus className="w-4 h-4" />
                        <span>新規記事を作成</span>
                    </Link>
                </div>
            </div>

            {/* サマリーカード */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <div className="text-xs font-medium text-slate-500">公開中の記事</div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                        <span className="text-2xl font-bold text-emerald-700">{stats.published}</span>
                        <span className="text-xs text-slate-400">/ {stats.total} 件</span>
                    </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <div className="text-xs font-medium text-slate-500">下書き（非公開）</div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                        <span className="text-2xl font-bold text-slate-700">{stats.draft}</span>
                        <span className="text-xs text-slate-400">件</span>
                    </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <div className="text-xs font-medium text-slate-500">Studio引き継ぎ記事</div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                        <span className="text-2xl font-bold text-sky-700">{stats.studio}</span>
                        <span className="text-xs text-slate-400">件</span>
                    </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                    <div className="text-xs font-medium text-slate-500">AI生成・CMS新規</div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                        <span className="text-2xl font-bold text-indigo-700">{stats.others}</span>
                        <span className="text-xs text-slate-400">件</span>
                    </div>
                </div>
            </div>

            {/* 検索・フィルター */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-col md:flex-row gap-3">
                    <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="タイトル・スラッグ・キーワードで検索..."
                            className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                        />
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value as 'all' | ArticleStatus)}
                            className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
                            aria-label="公開状態で絞り込み"
                        >
                            <option value="all">ステータス: すべて</option>
                            <option value="published">公開中のみ</option>
                            <option value="draft">下書きのみ</option>
                        </select>

                        <select
                            value={categoryFilter}
                            onChange={(e) => setCategoryFilter(e.target.value)}
                            className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
                            aria-label="カテゴリで絞り込み"
                        >
                            <option value="all">カテゴリ: すべて</option>
                            {ARTICLE_CATEGORIES.map((cat) => (
                                <option key={cat.slug} value={cat.slug}>
                                    {cat.label}
                                </option>
                            ))}
                        </select>

                        <select
                            value={sourceFilter}
                            onChange={(e) =>
                                setSourceFilter(
                                    e.target.value as 'all' | 'studio_migrated' | 'ai_generated' | 'cms_manual'
                                )
                            }
                            className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
                            aria-label="作成元で絞り込み"
                        >
                            <option value="all">作成元: すべて</option>
                            <option value="studio_migrated">Studio移行</option>
                            <option value="ai_generated">AI生成</option>
                            <option value="cms_manual">CMS手動作成</option>
                        </select>
                    </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>表示件数: {filteredArticles.length} 件</span>
                    <span>編集保存すると、記事詳細・記事一覧・sitemap.xml が自動更新されます。</span>
                </div>
            </div>

            {/* 記事一覧 */}
            {filteredArticles.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-700">条件に一致する記事が見つかりません</p>
                    <p className="text-xs text-slate-500">検索条件を変更するか、「新規記事を作成」から記事を追加してください。</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {filteredArticles.map((art) => {
                        const slug = resolveArticleSlug(art);
                        const isPublished = art.status === 'published';
                        const categoryLabel = CATEGORY_MAP[art.category_slug || 'blog'] || 'お役立ち記事';
                        const sourceInfo = getSourceBadge(art.source);
                        const SourceIcon = sourceInfo.icon;
                        const faqCount = Array.isArray(art.faq_items) ? art.faq_items.length : 0;
                        const isBusy = busyId === art.id;

                        return (
                            <div
                                key={art.id}
                                className="bg-white rounded-2xl border border-slate-200 hover:border-slate-300 p-4 sm:p-5 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                            >
                                <div className="space-y-2 flex-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span
                                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 ${
                                                isPublished
                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                            }`}
                                        >
                                            {isPublished ? (
                                                <CheckCircle2 className="w-3 h-3" />
                                            ) : (
                                                <Clock className="w-3 h-3" />
                                            )}
                                            {isPublished ? '公開中' : '下書き'}
                                        </span>

                                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                            {categoryLabel}
                                        </span>

                                        <span
                                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border inline-flex items-center gap-1 ${sourceInfo.className}`}
                                        >
                                            <SourceIcon className="w-3 h-3" />
                                            {sourceInfo.label}
                                        </span>

                                        {faqCount > 0 && (
                                            <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                                                <HelpCircle className="w-3 h-3" />
                                                FAQ {faqCount}件
                                            </span>
                                        )}

                                        <span className="text-[11px] text-slate-400 font-mono ml-1">
                                            {art.published_at
                                                ? `公開: ${new Date(art.published_at).toLocaleDateString('ja-JP')}`
                                                : `作成: ${new Date(art.created_at).toLocaleDateString('ja-JP')}`}
                                        </span>
                                    </div>

                                    <Link
                                        href={`/admin/cms/${encodeURIComponent(art.id)}`}
                                        className="block font-bold text-slate-900 hover:text-sky-700 text-sm sm:text-base leading-snug transition-colors"
                                    >
                                        {art.title}
                                    </Link>

                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                                        <span className="font-mono text-slate-600">/articles/{slug}</span>
                                        {art.keyword && <span>KW: {art.keyword}</span>}
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0 border-slate-100">
                                    <Link
                                        href={`/admin/cms/${encodeURIComponent(art.id)}`}
                                        className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                                    >
                                        <Edit3 className="w-3.5 h-3.5" />
                                        <span>編集</span>
                                    </Link>

                                    {isPublished && (
                                        <Link
                                            href={`/articles/${slug}`}
                                            target="_blank"
                                            className="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                                        >
                                            <span>公開画面</span>
                                            <ExternalLink className="w-3 h-3" />
                                        </Link>
                                    )}

                                    <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleToggleStatus(art)}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors disabled:opacity-50 ${
                                            isPublished
                                                ? 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
                                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                        }`}
                                    >
                                        {isPublished ? '下書きに戻す' : '公開する'}
                                    </button>

                                    <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleDelete(art)}
                                        className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors disabled:opacity-50"
                                        title="記事を削除"
                                    >
                                        <Trash2 className="w-4 h-4" />
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* AI記事生成モーダル連携 */}
            <SeoArticleGeneratorModal
                isOpen={isGeneratorOpen}
                onClose={() => setIsGeneratorOpen(false)}
                onArticleSaved={() => {
                    refreshList();
                }}
            />
        </div>
    );
}
