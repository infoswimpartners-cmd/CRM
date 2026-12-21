import { runLeadProposalDispatcherBatch } from '@/lib/lead-proposal-dispatcher'

export const dynamic = 'force-dynamic'

function isAuthorizedCronRequest(request: Request): boolean {
    const cronSecret = process.env.CRON_SECRET
    if (!cronSecret || cronSecret.trim().length === 0) {
        return false
    }
    const authHeader = request.headers.get('authorization')
    return authHeader === `Bearer ${cronSecret}`
}

/**
 * 体験レッスン日程逆提案システム 定期バッチエンドポイント（15分間隔）
 * - 期限切れ枠の自動失効＋仮押さえカレンダー削除＋コーチ解除通知
 * - 自動送信モード案件の集約ディスパッチ
 * - 未回答かつ公式LINE未返信の顧客への期限前リマインド（最大1回）
 * - 例外エスカレーション（24h無提案 / 48h無反応・全期限切れ）
 */
export async function GET(request: Request) {
    if (!isAuthorizedCronRequest(request)) {
        return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const url = new URL(request.url)
    const dryRun = url.searchParams.get('dryRun') === '1' || url.searchParams.get('dry_run') === 'true'

    try {
        const result = await runLeadProposalDispatcherBatch({ dryRun })
        return Response.json({ success: result.errors.length === 0, ...result })
    } catch (error: any) {
        console.error('[Cron lead-proposal-dispatcher] Error:', error)
        return Response.json(
            { success: false, error: error?.message || 'Internal Server Error' },
            { status: 500 }
        )
    }
}
