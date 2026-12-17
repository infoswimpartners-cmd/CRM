'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Menu, X } from 'lucide-react';
import { pushDataLayer } from '@/lib/gtm';
import { LineIcon } from '@/components/site/SiteMotion';

const NAV_ITEMS = [
  { hash: '#why', label: '選ばれる理由' },
  { hash: '#lesson-style', label: 'レッスン内容' },
  { hash: '#areas', label: '対応エリア' },
  { hash: '#instructor', label: '講師紹介' },
  { hash: '#pricing', label: '料金プラン' },
  { hash: '#faq', label: 'よくあるご質問' },
];

/**
 * トップページ（SiteHeader）と完全統一したヘッダー
 * 全面FV上では透明オーバーレイとし、スクロール後に白ガラスヘッダーへ切り替える
 */
export function EnglishSwimHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 48);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const isOverlayHero = !scrolled && !mobileMenuOpen;

  const handleHeaderTrialClick = () => {
    pushDataLayer({
      event: 'sp_cta_click',
      cta_type: 'trial',
      cta_position: 'header',
      page_group: 'lp_english_swim',
    });
  };

  const handleMobileMenuLineClick = () => {
    pushDataLayer({
      event: 'sp_cta_click',
      cta_type: 'line',
      cta_position: 'header_menu',
      page_group: 'lp_english_swim',
    });
  };

  return (
    <>
      <header
        className={`fixed top-0 inset-x-0 z-50 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isOverlayHero
            ? 'bg-transparent border-b border-transparent'
            : mobileMenuOpen
              ? 'bg-white border-b border-[#D6EAF2]'
              : 'bg-white/95 backdrop-blur-sm border-b border-[#D6EAF2]'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-4">
        {/* 左: SWIM PARTNERS 公式ロゴ（Heroオーバーレイ時は中央ロゴと重複させない） */}
        <Link
          href="/english-swim"
          aria-hidden={isOverlayHero}
          tabIndex={isOverlayHero ? -1 : undefined}
          className={`flex items-center gap-2 shrink-0 focus-visible:outline-2 focus-visible:outline-[#0E4D64] rounded-lg transition-opacity duration-200 ${
            isOverlayHero ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <Image
            src="/logo_wide.png"
            alt="Swim Partners（スイムパートナーズ）"
            width={160}
            height={38}
            className="h-7 sm:h-8 w-auto object-contain"
            priority
          />
          <span className="hidden sm:inline text-xs font-bold tracking-wider text-[#0E4D64] border-l border-[#D6EAF2] pl-2.5">
            English Swim
          </span>
        </Link>

        {/* 中央ナビ（PC） */}
        <nav
          aria-label="英語水泳LP内ナビゲーション"
          className={`hidden lg:flex items-center flex-1 transition-all duration-300 ${
            isOverlayHero ? 'justify-end pr-5 xl:pr-7' : 'justify-center'
          }`}
        >
          <ul className="flex items-center gap-5 xl:gap-7">
            {NAV_ITEMS.map((item) => (
              <li key={item.hash}>
                <Link
                  href={item.hash}
                  className={`py-2 text-[13px] xl:text-sm tracking-wide whitespace-nowrap font-medium transition-colors duration-200 ${
                    isOverlayHero
                      ? 'text-white/95 hover:text-white drop-shadow-[0_1px_6px_rgba(5,24,36,0.45)]'
                      : 'text-[#2D3748] hover:text-[#0E4D64]'
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* 右: コンパクトピル型CTA + モバイルメニュー */}
        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/trial?course=english_swim&pos=header"
            onClick={handleHeaderTrialClick}
            className={`group hidden md:inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full text-white text-xs xl:text-sm font-bold whitespace-nowrap transition-all duration-200 ${
              isOverlayHero
                ? 'bg-[#0E4D64] hover:bg-[#0B3D50] shadow-[0_6px_20px_rgba(14,77,100,0.38)] ring-1 ring-white/45'
                : 'bg-[#0E4D64] hover:bg-[#0B3D50]'
            }`}
          >
            <span>体験を申し込む</span>
            <ArrowRight
              className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
              aria-hidden="true"
            />
          </Link>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="english-swim-mobile-menu"
            aria-label={mobileMenuOpen ? 'メニューを閉じる' : 'メニューを開く'}
            className={
              isOverlayHero
                ? 'lg:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-full text-white hover:bg-white/10 transition-colors cursor-pointer'
                : 'lg:hidden inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-full border border-[#D6EAF2] bg-white text-[#2D3748] hover:border-[#0E4D64] text-xs font-bold whitespace-nowrap transition-colors'
            }
          >
            {mobileMenuOpen ? (
              <>
                <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>閉じる</span>
              </>
            ) : isOverlayHero ? (
              <span
                className="flex flex-col items-end justify-center gap-[6px] drop-shadow-[0_1px_4px_rgba(5,24,36,0.5)]"
                aria-hidden="true"
              >
                <span className="block w-6 h-[1.5px] bg-white rounded-full" />
                <span className="block w-6 h-[1.5px] bg-white rounded-full" />
              </span>
            ) : (
              <>
                <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>メニュー</span>
              </>
            )}
          </button>
        </div>
      </div>
      </header>

      {/* モバイルドロップダウンメニュー（header外へ分離し、StickyMobileCtaより前面 z-[60] で全高表示） */}
      {mobileMenuOpen && (
        <div
          id="english-swim-mobile-menu"
          className="lg:hidden fixed inset-x-0 top-16 sm:top-20 bottom-0 z-[60] border-t border-[#D6EAF2] bg-white px-4 pt-5 pb-10 overflow-y-auto flex flex-col justify-between"
        >
          <div>
            <p className="text-[11px] font-bold tracking-widest uppercase text-[#0E4D64] mb-2">
              English Swim Menu
            </p>
            <ul className="divide-y divide-[#D6EAF2]">
              {NAV_ITEMS.map((item) => (
                <li key={item.hash}>
                  <Link
                    href={item.hash}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between py-3.5 text-sm font-medium text-[#2D3748] hover:text-[#0E4D64] transition-colors"
                  >
                    <span>{item.label}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#475569]" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-6 grid grid-cols-1 gap-2.5 pb-[env(safe-area-inset-bottom)]">
            <Link
              href="/trial?course=english_swim&pos=header_menu"
              onClick={() => {
                handleHeaderTrialClick();
                setMobileMenuOpen(false);
              }}
              className="w-full py-3.5 px-4 rounded-full bg-[#0E4D64] text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <span>モニター体験を申し込む（8,000円）</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </Link>
            <a
              href="/go/line?type=inquiry&pos=header_menu&page=/english-swim"
              target="_blank"
              rel="nofollow noopener noreferrer"
              onClick={handleMobileMenuLineClick}
              className="w-full py-3.5 px-4 rounded-full bg-[#05A847] text-white text-xs font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <LineIcon className="w-4 h-4" />
              <span>日本語でLINE相談する</span>
            </a>
          </div>
        </div>
      )}
    </>
  );
}
