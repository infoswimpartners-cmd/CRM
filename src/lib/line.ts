
import { getOfficialLineAccessTokenSync } from '@/lib/line-official-token'

const LINE_API_URL = 'https://api.line.me/v2/bot/message/push'
const LINE_REPLY_API_URL = 'https://api.line.me/v2/bot/message/reply'

interface LineMessage {
    type: 'text'
    text: string
}

/**
 * LINEに送信するメッセージをスマートフォンで読みやすく整形・最適化するヘルパー関数
 */
export function formatLineMessage(text: string): string {
    if (!text) return ''

    let formatted = text
    
    // 1. <br> や <br /> タグを改行文字 \n に置換
    formatted = formatted.replace(/<br\s*\/?>/gi, '\n')
    
    // 2. <p> や <div> などのブロック要素の開始・終了タグを適宜改行に置換
    formatted = formatted.replace(/<\/p>/gi, '\n')
    formatted = formatted.replace(/<\/div>/gi, '\n')
    
    // 3. 残りのすべてのHTMLタグを除去
    formatted = formatted.replace(/<[^>]*>/g, '')
    
    // 4. HTMLエンティティのデコード
    formatted = formatted
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")

    // 5. 復帰改行（\r\n）を通常の改行（\n）に統一
    formatted = formatted.replace(/\r\n/g, '\n').replace(/\r/g, '\n')

    // 6. 3つ以上連続する改行を2つに制限（スマートフォン上の無駄な空白スクロールを削減し読みやすくする）
    formatted = formatted.replace(/\n{3,}/g, '\n\n')

    // 7. 文頭・文末の余分な空白・改行をトリミング
    return formatted.trim()
}

export class LineService {
    async pushMessage(lineUserId: string, message: string, customAccessToken?: string): Promise<boolean> {
        const token = customAccessToken?.trim() || getOfficialLineAccessTokenSync()
        if (!token) {
            console.error('Cannot send LINE message: Access Token missing')
            return false
        }

        // 送信前にメッセージをスマートフォン向けに最適化
        const formattedMessage = formatLineMessage(message)

        try {
            const response = await fetch(LINE_API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    to: lineUserId,
                    messages: [{ type: 'text', text: formattedMessage }]
                })
            })

            if (!response.ok) {
                const errorData = await response.json()
                console.error('LINE API Error:', errorData)
                return false
            }

            return true
        } catch (error) {
            console.error('Network Error sending LINE message:', error)
            return false
        }
    }

    /**
     * replyToken を使って即時返信する（通数課金を消費しない無料応答API）
     */
    async replyMessage(replyToken: string, message: string, customAccessToken?: string): Promise<boolean> {
        const cleanToken = replyToken?.trim()
        // LINE公式のダミー検証トークン（オール0）や空文字は無効として扱う
        if (!cleanToken || /^0+$/.test(cleanToken)) {
            return false
        }

        const accessToken = customAccessToken?.trim() || getOfficialLineAccessTokenSync()
        if (!accessToken) {
            console.error('Cannot reply LINE message: Access Token missing')
            return false
        }

        const formattedMessage = formatLineMessage(message)
        if (!formattedMessage) return false

        try {
            const response = await fetch(LINE_REPLY_API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${accessToken}`
                },
                body: JSON.stringify({
                    replyToken: cleanToken,
                    messages: [{ type: 'text', text: formattedMessage }]
                })
            })

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}))
                console.error('LINE Reply API Error:', errorData)
                return false
            }

            return true
        } catch (error) {
            console.error('Network Error replying LINE message:', error)
            return false
        }
    }

    /**
     * replyToken を使って複数メッセージ（テキスト＋Flex Message等、最大5通）を即時返信する
     * 通数課金を消費しない無料応答API
     */
    async replyMessages(
        replyToken: string,
        messages: Record<string, any>[],
        customAccessToken?: string
    ): Promise<boolean> {
        const cleanToken = replyToken?.trim()
        // LINE公式のダミー検証トークン（オール0）や空文字は無効として扱う
        if (!cleanToken || /^0+$/.test(cleanToken)) {
            return false
        }

        const accessToken = customAccessToken?.trim() || getOfficialLineAccessTokenSync()
        if (!accessToken) {
            console.error('Cannot reply LINE messages: Access Token missing')
            return false
        }

        if (!Array.isArray(messages) || messages.length === 0) {
            return false
        }

        const sanitizedMessages = messages.slice(0, 5).map((m) =>
            m?.type === 'text' && typeof m.text === 'string'
                ? { ...m, text: formatLineMessage(m.text) }
                : m
        )

        try {
            const response = await fetch(LINE_REPLY_API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${accessToken}`
                },
                body: JSON.stringify({
                    replyToken: cleanToken,
                    messages: sanitizedMessages
                })
            })

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}))
                console.error('LINE Reply API Error (replyMessages):', errorData)
                return false
            }

            return true
        } catch (error) {
            console.error('Network Error replying LINE messages:', error)
            return false
        }
    }

    /**
     * 複数メッセージ（テキスト＋Flex Messageカード等、最大5通）を1回のPushで送信する
     */
    async pushMessages(lineUserId: string, messages: Record<string, any>[], customAccessToken?: string): Promise<boolean> {
        const token = customAccessToken?.trim() || getOfficialLineAccessTokenSync()
        if (!token) {
            console.error('Cannot send LINE messages: Access Token missing')
            return false
        }

        if (!Array.isArray(messages) || messages.length === 0) {
            return false
        }

        const sanitizedMessages = messages.slice(0, 5).map((m) =>
            m?.type === 'text' && typeof m.text === 'string'
                ? { ...m, text: formatLineMessage(m.text) }
                : m
        )

        try {
            const response = await fetch(LINE_API_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    to: lineUserId,
                    messages: sanitizedMessages
                })
            })

            if (!response.ok) {
                const errorData = await response.json()
                console.error('LINE API Error (pushMessages):', errorData)
                return false
            }

            return true
        } catch (error) {
            console.error('Network Error sending LINE messages:', error)
            return false
        }
    }
}

export const lineService = new LineService()
