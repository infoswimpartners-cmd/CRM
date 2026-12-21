import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SWIM_STEP_SCHEDULES_CONFIG_KEY,
  filterUpcomingSwimStepSchedules,
  getJstTodayDateString,
  isPastSwimStepDate,
  parseSwimStepSchedulesConfig,
  type SwimStepScheduleOption,
} from '../../src/lib/swim-step-schedule';

function runTests() {
  // 基準日時: 2026-12-21 12:00 JST (= 2026-12-21T03:00:00Z)
  const now = new Date('2026-12-21T03:00:00Z');
  assert.equal(getJstTodayDateString(now), '2026-12-21');

  // 1. isPastSwimStepDate の境界値検証
  assert.equal(isPastSwimStepDate('2026-10-02', now), true, '過去の10/02は過去判定');
  assert.equal(isPastSwimStepDate('2026-12-20', now), true, '前日12/20は過去判定');
  assert.equal(isPastSwimStepDate('2026-12-21', now), false, '当日12/21は受付対象');
  assert.equal(isPastSwimStepDate('2027-01-16', now), false, '未来日2027-01-16は受付対象');
  assert.equal(isPastSwimStepDate('', now), true, '空文字は安全側（過去扱い）');
  assert.equal(isPastSwimStepDate('invalid-date', now), true, '不正形式は安全側（過去扱い）');

  // 2. filterUpcomingSwimStepSchedules が過去の10月日程を全除外し当日・未来日を残すこと
  const sampleSchedules: SwimStepScheduleOption[] = [
    {
      sessionNumber: 1,
      date: '2026-10-02',
      dateLabel: '第1回：10月2日（金）',
      slots: [{ classType: 'water_familiarity', timeRange: '17:00〜17:50', className: '水慣れ', description: '' }],
    },
    {
      sessionNumber: 2,
      date: '2026-10-23',
      dateLabel: '第4回：10月23日（金）',
      slots: [{ classType: 'crawl_breathing', timeRange: '18:00〜18:50', className: 'クロール', description: '' }],
    },
    {
      sessionNumber: 3,
      date: '2026-12-21',
      dateLabel: '当日開催枠',
      slots: [{ classType: 'water_familiarity', timeRange: '17:00〜17:50', className: '水慣れ', description: '' }],
    },
    {
      sessionNumber: 4,
      date: '2027-01-16',
      dateLabel: '冬期第1回：1月16日（土）',
      slots: [{ classType: 'crawl_breathing', timeRange: '18:00〜18:50', className: 'クロール', description: '', capacity: 4 }],
    },
  ];
  const filtered = filterUpcomingSwimStepSchedules(sampleSchedules, now);
  assert.deepEqual(
    filtered.map((s) => s.date),
    ['2026-12-21', '2027-01-16']
  );

  // 3. parseSwimStepSchedulesConfig の正常・異常系検証
  const parsedValid = parseSwimStepSchedulesConfig(JSON.stringify(sampleSchedules));
  assert.ok(parsedValid && parsedValid.length === 4, '有効なJSON配列がパースできること');
  assert.equal(parsedValid[3].slots[0].capacity, 4, 'capacity が保持されること');
  assert.equal(parseSwimStepSchedulesConfig('not-json'), null, '不正JSONは null');
  assert.equal(parseSwimStepSchedulesConfig('[]'), null, '空配列は null');
  assert.equal(parseSwimStepSchedulesConfig(''), null, '空文字は null');

  // 4. public/swim-step*.html 全7ファイルの lin.ee 直リンクゼロ＆中継URL統一検証
  const publicDir = path.resolve(__dirname, '../../public');
  const htmlFiles = fs
    .readdirSync(publicDir)
    .filter((name) => name.startsWith('swim-step') && name.endsWith('.html'))
    .sort();
  assert.equal(htmlFiles.length, 7, 'swim-step*.html が7ファイル存在すること');

  for (const filename of htmlFiles) {
    const content = fs.readFileSync(path.join(publicDir, filename), 'utf8');
    assert.equal(
      content.includes('lin.ee'),
      false,
      `${filename} に lin.ee 直リンクが残っていないこと`
    );
    assert.ok(
      content.includes('/go/line?type=apply&pos=swim_step_lp&page=/swim-step'),
      `${filename} に計測中継URL /go/line が設定されていること`
    );
  }

  // 5. src/app/swim-step/page.tsx と src/actions/swim_step.ts の回帰確認
  const swimStepPage = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/swim-step/page.tsx'),
    'utf8'
  );
  assert.ok(swimStepPage.includes('filterUpcomingSwimStepSchedules'), '過去日程フィルタを使用すること');
  assert.ok(swimStepPage.includes('swim_step_waitlist'), '開催枠0件時のLINE先行案内導線があること');
  assert.ok(swimStepPage.includes('swim_step_fallback'), '開催枠0件時の1対1体験導線があること');

  const swimStepActions = fs.readFileSync(
    path.resolve(__dirname, '../../src/actions/swim_step.ts'),
    'utf8'
  );
  assert.ok(
    swimStepActions.includes('SWIM_STEP_SCHEDULES_CONFIG_KEY'),
    'actions/swim_step.ts が動的設定キーを参照すること'
  );
  assert.ok(
    swimStepActions.includes('isPastSwimStepDate'),
    'actions/swim_step.ts が過去日程決済ガードを持つこと'
  );
  assert.equal(SWIM_STEP_SCHEDULES_CONFIG_KEY, 'swim_step_schedules_v1');

  console.log('✅ All P2 swim-step tests passed!');
}

runTests();
