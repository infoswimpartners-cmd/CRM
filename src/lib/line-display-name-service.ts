import { createAdminClient } from '@/lib/supabase/admin';
import {
    DisplayNameSyncSnapshot,
    LINE_STATUS_CATEGORY_LABELS,
    LineDisplayNameTaskRecord,
    LineDisplayNameTriggerReason,
    LineStatusCategory,
    buildLineDisplayName,
    evaluateDisplayNameSyncTrigger,
    isValidOfficialLineUserId,
} from '@/lib/line-display-name';

export interface EnqueueLineDisplayNameTaskParams {
    studentId?: string | null;
    leadId?: string | null;
    lineUserId: string;
    targetName: string;
    targetDisplayName: string;
    statusCategory: LineStatusCategory | null;
    triggerReason: LineDisplayNameTriggerReason;
    dedupeAgainstLatestCompleted?: boolean;
}

export interface EnqueueLineDisplayNameTaskResult {
    success: boolean;
    action: 'created' | 'updated' | 'skipped';
    task?: LineDisplayNameTaskRecord | null;
    error?: string;
}

export interface SupabaseQueryResult<T = unknown> {
    data: T | null;
    error: { code?: unknown; message?: string; details?: unknown } | null;
}

export interface SupabaseTableQuery
    extends PromiseLike<SupabaseQueryResult<Record<string, unknown>[]>> {
    select: (columns?: string) => SupabaseTableQuery;
    insert: (values: Record<string, unknown>) => SupabaseTableQuery;
    update: (values: Record<string, unknown>) => SupabaseTableQuery;
    eq: (column: string, value: unknown) => SupabaseTableQuery;
    neq: (column: string, value: unknown) => SupabaseTableQuery;
    order: (column: string, options?: { ascending?: boolean }) => SupabaseTableQuery;
    limit: (count: number) => SupabaseTableQuery;
    maybeSingle: () => Promise<SupabaseQueryResult<Record<string, unknown>>>;
}

export interface SupabaseClientLike {
    from: (table: string) => SupabaseTableQuery;
}

export interface LineDisplayNameServiceOptions {
    supabase?: SupabaseClientLike;
}

function getErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (error && typeof error === 'object' && 'message' in error) {
        return String((error as { message?: unknown }).message || '');
    }
    return '';
}

export function isMissingDisplayNameTasksTableError(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false;
    const err = error as { code?: unknown; message?: unknown; details?: unknown };
    const code = String(err.code || '');
    const msg = `${String(err.message || '')} ${String(err.details || '')}`.toLowerCase();
    if (code === '42P01' || code === 'PGRST205') return true;
    return (
        msg.includes('line_display_name_tasks') &&
        (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('could not find'))
    );
}

async function fetchCoachBotIds(supabase: SupabaseClientLike): Promise<Set<string>> {
    const coachBotIds = new Set<string>();
    try {
        const res = await supabase
            .from('line_bot_configs')
            .select('bot_id');
        if (!res?.error && Array.isArray(res?.data)) {
            for (const row of res.data) {
                if (row?.bot_id && typeof row.bot_id === 'string') {
                    coachBotIds.add(row.bot_id.trim());
                }
            }
        }
    } catch {
        // コーチボットID取得失敗時は形式チェック・公式ボットID除外で安全に継続
    }
    return coachBotIds;
}

export async function resolveCoachName(
    supabase: SupabaseClientLike,
    coachId?: string | null
): Promise<string | null> {
    const cleanCoachId = (coachId || '').trim();
    if (!cleanCoachId) return null;
    try {
        const { data, error } = await supabase
            .from('profiles')
            .select('full_name')
            .eq('id', cleanCoachId)
            .maybeSingle();
        if (error || !data) return null;
        return typeof data.full_name === 'string' ? data.full_name : null;
    } catch {
        return null;
    }
}

const KNOWN_STATUS_PREFIX_REGEX = new RegExp(
    `^【(?:${[...Object.values(LINE_STATUS_CATEGORY_LABELS)]
        .sort((a, b) => b.length - a.length)
        .join('|')})】`
);

/**
 * status_category に応じた【ステータス】プレフィックスを targetDisplayName 先頭に付与する（冪等）
 */
function applyStatusCategoryPrefix(
    targetDisplayName: string,
    statusCategory: LineStatusCategory | null
): string {
    const clean = (targetDisplayName || '').trim();
    if (!clean) return '';
    const statusLabel = statusCategory ? LINE_STATUS_CATEGORY_LABELS[statusCategory] : null;
    if (!statusLabel) return clean;
    const withoutPrefix = clean.replace(KNOWN_STATUS_PREFIX_REGEX, '').trim();
    return `【${statusLabel}】${withoutPrefix}`;
}

