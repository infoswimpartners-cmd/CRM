import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    containsConcretePoolName,
    containsFalseVideoClaims,
} from '../../src/lib/area-seo-audit';
import {
    SHINAGAWA_CAMPAIGN_ID,
    SHINAGAWA_LINE_BROADCAST_PATTERNS,
    SHINAGAWA_LINE_BROADCAST_PRESET,
    buildShinagawaLineBroadcastTrialUrl,
} from '../../src/lib/campaigns/shinagawa-campaign';
import {
    TEST_TARO_LINE_USER_ID,
    TEST_TARO_STUDENT_NAME,
    TEST_TARO_STUDENT_NUMBER,
    assertTestPreviewSecurityGuard,
    matchesMarketingTargetAreas,
    renderLineMessage,
    resolveMarketingArea,
} from '../../src/lib/line-marketing-service';

function runTests() {
    // 1. 顧客保護・物理セキュリティガード検証（テスト太郎 0035 のみ許可）
    assert.doesNotThrow(() => {
        assertTestPreviewSecurityGuard({
            deliveryType: 'test_preview',
            isTestPreview: true,
            lineUserId: TEST_TARO_LINE_USER_ID,
            studentNumber: TEST_TARO_STUDENT_NUMBER,
            studentName: TEST_TARO_STUDENT_NAME,
        });
    }, '会員番号0035・テスト太郎のテスト送信は許可されること');

    const illegalNumbers = ['0001', '0034', '0036', ''];
    for (const num of illegalNumbers) {
        assert.throws(
            () =>
                assertTestPreviewSecurityGuard({
                    deliveryType: 'test_preview',
                    isTestPreview: true,
                    lineUserId: TEST_TARO_LINE_USER_ID,
                    studentNumber: num,
                }),
            /SECURITY VIOLATION/,
            `不正な会員番号 "${num}" は物理的に遮断されること`
        );
    }

    assert.throws(
        () =>
            assertTestPreviewSecurityGuard({
                deliveryType: 'test_preview',
                isTestPreview: true,
                lineUserId: 'U_INVALID_USER_ID',
                studentNumber: TEST_TARO_STUDENT_NUMBER,
            }),
        /SECURITY VIOLATION/,
        '不正な LINE User ID は物理的に遮断されること'
    );

    // 2. 「港区・品川区」クイックテンプレートの展開・品質・コンプライアンス検証
    const broadcastTrialUrl = buildShinagawaLineBroadcastTrialUrl('https://member.swim-partners.com');
    const renderedPreset = renderLineMessage(SHINAGAWA_LINE_BROADCAST_PRESET.body, {
        name: TEST_TARO_STUDENT_NAME,
        student_number: TEST_TARO_STUDENT_NUMBER,
        area: '東京都 (品川区)',
        trial_url: broadcastTrialUrl,
    });

    assert.ok(renderedPreset.includes(`${TEST_TARO_STUDENT_NAME} 様`), '宛名に「テスト太郎 様」が含まれること');
    assert.ok(!renderedPreset.includes('{{') && !renderedPreset.includes('}}'), '未置換のプレースホルダが残らないこと');
    assert.ok(renderedPreset.includes('area=shinagawa'), 'URL に area=shinagawa が含まれること');
    assert.ok(renderedPreset.includes('utm_source=line'), 'URL に utm_source=line が含まれること');
    assert.ok(renderedPreset.includes('utm_medium=broadcast'), 'URL に utm_medium=broadcast が含まれること');
    assert.ok(
        renderedPreset.includes(`utm_campaign=${SHINAGAWA_CAMPAIGN_ID}`),
        `URL に utm_campaign=${SHINAGAWA_CAMPAIGN_ID} が含まれること`
    );
    assert.ok(renderedPreset.includes('屋内温水プール'), '屋内温水プールの訴求が含まれること');
    assert.ok(renderedPreset.includes('入会金0円'), '入会金0円の訴求が含まれること');
    assert.ok(renderedPreset.includes('交通費0円'), '交通費0円の訴求が含まれること');
    assert.ok(renderedPreset.includes('6,000円'), '体験料金 6,000円が含まれること');
    assert.deepEqual(containsConcretePoolName(renderedPreset), [], '具体プール施設名が含まれないこと');
    assert.deepEqual(containsFalseVideoClaims(renderedPreset), [], '虚偽の動画訴求が含まれないこと');
    assert.ok(renderedPreset.length > 0 && renderedPreset.length <= 5000, 'LINE送信上限 5,000文字以内であること');

    // 3. 3パターン配信文面（SHINAGAWA_LINE_BROADCAST_PATTERNS）の一括検証
    const patternEntries = Object.values(SHINAGAWA_LINE_BROADCAST_PATTERNS);
    assert.equal(patternEntries.length, 3, '配信パターンが3種類定義されていること');

    for (const pattern of patternEntries) {
        const rendered = renderLineMessage(pattern.body, {
            name: TEST_TARO_STUDENT_NAME,
            trial_url: broadcastTrialUrl,
        });
        assert.ok(rendered.includes(`${TEST_TARO_STUDENT_NAME} 様`), `${pattern.key}: テスト太郎の宛名が含まれること`);
        assert.ok(!rendered.includes('{{') && !rendered.includes('}}'), `${pattern.key}: 未置換変数が残らないこと`);
        assert.ok(rendered.includes(broadcastTrialUrl), `${pattern.key}: 品川UTM付き体験URLが含まれること`);
        assert.deepEqual(containsConcretePoolName(rendered), [], `${pattern.key}: 具体プール施設名ゼロであること`);
        assert.deepEqual(containsFalseVideoClaims(rendered), [], `${pattern.key}: 虚偽動画訴求ゼロであること`);
        assert.ok(rendered.length > 0 && rendered.length <= 5000, `${pattern.key}: 5,000文字以内であること`);
    }

    const referralRendered = renderLineMessage(SHINAGAWA_LINE_BROADCAST_PATTERNS.referral_campaign.body, {
        name: TEST_TARO_STUDENT_NAME,
        trial_url: broadcastTrialUrl,
    });
    assert.ok(referralRendered.includes('3,500円'), '紹介キャンペーン文面に特別優待 3,500円が含まれること');

    // 4. 品川エリア判定＆「港区・品川区」セグメント抽出検証
    const shinagawaLocations = [
        '日野学園温水プール',
        '大崎駅',
        '五反田駅',
        '大井町駅',
        '武蔵小山',
        '戸越銀座',
        '荏原文化センター',
        '中延',
        '旗の台',
        '新馬場',
        '西大井',
        'ワールドシティータワーズ',
    ];

    for (const loc of shinagawaLocations) {
        const areaInfo = resolveMarketingArea(loc);
        assert.equal(
            areaInfo.subAreaName,
            '品川区',
            `拠点 "${loc}" が品川区として解決されること（実際: ${areaInfo.displayArea}）`
        );
        assert.equal(
            matchesMarketingTargetAreas(areaInfo, loc, ['港区・品川区']),
            true,
            `拠点 "${loc}" が「港区・品川区」フィルタに一致すること`
        );
    }

    const minatoLocations = ['田町駅', '三田中学校', '白金高輪'];
    for (const loc of minatoLocations) {
        const areaInfo = resolveMarketingArea(loc);
        assert.equal(areaInfo.subAreaName, '港区', `拠点 "${loc}" が港区として解決されること`);
        assert.equal(
            matchesMarketingTargetAreas(areaInfo, loc, ['港区・品川区']),
            true,
            `港区拠点 "${loc}" が「港区・品川区」フィルタに一致すること`
        );
    }

    const nonMatchingLocations = [
        '渋谷区 ひがし健康プラザ',
        '目黒区民センター',
        '横浜国際プール',
        '船橋アリーナ',
        '世田谷区立総合運動場',
    ];
    for (const loc of nonMatchingLocations) {
        const areaInfo = resolveMarketingArea(loc);
        assert.equal(
            matchesMarketingTargetAreas(areaInfo, loc, ['港区・品川区']),
            false,
            `他エリア拠点 "${loc}" が「港区・品川区」フィルタに誤一致しないこと`
        );
    }

    // 5. 配信対象フィルタ・除外ロジックの検証（テスト太郎 0035 ＋ 架空ダミーデータのみ）
    const mockStudents = [
        {
            id: 'dummy-taro-0035',
            studentNumber: TEST_TARO_STUDENT_NUMBER,
            fullName: TEST_TARO_STUDENT_NAME,
            hasLine: true,
            lineUserId: TEST_TARO_LINE_USER_ID,
            loc: '大崎駅',
        },
        {
            id: 'dummy-no-line',
            studentNumber: 'DUMMY-A',
            fullName: '架空未連携',
            hasLine: false,
            lineUserId: null,
            loc: '大崎駅',
        },
        {
            id: 'dummy-excluded',
            studentNumber: 'DUMMY-B',
            fullName: '架空除外対象',
            hasLine: true,
            lineUserId: 'U_DUMMY_EXCLUDED',
            loc: '大井町駅',
        },
        {
            id: 'dummy-other-area',
            studentNumber: 'DUMMY-C',
            fullName: '架空他エリア',
            hasLine: true,
            lineUserId: 'U_DUMMY_OTHER_AREA',
            loc: '船橋アリーナ',
        },
    ];

    const excludedStudentIds = new Set(['dummy-excluded']);
    const deliveryTargets = mockStudents.filter((student) => {
        if (!student.hasLine || !student.lineUserId) return false;
        if (excludedStudentIds.has(student.id)) return false;
        const areaInfo = resolveMarketingArea(student.loc);
        return matchesMarketingTargetAreas(areaInfo, student.loc, ['港区・品川区']);
    });

    assert.equal(deliveryTargets.length, 1, 'LINE連携済み・未除外・港区品川区一致の1件のみ残ること');
    assert.equal(deliveryTargets[0].studentNumber, TEST_TARO_STUDENT_NUMBER, '抽出対象が会員番号0035であること');

    // 6. 管理画面コンポーネントとのプリセット整合検証
    const broadcastTabPath = path.resolve(
        __dirname,
        '../../src/app/(dashboard)/admin/line-marketing/components/SegmentBroadcastTab.tsx'
    );
    const filterAccordionPath = path.resolve(
        __dirname,
        '../../src/app/(dashboard)/admin/line-marketing/components/SegmentFilterAccordion.tsx'
    );
    const broadcastTabSrc = fs.readFileSync(broadcastTabPath, 'utf-8');
    const filterAccordionSrc = fs.readFileSync(filterAccordionPath, 'utf-8');

    assert.ok(
        broadcastTabSrc.includes('SHINAGAWA_LINE_BROADCAST_PRESET'),
        'SegmentBroadcastTab.tsx が SHINAGAWA_LINE_BROADCAST_PRESET を参照していること'
    );
    assert.ok(
        broadcastTabSrc.includes('buildShinagawaLineBroadcastTrialUrl'),
        'SegmentBroadcastTab.tsx がテスト送信時に buildShinagawaLineBroadcastTrialUrl を利用していること'
    );
    assert.ok(
        filterAccordionSrc.includes('SHINAGAWA_LINE_BROADCAST_PRESET'),
        'SegmentFilterAccordion.tsx が SHINAGAWA_LINE_BROADCAST_PRESET を参照していること'
    );

    console.log('✅ shinagawa-line-broadcast.test.ts: すべてのテストがパスしました');
}

runTests();
