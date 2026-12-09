import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { runAreaLpOptimizationPipeline } from '@/lib/site/area-lp-optimizer';

/**
 * エリアLP継続自動最適化 Cron API（週次および日次連携）
 * - CRM申込データ（最寄駅・お悩み・年齢層・兄弟ペア比率）＋GSC＋GA4を集計し、
 *   全24エリアLPの最適化プロファイルを更新したうえでISRキャッシュを再検証します。
 */
export async function GET(request: Request) {
    try {
        const cronSecret = process.env.CRON_SECRET;
        if (cronSecret) {
            const authHeader = request.headers.get('authorization');
            if (authHeader !== `Bearer ${cronSecret}`) {
                return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
            }
        }

        const result = await runAreaLpOptimizationPipeline();

        // エリアLP全ルートおよび公開トップのISRキャッシュを更新
        try {
            revalidatePath('/personal_swim/[area]', 'page');
            revalidatePath('/site', 'page');
        } catch (revalErr) {
            console.warn('[Cron optimize-area-lps] revalidatePath warning:', revalErr);
        }

        return NextResponse.json(result);
    } catch (err: any) {
        console.error('[Cron optimize-area-lps Error]:', err);
        return NextResponse.json(
            { success: false, error: err?.message || 'Optimization failed' },
            { status: 500 }
        );
    }
}
