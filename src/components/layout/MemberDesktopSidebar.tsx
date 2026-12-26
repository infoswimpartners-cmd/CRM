'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    Home,
    BookOpen,
    FileText,
    CreditCard,
    LogOut,
    ChevronRight,
    User,
    PanelLeftClose,
    PanelLeftOpen,
    Pin,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/client';
import { signOut as nextAuthSignOut } from 'next-auth/react';
import { cn } from '@/lib/utils';
import { MemberBrandLogo } from '@/components/member/MemberBrandLogo';
import { isMemberAuthRoute } from './MemberHeader';
import { usePortalSidebar } from './PortalSidebarContext';
import { SidebarSettingsPopover } from './SidebarSettingsPopover';
import { ResizablePaneHandle } from '@/components/line-chat/ResizablePaneHandle';
import {
    PORTAL_SIDEBAR_MAX_WIDTH,
    PORTAL_SIDEBAR_MIN_WIDTH,
} from '@/lib/line-pane-layout';
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip';

interface MemberDesktopSidebarProps {
    studentName?: string;
    planName?: string;
    isMember?: boolean;
}

export const MEMBER_SIDEBAR_NAV_ITEMS = [
    {
        href: '/member/dashboard',
        icon: Home,
        label: 'ホーム',
        subLabel: '受講状況・担当コーチ',
        matchPrefixes: ['/member/dashboard'],
    },
    {
        href: '/member/skills',
        icon: BookOpen,
        label: '練習ガイド',
        subLabel: '水泳辞書・学校体育の目安',
        matchPrefixes: ['/member/skills'],
    },
    {
        href: '/member/reports',
        icon: FileText,
        label: '記録・動画',
        subLabel: 'フィードバック・動画',
        matchPrefixes: ['/member/reports'],
    },
    {
        href: '/member/billing',
        icon: CreditCard,
        label: '契約',
        subLabel: '受講枠・お支払い・設定',
        matchPrefixes: ['/member/billing', '/member/profile'],
    },
] as const;

/**
 * デスクトップ向け固定サイドバー（4タブ構成・格納＆自動収納対応）
 */
