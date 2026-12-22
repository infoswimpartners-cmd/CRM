import assert from 'node:assert/strict'
import {
    OFFICIAL_CHANNEL_DISPLAY_NAME,
    OFFICIAL_CHANNEL_KEY,
    buildCoachChannelKey,
    classifyWebhookChannelTarget,
    isLegacyCoachMessageRecord,
    normalizeBotIdFields,
    normalizeMonitoringLogText,
} from '../../src/lib/line-channel-store'

// テスト対象顧客ルール厳守: 会員番号0035・テスト太郎のみ使用
const TEST_TARO_DISPLAY_NAME = 'テスト太郎'
const SAMPLE_DEST_UID = 'U1234567890abcdef1234567890abcdef'

function testNormalizeBotIdFields() {
    assert.deepEqual(normalizeBotIdFields(SAMPLE_DEST_UID), {
        destinationUserId: SAMPLE_DEST_UID,
        basicId: null,
    })
    assert.deepEqual(normalizeBotIdFields('  @541yduda  '), {
        destinationUserId: null,
        basicId: '@541yduda',
    })
    assert.deepEqual(normalizeBotIdFields(''), {
        destinationUserId: null,
        basicId: null,
    })
    assert.deepEqual(normalizeBotIdFields(null), {
        destinationUserId: null,
        basicId: null,
    })
    assert.deepEqual(normalizeBotIdFields('invalid-id'), {
        destinationUserId: null,
        basicId: null,
    })
}

function testClassifyWebhookChannelTarget() {
    // 事務局公式LINE（返信可）
    assert.deepEqual(
        classifyWebhookChannelTarget({
            isOfficialBot: true,
            destination: 'U97d99b9c221da2a8232e81e79f1b1bd9',
            botName: '公式LINE',
        }),
        {
            channelType: 'official',
            channelKey: OFFICIAL_CHANNEL_KEY,
            replyEnabled: true,
            displayName: OFFICIAL_CHANNEL_DISPLAY_NAME,
        }
    )

    // コーチLINEボット（閲覧・監視専用固定）
    assert.deepEqual(
        classifyWebhookChannelTarget({
            isOfficialBot: false,
            botConfigId: 'bot-cfg-001',
            coachId: 'coach-uuid-001',
            destination: SAMPLE_DEST_UID,
            botName: 'テストコーチ公式LINE',
        }),
        {
            channelType: 'coach',
            channelKey: buildCoachChannelKey('bot-cfg-001'),
            replyEnabled: false,
            displayName: 'テストコーチ公式LINE',
        }
    )
}

function testIsLegacyCoachMessageRecord() {
    // コーチ由来と判定されるケース
    assert.equal(
        isLegacyCoachMessageRecord({
            sender_type: 'user',
            sender_label: `${TEST_TARO_DISPLAY_NAME} (新吉コーチ公式LINE)`,
            metadata: { is_official_bot: false },
        }),
        true
    )
    assert.equal(
        isLegacyCoachMessageRecord({
            sender_type: 'coach',
            sender_label: '担当コーチ',
            metadata: {},
        }),
        true
    )
    assert.equal(
        isLegacyCoachMessageRecord({
            sender_type: 'user',
            sender_label: `${TEST_TARO_DISPLAY_NAME} (三浦コーチ公式LINE)`,
            metadata: {},
        }),
        true
    )

    // 公式LINEメッセージと判定されるケース
    assert.equal(
        isLegacyCoachMessageRecord({
            sender_type: 'user',
            sender_label: TEST_TARO_DISPLAY_NAME,
            metadata: { is_official_bot: true },
        }),
        false
    )
    assert.equal(
        isLegacyCoachMessageRecord({
            sender_type: 'admin',
            sender_label: '事務局（個別返信）',
            metadata: {},
        }),
        false
    )
}

function testNormalizeMonitoringLogText() {
    assert.equal(
        normalizeMonitoringLogText('(顧客): よろしくお願いします！'),
        'よろしくお願いします！'
    )
    assert.equal(
        normalizeMonitoringLogText('(コーチ): 承知しました。\n(顧客): ありがとうございます。'),
        '承知しました。\nありがとうございます。'
    )
    assert.equal(
        normalizeMonitoringLogText('プレフィックスなしの本文'),
        'プレフィックスなしの本文'
    )
}

function main() {
    testNormalizeBotIdFields()
    testClassifyWebhookChannelTarget()
    testIsLegacyCoachMessageRecord()
    testNormalizeMonitoringLogText()
    console.log('ALL_LINE_CHANNEL_STORE_TESTS_PASSED')
}

main()
