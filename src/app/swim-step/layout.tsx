import React from 'react';
import { GoogleAnalytics } from '@/components/analytics/GoogleAnalytics';
import { GoogleTagManager } from '@/components/analytics/GoogleTagManager';
import { MicrosoftClarity } from '@/components/analytics/MicrosoftClarity';

/**
 * スイムステップ申込フォーム共通レイアウト
 * 公開サイト共通の GA4 / Google広告 / Microsoft Clarity を読み込む
 */
export default function SwimStepLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <GoogleTagManager />
      <GoogleAnalytics />
      <MicrosoftClarity />
      {children}
    </>
  );
}
