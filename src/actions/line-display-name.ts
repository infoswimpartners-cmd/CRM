'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    LineDisplayNameTaskRecord,
    LineDisplayNameTaskStatus,
} from '@/lib/line-display-name'
import { isMissingDisplayNameTasksTableError } from '@/lib/line-display-name-service'

export interface LineDisplayNameTaskCounts {
    pending: number
    completed: number
    failed: number
    total: number
}

export interface GetLineDisplayNameTasksResult {
    success: boolean
    tasks: LineDisplayNameTaskRecord[]
    counts: LineDisplayNameTaskCounts
    migrationRequired?: boolean
    error?: string
}

function getErrorMessage(err: unknown, fallback: string): string {
    if (err instanceof Error && err.message) return err.message
    if (err && typeof err === 'object' && 'message' in err) {
        const msg = String((err as { message?: unknown }).message || '')
        if (msg) return msg
    }
    return fallback
}

async function verifyAdminRole() {
    try {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            return { isAuthorized: false, user: null }
        }

        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        return {
            isAuthorized: profile?.role === 'admin' || profile?.role === 'owner',
            user,
        }
    } catch (err) {
        console.warn('[verifyAdminRole] error:', err)
        return { isAuthorized: false, user: null }
    }
}

/**
 * 公式LINE表示名変更タスク一覧と件数サマリーを取得する（管理者専用）
 */
export async function getLineDisplayNameTasksAction(filter?: {
    status?: LineDisplayNameTaskStatus | 'all'
}): Promise<GetLineDisplayNameTasksResult> {
    const emptyCounts: LineDisplayNameTaskCounts = {
        pending: 0,
        completed: 0,
        failed: 0,
        total: 0,
    }

    const { isAuthorized } = await verifyAdminRole()
    if (!isAuthorized) {
        return {
            success: false,
            tasks: [],
            counts: emptyCounts,
            error: '管理者権限が必要です',
        }
    }

    try {
        const supabaseAdmin = createAdminClient()
        const targetStatus = filter?.status || 'pending'

        let tasksQuery = supabaseAdmin
            .from('line_display_name_tasks')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(500)

        if (targetStatus !== 'all') {
            tasksQuery = tasksQuery.eq('status', targetStatus)
        }

        const [tasksRes, statusCountsRes] = await Promise.all([
            tasksQuery,
            supabaseAdmin
                .from('line_display_name_tasks')
                .select('status'),
        ])

        if (tasksRes.error) {
            if (isMissingDisplayNameTasksTableError(tasksRes.error)) {
                return {
                    success: false,
                    tasks: [],
                    counts: emptyCounts,
                    migrationRequired: true,
                    error: 'line_display_name_tasks テーブルがまだ作成されていません。Supabase マイグレーションを適用してください。',
                }
            }
            return {
                success: false,
                tasks: [],
                counts: emptyCounts,
                error: tasksRes.error.message,
            }
        }

        const counts: LineDisplayNameTaskCounts = { ...emptyCounts }
        if (!statusCountsRes.error && Array.isArray(statusCountsRes.data)) {
            for (const row of statusCountsRes.data) {
                counts.total += 1
                if (row.status === 'pending') counts.pending += 1
                else if (row.status === 'completed') counts.completed += 1
                else if (row.status === 'failed') counts.failed += 1
            }
        }

        const rawTasks = (tasksRes.data || []) as LineDisplayNameTaskRecord[]

        // PostgREST リレーションキャッシュ依存を回避するため、students を別クエリ + Map で結合
        const studentIds = Array.from(
            new Set(
                rawTasks
                    .map((t) => t.student_id)
                    .filter((id): id is string => typeof id === 'string' && id.length > 0)
            )
        )

        const studentMap = new Map<
            string,
            { id: string; full_name: string | null; student_number: string | null; status: string | null }
        >()

        if (studentIds.length > 0) {
            const { data: studentsData } = await supabaseAdmin
                .from('students')
                .select('id, full_name, student_number, status')
                .in('id', studentIds)

            for (const s of studentsData || []) {
                studentMap.set(s.id, s)
            }
        }

        const enrichedTasks: LineDisplayNameTaskRecord[] = rawTasks.map((task) => {
            const student = task.student_id ? studentMap.get(task.student_id) : undefined
            return {
                ...task,
                student_number: student?.student_number || null,
                current_student_status: student?.status || null,
            }
        })

        return {
            success: true,
            tasks: enrichedTasks,
            counts,
        }
    } catch (err: unknown) {
        console.error('[getLineDisplayNameTasksAction] Error:', err)
        return {
            success: false,
            tasks: [],
            counts: emptyCounts,
            error: getErrorMessage(err, '変更リストの取得に失敗しました'),
        }
    }
}

/**
 * 指定タスクを「完了」に更新する（管理者専用）
 */
export async function markLineDisplayNameTaskCompletedAction(
    taskId: string
): Promise<{ success: boolean; error?: string }> {
    const { isAuthorized, user } = await verifyAdminRole()
    if (!isAuthorized || !user) {
        return { success: false, error: '管理者権限が必要です' }
    }

    const cleanId = (taskId || '').trim()
    if (!cleanId) {
        return { success: false, error: 'タスクIDが不正です' }
    }

    try {
        const supabaseAdmin = createAdminClient()
        const nowIso = new Date().toISOString()
        const { error } = await supabaseAdmin
            .from('line_display_name_tasks')
            .update({
                status: 'completed',
                processed_at: nowIso,
                processed_by: user.id,
                error_message: null,
                updated_at: nowIso,
            })
            .eq('id', cleanId)

        if (error) {
            return { success: false, error: error.message }
        }

        revalidatePath('/admin/line-display-names')
        return { success: true }
    } catch (err: unknown) {
        console.error('[markLineDisplayNameTaskCompletedAction] Error:', err)
        return { success: false, error: getErrorMessage(err, '完了処理に失敗しました') }
    }
}

