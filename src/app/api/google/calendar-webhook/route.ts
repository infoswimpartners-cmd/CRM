import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    syncUserGoogleCalendarToPortal,
    syncAdminGoogleCalendarToPortal,
} from '@/lib/google-calendar-sync'

export const dynamic = 'force-dynamic'

/**
 * Google Calendar API Push通知（Webhook）受信エンドポイント
 * 管理者および全コーチのカレンダー変更通知を受け取り、対象ユーザーの差分同期を即時実行する
 */
export async function POST(request: Request) {
    try {
        const channelId = request.headers.get('x-goog-channel-id') || ''
        const channelToken = request.headers.get('x-goog-channel-token') || ''
        const resourceState = request.headers.get('x-goog-resource-state') || ''

        const supabaseAdmin = createAdminClient()

        // channelId 形式: sp-cal-<uuid>-<8hex> から userId を抽出
        const userMatch = channelId.match(/^sp-cal-([0-9a-f-]{36})-[0-9a-f]+$/i)
        const targetUserId = userMatch?.[1] || null

        if (targetUserId) {
            const { data: secretRow } = await supabaseAdmin
                .from('app_configs')
                .select('value')
                .eq('key', `gcal_watch_secret:${targetUserId}`)
                .maybeSingle()

            if (!secretRow?.value || channelToken !== secretRow.value) {
                console.warn(`[GCal Webhook] Invalid token for user ${targetUserId}`)
                return new NextResponse('Unauthorized', { status: 401 })
            }

            if (resourceState === 'sync') {
                return NextResponse.json({ ok: true, state: 'sync', userId: targetUserId })
            }

            const result = await syncUserGoogleCalendarToPortal(supabaseAdmin, targetUserId)
            console.log(`[GCal Webhook] Sync completed for user ${targetUserId}:`, result)

            if (result.updatedCount > 0 || result.deletedCount > 0 || result.createdCount > 0) {
                revalidatePath('/admin/schedule')
                revalidatePath('/coach/schedule')
                revalidatePath('/customers')
            }

            return NextResponse.json({ ok: true, userId: targetUserId, result })
        }

        // 旧管理者チャンネル形式（sp-admin-cal-...）へのフォールバック
        const { data: legacySecretRow } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', 'gcal_admin_watch_secret')
            .maybeSingle()

        if (!legacySecretRow?.value || channelToken !== legacySecretRow.value) {
            console.warn('[GCal Webhook] Invalid channel token received')
            return new NextResponse('Unauthorized', { status: 401 })
        }

        if (resourceState === 'sync') {
            return NextResponse.json({ ok: true, state: 'sync' })
        }

        const result = await syncAdminGoogleCalendarToPortal(supabaseAdmin)
        if (result.updatedCount > 0 || result.deletedCount > 0 || result.createdCount > 0) {
            revalidatePath('/admin/schedule')
            revalidatePath('/coach/schedule')
            revalidatePath('/customers')
        }

        return NextResponse.json({ ok: true, result })
    } catch (error: any) {
        console.error('[GCal Webhook] Error:', error)
        return NextResponse.json({ ok: false, error: error.message }, { status: 200 })
    }
}
