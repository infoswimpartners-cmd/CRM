'use client'

import React, { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
    Briefcase,
    Calendar,
    CalendarPlus,
    ChevronRight,
    Clock,
    FileEdit,
    Megaphone,
    Sparkles,
    UserPlus,
    Users,
    Zap,
} from 'lucide-react'
import { cn } from '@/lib/utils'

type CoachTabId = 'today' | 'cases' | 'activity' | 'news'

const TAB_ORDER: CoachTabId[] = ['today', 'cases', 'activity', 'news']

export interface CoachDashboardWorkspaceProps {
    todaySlot: React.ReactNode
    leadsSlot: React.ReactNode
    activitySlot: React.ReactNode
    announcementsSlot: React.ReactNode
}

/** URLクエリパラメータから初期・遷移タブを解決する内部コンポーネント */
function SearchParamsTabSync({
    onSelectTab,
}: {
    onSelectTab: (tab: CoachTabId) => void
}) {
    const searchParams = useSearchParams()

    useEffect(() => {
        const announcementId = searchParams.get('announcementId')
        if (announcementId) {
            onSelectTab('news')
            return
        }

        const tabParam = searchParams.get('tab')
        if (!tabParam) return

        if (tabParam === 'today') {
            onSelectTab('today')
        } else if (tabParam === 'cases' || tabParam === 'leads') {
            onSelectTab('cases')
        } else if (tabParam === 'activity' || tabParam === 'schedule') {
            onSelectTab('activity')
        } else if (tabParam === 'news' || tabParam === 'announcements') {
            onSelectTab('news')
        }
    }, [searchParams, onSelectTab])

    return null
}

