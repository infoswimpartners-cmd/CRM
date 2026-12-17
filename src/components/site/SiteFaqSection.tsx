import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { FAQ_CATEGORIES, type FaqItem } from '@/lib/site/site-data';
import { FaqAccordion } from '@/components/site/FaqAccordion';
import { ScrollReveal } from '@/components/site/SiteMotion';

export interface SiteFaqSectionProps {
    items: FaqItem[];
    idPrefix: string;
    heading?: string;
    description?: string;
    id?: string;
    sectionBgClassName?: string;
}

/**
 * よくあるご質問（FAQ）共通セクション（トップページ・地域ページ統一）
 */
export function SiteFaqSection({
    items,
    idPrefix,
    heading = 'よくあるご質問',
    description,
    id,
    sectionBgClassName = 'bg-white/50 border-b border-[#E2EFF4]',
}: SiteFaqSectionProps) {
    const totalFaqCount = FAQ_CATEGORIES.reduce((s, c) => s + c.items.length, 0);

    return (
        <section id={id} className={`py-14 sm:py-24 lg:py-28 ${sectionBgClassName} scroll-mt-20`}>
            <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <ScrollReveal className="space-y-2">
                        <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                            FAQ
                        </p>
                        <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                            {heading}
                        </h2>
                        {description && (
                            <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                                {description}
                            </p>
                        )}
                    </ScrollReveal>
                    <Link
                        href="/faq"
                        className="group inline-flex items-center gap-1.5 text-sm font-bold text-[#0E4D64] hover:text-[#2D3748] shrink-0"
                    >
                        <span className="sp-num">全{totalFaqCount}件のQ&amp;Aを見る</span>
                        <ArrowRight
                            className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                            aria-hidden="true"
                        />
                    </Link>
                </div>

                <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] px-4 sm:px-6">
                    <FaqAccordion items={items} idPrefix={idPrefix} />
                </div>
            </div>
        </section>
    );
}
