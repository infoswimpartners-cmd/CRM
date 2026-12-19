/**
 * 記事本文HTMLを一切書き換えずに、本文中CTAを挿入するための安全な分割位置を算出する純粋ヘルパー。
 * 外側に単一ラッパー要素（例: <div class="article-content space-y-5">...</div>）がある場合は、
 * 前半・後半の両方に同一ラッパーを付与してHTML構造の整合性（SSR/CSRハイドレーション一致）を保つ。
 */

export interface SplitArticleHtmlResult {
    firstHalfHtml: string;
    secondHalfHtml: string | null;
}

const VOID_TAGS = new Set([
    'area',
    'base',
    'br',
    'col',
    'embed',
    'hr',
    'img',
    'input',
    'link',
    'meta',
    'param',
    'source',
    'track',
    'wbr',
]);

/**
 * HTML全体が単一のラッパー要素（div / article / section / main）で包まれている場合、
 * その開始タグ・内側HTML・終了タグに分解する。包まれていなければ null を返す。
 */
function unwrapSingleOuterContainer(html: string): {
    openTag: string;
    innerHtml: string;
    closeTag: string;
} | null {
    const trimmed = html.trim();
    const openMatch = trimmed.match(/^<(div|article|section|main)(?:\s[^>]*)?>/i);
    if (!openMatch) return null;

    const tagName = openMatch[1].toLowerCase();
    const closeTagRegex = new RegExp(`</${tagName}\\s*>$`, 'i');
    const closeMatch = trimmed.match(closeTagRegex);
    if (!closeMatch) return null;

    // 開始タグと対応する閉じタグが文字列の末尾であることを深さカウントで確認
    const tagRegex = new RegExp(`<(\\/)?${tagName}(?:\\s[^>]*)?>`, 'gi');
    let depth = 0;
    let match: RegExpExecArray | null;
    let closedBeforeEnd = false;
    while ((match = tagRegex.exec(trimmed)) !== null) {
        const isClosing = Boolean(match[1]);
        if (isClosing) {
            depth -= 1;
            const endPos = match.index + match[0].length;
            if (depth === 0 && endPos < trimmed.length) {
                closedBeforeEnd = true;
                break;
            }
        } else {
            depth += 1;
        }
    }
    if (closedBeforeEnd || depth !== 0) {
        return null;
    }

    const openTag = openMatch[0];
    const closeTag = closeMatch[0];
    const innerHtml = trimmed.slice(openTag.length, trimmed.length - closeTag.length);
    return { openTag, innerHtml, closeTag };
}

/**
 * トップレベル（ネスト深さ0）に現れる指定タグの分割インデックスを収集する。
 */
function collectTopLevelSplitIndices(
    html: string,
    targetTag: 'h2' | 'h3' | 'p',
    position: 'before_open' | 'after_close'
): number[] {
    const indices: number[] = [];
    const tokenRegex = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^<>]*)?\/?>/g;
    let depth = 0;
    let match: RegExpExecArray | null;

    while ((match = tokenRegex.exec(html)) !== null) {
        const token = match[0];
        if (token.startsWith('<!--')) continue;

        const tagName = match[1]?.toLowerCase();
        if (!tagName) continue;

        const isClosing = token.startsWith('</');
        const isSelfClosing = token.endsWith('/>') || VOID_TAGS.has(tagName);

        if (!isClosing) {
            if (position === 'before_open' && depth === 0 && tagName === targetTag) {
                indices.push(match.index);
            }
            if (!isSelfClosing) {
                depth += 1;
            }
        } else {
            depth = Math.max(0, depth - 1);
            if (position === 'after_close' && depth === 0 && tagName === targetTag) {
                indices.push(match.index + token.length);
            }
        }
    }

    return indices;
}

/**
 * 記事本文HTMLを「前半」と「後半」に安全に分割する。
 *
 * 分割優先順位（いずれもトップレベル要素のみ対象）:
 * 1. `<h2>` が2つ以上ある場合: 中間付近の `<h2>` 開始タグの直前
 * 2. `<h3>` が2つ以上ある場合: 中間付近の `<h3>` 開始タグの直前
 * 3. `</p>` が2つ以上ある場合: 中間付近の `</p>` 終了タグの直後
 * 4. いずれも満たさない極端に短い記事: 分割せず `secondHalfHtml: null`
 */
