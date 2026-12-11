-- ============================================================================
-- LINEトークン Phase 1: チャネルシークレット暗号化保存＆15分自動発行移行
-- 1. public.line_bot_credentials: チャネルID・AES-256-GCM暗号化シークレットを
--    service_role 専用で隔離保存（anon / authenticated 完全遮断）
-- 2. public.line_bot_configs: 認証方式メタ列（auth_mode, secret_updated_at）追加
-- 3. public.line_bot_configs: 管理者ポリシーを admin / owner 双方許可に整合
-- ============================================================================

-- 1. コーチ別 LINE Messaging API 認証情報テーブル（service_role 専用）
CREATE TABLE IF NOT EXISTS public.line_bot_credentials (
    bot_config_id UUID PRIMARY KEY REFERENCES public.line_bot_configs(id) ON DELETE CASCADE,
    channel_id TEXT NOT NULL,
    channel_secret_encrypted TEXT NOT NULL,
    key_version SMALLINT NOT NULL DEFAULT 1,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.line_bot_credentials ENABLE ROW LEVEL SECURITY;

-- PUBLIC / anon / authenticated からの直接アクセスを全面遮断（service_role のみバイパス）
REVOKE ALL ON public.line_bot_credentials FROM PUBLIC;
REVOKE ALL ON public.line_bot_credentials FROM anon, authenticated;

-- 2. line_bot_configs へ認証状態メタカラムを追加（機密情報は含めない）
ALTER TABLE public.line_bot_configs
    ADD COLUMN IF NOT EXISTS auth_mode TEXT NOT NULL DEFAULT 'legacy_token';

ALTER TABLE public.line_bot_configs
    ADD COLUMN IF NOT EXISTS secret_updated_at TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'line_bot_configs_auth_mode_check'
          AND conrelid = 'public.line_bot_configs'::regclass
    ) THEN
        ALTER TABLE public.line_bot_configs
            ADD CONSTRAINT line_bot_configs_auth_mode_check
            CHECK (auth_mode IN ('stateless', 'legacy_token'));
    END IF;
END $$;

-- 3. line_bot_configs の管理者ポリシーを admin / owner 双方許可へ整合
DROP POLICY IF EXISTS "Admins can do all on line_bot_configs" ON public.line_bot_configs;
CREATE POLICY "Admins can do all on line_bot_configs"
    ON public.line_bot_configs
    FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.profiles
            WHERE profiles.id = auth.uid()
              AND profiles.role IN ('admin', 'owner')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.profiles
            WHERE profiles.id = auth.uid()
              AND profiles.role IN ('admin', 'owner')
        )
    );
