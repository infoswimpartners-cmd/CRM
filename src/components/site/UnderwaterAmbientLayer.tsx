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
    depth: 'far' | 'mid' | 'near';
}

/**
 * 3層パララックスで立体的に浮かび上がる澄んだ気泡（20個）
 * - 文字や主役ビジュアルの視認性を保つため、主に左右の余白帯へ配置
 */
const DIVE_BUBBLES: BackgroundBubbleSpec[] = [
    // 奥レイヤー（far）：小さく控えめに漂う気泡
    { id: 'dive-far-1', left: '14%', size: 12, duration: '28s', delay: '-4s', variant: 'left', tone: 'soft', depth: 'far' },
    { id: 'dive-far-2', left: '28%', size: 10, duration: '31s', delay: '-15s', variant: 'right', tone: 'soft', depth: 'far' },
    { id: 'dive-far-3', left: '68%', size: 13, duration: '29s', delay: '-9s', variant: 'left', tone: 'soft', depth: 'far' },
    { id: 'dive-far-4', left: '84%', size: 11, duration: '32s', delay: '-21s', variant: 'right', tone: 'soft', depth: 'far' },
    { id: 'dive-far-5', left: '42%', size: 12, duration: '30s', delay: '-12s', variant: 'left', tone: 'ring', depth: 'far' },
    { id: 'dive-far-6', left: '57%', size: 14, duration: '27s', delay: '-24s', variant: 'right', tone: 'soft', depth: 'far' },

    // 中層レイヤー（mid）：標準サイズの輪郭が澄んだ気泡
    { id: 'dive-mid-1', left: '6%', size: 22, duration: '22s', delay: '-6s', variant: 'left', tone: 'ring', depth: 'mid' },
    { id: 'dive-mid-2', left: '16%', size: 26, duration: '24s', delay: '-16s', variant: 'right', tone: 'soft', depth: 'mid' },
    { id: 'dive-mid-3', left: '22%', size: 19, duration: '21s', delay: '-11s', variant: 'left', tone: 'ring', depth: 'mid' },
    { id: 'dive-mid-4', left: '78%', size: 24, duration: '23s', delay: '-3s', variant: 'right', tone: 'ring', depth: 'mid' },
    { id: 'dive-mid-5', left: '87%', size: 28, duration: '25s', delay: '-18s', variant: 'left', tone: 'soft', depth: 'mid' },
    { id: 'dive-mid-6', left: '93%', size: 20, duration: '20s', delay: '-8s', variant: 'right', tone: 'ring', depth: 'mid' },
    { id: 'dive-mid-7', left: '11%', size: 24, duration: '24s', delay: '-20s', variant: 'right', tone: 'ring', depth: 'mid' },
    { id: 'dive-mid-8', left: '90%', size: 26, duration: '22s', delay: '-13s', variant: 'left', tone: 'soft', depth: 'mid' },

    // 手前レイヤー（near）：スクロールで大きく上へ抜ける大きめの気泡
    { id: 'dive-near-1', left: '4%', size: 42, duration: '18s', delay: '-5s', variant: 'left', tone: 'soft', depth: 'near' },
    { id: 'dive-near-2', left: '9%', size: 36, duration: '17s', delay: '-12s', variant: 'right', tone: 'ring', depth: 'near' },
    { id: 'dive-near-3', left: '18%', size: 46, duration: '19s', delay: '-9s', variant: 'left', tone: 'ring', depth: 'near' },
    { id: 'dive-near-4', left: '82%', size: 44, duration: '18s', delay: '-15s', variant: 'right', tone: 'soft', depth: 'near' },
    { id: 'dive-near-5', left: '91%', size: 52, duration: '20s', delay: '-7s', variant: 'left', tone: 'soft', depth: 'near' },
    { id: 'dive-near-6', left: '95%', size: 38, duration: '17s', delay: '-2s', variant: 'right', tone: 'ring', depth: 'near' },
];

const FAR_BUBBLES = DIVE_BUBBLES.filter((b) => b.depth === 'far');
const MID_BUBBLES = DIVE_BUBBLES.filter((b) => b.depth === 'mid');
const NEAR_BUBBLES = DIVE_BUBBLES.filter((b) => b.depth === 'near');

