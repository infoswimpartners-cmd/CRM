import { Suspense } from 'react';
import { isValidGtmId, resolveGtmId } from '@/lib/gtm';
import { GoogleTagManagerClient } from '@/components/analytics/GoogleTagManagerClient';

interface GoogleTagManagerProps {
  gtmId?: string | null;
}

/**
 * 公開サイト・フォーム・会員マイページ向け GTM 読み込みコンポーネント（Server Component）
 * NEXT_PUBLIC_GTM_ID が未設定または不正形式の場合は何も出力しない。
 */
export function GoogleTagManager({ gtmId }: GoogleTagManagerProps = {}) {
  const resolvedId =
    gtmId !== undefined
      ? isValidGtmId(gtmId)
        ? gtmId!.trim()
        : null
      : resolveGtmId();

  if (!resolvedId) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      <GoogleTagManagerClient gtmId={resolvedId} />
    </Suspense>
  );
}
