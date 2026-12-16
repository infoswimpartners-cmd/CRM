'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { getCachedMemberData } from '@/lib/member-data';

export interface ToggleHomePracticeResult {
    success?: boolean;
    error?: string;
    stepNumber?: number;
    homePracticeDone?: boolean;
    homePracticeDoneAt?: string | null;
}

/**
 * おうち・お風呂の1分プチ練習「やってみた！」状態を保存するServer Action
 * studentIdはクライアントから受け取らず、必ず認証セッション由来のstudent.idを使用する。
 */
export async function toggleHomePracticeDone(
    stepNumber: number,
    done: boolean
): Promise<ToggleHomePracticeResult> {
    try {
        if (!Number.isInteger(stepNumber) || stepNumber < 1 || stepNumber > 20) {
            return { error: '指定されたステップ番号が正しくありません。' };
        }

        const { user, student } = await getCachedMemberData();
        if (!user) {
            return { error: 'セッションが有効ではありません。再度ログインしてください。' };
        }

        if (!student?.id) {
            return { error: '会員情報が見つかりません。' };
        }

        const nowIso = done ? new Date().toISOString() : null;
        const supabaseAdmin = createAdminClient();

        const { error } = await supabaseAdmin
            .from('student_step_progress')
            .upsert(
                {
                    student_id: student.id,
                    step_number: stepNumber,
                    home_practice_done: Boolean(done),
                    home_practice_done_at: nowIso,
                },
                { onConflict: 'student_id,step_number' }
            );

        if (error) {
            console.error('[steps action] toggleHomePracticeDone error:', error);
            return { error: '保存に失敗しました。時間をおいて再度お試しください。' };
        }

        revalidatePath('/member/skills');
        revalidatePath('/member/dashboard');

        return {
            success: true,
            stepNumber,
            homePracticeDone: Boolean(done),
            homePracticeDoneAt: nowIso,
        };
    } catch (err) {
        console.error('[steps action] toggleHomePracticeDone unexpected error:', err);
        return { error: '通信エラーが発生しました。時間をおいて再度お試しください。' };
    }
}
