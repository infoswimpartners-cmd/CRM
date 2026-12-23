'use server';

/**
 * 専用LINEチャットアプリ（/line-chat・line.swim-partners.com）用 Server Actions
 *
 * 認証・認可（Fail-Closed）:
 *   - 管理者（admin / owner）: 全チャンネル閲覧可・事務局公式LINEのみ返信可・カルテ/タグ更新可
 *   - コーチ（coach）: 自身の coach チャンネルの閲覧のみ可（返信・公式閲覧・他コーチ閲覧・更新は拒否）
 *   - その他（student / 未ログイン）: 全拒否
 */

import { after } from 'next/server';
import { getCachedProfile } from '@/lib/auth-cache';
import { createAdminClient } from '@/lib/supabase/admin';
import {
    listNormalizedLineChannels,
    listNormalizedMessagesByContact,
    listNormalizedThreadsByChannel,
    type NormalizedChannelSummary,
    type LineChannelType,
} from '@/lib/line-channel-store';
import {
    markLineChatRead,
    sendDirectLineChatMessage,
    toggleLineChatNeedsReply,
    updateLineChatUserProfile,
} from '@/lib/line-chat-service';
import { renderLineMessage } from '@/lib/line-marketing-service';
import {
    addTagToUser,
    getAllUserTagsMap,
    getUserTags,
    removeTagFromUser,
} from '@/lib/line-tracking-service';
import { getStepLeadState, type StepLeadState } from '@/lib/line-step-reminders';

export interface LineChatActor {
    userId: string;
    role: string;
    fullName: string;
    isAdmin: boolean;
}

export interface LineChatThreadItem {
    id: string;
    channelId: string;
    lineUserId: string;
    studentId: string | null;
    leadId: string | null;
    studentNumber: string | null;
    studentStatus: string | null;
    displayName: string;
    followStatus: 'following' | 'unfollowed' | 'unknown';
    unreadCount: number;
    needsReply: boolean;
    customStatus: string | null;
    customNotes: string | null;
    lastMessageAt: string | null;
    lastMessageText: string | null;
    lastMessageDirection: 'inbound' | 'outbound' | null;
    tags: string[];
}

