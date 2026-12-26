'use server';

/**
 * LINE 自動返信ルール管理 & AI自動作成 Server Actions
 *
 * 厳格ルール:
 *   - すべての操作は admin / owner のみ許可（Fail-Closed）。
 *   - テスト送信の宛先は会員番号 0035・テスト太郎のみに固定。
 */

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { LineService } from '@/lib/line';
import { recordLineChatMessage, getLineChatHistory } from '@/lib/line-chat-service';
import {
    buildPresetAutoReplyRules,
    clearSavedReplyDraft,
    deleteLineAutoReplyRule,
    getLineAutoReplyConfig,
    getSavedReplyDraft,
    isWithinQuietHoursJst,
    matchAutoReplyRule,
    renderAutoReplyMessage,
    saveLineAutoReplyRules,
    saveLineAutoReplySettings,
    toggleLineAutoReplyRule,
    upsertLineAutoReplyRule,
} from '@/lib/line-auto-reply-service';
import {
    generateAutoReplyRuleWithAi,
    generateChatReplyDraftWithAi,
    generateScenarioMessageWithAi,
    type ChatDraftMessageContext,
} from '@/lib/line-auto-reply-ai';
import type {
    AiChatReplyDraftResult,
    AiChatReplyIntent,
    AiGeneratedAutoReplyRuleDraft,
    AutoReplySimulationResult,
    LineAutoReplyConfigPayload,
    LineAutoReplyGlobalSettings,
    LineAutoReplyRule,
    SavedLineReplyDraft,
} from '@/types/line-auto-reply';

const TEST_TARO_STUDENT_NUMBER = '0035';
const TEST_TARO_FALLBACK_LINE_USER_ID = 'U0e5a7654874369ca5e38deb47fd783aa';
const DEFAULT_TRIAL_URL = 'https://manager.swim-partners.com/trial';

async function verifyAdminRole() {
    try {
        const supabase = await createClient();
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser();
        if (authError || !user) return { isAuthorized: false, user: null };

        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single();

        return {
            isAuthorized: profile?.role === 'admin' || profile?.role === 'owner',
            user,
        };
    } catch {
        return { isAuthorized: false, user: null };
    }
}

/**
 * 自動返信設定・ルール一覧を取得
 */
export async function getLineAutoReplyConfigAction(): Promise<{
    success: boolean;
    data?: LineAutoReplyConfigPayload;
    error?: string;
}> {
    const { isAuthorized } = await verifyAdminRole();
    if (!isAuthorized) {
        return { success: false, error: '管理者権限が必要です' };
    }

    try {
        const data = await getLineAutoReplyConfig();
        return { success: true, data };
    } catch (e: unknown) {
        return {
            success: false,
            error: e instanceof Error ? e.message : '自動返信設定の取得に失敗しました',
        };
    }
}

/**
 * 自動返信グローバル設定を保存
 */
export async function saveLineAutoReplySettingsAction(
    settings: Partial<LineAutoReplyGlobalSettings>
): Promise<{
    success: boolean;
    settings?: LineAutoReplyGlobalSettings;
    error?: string;
}> {
    const { isAuthorized } = await verifyAdminRole();
    if (!isAuthorized) {
        return { success: false, error: '管理者権限が必要です' };
    }

    try {
        const saved = await saveLineAutoReplySettings(settings);
        revalidatePath('/admin/line-marketing');
        return { success: true, settings: saved };
    } catch (e: unknown) {
        return {
            success: false,
            error: e instanceof Error ? e.message : '設定の保存に失敗しました',
        };
    }
}

/**
 * 自動返信ルールを作成または更新
 */
export async function upsertLineAutoReplyRuleAction(
    input: Partial<LineAutoReplyRule> & {
        name: string;
        keywords: string[];
        replyText: string;
    }
): Promise<{
    success: boolean;
    rule?: LineAutoReplyRule;
    rules?: LineAutoReplyRule[];
    error?: string;
}> {
    const { isAuthorized } = await verifyAdminRole();
    if (!isAuthorized) {
        return { success: false, error: '管理者権限が必要です' };
    }

    if (!input.name?.trim()) {
        return { success: false, error: 'ルール名を入力してください' };
    }
    const cleanKeywords = (input.keywords || []).map((k) => k.trim()).filter(Boolean);
    if (cleanKeywords.length === 0) {
        return { success: false, error: 'トリガーキーワードを1つ以上入力してください' };
    }
    if (!input.replyText?.trim()) {
        return { success: false, error: '返信メッセージ本文を入力してください' };
    }

    try {
        const result = await upsertLineAutoReplyRule({ ...input, keywords: cleanKeywords });
        revalidatePath('/admin/line-marketing');
        return { success: true, rule: result.rule, rules: result.rules };
    } catch (e: unknown) {
        return {
            success: false,
            error: e instanceof Error ? e.message : 'ルールの保存に失敗しました',
        };
    }
}