/**
 * 選択した複数の未処理タスクを一括で「完了」に更新する（管理者専用）
 */
export async function bulkCompleteLineDisplayNameTasksAction(
    taskIds: string[]
): Promise<{ success: boolean; updatedCount: number; error?: string }> {
    const { isAuthorized, user } = await verifyAdminRole()
    if (!isAuthorized || !user) {
        return { success: false, updatedCount: 0, error: '管理者権限が必要です' }
    }

    const cleanIds = Array.from(
        new Set((taskIds || []).map((id) => id.trim()).filter(Boolean))
    )
    if (cleanIds.length === 0) {
        return { success: false, updatedCount: 0, error: '完了対象が選択されていません' }
    }

    try {
        const supabaseAdmin = createAdminClient()
        const nowIso = new Date().toISOString()
        const { data, error } = await supabaseAdmin
            .from('line_display_name_tasks')
            .update({
                status: 'completed',
                processed_at: nowIso,
                processed_by: user.id,
                error_message: null,
                updated_at: nowIso,
            })
            .in('id', cleanIds)
            .eq('status', 'pending')
            .select('id')

        if (error) {
            return { success: false, updatedCount: 0, error: error.message }
        }

        revalidatePath('/admin/line-display-names')
        return {
            success: true,
            updatedCount: Array.isArray(data) ? data.length : cleanIds.length,
        }
    } catch (err: unknown) {
        console.error('[bulkCompleteLineDisplayNameTasksAction] Error:', err)
        return { success: false, updatedCount: 0, error: getErrorMessage(err, '一括完了処理に失敗しました') }
    }
}

/**
 * 指定タスクを「失敗」に更新する（管理者専用）
 */
export async function markLineDisplayNameTaskFailedAction(
    taskId: string,
    errorMessage?: string
): Promise<{ success: boolean; error?: string }> {
    const { isAuthorized, user } = await verifyAdminRole()
    if (!isAuthorized || !user) {
        return { success: false, error: '管理者権限が必要です' }
    }

    const cleanId = (taskId || '').trim()
    if (!cleanId) {
        return { success: false, error: 'タスクIDが不正です' }
    }

    try {
        const supabaseAdmin = createAdminClient()
        const nowIso = new Date().toISOString()
        const { error } = await supabaseAdmin
            .from('line_display_name_tasks')
            .update({
                status: 'failed',
                processed_at: nowIso,
                processed_by: user.id,
                error_message: errorMessage?.trim() || null,
                updated_at: nowIso,
            })
            .eq('id', cleanId)

        if (error) {
            return { success: false, error: error.message }
        }

        revalidatePath('/admin/line-display-names')
        return { success: true }
    } catch (err: unknown) {
        console.error('[markLineDisplayNameTaskFailedAction] Error:', err)
        return { success: false, error: getErrorMessage(err, '失敗状態の更新に失敗しました') }
    }
}

/**
 * 完了・失敗タスクを「未処理」に戻す（管理者専用）
 */
export async function reopenLineDisplayNameTaskAction(
    taskId: string
): Promise<{ success: boolean; error?: string }> {
    const { isAuthorized, user } = await verifyAdminRole()
    if (!isAuthorized || !user) {
        return { success: false, error: '管理者権限が必要です' }
    }

    const cleanId = (taskId || '').trim()
    if (!cleanId) {
        return { success: false, error: 'タスクIDが不正です' }
    }

    try {
        const supabaseAdmin = createAdminClient()
        const { data: targetTask, error: fetchError } = await supabaseAdmin
            .from('line_display_name_tasks')
            .select('id, line_user_id, status')
            .eq('id', cleanId)
            .maybeSingle()

        if (fetchError || !targetTask) {
            return { success: false, error: '対象タスクが見つかりません' }
        }

        // 部分ユニーク制約（line_user_id に対して pending は最大1件）の事前チェック
        const { data: existingPending } = await supabaseAdmin
            .from('line_display_name_tasks')
            .select('id')
            .eq('line_user_id', targetTask.line_user_id)
            .eq('status', 'pending')
            .neq('id', cleanId)
            .maybeSingle()

        if (existingPending) {
            return {
                success: false,
                error: '同一LINEユーザーに既に未処理タスクが存在するため、未処理に戻せません',
            }
        }

        const nowIso = new Date().toISOString()
        const { error } = await supabaseAdmin
            .from('line_display_name_tasks')
            .update({
                status: 'pending',
                processed_at: null,
                processed_by: null,
                error_message: null,
                updated_at: nowIso,
            })
            .eq('id', cleanId)

        if (error) {
            return { success: false, error: error.message }
        }

        revalidatePath('/admin/line-display-names')
        return { success: true }
    } catch (err: unknown) {
        console.error('[reopenLineDisplayNameTaskAction] Error:', err)
        return { success: false, error: getErrorMessage(err, '未処理への差し戻しに失敗しました') }
    }
}
