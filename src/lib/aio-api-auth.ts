import { revalidatePath } from 'next/cache';
import type { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import {
  resolveAreaLpPath,
  sanitizeSlug,
  verifyCronBearerToken,
} from '@/lib/aio-case-studies';

/**
 * AIO管理・連携API向けの認証チェック（CRON_SECRET Bearer または admin セッション）
 */
export async function isAuthorizedAioApiRequest(request: NextRequest): Promise<boolean> {
  if (verifyCronBearerToken(request.headers.get('authorization'))) {
    return true;
  }

  try {
    const supabaseServer = await createClient();
    const {
      data: { user },
    } = await supabaseServer.auth.getUser();
    if (!user) return false;

    const supabaseAdmin = createAdminClient();
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();

    return profile?.role === 'admin';
  } catch {
    return false;
  }
}

/**
 * 事例関連ページおよび動的サイトマップのキャッシュを再検証する
 */
export function revalidateAioCaseStudyPaths(record: { slug: string; area_slug: string }): void {
  revalidatePath('/admin/aio-cases');
  revalidatePath('/cases');
  revalidatePath(`/cases/${record.slug}`);
  revalidatePath('/sitemap.xml');
  const lpPath = resolveAreaLpPath(record.area_slug);
  if (lpPath) {
    revalidatePath(lpPath);
  }
}

/**
 * aio_case_studies テーブル上で重複しない一意な slug を決定する
 */
export async function resolveUniqueCaseStudySlug(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  rawSlug: string
): Promise<string> {
  const baseSlug = sanitizeSlug(rawSlug);
  let finalSlug = baseSlug;

  for (let suffix = 2; suffix <= 20; suffix++) {
    const { data: existingSlug } = await supabaseAdmin
      .from('aio_case_studies')
      .select('id')
      .eq('slug', finalSlug)
      .maybeSingle();
    if (!existingSlug) {
      return finalSlug;
    }
    finalSlug = sanitizeSlug(`${baseSlug}-${suffix}`);
  }

  return sanitizeSlug(`${baseSlug}-${Date.now().toString(36)}`);
}
