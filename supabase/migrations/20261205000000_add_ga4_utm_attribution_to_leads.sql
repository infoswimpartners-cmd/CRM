-- ==============================================================================
-- Migration: 20261205000000_add_ga4_utm_attribution_to_leads.sql
-- Description: leads / line_access_logs に GA4 client_id・session_id・UTM・ランディングページ列を追加
-- Non-destructive: 既存カラムを変更せず新規カラムのみ ADD COLUMN IF NOT EXISTS で追加
-- ==============================================================================

-- 1. leads テーブル（予約レコード）に流入元・ランディングページ・GA4 ID を保持
ALTER TABLE public.leads
    ADD COLUMN IF NOT EXISTS ga_client_id TEXT,
    ADD COLUMN IF NOT EXISTS ga_session_id TEXT,
    ADD COLUMN IF NOT EXISTS utm_source TEXT,
    ADD COLUMN IF NOT EXISTS utm_medium TEXT,
    ADD COLUMN IF NOT EXISTS utm_campaign TEXT,
    ADD COLUMN IF NOT EXISTS utm_term TEXT,
    ADD COLUMN IF NOT EXISTS utm_content TEXT,
    ADD COLUMN IF NOT EXISTS landing_page TEXT;

CREATE INDEX IF NOT EXISTS idx_leads_utm_source ON public.leads(utm_source);
CREATE INDEX IF NOT EXISTS idx_leads_ga_client_id ON public.leads(ga_client_id);

-- 2. line_access_logs テーブル（未作成環境向けに事前作成。元の定義: 20261001150000_line_tracking_and_tags.sql）
CREATE TABLE IF NOT EXISTS public.line_access_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    line_user_id TEXT,
    display_name TEXT,
    form_type TEXT NOT NULL DEFAULT 'trial',
    referrer_name TEXT,
    page_url TEXT,
    utm_source TEXT,
    utm_medium TEXT,
    utm_campaign TEXT,
    user_agent TEXT,
    ip_address TEXT,
    is_converted BOOLEAN DEFAULT false NOT NULL,
    converted_at TIMESTAMPTZ,
    student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
    metadata JSONB DEFAULT '{}'::jsonb NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_line_access_logs_line_user_id ON public.line_access_logs(line_user_id);
CREATE INDEX IF NOT EXISTS idx_line_access_logs_created_at ON public.line_access_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_line_access_logs_form_type ON public.line_access_logs(form_type);
CREATE INDEX IF NOT EXISTS idx_line_access_logs_is_converted ON public.line_access_logs(is_converted);

ALTER TABLE public.line_access_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access on line_access_logs" ON public.line_access_logs;
CREATE POLICY "Service role full access on line_access_logs"
    ON public.line_access_logs FOR ALL TO service_role
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Admins full access on line_access_logs" ON public.line_access_logs;
CREATE POLICY "Admins full access on line_access_logs"
    ON public.line_access_logs FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid() AND profiles.role = 'admin'
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid() AND profiles.role = 'admin'
        )
    );

-- 3. line_access_logs テーブル（LINE CTAクリック / LIFF閲覧ログ）に GA4 ID・追加UTM・LP列を追加
ALTER TABLE public.line_access_logs
    ADD COLUMN IF NOT EXISTS ga_client_id TEXT,
    ADD COLUMN IF NOT EXISTS ga_session_id TEXT,
    ADD COLUMN IF NOT EXISTS utm_term TEXT,
    ADD COLUMN IF NOT EXISTS utm_content TEXT,
    ADD COLUMN IF NOT EXISTS landing_page TEXT;

CREATE INDEX IF NOT EXISTS idx_line_access_logs_ga_client_id ON public.line_access_logs(ga_client_id);
