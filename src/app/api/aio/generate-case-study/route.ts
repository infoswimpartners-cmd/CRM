import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  isAuthorizedAioApiRequest,
  resolveUniqueCaseStudySlug,
  revalidateAioCaseStudyPaths,
} from '@/lib/aio-api-auth';
import {
  generateAioCaseStudyDraft,
  normalizeStudioUrl,
  parseExternalAioCaseStudyInput,
  type AioCaseStudyRecord,
} from '@/lib/aio-case-studies';

export const dynamic = 'force-dynamic';

const requestBodySchema = z
  .object({
    lesson_id: z.string().uuid().optional(),
    memo: z.string().min(5).max(4000).optional(),
    raw_text: z.string().min(5).max(20000).optional(),
    source_record_id: z.string().min(1).max(200).optional(),
    area_slug: z.string().min(1).max(64).optional(),
    area_label: z.string().min(1).max(64).optional(),
    target_profile: z.string().min(1).max(64).optional(),
    sessions_count: z.string().min(1).max(64).optional(),
    period: z.string().min(1).max(64).optional(),
    facility_type: z.string().min(1).max(100).optional(),
    studio_url: z.string().max(500).nullable().optional(),
    auto_publish: z.boolean().optional().default(false),
  })
  .refine((data) => Boolean(data.lesson_id || data.memo?.trim() || data.raw_text?.trim()), {
    message: 'lesson_id、memo、または raw_text のいずれかを指定してください',
  });

/**
 * 生年月日から匿名年代・学年表現を算出する（個人を特定できる誕生日は出力しない）
 */
function toAnonymousAgeGrade(
  birthDateStr?: string | null,
  gender?: string | null
): string | undefined {
  if (!birthDateStr) return undefined;
  const birth = new Date(birthDateStr);
  if (Number.isNaN(birth.getTime())) return undefined;

  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) {
    age--;
  }

  let gradeLabel = '受講生';
  if (age >= 3 && age <= 5) gradeLabel = '幼児';
  else if (age >= 6 && age <= 12) gradeLabel = `小学生（${Math.max(1, Math.min(6, age - 5))}年生目安）`;
  else if (age >= 13 && age <= 15) gradeLabel = '中学生';
  else if (age >= 16 && age <= 18) gradeLabel = '高校生';
  else if (age >= 19) gradeLabel = `${Math.floor(age / 10) * 10}代`;

  if (gender === '男性' || gender === '女性') {
    const childSuffix = age <= 15 ? (gender === '男性' ? '男児' : '女児') : gender;
    return `${gradeLabel}・${childSuffix}`;
  }
  return gradeLabel;
}

/**
 * テキスト内の主要エリアキーワードから標準 area_slug と area_label を推定する
 */
function inferAreaFromLocationText(locationText?: string | null): {
  areaSlug?: string;
  areaLabel?: string;
} {
  const text = (locationText || '').trim();
  if (!text) return {};
  const rules: Array<{ pattern: RegExp; slug: string; label: string }> = [
    { pattern: /港|芝浦|田町|麻布|六本木|青山|白金/, slug: 'minato', label: '港区' },
    { pattern: /目黒|中目黒|自由が丘|学芸大学/, slug: 'meguro', label: '目黒区' },
    { pattern: /品川|大崎|五反田|大井町|武蔵小山|戸越/, slug: 'shinagawa', label: '品川区' },
    { pattern: /世田谷|三軒茶屋|二子玉川|成城|千歳船橋|用賀/, slug: 'setagaya', label: '世田谷区' },
    { pattern: /渋谷|新宿|代々木|恵比寿/, slug: 'shibuya', label: '渋谷・新宿' },
    { pattern: /江戸川|葛西|西葛西|小岩|船堀/, slug: 'edogawa', label: '江戸川区' },
    { pattern: /浦安|新浦安|舞浜/, slug: 'urayasu', label: '浦安市' },
    { pattern: /市川|本八幡|行徳|妙典/, slug: 'ichikawa', label: '市川市' },
    { pattern: /船橋|西船橋|津田沼/, slug: 'funabashi', label: '船橋市' },
    { pattern: /千葉|幕張|稲毛|美浜/, slug: 'chiba', label: '千葉市' },
    { pattern: /横浜|港北|都筑|青葉|日吉|センター北/, slug: 'yokohama', label: '横浜市' },
    { pattern: /川崎|武蔵小杉|中原|溝の口/, slug: 'kawasaki', label: '川崎・武蔵小杉' },
    { pattern: /金沢八景|磯子|横須賀/, slug: 'hakkei', label: '金沢八景・磯子' },
    { pattern: /八王子|町田|多摩|調布|府中/, slug: 'hachioji', label: '多摩・町田' },
    { pattern: /さいたま|大宮|浦和|川口/, slug: 'saitama', label: 'さいたま・川口' },
  ];

  for (const r of rules) {
    if (r.pattern.test(text)) {
      return { areaSlug: r.slug, areaLabel: r.label };
    }
  }
  return {};
}

