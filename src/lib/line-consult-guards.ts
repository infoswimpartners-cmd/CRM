/**
 * 公式LINE リッチメニュー相談ボタン判定・自動フォロー誤送信防止ガード（純粋ロジック）
 *
 * 注意: line-marketing-service.ts から import されるため、
 * 循環参照を防ぐ目的で他サービス層には一切依存させないこと。
 */

export const RICHMENU_CONSULT_PHRASES = [
    'プール探しや体験レッスンについて相談したいです',
] as const;

export type AutoFollowConsultSkipReason =
    | 'student_status_inquired'
    | 'tag_inquired'
    | 'has_official_manual_interaction';

export type RichMenuConsultNoReplyReason =
    | 'eligible'
    | 'no_richmenu_consult_tap'
    | 'user_already_replied_after_tap'
    | 'admin_already_replied'
    | 'not_yet_24h'
    | 'expired_over_48h';

/**
 * 相談メッセージ判定用に文字列を正規化する
 * （前後空白トリム・連続空白の統一・末尾の句点/感嘆符除去）
 */
export function normalizeConsultMessageText(text: string | null | undefined): string {
    if (typeof text !== 'string') return '';
    return text
        .trim()
        .replace(/\s+/g, ' ')
        .replace(/[。!！]+$/g, '')
        .trim();
}

/**
 * リッチメニューの相談ボタン由来（定型文）メッセージか判定する
 */
export function isRichMenuConsultPhrase(text: string | null | undefined): boolean {
    const normalized = normalizeConsultMessageText(text);
    if (!normalized) return false;
    return RICHMENU_CONSULT_PHRASES.some(
        (phrase) => normalizeConsultMessageText(phrase) === normalized
    );
}

/**
 * チャットメッセージが「公式LINEでの手動やり取り（顧客返信または管理者個別返信）」か判定する
 * （line-marketing-service.ts の isOfficialManualInteractionMessage と同一ルール）
 */
export function isOfficialChatInteractionMessage(msg: any): boolean {
    if (!msg || typeof msg !== 'object') return false;

    const createdAtRaw = msg.created_at || msg.createdAt;
    if (!createdAtRaw) return false;
    const createdDate = new Date(createdAtRaw);
    if (isNaN(createdDate.getTime())) return false;

    const senderType = msg.sender_type || msg.senderType;
    const direction = msg.direction;
    const messageType = msg.message_type || msg.messageType;
    const senderLabel = String(msg.sender_label || msg.senderLabel || '');
    const messageText = String(msg.message_text || msg.messageText || '');
    const metadata = msg.metadata && typeof msg.metadata === 'object' ? msg.metadata : {};

    // 自動配信・テスト送信・コーチ送信は手動やり取りから除外
    if (senderType === 'system_auto' || senderType === 'coach') return false;
    if (
        messageType === 'test_preview' ||
        messageType === 'broadcast' ||
        messageType === 'step_message' ||
        messageType === 'cart_recovery' ||
        messageType === 'confirm_30m_followup' ||
        messageType === 'richmenu_consult_followup'
    ) {
        return false;
    }

    // 管理者による個別手動送信
    if (direction === 'outbound' && senderType === 'admin') {
        return true;
    }

    // 顧客による公式LINEへのメッセージ受信
    if (direction === 'inbound' && senderType === 'user') {
        if (messageText.startsWith('【ボタンタップ】')) return false;
        if (metadata.is_official_bot === true) return true;
        if (metadata.is_official_bot === false) return false;

        // レガシーデータ互換: コーチボット・未紐付けボットのラベルパターンは除外
        if (/\([^)]*(コーチ|ボット)[^)]*\)$/.test(senderLabel)) {
            return false;
        }
        return true;
    }

    return false;
}

/**
 * 自動フォロー系（カゴ落ち・確認後即時・確認後30分）をスキップすべき相談中／やり取り済み状態か判定する
 */
export function shouldSkipAutoFollowForConsultation(params: {
    studentStatus?: string | null;
    userTags?: Iterable<string> | null;
    chatMessages?: any[] | null;
}): {
    skip: boolean;
    reason?: AutoFollowConsultSkipReason;
} {
    if (params.studentStatus === 'inquired') {
        return { skip: true, reason: 'student_status_inquired' };
    }

    if (params.userTags) {
        for (const tag of params.userTags) {
            if (tag === 'inquired') {
                return { skip: true, reason: 'tag_inquired' };
            }
        }
    }

    if (
        Array.isArray(params.chatMessages) &&
        params.chatMessages.some((msg) => isOfficialChatInteractionMessage(msg))
    ) {
        return { skip: true, reason: 'has_official_manual_interaction' };
    }

    return { skip: false };
}

/**
 * リッチメニュー相談ボタン押下後、2通目の返信・管理者返信がないまま
 * 指定時間（デフォルト24〜48時間）が経過しているか判定する
 */
export function evaluateRichMenuConsultNoReply(params: {
    chatMessages: any[];
    nowDate: Date;
    minHours?: number;
    maxHours?: number;
}): {
    eligible: boolean;
    reason: RichMenuConsultNoReplyReason;
    tappedAt?: string;
    elapsedHours?: number;
} {
    const minHours = params.minHours ?? 24;
    const maxHours = params.maxHours ?? 48;

    const interactions = (Array.isArray(params.chatMessages) ? params.chatMessages : [])
        .filter((msg) => isOfficialChatInteractionMessage(msg))
        .map((msg) => {
            const createdAtRaw = msg.created_at || msg.createdAt;
            const time = new Date(createdAtRaw).getTime();
            return { msg, time };
        })
        .sort((a, b) => a.time - b.time);

    // 最新の相談ボタン定型文タップを探す
    let latestTap: { msg: any; time: number } | null = null;
    for (const item of interactions) {
        const direction = item.msg.direction;
        const senderType = item.msg.sender_type || item.msg.senderType;
        const messageText = String(item.msg.message_text || item.msg.messageText || '');
        if (direction === 'inbound' && senderType === 'user' && isRichMenuConsultPhrase(messageText)) {
            latestTap = item;
        }
    }

    if (!latestTap) {
        return { eligible: false, reason: 'no_richmenu_consult_tap' };
    }

    const tappedAt = new Date(latestTap.time).toISOString();
    const latestTapId = latestTap.msg.id;

    // タップ後の管理者個別返信・顧客の2通目返信を確認
    for (const item of interactions) {
        if (latestTapId && item.msg.id && item.msg.id === latestTapId) continue;
        const direction = item.msg.direction;
        const senderType = item.msg.sender_type || item.msg.senderType;
        const messageText = String(item.msg.message_text || item.msg.messageText || '');

        if (direction === 'outbound' && senderType === 'admin' && item.time >= latestTap.time) {
            return { eligible: false, reason: 'admin_already_replied', tappedAt };
        }

        if (
            direction === 'inbound' &&
            senderType === 'user' &&
            item.time > latestTap.time &&
            !isRichMenuConsultPhrase(messageText)
        ) {
            return { eligible: false, reason: 'user_already_replied_after_tap', tappedAt };
        }
    }

    const elapsedHours = (params.nowDate.getTime() - latestTap.time) / (1000 * 60 * 60);
    if (elapsedHours < minHours) {
        return { eligible: false, reason: 'not_yet_24h', tappedAt, elapsedHours };
    }
    if (elapsedHours > maxHours) {
        return { eligible: false, reason: 'expired_over_48h', tappedAt, elapsedHours };
    }

    return { eligible: true, reason: 'eligible', tappedAt, elapsedHours };
}
