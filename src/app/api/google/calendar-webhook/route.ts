import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { syncAdminGoogleCalendarToPortal } from '@/lib/google-calendar-sync'

export const dynamic = 'force-dynamic'

/**
 * Google Calendar API Push通知（Webhook）受信エンドポイント
 * カレンダー側で予定が変更・追加・削除された際、Googleから即座に呼び出される
 */
export async function POST(request: Request) {
    try {
        const channelToken = request.headers.get('x-goog-channel-token') || ''
        const resourceState = request.headers.get('x-goog-resource-state') || ''

        const supabaseAdmin = createAdminClient()

        // 検証用トークンの一致確認
        const { data: secretRow } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', 'gcal_admin_watch_secret')
            .maybeSingle()

        if (!secretRow?.value || channelToken !== secretRow.value) {
            console.warn('[GCal Webhook] Invalid channel token received')
            return new NextResponse('Unauthorized', { status: 401 })
        }

        // 初回登録確認（syncイベント）
        if (resourceState === 'sync') {
            console.log('[GCal Webhook] Channel sync confirmed')
            return NextResponse.json({ ok: true, state: 'sync' })
        }

        // イベント更新・削除・作成（exists 等）時に差分同期を実行
        const result = await syncAdminGoogleCalendarToPortal(supabaseAdmin)
        console.log('[GCal Webhook] Sync completed:', result)

        if (result.updatedCount > 0 || result.deletedCount > 0 || result.createdCount > 0) {
            revalidatePath('/admin/schedule')
            revalidatePath('/coach/schedule')
            revalidatePath('/customers')
        }

        return NextResponse.json({ ok: true, result })
    } catch (error: any) {
        console.error('[GCal Webhook] Error:', error)
        // Googleに無限リトライされないよう、致命的エラー以外は200で受け流す
        return NextResponse.json({ ok: false, error: error.message }, { status: 200 })
    }
}
