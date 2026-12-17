'use client';

import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type {
  AreaExpansionAction,
  BusinessExpansionAnalytics,
  PagePerformanceStatus,
  WeeklyBusinessExpansionSnapshot,
} from '@/lib/site/business-expansion-analytics';
import type { PageCategory } from '@/lib/site/engagement-tracking';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Compass,
  Globe,
  MapPin,
  MousePointerClick,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

interface BusinessExpansionAnalyticsCardProps {
  analytics: BusinessExpansionAnalytics | null;
  latestSnapshot?: WeeklyBusinessExpansionSnapshot | null;
  historyCount?: number;
}

type ActiveTab = 'pages' | 'areas' | 'health';
type PageFilter = 'all' | 'area_lp' | 'article' | 'main';

function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return '-';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

function getPageStatusBadge(status: PagePerformanceStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'high_performer':
      return {
        label: '好調・高CVR',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'needs_cvr_fix':
      return {
        label: '要CVR改善',
        className: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'needs_traffic':
      return {
        label: '集客強化で伸びる',
        className: 'bg-sky-50 text-sky-700 border-sky-200',
      };
    case 'low_volume':
    default:
      return {
        label: 'データ蓄積中',
        className: 'bg-slate-50 text-slate-600 border-slate-200',
      };
  }
}

function getAreaActionBadge(action: AreaExpansionAction): {
  label: string;
  className: string;
} {
  switch (action) {
    case 'create_new_area_lp':
      return {
        label: '専用LP新規作成を推奨',
        className: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      };
    case 'recruit_coaches':
      return {
        label: 'コーチ採用＋LP整備',
        className: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    case 'optimize_lp_cvr':
      return {
        label: 'LP導線・CVR改善',
        className: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'scale_acquisition':
      return {
        label: '広告・記事で拡大可',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'monitor':
    default:
      return {
        label: '経過観察',
        className: 'bg-slate-50 text-slate-600 border-slate-200',
      };
  }
}

function formatDiff(diff: number, suffix = ''): string {
  if (diff === 0) return `±0${suffix}`;
  const sign = diff > 0 ? '+' : '';
  return `${sign}${diff}${suffix}`;
}

function matchesPageFilter(category: PageCategory, filter: PageFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'area_lp') return category === 'area_lp' || category === 'adult_lp';
  if (filter === 'article') return category === 'article';
  return category !== 'area_lp' && category !== 'adult_lp' && category !== 'article';
}

/**
 * 管理画面（/admin/analytics）用：
 * サイト・ページ別のアクセス×申込CVR分析、事業拡大向け有望エリア発掘、計測タグ稼働チェックカード
 */
export function BusinessExpansionAnalyticsCard({
  analytics,
  latestSnapshot = null,
  historyCount = 0,
}: BusinessExpansionAnalyticsCardProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('pages');
  const [pageFilter, setPageFilter] = useState<PageFilter>('all');

  const filteredPages = useMemo(() => {
    if (!analytics) return [];
    return analytics.pages.filter((p) => matchesPageFilter(p.category, pageFilter));
  }, [analytics, pageFilter]);

  if (!analytics) {
    return (
      <Card className="bg-white border-slate-200 shadow-sm">
        <CardHeader className="pb-4 border-b border-slate-100">
          <CardTitle className="flex items-center gap-2 text-base sm:text-lg text-slate-900">
            <Compass className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
            <span>サイト別CVR・有望エリア発掘（事業拡大データ）</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
            現在、事業拡大分析データの取得に失敗しました。しばらく待ってから再読み込みしてください。
          </div>
        </CardContent>
      </Card>
    );
  }

  const { site_summary, untapped_opportunities, existing_area_performance, tracking_health } =
    analytics;

  const healthItems = [
    {
      name: 'Google Tag Manager（GTM）',
      ok: tracking_health.gtm_configured,
      detail: tracking_health.gtm_configured
        ? `コンテナID: ${tracking_health.gtm_id_preview}（公開サイト・LP・申込フォーム・会員マイページへ配信中）`
        : 'NEXT_PUBLIC_GTM_ID が未設定です',
    },
    {
      name: 'GA4 フロント計測タグ（gtag.js）',
      ok: tracking_health.ga4_configured || tracking_health.gtm_configured,
      detail: tracking_health.gtm_configured
        ? 'GTM 経由で GA4 を配信中（直接 gtag 二重計測は自動抑止）'
        : tracking_health.ga4_id_preview
          ? `測定ID: ${tracking_health.ga4_id_preview}（公開サイト・体験・入会・スイムステップ全設置）`
          : 'NEXT_PUBLIC_GA_MEASUREMENT_ID が未設定です',
    },
    {
      name: 'Google 広告コンバージョンタグ ＆ LINEクリック計測',
      ok: tracking_health.google_ads_configured,
      detail: tracking_health.google_ads_line_label_configured
        ? 'Google広告IDおよびLINEクリックCVラベルが有効です'
        : 'Google広告IDは設定済み（LINE個別CVラベルは環境変数次第で有効化）',
    },
    {
      name: 'Microsoft Clarity（ヒートマップ・操作録画）',
      ok: tracking_health.clarity_configured,
      detail: tracking_health.clarity_configured
        ? '公開サイト・全申込フォームでヒートマップ／操作録画を取得中'
        : tracking_health.gtm_configured
          ? 'GTM 経由で Clarity を配信中（直接タグ環境変数は不要。直接読込したい場合のみ NEXT_PUBLIC_CLARITY_PROJECT_ID を設定）'
          : 'NEXT_PUBLIC_CLARITY_PROJECT_ID をVercelへ設定すると即時稼働します（コード設置済み）',
    },
    {
      name: '公開サイト行動計測（スクロール深度・CTA・FAQ）',
      ok: tracking_health.site_engagement_events_enabled,
      detail: 'scroll_depth（25/50/75/90%）・cta_click・faq_toggle を自動送信',
    },
    {
      name: 'GA4 Measurement Protocol（サーバー側CV送信）',
      ok: tracking_health.ga4_mp_configured,
      detail: tracking_health.ga4_mp_configured
        ? 'reserve_complete / cta_line_click / inquiry_submit をclient_id付きで送信中'
        : 'GA4_MEASUREMENT_ID または GA4_API_SECRET が未設定です',
    },
    {
      name: 'フォーム離脱・項目別ボトルネック計測',
      ok: tracking_health.form_dropoff_tracking_enabled,
      detail: '体験・入会・スイムステップ・トリオの閲覧／離脱／入力エラーをSupabaseへ記録中',
    },
    {
      name: 'GA4 Data API（管理画面への実測アクセス自動連携）',
      ok: tracking_health.ga4_data_api_connected,
      detail: tracking_health.ga4_data_api_connected
        ? 'ページ別・市区町村別（最大250件）の過去30日データをリアルタイム取得中'
        : 'GA4_PROPERTY_ID / GOOGLE_SERVICE_ACCOUNT_KEY の接続を確認してください',
    },
    {
      name: 'Google Search Console API（検索クエリ連携）',
      ok: tracking_health.gsc_api_connected,
      detail: tracking_health.gsc_api_connected
        ? '地域別検索キーワード・表示回数・平均順位（最大500行）を取得中'
        : 'SEARCH_CONSOLE_SITE_URL / GOOGLE_SERVICE_ACCOUNT_KEY の接続を確認してください',
    },
  ];

  return (
    <Card className="bg-white border-slate-200 shadow-sm overflow-hidden">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="min-w-0 flex-1 space-y-1">
          <CardTitle className="flex items-center gap-2 text-base sm:text-lg text-slate-900">
            <Compass className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
            <span>サイト別CVR・有望エリア発掘（事業拡大データ）</span>
          </CardTitle>
          <p className="text-xs text-slate-500">
            直近{analytics.period_days}日間のページ別アクセス・申込数と、未開拓地域の需要シグナル（GA4 × Search Console × CRM）を統合分析します。
          </p>
        </div>

        {/* タブ切替（スマホでも横スクロールで1行収まり） */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('pages')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
              activeTab === 'pages'
                ? 'bg-[#0E4D64] text-white border-[#0E4D64]'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span>ページ別 アクセス×申込</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('areas')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
              activeTab === 'areas'
                ? 'bg-[#0E4D64] text-white border-[#0E4D64]'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span>有望エリア発掘 ({untapped_opportunities.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('health')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
              activeTab === 'health'
                ? 'bg-[#0E4D64] text-white border-[#0E4D64]'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>タグ・計測チェック</span>
          </button>
        </div>
      </CardHeader>

      <CardContent className="pt-5 space-y-6">
        {/* 週次スナップショット・前週比ステータス */}
        <div className="rounded-xl border border-[#0E4D64]/20 bg-[#F4FAFC] px-4 py-3 flex flex-col gap-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs">
            <span className="font-semibold text-[#0E4D64]">
              {latestSnapshot
                ? `週次スナップショット記録済み（対象週: ${latestSnapshot.week_key}〜 / 履歴: ${historyCount}週分）`
                : '毎週月曜 5:00 に自動スナップショットが記録され、次週から前週比が表示されます'}
            </span>
            {latestSnapshot && (
              <span className="text-[11px] text-slate-500">
                最終記録: {new Date(latestSnapshot.captured_at).toLocaleString('ja-JP')}
              </span>
            )}
          </div>
          {latestSnapshot?.deltas && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-700">
              <span className="bg-white border border-slate-200 rounded-md px-2 py-0.5">
                前週比アクセス: <strong>{formatDiff(latestSnapshot.deltas.sessions_diff, '件')}</strong>
              </span>
              <span className="bg-white border border-slate-200 rounded-md px-2 py-0.5">
                LINEクリック: <strong>{formatDiff(latestSnapshot.deltas.line_clicks_diff, '件')}</strong>
              </span>
              <span className="bg-white border border-slate-200 rounded-md px-2 py-0.5">
                体験申込: <strong>{formatDiff(latestSnapshot.deltas.trial_applications_diff, '件')}</strong>
              </span>
              <span className="bg-white border border-slate-200 rounded-md px-2 py-0.5">
                合算CVR: <strong>{formatDiff(latestSnapshot.deltas.total_cvr_diff_percent, 'pt')}</strong>
              </span>
              {latestSnapshot.deltas.newly_surfaced_areas.length > 0 && (
                <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md px-2 py-0.5 font-medium">
                  新登場候補: {latestSnapshot.deltas.newly_surfaced_areas.join('・')}
                </span>
              )}
            </div>
          )}
        </div>

        {/* サマリーKPI 4カード */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Globe className="w-3.5 h-3.5 text-[#0E4D64] shrink-0" />
              <span>公開サイト総アクセス</span>
            </div>
            <div className="mt-1 text-xl sm:text-2xl font-bold text-slate-900">
              {site_summary.total_sessions.toLocaleString()}
              <span className="text-xs font-normal text-slate-500 ml-1">セッション</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              総PV: {site_summary.total_pageviews.toLocaleString()}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <MousePointerClick className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>LINE導線クリック</span>
            </div>
            <div className="mt-1 text-xl sm:text-2xl font-bold text-slate-900">
              {site_summary.total_line_clicks.toLocaleString()}
              <span className="text-xs font-normal text-slate-500 ml-1">件</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              クリック率: {site_summary.overall_line_ctr_percent}%
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <TrendingUp className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
              <span>体験申込数（CRM実数）</span>
            </div>
            <div className="mt-1 text-xl sm:text-2xl font-bold text-slate-900">
              {site_summary.total_trial_applications.toLocaleString()}
              <span className="text-xs font-normal text-slate-500 ml-1">件</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              WebフォームCVR: {site_summary.overall_trial_cvr_percent}%（合算 {site_summary.overall_total_cvr_percent}%）
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Activity className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>流入ページ帰属率</span>
            </div>
            <div className="mt-1 text-xl sm:text-2xl font-bold text-slate-900">
              {site_summary.attribution_rate_percent}%
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              特定 {site_summary.attributed_applications}件 / 未特定 {site_summary.unattributed_applications}件
            </div>
          </div>
        </div>

        {/* タブ1: サイト・ページ別 アクセス×申込 */}
        {activeTab === 'pages' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(
                  [
                    { key: 'all', label: 'すべて' },
                    { key: 'area_lp', label: '地域別LP' },
                    { key: 'article', label: 'SEO記事' },
                    { key: 'main', label: 'トップ・料金・フォーム' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setPageFilter(item.key)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                      pageFilter === item.key
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-slate-500">
                表示件数: {filteredPages.length}ページ（GA4上位250＋CRM申込帰属）
              </span>
            </div>

            {site_summary.by_host.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                <span className="font-semibold text-slate-700">ホスト別内訳:</span>
                {site_summary.by_host.map((host) => (
                  <span
                    key={host.host_name}
                    className="inline-flex items-center gap-1 bg-white px-2 py-0.5 rounded border border-slate-200"
                  >
                    <span className="font-mono text-[11px]">{host.host_name}</span>
                    <span className="font-semibold text-slate-900">
                      {host.sessions.toLocaleString()}
                    </span>
                  </span>
                ))}
              </div>
            )}

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">ページ</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">アクセス</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">PV</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">滞在時間</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">LINEクリック</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">体験申込</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">合算CVR</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">診断</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPages.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-500">
                        該当するページデータがまだありません（GA4連携またはアクセス蓄積後に表示されます）。
                      </td>
                    </tr>
                  ) : (
                    filteredPages.slice(0, 40).map((page) => {
                      const badge = getPageStatusBadge(page.status);
                      return (
                        <tr key={page.page_path} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-3 max-w-[260px]">
                            <div className="font-medium text-slate-900 truncate">
                              {page.page_label}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono truncate">
                              {page.page_path}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                            {page.sessions.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-600 whitespace-nowrap">
                            {page.pageviews.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-600 whitespace-nowrap">
                            {formatDuration(page.avg_duration_sec)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-medium text-emerald-700 whitespace-nowrap">
                            {page.line_clicks}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-cyan-700 whitespace-nowrap">
                            {page.trial_applications}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-slate-900 whitespace-nowrap">
                            {page.total_cvr_percent}%
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* タブ2: 有望エリア発掘（事業拡大） */}
        {activeTab === 'areas' && (
          <div className="space-y-6">
            {/* 1. 未開拓有望エリア */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>専用LP未整備の有望エリア（新規展開候補ランキング）</span>
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    まだ専用LP（/personal_swim/...）を作っていないのに、アクセス・検索需要・自然申込が集まっている市区町村を自動抽出しています。
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto border border-indigo-200/80 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-indigo-50/60 border-b border-indigo-100 text-slate-700">
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">候補地域</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">スコア</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">GA4アクセス</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">検索表示 / 順位</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">申込数</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">対応コーチ</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">主な検索クエリ</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">推奨アクション</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {untapped_opportunities.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-6 text-center text-slate-500">
                          未開拓地域の顕著なシグナルはまだありません（GA4・GSCデータ蓄積後に自動抽出されます）。
                        </td>
                      </tr>
                    ) : (
                      untapped_opportunities.map((area) => {
                        const actionBadge = getAreaActionBadge(area.recommended_action);
                        return (
                          <tr key={area.city_name} className="hover:bg-indigo-50/30">
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <div className="font-bold text-slate-900">{area.city_name}</div>
                              <div className="text-[11px] text-slate-500">{area.region_name}</div>
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-600 text-white font-bold">
                                {area.opportunity_score}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                              {area.ga4_sessions.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-700 whitespace-nowrap">
                              {area.gsc_impressions.toLocaleString()}回
                              {area.gsc_avg_position ? (
                                <span className="text-[11px] text-slate-400 ml-1">
                                  ({area.gsc_avg_position}位)
                                </span>
                              ) : null}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-cyan-700 whitespace-nowrap">
                              {area.crm_applications}件
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <span
                                className={
                                  area.active_coaches_count === 0
                                    ? 'text-rose-600 font-semibold'
                                    : 'text-slate-700'
                                }
                              >
                                {area.active_coaches_count}名
                              </span>
                            </td>
                            <td className="py-2.5 px-3 max-w-[220px]">
                              {area.top_queries.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {area.top_queries.map((q) => (
                                    <span
                                      key={q}
                                      className="inline-flex items-center gap-0.5 bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded text-[10px]"
                                    >
                                      <Search className="w-2.5 h-2.5 shrink-0 text-slate-400" />
                                      <span className="truncate max-w-[160px]">{q}</span>
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${actionBadge.className}`}
                              >
                                {actionBadge.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2. 既存エリアLP別の需給・成績 */}
            <div className="space-y-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#0E4D64] shrink-0" />
                  <span>既存エリアLP別のアクセス・申込・コーチ需給（全{existing_area_performance.length}エリア）</span>
                </h4>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">エリア</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">LPアクセス</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">地域アクセス</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">検索表示</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">LINEクリック</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">申込数</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">コーチ数</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">判断</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {existing_area_performance.map((area) => {
                      const actionBadge = getAreaActionBadge(area.recommended_action);
                      return (
                        <tr key={area.area_slug} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="font-medium text-slate-900">{area.area_label}</div>
                            <div className="text-[11px] text-slate-400 font-mono">{area.lp_path}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                            {area.ga4_lp_sessions}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-600 whitespace-nowrap">
                            {area.ga4_region_sessions}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-600 whitespace-nowrap">
                            {area.gsc_impressions.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right text-emerald-700 font-medium whitespace-nowrap">
                            {area.line_clicks}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-cyan-700 whitespace-nowrap">
                            {area.crm_applications}件
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <span
                              className={
                                area.active_coaches_count === 0
                                  ? 'text-rose-600 font-semibold'
                                  : 'text-slate-700'
                              }
                            >
                              {area.active_coaches_count}名
                            </span>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${actionBadge.className}`}
                            >
                              {actionBadge.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* タブ3: タグ・計測稼働チェック */}
        {activeTab === 'health' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {healthItems.map((item) => (
                <div
                  key={item.name}
                  className={`rounded-xl border p-3.5 flex items-start gap-3 ${
                    item.ok
                      ? 'border-emerald-200/80 bg-emerald-50/40'
                      : 'border-amber-200 bg-amber-50/60'
                  }`}
                >
                  {item.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-xs font-bold text-slate-900">{item.name}</span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          item.ok
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {item.ok ? '稼働中' : '要設定'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>

            {!tracking_health.clarity_configured && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-1.5">
                <div className="font-bold text-slate-900">
                  Microsoft Clarity（ヒートマップ・操作録画）の有効化手順（約1分）
                </div>
                <p className="leading-relaxed">
                  1. Microsoft Clarity で無料プロジェクトを作成し、プロジェクトID（例: <code>p1a2b3c4d5</code>）を発行します。
                  <br />
                  2. Vercel の環境変数に <code>NEXT_PUBLIC_CLARITY_PROJECT_ID</code> を登録して再デプロイすると、公開サイトおよび全申込フォームで自動的にヒートマップ計測が開始されます。
                </p>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
