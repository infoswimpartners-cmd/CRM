export const OFFICIAL_LINE_BOT_BASIC_ID = '@607ekntf';
export const OFFICIAL_LINE_BOT_USER_ID = 'U97d99b9c221da2a8232e81e79f1b1bd9';

export type LineStatusCategory = 'trial' | 'trial_done' | 'member' | 'withdrawn';

export const LINE_STATUS_CATEGORY_LABELS: Record<LineStatusCategory, string> = {
    trial: '体験',
    trial_done: '体験済',
    member: '会員',
    withdrawn: '退会',
};

export type LineDisplayNameTaskStatus = 'pending' | 'completed' | 'failed';

export const LINE_DISPLAY_NAME_TASK_STATUS_LABELS: Record<LineDisplayNameTaskStatus, string> = {
    pending: '未処理',
    completed: '完了',
    failed: '失敗',
};

export type LineDisplayNameTriggerReason =
    | 'name_confirmed'
    | 'status_changed'
    | 'coach_changed'
    | 'manual';

export const LINE_DISPLAY_NAME_TRIGGER_LABELS: Record<LineDisplayNameTriggerReason, string> = {
    name_confirmed: '氏名確認',
    status_changed: 'ステータス変更',
    coach_changed: '担当コーチ変更',
    manual: '手動生成',
};

export interface LineDisplayNameTaskRecord {
    id: string;
    student_id: string | null;
    lead_id: string | null;
    line_user_id: string;
    target_name: string;
    target_display_name: string;
    status_category: LineStatusCategory | null;
    trigger_reason: LineDisplayNameTriggerReason;
    status: LineDisplayNameTaskStatus;
    error_message: string | null;
    created_at: string;
    updated_at: string;
    processed_at: string | null;
    processed_by: string | null;
    // UI表示用の拡張フィールド
    student_number?: string | null;
    current_student_status?: string | null;
}

export const STUDENT_STATUS_CATEGORY_MAP: Record<string, LineStatusCategory> = {
    applied: 'trial',
    trial_pending: 'trial',
    trial_billed: 'trial',
    trial_confirmed: 'trial',
    trial_scheduled: 'trial',
    trial_done: 'trial_done',
    active: 'member',
    resting: 'member',
    withdrawn: 'withdrawn',
};

export const LEAD_STATUS_CATEGORY_MAP: Record<string, LineStatusCategory> = {
    '新規': 'trial',
    '連絡中': 'trial',
    '調整中': 'trial',
    '募集開始': 'trial',
    '体験確定': 'trial',
    '体験予約済': 'trial',
    '成約（入会）': 'member',
};

const PLACEHOLDER_NAMES = new Set([
    '未入力',
    '公式line友だち',
    'line友だち',
    '公式lineユーザー',
    'lineユーザー',
    '新規lineユーザー',
    '公式line受講生',
    'お客様',
    'webhook parseerror',
    'webhook validationerror',
    '-',
    '—',
    '―',
    '不明',
]);

const UNCONFIRMED_STUDENT_STATUSES = new Set(['friend_only']);
const LINE_USER_ID_REGEX = /^U[0-9a-fA-F]{32}$/;

/**
 * students.status を 4区分（体験 / 体験済 / 会員 / 退会）にマッピング
 * 対象外（friend_only, inquiry, inquired 等）は null を返す
 */
export function mapStudentStatusToCategory(status?: string | null): LineStatusCategory | null {
    const clean = (status || '').trim();
    if (!clean) return null;
    return STUDENT_STATUS_CATEGORY_MAP[clean] || null;
}

/**
 * leads.status を 4区分（体験 / 体験済 / 会員 / 退会）にマッピング
 * 対象外（手動完了, キャンセル, 失注, ヒアリング中 等）は null を返す
 */
export function mapLeadStatusToCategory(status?: string | null): LineStatusCategory | null {
    const clean = (status || '').trim();
    if (!clean) return null;
    return LEAD_STATUS_CATEGORY_MAP[clean] || null;
}

/**
 * 本部アカウント（@607ekntf）の有効な LINE User ID か検証する
 * - `U` + 32桁16進数形式のみ許可
 * - ボット自身のIDやコーチ個別ボットID（line_bot_configs.bot_id）は明示的に除外
 */
export function isValidOfficialLineUserId(
    lineUserId?: string | null,
    coachBotIds?: ReadonlySet<string>
): boolean {
    const clean = (lineUserId || '').trim();
    if (!clean) return false;
    if (!LINE_USER_ID_REGEX.test(clean)) return false;
    if (clean.toLowerCase() === OFFICIAL_LINE_BOT_USER_ID.toLowerCase()) return false;
    if (coachBotIds && coachBotIds.has(clean)) return false;
    return true;
}

/**
 * CRM上で本名（確認済み氏名）が揃っているかを判定する
 * - 友だち追加時の仮称やフォーム未入力プレースホルダを除外
 * - friend_only 状態は LINE表示名由来の仮名のため除外（明示確認フラグがある場合のみ許可）
 */
export function isConfirmedCustomerName(
    name?: string | null,
    rawStatus?: string | null,
    options?: { allowFriendOnly?: boolean }
): boolean {
    const cleanName = (name || '').trim();
    if (!cleanName) return false;
    if (PLACEHOLDER_NAMES.has(cleanName.toLowerCase())) return false;

    const cleanStatus = (rawStatus || '').trim();
    if (!options?.allowFriendOnly && UNCONFIRMED_STUDENT_STATUSES.has(cleanStatus)) {
        return false;
    }
    return true;
}

