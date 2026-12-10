import React from 'react';
import '@/app/site/site-theme.css';
import { SiteHeader } from '@/components/site/SiteHeader';
import { SiteFooter } from '@/components/site/SiteFooter';
import { StickyMobileCta } from '@/components/site/StickyMobileCta';
import { UnderwaterAmbientLayer } from '@/components/site/UnderwaterAmbientLayer';
import { SITE_FONT_VARIABLE_CLASSES } from '@/lib/site/fonts';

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
            className={`${SITE_FONT_VARIABLE_CLASSES} sp-site-root relative min-h-screen flex flex-col bg-[#F2F9FC] text-[#2D3748] overflow-x-clip pb-[76px] md:pb-0`}
        >
            <UnderwaterAmbientLayer />
            <SiteHeader />
            <main className="relative z-10 flex-1">{children}</main>
            <SiteFooter />
            <StickyMobileCta />
        </div>
    );
}