export interface LineChatMessageItem {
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

export interface LineChatContactProfile {
    contactId: string;
    lineUserId: string;
    displayName: string;
    followStatus: 'following' | 'unfollowed' | 'unknown';
    unreadCount: number;
    needsReply: boolean;
    customStatus: string | null;
    customNotes: string | null;
    student: {
        id: string;
        studentNumber: string | null;
        fullName: string;
        status: string;
        coachName: string | null;
        planName: string | null;
        notes: string | null;
    } | null;
    lead: {
        id: string;
        name: string;
        status: string | null;
        area: string | null;
        lessonLocation: string | null;
        createdAt: string | null;
    } | null;
    stepState: StepLeadState | null;
    tags: string[];
}

interface VerifiedChannelRow {
    id: string;
    channel_type: LineChannelType;
    channel_key: string;
    coach_id: string | null;
    display_name: string;
    reply_enabled: boolean;
}

interface VerifiedContactRow {
    id: string;
    channel_id: string;
    line_user_id: string;
    student_id: string | null;
    lead_id: string | null;
    display_name: string | null;
    follow_status: 'following' | 'unfollowed' | 'unknown';
    unread_count: number;
    needs_reply: boolean;
    custom_status: string | null;
    custom_notes: string | null;
}

/**
 * Next.js after() を安全に実行するラッパー
 * 単体テスト等の非リクエストコンテキストで例外が発生した場合は非同期マイクロタスクへフォールバックする
 */
function runInBackground(task: () => Promise<void> | void): void {
    const runner = async () => {
        try {
            await task();
        } catch (err) {
            console.warn('[LineChatApp] Background task error:', err);
        }
    };
    try {
        after(runner);
    } catch {
        void Promise.resolve().then(runner);
    }
}

async function assertLineChatActor(): Promise<LineChatActor> {
    // React cache() によるリクエスト単位のメモ化を活用し、SSR/Action 内の重複DB往復を回避
    const { user, userError, profile } = await getCachedProfile();

    if (userError || !user) {
        throw new Error('認証されていません。ログインしてください。');
    }

    if (!profile) {
        throw new Error('ユーザープロファイルを取得できませんでした。');
    }

    const role = String(profile.role || '');
    const isAdmin = role === 'admin' || role === 'owner';
    const isCoach = role === 'coach';

    if (!isAdmin && !isCoach) {
        throw new Error('LINEチャットアプリへのアクセス権限がありません。');
    }

    return {
        userId: user.id,
        role,
        fullName: profile.full_name || 'スタッフ',
        isAdmin,
    };
}

function verifyChannelPermission(actor: LineChatActor, channel: VerifiedChannelRow): void {
    if (!actor.isAdmin) {
        if (channel.channel_type !== 'coach' || channel.coach_id !== actor.userId) {
            throw new Error('このチャンネルを閲覧する権限がありません。');
        }
    }
}

async function assertChannelAccess(
    actor: LineChatActor,
    channelId: string
): Promise<VerifiedChannelRow> {
    const cleanChannelId = (channelId || '').trim();
    if (!cleanChannelId) {
        throw new Error('チャンネルIDが指定されていません。');
    }

    const supabase = createAdminClient();
    const { data: channel, error } = await supabase
        .from('line_channels')
        .select('id, channel_type, channel_key, coach_id, display_name, reply_enabled')
        .eq('id', cleanChannelId)
        .maybeSingle();

    if (error || !channel) {
        throw new Error('指定されたチャンネルが見つかりません。');
    }

    verifyChannelPermission(actor, channel as VerifiedChannelRow);

    return channel as VerifiedChannelRow;
}

async function assertContactInChannel(
    channelId: string,
    contactId: string
): Promise<VerifiedContactRow> {
    const cleanContactId = (contactId || '').trim();
    if (!cleanContactId) {
        throw new Error('コンタクトIDが指定されていません。');
    }

    const supabase = createAdminClient();
    const { data: contact, error } = await supabase
        .from('line_contacts')
        .select(
            'id, channel_id, line_user_id, student_id, lead_id, display_name, follow_status, unread_count, needs_reply, custom_status, custom_notes'
        )
        .eq('id', cleanContactId)
        .eq('channel_id', channelId)
        .maybeSingle();

    if (error || !contact) {
        throw new Error('指定されたスレッドが見つかりません。');
    }

    return contact as VerifiedContactRow;
}

/**
 * チャンネルとコンタクトを並列取得し、認可検証と整合確認を1往復で完了させる
 */
async function assertChannelAndContactAccess(
    actor: LineChatActor,
    channelId: string,
    contactId: string
): Promise<{ channel: VerifiedChannelRow; contact: VerifiedContactRow }> {
    const cleanChannelId = (channelId || '').trim();
    const cleanContactId = (contactId || '').trim();
    if (!cleanChannelId) {
        throw new Error('チャンネルIDが指定されていません。');
    }
    if (!cleanContactId) {
        throw new Error('コンタクトIDが指定されていません。');
    }

    const supabase = createAdminClient();
    const [channelRes, contactRes] = await Promise.all([
        supabase
            .from('line_channels')
            .select('id, channel_type, channel_key, coach_id, display_name, reply_enabled')
            .eq('id', cleanChannelId)
            .maybeSingle(),
        supabase
            .from('line_contacts')
            .select(
                'id, channel_id, line_user_id, student_id, lead_id, display_name, follow_status, unread_count, needs_reply, custom_status, custom_notes'
            )
            .eq('id', cleanContactId)
            .eq('channel_id', cleanChannelId)
            .maybeSingle(),
    ]);

    if (channelRes.error || !channelRes.data) {
        throw new Error('指定されたチャンネルが見つかりません。');
    }

    const channel = channelRes.data as VerifiedChannelRow;
    // 存在有無の情報漏えいを防ぐため、コンタクト検証より先にチャンネル認可を判定
    verifyChannelPermission(actor, channel);

    if (contactRes.error || !contactRes.data) {
        throw new Error('指定されたスレッドが見つかりません。');
    }

    return {
        channel,
        contact: contactRes.data as VerifiedContactRow,
    };
}

/**
 * 内部ヘルパー: 認証・認可済みアクター向けにチャンネル別スレッド一覧を並列取得
 */
async function fetchChannelThreadsInternal(
    actor: LineChatActor,
    params: {
        channelId: string;
        filter?: 'all' | 'unread' | 'needs_reply';
        searchQuery?: string;
        limit?: number;
        offset?: number;
    }
): Promise<{ channel: VerifiedChannelRow; threads: LineChatThreadItem[] }> {
    const cleanChannelId = (params.channelId || '').trim();
    if (!cleanChannelId) {
        throw new Error('チャンネルIDが指定されていません。');
    }

    // 認可確認とスレッド一覧・タグマップ取得を並列実行（権限NG時は結果を破棄して例外送出）
    const [channel, rawThreads, tagsMap] = await Promise.all([
        assertChannelAccess(actor, cleanChannelId),
        listNormalizedThreadsByChannel(cleanChannelId, {
            filter: params.filter,
            searchQuery: params.searchQuery,
            limit: params.limit ?? 80,
            offset: params.offset ?? 0,
        }),
        getAllUserTagsMap(),
    ]);

    const studentIds = Array.from(
        new Set(rawThreads.map((t) => t.student_id).filter((id): id is string => Boolean(id)))
    );
    const lineUserIds = Array.from(
        new Set(rawThreads.map((t) => t.line_user_id).filter((id): id is string => Boolean(id)))
    );

    const supabase = createAdminClient();
    const [studentsByIdRes, studentsByLineRes] = await Promise.all([
        studentIds.length > 0
            ? supabase
                  .from('students')
                  .select('id, student_number, full_name, status, line_user_id')
                  .in('id', studentIds)
            : Promise.resolve({ data: [] }),
        lineUserIds.length > 0
            ? supabase
                  .from('students')
                  .select('id, student_number, full_name, status, line_user_id')
                  .in('line_user_id', lineUserIds)
            : Promise.resolve({ data: [] }),
    ]);

    const studentById = new Map<string, any>();
    const studentByLineId = new Map<string, any>();
    for (const s of [...(studentsByIdRes.data || []), ...(studentsByLineRes.data || [])]) {
        if (s.id) studentById.set(s.id, s);
        if (s.line_user_id) studentByLineId.set(s.line_user_id, s);
    }

    const threads = rawThreads.map((t) => {
        const matchedStudent =
            (t.student_id && studentById.get(t.student_id)) ||
            studentByLineId.get(t.line_user_id) ||
            null;
        return {
            id: t.id,
            channelId: t.channel_id,
            lineUserId: t.line_user_id,
            studentId: t.student_id || matchedStudent?.id || null,
            leadId: t.lead_id || null,
            studentNumber: matchedStudent?.student_number || null,
            studentStatus: t.custom_status || matchedStudent?.status || null,
            displayName:
                t.display_name?.trim() ||
                matchedStudent?.full_name?.trim() ||
                'LINEユーザー',
            followStatus: (t.follow_status || 'unknown') as LineChatThreadItem['followStatus'],
            unreadCount: Math.max(0, Number(t.unread_count || 0)),
            needsReply: Boolean(t.needs_reply),
            customStatus: t.custom_status || null,
            customNotes: t.custom_notes || null,
            lastMessageAt: t.last_message_at || null,
            lastMessageText: t.last_message_text || null,
            lastMessageDirection: t.last_message_direction || null,
            tags: tagsMap.get(t.line_user_id) || [],
        };
    });

    return { channel, threads };
}

function mapNormalizedMessageRow(m: any): LineChatMessageItem {
    return {
        id: m.id,
        channelId: m.channel_id,
        contactId: m.contact_id,
        lineUserId: m.line_user_id,
        lineMessageId: m.line_message_id || null,
        direction: m.direction as 'inbound' | 'outbound',
        senderType: m.sender_type as LineChatMessageItem['senderType'],
        senderLabel: m.sender_label || null,
        messageType: m.message_type,
        messageText: m.message_text,
        rawPayload: m.raw_payload && typeof m.raw_payload === 'object' ? m.raw_payload : {},
        status: m.status as LineChatMessageItem['status'],
        isRead: Boolean(m.is_read),
        sentAt: m.sent_at,
    };
}

/**
 * 内部ヘルパー: コンタクトのメッセージ履歴と関連CRM情報を最小往復で並列取得
 */
async function fetchContactDetailsInternal(
    channelType: LineChannelType,
    contact: VerifiedContactRow,
    options?: {
        limit?: number;
        beforeSentAt?: string;
        preloadedRawMessages?: any[];
        preloadedTags?: string[];
    }
): Promise<{
    messages: LineChatMessageItem[];
    profile: LineChatContactProfile;
    hasMore: boolean;
}> {
    const limit = Math.min(Math.max(options?.limit ?? 50, 1), 200);
    const supabase = createAdminClient();

    const [rawMessages, studentRes, leadRes, stepState, tags] = await Promise.all([
        options?.preloadedRawMessages !== undefined
            ? Promise.resolve(options.preloadedRawMessages)
            : listNormalizedMessagesByContact(contact.id, {
                  limit: limit + 1,
                  beforeSentAt: options?.beforeSentAt,
              }),
        contact.student_id
            ? supabase
                  .from('students')
                  .select(
                      'id, student_number, full_name, status, notes, coach:coach_id(full_name), membership_type:membership_type_id(name)'
                  )
                  .eq('id', contact.student_id)
                  .maybeSingle()
            : supabase
                  .from('students')
                  .select(
                      'id, student_number, full_name, status, notes, coach:coach_id(full_name), membership_type:membership_type_id(name)'
                  )
                  .eq('line_user_id', contact.line_user_id)
                  .order('created_at', { ascending: false })
                  .limit(1)
                  .maybeSingle(),
        contact.lead_id
            ? supabase
                  .from('leads')
                  .select('id, name, status, area, lesson_location, created_at')
                  .eq('id', contact.lead_id)
                  .maybeSingle()
            : supabase
                  .from('leads')
                  .select('id, name, status, area, lesson_location, created_at')
                  .eq('line_user_id', contact.line_user_id)
                  .order('created_at', { ascending: false })
                  .limit(1)
                  .maybeSingle(),
        channelType === 'official' ? getStepLeadState(contact.line_user_id) : Promise.resolve(null),
        options?.preloadedTags !== undefined
            ? Promise.resolve(options.preloadedTags)
            : getUserTags(contact.line_user_id),
    ]);

    const hasMore = rawMessages.length > limit;
    const slicedMessages = hasMore ? rawMessages.slice(rawMessages.length - limit) : rawMessages;
    const messages = slicedMessages.map(mapNormalizedMessageRow);

    const st = studentRes?.data as any;
    const ld = leadRes?.data as any;

    const profile: LineChatContactProfile = {
        contactId: contact.id,
        lineUserId: contact.line_user_id,
        displayName: contact.display_name || st?.full_name || ld?.name || 'LINEユーザー',
        followStatus: contact.follow_status,
        unreadCount: Math.max(0, Number(contact.unread_count || 0)),
        needsReply: Boolean(contact.needs_reply),
        customStatus: contact.custom_status || null,
        customNotes: contact.custom_notes || null,
        student: st
            ? {
                  id: st.id,
                  studentNumber: st.student_number || null,
                  fullName: st.full_name || '不明',
                  status: st.status || 'friend_only',
                  coachName: st.coach?.full_name || null,
                  planName: st.membership_type?.name || null,
                  notes: st.notes || null,
              }
            : null,
        lead: ld
            ? {
                  id: ld.id,
                  name: ld.name || '不明',
                  status: ld.status || null,
                  area: ld.area || null,
                  lessonLocation: ld.lesson_location || null,
                  createdAt: ld.created_at || null,
              }
            : null,
        stepState,
        tags,
    };

    return { messages, profile, hasMore };
}

/**
 * 内部ヘルパー: channel / contact 検証とメッセージ履歴取得を並列実行して会話データを返却
 */
async function fetchContactConversationInternal(
    actor: LineChatActor,
    params: {
        channelId: string;
        contactId: string;
        limit?: number;
        beforeSentAt?: string;
    }
): Promise<{
    messages: LineChatMessageItem[];
    profile: LineChatContactProfile;
    hasMore: boolean;
}> {
    const cleanChannelId = (params.channelId || '').trim();
    const cleanContactId = (params.contactId || '').trim();
    if (!cleanChannelId) {
        throw new Error('チャンネルIDが指定されていません。');
    }
    if (!cleanContactId) {
        throw new Error('コンタクトIDが指定されていません。');
    }

    const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);

