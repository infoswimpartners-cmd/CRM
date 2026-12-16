import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SP_ATTRIBUTION_COOKIE_NAME,
  buildGA4AttributionEventParams,
  buildGA4PageLocation,
  deserializeAttributionCookie,
  extractAttributionFromCookieMap,
  extractAttributionFromSearchParams,
  mergeAttribution,
  parseCookieHeader,
  parseGaClientId,
  parseGaSessionId,
  sanitizeLandingPage,
  serializeAttributionCookie,
} from '../../src/lib/ga4-attribution';
import { sendGA4ConversionEvent } from '../../src/lib/ga4-measurement-protocol';

async function runTests() {
  const originalFetch = globalThis.fetch;
  const originalMeasurementId = process.env.GA4_MEASUREMENT_ID;
  const originalApiSecret = process.env.GA4_API_SECRET;
  const originalDebugMode = process.env.GA4_DEBUG_MODE;

  try {
    // 1. _ga Cookie / 直接指定の client_id パース検証
    assert.equal(parseGaClientId('GA1.1.1234567890.1700000000'), '1234567890.1700000000');
    assert.equal(parseGaClientId('GA1.2.987654321.1700001234'), '987654321.1700001234');
    assert.equal(parseGaClientId('1234567890.1700000000'), '1234567890.1700000000');
    assert.equal(parseGaClientId('user@example.com'), undefined, 'メールアドレスは client_id として拒否');
    assert.equal(parseGaClientId('   '), undefined);

    // 2. _ga_<CONTAINER_ID> Cookie (GS1 / GS2) の session_id パース検証
    assert.equal(parseGaSessionId('GS1.1.1733300000.1.1.1733300100.0.0.0'), '1733300000');
    assert.equal(parseGaSessionId('GS2.1.s1733300000$o1$g1$t1733300100$j0$l0$h0'), '1733300000');
    assert.equal(parseGaSessionId('1733300000'), '1733300000');
    assert.equal(parseGaSessionId('invalid-session'), undefined);

    // 3. Cookie ヘッダからの _ga / _ga_<ID> / sp_ga_attribution 統合抽出
    {
      const savedCookie = serializeAttributionCookie({
        gaClientId: '111111.222222',
        utmSource: 'google',
        utmMedium: 'cpc',
        utmCampaign: 'kids_swim_2026',
        utmTerm: '水泳 個人レッスン',
        utmContent: 'hero_cta',
        landingPage: '/lp/kids?utm_source=google&email=secret@example.com',
      });
      const decoded = deserializeAttributionCookie(savedCookie);
      assert.equal(decoded.utmSource, 'google');
      assert.equal(decoded.utmMedium, 'cpc');
      assert.equal(decoded.utmCampaign, 'kids_swim_2026');
      assert.ok(!decoded.landingPage?.includes('email='), 'Cookieシリアライズ時にPIIクエリが除外されること');

      const cookieHeader = `_ga=GA1.1.999999.1733300000; _ga_TEST1234=GS2.1.s1733300555$o1$g1; ${SP_ATTRIBUTION_COOKIE_NAME}=${encodeURIComponent(savedCookie)}`;
      const extracted = extractAttributionFromCookieMap(parseCookieHeader(cookieHeader), 'G-TEST1234');
      assert.equal(extracted.gaClientId, '999999.1733300000', '実ブラウザ _ga Cookie を優先すること');
      assert.equal(extracted.gaSessionId, '1733300555', '_ga_<ID> から session_id を抽出すること');
      assert.equal(extracted.utmSource, 'google', '保存済み UTM を補完すること');
      assert.equal(extracted.utmMedium, 'cpc');
      assert.equal(extracted.utmCampaign, 'kids_swim_2026');
    }

    // 4. ランディングページの PII クエリ除外検証
    {
      const dirtyUrl =
        'https://swim-partners.com/lp/tokyo?utm_source=google&utm_medium=organic&email=test@example.com&phone=09012345678&name=山田太郎&referrer=紹介者&userId=U123456';
      const cleaned = sanitizeLandingPage(dirtyUrl);
      assert.ok(cleaned?.includes('utm_source=google'));
      assert.ok(cleaned?.includes('utm_medium=organic'));
      assert.ok(!cleaned?.includes('email='));
      assert.ok(!cleaned?.includes('phone='));
      assert.ok(!cleaned?.includes('name='));
      assert.ok(!cleaned?.includes('referrer='));
      assert.ok(!cleaned?.includes('userId='));
    }

    // 5. URLSearchParams 抽出とマージ優先度検証
    {
      const sp = new URLSearchParams(
        'client_id=555555.1733300000&utm_source=instagram&utm_medium=paid_social&landing_page=/lp/adult'
      );
      const fromQuery = extractAttributionFromSearchParams(sp);
      const merged = mergeAttribution(fromQuery, {
        gaClientId: '111111.1700000000',
        gaSessionId: '1733300999',
        utmSource: 'google',
        utmCampaign: 'fallback_campaign',
      });
      assert.equal(merged.gaClientId, '555555.1733300000');
      assert.equal(merged.gaSessionId, '1733300999');
      assert.equal(merged.utmSource, 'instagram');
      assert.equal(merged.utmMedium, 'paid_social');
      assert.equal(merged.utmCampaign, 'fallback_campaign');
      assert.equal(merged.landingPage, '/lp/adult');
    }

    // 6. GA4 イベントパラメータ構築検証（UTMあり vs なし）
    {
      const withUtm = buildGA4AttributionEventParams({
        utmSource: 'google',
        utmMedium: 'cpc',
        utmCampaign: 'spring_trial',
        landingPage: '/lp/kids',
      });
      assert.equal(withUtm.landing_page, '/lp/kids');
      assert.equal(withUtm.source, 'google');
      assert.equal(withUtm.medium, 'cpc');
      assert.equal(withUtm.campaign, 'spring_trial');
      assert.equal(withUtm.utm_source, 'google');
      assert.equal(
        withUtm.page_location,
        'https://swim-partners.com/lp/kids?utm_source=google&utm_medium=cpc&utm_campaign=spring_trial'
      );

      const withoutUtm = buildGA4AttributionEventParams({
        landingPage: '/trial',
      });
      assert.equal(withoutUtm.landing_page, '/trial');
      assert.equal('source' in withoutUtm, false, 'UTM未設定時は GA4 の source を上書きしないこと');
      assert.equal('medium' in withoutUtm, false, 'UTM未設定時は GA4 の medium を上書きしないこと');
      assert.equal(buildGA4PageLocation({ landingPage: '/trial' }), 'https://swim-partners.com/trial');
    }

    // 7. sendGA4ConversionEvent の実送信ペイロード・PII除外・DebugView検証
    {
      process.env.GA4_MEASUREMENT_ID = 'G-TEST1234';
      process.env.GA4_API_SECRET = 'secret-test';
      delete process.env.GA4_DEBUG_MODE;

      type CapturedGA4Payload = {
        client_id: string;
        user_id?: string;
        events: Array<{ name: string; params: Record<string, string | number | boolean> }>;
      };
      const captured: { url: string; payload: CapturedGA4Payload | null } = {
        url: '',
        payload: null,
      };

      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        captured.url = String(input);
        captured.payload = JSON.parse(String(init?.body || '{}')) as CapturedGA4Payload;
        return new Response(JSON.stringify({ validationMessages: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof fetch;

      const attrParams = buildGA4AttributionEventParams({
        utmSource: 'google',
        utmMedium: 'cpc',
        utmCampaign: 'trial_lp',
        landingPage: '/lp/kids',
      });

      const res = await sendGA4ConversionEvent({
        eventName: 'reserve_complete',
        clientId: 'GA1.1.1234567890.1733300000',
        sessionId: 'GS2.1.s1733300555$o1$g1',
        userId: 'Utestlineuser001',
        debugMode: true,
        useDebugEndpoint: true,
        params: {
          reservation_id: 'lead-uuid-1',
          event_category: 'booking',
          event_label: 'trial_lesson',
          currency: 'JPY',
          value: 4500,
          booking_source: 'LINE/LIFF体験予約フォーム',
          lesson_area: '渋谷',
          // 誤って PII が渡されてもフィルタされること
          email: 'pii@example.com',
          phone: '090-1111-2222',
          name: '山田太郎',
          notes: '個人情報メモ',
          ...attrParams,
        },
      });

      assert.equal(res.success, true);
      assert.equal(res.clientId, '1234567890.1733300000');
      assert.equal(res.sessionId, '1733300555');
      assert.ok(captured.url.startsWith('https://www.google-analytics.com/debug/mp/collect?'));
      assert.ok(captured.payload, 'GA4ペイロードが送信されていること');
      const payload = captured.payload;
      assert.equal(payload.client_id, '1234567890.1733300000');
      assert.equal(payload.user_id, 'Utestlineuser001');
      assert.equal(payload.events[0].name, 'reserve_complete');
      assert.equal(payload.events[0].params.session_id, 1733300555);
      assert.equal(payload.events[0].params.debug_mode, 1);
      assert.equal(payload.events[0].params.source, 'google');
      assert.equal(payload.events[0].params.medium, 'cpc');
      assert.equal(payload.events[0].params.campaign, 'trial_lp');
      assert.equal(payload.events[0].params.landing_page, '/lp/kids');
      assert.equal(payload.events[0].params.booking_source, 'LINE/LIFF体験予約フォーム');
      assert.equal('email' in payload.events[0].params, false, 'email は GA4 に送信されないこと');
      assert.equal('phone' in payload.events[0].params, false, 'phone は GA4 に送信されないこと');
      assert.equal('name' in payload.events[0].params, false, 'name は GA4 に送信されないこと');
      assert.equal('notes' in payload.events[0].params, false, 'notes は GA4 に送信されないこと');
    }

    // 8. ソースコードの回帰チェック（/go/line と /api/trial-booking）
    {
      const goLineSource = fs.readFileSync(
        path.resolve(__dirname, '../../src/app/go/line/route.ts'),
        'utf8'
      );
      assert.ok(goLineSource.includes('clientId: resolvedAttribution.gaClientId'), '/go/line で clientId を連携');
      assert.ok(goLineSource.includes('sessionId: resolvedAttribution.gaSessionId'), '/go/line で sessionId を連携');
      assert.ok(goLineSource.includes('SP_ATTRIBUTION_COOKIE_NAME'), '/go/line で attribution Cookie を保持');
      assert.ok(
        goLineSource.includes('isLikelyStealthBotNavigationRequest'),
        '/go/line でステルスボット判定を行うこと'
      );
      assert.ok(
        goLineSource.includes('resolvedAttribution.gaClientId || debugMode'),
        '/go/line で client_id 未取得時の GA4 MP ランダム送信をガードすること'
      );

      const trialBookingSource = fs.readFileSync(
        path.resolve(__dirname, '../../src/app/api/trial-booking/route.ts'),
        'utf8'
      );
      assert.ok(
        trialBookingSource.includes('clientId: resolvedAttribution.gaClientId || `crm-${reservationId}`'),
        '/api/trial-booking で解決済み client_id を優先利用'
      );
      assert.ok(
        trialBookingSource.includes("booking_source: payload.source || 'LINE/LIFF体験予約フォーム'"),
        '/api/trial-booking でフォーム種別を booking_source として送信（GA4 source を汚染しない）'
      );
      assert.ok(
        trialBookingSource.includes("eventName: 'reserve_complete'"),
        '既存の reserve_complete イベント名を維持'
      );
    }

    console.log('✅ All GA4 Measurement Protocol client_id & UTM attribution tests passed!');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalMeasurementId === undefined) delete process.env.GA4_MEASUREMENT_ID;
    else process.env.GA4_MEASUREMENT_ID = originalMeasurementId;
    if (originalApiSecret === undefined) delete process.env.GA4_API_SECRET;
    else process.env.GA4_API_SECRET = originalApiSecret;
    if (originalDebugMode === undefined) delete process.env.GA4_DEBUG_MODE;
    else process.env.GA4_DEBUG_MODE = originalDebugMode;
  }
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