export function splitArticleHtmlForMidCta(html: string): SplitArticleHtmlResult {
    if (!html || !html.trim()) {
        return { firstHalfHtml: html || '', secondHalfHtml: null };
    }

    const unwrapped = unwrapSingleOuterContainer(html);
    const targetHtml = unwrapped ? unwrapped.innerHtml : html;

    let splitIdx = -1;

    // 1. トップレベルの <h2> 開始タグ
    const h2Indices = collectTopLevelSplitIndices(targetHtml, 'h2', 'before_open');
    if (h2Indices.length >= 2) {
        splitIdx = h2Indices[Math.floor(h2Indices.length / 2)];
    }

    // 2. トップレベルの <h3> 開始タグ
    if (splitIdx < 0) {
        const h3Indices = collectTopLevelSplitIndices(targetHtml, 'h3', 'before_open');
        if (h3Indices.length >= 2) {
            splitIdx = h3Indices[Math.floor(h3Indices.length / 2)];
        }
    }

    // 3. トップレベルの </p> 終了タグ直後
    if (splitIdx < 0) {
        const pEndIndices = collectTopLevelSplitIndices(targetHtml, 'p', 'after_close');
        if (pEndIndices.length >= 2) {
            splitIdx = pEndIndices[Math.floor(pEndIndices.length / 2) - 1];
        }
    }

    if (splitIdx <= 0 || splitIdx >= targetHtml.length) {
        return { firstHalfHtml: html, secondHalfHtml: null };
    }

    const innerFirst = targetHtml.slice(0, splitIdx);
    const innerSecond = targetHtml.slice(splitIdx);
    if (!innerFirst.trim() || !innerSecond.trim()) {
        return { firstHalfHtml: html, secondHalfHtml: null };
    }

    if (unwrapped) {
        return {
            firstHalfHtml: `${unwrapped.openTag}${innerFirst}${unwrapped.closeTag}`,
            secondHalfHtml: `${unwrapped.openTag}${innerSecond}${unwrapped.closeTag}`,
        };
    }

    return {
        firstHalfHtml: innerFirst,
        secondHalfHtml: innerSecond,
    };
}

// ============================================================================
// 記事の読みやすさ向上（静的目次・重複FAQ除去、TOC抽出、表ラップ、読了時間）
// ============================================================================

export interface ArticleTocItem {
    id: string;
    text: string;
}

export interface PrepareArticleOptions {
    /** ページ側で <FaqAccordion> / FAQPage JSON-LD を出力しているかどうか */
    hasStructuredFaq?: boolean;
}

export interface PrepareArticleResult {
    html: string;
    tocItems: ArticleTocItem[];
    readingMinutes: number;
    hasInlineMidCta: boolean;
}

interface HtmlToken {
    raw: string;
    start: number;
    end: number;
    isComment: boolean;
    isClosing: boolean;
    isSelfClosing: boolean;
    tagName: string;
    attrs: string;
    /** 開始タグに対応する閉じタグのトークンインデックス（未対応・コメント等は -1） */
    matchIndex: number;
}

/**
 * 主要なHTMLエンティティをプレーンテキストへデコードする。
 */
function decodeHtmlEntities(input: string): string {
    return input
        .replace(/&nbsp;/gi, ' ')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&amp;/gi, '&');
}

/**
 * HTMLタグ・コメントを除去する。
 */
function stripHtmlTags(input: string): string {
    return input.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '');
}

/**
 * 開始タグの属性文字列から class トークン配列を取得する。
 */
function extractClassTokens(attrs: string): string[] {
    const match = attrs.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!match) return [];
    const value = match[1] ?? match[2] ?? match[3] ?? '';
    return value.split(/\s+/).filter(Boolean);
}

/**
 * 開始タグの属性文字列に指定クラスを追加（未存在時のみ）する。
 */
