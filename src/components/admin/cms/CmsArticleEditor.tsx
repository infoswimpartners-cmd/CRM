'use client';

import React, { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
    ArrowLeft,
    Save,
    ExternalLink,
    CheckCircle2,
    AlertTriangle,
    Plus,
    Trash2,
    Eye,
    Code,
    FileText,
    Heading2,
    Heading3,
    Bold,
    List,
    Link2,
    HelpCircle,
    Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import type { GeneratedArticle, ArticleStatus, ArticleType } from '@/lib/generated-articles-storage';
import { ARTICLE_CATEGORIES, ARTICLE_TAGS } from '@/lib/site/site-data';
import { containsConcretePoolName, containsFalseVideoClaims } from '@/lib/area-seo-audit';
import { upsertCmsArticleAction } from '@/actions/seo-content-actions';

interface CmsArticleEditorProps {
    article?: GeneratedArticle | null;
}

const THUMBNAIL_CHOICES = [
    { url: '', label: '自動選択（キーワード・内容から最適割当）' },
    { url: '/images/site/articles/crawl-breathing.png', label: 'クロール・息継ぎ' },
    { url: '/images/site/articles/kids-water-confidence.png', label: '子ども水慣れ' },
    { url: '/images/site/articles/junior-level-up.png', label: 'ジュニア進級' },
    { url: '/images/site/articles/adult-private-swim.png', label: '大人初心者' },
    { url: '/images/site/articles/breaststroke-kick.png', label: '平泳ぎ・フォーム' },
    { url: '/images/site/articles/pool-guide-pricing.png', label: '料金・ガイド' },
] as const;

function resolveInitialSlug(article?: GeneratedArticle | null): string {
    if (!article) return '';
    if (article.slug && article.slug.trim()) return article.slug.trim();
    const lastSeg = article.target_path?.split('/').filter(Boolean).pop();
    return lastSeg || article.id;
}

function hasRichHtmlStructure(html?: string | null): boolean {
    if (!html) return false;
    return /<(table|img|ol|blockquote)\b/i.test(html);
}

/**
 * プレビュー表示用の簡易クライアント側Markdownレンダリング
 */
function renderMarkdownPreviewHtml(md: string): string {
    const escaped = md
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const lines = escaped.split(/\r?\n/);
    const out: string[] = [];
    let inList = false;
    for (const raw of lines) {
        const line = raw.trim();
        if (!line) {
            if (inList) {
                out.push('</ul>');
                inList = false;
            }
            continue;
        }
        const inline = (t: string) =>
            t
                .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" class="text-sky-700 underline">$1</a>')
                .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

        if (line.startsWith('#### ')) {
            if (inList) { out.push('</ul>'); inList = false; }
            out.push(`<h4 class="text-base font-bold mt-5 mb-2 text-slate-800">${inline(line.slice(5))}</h4>`);
        } else if (line.startsWith('### ')) {
            if (inList) { out.push('</ul>'); inList = false; }
            out.push(`<h3 class="text-lg font-bold mt-6 mb-2 text-slate-800">${inline(line.slice(4))}</h3>`);
        } else if (line.startsWith('## ')) {
            if (inList) { out.push('</ul>'); inList = false; }
            out.push(`<h2 class="text-xl font-bold mt-8 mb-3 pb-1.5 border-b border-slate-200 text-slate-900">${inline(line.slice(3))}</h2>`);
        } else if (line.startsWith('# ')) {
            if (inList) { out.push('</ul>'); inList = false; }
            out.push(`<h2 class="text-xl font-bold mt-8 mb-3 pb-1.5 border-b border-slate-200 text-slate-900">${inline(line.slice(2))}</h2>`);
        } else if (line.startsWith('- ') || line.startsWith('* ')) {
            if (!inList) {
                out.push('<ul class="list-disc pl-5 space-y-1.5 my-3">');
                inList = true;
            }
            out.push(`<li class="text-slate-700 leading-relaxed">${inline(line.slice(2))}</li>`);
        } else {
            if (inList) { out.push('</ul>'); inList = false; }
            out.push(`<p class="text-slate-700 leading-relaxed my-3">${inline(line)}</p>`);
        }
    }
    if (inList) out.push('</ul>');
    return out.join('\n');
}

export function CmsArticleEditor({ article }: CmsArticleEditorProps) {
    const router = useRouter();
    const isNew = !article;
    const mdTextareaRef = useRef<HTMLTextAreaElement | null>(null);

    const [title, setTitle] = useState(article?.title || '');
    const [slug, setSlug] = useState(resolveInitialSlug(article));
    const [keyword, setKeyword] = useState(article?.keyword || '');
    const [articleType, setArticleType] = useState<ArticleType>(article?.article_type || 'seo');
    const [categorySlug, setCategorySlug] = useState(article?.category_slug || 'blog');
    const [tags, setTags] = useState<string[]>(Array.isArray(article?.tags) ? article.tags : ['private-lesson']);
    const [metaDescription, setMetaDescription] = useState(article?.meta_description || '');
    const [authorName, setAuthorName] = useState(article?.author_name || 'Swim Partners 指導チーム');
    const [thumbnailUrl, setThumbnailUrl] = useState(article?.thumbnail_url || '');
    const [status, setStatus] = useState<ArticleStatus>(article?.status || 'draft');

    const [contentMd, setContentMd] = useState(article?.content_md || '');
    const [contentHtml, setContentHtml] = useState(article?.content_html || '');
    const [editorMode, setEditorMode] = useState<'markdown' | 'html'>(() =>
        hasRichHtmlStructure(article?.content_html) ? 'html' : 'markdown'
    );
    const [activeTab, setActiveTab] = useState<'markdown' | 'html' | 'preview'>(() =>
        hasRichHtmlStructure(article?.content_html) ? 'html' : 'markdown'
    );

    const [faqItems, setFaqItems] = useState<{ question: string; answer: string }[]>(
        Array.isArray(article?.faq_items) ? article.faq_items : []
    );
    const [saving, setSaving] = useState(false);

    // リアルタイムSEO/AIO/リーガル品質チェック
    const qualityChecks = useMemo(() => {
        const bodyText = editorMode === 'html' ? contentHtml : contentMd;
        const fullText = `${title}\n${metaDescription}\n${bodyText}\n${faqItems
            .map((f) => `${f.question} ${f.answer}`)
            .join('\n')}`;

        const poolHits = containsConcretePoolName(fullText);
        const videoHits = containsFalseVideoClaims(fullText);
        const hasH2 =
            editorMode === 'html'
                ? /<h2\b/i.test(contentHtml)
                : /^##\s+/m.test(contentMd);

        return {
            titleLen: title.trim().length,
            titleOk: title.trim().length >= 20 && title.trim().length <= 55,
            descLen: metaDescription.trim().length,
            descOk: metaDescription.trim().length >= 70 && metaDescription.trim().length <= 165,
            hasH2,
            hasFaq: faqItems.some((f) => f.question.trim() && f.answer.trim()),
            poolHits,
            videoHits,
        };
    }, [title, metaDescription, contentMd, contentHtml, editorMode, faqItems]);

    const insertMarkdownSnippet = (before: string, after = '', placeholder = '') => {
        const el = mdTextareaRef.current;
        if (!el) {
            setContentMd((prev) => `${prev}${prev ? '\n' : ''}${before}${placeholder}${after}`);
            return;
        }
        const start = el.selectionStart ?? contentMd.length;
        const end = el.selectionEnd ?? contentMd.length;
        const selected = contentMd.slice(start, end) || placeholder;
        const next = contentMd.slice(0, start) + before + selected + after + contentMd.slice(end);
        setContentMd(next);
        setEditorMode('markdown');
        requestAnimationFrame(() => {
            el.focus();
            const cursor = start + before.length + selected.length + after.length;
            el.setSelectionRange(cursor, cursor);
        });
    };

    const toggleTag = (tagSlug: string) => {
        setTags((prev) =>
            prev.includes(tagSlug) ? prev.filter((t) => t !== tagSlug) : [...prev, tagSlug]
        );
    };

    const addFaqItem = () => {
        setFaqItems((prev) => [...prev, { question: '', answer: '' }]);
    };

    const updateFaqItem = (idx: number, field: 'question' | 'answer', value: string) => {
        setFaqItems((prev) =>
            prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
        );
    };

    const removeFaqItem = (idx: number) => {
        setFaqItems((prev) => prev.filter((_, i) => i !== idx));
    };

    const handleSave = async (overrideStatus?: ArticleStatus) => {
        const targetStatus = overrideStatus || status;
        setSaving(true);
        try {
            const res = await upsertCmsArticleAction({
                id: article?.id,
                slug,
                title,
                keyword,
                articleType,
                categorySlug,
                tags,
                metaDescription,
                contentMd,
                contentHtml,
                editorMode,
                thumbnailUrl: thumbnailUrl.trim() || null,
                authorName,
                status: targetStatus,
                faqItems,
            });

            if (!res.success || !res.data) {
                toast.error(res.error || '記事の保存に失敗しました');
                return;
            }

            setStatus(res.data.status);
            setSlug(res.data.slug || slug);
            setContentHtml(res.data.content_html);
            setTitle(res.data.title);
            setMetaDescription(res.data.meta_description);

            toast.success(
                targetStatus === 'published'
                    ? '公開サイトへ保存・反映しました'
                    : '下書きとして保存しました'
            );

            if (isNew) {
                router.replace(`/admin/cms/${encodeURIComponent(res.data.id)}`);
            } else {
                router.refresh();
            }
        } catch {
            toast.error('保存処理中にエラーが発生しました');
        } finally {
            setSaving(false);
        }
    };

    const previewHtml = useMemo(() => {
        if (editorMode === 'html' && contentHtml.trim()) {
            return contentHtml;
        }
        return renderMarkdownPreviewHtml(contentMd);
    }, [editorMode, contentHtml, contentMd]);

    return (
        <div className="space-y-6 pb-12">
            {/* 上部アクションバー */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <Link
                        href="/admin/cms"
                        className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors"
                        title="記事一覧へ戻る"
                    >
                        <ArrowLeft className="w-4 h-4" />
                    </Link>
                    <div>
                        <div className="text-xs font-semibold text-sky-700">
                            {isNew ? '新規記事の作成' : '記事の編集'}
                            {article?.source === 'studio_migrated' && '（Studio引き継ぎ記事）'}
                        </div>
                        <h1 className="text-lg sm:text-xl font-bold text-slate-900 line-clamp-1">
                            {title.trim() || '無題の記事'}
                        </h1>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {!isNew && status === 'published' && slug && (
                        <Link
                            href={`/articles/${slug}`}
                            target="_blank"
                            className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                            <span>公開ページを確認</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                    )}

                    <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSave('draft')}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold disabled:opacity-50"
                    >
                        下書き保存
                    </button>

                    <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSave('published')}
                        className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                    >
                        <Save className="w-3.5 h-3.5" />
                        <span>{saving ? '保存中...' : '公開して保存'}</span>
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* 左カラム：記事執筆・編集 */}
                <div className="xl:col-span-8 space-y-6">
                    {/* タイトル */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
                        <div className="flex items-center justify-between">
                            <label htmlFor="cms-title" className="text-xs font-bold text-slate-700">
                                記事タイトル（H1・検索結果タイトル）
                            </label>
                            <span
                                className={`text-xs font-mono ${
                                    qualityChecks.titleOk ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                            >
                                {qualityChecks.titleLen} 文字（目安: 32〜42文字）
                            </span>
                        </div>
                        <input
                            id="cms-title"
                            type="text"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder="例：【大人初心者向け】クロールの息継ぎで沈まない3つのコツ"
                            className="w-full px-3.5 py-2.5 text-base font-bold rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                        />
                    </div>

                    {/* 本文エディタ */}
                    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 text-xs font-bold">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setActiveTab('markdown');
                                        setEditorMode('markdown');
                                    }}
                                    className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors ${
                                        activeTab === 'markdown'
                                            ? 'bg-sky-700 text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    <FileText className="w-3.5 h-3.5" />
                                    <span>Markdown編集</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setActiveTab('html');
                                        setEditorMode('html');
                                    }}
                                    className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors ${
                                        activeTab === 'html'
                                            ? 'bg-sky-700 text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    <Code className="w-3.5 h-3.5" />
                                    <span>HTML編集</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('preview')}
                                    className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors ${
                                        activeTab === 'preview'
                                            ? 'bg-sky-700 text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>プレビュー</span>
                                </button>
                            </div>

                            {activeTab === 'markdown' && (
                                <div className="flex flex-wrap items-center gap-1">
                                    <button
                                        type="button"
                                        onClick={() => insertMarkdownSnippet('## ', '', '見出しテキスト')}
                                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                                    >
                                        <Heading2 className="w-3.5 h-3.5" /> H2
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => insertMarkdownSnippet('### ', '', '小見出し')}
                                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                                    >
                                        <Heading3 className="w-3.5 h-3.5" /> H3
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => insertMarkdownSnippet('**', '**', '強調テキスト')}
                                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                                    >
                                        <Bold className="w-3.5 h-3.5" /> 太字
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => insertMarkdownSnippet('- ', '', '箇条書き項目')}
                                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                                    >
                                        <List className="w-3.5 h-3.5" /> リスト
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => insertMarkdownSnippet('[', '](/trial)', '体験レッスンを見る')}
                                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                                    >
                                        <Link2 className="w-3.5 h-3.5" /> リンク
                                    </button>
                                </div>
                            )}
                        </div>

                        <div className="p-4">
                            {activeTab === 'markdown' && (
                                <div className="space-y-2">
                                    <p className="text-[11px] text-slate-500">
                                        保存時は現在選択中の「Markdown編集」の内容からHTMLを自動生成します。
                                    </p>
                                    <textarea
                                        ref={mdTextareaRef}
                                        value={contentMd}
                                        onChange={(e) => {
                                            setContentMd(e.target.value);
                                            setEditorMode('markdown');
                                        }}
                                        rows={20}
                                        placeholder="## 1. はじめに&#10;&#10;本文をここに入力してください..."
                                        className="w-full p-3.5 text-sm font-mono leading-relaxed rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                                    />
                                </div>
                            )}

                            {activeTab === 'html' && (
                                <div className="space-y-2">
                                    <p className="text-[11px] text-slate-500">
                                        HTML編集モード：Studio移行記事のリッチHTMLや表組をそのまま保持・微調整できます（保存時はHTML側の内容が公開ページへ反映されます）。
                                    </p>
                                    <textarea
                                        value={contentHtml}
                                        onChange={(e) => {
                                            setContentHtml(e.target.value);
                                            setEditorMode('html');
                                        }}
                                        rows={20}
                                        className="w-full p-3.5 text-xs font-mono leading-relaxed rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                                    />
                                </div>
                            )}

                            {activeTab === 'preview' && (
                                <div
                                    className="prose prose-slate max-w-none p-4 rounded-xl border border-slate-100 bg-slate-50/40 min-h-[400px]"
                                    dangerouslySetInnerHTML={{ __html: previewHtml }}
                                />
                            )}
                        </div>
                    </div>

                    {/* FAQ構造化データビルダー */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                        <div className="flex items-center justify-between gap-2">
                            <div>
                                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                                    <HelpCircle className="w-4 h-4 text-sky-700" />
                                    <span>FAQ構造化データ（Google / AI検索向け FAQPage JSON-LD）</span>
                                </h2>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    登録すると記事下部のFAQアコーディオン表示と構造化データの両方に自動出力されます。回答は結論ファーストが効果的です。
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={addFaqItem}
                                className="px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold inline-flex items-center gap-1 shrink-0"
                            >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Q&amp;Aを追加</span>
                            </button>
                        </div>

                        {faqItems.length === 0 ? (
                            <p className="text-xs text-slate-400 bg-slate-50 rounded-xl p-4 text-center">
                                FAQはまだ登録されていません。「Q&amp;Aを追加」から設定できます。
                            </p>
                        ) : (
                            <div className="space-y-3">
                                {faqItems.map((faq, idx) => (
                                    <div
                                        key={idx}
                                        className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/50"
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold text-slate-600">
                                                Q{idx + 1}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => removeFaqItem(idx)}
                                                className="text-slate-400 hover:text-rose-600 p-1"
                                                title="このFAQを削除"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                        <input
                                            type="text"
                                            value={faq.question}
                                            onChange={(e) => updateFaqItem(idx, 'question', e.target.value)}
                                            placeholder="質問文（例：全く泳げなくても受講できますか？）"
                                            className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white"
                                        />
                                        <textarea
                                            value={faq.answer}
                                            onChange={(e) => updateFaqItem(idx, 'answer', e.target.value)}
                                            rows={3}
                                            placeholder="回答（例：はい、全く泳げない方も多く受講されています。水慣れから段階的にサポートいたします。）"
                                            className="w-full px-3 py-2 text-xs leading-relaxed rounded-lg border border-slate-200 bg-white"
                                        />
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* 右カラム：SEO・公開設定 */}
                <div className="xl:col-span-4 space-y-5">
                    {/* 公開設定・基本情報 */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                        <h2 className="text-sm font-bold text-slate-900">公開設定・URL</h2>

                        <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-slate-600">公開ステータス</label>
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => setStatus('draft')}
                                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                                        status === 'draft'
                                            ? 'bg-slate-800 text-white border-slate-800'
                                            : 'bg-white text-slate-600 border-slate-200'
                                    }`}
                                >
                                    下書き（非公開）
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setStatus('published')}
                                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                                        status === 'published'
                                            ? 'bg-emerald-600 text-white border-emerald-600'
                                            : 'bg-white text-slate-600 border-slate-200'
                                    }`}
                                >
                                    公開中
                                </button>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="cms-slug" className="text-xs font-semibold text-slate-600">
                                URLスラッグ（半角英数字・ハイフン推奨）
                            </label>
                            <div className="flex items-center rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                                <span className="px-2.5 py-2 text-xs font-mono text-slate-500 border-r border-slate-200">
                                    /articles/
                                </span>
                                <input
                                    id="cms-slug"
                                    type="text"
                                    value={slug}
                                    onChange={(e) => setSlug(e.target.value)}
                                    placeholder="crawl-breathing-tips"
                                    className="flex-1 px-2.5 py-2 text-xs font-mono bg-white focus:outline-none"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <label htmlFor="cms-category" className="text-xs font-semibold text-slate-600">
                                    カテゴリ
                                </label>
                                <select
                                    id="cms-category"
                                    value={categorySlug}
                                    onChange={(e) => setCategorySlug(e.target.value)}
                                    className="w-full px-2.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white"
                                >
                                    {ARTICLE_CATEGORIES.map((c) => (
                                        <option key={c.slug} value={c.slug}>
                                            {c.label}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="space-y-1.5">
                                <label htmlFor="cms-type" className="text-xs font-semibold text-slate-600">
                                    記事種別
                                </label>
                                <select
                                    id="cms-type"
                                    value={articleType}
                                    onChange={(e) => setArticleType(e.target.value as ArticleType)}
                                    className="w-full px-2.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white"
                                >
                                    <option value="seo">SEO記事</option>
                                    <option value="aio">AIO記事（AI検索）</option>
                                </select>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <label htmlFor="cms-author" className="text-xs font-semibold text-slate-600">
                                著者・監修表記
                            </label>
                            <input
                                id="cms-author"
                                type="text"
                                value={authorName}
                                onChange={(e) => setAuthorName(e.target.value)}
                                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                            />
                        </div>
                    </div>

                    {/* SEO・AIOメタ設定 */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                            <Sparkles className="w-4 h-4 text-sky-700" />
                            <span>SEO・AIO設定</span>
                        </h2>

                        <div className="space-y-1.5">
                            <label htmlFor="cms-keyword" className="text-xs font-semibold text-slate-600">
                                狙うキーワード
                            </label>
                            <input
                                id="cms-keyword"
                                type="text"
                                value={keyword}
                                onChange={(e) => setKeyword(e.target.value)}
                                placeholder="例：水泳 個人レッスン 大人"
                                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <label htmlFor="cms-desc" className="text-xs font-semibold text-slate-600">
                                    メタディスクリプション
                                </label>
                                <span
                                    className={`text-[11px] font-mono ${
                                        qualityChecks.descOk ? 'text-emerald-700' : 'text-amber-700'
                                    }`}
                                >
                                    {qualityChecks.descLen}文字（目安: 100〜140）
                                </span>
                            </div>
                            <textarea
                                id="cms-desc"
                                value={metaDescription}
                                onChange={(e) => setMetaDescription(e.target.value)}
                                rows={4}
                                placeholder="検索結果やSNSシェア時に表示される要約文を入力..."
                                className="w-full px-3 py-2 text-xs leading-relaxed rounded-xl border border-slate-200"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <span className="text-xs font-semibold text-slate-600 block">タグ</span>
                            <div className="flex flex-wrap gap-1.5">
                                {ARTICLE_TAGS.map((t) => {
                                    const active = tags.includes(t.slug);
                                    return (
                                        <button
                                            key={t.slug}
                                            type="button"
                                            onClick={() => toggleTag(t.slug)}
                                            className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                                                active
                                                    ? 'bg-sky-700 text-white border-sky-700'
                                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
                                            }`}
                                        >
                                            #{t.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    {/* サムネイル選択 */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                        <h2 className="text-sm font-bold text-slate-900">サムネイル設定</h2>
                        <div className="grid grid-cols-2 gap-2">
                            {THUMBNAIL_CHOICES.map((opt) => {
                                const selected = thumbnailUrl === opt.url;
                                return (
                                    <button
                                        key={opt.url || 'auto'}
                                        type="button"
                                        onClick={() => setThumbnailUrl(opt.url)}
                                        className={`p-2 rounded-xl border text-left transition-all ${
                                            selected
                                                ? 'border-sky-700 bg-sky-50 ring-1 ring-sky-700'
                                                : 'border-slate-200 hover:border-slate-300 bg-white'
                                        }`}
                                    >
                                        {opt.url ? (
                                            <div className="relative aspect-[16/10] w-full rounded-lg overflow-hidden mb-1.5 bg-slate-100">
                                                <Image
                                                    src={opt.url}
                                                    alt={opt.label}
                                                    fill
                                                    sizes="140px"
                                                    className="object-cover"
                                                />
                                            </div>
                                        ) : (
                                            <div className="aspect-[16/10] w-full rounded-lg mb-1.5 bg-sky-50 border border-dashed border-sky-200 flex items-center justify-center text-[11px] font-bold text-sky-700">
                                                自動割当
                                            </div>
                                        )}
                                        <div className="text-[11px] font-semibold text-slate-700 line-clamp-1">
                                            {opt.label}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                        <div className="space-y-1 pt-1">
                            <label htmlFor="cms-thumb-url" className="text-[11px] text-slate-500">
                                またはカスタム画像URL（/images/... / 自社Storage）
                            </label>
                            <input
                                id="cms-thumb-url"
                                type="text"
                                value={thumbnailUrl}
                                onChange={(e) => setThumbnailUrl(e.target.value)}
                                placeholder="空欄なら自動イラストを使用"
                                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200"
                            />
                        </div>
                    </div>

                    {/* SEO・AIO・コンプライアンス自動チェック */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5">
                        <h2 className="text-sm font-bold text-slate-900">SEO・公開前チェック</h2>
                        <ul className="space-y-2 text-xs">
                            <li className="flex items-center gap-2">
                                {qualityChecks.titleOk ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                ) : (
                                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                                )}
                                <span className="text-slate-700">
                                    タイトル長: {qualityChecks.titleLen}文字
                                </span>
                            </li>
                            <li className="flex items-center gap-2">
                                {qualityChecks.descOk ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                ) : (
                                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                                )}
                                <span className="text-slate-700">
                                    メタディスクリプション: {qualityChecks.descLen}文字
                                </span>
                            </li>
                            <li className="flex items-center gap-2">
                                {qualityChecks.hasH2 ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                ) : (
                                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                                )}
                                <span className="text-slate-700">H2見出し構造あり</span>
                            </li>
                            <li className="flex items-center gap-2">
                                {qualityChecks.hasFaq ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                ) : (
                                    <AlertTriangle className="w-4 h-4 text-slate-400 shrink-0" />
                                )}
                                <span className="text-slate-700">FAQ構造化データ（推奨）</span>
                            </li>
                            <li className="flex items-center gap-2">
                                {qualityChecks.poolHits.length === 0 ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                ) : (
                                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                                )}
                                <span className="text-slate-700">
                                    {qualityChecks.poolHits.length === 0
                                        ? '具体的な公営プール施設名の記載なし'
                                        : `施設名検出（保存時自動置換）: ${qualityChecks.poolHits.join(', ')}`}
                                </span>
                            </li>
                            <li className="flex items-center gap-2">
                                {qualityChecks.videoHits.length === 0 ? (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                ) : (
                                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                                )}
                                <span className="text-slate-700">
                                    {qualityChecks.videoHits.length === 0
                                        ? '動画カルテ等の誤表記なし'
                                        : `動画誤表記検出（保存時自動修正）: ${qualityChecks.videoHits.join(', ')}`}
                                </span>
                            </li>
                        </ul>
                    </div>
                </div>
            </div>
        </div>
    );
}