    // チャンネル・コンタクト検証とメッセージ履歴取得を同時並列化（認可NG時は結果を破棄して例外送出）
    const [{ channel, contact }, rawMessages] = await Promise.all([
        assertChannelAndContactAccess(actor, cleanChannelId, cleanContactId),
        listNormalizedMessagesByContact(cleanContactId, {
            limit: limit + 1,
            beforeSentAt: params.beforeSentAt,
        }),
    ]);

    return fetchContactDetailsInternal(channel.channel_type, contact, {
        limit,
        beforeSentAt: params.beforeSentAt,
        preloadedRawMessages: rawMessages,
    });
}

/**
 * 初期ブートストラップ（認証者情報＋閲覧可能チャンネル一覧＋未読/要対応集計）
 */
export async function getLineChatWorkspaceBootstrapAction(): Promise<{
    success: boolean;
    actor?: LineChatActor;
    channels?: NormalizedChannelSummary[];
    error?: string;
}> {
    try {
        const actor = await assertLineChatActor();
        const allChannels = await listNormalizedLineChannels();
        const channels = actor.isAdmin
            ? allChannels
            : allChannels.filter(
                  (ch) => ch.channelType === 'coach' && ch.coachId === actor.userId
              );
        return { success: true, actor, channels };
    } catch (err: any) {
        return { success: false, error: err?.message || '初期データの取得に失敗しました。' };
    }
}

