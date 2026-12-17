import type {
  GA4TrafficSummary,
  GoogleAdsCampaignItem,
  GoogleAdsKeywordItem,
} from '@/lib/google-analytics';
import type {
  BusinessExpansionAnalytics,
  ExistingAreaPerformanceItem,
  MemberPagesSummary,
  SitePagePerformanceItem,
  TrackingHealthStatus,
  UntappedAreaOpportunity,
} from '@/lib/site/business-expansion-analytics';
import type { WeeklyFunnelAnalytics } from '@/lib/site/weekly-funnel-analytics';
import type {
  SeoRecommendedAction,
  WeeklySeoGrowthSnapshot,
} from '@/lib/site/weekly-seo-growth';

export interface AiAnalyticsHubRevenueInput {
  revenue_ytd_jpy: number | null;
  ltv_jpy: number | null;
  unique_customers_ytd: number | null;
}

export interface BuildAiAnalyticsHubInput {
  now?: Date;
  days?: number;
  revenue?: AiAnalyticsHubRevenueInput | null;
  ga4Traffic?: GA4TrafficSummary | null;
  businessExpansion?: BusinessExpansionAnalytics | null;
  funnelAnalytics?: WeeklyFunnelAnalytics | null;
  seoGrowthSnapshot?: WeeklySeoGrowthSnapshot | null;
}

export interface AiAnalyticsHubPayload {
  schema_version: '1.0.0';
  generated_at: string;
  period_days: number;
  ai_instructions: string;
  executive_summary: {
    revenue_ytd_jpy: number | null;
    ltv_jpy: number | null;
    unique_customers_ytd: number | null;
    total_sessions: number;
    total_pageviews: number;
    member_pageviews: number;
    total_line_clicks: number;
    total_trial_applications: number;
    overall_trial_cvr_percent: number;
    overall_total_cvr_percent: number;
    google_ads_cost_jpy: number | null;
    google_ads_cpa_jpy: number | null;
  };
  traffic_channels: {
    total_sessions: number;
    organic_search: { count: number; share: string };
    ai_search: { count: number; share: string };
    maps: { count: number; share: string };
    sns: { count: number; share: string };
    other: { count: number; share: string };
    ai_sources: Array<{ source: string; sessions: number }>;
  } | null;
  google_ads: {
    linked: boolean;
    total_cost_jpy: number;
    total_clicks: number;
    total_impressions: number;
    total_sessions: number;
    total_conversions: number;
    average_cpc_jpy: number;
    average_cpa_jpy: number;
    average_ctr_percent: number;
    conversion_rate_percent: number;
    top_campaigns: GoogleAdsCampaignItem[];
    top_keywords: GoogleAdsKeywordItem[];
  } | null;
  site_pages: Array<{
    page_path: string;
    page_label: string;
    category: string;
    sessions: number;
    pageviews: number;
    avg_duration_sec: number;
    engagement_rate_percent: number;
    line_clicks: number;
    trial_applications: number;
    total_cvr_percent: number;
    status: string;
  }>;
  member_pages: MemberPagesSummary;
  funnel_and_dropoff: {
    line_cta_total_clicks: number;
    line_cta_follow_conversions: number;
    line_cta_follow_rate_percent: number;
    trial_web_view_sessions: number;
    trial_web_completion_rate_percent: number;
    trial_line_view_sessions: number;
    trial_line_completion_rate_percent: number;
    confirm_abandon_sessions: number;
    field_dropoff: WeeklyFunnelAnalytics['field_dropoff']['fields'];
    meeting_highlights: string[];
  } | null;
  seo_growth: {
    week_key: string;
    clicks: number;
    impressions: number;
    ctr_percent: number;
    average_position: number;
    ai_search_sessions: number;
    recommended_actions: SeoRecommendedAction[];
  } | null;
  area_expansion: {
    untapped_opportunities: UntappedAreaOpportunity[];
    existing_area_performance: ExistingAreaPerformanceItem[];
  };
  tracking_health: TrackingHealthStatus | null;
  priority_insights: string[];
}

