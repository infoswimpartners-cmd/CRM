'use client';

/**
 * LINEマーケティング KPIサマリーカード群
 * 
 * 累計配信数、成功率、エラー件数、ステップ配信中生徒数を4枚のカードで視覚化します。
 */

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Send, CheckCircle2, AlertTriangle, Users } from 'lucide-react';
import { LineMarketingKpiSummary } from '@/types/line-marketing';

export interface MarketingKpiData extends LineMarketingKpiSummary {}

interface MarketingKpiCardsProps {
    kpi: MarketingKpiData;
    isLoading?: boolean;
}

export const MarketingKpiCards: React.FC<MarketingKpiCardsProps> = ({
    kpi,
    isLoading = false,
}) => {
    return (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
            {/* 1. 総配信数 */}
            <Card className="border-slate-200 dark:border-slate-800 shadow-xs hover:border-blue-200 transition-colors">
                <CardContent className="p-3 sm:p-4 flex flex-col justify-between h-full">
                    <div className="flex items-center justify-between gap-1.5">
                        <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate min-w-0">
                            総配信数
                        </p>
                        <div className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 shrink-0">
                            <Send className="w-3.5 h-3.5 sm:w-5 sm:h-5" aria-hidden="true" />
                        </div>
                    </div>
                    <div className="mt-1.5 sm:mt-2">
                        <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white leading-tight">
                            {isLoading ? (
                                <div className="h-7 w-16 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                            ) : (
                                <>
                                    {kpi.totalSent.toLocaleString()}
                                    <span className="text-[11px] sm:text-xs font-normal text-slate-500 ml-1">件</span>
                                </>
                            )}
                        </div>
                        <p className="text-[10px] sm:text-[11px] text-slate-400 mt-0.5 truncate">
                            累計配信メッセージ数
                        </p>
                    </div>
                </CardContent>
            </Card>

            {/* 2. 配信成功率 */}
            <Card className="border-slate-200 dark:border-slate-800 shadow-xs hover:border-emerald-200 transition-colors">
                <CardContent className="p-3 sm:p-4 flex flex-col justify-between h-full">
                    <div className="flex items-center justify-between gap-1.5">
                        <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate min-w-0">
                            配信成功率
                        </p>
                        <div className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5 sm:w-5 sm:h-5" aria-hidden="true" />
                        </div>
                    </div>
                    <div className="mt-1.5 sm:mt-2">
                        <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 leading-tight">
                            {isLoading ? (
                                <div className="h-7 w-16 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                            ) : (
                                <>
                                    {kpi.successRate}%
                                </>
                            )}
                        </div>
                        <p className="text-[10px] sm:text-[11px] text-slate-400 mt-0.5 truncate">
                            正常到達率（{kpi.successCount.toLocaleString()}件 成功）
                        </p>
                    </div>
                </CardContent>
            </Card>

            {/* 3. エラー件数 */}
            <Card className="border-slate-200 dark:border-slate-800 shadow-xs hover:border-rose-200 transition-colors">
                <CardContent className="p-3 sm:p-4 flex flex-col justify-between h-full">
                    <div className="flex items-center justify-between gap-1.5">
                        <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate min-w-0">
                            エラー失敗件数
                        </p>
                        <div className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 shrink-0">
                            <AlertTriangle className="w-3.5 h-3.5 sm:w-5 sm:h-5" aria-hidden="true" />
                        </div>
                    </div>
                    <div className="mt-1.5 sm:mt-2">
                        <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 leading-tight">
                            {isLoading ? (
                                <div className="h-7 w-16 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                            ) : (
                                <>
                                    {kpi.failedCount.toLocaleString()}
                                    <span className="text-[11px] sm:text-xs font-normal text-slate-500 ml-1">件</span>
                                </>
                            )}
                        </div>
                        <p className="text-[10px] sm:text-[11px] text-slate-400 mt-0.5 truncate">
                            LINE APIエラー / 送信失敗
                        </p>
                    </div>
                </CardContent>
            </Card>

            {/* 4. ステップ配信中生徒数 */}
            <Card className="border-slate-200 dark:border-slate-800 shadow-xs hover:border-purple-200 transition-colors">
                <CardContent className="p-3 sm:p-4 flex flex-col justify-between h-full">
                    <div className="flex items-center justify-between gap-1.5">
                        <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate min-w-0">
                            ステップ進行中
                        </p>
                        <div className="p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 shrink-0">
                            <Users className="w-3.5 h-3.5 sm:w-5 sm:h-5" aria-hidden="true" />
                        </div>
                    </div>
                    <div className="mt-1.5 sm:mt-2">
                        <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-purple-600 dark:text-purple-400 leading-tight">
                            {isLoading ? (
                                <div className="h-7 w-16 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                            ) : (
                                <>
                                    {kpi.inProgressStudentsCount.toLocaleString()}
                                    <span className="text-[11px] sm:text-xs font-normal text-slate-500 ml-1">名</span>
                                </>
                            )}
                        </div>
                        <p className="text-[10px] sm:text-[11px] text-slate-400 mt-0.5 truncate">
                            体験受講後シナリオ進行中
                        </p>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
};
