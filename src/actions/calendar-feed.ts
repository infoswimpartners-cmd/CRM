'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { randomBytes } from 'crypto'

const CONFIG_PREFIX = 'coach_ical_token:'

/**
 * ログイン中のコーチ専用のiCalendar購読トークンを取得（未発行の場合は新規生成）
 */
export async function getOrCreateCoachCalendarTokenAction(): Promise<{
    success: boolean
    token?: string
    error?: string
}> {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()

        if (!user) {
            return { success: false, error: '認証が必要です' }
        }

        const supabaseAdmin = createAdminClient()
        const configKey = `${CONFIG_PREFIX}${user.id}`

        const { data: existing, error: fetchError } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', configKey)
            .maybeSingle()

        if (fetchError) {
            console.error('[getOrCreateCoachCalendarTokenAction] Fetch error:', fetchError)
            return { success: false, error: 'トークンの取得に失敗しました' }
        }

        if (existing?.value) {
            return { success: true, token: existing.value }
        }

        // 新規トークン発行（48文字の安全なランダム16進文字列）
        const newToken = randomBytes(24).toString('hex')
        const { error: upsertError } = await supabaseAdmin
            .from('app_configs')
            .upsert({
                key: configKey,
                value: newToken,
                description: `コーチ用iCalendar購読トークン (${user.id})`,
                updated_at: new Date().toISOString()
            }, { onConflict: 'key' })

        if (upsertError) {
            console.error('[getOrCreateCoachCalendarTokenAction] Upsert error:', upsertError)
            return { success: false, error: 'トークンの発行に失敗しました' }
        }

        return { success: true, token: newToken }
    } catch (error: any) {
        console.error('[getOrCreateCoachCalendarTokenAction] Error:', error)
        return { success: false, error: error.message || 'エラーが発生しました' }
    }
}

/**
 * コーチ専用のiCalendar購読トークンを再発行（古いURLを無効化）
 */
export async function regenerateCoachCalendarTokenAction(): Promise<{
    success: boolean
    token?: string
    error?: string
}> {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()

        if (!user) {
            return { success: false, error: '認証が必要です' }
        }

        const supabaseAdmin = createAdminClient()
        const configKey = `${CONFIG_PREFIX}${user.id}`
        const newToken = randomBytes(24).toString('hex')

        const { error: upsertError } = await supabaseAdmin
            .from('app_configs')
            .upsert({
                key: configKey,
                value: newToken,
                description: `コーチ用iCalendar購読トークン (${user.id})`,
                updated_at: new Date().toISOString()
            }, { onConflict: 'key' })

        if (upsertError) {
            console.error('[regenerateCoachCalendarTokenAction] Upsert error:', upsertError)
            return { success: false, error: 'トークンの再発行に失敗しました' }
        }

        return { success: true, token: newToken }
    } catch (error: any) {
        console.error('[regenerateCoachCalendarTokenAction] Error:', error)
        return { success: false, error: error.message || 'エラーが発生しました' }
    }
}
