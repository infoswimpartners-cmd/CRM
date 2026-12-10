'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { ArrowRight, Menu, X } from 'lucide-react';
import { buildLineCtaHref } from '@/lib/site/site-data';
import { LineIcon } from '@/components/site/SiteMotion';

const emptySubscribe = () => () => {};
const getIsPreviewHost = () => {
    const host = window.location.hostname.toLowerCase();
    return host !== 'swim-partners.com' && host !== 'site.localhost';
};
const getServerIsPreview = () => false;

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
    { href: '/swimmingcoach', label: 'コーチ紹介一覧' },
    { href: '/voices', label: '利用者の声一覧' },
    { href: '/faq', label: 'よくあるご質問全件' },
    { href: '/articles', label: 'お役立ち記事' },
    { href: '/corporate', label: '法人・学校さまへ' },
    { href: '/hiring', label: 'コーチ募集' },
];

export function SiteHeader({ isPreview: isPreviewProp }: SiteHeaderProps) {
    const pathname = usePathname() || '/';
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const detectedPreview = useSyncExternalStore(
        emptySubscribe,
        getIsPreviewHost,
        getServerIsPreview
    );
    const isPreview = isPreviewProp ?? detectedPreview;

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

    const homeHref = isPreview ? '/site' : '/';

    const resolveSectionHref = (hash: string) => {
        const isTopPage = pathname === '/' || pathname === '/site';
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
        <header className="sticky top-0 z-50 w-full bg-white/95 backdrop-blur-sm border-b border-[#D6EAF2]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-4">
                {/* 左: SWIM PARTNERS ロゴ */}
                <Link
                    href={homeHref}
                    className="flex items-center shrink-0 focus-visible:outline-2 focus-visible:outline-[#0E4D64] rounded-lg"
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
                <nav aria-label="メインナビゲーション" className="hidden lg:flex items-center justify-center flex-1">
                    <ul className="flex items-center gap-6 xl:gap-8">
                        {HEADER_NAV_ITEMS.map((item) => (
                            <li key={item.hash}>
                                <Link
                                    href={resolveSectionHref(item.hash)}
                                    className="py-2 text-[13px] xl:text-sm tracking-wide whitespace-nowrap text-[#2D3748] hover:text-[#0E4D64] font-medium transition-colors duration-200"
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
                        rel="noopener noreferrer"
                        className="group hidden md:inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs xl:text-sm font-bold whitespace-nowrap transition-colors duration-200"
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
                        className="lg:hidden inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-full border border-[#D6EAF2] bg-white text-[#2D3748] hover:border-[#0E4D64] text-xs font-bold whitespace-nowrap transition-colors"
                    >
                        {mobileMenuOpen ? (
                            <X className="w-4 h-4 shrink-0" aria-hidden="true" />
                        ) : (
                            <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
                        )}
                        <span>{mobileMenuOpen ? '閉じる' : 'メニュー'}</span>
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
                            rel="noopener noreferrer"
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
