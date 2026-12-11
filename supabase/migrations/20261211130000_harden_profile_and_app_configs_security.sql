-- ============================================================================
-- プロフィール保護トリガー＆app_configs RLS・監査ログポリシー強化マイグレーション
-- 1. protect_profile_fields(): 管理者以外の override_coach_rank / invitation_token 等の更新を遮断
-- 2. app_configs: 全認証ユーザーへの無制限SELECTポリシー("Anyone can read app_configs")を削除し、
--    コーチ本人の個別設定のみ／非機密マスタ設定のみ閲覧可能に制限
-- 3. coach_provisioning_audit_logs: owner ロールも監査ログ閲覧可能に整合
-- ============================================================================

-- 1. protect_profile_fields トリガー関数の強化
CREATE OR REPLACE FUNCTION public.protect_profile_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    v_user_role text;
BEGIN
    -- auth.uid() が NULL の場合（Service Role / バックエンド処理）は変更を許可
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    -- 操作ユーザーのロールを取得
    SELECT role INTO v_user_role FROM public.profiles WHERE id = auth.uid();

    -- 管理者・オーナー以外は保護対象フィールドの変更を旧値に差し戻す
    IF v_user_role IS NULL OR v_user_role NOT IN ('admin', 'owner') THEN
        -- 遠方報酬・報酬ランク（権限昇格防止）
        NEW.distant_reward_fee := OLD.distant_reward_fee;
        NEW.override_coach_rank := OLD.override_coach_rank;
        -- ロール・ステータス
        NEW.role := OLD.role;
        NEW.status := OLD.status;
        -- オンボーディング完了日時（クライアントからの不正スキップ防止）
        NEW.onboarding_completed_at := OLD.onboarding_completed_at;
        -- 各種トークン・招待URL（管理者/サーバー発行限定）
        NEW.invitation_token := OLD.invitation_token;
        NEW.invitation_expires_at := OLD.invitation_expires_at;
        NEW.line_admin_invite_url := OLD.line_admin_invite_url;
        NEW.google_refresh_token := OLD.google_refresh_token;
    END IF;

    RETURN NEW;
END;
$function$;

-- 2. app_configs の過剰な SELECT ポリシーを撤廃し、キー単位で安全化
DROP POLICY IF EXISTS "Anyone can read app_configs" ON public.app_configs;

DROP POLICY IF EXISTS "Admins can manage app_configs" ON public.app_configs;
CREATE POLICY "Admins can manage app_configs"
    ON public.app_configs
    FOR ALL
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
              AND profiles.role IN ('admin', 'owner')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
              AND profiles.role IN ('admin', 'owner')
        )
    );

-- コーチ自身の銀行口座・税務・オンボーディング進捗・カレンダー設定のみ本人がSELECT可能
DROP POLICY IF EXISTS "Coaches can read own coach configs" ON public.app_configs;
CREATE POLICY "Coaches can read own coach configs"
    ON public.app_configs
    FOR SELECT
    TO authenticated
    USING (
        key IN (
            'coach_bank:' || auth.uid()::text,
            'coach_tax:' || auth.uid()::text,
            'coach_onboarding:' || auth.uid()::text,
            'coach_calendar_token:' || auth.uid()::text
        )
    );

-- 非機密設定（報酬率マスタや会社公開情報等）のみ認証ユーザーがSELECT可能（他人のコーチ設定・トークン・Webhook等を除外）
DROP POLICY IF EXISTS "Authenticated users can read non-sensitive app_configs" ON public.app_configs;
CREATE POLICY "Authenticated users can read non-sensitive app_configs"
    ON public.app_configs
    FOR SELECT
    TO authenticated
    USING (
        NOT (
            key LIKE 'coach_bank:%'
            OR key LIKE 'coach_tax:%'
            OR key LIKE 'coach_onboarding:%'
            OR key LIKE 'coach_calendar_token:%'
            OR key ILIKE '%token%'
            OR key ILIKE '%secret%'
            OR key ILIKE '%webhook%'
            OR key ILIKE '%password%'
            OR key LIKE 'line_%'
            OR key LIKE 'google_%'
        )
    );

-- 3. coach_provisioning_audit_logs のポリシーを admin / owner 双方許可へ統一
DROP POLICY IF EXISTS "Admins can view coach_provisioning_audit_logs" ON public.coach_provisioning_audit_logs;
CREATE POLICY "Admins can view coach_provisioning_audit_logs"
    ON public.coach_provisioning_audit_logs
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
              AND profiles.role IN ('admin', 'owner')
        )
    );
