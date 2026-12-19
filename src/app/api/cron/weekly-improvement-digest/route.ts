import { runWeeklyImprovementDigestBatch } from '@/lib/site/weekly-improvement-digest';

export const dynamic = 'force-dynamic';

function isAuthorizedCronRequest(request: Request): boolean {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret || cronSecret.trim().length === 0) {
        return false;
    }
    const authHeader = request.headers.get('authorization');
    return authHeader === `Bearer ${cronSecret}`;
}

/**
 * 過去7日間の /trial 離脱ポイント・/corporate 業種別関心・CTAクリック上位を集計し、
 * Google Chat へ自動通知する週次改善サマリーバッチ。
 */
export async function GET(request: Request) {
    if (!isAuthorizedCronRequest(request)) {
        return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const url = new URL(request.url);
    const dryRun = url.searchParams.get('dryRun') === '1';

    try {
        const result = await runWeeklyImprovementDigestBatch({ dryRun, periodDays: 7 });
        return Response.json({ success: true, ...result });
    } catch (error: any) {
        console.error('[Cron weekly-improvement-digest] Error:', error);
        return Response.json(
            { success: false, error: error?.message || 'Internal Server Error' },
            { status: 500 }
        );
    }
}