const DEFAULT_AI_INSTRUCTIONS = [
  '以下の Swim Partners 統合計測データを基に、次の5つの観点で具体的な改善提案を優先順位付き（P0/P1/P2）で出力してください。',
  '1. 集客×CVR改善：PV/セッションが多いのにCVRが低いページ（needs_cvr_fix）の原因仮説とファーストビュー・CTA改善案',
  '2. 広告効率（CPA/CTR）：Google広告の費用対効果が高い/低いキャンペーン・キーワードの予算配分案',
  '3. フォーム離脱改善：体験フォーム（Web/LINE）のステップ到達率・項目別エラー・確認画面離脱の解消策',
  '4. 会員定着（/member/*）：会員マイページの閲覧傾向から見た予約導線・継続率改善案',
  '5. エリア拡大・SEO/AIO：未開拓有望エリアのLP新設・コーチ採用優先度、および検索/AI検索流入の伸ばし方',
].join('\n');

function buildPriorityInsights(params: {
  pages: SitePagePerformanceItem[];
  memberPages: MemberPagesSummary;
  funnel: WeeklyFunnelAnalytics | null | undefined;
  traffic: GA4TrafficSummary | null | undefined;
  untapped: UntappedAreaOpportunity[];
}): string[] {
  const insights: string[] = [];

  const needsFixPages = params.pages.filter((p) => p.status === 'needs_cvr_fix').slice(0, 3);
  if (needsFixPages.length > 0) {
    const summary = needsFixPages
      .map((p) => `${p.page_path}(${p.sessions}セッション/CVR ${p.total_cvr_percent}%)`)
      .join('、');
    insights.push(`PVに対してCVR改善余地が大きい公開ページ: ${summary}`);
  }

  const topTrafficPages = params.pages.slice(0, 3);
  if (topTrafficPages.length > 0) {
    const summary = topTrafficPages
      .map((p) => `${p.page_path}(${p.pageviews}PV/CV ${p.total_conversions}件)`)
      .join('、');
    insights.push(`閲覧数上位ページ: ${summary}`);
  }

  if (params.funnel) {
    const webRate = params.funnel.trial_funnel.web.completion_rate_percent;
    const lineRate = params.funnel.trial_funnel.line.completion_rate_percent;
    const abandon = params.funnel.field_dropoff.confirm_abandon_sessions;
    insights.push(
      `体験フォーム完了率: Web ${webRate}% / LINE ${lineRate}%（確認画面離脱 ${abandon}セッション）`
    );

    const topErrorField = [...params.funnel.field_dropoff.fields]
      .sort((a, b) => b.submit_error_count - a.submit_error_count)
      .find((f) => f.submit_error_count > 0);
    if (topErrorField) {
      insights.push(
        `フォーム送信エラー最多項目: 「${topErrorField.label}」（${topErrorField.submit_error_count}件）`
      );
    }
  }

  if (params.traffic) {
    insights.push(
      `流入チャネル内訳: 自然検索 ${params.traffic.channelBreakdown.organicSearch.share} / AI検索 ${params.traffic.channelBreakdown.aiSearch.share}（${params.traffic.aiSearchSessions}セッション）`
    );
  }

  if (params.untapped.length > 0) {
    const topArea = params.untapped[0];
    insights.push(
      `最有望未開拓エリア: ${topArea.city_name}（スコア ${topArea.opportunity_score} / 検索表示 ${topArea.gsc_impressions} / 申込 ${topArea.crm_applications}件）`
    );
  }

  if (params.memberPages.total_pageviews > 0) {
    const topMember = params.memberPages.pages[0];
    insights.push(
      `会員マイページ利用状況: 合計 ${params.memberPages.total_pageviews}PV（最多: ${topMember?.page_path || '-'} ${topMember?.pageviews || 0}PV）`
    );
  }

  return insights;
}

/**
 * 各計測ソース（GA4・広告・サイト別CVR・会員ページ・ファネル・SEO・売上）を
 * PII なしの統合構造化データにまとめる純粋ビルダー関数
 */
