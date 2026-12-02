'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { MASTER_CACHE_TAGS, revalidateMasterCache } from '@/lib/master-cache'
import { startOfMonth, subMonths, endOfMonth } from 'date-fns'
import { calculateCoachRate, LessonData } from '@/lib/reward-system'
import {
    CoachActivityStatus,
    COACH_ACTIVITY_STATUS_PREFIX,
} from '@/lib/coach-activity-status'

export async function updateCoachRewardAction(coachId: string, distantRewardFee: number) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    // Ensure the user is an admin
    const { data: adminCheck } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    if (adminCheck?.role !== 'admin') {
        return { success: false, error: 'Unauthorized: Admins only' }
    }

    try {
        const { error } = await supabase
            .from('profiles')
            .update({
                distant_reward_fee: distantRewardFee
            })
            .eq('id', coachId)

        if (error) throw error

        revalidatePath(`/admin/coaches/${coachId}`)
        revalidateMasterCache(MASTER_CACHE_TAGS.COACHES)
        return { success: true }
    } catch (error: any) {
        console.error('Update Coach Reward Error:', error)
        return { success: false, error: error.message || 'Failed to update coach reward' }
    }
}

export async function updateCoachLineFriendUrlAction(coachId: string, lineFriendUrl: string) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    // Ensure the user is an admin
    const { data: adminCheck } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    if (adminCheck?.role !== 'admin') {
        return { success: false, error: 'Unauthorized: Admins only' }
    }

    try {
        const { error } = await supabase
            .from('profiles')
            .update({
                line_friend_url: lineFriendUrl || null
            })
            .eq('id', coachId)

        if (error) throw error

        revalidatePath(`/admin/coaches/${coachId}`)
        revalidateMasterCache(MASTER_CACHE_TAGS.COACHES)
        return { success: true }
    } catch (error: any) {
        console.error('Update Coach Line Friend URL Error:', error)
        return { success: false, error: error.message || 'Failed to update coach LINE friend URL' }
    }
}

export async function getCurrentCoachRewardRate(coachId: string) {
    const supabaseAdmin = createAdminClient()

    try {
        // 1. Fetch Profile for role and override rank
        const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('role, override_coach_rank')
            .eq('id', coachId)
            .single()

        const isAdmin = profile?.role === 'admin' || profile?.role === 'owner'
        
        if (isAdmin) {
            return { success: true, rate: 1.0, isAdmin: true }
        }

        // 2. Fetch Lessons for rank calculation (past 3 months)
        const referenceDate = new Date()
        const rankStart = startOfMonth(subMonths(referenceDate, 3))
        const rankEnd = endOfMonth(subMonths(referenceDate, 1))

        const { data: lessons } = await supabaseAdmin
            .from('lessons')
            .select('coach_id, lesson_date')
            .eq('coach_id', coachId)
            .gte('lesson_date', rankStart.toISOString())
            .lte('lesson_date', rankEnd.toISOString())

        const rate = calculateCoachRate(
            coachId, 
            (lessons as any) as LessonData[] || [], 
            referenceDate, 
            profile?.override_coach_rank
        )

        return { success: true, rate, isAdmin: false }
    } catch (error: any) {
        console.error('Error getting coach reward rate:', error)
        return { success: false, error: error.message, rate: 0.5, isAdmin: false }
    }
}

/**
 * コーチの稼働ステータス（「稼働中」／「非稼働」）を更新する
 */
export async function updateCoachActivityStatusAction(
    coachId: string,
    activityStatus: CoachActivityStatus
) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    const supabaseAdmin = createAdminClient()

    // 管理者権限の確認（RLS の影響を避けるため Admin Client で取得）
    const { data: adminCheck } = await supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    if (adminCheck?.role !== 'admin' && adminCheck?.role !== 'owner') {
        return { success: false, error: 'Unauthorized: Admins only' }
    }

    if (activityStatus !== 'active' && activityStatus !== 'inactive') {
        return { success: false, error: 'Invalid activity status' }
    }

    try {
        // app_configs テーブルへ永続化（DBマイグレーション未適用環境でも即座に反映するため）
        const { error: configError } = await supabaseAdmin
            .from('app_configs')
            .upsert(
                {
                    key: `${COACH_ACTIVITY_STATUS_PREFIX}${coachId}`,
                    value: activityStatus,
                    description: 'コーチ稼働ステータス（active: 稼働中 / inactive: 非稼働）',
                    updated_at: new Date().toISOString(),
                },
                { onConflict: 'key' }
            )

        if (configError) throw configError

        // profiles テーブルの activity_status カラムにも同期を試行（未適用の場合は無視）
        const { error: profileError } = await supabaseAdmin
            .from('profiles')
            .update({ activity_status: activityStatus })
            .eq('id', coachId)

        if (profileError) {
            console.warn(
                '[updateCoachActivityStatusAction] profiles.activity_status sync skipped:',
                profileError.message
            )
        }

        revalidatePath('/admin/coaches')
        revalidatePath(`/admin/coaches/${coachId}`)

        return { success: true, activityStatus }
    } catch (error: any) {
        console.error('Update Coach Activity Status Error:', error)
        return {
            success: false,
            error: error.message || '稼働ステータスの更新に失敗しました',
        }
    }
}
