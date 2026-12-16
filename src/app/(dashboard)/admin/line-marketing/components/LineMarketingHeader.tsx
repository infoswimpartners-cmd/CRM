'use client';

/**
 * LINEマーケティング管理画面ヘッダーコンポーネント
 * 
 * タイトル、説明、体験完了生徒手動同期ボタン、全体更新ボタンを提供します。
 */

import React from 'react';
import { Button } from '@/components/ui/button';
import { MessageSquare, RefreshCw, RotateCcw, Loader2 } from 'lucide-react';

interface LineMarketingHeaderProps {
    onSyncTrialDone: () => Promise<void> | void;
    onRefresh: () => Promise<void> | void;
    isSyncing: boolean;
    isRefreshing: boolean;
}

export const LineMarketingHeader: React.FC<LineMarketingHeaderProps> = ({
    onSyncTrialDone,
    onRefresh,
    isSyncing,
    isRefreshing,
}) => {
    return (
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-xl sm:rounded-2xl p-4 sm:p-6 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-4">
            <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2.5 sm:gap-3">
                    <div className="p-2 sm:p-2.5 bg-blue-600/30 rounded-xl border border-blue-400/20 shadow-inner shrink-0">
                        <MessageSquare className="w-5 h-5 sm:w-6 sm:h-6 text-blue-400" aria-hidden="true" />
                    </div>
                    <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-white text-balance">
                        LINEマーケティング
                    </h1>
                </div>
                <p className="text-xs sm:text-sm text-slate-300 pl-0.5 max-w-2xl leading-relaxed">
                    ステータス・属性別のセグメント一括配信、体験後ステップ配信、および配信ログ追跡
                </p>
            </div>

            <div className="grid grid-cols-[1fr_auto] sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
                {/* 体験完了生徒手動同期ボタン */}
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onSyncTrialDone}
                    disabled={isSyncing || isRefreshing}
                    className="min-h-[44px] sm:h-9 px-3 sm:px-3.5 text-xs whitespace-nowrap inline-flex items-center justify-center bg-slate-800/80 hover:bg-slate-700 text-slate-100 border-slate-700 hover:border-slate-600 shadow-sm"
                    title="体験完了（trial_done）の生徒をステップ進行管理テーブルへ同期します"
                >
                    {isSyncing ? (
                        <>
                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin text-blue-400 shrink-0" aria-hidden="true" />
                            同期中...
                        </>
                    ) : (
                        <>
                            <RefreshCw className="w-3.5 h-3.5 mr-1.5 text-blue-400 shrink-0" aria-hidden="true" />
                            体験完了生徒を同期
                        </>
                    )}
                </Button>

                {/* 全体更新ボタン */}
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onRefresh}
                    disabled={isRefreshing || isSyncing}
                    className="min-h-[44px] sm:h-9 px-3 sm:px-3.5 text-xs whitespace-nowrap inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800/60 border border-slate-700/60 sm:border-transparent"
                    title="最新のKPIデータおよび画面状態を再取得します"
                >
                    <RotateCcw className={`w-3.5 h-3.5 mr-1.5 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
                    更新
                </Button>
            </div>
        </div>
    );
};
