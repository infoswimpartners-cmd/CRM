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
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/client';
import { signOut as nextAuthSignOut } from 'next-auth/react';
import { cn } from '@/lib/utils';
import { MemberBrandLogo } from '@/components/member/MemberBrandLogo';
import { isMemberAuthRoute } from './MemberHeader';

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
 * デスクトップ向け固定サイドバー（4タブ構成）
 */
export default function MemberDesktopSidebar({
    studentName,
    planName,
}: MemberDesktopSidebarProps) {
    const pathname = usePathname();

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

    return (
        <aside className="sticky top-0 h-screen bg-white border-r border-[#CFE7F5] flex-col w-72 shrink-0 z-30 hidden lg:flex">
            {/* ブランドロゴ */}
            <div className="h-16 px-6 border-b border-[#CFE7F5] flex items-center">
                <Link href="/member/dashboard" className="inline-flex items-center">
                    <MemberBrandLogo imgClassName="h-7 w-auto" />
                </Link>
            </div>

            {/* 会員情報サマリー */}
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

            {/* ナビゲーション */}
            <nav aria-label="会員ナビゲーション" className="p-4 space-y-1.5 flex-1 overflow-y-auto">
                {MEMBER_SIDEBAR_NAV_ITEMS.map((item) => {
                    const isActive = item.matchPrefixes.some(
                        (prefix) => pathname === prefix || pathname?.startsWith(`${prefix}/`)
                    );
                    const Icon = item.icon;

                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            aria-current={isActive ? 'page' : undefined}
                            className={cn(
                                'flex items-center justify-between gap-3 w-full px-4 py-3 rounded-xl border transition-colors duration-300 group',
                                isActive
                                    ? 'bg-[#0277B6] border-[#0277B6] text-white'
                                    : 'bg-white border-transparent text-[#4A657C] hover:bg-[#F3FAFE] hover:text-[#0F2940]'
                            )}
                        >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                                <Icon
                                    className={cn(
                                        'w-5 h-5 shrink-0',
                                        isActive ? 'text-white' : 'text-[#4A657C] group-hover:text-[#0277B6]'
                                    )}
                                    aria-hidden="true"
                                />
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
                            </div>
                            <ChevronRight
                                className={cn(
                                    'w-4 h-4 shrink-0 member-arrow-shift',
                                    isActive ? 'text-white/85' : 'text-[#4A657C]/40'
                                )}
                                aria-hidden="true"
                            />
                        </Link>
                    );
                })}
            </nav>

            {/* ログアウト */}
            <div className="p-4 border-t border-[#CFE7F5] bg-[#F3FAFE]">
                <Button
                    type="button"
                    variant="ghost"
                    onClick={handleLogout}
                    className="w-full justify-start text-[#4A657C] hover:text-rose-700 hover:bg-rose-50 border border-[#CFE7F5] bg-white hover:border-rose-200 rounded-full h-11 px-4 whitespace-nowrap"
                >
                    <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="font-medium text-sm">ログアウト</span>
                </Button>
            </div>
        </aside>
    );
}
