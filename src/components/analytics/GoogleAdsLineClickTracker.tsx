'use client';

import { useEffect } from 'react';
import {
    fireGoogleAdsLineConversion,
    isLineRegistrationHref,
} from '@/lib/google-ads-tag';

declare global {
    interface Window {
        dataLayer?: unknown[];
        gtag?: (...args: unknown[]) => void;
        __spGa4Configured?: boolean;
        __spGtagJsInitialized?: boolean;
        __spGoogleAdsConfigured?: boolean;
    }
}

interface GoogleAdsLineClickTrackerProps {
    sendTo: string;
}

/**
 * LINE 登録ボタン（lin.ee 直接リンクおよび /go/line 中継リンク）のクリック時に
 * Google 広告のコンバージョンイベントを送信するクライアントコンポーネント
 * 既存のリンク遷移や /go/line 側の GA4 計測は阻害しない
 */
export function GoogleAdsLineClickTracker({ sendTo }: GoogleAdsLineClickTrackerProps) {
    useEffect(() => {
        if (!sendTo) {
            return;
        }

        const handleClick = (event: MouseEvent) => {
            if (event.button !== 0) {
                return;
            }
            const target = event.target;
            if (!(target instanceof Element)) {
                return;
            }
            const anchor = target.closest('a[href]');
            if (!(anchor instanceof HTMLAnchorElement)) {
                return;
            }

            const rawHref = anchor.getAttribute('href');
            if (!isLineRegistrationHref(rawHref, window.location.origin)) {
                return;
            }

            fireGoogleAdsLineConversion(window.gtag, sendTo);
        };

        // 他ハンドラ（メニュー閉鎖など）と競合せず確実に検知するためキャプチャフェーズで監視
        document.addEventListener('click', handleClick, true);
        return () => {
            document.removeEventListener('click', handleClick, true);
        };
    }, [sendTo]);

    return null;
}
