'use server';

import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { getCachedMemberData } from '@/lib/member-data';

/**
 * 単一のお知らせを既読として記録する（認証セッション由来のstudent.idのみ対象）
 */
export async function markAnnouncementAsRead(
    announcementId: string
): Promise<{ success?: boolean; error?: string }> {
    try {
        if (!announcementId || typeof announcementId !== 'string') {
            return { error: 'お知らせIDが正しくありません。' };
        }

        const { user, student } = await getCachedMemberData();
        if (!user) {
            return { error: 'セッションが有効ではありません。' };
        }
        if (!student?.id) {
            return { error: '会員情報が見つかりません。' };
        }

        const supabaseAdmin = createAdminClient();
        const { error } = await supabaseAdmin
            .from('member_announcement_reads')
            .upsert(
                {
                    student_id: student.id,
                    announcement_id: announcementId,
                    read_at: new Date().toISOString(),
                },
                { onConflict: 'student_id,announcement_id' }
            );

        if (error) {
            console.error('[announcements action] markAnnouncementAsRead error:', error);
            return { error: '既読状態の更新に失敗しました。' };
        }

        revalidatePath('/member/news');
        revalidatePath('/member/dashboard');
        revalidatePath('/member', 'layout');

        return { success: true };
    } catch (err) {
        console.error('[announcements action] markAnnouncementAsRead unexpected error:', err);
        return { error: '通信エラーが発生しました。' };
    }
}

/**
 * 会員向けお知らせをすべて既読にする
 */
export async function markAllMemberAnnouncementsAsRead(): Promise<{
    success?: boolean;
    error?: string;
}> {
    try {
        const { user, student } = await getCachedMemberData();
        if (!user) {
            return { error: 'セッションが有効ではありません。' };
        }
        if (!student?.id) {
            return { error: '会員情報が見つかりません。' };
        }

        const supabaseAdmin = createAdminClient();
        const { data: memberAnnouncements, error: fetchError } = await supabaseAdmin
            .from('announcements')
            .select('id')
            .in('audience', ['member', 'all']);

        if (fetchError) {
            console.error('[announcements action] fetch error:', fetchError);
            return { error: 'お知らせの取得に失敗しました。' };
        }

        const ids = (memberAnnouncements || []).map((a: any) => a.id).filter(Boolean);
        if (ids.length === 0) {
            return { success: true };
        }

        const nowIso = new Date().toISOString();
        const rows = ids.map((id: string) => ({
            student_id: student.id,
            announcement_id: id,
            read_at: nowIso,
        }));

        const { error: upsertError } = await supabaseAdmin
            .from('member_announcement_reads')
            .upsert(rows, { onConflict: 'student_id,announcement_id' });

        if (upsertError) {
            console.error('[announcements action] markAllMemberAnnouncementsAsRead error:', upsertError);
            return { error: '既読処理に失敗しました。' };
        }

        revalidatePath('/member/news');
        revalidatePath('/member/dashboard');
        revalidatePath('/member', 'layout');

        return { success: true };
    } catch (err) {
        console.error('[announcements action] unexpected error:', err);
        return { error: '通信エラーが発生しました。' };
    }
}
