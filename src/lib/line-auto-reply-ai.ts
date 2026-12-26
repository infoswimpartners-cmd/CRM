/**
 * LINE 自動返信ルール／個別チャット返信案／シナリオ文面の AI自動生成エンジン
 *
 * GEMINI_API_KEY が未設定、または外部API障害時にも業務が止まらないよう、
 * 実用的なルールベース・フォールバック文面を必ず返します。
 */

import type {
    AiChatReplyDraftResult,
    AiChatReplyIntent,
    AiGeneratedAutoReplyRuleDraft,
    LineAutoReplyMatchType,
} from '@/types/line-auto-reply';

export const CANDIDATE_MODELS = [
    'gemini-helium',
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
] as const;

const GEMINI_INTERACTIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1/interactions';
const GEMINI_API_REVISION = '2026-05-20';
const DEFAULT_MAX_OUTPUT_TOKENS = 32768;
const REQUEST_TIMEOUT_MS = 20000;

const DEFAULT_TRIAL_URL = 'https://manager.swim-partners.com/trial';

interface GeminiCallResult {
    ok: boolean;
    text: string;
    modelUsed?: string;
    error?: string;
}

/**
 * Interactions API レスポンスから最終の model_output テキストのみを安全に抽出する
 * （thought ステップは除外し、複数 text パートを結合）
 */
export function extractInteractionsOutputText(data: unknown): string {
    if (!data || typeof data !== 'object') return '';
    const record = data as Record<string, unknown>;
    const steps = record.steps;

    if (Array.isArray(steps)) {
        const chunks: string[] = [];
        for (const step of steps) {
            if (!step || typeof step !== 'object') continue;
            const s = step as Record<string, unknown>;
            if (s.type !== 'model_output') continue;
            const content = s.content;
            if (!Array.isArray(content)) continue;
            for (const item of content) {
                if (!item || typeof item !== 'object') continue;
                const c = item as Record<string, unknown>;
                if (typeof c.text === 'string' && (!c.type || c.type === 'text')) {
                    chunks.push(c.text);
                }
            }
        }
        const joined = chunks.join('').trim();
        if (joined) return joined;
    }

    if (typeof record.output_text === 'string' && record.output_text.trim()) {
        return record.output_text.trim();
    }

    return '';
}

/**
 * Gemini Interactions API 呼び出しヘルパー（ヘッダー認証・store: false・モデルフォールバック付き）
 */
async function callGeminiText(params: {
    systemPrompt: string;
    userPrompt: string;
    thinkingLevel?: 'low' | 'medium' | 'high';
    maxOutputTokens?: number;
}): Promise<GeminiCallResult> {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
        return { ok: false, text: '', error: 'GEMINI_API_KEY_NOT_CONFIGURED' };
    }

    let lastError = '';
    for (const model of CANDIDATE_MODELS) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

        try {
            const res = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': apiKey,
                    'Api-Revision': GEMINI_API_REVISION,
                },
                signal: controller.signal,
                body: JSON.stringify({
                    model,
                    system_instruction: params.systemPrompt,
                    input: params.userPrompt,
                    store: false,
                    generation_config: {
                        thinking_level: params.thinkingLevel ?? 'low',
                        max_output_tokens: Math.max(
                            DEFAULT_MAX_OUTPUT_TOKENS,
                            params.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS
                        ),
                    },
                }),
            });
            clearTimeout(timeoutId);

            if (!res.ok) {
                const errBody = await res.text().catch(() => '');
                lastError = `Gemini (${model}) ${res.status}: ${errBody.slice(0, 180)}`;
                continue;
            }

            const data: unknown = await res.json();
            const rawText = extractInteractionsOutputText(data);

            if (rawText) {
                return { ok: true, text: rawText, modelUsed: model };
            }
            lastError = `Gemini (${model}) returned empty text`;
        } catch (err: unknown) {
            clearTimeout(timeoutId);
            lastError = err instanceof Error ? err.message : String(err);
        }
    }

    return { ok: false, text: '', error: lastError || 'GEMINI_FAILED' };
}