/**
 * SSR初期表示用一括ローダー（/line-chat page.tsx から呼び出し）
 * 'use server' 公開境界の安全性を保つため、外部から actor を受け取らず内部で必ず
 * assertLineChatActor() を再検証する（getCachedProfile() により SSR 内の追加DB往復は0回）。
 */
export async function loadLineChatInitialDataAction(params: {
    channelId: string;
    contactParam?: string | null;
    userParam?: string | null;
    threadLimit?: number;
    messageLimit?: number;
}): Promise<{
    success: boolean;
    threads?: LineChatThreadItem[];
    selectedContactId?: string | null;
    messages?: LineChatMessageItem[];
    profile?: LineChatContactProfile | null;
    hasMoreMessages?: boolean;
    error?: string;
}> {
    try {
        const actor = await assertLineChatActor();
        const threadLimit = params.threadLimit ?? 100;
        const messageLimit = params.messageLimit ?? 50;
        const contactParam = params.contactParam?.trim() || null;
        const userParam = params.userParam?.trim() || null;

        // contact ID が既知ならスレッド一覧と初期会話・カルテを Promise.all で同時取得
        if (contactParam) {
            const [{ threads }, convResult] = await Promise.all([
                fetchChannelThreadsInternal(actor, {
                    channelId: params.channelId,
                    filter: 'all',
                    limit: threadLimit,
                }),
                fetchContactConversationInternal(actor, {
                    channelId: params.channelId,
                    contactId: contactParam,
                    limit: messageLimit,
                }).catch(() => null),
            ]);

            const matchedInThreads = threads.find((t) => t.id === contactParam) || null;
            if (matchedInThreads && convResult) {
                return {
                    success: true,
                    threads,
                    selectedContactId: matchedInThreads.id,
                    messages: convResult.messages,
                    profile: convResult.profile,
                    hasMoreMessages: convResult.hasMore,
                };
            }

            return {
                success: true,
                threads,
                selectedContactId: null,
                messages: [],
                profile: null,
                hasMoreMessages: false,
            };
        }

        const { channel, threads } = await fetchChannelThreadsInternal(actor, {
            channelId: params.channelId,
            filter: 'all',
            limit: threadLimit,
        });

        const matchedByUser = userParam
            ? threads.find((t) => t.lineUserId === userParam) || null
            : null;

        if (!matchedByUser) {
            return {
                success: true,
                threads,
                selectedContactId: null,
                messages: [],
                profile: null,
                hasMoreMessages: false,
            };
        }

        // threads に含まれる連絡先・タグ情報とDB検証済みchannel_typeを使用して追加クエリなしで並列取得
        const targetContact: VerifiedContactRow = {
            id: matchedByUser.id,
            channel_id: matchedByUser.channelId,
            line_user_id: matchedByUser.lineUserId,
            student_id: matchedByUser.studentId,
            lead_id: matchedByUser.leadId,
            display_name: matchedByUser.displayName,
            follow_status: matchedByUser.followStatus,
            unread_count: matchedByUser.unreadCount,
            needs_reply: matchedByUser.needsReply,
            custom_status: matchedByUser.customStatus,
            custom_notes: matchedByUser.customNotes,
        };
        const conv = await fetchContactDetailsInternal(channel.channel_type, targetContact, {
            limit: messageLimit,
            preloadedTags: matchedByUser.tags,
        });

        return {
            success: true,
            threads,
            selectedContactId: matchedByUser.id,
            messages: conv.messages,
            profile: conv.profile,
            hasMoreMessages: conv.hasMore,
        };
    } catch (err: any) {
        return { success: false, error: err?.message || '初期データの取得に失敗しました。' };
    }
}

