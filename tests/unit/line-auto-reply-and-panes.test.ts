/**
 * LINE サイドパネル調整 & 自動返信エンジン 単体テスト
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    PORTAL_SIDEBAR_DEFAULT_WIDTH,
    PORTAL_SIDEBAR_MAX_WIDTH,
    PORTAL_SIDEBAR_MIN_WIDTH,
    DEFAULT_INDIVIDUAL_CHAT_LAYOUT,
    DEFAULT_LINE_CHAT_WORKSPACE_LAYOUT,
    clampPortalSidebarWidth,
    sanitizeIndividualChatLayout,
    sanitizeLineChatWorkspaceLayout,
} from '../../src/lib/line-pane-layout';
import {
    buildPresetAutoReplyRules,
    isWithinQuietHoursJst,
    matchAutoReplyRule,
    normalizeAutoReplyText,
    renderAutoReplyMessage,
} from '../../src/lib/line-auto-reply-service';
import {
    CANDIDATE_MODELS,
    extractInteractionsOutputText,
} from '../../src/lib/line-auto-reply-ai';
import {
    signLineReplyDraftApprovalToken,
    verifyLineReplyDraftApprovalToken,
} from '../../src/lib/line-reply-draft-token';
import { buildOfficialLineInquiryGChatCard } from '../../src/lib/line-reply-draft-gchat-card';
import {
    DEFAULT_AUTO_REPLY_SETTINGS,
    type LineAutoReplyRule,
    type SavedLineReplyDraft,
} from '../../src/types/line-auto-reply';

function runTest(name: string, fn: () => void) {
    try {
        fn();
        console.log(`✅ PASS: ${name}`);
    } catch (err) {
        console.error(`❌ FAIL: ${name}`);
        throw err;
    }
}

// 1. サイドパネル幅クランプ検証
runTest('clampPortalSidebarWidth clamps out-of-range and invalid values', () => {
    assert.equal(clampPortalSidebarWidth(100), PORTAL_SIDEBAR_MIN_WIDTH);
    assert.equal(clampPortalSidebarWidth(999), PORTAL_SIDEBAR_MAX_WIDTH);
    assert.equal(clampPortalSidebarWidth(275.6), 276);
    assert.equal(clampPortalSidebarWidth(Number.NaN), PORTAL_SIDEBAR_DEFAULT_WIDTH);
    assert.equal(clampPortalSidebarWidth('invalid', 288), 288);
});

runTest('sanitizeLineChatWorkspaceLayout sanitizes broken localStorage payloads', () => {
    const fallback = sanitizeLineChatWorkspaceLayout(null);
    assert.deepEqual(fallback, DEFAULT_LINE_CHAT_WORKSPACE_LAYOUT);

    const sanitized = sanitizeLineChatWorkspaceLayout({
        channelBarMode: 'unknown_mode',
        channelBarWidth: 9999,
        showThreadPane: false,
        threadPaneWidth: 10,
        showProfilePane: 'yes',
        profilePaneWidth: 350,
        autoCollapseProfileOnNarrow: true,
    });
    assert.equal(sanitized.channelBarMode, 'expanded');
    assert.equal(sanitized.channelBarWidth, 340);
    assert.equal(sanitized.showThreadPane, false);
    assert.equal(sanitized.threadPaneWidth, 220);
    assert.equal(sanitized.showProfilePane, true);
    assert.equal(sanitized.profilePaneWidth, 350);
    assert.equal(sanitized.autoCollapseProfileOnNarrow, true);
});

runTest('sanitizeIndividualChatLayout clamps and fills defaults', () => {
    const fallback = sanitizeIndividualChatLayout(undefined);
    assert.deepEqual(fallback, DEFAULT_INDIVIDUAL_CHAT_LAYOUT);

    const sanitized = sanitizeIndividualChatLayout({
        threadPaneWidth: 500,
        profilePaneWidth: 100,
        showThreadPane: true,
        showProfilePane: false,
        autoCollapseProfileOnNarrow: true,
    });
    assert.equal(sanitized.threadPaneWidth, 440);
    assert.equal(sanitized.profilePaneWidth, 240);
    assert.equal(sanitized.showThreadPane, true);
    assert.equal(sanitized.showProfilePane, false);
    assert.equal(sanitized.autoCollapseProfileOnNarrow, true);
});

// 2. 自動返信マッチング・正規化・静穏時間・変数置換
const sampleRules: LineAutoReplyRule[] = [
    {
        id: 'r-pricing',
        name: '料金案内',
        description: '',
        isActive: true,
        matchType: 'contains',
        keywords: ['料金', 'いくら', 'PLAN'],
        excludeKeywords: ['領収書'],
        replyText: '{{name}} 様、料金のご案内です。{{trial_url}}',
        priority: 70,
        cooldownMinutes: 60,
        hitCount: 0,
        createdAt: '2026-12-25T00:00:00Z',
        updatedAt: '2026-12-25T00:00:00Z',
    },
    {
        id: 'r-high-priority',
        name: 'キャンセル受付',
        description: '',
        isActive: true,
        matchType: 'contains',
        keywords: ['キャンセル'],
        excludeKeywords: [],
        replyText: '{{name}} 様、キャンセルを確認しました。',
        priority: 95,
        cooldownMinutes: 60,
        hitCount: 0,
        createdAt: '2026-12-25T00:00:00Z',
        updatedAt: '2026-12-25T00:00:00Z',
    },
    {
        id: 'r-exact',
        name: 'あいさつ完全一致',
        description: '',
        isActive: true,
        matchType: 'exact',
        keywords: ['こんにちは'],
        excludeKeywords: [],
        replyText: 'こんにちは！',
        priority: 80,
        cooldownMinutes: 60,
        hitCount: 0,
        createdAt: '2026-12-25T00:00:00Z',
        updatedAt: '2026-12-25T00:00:00Z',
    },
    {
        id: 'r-regex-bad',
        name: '不正正規表現耐性',
        description: '',
        isActive: true,
        matchType: 'regex',
        keywords: ['[invalid', '^体験(予約|相談)'],
        excludeKeywords: [],
        replyText: '体験のご案内',
        priority: 60,
        cooldownMinutes: 60,
        hitCount: 0,
        createdAt: '2026-12-25T00:00:00Z',
        updatedAt: '2026-12-25T00:00:00Z',
    },
    {
        id: 'r-disabled',
        name: '無効ルール',
        description: '',
        isActive: false,
        matchType: 'contains',
        keywords: ['秘密'],
        excludeKeywords: [],
        replyText: '返さない',
        priority: 100,
        cooldownMinutes: 60,
        hitCount: 0,
        createdAt: '2026-12-25T00:00:00Z',
        updatedAt: '2026-12-25T00:00:00Z',
    },
];

runTest('normalizeAutoReplyText applies NFKC and lowercase', () => {
    assert.equal(normalizeAutoReplyText('　ＰＬＡＮ　料金 '), 'plan 料金');
});

runTest('matchAutoReplyRule honors priority, excludeKeywords, matchTypes, and invalid regex', () => {
    // 優先度
    const cancelMatch = matchAutoReplyRule('料金確認ですがキャンセルしたい', sampleRules);
    assert.equal(cancelMatch.matched, true);
    assert.equal(cancelMatch.rule?.id, 'r-high-priority');

    // 除外キーワード
    const excludedMatch = matchAutoReplyRule('料金の領収書がほしいです', sampleRules);
    assert.equal(excludedMatch.matched, false);

    // 全角英字正規化 + 部分一致
    const normMatch = matchAutoReplyRule('Ｐｌａｎを教えて', sampleRules);
    assert.equal(normMatch.matched, true);
    assert.equal(normMatch.rule?.id, 'r-pricing');

    // 完全一致
    assert.equal(matchAutoReplyRule('こんにちは', sampleRules).rule?.id, 'r-exact');
    assert.equal(matchAutoReplyRule('こんにちは、相談です', sampleRules).matched, false);

    // 不正正規表現を無視し有効正規表現で一致
    const regexMatch = matchAutoReplyRule('体験相談お願いします', sampleRules);
    assert.equal(regexMatch.matched, true);
    assert.equal(regexMatch.rule?.id, 'r-regex-bad');

    // 無効ルールは一致しない
    assert.equal(matchAutoReplyRule('秘密の言葉', sampleRules).matched, false);
});

runTest('isWithinQuietHoursJst supports overnight and daytime windows', () => {
    const overnight = {
        enabled: true,
        autoDraftOnInbound: true,
        defaultCooldownMinutes: 60,
        quietHoursEnabled: true,
        quietHoursStart: '22:00',
        quietHoursEnd: '08:00',
    };
    // 23:30 JST = 14:30 UTC
    assert.equal(isWithinQuietHoursJst(overnight, new Date('2026-12-25T14:30:00Z')), true);
    // 07:15 JST = 22:15 UTC (前日)
    assert.equal(isWithinQuietHoursJst(overnight, new Date('2026-12-24T22:15:00Z')), true);
    // 10:00 JST = 01:00 UTC
    assert.equal(isWithinQuietHoursJst(overnight, new Date('2026-12-25T01:00:00Z')), false);

    const daytime = {
        ...overnight,
        quietHoursStart: '12:00',
        quietHoursEnd: '14:00',
    };
    // 12:30 JST = 03:30 UTC
    assert.equal(isWithinQuietHoursJst(daytime, new Date('2026-12-25T03:30:00Z')), true);
    // 15:00 JST = 06:00 UTC
    assert.equal(isWithinQuietHoursJst(daytime, new Date('2026-12-25T06:00:00Z')), false);
});

runTest('renderAutoReplyMessage replaces variables cleanly', () => {
    const out = renderAutoReplyMessage('{{name}} 様 / ｛trial_url｝', {
        name: 'テスト太郎',
        trialUrl: 'https://manager.swim-partners.com/trial',
    });
    assert.equal(out, 'テスト太郎 様 / https://manager.swim-partners.com/trial');
});

runTest('buildPresetAutoReplyRules creates disabled presets safely', () => {
    const presets = buildPresetAutoReplyRules();
    assert.equal(presets.length, 4);
    for (const preset of presets) {
        assert.equal(preset.isActive, false);
        assert.ok(preset.keywords.length > 0);
        assert.ok(preset.replyText.length > 20);
    }
});

// 3. 安全境界の静的検証
runTest('webhook calls auto-reply strictly inside official bot guard', () => {
    const routePath = path.resolve(process.cwd(), 'src/app/api/webhooks/line/route.ts');
    const content = fs.readFileSync(routePath, 'utf8');
    const callIdx = content.indexOf('processOfficialLineKeywordAutoReply');
    assert.ok(callIdx > 0, 'processOfficialLineKeywordAutoReply call should exist');
    const guardSlice = content.slice(Math.max(0, callIdx - 800), callIdx);
    assert.ok(
        guardSlice.includes("isOfficialBot && lineUserId && direction === 'customer_to_coach'"),
        'Auto-reply must be guarded by isOfficialBot && customer_to_coach'
    );
});

runTest('auto-reply history uses valid message_type CHECK constraint value and 0035 test target', () => {
    const servicePath = path.resolve(process.cwd(), 'src/lib/line-auto-reply-service.ts');
    const serviceContent = fs.readFileSync(servicePath, 'utf8');
    assert.ok(serviceContent.includes("messageType: 'text'"));
    assert.ok(!serviceContent.includes("messageType: 'auto_reply'"));

    const actionPath = path.resolve(process.cwd(), 'src/actions/line-auto-reply.ts');
    const actionContent = fs.readFileSync(actionPath, 'utf8');
    assert.ok(actionContent.includes("TEST_TARO_STUDENT_NUMBER = '0035'"));
    assert.ok(actionContent.includes("U0e5a7654874369ca5e38deb47fd783aa"));
});

// 4. Gemini Interactions API & 最新モデル検証
runTest('extractInteractionsOutputText excludes thought steps and joins model_output text', () => {
    const extracted = extractInteractionsOutputText({
        steps: [
            {
                type: 'thought',
                summary: '内部思考テキスト（除外対象）',
                content: [{ type: 'text', text: 'SHOULD_NOT_APPEAR' }],
            },
            {
                type: 'model_output',
                content: [
                    { type: 'text', text: 'こんにちは！' },
                    { type: 'text', text: '体験レッスンのご案内です。' },
                ],
            },
        ],
    });
    assert.equal(extracted, 'こんにちは！体験レッスンのご案内です。');

    // output_text フォールバック
    assert.equal(extractInteractionsOutputText({ output_text: 'フォールバック文' }), 'フォールバック文');
    assert.equal(extractInteractionsOutputText(null), '');
});

runTest('line-auto-reply-ai uses latest models and Interactions API securely', () => {
    assert.equal(CANDIDATE_MODELS[0], 'gemini-helium');
    assert.deepEqual([...CANDIDATE_MODELS], [
        'gemini-helium',
        'gemini-4-hydrogen',
        'gemini-3.5-flash-lite',
    ]);

    const aiPath = path.resolve(process.cwd(), 'src/lib/line-auto-reply-ai.ts');
    const aiContent = fs.readFileSync(aiPath, 'utf8');
    assert.ok(aiContent.includes('https://generativelanguage.googleapis.com/v1/interactions'));
    assert.ok(aiContent.includes("'Api-Revision': GEMINI_API_REVISION"));
    assert.ok(aiContent.includes('2026-05-20'));
    assert.ok(aiContent.includes("'x-goog-api-key': apiKey"));
    assert.ok(aiContent.includes('store: false'));
    assert.ok(!aiContent.includes('?key='));
    assert.ok(!aiContent.includes('gemini-2.5-'));
    assert.ok(!aiContent.includes('gemini-2.0-'));
    assert.ok(!aiContent.includes('gemini-1.5-'));
});

// 5. 受信時の返信下書き事前自動作成（自動送信なし）の安全検証
runTest('default settings enable pre-drafting while keeping auto-send disabled', () => {
    assert.equal(DEFAULT_AUTO_REPLY_SETTINGS.autoDraftOnInbound, true);
    assert.equal(DEFAULT_AUTO_REPLY_SETTINGS.enabled, false);
});

runTest('webhook schedules preGenerateOfficialLineReplyDraft via after() only for official bot', () => {
    const routePath = path.resolve(process.cwd(), 'src/app/api/webhooks/line/route.ts');
    const content = fs.readFileSync(routePath, 'utf8');
    const callIdx = content.indexOf('preGenerateOfficialLineReplyDraft');
    assert.ok(callIdx > 0, 'preGenerateOfficialLineReplyDraft call should exist');
    const guardSlice = content.slice(Math.max(0, callIdx - 2200), callIdx);
    assert.ok(
        guardSlice.includes("isOfficialBot && lineUserId && direction === 'customer_to_coach'"),
        'pre-drafting must be guarded by isOfficialBot && customer_to_coach'
    );
    assert.ok(guardSlice.includes('if (!wasAutoReplySent)'), 'should skip pre-draft when keyword auto-reply already sent');
    assert.ok(guardSlice.includes('after(async () =>'), 'should run inside Next.js after()');
});

runTest('preGenerateOfficialLineReplyDraft never calls pushMessage or replyMessage', () => {
    const servicePath = path.resolve(process.cwd(), 'src/lib/line-auto-reply-service.ts');
    const content = fs.readFileSync(servicePath, 'utf8');
    const fnStart = content.indexOf('export async function preGenerateOfficialLineReplyDraft');
    assert.ok(fnStart > 0);
    const fnBody = content.slice(fnStart);
    assert.ok(!fnBody.includes('pushMessage'), 'pre-draft function must never call pushMessage');
    assert.ok(!fnBody.includes('replyMessage'), 'pre-draft function must never call replyMessage');
    assert.ok(!fnBody.includes('new LineService'), 'pre-draft function must never instantiate LineService');
});

runTest('sendDirectLineChatMessage clears saved reply draft after successful reply', () => {
    const chatServicePath = path.resolve(process.cwd(), 'src/lib/line-chat-service.ts');
    const content = fs.readFileSync(chatServicePath, 'utf8');
    assert.ok(content.includes('clearSavedReplyDraft(cleanLineId)'));
});

// 6. Google Chat通知併記 & 署名付き承認ボタン検証
runTest('reply draft approval token verifies valid, rejects tampered and expired tokens', () => {
    process.env.LINE_REPLY_DRAFT_TOKEN_SECRET = 'test-secret-for-unit-tests-only';
    const token = signLineReplyDraftApprovalToken({
        lineUserId: 'U0e5a7654874369ca5e38deb47fd783aa',
        draftId: 'draft-1234',
        ttlSeconds: 3600,
    });
    const ok = verifyLineReplyDraftApprovalToken(token);
    assert.equal(ok.valid, true);
    if (ok.valid) {
        assert.equal(ok.lineUserId, 'U0e5a7654874369ca5e38deb47fd783aa');
        assert.equal(ok.draftId, 'draft-1234');
    }

    // 署名改ざん
    const tampered = `${token.slice(0, -1)}${token.endsWith('a') ? 'b' : 'a'}`;
    assert.equal(verifyLineReplyDraftApprovalToken(tampered).valid, false);

    // 期限切れ
    const expiredPayload = Buffer.from(
        JSON.stringify({ v: 1, uid: 'U0e5a7654874369ca5e38deb47fd783aa', did: 'draft-1234', exp: 1 }),
        'utf8'
    ).toString('base64url');
    assert.equal(verifyLineReplyDraftApprovalToken(`${expiredPayload}.invalid`).valid, false);
});

runTest('buildOfficialLineInquiryGChatCard escapes HTML and shows 3 buttons when draft exists', () => {
    const sampleDraft: SavedLineReplyDraft = {
        draftId: 'draft-abc',
        lineUserId: 'U0e5a7654874369ca5e38deb47fd783aa',
        customerName: 'テスト太郎',
        draftText: 'こんにちは <script>alert(1)</script>\nご相談ありがとうございます！',
        summary: '丁寧な一次返信案',
        triggerMessageText: '料金を<b>知りたい</b>',
        wasAiGenerated: true,
        createdAt: '2026-12-25T09:00:00Z',
        updatedAt: '2026-12-25T09:00:00Z',
        status: 'ready',
    };

    const cards = buildOfficialLineInquiryGChatCard({
        customerName: 'テスト太郎',
        lineUserId: 'U0e5a7654874369ca5e38deb47fd783aa',
        messageText: '料金を<b>知りたい</b>',
        chatUrl: 'https://manager.swim-partners.com/line-chat?channel=official',
        draft: sampleDraft,
        approveUrl: 'https://manager.swim-partners.com/api/line/reply-draft/approve?t=ok',
        dismissUrl: 'https://manager.swim-partners.com/api/line/reply-draft/approve?t=ok&mode=dismiss',
    });

    const json = JSON.stringify(cards);
    assert.ok(json.includes('&lt;script&gt;'));
    assert.ok(!json.includes('<script>'));
    assert.ok(json.includes('✅ 承認してLINE送信'));
    assert.ok(json.includes('💬 チャットで編集・返信'));
    assert.ok(json.includes('🗑️ 下書きを破棄'));

    // 下書き無し時のボタン構成
    const noDraftCards = buildOfficialLineInquiryGChatCard({
        customerName: 'テスト太郎',
        lineUserId: 'U0e5a7654874369ca5e38deb47fd783aa',
        messageText: 'こんにちは',
        chatUrl: 'https://manager.swim-partners.com/line-chat?channel=official',
    });
    const noDraftJson = JSON.stringify(noDraftCards);
    assert.ok(!noDraftJson.includes('✅ 承認してLINE送信'));
    assert.ok(noDraftJson.includes('💬 専用LINEチャットを開く'));
});

runTest('approval route never sends LINE message inside GET handler (POST only)', () => {
    const approveRoutePath = path.resolve(
        process.cwd(),
        'src/app/api/line/reply-draft/approve/route.ts'
    );
    const content = fs.readFileSync(approveRoutePath, 'utf8');
    const getStart = content.indexOf('export async function GET');
    const postStart = content.indexOf('export async function POST');
    assert.ok(getStart >= 0 && postStart > getStart);

    const getBody = content.slice(getStart, postStart);
    const postBody = content.slice(postStart);
    assert.ok(!getBody.includes('sendDirectLineChatMessage'), 'GET must never send LINE messages');
    assert.ok(!getBody.includes('pushMessage'), 'GET must never call pushMessage');
    assert.ok(postBody.includes('sendDirectLineChatMessage'), 'POST should send LINE message');
});

console.log('\n🎉 All LINE auto-reply & pane layout unit tests passed!');
