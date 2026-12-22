import assert from 'node:assert/strict'
import {
    buildCoachLessonReminderGChatPayload,
    formatCoachDisplayName,
    resolveCoachWebhookUrl,
} from '../../src/lib/coach-lesson-reminder-card'
import {
    buildLessonReminderEmailContent,
    buildLessonReminderLineMessages,
} from '../../src/lib/line-lesson-reminder-card'

/**
 * LINE Flex JSON 内の全 text ノードを再帰的に収集するヘルパー
 */
function collectFlexTexts(node: any, out: string[] = []): string[] {
    if (!node || typeof node !== 'object') return out
    if (Array.isArray(node)) {
        for (const item of node) collectFlexTexts(item, out)
        return out
    }
    if (node.type === 'text' && 'text' in node) {
        out.push(String(node.text))
    }
    for (const val of Object.values(node)) {
        if (val && typeof val === 'object') {
            collectFlexTexts(val, out)
        }
    }
    return out
}

function runTests() {
    // 1. formatCoachDisplayName のテスト
    assert.equal(formatCoachDisplayName('山田 太郎'), '山田 太郎 コーチ')
    assert.equal(formatCoachDisplayName('鈴木 コーチ'), '鈴木 コーチ')
    assert.equal(formatCoachDisplayName('担当コーチ'), '担当コーチ')
    assert.equal(formatCoachDisplayName('   '), '担当コーチ')

    // 2. resolveCoachWebhookUrl のテスト
    const webhooks = [
        { id: 'wh-1', webhook_url: 'https://chat.googleapis.com/v1/spaces/AAA/messages', space_name: 'コーチ連絡_山田太郎' },
        { id: 'wh-2', webhook_url: 'https://chat.googleapis.com/v1/spaces/BBB/messages', space_name: 'コーチ連絡_鈴木花子' },
    ]
    assert.equal(
        resolveCoachWebhookUrl(webhooks, 'wh-1', '別の名前'),
        'https://chat.googleapis.com/v1/spaces/AAA/messages',
        'gchatWebhookId の完全一致が最優先されること'
    )
    assert.equal(
        resolveCoachWebhookUrl(webhooks, null, '鈴木 花子'),
        'https://chat.googleapis.com/v1/spaces/BBB/messages',
        'gchatWebhookId 未設定時に space_name からフルネームでフォールバック解決できること'
    )
    assert.equal(
        resolveCoachWebhookUrl(webhooks, null, '山田 一郎'),
        'https://chat.googleapis.com/v1/spaces/AAA/messages',
        '姓2文字でのフォールバック一致が機能すること'
    )
    assert.equal(
        resolveCoachWebhookUrl(webhooks, null, '田中 健太'),
        null,
        '該当なしの場合は null を返すこと'
    )

    // 3. buildCoachLessonReminderGChatPayload のテスト（前回記録あり・全項目あり）
    const coachPayloadFull = buildCoachLessonReminderGChatPayload({
        scheduleId: 'sched-0035',
        coachName: '鈴木 太郎',
        studentId: 'student-0035',
        studentDisplayName: 'テスト 太郎 様（会員番号: 0035）',
        studentDisplayNamePlain: 'テスト 太郎',
        dateStr: '12月6日(日)',
        timeStr: '10:00〜11:00',
        location: '東京体育館プール',
        lessonTypeName: '個人レッスン（60分）',
        notes: '開始10分前に正面入口へ集合',
        previousLesson: {
            dateStr: '11/29(日)',
            menuDescription: 'クロール呼吸練習',
            coachComment: '姿勢が安定してきた',
            feedbackNext: 'キックのリズム改善',
        },
        reportUrl: 'https://manager.swim-partners.com/coach/report?scheduleId=sched-0035',
        studentUrl: 'https://manager.swim-partners.com/students/student-0035',
        scheduleUrl: 'https://manager.swim-partners.com/coach/schedule',
    })

    assert.ok(coachPayloadFull.text.includes('明日のレッスン予定・前日リマインド'))
    assert.ok(coachPayloadFull.text.includes('鈴木 太郎 コーチ'))
    assert.ok(coachPayloadFull.text.includes('テスト 太郎 様（会員番号: 0035）'))
    assert.ok(coachPayloadFull.text.includes('個人レッスン（60分）'))
    assert.ok(coachPayloadFull.text.includes('前回の練習 (11/29(日)): メニュー: クロール呼吸練習 / 指導メモ: 姿勢が安定してきた / 次回課題: キックのリズム改善'))
    assert.ok(coachPayloadFull.text.includes('https://manager.swim-partners.com/coach/report?scheduleId=sched-0035'))
    assert.ok(!coachPayloadFull.text.includes('\n\n\n'), '3連続以上の改行が含まれないこと')

    assert.equal(coachPayloadFull.cardsV2.length, 1)
    const card = coachPayloadFull.cardsV2[0].card
    assert.equal(card.header.title, '🏊‍♂️ 明日のレッスン予定（前日リマインド）')
    assert.equal(card.header.subtitle, 'テスト 太郎 様（会員番号: 0035） ｜ 12月6日(日) 10:00〜11:00')
    assert.equal(card.sections.length, 3)

    const basicWidgets = card.sections[0].widgets
    assert.equal(basicWidgets.length, 5, '基本情報セクションに日時・場所・コーチ・種別・生徒名の5項目があること')
    const noteWidgets = card.sections[1].widgets
    assert.equal(noteWidgets.length, 2, '連絡事項あり時は連絡事項と前回練習記録の2項目があること')
    const buttons = card.sections[2].widgets[0].buttonList.buttons
    assert.equal(buttons.length, 3, 'historyUrl 未指定時は3ボタンが出力されること')
    assert.deepEqual(
        buttons.map((b: any) => b.text),
        ['レッスン報告フォーム', '生徒カルテを開く', 'スケジュール確認']
    )

    // 3b. historyUrl を指定した場合は「レッスン履歴を見る」を含む4ボタンが出力されること
    const coachPayloadWithHistory = buildCoachLessonReminderGChatPayload({
        scheduleId: 'sched-0035-hist',
        coachName: '鈴木 太郎',
        studentId: 'student-0035',
        studentDisplayName: 'テスト 太郎 様（会員番号: 0035）',
        studentDisplayNamePlain: 'テスト 太郎',
        dateStr: '12月6日(日)',
        timeStr: '10:00〜11:00',
        location: '東京体育館プール',
        reportUrl: 'https://manager.swim-partners.com/report/quick?t=tok-report',
        studentUrl: 'https://manager.swim-partners.com/report/quick/student?t=tok-student',
        historyUrl: 'https://manager.swim-partners.com/report/quick/student?t=tok-student&tab=history',
        scheduleUrl: 'https://manager.swim-partners.com/coach/schedule',
        customBodyTemplate: 'カルテ: {{student_url}}\n履歴: {{history_url}}\n予定: {{schedule_url}}',
    })
    assert.ok(coachPayloadWithHistory.text.includes('https://manager.swim-partners.com/report/quick/student?t=tok-student&tab=history'))
    const buttonsWithHistory = coachPayloadWithHistory.cardsV2[0].card.sections[2].widgets[0].buttonList.buttons
    assert.equal(buttonsWithHistory.length, 4, 'studentId かつ historyUrl あり時は4ボタンが出力されること')
    assert.deepEqual(
        buttonsWithHistory.map((b: any) => b.text),
        ['レッスン報告フォーム', '生徒カルテを開く', 'レッスン履歴を見る', 'スケジュール確認']
    )
    assert.equal(
        buttonsWithHistory[1].onClick.openLink.url,
        'https://manager.swim-partners.com/report/quick/student?t=tok-student'
    )
    assert.equal(
        buttonsWithHistory[2].onClick.openLink.url,
        'https://manager.swim-partners.com/report/quick/student?t=tok-student&tab=history'
    )
    assert.equal(
        buttonsWithHistory[3].onClick.openLink.url,
        'https://manager.swim-partners.com/coach/schedule'
    )

    // 4. buildCoachLessonReminderGChatPayload のテスト（前回記録なし・2名生徒・カスタムテンプレート）
    const coachPayloadCustom = buildCoachLessonReminderGChatPayload({
        scheduleId: 'sched-0035-pair',
        coachName: '担当コーチ',
        studentId: null,
        studentDisplayName: 'テスト 太郎 様・テスト 花子 様',
        studentDisplayNamePlain: 'テスト 太郎・テスト 花子',
        dateStr: '12月7日(月)',
        timeStr: '14:00〜15:00',
        location: '渋谷区スポーツセンター',
        lessonTypeName: null,
        notes: null,
        previousLesson: null,
        reportUrl: 'https://manager.swim-partners.com/coach/report?scheduleId=sched-0035-pair',
        studentUrl: 'https://manager.swim-partners.com/coach/schedule',
        scheduleUrl: 'https://manager.swim-partners.com/coach/schedule',
        customBodyTemplate: 'カスタム通知\n生徒: {{name}} 様\n前回: {{previous_lesson}}',
    })
    assert.ok(coachPayloadCustom.text.includes('生徒: テスト 太郎 様・テスト 花子 様'))
    assert.ok(coachPayloadCustom.text.includes('前回: ※前回の練習記録なし'))
    assert.ok(
        coachPayloadCustom.text.includes('▼レッスン報告フォーム（レッスン終了後にこちらからご報告ください）'),
        'カスタムテンプレートに {{report_url}} が無い場合は自動追記されること'
    )
    const customCard = coachPayloadCustom.cardsV2[0].card
    assert.equal(customCard.sections[0].widgets.length, 4, 'レッスン種別なし時は4項目であること')
    assert.equal(customCard.sections[1].widgets.length, 1, '連絡事項なし時は前回練習記録の1項目であること')
    assert.equal(customCard.sections[1].widgets[0].decoratedText.text, '前回の練習記録なし（初回または未記録）')
    assert.equal(customCard.sections[2].widgets[0].buttonList.buttons.length, 2, 'studentId なし時は2ボタンであること')

    // 5. buildLessonReminderLineMessages のテスト（通常ケース + カラー統一 + 非空text検証）
    const linePayload = buildLessonReminderLineMessages({
        studentName: 'テスト 太郎',
        attendeeDisplayName: 'テスト 太郎 様・テスト 花子 様',
        coachName: '鈴木',
        dateStr: '12月6日(日)',
        timeStr: '10:00〜11:00',
        location: '東京体育館プール',
        lessonTypeName: 'ペアレッスン（60分）',
        notes: '開始10分前に集合',
    })
    assert.equal(linePayload.messages.length, 2)
    assert.equal(linePayload.messages[0].type, 'text')
    assert.ok(linePayload.messages[0].text.startsWith('テスト 太郎 様'))
    assert.equal(linePayload.messages[1].type, 'flex')
    assert.equal(linePayload.messages[1].contents.header.backgroundColor, '#0EA5E9')

    const flexJson = JSON.stringify(linePayload.messages[1])
    assert.ok(flexJson.includes('#0EA5E9'))
    assert.ok(flexJson.includes('#0284C7'))
    assert.ok(flexJson.includes('#0C4A6E'))
    assert.ok(flexJson.includes('#E0F2FE'))
    assert.ok(!flexJson.includes('ペアレッスン（60分）'), '顧客向け Flex カードにレッスン種別が含まれないこと')
    assert.ok(!flexJson.includes('開始10分前に集合'), '顧客向け Flex カードに連絡事項が含まれないこと')
    assert.ok(!linePayload.historyText.includes('ペアレッスン（60分）'), '履歴テキストにレッスン種別が含まれないこと')
    assert.ok(!linePayload.historyText.includes('開始10分前に集合'), '履歴テキストに連絡事項が含まれないこと')
    assert.ok(linePayload.historyText.includes('テスト 太郎 様・テスト 花子 様'))
    assert.ok(flexJson.includes('一般利用'), 'Flex カードに一般利用確認の注意書きが含まれること')
    assert.ok(flexJson.includes('施設への直接のお問い合わせはお控えください'), 'Flex カードに施設連絡控えの注意書きが含まれること')
    assert.ok(linePayload.historyText.includes('一般利用'))
    assert.ok(linePayload.historyText.includes('施設への直接のお問い合わせはお控えください'))

    const allTexts = collectFlexTexts(linePayload.messages[1].contents)
    assert.ok(allTexts.length > 0)
    for (const t of allTexts) {
        assert.ok(t.trim().length > 0, `Flex Message 内に空の text フィールドが存在しないこと: ${t}`)
    }

    // 空入力のエッジケースでも Flex text がすべて非空であること
    const linePayloadMinimal = buildLessonReminderLineMessages({
        studentName: '',
        coachName: '',
        dateStr: '',
        timeStr: '',
        location: '',
    })
    for (const t of collectFlexTexts(linePayloadMinimal.messages[1].contents)) {
        assert.ok(t.trim().length > 0, '最小入力時でも Flex text がすべて非空であること')
    }

    // 6. buildLessonReminderEmailContent のテスト（通常・XSSエスケープ・カスタムテンプレート）
    const emailXSS = buildLessonReminderEmailContent({
        studentName: 'テスト 太郎 <script>alert(1)</script>',
        coachName: '鈴木 & 佐藤',
        dateStr: '12月6日(日)',
        timeStr: '10:00〜11:00',
        location: '"東京体育館"プール',
        lessonTypeName: '個人レッスン',
        notes: '1行目\n2行目 <img src=x onerror=alert(1)>',
    })
    assert.equal(emailXSS.subject, '【Swim Partners】明日のレッスンのご案内（12月6日(日) 10:00〜11:00）')
    assert.ok(emailXSS.text.includes('【ご予約内容】'))
    assert.ok(!emailXSS.html.includes('<script>'), 'HTML内で生スクリプトタグが出力されないこと')
    assert.ok(!emailXSS.html.includes('<img src=x'), 'HTML内で生imgタグが出力されないこと')
    assert.ok(!emailXSS.html.includes('個人レッスン'), 'HTMLメールにレッスン種別が含まれないこと')
    assert.ok(!emailXSS.html.includes('1行目<br />2行目'), 'HTMLメールに連絡事項が含まれないこと')
    assert.ok(!emailXSS.text.includes('個人レッスン'), 'テキストメールにレッスン種別が含まれないこと')
    assert.ok(!emailXSS.text.includes('1行目'), 'テキストメールに連絡事項が含まれないこと')
    assert.ok(emailXSS.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
    assert.ok(emailXSS.html.includes('鈴木 &amp; 佐藤 コーチ'))
    assert.ok(emailXSS.html.includes('一般利用'), 'HTMLメールに一般利用確認の注意書きが含まれること')
    assert.ok(emailXSS.html.includes('施設への直接のお問い合わせはお控えください'), 'HTMLメールに施設連絡控えの注意書きが含まれること')
    assert.ok(emailXSS.text.includes('一般利用'))
    assert.ok(emailXSS.text.includes('施設への直接のお問い合わせはお控えください'))

    // 7. 長文の前回レッスン記録が適切に省略されることのテスト
    const longCoachComment = 'あ'.repeat(320)
    const coachPayloadLong = buildCoachLessonReminderGChatPayload({
        scheduleId: 'sched-0035-long',
        coachName: '新吉航大',
        studentId: 'student-0035',
        studentDisplayName: 'テスト太郎 様',
        studentDisplayNamePlain: 'テスト太郎',
        dateStr: '12月6日(日)',
        timeStr: '10:00〜11:00',
        location: 'BumB東京スポーツ文化館',
        previousLesson: {
            dateStr: '10/24(土)',
            coachComment: longCoachComment,
        },
        reportUrl: 'https://manager.swim-partners.com/coach/report?scheduleId=sched-0035-long',
        studentUrl: 'https://manager.swim-partners.com/students/student-0035',
        scheduleUrl: 'https://manager.swim-partners.com/coach/schedule',
    })
    const longCardPrevText = coachPayloadLong.cardsV2[0].card.sections[1].widgets[0].decoratedText.text
    assert.ok(
        longCardPrevText.endsWith('…（続きは生徒カルテをご確認ください）'),
        'Card v2 内の長文前回記録が省略表示されること'
    )
    assert.ok(coachPayloadLong.text.includes('…'), 'テキスト内の長文前回記録が省略されること')
    assert.ok(!coachPayloadLong.text.includes('あ'.repeat(250)), 'テキスト本文が過剰に長大化しないこと')

    const emailCustom = buildLessonReminderEmailContent(
        {
            studentName: 'テスト 太郎',
            coachName: '鈴木 コーチ',
            dateStr: '12月6日(日)',
            timeStr: '10:00〜11:00',
            location: '東京体育館プール',
        },
        {
            customSubjectTemplate: '【確認】{{name}}様の{{date}}レッスン',
            customBodyTemplate: '{{name}}様、{{date}} {{time}}に{{location}}（担当：{{coach_name}}）でお待ちしております。',
        }
    )
    assert.equal(emailCustom.subject, '【確認】テスト 太郎様の12月6日(日)レッスン')
    assert.equal(
        emailCustom.text,
        'テスト 太郎様、12月6日(日) 10:00〜11:00に東京体育館プール（担当：鈴木 コーチ）でお待ちしております。'
    )

    console.log('✅ All lesson-reminder-cards unit tests passed!')
}

runTests()
