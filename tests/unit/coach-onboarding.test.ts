import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
    COACH_ONBOARDING_STEPS,
    applyGoogleChatJoinCheckResult,
    buildAdminCoachOnboardingRows,
    buildStep4ArrivalNotificationMessage,
    calculateStagnantDays,
    canFinalizeCoachOnboarding,
    computeGoogleChatInviteState,
    computeOnboardingSummary,
    createEmptyOnboardingProgress,
    dispatchStep4ArrivalNotification,
    formatOnboardingDateTime,
    getGoogleChatJoinSourceLabel,
    hasCompleteBankInfo,
    hasConfirmedGoogleChatJoin,
    isAdminOnboardingRole,
    isLineInviteUrlExpired,
    parseCoachBankInfo,
    parseCoachTaxInfo,
    parseOnboardingProgress,
    sanitizeHttpUrl,
    shouldTriggerStep4ArrivalNotification,
} from '../../src/lib/coach-onboarding'

async function runTests() {
    // 1. 6ステップ定義の確認
    assert.equal(COACH_ONBOARDING_STEPS.length, 6, '全6ステップが定義されていること')
    assert.deepEqual(
        COACH_ONBOARDING_STEPS.map((s) => s.key),
        ['profile', 'contract', 'bank_tax', 'availability', 'google_chat', 'line_admin'],
        'ステップ順が仕様通りであること'
    )

    // 2. URLサニタイズ（安全なhttpsのみ許可しjavascript:等を遮断）
    assert.equal(sanitizeHttpUrl('https://manager.line.biz/invitation/abc'), 'https://manager.line.biz/invitation/abc')
    assert.equal(sanitizeHttpUrl('https://chat.google.com/room/XYZ'), 'https://chat.google.com/room/XYZ')
    assert.equal(sanitizeHttpUrl('javascript:alert(1)'), null)
    assert.equal(sanitizeHttpUrl('   '), null)
    assert.equal(sanitizeHttpUrl('not-a-url'), null)
    assert.equal(sanitizeHttpUrl(12345 as unknown as string), null)

    // 3. LINE招待URL 24時間失効判定
    const now = new Date('2026-12-01T12:00:00Z')
    assert.equal(isLineInviteUrlExpired('2026-12-01T00:00:00Z', now), false, '12時間経過は有効')
    assert.equal(isLineInviteUrlExpired('2026-11-30T11:59:59Z', now), true, '24時間以上経過は期限切れ')

    // 4. 滞留日数計算
    assert.equal(calculateStagnantDays('2026-12-01T08:00:00Z', now), 0)
    assert.equal(calculateStagnantDays('2026-11-28T11:00:00Z', now), 3)

    // 5. 初期状態（未着手）→ ステップ1から開始、残り6ステップ
    const initialSummary = computeOnboardingSummary({
        progress: null,
        profile: {
            full_name: 'テスト コーチ',
            created_at: '2026-11-29T12:00:00Z',
        },
        contractTypes: [],
        hasBankInfo: false,
        availabilityCount: 0,
        now,
    })
    assert.equal(initialSummary.completedCount, 0)
    assert.equal(initialSummary.remainingSteps, 6)
    assert.equal(initialSummary.progressPercent, 0)
    assert.equal(initialSummary.currentStep, 1)
    assert.equal(initialSummary.stagnantDays, 2)
    assert.equal(initialSummary.waitingAdminStep, null)
    assert.equal(initialSummary.step4NotifiedAt, null)

    // 6. ステップ1〜4完了＆途中再開（STEP 5 Google Chat未有効化 → waiting_admin）
    const midProgress = {
        ...createEmptyOnboardingProgress('2026-11-28T00:00:00Z'),
        schema_version: 2 as const,
        completed_steps: [1, 2, 3, 4] as (1 | 2 | 3 | 4 | 5 | 6)[],
        current_step: 5 as const,
        availability_confirmed_at: '2026-11-27T11:55:00Z',
        updated_at: '2026-11-27T12:00:00Z',
        step4_notified_at: '2026-11-27T12:00:05Z',
    }

    const parsedMid = parseOnboardingProgress(JSON.stringify(midProgress))
    assert.ok(parsedMid, 'JSONシリアライズ後の進捗が正しく復元できること')
    assert.equal(parsedMid?.step4_notified_at, '2026-11-27T12:00:05Z', 'step4_notified_at が復元されること')

    const waitingStep5 = computeOnboardingSummary({
        progress: parsedMid,
        profile: { full_name: 'テスト コーチ' },
        contractTypes: ['basic_agreement', 'compensation_memorandum', 'nda'],
        hasBankInfo: true,
        availabilityCount: 1,
        now,
    })
    assert.equal(waitingStep5.completedCount, 4)
    assert.equal(waitingStep5.remainingSteps, 2)
    assert.equal(waitingStep5.progressPercent, 67)
    assert.equal(waitingStep5.currentStep, 5)
    assert.equal(waitingStep5.waitingAdminStep, 5, 'STEP 5 Google Chat未有効化時は本部待ちになること')
    assert.equal(waitingStep5.steps[4].status, 'waiting_admin')
    assert.equal(waitingStep5.steps[4].isActivated, false)
    assert.equal(waitingStep5.stagnantDays, 4)
    assert.equal(waitingStep5.step4NotifiedAt, '2026-11-27T12:00:05Z')

    // 7. 管理画面または自動処理から⑤Chatリンク・⑥LINE URL登録 → 有効化されること
    const activatedProgress = {
        ...parsedMid!,
        line_admin_invite_url: 'https://manager.line.biz/invitation/test-valid',
        line_admin_invite_updated_at: '2026-12-01T10:00:00Z',
        google_chat_space_url: 'https://chat.google.com/room/TEST_ROOM',
        google_chat_space_updated_at: '2026-12-01T10:00:00Z',
    }
    const activatedSummary = computeOnboardingSummary({
        progress: activatedProgress,
        profile: { full_name: 'テスト コーチ' },
        contractTypes: ['basic_agreement', 'compensation_memorandum', 'nda'],
        hasBankInfo: true,
        availabilityCount: 1,
        now,
    })
    assert.equal(activatedSummary.waitingAdminStep, null)
    assert.equal(activatedSummary.steps[4].status, 'in_progress')
    assert.equal(activatedSummary.steps[4].isActivated, true)
    assert.equal(activatedSummary.steps[5].isActivated, true)
    assert.equal(activatedSummary.isLineUrlExpired, false)

    // 8. 全6ステップ完了状態
    const completedSummary = computeOnboardingSummary({
        progress: {
            ...activatedProgress,
            completed_steps: [1, 2, 3, 4, 5, 6],
            line_admin_confirmed_at: '2026-12-01T11:00:00Z',
            google_chat_joined_at: '2026-12-01T11:05:00Z',
            availability_confirmed_at: '2026-12-01T11:10:00Z',
        },
        profile: {
            full_name: 'テスト コーチ',
            onboarding_completed_at: '2026-12-01T11:10:00Z',
        },
        contractTypes: ['basic_agreement', 'compensation_memorandum', 'nda'],
        hasBankInfo: true,
        availabilityCount: 2,
        now,
    })
    assert.equal(completedSummary.isCompleted, true)
    assert.equal(completedSummary.completedCount, 6)
    assert.equal(completedSummary.remainingSteps, 0)
    assert.equal(completedSummary.progressPercent, 100)
    assert.equal(completedSummary.stagnantDays, 0)

    // 9. 既存コーチ（旧2通契約・progressレコードなし・onboarding_completed_atあり）の互換性
    const legacySummary = computeOnboardingSummary({
        progress: null,
        profile: {
            full_name: '既存 コーチ',
            onboarding_completed_at: '2026-10-20T00:00:00Z',
        },
        contractTypes: ['basic_agreement', 'compensation_memorandum'],
        hasBankInfo: true,
        availabilityCount: 1,
        now,
    })
    assert.equal(legacySummary.isCompleted, true)
    assert.equal(legacySummary.completedCount, 6)
    assert.equal(legacySummary.remainingSteps, 0)

    // 9b. 後方互換: schema_version 未設定の旧v1データで completed_steps=[1,2,3,4] でも、
    // availability_confirmed_at が未設定なら STEP 4(稼働枠) 完了と誤認しないこと
    const legacyV1Progress = {
        ...createEmptyOnboardingProgress('2026-11-20T00:00:00Z'),
        completed_steps: [1, 2, 3, 4] as (1 | 2 | 3 | 4 | 5 | 6)[],
        current_step: 4 as const,
    }
    delete (legacyV1Progress as { schema_version?: number }).schema_version
    const legacyV1Summary = computeOnboardingSummary({
        progress: legacyV1Progress,
        profile: { full_name: '旧v1 途中コーチ' },
        contractTypes: ['basic_agreement', 'compensation_memorandum', 'nda'],
        hasBankInfo: true,
        availabilityCount: 0,
        now,
    })
    assert.equal(legacyV1Summary.completedCount, 3, '旧v1データではSTEP4〜6を引き継がないこと')
    assert.equal(legacyV1Summary.currentStep, 4, '新STEP4(稼働枠)が現在ステップになること')
    assert.equal(legacyV1Summary.steps[3].status, 'in_progress')

    // 10. 回帰テスト: profiles テーブルに存在しない created_at をクエリしていないこと
    const extractProfilesQueryChains = (src: string): string[] => {
        const chains: string[] = []
        const startRegex = /\.from\(\s*['"]profiles['"]\s*\)/g
        let match: RegExpExecArray | null
        while ((match = startRegex.exec(src)) !== null) {
            const rest = src.slice(match.index)
            const endMatch = rest.match(/,\s*\n\s*(?:adminClient|supabase|fetchAuth|readProgress|coachId)|\]\)|\n\s*\n/)
            const chain = endMatch ? rest.slice(0, endMatch.index) : rest.slice(0, 400)
            chains.push(chain)
        }
        return chains
    }
    const assertNoProfilesCreatedAtQuery = (chains: string[]) => {
        for (const block of chains) {
            assert.equal(
                /\.select\([^)]*\bcreated_at\b/.test(block),
                false,
                `profiles.select に存在しない created_at が含まれないこと:\n${block}`
            )
            assert.equal(
                /\.order\(\s*['"]created_at['"]/.test(block),
                false,
                `profiles.order に存在しない created_at が含まれないこと:\n${block}`
            )
        }
    }
    // テスト自体の検出力を自己検証（修正前のバグパターンを確実に検知できること）
    const buggySample = `
        adminClient
            .from('profiles')
            .select('id, created_at')
            .eq('role', 'coach')
            .order('created_at', { ascending: false }),
        adminClient.from('app_configs')
    `
    assert.throws(() => assertNoProfilesCreatedAtQuery(extractProfilesQueryChains(buggySample)))

    const actionSourcePath = path.resolve(__dirname, '../../src/actions/coach-onboarding.ts')
    const actionSource = fs.readFileSync(actionSourcePath, 'utf8')
    const profilesQueryBlocks = extractProfilesQueryChains(actionSource)
    assert.ok(profilesQueryBlocks.length >= 6, 'profiles クエリがすべて検出できること')
    assertNoProfilesCreatedAtQuery(profilesQueryBlocks)

    // 11. 回帰テスト: 本番スキーマ（profiles に created_at なし）での管理一覧構築＆優先ソート
    const adminRows = buildAdminCoachOnboardingRows({
        coaches: [
            {
                id: 'coach-completed',
                full_name: '完了 コーチ',
                email: 'done@example.com',
                role: 'coach',
                updated_at: '2026-10-20T00:00:00Z',
                onboarding_completed_at: '2026-10-27T00:00:00Z',
            },
            {
                id: 'coach-new-stagnant',
                full_name: null,
                email: null,
                role: 'coach',
                updated_at: '2026-11-29T00:00:00Z',
                onboarding_completed_at: null,
            },
            {
                id: 'coach-waiting-admin',
                full_name: '承認待ち コーチ',
                email: 'wait@example.com',
                role: 'coach',
                updated_at: '2026-11-30T00:00:00Z',
                onboarding_completed_at: null,
                bank_name: 'みずほ銀行',
                account_number: 1234567, // 数値混在ケース
            },
        ],
        onboardingConfigs: [
            { key: 'coach_onboarding:coach-waiting-admin', value: JSON.stringify(midProgress) },
            { key: 'coach_onboarding:coach-new-stagnant', value: '{malformed-json' },
            { key: null, value: 'ignored' },
        ],
        bankConfigs: [
            { key: 'coach_bank:coach-new-stagnant', value: 'null' },
            { key: 'coach_bank:coach-completed', value: JSON.stringify({ bank_name: '三菱UFJ', account_number: 9876543 }) },
        ],
        contracts: [
            { coach_id: 'coach-waiting-admin', contract_type: 'basic_agreement' },
            { coach_id: 'coach-waiting-admin', contract_type: 'compensation_memorandum' },
            { coach_id: 'coach-waiting-admin', contract_type: 'nda' },
            { coach_id: null, contract_type: null },
        ],
        availabilities: [
            { coach_id: 'coach-completed' },
            { coach_id: null },
        ],
        authCreatedAtByCoachId: new Map([
            ['coach-new-stagnant', '2026-11-26T12:00:00Z'],
            ['coach-completed', '2026-09-01T00:00:00Z'],
        ]),
        now,
    })

    assert.equal(adminRows.length, 3, '全コーチが例外なく構築されること')
    assert.equal(adminRows[0].coachId, 'coach-waiting-admin', '未完了かつ本部対応待ちが最上位になること')
    assert.equal(adminRows[0].summary.waitingAdminStep, 5)
    assert.equal(adminRows[1].coachId, 'coach-new-stagnant', '未完了・滞留中が次に並ぶこと')
    assert.equal(adminRows[1].fullName, '名称未設定', 'full_name が null の場合は名称未設定にフォールバックすること')
    assert.equal(adminRows[1].email, '', 'email が null の場合は空文字にフォールバックすること')
    assert.equal(adminRows[1].createdAt, '2026-11-26T12:00:00Z', 'auth.users.created_at から作成日時が補完されること')
    assert.equal(adminRows[1].summary.stagnantDays, 5, 'auth.users.created_at 基準で滞留日数が計算されること')
    assert.equal(adminRows[2].coachId, 'coach-completed', '完了済コーチが末尾になること')
    assert.equal(adminRows[2].summary.isCompleted, true)

    // 12. 回帰テスト: 口座・税務パーサーの異常値耐性（数値口座番号・null・不正JSON・旧profilesカラム）
    const numericBank = parseCoachBankInfo(JSON.stringify({ bank_name: '楽天銀行', account_number: 1234567 }))
    assert.equal(numericBank.account_number, '1234567')
    assert.equal(hasCompleteBankInfo(numericBank), true, '数値の口座番号でも trim() 例外なく判定できること')

    const fallbackBank = parseCoachBankInfo('not-json', {
        bank_name: '住信SBIネット銀行',
        account_number: 7654321,
        account_holder_name: 'スズキ タロウ',
    })
    assert.equal(fallbackBank.bank_name, '住信SBIネット銀行')
    assert.equal(fallbackBank.account_number, '7654321')
    assert.equal(hasCompleteBankInfo(fallbackBank), true)

    const safeTaxFromNull = parseCoachTaxInfo('null')
    assert.equal(safeTaxFromNull.enabled, true)
    assert.equal(safeTaxFromNull.entity_type, 'individual')
    assert.equal(safeTaxFromNull.rate, 10.21)

    const safeTaxCorp = parseCoachTaxInfo(JSON.stringify({ enabled: false, rate: 0, invoice_number: 12345 }))
    assert.equal(safeTaxCorp.entity_type, 'corporation')
    assert.equal(safeTaxCorp.invoice_number, '12345')

    // 13. 回帰テスト: 進捗パーサー配列耐性・日付フォーマット不正値耐性・管理者ロール判定
    assert.equal(parseOnboardingProgress('[]'), null)
    assert.equal(parseOnboardingProgress('null'), null)
    const parsedWithArraySteps = parseOnboardingProgress(
        JSON.stringify({ current_step: 2, completed_steps: [1], step_completed_at: ['bad'] })
    )
    assert.ok(parsedWithArraySteps)
    assert.deepEqual(parsedWithArraySteps.step_completed_at, {})

    assert.equal(formatOnboardingDateTime('invalid-date-string'), null, '不正な日付文字列は Invalid Date ではなく null を返すこと')
    assert.equal(formatOnboardingDateTime(null), null)
    assert.ok(formatOnboardingDateTime('2026-12-01T10:00:00Z'), '有効なISO日時はフォーマットされること')

    assert.equal(isAdminOnboardingRole('admin'), true)
    assert.equal(isAdminOnboardingRole('owner'), true)
    assert.equal(isAdminOnboardingRole('coach'), false)
    assert.equal(isAdminOnboardingRole(null), false)

    // 14. 機能A: ステップ4到達通知メッセージ生成の検証
    const msg = buildStep4ArrivalNotificationMessage({
        coachName: 'テスト 太郎',
        coachEmail: 'test-coach@example.com',
        googleChatEmail: 'test-coach-chat@gmail.com',
        coachId: 'test-coach-001',
        siteUrl: 'https://manager.swim-partners.com',
        reachedAt: now,
        chatProvisionStatus: 'created',
        globalChatStatus: 'pending_approval',
        chatSpaceUrl: 'https://chat.google.com/room/TEST_ROOM',
    })
    assert.ok(msg.includes('テスト 太郎'), '通知文面にコーチ名が含まれること')
    assert.ok(
        msg.includes('LINE管理者招待URLを発行してください'),
        '通知文面に「LINE管理者招待URLを発行してください」が含まれること'
    )
    assert.ok(
        msg.includes('https://manager.swim-partners.com/admin/coaches/onboarding'),
        '通知文面に管理画面URLが含まれること'
    )
    assert.ok(
        msg.includes('Google Chat専用スペースを自動作成しました'),
        'Google Chat専用スペース作成結果が含まれること'
    )
    assert.ok(
        msg.includes('1クリック承認待ち'),
        '登録メールと異なるGmail時の【全体】スペース承認待ち文言が含まれること'
    )

    // 15. 機能A: 状態遷移判定マトリクス（STEP1〜4完了遷移時のみtrue・再保存や完了済みはfalse）
    const beforeStep4 = {
        ...createEmptyOnboardingProgress('2026-12-01T09:00:00Z'),
        schema_version: 2 as const,
        completed_steps: [1, 2, 3] as (1 | 2 | 3 | 4 | 5 | 6)[],
        current_step: 4 as const,
    }
    const afterStep4 = {
        ...beforeStep4,
        completed_steps: [1, 2, 3, 4] as (1 | 2 | 3 | 4 | 5 | 6)[],
        current_step: 5 as const,
        availability_confirmed_at: '2026-12-01T09:05:00Z',
    }
    assert.equal(
        shouldTriggerStep4ArrivalNotification({
            previousProgress: beforeStep4,
            nextProgress: afterStep4,
            justCompletedStep: 4,
        }),
        true,
        'ステップ1〜3完了→ステップ4完了遷移時は発火すること'
    )
    assert.equal(
        shouldTriggerStep4ArrivalNotification({
            previousProgress: afterStep4,
            nextProgress: afterStep4,
            justCompletedStep: 4,
        }),
        false,
        'ステップ4完了済みの再保存では発火しないこと'
    )
    assert.equal(
        shouldTriggerStep4ArrivalNotification({
            previousProgress: { ...beforeStep4, step4_notified_at: '2026-12-01T09:30:00Z' },
            nextProgress: afterStep4,
            justCompletedStep: 4,
        }),
        false,
        'step4_notified_at が記録済みの場合は二重送信しないこと'
    )
    assert.equal(
        shouldTriggerStep4ArrivalNotification({
            previousProgress: beforeStep4,
            nextProgress: { ...afterStep4, completed_steps: [1, 2, 3, 4, 6], current_step: 5 },
            justCompletedStep: 4,
        }),
        false,
        'ステップ6（LINE完了）済みの場合は発火しないこと'
    )
    assert.equal(
        shouldTriggerStep4ArrivalNotification({
            previousProgress: beforeStep4,
            nextProgress: afterStep4,
            justCompletedStep: 4,
            isOverallCompleted: true,
        }),
        false,
        'オンボーディング全体完了済みの場合は発火しないこと'
    )
    assert.equal(
        shouldTriggerStep4ArrivalNotification({
            previousProgress: null,
            nextProgress: {
                ...createEmptyOnboardingProgress('2026-12-01T09:00:00Z'),
                schema_version: 2,
                completed_steps: [1],
                current_step: 2,
            },
            justCompletedStep: 1,
        }),
        false,
        'ステップ1完了（ステップ4未完了）では発火しないこと'
    )
    assert.equal(
        shouldTriggerStep4ArrivalNotification({
            previousProgress: {
                ...createEmptyOnboardingProgress('2026-12-01T09:00:00Z'),
                schema_version: 2,
                completed_steps: [2, 3, 4],
                current_step: 1,
            },
            nextProgress: {
                ...createEmptyOnboardingProgress('2026-12-01T09:00:00Z'),
                schema_version: 2,
                completed_steps: [1, 2, 3, 4],
                current_step: 5,
            },
            justCompletedStep: 1,
        }),
        true,
        'ステップ4完了後にステップ1完了で STEP1〜4 が揃った初回は発火すること'
    )
    assert.equal(
        shouldTriggerStep4ArrivalNotification({
            previousProgress: {
                ...createEmptyOnboardingProgress('2026-12-01T09:00:00Z'),
                schema_version: 2,
                completed_steps: [1, 3, 4],
                current_step: 2,
            },
            nextProgress: {
                ...createEmptyOnboardingProgress('2026-12-01T09:00:00Z'),
                schema_version: 2,
                completed_steps: [1, 2, 3, 4],
                current_step: 5,
            },
            justCompletedStep: 2,
        }),
        true,
        'ステップ4完了後にステップ2（契約）完了で STEP1〜4 が揃った初回は発火すること'
    )
    assert.equal(
        shouldTriggerStep4ArrivalNotification({
            previousProgress: {
                ...createEmptyOnboardingProgress('2026-12-01T09:00:00Z'),
                schema_version: 2,
                completed_steps: [1, 2, 4],
                current_step: 3,
            },
            nextProgress: {
                ...createEmptyOnboardingProgress('2026-12-01T09:00:00Z'),
                schema_version: 2,
                completed_steps: [1, 2, 3, 4],
                current_step: 5,
            },
            justCompletedStep: 3,
        }),
        true,
        'ステップ4完了後にステップ3（口座）完了で STEP1〜4 が揃った初回は発火すること'
    )

    // 16. 機能A: ディスパッチャのエンドツーエンド検証（モックWebhook・二重送信防止・エラー耐性）
    const testWebhookUrl = 'https://chat.googleapis.com/v1/spaces/TEST_SPACE/messages?key=test&token=test'
    const sentPayloads: Array<{ url: string; text: string }> = []
    let persistedNotifiedAt: string | null = null

    const firstDispatch = await dispatchStep4ArrivalNotification({
        coachId: 'test-coach-001',
        coachName: 'テスト 太郎',
        coachEmail: 'test-coach@example.com',
        previousProgress: beforeStep4,
        nextProgress: afterStep4,
        justCompletedStep: 4,
        now,
        inFlightCoaches: new Set<string>(),
        resolveWebhookUrl: async () => testWebhookUrl,
        sendMessage: async (url, text) => {
            sentPayloads.push({ url, text })
            return true
        },
        onNotified: async (iso) => {
            persistedNotifiedAt = iso
        },
    })

    assert.equal(firstDispatch.sent, true)
    assert.equal(firstDispatch.reason, 'sent')
    assert.equal(sentPayloads.length, 1, '初回遷移時に1回だけ送信されること')
    assert.equal(sentPayloads[0].url, testWebhookUrl)
    assert.ok(sentPayloads[0].text.includes('テスト 太郎'))
    assert.ok(sentPayloads[0].text.includes('LINE管理者招待URLを発行してください'))
    assert.equal(persistedNotifiedAt, now.toISOString(), '送信成功時に step4_notified_at が記録されること')

    // 同じコーチに対する再保存（通知済み）→ 二重送信されないこと
    const secondDispatch = await dispatchStep4ArrivalNotification({
        coachId: 'test-coach-001',
        coachName: 'テスト 太郎',
        coachEmail: 'test-coach@example.com',
        previousProgress: { ...afterStep4, step4_notified_at: persistedNotifiedAt },
        nextProgress: { ...afterStep4, step4_notified_at: persistedNotifiedAt },
        justCompletedStep: 4,
        now,
        inFlightCoaches: new Set<string>(),
        resolveWebhookUrl: async () => testWebhookUrl,
        sendMessage: async (url, text) => {
            sentPayloads.push({ url, text })
            return true
        },
        onNotified: async () => {
            throw new Error('should not be called on duplicate')
        },
    })
    assert.equal(secondDispatch.sent, false)
    assert.equal(secondDispatch.reason, 'not_transition')
    assert.equal(sentPayloads.length, 1, '2回目以降は送信されないこと')

    // 同一コーチに対する同時並行リクエストでも1回しか送信されないこと
    const sharedInFlight = new Set<string>()
    let concurrentSendCount = 0
    const [r1, r2] = await Promise.all([
        dispatchStep4ArrivalNotification({
            coachId: 'test-coach-concurrent',
            coachName: '並行 テスト',
            previousProgress: beforeStep4,
            nextProgress: afterStep4,
            justCompletedStep: 4,
            now,
            inFlightCoaches: sharedInFlight,
            resolveWebhookUrl: async () => {
                await new Promise((resolve) => setTimeout(resolve, 20))
                return testWebhookUrl
            },
            sendMessage: async () => {
                concurrentSendCount += 1
                return true
            },
            onNotified: async () => {},
        }),
        dispatchStep4ArrivalNotification({
            coachId: 'test-coach-concurrent',
            coachName: '並行 テスト',
            previousProgress: beforeStep4,
            nextProgress: afterStep4,
            justCompletedStep: 4,
            now,
            inFlightCoaches: sharedInFlight,
            resolveWebhookUrl: async () => testWebhookUrl,
            sendMessage: async () => {
                concurrentSendCount += 1
                return true
            },
            onNotified: async () => {},
        }),
    ])
    assert.equal(concurrentSendCount, 1, '同時リクエストでも1回だけ送信されること')
    assert.deepEqual([r1.reason, r2.reason].sort(), ['already_in_flight', 'sent'])

    // Webhook未設定・送信失敗時でも例外を投げず安全にフォールバックすること
    let notifiedOnFailure = false
    const unconfiguredRes = await dispatchStep4ArrivalNotification({
        coachId: 'test-coach-no-wh',
        coachName: '未設定 テスト',
        previousProgress: beforeStep4,
        nextProgress: afterStep4,
        justCompletedStep: 4,
        now,
        inFlightCoaches: new Set<string>(),
        resolveWebhookUrl: async () => null,
        sendMessage: async () => true,
        onNotified: async () => {
            notifiedOnFailure = true
        },
    })
    assert.equal(unconfiguredRes.sent, false)
    assert.equal(unconfiguredRes.reason, 'webhook_not_configured')
    assert.equal(notifiedOnFailure, false)

    const failedRes = await dispatchStep4ArrivalNotification({
        coachId: 'test-coach-fail',
        coachName: '失敗 テスト',
        previousProgress: beforeStep4,
        nextProgress: afterStep4,
        justCompletedStep: 4,
        now,
        inFlightCoaches: new Set<string>(),
        resolveWebhookUrl: async () => testWebhookUrl,
        sendMessage: async () => false,
        onNotified: async () => {
            notifiedOnFailure = true
        },
    })
    assert.equal(failedRes.sent, false)
    assert.equal(failedRes.reason, 'send_failed')
    assert.equal(notifiedOnFailure, false)

    // 17. 口座自動補完テスト＆Google Chat spaces/XXXX リソース名通知テスト
    const bankAutoSummary = computeOnboardingSummary({
        progress: {
            ...createEmptyOnboardingProgress('2026-12-01T09:00:00Z'),
            schema_version: 2,
            completed_steps: [1, 2],
            current_step: 3,
        },
        profile: { full_name: '口座補完 テスト' },
        contractTypes: ['basic_agreement', 'compensation_memorandum', 'nda'],
        hasBankInfo: true,
        availabilityCount: 0,
        now,
    })
    assert.equal(bankAutoSummary.steps[2].status, 'completed', '別画面登録済み口座はcompleted_steps未記載でもSTEP3完了補完されること')
    assert.equal(bankAutoSummary.currentStep, 4, 'STEP3補完後の現在ステップがSTEP4になること')

    const spaceSentTargets: string[] = []
    const spaceDispatch = await dispatchStep4ArrivalNotification({
        coachId: 'test-coach-space-resource',
        coachName: 'スペーステスト コーチ',
        previousProgress: beforeStep4,
        nextProgress: afterStep4,
        justCompletedStep: 4,
        now,
        inFlightCoaches: new Set<string>(),
        resolveWebhookUrl: async () => 'spaces/AAQATestSpace1',
        sendMessage: async (target) => {
            spaceSentTargets.push(target)
            return true
        },
        onNotified: async () => {},
    })
    assert.equal(spaceDispatch.sent, true, 'spaces/XXXX 形式のGoogle Chatスペース名でも送信許可されること')
    assert.deepEqual(spaceSentTargets, ['spaces/AAQATestSpace1'])

    // 18. Google Chat 招待ステータス管理（未招待 / 招待済・未参加＋経過日数 / 参加済＋判定ソース）
    const notInvitedState = computeGoogleChatInviteState(null, now)
    assert.equal(notInvitedState.status, 'not_invited')
    assert.equal(notInvitedState.isJoined, false)
    assert.equal(notInvitedState.isUnjoinedAfterInvite, false)
    assert.equal(notInvitedState.unjoinedDays, null)
    assert.equal(notInvitedState.invitedAt, null)

    const legacyPendingProgress = {
        ...createEmptyOnboardingProgress('2026-11-25T00:00:00Z'),
        schema_version: 2 as const,
        google_chat_space_url: 'https://chat.google.com/room/LEGACY_ROOM',
        google_chat_space_updated_at: '2026-11-28T10:00:00Z',
    }
    const legacyPendingState = computeGoogleChatInviteState(legacyPendingProgress, now)
    assert.equal(legacyPendingState.status, 'invited_pending', '旧データ(space_updated_atのみ)も招待済・未参加として扱われること')
    assert.equal(legacyPendingState.invitedAt, '2026-11-28T10:00:00Z')
    assert.equal(legacyPendingState.isUnjoinedAfterInvite, true)
    assert.equal(legacyPendingState.unjoinedDays, 3, '招待日時からの未参加経過日数が正確に算出されること')

    // 19. 手動チェック / 本人確認 / 将来API自動判定 共通ヘルパー（applyGoogleChatJoinCheckResult）
    const manualJoined = applyGoogleChatJoinCheckResult(legacyPendingProgress, {
        joined: true,
        source: 'admin_manual',
        checkedBy: 'admin-user-1',
        checkedAtIso: '2026-12-01T11:30:00Z',
    })
    assert.equal(hasConfirmedGoogleChatJoin(manualJoined), true)
    assert.equal(manualJoined.google_chat_join_source, 'admin_manual')
    assert.equal(manualJoined.google_chat_join_checked_by, 'admin-user-1')
    assert.equal(manualJoined.completed_steps.includes(5), true)
    const manualJoinedState = computeGoogleChatInviteState(manualJoined, now)
    assert.equal(manualJoinedState.status, 'joined')
    assert.equal(manualJoinedState.unjoinedDays, null)
    assert.equal(getGoogleChatJoinSourceLabel(manualJoinedState.joinSource), '管理者手動確認')

    // 将来のAPI自動判定ソースもパース＆保持できること
    const apiAutoJoined = applyGoogleChatJoinCheckResult(legacyPendingProgress, {
        joined: true,
        source: 'api_auto',
        checkedBy: 'system:google_chat_api',
        checkedAtIso: '2026-12-01T11:45:00Z',
    })
    const parsedApiAuto = parseOnboardingProgress(JSON.stringify(apiAutoJoined))
    assert.equal(parsedApiAuto?.google_chat_join_source, 'api_auto')
    assert.equal(getGoogleChatJoinSourceLabel(parsedApiAuto?.google_chat_join_source), 'API自動判定')

    // 未参加に戻す操作で google_chat_joined_at・STEP 5 がクリアされ、招待日時は保持されること
    const revertedUnjoined = applyGoogleChatJoinCheckResult(manualJoined, {
        joined: false,
        source: 'admin_manual',
        checkedBy: 'admin-user-1',
        checkedAtIso: '2026-12-01T11:50:00Z',
    })
    assert.equal(hasConfirmedGoogleChatJoin(revertedUnjoined), false)
    assert.equal(revertedUnjoined.completed_steps.includes(5), false)
    assert.equal(revertedUnjoined.google_chat_invited_at, '2026-11-28T10:00:00Z')
    assert.equal(computeGoogleChatInviteState(revertedUnjoined, now).status, 'invited_pending')

    // 20. オンボーディング完了条件に「Chat参加確認」を厳格に含める（未参加のまま完了扱いにしない・手動完了例外は別管理）
    const unjoinedWithStep5InArray = {
        ...createEmptyOnboardingProgress('2026-11-28T00:00:00Z'),
        schema_version: 2 as const,
        completed_steps: [1, 2, 3, 4, 5, 6] as (1 | 2 | 3 | 4 | 5 | 6)[],
        availability_confirmed_at: '2026-11-29T00:00:00Z',
        google_chat_space_url: 'https://chat.google.com/room/UNJOINED_ROOM',
        google_chat_invited_at: '2026-11-29T01:00:00Z',
        google_chat_joined_at: null,
        line_admin_confirmed_at: '2026-11-30T00:00:00Z',
    }
    assert.equal(
        canFinalizeCoachOnboarding({
            progress: unjoinedWithStep5InArray,
            hasFullName: true,
            hasBasicAgreement: true,
            hasCompensationMemorandum: true,
            hasNda: true,
            hasBankInfo: true,
            availabilityCount: 1,
        }),
        false,
        'google_chat_joined_at が未設定なら completed_steps に 5 があっても自動完了できないこと'
    )
    const unjoinedSummary = computeOnboardingSummary({
        progress: unjoinedWithStep5InArray,
        profile: { full_name: '未参加 テスト', onboarding_completed_at: null },
        contractTypes: ['basic_agreement', 'compensation_memorandum', 'nda'],
        hasBankInfo: true,
        availabilityCount: 1,
        now,
    })
    assert.equal(unjoinedSummary.steps[4].status, 'in_progress', 'Chat未参加時はSTEP5が完了扱いにならないこと')
    assert.equal(unjoinedSummary.googleChatInvite.isUnjoinedAfterInvite, true)
    assert.equal(unjoinedSummary.googleChatInvite.unjoinedDays, 2)

    // 例外：管理者が手動完了した場合でも googleChatInvite は未参加のまま正確に保持されること
    const manualOverrideSummary = computeOnboardingSummary({
        progress: {
            ...unjoinedWithStep5InArray,
            onboarding_manual_override_at: '2026-12-01T10:00:00Z',
            onboarding_manual_override_by: 'admin-user-1',
        },
        profile: { full_name: '手動完了 テスト', onboarding_completed_at: '2026-12-01T10:00:00Z' },
        contractTypes: ['basic_agreement', 'compensation_memorandum', 'nda'],
        hasBankInfo: true,
        availabilityCount: 1,
        now,
    })
    assert.equal(manualOverrideSummary.isCompleted, true)
    assert.equal(manualOverrideSummary.isManualOverride, true)
    assert.equal(manualOverrideSummary.googleChatInvite.isJoined, false, '手動完了例外でもChat未参加の事実は偽装しないこと')
    assert.equal(manualOverrideSummary.googleChatInvite.isUnjoinedAfterInvite, true)

    // Chat参加確認済みなら自動完了条件を満たすこと
    const joinedProgressForFinalize = applyGoogleChatJoinCheckResult(unjoinedWithStep5InArray, {
        joined: true,
        source: 'admin_manual',
        checkedBy: 'admin-user-1',
        checkedAtIso: '2026-12-01T11:55:00Z',
    })
    assert.equal(
        canFinalizeCoachOnboarding({
            progress: joinedProgressForFinalize,
            hasFullName: true,
            hasBasicAgreement: true,
            hasCompensationMemorandum: true,
            hasNda: true,
            hasBankInfo: true,
            availabilityCount: 1,
        }),
        true,
        '全要件＋Chat参加確認済みなら自動完了条件を満たすこと'
    )

    console.log('✅ All coach-onboarding unit & regression tests passed (20/20 assertion groups)!')
}

runTests().catch((err) => {
    console.error('❌ coach-onboarding unit tests failed:', err)
    process.exit(1)
})

