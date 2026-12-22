import assert from 'node:assert/strict'
import {
    RICHMENU_CONSULT_PHRASES,
    isRichMenuConsultPhrase,
    shouldSkipAutoFollowForConsultation,
    evaluateRichMenuConsultNoReply,
} from '../../src/lib/line-consult-guards'

// テスト対象顧客ルール厳守: 会員番号0035・テスト太郎のみ使用
const TEST_TARO_LINE_USER_ID = 'U_TEST_TARO_0035'
const TEST_TARO_DISPLAY_NAME = 'テスト太郎'

function testIsRichMenuConsultPhrase() {
    const basePhrase = RICHMENU_CONSULT_PHRASES[0]
    assert.equal(isRichMenuConsultPhrase(basePhrase), true)
    assert.equal(isRichMenuConsultPhrase(`  ${basePhrase}  `), true)
    assert.equal(isRichMenuConsultPhrase(`${basePhrase}。`), true)
    assert.equal(isRichMenuConsultPhrase(`${basePhrase}！`), true)
    assert.equal(isRichMenuConsultPhrase('体験レッスンについて質問があります'), false)
    assert.equal(isRichMenuConsultPhrase(''), false)
    assert.equal(isRichMenuConsultPhrase(null), false)
    assert.equal(isRichMenuConsultPhrase(undefined), false)
}

function testShouldSkipAutoFollowForConsultation() {
    // 1. students.status === 'inquired'
    assert.deepEqual(
        shouldSkipAutoFollowForConsultation({
            studentStatus: 'inquired',
            userTags: ['friend_only'],
            chatMessages: [],
        }),
        { skip: true, reason: 'student_status_inquired' }
    )

    // 2. タグ 'inquired' 保有
    assert.deepEqual(
        shouldSkipAutoFollowForConsultation({
            studentStatus: 'friend_only',
            userTags: ['friend_only', 'inquired'],
            chatMessages: [],
        }),
        { skip: true, reason: 'tag_inquired' }
    )

    // 3. 顧客からの公式LINE返信あり
    assert.deepEqual(
        shouldSkipAutoFollowForConsultation({
            studentStatus: 'friend_only',
            userTags: ['trial_form_viewed'],
            chatMessages: [
                {
                    id: 'msg-1',
                    created_at: '2026-12-22T02:35:00.000Z',
                    line_user_id: TEST_TARO_LINE_USER_ID,
                    display_name: TEST_TARO_DISPLAY_NAME,
                    direction: 'inbound',
                    sender_type: 'user',
                    message_type: 'text',
                    message_text: RICHMENU_CONSULT_PHRASES[0],
                    sender_label: TEST_TARO_DISPLAY_NAME,
                    metadata: { is_official_bot: true },
                },
            ],
        }),
        { skip: true, reason: 'has_official_manual_interaction' }
    )

    // 4. 管理者の個別手動返信あり
    assert.deepEqual(
        shouldSkipAutoFollowForConsultation({
            studentStatus: 'friend_only',
            userTags: ['trial_form_viewed'],
            chatMessages: [
                {
                    id: 'msg-2',
                    created_at: '2026-12-22T03:00:00.000Z',
                    line_user_id: TEST_TARO_LINE_USER_ID,
                    display_name: TEST_TARO_DISPLAY_NAME,
                    direction: 'outbound',
                    sender_type: 'admin',
                    message_type: 'direct_chat',
                    message_text: 'ご連絡ありがとうございます！',
                    sender_label: '事務局（個別返信）',
                },
            ],
        }),
        { skip: true, reason: 'has_official_manual_interaction' }
    )

    // 5. コーチボット宛てメッセージのみ（公式LINEの手動やり取りではない）
    assert.deepEqual(
        shouldSkipAutoFollowForConsultation({
            studentStatus: 'friend_only',
            userTags: ['trial_form_viewed'],
            chatMessages: [
                {
                    id: 'msg-3',
                    created_at: '2026-12-22T03:00:00.000Z',
                    line_user_id: TEST_TARO_LINE_USER_ID,
                    display_name: TEST_TARO_DISPLAY_NAME,
                    direction: 'inbound',
                    sender_type: 'user',
                    message_type: 'text',
                    message_text: '明日の持ち物を確認したいです',
                    sender_label: `${TEST_TARO_DISPLAY_NAME} (新吉コーチ)`,
                    metadata: { is_official_bot: false },
                },
            ],
        }),
        { skip: false }
    )

    // 6. 友だち追加システムログ・自動ステップ配信・ボタンタップのみ
    assert.deepEqual(
        shouldSkipAutoFollowForConsultation({
            studentStatus: 'friend_only',
            userTags: ['friend_only', 'trial_form_viewed'],
            chatMessages: [
                {
                    id: 'msg-sys-1',
                    created_at: '2026-12-22T02:00:00.000Z',
                    direction: 'inbound',
                    sender_type: 'system_auto',
                    message_type: 'text',
                    message_text: '【公式LINEを友だち追加しました】',
                },
                {
                    id: 'msg-sys-2',
                    created_at: '2026-12-22T02:10:00.000Z',
                    direction: 'outbound',
                    sender_type: 'system_auto',
                    message_type: 'step_message',
                    message_text: '自動配信テスト',
                },
                {
                    id: 'msg-sys-3',
                    created_at: '2026-12-22T02:20:00.000Z',
                    direction: 'inbound',
                    sender_type: 'user',
                    message_type: 'text',
                    message_text: '【ボタンタップ】menu_view',
                    metadata: { is_official_bot: true },
                },
            ],
        }),
        { skip: false }
    )
}

