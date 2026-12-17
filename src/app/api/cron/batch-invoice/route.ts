import { NextRequest, NextResponse } from 'next/server'
import { runSingleMemberMonthlyBilling } from '@/lib/single-monthly-billing'

export const dynamic = 'force-dynamic'

/**
 * 単発会員（年額サブスク／非サブスク）の前月分まとめ請求エンドポイント
 * クエリパラメータ:
 * - dryRun=true: 書き込みを行わず対象プレビューのみ返却
 * - force=true: 1〜4日の間でも強制的に前月分を精算
 */
export async function GET(req: NextRequest) {
    const authHeader = req.headers.get('authorization')
    if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const searchParams = req.nextUrl.searchParams
        const dryRun = searchParams.get('dryRun') === 'true'
        const force = searchParams.get('force') === 'true'

        const result = await runSingleMemberMonthlyBilling({
            dryRun,
            force,
        })

        return NextResponse.json(result)
    } catch (error: any) {
        console.error('[BatchInvoice] Fatal Error:', error)
        return NextResponse.json(
            { success: false, error: error?.message || '一括請求処理に失敗しました' },
            { status: 500 }
        )
    }
}
