/**
 * LINE キーワード自動返信サービス（マッチング・永続化・Webhook実行）
 *
 * 保存先: app_configs テーブル（マイグレーション不要・既存設計踏襲）
 *   - line_auto_reply_settings: グローバル設定JSON
 *   - line_auto_reply_rules: ルール配列JSON
 *   - line_auto_reply_cooldown:{lineUserId}: ルール別最終送信タイムスタンプJSON
 *
 * 安全境界:
 *   - Webhook実行は「事務局公式LINE（isOfficialBot === true）」のみから呼び出すこと。
 *   - コーチ用LINEボットには一切送信しない。
 */

import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { LineService } from '@/lib/line';
import { getLineChatHistory, recordLineChatMessage } from '@/lib/line-chat-service';
import { addTagToUser, getUserTags } from '@/lib/line-tracking-service';
import { generateChatReplyDraftWithAi, type ChatDraftMessageContext } from '@/lib/line-auto-reply-ai';
import {
    DEFAULT_AUTO_REPLY_SETTINGS,
    type LineAutoReplyConfigPayload,
    type LineAutoReplyGlobalSettings,
    type LineAutoReplyRule,
    type SavedLineReplyDraft,
    type SavedLineReplyDraftStatus,
} from '@/types/line-auto-reply';

export { DEFAULT_AUTO_REPLY_SETTINGS };

export const AUTO_REPLY_SETTINGS_KEY = 'line_auto_reply_settings';
export const AUTO_REPLY_RULES_KEY = 'line_auto_reply_rules';
export const AUTO_REPLY_COOLDOWN_PREFIX = 'line_auto_reply_cooldown:';
export const AUTO_REPLY_DRAFT_PREFIX = 'line_reply_draft:';
const DEFAULT_TRIAL_URL = 'https://manager.swim-partners.com/trial';

/**
 * 比較用のテキスト正規化（NFKC正規化・小文字化・前後空白除去）
 */
export function normalizeAutoReplyText(text: string): string {
    if (!text) return '';
    return text.normalize('NFKC').toLowerCase().trim();
}

/**
 * "HH:mm" を 0〜1439 の分数へ変換
 */
function parseTimeToMinutes(hhmm: string): number | null {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * 指定時刻（JST）が静穏時間内か判定する（日跨ぎ 22:00〜08:00 にも対応）
 */
export function isWithinQuietHoursJst(
    settings: LineAutoReplyGlobalSettings,
    nowDate: Date = new Date()
): boolean {
    if (!settings.quietHoursEnabled) return false;
    const startMin = parseTimeToMinutes(settings.quietHoursStart);
    const endMin = parseTimeToMinutes(settings.quietHoursEnd);
    if (startMin === null || endMin === null || startMin === endMin) return false;

    const jstTimeStr = nowDate.toLocaleTimeString('en-GB', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    });
    const currentMin = parseTimeToMinutes(jstTimeStr);
    if (currentMin === null) return false;

    if (startMin < endMin) {
        return currentMin >= startMin && currentMin < endMin;
    }
    // 日跨ぎ（例: 22:00〜08:00）
    return currentMin >= startMin || currentMin < endMin;
}

/**
 * 受信メッセージに一致する最優先の有効ルールを返す（純粋関数）
 */
export function matchAutoReplyRule(
    messageText: string,
    rules: LineAutoReplyRule[]
): { matched: boolean; rule: LineAutoReplyRule | null; matchedKeyword: string | null } {
    const normalizedInput = normalizeAutoReplyText(messageText);
    if (!normalizedInput || !Array.isArray(rules) || rules.length === 0) {
        return { matched: false, rule: null, matchedKeyword: null };
    }

    const activeRules = [...rules]
        .filter((r) => r && r.isActive && Array.isArray(r.keywords) && r.keywords.length > 0 && r.replyText?.trim())
        .sort((a, b) => (b.priority || 0) - (a.priority || 0));

    for (const rule of activeRules) {
        // 除外キーワードが含まれる場合はこのルールをスキップ
        const excludes = Array.isArray(rule.excludeKeywords) ? rule.excludeKeywords : [];
        const isExcluded = excludes.some((ex) => {
            const normEx = normalizeAutoReplyText(ex);
            return normEx.length > 0 && normalizedInput.includes(normEx);
        });
        if (isExcluded) continue;

        for (const rawKeyword of rule.keywords) {
            const kw = rawKeyword?.trim();
            if (!kw) continue;

            if (rule.matchType === 'exact') {
                if (normalizedInput === normalizeAutoReplyText(kw)) {
                    return { matched: true, rule, matchedKeyword: kw };
                }
            } else if (rule.matchType === 'regex') {
                try {
                    const re = new RegExp(kw, 'i');
                    if (re.test(messageText) || re.test(normalizedInput)) {
                        return { matched: true, rule, matchedKeyword: kw };
                    }
                } catch {
                    // 不正な正規表現は安全に無視して継続
                }
            } else {
                if (normalizedInput.includes(normalizeAutoReplyText(kw))) {
                    return { matched: true, rule, matchedKeyword: kw };
                }
            }
        }
    }

    return { matched: false, rule: null, matchedKeyword: null };
}

