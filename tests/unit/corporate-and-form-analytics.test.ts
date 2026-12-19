import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    buildFormDropoffAndCorporateAnalytics,
    type FormDropoffRawLog,
} from '../../src/lib/site/form-dropoff-analytics';

function runTests() {
    const sampleLogs: FormDropoffRawLog[] = [
        // 1. /trial 完了セッション
        {
            id: '1',
            created_at: '2026-12-19T10:00:00.000Z',
            line_user_id: null,
            form_type: 'trial',
            page_url: 'https://swim-partners.com/trial?pos=article_mid_trial',
            user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
            is_converted: false,
            metadata: { step: 'view', web_session_id: 'web_s1' },
        },
        {
            id: '2',
            created_at: '2026-12-19T10:00:10.000Z',
            line_user_id: null,
            form_type: 'trial',
            page_url: 'https://swim-partners.com/trial?pos=article_mid_trial',
            user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
            is_converted: false,
            metadata: { step: 'field_focus:station', web_session_id: 'web_s1' },
        },
        {
            id: '3',
            created_at: '2026-12-19T10:01:00.000Z',
            line_user_id: null,
            form_type: 'trial',
            page_url: 'https://swim-partners.com/trial?pos=article_mid_trial',
            user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
            is_converted: true,
            metadata: { step: 'complete', web_session_id: 'web_s1' },
        },
        // 2. /trial date1で停止した未完了セッション
        {
            id: '4',
            created_at: '2026-12-19T11:00:00.000Z',
            line_user_id: null,
            form_type: 'trial',
            page_url: 'https://swim-partners.com/trial',
            user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
            is_converted: false,
            metadata: { step: 'view', web_session_id: 'web_s2' },
        },
        {
            id: '5',
            created_at: '2026-12-19T11:00:20.000Z',
            line_user_id: null,
            form_type: 'trial',
            page_url: 'https://swim-partners.com/trial',
            user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
            is_converted: false,
            metadata: { step: 'field_focus:date1', web_session_id: 'web_s2' },
        },
        // 3. localhost テストログは除外されること
        {
            id: '6',
            created_at: '2026-12-19T11:10:00.000Z',
            line_user_id: null,
            form_type: 'trial',
            page_url: 'http://localhost:3000/trial',
            user_agent: 'Mozilla/5.0',
            is_converted: false,
            metadata: { step: 'view', web_session_id: 'web_local' },
        },
        // 4. /corporate 業種選択とフォーム進捗
        {
            id: '7',
            created_at: '2026-12-19T12:00:00.000Z',
            line_user_id: null,
            form_type: 'corporate',
            page_url: 'https://swim-partners.com/corporate',
            user_agent: 'Mozilla/5.0 (Macintosh)',
            is_converted: false,
            metadata: { step: 'page_view', web_session_id: 'web_c1' },
        },
        {
            id: '8',
            created_at: '2026-12-19T12:00:10.000Z',
            line_user_id: null,
            form_type: 'corporate',
            page_url: 'https://swim-partners.com/corporate',
            user_agent: 'Mozilla/5.0 (Macintosh)',
            is_converted: false,
            metadata: { step: 'segment_select:school', web_session_id: 'web_c1' },
        },
        {
            id: '9',
            created_at: '2026-12-19T12:00:20.000Z',
            line_user_id: null,
            form_type: 'corporate',
            page_url: 'https://swim-partners.com/corporate',
            user_agent: 'Mozilla/5.0 (Macintosh)',
            is_converted: false,
            metadata: { step: 'contact_jump:school', web_session_id: 'web_c1' },
        },
        {
            id: '10',
            created_at: '2026-12-19T12:00:30.000Z',
            line_user_id: null,
            form_type: 'corporate',
            page_url: 'https://swim-partners.com/corporate',
            user_agent: 'Mozilla/5.0 (Macintosh)',
            is_converted: false,
            metadata: { step: 'form_view', web_session_id: 'web_c1' },
        },
        {
            id: '11',
            created_at: '2026-12-19T12:00:40.000Z',
            line_user_id: null,
            form_type: 'corporate',
            page_url: 'https://swim-partners.com/corporate',
            user_agent: 'Mozilla/5.0 (Macintosh)',
            is_converted: false,
            metadata: { step: 'start', web_session_id: 'web_c1' },
        },
        {
            id: '12',
            created_at: '2026-12-19T12:01:00.000Z',
            line_user_id: null,
            form_type: 'corporate',
            page_url: 'https://swim-partners.com/corporate',
            user_agent: 'Mozilla/5.0 (Macintosh)',
            is_converted: false,
            metadata: { step: 'complete', web_session_id: 'web_c1' },
        },
    ];

    const result = buildFormDropoffAndCorporateAnalytics(sampleLogs, 14);

    assert.equal(result.trial.totalSessions, 2, 'localhostを除外した/trialセッション数が2であること');
    assert.equal(result.trial.completed, 1, '完了セッション数が1であること');
    assert.equal(result.trial.startedInput, 2, '入力開始セッション数が2であること');
    assert.equal(result.trial.stopPointCounts[0]?.step, 'field_focus:date1', '未完了の停止ステップがdate1であること');

    assert.equal(result.corporate.pageViews, 1);
    assert.equal(result.corporate.formViews, 1);
    assert.equal(result.corporate.formStarts, 1);
    assert.equal(result.corporate.completed, 1);
    assert.equal(result.corporate.segmentCounts[0]?.segmentId, 'school');
    assert.equal(result.corporate.contactJumpCounts[0]?.segmentId, 'school');

    // コンポーネント連携の確認
    const corpPageSrc = fs.readFileSync(
        path.resolve(__dirname, '../../src/app/site/corporate/page.tsx'),
        'utf8'
    );
    assert.ok(corpPageSrc.includes('CorporateAudienceSelector'), '/corporateに業種別タブが配置されていること');

    const analyticsPageSrc = fs.readFileSync(
        path.resolve(__dirname, '../../src/app/(dashboard)/admin/analytics/page.tsx'),
        'utf8'
    );
    assert.ok(analyticsPageSrc.includes('FormDropoffAnalyticsCard'), '/admin/analyticsに離脱・法人分析カードが配置されていること');

    console.log('✅ All corporate-and-form-analytics unit tests passed!');
}

runTests();
