/**
 * Phase 1: 正規化されたチャンネル分離LINEチャットデータ層
 *
 * 責務:
 *   - 事務局公式LINE（channel_type = 'official', reply_enabled = true）と
 *     各コーチLINEボット（channel_type = 'coach', reply_enabled = false）を
 *     DBテーブル（line_channels / line_contacts / line_messages）上で物理分離する。
 *   - Phase 1 では既存処理（app_configs / line_monitoring_logs）を壊さず、
 *     すべての書き込みをフェイルセーフなデュアルライトとして実行する。
 *   - Phase 2 専用アプリ（line.swim-partners.com）向けの読み取りAPIも提供する。
 */

import { createAdminClient } from '@/lib/supabase/admin';

export const OFFICIAL_CHANNEL_KEY = 'official';
export const OFFICIAL_BOT_USER_ID = 'U97d99b9c221da2a8232e81e79f1b1bd9';
export const OFFICIAL_BOT_BASIC_ID = '@607ekntf';
export const OFFICIAL_CHANNEL_DISPLAY_NAME = 'Swim Partners 事務局公式LINE';

export type LineChannelType = 'official' | 'coach';

export type NormalizedMessageType =
    | 'text'
    | 'sticker'
    | 'image'
    | 'video'
    | 'audio'
    | 'file'
    | 'location'
    | 'flex'
    | 'direct_chat'
    | 'broadcast'
    | 'step_message'
    | 'cart_recovery'
    | 'confirm_30m_followup'
    | 'richmenu_consult_followup'
    | 'test_preview'
    | 'system';

const VALID_MESSAGE_TYPES = new Set<string>([
    'text', 'sticker', 'image', 'video', 'audio', 'file', 'location', 'flex',
    'direct_chat', 'broadcast', 'step_message', 'cart_recovery',
    'confirm_30m_followup', 'richmenu_consult_followup', 'test_preview', 'system',
]);

// ==============================================================================
// 1. 純粋ヘルパー（ユニットテスト対象）
// ==============================================================================

/**
 * line_bot_configs.bot_id を destination_user_id（U+32hex）と basic_id（@...）に正規化する
 */
export function normalizeBotIdFields(botId: string | null | undefined): {
    destinationUserId: string | null;
    basicId: string | null;
} {
    const clean = typeof botId === 'string' ? botId.trim() : '';
    if (!clean) {
        return { destinationUserId: null, basicId: null };
    }
    if (/^U[0-9a-fA-F]{32}$/.test(clean)) {
        return { destinationUserId: clean, basicId: null };
    }
    if (clean.startsWith('@')) {
        return { destinationUserId: null, basicId: clean };
    }
    return { destinationUserId: null, basicId: null };
}

/**
 * コーチボット設定IDから一意の channel_key を生成する
 */
export function buildCoachChannelKey(botConfigId: string): string {
    return `coach:${botConfigId.trim()}`;
}

/**
 * 専用LINEチャットアプリ（/line-chat または line.swim-partners.com）へのディープリンクURLを組み立てる
 */
export function buildLineChatAppUrl(params?: {
    baseUrl?: string;
    channel?: string | null;
    contact?: string | null;
    user?: string | null;
}): string {
    const rawBase =
        params?.baseUrl?.trim() ||
        process.env.NEXT_PUBLIC_LINE_CHAT_APP_URL?.trim() ||
        'https://manager.swim-partners.com/line-chat';
    const base = rawBase.replace(/\/+$/, '');

    const qs = new URLSearchParams();
    if (params?.channel?.trim()) qs.set('channel', params.channel.trim());
    if (params?.contact?.trim()) qs.set('contact', params.contact.trim());
    if (params?.user?.trim()) qs.set('user', params.user.trim());

    const query = qs.toString();
    return query ? `${base}?${query}` : base;
}

/**
 * レガシー line_chat_history 内のレコードがコーチボット由来かどうか判定する
 */
