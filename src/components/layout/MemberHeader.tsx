'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/client';
import { signOut as nextAuthSignOut } from 'next-auth/react';
import { MemberBrandLogo } from '@/components/member/MemberBrandLogo';
import MemberMobileSidebar from './MemberMobileSidebar';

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
        return '水泳スキル';
    }
    if (pathname === '/member/reports' || pathname.startsWith('/member/reports/')) {
        return '記録・動画';
    }
    if (
        pathname === '/member/billing' ||
        pathname.startsWith('/member/billing/') ||
        pathname === '/member/profile' ||
        pathname.startsWith('/member/profile/')
    ) {
        return 'ご契約・設定';
    }
    return '会員マイページ';
}

/**
 * 会員マイページ共通ヘッダー
 */
export default function MemberHeader({
    studentName,
    planName,
}: MemberHeaderProps) {
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const pathname = usePathname();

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
            <header className="sticky top-0 z-40 w-full bg-white border-b border-[#E6E2DC]">
                <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Link
                            href="/member/dashboard"
                            className="lg:hidden inline-flex items-center shrink-0"
                            aria-label="Swim Partners ホームへ"
                        >
                            <MemberBrandLogo imgClassName="h-6 sm:h-7 w-auto" />
                        </Link>
                        <span
                            aria-hidden="true"
                            className="lg:hidden h-4 w-px bg-[#E6E2DC] shrink-0"
                        />
                        <p className="member-heading text-sm sm:text-base font-bold text-[#2D3748] truncate">
                            {pageTitle}
                        </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                        {studentName && (
                            <div className="hidden lg:flex items-center gap-2 text-right">
                                <span className="text-sm font-medium text-[#2D3748] whitespace-nowrap">
                                    {studentName} 様
                                </span>
                                {planName && (
                                    <span className="inline-flex items-center px-3 py-0.5 rounded-full border border-[#E6E2DC] bg-[#F3EFEA] text-xs font-medium text-[#0E4D64] whitespace-nowrap">
                                        {planName}
                                    </span>
                                )}
                            </div>
                        )}

                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => setIsSidebarOpen(true)}
                            aria-label="メニューを開く"
                            className="lg:hidden w-10 h-10 bg-[#FAF9F6] hover:bg-[#F3EFEA] border border-[#E6E2DC] rounded-full text-[#2D3748] shrink-0"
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
