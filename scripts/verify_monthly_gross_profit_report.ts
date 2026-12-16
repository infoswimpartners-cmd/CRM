import assert from 'node:assert/strict'
import {
    DEFAULT_SALES_REPORT_SPREADSHEET_ID,
    MONTHLY_GROSS_PROFIT_HEADERS,
    MONTHLY_GROSS_PROFIT_SHEET_TITLE,
    aggregateMonthlyGrossProfitReport,
    formatGrossProfitRate,
    getMonthRangeJst,
    getPreviousMonthRangeJst,
    getRankLookbackRangeJst,
    normalizeMonthCell,
    parseYearMonthParam,
    writeMonthlyGrossProfitReportToSheet,
    type CoachProfileForReward,
    type LessonRecordForReward,
} from '../src/lib/monthly-gross-profit-report'
import type {
    NormalizedSucceededPayment,
    NormalizedSucceededRefund,
    SheetsClientLike,
} from '../src/lib/weekly-sales-report'
import { GET as cronGetHandler } from '../src/app/api/cron/monthly-gross-profit-report/route'

class InMemorySheetsMock implements SheetsClientLike {
    public sheetTitles = new Set<string>()
    public rowsBySheet = new Map<string, stringOrNumberRow[]>()

    public spreadsheets = {
        get: async ({ spreadsheetId }: { spreadsheetId: string }) => {
            assert.ok(spreadsheetId, 'spreadsheetId must be provided')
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
                requestBody: { values: (string | number)[][] }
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
                requestBody: { values: (string | number)[][] }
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

type stringOrNumberRow = (string | number)[]

function buildMockScenarioData(monthRange: ReturnType<typeof getMonthRangeJst>) {
    const coaches: CoachProfileForReward[] = [
        {
            id: 'coach_owner',
            full_name: '新吉 航大',
            email: 'shinshin980312kodai@gmail.com',
            role: 'admin',
            distant_reward_fee: 4000,
        },
        {
            id: 'coach_hq_admin',
            full_name: 'SWIM PARTNERS 本部',
            email: 'info.swimpartners@gmail.com',
            role: 'admin',
        },
        {
            id: 'coach_shinkichi_name_only',
            full_name: '新吉 航大',
            role: 'coach',
        },
        {
            id: 'coach_a',
            full_name: 'コーチA',
            role: 'coach',
            override_coach_rank: null,
            distant_reward_fee: 4000,
        },
        {
            id: 'coach_b',
            full_name: 'コーチB',
            role: 'coach',
            override_coach_rank: 0.7000001,
            distant_reward_fee: 0,
        },
    ]

    const payments: NormalizedSucceededPayment[] = [
        {
            id: 'ch_before',
            amount: 19000,
            paidAtUnix: monthRange.startUnix - 1,
        },
        {
            id: 'ch_1',
            amount: 19000,
            paidAtUnix: monthRange.startUnix, // 2026-11-01 00:00:00 JST
        },
        {
            id: 'ch_1', // 重複ID除外確認
            amount: 19000,
            paidAtUnix: monthRange.startUnix + 100,
        },
        {
            id: 'ch_2',
            amount: 36000,
            paidAtUnix: monthRange.startUnix + 3600,
        },
        {
            id: 'ch_3',
            amount: 6000,
            paidAtUnix: monthRange.startUnix + 86400,
        },
        {
            id: 'ch_4',
            amount: 158000,
            paidAtUnix: monthRange.startUnix + 300000,
        },
        {
            id: 'ch_5',
            amount: 11500,
            paidAtUnix: monthRange.endUnix, // 2026-11-30 23:59:59 JST
        },
        {
            id: 'ch_zero',
            amount: 0,
            paidAtUnix: monthRange.startUnix + 500,
        },
        {
            id: 'ch_after',
            amount: 10000,
            paidAtUnix: monthRange.endUnix + 1,
        },
    ]

    const refunds: NormalizedSucceededRefund[] = [
        {
            id: 're_1',
            amount: 6000,
            createdUnix: monthRange.startUnix + 10000,
            status: 'succeeded',
        },
        {
            id: 're_1', // 重複ID除外確認
            amount: 6000,
            createdUnix: monthRange.startUnix + 20000,
            status: 'succeeded',
        },
        {
            id: 're_2',
            amount: 4500,
            createdUnix: monthRange.endUnix,
            status: 'succeeded',
        },
        {
            id: 're_failed',
            amount: 3000,
            createdUnix: monthRange.startUnix + 5000,
            status: 'failed',
        },
        {
            id: 're_outside',
            amount: 10000,
            createdUnix: monthRange.endUnix + 1,
            status: 'succeeded',
        },
    ]

    // コーチAのランク算定用（前3ヶ月: 2026-08, 09, 10 に各15件 = 45件 → 月平均15.0件 → 55%）
    const lookbackLessons: LessonRecordForReward[] = []
    for (const [mIdx, ym] of [
        [0, '2026-08'],
        [1, '2026-09'],
        [2, '2026-10'],
    ] as const) {
        for (let i = 1; i <= 15; i++) {
            const day = String(i).padStart(2, '0')
            lookbackLessons.push({
                id: `lb_${ym}_${i}`,
                coach_id: 'coach_a',
                lesson_date: `${ym}-${day}T10:00:00+09:00`,
                price: 10000,
                status: 'scheduled',
                lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 10000, is_trial: false },
            })
        }
        // キャンセル済みレコード（平均本数に含めないことを確認）
        lookbackLessons.push({
            id: `lb_cancel_${mIdx}`,
            coach_id: 'coach_a',
            lesson_date: `${ym}-25T10:00:00+09:00`,
            price: 10000,
            status: 'cancelled',
            lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 10000, is_trial: false },
        })
    }
    // ルックバック期間外（2026-07-31 JST）
    lookbackLessons.push({
        id: 'lb_too_old',
        coach_id: 'coach_a',
        lesson_date: '2026-07-31T23:59:59+09:00',
        price: 10000,
        status: 'scheduled',
        lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 10000, is_trial: false },
    })

