import React from 'react';
import '@/app/site/site-theme.css';
import { SiteHeader } from '@/components/site/SiteHeader';
import { SiteFooter } from '@/components/site/SiteFooter';
import { StickyMobileCta } from '@/components/site/StickyMobileCta';
import { UnderwaterAmbientLayer } from '@/components/site/UnderwaterAmbientLayer';
import { GoogleAnalytics } from '@/components/analytics/GoogleAnalytics';
import { GoogleTagManager } from '@/components/analytics/GoogleTagManager';
import { MicrosoftClarity } from '@/components/analytics/MicrosoftClarity';
import { SiteEngagementTracker } from '@/components/analytics/SiteEngagementTracker';

const SITE_FONT_STYLE = {
    '--font-site-sans':
        '"Plus Jakarta Sans", "Zen Kaku Gothic New", "Hiragino Kaku Gothic ProN", "Hiragino Sans", sans-serif',
} as React.CSSProperties;

/**
 * エリアLP（/personal_swim/[area]）共通レイアウト
 * SSGビルドを維持するため headers() は呼び出さず、公開サイトと同じ水色・海中演出・ヘッダー・フッターを適用する。
 */
export default function PersonalSwimLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <div
            style={SITE_FONT_STYLE}
            className="sp-site-root relative min-h-screen flex flex-col bg-[#F2F9FC] text-[#2D3748] overflow-x-clip pb-[76px] md:pb-0"
        >
            <GoogleTagManager />
            <GoogleAnalytics />
            <MicrosoftClarity />
            <SiteEngagementTracker />
            <link rel="preconnect" href="https://fonts.googleapis.com" />
            <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
            <link
                rel="stylesheet"
                href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap"
            />
            <UnderwaterAmbientLayer />
            <SiteHeader />
            <main className="relative z-10 flex-1">{children}</main>
            <SiteFooter />
            <StickyMobileCta />
        </div>
    );
}