function BackgroundBubble({
    spec,
    staticTopPct,
}: {
    spec: BackgroundBubbleSpec;
    staticTopPct: number;
}) {
    const highlightSize = Math.max(3, Math.round(spec.size * 0.24));
    const secondaryDot = Math.max(2, Math.round(spec.size * 0.12));

    // 奥行きに応じて境界線・塗りの存在感を調整
    const toneClass =
        spec.depth === 'far'
            ? 'border-[#5CB6D6]/35 bg-[#D4EEF8]/20 opacity-50'
            : spec.depth === 'mid'
              ? spec.tone === 'ring'
                  ? 'border-[#3FA6CB]/55 bg-white/45 opacity-80'
                  : 'border-[#5AB7D8]/45 bg-[#BCE5F4]/30 opacity-75'
              : spec.tone === 'ring'
                ? 'border-[#2E98BF]/60 bg-white/50 shadow-[inset_0_0_12px_rgba(255,255,255,0.55)] opacity-90'
                : 'border-[#48AED2]/50 bg-[#AEE0F2]/28 shadow-[inset_0_0_14px_rgba(255,255,255,0.45)] opacity-85';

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
            className={`sp-bubble-global absolute rounded-full border ${toneClass}`}
        >
            {/* 右上の光沢ハイライト */}
            <span
                style={{
                    width: `${highlightSize}px`,
                    height: `${highlightSize}px`,
                    top: '18%',
                    right: '20%',
                }}
                className="absolute rounded-full bg-white/95"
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
                    className="absolute rounded-full bg-white/75"
                />
            )}
        </span>
    );
}

/**
 * スクロール連動「海の中へ潜っていく」背景演出コンポーネント
 * - すべて z-0 の背面固定レイヤーで展開し、記事やボタンの可読性を保ちながら水深感を強める
 * - スクロールに応じて水面(#F3FAFD)→浅瀬(#D9F0FA)→中層(#B5E1F3)→深層(#8CCCE7)へ段階変化
 */