    const targetMonthLessons: LessonRecordForReward[] = [
        // 代表（新吉, role='admin'）-> 原価0円
        {
            id: 'l_owner_1',
            coach_id: 'coach_owner',
            lesson_date: '2026-11-02T10:00:00+09:00',
            price: 10000,
            status: 'scheduled',
            lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 10000, is_trial: false },
        },
        {
            id: 'l_owner_2',
            coach_id: 'coach_owner',
            lesson_date: '2026-11-03T10:00:00+09:00',
            price: 10000,
            final_reward_amount: 10000, // final_reward_amountがあっても代表は原価0円
            status: 'scheduled',
            lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 10000, is_trial: false },
        },
        // 本部admin -> 原価0円
        {
            id: 'l_hq_1',
            coach_id: 'coach_hq_admin',
            lesson_date: '2026-11-04T10:00:00+09:00',
            price: 9000,
            status: 'scheduled',
            lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 9000, is_trial: false },
        },
        // 名前に新吉を含むcoachロール防御確認 -> 原価0円
        {
            id: 'l_shinkichi_coach',
            coach_id: 'coach_shinkichi_name_only',
            lesson_date: '2026-11-04T15:00:00+09:00',
            price: 10000,
            final_reward_amount: 7000,
            status: 'scheduled',
            lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 10000, is_trial: false },
        },
        // コーチA (rate 0.55)
        // 1) 通常60分（JST月初境界ちょうど）: floor(10,000 * 0.55) = 5,500
        {
            id: 'l_a1',
            coach_id: 'coach_a',
            lesson_date: '2026-11-01T00:00:00+09:00',
            price: 10000,
            status: 'scheduled',
            lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 10000, is_trial: false },
        },
        // 2) プラン基準9,000 + ペア同時(+1,000) + 施設利用料(10,500 - 9,000 = 1,500): 4,950 + 1,000 + 1,500 = 7,450
        {
            id: 'l_a2',
            coach_id: 'coach_a',
            lesson_date: '2026-11-05T14:00:00+09:00',
            price: 10500,
            attendance_type: 'both',
            status: 'scheduled',
            lesson_masters: { id: 'lm_plan_60', name: '月4回60分', unit_price: 9000, is_trial: false },
            students: {
                id: 'stu_pair',
                full_name: 'ペア生徒',
                is_two_person_lesson: true,
                membership_types: {
                    id: 'mt_m4',
                    membership_type_lessons: [{ lesson_master_id: 'lm_plan_60', reward_price: 9000 }],
                },
            },
        },
        // 3) 通常60分 + 遠方手当(4,000) + 個別オプション手当(500): 5,500 + 4,000 + 500 = 10,000
        {
            id: 'l_a3',
            coach_id: 'coach_a',
            lesson_date: '2026-11-10T10:00:00+09:00',
            price: 10000,
            status: 'scheduled',
            lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 10000, is_trial: false },
            students: {
                id: 'stu_distant',
                full_name: '遠方生徒',
                is_default_distant_option: true,
                student_coaches: [{ coach_id: 'coach_a', option_reward_fee: 500 }],
            },
        },
        // 4) 体験60分（標準ランク）: 4,500
        {
            id: 'l_a4',
            coach_id: 'coach_a',
            lesson_date: '2026-11-15T11:00:00+09:00',
            price: 6000,
            status: 'scheduled',
            lesson_masters: { id: 'lm_trial_60', name: '初回体験（60分）', unit_price: 6000, is_trial: true },
        },
        // 5) 会員キャンセル（status='cancelled'）: 除外 = 0
        {
            id: 'l_a_cancelled',
            coach_id: 'coach_a',
            lesson_date: '2026-11-18T11:00:00+09:00',
            price: 10000,
            status: 'cancelled',
            lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 10000, is_trial: false },
        },
        // 6) 前日12時以降キャンセル報告（location='キャンセル', status='scheduled'）: 5,500
        {
            id: 'l_a5',
            coach_id: 'coach_a',
            lesson_date: '2026-11-20T15:00:00+09:00',
            price: 10000,
            location: 'キャンセル',
            status: 'scheduled',
            lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 10000, is_trial: false },
        },
        // 7) 翌月境界（2026-12-01 00:00:00 JST）: 除外 = 0
        {
            id: 'l_a_next_month',
            coach_id: 'coach_a',
            lesson_date: '2026-12-01T00:00:00+09:00',
            price: 10000,
            status: 'scheduled',
            lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 10000, is_trial: false },
        },
        // コーチB (override_coach_rank: 0.7000001)
        // 1) 体験60分（特殊ランク）: 5,000
        {
            id: 'l_b1',
            coach_id: 'coach_b',
            lesson_date: '2026-11-08T10:00:00+09:00',
            price: 6000,
            status: 'scheduled',
            lesson_masters: { id: 'lm_trial_60', name: '初回体験レッスン（60分）', unit_price: 6000, is_trial: true },
        },
        // 2) 体験90分（特殊ランク）: 7,000
        {
            id: 'l_b2',
            coach_id: 'coach_b',
            lesson_date: '2026-11-12T10:00:00+09:00',
            price: 9000,
            status: 'scheduled',
            lesson_masters: { id: 'lm_trial_90', name: '初回体験レッスン（90分）', unit_price: 9000, is_trial: true },
        },
        // 3) final_reward_amount 上書き: 8,050
        {
            id: 'l_b3',
            coach_id: 'coach_b',
            lesson_date: '2026-11-22T10:00:00+09:00',
            price: 10000,
            final_reward_amount: 8050,
            status: 'scheduled',
            lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 10000, is_trial: false },
        },
        // 4) 立替経費精算施設（JST月末境界ちょうど）: floor(10,000 * 0.7000001) + (14,000 - 10,000) = 11,000 (二重加算なし)
        {
            id: 'l_b4',
            coach_id: 'coach_b',
            lesson_date: '2026-11-30T23:59:59+09:00',
            price: 14000,
            facility_fee: 4000,
            expense_reimbursement: 4000,
            status: 'scheduled',
            lesson_masters: { id: 'lm_normal_60', name: '通常60分', unit_price: 10000, is_trial: false },
        },
    ]

    return {
        coaches,
        payments,
        refunds,
        lessons: [...lookbackLessons, ...targetMonthLessons],
    }
}

