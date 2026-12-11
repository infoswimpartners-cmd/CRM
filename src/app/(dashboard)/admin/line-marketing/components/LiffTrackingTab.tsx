'use client';

/**
 * LIFFアクセストラッキング＆タグ管理タブ
 * 
 * 責務:
 *   1. 体験申込フォーム等のPV、UU、CV、CVRのリアルタイム集計表示
 *   2. タグ管理（保有ユーザー数集計、手動タグ付与/解除）
 *   3. アクセス・クリック履歴ログの詳細一覧表示
 *   4. 「フォーム閲覧未申込」セグメント配信へのシームレスな誘導
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
    Activity,
    Users,
    CheckCircle2,
    TrendingUp,
    RefreshCw,
    Tag,
    ExternalLink,
    Filter,
    Clock,
    UserCheck,
    AlertCircle,
    Send,
    Gift,
} from 'lucide-react';
import { toast } from 'sonner';
import { getTrackingSummaryAction, getTagsSummaryAction, assignTagToUserAction, removeTagFromUserAction } from '@/actions/line-marketing';
import { TrackingKpiSummary, TagSummaryItem, LineAccessLog } from '@/types/line-tracking';
import { getStaleLocalCache, setLocalCache } from '@/lib/local-cache';

// インメモリキャッシュ＆プリフェッチ管理（タブ切り替えを瞬時にするため）
let cachedTrackingSummary: TrackingKpiSummary | null = null;
let cachedTagsSummary: TagSummaryItem[] | null = null;
let prefetchPromise: Promise<void> | null = null;

const LIFF_SUMMARY_CACHE_KEY = 'line_liff_tracking_summary';
const LIFF_TAGS_CACHE_KEY = 'line_liff_tags_summary';

/**
 * LIFFトラッキング＆タグデータの事前ロード関数
 * ページマウント時やバックグラウンドで先読みすることで、タブを開いた瞬間に0秒表示を実現します。
 */
export async function preloadLiffTrackingData(): Promise<void> {
    if (cachedTrackingSummary && cachedTagsSummary) return;
    if (prefetchPromise) return prefetchPromise;

    prefetchPromise = (async () => {
        try {
            const [summaryRes, tagsRes] = await Promise.all([
                getTrackingSummaryAction(100),
                getTagsSummaryAction()
            ]);
            if (summaryRes.success && summaryRes.data) {
                cachedTrackingSummary = summaryRes.data;
                setLocalCache(LIFF_SUMMARY_CACHE_KEY, summaryRes.data);
            }
            if (tagsRes.success && tagsRes.tags) {
                cachedTagsSummary = tagsRes.tags;
                setLocalCache(LIFF_TAGS_CACHE_KEY, tagsRes.tags);
            }
        } catch (e) {
            console.error('[preloadLiffTrackingData] error:', e);
        } finally {
            prefetchPromise = null;
        }
    })();

    return prefetchPromise;
}

interface LiffTrackingTabProps {
    onSelectTagForBroadcast?: (tagName: string) => void;
}

