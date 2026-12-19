'use client';

import React from 'react';
import { Building2, ClipboardList, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { FormDropoffAndCorporateAnalytics } from '@/lib/site/form-dropoff-analytics';

interface FormDropoffAnalyticsCardProps {
    analytics: FormDropoffAndCorporateAnalytics | null;
}

/**
 * 管理画面（/admin/analytics）に表示する
 * 1) 体験申込フォーム（/trial）の項目別離脱ポイント・直近セッション履歴
 * 2) 法人ページ（/corporate）の業種別関心・フォーム到達ファネル
 */
export function FormDropoffAnalyticsCard({ analytics }: FormDropoffAnalyticsCardProps) {
    if (!analytics) {
        return (
            <Card className="border-slate-200">
                <CardHeader className="pb-2">
                    <CardTitle className="text-base font-bold text-slate-800 flex items-center gap-2">
                        <ClipboardList className="w-4 h-4 text-[#0E4D64]" />
                        フォーム離脱ポイント・法人業種関心分析
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-xs text-slate-500">
                        計測ログを読み込めませんでした。しばらくしてから再読み込みしてください。
                    </p>
                </CardContent>
            </Card>
        );
    }

    const { trial, corporate, periodDays } = analytics;
    const trialStartRate =
        trial.totalSessions > 0 ? Math.round((trial.startedInput / trial.totalSessions) * 100) : 0;
    const trialCompleteRate =
        trial.totalSessions > 0 ? Math.round((trial.completed / trial.totalSessions) * 100) : 0;

    return (
        <Card className="border-slate-200">
            <CardHeader className="pb-3 border-b border-slate-100">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <CardTitle className="text-base font-bold text-slate-800 flex items-center gap-2">
                        <ClipboardList className="w-4 h-4 text-[#0E4D64]" />
                        フォーム離脱ポイント・法人業種関心分析（過去{periodDays}日間）
                    </CardTitle>
                    <span className="text-[11px] text-slate-500">
                        Web匿名セッション・LINE LIFF合算（テスト・Bot除外）
                    </span>
                </div>
            </CardHeader>

            <CardContent className="pt-5 space-y-6">
                {/* 1. 体験申込フォーム（/trial）ファネル＆離脱箇所 */}
                <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-800">
                            1. 体験申込フォーム（/trial）の到達・離脱ポイント
                        </h3>
                        <span className="text-xs text-slate-500">
                            入力着手率 {trialStartRate}% ／ 完了率 {trialCompleteRate}%
                        </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        {[
                            { label: 'フォーム表示', value: trial.totalSessions, tone: 'text-slate-800' },
                            { label: '未入力離脱', value: trial.viewOnly, tone: 'text-amber-700' },
                            { label: '入力開始', value: trial.startedInput, tone: 'text-[#0E4D64]' },
                            { label: '入力エラー遭遇', value: trial.hadSubmitError, tone: 'text-rose-700' },
                            { label: '確認画面到達', value: trial.reachedConfirm, tone: 'text-[#0E4D64]' },
                            { label: '申込完了', value: trial.completed, tone: 'text-emerald-700' },
                        ].map((metric) => (
                            <div
                                key={metric.label}
                                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-0.5"
                            >
                                <p className="text-[11px] text-slate-500">{metric.label}</p>
                                <p className={`text-lg font-bold tabular-nums ${metric.tone}`}>
                                    {metric.value}
                                    <span className="text-xs font-normal text-slate-400 ml-0.5">件</span>
                                </p>
                            </div>
                        ))}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {/* 最終停止ステップ内訳 */}
                        <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                            <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                                未完了セッションの最終停止ポイント
                            </p>
                            {trial.stopPointCounts.length === 0 ? (
                                <p className="text-xs text-slate-400">該当データがありません。</p>
                            ) : (
                                <ul className="space-y-1.5">
                                    {trial.stopPointCounts.slice(0, 8).map((item) => (
                                        <li
                                            key={item.step}
                                            className="flex items-center justify-between text-xs gap-2 py-1 border-b border-slate-100 last:border-b-0"
                                        >
                                            <span className="text-slate-700 truncate">{item.label}</span>
                                            <span className="font-bold tabular-nums text-slate-900 shrink-0">
                                                {item.count}件
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        {/* 項目別フォーカス回数＆エラー遭遇項目 */}
                        <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                            <div className="space-y-2">
                                <p className="text-xs font-bold text-slate-700">
                                    入力欄ごとの着手セッション数
                                </p>
                                {trial.fieldFocusCounts.length === 0 ? (
                                    <p className="text-xs text-slate-400">入力フォーカス履歴がまだありません。</p>
                                ) : (
                                    <ul className="space-y-1.5">
                                        {trial.fieldFocusCounts.map((item) => (
                                            <li
                                                key={item.field}
                                                className="flex items-center justify-between text-xs gap-2 py-1 border-b border-slate-100 last:border-b-0"
                                            >
                                                <span className="text-slate-700">{item.label}</span>
                                                <span className="font-bold tabular-nums text-[#0E4D64] shrink-0">
                                                    {item.count}件
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>

                            {trial.errorFieldCounts.length > 0 && (
                                <div className="pt-2.5 border-t border-slate-100 space-y-1.5">
                                    <p className="text-xs font-bold text-rose-700">
                                        入力エラー（submit_error）が多い項目
                                    </p>
                                    <ul className="space-y-1">
                                        {trial.errorFieldCounts.map((item) => (
                                            <li
                                                key={item.field}
                                                className="flex items-center justify-between text-xs gap-2 py-0.5"
                                            >
                                                <span className="text-slate-700">{item.label}</span>
                                                <span className="font-bold tabular-nums text-rose-700 shrink-0">
                                                    {item.count}回
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* 直近セッション履歴 */}
                    {trial.recentSessions.length > 0 && (
                        <div className="rounded-xl border border-slate-200 overflow-hidden">
                            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                                直近の `/trial` アクセス・進捗履歴（最新12件）
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs text-left">
                                    <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
                                        <tr>
                                            <th className="py-2 px-3 whitespace-nowrap">日時</th>
                                            <th className="py-2 px-3 whitespace-nowrap">端末 / 経路</th>
                                            <th className="py-2 px-3 whitespace-nowrap">流入URL</th>
                                            <th className="py-2 px-3">進捗ステップ</th>
                                            <th className="py-2 px-3 whitespace-nowrap">結果</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {trial.recentSessions.map((row, idx) => (
                                            <tr key={`${row.atIso}-${idx}`} className="hover:bg-slate-50/50">
                                                <td className="py-2 px-3 whitespace-nowrap tabular-nums text-slate-600">
                                                    {new Date(row.atIso).toLocaleString('ja-JP', {
                                                        timeZone: 'Asia/Tokyo',
                                                        month: '2-digit',
                                                        day: '2-digit',
                                                        hour: '2-digit',
                                                        minute: '2-digit',
                                                    })}
                                                </td>
                                                <td className="py-2 px-3 whitespace-nowrap text-slate-700">
                                                    {row.device} / {row.channel}
                                                </td>
                                                <td className="py-2 px-3 max-w-[200px] truncate text-slate-500">
                                                    {row.urlPath}
                                                </td>
                                                <td className="py-2 px-3 text-slate-600">
                                                    {row.flow.join(' → ')}
                                                </td>
                                                <td className="py-2 px-3 whitespace-nowrap">
                                                    {row.completed ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">
                                                            <CheckCircle2 className="w-3 h-3" />
                                                            完了
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                                            {row.lastStep}
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>

                {/* 2. 法人ページ（/corporate）業種別関心＆フォームファネル */}
                <div className="pt-5 border-t border-slate-200 space-y-4">
                    <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-[#0E4D64]" />
                        2. 法人ページ（/corporate）の業種別関心・フォーム進捗
                    </h3>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                        {[
                            { label: '法人ページ到達', value: corporate.pageViews },
                            { label: 'フォーム表示', value: corporate.formViews },
                            { label: 'フォーム入力開始', value: corporate.formStarts },
                            { label: '送信エラー', value: corporate.submitErrors },
                            { label: '問い合わせ完了', value: corporate.completed },
                        ].map((m) => (
                            <div
                                key={m.label}
                                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-0.5"
                            >
                                <p className="text-[11px] text-slate-500">{m.label}</p>
                                <p className="text-lg font-bold tabular-nums text-slate-800">
                                    {m.value}
                                    <span className="text-xs font-normal text-slate-400 ml-0.5">件</span>
                                </p>
                            </div>
                        ))}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                            <p className="text-xs font-bold text-slate-700">
                                選択された法人・施設種別（関心度）
                            </p>
                            {corporate.segmentCounts.length === 0 ? (
                                <p className="text-xs text-slate-400">
                                    まだ種別タブの選択履歴がありません（公開後に自動蓄積されます）。
                                </p>
                            ) : (
                                <ul className="space-y-1.5">
                                    {corporate.segmentCounts.map((item) => (
                                        <li
                                            key={item.segmentId}
                                            className="flex items-center justify-between text-xs gap-2 py-1 border-b border-slate-100 last:border-b-0"
                                        >
                                            <span className="text-slate-700">{item.label}</span>
                                            <span className="font-bold tabular-nums text-[#0E4D64]">
                                                {item.count}件
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                            <p className="text-xs font-bold text-slate-700">
                                お問い合わせフォーム誘導ボタンのクリック内訳
                            </p>
                            {corporate.contactJumpCounts.length === 0 ? (
                                <p className="text-xs text-slate-400">
                                    まだ誘導ボタンのクリック履歴がありません。
                                </p>
                            ) : (
                                <ul className="space-y-1.5">
                                    {corporate.contactJumpCounts.map((item) => (
                                        <li
                                            key={item.segmentId}
                                            className="flex items-center justify-between text-xs gap-2 py-1 border-b border-slate-100 last:border-b-0"
                                        >
                                            <span className="text-slate-700">{item.label}</span>
                                            <span className="font-bold tabular-nums text-slate-900">
                                                {item.count}件
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
