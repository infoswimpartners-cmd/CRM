'use client';

import React from 'react';
import {
    motion,
    useReducedMotion,
    useScroll,
    useTransform,
} from 'framer-motion';

interface BackgroundBubbleSpec {
    id: string;
    left: string;
    size: number;
    duration: string;
    delay: string;
    variant: 'left' | 'right';
    tone: 'ring' | 'soft';
}

/**
 * 背景専用の澄んだ気泡（14個に厳選し、写真や文字を邪魔しないバランスで配置）
 */
const DIVE_BUBBLES: BackgroundBubbleSpec[] = [
    { id: 'dive-b1', left: '5%', size: 42, duration: '24s', delay: '-4s', variant: 'left', tone: 'soft' },
    { id: 'dive-b2', left: '11%', size: 18, duration: '18s', delay: '-11s', variant: 'right', tone: 'ring' },
    { id: 'dive-b3', left: '17%', size: 30, duration: '22s', delay: '-16s', variant: 'left', tone: 'ring' },
    { id: 'dive-b4', left: '25%', size: 14, duration: '17s', delay: '-7s', variant: 'right', tone: 'soft' },
    { id: 'dive-b5', left: '33%', size: 24, duration: '21s', delay: '-13s', variant: 'left', tone: 'soft' },
    { id: 'dive-b6', left: '44%', size: 16, duration: '19s', delay: '-5s', variant: 'right', tone: 'ring' },
    { id: 'dive-b7', left: '54%', size: 36, duration: '27s', delay: '-19s', variant: 'left', tone: 'soft' },
    { id: 'dive-b8', left: '65%', size: 15, duration: '18s', delay: '-9s', variant: 'right', tone: 'ring' },
    { id: 'dive-b9', left: '74%', size: 28, duration: '23s', delay: '-15s', variant: 'left', tone: 'soft' },
    { id: 'dive-b10', left: '82%', size: 48, duration: '29s', delay: '-12s', variant: 'right', tone: 'soft' },
    { id: 'dive-b11', left: '88%', size: 20, duration: '20s', delay: '-3s', variant: 'left', tone: 'ring' },
    { id: 'dive-b12', left: '94%', size: 32, duration: '25s', delay: '-17s', variant: 'right', tone: 'ring' },
    { id: 'dive-b13', left: '8%', size: 22, duration: '21s', delay: '-20s', variant: 'right', tone: 'ring' },
    { id: 'dive-b14', left: '91%', size: 14, duration: '16s', delay: '-8s', variant: 'left', tone: 'ring' },
];

function BackgroundBubble({
    spec,
    staticTopPct,
}: {
    spec: BackgroundBubbleSpec;
    staticTopPct: number;
}) {
    const highlightSize = Math.max(3, Math.round(spec.size * 0.24));
    const secondaryDot = Math.max(2, Math.round(spec.size * 0.12));

    return (
        <span
            style={{
                left: spec.left,
                top: 0,
                ['--sp-static-top' as string]: `${staticTopPct}%`,
                width: `${spec.size}px`,
                height: `${spec.size}px`,
                animationName:
                    spec.variant === 'left'
                        ? 'sp-bubble-rise-left'
                        : 'sp-bubble-rise-right',
                animationDuration: spec.duration,
                animationDelay: spec.delay,
            }}
            className={`sp-bubble-global absolute rounded-full border ${
                spec.tone === 'ring'
                    ? 'border-[#58B5D3]/50 bg-white/50'
                    : 'border-[#70C2DC]/45 bg-[#9ED6E8]/22'
            }`}
        >
            {/* 右上の光沢ハイライト */}
            <span
                style={{
                    width: `${highlightSize}px`,
                    height: `${highlightSize}px`,
                    top: '18%',
                    right: '20%',
                }}
                className="absolute rounded-full bg-white/90"
            />
            {/* 左下の微細な反射 */}
            {spec.size >= 18 && (
                <span
                    style={{
                        width: `${secondaryDot}px`,
                        height: `${secondaryDot}px`,
                        bottom: '22%',
                        left: '24%',
                    }}
                    className="absolute rounded-full bg-white/65"
                />
            )}
        </span>
    );
}

