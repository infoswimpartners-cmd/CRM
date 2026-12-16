'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
    getSingleMemberPendingBillingPreview,
    runSingleMemberMonthlyBilling,
    type SingleMemberPendingBillingPreview,
    type SingleMonthlyBillingRunResult,
} from '@/lib/single-monthly-billing'

async function verifyAdminOrOwner(): Promise<{ ok: true } | { ok: false; error: string }> {
    const supabase = await createClient()
    const {
        data: { user },
        error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
        return { ok: false, error: '認証情報が確認できませんでした。再ログインしてください。' }
    }

    const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    if (profileError || (profile?.role !== 'admin' && profile?.role !== 'owner')) {
        return { ok: false, error: '管理者権限が必要です。' }
    }

    return { ok: true }
}

/**
 * 単発・非月額サブスク会員の未請求・未報告プレビューを取得する
 */
export async function fetchSingleMemberPendingBilling(): Promise<{
    success: boolean
    data?: SingleMemberPendingBillingPreview
    error?: string
}> {
    try {
        const auth = await verifyAdminOrOwner()
        if (!auth.ok) {
            return { success: false, error: auth.error }
        }

        const preview = await getSingleMemberPendingBillingPreview()
        return {
            success: true,
            data: JSON.parse(JSON.stringify(preview)) as SingleMemberPendingBillingPreview,
        }
    } catch (error: any) {
        console.error('[fetchSingleMemberPendingBilling] Error:', error)
        return {
            success: false,
            error: error?.message || '未請求データの取得に失敗しました',
        }
    }
}

/**
 * 管理画面から単発・非月額サブスク会員の前月分まとめ請求を手動実行する
 */
export async function triggerSingleMemberBilling(params: {
    studentIds?: string[]
    force?: boolean
}): Promise<{
    success: boolean
    result?: SingleMonthlyBillingRunResult
    error?: string
}> {
    try {
        const auth = await verifyAdminOrOwner()
        if (!auth.ok) {
            return { success: false, error: auth.error }
        }

        const result = await runSingleMemberMonthlyBilling({
            studentIds: params.studentIds,
            force: params.force ?? true,
        })

        revalidatePath('/admin/approvals')
        revalidatePath('/admin/payments')
        revalidatePath('/customers')

        return {
            success: true,
            result: JSON.parse(JSON.stringify(result)) as SingleMonthlyBillingRunResult,
        }
    } catch (error: any) {
        console.error('[triggerSingleMemberBilling] Error:', error)
        return {
            success: false,
            error: error?.message || '請求処理の実行に失敗しました',
        }
    }
}
