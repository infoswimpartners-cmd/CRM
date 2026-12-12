import React from 'react';
import Link from 'next/link';
import { ArrowRight, Star } from 'lucide-react';
import type { SiteVoiceItem } from '@/lib/site/site-data';
import { ScrollReveal } from '@/components/site/SiteMotion';
import { SwipeCarousel } from '@/components/site/SwipeCarousel';

export interface SiteVoicesSectionProps {
    voices: SiteVoiceItem[];
    id?: string;
    sectionBgClassName?: string;
    subtitle?: string;
}

/**
 * 利用者の声（Voice）共通セクション（トップページ・地域ページ統一）
 * モバイル375pxでは SwipeCarousel でスワイプ閲覧、PCでは3カラムグリッドで表示。
 */
export function SiteVoicesSection({
    voices,
    id,
    sectionBgClassName = 'bg-transparent border-b border-[#CBE6F0]/80',
    subtitle = '実際にご受講いただいたお客様からお寄せいただいた感想です。',
}: SiteVoicesSectionProps) {
    if (voices.length === 0) return null;

    return (
        <section id={id} className={`py-14 sm:py-24 lg:py-28 ${sectionBgClassName} scroll-mt-20`}>
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 sm:space-y-10">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <ScrollReveal className="space-y-2">
                        <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                            Voice
                        </p>
                        <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                            レッスンを受講された方の声
                        </h2>
                        <p className="text-xs sm:text-sm text-[#475569]">{subtitle}</p>
                    </ScrollReveal>
                    <Link
                        href="/voices"
                        className="group inline-flex items-center gap-1.5 py-1 text-sm font-bold text-[#0E4D64] hover:text-[#2D3748] shrink-0"
                    >
                        <span>利用者の声一覧を見る</span>
                        <ArrowRight
                            className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                            aria-hidden="true"
                        />
                    </Link>
                </div>

                <SwipeCarousel
                    itemCount={voices.length}
                    label="利用者の声"
                    desktopGridClassName="md:grid-cols-3 md:gap-6"
                    swipeHint="左右にスワイプ、または矢印・ドットで他の感想をご覧いただけます"
                >
                    {voices.map((voice) => (
                        <Link
                            key={voice.slug}
                            href={`/voices/${voice.slug}`}
                            className="group snap-center shrink-0 w-[85vw] max-w-[330px] md:w-auto md:max-w-none bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-7 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col justify-between gap-5"
                        >
                            <div className="space-y-3.5">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="px-2.5 sm:px-3 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-[11px] sm:text-xs font-bold whitespace-nowrap">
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
                                <h3 className="text-base sm:text-lg font-bold text-[#2D3748] group-hover:text-[#0E4D64] transition-colors leading-snug">
                                    「{voice.title}」
                                </h3>
                                <p className="text-xs sm:text-sm text-[#475569] leading-relaxed line-clamp-4">
                                    {voice.summary}
                                </p>
                            </div>
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0E4D64] pt-3 border-t border-[#D6EAF2]">
                                <span>体験談を詳しく読む</span>
                                <ArrowRight
                                    className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                    aria-hidden="true"
                                />
                            </span>
                        </Link>
                    ))}
                </SwipeCarousel>
            </div>
        </section>
    );
}
