import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
    DEFAULT_SALES_REPORT_SPREADSHEET_ID,
    MONTHLY_GROSS_PROFIT_HEADERS,
    MONTHLY_GROSS_PROFIT_SHEET_TITLE,
    aggregateMonthlyGrossProfitReport,
    calculateCoachRateForMonthJst,
    formatGrossProfitRate,
    formatMonthlyGrossProfitRowValues,
    getMonthRangeJst,
    getPreviousMonthRangeJst,
    getRankLookbackRangeJst,
    isCancelledLesson,
    isOwnerZeroCostCoach,
    normalizeMonthCell,
    parseRewardSettings,
    parseYearMonthParam,
    writeMonthlyGrossProfitReportToSheet,
    type CoachProfileForReward,
    type LessonRecordForReward,
} from '../../src/lib/monthly-gross-profit-report'
import type {
    NormalizedSucceededPayment,
    NormalizedSucceededRefund,
    SheetsClientLike,
} from '../../src/lib/weekly-sales-report'
import {
    GET as cronGetHandler,
    isAuthorizedCronRequest,
} from '../../src/app/api/cron/monthly-gross-profit-report/route'

type SheetRow = (string | number)[]

class InMemorySheetsMock implements SheetsClientLike {
    public sheetTitles = new Set<string>()
    public rowsBySheet = new Map<string, SheetRow[]>()

    public spreadsheets = {
        get: async ({ spreadsheetId }: { spreadsheetId: string }) => {
            assert.ok(spreadsheetId)
            return {
                data: {
                    sheets: Array.from(this.sheetTitles).map((title) => ({
                        properties: { title },
                    })),
                },
            }
        },
        batchUpdate: async ({
            requestBody,
        }: {
            spreadsheetId: string
            requestBody: { requests: Array<{ addSheet?: { properties: { title: string } } }> }
        }) => {
            for (const req of requestBody.requests) {
                const title = req.addSheet?.properties?.title
                if (title) {
                    this.sheetTitles.add(title)
                    if (!this.rowsBySheet.has(title)) {
                        this.rowsBySheet.set(title, [])
                    }
                }
            }
            return {}
        },
        values: {
            get: async ({ range }: { spreadsheetId: string; range: string }) => {
                const sheetTitle = range.split('!')[0]
                const rows = this.rowsBySheet.get(sheetTitle) || []
                return {
                    data: {
                        values: rows.map((r) => [...r]),
                    },
                }
            },
            update: async ({
                range,
                requestBody,
            }: {
                spreadsheetId: string
                range: string
                valueInputOption: string
                requestBody: { values: SheetRow[] }
            }) => {
                const [sheetTitle, cellRange] = range.split('!')
                const rows = this.rowsBySheet.get(sheetTitle) || []
                const match = cellRange.match(/^A(\d+):F(\d+)$/)
                assert.ok(match, `Unexpected update range format: ${range}`)
                const rowIndex = parseInt(match[1], 10) - 1
                rows[rowIndex] = [...requestBody.values[0]]
                this.rowsBySheet.set(sheetTitle, rows)
                return {}
            },
            append: async ({
                range,
                requestBody,
            }: {
                spreadsheetId: string
                range: string
                valueInputOption: string
                insertDataOption?: string
                requestBody: { values: SheetRow[] }
            }) => {
                const sheetTitle = range.split('!')[0]
                const rows = this.rowsBySheet.get(sheetTitle) || []
                for (const row of requestBody.values) {
                    rows.push([...row])
                }
                this.rowsBySheet.set(sheetTitle, rows)
                return {}
            },
        },
    }
}

