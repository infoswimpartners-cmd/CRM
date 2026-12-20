import { ChevronDown, List } from 'lucide-react';
import type { ArticleTocItem } from '@/lib/site/article-html';

interface ArticleTocProps {
    items: ArticleTocItem[];
}

/**
 * 記事本文の自動目次（H2見出し2件以上のときのみ表示）
 * ネイティブ <details open> によりスマホで1タップ開閉でき、JSなしで動作する。
 */
export function ArticleToc({ items }: ArticleTocProps) {
    if (items.length < 2) {
        return null;
    }

    return (
        <aside
            aria-label="記事の目次"
            className="rounded-2xl border border-[#CBE6F0] bg-[#F4FAFC]/90 overflow-hidden"
        >
            <details open className="group">
                <summary className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:bg-[#E6F4F9]/70 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-[#0E4D64]">
                    <span className="flex items-center gap-2 min-w-0 flex-1">
                        <List
                            className="w-4 h-4 text-[#0E4D64] shrink-0"
                            aria-hidden="true"
                        />
                        <span className="text-sm sm:text-[15px] font-bold text-[#2D3748] leading-snug">
                            この記事の目次
                            <span className="ml-1.5 text-xs font-medium text-[#475569] sp-num tabular-nums whitespace-nowrap">
                                （全{items.length}項目）
                            </span>
                        </span>
                    </span>
                    <span
                        aria-hidden="true"
                        className="w-7 h-7 rounded-full bg-white border border-[#D6EAF2] flex items-center justify-center shrink-0 text-[#0E4D64]"
                    >
                        <ChevronDown className="w-4 h-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-open:rotate-180" />
                    </span>
                </summary>

                <nav
                    aria-label="この記事の目次"
                    className="px-3 sm:px-5 pb-4 pt-1.5 border-t border-[#D6EAF2]/80"
                >
                    <ol className="divide-y divide-[#E2EFF4]">
                        {items.map((item, idx) => (
                            <li key={item.id}>
                                <a
                                    href={`#${item.id}`}
                                    className="flex items-baseline gap-3 px-2.5 sm:px-3 py-2.5 rounded-lg text-[14px] sm:text-[15px] text-[#2D3748] leading-snug hover:bg-white hover:text-[#0E4D64] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-[#0E4D64]"
                                >
                                    <span className="sp-num tabular-nums text-xs font-bold text-[#0E4D64] shrink-0">
                                        {String(idx + 1).padStart(2, '0')}
                                    </span>
                                    <span className="min-w-0 flex-1 break-words">
                                        {item.text}
                                    </span>
                                </a>
                            </li>
                        ))}
                    </ol>
                </nav>
            </details>
        </aside>
    );
}
