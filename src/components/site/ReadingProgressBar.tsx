'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

const subscribeNoop = () => () => {};

/**
 * 画面最上部に固定表示する3pxの記事読了プログレスバー。
 * <main> の z-index スタッキングコンテキストに隠れないよう document.body 直下へポータル描画し、
 * scroll イベントを passive + requestAnimationFrame で軽量化する。
 */
export function ReadingProgressBar() {
    const mounted = useSyncExternalStore(
        subscribeNoop,
        () => true,
        () => false
    );
    const [progress, setProgress] = useState(0);

    useEffect(() => {
        let rafId: number | null = null;

        const updateProgress = () => {
            rafId = null;
            const doc = document.documentElement;
            const scrollableHeight = doc.scrollHeight - window.innerHeight;
            if (scrollableHeight <= 0) {
                setProgress(0);
                return;
            }
            const next = Math.min(1, Math.max(0, window.scrollY / scrollableHeight));
            setProgress(next);
        };

        const handleScrollOrResize = () => {
            if (rafId !== null) return;
            rafId = window.requestAnimationFrame(updateProgress);
        };

        handleScrollOrResize();
        window.addEventListener('scroll', handleScrollOrResize, { passive: true });
        window.addEventListener('resize', handleScrollOrResize, { passive: true });

        return () => {
            if (rafId !== null) {
                window.cancelAnimationFrame(rafId);
            }
            window.removeEventListener('scroll', handleScrollOrResize);
            window.removeEventListener('resize', handleScrollOrResize);
        };
    }, []);

    if (!mounted) {
        return null;
    }

    return createPortal(
        <div
            aria-hidden="true"
            className="fixed top-0 left-0 right-0 z-[60] h-[3px] pointer-events-none bg-transparent"
        >
            <div
                className="h-full w-full bg-[#0E4D64] origin-left motion-reduce:transition-none"
                style={{ transform: `scaleX(${progress})` }}
            />
        </div>,
        document.body
    );
}
