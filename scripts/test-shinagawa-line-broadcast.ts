/**
 * 品川エリア LINEセグメント配信 テストスクリプト（会員番号0035・テスト太郎専用）
 *
 * 使い方:
 *   ドライラン（デフォルト・外部送信ゼロ）:
 *     npx tsx scripts/test-shinagawa-line-broadcast.ts
 *   パターン指定ドライラン:
 *     npx tsx scripts/test-shinagawa-line-broadcast.ts --pattern=past_single_reactivation
 *     npx tsx scripts/test-shinagawa-line-broadcast.ts --pattern=referral_campaign
 *   テスト太郎（会員番号0035）宛て実送信（明示指定時のみ）:
 *     npx tsx scripts/test-shinagawa-line-broadcast.ts --send-test-taro
 */

import dotenv from 'dotenv';
import {
    SHINAGAWA_LINE_BROADCAST_PATTERNS,
    ShinagawaLineBroadcastPatternKey,
    buildShinagawaLineBroadcastTrialUrl,
} from '../src/lib/campaigns/shinagawa-campaign';
import {
    TEST_TARO_LINE_USER_ID,
    TEST_TARO_STUDENT_NAME,
    TEST_TARO_STUDENT_NUMBER,
    assertTestPreviewSecurityGuard,
    renderLineMessage,
    sendSingleLineMessage,
} from '../src/lib/line-marketing-service';

dotenv.config({ path: '.env.local' });

function parseCliArgs(argv: string[]): {
    patternKey: ShinagawaLineBroadcastPatternKey;
    sendToTestTaro: boolean;
} {
    let patternKey: ShinagawaLineBroadcastPatternKey = 'area_preset';
    let sendToTestTaro = false;

    for (const arg of argv) {
        if (arg.startsWith('--pattern=')) {
            const raw = arg.slice('--pattern='.length).trim() as ShinagawaLineBroadcastPatternKey;
            if (raw in SHINAGAWA_LINE_BROADCAST_PATTERNS) {
                patternKey = raw;
            } else {
                throw new Error(
                    `不明なパターンです: "${raw}" (指定可能: ${Object.keys(SHINAGAWA_LINE_BROADCAST_PATTERNS).join(', ')})`
                );
            }
        } else if (arg === '--send-test-taro') {
            sendToTestTaro = true;
        }
    }

    return { patternKey, sendToTestTaro };
}

async function main() {
    const { patternKey, sendToTestTaro } = parseCliArgs(process.argv.slice(2));
    const selectedPattern = SHINAGAWA_LINE_BROADCAST_PATTERNS[patternKey];
    const trialUrl = buildShinagawaLineBroadcastTrialUrl();

    // 1. テスト顧客（会員番号0035・テスト太郎）専用ガードの正常通過と不正遮断を検証
    assertTestPreviewSecurityGuard({
        deliveryType: 'test_preview',
        isTestPreview: true,
        lineUserId: TEST_TARO_LINE_USER_ID,
        studentNumber: TEST_TARO_STUDENT_NUMBER,
        studentName: TEST_TARO_STUDENT_NAME,
    });

    let illegalBlocked = false;
    try {
        assertTestPreviewSecurityGuard({
            deliveryType: 'test_preview',
            isTestPreview: true,
            lineUserId: TEST_TARO_LINE_USER_ID,
            studentNumber: '0001',
        });
    } catch {
        illegalBlocked = true;
    }
    if (!illegalBlocked) {
        throw new Error('セキュリティガード検証エラー: 0035以外の会員番号が遮断されませんでした');
    }

    // 2. テスト太郎宛て変数置換プレビュー生成
    const variables: Record<string, string> = {
        name: TEST_TARO_STUDENT_NAME,
        student_number: TEST_TARO_STUDENT_NUMBER,
        area: '東京都 (品川区)',
        trial_url: trialUrl,
    };

    const previewBody = renderLineMessage(
        `【プレビューテスト配信】\n\n${selectedPattern.body}`,
        variables
    );

    console.log('====================================================================');
    console.log(`品川エリア LINEセグメント配信テスト (${sendToTestTaro ? '実送信モード: 0035限定' : 'ドライラン'})`);
    console.log('====================================================================');
    console.log(`パターン     : ${selectedPattern.key} (${selectedPattern.label})`);
    console.log(`タイトル     : ${selectedPattern.title}`);
    console.log(`宛先顧客     : ${TEST_TARO_STUDENT_NAME}（会員番号 ${TEST_TARO_STUDENT_NUMBER}）`);
    console.log(`遷移URL      : ${trialUrl}`);
    console.log(`本文文字数   : ${previewBody.length} / 5000 文字`);
    console.log('--------------------------------------------------------------------');
    console.log(previewBody);
    console.log('--------------------------------------------------------------------');

    if (!sendToTestTaro) {
        console.log('ドライラン完了: 外部LINE送信・DB書き込みは実行されていません。');
        console.log('実機LINEへテスト送信する場合は --send-test-taro を付けて実行してください。');
        return;
    }

    // 3. --send-test-taro 指定時のみ、0035・テスト太郎宛てへプレビュー送信を実行
    const result = await sendSingleLineMessage({
        studentNumber: TEST_TARO_STUDENT_NUMBER,
        studentName: TEST_TARO_STUDENT_NAME,
        lineUserId: TEST_TARO_LINE_USER_ID,
        rawMessage: `【プレビューテスト配信】\n\n${selectedPattern.body}`,
        variables,
        deliveryType: 'test_preview',
        isTestPreview: true,
    });

    if (!result.success) {
        throw new Error(`テスト太郎（0035）への送信に失敗しました: ${result.error || '不明なエラー'}`);
    }

    console.log(`送信完了: 会員番号 ${TEST_TARO_STUDENT_NUMBER}（テスト太郎）宛てに配信しました (messageId=${result.messageId || 'n/a'})`);
}

main().catch((err) => {
    console.error('❌ スクリプトエラー:', err instanceof Error ? err.message : err);
    process.exit(1);
});
