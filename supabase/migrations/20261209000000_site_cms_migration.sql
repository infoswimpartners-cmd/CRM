-- Studio移行・公開サイトCMS＆問い合わせ統合マイグレーション
-- generated_articles 拡張 / site_voices 新規作成 / site_inquiries 新規作成

-- 1. generated_articles への公開CMSメタカラム追加
ALTER TABLE public.generated_articles
    ADD COLUMN IF NOT EXISTS slug TEXT,
    ADD COLUMN IF NOT EXISTS category_slug TEXT NOT NULL DEFAULT 'blog',
    ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS thumbnail_url TEXT,
    ADD COLUMN IF NOT EXISTS legacy_studio_path TEXT,
    ADD COLUMN IF NOT EXISTS excerpt TEXT,
    ADD COLUMN IF NOT EXISTS author_name TEXT NOT NULL DEFAULT 'Swim Partners 指導チーム',
    ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'ai_generated',
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- スラッグの一意性制約（NULLは複数許容）および検索用複合インデックス
CREATE UNIQUE INDEX IF NOT EXISTS idx_generated_articles_slug_unique
    ON public.generated_articles (slug)
    WHERE slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_generated_articles_cat_status
    ON public.generated_articles (category_slug, status, published_at DESC);

-- RLS有効化および公開記事のみ匿名閲覧許可ポリシー
ALTER TABLE public.generated_articles ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'generated_articles'
          AND policyname = 'Public can read published generated_articles'
    ) THEN
        CREATE POLICY "Public can read published generated_articles"
            ON public.generated_articles
            FOR SELECT
            USING (status = 'published');
    END IF;
END $$;

-- 2. お客様の声（site_voices）テーブル
CREATE TABLE IF NOT EXISTS public.site_voices (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    legacy_studio_path TEXT,
    customer_label TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('junior', 'adult')),
    rating SMALLINT NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    body_md TEXT NOT NULL,
    area_slug TEXT,
    display_order INTEGER NOT NULL DEFAULT 0,
    is_published BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_site_voices_published_order
    ON public.site_voices (is_published, display_order ASC, created_at DESC);

ALTER TABLE public.site_voices ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'site_voices'
          AND policyname = 'Public can read published site_voices'
    ) THEN
        CREATE POLICY "Public can read published site_voices"
            ON public.site_voices
            FOR SELECT
            USING (is_published = true);
    END IF;
END $$;

-- 3. 採用・法人問い合わせ（site_inquiries）テーブル
CREATE TABLE IF NOT EXISTS public.site_inquiries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    inquiry_type TEXT NOT NULL CHECK (inquiry_type IN ('hiring', 'corporate')),
    contact_name TEXT NOT NULL,
    organization_name TEXT,
    email TEXT NOT NULL,
    phone TEXT,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'archived')),
    source_path TEXT,
    utm_source TEXT,
    utm_medium TEXT,
    utm_campaign TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_site_inquiries_type_created
    ON public.site_inquiries (inquiry_type, created_at DESC);

-- RLS有効化（匿名ユーザーへのポリシーは付与せず、サーバー側 Service Role のみアクセス許可）
ALTER TABLE public.site_inquiries ENABLE ROW LEVEL SECURITY;
