import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  isAuthorizedAioApiRequest,
  resolveUniqueCaseStudySlug,
  revalidateAioCaseStudyPaths,
} from '@/lib/aio-api-auth';
import {
  normalizeStudioUrl,
  parseExternalAioCaseStudyInput,
  type AioCaseStudyRecord,
} from '@/lib/aio-case-studies';

export const dynamic = 'force-dynamic';

const createExternalCaseSchema = z
  .object({
    raw_text: z.string().max(20000).optional(),
    title: z.string().max(200).optional(),
    slug: z.string().max(120).optional(),
    area_slug: z.string().max(64).optional(),
    area_label: z.string().max(64).optional(),
    target_profile: z.string().max(64).optional(),
    meta_description: z.string().max(500).optional(),
    fact_summary: z
      .object({
        age_grade: z.string().optional(),
        before_issue: z.string().optional(),
        facility_type: z.string().optional(),
        sessions_count: z.string().optional(),
        period: z.string().optional(),
        after_result: z.string().optional(),
      })
      .optional(),
    body_sections: z
      .object({
        before_challenge: z.string().optional(),
        coach_analysis_and_approach: z.string().optional(),
        after_change: z.string().optional(),
        parent_voice: z.string().optional(),
      })
      .optional(),
    faq_items: z
      .array(
        z.object({
          question: z.string().min(1),
          answer: z.string().min(1),
        })
      )
      .optional(),
    source_record_id: z.string().min(1).max(200).optional(),
    studio_url: z.string().max(500).nullable().optional(),
    status: z.enum(['draft', 'published', 'archived']).optional(),
    auto_publish: z.boolean().optional(),
  })
  .refine(
    (data) =>
      Boolean(
        data.raw_text?.trim() ||
          data.title?.trim() ||
          data.body_sections?.before_challenge?.trim() ||
          data.body_sections?.coach_analysis_and_approach?.trim() ||
          data.body_sections?.after_change?.trim()
      ),
    {
      message: 'raw_text、title、または body_sections のいずれかを指定してください',
    }
  );

/**
 * GET /api/aio/case-studies
 * 登録済みAIO事例一覧を取得する（status / area_slug / limit で絞り込み可）
 */
export async function GET(request: NextRequest) {
  if (!(await isAuthorizedAioApiRequest(request))) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = request.nextUrl;
    const statusParam = searchParams.get('status')?.trim();
    const areaSlugParam = searchParams.get('area_slug')?.trim();
    const rawLimit = Number(searchParams.get('limit') || '50');
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 200) : 50;

    if (statusParam && !['draft', 'published', 'archived'].includes(statusParam)) {
      return NextResponse.json(
        { success: false, error: 'status は draft / published / archived のいずれかを指定してください' },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();
    let query = supabaseAdmin
      .from('aio_case_studies')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (statusParam) {
      query = query.eq('status', statusParam);
    }
    if (areaSlugParam) {
      query = query.eq('area_slug', areaSlugParam);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json(
        { success: false, error: '事例一覧の取得に失敗しました' },
        { status: 500 }
      );
    }

    const caseStudies = (data || []) as AioCaseStudyRecord[];
    return NextResponse.json({
      success: true,
      count: caseStudies.length,
      caseStudies,
    });
  } catch (err: unknown) {
    console.error('[AIO Case Studies GET] Unexpected error:', err);
    return NextResponse.json({ success: false, error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST /api/aio/case-studies
 * Gemini Ultra / うみ等で生成済みのAIO事例テキストまたはJSONを外部API課金なしで直接登録する
 */
export async function POST(request: NextRequest) {
  if (!(await isAuthorizedAioApiRequest(request))) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = createExternalCaseSchema.safeParse(rawBody);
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
    const normalizedUrl = normalizeStudioUrl(input.studio_url);
    if (normalizedUrl.error) {
      return NextResponse.json(
        { success: false, error: normalizedUrl.error },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();
    const sourceRecordId = input.source_record_id?.trim() || null;
    if (sourceRecordId) {
      const { data: existingBySource } = await supabaseAdmin
        .from('aio_case_studies')
        .select('id, slug, status')
        .eq('source_record_id', sourceRecordId)
        .maybeSingle();

      if (existingBySource) {
        return NextResponse.json(
          {
            success: false,
            error: '同一の元データ（source_record_id）から既に事例が登録されています',
            existing: existingBySource,
          },
          { status: 409 }
        );
      }
    }

    const { draft, qualityWarnings } = parseExternalAioCaseStudyInput({
      rawText: input.raw_text,
      title: input.title,
      slug: input.slug,
      areaSlug: input.area_slug,
      areaLabel: input.area_label,
      targetProfile: input.target_profile,
      metaDescription: input.meta_description,
      factSummary: input.fact_summary,
      bodySections: input.body_sections,
      faqItems: input.faq_items,
    });

    const finalSlug = await resolveUniqueCaseStudySlug(supabaseAdmin, draft.slug);
    const resolvedStatus =
      input.status ?? (input.auto_publish ? 'published' : 'draft');
    const publishedAt = resolvedStatus === 'published' ? new Date().toISOString() : null;

    const { data: savedRow, error: insertError } = await supabaseAdmin
      .from('aio_case_studies')
      .insert({
        source_record_id: sourceRecordId,
        slug: finalSlug,
        area_slug: draft.area_slug,
        area_label: draft.area_label,
        target_profile: draft.target_profile,
        title: draft.title,
        meta_description: draft.meta_description,
        fact_summary: draft.fact_summary,
        body_sections: draft.body_sections,
        faq_items: draft.faq_items,
        studio_url: normalizedUrl.url,
        status: resolvedStatus,
        published_at: publishedAt,
      })
      .select('*')
      .single();

    if (insertError || !savedRow) {
      console.error('[AIO Case Studies POST] Failed to insert:', insertError);
      return NextResponse.json(
        { success: false, error: '事例データの保存に失敗しました' },
        { status: 500 }
      );
    }

    const savedRecord = savedRow as AioCaseStudyRecord;
    revalidateAioCaseStudyPaths(savedRecord);

    return NextResponse.json(
      {
        success: true,
        generationSource: 'external_import',
        qualityWarnings,
        caseStudy: savedRecord,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error('[AIO Case Studies POST] Unexpected error:', err);
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
