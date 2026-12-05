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

-- 2. line_access_logs テーブル（LINE CTAクリック / LIFF閲覧ログ）に GA4 ID・追加UTM・LP列を追加
ALTER TABLE public.line_access_logs
    ADD COLUMN IF NOT EXISTS ga_client_id TEXT,
    ADD COLUMN IF NOT EXISTS ga_session_id TEXT,
    ADD COLUMN IF NOT EXISTS utm_term TEXT,
    ADD COLUMN IF NOT EXISTS utm_content TEXT,
    ADD COLUMN IF NOT EXISTS landing_page TEXT;

CREATE INDEX IF NOT EXISTS idx_line_access_logs_ga_client_id ON public.line_access_logs(ga_client_id);