/**
 * チャンネル別スレッド一覧取得（N+1防止のため生徒・タグを一括結合）
 */
export async function getLineChannelThreadsAction(params: {
    channelId: string;
    filter?: 'all' | 'unread' | 'needs_reply';
    searchQuery?: string;
    limit?: number;
    offset?: number;
}): Promise<{
    success: boolean;
    threads?: LineChatThreadItem[];
    error?: string;
}> {
    try {
        const actor = await assertLineChatActor();
        const { threads } = await fetchChannelThreadsInternal(actor, params);
        return { success: true, threads };
    } catch (err: any) {
        return { success: false, error: err?.message || 'スレッド一覧の取得に失敗しました。' };
    }
}

/**
 * コンタクトのメッセージ履歴＆CRM生徒カルテ情報取得
 */
export async function getLineContactConversationAction(params: {
    channelId: string;
    contactId: string;
    limit?: number;
    beforeSentAt?: string;
}): Promise<{
    success: boolean;
    messages?: LineChatMessageItem[];
    profile?: LineChatContactProfile;
    hasMore?: boolean;
    error?: string;
}> {
    try {
        const actor = await assertLineChatActor();
        const result = await fetchContactConversationInternal(actor, params);
        return { success: true, ...result };
    } catch (err: any) {
        return { success: false, error: err?.message || '会話履歴の取得に失敗しました。' };
    }
}