export function isLegacyCoachMessageRecord(msg: {
    sender_type?: string | null;
    sender_label?: string | null;
    metadata?: Record<string, any> | null;
}): boolean {
    if (!msg) return false;
    if (msg.metadata?.is_official_bot === false) return true;
    if (msg.sender_type === 'coach') return true;
    const label = String(msg.sender_label || '');
    if (/\([^)]*(コーチ|ボット)[^)]*\)$/.test(label)) return true;
    return false;
}

/**
 * Webhook 受信イベントの送信先から正規チャンネル識別情報を決定する
 */
export function classifyWebhookChannelTarget(params: {
    isOfficialBot: boolean;
    botConfigId?: string | null;
    coachId?: string | null;
    destination?: string | null;
    botName?: string | null;
}): {
    channelType: LineChannelType;
    channelKey: string;
    replyEnabled: boolean;
    displayName: string;
} {
    if (params.isOfficialBot) {
        return {
            channelType: 'official',
            channelKey: OFFICIAL_CHANNEL_KEY,
            replyEnabled: true,
            displayName: OFFICIAL_CHANNEL_DISPLAY_NAME,
        };
    }

    const fallbackKey = params.coachId
        ? `coach_profile:${params.coachId.trim()}`
        : `coach_dest:${(params.destination || 'unknown').trim()}`;

    return {
        channelType: 'coach',
        channelKey: params.botConfigId ? buildCoachChannelKey(params.botConfigId) : fallbackKey,
        replyEnabled: false,
        displayName: params.botName?.trim() || 'コーチLINEボット',
    };
}

/**
 * line_monitoring_logs.message_text の `(顧客): ` / `(コーチ): ` プレフィックスを除去する
 */
export function normalizeMonitoringLogText(rawText: string): string {
    if (typeof rawText !== 'string') return '';
    return rawText
        .replace(/^\((顧客|コーチ)\):\s*/, '')
        .replace(/\n\((顧客|コーチ)\):\s*/g, '\n');
}

function normalizeMessageType(rawType: string | null | undefined): NormalizedMessageType {
    const clean = typeof rawType === 'string' ? rawType.trim() : '';
    return (VALID_MESSAGE_TYPES.has(clean) ? clean : 'text') as NormalizedMessageType;
}

// ==============================================================================
// 2. チャンネル・コンタクト解決ヘルパー（フェイルセーフ）
// ==============================================================================

export interface ResolveChannelParams {
    isOfficialBot: boolean;
    botConfigId?: string | null;
    coachId?: string | null;
    destination?: string | null;
    botName?: string | null;
}

/**
 * 正規チャンネルID（line_channels.id）を解決する。
 * 未作成の場合は安全に UPSERT する。失敗時は null を返す。
 */
export async function resolveLineChannelId(
    params: ResolveChannelParams
): Promise<string | null> {
    try {
        const supabase = createAdminClient();
        const target = classifyWebhookChannelTarget(params);

        // 1. まずは channel_key で既存検索
        const { data: existingByKey } = await supabase
            .from('line_channels')
            .select('id')
            .eq('channel_key', target.channelKey)
            .maybeSingle();

        if (existingByKey?.id) {
            return existingByKey.id;
        }

        // 2. コーチチャンネルの場合、coach_id フォールバック検索
        if (target.channelType === 'coach' && params.coachId) {
            const { data: existingByCoach } = await supabase
                .from('line_channels')
                .select('id')
                .eq('channel_type', 'coach')
                .eq('coach_id', params.coachId)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();

            if (existingByCoach?.id) {
                return existingByCoach.id;
            }
        }

        // 3. 未登録時のみ作成（UPSERT）
        const botIdFields = target.channelType === 'official'
            ? { destinationUserId: OFFICIAL_BOT_USER_ID, basicId: OFFICIAL_BOT_BASIC_ID }
            : normalizeBotIdFields(params.destination);

        const { data: upserted, error } = await supabase
            .from('line_channels')
            .upsert(
                {
                    channel_type: target.channelType,
                    channel_key: target.channelKey,
                    bot_config_id: target.channelType === 'coach' ? (params.botConfigId || null) : null,
                    coach_id: target.channelType === 'coach' ? (params.coachId || null) : null,
                    destination_user_id: botIdFields.destinationUserId,
                    basic_id: botIdFields.basicId,
                    display_name: target.displayName,
                    reply_enabled: target.replyEnabled,
                    is_active: true,
                },
                { onConflict: 'channel_key' }
            )
            .select('id')
            .single();

        if (error) {
            console.warn('[LineChannelStore] resolveLineChannelId upsert warning:', error.message);
            return null;
        }
        return upserted?.id || null;
    } catch (err) {
        console.warn('[LineChannelStore] resolveLineChannelId error:', err);
        return null;
    }
}

