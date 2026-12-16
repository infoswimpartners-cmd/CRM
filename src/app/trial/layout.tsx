import type { Metadata } from "next";
import React from "react";
import "@/app/site/site-theme.css";
import { UnderwaterAmbientLayer } from "@/components/site/UnderwaterAmbientLayer";
import { GoogleAnalytics } from "@/components/analytics/GoogleAnalytics";
import { GoogleTagManager } from "@/components/analytics/GoogleTagManager";
import { MicrosoftClarity } from "@/components/analytics/MicrosoftClarity";

export const metadata: Metadata = {
  title: "体験予約フォーム｜Swim Partners",
  description: "Swim Partners の体験レッスンお申し込みフォームです。",
  robots: {
    index: false,
    follow: true,
  },
  alternates: {
    canonical: "https://swim-partners.com/trial",
  },
  openGraph: {
    title: "体験予約フォーム｜Swim Partners",
    description: "Swim Partners の体験レッスンお申し込みフォームです。",
    images: ["/images/site/hero/fv-hero-kickboard-wide.jpg"],
  },
};

const TRIAL_FONT_STYLE = {
  "--font-site-sans":
    '"Plus Jakarta Sans", "Zen Kaku Gothic New", "Hiragino Kaku Gothic ProN", "Hiragino Sans", sans-serif',
} as React.CSSProperties;

/**
 * 体験レッスン申込フォーム共通レイアウト
 * LIFFアプリ内起動時の集中を妨げないようヘッダー等は置かず、公開サイトと同じ水色背景・海中演出のみ適用する。
 */
export default function TrialLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div
      style={TRIAL_FONT_STYLE}
      className="sp-site-root relative min-h-screen bg-[#F2F9FC] text-[#2D3748] overflow-x-clip"
    >
      <GoogleTagManager />
      <GoogleAnalytics />
      <MicrosoftClarity />
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap"
      />
      <UnderwaterAmbientLayer />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