async function updateExistingPendingTask(
    supabase: SupabaseClientLike,
    existing: LineDisplayNameTaskRecord,
    params: EnqueueLineDisplayNameTaskParams
): Promise<EnqueueLineDisplayNameTaskResult> {
    const nowIso = new Date().toISOString();
    const resolvedStatusCategory = params.statusCategory ?? existing.status_category ?? null;
    const normalizedTargetDisplayName = applyStatusCategoryPrefix(
        params.targetDisplayName,
        resolvedStatusCategory
    );
    const updatePayload = {
        student_id: params.studentId ?? existing.student_id ?? null,
        lead_id: params.leadId ?? existing.lead_id ?? null,
        target_name: params.targetName.trim(),
        target_display_name: normalizedTargetDisplayName,
        status_category: resolvedStatusCategory,
        trigger_reason: params.triggerReason,
        error_message: null,
        updated_at: nowIso,
    };

    const { data: updated, error: updateError } = await supabase
        .from('line_display_name_tasks')
        .update(updatePayload)
        .eq('id', existing.id)
        .select('*')
        .maybeSingle();

    if (updateError) {
        if (isMissingDisplayNameTasksTableError(updateError)) {
            console.warn('[LineDisplayName] line_display_name_tasks table is not migrated yet. Skipping update.');
            return { success: false, action: 'skipped', error: updateError.message };
        }
        console.error('[LineDisplayName] Failed to update pending task:', updateError);
        return { success: false, action: 'skipped', error: updateError.message };
    }

    return {
        success: true,
        action: 'updated',
        task: (updated as unknown as LineDisplayNameTaskRecord) || { ...existing, ...updatePayload },
    };
}

/**
 * 表示名変更タスクをキューへ登録する（同一 line_user_id に未処理タスクがある場合は上書き更新）
 */
export async function enqueueLineDisplayNameTask(
    params: EnqueueLineDisplayNameTaskParams,
    options?: LineDisplayNameServiceOptions
): Promise<EnqueueLineDisplayNameTaskResult> {
    const supabase = (options?.supabase || createAdminClient()) as unknown as SupabaseClientLike;
    const cleanLineUserId = (params.lineUserId || '').trim();
    const cleanTargetName = (params.targetName || '').trim();
    const cleanTargetDisplayName = applyStatusCategoryPrefix(
        params.targetDisplayName,
        params.statusCategory
    );

    if (!cleanLineUserId || !cleanTargetName || !cleanTargetDisplayName) {
        return { success: false, action: 'skipped', error: 'Missing required display name task fields' };
    }

    try {
        const coachBotIds = await fetchCoachBotIds(supabase);
        if (!isValidOfficialLineUserId(cleanLineUserId, coachBotIds)) {
            console.warn(`[LineDisplayName] Skipping non-official or invalid line_user_id: ${cleanLineUserId}`);
            return { success: false, action: 'skipped', error: 'Invalid or non-official line_user_id' };
        }

        // 1. 同一人物（line_user_id）に未処理タスクが存在するか確認
        const { data: existingPending, error: fetchError } = await supabase
            .from('line_display_name_tasks')
            .select('*')
            .eq('line_user_id', cleanLineUserId)
            .eq('status', 'pending')
            .maybeSingle();

        if (fetchError) {
            if (isMissingDisplayNameTasksTableError(fetchError)) {
                console.warn('[LineDisplayName] line_display_name_tasks table is not migrated yet. Skipping enqueue.');
                return { success: false, action: 'skipped', error: fetchError.message };
            }
            console.error('[LineDisplayName] Failed to check existing pending task:', fetchError);
            return { success: false, action: 'skipped', error: fetchError.message };
        }

        if (existingPending) {
            return await updateExistingPendingTask(
                supabase,
                existingPending as unknown as LineDisplayNameTaskRecord,
                params
            );
        }

        // 2. 直近の完了済みタスクと完全同一の内容での再送信（申込連打等）は重複生成しない
        if (params.triggerReason === 'name_confirmed' && params.dedupeAgainstLatestCompleted) {
            const { data: latestCompleted } = await supabase
                .from('line_display_name_tasks')
                .select('id, target_display_name, status_category')
                .eq('line_user_id', cleanLineUserId)
                .eq('status', 'completed')
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();

            if (
                latestCompleted &&
                latestCompleted.target_display_name === cleanTargetDisplayName &&
                (latestCompleted.status_category || null) === (params.statusCategory || null)
            ) {
                return { success: true, action: 'skipped', task: null };
            }
        }

        // 3. 新規未処理タスクを作成
        const nowIso = new Date().toISOString();
        const insertPayload = {
            student_id: params.studentId || null,
            lead_id: params.leadId || null,
            line_user_id: cleanLineUserId,
            target_name: cleanTargetName,
            target_display_name: cleanTargetDisplayName,
            status_category: params.statusCategory,
            trigger_reason: params.triggerReason,
            status: 'pending' as const,
            error_message: null,
            created_at: nowIso,
            updated_at: nowIso,
            processed_at: null,
            processed_by: null,
        };

        const { data: inserted, error: insertError } = await supabase
            .from('line_display_name_tasks')
            .insert(insertPayload)
            .select('*')
            .maybeSingle();

        if (insertError) {
            if (isMissingDisplayNameTasksTableError(insertError)) {
                console.warn('[LineDisplayName] line_display_name_tasks table is not migrated yet. Skipping insert.');
                return { success: false, action: 'skipped', error: insertError.message };
            }

            // 競合時（部分ユニークインデックス違反 23505）は既存未処理タスクを取得して上書き更新
            if (String(insertError.code || '') === '23505') {
                const { data: concurrentPending } = await supabase
                    .from('line_display_name_tasks')
                    .select('*')
                    .eq('line_user_id', cleanLineUserId)
                    .eq('status', 'pending')
                    .maybeSingle();

                if (concurrentPending) {
                    return await updateExistingPendingTask(
                        supabase,
                        concurrentPending as unknown as LineDisplayNameTaskRecord,
                        params
                    );
                }
            }

            console.error('[LineDisplayName] Failed to insert pending task:', insertError);
            return { success: false, action: 'skipped', error: insertError.message };
        }

        return {
            success: true,
            action: 'created',
            task: (inserted as unknown as LineDisplayNameTaskRecord) || null,
        };
    } catch (err: unknown) {
        console.error('[LineDisplayName] Unexpected error in enqueueLineDisplayNameTask:', err);
        return { success: false, action: 'skipped', error: getErrorMessage(err) || 'Unexpected error' };
    }
}

