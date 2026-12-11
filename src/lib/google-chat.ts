/**
 * Google Chat Webhook 送信ユーティリティ
 * Google Chat の Incoming Webhook へ Card メッセージを送信する
 */

export interface GoogleChatCardSection {
    header?: string
    widgets: {
        keyValue?: { topLabel: string; content: string }
        textParagraph?: { text: string }
    }[]
}

import { isGoogleChatSpaceResourceName } from '@/lib/secret-crypto'
import { postMessageToSpaceViaApi } from '@/lib/google-chat-api'

/**
 * シンプルなテキストメッセージ（および任意のカード）を送信する
 * `webhookUrl` が `spaces/XXXX` 形式の場合は Google Chat API 経由で直接投稿し、
 * `https://chat.googleapis.com/...` の場合は Incoming Webhook へ送信する（ハイブリッド対応）
 */
export async function sendGoogleChatMessage(
    webhookUrl: string,
    text?: string,
    threadKey?: string,
    cardsV2?: unknown[]
): Promise<boolean> {
    if (isGoogleChatSpaceResourceName(webhookUrl)) {
        return postMessageToSpaceViaApi(webhookUrl.trim(), text, threadKey, cardsV2)
    }

    try {
        let targetUrl = webhookUrl
        const payload: Record<string, unknown> = {}

        if (text) {
            payload.text = text
        }

        if (cardsV2 && cardsV2.length > 0) {
            payload.cardsV2 = cardsV2
        }

        if (threadKey) {
            const separator = targetUrl.includes('?') ? '&' : '?'
            targetUrl = `${targetUrl}${separator}threadKey=${encodeURIComponent(threadKey)}&messageReplyOption=REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD`
            payload.thread = { threadKey }
        }

        const res = await fetch(targetUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        })
        if (!res.ok) {
            console.error('[GoogleChat] Failed to send message:', res.status, await res.text())
            return false
        }
        console.log('[GoogleChat] Message sent successfully')
        return true
    } catch (e) {
        console.error('[GoogleChat] Error:', e)
        return false
    }
}

/**
 * リッチなカード形式のメッセージを送信する
 */
export async function sendGoogleChatCard(
    webhookUrl: string,
    title: string,
    subtitle: string,
    sections: GoogleChatCardSection[]
): Promise<boolean> {
    try {
        const payload = {
            cards: [
                {
                    header: {
                        title,
                        subtitle,
                        imageUrl: 'https://www.svgrepo.com/show/349395/mail.svg',
                        imageStyle: 'IMAGE'
                    },
                    sections: sections.map(section => ({
                        header: section.header || '',
                        widgets: section.widgets
                    }))
                }
            ]
        }

        const res = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        })
        if (!res.ok) {
            console.error('[GoogleChat] Failed to send card:', res.status, await res.text())
            return false
        }
        console.log('[GoogleChat] Card sent successfully')
        return true
    } catch (e) {
        console.error('[GoogleChat] Card Error:', e)
        return false
    }
}

/**
 * テンプレート文字列の変数を置換する（{{変数名}} 形式）
 */
export function replaceVariables(template: string, variables: Record<string, string>): string {
    let result = template
    for (const [k, v] of Object.entries(variables)) {
        const regex = new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'g')
        result = result.replace(regex, v)
    }
    return result
}
