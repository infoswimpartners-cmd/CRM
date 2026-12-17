import type { Metadata } from 'next';
import React from 'react';
import { headers } from 'next/headers';
import './site-theme.css';
import { SiteHeader } from '@/components/site/SiteHeader';
import { SiteFooter } from '@/components/site/SiteFooter';
import { StickyMobileCta } from '@/components/site/StickyMobileCta';
import { UnderwaterAmbientLayer } from '@/components/site/UnderwaterAmbientLayer';
import { GoogleAnalytics } from '@/components/analytics/GoogleAnalytics';
import { GoogleTagManager } from '@/components/analytics/GoogleTagManager';
import { MicrosoftClarity } from '@/components/analytics/MicrosoftClarity';
import { SiteEngagementTracker } from '@/components/analytics/SiteEngagementTracker';
import { SITE_CONFIG } from '@/lib/site/site-data';

export const metadata: Metadata = {
    metadataBase: new URL(SITE_CONFIG.siteUrl),
    title: {
        default: 'Swim Partners（スイムパートナーズ）| 東京・関東・大阪の出張水泳個人レッスン',
        template: '%s｜スイムパートナーズ',
    },
    description: `東京・神奈川・千葉・埼玉・大阪の公営温水プール・マンション共用プール・ホテルのプールに出張対応する完全マンツーマンの水泳個人レッスン。入会金・年会費0円、${SITE_CONFIG.trialOfferSummary}。${SITE_CONFIG.bookingReceptionLabel}。`,
    openGraph: {
        type: 'website',
        locale: 'ja_JP',
        siteName: 'Swim Partners（スイムパートナーズ）',
        url: SITE_CONFIG.siteUrl,
        images: [
            {
                url: SITE_CONFIG.ogImagePath,
                width: 1152,
                height: 864,
                alt: 'Swim Partners（スイムパートナーズ）出張マンツーマン水泳レッスン',
            },
        ],
    },
    twitter: {
        card: 'summary_large_image',
        images: [SITE_CONFIG.ogImagePath],
    },
};

const SITE_FONT_STYLE = {
    '--font-site-sans':
        '"Plus Jakarta Sans", "Zen Kaku Gothic New", "Hiragino Kaku Gothic ProN", "Hiragino Sans", sans-serif',
} as React.CSSProperties;

export default async function PublicSiteLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const headerList = await headers();
    const isPreview = headerList.get('x-site-host') !== 'public';

    const organizationJsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Organization',
                '@id': `${SITE_CONFIG.siteUrl}/#organization`,
                name: 'Swim Partners（スイムパートナーズ）',
                url: SITE_CONFIG.siteUrl,
                email: SITE_CONFIG.email,
                logo: {
                    '@type': 'ImageObject',
                    url: `${SITE_CONFIG.siteUrl}/logo_wide.png`,
                    width: 1024,
                    height: 245,
                },
                image: `${SITE_CONFIG.siteUrl}${SITE_CONFIG.ogImagePath}`,
                sameAs: [SITE_CONFIG.instagramUrl, SITE_CONFIG.lineUrl],
                founder: {
                    '@type': 'Person',
                    name: SITE_CONFIG.representativeName,
                },
            },
            {
                '@type': 'SportsClub',
                '@id': `${SITE_CONFIG.siteUrl}/#sportsclub`,
                name: 'Swim Partners 出張型マンツーマン水泳スクール',
                url: SITE_CONFIG.siteUrl,
                logo: `${SITE_CONFIG.siteUrl}/logo_wide.png`,
                image: `${SITE_CONFIG.siteUrl}${SITE_CONFIG.ogImagePath}`,
                sameAs: [SITE_CONFIG.instagramUrl, SITE_CONFIG.lineUrl],
                priceRange: '¥6,000〜',
                openingHours: 'Mo-Su 09:00-20:00',
                areaServed: ['東京都', '神奈川県', '千葉県', '埼玉県', '大阪府'],
            },
        ],
    };

    return (
        <div
            style={SITE_FONT_STYLE}
            className="sp-site-root relative min-h-screen flex flex-col bg-[#F2F9FC] text-[#2D3748] overflow-x-clip pb-[76px] md:pb-0"
        >
            <GoogleTagManager />
            <GoogleAnalytics />
            <MicrosoftClarity />
            <SiteEngagementTracker />
            <script
                dangerouslySetInnerHTML={{
                    __html: `(function(){try{var p=window.location.pathname;if(p!=='/'&&p!=='/site')return;var q=new URLSearchParams(window.location.search);var force=q.get('replay_intro')==='1';var rm=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;var seen=window.sessionStorage.getItem('sp_opening_dive_seen')==='1';if(force||(!rm&&!seen)){document.documentElement.classList.add('sp-intro-pending');}}catch(e){}})();`,
                }}
            />
            <link rel="preconnect" href="https://fonts.googleapis.com" />
            <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
            <link
                rel="stylesheet"
                href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap"
            />
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
            />
            <UnderwaterAmbientLayer />
            <SiteHeader isPreview={isPreview} />
            <main className="relative z-10 flex-1">{children}</main>
            <SiteFooter isPreview={isPreview} />
            <StickyMobileCta />
        </div>
    );
}