/**
 * 自動返信テンプレートの変数を置換する
 */
export function renderAutoReplyMessage(
    template: string,
    vars: { name?: string | null; trialUrl?: string | null }
): string {
    const safeName = vars.name?.trim() || 'お客様';
    const safeTrialUrl = vars.trialUrl?.trim() || DEFAULT_TRIAL_URL;
    return template
        .replace(/[{｛]{1,2}\s*name\s*[}｝]{1,2}/gi, safeName)
        .replace(/[{｛]{1,2}\s*trial_url\s*[}｝]{1,2}/gi, safeTrialUrl)
        .trim();
}

/**
 * よくある問い合わせ4種のプリセット自動返信ルールを生成（初期状態はすべて無効で安全に下書き保存）
 */
export function buildPresetAutoReplyRules(): LineAutoReplyRule[] {
    const nowIso = new Date().toISOString();
    return [
        {
            id: 'preset-pricing',
            name: '料金・継続プランのご案内',
            description: '料金・月謝・プランについての質問へ自動で返信します。',
            isActive: false,
            matchType: 'contains',
            keywords: ['料金', '値段', '費用', 'いくら', '月謝', 'プラン', '金額'],
            excludeKeywords: ['領収書', '振込'],
            replyText:
                '{{name}} 様、お問い合わせありがとうございます！Swim Partners事務局です😊\n\n' +
                '【主な料金プラン（税込・コーチ交通費込み）】\n' +
                '・体験レッスン（60分）：6,000円（入会金0円）\n' +
                '・月2回継続（60分）：月額19,000円\n' +
                '・月1回継続（60分）：月額10,000円（入会金・年会費・管理費0円）\n' +
                '・単発受講：年額3,300円＋60分 10,000円\n\n' +
                'ご希望のエリアやペースが未定でも大丈夫ですので、お気軽にお知らせくださいね。\n' +
                '▼ 体験レッスンの詳細\n{{trial_url}}',
            assignTag: 'inquired',
            stopStepDelivery: true,
            priority: 80,
            cooldownMinutes: 120,
            hitCount: 0,
            createdByAi: true,
            aiPrompt: '料金・プランの質問への自動返信',
            createdAt: nowIso,
            updatedAt: nowIso,
        },
        {
            id: 'preset-trial',
            name: '体験レッスンの予約案内',
            description: '体験レッスンや予約手順に関する問い合わせへ返信します。',
            isActive: false,
            matchType: 'contains',
            keywords: ['体験', '予約', '申し込み', '申込', '初回'],
            excludeKeywords: ['キャンセル', '変更'],
            replyText:
                '{{name}} 様、お問い合わせありがとうございます！Swim Partners事務局です✨\n\n' +
                '体験レッスンは60分マンツーマン（税込6,000円・入会金／交通費0円）でご案内しております。\n' +
                '▼ 体験レッスンの詳細・お申し込みはこちら\n{{trial_url}}\n\n' +
                'フォームの入力が難しい場合は、このままチャットで希望エリア・曜日をお教えいただく形でも予約可能です😊',
            assignTag: 'inquired',
            stopStepDelivery: true,
            priority: 85,
            cooldownMinutes: 120,
            hitCount: 0,
            createdByAi: true,
            aiPrompt: '体験レッスン予約方法への自動返信',
            createdAt: nowIso,
            updatedAt: nowIso,
        },
        {
            id: 'preset-pool-area',
            name: '出張可能プール・エリア案内',
            description: '近くのプールや出張対応エリアについての問い合わせへ返信します。',
            isActive: false,
            matchType: 'contains',
            keywords: ['プール', '場所', 'エリア', '最寄り', '駅', '出張', '区民プール', '市民プール'],
            excludeKeywords: [],
            replyText:
                '{{name}} 様、ご連絡ありがとうございます！Swim Partners事務局です🏊‍♂️\n\n' +
                '区民プールや市民プールなど、個人利用が可能な温水プールへ専属コーチが出張いたします。\n' +
                'お住まいの地域や最寄り駅をお教えいただけましたら、近くで利用しやすい施設を事務局でお調べしてご案内いたします！\n\n' +
                'よろしければ「①最寄り駅 ②お子様/大人 ③希望曜日」をお送りください😊',
            assignTag: 'inquired',
            stopStepDelivery: true,
            priority: 75,
            cooldownMinutes: 120,
            hitCount: 0,
            createdByAi: true,
            aiPrompt: '出張可能プール・エリア相談への自動返信',
            createdAt: nowIso,
            updatedAt: nowIso,
        },
        {
            id: 'preset-cancel',
            name: 'キャンセル・振替の一次受付',
            description: 'レッスンキャンセル・日程変更・体調不良の連絡へ一次応答します。',
            isActive: false,
            matchType: 'contains',
            keywords: ['キャンセル', '振替', '日程変更', 'お休み', '体調不良'],
            excludeKeywords: [],
            replyText:
                '{{name}} 様、ご連絡ありがとうございます！Swim Partners事務局です。\n\n' +
                'ご連絡を確認いたしました。前日正午までのキャンセル・日程変更は無料で承っております。\n' +
                '担当コーチへ共有のうえスタッフより改めてご連絡いたしますので、今しばらくお待ちくださいませ。',
            assignTag: null,
            stopStepDelivery: false,
            priority: 95,
            cooldownMinutes: 60,
            hitCount: 0,
            createdByAi: true,
            aiPrompt: 'キャンセル・日程変更連絡への一次自動応答',
            createdAt: nowIso,
            updatedAt: nowIso,
        },
    ];
}