async function runTests() {
    // 1. JST 月次範囲・年跨ぎ・閏年・ルックバック期間テスト
    {
        const nov = getPreviousMonthRangeJst(new Date('2026-12-01T09:00:00+09:00'))
        assert.equal(nov.yearMonth, '2026-11')
        assert.equal(nov.monthStartDate, '2026-11-01')
        assert.equal(nov.monthEndDate, '2026-11-30')
        assert.equal(nov.startUtc.toISOString(), '2026-10-31T15:00:00.000Z')
        assert.equal(nov.endUtc.toISOString(), '2026-11-30T14:59:59.999Z')

        const dec = getPreviousMonthRangeJst(new Date('2027-01-01T00:00:00+09:00'))
        assert.equal(dec.yearMonth, '2026-12')
        assert.equal(dec.monthEndDate, '2026-12-31')

        const leapFeb = getPreviousMonthRangeJst(new Date('2028-03-01T09:00:00+09:00'))
        assert.equal(leapFeb.yearMonth, '2028-02')
        assert.equal(leapFeb.monthEndDate, '2028-02-29')

        const nonLeapFeb = getPreviousMonthRangeJst(new Date('2026-03-01T09:00:00+09:00'))
        assert.equal(nonLeapFeb.yearMonth, '2026-02')
        assert.equal(nonLeapFeb.monthEndDate, '2026-02-28')

        const janLookback = getRankLookbackRangeJst(getMonthRangeJst(2027, 1))
        assert.equal(janLookback.startUtc.toISOString(), '2026-09-30T15:00:00.000Z')
        assert.equal(janLookback.endUtc.toISOString(), '2026-12-31T14:59:59.999Z')

        assert.equal(parseYearMonthParam('2026-11')?.yearMonth, '2026-11')
        assert.equal(parseYearMonthParam('2026-00'), null)
        assert.equal(parseYearMonthParam('2026-13'), null)
        assert.equal(parseYearMonthParam('invalid'), null)
    }

    // 2. 代表（新吉）0円原価・キャンセル判定・月次セル正規化・粗利率フォーマットテスト
    {
        assert.equal(isOwnerZeroCostCoach({ role: 'admin', full_name: '新吉 航大' }), true)
        assert.equal(isOwnerZeroCostCoach({ role: 'owner', full_name: 'Owner' }), true)
        assert.equal(isOwnerZeroCostCoach({ role: 'coach', full_name: '新吉　航大' }), true)
        assert.equal(isOwnerZeroCostCoach({ role: 'coach', full_name: '岡野 コーチ' }), false)
        assert.equal(isOwnerZeroCostCoach(null), false)

        assert.equal(isCancelledLesson({ status: 'cancelled' }), true)
        assert.equal(isCancelledLesson({ status: 'CANCELED' }), true)
        assert.equal(isCancelledLesson({ status: 'scheduled' }), false)
        assert.equal(isCancelledLesson({ status: null }), false)

        assert.equal(normalizeMonthCell('2026-11'), '2026-11')
        assert.equal(normalizeMonthCell('2026/11/01'), '2026-11')
        assert.equal(normalizeMonthCell('2026年11月'), '2026-11')
        assert.equal(normalizeMonthCell('２０２６-１１'), '2026-11')
        assert.equal(normalizeMonthCell("'2026-11"), '2026-11')

        assert.deepEqual(formatGrossProfitRate(0, -5000), { percent: null, display: '-' })
        assert.deepEqual(formatGrossProfitRate(-1000, -5000), { percent: null, display: '-' })
        assert.deepEqual(formatGrossProfitRate(50000, -10000), { percent: -20, display: '-20.0%' })
        assert.deepEqual(formatGrossProfitRate(220000, 156000), { percent: 70.9, display: '70.9%' })
    }

    // 3. カスタム reward_settings（app_configs）反映テスト
    {
        const nov = getMonthRangeJst(2026, 11)
        const customSettings = parseRewardSettings(
            JSON.stringify({
                rank_thresholds: [{ average: 10, rate: 0.6 }],
                trial_standard: 4800,
                pair_bonus: 1500,
            })
        )
        const pastLessons: LessonRecordForReward[] = Array.from({ length: 30 }, (_, idx) => ({
            id: `p_${idx}`,
            coach_id: 'c_custom',
            lesson_date: `2026-${String(8 + (idx % 3)).padStart(2, '0')}-${String((idx % 20) + 1).padStart(2, '0')}T10:00:00+09:00`,
            price: 10000,
            status: 'scheduled',
        }))
        const rate = calculateCoachRateForMonthJst('c_custom', pastLessons, nov, null, customSettings)
        assert.equal(rate, 0.6)

        const targetLessons: LessonRecordForReward[] = [
            ...pastLessons,
            {
                id: 't_trial',
                coach_id: 'c_custom',
                lesson_date: '2026-11-10T10:00:00+09:00',
                price: 6000,
                status: 'scheduled',
                lesson_masters: { id: 'lm_t', name: '体験60分', unit_price: 6000, is_trial: true },
            },
            {
                id: 't_pair',
                coach_id: 'c_custom',
                lesson_date: '2026-11-12T10:00:00+09:00',
                price: 10000,
                attendance_type: 'both',
                status: 'scheduled',
                lesson_masters: { id: 'lm_n', name: '通常60分', unit_price: 10000, is_trial: false },
                students: { id: 's1', is_two_person_lesson: true },
            },
        ]

        const customReport = aggregateMonthlyGrossProfitReport({
            monthRange: nov,
            payments: [{ id: 'ch_c1', amount: 16000, paidAtUnix: nov.startUnix + 100 }],
            refunds: [],
            lessons: targetLessons,
            coaches: [{ id: 'c_custom', full_name: 'カスタムコーチ', role: 'coach' }],
            rewardSettings: customSettings,
            generatedAt: new Date('2026-12-01T09:00:00+09:00'),
        })
        // 体験 4,800 + 通常(10,000 * 0.6 = 6,000 + ペア 1,500 = 7,500) = 12,300
        assert.equal(customReport.coachRewardTotal, 12300)
        assert.equal(customReport.grossProfit, 3700)
    }

    // 4. フルシナリオ手計算一致 + スプレッドシート冪等出力 + 週次タブ保護テスト
    {
        const nov = getMonthRangeJst(2026, 11)
        const coaches: CoachProfileForReward[] = [
            { id: 'coach_owner', full_name: '新吉 航大', role: 'admin', distant_reward_fee: 4000 },
            { id: 'coach_a', full_name: 'コーチA', role: 'coach', distant_reward_fee: 4000 },
            { id: 'coach_b', full_name: 'コーチB', role: 'coach', override_coach_rank: 0.7000001 },
        ]
        const payments: NormalizedSucceededPayment[] = [
            { id: 'ch_1', amount: 19000, paidAtUnix: nov.startUnix },
            { id: 'ch_2', amount: 211500, paidAtUnix: nov.endUnix },
        ]
        const refunds: NormalizedSucceededRefund[] = [
            { id: 're_1', amount: 10500, createdUnix: nov.startUnix + 1000, status: 'succeeded' },
        ]
        const lessons: LessonRecordForReward[] = [
            // 代表(新吉) -> 0円
            {
                id: 'l_owner',
                coach_id: 'coach_owner',
                lesson_date: '2026-11-05T10:00:00+09:00',
                price: 10000,
                final_reward_amount: 10000,
                lesson_masters: { id: 'lm1', name: '通常', unit_price: 10000, is_trial: false },
            },
            // コーチA (過去3ヶ月0件 -> 50%) -> 10,000 * 0.5 = 5,000
            {
                id: 'l_a',
                coach_id: 'coach_a',
                lesson_date: '2026-11-06T10:00:00+09:00',
                price: 10000,
                lesson_masters: { id: 'lm1', name: '通常', unit_price: 10000, is_trial: false },
            },
            // コーチB (override 0.7000001, 経費4,000) -> 7,000 + 4,000 = 11,000
            {
                id: 'l_b',
                coach_id: 'coach_b',
                lesson_date: '2026-11-07T10:00:00+09:00',
                price: 14000,
                expense_reimbursement: 4000,
                lesson_masters: { id: 'lm1', name: '通常', unit_price: 10000, is_trial: false },
            },
        ]

        const row = aggregateMonthlyGrossProfitReport({
            monthRange: nov,
            payments,
            refunds,
            lessons,
            coaches,
            generatedAt: new Date('2026-12-01T09:00:00+09:00'),
        })
        assert.equal(row.confirmedTotalSales, 220000)
        assert.equal(row.coachRewardTotal, 16000)
        assert.equal(row.grossProfit, 204000)
        assert.equal(row.grossProfitRateDisplay, '92.7%')
        assert.deepEqual(formatMonthlyGrossProfitRowValues(row), [
            '2026-11',
            220000,
            16000,
            204000,
            '92.7%',
            '2026-12-01 09:00:00',
        ])

        const sheets = new InMemorySheetsMock()
        sheets.sheetTitles.add('週次売上')
        sheets.rowsBySheet.set('週次売上', [['週開始日'], ['2026-11-09']])

        const w1 = await writeMonthlyGrossProfitReportToSheet({
            report: row,
            spreadsheetIdOrUrl: DEFAULT_SALES_REPORT_SPREADSHEET_ID,
            sheetsClient: sheets,
        })
        assert.equal(w1.action, 'appended')
        assert.equal(w1.rowNumber, 2)
        assert.deepEqual(sheets.rowsBySheet.get(MONTHLY_GROSS_PROFIT_SHEET_TITLE)?.[0], [
            ...MONTHLY_GROSS_PROFIT_HEADERS,
        ])

        const w2 = await writeMonthlyGrossProfitReportToSheet({
            report: { ...row, grossProfit: 200000 },
            spreadsheetIdOrUrl: DEFAULT_SALES_REPORT_SPREADSHEET_ID,
            sheetsClient: sheets,
        })
        assert.equal(w2.action, 'updated')
        assert.equal(w2.rowNumber, 2)
        assert.equal(sheets.rowsBySheet.get(MONTHLY_GROSS_PROFIT_SHEET_TITLE)?.length, 2)
        assert.deepEqual(sheets.rowsBySheet.get('週次売上'), [['週開始日'], ['2026-11-09']])
    }

    // 5. Cron エンドポイント & vercel.json スケジュール検証
    {
        const origSecret = process.env.CRON_SECRET
        try {
            process.env.CRON_SECRET = 'unit_secret_xyz'
            assert.equal(
                isAuthorizedCronRequest(new Request('http://localhost/api/cron/monthly-gross-profit-report')),
                false
            )
            assert.equal(
                isAuthorizedCronRequest(
                    new Request('http://localhost/api/cron/monthly-gross-profit-report', {
                        headers: { authorization: 'Bearer unit_secret_xyz' },
                    })
                ),
                true
            )
            const res401 = await cronGetHandler(
                new Request('http://localhost/api/cron/monthly-gross-profit-report')
            )
            assert.equal(res401.status, 401)

            const res400 = await cronGetHandler(
                new Request('http://localhost/api/cron/monthly-gross-profit-report?month=2026-99', {
                    headers: { authorization: 'Bearer unit_secret_xyz' },
                })
            )
            assert.equal(res400.status, 400)
        } finally {
            if (origSecret === undefined) delete process.env.CRON_SECRET
            else process.env.CRON_SECRET = origSecret
        }

        const vercelJsonPath = path.resolve(process.cwd(), 'vercel.json')
        const vercelConfig = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8')) as {
            crons: Array<{ path: string; schedule: string }>
        }
        const weeklyCron = vercelConfig.crons.find((c) => c.path === '/api/cron/weekly-sales-report')
        const monthlyCron = vercelConfig.crons.find(
            (c) => c.path === '/api/cron/monthly-gross-profit-report'
        )
        assert.deepEqual(weeklyCron, {
            path: '/api/cron/weekly-sales-report',
            schedule: '30 19 * * 0',
        })
        assert.deepEqual(monthlyCron, {
            path: '/api/cron/monthly-gross-profit-report',
            schedule: '0 0 1 * *',
        })
    }

    console.log('ALL UNIT TESTS PASSED: monthly-gross-profit-report')
}

runTests().catch((err) => {
    console.error(err)
    process.exit(1)
})
