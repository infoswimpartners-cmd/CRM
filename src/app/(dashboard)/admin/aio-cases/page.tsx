import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  AioCaseStudiesManager,
  type LessonCandidateSummary,
} from '@/components/admin/aio/AioCaseStudiesManager';
import type { AioCaseStudyRecord } from '@/lib/aio-case-studies';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminAioCasesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const supabaseAdmin = createAdminClient();
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.role !== 'admin') {
    redirect('/coach');
  }

  const [{ data: casesData }, { data: lessonsData }] = await Promise.all([
    supabaseAdmin
      .from('aio_case_studies')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200),
    supabaseAdmin
      .from('lessons')
      .select('id, lesson_date, location, feedback_good, feedback_next, menu_description')
      .is('cancelled_at', null)
      .order('lesson_date', { ascending: false })
      .limit(30),
  ]);

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6">
      <AioCaseStudiesManager
        initialCases={(casesData || []) as AioCaseStudyRecord[]}
        recentLessons={(lessonsData || []) as LessonCandidateSummary[]}
      />
    </div>
  );
}