/**
 * DB から自動返信設定およびルール一覧を取得する
 */
export async function getLineAutoReplyConfig(): Promise<LineAutoReplyConfigPayload> {
    const supabase = createAdminClient();
    const { data: rows } = await supabase
        .from('app_configs')
        .select('key, value')
        .in('key', [AUTO_REPLY_SETTINGS_KEY, AUTO_REPLY_RULES_KEY]);

    let settings: LineAutoReplyGlobalSettings = { ...DEFAULT_AUTO_REPLY_SETTINGS };
    let rules: LineAutoReplyRule[] = [];

    for (const row of rows || []) {
        try {
            if (row.key === AUTO_REPLY_SETTINGS_KEY && row.value) {
                const parsed = JSON.parse(row.value) as Partial<LineAutoReplyGlobalSettings>;
                settings = {
                    enabled: Boolean(parsed.enabled),
                    autoDraftOnInbound:
                        parsed.autoDraftOnInbound !== undefined
                            ? Boolean(parsed.autoDraftOnInbound)
                            : DEFAULT_AUTO_REPLY_SETTINGS.autoDraftOnInbound,
                    defaultCooldownMinutes:
                        typeof parsed.defaultCooldownMinutes === 'number' && Number.isFinite(parsed.defaultCooldownMinutes)
                            ? Math.min(1440, Math.max(0, Math.round(parsed.defaultCooldownMinutes)))
                            : DEFAULT_AUTO_REPLY_SETTINGS.defaultCooldownMinutes,
                    quietHoursEnabled: Boolean(parsed.quietHoursEnabled),
                    quietHoursStart:
                        typeof parsed.quietHoursStart === 'string' && parseTimeToMinutes(parsed.quietHoursStart) !== null
                            ? parsed.quietHoursStart
                            : DEFAULT_AUTO_REPLY_SETTINGS.quietHoursStart,
                    quietHoursEnd:
                        typeof parsed.quietHoursEnd === 'string' && parseTimeToMinutes(parsed.quietHoursEnd) !== null
                            ? parsed.quietHoursEnd
                            : DEFAULT_AUTO_REPLY_SETTINGS.quietHoursEnd,
                };
            }
            if (row.key === AUTO_REPLY_RULES_KEY && row.value) {
                const parsed = JSON.parse(row.value);
                if (Array.isArray(parsed)) {
                    rules = parsed.filter((r) => r && typeof r.id === 'string');
                }
            }
        } catch {
            // 破損JSON時は安全既定値を維持
        }
    }

    rules.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    return { settings, rules };
}

