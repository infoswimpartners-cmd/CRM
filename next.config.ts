import type { NextConfig } from "next";
import {
  buildNextConfigLegacyRedirects,
  buildNextConfigSiteRewrites,
} from "./src/lib/site/legacy-redirects";

const nextConfig: NextConfig = {
  /* config options here */
  async redirects() {
    // www正規化・地域記事統合・Studio旧URLリダイレクトをEdge Routingで処理しMiddleware起動を回避
    return buildNextConfigLegacyRedirects();
  },
  async rewrites() {
    // 公開サイトの /site/* リライトをEdge Routingで処理しISRと高速応答を維持
    return {
      beforeFiles: buildNextConfigSiteRewrites(),
    };
  },
  async headers() {
    return [
      {
        source: "/swim-step.html",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors *",
          },
          {
            key: "Access-Control-Allow-Origin",
            value: "*",
          },
        ],
      },
      {
        source: "/report/quick/:path*",
        headers: [
          {
            key: "Referrer-Policy",
            value: "no-referrer",
          },
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow",
          },
          {
            key: "Cache-Control",
            value: "no-store, private",
          },
        ],
      },
      {
        source: "/report/quick",
        headers: [
          {
            key: "Referrer-Policy",
            value: "no-referrer",
          },
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow",
          },
          {
            key: "Cache-Control",
            value: "no-store, private",
          },
        ],
      },
      {
        source: "/line-chat-sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
      {
        source: "/manifest-line-chat.json",
        headers: [
          {
            key: "Content-Type",
            value: "application/manifest+json; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
        ],
      },
    ];
  },
  experimental: {
    // 動的ルートのクライアントルーターキャッシュを有効化し、画面往復時の体感速度を大幅向上
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
    // パッケージの分割読み込みを最適化し、バンドルサイズを削減
    optimizePackageImports: [
      'lucide-react',
      'date-fns',
      'recharts',
      '@radix-ui/react-icons',
      'clsx',
      'tailwind-merge',
      'framer-motion',
      'cmdk',
      '@radix-ui/react-dialog',
      '@radix-ui/react-select',
      '@radix-ui/react-popover',
      '@radix-ui/react-dropdown-menu',
      '@radix-ui/react-tabs',
      '@radix-ui/react-alert-dialog',
      '@radix-ui/react-checkbox',
    ],
  },
  // 本番環境での不要なログ削除とコード圧縮の最適化
  compiler: {
    removeConsole: process.env.NODE_ENV === "production",
  },
  // 画像最適化の強化
  images: {
    formats: ['image/avif', 'image/webp'],
    qualities: [75, 85, 90],
    minimumCacheTTL: 31536000,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'storage.googleapis.com',
      },
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
      {
        protocol: 'https',
        hostname: 'img.youtube.com',
      },
    ],
  },
};

export default nextConfig;
