import { runUnlinkedTrialLeadReminderBatch } from '@/lib/site/unlinked-lead-reminder';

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
 * Web直接申込後、12〜72時間経過しても公式LINE未連携（line_user_id IS NULL）の
 * 新規体験リードへ、公式LINE友だち追加リマインドメールを1回だけ自動送信する日次バッチ。
 */
export async function GET(request: Request) {
    if (!isAuthorizedCronRequest(request)) {
        return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const url = new URL(request.url);
    const dryRun = url.searchParams.get('dryRun') === '1';

    try {
        const result = await runUnlinkedTrialLeadReminderBatch({ dryRun });
        return Response.json({ success: true, ...result });
    } catch (error: any) {
        console.error('[Cron remind-unlinked-trial-leads] Error:', error);
        return Response.json(
            { success: false, error: error?.message || 'Internal Server Error' },
            { status: 500 }
        );
    }
}
