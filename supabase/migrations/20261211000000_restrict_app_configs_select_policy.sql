-- app_configs テーブルの全認証ユーザー向け無制限SELECTポリシーを廃止し、
-- 非機密キー（公開設定・報酬設定・自身の口座/税設定など）のみを参照可能に制限する。
-- ※ 事務局LINEトークン (line_channel_access_token) の削除は、デプロイ・環境変数疎通確認後に手動実施する。

-- 1. 全キーを authenticated 全員に開放していた危険なポリシーを廃止
DROP POLICY IF EXISTS "Anyone can read app_configs" ON public.app_configs;

-- 2. 管理者・オーナー（admin / owner）のフルアクセス権限を整合
DROP POLICY IF EXISTS "Admins can manage app_configs" ON public.app_configs;
CREATE POLICY "Admins can manage app_configs" ON public.app_configs
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE profiles.id = (SELECT auth.uid())
        AND profiles.role IN ('admin', 'owner')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE profiles.id = (SELECT auth.uid())
        AND profiles.role IN ('admin', 'owner')
    )
  );

-- 3. 認証済み一般ユーザー（コーチ含む）が参照を必要とする非機密キー・本人専用設定のみ許可
--    既存の "Public read specific app_configs"（会社情報）および
--    "Public read payment template configs"（支払通知書文言）は維持される。
DROP POLICY IF EXISTS "Authenticated users can read non-sensitive app_configs" ON public.app_configs;
CREATE POLICY "Authenticated users can read non-sensitive app_configs" ON public.app_configs
  FOR SELECT
  TO authenticated
  USING (
    key IN (
      'hide_lead_personal_info',
      'lead_display_settings',
      'reward_settings',
      'enroll_consent_terms',
      'enroll_rules_terms',
      'enroll_show_single_prices',
      'trio_facilities',
      'terms_of_service_trial'
    )
    OR key LIKE 'trio_access_%'
    OR key = 'coach_bank:' || (SELECT auth.uid())::text
    OR key = 'coach_tax:' || (SELECT auth.uid())::text
  );