/**
 * スクロール連動「海の中へ潜っていく」背景演出コンポーネント
 * - すべての要素を z-0 の背面固定レイヤーに統一し、写真や文字の手前に被らない
 * - スクロールに応じて海の色深度が深まり、水面の光が上へ遠ざかり、14個の泡がパララックスで昇る
 */
export function UnderwaterAmbientLayer() {
    const shouldReduceMotion = useReducedMotion();
    const { scrollYProgress } = useScroll();

    // 水面付近(#F5FAFC) → 浅瀬(#EAF6FB) → 中層(#DCEFF8) → 静かな海中(#CCE7F3)
    const depthBackground = useTransform(
        scrollYProgress,
        [0, 0.28, 0.62, 1],
        ['#F5FAFC', '#EAF6FB', '#DCEFF8', '#CCE7F3']
    );

    // 潜るにつれて水面の光が上へ遠ざかり、淡く消えていく
    const surfaceLightY = useTransform(scrollYProgress, [0, 1], [0, -160]);
    const surfaceLightOpacity = useTransform(scrollYProgress, [0, 0.65, 1], [0.95, 0.45, 0.2]);

    // 背景泡の上昇パララックス
    const bubblesParallaxY = useTransform(scrollYProgress, [0, 1], [0, -90]);

    return (
        <div
            aria-hidden="true"
            className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden"
        >
            {/* 1. スクロール連動の海の深度背景カラー */}
            <motion.div
                className="absolute inset-0"
                style={{
                    backgroundColor: shouldReduceMotion ? '#EEF7FA' : depthBackground,
                }}
            />

            {/* 2. 水面から差し込むやわらかな光の筋＆ゆらぎ（潜るほど上へ遠ざかる） */}
            <motion.div
                className="absolute inset-x-0 top-0 h-[440px]"
                style={
                    shouldReduceMotion
                        ? { opacity: 0.7 }
                        : { y: surfaceLightY, opacity: surfaceLightOpacity }
                }
            >
                <div
                    className="sp-caustic absolute -top-28 left-[5%] w-[62vw] max-w-[780px] h-[340px] rounded-full opacity-80"
                    style={{
                        background:
                            'radial-gradient(ellipse at center, rgba(255,255,255,0.92) 0%, rgba(165,216,232,0.24) 50%, rgba(245,250,252,0) 78%)',
                    }}
                />
                <div
                    className="sp-caustic absolute -top-20 right-[4%] w-[52vw] max-w-[660px] h-[300px] rounded-full opacity-70"
                    style={{
                        animationDelay: '-8s',
                        background:
                            'radial-gradient(ellipse at center, rgba(255,255,255,0.85) 0%, rgba(165,216,232,0.2) 52%, rgba(245,250,252,0) 78%)',
                    }}
                />
                {/* 斜めに差し込む穏やかなサンビーム2本 */}
                <div
                    className="absolute -top-24 left-[18%] w-40 sm:w-64 h-[420px] -rotate-12 opacity-45"
                    style={{
                        background:
                            'linear-gradient(180deg, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0.18) 55%, rgba(255,255,255,0) 100%)',
                    }}
                />
                <div
                    className="absolute -top-20 right-[22%] w-32 sm:w-52 h-[380px] rotate-12 opacity-35"
                    style={{
                        background:
                            'linear-gradient(180deg, rgba(255,255,255,0.68) 0%, rgba(165,216,232,0.16) 55%, rgba(255,255,255,0) 100%)',
                    }}
                />
            </motion.div>

            {/* 3. 背景で静かに動く控えめな気泡（14個＋スクロールパララックス） */}
            <motion.div
                className="absolute inset-0"
                style={shouldReduceMotion ? undefined : { y: bubblesParallaxY }}
            >
                {DIVE_BUBBLES.map((spec, idx) => (
                    <BackgroundBubble
                        key={spec.id}
                        spec={spec}
                        staticTopPct={((idx * 17 + 10) % 82) + 8}
                    />
                ))}
            </motion.div>
        </div>
    );
}
