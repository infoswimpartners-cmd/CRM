-- ==============================================================================
-- Migration: 20261222120000_create_line_chat_channel_tables.sql
-- Description: Phase 1 LINEチャット別アプリ化・事務局/コーチ物理分離スキーマ
--   - public.line_channels（公式LINE / コーチボットのアカウントマスタ）
--   - public.line_contacts（チャンネル別コンタクト・スレッド・未読管理）
--   - public.line_messages（チャンネル別メッセージ履歴・重複排除・冪等キー）
--   - 既存 line_bot_configs からの自動同期トリガー & 初期シード
--   - RLS（管理者全操作 / コーチは自身チャンネルSELECTのみ / anon遮断）
--   - Supabase Realtime 登録（line_contacts, line_messages）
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

-- ==============================================================================
-- 1. public.line_channels（アカウント／ボットマスタ）
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.line_channels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel_type TEXT NOT NULL CHECK (channel_type IN ('official', 'coach')),
    channel_key TEXT NOT NULL UNIQUE,
    bot_config_id UUID UNIQUE REFERENCES public.line_bot_configs(id) ON DELETE SET NULL,
    coach_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    destination_user_id TEXT,
    basic_id TEXT,
    display_name TEXT NOT NULL,
    reply_enabled BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 単一の事務局公式チャンネル制約 & 主要検索インデックス
CREATE UNIQUE INDEX IF NOT EXISTS idx_line_channels_single_official
    ON public.line_channels (channel_type)
    WHERE channel_type = 'official';

CREATE UNIQUE INDEX IF NOT EXISTS idx_line_channels_destination_uid
    ON public.line_channels (destination_user_id)
    WHERE destination_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_line_channels_coach_id
    ON public.line_channels (coach_id)
    WHERE coach_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_line_channels_type_active
    ON public.line_channels (channel_type, is_active);

DROP TRIGGER IF EXISTS trg_line_channels_updated_at ON public.line_channels;
CREATE TRIGGER trg_line_channels_updated_at
    BEFORE UPDATE ON public.line_channels
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

-- line_bot_configs 変更時に line_channels のコーチチャンネルを自動同期（閲覧・監視専用固定）
CREATE OR REPLACE FUNCTION public.sync_line_channel_from_bot_config()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_clean_bot_id TEXT;
    v_dest_uid TEXT;
    v_basic_id TEXT;
    v_channel_key TEXT;
BEGIN
    v_clean_bot_id := NULLIF(btrim(COALESCE(NEW.bot_id, '')), '');
    IF v_clean_bot_id ~ '^U[0-9a-fA-F]{32}$' THEN
        v_dest_uid := v_clean_bot_id;
        v_basic_id := NULL;
    ELSIF v_clean_bot_id LIKE '@%' THEN
        v_dest_uid := NULL;
        v_basic_id := v_clean_bot_id;
    ELSE
        v_dest_uid := NULL;
        v_basic_id := NULL;
    END IF;

    v_channel_key := 'coach:' || NEW.id::text;

    INSERT INTO public.line_channels (
        channel_type,
        channel_key,
        bot_config_id,
        coach_id,
        destination_user_id,
        basic_id,
        display_name,
        reply_enabled,
        is_active
    )
    VALUES (
        'coach',
        v_channel_key,
        NEW.id,
        NEW.coach_id,
        v_dest_uid,
        v_basic_id,
        COALESCE(NULLIF(btrim(NEW.bot_name), ''), 'コーチLINEボット'),
        false,
        true
    )
    ON CONFLICT (channel_key) DO UPDATE SET
        bot_config_id = EXCLUDED.bot_config_id,
        coach_id = EXCLUDED.coach_id,
        destination_user_id = COALESCE(EXCLUDED.destination_user_id, public.line_channels.destination_user_id),
        basic_id = COALESCE(EXCLUDED.basic_id, public.line_channels.basic_id),
        display_name = EXCLUDED.display_name,
        updated_at = timezone('utc'::text, now());

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_line_channel_from_bot_config ON public.line_bot_configs;
CREATE TRIGGER trg_sync_line_channel_from_bot_config
    AFTER INSERT OR UPDATE ON public.line_bot_configs
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_line_channel_from_bot_config();

