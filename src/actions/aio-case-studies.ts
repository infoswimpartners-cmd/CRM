'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  normalizeStudioUrl,
  resolveAreaLpPath,
  type AioCaseStudyRecord,
  type AioCaseStudyStatus,
} from '@/lib/aio-case-studies';

async function requireAdminUser(): Promise<{ userId: string } | { error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: 'ログインが必要です' };
  }

  const supabaseAdmin = createAdminClient();
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.role !== 'admin') {
    return { error: '管理者権限が必要です' };
  }

  return { userId: user.id };
}

function revalidateCasePaths(record: { slug: string; area_slug: string }) {
  revalidatePath('/admin/aio-cases');
  revalidatePath('/cases');
  revalidatePath(`/cases/${record.slug}`);
  revalidatePath('/sitemap.xml');
  const lpPath = resolveAreaLpPath(record.area_slug);
  if (lpPath) {
    revalidatePath(lpPath);
  }
}

async function updateCaseStudyStatus(
  id: string,
  nextStatus: AioCaseStudyStatus
): Promise<{ success: boolean; caseStudy?: AioCaseStudyRecord; error?: string }> {
  const auth = await requireAdminUser();
  if ('error' in auth) {
    return { success: false, error: auth.error };
  }

  const supabaseAdmin = createAdminClient();
  const updatePayload: Record<string, unknown> = {
    status: nextStatus,
  };
  if (nextStatus === 'published') {
    updatePayload.published_at = new Date().toISOString();
  }

  const { data, error } = await supabaseAdmin
    .from('aio_case_studies')
    .update(updatePayload)
    .eq('id', id)
    .select('*')
    .single();

  if (error || !data) {
    return { success: false, error: error?.message || 'ステータスの更新に失敗しました' };
  }

  const updated = data as AioCaseStudyRecord;
  revalidateCasePaths(updated);

  return { success: true, caseStudy: updated };
}

export async function publishAioCaseStudyAction(id: string) {
  return updateCaseStudyStatus(id, 'published');
}

export async function unpublishAioCaseStudyAction(id: string) {
  return updateCaseStudyStatus(id, 'draft');
}

export async function archiveAioCaseStudyAction(id: string) {
  return updateCaseStudyStatus(id, 'archived');
}

export async function updateAioCaseStudyStudioUrlAction(
  id: string,
  studioUrl: string | null
): Promise<{ success: boolean; caseStudy?: AioCaseStudyRecord; error?: string }> {
  const auth = await requireAdminUser();
  if ('error' in auth) {
    return { success: false, error: auth.error };
  }

  const normalized = normalizeStudioUrl(studioUrl);
  if (normalized.error) {
    return { success: false, error: normalized.error };
  }

  const supabaseAdmin = createAdminClient();
  const { data, error } = await supabaseAdmin
    .from('aio_case_studies')
    .update({ studio_url: normalized.url })
    .eq('id', id)
    .select('*')
    .single();

  if (error || !data) {
    return { success: false, error: error?.message || 'STUDIO公開URLの更新に失敗しました' };
  }

  const updated = data as AioCaseStudyRecord;
  revalidateCasePaths(updated);

  return { success: true, caseStudy: updated };
}

export async function deleteAioCaseStudyAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const auth = await requireAdminUser();
  if ('error' in auth) {
    return { success: false, error: auth.error };
  }

  const supabaseAdmin = createAdminClient();
  const { data: existing } = await supabaseAdmin
    .from('aio_case_studies')
    .select('slug, area_slug')
    .eq('id', id)
    .maybeSingle();

  const { error } = await supabaseAdmin
    .from('aio_case_studies')
    .delete()
    .eq('id', id);

  if (error) {
    return { success: false, error: error.message };
  }

  if (existing) {
    revalidateCasePaths(existing);
  } else {
    revalidatePath('/admin/aio-cases');
  }

  return { success: true };
}
