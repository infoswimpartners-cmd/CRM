-- ==============================================================================
-- Migration: 20261207000000_create_line_display_name_tasks.sql
-- Description: 公式LINE（本部 @607ekntf）友だち表示名変更タスクキューテーブル
-- ==============================================================================

-- 0. updated_at 自動更新関数（未作成環境向け）
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. line_display_name_tasks テーブル作成
CREATE TABLE IF NOT EXISTS public.line_display_name_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
    lead_id UUID,
    line_user_id TEXT NOT NULL,
    target_name TEXT NOT NULL,
    target_display_name TEXT NOT NULL,
    status_category TEXT CHECK (
        status_category IS NULL OR status_category IN ('trial', 'trial_done', 'member', 'withdrawn')
    ),
    trigger_reason TEXT NOT NULL DEFAULT 'name_confirmed' CHECK (
        trigger_reason IN ('name_confirmed', 'status_changed', 'coach_changed', 'manual')
    ),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (
        status IN ('pending', 'completed', 'failed')
    ),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    processed_at TIMESTAMPTZ,
    processed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- 1.5. public.leads.id の型を確認して安全に外部キーを張る（非UUID環境でもマイグレーション失敗を防ぐ）
DO $$
DECLARE
    v_leads_id_type TEXT;
BEGIN
    SELECT data_type
    INTO v_leads_id_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'leads'
      AND column_name = 'id';

    IF v_leads_id_type IS NOT NULL THEN
        IF v_leads_id_type = 'uuid' THEN
            IF NOT EXISTS (
                SELECT 1
                FROM pg_constraint
                WHERE conname = 'line_display_name_tasks_lead_id_fkey'
                  AND conrelid = 'public.line_display_name_tasks'::regclass
            ) THEN
                ALTER TABLE public.line_display_name_tasks
                    ADD CONSTRAINT line_display_name_tasks_lead_id_fkey
                    FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE SET NULL;
            END IF;
        ELSE
            ALTER TABLE public.line_display_name_tasks
                ALTER COLUMN lead_id TYPE TEXT USING lead_id::TEXT;
        END IF;
    END IF;
END
$$;

-- 2. インデックス（同一 line_user_id に対する未処理タスクの重複禁止を含む）
CREATE UNIQUE INDEX IF NOT EXISTS idx_line_display_name_tasks_pending_line_user
    ON public.line_display_name_tasks (line_user_id)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_line_display_name_tasks_status_created_at
    ON public.line_display_name_tasks (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_line_display_name_tasks_student_id
    ON public.line_display_name_tasks (student_id);

CREATE INDEX IF NOT EXISTS idx_line_display_name_tasks_lead_id
    ON public.line_display_name_tasks (lead_id);

-- 3. updated_at 自動更新トリガー
DROP TRIGGER IF EXISTS trg_line_display_name_tasks_updated_at ON public.line_display_name_tasks;
CREATE TRIGGER trg_line_display_name_tasks_updated_at
    BEFORE UPDATE ON public.line_display_name_tasks
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4. RLS & 権限設定
ALTER TABLE public.line_display_name_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access on line_display_name_tasks" ON public.line_display_name_tasks;
CREATE POLICY "Service role full access on line_display_name_tasks"
    ON public.line_display_name_tasks FOR ALL TO service_role
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Admins full access on line_display_name_tasks" ON public.line_display_name_tasks;
CREATE POLICY "Admins full access on line_display_name_tasks"
    ON public.line_display_name_tasks FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid() AND profiles.role IN ('admin', 'owner')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid() AND profiles.role IN ('admin', 'owner')
        )
    );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.line_display_name_tasks TO authenticated;
