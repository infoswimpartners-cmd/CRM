'use server';

import { createAdminClient } from '@/lib/supabase/admin';
import { revalidatePath, revalidateTag } from 'next/cache';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getCachedAppConfig, MASTER_CACHE_TAGS } from '@/lib/master-cache';

/**
 * 設定値を取得する（共通キャッシュ経由）
 */
export async function getAppConfig(key: string): Promise<string | null> {
  try {
    return await getCachedAppConfig(key);
  } catch (err) {
    console.error(`getAppConfig catch error (${key}):`, err);
    return null;
  }
}

/**
 * 設定値を更新する（管理者のみ）
 */
export async function updateAppConfig(key: string, value: string, description?: string): Promise<{ success: boolean; error?: string }> {
  try {
    // 管理者チェック
    const { createClient } = await import('@/lib/supabase/server');
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    // ユーザーがいない、または管理者でない場合はエラー
    // (Next-Authのセッションも確認すべきだが、一旦Supabase AuthのRoleを優先)
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user?.id || '')
      .single();

    if (profile?.role !== 'admin') {
      return { success: false, error: '管理者権限が必要です。' };
    }

    const supabaseAdmin = createAdminClient();
    
    const upsertData: any = { key, value, updated_at: new Date().toISOString() };
    if (description) upsertData.description = description;

    const { error } = await supabaseAdmin
      .from('app_configs')
      .upsert(upsertData);

    if (error) {
      console.error(`updateAppConfig error (${key}):`, error);
      return { success: false, error: '設定の更新に失敗しました。' };
    }

    // app_configs タグのキャッシュを即時失効させる（Next.js 16 の2引数シグネチャ準拠）
    revalidateTag(MASTER_CACHE_TAGS.APP_CONFIGS, { expire: 0 });

    // 全体レイアウトへの過剰な revalidatePath('/', 'layout') をやめ、影響するルートのみ再検証する
    if (key.startsWith('enroll_')) {
      revalidatePath('/enroll');
      revalidatePath('/member/billing');
      revalidatePath('/admin/masters/membership-types');
    } else if (key.startsWith('trio_')) {
      revalidatePath('/trio');
      revalidatePath('/admin/trio');
    } else if (key.startsWith('sales_targets')) {
      revalidatePath('/admin/analytics');
    } else if (key.startsWith('terms_')) {
      revalidatePath('/member/billing');
      revalidatePath('/enroll');
    } else {
      revalidatePath('/admin/settings');
    }
    return { success: true };
  } catch (err) {
    console.error(`updateAppConfig catch error (${key}):`, err);
    return { success: false, error: '通信エラーが発生しました。' };
  }
}
