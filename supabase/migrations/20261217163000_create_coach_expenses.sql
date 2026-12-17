-- コーチ立替経費精算テーブル・領収書用非公開ストレージバケットの作成

CREATE TABLE IF NOT EXISTS public.coach_expenses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    coach_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    lesson_id uuid REFERENCES public.lessons(id) ON DELETE SET NULL,
    expense_date date NOT NULL,
    target_month text NOT NULL CHECK (target_month ~ '^\d{4}-\d{2}$'),
    category text NOT NULL CHECK (category IN ('emergency_taxi', 'transit', 'facility_fee', 'parking', 'supplies', 'other')),
    amount integer NOT NULL CHECK (amount > 0 AND amount <= 1000000),
    vendor_name text NOT NULL,
    description text NOT NULL DEFAULT '',
    receipt_path text,
    receipt_file_name text,
    receipt_mime_type text,
    invoice_number text,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    rejection_reason text,
    reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at timestamptz,
    created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- インデックス作成
CREATE INDEX IF NOT EXISTS idx_coach_expenses_coach_month
    ON public.coach_expenses (coach_id, target_month);

CREATE INDEX IF NOT EXISTS idx_coach_expenses_status_created
    ON public.coach_expenses (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_coach_expenses_target_month_approved
    ON public.coach_expenses (target_month, coach_id)
    WHERE status = 'approved';

-- updated_at 自動更新関数およびトリガー
CREATE OR REPLACE FUNCTION public.set_coach_expenses_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_coach_expenses_updated_at ON public.coach_expenses;
CREATE TRIGGER trg_coach_expenses_updated_at
    BEFORE UPDATE ON public.coach_expenses
    FOR EACH ROW
    EXECUTE FUNCTION public.set_coach_expenses_updated_at();

-- RLS 有効化
ALTER TABLE public.coach_expenses ENABLE ROW LEVEL SECURITY;

-- SELECT: 本人または管理者
DROP POLICY IF EXISTS "coach_expenses_select_own_or_admin" ON public.coach_expenses;
CREATE POLICY "coach_expenses_select_own_or_admin"
    ON public.coach_expenses
    FOR SELECT
    TO authenticated
    USING (
        coach_id = (SELECT auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

-- INSERT: 本人は pending 状態のみ、管理者は全件可
DROP POLICY IF EXISTS "coach_expenses_insert_own_or_admin" ON public.coach_expenses;
CREATE POLICY "coach_expenses_insert_own_or_admin"
    ON public.coach_expenses
    FOR INSERT
    TO authenticated
    WITH CHECK (
        (coach_id = (SELECT auth.uid()) AND status = 'pending')
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

-- UPDATE: 本人は pending/rejected を pending へ再申請する場合のみ（自力承認不可）、管理者は全件可
DROP POLICY IF EXISTS "coach_expenses_update_own_or_admin" ON public.coach_expenses;
CREATE POLICY "coach_expenses_update_own_or_admin"
    ON public.coach_expenses
    FOR UPDATE
    TO authenticated
    USING (
        (coach_id = (SELECT auth.uid()) AND status IN ('pending', 'rejected'))
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    )
    WITH CHECK (
        (coach_id = (SELECT auth.uid()) AND status = 'pending')
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

-- DELETE: 本人は pending のみ、管理者は全件可
DROP POLICY IF EXISTS "coach_expenses_delete_own_or_admin" ON public.coach_expenses;
CREATE POLICY "coach_expenses_delete_own_or_admin"
    ON public.coach_expenses
    FOR DELETE
    TO authenticated
    USING (
        (coach_id = (SELECT auth.uid()) AND status = 'pending')
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

GRANT ALL ON public.coach_expenses TO authenticated;
GRANT ALL ON public.coach_expenses TO service_role;

-- 領収書用非公開ストレージバケット
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'coach-expense-receipts',
    'coach-expense-receipts',
    false,
    10485760,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']
)
ON CONFLICT (id) DO NOTHING;

-- Storage オブジェクト RLS ポリシー
DROP POLICY IF EXISTS "coach_expense_receipts_select" ON storage.objects;
CREATE POLICY "coach_expense_receipts_select"
    ON storage.objects
    FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'coach-expense-receipts'
        AND (
            (storage.foldername(name))[1] = (SELECT auth.uid())::text
            OR EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.id = (SELECT auth.uid())
                  AND p.role IN ('admin', 'owner')
            )
        )
    );

DROP POLICY IF EXISTS "coach_expense_receipts_insert" ON storage.objects;
CREATE POLICY "coach_expense_receipts_insert"
    ON storage.objects
    FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'coach-expense-receipts'
        AND (
            (storage.foldername(name))[1] = (SELECT auth.uid())::text
            OR EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.id = (SELECT auth.uid())
                  AND p.role IN ('admin', 'owner')
            )
        )
    );

DROP POLICY IF EXISTS "coach_expense_receipts_delete" ON storage.objects;
CREATE POLICY "coach_expense_receipts_delete"
    ON storage.objects
    FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'coach-expense-receipts'
        AND (
            (storage.foldername(name))[1] = (SELECT auth.uid())::text
            OR EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.id = (SELECT auth.uid())
                  AND p.role IN ('admin', 'owner')
            )
        )
    );