/**
 * 担当コーチ氏名から苗字を抽出する
 * - 前後空白除去 → 末尾敬称・肩書き（コーチ/先生/担当/様/さん）除去 → 空白分割の先頭要素
 * - 未設定または空文字時は「未定」
 */
export function extractCoachSurname(coachFullName?: string | null): string {
    const cleaned = (coachFullName || '')
        .trim()
        .replace(/[\s\u3000]+(コーチ|先生|担当|様|さん)$/u, '')
        .replace(/(コーチ|先生|担当)$/u, '')
        .trim();

    if (!cleaned) return '未定';

    const tokens = cleaned.split(/[\s\u3000]+/).filter(Boolean);
    return tokens[0] || '未定';
}

/**
 * 公式LINE友だち表示名（`【ステータス】氏名：担当コーチ苗字` / `【ステータス】氏名：未定`）を組み立てる
 * - statusCategory が null / 未指定の場合はプレフィックスなしで組み立てる
 */
export function buildLineDisplayName(
    customerName: string,
    coachFullName?: string | null,
    statusCategory?: LineStatusCategory | null
): string {
    const cleanCustomerName = (customerName || '').trim();
    const coachSurname = extractCoachSurname(coachFullName);
    const statusLabel = statusCategory ? LINE_STATUS_CATEGORY_LABELS[statusCategory] : null;
    const prefix = statusLabel ? `【${statusLabel}】` : '';
    return `${prefix}${cleanCustomerName}：${coachSurname}`;
}

export interface DisplayNameSyncSnapshot {
    name?: string | null;
    lineUserId?: string | null;
    status?: string | null;
    coachId?: string | null;
    coachName?: string | null;
    source: 'student' | 'lead';
}

export interface EvaluateDisplayNameSyncInput {
    prev: DisplayNameSyncSnapshot | null;
    next: DisplayNameSyncSnapshot;
    explicitNameConfirmed?: boolean;
    coachBotIds?: ReadonlySet<string>;
}

export interface EvaluateDisplayNameSyncResult {
    shouldEnqueue: boolean;
    triggerReason: LineDisplayNameTriggerReason | null;
    statusCategory: LineStatusCategory | null;
    targetName: string;
    targetDisplayName: string;
    lineUserId: string;
}

function mapStatusBySource(
    source: 'student' | 'lead',
    status?: string | null
): LineStatusCategory | null {
    return source === 'lead'
        ? mapLeadStatusToCategory(status)
        : mapStudentStatusToCategory(status);
}

/**
 * 生成トリガー①②③を判定し、表示名変更タスクを生成すべきか評価する
 * - ① CRMで氏名が確認できた時点（氏名＋line_user_idが揃った時点 / 氏名変更時）
 * - ② ステータス区分（体験 / 体験済 / 会員 / 退会）が変わった時点
 * - ③ 担当コーチが変わった時点
 */
export function evaluateDisplayNameSyncTrigger(
    input: EvaluateDisplayNameSyncInput
): EvaluateDisplayNameSyncResult {
    const { prev, next, explicitNameConfirmed = false, coachBotIds } = input;
    const cleanLineUserId = (next.lineUserId || '').trim();
    const cleanNextName = (next.name || '').trim();
    const nextCategory = mapStatusBySource(next.source, next.status);

    const emptyResult: EvaluateDisplayNameSyncResult = {
        shouldEnqueue: false,
        triggerReason: null,
        statusCategory: nextCategory,
        targetName: cleanNextName,
        targetDisplayName: '',
        lineUserId: cleanLineUserId,
    };

    // 本部LINEアカウントの有効な line_user_id でない場合は対象外
    if (!isValidOfficialLineUserId(cleanLineUserId, coachBotIds)) {
        return emptyResult;
    }

    // 確認済み氏名が揃っていない場合は対象外
    if (!isConfirmedCustomerName(cleanNextName, next.status, { allowFriendOnly: explicitNameConfirmed })) {
        return emptyResult;
    }

    const targetDisplayName = buildLineDisplayName(cleanNextName, next.coachName, nextCategory);
    const prevCategory = prev ? mapStatusBySource(prev.source, prev.status) : null;

    const prevReady = prev
        ? isValidOfficialLineUserId(prev.lineUserId, coachBotIds) &&
          isConfirmedCustomerName(prev.name, prev.status)
        : false;

    const newlyReady = !prev || !prevReady;
    const nameChanged = prevReady && (prev?.name || '').trim() !== cleanNextName;
    const coachChanged = Boolean(prev) && (prev?.coachId || null) !== (next.coachId || null);
    const statusCategoryChanged =
        Boolean(prev) && prevCategory !== nextCategory && nextCategory !== null;

    let triggerReason: LineDisplayNameTriggerReason | null = null;
    if (newlyReady) {
        triggerReason = 'name_confirmed';
    } else if (coachChanged) {
        triggerReason = 'coach_changed';
    } else if (statusCategoryChanged) {
        triggerReason = 'status_changed';
    } else if (nameChanged) {
        triggerReason = 'name_confirmed';
    }

    if (!triggerReason) {
        return {
            ...emptyResult,
            targetDisplayName,
        };
    }

    return {
        shouldEnqueue: true,
        triggerReason,
        statusCategory: nextCategory,
        targetName: cleanNextName,
        targetDisplayName,
        lineUserId: cleanLineUserId,
    };
}