/**
 * マークダウンコードブロックや前置き説明を除去してLINE本文に整形する
 */
function stripCodeFence(raw: string): string {
    let text = raw.trim();
    if (text.startsWith('```')) {
        text = text.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '').trim();
    }
    return text.replace(/^(はい、?|承知いたしました[。！\n]*|以下が[^\n]*[：:\n]+)/, '').trim();
}

/**
 * テキストからJSONオブジェクトを安全に抽出する
 */
function extractJsonObject(raw: string): Record<string, unknown> | null {
    const cleaned = stripCodeFence(raw);
    try {
        const parsed = JSON.parse(cleaned);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
        const match = cleaned.match(/\{[\s\S]*\}/);
        if (!match) return null;
        try {
            const parsed = JSON.parse(match[0]);
            return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
        } catch {
            return null;
        }
    }
}

export interface ChatDraftMessageContext {
    direction: 'inbound' | 'outbound';
    senderLabel?: string | null;
    text: string;
    sentAt?: string;
}

export interface ChatDraftProfileContext {
    customerName: string;
    status?: string | null;
    area?: string | null;
    coachName?: string | null;
    planName?: string | null;
    tags?: string[];
    notes?: string | null;
    trialUrl?: string | null;
}

const INTENT_GUIDE_MAP: Record<AiChatReplyIntent, string> = {
    auto: '直前の顧客メッセージの内容と顧客状況を踏まえ、最も自然で丁寧な次の1通を判断して返信してください。',
    warm_consult: '不安や悩みに寄り添い、まずはエリア・希望曜日・目標（お子様／大人）を気軽に返信してもらえるよう案内してください。',
    schedule_guide: 'ご希望の日程・エリア・時間帯を承知した旨と、担当コーチの空き枠を確認して改めて連絡する旨を案内してください。',
    trial_invite: '体験レッスン（60分マンツーマン・税込6,000円、入会金・コーチ交通費0円）をご案内し、体験URLを自然に含めてください。',
    enroll_followup: '体験後またはご検討中の方へ向け、無理な勧誘はせず月2回・月1回・単発などの柔軟な継続プランを簡潔にご案内してください。',
    custom: '管理者の追加指示を最優先して、親切で自然な1対1のLINE返信文を作成してください。',
};

/**
 * Gemini不在・障害時の高品質ルールベース返信ドラフト生成
 */
