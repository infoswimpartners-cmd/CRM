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