/**
 * 自動返信グローバル設定を保存する
 */
export async function saveLineAutoReplySettings(
    next: Partial<LineAutoReplyGlobalSettings>
): Promise<LineAutoReplyGlobalSettings> {
    const current = await getLineAutoReplyConfig();
    const merged: LineAutoReplyGlobalSettings = {
        enabled: next.enabled !== undefined ? Boolean(next.enabled) : current.settings.enabled,
        autoDraftOnInbound:
            next.autoDraftOnInbound !== undefined
                ? Boolean(next.autoDraftOnInbound)
                : current.settings.autoDraftOnInbound,
        defaultCooldownMinutes:
            next.defaultCooldownMinutes !== undefined
                ? Math.min(1440, Math.max(0, Math.round(Number(next.defaultCooldownMinutes) || 0)))
                : current.settings.defaultCooldownMinutes,
        quietHoursEnabled:
            next.quietHoursEnabled !== undefined
                ? Boolean(next.quietHoursEnabled)
                : current.settings.quietHoursEnabled,
        quietHoursStart:
            next.quietHoursStart && parseTimeToMinutes(next.quietHoursStart) !== null
                ? next.quietHoursStart
                : current.settings.quietHoursStart,
        quietHoursEnd:
            next.quietHoursEnd && parseTimeToMinutes(next.quietHoursEnd) !== null
                ? next.quietHoursEnd
                : current.settings.quietHoursEnd,
    };

    const supabase = createAdminClient();
    await supabase.from('app_configs').upsert({
        key: AUTO_REPLY_SETTINGS_KEY,
        value: JSON.stringify(merged),
        description: '公式LINEキーワード自動返信グローバル設定',
        updated_at: new Date().toISOString(),
    });
    return merged;
}

/**
 * 自動返信ルール一覧を丸ごと保存する（内部ヘルパー）
 */
export async function saveLineAutoReplyRules(rules: LineAutoReplyRule[]): Promise<LineAutoReplyRule[]> {
    const sorted = [...rules].sort((a, b) => (b.priority || 0) - (a.priority || 0));
    const supabase = createAdminClient();
    await supabase.from('app_configs').upsert({
        key: AUTO_REPLY_RULES_KEY,
        value: JSON.stringify(sorted),
        description: '公式LINEキーワード自動返信ルール一覧',
        updated_at: new Date().toISOString(),
    });
    return sorted;
}

/**
 * 自動返信ルールを作成または更新する
 */
