import { createAdminClient } from '@/lib/supabase/admin';
import { fetchGA4Analytics } from '@/lib/google-analytics';
import { fetchBusinessExpansionAnalytics } from '@/lib/site/business-expansion-analytics';
import { fetchWeeklyFunnelAnalytics } from '@/lib/site/weekly-funnel-analytics';
import { getLatestWeeklySeoGrowthHistory } from '@/lib/site/weekly-seo-growth';
import {
  buildAiAnalyticsHubPayload,
  type AiAnalyticsHubPayload,
  type AiAnalyticsHubRevenueInput,
} from '@/lib/analytics/ai-analytics-hub-shared';

export * from '@/lib/analytics/ai-analytics-hub-shared';

/**
 * サーバー側で全計測データを並列取得し、AI統合アナリティクスハブのペイロードを構築する
 */
export async function fetchAiAnalyticsHub(days = 30): Promise<AiAnalyticsHubPayload> {
  const safeDays = Math.min(Math.max(Math.round(days), 1), 365);
  const now = new Date();
  const yearStart = new Date(now.getFullYear(), 0, 1).toISOString();
  const supabase = createAdminClient();

  const [ga4Traffic, businessExpansion, funnelAnalytics, seoHistory, lessonsRes] =
    await Promise.all([
      fetchGA4Analytics().catch(() => null),
      fetchBusinessExpansionAnalytics(safeDays).catch(() => null),
      fetchWeeklyFunnelAnalytics({ days: safeDays, now }).catch(() => null),
      getLatestWeeklySeoGrowthHistory().catch(() => null),
      supabase
        .from('lessons')
        .select('price, student_id')
        .gte('lesson_date', yearStart),
    ]);

  let revenueSummary: AiAnalyticsHubRevenueInput | null = null;
  if (!lessonsRes.error && lessonsRes.data) {
    const rows = lessonsRes.data as Array<{ price: number | null; student_id: string | null }>;
    const revenueYtd = rows.reduce((sum, r) => sum + (r.price || 0), 0);
    const uniqueCustomers = new Set(rows.map((r) => r.student_id).filter(Boolean)).size;
    const totalOrders = rows.length;
    const avgOrderValue = totalOrders > 0 ? revenueYtd / totalOrders : 0;
    const avgFreq = uniqueCustomers > 0 ? totalOrders / uniqueCustomers : 0;
    const ltv = uniqueCustomers > 0 ? Math.round(avgOrderValue * avgFreq) : 0;

    revenueSummary = {
      revenue_ytd_jpy: revenueYtd,
      ltv_jpy: ltv,
      unique_customers_ytd: uniqueCustomers,
    };
  }

  return buildAiAnalyticsHubPayload({
    now,
    days: safeDays,
    revenue: revenueSummary,
    ga4Traffic,
    businessExpansion,
    funnelAnalytics,
    seoGrowthSnapshot: seoHistory?.snapshots?.[0] ?? null,
  });
}
