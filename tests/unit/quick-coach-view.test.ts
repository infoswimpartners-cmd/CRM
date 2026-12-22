import assert from 'node:assert/strict'
import {
    createCoachReportToken,
    createCoachStudentViewToken,
    verifyCoachReportToken,
    verifyCoachStudentViewToken,
} from '../../src/lib/report-token'
import {
    buildCoachReportUrl,
    buildCoachScheduleUrl,
    buildCoachStudentUrl,
    computeAgeFromBirthDate,
    computeGradeLabelFromBirthDate,
    computeStudentViewTokenTtlSeconds,
    formatQuickStudentDisplayName,
    sanitizeCoachVisibleNotes,
} from '../../src/lib/quick-coach-links'
import { isManagerOnlyPath } from '../../src/lib/site/legacy-redirects'

function runTests() {
    const prevSecret = process.env.REPORT_TOKEN_SECRET
    const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL

    try {
        process.env.REPORT_TOKEN_SECRET = 'unit-test-secret-for-quick-coach-view-0035'
        process.env.NEXT_PUBLIC_SITE_URL = 'https://manager.swim-partners.com/'

        const scheduleId = 'sched-test-0035'
        const coachId = 'coach-test-0035'
        const studentId = 'student-test-0035'
        const tomorrowIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()

        // 1. 報告・生徒カルテ・レッスン履歴の署名付きURLと、スケジュール確認のログイン必須URL
        const reportUrl = buildCoachReportUrl(scheduleId, coachId)
        const studentUrl = buildCoachStudentUrl(scheduleId, coachId, studentId, 'chart', tomorrowIso)
        const historyUrl = buildCoachStudentUrl(scheduleId, coachId, studentId, 'history', tomorrowIso)
        const scheduleUrl = buildCoachScheduleUrl()

        const parsedReport = new URL(reportUrl)
        const parsedStudent = new URL(studentUrl)
        const parsedHistory = new URL(historyUrl)
        const parsedSchedule = new URL(scheduleUrl)

        assert.equal(parsedReport.pathname, '/report/quick')
        assert.equal(parsedStudent.pathname, '/report/quick/student')
        assert.equal(parsedStudent.searchParams.get('tab'), null)
        assert.equal(parsedHistory.pathname, '/report/quick/student')
        assert.equal(parsedHistory.searchParams.get('tab'), 'history')
        assert.equal(parsedSchedule.pathname, '/coach/schedule', '全体スケジュールはログイン必須URLであること')
        assert.equal(parsedSchedule.searchParams.get('t'), null, '全体スケジュールURLにトークンを付与しないこと')

        // URLに平文studentIdが露出していないこと（IDOR防止）
        assert.ok(!studentUrl.includes(studentId), '生徒カルテURLに平文studentIdが含まれないこと')
        assert.ok(!historyUrl.includes(studentId), 'レッスン履歴URLに平文studentIdが含まれないこと')

        // 2. ドメイン分離（報告トークンとカルテ閲覧トークンの相互流用が必ず拒否されること）
        const reportToken = parsedReport.searchParams.get('t') || ''
        const studentToken = parsedStudent.searchParams.get('t') || ''
        const historyToken = parsedHistory.searchParams.get('t') || ''

        assert.equal(verifyCoachReportToken(reportToken).valid, true)
        assert.equal(
            verifyCoachStudentViewToken(reportToken).valid,
            false,
            '報告用トークンでカルテ閲覧を開けないこと'
        )

        const verifiedStudent = verifyCoachStudentViewToken(studentToken)
        assert.equal(verifiedStudent.valid, true)
        if (verifiedStudent.valid) {
            assert.equal(verifiedStudent.scheduleId, scheduleId)
            assert.equal(verifiedStudent.coachId, coachId)
        }
        assert.equal(verifyCoachStudentViewToken(historyToken).valid, true)
        assert.equal(
            verifyCoachReportToken(studentToken).valid,
            false,
            'カルテ閲覧用トークンでレッスン報告を開けないこと'
        )

        // 3. 短寿命TTLの上限クランプ（30日を指定しても最大72時間に制限されること）
        const nowSec = Math.floor(Date.now() / 1000)
        const clampedToken = createCoachStudentViewToken(scheduleId, coachId, 30 * 24 * 60 * 60)
        const clampedVerified = verifyCoachStudentViewToken(clampedToken)
        assert.equal(clampedVerified.valid, true)
        if (clampedVerified.valid) {
            const actualTtl = clampedVerified.exp - nowSec
            assert.ok(actualTtl <= 72 * 60 * 60 + 5, `カルテ閲覧トークンは最大72時間以内であること (actual=${actualTtl})`)
        }

        const computedTtl = computeStudentViewTokenTtlSeconds(tomorrowIso)
        assert.ok(
            computedTtl >= 24 * 60 * 60 && computedTtl <= 72 * 60 * 60,
            'レッスン前日送信時のTTLが24〜72時間の範囲であること'
        )

        // 4. 改ざんトークンおよび期限切れトークンの拒否
        const tamperedToken = `${studentToken.slice(0, -2)}aa`
        assert.equal(verifyCoachStudentViewToken(tamperedToken).valid, false)

        const expiredReportToken = createCoachReportToken(scheduleId, coachId, -10)
        const expiredRes = verifyCoachReportToken(expiredReportToken)
        assert.equal(expiredRes.valid, false)
        if (!expiredRes.valid) {
            assert.equal(expiredRes.reason, 'expired')
        }

        // 5. coachId 未指定時は従来URLへフォールバックすること
        assert.equal(
            buildCoachStudentUrl(scheduleId, null, studentId, 'chart'),
            `https://manager.swim-partners.com/customers/${studentId}`
        )

        // 6. ルーティング判定
        assert.equal(isManagerOnlyPath('/report/quick'), false)
        assert.equal(isManagerOnlyPath('/report/quick/student'), false)
        assert.equal(isManagerOnlyPath('/customers/student-test-0035'), true)

        // 7. 自由記述からのPII（メール・電話・住所・案件ID）自動マスキングと指導メモ保持
        const sanitized = sanitizeCoachVisibleNotes(
            [
                '案件ID: lead-12345',
                '・泳力レベル・目標: クロール25m完泳（60分レッスン）',
                '・保護者メール: parent.test0035@example.com まで連絡希望',
                '・携帯: 090-1234-5678 / 固定: 03-1234-5678 / ハイフンなし: 08012345678',
                '・ご住所: 東京都渋谷区テスト1-2-3',
                '・送付先 〒150-0001 東京都渋谷区神宮前1-1-1',
                '・備考: 10:00〜11:00 正面入口集合、2026年12月に向け練習中',
            ].join('\n')
        )
        assert.ok(!sanitized.includes('lead-12345'), '案件ID行が除去されること')
        assert.ok(!sanitized.includes('parent.test0035@example.com'), 'メールアドレスがマスクされること')
        assert.ok(!sanitized.includes('090-1234-5678'), '携帯電話番号がマスクされること')
        assert.ok(!sanitized.includes('03-1234-5678'), '固定電話番号がマスクされること')
        assert.ok(!sanitized.includes('08012345678'), 'ハイフンなし電話番号がマスクされること')
        assert.ok(!sanitized.includes('東京都渋谷区テスト1-2-3'), '住所行がマスクされること')
        assert.ok(!sanitized.includes('150-0001'), '郵便番号以降がマスクされること')
        assert.ok(sanitized.includes('クロール25m完泳（60分レッスン）'), '指導内容が保持されること')
        assert.ok(sanitized.includes('10:00〜11:00 正面入口集合'), '集合時刻・メモが誤マスクされないこと')
        assert.equal(sanitizeCoachVisibleNotes(null), '')

        // 8. 2名生徒表示名と年齢・学年算出
        assert.equal(
            formatQuickStudentDisplayName({
                fullName: 'テスト太郎',
                secondStudentName: 'テスト花子',
                attendanceType: 'both',
            }),
            'テスト太郎・テスト花子'
        )
        assert.equal(
            formatQuickStudentDisplayName({
                fullName: 'テスト太郎',
                secondStudentName: 'テスト花子',
                attendanceType: 'student2',
            }),
            'テスト花子'
        )

        const age = computeAgeFromBirthDate('2018-05-01')
        assert.ok(age !== null && age >= 5 && age < 15)
        const grade = computeGradeLabelFromBirthDate('2018-05-01')
        assert.ok(grade !== null && grade.includes('年生'))
        assert.equal(computeAgeFromBirthDate('invalid'), null)
        assert.equal(computeGradeLabelFromBirthDate('1985-05-01'), null)

        console.log('✅ All quick-coach-view compliance unit tests passed!')
    } finally {
        if (prevSecret === undefined) {
            delete process.env.REPORT_TOKEN_SECRET
        } else {
            process.env.REPORT_TOKEN_SECRET = prevSecret
        }
        if (prevSiteUrl === undefined) {
            delete process.env.NEXT_PUBLIC_SITE_URL
        } else {
            process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl
        }
    }
}

runTests()
