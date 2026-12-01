'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { LayoutDashboard, FileText, Calendar, Users } from 'lucide-react'

// ナビゲーションアイテムの定義
const NAV_ITEMS = [
    {
        label: 'ホーム',
        href: '/coach',
        icon: LayoutDashboard,
        exact: true,
    },
    {
        label: '報告',
        href: '/coach/report',
        icon: FileText,
        exact: false,
    },
    {
        label: '予定',
        href: '/coach/schedule',
        icon: Calendar,
        exact: false,
    },
    {
        label: '生徒',
        href: '/students',
        icon: Users,
        exact: false,
    },
]

export function CoachBottomNav() {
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

    return (
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-xl border-t border-slate-200/80 shadow-xs pb-[env(safe-area-inset-bottom)]">
            <div className="h-16 flex items-center justify-around px-2 max-w-lg mx-auto">
                {NAV_ITEMS.map((item) => {
                    // クリック直後は楽観的に遷移先をアクティブ表示する
                    const isActive = pendingHref
                        ? pendingHref === item.href
                        : item.exact
                            ? pathname === item.href
                            : pathname.startsWith(item.href)

                    const Icon = item.icon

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
                            className="group relative flex flex-col items-center justify-center flex-1 h-full py-1 text-slate-500 transition-colors"
                        >
                            {/* アクティブ時の端正な上部インジケーターライン（軽量CSS transition） */}
                            <span
                                aria-hidden="true"
                                className={`absolute top-0 h-[2px] w-8 bg-cyan-600 rounded-full transition-all duration-200 ease-out ${
                                    isActive ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0'
                                }`}
                            />

                            {/* アイコン部分のタップ時スケールアニメーション（軽量CSS transition） */}
                            <div
                                className={`flex flex-col items-center gap-0.5 transition-transform duration-150 ease-out active:scale-90 group-active:scale-90 ${
                                    isActive ? 'text-cyan-600' : 'text-slate-400'
                                }`}
                            >
                                <Icon className="w-5 h-5 transition-transform duration-200" />
                                <span className="text-[10px] font-bold tracking-wider">
                                    {item.label}
                                </span>
                            </div>
                        </Link>
                    )
                })}
            </div>
        </nav>
    )
}