function buildFallbackChatReplyDraft(params: {
    profile: ChatDraftProfileContext;
    recentMessages: ChatDraftMessageContext[];
    intent: AiChatReplyIntent;
    customInstruction?: string;
}): { draftText: string; summary: string } {
    const name = params.profile.customerName?.trim() || 'お客様';
    const trialUrl = params.profile.trialUrl || DEFAULT_TRIAL_URL;
    const latestInbound = [...params.recentMessages]
        .reverse()
        .find((m) => m.direction === 'inbound')?.text || '';
    const norm = latestInbound.normalize('NFKC').toLowerCase();

    if (params.intent === 'trial_invite' || /体験|予約|申込|申し込/.test(norm)) {
        return {
            summary: '体験レッスンのご案内と申込URL',
            draftText:
                `${name} 様、ご連絡ありがとうございます！Swim Partners事務局です😊\n\n` +
                `体験レッスンは60分マンツーマン（税込6,000円・入会金／コーチ交通費0円）でご案内しております。\n\n` +
                `▼ 体験レッスンの詳細・お申し込みはこちら\n${trialUrl}\n\n` +
                `日程や場所が未定のままでも大丈夫ですので、ご希望のエリアや曜日をこのままチャットでお送りいただく形でもご案内可能です！`,
        };
    }

    if (params.intent === 'enroll_followup' || /料金|値段|費用|プラン|入会|月謝|いく?ら/.test(norm)) {
        return {
            summary: '料金・継続プランの分かりやすいご案内',
            draftText:
                `${name} 様、お問い合わせありがとうございます！Swim Partners事務局です😊\n\n` +
                `継続プランは、ご予定やご予算に合わせて柔軟にお選びいただけます。\n` +
                `・月2回継続（60分）：月額19,000円\n` +
                `・月1回継続（60分）：月額10,000円\n` +
                `・単発受講：年額3,300円＋60分 10,000円\n` +
                `※全プランとも入会金・管理費・コーチ交通費込みです。\n\n` +
                `ご希望のペースやエリアが決まっていなくても、お気軽にご相談くださいね✨`,
        };
    }

    if (params.intent === 'schedule_guide' || /日程|空き|いつ|曜日|土曜|日曜|平日|時間/.test(norm)) {
        return {
            summary: '日程調整・空き枠確認のご案内',
            draftText:
                `${name} 様、メッセージありがとうございます！Swim Partners事務局です😊\n\n` +
                `ご希望の日程について承知いたしました。\n` +
                `担当コーチの空き枠を確認のうえ改めてご提案いたしますので、今しばらくお待ちくださいませ。\n\n` +
                `もし候補日時が他にもございましたら、あわせてお知らせいただけますとスムーズにご案内できます！`,
        };
    }

    if (/プール|場所|エリア|駅|近く|区民|市民|出張/.test(norm)) {
        return {
            summary: '出張可能プールの確認ヒアリング',
            draftText:
                `${name} 様、ご連絡ありがとうございます！Swim Partners事務局です🏊‍♂️\n\n` +
                `区民プールや市民プールなど、ご自宅や最寄り駅から通いやすい温水プールを事務局でお調べしてご提案いたします。\n\n` +
                `差し支えなければ、以下の2点をお教えいただけますでしょうか？\n` +
                `① ご希望のエリア・最寄り駅\n` +
                `② ご対象（お子様／大人）とご希望の曜日・時間帯`,
        };
    }

    if (/キャンセル|振替|変更|休み|体調/.test(norm)) {
        return {
            summary: '日程変更・キャンセルの受付確認',
            draftText:
                `${name} 様、ご連絡ありがとうございます！Swim Partners事務局です。\n\n` +
                `レッスンの変更・キャンセルについて承知いたしました。前日正午までのご連絡は無料で対応しております。\n` +
                `担当コーチへ共有のうえ、振替候補日をご案内いたしますので、ご希望の曜日や時間帯がございましたらお知らせくださいね😊`,
        };
    }

    return {
        summary: '相談内容のヒアリングと丁寧な一次返信',
        draftText:
            `${name} 様、メッセージありがとうございます！Swim Partners事務局です😊\n\n` +
            `お問い合わせいただきありがとうございます。ご状況に合わせて最適なプールと担当コーチをご提案いたしますので、よろしければ以下をお教えいただけますか？\n\n` +
            `① ご希望のエリア・最寄り駅\n` +
            `② お子様／大人・ご希望の曜日や時間帯` +
            (params.customInstruction?.trim() ? `\n\n（補足：${params.customInstruction.trim()}）` : ''),
    };
}

/**
 * 個別トーク画面用：会話履歴＋顧客カルテからAI返信案を自動作成する
 */
