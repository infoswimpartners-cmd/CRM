import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    syncUserGoogleCalendarToPortal,
    getUserCalendarSyncStatus,
    registerUserCalendarWatch,
} from '@/lib/google-calendar-sync'

export const dynamic = 'force-dynamic'

/**
 * 定期バッチによるGoogleカレンダー双方向同期 ＆ Watchチャンネル自動延長（管理者＋全連携済みコーチ対象）
 */
export async function GET(request: Request) {
    try {
        const authHeader = request.headers.get('authorization')
        const cronSecret = process.env.CRON_SECRET
        if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
            return new NextResponse('Unauthorized', { status: 401 })
        }

        const supabaseAdmin = createAdminClient()

        // Googleカレンダー連携済みの全ユーザー（管理者・コーチ）を取得
        const { data: linkedUsers } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, role')
            .not('google_refresh_token', 'is', null)

        const twoDaysMs = 48 * 60 * 60 * 1000
        const results: any[] = []
        let hasAnyChanges = false

        for (const u of linkedUsers || []) {
            try {
                const status = await getUserCalendarSyncStatus(supabaseAdmin, u.id)
                let watchRenewed = false

                if (!status.watchActive || !status.watchExpiration || status.watchExpiration - Date.now() < twoDaysMs) {
                    const watchRes = await registerUserCalendarWatch(supabaseAdmin, u.id)
                    watchRenewed = watchRes.success
                }

                const syncResult = await syncUserGoogleCalendarToPortal(supabaseAdmin, u.id)
                if (syncResult.updatedCount > 0 || syncResult.deletedCount > 0 || syncResult.createdCount > 0) {
                    hasAnyChanges = true
                }

                results.push({
                    userId: u.id,
                    name: u.full_name,
                    role: u.role,
                    watchRenewed,
                    syncResult,
                })
            } catch (err: any) {
                results.push({
                    userId: u.id,
                    name: u.full_name,
                    error: err.message,
                })
            }
        }

        if (hasAnyChanges) {
            revalidatePath('/admin/schedule')
            revalidatePath('/coach/schedule')
        }

        return NextResponse.json({
            success: true,
            processedCount: results.length,
            results,
        })
    } catch (error: any) {
        console.error('[Cron GCal Sync] Error:', error)
        return NextResponse.json({ success: false, error: error.message }, { status: 500 })
    }
}
