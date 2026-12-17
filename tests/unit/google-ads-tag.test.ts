import assert from 'node:assert/strict';
import {
    buildGoogleAdsSendTo,
    buildGtagInitScript,
    fireGoogleAdsLineConversion,
    isLineRegistrationHref,
    resolveGoogleAdsId,
    resolveGoogleAdsLineLabel,
} from '../../src/lib/google-ads-tag';

function runTests() {
    // 1. resolveGoogleAdsId の検証
    assert.equal(
        resolveGoogleAdsId({ NEXT_PUBLIC_GOOGLE_ADS_ID: 'AW-1234567890' }),
        'AW-1234567890'
    );
    assert.equal(
        resolveGoogleAdsId({ NEXT_PUBLIC_GOOGLE_ADS_ID: '  AW-9876543210  ' }),
        'AW-9876543210'
    );
    assert.equal(resolveGoogleAdsId({}), null);
    assert.equal(
        resolveGoogleAdsId({ NEXT_PUBLIC_GOOGLE_ADS_ID: '' }),
        null
    );
    assert.equal(
        resolveGoogleAdsId({ NEXT_PUBLIC_GOOGLE_ADS_ID: 'G-JQVL8T3X7W' }),
        null
    );
    assert.equal(
        resolveGoogleAdsId({ NEXT_PUBLIC_GOOGLE_ADS_ID: 'AW-123;alert(1)' }),
        null
    );

    // 2. resolveGoogleAdsLineLabel の検証
    assert.equal(
        resolveGoogleAdsLineLabel({
            NEXT_PUBLIC_GOOGLE_ADS_LINE_LABEL: 'AbCd_Ef-123',
        }),
        'AbCd_Ef-123'
    );
    assert.equal(
        resolveGoogleAdsLineLabel({
            NEXT_PUBLIC_GOOGLE_ADS_LINE_LABEL: '  XyZ_99  ',
        }),
        'XyZ_99'
    );
    assert.equal(resolveGoogleAdsLineLabel({}), null);
    assert.equal(
        resolveGoogleAdsLineLabel({ NEXT_PUBLIC_GOOGLE_ADS_LINE_LABEL: '   ' }),
        null
    );
    assert.equal(
        resolveGoogleAdsLineLabel({
            NEXT_PUBLIC_GOOGLE_ADS_LINE_LABEL: 'bad/label',
        }),
        null
    );
    assert.equal(
        resolveGoogleAdsLineLabel({
            NEXT_PUBLIC_GOOGLE_ADS_LINE_LABEL: 'bad label',
        }),
        null
    );
    assert.equal(
        resolveGoogleAdsLineLabel({
            NEXT_PUBLIC_GOOGLE_ADS_LINE_LABEL: 'bad"quote',
        }),
        null
    );

    // 3. buildGoogleAdsSendTo の検証
    assert.equal(
        buildGoogleAdsSendTo('AW-1234567890', 'AbCd_Ef-123'),
        'AW-1234567890/AbCd_Ef-123'
    );
    assert.equal(buildGoogleAdsSendTo('AW-1234567890', null), null);
    assert.equal(buildGoogleAdsSendTo(null, 'AbCd_Ef-123'), null);
    assert.equal(buildGoogleAdsSendTo(null, null), null);
    assert.equal(buildGoogleAdsSendTo('G-JQVL8T3X7W', 'AbCd_Ef-123'), null);

    // 4. buildGtagInitScript の検証
    // 4-1. GA4 のみ（AW-ID 未設定時は従来どおり GA4 のみ）
    const gaOnlyScript = buildGtagInitScript('G-JQVL8T3X7W', null);
    assert.ok(gaOnlyScript.includes(`window.gtag('config', "G-JQVL8T3X7W");`));
    assert.ok(!gaOnlyScript.includes('AW-'));
    assert.ok(!gaOnlyScript.includes('__spGoogleAdsConfigured'));

    // 4-2. GA4 + Google 広告の両方設定時
    const bothScript = buildGtagInitScript('G-JQVL8T3X7W', 'AW-1234567890');
    assert.ok(bothScript.includes(`window.gtag('config', "G-JQVL8T3X7W");`));
    assert.ok(bothScript.includes(`window.gtag('config', "AW-1234567890");`));
    assert.ok(bothScript.includes('__spGa4Configured'));
    assert.ok(bothScript.includes('__spGoogleAdsConfigured'));

    // 4-3. Google 広告のみ設定時（GA4 未設定）
    const adsOnlyScript = buildGtagInitScript(null, 'AW-1234567890');
    assert.ok(adsOnlyScript.includes("window.gtag('js', new Date());"));
    assert.ok(adsOnlyScript.includes(`window.gtag('config', "AW-1234567890");`));
    assert.ok(!adsOnlyScript.includes('G-JQVL8T3X7W'));

    // 5. isLineRegistrationHref の検証
    const validLineHrefs = [
        'https://lin.ee/qBxQj0v',
        'https://lin.ee/Va5wa9s',
        'https://lin.ee/j8yROYE',
        'https://sub.lin.ee/abc',
        '/go/line?type=apply&pos=hero&page=/',
        '/go/line?type=inquiry&pos=footer',
        'https://swim-partners.com/go/line?type=cases',
        'https://www.swim-partners.com/go/line?type=apply',
    ];
    for (const href of validLineHrefs) {
        assert.equal(isLineRegistrationHref(href), true, `Expected true for ${href}`);
    }

    const invalidLineHrefs = [
        '/trial',
        '/course-price',
        'https://www.instagram.com/swim_partners/',
        'https://example.com/?redirect=https://lin.ee/qBxQj0v',
        '/go/line-other',
        '#faq',
        'mailto:info@swim-partners.com',
        'tel:0312345678',
        'javascript:void(0)',
        '',
        null,
        undefined,
    ];
    for (const href of invalidLineHrefs) {
        assert.equal(isLineRegistrationHref(href), false, `Expected false for ${String(href)}`);
    }

    // 6. fireGoogleAdsLineConversion の検証
    const capturedCalls: unknown[][] = [];
    const mockGtag = (...args: unknown[]) => {
        capturedCalls.push(args);
    };

    const fired = fireGoogleAdsLineConversion(mockGtag, 'AW-1234567890/AbCd_Ef-123');
    assert.equal(fired, true);
    assert.equal(capturedCalls.length, 1);
    assert.deepEqual(capturedCalls[0], [
        'event',
        'conversion',
        { send_to: 'AW-1234567890/AbCd_Ef-123' },
    ]);

    // 未設定・不正値・gtag未定義時は送信しない
    assert.equal(fireGoogleAdsLineConversion(mockGtag, null), false);
    assert.equal(fireGoogleAdsLineConversion(mockGtag, ''), false);
    assert.equal(fireGoogleAdsLineConversion(mockGtag, 'AW-1234567890/'), false);
    assert.equal(fireGoogleAdsLineConversion(mockGtag, 'G-JQVL8T3X7W/AbCd'), false);
    assert.equal(fireGoogleAdsLineConversion(undefined, 'AW-1234567890/AbCd_Ef-123'), false);
    assert.equal(capturedCalls.length, 1);

    console.log('ALL google-ads-tag unit tests passed.');
}

runTests();