export interface SyncStudentDisplayNameInput {
    studentId: string;
    leadId?: string | null;
    prev: {
        name?: string | null;
        lineUserId?: string | null;
        status?: string | null;
        coachId?: string | null;
        coachName?: string | null;
    } | null;
    next: {
        name?: string | null;
        lineUserId?: string | null;
        status?: string | null;
        coachId?: string | null;
        coachName?: string | null;
    };
    explicitNameConfirmed?: boolean;
    dedupeAgainstLatestCompleted?: boolean;
}

/**
 * students の更新・作成結果から公式LINE表示名変更タスクを同期する（非ブロッキング）
 */
export async function syncLineDisplayNameForStudent(
    input: SyncStudentDisplayNameInput,
    options?: LineDisplayNameServiceOptions
): Promise<EnqueueLineDisplayNameTaskResult> {
    try {
        const supabase = (options?.supabase || createAdminClient()) as unknown as SupabaseClientLike;
        const nextLineUserId = (input.next.lineUserId || '').trim();
        if (!nextLineUserId) {
            return { success: true, action: 'skipped', task: null };
        }

        const coachBotIds = await fetchCoachBotIds(supabase);
        let resolvedCoachName = input.next.coachName;
        if (resolvedCoachName === undefined && input.next.coachId) {
            resolvedCoachName = await resolveCoachName(supabase, input.next.coachId);
        }

        const prevSnapshot: DisplayNameSyncSnapshot | null = input.prev
            ? {
                  name: input.prev.name,
                  lineUserId: input.prev.lineUserId,
                  status: input.prev.status,
                  coachId: input.prev.coachId,
                  coachName: input.prev.coachName,
                  source: 'student',
              }
            : null;

        const nextSnapshot: DisplayNameSyncSnapshot = {
            name: input.next.name,
            lineUserId: input.next.lineUserId,
            status: input.next.status,
            coachId: input.next.coachId,
            coachName: resolvedCoachName ?? null,
            source: 'student',
        };

        const evaluation = evaluateDisplayNameSyncTrigger({
            prev: prevSnapshot,
            next: nextSnapshot,
            explicitNameConfirmed: input.explicitNameConfirmed,
            coachBotIds,
        });

        if (!evaluation.shouldEnqueue || !evaluation.triggerReason) {
            return { success: true, action: 'skipped', task: null };
        }

        const targetDisplayName = buildLineDisplayName(
            evaluation.targetName,
            resolvedCoachName ?? null,
            evaluation.statusCategory
        );

        return await enqueueLineDisplayNameTask(
            {
                studentId: input.studentId,
                leadId: input.leadId || null,
                lineUserId: evaluation.lineUserId,
                targetName: evaluation.targetName,
                targetDisplayName,
                statusCategory: evaluation.statusCategory,
                triggerReason: evaluation.triggerReason,
                dedupeAgainstLatestCompleted: input.dedupeAgainstLatestCompleted,
            },
            { supabase }
        );
    } catch (err: unknown) {
        console.error('[LineDisplayName] syncLineDisplayNameForStudent failed (non-blocking):', err);
        return { success: false, action: 'skipped', error: getErrorMessage(err) || 'Unexpected error' };
    }
}

