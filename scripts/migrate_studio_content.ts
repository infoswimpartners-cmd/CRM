import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import {
    sanitizeConcretePoolNames,
    sanitizeFalseVideoClaims,
    containsConcretePoolName,
} from '../src/lib/area-seo-audit';
import { DEFAULT_SITE_VOICES } from '../src/lib/site/site-data';

const STUDIO_ARTICLES_SITEMAP =
    'https://swim-partners.com/sitemap-dynamic/sitemap-dynamic-elVIYjQ1eFYvOnNsdWc.xml';
const STUDIO_VOICES_SITEMAP =
    'https://swim-partners.com/sitemap-dynamic/sitemap-dynamic-elVIYjQ1eFYtMS86c2x1Zw.xml';

const PUBLIC_STUDIO_IMG_DIR = path.join(
    process.cwd(),
    'public',
    'images',
    'site',
    'articles',
    'studio'
);

function decodeHtmlEntities(str: string): string {
    return str
        .replace(/&nbsp;/gi, ' ')
        .replace(/\u00a0/g, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function stripTags(html: string): string {
    return decodeHtmlEntities(html.replace(/<[^>]+>/g, ''))
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * `<div class="richText ...">` の入れ子divを深さカウントで正確に抽出する
 */
function extractDivByClassPrefix(html: string, classPrefix: string): string {
    const regex = new RegExp(`<div\\b[^>]*class="[^"]*\\b${classPrefix}\\b[^"]*"[^>]*>`, 'i');
    const match = regex.exec(html);
    if (!match || match.index === undefined) return '';

    const openTagEnd = match.index + match[0].length;
    let depth = 1;
    let pos = openTagEnd;
    const divRegex = /<\/?div\b[^>]*>/gi;
    divRegex.lastIndex = openTagEnd;

    let token: RegExpExecArray | null;
    while ((token = divRegex.exec(html)) !== null) {
        if (token[0].startsWith('</')) {
            depth -= 1;
            if (depth === 0) {
                return html.slice(openTagEnd, token.index);
            }
        } else {
            // 自己閉じ <div .../> でない場合のみ深さを加算
            if (!token[0].endsWith('/>')) {
                depth += 1;
            }
        }
        pos = divRegex.lastIndex;
    }

    return html.slice(openTagEnd, pos);
}

/**
 * 内部リンク・旧Studioパスを新サイトのURLへ正規化する
 */
function normalizeInternalLinks(html: string): string {
    return html
        .replace(/https?:\/\/(?:www\.)?swim-partners\.com\/zUHb45xV\/([^\s"'<>#?]+)/gi, '/articles/$1')
        .replace(/\/zUHb45xV\/([^\s"'<>#?]+)/gi, '/articles/$1')
        .replace(/https?:\/\/(?:www\.)?swim-partners\.com\/zUHb45xV-1\/([^\s"'<>#?]+)/gi, '/voices/$1')
        .replace(/\/zUHb45xV-1\/([^\s"'<>#?]+)/gi, '/voices/$1')
        .replace(/https?:\/\/(?:www\.)?swim-partners\.com\/IDUH9gH2\/JPVZcAaK/gi, '/articles/category/guide')
        .replace(/\/IDUH9gH2\/JPVZcAaK/gi, '/articles/category/guide')
        .replace(/https?:\/\/(?:www\.)?swim-partners\.com\/IDUH9gH2\/FGc6bsyW/gi, '/voices')
        .replace(/\/IDUH9gH2\/FGc6bsyW/gi, '/voices')
        .replace(/https?:\/\/(?:www\.)?swim-partners\.com\/IDUH9gH2\/(blog|casestudy|news)/gi, '/articles/category/$1')
        .replace(/\/IDUH9gH2\/(blog|casestudy|news)/gi, '/articles/category/$1')
        .replace(/\/personal_swim\/hachiouji/gi, '/personal_swim/hachioji')
        .replace(/\/QandA\b/gi, '/faq')
        .replace(/\/privacy-1\b/gi, '/legal/tokushoho')
        .replace(/https?:\/\/(?:www\.)?swim-partners\.com(\/[^\s"'<>]*)?/gi, (_, p) => p || '/');
}

/**
 * Studio内部の画像をローカル public/images/site/articles/studio/ に保存する
 */
async function downloadStudioInlineImages(slug: string, html: string): Promise<string> {
    let out = html;

    const ensureImgDir = () => {
        if (!fs.existsSync(PUBLIC_STUDIO_IMG_DIR)) {
            fs.mkdirSync(PUBLIC_STUDIO_IMG_DIR, { recursive: true });
        }
    };

    let idx = 1;
    const downloadImageToLocal = async (url: string, alt: string): Promise<string> => {
        try {
            const res = await fetch(url);
            if (!res.ok) return '';
            ensureImgDir();
            const buf = Buffer.from(await res.arrayBuffer());
            const extMatch = url.match(/\.(webp|png|jpg|jpeg)(?:[?#]|$)/i);
            const ext = extMatch ? extMatch[1].toLowerCase() : 'webp';
            const filename = `${slug}-${idx}.${ext}`;
            const localPath = path.join(PUBLIC_STUDIO_IMG_DIR, filename);
            fs.writeFileSync(localPath, buf);
            const publicUrl = `/images/site/articles/studio/${filename}`;
            idx += 1;
            return `<img src="${publicUrl}" alt="${alt.replace(/"/g, '&quot;')}" loading="lazy" class="rounded-xl mx-auto my-6 max-w-full h-auto" />`;
        } catch (err) {
            console.warn(`[Warn] 画像ダウンロード失敗 (${slug}): ${url}`, err);
            return '';
        }
    };

    // 1. Studio特有の <figure><img src="data:image/svg+xml..." data-sd-img-src="..."><noscript><img src="..."></noscript></figure> を丸ごと置換
    const figureMatches = [...out.matchAll(/<figure\b[^>]*>[\s\S]*?<\/figure>/gi)];
    for (const fm of figureMatches) {
        const block = fm[0];
        const noscriptUrl = block.match(/<noscript>[\s\S]*?<img\b(?:[^>"']|"[^"]*"|'[^']*')*\bsrc=["'](https?:\/\/[^"']+)["']/i)?.[1];
        const dataSdUrl = block.match(/\bdata-sd-img-src=["'](https?:\/\/[^"']+)["']/i)?.[1];
        const fallbackUrl = block.match(/\bsrc=["'](https?:\/\/[^"']+)["']/i)?.[1];
        const targetUrl = noscriptUrl || dataSdUrl || fallbackUrl;

        const altMatch = block.match(/\balt=["']([^"']*)["']/i);
        const alt = altMatch ? decodeHtmlEntities(altMatch[1]) : '';
        const captionMatch = block.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i);
        const captionText = captionMatch ? stripTags(captionMatch[1]) : '';

        if (targetUrl) {
            const cleanImg = await downloadImageToLocal(targetUrl, alt);
            if (cleanImg) {
                const replacement = captionText
                    ? `<figure class="my-6">${cleanImg}<figcaption class="text-xs text-center text-[#475569] mt-2">${captionText}</figcaption></figure>`
                    : `<figure class="my-6">${cleanImg}</figure>`;
                out = out.replace(block, replacement);
                continue;
            }
        }
        out = out.replace(block, '');
    }

    // 2. 属性値内の > (data:image/svg+xml内の<svg>等) を跨いで確実にプレースホルダーimgを除去
    out = out.replace(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*\bsrc=["']data:image\/svg\+xml(?:[^"']|"[^"]*"|'[^']*')*["'](?:[^>"']|"[^"]*"|'[^']*')*>/gi, '');
    out = out.replace(/<\/?noscript>/gi, '');

    // 3. <figure>外の実画像URL（Studio GCS等）をローカルダウンロード
    const imgMatches = [...out.matchAll(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*\bsrc=["'](https?:\/\/[^"']+)["'](?:[^>"']|"[^"]*"|'[^']*')*>/gi)];
    for (const m of imgMatches) {
        const fullTag = m[0];
        const url = m[1];
        const altMatch = fullTag.match(/\balt=["']([^"']*)["']/i);
        const alt = altMatch ? decodeHtmlEntities(altMatch[1]) : '';
        const cleanImg = await downloadImageToLocal(url, alt);
        if (cleanImg) {
            out = out.replace(fullTag, cleanImg);
        }
    }

    return out;
}

/**
 * StudioのrichText HTMLをクリーンなセマンティックHTMLに整形する
 */
function cleanStudioRichTextHtml(rawHtml: string): string {
    let out = rawHtml;

    // embed_codeラッパーや空のdivを整理
    out = out.replace(/<div\b[^>]*data-type="embed_code"[^>]*>[\s\S]*?<\/div><\/div><\/div>/gi, '');
    out = out.replace(/<div\b[^>]*class="[^"]*height-adjuster[^"]*"[^>]*>[\s\S]*?<\/div><\/div>/gi, '');

    // リンク正規化
    out = normalizeInternalLinks(out);

    // 属性整理（a と img 以外の属性をクリーン化）
    out = out.replace(/<(h1|h2|h3|h4|h5|h6|p|ul|ol|li|blockquote|table|thead|tbody|tr|th|td|strong|em|b|i|br|hr|figure|figcaption)\b[^>]*>/gi, '<$1>');
    // 記事内h1は二重H1防止のためh2へ
    out = out.replace(/<h1>/gi, '<h2>').replace(/<\/h1>/gi, '</h2>');

    // aタグのクリーン化（hrefと外部リンク用targetのみ保持）
    out = out.replace(/<a\b([^>]*)>/gi, (_, attrs: string) => {
        const hrefMatch = attrs.match(/\bhref=["']([^"']+)["']/i);
        if (!hrefMatch) return '<a>';
        const href = hrefMatch[1];
        const isExternal = /^https?:\/\//i.test(href) && !href.includes('swim-partners.com');
        if (isExternal) {
            return `<a href="${href}" target="_blank" rel="noopener noreferrer">`;
        }
        return `<a href="${href}">`;
    });

    // 不要なdivタグの殻を剥がす
    out = out.replace(/<\/?div\b[^>]*>/gi, '');
    // 空のpタグを除去
    out = out.replace(/<p>(?:\s|&nbsp;|<br\s*\/?>)*<\/p>/gi, '');
    // 冒頭の「導入：」などを過剰に飾らずそのまま保持しつつ、サニタイズ適用
    out = sanitizeFalseVideoClaims(sanitizeConcretePoolNames(out)).trim();

    return out;
}

/**
 * クリーンHTMLから編集しやすいMarkdownを生成
 */
function htmlToSimpleMarkdown(html: string): string {
    let md = html;
    md = md.replace(/<br\s*\/?>/gi, '\n');
    md = md.replace(/<h2>([\s\S]*?)<\/h2>/gi, (_, t) => `\n\n## ${stripTags(t)}\n\n`);
    md = md.replace(/<h3>([\s\S]*?)<\/h3>/gi, (_, t) => `\n\n### ${stripTags(t)}\n\n`);
    md = md.replace(/<h4>([\s\S]*?)<\/h4>/gi, (_, t) => `\n\n#### ${stripTags(t)}\n\n`);
    md = md.replace(/<strong>([\s\S]*?)<\/strong>/gi, (_, t) => `**${stripTags(t)}**`);
    md = md.replace(/<b>([\s\S]*?)<\/b>/gi, (_, t) => `**${stripTags(t)}**`);
    md = md.replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => `[${stripTags(text)}](${href})`);
    md = md.replace(/<img\b[^>]*src=["']([^"']+)["'][^>]*alt=["']([^"']*)["'][^>]*\/?>/gi, (_, src, alt) => `\n![${alt}](${src})\n`);
    md = md.replace(/<li>([\s\S]*?)<\/li>/gi, (_, t) => `- ${decodeHtmlEntities(t.replace(/<[^>]+>/g, '')).trim()}\n`);
    md = md.replace(/<\/?(?:ul|ol)>/gi, '\n');
    md = md.replace(/<p>([\s\S]*?)<\/p>/gi, (_, t) => `\n${decodeHtmlEntities(t.replace(/<[^>]+>/g, '')).trim()}\n`);
    md = md.replace(/<blockquote>([\s\S]*?)<\/blockquote>/gi, (_, t) => `\n> ${stripTags(t)}\n`);
    md = md.replace(/<[^>]+>/g, '');
    md = decodeHtmlEntities(md);
    md = md.replace(/\n{3,}/g, '\n\n').trim();
    return md;
}

/**
 * 本文内の「Q. 〜 / A. 〜」またはFAQセクションからFAQ構造化データを抽出
 */
function extractFaqItems(markdown: string): { question: string; answer: string }[] {
    const items: { question: string; answer: string }[] = [];
    const lines = markdown.split(/\r?\n/);
    let currentQ: string | null = null;
    let currentA: string[] = [];

    const flush = () => {
        if (currentQ && currentA.length > 0) {
            const answer = currentA.join(' ').replace(/^\*\*?A[.:：]?\*\*?\s*/i, '').trim();
            if (currentQ.length >= 5 && answer.length >= 10) {
                items.push({ question: currentQ, answer });
            }
        }
        currentQ = null;
        currentA = [];
    };

    for (const raw of lines) {
        const line = raw.trim();
        const qMatch = line.match(/^(?:#{2,4}\s*)?(?:\*\*)?Q(?:\d+)?[.:：]\s*(.+?)(?:\*\*)?$/i);
        if (qMatch) {
            flush();
            currentQ = qMatch[1].replace(/\*\*/g, '').trim();
            continue;
        }
        if (currentQ) {
            if (line.startsWith('## ') || line.startsWith('---')) {
                flush();
                continue;
            }
            if (line) {
                currentA.push(line.replace(/\*\*/g, ''));
            }
        }
    }
    flush();
    return items.slice(0, 6);
}

/**
 * タイトル・本文から既存記事タグを自動判定
 */
function inferTags(title: string, text: string, categorySlug: string): string[] {
    const haystack = `${title} ${text}`.toLowerCase();
    const tags: string[] = ['private-lesson'];

    if (haystack.includes('大人') || haystack.includes('シニア') || haystack.includes('40代') || haystack.includes('50代')) {
        tags.push('adult');
    }
    if (haystack.includes('初心者') || haystack.includes('カナヅチ') || haystack.includes('泳げない')) {
        tags.push('beginner');
    }
    if (haystack.includes('小学生') || haystack.includes('子ども') || haystack.includes('子供') || haystack.includes('低学年')) {
        tags.push('elementary');
    }
    if (haystack.includes('プール授業') || haystack.includes('学校のプール') || haystack.includes('新年度')) {
        tags.push('school-pool');
    }
    if (haystack.includes('25m')) {
        tags.push('25m-complete');
    }
    if (haystack.includes('ジュニア') || haystack.includes('小2') || haystack.includes('幼児')) {
        tags.push('junior');
    }
    if (haystack.includes('平泳ぎ')) {
        tags.push('breaststroke');
    }
    if (haystack.includes('クロール')) {
        tags.push('crawl');
    }
    if (haystack.includes('フォーム') || haystack.includes('キック') || haystack.includes('息継ぎ') || haystack.includes('息つぎ')) {
        tags.push('form-improvement');
    }
    if (haystack.includes('水恐怖') || haystack.includes('水が怖い') || haystack.includes('水嫌い') || haystack.includes('泣く')) {
        tags.push('water-phobia');
    }
    if (haystack.includes('ダイエット') || haystack.includes('痩せ')) {
        tags.push('diet');
    }
    if (haystack.includes('進級テスト') || haystack.includes('進級')) {
        tags.push('school-exam');
    }
    if (categorySlug === 'casestudy' && tags.length === 1) {
        tags.push('form-improvement');
    }

    return Array.from(new Set(tags)).slice(0, 5);
}

function mapStudioCategory(rawCat: string, title: string): string {
    const normalized = rawCat.toLowerCase();
    if (normalized === 'casestudy') return 'casestudy';
    if (normalized === 'news') return 'news';
    if (normalized === 'jpvzcaak' || normalized === 'guide') return 'guide';
    if (title.includes('料金') || title.includes('選び方') || title.includes('徹底比較')) return 'guide';
    return 'blog';
}

function inferKeyword(title: string): string {
    return title
        .replace(/【[^】]+】/g, '')
        .split(/[｜|？?！!]/)[0]
        .trim()
        .slice(0, 30) || '水泳 個人レッスン';
}

async function fetchStudioCategorySlugs(): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const categoryPages: Array<[string, string]> = [
        ['casestudy', 'https://swim-partners.com/IDUH9gH2/casestudy'],
        ['news', 'https://swim-partners.com/IDUH9gH2/news'],
        ['guide', 'https://swim-partners.com/IDUH9gH2/JPVZcAaK'],
    ];

    for (const [catSlug, catUrl] of categoryPages) {
        try {
            const html = await (await fetch(catUrl)).text();
            const slugs = [...html.matchAll(/href="[^"]*\/zUHb45xV\/([^"#?]+)"/gi)].map((m) => m[1]);
            for (const s of slugs) {
                map.set(s, catSlug);
            }
        } catch (err) {
            console.warn(`[Warn] カテゴリページ取得失敗 (${catUrl}):`, err);
        }
    }
    return map;
}

async function migrateStudioArticles(supabase: any) {
    console.log('--- 1. Studio全30記事を取得中 ---');
    const studioCatMap = await fetchStudioCategorySlugs();
    const xml = await (await fetch(STUDIO_ARTICLES_SITEMAP)).text();
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    console.log(`サイトマップ検出件数: ${urls.length} 件`);

    const migratedSlugs = new Set<string>();
    let successCount = 0;
    let draftCount = 0;

    for (const url of urls) {
        const slug = url.split('/').filter(Boolean).pop()!;
        const html = await (await fetch(url)).text();
        const body = html.split(/<body[^>]*>/i)[1] || html;

        const rawH1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '';
        const rawTitleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
        const rawTitle = stripTags(rawH1) || stripTags(rawTitleTag) || slug;
        const cleanTitle = sanitizeFalseVideoClaims(sanitizeConcretePoolNames(rawTitle));

        const rawDesc =
            html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)?.[1] || '';
        const cleanDesc = sanitizeFalseVideoClaims(
            sanitizeConcretePoolNames(decodeHtmlEntities(rawDesc).replace(/\s+/g, ' ').trim())
        ).slice(0, 160);

        const h1Idx = body.indexOf('<h1');
        const preH1 = h1Idx > 0 ? stripTags(body.slice(Math.max(0, h1Idx - 600), h1Idx)) : '';
        const dateMatch = preH1.match(/(\d{4})\/(\d{2})\/(\d{2})/);
        const publishedAt = dateMatch
            ? `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}T09:00:00.000Z`
            : new Date().toISOString();

        const catMatch = preH1.match(/\b(blog|casestudy|news|JPVZcAaK)\b/i);
        const categorySlug =
            studioCatMap.get(slug) ||
            mapStudioCategory(catMatch?.[1] || 'blog', cleanTitle);

        const rawRichHtml = extractDivByClassPrefix(body, 'richText');
        const withLocalImgs = await downloadStudioInlineImages(slug, rawRichHtml);
        const cleanHtml = cleanStudioRichTextHtml(withLocalImgs);
        const cleanMd = htmlToSimpleMarkdown(cleanHtml);
        const plainTextLen = stripTags(cleanHtml).length;

        const isDraft = slug === 't7wMePE8' || plainTextLen < 30;
        const status = isDraft ? 'draft' : 'published';
        if (isDraft) draftCount += 1;

        const faqItems = extractFaqItems(cleanMd);
        const tags = inferTags(cleanTitle, cleanMd, categorySlug);
        const keyword = inferKeyword(cleanTitle);

        const record = {
            id: `studio_${slug}`,
            slug,
            keyword,
            article_type: 'seo' as const,
            title: cleanTitle,
            meta_description: cleanDesc || cleanMd.slice(0, 140),
            excerpt: cleanDesc || cleanMd.slice(0, 140),
            content_md: cleanMd,
            content_html: `<div class="article-content space-y-5">${cleanHtml}</div>`,
            faq_items: faqItems,
            category_slug: categorySlug,
            tags,
            thumbnail_url: null,
            legacy_studio_path: `/zUHb45xV/${slug}`,
            author_name: 'Swim Partners 指導チーム',
            source: 'studio_migrated',
            target_path: `/articles/${slug}`,
            status,
            created_at: publishedAt,
            updated_at: new Date().toISOString(),
            published_at: isDraft ? null : publishedAt,
        };

        const { error } = await supabase
            .from('generated_articles')
            .upsert(record, { onConflict: 'id' });

        if (error) {
            console.error(`[ERROR] ${slug}:`, error.message);
        } else {
            migratedSlugs.add(slug);
            successCount += 1;
            const poolViolations = containsConcretePoolName(`${record.title} ${record.content_html}`);
            console.log(
                `[${status.toUpperCase()}] ${slug} | ${categorySlug} | text:${plainTextLen} | faq:${faqItems.length} | poolViolations:${poolViolations.length} | ${cleanTitle.slice(0, 38)}`
            );
        }
    }

    console.log(`Studio記事移行完了: ${successCount} / ${urls.length} 件 (うちdraft: ${draftCount}件)`);
    return migratedSlugs;
}

async function migrateStudioVoices(supabase: any) {
    console.log('\n--- 2. Studioお客様の声 全5件を取得中 ---');
    const xml = await (await fetch(STUDIO_VOICES_SITEMAP)).text();
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    console.log(`お客様の声 サイトマップ検出件数: ${urls.length} 件`);

    let order = 1;
    for (const url of urls) {
        const slug = url.split('/').filter(Boolean).pop()!;
        const html = await (await fetch(url)).text();
        const body = html.split(/<body[^>]*>/i)[1] || html;
        const rawH1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '';
        const title = stripTags(rawH1);
        const rawRichHtml = extractDivByClassPrefix(body, 'richText');
        const cleanHtml = cleanStudioRichTextHtml(rawRichHtml);
        const bodyMd = htmlToSimpleMarkdown(cleanHtml);

        const defaultMeta = DEFAULT_SITE_VOICES.find((v) => v.slug === slug);
        const plainSummary = stripTags(cleanHtml).slice(0, 140);

        const voiceRecord = {
            id: defaultMeta?.id || `voice_${slug}`,
            slug,
            legacy_studio_path: `/zUHb45xV-1/${slug}`,
            customer_label: defaultMeta?.customerLabel || '受講者様',
            category: defaultMeta?.category || 'adult',
            rating: 5,
            title: title || defaultMeta?.title || 'お客様の声',
            summary: plainSummary ? `${plainSummary}...` : defaultMeta?.summary || '',
            body_md: bodyMd || defaultMeta?.bodyMd || '',
            area_slug: defaultMeta?.areaLabel || '東京・神奈川・千葉エリア',
            display_order: order,
            is_published: true,
        };

        const { error } = await supabase
            .from('site_voices')
            .upsert(voiceRecord, { onConflict: 'id' });

        if (error) {
            console.error(`[ERROR voice] ${slug}:`, error.message);
        } else {
            console.log(`[VOICE] ${slug} | bodyLen:${voiceRecord.body_md.length} | ${voiceRecord.title}`);
        }
        order += 1;
    }
}

async function migrateExistingAiArticles(supabase: any, studioSlugs: Set<string>) {
    console.log('\n--- 3. app_configs内の既存AI生成記事をDBへ統合中 ---');
    const { data: cfg } = await supabase
        .from('app_configs')
        .select('value')
        .eq('key', 'GENERATED_ARTICLES_DATA_BACKUP')
        .maybeSingle();

    if (!cfg?.value) {
        console.log('app_configsバックアップなし');
        return;
    }

    let arr: any[] = [];
    try {
        arr = JSON.parse(cfg.value);
    } catch {
        console.log('app_configs JSONパース失敗');
        return;
    }

    const seenSlugs = new Set<string>(studioSlugs);
    let migrated = 0;

    for (const item of arr) {
        if (!item?.title || !item?.keyword?.trim()) continue;
        // テストゴミ除外
        if (item.keyword.includes('<script') || item.keyword.includes("'1'='1") || item.keyword.includes('特殊記号')) {
            continue;
        }
        const rawSlug =
            item.slug?.trim() ||
            item.target_path?.split('/').filter(Boolean).pop() ||
            item.id;
        if (!rawSlug || seenSlugs.has(rawSlug)) continue;
        seenSlugs.add(rawSlug);

        const cleanTitle = sanitizeFalseVideoClaims(sanitizeConcretePoolNames(String(item.title)));
        const cleanDesc = sanitizeFalseVideoClaims(sanitizeConcretePoolNames(String(item.meta_description || '')));
        const cleanMd = sanitizeFalseVideoClaims(sanitizeConcretePoolNames(String(item.content_md || '')));
        const cleanHtml = sanitizeFalseVideoClaims(sanitizeConcretePoolNames(String(item.content_html || '')));
        const tags = inferTags(cleanTitle, cleanMd, 'blog');

        const record = {
            id: String(item.id || `ai_${rawSlug}`),
            slug: rawSlug,
            keyword: String(item.keyword),
            article_type: item.article_type === 'aio' ? 'aio' : 'seo',
            title: cleanTitle,
            meta_description: cleanDesc,
            excerpt: cleanDesc || cleanMd.slice(0, 140),
            content_md: cleanMd,
            content_html: cleanHtml,
            faq_items: Array.isArray(item.faq_items) ? item.faq_items : [],
            json_ld: typeof item.json_ld === 'string' ? item.json_ld : null,
            category_slug: item.category_slug || 'blog',
            tags,
            thumbnail_url: null,
            legacy_studio_path: null,
            author_name: 'Swim Partners 指導チーム',
            source: 'ai_generated',
            target_path: `/articles/${rawSlug}`,
            status: item.status === 'published' ? 'published' : 'draft',
            created_at: item.created_at || new Date().toISOString(),
            updated_at: new Date().toISOString(),
            published_at: item.status === 'published' ? item.published_at || item.created_at || new Date().toISOString() : null,
        };

        const { error } = await supabase
            .from('generated_articles')
            .upsert(record, { onConflict: 'id' });

        if (error) {
            console.error(`[ERROR AI] ${rawSlug}:`, error.message);
        } else {
            migrated += 1;
            console.log(`[AI_MIGRATED] ${rawSlug} | ${record.status} | ${record.title.slice(0, 38)}`);
        }
    }

    console.log(`既存AI記事統合完了: ${migrated} 件`);
}

async function main() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
        throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
    }

    const supabase = createClient(url, key, {
        auth: { autoRefreshToken: false, persistSession: false },
    });

    const studioSlugs = await migrateStudioArticles(supabase);
    await migrateStudioVoices(supabase);
    await migrateExistingAiArticles(supabase, studioSlugs);

    const { count: pubCount } = await supabase
        .from('generated_articles')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'published');
    const { count: totalCount } = await supabase
        .from('generated_articles')
        .select('id', { count: 'exact', head: true });
    const { count: voiceCount } = await supabase
        .from('site_voices')
        .select('id', { count: 'exact', head: true });

    console.log('\n=== DB移行最終サマリー ===');
    console.log(`generated_articles 総件数: ${totalCount} 件（うち公開: ${pubCount} 件）`);
    console.log(`site_voices 総件数: ${voiceCount} 件`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
