import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { runAreaLpOptimizationPipeline } from '@/lib/site/area-lp-optimizer';
import { runWeeklySeoGrowthPipeline } from '@/lib/site/weekly-seo-growth';
import { runWeeklyBusinessExpansionPipeline } from '@/lib/site/business-expansion-analytics';

/**
 * エリアLP継続自動最適化＆週次SEO成長スナップショット Cron API
 * - CRM申込データ（最寄駅・お悩み・年齢層・兄弟ペア比率）＋GSC＋GA4を集計し、
 *   全26エリアLPの最適化プロファイルと週次SEO成長履歴を更新してISRキャッシュを再検証します。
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

        const [areaOptimization, seoGrowth, businessExpansion] = await Promise.all([
            runAreaLpOptimizationPipeline(),
            runWeeklySeoGrowthPipeline(),
            runWeeklyBusinessExpansionPipeline(30).catch((err) => {
                console.warn('[Cron optimize-area-lps] businessExpansion warning:', err);
                return {
                    success: false,
                    error: err instanceof Error ? err.message : String(err),
                };
            }),
        ]);

        // エリアLP全ルートおよび公開トップのISRキャッシュを更新
        try {
            revalidatePath('/personal_swim/[area]', 'page');
            revalidatePath('/site', 'page');
        } catch (revalErr) {
            console.warn('[Cron optimize-area-lps] revalidatePath warning:', revalErr);
        }

        return NextResponse.json({
            ...areaOptimization,
            seoGrowth,
            businessExpansion,
        });
    } catch (err: any) {
        console.error('[Cron optimize-area-lps Error]:', err);
        return NextResponse.json(
            { success: false, error: err?.message || 'Optimization failed' },
            { status: 500 }
        );
    }
}
