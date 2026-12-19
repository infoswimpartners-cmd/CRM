import assert from 'node:assert/strict'
import {
    buildTrialBookingApprovalGChatCard,
    hasFemaleOrNominationRequest,
} from '../../src/lib/trial-booking-gchat-card'

function runTests() {
    // 1. 女性コーチ希望・指名検知のテスト
    assert.equal(hasFemaleOrNominationRequest('女性コーチを希望します'), true)
    assert.equal(hasFemaleOrNominationRequest('女の方だと安心です'), true)
    assert.equal(hasFemaleOrNominationRequest('鈴木コーチを指名したいです'), true)
    assert.equal(hasFemaleOrNominationRequest('クロールの息継ぎを直したい'), false)
    assert.equal(hasFemaleOrNominationRequest(null), false)

    // 2. 通常申込ケース（全項目あり：紹介者・2人目生徒・第2/第3希望・可能曜日・頻度）
    const fullCards = buildTrialBookingApprovalGChatCard({
        leadId: 'lead-0035',
        customerName: 'テスト 太郎',
        customerKana: 'テスト タロウ',
        gender: '男性',
        ageText: '30歳 (1996-05-01)',
        referrer: 'テスト 紹介者',
        phone: '090-0000-0000',
        email: 'test-taro@example.com',
        secondStudentName: 'テスト 花子',
        secondStudentGender: '女性',
        secondStudentAgeText: '28歳',
        station: '渋谷駅',
        autoCandidateLocation: '渋谷区立代々木西原温水プール',
        datetime1: '2026年12月10日 10:00',
        datetime2: '2026年12月12日 13:00',
        datetime3: '2026年12月15日 15:00',
        availableTimes: '平日夜・土日午前',
        frequency: '週1回',
        skillLevel: 'クロールで25m泳げるようになりたい',
        notes: '丁寧な指導を希望します',
        approveUrl: 'https://manager.swim-partners.com/api/leads/approve?id=lead-0035',
        adjustUrl: 'https://manager.swim-partners.com/admin/leads?adjust_lead=lead-0035',
    })

    assert.equal(fullCards.length, 1)
    assert.equal(fullCards[0].cardId, 'trial-lead-lead-0035')
    const fullCard = fullCards[0].card
    assert.equal(fullCard.header.title, '🏊‍♂️ 体験レッスンお申し込み')
    assert.equal(
        fullCard.header.subtitle,
        'テスト 太郎 様 ｜ 渋谷駅 / 渋谷区立代々木西原温水プール'
    )
    assert.equal('imageUrl' in fullCard.header, false, '外部アイコン画像を使用しないこと')
    assert.equal(fullCard.sections.length, 4, '通常申込は4セクション構成であること')

    const customerWidgets = fullCard.sections[0].widgets
    assert.equal(fullCard.sections[0].header, '顧客基本情報')
    assert.equal(customerWidgets.length, 6)
    assert.equal(customerWidgets[0].decoratedText.text, 'テスト 太郎 様（テスト タロウ）')
    assert.equal(customerWidgets[2].decoratedText.text, 'テスト 紹介者 様')
    assert.equal(customerWidgets[5].decoratedText.text, 'テスト 花子 様（女性 / 28歳）')

    const conditionWidgets = fullCard.sections[1].widgets
    assert.equal(fullCard.sections[1].header, '希望レッスン条件')
    assert.equal(conditionWidgets.length, 5)
    assert.equal(
        conditionWidgets[2].decoratedText.text,
        '第1希望: 2026年12月10日 10:00\n第2希望: 2026年12月12日 13:00\n第3希望: 2026年12月15日 15:00'
    )
    assert.equal(conditionWidgets[3].decoratedText.text, '平日夜・土日午前')
    assert.equal(conditionWidgets[4].decoratedText.text, '週1回')

    const buttons = fullCard.sections[3].widgets[0].buttonList.buttons
    assert.equal(buttons.length, 2)
    assert.equal(buttons[0].text, '✅ ワンクリック承認して配信')
    assert.equal(buttons[1].text, '🔍 条件確認・直接アサイン')

    // 3. 女性コーチ希望／指名検知ケース
    const femaleCards = buildTrialBookingApprovalGChatCard({
        leadId: 'lead-female',
        customerName: 'テスト 太郎',
        notes: '女性コーチを希望しています',
        adjustUrl: 'https://manager.swim-partners.com/admin/leads?adjust_lead=lead-female',
        approveUrl: 'https://manager.swim-partners.com/api/leads/approve?id=lead-female',
    })
    const femaleCard = femaleCards[0].card
    assert.equal(femaleCard.header.title, '🚨 体験レッスンお申し込み（要確認）')
    assert.equal(femaleCard.sections.length, 5, '要確認アラートを含め5セクションになること')
    assert.equal(femaleCard.sections[0].header, '🚨 要確認（女性コーチ・指名希望あり）')
    assert.ok(femaleCard.sections[0].widgets[0].textParagraph.text.includes('女性コーチ'))

    // 4. 最小入力ケース（任意項目なし・approveUrl なし）
    const minimalCards = buildTrialBookingApprovalGChatCard({
        customerName: 'テスト 太郎',
        adjustUrl: 'https://manager.swim-partners.com/admin/leads',
    })
    const minimalCard = minimalCards[0].card
    assert.equal(minimalCards[0].cardId, 'trial-lead-new')
    assert.equal(minimalCard.sections.length, 4)
    assert.equal(minimalCard.sections[0].widgets.length, 2, '任意項目なし時はお名前と性別/年齢のみ')
    assert.equal(minimalCard.sections[1].widgets.length, 3, '任意条件なし時はエリア・プール・希望日時のみ')
    assert.equal(
        minimalCard.sections[3].widgets[0].buttonList.buttons.length,
        1,
        'approveUrl なし時は条件確認ボタン1件のみ'
    )
    assert.equal(
        minimalCard.sections[3].widgets[0].buttonList.buttons[0].text,
        '🔍 条件確認・直接アサイン'
    )

    // 5. 接続テストケース（isTest: true）
    const testCards = buildTrialBookingApprovalGChatCard({
        customerName: 'テスト 太郎',
        customerKana: 'テスト タロウ',
        gender: '男性',
        ageText: '30歳',
        station: '渋谷駅',
        autoCandidateLocation: '渋谷区立代々木西原温水プール',
        datetime1: '今週土曜日 10:00〜11:00',
        approveUrl: 'https://manager.swim-partners.com/admin/leads',
        adjustUrl: 'https://manager.swim-partners.com/admin/leads',
        isTest: true,
        testSpaceName: 'テスト承認スペース',
    })
    const testCard = testCards[0].card
    assert.ok(testCards[0].cardId.startsWith('trial-lead-test-'))
    assert.equal(testCard.header.title, '🏊‍♂️ 体験レッスンお申し込み（接続テスト）')
    assert.equal(testCard.header.subtitle, 'テスト承認スペース ｜ テスト 太郎 様（サンプル）')
    assert.equal(testCard.sections[0].header, '接続テスト')
    assert.ok(
        testCard.sections[0].widgets[0].decoratedText.text.includes('正常に接続されています')
    )
    assert.equal(
        testCard.sections[testCard.sections.length - 1].widgets[0].buttonList.buttons[0].text,
        '✅ ワンクリック承認（動作確認）'
    )

    // 6. Web直接申込（公式LINE未連携）アラート表示のテスト
    const unlinkedCards = buildTrialBookingApprovalGChatCard({
        leadId: 'lead-web-only',
        customerName: 'テスト 太郎',
        adjustUrl: 'https://manager.swim-partners.com/admin/leads?adjust_lead=lead-web-only',
        approveUrl: 'https://manager.swim-partners.com/api/leads/approve?id=lead-web-only',
        source: 'Web体験予約フォーム',
        isLineLinked: false,
    })
    const unlinkedCard = unlinkedCards[0].card
    assert.equal(unlinkedCard.sections[0].header, '⚠️ Web直接申込（公式LINE未連携）')
    assert.ok(unlinkedCard.sections[0].widgets[0].textParagraph.text.includes('公式LINE登録'))
    const unlinkedCustomerWidgets = unlinkedCard.sections[1].widgets
    const sourceWidget = unlinkedCustomerWidgets.find(
        (w: any) => w.decoratedText?.topLabel === '申込経路 / LINE連携'
    )
    assert.ok(sourceWidget, '申込経路 / LINE連携ウィジェットが出力されること')
    assert.equal(sourceWidget.decoratedText.text, 'Web体験予約フォーム（⚠️ LINE未連携）')

    // 7. 日程未定（相談して決めたい）ケースの判別セクション・第1希望表示テスト
    const undecidedCards = buildTrialBookingApprovalGChatCard({
        leadId: 'lead-undecided-0035',
        customerName: 'テスト 太郎',
        customerKana: 'テスト タロウ',
        station: '恵比寿駅',
        datetime1: '日程未定（相談して決めたい）',
        skillLevel: 'クロールの息継ぎ',
        adjustUrl: 'https://manager.swim-partners.com/admin/leads?adjust_lead=lead-undecided-0035',
        approveUrl: 'https://manager.swim-partners.com/api/leads/approve?id=lead-undecided-0035',
    })
    const undecidedCard = undecidedCards[0].card
    assert.equal(undecidedCard.sections[0].header, '📅 日程未定（相談して決めたい）')
    assert.ok(
        undecidedCard.sections[0].widgets[0].textParagraph.text.includes('日程未定（相談して決めたい）')
    )
    const undecidedConditionSection = undecidedCard.sections.find(
        (s: any) => s.header === '希望レッスン条件'
    )
    assert.ok(undecidedConditionSection)
    const undecidedDtWidget = undecidedConditionSection.widgets.find(
        (w: any) => w.decoratedText?.topLabel === '希望日時'
    )
    assert.equal(undecidedDtWidget.decoratedText.text, '第1希望: 日程未定（相談して決めたい）')

    console.log('✅ All trial-booking-gchat-card unit tests passed!')
}

runTests()
