'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { X, LogOut, ChevronRight, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { MemberBrandLogo } from '@/components/member/MemberBrandLogo';
import { MEMBER_SIDEBAR_NAV_ITEMS } from './MemberDesktopSidebar';

interface MemberMobileSidebarProps {
    isOpen: boolean;
    onClose: () => void;
    studentName?: string;
    planName?: string;
    handleLogout: () => Promise<void>;
}

/**
 * モバイル向けドロワーナビゲーション（4タブ構成）
 */
export default function MemberMobileSidebar({
    isOpen,
    onClose,
    studentName,
    planName,
    handleLogout,
}: MemberMobileSidebarProps) {
    const pathname = usePathname();

    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = '';
        }
        return () => {
            document.body.style.overflow = '';
        };
    }, [isOpen]);

    return (
        <>
            {/* 背景オーバーレイ */}
            <div
                aria-hidden="true"
                className={cn(
                    'fixed inset-0 bg-slate-900/35 z-50 transition-opacity duration-400 lg:hidden',
                    isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                )}
                onClick={onClose}
            />

            {/* スライドドロワー */}
            <aside
                aria-label="モバイルメニュー"
                aria-hidden={!isOpen}
                className={cn(
                    'fixed top-0 left-0 h-full w-80 max-w-[85vw] bg-white border-r border-[#E6E2DC] z-50 flex flex-col transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] lg:hidden',
                    isOpen ? 'translate-x-0' : '-translate-x-full'
                )}
            >
                {/* ヘッダー */}
                <div className="h-16 px-4 border-b border-[#E6E2DC] flex items-center justify-between gap-3">
                    <Link
                        href="/member/dashboard"
                        onClick={onClose}
                        className="inline-flex items-center shrink-0"
                    >
                        <MemberBrandLogo imgClassName="h-6 w-auto" />
                    </Link>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={onClose}
                        aria-label="メニューを閉じる"
                        className="w-10 h-10 rounded-full border border-[#E6E2DC] bg-[#FAF9F6] hover:bg-[#F3EFEA] text-[#2D3748] shrink-0"
                    >
                        <X className="h-5 w-5 shrink-0" />
                    </Button>
                </div>

                {/* 会員プロフィール枠 */}
                <div className="p-4 border-b border-[#E6E2DC]">
                    <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[#FAF9F6] border border-[#E6E2DC]">
                        <div className="w-10 h-10 rounded-full bg-[#F3EFEA] border border-[#E6E2DC] flex items-center justify-center text-[#0E4D64] shrink-0">
                            <User className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-medium text-[#64748B] leading-none mb-1">
                                ご本人会員アカウント
                            </p>
                            <p className="font-bold text-[#2D3748] text-base truncate">
                                {studentName ? `${studentName} 様` : '会員 様'}
                            </p>
                            {planName && (
                                <p className="text-xs text-[#64748B] truncate mt-0.5">
                                    {planName}
                                </p>
                            )}
                        </div>
                    </div>
                </div>

                {/* 4タブナビゲーション */}
                <nav className="p-4 space-y-1.5 flex-1 overflow-y-auto">
                    {MEMBER_SIDEBAR_NAV_ITEMS.map((item) => {
                        const isActive = item.matchPrefixes.some(
                            (prefix) => pathname === prefix || pathname?.startsWith(`${prefix}/`)
                        );
                        const Icon = item.icon;

                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={onClose}
                                aria-current={isActive ? 'page' : undefined}
                                className={cn(
                                    'flex items-center justify-between gap-3 w-full px-3.5 py-3.5 rounded-xl border transition-colors duration-300',
                                    isActive
                                        ? 'bg-[#0E4D64] border-[#0E4D64] text-white'
                                        : 'bg-white border-transparent text-[#64748B] hover:bg-[#FAF9F6] hover:text-[#2D3748]'
                                )}
                            >
                                <div className="flex items-center gap-3 min-w-0 flex-1">
                                    <Icon
                                        className={cn(
                                            'w-5 h-5 shrink-0',
                                            isActive ? 'text-white' : 'text-[#64748B]'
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
                                                isActive ? 'text-white/80' : 'text-[#64748B]'
                                            )}
                                        >
                                            {item.subLabel}
                                        </p>
                                    </div>
                                </div>
                                <ChevronRight
                                    className={cn(
                                        'w-4 h-4 shrink-0',
                                        isActive ? 'text-white/80' : 'text-[#64748B]/40'
                                    )}
                                    aria-hidden="true"
                                />
                            </Link>
                        );
                    })}
                </nav>

                {/* ログアウト */}
                <div className="p-4 border-t border-[#E6E2DC] bg-[#FAF9F6]">
                    <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                            onClose();
                            handleLogout();
                        }}
                        className="w-full justify-start text-[#64748B] hover:text-rose-700 hover:bg-rose-50 border border-[#E6E2DC] bg-white rounded-full h-11 px-4 whitespace-nowrap"
                    >
                        <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="font-medium text-sm">ログアウト</span>
                    </Button>
                </div>
            </aside>
        </>
    );
}
