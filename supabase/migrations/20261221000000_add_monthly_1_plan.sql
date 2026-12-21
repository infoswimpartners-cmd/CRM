-- ==============================================================================
-- Migration: 20261221000000_add_monthly_1_plan.sql
-- Description: 月1回会員区分（月1回・60分 ¥10,000/月）のマスタ定義を追加
--
-- 確定仕様（2026-12-21 オーナー承認済み）:
--   - 月1回・60分 ¥10,000/月（ペア受講は2人目半額ルールで ¥15,000/月）
--   - 振替は翌月末まで1回（monthly_lesson_limit = 1, max_rollover_limit = 1）
--   - 入会金・年会費0円（システム管理費は吸収）
--   - 交通費・通常施設利用料込み（1,000円超は超過分実費、本人入場料別途）
--   - キャンセル前日正午（12:00）まで無料
--
-- 安全設計:
--   - 冪等（再実行安全）
--   - 既存の会員区分（月1回特例・月2回・月4回・単発等）や既存会員レコードには一切触れない
--   - Stripe本番 Price ID / Product ID はオーナー承認後に scripts/setup-monthly-1-stripe.mjs --mode live --confirm-live で作成し、出力SQLで紐付ける
-- ==============================================================================

-- 1. 標準レッスンマスタへ「月1回プラン（60分）」を追加（存在しない場合のみ）
INSERT INTO public.lesson_masters (
    name,
    unit_price,
    pair_unit_price,
    active,
    show_in_enroll,
    pricing_group,
    display_order,
    is_trial
)
SELECT
    '月1回プラン（60分）',
    10000,
    15000,
    true,
    false,
    '2026年7月新料金',
    0,
    false
WHERE NOT EXISTS (
    SELECT 1
    FROM public.lesson_masters
    WHERE name = '月1回プラン（60分）'
);

-- 2. 会員区分マスタへ「月1回プラン（60分）」を追加（存在しない場合のみ）
--    ※ 既存の「月1回プラン【60分】（特例）」等の既存レコードには一切変更を加えない
INSERT INTO public.membership_types (
    name,
    fee,
    pair_fee,
    display_order,
    active,
    show_in_enroll,
    pricing_group,
    is_package,
    monthly_lesson_limit,
    max_rollover_limit,
    min_contract_months,
    lock_period_months,
    default_lesson_master_id,
    description,
    rules
)
SELECT
    '月1回プラン（60分）',
    10000,
    15000,
    1,
    true,
    true,
    '2026年7月新料金',
    false,
    1,
    1,
    0,
    0,
    lm.id,
    '月1回・60分 ¥10,000/月の定期プラン。入会金・年会費0円（システム管理費なし）、振替は翌月末まで1回可能です。',
    'コーチの交通費・通常施設利用料込み（1,000円超は超過分実費、本人入場料別途）。'
        || E'\n' || '振替は翌月末まで1回可能です（在籍中のみ有効）。'
        || E'\n' || 'キャンセル・日時変更は前日12:00（正午）まで無料です。'
        || E'\n' || '入会金・年会費は0円です（システム管理費なし）。'
FROM public.lesson_masters lm
WHERE lm.name = '月1回プラン（60分）'
  AND NOT EXISTS (
      SELECT 1
      FROM public.membership_types
      WHERE name = '月1回プラン（60分）'
  )
LIMIT 1;

-- 3. 会員区分 × 標準レッスン紐付け（報酬基準単価 10,000円：既存の月2回/月4回 60分と統一）
INSERT INTO public.membership_type_lessons (
    membership_type_id,
    lesson_master_id,
    reward_price,
    show_in_enroll
)
SELECT
    mt.id,
    lm.id,
    10000,
    true
FROM public.membership_types mt
CROSS JOIN public.lesson_masters lm
WHERE mt.name = '月1回プラン（60分）'
  AND lm.name = '月1回プラン（60分）'
  AND NOT EXISTS (
      SELECT 1
      FROM public.membership_type_lessons mtl
      WHERE mtl.membership_type_id = mt.id
        AND mtl.lesson_master_id = lm.id
  );
