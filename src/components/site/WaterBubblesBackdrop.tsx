import React from 'react';

interface WaterBubblesBackdropProps {
    variant?: 'hero' | 'section' | 'cta';
}

interface BubbleSpec {
    id: string;
    left: string;
    top: string;
    size: number;
    duration: string;
    delay: string;
    tone: 'soft' | 'tint';
}

const HERO_BUBBLES: BubbleSpec[] = [
    { id: 'hb-1', left: '4%', top: '16%', size: 22, duration: '16s', delay: '-4s', tone: 'soft' },
    { id: 'hb-2', left: '9%', top: '72%', size: 36, duration: '21s', delay: '-11s', tone: 'tint' },
    { id: 'hb-3', left: '15%', top: '42%', size: 12, duration: '14s', delay: '-7s', tone: 'soft' },
    { id: 'hb-4', left: '24%', top: '86%', size: 18, duration: '17s', delay: '-2s', tone: 'tint' },
    { id: 'hb-5', left: '37%', top: '14%', size: 14, duration: '15s', delay: '-9s', tone: 'soft' },
    { id: 'hb-6', left: '44%', top: '84%', size: 28, duration: '22s', delay: '-14s', tone: 'tint' },
    { id: 'hb-7', left: '51%', top: '26%', size: 11, duration: '13s', delay: '-5s', tone: 'soft' },
    { id: 'hb-8', left: '61%', top: '88%', size: 20, duration: '18s', delay: '-12s', tone: 'soft' },
    { id: 'hb-9', left: '72%', top: '12%', size: 32, duration: '20s', delay: '-6s', tone: 'tint' },
    { id: 'hb-10', left: '84%', top: '20%', size: 14, duration: '15s', delay: '-15s', tone: 'soft' },
    { id: 'hb-11', left: '91%', top: '44%', size: 42, duration: '24s', delay: '-8s', tone: 'tint' },
    { id: 'hb-12', left: '94%', top: '76%', size: 18, duration: '16s', delay: '-3s', tone: 'soft' },
    { id: 'hb-13', left: '86%', top: '88%', size: 26, duration: '19s', delay: '-17s', tone: 'tint' },
    { id: 'hb-14', left: '48%', top: '62%', size: 15, duration: '16s', delay: '-10s', tone: 'soft' },
];

const SECTION_BUBBLES: BubbleSpec[] = [
    { id: 'sb-1', left: '5%', top: '22%', size: 28, duration: '19s', delay: '-6s', tone: 'tint' },
    { id: 'sb-2', left: '11%', top: '76%', size: 16, duration: '15s', delay: '-12s', tone: 'soft' },
    { id: 'sb-3', left: '22%', top: '14%', size: 12, duration: '14s', delay: '-3s', tone: 'soft' },
    { id: 'sb-4', left: '34%', top: '88%', size: 22, duration: '18s', delay: '-10s', tone: 'tint' },
    { id: 'sb-5', left: '66%', top: '16%', size: 14, duration: '16s', delay: '-8s', tone: 'soft' },
    { id: 'sb-6', left: '78%', top: '84%', size: 34, duration: '22s', delay: '-15s', tone: 'tint' },
    { id: 'sb-7', left: '89%', top: '28%', size: 20, duration: '17s', delay: '-4s', tone: 'soft' },
    { id: 'sb-8', left: '93%', top: '68%', size: 38, duration: '23s', delay: '-11s', tone: 'tint' },
    { id: 'sb-9', left: '84%', top: '52%', size: 11, duration: '13s', delay: '-2s', tone: 'soft' },
];

const CTA_BUBBLES: BubbleSpec[] = [
    { id: 'cb-1', left: '6%', top: '24%', size: 32, duration: '20s', delay: '-5s', tone: 'tint' },
    { id: 'cb-2', left: '12%', top: '72%', size: 16, duration: '15s', delay: '-11s', tone: 'soft' },
    { id: 'cb-3', left: '20%', top: '46%', size: 11, duration: '14s', delay: '-3s', tone: 'soft' },
    { id: 'cb-4', left: '28%', top: '82%', size: 24, duration: '18s', delay: '-14s', tone: 'tint' },
    { id: 'cb-5', left: '72%', top: '20%', size: 14, duration: '16s', delay: '-7s', tone: 'soft' },
    { id: 'cb-6', left: '80%', top: '78%', size: 28, duration: '21s', delay: '-13s', tone: 'tint' },
    { id: 'cb-7', left: '88%', top: '34%', size: 40, duration: '24s', delay: '-9s', tone: 'tint' },
    { id: 'cb-8', left: '93%', top: '64%', size: 18, duration: '17s', delay: '-4s', tone: 'soft' },
    { id: 'cb-9', left: '75%', top: '54%', size: 10, duration: '13s', delay: '-16s', tone: 'soft' },
];

/**
 * 背景に澄んだ水の泡を浮かべる装飾コンポーネント
 * pointer-events-none / aria-hidden で文字の可読性と操作性を邪魔せず清潔感を演出
 */
export function WaterBubblesBackdrop({ variant = 'section' }: WaterBubblesBackdropProps) {
    const bubbles =
        variant === 'hero'
            ? HERO_BUBBLES
            : variant === 'cta'
              ? CTA_BUBBLES
              : SECTION_BUBBLES;

    return (
        <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
        >
            {bubbles.map((b) => {
                const highlightSize = Math.max(3, Math.round(b.size * 0.24));
                return (
                    <span
                        key={b.id}
                        style={{
                            left: b.left,
                            top: b.top,
                            width: `${b.size}px`,
                            height: `${b.size}px`,
                            animationDuration: b.duration,
                            animationDelay: b.delay,
                        }}
                        className={`sp-bubble absolute rounded-full border ${
                            b.tone === 'tint'
                                ? 'border-[#6EC1DC]/45 bg-[#A5D8E8]/18'
                                : 'border-[#A5D8E8]/65 bg-white/55'
                        }`}
                    >
                        {/* 泡内側の右上に小さな白い光沢ハイライト */}
                        <span
                            style={{
                                width: `${highlightSize}px`,
                                height: `${highlightSize}px`,
                                top: '18%',
                                right: '20%',
                            }}
                            className="absolute rounded-full bg-white/90"
                        />
                    </span>
                );
            })}
        </div>
    );
}
