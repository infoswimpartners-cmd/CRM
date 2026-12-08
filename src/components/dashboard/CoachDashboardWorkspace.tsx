'use client'

import React, { useState } from 'react'
import Link from 'next/link'
import { Calendar, Clock, Megaphone, FileEdit, CalendarPlus, UserPlus, Users, Zap } from 'lucide-react'
import { cn } from '@/lib/utils'

type CoachTabId = 'today' | 'activity' | 'news'

export interface CoachDashboardWorkspaceProps {
    todaySlot: React.ReactNode
    activitySlot: React.ReactNode
    announcementsSlot: React.ReactNode
}

/**
 * コーチダッシュボード レスポンシブワークスペース
 * モバイルでは Sticky 3タブ切替で縦スクロールを抑制し、
 * デスクトップ（lg以上）では2カラム構成で全セクションを並列表示する。
 */
export function CoachDashboardWorkspace({
    todaySlot,
    activitySlot,
    announcementsSlot,
}: CoachDashboardWorkspaceProps) {
    const [activeTab, setActiveTab] = useState<CoachTabId>('today')

    const tabs: {
        id: CoachTabId
        label: string
        icon: React.ComponentType<{ className?: string }>
    }[] = [
        { id: 'today', label: '今日', icon: Calendar },
        { id: 'activity', label: '予定・メモ', icon: Clock },
        { id: 'news', label: 'お知らせ', icon: Megaphone },
    ]

    const pcQuickActions = [
        {
            title: 'レッスン報告',
            desc: '指導報告を入力',
            href: '/coach/report',
            icon: FileEdit,
            iconClass: 'bg-cyan-50 text-cyan-600 ring-1 ring-cyan-100',
            hoverClass: 'hover:border-cyan-200 hover:bg-cyan-50/30',
        },
        {
            title: 'スケジュール',
            desc: '予定確認・追加',
            href: '/coach/schedule',
            icon: CalendarPlus,
            iconClass: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100',
            hoverClass: 'hover:border-emerald-200 hover:bg-emerald-50/30',
        },
        {
            title: '体験リード',
            desc: '担当体験の確認',
            href: '/coach/leads',
            icon: UserPlus,
            iconClass: 'bg-amber-50 text-amber-600 ring-1 ring-amber-100',
            hoverClass: 'hover:border-amber-200 hover:bg-amber-50/30',
        },
        {
            title: '担当生徒',
            desc: 'カルテ・履歴一覧',
            href: '/students',
            icon: Users,
            iconClass: 'bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100',
            hoverClass: 'hover:border-indigo-200 hover:bg-indigo-50/30',
        },
    ]

    return (
        <div className="space-y-3 lg:space-y-0">
            {/* モバイル専用 Sticky 3タブバー */}
            <div className="lg:hidden sticky top-16 z-30 -mx-4 px-4 py-2 bg-[#F8FAFC]/95 backdrop-blur-md border-b border-slate-200/70">
                <div
                    role="tablist"
                    aria-label="コーチダッシュボードセクション切替"
                    className="grid grid-cols-3 gap-1 bg-slate-200/70 p-1 rounded-xl"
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
                                    'min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5 transition-all',
                                    isActive
                                        ? 'bg-white text-slate-900 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                )}
                            >
                                <Icon className={cn('w-3.5 h-3.5 shrink-0', isActive ? 'text-sky-600' : 'text-slate-500')} aria-hidden="true" />
                                <span>{tab.label}</span>
                            </button>
                        )
                    })}
                </div>
            </div>

            {/* レスポンシブ2カラムグリッド（各スロットは1回のみマウントしRealtime購読の二重化を防ぐ） */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
                {/* メイン列（左: 7 cols） */}
                <div
                    className={cn(
                        'lg:col-span-7 space-y-4 lg:space-y-6 min-w-0',
                        activeTab === 'news' && 'hidden lg:block'
                    )}
                >
                    <div className={cn(activeTab !== 'today' && 'hidden lg:block')}>
                        {todaySlot}
                    </div>

                    <div className={cn(activeTab !== 'activity' && 'hidden lg:block')}>
                        {activitySlot}
                    </div>
                </div>

                {/* サブ列（右: 5 cols） */}
                <div
                    className={cn(
                        'lg:col-span-5 space-y-4 lg:space-y-6 min-w-0',
                        activeTab !== 'news' && 'hidden lg:block'
                    )}
                >
                    {announcementsSlot}

                    {/* PC専用 クイックアクション（スマホでは CoachBottomNav を利用するため非表示） */}
                    <div className="hidden lg:block bg-white rounded-3xl p-5 border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
                        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                            <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-100 flex items-center justify-center shrink-0">
                                <Zap className="w-4 h-4" aria-hidden="true" />
                            </div>
                            <div>
                                <h3 className="text-sm font-extrabold text-slate-900 tracking-tight">
                                    クイックアクション
                                </h3>
                                <p className="text-[11px] text-slate-400 font-medium">
                                    よく使うメニューへすぐ移動
                                </p>
                            </div>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2.5">
                            {pcQuickActions.map((act) => {
                                const Icon = act.icon
                                return (
                                    <Link
                                        key={act.href}
                                        href={act.href}
                                        className={cn(
                                            'group p-3 rounded-2xl border border-slate-200/70 bg-white transition-all duration-200 flex items-center gap-2.5',
                                            act.hoverClass
                                        )}
                                    >
                                        <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105', act.iconClass)}>
                                            <Icon className="w-4 h-4" aria-hidden="true" />
                                        </div>
                                        <div className="min-w-0">
                                            <h4 className="text-xs font-bold text-slate-900 group-hover:text-sky-700 transition-colors truncate">
                                                {act.title}
                                            </h4>
                                            <p className="text-[10px] text-slate-400 font-medium truncate">
                                                {act.desc}
                                            </p>
                                        </div>
                                    </Link>
                                )
                            })}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
