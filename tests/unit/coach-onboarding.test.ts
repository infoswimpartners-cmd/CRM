import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
    COACH_ONBOARDING_STEPS,
    buildAdminCoachOnboardingRows,
    calculateStagnantDays,
    computeOnboardingSummary,
    createEmptyOnboardingProgress,
    formatOnboardingDateTime,
    hasCompleteBankInfo,
    isAdminOnboardingRole,
    isLineInviteUrlExpired,
    parseCoachBankInfo,
    parseCoachTaxInfo,
    parseOnboardingProgress,
    sanitizeHttpUrl,
} from '../../src/lib/coach-onboarding'

function runTests() {
    // 1. 6ステップ定義の確認
    assert.equal(COACH_ONBOARDING_STEPS.length, 6, '全6ステップが定義されていること')
    assert.deepEqual(
        COACH_ONBOARDING_STEPS.map((s) => s.key),
        ['profile', 'contract', 'bank_tax', 'line_admin', 'google_chat', 'availability'],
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

    // 6. ステップ1〜3完了＆途中再開（STEP 4で本部URL未登録 → waiting_admin）
    const midProgress = createEmptyOnboardingProgress('2026-11-28T00:00:00Z')
    midProgress.completed_steps = [1, 2, 3]
    midProgress.current_step = 4
    midProgress.updated_at = '2026-11-27T12:00:00Z'

    const parsedMid = parseOnboardingProgress(JSON.stringify(midProgress))
    assert.ok(parsedMid, 'JSONシリアライズ後の進捗が正しく復元できること')

    const waitingStep4 = computeOnboardingSummary({
        progress: parsedMid,
        profile: { full_name: 'テスト コーチ' },
        contractTypes: ['basic_agreement', 'compensation_memorandum', 'nda'],
        hasBankInfo: true,
        availabilityCount: 0,
        now,
    })
    assert.equal(waitingStep4.completedCount, 3)
    assert.equal(waitingStep4.remainingSteps, 3)
    assert.equal(waitingStep4.progressPercent, 50)
    assert.equal(waitingStep4.currentStep, 4)
    assert.equal(waitingStep4.waitingAdminStep, 4, 'STEP 4 URL未登録時は本部待ちになること')
    assert.equal(waitingStep4.steps[3].status, 'waiting_admin')
    assert.equal(waitingStep4.steps[3].isActivated, false)
    assert.equal(waitingStep4.stagnantDays, 4)

    // 7. 管理画面から④LINE URL・⑤Chatリンク登録 → 有効化されること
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
        availabilityCount: 0,
        now,
    })
    assert.equal(activatedSummary.waitingAdminStep, null)
    assert.equal(activatedSummary.steps[3].status, 'in_progress')
    assert.equal(activatedSummary.steps[3].isActivated, true)
    assert.equal(activatedSummary.steps[4].isActivated, true)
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
    assert.equal(adminRows[0].coachId, 'coach-waiting-admin', '未完了かつ本部URL登録待ちが最上位になること')
    assert.equal(adminRows[0].summary.waitingAdminStep, 4)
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

    console.log('✅ All coach-onboarding unit & regression tests passed (13/13 assertion groups)!')
}

runTests()