/**
 * チャンネル別コンタクト（line_contacts）を UPSERT する（非ブロッキング）
 */
export async function upsertNormalizedLineContact(params: {
    isOfficialBot: boolean;
    botConfigId?: string | null;
    coachId?: string | null;
    destination?: string | null;
    botName?: string | null;
    lineUserId: string;
    displayName?: string | null;
    studentId?: string | null;
    leadId?: string | null;
    followStatus?: 'following' | 'unfollowed' | 'unknown';
    eventAtIso?: string;
}): Promise<string | null> {
    const cleanLineUserId = (params.lineUserId || '').trim();
    if (!cleanLineUserId) return null;

    try {
        const channelId = await resolveLineChannelId(params);
        if (!channelId) return null;

        const supabase = createAdminClient();
        const nowIso = params.eventAtIso || new Date().toISOString();

        // 既存コンタクトを取得（未読・メモ等の既存値を上書きしないため）
        const { data: existing } = await supabase
            .from('line_contacts')
            .select('id, student_id, lead_id, display_name, follow_status')
            .eq('channel_id', channelId)
            .eq('line_user_id', cleanLineUserId)
            .maybeSingle();

        let resolvedStudentId = params.studentId ?? existing?.student_id ?? null;
        let resolvedLeadId = params.leadId ?? existing?.lead_id ?? null;

        if (!resolvedStudentId) {
            const { data: student } = await supabase
                .from('students')
                .select('id')
                .eq('line_user_id', cleanLineUserId)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (student?.id) resolvedStudentId = student.id;
        }
        if (!resolvedLeadId) {
            const { data: lead } = await supabase
                .from('leads')
                .select('id')
                .eq('line_user_id', cleanLineUserId)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (lead?.id) resolvedLeadId = lead.id;
        }

        const payload: Record<string, any> = {
            channel_id: channelId,
            line_user_id: cleanLineUserId,
            student_id: resolvedStudentId,
            lead_id: resolvedLeadId,
            display_name: params.displayName?.trim() || existing?.display_name || null,
            updated_at: nowIso,
        };

        if (params.followStatus) {
            payload.follow_status = params.followStatus;
            if (params.followStatus === 'following') {
                payload.followed_at = nowIso;
            } else if (params.followStatus === 'unfollowed') {
                payload.unfollowed_at = nowIso;
            }
        }

        const { data: contact, error } = await supabase
            .from('line_contacts')
            .upsert(payload, { onConflict: 'channel_id,line_user_id' })
            .select('id')
            .single();

        if (error) {
            console.warn('[LineChannelStore] upsertNormalizedLineContact warning:', error.message);
            return null;
        }
        return contact?.id || null;
    } catch (err) {
        console.warn('[LineChannelStore] upsertNormalizedLineContact error:', err);
        return null;
    }
}

export interface NormalizedLineMessageRow {
    id: string;
    channelId: string;
    contactId: string;
    lineUserId: string;
    lineMessageId: string | null;
    direction: 'inbound' | 'outbound';
    senderType: 'user' | 'admin' | 'coach' | 'system_auto';
    senderLabel: string | null;
    messageType: string;
    messageText: string;
    rawPayload: Record<string, any>;
    status: 'received' | 'sent' | 'failed' | 'skipped';
    isRead: boolean;
    sentAt: string;
}

