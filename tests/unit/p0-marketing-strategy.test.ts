import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { sanitizeMemberNextPath } from '../../src/lib/member-redirect';
import { fetchLineCtaAccessLogsPaginated } from '../../src/lib/site/business-expansion-analytics';
import { isTestLead } from '../../src/lib/site/weekly-funnel-analytics';

async function runTests() {
  // 1. sanitizeMemberNextPath の安全性と許可範囲検証
  assert.equal(sanitizeMemberNextPath('/enroll'), '/enroll');
  assert.equal(sanitizeMemberNextPath('/enroll?plan=monthly-4&duration=60'), '/enroll?plan=monthly-4&duration=60');
  assert.equal(sanitizeMemberNextPath('/member/profile'), '/member/profile');
  assert.equal(sanitizeMemberNextPath('/trio/dashboard'), '/trio/dashboard');

  assert.equal(sanitizeMemberNextPath(null), '/member/dashboard');
  assert.equal(sanitizeMemberNextPath(''), '/member/dashboard');
  assert.equal(sanitizeMemberNextPath('https://evil.com/enroll'), '/member/dashboard');
  assert.equal(sanitizeMemberNextPath('//evil.com/enroll'), '/member/dashboard');
  assert.equal(sanitizeMemberNextPath('/\\evil.com'), '/member/dashboard');
  assert.equal(sanitizeMemberNextPath('javascript:alert(1)'), '/member/dashboard');
  assert.equal(sanitizeMemberNextPath('/admin/leads'), '/member/dashboard');

  // 2. fetchLineCtaAccessLogsPaginated が PostgREST 1,000行上限を越えて 1,250件取得できること
  const mockRows = Array.from({ length: 1250 }, (_, idx) => ({
    id: `log-${idx}`,
    created_at: '2026-12-20T00:00:00Z',
    line_user_id: null,
    form_type: 'line_cta',
    page_url: 'https://swim-partners.com/',
    user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)',
    metadata: {},
  }));

  const rangeCalls: Array<[number, number]> = [];
  const mockSupabase = {
    from: (table: string) => {
      assert.equal(table, 'line_access_logs');
      return {
        select: () => ({
          eq: () => ({
            gte: () => ({
              order: () => ({
                range: async (from: number, to: number) => {
                  rangeCalls.push([from, to]);
                  return { data: mockRows.slice(from, to + 1), error: null };
                },
              }),
            }),
          }),
        }),
      };
    },
  } as any;

  const fetchedLogs = await fetchLineCtaAccessLogsPaginated(mockSupabase, '2026-11-21T00:00:00Z', 5000);
  assert.equal(fetchedLogs.length, 1250, '1,000行上限を超えた1,250件が欠損なく取得されること');
  assert.deepEqual(rangeCalls, [
    [0, 999],
    [1000, 1999],
  ]);

  // 3. テストリード判定（テスト太郎 0035・@example.com）
  assert.equal(
    isTestLead({
      id: 'test-0035',
      created_at: '2026-12-15T00:00:00Z',
      name: 'テスト太郎',
      email: 'test-taro@example.com',
    }),
    true
  );
  assert.equal(
    isTestLead({
      id: 'dummy-real-lead',
      created_at: '2026-12-17T00:00:00Z',
      name: '仮名 花子',
      email: 'sample@test-domain.jp',
    }),
    false
  );

  // 4. EnrollmentForm の無検証 ?userId= 廃止と OTP 導線の静的回帰確認
  const enrollFormSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/components/forms/EnrollmentForm.tsx'),
    'utf8'
  );
  assert.equal(
    enrollFormSource.includes("get('userId')"),
    false,
    'EnrollmentForm に無検証の URL クエリ ?userId= 取得が残っていないこと'
  );
  assert.ok(enrollFormSource.includes('signInWithOtp'), 'EnrollmentForm にメールOTP送信が含まれること');
  assert.ok(enrollFormSource.includes('verifyOtp'), 'EnrollmentForm にメールOTP検証が含まれること');
  assert.ok(enrollFormSource.includes('authenticatedWebEmail'), 'EnrollmentForm が認証済みWebメールを受け取ること');

  // 5. Stripe Webhook の非LIFF Web会員フロー静的回帰確認
  const stripeWebhookSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/api/webhooks/stripe/route.ts'),
    'utf8'
  );
  assert.ok(stripeWebhookSource.includes('auth_user_id'), 'Webhook が auth_user_id を処理すること');
  assert.ok(stripeWebhookSource.includes('新規Web会員'), 'Webhook が非LIFF新規Web会員に対応すること');

  // 6. weekly-seo-growth のテストリード・テスト顧客0035除外確認
  const weeklySeoSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/lib/site/weekly-seo-growth.ts'),
    'utf8'
  );
  assert.ok(weeklySeoSource.includes('isTestLead'), 'weekly-seo-growth が isTestLead で除外すること');
  assert.ok(weeklySeoSource.includes("studentNumber === '0035'"), 'weekly-seo-growth がテスト顧客0035を除外すること');

  // 7. SegmentBroadcastTab の friend_only テンプレート確認
  const broadcastTabSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/(dashboard)/admin/line-marketing/components/SegmentBroadcastTab.tsx'),
    'utf8'
  );
  assert.ok(broadcastTabSource.includes('日程・継続頻度は未定でOK'), 'friend_only に日程未定歓迎が含まれること');
  assert.ok(broadcastTabSource.includes('屋内温水プール'), 'friend_only に冬季温水プール案内が含まれること');
  assert.ok(broadcastTabSource.includes('{{name}}'), 'friend_only に {{name}} プレースホルダが含まれること');
  assert.ok(broadcastTabSource.includes('{{trial_url}}'), 'friend_only に {{trial_url}} プレースホルダが含まれること');

  // 8. /trial および /api/trial-booking の非LIFF Web CV追跡確認
  const trialPageSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/trial/page.tsx'),
    'utf8'
  );
  assert.ok(trialPageSource.includes('webSessionId: getOrCreateWebSessionId()'), '/trial が webSessionId を送信すること');

  const trialBookingRouteSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/api/trial-booking/route.ts'),
    'utf8'
  );
  assert.ok(
    trialBookingRouteSource.includes('markConversionForWebSession'),
    '/api/trial-booking が非LIFF Web CV追跡を呼ぶこと'
  );

  console.log('✅ All P0 marketing strategy tests passed!');
}

runTests().catch((err) => {
  console.error('❌ P0 marketing strategy test failed:', err);
  process.exit(1);
});