/**
 * 事務局公式LINEからの個別返信送信（管理者かつ official / reply_enabled = true のみ許可）
 */
export async function sendOfficialLineChatReplyAction(params: {
    channelId: string;
    contactId: string;
    rawMessage: string;
    isTestPreview?: boolean;
}): Promise<{
    success: boolean;
    message?: LineChatMessageItem;
    error?: string;
}> {
    try {
        const actor = await assertLineChatActor();
        if (!actor.isAdmin) {
            return { success: false, error: '事務局公式LINEへの返信は管理者のみ可能です。' };
        }

        const text = (params.rawMessage || '').trim();
        if (!text) {
            return { success: false, error: 'メッセージ本文を入力してください。' };
        }

        const { channel, contact } = await assertChannelAndContactAccess(
            actor,
            params.channelId,
            params.contactId
        );
        if (channel.channel_type !== 'official' || !channel.reply_enabled) {
            return {
                success: false,
                error: 'コーチ用LINEボットは閲覧・監視専用のため返信できません。',
            };
        }

        // 本文に {{...}} 変数がある場合、テスト送信ガード検証が必要な場合、または未紐づけ時のみ生徒情報を取得
        const hasTemplateVars = /\{\{[^}]+\}\}/.test(text);
        const needsStudentLookup = Boolean(
            params.isTestPreview || hasTemplateVars || !contact.student_id
        );

        let student: any = null;
        if (needsStudentLookup) {
            const supabase = createAdminClient();
            const selectColumns = hasTemplateVars
                ? 'id, student_number, full_name, coach:coach_id(full_name), membership_type:membership_type_id(name)'
                : 'id, student_number, full_name';
            if (contact.student_id) {
                const { data } = await supabase
                    .from('students')
                    .select(selectColumns)
                    .eq('id', contact.student_id)
                    .maybeSingle();
                student = data;
            } else {
                const { data } = await supabase
                    .from('students')
                    .select(selectColumns)
                    .eq('line_user_id', contact.line_user_id)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .maybeSingle();
                student = data;
            }
        }

        const displayName = student?.full_name || contact.display_name || 'お客様';
        const trialLiffId =
            process.env.NEXT_PUBLIC_TRIAL_LIFF_ID ||
            process.env.NEXT_PUBLIC_LIFF_ID ||
            '2009159689-dWjvcfS7';

        const variables = {
            name: displayName,
            student_name: displayName,
            coach_name: student?.coach?.full_name || '',
            plan_name: student?.membership_type?.name || '',
            trial_url: `https://liff.line.me/${trialLiffId}`,
        };

        const res = await sendDirectLineChatMessage({
            lineUserId: contact.line_user_id,
            studentId: student?.id || contact.student_id || undefined,
            studentNumber: student?.student_number || undefined,
            studentName: displayName,
            rawMessage: text,
            variables,
            isTestPreview: params.isTestPreview,
            channelId: channel.id,
            contactId: contact.id,
            deferBackgroundTasks: true,
            scheduleBackgroundTask: runInBackground,
        });

        if (!res.success) {
            return { success: false, error: res.error || 'LINE送信に失敗しました。' };
        }

        // 正規テーブルに確定書き込みされたメッセージを優先返却（万一未返却時は安全にフォールバック生成）
        const message: LineChatMessageItem = res.normalizedMessage
            ? {
                  id: res.normalizedMessage.id,
                  channelId: res.normalizedMessage.channelId,
                  contactId: res.normalizedMessage.contactId,
                  lineUserId: res.normalizedMessage.lineUserId,
                  lineMessageId: res.normalizedMessage.lineMessageId,
                  direction: res.normalizedMessage.direction,
                  senderType: res.normalizedMessage.senderType,
                  senderLabel: res.normalizedMessage.senderLabel,
                  messageType: res.normalizedMessage.messageType,
                  messageText: res.normalizedMessage.messageText,
                  rawPayload:
                      res.normalizedMessage.rawPayload &&
                      typeof res.normalizedMessage.rawPayload === 'object'
                          ? res.normalizedMessage.rawPayload
                          : {},
                  status: res.normalizedMessage.status,
                  isRead: Boolean(res.normalizedMessage.isRead),
                  sentAt: res.normalizedMessage.sentAt,
              }
            : {
                  id: res.chatMessage?.id || crypto.randomUUID(),
                  channelId: channel.id,
                  contactId: contact.id,
                  lineUserId: contact.line_user_id,
                  lineMessageId: null,
                  direction: 'outbound',
                  senderType: 'admin',
                  senderLabel: params.isTestPreview ? '事務局（テスト送信）' : '事務局（個別返信）',
                  messageType: params.isTestPreview ? 'test_preview' : 'direct_chat',
                  messageText: hasTemplateVars ? renderLineMessage(text, variables) : text,
                  rawPayload: {},
                  status: 'sent',
                  isRead: true,
                  sentAt: new Date().toISOString(),
              };

        return { success: true, message };
    } catch (err: any) {
        return { success: false, error: err?.message || '送信処理中にエラーが発生しました。' };
    }
}