export function UnderwaterAmbientLayer() {
    const shouldReduceMotion = useReducedMotion();
    const { scrollYProgress } = useScroll();

    // 水深に応じた背景グラデーション色変化（スクロールするほど青みが増す）
    const depthBackground = useTransform(
        scrollYProgress,
        [0, 0.26, 0.58, 1],
        ['#F3FAFD', '#D9F0FA', '#B5E1F3', '#8CCCE7']
    );

    // 画面下端からの深い水深ビネット（潜るにつれて落ち着いた海中感が出る）
    const bottomVignetteOpacity = useTransform(scrollYProgress, [0, 0.35, 1], [0.05, 0.48, 1]);

    // 水面の光とコースティクス・サンビーム（潜るほど上方向へ遠ざかり薄れる）
    const surfaceLightY = useTransform(scrollYProgress, [0, 1], [0, -280]);
    const surfaceLightOpacity = useTransform(scrollYProgress, [0, 0.45, 1], [0.95, 0.5, 0.15]);

    // 3層気泡のパララックス上昇量（手前ほど速く上へ移動）
    const farBubblesY = useTransform(scrollYProgress, [0, 1], [0, -140]);
    const midBubblesY = useTransform(scrollYProgress, [0, 1], [0, -300]);
    const nearBubblesY = useTransform(scrollYProgress, [0, 1], [0, -520]);

    // デスクトップ右端の控えめな水深インジケーター進捗ドット位置（h-28 = 112px 内）
    const depthIndicatorDotY = useTransform(scrollYProgress, [0, 1], [0, 104]);

    return (
        <div
            aria-hidden="true"
            className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden"
        >
            {/* 1. スクロール連動の海の深度背景カラー */}
            <motion.div
                className="absolute inset-0"
                style={{
                    backgroundColor: shouldReduceMotion ? '#E7F5FB' : depthBackground,
                }}
            />

            {/* 1b. スクロール下部に向けて深まる水中ビネット層 */}
            <motion.div
                className="absolute inset-0"
                style={{
                    opacity: shouldReduceMotion ? 0.3 : bottomVignetteOpacity,
                    background:
                        'linear-gradient(180deg, rgba(140,204,231,0) 22%, rgba(44,152,194,0.14) 68%, rgba(24,128,168,0.28) 100%)',
                }}
            />

            {/* 2. 水面の帯・光のゆらぎ・3本のサンビーム（潜るほど上へ遠ざかる） */}
            <motion.div
                className="absolute inset-x-0 top-0 h-[520px]"
                style={
                    shouldReduceMotion
                        ? { opacity: 0.72 }
                        : { y: surfaceLightY, opacity: surfaceLightOpacity }
                }
            >
                {/* 最上部の澄んだ水面ハイライト帯 */}
                <div
                    className="absolute inset-x-0 top-0 h-32"
                    style={{
                        background:
                            'linear-gradient(180deg, rgba(255,255,255,0.88) 0%, rgba(217,240,250,0.45) 55%, rgba(217,240,250,0) 100%)',
                    }}
                />
                {/* ゆらめく水面の波紋グラデーション */}
                <div
                    className="sp-caustic absolute -top-24 left-[2%] w-[64vw] max-w-[820px] h-[360px] rounded-full opacity-90"
                    style={{
                        background:
                            'radial-gradient(ellipse at center, rgba(255,255,255,0.95) 0%, rgba(165,216,232,0.34) 48%, rgba(243,250,253,0) 78%)',
                    }}
                />
                <div
                    className="sp-caustic absolute -top-20 right-[2%] w-[56vw] max-w-[700px] h-[320px] rounded-full opacity-80"
                    style={{
                        animationDelay: '-8s',
                        background:
                            'radial-gradient(ellipse at center, rgba(255,255,255,0.9) 0%, rgba(154,212,232,0.28) 50%, rgba(243,250,253,0) 78%)',
                    }}
                />
                {/* 斜めに差し込む3本の澄んだサンビーム */}
                <div
                    className="absolute -top-24 left-[14%] w-36 sm:w-60 h-[480px] -rotate-12 opacity-60"
                    style={{
                        background:
                            'linear-gradient(180deg, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0.22) 55%, rgba(255,255,255,0) 100%)',
                    }}
                />
                <div
                    className="absolute -top-28 left-[46%] w-28 sm:w-44 h-[440px] rotate-6 opacity-50"
                    style={{
                        background:
                            'linear-gradient(180deg, rgba(255,255,255,0.78) 0%, rgba(190,234,248,0.2) 58%, rgba(255,255,255,0) 100%)',
                    }}
                />
                <div
                    className="absolute -top-20 right-[16%] w-32 sm:w-52 h-[450px] rotate-12 opacity-50"
                    style={{
                        background:
                            'linear-gradient(180deg, rgba(255,255,255,0.8) 0%, rgba(165,216,232,0.22) 56%, rgba(255,255,255,0) 100%)',
                    }}
                />
            </motion.div>

            {/* 3. 3層パララックス気泡（奥 → 中 → 手前の順で上へ移動） */}
            <motion.div
                className="absolute inset-0"
                style={shouldReduceMotion ? undefined : { y: farBubblesY }}
            >
                {FAR_BUBBLES.map((spec, idx) => (
                    <BackgroundBubble
                        key={spec.id}
                        spec={spec}
                        staticTopPct={((idx * 19 + 12) % 78) + 10}
                    />
                ))}
            </motion.div>

            <motion.div
                className="absolute inset-0"
                style={shouldReduceMotion ? undefined : { y: midBubblesY }}
            >
                {MID_BUBBLES.map((spec, idx) => (
                    <BackgroundBubble
                        key={spec.id}
                        spec={spec}
                        staticTopPct={((idx * 17 + 8) % 80) + 8}
                    />
                ))}
            </motion.div>

            <motion.div
                className="absolute inset-0"
                style={shouldReduceMotion ? undefined : { y: nearBubblesY }}
            >
                {NEAR_BUBBLES.map((spec, idx) => (
                    <BackgroundBubble
                        key={spec.id}
                        spec={spec}
                        staticTopPct={((idx * 23 + 15) % 74) + 12}
                    />
                ))}
            </motion.div>

            {/* 4. デスクトップ右端の控えめな水深インジケーター（本文領域の外側に配置） */}
            <div className="hidden xl:flex flex-col items-center gap-2 fixed right-5 top-1/2 -translate-y-1/2">
                <span className="text-[10px] font-medium tracking-[0.22em] text-[#0E4D64]/55 [writing-mode:vertical-rl]">
                    DEPTH
                </span>
                <span className="text-[10px] font-medium tabular-nums text-[#0E4D64]/55">
                    0m
                </span>
                <div className="relative h-28 w-px bg-[#0E4D64]/20">
                    <motion.span
                        className="absolute left-1/2 top-0 -translate-x-1/2 h-2 w-2 rounded-full bg-[#0E4D64]/70 ring-4 ring-white/65"
                        style={shouldReduceMotion ? undefined : { y: depthIndicatorDotY }}
                    />
                </div>
                <span className="text-[10px] font-medium tabular-nums text-[#0E4D64]/55">
                    3m
                </span>
            </div>
        </div>
    );
}