export async function generateChatReplyDraftWithAi(params: {
    profile: ChatDraftProfileContext;
    recentMessages: ChatDraftMessageContext[];
    intent?: AiChatReplyIntent;
    customInstruction?: string;
}): Promise<AiChatReplyDraftResult> {
    const intent = params.intent || 'auto';
    const trialUrl = params.profile.trialUrl || DEFAULT_TRIAL_URL;
    const customerName = params.profile.customerName?.trim() || 'お客様';

    const historyLines = params.recentMessages
        .slice(-12)
        .map((m) => {
            const role = m.direction === 'inbound' ? 'お客様' : 'スタッフ/自動';
            return `[${role}] ${m.text}`;
        })
        .join('\n');

    const systemPrompt = `あなたは出張マンツーマン水泳レッスン「Swim Partners（スイムパートナーズ）」の親切で信頼できる専任スタッフです。
公式LINEの1対1チャットで、お客様（${customerName} 様）へ送る返信メッセージの【下書き1通のみ】を作成してください。

【サービス事実情報（誤記禁止）】
- 体験レッスン：60分マンツーマン 税込6,000円（入会金0円・コーチ交通費込み）
- 月2回継続プラン：60分 月額19,000円
- 月1回継続プラン：60分 月額10,000円（入会金・年会費・管理費0円／翌月末まで1回振替可）
- 単発受講：年額3,300円＋60分 10,000円
- キャンセル：前日正午まで無料
- 体験予約URL：${trialUrl}

【文体ルール】
- 過度な敬語・AI臭さ・セールス煽りを排除し、親身で安心感のあるLINE文体にする。
- スマホで読みやすいよう1〜2文ごとに適度に改行する。
- 絵文字は自然かつ控えめ（1〜3個程度）にする。
- 担当コーチの空き状況や未確定の日程・プール利用可否を勝手に断定しない。

【方針】
${INTENT_GUIDE_MAP[intent]}
${params.customInstruction?.trim() ? `\n【管理者からの追加指示】\n${params.customInstruction.trim()}` : ''}

【出力形式（JSONのみ）】
{"summary":"返信の狙い（25文字以内）","draftText":"お客様へそのまま送るLINE返信本文"}`;

    const userPrompt = `【顧客カルテ】
- お名前: ${customerName} 様
- ステータス: ${params.profile.status || '未設定'}
- エリア: ${params.profile.area || '未設定'}
- 担当コーチ: ${params.profile.coachName || '未割当'}
- プラン: ${params.profile.planName || '未設定'}
- タグ: ${(params.profile.tags || []).join(', ') || 'なし'}
- メモ: ${params.profile.notes || 'なし'}

【直近の会話履歴（古い順）】
${historyLines || '（まだ会話履歴はありません）'}

上記の文脈に自然につながる最適な返信案をJSON形式で出力してください。`;

    const result = await callGeminiText({
        systemPrompt,
        userPrompt,
        thinkingLevel: 'low',
    });

    if (result.ok) {
        const parsed = extractJsonObject(result.text);
        const draftText = typeof parsed?.draftText === 'string' ? parsed.draftText.trim() : '';
        if (draftText.length >= 10) {
            return {
                success: true,
                draftText,
                summary:
                    typeof parsed?.summary === 'string' && parsed.summary.trim()
                        ? parsed.summary.trim()
                        : '会話履歴を反映したAI返信案',
                suggestedIntent: intent,
                wasAiGenerated: true,
                modelUsed: result.modelUsed,
            };
        }
    }

    const fallback = buildFallbackChatReplyDraft({
        profile: params.profile,
        recentMessages: params.recentMessages,
        intent,
        customInstruction: params.customInstruction,
    });

    return {
        success: true,
        draftText: fallback.draftText,
        summary: fallback.summary,
        suggestedIntent: intent,
        wasAiGenerated: false,
        fallbackReason: result.error || 'AI応答形式のフォールバック',
    };
}

/**
 * キーワード自動返信ルールのフォールバック自動生成
 */
