import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import {
    decryptLineChannelSecret,
    encryptLineChannelSecret,
    resolveLineSecretMasterKey,
    verifyLineWebhookSignature,
} from '../../src/lib/line-secret-crypto'
import {
    clearCoachLineTokenCache,
    issueStatelessLineToken,
    resolveCoachAccessToken,
    verifyIncomingLineWebhook,
} from '../../src/lib/line-token-service'
import { sanitizeLineBotConfigForClient } from '../../src/lib/line-bot-config-sanitizer'
import { buildLessonReminderLineMessages } from '../../src/lib/line-lesson-reminder-card'
import { LineService } from '../../src/lib/line'

function signWebhookBody(rawBody: string, secret: string): string {
    return crypto.createHmac('SHA256', secret).update(rawBody, 'utf8').digest('base64')
}

async function runCryptoTests() {
    const prevPrimary = process.env.LINE_SECRET_ENCRYPTION_KEY
    const prevFallback = process.env.SYSTEM_SECRETS_ENCRYPTION_KEY
    const prevV2 = process.env.LINE_SECRET_ENCRYPTION_KEY_V2
    const prevServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY

    try {
        // 1. SUPABASE_SERVICE_ROLE_KEY には絶対にフォールバックしない
        delete process.env.LINE_SECRET_ENCRYPTION_KEY
        delete process.env.SYSTEM_SECRETS_ENCRYPTION_KEY
        process.env.SUPABASE_SERVICE_ROLE_KEY = 'dummy-service-role-key-must-never-be-used-for-encryption'

        assert.throws(() => resolveLineSecretMasterKey(1), /未設定/)

        // 2. 16文字未満の短い鍵は拒否
        process.env.LINE_SECRET_ENCRYPTION_KEY = 'short-key'
        assert.throws(() => resolveLineSecretMasterKey(1), /短すぎます/)

        // 3. SYSTEM_SECRETS_ENCRYPTION_KEY フォールバックの動作確認
        delete process.env.LINE_SECRET_ENCRYPTION_KEY
        process.env.SYSTEM_SECRETS_ENCRYPTION_KEY = 'system-fallback-secret-key-32bytes-ok'
        const fallbackKey = resolveLineSecretMasterKey(1)
        assert.equal(fallbackKey.length, 32)

        // 4. LINE_SECRET_ENCRYPTION_KEY が SYSTEM_SECRETS_ENCRYPTION_KEY より優先される（64桁Hex）
        const hexKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
        process.env.LINE_SECRET_ENCRYPTION_KEY = hexKey
        const primaryKey = resolveLineSecretMasterKey(1)
        assert.equal(primaryKey.toString('hex'), hexKey)

        // 5. Base64 (32バイト) 鍵も直接32バイトとして採用される
        const raw32 = crypto.randomBytes(32)
        process.env.LINE_SECRET_ENCRYPTION_KEY = raw32.toString('base64')
        assert.equal(resolveLineSecretMasterKey(1).toString('base64'), raw32.toString('base64'))

        // 6. AES-256-GCM 暗号化・復号 & AAD(botConfigId)バインディング検証
        const botIdA = '11111111-1111-4111-8111-111111111111'
        const botIdB = '22222222-2222-4222-8222-222222222222'
        const plainSecret = 'coach-channel-secret-abc123xyz'

        const encrypted = encryptLineChannelSecret(plainSecret, botIdA, 1)
        assert.ok(encrypted.startsWith('v1:'))
        assert.equal(encrypted.includes(plainSecret), false, '暗号文に平文が含まれてはならない')

        assert.equal(decryptLineChannelSecret(encrypted, botIdA), plainSecret)

        // 他ボットのレコードID（AAD不一致）では復号不可
        assert.throws(() => decryptLineChannelSecret(encrypted, botIdB))

        // 暗号文・認証タグ改ざんで復号不可
        const parts = encrypted.split(':')
        const tamperedTag = Buffer.from(parts[2], 'base64')
        tamperedTag[0] ^= 0xff
        parts[2] = tamperedTag.toString('base64')
        assert.throws(() => decryptLineChannelSecret(parts.join(':'), botIdA))

        // 7. 鍵バージョン v2（ローテーション）
        process.env.LINE_SECRET_ENCRYPTION_KEY_V2 = 'v2-rotation-encryption-key-with-enough-length'
        const encryptedV2 = encryptLineChannelSecret(plainSecret, botIdA, 2)
        assert.ok(encryptedV2.startsWith('v2:'))
        assert.equal(decryptLineChannelSecret(encryptedV2, botIdA), plainSecret)
        assert.equal(decryptLineChannelSecret(encrypted, botIdA), plainSecret, 'v1暗号文も併存復号できる')

        // 8. Webhook署名検証（HMAC-SHA256 + 定数時間比較）
        const body = JSON.stringify({ destination: 'Ubot', events: [{ type: 'message' }] })
        const validSig = signWebhookBody(body, plainSecret)
        assert.equal(verifyLineWebhookSignature(body, validSig, plainSecret), true)
        assert.equal(verifyLineWebhookSignature(body, validSig, 'wrong-secret'), false)
        assert.equal(verifyLineWebhookSignature(body + ' ', validSig, plainSecret), false)
        assert.equal(verifyLineWebhookSignature(body, '', plainSecret), false)

        console.log('  [PASS] 1. AES-256-GCM暗号化・AAD・鍵優先順位・Webhook署名検証')
    } finally {
        if (prevPrimary === undefined) delete process.env.LINE_SECRET_ENCRYPTION_KEY
        else process.env.LINE_SECRET_ENCRYPTION_KEY = prevPrimary
        if (prevFallback === undefined) delete process.env.SYSTEM_SECRETS_ENCRYPTION_KEY
        else process.env.SYSTEM_SECRETS_ENCRYPTION_KEY = prevFallback
        if (prevV2 === undefined) delete process.env.LINE_SECRET_ENCRYPTION_KEY_V2
        else process.env.LINE_SECRET_ENCRYPTION_KEY_V2 = prevV2
        if (prevServiceRole === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
        else process.env.SUPABASE_SERVICE_ROLE_KEY = prevServiceRole
    }
}

async function runStatelessTokenAndFallbackTests() {
    const prevKey = process.env.LINE_SECRET_ENCRYPTION_KEY
    process.env.LINE_SECRET_ENCRYPTION_KEY = 'test-stateless-token-master-key-32bytes'
    clearCoachLineTokenCache()

    try {
        // 1. 429リトライ & form-urlencoded パラメータ確認
        let callCount = 0
        const issued = await issueStatelessLineToken('2009999999', 'secret-value-not-leaked', {
            retryDelaysMs: [0, 0],
            fetchImpl: async (url, init) => {
                callCount++
                assert.equal(url, 'https://api.line.me/oauth2/v3/token')
                assert.equal(init?.method, 'POST')
                const headers = init?.headers as Record<string, string>
                assert.equal(headers['Content-Type'], 'application/x-www-form-urlencoded')
                const parsed = new URLSearchParams(String(init?.body || ''))
                assert.equal(parsed.get('grant_type'), 'client_credentials')
                assert.equal(parsed.get('client_id'), '2009999999')
                assert.equal(parsed.get('client_secret'), 'secret-value-not-leaked')

                if (callCount === 1) {
                    return new Response(JSON.stringify({ error: 'rate_limit' }), { status: 429 })
                }
                return new Response(
                    JSON.stringify({ access_token: 'stateless-tok-001', expires_in: 900 }),
                    { status: 200 }
                )
            },
        })
        assert.equal(callCount, 2)
        assert.equal(issued.accessToken, 'stateless-tok-001')
        assert.equal(issued.expiresIn, 900)

        // 2. 失敗時のエラーメッセージに平文シークレットが出ないこと
        await assert.rejects(
            () =>
                issueStatelessLineToken('2009999999', 'super-secret-xyz', {
                    retryDelaysMs: [],
                    fetchImpl: async () =>
                        new Response(JSON.stringify({ error: 'invalid_client' }), { status: 401 }),
                }),
            (err: Error) => {
                assert.equal(err.message.includes('super-secret-xyz'), false)
                assert.match(err.message, /HTTP 401/)
                return true
            }
        )

        // 3. resolveCoachAccessToken の10分キャッシュ再利用＆期限切れ再発行
        const botId = '33333333-3333-4333-8333-333333333333'
        const encryptedSecret = encryptLineChannelSecret('coach-secret-cache', botId)
        let issueCount = 0
        const mockFetch = async () => {
            issueCount++
            return new Response(
                JSON.stringify({ access_token: `cached-tok-${issueCount}`, expires_in: 900 }),
                { status: 200 }
            )
        }

        const t0 = 1_700_000_000_000
        const r1 = await resolveCoachAccessToken(
            {
                botConfigId: botId,
                credentials: { channel_id: '2001112223', channel_secret_encrypted: encryptedSecret },
                legacyAccessToken: 'legacy-should-be-ignored',
            },
            { fetchImpl: mockFetch, nowMs: t0 }
        )
        assert.deepEqual(r1, { accessToken: 'cached-tok-1', source: 'stateless' })
        assert.equal(issueCount, 1)

        // 5分後はキャッシュヒット
        const r2 = await resolveCoachAccessToken(
            {
                botConfigId: botId,
                credentials: { channel_id: '2001112223', channel_secret_encrypted: encryptedSecret },
                legacyAccessToken: 'legacy-should-be-ignored',
            },
            { fetchImpl: mockFetch, nowMs: t0 + 5 * 60 * 1000 }
        )
        assert.deepEqual(r2, { accessToken: 'cached-tok-1', source: 'stateless' })
        assert.equal(issueCount, 1)

        // 11分後（10分TTL超過）は自動再発行
        const r3 = await resolveCoachAccessToken(
            {
                botConfigId: botId,
                credentials: { channel_id: '2001112223', channel_secret_encrypted: encryptedSecret },
                legacyAccessToken: 'legacy-should-be-ignored',
            },
            { fetchImpl: mockFetch, nowMs: t0 + 11 * 60 * 1000 }
        )
        assert.deepEqual(r3, { accessToken: 'cached-tok-2', source: 'stateless' })
        assert.equal(issueCount, 2)

        // 4. 未移行コーチ向け legacy_token フォールバック
        const rLegacy = await resolveCoachAccessToken({
            botConfigId: '44444444-4444-4444-8444-444444444444',
            credentials: null,
            legacyAccessToken: 'legacy-long-lived-token',
        })
        assert.deepEqual(rLegacy, { accessToken: 'legacy-long-lived-token', source: 'legacy_token' })

        // どちらも無ければ null
        const rNone = await resolveCoachAccessToken({
            botConfigId: '44444444-4444-4444-8444-444444444444',
            credentials: null,
            legacyAccessToken: null,
        })
        assert.equal(rNone, null)

        console.log('  [PASS] 2. Stateless 15分トークン発行・リトライ・キャッシュ・旧トークンフォールバック')
    } finally {
        clearCoachLineTokenCache()
        if (prevKey === undefined) delete process.env.LINE_SECRET_ENCRYPTION_KEY
        else process.env.LINE_SECRET_ENCRYPTION_KEY = prevKey
    }
}

async function runWebhookFailClosedMatrixTests() {
    const prevKey = process.env.LINE_SECRET_ENCRYPTION_KEY
    process.env.LINE_SECRET_ENCRYPTION_KEY = 'test-webhook-fail-closed-master-key'

    try {
        const officialDest = 'U97d99b9c221da2a8232e81e79f1b1bd9'
        const coachBotDest = 'Ucoachbot001'
        const unmigratedCoachDest = 'UcoachbotUnmigrated'
        const coachBotConfigId = '55555555-5555-4555-8555-555555555555'
        const officialSecret = 'official-channel-secret-001'
        const coachSecret = 'coach-shinkichi-secret-002'
        const otherCoachSecret = 'other-coach-secret-999'

        const coachEncrypted = encryptLineChannelSecret(coachSecret, coachBotConfigId)

        const lookupCoachBot = async (dest: string) => {
            if (dest === coachBotDest) {
                return {
                    botConfigId: coachBotConfigId,
                    coachId: '7e37b1f0-955c-4c31-86f7-657bec2366fe',
                    botName: '新吉コーチ（スイムパートナーズ）',
                    gchatWebhookId: null,
                    channelSecretEncrypted: coachEncrypted,
                }
            }
            if (dest === unmigratedCoachDest) {
                return {
                    botConfigId: '66666666-6666-4666-8666-666666666666',
                    coachId: 'other-coach-id',
                    botName: '未移行コーチ',
                    gchatWebhookId: null,
                    channelSecretEncrypted: null,
                }
            }
            return null
        }

        const rawBody = JSON.stringify({
            destination: coachBotDest,
            events: [{ type: 'message', message: { type: 'text', text: 'テスト' } }],
        })

        // コーチボット正当署名 -> OK
        const resCoachOk = await verifyIncomingLineWebhook({
            rawBody,
            signature: signWebhookBody(rawBody, coachSecret),
            destination: coachBotDest,
            officialChannelSecret: officialSecret,
            lookupCoachBot,
        })
        assert.equal(resCoachOk.ok, true)
        if (resCoachOk.ok) {
            assert.equal(resCoachOk.isOfficial, false)
            assert.equal(resCoachOk.bot?.botConfigId, coachBotConfigId)
        }

        // コーチボットに対して公式シークレット等で偽装 -> 401
        const resCoachSpoofOfficial = await verifyIncomingLineWebhook({
            rawBody,
            signature: signWebhookBody(rawBody, officialSecret),
            destination: coachBotDest,
            officialChannelSecret: officialSecret,
            lookupCoachBot,
        })
        assert.deepEqual(resCoachSpoofOfficial, {
            ok: false,
            status: 401,
            reason: 'invalid_coach_signature',
        })

        // コーチボットに対して別コーチシークレット -> 401
        const resCoachOther = await verifyIncomingLineWebhook({
            rawBody,
            signature: signWebhookBody(rawBody, otherCoachSecret),
            destination: coachBotDest,
            officialChannelSecret: officialSecret,
            lookupCoachBot,
        })
        assert.deepEqual(resCoachOther, {
            ok: false,
            status: 401,
            reason: 'invalid_coach_signature',
        })

        // 暗号化シークレット未登録の未移行ボット -> Fail-Closed 401
        const resUnmigrated = await verifyIncomingLineWebhook({
            rawBody,
            signature: signWebhookBody(rawBody, officialSecret),
            destination: unmigratedCoachDest,
            officialChannelSecret: officialSecret,
            lookupCoachBot,
        })
        assert.deepEqual(resUnmigrated, {
            ok: false,
            status: 401,
            reason: 'coach_secret_not_configured',
        })

        // 未知destination -> 401
        const resUnknown = await verifyIncomingLineWebhook({
            rawBody,
            signature: signWebhookBody(rawBody, coachSecret),
            destination: 'UunknownBot',
            officialChannelSecret: officialSecret,
            lookupCoachBot,
        })
        assert.deepEqual(resUnknown, {
            ok: false,
            status: 401,
            reason: 'unknown_bot_destination',
        })

        // 公式ボット正当署名 -> OK
        const officialBody = JSON.stringify({ destination: officialDest, events: [] })
        const resOfficialOk = await verifyIncomingLineWebhook({
            rawBody: officialBody,
            signature: signWebhookBody(officialBody, officialSecret),
            destination: officialDest,
            officialChannelSecret: officialSecret,
            lookupCoachBot,
        })
        assert.deepEqual(resOfficialOk, { ok: true, isOfficial: true })

        // 公式ボットに不正署名 / 空署名 / 環境変数未設定 -> 401
        const resOfficialInvalid = await verifyIncomingLineWebhook({
            rawBody: officialBody,
            signature: signWebhookBody(officialBody, coachSecret),
            destination: officialDest,
            officialChannelSecret: officialSecret,
            lookupCoachBot,
        })
        assert.deepEqual(resOfficialInvalid, {
            ok: false,
            status: 401,
            reason: 'invalid_official_signature',
        })

        const resMissingSig = await verifyIncomingLineWebhook({
            rawBody: officialBody,
            signature: '',
            destination: officialDest,
            officialChannelSecret: officialSecret,
            lookupCoachBot,
        })
        assert.deepEqual(resMissingSig, {
            ok: false,
            status: 401,
            reason: 'missing_destination_or_signature',
        })

        const resNoOfficialSecret = await verifyIncomingLineWebhook({
            rawBody: officialBody,
            signature: 'dummy',
            destination: officialDest,
            officialChannelSecret: '',
            lookupCoachBot,
        })
        assert.deepEqual(resNoOfficialSecret, {
            ok: false,
            status: 401,
            reason: 'official_secret_not_configured',
        })

        console.log('  [PASS] 3. Webhook署名検証 Fail-Closed (401/200) マトリックス検証')
    } finally {
        if (prevKey === undefined) delete process.env.LINE_SECRET_ENCRYPTION_KEY
        else process.env.LINE_SECRET_ENCRYPTION_KEY = prevKey
    }
}

async function runTestTaro0035E2ESimulation() {
    // テスト対象顧客ルール厳守: テスト太郎（会員番号 0035）のみを使用
    const prevKey = process.env.LINE_SECRET_ENCRYPTION_KEY
    const originalFetch = globalThis.fetch
    process.env.LINE_SECRET_ENCRYPTION_KEY = 'test-taro-0035-e2e-encryption-key-32bytes'
    clearCoachLineTokenCache()

    try {
        const shinkichiCoachId = '7e37b1f0-955c-4c31-86f7-657bec2366fe'
        const shinkichiBotConfigId = '77777777-7777-4777-8777-777777777777'
        const shinkichiBotUserId = 'UshinkichiBot0035'
        const shinkichiChannelId = '2008887776'
        const shinkichiChannelSecret = 'shinkichi-channel-secret-phase1'
        const testTaroLineUserId = 'U_TEST_TARO_0035'

        const encryptedSecret = encryptLineChannelSecret(shinkichiChannelSecret, shinkichiBotConfigId)

        // 送信テスト用 fetch モック（OAuth2 stateless 発行 + Messaging API push）
        const issuedToken = 'stateless-shinkichi-0035-15m-token'
        const capturedPushRequests: Array<{ authHeader: string; payload: any }> = []

        const mockFetchForE2E: typeof fetch = async (input, init) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
            if (url === 'https://api.line.me/oauth2/v3/token') {
                return new Response(
                    JSON.stringify({ access_token: issuedToken, expires_in: 900 }),
                    { status: 200 }
                )
            }
            if (url === 'https://api.line.me/v2/bot/message/push') {
                const headers = (init?.headers ?? {}) as Record<string, string>
                const body = JSON.parse(String(init?.body || '{}'))
                capturedPushRequests.push({
                    authHeader: headers['Authorization'] || '',
                    payload: body,
                })
                return new Response(JSON.stringify({ sentMessages: [] }), { status: 200 })
            }
            throw new Error(`Unexpected fetch URL in E2E simulation: ${url}`)
        }
        globalThis.fetch = mockFetchForE2E

        // A. 送信フロー: リマインド生成 -> 15分 stateless トークン解決 -> LineService.pushMessages
        const reminder = buildLessonReminderLineMessages({
            studentName: 'テスト太郎',
            coachName: '新吉コーチ',
            dateStr: '2026年12月12日（土）',
            timeStr: '10:00〜11:00',
            location: '東京体育館プール',
        })
        assert.ok(reminder.messages.length >= 2)
        assert.ok(reminder.historyText.includes('テスト太郎'))

        const resolvedToken = await resolveCoachAccessToken({
            botConfigId: shinkichiBotConfigId,
            credentials: {
                channel_id: shinkichiChannelId,
                channel_secret_encrypted: encryptedSecret,
            },
            legacyAccessToken: null,
        })
        assert.deepEqual(resolvedToken, { accessToken: issuedToken, source: 'stateless' })

        const lineService = new LineService()
        const pushSuccess = await lineService.pushMessages(
            testTaroLineUserId,
            reminder.messages,
            resolvedToken!.accessToken
        )
        assert.equal(pushSuccess, true)
        assert.equal(capturedPushRequests.length, 1)
        assert.equal(capturedPushRequests[0].authHeader, `Bearer ${issuedToken}`)
        assert.equal(capturedPushRequests[0].payload.to, testTaroLineUserId)
        assert.equal(capturedPushRequests[0].payload.messages.length, reminder.messages.length)

        // B. 受信フロー: テスト太郎(0035)からの返信Webhookを新吉コーチ固有シークレットで署名検証
        const inboundBody = JSON.stringify({
            destination: shinkichiBotUserId,
            events: [
                {
                    type: 'message',
                    source: { type: 'user', userId: testTaroLineUserId },
                    replyToken: 'reply-token-test-taro-0035',
                    message: { type: 'text', id: 'msg-0035', text: '明日の10時ですね、承知いたしました！' },
                    timestamp: 1765450000000,
                },
            ],
        })
        const validInboundSig = signWebhookBody(inboundBody, shinkichiChannelSecret)
        const lookup = async (dest: string) =>
            dest === shinkichiBotUserId
                ? {
                      botConfigId: shinkichiBotConfigId,
                      coachId: shinkichiCoachId,
                      botName: '新吉コーチ（スイムパートナーズ）',
                      gchatWebhookId: null,
                      channelSecretEncrypted: encryptedSecret,
                  }
                : null

        const verifiedInbound = await verifyIncomingLineWebhook({
            rawBody: inboundBody,
            signature: validInboundSig,
            destination: shinkichiBotUserId,
            officialChannelSecret: 'different-official-secret',
            lookupCoachBot: lookup,
        })
        assert.equal(verifiedInbound.ok, true)
        if (verifiedInbound.ok) {
            assert.equal(verifiedInbound.isOfficial, false)
            assert.equal(verifiedInbound.bot?.coachId, shinkichiCoachId)
            assert.equal(verifiedInbound.bot?.botName, '新吉コーチ（スイムパートナーズ）')
        }

        // 不正署名では 401 拒否
        const rejectedInbound = await verifyIncomingLineWebhook({
            rawBody: inboundBody,
            signature: signWebhookBody(inboundBody, 'forged-secret'),
            destination: shinkichiBotUserId,
            officialChannelSecret: 'different-official-secret',
            lookupCoachBot: lookup,
        })
        assert.deepEqual(rejectedInbound, {
            ok: false,
            status: 401,
            reason: 'invalid_coach_signature',
        })

        // C. Sanitizer でクライアントへ平文シークレット・暗号文・トークンが漏れないことを確認
        const sanitized = sanitizeLineBotConfigForClient(
            {
                id: shinkichiBotConfigId,
                coach_id: shinkichiCoachId,
                bot_id: shinkichiBotUserId,
                bot_name: '新吉コーチ（スイムパートナーズ）',
                gchat_webhook_id: null,
                channel_access_token: 'should-never-leak-token',
                channel_secret: 'should-never-leak-secret',
                auth_mode: 'stateless',
                secret_updated_at: '2026-12-11T12:00:00.000Z',
            },
            {
                channel_id: shinkichiChannelId,
                has_secret: true,
            }
        )
        const sanitizedJson = JSON.stringify(sanitized)
        assert.equal(sanitizedJson.includes('should-never-leak-token'), false)
        assert.equal(sanitizedJson.includes('should-never-leak-secret'), false)
        assert.equal('channel_access_token' in sanitized, false)
        assert.equal('channel_secret' in sanitized, false)
        assert.equal('channel_secret_encrypted' in sanitized, false)
        assert.equal(sanitized.channel_id, shinkichiChannelId)
        assert.equal(sanitized.has_secret, true)
        assert.equal(sanitized.auth_mode, 'stateless')

        console.log('  [PASS] 4. テスト太郎(0035)・新吉コーチ E2E送受信検証＆非漏洩確認')
    } finally {
        globalThis.fetch = originalFetch
        clearCoachLineTokenCache()
        if (prevKey === undefined) delete process.env.LINE_SECRET_ENCRYPTION_KEY
        else process.env.LINE_SECRET_ENCRYPTION_KEY = prevKey
    }
}

async function main() {
    console.log('Running LINE Token Phase 1 unit & E2E simulation tests...')
    await runCryptoTests()
    await runStatelessTokenAndFallbackTests()
    await runWebhookFailClosedMatrixTests()
    await runTestTaro0035E2ESimulation()
    console.log('ALL PHASE 1 TESTS PASSED.')
}

main().catch((err) => {
    console.error('Test failed:', err)
    process.exit(1)
})
