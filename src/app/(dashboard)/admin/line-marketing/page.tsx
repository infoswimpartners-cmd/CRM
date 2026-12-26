'use client';

/**
 * LINEマーケティング メイン管理画面
 * 
 * 3大機能（セグメント一括配信、カード型ステップ配信、配信ログトラッキング）の
 * 統合タブインターフェースおよびKPIサマリー、体験完了生徒手動同期機能を提供します。
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Megaphone, Layers, History, Menu, Tag, MessageSquare, Activity, Zap, Bot, ChevronUp, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { LineMarketingHeader } from './components/LineMarketingHeader';
import { MarketingKpiCards, MarketingKpiData } from './components/MarketingKpiCards';
import { SegmentBroadcastTab } from './components/SegmentBroadcastTab';
import { StepScenarioEditorTab } from './components/StepScenarioEditorTab';
import { DeliveryLogsTab } from './components/DeliveryLogsTab';
import { LiffTrackingTab, preloadLiffTrackingData } from './components/LiffTrackingTab';
import { RichMenuSettingsTab } from './components/RichMenuSettingsTab';
import { IndividualChatTab } from './components/IndividualChatTab';
import { UserActivityMonitoringTab } from './components/UserActivityMonitoringTab';
import { AutomationScenariosTab } from './components/AutomationScenariosTab';
import { AutoReplySettingsTab } from './components/AutoReplySettingsTab';
import { getMarketingKpiSummaryAction, syncTrialDoneStudentsAction } from '@/actions/line-marketing';
import { formatErrorToastMessage, sanitizeErrorMessage } from '@/lib/error-formatter';
import { getStaleLocalCache, setLocalCache } from '@/lib/local-cache';
import { LINE_MARKETING_KPI_COLLAPSED_STORAGE_KEY } from '@/lib/line-pane-layout';

// ページ内インメモリKPIキャッシュ（Stale-While-Revalidate: 即時表示用）
let cachedMarketingKpi: MarketingKpiData | null = null;

const KPI_CACHE_KEY = 'line_marketing_kpi';

const VALID_TABS = ['chat', 'auto_reply', 'scenarios', 'broadcast', 'steps', 'activity', 'tracking', 'logs', 'richmenu'] as const;
type LineMarketingTabKey = (typeof VALID_TABS)[number];

export default function LineMarketingPage() {
    const [activeTab, setActiveTab] = useState<LineMarketingTabKey>('broadcast');
    // オンデマンド読み込み用: 訪問済みタブのみをマウント＆メモリ保持（不要な一斉fetchを完全防止）
    const [visitedTabs, setVisitedTabs] = useState<Set<string>>(() => new Set(['broadcast']));
    const [selectedTagForBroadcast, setSelectedTagForBroadcast] = useState<string | null>(null);
    const [initialChatLineUserId, setInitialChatLineUserId] = useState<string | null>(null);
    const [chatBadgeCount, setChatBadgeCount] = useState(0);
    const [autoReplyActiveCount, setAutoReplyActiveCount] = useState(0);
    const [isKpiCollapsed, setIsKpiCollapsed] = useState(false);
    const [kpiHydrated, setKpiHydrated] = useState(false);

    useEffect(() => {
        try {
            if (window.localStorage.getItem(LINE_MARKETING_KPI_COLLAPSED_STORAGE_KEY) === 'true') {
                setIsKpiCollapsed(true);
            }
        } catch {
            // ignore
        } finally {
            setKpiHydrated(true);
        }
    }, []);

    useEffect(() => {
        if (!kpiHydrated) return;
        try {
            window.localStorage.setItem(LINE_MARKETING_KPI_COLLAPSED_STORAGE_KEY, String(isKpiCollapsed));
        } catch {
            // ignore
        }
    }, [isKpiCollapsed, kpiHydrated]);
    const [kpi, setKpi] = useState<MarketingKpiData>(() => {
        const localCached = getStaleLocalCache<MarketingKpiData>(KPI_CACHE_KEY);
        return localCached || cachedMarketingKpi || {
            totalSent: 0,
            successCount: 0,
            failedCount: 0,
            skippedCount: 0,
            successRate: 0,
            inProgressStudentsCount: 0,
        };
    });
    const [isLoadingKpi, setIsLoadingKpi] = useState(() => {
        const localCached = getStaleLocalCache<MarketingKpiData>(KPI_CACHE_KEY);
        return !localCached && !cachedMarketingKpi;
    });
    const [isSyncing, setIsSyncing] = useState(false);
    const tabsListRef = useRef<HTMLDivElement>(null);

    // 選択中のタブをタブバー内の表示位置へ自動スクロール（ページ全体は動かさない）
    useEffect(() => {
        const listEl = tabsListRef.current;
        if (!listEl) return;
        const activeTrigger = listEl.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
        if (activeTrigger) {
            activeTrigger.scrollIntoView({
                block: 'nearest',
                inline: 'center',
                behavior: 'smooth',
            });
        }
    }, [activeTab]);

    // タブ切り替えハンドラ（オンデマンド訪問タブ登録 + URLクエリ同期）
    const handleTabChange = useCallback((tab: string, syncUrl = true) => {
        setActiveTab(tab as LineMarketingTabKey);
        setVisitedTabs(prev => {
            if (prev.has(tab)) return prev;
            const next = new Set(prev);
            next.add(tab);
            return next;
        });

        if (syncUrl && typeof window !== 'undefined') {
            try {
                const url = new URL(window.location.href);
                url.searchParams.set('tab', tab);
                window.history.replaceState(null, '', url.toString());
            } catch {
                // ignore
            }
        }

        // LIFF分析タブを開いた時のみ事前ロードを実行
        if (tab === 'tracking') {
            preloadLiffTrackingData();
        }
    }, []);

    // KPIサマリーデータ取得（非ブロッキング・バックグラウンド更新）
    const fetchKpi = useCallback(async () => {
        try {
            const res = await getMarketingKpiSummaryAction();
            if (res.success && res.data) {
                setKpi(res.data);
                cachedMarketingKpi = res.data;
                setLocalCache(KPI_CACHE_KEY, res.data);
            } else if (res.error) {
                console.warn('[LineMarketingPage] fetchKpi notice:', res.error);
            }
        } catch (e: any) {
            console.warn('[LineMarketingPage] fetchKpi background notice:', e);
        } finally {
            setIsLoadingKpi(false);
        }
    }, []);

    useEffect(() => {
        // 非同期バックグラウンドでKPI更新（画面描画は待たずに即時表示）
        fetchKpi();

        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search);
            const tabParam = params.get('tab');
            const tagParam = params.get('tag');
            const lineUserParam = params.get('lineUserId');
            if (tabParam && (VALID_TABS as readonly string[]).includes(tabParam)) {
                handleTabChange(tabParam, false);
            }
            if (tagParam) {
                setSelectedTagForBroadcast(tagParam);
            }
            if (lineUserParam) {
                setInitialChatLineUserId(lineUserParam);
                handleTabChange('chat', false);
            }
        }
    }, [fetchKpi, handleTabChange]);

    // 体験受講完了生徒の手動同期アクション
    const handleSyncTrialDone = async () => {
        setIsSyncing(true);
        try {
            const res = await syncTrialDoneStudentsAction();
            if (res.success) {
                toast.success(`体験完了生徒の同期が完了しました (新規エンロール: ${res.newlyEnrolledCount}名 / 対象: ${res.totalEligibleCount}名)`);
                await fetchKpi();
            } else {
                toast.error('同期に失敗しました: ' + sanitizeErrorMessage(res.error, '不明なエラー'));
            }
        } catch (e: any) {
            toast.error(formatErrorToastMessage(e));
        } finally {
            setIsSyncing(false);
        }
    };

    // タグから一括配信への遷移ハンドラ
    const handleSelectTagForBroadcast = (tagName: string) => {
        setSelectedTagForBroadcast(tagName);
        handleTabChange('broadcast');
        toast.info(`タグ「${tagName}」を選択して一括配信タブに切り替えました`);
    };

    return (
        <div className="space-y-4 sm:space-y-6 max-w-7xl mx-auto pb-12">
            {/* ヘッダーエリア */}
            <LineMarketingHeader
                onSyncTrialDone={handleSyncTrialDone}
                onRefresh={fetchKpi}
                isSyncing={isSyncing}
                isRefreshing={isLoadingKpi}
            />

            {/* KPIサマリーカード（折りたたみ切替で作業領域を拡張可能） */}
            <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 px-0.5">
                    <span className="text-[11px] font-semibold text-slate-500">
                        配信KPIサマリー
                        {isKpiCollapsed && !isLoadingKpi && (
                            <span className="ml-2 font-mono tabular-nums text-slate-700">
                                配信 {kpi.totalSent.toLocaleString()}件 / 成功率 {kpi.successRate}% / 進行中 {kpi.inProgressStudentsCount}名
                            </span>
                        )}
                    </span>
                    <button
                        type="button"
                        onClick={() => setIsKpiCollapsed((prev) => !prev)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                        {isKpiCollapsed ? (
                            <>
                                <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>KPIを表示</span>
                            </>
                        ) : (
                            <>
                                <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>KPIを折りたたむ</span>
                            </>
                        )}
                    </button>
                </div>
                {!isKpiCollapsed && <MarketingKpiCards kpi={kpi} isLoading={isLoadingKpi} />}
            </div>

            {/* 9大タブ構成（個別トーク / 自動返信 / 自動化シナリオ / 一括配信 / ステップ配信 / 行動監視ログ / アクセス分析・タグ / 配信ログ / リッチメニュー設定） */}
            <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-4 sm:space-y-6">
                {/* スマホ時は上部スティッキー＆横1行スクロールで快適なタブ切り替えを実現 */}
                <div className="sticky top-16 md:top-[61px] z-30 -mx-4 px-4 sm:mx-0 sm:px-0 py-1.5 bg-[#F8FAFC]/95 backdrop-blur-md">
                    <div className="relative">
                        <TabsList
                            ref={tabsListRef}
                            aria-label="LINEマーケティング機能タブ"
                            className="w-full flex items-center justify-start lg:justify-between overflow-x-auto no-scrollbar snap-x snap-proximity scroll-px-3 bg-slate-100/90 dark:bg-slate-800 p-1 rounded-xl h-auto border border-slate-200 dark:border-slate-700 gap-1"
                        >
                            <TabsTrigger
                                value="chat"
                                className="shrink-0 snap-start min-h-[44px] sm:min-h-[40px] py-2 px-3 sm:px-3.5 font-semibold text-xs sm:text-sm rounded-lg whitespace-nowrap relative data-[state=active]:bg-white data-[state=active]:text-[#06C755] dark:data-[state=active]:bg-slate-900 dark:data-[state=active]:text-[#06C755] data-[state=active]:shadow-sm data-[state=active]:ring-1 data-[state=active]:ring-slate-200/80 after:content-[''] after:absolute after:bottom-0.5 after:inset-x-3 after:h-0.5 after:rounded-full after:opacity-0 data-[state=active]:after:opacity-100 data-[state=active]:after:bg-current transition-all"
                            >
                                <MessageSquare className="h-4 w-4 mr-1.5 text-[#06C755] shrink-0" aria-hidden="true" />
                                個別トーク
                                {chatBadgeCount > 0 && (
                                    <span className="ml-1.5 bg-rose-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none tabular-nums">
                                        {chatBadgeCount}
                                    </span>
                                )}
                            </TabsTrigger>
                            <TabsTrigger
                                value="auto_reply"
                                className="shrink-0 snap-start min-h-[44px] sm:min-h-[40px] py-2 px-3 sm:px-3.5 font-semibold text-xs sm:text-sm rounded-lg whitespace-nowrap relative data-[state=active]:bg-white data-[state=active]:text-indigo-600 dark:data-[state=active]:bg-slate-900 dark:data-[state=active]:text-indigo-400 data-[state=active]:shadow-sm data-[state=active]:ring-1 data-[state=active]:ring-slate-200/80 after:content-[''] after:absolute after:bottom-0.5 after:inset-x-3 after:h-0.5 after:rounded-full after:opacity-0 data-[state=active]:after:opacity-100 data-[state=active]:after:bg-current transition-all"
                            >
                                <Bot className="h-4 w-4 mr-1.5 text-indigo-600 shrink-0" aria-hidden="true" />
                                自動返信
                                {autoReplyActiveCount > 0 && (
                                    <span className="ml-1.5 bg-indigo-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none tabular-nums">
                                        {autoReplyActiveCount}
                                    </span>
                                )}
                            </TabsTrigger>
                            <TabsTrigger
                                value="scenarios"
                                className="shrink-0 snap-start min-h-[44px] sm:min-h-[40px] py-2 px-3 sm:px-3.5 font-semibold text-xs sm:text-sm rounded-lg whitespace-nowrap relative data-[state=active]:bg-white data-[state=active]:text-violet-600 dark:data-[state=active]:bg-slate-900 dark:data-[state=active]:text-violet-400 data-[state=active]:shadow-sm data-[state=active]:ring-1 data-[state=active]:ring-slate-200/80 after:content-[''] after:absolute after:bottom-0.5 after:inset-x-3 after:h-0.5 after:rounded-full after:opacity-0 data-[state=active]:after:opacity-100 data-[state=active]:after:bg-current transition-all"
                            >
                                <Zap className="h-4 w-4 mr-1.5 text-violet-600 shrink-0" aria-hidden="true" />
                                自動化シナリオ
                            </TabsTrigger>
                            <TabsTrigger
                                value="broadcast"
                                className="shrink-0 snap-start min-h-[44px] sm:min-h-[40px] py-2 px-3 sm:px-3.5 font-semibold text-xs sm:text-sm rounded-lg whitespace-nowrap relative data-[state=active]:bg-white data-[state=active]:text-blue-600 dark:data-[state=active]:bg-slate-900 dark:data-[state=active]:text-blue-400 data-[state=active]:shadow-sm data-[state=active]:ring-1 data-[state=active]:ring-slate-200/80 after:content-[''] after:absolute after:bottom-0.5 after:inset-x-3 after:h-0.5 after:rounded-full after:opacity-0 data-[state=active]:after:opacity-100 data-[state=active]:after:bg-current transition-all"
                            >
                                <Megaphone className="h-4 w-4 mr-1.5 shrink-0" aria-hidden="true" />
                                一括配信
                            </TabsTrigger>
                            <TabsTrigger
                                value="steps"
                                className="shrink-0 snap-start min-h-[44px] sm:min-h-[40px] py-2 px-3 sm:px-3.5 font-semibold text-xs sm:text-sm rounded-lg whitespace-nowrap relative data-[state=active]:bg-white data-[state=active]:text-blue-600 dark:data-[state=active]:bg-slate-900 dark:data-[state=active]:text-blue-400 data-[state=active]:shadow-sm data-[state=active]:ring-1 data-[state=active]:ring-slate-200/80 after:content-[''] after:absolute after:bottom-0.5 after:inset-x-3 after:h-0.5 after:rounded-full after:opacity-0 data-[state=active]:after:opacity-100 data-[state=active]:after:bg-current transition-all"
                            >
                                <Layers className="h-4 w-4 mr-1.5 shrink-0" aria-hidden="true" />
                                ステップ配信
                            </TabsTrigger>
                            <TabsTrigger
                                value="activity"
                                className="shrink-0 snap-start min-h-[44px] sm:min-h-[40px] py-2 px-3 sm:px-3.5 font-semibold text-xs sm:text-sm rounded-lg whitespace-nowrap relative data-[state=active]:bg-white data-[state=active]:text-emerald-600 dark:data-[state=active]:bg-slate-900 dark:data-[state=active]:text-emerald-400 data-[state=active]:shadow-sm data-[state=active]:ring-1 data-[state=active]:ring-slate-200/80 after:content-[''] after:absolute after:bottom-0.5 after:inset-x-3 after:h-0.5 after:rounded-full after:opacity-0 data-[state=active]:after:opacity-100 data-[state=active]:after:bg-current transition-all"
                            >
                                <Activity className="h-4 w-4 mr-1.5 text-emerald-500 shrink-0" aria-hidden="true" />
                                行動監視ログ
                            </TabsTrigger>
                            <TabsTrigger
                                value="tracking"
                                className="shrink-0 snap-start min-h-[44px] sm:min-h-[40px] py-2 px-3 sm:px-3.5 font-semibold text-xs sm:text-sm rounded-lg whitespace-nowrap relative data-[state=active]:bg-white data-[state=active]:text-blue-600 dark:data-[state=active]:bg-slate-900 dark:data-[state=active]:text-blue-400 data-[state=active]:shadow-sm data-[state=active]:ring-1 data-[state=active]:ring-slate-200/80 after:content-[''] after:absolute after:bottom-0.5 after:inset-x-3 after:h-0.5 after:rounded-full after:opacity-0 data-[state=active]:after:opacity-100 data-[state=active]:after:bg-current transition-all"
                            >
                                <Tag className="h-4 w-4 mr-1.5 text-indigo-500 shrink-0" aria-hidden="true" />
                                アクセス分析・タグ
                            </TabsTrigger>
                            <TabsTrigger
                                value="logs"
                                className="shrink-0 snap-start min-h-[44px] sm:min-h-[40px] py-2 px-3 sm:px-3.5 font-semibold text-xs sm:text-sm rounded-lg whitespace-nowrap relative data-[state=active]:bg-white data-[state=active]:text-blue-600 dark:data-[state=active]:bg-slate-900 dark:data-[state=active]:text-blue-400 data-[state=active]:shadow-sm data-[state=active]:ring-1 data-[state=active]:ring-slate-200/80 after:content-[''] after:absolute after:bottom-0.5 after:inset-x-3 after:h-0.5 after:rounded-full after:opacity-0 data-[state=active]:after:opacity-100 data-[state=active]:after:bg-current transition-all"
                            >
                                <History className="h-4 w-4 mr-1.5 shrink-0" aria-hidden="true" />
                                配信ログ
                            </TabsTrigger>
                            <TabsTrigger
                                value="richmenu"
                                className="shrink-0 snap-start min-h-[44px] sm:min-h-[40px] py-2 px-3 sm:px-3.5 font-semibold text-xs sm:text-sm rounded-lg whitespace-nowrap relative data-[state=active]:bg-white data-[state=active]:text-blue-600 dark:data-[state=active]:bg-slate-900 dark:data-[state=active]:text-blue-400 data-[state=active]:shadow-sm data-[state=active]:ring-1 data-[state=active]:ring-slate-200/80 after:content-[''] after:absolute after:bottom-0.5 after:inset-x-3 after:h-0.5 after:rounded-full after:opacity-0 data-[state=active]:after:opacity-100 data-[state=active]:after:bg-current transition-all"
                            >
                                <Menu className="h-4 w-4 mr-1.5 text-amber-500 shrink-0" aria-hidden="true" />
                                リッチメニュー設定
                            </TabsTrigger>
                        </TabsList>
                        {/* モバイル向け右端横スクロールアフォーダンス */}
                        <div
                            aria-hidden="true"
                            className="pointer-events-none lg:hidden absolute right-0 top-0 bottom-0 w-7 rounded-r-xl bg-gradient-to-l from-slate-100/95 via-slate-100/60 to-transparent dark:from-slate-800/95"
                        />
                    </div>
                </div>

                {/* タブ0: Lステップ風 1対1 個別トーク・チャット管理（オンデマンド読み込み・キャッシュ保持） */}
                {visitedTabs.has('chat') && (
                    <TabsContent value="chat" className="data-[state=inactive]:hidden focus-visible:outline-none">
                        <IndividualChatTab
                            initialLineUserId={initialChatLineUserId}
                            onUnreadCountChange={(unread, needsReply) => setChatBadgeCount(unread || needsReply)}
                            onDeliverySuccess={fetchKpi}
                        />
                    </TabsContent>
                )}

                {/* タブ0.5: 自動返信ルール管理 & AI自動作成 */}
                {visitedTabs.has('auto_reply') && (
                    <TabsContent value="auto_reply" className="data-[state=inactive]:hidden focus-visible:outline-none">
                        <AutoReplySettingsTab onActiveCountChange={setAutoReplyActiveCount} />
                    </TabsContent>
                )}

                {/* タブ1: Make風 自動配信シナリオ統合管理ハブ（オンデマンド読み込み） */}
                {visitedTabs.has('scenarios') && (
                    <TabsContent value="scenarios" className="data-[state=inactive]:hidden focus-visible:outline-none">
                        <AutomationScenariosTab />
                    </TabsContent>
                )}

                {/* タブ2: セグメント一括配信（オンデマンド読み込み） */}
                {visitedTabs.has('broadcast') && (
                    <TabsContent value="broadcast" className="data-[state=inactive]:hidden focus-visible:outline-none">
                        <SegmentBroadcastTab
                            initialTag={selectedTagForBroadcast}
                            onBroadcastSuccess={fetchKpi}
                            onDeliveryDone={fetchKpi}
                        />
                    </TabsContent>
                )}

                {/* タブ3: カード型ステップ配信シナリオエディタ（オンデマンド読み込み） */}
                {visitedTabs.has('steps') && (
                    <TabsContent value="steps" className="data-[state=inactive]:hidden focus-visible:outline-none">
                        <StepScenarioEditorTab onUpdate={fetchKpi} />
                    </TabsContent>
                )}

                {/* タブ4: LINE友だち行動監視・リアルタイムアクティビティログ（オンデマンド読み込み） */}
                {visitedTabs.has('activity') && (
                    <TabsContent value="activity" className="data-[state=inactive]:hidden focus-visible:outline-none">
                        <UserActivityMonitoringTab
                            onNavigateToChat={(lineUserId) => {
                                setInitialChatLineUserId(lineUserId);
                                handleTabChange('chat');
                            }}
                        />
                    </TabsContent>
                )}

                {/* タブ5: LIFFアクセス分析・タグ管理（オンデマンド読み込み） */}
                {visitedTabs.has('tracking') && (
                    <TabsContent value="tracking" className="data-[state=inactive]:hidden focus-visible:outline-none">
                        <LiffTrackingTab onSelectTagForBroadcast={handleSelectTagForBroadcast} />
                    </TabsContent>
                )}

                {/* タブ6: 配信ログ・トラッキング（オンデマンド読み込み） */}
                {visitedTabs.has('logs') && (
                    <TabsContent value="logs" className="data-[state=inactive]:hidden focus-visible:outline-none">
                        <DeliveryLogsTab />
                    </TabsContent>
                )}

                {/* タブ7: リッチメニュー設定・切り替え（オンデマンド読み込み） */}
                {visitedTabs.has('richmenu') && (
                    <TabsContent value="richmenu" className="data-[state=inactive]:hidden focus-visible:outline-none">
                        <RichMenuSettingsTab />
                    </TabsContent>
                )}
            </Tabs>
        </div>
    );
}
