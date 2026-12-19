import { createAdminClient } from '@/lib/supabase/admin'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import { getOfficialLineAccessTokenSync } from '@/lib/line-official-token'
import { lineService } from '@/lib/line'
import {
    buildAreaPromptMessage,
    buildAreaSelectedReplyMessage,
    matchRecentLineClickForFollow,
} from '@/lib/line-follow-attribution'

const OFFICIAL_BOT_USER_ID = 'U97d99b9c221da2a8232e81e79f1b1bd9'
const OFFICIAL_BOT_BASIC_ID = '@607ekntf'

export interface StepLeadState {
    line_user_id: string
    display_name: string | null
    status: 'friend_only' | 'inquired' | 'applied' | 'trial_done' | 'active' | 'withdrawn'
    step_stage: number // 0: 未送信, 1: 24h送信済, 2: 72h送信済, 3: 120h送信済, -1: 停止
    followed_at: string
    next_send_at: string | null
    last_sent_at: string | null
    is_blocked: boolean
    notes?: string
    // 流入元・エリア情報
    source_page?: string | null
    source_position?: string | null
    source_type?: string | null
    source_button_label?: string | null
    source_utm?: string | null
    source_confidence?: 'high' | 'ambiguous' | 'none' | null
    estimated_area?: string | null
    selected_area?: string | null
    area_selected_at?: string | null
}

export interface StepMessageTemplate {
    title: string
    delay_hours: number
    body: string
    is_active: boolean
}

export interface StepTemplatesConfig {
    step1: StepMessageTemplate
    step2: StepMessageTemplate
    step3: StepMessageTemplate
    /** Geminiによる人間らしい自然な文章生成（AI・テンプレ臭排除）を有効にするか（デフォルトtrue） */
    gemini_naturalize_enabled?: boolean
    /** 自然化生成における追加指示・トーン指定（任意） */
    gemini_instructions?: string
}

export const DEFAULT_STEP_TEMPLATES: StepTemplatesConfig = {
    gemini_naturalize_enabled: true,
    gemini_instructions: '過度な敬語や定型文・AI臭さを完全に排除し、専任スタッフがLINEで親身に話しかけているような温かいトーンにしてください。',
    step1: {
        title: 'Day 1 (24時間後・18:00): 場所と日程の不安解消',
        delay_hours: 24,
        is_active: true,
        body: `{name} 様、昨日はSwim Partners公式LINEへのご登録ありがとうございます！事務局です😊

「近くに使えるプールがあるか分からない…」
「平日の夕方や土日でもレッスンできるのかな？」
と迷われていませんか？🏊‍♂️

当スクールでは、ご自宅近くの区民プールや市民プールなど、出張可能な施設を事務局でお調べしてご提案いたします！
わざわざ遠くのスイミングスクールまで送迎する必要がなく、土日や平日の夕方など、ご都合の良い日時・場所に合わせて調整が可能です✨

まずは一度、お近くのプールで体験してみませんか？
気になるプールがある場合や場所のご相談も、このチャットでお気軽にお尋ねくださいね。

▼体験レッスンの詳細・空き状況はこちら
{trial_url}`
    },
    step2: {
        title: 'Day 2 (72時間後・18:00): 悩みへの共感と安心感（大人・子ども両対応）',
        delay_hours: 72,
        is_active: true,
        body: `こんにちは！Swim Partners事務局です✨

水泳について、こんなお悩みはありませんか？

【お子様のお悩み】
・水に顔をつけるのが怖くて泣いてしまう…
・集団スクールの進級テストで半年以上合格できない…
・周りの目が気になってレッスンに集中できない…

【大人の方のお悩み】
・クロールで息継ぎがうまくできず、25m泳ぎ切れない…
・ブランクがあって水泳を再開したいけれど、基礎から見直したい…
・自分のペースに合わせたフォーム改善の指導を受けたい…

Swim Partnersのマンツーマン個人指導なら、お子様から大人の方まで、一人ひとりの表情や苦手なポイントに専属コーチが1対1でじっくり寄り添います。
周りを気にせず無理のないペースで進められるので、「できた！」という実感と楽しさを実感していただけます😊

まずは体験レッスンで、その違いを体感してみませんか？
▼体験レッスンのお申し込みはこちら
{trial_url}`
    },
    step3: {
        title: 'Day 3 (120時間後・18:00): チャット直通ルート（フォーム離脱者の回収）',
        delay_hours: 120,
        is_active: true,
        body: `Swim Partners事務局です！

「申し込みフォームの日程入力が少し手間に感じる…」
「どのプールを選べばいいか分からず迷っている」
という方へ💡

お申し込みフォームを開かなくても大丈夫です！
このLINEチャットにそのまま、以下の2点を送っていただくだけで、事務局が最適なコーチ・空き枠をお調べいたします。

-----------------------------
① ご希望の曜日や時間帯（例: 土曜午前、平日17時以降など）:
② 現在のお悩みやご要望（例: 小1で顔つけから、大人のクロール改善など）:
-----------------------------
※ご希望のエリアや最寄り駅があれば、あわせてお教えください。

メッセージをいただきましたら、担当スタッフより折り返しご案内いたします。
ご質問だけでも大歓迎ですので、ぜひお気軽にこのチャットへご返信くださいね😊`
    }
}