/**
 * 既読化（管理者のみ）
 */
export async function markNormalizedContactReadAction(params: {
    channelId: string;
    contactId: string;
}): Promise<{ success: boolean; error?: string }> {
    try {
        const actor = await assertLineChatActor();
        if (!actor.isAdmin) {
            return { success: false, error: '管理者権限が必要です。' };
        }
        const { channel, contact } = await assertChannelAndContactAccess(
            actor,
            params.channelId,
            params.contactId
        );

        const supabase = createAdminClient();
        const nowIso = new Date().toISOString();

        await Promise.all([
            supabase
                .from('line_contacts')
                .update({ unread_count: 0, last_read_at: nowIso, updated_at: nowIso })
                .eq('id', contact.id),
            supabase
                .from('line_messages')
                .update({ is_read: true })
                .eq('contact_id', contact.id)
                .eq('direction', 'inbound')
                .eq('is_read', false),
        ]);

        // 重いレガシー既読同期は応答をブロックしないよう安全なバックグラウンドへ退避
        if (channel.channel_type === 'official') {
            runInBackground(() => markLineChatRead(contact.line_user_id));
        }

        return { success: true };
    } catch (err: any) {
        return { success: false, error: err?.message || '既読更新に失敗しました。' };
    }
}

/**
 * 要対応フラグ切替（管理者のみ）
 */
