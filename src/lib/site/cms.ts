/**
 * 公開サイト（swim-partners.com）用のCMSデータ取得・正規化・サニタイズ層
 * Supabase generated_articles / site_voices と既存ローカルJSON / Studio移行フォールバックを統合
 */
import { unstable_cache } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { getGeneratedArticles, type GeneratedArticle } from '@/lib/generated-articles-storage';
import {
    ARTICLE_CATEGORIES,
    ARTICLE_TAGS,
    DEFAULT_SITE_VOICES,
    LEGACY_STUDIO_ARTICLE_STUBS,
    type SiteVoiceItem,
} from '@/lib/site/site-data';
import { ENGLISH_SWIM_ARTICLES } from '@/lib/site/english-swim-articles';
import { sanitizeConcretePoolNames, sanitizeFalseVideoClaims } from '@/lib/area-seo-audit';

export interface PublicArticle {
    id: string;
    slug: string;
    title: string;
    keyword: string;
    metaDescription: string;
    excerpt: string;
    contentHtml: string;
    contentMd: string;
    categorySlug: string;
    categoryLabel: string;
    tags: string[];
    thumbnailUrl: string;
    authorName: string;
    faqItems: { question: string; answer: string }[];
    jsonLd?: string;
    publishedAt: string;
}

const CATEGORY_LABEL_MAP: Record<string, string> = Object.fromEntries(
    ARTICLE_CATEGORIES.map((c) => [c.slug, c.label])
);

const TAG_LABEL_MAP: Record<string, string> = Object.fromEntries(
    ARTICLE_TAGS.map((t) => [t.slug, t.label])
);

export function getCategoryLabel(slug: string): string {
    return CATEGORY_LABEL_MAP[slug] || 'お役立ち記事';
}

export function getTagLabel(slug: string): string {
    return TAG_LABEL_MAP[slug] || slug;
}

/**
 * 文字列からURL安全なスラッグを抽出する
 */
function extractSlug(article: GeneratedArticle & { slug?: string | null }): string {
    if (article.slug && article.slug.trim()) {
        return article.slug.trim();
    }
    if (article.target_path && article.target_path.trim()) {
        const lastSegment = article.target_path.split('/').filter(Boolean).pop();
        if (lastSegment) {
            return lastSegment;
        }
    }
    return article.id;
}

/**
 * Markdownを安全な公開サイト用HTMLへ変換（CMS手書き記事・フォールバック用）
 */