export async function upsertLineAutoReplyRule(
    input: Partial<LineAutoReplyRule> & {
        name: string;
        keywords: string[];
        replyText: string;
    }
): Promise<{ rule: LineAutoReplyRule; rules: LineAutoReplyRule[] }> {
    const { settings, rules } = await getLineAutoReplyConfig();
    const nowIso = new Date().toISOString();
    const existingIndex = input.id ? rules.findIndex((r) => r.id === input.id) : -1;

    const cleanKeywords = input.keywords
        .map((k) => k.trim())
        .filter(Boolean);
    const cleanExcludeKeywords = (input.excludeKeywords || [])
        .map((k) => k.trim())
        .filter(Boolean);

    const priorityNum = Number(input.priority);
    const cooldownNum = Number(input.cooldownMinutes);

    let savedRule: LineAutoReplyRule;
    const nextRules = [...rules];

    if (existingIndex >= 0) {
        const prev = rules[existingIndex];
        savedRule = {
            ...prev,
            name: input.name.trim(),
            description: (input.description ?? prev.description ?? '').trim(),
            isActive: input.isActive !== undefined ? Boolean(input.isActive) : prev.isActive,
            matchType:
                input.matchType === 'exact' || input.matchType === 'regex' || input.matchType === 'contains'
                    ? input.matchType
                    : prev.matchType,
            keywords: cleanKeywords,
            excludeKeywords: cleanExcludeKeywords,
            replyText: input.replyText.trim(),
            assignTag: input.assignTag !== undefined ? (input.assignTag?.trim() || null) : prev.assignTag,
            stopStepDelivery:
                input.stopStepDelivery !== undefined
                    ? Boolean(input.stopStepDelivery)
                    : prev.stopStepDelivery,
            priority: Number.isFinite(priorityNum)
                ? Math.min(100, Math.max(1, Math.round(priorityNum)))
                : prev.priority,
            cooldownMinutes: Number.isFinite(cooldownNum)
                ? Math.min(1440, Math.max(0, Math.round(cooldownNum)))
                : prev.cooldownMinutes,
            createdByAi: input.createdByAi ?? prev.createdByAi,
            aiPrompt: input.aiPrompt !== undefined ? input.aiPrompt : prev.aiPrompt,
            updatedAt: nowIso,
        };
        nextRules[existingIndex] = savedRule;
    } else {
        savedRule = {
            id: input.id?.trim() || `rule-${crypto.randomUUID().slice(0, 8)}`,
            name: input.name.trim(),
            description: (input.description || '').trim(),
            isActive: Boolean(input.isActive),
            matchType:
                input.matchType === 'exact' || input.matchType === 'regex'
                    ? input.matchType
                    : 'contains',
            keywords: cleanKeywords,
            excludeKeywords: cleanExcludeKeywords,
            replyText: input.replyText.trim(),
            assignTag: input.assignTag?.trim() || null,
            stopStepDelivery: Boolean(input.stopStepDelivery),
            priority: Number.isFinite(priorityNum)
                ? Math.min(100, Math.max(1, Math.round(priorityNum)))
                : 70,
            cooldownMinutes: Number.isFinite(cooldownNum)
                ? Math.min(1440, Math.max(0, Math.round(cooldownNum)))
                : settings.defaultCooldownMinutes,
            hitCount: 0,
            lastTriggeredAt: null,
            createdByAi: Boolean(input.createdByAi),
            aiPrompt: input.aiPrompt || null,
            createdAt: nowIso,
            updatedAt: nowIso,
        };
        nextRules.push(savedRule);
    }

    const savedRules = await saveLineAutoReplyRules(nextRules);
    return { rule: savedRule, rules: savedRules };
}

/**
 * 自動返信ルールを削除する
 */
export async function deleteLineAutoReplyRule(ruleId: string): Promise<LineAutoReplyRule[]> {
    const { rules } = await getLineAutoReplyConfig();
    const filtered = rules.filter((r) => r.id !== ruleId);
    return saveLineAutoReplyRules(filtered);
}

/**
 * 自動返信ルールの有効/無効を切り替える
 */
export async function toggleLineAutoReplyRule(
    ruleId: string,
    isActive: boolean
): Promise<LineAutoReplyRule[]> {
    const { rules } = await getLineAutoReplyConfig();
    const nowIso = new Date().toISOString();
    const updated = rules.map((r) =>
        r.id === ruleId ? { ...r, isActive, updatedAt: nowIso } : r
    );
    return saveLineAutoReplyRules(updated);
}

/**
 * 事務局公式LINEのWebhook受信時にキーワード自動返信を評価・送信する
 * ※ コーチ用ボットからは絶対に呼ばないこと
 */
