'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    AlertCircle,
    Bell,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Loader2,
    Save,
    Send,
    ShieldCheck,
    Trash2,
} from 'lucide-react';
import type { SeoWeeklyChatConfigPublicSummary } from '@/lib/kgi-config';
import {
    deleteSeoWeeklyReportChatConfig,
    saveSeoWeeklyReportChatConfig,
    sendTestSeoWeeklyReportChat,
} from '@/actions/seo-weekly-report';

interface SeoWeeklyChatSettingsCardProps {
    initialSummary: SeoWeeklyChatConfigPublicSummary;
}

/**
 * オーナー専用 Google Chat 週次SEO・KGIレポート通知設定カード（/admin/analytics用）
 */
export function SeoWeeklyChatSettingsCard({
    initialSummary,
}: SeoWeeklyChatSettingsCardProps) {
    const router = useRouter();
    const [summary, setSummary] = useState<SeoWeeklyChatConfigPublicSummary>(initialSummary);
    const [spaceLabel, setSpaceLabel] = useState<string>(
        initialSummary.spaceLabel || 'オーナー専用 経営・SEOレポート'
    );
    const [webhookUrl, setWebhookUrl] = useState<string>('');
    const [enabled, setEnabled] = useState<boolean>(
        initialSummary.configured ? initialSummary.enabled : true
    );
    const [showGuide, setShowGuide] = useState<boolean>(!initialSummary.configured);
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [isTesting, setIsTesting] = useState<boolean>(false);
    const [isDeleting, setIsDeleting] = useState<boolean>(false);
    const [feedback, setFeedback] = useState<{
        type: 'success' | 'error';
        text: string;
    } | null>(null);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        setFeedback(null);

        try {
            const res = await saveSeoWeeklyReportChatConfig({
                webhookUrl,
                spaceLabel,
                enabled,
            });

            if (res.success && res.summary) {
                setSummary(res.summary);
                setWebhookUrl('');
                setFeedback({
                    type: 'success',
                    text: 'オーナー専用 Google Chat 通知設定を保存しました。続けて「テスト送信」で着信を確認できます。',
                });
                router.refresh();
            } else {
                setFeedback({
                    type: 'error',
                    text: res.error || '設定の保存に失敗しました。',
                });
            }
        } catch {
            setFeedback({
                type: 'error',
                text: '通信エラーが発生しました。時間をおいて再度お試しください。',
            });
        } finally {
            setIsSaving(false);
        }
    };

    const handleTestSend = async () => {
        setIsTesting(true);
        setFeedback(null);

        try {
            const res = await sendTestSeoWeeklyReportChat();
            if (res.success) {
                setFeedback({
                    type: 'success',
                    text: `「${res.spaceLabel || summary.spaceLabel}」へテストレポートを送信しました。Google Chat をご確認ください。`,
                });
            } else {
                setFeedback({
                    type: 'error',
                    text: res.error || 'テスト送信に失敗しました。',
                });
            }
        } catch {
            setFeedback({
                type: 'error',
                text: 'テスト送信中に通信エラーが発生しました。',
            });
        } finally {
            setIsTesting(false);
        }
    };

    const handleDelete = async () => {
        setIsDeleting(true);
        setFeedback(null);

        try {
            const res = await deleteSeoWeeklyReportChatConfig();
            if (res.success && res.summary) {
                setSummary(res.summary);
                setWebhookUrl('');
                setEnabled(true);
                setFeedback({
                    type: 'success',
                    text: 'DB上のオーナー専用 Google Chat 連携設定を解除しました。',
                });
                router.refresh();
            } else {
                setFeedback({
                    type: 'error',
                    text: res.error || '設定解除に失敗しました。',
                });
            }
        } catch {
            setFeedback({
                type: 'error',
                text: '設定解除中に通信エラーが発生しました。',
            });
        } finally {
            setIsDeleting(false);
        }
    };

    const statusBadge = summary.configured
        ? summary.enabled
            ? {
                  label: '連携済み・自動送信ON',
                  className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
              }
            : {
                  label: '設定済み・停止中',
                  className: 'bg-slate-100 text-slate-700 border-slate-300',
              }
        : {
              label: '未連携（通知停止中）',
              className: 'bg-amber-50 text-amber-800 border-amber-200',
          };

    return (
        <Card className="bg-white border-slate-200 shadow-sm">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div className="space-y-1">
                    <CardTitle className="flex items-center gap-2 text-base sm:text-lg text-slate-900">
                        <Bell className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                        <span>オーナー専用 Google Chat 週次通知設定</span>
                    </CardTitle>
                    <p className="text-xs text-slate-500">
                        毎週月曜 05:00 JST の自動分析完了時に、2027年7月KGI進捗（月商220万・年所得1,000万超）・SEO指標・優先アクションを送信します。
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${statusBadge.className}`}
                    >
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>{statusBadge.label}</span>
                    </span>
                    {summary.source !== 'none' && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                            {summary.source === 'db' ? '管理画面設定' : '環境変数設定'}
                        </span>
                    )}
                </div>
            </CardHeader>

            <CardContent className="pt-5 space-y-5">
                <div className="rounded-xl border border-cyan-100 bg-cyan-50/40 p-3.5 text-xs text-slate-700 leading-relaxed">
                    誤送信防止のため、既存の業務スペース（案件通知スペース・公式ラインチャットグループ等）には一切送信しません。必ずオーナー様のみが閲覧する専用スペースのWebhookを登録してください。
                </div>

                {summary.maskedTarget && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div>
                            <p className="text-slate-500 font-medium">現在の送信先（秘匿表示）</p>
                            <p className="font-mono text-slate-800 mt-0.5 break-all">
                                {summary.maskedTarget}
                            </p>
                        </div>
                        {summary.updatedAt && (
                            <span className="text-[11px] text-slate-500 whitespace-nowrap">
                                更新: {new Date(summary.updatedAt).toLocaleString('ja-JP')}
                            </span>
                        )}
                    </div>
                )}

                <form onSubmit={handleSave} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <label
                                htmlFor="seo-chat-space-label"
                                className="text-xs font-semibold text-slate-700 block"
                            >
                                スペース名メモ（識別用）
                            </label>
                            <Input
                                id="seo-chat-space-label"
                                type="text"
                                value={spaceLabel}
                                onChange={(e) => setSpaceLabel(e.target.value)}
                                placeholder="例: オーナー専用 経営・SEOレポート"
                                className="h-9 text-sm"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label
                                htmlFor="seo-chat-webhook-url"
                                className="text-xs font-semibold text-slate-700 block"
                            >
                                Google Chat Webhook URL
                            </label>
                            <Input
                                id="seo-chat-webhook-url"
                                type="password"
                                value={webhookUrl}
                                onChange={(e) => setWebhookUrl(e.target.value)}
                                placeholder={
                                    summary.configured
                                        ? '設定済み（変更する場合のみ新しいURLを入力）'
                                        : 'https://chat.googleapis.com/v1/spaces/...'
                                }
                                className="h-9 text-sm font-mono"
                            />
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={enabled}
                                onChange={(e) => setEnabled(e.target.checked)}
                                className="h-4 w-4 rounded border-slate-300 text-[#0E4D64] focus:ring-[#0E4D64]"
                            />
                            <span>毎週月曜 05:00 の週次レポート自動通知を有効にする</span>
                        </label>

                        <div className="flex flex-wrap items-center gap-2">
                            {summary.source === 'db' && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={isDeleting || isSaving || isTesting}
                                    onClick={handleDelete}
                                    className="h-9 text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
                                >
                                    {isDeleting ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                                    ) : (
                                        <Trash2 className="w-3.5 h-3.5 mr-1" />
                                    )}
                                    <span>設定解除</span>
                                </Button>
                            )}

                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={!summary.configured || !summary.enabled || isTesting || isSaving}
                                onClick={handleTestSend}
                                className="h-9 text-xs font-semibold"
                            >
                                {isTesting ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                                ) : (
                                    <Send className="w-3.5 h-3.5 mr-1.5" />
                                )}
                                <span>テスト送信</span>
                            </Button>

                            <Button
                                type="submit"
                                size="sm"
                                disabled={isSaving || isTesting}
                                className="h-9 text-xs font-semibold bg-[#0E4D64] hover:bg-[#093647] text-white"
                            >
                                {isSaving ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                                ) : (
                                    <Save className="w-3.5 h-3.5 mr-1.5" />
                                )}
                                <span>設定を保存</span>
                            </Button>
                        </div>
                    </div>
                </form>

                {feedback && (
                    <div
                        className={`p-3.5 rounded-xl flex items-start gap-2.5 border text-xs ${
                            feedback.type === 'success'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : 'bg-rose-50 border-rose-200 text-rose-800'
                        }`}
                    >
                        {feedback.type === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        )}
                        <span className="leading-relaxed">{feedback.text}</span>
                    </div>
                )}

                <div className="border-t border-slate-100 pt-3">
                    <button
                        type="button"
                        onClick={() => setShowGuide((v) => !v)}
                        className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors"
                    >
                        {showGuide ? (
                            <ChevronUp className="w-4 h-4" />
                        ) : (
                            <ChevronDown className="w-4 h-4" />
                        )}
                        <span>オーナー専用スペースの Webhook URL 取得手順（3ステップ）</span>
                    </button>

                    {showGuide && (
                        <ol className="mt-2.5 space-y-1.5 text-xs text-slate-600 list-decimal list-inside bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                            <li>
                                Google Chat で「スペースを作成」からオーナー様のみの専用スペース（例：経営・SEOレポート）を作成します。
                            </li>
                            <li>
                                作成したスペース上部のスペース名をクリックし、「アプリと統合」→「Webhook を追加」を選択します。
                            </li>
                            <li>
                                表示された URL（https://chat.googleapis.com/v1/spaces/...）をコピーし、上の入力欄に貼り付けて「設定を保存」→「テスト送信」を押してください。
                            </li>
                        </ol>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
