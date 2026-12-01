"use client";

import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { signOut as nextAuthSignOut } from "next-auth/react";
import { Bell, Menu, Crown, Sparkles } from "lucide-react";
import { useState } from "react";
import { usePathname } from 'next/navigation';
import MemberMobileSidebar from "./MemberMobileSidebar";
import { cn } from "@/lib/utils";

interface MemberHeaderProps {
    unreadCount?: number;
    studentName?: string;
    planName?: string;
    isTrioMember?: boolean;
    isMember?: boolean;
}

/**
 * MemberHeader
 * 明るくクールな洗練されたヘッダー
 */
export default function MemberHeader({ unreadCount = 0, studentName, planName, isTrioMember = false, isMember = false }: MemberHeaderProps) {
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const pathname = usePathname();

    if (pathname === '/member/login' || pathname === '/member/signup') return null;

    const handleLogout = async () => {
        try {
            const supabase = createClient();
            await supabase.auth.signOut();
        } catch (error) {
            console.error('Supabase signOut error:', error);
        } finally {
            await nextAuthSignOut({ callbackUrl: "/member/login" });
        }
    };

    // 現在のページ名を判定
    const getPageTitle = () => {
        if (pathname === '/trio') return 'The Trio';
        if (pathname === '/member/profile') return 'Account';
        if (pathname === '/member/billing') return 'Billing';
        return 'Home';
    };

    return (
        <>
            <header className="sticky top-0 z-50 w-full bg-white/85 backdrop-blur-xl border-b border-sky-100/70 shadow-[0_4px_30px_rgba(56,189,248,0.04)]">
                <div className="container mx-auto px-4 md:px-6 h-16 md:h-20 flex items-center justify-between gap-2 sm:gap-3 max-w-5xl min-w-0">
                    {/* 左側：ロゴ／ページタイトル＋プラン名バッジ（360px幅でも省略表示で折り返し崩れを防止） */}
                    <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                        <Link href="/member/dashboard" className="flex items-center gap-3 group shrink-0">
                            <div className="relative w-24 h-7 sm:w-28 sm:h-8 md:w-32 md:h-9 lg:hidden shrink-0">
                                <Image
                                    src="/logo.png"
                                    alt="Swim Partners"
                                    fill
                                    className="object-contain"
                                    priority
                                />
                            </div>
                            <span className="hidden lg:inline-block text-xs text-sky-600 font-black uppercase tracking-[0.2em] group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
                                {getPageTitle()}
                            </span>
                        </Link>

                        {planName && (
                            <div
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200/80 text-sky-700 min-w-0 max-w-[140px] sm:max-w-[220px] lg:max-w-[260px]"
                                title={planName}
                            >
                                <Crown className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                                <span className="text-[11px] sm:text-xs font-bold truncate">
                                    {planName}
                                </span>
                            </div>
                        )}
                    </div>

                    {/* 右側：通知・メニュー・デスクトップ会員名 */}
                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                        {unreadCount > 0 && (
                            <Link
                                href="/member/notifications"
                                aria-label={`未読のお知らせ ${unreadCount}件`}
                                className="relative inline-flex items-center justify-center w-11 h-11 bg-sky-50/70 hover:bg-white border border-sky-200/70 rounded-2xl transition-all shadow-2xs group shrink-0"
                            >
                                <Bell className="w-5 h-5 text-slate-700 group-hover:rotate-12 transition-transform shrink-0" />
                                <span className="absolute top-2 right-2 w-2.5 h-2.5 bg-rose-500 rounded-full border-2 border-white shadow-sm" />
                            </Link>
                        )}

                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setIsSidebarOpen(true)}
                            aria-label="メニューを開く"
                            className="lg:hidden w-11 h-11 bg-sky-50/70 hover:bg-white border border-sky-200/70 rounded-2xl text-slate-700 transition-all shrink-0"
                        >
                            <Menu className="h-5 w-5 text-slate-700 shrink-0" />
                        </Button>

                        <div
                            className="hidden lg:flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 bg-sky-50/60 border border-sky-100 rounded-2xl max-w-[240px] min-w-0"
                            title={studentName ? `${studentName} 様` : undefined}
                        >
                            <div className="w-9 h-9 rounded-xl bg-white border border-sky-100 flex items-center justify-center shadow-2xs shrink-0">
                                <Sparkles className="w-4 h-4 text-sky-500 shrink-0" />
                            </div>
                            {studentName && (
                                <span className="text-xs font-bold text-slate-700 truncate">
                                    {studentName} 様
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            </header>

            <MemberMobileSidebar
                isOpen={isSidebarOpen}
                onClose={() => setIsSidebarOpen(false)}
                studentName={studentName}
                isTrioMember={isTrioMember}
                isMember={isMember}
                handleLogout={handleLogout}
            />
        </>
    );
}
