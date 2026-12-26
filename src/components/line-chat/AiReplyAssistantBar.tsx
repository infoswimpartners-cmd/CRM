'use client';

/**
 * 個別トーク・専用LINEチャット共通 AI返信案アシスタントバー
 *
 * - 直近会話履歴と顧客カルテから自然なLINE返信下書きを自動作成
 * - 人が必ず確認・編集してから送信する安全設計（AIラベル明示）
 * - 「要対応スレッドで自動作成」トグルは localStorage に永続化
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    Check,
    Loader2,
    RefreshCw,
    Sparkles,
    Wand2,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    dismissSavedLineReplyDraftAction,
    generateAiChatReplyDraftAction,
    getSavedLineReplyDraftAction,
} from '@/actions/line-auto-reply';
import type { ChatDraftMessageContext } from '@/lib/line-auto-reply-ai';
import { AI_REPLY_AUTO_SUGGEST_STORAGE_KEY } from '@/lib/line-pane-layout';
import type {
    AiChatReplyDraftResult,
    AiChatReplyIntent,
    SavedLineReplyDraft,
} from '@/types/line-auto-reply';
import { cn } from '@/lib/utils';

const INTENT_OPTIONS: Array<{ id: AiChatReplyIntent; label: string }> = [
    { id: 'auto', label: 'おまかせ' },
    { id: 'warm_consult', label: 'プール・悩み相談' },
    { id: 'schedule_guide', label: '日程確認' },
    { id: 'trial_invite', label: '体験案内' },
    { id: 'enroll_followup', label: '継続プラン' },
];

interface AiReplyAssistantBarProps {
    lineUserId: string;
    customerName: string;
    status?: string | null;
    area?: string | null;
    coachName?: string | null;
    planName?: string | null;
    tags?: string[];
    notes?: string | null;
    needsReply?: boolean;
    recentMessages: ChatDraftMessageContext[];
    /** 選択された返信案を入力欄へ反映 */
    onApplyDraft: (text: string) => void;
    /** 現在の入力欄にすでに文字があるかどうか（自動提案の重複上書き防止） */
    hasComposerText?: boolean;
}

