import { NextRequest, NextResponse } from 'next/server';
import { verifyCronBearerToken } from '@/lib/aio-case-studies';
import { fetchWeeklyAnalyticsSummary } from '@/lib/weekly-analytics-summary';

export const dynamic = 'force-dynamic';

/**
 * GET /api/analytics/weekly-summary
 * 秘書うみ・週次3軸分析用の Supabase 需給＆成約サマリー API
 *
 * 認証: Authorization: Bearer <CRON_SECRET>
 * クエリパラメータ:
 * - days: 集計期間日数（デフォルト 7、1〜365）
 */
export async function GET(request: NextRequest) {
  if (!verifyCronBearerToken(request.headers.get('authorization'))) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401 }
    );
  }

  const rawDays = request.nextUrl.searchParams.get('days');
  let days = 7;

  if (rawDays !== null && rawDays.trim() !== '') {
    const parsed = Number(rawDays);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 365) {
      return NextResponse.json(
        { success: false, error: 'days parameter must be an integer between 1 and 365' },
        { status: 400 }
      );
    }
    days = parsed;
  }

  try {
    const summary = await fetchWeeklyAnalyticsSummary(days);
    return NextResponse.json(
      {
        success: true,
        ...summary,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err: unknown) {
    console.error('[Weekly Analytics Summary] Failed to build summary:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Internal Server Error',
      },
      { status: 500 }
    );
  }
}
