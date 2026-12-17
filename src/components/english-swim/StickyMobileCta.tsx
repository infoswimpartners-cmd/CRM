'use client';

import React, { useEffect, useState } from 'react';
import { TrialCtaButton } from './CtaLinks';

/**
 * トップページ（StickyMobileCta）と完全統一したモバイル専用下部追従CTAバー
 * Hero通過後（scrollY > 360）に下から滑らかに出現し、白ガラス背景＋上部1pxボーダー（#D6EAF2）
 */
export function StickyMobileCta() {
  const [scrolledPastHero, setScrolledPastHero] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolledPastHero(window.scrollY > 360);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <div
      aria-hidden={!scrolledPastHero}
      role="region"
      aria-label="モニター体験のお申し込みバー"
      className={`md:hidden fixed inset-x-0 bottom-0 z-40 bg-white/95 backdrop-blur-sm border-t border-[#D6EAF2] px-4 py-2.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        scrolledPastHero
          ? 'translate-y-0 opacity-100'
          : 'translate-y-full opacity-0 pointer-events-none'
      }`}
      style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
    >
      <div className="max-w-lg mx-auto min-h-[48px] flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="sp-num text-[11px] font-bold text-[#0E4D64] leading-tight truncate">
            モニター体験 8,000円
          </p>
          <p className="text-[11px] text-[#475569] leading-tight mt-0.5 truncate">
            入会金0円・今決済なし
          </p>
        </div>

        <TrialCtaButton
          pos="sticky_sp"
          label="モニター体験を申し込む"
          variant="compact"
          className={scrolledPastHero ? '' : 'pointer-events-none'}
        />
      </div>
    </div>
  );
}
