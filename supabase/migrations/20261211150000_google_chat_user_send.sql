-- ============================================================================
-- task-20261211-007: Google Chat ユーザー認証送信（本人表示: info@swim-partners.com）基盤
-- 1. public.system_secrets: 管理者OAuthリフレッシュトークン暗号化保管テーブル（べき等保証）
-- 2. public.coach_google_chat_spaces: コーチと Google Chat space resource name (spaces/{space}) の明示的対応付け
--    - Webhook URL（key/token等を含むURL）の保存をDB制約レベルで遮断
--    - 全体スペース（spaces/AAQApUyscrc）の個別コーチ誤設定および複数コーチ重複をDB制約で防止
-- 3. public.google_chat_user_send_logs: idempotency_key 一意制約による二重送信防止＆監査送信ログ
--    - 秘密情報・平文本文は保存せず、SHA-256ハッシュ・承認情報・状態（sent/failed/unknown）を記録
-- ============================================================================

-- 1. system_secrets（service_role 専用：既存環境にもべき等に適用可能）
CREATE TABLE IF NOT EXISTS public.system_secrets (
    key TEXT PRIMARY KEY,
    encrypted_value TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.system_secrets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.system_secrets FROM PUBLIC;
REVOKE ALL ON public.system_secrets FROM anon, authenticated;

-- 2. コーチ別 Google Chat space resource name 明示マッピングテーブル
CREATE TABLE IF NOT EXISTS public.coach_google_chat_spaces (
    coach_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    space_name TEXT NOT NULL UNIQUE,
    space_display_name TEXT,
    is_enabled BOOLEAN NOT NULL DEFAULT true,
    configured_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT coach_google_chat_spaces_space_name_format_chk
        CHECK (space_name ~ '^spaces/[A-Za-z0-9_-]{4,64}$'),
    CONSTRAINT coach_google_chat_spaces_forbid_global_space_chk
        CHECK (space_name <> 'spaces/AAQApUyscrc')
);

CREATE INDEX IF NOT EXISTS idx_coach_google_chat_spaces_enabled
    ON public.coach_google_chat_spaces (is_enabled, updated_at DESC);

ALTER TABLE public.coach_google_chat_spaces ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.coach_google_chat_spaces FROM PUBLIC;
REVOKE ALL ON public.coach_google_chat_spaces FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coach_google_chat_spaces TO authenticated;

DROP POLICY IF EXISTS "Admins can manage coach_google_chat_spaces" ON public.coach_google_chat_spaces;
CREATE POLICY "Admins can manage coach_google_chat_spaces"
    ON public.coach_google_chat_spaces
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

-- 3. Google Chat ユーザー認証送信ログ（idempotency_key 必須・二重送信防止・成否不明 unknown 管理）
CREATE TABLE IF NOT EXISTS public.google_chat_user_send_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key TEXT NOT NULL UNIQUE,
    is_test BOOLEAN NOT NULL DEFAULT false,
    coach_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    space_name TEXT,
    text_sha256 TEXT NOT NULL,
    text_length INTEGER NOT NULL,
    approval_info JSONB NOT NULL DEFAULT '{}'::jsonb,
    actor_type TEXT NOT NULL, -- 'admin' | 'muse_api'
    actor_id TEXT,
    sender_email TEXT NOT NULL DEFAULT 'info@swim-partners.com',
    status TEXT NOT NULL, -- 'in_progress' | 'sent' | 'failed' | 'unknown'
    google_chat_message_name TEXT,
    google_chat_create_time TIMESTAMPTZ,
    error_code TEXT,
    error_summary TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT google_chat_user_send_logs_status_chk
        CHECK (status IN ('in_progress', 'sent', 'failed', 'unknown')),
    CONSTRAINT google_chat_user_send_logs_actor_type_chk
        CHECK (actor_type IN ('admin', 'muse_api')),
    CONSTRAINT google_chat_user_send_logs_space_format_chk
        CHECK (space_name IS NULL OR space_name ~ '^spaces/[A-Za-z0-9_-]{4,64}$'),
    CONSTRAINT google_chat_user_send_logs_hash_format_chk
        CHECK (text_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT google_chat_user_send_logs_text_length_chk
        CHECK (text_length >= 0)
);

CREATE INDEX IF NOT EXISTS idx_google_chat_user_send_logs_coach_created
    ON public.google_chat_user_send_logs (coach_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_google_chat_user_send_logs_created
    ON public.google_chat_user_send_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_google_chat_user_send_logs_status_created
    ON public.google_chat_user_send_logs (status, created_at DESC);

ALTER TABLE public.google_chat_user_send_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.google_chat_user_send_logs FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE ON public.google_chat_user_send_logs FROM anon, authenticated;
GRANT SELECT ON public.google_chat_user_send_logs TO authenticated;

DROP POLICY IF EXISTS "Admins can view google_chat_user_send_logs" ON public.google_chat_user_send_logs;
CREATE POLICY "Admins can view google_chat_user_send_logs"
    ON public.google_chat_user_send_logs
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.profiles
            WHERE profiles.id = auth.uid()
              AND profiles.role IN ('admin', 'owner')
        )
    );
