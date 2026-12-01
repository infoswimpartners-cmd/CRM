import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    syncAdminGoogleCalendarToPortal,
    getAdminCalendarSyncStatus,
    registerAdminCalendarWatch,
} from '@/lib/google-calendar-sync'

export const dynamic = 'force-dynamic'

/**
 * 定期バッチによるGoogleカレンダー双方向同期 ＆ Watchチャンネル自動延長
 */
export async function GET(request: Request) {
    try {
        const authHeader = request.headers.get('authorization')
        const cronSecret = process.env.CRON_SECRET
        if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
            return new NextResponse('Unauthorized', { status: 401 })
        }

        const supabaseAdmin = createAdminClient()

        // 1. Watchチャンネルの有効期限を確認し、未設定または48時間以内に切れる場合は自動更新
        const status = await getAdminCalendarSyncStatus(supabaseAdmin)
        const twoDaysMs = 48 * 60 * 60 * 1000
        let watchRenewed = false

        if (!status.watchActive || !status.watchExpiration || status.watchExpiration - Date.now() < twoDaysMs) {
            const watchRes = await registerAdminCalendarWatch(supabaseAdmin)
            watchRenewed = watchRes.success
        }

        // 2. 差分同期を実行（Webhook取りこぼし対策）
        const syncResult = await syncAdminGoogleCalendarToPortal(supabaseAdmin)

        if (syncResult.updatedCount > 0 || syncResult.deletedCount > 0 || syncResult.createdCount > 0) {
            revalidatePath('/admin/schedule')
            revalidatePath('/coach/schedule')
        }

        return NextResponse.json({
            success: true,
            watchRenewed,
            syncResult,
        })
    } catch (error: any) {
        console.error('[Cron GCal Sync] Error:', error)
        return NextResponse.json({ success: false, error: error.message }, { status: 500 })
    }
}
