import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
    isForbiddenAppConfigKey,
    isPublicAppConfigKey,
} from '../../src/lib/app-config-whitelist'
import {
    getOfficialLineAccessTokenSync,
    hasOfficialLineAccessToken,
    requireOfficialLineAccessToken,
} from '../../src/lib/line-official-token'
import {
    buildLineBotConfigUpdatePayload,
    hasNonEmptyToken,
    sanitizeLineBotConfigForClient,
} from '../../src/lib/line-bot-config-sanitizer'

const ROOT_DIR = path.resolve(__dirname, '../..')

function runTests() {
    // 1. getAppConfig 公開キーホワイトリストの検証
    {
        const allowedKeys = [
            'enroll_consent_terms',
            'enroll_rules_terms',
            'enroll_show_single_prices',
            'trio_facilities',
            'terms_of_service_trial',
            'trio_access_ヤエスク',
            'trio_access_渋谷',
        ]
        for (const key of allowedKeys) {
            assert.equal(isPublicAppConfigKey(key), true, `公開キー ${key} は許可されるべき`)
        }

        const rejectedKeys = [
            '',
            '   ',
            'line_channel_access_token',
            'trio_line_entry_template',
            'trio_line_matching_template',
            'trio_line_notify_enabled',
            'coach_bank:0035',
            'coach_tax:0035',
            'calendar_feed_token:0035',
            'lead_assigned_webhook_url',
            'trio_access_',
            'trio_access_   ',
            ' enroll_consent_terms',
            'enroll_consent_terms ',
        ]
        for (const key of rejectedKeys) {
            assert.equal(isPublicAppConfigKey(key), false, `非公開/不正キー "${key}" は拒否されるべき`)
        }

        assert.equal(isForbiddenAppConfigKey('line_channel_access_token'), true)
        assert.equal(isForbiddenAppConfigKey('enroll_consent_terms'), false)
    }

    // 2. 事務局公式LINEトークン（環境変数一本化）の解決検証
    {
        const originalEnvToken = process.env.LINE_CHANNEL_ACCESS_TOKEN
        try {
            delete process.env.LINE_CHANNEL_ACCESS_TOKEN
            assert.equal(getOfficialLineAccessTokenSync(), '')
            assert.equal(hasOfficialLineAccessToken(), false)
            assert.throws(
                () => requireOfficialLineAccessToken(),
                /LINE_CHANNEL_ACCESS_TOKEN/
            )

            process.env.LINE_CHANNEL_ACCESS_TOKEN = '   '
            assert.equal(getOfficialLineAccessTokenSync(), '')
            assert.equal(hasOfficialLineAccessToken(), false)

            // ダミー値（実シークレットではない検証用文字列）
            process.env.LINE_CHANNEL_ACCESS_TOKEN = '  dummy-test-token-value-0035  '
            assert.equal(getOfficialLineAccessTokenSync(), 'dummy-test-token-value-0035')
            assert.equal(requireOfficialLineAccessToken(), 'dummy-test-token-value-0035')
            assert.equal(hasOfficialLineAccessToken(), true)
        } finally {
            if (originalEnvToken === undefined) {
                delete process.env.LINE_CHANNEL_ACCESS_TOKEN
            } else {
                process.env.LINE_CHANNEL_ACCESS_TOKEN = originalEnvToken
            }
        }
    }

    // 3. コーチ別トークンのサニタイズ（平文返却廃止・has_token のみ）と Write-Only 更新ペイロード検証
    {
        assert.equal(hasNonEmptyToken(null), false)
        assert.equal(hasNonEmptyToken('   '), false)
        assert.equal(hasNonEmptyToken('dummy-coach-token'), true)

        const sanitizedWithToken = sanitizeLineBotConfigForClient(
            {
                id: 'cfg-1',
                coach_id: 'coach-0035',
                bot_id: 'U1234567890',
                bot_name: 'テストコーチBot',
                gchat_webhook_id: 'wh-1',
                channel_access_token: 'dummy-secret-should-not-leak',
                created_at: '2026-12-11T00:00:00Z',
            },
            { coach_name: 'テスト太郎', space_name: 'テスト用スペース' }
        )
        assert.equal(sanitizedWithToken.has_token, true)
        assert.equal('channel_access_token' in sanitizedWithToken, false)
        assert.equal(sanitizedWithToken.coach_name, 'テスト太郎')
        assert.equal(sanitizedWithToken.space_name, 'テスト用スペース')

        const sanitizedWithoutToken = sanitizeLineBotConfigForClient({
            id: 'cfg-2',
            coach_id: 'coach-0035',
            bot_id: 'U0000000000',
            bot_name: '未設定Bot',
            gchat_webhook_id: null,
            channel_access_token: '   ',
        })
        assert.equal(sanitizedWithoutToken.has_token, false)
        assert.equal('channel_access_token' in sanitizedWithoutToken, false)

        // 空入力時は channel_access_token を更新対象に含めない（既存トークン保護）
        const keepExistingPayload = buildLineBotConfigUpdatePayload({
            coach_id: 'coach-0035',
            bot_id: 'U1234567890',
            bot_name: 'テストコーチBot',
            gchat_webhook_id: null,
            channel_access_token: '   ',
        })
        assert.equal('channel_access_token' in keepExistingPayload, false)

        // 新トークン入力時はトリムして上書き
        const overwritePayload = buildLineBotConfigUpdatePayload({
            coach_id: 'coach-0035',
            bot_id: 'U1234567890',
            bot_name: 'テストコーチBot',
            gchat_webhook_id: 'wh-1',
            channel_access_token: '  dummy-new-token  ',
        })
        assert.equal(overwritePayload.channel_access_token, 'dummy-new-token')

        // 明示クリア指定時のみ null 設定
        const clearPayload = buildLineBotConfigUpdatePayload({
            coach_id: 'coach-0035',
            bot_id: 'U1234567890',
            bot_name: 'テストコーチBot',
            gchat_webhook_id: null,
            channel_access_token: 'ignored',
            clear_channel_access_token: true,
        })
        assert.equal(clearPayload.channel_access_token, null)
    }

    // 4. リポジトリ静的監査チェック（回帰防止）
    {
        const filesMustNotContainDbTokenKey = [
            'src/actions/leads.ts',
            'src/lib/line-marketing-service.ts',
            'src/lib/line-richmenu.ts',
            'src/app/api/trial-booking/route.ts',
        ]
        for (const relPath of filesMustNotContainDbTokenKey) {
            const content = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8')
            assert.equal(
                content.includes('line_channel_access_token'),
                false,
                `${relPath} に line_channel_access_token のDB参照が残っています`
            )
        }

        const adminLeadsPage = fs.readFileSync(
            path.join(ROOT_DIR, 'src/app/(dashboard)/admin/leads/page.tsx'),
            'utf8'
        )
        assert.equal(adminLeadsPage.includes('showLineToken'), false)

        const emailTemplateManager = fs.readFileSync(
            path.join(ROOT_DIR, 'src/components/admin/EmailTemplateManager.tsx'),
            'utf8'
        )
        assert.equal(emailTemplateManager.includes('lineToken'), false)

        const adminLayoutPath = path.join(ROOT_DIR, 'src/app/(dashboard)/admin/layout.tsx')
        assert.equal(fs.existsSync(adminLayoutPath), true)
        const adminLayoutContent = fs.readFileSync(adminLayoutPath, 'utf8')
        assert.equal(adminLayoutContent.includes("profile?.role !== 'admin'"), true)

        const migrationPath = path.join(
            ROOT_DIR,
            'supabase/migrations/20261211000000_restrict_app_configs_select_policy.sql'
        )
        assert.equal(fs.existsSync(migrationPath), true)
        const migrationSql = fs.readFileSync(migrationPath, 'utf8')
        assert.equal(
            migrationSql.includes('DROP POLICY IF EXISTS "Anyone can read app_configs"'),
            true
        )
    }

    console.log('✅ line-token-phase0-security: 全アサーションが正常に通過しました')
}

runTests()
