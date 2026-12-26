'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertCircle,
    ArrowLeft,
    CheckCheck,
    Eye,
    Flag,
    Loader2,
    Lock,
    MessageSquare,
    PanelLeft,
    PanelLeftClose,
    PanelLeftOpen,
    PanelRightClose,
    PanelRightOpen,
    RefreshCw,
    Search,
    Send,
    ShieldCheck,
    User,
} from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import type { NormalizedChannelSummary } from '@/lib/line-channel-store';
import {
    DEFAULT_LINE_CHAT_WORKSPACE_LAYOUT,
    LINE_CHAT_WORKSPACE_LAYOUT_STORAGE_KEY,
    LINE_PANE_LIMITS,
    sanitizeLineChatWorkspaceLayout,
    type LineChatWorkspaceLayout,
} from '@/lib/line-pane-layout';
import { ResizablePaneHandle } from './ResizablePaneHandle';
import { ChatPaneSettingsPopover } from './ChatPaneSettingsPopover';
import { AiReplyAssistantBar } from './AiReplyAssistantBar';
import { LineChatPwaInstallButton } from './LineChatPwaInstall';
import {
    getLineChannelThreadsAction,
    getLineChatWorkspaceBootstrapAction,
    getLineContactConversationAction,
    markNormalizedContactReadAction,
    sendOfficialLineChatReplyAction,
    toggleNormalizedContactNeedsReplyAction,
    updateNormalizedContactProfileAction,
    updateNormalizedContactTagAction,
    type LineChatActor,
    type LineChatContactProfile,
    type LineChatMessageItem,
    type LineChatThreadItem,
} from '@/actions/line-chat-app';
import { LineChatProfilePane } from './LineChatProfilePane';

const QUICK_TEMPLATES = [
    {
        id: 'consult_hearing',
        label: 'プール相談ヒアリング',
        text: '{{name}} 様、ご連絡ありがとうございます！Swim Partners事務局です😊\n最適なプールと担当コーチをお調べするため、以下の2点だけお教えいただけますか？\n\n① ご希望のエリア・最寄り駅\n② お子様／大人・ご希望の曜日や時間帯',
    },
    {
        id: 'schedule_reply',
        label: '日程調整・空き枠確認',
        text: '{{name}} 様、メッセージありがとうございます！Swim Partners事務局です。\nご希望の日時・エリアについて承知いたしました。担当コーチの空き枠を確認の上、改めてご連絡いたしますので今しばらくお待ちくださいませ。',
    },
    {
        id: 'trial_guide',
        label: '体験レッスン案内',
        text: '{{name}} 様、お問い合わせありがとうございます！\n▼ 体験レッスンの詳細・ご希望日時のお申し込みはこちら\n{{trial_url}}\n\nフォーム入力が難しい場合は、このままチャットで希望の曜日・最寄り駅をお送りいただく形でもご案内可能です😊',
    },
    {
        id: 'after_trial',
        label: '体験後のお礼',
        text: '{{name}} 様、先日は体験レッスンをご受講いただき誠にありがとうございました！\nご感想や今後のプランについて気になる点がございましたら、このチャットへお気軽にご相談くださいね。',
    },
];

const MESSAGE_TYPE_BADGES: Record<string, string> = {
    step_message: '自動ステップ',
    cart_recovery: 'カゴ落ちフォロー',
    confirm_30m_followup: '30分後フォロー',
    richmenu_consult_followup: '相談未返信フォロー',
    broadcast: '一括配信',
    test_preview: 'テスト送信',
    system: 'システム',
};

