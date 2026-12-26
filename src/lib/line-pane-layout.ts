/**
 * サイドパネル・チャットペインの幅調整／展開設定の共通ヘルパー
 *
 * 管理画面ポータルサイドバー、専用LINEチャット（/line-chat）、
 * および管理画面個別トーク（/admin/line-marketing）で共通利用します。
 */

export const PORTAL_SIDEBAR_MIN_WIDTH = 200;
export const PORTAL_SIDEBAR_MAX_WIDTH = 380;
export const PORTAL_SIDEBAR_DEFAULT_WIDTH = 256;
export const MEMBER_SIDEBAR_DEFAULT_WIDTH = 288;

export const PORTAL_SIDEBAR_PRESETS = [
    { id: 'compact', label: '狭い', width: 220 },
    { id: 'standard', label: '標準', width: 256 },
    { id: 'wide', label: '広い', width: 320 },
] as const;

export const MEMBER_SIDEBAR_PRESETS = [
    { id: 'compact', label: '狭い', width: 240 },
    { id: 'standard', label: '標準', width: 288 },
    { id: 'wide', label: '広い', width: 340 },
] as const;

/** チャンネル切替バーの表示モード */
export type LineChatChannelBarMode = 'expanded' | 'mini' | 'hidden';

/** ペイン幅の制約定義 */
export const LINE_PANE_LIMITS = {
    channelBar: { min: 180, max: 340, defaultWidth: 240 },
    threadPane: { min: 220, max: 440, defaultWidth: 304 },
    individualThreadPane: { min: 220, max: 440, defaultWidth: 300 },
    profilePane: { min: 240, max: 460, defaultWidth: 320 },
} as const;

export const CHAT_PANE_WIDTH_PRESETS = {
    channelBar: [
        { id: 'compact', label: '狭い', width: 200 },
        { id: 'standard', label: '標準', width: 240 },
        { id: 'wide', label: '広い', width: 300 },
    ],
    threadPane: [
        { id: 'compact', label: '狭い', width: 248 },
        { id: 'standard', label: '標準', width: 304 },
        { id: 'wide', label: '広い', width: 380 },
    ],
    profilePane: [
        { id: 'compact', label: '狭い', width: 268 },
        { id: 'standard', label: '標準', width: 320 },
        { id: 'wide', label: '広い', width: 400 },
    ],
} as const;

/** 専用LINEチャット（/line-chat）のレイアウト設定 */
export interface LineChatWorkspaceLayout {
    channelBarMode: LineChatChannelBarMode;
    channelBarWidth: number;
    showThreadPane: boolean;
    threadPaneWidth: number;
    showProfilePane: boolean;
    profilePaneWidth: number;
    autoCollapseProfileOnNarrow: boolean;
}

export const DEFAULT_LINE_CHAT_WORKSPACE_LAYOUT: LineChatWorkspaceLayout = {
    channelBarMode: 'expanded',
    channelBarWidth: LINE_PANE_LIMITS.channelBar.defaultWidth,
    showThreadPane: true,
    threadPaneWidth: LINE_PANE_LIMITS.threadPane.defaultWidth,
    showProfilePane: true,
    profilePaneWidth: LINE_PANE_LIMITS.profilePane.defaultWidth,
    autoCollapseProfileOnNarrow: false,
};

/** 管理画面 個別トークタブ（/admin/line-marketing）のレイアウト設定 */
export interface IndividualChatLayout {
    showThreadPane: boolean;
    threadPaneWidth: number;
    showProfilePane: boolean;
    profilePaneWidth: number;
    autoCollapseProfileOnNarrow: boolean;
}

export const DEFAULT_INDIVIDUAL_CHAT_LAYOUT: IndividualChatLayout = {
    showThreadPane: true,
    threadPaneWidth: LINE_PANE_LIMITS.individualThreadPane.defaultWidth,
    showProfilePane: true,
    profilePaneWidth: LINE_PANE_LIMITS.profilePane.defaultWidth,
    autoCollapseProfileOnNarrow: false,
};

export const LINE_CHAT_WORKSPACE_LAYOUT_STORAGE_KEY = 'sp_line_chat_workspace_layout';
export const INDIVIDUAL_CHAT_LAYOUT_STORAGE_KEY = 'sp_admin_line_individual_chat_layout';
export const LINE_MARKETING_KPI_COLLAPSED_STORAGE_KEY = 'sp_line_marketing_kpi_collapsed';
export const AI_REPLY_AUTO_SUGGEST_STORAGE_KEY = 'sp_line_ai_reply_auto_suggest';

/**
 * 任意の数値を [min, max] の整数ピクセル値にクランプする
 */
