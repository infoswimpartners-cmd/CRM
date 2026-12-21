import assert from 'node:assert/strict'
import {
    inferMembershipLimits,
    normalizeMembershipLimits,
} from '../../src/lib/membership-utils'
import { isStockMembershipType } from '../../src/lib/weekly-sales-report'
import {
    getTicketPriceIdFromMembershipName,
    STRIPE_PRICES,
} from '../../src/lib/constants'
import { PRICING_DATA } from '../../src/lib/site/site-data'
import {
    calculatePaidConversionMetrics,
    classifyPaidMembershipCategory,
} from '../../src/lib/paid-conversion-analytics'

function testMembershipRolloverAndStockRules() {
    // 1. 新設 月1回プラン（60分）: 枠1回・振替翌月末まで1回
    assert.deepEqual(inferMembershipLimits('月1回プラン（60分）'), {
        monthlyLessonLimit: 1,
        maxRolloverLimit: 1,
    })
    assert.deepEqual(
        normalizeMembershipLimits({
            name: '月1回プラン（60分）',
            monthly_lesson_limit: 1,
            max_rollover_limit: 1,
        }),
        { limit: 1, maxRollover: 1 }
    )
    assert.deepEqual(
        normalizeMembershipLimits({
            name: '月1回プラン（60分）',
            monthly_lesson_limit: 0,
            max_rollover_limit: 0,
        }),
        { limit: 1, maxRollover: 1 }
    )

    // 2. 既存特例プラン保護（DB設定の繰越0を勝手に変更しない）
    assert.deepEqual(
        normalizeMembershipLimits({
            name: '月1回プラン【60分】（特例）',
            monthly_lesson_limit: 1,
            max_rollover_limit: 0,
        }),
        { limit: 1, maxRollover: 0 }
    )

    // 3. 多桁誤爆防止（11回/21回に月1回ルールが誤適用されないこと）
    assert.deepEqual(inferMembershipLimits('月11回プラン（60分）'), {
        monthlyLessonLimit: 0,
        maxRolloverLimit: 0,
    })

    // 4. 週次売上レポートでのストック分類
    assert.equal(
        isStockMembershipType({ id: 'm1-test', name: '月1回プラン（60分）', monthly_lesson_limit: 1 }),
        true
    )
    assert.equal(
        isStockMembershipType({ id: 'single-test', name: '単発プラン', monthly_lesson_limit: 0 }),
        false
    )

    // 5. Stripe チケット価格解決 & テスト定期課金定数
    assert.equal(
        getTicketPriceIdFromMembershipName('月1回プラン（60分）', 60),
        STRIPE_PRICES.TICKETS.VISITOR_60
    )
    assert.ok(STRIPE_PRICES.SUBSCRIPTIONS.M1_60_TEST.startsWith('price_'))
    assert.ok(STRIPE_PRICES.PAYMENT_LINKS.M1_60_TEST.startsWith('https://buy.stripe.com/test_'))
}

function testPricingDataIntegrity() {
    // 階段：体験¥6,000 → 月1回¥10,000 → 月2回¥19,000 → 月4回¥36,000
    assert.equal(PRICING_DATA.trial.price, 6000)

    const m1 = PRICING_DATA.monthlyPlans.find((p) => p.id === 'monthly-60-1')
    const m2 = PRICING_DATA.monthlyPlans.find((p) => p.id === 'monthly-60-2')
    const m4 = PRICING_DATA.monthlyPlans.find((p) => p.id === 'monthly-60-4')
    assert.ok(m1, '月1回・60分プランが PRICING_DATA.monthlyPlans に存在すること')
    assert.equal(m1.monthlyPrice, 10000)
    assert.equal(m1.frequencyLabel, '月1回')
    assert.equal(m1.durationLabel, '60分コース')
    assert.equal(m1.transferRule, '翌月末まで1回振替可')

    // 既存プラン料金不変チェック
    assert.equal(m2?.monthlyPrice, 19000)
    assert.equal(m4?.monthlyPrice, 36000)
    assert.equal(PRICING_DATA.monthlyPlans.find((p) => p.id === 'monthly-90-2')?.monthlyPrice, 27000)
    assert.equal(PRICING_DATA.monthlyPlans.find((p) => p.id === 'monthly-90-4')?.monthlyPrice, 52000)
    assert.equal(PRICING_DATA.spotPlans.find((p) => p.id === 'spot-60')?.price, 10000)
    assert.equal(PRICING_DATA.spotSystemFeeYearly, 3300)

    // 旧料金の混入ゼロチェック
    const serialized = JSON.stringify(PRICING_DATA)
    for (const forbidden of ['38500', '38,500', '24200', '24,200', '14300', '14,300', '16500', '16,500']) {
        assert.ok(!serialized.includes(forbidden), `旧料金 ${forbidden} が含まれていないこと`)
    }
}