export default function MemberDesktopSidebar({
    studentName,
    planName,
}: MemberDesktopSidebarProps) {
    const pathname = usePathname();
    const {
        settings,
        defaultWidthPx,
        isResizing,
        setIsResizing,
        setWidthPx,
        isEffectivelyCollapsed,
        isVisuallyExpanded,
        isCompletelyHidden,
        toggleCollapse,
        handleMouseEnter,
        handleMouseLeave,
        handleNavigate,
    } = usePortalSidebar();

    // 認証系・ポータル遷移ルートでは非表示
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

    // 占有幅はホバー展開時に変更せず、レイアウトのガタつきを防ぐ
    const placeholderWidthClass = !isEffectivelyCollapsed
        ? 'w-[var(--portal-sidebar-width,288px)]'
        : settings.collapseStyle === 'hidden'
          ? 'w-0'
          : 'w-20';

    const isOverlayMode = isEffectivelyCollapsed && isVisuallyExpanded;

    return (
        <TooltipProvider delayDuration={150}>
            {/* レイアウト上の占有幅を確保するスペーサー */}
            <div
                style={{ '--portal-sidebar-width': `${settings.widthPx}px` } as React.CSSProperties}
                className={cn(
                    'hidden lg:block shrink-0',
                    isResizing ? 'transition-none' : 'transition-[width] duration-200 ease-out',
                    placeholderWidthClass
                )}
                aria-hidden="true"
            />

            {/* 完全に隠れている状態で自動収納がONのとき、左端ホバーで開くための透明トリガー */}
            {isCompletelyHidden && settings.autoHideOnLeave && (
                <div
                    onMouseEnter={handleMouseEnter}
                    aria-hidden="true"
                    className="hidden lg:block fixed left-0 top-0 h-screen w-2.5 z-50"
                />
            )}

            <aside
                onMouseEnter={handleMouseEnter}
                onMouseLeave={handleMouseLeave}
                style={{ '--portal-sidebar-width': `${settings.widthPx}px` } as React.CSSProperties}
                className={cn(
                    'fixed left-0 top-0 h-screen bg-white border-r border-[#CFE7F5] flex-col z-50 hidden lg:flex overflow-hidden',
                    isResizing ? 'transition-none' : 'transition-all duration-200 ease-out',
                    isVisuallyExpanded ? 'w-[var(--portal-sidebar-width,288px)]' : 'w-20',
                    isCompletelyHidden ? '-translate-x-full pointer-events-none' : 'translate-x-0',
                    isOverlayMode && 'shadow-2xl'
                )}
            >
                {isVisuallyExpanded && !isCompletelyHidden && (
                    <ResizablePaneHandle
                        side="left"
                        width={settings.widthPx}
                        min={PORTAL_SIDEBAR_MIN_WIDTH}
                        max={PORTAL_SIDEBAR_MAX_WIDTH}
                        defaultWidth={defaultWidthPx}
                        label="会員サイドパネルの幅を調整"
                        onResize={setWidthPx}
                        onResizeStateChange={setIsResizing}
                    />
                )}
                {/* ブランドロゴ & 格納ボタン */}
                <div
                    className={cn(
                        'h-16 border-b border-[#CFE7F5] flex items-center shrink-0',
                        isVisuallyExpanded ? 'px-5 justify-between gap-2' : 'px-3 justify-center'
                    )}
                >
                    {isVisuallyExpanded ? (
                        <>
                            <Link href="/member/dashboard" onClick={handleNavigate} className="inline-flex items-center min-w-0">
                                <MemberBrandLogo imgClassName="h-7 w-auto" />
                            </Link>
                            <button
                                type="button"
                                onClick={toggleCollapse}
                                title={
                                    settings.autoHideOnLeave
                                        ? '固定表示にする（ピン留め）'
                                        : 'サイドパネルをしまう (⌘B / Ctrl+B)'
                                }
                                aria-label={
                                    settings.autoHideOnLeave
                                        ? '固定表示にする'
                                        : 'サイドパネルをしまう'
                                }
                                className={cn(
                                    'inline-flex items-center justify-center h-9 w-9 rounded-xl shrink-0 transition-colors',
                                    settings.autoHideOnLeave
                                        ? 'text-[#0277B6] bg-[#E8F6FD] hover:bg-[#CFE7F5]/60'
                                        : 'text-[#4A657C] hover:text-[#0F2940] hover:bg-[#F3FAFE]'
                                )}
                            >
                                {settings.autoHideOnLeave ? (
                                    <Pin className="h-4 w-4" />
                                ) : (
                                    <PanelLeftClose className="h-4 w-4" />
                                )}
                            </button>
                        </>
                    ) : (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <button
                                    type="button"
                                    onClick={toggleCollapse}
                                    aria-label="サイドパネルを開く"
                                    className="inline-flex items-center justify-center h-10 w-10 rounded-xl text-[#4A657C] hover:text-[#0277B6] hover:bg-[#F3FAFE] transition-colors"
                                >
                                    <PanelLeftOpen className="h-5 w-5" />
                                </button>
                            </TooltipTrigger>
                            <TooltipContent side="right" sideOffset={10}>
                                サイドパネルを開く (⌘B / Ctrl+B)
                            </TooltipContent>
                        </Tooltip>
                    )}
                </div>

                {/* 会員情報サマリー */}
                {isVisuallyExpanded ? (
                    <div className="p-4 border-b border-[#CFE7F5]">
                        <div className="flex items-center gap-3 p-4 rounded-xl bg-[#F3FAFE] border border-[#CFE7F5]">
                            <div className="w-10 h-10 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] flex items-center justify-center text-[#0277B6] shrink-0">
                                <User className="w-5 h-5" aria-hidden="true" />
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-medium text-[#4A657C] leading-none mb-1">
                                    会員マイページ
                                </p>
                                <p className="font-bold text-[#0F2940] text-sm truncate">
                                    {studentName ? `${studentName} 様` : '会員 様'}
                                </p>
                                {planName && (
                                    <p className="text-xs text-[#4A657C] truncate mt-0.5">
                                        {planName}
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="py-3.5 flex justify-center border-b border-[#CFE7F5]">
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <div className="w-10 h-10 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] flex items-center justify-center text-[#0277B6]">
                                    <User className="w-5 h-5" aria-hidden="true" />
                                </div>
                            </TooltipTrigger>
                            <TooltipContent side="right" sideOffset={10}>
                                {studentName ? `${studentName} 様` : '会員 様'}
                            </TooltipContent>
                        </Tooltip>
                    </div>
                )}

                {/* ナビゲーション */}
                <nav
                    aria-label="会員ナビゲーション"
                    className={cn('space-y-1.5 flex-1 overflow-y-auto', isVisuallyExpanded ? 'p-4' : 'p-2.5')}
                >
                    {MEMBER_SIDEBAR_NAV_ITEMS.map((item) => {
                        const isActive = item.matchPrefixes.some(
                            (prefix) => pathname === prefix || pathname?.startsWith(`${prefix}/`)
                        );
                        const Icon = item.icon;

                        const linkEl = (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={handleNavigate}
                                aria-current={isActive ? 'page' : undefined}
                                className={cn(
                                    'flex items-center w-full rounded-xl border transition-colors duration-300 group',
                                    isVisuallyExpanded
                                        ? 'justify-between gap-3 px-4 py-3'
                                        : 'justify-center px-0 py-3',
                                    isActive
                                        ? 'bg-[#0277B6] border-[#0277B6] text-white'
                                        : 'bg-white border-transparent text-[#4A657C] hover:bg-[#F3FAFE] hover:text-[#0F2940]'
                                )}
                            >
                                <div className={cn('flex items-center min-w-0', isVisuallyExpanded ? 'gap-3 flex-1' : 'justify-center')}>
                                    <Icon
                                        className={cn(
                                            'w-5 h-5 shrink-0',
                                            isActive ? 'text-white' : 'text-[#4A657C] group-hover:text-[#0277B6]'
                                        )}
                                        aria-hidden="true"
                                    />
                                    {isVisuallyExpanded && (
                                        <div className="min-w-0 flex-1">
                                            <p className="font-bold text-sm leading-snug whitespace-nowrap">
                                                {item.label}
                                            </p>
                                            <p
                                                className={cn(
                                                    'text-xs leading-snug truncate',
                                                    isActive ? 'text-white/85' : 'text-[#4A657C]'
                                                )}
                                            >
                                                {item.subLabel}
                                            </p>
                                        </div>
                                    )}
                                </div>
                                {isVisuallyExpanded && (
                                    <ChevronRight
                                        className={cn(
                                            'w-4 h-4 shrink-0 member-arrow-shift',
                                            isActive ? 'text-white/85' : 'text-[#4A657C]/40'
                                        )}
                                        aria-hidden="true"
                                    />
                                )}
                            </Link>
                        );

                        if (isVisuallyExpanded) {
                            return linkEl;
                        }

                        return (
                            <Tooltip key={item.href}>
                                <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
                                <TooltipContent side="right" sideOffset={10} className="font-medium">
                                    {item.label}
                                </TooltipContent>
                            </Tooltip>
                        );
                    })}
                </nav>

                {/* パネル設定・ログアウト */}
                <div
                    className={cn(
                        'border-t border-[#CFE7F5] bg-[#F3FAFE] space-y-2',
                        isVisuallyExpanded ? 'p-4' : 'p-2.5 flex flex-col items-center'
                    )}
                >
                    <SidebarSettingsPopover
                        compact={!isVisuallyExpanded}
                        side="right"
                        align="end"
                        tone="sky"
                        className={
                            isVisuallyExpanded
                                ? 'w-full justify-start px-4 py-2 text-[#4A657C] hover:text-[#0F2940] hover:bg-white rounded-xl border border-transparent hover:border-[#CFE7F5]'
                                : 'h-10 w-10 rounded-xl text-[#4A657C] hover:text-[#0277B6] hover:bg-white'
                        }
                    />

                    {isVisuallyExpanded ? (
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={handleLogout}
                            className="w-full justify-start text-[#4A657C] hover:text-rose-700 hover:bg-rose-50 border border-[#CFE7F5] bg-white hover:border-rose-200 rounded-full h-11 px-4 whitespace-nowrap"
                        >
                            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span className="font-medium text-sm">ログアウト</span>
                        </Button>
                    ) : (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    onClick={handleLogout}
                                    aria-label="ログアウト"
                                    className="text-[#4A657C] hover:text-rose-700 hover:bg-rose-50 border border-[#CFE7F5] bg-white hover:border-rose-200 rounded-full h-10 w-10"
                                >
                                    <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent side="right" sideOffset={10}>
                                ログアウト
                            </TooltipContent>
                        </Tooltip>
                    )}
                </div>
            </aside>
        </TooltipProvider>
    );
}
