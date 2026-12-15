import React from 'react';
import { GoogleAnalytics } from '@/components/analytics/GoogleAnalytics';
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
      <GoogleAnalytics />
      <MicrosoftClarity />
      {children}
    </>
  );
}
