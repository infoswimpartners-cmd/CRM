import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
    buildCoachLineNotificationMessage,
    formatLineMonitoringMessageText,
    recordAndNotifyCoachLineMessage,
    type CoachMessageMonitoringDeps,
    type CoachMonitoringLogInsertRecord,
} from '../../src/lib/line-webhook-monitoring'

// テスト対象顧客ルール厳守: テスト太郎（会員番号 0035）のみを使用
const TEST_TARO_LINE_USER_ID = 'U_TEST_TARO_0035'
const TEST_TARO_DISPLAY_NAME = 'テスト太郎'
const TEST_COACH_ID = '7e37b1f0-955c-4c31-86f7-657bec2366fe'
const TEST_COACH_NAME = '新吉コーチ'
const TEST_BOT_NAME = '新吉コーチ（スイムパートナーズ）'
const TEST_WEBHOOK_URL = 'https://chat.googleapis.com/v1/spaces/TEST/messages?key=dummy'

function createMockDeps(options?: {
    webhookUrl?: string | null
    enabled?: boolean
}) {
    const insertedLogs: CoachMonitoringLogInsertRecord[] = []
    const cleanedBeforeIsos: string[] = []
    const sentMessages: Array<{ webhookUrl: string; message: string }> = []

    const deps: CoachMessageMonitoringDeps = {
        insertMonitoringLog: async (record) => {
            insertedLogs.push(record)
        },
        cleanupOldMonitoringLogs: async (beforeIso) => {
            cleanedBeforeIsos.push(beforeIso)
        },
        resolveGoogleChatTarget: async () => ({
            webhookUrl: options && 'webhookUrl' in options ? (options.webhookUrl ?? null) : TEST_WEBHOOK_URL,
            enabled: options?.enabled ?? true,
        }),
        resolveCoachName: async (coachId) => (coachId === TEST_COACH_ID ? TEST_COACH_NAME : '不明なコーチ'),
        sendGoogleChat: async (webhookUrl, message) => {
            sentMessages.push({ webhookUrl, message })
        },
    }

    return { deps, insertedLogs, cleanedBeforeIsos, sentMessages }
}

async function testKeywordlessAndConsecutiveMessages() {
    const { deps, insertedLogs, sentMessages, cleanedBeforeIsos } = createMockDeps()

    const first = await recordAndNotifyCoachLineMessage(
        {
            isOfficialBot: false,
            coachId: TEST_COACH_ID,
            botName: TEST_BOT_NAME,
            lineUserId: TEST_TARO_LINE_USER_ID,
            displayName: TEST_TARO_DISPLAY_NAME,
            direction: 'customer_to_coach',
            message: { type: 'text', text: 'ありがとうございました！' },
            receivedAt: new Date('2026-12-11T08:00:00.000Z'),
        },
        deps
    )

    const second = await recordAndNotifyCoachLineMessage(
        {
            isOfficialBot: false,
            coachId: TEST_COACH_ID,
            botName: TEST_BOT_NAME,
            lineUserId: TEST_TARO_LINE_USER_ID,
            displayName: TEST_TARO_DISPLAY_NAME,
            direction: 'customer_to_coach',
            message: { type: 'text', text: 'プールに到着しました' },
            receivedAt: new Date('2026-12-11T08:01:00.000Z'),
        },
        deps
    )

    // キーワードなし文も、同一ユーザーからの連続送信もマージ・スキップせず2件とも記録・通知
    assert.equal(first.skippedOfficialBot, false)
    assert.equal(first.logged, true)
    assert.equal(first.notified, true)
    assert.equal(second.skippedOfficialBot, false)
    assert.equal(second.logged, true)
    assert.equal(second.notified, true)

    assert.equal(insertedLogs.length, 2)
    assert.equal(insertedLogs[0].line_user_id, TEST_TARO_LINE_USER_ID)
    assert.equal(insertedLogs[0].line_display_name, TEST_TARO_DISPLAY_NAME)
    assert.equal(insertedLogs[0].message_text, '(顧客): ありがとうございました！')
    assert.equal(insertedLogs[0].status, 'unread')
    assert.equal(insertedLogs[1].message_text, '(顧客): プールに到着しました')
    assert.equal(insertedLogs[1].status, 'unread')

    assert.equal(cleanedBeforeIsos.length, 2)
    assert.equal(sentMessages.length, 2)
    assert.match(sentMessages[0].message, /ありがとうございました！/)
    assert.match(sentMessages[1].message, /プールに到着しました/)

    console.log('  [PASS] 1. キーワードなしテキスト全件記録・連続メッセージ非マージ通知検証')
}

