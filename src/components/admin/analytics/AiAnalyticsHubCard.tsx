'use client';

import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import {
  formatAiAnalyticsMarkdown,
  type AiAnalyticsHubPayload,
} from '@/lib/analytics/ai-analytics-hub-shared';
import {
  Bot,
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Sparkles,
  TrendingUp,
  UserCheck,
  BarChart3,
} from 'lucide-react';

interface AiAnalyticsHubCardProps {
  initialPayload: AiAnalyticsHubPayload;
}

type HubTab = 'summary' | 'traffic' | 'member' | 'api';
const PERIOD_OPTIONS = [7, 30, 90] as const;

function formatYen(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '未取得';
  return `¥${Math.round(value).toLocaleString()}`;
}

function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return '-';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

/**
 * 管理画面（/admin/analytics）用：
 * 全計測データの1ページ統合ビュー ＆ AI分析用エクスポート・APIハブカード
 */
export function AiAnalyticsHubCard({ initialPayload }: AiAnalyticsHubCardProps) {
  const [payload, setPayload] = useState<AiAnalyticsHubPayload>(initialPayload);
  const [selectedDays, setSelectedDays] = useState<number>(initialPayload.period_days || 30);
  const [isLoadingPeriod, setIsLoadingPeriod] = useState(false);
  const [activeTab, setActiveTab] = useState<HubTab>('summary');
  const [copiedType, setCopiedType] = useState<'md' | 'json' | 'endpoint' | null>(null);

  const handlePeriodChange = async (days: number) => {
    if (days === selectedDays && payload.period_days === days) return;
    setSelectedDays(days);
    setIsLoadingPeriod(true);
    try {
      const res = await fetch(`/api/analytics/ai-hub?days=${days}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data && data.schema_version) {
        setPayload(data as AiAnalyticsHubPayload);
        toast.success(`直近 ${days} 日間の統合データに更新しました`);
      }
    } catch {
      toast.error('期間データの再取得に失敗しました');
    } finally {
      setIsLoadingPeriod(false);
    }
  };

  const handleCopy = async (type: 'md' | 'json' | 'endpoint') => {
    try {
      let text = '';
      if (type === 'md') {
        text = formatAiAnalyticsMarkdown(payload);
      } else if (type === 'json') {
        text = JSON.stringify(payload, null, 2);
      } else {
        const origin =
          typeof window !== 'undefined' ? window.location.origin : 'https://manager.swim-partners.com';
        text = `${origin}/api/analytics/ai-hub?days=${selectedDays}&format=markdown`;
      }

      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);

      if (type === 'md') {
        toast.success('AI分析用プロンプト＋Markdownをコピーしました');
      } else if (type === 'json') {
        toast.success('統合JSONデータをコピーしました');
      } else {
        toast.success('AI向けAPIエンドポイントURLをコピーしました');
      }
    } catch {
      toast.error('クリップボードへのコピーに失敗しました');
    }
  };

  const s = payload.executive_summary;
  const tc = payload.traffic_channels;
  const ads = payload.google_ads;
  const health = payload.tracking_health;

  return (
    <Card className="bg-white border-slate-200 shadow-sm overflow-hidden">
      <CardHeader className="pb-4 border-b border-slate-100 bg-gradient-to-r from-slate-50/80 via-white to-sky-50/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg text-slate-900">
              <Bot className="w-5 h-5 text-[#0E4D64] shrink-0" aria-hidden="true" />
              <span>統合アナリティクス ＆ AI分析ハブ</span>
            </CardTitle>
            <p className="text-xs text-slate-500 leading-relaxed">
              GA4・GTM・Google広告・Search Console・フォーム離脱・会員ページ・売上LTVを1つに統合。PII（個人情報）を含まずそのままAIへ渡せます。
            </p>
          </div>

          {/* 期間切替 */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit shrink-0">
            {PERIOD_OPTIONS.map((days) => (
              <button
                key={days}
                type="button"
                disabled={isLoadingPeriod}
                onClick={() => handlePeriodChange(days)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                  selectedDays === days
                    ? 'bg-white text-[#0E4D64] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {days}日間
              </button>
            ))}
            {isLoadingPeriod && (
              <Loader2 className="w-4 h-4 animate-spin text-[#0E4D64] mx-1.5 shrink-0" />
            )}
          </div>
        </div>

        {/* AI連携アクションバー */}
        <div className="mt-4 grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2">
          <Button
            type="button"
            onClick={() => handleCopy('md')}
            className="w-full sm:w-auto px-4 py-2 text-xs font-bold bg-[#0E4D64] hover:bg-[#0b3d50] text-white whitespace-nowrap inline-flex items-center justify-center gap-1.5"
          >
            {copiedType === 'md' ? (
              <Check className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>AI分析用Markdownをコピー</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={() => handleCopy('json')}
            className="w-full sm:w-auto px-4 py-2 text-xs font-semibold border-slate-200 whitespace-nowrap inline-flex items-center justify-center gap-1.5"
          >
            {copiedType === 'json' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            ) : (
              <Copy className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>統合JSONをコピー</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            asChild
            className="w-full sm:w-auto px-3.5 py-2 text-xs font-medium border-slate-200 whitespace-nowrap"
          >
            <a href={`/api/analytics/ai-hub?days=${selectedDays}&format=markdown&download=1`}>
              <Download className="w-3.5 h-3.5 mr-1.5 shrink-0" />
              <span>Markdown保存</span>
            </a>
          </Button>

          <Button
            type="button"
            variant="outline"
            asChild
            className="w-full sm:w-auto px-3.5 py-2 text-xs font-medium border-slate-200 whitespace-nowrap"
          >
            <a href={`/api/analytics/ai-hub?days=${selectedDays}&format=json&download=1`}>
              <Download className="w-3.5 h-3.5 mr-1.5 shrink-0" />
              <span>JSON保存</span>
            </a>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="pt-5 space-y-5">
        {/* サブタブ */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-100">
          {[
            { id: 'summary' as const, label: '全体サマリー', icon: BarChart3 },
            { id: 'traffic' as const, label: '流入＆Google広告', icon: TrendingUp },
            { id: 'member' as const, label: `会員ページ (${payload.member_pages.total_pageviews}PV)`, icon: UserCheck },
            { id: 'api' as const, label: 'AI接続API＆外部リンク', icon: Bot },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#0E4D64]/10 text-[#0E4D64]'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* タブ1: 全体サマリー */}
        {activeTab === 'summary' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                <div className="text-[11px] text-slate-500 font-medium">公開セッション / PV</div>
                <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
                  {s.total_sessions.toLocaleString()} / {s.total_pageviews.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                <div className="text-[11px] text-slate-500 font-medium">会員ページ PV</div>
                <div className="text-lg font-bold text-[#0E4D64] mt-1 tabular-nums">
                  {s.member_pageviews.toLocaleString()} PV
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                <div className="text-[11px] text-slate-500 font-medium">体験申込 / 総合CVR</div>
                <div className="text-lg font-bold text-emerald-700 mt-1 tabular-nums">
                  {s.total_trial_applications}件 / {s.overall_total_cvr_percent}%
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                <div className="text-[11px] text-slate-500 font-medium">Google広告費 / CPA</div>
                <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
                  {formatYen(s.google_ads_cost_jpy)} / {formatYen(s.google_ads_cpa_jpy)}
                </div>
              </div>
            </div>

            {/* 自動抽出インサイト */}
            {payload.priority_insights.length > 0 && (
              <div className="rounded-xl border border-sky-200/80 bg-sky-50/40 p-4 space-y-2">
                <div className="text-xs font-bold text-[#0E4D64] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>自動抽出された重要ポイント（直近 {payload.period_days} 日間）</span>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                  {payload.priority_insights.map((insight, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-[#0E4D64] font-bold">•</span>
                      <span>{insight}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* 計測基盤ステータスバッジ */}
            {health && (
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span
                  className={`px-2.5 py-1 rounded-full font-semibold border ${
                    health.gtm_configured
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  GTM: {health.gtm_configured ? health.gtm_id_preview : '未設定'}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-full font-semibold border ${
                    health.ga4_data_api_connected
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  GA4 API: {health.ga4_data_api_connected ? '接続済' : '未接続'}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-full font-semibold border ${
                    health.gsc_api_connected
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  Search Console: {health.gsc_api_connected ? '接続済' : '未接続'}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-full font-semibold border ${
                    health.google_ads_configured
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  Google広告タグ: {health.google_ads_configured ? '稼働中' : '未設定'}
                </span>
              </div>
            )}
          </div>
        )}

        {/* タブ2: 流入＆Google広告 */}
        {activeTab === 'traffic' && (
          <div className="space-y-4">
            {tc ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: '自然検索 (SEO)', data: tc.organic_search },
                  { label: 'AI検索 (ChatGPT等)', data: tc.ai_search },
                  { label: 'Googleマップ', data: tc.maps },
                  { label: 'SNS', data: tc.sns },
                ].map((ch) => (
                  <div key={ch.label} className="rounded-xl border border-slate-200 p-3.5">
                    <div className="text-[11px] text-slate-500">{ch.label}</div>
                    <div className="text-base font-bold text-slate-900 mt-1 tabular-nums">
                      {ch.data.count.toLocaleString()}回{' '}
                      <span className="text-xs font-medium text-slate-500">({ch.data.share})</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                GA4 チャネルデータはまだ取得されていません。
              </div>
            )}

            {ads && ads.linked ? (
              <div className="space-y-3">
                <div className="text-xs font-bold text-slate-800">
                  Google広告パフォーマンス（費用 {formatYen(ads.total_cost_jpy)} / クリック {ads.total_clicks} / CV {ads.total_conversions} / CPA {formatYen(ads.average_cpa_jpy)}）
                </div>
                {ads.top_campaigns.length > 0 && (
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-3 font-semibold">キャンペーン</th>
                          <th className="py-2 px-3 font-semibold text-right">費用</th>
                          <th className="py-2 px-3 font-semibold text-right">クリック</th>
                          <th className="py-2 px-3 font-semibold text-right">CV</th>
                          <th className="py-2 px-3 font-semibold text-right">CPA</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {ads.top_campaigns.slice(0, 6).map((c) => (
                          <tr key={c.campaignName}>
                            <td className="py-2 px-3 font-medium text-slate-900">{c.campaignName}</td>
                            <td className="py-2 px-3 text-right tabular-nums">{formatYen(c.adCost)}</td>
                            <td className="py-2 px-3 text-right tabular-nums">{c.adClicks}</td>
                            <td className="py-2 px-3 text-right tabular-nums">{c.conversions}</td>
                            <td className="py-2 px-3 text-right tabular-nums">{formatYen(c.cpa)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                Google広告（GA4リンク）の過去データはまだありません。
              </div>
            )}
          </div>
        )}

        {/* タブ3: 会員ページ利用状況 */}
        {activeTab === 'member' && (
          <div className="space-y-3">
            <div className="text-xs text-slate-600">
              会員マイページ（<code>/member/*</code>・<code>/withdraw</code>）は公開集客CVRの分母を歪めないよう別枠で集計しています。
            </div>
            {payload.member_pages.pages.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">ページ</th>
                      <th className="py-2.5 px-3 font-semibold text-right">セッション</th>
                      <th className="py-2.5 px-3 font-semibold text-right">PV</th>
                      <th className="py-2.5 px-3 font-semibold text-right">平均滞在</th>
                      <th className="py-2.5 px-3 font-semibold text-right">エンゲージメント率</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payload.member_pages.pages.map((mp) => (
                      <tr key={mp.page_path}>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{mp.page_label}</div>
                          <div className="text-[11px] text-slate-400 font-mono">{mp.page_path}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{mp.sessions}</td>
                        <td className="py-2.5 px-3 text-right font-semibold tabular-nums">{mp.pageviews}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{formatDuration(mp.avg_duration_sec)}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{mp.engagement_rate_percent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                会員マイページの GA4 データはまだ蓄積前です（GTM `GTM-NS4WBD7K` 稼働後、数時間〜24時間で反映されます）。
              </div>
            )}
          </div>
        )}

        {/* タブ4: AI接続API ＆ 外部リンク */}
        {activeTab === 'api' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-900">
                  AI エージェント直結エンドポイント（PII非含有・Markdown / JSON対応）
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleCopy('endpoint')}
                  className="text-xs whitespace-nowrap w-fit"
                >
                  {copiedType === 'endpoint' ? (
                    <Check className="w-3.5 h-3.5 mr-1 text-emerald-600 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 mr-1 shrink-0" />
                  )}
                  <span>URLコピー</span>
                </Button>
              </div>
              <pre className="text-[11px] bg-slate-900 text-slate-100 p-3 rounded-lg overflow-x-auto">
{`GET /api/analytics/ai-hub?days=${selectedDays}&format=markdown
GET /api/analytics/ai-hub?days=${selectedDays}&format=json
Authorization: Bearer <CRON_SECRET>`}
              </pre>
              <p className="text-[11px] text-slate-500">
                ※ 外部 AI エージェント（Muse / 秘書うみ 等）は上記エンドポイントに <code>CRON_SECRET</code> を付与するだけで、全媒体・全ページの最新データを一括取得して分析できます。
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <a
                href="https://analytics.google.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-[#0E4D64] text-xs font-semibold text-slate-700 transition-colors"
              >
                <span>Google Analytics 4 (GA4)</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              </a>
              <a
                href="https://clarity.microsoft.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-[#0E4D64] text-xs font-semibold text-slate-700 transition-colors"
              >
                <span>Microsoft Clarity（ヒートマップ）</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              </a>
              <a
                href="https://tagmanager.google.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-[#0E4D64] text-xs font-semibold text-slate-700 transition-colors"
              >
                <span>Google Tag Manager</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              </a>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
