'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { pushDataLayer } from '@/lib/gtm';
import { LineIcon } from '@/components/site/SiteMotion';

interface TrialCtaButtonProps {
  pos: string;
  label?: string;
  variant?: 'solid' | 'hero' | 'compact' | 'outline';
  className?: string;
}

/**
 * メインCTA：モニター体験申し込みボタン（/trial?course=english_swim&pos={pos}）
 */
export function TrialCtaButton({
  pos,
  label = 'モニター体験を申し込む',
  variant = 'solid',
  className = '',
}: TrialCtaButtonProps) {
  const href = `/trial?course=english_swim&pos=${encodeURIComponent(pos)}`;

  const handleClick = () => {
    pushDataLayer({
      event: 'sp_cta_click',
      cta_type: 'trial',
      cta_position: pos,
      page_group: 'lp_english_swim',
    });
  };

  if (variant === 'compact') {
    return (
      <Link
        href={href}
        onClick={handleClick}
        className={`group shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-full bg-[#0E4D64] hover:bg-[#0B3D50] active:scale-[0.98] text-white text-xs font-bold whitespace-nowrap transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E4D64] ${className}`}
      >
        <span>{label}</span>
        <ArrowRight
          className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
          aria-hidden="true"
        />
      </Link>
    );
  }

  if (variant === 'hero') {
    return (
      <Link
        href={href}
        onClick={handleClick}
        className={`group w-full sm:w-auto min-h-[52px] sm:min-h-[54px] px-6 sm:px-8 py-3.5 rounded-full bg-[#0E4D64] hover:bg-[#0B3D50] active:scale-[0.99] text-white text-xs sm:text-[15px] font-bold whitespace-nowrap inline-flex items-center justify-center gap-2.5 ring-2 ring-white/45 shadow-[0_10px_28px_rgba(14,77,100,0.38)] transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${className}`}
      >
        <span>{label}</span>
        <ArrowRight
          className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
          aria-hidden="true"
        />
      </Link>
    );
  }

  if (variant === 'outline') {
    return (
      <Link
        href={href}
        onClick={handleClick}
        className={`group w-full sm:w-auto px-6 sm:px-8 py-4 rounded-full border border-[#0E4D64] bg-white hover:bg-[#0E4D64] text-[#0E4D64] hover:text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E4D64] ${className}`}
      >
        <span>{label}</span>
        <ArrowRight
          className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
          aria-hidden="true"
        />
      </Link>
    );
  }

  return (
    <Link
      href={href}
      onClick={handleClick}
      className={`group w-full sm:w-auto px-6 sm:px-8 py-4 rounded-full bg-[#0E4D64] hover:bg-[#0B3D50] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E4D64] ${className}`}
    >
      <span>{label}</span>
      <ArrowRight
        className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
        aria-hidden="true"
      />
    </Link>
  );
}

interface LineCtaButtonProps {
  pos: string;
  label?: string;
  variant?: 'solid' | 'hero';
  className?: string;
}

/**
 * サブCTA：日本語でのLINE相談ボタン（/go/line?type=inquiry&pos={pos}&page=/english-swim）
 */
export function LineCtaButton({
  pos,
  label = '日本語でLINE相談する',
  variant = 'solid',
  className = '',
}: LineCtaButtonProps) {
  const href = `/go/line?type=inquiry&pos=${encodeURIComponent(pos)}&page=/english-swim`;

  const handleClick = () => {
    pushDataLayer({
      event: 'sp_cta_click',
      cta_type: 'line',
      cta_position: pos,
      page_group: 'lp_english_swim',
    });
  };

  if (variant === 'hero') {
    return (
      <a
        href={href}
        target="_blank"
        rel="nofollow noopener noreferrer"
        onClick={handleClick}
        className={`group w-full sm:w-auto min-h-[48px] sm:min-h-[54px] px-6 sm:px-7 py-3 rounded-full bg-[#06C755] hover:bg-[#05B34C] active:scale-[0.99] border border-white/55 text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(6,199,85,0.32)] transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${className}`}
      >
        <LineIcon className="w-4 h-4" />
        <span>{label}</span>
        <ArrowRight
          className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
          aria-hidden="true"
        />
      </a>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="nofollow noopener noreferrer"
      onClick={handleClick}
      className={`group w-full sm:w-auto px-6 sm:px-8 py-4 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#05A847] ${className}`}
    >
      <LineIcon className="w-4 h-4" />
      <span>{label}</span>
      <ArrowRight
        className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
        aria-hidden="true"
      />
    </a>
  );
}

interface CtaButtonGroupProps {
  pos: string;
  trialLabel?: string;
  lineLabel?: string;
  align?: 'start' | 'center';
}

/**
 * メインCTA＋LINEサブCTAのレスポンシブ並列グループ（360px幅では縦積み）
 */
export function CtaButtonGroup({
  pos,
  trialLabel = 'モニター体験を申し込む（8,000円）',
  lineLabel = '日本語でLINE相談する',
  align = 'center',
}: CtaButtonGroupProps) {
  return (
    <div
      className={`grid grid-cols-1 sm:flex sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto ${
        align === 'center' ? 'sm:justify-center' : 'sm:justify-start'
      }`}
    >
      <TrialCtaButton pos={pos} label={trialLabel} variant="solid" />
      <LineCtaButton pos={pos} label={lineLabel} variant="solid" />
    </div>
  );
}

/**
 * 対応エリアカード内のエリア指定付き体験導線リンク（/trial?course=english_swim&area={slug}&pos=area_{slug}）
 */
export function AreaTrialLink({
  areaSlug,
  areaTitle,
}: {
  areaSlug: string;
  areaTitle: string;
}) {
  const href = `/trial?course=english_swim&area=${encodeURIComponent(
    areaSlug
  )}&pos=${encodeURIComponent(`area_${areaSlug}`)}`;

  const handleClick = () => {
    pushDataLayer({
      event: 'sp_cta_click',
      cta_type: 'trial',
      cta_position: `area_${areaSlug}`,
      page_group: 'lp_english_swim',
    });
  };

  return (
    <Link
      href={href}
      onClick={handleClick}
      className="group inline-flex items-center gap-1.5 text-xs font-bold text-[#0E4D64] hover:text-[#2D3748] py-1 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E4D64] rounded"
    >
      <span>{areaTitle}の体験を相談する</span>
      <ArrowRight
        className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
        aria-hidden="true"
      />
    </Link>
  );
}
