import assert from 'node:assert/strict'
import {
    OFFICIAL_CHANNEL_DISPLAY_NAME,
    OFFICIAL_CHANNEL_KEY,
    buildCoachChannelKey,
    classifyWebhookChannelTarget,
    isLegacyCoachMessageRecord,
    normalizeBotIdFields,
    normalizeMonitoringLogText,
    recordNormalizedLineMessage,
} from '../../src/lib/line-channel-store'
import {
    TEST_TARO_LINE_USER_ID,
    TEST_TARO_STUDENT_ID,
    TEST_TARO_STUDENT_NAME,
    TEST_TARO_STUDENT_NUMBER,
    getOfficialLineAccessToken,
    sendSingleLineMessage,
} from '../../src/lib/line-marketing-service'
import { sendDirectLineChatMessage } from '../../src/lib/line-chat-service'

// テスト対象顧客ルール厳守: 会員番号0035・テスト太郎のみ使用
const TEST_TARO_DISPLAY_NAME = 'テスト太郎'
const SAMPLE_DEST_UID = 'U1234567890abcdef1234567890abcdef'

function testNormalizeBotIdFields() {
    assert.deepEqual(normalizeBotIdFields(SAMPLE_DEST_UID), {
        destinationUserId: SAMPLE_DEST_UID,
        basicId: null,
    })
    assert.deepEqual(normalizeBotIdFields('  @541yduda  '), {
        destinationUserId: null,
        basicId: '@541yduda',
    })
    assert.deepEqual(normalizeBotIdFields(''), {
        destinationUserId: null,
        basicId: null,
    })
    assert.deepEqual(normalizeBotIdFields(null), {
        destinationUserId: null,
        basicId: null,
    })
    assert.deepEqual(normalizeBotIdFields('invalid-id'), {
        destinationUserId: null,
        basicId: null,
    })
}

function testClassifyWebhookChannelTarget() {
    // 事務局公式LINE（返信可）
    assert.deepEqual(
        classifyWebhookChannelTarget({
            isOfficialBot: true,
            destination: 'U97d99b9c221da2a8232e81e79f1b1bd9',
            botName: '公式LINE',
        }),
        {
            channelType: 'official',
            channelKey: OFFICIAL_CHANNEL_KEY,
            replyEnabled: true,
            displayName: OFFICIAL_CHANNEL_DISPLAY_NAME,
        }
    )

    // コーチLINEボット（閲覧・監視専用固定）
    assert.deepEqual(
        classifyWebhookChannelTarget({
            isOfficialBot: false,
            botConfigId: 'bot-cfg-001',
            coachId: 'coach-uuid-001',
            destination: SAMPLE_DEST_UID,
            botName: 'テストコーチ公式LINE',
        }),
        {
            channelType: 'coach',
            channelKey: buildCoachChannelKey('bot-cfg-001'),
            replyEnabled: false,
            displayName: 'テストコーチ公式LINE',
        }
    )
}

function testIsLegacyCoachMessageRecord() {
    // コーチ由来と判定されるケース
    assert.equal(
        isLegacyCoachMessageRecord({
            sender_type: 'user',
            sender_label: `${TEST_TARO_DISPLAY_NAME} (新吉コーチ公式LINE)`,
            metadata: { is_official_bot: false },
        }),
        true
    )
    assert.equal(
        isLegacyCoachMessageRecord({
            sender_type: 'coach',
            sender_label: '担当コーチ',
            metadata: {},
        }),
        true
    )
    assert.equal(
        isLegacyCoachMessageRecord({
            sender_type: 'user',
            sender_label: `${TEST_TARO_DISPLAY_NAME} (三浦コーチ公式LINE)`,
            metadata: {},
        }),
        true
    )

    // 公式LINEメッセージと判定されるケース
    assert.equal(
        isLegacyCoachMessageRecord({
            sender_type: 'user',
            sender_label: TEST_TARO_DISPLAY_NAME,
            metadata: { is_official_bot: true },
        }),
        false
    )
    assert.equal(
        isLegacyCoachMessageRecord({
            sender_type: 'admin',
            sender_label: '事務局（個別返信）',
            metadata: {},
        }),
        false
    )
}