/**
 * 友だち追加日時（followedAt）を基準に、指定ステップの目標配信日時（JST）を算出する
 * Day 1: 追加翌日の 18:00 JST
 * Day 2: 追加3日後の 18:00 JST
 * Day 3: 追加5日後の 18:00 JST
 */
export function calculateTargetSendTime(followedAt: string, targetStage: 1 | 2 | 3): string {
    const followedDate = new Date(followedAt)
    // JSTでの年月日を取得
    const jstStr = followedDate.toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })
    const jstDate = new Date(jstStr)
    const year = jstDate.getFullYear()
    const month = jstDate.getMonth()
    const day = jstDate.getDate()

    let addDays = 1
    let targetHourJst = 18
    if (targetStage === 1) {
        addDays = 1
        targetHourJst = 18
    } else if (targetStage === 2) {
        addDays = 3
        targetHourJst = 18
    } else if (targetStage === 3) {
        addDays = 5
        targetHourJst = 18
    }

    // JST基準で addDays 日後の targetHourJst:00 を作成 (UTC = JST - 9時間)
    let targetUtc = new Date(Date.UTC(year, month, day + addDays, targetHourJst - 9, 0, 0))

    // 万が一 targetUtc が followedDate 以前の場合（同日かつ指定時間を過ぎていた場合など）は翌日に繰り延べ
    if (targetUtc.getTime() <= followedDate.getTime()) {
        targetUtc = new Date(Date.UTC(year, month, day + addDays + 1, targetHourJst - 9, 0, 0))
    }

    return targetUtc.toISOString()
}

/**
 * データベース（app_configs）からステップ配信テンプレートを取得
 */
export async function getStepMessageTemplates(): Promise<StepTemplatesConfig> {
    const supabase = createAdminClient()
    try {
        const { data } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'line_step_templates')
            .maybeSingle()

        if (data?.value) {
            const parsed = JSON.parse(data.value)
            return {
                gemini_naturalize_enabled: parsed.gemini_naturalize_enabled !== undefined ? parsed.gemini_naturalize_enabled : true,
                gemini_instructions: parsed.gemini_instructions || DEFAULT_STEP_TEMPLATES.gemini_instructions,
                step1: { ...DEFAULT_STEP_TEMPLATES.step1, ...parsed.step1 },
                step2: { ...DEFAULT_STEP_TEMPLATES.step2, ...parsed.step2 },
                step3: { ...DEFAULT_STEP_TEMPLATES.step3, ...parsed.step3 }
            }
        }
    } catch (e) {
        console.error('[Official LINE Step] Failed to load templates config:', e)
    }
    return DEFAULT_STEP_TEMPLATES
}

/**
 * ステップ配信テンプレートをデータベース（app_configs）に保存
 */
export async function saveStepMessageTemplates(templates: StepTemplatesConfig): Promise<boolean> {
    const supabase = createAdminClient()
    try {
        const { error } = await supabase
            .from('app_configs')
            .upsert({
                key: 'line_step_templates',
                value: JSON.stringify(templates),
                description: '公式LINEステップ配信メッセージテンプレート設定',
                updated_at: new Date().toISOString()
            })
        return !error
    } catch (e) {
        console.error('[Official LINE Step] Failed to save templates config:', e)
        return false
    }
}

/**
 * 事務局公式LINE宛てのメッセージをプッシュ送信するヘルパー
 */