export function markdownToHtml(md: string): string {
    if (!md) return '';
    const lines = md.split(/\r?\n/);
    const htmlBlocks: string[] = [];
    let listType: 'ul' | 'ol' | null = null;
    let tableRows: string[][] = [];

    const escapeHtml = (str: string) =>
        str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

    const sanitizeHref = (href: string) => {
        const trimmed = href.trim();
        if (
            trimmed.startsWith('/') ||
            trimmed.startsWith('https://') ||
            trimmed.startsWith('http://')
        ) {
            return trimmed;
        }
        return '#';
    };

    const formatInline = (text: string) => {
        // 先にエスケープしてから、Markdown記法を安全なHTMLへ変換
        let out = escapeHtml(text);
        out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => {
            const safeSrc = sanitizeHref(src);
            return `<img src="${safeSrc}" alt="${alt}" loading="lazy" class="rounded-xl my-4 max-w-full h-auto" />`;
        });
        out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
            const safeHref = sanitizeHref(href);
            const isExternal = /^https?:\/\//i.test(safeHref) && !safeHref.includes('swim-partners.com');
            return isExternal
                ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${label}</a>`
                : `<a href="${safeHref}">${label}</a>`;
        });
        out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        return out;
    };

    const closeListIfNeeded = () => {
        if (listType === 'ul') {
            htmlBlocks.push('</ul>');
            listType = null;
        } else if (listType === 'ol') {
            htmlBlocks.push('</ol>');
            listType = null;
        }
    };

    const flushTableIfNeeded = () => {
        if (tableRows.length === 0) return;
        const [header, ...bodyRows] = tableRows;
        const filteredBody = bodyRows.filter(
            (row) => !row.every((cell) => /^:?-{2,}:?$/.test(cell.trim()))
        );
        const headHtml = `<thead><tr>${header.map((c) => `<th>${formatInline(c)}</th>`).join('')}</tr></thead>`;
        const bodyHtml =
            filteredBody.length > 0
                ? `<tbody>${filteredBody
                      .map((r) => `<tr>${r.map((c) => `<td>${formatInline(c)}</td>`).join('')}</tr>`)
                      .join('')}</tbody>`
                : '';
        htmlBlocks.push(`<div class="overflow-x-auto my-5"><table>${headHtml}${bodyHtml}</table></div>`);
        tableRows = [];
    };

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line === '---') {
            closeListIfNeeded();
            flushTableIfNeeded();
            continue;
        }

        // Markdownテーブル行
        if (line.startsWith('|') && line.endsWith('|')) {
            closeListIfNeeded();
            const cells = line
                .slice(1, -1)
                .split('|')
                .map((c) => c.trim());
            tableRows.push(cells);
            continue;
        }
        flushTableIfNeeded();

        if (line.startsWith('#### ')) {
            closeListIfNeeded();
            htmlBlocks.push(`<h4>${formatInline(line.slice(5))}</h4>`);
        } else if (line.startsWith('### ')) {
            closeListIfNeeded();
            htmlBlocks.push(`<h3>${formatInline(line.slice(4))}</h3>`);
        } else if (line.startsWith('## ')) {
            closeListIfNeeded();
            htmlBlocks.push(`<h2>${formatInline(line.slice(3))}</h2>`);
        } else if (line.startsWith('# ')) {
            closeListIfNeeded();
            htmlBlocks.push(`<h2>${formatInline(line.slice(2))}</h2>`);
        } else if (line.startsWith('> ')) {
            closeListIfNeeded();
            htmlBlocks.push(`<blockquote><p>${formatInline(line.slice(2))}</p></blockquote>`);
        } else if (line.startsWith('- ') || line.startsWith('* ')) {
            if (listType === 'ol') closeListIfNeeded();
            if (!listType) {
                htmlBlocks.push('<ul>');
                listType = 'ul';
            }
            htmlBlocks.push(`<li>${formatInline(line.slice(2))}</li>`);
        } else if (/^\d+\.\s+/.test(line)) {
            if (listType === 'ul') closeListIfNeeded();
            if (!listType) {
                htmlBlocks.push('<ol>');
                listType = 'ol';
            }
            htmlBlocks.push(`<li>${formatInline(line.replace(/^\d+\.\s+/, ''))}</li>`);
        } else {
            closeListIfNeeded();
            htmlBlocks.push(`<p>${formatInline(line)}</p>`);
        }
    }
    closeListIfNeeded();
    flushTableIfNeeded();
    return `<div class="article-content space-y-5">${htmlBlocks.join('\n')}</div>`;
}

/**
 * 記事内の景表法リスク表現（根拠のない数値・医師推奨等）および実名競合・リンク切れを安全な表現へ正規化する
 */
function sanitizeArticleTextClaims(text: string): string {
    if (!text) return text;
    return sanitizeFalseVideoClaims(sanitizeConcretePoolNames(text))
        .replace(/【AI検索・医師推奨】/g, '【50代・60代向け】')
        .replace(
            /「もっと早く受ければよかった」——受講生様の98%以上が初回体験レッスンでそうおっしゃいます。/g,
            '多くの受講生様から「もっと早く受ければよかった」と嬉しいお声をいただいています。'
        )
        .replace(/受講生様の98%以上/g, '多くの受講生様')
        .replace(/当教室を受講される大人の約6割が/g, '当教室を受講される大人の多くが')
        .replace(/誰でも3ヶ月以内に25mを息を切らさずに完泳できます/g, 'ご自身のペースで25m完泳を目指せます')
        .replace(/誰でも25mを息を切らさずに完泳できます/g, 'ご自身のペースで25m完泳を目指せます')
        .replace(/平均3〜5回で25m完泳(?:達成|へ導く|へ導きます)?/g, '数回のマンツーマン受講で上達を実感される方が多くいらっしゃいます（※個人差があります）')
        .replace(/平均3〜6回のレッスンで完泳・合格/g, '数回の集中レッスンで完泳・合格を目指せます（※個人差があります）')
        .replace(/平均3〜4回の個別レッスンで達成可能です/g, '数回の個別レッスンで着実に上達を目指せます（※個人差があります）')
        .replace(/平均4〜6回の個別指導でクロール完泳を達成しています/g, '数回の個別指導でクロール完泳を目指せるケースが多くあります（※個人差があります）')
        .replace(/上達スピードはグループレッスンの3〜5倍早くなります/g, '1対1のため練習密度が高く、効率的に上達しやすいのが特長です')
        .replace(/上達スピード3〜5倍と言われる/g, '効率的に上達しやすい')
        .replace(/Swimmy\s*\(東京スイミーSS\)/g, '他社A（少人数・出張型）')
        .replace(/Swimmy/g, '他社A')
        .replace(/ベースプラス\s*\(関東\)/g, '他社B（出張型）')
        .replace(/ベースプラス/g, '他社B')
        .replace(/スイサポ/g, '他社C（都度出張型）')
        .replace(/\]\(\/personal_swim\)/g, '](/trial)')
        .replace(/\]\(https:\/\/swim-partners\.com\/personal_swim\)/g, '](/trial)');
}

/**
 * 記事Markdown内に混入した生競合比較・社内戦略ブロックを除去する
 */
export function stripRawCompetitorMarkdownSection(md: string): string {
    if (!md) return '';
    return md
        .replace(
            /(?:^|\n)\s*---\s*\n+##\s*(?:🏊‍♂️?\s*)?【他社比較】[\s\S]*?(?:\n---\s*(?=\n|$)|$)/g,
            '\n'
        )
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/**
 * FAQ回答テキスト末尾に混入した生Markdown・CTA断片・JSON-LD等を安全に切り落とす
 */
export function sanitizeFaqAnswer(answer: string): string {
    if (!answer) return '';
    return answer
        .replace(/\s*(?:👉\s*\[|\{\s*"@context"\s*:|#{2,4}\s+)[\s\S]*$/g, '')
        .trim();
}

/**
 * 記事HTMLから危険なタグを除去し、二重H1・生Markdown・404リンク・旧配色を正規化する
 */
export function sanitizeArticleHtml(rawHtml: string): string {
    if (!rawHtml) return '';
    const xssCleaned = rawHtml
        // 先に生競合比較セクションおよびStudio埋め込みサンドボックス（ネストscript/style含む）を丸ごと除去
        .replace(/<section[^>]*class="[^"]*\bcompetitor-comparison\b[^"]*"[^>]*>[\s\S]*?<\/section>/gi, '')
        .replace(/<sandbox-iframe\b[\s\S]*?<\/sandbox-iframe>/gi, '')
        .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
        .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
        .replace(/<\/(?:script|style|sandbox-iframe)\s*>/gi, '')
        .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/javascript:/gi, '');

    const textCleaned = sanitizeArticleTextClaims(xssCleaned);

    return (
        textCleaned
            // 二重ヘッダー・二重H1の解消（外側の記事ページヘッダーにH1が1つ存在するため）
            .replace(/<header class="border-b[\s\S]*?<\/header>/gi, '')
            .replace(/<h1(\b[^>]*)>/gi, '<h2$1>')
            .replace(/<\/h1>/gi, '</h2>')
            // 未パースのMarkdown太字・箇条書き・閉じ損ねCTAリンク・リンク修正
            .replace(/\*\*([^*\n<>]+?)\*\*/g, '<strong>$1</strong>')
            .replace(/(^|\n)- <strong>/g, '$1・<strong>')
            .replace(/(^|\n)- ([^\n<])/g, '$1・$2')
            .replace(
                /<p[^>]*>\s*(?:👉\s*)?\[([^\]<]+?)(?:\]\(([^)<"']+)\))?\s*<\/p>/gi,
                (_, label: string, rawHref?: string) => {
                    const trimmedHref = (rawHref || '').trim();
                    const safeHref =
                        trimmedHref.startsWith('/') ||
                        trimmedHref.startsWith('https://') ||
                        trimmedHref.startsWith('http://')
                            ? trimmedHref
                            : '/trial';
                    return `<p class="pt-2"><a href="${safeHref}" class="inline-flex items-center justify-center text-center px-6 py-3 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white font-bold text-sm no-underline transition-colors">${label.trim()}</a></p>`;
                }
            )
            .replace(/href="https:\/\/swim-partners\.com\/personal_swim"/g, 'href="/trial"')
            .replace(/href="\/personal_swim"/g, 'href="/trial"')
            // 旧デザイン配色（アンバー／インディゴ／濃いスレート）を公開サイト水色トーンへ統一
            .replace(/(?:💡|👉)\s*/g, '')
            .replace(/bg-amber-50\/80 border border-amber-200 text-amber-950 space-y-3 shadow-xs/g, 'bg-[#E6F4F9]/92 border border-[#CBE6F0] text-[#2D3748] space-y-3')
            .replace(/text-amber-900/g, 'text-[#0E4D64]')
            .replace(/border-indigo-600/g, 'border-[#0E4D64]')
            .replace(/bg-indigo-100 text-indigo-800/g, 'bg-[#E6F4F9] text-[#0E4D64]')
            .replace(/text-indigo-700 font-extrabold bg-indigo-50\/50/g, 'text-[#0E4D64] font-bold bg-[#E6F4F9]')
            .replace(/text-indigo-900 bg-indigo-50\/20/g, 'text-[#0E4D64] bg-[#F4FAFC]')
            .replace(/bg-slate-50 border border-slate-200/g, 'bg-[#F4FAFC] border border-[#D6EAF2]')
            .replace(/border-zinc-200/g, 'border-[#D6EAF2]')
            .replace(/bg-zinc-100 text-zinc-700/g, 'bg-[#F4FAFC] text-[#475569]')
            .replace(/text-zinc-600/g, 'text-[#475569]')
            .replace(/text-zinc-500/g, 'text-[#475569]')
            .replace(
                /bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-900 text-white text-center space-y-4 shadow-xl/g,
                'bg-[#0E4D64] text-white text-center space-y-4'
            )
            .replace(/text-indigo-200/g, 'text-[#E6F4F9]')
            .replace(/bg-amber-400 text-slate-950/g, 'bg-white/15 text-white border border-white/25')
            .replace(
                /px-8 py-3\.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm transition-all shadow-md transform hover:-translate-y-0\.5/g,
                'px-8 py-3.5 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white font-bold text-sm transition-colors'
            )
    );
}

/**
 * 記事スラッグ・キーワード・タグに応じて統一イラストサムネイルを解決する
 * DB側にカスタムURLが設定されている場合はそれを最優先する
 */
export const ARTICLE_THUMBNAIL_POOL = [
    '/images/site/articles/crawl-breathing.png',
    '/images/site/articles/kids-water-confidence.png',
    '/images/site/articles/junior-level-up.png',
    '/images/site/articles/adult-private-swim.png',
    '/images/site/articles/breaststroke-kick.png',
    '/images/site/articles/pool-guide-pricing.png',
] as const;

/**
 * 記事スラッグごとの固有サムネイル画像マップ（全公開記事1対1・サムネイル重複禁止ルール準拠）
 * 本番DB未反映でもコード＋画像が原子的にデプロイされ404を起こさないよう管理
 */
export const UNIQUE_ARTICLE_THUMBNAIL_BY_SLUG: Record<string, string> = {
    // 初期固有化6記事
    swimming_tips_up: '/images/site/articles/unique-swimming_tips_up.jpg',
    'swim-school-level-test-stuck': '/images/site/articles/unique-swim-school-level-test-stuck.jpg',
    'crawl-breathing': '/images/site/articles/unique-crawl-breathing.jpg',
    'swimming-test-failure-tips': '/images/site/articles/unique-swimming-test-failure-tips.jpg',
    'junior-swimming-progress-plateau': '/images/site/articles/unique-junior-swimming-progress-plateau.jpg',
    '2HTqQN-v': '/images/site/articles/unique-2HTqQN-v.jpg',
    // 既存オリジナルイラスト6種（各1記事専用割り当て）
    'breaststroke-kick': '/images/site/articles/breaststroke-kick.png',
    'adult-private-swimming': '/images/site/articles/adult-private-swim.png',
    swimming_tips3: '/images/site/articles/kids-water-confidence.png',
    'private-swim-lesson-price-comparison': '/images/site/articles/pool-guide-pricing.png',
    buAt_B3d: '/images/site/articles/junior-level-up.png',
    'articlescrawl-25m-plateau-solution': '/images/site/articles/crawl-breathing.png',
    // 追加固有化25記事（DB公開37記事すべて網羅）
    'adult-swimming-breathing-tips': '/images/site/articles/unique-adult-swimming-breathing-tips.jpg',
    'adult-water-phobia-beginner-class': '/images/site/articles/unique-adult-water-phobia-beginner-class.jpg',
    'flutter-kick-technique-adult': '/images/site/articles/unique-flutter-kick-technique-adult.jpg',
    'swimming-breathing-sinking-solution': '/images/site/articles/unique-swimming-breathing-sinking-solution.jpg',
    'swimming-school-vs-private-lesson': '/images/site/articles/unique-swimming-school-vs-private-lesson.jpg',
    'shinagawa-swim-personal-lesson': '/images/site/articles/unique-shinagawa-swim-personal-lesson.jpg',
    GuSjskVc: '/images/site/articles/unique-GuSjskVc.jpg',
    ydhiM3pG: '/images/site/articles/unique-ydhiM3pG.jpg',
    'adult-swimming-lessons-tokyo-one-on-one': '/images/site/articles/unique-adult-swimming-lessons-tokyo-one-on-one.jpg',
    '3mrnbb6d': '/images/site/articles/unique-3mrnbb6d.jpg',
    'kids-swim-guarantee-package': '/images/site/articles/unique-kids-swim-guarantee-package.jpg',
    '1C8UREIU': '/images/site/articles/unique-1C8UREIU.jpg',
    'new-school-year-swimming-preparation': '/images/site/articles/unique-new-school-year-swimming-preparation.jpg',
    'adult-swimming-diet-tips-winter': '/images/site/articles/unique-adult-swimming-diet-tips-winter.jpg',
    'adult-swimming-diet-form-winter': '/images/site/articles/unique-adult-swimming-diet-form-winter.jpg',
    swimming_tips_NG: '/images/site/articles/unique-swimming_tips_NG.jpg',
    'A-QisU1o': '/images/site/articles/unique-A-QisU1o.jpg',
    q22vi3lU: '/images/site/articles/unique-q22vi3lU.jpg',
    VriTJmvD: '/images/site/articles/unique-VriTJmvD.jpg',
    nbIMZv3u: '/images/site/articles/unique-nbIMZv3u.jpg',
    x6QV4d8T: '/images/site/articles/unique-x6QV4d8T.jpg',
    '8xsJcVEK': '/images/site/articles/unique-8xsJcVEK.jpg',
    j4I1LmgL: '/images/site/articles/unique-j4I1LmgL.jpg',
    '-JLAR9QH': '/images/site/articles/unique--JLAR9QH.jpg',
    yhCGMmjW: '/images/site/articles/unique-yhCGMmjW.jpg',
};

/**
 * 文字列から決定論的な非負整数ハッシュを計算する（同じ記事に常に同じイラストを割り当てるため）
 */
function stableSlugHash(text: string): number {
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
        hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
    }
    return hash;
}

/**
 * 記事スラッグ・キーワード・タグに応じて統一イラストサムネイルを解決する
 * DB側にカスタムURLが設定されている場合はそれを最優先する
 */
function resolveArticleThumbnail(input: {
    customThumbnailUrl?: string | null;
    slug: string;
    keyword: string;
    title: string;
    tags: string[];
    categorySlug: string;
}): string {
    const rawUrl = input.customThumbnailUrl?.trim() || '';
    // ローカルアセットまたは自社ストレージ（Supabase / GCS）のカスタム画像のみ優先利用
    // Unsplash 等の未許可外部URLは統一イラストサムネイルへフォールバックさせる
    const isAllowedCustomThumbnail =
        rawUrl.startsWith('/images/') ||
        rawUrl.includes('.supabase.co/') ||
        rawUrl.includes('storage.googleapis.com/');

    if (isAllowedCustomThumbnail) {
        return rawUrl;
    }

    // DB側thumbnail_url未設定時は、記事固有サムネイルマップを最優先で返す
    const uniqueThumbnail = UNIQUE_ARTICLE_THUMBNAIL_BY_SLUG[input.slug];
    if (uniqueThumbnail) {
        return uniqueThumbnail;
    }

    const haystack = `${input.slug} ${input.keyword} ${input.title} ${input.tags.join(' ')}`.toLowerCase();

    if (haystack.includes('breaststroke') || haystack.includes('平泳ぎ')) {
        return '/images/site/articles/breaststroke-kick.png';
    }
    if (
        haystack.includes('water-phobia') ||
        haystack.includes('水慣れ') ||
        haystack.includes('顔つけ') ||
        haystack.includes('お風呂') ||
        haystack.includes('恐怖') ||
        haystack.includes('姉妹') ||
        haystack.includes('兄弟')
    ) {
        return '/images/site/articles/kids-water-confidence.png';
    }
    if (
        haystack.includes('adult') ||
        haystack.includes('大人') ||
        haystack.includes('ダイエット') ||
        haystack.includes('トライアスロン') ||
        haystack.includes('50代')
    ) {
        return '/images/site/articles/adult-private-swim.png';
    }
    if (
        haystack.includes('crawl') ||
        haystack.includes('breathing') ||
        haystack.includes('クロール') ||
        haystack.includes('息継ぎ') ||
        haystack.includes('背泳ぎ') ||
        haystack.includes('バタフライ') ||
        haystack.includes('浮く') ||
        haystack.includes('けのび')
    ) {
        return '/images/site/articles/crawl-breathing.png';
    }
    if (
        haystack.includes('elementary') ||
        haystack.includes('school') ||
        haystack.includes('25m') ||
        haystack.includes('進級') ||
        haystack.includes('バタ足') ||
        haystack.includes('飛び込み') ||
        haystack.includes('テスト')
    ) {
        return '/images/site/articles/junior-level-up.png';
    }
    if (haystack.includes('料金') || haystack.includes('相場') || haystack.includes('マナー') || haystack.includes('持ち物')) {
        return '/images/site/articles/pool-guide-pricing.png';
    }

    // エリア記事やその他記事はスラッグ＋キーワードのハッシュで6種のイラストに均等分散させる
    const idx = stableSlugHash(`${input.slug}:${input.keyword}`) % ARTICLE_THUMBNAIL_POOL.length;
    return ARTICLE_THUMBNAIL_POOL[idx];
}

/**
 * 記事の要約文を生成
 */
function buildExcerpt(metaDescription?: string | null, md?: string | null): string {
    if (metaDescription && metaDescription.trim()) {
        return metaDescription.trim();
    }
    const plain = (md || '')
        .replace(/^#+\s+/gm, '')
        .replace(/[*_`>-]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    return plain.length > 120 ? `${plain.slice(0, 120)}...` : plain;
}