export async function processOfficialLineKeywordAutoReply(params: {
    lineUserId: string;
    messageText: string;
    displayName?: string | null;
    replyToken?: string | null;
}): Promise<{
    sent: boolean;
    ruleId?: string;
    ruleName?: string;
    skippedReason?: string;
}> {
    if (!params.lineUserId || !params.messageText?.trim()) {
        return { sent: false, skippedReason: 'empty_input' };
    }

    const { settings, rules } = await getLineAutoReplyConfig();
    if (!settings.enabled) {
        return { sent: false, skippedReason: 'global_disabled' };
    }

    if (isWithinQuietHoursJst(settings)) {
        return { sent: false, skippedReason: 'quiet_hours' };
    }

    const matched = matchAutoReplyRule(params.messageText, rules);
    if (!matched.matched || !matched.rule) {
        return { sent: false, skippedReason: 'no_match' };
    }

    const rule = matched.rule;
    const cooldownMin = Math.max(0, rule.cooldownMinutes ?? settings.defaultCooldownMinutes);
    const supabase = createAdminClient();
    const cooldownKey = `${AUTO_REPLY_COOLDOWN_PREFIX}${params.lineUserId}`;

    // クールダウン確認（同一ユーザーへの連続自動返信スパム防止）
    let cooldownMap: Record<string, string> = {};
    try {
        const { data: cdRow } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', cooldownKey)
            .maybeSingle();
        if (cdRow?.value) {
            cooldownMap = JSON.parse(cdRow.value) as Record<string, string>;
        }
    } catch {
        cooldownMap = {};
    }

    const lastSentIso = cooldownMap[rule.id];
    if (cooldownMin > 0 && lastSentIso) {
        const elapsedMs = Date.now() - Date.parse(lastSentIso);
        if (Number.isFinite(elapsedMs) && elapsedMs < cooldownMin * 60 * 1000) {
            return {
                sent: false,
                ruleId: rule.id,
                ruleName: rule.name,
                skippedReason: 'cooldown',
            };
        }
    }

    // 送信文面の変数置換
    const renderedText = renderAutoReplyMessage(rule.replyText, {
        name: params.displayName || 'お客様',
        trialUrl: DEFAULT_TRIAL_URL,
    });

    const lineService = new LineService();
    let deliveryOk = false;
    let deliveryMethod: 'reply' | 'push' = 'reply';

    // まず無料の replyToken で即時返信、無効・失敗時は pushMessage へフォールバック
    if (params.replyToken && !/^0+$/.test(params.replyToken.trim())) {
        deliveryOk = await lineService.replyMessage(params.replyToken, renderedText);
    }
    if (!deliveryOk) {
        deliveryMethod = 'push';
        deliveryOk = await lineService.pushMessage(params.lineUserId, renderedText);
    }

    if (!deliveryOk) {
        return {
            sent: false,
            ruleId: rule.id,
            ruleName: rule.name,
            skippedReason: 'line_send_failed',
        };
    }

    const nowIso = new Date().toISOString();

    // 1. 個別チャット履歴＆正規テーブル(line_messages)へ安全に記録（CHECK制約遵守のため messageType: 'text'）
    await recordLineChatMessage({
        lineUserId: params.lineUserId,
        displayName: params.displayName || null,
        direction: 'outbound',
        senderType: 'system_auto',
        messageType: 'text',
        messageText: renderedText,
        senderLabel: `自動返信（${rule.name}）`,
        isRead: true,
        status: 'sent',
        metadata: {
            is_auto_reply: true,
            is_official_bot: true,
            rule_id: rule.id,
            rule_name: rule.name,
            matched_keyword: matched.matchedKeyword,
            delivery_method: deliveryMethod,
        },
    }).catch((err) => {
        console.warn('[LineAutoReply] Failed to record chat history:', err);
    });

    // 2. クールダウン更新
    cooldownMap[rule.id] = nowIso;
    await supabase
        .from('app_configs')
        .upsert({
            key: cooldownKey,
            value: JSON.stringify(cooldownMap),
            description: `公式LINE自動返信クールダウン: ${params.lineUserId}`,
            updated_at: nowIso,
        })
        .then(() => undefined, (err) => {
            console.warn('[LineAutoReply] Failed to update cooldown:', err);
        });

    // 3. ヒット回数・最終発火日時更新
    const updatedRules = rules.map((r) =>
        r.id === rule.id
            ? { ...r, hitCount: (r.hitCount || 0) + 1, lastTriggeredAt: nowIso }
            : r
    );
    await saveLineAutoReplyRules(updatedRules).catch((err) => {
        console.warn('[LineAutoReply] Failed to update rule stats:', err);
    });

    // 4. タグ付与（設定されている場合のみ）
    if (rule.assignTag) {
        await addTagToUser(params.lineUserId, rule.assignTag, {
            category: 'automation',
            displayName: params.displayName || undefined,
            metadata: { rule_id: rule.id, matched_keyword: matched.matchedKeyword },
        }).catch((err) => {
            console.warn('[LineAutoReply] Failed to assign tag:', err);
        });
    }

    return {
        sent: true,
        ruleId: rule.id,
        ruleName: rule.name,
    };
}

