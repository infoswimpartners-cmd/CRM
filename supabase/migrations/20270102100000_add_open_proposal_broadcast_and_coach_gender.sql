-- ==============================================================================
-- Migration: 20270102100000_add_open_proposal_broadcast_and_coach_gender.sql
-- Description: 日程未定・提案型 体験レッスン申込フロー用スキーマ拡張
--   - profiles.gender: コーチの性別（male / female）
--   - leads: proposal_mode, proposal_auto_send_threshold, proposal_wait_hours,
--            proposal_broadcast_started_at の追加および proposal_status への 'dispatching' 追加
--   - lead_schedule_proposals.coach_gender: 提案枠ごとのコーチ性別スナップショット
--   - 全コーチ募集・収集中リード抽出用の部分インデックス追加
-- ==============================================================================

-- 1. profiles テーブルへ性別カラムを追加（コーチの男女明記・選択用）
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS gender TEXT
        CHECK (gender IN ('male', 'female'));

-- 2. leads テーブルへ全コーチ一斉募集・自動送信しきい値・待機時間カラムを追加
ALTER TABLE public.leads
    ADD COLUMN IF NOT EXISTS proposal_mode TEXT NOT NULL DEFAULT 'standard'
        CHECK (proposal_mode IN ('standard', 'open_broadcast')),
    ADD COLUMN IF NOT EXISTS proposal_auto_send_threshold SMALLINT NOT NULL DEFAULT 3
        CHECK (proposal_auto_send_threshold BETWEEN 1 AND 20),
    ADD COLUMN IF NOT EXISTS proposal_wait_hours SMALLINT NOT NULL DEFAULT 48
        CHECK (proposal_wait_hours BETWEEN 1 AND 168),
    ADD COLUMN IF NOT EXISTS proposal_broadcast_started_at TIMESTAMPTZ;

-- 3. leads.proposal_status の CHECK 制約を動的に差し替え、同時送信防止用の 'dispatching' を追加
DO $$
DECLARE
    v_conname TEXT;
BEGIN
    SELECT c.conname
      INTO v_conname
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public'
       AND t.relname = 'leads'
       AND c.contype = 'c'
       AND pg_get_constraintdef(c.oid) LIKE '%proposal_status%';

    IF v_conname IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.leads DROP CONSTRAINT %I', v_conname);
    END IF;
END;
$$;

ALTER TABLE public.leads
    ADD CONSTRAINT leads_proposal_status_check
        CHECK (proposal_status IN (
            'none',
            'collecting',
            'dispatching',
            'pending_admin',
            'sent_to_customer',
            'customer_reproposed',
            'confirmed',
            'escalated'
        ));

-- 4. lead_schedule_proposals テーブルへコーチ性別スナップショットを追加
ALTER TABLE public.lead_schedule_proposals
    ADD COLUMN IF NOT EXISTS coach_gender TEXT
        CHECK (coach_gender IN ('male', 'female'));

-- 5. 全コーチ一斉募集・収集中案件の高速抽出用部分インデックスを追加
CREATE INDEX IF NOT EXISTS idx_leads_open_broadcast_collecting
    ON public.leads (proposal_mode, proposal_status, proposal_notify_after)
    WHERE assigned_coach_id IS NULL
      AND proposal_status = 'collecting';