/**
 * 公開済み記事全件をDB・ローカルJSON + Studio30記事フォールバックから組み立て（キャッシュ本体）
 */
async function fetchAllPublishedArticlesUncached(): Promise<PublicArticle[]> {
    const rawArticles = await getGeneratedArticles();
    const articleMap = new Map<string, PublicArticle>();
    const nonPublishedSlugs = new Set<string>();

    // 1. DB / ローカルJSONの公開済み記事を優先登録
    for (const item of rawArticles as (GeneratedArticle & {
        slug?: string | null;
        category_slug?: string | null;
        tags?: string[] | null;
        excerpt?: string | null;
        author_name?: string | null;
    })[]) {
        const slug = extractSlug(item);
        if (item.status !== 'published') {
            nonPublishedSlugs.add(slug);
            continue;
        }
        const categorySlug = item.category_slug || 'blog';
        const contentHtml = item.content_html?.trim()
            ? sanitizeArticleHtml(item.content_html)
            : markdownToHtml(item.content_md);

        const sanitizedTitle = sanitizeArticleTextClaims(item.title);
        const sanitizedMd = sanitizeArticleTextClaims(stripRawCompetitorMarkdownSection(item.content_md));
        const rawMeta = item.meta_description
            ? sanitizeArticleTextClaims(item.meta_description)
            : undefined;
        const rawExcerpt = item.excerpt
            ? sanitizeArticleTextClaims(item.excerpt)
            : undefined;
        const sanitizedFaqs = Array.isArray(item.faq_items)
            ? item.faq_items.map((f) => ({
                  question: sanitizeArticleTextClaims(f.question),
                  answer: sanitizeFaqAnswer(sanitizeArticleTextClaims(f.answer)),
              }))
            : [];

        if (!articleMap.has(slug)) {
            const resolvedTags =
                Array.isArray(item.tags) && item.tags.length > 0 ? item.tags : ['private-lesson'];
            articleMap.set(slug, {
                id: item.id,
                slug,
                title: sanitizedTitle,
                keyword: item.keyword,
                metaDescription: rawMeta || buildExcerpt(null, sanitizedMd),
                excerpt: rawExcerpt || buildExcerpt(rawMeta, sanitizedMd),
                contentHtml,
                contentMd: sanitizedMd,
                categorySlug,
                categoryLabel: getCategoryLabel(categorySlug),
                tags: resolvedTags,
                thumbnailUrl: resolveArticleThumbnail({
                    customThumbnailUrl: item.thumbnail_url,
                    slug,
                    keyword: item.keyword,
                    title: sanitizedTitle,
                    tags: resolvedTags,
                    categorySlug,
                }),
                authorName: item.author_name || 'Swim Partners 指導チーム',
                faqItems: sanitizedFaqs,
                jsonLd: item.json_ld ? sanitizeArticleTextClaims(item.json_ld) : undefined,
                publishedAt: item.published_at || item.created_at,
            });
        }
    }

    // 2. 英語×マンツーマン水泳のSEO記事を統合（DB未登録＆非公開指定なしのスラッグのみ補完）
    for (const seed of ENGLISH_SWIM_ARTICLES) {
        if (!articleMap.has(seed.slug) && !nonPublishedSlugs.has(seed.slug)) {
            const cleanTitle = sanitizeArticleTextClaims(seed.title);
            const cleanMeta = sanitizeArticleTextClaims(seed.metaDescription);
            const cleanBody = sanitizeArticleTextClaims(seed.bodyMarkdown);
            articleMap.set(seed.slug, {
                id: `english_swim_${seed.slug}`,
                slug: seed.slug,
                title: cleanTitle,
                keyword: seed.keyword,
                metaDescription: cleanMeta,
                excerpt: cleanMeta,
                contentHtml: markdownToHtml(cleanBody),
                contentMd: cleanBody,
                categorySlug: seed.categorySlug,
                categoryLabel: getCategoryLabel(seed.categorySlug),
                tags: seed.tags,
                thumbnailUrl: seed.thumbnailUrl,
                authorName: 'Swim Partners 指導チーム',
                faqItems: seed.faqItems,
                publishedAt: seed.publishedAt,
            });
        }
    }

    // 3. Studioサイトマップの全30記事のうちDB未登録のスラッグのみ補完（下書き設定済みスラッグは非公開維持）
    for (const stub of LEGACY_STUDIO_ARTICLE_STUBS) {
        if (!articleMap.has(stub.slug) && !nonPublishedSlugs.has(stub.slug)) {
            const cleanTitle = sanitizeArticleTextClaims(stub.title);
            const cleanMeta = sanitizeArticleTextClaims(stub.metaDescription);
            const cleanBody = sanitizeArticleTextClaims(stub.bodyMarkdown);
            articleMap.set(stub.slug, {
                id: `legacy_${stub.slug}`,
                slug: stub.slug,
                title: cleanTitle,
                keyword: stub.keyword,
                metaDescription: cleanMeta,
                excerpt: cleanMeta,
                contentHtml: markdownToHtml(cleanBody),
                contentMd: cleanBody,
                categorySlug: stub.categorySlug,
                categoryLabel: getCategoryLabel(stub.categorySlug),
                tags: stub.tags,
                thumbnailUrl: resolveArticleThumbnail({
                    slug: stub.slug,
                    keyword: stub.keyword,
                    title: cleanTitle,
                    tags: stub.tags,
                    categorySlug: stub.categorySlug,
                }),
                authorName: 'Swim Partners 指導チーム',
                faqItems: [],
                publishedAt: stub.publishedAt,
            });
        }
    }

    return Array.from(articleMap.values()).sort(
        (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    );
}

const getCachedPublishedArticles = unstable_cache(
    fetchAllPublishedArticlesUncached,
    ['public-site-articles-v1'],
    { revalidate: 300, tags: ['site-articles'] }
);

/**
 * 公開済み記事一覧を取得（Next.js Data Cache で5分間キャッシュし、高速応答を実現）
 */
export async function getPublishedArticles(options?: {
    category?: string;
    tag?: string;
    limit?: number;
}): Promise<PublicArticle[]> {
    let result: PublicArticle[];
    try {
        result = await getCachedPublishedArticles();
    } catch {
        // Next.js外のスクリプト等から呼ばれた場合は非キャッシュ実装へフォールバック
        result = await fetchAllPublishedArticlesUncached();
    }

    if (options?.category) {
        result = result.filter((a) => a.categorySlug === options.category);
    }
    if (options?.tag) {
        result = result.filter((a) => a.tags.includes(options.tag!));
    }
    if (options?.limit && options.limit > 0) {
        result = result.slice(0, options.limit);
    }

    return result;
}

/**
 * スラッグ指定で公開記事を1件取得
 */
export async function getArticleBySlug(slug: string): Promise<PublicArticle | null> {
    const articles = await getPublishedArticles();
    return articles.find((a) => a.slug === slug) ?? null;
}

/**
 * サイトマップ用：全公開記事スラッグ一覧を返却
 */
export async function getAllArticleSlugs(): Promise<{ slug: string; publishedAt: string }[]> {
    const articles = await getPublishedArticles();
    return articles.map((a) => ({ slug: a.slug, publishedAt: a.publishedAt }));
}

/**
 * お客様の声一覧の取得本体（Supabase site_voices があれば優先、未設定時はデフォルト5件）
 */
async function fetchAllPublishedVoicesUncached(): Promise<SiteVoiceItem[]> {
    try {
        const supabase = createAdminClient();
        if (supabase) {
            const { data, error } = await supabase
                .from('site_voices')
                .select('*')
                .eq('is_published', true)
                .order('display_order', { ascending: true })
                .order('created_at', { ascending: false });

            if (!error && data && data.length > 0) {
                return data.map((row: any) => ({
                    id: row.id,
                    slug: row.slug,
                    legacyStudioPath: row.legacy_studio_path || `/zUHb45xV-1/${row.slug}`,
                    customerLabel: row.customer_label,
                    category: row.category === 'junior' ? 'junior' : 'adult',
                    rating: Number(row.rating) || 5,
                    title: row.title,
                    summary: row.summary,
                    bodyMd: row.body_md,
                    areaLabel: row.area_slug || '東京・神奈川・千葉エリア',
                }));
            }
        }
    } catch (e) {
        console.warn('[CMS] site_voices fetch skipped (fallback to defaults):', e);
    }
    return DEFAULT_SITE_VOICES;
}

const getCachedPublishedVoices = unstable_cache(
    fetchAllPublishedVoicesUncached,
    ['public-site-voices-v1'],
    { revalidate: 300, tags: ['site-voices'] }
);

/**
 * お客様の声一覧を取得（5分間キャッシュ付き）
 */
export async function getPublishedVoices(): Promise<SiteVoiceItem[]> {
    try {
        return await getCachedPublishedVoices();
    } catch {
        return await fetchAllPublishedVoicesUncached();
    }
}

/**
 * スラッグ指定でお客様の声を1件取得
 */
export async function getVoiceBySlug(slug: string): Promise<SiteVoiceItem | null> {
    const voices = await getPublishedVoices();
    return voices.find((v) => v.slug === slug) ?? null;
}
