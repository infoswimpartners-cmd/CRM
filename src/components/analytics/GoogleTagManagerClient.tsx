'use client';

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import Script from 'next/script';
import {
  buildGtmInitScript,
  getPageGroup,
  isExcludedPath,
  isTrackablePath,
  pushDataLayer,
} from '@/lib/gtm';

interface GoogleTagManagerClientProps {
  gtmId: string;
}

/**
 * GTM クライアントローダー＆SPA画面遷移計測コンポーネント
 *
 * - 除外パス（管理画面・コーチ画面・認証画面）ではタグを読み込まない
 * - 初回ロード時は buildGtmInitScript 側で page_group 設定 → gtm.js 初期化 → 初回 sp_page_view 送出を行う
 * - 2回目以降の遷移（レイアウト跨ぎ含む）では window.__spLastGtmUrl と比較して sp_page_view を送出する
 */
export function GoogleTagManagerClient({ gtmId }: GoogleTagManagerClientProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const hostname = typeof window !== 'undefined' ? window.location.hostname : null;
  const excluded = isExcludedPath(pathname, hostname);

  const search = searchParams?.toString();
  const fullPath = pathname ? (search ? `${pathname}?${search}` : pathname) : '/';

  useEffect(() => {
    if (!pathname) return;
    if (!isTrackablePath(pathname, window.location.hostname)) return;

    // 初回ロード時は buildGtmInitScript が gtm.js 直後に sp_page_view を送信し
    // window.__spLastGtmUrl を記録するため、初期化完了前や同一URLでは送信しない
    if (!window.__spGtmInitialized) {
      return;
    }

    if (window.__spLastGtmUrl === fullPath) {
      return;
    }

    pushDataLayer({
      event: 'sp_page_view',
      page_path: fullPath,
      page_location: window.location.href,
      page_title: document.title,
      page_group: getPageGroup(pathname),
    });
    window.__spLastGtmUrl = fullPath;
  }, [pathname, fullPath]);

  if (excluded) {
    return null;
  }

  const initScript = buildGtmInitScript(gtmId, getPageGroup(pathname), fullPath);

  return (
    <>
      <Script id="gtm-script" strategy="afterInteractive">
        {initScript}
      </Script>
      <noscript>
        <iframe
          src={`https://www.googletagmanager.com/ns.html?id=${encodeURIComponent(gtmId)}`}
          height="0"
          width="0"
          style={{ display: 'none', visibility: 'hidden' }}
        />
      </noscript>
    </>
  );
}
