import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { NextRequest } from 'next/server'
import {
    computeMessageTextSha256,
    decryptGoogleChatRefreshToken,
    encryptGoogleChatRefreshToken,
    redactGoogleChatSecrets,
    resolveGoogleChatSecretMasterKey,
} from '../../src/lib/google-chat-secret-crypto'
import {
    authenticateAdminSessionOnly,
    authenticateGoogleChatSendOrAdmin,
} from '../../src/lib/google-chat-user-send-auth'
import {
    GOOGLE_CHAT_USER_SEND_EMAIL_SCOPE,
    GOOGLE_CHAT_USER_SEND_REQUIRED_CHAT_SCOPE,
    GOOGLE_CHAT_USER_SEND_SECRET_KEY,
    STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
    type CoachGoogleChatSpaceMapping,
    type CoachProfileSummary,
    type GoogleChatSendLogRecord,
    type GoogleChatTestSpaceConfig,
    type GoogleChatUserSendStore,
    type StoredSecretRow,
    buildGoogleChatUserSendAuthUrl,
    completeGoogleChatUserSendOAuthCallback,
    configureCoachGoogleChatSpace,
    configureGoogleChatTestSpace,
    disconnectGoogleChatUserSend,
    formatOAuthStateCookieValue,
    generateGoogleChatOAuthState,
    getGoogleChatUserSendConnectionStatus,
    sendApprovedGoogleChatMessageToCoach,
    sendGoogleChatTestMessageToOwnerSpace,
    validateExplicitGoogleChatSpaceInput,
    verifyGoogleChatOAuthState,
} from '../../src/lib/google-chat-user-send'

const COACH_A_ID = '11111111-1111-4111-8111-111111111111'
const COACH_B_ID = '22222222-2222-4222-8222-222222222222'
const ADMIN_USER_ID = '99999999-9999-4999-8999-999999999999'

/**
 * テスト用インメモリストア（PostgreSQL の UNIQUE(idempotency_key) と同等のアトミック排他を再現）
 */
function createInMemoryGoogleChatStore(options?: {
    coaches?: CoachProfileSummary[]
    allowDuplicateMappingsForAmbiguityProbe?: CoachGoogleChatSpaceMapping[]
}): GoogleChatUserSendStore & {
    rawGetSecretRow: () => StoredSecretRow | null
    rawGetAllLogs: () => GoogleChatSendLogRecord[]
} {
    let secretRow: StoredSecretRow | null = null
    let testSpaceConfig: GoogleChatTestSpaceConfig | null = null
    const coaches = new Map<string, CoachProfileSummary>()
    for (const c of options?.coaches ?? [
        {
            id: COACH_A_ID,
            fullName: '新吉 テストコーチA',
            email: 'coach-a@example.com',
            googleChatEmail: 'coach-a@gmail.com',
            role: 'coach',
        },
        {
            id: COACH_B_ID,
            fullName: '新吉 テストコーチB',
            email: 'coach-b@example.com',
            googleChatEmail: 'coach-b@gmail.com',
            role: 'coach',
        },
    ]) {
        coaches.set(c.id, c)
    }

    let mappings: CoachGoogleChatSpaceMapping[] = [
        ...(options?.allowDuplicateMappingsForAmbiguityProbe ?? []),
    ]
    const logsByKey = new Map<string, GoogleChatSendLogRecord>()
    const logsById = new Map<string, GoogleChatSendLogRecord>()

    return {
        rawGetSecretRow: () => secretRow,
        rawGetAllLogs: () => Array.from(logsById.values()),

        async readSecretRow() {
            return secretRow ? { ...secretRow, metadata: { ...secretRow.metadata } } : null
        },
        async writeSecretRow({ encryptedValue, metadata }) {
            secretRow = {
                encryptedValue,
                metadata: { ...metadata },
                updatedAt: new Date().toISOString(),
            }
        },
        async updateSecretMetadata(patch) {
            if (!secretRow) return
            secretRow = {
                ...secretRow,
                metadata: { ...secretRow.metadata, ...patch },
                updatedAt: new Date().toISOString(),
            }
        },
        async deleteSecretRow() {
            secretRow = null
        },

        async getCoachProfile(coachId) {
            return coaches.get(coachId) ?? null
        },
        async listCoaches() {
            return Array.from(coaches.values())
        },

        async getCoachSpaceMappingsByCoachId(coachId) {
            return mappings.filter((m) => m.coachId === coachId)
        },
        async getCoachSpaceMappingsBySpaceName(spaceName) {
            return mappings.filter((m) => m.spaceName === spaceName)
        },
        async listAllCoachSpaceMappings() {
            return [...mappings]
        },
        async upsertCoachSpaceMapping({
            coachId,
            spaceName,
            spaceDisplayName,
            isEnabled,
            configuredBy,
        }) {
            const nowIso = new Date().toISOString()
            const existingIdx = mappings.findIndex((m) => m.coachId === coachId)
            const next: CoachGoogleChatSpaceMapping = {
                coachId,
                spaceName,
                spaceDisplayName,
                isEnabled,
                configuredBy,
                createdAt: existingIdx >= 0 ? mappings[existingIdx].createdAt : nowIso,
                updatedAt: nowIso,
            }
            if (existingIdx >= 0) {
                mappings[existingIdx] = next
            } else {
                mappings.push(next)
            }
            return next
        },
        async deleteCoachSpaceMapping(coachId) {
            mappings = mappings.filter((m) => m.coachId !== coachId)
        },

        async getTestSpaceConfig() {
            return testSpaceConfig ? { ...testSpaceConfig } : null
        },
        async saveTestSpaceConfig(cfg) {
            testSpaceConfig = cfg ? { ...cfg } : null
        },

        async claimSendLog(params) {
            const existing = logsByKey.get(params.idempotencyKey)
            if (existing) {
                return { claimed: false, existing: { ...existing } }
            }
            const nowIso = new Date().toISOString()
            const record: GoogleChatSendLogRecord = {
                id: crypto.randomUUID(),
                idempotencyKey: params.idempotencyKey,
                isTest: params.isTest,
                coachId: params.coachId,
                spaceName: params.spaceName,
                textSha256: params.textSha256,
                textLength: params.textLength,
                approvalInfo: { ...params.approvalInfo },
                actorType: params.actorType,
                actorId: params.actorId,
                senderEmail: params.senderEmail,
                status: 'in_progress',
                googleChatMessageName: null,
                googleChatCreateTime: null,
                errorCode: null,
                errorSummary: null,
                createdAt: nowIso,
                updatedAt: nowIso,
            }
            logsByKey.set(params.idempotencyKey, record)
            logsById.set(record.id, record)
            return { claimed: true, record: { ...record } }
        },
        async updateSendLog(id, patch) {
            const current = logsById.get(id)
            if (!current) {
                throw new Error('log not found')
            }
            const updated: GoogleChatSendLogRecord = {
                ...current,
                ...(patch.spaceName !== undefined ? { spaceName: patch.spaceName } : {}),
                ...(patch.status !== undefined ? { status: patch.status } : {}),
                ...(patch.googleChatMessageName !== undefined
                    ? { googleChatMessageName: patch.googleChatMessageName }
                    : {}),
                ...(patch.googleChatCreateTime !== undefined
                    ? { googleChatCreateTime: patch.googleChatCreateTime }
                    : {}),
                ...(patch.errorCode !== undefined ? { errorCode: patch.errorCode } : {}),
                ...(patch.errorSummary !== undefined ? { errorSummary: patch.errorSummary } : {}),
                updatedAt: new Date().toISOString(),
            }
            logsById.set(id, updated)
            logsByKey.set(updated.idempotencyKey, updated)
            return { ...updated }
        },
        async listRecentSendLogs(limit = 30) {
            return Array.from(logsById.values()).slice(0, limit)
        },
    }
}

