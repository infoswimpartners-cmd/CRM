'use client';

import { useEffect, useState } from 'react';

interface LevelProgressBarProps {
    /** 現在の習得レベル（1〜20） */
    currentLevel: number;
    /** 最大レベル（デフォルト20） */
    maxLevel?: number;
    /** バーの高さバリエーション */
    size?: 'sm' | 'md';
    /** 追加のクラス名 */
    className?: string;
}

/**
 * 習得レベルの進捗を0%から現在値まで滑らかに伸ばして表示するプログレスバー。
 * prefers-reduced-motion 有効時はアニメーションを省略して即座に目標幅を表示する。
 */
export default function LevelProgressBar({
    currentLevel,
    maxLevel = 20,
    size = 'md',
    className = '',
}: LevelProgressBarProps) {
    const safeMax = Math.max(maxLevel, 1);
    const clampedLevel = Math.min(Math.max(Math.round(currentLevel || 1), 1), safeMax);
    const targetPercentage = Math.round((clampedLevel / safeMax) * 100);

    const [displayPercentage, setDisplayPercentage] = useState<number>(0);

    useEffect(() => {
        // OSの視覚効果軽減設定が有効な場合はアニメーションせず即座に反映する
        if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setDisplayPercentage(targetPercentage);
            return;
        }

        // マウント直後に0%から目標値へ伸長トランジションを開始する
        let frameId1 = 0;
        let frameId2 = 0;
        frameId1 = window.requestAnimationFrame(() => {
            frameId2 = window.requestAnimationFrame(() => {
                setDisplayPercentage(targetPercentage);
            });
        });

        return () => {
            window.cancelAnimationFrame(frameId1);
            window.cancelAnimationFrame(frameId2);
        };
    }, [targetPercentage]);

    const trackHeightClass = size === 'sm' ? 'h-2' : 'h-3';

    return (
        <div className={className}>
            <div
                role="progressbar"
                aria-valuenow={clampedLevel}
                aria-valuemin={1}
                aria-valuemax={safeMax}
                aria-label={`現在の習得レベル Lv.${clampedLevel} / ${safeMax}`}
                className={`w-full ${trackHeightClass} bg-[#F1F5F9] border border-slate-200 rounded overflow-hidden`}
            >
                <div
                    style={{
                        width: `${displayPercentage}%`,
                        transitionProperty: 'width',
                        transitionDuration: '550ms',
                        transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                    className="h-full bg-[#0E4D64] motion-reduce:transition-none"
                />
            </div>
        </div>
    );
}
