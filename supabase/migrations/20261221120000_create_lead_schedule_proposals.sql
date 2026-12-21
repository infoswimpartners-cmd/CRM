-- ==============================================================================
-- Migration: 20261221120000_create_lead_schedule_proposals.sql
-- Description: 体験レッスン「コーチ日程逆提案・安全半自動調整システム」用スキーマ
--   - leads テーブルへ日程提案サブステータス・リマインド停止・エスカレーション管理カラムを追加
--   - lead_schedule_proposals（コーチからの候補日時枠＋Googleカレンダー仮押さえ管理）を作成
--   - lead_proposal_events（監査・通知・冪等ログ）を作成
--   - accept_lead_schedule_proposal（排他ロック付き原子的確定RPC、service_role専用）を作成
-- ==============================================================================

-- 0. updated_at 自動更新関数（未作成環境向け）
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$;

-- 1. leads テーブルへの非破壊カラム追加
ALTER TABLE public.leads
    ADD COLUMN IF NOT EXISTS proposal_status TEXT NOT NULL DEFAULT 'none'
        CHECK (proposal_status IN (
            'none',
            'collecting',
            'pending_admin',
            'sent_to_customer',
            'customer_reproposed',
            'confirmed',
            'escalated'
        )),
    ADD COLUMN IF NOT EXISTS proposal_round INTEGER NOT NULL DEFAULT 1 CHECK (proposal_round >= 1),
    ADD COLUMN IF NOT EXISTS auto_proposal_enabled BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS proposal_notify_after TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS proposal_last_sent_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS proposal_reminder_sent_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS proposal_escalated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS proposal_customer_replied_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS customer_reproposal_note TEXT,
    ADD COLUMN IF NOT EXISTS proposal_admin_message TEXT;

-- バッチ処理用の部分インデックス（未確定リードのみ高速抽出）
CREATE INDEX IF NOT EXISTS idx_leads_proposal_notify_due
    ON public.leads (proposal_notify_after)
    WHERE assigned_coach_id IS NULL
      AND proposal_status = 'collecting'
      AND auto_proposal_enabled = true
      AND proposal_notify_after IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_proposal_active_status
    ON public.leads (proposal_status, proposal_last_sent_at)
    WHERE assigned_coach_id IS NULL
      AND proposal_status IN ('none', 'collecting', 'pending_admin', 'sent_to_customer', 'customer_reproposed');

-- 2. lead_schedule_proposals テーブル作成（1行 = 1コーチの1候補日時枠）
CREATE TABLE IF NOT EXISTS public.lead_schedule_proposals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
    coach_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    round_no INTEGER NOT NULL DEFAULT 1 CHECK (round_no >= 1),

    -- 提案日時（UTC TIMESTAMPTZ + 既存 confirmed_datetime 互換文字列）
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    duration_minutes SMALLINT NOT NULL DEFAULT 60 CHECK (duration_minutes IN (60, 90, 120)),
    formatted_datetime TEXT NOT NULL,

    -- 会場情報
    location TEXT NOT NULL,
    is_location_proposal BOOLEAN NOT NULL DEFAULT false,
    location_proposal_note TEXT,

    -- 2人目生徒あり案件のレッスン形式（true: 1人ずつ60分×2 / false: 2名同時ペア）
    split_individual BOOLEAN NOT NULL DEFAULT true,

    -- 品質担保のためコーチ自由記述は廃止し、事前定義の定型タグ配列のみ保持
    preset_tags TEXT[] NOT NULL DEFAULT '{}'::TEXT[],

    -- コーチGoogleカレンダーへの自動仮押さえイベントID（確定・落選・期限切れ時に自動削除）
    calendar_hold_event_id TEXT,

    -- 登録元（コーチ本人 or 管理者代理登録）
    proposed_by_role TEXT NOT NULL DEFAULT 'coach' CHECK (proposed_by_role IN ('coach', 'admin')),
    proposed_by_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,

    -- 枠ステータス
    status TEXT NOT NULL DEFAULT 'pending_admin' CHECK (
        status IN (
            'pending_admin',
            'open',
            'accepted',
            'closed',
            'withdrawn',
            'declined_by_customer',
            'expired'
        )
    ),

    expires_at TIMESTAMPTZ NOT NULL,
    notified_to_customer_at TIMESTAMPTZ,
    accepted_at TIMESTAMPTZ,
    closed_reason TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),

    CONSTRAINT lead_schedule_proposals_time_valid CHECK (end_time > start_time)
);

-- 外部キー・主要検索向けインデックス
CREATE INDEX IF NOT EXISTS idx_lsp_lead_id_status_start
    ON public.lead_schedule_proposals (lead_id, status, start_time);

CREATE INDEX IF NOT EXISTS idx_lsp_coach_active_slots
    ON public.lead_schedule_proposals (coach_id, start_time, end_time)
    WHERE status IN ('pending_admin', 'open');

CREATE INDEX IF NOT EXISTS idx_lsp_expires_active
    ON public.lead_schedule_proposals (expires_at)
    WHERE status IN ('pending_admin', 'open');