const NORMALIZED_MESSAGE_SELECT_COLUMNS =
    'id, channel_id, contact_id, line_user_id, line_message_id, direction, sender_type, sender_label, message_type, message_text, raw_payload, status, is_read, sent_at';

function mapNormalizedMessageRow(row: any): NormalizedLineMessageRow | null {
    if (!row?.id) return null;
    return {
        id: row.id,
        channelId: row.channel_id,
        contactId: row.contact_id,
        lineUserId: row.line_user_id,
        lineMessageId: row.line_message_id || null,
        direction: row.direction as 'inbound' | 'outbound',
        senderType: row.sender_type as NormalizedLineMessageRow['senderType'],
        senderLabel: row.sender_label || null,
        messageType: row.message_type,
        messageText: row.message_text,
        rawPayload: row.raw_payload && typeof row.raw_payload === 'object' ? row.raw_payload : {},
        status: row.status as NormalizedLineMessageRow['status'],
        isRead: Boolean(row.is_read),
        sentAt: row.sent_at,
    };
}

/**
 * 正規テーブル（line_contacts + line_messages）へメッセージをデュアルライトする。
 * channelId / contactId 既知時は不要な解決SELECTを省略し、INSERTとUPDATEを並列化する高速パスを使う。
 * 重複（line_message_id / legacy_source_key）時は安全にスキップし、例外を外へ投げない。
 */