export function AiReplyAssistantBar({
    lineUserId,
    customerName,
    status,
    area,
    coachName,
    planName,
    tags,
    notes,
    needsReply = false,
    recentMessages,
    onApplyDraft,
    hasComposerText = false,
}: AiReplyAssistantBarProps) {
    const [selectedIntent, setSelectedIntent] = useState<AiChatReplyIntent>('auto');
    const [customInstruction, setCustomInstruction] = useState('');
    const [showInstructionInput, setShowInstructionInput] = useState(false);
    const [isGenerating, setIsGenerating] = useState(false);
    const [draft, setDraft] = useState<AiChatReplyDraftResult | null>(null);
    const [savedDraftMeta, setSavedDraftMeta] = useState<SavedLineReplyDraft | null>(null);
    const [isLoadedSavedDraft, setIsLoadedSavedDraft] = useState(false);
    const [autoSuggestEnabled, setAutoSuggestEnabled] = useState(false);
    const [autoSuggestHydrated, setAutoSuggestHydrated] = useState(false);

    // 同じスレッドで自動提案を連発しないための管理
    const autoSuggestedForUserRef = useRef<Set<string>>(new Set());
    const lastInboundKeyRef = useRef<string>('');
    const currentLineUserIdRef = useRef(lineUserId);
    currentLineUserIdRef.current = lineUserId;

    const formatDraftTime = (iso?: string) => {
        if (!iso) return '';
        try {
            return new Date(iso).toLocaleTimeString('ja-JP', {
                timeZone: 'Asia/Tokyo',
                hour: '2-digit',
                minute: '2-digit',
            });
        } catch {
            return '';
        }
    };

    const loadSavedDraft = useCallback(async (targetUserId: string) => {
        if (!targetUserId) return null;
        try {
            const res = await getSavedLineReplyDraftAction(targetUserId);
            if (currentLineUserIdRef.current !== targetUserId) return null;
            if (res.success && res.draft) {
                setSavedDraftMeta(res.draft);
                setDraft({
                    success: true,
                    draftText: res.draft.draftText,
                    summary: res.draft.summary,
                    suggestedIntent: 'auto',
                    wasAiGenerated: res.draft.wasAiGenerated,
                    modelUsed: res.draft.modelUsed,
                });
                return res.draft;
            }
            return null;
        } catch {
            return null;
        } finally {
            if (currentLineUserIdRef.current === targetUserId) {
                setIsLoadedSavedDraft(true);
            }
        }
    }, []);

    useEffect(() => {
        try {
            const raw = window.localStorage.getItem(AI_REPLY_AUTO_SUGGEST_STORAGE_KEY);
            if (raw === 'true') setAutoSuggestEnabled(true);
        } catch {
            // ignore
        } finally {
            setAutoSuggestHydrated(true);
        }
    }, []);

    const handleToggleAutoSuggest = (next: boolean) => {
        setAutoSuggestEnabled(next);
        try {
            window.localStorage.setItem(AI_REPLY_AUTO_SUGGEST_STORAGE_KEY, String(next));
        } catch {
            // ignore
        }
        toast.info(
            next
                ? '要対応スレッドを開いた時にAI返信案を自動作成します'
                : 'AI返信案の自動作成をオフにしました'
        );
    };

    // 顧客切替時は下書き表示をクリアして、受信時に事前自動作成された保存済み下書きを即時復元
    useEffect(() => {
        setDraft(null);
        setSavedDraftMeta(null);
        setIsLoadedSavedDraft(false);
        lastInboundKeyRef.current = '';
        if (!lineUserId) return;
        void loadSavedDraft(lineUserId);
    }, [lineUserId, loadSavedDraft]);

    // チャットを開いたまま新しい顧客メッセージが届いた場合、3.5秒後に保存済み下書きを1回だけ再確認
    const latestInboundKey = (() => {
        const lastInbound = [...recentMessages]
            .reverse()
            .find((m) => m.direction === 'inbound');
        return lastInbound ? `${lastInbound.sentAt || ''}:${lastInbound.text}` : '';
    })();

    useEffect(() => {
        if (!lineUserId || !latestInboundKey) return;
        if (!lastInboundKeyRef.current) {
            lastInboundKeyRef.current = latestInboundKey;
            return;
        }
        if (lastInboundKeyRef.current === latestInboundKey) return;
        lastInboundKeyRef.current = latestInboundKey;

        const timer = setTimeout(() => {
            if (currentLineUserIdRef.current === lineUserId) {
                void loadSavedDraft(lineUserId);
            }
        }, 3500);
        return () => clearTimeout(timer);
    }, [lineUserId, latestInboundKey, loadSavedDraft]);

    const handleGenerate = useCallback(
        async (overrideIntent?: AiChatReplyIntent, silentAuto = false) => {
            if (!lineUserId || isGenerating) return;
            setIsGenerating(true);
            try {
                const res = await generateAiChatReplyDraftAction({
                    lineUserId,
                    intent: overrideIntent || selectedIntent,
                    customInstruction: customInstruction.trim() || undefined,
                    recentMessages: recentMessages.slice(-12),
                    customerName,
                    status,
                    area,
                    coachName,
                    planName,
                    tags,
                    notes,
                });
                if (res.success && res.draftText) {
                    setSavedDraftMeta(null);
                    setDraft(res);
                    if (!silentAuto) {
                        toast.success(
                            res.wasAiGenerated
                                ? 'AI返信案を作成しました。内容を確認してから送信してください。'
                                : '標準テンプレートから返信案を作成しました。内容を確認してから送信してください。'
                        );
                    }
                } else if (!silentAuto) {
                    toast.error(res.error || 'AI返信案の作成に失敗しました');
                }
            } catch {
                if (!silentAuto) {
                    toast.error('AI返信案の生成中に通信エラーが発生しました');
                }
            } finally {
                setIsGenerating(false);
            }
        },
        [
            lineUserId,
            isGenerating,
            selectedIntent,
            customInstruction,
            recentMessages,
            customerName,
            status,
            area,
            coachName,
            planName,
            tags,
            notes,
        ]
    );

    // 要対応スレッド選択時の自動ドラフト作成（事前作成済み下書きが無い場合のみ1回だけ）
    useEffect(() => {
        if (!autoSuggestHydrated || !autoSuggestEnabled || !isLoadedSavedDraft) return;
        if (!lineUserId || !needsReply || hasComposerText || draft) return;
        if (autoSuggestedForUserRef.current.has(lineUserId)) return;
        if (recentMessages.length === 0) return;

        autoSuggestedForUserRef.current.add(lineUserId);
        void handleGenerate('auto', true);
    }, [
        autoSuggestHydrated,
        autoSuggestEnabled,
        isLoadedSavedDraft,
        lineUserId,
        needsReply,
        hasComposerText,
        draft,
        recentMessages.length,
        handleGenerate,
    ]);

    const handleDismissDraft = useCallback(() => {
        const hadSaved = Boolean(savedDraftMeta);
        setDraft(null);
        setSavedDraftMeta(null);
        if (hadSaved && lineUserId) {
            void dismissSavedLineReplyDraftAction(lineUserId);
        }
    }, [savedDraftMeta, lineUserId]);

    return (
        <div className="space-y-2">
            {/* コントロールバー（スマホは横1行スクロール） */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                    type="button"
                    onClick={() => void handleGenerate()}
                    disabled={isGenerating || !lineUserId}
                    className="inline-flex min-h-[36px] sm:min-h-[28px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 px-3 py-1 text-xs sm:text-[11px] font-bold text-white shadow-2xs hover:from-violet-700 hover:to-indigo-700 disabled:opacity-50 whitespace-nowrap shrink-0 transition-all"
                >
                    {isGenerating ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                    ) : (
                        <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{isGenerating ? '作成中...' : 'AI返信案を作成'}</span>
                </button>

                {INTENT_OPTIONS.map((opt) => (
                    <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                            setSelectedIntent(opt.id);
                            if (draft) {
                                void handleGenerate(opt.id);
                            }
                        }}
                        className={cn(
                            'min-h-[34px] sm:min-h-[26px] rounded-full border px-2.5 py-0.5 text-[11px] sm:text-[10px] font-medium whitespace-nowrap shrink-0 transition-colors',
                            selectedIntent === opt.id
                                ? 'bg-violet-50 border-violet-300 text-violet-700'
                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        )}
                    >
                        {opt.label}
                    </button>
                ))}

                <button
                    type="button"
                    onClick={() => setShowInstructionInput((prev) => !prev)}
                    className={cn(
                        'inline-flex min-h-[34px] sm:min-h-[26px] items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] sm:text-[10px] font-medium whitespace-nowrap shrink-0 transition-colors',
                        showInstructionInput || customInstruction.trim()
                            ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                            : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                    )}
                >
                    <Wand2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>指示</span>
                </button>

                <button
                    type="button"
                    role="switch"
                    aria-checked={autoSuggestEnabled}
                    onClick={() => handleToggleAutoSuggest(!autoSuggestEnabled)}
                    className={cn(
                        'ml-auto inline-flex min-h-[34px] sm:min-h-[26px] items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] sm:text-[10px] font-semibold whitespace-nowrap shrink-0 transition-colors',
                        autoSuggestEnabled
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                            : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                    )}
                    title="要対応スレッドを開いたときに自動でAI返信案を作成します"
                >
                    <span>自動提案: {autoSuggestEnabled ? 'ON' : 'OFF'}</span>
                </button>
            </div>

            {/* 任意指示入力欄 */}
            {showInstructionInput && (
                <div className="flex items-center gap-1.5">
                    <input
                        type="text"
                        value={customInstruction}
                        onChange={(e) => setCustomInstruction(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                e.preventDefault();
                                void handleGenerate('custom');
                            }
                        }}
                        placeholder="例: 今週末の土曜午前を提案、キッズ向けで優しく、など..."
                        className="min-w-0 flex-1 rounded-lg border border-violet-200 bg-violet-50/40 px-2.5 py-1.5 text-base sm:text-xs text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:bg-white focus:outline-none"
                    />
                    <button
                        type="button"
                        onClick={() => void handleGenerate('custom')}
                        disabled={isGenerating}
                        className="inline-flex min-h-[38px] sm:h-8 items-center justify-center rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                        反映生成
                    </button>
                </div>
            )}

            {/* 生成された下書きプレビューカード（AIラベル明示） */}
            {draft && (
                <div className="rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50/80 via-white to-indigo-50/60 p-3 shadow-2xs space-y-2 animate-in fade-in">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <span
                                className={cn(
                                    'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap',
                                    savedDraftMeta
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-violet-100 text-violet-800'
                                )}
                            >
                                <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                                {savedDraftMeta
                                    ? `受信時に自動作成済み${formatDraftTime(savedDraftMeta.createdAt) ? ` (${formatDraftTime(savedDraftMeta.createdAt)})` : ''}`
                                    : draft.wasAiGenerated
                                      ? 'AI作成の下書き'
                                      : '定型テンプレート案'}
                            </span>
                            {draft.summary && (
                                <span className="text-[11px] font-medium text-slate-600 truncate">
                                    {draft.summary}
                                </span>
                            )}
                            <span className="text-[10px] text-slate-400 whitespace-nowrap">
                                （確認後に送信）
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={handleDismissDraft}
                            aria-label="AI返信案を閉じる"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
                        >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                    </div>

                    <div className="max-h-36 overflow-y-auto rounded-lg border border-violet-100 bg-white px-3 py-2 text-xs text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                        {draft.draftText}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-1.5">
                        <button
                            type="button"
                            onClick={() => void handleGenerate()}
                            disabled={isGenerating}
                            className="inline-flex min-h-[40px] sm:h-8 items-center justify-center gap-1.5 rounded-lg border border-violet-200 bg-white px-3 text-xs font-semibold text-violet-700 hover:bg-violet-50 disabled:opacity-50 whitespace-nowrap"
                        >
                            <RefreshCw
                                className={cn('h-3.5 w-3.5 shrink-0', isGenerating && 'animate-spin')}
                                aria-hidden="true"
                            />
                            <span>作り直す</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                onApplyDraft(draft.draftText);
                                setDraft(null);
                                toast.success('入力欄に返信案を反映しました');
                            }}
                            className="inline-flex min-h-[40px] sm:h-8 items-center justify-center gap-1.5 rounded-lg bg-[#06C755] px-3.5 text-xs font-bold text-white hover:bg-[#05b34c] whitespace-nowrap"
                        >
                            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>入力欄に反映</span>
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
