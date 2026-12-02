-- =============================================================================
-- マイグレーション: ポータル全体（管理・コーチ・会員）パフォーマンス改善用インデックス追加
-- 作成日: 2026-12-01
-- 対象テーブル:
--   1. public.lessons
--   2. public.lesson_schedules
--   3. public.student_coaches
--   4. public.students
--   5. public.notifications
--   6. public.membership_change_requests
--   7. public.ticket_transactions
--
-- 【適用上の注意】
-- - 本SQLは Supabase SQL Editor / マイグレーションツール上で冪等に実行できるよう
--   CREATE INDEX IF NOT EXISTS を使用しています。
-- - 既存マイグレーションで作成済みのインデックス名（idx_lessons_coach_date,
--   students_auth_user_id_idx, students_line_user_id_idx）を揃えることで、
--   重複インデックスの作成を防いでいます。
-- - 本番環境でテーブルロック（書き込みブロック）を避けたい場合は、
--   ファイル下部の「本番無停止適用用（CONCURRENTLY 版）」を
--   トランザクション外（BEGIN/COMMIT なし）で 1 文ずつ実行してください。
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. lessons（レッスン実績・レポート一覧・コーチ別/生徒別履歴）
-- -----------------------------------------------------------------------------
-- 管理者ダッシュボード・レポート一覧・売上集計の期間検索 / 日付降順ソート
CREATE INDEX IF NOT EXISTS idx_lessons_lesson_date_desc
    ON public.lessons (lesson_date DESC);

-- コーチ別レッスン履歴（既存 20260116100001_add_performance_indexes.sql と同名で冪等化）
CREATE INDEX IF NOT EXISTS idx_lessons_coach_date
    ON public.lessons (coach_id, lesson_date DESC);

-- 会員ダッシュボード・レポート一覧の生徒別レッスン検索 / 日付降順ソート
CREATE INDEX IF NOT EXISTS idx_lessons_student_date_desc
    ON public.lessons (student_id, lesson_date DESC);

-- -----------------------------------------------------------------------------
-- 2. lesson_schedules（予約スケジュール・未請求レッスン一覧）
-- -----------------------------------------------------------------------------
-- 管理者スケジュール画面の期間範囲検索
CREATE INDEX IF NOT EXISTS idx_lesson_schedules_start_time
    ON public.lesson_schedules (start_time);

-- コーチ別スケジュール検索
CREATE INDEX IF NOT EXISTS idx_lesson_schedules_coach_start_time
    ON public.lesson_schedules (coach_id, start_time);

-- 会員ダッシュボードのスケジュール履歴（降順・上位50件）
CREATE INDEX IF NOT EXISTS idx_lesson_schedules_student_start_time_desc
    ON public.lesson_schedules (student_id, start_time DESC);

-- 会員お支払い画面の未請求レッスン検索（student_id + billing_status + start_time昇順）
CREATE INDEX IF NOT EXISTS idx_lesson_schedules_student_billing_start_time
    ON public.lesson_schedules (student_id, billing_status, start_time);

-- -----------------------------------------------------------------------------
-- 3. student_coaches（担当コーチと生徒の紐付け）
-- -----------------------------------------------------------------------------
-- コーチID起点で担当生徒を引くクエリ向け（UNIQUE(student_id, coach_id) の逆引き補完）
CREATE INDEX IF NOT EXISTS idx_student_coaches_coach_student
    ON public.student_coaches (coach_id, student_id);

-- 生徒ID起点の担当コーチ参照
CREATE INDEX IF NOT EXISTS idx_student_coaches_student_id
    ON public.student_coaches (student_id);

-- -----------------------------------------------------------------------------
-- 4. students（会員ポータル認証・LINE連携・ステータス別抽出）
-- -----------------------------------------------------------------------------
-- Supabase Auth ID での会員解決（既存 20260217100000_add_member_auth_fields.sql と同名）
CREATE UNIQUE INDEX IF NOT EXISTS students_auth_user_id_idx
    ON public.students (auth_user_id);

-- LINE ユーザーID での会員解決（既存 20240115100000_add_line_user_id.sql と同名）
CREATE INDEX IF NOT EXISTS students_line_user_id_idx
    ON public.students (line_user_id);

-- 顧客一覧・ダッシュボード集計でのステータス絞り込み
CREATE INDEX IF NOT EXISTS idx_students_status
    ON public.students (status);

-- -----------------------------------------------------------------------------
-- 5. notifications（会員ヘッダー未読件数・お知らせ一覧）
-- ※ 対象環境に public.notifications テーブルが存在する場合のみ作成（未作成環境でのエラー防止）
-- -----------------------------------------------------------------------------
-- 未読カウント（student_id + is_read = false）および作成日時降順一覧
DO $$
BEGIN
    IF to_regclass('public.notifications') IS NOT NULL THEN
        CREATE INDEX IF NOT EXISTS idx_notifications_student_read_created_desc
            ON public.notifications (student_id, is_read, created_at DESC);
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 6. membership_change_requests（プラン変更申請・承認画面）
-- -----------------------------------------------------------------------------
-- 管理者承認画面でのステータス別・作成日時降順一覧
CREATE INDEX IF NOT EXISTS idx_membership_change_requests_status_created_desc
    ON public.membership_change_requests (status, created_at DESC);

