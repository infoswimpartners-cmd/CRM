-- ==============================================================================
-- Migration: 20261208120000_add_studio_url_to_aio_case_studies.sql
-- Description: aio_case_studies に STUDIO公式サイトの公開記事URL（studio_url）を追加
-- ==============================================================================

ALTER TABLE public.aio_case_studies
    ADD COLUMN IF NOT EXISTS studio_url TEXT;

ALTER TABLE public.aio_case_studies
    DROP CONSTRAINT IF EXISTS aio_case_studies_studio_url_check;
ALTER TABLE public.aio_case_studies
    ADD CONSTRAINT aio_case_studies_studio_url_check
    CHECK (studio_url IS NULL OR studio_url ~* '^https?://');

COMMENT ON COLUMN public.aio_case_studies.studio_url IS 'STUDIO公式サイト側の公開記事URL（事例の正規公開先）';
