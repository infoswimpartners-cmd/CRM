import type { Metadata } from "next";
import React from "react";
import "@/app/site/site-theme.css";
import { UnderwaterAmbientLayer } from "@/components/site/UnderwaterAmbientLayer";
import { GoogleAnalytics } from "@/components/analytics/GoogleAnalytics";
import { GoogleTagManager } from "@/components/analytics/GoogleTagManager";
import { MicrosoftClarity } from "@/components/analytics/MicrosoftClarity";
import { TRIAL_REGULAR_PRICE } from "@/lib/constants/pricing";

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
  // AI検索・検索エンジン向け構造化データ（JSON-LD: WebPage + Service + ReserveAction）
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": "https://swim-partners.com/trial#webpage",
        url: "https://swim-partners.com/trial",
        name: "体験レッスンお申し込み｜Swim Partners",
        description:
          "認証・LINEログイン不要でWebから24時間申し込める、出張マンツーマン水泳体験レッスン（60分）予約フォーム。",
        inLanguage: "ja",
      },
      {
        "@type": "Service",
        "@id": "https://swim-partners.com/trial#service",
        name: "Swim Partners 出張マンツーマン水泳体験レッスン（60分）",
        serviceType: "水泳個人レッスン・マンツーマン指導（体験）",
        provider: {
          "@type": "SportsClub",
          name: "Swim Partners（スイムパートナーズ）",
          url: "https://swim-partners.com/",
        },
        offers: {
          "@type": "Offer",
          price: TRIAL_REGULAR_PRICE,
          priceCurrency: "JPY",
          url: "https://swim-partners.com/trial",
          availability: "https://schema.org/InStock",
          description:
            "通常体験料金（税込）。お友達紹介は3,500円（税込）。入会金・年会費0円。",
        },
        potentialAction: {
          "@type": "ReserveAction",
          name: "体験レッスンを申し込む",
          target: {
            "@type": "EntryPoint",
            urlTemplate: "https://swim-partners.com/trial",
            actionPlatform: [
              "http://schema.org/DesktopWebPlatform",
              "http://schema.org/MobileWebPlatform",
            ],
          },
          result: {
            "@type": "Reservation",
            name: "Swim Partners 体験レッスン予約受付",
          },
        },
      },
    ],
  };

  return (
    <div
      style={TRIAL_FONT_STYLE}
      className="sp-site-root relative min-h-screen bg-[#F2F9FC] text-[#2D3748] overflow-x-clip"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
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