/**
 * 保存済みの返信下書きレコードをステータス問わず取得する（承認APIの二重送信防止・破棄検知用）
 */
export async function getSavedReplyDraftRecord(
    lineUserId: string
): Promise<SavedLineReplyDraft | null> {
    const cleanId = lineUserId?.trim();
    if (!cleanId) return null;

    try {
        const supabase = createAdminClient();
        const { data } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', `${AUTO_REPLY_DRAFT_PREFIX}${cleanId}`)
            .maybeSingle();

        if (!data?.value) return null;
        const parsed = JSON.parse(data.value) as Partial<SavedLineReplyDraft>;
        const status: SavedLineReplyDraftStatus =
            parsed.status === 'sending' ||
            parsed.status === 'approved' ||
            parsed.status === 'dismissed'
                ? parsed.status
                : 'ready';

        if (typeof parsed.draftText !== 'string' || !parsed.draftText.trim()) {
            return null;
        }
        return {
            draftId:
                typeof parsed.draftId === 'string' && parsed.draftId.trim()
                    ? parsed.draftId.trim()
                    : `legacy-${cleanId}`,
            lineUserId: cleanId,
            customerName: typeof parsed.customerName === 'string' ? parsed.customerName : null,
            draftText: parsed.draftText.trim(),
            summary: typeof parsed.summary === 'string' ? parsed.summary : '受信時に自動作成された返信案',
            triggerMessageText:
                typeof parsed.triggerMessageText === 'string' ? parsed.triggerMessageText : '',
            triggerMessageId: parsed.triggerMessageId ?? null,
            wasAiGenerated: Boolean(parsed.wasAiGenerated),
            modelUsed: typeof parsed.modelUsed === 'string' ? parsed.modelUsed : undefined,
            createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
            updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
            status,
            approvedAt: typeof parsed.approvedAt === 'string' ? parsed.approvedAt : null,
            sentMessageId: typeof parsed.sentMessageId === 'string' ? parsed.sentMessageId : null,
        };
    } catch {
        return null;
    }
}

/**
 * 保存済みの事前作成返信下書きを取得する（status === 'ready' のみ返す）
 */
export async function getSavedReplyDraft(
    lineUserId: string
): Promise<SavedLineReplyDraft | null> {
    const record = await getSavedReplyDraftRecord(lineUserId);
    if (!record || record.status !== 'ready') {
        return null;
    }
    return record;
}

/**
 * 事前作成した返信下書きを app_configs に保存する
 */
export async function saveReplyDraft(
    draft: SavedLineReplyDraft
): Promise<SavedLineReplyDraft> {
    const supabase = createAdminClient();
    const nowIso = new Date().toISOString();
    const payload: SavedLineReplyDraft = {
        ...draft,
        updatedAt: nowIso,
    };

    await supabase.from('app_configs').upsert({
        key: `${AUTO_REPLY_DRAFT_PREFIX}${draft.lineUserId}`,
        value: JSON.stringify(payload),
        description: `公式LINE返信下書き（自動作成）: ${draft.lineUserId}`,
        updated_at: nowIso,
    });
    return payload;
}

/**
 * 保存済み返信下書きのステータスを更新する
 */
export async function updateSavedReplyDraftStatus(
    lineUserId: string,
    status: SavedLineReplyDraftStatus,
    extra?: {
        approvedAt?: string | null;
        sentMessageId?: string | null;
        finalText?: string;
    }
): Promise<SavedLineReplyDraft | null> {
    const current = await getSavedReplyDraftRecord(lineUserId);
    if (!current) return null;

    const updated: SavedLineReplyDraft = {
        ...current,
        status,
        draftText: extra?.finalText?.trim() || current.draftText,
        approvedAt: extra?.approvedAt !== undefined ? extra.approvedAt : current.approvedAt,
        sentMessageId:
            extra?.sentMessageId !== undefined ? extra.sentMessageId : current.sentMessageId,
        updatedAt: new Date().toISOString(),
    };
    return saveReplyDraft(updated);
}