export interface SyncLeadDisplayNameInput {
    leadId: string;
    studentId?: string | null;
    prev: {
        name?: string | null;
        lineUserId?: string | null;
        status?: string | null;
        coachId?: string | null;
        coachName?: string | null;
    } | null;
    next: {
        name?: string | null;
        lineUserId?: string | null;
        status?: string | null;
        coachId?: string | null;
        coachName?: string | null;
    };
    explicitNameConfirmed?: boolean;
    dedupeAgainstLatestCompleted?: boolean;
}

/**
 * leads の更新・作成結果から公式LINE表示名変更タスクを同期する（非ブロッキング）
 */
export async function syncLineDisplayNameForLead(
    input: SyncLeadDisplayNameInput,
    options?: LineDisplayNameServiceOptions
): Promise<EnqueueLineDisplayNameTaskResult> {
    try {
        const supabase = (options?.supabase || createAdminClient()) as unknown as SupabaseClientLike;
        const nextLineUserId = (input.next.lineUserId || '').trim();
        if (!nextLineUserId) {
            return { success: true, action: 'skipped', task: null };
        }

        // 「手動完了」は案件一覧から非表示にする運用操作（assigned_coach_idに管理者IDが入る）のため対象外
        if ((input.next.status || '').trim() === '手動完了') {
            return { success: true, action: 'skipped', task: null };
        }

        const coachBotIds = await fetchCoachBotIds(supabase);
        let resolvedCoachName = input.next.coachName;
        if (resolvedCoachName === undefined && input.next.coachId) {
            resolvedCoachName = await resolveCoachName(supabase, input.next.coachId);
        }

        const prevSnapshot: DisplayNameSyncSnapshot | null = input.prev
            ? {
                  name: input.prev.name,
                  lineUserId: input.prev.lineUserId,
                  status: input.prev.status,
                  coachId: input.prev.coachId,
                  coachName: input.prev.coachName,
                  source: 'lead',
              }
            : null;

        const nextSnapshot: DisplayNameSyncSnapshot = {
            name: input.next.name,
            lineUserId: input.next.lineUserId,
            status: input.next.status,
            coachId: input.next.coachId,
            coachName: resolvedCoachName ?? null,
            source: 'lead',
        };

        const evaluation = evaluateDisplayNameSyncTrigger({
            prev: prevSnapshot,
            next: nextSnapshot,
            explicitNameConfirmed: input.explicitNameConfirmed,
            coachBotIds,
        });

        if (!evaluation.shouldEnqueue || !evaluation.triggerReason) {
            return { success: true, action: 'skipped', task: null };
        }

        const targetDisplayName = buildLineDisplayName(
            evaluation.targetName,
            resolvedCoachName ?? null,
            evaluation.statusCategory
        );

        return await enqueueLineDisplayNameTask(
            {
                studentId: input.studentId || null,
                leadId: input.leadId,
                lineUserId: evaluation.lineUserId,
                targetName: evaluation.targetName,
                targetDisplayName,
                statusCategory: evaluation.statusCategory,
                triggerReason: evaluation.triggerReason,
                dedupeAgainstLatestCompleted: input.dedupeAgainstLatestCompleted,
            },
            { supabase }
        );
    } catch (err: unknown) {
        console.error('[LineDisplayName] syncLineDisplayNameForLead failed (non-blocking):', err);
        return { success: false, action: 'skipped', error: getErrorMessage(err) || 'Unexpected error' };
    }
}