/**
 * 自動返信ルールを削除
 */
export async function deleteLineAutoReplyRuleAction(ruleId: string): Promise<{
    success: boolean;
    rules?: LineAutoReplyRule[];
    error?: string;
}> {
    const { isAuthorized } = await verifyAdminRole();
    if (!isAuthorized) {
        return { success: false, error: '管理者権限が必要です' };
    }

    try {
        const rules = await deleteLineAutoReplyRule(ruleId);
        revalidatePath('/admin/line-marketing');
        return { success: true, rules };
    } catch (e: unknown) {
        return {
            success: false,
            error: e instanceof Error ? e.message : 'ルールの削除に失敗しました',
        };
    }
}

/**
 * 自動返信ルールの有効/無効を切り替え
 */
export async function toggleLineAutoReplyRuleAction(
    ruleId: string,
    isActive: boolean
): Promise<{
    success: boolean;
    rules?: LineAutoReplyRule[];
    error?: string;
}> {
    const { isAuthorized } = await verifyAdminRole();
    if (!isAuthorized) {
        return { success: false, error: '管理者権限が必要です' };
    }

    try {
        const rules = await toggleLineAutoReplyRule(ruleId, isActive);
        revalidatePath('/admin/line-marketing');
        return { success: true, rules };
    } catch (e: unknown) {
        return {
            success: false,
            error: e instanceof Error ? e.message : 'ステータス更新に失敗しました',
        };
    }
}

/**
 * AIでキーワード自動返信ルールを自動作成（プレビュー返却）
 */
export async function aiGenerateAutoReplyRuleAction(params: {
    prompt: string;
    currentReplyText?: string;
}): Promise<{
    success: boolean;
    draft?: AiGeneratedAutoReplyRuleDraft;
    error?: string;
}> {
    const { isAuthorized } = await verifyAdminRole();
    if (!isAuthorized) {
        return { success: false, error: '管理者権限が必要です' };
    }

    if (!params.prompt?.trim()) {
        return { success: false, error: '作成したい自動返信の内容を入力してください' };
    }

    try {
        const draft = await generateAutoReplyRuleWithAi({
            prompt: params.prompt,
            currentReplyText: params.currentReplyText,
        });
        return { success: true, draft };
    } catch (e: unknown) {
        return {
            success: false,
            error: e instanceof Error ? e.message : 'AIルール生成に失敗しました',
        };
    }
}

/**
 * よくある質問4種のプリセット自動返信ルールを下書き（OFF）状態で一括作成
 */
export async function aiGeneratePresetAutoReplyRulesAction(): Promise<{
    success: boolean;
    addedCount?: number;
    rules?: LineAutoReplyRule[];
    error?: string;
}> {
    const { isAuthorized } = await verifyAdminRole();
    if (!isAuthorized) {
        return { success: false, error: '管理者権限が必要です' };
    }

    try {
        const { rules: existing } = await getLineAutoReplyConfig();
        const existingIds = new Set(existing.map((r) => r.id));
        const presets = buildPresetAutoReplyRules().filter((p) => !existingIds.has(p.id));
        const nextRules = await saveLineAutoReplyRules([...existing, ...presets]);
        revalidatePath('/admin/line-marketing');
        return { success: true, addedCount: presets.length, rules: nextRules };
    } catch (e: unknown) {
        return {
            success: false,
            error: e instanceof Error ? e.message : 'プリセット一括作成に失敗しました',
        };
    }
}

/**
 * 任意の顧客メッセージに対する自動返信マッチングをシミュレーション（実送信なし）
 */
