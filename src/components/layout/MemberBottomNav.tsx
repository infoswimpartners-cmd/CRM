'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, BookOpen, FileText, CreditCard } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isMemberAuthRoute } from './MemberHeader';

interface MemberBottomNavProps {
    isMember?: boolean;
}

const BOTTOM_NAV_ITEMS = [
    {
        href: '/member/dashboard',
        icon: Home,
        label: 'ホーム',
        matchPrefixes: ['/member/dashboard'],
    },
    {
        href: '/member/skills',
        icon: BookOpen,
        label: '練習ガイド',
        matchPrefixes: ['/member/skills'],
    },
    {
        href: '/member/reports',
        icon: FileText,
        label: '記録・動画',
        matchPrefixes: ['/member/reports'],
    },
    {
        href: '/member/billing',
        icon: CreditCard,
        label: '契約',
        matchPrefixes: ['/member/billing', '/member/profile'],
    },
] as const;

/**
 * スマホ向け下部固定4タブナビゲーション
 */
export default function MemberBottomNav({ isMember: _isMember }: MemberBottomNavProps) {
    const pathname = usePathname();

    // 認証系・ポータル遷移ルートでは非表示
    if (isMemberAuthRoute(pathname)) return null;

    const activeIndex = BOTTOM_NAV_ITEMS.findIndex((item) =>
        item.matchPrefixes.some(
            (prefix) => pathname === prefix || pathname?.startsWith(`${prefix}/`)
        )
    );

    return (
        <div
            data-member-bottom-nav="true"
            className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-sm border-t border-[#CFE7F5] pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
            <nav
                aria-label="会員メインメニュー"
                className="relative max-w-lg mx-auto grid grid-cols-4 h-[68px]"
            >
                {/* アクティブタブの上部ライン */}
                {activeIndex >= 0 && (
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0 left-0 h-[2.5px] w-1/4 flex justify-center member-tab-indicator"
                        style={{ transform: `translateX(${activeIndex * 100}%)` }}
                    >
                        <span className="w-10 h-full bg-[#0277B6] rounded-b-full" />
                    </div>
                )}

                {BOTTOM_NAV_ITEMS.map((item, idx) => {
                    const isActive = idx === activeIndex;
                    const Icon = item.icon;

                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            aria-current={isActive ? 'page' : undefined}
                            className={cn(
                                'flex flex-col items-center justify-center gap-1 h-full min-h-[48px] px-1 active:bg-[#E8F6FD] transition-colors duration-200',
                                isActive
                                    ? 'text-[#0277B6]'
                                    : 'text-[#4A657C] hover:text-[#0F2940]'
                            )}
                        >
                            <span
                                className={cn(
                                    'inline-flex items-center justify-center px-3.5 py-1 rounded-full transition-colors duration-200',
                                    isActive ? 'bg-[#E8F6FD]' : 'bg-transparent'
                                )}
                            >
                                <Icon
                                    className="h-5 w-5 shrink-0"
                                    strokeWidth={isActive ? 2.2 : 1.75}
                                    aria-hidden="true"
                                />
                            </span>
                            <span
                                className={cn(
                                    'text-[11px] leading-none whitespace-nowrap',
                                    isActive ? 'font-bold text-[#0277B6]' : 'font-medium'
                                )}
                            >
                                {item.label}
                            </span>
                        </Link>
                    );
                })}
            </nav>
        </div>
    );
}
