-- ============================================================================
-- コーチ契約同意ログ（coach_contracts）への同意時点報酬率スナップショット追加
-- ・既存レコードは一切書き換えない（agreed_reward_rate / agreed_rate_mode は NULL のまま保持）
-- ・新規同意時から、報酬に関する覚書（compensation_memorandum）に同意時点の報酬率を記録する
-- ・管理画面閲覧ポリシーを admin / owner 双方許可へ整合
-- ============================================================================

ALTER TABLE public.coach_contracts
    ADD COLUMN IF NOT EXISTS agreed_reward_rate DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS agreed_rate_mode TEXT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'coach_contracts_agreed_rate_mode_check'
          AND conrelid = 'public.coach_contracts'::regclass
    ) THEN
        ALTER TABLE public.coach_contracts
            ADD CONSTRAINT coach_contracts_agreed_rate_mode_check
            CHECK (agreed_rate_mode IS NULL OR agreed_rate_mode IN ('fixed', 'auto'));
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'coach_contracts_agreed_reward_rate_check'
          AND conrelid = 'public.coach_contracts'::regclass
    ) THEN
        ALTER TABLE public.coach_contracts
            ADD CONSTRAINT coach_contracts_agreed_reward_rate_check
            CHECK (
                agreed_reward_rate IS NULL
                OR (agreed_reward_rate > 0 AND agreed_reward_rate <= 1.0)
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'coach_contracts_agreed_rate_consistency_check'
          AND conrelid = 'public.coach_contracts'::regclass
    ) THEN
        ALTER TABLE public.coach_contracts
            ADD CONSTRAINT coach_contracts_agreed_rate_consistency_check
            CHECK (
                (agreed_rate_mode IS NULL AND agreed_reward_rate IS NULL)
                OR (agreed_rate_mode = 'auto' AND agreed_reward_rate IS NULL)
                OR (agreed_rate_mode = 'fixed' AND agreed_reward_rate IS NOT NULL)
            );
    END IF;
END $$;

COMMENT ON COLUMN public.coach_contracts.agreed_reward_rate IS
    '契約同意時点の個別固定報酬率（profiles.override_coach_rank のスナップショット。例: 0.60）。自動判定（auto）または旧形式同意ログの場合は NULL。';

COMMENT ON COLUMN public.coach_contracts.agreed_rate_mode IS
    '契約同意時点の報酬率適用区分（fixed: 個別固定率 / auto: 自動判定・スライド制 / NULL: 本機能導入前の旧形式同意ログ）。';

-- 既存の管理者閲覧ポリシーを admin / owner 双方許可へ統一（INSERT/UPDATE/DELETE は Service Role 限定を維持）
DROP POLICY IF EXISTS "Admins can view all coach contracts" ON public.coach_contracts;
CREATE POLICY "Admins can view all coach contracts"
ON public.coach_contracts
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = (SELECT auth.uid())
          AND profiles.role IN ('admin', 'owner')
    )
);
