'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
    Calendar,
    FileText,
    Ticket,
    MessageCircle,
    LogOut,
    ChevronRight,
    LayoutGrid,
    User,
    Settings,
    Crown,
    CreditCard
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { signOut as nextAuthSignOut } from 'next-auth/react'
import { cn } from '@/lib/utils'

interface MemberDesktopSidebarProps {
    studentName?: string
    planName?: string
    isTrioMember?: boolean
    isMember?: boolean
}

export default function MemberDesktopSidebar({
    studentName,
    planName,
    isTrioMember = false,
    isMember = false,
}: MemberDesktopSidebarProps) {
    const pathname = usePathname()
    const router = useRouter()
    const prefetchedRef = useRef<Set<string>>(new Set())
    const [pendingHref, setPendingHref] = useState<string | null>(null)

    useEffect(() => {
        setPendingHref(null)
    }, [pathname])

    const handlePrefetch = (href: string) => {
        if (prefetchedRef.current.has(href)) return
        prefetchedRef.current.add(href)
        router.prefetch(href)
    }

    const handleLogout = async () => {
        try {
            const supabase = createClient();
            const { data } = await supabase.auth.getSession();
            if (data?.session) {
                await supabase.auth.signOut();
            }
        } catch (error) {
            console.error('Supabase signOut error:', error);
        } finally {
            await nextAuthSignOut({ callbackUrl: "/member/login" });
        }
    };

    const navItems = [
        { href: '/member/dashboard', icon: LayoutGrid, label: 'ホーム', subLabel: '予約の確認・キャンセル', external: false },
        ...(isMember ? [
            { href: '/member/billing', icon: CreditCard, label: 'ご契約・お支払い', subLabel: '契約内容・お支払い方法の変更', external: false }
        ] : []),
        { href: '/member/profile', icon: User, label: 'マイページ', subLabel: '基本情報の確認・変更', external: false },
    ];

    if (pathname === '/member/login') return null;

    return (
        <aside className="sticky top-0 h-screen bg-white/70 backdrop-blur-2xl border-r border-sky-100 flex flex-col w-72 flex-shrink-0 z-40 hidden lg:flex">
            {/* Logo Section */}
            <div className="p-6 border-b border-sky-50 flex justify-center">
                <div className="relative w-36 h-10">
                    <img
                        src="/logo.png"
                        alt="Swim Partners"
                        className="object-contain w-full h-full"
                    />
                </div>
            </div>

            {/* ヘッダー / 会員プロフィール欄（長文の会員名・プラン名も安全に省略表示） */}
            <div className="p-6 flex items-center gap-3.5 border-b border-sky-100/70 bg-gradient-to-br from-sky-50/60 to-white/40 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-sky-500 shadow-md shadow-sky-100 flex items-center justify-center text-white transform rotate-3 shrink-0">
                    <User className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[10px] text-sky-600 font-black tracking-widest uppercase">会員プロフィール</p>
                    <h2
                        className="font-bold text-slate-900 text-base truncate"
                        title={`${studentName || 'ゲスト'} 様`}
                    >
                        {studentName || 'ゲスト'} 様
                    </h2>
                    {planName && (
                        <div
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-sky-200/80 text-[11px] font-semibold text-sky-700 max-w-full"
                            title={planName}
                        >
                            <Crown className="w-3 h-3 text-sky-500 shrink-0" />
                            <span className="truncate">{planName}</span>
                        </div>
                    )}
                </div>
            </div>

            {/* ナビゲーション項目 */}
            <nav className="p-4 space-y-2.5 flex-1 overflow-y-auto">
                {navItems.map((item) => {
                    const isActive = pendingHref
                        ? pendingHref === item.href
                        : pathname === item.href || pathname.startsWith(item.href + '/')
                    const ItemContent = (
                        <div className={cn(
                            "flex items-center justify-between gap-2 w-full p-3.5 rounded-2xl transition-all duration-300 group min-w-0",
                            isActive
                                ? "bg-gradient-to-r from-sky-600 to-sky-500 text-white shadow-lg shadow-sky-100 font-semibold"
                                : "text-slate-600 hover:bg-sky-50/80 hover:text-sky-700"
                        )}>
                            <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                <div className={cn(
                                    "p-2.5 rounded-xl transition-all duration-300 shrink-0",
                                    isActive ? "bg-white/20 shadow-inner" : "bg-sky-50/80 group-hover:bg-white group-hover:shadow-sm"
                                )}>
                                    <item.icon className={cn("w-5 h-5", isActive ? "stroke-[2.5px] text-white" : "text-slate-500 group-hover:text-sky-600")} />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="font-semibold text-sm tracking-tight truncate">{item.label}</p>
                                    <p className={cn(
                                        "text-[11px] tracking-tight truncate hidden xl:block mt-0.5",
                                        isActive ? "text-white/85" : "text-slate-500"
                                    )}>{item.subLabel}</p>
                                </div>
                            </div>
                            <ChevronRight className={cn(
                                "w-4 h-4 transition-transform group-hover:translate-x-1 hidden xl:block shrink-0",
                                isActive ? "text-white/80" : "text-slate-300 group-hover:text-sky-500"
                            )} />
                        </div>
                    )

                    if (item.external) {
                        return (
                            <a
                                key={item.href}
                                href={item.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block"
                            >
                                {ItemContent}
                            </a>
                        )
                    }

                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            onMouseEnter={() => handlePrefetch(item.href)}
                            onFocus={() => handlePrefetch(item.href)}
                            onTouchStart={() => handlePrefetch(item.href)}
                            onClick={() => {
                                if (pathname !== item.href) {
                                    setPendingHref(item.href)
                                }
                            }}
                            aria-current={isActive ? 'page' : undefined}
                            className="block"
                        >
                            {ItemContent}
                        </Link>
                    )
                })}
            </nav>

            {/* フッター / ログアウト */}
            <div className="p-5 bg-slate-50/50 border-t border-slate-100">
                <Button
                    variant="ghost"
                    onClick={handleLogout}
                    className="w-full justify-start text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all h-11"
                >
                    <LogOut className="mr-3 h-5 w-5 shrink-0" />
                    <span className="font-semibold text-sm whitespace-nowrap">ログアウト</span>
                </Button>
            </div>
        </aside>
    )
}