export async function simulateAutoReplyMatchAction(params: {
    messageText: string;
    sampleCustomerName?: string;
    ignoreGlobalToggle?: boolean;
}): Promise<{
    success: boolean;
    result?: AutoReplySimulationResult;
    error?: string;
}> {
    const { isAuthorized } = await verifyAdminRole();
    if (!isAuthorized) {
        return { success: false, error: '管理者権限が必要です' };
    }

    try {
        const { settings, rules } = await getLineAutoReplyConfig();
        if (!params.ignoreGlobalToggle && !settings.enabled) {
            return {
                success: true,
                result: {
                    matched: false,
                    rule: null,
                    matchedKeyword: null,
                    renderedReply: null,
                    skippedReason: 'global_disabled',
                },
            };
        }

        if (!params.ignoreGlobalToggle && isWithinQuietHoursJst(settings)) {
            return {
                success: true,
                result: {
                    matched: false,
                    rule: null,
                    matchedKeyword: null,
                    renderedReply: null,
                    skippedReason: 'quiet_hours',
                },
            };
        }

        const matched = matchAutoReplyRule(params.messageText, rules);
        if (!matched.matched || !matched.rule) {
            return {
                success: true,
                result: {
                    matched: false,
                    rule: null,
                    matchedKeyword: null,
                    renderedReply: null,
                    skippedReason: 'no_match',
                },
            };
        }

        const renderedReply = renderAutoReplyMessage(matched.rule.replyText, {
            name: params.sampleCustomerName || 'テスト太郎',
            trialUrl: DEFAULT_TRIAL_URL,
        });

        return {
            success: true,
            result: {
                matched: true,
                rule: matched.rule,
                matchedKeyword: matched.matchedKeyword,
                renderedReply,
                skippedReason: null,
            },
        };
    } catch (e: unknown) {
        return {
            success: false,
            error: e instanceof Error ? e.message : 'シミュレーションに失敗しました',
        };
    }
}

/**
 * 自動返信ルールのテスト送信（厳格ルール: 会員番号0035・テスト太郎様のみに固定）
 */
export async function testSendAutoReplyRuleAction(params: {
    ruleName: string;
    replyText: string;
}): Promise<{
    success: boolean;
    recipient?: string;
    messageText?: string;
    error?: string;
}> {
    const { isAuthorized } = await verifyAdminRole();
    if (!isAuthorized) {
        return { success: false, error: '管理者権限が必要です' };
    }

    if (!params.replyText?.trim()) {
        return { success: false, error: 'テスト送信する本文が空です' };
    }

    try {
        const supabaseAdmin = createAdminClient();
        const { data: testStudent } = await supabaseAdmin
            .from('students')
            .select('id, student_number, full_name, line_user_id')
            .eq('student_number', TEST_TARO_STUDENT_NUMBER)
            .maybeSingle();

        const targetLineUserId = testStudent?.line_user_id || TEST_TARO_FALLBACK_LINE_USER_ID;
        const recipientName = testStudent?.full_name || 'テスト太郎';

        const renderedText = renderAutoReplyMessage(params.replyText, {
            name: recipientName,
            trialUrl: DEFAULT_TRIAL_URL,
        });

        const lineService = new LineService();
        const ok = await lineService.pushMessage(
            targetLineUserId,
            `【自動返信テスト：${params.ruleName || '下書き'}】\n\n${renderedText}`
        );

        if (!ok) {
            return { success: false, error: 'LINE APIでのテスト送信に失敗しました' };
        }

        await recordLineChatMessage({
            lineUserId: targetLineUserId,
            studentId: testStudent?.id || null,
            displayName: recipientName,
            direction: 'outbound',
            senderType: 'system_auto',
            messageType: 'test_preview',
            messageText: renderedText,
            senderLabel: `テスト送信（自動返信：${params.ruleName || '下書き'}）`,
            isRead: true,
            status: 'sent',
            metadata: { is_auto_reply_test: true, student_number: TEST_TARO_STUDENT_NUMBER },
        }).catch(() => undefined);

        return {
            success: true,
            recipient: `${recipientName}（会員番号 ${TEST_TARO_STUDENT_NUMBER}）`,
            messageText: renderedText,
        };
    } catch (e: unknown) {
        return {
            success: false,
            error: e instanceof Error ? e.message : 'テスト送信エラーが発生しました',
        };
    }
}

/**
 * 個別チャット用：会話履歴＋顧客カルテからAI返信案を自動作成
 * （/line-chat と /admin/line-marketing 個別トークの両方から利用可能）
 */
