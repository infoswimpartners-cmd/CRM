import React from 'react';

interface MemberArticleBodyProps {
    contentMd: string;
    contentHtml?: string;
}

const EMOJI_STRIP_REGEX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;

function stripEmoji(text: string): string {
    return text.replace(EMOJI_STRIP_REGEX, '').trim();
}

function isSafeHref(href: string): boolean {
    return (
        href.startsWith('https://') ||
        href.startsWith('http://') ||
        href.startsWith('/')
    );
}

/**
 * インラインMarkdown（**太字**, `コード`, [リンク](url)）をReact要素として描画
 */
function renderInline(text: string): React.ReactNode[] {
    const cleaned = stripEmoji(text);
    const nodes: React.ReactNode[] = [];
    const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;

    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let keyIdx = 0;

    while ((match = tokenRegex.exec(cleaned)) !== null) {
        if (match.index > lastIndex) {
            nodes.push(cleaned.slice(lastIndex, match.index));
        }

        const token = match[0];
        if (token.startsWith('**') && token.endsWith('**')) {
            nodes.push(
                <strong key={`b-${keyIdx++}`} className="font-bold text-[#2D3748]">
                    {token.slice(2, -2)}
                </strong>
            );
        } else if (token.startsWith('`') && token.endsWith('`')) {
            nodes.push(
                <code
                    key={`c-${keyIdx++}`}
                    className="px-1.5 py-0.5 rounded bg-[#F3EFEA] text-[#0E4D64] text-[13px] font-mono"
                >
                    {token.slice(1, -1)}
                </code>
            );
        } else if (token.startsWith('[')) {
            const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
            if (linkMatch) {
                const label = linkMatch[1];
                const url = linkMatch[2].trim();
                if (isSafeHref(url)) {
                    const isExternal = url.startsWith('http');
                    nodes.push(
                        <a
                            key={`a-${keyIdx++}`}
                            href={url}
                            target={isExternal ? '_blank' : undefined}
                            rel={isExternal ? 'noopener noreferrer' : undefined}
                            className="text-[#0E4D64] font-semibold underline underline-offset-4 hover:opacity-80"
                        >
                            {label}
                        </a>
                    );
                } else {
                    nodes.push(label);
                }
            } else {
                nodes.push(token);
            }
        }

        lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < cleaned.length) {
        nodes.push(cleaned.slice(lastIndex));
    }

    return nodes;
}

/**
 * Markdown未登録時のHTMLからの安全なプレーンテキスト抽出フォールバック
 */
function htmlToFallbackBlocks(html: string): string[] {
    const withLineBreaks = html
        .replace(/<\/(h1|h2|h3|h4|p|li|div|section|article|blockquote)>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '');

    return withLineBreaks
        .split(/\n+/)
        .map((line) => stripEmoji(line.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim()))
        .filter(Boolean);
}

/**
 * dangerouslySetInnerHTML を使わずに記事本文をLPデザイン基準で安全に描画するレンダラー
 */
