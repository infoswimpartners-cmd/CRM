'use client'

import React from 'react'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { PortalSidebarProvider, usePortalSidebar } from './PortalSidebarContext'
import { SidebarSettingsPopover } from './SidebarSettingsPopover'
import { cn } from '@/lib/utils'

function DashboardShellInner({ children }: { children: React.ReactNode }) {
    const { settings } = usePortalSidebar()

    return (
        <div
            style={{ '--portal-sidebar-width': `${settings.widthPx}px` } as React.CSSProperties}
            className="min-h-screen w-full min-w-0 bg-transparent flex font-sans selection:bg-primary/30"
        >
            {children}
        </div>
    )
}

/**
 * 管理・コーチポータル用レイアウトシェル
 * サイドパネルの開閉状態および幅に応じてメインコンテンツの左余白を動的に調整する
 */
export function DashboardLayoutShell({ children }: { children: React.ReactNode }) {
    return (
        <PortalSidebarProvider storageKey="sp_dashboard_sidebar_settings">
            <DashboardShellInner>{children}</DashboardShellInner>
        </PortalSidebarProvider>
    )
}

/**
 * メインコンテンツ領域ラッパー
 * ホバーによる一時展開時は余白を変えず、オーバーレイ表示でガタつきを防ぐ
 */
export function DashboardMainWrapper({ children }: { children: React.ReactNode }) {
    const { isEffectivelyCollapsed, isResizing, settings } = usePortalSidebar()

    const marginClass = !isEffectivelyCollapsed
        ? 'md:ml-[var(--portal-sidebar-width,256px)]'
        : settings.collapseStyle === 'hidden'
          ? 'md:ml-0'
          : 'md:ml-16'

    return (
        <div
            className={cn(
                'ml-0 flex-1 flex flex-col min-h-screen pt-16 md:pt-0 min-w-0',
                isResizing ? 'transition-none' : 'transition-[margin-left] duration-200 ease-out',
                marginClass
            )}
        >
            {children}
        </div>
    )
}

/**
 * ヘッダー左端に配置するサイドパネル開閉＆設定コントロール
 * サイドパネルを完全に隠した状態でもワンクリックで再展開できる
 */
export function DashboardHeaderSidebarTrigger() {
    const { isEffectivelyCollapsed, toggleCollapse, settings } = usePortalSidebar()

    return (
        <div className="flex items-center gap-1 mr-3 shrink-0">
            <button
                type="button"
                onClick={toggleCollapse}
                title={
                    settings.autoHideOnLeave
                        ? 'サイドパネルを固定表示する (⌘B / Ctrl+B)'
                        : isEffectivelyCollapsed
                          ? 'サイドパネルを開く (⌘B / Ctrl+B)'
                          : 'サイドパネルをしまう (⌘B / Ctrl+B)'
                }
                aria-label={isEffectivelyCollapsed ? 'サイドパネルを開く' : 'サイドパネルをしまう'}
                className="inline-flex items-center justify-center h-9 w-9 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100/80 border border-transparent hover:border-slate-200/60 transition-all"
            >
                {isEffectivelyCollapsed ? (
                    <PanelLeftOpen className="h-4.5 w-4.5" />
                ) : (
                    <PanelLeftClose className="h-4.5 w-4.5" />
                )}
            </button>
            {isEffectivelyCollapsed && settings.collapseStyle === 'hidden' && (
                <SidebarSettingsPopover compact side="bottom" align="start" />
            )}
        </div>
    )
}