const STATUS_BADGE_MAP: Record<string, { label: string; className: string }> = {
    inquired: { label: '相談中', className: 'bg-rose-50 text-rose-700 border-rose-200' },
    friend_only: { label: '未申込', className: 'bg-amber-50 text-amber-700 border-amber-200' },
    applied: { label: '体験申込', className: 'bg-blue-50 text-blue-700 border-blue-200' },
    trial_pending: { label: '日程調整', className: 'bg-blue-50 text-blue-700 border-blue-200' },
    trial_confirmed: { label: '体験確定', className: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
    trial_done: { label: '体験済', className: 'bg-purple-50 text-purple-700 border-purple-200' },
    active: { label: '会員', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    resting: { label: '休会', className: 'bg-slate-100 text-slate-600 border-slate-200' },
    withdrawn: { label: '退会', className: 'bg-slate-100 text-slate-500 border-slate-200' },
};

function formatShortTime(iso?: string | null): string {
    if (!iso) return '';
    try {
        const d = new Date(iso);
        const now = new Date();
        const isSameDay =
            d.toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' }) ===
            now.toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' });
        if (isSameDay) {
            return d.toLocaleTimeString('ja-JP', {
                timeZone: 'Asia/Tokyo',
                hour: '2-digit',
                minute: '2-digit',
            });
        }
        return d.toLocaleDateString('ja-JP', {
            timeZone: 'Asia/Tokyo',
            month: 'numeric',
            day: 'numeric',
        });
    } catch {
        return '';
    }
}

function formatDateHeader(iso: string): string {
    try {
        return new Date(iso).toLocaleDateString('ja-JP', {
            timeZone: 'Asia/Tokyo',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            weekday: 'short',
        });
    } catch {
        return '';
    }
}

function formatClock(iso: string): string {
    try {
        return new Date(iso).toLocaleTimeString('ja-JP', {
            timeZone: 'Asia/Tokyo',
            hour: '2-digit',
            minute: '2-digit',
        });
    } catch {
        return '';
    }
}

const MAX_CONVERSATION_CACHE_SIZE = 30;
const THREAD_SERVER_FETCH_LIMIT = 100;
const REALTIME_FALLBACK_DEBOUNCE_MS = 800;
const SERVER_SEARCH_DEBOUNCE_MS = 250;
const DUPLICATE_SEND_GUARD_MS = 500;

interface ConversationCacheEntry {
    channelId: string;
    messages: LineChatMessageItem[];
    profile: LineChatContactProfile | null;
    hasMore: boolean;
    updatedAt: number;
}

interface ThreadCacheEntry {
    threads: LineChatThreadItem[];
    hasMoreServer: boolean;
    updatedAt: number;
}

function createOptimisticMessageId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `optimistic-${crypto.randomUUID()}`;
    }
    return `optimistic-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function sortThreadsByLatest(list: LineChatThreadItem[]): LineChatThreadItem[] {
    return [...list].sort((a, b) => {
        const ta = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
        const tb = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
        if (tb !== ta) return tb - ta;
        return 0;
    });
}

function filterThreadsLocally(
    list: LineChatThreadItem[],
    filter: 'all' | 'needs_reply' | 'unread',
    searchQuery: string
): LineChatThreadItem[] {
    const q = searchQuery.trim().toLowerCase();
    return list.filter((t) => {
        if (filter === 'needs_reply' && !t.needsReply) return false;
        if (filter === 'unread' && t.unreadCount <= 0) return false;
        if (!q) return true;
        return (
            t.displayName.toLowerCase().includes(q) ||
            (t.lastMessageText || '').toLowerCase().includes(q) ||
            (t.studentNumber || '').toLowerCase().includes(q) ||
            t.lineUserId.toLowerCase().includes(q) ||
            t.tags.some((tag) => tag.toLowerCase().includes(q))
        );
    });
}

function mergeServerAndOptimisticMessages(
    serverMessages: LineChatMessageItem[],
    currentMessages: LineChatMessageItem[],
    pendingOptimisticIds: Set<string>
): LineChatMessageItem[] {
    const serverIds = new Set(serverMessages.map((m) => m.id));
    const pendingExtras = currentMessages.filter(
        (m) =>
            m.id.startsWith('optimistic-') &&
            pendingOptimisticIds.has(m.id) &&
            !serverIds.has(m.id)
    );
    if (pendingExtras.length === 0) return serverMessages;
    return [...serverMessages, ...pendingExtras];
}

// スレッド行コンポーネント（コンポーザー入力時の不要な再描画を防止）
const ThreadRow = React.memo(function ThreadRow({
    thread,
    active,
    onSelect,
}: {
    thread: LineChatThreadItem;
    active: boolean;
    onSelect: (contactId: string) => void;
}) {
    const statusBadge = thread.studentStatus ? STATUS_BADGE_MAP[thread.studentStatus] : null;
    return (
        <button
            type="button"
            onClick={() => onSelect(thread.id)}
            className={`w-full px-3.5 py-3 text-left transition-colors ${
                active
                    ? 'bg-emerald-50/80 border-l-4 border-l-[#06C755]'
                    : 'hover:bg-slate-50'
            }`}
        >
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="text-xs font-bold text-slate-900 truncate">
                        {thread.displayName}
                    </span>
                    {thread.studentNumber && (
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                            #{thread.studentNumber}
                        </span>
                    )}
                </div>
                <span className="text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                    {formatShortTime(thread.lastMessageAt)}
                </span>
            </div>

            <div className="mt-1 flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-500 truncate min-w-0 flex-1">
                    {thread.lastMessageDirection === 'outbound' ? '↪ ' : ''}
                    {thread.lastMessageText || 'メッセージなし'}
                </p>
                <div className="flex items-center gap-1 shrink-0">
                    {thread.needsReply && (
                        <Flag
                            className="h-3 w-3 text-amber-500 fill-amber-500 shrink-0"
                            aria-label="要対応"
                        />
                    )}
                    {thread.unreadCount > 0 && (
                        <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {thread.unreadCount}
                        </span>
                    )}
                </div>
            </div>

            {(statusBadge || thread.tags.includes('richmenu_consult')) && (
                <div className="mt-1.5 flex items-center gap-1 overflow-x-auto">
                    {statusBadge && (
                        <span
                            className={`rounded-full border px-1.5 py-0 text-[10px] font-semibold whitespace-nowrap shrink-0 ${statusBadge.className}`}
                        >
                            {statusBadge.label}
                        </span>
                    )}
                    {thread.tags.includes('richmenu_consult') && (
                        <span className="rounded-full border border-sky-200 bg-sky-50 px-1.5 py-0 text-[10px] font-semibold text-sky-700 whitespace-nowrap shrink-0">
                            相談ボタン
                        </span>
                    )}
                </div>
            )}
        </button>
    );
});

// メッセージバブルコンポーネント（コンポーザー入力時の不要な再描画を防止）
const MessageBubbleRow = React.memo(function MessageBubbleRow({
    msg,
    showDate,
    dateLabel,
}: {
    msg: LineChatMessageItem;
    showDate: boolean;
    dateLabel: string;
}) {
    const isOutbound = msg.direction === 'outbound';
    const isSystem = msg.senderType === 'system_auto' && msg.messageType === 'system';
    const isAutoReply =
        Boolean(msg.rawPayload?.is_auto_reply) ||
        (msg.senderType === 'system_auto' && Boolean(msg.senderLabel?.includes('自動返信')));
    const isOptimistic = msg.id.startsWith('optimistic-');
    const typeBadge = isAutoReply ? '自動返信' : MESSAGE_TYPE_BADGES[msg.messageType];

    return (
        <>
            {showDate && (
                <div className="flex justify-center py-2">
                    <span className="rounded-full bg-slate-200/80 px-3 py-0.5 text-[10px] font-medium text-slate-600">
                        {dateLabel}
                    </span>
                </div>
            )}

            {isSystem ? (
                <div className="flex justify-center">
                    <span className="rounded-full bg-white/80 border border-slate-200 px-3 py-1 text-[11px] text-slate-500">
                        {msg.messageText}
                    </span>
                </div>
            ) : (
                <div className={`flex flex-col ${isOutbound ? 'items-end' : 'items-start'}`}>
                    <div className="mb-0.5 flex items-center gap-1.5 text-[10px] text-slate-500 px-1">
                        <span>{msg.senderLabel || (isOutbound ? '送信' : '顧客')}</span>
                        {typeBadge && (
                            <span className="rounded bg-slate-200 px-1.5 py-0 text-[9px] font-semibold text-slate-700">
                                {typeBadge}
                            </span>
                        )}
                    </div>
                    <div
                        className={`flex items-end gap-1.5 max-w-[85%] sm:max-w-[75%] ${
                            isOutbound ? 'flex-row-reverse' : 'flex-row'
                        }`}
                    >
                        <div
                            className={`rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words shadow-xs transition-opacity ${
                                isOptimistic ? 'opacity-85' : ''
                            } ${
                                isOutbound
                                    ? msg.senderType === 'coach'
                                        ? 'bg-sky-100 text-slate-900 border border-sky-200 rounded-tr-sm'
                                        : msg.senderType === 'system_auto'
                                            ? 'bg-emerald-50 text-slate-900 border border-emerald-200 rounded-tr-sm'
                                            : 'bg-[#06C755] text-white rounded-tr-sm'
                                    : 'bg-white text-slate-900 border border-slate-200 rounded-tl-sm'
                            }`}
                        >
                            {msg.messageText}
                        </div>
                        <div className="flex flex-col items-end shrink-0 pb-0.5">
                            {isOptimistic ? (
                                <span className="text-[10px] text-slate-400 whitespace-nowrap">
                                    送信中...
                                </span>
                            ) : (
                                <span className="text-[10px] text-slate-400 whitespace-nowrap">
                                    {formatClock(msg.sentAt)}
                                </span>
                            )}
                        </div>
                    </div>
                    {msg.status === 'failed' && (
                        <span className="mt-1 inline-flex items-center gap-1 text-[10px] text-rose-600">
                            <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                            送信失敗
                        </span>
                    )}
                </div>
            )}
        </>
    );
});

interface LineChatWorkspaceProps {
    initialActor: LineChatActor;
    initialChannels: NormalizedChannelSummary[];
    initialChannelParam: string | null;
    initialContactParam: string | null;
    initialUserParam: string | null;
    initialThreads?: LineChatThreadItem[];
    initialSelectedContactId?: string | null;
    initialMessages?: LineChatMessageItem[];
    initialProfile?: LineChatContactProfile | null;
    initialHasMoreMessages?: boolean;
}

export function LineChatWorkspace({
    initialActor,
    initialChannels,
    initialChannelParam,
    initialContactParam,
    initialUserParam,
    initialThreads,
    initialSelectedContactId,
    initialMessages,
    initialProfile,
    initialHasMoreMessages,
}: LineChatWorkspaceProps) {
    const [channels, setChannels] = useState<NormalizedChannelSummary[]>(initialChannels);
    const [channelSearch, setChannelSearch] = useState('');

    // 初期チャンネル解決（クエリの channel_key または id、未指定なら先頭）
    const resolvedInitialChannelId = useMemo(() => {
        if (initialChannelParam) {
            const matched = initialChannels.find(
                (c) => c.id === initialChannelParam || c.channelKey === initialChannelParam
            );
            if (matched) return matched.id;
        }
        return initialChannels[0]?.id || null;
    }, [initialChannelParam, initialChannels]);

    const hasInitialThreads = initialThreads !== undefined;
    const resolvedInitialContactId = useMemo(() => {
        if (initialSelectedContactId !== undefined) return initialSelectedContactId;
        if (!initialThreads) return null;
        const matched =
            (initialContactParam && initialThreads.find((t) => t.id === initialContactParam)) ||
            (initialUserParam &&
                initialThreads.find((t) => t.lineUserId === initialUserParam)) ||
            null;
        return matched?.id || null;
    }, [initialSelectedContactId, initialThreads, initialContactParam, initialUserParam]);

    const hasInitialConversation = Boolean(
        resolvedInitialContactId &&
            (initialMessages !== undefined || initialProfile !== undefined)
    );

    const [selectedChannelId, setSelectedChannelId] = useState<string | null>(
        resolvedInitialChannelId
    );
    const selectedChannel = useMemo(
        () => channels.find((c) => c.id === selectedChannelId) || null,
        [channels, selectedChannelId]
    );

    const [threads, setThreads] = useState<LineChatThreadItem[]>(initialThreads ?? []);
    const [hasMoreServerThreads, setHasMoreServerThreads] = useState<boolean>(
        (initialThreads?.length ?? 0) >= THREAD_SERVER_FETCH_LIMIT
    );
    const [serverFilteredThreads, setServerFilteredThreads] = useState<LineChatThreadItem[] | null>(
        null
    );
    const [isLoadingThreads, setIsLoadingThreads] = useState(false);
    const [threadFilter, setThreadFilter] = useState<'all' | 'needs_reply' | 'unread'>('all');
    const [threadSearch, setThreadSearch] = useState('');

    const [selectedContactId, setSelectedContactId] = useState<string | null>(
        resolvedInitialContactId
    );
    const [messages, setMessages] = useState<LineChatMessageItem[]>(initialMessages ?? []);
    const [hasMoreMessages, setHasMoreMessages] = useState(Boolean(initialHasMoreMessages));
    const [isLoadingMessages, setIsLoadingMessages] = useState(false);
    const [isLoadingOlder, setIsLoadingOlder] = useState(false);

    const [contactProfile, setContactProfile] = useState<LineChatContactProfile | null>(
        initialProfile ?? null
    );
    const [isSavingProfile, setIsSavingProfile] = useState(false);
    const [isUpdatingTag, setIsUpdatingTag] = useState(false);

    const [composerText, setComposerText] = useState('');
    const [paneLayout, setPaneLayout] = useState<LineChatWorkspaceLayout>(
        DEFAULT_LINE_CHAT_WORKSPACE_LAYOUT
    );
    const [paneLayoutHydrated, setPaneLayoutHydrated] = useState(false);
    const [isPaneResizing, setIsPaneResizing] = useState(false);
    const [isNarrowDesktop, setIsNarrowDesktop] = useState(false);
    const [mobilePane, setMobilePane] = useState<'channels' | 'threads' | 'chat' | 'profile'>(
        resolvedInitialContactId ? 'chat' : resolvedInitialChannelId ? 'threads' : 'channels'
    );

    // マウント後にレイアウト設定を localStorage から復元（SSRハイドレーション一致を維持）
    useEffect(() => {
        try {
            const raw = window.localStorage.getItem(LINE_CHAT_WORKSPACE_LAYOUT_STORAGE_KEY);
            if (raw) {
                setPaneLayout(sanitizeLineChatWorkspaceLayout(JSON.parse(raw)));
            }
        } catch {
            // ignore
        } finally {
            setPaneLayoutHydrated(true);
        }
    }, []);

    useEffect(() => {
        if (!paneLayoutHydrated) return;
        try {
            window.localStorage.setItem(
                LINE_CHAT_WORKSPACE_LAYOUT_STORAGE_KEY,
                JSON.stringify(paneLayout)
            );
        } catch {
            // ignore
        }
    }, [paneLayout, paneLayoutHydrated]);

    // 1280px 未満判定（狭い画面での顧客カルテ自動収納用）
    useEffect(() => {
        const mq = window.matchMedia('(max-width: 1279px)');
        const update = () => setIsNarrowDesktop(mq.matches);
        update();
        mq.addEventListener('change', update);
        return () => mq.removeEventListener('change', update);
    }, []);

    const updatePaneLayout = useCallback((partial: Partial<LineChatWorkspaceLayout>) => {
        setPaneLayout((prev) => ({ ...prev, ...partial }));
    }, []);

    const resetPaneLayout = useCallback(() => {
        setPaneLayout({ ...DEFAULT_LINE_CHAT_WORKSPACE_LAYOUT });
        toast.info('パネル配置を標準に戻しました');
    }, []);

    const showRightPane =
        paneLayout.showProfilePane && !(paneLayout.autoCollapseProfileOnNarrow && isNarrowDesktop);
    const showThreadPane = paneLayout.showThreadPane;
    const channelBarMode = paneLayout.channelBarMode;

    const recentMessagesForAi = useMemo(
        () =>
            messages.slice(-12).map((m) => ({
                direction: m.direction,
                senderLabel: m.senderLabel,
                text: m.messageText,
                sentAt: m.sentAt,
            })),
        [messages]
    );
    const [realtimeStatus, setRealtimeStatus] = useState<'connecting' | 'connected' | 'offline'>(
        'connecting'
    );

    // クライアント SWR キャッシュ（チャンネル別スレッド / 連絡先別会話 LRU 最大30件）
    const threadCacheRef = useRef<Map<string, ThreadCacheEntry>>(new Map());
    const conversationCacheRef = useRef<Map<string, ConversationCacheEntry>>(new Map());
    const cachesSeededRef = useRef(false);
    if (!cachesSeededRef.current) {
        cachesSeededRef.current = true;
        if (resolvedInitialChannelId && hasInitialThreads && initialThreads) {
            threadCacheRef.current.set(resolvedInitialChannelId, {
                threads: initialThreads,
                hasMoreServer: initialThreads.length >= THREAD_SERVER_FETCH_LIMIT,
                updatedAt: Date.now(),
            });
        }
        if (resolvedInitialChannelId && resolvedInitialContactId && hasInitialConversation) {
            conversationCacheRef.current.set(resolvedInitialContactId, {
                channelId: resolvedInitialChannelId,
                messages: initialMessages ?? [],
                profile: initialProfile ?? null,
                hasMore: Boolean(initialHasMoreMessages),
                updatedAt: Date.now(),
            });
        }
    }

    // Strict Mode でも安全に初期フェッチをスキップするためのフラグ
    const userChangedChannelRef = useRef(false);
    const userChangedContactRef = useRef(false);
    const initialDeepLinkAppliedRef = useRef(Boolean(resolvedInitialContactId));
    const initialAutoMarkReadDoneRef = useRef(false);

    // 送信の連打ガード・進行中 Optimistic ID 管理・連絡先ごとの送信直列化チェーン
    const pendingOptimisticIdsRef = useRef<Set<string>>(new Set());
    const lastSendRef = useRef<{ text: string; contactId: string; at: number } | null>(null);
    const sendChainByContactRef = useRef<Map<string, Promise<void>>>(new Map());

    // レースコンディション防止用シーケンス番号
    const conversationReqSeqRef = useRef(0);
    const threadsReqSeqRef = useRef(0);
    const serverFilterReqSeqRef = useRef(0);

    // デバウンスタイマー参照（Realtime 未知連絡先フォールバック用）
    const channelRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const threadRefreshTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

    // Realtime 購読（依存配列 []）から最新状態を参照するための ref
    const selectedChannelIdRef = useRef(selectedChannelId);
    const selectedContactIdRef = useRef(selectedContactId);
    const threadFilterRef = useRef(threadFilter);
    const threadSearchRef = useRef(threadSearch);
    const threadsRef = useRef(threads);
    const channelsRef = useRef(channels);
    const contactProfileRef = useRef(contactProfile);
    const serverFilteredThreadsRef = useRef(serverFilteredThreads);
    const isAdminRef = useRef(initialActor.isAdmin);
    const initialContactParamRef = useRef(initialContactParam);
    const initialUserParamRef = useRef(initialUserParam);

    selectedChannelIdRef.current = selectedChannelId;
    selectedContactIdRef.current = selectedContactId;
    threadFilterRef.current = threadFilter;
    threadSearchRef.current = threadSearch;
    threadsRef.current = threads;
    channelsRef.current = channels;
    contactProfileRef.current = contactProfile;
    serverFilteredThreadsRef.current = serverFilteredThreads;
    isAdminRef.current = initialActor.isAdmin;

    const timelineEndRef = useRef<HTMLDivElement | null>(null);
    const composerFormRef = useRef<HTMLFormElement | null>(null);

    const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
        if (typeof window === 'undefined') return;
        window.requestAnimationFrame(() => {
            timelineEndRef.current?.scrollIntoView({ behavior });
        });
    }, []);

    // 会話キャッシュ LRU ヘルパー
    const getConversationCache = useCallback(
        (channelId: string, contactId: string): ConversationCacheEntry | null => {
            const cache = conversationCacheRef.current;
            const entry = cache.get(contactId);
            if (!entry || entry.channelId !== channelId) return null;
            // 参照順を最新へ更新
            cache.delete(contactId);
            cache.set(contactId, entry);
            return entry;
        },
        []
    );

    const setConversationCache = useCallback(
        (contactId: string, entry: ConversationCacheEntry) => {
            const cache = conversationCacheRef.current;
            if (cache.has(contactId)) cache.delete(contactId);
            cache.set(contactId, entry);
            while (cache.size > MAX_CONVERSATION_CACHE_SIZE) {
                const oldestKey = cache.keys().next().value;
                if (oldestKey === undefined) break;
                cache.delete(oldestKey);
            }
        },
        []
    );

    const patchConversationCache = useCallback(
        (
            contactId: string,
            updater: (entry: ConversationCacheEntry) => ConversationCacheEntry
        ) => {
            const cache = conversationCacheRef.current;
            const existing = cache.get(contactId);
            if (!existing) return;
            const next = updater(existing);
            cache.delete(contactId);
            cache.set(contactId, next);
        },
        []
    );

    const setThreadCache = useCallback(
        (channelId: string, list: LineChatThreadItem[], hasMoreServer: boolean) => {
            threadCacheRef.current.set(channelId, {
                threads: list,
                hasMoreServer,
                updatedAt: Date.now(),
            });
        },
        []
    );

    const patchThreadCache = useCallback(
        (channelId: string, updater: (list: LineChatThreadItem[]) => LineChatThreadItem[]) => {
            const existing = threadCacheRef.current.get(channelId);
            if (!existing) return;
            threadCacheRef.current.set(channelId, {
                ...existing,
                threads: updater(existing.threads),
                updatedAt: Date.now(),
            });
        },
        []
    );

    const officialChannels = useMemo(
        () => channels.filter((c) => c.channelType === 'official'),
        [channels]
    );
    const coachChannels = useMemo(() => {
        const list = channels.filter((c) => c.channelType === 'coach');
        const q = channelSearch.trim().toLowerCase();
        if (!q) return list;
        return list.filter((c) => c.displayName.toLowerCase().includes(q));
    }, [channels, channelSearch]);

    // クライアント側で 0ms フィルタ・検索（上限100件到達時のみサーバー検索結果を優先）
    const locallyFilteredThreads = useMemo(
        () => filterThreadsLocally(threads, threadFilter, threadSearch),
        [threads, threadFilter, threadSearch]
    );
    const isFilterOrSearchActive = threadFilter !== 'all' || threadSearch.trim().length > 0;
    const visibleThreads = useMemo(() => {
        if (hasMoreServerThreads && isFilterOrSearchActive && serverFilteredThreads !== null) {
            return serverFilteredThreads;
        }
        return locallyFilteredThreads;
    }, [hasMoreServerThreads, isFilterOrSearchActive, serverFilteredThreads, locallyFilteredThreads]);

    const selectedThread = useMemo(
        () =>
            threads.find((t) => t.id === selectedContactId) ||
            serverFilteredThreads?.find((t) => t.id === selectedContactId) ||
            null,
        [threads, serverFilteredThreads, selectedContactId]
    );

    const isOfficialChannel = selectedChannel?.channelType === 'official';
    const canReply = Boolean(
        initialActor.isAdmin && isOfficialChannel && selectedChannel?.replyEnabled
    );

    // チャンネル集計のリフレッシュ
    const refreshChannels = useCallback(async () => {
        const res = await getLineChatWorkspaceBootstrapAction();
        if (res.success && res.channels) {
            setChannels(res.channels);
        }
    }, []);

    // デバウンス付きチャンネル集計更新（Realtime の未知イベント用）
    const scheduleChannelRefresh = useCallback(() => {
        if (channelRefreshTimerRef.current) {
            clearTimeout(channelRefreshTimerRef.current);
        }
        channelRefreshTimerRef.current = setTimeout(() => {
            channelRefreshTimerRef.current = null;
            void refreshChannels();
        }, REALTIME_FALLBACK_DEBOUNCE_MS);
    }, [refreshChannels]);

    // 既読化の楽観更新（UI をブロックせずバックグラウンド実行）
    const markContactReadOptimistic = useCallback(
        (channelId: string, contactId: string, opts?: { force?: boolean; knownUnread?: number; showToast?: boolean }) => {
            if (!isAdminRef.current) return;
            const threadFromList =
                threadsRef.current.find((t) => t.id === contactId) ||
                threadCacheRef.current.get(channelId)?.threads.find((t) => t.id === contactId);
            const profileUnread =
                contactProfileRef.current?.contactId === contactId
                    ? contactProfileRef.current.unreadCount
                    : 0;
            const unreadDelta = Math.max(
                0,
                opts?.knownUnread ?? Math.max(threadFromList?.unreadCount || 0, profileUnread)
            );
            if (unreadDelta <= 0 && !opts?.force) return;

            if (unreadDelta > 0) {
                setThreads((prev) =>
                    prev.map((t) => (t.id === contactId ? { ...t, unreadCount: 0 } : t))
                );
                setServerFilteredThreads((prev) =>
                    prev
                        ? prev.map((t) => (t.id === contactId ? { ...t, unreadCount: 0 } : t))
                        : null
                );
                patchThreadCache(channelId, (list) =>
                    list.map((t) => (t.id === contactId ? { ...t, unreadCount: 0 } : t))
                );
                setContactProfile((prev) =>
                    prev && prev.contactId === contactId ? { ...prev, unreadCount: 0 } : prev
                );
                patchConversationCache(contactId, (entry) => ({
                    ...entry,
                    profile: entry.profile ? { ...entry.profile, unreadCount: 0 } : null,
                }));
                setChannels((prev) =>
                    prev.map((ch) =>
                        ch.id === channelId
                            ? { ...ch, unreadCount: Math.max(0, ch.unreadCount - unreadDelta) }
                            : ch
                    )
                );
            }

            void markNormalizedContactReadAction({ channelId, contactId }).then((res) => {
                if (res.success) {
                    if (opts?.showToast) toast.success('既読にしました');
                } else if (opts?.showToast) {
                    toast.error(res.error || '既読更新に失敗しました');
                }
            });
        },
        [patchThreadCache, patchConversationCache]
    );

    // スレッド一覧取得（原則 filter: 'all' で最大100件取得してクライアント側 0ms フィルタ）
    const fetchThreads = useCallback(
        async (channelId: string, opts?: { silent?: boolean }) => {
            const reqSeq = ++threadsReqSeqRef.current;
            if (!opts?.silent) setIsLoadingThreads(true);
            try {
                const res = await getLineChannelThreadsAction({
                    channelId,
                    filter: 'all',
                    searchQuery: '',
                    limit: THREAD_SERVER_FETCH_LIMIT,
                });
                if (res.success && res.threads) {
                    const hasMore = res.threads.length >= THREAD_SERVER_FETCH_LIMIT;
                    setThreadCache(channelId, res.threads, hasMore);
                    if (
                        channelId !== selectedChannelIdRef.current ||
                        reqSeq !== threadsReqSeqRef.current
                    ) {
                        return;
                    }
                    setThreads(res.threads);
                    setHasMoreServerThreads(hasMore);
                    if (!hasMore) {
                        setServerFilteredThreads(null);
                    }
                    if (!initialDeepLinkAppliedRef.current) {
                        initialDeepLinkAppliedRef.current = true;
                        const target =
                            (initialContactParamRef.current &&
                                res.threads.find((t) => t.id === initialContactParamRef.current)) ||
                            (initialUserParamRef.current &&
                                res.threads.find(
                                    (t) => t.lineUserId === initialUserParamRef.current
                                )) ||
                            null;
                        if (target) {
                            setSelectedContactId(target.id);
                            setMobilePane('chat');
                        }
                    }
                } else if (res.error && !opts?.silent && channelId === selectedChannelIdRef.current) {
                    toast.error(res.error);
                }
            } finally {
                if (!opts?.silent && reqSeq === threadsReqSeqRef.current) {
                    setIsLoadingThreads(false);
                }
            }
        },
        [setThreadCache]
    );

    // デバウンス付きスレッド更新（Realtime で未知コンタクト到着時のみ使用）
    const scheduleThreadRefresh = useCallback(
        (channelId: string) => {
            const existing = threadRefreshTimersRef.current.get(channelId);
            if (existing) clearTimeout(existing);
            const timer = setTimeout(() => {
                threadRefreshTimersRef.current.delete(channelId);
                void fetchThreads(channelId, { silent: true });
            }, REALTIME_FALLBACK_DEBOUNCE_MS);
            threadRefreshTimersRef.current.set(channelId, timer);
        },
        [fetchThreads]
    );

    // 会話履歴＋カルテ取得（SWR キャッシュ更新 & 進行中 Optimistic メッセージ保持）
    const fetchConversation = useCallback(
        async (
            channelId: string,
            contactId: string,
            opts?: { silent?: boolean; autoMarkRead?: boolean; scrollAfterLoad?: boolean }
        ) => {
            const reqSeq = ++conversationReqSeqRef.current;
            if (!opts?.silent) setIsLoadingMessages(true);
            try {
                const res = await getLineContactConversationAction({
                    channelId,
                    contactId,
                    limit: 60,
                });
                if (res.success && res.messages) {
                    const prevCache = conversationCacheRef.current.get(contactId);
                    const baseCurrent =
                        selectedContactIdRef.current === contactId &&
                        selectedChannelIdRef.current === channelId
                            ? messagesRef.current
                            : prevCache?.messages || [];
                    const mergedMessages = mergeServerAndOptimisticMessages(
                        res.messages,
                        baseCurrent,
                        pendingOptimisticIdsRef.current
                    );
                    const serverUnread = Math.max(0, res.profile?.unreadCount || 0);
                    const shouldMarkRead = Boolean(
                        opts?.autoMarkRead && isAdminRef.current && serverUnread > 0
                    );
                    const nextProfile =
                        res.profile && shouldMarkRead
                            ? { ...res.profile, unreadCount: 0 }
                            : res.profile || null;

                    setConversationCache(contactId, {
                        channelId,
                        messages: mergedMessages,
                        profile: nextProfile,
                        hasMore: Boolean(res.hasMore),
                        updatedAt: Date.now(),
                    });

                    if (
                        selectedChannelIdRef.current !== channelId ||
                        selectedContactIdRef.current !== contactId ||
                        reqSeq !== conversationReqSeqRef.current
                    ) {
                        return;
                    }

                    setMessages(mergedMessages);
                    setContactProfile(nextProfile);
                    setHasMoreMessages(Boolean(res.hasMore));
                    if (!opts?.silent || opts?.scrollAfterLoad) {
                        scrollToBottom('auto');
                    }
                    if (shouldMarkRead) {
                        markContactReadOptimistic(channelId, contactId, {
                            knownUnread: serverUnread,
                        });
                    }
                } else if (
                    res.error &&
                    !opts?.silent &&
                    selectedContactIdRef.current === contactId
                ) {
                    toast.error(res.error);
                }
            } finally {
                if (!opts?.silent && reqSeq === conversationReqSeqRef.current) {
                    setIsLoadingMessages(false);
                }
            }
        },
        [markContactReadOptimistic, scrollToBottom, setConversationCache]
    );

    const messagesRef = useRef(messages);
    messagesRef.current = messages;

    // チャンネル切替・初期表示（initialThreads が渡されていれば 0ms スキップ）
    useEffect(() => {
        if (!selectedChannelId) return;
        if (
            hasInitialThreads &&
            selectedChannelId === resolvedInitialChannelId &&
            !userChangedChannelRef.current
        ) {
            return;
        }
        const cached = threadCacheRef.current.get(selectedChannelId);
        if (cached) {
            setThreads(cached.threads);
            setHasMoreServerThreads(cached.hasMoreServer);
            setIsLoadingThreads(false);
            void fetchThreads(selectedChannelId, { silent: true });
            return;
        }
        void fetchThreads(selectedChannelId);
    }, [selectedChannelId, hasInitialThreads, resolvedInitialChannelId, fetchThreads]);

    // 100件到達時のみデバウンス付きサーバーフィルタ・検索を実行
    useEffect(() => {
        if (!selectedChannelId || !hasMoreServerThreads || !isFilterOrSearchActive) {
            setServerFilteredThreads(null);
            return;
        }
        const reqSeq = ++serverFilterReqSeqRef.current;
        const timer = setTimeout(() => {
            void getLineChannelThreadsAction({
                channelId: selectedChannelId,
                filter: threadFilter,
                searchQuery: threadSearch,
                limit: THREAD_SERVER_FETCH_LIMIT,
            }).then((res) => {
                if (
                    reqSeq !== serverFilterReqSeqRef.current ||
                    selectedChannelIdRef.current !== selectedChannelId
                ) {
                    return;
                }
                if (res.success && res.threads) {
                    setServerFilteredThreads(res.threads);
                }
            });
        }, SERVER_SEARCH_DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [selectedChannelId, hasMoreServerThreads, isFilterOrSearchActive, threadFilter, threadSearch]);

    // スレッド選択・初期会話表示（SSR初期データ／キャッシュヒットは 0ms 即表示＋裏でSWR）
    useEffect(() => {
        if (!selectedChannelId || !selectedContactId) {
            setMessages([]);
            setContactProfile(null);
            setHasMoreMessages(false);
            setIsLoadingMessages(false);
            return;
        }

        if (
            hasInitialConversation &&
            selectedChannelId === resolvedInitialChannelId &&
            selectedContactId === resolvedInitialContactId &&
            !userChangedContactRef.current
        ) {
            scrollToBottom('auto');
            if (!initialAutoMarkReadDoneRef.current && isAdminRef.current) {
                initialAutoMarkReadDoneRef.current = true;
                const initThread = threadsRef.current.find((t) => t.id === selectedContactId);
                const initUnread = Math.max(
                    initialProfile?.unreadCount || 0,
                    initThread?.unreadCount || 0
                );
                if (initUnread > 0) {
                    markContactReadOptimistic(selectedChannelId, selectedContactId, {
                        knownUnread: initUnread,
                    });
                }
            }
            return;
        }

        const cached = getConversationCache(selectedChannelId, selectedContactId);
        const knownUnread = Math.max(
            threadsRef.current.find((t) => t.id === selectedContactId)?.unreadCount || 0,
            cached?.profile?.unreadCount || 0
        );

        if (cached) {
            setMessages(cached.messages);
            setContactProfile(
                cached.profile && knownUnread > 0 && isAdminRef.current
                    ? { ...cached.profile, unreadCount: 0 }
                    : cached.profile
            );
            setHasMoreMessages(cached.hasMore);
            setIsLoadingMessages(false);
            scrollToBottom('auto');
            if (knownUnread > 0 && isAdminRef.current) {
                markContactReadOptimistic(selectedChannelId, selectedContactId, { knownUnread });
            }
            void fetchConversation(selectedChannelId, selectedContactId, {
                silent: true,
                autoMarkRead: knownUnread === 0,
            });
            return;
        }

        // キャッシュ未ヒット時は前スレッドのカルテを一瞬表示しないようクリア
        setMessages([]);
        setContactProfile(null);
        setHasMoreMessages(false);
        if (knownUnread > 0 && isAdminRef.current) {
            markContactReadOptimistic(selectedChannelId, selectedContactId, { knownUnread });
        }
        void fetchConversation(selectedChannelId, selectedContactId, {
            autoMarkRead: knownUnread === 0,
            scrollAfterLoad: true,
        });
    }, [
        selectedChannelId,
        selectedContactId,
        hasInitialConversation,
        resolvedInitialChannelId,
        resolvedInitialContactId,
        initialProfile,
        getConversationCache,
        fetchConversation,
        markContactReadOptimistic,
        scrollToBottom,
    ]);

    // Supabase Realtime 購読（マウント時 1 回のみ接続・ペイロードから直接パッチ更新）
    useEffect(() => {
        const supabase = createClient();
        const sub = supabase
            .channel('line-chat-workspace-realtime')
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'line_messages' },
                (payload) => {
                    const row = payload.new as any;
                    if (!row?.channel_id || !row?.contact_id || !row?.id) return;

                    const incoming: LineChatMessageItem = {
                        id: row.id,
                        channelId: row.channel_id,
                        contactId: row.contact_id,
                        lineUserId: row.line_user_id || '',
                        lineMessageId: row.line_message_id || null,
                        direction: row.direction,
                        senderType: row.sender_type,
                        senderLabel: row.sender_label || null,
                        messageType: row.message_type || 'text',
                        messageText: row.message_text || '',
                        rawPayload: row.raw_payload || {},
                        status: row.status || 'received',
                        isRead: Boolean(row.is_read),
                        sentAt: row.sent_at || new Date().toISOString(),
                    };

                    const applyMessagePatch = (list: LineChatMessageItem[]): LineChatMessageItem[] => {
                        if (list.some((m) => m.id === incoming.id)) return list;
                        // 自身の送信で Optimistic 表示中の同一テキストがあれば確定メッセージへ置換（失敗行はロールバックに委ねる）
                        if (
                            incoming.direction === 'outbound' &&
                            incoming.senderType === 'admin' &&
                            incoming.status !== 'failed'
                        ) {
                            const optIdx = list.findIndex(
                                (m) =>
                                    m.id.startsWith('optimistic-') &&
                                    m.direction === 'outbound' &&
                                    m.messageText === incoming.messageText
                            );
                            if (optIdx !== -1) {
                                const optId = list[optIdx].id;
                                pendingOptimisticIdsRef.current.delete(optId);
                                const next = [...list];
                                next[optIdx] = incoming;
                                return next;
                            }
                        }
                        return [...list, incoming];
                    };

                    // 会話キャッシュ更新
                    patchConversationCache(incoming.contactId, (entry) => ({
                        ...entry,
                        messages: applyMessagePatch(entry.messages),
                        updatedAt: Date.now(),
                    }));

                    // 表示中スレッドのタイムライン即時更新
                    if (
                        incoming.channelId === selectedChannelIdRef.current &&
                        incoming.contactId === selectedContactIdRef.current
                    ) {
                        setMessages((prev) => applyMessagePatch(prev));
                        scrollToBottom('smooth');
                    }

                    // 送信失敗の outbound メッセージはスレッド最新状態・要対応件数を更新しない
                    if (incoming.direction === 'outbound' && incoming.status === 'failed') {
                        return;
                    }

                    // スレッド一覧・キャッシュの直接パッチ更新
                    const knownThread =
                        threadCacheRef.current
                            .get(incoming.channelId)
                            ?.threads.find((t) => t.id === incoming.contactId) ||
                        (incoming.channelId === selectedChannelIdRef.current
                            ? threadsRef.current.find((t) => t.id === incoming.contactId)
                            : undefined);

                    const isViewingContact =
                        incoming.channelId === selectedChannelIdRef.current &&
                        incoming.contactId === selectedContactIdRef.current;

                    if (knownThread) {
                        const isInbound = incoming.direction === 'inbound';
                        const patchThreadItem = (t: LineChatThreadItem): LineChatThreadItem => {
                            if (t.id !== incoming.contactId) return t;
                            // 既に同じ送信時刻・テキストで楽観更新済みなら重複インクリメントを避ける
                            return {
                                ...t,
                                lastMessageAt: incoming.sentAt,
                                lastMessageText: incoming.messageText,
                                lastMessageDirection: incoming.direction,
                                ...(isInbound
                                    ? {
                                          needsReply: true,
                                          unreadCount: isViewingContact
                                              ? t.unreadCount
                                              : t.unreadCount + 1,
                                      }
                                    : { needsReply: false }),
                            };
                        };

                        patchThreadCache(incoming.channelId, (list) =>
                            sortThreadsByLatest(list.map(patchThreadItem))
                        );

                        if (incoming.channelId === selectedChannelIdRef.current) {
                            setThreads((prev) => sortThreadsByLatest(prev.map(patchThreadItem)));
                            setServerFilteredThreads((prev) =>
                                prev ? sortThreadsByLatest(prev.map(patchThreadItem)) : null
                            );
                        }

                        // チャンネルバッジもペイロード差分で直接更新
                        const nextNeedsReply = isInbound ? true : false;
                        const needsReplyDelta =
                            nextNeedsReply === knownThread.needsReply
                                ? 0
                                : nextNeedsReply
                                    ? 1
                                    : -1;
                        const unreadDelta = isInbound && !isViewingContact ? 1 : 0;
                        if (needsReplyDelta !== 0 || unreadDelta !== 0) {
                            setChannels((prev) =>
                                prev.map((ch) =>
                                    ch.id === incoming.channelId
                                        ? {
                                              ...ch,
                                              needsReplyCount: Math.max(
                                                  0,
                                                  ch.needsReplyCount + needsReplyDelta
                                              ),
                                              unreadCount: Math.max(
                                                  0,
                                                  ch.unreadCount + unreadDelta
                                              ),
                                          }
                                        : ch
                                )
                            );
                        }
                    } else {
                        // 未知コンタクトのメッセージ到着時のみ 800ms デバウンスで軽量再取得
                        scheduleChannelRefresh();
                        if (incoming.channelId === selectedChannelIdRef.current) {
                            scheduleThreadRefresh(incoming.channelId);
                        }
                    }
                }
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'line_contacts' },
                (payload) => {
                    const row = (payload.new || payload.old) as any;
                    if (!row?.channel_id) return;

                    if (payload.eventType === 'INSERT') {
                        const existing = threadCacheRef.current
                            .get(row.channel_id)
                            ?.threads.some((t) => t.id === row.id);
                        if (!existing) {
                            scheduleChannelRefresh();
                            if (row.channel_id === selectedChannelIdRef.current) {
                                scheduleThreadRefresh(row.channel_id);
                            }
                        }
                        return;
                    }

                    if (payload.eventType === 'DELETE') {
                        patchThreadCache(row.channel_id, (list) =>
                            list.filter((t) => t.id !== row.id)
                        );
                        if (row.channel_id === selectedChannelIdRef.current) {
                            setThreads((prev) => prev.filter((t) => t.id !== row.id));
                            setServerFilteredThreads((prev) =>
                                prev ? prev.filter((t) => t.id !== row.id) : null
                            );
                        }
                        scheduleChannelRefresh();
                        return;
                    }

                    // UPDATE: 既存スレッド・カルテ・チャンネル集計を直接パッチ更新
                    const knownThread =
                        threadCacheRef.current
                            .get(row.channel_id)
                            ?.threads.find((t) => t.id === row.id) ||
                        (row.channel_id === selectedChannelIdRef.current
                            ? threadsRef.current.find((t) => t.id === row.id)
                            : undefined);

                    const nextUnread = Math.max(0, Number(row.unread_count ?? 0));
                    const nextNeedsReply = Boolean(row.needs_reply);

                    if (knownThread) {
                        const unreadDelta = nextUnread - knownThread.unreadCount;
                        const needsReplyDelta =
                            nextNeedsReply === knownThread.needsReply
                                ? 0
                                : nextNeedsReply
                                    ? 1
                                    : -1;

                        const patchContact = (t: LineChatThreadItem): LineChatThreadItem => {
                            if (t.id !== row.id) return t;
                            return {
                                ...t,
                                displayName:
                                    t.studentId && t.displayName
                                        ? t.displayName
                                        : row.display_name || t.displayName,
                                followStatus: row.follow_status || t.followStatus,
                                unreadCount: nextUnread,
                                needsReply: nextNeedsReply,
                                customStatus:
                                    row.custom_status !== undefined
                                        ? row.custom_status
                                        : t.customStatus,
                                customNotes:
                                    row.custom_notes !== undefined
                                        ? row.custom_notes
                                        : t.customNotes,
                                lastMessageAt: row.last_message_at ?? t.lastMessageAt,
                                lastMessageText:
                                    row.last_message_text !== undefined
                                        ? row.last_message_text
                                        : t.lastMessageText,
                                lastMessageDirection:
                                    row.last_message_direction ?? t.lastMessageDirection,
                            };
                        };

                        const shouldResort =
                            row.last_message_at &&
                            row.last_message_at !== knownThread.lastMessageAt;

                        patchThreadCache(row.channel_id, (list) => {
                            const updated = list.map(patchContact);
                            return shouldResort ? sortThreadsByLatest(updated) : updated;
                        });
                        if (row.channel_id === selectedChannelIdRef.current) {
                            setThreads((prev) => {
                                const updated = prev.map(patchContact);
                                return shouldResort ? sortThreadsByLatest(updated) : updated;
                            });
                            setServerFilteredThreads((prev) => {
                                if (!prev) return null;
                                const updated = prev.map(patchContact);
                                return shouldResort ? sortThreadsByLatest(updated) : updated;
                            });
                        }

                        if (unreadDelta !== 0 || needsReplyDelta !== 0) {
                            setChannels((prev) =>
                                prev.map((ch) =>
                                    ch.id === row.channel_id
                                        ? {
                                              ...ch,
                                              unreadCount: Math.max(
                                                  0,
                                                  ch.unreadCount + unreadDelta
                                              ),
                                              needsReplyCount: Math.max(
                                                  0,
                                                  ch.needsReplyCount + needsReplyDelta
                                              ),
                                          }
                                        : ch
                                )
                            );
                        }
                    } else if (row.channel_id === selectedChannelIdRef.current) {
                        scheduleThreadRefresh(row.channel_id);
                    }

                    // 選択中コンタクトのカルテも直接更新
                    patchConversationCache(row.id, (entry) => ({
                        ...entry,
                        profile: entry.profile
                            ? {
                                  ...entry.profile,
                                  followStatus: row.follow_status || entry.profile.followStatus,
                                  unreadCount: nextUnread,
                                  needsReply: nextNeedsReply,
                                  customStatus:
                                      row.custom_status !== undefined
                                          ? row.custom_status
                                          : entry.profile.customStatus,
                                  customNotes:
                                      row.custom_notes !== undefined
                                          ? row.custom_notes
                                          : entry.profile.customNotes,
                              }
                            : null,
                    }));
                    if (row.id === selectedContactIdRef.current) {
                        setContactProfile((prev) =>
                            prev && prev.contactId === row.id
                                ? {
                                      ...prev,
                                      followStatus: row.follow_status || prev.followStatus,
                                      unreadCount: nextUnread,
                                      needsReply: nextNeedsReply,
                                      customStatus:
                                          row.custom_status !== undefined
                                              ? row.custom_status
                                              : prev.customStatus,
                                      customNotes:
                                          row.custom_notes !== undefined
                                              ? row.custom_notes
                                              : prev.customNotes,
                                  }
                                : prev
                        );
                    }
                }
            )
            .subscribe((status) => {
                if (status === 'SUBSCRIBED') setRealtimeStatus('connected');
                else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
                    setRealtimeStatus('offline');
                }
            });

        const timersMap = threadRefreshTimersRef.current;
        return () => {
            if (channelRefreshTimerRef.current) {
                clearTimeout(channelRefreshTimerRef.current);
                channelRefreshTimerRef.current = null;
            }
            timersMap.forEach((timer) => clearTimeout(timer));
            timersMap.clear();
            void supabase.removeChannel(sub);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleSelectChannel = useCallback((channelId: string) => {
        if (channelId === selectedChannelIdRef.current) {
            setMobilePane('threads');
            return;
        }
        userChangedChannelRef.current = true;
        userChangedContactRef.current = true;
        setSelectedChannelId(channelId);
        setSelectedContactId(null);
        setServerFilteredThreads(null);
        const cached = threadCacheRef.current.get(channelId);
        setThreads(cached?.threads ?? []);
        setHasMoreServerThreads(cached?.hasMoreServer ?? false);
        setMessages([]);
        setContactProfile(null);
        setComposerText('');
        setMobilePane('threads');
    }, []);

    const handleSelectThread = useCallback((contactId: string) => {
        userChangedContactRef.current = true;
        setSelectedContactId(contactId);
        setMobilePane('chat');
    }, []);

    const handleCloseProfileMobile = useCallback(() => {
        setMobilePane('chat');
    }, []);

    const handleLoadOlder = async () => {
        if (!selectedChannelId || !selectedContactId || messages.length === 0 || isLoadingOlder) {
            return;
        }
        setIsLoadingOlder(true);
        try {
            const oldest = messages[0].sentAt;
            const res = await getLineContactConversationAction({
                channelId: selectedChannelId,
                contactId: selectedContactId,
                limit: 50,
                beforeSentAt: oldest,
            });
            if (res.success && res.messages) {
                setMessages((prev) => {
                    const existingIds = new Set(prev.map((m) => m.id));
                    const older = res.messages!.filter((m) => !existingIds.has(m.id));
                    const next = [...older, ...prev];
                    patchConversationCache(selectedContactId, (entry) => ({
                        ...entry,
                        messages: next,
                        hasMore: Boolean(res.hasMore),
                    }));
                    return next;
                });
                setHasMoreMessages(Boolean(res.hasMore));
            }
        } finally {
            setIsLoadingOlder(false);
        }
    };

    const handleSendSubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!canReply || !selectedChannelId || !selectedContactId) return;
        const text = composerText.trim();
        if (!text) return;

        // 完全な二重連打のみ防止（連続入力・連続送信は許可）
        const nowMs = Date.now();
        if (
            lastSendRef.current &&
            lastSendRef.current.contactId === selectedContactId &&
            lastSendRef.current.text === text &&
            nowMs - lastSendRef.current.at < DUPLICATE_SEND_GUARD_MS
        ) {
            return;
        }
        lastSendRef.current = { text, contactId: selectedContactId, at: nowMs };

        const targetChannelId = selectedChannelId;
        const targetContactId = selectedContactId;
        const optimisticId = createOptimisticMessageId();
        const sentAt = new Date().toISOString();

        const currentThread =
            threadsRef.current.find((t) => t.id === targetContactId) ||
            threadCacheRef.current.get(targetChannelId)?.threads.find((t) => t.id === targetContactId) ||
            null;
        const lineUserId =
            contactProfileRef.current?.lineUserId || currentThread?.lineUserId || '';

        const prevThreadSnapshot = currentThread
            ? {
                  lastMessageAt: currentThread.lastMessageAt,
                  lastMessageText: currentThread.lastMessageText,
                  lastMessageDirection: currentThread.lastMessageDirection,
                  needsReply: currentThread.needsReply,
              }
            : null;
        const prevNeedsReply = Boolean(
            contactProfileRef.current?.contactId === targetContactId
                ? contactProfileRef.current.needsReply
                : currentThread?.needsReply
        );

        const optimisticMessage: LineChatMessageItem = {
            id: optimisticId,
            channelId: targetChannelId,
            contactId: targetContactId,
            lineUserId,
            lineMessageId: null,
            direction: 'outbound',
            senderType: 'admin',
            senderLabel: initialActor.fullName || '事務局',
            messageType: 'text',
            messageText: text,
            rawPayload: { optimistic: true },
            status: 'sent',
            isRead: true,
            sentAt,
        };

        // 1. Optimistic UI 即時反映（タイムライン末尾挿入・入力クリア・スレッド先頭更新）
        pendingOptimisticIdsRef.current.add(optimisticId);
        setComposerText('');
        setMessages((prev) => [...prev, optimisticMessage]);
        patchConversationCache(targetContactId, (entry) => ({
            ...entry,
            messages: [...entry.messages, optimisticMessage],
            profile: entry.profile ? { ...entry.profile, needsReply: false } : null,
            updatedAt: nowMs,
        }));
        if (contactProfileRef.current?.contactId === targetContactId) {
            setContactProfile((prev) =>
                prev && prev.contactId === targetContactId ? { ...prev, needsReply: false } : prev
            );
        }

        const applyOptimisticThread = (t: LineChatThreadItem): LineChatThreadItem =>
            t.id === targetContactId
                ? {
                      ...t,
                      lastMessageAt: sentAt,
                      lastMessageText: text,
                      lastMessageDirection: 'outbound',
                      needsReply: false,
                  }
                : t;
        setThreads((prev) => sortThreadsByLatest(prev.map(applyOptimisticThread)));
        setServerFilteredThreads((prev) =>
            prev ? sortThreadsByLatest(prev.map(applyOptimisticThread)) : null
        );
        patchThreadCache(targetChannelId, (list) =>
            sortThreadsByLatest(list.map(applyOptimisticThread))
        );
        if (prevNeedsReply) {
            setChannels((prev) =>
                prev.map((ch) =>
                    ch.id === targetChannelId
                        ? { ...ch, needsReplyCount: Math.max(0, ch.needsReplyCount - 1) }
                        : ch
                )
            );
        }
        scrollToBottom('smooth');

        // 2. 失敗時ロールバック共通処理（API エラー / 通信例外の両方で使用）
        const rollbackOptimistic = () => {
            pendingOptimisticIdsRef.current.delete(optimisticId);
            patchConversationCache(targetContactId, (entry) => ({
                ...entry,
                messages: entry.messages.filter((m) => m.id !== optimisticId),
                profile:
                    entry.profile && prevNeedsReply
                        ? { ...entry.profile, needsReply: true }
                        : entry.profile,
            }));
            if (selectedContactIdRef.current === targetContactId) {
                setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
                if (prevNeedsReply) {
                    setContactProfile((prev) =>
                        prev && prev.contactId === targetContactId
                            ? { ...prev, needsReply: true }
                            : prev
                    );
                }
                setComposerText((prev) => (prev.trim() ? prev : text));
            }
            if (prevThreadSnapshot) {
                const rollbackThread = (t: LineChatThreadItem): LineChatThreadItem =>
                    t.id === targetContactId && t.lastMessageAt === sentAt
                        ? { ...t, ...prevThreadSnapshot }
                        : t;
                patchThreadCache(targetChannelId, (list) =>
                    sortThreadsByLatest(list.map(rollbackThread))
                );
                if (selectedChannelIdRef.current === targetChannelId) {
                    setThreads((prev) => sortThreadsByLatest(prev.map(rollbackThread)));
                    setServerFilteredThreads((prev) =>
                        prev ? sortThreadsByLatest(prev.map(rollbackThread)) : null
                    );
                }
            }
            if (prevNeedsReply) {
                setChannels((prev) =>
                    prev.map((ch) =>
                        ch.id === targetChannelId
                            ? { ...ch, needsReplyCount: ch.needsReplyCount + 1 }
                            : ch
                    )
                );
            }
        };

        // 3. 連絡先ごとの送信直列化チェーンで順序保証しつつ非同期実行
        const prevChain = sendChainByContactRef.current.get(targetContactId) || Promise.resolve();
        const currentTask = prevChain
            .catch(() => {})
            .then(async () => {
                try {
                    const res = await sendOfficialLineChatReplyAction({
                        channelId: targetChannelId,
                        contactId: targetContactId,
                        rawMessage: text,
                    });

                    if (res.success) {
                        pendingOptimisticIdsRef.current.delete(optimisticId);
                        const confirmed = res.message;
                        if (confirmed) {
                            const reconcileMessages = (
                                list: LineChatMessageItem[]
                            ): LineChatMessageItem[] => {
                                const alreadyHasConfirmed = list.some((m) => m.id === confirmed.id);
                                if (alreadyHasConfirmed) {
                                    // Realtime で既に届いていれば仮メッセージのみ除去（重複排除）
                                    return list.filter((m) => m.id !== optimisticId);
                                }
                                const idx = list.findIndex((m) => m.id === optimisticId);
                                if (idx !== -1) {
                                    const next = [...list];
                                    next[idx] = confirmed;
                                    return next;
                                }
                                return [...list, confirmed];
                            };

                            patchConversationCache(targetContactId, (entry) => ({
                                ...entry,
                                messages: reconcileMessages(entry.messages),
                                updatedAt: Date.now(),
                            }));
                            if (selectedContactIdRef.current === targetContactId) {
                                setMessages((prev) => reconcileMessages(prev));
                            }

                            const confirmedTs = Date.parse(confirmed.sentAt);
                            const reconcileThread = (t: LineChatThreadItem): LineChatThreadItem => {
                                if (t.id !== targetContactId) return t;
                                const isSameOrNewer =
                                    t.lastMessageAt === sentAt ||
                                    !t.lastMessageAt ||
                                    (Number.isFinite(confirmedTs) &&
                                        confirmedTs >= Date.parse(t.lastMessageAt));
                                if (!isSameOrNewer) return t;
                                return {
                                    ...t,
                                    lastMessageAt: confirmed.sentAt,
                                    lastMessageText: confirmed.messageText,
                                    lastMessageDirection: 'outbound',
                                    needsReply: false,
                                };
                            };
                            patchThreadCache(targetChannelId, (list) =>
                                sortThreadsByLatest(list.map(reconcileThread))
                            );
                            if (selectedChannelIdRef.current === targetChannelId) {
                                setThreads((prev) => sortThreadsByLatest(prev.map(reconcileThread)));
                                setServerFilteredThreads((prev) =>
                                    prev ? sortThreadsByLatest(prev.map(reconcileThread)) : null
                                );
                            }
                        } else {
                            // 確定オブジェクト未返却時のフォールバック（軽く会話のみ同期）
                            if (selectedContactIdRef.current === targetContactId) {
                                void fetchConversation(targetChannelId, targetContactId, {
                                    silent: true,
                                });
                            }
                        }
                        return;
                    }

                    rollbackOptimistic();
                    toast.error(res.error || '送信に失敗しました');
                } catch {
                    rollbackOptimistic();
                    toast.error('通信エラーにより送信に失敗しました');
                }
            })
            .finally(() => {
                if (sendChainByContactRef.current.get(targetContactId) === currentTask) {
                    sendChainByContactRef.current.delete(targetContactId);
                }
            });

        sendChainByContactRef.current.set(targetContactId, currentTask);
    };

    const handleToggleNeedsReply = async () => {
        if (!initialActor.isAdmin || !selectedChannelId || !selectedContactId || !contactProfile) {
            return;
        }
        const targetChannelId = selectedChannelId;
        const targetContactId = selectedContactId;
        const knownThread =
            threadsRef.current.find((t) => t.id === targetContactId) ||
            threadCacheRef.current
                .get(targetChannelId)
                ?.threads.find((t) => t.id === targetContactId);
        const prevNeedsReply = knownThread?.needsReply ?? contactProfile.needsReply;
        const prevUnread = Math.max(0, knownThread?.unreadCount ?? contactProfile.unreadCount);
        const nextVal = !prevNeedsReply;
        const nextUnread = nextVal ? prevUnread : 0;

        // 楽観更新を適用する共通ヘルパー（Realtime 先着時の二重増減を防止）
        const applyState = (needsReply: boolean, unreadCount: number) => {
            const currentThread =
                threadCacheRef.current
                    .get(targetChannelId)
                    ?.threads.find((t) => t.id === targetContactId) ||
                (targetChannelId === selectedChannelIdRef.current
                    ? threadsRef.current.find((t) => t.id === targetContactId)
                    : undefined);
            const curNeedsReply = currentThread?.needsReply ?? prevNeedsReply;
            const curUnread = Math.max(0, currentThread?.unreadCount ?? prevUnread);
            const needsReplyDelta =
                curNeedsReply === needsReply ? 0 : needsReply ? 1 : -1;
            const unreadDelta = unreadCount - curUnread;

            if (selectedContactIdRef.current === targetContactId) {
                setContactProfile((prev) =>
                    prev && prev.contactId === targetContactId
                        ? { ...prev, needsReply, unreadCount }
                        : prev
                );
            }
            patchConversationCache(targetContactId, (entry) => ({
                ...entry,
                profile: entry.profile
                    ? { ...entry.profile, needsReply, unreadCount }
                    : null,
            }));
            const applyToggle = (t: LineChatThreadItem): LineChatThreadItem =>
                t.id === targetContactId ? { ...t, needsReply, unreadCount } : t;
            patchThreadCache(targetChannelId, (list) => list.map(applyToggle));
            if (selectedChannelIdRef.current === targetChannelId) {
                setThreads((prev) => prev.map(applyToggle));
                setServerFilteredThreads((prev) => (prev ? prev.map(applyToggle) : null));
            }
            if (needsReplyDelta !== 0 || unreadDelta !== 0) {
                setChannels((prev) =>
                    prev.map((ch) =>
                        ch.id === targetChannelId
                            ? {
                                  ...ch,
                                  needsReplyCount: Math.max(
                                      0,
                                      ch.needsReplyCount + needsReplyDelta
                                  ),
                                  unreadCount: Math.max(0, ch.unreadCount + unreadDelta),
                              }
                            : ch
                    )
                );
            }
        };

        // 1. 通信前に楽観更新（threadsRef / threadCacheRef も即時反映して Realtime 競合を防止）
        applyState(nextVal, nextUnread);

        // 2. Server Action 実行（失敗時のみ現在値との差分で安全ロールバック）
        try {
            const res = await toggleNormalizedContactNeedsReplyAction({
                channelId: targetChannelId,
                contactId: targetContactId,
                needsReply: nextVal,
            });
            if (res.success) {
                toast.success(nextVal ? '要対応に設定しました' : '対応済みにしました');
            } else {
                applyState(prevNeedsReply, prevUnread);
                toast.error(res.error || '更新に失敗しました');
            }
        } catch {
            applyState(prevNeedsReply, prevUnread);
            toast.error('通信エラーにより更新に失敗しました');
        }
    };

    const handleMarkRead = () => {
        if (!initialActor.isAdmin || !selectedChannelId || !selectedContactId) return;
        markContactReadOptimistic(selectedChannelId, selectedContactId, {
            force: true,
            showToast: true,
        });
    };

    const handleSaveProfile = useCallback(
        async (payload: {
            status?: string;
            notes?: string;
            customDisplayName?: string;
            stopStepDelivery?: boolean;
        }) => {
            const channelId = selectedChannelIdRef.current;
            const contactId = selectedContactIdRef.current;
            if (!channelId || !contactId) return;
            setIsSavingProfile(true);
            try {
                const res = await updateNormalizedContactProfileAction({
                    channelId,
                    contactId,
                    ...payload,
                });
                if (res.success) {
                    toast.success('カルテを保存しました');
                    await Promise.all([
                        fetchConversation(channelId, contactId, { silent: true }),
                        fetchThreads(channelId, { silent: true }),
                    ]);
                } else {
                    toast.error(res.error || '保存に失敗しました');
                }
            } finally {
                setIsSavingProfile(false);
            }
        },
        [fetchConversation, fetchThreads]
    );

    const handleUpdateTag = useCallback(
        async (tagName: string, action: 'add' | 'remove') => {
            const channelId = selectedChannelIdRef.current;
            const contactId = selectedContactIdRef.current;
            if (!channelId || !contactId) return;
            setIsUpdatingTag(true);
            try {
                const res = await updateNormalizedContactTagAction({
                    channelId,
                    contactId,
                    tagName,
                    action,
                });
                if (res.success && res.tags) {
                    const nextTags = res.tags;
                    setContactProfile((prev) =>
                        prev && prev.contactId === contactId ? { ...prev, tags: nextTags } : prev
                    );
                    patchConversationCache(contactId, (entry) => ({
                        ...entry,
                        profile: entry.profile ? { ...entry.profile, tags: nextTags } : null,
                    }));
                    const applyTags = (t: LineChatThreadItem): LineChatThreadItem =>
                        t.id === contactId ? { ...t, tags: nextTags } : t;
                    setThreads((prev) => prev.map(applyTags));
                    setServerFilteredThreads((prev) => (prev ? prev.map(applyTags) : null));
                    patchThreadCache(channelId, (list) => list.map(applyTags));
                    toast.success(action === 'add' ? 'タグを追加しました' : 'タグを削除しました');
                } else {
                    toast.error(res.error || 'タグ更新に失敗しました');
                }
            } finally {
                setIsUpdatingTag(false);
            }
        },
        [patchConversationCache, patchThreadCache]
    );

    return (
        <div
            style={
                {
                    '--line-channel-width': `${paneLayout.channelBarWidth}px`,
                    '--line-thread-width': `${paneLayout.threadPaneWidth}px`,
                    '--line-profile-width': `${paneLayout.profilePaneWidth}px`,
                } as React.CSSProperties
            }
            className="flex h-dvh w-full overflow-hidden bg-slate-50"
        >
            {/* ==============================================================
                1. 左端: アカウント（チャンネル）切替バー（展開 / アイコンのみ / 非表示 + 幅調整）
               ============================================================== */}
            <aside
                className={`${
                    mobilePane === 'channels'
                        ? 'flex w-full'
                        : channelBarMode === 'hidden'
                          ? 'hidden'
                          : channelBarMode === 'mini'
                            ? 'hidden md:flex md:w-16'
                            : 'hidden md:flex md:w-[var(--line-channel-width,240px)]'
                } relative flex-col bg-slate-900 text-slate-100 shrink-0 h-full overflow-hidden ${
                    isPaneResizing ? 'transition-none' : 'transition-[width] duration-200 ease-out'
                }`}
            >
                {channelBarMode === 'expanded' && (
                    <ResizablePaneHandle
                        side="left"
                        width={paneLayout.channelBarWidth}
                        min={LINE_PANE_LIMITS.channelBar.min}
                        max={LINE_PANE_LIMITS.channelBar.max}
                        defaultWidth={LINE_PANE_LIMITS.channelBar.defaultWidth}
                        label="チャンネルバーの幅を調整"
                        onResize={(w) => updatePaneLayout({ channelBarWidth: w })}
                        onResizeStateChange={setIsPaneResizing}
                    />
                )}
                <div
                    className={`border-b border-slate-800 py-3 shrink-0 ${
                        channelBarMode === 'mini' && mobilePane !== 'channels' ? 'px-2' : 'px-3.5'
                    }`}
                >
                    <div
                        className={`flex items-center gap-2 ${
                            channelBarMode === 'mini' && mobilePane !== 'channels'
                                ? 'flex-col justify-center'
                                : 'justify-between'
                        }`}
                    >
                        <div className="flex items-center gap-2 min-w-0">
                            <span
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#06C755] text-white font-bold text-xs shrink-0"
                                title="LINE チャット"
                            >
                                SP
                            </span>
                            {(channelBarMode !== 'mini' || mobilePane === 'channels') && (
                                <div className="min-w-0">
                                    <h1 className="text-sm font-bold leading-tight truncate">
                                        LINE チャット
                                    </h1>
                                    <p className="text-[10px] text-slate-400 truncate">
                                        {initialActor.isAdmin ? '事務局モード' : 'コーチ閲覧モード'}
                                    </p>
                                </div>
                            )}
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                            {(channelBarMode !== 'mini' || mobilePane === 'channels') && (
                                <button
                                    type="button"
                                    onClick={() => void refreshChannels()}
                                    aria-label="チャンネル一覧を更新"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white shrink-0"
                                >
                                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() =>
                                    updatePaneLayout({
                                        channelBarMode:
                                            channelBarMode === 'mini' ? 'expanded' : 'mini',
                                    })
                                }
                                title={
                                    channelBarMode === 'mini'
                                        ? 'チャンネルバーを展開'
                                        : 'チャンネルバーをアイコン表示にする'
                                }
                                aria-label={
                                    channelBarMode === 'mini'
                                        ? 'チャンネルバーを展開'
                                        : 'チャンネルバーをアイコン表示にする'
                                }
                                className="hidden md:inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white shrink-0"
                            >
                                {channelBarMode === 'mini' ? (
                                    <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                    <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                            </button>
                        </div>
                    </div>
                </div>

                <div
                    className={`flex-1 overflow-y-auto py-3 space-y-4 ${
                        channelBarMode === 'mini' && mobilePane !== 'channels' ? 'px-1.5' : 'px-2.5'
                    }`}
                    style={{ scrollbarWidth: 'thin', scrollbarColor: '#475569 transparent' }}
                >
                    {/* 上段: 事務局公式LINE */}
                    {officialChannels.length > 0 && (
                        <div className="space-y-1.5">
                            {(channelBarMode !== 'mini' || mobilePane === 'channels') && (
                                <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                                    事務局公式（返信可）
                                </p>
                            )}
                            {officialChannels.map((ch) => {
                                const active = ch.id === selectedChannelId;
                                const isMini = channelBarMode === 'mini' && mobilePane !== 'channels';
                                return (
                                    <button
                                        key={ch.id}
                                        type="button"
                                        onClick={() => handleSelectChannel(ch.id)}
                                        title={`${ch.displayName}（返信可 / 未読 ${ch.unreadCount}件）`}
                                        className={`w-full rounded-xl text-left transition-colors relative ${
                                            isMini ? 'flex items-center justify-center p-2.5' : 'px-2.5 py-2.5'
                                        } ${
                                            active
                                                ? 'bg-emerald-600/25 text-white ring-1 ring-emerald-500/50'
                                                : 'text-slate-200 hover:bg-slate-800'
                                        }`}
                                    >
                                        {isMini ? (
                                            <>
                                                <ShieldCheck
                                                    className="h-4 w-4 text-emerald-400 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                {ch.unreadCount > 0 && (
                                                    <span className="absolute -top-0.5 -right-0.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                                                        {ch.unreadCount}
                                                    </span>
                                                )}
                                            </>
                                        ) : (
                                            <>
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                                        <ShieldCheck
                                                            className="h-4 w-4 text-emerald-400 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span className="text-xs font-bold truncate">
                                                            {ch.displayName}
                                                        </span>
                                                    </div>
                                                    {ch.unreadCount > 0 && (
                                                        <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white shrink-0">
                                                            {ch.unreadCount}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="mt-1 flex items-center justify-between gap-2 pl-6 text-[10px] text-slate-400">
                                                    <span className="inline-flex items-center gap-1 text-emerald-300 whitespace-nowrap">
                                                        返信可
                                                    </span>
                                                    <span className="whitespace-nowrap">
                                                        要対応 {ch.needsReplyCount} / {ch.contactCount}件
                                                    </span>
                                                </div>
                                            </>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {/* 下段: コーチLINEボット一覧（監視専用） */}
                    <div className="space-y-1.5">
                        {channelBarMode !== 'mini' || mobilePane === 'channels' ? (
                            <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                コーチLINE（監視専用）
                            </p>
                        ) : (
                            <div className="border-t border-slate-800 mx-1" />
                        )}
                        {(channelBarMode !== 'mini' || mobilePane === 'channels') &&
                        (coachChannels.length > 4 || channelSearch) ? (
                            <div className="px-1 pb-1">
                                <label htmlFor="line-chat-channel-search" className="sr-only">
                                    コーチチャンネルを検索
                                </label>
                                <input
                                    id="line-chat-channel-search"
                                    type="search"
                                    value={channelSearch}
                                    onChange={(e) => setChannelSearch(e.target.value)}
                                    placeholder="コーチ名で絞り込み..."
                                    className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-slate-500 focus:outline-none"
                                />
                            </div>
                        ) : null}

                        {coachChannels.length === 0 ? (
                            (channelBarMode !== 'mini' || mobilePane === 'channels') && (
                                <p className="px-2 text-[11px] text-slate-500">
                                    対象のコーチチャンネルはありません
                                </p>
                            )
                        ) : (
                            coachChannels.map((ch) => {
                                const active = ch.id === selectedChannelId;
                                const isMini = channelBarMode === 'mini' && mobilePane !== 'channels';
                                return (
                                    <button
                                        key={ch.id}
                                        type="button"
                                        onClick={() => handleSelectChannel(ch.id)}
                                        title={`${ch.displayName}（監視専用 / 未読 ${ch.unreadCount}件）`}
                                        className={`w-full rounded-lg text-left transition-colors relative ${
                                            isMini ? 'flex items-center justify-center p-2' : 'px-2.5 py-2'
                                        } ${
                                            active
                                                ? 'bg-slate-700/80 text-white ring-1 ring-slate-500'
                                                : 'text-slate-300 hover:bg-slate-800'
                                        }`}
                                    >
                                        {isMini ? (
                                            <>
                                                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-700 text-[10px] font-bold text-slate-100">
                                                    {ch.displayName.slice(0, 1)}
                                                </span>
                                                {ch.unreadCount > 0 && (
                                                    <span className="absolute -top-0.5 -right-0.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-slate-500 px-1 text-[9px] font-bold text-white">
                                                        {ch.unreadCount}
                                                    </span>
                                                )}
                                            </>
                                        ) : (
                                            <>
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                                        <Eye
                                                            className="h-3.5 w-3.5 text-slate-400 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span className="text-xs font-medium truncate">
                                                            {ch.displayName}
                                                        </span>
                                                    </div>
                                                    {ch.unreadCount > 0 && (
                                                        <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-slate-600 px-1.5 py-0.5 text-[10px] font-bold text-white shrink-0">
                                                            {ch.unreadCount}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="mt-0.5 flex items-center justify-between gap-2 pl-5.5 text-[10px] text-slate-500">
                                                    <span className="whitespace-nowrap">監視専用</span>
                                                    <span className="whitespace-nowrap">{ch.contactCount}件</span>
                                                </div>
                                            </>
                                        )}
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* フッター */}
                <div className="border-t border-slate-800 px-3 py-2.5 space-y-2 shrink-0">
                    <div
                        className={`flex items-center gap-1.5 text-[10px] text-slate-400 ${
                            channelBarMode === 'mini' && mobilePane !== 'channels' ? 'justify-center' : ''
                        }`}
                        title={
                            realtimeStatus === 'connected'
                                ? 'リアルタイム接続中'
                                : realtimeStatus === 'connecting'
                                  ? '接続中...'
                                  : 'オフライン（手動更新可）'
                        }
                    >
                        <span
                            className={`h-2 w-2 rounded-full shrink-0 ${
                                realtimeStatus === 'connected'
                                    ? 'bg-emerald-400'
                                    : realtimeStatus === 'connecting'
                                        ? 'bg-amber-400'
                                        : 'bg-slate-500'
                            }`}
                        />
                        {(channelBarMode !== 'mini' || mobilePane === 'channels') && (
                            <span className="truncate">
                                {realtimeStatus === 'connected'
                                    ? 'リアルタイム接続中'
                                    : realtimeStatus === 'connecting'
                                        ? '接続中...'
                                        : 'オフライン（手動更新可）'}
                            </span>
                        )}
                    </div>
                    <LineChatPwaInstallButton
                        variant="sidebar"
                        mini={channelBarMode === 'mini' && mobilePane !== 'channels'}
                    />
                    <a
                        href={initialActor.isAdmin ? '/admin/line-marketing' : '/coach/report'}
                        title={initialActor.isAdmin ? 'CRM管理画面へ戻る' : 'コーチ画面へ戻る'}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                    >
                        <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {(channelBarMode !== 'mini' || mobilePane === 'channels') && (
                            <span>{initialActor.isAdmin ? 'CRM管理画面へ戻る' : 'コーチ画面へ戻る'}</span>
                        )}
                    </a>
                </div>
            </aside>

            {/* ==============================================================
                2. 左中: スレッド一覧ペイン（開閉・幅リサイズ対応）
               ============================================================== */}
            <section
                className={`${
                    mobilePane === 'threads'
                        ? 'flex w-full'
                        : showThreadPane
                          ? 'hidden md:flex md:w-[var(--line-thread-width,304px)]'
                          : 'hidden'
                } relative flex-col border-r border-slate-200 bg-white shrink-0 h-full overflow-hidden ${
                    isPaneResizing ? 'transition-none' : 'transition-[width] duration-200 ease-out'
                }`}
            >
                {showThreadPane && (
                    <ResizablePaneHandle
                        side="left"
                        width={paneLayout.threadPaneWidth}
                        min={LINE_PANE_LIMITS.threadPane.min}
                        max={LINE_PANE_LIMITS.threadPane.max}
                        defaultWidth={LINE_PANE_LIMITS.threadPane.defaultWidth}
                        label="トーク一覧パネルの幅を調整"
                        onResize={(w) => updatePaneLayout({ threadPaneWidth: w })}
                        onResizeStateChange={setIsPaneResizing}
                    />
                )}
                <div className="border-b border-slate-200 p-3 space-y-2.5 shrink-0">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                            <button
                                type="button"
                                onClick={() => setMobilePane('channels')}
                                aria-label="チャンネル一覧に戻る"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 shrink-0 md:hidden"
                            >
                                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <div className="min-w-0 flex-1">
                                <h2 className="text-xs font-bold text-slate-900 truncate">
                                    {selectedChannel?.displayName || 'チャンネル未選択'}
                                </h2>
                                {selectedChannel && (
                                    <span
                                        className={`mt-0.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                                            selectedChannel.replyEnabled
                                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                                        }`}
                                    >
                                        {selectedChannel.replyEnabled ? (
                                            <>
                                                <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                                                <span>事務局・返信可</span>
                                            </>
                                        ) : (
                                            <>
                                                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                                <span>監視専用（送信不可）</span>
                                            </>
                                        )}
                                    </span>
                                )}
                            </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                            <LineChatPwaInstallButton variant="compact" />
                            {selectedChannelId && (
                                <button
                                    type="button"
                                    onClick={() => void fetchThreads(selectedChannelId)}
                                    aria-label="スレッド一覧を更新"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 shrink-0"
                                >
                                    <RefreshCw
                                        className={`h-3.5 w-3.5 ${isLoadingThreads ? 'animate-spin' : ''}`}
                                        aria-hidden="true"
                                    />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* 検索 */}
                    <div className="relative">
                        <Search
                            className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                        />
                        <label htmlFor="line-chat-thread-search" className="sr-only">
                            顧客名またはメッセージ本文を検索
                        </label>
                        <input
                            id="line-chat-thread-search"
                            type="search"
                            value={threadSearch}
                            onChange={(e) => setThreadSearch(e.target.value)}
                            placeholder="名前・本文を検索..."
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-2 text-xs text-slate-800 focus:border-[#06C755] focus:bg-white focus:outline-none"
                        />
                    </div>

                    {/* フィルタピル（横1行スクロール） */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                        {(
                            [
                                { key: 'all', label: 'すべて' },
                                { key: 'needs_reply', label: '要対応' },
                                { key: 'unread', label: '未読' },
                            ] as const
                        ).map((tab) => {
                            const active = threadFilter === tab.key;
                            return (
                                <button
                                    key={tab.key}
                                    type="button"
                                    onClick={() => setThreadFilter(tab.key)}
                                    className={`rounded-full px-3 py-1 text-[11px] font-semibold border whitespace-nowrap shrink-0 transition-colors ${
                                        active
                                            ? 'bg-slate-900 text-white border-slate-900'
                                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* スレッドリスト */}
                <div
                    className="flex-1 overflow-y-auto divide-y divide-slate-100"
                    style={{ scrollbarWidth: 'thin', scrollbarColor: '#94a3b8 transparent' }}
                >
                    {isLoadingThreads && visibleThreads.length === 0 ? (
                        <div className="flex items-center justify-center p-8 text-slate-500">
                            <Loader2 className="h-4 w-4 animate-spin mr-2 shrink-0" aria-hidden="true" />
                            <span className="text-xs">読み込み中...</span>
                        </div>
                    ) : visibleThreads.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-400">
                            該当するトークはありません
                        </div>
                    ) : (
                        visibleThreads.map((thread) => (
                            <ThreadRow
                                key={thread.id}
                                thread={thread}
                                active={thread.id === selectedContactId}
                                onSelect={handleSelectThread}
                            />
                        ))
                    )}
                </div>
            </section>

            {/* ==============================================================
                3. 中央: チャットタイムライン＆コンポーザー
               ============================================================== */}
            <main
                className={`${
                    mobilePane === 'chat' ? 'flex w-full' : 'hidden md:flex'
                } min-w-0 flex-1 flex-col bg-slate-100 h-full overflow-hidden`}
            >
                {!selectedContactId || !selectedChannel ? (
                    <div className="flex h-full flex-col items-center justify-center p-6 text-center text-slate-400">
                        <MessageSquare className="h-10 w-10 mb-3 opacity-40" aria-hidden="true" />
                        <p className="text-sm font-semibold text-slate-600">
                            スレッドを選択してください
                        </p>
                        <p className="text-xs mt-1">
                            左のチャンネル切替バーで事務局公式LINEとコーチLINE（監視専用）を切り替えられます
                        </p>
                    </div>
                ) : (
                    <>
                        {/* ヘッダー */}
                        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:px-4 py-2.5 shrink-0">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                                <button
                                    type="button"
                                    onClick={() => setMobilePane('threads')}
                                    aria-label="スレッド一覧に戻る"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 shrink-0 md:hidden"
                                >
                                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                                </button>
                                {(channelBarMode === 'hidden' || !showThreadPane) && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            updatePaneLayout({
                                                channelBarMode:
                                                    channelBarMode === 'hidden'
                                                        ? 'expanded'
                                                        : channelBarMode,
                                                showThreadPane: true,
                                            })
                                        }
                                        title="左パネルを表示"
                                        aria-label="左パネルを表示"
                                        className="hidden md:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 shrink-0"
                                    >
                                        <PanelLeft className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                )}
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <h2 className="text-sm font-bold text-slate-900 truncate">
                                            {selectedThread?.displayName ||
                                                contactProfile?.displayName ||
                                                'LINEユーザー'}
                                        </h2>
                                        <span
                                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                                                selectedChannel.replyEnabled
                                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                                            }`}
                                        >
                                            {selectedChannel.replyEnabled
                                                ? '事務局公式'
                                                : '監視専用'}
                                        </span>
                                    </div>
                                    <p className="text-[10px] text-slate-500 truncate">
                                        {selectedChannel.displayName}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                                {initialActor.isAdmin && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={handleToggleNeedsReply}
                                            className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap ${
                                                contactProfile?.needsReply
                                                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                            }`}
                                        >
                                            <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                            <span>{contactProfile?.needsReply ? '要対応中' : '要対応'}</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleMarkRead}
                                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                                        >
                                            <CheckCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                            <span className="hidden sm:inline">既読</span>
                                        </button>
                                    </>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setMobilePane('profile')}
                                    aria-label="顧客カルテを表示"
                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 lg:hidden whitespace-nowrap"
                                >
                                    <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    <span>カルテ</span>
                                </button>
                                <ChatPaneSettingsPopover
                                    channelBarMode={channelBarMode}
                                    channelBarWidth={paneLayout.channelBarWidth}
                                    onChannelBarModeChange={(mode) => updatePaneLayout({ channelBarMode: mode })}
                                    onChannelBarWidthChange={(w) => updatePaneLayout({ channelBarWidth: w })}
                                    showThreadPane={showThreadPane}
                                    threadPaneWidth={paneLayout.threadPaneWidth}
                                    onShowThreadPaneChange={(show) => updatePaneLayout({ showThreadPane: show })}
                                    onThreadPaneWidthChange={(w) => updatePaneLayout({ threadPaneWidth: w })}
                                    showProfilePane={paneLayout.showProfilePane}
                                    profilePaneWidth={paneLayout.profilePaneWidth}
                                    onShowProfilePaneChange={(show) => updatePaneLayout({ showProfilePane: show })}
                                    onProfilePaneWidthChange={(w) => updatePaneLayout({ profilePaneWidth: w })}
                                    autoCollapseProfileOnNarrow={paneLayout.autoCollapseProfileOnNarrow}
                                    onAutoCollapseProfileOnNarrowChange={(enabled) =>
                                        updatePaneLayout({ autoCollapseProfileOnNarrow: enabled })
                                    }
                                    onResetLayout={resetPaneLayout}
                                />
                                <button
                                    type="button"
                                    onClick={() =>
                                        updatePaneLayout({ showProfilePane: !paneLayout.showProfilePane })
                                    }
                                    aria-label="顧客カルテの表示切替"
                                    title={showRightPane ? '顧客カルテを収納' : '顧客カルテを表示'}
                                    className="hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 shrink-0"
                                >
                                    {showRightPane ? (
                                        <PanelRightClose className="h-4 w-4" aria-hidden="true" />
                                    ) : (
                                        <PanelRightOpen className="h-4 w-4" aria-hidden="true" />
                                    )}
                                </button>
                            </div>
                        </header>

                        {/* タイムライン */}
                        <div
                            role="log"
                            aria-live="polite"
                            aria-label="チャット履歴"
                            className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-3"
                            style={{ scrollbarWidth: 'thin', scrollbarColor: '#94a3b8 transparent' }}
                        >
                            {hasMoreMessages && (
                                <div className="flex justify-center pb-2">
                                    <button
                                        type="button"
                                        disabled={isLoadingOlder}
                                        onClick={handleLoadOlder}
                                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                    >
                                        {isLoadingOlder && (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                                        )}
                                        <span>過去のメッセージを読み込む</span>
                                    </button>
                                </div>
                            )}

                            {isLoadingMessages ? (
                                <div className="flex items-center justify-center py-12 text-slate-500">
                                    <Loader2 className="h-5 w-5 animate-spin mr-2 shrink-0" aria-hidden="true" />
                                    <span className="text-xs">会話履歴を読み込み中...</span>
                                </div>
                            ) : messages.length === 0 ? (
                                <div className="py-12 text-center text-xs text-slate-400">
                                    メッセージ履歴はまだありません
                                </div>
                            ) : (
                                messages.map((msg, idx) => {
                                    const prev = idx > 0 ? messages[idx - 1] : null;
                                    const curDate = formatDateHeader(msg.sentAt);
                                    const prevDate = prev ? formatDateHeader(prev.sentAt) : '';
                                    const showDate = curDate !== prevDate;
                                    return (
                                        <MessageBubbleRow
                                            key={msg.id}
                                            msg={msg}
                                            showDate={showDate}
                                            dateLabel={curDate}
                                        />
                                    );
                                })
                            )}
                            <div ref={timelineEndRef} />
                        </div>

                        {/* コンポーザー（チャンネル権限で完全分離） */}
                        {canReply ? (
                            <div className="border-t border-slate-200 bg-white px-3 sm:px-4 py-2.5 space-y-2 shrink-0">
                                {/* AI返信案自動作成バー（事務局公式LINEのみ） */}
                                {selectedThread && (
                                    <AiReplyAssistantBar
                                        lineUserId={selectedThread.lineUserId}
                                        customerName={
                                            contactProfile?.student?.fullName ||
                                            selectedThread.displayName ||
                                            'お客様'
                                        }
                                        status={
                                            contactProfile?.customStatus ||
                                            contactProfile?.student?.status ||
                                            selectedThread.studentStatus
                                        }
                                        area={contactProfile?.lead?.area || null}
                                        coachName={contactProfile?.student?.coachName || null}
                                        planName={contactProfile?.student?.planName || null}
                                        tags={contactProfile?.tags || selectedThread.tags}
                                        notes={
                                            contactProfile?.customNotes ??
                                            contactProfile?.student?.notes ??
                                            selectedThread.customNotes
                                        }
                                        needsReply={
                                            contactProfile?.needsReply ?? selectedThread.needsReply
                                        }
                                        recentMessages={recentMessagesForAi}
                                        onApplyDraft={(text) => setComposerText(text)}
                                        hasComposerText={composerText.trim().length > 0}
                                    />
                                )}
                                {/* クイック返信テンプレート */}
                                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                                    {QUICK_TEMPLATES.map((tpl) => (
                                        <button
                                            key={tpl.id}
                                            type="button"
                                            onClick={() => setComposerText(tpl.text)}
                                            className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                                        >
                                            {tpl.label}
                                        </button>
                                    ))}
                                </div>

                                <form
                                    ref={composerFormRef}
                                    onSubmit={handleSendSubmit}
                                    className="flex items-end gap-2"
                                >
                                    <label htmlFor="line-chat-composer" className="sr-only">
                                        返信メッセージ
                                    </label>
                                    <textarea
                                        id="line-chat-composer"
                                        value={composerText}
                                        onChange={(e) => setComposerText(e.target.value)}
                                        onKeyDown={(event) => {
                                            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                                                event.preventDefault();
                                                composerFormRef.current?.requestSubmit();
                                                return;
                                            }
                                            if (event.key === 'Enter' && !event.shiftKey) {
                                                event.preventDefault();
                                                // IME変換確定Enterでの誤送信を防止（Safari対策で keyCode === 229 も併用）
                                                if (
                                                    event.nativeEvent.isComposing ||
                                                    event.keyCode === 229
                                                ) {
                                                    return;
                                                }
                                                composerFormRef.current?.requestSubmit();
                                            }
                                        }}
                                        placeholder="メッセージを入力（Enter送信 / Shift+Enter改行）"
                                        style={{ fieldSizing: 'content' } as React.CSSProperties}
                                        className="min-w-0 flex-1 w-full min-h-[44px] max-h-[160px] resize-none rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-[#06C755] focus:bg-white focus:outline-none"
                                    />
                                    <button
                                        type="submit"
                                        disabled={!composerText.trim()}
                                        className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#06C755] px-4 text-xs sm:text-sm font-bold text-white hover:bg-[#05b34c] disabled:opacity-40 whitespace-nowrap shrink-0"
                                    >
                                        <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
                                        <span>送信</span>
                                    </button>
                                </form>
                            </div>
                        ) : (
                            <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 shrink-0">
                                <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600">
                                    <Lock className="h-4 w-4 text-slate-500 mt-0.5 shrink-0" aria-hidden="true" />
                                    <div className="min-w-0">
                                        <p className="font-bold text-slate-800">
                                            閲覧・監視専用チャンネル（送信不可）
                                        </p>
                                        <p className="mt-0.5 leading-relaxed">
                                            コーチ用LINEボットからの送信はロックされています。返信は事務局公式LINEまたは担当コーチのLINE公式アカウントから行ってください。
                                        </p>
                                    </div>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </main>

            {/* ==============================================================
                4. 右端: CRM生徒カルテペイン（開閉・幅リサイズ対応）
               ============================================================== */}
            {(showRightPane || mobilePane === 'profile') && (
                <aside
                    className={`${
                        mobilePane === 'profile'
                            ? 'flex w-full'
                            : showRightPane
                                ? 'hidden lg:flex lg:w-[var(--line-profile-width,320px)]'
                                : 'hidden'
                    } relative flex-col shrink-0 h-full overflow-hidden ${
                        isPaneResizing ? 'transition-none' : 'transition-[width] duration-200 ease-out'
                    }`}
                >
                    {showRightPane && (
                        <ResizablePaneHandle
                            side="right"
                            width={paneLayout.profilePaneWidth}
                            min={LINE_PANE_LIMITS.profilePane.min}
                            max={LINE_PANE_LIMITS.profilePane.max}
                            defaultWidth={LINE_PANE_LIMITS.profilePane.defaultWidth}
                            label="顧客カルテパネルの幅を調整"
                            onResize={(w) => updatePaneLayout({ profilePaneWidth: w })}
                            onResizeStateChange={setIsPaneResizing}
                        />
                    )}
                    <LineChatProfilePane
                        profile={contactProfile}
                        isLoading={isLoadingMessages && !contactProfile}
                        isAdmin={initialActor.isAdmin}
                        isOfficialChannel={isOfficialChannel}
                        isSavingProfile={isSavingProfile}
                        isUpdatingTag={isUpdatingTag}
                        onSaveProfile={handleSaveProfile}
                        onUpdateTag={handleUpdateTag}
                        onCloseMobile={
                            mobilePane === 'profile' ? handleCloseProfileMobile : undefined
                        }
                    />
                </aside>
            )}
        </div>
    );
}
