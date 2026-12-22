'use server';

/**
 * 専用LINEチャットアプリ（/line-chat・line.swim-partners.com）用 Server Actions
 *
 * 認証・認可（Fail-Closed）:
 *   - 管理者（admin / owner）: 全チャンネル閲覧可・事務局公式LINEのみ返信可・カルテ/タグ更新可
 *   - コーチ（coach）: 自身の coach チャンネルの閲覧のみ可（返信・公式閲覧・他コーチ閲覧・更新は拒否）
 *   - その他（student / 未ログイン）: 全拒否
 */

import { createClient } from '@/lib/supabase/server';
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

async function assertLineChatActor(): Promise<LineChatActor> {
    const supabase = await createClient();
    const {
        data: { user },
        error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
        throw new Error('認証されていません。ログインしてください。');
    }

    const { data: profile, error: profileErr } = await supabase
        .from('profiles')
        .select('id, role, full_name')
        .eq('id', user.id)
        .maybeSingle();

    if (profileErr || !profile) {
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

    if (!actor.isAdmin) {
        if (channel.channel_type !== 'coach' || channel.coach_id !== actor.userId) {
            throw new Error('このチャンネルを閲覧する権限がありません。');
        }
    }

    return channel as VerifiedChannelRow;
}

async function assertContactInChannel(
    channelId: string,
    contactId: string
): Promise<{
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
}> {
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

    return contact;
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
        const channel = await assertChannelAccess(actor, params.channelId);
        const rawThreads = await listNormalizedThreadsByChannel(channel.id, {
            filter: params.filter,
            searchQuery: params.searchQuery,
            limit: params.limit ?? 80,
            offset: params.offset ?? 0,
        });

        const studentIds = Array.from(
            new Set(rawThreads.map((t) => t.student_id).filter((id): id is string => Boolean(id)))
        );
        const lineUserIds = Array.from(
            new Set(rawThreads.map((t) => t.line_user_id).filter((id): id is string => Boolean(id)))
        );

        const supabase = createAdminClient();
        const [studentsByIdRes, studentsByLineRes, tagsMap] = await Promise.all([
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
            getAllUserTagsMap(),
        ]);

        const studentById = new Map<string, any>();
        const studentByLineId = new Map<string, any>();
        for (const s of [...(studentsByIdRes.data || []), ...(studentsByLineRes.data || [])]) {
            if (s.id) studentById.set(s.id, s);
            if (s.line_user_id) studentByLineId.set(s.line_user_id, s);
        }

        const threads: LineChatThreadItem[] = rawThreads.map((t) => {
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
        const channel = await assertChannelAccess(actor, params.channelId);
        const contact = await assertContactInChannel(channel.id, params.contactId);

        const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);
        const supabase = createAdminClient();

        const [rawMessages, studentRes, leadRes, stepState, tags] = await Promise.all([
            listNormalizedMessagesByContact(contact.id, {
                limit: limit + 1,
                beforeSentAt: params.beforeSentAt,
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
            channel.channel_type === 'official' ? getStepLeadState(contact.line_user_id) : Promise.resolve(null),
            getUserTags(contact.line_user_id),
        ]);

        const hasMore = rawMessages.length > limit;
        const slicedMessages = hasMore ? rawMessages.slice(rawMessages.length - limit) : rawMessages;

        const messages: LineChatMessageItem[] = slicedMessages.map((m) => ({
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
        }));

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

        return { success: true, messages, profile, hasMore };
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
    error?: string;
}> {
    try {
        const actor = await assertLineChatActor();
        if (!actor.isAdmin) {
            return { success: false, error: '事務局公式LINEへの返信は管理者のみ可能です。' };
        }

        const channel = await assertChannelAccess(actor, params.channelId);
        if (channel.channel_type !== 'official' || !channel.reply_enabled) {
            return {
                success: false,
                error: 'コーチ用LINEボットは閲覧・監視専用のため返信できません。',
            };
        }

        const contact = await assertContactInChannel(channel.id, params.contactId);
        const text = (params.rawMessage || '').trim();
        if (!text) {
            return { success: false, error: 'メッセージ本文を入力してください。' };
        }

        const supabase = createAdminClient();
        let student: any = null;
        if (contact.student_id) {
            const { data } = await supabase
                .from('students')
                .select('id, student_number, full_name, coach:coach_id(full_name), membership_type:membership_type_id(name)')
                .eq('id', contact.student_id)
                .maybeSingle();
            student = data;
        } else {
            const { data } = await supabase
                .from('students')
                .select('id, student_number, full_name, coach:coach_id(full_name), membership_type:membership_type_id(name)')
                .eq('line_user_id', contact.line_user_id)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();
            student = data;
        }

        const displayName = student?.full_name || contact.display_name || 'お客様';
        const trialLiffId =
            process.env.NEXT_PUBLIC_TRIAL_LIFF_ID ||
            process.env.NEXT_PUBLIC_LIFF_ID ||
            '2009159689-dWjvcfS7';

        const res = await sendDirectLineChatMessage({
            lineUserId: contact.line_user_id,
            studentId: student?.id || contact.student_id || undefined,
            studentNumber: student?.student_number || undefined,
            studentName: displayName,
            rawMessage: text,
            variables: {
                name: displayName,
                student_name: displayName,
                coach_name: student?.coach?.full_name || '',
                plan_name: student?.membership_type?.name || '',
                trial_url: `https://liff.line.me/${trialLiffId}`,
            },
            isTestPreview: params.isTestPreview,
        });

        if (!res.success) {
            return { success: false, error: res.error || 'LINE送信に失敗しました。' };
        }

        return { success: true };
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
        const channel = await assertChannelAccess(actor, params.channelId);
        const contact = await assertContactInChannel(channel.id, params.contactId);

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

        if (channel.channel_type === 'official') {
            await markLineChatRead(contact.line_user_id);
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
        const channel = await assertChannelAccess(actor, params.channelId);
        const contact = await assertContactInChannel(channel.id, params.contactId);

        const supabase = createAdminClient();
        await supabase
            .from('line_contacts')
            .update({
                needs_reply: params.needsReply,
                ...(params.needsReply ? {} : { unread_count: 0 }),
                updated_at: new Date().toISOString(),
            })
            .eq('id', contact.id);

        if (channel.channel_type === 'official') {
            await toggleLineChatNeedsReply(contact.line_user_id, params.needsReply);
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