async function testNonTextMessagesWithLabels() {
    assert.equal(formatLineMonitoringMessageText({ type: 'sticker' }), '【スタンプを受信しました】')
    assert.equal(formatLineMonitoringMessageText({ type: 'image' }), '【画像を受信しました】')
    assert.equal(formatLineMonitoringMessageText({ type: 'video' }), '【動画を受信しました】')
    assert.equal(formatLineMonitoringMessageText({ type: 'audio' }), '【音声を受信しました】')
    assert.equal(
        formatLineMonitoringMessageText({ type: 'file', fileName: 'フォーム分析.pdf' }),
        '【ファイルを受信しました】フォーム分析.pdf'
    )
    assert.equal(formatLineMonitoringMessageText({ type: 'file' }), '【ファイルを受信しました】')
    assert.equal(
        formatLineMonitoringMessageText({ type: 'location', title: '東京体育館プール', address: '渋谷区千駄ケ谷' }),
        '【位置情報を受信しました】東京体育館プール / 渋谷区千駄ケ谷'
    )
    assert.equal(formatLineMonitoringMessageText({ type: 'location' }), '【位置情報を受信しました】')
    assert.equal(formatLineMonitoringMessageText({ type: 'custom' }), '【customメッセージを受信しました】')

    const { deps, insertedLogs, sentMessages } = createMockDeps()
    const samples = [
        { type: 'sticker' },
        { type: 'image' },
        { type: 'video' },
        { type: 'audio' },
        { type: 'file', fileName: 'swim_menu.pdf' },
        { type: 'location', title: '駒沢プール', address: '世田谷区' },
    ]

    for (const msg of samples) {
        const res = await recordAndNotifyCoachLineMessage(
            {
                isOfficialBot: false,
                coachId: TEST_COACH_ID,
                botName: TEST_BOT_NAME,
                lineUserId: TEST_TARO_LINE_USER_ID,
                displayName: TEST_TARO_DISPLAY_NAME,
                direction: 'customer_to_coach',
                message: msg,
                receivedAt: new Date('2026-12-11T08:10:00.000Z'),
            },
            deps
        )
        assert.equal(res.logged, true)
        assert.equal(res.notified, true)
    }

    assert.equal(insertedLogs.length, samples.length)
    assert.equal(sentMessages.length, samples.length)
    assert.equal(insertedLogs[0].message_text, '(顧客): 【スタンプを受信しました】')
    assert.equal(insertedLogs[1].message_text, '(顧客): 【画像を受信しました】')
    assert.equal(insertedLogs[4].message_text, '(顧客): 【ファイルを受信しました】swim_menu.pdf')
    assert.match(sentMessages[0].message, /【スタンプを受信しました】/)
    assert.match(sentMessages[5].message, /【位置情報を受信しました】駒沢プール \/ 世田谷区/)

    console.log('  [PASS] 2. 非テキストメッセージ（スタンプ・画像・動画・音声・ファイル・位置情報）全件記録＆通知検証')
}

async function testOfficialBotNoDuplicateNotification() {
    const { deps, insertedLogs, cleanedBeforeIsos, sentMessages } = createMockDeps()

    const officialTextResult = await recordAndNotifyCoachLineMessage(
        {
            isOfficialBot: true,
            coachId: null,
            botName: '公式LINE',
            lineUserId: TEST_TARO_LINE_USER_ID,
            displayName: TEST_TARO_DISPLAY_NAME,
            direction: 'customer_to_coach',
            message: { type: 'text', text: '来週土曜10時にレッスン日程の予約希望です' },
        },
        deps
    )

    const officialStickerResult = await recordAndNotifyCoachLineMessage(
        {
            isOfficialBot: true,
            coachId: null,
            botName: '公式LINE',
            lineUserId: TEST_TARO_LINE_USER_ID,
            displayName: TEST_TARO_DISPLAY_NAME,
            direction: 'customer_to_coach',
            message: { type: 'sticker' },
        },
        deps
    )

    assert.deepEqual(officialTextResult, {
        skippedOfficialBot: true,
        logged: false,
        notified: false,
        formattedMessage: '',
    })
    assert.deepEqual(officialStickerResult, {
        skippedOfficialBot: true,
        logged: false,
        notified: false,
        formattedMessage: '',
    })
    assert.equal(insertedLogs.length, 0)
    assert.equal(cleanedBeforeIsos.length, 0)
    assert.equal(sentMessages.length, 0)

    console.log('  [PASS] 3. 事務局公式宛て二重送信防止検証（記録・追加通知ともに0回）')
}