CREATE INDEX IF NOT EXISTS idx_lsp_proposed_by_user_id
    ON public.lead_schedule_proposals (proposed_by_user_id)
    WHERE proposed_by_user_id IS NOT NULL;

-- updated_at 自動更新トリガー
DROP TRIGGER IF EXISTS trg_lead_schedule_proposals_updated_at ON public.lead_schedule_proposals;
CREATE TRIGGER trg_lead_schedule_proposals_updated_at
    BEFORE UPDATE ON public.lead_schedule_proposals
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- RLS 有効化・ポリシー定義
ALTER TABLE public.lead_schedule_proposals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lsp_service_role_all" ON public.lead_schedule_proposals;
CREATE POLICY "lsp_service_role_all"
    ON public.lead_schedule_proposals
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "lsp_select_own_or_admin" ON public.lead_schedule_proposals;
CREATE POLICY "lsp_select_own_or_admin"
    ON public.lead_schedule_proposals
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

DROP POLICY IF EXISTS "lsp_insert_own_or_admin" ON public.lead_schedule_proposals;
CREATE POLICY "lsp_insert_own_or_admin"
    ON public.lead_schedule_proposals
    FOR INSERT
    TO authenticated
    WITH CHECK (
        (
            coach_id = (SELECT auth.uid())
            AND proposed_by_role = 'coach'
            AND status IN ('pending_admin', 'open')
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

DROP POLICY IF EXISTS "lsp_update_own_withdraw_or_admin" ON public.lead_schedule_proposals;
CREATE POLICY "lsp_update_own_withdraw_or_admin"
    ON public.lead_schedule_proposals
    FOR UPDATE
    TO authenticated
    USING (
        (
            coach_id = (SELECT auth.uid())
            AND status IN ('pending_admin', 'open')
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    )
    WITH CHECK (
        (
            coach_id = (SELECT auth.uid())
            AND status = 'withdrawn'
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

DROP POLICY IF EXISTS "lsp_delete_admin_only" ON public.lead_schedule_proposals;
CREATE POLICY "lsp_delete_admin_only"
    ON public.lead_schedule_proposals
    FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

-- 3. lead_proposal_events テーブル作成（監査・通知・冪等ログ）
CREATE TABLE IF NOT EXISTS public.lead_proposal_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
    proposal_id UUID REFERENCES public.lead_schedule_proposals(id) ON DELETE SET NULL,
    actor_type TEXT NOT NULL CHECK (actor_type IN ('coach', 'customer', 'admin', 'system')),
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    event_type TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_lpe_lead_id_created
    ON public.lead_proposal_events (lead_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lpe_proposal_id
    ON public.lead_proposal_events (proposal_id)
    WHERE proposal_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_lpe_actor_id
    ON public.lead_proposal_events (actor_id)
    WHERE actor_id IS NOT NULL;

ALTER TABLE public.lead_proposal_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "lpe_service_role_all" ON public.lead_proposal_events;
CREATE POLICY "lpe_service_role_all"
    ON public.lead_proposal_events
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "lpe_select_admin_only" ON public.lead_proposal_events;
CREATE POLICY "lpe_select_admin_only"
    ON public.lead_proposal_events
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

-- 4. 原子的確定用 Postgres RPC（排他ロックにより二重確定・同時アサイン競合を完全防止）
-- ※ 外部API（Stripe / LINE / Google Calendar / Google Chat）は必ずトランザクション外で実行する
CREATE OR REPLACE FUNCTION public.accept_lead_schedule_proposal(
    p_lead_id UUID,
    p_proposal_id UUID,
    p_allow_pending_admin BOOLEAN DEFAULT false
)
RETURNS TABLE (
    accepted BOOLEAN,
    error_code TEXT,
    coach_id UUID,
    formatted_datetime TEXT,
    location TEXT,
    is_location_proposal BOOLEAN,
    location_proposal_note TEXT,
    split_individual BOOLEAN,
    accepted_calendar_hold_event_id TEXT,
    released_holds JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_lead RECORD;
    v_prop RECORD;
    v_released_holds JSONB;
BEGIN
    -- 1. リードを行ロックして競合アサインを排他
    SELECT l.id, l.assigned_coach_id, l.status
      INTO v_lead
      FROM public.leads l
     WHERE l.id = p_lead_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT
            false, 'LEAD_NOT_FOUND', NULL::UUID, NULL::TEXT, NULL::TEXT,
            false, NULL::TEXT, true, NULL::TEXT, '[]'::JSONB;
        RETURN;
    END IF;

    IF v_lead.assigned_coach_id IS NOT NULL OR v_lead.status = '体験確定' THEN
        RETURN QUERY SELECT
            false, 'ALREADY_ASSIGNED', NULL::UUID, NULL::TEXT, NULL::TEXT,
            false, NULL::TEXT, true, NULL::TEXT, '[]'::JSONB;
        RETURN;
    END IF;

    -- 2. 対象提案枠を行ロックして有効性検証
    SELECT *
      INTO v_prop
      FROM public.lead_schedule_proposals lsp
     WHERE lsp.id = p_proposal_id
       AND lsp.lead_id = p_lead_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT
            false, 'PROPOSAL_NOT_FOUND', NULL::UUID, NULL::TEXT, NULL::TEXT,
            false, NULL::TEXT, true, NULL::TEXT, '[]'::JSONB;
        RETURN;
    END IF;

    IF v_prop.status <> 'open' AND NOT (p_allow_pending_admin AND v_prop.status = 'pending_admin') THEN
        RETURN QUERY SELECT
            false, 'PROPOSAL_UNAVAILABLE', NULL::UUID, NULL::TEXT, NULL::TEXT,
            false, NULL::TEXT, true, NULL::TEXT, '[]'::JSONB;
        RETURN;
    END IF;

    IF v_prop.expires_at <= timezone('utc'::text, now()) AND NOT p_allow_pending_admin THEN
        UPDATE public.lead_schedule_proposals
           SET status = 'expired',
               closed_reason = 'expired_before_accept',
               updated_at = timezone('utc'::text, now())
         WHERE id = p_proposal_id;

        RETURN QUERY SELECT
            false, 'PROPOSAL_EXPIRED', NULL::UUID, NULL::TEXT, NULL::TEXT,
            false, NULL::TEXT, true, NULL::TEXT, '[]'::JSONB;
        RETURN;
    END IF;

    -- 3. 採用枠を accepted に更新
    UPDATE public.lead_schedule_proposals
       SET status = 'accepted',
           accepted_at = timezone('utc'::text, now()),
           updated_at = timezone('utc'::text, now())
     WHERE id = p_proposal_id;

    -- 4. 同一リードの他のアクティブ枠を一括クローズし、仮押さえ解放対象をJSONBで収集
    WITH closed_rows AS (
        UPDATE public.lead_schedule_proposals
           SET status = 'closed',
               closed_reason = 'other_proposal_accepted',
               updated_at = timezone('utc'::text, now())
         WHERE lead_id = p_lead_id
           AND id <> p_proposal_id
           AND status IN ('open', 'pending_admin')
        RETURNING
            id AS proposal_id,
            lead_schedule_proposals.coach_id AS held_coach_id,
            calendar_hold_event_id,
            formatted_datetime AS held_datetime,
            location AS held_location
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'proposal_id', cr.proposal_id,
                'coach_id', cr.held_coach_id,
                'calendar_hold_event_id', cr.calendar_hold_event_id,
                'formatted_datetime', cr.held_datetime,
                'location', cr.held_location
            )
        ),
        '[]'::JSONB
    )
      INTO v_released_holds
      FROM closed_rows cr;

    -- 5. leads を体験確定状態へ原子的に更新
    UPDATE public.leads
       SET assigned_coach_id = v_prop.coach_id::text,
           status = '体験確定',
           assigned_at = timezone('utc'::text, now()),
           confirmed_datetime = v_prop.formatted_datetime,
           confirmed_location = v_prop.location,
           proposal_status = 'confirmed'
     WHERE id = p_lead_id;

    RETURN QUERY SELECT
        true,
        NULL::TEXT,
        v_prop.coach_id,
        v_prop.formatted_datetime,
        v_prop.location,
        v_prop.is_location_proposal,
        v_prop.location_proposal_note,
        v_prop.split_individual,
        v_prop.calendar_hold_event_id,
        v_released_holds;
END;
$$;

-- SECURITY DEFINER 関数の実行権限を service_role のみに厳格制限
REVOKE ALL ON FUNCTION public.accept_lead_schedule_proposal(UUID, UUID, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_lead_schedule_proposal(UUID, UUID, BOOLEAN) FROM anon;
REVOKE ALL ON FUNCTION public.accept_lead_schedule_proposal(UUID, UUID, BOOLEAN) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.accept_lead_schedule_proposal(UUID, UUID, BOOLEAN) TO service_role;

-- 5. 日程逆提案自動化設定の安全デフォルト値を app_configs へ投入
INSERT INTO public.app_configs (key, value, description)
VALUES
    (
        'lead_proposal_auto_send_enabled',
        'false',
        'コーチからの日程提案を事務局承認なしで自動集約送信するか（安全デフォルト: false = 管理者1タップ承認送信）'
    ),
    (
        'lead_proposal_batch_delay_minutes',
        '15',
        '自動送信モード時に複数コーチの提案を集約待機する分数'
    ),
    (
        'lead_proposal_ttl_hours',
        '36',
        'コーチ提案枠の仮押さえ有効期限（時間）'
    ),
    (
        'lead_proposal_reminder_hours',
        '24',
        '未回答かつLINE返信のない顧客へ期限前リマインドを送るまでの経過時間（時間）'
    ),
    (
        'lead_proposal_no_offer_escalate_hours',
        '24',
        '募集開始後にアサイン・提案ともに0件の場合に管理者へエスカレーションする経過時間（時間）'
    )
ON CONFLICT (key) DO NOTHING;
