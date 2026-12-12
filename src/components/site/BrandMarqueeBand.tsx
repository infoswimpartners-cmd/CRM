import React from 'react';

const MARQUEE_WORDS = Array.from({ length: 8 });

/**
 * FV直下セクション区切り：SWIM PARTNERS 無限ループマーキー帯
 * トップページ・地域ページ共通
 */
export function BrandMarqueeBand() {
    return (
        <div className="relative z-10 bg-white/78 backdrop-blur-[2px] border-b border-[#D6EAF2] py-3.5 sm:py-4 overflow-hidden select-none">
            <div className="sp-marquee-track">
                <div className="flex items-center gap-8 sm:gap-12 pr-8 sm:pr-12">
                    {MARQUEE_WORDS.map((_, idx) => (
                        <span
                            key={`mq-a-${idx}`}
                            className="inline-flex items-center gap-8 sm:gap-12 text-[11px] sm:text-xs font-bold tracking-[0.28em] text-[#0E4D64]/75 uppercase whitespace-nowrap"
                        >
                            <span>SWIM PARTNERS</span>
                            <span className="w-1.5 h-1.5 rounded-full bg-[#A5D8E8]" aria-hidden="true" />
                        </span>
                    ))}
                </div>
                <div className="flex items-center gap-8 sm:gap-12 pr-8 sm:pr-12" aria-hidden="true">
                    {MARQUEE_WORDS.map((_, idx) => (
                        <span
                            key={`mq-b-${idx}`}
                            className="inline-flex items-center gap-8 sm:gap-12 text-[11px] sm:text-xs font-bold tracking-[0.28em] text-[#0E4D64]/75 uppercase whitespace-nowrap"
                        >
                            <span>SWIM PARTNERS</span>
                            <span className="w-1.5 h-1.5 rounded-full bg-[#A5D8E8]" />
                        </span>
                    ))}
                </div>
            </div>
        </div>
    );
}