function addClassToOpenTag(openTag: string, className: string): string {
    const classAttrRegex = /(\bclass\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
    const match = openTag.match(classAttrRegex);
    if (match) {
        const existing = (match[2] ?? match[3] ?? match[4] ?? '').split(/\s+/).filter(Boolean);
        if (existing.includes(className)) {
            return openTag;
        }
        const nextValue = [...existing, className].join(' ');
        return openTag.replace(classAttrRegex, `$1"${nextValue}"`);
    }
    return openTag.replace(/(\/?)>$/, ` class="${className}"$1>`);
}

/**
 * 開始タグの id 属性を指定値へ設定（既存 id があれば置換）する。
 */
function setIdOnOpenTag(openTag: string, id: string): string {
    const idAttrRegex = /\bid\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i;
    if (idAttrRegex.test(openTag)) {
        return openTag.replace(idAttrRegex, `id="${id}"`);
    }
    return openTag.replace(/(\/?)>$/, ` id="${id}"$1>`);
}

/**
 * HTML文字列をトークン分解し、開始タグと閉じタグの対応関係を構築する。
 */
function tokenizeHtml(html: string): HtmlToken[] {
    const tokens: HtmlToken[] = [];
    const stack: number[] = [];
    const tokenRegex = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:\s[^<>]*)?)\/?>/g;
    let match: RegExpExecArray | null;

    while ((match = tokenRegex.exec(html)) !== null) {
        const raw = match[0];
        const start = match.index;
        const end = start + raw.length;

        if (raw.startsWith('<!--')) {
            tokens.push({
                raw,
                start,
                end,
                isComment: true,
                isClosing: false,
                isSelfClosing: true,
                tagName: '',
                attrs: '',
                matchIndex: -1,
            });
            continue;
        }

        const tagName = (match[1] ?? '').toLowerCase();
        const attrs = match[2] ?? '';
        const isClosing = raw.startsWith('</');
        const isSelfClosing = raw.endsWith('/>') || VOID_TAGS.has(tagName);

        const idx = tokens.length;
        const token: HtmlToken = {
            raw,
            start,
            end,
            isComment: false,
            isClosing,
            isSelfClosing,
            tagName,
            attrs,
            matchIndex: -1,
        };
        tokens.push(token);

        if (!isClosing && !isSelfClosing) {
            stack.push(idx);
        } else if (isClosing) {
            // 閉じタグと一致する直近の開始タグを探す（軽微な壊れHTMLでも安全に復旧）
            for (let i = stack.length - 1; i >= 0; i -= 1) {
                const openIdx = stack[i];
                if (tokens[openIdx].tagName === tagName) {
                    tokens[openIdx].matchIndex = idx;
                    token.matchIndex = openIdx;
                    stack.splice(i);
                    break;
                }
            }
        }
    }

    return tokens;
}

/**
 * 本文先頭付近にあるリンクなしの手書き静的目次 `<p><strong>目次</strong></p><ul>...</ul>` を除去する。
 */
function removeStaticToc(html: string): string {
    const firstH2Match = html.match(/<h2(?:\s[^>]*)?>/i);
    const searchLimit = firstH2Match?.index ?? Math.min(html.length, 2500);
    const head = html.slice(0, searchLimit);
    const tail = html.slice(searchLimit);

    const staticTocRegex =
        /<p(?:\s[^>]*)?>\s*<strong(?:\s[^>]*)?>\s*目次(?:\s*[:：])?\s*<\/strong>\s*<\/p>\s*<ul(?:\s[^>]*)?>([\s\S]*?)<\/ul>/i;
    const match = head.match(staticTocRegex);
    if (!match || match.index === undefined) {
        return html;
    }

    // アンカーリンクを含む目次はユーザー意図のあるナビとして保持する
    if (/<a\b/i.test(match[1] ?? '')) {
        return html;
    }

    const updatedHead =
        head.slice(0, match.index) + head.slice(match.index + match[0].length);
    return (updatedHead + tail).replace(/^\s+/, '');
}

/**
 * 構造化FAQが有効な場合、本文末尾の重複する「よくある質問」生テキストセクションを除去する。
 */
