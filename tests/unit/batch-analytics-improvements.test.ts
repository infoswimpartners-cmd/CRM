import assert from 'node:assert/strict';
import {
    normalizeTrialEmailInput,
    normalizeTrialKanaInput,
    resolveArticleSkillPreset,
} from '../../src/lib/trial-form-utils';
import { isEligibleForUnlinkedLineReminder } from '../../src/lib/site/unlinked-lead-reminder';
import { formatWeeklyImprovementDigestMessage } from '../../src/lib/site/weekly-improvement-digest';
import { buildFormDropoffAndCorporateAnalytics } from '../../src/lib/site/form-dropoff-analytics';

function runTests() {
    // 1. フリガナ・メール自動正規化
    assert.equal(normalizeTrialKanaInput('  やまだ　たろう '), 'ヤマダ タロウ');
    assert.equal(normalizeTrialKanaInput('ゔぃおら'), 'ヴィオラ');
    assert.equal(normalizeTrialEmailInput(' ｔｅｓｔ＠ｅｘａｍｐｌｅ．ｃｏｍ '), 'test@example.com');

    // 2. 記事スラッグからのお悩みプリセット推定
    assert.equal(resolveArticleSkillPreset('crawl-breathing')?.presetSkill, 'クロールの息継ぎ');
    assert.equal(resolveArticleSkillPreset('articlescrawl-25m-plateau-solution')?.presetSkill, '25mを完泳したい');
    assert.equal(resolveArticleSkillPreset('breaststroke-kick')?.presetSkill, '平泳ぎのキック');
    assert.equal(resolveArticleSkillPreset('t7wMePE8')?.presetSkill, '水慣れ・顔つけ');
    assert.equal(resolveArticleSkillPreset('unknown-slug'), null);

    // 3. LINE未連携リードリマインド判定（12〜72時間・未送信・テスト太郎除外・LINE連携済み除外）
    const now = new Date('2026-12-19T12:00:00.000Z');
    const eligibleLead = {
        id: 'lead-1',
        name: '山田 花子',
        email: 'hanako@example.com',
        status: '新規',
        line_user_id: null,
        notes: null,
        created_at: '2026-12-18T18:00:00.000Z', // 18時間前
    };
    assert.equal(isEligibleForUnlinkedLineReminder(eligibleLead, now), true);

    assert.equal(
        isEligibleForUnlinkedLineReminder({ ...eligibleLead, line_user_id: 'U123456' }, now),
        false,
        'LINE連携済みは対象外'
    );
    assert.equal(
        isEligibleForUnlinkedLineReminder({ ...eligibleLead, notes: '[LINE_REMIND_SENT: 2026-12-19]' }, now),
        false,
        '送信済みマーカーがある場合は対象外（重複送信防止）'
    );
    assert.equal(
        isEligibleForUnlinkedLineReminder({ ...eligibleLead, name: 'テスト太郎' }, now),
        false,
        'テスト太郎は対象外'
    );
    assert.equal(
        isEligibleForUnlinkedLineReminder({ ...eligibleLead, created_at: '2026-12-19T06:00:00.000Z' }, now),
        false,
        '12時間未満は早すぎるため対象外'
    );
    assert.equal(
        isEligibleForUnlinkedLineReminder({ ...eligibleLead, created_at: '2026-12-15T00:00:00.000Z' }, now),
        false,
        '72時間超の古いリードは対象外'
    );

    // 4. submit_error の errorFields 集計と週次改善サマリーメッセージ生成
    const sampleLogs = [
        {
            id: '1',
            created_at: '2026-12-19T08:00:00.000Z',
            line_user_id: null,
            form_type: 'trial',
            page_url: 'https://swim-partners.com/trial',
            user_agent: 'Mozilla/5.0 (iPhone)',
            is_converted: false,
            metadata: { step: 'submit_error', errorFields: 'kana,email', web_session_id: 's1' },
        },
        {
            id: '2',
            created_at: '2026-12-19T09:00:00.000Z',
            line_user_id: null,
            form_type: 'corporate',
            page_url: 'https://swim-partners.com/corporate',
            user_agent: 'Mozilla/5.0 (Macintosh)',
            is_converted: false,
            metadata: { step: 'segment_select:school', web_session_id: 'c1' },
        },
        {
            id: '3',
            created_at: '2026-12-19T09:05:00.000Z',
            line_user_id: null,
            form_type: 'line_cta',
            page_url: 'https://swim-partners.com/',
            user_agent: 'Mozilla/5.0 (iPhone)',
            is_converted: false,
            metadata: { step: 'cta_click', cta_position: 'top_below_fv_line', web_session_id: 'l1' },
        },
    ];

    const analytics = buildFormDropoffAndCorporateAnalytics(sampleLogs, 7);
    assert.equal(analytics.trial.errorFieldCounts.length, 2, 'kanaとemailのエラー項目が集計されること');

    const digestText = formatWeeklyImprovementDigestMessage({ logs: sampleLogs, periodDays: 7 });
    assert.ok(digestText.includes('フリガナ: 1回'), '週次サマリーにエラー項目が含まれること');
    assert.ok(digestText.includes('学校・インターナショナルスクール: 1件'), '週次サマリーに法人種別が含まれること');
    assert.ok(digestText.includes('top_below_fv_line: 1回'), '週次サマリーにCTA設置場所が含まれること');

    console.log('✅ All batch-analytics-improvements unit tests passed!');
}

runTests();