export function clampPaneWidth(
    value: unknown,
    min: number,
    max: number,
    fallback: number
): number {
    const num = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(num)) {
        return Math.min(max, Math.max(min, Math.round(fallback)));
    }
    return Math.min(max, Math.max(min, Math.round(num)));
}

/**
 * ポータル共通サイドバー幅を安全範囲にクランプする
 */
export function clampPortalSidebarWidth(
    width: unknown,
    fallback: number = PORTAL_SIDEBAR_DEFAULT_WIDTH
): number {
    return clampPaneWidth(
        width,
        PORTAL_SIDEBAR_MIN_WIDTH,
        PORTAL_SIDEBAR_MAX_WIDTH,
        fallback
    );
}

/**
 * 専用LINEチャットレイアウト設定のサニタイズ（localStorage破損・旧スキーマ対策）
 */
export function sanitizeLineChatWorkspaceLayout(
    raw: unknown
): LineChatWorkspaceLayout {
    if (!raw || typeof raw !== 'object') {
        return { ...DEFAULT_LINE_CHAT_WORKSPACE_LAYOUT };
    }
    const obj = raw as Record<string, unknown>;
    const mode = obj.channelBarMode;
    const channelBarMode: LineChatChannelBarMode =
        mode === 'expanded' || mode === 'mini' || mode === 'hidden'
            ? mode
            : DEFAULT_LINE_CHAT_WORKSPACE_LAYOUT.channelBarMode;

    return {
        channelBarMode,
        channelBarWidth: clampPaneWidth(
            obj.channelBarWidth,
            LINE_PANE_LIMITS.channelBar.min,
            LINE_PANE_LIMITS.channelBar.max,
            LINE_PANE_LIMITS.channelBar.defaultWidth
        ),
        showThreadPane:
            typeof obj.showThreadPane === 'boolean'
                ? obj.showThreadPane
                : DEFAULT_LINE_CHAT_WORKSPACE_LAYOUT.showThreadPane,
        threadPaneWidth: clampPaneWidth(
            obj.threadPaneWidth,
            LINE_PANE_LIMITS.threadPane.min,
            LINE_PANE_LIMITS.threadPane.max,
            LINE_PANE_LIMITS.threadPane.defaultWidth
        ),
        showProfilePane:
            typeof obj.showProfilePane === 'boolean'
                ? obj.showProfilePane
                : DEFAULT_LINE_CHAT_WORKSPACE_LAYOUT.showProfilePane,
        profilePaneWidth: clampPaneWidth(
            obj.profilePaneWidth,
            LINE_PANE_LIMITS.profilePane.min,
            LINE_PANE_LIMITS.profilePane.max,
            LINE_PANE_LIMITS.profilePane.defaultWidth
        ),
        autoCollapseProfileOnNarrow:
            typeof obj.autoCollapseProfileOnNarrow === 'boolean'
                ? obj.autoCollapseProfileOnNarrow
                : DEFAULT_LINE_CHAT_WORKSPACE_LAYOUT.autoCollapseProfileOnNarrow,
    };
}

/**
 * 管理画面 個別トークレイアウト設定のサニタイズ
 */
export function sanitizeIndividualChatLayout(
    raw: unknown
): IndividualChatLayout {
    if (!raw || typeof raw !== 'object') {
        return { ...DEFAULT_INDIVIDUAL_CHAT_LAYOUT };
    }
    const obj = raw as Record<string, unknown>;

    return {
        showThreadPane:
            typeof obj.showThreadPane === 'boolean'
                ? obj.showThreadPane
                : DEFAULT_INDIVIDUAL_CHAT_LAYOUT.showThreadPane,
        threadPaneWidth: clampPaneWidth(
            obj.threadPaneWidth,
            LINE_PANE_LIMITS.individualThreadPane.min,
            LINE_PANE_LIMITS.individualThreadPane.max,
            LINE_PANE_LIMITS.individualThreadPane.defaultWidth
        ),
        showProfilePane:
            typeof obj.showProfilePane === 'boolean'
                ? obj.showProfilePane
                : DEFAULT_INDIVIDUAL_CHAT_LAYOUT.showProfilePane,
        profilePaneWidth: clampPaneWidth(
            obj.profilePaneWidth,
            LINE_PANE_LIMITS.profilePane.min,
            LINE_PANE_LIMITS.profilePane.max,
            LINE_PANE_LIMITS.profilePane.defaultWidth
        ),
        autoCollapseProfileOnNarrow:
            typeof obj.autoCollapseProfileOnNarrow === 'boolean'
                ? obj.autoCollapseProfileOnNarrow
                : DEFAULT_INDIVIDUAL_CHAT_LAYOUT.autoCollapseProfileOnNarrow,
    };
}