export async function toggleNormalizedContactNeedsReplyAction(params: {
    channelId: string;
    contactId: string;
    needsReply: boolean;
}): Promise<{ success: boolean; error?: string }> {
    try {
        const actor = await assertLineChatActor();
        if (!actor.isAdmin) {
            return { success: false, error: '管理者権限が必要です。' };
        }
        const { channel, contact } = await assertChannelAndContactAccess(
            actor,
            params.channelId,
            params.contactId
        );

        const supabase = createAdminClient();
        await supabase
            .from('line_contacts')
            .update({
                needs_reply: params.needsReply,
                ...(params.needsReply ? {} : { unread_count: 0 }),
                updated_at: new Date().toISOString(),
            })
            .eq('id', contact.id);

        // 重いレガシー要対応フラグ同期は応答をブロックしないよう安全なバックグラウンドへ退避
        if (channel.channel_type === 'official') {
            runInBackground(() => toggleLineChatNeedsReply(contact.line_user_id, params.needsReply));
        }

        return { success: true };
    } catch (err: any) {
        return { success: false, error: err?.message || '要対応フラグの更新に失敗しました。' };
    }
}

/**
 * 顧客カルテ（ステータス・メモ・表示名・ステップ停止）更新（管理者のみ）
 */
export async function updateNormalizedContactProfileAction(params: {
    channelId: string;
    contactId: string;
    status?: string;
    notes?: string;
    customDisplayName?: string;
    stopStepDelivery?: boolean;
}): Promise<{ success: boolean; error?: string }> {
    try {
        const actor = await assertLineChatActor();
        if (!actor.isAdmin) {
            return { success: false, error: '管理者権限が必要です。' };
        }
        const channel = await assertChannelAccess(actor, params.channelId);
        const contact = await assertContactInChannel(channel.id, params.contactId);

        const supabase = createAdminClient();
        const updatePayload: Record<string, any> = {
            updated_at: new Date().toISOString(),
        };
        if (params.status !== undefined) updatePayload.custom_status = params.status;
        if (params.notes !== undefined) updatePayload.custom_notes = params.notes;
        if (params.customDisplayName?.trim()) {
            updatePayload.display_name = params.customDisplayName.trim();
        }

        await supabase
            .from('line_contacts')
            .update(updatePayload)
            .eq('id', contact.id);

        if (channel.channel_type === 'official' || contact.student_id) {
            await updateLineChatUserProfile({
                lineUserId: contact.line_user_id,
                studentId: contact.student_id || undefined,
                status: params.status,
                notes: params.notes,
                customDisplayName: params.customDisplayName,
                stopStepDelivery: params.stopStepDelivery,
            });
        }

        return { success: true };
    } catch (err: any) {
        return { success: false, error: err?.message || 'カルテ情報の更新に失敗しました。' };
    }
}

/**
 * タグ追加／削除（管理者のみ）
 */
export async function updateNormalizedContactTagAction(params: {
    channelId: string;
    contactId: string;
    tagName: string;
    action: 'add' | 'remove';
}): Promise<{ success: boolean; tags?: string[]; error?: string }> {
    try {
        const actor = await assertLineChatActor();
        if (!actor.isAdmin) {
            return { success: false, error: '管理者権限が必要です。' };
        }
        const channel = await assertChannelAccess(actor, params.channelId);
        const contact = await assertContactInChannel(channel.id, params.contactId);

        const cleanTag = (params.tagName || '').trim();
        if (!cleanTag) {
            return { success: false, error: 'タグ名が指定されていません。' };
        }

        if (params.action === 'add') {
            await addTagToUser(contact.line_user_id, cleanTag, {
                displayName: contact.display_name || undefined,
                studentId: contact.student_id || undefined,
            });
        } else {
            await removeTagFromUser(contact.line_user_id, cleanTag);
        }

        const tags = await getUserTags(contact.line_user_id);
        return { success: true, tags };
    } catch (err: any) {
        return { success: false, error: err?.message || 'タグの更新に失敗しました。' };
    }
}
