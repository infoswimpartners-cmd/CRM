'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { LogOut, ExternalLink, PanelLeftClose, PanelLeftOpen, Pin } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { navigationConfig, type NavItem as NavItemType } from '@/config/navigation'
import { PortalSwitchButton } from '@/components/layout/PortalSwitchButton'
import { usePortalSidebar } from './PortalSidebarContext'
import { SidebarSettingsPopover } from './SidebarSettingsPopover'
import { ResizablePaneHandle } from '@/components/line-chat/ResizablePaneHandle'
import {
    PORTAL_SIDEBAR_MAX_WIDTH,
    PORTAL_SIDEBAR_MIN_WIDTH,
} from '@/lib/line-pane-layout'
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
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
    } = usePortalSidebar()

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
            const externalLink = (
                <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={handleNavigate}
                    className={cn(
                        'relative flex items-center rounded-lg transition-colors duration-150 group min-w-0 text-slate-600 hover:text-slate-900 hover:bg-slate-100/80',
                        isVisuallyExpanded ? 'gap-2.5 px-3 py-2' : 'justify-center px-0 py-2'
                    )}
                >
                    <Icon className="h-4 w-4 shrink-0 transition-colors text-slate-400 group-hover:text-slate-600" />
                    {isVisuallyExpanded && (
                        <>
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
                        </>
                    )}
                </a>
            )
            if (isVisuallyExpanded) return externalLink
            return (
                <Tooltip>
                    <TooltipTrigger asChild>{externalLink}</TooltipTrigger>
                    <TooltipContent side="right" sideOffset={10} className="font-medium">
                        {item.title}
                    </TooltipContent>
                </Tooltip>
            )
        }

        const isActive = checkIsActive(item)
        const isPending = pendingHref === item.href
        const shouldDisablePrefetch = HEAVY_PREFETCH_DISABLED_PATHS.has(item.href)

        const linkContent = (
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
                    handleNavigate()
                }}
                className={cn(
                    'relative flex items-center rounded-lg transition-colors duration-150 group min-w-0',
                    isVisuallyExpanded ? 'gap-2.5 px-3 py-2' : 'justify-center px-0 py-2',
                    isActive
                        ? 'bg-sky-50/95 text-sky-900 font-semibold ring-1 ring-sky-200/75 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                )}
            >
                {/* 選択中アイテムの左アクセントバー */}
                {isActive && isVisuallyExpanded && (
                    <span
                        aria-hidden="true"
                        className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full bg-sky-600"
                    />
                )}
                <Icon className={`h-4 w-4 shrink-0 transition-colors ${isActive ? 'text-sky-600' : 'text-slate-400 group-hover:text-slate-600'}`} />
                {isVisuallyExpanded && (
                    <>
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
                    </>
                )}
            </Link>
        )

        if (isVisuallyExpanded) {
            return linkContent
        }

        return (
            <Tooltip>
                <TooltipTrigger asChild>{linkContent}</TooltipTrigger>
                <TooltipContent side="right" sideOffset={10} className="font-medium">
                    {item.title}
                </TooltipContent>
            </Tooltip>
        )
    }

    const NavHeading = ({ children }: { children: React.ReactNode }) => (
        <div className="px-3 pt-3.5 pb-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider select-none">
            {children}
        </div>
    )

    // ホバーにより一時的にオーバーレイ展開している状態か
    const isOverlayMode = isEffectivelyCollapsed && isVisuallyExpanded

    return (
        <TooltipProvider delayDuration={150}>
            {/* 完全に隠れている状態で自動収納がONのとき、左端ホバーで開くための透明トリガー */}
            {isCompletelyHidden && settings.autoHideOnLeave && (
                <div
                    onMouseEnter={handleMouseEnter}
                    aria-hidden="true"
                    className="hidden md:block fixed left-0 top-0 h-screen w-2.5 z-50"
                />
            )}

            <aside
                onMouseEnter={handleMouseEnter}
                onMouseLeave={handleMouseLeave}
                style={{ '--portal-sidebar-width': `${settings.widthPx}px` } as React.CSSProperties}
                className={cn(
                    'hidden md:flex fixed left-0 top-0 h-screen bg-white/85 backdrop-blur-xl border-r border-slate-200/80 z-50 flex-col overflow-y-auto overflow-x-hidden',
                    isResizing ? 'transition-none' : 'transition-all duration-200 ease-out',
                    isVisuallyExpanded ? 'w-[var(--portal-sidebar-width,256px)]' : 'w-16',
                    isCompletelyHidden ? '-translate-x-full pointer-events-none' : 'translate-x-0',
                    isOverlayMode ? 'shadow-2xl' : 'shadow-xs'
                )}
            >
                {/* 展開表示時の幅リサイズハンドル */}
                {isVisuallyExpanded && !isCompletelyHidden && (
                    <ResizablePaneHandle
                        side="left"
                        width={settings.widthPx}
                        min={PORTAL_SIDEBAR_MIN_WIDTH}
                        max={PORTAL_SIDEBAR_MAX_WIDTH}
                        defaultWidth={defaultWidthPx}
                        label="サイドパネルの幅を調整"
                        onResize={setWidthPx}
                        onResizeStateChange={setIsResizing}
                    />
                )}
                {/* ヘッダーロゴ & 格納ボタン */}
                <div
                    className={cn(
                        'flex items-center sticky top-0 bg-white/85 backdrop-blur-xl border-b border-slate-200/80 z-10 min-h-[64px]',
                        isVisuallyExpanded ? 'px-4 py-3 justify-between gap-2' : 'px-2 py-3 justify-center'
                    )}
                >
                    {isVisuallyExpanded ? (
                        <>
                            <div className="relative flex-1 h-8 min-w-0">
                                <Image
                                    src="/logo.png"
                                    alt="Swim Partners"
                                    fill
                                    className="object-contain object-left"
                                    priority
                                />
                            </div>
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
                                    'inline-flex items-center justify-center h-8 w-8 rounded-lg shrink-0 transition-colors',
                                    settings.autoHideOnLeave
                                        ? 'text-sky-600 bg-sky-50/80 hover:bg-sky-100'
                                        : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100/80'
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
                                    className="inline-flex items-center justify-center h-9 w-9 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100/80 transition-colors"
                                >
                                    <PanelLeftOpen className="h-4 w-4" />
                                </button>
                            </TooltipTrigger>
                            <TooltipContent side="right" sideOffset={10}>
                                サイドパネルを開く (⌘B / Ctrl+B)
                            </TooltipContent>
                        </Tooltip>
                    )}
                </div>

                {/* メインナビゲーション */}
                <nav aria-label="メインナビゲーション" className={cn('flex-1 py-2 space-y-0.5', isVisuallyExpanded ? 'px-3' : 'px-2')}>
                    {config.mainNav.map((section, idx) => (
                        <div key={section.domain || idx} className="space-y-0.5">
                            {isVisuallyExpanded ? (
                                section.title && <NavHeading>{section.title}</NavHeading>
                            ) : (
                                idx > 0 && <div className="my-2 border-t border-slate-200/70" />
                            )}
                            {section.items.map((item) => (
                                <NavItem key={item.href} item={item} />
                            ))}
                        </div>
                    ))}
                </nav>

                {/* フッター固定部（ポータル切替・設定・マニュアル・パネル設定・ログアウト） */}
                <div
                    className={cn(
                        'flex-shrink-0 border-t border-slate-200/80 bg-white/70 backdrop-blur-md space-y-0.5',
                        isVisuallyExpanded ? 'p-2.5' : 'p-2 flex flex-col items-center'
                    )}
                >
                    {isVisuallyExpanded && (canReturnToAdmin || canSwitchToCoach) && (
                        <PortalSwitchButton
                            mode={canReturnToAdmin ? 'to-admin' : 'to-coach'}
                            variant="sidebar-desktop"
                        />
                    )}
                    <div className="w-full space-y-0.5">
                        {config.footerNav.map((item) => (
                            <NavItem key={item.href} item={item} />
                        ))}
                    </div>

                    {/* パネル設定ポップオーバー */}
                    <div
                        className={cn(
                            'pt-1',
                            isVisuallyExpanded ? 'w-full' : 'flex justify-center'
                        )}
                    >
                        <SidebarSettingsPopover
                            compact={!isVisuallyExpanded}
                            side="right"
                            align="end"
                            className={isVisuallyExpanded ? 'w-full justify-start px-3 py-1.5' : ''}
                        />
                    </div>

                    <form action="/auth/signout" method="post" className="pt-0.5 w-full">
                        {isVisuallyExpanded ? (
                            <button
                                type="submit"
                                className="flex items-center gap-2.5 w-full px-3 py-2 text-slate-600 hover:text-rose-700 transition-colors rounded-lg hover:bg-rose-50/90"
                            >
                                <LogOut className="h-4 w-4 shrink-0" />
                                <span className="font-medium text-xs whitespace-nowrap">ログアウト</span>
                            </button>
                        ) : (
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <button
                                        type="submit"
                                        aria-label="ログアウト"
                                        className="flex items-center justify-center w-full py-2 text-slate-600 hover:text-rose-700 transition-colors rounded-lg hover:bg-rose-50/90"
                                    >
                                        <LogOut className="h-4 w-4 shrink-0" />
                                    </button>
                                </TooltipTrigger>
                                <TooltipContent side="right" sideOffset={10}>
                                    ログアウト
                                </TooltipContent>
                            </Tooltip>
                        )}
                    </form>
                </div>
            </aside>
        </TooltipProvider>
    )
}

