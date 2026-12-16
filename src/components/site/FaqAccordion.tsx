import { Plus } from 'lucide-react';
import type { FaqItem } from '@/lib/site/site-data';

interface FaqAccordionProps {
    items: FaqItem[];
    idPrefix?: string;
}

/**
 * 1px水平罫線によるネイティブ <details>/<summary> アコーディオン
 * + から × への回転と高さアニメーションを cubic-bezier(0.22, 1, 0.36, 1) で滑らかに動作
 */
export function FaqAccordion({ items, idPrefix = 'faq' }: FaqAccordionProps) {
    return (
        <div className="divide-y divide-[#D6EAF2]">
            {items.map((item, idx) => (
                <details key={`${idPrefix}-${idx}`} className="group">
                    <summary className="flex items-start justify-between gap-3 sm:gap-4 min-h-[56px] py-4 sm:py-5 px-2 sm:px-3 cursor-pointer list-none hover:bg-[#F4FAFC] transition-colors duration-200 rounded-xl focus-visible:outline-2 focus-visible:outline-[#0E4D64]">
                        <div className="flex items-baseline gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                            <span
                                aria-hidden="true"
                                className="sp-num text-sm sm:text-base font-bold text-[#0E4D64] shrink-0"
                            >
                                Q.
                            </span>
                            <span className="text-[14px] sm:text-base font-bold text-[#2D3748] leading-relaxed">
                                {item.question}
                            </span>
                        </div>
                        <span
                            aria-hidden="true"
                            className="w-7 h-7 rounded-full bg-[#E6F4F9] flex items-center justify-center shrink-0 mt-0.5 text-[#0E4D64]"
                        >
                            <Plus
                                className="w-4 h-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-open:rotate-45"
                            />
                        </span>
                    </summary>
                    <div className="pb-5 sm:pb-6 pt-1 pl-7 sm:pl-11 pr-2 sm:pr-3 text-sm sm:text-[15px] text-[#475569] leading-[1.8]">
                        <p className="whitespace-pre-line">{item.answer}</p>
                    </div>
                </details>
            ))}
        </div>
    );
}
