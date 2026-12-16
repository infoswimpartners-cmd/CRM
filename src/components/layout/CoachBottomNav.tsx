'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { LayoutDashboard, UserPlus, FileText, Calendar, Users } from 'lucide-react'

// ナビゲーションアイテムの定義（5枠構成）
const NAV_ITEMS = [
    {
        label: 'ホーム',
        href: '/coach',
        icon: LayoutDashboard,
        exact: true,
        badgeKey: null as 'leads' | null,
    },
    {
        label: '案件',
        href: '/coach/leads',
        icon: UserPlus,
        exact: false,
        badgeKey: 'leads' as 'leads' | null,
    },
    {
        label: '報告',
        href: '/coach/report',
        icon: FileText,
        exact: false,
        badgeKey: null as 'leads' | null,
    },
    {
        label: '予定',
        href: '/coach/schedule',
        icon: Calendar,
        exact: false,
        badgeKey: null as 'leads' | null,
    },
    {
        label: '生徒',
        href: '/students',
        icon: Users,
        exact: false,
        badgeKey: null as 'leads' | null,
    },
]

export interface CoachBottomNavProps {
    /** 案件アイコン右上に表示する件数（適合募集＋未報告担当案件） */
    leadsBadgeCount?: number
}

export function CoachBottomNav({ leadsBadgeCount = 0 }: CoachBottomNavProps) {
    const pathname = usePathname()
    const router = useRouter()
    const prefetchedRef = useRef<Set<string>>(new Set())
    const [pendingState, setPendingState] = useState<{ href: string; fromPathname: string } | null>(null)
    const pendingHref = pendingState && pendingState.fromPathname === pathname ? pendingState.href : null

    const handlePrefetch = (href: string) => {
        if (prefetchedRef.current.has(href)) return
        prefetchedRef.current.add(href)
        router.prefetch(href)
    }

    return (
        <nav
            aria-label="コーチボトムナビゲーション"
            className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/92 backdrop-blur-xl border-t border-slate-200/90 shadow-[0_-2px_10px_rgba(15,23,42,0.04)] pb-[env(safe-area-inset-bottom)]"
        >
            <div className="h-16 grid grid-cols-5 items-stretch px-1 sm:px-1.5 max-w-lg mx-auto">
                {NAV_ITEMS.map((item) => {
                    // クリック直後は楽観的に遷移先をアクティブ表示する
                    const isPending = pendingHref === item.href
                    const isActive = pendingHref
                        ? isPending
                        : item.exact
                            ? pathname === item.href
                            : pathname.startsWith(item.href)

                    const Icon = item.icon
                    const showLeadsBadge = item.badgeKey === 'leads' && leadsBadgeCount > 0
                    const formattedBadge = leadsBadgeCount > 9 ? '9+' : String(leadsBadgeCount)

                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            aria-current={isActive ? 'page' : undefined}
                            aria-label={showLeadsBadge ? `${item.label}（要確認 ${leadsBadgeCount}件）` : undefined}
                            onMouseEnter={() => handlePrefetch(item.href)}
                            onFocus={() => handlePrefetch(item.href)}
                            onTouchStart={() => handlePrefetch(item.href)}
                            onClick={() => {
                                if (pathname !== item.href) {
                                    setPendingState({ href: item.href, fromPathname: pathname })
                                }
                            }}
                            className="group relative flex flex-col items-center justify-center min-w-0 min-h-[48px] px-0.5 sm:px-1 py-1.5 text-slate-500 transition-colors touch-manipulation select-none"
                        >
                            {/* アクティブ時の端正な上部インジケーターライン（軽量CSS transition） */}
                            <span
                                aria-hidden="true"
                                className={`absolute top-0 h-[2.5px] w-7 sm:w-9 bg-sky-600 rounded-full transition-all duration-200 ease-out ${
                                    isActive ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0'
                                } ${isPending ? 'animate-pulse' : ''}`}
                            />

                            {/* アイコン＋ラベルのタップ反応（軽量CSS transition） */}
                            <div
                                className={`flex flex-col items-center justify-center gap-0.5 min-w-0 px-1 sm:px-2.5 py-1 rounded-xl transition-all duration-150 ease-out group-active:scale-95 ${
                                    isActive
                                        ? 'text-sky-700 bg-sky-50/90'
                                        : 'text-slate-500 group-hover:text-slate-700 group-active:bg-slate-100/80'
                                }`}
                            >
                                <div className="relative flex items-center justify-center">
                                    <Icon className={`w-5 h-5 shrink-0 transition-colors ${isActive ? 'text-sky-600' : 'text-slate-500'}`} />
                                    {showLeadsBadge && (
                                        <span
                                            aria-hidden="true"
                                            className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none inline-flex items-center justify-center ring-2 ring-white tabular-nums"
                                        >
                                            {formattedBadge}
                                        </span>
                                    )}
                                    {isPending && !showLeadsBadge && (
                                        <span
                                            aria-hidden="true"
                                            className="absolute -top-0.5 -right-1.5 h-1.5 w-1.5 rounded-full bg-sky-500 animate-pulse"
                                        />
                                    )}
                                </div>
                                <span className={`text-[10px] sm:text-[11px] leading-tight whitespace-nowrap truncate tracking-normal sm:tracking-wide ${isActive ? 'font-bold' : 'font-medium'}`}>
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
