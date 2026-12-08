'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { LogOut, ExternalLink } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { navigationConfig, type NavItem as NavItemType } from '@/config/navigation'
import { PortalSwitchButton } from '@/components/layout/PortalSwitchButton'
// ナビゲーション集約リンク参照: /customers, /admin/masters (マスタ管理)


// 重量級ページは画面表示時の不要な動的プリフェッチを無効化する
const HEAVY_PREFETCH_DISABLED_PATHS = new Set([
    '/admin',
    '/admin/approvals',
    '/admin/analytics',
    '/admin/geo-seo',
    '/admin/reports',
])

interface DesktopSidebarProps {
    role: string
    canSwitchToCoach?: boolean
    canReturnToAdmin?: boolean
}

export function DesktopSidebar({ role, canSwitchToCoach = false, canReturnToAdmin = false }: DesktopSidebarProps) {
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

    const roleKey = role === 'admin' ? 'admin' : 'coach'
    const config = navigationConfig[roleKey] || navigationConfig.coach

    const checkIsActive = (item: NavItemType) => {
        // クリック直後は遷移先の項目を楽観的にアクティブ表示する
        if (pendingHref) {
            return pendingHref === item.href
        }
        if (!pathname) return false
        if (item.exact) {
            return pathname === item.href
        }
        return pathname === item.href || pathname.startsWith(item.href + '/')
    }

    const NavItem = ({ item }: { item: NavItemType }) => {
        const Icon = item.icon

        // 外部リンク・静的PDFなどは新規タブで開く
        if (item.external) {
            return (
                <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="relative flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors duration-150 group min-w-0 text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
                >
                    <Icon className="h-4 w-4 shrink-0 transition-colors text-slate-400 group-hover:text-slate-600" />
                    <span className="tracking-normal text-xs truncate min-w-0 flex-1 font-medium">
                        {item.title}
                    </span>
                    <span className="ml-auto flex items-center gap-1.5 shrink-0">
                        {item.badge && (
                            <span className="whitespace-nowrap text-[10px] px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-700 font-semibold">
                                {item.badge}
                            </span>
                        )}
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-slate-600" aria-hidden="true" />
                    </span>
                </a>
            )
        }

        const isActive = checkIsActive(item)
        const isPending = pendingHref === item.href
        const shouldDisablePrefetch = HEAVY_PREFETCH_DISABLED_PATHS.has(item.href)

        return (
            <Link
                href={item.href}
                prefetch={shouldDisablePrefetch ? false : undefined}
                aria-current={isActive ? 'page' : undefined}
                onMouseEnter={() => handlePrefetch(item.href)}
                onFocus={() => handlePrefetch(item.href)}
                onTouchStart={() => handlePrefetch(item.href)}
                onClick={() => {
                    if (pathname !== item.href) {
                        setPendingHref(item.href)
                    }
                }}
                className={`relative flex items-center gap-2.5 px-3 py-2 rounded-lg transition-colors duration-150 group min-w-0 ${isActive
                    ? 'bg-sky-50/95 text-sky-900 font-semibold ring-1 ring-sky-200/75 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                    }`}
            >
                {/* 選択中アイテムの左アクセントバー */}
                {isActive && (
                    <span
                        aria-hidden="true"
                        className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full bg-sky-600"
                    />
                )}
                <Icon className={`h-4 w-4 shrink-0 transition-colors ${isActive ? 'text-sky-600' : 'text-slate-400 group-hover:text-slate-600'}`} />
                <span className={`tracking-normal text-xs truncate min-w-0 flex-1 ${isActive ? 'font-semibold' : 'font-medium'}`}>
                    {item.title}
                </span>
                {(isPending || item.badge) && (
                    <span className="ml-auto flex items-center gap-1.5 shrink-0">
                        {/* 遷移中の微細な視覚インジケーター */}
                        {isPending && (
                            <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-pulse"
                            />
                        )}
                        {item.badge && (
                            <span className="whitespace-nowrap text-[10px] px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-700 font-semibold">
                                {item.badge}
                            </span>
                        )}
                    </span>
                )}
            </Link>
        )
    }

    const NavHeading = ({ children }: { children: React.ReactNode }) => (
        <div className="px-3 pt-3.5 pb-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider select-none">
            {children}
        </div>
    )

    return (
        <aside className="hidden md:flex fixed left-0 top-0 h-screen w-64 bg-white/85 backdrop-blur-xl border-r border-slate-200/80 z-50 flex flex-col shadow-xs overflow-y-auto">
            {/* ヘッダーロゴ */}
            <div className="px-5 py-3.5 flex items-center justify-center sticky top-0 bg-white/85 backdrop-blur-xl border-b border-slate-200/80 z-10">
                <div className="relative w-full h-9">
                    <Image
                        src="/logo.png"
                        alt="Swim Partners"
                        fill
                        className="object-contain"
                        priority
                    />
                </div>
            </div>

            {/* メインナビゲーション */}
            <nav aria-label="メインナビゲーション" className="flex-1 px-3 py-2 space-y-0.5">
                {config.mainNav.map((section, idx) => (
                    <div key={section.domain || idx} className="space-y-0.5">
                        {section.title && <NavHeading>{section.title}</NavHeading>}
                        {section.items.map((item) => (
                            <NavItem key={item.href} item={item} />
                        ))}
                    </div>
                ))}
            </nav>

            {/* フッター固定部（ポータル切替・設定・マニュアル・ログアウト） */}
            <div className="flex-shrink-0 p-2.5 border-t border-slate-200/80 bg-white/70 backdrop-blur-md space-y-0.5">
                {(canReturnToAdmin || canSwitchToCoach) && (
                    <PortalSwitchButton
                        mode={canReturnToAdmin ? 'to-admin' : 'to-coach'}
                        variant="sidebar-desktop"
                    />
                )}
                {config.footerNav.map((item) => (
                    <NavItem key={item.href} item={item} />
                ))}

                <form action="/auth/signout" method="post" className="pt-1">
                    <button
                        type="submit"
                        className="flex items-center gap-2.5 w-full px-3 py-2 text-slate-600 hover:text-rose-700 transition-colors rounded-lg hover:bg-rose-50/90"
                    >
                        <LogOut className="h-4 w-4 shrink-0" />
                        <span className="font-medium text-xs whitespace-nowrap">ログアウト</span>
                    </button>
                </form>
            </div>
        </aside>
    )
}