-- ==============================================================================
-- 2. public.line_contacts（チャンネル別コンタクト／スレッド管理）
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.line_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel_id UUID NOT NULL REFERENCES public.line_channels(id) ON DELETE CASCADE,
    line_user_id TEXT NOT NULL,
    student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
    lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
    display_name TEXT,
    picture_url TEXT,
    follow_status TEXT NOT NULL DEFAULT 'following' CHECK (follow_status IN ('following', 'unfollowed', 'unknown')),
    followed_at TIMESTAMPTZ,
    unfollowed_at TIMESTAMPTZ,
    unread_count INTEGER NOT NULL DEFAULT 0 CHECK (unread_count >= 0),
    needs_reply BOOLEAN NOT NULL DEFAULT false,
    assigned_staff_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    custom_status TEXT,
    custom_notes TEXT,
    last_message_at TIMESTAMPTZ,
    last_message_text TEXT,
    last_message_direction TEXT CHECK (last_message_direction IN ('inbound', 'outbound')),
    last_read_at TIMESTAMPTZ,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),

    CONSTRAINT line_contacts_channel_user_unique UNIQUE (channel_id, line_user_id)
);

-- 全FK & 主要スレッド一覧向け複合・部分インデックス
CREATE INDEX IF NOT EXISTS idx_line_contacts_channel_last_msg
    ON public.line_contacts (channel_id, last_message_at DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_line_contacts_channel_needs_reply
    ON public.line_contacts (channel_id, last_message_at DESC NULLS LAST)
    WHERE needs_reply = true;

CREATE INDEX IF NOT EXISTS idx_line_contacts_channel_unread
    ON public.line_contacts (channel_id, last_message_at DESC NULLS LAST)
    WHERE unread_count > 0;

CREATE INDEX IF NOT EXISTS idx_line_contacts_line_user_id
    ON public.line_contacts (line_user_id);

CREATE INDEX IF NOT EXISTS idx_line_contacts_student_id
    ON public.line_contacts (student_id)
    WHERE student_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_line_contacts_lead_id
    ON public.line_contacts (lead_id)
    WHERE lead_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_line_contacts_assigned_staff_id
    ON public.line_contacts (assigned_staff_id)
    WHERE assigned_staff_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_line_contacts_updated_at ON public.line_contacts;
CREATE TRIGGER trg_line_contacts_updated_at
    BEFORE UPDATE ON public.line_contacts
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

-- ==============================================================================
-- 3. public.line_messages（チャンネル別メッセージ履歴）
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.line_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    channel_id UUID NOT NULL REFERENCES public.line_channels(id) ON DELETE CASCADE,
    contact_id UUID NOT NULL REFERENCES public.line_contacts(id) ON DELETE CASCADE,
    line_user_id TEXT NOT NULL,
    line_message_id TEXT,
    legacy_source_key TEXT,
    direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
    sender_type TEXT NOT NULL CHECK (sender_type IN ('user', 'admin', 'coach', 'system_auto')),
    sender_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    sender_label TEXT,
    message_type TEXT NOT NULL DEFAULT 'text' CHECK (
        message_type IN (
            'text',
            'sticker',
            'image',
            'video',
            'audio',
            'file',
            'location',
            'flex',
            'direct_chat',
            'broadcast',
            'step_message',
            'cart_recovery',
            'confirm_30m_followup',
            'richmenu_consult_followup',
            'test_preview',
            'system'
        )
    ),
    message_text TEXT NOT NULL,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'sent', 'failed', 'skipped')),
    is_read BOOLEAN NOT NULL DEFAULT false,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 全FK & チャット履歴・重複排除向けインデックス
