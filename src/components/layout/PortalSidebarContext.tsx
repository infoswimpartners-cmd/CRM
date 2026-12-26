'use client'

import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react'

import {
    PORTAL_SIDEBAR_DEFAULT_WIDTH,
    clampPortalSidebarWidth,
} from '@/lib/line-pane-layout'

/** サイドパネルをしまった時の表示スタイル */
export type SidebarCollapseStyle = 'mini' | 'hidden'

/** サイドパネルの永続化設定 */
export interface SidebarSettings {
    /** 手動でしまっている状態か */
    isCollapsed: boolean
    /** しまった時のスタイル（'mini': アイコンのみ / 'hidden': 完全に隠す） */
    collapseStyle: SidebarCollapseStyle
    /** 展開時のサイドパネル幅（px） */
    widthPx: number
    /** 自動でしまう（カーソルを離すとしまい、近づけると開く） */
    autoHideOnLeave: boolean
    /** メニュー項目をクリックして移動した時に自動でしまう */
    autoCollapseOnNavigate: boolean
    /** 画面幅が狭い時（1280px未満）に自動でしまう */
    autoCollapseOnNarrow: boolean
}

const DEFAULT_SIDEBAR_SETTINGS: SidebarSettings = {
    isCollapsed: false,
    collapseStyle: 'mini',
    widthPx: PORTAL_SIDEBAR_DEFAULT_WIDTH,
    autoHideOnLeave: false,
    autoCollapseOnNavigate: false,
    autoCollapseOnNarrow: false,
}

interface PortalSidebarContextValue {
    settings: SidebarSettings
    /** 既定のサイドパネル幅（px） */
    defaultWidthPx: number
    /** 幅リサイズドラッグ中か */
    isResizing: boolean
    setIsResizing: (resizing: boolean) => void
    /** サイドパネル幅を変更する（安全範囲へ自動クランプ） */
    setWidthPx: (width: number) => void
    /** サイドパネル幅を既定値へ戻す */
    resetWidth: () => void
    /** 画面幅が狭い判定（1280px未満） */
    isNarrowViewport: boolean
    /** 基本状態としてしまわれているか（固定展開されていないか） */
    isEffectivelyCollapsed: boolean
    /** ホバーにより一時的に展開中か */
    isHoverExpanded: boolean
    /** 視覚的に展開幅で表示されているか（固定展開 または ホバー展開） */
    isVisuallyExpanded: boolean
    /** 完全に画面外へ隠れている状態か（視覚的に展開されておらず、スタイルが hidden） */
    isCompletelyHidden: boolean
    /** 設定ポップオーバーが開いているか（ホバー収納を一時停止するため） */
    isSettingsOpen: boolean
    setIsSettingsOpen: (open: boolean) => void
    /** 手動で開閉を切り替える */
    toggleCollapse: () => void
    /** サイドパネルを明示的に開く・しまう */
    setCollapsed: (collapsed: boolean) => void
    /** 設定を部分更新する */
    updateSettings: (partial: Partial<SidebarSettings>) => void
    /** マウスホバー開始ハンドラ */
    handleMouseEnter: () => void
    /** マウスホバー終了ハンドラ */
    handleMouseLeave: () => void
    /** ナビゲーション選択時ハンドラ */
    handleNavigate: () => void
}

const PortalSidebarContext = createContext<PortalSidebarContextValue | null>(null)

interface PortalSidebarProviderProps {
    children: React.ReactNode
    /** localStorage に保存する際のキー */
    storageKey?: string
    /** ポータル別の既定幅（px） */
    defaultWidthPx?: number
}