async function runCryptoAndKeyTests() {
    const saved = {
        primary: process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY,
        v2: process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY_V2,
        fallback: process.env.SYSTEM_SECRETS_ENCRYPTION_KEY,
        serviceRole: process.env.SUPABASE_SERVICE_ROLE_KEY,
    }

    try {
        delete process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY
        delete process.env.SYSTEM_SECRETS_ENCRYPTION_KEY
        process.env.SUPABASE_SERVICE_ROLE_KEY =
            'service-role-key-must-never-be-used-for-google-chat-encryption'

        assert.throws(() => resolveGoogleChatSecretMasterKey(1), /未設定/)

        process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY = 'too-short'
        assert.throws(() => resolveGoogleChatSecretMasterKey(1), /短すぎます/)

        delete process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY
        process.env.SYSTEM_SECRETS_ENCRYPTION_KEY = 'fallback-system-secrets-master-key-32chars'
        assert.equal(resolveGoogleChatSecretMasterKey(1).length, 32)

        const hexKey = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789'
        process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY = hexKey
        assert.equal(resolveGoogleChatSecretMasterKey(1).toString('hex'), hexKey)

        const refresh = '1//0gTestRefreshTokenValueXYZ123456'
        const encrypted = encryptGoogleChatRefreshToken(
            refresh,
            GOOGLE_CHAT_USER_SEND_SECRET_KEY,
            1
        )
        assert.ok(encrypted.startsWith('v1:'))
        assert.equal(encrypted.includes(refresh), false)
        assert.equal(
            decryptGoogleChatRefreshToken(encrypted, GOOGLE_CHAT_USER_SEND_SECRET_KEY),
            refresh
        )

        // 別キー名（AAD不一致）では復号不可
        assert.throws(() => decryptGoogleChatRefreshToken(encrypted, 'different_secret_key'))

        // 認証タグ改ざんで復号不可
        const parts = encrypted.split(':')
        const tag = Buffer.from(parts[2], 'base64')
        tag[0] ^= 0xff
        parts[2] = tag.toString('base64')
        assert.throws(() =>
            decryptGoogleChatRefreshToken(parts.join(':'), GOOGLE_CHAT_USER_SEND_SECRET_KEY)
        )

        console.log('  [PASS] 1. AES-256-GCM暗号化・AADバインド・鍵分離（service_role非流用）')
    } finally {
        if (saved.primary === undefined) delete process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY
        else process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY = saved.primary
        if (saved.v2 === undefined) delete process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY_V2
        else process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY_V2 = saved.v2
        if (saved.fallback === undefined) delete process.env.SYSTEM_SECRETS_ENCRYPTION_KEY
        else process.env.SYSTEM_SECRETS_ENCRYPTION_KEY = saved.fallback
        if (saved.serviceRole === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
        else process.env.SUPABASE_SERVICE_ROLE_KEY = saved.serviceRole
    }
}

async function runOAuthAccountAndStateTests() {
    const saved = {
        cid: process.env.GOOGLE_CHAT_USER_SEND_CLIENT_ID,
        csec: process.env.GOOGLE_CHAT_USER_SEND_CLIENT_SECRET,
        enc: process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY,
        appUrl: process.env.NEXT_PUBLIC_APP_URL,
    }

    process.env.GOOGLE_CHAT_USER_SEND_CLIENT_ID = 'test-client-id.apps.googleusercontent.com'
    process.env.GOOGLE_CHAT_USER_SEND_CLIENT_SECRET = 'GOCSPX-testClientSecretForUnitTest123'
    process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY =
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
    process.env.NEXT_PUBLIC_APP_URL = 'https://manager.swim-partners.com'

    try {
        // 1. OAuth認可URLの最小スコープ・offline・state・include_granted_scopes=false確認
        const state = generateGoogleChatOAuthState()
        const authUrl = new URL(buildGoogleChatUserSendAuthUrl(state))
        assert.equal(
            authUrl.searchParams.get('redirect_uri'),
            'https://manager.swim-partners.com/api/admin/google-chat/user-send/callback'
        )
        assert.equal(authUrl.searchParams.get('access_type'), 'offline')
        assert.equal(authUrl.searchParams.get('prompt'), 'consent')
        assert.equal(authUrl.searchParams.get('include_granted_scopes'), 'false')
        assert.equal(
            authUrl.searchParams.get('login_hint'),
            STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL
        )
        const requestedScopes = (authUrl.searchParams.get('scope') || '').split(' ')
        assert.deepEqual(requestedScopes, [
            GOOGLE_CHAT_USER_SEND_REQUIRED_CHAT_SCOPE,
            GOOGLE_CHAT_USER_SEND_EMAIL_SCOPE,
        ])
        assert.equal(requestedScopes.includes('https://www.googleapis.com/auth/chat.spaces.create'), false)

        // 2. OAuth state 不一致・Cookie欠落・別管理者セッションでの拒否（CSRF対策）
        const validCookie = formatOAuthStateCookieValue(ADMIN_USER_ID, state)
        assert.equal(
            verifyGoogleChatOAuthState({
                cookieValue: validCookie,
                queryState: state,
                currentAdminUserId: ADMIN_USER_ID,
            }),
            true
        )
        assert.equal(
            verifyGoogleChatOAuthState({
                cookieValue: validCookie,
                queryState: generateGoogleChatOAuthState(),
                currentAdminUserId: ADMIN_USER_ID,
            }),
            false,
            'state不一致を拒否すること'
        )
        assert.equal(
            verifyGoogleChatOAuthState({
                cookieValue: '',
                queryState: state,
                currentAdminUserId: ADMIN_USER_ID,
            }),
            false,
            'Cookie欠落を拒否すること'
        )
        assert.equal(
            verifyGoogleChatOAuthState({
                cookieValue: validCookie,
                queryState: state,
                currentAdminUserId: '88888888-8888-4888-8888-888888888888',
            }),
            false,
            '開始した管理者と異なるセッションでのコールバックを拒否すること'
        )

        // 3. info@swim-partners.com 以外のアカウント拒否＆未保存＆一時トークン失効要求
        const store = createInMemoryGoogleChatStore()
        let revokeCalled = false
        const wrongAccountRes = await completeGoogleChatUserSendOAuthCallback({
            code: 'auth-code-wrong-user',
            adminUserId: ADMIN_USER_ID,
            store,
            fetchImpl: async (url) => {
                if (url.includes('oauth2.googleapis.com/token')) {
                    return new Response(
                        JSON.stringify({
                            access_token: 'ya29.wrongUserAccessToken',
                            refresh_token: '1//0gWrongUserRefreshToken',
                            scope: `${GOOGLE_CHAT_USER_SEND_REQUIRED_CHAT_SCOPE} ${GOOGLE_CHAT_USER_SEND_EMAIL_SCOPE}`,
                        }),
                        { status: 200 }
                    )
                }
                if (url.includes('userinfo')) {
                    return new Response(
                        JSON.stringify({
                            email: 'other-staff@swim-partners.com',
                            verified_email: true,
                        }),
                        { status: 200 }
                    )
                }
                if (url.includes('oauth2.googleapis.com/revoke')) {
                    revokeCalled = true
                    return new Response('', { status: 200 })
                }
                throw new Error(`Unexpected URL: ${url}`)
            },
        })
        assert.equal(wrongAccountRes.success, false)
        if (!wrongAccountRes.success) {
            assert.equal(wrongAccountRes.errorCode, 'unauthorized_google_account')
            assert.equal(wrongAccountRes.rejectedEmail, 'other-staff@swim-partners.com')
        }
        assert.equal(store.rawGetSecretRow(), null, '別アカウントのトークンは絶対に保存しないこと')
        assert.equal(revokeCalled, true, '拒否アカウントの一時トークンを失効要求すること')

        // 4. verified_email=false の場合も拒否
        const unverifiedRes = await completeGoogleChatUserSendOAuthCallback({
            code: 'auth-code-unverified',
            adminUserId: ADMIN_USER_ID,
            store,
            fetchImpl: async (url) => {
                if (url.includes('oauth2.googleapis.com/token')) {
                    return new Response(
                        JSON.stringify({
                            access_token: 'ya29.unverifiedAccess',
                            refresh_token: '1//0gUnverifiedRefresh',
                        }),
                        { status: 200 }
                    )
                }
                if (url.includes('userinfo')) {
                    return new Response(
                        JSON.stringify({
                            email: 'info@swim-partners.com',
                            verified_email: false,
                        }),
                        { status: 200 }
                    )
                }
                return new Response('', { status: 200 })
            },
        })
        assert.equal(unverifiedRes.success, false)
        assert.equal(store.rawGetSecretRow(), null)

        // 5. info@swim-partners.com 本人認可成功・暗号化保存・access_token非保存・切断（保存トークン削除）
        const plainRefresh = '1//0gValidInfoSwimPartnersRefreshToken98765'
        const plainAccess = 'ya29.EphemeralInfoSwimPartnersAccessToken54321'
        const okRes = await completeGoogleChatUserSendOAuthCallback({
            code: 'auth-code-valid-info',
            adminUserId: ADMIN_USER_ID,
            store,
            fetchImpl: async (url) => {
                if (url.includes('oauth2.googleapis.com/token')) {
                    return new Response(
                        JSON.stringify({
                            access_token: plainAccess,
                            refresh_token: plainRefresh,
                            scope: `${GOOGLE_CHAT_USER_SEND_REQUIRED_CHAT_SCOPE} ${GOOGLE_CHAT_USER_SEND_EMAIL_SCOPE}`,
                        }),
                        { status: 200 }
                    )
                }
                if (url.includes('userinfo')) {
                    return new Response(
                        JSON.stringify({
                            email: 'INFO@swim-partners.com',
                            verified_email: true,
                        }),
                        { status: 200 }
                    )
                }
                throw new Error(`Unexpected URL: ${url}`)
            },
        })
        assert.equal(okRes.success, true)

        const stored = store.rawGetSecretRow()
        assert.ok(stored)
        assert.equal(stored.encryptedValue.includes(plainRefresh), false, '平文refresh_tokenを保存しないこと')
        assert.equal(stored.encryptedValue.includes(plainAccess), false, 'access_tokenを保存しないこと')
        assert.equal(JSON.stringify(stored.metadata).includes(plainRefresh), false)
        assert.equal(JSON.stringify(stored.metadata).includes(plainAccess), false)

        const statusConnected = await getGoogleChatUserSendConnectionStatus({ store })
        assert.equal(statusConnected.connected, true)
        assert.equal(statusConnected.connectionState, 'connected')
        assert.equal(statusConnected.authorizedEmail, 'info@swim-partners.com')
        assert.equal(JSON.stringify(statusConnected).includes(plainRefresh), false)

        // 切断（保存トークン削除）
        let disconnectRevoked = false
        await disconnectGoogleChatUserSend({
            store,
            fetchImpl: async (url) => {
                if (url.includes('oauth2.googleapis.com/revoke')) {
                    disconnectRevoked = true
                }
                return new Response('', { status: 200 })
            },
        })
        assert.equal(disconnectRevoked, true)
        assert.equal(store.rawGetSecretRow(), null, '切断後に保存トークンが削除されていること')

        const statusAfterDisconnect = await getGoogleChatUserSendConnectionStatus({ store })
        assert.equal(statusAfterDisconnect.connected, false)
        assert.equal(statusAfterDisconnect.connectionState, 'disconnected')

        console.log('  [PASS] 2. OAuth最小スコープ・state不一致拒否・info@以外のアカウント拒否・切断削除')
    } finally {
        if (saved.cid === undefined) delete process.env.GOOGLE_CHAT_USER_SEND_CLIENT_ID
        else process.env.GOOGLE_CHAT_USER_SEND_CLIENT_ID = saved.cid
        if (saved.csec === undefined) delete process.env.GOOGLE_CHAT_USER_SEND_CLIENT_SECRET
        else process.env.GOOGLE_CHAT_USER_SEND_CLIENT_SECRET = saved.csec
        if (saved.enc === undefined) delete process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY
        else process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY = saved.enc
        if (saved.appUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL
        else process.env.NEXT_PUBLIC_APP_URL = saved.appUrl
    }
}

async function runApiAuthenticationTests() {
    const saved = {
        museChatKey: process.env.MUSE_GOOGLE_CHAT_API_KEY,
        museProvKey: process.env.MUSE_PROVISION_API_KEY,
        cronSecret: process.env.CRON_SECRET,
    }

    try {
        const validMuseKey = 'muse_gchat_api_key_at_least_32_characters_long_secure_001'
        process.env.MUSE_GOOGLE_CHAT_API_KEY = validMuseKey
        process.env.CRON_SECRET = 'cron_secret_at_least_32_characters_long_must_not_work_here'

        // 1. 未認証リクエスト拒否 (401)
        const unauthReq = new NextRequest(
            'https://manager.swim-partners.com/api/admin/google-chat/user-send/send',
            { method: 'POST' }
        )
        const unauthRes = await authenticateGoogleChatSendOrAdmin(unauthReq, {
            resolveAdminSession: async () => ({ userId: null, role: null }),
        })
        assert.equal(unauthRes.authorized, false)
        assert.equal(unauthRes.statusCode, 401)

        // 2. 一般コーチセッションの拒否 (403)
        const coachRes = await authenticateGoogleChatSendOrAdmin(unauthReq, {
            resolveAdminSession: async () => ({ userId: COACH_A_ID, role: 'coach' }),
        })
        assert.equal(coachRes.authorized, false)
        assert.equal(coachRes.statusCode, 403)

        const coachAdminOnly = await authenticateAdminSessionOnly({
            resolveAdminSession: async () => ({ userId: COACH_A_ID, role: 'coach' }),
        })
        assert.equal(coachAdminOnly.authorized, false)
        assert.equal(coachAdminOnly.statusCode, 403)

        // 3. CRON_SECRET 流用の拒否 (401)
        const cronReq = new NextRequest(
            'https://manager.swim-partners.com/api/admin/google-chat/user-send/send',
            {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${process.env.CRON_SECRET}`,
                },
            }
        )
        const cronRes = await authenticateGoogleChatSendOrAdmin(cronReq, {
            resolveAdminSession: async () => ({ userId: ADMIN_USER_ID, role: 'admin' }),
        })
        assert.equal(cronRes.authorized, false)
        assert.equal(cronRes.statusCode, 401, '不正Bearer提示時は管理者セッションへフォールバックせず401拒否')

        // 4. 有効な Muse APIキーでの認証成功
        const museReq = new NextRequest(
            'https://manager.swim-partners.com/api/admin/google-chat/user-send/send',
            {
                method: 'POST',
                headers: {
                    'x-muse-api-key': validMuseKey,
                    'x-muse-actor': 'muse-pm-agent',
                },
            }
        )
        const museRes = await authenticateGoogleChatSendOrAdmin(museReq, {
            resolveAdminSession: async () => ({ userId: null, role: null }),
        })
        assert.equal(museRes.authorized, true)
        assert.equal(museRes.actorType, 'muse_api')
        assert.equal(museRes.actorId, 'muse-pm-agent')

        // 5. 管理者セッションでの認証成功
        const adminRes = await authenticateGoogleChatSendOrAdmin(unauthReq, {
            resolveAdminSession: async () => ({ userId: ADMIN_USER_ID, role: 'admin' }),
        })
        assert.equal(adminRes.authorized, true)
        assert.equal(adminRes.actorType, 'admin')
        assert.equal(adminRes.actorId, ADMIN_USER_ID)

        console.log('  [PASS] 3. 未認証API・非管理者403・不正APIキー/CRON_SECRET拒否・Muse/Admin認証')
    } finally {
        if (saved.museChatKey === undefined) delete process.env.MUSE_GOOGLE_CHAT_API_KEY
        else process.env.MUSE_GOOGLE_CHAT_API_KEY = saved.museChatKey
        if (saved.museProvKey === undefined) delete process.env.MUSE_PROVISION_API_KEY
        else process.env.MUSE_PROVISION_API_KEY = saved.museProvKey
        if (saved.cronSecret === undefined) delete process.env.CRON_SECRET
        else process.env.CRON_SECRET = saved.cronSecret
    }
}

async function runSpaceMappingAndSendPipelineTests() {
    const saved = {
        cid: process.env.GOOGLE_CHAT_USER_SEND_CLIENT_ID,
        csec: process.env.GOOGLE_CHAT_USER_SEND_CLIENT_SECRET,
        enc: process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY,
    }

    const CANARY_CLIENT_SECRET = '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77'
    const CANARY_REFRESH_TOKEN = '1//0gCanaryRefreshTokenDoNotLeak888'
    const CANARY_ACCESS_TOKEN = 'ya29.CanaryAccessTokenDoNotLeak999'
    const CANARY_WEBHOOK_KEY = 'AIzaSyCanaryWebhookKeyDoNotLeak111'
    const CANARY_WEBHOOK_TOKEN = 'CanaryWebhookTokenDoNotLeak222'
    const CANARY_ENCRYPTION_KEY =
        '99887766554433221100ffeeddccbbaa99887766554433221100ffeeddccbbaa'

    process.env.GOOGLE_CHAT_USER_SEND_CLIENT_ID = 'unit-test-client.apps.googleusercontent.com'
    process.env.GOOGLE_CHAT_USER_SEND_CLIENT_SECRET = CANARY_CLIENT_SECRET
    process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY = CANARY_ENCRYPTION_KEY

    const capturedConsoleOutputs: string[] = []
    const origLog = console.log
    const origWarn = console.warn
    const origError = console.error

    console.log = (...args: unknown[]) => {
        capturedConsoleOutputs.push(args.map(String).join(' '))
    }
    console.warn = (...args: unknown[]) => {
        capturedConsoleOutputs.push(args.map(String).join(' '))
    }
    console.error = (...args: unknown[]) => {
        capturedConsoleOutputs.push(args.map(String).join(' '))
    }

    const assertNoSecretLeaked = (target: unknown, contextLabel: string) => {
        const serialized = typeof target === 'string' ? target : JSON.stringify(target)
        for (const secret of [
            CANARY_CLIENT_SECRET,
            CANARY_REFRESH_TOKEN,
            CANARY_ACCESS_TOKEN,
            CANARY_WEBHOOK_KEY,
            CANARY_WEBHOOK_TOKEN,
            CANARY_ENCRYPTION_KEY,
        ]) {
            assert.equal(
                serialized.includes(secret),
                false,
                `[${contextLabel}] 秘密情報が漏洩してはならない`
            )
        }
    }

    try {
        // --- 4-1. Webhook URL の拒否と key/token 非保存・非露出 ---
        const webhookUrlWithSecrets = `https://chat.googleapis.com/v1/spaces/AAAAcoach1/messages?key=${CANARY_WEBHOOK_KEY}&token=${CANARY_WEBHOOK_TOKEN}`
        const whValidation = validateExplicitGoogleChatSpaceInput(webhookUrlWithSecrets)
        assert.equal(whValidation.valid, false)
        if (!whValidation.valid) {
            assert.equal(whValidation.errorCode, 'webhook_url_forbidden')
            assertNoSecretLeaked(whValidation, 'validateExplicitGoogleChatSpaceInput')
        }

        const store = createInMemoryGoogleChatStore()
        const whConfigureRes = await configureCoachGoogleChatSpace({
            coachId: COACH_A_ID,
            spaceName: webhookUrlWithSecrets,
            adminUserId: ADMIN_USER_ID,
            store,
        })
        assert.equal(whConfigureRes.success, false)
        assertNoSecretLeaked(whConfigureRes, 'configureCoachGoogleChatSpace(webhook)')
        assert.equal((await store.listAllCoachSpaceMappings()).length, 0)

        // 全体スペース（spaces/AAQApUyscrc）の個別コーチ設定拒否
        const globalSpaceRes = await configureCoachGoogleChatSpace({
            coachId: COACH_A_ID,
            spaceName: 'spaces/AAQApUyscrc',
            adminUserId: ADMIN_USER_ID,
            store,
        })
        assert.equal(globalSpaceRes.success, false)
        if (!globalSpaceRes.success) {
            assert.equal(globalSpaceRes.errorCode, 'global_space_forbidden')
        }

        // --- 4-2. 未接続状態での送信拒否（oauth_not_connected） ---
        await configureCoachGoogleChatSpace({
            coachId: COACH_A_ID,
            spaceName: 'spaces/AAAACoachSpaceA1',
            spaceDisplayName: '新吉 テストコーチA連絡スペース',
            adminUserId: ADMIN_USER_ID,
            store,
        })

        const validApproval = {
            approved_by: 'owner:新吉航大',
            approved_at: '2026-12-11T11:30:00Z',
            approval_reference: 'task-20261211-007',
            approval_channel: 'muse_approval',
        }

        const notConnectedSend = await sendApprovedGoogleChatMessageToCoach({
            rawBody: {
                coach_id: COACH_A_ID,
                text: '明日の体験レッスンのご案内です。',
                idempotency_key: 'idem-not-connected-001',
                approval: validApproval,
            },
            actorType: 'muse_api',
            actorId: 'muse',
            store,
            fetchImpl: async () => {
                throw new Error('未接続時は外部HTTPを一切呼んではならない')
            },
        })
        assert.equal(notConnectedSend.success, false)
        assert.equal(notConnectedSend.status, 'failed')
        assert.equal(notConnectedSend.errorCode, 'oauth_not_connected')

        // OAuth接続済みにする
        await store.writeSecretRow({
            encryptedValue: encryptGoogleChatRefreshToken(
                CANARY_REFRESH_TOKEN,
                GOOGLE_CHAT_USER_SEND_SECRET_KEY,
                1
            ),
            metadata: {
                email: STRICT_ALLOWED_GOOGLE_CHAT_SENDER_EMAIL,
                scopes: [
                    GOOGLE_CHAT_USER_SEND_REQUIRED_CHAT_SCOPE,
                    GOOGLE_CHAT_USER_SEND_EMAIL_SCOPE,
                ],
                token_status: 'active',
            },
            updatedBy: ADMIN_USER_ID,
        })

        // --- 4-3. 送信先未設定コーチへの送信拒否（表示名一致へフォールバックしない） ---
        const unconfiguredCoachSend = await sendApprovedGoogleChatMessageToCoach({
            rawBody: {
                coach_id: COACH_B_ID, // 未設定
                text: '送信先未設定コーチへの連絡テスト',
                idempotency_key: 'idem-unconfigured-coach-001',
                approval: validApproval,
            },
            actorType: 'muse_api',
            actorId: 'muse',
            store,
            fetchImpl: async () => {
                throw new Error('送信先未設定時はGoogle APIを一切呼んではならない')
            },
        })
        assert.equal(unconfiguredCoachSend.success, false)
        assert.equal(unconfiguredCoachSend.errorCode, 'destination_not_configured')

        // --- 4-4. 曖昧な送信先（複数コーチ重複マッピング）での送信拒否 ---
        const ambiguousStore = createInMemoryGoogleChatStore({
            allowDuplicateMappingsForAmbiguityProbe: [
                {
                    coachId: COACH_A_ID,
                    spaceName: 'spaces/AAAASharedAmbiguous',
                    spaceDisplayName: '共有スペース',
                    isEnabled: true,
                    configuredBy: ADMIN_USER_ID,
                    createdAt: '2026-12-11T00:00:00Z',
                    updatedAt: '2026-12-11T00:00:00Z',
                },
                {
                    coachId: COACH_B_ID,
                    spaceName: 'spaces/AAAASharedAmbiguous',
                    spaceDisplayName: '共有スペース',
                    isEnabled: true,
                    configuredBy: ADMIN_USER_ID,
                    createdAt: '2026-12-11T00:00:00Z',
                    updatedAt: '2026-12-11T00:00:00Z',
                },
            ],
        })
        const ambiguousRes = await sendApprovedGoogleChatMessageToCoach({
            rawBody: {
                coach_id: COACH_A_ID,
                text: '重複スペース検証',
                idempotency_key: 'idem-ambiguous-001',
                approval: validApproval,
            },
            actorType: 'admin',
            actorId: ADMIN_USER_ID,
            store: ambiguousStore,
            fetchImpl: async () => {
                throw new Error('曖昧な送信先では外部送信してはならない')
            },
        })
        assert.equal(ambiguousRes.success, false)
        assert.equal(ambiguousRes.errorCode, 'ambiguous_destination')

        // --- 4-5. テキスト専用違反（cardsV2）・承認欠落・idempotency_key欠落の拒否 ---
        const cardViolation = await sendApprovedGoogleChatMessageToCoach({
            rawBody: {
                coach_id: COACH_A_ID,
                text: 'カード付きは不可',
                cardsV2: [{ cardId: 'c1' }],
                idempotency_key: 'idem-card-001',
                approval: validApproval,
            },
            actorType: 'muse_api',
            actorId: 'muse',
            store,
        })
        assert.equal(cardViolation.success, false)
        assert.equal(cardViolation.httpStatus, 400)
        assert.equal(cardViolation.errorCode, 'text_only_violation')

        const missingIdem = await sendApprovedGoogleChatMessageToCoach({
            rawBody: {
                coach_id: COACH_A_ID,
                text: 'idempotency無し',
                approval: validApproval,
            },
            actorType: 'muse_api',
            actorId: 'muse',
            store,
        })
        assert.equal(missingIdem.success, false)
        assert.equal(missingIdem.httpStatus, 400)
        assert.equal(missingIdem.errorCode, 'missing_idempotency_key')

        const missingApproval = await sendApprovedGoogleChatMessageToCoach({
            rawBody: {
                coach_id: COACH_A_ID,
                text: '未承認テキスト',
                idempotency_key: 'idem-no-approval-001',
            },
            actorType: 'muse_api',
            actorId: 'muse',
            store,
        })
        assert.equal(missingApproval.success, false)
        assert.equal(missingApproval.httpStatus, 400)
        assert.equal(missingApproval.errorCode, 'approval_required')

        // --- 4-6. 正常送信 ＆ idempotency による二重送信防止（並行・逐次・別本文衝突） ---
        let chatCreateCalls = 0
        const messageBody = '新吉です！来週火曜14:00の体験レッスン担当をお願いいたします。'

        const mockSuccessFetch = async (url: string, init?: RequestInit) => {
            if (url.includes('oauth2.googleapis.com/token')) {
                return new Response(
                    JSON.stringify({ access_token: CANARY_ACCESS_TOKEN, expires_in: 3600 }),
                    { status: 200 }
                )
            }
            if (url.startsWith('https://chat.googleapis.com/v1/spaces/AAAACoachSpaceA1/messages')) {
                chatCreateCalls++
                const headers = init?.headers as Record<string, string>
                assert.equal(headers.Authorization, `Bearer ${CANARY_ACCESS_TOKEN}`)
                const sentJson = JSON.parse(String(init?.body || '{}'))
                assert.deepEqual(Object.keys(sentJson), ['text'], 'テキストのみ送信されること')
                assert.equal(sentJson.text, messageBody)
                await new Promise((r) => setTimeout(r, 15))
                return new Response(
                    JSON.stringify({
                        name: 'spaces/AAAACoachSpaceA1/messages/msg-001',
                        createTime: '2026-12-11T11:35:00.000000Z',
                    }),
                    { status: 200 }
                )
            }
            throw new Error(`Unexpected fetch URL: ${url}`)
        }

        // 同一キーで同時並行2リクエスト
        const [parallel1, parallel2] = await Promise.all([
            sendApprovedGoogleChatMessageToCoach({
                rawBody: {
                    coach_id: COACH_A_ID,
                    text: messageBody,
                    idempotency_key: 'idem-success-001',
                    approval: validApproval,
                },
                actorType: 'muse_api',
                actorId: 'muse',
                store,
                fetchImpl: mockSuccessFetch,
            }),
            sendApprovedGoogleChatMessageToCoach({
                rawBody: {
                    coach_id: COACH_A_ID,
                    text: messageBody,
                    idempotency_key: 'idem-success-001',
                    approval: validApproval,
                },
                actorType: 'muse_api',
                actorId: 'muse',
                store,
                fetchImpl: mockSuccessFetch,
            }),
        ])

        assert.equal(chatCreateCalls, 1, '同時並行リクエストでも Google Chat API は1回しか呼ばれないこと')
        const primarySend = parallel1.idempotentReplay ? parallel2 : parallel1
        assert.equal(primarySend.success, true)
        assert.equal(primarySend.status, 'sent')
        assert.equal(primarySend.messageName, 'spaces/AAAACoachSpaceA1/messages/msg-001')
        assert.equal(primarySend.textSha256, computeMessageTextSha256(messageBody))
        assertNoSecretLeaked(primarySend, 'primarySendResponse')

        // 完了後の同一キー再送 -> 再送信せず既存成功結果を返却
        const replayRes = await sendApprovedGoogleChatMessageToCoach({
            rawBody: {
                coach_id: COACH_A_ID,
                text: messageBody,
                idempotency_key: 'idem-success-001',
                approval: validApproval,
            },
            actorType: 'muse_api',
            actorId: 'muse',
            store,
            fetchImpl: async () => {
                throw new Error('idempotent replay 時に外部APIを呼んではならない')
            },
        })
        assert.equal(replayRes.success, true)
        assert.equal(replayRes.idempotentReplay, true)
        assert.equal(replayRes.status, 'sent')
        assert.equal(replayRes.messageName, 'spaces/AAAACoachSpaceA1/messages/msg-001')
        assert.equal(chatCreateCalls, 1)

        // 同一キーで異なる本文を送った場合 -> 二重送信せず 409 idempotency_conflict
        const conflictRes = await sendApprovedGoogleChatMessageToCoach({
            rawBody: {
                coach_id: COACH_A_ID,
                text: '別の本文に書き換えたリクエスト',
                idempotency_key: 'idem-success-001',
                approval: validApproval,
            },
            actorType: 'muse_api',
            actorId: 'muse',
            store,
            fetchImpl: async () => {
                throw new Error('conflict時に外部APIを呼んではならない')
            },
        })
        assert.equal(conflictRes.success, false)
        assert.equal(conflictRes.httpStatus, 409)
        assert.equal(conflictRes.errorCode, 'idempotency_conflict')

        // --- 4-7. タイムアウト等で成否不明（unknown）時の自動再送防止＆同一キー再送防止 ---
        let timeoutAttemptCalls = 0
        const timeoutRes = await sendApprovedGoogleChatMessageToCoach({
            rawBody: {
                coach_id: COACH_A_ID,
                text: 'タイムアウト検証メッセージ',
                idempotency_key: 'idem-timeout-unknown-001',
                approval: validApproval,
            },
            actorType: 'muse_api',
            actorId: 'muse',
            store,
            fetchImpl: async (url) => {
                if (url.includes('oauth2.googleapis.com/token')) {
                    return new Response(
                        JSON.stringify({ access_token: CANARY_ACCESS_TOKEN }),
                        { status: 200 }
                    )
                }
                timeoutAttemptCalls++
                const timeoutErr = new Error('The operation was aborted due to timeout')
                timeoutErr.name = 'TimeoutError'
                throw timeoutErr
            },
        })

        assert.equal(timeoutAttemptCalls, 1, 'タイムアウト時に自動リトライしないこと')
        assert.equal(timeoutRes.success, false)
        assert.equal(timeoutRes.status, 'unknown')
        assert.equal(timeoutRes.errorCode, 'upstream_timeout')
        assert.equal(timeoutRes.httpStatus, 504)

        // unknown 状態の同一 idempotency_key で再送要求されても絶対に再送しない
        const retryAfterUnknown = await sendApprovedGoogleChatMessageToCoach({
            rawBody: {
                coach_id: COACH_A_ID,
                text: 'タイムアウト検証メッセージ',
                idempotency_key: 'idem-timeout-unknown-001',
                approval: validApproval,
            },
            actorType: 'muse_api',
            actorId: 'muse',
            store,
            fetchImpl: async () => {
                throw new Error('unknown状態の同一キー再リクエストで再送してはならない')
            },
        })
        assert.equal(retryAfterUnknown.success, false)
        assert.equal(retryAfterUnknown.idempotentReplay, true)
        assert.equal(retryAfterUnknown.status, 'unknown')
        assert.equal(timeoutAttemptCalls, 1)

        // HTTP 503 の場合も unknown 扱い＆再送防止
        let http503Calls = 0
        const unknown503Res = await sendApprovedGoogleChatMessageToCoach({
            rawBody: {
                coach_id: COACH_A_ID,
                text: '503成否不明検証メッセージ',
                idempotency_key: 'idem-503-unknown-001',
                approval: validApproval,
            },
            actorType: 'muse_api',
            actorId: 'muse',
            store,
            fetchImpl: async (url) => {
                if (url.includes('oauth2.googleapis.com/token')) {
                    return new Response(
                        JSON.stringify({ access_token: CANARY_ACCESS_TOKEN }),
                        { status: 200 }
                    )
                }
                http503Calls++
                return new Response('Service Unavailable', { status: 503 })
            },
        })
        assert.equal(http503Calls, 1)
        assert.equal(unknown503Res.status, 'unknown')
        assert.equal(unknown503Res.errorCode, 'delivery_outcome_unknown')

        // --- 4-8. info@ がスペース未参加（403 PERMISSION_DENIED / 404 NOT_FOUND） ---
        const notInSpaceRes = await sendApprovedGoogleChatMessageToCoach({
            rawBody: {
                coach_id: COACH_A_ID,
                text: '未参加スペース検証',
                idempotency_key: 'idem-not-in-space-001',
                approval: validApproval,
            },
            actorType: 'muse_api',
            actorId: 'muse',
            store,
            fetchImpl: async (url) => {
                if (url.includes('oauth2.googleapis.com/token')) {
                    return new Response(
                        JSON.stringify({ access_token: CANARY_ACCESS_TOKEN }),
                        { status: 200 }
                    )
                }
                return new Response(
                    JSON.stringify({
                        error: {
                            code: 403,
                            message: `The caller does not have permission (Bearer ${CANARY_ACCESS_TOKEN})`,
                            status: 'PERMISSION_DENIED',
                        },
                    }),
                    { status: 403 }
                )
            },
        })
        assert.equal(notInSpaceRes.success, false)
        assert.equal(notInSpaceRes.status, 'failed')
        assert.equal(notInSpaceRes.errorCode, 'sender_not_in_space')
        assertNoSecretLeaked(notInSpaceRes, 'notInSpaceRes')

        // --- 4-9. トークン失効（invalid_grant）時の停止と接続状態 expired 反映 ---
        const expiredTokenRes = await sendApprovedGoogleChatMessageToCoach({
            rawBody: {
                coach_id: COACH_A_ID,
                text: 'トークン失効検証',
                idempotency_key: 'idem-token-expired-001',
                approval: validApproval,
            },
            actorType: 'muse_api',
            actorId: 'muse',
            store,
            fetchImpl: async (url) => {
                if (url.includes('oauth2.googleapis.com/token')) {
                    return new Response(
                        JSON.stringify({
                            error: 'invalid_grant',
                            error_description: `Token has been expired or revoked: ${CANARY_REFRESH_TOKEN}`,
                        }),
                        { status: 400 }
                    )
                }
                throw new Error('トークン失効時は Chat API を呼んではならない')
            },
        })
        assert.equal(expiredTokenRes.success, false)
        assert.equal(expiredTokenRes.status, 'failed')
        assert.equal(expiredTokenRes.errorCode, 'token_expired')
        assertNoSecretLeaked(expiredTokenRes, 'expiredTokenRes')

        const statusAfterExpiry = await getGoogleChatUserSendConnectionStatus({ store })
        assert.equal(statusAfterExpiry.connected, false)
        assert.equal(statusAfterExpiry.connectionState, 'token_expired')
        assertNoSecretLeaked(statusAfterExpiry, 'statusAfterExpiry')

        // --- 4-10. テスト送信の実コーチ隔離ガード検証 ---
        const conflictTestSpace = await configureGoogleChatTestSpace({
            spaceName: 'spaces/AAAACoachSpaceA1', // 実コーチAに設定済み
            adminUserId: ADMIN_USER_ID,
            store,
        })
        assert.equal(conflictTestSpace.success, false)
        if (!conflictTestSpace.success) {
            assert.equal(conflictTestSpace.errorCode, 'test_space_conflicts_with_coach_space')
        }

        const forbidCoachIdOnTest = await sendGoogleChatTestMessageToOwnerSpace({
            rawBody: { coach_id: COACH_A_ID, text: '実コーチ指定は拒否' },
            adminUserId: ADMIN_USER_ID,
            store,
        })
        assert.equal(forbidCoachIdOnTest.success, false)
        assert.equal(forbidCoachIdOnTest.errorCode, 'test_send_forbids_coach_target')

        const validTestSpaceCfg = await configureGoogleChatTestSpace({
            spaceName: 'spaces/AAAATestDedicated99',
            spaceDisplayName: 'オーナー確認専用テストスペース',
            adminUserId: ADMIN_USER_ID,
            store,
        })
        assert.equal(validTestSpaceCfg.success, true)

        let testSentTargetUrl = ''
        const okTestSend = await sendGoogleChatTestMessageToOwnerSpace({
            rawBody: { text: '本人表示確認テスト' },
            adminUserId: ADMIN_USER_ID,
            store,
            fetchImpl: async (url) => {
                if (url.includes('oauth2.googleapis.com/token')) {
                    return new Response(
                        JSON.stringify({ access_token: CANARY_ACCESS_TOKEN }),
                        { status: 200 }
                    )
                }
                testSentTargetUrl = url
                return new Response(
                    JSON.stringify({
                        name: 'spaces/AAAATestDedicated99/messages/test-msg-001',
                        createTime: '2026-12-11T11:40:00Z',
                    }),
                    { status: 200 }
                )
            },
        })
        assert.equal(okTestSend.success, true)
        assert.ok(
            testSentTargetUrl.startsWith(
                'https://chat.googleapis.com/v1/spaces/AAAATestDedicated99/messages'
            )
        )

        // --- 4-11. 送信ログおよびコンソール出力の秘密情報ゼロ確認 ---
        const allLogs = store.rawGetAllLogs()
        assert.ok(allLogs.length >= 6)
        assertNoSecretLeaked(allLogs, 'allSendLogsInStore')
        assertNoSecretLeaked(capturedConsoleOutputs, 'consoleOutputs')

        // redaction 単体確認
        const redactedSample = redactGoogleChatSecrets(
            `err Bearer ${CANARY_ACCESS_TOKEN} refresh=${CANARY_REFRESH_TOKEN} secret=${CANARY_CLIENT_SECRET} https://chat.googleapis.com/v1/spaces/X/messages?key=${CANARY_WEBHOOK_KEY}&token=${CANARY_WEBHOOK_TOKEN}`
        )
        assertNoSecretLeaked(redactedSample, 'redactGoogleChatSecrets')

        origLog(
            '  [PASS] 4. Webhook URL拒否・送信先未設定/曖昧拒否・idempotency二重送信防止・unknown再送防止・トークン失効・スペース未参加・テスト送信隔離・秘密情報非露出'
        )
    } finally {
        console.log = origLog
        console.warn = origWarn
        console.error = origError

        if (saved.cid === undefined) delete process.env.GOOGLE_CHAT_USER_SEND_CLIENT_ID
        else process.env.GOOGLE_CHAT_USER_SEND_CLIENT_ID = saved.cid
        if (saved.csec === undefined) delete process.env.GOOGLE_CHAT_USER_SEND_CLIENT_SECRET
        else process.env.GOOGLE_CHAT_USER_SEND_CLIENT_SECRET = saved.csec
        if (saved.enc === undefined) delete process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY
        else process.env.GOOGLE_CHAT_SECRET_ENCRYPTION_KEY = saved.enc
    }
}

async function main() {
    console.log('Running Google Chat user-authenticated send unit tests (task-20261211-007)...')
    await runCryptoAndKeyTests()
    await runOAuthAccountAndStateTests()
    await runApiAuthenticationTests()
    await runSpaceMappingAndSendPipelineTests()
    console.log('ALL GOOGLE CHAT USER-SEND TESTS PASSED.')
}

main().catch((err) => {
    console.error('Google Chat user-send tests FAILED:', err)
    process.exit(1)
})
