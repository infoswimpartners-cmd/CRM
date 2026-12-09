-- =============================================================================
-- 会員マイページ：お知らせ（社内分離・既読管理）＆ホームページ記事（generated_articles）連動
-- 非破壊・べき等マイグレーション
-- =============================================================================

-- 1. announcements テーブル拡張（公開対象・カテゴリ分離）
-- 既存レコードはすべてデフォルト 'coach' となり、社内連絡の会員側誤露出を防止します
ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS audience text NOT NULL DEFAULT 'coach' CHECK (audience IN ('coach', 'member', 'all')),
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'notice' CHECK (category IN ('notice', 'campaign', 'schedule', 'important'));

COMMENT ON COLUMN public.announcements.audience IS '公開対象（coach: コーチ向け社内 / member: 会員マイページ向け / all: 両方）';
COMMENT ON COLUMN public.announcements.category IS 'お知らせカテゴリ（notice / campaign / schedule / important）';

-- 2. member_announcement_reads テーブル新設（会員ごとの既読ログ）
CREATE TABLE IF NOT EXISTS public.member_announcement_reads (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id uuid REFERENCES public.students(id) ON DELETE CASCADE NOT NULL,
  announcement_id uuid REFERENCES public.announcements(id) ON DELETE CASCADE NOT NULL,
  read_at timestamptz DEFAULT now() NOT NULL,
  UNIQUE(student_id, announcement_id)
);

COMMENT ON TABLE public.member_announcement_reads IS '会員マイページのお知らせ既読管理ログ';

ALTER TABLE public.member_announcement_reads ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'member_announcement_reads'
      AND policyname = 'Students can view own announcement reads'
  ) THEN
    CREATE POLICY "Students can view own announcement reads"
      ON public.member_announcement_reads
      FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.students s
          WHERE s.id = member_announcement_reads.student_id
            AND (s.auth_user_id = (SELECT auth.uid()) OR s.line_user_id = (SELECT auth.uid())::text)
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'member_announcement_reads'
      AND policyname = 'Students can insert own announcement reads'
  ) THEN
    CREATE POLICY "Students can insert own announcement reads"
      ON public.member_announcement_reads
      FOR INSERT
      TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.students s
          WHERE s.id = member_announcement_reads.student_id
            AND (s.auth_user_id = (SELECT auth.uid()) OR s.line_user_id = (SELECT auth.uid())::text)
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'member_announcement_reads'
      AND policyname = 'Admins can manage member announcement reads'
  ) THEN
    CREATE POLICY "Admins can manage member announcement reads"
      ON public.member_announcement_reads
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid())
            AND p.role = 'admin'
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (SELECT auth.uid())
            AND p.role = 'admin'
        )
      );
  END IF;
END $$;

GRANT SELECT, INSERT ON public.member_announcement_reads TO authenticated;

-- 3. generated_articles テーブル拡張（会員マイページ掲載フラグ・パーソナライズ対象属性）
ALTER TABLE public.generated_articles
  ADD COLUMN IF NOT EXISTS show_in_member_portal boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS target_stages integer[],
  ADD COLUMN IF NOT EXISTS target_age_groups text[];

COMMENT ON COLUMN public.generated_articles.show_in_member_portal IS '会員マイページのお役立ち記事に表示するかどうか';
COMMENT ON COLUMN public.generated_articles.target_stages IS '推薦対象スイムステージ配列（1〜4）';
COMMENT ON COLUMN public.generated_articles.target_age_groups IS '推薦対象年齢層配列（child / junior / adult）';

-- エリア集客SEO記事は既存会員向け表示から除外
UPDATE public.generated_articles
SET show_in_member_portal = false
WHERE slug LIKE 'personal-swim-%'
  AND show_in_member_portal = true;

-- 4. パフォーマンス用インデックス（べき等作成）
CREATE INDEX IF NOT EXISTS idx_member_announcement_reads_student_id
  ON public.member_announcement_reads (student_id);

CREATE INDEX IF NOT EXISTS idx_announcements_audience_published
  ON public.announcements (audience, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_generated_articles_member_portal
  ON public.generated_articles (status, show_in_member_portal, published_at DESC);
