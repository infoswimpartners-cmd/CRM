-- ==============================================================================
-- Migration: 20261208000000_add_google_ads_offline_cv_to_leads.sql
-- Description: Google広告 オフラインCVインポートおよび拡張コンバージョン向けカラム・送信台帳テーブル追加
-- Non-destructive: 既存カラムを変更せず新規カラムのみ ADD COLUMN IF NOT EXISTS で追加
-- ==============================================================================

-- 1. leads テーブルに Google広告クリックID・送信済みフラグ・CV価値カラムを追加
ALTER TABLE public.leads
    ADD COLUMN IF NOT EXISTS gclid TEXT,
    ADD COLUMN IF NOT EXISTS wbraid TEXT,
    ADD COLUMN IF NOT EXISTS gbraid TEXT,
    ADD COLUMN IF NOT EXISTS ads_cv_exported_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS ads_cv_value INTEGER DEFAULT 6000;

-- 未エクスポートかつ対象ステータス抽出用の部分インデックス
CREATE INDEX IF NOT EXISTS idx_leads_ads_cv_pending
    ON public.leads (status, created_at ASC)
    WHERE ads_cv_exported_at IS NULL;

-- gclid 参照用の部分インデックス
CREATE INDEX IF NOT EXISTS idx_leads_gclid
    ON public.leads (gclid)
    WHERE gclid IS NOT NULL;

-- 2. line_access_logs テーブルにも Google広告クリックIDカラムを追加（LINE経由フォールバック追跡用）
ALTER TABLE public.line_access_logs
    ADD COLUMN IF NOT EXISTS gclid TEXT,
    ADD COLUMN IF NOT EXISTS wbraid TEXT,
    ADD COLUMN IF NOT EXISTS gbraid TEXT;

-- 3. 二重送信防止・ジョブ実行台帳テーブル（ads_offline_cv_exports）の作成
CREATE TABLE IF NOT EXISTS public.ads_offline_cv_exports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
    conversion_name TEXT NOT NULL,
    batch_id UUID NOT NULL,
    conversion_time TEXT NOT NULL,
    conversion_value INTEGER NOT NULL,
    conversion_currency TEXT NOT NULL DEFAULT 'JPY',
    has_gclid BOOLEAN NOT NULL DEFAULT false,
    has_wbraid BOOLEAN NOT NULL DEFAULT false,
    has_gbraid BOOLEAN NOT NULL DEFAULT false,
    has_hashed_email BOOLEAN NOT NULL DEFAULT false,
    has_hashed_phone BOOLEAN NOT NULL DEFAULT false,
    export_format TEXT NOT NULL DEFAULT 'csv',
    exported_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_ads_offline_cv_exports_lead_conv UNIQUE (lead_id, conversion_name)
);

CREATE INDEX IF NOT EXISTS idx_ads_offline_cv_exports_exported_at
    ON public.ads_offline_cv_exports (exported_at DESC);

ALTER TABLE public.ads_offline_cv_exports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access on ads_offline_cv_exports" ON public.ads_offline_cv_exports;
CREATE POLICY "Service role full access on ads_offline_cv_exports"
    ON public.ads_offline_cv_exports FOR ALL TO service_role
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Admins full access on ads_offline_cv_exports" ON public.ads_offline_cv_exports;
CREATE POLICY "Admins full access on ads_offline_cv_exports"
    ON public.ads_offline_cv_exports FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = (select auth.uid()) AND profiles.role = 'admin'
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = (select auth.uid()) AND profiles.role = 'admin'
        )
    );
