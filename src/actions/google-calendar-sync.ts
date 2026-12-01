'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    syncAdminGoogleCalendarToPortal,
    registerAdminCalendarWatch,
    stopAdminCalendarWatch,
    getAdminCalendarSyncStatus,
} from '@/lib/google-calendar-sync'

async function assertAdmin() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) throw new Error('認証が必要です')

    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    if (profile?.role !== 'admin') {
        throw new Error('管理者権限が必要です')
    }
    return user
}

/**
 * 管理者画面から即時にGoogleカレンダーの変更をポータルへ取り込む
 */
export async function triggerAdminCalendarSyncAction() {
    try {
        await assertAdmin()
        const supabaseAdmin = createAdminClient()
        const result = await syncAdminGoogleCalendarToPortal(supabaseAdmin)

        if (result.success) {
            revalidatePath('/admin/schedule')
            revalidatePath('/coach/schedule')
            revalidatePath('/customers')
        }
        return result
    } catch (error: any) {
        return {
            success: false,
            updatedCount: 0,
            deletedCount: 0,
            createdCount: 0,
            skippedCount: 0,
            error: error.message || '同期に失敗しました',
        }
    }
}

/**
 * リアルタイム双方向同期（Google Push通知）を有効化・再登録
 */
export async function enableAdminCalendarWatchAction() {
    try {
        await assertAdmin()
        const supabaseAdmin = createAdminClient()
        return await registerAdminCalendarWatch(supabaseAdmin)
    } catch (error: any) {
        return { success: false, error: error.message || '有効化に失敗しました' }
    }
}

/**
 * リアルタイム双方向同期（Google Push通知）を停止
 */
export async function disableAdminCalendarWatchAction() {
    try {
        await assertAdmin()
        const supabaseAdmin = createAdminClient()
        const ok = await stopAdminCalendarWatch(supabaseAdmin)
        return { success: ok }
    } catch (error: any) {
        return { success: false, error: error.message || '停止に失敗しました' }
    }
}

/**
 * 双方向同期ステータス取得
 */
export async function getAdminCalendarSyncStatusAction() {
    try {
        await assertAdmin()
        const supabaseAdmin = createAdminClient()
        const status = await getAdminCalendarSyncStatus(supabaseAdmin)
        return { success: true, ...status }
    } catch (error: any) {
        return {
            success: false,
            watchActive: false,
            watchExpiration: null,
            lastSync: null,
            error: error.message,
        }
    }
}
