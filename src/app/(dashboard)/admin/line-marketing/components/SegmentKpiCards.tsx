'use client';

/**
 * セグメント抽出リアルタイムKPIサマリーカード
 * 
 * 抽出総数、LINE連携済、除外件数、最終送信対象の4分割モダンKPIカードを表示します。
 * Apple HIGデザインスタイルに準拠し、視認性とステータス認知を高めます。
 */

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Users, MessageSquare, UserMinus, Send } from 'lucide-react';

export interface SegmentKpiCardsProps {
    totalCount: number;
    lineEligibleCount: number;
    excludedCount: number;
    targetCount: number;
    isLoading?: boolean;
}

export const SegmentKpiCards: React.FC<SegmentKpiCardsProps> = ({
    totalCount,
    lineEligibleCount,
    excludedCount,
    targetCount,
    isLoading = false,
}) => {
    // LINE連携率の算出（ゼロ除算防止）
    const lineLinkRate = totalCount > 0 ? Math.round((lineEligibleCount / totalCount) * 100) : 0;

    return (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {/* 1. 抽出総数 */}
            <Card className="border-slate-200 dark:border-slate-800 shadow-xs hover:border-slate-300 transition-all">
                <CardContent className="p-3 sm:p-4 flex flex-col justify-between h-full">
                    <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate min-w-0">
                            抽出総数
                        </span>
                        <div className="p-1.5 sm:p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                            <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                        </div>
                    </div>
                    <div className="mt-1.5 sm:mt-2">
                        <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white leading-tight">
                            {isLoading ? (
                                <div className="h-7 w-14 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                            ) : (
                                <>
                                    {totalCount.toLocaleString()}
                                    <span className="text-[11px] sm:text-xs font-normal text-slate-500 ml-1">名</span>
                                </>
                            )}
                        </div>
                        <p className="text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                            絞り込み条件合致
                        </p>
                    </div>
                </CardContent>
            </Card>

            {/* 2. LINE連携済 */}
            <Card className="border-slate-200 dark:border-slate-800 shadow-xs hover:border-emerald-200 transition-all">
                <CardContent className="p-3 sm:p-4 flex flex-col justify-between h-full">
                    <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1 min-w-0">
                            <span className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                                LINE連携済
                            </span>
                            {!isLoading && totalCount > 0 && (
                                <Badge variant="outline" className="text-[10px] px-1 py-0 border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800 font-semibold tabular-nums shrink-0">
                                    {lineLinkRate}%
                                </Badge>
                            )}
                        </div>
                        <div className="p-1.5 sm:p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 shrink-0">
                            <MessageSquare className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                        </div>
                    </div>
                    <div className="mt-1.5 sm:mt-2">
                        <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 leading-tight">
                            {isLoading ? (
                                <div className="h-7 w-14 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                            ) : (
                                <>
                                    {lineEligibleCount.toLocaleString()}
                                    <span className="text-[11px] sm:text-xs font-normal text-slate-500 ml-1">名</span>
                                </>
                            )}
                        </div>
                        <p className="text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                            メッセージ受信可能
                        </p>
                    </div>
                </CardContent>
            </Card>

            {/* 3. 除外件数 */}
            <Card className="border-slate-200 dark:border-slate-800 shadow-xs hover:border-amber-200 transition-all">
                <CardContent className="p-3 sm:p-4 flex flex-col justify-between h-full">
                    <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 truncate min-w-0">
                            除外件数
                        </span>
                        <div className="p-1.5 sm:p-2 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 shrink-0">
                            <UserMinus className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                        </div>
                    </div>
                    <div className="mt-1.5 sm:mt-2">
                        <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 leading-tight">
                            {isLoading ? (
                                <div className="h-7 w-14 rounded bg-slate-200 dark:bg-slate-700 animate-pulse" />
                            ) : (
                                <>
                                    {excludedCount.toLocaleString()}
                                    <span className="text-[11px] sm:text-xs font-normal text-slate-500 ml-1">名</span>
                                </>
                            )}
                        </div>
                        <p className="text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                            個別チェック解除
                        </p>
                    </div>
                </CardContent>
            </Card>

            {/* 4. 最終送信対象 */}
            <Card className="border-emerald-200 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-950/20 shadow-xs hover:border-emerald-300 transition-all">
                <CardContent className="p-3 sm:p-4 flex flex-col justify-between h-full">
                    <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] sm:text-xs font-bold text-emerald-800 dark:text-emerald-300 truncate min-w-0">
                            最終送信対象
                        </span>
                        <div className="p-1.5 sm:p-2 rounded-lg bg-emerald-600 text-white shadow-xs shrink-0">
                            <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                        </div>
                    </div>
                    <div className="mt-1.5 sm:mt-2">
                        <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 leading-tight">
                            {isLoading ? (
                                <div className="h-7 w-14 rounded bg-emerald-200/70 dark:bg-emerald-900/50 animate-pulse" />
                            ) : (
                                <>
                                    {targetCount.toLocaleString()}
                                    <span className="text-[11px] sm:text-xs font-normal text-emerald-800/80 ml-1">名</span>
                                </>
                            )}
                        </div>
                        <p className="text-[10px] sm:text-[11px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5 truncate font-medium">
                            今回の配信実行件数
                        </p>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
};