-- 会員お支払い画面での保留中申請チェック
CREATE INDEX IF NOT EXISTS idx_membership_change_requests_student_status
    ON public.membership_change_requests (student_id, status);

-- -----------------------------------------------------------------------------
-- 7. ticket_transactions（チケット取引履歴）
-- -----------------------------------------------------------------------------
-- 会員チケット画面での生徒別・作成日時降順一覧
CREATE INDEX IF NOT EXISTS idx_ticket_transactions_student_created_desc
    ON public.ticket_transactions (student_id, created_at DESC);


-- =============================================================================
-- 【本番無停止適用用（CONCURRENTLY 版）】
-- ※ CONCURRENTLY はトランザクションブロック内で実行できないため、
--    psql または Supabase SQL Editor で「1文ずつ」実行してください。
-- =============================================================================
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_lessons_lesson_date_desc ON public.lessons (lesson_date DESC);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_lessons_coach_date ON public.lessons (coach_id, lesson_date DESC);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_lessons_student_date_desc ON public.lessons (student_id, lesson_date DESC);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_lesson_schedules_start_time ON public.lesson_schedules (start_time);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_lesson_schedules_coach_start_time ON public.lesson_schedules (coach_id, start_time);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_lesson_schedules_student_start_time_desc ON public.lesson_schedules (student_id, start_time DESC);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_lesson_schedules_student_billing_start_time ON public.lesson_schedules (student_id, billing_status, start_time);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_student_coaches_coach_student ON public.student_coaches (coach_id, student_id);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_student_coaches_student_id ON public.student_coaches (student_id);
-- CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS students_auth_user_id_idx ON public.students (auth_user_id);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS students_line_user_id_idx ON public.students (line_user_id);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_students_status ON public.students (status);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_membership_change_requests_status_created_desc ON public.membership_change_requests (status, created_at DESC);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_membership_change_requests_student_status ON public.membership_change_requests (student_id, status);
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ticket_transactions_student_created_desc ON public.ticket_transactions (student_id, created_at DESC);
--
-- 【オプション（public.notifications テーブルを作成済みの場合のみ実行）】
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_notifications_student_read_created_desc ON public.notifications (student_id, is_read, created_at DESC);


-- =============================================================================
-- 【適用後の検証手順（EXPLAIN ANALYZE）】
-- 適用後、ANALYZE で統計情報を更新したうえで、代表的なクエリに対して
-- Index Scan / Index Only Scan が選択されることを確認してください。
-- ※ テスト顧客で検証する場合は、必ず会員番号 0035（テスト太郎）の student_id を使用してください。
-- =============================================================================
-- -- 1. 統計情報の更新（実在6テーブル）
-- ANALYZE public.lessons;
-- ANALYZE public.lesson_schedules;
-- ANALYZE public.student_coaches;
-- ANALYZE public.students;
-- ANALYZE public.membership_change_requests;
-- ANALYZE public.ticket_transactions;
-- -- （オプション：public.notifications テーブルを作成済みの場合のみ）
-- -- ANALYZE public.notifications;
--
-- -- 2. 作成済みインデックス一覧の確認
-- SELECT tablename, indexname, indexdef
-- FROM pg_indexes
-- WHERE schemaname = 'public'
--   AND tablename IN (
--     'lessons',
--     'lesson_schedules',
--     'student_coaches',
--     'students',
--     'notifications',
--     'membership_change_requests',
--     'ticket_transactions'
--   )
-- ORDER BY tablename, indexname;
--
-- -- 3. 代表クエリの実行計画確認例（<STUDENT_ID_0035> は会員番号0035のUUIDに置換）
-- EXPLAIN (ANALYZE, BUFFERS)
-- SELECT id, lesson_date, location, status
-- FROM public.lessons
-- WHERE student_id = '<STUDENT_ID_0035>'
-- ORDER BY lesson_date DESC
-- LIMIT 50;
--
-- EXPLAIN (ANALYZE, BUFFERS)
-- SELECT id, start_time, title, price
-- FROM public.lesson_schedules
-- WHERE student_id = '<STUDENT_ID_0035>'
--   AND billing_status IN ('future_billing', 'pending')
-- ORDER BY start_time ASC;
--
-- EXPLAIN (ANALYZE, BUFFERS)
-- SELECT count(*)
-- FROM public.notifications
-- WHERE student_id = '<STUDENT_ID_0035>'
--   AND is_read = false;
--
-- EXPLAIN (ANALYZE, BUFFERS)
-- SELECT id, change_amount, reason, created_at
-- FROM public.ticket_transactions
-- WHERE student_id = '<STUDENT_ID_0035>'
-- ORDER BY created_at DESC
-- LIMIT 50;