export default function MemberArticleBody({ contentMd, contentHtml = '' }: MemberArticleBodyProps) {
    const trimmedMd = (contentMd || '').trim();

    if (!trimmedMd && contentHtml) {
        const blocks = htmlToFallbackBlocks(contentHtml);
        return (
            <div className="space-y-4">
                {blocks.map((block, idx) => (
                    <p
                        key={idx}
                        className="text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#2D3748]"
                    >
                        {block}
                    </p>
                ))}
            </div>
        );
    }

    const lines = trimmedMd.replace(/\r\n/g, '\n').split('\n');
    const elements: React.ReactNode[] = [];
    let idx = 0;

    while (idx < lines.length) {
        const rawLine = lines[idx];
        const line = rawLine.trim();

        if (!line) {
            idx += 1;
            continue;
        }

        // 水平線
        if (/^(-{3,}|\*{3,})$/.test(line)) {
            elements.push(<hr key={`hr-${idx}`} className="my-6 border-[#E6E2DC]" />);
            idx += 1;
            continue;
        }

        // 見出し（H1/H2/H3/H4）
        const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
        if (headingMatch) {
            const headingLevel = headingMatch[1].length;
            const text = stripEmoji(headingMatch[2]);
            if (headingLevel <= 2) {
                elements.push(
                    <h2
                        key={`h2-${idx}`}
                        className="member-heading pt-4 pb-2 border-b border-[#E6E2DC] text-lg sm:text-xl font-bold text-[#2D3748]"
                    >
                        {renderInline(text)}
                    </h2>
                );
            } else if (headingLevel === 3) {
                elements.push(
                    <h3
                        key={`h3-${idx}`}
                        className="member-heading pt-2 text-base sm:text-lg font-bold text-[#0E4D64]"
                    >
                        {renderInline(text)}
                    </h3>
                );
            } else {
                elements.push(
                    <h4 key={`h4-${idx}`} className="member-heading text-sm sm:text-base font-bold text-[#2D3748]">
                        {renderInline(text)}
                    </h4>
                );
            }
            idx += 1;
            continue;
        }

        // 引用ブロック
        if (line.startsWith('>')) {
            const quoteLines: string[] = [];
            while (idx < lines.length && lines[idx].trim().startsWith('>')) {
                quoteLines.push(lines[idx].trim().replace(/^>\s?/, ''));
                idx += 1;
            }
            elements.push(
                <blockquote
                    key={`bq-${idx}`}
                    className="rounded-xl bg-[#FAF9F6] border border-[#E6E2DC] border-l-4 border-l-[#0E4D64] p-4 text-[15px] leading-[1.85] tracking-[0.02em] text-[#2D3748]"
                >
                    {quoteLines.map((qLine, qIdx) => (
                        <p key={qIdx} className={qIdx > 0 ? 'mt-2' : ''}>
                            {renderInline(qLine)}
                        </p>
                    ))}
                </blockquote>
            );
            continue;
        }

        // テーブル（Markdown | col |）
        if (line.startsWith('|') && line.includes('|', 1)) {
            const tableRows: string[][] = [];
            while (idx < lines.length && lines[idx].trim().startsWith('|')) {
                const rowText = lines[idx].trim();
                const cells = rowText
                    .slice(1, rowText.endsWith('|') ? -1 : undefined)
                    .split('|')
                    .map((c) => c.trim());
                if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) {
                    tableRows.push(cells);
                }
                idx += 1;
            }
            if (tableRows.length > 0) {
                const [head, ...body] = tableRows;
                elements.push(
                    <div key={`tbl-${idx}`} className="overflow-x-auto rounded-xl border border-[#E6E2DC]">
                        <table className="w-full text-left text-sm border-collapse">
                            <thead className="bg-[#F3EFEA] text-[#0E4D64]">
                                <tr>
                                    {head.map((cell, cIdx) => (
                                        <th key={cIdx} className="px-3.5 py-2.5 font-bold border-b border-[#E6E2DC]">
                                            {renderInline(cell)}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-[#E6E2DC]">
                                {body.map((r, rIdx) => (
                                    <tr key={rIdx}>
                                        {r.map((cell, cIdx) => (
                                            <td key={cIdx} className="px-3.5 py-2.5 text-[#2D3748]">
                                                {renderInline(cell)}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                );
            }
            continue;
        }

        // 箇条書きリスト
        if (/^[-*・]\s+/.test(line)) {
            const listItems: string[] = [];
            while (idx < lines.length && /^[-*・]\s+/.test(lines[idx].trim())) {
                listItems.push(lines[idx].trim().replace(/^[-*・]\s+/, ''));
                idx += 1;
            }
            elements.push(
                <ul
                    key={`ul-${idx}`}
                    className="rounded-xl bg-[#FAF9F6] border border-[#E6E2DC] p-4 space-y-2 list-disc list-inside"
                >
                    {listItems.map((item, liIdx) => (
                        <li
                            key={liIdx}
                            className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#2D3748]"
                        >
                            {renderInline(item)}
                        </li>
                    ))}
                </ul>
            );
            continue;
        }

        // 番号付きリスト
        if (/^\d+\.\s+/.test(line)) {
            const listItems: string[] = [];
            while (idx < lines.length && /^\d+\.\s+/.test(lines[idx].trim())) {
                listItems.push(lines[idx].trim().replace(/^\d+\.\s+/, ''));
                idx += 1;
            }
            elements.push(
                <ol
                    key={`ol-${idx}`}
                    className="rounded-xl bg-[#FAF9F6] border border-[#E6E2DC] p-4 space-y-2 list-decimal list-inside"
                >
                    {listItems.map((item, liIdx) => (
                        <li
                            key={liIdx}
                            className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#2D3748]"
                        >
                            {renderInline(item)}
                        </li>
                    ))}
                </ol>
            );
            continue;
        }

        // 通常の段落
        const paraLines: string[] = [];
        while (
            idx < lines.length &&
            lines[idx].trim() &&
            !/^(#{1,4}\s+|[-*・]\s+|\d+\.\s+|>\s?|-{3,}|\*{3,}|\|)/.test(lines[idx].trim())
        ) {
            paraLines.push(lines[idx].trim());
            idx += 1;
        }
        elements.push(
            <p
                key={`p-${idx}`}
                className="text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#2D3748]"
            >
                {renderInline(paraLines.join(' '))}
            </p>
        );
    }

    return <div className="space-y-4">{elements}</div>;
}
