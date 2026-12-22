/**
 * コーチ用LINEボット宛て受信メッセージの全件記録（line_monitoring_logs）と
 * Google Chat全件通知を担当するヘルパーモジュール。
 */

export interface LineWebhookMessagePayload {
    type?: string | null
    text?: string | null
    fileName?: string | null
    title?: string | null
    address?: string | null
}

export interface CoachMonitoringLogInsertRecord {
    coach_id: string
    line_user_id: string
    line_display_name: string
    message_text: string
    direction: 'customer_to_coach' | 'coach_to_customer'
    status: 'unread'
    detected_at: string
}

export interface CoachMessageMonitoringDeps {
    insertMonitoringLog: (record: CoachMonitoringLogInsertRecord) => Promise<void>
    cleanupOldMonitoringLogs: (beforeIso: string) => Promise<void>
    resolveGoogleChatTarget: () => Promise<{ webhookUrl: string | null; enabled: boolean }>
    resolveCoachName: (coachId: string | null) => Promise<string>
    sendGoogleChat: (webhookUrl: string, message: string) => Promise<void>
}

export interface RecordAndNotifyCoachLineMessageParams {
    isOfficialBot: boolean
    coachId: string | null
    botName: string
    lineUserId?: string | null
    displayName?: string | null
    direction: 'customer_to_coach' | 'coach_to_customer'
    message: LineWebhookMessagePayload
    receivedAt?: Date
    chatUrl?: string | null
}

export interface RecordAndNotifyCoachLineMessageResult {
    skippedOfficialBot: boolean
    logged: boolean
    notified: boolean
    formattedMessage: string
}

/**
 * LINEメッセージペイロードを監視ログ・通知用の表示文字列へ整形する。
 * 非テキストメッセージも種別に応じた日本語ラベルを付与する。
 */
export function formatLineMonitoringMessageText(message?: LineWebhookMessagePayload | null): string {
    const rawType = (message?.type || 'unknown').trim() || 'unknown'

    switch (rawType) {
        case 'text':
            return message?.text ?? ''
        case 'sticker':
            return '【スタンプを受信しました】'
        case 'image':
            return '【画像を受信しました】'
        case 'video':
            return '【動画を受信しました】'
        case 'audio':
            return '【音声を受信しました】'
        case 'file': {
            const fileName = message?.fileName?.trim()
            return fileName
                ? `【ファイルを受信しました】${fileName}`
                : '【ファイルを受信しました】'
        }
        case 'location': {
            const detail = [message?.title, message?.address]
                .map((part) => part?.trim())
                .filter((part): part is string => Boolean(part))
                .join(' / ')
            return detail
                ? `【位置情報を受信しました】${detail}`
                : '【位置情報を受信しました】'
        }
        default:
            return `【${rawType}メッセージを受信しました】`
    }
}

/**
 * コーチ用LINEボット宛て受信通知の Google Chat 本文を組み立てる。
 * 既存の項目構成を踏襲しつつ、全件通知の実態に合わせて表現を整えている。
 */
export function buildCoachLineNotificationMessage(params: {
    botName: string
    coachName: string
    displayName: string
    messageText: string
    receivedAt?: Date
    chatUrl?: string | null
}): string {
    const timestamp = (params.receivedAt ?? new Date()).toLocaleString('ja-JP', {
        timeZone: 'Asia/Tokyo',
    })

    const baseMessage =
        `【コーチLINEメッセージ受信】\n` +
        `・対象アカウント: ${params.botName}\n` +
        `・担当コーチ: ${params.coachName}\n` +
        `・顧客名: ${params.displayName} 様\n` +
        `・メッセージ: 「${params.messageText}」\n` +
        `・受信日時: ${timestamp}`

    return params.chatUrl?.trim()
        ? `${baseMessage}\n・チャット確認: ${params.chatUrl.trim()}`
        : baseMessage
}

/**
 * コーチボット宛てメッセージをキーワード条件やマージ抑制なしで全件DB記録・Google Chat通知する。
 * 事務局公式ボット宛ての場合は二重送信を防ぐため即座にスキップする。
 */
export async function recordAndNotifyCoachLineMessage(
    params: RecordAndNotifyCoachLineMessageParams,
    deps: CoachMessageMonitoringDeps
): Promise<RecordAndNotifyCoachLineMessageResult> {
    // 事務局公式ボットは handleOfficialLineMessage 側で全件通知を担うため二重処理を防止する
    if (params.isOfficialBot) {
        return {
            skippedOfficialBot: true,
            logged: false,
            notified: false,
            formattedMessage: '',
        }
    }

    const receivedAt = params.receivedAt ?? new Date()
    const receivedAtIso = receivedAt.toISOString()
    const formattedMessage = formatLineMonitoringMessageText(params.message)
    const displayName = params.displayName?.trim() || 'LINEユーザー'
    const prefix = params.direction === 'customer_to_coach' ? '(顧客): ' : '(コーチ): '

    let logged = false
    if (params.coachId && params.lineUserId) {
        try {
            await deps.insertMonitoringLog({
                coach_id: params.coachId,
                line_user_id: params.lineUserId,
                line_display_name: displayName,
                message_text: `${prefix}${formattedMessage}`,
                direction: params.direction,
                status: 'unread',
                detected_at: receivedAtIso,
            })
            logged = true
        } catch (insertError) {
            console.error('[LINE Webhook] Failed to insert log to DB:', insertError)
        }
    } else {
        console.warn('[LINE Webhook] Skip log insertion: missing coachId or lineUserId')
    }

    // 3ヶ月以上前の古いログを自己クリーンアップする（通知処理は継続）
    const threeMonthsAgo = new Date(receivedAt.getTime())
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3)
    try {
        await deps.cleanupOldMonitoringLogs(threeMonthsAgo.toISOString())
    } catch (cleanupErr) {
        console.error('[LINE Webhook] Failed to cleanup old monitoring logs:', cleanupErr)
    }

    let notified = false
    try {
        const { webhookUrl, enabled } = await deps.resolveGoogleChatTarget()
        if (webhookUrl && enabled) {
            const coachName = params.coachId
                ? await deps.resolveCoachName(params.coachId)
                : '不明なコーチ'
            const chatMessage = buildCoachLineNotificationMessage({
                botName: params.botName,
                coachName,
                displayName,
                messageText: formattedMessage,
                receivedAt,
                chatUrl: params.chatUrl,
            })
            await deps.sendGoogleChat(webhookUrl, chatMessage)
            notified = true
        }
    } catch (notifyErr) {
        console.error('[LINE Webhook] Failed to send Google Chat message:', notifyErr)
    }

    return {
        skippedOfficialBot: false,
        logged,
        notified,
        formattedMessage,
    }
}