export async function generateAiChatReplyDraftAction(params: {
    lineUserId: string;
    intent?: AiChatReplyIntent;
    customInstruction?: string;
    /** UI側で保持している最新メッセージがある場合に渡せる（省略時はDB取得） */
    recentMessages?: ChatDraftMessageContext[];
    customerName?: string;
    status?: string | null;
    area?: string | null;
    coachName?: string | null;
    planName?: string | null;
    tags?: string[];
    notes?: string | null;
}): Promise<AiChatReplyDraftResult> {
    const { isAuthorized } = await verifyAdminRole();
    if (!isAuthorized) {
        return {
            success: false,
            draftText: '',
            wasAiGenerated: false,
            error: '管理者権限が必要です',
        };
    }

    if (!params.lineUserId?.trim()) {
        return {
            success: false,
            draftText: '',
            wasAiGenerated: false,
            error: '対象のLINEユーザーが選択されていません',
        };
    }

    try {
        let customerName = params.customerName?.trim() || '';
        let status = params.status ?? null;
        let area = params.area ?? null;
        let coachName = params.coachName ?? null;
        let planName = params.planName ?? null;
        const tags = params.tags || [];
        let notes = params.notes ?? null;

        // 足りないプロフィール情報があれば students テーブルから補完
        if (!customerName || !status) {
            const supabaseAdmin = createAdminClient();
            const { data: student } = await supabaseAdmin
                .from('students')
                .select('full_name, status, notes, area, membership_types(name), profiles!students_coach_id_fkey(full_name)')
                .eq('line_user_id', params.lineUserId)
                .maybeSingle();

            if (student) {
                if (!customerName) customerName = student.full_name || 'お客様';
                if (!status) status = student.status || null;
                if (!area) area = (student as { area?: string | null }).area || null;
                if (!notes) notes = student.notes || null;
                const mt = student.membership_types as { name?: string } | { name?: string }[] | null;
                if (!planName) {
                    planName = Array.isArray(mt) ? mt[0]?.name || null : mt?.name || null;
                }
                const coach = student.profiles as { full_name?: string } | { full_name?: string }[] | null;
                if (!coachName) {
                    coachName = Array.isArray(coach) ? coach[0]?.full_name || null : coach?.full_name || null;
                }
            }
        }

        // 直近の会話履歴を取得
        let recentMessages: ChatDraftMessageContext[] = params.recentMessages || [];
        if (recentMessages.length === 0) {
            const history = await getLineChatHistory(params.lineUserId);
            recentMessages = history.slice(-12).map((m) => ({
                direction: m.direction,
                senderLabel: m.sender_label,
                text: m.message_text,
                sentAt: m.created_at,
            }));
        }

        return await generateChatReplyDraftWithAi({
            profile: {
                customerName: customerName || 'お客様',
                status,
                area,
                coachName,
                planName,
                tags,
                notes,
                trialUrl: DEFAULT_TRIAL_URL,
            },
            recentMessages,
            intent: params.intent || 'auto',
            customInstruction: params.customInstruction,
        });
    } catch (e: unknown) {
        return {
            success: false,
            draftText: '',
            wasAiGenerated: false,
            error: e instanceof Error ? e.message : 'AI返信案の生成に失敗しました',
        };
    }
}

/**
 * 受信時に裏側で事前自動作成された返信下書きを取得
 */
export async function getSavedLineReplyDraftAction(lineUserId: string): Promise<{
    success: boolean;
    draft?: SavedLineReplyDraft | null;
    error?: string;
}> {
    const { isAuthorized } = await verifyAdminRole();
    if (!isAuthorized) {
        return { success: false, error: '管理者権限が必要です' };
    }

    if (!lineUserId?.trim()) {
        return { success: true, draft: null };
    }

    try {
        const draft = await getSavedReplyDraft(lineUserId);
        return { success: true, draft };
    } catch (e: unknown) {
        return {
            success: false,
            error: e instanceof Error ? e.message : '返信下書きの取得に失敗しました',
        };
    }
}

/**
 * 事前作成された返信下書きを破棄（削除）する
 */
export async function dismissSavedLineReplyDraftAction(lineUserId: string): Promise<{
    success: boolean;
    error?: string;
}> {
    const { isAuthorized } = await verifyAdminRole();
    if (!isAuthorized) {
        return { success: false, error: '管理者権限が必要です' };
    }

    try {
        await clearSavedReplyDraft(lineUserId);
        return { success: true };
    } catch (e: unknown) {
        return {
            success: false,
            error: e instanceof Error ? e.message : '返信下書きの破棄に失敗しました',
        };
    }
}

/**
 * 自動配信シナリオ・ステップ配信の文面をAIで自動作成
 */
export async function generateAiScenarioMessageAction(params: {
    scenarioName: string;
    objective?: string;
    targetTag?: string;
    currentTemplate?: string;
    instruction?: string;
    availableVariables: string[];
}): Promise<{
    success: boolean;
    messageText?: string;
    wasAiGenerated?: boolean;
    modelUsed?: string;
    fallbackReason?: string;
    error?: string;
}> {
    const { isAuthorized } = await verifyAdminRole();
    if (!isAuthorized) {
        return { success: false, error: '管理者権限が必要です' };
    }

    try {
        const result = await generateScenarioMessageWithAi(params);
        return {
            success: true,
            messageText: result.messageText,
            wasAiGenerated: result.wasAiGenerated,
            modelUsed: result.modelUsed,
            fallbackReason: result.fallbackReason,
        };
    } catch (e: unknown) {
        return {
            success: false,
            error: e instanceof Error ? e.message : '文面のAI生成に失敗しました',
        };
    }
}
