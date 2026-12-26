'use client';

/**
 * デスクトップ向けサイドパネル・ペイン幅調整用ドラッグハンドル
 *
 * - Pointer Events による滑らかなドラッグリサイズ
 * - ダブルクリックで既定幅へリセット
 * - キーボード操作（ArrowLeft/Right で ±16px、Home/End で最小/最大、Enter でリセット）対応
 */

import React, { useCallback, useRef, useState } from 'react';
import { clampPaneWidth } from '@/lib/line-pane-layout';
import { cn } from '@/lib/utils';

interface ResizablePaneHandleProps {
    /** 対象ペインが境界のどちら側にあるか（'left' なら右端をドラッグ、'right' なら左端をドラッグ） */
    side: 'left' | 'right';
    /** 現在の幅（px） */
    width: number;
    /** 最小幅（px） */
    min: number;
    /** 最大幅（px） */
    max: number;
    /** 既定幅（px・ダブルクリック/Enter リセット先） */
    defaultWidth: number;
    /** スクリーンリーダー向け操作ラベル */
    label: string;
    /** 幅変更コールバック */
    onResize: (nextWidth: number) => void;
    /** ドラッグ状態変化コールバック（親の transition-none 制御用） */
    onResizeStateChange?: (resizing: boolean) => void;
    className?: string;
}

export function ResizablePaneHandle({
    side,
    width,
    min,
    max,
    defaultWidth,
    label,
    onResize,
    onResizeStateChange,
    className,
}: ResizablePaneHandleProps) {
    const [isDragging, setIsDragging] = useState(false);
    const dragStartXRef = useRef(0);
    const dragStartWidthRef = useRef(width);

    const handlePointerDown = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            dragStartXRef.current = e.clientX;
            dragStartWidthRef.current = width;
            setIsDragging(true);
            onResizeStateChange?.(true);
            try {
                e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
                // pointer capture 非対応環境では無視
            }
        },
        [width, onResizeStateChange]
    );

    const handlePointerMove = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            if (!isDragging) return;
            const deltaX = e.clientX - dragStartXRef.current;
            const signedDelta = side === 'left' ? deltaX : -deltaX;
            const nextWidth = clampPaneWidth(
                dragStartWidthRef.current + signedDelta,
                min,
                max,
                defaultWidth
            );
            onResize(nextWidth);
        },
        [isDragging, side, min, max, defaultWidth, onResize]
    );

    const finishDrag = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            if (!isDragging) return;
            setIsDragging(false);
            onResizeStateChange?.(false);
            try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                }
            } catch {
                // ignore
            }
        },
        [isDragging, onResizeStateChange]
    );

    const handleKeyDown = useCallback(
        (e: React.KeyboardEvent<HTMLDivElement>) => {
            const step = e.shiftKey ? 32 : 16;
            const dir = side === 'left' ? 1 : -1;
            if (e.key === 'ArrowRight') {
                e.preventDefault();
                onResize(clampPaneWidth(width + step * dir, min, max, defaultWidth));
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                onResize(clampPaneWidth(width - step * dir, min, max, defaultWidth));
            } else if (e.key === 'Home') {
                e.preventDefault();
                onResize(min);
            } else if (e.key === 'End') {
                e.preventDefault();
                onResize(max);
            } else if (e.key === 'Enter') {
                e.preventDefault();
                onResize(defaultWidth);
            }
        },
        [side, width, min, max, defaultWidth, onResize]
    );

    const handleDoubleClick = useCallback(
        (e: React.MouseEvent<HTMLDivElement>) => {
            e.preventDefault();
            onResize(defaultWidth);
        },
        [defaultWidth, onResize]
    );

    return (
        <div
            role="separator"
            aria-orientation="vertical"
            aria-label={label}
            aria-valuenow={Math.round(width)}
            aria-valuemin={min}
            aria-valuemax={max}
            tabIndex={0}
            title={`${label}（ドラッグで調整／ダブルクリックで標準幅に戻す）`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onKeyDown={handleKeyDown}
            onDoubleClick={handleDoubleClick}
            className={cn(
                'hidden md:flex group absolute top-0 bottom-0 z-30 w-2 items-center justify-center cursor-col-resize select-none touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500',
                side === 'left' ? '-right-1' : '-left-1',
                className
            )}
        >
            <span
                aria-hidden="true"
                className={cn(
                    'h-full w-[2px] rounded-full transition-colors duration-150',
                    isDragging
                        ? 'bg-emerald-500'
                        : 'bg-transparent group-hover:bg-sky-400/70 group-focus-visible:bg-emerald-500'
                )}
            />
        </div>
    );
}
