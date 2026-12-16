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

// レイアウト跨ぎ遷移（再マウント）でも直前の計測URLを保持してSPA遷移を正しく検知する
let lastSentGtmUrl: string | null = null;

interface GoogleTagManagerClientProps {
  gtmId: string;
}

/**
 * GTM クライアントローダー＆SPA画面遷移計測コンポーネント
 *
 * - 除外パス（管理画面・コーチ画面・認証画面）ではタグを読み込まない
 * - 初回ロード時は buildGtmInitScript 側で page_group / page_path をセットして二重発火を防止
 * - 2回目以降の遷移（レイアウト跨ぎ含む）では sp_page_view（page_group 付き）を送出する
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

    // 初回表示は GTM Initialization で計測されるため、URL のみ記録して sp_page_view は重複送出しない
    if (lastSentGtmUrl === null) {
      lastSentGtmUrl = fullPath;
      return;
    }

    if (lastSentGtmUrl === fullPath) {
      return;
    }

    pushDataLayer({
      event: 'sp_page_view',
      page_path: fullPath,
      page_location: window.location.href,
      page_title: document.title,
      page_group: getPageGroup(pathname),
    });
    lastSentGtmUrl = fullPath;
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
