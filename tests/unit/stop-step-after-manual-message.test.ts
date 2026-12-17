import assert from 'node:assert/strict'
import {
    TEST_TARO_LINE_USER_ID,
    TEST_TARO_STUDENT_ID,
    TEST_TARO_STUDENT_NAME,
    TEST_TARO_STUDENT_NUMBER,
    findPostTrialManualInteraction,
    isOfficialManualInteractionMessage,
    resolveTrialInteractionCutoffMs,
} from '../../src/lib/line-marketing-service'

/**
 * 体験後のやり取り検知・ステップ配信停止ロジックのユニットテスト
 * ※ 厳守ルールに基づき、顧客データは会員番号0035・テスト太郎のみを使用する
 */
function runTests() {
    // 1. 体験報告後の顧客からの公式LINE返信検知（12/6 体験・12/6 17:57 報告＆フォロー → 12/7 16:15 返信）
    {
        const trialCompletedAt = '2026-12-06T00:00:00.000Z'
        const enrolledAt = '2026-12-06T08:57:56.255Z'
        const messages = [
            {
                id: 'msg-1',
                created_at: '2026-12-06T08:57:58.219Z',
                line_user_id: TEST_TARO_LINE_USER_ID,
                student_id: TEST_TARO_STUDENT_ID,
                display_name: TEST_TARO_STUDENT_NAME,
                direction: 'outbound',
                sender_type: 'system_auto',
                message_type: 'direct_chat',
                sender_label: '体験レッスン終了フォロー',
                message_text: `(${TEST_TARO_STUDENT_NUMBER}) 体験レッスンにお越しいただき、誠にありがとうございました。`,
                metadata: { source: 'trial_lesson_report_followup' },
            },
            {
                id: 'msg-2',
                created_at: '2026-12-07T07:15:21.114Z',
                line_user_id: TEST_TARO_LINE_USER_ID,
                display_name: TEST_TARO_STUDENT_NAME,
                direction: 'inbound',
                sender_type: 'user',
                message_type: 'text',
                sender_label: TEST_TARO_STUDENT_NAME,
                message_text: '昨日はありがとうございました。次回の日程を相談させてください。',
                metadata: {},
            },
        ]

        const res = findPostTrialManualInteraction(messages, trialCompletedAt, enrolledAt)
        assert.equal(res.matched, true, '体験後の顧客返信が検知されること')
        assert.equal(res.message?.id, 'msg-2')
    }

    // 2. 管理者による個別チャット手動送信の検知
    {
        const trialCompletedAt = '2026-12-06T00:00:00.000Z'
        const enrolledAt = '2026-12-06T08:57:56.255Z'
        const messages = [
            {
                id: 'msg-auto',
                created_at: '2026-12-06T08:57:58.219Z',
                direction: 'outbound',
                sender_type: 'system_auto',
                message_type: 'direct_chat',
                sender_label: '体験レッスン終了フォロー',
                message_text: '自動フォロー',
            },
            {
                id: 'msg-admin',
                created_at: '2026-12-07T01:00:00.000Z',
                direction: 'outbound',
                sender_type: 'admin',
                message_type: 'direct_chat',
                sender_label: '事務局（個別返信）',
                message_text: `${TEST_TARO_STUDENT_NAME}様、個別のご案内です。`,
            },
        ]

        const res = findPostTrialManualInteraction(messages, trialCompletedAt, enrolledAt)
        assert.equal(res.matched, true, '管理者の個別手動送信が検知されること')
        assert.equal(res.message?.id, 'msg-admin')
    }

    // 3. やり取りなし（体験終了フォロー自動送信のみ）の場合はステップ継続
    {
        const trialCompletedAt = '2026-12-06T00:00:00.000Z'
        const enrolledAt = '2026-12-06T08:57:56.255Z'
        const messages = [
            {
                id: 'msg-auto-only',
                created_at: '2026-12-06T08:57:58.219Z',
                direction: 'outbound',
                sender_type: 'system_auto',
                message_type: 'direct_chat',
                sender_label: '体験レッスン終了フォロー',
                message_text: '自動フォローのみ',
            },
        ]

        const res = findPostTrialManualInteraction(messages, trialCompletedAt, enrolledAt)
        assert.equal(res.matched, false, '体験終了フォローのみでは停止しないこと')
    }

    // 4. 体験前のやり取り（12/4 顧客返信＋管理者返信、12/6 体験報告）は除外されること
    {
        const trialCompletedAt = '2026-12-06T00:00:00.000Z'
        const enrolledAt = '2026-12-06T04:05:52.108Z'
        const messages = [
            {
                id: 'pre-user',
                created_at: '2026-12-04T06:48:34.430Z',
                direction: 'inbound',
                sender_type: 'user',
                message_type: 'text',
                sender_label: TEST_TARO_STUDENT_NAME,
                message_text: '事前決済の件でご連絡です。',
            },
            {
                id: 'pre-admin',
                created_at: '2026-12-04T07:29:26.463Z',
                direction: 'outbound',
                sender_type: 'admin',
                message_type: 'direct_chat',
                sender_label: '事務局（個別返信）',
                message_text: 'ご連絡ありがとうございます。',
            },
            {
                id: 'post-auto',
                created_at: '2026-12-06T04:05:54.146Z',
                direction: 'outbound',
                sender_type: 'system_auto',
                message_type: 'direct_chat',
                sender_label: '体験レッスン終了フォロー',
                message_text: '体験ありがとうございました。',
            },
        ]

        const res = findPostTrialManualInteraction(messages, trialCompletedAt, enrolledAt)
        assert.equal(res.matched, false, '体験前のやり取りは除外されること')
    }

    // 5. 体験当日開始前の連絡・コーチボット宛メッセージは除外されること
    {
        const trialCompletedAt = '2026-12-05T00:00:00.000Z'
        const enrolledAt = '2026-12-06T03:00:45.517Z'
        const messages = [
            {
                id: 'coach-bot-arrival',
                created_at: '2026-12-05T05:53:48.163Z',
                direction: 'inbound',
                sender_type: 'user',
                message_type: 'text',
                sender_label: `${TEST_TARO_STUDENT_NAME} (担当コーチ公式LINE)`,
                message_text: 'つきました！',
            },
        ]

        const res = findPostTrialManualInteraction(messages, trialCompletedAt, enrolledAt)
        assert.equal(res.matched, false, '体験当日のコーチボット宛到着連絡は除外されること')
    }

    // 6. コーチ報告が翌日以降に遅れた場合でも、体験翌日 00:00 JST 以降の公式LINE返信を検知すること
    {
        const trialCompletedAt = '2026-12-05T00:00:00.000Z' // 12/5 JST
        const enrolledAt = '2026-12-07T05:18:16.094Z'       // 12/7 14:18 JST（報告遅延）
        const expectedCutoff = Date.UTC(2026, 11, 6, -9, 0, 0, 0) // 2026-12-06 00:00 JST = 2026-12-05T15:00:00.000Z
        assert.equal(
            resolveTrialInteractionCutoffMs(trialCompletedAt, enrolledAt),
            expectedCutoff,
            '報告遅延時の基準時刻が体験翌日00:00 JSTになること'
        )

        const messages = [
            {
                id: 'delayed-report-user-reply',
                created_at: '2026-12-06T01:00:00.000Z', // 12/6 10:00 JST
                direction: 'inbound',
                sender_type: 'user',
                message_type: 'text',
                sender_label: TEST_TARO_STUDENT_NAME,
                message_text: '昨日の体験ありがとうございました。入会希望です。',
            },
        ]

        const res = findPostTrialManualInteraction(messages, trialCompletedAt, enrolledAt)
        assert.equal(res.matched, true, '報告前の体験翌日公式LINE返信も検知されること')
        assert.equal(res.message?.id, 'delayed-report-user-reply')
    }

    // 7. テストプレビュー送信・postbackボタンタップのみは除外されること
    {
        const trialCompletedAt = '2026-12-06T00:00:00.000Z'
        const enrolledAt = '2026-12-06T08:57:56.255Z'
        const messages = [
            {
                id: 'test-preview-msg',
                created_at: '2026-12-07T01:00:00.000Z',
                direction: 'outbound',
                sender_type: 'admin',
                message_type: 'test_preview',
                sender_label: '事務局（テスト送信）',
                message_text: 'テスト送信です',
            },
            {
                id: 'postback-msg',
                created_at: '2026-12-07T02:00:00.000Z',
                direction: 'inbound',
                sender_type: 'user',
                message_type: 'text',
                sender_label: `${TEST_TARO_STUDENT_NAME} (操作)`,
                message_text: '【ボタンタップ】menu_trial',
            },
        ]

        const res = findPostTrialManualInteraction(messages, trialCompletedAt, enrolledAt)
        assert.equal(res.matched, false, 'テスト送信やボタンタップのみでは停止しないこと')
    }

    // 8. 公式LINE宛のスタンプ・画像受信（metadata.is_official_bot === true）は検知されること
    {
        const trialCompletedAt = '2026-12-06T00:00:00.000Z'
        const enrolledAt = '2026-12-06T08:57:56.255Z'
        const messages = [
            {
                id: 'official-sticker',
                created_at: '2026-12-07T03:00:00.000Z',
                direction: 'inbound',
                sender_type: 'user',
                message_type: 'sticker',
                sender_label: TEST_TARO_STUDENT_NAME,
                message_text: '【スタンプを受信しました】',
                metadata: { is_official_bot: true },
            },
        ]

        const res = findPostTrialManualInteraction(messages, trialCompletedAt, enrolledAt)
        assert.equal(res.matched, true, '公式LINE宛スタンプ受信が検知されること')
    }

    // 9. コーチボット宛メッセージ（metadata.is_official_bot === false / ラベル判定）は除外されること
    {
        const byMeta = {
            id: 'coach-meta-false',
            created_at: '2026-12-07T03:00:00.000Z',
            direction: 'inbound',
            sender_type: 'user',
            message_type: 'text',
            sender_label: TEST_TARO_STUDENT_NAME,
            message_text: 'よろしくお願いします',
            metadata: { is_official_bot: false, bot_name: '野口コーチ公式LINE' },
        }
        const byLabel = {
            id: 'coach-legacy-label',
            created_at: '2026-12-07T03:00:00.000Z',
            direction: 'inbound',
            sender_type: 'user',
            message_type: 'text',
            sender_label: `${TEST_TARO_STUDENT_NAME} (野口コーチ公式LINE)`,
            message_text: 'よろしくお願いします',
        }

        assert.equal(isOfficialManualInteractionMessage(byMeta), false, 'is_official_bot=false は除外されること')
        assert.equal(isOfficialManualInteractionMessage(byLabel), false, 'コーチボットラベル形式は除外されること')
    }

    console.log('✅ All stop-step-after-manual-message unit tests passed (9/9 cases)!')
}

runTests()