export function buildAiAnalyticsHubPayload(
  input: BuildAiAnalyticsHubInput
): AiAnalyticsHubPayload {
  const now = input.now ?? new Date();
  const periodDays = input.days ?? input.businessExpansion?.period_days ?? 30;

  const expansion = input.businessExpansion ?? null;
  const ga4Traffic = input.ga4Traffic ?? null;
  const funnel = input.funnelAnalytics ?? null;
  const seo = input.seoGrowthSnapshot ?? null;
  const ads = ga4Traffic?.googleAdsAnalytics ?? null;

  const memberPages: MemberPagesSummary = expansion?.member_pages ?? {
    total_sessions: 0,
    total_pageviews: 0,
    pages: [],
  };

  const sitePages = (expansion?.pages ?? []).slice(0, 25).map((p) => ({
    page_path: p.page_path,
    page_label: p.page_label,
    category: p.category,
    sessions: p.sessions,
    pageviews: p.pageviews,
    avg_duration_sec: p.avg_duration_sec,
    engagement_rate_percent: p.engagement_rate_percent,
    line_clicks: p.line_clicks,
    trial_applications: p.trial_applications,
    total_cvr_percent: p.total_cvr_percent,
    status: p.status,
  }));

  const priorityInsights = buildPriorityInsights({
    pages: expansion?.pages ?? [],
    memberPages,
    funnel,
    traffic: ga4Traffic,
    untapped: expansion?.untapped_opportunities ?? [],
  });

  return {
    schema_version: '1.0.0',
    generated_at: now.toISOString(),
    period_days: periodDays,
    ai_instructions: DEFAULT_AI_INSTRUCTIONS,
    executive_summary: {
      revenue_ytd_jpy: input.revenue?.revenue_ytd_jpy ?? null,
      ltv_jpy: input.revenue?.ltv_jpy ?? null,
      unique_customers_ytd: input.revenue?.unique_customers_ytd ?? null,
      total_sessions: expansion?.site_summary.total_sessions ?? ga4Traffic?.totalSessions ?? 0,
      total_pageviews: expansion?.site_summary.total_pageviews ?? 0,
      member_pageviews: memberPages.total_pageviews,
      total_line_clicks: expansion?.site_summary.total_line_clicks ?? funnel?.line_cta.total_clicks ?? 0,
      total_trial_applications: expansion?.site_summary.total_trial_applications ?? 0,
      overall_trial_cvr_percent: expansion?.site_summary.overall_trial_cvr_percent ?? 0,
      overall_total_cvr_percent: expansion?.site_summary.overall_total_cvr_percent ?? 0,
      google_ads_cost_jpy: ads?.linked ? Math.round(ads.totalCost) : null,
      google_ads_cpa_jpy: ads?.linked && ads.averageCpa > 0 ? Math.round(ads.averageCpa) : null,
    },
    traffic_channels: ga4Traffic
      ? {
          total_sessions: ga4Traffic.totalSessions,
          organic_search: ga4Traffic.channelBreakdown.organicSearch,
          ai_search: ga4Traffic.channelBreakdown.aiSearch,
          maps: ga4Traffic.channelBreakdown.maps,
          sns: ga4Traffic.channelBreakdown.sns,
          other: ga4Traffic.channelBreakdown.other,
          ai_sources: ga4Traffic.aiSources.slice(0, 10),
        }
      : null,
    google_ads: ads
      ? {
          linked: ads.linked,
          total_cost_jpy: Math.round(ads.totalCost),
          total_clicks: ads.totalClicks,
          total_impressions: ads.totalImpressions,
          total_sessions: ads.totalSessions,
          total_conversions: ads.totalConversions,
          average_cpc_jpy: Math.round(ads.averageCpc),
          average_cpa_jpy: Math.round(ads.averageCpa),
          average_ctr_percent: ads.averageCtr,
          conversion_rate_percent: ads.conversionRate,
          top_campaigns: ads.campaigns.slice(0, 10),
          top_keywords: ads.keywords.slice(0, 10),
        }
      : null,
    site_pages: sitePages,
    member_pages: {
      total_sessions: memberPages.total_sessions,
      total_pageviews: memberPages.total_pageviews,
      pages: memberPages.pages.slice(0, 20),
    },
    funnel_and_dropoff: funnel
      ? {
          line_cta_total_clicks: funnel.line_cta.total_clicks,
          line_cta_follow_conversions: funnel.line_cta.follow_conversions,
          line_cta_follow_rate_percent: funnel.line_cta.follow_conversion_rate_percent,
          trial_web_view_sessions: funnel.trial_funnel.web.view_sessions,
          trial_web_completion_rate_percent: funnel.trial_funnel.web.completion_rate_percent,
          trial_line_view_sessions: funnel.trial_funnel.line.view_sessions,
          trial_line_completion_rate_percent: funnel.trial_funnel.line.completion_rate_percent,
          confirm_abandon_sessions: funnel.field_dropoff.confirm_abandon_sessions,
          field_dropoff: funnel.field_dropoff.fields,
          meeting_highlights: funnel.meeting_highlights,
        }
      : null,
    seo_growth: seo
      ? {
          week_key: seo.weekKey,
          clicks: seo.kpis.clicks,
          impressions: seo.kpis.impressions,
          ctr_percent: seo.kpis.ctrPercent,
          average_position: seo.kpis.averagePosition,
          ai_search_sessions: seo.kpis.aiSearchSessions,
          recommended_actions: seo.recommendedActions.slice(0, 8),
        }
      : null,
    area_expansion: {
      untapped_opportunities: (expansion?.untapped_opportunities ?? []).slice(0, 10),
      existing_area_performance: (expansion?.existing_area_performance ?? []).slice(0, 15),
    },
    tracking_health: expansion?.tracking_health ?? null,
    priority_insights: priorityInsights,
  };
}

