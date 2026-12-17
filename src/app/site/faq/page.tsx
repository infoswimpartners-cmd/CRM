import type { Metadata } from 'next';
import { FAQ_CATEGORIES, SITE_CONFIG } from '@/lib/site/site-data';
import { FaqAccordion } from '@/components/site/FaqAccordion';
import { CtaSection } from '@/components/site/CtaSection';
import { EnrollmentStepsSection } from '@/components/site/SiteMotion';

export const metadata: Metadata = {
    title: 'よくあるご質問（Q&A）',
    description:
        'Swim Partners（スイムパートナーズ）の出張水泳個人レッスンに関するよくあるご質問。お子様の進級・水恐怖症、大人の泳ぎ直し、お支払い・振替規定、公営プールの利用ルールまで回答します。',
    alternates: {
        canonical: `${SITE_CONFIG.siteUrl}/faq`,
    },
};

export default function FaqPage() {
    const allItems = FAQ_CATEGORIES.flatMap((c) => c.items);

    const faqJsonLd = {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: allItems.map((item) => ({
            '@type': 'Question',
            name: item.question,
            acceptedAnswer: {
                '@type': 'Answer',
                text: item.answer,
            },
        })),
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
            />

            <section className="bg-white/60 backdrop-blur-[2px] border-b border-[#CBE6F0]/80 py-14 sm:py-20">
                <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-4">
                    <p className="text-xs font-bold tracking-[0.2em] text-[#0E4D64] uppercase">
                        CONCIERGE DESK｜Q&amp;A
                    </p>
                    <h1 className="text-3xl sm:text-4xl font-bold text-[#2D3748]">
                        よくあるご質問
                    </h1>
                    <p className="sp-body text-[#475569]">
                        体験レッスン前の疑問や、料金・振替・公営プールの利用ルールについてまとめました。掲載のないご質問は公式LINEよりお気軽にご相談ください。
                    </p>

                    <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-2 sp-no-scrollbar">
                        {FAQ_CATEGORIES.map((cat) => (
                            <a
                                key={cat.id}
                                href={`#${cat.id}`}
                                className="inline-flex items-center min-h-[40px] px-4 py-2 rounded-full bg-white/94 border border-[#D6EAF2] hover:border-[#0E4D64] hover:bg-[#E6F4F9] text-xs sm:text-sm font-bold text-[#2D3748] hover:text-[#0E4D64] whitespace-nowrap shrink-0 transition-colors"
                            >
                                {cat.label}
                            </a>
                        ))}
                    </div>
                </div>
            </section>

            <div className="bg-white/50">
                <div className="max-w-4xl mx-auto px-4 sm:px-6 py-14 sm:py-20 space-y-14">
                    {FAQ_CATEGORIES.map((category) => (
                        <section key={category.id} id={category.id} className="space-y-4 scroll-mt-24">
                            <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                                {category.label}
                            </h2>
                            <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] px-4 sm:px-6">
                                <FaqAccordion items={category.items} idPrefix={category.id} />
                            </div>
                        </section>
                    ))}
                </div>
            </div>

            <EnrollmentStepsSection variant="white" />

            <CtaSection pagePath="/faq" />
        </>
    );
}
