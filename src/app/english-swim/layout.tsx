import React from 'react';
import { Zen_Kaku_Gothic_New, Plus_Jakarta_Sans } from 'next/font/google';
import '@/app/site/site-theme.css';
import { UnderwaterAmbientLayer } from '@/components/site/UnderwaterAmbientLayer';
import { GoogleAnalytics } from '@/components/analytics/GoogleAnalytics';
import { GoogleTagManager } from '@/components/analytics/GoogleTagManager';
import { MicrosoftClarity } from '@/components/analytics/MicrosoftClarity';
import { SiteEngagementTracker } from '@/components/analytics/SiteEngagementTracker';

const zenKaku = Zen_Kaku_Gothic_New({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-zen',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap',
});

const SITE_FONT_STYLE = {
  '--font-site-sans':
    'var(--font-jakarta), var(--font-zen), "Hiragino Kaku Gothic ProN", "Hiragino Sans", sans-serif',
} as React.CSSProperties;

/**
 * /english-swim 専用レイアウト
 * 公開トップページ（/site）と完全同一の水中背景演出・タイポグラフィ・計測タグを適用する
 */
export default function EnglishSwimLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      style={SITE_FONT_STYLE}
      className={`${zenKaku.variable} ${plusJakarta.variable} sp-site-root relative min-h-screen flex flex-col bg-[#F2F9FC] text-[#2D3748] overflow-x-clip pb-[calc(88px+env(safe-area-inset-bottom))] md:pb-0`}
    >
      <GoogleTagManager />
      <GoogleAnalytics />
      <MicrosoftClarity />
      <SiteEngagementTracker />
      <UnderwaterAmbientLayer />
      {children}
    </div>
  );
}
