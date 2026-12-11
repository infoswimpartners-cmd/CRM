-- ============================================================================
-- 新規コーチ 自動プロビジョニング＆セキュリティ強化マイグレーション
-- 1. system_secrets: 管理者OAuthリフレッシュトークン等の高機密情報を service_role 専用で暗号化保管
-- 2. coach_provisioning_audit_logs: 報酬ランク・Chat・LINE設定変更の監査ログ
-- 3. line_bot_configs: channel_secret カラム追加＋コーチ自身の直接SELECT権限を遮断
-- ============================================================================

-- 1. 高機密シークレット管理テーブル（app_configs には絶対にトークンを保存しない）
CREATE TABLE IF NOT EXISTS public.system_secrets (
    key TEXT PRIMARY KEY,
    encrypted_value TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.system_secrets ENABLE ROW LEVEL SECURITY;

-- anon / authenticated からのアクセスを全面遮断（service_role のみバイパス可能）
REVOKE ALL ON public.system_secrets FROM PUBLIC;
REVOKE ALL ON public.system_secrets FROM anon, authenticated;

-- 2. プロビジョニング監査ログテーブル
CREATE TABLE IF NOT EXISTS public.coach_provisioning_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    coach_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    actor_type TEXT NOT NULL, -- 'admin' | 'muse_api' | 'system_onboarding'
    actor_id TEXT,
    action TEXT NOT NULL,
    changes JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL, -- 'success' | 'partial' | 'failed' | 'pending_approval'
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_coach_provisioning_audit_logs_coach_created
    ON public.coach_provisioning_audit_logs (coach_id, created_at DESC);

ALTER TABLE public.coach_provisioning_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.coach_provisioning_audit_logs FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE ON public.coach_provisioning_audit_logs FROM anon, authenticated;
GRANT SELECT ON public.coach_provisioning_audit_logs TO authenticated;

DROP POLICY IF EXISTS "Admins can view coach_provisioning_audit_logs" ON public.coach_provisioning_audit_logs;
CREATE POLICY "Admins can view coach_provisioning_audit_logs"
    ON public.coach_provisioning_audit_logs
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
            AND profiles.role = 'admin'
        )
    );

-- 3. line_bot_configs のトークン露出遮断＆マルチボット署名検証用 channel_secret 追加
ALTER TABLE public.line_bot_configs
    ADD COLUMN IF NOT EXISTS channel_secret TEXT;

-- コーチ自身が長期チャネルアクセストークン・Channel Secretを直接SELECTできないようポリシーを削除
DROP POLICY IF EXISTS "Coaches can view their own line_bot_configs" ON public.line_bot_configs;