export function LiffTrackingTab({ onSelectTagForBroadcast }: LiffTrackingTabProps) {
    const localSummary = getStaleLocalCache<TrackingKpiSummary>(LIFF_SUMMARY_CACHE_KEY);
    const localTags = getStaleLocalCache<TagSummaryItem[]>(LIFF_TAGS_CACHE_KEY);

    // キャッシュが存在する場合は初回から即時表示（isLoading: false）
    const [summary, setSummary] = useState<TrackingKpiSummary | null>(() => cachedTrackingSummary || localSummary);
    const [tags, setTags] = useState<TagSummaryItem[]>(() => cachedTagsSummary || localTags || []);
    const [isLoading, setIsLoading] = useState(() => !cachedTrackingSummary && !localSummary);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState<string>('all');

    // データ取得（SWR: キャッシュ表示時はバックグラウンドでサイレント更新）
    const fetchData = useCallback(async (isSilent = false) => {
        if (!isSilent && !getStaleLocalCache(LIFF_SUMMARY_CACHE_KEY)) {
            setIsRefreshing(true);
        }
        try {
            const [summaryRes, tagsRes] = await Promise.all([
                getTrackingSummaryAction(100),
                getTagsSummaryAction()
            ]);

            if (summaryRes.success && summaryRes.data) {
                cachedTrackingSummary = summaryRes.data;
                setSummary(summaryRes.data);
                setLocalCache(LIFF_SUMMARY_CACHE_KEY, summaryRes.data);
            }
            if (tagsRes.success && tagsRes.tags) {
                cachedTagsSummary = tagsRes.tags;
                setTags(tagsRes.tags);
                setLocalCache(LIFF_TAGS_CACHE_KEY, tagsRes.tags);
            }
        } catch (err: any) {
            console.error('[LiffTrackingTab] Fetch error:', err);
            if (!isSilent) {
                toast.error('トラッキングデータの取得に失敗しました');
            }
        } finally {
            setIsLoading(false);
            if (!isSilent) setIsRefreshing(false);
        }
    }, []);

    useEffect(() => {
        if (cachedTrackingSummary) {
            // すでにキャッシュがある場合は画面を即時表示しつつ、裏で最新情報を取得
            fetchData(true);
        } else {
            fetchData(false);
        }
    }, [fetchData]);

    // フィルタリングされたアクセスログ
    const filteredLogs = (summary?.recentLogs || []).filter(log => {
        if (!searchQuery) return true;
        const q = searchQuery.toLowerCase();
        return (
            (log.line_user_id || '').toLowerCase().includes(q) ||
            (log.display_name || '').toLowerCase().includes(q) ||
            (log.referrer_name || '').toLowerCase().includes(q) ||
            (log.form_type || '').toLowerCase().includes(q)
        );
    });

    const filteredTags = tags.filter(t => {
        if (selectedCategory === 'all') return true;
        return t.tagCategory === selectedCategory;
    });

    return (
        <div className="space-y-5 sm:space-y-6">
            {/* 1. アクセス分析 KPI サマリーカード */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                <Card className="border border-slate-200 dark:border-slate-800 shadow-sm bg-gradient-to-br from-blue-50/50 to-white dark:from-slate-900 dark:to-slate-800/80">
                    <CardContent className="p-3 sm:p-5">
                        <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[11px] sm:text-sm font-medium text-slate-500 dark:text-slate-400 leading-tight min-w-0 truncate">総アクセス数 (PV)</span>
                            <div className="p-1.5 sm:p-2 bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded-lg shrink-0">
                                <Activity className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                            </div>
                        </div>
                        <div className="mt-2 sm:mt-3">
                            <div className="text-xl sm:text-3xl font-bold font-mono tabular-nums text-slate-800 dark:text-white">
                                {summary?.totalViews ?? 0}
                                <span className="text-xs font-normal text-slate-500 ml-1">回</span>
                            </div>
                            <p className="text-[10px] sm:text-xs text-slate-500 mt-1 truncate">LIFFフォームが開かれた総回数</p>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border border-slate-200 dark:border-slate-800 shadow-sm bg-gradient-to-br from-indigo-50/50 to-white dark:from-slate-900 dark:to-slate-800/80">
                    <CardContent className="p-3 sm:p-5">
                        <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[11px] sm:text-sm font-medium text-slate-500 dark:text-slate-400 leading-tight min-w-0 truncate">訪問ユーザー数 (UU)</span>
                            <div className="p-1.5 sm:p-2 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded-lg shrink-0">
                                <Users className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                            </div>
                        </div>
                        <div className="mt-2 sm:mt-3">
                            <div className="text-xl sm:text-3xl font-bold font-mono tabular-nums text-slate-800 dark:text-white">
                                {summary?.uniqueUsers ?? 0}
                                <span className="text-xs font-normal text-slate-500 ml-1">人</span>
                            </div>
                            <p className="text-[10px] sm:text-xs text-slate-500 mt-1 truncate">閲覧したユニークLINEユーザー</p>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border border-slate-200 dark:border-slate-800 shadow-sm bg-gradient-to-br from-emerald-50/50 to-white dark:from-slate-900 dark:to-slate-800/80">
                    <CardContent className="p-3 sm:p-5">
                        <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[11px] sm:text-sm font-medium text-slate-500 dark:text-slate-400 leading-tight min-w-0 truncate">体験申込完了 (CV)</span>
                            <div className="p-1.5 sm:p-2 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 rounded-lg shrink-0">
                                <CheckCircle2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                            </div>
                        </div>
                        <div className="mt-2 sm:mt-3">
                            <div className="text-xl sm:text-3xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                                {summary?.totalConverted ?? 0}
                                <span className="text-xs font-normal text-slate-500 ml-1">件</span>
                            </div>
                            <p className="text-[10px] sm:text-xs text-slate-500 mt-1 truncate">フォームから送信完了した数</p>
                        </div>
                    </CardContent>
                </Card>

                <Card className="border border-slate-200 dark:border-slate-800 shadow-sm bg-gradient-to-br from-amber-50/50 to-white dark:from-slate-900 dark:to-slate-800/80">
                    <CardContent className="p-3 sm:p-5">
                        <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[11px] sm:text-sm font-medium text-slate-500 dark:text-slate-400 leading-tight min-w-0 truncate">コンバージョン率 (CVR)</span>
                            <div className="p-1.5 sm:p-2 bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 rounded-lg shrink-0">
                                <TrendingUp className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                            </div>
                        </div>
                        <div className="mt-2 sm:mt-3">
                            <div className="text-xl sm:text-3xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                                {summary?.conversionRate ?? 0}
                                <span className="text-xs font-normal text-slate-500 ml-1">%</span>
                            </div>
                            <p className="text-[10px] sm:text-xs text-slate-500 mt-1 truncate">フォーム閲覧からの申込転換率</p>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* 2. タグ管理・セグメント活用パネル */}
            <Card className="border border-slate-200 dark:border-slate-800 shadow-sm">
                <CardHeader className="p-4 sm:p-6 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="min-w-0">
                            <CardTitle className="text-base font-bold flex items-center gap-2">
                                <Tag className="h-5 w-5 text-blue-600 shrink-0" aria-hidden="true" />
                                ユーザータグ管理＆ステップ配信連携
                            </CardTitle>
                            <CardDescription className="text-xs mt-1">
                                LIFFフォーム閲覧者や申込者に自動付与されたタグです。タグを選択して特定の離脱者へステップ・一括配信が可能です。
                            </CardDescription>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => fetchData(false)}
                                disabled={isRefreshing}
                                className="min-h-[40px] sm:h-8 text-xs gap-1.5 whitespace-nowrap"
                            >
                                <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
                                更新
                            </Button>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-3.5 sm:p-6 pt-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {filteredTags.map((tag) => {
                            const isViewed = tag.tagName === 'trial_form_viewed';
                            const isApplied = tag.tagName === 'trial_applied';

                            return (
                                <div
                                    key={tag.tagName}
                                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-blue-300 dark:hover:border-blue-600 transition-all flex flex-col justify-between gap-3"
                                >
                                    <div>
                                        <div className="flex items-center justify-between gap-2 mb-1.5">
                                            <Badge
                                                variant="secondary"
                                                className={`text-[11px] font-semibold ${
                                                    isViewed
                                                        ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300'
                                                        : isApplied
                                                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300'
                                                        : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                                                }`}
                                            >
                                                {tag.tagLabel}
                                            </Badge>
                                            <span className="text-xs font-mono tabular-nums font-bold text-slate-600 dark:text-slate-300 shrink-0">
                                                {tag.userCount} <span className="text-[10px] font-normal text-slate-400">人</span>
                                            </span>
                                        </div>
                                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                                            {tag.description}
                                        </p>
                                    </div>

                                    {onSelectTagForBroadcast && (
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => onSelectTagForBroadcast(tag.tagName)}
                                            className="w-full min-h-[40px] sm:h-8 text-xs text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/60 bg-blue-50/40 hover:bg-blue-50 dark:hover:bg-blue-950/50 justify-center gap-1.5 font-semibold"
                                        >
                                            <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                            このタグに配信作成
                                        </Button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </CardContent>
            </Card>

            {/* 3. アクセス・クリック履歴ログ詳細テーブル / モバイルカード */}
            <Card className="border border-slate-200 dark:border-slate-800 shadow-sm">
                <CardHeader className="p-4 sm:p-6 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="min-w-0">
                            <CardTitle className="text-base font-bold flex items-center gap-2">
                                <Clock className="h-5 w-5 text-indigo-600 shrink-0" aria-hidden="true" />
                                LIFFフォーム アクセス・クリック履歴ログ
                            </CardTitle>
                            <CardDescription className="text-xs mt-1">
                                LINE公式アカウントから体験予約フォーム（LIFF）を開いたユーザーの最新リアルタイム履歴です
                            </CardDescription>
                        </div>
                        <div className="w-full sm:w-64 shrink-0">
                            <Input
                                placeholder="LINE IDや名前で検索..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="h-10 sm:h-8 text-base sm:text-xs"
                            />
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    {/* デスクトップテーブル */}
                    <div
                        role="region"
                        tabIndex={0}
                        aria-label="LIFFアクセス履歴"
                        className="hidden md:block overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                        <table className="w-full text-left text-xs border-collapse">
                            <thead>
                                <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                                    <th className="py-2.5 px-4 font-semibold">アクセス日時</th>
                                    <th className="py-2.5 px-4 font-semibold">LINEユーザー</th>
                                    <th className="py-2.5 px-4 font-semibold">フォーム種別</th>
                                    <th className="py-2.5 px-4 font-semibold">ご紹介者様</th>
                                    <th className="py-2.5 px-4 font-semibold">ステータス</th>
                                    <th className="py-2.5 px-4 font-semibold">参照元 (UTM)</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                                {isLoading ? (
                                    <tr>
                                        <td colSpan={6} className="py-8 text-center text-slate-400">
                                            ログを読み込み中...
                                        </td>
                                    </tr>
                                ) : filteredLogs.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="py-8 text-center text-slate-400">
                                            アクセスログはまだ記録されていません。公式LINEのリッチメニューからLIFFを開くと自動記録されます。
                                        </td>
                                    </tr>
                                ) : (
                                    filteredLogs.map((log) => {
                                        const dateStr = new Date(log.created_at).toLocaleString('ja-JP', {
                                            month: 'short',
                                            day: 'numeric',
                                            hour: '2-digit',
                                            minute: '2-digit'
                                        });

                                        return (
                                            <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                                                <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                                                    {dateStr}
                                                </td>
                                                <td className="py-3 px-4">
                                                    <div className="font-medium text-slate-800 dark:text-slate-200">
                                                        {log.display_name || (log.line_user_id ? log.line_user_id.slice(0, 10) + '...' : '未認証')}
                                                    </div>
                                                    {log.line_user_id && (
                                                        <div className="text-[10px] font-mono text-slate-400">
                                                            {log.line_user_id}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="py-3 px-4">
                                                    <Badge variant="outline" className="text-[10px] font-normal">
                                                        {({
                                                            trial: '体験申込フォーム',
                                                            trial_confirm: '体験確認画面',
                                                            enroll: '入会フォーム',
                                                            swim_step: 'スイムステップ',
                                                            trio: 'TRIO',
                                                        } as Record<string, string>)[log.form_type] || log.form_type}
                                                    </Badge>
                                                </td>
                                                <td className="py-3 px-4">
                                                    {log.referrer_name ? (
                                                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded">
                                                            <Gift className="w-3 h-3 shrink-0" aria-hidden="true" />
                                                            {log.referrer_name} 様
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-400 text-[11px]">-</span>
                                                    )}
                                                </td>
                                                <td className="py-3 px-4">
                                                    {log.is_converted ? (
                                                        <Badge className="bg-emerald-600 text-white hover:bg-emerald-700 text-[10px] gap-1">
                                                            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                                            申込完了 (CV)
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="secondary" className="bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300 text-[10px] gap-1">
                                                            <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                                            閲覧・離脱
                                                        </Badge>
                                                    )}
                                                </td>
                                                <td className="py-3 px-4 text-[11px] text-slate-500">
                                                    {log.utm_source ? (
                                                        <span>{log.utm_source} {log.utm_campaign ? `(${log.utm_campaign})` : ''}</span>
                                                    ) : (
                                                        <span className="text-slate-400">LINE公式経由</span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* モバイル表示: アクセスログカードリスト */}
                    <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                        {isLoading ? (
                            <div className="py-8 px-4 text-center text-xs text-slate-400">
                                ログを読み込み中...
                            </div>
                        ) : filteredLogs.length === 0 ? (
                            <div className="py-8 px-4 text-center text-xs text-slate-400 leading-relaxed">
                                アクセスログはまだ記録されていません。公式LINEのリッチメニューからLIFFを開くと自動記録されます。
                            </div>
                        ) : (
                            filteredLogs.map((log) => {
                                const dateStr = new Date(log.created_at).toLocaleString('ja-JP', {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit'
                                });

                                return (
                                    <div key={log.id} className="p-3.5 space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            {log.is_converted ? (
                                                <Badge className="bg-emerald-600 text-white text-[10px] gap-1">
                                                    <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                                    申込完了 (CV)
                                                </Badge>
                                            ) : (
                                                <Badge variant="secondary" className="bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300 text-[10px] gap-1">
                                                    <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                                    閲覧・離脱
                                                </Badge>
                                            )}
                                            <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                                                {dateStr}
                                            </span>
                                        </div>

                                        <div className="min-w-0">
                                            <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                                                {log.display_name || (log.line_user_id ? log.line_user_id.slice(0, 12) + '...' : '未認証')}
                                            </div>
                                            {log.line_user_id && (
                                                <div className="text-[10px] font-mono text-slate-400 truncate">
                                                    {log.line_user_id}
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                            <Badge variant="outline" className="text-[10px] font-normal">
                                                {log.form_type === 'trial' ? '体験申込フォーム' : log.form_type}
                                            </Badge>
                                            {log.referrer_name && (
                                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded">
                                                    <Gift className="w-3 h-3 shrink-0" aria-hidden="true" />
                                                    {log.referrer_name} 様
                                                </span>
                                            )}
                                            <span className="text-[10px] text-slate-400">
                                                経由: {log.utm_source ? `${log.utm_source}${log.utm_campaign ? ` (${log.utm_campaign})` : ''}` : 'LINE公式'}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
