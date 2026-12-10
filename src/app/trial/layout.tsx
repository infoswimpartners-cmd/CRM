import type { Metadata } from "next";
import React from "react";
import "@/app/site/site-theme.css";
import { UnderwaterAmbientLayer } from "@/components/site/UnderwaterAmbientLayer";
import { SITE_FONT_VARIABLE_CLASSES } from "@/lib/site/fonts";

export const metadata: Metadata = {
  title: "体験予約フォーム｜Swim Partners",
  description: "Swim Partners の体験レッスンお申し込みフォームです。",
};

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
      className={`${SITE_FONT_VARIABLE_CLASSES} sp-site-root relative min-h-screen bg-[#F2F9FC] text-[#2D3748] overflow-x-clip`}
    >
      <UnderwaterAmbientLayer />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
