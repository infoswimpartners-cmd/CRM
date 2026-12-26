/**
 * LINE 自動返信ルール & AI自動生成機能 型定義
 */

export type LineAutoReplyMatchType = 'contains' | 'exact' | 'regex';

/** キーワード自動返信ルール */
export interface LineAutoReplyRule {
    id: string;
    name: string;
    description: string;
    isActive: boolean;
    matchType: LineAutoReplyMatchType;
    keywords: string[];
    excludeKeywords: string[];
    replyText: string;
    assignTag?: string | null;
    stopStepDelivery?: boolean;
    priority: number;
    cooldownMinutes: number;
    hitCount: number;
    lastTriggeredAt?: string | null;
    createdByAi?: boolean;
    aiPrompt?: string | null;
    createdAt: string;
    updatedAt: string;
}

/** 自動返信グローバル設定 */
export interface LineAutoReplyGlobalSettings {
    /** キーワード自動返信（自動送信）の全体マスタースイッチ（初期値 false で安全運用） */
    enabled: boolean;
    /** 受信時にAI返信下書きを裏側で事前自動作成しておく（自動送信はしない・初期値 true） */
    autoDraftOnInbound: boolean;
    /** 同一ユーザー×同一ルールへの既定クールダウン（分） */
    defaultCooldownMinutes: number;
    /** 静穏時間（指定時間帯は自動返信をスキップ） */
    quietHoursEnabled: boolean;
    quietHoursStart: string; // "HH:mm"
    quietHoursEnd: string;   // "HH:mm"
}

export const DEFAULT_AUTO_REPLY_SETTINGS: LineAutoReplyGlobalSettings = {
    enabled: false,
    autoDraftOnInbound: true,
    defaultCooldownMinutes: 60,
    quietHoursEnabled: false,
    quietHoursStart: '22:00',
    quietHoursEnd: '08:00',
};

/** 受信時に事前自動作成して保存する返信下書き */
export type SavedLineReplyDraftStatus = 'ready' | 'sending' | 'approved' | 'dismissed';

export interface SavedLineReplyDraft {
    draftId: string;
    lineUserId: string;
    customerName?: string | null;
    draftText: string;
    summary: string;
    triggerMessageText: string;
    triggerMessageId?: string | null;
    wasAiGenerated: boolean;
    modelUsed?: string;
    createdAt: string;
    updatedAt: string;
    status: SavedLineReplyDraftStatus;
    approvedAt?: string | null;
    sentMessageId?: string | null;
}

export interface LineAutoReplyConfigPayload {
    settings: LineAutoReplyGlobalSettings;
    rules: LineAutoReplyRule[];
}

/** 個別チャット AI返信ドラフト生成の方針 */
export type AiChatReplyIntent =
    | 'auto'
    | 'warm_consult'
    | 'schedule_guide'
    | 'trial_invite'
    | 'enroll_followup'
    | 'custom';

/** AI返信案生成結果 */
export interface AiChatReplyDraftResult {
    success: boolean;
    draftText: string;
    summary?: string;
    suggestedIntent?: AiChatReplyIntent;
    wasAiGenerated: boolean;
    modelUsed?: string;
    fallbackReason?: string;
    error?: string;
}

/** 自動返信マッチング・シミュレーション結果 */
export interface AutoReplySimulationResult {
    matched: boolean;
    rule: LineAutoReplyRule | null;
    matchedKeyword: string | null;
    renderedReply: string | null;
    skippedReason?: 'global_disabled' | 'quiet_hours' | 'no_match' | null;
}

/** AIによる自動返信ルールドラフト */
export interface AiGeneratedAutoReplyRuleDraft {
    name: string;
    description: string;
    matchType: LineAutoReplyMatchType;
    keywords: string[];
    excludeKeywords: string[];
    replyText: string;
    assignTag: string | null;
    priority: number;
    cooldownMinutes: number;
    wasAiGenerated: boolean;
    modelUsed?: string;
    fallbackReason?: string;
}
