-- ==============================================================================
-- Migration: 20261227040000_consultation_mode_rpc.sql
-- Description: 「日程相談中（先行担当決定）」モードと日程候補選択の連動対応
--   - accept_lead_schedule_proposal RPC を更新し、
--     leads.status = '日程相談中' かつ assigned_coach_id = 提案コーチ本人の場合に
--     お客様または管理者が候補枠を選択して原子的に '体験確定' へ昇格できるよう拡張
-- ==============================================================================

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

    -- すでに体験確定済み、または他コーチが担当（日程相談中含む）の場合は排他エラー
    IF v_lead.status = '体験確定'
       OR (
           v_lead.assigned_coach_id IS NOT NULL
           AND NOT (
               v_lead.status = '日程相談中'
               AND v_lead.assigned_coach_id::text = v_prop.coach_id::text
           )
       )
    THEN
        RETURN QUERY SELECT
            false, 'ALREADY_ASSIGNED', NULL::UUID, NULL::TEXT, NULL::TEXT,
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
           assigned_at = COALESCE(assigned_at, timezone('utc'::text, now())),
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

REVOKE ALL ON FUNCTION public.accept_lead_schedule_proposal(UUID, UUID, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_lead_schedule_proposal(UUID, UUID, BOOLEAN) FROM anon;
REVOKE ALL ON FUNCTION public.accept_lead_schedule_proposal(UUID, UUID, BOOLEAN) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.accept_lead_schedule_proposal(UUID, UUID, BOOLEAN) TO service_role;