export async function recordNormalizedLineMessage(params: {
    isOfficialBot: boolean;
    channelId?: string | null;
    contactId?: string | null;
    botConfigId?: string | null;
    coachId?: string | null;
    destination?: string | null;
    botName?: string | null;
    lineUserId: string;
    studentId?: string | null;
    leadId?: string | null;
    displayName?: string | null;
    lineMessageId?: string | null;
    legacySourceKey?: string | null;
    direction: 'inbound' | 'outbound';
    senderType: 'user' | 'admin' | 'coach' | 'system_auto';
    senderUserId?: string | null;
    senderLabel?: string | null;
    messageType?: string | null;
    messageText: string;
    rawPayload?: Record<string, any> | null;
    status?: 'received' | 'sent' | 'failed' | 'skipped';
    isRead?: boolean;
    sentAt?: string;
}): Promise<{ recorded: boolean; skippedDuplicate?: boolean; message?: NormalizedLineMessageRow | null }> {
    const cleanLineUserId = (params.lineUserId || '').trim();
    if (!cleanLineUserId || !params.messageText) {
        return { recorded: false };
    }

    try {
        const supabase = createAdminClient();
        const sentAtIso = params.sentAt || new Date().toISOString();
        const isInbound = params.direction === 'inbound';
        const knownChannelId = params.channelId?.trim() || null;
        const knownContactId = params.contactId?.trim() || null;
        const hasFastPathIds = Boolean(knownChannelId && knownContactId);

        let channelId = knownChannelId;
        let contactId = knownContactId;

        if (!hasFastPathIds) {
            channelId = await resolveLineChannelId(params);
            if (!channelId) return { recorded: false };

            // コンタクト取得 or 作成
            contactId = await upsertNormalizedLineContact({
                ...params,
                lineUserId: cleanLineUserId,
                eventAtIso: sentAtIso,
            });
            if (!contactId) return { recorded: false };
        }

        const normalizedStatus =
            params.status === 'received' ||
            params.status === 'sent' ||
            params.status === 'failed' ||
            params.status === 'skipped'
                ? params.status
                : isInbound
                    ? 'received'
                    : 'sent';

        const isAdminOutbound = params.senderType === 'admin' && !isInbound;
        const isFailedOutbound = !isInbound && normalizedStatus === 'failed';
        const insertPayload = {
            channel_id: channelId,
            contact_id: contactId,
            line_user_id: cleanLineUserId,
            line_message_id: params.lineMessageId?.trim() || null,
            legacy_source_key: params.legacySourceKey?.trim() || null,
            direction: params.direction,
            sender_type: params.senderType,
            sender_user_id: params.senderUserId || null,
            sender_label: params.senderLabel || null,
            message_type: normalizeMessageType(params.messageType),
            message_text: params.messageText,
            raw_payload: params.rawPayload && typeof params.rawPayload === 'object' ? params.rawPayload : {},
            status: normalizedStatus,
            is_read: params.isRead !== undefined ? params.isRead : !isInbound,
            sent_at: sentAtIso,
        };

        // 送信失敗（failed）の outbound メッセージは line_messages のみ記録し、line_contacts の未読・要対応・最新メッセージを上書きしない
        if (isFailedOutbound) {
            const insertRes = await supabase
                .from('line_messages')
                .insert(insertPayload)
                .select(NORMALIZED_MESSAGE_SELECT_COLUMNS)
                .single();

            if (insertRes.error) {
                if (insertRes.error.code === '23505') {
                    return { recorded: false, skippedDuplicate: true };
                }
                console.warn('[LineChannelStore] recordNormalizedLineMessage failed-outbound insert warning:', insertRes.error.message);
                return { recorded: false };
            }

            return {
                recorded: true,
                message: mapNormalizedMessageRow(insertRes.data),
            };
        }

        // 高速パス（channelId / contactId 既知かつ成功した管理者送信）: SELECT を全省略し INSERT と UPDATE を並列実行
        if (hasFastPathIds && isAdminOutbound) {
            const updatePayload: Record<string, any> = {
                updated_at: sentAtIso,
                last_message_at: sentAtIso,
                last_message_text: params.messageText,
                last_message_direction: params.direction,
                unread_count: 0,
                needs_reply: false,
                last_read_at: sentAtIso,
            };

            const [insertRes, updateRes] = await Promise.all([
                supabase
                    .from('line_messages')
                    .insert(insertPayload)
                    .select(NORMALIZED_MESSAGE_SELECT_COLUMNS)
                    .single(),
                supabase
                    .from('line_contacts')
                    .update(updatePayload)
                    .eq('id', contactId!),
            ]);

            if (insertRes.error) {
                // 重複キー（23505）は冪等スキップ
                if (insertRes.error.code === '23505') {
                    return { recorded: false, skippedDuplicate: true };
                }
                console.warn('[LineChannelStore] recordNormalizedLineMessage fast-path insert warning:', insertRes.error.message);
                return { recorded: false };
            }
            if (updateRes.error) {
                console.warn('[LineChannelStore] recordNormalizedLineMessage fast-path contact update warning:', updateRes.error.message);
            }

            return {
                recorded: true,
                message: mapNormalizedMessageRow(insertRes.data),
            };
        }

        // 既知IDだが管理者送信以外の場合: INSERT と既存コンタクト状態取得を並列化して1往復短縮
        const insertPromise = supabase
            .from('line_messages')
            .insert(insertPayload)
            .select(NORMALIZED_MESSAGE_SELECT_COLUMNS)
            .single();

        const currentContactPromise = hasFastPathIds
            ? supabase
                  .from('line_contacts')
                  .select('unread_count, needs_reply, last_message_at')
                  .eq('id', contactId!)
                  .maybeSingle()
            : null;

        const insertRes = await insertPromise;
        if (insertRes.error) {
            // 重複キー（23505）は冪等スキップ
            if (insertRes.error.code === '23505') {
                return { recorded: false, skippedDuplicate: true };
            }
            console.warn('[LineChannelStore] recordNormalizedLineMessage insert warning:', insertRes.error.message);
            return { recorded: false };
        }

        // コンタクトの最新メッセージ・未読数・要対応フラグを更新
        const { data: currentContact } = currentContactPromise
            ? await currentContactPromise
            : await supabase
                  .from('line_contacts')
                  .select('unread_count, needs_reply, last_message_at')
                  .eq('id', contactId!)
                  .maybeSingle();

        const isNewer =
            !currentContact?.last_message_at ||
            new Date(sentAtIso).getTime() >= new Date(currentContact.last_message_at).getTime();

        const updatePayload: Record<string, any> = {
            updated_at: new Date().toISOString(),
        };

        if (isNewer) {
            updatePayload.last_message_at = sentAtIso;
            updatePayload.last_message_text = params.messageText;
            updatePayload.last_message_direction = params.direction;
        }

        if (isInbound && !params.isRead) {
            updatePayload.unread_count = (currentContact?.unread_count || 0) + 1;
            updatePayload.needs_reply = true;
        } else if (isAdminOutbound) {
            updatePayload.unread_count = 0;
            updatePayload.needs_reply = false;
            updatePayload.last_read_at = sentAtIso;
        }

        await supabase
            .from('line_contacts')
            .update(updatePayload)
            .eq('id', contactId!);

        return {
            recorded: true,
            message: mapNormalizedMessageRow(insertRes.data),
        };
    } catch (err) {
        console.warn('[LineChannelStore] recordNormalizedLineMessage error:', err);
        return { recorded: false };
    }
}

