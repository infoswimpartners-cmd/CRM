import React from 'react';
import { GoogleTagManager } from '@/components/analytics/GoogleTagManager';

/**
 * 退会申請ページ共通レイアウト
 * 会員向け計測（page_group: 'member'）を有効化する
 */
export default function WithdrawLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <GoogleTagManager />
      {children}
    </>
  );
}
