import type { Metadata } from 'next';
import Link from 'next/link';
import { Star, ArrowRight, MapPin } from 'lucide-react';
import { getPublishedVoices } from '@/lib/site/cms';
import { SITE_CONFIG } from '@/lib/site/site-data';
import { CtaSection } from '@/components/site/CtaSection';
import { EnrollmentStepsSection } from '@/components/site/SiteMotion';

export const revalidate = 300;

export const metadata: Metadata = {
    title: 'お客様の声・受講者の体験談',
    description:
        'Swim Partners（スイムパートナーズ）の出張水泳個人レッスンをご受講いただいたお子様・保護者様・大人のお客様の声一覧です。',
    alternates: {
        canonical: `${SITE_CONFIG.siteUrl}/voices`,
    },
};

export default async function VoicesIndexPage() {
    const voices = await getPublishedVoices();

    return (
        <>
            <section className="bg-white/60 backdrop-blur-[2px] border-b border-[#CBE6F0]/80 py-14 sm:py-20">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-4">
                    <p className="text-xs font-bold tracking-[0.2em] text-[#0E4D64] uppercase">
                        USER VOICE
                    </p>
                    <h1 className="text-3xl sm:text-4xl font-bold text-[#2D3748]">
                        お客様の声
                    </h1>
                    <p className="sp-body text-[#475569] max-w-2xl">
                        「2回でクロールが泳げるようになった」「進級テストに合格できた」など、実際にレッスンをご受講いただいた皆様からのご感想をご紹介します。
                    </p>
                </div>
            </section>

            <div className="bg-white/50">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {voices.map((voice) => (
                            <Link
                                key={voice.slug}
                                href={`/voices/${voice.slug}`}
                                className="group rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-7 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col justify-between gap-4"
                            >
                                <div className="space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <span className="px-3 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-xs font-bold whitespace-nowrap">
                                            {voice.customerLabel}
                                        </span>
                                        <div
                                            className="flex items-center gap-0.5 text-[#0E4D64]"
                                            aria-label={`評価 ${voice.rating} / 5`}
                                        >
                                            {Array.from({ length: voice.rating }).map((_, idx) => (
                                                <Star key={idx} className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                                            ))}
                                        </div>
                                    </div>
                                    <h2 className="text-lg font-bold text-[#2D3748] group-hover:text-[#0E4D64] transition-colors">
                                        「{voice.title}」
                                    </h2>
                                    <p className="text-sm text-[#475569] leading-relaxed">
                                        {voice.summary}
                                    </p>
                                </div>

                                <div className="pt-3 border-t border-[#D6EAF2] flex items-center justify-between text-xs">
                                    <span className="inline-flex items-center gap-1 text-[#475569]">
                                        <MapPin className="w-3.5 h-3.5 text-[#0E4D64] shrink-0" aria-hidden="true" />
                                        <span>{voice.areaLabel}</span>
                                    </span>
                                    <span className="inline-flex items-center gap-1 font-bold text-[#0E4D64]">
                                        <span>詳細を見る</span>
                                        <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200" aria-hidden="true" />
                                    </span>
                                </div>
                            </Link>
                        ))}
                    </div>
                </div>
            </div>

            <EnrollmentStepsSection variant="transparent" />

            <CtaSection pagePath="/voices" />
        </>
    );
}