async function testNotificationTemplateAndGChatDisabledBehavior() {
    const formatted = buildCoachLineNotificationMessage({
        botName: TEST_BOT_NAME,
        coachName: TEST_COACH_NAME,
        displayName: TEST_TARO_DISPLAY_NAME,
        messageText: '今日はありがとうございました',
        receivedAt: new Date('2026-12-11T09:30:00.000Z'),
    })

    assert.match(formatted, /^【コーチLINEメッセージ受信】/)
    assert.match(formatted, /・対象アカウント: 新吉コーチ（スイムパートナーズ）/)
    assert.match(formatted, /・担当コーチ: 新吉コーチ/)
    assert.match(formatted, /・顧客名: テスト太郎 様/)
    assert.match(formatted, /・メッセージ: 「今日はありがとうございました」/)
    assert.match(formatted, /・受信日時: /)
    assert.equal(formatted.includes('LINE日程調整検知'), false)
    assert.equal(formatted.includes('検知日時'), false)

    // Google Chat無効・未設定でもDBログ記録は正常完了する
    const disabledCase = createMockDeps({ enabled: false })
    const resDisabled = await recordAndNotifyCoachLineMessage(
        {
            isOfficialBot: false,
            coachId: TEST_COACH_ID,
            botName: TEST_BOT_NAME,
            lineUserId: TEST_TARO_LINE_USER_ID,
            displayName: TEST_TARO_DISPLAY_NAME,
            direction: 'customer_to_coach',
            message: { type: 'text', text: '了解です' },
        },
        disabledCase.deps
    )
    assert.equal(resDisabled.logged, true)
    assert.equal(resDisabled.notified, false)
    assert.equal(disabledCase.insertedLogs.length, 1)
    assert.equal(disabledCase.sentMessages.length, 0)

    const missingUrlCase = createMockDeps({ webhookUrl: null, enabled: true })
    const resMissingUrl = await recordAndNotifyCoachLineMessage(
        {
            isOfficialBot: false,
            coachId: TEST_COACH_ID,
            botName: TEST_BOT_NAME,
            lineUserId: TEST_TARO_LINE_USER_ID,
            displayName: TEST_TARO_DISPLAY_NAME,
            direction: 'customer_to_coach',
            message: { type: 'image' },
        },
        missingUrlCase.deps
    )
    assert.equal(resMissingUrl.logged, true)
    assert.equal(resMissingUrl.notified, false)
    assert.equal(missingUrlCase.insertedLogs.length, 1)
    assert.equal(missingUrlCase.sentMessages.length, 0)

    console.log('  [PASS] 4. 通知フォーマット調整＆Google Chat無効時のログ継続保存検証')
}

async function testWebhookRouteInvariants() {
    const routePath = path.resolve(
        __dirname,
        '../../src/app/api/webhooks/line/route.ts'
    )
    const source = fs.readFileSync(routePath, 'utf8')

    // 廃止したキーワード検知・マージ抑制ロジックが存在しないこと
    assert.equal(source.includes('detectScheduleKeywords'), false)
    assert.equal(source.includes('existingUnreadLog'), false)
    assert.equal(source.includes('isMerged'), false)

    // 維持すべき署名検証・15分トークン・履歴/アクティビティ・公式ハンドラが残っていること
    assert.equal(source.includes('verifyIncomingLineWebhookWithDb'), true)
    assert.equal(source.includes('getCoachLineAccessTokenByBotConfigId'), true)
    assert.equal(source.includes('handleOfficialLineMessage'), true)
    assert.equal(source.includes('recordLineChatMessage'), true)
    assert.equal(source.includes('recordUserActivity'), true)
    assert.equal(source.includes('recordAndNotifyCoachLineMessage'), true)

    console.log('  [PASS] 5. route.ts 構成不変条件（署名検証・15分トークン・履歴記録維持＆旧条件削除）検証')
}

async function main() {
    console.log('Running LINE Webhook all-messages monitoring & notification tests...')
    await testKeywordlessAndConsecutiveMessages()
    await testNonTextMessagesWithLabels()
    await testOfficialBotNoDuplicateNotification()
    await testNotificationTemplateAndGChatDisabledBehavior()
    await testWebhookRouteInvariants()
    console.log('ALL WEBHOOK ALL-MESSAGES TESTS PASSED.')
}

main().catch((err) => {
    console.error('Test failed:', err)
    process.exit(1)
})