/**
 * POST /api/aio/generate-case-study
 * レッスン報告・カルテIDまたは3行指導メモ（あるいは外部生成済み raw_text）から一次情報AIO指導事例を登録する
 */
export async function POST(request: NextRequest) {
  if (!(await isAuthorizedAioApiRequest(request))) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = requestBodySchema.safeParse(rawBody);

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
    const normalizedStudio = normalizeStudioUrl(input.studio_url);
    if (normalizedStudio.error) {
      return NextResponse.json(
        { success: false, error: normalizedStudio.error },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient();

    let sourceRecordId = input.source_record_id?.trim() || null;
    const forbiddenNames: string[] = [];
    let memoParts: string[] = [];
    let inferredArea: { areaSlug?: string; areaLabel?: string } = {};
    let inferredProfile: string | undefined;
    let sessionsCountHint = input.sessions_count?.trim();
    let periodHint = input.period?.trim();
    let facilityTypeHint = input.facility_type?.trim();

    if (input.lesson_id) {
      const { data: lesson, error: lessonErr } = await supabaseAdmin
        .from('lessons')
        .select(
          'id, student_id, student_name, coach_id, lesson_date, location, menu_description, feedback_good, feedback_next, coach_comment'
        )
        .eq('id', input.lesson_id)
        .maybeSingle();

      if (lessonErr || !lesson) {
        return NextResponse.json(
          { success: false, error: '指定されたレッスン報告が見つかりません' },
          { status: 404 }
        );
      }

      if (!sourceRecordId) {
        sourceRecordId = `lesson:${lesson.id}`;
      }

      if (lesson.student_name) {
        forbiddenNames.push(lesson.student_name);
      }

      inferredArea = inferAreaFromLocationText(lesson.location);
      if (lesson.location && !facilityTypeHint) {
        facilityTypeHint = lesson.location.includes('公営') || lesson.location.includes('センター')
          ? '公営温水プール'
          : '屋内温水プール';
      }

      if (lesson.student_id) {
        const [{ data: student }, { data: counseling }, { data: studentLessons }] =
          await Promise.all([
            supabaseAdmin
              .from('students')
              .select('full_name, birth_date, gender')
              .eq('id', lesson.student_id)
              .maybeSingle(),
            supabaseAdmin
              .from('counseling_sheets')
              .select('goals, swimming_experience')
              .eq('student_id', lesson.student_id)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle(),
            supabaseAdmin
              .from('lessons')
              .select('lesson_date')
              .eq('student_id', lesson.student_id)
              .is('cancelled_at', null)
              .order('lesson_date', { ascending: true }),
          ]);

        if (student?.full_name) {
          forbiddenNames.push(student.full_name);
        }

        inferredProfile = toAnonymousAgeGrade(student?.birth_date, student?.gender);

        if (studentLessons && studentLessons.length > 0) {
          if (!sessionsCountHint) {
            sessionsCountHint = `全${studentLessons.length}回（各60分）`;
          }
          if (!periodHint && studentLessons.length >= 2) {
            const firstMs = new Date(studentLessons[0].lesson_date).getTime();
            const lastMs = new Date(
              studentLessons[studentLessons.length - 1].lesson_date
            ).getTime();
            const diffDays = Math.max(1, Math.round((lastMs - firstMs) / (1000 * 60 * 60 * 24)));
            if (diffDays >= 30) {
              periodHint = `約${Math.max(1, Math.round(diffDays / 30))}ヶ月（${diffDays}日間）`;
            } else {
              periodHint = `${diffDays}日間`;
            }
          }
        }

        if (counseling?.goals) {
          memoParts.push(`当初の目標・お悩み: ${counseling.goals}`);
        }
        if (counseling?.swimming_experience) {
          memoParts.push(`受講前経験: ${counseling.swimming_experience}`);
        }
      }

      if (lesson.menu_description) memoParts.push(`指導メニュー: ${lesson.menu_description}`);
      if (lesson.feedback_good) memoParts.push(`できるようになった点: ${lesson.feedback_good}`);
      if (lesson.feedback_next) memoParts.push(`次の課題・アプローチ: ${lesson.feedback_next}`);
      if (lesson.coach_comment) memoParts.push(`コーチ所見: ${lesson.coach_comment}`);
    }

    if (input.memo?.trim()) {
      memoParts.push(input.memo.trim());
    }

    const combinedMemo = memoParts.join('\n').trim();
    if (!combinedMemo && !input.raw_text?.trim()) {
      return NextResponse.json(
        { success: false, error: '事例生成に利用できる指導内容が空です' },
        { status: 400 }
      );
    }

    // source_record_id が指定されている場合は二重生成を防止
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
            error: '同一の元データ（source_record_id）から既に事例が生成されています',
            existing: existingBySource,
          },
          { status: 409 }
        );
      }
    }

    // 外部生成済み raw_text が渡された場合は Gemini API を呼ばずに直接パース・匿名化する
    const generated = input.raw_text?.trim()
      ? (() => {
          const parsedExternal = parseExternalAioCaseStudyInput({
            rawText: input.raw_text,
            areaSlug: input.area_slug?.trim() || inferredArea.areaSlug,
            areaLabel: input.area_label?.trim() || inferredArea.areaLabel,
            targetProfile: input.target_profile?.trim() || inferredProfile,
            factSummary: {
              ...(sessionsCountHint ? { sessions_count: sessionsCountHint } : {}),
              ...(periodHint ? { period: periodHint } : {}),
              ...(facilityTypeHint ? { facility_type: facilityTypeHint } : {}),
            },
            forbiddenNames,
          });
          return {
            draft: parsedExternal.draft,
            generationSource: 'external_import' as const,
            modelUsed: undefined,
            qualityWarnings: parsedExternal.qualityWarnings,
          };
        })()
      : await generateAioCaseStudyDraft({
          anonymizedMemo: combinedMemo,
          areaSlug: input.area_slug?.trim() || inferredArea.areaSlug,
          areaLabel: input.area_label?.trim() || inferredArea.areaLabel,
          targetProfile: input.target_profile?.trim() || inferredProfile,
          sessionsCountHint,
          periodHint,
          facilityTypeHint,
          forbiddenNames,
        });

    // slug 重複を回避（重複時は連番付与）
    const finalSlug = await resolveUniqueCaseStudySlug(supabaseAdmin, generated.draft.slug);

    const nowIso = new Date().toISOString();
    const shouldPublish = Boolean(input.auto_publish);
    const insertPayload = {
      source_record_id: sourceRecordId,
      slug: finalSlug,
      area_slug: generated.draft.area_slug,
      area_label: generated.draft.area_label,
      target_profile: generated.draft.target_profile,
      title: generated.draft.title,
      meta_description: generated.draft.meta_description,
      fact_summary: generated.draft.fact_summary,
      body_sections: generated.draft.body_sections,
      faq_items: generated.draft.faq_items,
      studio_url: normalizedStudio.url,
      status: shouldPublish ? 'published' : 'draft',
      published_at: shouldPublish ? nowIso : null,
    };

    const { data: savedRow, error: insertError } = await supabaseAdmin
      .from('aio_case_studies')
      .insert(insertPayload)
      .select('*')
      .single();

    if (insertError || !savedRow) {
      console.error('[AIO Generate] Failed to insert aio_case_studies:', insertError);
      return NextResponse.json(
        { success: false, error: '事例データの保存に失敗しました' },
        { status: 500 }
      );
    }

    const savedRecord = savedRow as AioCaseStudyRecord;

    // 公開状態の場合は確認ページ・エリアLPを再生成（sitemapは対象外）
    if (savedRecord.status === 'published') {
      revalidateAioCaseStudyPaths(savedRecord);
    }

    return NextResponse.json(
      {
        success: true,
        generationSource: generated.generationSource,
        modelUsed: generated.modelUsed || null,
        qualityWarnings: generated.qualityWarnings,
        caseStudy: savedRecord,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error('[AIO Generate] Unexpected error:', err);
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