function testNormalizeMonitoringLogText() {
    assert.equal(
        normalizeMonitoringLogText('(顧客): よろしくお願いします！'),
        'よろしくお願いします！'
    )
    assert.equal(
        normalizeMonitoringLogText('(コーチ): 承知しました。\n(顧客): ありがとうございます。'),
        '承知しました。\nありがとうございます。'
    )
    assert.equal(
        normalizeMonitoringLogText('プレフィックスなしの本文'),
        'プレフィックスなしの本文'
    )
}

async function withMockedEnvAndFetch(
    envPatch: Record<string, string>,
    handler: (url: string, init?: RequestInit) => Promise<Response>,
    fn: () => Promise<void>
) {
    const prevEnv: Record<string, string | undefined> = {}
    for (const key of Object.keys(envPatch)) {
        prevEnv[key] = process.env[key]
        process.env[key] = envPatch[key]
    }
    const prevFetch = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
        return handler(url, init)
    }) as typeof fetch

    try {
        await fn()
    } finally {
        globalThis.fetch = prevFetch
        for (const key of Object.keys(envPatch)) {
            if (prevEnv[key] === undefined) {
                delete process.env[key]
            } else {
                process.env[key] = prevEnv[key]
            }
        }
    }
}

async function testRecordNormalizedLineMessageFastPath() {
    const calls: Array<{ method: string; url: string; body: string }> = []
    let insertStarted = false
    let updateStarted = false
    let releaseBarrier!: () => void
    const barrier = new Promise<void>((resolve) => {
        releaseBarrier = resolve
    })

    const channelId = '00000000-0000-4000-8000-000000000001'
    const contactId = '00000000-0000-4000-8000-000000000002'
    const insertedId = '00000000-0000-4000-8000-000000000003'
    const sentAt = '2026-12-23T09:00:00.000Z'

    await withMockedEnvAndFetch(
        {
            NEXT_PUBLIC_SUPABASE_URL: 'https://mock-supabase.local',
            SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key',
        },
        async (url, init) => {
            const method = (init?.method || 'GET').toUpperCase()
            const body = typeof init?.body === 'string' ? init.body : ''
            calls.push({ method, url, body })

            if (url.includes('/rest/v1/line_messages') && method === 'POST') {
                insertStarted = true
                if (updateStarted) releaseBarrier()
                // 両方のリクエストが並列開始されたことを確認してから応答
                await Promise.race([barrier, new Promise((r) => setTimeout(r, 150))])
                return new Response(
                    JSON.stringify({
                        id: insertedId,
                        channel_id: channelId,
                        contact_id: contactId,
                        line_user_id: TEST_TARO_LINE_USER_ID,
                        line_message_id: null,
                        direction: 'outbound',
                        sender_type: 'admin',
                        sender_label: '事務局（個別返信）',
                        message_type: 'direct_chat',
                        message_text: 'テスト太郎様への高速送信テスト',
                        raw_payload: { test: true },
                        status: 'sent',
                        is_read: true,
                        sent_at: sentAt,
                    }),
                    { status: 201, headers: { 'Content-Type': 'application/json' } }
                )
            }

            if (url.includes('/rest/v1/line_contacts') && method === 'PATCH') {
                updateStarted = true
                if (insertStarted) releaseBarrier()
                await Promise.race([barrier, new Promise((r) => setTimeout(r, 150))])
                return new Response(null, { status: 204 })
            }

            throw new Error(`Unexpected request in fast path: ${method} ${url}`)
        },
        async () => {
            const result = await recordNormalizedLineMessage({
                isOfficialBot: true,
                channelId,
                contactId,
                lineUserId: TEST_TARO_LINE_USER_ID,
                studentId: TEST_TARO_STUDENT_ID,
                displayName: TEST_TARO_STUDENT_NAME,
                direction: 'outbound',
                senderType: 'admin',
                senderLabel: '事務局（個別返信）',
                messageType: 'direct_chat',
                messageText: 'テスト太郎様への高速送信テスト',
                rawPayload: { test: true },
                status: 'sent',
                isRead: true,
                sentAt,
            })

            assert.equal(result.recorded, true)
            assert.ok(result.message)
            assert.equal(result.message.id, insertedId)
            assert.equal(result.message.channelId, channelId)
            assert.equal(result.message.contactId, contactId)
            assert.equal(result.message.lineUserId, TEST_TARO_LINE_USER_ID)
            assert.equal(result.message.messageText, 'テスト太郎様への高速送信テスト')
            assert.equal(result.message.status, 'sent')
            assert.equal(result.message.sentAt, sentAt)
        }
    )

    // 不要な解決 SELECT（line_channels / line_contacts GET）が 0 回で、INSERT と UPDATE が並列実行されたことを検証
    assert.equal(calls.length, 2)
    assert.equal(calls.some((c) => c.url.includes('/rest/v1/line_channels')), false)
    assert.equal(calls.some((c) => c.url.includes('/rest/v1/line_contacts') && c.method === 'GET'), false)
    assert.equal(insertStarted && updateStarted, true)
}