async function runVerification() {
    console.log('=== 月次粗利出力 自動処理 ローカル検証開始 ===\n')

    // -------------------------------------------------------------------------
    // 1. 対象月（前月1日 00:00:00 JST 〜 月末日 23:59:59.999 JST）および境界検証
    // -------------------------------------------------------------------------
    const dec1Run = new Date('2026-12-01T09:00:00+09:00')
    const novRange = getPreviousMonthRangeJst(dec1Run)
    assert.equal(novRange.yearMonth, '2026-11')
    assert.equal(novRange.monthStartDate, '2026-11-01')
    assert.equal(novRange.monthEndDate, '2026-11-30')
    assert.equal(novRange.startUtc.toISOString(), '2026-10-31T15:00:00.000Z')
    assert.equal(novRange.endUtc.toISOString(), '2026-11-30T14:59:59.999Z')

    const jan1Run = getPreviousMonthRangeJst(new Date('2027-01-01T09:00:00+09:00'))
    assert.equal(jan1Run.yearMonth, '2026-12')
    assert.equal(jan1Run.monthEndDate, '2026-12-31')

    const leapMar1Run = getPreviousMonthRangeJst(new Date('2028-03-01T09:00:00+09:00'))
    assert.equal(leapMar1Run.yearMonth, '2028-02')
    assert.equal(leapMar1Run.monthEndDate, '2028-02-29')

    const nonLeapMar1Run = getPreviousMonthRangeJst(new Date('2026-03-01T09:00:00+09:00'))
    assert.equal(nonLeapMar1Run.yearMonth, '2026-02')
    assert.equal(nonLeapMar1Run.monthEndDate, '2026-02-28')

    const lookback = getRankLookbackRangeJst(novRange)
    assert.equal(lookback.startUtc.toISOString(), '2026-07-31T15:00:00.000Z')
    assert.equal(lookback.endUtc.toISOString(), '2026-10-31T14:59:59.999Z')
    assert.equal(parseYearMonthParam('2026-11')?.yearMonth, '2026-11')
    assert.equal(parseYearMonthParam('2026-13'), null)

    console.log(
        `[OK] 1. JST月次境界算出: ${novRange.yearMonth} (${novRange.monthStartDate} 00:00:00 JST 〜 ${novRange.monthEndDate} 23:59:59 JST), 年跨ぎ/閏年検証済`
    )

    // -------------------------------------------------------------------------
    // 2. モックデータによる集計値と手計算の一致検証
    // -------------------------------------------------------------------------
    const { coaches, payments, refunds, lessons } = buildMockScenarioData(novRange)
    const report = aggregateMonthlyGrossProfitReport({
        monthRange: novRange,
        payments,
        refunds,
        lessons,
        coaches,
        generatedAt: dec1Run,
    })

    // 手計算:
    // 決済合計 = 19,000 + 36,000 + 6,000 + 158,000 + 11,500 = 230,500
    // 返金合計 = 6,000 + 4,500 = 10,500
    // 確定売上合計 = 230,500 - 10,500 = 220,000
    // 代表(新吉) + 本部admin + 新吉(coach防御) = 0
    // コーチA (rate 0.55) = 5,500 + 7,450 + 10,000 + 4,500 + 5,500 = 32,950
    // コーチB (rate 0.7000001) = 5,000 + 7,000 + 8,050 + 11,000 = 31,050
    // コーチ報酬合計 = 32,950 + 31,050 = 64,000
    // 粗利 = 220,000 - 64,000 = 156,000
    // 粗利率 = 156,000 / 220,000 * 100 = 70.909... -> 70.9%
    assert.equal(report.month, '2026-11')
    assert.equal(report.meta.grossPaidSales, 230500, '決済総額が手計算(230,500)と一致')
    assert.equal(report.meta.refundAmount, 10500, '返金総額が手計算(10,500)と一致')
    assert.equal(report.confirmedTotalSales, 220000, '確定売上合計が手計算(220,000)と一致')
    assert.equal(report.coachRewardTotal, 64000, 'コーチ報酬合計が手計算(64,000)と一致')
    assert.equal(report.grossProfit, 156000, '粗利が手計算(156,000)と一致')
    assert.equal(report.grossProfitRatePercent, 70.9, '粗利率数値が70.9と一致')
    assert.equal(report.grossProfitRateDisplay, '70.9%', '粗利率表記が70.9%と一致')
    assert.equal(report.generatedAt, '2026-12-01 09:00:00', '生成日時がJST表記であること')
    assert.equal(report.meta.ownerLessonCount, 4, '代表/adminレッスン4件が原価0円扱い')
    assert.equal(report.meta.nonOwnerLessonCount, 9, '外部コーチレッスン9件が集計対象')

    const coachABreakdown = report.meta.coachBreakdowns.find((b) => b.coachId === 'coach_a')
    const coachBBreakdown = report.meta.coachBreakdowns.find((b) => b.coachId === 'coach_b')
    const ownerBreakdown = report.meta.coachBreakdowns.find((b) => b.coachId === 'coach_owner')
    assert.equal(ownerBreakdown?.rewardTotal, 0, '代表（新吉）報酬原価は0円であること')
    assert.equal(coachABreakdown?.appliedRate, 0.55, 'コーチAの適用レートが0.55であること')
    assert.equal(coachABreakdown?.rewardTotal, 32950, 'コーチA報酬小計が手計算(32,950)と一致')
    assert.equal(coachBBreakdown?.rewardTotal, 31050, 'コーチB報酬小計が手計算(31,050)と一致')

    // ゼロ売上・マイナス粗利エッジケース確認
    assert.deepEqual(formatGrossProfitRate(0, -10000), { percent: null, display: '-' })
    assert.deepEqual(formatGrossProfitRate(50000, -10000), { percent: -20, display: '-20.0%' })

    console.log('[OK] 2. テストデータ集計値と手計算の一致検証:')
    console.table({
        月: report.month,
        確定売上合計: report.confirmedTotalSales,
        コーチ報酬合計: report.coachRewardTotal,
        粗利: report.grossProfit,
        粗利率: report.grossProfitRateDisplay,
        生成日時: report.generatedAt,
    })

    // -------------------------------------------------------------------------
    // 3. スプレッドシート出力・冪等性・既存「週次売上」非破壊の検証
    // -------------------------------------------------------------------------
    const mockSheets = new InMemorySheetsMock()
    const existingWeeklyRows: stringOrNumberRow[] = [
        ['週開始日', '週終了日', 'ストック売上', '新規体験売上', '単発売上', 'その他売上', '返金', '確定売上合計', '決済件数', '生成日時'],
        ['2026-11-09', '2026-11-15', 100000, 15000, 33000, 164200, 11000, 301200, 10, '2026-11-16 04:30:00'],
    ]
    mockSheets.sheetTitles.add('週次売上')
    mockSheets.rowsBySheet.set('週次売上', existingWeeklyRows.map((r) => [...r]))

    // 環境変数未設定時のデフォルトID確認（1JqQphNAOdYLLIfsefbsBSixUwSaLq87PTYbG4Qodzxk）
    const origSalesId = process.env.SALES_REPORT_SPREADSHEET_ID
    const origWeeklyId = process.env.WEEKLY_SALES_REPORT_SPREADSHEET_ID
    delete process.env.SALES_REPORT_SPREADSHEET_ID
    delete process.env.WEEKLY_SALES_REPORT_SPREADSHEET_ID
    try {
        const write1 = await writeMonthlyGrossProfitReportToSheet({
            report,
            sheetsClient: mockSheets,
        })
        assert.equal(write1.spreadsheetId, DEFAULT_SALES_REPORT_SPREADSHEET_ID)
        assert.equal(write1.sheetTitle, MONTHLY_GROSS_PROFIT_SHEET_TITLE)
        assert.equal(write1.action, 'appended')
        assert.equal(write1.rowNumber, 2)
    } finally {
        if (origSalesId !== undefined) process.env.SALES_REPORT_SPREADSHEET_ID = origSalesId
        if (origWeeklyId !== undefined) process.env.WEEKLY_SALES_REPORT_SPREADSHEET_ID = origWeeklyId
    }

    let monthlyRows = mockSheets.rowsBySheet.get(MONTHLY_GROSS_PROFIT_SHEET_TITLE)!
    assert.equal(monthlyRows.length, 2)
    assert.deepEqual(monthlyRows[0], [...MONTHLY_GROSS_PROFIT_HEADERS])
    assert.deepEqual(monthlyRows[1], [
        '2026-11',
        220000,
        64000,
        156000,
        '70.9%',
        '2026-12-01 09:00:00',
    ])

    // 同一月再実行（上書きで冪等）
    const updatedReport = {
        ...report,
        confirmedTotalSales: 225000,
        grossProfit: 161000,
        grossProfitRatePercent: 71.6,
        grossProfitRateDisplay: '71.6%',
        generatedAt: '2026-12-01 10:00:00',
    }
    const write2 = await writeMonthlyGrossProfitReportToSheet({
        report: updatedReport,
        spreadsheetIdOrUrl: DEFAULT_SALES_REPORT_SPREADSHEET_ID,
        sheetsClient: mockSheets,
    })
    assert.equal(write2.action, 'updated')
    assert.equal(write2.rowNumber, 2)
    monthlyRows = mockSheets.rowsBySheet.get(MONTHLY_GROSS_PROFIT_SHEET_TITLE)!
    assert.equal(monthlyRows.length, 2, '同月再実行で行が増えないこと')
    assert.equal(monthlyRows[1][1], 225000)
    assert.equal(monthlyRows[1][3], 161000)
    assert.equal(monthlyRows[1][4], '71.6%')

    // Google SheetsがA列を '2026/11/01' に日付変換した場合の冪等性確認
    monthlyRows[1][0] = '2026/11/01'
    assert.equal(normalizeMonthCell('2026/11/01'), '2026-11')
    const write2b = await writeMonthlyGrossProfitReportToSheet({
        report,
        sheetsClient: mockSheets,
    })
    assert.equal(write2b.action, 'updated')
    assert.equal(write2b.rowNumber, 2)
    assert.equal(mockSheets.rowsBySheet.get(MONTHLY_GROSS_PROFIT_SHEET_TITLE)!.length, 2)

    // 翌月分（2026-12） -> 3行目に新規追記
    const decReport = aggregateMonthlyGrossProfitReport({
        monthRange: jan1Run,
        payments: [],
        refunds: [],
        lessons: [],
        coaches,
        generatedAt: new Date('2027-01-01T09:00:00+09:00'),
    })
    const write3 = await writeMonthlyGrossProfitReportToSheet({
        report: decReport,
        sheetsClient: mockSheets,
    })
    assert.equal(write3.action, 'appended')
    assert.equal(write3.rowNumber, 3)
    assert.equal(mockSheets.rowsBySheet.get(MONTHLY_GROSS_PROFIT_SHEET_TITLE)!.length, 3)

    // 既存「週次売上」タブが無変更であること
    assert.deepEqual(mockSheets.rowsBySheet.get('週次売上'), existingWeeklyRows)

    console.log(
        '[OK] 3. スプレッドシート出力・冪等性・既存「週次売上」非破壊検証: 初回追記(Row 2) → 同月上書き(Row 2) → 日付セル変換後上書き(Row 2) → 翌月追記(Row 3) / 週次売上タブ無変更'
    )

    // -------------------------------------------------------------------------
    // 4. Cron エンドポイント認証・パラメータ検証
    // -------------------------------------------------------------------------
    const originalCronSecret = process.env.CRON_SECRET
    try {
        process.env.CRON_SECRET = 'test_monthly_cron_secret_123'

        const resNoAuth = await cronGetHandler(
            new Request('http://localhost:3000/api/cron/monthly-gross-profit-report')
        )
        assert.equal(resNoAuth.status, 401)

        const resWrongAuth = await cronGetHandler(
            new Request('http://localhost:3000/api/cron/monthly-gross-profit-report', {
                headers: { authorization: 'Bearer wrong_secret' },
            })
        )
        assert.equal(resWrongAuth.status, 401)

        const resInvalidMonth = await cronGetHandler(
            new Request('http://localhost:3000/api/cron/monthly-gross-profit-report?month=2026-13', {
                headers: { authorization: 'Bearer test_monthly_cron_secret_123' },
            })
        )
        assert.equal(resInvalidMonth.status, 400)

        delete process.env.CRON_SECRET
        const resNoSecret = await cronGetHandler(
            new Request('http://localhost:3000/api/cron/monthly-gross-profit-report', {
                headers: { authorization: 'Bearer ' },
            })
        )
        assert.equal(resNoSecret.status, 401)
    } finally {
        if (originalCronSecret === undefined) {
            delete process.env.CRON_SECRET
        } else {
            process.env.CRON_SECRET = originalCronSecret
        }
    }

    console.log('[OK] 4. エンドポイント認証・パラメータ検証: 401 / 400 すべて正常遮断')
    console.log('\n=== 月次粗利出力 全ローカル検証が完了しました ===')
}

runVerification().catch((err) => {
    console.error('検証エラー:', err)
    process.exit(1)
})