function buildFallbackAutoReplyRule(prompt: string): Omit<AiGeneratedAutoReplyRuleDraft, 'wasAiGenerated' | 'fallbackReason'> {
    const norm = prompt.normalize('NFKC').toLowerCase();

    if (/料金|値段|費用|価格|いく?ら|月謝|プラン/.test(norm)) {
        return {
            name: '料金・プラン案内（自動生成）',
            description: '料金・プランに関する質問へ自動で分かりやすく返信します。',
            matchType: 'contains',
            keywords: ['料金', '値段', '費用', 'いくら', '月謝', 'プラン', '金額'],
            excludeKeywords: ['領収書', '振込済', '引き落としエラー'],
            replyText:
                '{{name}} 様、お問い合わせありがとうございます！Swim Partners事務局です😊\n\n' +
                '【主な料金プラン（税込・コーチ交通費込み）】\n' +
                '・体験レッスン（60分）：6,000円（入会金0円）\n' +
                '・月2回継続（60分）：月額19,000円\n' +
                '・月1回継続（60分）：月額10,000円\n' +
                '・単発受講：年額3,300円＋60分 10,000円\n\n' +
                'ご希望のエリアやペースがございましたら、ぜひこのまま返信でお教えくださいね。\n' +
                '▼ 体験レッスンの詳細\n{{trial_url}}',
            assignTag: 'inquired',
            priority: 80,
            cooldownMinutes: 120,
        };
    }

    if (/プール|場所|エリア|最寄り|駅|出張|区民|市民/.test(norm)) {
        return {
            name: '出張可能プール・エリア案内（自動生成）',
            description: '利用可能なプールや出張エリアに関する質問へ返信します。',
            matchType: 'contains',
            keywords: ['プール', '場所', 'エリア', '最寄り', '駅', '出張', '区民プール', '市民プール'],
            excludeKeywords: [],
            replyText:
                '{{name}} 様、ご連絡ありがとうございます！Swim Partners事務局です🏊‍♂️\n\n' +
                '区民プールや市民プールなど、個人利用が可能な温水プールへ専属コーチが出張いたします。\n' +
                'お住まいの地域や最寄り駅をお教えいただけましたら、近くで利用しやすい施設を事務局でお調べしてご案内いたします！\n\n' +
                'よろしければ「①最寄り駅 ②お子様/大人 ③希望曜日」をお送りください😊',
            assignTag: 'inquired',
            priority: 75,
            cooldownMinutes: 120,
        };
    }

    if (/体験|予約|申込|申し込/.test(norm)) {
        return {
            name: '体験レッスン予約案内（自動生成）',
            description: '体験レッスンや予約方法についての問い合わせへ返信します。',
            matchType: 'contains',
            keywords: ['体験', '予約', '申し込み', '申込', '試したい', '初回'],
            excludeKeywords: ['キャンセル', '変更'],
            replyText:
                '{{name}} 様、お問い合わせありがとうございます！Swim Partners事務局です✨\n\n' +
                '体験レッスンは60分マンツーマン（税込6,000円）で受講いただけます。\n' +
                '▼ 体験レッスンの詳細・お申し込みはこちら\n{{trial_url}}\n\n' +
                'フォーム入力が難しい場合は、このままチャットで希望エリアと曜日をお送りいただく形でもご案内可能です😊',
            assignTag: 'inquired',
            priority: 85,
            cooldownMinutes: 120,
        };
    }

    if (/キャンセル|振替|変更|休み|体調/.test(norm)) {
        return {
            name: 'キャンセル・日程変更受付（自動生成）',
            description: 'キャンセルや振替・日程変更の連絡へ一次返信します。',
            matchType: 'contains',
            keywords: ['キャンセル', '振替', '日程変更', 'お休み', '体調不良', '熱'],
            excludeKeywords: [],
            replyText:
                '{{name}} 様、ご連絡ありがとうございます！Swim Partners事務局です。\n\n' +
                'ご連絡を確認いたしました。前日正午までのキャンセル・日程変更は無料で承っております。\n' +
                '担当コーチと確認の上、スタッフより折り返しご案内いたしますので少々お待ちくださいませ。',
            assignTag: null,
            priority: 95,
            cooldownMinutes: 60,
        };
    }

    const cleanKeyword = prompt.trim().slice(0, 12) || '相談';
    return {
        name: `${cleanKeyword} 自動返信ルール`,
        description: `「${prompt.trim().slice(0, 40)}」向けの自動返信ルールです。`,
        matchType: 'contains',
        keywords: [cleanKeyword, '相談', '質問'],
        excludeKeywords: [],
        replyText:
            '{{name}} 様、メッセージありがとうございます！Swim Partners事務局です😊\n\n' +
            'お問い合わせ内容を確認のうえ、専任スタッフより順次ご返信いたします。\n' +
            'お急ぎの場合は、ご希望のエリア・曜日・お悩みをあわせてお送りいただけますとスムーズにご案内できます！',
        assignTag: 'inquired',
        priority: 50,
        cooldownMinutes: 120,
    };
}

