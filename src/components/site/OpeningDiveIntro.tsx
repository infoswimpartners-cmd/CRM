'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Play, X } from 'lucide-react';

const STORAGE_KEY = 'sp_opening_dive_seen';
const REPLAY_EVENT = 'sp:replay-opening-dive';

// 一周（1サイクル完結）の総尺タイムライン（コンセプト文字を約1.8秒しっかり読める約4.05秒構成）
const REVEAL_AT_MS = 1050;
const EXIT_AT_MS = 3400;
const EXIT_DURATION_MS = 650;
const FAILSAFE_MS = 5400;

type IntroPhase = 'idle' | 'dive' | 'reveal' | 'exit';

interface BubbleParticle {
    xRatio: number;
    yStartRatio: number;
    radius: number;
    speedY: number;
    wobbleAmp: number;
    wobbleFreq: number;
    phase: number;
    alpha: number;
    delayMs: number;
    ringOnly: boolean;
}

interface SplashDrop {
    xRatio: number;
    vx: number;
    vy: number;
    radius: number;
    alpha: number;
    phaseOffset: number;
}

function easeOutCubic(t: number): number {
    const clamped = Math.max(0, Math.min(1, t));
    return 1 - Math.pow(1 - clamped, 3);
}

function easeInOutQuad(t: number): number {
    const c = Math.max(0, Math.min(1, t));
    return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

function createBubbles(): BubbleParticle[] {
    const items: BubbleParticle[] = [];
    // シード風に決定的な擬似乱数で毎フレーム安定＆上品に散らす
    const rand = (n: number) => {
        const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
        return s - Math.floor(s);
    };

    for (let i = 0; i < 66; i++) {
        const isLarge = i % 6 === 0;
        items.push({
            xRatio: 0.06 + rand(i + 1) * 0.88,
            yStartRatio: 0.65 + rand(i + 101) * 0.52,
            radius: isLarge ? 11 + rand(i + 201) * 14 : 3.5 + rand(i + 301) * 7.5,
            speedY: isLarge ? 0.34 + rand(i + 401) * 0.18 : 0.44 + rand(i + 501) * 0.28,
            wobbleAmp: 6 + rand(i + 601) * 14,
            wobbleFreq: 2.2 + rand(i + 701) * 2.4,
            phase: rand(i + 801) * Math.PI * 2,
            alpha: 0.48 + rand(i + 901) * 0.42,
            delayMs: 320 + rand(i + 1001) * 520,
            ringOnly: i % 3 === 0,
        });
    }
    return items;
}

function createSplashDrops(): SplashDrop[] {
    const drops: SplashDrop[] = [];
    const rand = (n: number) => {
        const s = Math.sin(n * 91.3458 + 17.13) * 29831.19;
        return s - Math.floor(s);
    };
    for (let i = 0; i < 42; i++) {
        const fromCenter = rand(i + 11) - 0.5;
        drops.push({
            xRatio: 0.5 + fromCenter * 0.86,
            vx: fromCenter * (65 + rand(i + 21) * 130),
            vy: -(95 + rand(i + 31) * 175),
            radius: 2 + rand(i + 41) * 4.5,
            alpha: 0.55 + rand(i + 51) * 0.4,
            phaseOffset: rand(i + 61) * 260,
        });
    }
    return drops;
}

/**
 * 2D Canvas による約1.85秒・一瞬完結の水面ダイブ・オープニング演出
 * - 動画アセット不要の60fps超軽量描画（スマホでも負荷・通信量ゼロ）
 * - 波面の上昇ダイブ → 光の帯＆2D気泡バースト → コピー出現 → サイト背景へシームレス着地
 */
export function OpeningDiveIntro() {
    const [phase, setPhase] = useState<IntroPhase>('idle');
    const [runId, setRunId] = useState(0);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const timersRef = useRef<number[]>([]);
    const rafRef = useRef<number | null>(null);
    const isActive = phase !== 'idle';

    const clearPendingCurtain = useCallback(() => {
        if (typeof document !== 'undefined') {
            document.documentElement.classList.remove('sp-intro-pending');
        }
    }, []);

    const clearAllTimers = useCallback(() => {
        timersRef.current.forEach((id) => window.clearTimeout(id));
        timersRef.current = [];
        if (rafRef.current !== null) {
            window.cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }
    }, []);

    const finishIntro = useCallback(() => {
        clearAllTimers();
        clearPendingCurtain();
        try {
            window.sessionStorage.setItem(STORAGE_KEY, '1');
        } catch {
            // storage無効時は無視して続行
        }
        setPhase('exit');
        const hideId = window.setTimeout(() => {
            setPhase('idle');
        }, EXIT_DURATION_MS);
        timersRef.current.push(hideId);
    }, [clearAllTimers, clearPendingCurtain]);

    const startPlayback = useCallback(() => {
        clearAllTimers();
        setRunId((n) => n + 1);
        setPhase('dive');

        const revealId = window.setTimeout(() => {
            setPhase((curr) => (curr === 'dive' ? 'reveal' : curr));
        }, REVEAL_AT_MS);

        const exitId = window.setTimeout(() => {
            finishIntro();
        }, EXIT_AT_MS);

        const failsafeId = window.setTimeout(() => {
            clearAllTimers();
            clearPendingCurtain();
            try {
                window.sessionStorage.setItem(STORAGE_KEY, '1');
            } catch {
                // ignore
            }
            setPhase('idle');
        }, FAILSAFE_MS);

        timersRef.current.push(revealId, exitId, failsafeId);
    }, [clearAllTimers, clearPendingCurtain, finishIntro]);

    useEffect(() => {
        const prefersReducedMotion = window.matchMedia(
            '(prefers-reduced-motion: reduce)'
        ).matches;
        const searchParams = new URLSearchParams(window.location.search);
        const forceReplay = searchParams.get('replay_intro') === '1';

        let alreadySeen = false;
        try {
            alreadySeen = window.sessionStorage.getItem(STORAGE_KEY) === '1';
        } catch {
            alreadySeen = false;
        }

        if (forceReplay || (!prefersReducedMotion && !alreadySeen)) {
            startPlayback();
        } else {
            clearPendingCurtain();
        }

        const handleManualReplay = () => {
            startPlayback();
        };
        window.addEventListener(REPLAY_EVENT, handleManualReplay);

        return () => {
            window.removeEventListener(REPLAY_EVENT, handleManualReplay);
            clearAllTimers();
            clearPendingCurtain();
        };
    }, [clearAllTimers, clearPendingCurtain, startPlayback]);

    // 高DPI Canvasによる60fps水面ダイブ描画（dive→reveal→exitの間ずっとリセットせず連続1サイクル再生）
    useEffect(() => {
        if (!isActive) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const bubbles = createBubbles();
        const drops = createSplashDrops();
        let startTime: number | null = null;

        const syncSize = () => {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const w = window.innerWidth;
            const h = window.innerHeight;
            if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
                canvas.width = Math.floor(w * dpr);
                canvas.height = Math.floor(h * dpr);
            }
            return { w, h, dpr };
        };

        const drawWaveLayer = (
            w: number,
            h: number,
            baseY: number,
            amp: number,
            freq: number,
            phaseShift: number,
            fillStyle: string | CanvasGradient
        ) => {
            ctx.beginPath();
            const step = Math.max(12, Math.floor(w / 28));
            ctx.moveTo(0, h + 40);
            ctx.lineTo(0, baseY);
            for (let x = 0; x <= w + step; x += step) {
                const waveY =
                    baseY +
                    Math.sin((x / w) * Math.PI * freq + phaseShift) * amp +
                    Math.cos((x / w) * Math.PI * (freq * 1.7) - phaseShift * 0.7) * (amp * 0.35);
                ctx.lineTo(x, waveY);
            }
            ctx.lineTo(w, h + 40);
            ctx.closePath();
            ctx.fillStyle = fillStyle;
            ctx.fill();
        };

        let curtainCleared = false;
        const renderFrame = (now: number) => {
            if (startTime === null) startTime = now;
            const elapsed = now - startTime;
            const { w, h, dpr } = syncSize();

            ctx.save();
            ctx.scale(dpr, dpr);
            ctx.clearRect(0, 0, w, h);

            // 1. ベース空〜澄んだ水色背景（時間経過でサイト背景 #F2F9FC / #E6F4F9 へ明るく馴染む）
            const settleT = easeInOutQuad((elapsed - 1150) / 1250);
            const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
            if (settleT < 0.99) {
                const topMix = Math.round(244 - 14 * (1 - settleT));
                bgGrad.addColorStop(0, `rgb(${topMix}, 251, 254)`);
                bgGrad.addColorStop(0.55, '#E4F4FA');
                bgGrad.addColorStop(1, '#D3EEF8');
            } else {
                bgGrad.addColorStop(0, '#F2F9FC');
                bgGrad.addColorStop(1, '#E6F4F9');
            }
            ctx.fillStyle = bgGrad;
            ctx.fillRect(0, 0, w, h);

            // 上部からの爽やかな太陽の光輪
            const sunAlpha = Math.max(0.18, 0.55 - settleT * 0.3);
            const sunGrad = ctx.createRadialGradient(w * 0.38, h * 0.12, 10, w * 0.38, h * 0.12, Math.max(w, h) * 0.75);
            sunGrad.addColorStop(0, `rgba(255, 255, 255, ${sunAlpha})`);
            sunGrad.addColorStop(0.5, `rgba(220, 245, 253, ${sunAlpha * 0.5})`);
            sunGrad.addColorStop(1, 'rgba(220, 245, 253, 0)');
            ctx.fillStyle = sunGrad;
            ctx.fillRect(0, 0, w, h);

            // 2. 0.00s〜1.05s: 最初の1回だけ水面へダイブ（3層ウェーブが画面下から上へ抜け切り水中へ）
            const diveP = easeOutCubic(elapsed / 1050);
            const waterTopFar = h * 0.72 - diveP * (h * 0.98);
            const waterTopMid = h * 0.80 - diveP * (h * 1.06);
            const waterTopNear = h * 0.88 - diveP * (h * 1.16);

            const farGrad = ctx.createLinearGradient(0, waterTopFar, 0, h);
            farGrad.addColorStop(0, 'rgba(168, 225, 244, 0.58)');
            farGrad.addColorStop(1, 'rgba(130, 211, 238, 0.72)');
            drawWaveLayer(w, h, waterTopFar, 16 * (1 - diveP * 0.4), 2.4, elapsed * 0.003, farGrad);

            const midGrad = ctx.createLinearGradient(0, waterTopMid, 0, h);
            midGrad.addColorStop(0, 'rgba(125, 208, 236, 0.55)');
            midGrad.addColorStop(1, 'rgba(176, 230, 248, 0.78)');
            drawWaveLayer(w, h, waterTopMid, 22 * (1 - diveP * 0.35), 2.1, elapsed * 0.0038 + 1.4, midGrad);

            const nearGrad = ctx.createLinearGradient(0, waterTopNear, 0, h);
            nearGrad.addColorStop(0, 'rgba(204, 239, 251, 0.72)');
            nearGrad.addColorStop(1, 'rgba(229, 246, 252, 0.90)');
            drawWaveLayer(w, h, waterTopNear, 14, 1.8, elapsed * 0.0025 + 2.8, nearGrad);

            // 波頭から弾ける繊細な白い飛沫ドロップ
            if (elapsed < 1250) {
                for (const drop of drops) {
                    const dt = (elapsed - drop.phaseOffset) / 1000;
                    if (dt <= 0) continue;
                    const fade = Math.max(0, 1 - dt * 1.15);
                    if (fade <= 0) continue;
                    const dx = w * drop.xRatio + drop.vx * dt;
                    const dy = h * 0.62 + drop.vy * dt + 300 * dt * dt - diveP * h * 0.32;
                    ctx.beginPath();
                    ctx.arc(dx, dy, drop.radius, 0, Math.PI * 2);
                    ctx.fillStyle = `rgba(255, 255, 255, ${drop.alpha * fade})`;
                    ctx.fill();
                }
            }

            // 3. 0.35s〜3.25s: 左上からの爽やかな陽光の帯（ゴッドレイ）
            const rayOpacity = Math.sin(Math.min(1, Math.max(0, (elapsed - 350) / 2900)) * Math.PI) * 0.32;
            if (rayOpacity > 0.01) {
                const rays = [
                    { x: w * 0.14, width: w * 0.16 },
                    { x: w * 0.40, width: w * 0.22 },
                    { x: w * 0.70, width: w * 0.15 },
                ];
                for (let idx = 0; idx < rays.length; idx++) {
                    const r = rays[idx];
                    const drift = Math.sin(elapsed * 0.002 + idx) * 18;
                    ctx.beginPath();
                    ctx.moveTo(r.x + drift, 0);
                    ctx.lineTo(r.x + r.width + drift, 0);
                    ctx.lineTo(r.x + r.width * 1.45 + w * 0.14 + drift, h);
                    ctx.lineTo(r.x + w * 0.08 + drift, h);
                    ctx.closePath();
                    const rGrad = ctx.createLinearGradient(0, 0, 0, h);
                    rGrad.addColorStop(0, `rgba(255, 255, 255, ${rayOpacity})`);
                    rGrad.addColorStop(0.7, `rgba(230, 246, 252, ${rayOpacity * 0.45})`);
                    rGrad.addColorStop(1, 'rgba(230, 246, 252, 0)');
                    ctx.fillStyle = rGrad;
                    ctx.fill();
                }
            }

            // 4. 着水ポイントから広がる繊細な水紋リング
            const rippleT = (elapsed - 550) / 1500;
            if (rippleT > 0 && rippleT < 1) {
                const rRadius = 24 + easeOutCubic(rippleT) * Math.min(w, h) * 0.44;
                const rAlpha = (1 - rippleT) * 0.42;
                ctx.beginPath();
                ctx.ellipse(w * 0.5, h * 0.48, rRadius * 1.15, rRadius * 0.78, 0, 0, Math.PI * 2);
                ctx.strokeStyle = `rgba(14, 77, 100, ${rAlpha * 0.35})`;
                ctx.lineWidth = 1.6;
                ctx.stroke();

                if (rippleT > 0.15) {
                    const innerR = 14 + easeOutCubic(rippleT - 0.15) * Math.min(w, h) * 0.32;
                    ctx.beginPath();
                    ctx.ellipse(w * 0.5, h * 0.48, innerR * 1.15, innerR * 0.78, 0, 0, Math.PI * 2);
                    ctx.strokeStyle = `rgba(255, 255, 255, ${rAlpha * 0.9})`;
                    ctx.lineWidth = 1.5;
                    ctx.stroke();
                }
            }

            // 5. 2Dイラスト世界観に統一したきらめく上昇気泡（約66個）
            for (const b of bubbles) {
                const bElapsed = elapsed - b.delayMs;
                if (bElapsed <= 0) continue;
                const bt = bElapsed / 1000;
                const by = h * b.yStartRatio - bt * h * b.speedY;
                if (by < -b.radius * 2 || by > h + b.radius * 2) continue;

                const bx =
                    w * b.xRatio +
                    Math.sin(bt * b.wobbleFreq + b.phase) * b.wobbleAmp;
                const lifeAlpha =
                    Math.min(1, bt * 2.8) *
                    Math.max(0, 1 - Math.max(0, (elapsed - 3000) / 900));
                const a = b.alpha * lifeAlpha;
                if (a <= 0.02) continue;

                ctx.beginPath();
                ctx.arc(bx, by, b.radius, 0, Math.PI * 2);
                ctx.fillStyle = b.ringOnly
                    ? `rgba(255, 255, 255, ${a * 0.28})`
                    : `rgba(158, 214, 232, ${a * 0.34})`;
                ctx.fill();
                ctx.strokeStyle = `rgba(88, 181, 211, ${a * 0.65})`;
                ctx.lineWidth = 1.2;
                ctx.stroke();

                // 右上の白い光沢ハイライト
                ctx.beginPath();
                ctx.arc(
                    bx + b.radius * 0.32,
                    by - b.radius * 0.32,
                    Math.max(1.4, b.radius * 0.22),
                    0,
                    Math.PI * 2
                );
                ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.95, a * 1.15)})`;
                ctx.fill();
            }

            ctx.restore();

            if (!curtainCleared) {
                curtainCleared = true;
                clearPendingCurtain();
            }

            if (elapsed < FAILSAFE_MS) {
                rafRef.current = window.requestAnimationFrame(renderFrame);
            }
        };

        rafRef.current = window.requestAnimationFrame(renderFrame);

        return () => {
            if (rafRef.current !== null) {
                window.cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
        };
    }, [isActive, runId, clearPendingCurtain]);

    if (phase === 'idle' || typeof document === 'undefined') return null;

    const showCopy = phase === 'reveal' || phase === 'exit';
    const isExiting = phase === 'exit';

    return createPortal(
        <div
            role="dialog"
            aria-label="スイムパートナーズ オープニング演出"
            aria-modal="true"
            data-testid="opening-dive-intro"
            data-phase={phase}
            className={`fixed inset-0 z-[90] overflow-hidden select-none bg-gradient-to-b from-[#EBF8FD] via-[#E4F4FA] to-[#D3EEF8] transition-all duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isExiting
                    ? 'opacity-0 scale-[1.02] pointer-events-none'
                    : 'opacity-100 scale-100'
            }`}
        >
            {/* 2D水面ダイブ＆気泡アニメーションCanvas */}
            <canvas
                ref={canvasRef}
                data-testid="opening-dive-canvas"
                className="block h-full w-full"
            />

            {/* Phase 2以降：澄んだ水色ベール＋ブランドコンセプトのフェードイン */}
            <div
                className={`pointer-events-none absolute inset-0 transition-opacity duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    showCopy ? 'opacity-100' : 'opacity-0'
                }`}
                style={{
                    background:
                        'linear-gradient(180deg, rgba(242, 249, 252, 0.56) 0%, rgba(230, 244, 249, 0.72) 100%)',
                }}
            />

            <div
                className={`pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center px-6 text-center transition-all duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    showCopy
                        ? 'opacity-100 translate-y-0 scale-100'
                        : 'opacity-0 translate-y-3 scale-[0.98]'
                }`}
            >
                <p className="text-[11px] sm:text-xs font-bold tracking-[0.34em] text-[#0E4D64]/80 uppercase">
                    SWIM PARTNERS
                </p>
                <p className="mt-3 text-xl sm:text-2xl md:text-3xl font-bold tracking-wide text-[#0E4D64] leading-snug">
                    「泳げる楽しさ」が、
                    <br className="sm:hidden" />
                    ここから始まる。
                </p>
                <p className="mt-3 text-xs sm:text-sm font-medium tracking-wider text-[#335868] leading-relaxed">
                    水が苦手でも、自分のペースで。
                    <br className="sm:hidden" />
                    完全1対1の出張水泳レッスン
                </p>
                <span className="mt-4 h-px w-12 bg-[#0E4D64]/30" aria-hidden="true" />
            </div>

            {/* 常設SKIPピルボタン */}
            <button
                type="button"
                onClick={finishIntro}
                aria-label="オープニング演出をスキップ"
                className="fixed bottom-6 right-6 z-20 inline-flex items-center gap-1.5 rounded-full bg-white/92 hover:bg-white px-4 py-2 text-xs font-bold tracking-wider text-[#0E4D64] border border-[#CBE6F0] backdrop-blur-md transition-colors duration-200 cursor-pointer"
            >
                <span>SKIP</span>
                <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
        </div>,
        document.body
    );
}

/**
 * ヒーロー付近に配置する控えめな再再生ボタン
 */
export function OpeningDiveReplayButton({
    className = '',
    tone = 'dark',
}: {
    className?: string;
    tone?: 'dark' | 'light';
}) {
    const handleReplay = () => {
        window.dispatchEvent(new CustomEvent(REPLAY_EVENT));
    };

    const toneClass =
        tone === 'light'
            ? 'text-white/80 hover:text-white drop-shadow-[0_1px_4px_rgba(5,24,36,0.5)]'
            : 'text-[#5B7482]/80 hover:text-[#0E4D64]';

    return (
        <button
            type="button"
            onClick={handleReplay}
            className={`inline-flex items-center gap-1.5 text-[11px] font-medium tracking-wider transition-colors duration-200 cursor-pointer ${toneClass} ${className}`}
        >
            <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
            <span>オープニングを再生</span>
        </button>
    );
}