/**
 * 既存チャット管理操作（既読・要対応・メモ・カスタムステータス）を正規テーブルへ同期する
 */
export async function syncNormalizedContactReadState(params: {
    channelKey?: string;
    lineUserId: string;
    unreadCount?: number;
    needsReply?: boolean;
    customStatus?: string | null;
    customNotes?: string | null;
    displayName?: string | null;
}): Promise<void> {
    const cleanLineUserId = (params.lineUserId || '').trim();
    if (!cleanLineUserId) return;

    try {
        const supabase = createAdminClient();
        const channelKey = params.channelKey || OFFICIAL_CHANNEL_KEY;

        const { data: channel } = await supabase
            .from('line_channels')
            .select('id')
            .eq('channel_key', channelKey)
            .maybeSingle();
        if (!channel?.id) return;

        const nowIso = new Date().toISOString();
        const updatePayload: Record<string, any> = {
            updated_at: nowIso,
        };
        if (params.unreadCount !== undefined) {
            updatePayload.unread_count = Math.max(0, params.unreadCount);
            if (params.unreadCount === 0) {
                updatePayload.last_read_at = nowIso;
            }
        }
        if (params.needsReply !== undefined) {
            updatePayload.needs_reply = params.needsReply;
        }
        if (params.customStatus !== undefined) {
            updatePayload.custom_status = params.customStatus;
        }
        if (params.customNotes !== undefined) {
            updatePayload.custom_notes = params.customNotes;
        }
        if (params.displayName !== undefined && params.displayName?.trim()) {
            updatePayload.display_name = params.displayName.trim();
        }

        const { data: updatedContact } = await supabase
            .from('line_contacts')
            .update(updatePayload)
            .eq('channel_id', channel.id)
            .eq('line_user_id', cleanLineUserId)
            .select('id')
            .maybeSingle();

        // 既読化時は該当コンタクトの未読受信メッセージも一括既読化
        if (params.unreadCount === 0 && updatedContact?.id) {
            await supabase
                .from('line_messages')
                .update({ is_read: true })
                .eq('contact_id', updatedContact.id)
                .eq('direction', 'inbound')
                .eq('is_read', false);
        }
    } catch (err) {
        console.warn('[LineChannelStore] syncNormalizedContactReadState error:', err);
    }
}

// ==============================================================================
// 3. Phase 2 専用アプリ（line.swim-partners.com）向け読み取りAPI基盤
// ==============================================================================

export interface NormalizedChannelSummary {
    id: string;
    channelType: LineChannelType;
    channelKey: string;
    coachId: string | null;
    displayName: string;
    replyEnabled: boolean;
    unreadCount: number;
    needsReplyCount: number;
    contactCount: number;
}

/**
 * チャンネル一覧（公式LINE先頭 → コーチボット一覧）と各未読・要対応件数を取得する
 */