export function PortalSidebarProvider({
    children,
    storageKey = 'sp_portal_sidebar_settings',
    defaultWidthPx = PORTAL_SIDEBAR_DEFAULT_WIDTH,
}: PortalSidebarProviderProps) {
    const resolvedDefaultWidth = clampPortalSidebarWidth(defaultWidthPx, PORTAL_SIDEBAR_DEFAULT_WIDTH)
    const [settings, setSettings] = useState<SidebarSettings>(() => ({
        ...DEFAULT_SIDEBAR_SETTINGS,
        widthPx: resolvedDefaultWidth,
    }))
    const [isHydrated, setIsHydrated] = useState(false)
    const [isNarrowViewport, setIsNarrowViewport] = useState(false)
    const [isHoverExpanded, setIsHoverExpanded] = useState(false)
    const [isSettingsOpen, setIsSettingsOpen] = useState(false)
    const [isResizing, setIsResizing] = useState(false)

    const hoverOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    const clearHoverTimers = useCallback(() => {
        if (hoverOpenTimerRef.current) {
            clearTimeout(hoverOpenTimerRef.current)
            hoverOpenTimerRef.current = null
        }
        if (hoverCloseTimerRef.current) {
            clearTimeout(hoverCloseTimerRef.current)
            hoverCloseTimerRef.current = null
        }
    }, [])

    // 初回マウント時に localStorage から設定を復元
    useEffect(() => {
        try {
            const raw = window.localStorage.getItem(storageKey)
            if (raw) {
                const parsed = JSON.parse(raw) as Partial<SidebarSettings>
                setSettings({
                    ...DEFAULT_SIDEBAR_SETTINGS,
                    ...parsed,
                    widthPx: clampPortalSidebarWidth(parsed.widthPx, resolvedDefaultWidth),
                })
            }
        } catch (e) {
            console.warn('サイドパネル設定の読み込みに失敗しました:', e)
        } finally {
            setIsHydrated(true)
        }
    }, [storageKey, resolvedDefaultWidth])

    // 設定変更時に localStorage へ保存
    useEffect(() => {
        if (!isHydrated) return
        try {
            window.localStorage.setItem(storageKey, JSON.stringify(settings))
        } catch (e) {
            console.warn('サイドパネル設定の保存に失敗しました:', e)
        }
    }, [settings, isHydrated, storageKey])

    // ウィンドウ幅の監視（1280px未満を狭い画面と判定）
    useEffect(() => {
        const mediaQuery = window.matchMedia('(max-width: 1279px)')
        const updateMatch = () => setIsNarrowViewport(mediaQuery.matches)
        updateMatch()

        mediaQuery.addEventListener('change', updateMatch)
        return () => mediaQuery.removeEventListener('change', updateMatch)
    }, [])

    const updateSettings = useCallback(
        (partial: Partial<SidebarSettings>) => {
            setSettings((prev) => ({
                ...prev,
                ...partial,
                widthPx:
                    partial.widthPx !== undefined
                        ? clampPortalSidebarWidth(partial.widthPx, resolvedDefaultWidth)
                        : prev.widthPx,
            }))
        },
        [resolvedDefaultWidth]
    )

    const setWidthPx = useCallback(
        (width: number) => {
            setSettings((prev) => ({
                ...prev,
                widthPx: clampPortalSidebarWidth(width, resolvedDefaultWidth),
            }))
        },
        [resolvedDefaultWidth]
    )

    const resetWidth = useCallback(() => {
        setSettings((prev) => ({
            ...prev,
            widthPx: resolvedDefaultWidth,
        }))
    }, [resolvedDefaultWidth])

    // 基本状態としてしまわれているか
    const isEffectivelyCollapsed =
        settings.autoHideOnLeave ||
        settings.isCollapsed ||
        (settings.autoCollapseOnNarrow && isNarrowViewport)

    // 視覚的に展開幅で表示されているか
    const isVisuallyExpanded = !isEffectivelyCollapsed || isHoverExpanded || isSettingsOpen

    // 完全に隠れているか
    const isCompletelyHidden =
        isEffectivelyCollapsed &&
        !isHoverExpanded &&
        !isSettingsOpen &&
        settings.collapseStyle === 'hidden'

    const setCollapsed = useCallback(
        (collapsed: boolean) => {
            clearHoverTimers()
            setIsHoverExpanded(false)
            setSettings((prev) => ({
                ...prev,
                isCollapsed: collapsed,
                // 自動収納モード中に明示的に開いた場合は、固定展開できるように自動収納をOFFにする
                autoHideOnLeave: collapsed ? prev.autoHideOnLeave : false,
            }))
        },
        [clearHoverTimers]
    )

    const toggleCollapse = useCallback(() => {
        clearHoverTimers()
        setIsHoverExpanded(false)
        setSettings((prev) => {
            // 自動収納がONの時は固定展開へ切り替え（ピン留め）
            if (prev.autoHideOnLeave) {
                return {
                    ...prev,
                    autoHideOnLeave: false,
                    isCollapsed: false,
                }
            }
            return {
                ...prev,
                isCollapsed: !prev.isCollapsed,
            }
        })
    }, [clearHoverTimers])

    // キーボードショートカット (Cmd+B / Ctrl+B) で開閉を切り替え
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
                const target = e.target as HTMLElement | null
                const tagName = target?.tagName?.toLowerCase()
                if (
                    tagName === 'input' ||
                    tagName === 'textarea' ||
                    tagName === 'select' ||
                    target?.isContentEditable
                ) {
                    return
                }
                e.preventDefault()
                toggleCollapse()
            }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [toggleCollapse])

    const handleMouseEnter = useCallback(() => {
        if (!isEffectivelyCollapsed) return
        // 自動でしまう（ホバー連動）がONの場合、または完全に隠れている状態でエッジに触れた場合に展開
        if (!settings.autoHideOnLeave) return

        if (hoverCloseTimerRef.current) {
            clearTimeout(hoverCloseTimerRef.current)
            hoverCloseTimerRef.current = null
        }
        if (isHoverExpanded) return

        hoverOpenTimerRef.current = setTimeout(() => {
            setIsHoverExpanded(true)
        }, 60)
    }, [isEffectivelyCollapsed, settings.autoHideOnLeave, isHoverExpanded])

    const handleMouseLeave = useCallback(() => {
        if (hoverOpenTimerRef.current) {
            clearTimeout(hoverOpenTimerRef.current)
            hoverOpenTimerRef.current = null
        }
        if (!isEffectivelyCollapsed || isSettingsOpen) return

        hoverCloseTimerRef.current = setTimeout(() => {
            setIsHoverExpanded(false)
        }, 220)
    }, [isEffectivelyCollapsed, isSettingsOpen])

    const handleNavigate = useCallback(() => {
        if (settings.autoCollapseOnNavigate || settings.autoHideOnLeave) {
            clearHoverTimers()
            setIsHoverExpanded(false)
            if (settings.autoCollapseOnNavigate) {
                setSettings((prev) => ({ ...prev, isCollapsed: true }))
            }
        }
    }, [settings.autoCollapseOnNavigate, settings.autoHideOnLeave, clearHoverTimers])

    // アンマウント時にタイマーを破棄
    useEffect(() => {
        return () => clearHoverTimers()
    }, [clearHoverTimers])

    const value = useMemo<PortalSidebarContextValue>(
        () => ({
            settings,
            defaultWidthPx: resolvedDefaultWidth,
            isResizing,
            setIsResizing,
            setWidthPx,
            resetWidth,
            isNarrowViewport,
            isEffectivelyCollapsed,
            isHoverExpanded,
            isVisuallyExpanded,
            isCompletelyHidden,
            isSettingsOpen,
            setIsSettingsOpen,
            toggleCollapse,
            setCollapsed,
            updateSettings,
            handleMouseEnter,
            handleMouseLeave,
            handleNavigate,
        }),
        [
            settings,
            resolvedDefaultWidth,
            isResizing,
            setWidthPx,
            resetWidth,
            isNarrowViewport,
            isEffectivelyCollapsed,
            isHoverExpanded,
            isVisuallyExpanded,
            isCompletelyHidden,
            isSettingsOpen,
            toggleCollapse,
            setCollapsed,
            updateSettings,
            handleMouseEnter,
            handleMouseLeave,
            handleNavigate,
        ]
    )

    return (
        <PortalSidebarContext.Provider value={value}>
            {children}
        </PortalSidebarContext.Provider>
    )
}

export function usePortalSidebar() {
    const ctx = useContext(PortalSidebarContext)
    if (!ctx) {
        throw new Error('usePortalSidebar は PortalSidebarProvider 内で使用してください')
    }
    return ctx
}
