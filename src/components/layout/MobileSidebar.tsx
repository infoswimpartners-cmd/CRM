'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Menu, X, LogOut, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePathname, useRouter } from 'next/navigation'
import Image from 'next/image'
import { navigationConfig, type NavItem as NavItemType } from '@/config/navigation'
import { PortalSwitchButton } from '@/components/layout/PortalSwitchButton'

// 重量級ページは画面表示時の不要な動的プリフェッチを無効化する
const HEAVY_PREFETCH_DISABLED_PATHS = new Set([
    '/admin',
    '/admin/approvals',
    '/admin/analytics',
    '/admin/geo-seo',
    '/admin/reports',
])

export function MobileSidebar({
    userProfile,
    canSwitchToCoach = false,
    canReturnToAdmin = false,
}: {
    userProfile: {
        role?: string | null
        coach_number?: string | null
        avatar_url?: string | null
        full_name?: string | null
    } | null | undefined
    canSwitchToCoach?: boolean
    canReturnToAdmin?: boolean
}) {
    const [isOpen, setIsOpen] = useState(false)
    const pathname = usePathname()
    const router = useRouter()
    const prefetchedRef = useRef<Set<string>>(new Set())
    const [pendingState, setPendingState] = useState<{ href: string; fromPathname: string } | null>(null)
    const pendingHref = pendingState && pendingState.fromPathname === pathname ? pendingState.href : null

    // Escape キーでドロワーを閉じる
    useEffect(() => {
        if (!isOpen) return
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setIsOpen(false)
            }
        }
        window.addEventListener('keydown', handleKeyDown)
        return () => window.removeEventListener('keydown', handleKeyDown)
    }, [isOpen])

    const handlePrefetch = (href: string) => {
        if (prefetchedRef.current.has(href)) return
        prefetchedRef.current.add(href)
        router.prefetch(href)
    }

    // admin と owner の両ロールを管理者向けサイドバーとして扱う
    const roleKey = userProfile?.role === 'admin' || userProfile?.role === 'owner' ? 'admin' : 'coach'
    const config = navigationConfig[roleKey] || navigationConfig.coach

    const checkIsActive = (item: NavItemType) => {
        // タップ直後は遷移先の項目を楽観的にアクティブ表示する
        if (pendingHref) {
            return pendingHref === item.href
        }
        if (!pathname) return false
        if (item.exact) {
            return pathname === item.href
        }
        return pathname === item.href || pathname.startsWith(item.href + '/')
    }

    // ナビアイテム：min-h-[44px] でタップターゲット確保
    const NavItem = ({ item }: { item: NavItemType }) => {
        const Icon = item.icon

        // 外部リンク・静的PDFなどは新規タブで開きドロワーを閉じる
        if (item.external) {
            return (
                <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setIsOpen(false)}
                    className="relative flex items-center gap-3 min-h-[44px] px-3.5 py-2.5 rounded-xl transition-colors duration-150 group min-w-0 touch-manipulation text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 active:bg-sky-50/80"
                >
                    <Icon className="h-5 w-5 shrink-0 transition-colors text-slate-400 group-hover:text-slate-600" />
                    <span className="tracking-wide text-sm truncate min-w-0 flex-1 font-medium">
                        {item.title}
                    </span>
                    <span className="ml-auto flex items-center gap-1.5 shrink-0">
                        {item.badge && (
                            <span className="whitespace-nowrap text-[10px] px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-700 font-semibold">
                                {item.badge}
                            </span>
                        )}
                        <ExternalLink className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-slate-600" aria-hidden="true" />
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
                        setPendingState({ href: item.href, fromPathname: pathname })
                    }
                    setIsOpen(false)
                }}
                className={`relative flex items-center gap-3 min-h-[44px] px-3.5 py-2.5 rounded-xl transition-colors duration-150 group min-w-0 touch-manipulation ${isActive
                    ? 'bg-sky-50 text-sky-900 font-semibold ring-1 ring-sky-200/75 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 active:bg-sky-50/80'
                    }`}
            >
                {/* 選択中アイテムの左アクセントバー */}
                {isActive && (
                    <span
                        aria-hidden="true"
                        className="absolute left-0 top-1/2 -translate-y-1/2 h-6 w-[3.5px] rounded-r-full bg-sky-600"
                    />
                )}
                <Icon className={`h-5 w-5 shrink-0 transition-colors ${isActive ? 'text-sky-600' : 'text-slate-400 group-hover:text-slate-600'}`} />
                <span className={`tracking-wide text-sm truncate min-w-0 flex-1 ${isActive ? 'font-semibold' : 'font-medium'}`}>
                    {item.title}
                </span>
                {(isPending || item.badge) && (
                    <span className="ml-auto flex items-center gap-1.5 shrink-0">
                        {isPending && (
                            <span
                                aria-hidden="true"
                                className="h-2 w-2 rounded-full bg-sky-500 animate-pulse"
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

    // セクション見出し
    const NavHeading = ({ children }: { children: React.ReactNode }) => (
        <div className="px-3 pt-4 pb-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider select-none">
            {children}
        </div>
    )

    return (
        <div className="md:hidden">
            {/* ーーー モバイルヘッダーバー（固定） ーーー */}
            <header className="fixed top-0 left-0 right-0 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/80 z-50 flex items-center justify-between gap-2 px-3 sm:px-4">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    {/* ハンバーガーボタン（44×44px タップ領域） */}
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setIsOpen(true)}
                        className="h-11 w-11 shrink-0 -ml-1 rounded-xl hover:bg-slate-100 active:bg-slate-200/70 touch-manipulation"
                        aria-label="メニューを開く"
                        aria-expanded={isOpen}
                    >
                        <Menu className="h-6 w-6 shrink-0 text-slate-700" />
                    </Button>
                    <div className={`relative h-8 max-w-full min-w-0 shrink ${canReturnToAdmin ? 'w-24 sm:w-32' : 'w-28 sm:w-32'}`}>
                        <Image
                            src="/logo.png"
                            alt="Swim Partners"
                            fill
                            className="object-contain object-left"
                            priority
                        />
                    </div>
                </div>
                {/* 右側ゾーン: ポータル切替ボタン + コーチIDバッジ + アバター（360px幅で衝突防止） */}
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    {(canReturnToAdmin || canSwitchToCoach) && (
                        <PortalSwitchButton
                            mode={canReturnToAdmin ? 'to-admin' : 'to-coach'}
                            variant="header-mobile"
                        />
                    )}
                    {/* コーチIDバッジ（コーチロールのみ。確認モード時は360px幅の衝突を避けバナー側へ委譲） */}
                    {userProfile?.role === 'coach' && userProfile?.coach_number && (
                        <span
                            className={`text-[11px] font-mono font-semibold text-sky-700 bg-sky-50 border border-sky-200/80 px-2 py-1 rounded-md leading-none select-all whitespace-nowrap max-w-[104px] truncate ${
                                canReturnToAdmin ? 'hidden min-[400px]:inline-flex' : 'inline-flex'
                            }`}
                        >
                            {userProfile.coach_number}
                        </span>
                    )}
                    {/* ユーザーアバター（小） */}
                    <div className="w-9 h-9 rounded-full bg-slate-200 overflow-hidden ring-2 ring-sky-100 shrink-0">
                        {userProfile?.avatar_url ? (
                            <img src={userProfile.avatar_url} alt="User" className="w-full h-full object-cover" />
                        ) : (
                            <div className="w-full h-full flex items-center justify-center bg-sky-50 text-sky-700 font-bold text-sm">
                                {userProfile?.full_name?.charAt(0) || 'U'}
                            </div>
                        )}
                    </div>
                </div>
            </header>

            {/* ーーー オーバーレイ（スムーズなフェード開閉） ーーー */}
            <div
                className={`fixed inset-0 bg-slate-900/40 z-[60] backdrop-blur-[2px] transition-opacity duration-200 ${
                    isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                }`}
                onClick={() => setIsOpen(false)}
                aria-hidden="true"
            />

            {/* ーーー サイドバードロワー ーーー
                flex-col で 3 ゾーンに分割：
                  [① ヘッダー flex-shrink-0]
                  [② ナビ    flex-1 + overflow-y-auto]
                  [③ フッター・ログアウト flex-shrink-0]
                これにより ③ は絶対に ② と重ならない
            */}
            <div
                role="dialog"
                aria-modal="true"
                aria-label="ナビゲーションメニュー"
                aria-hidden={!isOpen}
                className={`fixed top-0 left-0 h-full w-[min(18.5rem,85vw)] bg-white border-r border-slate-200 z-[70] flex flex-col transform transition-[transform,visibility] duration-250 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                    isOpen
                        ? 'translate-x-0 visible shadow-[20px_0_60px_rgba(15,23,42,0.14)]'
                        : '-translate-x-full invisible pointer-events-none'
                }`}
                style={{ willChange: 'transform' }}
            >
                {/* ① ヘッダー */}
                <div className="flex-shrink-0 flex items-center justify-between gap-2 px-4 min-h-[56px] border-b border-slate-100 bg-white">
                    <span className="font-bold text-base text-slate-800 truncate">メニュー</span>
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setIsOpen(false)}
                        className="h-11 w-11 shrink-0 -mr-1.5 rounded-xl hover:bg-slate-100 active:bg-slate-200/70 touch-manipulation"
                        aria-label="メニューを閉じる"
                    >
                        <X className="h-5 w-5 shrink-0 text-slate-500" />
                    </Button>
                </div>

                {/* ② ナビゲーション（独立スクロール） */}
                <nav aria-label="モバイルナビゲーション" className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-0.5">
                    {config.mainNav.map((section, idx) => (
                        <div key={section.domain || idx} className="space-y-0.5">
                            {section.title && <NavHeading>{section.title}</NavHeading>}
                            {section.items.map((item) => (
                                <NavItem key={item.href} item={item} />
                            ))}
                        </div>
                    ))}
                </nav>

                {/* ③ フッター（ポータル切替・設定・マニュアル・ログアウト） */}
                <div className="flex-shrink-0 border-t border-slate-100 bg-slate-50/80 p-2.5 space-y-0.5 safe-bottom">
                    {(canReturnToAdmin || canSwitchToCoach) && (
                        <PortalSwitchButton
                            mode={canReturnToAdmin ? 'to-admin' : 'to-coach'}
                            variant="sidebar-mobile"
                            onBeforeSwitch={() => setIsOpen(false)}
                        />
                    )}
                    {config.footerNav.map((item) => (
                        <NavItem key={item.href} item={item} />
                    ))}

                    <form action="/auth/signout" method="post" className="pt-1">
                        <button
                            type="submit"
                            className="flex items-center gap-3 w-full min-h-[44px] px-3.5 py-2.5 text-slate-600 hover:text-rose-700 active:text-rose-700 transition-colors rounded-xl hover:bg-rose-50 active:bg-rose-100 touch-manipulation"
                        >
                            <LogOut className="h-5 w-5 shrink-0" />
                            <span className="font-medium text-sm whitespace-nowrap">ログアウト</span>
                        </button>
                    </form>
                </div>
            </div>
        </div>
    )
}

