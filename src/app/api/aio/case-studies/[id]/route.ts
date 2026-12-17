import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  isAuthorizedAioApiRequest,
  revalidateAioCaseStudyPaths,
} from '@/lib/aio-api-auth';
import {
  normalizeStudioUrl,
  type AioCaseStudyRecord,
} from '@/lib/aio-case-studies';

export const dynamic = 'force-dynamic';

const uuidSchema = z.string().uuid();

const patchCaseStudySchema = z
  .object({
    status: z.enum(['draft', 'published', 'archived']).optional(),
    studio_url: z.string().max(500).nullable().optional(),
    title: z.string().min(1).max(200).optional(),
    meta_description: z.string().min(1).max(500).optional(),
    area_slug: z.string().min(1).max(64).optional(),
    area_label: z.string().min(1).max(64).optional(),
    target_profile: z.string().min(1).max(64).optional(),
    fact_summary: z
      .object({
        age_grade: z.string(),
        before_issue: z.string(),
        facility_type: z.string(),
        sessions_count: z.string(),
        period: z.string(),
        after_result: z.string(),
      })
      .optional(),
    body_sections: z
      .object({
        before_challenge: z.string(),
        coach_analysis_and_approach: z.string(),
        after_change: z.string(),
        parent_voice: z.string(),
      })
      .optional(),
    faq_items: z
      .array(
        z.object({
          question: z.string(),
          answer: z.string(),
        })
      )
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: '更新項目を1つ以上指定してください',
  });

/**
 * PATCH /api/aio/case-studies/[id]
 * 事例のステータス（draft / published / archived）、studio_url、および各テキスト項目を更新する
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthorizedAioApiRequest(request))) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json(
        { success: false, error: '不正な事例IDです' },
        { status: 400 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = patchCaseStudySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Validation failed',
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const updatePayload: Record<string, unknown> = {};

    if (input.studio_url !== undefined) {
      const normalized = normalizeStudioUrl(input.studio_url);
      if (normalized.error) {
        return NextResponse.json(
          { success: false, error: normalized.error },
          { status: 400 }
        );
      }
      updatePayload.studio_url = normalized.url;
    }

    if (input.title !== undefined) updatePayload.title = input.title.trim();
    if (input.meta_description !== undefined) {
      updatePayload.meta_description = input.meta_description.trim();
    }
    if (input.area_slug !== undefined) updatePayload.area_slug = input.area_slug.trim();
    if (input.area_label !== undefined) updatePayload.area_label = input.area_label.trim();
    if (input.target_profile !== undefined) {
      updatePayload.target_profile = input.target_profile.trim();
    }
    if (input.fact_summary !== undefined) updatePayload.fact_summary = input.fact_summary;
    if (input.body_sections !== undefined) updatePayload.body_sections = input.body_sections;
    if (input.faq_items !== undefined) updatePayload.faq_items = input.faq_items;

    const supabaseAdmin = createAdminClient();
    const { data: existing, error: fetchError } = await supabaseAdmin
      .from('aio_case_studies')
      .select('id, published_at')
      .eq('id', id)
      .maybeSingle();

    if (fetchError) {
      return NextResponse.json(
        { success: false, error: '対象事例の取得に失敗しました' },
        { status: 500 }
      );
    }
    if (!existing) {
      return NextResponse.json(
        { success: false, error: '指定された事例が見つかりません' },
        { status: 404 }
      );
    }

    if (input.status !== undefined) {
      updatePayload.status = input.status;
      if (input.status === 'published') {
        updatePayload.published_at = existing.published_at || new Date().toISOString();
      }
    }

    const { data: updatedRow, error: updateError } = await supabaseAdmin
      .from('aio_case_studies')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single();

    if (updateError || !updatedRow) {
      console.error('[AIO Case Studies PATCH] Failed to update:', updateError);
      return NextResponse.json(
        { success: false, error: '事例の更新に失敗しました' },
        { status: 500 }
      );
    }

    const updatedRecord = updatedRow as AioCaseStudyRecord;
    revalidateAioCaseStudyPaths(updatedRecord);

    return NextResponse.json({
      success: true,
      caseStudy: updatedRecord,
    });
  } catch (err: unknown) {
    console.error('[AIO Case Studies PATCH] Unexpected error:', err);
    return NextResponse.json({ success: false, error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * DELETE /api/aio/case-studies/[id]
 * 指定されたAIO事例を削除する
 */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthorizedAioApiRequest(request))) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      return NextResponse.json(
        { success: false, error: '不正な事例IDです' },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();
    const { data: existing } = await supabaseAdmin
      .from('aio_case_studies')
      .select('id, slug, area_slug')
      .eq('id', id)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json(
        { success: false, error: '指定された事例が見つかりません' },
        { status: 404 }
      );
    }

    const { error: deleteError } = await supabaseAdmin
      .from('aio_case_studies')
      .delete()
      .eq('id', id);

    if (deleteError) {
      return NextResponse.json(
        { success: false, error: '事例の削除に失敗しました' },
        { status: 500 }
      );
    }

    revalidateAioCaseStudyPaths(existing);
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error('[AIO Case Studies DELETE] Unexpected error:', err);
    return NextResponse.json({ success: false, error: 'Internal Server Error' }, { status: 500 });
  }
}
