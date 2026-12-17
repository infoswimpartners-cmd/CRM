-- 1. students テーブルへ退会日時（withdrawn_at）列を追加
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS withdrawn_at timestamptz;

COMMENT ON COLUMN public.students.withdrawn_at IS '退会日時（退会月・月次解約率計測用）';

CREATE INDEX IF NOT EXISTS idx_students_withdrawn_at
  ON public.students (withdrawn_at)
  WHERE withdrawn_at IS NOT NULL;

-- 2. 既存退会済み生徒のうち app_configs の student_withdrawal:<id> に退会日があるものを安全にバックフィル
UPDATE public.students s
SET withdrawn_at = ((ac.value::jsonb ->> 'withdrawal_date') || 'T00:00:00+09:00')::timestamptz
FROM public.app_configs ac
WHERE ac.key = 'student_withdrawal:' || s.id::text
  AND s.status = 'withdrawn'
  AND s.withdrawn_at IS NULL
  AND (ac.value::jsonb ->> 'withdrawal_date') ~ '^\d{4}-\d{2}-\d{2}$';
