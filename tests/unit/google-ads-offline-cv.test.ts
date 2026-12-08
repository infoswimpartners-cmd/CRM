import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  SP_ATTRIBUTION_COOKIE_MAX_AGE,
  SP_ATTRIBUTION_COOKIE_NAME,
  buildAttributionCookieString,
  deserializeAttributionCookie,
  extractAttributionFromCookieMap,
  extractAttributionFromSearchParams,
  mergeAttribution,
  parseCookieHeader,
  parseGoogleAdsClickId,
  serializeAttributionCookie,
} from '../../src/lib/ga4-attribution';
import {
  CONVERSION_NAME_MONTHLY,
  CONVERSION_NAME_TRIAL,
  GOOGLE_ADS_CSV_HEADERS,
  buildOfflineConversionRecord,
  estimateMonthlyLtvValue,
  formatJstConversionTime,
  hashEmailForGoogleAds,
  hashPhoneForGoogleAds,
  normalizeEmailForGoogleAds,
  normalizePhoneToE164,
  resolveConversionName,
  serializeOfflineConversionsToCsv,
  verifyOfflineCvBearerToken,
} from '../../src/lib/google-ads-offline-cv';

function sha256(str: string): string {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

function runTests() {
  const originalAdsSecret = process.env.ADS_OFFLINE_CV_API_SECRET;
  const originalCronSecret = process.env.CRON_SECRET;

  try {
    // 1. gclid / wbraid / gbraid の抽出・シリアライズ・Cookie生成（90日, SameSite=Lax）
    {
      assert.equal(SP_ATTRIBUTION_COOKIE_MAX_AGE, 60 * 60 * 24 * 90);
      assert.equal(parseGoogleAdsClickId('  test_gclid_12345  '), 'test_gclid_12345');
      assert.equal(parseGoogleAdsClickId('bad value'), undefined);
      assert.equal(parseGoogleAdsClickId('user@example.com'), undefined);

      const sp = new URLSearchParams(
        'gclid=test_gclid_12345&wbraid=wb_abc_123&gbraid=gb_xyz_456&utm_source=google&utm_medium=cpc&utm_campaign=swim_trial&utm_term=%E6%B0%B4%E6%B3%B3+%E5%80%8B%E4%BA%BA'
      );
      const extracted = extractAttributionFromSearchParams(sp, '/personal_swim/setagaya');
      assert.equal(extracted.gclid, 'test_gclid_12345');
      assert.equal(extracted.wbraid, 'wb_abc_123');
      assert.equal(extracted.gbraid, 'gb_xyz_456');
      assert.equal(extracted.utmSource, 'google');
      assert.equal(extracted.utmMedium, 'cpc');
      assert.equal(extracted.utmCampaign, 'swim_trial');
      assert.equal(extracted.utmTerm, '水泳 個人');

      const cookieStr = buildAttributionCookieString(extracted, {
        hostname: 'swim-partners.com',
        isSecure: true,
      });
      assert.ok(cookieStr.includes(`${SP_ATTRIBUTION_COOKIE_NAME}=`));
      assert.ok(cookieStr.includes(`Max-Age=${60 * 60 * 24 * 90}`));
      assert.ok(cookieStr.includes('SameSite=Lax'));
      assert.ok(cookieStr.includes('Path=/'));
      assert.ok(cookieStr.includes('Secure'));
      assert.ok(cookieStr.includes('Domain=.swim-partners.com'));

      const serialized = serializeAttributionCookie(extracted);
      const deserialized = deserializeAttributionCookie(serialized);
      assert.equal(deserialized.gclid, 'test_gclid_12345');
      assert.equal(deserialized.wbraid, 'wb_abc_123');
      assert.equal(deserialized.gbraid, 'gb_xyz_456');

      const cookieMap = parseCookieHeader(
        `${SP_ATTRIBUTION_COOKIE_NAME}=${encodeURIComponent(serialized)}`
      );
      const fromCookie = extractAttributionFromCookieMap(cookieMap);
      const merged = mergeAttribution(fromCookie);
      assert.equal(merged.gclid, 'test_gclid_12345');
      assert.equal(merged.wbraid, 'wb_abc_123');
      assert.equal(merged.gbraid, 'gb_xyz_456');
    }

    // 2. メール正規化・Gmailドット除去・電話番号E.164正規化・SHA-256ハッシュ化
    {
      assert.equal(
        normalizeEmailForGoogleAds('  Taro.Test+tag@Gmail.COM '),
        'tarotest+tag@gmail.com'
      );
      assert.equal(
        normalizeEmailForGoogleAds('User.Name@example.co.jp'),
        'user.name@example.co.jp'
      );
      assert.equal(normalizeEmailForGoogleAds('invalid-email'), undefined);

      assert.equal(
        hashEmailForGoogleAds('shinshin980312kodai@gmail.com'),
        sha256('shinshin980312kodai@gmail.com')
      );

      assert.equal(normalizePhoneToE164('090-8296-0679'), '+819082960679');
      assert.equal(normalizePhoneToE164('０９０８２９６０６７９'), '+819082960679');
      assert.equal(normalizePhoneToE164('+81 90-8296-0679'), '+819082960679');
      assert.equal(normalizePhoneToE164('123'), undefined);

      assert.equal(
        hashPhoneForGoogleAds('090-8296-0679'),
        sha256('+819082960679')
      );
    }

    // 3. JST日時整形・ステータス判定・想定LTV算出
    {
      assert.equal(
        formatJstConversionTime('2026-12-08T01:23:45.000Z'),
        '2026-12-08 10:23:45+09:00'
      );
      assert.equal(resolveConversionName('体験確定'), CONVERSION_NAME_TRIAL);
      assert.equal(resolveConversionName('体験予約確定'), CONVERSION_NAME_TRIAL);
      assert.equal(resolveConversionName('月謝契約完了'), CONVERSION_NAME_MONTHLY);
      assert.equal(resolveConversionName('新規'), null);

      assert.equal(estimateMonthlyLtvValue(19000, false), 114000);
      assert.equal(estimateMonthlyLtvValue(120000, true), 120000);
      assert.equal(estimateMonthlyLtvValue(null, false), 60000);
    }

    // 4. オフラインCV整形・gclid欠損フォールバック・CSV出力
    {
      const trialRecord = buildOfflineConversionRecord({
        id: 'lead-1',
        status: '体験確定',
        created_at: '2026-12-08T00:00:00.000Z',
        assigned_at: '2026-12-08T03:00:00.000Z',
        email: 'shinshin980312kodai@gmail.com',
        phone: '09082960679',
        gclid: 'test_gclid_12345',
        ads_cv_value: 6000,
      });
      assert.ok(trialRecord);
      assert.equal(trialRecord['Google Click ID'], 'test_gclid_12345');
      assert.equal(trialRecord['Conversion Name'], 'Trial_Booking_Confirmed');
      assert.equal(trialRecord['Conversion Time'], '2026-12-08 12:00:00+09:00');
      assert.equal(trialRecord['Conversion Value'], 6000);
      assert.equal(trialRecord['Conversion Currency'], 'JPY');
      assert.equal(trialRecord.Email, sha256('shinshin980312kodai@gmail.com'));
      assert.equal(trialRecord['Phone Number'], sha256('+819082960679'));

      // gclid 欠損時はメール/電話のハッシュで拡張コンバージョンとして出力されること
      const fallbackRecord = buildOfflineConversionRecord({
        id: 'lead-2',
        status: '月謝契約完了',
        created_at: '2026-12-08T05:00:00.000Z',
        email: 'shinshin980312kodai@gmail.com',
        phone: '090-8296-0679',
        gclid: null,
        ads_cv_value: 114000,
      });
      assert.ok(fallbackRecord);
      assert.equal(fallbackRecord['Google Click ID'], '');
      assert.equal(fallbackRecord['Conversion Name'], 'Monthly_Contract_Confirmed');
      assert.equal(fallbackRecord['Conversion Value'], 114000);
      assert.equal(fallbackRecord.Email, sha256('shinshin980312kodai@gmail.com'));
      assert.equal(fallbackRecord['Phone Number'], sha256('+819082960679'));

      // 識別子ゼロ件の場合はスキップされること
      const emptyRecord = buildOfflineConversionRecord({
        id: 'lead-3',
        status: '体験確定',
        created_at: '2026-12-08T05:00:00.000Z',
      });
      assert.equal(emptyRecord, null);

      const csv = serializeOfflineConversionsToCsv([trialRecord, fallbackRecord]);
      const lines = csv.trim().split('\n');
      assert.equal(lines.length, 3);
      assert.equal(lines[0], GOOGLE_ADS_CSV_HEADERS.join(','));
      assert.ok(lines[1].startsWith('test_gclid_12345,Trial_Booking_Confirmed,2026-12-08 12:00:00+09:00,6000,JPY,'));
      assert.ok(lines[2].startsWith(',Monthly_Contract_Confirmed,2026-12-08 14:00:00+09:00,114000,JPY,'));
    }

    // 5. Bearer トークン認証検証
    {
      delete process.env.ADS_OFFLINE_CV_API_SECRET;
      delete process.env.CRON_SECRET;
      assert.equal(verifyOfflineCvBearerToken('Bearer anything'), false);

      process.env.CRON_SECRET = 'cron_secret_123';
      assert.equal(verifyOfflineCvBearerToken(null), false);
      assert.equal(verifyOfflineCvBearerToken('Basic abc'), false);
      assert.equal(verifyOfflineCvBearerToken('Bearer wrong'), false);
      assert.equal(verifyOfflineCvBearerToken('Bearer cron_secret_123'), true);

      process.env.ADS_OFFLINE_CV_API_SECRET = 'ads_secret_456';
      assert.equal(verifyOfflineCvBearerToken('Bearer ads_secret_456'), true);
      assert.equal(verifyOfflineCvBearerToken('Bearer cron_secret_123'), true);
    }

    console.log('✅ All Google Ads offline conversion tests passed!');
  } finally {
    if (originalAdsSecret === undefined) delete process.env.ADS_OFFLINE_CV_API_SECRET;
    else process.env.ADS_OFFLINE_CV_API_SECRET = originalAdsSecret;
    if (originalCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalCronSecret;
  }
}

runTests();
