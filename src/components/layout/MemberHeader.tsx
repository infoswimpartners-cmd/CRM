'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/client';
import { signOut as nextAuthSignOut } from 'next-auth/react';
import { MemberBrandLogo } from '@/components/member/MemberBrandLogo';
import MemberMobileSidebar from './MemberMobileSidebar';
import { usePortalSidebar } from './PortalSidebarContext';
import { SidebarSettingsPopover } from './SidebarSettingsPopover';

/**
 * ナビゲーション（ヘッダー・サイドバー・ボトムナビ）を非表示にする認証・特殊ルート一覧
 */
export const MEMBER_AUTH_ROUTES = [
    '/member/login',
    '/member/activate',
    '/member/forgot-password',
    '/member/update-password',
    '/member/link-error',
    '/member/billing/stripe-portal',
    '/member/signup',
] as const;

/**
 * 現在のパスが認証・特殊ルートかどうかを判定する
 */
export function isMemberAuthRoute(pathname: string | null): boolean {
    if (!pathname) return false;
    return MEMBER_AUTH_ROUTES.some(
        (route) => pathname === route || pathname.startsWith(`${route}/`)
    );
}

interface MemberHeaderProps {
    studentName?: string;
    planName?: string;
    isMember?: boolean;
    unreadAnnouncementCount?: number;
}

/**
 * 現在のパスに応じた日本語ページタイトルを返す
 */
function getPageTitle(pathname: string | null): string {
    if (!pathname) return '会員マイページ';
    if (pathname === '/member/dashboard' || pathname.startsWith('/member/dashboard/')) {
        return 'ホーム';
    }
    if (pathname === '/member/skills' || pathname.startsWith('/member/skills/')) {
        return '練習ガイド';
    }
    if (pathname === '/member/reports' || pathname.startsWith('/member/reports/')) {
        return '記録・動画';
    }
    if (pathname === '/member/news' || pathname.startsWith('/member/news/')) {
        return 'お知らせ・記事';
    }
    if (pathname === '/member/articles' || pathname.startsWith('/member/articles/')) {
        return 'お役立ち記事';
    }
    if (
        pathname === '/member/billing' ||
        pathname.startsWith('/member/billing/') ||
        pathname === '/member/profile' ||
        pathname.startsWith('/member/profile/')
    ) {
        return 'ご契約';
    }
    return '会員マイページ';
}

/**
 * 会員マイページ共通ヘッダー
 */
export default function MemberHeader({
    studentName,
    planName,
    unreadAnnouncementCount = 0,
}: MemberHeaderProps) {
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const pathname = usePathname();
    const { isEffectivelyCollapsed, toggleCollapse, settings } = usePortalSidebar();

    // 認証系・ポータル遷移ルートではヘッダーを非表示
    if (isMemberAuthRoute(pathname)) return null;

    // Supabase Auth と NextAuth の両方を確実にサインアウトする
    const handleLogout = async () => {
        try {
            const supabase = createClient();
            await supabase.auth.signOut();
        } catch (error) {
            console.error('Supabase signOut error:', error);
        } finally {
            await nextAuthSignOut({ callbackUrl: '/member/login' });
        }
    };

    const pageTitle = getPageTitle(pathname);

    return (
        <>
            <header className="sticky top-0 z-40 w-full bg-white/95 backdrop-blur-sm border-b border-[#CFE7F5]">
                <div className="w-full max-w-5xl mx-auto px-3.5 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3">
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                        <div className="hidden lg:flex items-center gap-1 shrink-0">
                            <button
                                type="button"
                                onClick={toggleCollapse}
                                title={
                                    settings.autoHideOnLeave
                                        ? 'サイドパネルを固定表示する (⌘B / Ctrl+B)'
                                        : isEffectivelyCollapsed
                                          ? 'サイドパネルを開く (⌘B / Ctrl+B)'
                                          : 'サイドパネルをしまう (⌘B / Ctrl+B)'
                                }
                                aria-label={isEffectivelyCollapsed ? 'サイドパネルを開く' : 'サイドパネルをしまう'}
                                className="inline-flex items-center justify-center h-9 w-9 rounded-xl text-[#4A657C] hover:text-[#0277B6] hover:bg-[#F3FAFE] transition-colors"
                            >
                                {isEffectivelyCollapsed ? (
                                    <PanelLeftOpen className="h-4.5 w-4.5" />
                                ) : (
                                    <PanelLeftClose className="h-4.5 w-4.5" />
                                )}
                            </button>
                            {isEffectivelyCollapsed && settings.collapseStyle === 'hidden' && (
                                <SidebarSettingsPopover compact side="bottom" align="start" tone="sky" />
                            )}
                        </div>
                        <Link
                            href="/member/dashboard"
                            className="lg:hidden inline-flex items-center shrink-0 min-h-[44px]"
                            aria-label="Swim Partners ホームへ"
                        >
                            <MemberBrandLogo imgClassName="h-5 sm:h-6 w-auto" />
                        </Link>
                        <span
                            aria-hidden="true"
                            className="lg:hidden h-4 w-px bg-[#CFE7F5] shrink-0"
                        />
                        <p className="member-heading text-[13px] sm:text-base font-bold text-[#0F2940] whitespace-nowrap truncate">
                            {pageTitle}
                        </p>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                        {studentName && (
                            <div className="hidden lg:flex items-center gap-2 text-right">
                                <span className="text-sm font-medium text-[#0F2940] whitespace-nowrap">
                                    {studentName} 様
                                </span>
                                {planName && (
                                    <span className="inline-flex items-center px-3.5 py-1 rounded-full border border-[#CFE7F5] bg-[#E8F6FD] text-xs font-semibold text-[#0369A1] whitespace-nowrap">
                                        {planName}
                                    </span>
                                )}
                            </div>
                        )}

                        <Link
                            href="/member/news"
                            aria-label={
                                unreadAnnouncementCount > 0
                                    ? `お知らせ・お役立ち記事（未読${unreadAnnouncementCount}件）`
                                    : 'お知らせ・お役立ち記事を見る'
                            }
                            className="relative inline-flex items-center justify-center w-11 h-11 rounded-full border border-[#CFE7F5] bg-[#F3FAFE] hover:bg-[#E8F6FD] active:bg-[#D9F0FC] text-[#0369A1] transition-colors shrink-0"
                        >
                            <Bell className="h-[19px] w-[19px] shrink-0" aria-hidden="true" />
                            {unreadAnnouncementCount > 0 && (
                                <span
                                    aria-hidden="true"
                                    className="absolute -top-0.5 -right-0.5 min-w-[19px] h-[19px] px-1 rounded-full bg-[#0277B6] text-white text-[10px] font-bold flex items-center justify-center member-tabular tabular-nums border-2 border-white"
                                >
                                    {unreadAnnouncementCount > 9 ? '9+' : unreadAnnouncementCount}
                                </span>
                            )}
                        </Link>

                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => setIsSidebarOpen(true)}
                            aria-label="メニューを開く"
                            className="lg:hidden w-11 h-11 bg-[#F3FAFE] hover:bg-[#E8F6FD] active:bg-[#D9F0FC] border border-[#CFE7F5] rounded-full text-[#0F2940] shrink-0"
                        >
                            <Menu className="h-5 w-5 shrink-0" />
                        </Button>
                    </div>
                </div>
            </header>

            <MemberMobileSidebar
                isOpen={isSidebarOpen}
                onClose={() => setIsSidebarOpen(false)}
                studentName={studentName}
                planName={planName}
                handleLogout={handleLogout}
            />
        </>
    );
}
