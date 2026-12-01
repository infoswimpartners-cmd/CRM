import assert from 'node:assert/strict'
import {
    COACH_ONBOARDING_STEPS,
    calculateStagnantDays,
    computeOnboardingSummary,
    createEmptyOnboardingProgress,
    isLineInviteUrlExpired,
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

    console.log('✅ All coach-onboarding unit tests passed (9/9 assertions groups)!')
}

runTests()