function testEvaluateRichMenuConsultNoReply() {
    const tapMessage = {
        id: 'tap-1',
        created_at: '2026-12-20T03:00:00.000Z',
        line_user_id: TEST_TARO_LINE_USER_ID,
        display_name: TEST_TARO_DISPLAY_NAME,
        direction: 'inbound',
        sender_type: 'user',
        message_type: 'text',
        message_text: RICHMENU_CONSULT_PHRASES[0],
        sender_label: TEST_TARO_DISPLAY_NAME,
        metadata: { is_official_bot: true },
    }

    // 1. 24〜48時間経過（30時間）・2通目なし・管理者返信なし → eligible
    const okRes = evaluateRichMenuConsultNoReply({
        chatMessages: [tapMessage],
        nowDate: new Date('2026-12-21T09:00:00.000Z'),
    })
    assert.equal(okRes.eligible, true)
    assert.equal(okRes.reason, 'eligible')
    assert.equal(okRes.tappedAt, '2026-12-20T03:00:00.000Z')
    assert.equal(okRes.elapsedHours, 30)

    // 2. 24時間未満（10時間）
    const tooEarlyRes = evaluateRichMenuConsultNoReply({
        chatMessages: [tapMessage],
        nowDate: new Date('2026-12-20T13:00:00.000Z'),
    })
    assert.equal(tooEarlyRes.eligible, false)
    assert.equal(tooEarlyRes.reason, 'not_yet_24h')

    // 3. 48時間超（49時間）
    const expiredRes = evaluateRichMenuConsultNoReply({
        chatMessages: [tapMessage],
        nowDate: new Date('2026-12-22T04:00:00.000Z'),
    })
    assert.equal(expiredRes.eligible, false)
    assert.equal(expiredRes.reason, 'expired_over_48h')

    // 4. タップ後に顧客が2通目のテキストまたはスタンプ送信済み
    const repliedTextRes = evaluateRichMenuConsultNoReply({
        chatMessages: [
            tapMessage,
            {
                id: 'reply-text-1',
                created_at: '2026-12-20T04:00:00.000Z',
                direction: 'inbound',
                sender_type: 'user',
                message_type: 'text',
                message_text: '品川区で探しています',
                sender_label: TEST_TARO_DISPLAY_NAME,
                metadata: { is_official_bot: true },
            },
        ],
        nowDate: new Date('2026-12-21T09:00:00.000Z'),
    })
    assert.equal(repliedTextRes.eligible, false)
    assert.equal(repliedTextRes.reason, 'user_already_replied_after_tap')

    const repliedStickerRes = evaluateRichMenuConsultNoReply({
        chatMessages: [
            tapMessage,
            {
                id: 'reply-sticker-1',
                created_at: '2026-12-20T04:00:00.000Z',
                direction: 'inbound',
                sender_type: 'user',
                message_type: 'sticker',
                message_text: '[スタンプ]',
                sender_label: TEST_TARO_DISPLAY_NAME,
                metadata: { is_official_bot: true },
            },
        ],
        nowDate: new Date('2026-12-21T09:00:00.000Z'),
    })
    assert.equal(repliedStickerRes.eligible, false)
    assert.equal(repliedStickerRes.reason, 'user_already_replied_after_tap')

    // 5. タップ後に管理者が個別返信済み
    const adminRepliedRes = evaluateRichMenuConsultNoReply({
        chatMessages: [
            tapMessage,
            {
                id: 'admin-reply-1',
                created_at: '2026-12-20T03:30:00.000Z',
                direction: 'outbound',
                sender_type: 'admin',
                message_type: 'direct_chat',
                message_text: 'ご相談ありがとうございます！',
                sender_label: '事務局（個別返信）',
            },
        ],
        nowDate: new Date('2026-12-21T09:00:00.000Z'),
    })
    assert.equal(adminRepliedRes.eligible, false)
    assert.equal(adminRepliedRes.reason, 'admin_already_replied')

    // 6. リッチメニュー定型文の履歴が存在しない
    const noTapRes = evaluateRichMenuConsultNoReply({
        chatMessages: [
            {
                id: 'other-1',
                created_at: '2026-12-20T03:00:00.000Z',
                direction: 'inbound',
                sender_type: 'user',
                message_type: 'text',
                message_text: '普通の問い合わせです',
                sender_label: TEST_TARO_DISPLAY_NAME,
                metadata: { is_official_bot: true },
            },
        ],
        nowDate: new Date('2026-12-21T09:00:00.000Z'),
    })
    assert.equal(noTapRes.eligible, false)
    assert.equal(noTapRes.reason, 'no_richmenu_consult_tap')
}

function main() {
    testIsRichMenuConsultPhrase()
    testShouldSkipAutoFollowForConsultation()
    testEvaluateRichMenuConsultNoReply()
    console.log('ALL_LINE_CONSULT_GUARDS_TESTS_PASSED')
}

main()
