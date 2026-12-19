-- ==============================================================================
-- Migration: 20261219120000_create_line_click_logs.sql
-- Description: /go/line 経由の友だち追加ボタンクリックログ（流入ページ・ボタン・IP/ページ推定エリア照合用）
-- Non-destructive: 既存テーブルを変更せず新規テーブルを作成
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.line_click_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    cta_type TEXT,
    cta_position TEXT,
    page_path TEXT,
    page_url TEXT,
    button_label TEXT,
    page_area TEXT,
    ip_country TEXT,
    ip_region TEXT,
    ip_city TEXT,
    utm_source TEXT,
    utm_medium TEXT,
    utm_campaign TEXT,
    user_agent TEXT,
    matched_line_user_id TEXT,
    matched_at TIMESTAMPTZ,
    metadata JSONB DEFAULT '{}'::jsonb NOT NULL
);

-- 時間照合および未マッチ検索用インデックス
CREATE INDEX IF NOT EXISTS idx_line_click_logs_created_at
    ON public.line_click_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_line_click_logs_unmatched_created_at
    ON public.line_click_logs(created_at DESC)
    WHERE matched_line_user_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_line_click_logs_matched_line_user_id
    ON public.line_click_logs(matched_line_user_id);

-- RLS
ALTER TABLE public.line_click_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access on line_click_logs" ON public.line_click_logs;
CREATE POLICY "Service role full access on line_click_logs"
    ON public.line_click_logs FOR ALL TO service_role
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Admins full access on line_click_logs" ON public.line_click_logs;
CREATE POLICY "Admins full access on line_click_logs"
    ON public.line_click_logs FOR ALL TO authenticated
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
