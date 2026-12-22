import assert from 'node:assert/strict'
import { isLineChatHost, isManagerOnlyPath } from '../../src/lib/site/legacy-redirects'
import { buildCoachChannelKey, buildLineChatAppUrl } from '../../src/lib/line-channel-store'
import { buildCoachLineNotificationMessage } from '../../src/lib/line-webhook-monitoring'

// テスト対象顧客ルール厳守: 会員番号0035・テスト太郎のみ使用
const TEST_TARO_LINE_USER_ID = 'U_TEST_TARO_0035'
const TEST_TARO_DISPLAY_NAME = 'テスト太郎'

function testHostAndPathRouting() {
    assert.equal(isLineChatHost('line.swim-partners.com'), true)
    assert.equal(isLineChatHost('line.localhost'), true)
    assert.equal(isLineChatHost('manager.swim-partners.com'), false)
    assert.equal(isLineChatHost('swim-partners.com'), false)
    assert.equal(isManagerOnlyPath('/line-chat'), true)
    assert.equal(isManagerOnlyPath('/line-chat/settings'), true)
}

function testBuildLineChatAppUrl() {
    const prevEnv = process.env.NEXT_PUBLIC_LINE_CHAT_APP_URL
    try {
        delete process.env.NEXT_PUBLIC_LINE_CHAT_APP_URL

        // パラメータなし → デフォルトベースURLのみ
        assert.equal(buildLineChatAppUrl(), 'https://manager.swim-partners.com/line-chat')

        // クエリあり（デフォルトベース）
        assert.equal(
            buildLineChatAppUrl({
                channel: 'official',
                user: TEST_TARO_LINE_USER_ID,
            }),
            `https://manager.swim-partners.com/line-chat?channel=official&user=${TEST_TARO_LINE_USER_ID}`
        )

        // baseUrl 明示指定（末尾スラッシュ除去含む）
        const coachKey = buildCoachChannelKey('bot-001')
        assert.equal(
            buildLineChatAppUrl({
                baseUrl: 'https://line.swim-partners.com/',
                channel: coachKey,
                contact: 'contact-001',
                user: TEST_TARO_LINE_USER_ID,
            }),
            `https://line.swim-partners.com?channel=${encodeURIComponent(coachKey)}&contact=contact-001&user=${TEST_TARO_LINE_USER_ID}`
        )
    } finally {
        if (prevEnv === undefined) {
            delete process.env.NEXT_PUBLIC_LINE_CHAT_APP_URL
        } else {
            process.env.NEXT_PUBLIC_LINE_CHAT_APP_URL = prevEnv
        }
    }
}

function testCoachNotificationWithOptionalChatUrl() {
    const receivedAt = new Date('2026-12-22T03:00:00.000Z')

    // chatUrl 未指定時は既存フォーマット完全一致
    const withoutUrl = buildCoachLineNotificationMessage({
        botName: 'テストコーチ公式LINE',
        coachName: 'テストコーチ',
        displayName: TEST_TARO_DISPLAY_NAME,
        messageText: 'こんにちは',
        receivedAt,
    })
    assert.equal(withoutUrl.includes('チャット確認'), false)

    // chatUrl 指定時は末尾にチャット確認URLが付与される
    const chatUrl = buildLineChatAppUrl({
        baseUrl: 'https://line.swim-partners.com',
        channel: buildCoachChannelKey('bot-001'),
        user: TEST_TARO_LINE_USER_ID,
    })
    const withUrl = buildCoachLineNotificationMessage({
        botName: 'テストコーチ公式LINE',
        coachName: 'テストコーチ',
        displayName: TEST_TARO_DISPLAY_NAME,
        messageText: 'こんにちは',
        receivedAt,
        chatUrl,
    })
    assert.equal(withUrl, `${withoutUrl}\n・チャット確認: ${chatUrl}`)
}

function main() {
    testHostAndPathRouting()
    testBuildLineChatAppUrl()
    testCoachNotificationWithOptionalChatUrl()
    console.log('ALL_LINE_CHAT_APP_ROUTING_TESTS_PASSED')
}

main()
