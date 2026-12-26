-- ============================================================================
-- Coach Notification Enhancements & Portal-Free Multi-Channel Delivery
-- 1. public.coach_notification_logs: コーチ通知履歴・配信ステータス・既読管理テーブル
-- 2. public.profiles.coach_line_user_id: コーチ個人LINE通知連携用 LINE User ID
-- 3. public.lesson_schedules.coach_google_event_id: コーチ個人GoogleカレンダーイベントID（本部 google_event_id と分離保持）
-- ============================================================================

-- 1. profiles にコーチ個人LINE連携IDカラムを追加
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS coach_line_user_id TEXT;

CREATE INDEX IF NOT EXISTS idx_profiles_coach_line_user_id
    ON public.profiles (coach_line_user_id)
    WHERE coach_line_user_id IS NOT NULL;

-- 2. lesson_schedules にコーチ個人GoogleカレンダーのイベントIDカラムを追加
ALTER TABLE public.lesson_schedules
    ADD COLUMN IF NOT EXISTS coach_google_event_id TEXT;

-- 3. コーチ通知履歴・既読管理テーブル
CREATE TABLE IF NOT EXISTS public.coach_notification_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    coach_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
    student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
    schedule_id UUID REFERENCES public.lesson_schedules(id) ON DELETE SET NULL,
    notification_type TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    channels JSONB NOT NULL DEFAULT '{"gchat":"skipped","email":"skipped","line":"skipped"}'::jsonb,
    quick_url TEXT,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT coach_notification_logs_type_chk CHECK (
        notification_type IN (
            'lead_recruiting',
            'assignment_confirmed',
            'assignment_cancelled',
            'assignment_reassigned_away',
            'proposal_hold_released',
            'student_coach_assigned',
            'student_coach_unassigned'
        )
    )
);

CREATE INDEX IF NOT EXISTS idx_coach_notification_logs_coach_created
    ON public.coach_notification_logs (coach_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_coach_notification_logs_lead_created
    ON public.coach_notification_logs (lead_id, created_at DESC)
    WHERE lead_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_coach_notification_logs_unread
    ON public.coach_notification_logs (coach_id, read_at)
    WHERE read_at IS NULL;

ALTER TABLE public.coach_notification_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.coach_notification_logs FROM PUBLIC;
REVOKE ALL ON public.coach_notification_logs FROM anon;
GRANT SELECT, UPDATE ON public.coach_notification_logs TO authenticated;

DROP POLICY IF EXISTS "Coaches can view own notification logs" ON public.coach_notification_logs;
CREATE POLICY "Coaches can view own notification logs"
    ON public.coach_notification_logs
    FOR SELECT
    TO authenticated
    USING (
        coach_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.role IN ('admin', 'owner')
        )
    );

DROP POLICY IF EXISTS "Coaches can mark own notification logs read" ON public.coach_notification_logs;
CREATE POLICY "Coaches can mark own notification logs read"
    ON public.coach_notification_logs
    FOR UPDATE
    TO authenticated
    USING (
        coach_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.role IN ('admin', 'owner')
        )
    )
    WITH CHECK (
        coach_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.role IN ('admin', 'owner')
        )
    );