CREATE INDEX IF NOT EXISTS idx_line_messages_contact_sent_at
    ON public.line_messages (contact_id, sent_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_line_messages_channel_sent_at
    ON public.line_messages (channel_id, sent_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_line_messages_dedup_line_msg
    ON public.line_messages (channel_id, line_message_id)
    WHERE line_message_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_line_messages_legacy_source_key
    ON public.line_messages (legacy_source_key)
    WHERE legacy_source_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_line_messages_sender_user_id
    ON public.line_messages (sender_user_id)
    WHERE sender_user_id IS NOT NULL;

-- ==============================================================================
-- 4. RLS（Row Level Security）設定
--   - service_role: 全操作可
--   - authenticated 管理者（admin / owner）: 全操作可
--   - authenticated コーチ: 自身のコーチチャンネル（channel_type = 'coach'）の SELECT のみ
--   - anon: アクセス不可（ポリシー未定義）
-- ==============================================================================
ALTER TABLE public.line_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.line_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.line_messages ENABLE ROW LEVEL SECURITY;

-- line_channels ポリシー
DROP POLICY IF EXISTS line_channels_service_role_all ON public.line_channels;
CREATE POLICY line_channels_service_role_all
    ON public.line_channels FOR ALL TO service_role
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS line_channels_select_admin_or_own_coach ON public.line_channels;
CREATE POLICY line_channels_select_admin_or_own_coach
    ON public.line_channels FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
        OR (
            channel_type = 'coach'
            AND coach_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS line_channels_insert_admin_only ON public.line_channels;
CREATE POLICY line_channels_insert_admin_only
    ON public.line_channels FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

DROP POLICY IF EXISTS line_channels_update_admin_only ON public.line_channels;
CREATE POLICY line_channels_update_admin_only
    ON public.line_channels FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

DROP POLICY IF EXISTS line_channels_delete_admin_only ON public.line_channels;
CREATE POLICY line_channels_delete_admin_only
    ON public.line_channels FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

-- line_contacts ポリシー
DROP POLICY IF EXISTS line_contacts_service_role_all ON public.line_contacts;
CREATE POLICY line_contacts_service_role_all
    ON public.line_contacts FOR ALL TO service_role
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS line_contacts_select_admin_or_own_coach ON public.line_contacts;
CREATE POLICY line_contacts_select_admin_or_own_coach
    ON public.line_contacts FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
        OR EXISTS (
            SELECT 1 FROM public.line_channels c
            WHERE c.id = line_contacts.channel_id
              AND c.channel_type = 'coach'
              AND c.coach_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS line_contacts_insert_admin_only ON public.line_contacts;
CREATE POLICY line_contacts_insert_admin_only
    ON public.line_contacts FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

DROP POLICY IF EXISTS line_contacts_update_admin_only ON public.line_contacts;
CREATE POLICY line_contacts_update_admin_only
    ON public.line_contacts FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

DROP POLICY IF EXISTS line_contacts_delete_admin_only ON public.line_contacts;
CREATE POLICY line_contacts_delete_admin_only
    ON public.line_contacts FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

-- line_messages ポリシー
DROP POLICY IF EXISTS line_messages_service_role_all ON public.line_messages;
CREATE POLICY line_messages_service_role_all
    ON public.line_messages FOR ALL TO service_role
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS line_messages_select_admin_or_own_coach ON public.line_messages;
CREATE POLICY line_messages_select_admin_or_own_coach
    ON public.line_messages FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
        OR EXISTS (
            SELECT 1 FROM public.line_channels c
            WHERE c.id = line_messages.channel_id
              AND c.channel_type = 'coach'
              AND c.coach_id = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS line_messages_insert_admin_only ON public.line_messages;
CREATE POLICY line_messages_insert_admin_only
    ON public.line_messages FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

DROP POLICY IF EXISTS line_messages_update_admin_only ON public.line_messages;
CREATE POLICY line_messages_update_admin_only
    ON public.line_messages FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

DROP POLICY IF EXISTS line_messages_delete_admin_only ON public.line_messages;
CREATE POLICY line_messages_delete_admin_only
    ON public.line_messages FOR DELETE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role IN ('admin', 'owner')
        )
    );

-- ==============================================================================
-- 5. Supabase Realtime 登録について
--   既存 Publication のロック競合を避けるため、本マイグレーションからは分離。
--   Realtime 登録は別実行（lock_timeout='5s'）または Supabase Dashboard →
--   Database → Replication から line_contacts / line_messages を有効化すること。
-- ==============================================================================

-- ==============================================================================
-- 6. 初期チャンネルシード（公式1件 + 既存コーチボット全件）
-- ==============================================================================
INSERT INTO public.line_channels (
    channel_type,
    channel_key,
    destination_user_id,
    basic_id,
    display_name,
    reply_enabled,
    is_active
)
VALUES (
    'official',
    'official',
    'U97d99b9c221da2a8232e81e79f1b1bd9',
    '@607ekntf',
    'Swim Partners 事務局公式LINE',
    true,
    true
)
ON CONFLICT (channel_key) DO NOTHING;

INSERT INTO public.line_channels (
    channel_type,
    channel_key,
    bot_config_id,
    coach_id,
    destination_user_id,
    basic_id,
    display_name,
    reply_enabled,
    is_active
)
SELECT
    'coach',
    'coach:' || lbc.id::text,
    lbc.id,
    lbc.coach_id,
    CASE WHEN btrim(lbc.bot_id) ~ '^U[0-9a-fA-F]{32}$' THEN btrim(lbc.bot_id) ELSE NULL END,
    CASE WHEN btrim(lbc.bot_id) LIKE '@%' THEN btrim(lbc.bot_id) ELSE NULL END,
    COALESCE(NULLIF(btrim(lbc.bot_name), ''), 'コーチLINEボット'),
    false,
    true
FROM public.line_bot_configs lbc
ON CONFLICT (channel_key) DO UPDATE SET
    bot_config_id = EXCLUDED.bot_config_id,
    coach_id = EXCLUDED.coach_id,
    destination_user_id = COALESCE(EXCLUDED.destination_user_id, public.line_channels.destination_user_id),
    basic_id = COALESCE(EXCLUDED.basic_id, public.line_channels.basic_id),
    display_name = EXCLUDED.display_name,
    updated_at = timezone('utc'::text, now());
