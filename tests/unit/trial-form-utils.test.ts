import assert from 'node:assert/strict'
import {
    TRIAL_DATE_UNDECIDED_VALUE,
    formatTrialDateTime,
    isUndecidedDateTime,
    isValidTrialPhoneInput,
    normalizeTrialPhoneInput,
    validateTrialFormInput,
} from '../../src/lib/trial-form-utils'
import { buildTrialReceptionLineMessages } from '../../src/lib/line-trial-reception-card'

function runTests() {
    // 1. 日程未定判別・フォーマット
    assert.equal(isUndecidedDateTime(TRIAL_DATE_UNDECIDED_VALUE), true)
    assert.equal(isUndecidedDateTime('相談して決めたい'), true)
    assert.equal(isUndecidedDateTime('2026-12-25 土日午前（9:00〜12:00）'), false)
    assert.equal(isUndecidedDateTime(null), false)
    assert.equal(isUndecidedDateTime(''), false)

    assert.equal(
        formatTrialDateTime({ isUndecided: true, date: '', start: '', end: '', slot: '' }),
        TRIAL_DATE_UNDECIDED_VALUE
    )
    assert.equal(
        formatTrialDateTime({ isUndecided: false, date: '2026-12-25', slot: '土日午前（9:00〜12:00）' }),
        '2026-12-25 土日午前（9:00〜12:00）'
    )
    assert.equal(
        formatTrialDateTime({ isUndecided: false, date: '2026-12-25', start: '10:00', end: '11:00' }),
        '2026-12-25 10:00〜11:00'
    )

    // 2. 電話番号正規化・検証
    assert.equal(normalizeTrialPhoneInput('０９０ー１２３４ー５６７８'), '090-1234-5678')
    assert.equal(isValidTrialPhoneInput('090-0000-0000'), true)
    assert.equal(isValidTrialPhoneInput('09000000000'), true)
    assert.equal(isValidTrialPhoneInput('090-123'), false)

    // 3. 日程未定＋生年月日・性別未入力（任意化）でバリデーション成功
    const undecidedResult = validateTrialFormInput({
        station: '恵比寿駅',
        date1: '',
        date1Undecided: true,
        skillLevel: 'クロールの息継ぎ',
        name: 'テスト 太郎',
        kana: 'テスト タロウ',
        showSecondStudent: false,
        kana2: '',
        email: 'test-taro@example.com',
        phone: '090-0000-0000',
        referrerName: '',
        agreed: true,
    })
    assert.equal(undecidedResult.isValid, true)
    assert.equal(undecidedResult.errors.length, 0)

    // 4. 通常日程＋生年月日・性別未入力でバリデーション成功
    const scheduledResult = validateTrialFormInput({
        station: '品川駅',
        date1: '2026-12-25',
        date1Undecided: false,
        skillLevel: '25mを完泳したい',
        name: 'テスト 太郎',
        kana: 'てすと たろう',
        showSecondStudent: true,
        kana2: '',
        email: 'test-taro@example.com',
        phone: '09000000000',
        referrerName: '',
        agreed: true,
    })
    assert.equal(scheduledResult.isValid, true)
    assert.equal(scheduledResult.errors.length, 0)

    // 5. 必須項目全不足時に全件エラーが画面の表示順で返ること
    const allEmptyResult = validateTrialFormInput({
        station: '',
        date1: '',
        date1Undecided: false,
        skillLevel: '',
        name: '',
        kana: '',
        showSecondStudent: false,
        kana2: '',
        email: '',
        phone: '',
        referrerName: '',
        agreed: false,
    })
    assert.equal(allEmptyResult.isValid, false)
    assert.deepEqual(
        allEmptyResult.errors.map((e) => e.field),
        ['station', 'date1', 'skillLevel', 'name', 'kana', 'email', 'phone', 'agreed']
    )
    assert.equal(Object.keys(allEmptyResult.fieldErrorMap).length, 8)

    // 6. 形式エラー（フリガナ英字・メール不正・電話桁不足・2人目フリガナ不正）の全件同時検出
    const formatErrorResult = validateTrialFormInput({
        station: '恵比寿駅',
        date1: '',
        date1Undecided: true,
        skillLevel: '水慣れ・顔つけ',
        name: 'テスト 太郎',
        kana: 'Test Taro',
        showSecondStudent: true,
        kana2: 'Hanako',
        email: 'invalid-email',
        phone: '12345',
        referrerName: 'テスト 太郎',
        agreed: true,
    })
    assert.equal(formatErrorResult.isValid, false)
    assert.deepEqual(
        formatErrorResult.errors.map((e) => e.field),
        ['kana', 'kana2', 'email', 'phone', 'referrerName']
    )

    // 7. LINE受付確認メッセージ：日程未定時の判別・文面確認
    const undecidedLine = buildTrialReceptionLineMessages({
        customerName: 'テスト 太郎',
        datetime1: TRIAL_DATE_UNDECIDED_VALUE,
        station: '恵比寿駅',
    })
    assert.equal(undecidedLine.messages.length, 2)
    assert.ok(
        undecidedLine.messages[0].text.includes('日程は担当コーチとご相談のうえ調整してまいります'),
        '日程未定用の導入文面になっていること'
    )
    assert.ok(
        undecidedLine.messages[1].altText.includes(TRIAL_DATE_UNDECIDED_VALUE),
        'Flex altTextに日程未定が含まれること'
    )
    assert.ok(
        undecidedLine.historyText.includes(`第1希望: ${TRIAL_DATE_UNDECIDED_VALUE}`),
        '履歴テキストで日程未定と判別できること'
    )

    // 8. LINE受付確認メッセージ：通常日程時の既存文面維持確認
    const normalLine = buildTrialReceptionLineMessages({
        customerName: 'テスト 太郎',
        datetime1: '2026-12-25 土日午前（9:00〜12:00）',
        station: '恵比寿駅',
    })
    assert.ok(
        normalLine.messages[0].text.includes('ご希望日程を承りましたので'),
        '通常日程時は既存導入文面を維持すること'
    )

    console.log('✅ All trial-form-utils & LINE reception card unit tests passed!')
}

runTests()