function formatYen(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '未取得';
  return `¥${Math.round(value).toLocaleString()}`;
}

/**
 * AI（ChatGPT / Claude / Gemini / Muse）へそのまま渡せる Markdown 分析レポートを生成する
 */
export function formatAiAnalyticsMarkdown(payload: AiAnalyticsHubPayload): string {
  const s = payload.executive_summary;
  const lines: string[] = [];

  lines.push(`# Swim Partners 統合アナリティクスレポート（直近 ${payload.period_days} 日間）`);
  lines.push(`生成日時: ${payload.generated_at}`);
  lines.push('');
  lines.push('## AI への分析指示');
  lines.push(payload.ai_instructions);
  lines.push('');

  lines.push('## 1. 全体サマリー（ビジネス・Web・広告）');
  lines.push('| 指標 | 数値 |');
  lines.push('|---|---:|');
  lines.push(`| 当年売上累計 | ${formatYen(s.revenue_ytd_jpy)} |`);
  lines.push(`| 顧客生涯価値 (LTV) | ${formatYen(s.ltv_jpy)} |`);
  lines.push(
    `| 当年ユニーク顧客数 | ${s.unique_customers_ytd !== null ? `${s.unique_customers_ytd}名` : '未取得'} |`
  );
  lines.push(`| 公開サイト 総セッション | ${s.total_sessions.toLocaleString()} |`);
  lines.push(`| 公開サイト 総PV | ${s.total_pageviews.toLocaleString()} |`);
  lines.push(`| 会員マイページ 総PV | ${s.member_pageviews.toLocaleString()} |`);
  lines.push(`| LINE CTA クリック数 | ${s.total_line_clicks.toLocaleString()} |`);
  lines.push(`| 体験申込数 | ${s.total_trial_applications.toLocaleString()}件 |`);
  lines.push(`| 体験申込 CVR | ${s.overall_trial_cvr_percent}% |`);
  lines.push(`| LINE+体験 総合 CVR | ${s.overall_total_cvr_percent}% |`);
  lines.push(`| Google 広告費用 | ${formatYen(s.google_ads_cost_jpy)} |`);
  lines.push(`| Google 広告 平均CPA | ${formatYen(s.google_ads_cpa_jpy)} |`);
  lines.push('');

  if (payload.priority_insights.length > 0) {
    lines.push('## 2. 自動抽出された主要インサイト');
    for (const item of payload.priority_insights) {
      lines.push(`- ${item}`);
    }
    lines.push('');
  }

  lines.push('## 3. 流入チャネル（GA4）');
  if (payload.traffic_channels) {
    const tc = payload.traffic_channels;
    lines.push(
      `- 自然検索: ${tc.organic_search.count} (${tc.organic_search.share}) / AI検索: ${tc.ai_search.count} (${tc.ai_search.share}) / マップ: ${tc.maps.count} (${tc.maps.share}) / SNS: ${tc.sns.count} (${tc.sns.share})`
    );
    if (tc.ai_sources.length > 0) {
      lines.push(
        `- AI参照元内訳: ${tc.ai_sources.map((src) => `${src.source}: ${src.sessions}`).join(', ')}`
      );
    }
  } else {
    lines.push('- GA4 チャネルデータ未取得');
  }
  lines.push('');

  lines.push('## 4. 公開ページ別パフォーマンス（上位）');
  if (payload.site_pages.length > 0) {
    lines.push('| パス | ページ名 | セッション | PV | 平均滞在(秒) | LINEクリック | 体験申込 | 総合CVR | 判定 |');
    lines.push('|---|---|---:|---:|---:|---:|---:|---:|---|');
    for (const page of payload.site_pages.slice(0, 15)) {
      lines.push(
        `| ${page.page_path} | ${page.page_label} | ${page.sessions} | ${page.pageviews} | ${page.avg_duration_sec} | ${page.line_clicks} | ${page.trial_applications} | ${page.total_cvr_percent}% | ${page.status} |`
      );
    }
  } else {
    lines.push('- 公開ページデータ未取得');
  }
  lines.push('');

  lines.push('## 5. 会員マイページ利用状況（/member/*, /withdraw）');
  if (payload.member_pages.pages.length > 0) {
    lines.push(
      `合計: ${payload.member_pages.total_sessions} セッション / ${payload.member_pages.total_pageviews} PV`
    );
    lines.push('| パス | 機能名 | セッション | PV | 平均滞在(秒) | エンゲージメント率 |');
    lines.push('|---|---|---:|---:|---:|---:|');
    for (const mp of payload.member_pages.pages.slice(0, 15)) {
      lines.push(
        `| ${mp.page_path} | ${mp.page_label} | ${mp.sessions} | ${mp.pageviews} | ${mp.avg_duration_sec} | ${mp.engagement_rate_percent}% |`
      );
    }
  } else {
    lines.push('- 会員ページデータ未取得（GTM 反映後の蓄積待ち）');
  }
  lines.push('');

  lines.push('## 6. フォームファネル・項目別離脱');
  if (payload.funnel_and_dropoff) {
    const f = payload.funnel_and_dropoff;
    lines.push(
      `- 体験フォーム(Web): 閲覧 ${f.trial_web_view_sessions} → 完了率 ${f.trial_web_completion_rate_percent}%`
    );
    lines.push(
      `- 体験フォーム(LINE): 閲覧 ${f.trial_line_view_sessions} → 完了率 ${f.trial_line_completion_rate_percent}%`
    );
    lines.push(`- 確認画面離脱: ${f.confirm_abandon_sessions}セッション`);
    const topDrop = f.field_dropoff.filter((x) => x.reached_sessions > 0 || x.submit_error_count > 0);
    if (topDrop.length > 0) {
      lines.push(
        `- 項目別到達/エラー: ${topDrop
          .map((x) => `${x.label}(到達${x.reached_sessions}/エラー${x.submit_error_count})`)
          .join(', ')}`
      );
    }
  } else {
    lines.push('- ファネルデータ未取得');
  }
  lines.push('');

  lines.push('## 7. Google 広告・SEO・有望未開拓エリア');
  if (payload.google_ads && payload.google_ads.linked) {
    const ga = payload.google_ads;
    lines.push(
      `- Google広告: 費用 ${formatYen(ga.total_cost_jpy)} / クリック ${ga.total_clicks} / CV ${ga.total_conversions} / CPA ${formatYen(ga.average_cpa_jpy)} / CTR ${ga.average_ctr_percent}%`
    );
  } else {
    lines.push('- Google広告: 未連携またはデータ未取得');
  }
  if (payload.seo_growth) {
    const sg = payload.seo_growth;
    lines.push(
      `- Search Console (${sg.week_key}週): クリック ${sg.clicks} / 表示 ${sg.impressions} / CTR ${sg.ctr_percent}% / 平均順位 ${sg.average_position}位`
    );
  }
  if (payload.area_expansion.untapped_opportunities.length > 0) {
    lines.push(
      `- 未開拓有望エリア上位: ${payload.area_expansion.untapped_opportunities
        .slice(0, 5)
        .map(
          (a) =>
            `${a.city_name}(スコア${a.opportunity_score}/検索表示${a.gsc_impressions}/コーチ${a.active_coaches_count}名/${a.recommended_action})`
        )
        .join('、')}`
    );
  }

  return lines.join('\n');
}
