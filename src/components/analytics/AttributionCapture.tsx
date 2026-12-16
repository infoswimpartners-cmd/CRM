'use client';

import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { captureAndPersistClientAttribution } from '@/lib/ga4-attribution';

/**
 * 全ページ共通の流入元アトリビューション自動保存コンポーネント
 * LP着地時およびページ遷移時に gclid / wbraid / gbraid / UTM / GA4 client_id を
 * First-Party Cookie（90日・SameSite=Lax）および localStorage へ保存する
 */
export function AttributionCapture() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams?.toString() ?? '';

  useEffect(() => {
    captureAndPersistClientAttribution();
  }, [pathname, searchKey]);

  return null;
}
