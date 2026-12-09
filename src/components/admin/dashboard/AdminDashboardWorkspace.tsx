'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { UserPlus, CalendarPlus, MessageSquare, Search, Clock, CalendarDays, BarChart3, Layers } from 'lucide-react'
import { cn } from '@/lib/utils'

type MobileTabId = 'today' | 'activity' | 'analytics' | 'ops'

export interface AdminDashboardWorkspaceProps {
    todayCount: number
    pendingLeadsCount: number
    pendingApprovalsCount: number
    scheduledBroadcastsCount?: number
    todayScheduleSlot: React.ReactNode
    activitySlot: React.ReactNode
    analyticsSlot: React.ReactNode
    leadsSlot: React.ReactNode
    approvalsSlot: React.ReactNode
    quickActionsSlot: React.ReactNode
    broadcastSlot: React.ReactNode
    trioSlot?: React.ReactNode
}

/**
 * 管理者ダッシュボード レスポンシブワークスペース
 * モバイルではクイック操作ピルバー＋4タブ切替で縦スクロールを抑制し、
 * デスクトップ（lg以上）では従来の2カラム構成で全ウィジェットを並列表示する。
 */
export function AdminDashboardWorkspace({
    todayCount,
    pendingLeadsCount,
    pendingApprovalsCount,
    scheduledBroadcastsCount,
    todayScheduleSlot,
    activitySlot,
    analyticsSlot,
    leadsSlot,
    approvalsSlot,
    quickActionsSlot,
    broadcastSlot,
    trioSlot,
}: AdminDashboardWorkspaceProps) {
    const [activeTab, setActiveTab] = useState<MobileTabId>('today')

    const totalPendingAlerts = pendingLeadsCount + pendingApprovalsCount

    const tabs: {
        id: MobileTabId
        label: string
        icon: React.ComponentType<{ className?: string }>
        badgeCount?: number
        badgeTone?: 'amber' | 'blue' | 'emerald'
    }[] = [
        {
            id: 'today',
            label: '今日',
            icon: Clock,
            badgeCount: totalPendingAlerts > 0 ? totalPendingAlerts : todayCount > 0 ? todayCount : undefined,
            badgeTone: totalPendingAlerts > 0 ? 'amber' : 'emerald',
        },
        {
            id: 'activity',
            label: '予定報告',
            icon: CalendarDays,
        },
        {
            id: 'analytics',
            label: '売上分析',
            icon: BarChart3,
        },
        {
            id: 'ops',
            label: '運用',
            icon: Layers,
            badgeCount: scheduledBroadcastsCount && scheduledBroadcastsCount > 0 ? scheduledBroadcastsCount : undefined,
            badgeTone: 'blue',
        },
    ]

    const quickPills = [
        {
            label: '体験リード',
            href: '/admin/leads',
            icon: UserPlus,
            iconClass: 'text-sky-600',
            badge: pendingLeadsCount > 0 ? pendingLeadsCount : undefined,
        },
        {
            label: '予定追加',
            href: '/coach/schedule',
            icon: CalendarPlus,
            iconClass: 'text-emerald-600',
        },
        {
            label: 'LINE配信',
            href: '/admin/line-marketing',
            icon: MessageSquare,
            iconClass: 'text-green-600',
        },
        {
            label: '会員検索',
            href: '/customers',
            icon: Search,
            iconClass: 'text-indigo-600',
        },
    ]

    return (
        <div className="space-y-3 lg:space-y-0">
            {/* モバイル専用 クイック操作ストリップ */}
            <nav aria-label="クイック操作" className="lg:hidden -mx-4 px-4">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                    {quickPills.map((pill) => {
                        const Icon = pill.icon
                        return (
                            <Link
                                key={pill.href}
                                href={pill.href}
                                className="min-h-[38px] px-3 py-1.5 rounded-full bg-white border border-slate-200/80 hover:border-slate-300 text-xs font-bold text-slate-700 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 shadow-2xs active:scale-[0.98] transition-all cursor-pointer"
                            >
                                <Icon className={cn('w-3.5 h-3.5 shrink-0', pill.iconClass)} aria-hidden="true" />
                                <span>{pill.label}</span>
                                {pill.badge !== undefined && (
                                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 leading-none tabular-nums">
                                        {pill.badge}
                                    </span>
                                )}
                            </Link>
                        )
                    })}
                </div>
            </nav>

            {/* モバイル専用 Sticky タブバー */}
            <div className="lg:hidden sticky top-16 z-30 -mx-4 px-4 py-2 bg-[#F8FAFC]/95 backdrop-blur-md border-b border-slate-200/70">
                <div
                    role="tablist"
                    aria-label="ダッシュボードセクション切替"
                    className="grid grid-cols-4 gap-1 bg-slate-200/70 p-1 rounded-xl"
                >
                    {tabs.map((tab) => {
                        const Icon = tab.icon
                        const isActive = activeTab === tab.id
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                onClick={() => setActiveTab(tab.id)}
                                className={cn(
                                    'min-h-[40px] px-1 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1 transition-all',
                                    isActive
                                        ? 'bg-white text-slate-900 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                )}
                            >
                                <Icon className={cn('w-3.5 h-3.5 shrink-0', isActive ? 'text-blue-600' : 'text-slate-500')} aria-hidden="true" />
                                <span>{tab.label}</span>
                                {tab.badgeCount !== undefined && (
                                    <span
                                        className={cn(
                                            'px-1.5 py-0.5 rounded-full text-[9px] font-black leading-none tabular-nums',
                                            tab.badgeTone === 'amber'
                                                ? 'bg-amber-100 text-amber-800'
                                                : tab.badgeTone === 'blue'
                                                    ? 'bg-blue-100 text-blue-700'
                                                    : 'bg-emerald-100 text-emerald-700'
                                        )}
                                    >
                                        {tab.badgeCount}
                                    </span>
                                )}
                            </button>
                        )
                    })}
                </div>
            </div>

            {/* レスポンシブ2カラムグリッド（各スロットは1回のみマウントしRealtime購読の二重化を防ぐ） */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
                {/* サブ列（右: 4 cols / モバイル「今日」では要対応を先に表示） */}
                <div
                    className={cn(
                        'lg:col-span-4 space-y-3 sm:space-y-4 lg:space-y-6 order-1 lg:order-2 min-w-0',
                        (activeTab === 'activity' || activeTab === 'analytics') && 'hidden lg:block'
                    )}
                >
                    {/* 要対応タスク（今日タブ + PC） */}
                    <div className={cn('space-y-3 sm:space-y-4 lg:space-y-6', activeTab !== 'today' && 'hidden lg:block')}>
                        {leadsSlot}
                        {approvalsSlot}
                    </div>

                    {/* 運用ウィジェット（運用タブ + PC） */}
                    <div className={cn('space-y-3 sm:space-y-4 lg:space-y-6', activeTab !== 'ops' && 'hidden lg:block')}>
                        {quickActionsSlot}
                        {broadcastSlot}
                        {trioSlot}
                    </div>
                </div>

                {/* メイン列（左: 8 cols） */}
                <div
                    className={cn(
                        'lg:col-span-8 space-y-3 sm:space-y-4 lg:space-y-6 order-2 lg:order-1 min-w-0',
                        activeTab === 'ops' && 'hidden lg:block'
                    )}
                >
                    <div className={cn(activeTab !== 'today' && 'hidden lg:block')}>
                        {todayScheduleSlot}
                    </div>

                    <div className={cn(activeTab !== 'activity' && 'hidden lg:block')}>
                        {activitySlot}
                    </div>

                    <div className={cn('space-y-4 lg:space-y-6', activeTab !== 'analytics' && 'hidden lg:block')}>
                        {analyticsSlot}
                    </div>
                </div>
            </div>
        </div>
    )
}