type WindowWithCoachWorkspaceState = Window & {
    __spCoachLeadsCounts?: {
        matchingCount?: number
        pendingAssignedCount?: number
    }
    __spAnnouncementsUnreadCount?: number
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/**
 * コーチダッシュボード レスポンシブワークスペース
 * ・モバイル（< lg）: Sticky 4タブ切替（今日 / 案件 / 予定 / 連絡）＋ A11y対応
 * ・デスクトップ（>= lg）: 2カラム構成（左: 今日・予定/メモ / 右: 案件・お知らせ・クイックアクション）
 * ・各スロットは1回のみマウントし、Realtime購読の二重化を防ぐ
 */
export function CoachDashboardWorkspace({
    todaySlot,
    leadsSlot,
    activitySlot,
    announcementsSlot,
}: CoachDashboardWorkspaceProps) {
    const [activeTab, setActiveTab] = useState<CoachTabId>('today')
    const [matchingCount, setMatchingCount] = useState(0)
    const [pendingAssignedCount, setPendingAssignedCount] = useState(0)
    const [unreadAnnouncementsCount, setUnreadAnnouncementsCount] = useState(0)
    const tabRefs = useRef<Record<CoachTabId, HTMLButtonElement | null>>({
        today: null,
        cases: null,
        activity: null,
        news: null,
    })

    // 案件ウィジェットからの件数通知・お知らせリストからの未読件数通知を購読
    // React 19では同一コミット内の子useEffectが親useEffectより先に走るため、useLayoutEffectで先行登録し共有値も取り込む
    useIsomorphicLayoutEffect(() => {
        if (typeof window === 'undefined') return

        const handleLeadsCounts = (event: Event) => {
            const custom = event as CustomEvent<{
                matchingCount?: number
                pendingAssignedCount?: number
            }>
            if (typeof custom.detail?.matchingCount === 'number') {
                setMatchingCount(custom.detail.matchingCount)
            }
            if (typeof custom.detail?.pendingAssignedCount === 'number') {
                setPendingAssignedCount(custom.detail.pendingAssignedCount)
            }
        }

        const handleAnnouncementsUpdated = (event: Event) => {
            const custom = event as CustomEvent<{ unreadCount?: number }>
            if (typeof custom.detail?.unreadCount === 'number') {
                setUnreadAnnouncementsCount(custom.detail.unreadCount)
            }
        }

        window.addEventListener('sp-coach-leads-counts', handleLeadsCounts)
        window.addEventListener('sp-announcements-updated', handleAnnouncementsUpdated)

        // 既に子がwindowへ保存済みの初期値がある場合はマイクロタスクで取り込む
        queueMicrotask(() => {
            const win = window as WindowWithCoachWorkspaceState
            if (win.__spCoachLeadsCounts) {
                if (typeof win.__spCoachLeadsCounts.matchingCount === 'number') {
                    setMatchingCount(win.__spCoachLeadsCounts.matchingCount)
                }
                if (typeof win.__spCoachLeadsCounts.pendingAssignedCount === 'number') {
                    setPendingAssignedCount(win.__spCoachLeadsCounts.pendingAssignedCount)
                }
            }
            if (typeof win.__spAnnouncementsUnreadCount === 'number') {
                setUnreadAnnouncementsCount(win.__spAnnouncementsUnreadCount)
            }
        })

        return () => {
            window.removeEventListener('sp-coach-leads-counts', handleLeadsCounts)
            window.removeEventListener('sp-announcements-updated', handleAnnouncementsUpdated)
        }
    }, [])

    const leadsBadgeCount = matchingCount + pendingAssignedCount
    const leadsBadgeText = leadsBadgeCount > 9 ? '9+' : String(leadsBadgeCount)

    const tabs: {
        id: CoachTabId
        label: string
        icon: React.ComponentType<{ className?: string }>
    }[] = [
        { id: 'today', label: '今日', icon: Calendar },
        { id: 'cases', label: '案件', icon: Briefcase },
        { id: 'activity', label: '予定', icon: Clock },
        { id: 'news', label: '連絡', icon: Megaphone },
    ]

    const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
        let nextIndex: number | null = null
        if (e.key === 'ArrowRight') {
            nextIndex = (currentIndex + 1) % TAB_ORDER.length
        } else if (e.key === 'ArrowLeft') {
            nextIndex = (currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length
        } else if (e.key === 'Home') {
            nextIndex = 0
        } else if (e.key === 'End') {
            nextIndex = TAB_ORDER.length - 1
        }

        if (nextIndex !== null) {
            e.preventDefault()
            const nextId = TAB_ORDER[nextIndex]
            setActiveTab(nextId)
            tabRefs.current[nextId]?.focus()
        }
    }

    // 今日タブ最上部の1行サマリーアラート文言
    const summaryAlertMessage =
        matchingCount > 0 && pendingAssignedCount > 0
            ? `適合募集 ${matchingCount}件 / 未報告担当 ${pendingAssignedCount}件`
            : matchingCount > 0
            ? `エリア適合の募集案件が${matchingCount}件あります`
            : `未報告の担当案件が${pendingAssignedCount}件あります`

    const pcQuickActions = [
        {
            title: 'レッスン報告',
            desc: '指導報告を入力',
            href: '/coach/report',
            icon: FileEdit,
            iconClass: 'bg-cyan-50 text-cyan-600 ring-1 ring-cyan-100',
            hoverClass: 'hover:border-cyan-200 hover:bg-cyan-50/30',
            badgeCount: 0,
        },
        {
            title: 'スケジュール',
            desc: '予定確認・追加',
            href: '/coach/schedule',
            icon: CalendarPlus,
            iconClass: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100',
            hoverClass: 'hover:border-emerald-200 hover:bg-emerald-50/30',
            badgeCount: 0,
        },
        {
            title: '案件紹介・担当',
            desc: '募集応募・担当案件の確認',
            href: '/coach/leads',
            icon: UserPlus,
            iconClass: 'bg-amber-50 text-amber-600 ring-1 ring-amber-100',
            hoverClass: 'hover:border-amber-200 hover:bg-amber-50/30',
            badgeCount: leadsBadgeCount,
        },
        {
            title: '担当生徒',
            desc: 'カルテ・履歴一覧',
            href: '/students',
            icon: Users,
            iconClass: 'bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100',
            hoverClass: 'hover:border-indigo-200 hover:bg-indigo-50/30',
            badgeCount: 0,
        },
    ]

    return (
        <div className="space-y-3 lg:space-y-0">
            <Suspense fallback={null}>
                <SearchParamsTabSync onSelectTab={setActiveTab} />
            </Suspense>

            {/* モバイル専用 Sticky 4タブバー（360px幅対応・A11yキーボード操作対応） */}
            <div className="lg:hidden sticky top-16 z-30 -mx-4 px-4 py-2 bg-[#F8FAFC]/95 backdrop-blur-md border-b border-slate-200/70">
                <div
                    role="tablist"
                    aria-label="コーチダッシュボードセクション切替"
                    className="grid grid-cols-4 gap-1 bg-slate-200/70 p-1 rounded-xl"
                >
                    {tabs.map((tab, index) => {
                        const Icon = tab.icon
                        const isActive = activeTab === tab.id
                        const showCasesBadge = tab.id === 'cases' && leadsBadgeCount > 0
                        const showNewsDot = tab.id === 'news' && unreadAnnouncementsCount > 0

                        return (
                            <button
                                key={tab.id}
                                ref={(el) => {
                                    tabRefs.current[tab.id] = el
                                }}
                                id={`coach-tab-${tab.id}`}
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                aria-controls={`coach-panel-${tab.id}`}
                                tabIndex={isActive ? 0 : -1}
                                onClick={() => setActiveTab(tab.id)}
                                onKeyDown={(e) => handleTabKeyDown(e, index)}
                                className={cn(
                                    'relative min-h-[44px] px-1 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer flex flex-col min-[400px]:flex-row items-center justify-center gap-0.5 min-[400px]:gap-1 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500',
                                    isActive
                                        ? 'bg-white text-slate-900 shadow-xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                )}
                            >
                                <Icon
                                    className={cn(
                                        'w-3.5 h-3.5 shrink-0',
                                        isActive ? 'text-sky-600' : 'text-slate-500'
                                    )}
                                    aria-hidden="true"
                                />
                                <span>{tab.label}</span>

                                {showCasesBadge && (
                                    <span
                                        aria-label={`要確認案件 ${leadsBadgeCount}件`}
                                        className="absolute top-0.5 right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-extrabold leading-none inline-flex items-center justify-center tabular-nums shadow-2xs"
                                    >
                                        {leadsBadgeText}
                                    </span>
                                )}

                                {showNewsDot && (
                                    <span
                                        aria-label={`未読のお知らせ ${unreadAnnouncementsCount}件`}
                                        className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-blue-600 ring-2 ring-white"
                                    />
                                )}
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
                        activeTab !== 'today' && activeTab !== 'activity' && 'hidden lg:block'
                    )}
                >
                    <div
                        id="coach-panel-today"
                        role="tabpanel"
                        aria-labelledby="coach-tab-today"
                        className={cn('space-y-3', activeTab !== 'today' && 'hidden lg:block')}
                    >
                        {/* スマホ「今日」タブ最上部: 要確認案件の1行サマリーアラート */}
                        {leadsBadgeCount > 0 && (
                            <button
                                type="button"
                                onClick={() => setActiveTab('cases')}
                                className="lg:hidden w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 hover:from-amber-100/80 hover:to-orange-100/80 border border-amber-200/90 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer shadow-2xs"
                            >
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                    <Sparkles className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                                    <span className="text-xs font-bold text-amber-950 truncate">
                                        {summaryAlertMessage}
                                    </span>
                                </div>
                                <span className="text-xs font-extrabold text-amber-700 inline-flex items-center gap-0.5 whitespace-nowrap shrink-0">
                                    確認する
                                    <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                </span>
                            </button>
                        )}
                        {todaySlot}
                    </div>

                    <div
                        id="coach-panel-activity"
                        role="tabpanel"
                        aria-labelledby="coach-tab-activity"
                        className={cn(activeTab !== 'activity' && 'hidden lg:block')}
                    >
                        {activitySlot}
                    </div>
                </div>

                {/* サブ列（右: 5 cols） */}
                <div
                    className={cn(
                        'lg:col-span-5 space-y-4 lg:space-y-6 min-w-0',
                        activeTab !== 'cases' && activeTab !== 'news' && 'hidden lg:block'
                    )}
                >
                    <div
                        id="coach-panel-cases"
                        role="tabpanel"
                        aria-labelledby="coach-tab-cases"
                        className={cn(activeTab !== 'cases' && 'hidden lg:block')}
                    >
                        {leadsSlot}
                    </div>

                    <div
                        id="coach-panel-news"
                        role="tabpanel"
                        aria-labelledby="coach-tab-news"
                        className={cn(activeTab !== 'news' && 'hidden lg:block')}
                    >
                        {announcementsSlot}
                    </div>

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
                                            'relative group p-3 rounded-2xl border border-slate-200/70 bg-white transition-all duration-200 flex items-center gap-2.5 min-h-[56px]',
                                            act.hoverClass
                                        )}
                                    >
                                        <div className={cn('w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105', act.iconClass)}>
                                            <Icon className="w-4 h-4" aria-hidden="true" />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <h4 className="text-xs font-bold text-slate-900 group-hover:text-sky-700 transition-colors truncate">
                                                    {act.title}
                                                </h4>
                                                {act.badgeCount > 0 && (
                                                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-extrabold leading-none tabular-nums shrink-0">
                                                        {act.badgeCount > 9 ? '9+' : act.badgeCount}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-[11px] text-slate-500 font-medium truncate">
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
