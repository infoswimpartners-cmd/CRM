import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Toaster } from "@/components/ui/sonner";
import { NavigationProgressBar } from "@/components/layout/NavigationProgressBar";
import { AttributionCapture } from "@/components/analytics/AttributionCapture";
import "./globals.css";

export const metadata: Metadata = {
  title: "Swim Partners Manager",
  description: "Swim Partners 業務管理システム",
  manifest: "/manifest.json",
};

// 全ページ共通のビューポート設定（ピンチズームを許可しアクセシビリティを確保）
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // safe-area-inset 対応（ノッチ付き端末）
  interactiveWidget: "resizes-content", // ソフトキーボード展開時のレイアウトシフト防止
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" suppressHydrationWarning>
      <body
        className="antialiased font-sans relative min-h-screen bg-background text-foreground selection:bg-sky-100"
        suppressHydrationWarning
      >
        <Suspense fallback={null}>
          <NavigationProgressBar />
          <AttributionCapture />
        </Suspense>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
