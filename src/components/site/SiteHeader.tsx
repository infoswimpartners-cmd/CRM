'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { ArrowRight, Menu, X } from 'lucide-react';
import { buildLineCtaHref } from '@/lib/site/site-data';
import { LineIcon } from '@/components/site/SiteMotion';

interface SiteHeaderProps {
    isPreview?: boolean;
}

const HEADER_NAV_ITEMS = [
    { hash: '#how-to-start', label: '始め方' },
    { hash: '#service', label: 'レッスンについて' },
    { hash: '#coach', label: 'コーチ紹介' },
    { hash: '#pricing', label: '料金プラン' },
    { hash: '#faq', label: 'よくあるご質問' },
];

const SUB_PAGE_LINKS = [
    { href: '/course-price', label: '料金プラン・システム詳細' },
    { href: '/english-swim', label: '英語×マンツーマン水泳' },
    { href: '/swimmingcoach', label: 'コーチ紹介一覧' },
    { href: '/voices', label: '利用者の声一覧' },
    { href: '/faq', label: 'よくあるご質問全件' },
    { href: '/articles', label: 'お役立ち記事' },
    { href: '/corporate', label: '法人・学校さまへ' },
    { href: '/hiring', label: 'コーチ募集' },
];

export function SiteHeader({ isPreview }: SiteHeaderProps) {
    const pathname = usePathname() || '/';
    // Middlewareヘッダーに依存せず、現在のパスからプレビュー表示かを判定する
    const resolvedIsPreview = isPreview ?? (pathname === '/site' || pathname.startsWith('/site/'));
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const isTopPage = pathname === '/' || pathname === '/site';
    const isFullBleedHeroPage =
        isTopPage ||
        pathname.startsWith('/personal_swim/') ||
        pathname === '/adult/tokyo-minato-shibuya-shinagawa-meguro' ||
        pathname === '/site/adult/tokyo-minato-shibuya-shinagawa-meguro';
    const [scrolled, setScrolled] = useState(false);

    // トップページおよび地域LPの全面FV上では透明ヘッダーとし、スクロール後に白ガラスヘッダーへ切り替える
    useEffect(() => {
        if (!isFullBleedHeroPage) {
            return;
        }

        const handleScroll = () => {
            setScrolled(window.scrollY > 48);
        };

        handleScroll();
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => {
            window.removeEventListener('scroll', handleScroll);
        };
    }, [isFullBleedHeroPage]);

    const isOverlayHero = isFullBleedHeroPage && !scrolled && !mobileMenuOpen;

    // モバイルメニュー展開中の背面スクロール防止と Escape キーでの閉じる操作
    useEffect(() => {
        if (!mobileMenuOpen) return;

        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setMobileMenuOpen(false);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            document.body.style.overflow = prevOverflow;
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [mobileMenuOpen]);

    const homeHref = resolvedIsPreview ? '/site' : '/';

    const resolveSectionHref = (hash: string) => {
        return isTopPage ? hash : `${homeHref}${hash}`;
    };

    const isCurrentPath = (href: string) => {
        const cleanPathname = pathname.startsWith('/site')
            ? pathname.replace(/^\/site/, '') || '/'
            : pathname;
        return cleanPathname === href || cleanPathname.startsWith(`${href}/`);
    };

    const lineHref = buildLineCtaHref({
        type: 'apply',
        pos: 'header',
        page: pathname,
    });

    return (
        <header
            className={`${
                isFullBleedHeroPage ? 'fixed top-0 inset-x-0' : 'sticky top-0 w-full'
            } z-50 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isOverlayHero
                    ? 'bg-transparent border-b border-transparent'
                    : 'bg-white/95 backdrop-blur-sm border-b border-[#D6EAF2]'
            }`}
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-4">
                {/* 左: SWIM PARTNERS ロゴ（全面FV上では左上のスタンプ・中央筆記体と重複させない） */}
                <Link
                    href={homeHref}
                    aria-hidden={isOverlayHero}
                    tabIndex={isOverlayHero ? -1 : undefined}
                    className={`flex items-center shrink-0 focus-visible:outline-2 focus-visible:outline-[#0E4D64] rounded-lg transition-opacity duration-200 ${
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
                </Link>

                {/* 中央ナビ（PC） */}
                <nav
                    aria-label="メインナビゲーション"
                    className={`hidden lg:flex items-center flex-1 transition-all duration-300 ${
                        isOverlayHero ? 'justify-end pr-5 xl:pr-7' : 'justify-center'
                    }`}
                >
                    <ul className="flex items-center gap-6 xl:gap-8">
                        {HEADER_NAV_ITEMS.map((item) => (
                            <li key={item.hash}>
                                <Link
                                    href={resolveSectionHref(item.hash)}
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

                {/* 右: ピル型CTAボタン（PC/タブレット） + モバイルメニュー */}
                <div className="flex items-center gap-2.5 shrink-0">
                    <a
                        href={lineHref}
                        target="_blank"
                        rel="nofollow noopener noreferrer"
                        className={`group hidden md:inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-white text-xs xl:text-sm font-bold whitespace-nowrap transition-all duration-200 ${
                            isOverlayHero
                                ? 'bg-[#06C755] hover:bg-[#05B34C] shadow-[0_6px_20px_rgba(6,199,85,0.38)] ring-1 ring-white/45'
                                : 'bg-[#05A847] hover:bg-[#04913D]'
                        }`}
                    >
                        <LineIcon className="w-4 h-4" />
                        <span>LINEで体験予約・相談</span>
                        <ArrowRight
                            className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                            aria-hidden="true"
                        />
                    </a>

                    <button
                        type="button"
                        onClick={() => setMobileMenuOpen((prev) => !prev)}
                        aria-expanded={mobileMenuOpen}
                        aria-controls="mobile-site-menu"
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

            {mobileMenuOpen && (
                <div
                    id="mobile-site-menu"
                    className="lg:hidden border-t border-[#D6EAF2] bg-white px-4 pt-5 pb-8 max-h-[calc(100dvh-4rem)] overflow-y-auto"
                >
                    <p className="text-[11px] font-bold tracking-widest uppercase text-[#0E4D64] mb-2">
                        Menu
                    </p>
                    <ul className="divide-y divide-[#D6EAF2]">
                        {HEADER_NAV_ITEMS.map((item) => (
                            <li key={item.hash}>
                                <Link
                                    href={resolveSectionHref(item.hash)}
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="flex items-center justify-between py-3 text-sm font-medium text-[#2D3748] hover:text-[#0E4D64] transition-colors"
                                >
                                    <span>{item.label}</span>
                                    <ArrowRight className="w-3.5 h-3.5 text-[#475569]" aria-hidden="true" />
                                </Link>
                            </li>
                        ))}
                    </ul>

                    <p className="text-[11px] font-bold tracking-widest uppercase text-[#0E4D64] mt-5 mb-2">
                        Detail Pages
                    </p>
                    <ul className="grid grid-cols-2 gap-2">
                        {SUB_PAGE_LINKS.map((item) => {
                            const active = isCurrentPath(item.href);
                            return (
                                <li key={item.href}>
                                    <Link
                                        href={item.href}
                                        aria-current={active ? 'page' : undefined}
                                        onClick={() => setMobileMenuOpen(false)}
                                        className={`block px-3 py-2.5 rounded-xl border text-xs font-medium transition-colors ${
                                            active
                                                ? 'border-[#0E4D64] bg-[#E6F4F9] text-[#0E4D64] font-bold'
                                                : 'border-[#D6EAF2] bg-[#F4FAFC] text-[#2D3748] hover:border-[#0E4D64]'
                                        }`}
                                    >
                                        {item.label}
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>

                    <div className="mt-5 pt-4 border-t border-[#D6EAF2] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <a
                            href={lineHref}
                            target="_blank"
                            rel="nofollow noopener noreferrer"
                            onClick={() => setMobileMenuOpen(false)}
                            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-sm font-bold whitespace-nowrap"
                        >
                            <LineIcon className="w-4 h-4" />
                            <span>LINEで体験予約・相談</span>
                        </a>
                        <Link
                            href="/trial"
                            onClick={() => setMobileMenuOpen(false)}
                            className="w-full inline-flex items-center justify-center px-4 py-3 rounded-full border border-[#0E4D64] text-[#0E4D64] hover:bg-[#0E4D64] hover:text-white text-sm font-bold whitespace-nowrap transition-colors"
                        >
                            Webフォームから体験申込
                        </Link>
                    </div>
                </div>
            )}
        </header>
    );
}