async function pushOfficialLineMessage(toUserId: string, text: string): Promise<boolean> {
    const accessToken = getOfficialLineAccessTokenSync()
    if (!accessToken || !toUserId) return false

    try {
        const response = await fetch('https://api.line.me/v2/bot/message/push', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${accessToken}`
            },
            body: JSON.stringify({
                to: toUserId,
                messages: [{ type: 'text', text }]
            })
        })

        if (!response.ok) {
            const err = await response.json().catch(() => ({}))
            console.error('[Official LINE Step] Push message failed:', err)
            return false
        }
        return true
    } catch (e) {
        console.error('[Official LINE Step] Network error pushing message:', e)
        return false
    }
}

/**
 * 送信先のボットが事務局公式LINE（会社代表アカウント）かどうか判定
 */
export function isOfficialBotDestination(destination: string): boolean {
    if (!destination) return false
    const clean = destination.trim().toLowerCase()
    return clean === OFFICIAL_BOT_USER_ID.toLowerCase() || 
           clean === OFFICIAL_BOT_BASIC_ID.toLowerCase() ||
           clean === OFFICIAL_BOT_BASIC_ID.replace('@', '').toLowerCase()
}

/**
 * 事務局公式LINEのステップ配信状態を取得
 */
export async function getStepLeadState(lineUserId: string): Promise<StepLeadState | null> {
    const supabase = createAdminClient()
    const configKey = `line_step:${lineUserId}`

    const { data } = await supabase
        .from('app_configs')
        .select('value')
        .eq('key', configKey)
        .maybeSingle()

    if (!data?.value) return null
    try {
        return JSON.parse(data.value) as StepLeadState
    } catch {
        return null
    }
}

/**
 * 事務局公式LINEのステップ配信状態を保存
 */
export async function saveStepLeadState(state: StepLeadState): Promise<void> {
    const supabase = createAdminClient()
    const configKey = `line_step:${state.line_user_id}`

    await supabase.from('app_configs').upsert({
        key: configKey,
        value: JSON.stringify(state),
        description: `LINE公式ステップ配信状態: ${state.display_name || state.line_user_id} (${state.status})`,
        updated_at: new Date().toISOString()
    })
}

/**
 * 管理者専用「公式ラインチャットグループ」のGoogle Chat Webhook URLを解決する共通ヘルパー
 */
async function resolveOfficialLineGoogleChatWebhook(supabase: any): Promise<string | null> {
    // 1. 管理者設定（email_triggers: line_schedule_detected）を第一優先で参照
    const { data: adminTrigger } = await supabase
        .from('email_triggers')
        .select('google_chat_webhook_url, google_chat_enabled')
        .eq('id', 'line_schedule_detected')
        .maybeSingle()

    if (adminTrigger && adminTrigger.google_chat_enabled !== false && adminTrigger.google_chat_webhook_url) {
        return adminTrigger.google_chat_webhook_url
    }

    // 2. 未設定の場合、google_chat_webhooksの「公式ラインチャットグループ」をフォールバック検索
    const { data: defaultWebhook } = await supabase
        .from('google_chat_webhooks')
        .select('webhook_url')
        .or('space_name.ilike.%公式ライン%,space_name.ilike.%日程調整%')
        .eq('active', true)
        .limit(1)
        .maybeSingle()

    if (defaultWebhook?.webhook_url) {
        return defaultWebhook.webhook_url
    }

    // 3. 環境変数を最終フォールバック
    return process.env.GOOGLE_CHAT_WEBHOOK_URL || null
}

/**
 * 体験申込フォーム（LIFF優先）のURLを取得するヘルパー
 */
function getTrialFormUrl(): string {
    const appUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://manager.swim-partners.com'
    const trialLiffId = process.env.NEXT_PUBLIC_TRIAL_LIFF_ID || process.env.NEXT_PUBLIC_LIFF_ID || '2009159689-dWjvcfS7'
    return trialLiffId ? `https://liff.line.me/${trialLiffId}` : `${appUrl}/trial`
}

/**
 * 事務局公式LINEのフォロー（友だち追加）イベントを処理
 */
export async function handleOfficialLineFollow(
    lineUserId: string,
    displayName?: string | null,
    options?: { replyToken?: string | null }
): Promise<void> {
    const supabase = createAdminClient()

    // 1. 既存の生徒データがあるか確認
    const { data: existingStudent } = await supabase
        .from('students')
        .select('id, status, full_name')
        .eq('line_user_id', lineUserId)
        .maybeSingle()

    const now = new Date()
    const followedAt = now.toISOString()

    // 既に生徒として登録済み（申込済、体験済、入会済、退会済）の場合
    if (existingStudent && existingStudent.status && existingStudent.status !== 'friend_only') {
        const state: StepLeadState = {
            line_user_id: lineUserId,
            display_name: displayName || existingStudent.full_name,
            status: existingStudent.status as any,
            step_stage: -1, // 配信対象外
            followed_at: followedAt,
            next_send_at: null,
            last_sent_at: null,
            is_blocked: false
        }
        await saveStepLeadState(state)
        console.log(`[Official LINE Step] Followed by existing student (${existingStudent.full_name}, status: ${existingStudent.status}). Step reminders skipped.`)
        return
    }

    // 2. /go/line および /api/line-click の直近未マッチクリックと時間照合（5分以内）
    const attribution = await matchRecentLineClickForFollow(lineUserId, 5)
    const matchedClick = attribution.click
    const utmParts: string[] = []
    if (matchedClick?.utm_source) utmParts.push(`source=${matchedClick.utm_source}`)
    if (matchedClick?.utm_medium) utmParts.push(`medium=${matchedClick.utm_medium}`)
    if (matchedClick?.utm_campaign) utmParts.push(`campaign=${matchedClick.utm_campaign}`)
    const sourceUtm = utmParts.length > 0 ? utmParts.join(', ') : null

    // 新規未申込リードの場合（Day 1: 追加翌日 18:00 にStep 1配信をセット）
    const nextSendAt = calculateTargetSendTime(followedAt, 1)
    const state: StepLeadState = {
        line_user_id: lineUserId,
        display_name: displayName || 'LINE友だち',
        status: 'friend_only',
        step_stage: 0,
        followed_at: followedAt,
        next_send_at: nextSendAt,
        last_sent_at: null,
        is_blocked: false,
        source_page: matchedClick?.page_path || null,
        source_position: matchedClick?.cta_position || null,
        source_type: matchedClick?.cta_type || null,
        source_button_label: matchedClick?.button_label || null,
        source_utm: sourceUtm,
        source_confidence: attribution.confidence,
        estimated_area: attribution.estimatedArea,
    }
    await saveStepLeadState(state)

    // CRMの students テーブルにも「LINE友だち追加のみ」として連携登録
    const initialNoteLines = ['公式LINE友だち追加（未申込）']
    if (attribution.matched) {
        initialNoteLines.push(`【流入元】${attribution.sourceSummary}`)
    }
    if (sourceUtm) {
        initialNoteLines.push(`【流入UTM】${sourceUtm}`)
    }
    if (attribution.estimatedArea) {
        initialNoteLines.push(`【推定エリア】${attribution.estimatedArea}`)
    }
    const initialNotes = initialNoteLines.join('\n')

    if (!existingStudent) {
        const { error: insertErr } = await supabase
            .from('students')
            .insert({
                full_name: displayName || '公式LINE友だち',
                line_user_id: lineUserId,
                status: 'friend_only',
                notes: initialNotes
            })
        if (insertErr) {
            console.error('[Official LINE Step] Failed to insert student as friend_only:', insertErr)
        } else {
            console.log(`[Official LINE Step] Registered new student record as friend_only: ${displayName || lineUserId}`)
        }
    } else if (existingStudent.status === 'friend_only') {
        await supabase
            .from('students')
            .update({ status: 'friend_only' })
            .eq('id', existingStudent.id)
    }

    // 3. 友だち追加直後の「1タップ・エリア選択」QuickReply を自動送信（Reply API優先・失敗時Pushフォールバック）
    let areaPromptSent = false
    try {
        const { data: promptConfig } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'line_area_prompt_enabled')
            .maybeSingle()

        const isPromptEnabled = promptConfig?.value !== 'false'
        if (isPromptEnabled) {
            const officialToken = getOfficialLineAccessTokenSync()
            const promptMessage = buildAreaPromptMessage(displayName)
            let sent = false
            if (options?.replyToken) {
                sent = await lineService.replyMessages(options.replyToken, [promptMessage], officialToken)
            }
            if (!sent) {
                sent = await lineService.pushMessages(lineUserId, [promptMessage], officialToken)
            }
            areaPromptSent = sent

            if (sent) {
                const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                await recordLineChatMessage({
                    lineUserId,
                    displayName: displayName || '公式LINEユーザー',
                    direction: 'outbound',
                    senderType: 'system_auto',
                    messageType: 'text',
                    messageText: promptMessage.text,
                    senderLabel: 'エリア確認自動送信',
                    isRead: true,
                    status: 'sent',
                })
            }
        }
    } catch (promptErr) {
        console.error('[Official LINE Step] Failed to send 1-tap area prompt:', promptErr)
    }

    // 4. 管理者専用「公式ラインチャットグループ」へ友だち追加通知
    const webhookUrl = await resolveOfficialLineGoogleChatWebhook(supabase)

    if (webhookUrl) {
        const areaDisplay = attribution.estimatedArea
            ? attribution.estimatedArea
            : (areaPromptSent ? '不明（1タップ確認を自動送信済み）' : '不明')
        const utmLine = sourceUtm ? `・流入UTM: ${sourceUtm}\n` : ''

        const chatMessage = `🤝 *【公式LINE 友だち追加通知】新しい友だちが追加されました*\n` +
                            `・お名前 / LINE表示名: ${displayName || '公式LINEユーザー'} 様\n` +
                            `・LINE ID: \`${lineUserId}\`\n` +
                            `・追加日時: ${new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}\n` +
                            `・流入ページ・ボタン: ${attribution.sourceSummary}\n` +
                            utmLine +
                            `・推定エリア: ${areaDisplay}\n` +
                            `・ステータス: LINE友だち追加のみ（未申込）\n` +
                            `・ステップ配信: 翌日18:00にStep 1（出張プール案内）を自動配信予定\n` +
                            `\n` +
                            `▼ 管理画面で確認:\n` +
                            `https://manager.swim-partners.com/admin/line-monitoring`
        try {
            await sendGoogleChatMessage(webhookUrl, chatMessage)
            console.log(`[Official LINE Step] Follow notification sent to Google Chat for ${displayName || lineUserId}`)
        } catch (e) {
            console.error('[Official LINE Step] Failed to notify Google Chat on follow:', e)
        }
    }
}

/**
 * 1タップ・エリア選択（postback: action=select_area）の回答を処理
 * ※エリア選択のみでは未申込のためステップ配信は停止しない
 */
export async function handleOfficialLineAreaSelected(
    lineUserId: string,
    area: string,
    displayName?: string | null,
    options?: { replyToken?: string | null }
): Promise<void> {
    const supabase = createAdminClient()
    const nowIso = new Date().toISOString()

    // 1. StepLeadState に確定エリアを保存
    const state = await getStepLeadState(lineUserId)
    if (state) {
        state.selected_area = area
        state.area_selected_at = nowIso
        if (displayName && !state.display_name) {
            state.display_name = displayName
        }
        await saveStepLeadState(state)
    }

    // 2. students テーブルの notes に【希望エリア】を追記または既存行を置換
    const { data: student } = await supabase
        .from('students')
        .select('id, notes, full_name')
        .eq('line_user_id', lineUserId)
        .maybeSingle()

    if (student) {
        const currentNotes = student.notes || ''
        const areaLine = `【希望エリア】${area}`
        const updatedNotes = /【希望エリア】[^\n]*/.test(currentNotes)
            ? currentNotes.replace(/【希望エリア】[^\n]*/, areaLine)
            : (currentNotes ? `${currentNotes}\n${areaLine}` : areaLine)

        const { error: updateErr } = await supabase
            .from('students')
            .update({ notes: updatedNotes })
            .eq('id', student.id)

        if (updateErr) {
            console.error('[Official LINE Step] Failed to update student notes with selected area:', updateErr)
        }
    }

    // 3. LINEタグ（area:...）付与と行動監視ログ記録
    // ※line_user_tags の CHECK 制約に適合するよう category は 'custom' を指定
    try {
        const { addTagToUser, recordUserActivity } = await import('@/lib/line-tracking-service')
        await addTagToUser(lineUserId, `area:${area}`, {
            category: 'custom',
            displayName: displayName || student?.full_name || undefined,
            studentId: student?.id || undefined,
            metadata: { area, selected_at: nowIso },
        })
        await recordUserActivity({
            lineUserId,
            displayName: displayName || student?.full_name || undefined,
            activityType: 'postback',
            activityTitle: '希望エリアを選択しました',
            activityDetail: area,
            metadata: { action: 'select_area', area },
        })
    } catch (trackErr) {
        console.error('[Official LINE Step] Failed to record area selection tag/activity:', trackErr)
    }

    // 4. 個別チャット履歴に受信記録
    try {
        const { recordLineChatMessage } = await import('@/lib/line-chat-service')
        await recordLineChatMessage({
            lineUserId,
            displayName: displayName || student?.full_name || null,
            direction: 'inbound',
            senderType: 'user',
            messageType: 'text',
            messageText: `【希望エリア選択】${area}`,
            senderLabel: displayName ? `${displayName} (エリア回答)` : '希望エリア回答',
            isRead: true,
            status: 'received',
        })
    } catch (chatInErr) {
        console.error('[Official LINE Step] Failed to record inbound area selection message:', chatInErr)
    }

    // 5. お礼＆最寄り駅/体験予約案内を返信（Reply API優先・失敗時Pushフォールバック）
    try {
        const officialToken = getOfficialLineAccessTokenSync()
        const replyMsg = buildAreaSelectedReplyMessage(area, getTrialFormUrl())
        let replied = false
        if (options?.replyToken) {
            replied = await lineService.replyMessages(options.replyToken, [replyMsg], officialToken)
        }
        if (!replied) {
            replied = await lineService.pushMessages(lineUserId, [replyMsg], officialToken)
        }
        if (replied) {
            const { recordLineChatMessage } = await import('@/lib/line-chat-service')
            await recordLineChatMessage({
                lineUserId,
                displayName: displayName || student?.full_name || null,
                direction: 'outbound',
                senderType: 'system_auto',
                messageType: 'text',
                messageText: replyMsg.text,
                senderLabel: 'エリア回答お礼（自動返信）',
                isRead: true,
                status: 'sent',
            })
        }
    } catch (replyErr) {
        console.error('[Official LINE Step] Failed to send area selected reply:', replyErr)
    }

    // 6. 管理者専用 Google Chat へ確定エリア通知を送信
    const webhookUrl = await resolveOfficialLineGoogleChatWebhook(supabase)
    if (webhookUrl) {
        const sourceLine = state?.source_page
            ? `・流入元: ${state.source_page}${state.source_position ? ` (${state.source_position})` : ''}\n`
            : ''
        const chatMessage = `📍 *【公式LINE 希望エリア回答】お客様がエリアを選択しました*\n` +
                            `・お名前 / LINE表示名: ${displayName || student?.full_name || '公式LINEユーザー'} 様\n` +
                            `・LINE ID: \`${lineUserId}\`\n` +
                            `・回答エリア: *${area}*\n` +
                            sourceLine +
                            `・回答日時: ${new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}\n` +
                            `\n` +
                            `▼ 管理画面で確認:\n` +
                            `https://manager.swim-partners.com/admin/line-monitoring`
        try {
            await sendGoogleChatMessage(webhookUrl, chatMessage)
            console.log(`[Official LINE Step] Area selection notification sent to Google Chat for ${displayName || lineUserId}: ${area}`)
        } catch (notifyErr) {
            console.error('[Official LINE Step] Failed to notify Google Chat on area selection:', notifyErr)
        }
    }
}

/**
 * 事務局公式LINEのアンフォロー（ブロック）イベントを処理
 */
export async function handleOfficialLineUnfollow(lineUserId: string): Promise<void> {
    const state = await getStepLeadState(lineUserId)
    if (state) {
        state.is_blocked = true
        state.step_stage = -1
        state.next_send_at = null
        await saveStepLeadState(state)
    }

    // 体験後ステップ配信が進行中であれば停止する
    try {
        const { stopTrialStepProgressForUser } = await import('@/lib/line-marketing-service')
        await stopTrialStepProgressForUser({
            lineUserId,
            reason: 'stopped_by_unfollow',
        })
    } catch (trialStopErr) {
        console.error('[Official LINE Step] Failed to stop trial step progress on unfollow:', trialStopErr)
    }

    console.log(`[Official LINE Step] Official bot unfollowed/blocked by ${lineUserId}. Step stopped.`)
}

/**
 * ユーザーからのメッセージ受信時にステップ配信を即時停止＆管理者通知
 */
export async function handleOfficialLineMessage(lineUserId: string, messageText: string, displayName?: string | null): Promise<void> {
    const supabase = createAdminClient()
    const state = await getStepLeadState(lineUserId)

    // 0. 1対1個別チャット履歴にユーザーからの受信メッセージを永続保存
    try {
        const { recordLineChatMessage } = await import('@/lib/line-chat-service')
        await recordLineChatMessage({
            lineUserId,
            displayName: displayName || state?.display_name || null,
            direction: 'inbound',
            senderType: 'user',
            messageType: 'text',
            messageText,
            senderLabel: displayName || state?.display_name || '公式LINEユーザー',
            isRead: false,
            status: 'received',
            metadata: { is_official_bot: true },
        })
    } catch (chatErr) {
        console.error('[Official LINE Step] Failed to record inbound chat message:', chatErr)
    }

    // もしステップ配信対象中であれば即座に停止
    if (state && (state.step_stage >= 0 || state.status === 'friend_only')) {
        state.status = 'inquired' // 問い合わせ・相談中へ
        state.step_stage = -1    // 配信停止
        state.next_send_at = null
        await saveStepLeadState(state)

        // studentsテーブルも「問い合わせ・相談中」に更新
        await supabase
            .from('students')
            .update({ status: 'inquired' })
            .eq('line_user_id', lineUserId)

        console.log(`[Official LINE Step] User message received from ${displayName || lineUserId}. Status changed to inquired & step reminder stopped!`)
    }

    // 体験後ステップ配信が進行中であれば即座に停止（やり取り開始後の誤送信防止）
    try {
        const { stopTrialStepProgressForUser } = await import('@/lib/line-marketing-service')
        await stopTrialStepProgressForUser({
            lineUserId,
            reason: 'stopped_by_user_reply',
        })
    } catch (trialStopErr) {
        console.error('[Official LINE Step] Failed to stop trial step progress on user message:', trialStopErr)
    }

    // 管理者専用「公式ラインチャットグループ」へ相談検知通知
    const webhookUrl = await resolveOfficialLineGoogleChatWebhook(supabase)

    if (webhookUrl) {
        const chatMessage = `💬 *【公式ラインチャットグループ通知】見込み客からメッセージを受信しました*\n` +
                            `・顧客名: ${displayName || '公式LINEユーザー'} 様\n` +
                            `・LINE ID: \`${lineUserId}\`\n` +
                            `・受信内容:\n「${messageText}」\n` +
                            `・対応状況: 自動ステップ配信を停止し、ステータスを「問い合わせ・相談中」に更新しました。\n` +
                            `・検知日時: ${new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}\n` +
                            `※LINE公式アカウント管理画面にて有人チャット対応をお願いします。`
        try {
            await sendGoogleChatMessage(webhookUrl, chatMessage)
        } catch (e) {
            console.error('[Official LINE Step] Failed to notify Google Chat:', e)
        }
    }
}

/**
 * ステップ配信を外部から即時停止するヘルパー（体験申込時やCRMでの手動変更時）
 */
export async function stopStepReminderForUser(lineUserId: string, newStatus: string = 'applied', newDisplayName?: string): Promise<void> {
    const state = await getStepLeadState(lineUserId)
    if (state) {
        state.status = newStatus as any
        if (newDisplayName && newDisplayName.trim()) {
            state.display_name = newDisplayName.trim()
        }
        state.step_stage = -1
        state.next_send_at = null
        await saveStepLeadState(state)
        console.log(`[Official LINE Step] Stopped step reminder for ${lineUserId}. New status: ${newStatus}, Name: ${state.display_name}`)
    }
}

/**
 * 毎時バッチ: ステップ配信を実行
 */
export async function processLineStepReminders(options: { dryRun?: boolean } = {}) {
    const { dryRun = false } = options
    const supabase = createAdminClient()
    const appUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://manager.swim-partners.com'
    const trialLiffId = process.env.NEXT_PUBLIC_TRIAL_LIFF_ID || process.env.NEXT_PUBLIC_LIFF_ID || '2009159689-dWjvcfS7'
    const trialFormUrl = trialLiffId ? `https://liff.line.me/${trialLiffId}` : `${appUrl}/trial`

    // 全ての line_step:* 設定を取得
    const { data: configs } = await supabase
        .from('app_configs')
        .select('key, value')
        .like('key', 'line_step:%')

    const now = new Date()
    const nowIso = now.toISOString()
    const results: any[] = []

    const templates = await getStepMessageTemplates()

    for (const cfg of configs || []) {
        let state: StepLeadState
        try {
            state = JSON.parse(cfg.value) as StepLeadState
        } catch {
            continue
        }

        // 配信対象の条件判定
        if (state.is_blocked) continue
        if (state.step_stage < 0 || state.step_stage >= 3) continue
        if (state.status !== 'friend_only') continue
        if (!state.next_send_at || state.next_send_at > nowIso) continue

        // 直前ガード: students テーブルで status が変更されていないか再チェック
        const { data: student } = await supabase
            .from('students')
            .select('status, student_number')
            .eq('line_user_id', state.line_user_id)
            .maybeSingle()

        if (student && student.status !== 'friend_only') {
            state.status = student.status as any
            state.step_stage = -1
            state.next_send_at = null
            await saveStepLeadState(state)
            continue
        }

        // 直前ガード: 公式LINEで既に手動やり取り（顧客返信または管理者個別返信）がある場合は停止
        try {
            const { data: chatCfg } = await supabase
                .from('app_configs')
                .select('value')
                .eq('key', `line_chat_history:${state.line_user_id}`)
                .maybeSingle()

            if (chatCfg?.value) {
                const history = JSON.parse(chatCfg.value)
                if (Array.isArray(history) && history.length > 0) {
                    const { isOfficialManualInteractionMessage } = await import('@/lib/line-marketing-service')
                    if (history.some((m) => isOfficialManualInteractionMessage(m))) {
                        if (!dryRun) {
                            state.step_stage = -1
                            state.next_send_at = null
                            await saveStepLeadState(state)
                        }
                        continue
                    }
                }
            }
        } catch (chatGuardErr) {
            console.warn('[Official LINE Step] Chat history guard warning:', chatGuardErr)
        }

        const name = state.display_name || 'お客様'
        let messageText = ''
        let nextStage = state.step_stage + 1
        let nextSendAt: string | null = null

        const followedDate = new Date(state.followed_at)

        const renderTemplate = (tmpl: StepMessageTemplate) => {
            return tmpl.body
                .replace(/[{｛]{1,2}\s*name\s*[}｝]{1,2}/gi, name)
                .replace(/[{｛]{1,2}\s*trial_url\s*[}｝]{1,2}/gi, trialFormUrl)
        }

        // Stage 0 -> Step 1 (追加翌日 18:00)
        if (state.step_stage === 0) {
            if (!templates.step1.is_active) {
                // スキップしてStep 2へ
                state.step_stage = 1
                state.next_send_at = templates.step2.delay_hours === 72
                    ? calculateTargetSendTime(state.followed_at, 2)
                    : new Date(followedDate.getTime() + (templates.step2.delay_hours || 72) * 60 * 60 * 1000).toISOString()
                await saveStepLeadState(state)
                continue
            }
            messageText = renderTemplate(templates.step1)
            nextSendAt = templates.step2.delay_hours === 72
                ? calculateTargetSendTime(state.followed_at, 2)
                : new Date(followedDate.getTime() + (templates.step2.delay_hours || 72) * 60 * 60 * 1000).toISOString()
        } 
        // Stage 1 -> Step 2 (追加3日後 18:00)
        else if (state.step_stage === 1) {
            if (!templates.step2.is_active) {
                // スキップしてStep 3へ
                state.step_stage = 2
                state.next_send_at = templates.step3.delay_hours === 120
                    ? calculateTargetSendTime(state.followed_at, 3)
                    : new Date(followedDate.getTime() + (templates.step3.delay_hours || 120) * 60 * 60 * 1000).toISOString()
                await saveStepLeadState(state)
                continue
            }
            messageText = renderTemplate(templates.step2)
            nextSendAt = templates.step3.delay_hours === 120
                ? calculateTargetSendTime(state.followed_at, 3)
                : new Date(followedDate.getTime() + (templates.step3.delay_hours || 120) * 60 * 60 * 1000).toISOString()
        }
        // Stage 2 -> Step 3 (追加5日後 18:00)
        else if (state.step_stage === 2) {
            if (!templates.step3.is_active) {
                // Step 3 完了
                state.step_stage = 3
                state.next_send_at = null
                await saveStepLeadState(state)
                continue
            }
            messageText = renderTemplate(templates.step3)
            nextStage = 3
            nextSendAt = null
        }

        // Gemini によるテンプレートやAI生成らしさを除いた人間らしい自然な文章の生成
        const isNaturalizeEnabled = templates.gemini_naturalize_enabled !== false
        let usedAiGenerated = false
        if (isNaturalizeEnabled) {
            try {
                const targetStageNum = (state.step_stage + 1) as 1 | 2 | 3
                const baseTemplateBody =
                    targetStageNum === 1
                        ? templates.step1.body
                        : targetStageNum === 2
                            ? templates.step2.body
                            : templates.step3.body

                const { generateNaturalStepMessage } = await import('@/lib/line-step-gemini')
                const aiRes = await generateNaturalStepMessage({
                    stepStage: targetStageNum,
                    originalTemplateText: baseTemplateBody,
                    customerName: name,
                    trialUrl: trialFormUrl,
                    customInstructions: templates.gemini_instructions,
                })
                if (aiRes.wasAiGenerated && aiRes.text) {
                    messageText = aiRes.text
                    usedAiGenerated = true
                    console.log(`[Official LINE Step] Gemini naturalized message generated for ${name} (${state.line_user_id}) using ${aiRes.modelUsed}`)
                }
            } catch (geminiErr) {
                console.warn('[Official LINE Step] Gemini naturalization failed, using template fallback:', geminiErr)
            }
        }

        if (dryRun) {
            results.push({
                line_user_id: state.line_user_id,
                name,
                step: state.step_stage + 1,
                dryRun: true,
                wasAiGenerated: usedAiGenerated,
                previewText: messageText
            })
            continue
        }

        // 実際に送信
        const success = await pushOfficialLineMessage(state.line_user_id, messageText)

        if (success) {
            state.step_stage = nextStage
            state.next_send_at = nextSendAt
            state.last_sent_at = nowIso
            await saveStepLeadState(state)

            // 1対1個別チャット履歴にも友だち追加ステップ配信メッセージを記録
            try {
                const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                await recordLineChatMessage({
                    lineUserId: state.line_user_id,
                    displayName: name,
                    direction: 'outbound',
                    senderType: 'system_auto',
                    messageType: 'step_message',
                    messageText,
                    senderLabel: `友だち追加ステップ配信 (Step ${nextStage}${usedAiGenerated ? ' / Gemini自然化' : ''})`,
                    isRead: true,
                    status: 'sent',
                    metadata: {
                        wasAiGenerated: usedAiGenerated,
                        stepStage: nextStage,
                    },
                })
            } catch (chatErr) {
                console.error('[Official LINE Step] Failed to record step chat message:', chatErr)
            }

            results.push({
                line_user_id: state.line_user_id,
                name,
                step: nextStage,
                success: true,
                wasAiGenerated: usedAiGenerated
            })
            console.log(`[Official LINE Step] Sent Step ${nextStage} to ${name} (${state.line_user_id})${usedAiGenerated ? ' [Gemini自然化]' : ''}`)
        } else {
            results.push({
                line_user_id: state.line_user_id,
                name,
                step: nextStage,
                success: false
            })
        }
    }

    return {
        processedCount: results.length,
        results
    }
}
