import assert from 'node:assert/strict';
import {
  buildWeeklyFunnelAnalytics,
  classifyTrialChannel,
  isNoiseAccessLog,
  isTestLead,
  resolveSessionKey,
  type FunnelAccessLogInput,
  type FunnelLeadInput,
} from '../../src/lib/site/weekly-funnel-analytics';

function runTests() {
  const now = new Date('2026-12-15T00:00:00.000Z');

  // 1. ノイズ・ボット・テストデータの除外判定
  {
    assert.equal(
      isNoiseAccessLog({
        id: 'noise-localhost',
        created_at: '2026-12-14T00:00:00.000Z',
        form_type: 'trial',
        page_url: 'http://localhost:3035/trial',
      }),
      true
    );

    assert.equal(
      isNoiseAccessLog({
        id: 'noise-debug',
        created_at: '2026-12-14T00:00:00.000Z',
        form_type: 'trial',
        page_url: 'https://swim-partners.com/trial?debug_mode=1',
      }),
      true
    );

    assert.equal(
      isNoiseAccessLog({
        id: 'noise-gclid',
        created_at: '2026-12-14T00:00:00.000Z',
        form_type: 'trial',
        page_url: 'https://swim-partners.com/trial',
        metadata: { gclid: 'test_gclid_12345' },
      }),
      true
    );

    assert.equal(
      isNoiseAccessLog({
        id: 'noise-bot',
        created_at: '2026-12-14T00:00:00.000Z',
        form_type: 'line_cta',
        page_url: 'https://swim-partners.com/',
        user_agent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      }),
      true
    );

    assert.equal(
      isNoiseAccessLog({
        id: 'valid-line-user',
        created_at: '2026-12-14T00:00:00.000Z',
        form_type: 'trial',
        line_user_id: 'U1234567890abcdef',
        page_url: 'https://member.swim-partners.com/trial',
        user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)',
      }),
      false
    );

    assert.equal(
      isTestLead({
        id: 'lead-test-taro',
        created_at: '2026-12-14T00:00:00.000Z',
        name: 'テスト太郎',
        email: 'taro@swim.jp',
      }),
      true
    );

    assert.equal(
      isTestLead({
        id: 'lead-test-example',
        created_at: '2026-12-14T00:00:00.000Z',
        name: 'テスト太郎',
        email: 'sample@example.com',
      }),
      true
    );

    assert.equal(
      isTestLead({
        id: 'lead-real',
        created_at: '2026-12-14T00:00:00.000Z',
        name: '佐藤 健太',
        email: 'kenta.sato@gmail.com',
      }),
      false
    );
  }

  // 2. Web直接 / LINE経由のファネル集計・セッションUU重複排除・前週比
  // 3. LINE CTA クリック・友だち追加転換・位置/ページ別集計
  // 4. 項目別フォーカス・エラー・確認画面離脱集計
  {
    const accessLogs: FunnelAccessLogInput[] = [
      // --- ノイズ（除外対象） ---
      {
        id: 'ignore-1',
        created_at: '2026-12-14T10:00:00.000Z',
        form_type: 'trial',
        page_url: 'http://localhost:3000/trial',
        metadata: { step: 'view', web_session_id: 'web_local' },
      },
      {
        id: 'ignore-2',
        created_at: '2026-12-14T10:05:00.000Z',
        form_type: 'line_cta',
        page_url: 'https://swim-partners.com/',
        user_agent: 'meta-externalagent/1.1',
      },
      // --- 今期 Web直接セッション1: view -> focus(name, kana) -> confirm ---
      {
        id: 'web1-view',
        created_at: '2026-12-14T01:00:00.000Z',
        form_type: 'trial',
        page_url: 'https://swim-partners.com/trial',
        user_agent: 'Mozilla/5.0 (iPhone)',
        metadata: { step: 'view', web_session_id: 'web_s1' },
      },
      {
        id: 'web1-focus-name-1',
        created_at: '2026-12-14T01:00:10.000Z',
        form_type: 'trial',
        page_url: 'https://swim-partners.com/trial',
        metadata: { step: 'field_focus:name', web_session_id: 'web_s1' },
      },
      {
        id: 'web1-focus-name-dup',
        created_at: '2026-12-14T01:00:15.000Z',
        form_type: 'trial',
        page_url: 'https://swim-partners.com/trial',
        metadata: { step: 'field_focus:name', web_session_id: 'web_s1' },
      },
      {
        id: 'web1-focus-kana',
        created_at: '2026-12-14T01:00:25.000Z',
        form_type: 'trial',
        page_url: 'https://swim-partners.com/trial',
        metadata: { step: 'field_focus:kana', web_session_id: 'web_s1' },
      },
      {
        id: 'web1-confirm',
        created_at: '2026-12-14T01:02:00.000Z',
        form_type: 'trial_confirm',
        page_url: 'https://swim-partners.com/trial',
        metadata: { step: 'confirm', web_session_id: 'web_s1' },
      },
      // --- 今期 Web直接セッション2: view -> focus(name) -> submit_error(date1, gender) -> confirm abandon ---
      {
        id: 'web2-view',
        created_at: '2026-12-13T05:00:00.000Z',
        form_type: 'trial',
        page_url: 'https://swim-partners.com/trial?area=setagaya',
        metadata: { step: 'view', web_session_id: 'web_s2' },
      },
      {
        id: 'web2-focus-name',
        created_at: '2026-12-13T05:00:20.000Z',
        form_type: 'trial',
        page_url: 'https://swim-partners.com/trial',
        metadata: { step: 'field_focus:name', web_session_id: 'web_s2' },
      },
      {
        id: 'web2-error-date1',
        created_at: '2026-12-13T05:01:00.000Z',
        form_type: 'trial',
        page_url: 'https://swim-partners.com/trial',
        metadata: { step: 'submit_error', field: 'date1', web_session_id: 'web_s2' },
      },
      {
        id: 'web2-error-gender',
        created_at: '2026-12-13T05:01:20.000Z',
        form_type: 'trial',
        page_url: 'https://swim-partners.com/trial',
        metadata: { step: 'submit_error', field: 'gender', web_session_id: 'web_s2' },
      },
      {
        id: 'web2-confirm',
        created_at: '2026-12-13T05:02:00.000Z',
        form_type: 'trial_confirm',
        page_url: 'https://swim-partners.com/trial',
        metadata: { step: 'confirm', web_session_id: 'web_s2' },
      },
      {
        id: 'web2-abandon',
        created_at: '2026-12-13T05:03:00.000Z',
        form_type: 'trial_confirm',
        page_url: 'https://swim-partners.com/trial',
        metadata: { step: 'abandon', web_session_id: 'web_s2' },
      },
      // --- 今期 LINE経由ユーザー1: 複数view同一line_user_idは1UU ---
      {
        id: 'line1-view-a',
        created_at: '2026-12-12T08:00:00.000Z',
        form_type: 'trial',
        line_user_id: 'U_LINE_1',
        page_url: 'https://member.swim-partners.com/trial',
        metadata: { step: 'view', web_session_id: 'web_line_a' },
      },
      {
        id: 'line1-view-b',
        created_at: '2026-12-12T08:10:00.000Z',
        form_type: 'trial',
        line_user_id: 'U_LINE_1',
        page_url: 'https://member.swim-partners.com/trial',
        metadata: { step: 'view', web_session_id: 'web_line_b' },
      },
      {
        id: 'line1-focus-station',
        created_at: '2026-12-12T08:11:00.000Z',
        form_type: 'trial',
        line_user_id: 'U_LINE_1',
        page_url: 'https://member.swim-partners.com/trial',
        metadata: { step: 'field_focus:station' },
      },
      // --- 前期 体験フォーム（Web 1UU + LINE 1UU） ---
      {
        id: 'prev-web-1',
        created_at: '2026-12-06T12:00:00.000Z',
        form_type: 'trial',
        page_url: 'https://swim-partners.com/trial',
        metadata: { step: 'view', web_session_id: 'web_prev_1' },
      },
      {
        id: 'prev-line-1',
        created_at: '2026-12-05T12:00:00.000Z',
        form_type: 'trial',
        line_user_id: 'U_LINE_PREV',
        page_url: 'https://member.swim-partners.com/trial',
        metadata: { step: 'view' },
      },
      // --- 今期 LINE CTA ---
      {
        id: 'cta-1',
        created_at: '2026-12-14T02:00:00.000Z',
        form_type: 'line_cta',
        page_url: '/',
        line_user_id: 'U_CTA_LINKED',
        metadata: {
          step: 'cta_click',
          cta_position: 'hero',
          ga_client_id: '111.222',
          linked_on_follow_at: '2026-12-14T02:05:00.000Z',
        },
      },
      {
        id: 'cta-2',
        created_at: '2026-12-14T03:00:00.000Z',
        form_type: 'line_cta',
        page_url: '/personal_swim/meguro?utm_source=google',
        metadata: {
          step: 'cta_click',
          cta_position: 'hero',
          ga_client_id: '333.444',
        },
      },
      {
        id: 'cta-3-unverified',
        created_at: '2026-12-14T04:00:00.000Z',
        form_type: 'line_cta',
        page_url: '/articles/crawl-25m',
        metadata: {
          step: 'cta_click',
          cta_position: 'article',
        },
      },
      // --- 前期 LINE CTA ---
      {
        id: 'cta-prev-1',
        created_at: '2026-12-04T02:00:00.000Z',
        form_type: 'line_cta',
        page_url: '/',
        metadata: {
          step: 'cta_click',
          cta_position: 'header',
          ga_client_id: '555.666',
        },
      },
    ];

    const leads: FunnelLeadInput[] = [
      // 今期 Web直接リード
      {
        id: 'lead-web-1',
        created_at: '2026-12-14T01:03:00.000Z',
        name: '田中 花子',
        email: 'hanako@gmail.com',
        line_user_id: null,
        status: '新規',
      },
      // 今期 LINE経由リード
      {
        id: 'lead-line-1',
        created_at: '2026-12-12T08:20:00.000Z',
        name: '鈴木 一郎',
        email: 'ichiro@gmail.com',
        line_user_id: 'U_LINE_1',
        status: '体験確定',
      },
      // テストリード（会員番号0035・テスト太郎を想定したテストデータ、除外されること）
      {
        id: 'lead-test-excluded',
        created_at: '2026-12-14T07:00:00.000Z',
        name: 'テスト太郎',
        email: 'test0035@swim-partners.com',
        line_user_id: null,
        status: '手動完了',
      },
      // 前期 LINE経由リード
      {
        id: 'lead-prev-line',
        created_at: '2026-12-05T12:15:00.000Z',
        name: '高橋 真由',
        email: 'mayu@gmail.com',
        line_user_id: 'U_LINE_PREV',
        status: '体験確定',
      },
    ];

    assert.equal(classifyTrialChannel(accessLogs[2]), 'web');
    assert.equal(classifyTrialChannel(accessLogs[13]), 'line');
    assert.equal(resolveSessionKey(accessLogs[2]), 'web:web_s1');
    assert.equal(resolveSessionKey(accessLogs[13]), 'line:U_LINE_1');

    const result = buildWeeklyFunnelAnalytics({
      days: 7,
      now,
      accessLogs,
      leads,
    });

    // ファネル検証（Web: 2UU閲覧, 2UU開始, 2UU確認, 1件申込 -> CVR 50%）
    assert.equal(result.trial_funnel.web.view_sessions, 2);
    assert.equal(result.trial_funnel.web.input_started_sessions, 2);
    assert.equal(result.trial_funnel.web.confirm_sessions, 2);
    assert.equal(result.trial_funnel.web.applications_count, 1);
    assert.equal(result.trial_funnel.web.completion_rate_percent, 50);
    assert.equal(result.trial_funnel.web.previous_view_sessions, 1);
    assert.equal(result.trial_funnel.web.previous_applications_count, 0);

    // ファネル検証（LINE: 1UU閲覧, 1UU開始, 0UU確認, 1件申込 -> CVR 100%）
    assert.equal(result.trial_funnel.line.view_sessions, 1);
    assert.equal(result.trial_funnel.line.input_started_sessions, 1);
    assert.equal(result.trial_funnel.line.confirm_sessions, 0);
    assert.equal(result.trial_funnel.line.applications_count, 1);
    assert.equal(result.trial_funnel.line.previous_view_sessions, 1);
    assert.equal(result.trial_funnel.line.previous_applications_count, 1);

    // 全体合算（3UU閲覧, 3UU開始, 2UU確認, 2件申込）
    assert.equal(result.trial_funnel.total.view_sessions, 3);
    assert.equal(result.trial_funnel.total.applications_count, 2);
    assert.equal(result.trial_funnel.total.completion_rate_percent, 66.7);

    // LINE CTA 検証
    assert.equal(result.line_cta.total_clicks, 3);
    assert.equal(result.line_cta.verified_clicks, 2);
    assert.equal(result.line_cta.follow_conversions, 1);
    assert.equal(result.line_cta.follow_conversion_rate_percent, 50);
    assert.equal(result.line_cta.previous_total_clicks, 1);
    assert.equal(result.line_cta.previous_verified_clicks, 1);
    assert.equal(result.line_cta.previous_follow_conversions, 0);

    assert.equal(result.line_cta.by_position[0].position, 'hero');
    assert.equal(result.line_cta.by_position[0].verified_clicks, 2);
    assert.equal(result.line_cta.by_position[0].follow_conversions, 1);
    assert.equal(result.line_cta.top_pages[0].page_path, '/');

    // 項目別到達・エラー・離脱検証
    const nameField = result.field_dropoff.fields.find((f) => f.field === 'name');
    const date1Field = result.field_dropoff.fields.find((f) => f.field === 'date1');
    assert.equal(nameField?.reached_sessions, 2); // web_s1 (重複排除) + web_s2
    assert.equal(date1Field?.submit_error_count, 1);
    assert.deepEqual(result.field_dropoff.other_submit_errors, [
      { field: 'gender', count: 1 },
    ]);
    assert.equal(result.field_dropoff.confirm_abandon_sessions, 1);
    assert.ok(result.meeting_highlights.length >= 3);
  }

  // 5. 空データでの安全性（NaN にならないこと）
  {
    const empty = buildWeeklyFunnelAnalytics({
      days: 7,
      now,
      accessLogs: [],
      leads: [],
    });

    assert.equal(empty.line_cta.total_clicks, 0);
    assert.equal(empty.line_cta.verified_clicks, 0);
    assert.equal(empty.line_cta.follow_conversion_rate_percent, 0);
    assert.equal(empty.trial_funnel.total.view_sessions, 0);
    assert.equal(empty.trial_funnel.total.completion_rate_percent, 0);
    assert.equal(empty.field_dropoff.fields.length, 9);
    assert.equal(empty.field_dropoff.confirm_abandon_sessions, 0);
  }

  console.log('All weekly-funnel-analytics tests passed!');
}

runTests();