/**
 * 自然言語プロンプトからキーワード自動返信ルールをAIで自動設計・作成する
 */
export async function generateAutoReplyRuleWithAi(params: {
    prompt: string;
    currentReplyText?: string;
}): Promise<AiGeneratedAutoReplyRuleDraft> {
    const cleanPrompt = params.prompt.trim();
    const systemPrompt = `あなたは「Swim Partners（出張プライベート水泳レッスン）」のLINEマーケティング設計スペシャリストです。
管理者の指示から、公式LINEのキーワード自動返信ルールをJSON形式のみで出力してください。

【サービス事実情報】
- 体験レッスン：60分マンツーマン 税込6,000円（入会金0円・コーチ交通費込み）
- 月2回継続：60分 月額19,000円 / 月1回継続：60分 月額10,000円 / 単発：年額3,300円＋60分 10,000円
- キャンセル：前日正午まで無料
- 差し込み変数：{{name}}（お客様名）、{{trial_url}}（体験予約URL）

【出力JSONスキーマ（余計な文字禁止）】
{
  "name": "ルール名（24文字以内）",
  "description": "いつ・何に返信するか（60文字以内）",
  "matchType": "contains",
  "keywords": ["表記ゆれ含むキーワードを5〜10個"],
  "excludeKeywords": ["誤爆を避けたい除外語を0〜4個"],
  "replyText": "スマホで読みやすく温かいLINE返信文（{{name}} を使用、必要に応じ {{trial_url}}）",
  "assignTag": "inquired または null",
  "priority": 70,
  "cooldownMinutes": 120
}`;

    const userPrompt = params.currentReplyText?.trim()
        ? `【作成・改善の指示】\n${cleanPrompt}\n\n【現在の返信文案】\n${params.currentReplyText.trim()}`
        : `【作成したい自動返信ルール】\n${cleanPrompt}`;

    const result = await callGeminiText({
        systemPrompt,
        userPrompt,
        thinkingLevel: 'low',
    });

    if (result.ok) {
        const parsed = extractJsonObject(result.text);
        if (parsed && typeof parsed.replyText === 'string' && Array.isArray(parsed.keywords)) {
            const matchTypeRaw = parsed.matchType;
            const matchType: LineAutoReplyMatchType =
                matchTypeRaw === 'exact' || matchTypeRaw === 'regex' ? matchTypeRaw : 'contains';
            const keywords = parsed.keywords
                .map((k) => String(k || '').trim())
                .filter(Boolean)
                .slice(0, 15);
            const excludeKeywords = Array.isArray(parsed.excludeKeywords)
                ? parsed.excludeKeywords.map((k) => String(k || '').trim()).filter(Boolean).slice(0, 8)
                : [];
            const priorityNum = Number(parsed.priority);
            const cooldownNum = Number(parsed.cooldownMinutes);

            if (keywords.length > 0 && parsed.replyText.trim().length > 10) {
                return {
                    name: typeof parsed.name === 'string' && parsed.name.trim()
                        ? parsed.name.trim().slice(0, 40)
                        : 'AI作成 自動返信ルール',
                    description: typeof parsed.description === 'string'
                        ? parsed.description.trim().slice(0, 120)
                        : '',
                    matchType,
                    keywords,
                    excludeKeywords,
                    replyText: parsed.replyText.trim(),
                    assignTag: typeof parsed.assignTag === 'string' && parsed.assignTag.trim()
                        ? parsed.assignTag.trim()
                        : null,
                    priority: Number.isFinite(priorityNum) ? Math.min(100, Math.max(1, Math.round(priorityNum))) : 70,
                    cooldownMinutes: Number.isFinite(cooldownNum)
                        ? Math.min(1440, Math.max(0, Math.round(cooldownNum)))
                        : 120,
                    wasAiGenerated: true,
                    modelUsed: result.modelUsed,
                };
            }
        }
    }

    const fallback = buildFallbackAutoReplyRule(cleanPrompt);
    return {
        ...fallback,
        wasAiGenerated: false,
        fallbackReason: result.error || 'AI応答形式のフォールバック',
    };
}