async function testDeferredBackgroundTasksOutsideRequestContext() {
    const channelId = '00000000-0000-4000-8000-000000000011'
    const contactId = '00000000-0000-4000-8000-000000000012'
    const insertedId = '00000000-0000-4000-8000-000000000013'
    const events: string[] = []

    await withMockedEnvAndFetch(
        {
            NEXT_PUBLIC_SUPABASE_URL: 'https://mock-supabase.local',
            SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key',
            LINE_CHANNEL_ACCESS_TOKEN: 'mock-line-token-0035',
        },
        async (url, init) => {
            const method = (init?.method || 'GET').toUpperCase()
            if (url === 'https://api.line.me/v2/bot/message/push') {
                events.push('line_push')
                return new Response('{}', {
                    status: 200,
                    headers: {
                        'Content-Type': 'application/json',
                        'x-line-request-id': 'req-test-taro-0035',
                    },
                })
            }
            if (url.includes('/rest/v1/line_messages') && method === 'POST') {
                events.push('norm_insert')
                const parsed = JSON.parse(String(init?.body || '{}'))
                return new Response(
                    JSON.stringify({
                        id: insertedId,
                        channel_id: channelId,
                        contact_id: contactId,
                        line_user_id: TEST_TARO_LINE_USER_ID,
                        line_message_id: null,
                        direction: 'outbound',
                        sender_type: 'admin',
                        sender_label: parsed.sender_label,
                        message_type: parsed.message_type,
                        message_text: parsed.message_text,
                        raw_payload: parsed.raw_payload || {},
                        status: 'sent',
                        is_read: true,
                        sent_at: parsed.sent_at,
                    }),
                    { status: 201, headers: { 'Content-Type': 'application/json' } }
                )
            }
            if (url.includes('/rest/v1/line_contacts') && method === 'PATCH') {
                events.push('norm_contact_update')
                return new Response(null, { status: 204 })
            }
            if (url.includes('/rest/v1/line_delivery_logs')) {
                events.push('delivery_log')
                return new Response(null, { status: 201 })
            }
            if (url.includes('/rest/v1/line_chat_messages')) {
                events.push('legacy_chat_insert')
                return new Response(null, { status: 201 })
            }
            if (url.includes('/rest/v1/app_configs')) {
                events.push(`app_configs_${method}`)
                if (method === 'GET') {
                    return new Response('null', { status: 200, headers: { 'Content-Type': 'application/json' } })
                }
                return new Response(null, { status: 201 })
            }
            if (url.includes('/rest/v1/line_step_student_progress')) {
                events.push(`step_progress_${method}`)
                return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
            }
            return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
        },
        async () => {
            // トークンキャッシュが非リクエスト環境でも安全に機能すること
            const tok1 = await getOfficialLineAccessToken()
            const tok2 = await getOfficialLineAccessToken()
            assert.equal(tok1, 'mock-line-token-0035')
            assert.equal(tok2, 'mock-line-token-0035')

            // sendSingleLineMessage deferDeliveryLog: true が非リクエスト環境で例外にならないこと
            const singleRes = await sendSingleLineMessage({
                studentId: TEST_TARO_STUDENT_ID,
                studentNumber: TEST_TARO_STUDENT_NUMBER,
                studentName: TEST_TARO_STUDENT_NAME,
                lineUserId: TEST_TARO_LINE_USER_ID,
                rawMessage: 'テスト太郎様 確認メッセージ',
                deliveryType: 'test_preview',
                isTestPreview: true,
                deferDeliveryLog: true,
            })
            assert.equal(singleRes.success, true)
            assert.equal(events.includes('line_push'), true)
            // return 直後はまだバックグラウンドの配信ログが同期完了をブロックしていないこと
            assert.equal(events.includes('delivery_log'), false)

            // sendDirectLineChatMessage deferBackgroundTasks: true が normalizedMessage を即返却すること
            const directRes = await sendDirectLineChatMessage({
                channelId,
                contactId,
                lineUserId: TEST_TARO_LINE_USER_ID,
                studentId: TEST_TARO_STUDENT_ID,
                studentNumber: TEST_TARO_STUDENT_NUMBER,
                studentName: TEST_TARO_STUDENT_NAME,
                rawMessage: 'テスト太郎様 個別返信高速テスト',
                isTestPreview: true,
                deferBackgroundTasks: true,
            })
            assert.equal(directRes.success, true)
            assert.ok(directRes.normalizedMessage)
            assert.equal(directRes.normalizedMessage.id, insertedId)
            assert.equal(directRes.normalizedMessage.channelId, channelId)
            assert.equal(directRes.normalizedMessage.contactId, contactId)
            assert.equal(directRes.normalizedMessage.direction, 'outbound')
            assert.equal(directRes.normalizedMessage.senderType, 'admin')
            assert.equal(directRes.normalizedMessage.messageText, 'テスト太郎様 個別返信高速テスト')
            assert.equal(directRes.normalizedMessage.status, 'sent')
            // return 直後はレガシー同期がまだブロッキング実行されていないこと
            assert.equal(events.includes('legacy_chat_insert'), false)

            // バックグラウンドタスク（フォールバック Promise.resolve().then）をフラッシュ
            await new Promise((r) => setTimeout(r, 80))
            assert.equal(events.includes('delivery_log'), true)
            assert.equal(events.includes('legacy_chat_insert'), true)
        }
    )
}