function removeTrailingFaqSection(html: string): string {
    const tokens = tokenizeHtml(html);
    let depth = 0;
    let notProseDepth = 0;

    interface HeadingEntry {
        level: number;
        text: string;
        start: number;
        tokenIndex: number;
    }

    const topHeadings: HeadingEntry[] = [];
    const notProseStarts: number[] = [];

    for (let i = 0; i < tokens.length; i += 1) {
        const token = tokens[i];
        if (token.isComment) continue;

        if (!token.isClosing) {
            const isNotProse = extractClassTokens(token.attrs).includes('not-prose');
            if (isNotProse) {
                if (depth === 0) {
                    notProseStarts.push(token.start);
                }
                if (!token.isSelfClosing) {
                    notProseDepth += 1;
                }
            }

            if (
                depth === 0 &&
                notProseDepth === 0 &&
                (token.tagName === 'h2' || token.tagName === 'h3' || token.tagName === 'h4') &&
                token.matchIndex > i
            ) {
                const closeToken = tokens[token.matchIndex];
                const inner = html.slice(token.end, closeToken.start);
                const text = decodeHtmlEntities(stripHtmlTags(inner)).replace(/\s+/g, ' ').trim();
                topHeadings.push({
                    level: Number(token.tagName.slice(1)),
                    text,
                    start: token.start,
                    tokenIndex: i,
                });
            }

            if (!token.isSelfClosing) {
                depth += 1;
            }
        } else {
            depth = Math.max(0, depth - 1);
            if (token.matchIndex >= 0) {
                const openToken = tokens[token.matchIndex];
                if (extractClassTokens(openToken.attrs).includes('not-prose')) {
                    notProseDepth = Math.max(0, notProseDepth - 1);
                }
            }
        }
    }

    // 末尾側の「よくある質問」見出しを探索
    let faqHeading: HeadingEntry | null = null;
    for (let i = topHeadings.length - 1; i >= 0; i -= 1) {
        const entry = topHeadings[i];
        if (/よくある(?:ご)?質問/.test(entry.text)) {
            faqHeading = entry;
            break;
        }
    }

    if (!faqHeading) return html;

    // 該当FAQ見出しの直後から、次の同レベル以上の見出し・次の .not-prose ブロック・末尾のうち
    // 最も早い位置までのみを安全に除去し、後続の「まとめ」セクションや埋め込みCTAは保持する
    const nextSiblingOrHigher = topHeadings.find(
        (entry) => entry.start > faqHeading.start && entry.level <= faqHeading.level
    );
    const nextNotProseStart = notProseStarts.find((pos) => pos > faqHeading.start);

    const cutCandidates: number[] = [];
    if (nextSiblingOrHigher !== undefined) {
        cutCandidates.push(nextSiblingOrHigher.start);
    }
    if (nextNotProseStart !== undefined) {
        cutCandidates.push(nextNotProseStart);
    }

    if (cutCandidates.length > 0) {
        const cutEnd = Math.min(...cutCandidates);
        return (html.slice(0, faqHeading.start) + html.slice(cutEnd)).trimEnd();
    }

    return html.slice(0, faqHeading.start).trimEnd();
}

/**
 * H2見出しへの id 付与＆目次抽出と、table のスクロールラッパー整備を1パスで安全に行う。
 */
function annotateHeadingsAndWrapTables(html: string): {
    html: string;
    tocItems: ArticleTocItem[];
} {
    const tokens = tokenizeHtml(html);
    const tocItems: ArticleTocItem[] = [];
    const replacements: Array<{ start: number; end: number; text: string }> = [];

    // どの div.overflow-x-auto が内部に <table> を持つか事前判定する
    const overflowDivWithTable = new Set<number>();
    for (let i = 0; i < tokens.length; i += 1) {
        const token = tokens[i];
        if (token.isComment || token.isClosing || token.tagName !== 'div' || token.matchIndex < 0) {
            continue;
        }
        const classes = extractClassTokens(token.attrs);
        if (!classes.includes('overflow-x-auto') || classes.includes('sp-table-scroll')) {
            continue;
        }
        for (let j = i + 1; j < token.matchIndex; j += 1) {
            if (!tokens[j].isClosing && tokens[j].tagName === 'table') {
                overflowDivWithTable.add(i);
                break;
            }
        }
    }

    let notProseDepth = 0;
    let scrollWrapperDepth = 0;
    const wrappedTableCloseIndices = new Set<number>();

    for (let i = 0; i < tokens.length; i += 1) {
        const token = tokens[i];
        if (token.isComment) continue;

        if (!token.isClosing) {
            const classes = extractClassTokens(token.attrs);
            const isNotProse = classes.includes('not-prose');
            const hasScrollClass =
                classes.includes('sp-table-scroll') || classes.includes('overflow-x-auto');

            if (overflowDivWithTable.has(i)) {
                replacements.push({
                    start: token.start,
                    end: token.end,
                    text: addClassToOpenTag(token.raw, 'sp-table-scroll'),
                });
            }

            if (
                notProseDepth === 0 &&
                token.tagName === 'h2' &&
                token.matchIndex > i
            ) {
                const closeToken = tokens[token.matchIndex];
                const innerHtml = html.slice(token.end, closeToken.start);
                const text = decodeHtmlEntities(stripHtmlTags(innerHtml))
                    .replace(/\s+/g, ' ')
                    .trim();
                if (text) {
                    const id = `sec-${tocItems.length + 1}`;
                    tocItems.push({ id, text });
                    replacements.push({
                        start: token.start,
                        end: token.end,
                        text: setIdOnOpenTag(token.raw, id),
                    });
                }
            }

            if (
                notProseDepth === 0 &&
                scrollWrapperDepth === 0 &&
                token.tagName === 'table' &&
                token.matchIndex > i
            ) {
                replacements.push({
                    start: token.start,
                    end: token.end,
                    text: `<div class="sp-table-scroll">${token.raw}`,
                });
                wrappedTableCloseIndices.add(token.matchIndex);
                if (!token.isSelfClosing) {
                    // 入れ子のtableが二重ラップされないよう内部をスクロール管理対象扱いとする
                    scrollWrapperDepth += 1;
                }
            } else if (!token.isSelfClosing && hasScrollClass) {
                scrollWrapperDepth += 1;
            }

            if (!token.isSelfClosing && isNotProse) {
                notProseDepth += 1;
            }
        } else {
            if (wrappedTableCloseIndices.has(i)) {
                replacements.push({
                    start: token.start,
                    end: token.end,
                    text: `${token.raw}</div>`,
                });
                scrollWrapperDepth = Math.max(0, scrollWrapperDepth - 1);
            } else if (token.matchIndex >= 0) {
                const openClasses = extractClassTokens(tokens[token.matchIndex].attrs);
                if (
                    openClasses.includes('sp-table-scroll') ||
                    openClasses.includes('overflow-x-auto')
                ) {
                    scrollWrapperDepth = Math.max(0, scrollWrapperDepth - 1);
                }
            }

            if (token.matchIndex >= 0) {
                const openClasses = extractClassTokens(tokens[token.matchIndex].attrs);
                if (openClasses.includes('not-prose')) {
                    notProseDepth = Math.max(0, notProseDepth - 1);
                }
            }
        }
    }

    if (replacements.length === 0) {
        return { html, tocItems };
    }

    // 末尾側から置換してインデックスのずれを防ぐ
    replacements.sort((a, b) => b.start - a.start);
    let result = html;
    for (const rep of replacements) {
        result = result.slice(0, rep.start) + rep.text + result.slice(rep.end);
    }

    return { html: result, tocItems };
}

