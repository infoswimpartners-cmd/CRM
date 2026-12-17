'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface SwipeCarouselProps {
    children: React.ReactNode;
    itemCount: number;
    label: string;
    desktopGridClassName: string;
    swipeHint?: string;
}

/**
 * スマホ幅（md未満）では横スナップカルーセル＋操作ボタン・ドットインジケータを表示し、
 * デスクトップ幅（md以上）では通常のグリッド表示に切り替えるレスポンシブコンポーネント。
 */
export function SwipeCarousel({
    children,
    itemCount,
    label,
    desktopGridClassName,
    swipeHint,
}: SwipeCarouselProps) {
    const trackRef = useRef<HTMLDivElement>(null);
    const [activeIndex, setActiveIndex] = useState(0);

    const handleScroll = useCallback(() => {
        const track = trackRef.current;
        if (!track) return;
        const items = Array.from(track.children) as HTMLElement[];
        if (items.length === 0) return;

        // トラックの現在スクロール位置（左パディング考慮）に最も近いカードを判定
        const scrollLeft = track.scrollLeft;
        const firstOffset = items[0].offsetLeft;
        let closestIdx = 0;
        let minDistance = Infinity;

        items.forEach((el, idx) => {
            const distance = Math.abs(el.offsetLeft - firstOffset - scrollLeft);
            if (distance < minDistance) {
                minDistance = distance;
                closestIdx = idx;
            }
        });

        setActiveIndex(closestIdx);
    }, []);

    useEffect(() => {
        const track = trackRef.current;
        if (!track) return;

        track.addEventListener('scroll', handleScroll, { passive: true });
        return () => {
            track.removeEventListener('scroll', handleScroll);
        };
    }, [handleScroll]);

    const scrollToIndex = (index: number) => {
        const track = trackRef.current;
        if (!track) return;
        const items = Array.from(track.children) as HTMLElement[];
        const clamped = Math.max(0, Math.min(index, items.length - 1));
        const target = items[clamped];
        if (!target) return;

        const firstOffset = items[0]?.offsetLeft ?? 0;
        track.scrollTo({
            left: target.offsetLeft - firstOffset,
            behavior: 'smooth',
        });
        setActiveIndex(clamped);
    };

    return (
        <div className="space-y-3">
            <div
                ref={trackRef}
                role="region"
                aria-label={`${label}の一覧`}
                className={`flex overflow-x-auto snap-x snap-mandatory gap-4 -mx-4 px-4 pb-2 sp-no-scrollbar md:mx-0 md:px-0 md:pb-0 md:grid md:overflow-visible ${desktopGridClassName}`}
            >
                {children}
            </div>

            {itemCount > 1 && (
                <div className="md:hidden space-y-1.5">
                    <div className="flex items-center justify-between gap-3 pt-1">
                        <button
                            type="button"
                            onClick={() => scrollToIndex(activeIndex - 1)}
                            disabled={activeIndex === 0}
                            aria-label={`前の${label}`}
                            className="w-11 h-11 shrink-0 rounded-full border border-[#D6EAF2] bg-white text-[#0E4D64] flex items-center justify-center transition-colors hover:bg-[#EDF7FB] disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                        </button>

                        <div
                            className="flex items-center justify-center gap-1"
                            role="tablist"
                            aria-label={`${label}のスライド切替`}
                        >
                            {Array.from({ length: itemCount }).map((_, idx) => {
                                const isActive = idx === activeIndex;
                                return (
                                    <button
                                        key={idx}
                                        type="button"
                                        role="tab"
                                        aria-selected={isActive}
                                        aria-label={`${label} ${idx + 1} / ${itemCount}`}
                                        onClick={() => scrollToIndex(idx)}
                                        className="min-w-[28px] min-h-[44px] flex items-center justify-center focus-visible:outline-2 focus-visible:outline-[#0E4D64] rounded-full"
                                    >
                                        <span
                                            className={`block h-2.5 rounded-full transition-all duration-300 ${
                                                isActive
                                                    ? 'w-5 bg-[#0E4D64]'
                                                    : 'w-2.5 bg-[#CBE6F0] hover:bg-[#93CDE2]'
                                            }`}
                                        />
                                    </button>
                                );
                            })}
                        </div>

                        <button
                            type="button"
                            onClick={() => scrollToIndex(activeIndex + 1)}
                            disabled={activeIndex >= itemCount - 1}
                            aria-label={`次の${label}`}
                            className="w-11 h-11 shrink-0 rounded-full border border-[#D6EAF2] bg-white text-[#0E4D64] flex items-center justify-center transition-colors hover:bg-[#EDF7FB] disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            <ChevronRight className="w-5 h-5" aria-hidden="true" />
                        </button>
                    </div>

                    {swipeHint && (
                        <p className="text-center text-[11px] text-[#475569]">
                            {swipeHint}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