function testPaidConversionAnalytics() {
    // 区分分類テスト
    assert.equal(
        classifyPaidMembershipCategory({ name: '月1回プラン（60分）', monthly_lesson_limit: 1 }),
        'monthly_1'
    )
    assert.equal(
        classifyPaidMembershipCategory({ name: '月2回プラン（60分）', monthly_lesson_limit: 2 }),
        'monthly_2'
    )
    assert.equal(
        classifyPaidMembershipCategory({ name: '単発プラン', monthly_lesson_limit: 0 }),
        'single'
    )

    // 集計テスト（テスト会員0035除外・有料転換率 = (月会員 + 単発入会) / 体験者数）
    const result = calculatePaidConversionMetrics({
        selectedYear: 2026,
        students: [
            // テスト会員0035（必ず除外されること）
            {
                id: 'test-0035',
                full_name: 'テスト太郎',
                student_number: '0035',
                status: 'active',
                created_at: '2026-01-10T00:00:00Z',
                membership: { name: '月1回プラン（60分）', monthly_lesson_limit: 1, fee: 10000 },
            },
            // 月1回会員（2026年3月体験 → 転換済）
            {
                id: 's1',
                full_name: '会員A',
                student_number: '0101',
                status: 'active',
                created_at: '2026-03-01T00:00:00Z',
                membership: { name: '月1回プラン（60分）', monthly_lesson_limit: 1, fee: 10000 },
            },
            // 月2回会員（2026年3月体験 → 転換済）
            {
                id: 's2',
                full_name: '会員B',
                student_number: '0102',
                status: 'active',
                created_at: '2026-03-05T00:00:00Z',
                membership: { name: '月2回プラン（60分）', monthly_lesson_limit: 2, fee: 19000 },
            },
            // 単発会員（2026年3月体験 → 転換済）
            {
                id: 's3',
                full_name: '会員C',
                student_number: '0103',
                status: 'active',
                created_at: '2026-03-10T00:00:00Z',
                membership: { name: '単発プラン', monthly_lesson_limit: 0, fee: 3300 },
            },
            // 未転換（2026年3月体験のみ）
            {
                id: 's4',
                full_name: '体験D',
                student_number: '0104',
                status: 'trial_done',
                created_at: '2026-03-12T00:00:00Z',
                membership: null,
            },
            // 2025年体験 → 月4回会員（累計のみ計上・2026年次には含まれない）
            {
                id: 's5',
                full_name: '会員E',
                student_number: '0105',
                status: 'active',
                created_at: '2025-11-01T00:00:00Z',
                membership: { name: '月4回プラン（60分）', monthly_lesson_limit: 4, fee: 36000 },
            },
            // 問い合わせのみ（未体験：母数に含めない）
            {
                id: 's6',
                full_name: '見込F',
                student_number: '0106',
                status: 'inquired',
                created_at: '2026-03-15T00:00:00Z',
                membership: null,
            },
        ],
        trialLessons: [
            { student_id: 'test-0035', lesson_date: '2026-03-01T09:00:00Z', is_trial: true },
            { student_id: 's1', lesson_date: '2026-03-02T09:00:00Z', is_trial: true },
            { student_id: 's2', lesson_date: '2026-03-06T09:00:00Z', is_trial: true },
            { student_id: 's3', lesson_date: '2026-03-11T09:00:00Z', is_trial: true },
            { student_id: 's4', lesson_date: '2026-03-13T09:00:00Z', is_trial: true },
            { student_id: 's5', lesson_date: '2025-11-05T09:00:00Z', is_trial: true },
        ],
    })

    assert.equal(result.excludedTestStudentCount, 1)

    // 2026年：体験4名（s1,s2,s3,s4）中、月会員2名（月1回1＋月2回1）＋単発1名＝3名 → 75.0%
    assert.equal(result.yearly.trialCount, 4)
    assert.equal(result.yearly.monthlyMemberCount, 2)
    assert.equal(result.yearly.monthly1Count, 1)
    assert.equal(result.yearly.monthly2Count, 1)
    assert.equal(result.yearly.singleMemberCount, 1)
    assert.equal(result.yearly.paidTotalCount, 3)
    assert.equal(result.yearly.unconvertedCount, 1)
    assert.equal(result.yearly.paidConversionRate, 75.0)
    assert.equal(result.yearly.monthlyConversionRate, 50.0)
    assert.equal(result.yearly.singleConversionRate, 25.0)

    // 全期間累計：体験5名中、月会員3名＋単発1名＝4名 → 80.0%
    assert.equal(result.cumulative.trialCount, 5)
    assert.equal(result.cumulative.paidTotalCount, 4)
    assert.equal(result.cumulative.paidConversionRate, 80.0)

    // 月別推移（3月）
    const march = result.monthlyTrend.find((m) => m.month === 3)
    assert.equal(march?.trialCount, 4)
    assert.equal(march?.monthly1Count, 1)
    assert.equal(march?.paidTotalCount, 3)
    assert.equal(march?.paidConversionRate, 75.0)

    // 在籍構成：active 4名（テスト0035除外）うち月会員3名（月1回1＋月2回1＋月4回1）、単発1名 → ストック比率 75.0%
    assert.equal(result.activeBreakdown.totalActive, 4)
    assert.equal(result.activeBreakdown.monthly1Count, 1)
    assert.equal(result.activeBreakdown.singleCount, 1)
    assert.equal(result.activeBreakdown.stockRatio, 75.0)

    // 0件除算ガード
    const emptyRes = calculatePaidConversionMetrics({
        selectedYear: 2026,
        students: [],
        trialLessons: [],
    })
    assert.equal(emptyRes.yearly.paidConversionRate, 0)
    assert.equal(emptyRes.cumulative.paidConversionRate, 0)
    assert.equal(emptyRes.activeBreakdown.stockRatio, 0)
}

testMembershipRolloverAndStockRules()
testPricingDataIntegrity()
testPaidConversionAnalytics()
console.log('✅ All monthly-1-plan & paid-conversion-analytics unit tests passed!')