async function testRecordNormalizedLineMessageFailedOutboundSkipsContactUpdate() {
    const channelId = '00000000-0000-4000-8000-000000000021'
    const contactId = '00000000-0000-4000-8000-000000000022'
    const insertedId = '00000000-0000-4000-8000-000000000023'
    const sentAt = '2026-12-23T09:10:00.000Z'
    const calls: Array<{ method: string; url: string }> = []

    await withMockedEnvAndFetch(
        {
            NEXT_PUBLIC_SUPABASE_URL: 'https://mock-supabase.local',
            SUPABASE_SERVICE_ROLE_KEY: 'mock-service-role-key',
        },
        async (url, init) => {
            const method = (init?.method || 'GET').toUpperCase()
            calls.push({ method, url })

            if (url.includes('/rest/v1/line_messages') && method === 'POST') {
                return new Response(
                    JSON.stringify({
                        id: insertedId,
                        channel_id: channelId,
                        contact_id: contactId,
                        line_user_id: TEST_TARO_LINE_USER_ID,
                        line_message_id: null,
                        direction: 'outbound',
                        sender_type: 'admin',
                        sender_label: '事務局（個別返信）',
                        message_type: 'direct_chat',
                        message_text: 'テスト太郎様への失敗シミュレーション',
                        raw_payload: { error: 'simulated_push_failure' },
                        status: 'failed',
                        is_read: true,
                        sent_at: sentAt,
                    }),
                    { status: 201, headers: { 'Content-Type': 'application/json' } }
                )
            }

            if (url.includes('/rest/v1/line_contacts') && method === 'PATCH') {
                throw new Error('line_contacts must not be updated on failed outbound message')
            }

            if (url.includes('/rest/v1/line_channels') && method === 'GET') {
                return new Response(JSON.stringify({ id: channelId }), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' },
                })
            }

            if (url.includes('/rest/v1/line_contacts') && method === 'GET') {
                return new Response(
                    JSON.stringify({
                        id: contactId,
                        student_id: TEST_TARO_STUDENT_ID,
                        lead_id: null,
                        display_name: TEST_TARO_STUDENT_NAME,
                        follow_status: 'following',
                    }),
                    { status: 200, headers: { 'Content-Type': 'application/json' } }
                )
            }

            if (url.includes('/rest/v1/line_contacts') && method === 'POST') {
                return new Response(JSON.stringify({ id: contactId }), {
                    status: 201,
                    headers: { 'Content-Type': 'application/json' },
                })
            }

            return new Response('null', { status: 200, headers: { 'Content-Type': 'application/json' } })
        },
        async () => {
            // 1. 高速パス（channelId / contactId 既知）
            const fastRes = await recordNormalizedLineMessage({
                isOfficialBot: true,
                channelId,
                contactId,
                lineUserId: TEST_TARO_LINE_USER_ID,
                studentId: TEST_TARO_STUDENT_ID,
                displayName: TEST_TARO_STUDENT_NAME,
                direction: 'outbound',
                senderType: 'admin',
                senderLabel: '事務局（個別返信）',
                messageType: 'direct_chat',
                messageText: 'テスト太郎様への失敗シミュレーション',
                rawPayload: { error: 'simulated_push_failure' },
                status: 'failed',
                isRead: true,
                sentAt,
            })

            assert.equal(fastRes.recorded, true)
            assert.equal(fastRes.message?.status, 'failed')
            assert.equal(calls.length, 1)
            assert.equal(calls[0].method, 'POST')
            assert.equal(calls[0].url.includes('/rest/v1/line_messages'), true)

            // 2. 通常パス（channelId / contactId 未指定）
            calls.length = 0
            const normalRes = await recordNormalizedLineMessage({
                isOfficialBot: true,
                lineUserId: TEST_TARO_LINE_USER_ID,
                studentId: TEST_TARO_STUDENT_ID,
                displayName: TEST_TARO_STUDENT_NAME,
                direction: 'outbound',
                senderType: 'admin',
                senderLabel: '事務局（個別返信）',
                messageType: 'direct_chat',
                messageText: 'テスト太郎様への失敗シミュレーション',
                rawPayload: { error: 'simulated_push_failure' },
                status: 'failed',
                isRead: true,
                sentAt,
            })

            assert.equal(normalRes.recorded, true)
            assert.equal(normalRes.message?.status, 'failed')
            assert.equal(calls.some((c) => c.url.includes('/rest/v1/line_contacts') && c.method === 'PATCH'), false)
        }
    )
}

async function main() {
    testNormalizeBotIdFields()
    testClassifyWebhookChannelTarget()
    testIsLegacyCoachMessageRecord()
    testNormalizeMonitoringLogText()
    await testRecordNormalizedLineMessageFastPath()
    await testRecordNormalizedLineMessageFailedOutboundSkipsContactUpdate()
    await testDeferredBackgroundTasksOutsideRequestContext()
    console.log('ALL_LINE_CHANNEL_STORE_TESTS_PASSED')
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
