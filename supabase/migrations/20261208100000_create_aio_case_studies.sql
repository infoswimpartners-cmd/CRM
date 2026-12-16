-- ==============================================================================
-- Migration: 20261208100000_create_aio_case_studies.sql
-- Description: 一次情報AIO指導事例コンテンツテーブル（aio_case_studies）の新規作成
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.aio_case_studies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_record_id TEXT UNIQUE,
    slug TEXT UNIQUE NOT NULL,
    area_slug TEXT NOT NULL,
    area_label TEXT NOT NULL,
    target_profile TEXT NOT NULL,
    title TEXT NOT NULL,
    meta_description TEXT NOT NULL,
    fact_summary JSONB NOT NULL,
    body_sections JSONB NOT NULL,
    faq_items JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 公開済み事例のエリア別・公開日時降順取得用部分インデックス
CREATE INDEX IF NOT EXISTS idx_aio_case_studies_published_area
    ON public.aio_case_studies (area_slug, published_at DESC)
    WHERE status = 'published';

-- 管理画面でのステータス別・作成日時降順一覧取得用インデックス
CREATE INDEX IF NOT EXISTS idx_aio_case_studies_status_created
    ON public.aio_case_studies (status, created_at DESC);

-- updated_at 自動更新トリガー（search_path固定・SECURITY INVOKER）
CREATE OR REPLACE FUNCTION public.set_aio_case_studies_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_aio_case_studies_updated_at ON public.aio_case_studies;
CREATE TRIGGER trg_aio_case_studies_updated_at
    BEFORE UPDATE ON public.aio_case_studies
    FOR EACH ROW
    EXECUTE FUNCTION public.set_aio_case_studies_updated_at();

-- RLS 有効化・アクセス制御ポリシー（multiple_permissive_policies を防ぐ統合ポリシー）
ALTER TABLE public.aio_case_studies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access on aio_case_studies" ON public.aio_case_studies;
CREATE POLICY "Service role full access on aio_case_studies"
    ON public.aio_case_studies FOR ALL TO service_role
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public can read published aio_case_studies" ON public.aio_case_studies;
CREATE POLICY "Public can read published aio_case_studies"
    ON public.aio_case_studies FOR SELECT TO anon
    USING (status = 'published');

DROP POLICY IF EXISTS "Authenticated select aio_case_studies" ON public.aio_case_studies;
CREATE POLICY "Authenticated select aio_case_studies"
    ON public.aio_case_studies FOR SELECT TO authenticated
    USING (
        status = 'published'
        OR EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = (select auth.uid()) AND profiles.role = 'admin'
        )
    );

DROP POLICY IF EXISTS "Admins insert aio_case_studies" ON public.aio_case_studies;
CREATE POLICY "Admins insert aio_case_studies"
    ON public.aio_case_studies FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = (select auth.uid()) AND profiles.role = 'admin'
        )
    );

DROP POLICY IF EXISTS "Admins update aio_case_studies" ON public.aio_case_studies;
CREATE POLICY "Admins update aio_case_studies"
    ON public.aio_case_studies FOR UPDATE TO authenticated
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

DROP POLICY IF EXISTS "Admins delete aio_case_studies" ON public.aio_case_studies;
CREATE POLICY "Admins delete aio_case_studies"
    ON public.aio_case_studies FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = (select auth.uid()) AND profiles.role = 'admin'
        )
    );