/**
 * 自動配信シナリオ／ステップ配信の文面をAIで自動作成・改善する
 */
export async function generateScenarioMessageWithAi(params: {
    scenarioName: string;
    objective?: string;
    targetTag?: string;
    currentTemplate?: string;
    instruction?: string;
    availableVariables: string[];
}): Promise<{
    success: boolean;
    messageText: string;
    suggestedTitle?: string;
    wasAiGenerated: boolean;
    modelUsed?: string;
    fallbackReason?: string;
}> {
    const varsText = params.availableVariables.length > 0
        ? params.availableVariables.join(', ')
        : '{{name}}, {{trial_url}}';

    const systemPrompt = `あなたは「Swim Partners（出張プライベート水泳レッスン）」のLINECRMライターです。
自動配信シナリオ・ステップ配信で送信する、AI臭・テンプレ臭のない温かいLINE文面を作成してください。

【厳守ルール】
- 利用可能な変数（${varsText}）のうち必要なものをそのまま表記崩れなく残す。
- 過度なビジネス敬語・煽り文句は禁止。
- スマホで読みやすい1〜2文ごとの改行、絵文字は適度に2〜4個。
- 出力は送信するLINE本文のみ（前置き・解説・Markdownコードブロックは禁止）。`;

    const userPrompt = `【シナリオ名】${params.scenarioName}
${params.targetTag ? `【対象タグ】${params.targetTag}\n` : ''}${params.objective ? `【目的】${params.objective}\n` : ''}${params.instruction ? `【作成・改善の指示】${params.instruction}\n` : ''}${params.currentTemplate ? `【現在の文面】\n${params.currentTemplate}` : ''}`;

    const result = await callGeminiText({
        systemPrompt,
        userPrompt,
        thinkingLevel: 'low',
    });

    if (result.ok) {
        const cleaned = stripCodeFence(result.text);
        if (cleaned.length >= 20) {
            return {
                success: true,
                messageText: cleaned,
                wasAiGenerated: true,
                modelUsed: result.modelUsed,
            };
        }
    }

    const baseNameVar = params.availableVariables.find((v) => v.includes('name')) || '{{name}}';
    const baseUrlVar =
        params.availableVariables.find((v) => v.includes('enroll_url')) ||
        params.availableVariables.find((v) => v.includes('form_url')) ||
        params.availableVariables.find((v) => v.includes('trial_url')) ||
        '';
    const fallbackText =
        `${baseNameVar} 様、Swim Partners事務局です😊\n\n` +
        `${params.scenarioName}のご案内をお送りいたします。\n` +
        (params.instruction?.trim() ? `${params.instruction.trim()}\n\n` : '\n') +
        `日程やプール選びについて気になることがございましたら、このLINEチャットへそのままお気軽にご返信くださいね🏊‍♂️` +
        (baseUrlVar ? `\n\n▼ 詳細・お手続きはこちら\n${baseUrlVar}` : '');

    return {
        success: true,
        messageText: params.currentTemplate?.trim() ? `${params.currentTemplate.trim()}\n\n（※補足：${params.instruction?.trim() || 'お気軽にこのチャットへご返信ください😊'}）` : fallbackText,
        wasAiGenerated: false,
        fallbackReason: result.error || 'AI未設定のため標準テンプレートを適用',
    };
}