/**
 * 読了目安時間（分）を算出する（HTMLタグ除去後の文字数 ÷ 500 切り上げ、最小1分）。
 */
function calculateReadingMinutes(html: string): number {
    const withoutNonText = html
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '');
    const plain = decodeHtmlEntities(stripHtmlTags(withoutNonText)).replace(/\s+/g, '');
    if (plain.length === 0) return 1;
    return Math.max(1, Math.ceil(plain.length / 500));
}

/**
 * 公開記事本文HTMLを読みやすく前処理する純粋関数。
 *
 * 処理内容:
 * 1. 本文先頭付近のリンクなし静的目次（<p><strong>目次</strong></p><ul>...</ul>）を除去
 * 2. hasStructuredFaq=true の場合、末尾の重複「よくある質問」生テキストブロックを除去
 * 3. .not-prose 外の H2 見出しへ id="sec-1"... を自動付与し tocItems を抽出
 * 4. 裸 <table> を <div class="sp-table-scroll"> でラップ、既存 overflow-x-auto テーブルラッパーに sp-table-scroll を追加
 * 5. 読了目安時間（分）と本文内中盤CTA（pos=article_mid）の有無を算出
 */
export function prepareArticleForReading(
    html: string,
    options?: PrepareArticleOptions
): PrepareArticleResult {
    const safeHtml = html || '';
    const hasInlineMidCta = safeHtml.includes('pos=article_mid');

    if (!safeHtml.trim()) {
        return {
            html: safeHtml,
            tocItems: [],
            readingMinutes: 1,
            hasInlineMidCta,
        };
    }

    const unwrapped = unwrapSingleOuterContainer(safeHtml);
    let inner = unwrapped ? unwrapped.innerHtml : safeHtml;

    inner = removeStaticToc(inner);

    if (options?.hasStructuredFaq) {
        inner = removeTrailingFaqSection(inner);
    }

    const annotated = annotateHeadingsAndWrapTables(inner);
    const readingMinutes = calculateReadingMinutes(annotated.html);
    const finalHtml = unwrapped
        ? `${unwrapped.openTag}${annotated.html}${unwrapped.closeTag}`
        : annotated.html;

    return {
        html: finalHtml,
        tocItems: annotated.tocItems,
        readingMinutes,
        hasInlineMidCta,
    };
}