/**
 * 保存済みの返信下書きを破棄済みにする（draftId履歴を保ち、古いGoogle Chat承認リンクからの誤送信を防止）
 */
export async function clearSavedReplyDraft(lineUserId: string): Promise<void> {
    const cleanId = lineUserId?.trim();
    if (!cleanId) return;

    try {
        const current = await getSavedReplyDraftRecord(cleanId);
        if (!current || current.status === 'dismissed') return;
        await updateSavedReplyDraftStatus(cleanId, 'dismissed');
    } catch (err) {
        console.warn('[LineAutoReply] Failed to clear saved reply draft:', err);
    }
}

/**
 * 事務局公式LINEの受信時に、自動送信せず返信下書きだけを裏側で事前作成・保存する
 * ※ LINE送信API（pushMessage / replyMessage）は絶対に呼ばない
 */
export async function preGenerateOfficialLineReplyDraft(params: {
    lineUserId: string;
    messageText: string;
    messageId?: string | null;
    displayName?: string | null;
}): Promise<SavedLineReplyDraft | null> {
    const cleanLineId = params.lineUserId?.trim();
    const cleanMessage = params.messageText?.trim();
    if (!cleanLineId || !cleanMessage) return null;

    const { settings } = await getLineAutoReplyConfig();
    if (!settings.autoDraftOnInbound) {
        return null;
    }

    const supabase = createAdminClient();
    const [studentRes, tags, history] = await Promise.all([
        supabase
            .from('students')
            .select(
                'full_name, status, notes, area, membership_types(name), profiles!students_coach_id_fkey(full_name)'
            )
            .eq('line_user_id', cleanLineId)
            .maybeSingle(),
        getUserTags(cleanLineId).catch(() => [] as string[]),
        getLineChatHistory(cleanLineId).catch(() => []),
    ]);

    const student = studentRes.data as
        | {
              full_name?: string | null;
              status?: string | null;
              notes?: string | null;
              area?: string | null;
              membership_types?: { name?: string } | { name?: string }[] | null;
              profiles?: { full_name?: string } | { full_name?: string }[] | null;
          }
        | null;

    const mt = student?.membership_types;
    const planName = Array.isArray(mt) ? mt[0]?.name || null : mt?.name || null;
    const coach = student?.profiles;
    const coachName = Array.isArray(coach) ? coach[0]?.full_name || null : coach?.full_name || null;
    const customerName = student?.full_name || params.displayName?.trim() || 'お客様';

    const recentMessages: ChatDraftMessageContext[] = history.slice(-12).map((m) => ({
        direction: m.direction,
        senderLabel: m.sender_label,
        text: m.message_text,
        sentAt: m.created_at,
    }));

    // 履歴の末尾に今回の受信メッセージがまだ反映されていない場合は補完する
    const lastMsg = recentMessages[recentMessages.length - 1];
    if (!lastMsg || lastMsg.direction !== 'inbound' || lastMsg.text.trim() !== cleanMessage) {
        recentMessages.push({
            direction: 'inbound',
            senderLabel: customerName,
            text: cleanMessage,
            sentAt: new Date().toISOString(),
        });
    }

    const generated = await generateChatReplyDraftWithAi({
        profile: {
            customerName,
            status: student?.status || null,
            area: student?.area || null,
            coachName,
            planName,
            tags: Array.isArray(tags) ? tags : [],
            notes: student?.notes || null,
            trialUrl: DEFAULT_TRIAL_URL,
        },
        recentMessages: recentMessages.slice(-12),
        intent: 'auto',
    });

    if (!generated.success || !generated.draftText?.trim()) {
        return null;
    }

    const nowIso = new Date().toISOString();
    const draft: SavedLineReplyDraft = {
        draftId: crypto.randomUUID(),
        lineUserId: cleanLineId,
        customerName,
        draftText: generated.draftText.trim(),
        summary: generated.summary || '受信時に自動作成された返信案',
        triggerMessageText: cleanMessage,
        triggerMessageId: params.messageId ?? null,
        wasAiGenerated: generated.wasAiGenerated,
        modelUsed: generated.modelUsed,
        createdAt: nowIso,
        updatedAt: nowIso,
        status: 'ready',
        approvedAt: null,
        sentMessageId: null,
    };

    return saveReplyDraft(draft);
}
