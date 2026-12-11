-- ============================================================================
-- 20261211000000_restrict_app_configs_select_policy.sql（上流）との整合修正
-- app_configs の "Authenticated users can read non-sensitive app_configs" ポリシーを
-- ネガティブリストではなく厳格なホワイトリスト方式へ復元する。
-- （コーチ自身の設定は "Coaches can read own coach configs" ＋ 本ポリシーで許可）
-- ============================================================================

DROP POLICY IF EXISTS "Authenticated users can read non-sensitive app_configs" ON public.app_configs;
CREATE POLICY "Authenticated users can read non-sensitive app_configs"
    ON public.app_configs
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
        OR key = 'coach_onboarding:' || (SELECT auth.uid())::text
        OR key = 'coach_calendar_token:' || (SELECT auth.uid())::text
    );
