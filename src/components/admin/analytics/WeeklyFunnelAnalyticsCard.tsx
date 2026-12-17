import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type {
  TrialFunnelChannelMetrics,
  WeeklyFunnelAnalytics,
} from '@/lib/site/weekly-funnel-analytics';
import {
  Activity,
  AlertTriangle,
  FileWarning,
  Filter,
  MousePointerClick,
  Sparkles,
} from 'lucide-react';

interface WeeklyFunnelAnalyticsCardProps {
  analytics: WeeklyFunnelAnalytics | null;
}

/**
 * JST基準の月/日フォーマット（例: 12/08）を返す
 */
function formatJstShortDate(isoStr: string): string {
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric',
    day: 'numeric',
  });
}

/**
 * 今期と前期の差分文字列（例: +3件 / ±0UU / -2件）を返す
 */
function formatWeekDiff(current: number, previous: number, suffix: string): string {
  const diff = current - previous;
  if (diff === 0) return `前週比 ±0${suffix}`;
  const sign = diff > 0 ? '+' : '';
  return `前週比 ${sign}${diff}${suffix}`;
}

/**
 * 管理画面（/admin/analytics）用：週次アクセス・導線ファネル分析カード
 */
export function WeeklyFunnelAnalyticsCard({
  analytics,
}: WeeklyFunnelAnalyticsCardProps) {
  const channelRows: Array<{
    key: string;
    label: string;
    highlight?: boolean;
    metrics: TrialFunnelChannelMetrics;
  }> = analytics
    ? [
        {
          key: 'total',
          label: '全体合計',
          highlight: true,
          metrics: analytics.trial_funnel.total,
        },
        {
          key: 'web',
          label: 'Web直接（公開サイト）',
          metrics: analytics.trial_funnel.web,
        },
        {
          key: 'line',
          label: 'LINE経由（LIFF）',
          metrics: analytics.trial_funnel.line,
        },
      ]
    : [];

  const maxFieldReached = analytics
    ? Math.max(
        1,
        ...analytics.field_dropoff.fields.map((f) => f.reached_sessions)
      )
    : 1;

  return (
    <Card className="bg-white border-slate-200 shadow-sm">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-base sm:text-lg text-slate-900">
            <Activity
              className="w-4 h-4 text-[#0E4D64] shrink-0"
              aria-hidden="true"
            />
            <span>週次アクセス・導線ファネル分析（月曜会議用）</span>
          </CardTitle>
          <p className="text-xs text-slate-500">
            {analytics
              ? `直近${analytics.period.days}日間: ${formatJstShortDate(
                  analytics.period.current_start_iso
                )}〜${formatJstShortDate(
                  analytics.period.current_end_iso
                )}（JST / 前週比較: ${formatJstShortDate(
                  analytics.period.previous_start_iso
                )}〜${formatJstShortDate(analytics.period.previous_end_iso)}）`
              : 'line_access_logs と leads のアクセス履歴を読み込むと、週次の導線ファネルが表示されます。'}
          </p>
        </div>

        {analytics && (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-[#F4FAFC] text-[#0E4D64] border border-[#0E4D64]/20 tabular-nums self-start sm:self-auto">
            集計日時:{' '}
            {new Date(analytics.generated_at).toLocaleString('ja-JP', {
              timeZone: 'Asia/Tokyo',
              month: 'numeric',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        )}
      </CardHeader>

      <CardContent className="pt-5 space-y-6">
        {!analytics ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
            アクセス・導線ファネルデータを取得できませんでした。時間をおいて再読み込みしてください。
          </div>
        ) : (
          <>
            {/* 1. 月曜会議用ハイライト */}
            {analytics.meeting_highlights.length > 0 && (
              <div className="rounded-xl border border-[#0E4D64]/20 bg-[#F4FAFC] p-4 space-y-2">
                <h3 className="text-sm font-bold text-[#0E4D64] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>今週の会議サマリー（自動抽出）</span>
                </h3>
                <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 leading-relaxed list-disc pl-5">
                  {analytics.meeting_highlights.map((highlight, idx) => (
                    <li key={idx}>{highlight}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* 2. 体験フォーム経路別ファネル */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <Filter
                    className="w-4 h-4 text-[#0E4D64] shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    体験フォーム経路別ファネル（直近{analytics.period.days}日・前週比）
                  </span>
                </h3>
                <span className="text-[11px] text-slate-500">
                  テスト・ボット・localhostアクセス除外済
                </span>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 font-semibold">
                    <tr>
                      <th className="p-3 whitespace-nowrap">流入経路</th>
                      <th className="p-3 text-right whitespace-nowrap">閲覧UU</th>
                      <th className="p-3 text-right whitespace-nowrap">
                        入力開始UU
                      </th>
                      <th className="p-3 text-right whitespace-nowrap">
                        確認画面UU
                      </th>
                      <th className="p-3 text-right whitespace-nowrap">
                        申込完了
                      </th>
                      <th className="p-3 text-right whitespace-nowrap">
                        完了率 (CVR)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {channelRows.map((row) => (
                      <tr
                        key={row.key}
                        className={row.highlight ? 'bg-slate-50/70 font-semibold' : ''}
                      >
                        <td className="p-3 text-slate-900 whitespace-nowrap">
                          {row.label}
                        </td>
                        <td className="p-3 text-right tabular-nums whitespace-nowrap">
                          <div className="text-slate-900 font-bold">
                            {row.metrics.view_sessions}UU
                          </div>
                          <div className="text-[11px] text-slate-500 font-normal">
                            {formatWeekDiff(
                              row.metrics.view_sessions,
                              row.metrics.previous_view_sessions,
                              'UU'
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-right tabular-nums whitespace-nowrap">
                          <div className="text-slate-900 font-semibold">
                            {row.metrics.input_started_sessions}UU
                          </div>
                          <div className="text-[11px] text-slate-500 font-normal">
                            開始率 {row.metrics.input_start_rate_percent}%
                          </div>
                        </td>
                        <td className="p-3 text-right tabular-nums whitespace-nowrap">
                          <div className="text-slate-900 font-semibold">
                            {row.metrics.confirm_sessions}UU
                          </div>
                          <div className="text-[11px] text-slate-500 font-normal">
                            到達率 {row.metrics.confirm_rate_percent}%
                          </div>
                        </td>
                        <td className="p-3 text-right tabular-nums whitespace-nowrap">
                          <div className="text-[#0E4D64] font-bold">
                            {row.metrics.applications_count}件
                          </div>
                          <div className="text-[11px] text-slate-500 font-normal">
                            {formatWeekDiff(
                              row.metrics.applications_count,
                              row.metrics.previous_applications_count,
                              '件'
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-right tabular-nums whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-[#E6F4F9] text-[#0E4D64]">
                            {row.metrics.completion_rate_percent}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 3. サイト内 LINE CTA クリック＆友だち追加転換 */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <MousePointerClick
                  className="w-4 h-4 text-[#0E4D64] shrink-0"
                  aria-hidden="true"
                />
                <span>サイト内 LINE CTA クリック＆友だち追加転換</span>
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
                  <p className="text-xs text-slate-500 font-medium">
                    実ユーザー推定クリック数
                  </p>
                  <p className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
                    {analytics.line_cta.verified_clicks.toLocaleString()}件
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {formatWeekDiff(
                      analytics.line_cta.verified_clicks,
                      analytics.line_cta.previous_verified_clicks,
                      '件'
                    )}
                    {' / '}総計測 {analytics.line_cta.total_clicks.toLocaleString()}件
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
                  <p className="text-xs text-slate-500 font-medium">
                    友だち追加転換数
                  </p>
                  <p className="text-xl sm:text-2xl font-bold text-[#0E4D64] tabular-nums">
                    {analytics.line_cta.follow_conversions.toLocaleString()}件
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {formatWeekDiff(
                      analytics.line_cta.follow_conversions,
                      analytics.line_cta.previous_follow_conversions,
                      '件'
                    )}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1 md:col-span-2 lg:col-span-1">
                  <p className="text-xs text-slate-500 font-medium">
                    友だち追加転換率（実クリック比）
                  </p>
                  <p className="text-xl sm:text-2xl font-bold text-slate-900 tabular-nums">
                    {analytics.line_cta.follow_conversion_rate_percent}%
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    GA4識別子・友だち紐付済クリック基準
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* 左: ボタン位置別クリック */}
                <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                  <p className="text-xs font-bold text-slate-700">
                    ボタン位置別クリック
                  </p>
                  {analytics.line_cta.by_position.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      期間内の LINE CTA クリック記録はありません。
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="text-slate-500 border-b border-slate-100">
                          <tr>
                            <th className="pb-2 font-semibold">設置位置</th>
                            <th className="pb-2 text-right font-semibold whitespace-nowrap">
                              実クリック
                            </th>
                            <th className="pb-2 text-right font-semibold whitespace-nowrap">
                              総計測
                            </th>
                            <th className="pb-2 text-right font-semibold whitespace-nowrap">
                              友だち追加
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {analytics.line_cta.by_position.map((pos) => (
                            <tr key={pos.position}>
                              <td className="py-2 pr-2 text-slate-800 font-medium">
                                {pos.label}
                              </td>
                              <td className="py-2 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                {pos.verified_clicks}
                              </td>
                              <td className="py-2 text-right text-slate-500 tabular-nums whitespace-nowrap">
                                {pos.total_clicks}
                              </td>
                              <td className="py-2 text-right font-semibold text-[#0E4D64] tabular-nums whitespace-nowrap">
                                {pos.follow_conversions}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* 右: クリック元ページ上位 */}
                <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                  <p className="text-xs font-bold text-slate-700">
                    クリック元ページ上位（最大8件）
                  </p>
                  {analytics.line_cta.top_pages.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      期間内のページ別クリック記録はありません。
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="text-slate-500 border-b border-slate-100">
                          <tr>
                            <th className="pb-2 font-semibold">ページパス</th>
                            <th className="pb-2 text-right font-semibold whitespace-nowrap">
                              実クリック
                            </th>
                            <th className="pb-2 text-right font-semibold whitespace-nowrap">
                              総計測
                            </th>
                            <th className="pb-2 text-right font-semibold whitespace-nowrap">
                              友だち追加
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {analytics.line_cta.top_pages.map((page) => (
                            <tr key={page.page_path}>
                              <td className="py-2 pr-2 font-mono text-[11px] text-slate-800 max-w-[220px] truncate">
                                {page.page_path}
                              </td>
                              <td className="py-2 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                {page.verified_clicks}
                              </td>
                              <td className="py-2 text-right text-slate-500 tabular-nums whitespace-nowrap">
                                {page.total_clicks}
                              </td>
                              <td className="py-2 text-right font-semibold text-[#0E4D64] tabular-nums whitespace-nowrap">
                                {page.follow_conversions}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 4. 体験フォーム項目別の到達数・入力エラー */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <FileWarning
                    className="w-4 h-4 text-[#0E4D64] shrink-0"
                    aria-hidden="true"
                  />
                  <span>体験フォーム項目別の到達セッション数・入力エラー</span>
                </h3>
                {analytics.field_dropoff.confirm_abandon_sessions > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    確認画面離脱:{' '}
                    {analytics.field_dropoff.confirm_abandon_sessions}UU
                  </span>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                {analytics.field_dropoff.fields.map((fieldStat) => {
                  const barWidthPercent =
                    fieldStat.reached_sessions > 0
                      ? Math.max(
                          4,
                          Math.round(
                            (fieldStat.reached_sessions / maxFieldReached) * 100
                          )
                        )
                      : 0;
                  return (
                    <div
                      key={fieldStat.field}
                      className="grid grid-cols-1 sm:grid-cols-[160px_1fr_auto] items-center gap-2 sm:gap-3 text-xs"
                    >
                      <div className="flex items-center justify-between sm:justify-start gap-2">
                        <span className="font-semibold text-slate-800">
                          {fieldStat.label}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          {fieldStat.field}
                        </span>
                      </div>

                      <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0E4D64]"
                          style={{ width: `${barWidthPercent}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-end gap-2 tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-slate-800">
                          {fieldStat.reached_sessions}UU
                        </span>
                        {fieldStat.submit_error_count > 0 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            エラー {fieldStat.submit_error_count}件
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] text-slate-500 bg-slate-50 border border-slate-200">
                            エラー 0件
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {analytics.field_dropoff.other_submit_errors.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span className="font-semibold text-slate-700">
                      その他項目の送信エラー:
                    </span>
                    {analytics.field_dropoff.other_submit_errors.map((err) => (
                      <span
                        key={err.field}
                        className="inline-flex items-center px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-mono tabular-nums"
                      >
                        {err.field}: {err.count}件
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
