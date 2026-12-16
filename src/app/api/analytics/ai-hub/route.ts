import { NextRequest, NextResponse } from 'next/server';
import { verifyCronBearerToken } from '@/lib/aio-case-studies';
import { getCachedProfile } from '@/lib/auth-cache';
import {
  fetchAiAnalyticsHub,
  formatAiAnalyticsMarkdown,
} from '@/lib/analytics/ai-analytics-hub';

export const dynamic = 'force-dynamic';

/**
 * GET /api/analytics/ai-hub
 * 全計測データ（売上・LTV・GA4・Google広告・公開PV/CVR・会員ページ・フォーム離脱・SEO・未開拓エリア・タグ状態）を
 * 1レスポンスで返却する AI 分析統合エンドポイント。
 *
 * 認証:
 * - Authorization: Bearer <CRON_SECRET>（外部AI・定期取得用）
 * - または管理画面ログイン済みセッション（role: admin / owner）
 *
 * クエリパラメータ:
 * - days: 集計日数（1〜365、デフォルト 30）
 * - format: json（デフォルト） | markdown
 * - download: 1 の場合は添付ファイルとしてダウンロードヘッダーを付与
 */
export async function GET(request: NextRequest) {
  const hasBearerAuth = verifyCronBearerToken(request.headers.get('authorization'));

  if (!hasBearerAuth) {
    const { user, userError, profile } = await getCachedProfile();
    if (!user || userError) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }
    if (profile?.role !== 'admin' && profile?.role !== 'owner') {
      return NextResponse.json(
        { success: false, error: 'Forbidden' },
        { status: 403 }
      );
    }
  }

  const rawDays = request.nextUrl.searchParams.get('days');
  let days = 30;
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

  const rawFormat = (request.nextUrl.searchParams.get('format') || 'json').toLowerCase();
  if (rawFormat !== 'json' && rawFormat !== 'markdown') {
    return NextResponse.json(
      { success: false, error: 'format parameter must be json or markdown' },
      { status: 400 }
    );
  }

  const isDownload = request.nextUrl.searchParams.get('download') === '1';

  try {
    const payload = await fetchAiAnalyticsHub(days);

    if (rawFormat === 'markdown') {
      const markdown = formatAiAnalyticsMarkdown(payload);
      const headers: Record<string, string> = {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Cache-Control': 'no-store',
      };
      if (isDownload) {
        headers['Content-Disposition'] =
          `attachment; filename="swim-partners-analytics-${days}d.md"`;
      }
      return new NextResponse(markdown, { status: 200, headers });
    }

    const headers: Record<string, string> = {
      'Cache-Control': 'no-store',
    };
    if (isDownload) {
      headers['Content-Disposition'] =
        `attachment; filename="swim-partners-analytics-${days}d.json"`;
    }

    return NextResponse.json(
      {
        success: true,
        ...payload,
      },
      { status: 200, headers }
    );
  } catch (err: unknown) {
    console.error('[API /api/analytics/ai-hub] Failed to build hub payload:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Internal Server Error',
      },
      { status: 500 }
    );
  }
}