export async function listNormalizedLineChannels(): Promise<NormalizedChannelSummary[]> {
    const supabase = createAdminClient();
    const [{ data: channels, error: chError }, { data: contacts, error: ctError }] = await Promise.all([
        supabase
            .from('line_channels')
            .select('id, channel_type, channel_key, coach_id, display_name, reply_enabled')
            .eq('is_active', true)
            .order('channel_type', { ascending: false }) // 'official' が先頭
            .order('display_name', { ascending: true }),
        supabase
            .from('line_contacts')
            .select('channel_id, unread_count, needs_reply'),
    ]);

    if (chError) {
        throw new Error(chError.message);
    }
    if (ctError) {
        console.warn('[LineChannelStore] listNormalizedLineChannels contacts warning:', ctError.message);
    }

    const activeChannels = channels || [];
    if (activeChannels.length === 0) return [];

    const activeChannelIds = new Set(activeChannels.map((ch) => ch.id));
    const statsByChannel = new Map<string, { unread: number; needsReply: number; contacts: number }>();
    for (const c of contacts || []) {
        if (!activeChannelIds.has(c.channel_id)) continue;
        const cur = statsByChannel.get(c.channel_id) || { unread: 0, needsReply: 0, contacts: 0 };
        cur.contacts += 1;
        cur.unread += Math.max(0, Number(c.unread_count || 0));
        if (c.needs_reply) cur.needsReply += 1;
        statsByChannel.set(c.channel_id, cur);
    }

    return activeChannels.map((ch) => {
        const st = statsByChannel.get(ch.id) || { unread: 0, needsReply: 0, contacts: 0 };
        return {
            id: ch.id,
            channelType: ch.channel_type as LineChannelType,
            channelKey: ch.channel_key,
            coachId: ch.coach_id || null,
            displayName: ch.display_name,
            replyEnabled: Boolean(ch.reply_enabled),
            unreadCount: st.unread,
            needsReplyCount: st.needsReply,
            contactCount: st.contacts,
        };
    });
}

const NORMALIZED_THREAD_SELECT_COLUMNS =
    'id, channel_id, line_user_id, student_id, lead_id, display_name, follow_status, unread_count, needs_reply, custom_status, custom_notes, last_message_at, last_message_text, last_message_direction';

/**
 * 指定チャンネルのスレッド（コンタクト）一覧をページング取得する
 */
export async function listNormalizedThreadsByChannel(
    channelId: string,
    options: {
        filter?: 'all' | 'unread' | 'needs_reply';
        searchQuery?: string;
        limit?: number;
        offset?: number;
    } = {}
) {
    const supabase = createAdminClient();
    const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
    const offset = Math.max(options.offset ?? 0, 0);

    let query = supabase
        .from('line_contacts')
        .select(NORMALIZED_THREAD_SELECT_COLUMNS)
        .eq('channel_id', channelId)
        .order('last_message_at', { ascending: false, nullsFirst: false })
        .range(offset, offset + limit - 1);

    if (options.filter === 'unread') {
        query = query.gt('unread_count', 0);
    } else if (options.filter === 'needs_reply') {
        query = query.eq('needs_reply', true);
    }

    if (options.searchQuery?.trim()) {
        const q = options.searchQuery.trim().replace(/[%_,]/g, '');
        if (q) {
            query = query.or(`display_name.ilike.%${q}%,last_message_text.ilike.%${q}%`);
        }
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data || [];
}

/**
 * 指定コンタクトのメッセージ履歴をページング取得する（新しい順で取得して昇順返却）
 */
export async function listNormalizedMessagesByContact(
    contactId: string,
    options: {
        limit?: number;
        beforeSentAt?: string;
    } = {}
) {
    const supabase = createAdminClient();
    const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);

    let query = supabase
        .from('line_messages')
        .select('id, channel_id, contact_id, line_user_id, line_message_id, direction, sender_type, sender_label, message_type, message_text, raw_payload, status, is_read, sent_at')
        .eq('contact_id', contactId)
        .order('sent_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(limit);

    if (options.beforeSentAt) {
        query = query.lt('sent_at', options.beforeSentAt);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return [...(data || [])].reverse();
}
