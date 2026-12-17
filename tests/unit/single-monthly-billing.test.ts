import assert from 'node:assert/strict'
import type Stripe from 'stripe'

// 完全オフライン実行のため、ダミー環境変数を設定する（実通信はモックfetchで完全遮断）
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mock-supabase.local'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key'
process.env.STRIPE_SECRET_KEY_TEST = 'sk_test_mock_0035'

import {
    filterBillableLessonsForStudent,
    getJstBillingWindow,
    inspectCustomerExistingInvoices,
    isAnnualSingleSubscriptionStudent,
    runSingleMemberMonthlyBilling,
    type SingleBillingLessonRecord,
} from '../../src/lib/single-monthly-billing'

// ============================================================
// テスト専用フィクスチャ定数（会員番号0035: テスト太郎 および架空ダミー値のみ使用）
// ============================================================
const TEST_STUDENT_ID = 'e0fcec0b-b5ae-47a9-ab50-632a206d8aff'
const TEST_STUDENT_NUMBER = '0035'
const TEST_STUDENT_NAME = 'テスト太郎'
const TEST_CUSTOMER_ID = 'cus_TtK6m51VAipyi7'
const TEST_SUBSCRIPTION_ID = 'sub_test_annual_0035'

interface MockScheduleRecord {
    id: string
    student_id: string
    start_time: string
    is_overage: boolean
    stripe_invoice_id: string | null
    stripe_invoice_item_id: string | null
    billing_status?: string | null
    payment_intent_id?: string | null
    notification_sent_at?: string | null
}

interface MockSupabaseState {
    lessons: SingleBillingLessonRecord[]
    schedules: MockScheduleRecord[]
    failLessonsUpdateForIds?: Set<string>
    requests: Array<{
        method: string
        table: string
        url: string
        searchParams: URLSearchParams
        body: any
    }>
}

/**
 * PostgREST リクエストをオフラインで処理するモック fetch インストーラ
 */
async function withMockSupabaseFetch<T>(
    state: MockSupabaseState,
    fn: () => Promise<T>
): Promise<T> {
    const originalFetch = globalThis.fetch

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
        if (!rawUrl.startsWith('https://mock-supabase.local/rest/v1/')) {
            throw new Error(`テスト中の予期しない外部通信を遮断しました: ${rawUrl}`)
        }

        const url = new URL(rawUrl)
        const table = url.pathname.replace('/rest/v1/', '')
        const method = (init?.method || 'GET').toUpperCase()
        const rawBody = typeof init?.body === 'string' ? JSON.parse(init.body) : null

        state.requests.push({
            method,
            table,
            url: rawUrl,
            searchParams: url.searchParams,
            body: rawBody,
        })

        // GET /lessons
        if (method === 'GET' && table === 'lessons') {
            let rows = [...state.lessons]

            // lesson_date フィルタ（gte / lte）
            for (const expr of url.searchParams.getAll('lesson_date')) {
                if (expr.startsWith('gte.')) {
                    const minMs = new Date(expr.slice(4)).getTime()
                    rows = rows.filter((r) => new Date(r.lesson_date).getTime() >= minMs)
                } else if (expr.startsWith('lte.')) {
                    const maxMs = new Date(expr.slice(4)).getTime()
                    rows = rows.filter((r) => new Date(r.lesson_date).getTime() <= maxMs)
                }
            }

            // student_id フィルタ（in / eq）
            const studentFilter = url.searchParams.get('student_id')
            if (studentFilter?.startsWith('in.(') && studentFilter.endsWith(')')) {
                const allowed = new Set(studentFilter.slice(4, -1).split(',').filter(Boolean))
                rows = rows.filter((r) => r.student_id !== null && allowed.has(r.student_id))
            } else if (studentFilter?.startsWith('eq.')) {
                const target = studentFilter.slice(3)
                rows = rows.filter((r) => r.student_id === target)
            }

            // id フィルタ（in / eq）
            const idFilter = url.searchParams.get('id')
            if (idFilter?.startsWith('in.(') && idFilter.endsWith(')')) {
                const allowed = new Set(idFilter.slice(4, -1).split(',').filter(Boolean))
                rows = rows.filter((r) => allowed.has(r.id))
            } else if (idFilter?.startsWith('eq.')) {
                const target = idFilter.slice(3)
                rows = rows.filter((r) => r.id === target)
            }

            // 昇順ソート
            rows.sort((a, b) => new Date(a.lesson_date).getTime() - new Date(b.lesson_date).getTime())

            return new Response(JSON.stringify(rows), {
                status: 200,
                headers: { 'content-type': 'application/json' },
            })
        }

        // PATCH /lessons
        if (method === 'PATCH' && table === 'lessons') {
            const idFilter = url.searchParams.get('id')
            const targetId = idFilter?.startsWith('eq.') ? idFilter.slice(3) : null

            if (targetId && state.failLessonsUpdateForIds?.has(targetId)) {
                return new Response(
                    JSON.stringify({
                        message: 'モックDB更新エラー: lessons更新失敗',
                        code: '50000',
                        details: null,
                        hint: null,
                    }),
                    {
                        status: 500,
                        headers: { 'content-type': 'application/json' },
                    }
                )
            }

            const updated: SingleBillingLessonRecord[] = []
            for (const row of state.lessons) {
                if (!targetId || row.id === targetId) {
                    Object.assign(row, rawBody)
                    updated.push(row)
                }
            }

            return new Response(JSON.stringify(updated), {
                status: 200,
                headers: { 'content-type': 'application/json' },
            })
        }

        // PATCH /lesson_schedules
        if (method === 'PATCH' && table === 'lesson_schedules') {
            let matched = [...state.schedules]

            const itemFilter = url.searchParams.get('stripe_invoice_item_id')
            if (itemFilter?.startsWith('eq.')) {
                const val = itemFilter.slice(3)
                matched = matched.filter((s) => s.stripe_invoice_item_id === val)
            }

            const studentFilter = url.searchParams.get('student_id')
            if (studentFilter?.startsWith('eq.')) {
                const val = studentFilter.slice(3)
                matched = matched.filter((s) => s.student_id === val)
            }

            const overageFilter = url.searchParams.get('is_overage')
            if (overageFilter === 'eq.true') {
                matched = matched.filter((s) => s.is_overage === true)
            }

            const invFilter = url.searchParams.get('stripe_invoice_id')
            if (invFilter === 'is.null') {
                matched = matched.filter((s) => s.stripe_invoice_id === null)
            }

            for (const expr of url.searchParams.getAll('start_time')) {
                if (expr.startsWith('gte.')) {
                    const minMs = new Date(expr.slice(4)).getTime()
                    matched = matched.filter((s) => new Date(s.start_time).getTime() >= minMs)
                } else if (expr.startsWith('lte.')) {
                    const maxMs = new Date(expr.slice(4)).getTime()
                    matched = matched.filter((s) => new Date(s.start_time).getTime() <= maxMs)
                }
            }

            for (const row of matched) {
                Object.assign(row, rawBody)
            }

            return new Response(JSON.stringify(matched.map((s) => ({ ...s }))), {
                status: 200,
                headers: { 'content-type': 'application/json' },
            })
        }

        throw new Error(`未対応のモックSupabaseリクエスト: ${method} ${table}`)
    }) as typeof fetch

    try {
        return await fn()
    } finally {
        globalThis.fetch = originalFetch
    }
}

interface MockStripeOptions {
    subscriptionById?: Record<string, any>
    subscriptionErrorById?: Record<string, Error>
    invoicesList?: any[]
    lineItemsByInvoiceId?: Record<string, any[]>
    invoiceItemsById?: Record<string, any>
    invoiceItemErrorById?: Record<string, Error>
    customerById?: Record<string, any>
    paymentMethodsByCustomer?: Record<string, any[]>
    finalizeError?: Error
    finalizeResult?: (draftId: string) => any
    payResult?: (invoiceId: string) => any
}

/**
 * Stripe クライアントの完全インメモリモックを生成する
 */
function createMockStripeClient(opts: MockStripeOptions = {}) {
    const callLog: Array<{ api: string; args: any[] }> = []
    let createdItemSeq = 0

    const mockClient = {
        subscriptions: {
            retrieve: async (id: string) => {
                callLog.push({ api: 'subscriptions.retrieve', args: [id] })
                if (opts.subscriptionErrorById?.[id]) {
                    throw opts.subscriptionErrorById[id]
                }
                const sub = opts.subscriptionById?.[id]
                if (!sub) {
                    throw new Error(`No such subscription: ${id}`)
                }
                return sub
            },
        },
        invoices: {
            list: async (params: any) => {
                callLog.push({ api: 'invoices.list', args: [params] })
                return { data: opts.invoicesList || [] }
            },
            listLineItems: async (invoiceId: string, params?: any) => {
                callLog.push({ api: 'invoices.listLineItems', args: [invoiceId, params] })
                return {
                    data: opts.lineItemsByInvoiceId?.[invoiceId] || [],
                    has_more: false,
                }
            },
            create: async (params: any, reqOpts?: any) => {
                callLog.push({ api: 'invoices.create', args: [params, reqOpts] })
                return {
                    id: 'in_mock_draft_0035',
                    status: 'draft',
                    ...params,
                }
            },
            finalizeInvoice: async (invoiceId: string, params?: any) => {
                callLog.push({ api: 'invoices.finalizeInvoice', args: [invoiceId, params] })
                if (opts.finalizeError) {
                    throw opts.finalizeError
                }
                if (opts.finalizeResult) {
                    return opts.finalizeResult(invoiceId)
                }
                return {
                    id: invoiceId,
                    status: 'open',
                    hosted_invoice_url: `https://invoice.stripe.com/i/mock/${invoiceId}`,
                    payments: { data: [] },
                }
            },
            pay: async (invoiceId: string, params?: any) => {
                callLog.push({ api: 'invoices.pay', args: [invoiceId, params] })
                if (opts.payResult) {
                    return opts.payResult(invoiceId)
                }
                return {
                    id: invoiceId,
                    status: 'paid',
                    hosted_invoice_url: `https://invoice.stripe.com/i/mock/${invoiceId}`,
                    payments: {
                        data: [
                            {
                                payment: {
                                    payment_intent: 'pi_mock_default_0035',
                                },
                            },
                        ],
                    },
                }
            },
            del: async (invoiceId: string) => {
                callLog.push({ api: 'invoices.del', args: [invoiceId] })
                return { id: invoiceId, deleted: true }
            },
        },
        invoiceItems: {
            retrieve: async (id: string) => {
                callLog.push({ api: 'invoiceItems.retrieve', args: [id] })
                if (opts.invoiceItemErrorById?.[id]) {
                    throw opts.invoiceItemErrorById[id]
                }
                const item = opts.invoiceItemsById?.[id]
                if (!item) {
                    const err: any = new Error(`No such invoiceitem: ${id}`)
                    err.statusCode = 404
                    throw err
                }
                return item
            },
            create: async (params: any, reqOpts?: any) => {
                callLog.push({ api: 'invoiceItems.create', args: [params, reqOpts] })
                createdItemSeq += 1
                return {
                    id: `ii_mock_new_${createdItemSeq}`,
                    ...params,
                }
            },
            del: async (id: string) => {
                callLog.push({ api: 'invoiceItems.del', args: [id] })
                return { id, deleted: true }
            },
        },
        customers: {
            retrieve: async (id: string) => {
                callLog.push({ api: 'customers.retrieve', args: [id] })
                return (
                    opts.customerById?.[id] || {
                        id,
                        metadata: {},
                        invoice_settings: { default_payment_method: 'pm_mock_0035' },
                    }
                )
            },
            update: async (id: string, params: any) => {
                callLog.push({ api: 'customers.update', args: [id, params] })
                return { id, ...params }
            },
        },
        paymentMethods: {
            list: async (params: any) => {
                callLog.push({ api: 'paymentMethods.list', args: [params] })
                return {
                    data: opts.paymentMethodsByCustomer?.[params.customer] || [
                        { id: 'pm_mock_0035', type: 'card' },
                    ],
                }
            },
        },
    }

    return {
        stripeClient: mockClient as unknown as Stripe,
        callLog,
    }
}

/**
 * テスト太郎（0035）用のレッスンレコード生成ヘルパー
 */
function makeTestLesson(overrides: Partial<SingleBillingLessonRecord> = {}): SingleBillingLessonRecord {
    return {
        id: 'les_0035_default',
        student_id: TEST_STUDENT_ID,
        lesson_date: '2026-11-10T03:00:00.000Z', // JST 2026-11-10 12:00
        location: 'テストプール',
        price: 10000,
        billing_price: 10000,
        final_billing_amount: 10000,
        stripe_invoice_item_id: null,
        status: 'scheduled',
        cancelled_at: null,
        cancel_penalty: false,
        lesson_master: { name: '個人レッスン60分', is_trial: false },
        student: {
            id: TEST_STUDENT_ID,
            full_name: TEST_STUDENT_NAME,
            student_number: TEST_STUDENT_NUMBER,
            status: 'active',
            is_bank_transfer: false,
            stripe_customer_id: TEST_CUSTOMER_ID,
            stripe_subscription_id: TEST_SUBSCRIPTION_ID,
            membership: { id: '2216b191-41cb-467d-bcea-ea27191f6f01', name: '単発', fee: 3300 },
        },
        ...overrides,
    }
}

// ============================================================
// テストスイート本体
// ============================================================
async function runTests() {
    // --------------------------------------------------------
    // 1. JST境界・実行日判定
    // --------------------------------------------------------
    {
        // JST 1日〜4日は isEligibleDay = false、5日〜末日は true
        for (const day of [1, 2, 3, 4]) {
            const w = getJstBillingWindow(new Date(`2026-12-0${day}T12:00:00+09:00`))
            assert.equal(w.jstDay, day)
            assert.equal(w.isEligibleDay, false, `JST ${day}日は実行対象外であること`)
        }
        for (const day of ['05', '15', '31']) {
            const w = getJstBillingWindow(new Date(`2026-12-${day}T12:00:00+09:00`))
            assert.equal(w.isEligibleDay, true, `JST ${day}日は実行対象であること`)
        }

        // 2026年1月実行時は前年2025年12月が対象
        const janWindow = getJstBillingWindow(new Date('2026-01-05T00:00:00+09:00'))
        assert.equal(janWindow.prevYear, 2025)
        assert.equal(janWindow.prevMonth, 12)
        assert.equal(janWindow.billingYearMonth, '2025-12')
        assert.equal(janWindow.prevMonthStartIso, '2025-11-30T15:00:00.000Z')
        assert.equal(janWindow.prevMonthEndIso, '2025-12-31T14:59:59.999Z')
        assert.equal(janWindow.currentMonthStartIso, '2025-12-31T15:00:00.000Z')

        // 閏年（2024年3月実行 → 2024年2月は29日まで）と平年（2025年3月実行 → 2025年2月は28日まで）
        const leapWindow = getJstBillingWindow(new Date('2024-03-05T09:00:00+09:00'))
        assert.equal(leapWindow.billingYearMonth, '2024-02')
        assert.equal(leapWindow.prevMonthStartIso, '2024-01-31T15:00:00.000Z')
        assert.equal(leapWindow.prevMonthEndIso, '2024-02-29T14:59:59.999Z')

        const nonLeapWindow = getJstBillingWindow(new Date('2025-03-05T09:00:00+09:00'))
        assert.equal(nonLeapWindow.billingYearMonth, '2025-02')
        assert.equal(nonLeapWindow.prevMonthEndIso, '2025-02-28T14:59:59.999Z')

        // 小の月（2026年12月実行 → 11月30日まで）
        const novWindow = getJstBillingWindow(new Date('2026-12-08T18:00:00+09:00'))
        assert.equal(novWindow.billingYearMonth, '2026-11')
        assert.equal(novWindow.prevMonthStartIso, '2026-10-31T15:00:00.000Z')
        assert.equal(novWindow.prevMonthEndIso, '2026-11-30T14:59:59.999Z')

        // force: false で JST 4日は skippedReason: 'before_billing_day'
        const { stripeClient } = createMockStripeClient()
        const stateDay4: MockSupabaseState = { lessons: [makeTestLesson()], schedules: [], requests: [] }
        const resDay4 = await withMockSupabaseFetch(stateDay4, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-04T23:59:59+09:00'),
                force: false,
                stripeClient,
            })
        )
        assert.equal(resDay4.success, true)
        assert.equal(resDay4.skippedReason, 'before_billing_day')
        assert.equal(stateDay4.requests.length, 0, '1〜4日スキップ時はDB照会すら行われないこと')

        // force: true 指定時は JST 1〜4日でもスキップされずに処理されること
        const mockForce = createMockStripeClient({
            subscriptionById: {
                [TEST_SUBSCRIPTION_ID]: {
                    id: TEST_SUBSCRIPTION_ID,
                    status: 'active',
                    items: { data: [{ price: { recurring: { interval: 'year' } } }] },
                },
            },
        })
        const resForceDay1 = await withMockSupabaseFetch(stateDay4, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-01T00:00:00+09:00'),
                force: true,
                dryRun: true,
                stripeClient: mockForce.stripeClient,
            })
        )
        assert.equal(resForceDay1.skippedReason, undefined)
        assert.equal(resForceDay1.results[0].status, 'dry_run')

        // JST境界のレッスン取込確認（当月1日 00:00:00 JST と前々月末日は除外）
        const stateBoundary: MockSupabaseState = {
            lessons: [
                makeTestLesson({ id: 'les_oct_end', lesson_date: '2026-10-31T14:59:59.999Z' }), // JST 10/31 23:59:59.999 -> 除外
                makeTestLesson({ id: 'les_nov_start', lesson_date: '2026-10-31T15:00:00.000Z' }), // JST 11/01 00:00:00.000 -> 対象
                makeTestLesson({ id: 'les_nov_end', lesson_date: '2026-11-30T14:59:59.999Z' }), // JST 11/30 23:59:59.999 -> 対象
                makeTestLesson({ id: 'les_dec_start', lesson_date: '2026-11-30T15:00:00.000Z' }), // JST 12/01 00:00:00.000 -> 除外
            ],
            schedules: [],
            requests: [],
        }
        const mockBoundary = createMockStripeClient({
            subscriptionById: {
                [TEST_SUBSCRIPTION_ID]: {
                    id: TEST_SUBSCRIPTION_ID,
                    status: 'active',
                    items: { data: [{ price: { recurring: { interval: 'year' } } }] },
                },
            },
        })
        const resBoundary = await withMockSupabaseFetch(stateBoundary, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-05T00:00:00+09:00'),
                dryRun: true,
                stripeClient: mockBoundary.stripeClient,
            })
        )
        assert.equal(resBoundary.skippedReason, undefined)
        assert.equal(resBoundary.results.length, 1)
        assert.deepEqual(
            resBoundary.results[0].lessonIds,
            ['les_nov_start', 'les_nov_end'],
            'JST前月1日00:00〜末日23:59:59.999のみ対象で当月1日00:00は除外されること'
        )
        assert.equal(resBoundary.results[0].totalAmount, 20000)
    }

    // --------------------------------------------------------
    // 2. 対象会員判定 (`isAnnualSingleSubscriptionStudent` 等)
    // --------------------------------------------------------
    {
        const { stripeClient } = createMockStripeClient({
            subscriptionById: {
                sub_active_year: {
                    id: 'sub_active_year',
                    status: 'active',
                    items: { data: [{ price: { recurring: { interval: 'year' } } }] },
                },
                sub_trialing_year: {
                    id: 'sub_trialing_year',
                    status: 'trialing',
                    items: { data: [{ price: { recurring: { interval: 'year' } } }] },
                },
                sub_past_due_year: {
                    id: 'sub_past_due_year',
                    status: 'past_due',
                    items: { data: [{ price: { recurring: { interval: 'year' } } }] },
                },
                sub_legacy_month_zero: {
                    id: 'sub_legacy_month_zero',
                    status: 'active',
                    items: { data: [{ price: { recurring: { interval: 'month' }, unit_amount: 0 } }] },
                },
                sub_incomplete_expired_year: {
                    id: 'sub_incomplete_expired_year',
                    status: 'incomplete_expired',
                    items: { data: [{ price: { recurring: { interval: 'year' } } }] },
                },
                sub_canceled_year: {
                    id: 'sub_canceled_year',
                    status: 'canceled',
                    items: { data: [{ price: { recurring: { interval: 'year' } } }] },
                },
            },
            subscriptionErrorById: {
                sub_api_error: new Error('Stripe API timeout'),
            },
        })

        assert.equal(await isAnnualSingleSubscriptionStudent({ stripe_subscription_id: 'sub_active_year' }, stripeClient), true)
        assert.equal(await isAnnualSingleSubscriptionStudent({ stripe_subscription_id: 'sub_trialing_year' }, stripeClient), true)
        assert.equal(await isAnnualSingleSubscriptionStudent({ stripe_subscription_id: 'sub_past_due_year' }, stripeClient), true)
        assert.equal(await isAnnualSingleSubscriptionStudent({ stripe_subscription_id: 'sub_legacy_month_zero' }, stripeClient), false)
        assert.equal(await isAnnualSingleSubscriptionStudent({ stripe_subscription_id: 'sub_incomplete_expired_year' }, stripeClient), false)
        assert.equal(await isAnnualSingleSubscriptionStudent({ stripe_subscription_id: 'sub_canceled_year' }, stripeClient), false)
        assert.equal(await isAnnualSingleSubscriptionStudent({ stripe_subscription_id: null }, stripeClient), false)
        assert.equal(await isAnnualSingleSubscriptionStudent({ stripe_subscription_id: 'sub_api_error' }, stripeClient), false)

        // is_bank_transfer: true / stripe_customer_id: null の除外確認
        const bankStudentId = 'dummy-bank-student-id'
        const noCusStudentId = 'dummy-nocus-student-id'
        const stateMembers: MockSupabaseState = {
            lessons: [
                makeTestLesson({
                    id: 'les_bank_1',
                    student_id: bankStudentId,
                    student: {
                        id: bankStudentId,
                        full_name: '銀行振込ダミー会員',
                        student_number: '9001',
                        status: 'active',
                        is_bank_transfer: true,
                        stripe_customer_id: 'cus_dummy_bank',
                        stripe_subscription_id: 'sub_active_year',
                        membership: { id: 'm1', name: '単発', fee: 3300 },
                    },
                }),
                makeTestLesson({
                    id: 'les_nocus_1',
                    student_id: noCusStudentId,
                    student: {
                        id: noCusStudentId,
                        full_name: '顧客未連携ダミー会員',
                        student_number: '9002',
                        status: 'active',
                        is_bank_transfer: false,
                        stripe_customer_id: null,
                        stripe_subscription_id: 'sub_active_year',
                        membership: { id: 'm1', name: '単発', fee: 3300 },
                    },
                }),
            ],
            schedules: [],
            requests: [],
        }

        const resMembers = await withMockSupabaseFetch(stateMembers, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-05T18:00:00+09:00'),
                dryRun: true,
                stripeClient,
            })
        )
        const bankRes = resMembers.results.find((r) => r.studentId === bankStudentId)
        const noCusRes = resMembers.results.find((r) => r.studentId === noCusStudentId)
        assert.equal(bankRes?.status, 'skipped')
        assert.equal(bankRes?.reason, 'bank_transfer')
        assert.equal(noCusRes?.status, 'skipped')
        assert.equal(noCusRes?.reason, 'no_stripe_customer')
    }

    // --------------------------------------------------------
    // 3. 3重の二重請求防止ガード
    // --------------------------------------------------------
    {
        // Guard 1: 'paid' / 'open' / 'uncollectible' はブロック、'draft' / 'void' はブロックしない
        for (const blockingStatus of ['paid', 'open', 'uncollectible'] as const) {
            const { stripeClient } = createMockStripeClient({
                invoicesList: [
                    {
                        id: `in_block_${blockingStatus}`,
                        status: blockingStatus,
                        metadata: { type: 'single_monthly_batch', billing_month: '2026-11' },
                        lines: { data: [], has_more: false },
                    },
                ],
            })
            const insp = await inspectCustomerExistingInvoices(TEST_CUSTOMER_ID, '2026-11', stripeClient)
            assert.equal(insp.alreadyBilledForMonth, true, `status=${blockingStatus} 時は重複ガード1でブロックされること`)
        }

        for (const nonBlockingStatus of ['draft', 'void'] as const) {
            const { stripeClient } = createMockStripeClient({
                invoicesList: [
                    {
                        id: `in_nonblock_${nonBlockingStatus}`,
                        status: nonBlockingStatus,
                        metadata: { type: 'single_monthly_batch', billing_month: '2026-11' },
                        lines: { data: [], has_more: false },
                    },
                ],
            })
            const insp = await inspectCustomerExistingInvoices(TEST_CUSTOMER_ID, '2026-11', stripeClient)
            assert.equal(insp.alreadyBilledForMonth, false, `status=${nonBlockingStatus} 時はブロックしないこと`)
        }

        // Guard 2: has_more: true 時の listLineItems 補完 + システム管理料/年会費/体験の誤除外防止
        const { stripeClient: guard2Client, callLog: guard2Log } = createMockStripeClient({
            invoicesList: [
                {
                    id: 'in_paginated_0035',
                    status: 'paid',
                    metadata: {},
                    lines: {
                        data: [
                            { description: '年会費（2026年11月10日分）', metadata: {} },
                            { description: 'システム管理料 [2026年11月12日]', metadata: {} },
                            { description: '体験レッスン [受講日: 2026年11月14日(土)]', metadata: {} },
                        ],
                        has_more: true,
                    },
                },
            ],
            lineItemsByInvoiceId: {
                in_paginated_0035: [
                    {
                        description: '個人レッスン60分 [受講日: 2026年11月18日(水)]',
                        metadata: { lesson_id: 'les_by_id_match' },
                    },
                    {
                        description: '個人レッスン60分 [受講日: 2026年11月20日(金)]',
                        metadata: {},
                    },
                ],
            },
        })

        const insp2 = await inspectCustomerExistingInvoices(TEST_CUSTOMER_ID, '2026-11', guard2Client)
        assert.equal(insp2.alreadyBilledForMonth, false)
        assert.ok(
            guard2Log.some((c) => c.api === 'invoices.listLineItems' && c.args[0] === 'in_paginated_0035'),
            'has_more === true の場合に listLineItems が呼ばれること'
        )
        assert.ok(insp2.invoicedLessonIds.has('les_by_id_match'))
        assert.ok(insp2.invoicedDateStrings.has('2026年11月18日'))
        assert.ok(insp2.invoicedDateStrings.has('2026年11月20日'))
        assert.equal(insp2.invoicedDateStrings.has('2026年11月10日'), false, '年会費明細の日付で誤除外しないこと')
        assert.equal(insp2.invoicedDateStrings.has('2026年11月12日'), false, 'システム管理料明細の日付で誤除外しないこと')
        assert.equal(insp2.invoicedDateStrings.has('2026年11月14日'), false, '体験明細の日付で誤除外しないこと')

        // Guard 3: lessons.stripe_invoice_item_id の retrieve 判定（invoice!==null/404は除外、invoice===nullのみ移行）
        const { stripeClient: guard3Client } = createMockStripeClient({
            invoiceItemsById: {
                ii_pending_0035: { id: 'ii_pending_0035', invoice: null, amount: 10000, currency: 'jpy', description: '保留明細' },
                ii_attached_0035: { id: 'ii_attached_0035', invoice: 'in_already_attached', amount: 10000, currency: 'jpy' },
            },
            invoiceItemErrorById: {
                ii_missing_404: Object.assign(new Error('No such invoiceitem'), { statusCode: 404 }),
            },
        })

        const decision = await filterBillableLessonsForStudent(
            [
                makeTestLesson({ id: 'les_by_id_match', lesson_date: '2026-11-18T03:00:00.000Z' }),
                makeTestLesson({ id: 'les_by_date_match', lesson_date: '2026-11-20T03:00:00.000Z' }),
                makeTestLesson({ id: 'les_not_excluded_by_fee', lesson_date: '2026-11-10T03:00:00.000Z' }),
                makeTestLesson({ id: 'les_pending_item', lesson_date: '2026-11-22T03:00:00.000Z', stripe_invoice_item_id: 'ii_pending_0035' }),
                makeTestLesson({ id: 'les_attached_item', lesson_date: '2026-11-23T03:00:00.000Z', stripe_invoice_item_id: 'ii_attached_0035' }),
                makeTestLesson({ id: 'les_404_item', lesson_date: '2026-11-24T03:00:00.000Z', stripe_invoice_item_id: 'ii_missing_404' }),
            ],
            insp2,
            guard3Client
        )

        assert.deepEqual(
            decision.billable.map((b) => b.lesson.id),
            ['les_not_excluded_by_fee', 'les_pending_item']
        )
        assert.equal(decision.billable[1].pendingInvoiceItem?.id, 'ii_pending_0035')
        assert.deepEqual(
            decision.alreadyInvoiced.map((a) => a.lesson.id),
            ['les_by_id_match', 'les_by_date_match', 'les_attached_item', 'les_404_item']
        )
    }

    // --------------------------------------------------------
    // 4. finalizeInvoice 失敗時の部分失敗防止 & 正常時の削除順序
    // --------------------------------------------------------
    {
        // 4-A. finalizeInvoice 失敗時: draftInvoice は削除され、旧保留アイテムは削除されないこと
        const { stripeClient: failStripe, callLog: failLog } = createMockStripeClient({
            subscriptionById: {
                [TEST_SUBSCRIPTION_ID]: {
                    id: TEST_SUBSCRIPTION_ID,
                    status: 'active',
                    items: { data: [{ price: { recurring: { interval: 'year' } } }] },
                },
            },
            invoiceItemsById: {
                ii_pending_keep_0035: {
                    id: 'ii_pending_keep_0035',
                    invoice: null,
                    amount: 10000,
                    currency: 'jpy',
                    description: '保留中の既存明細',
                },
            },
            finalizeError: new Error('Stripe finalize failed'),
        })

        const failState: MockSupabaseState = {
            lessons: [
                makeTestLesson({
                    id: 'les_finalize_fail',
                    stripe_invoice_item_id: 'ii_pending_keep_0035',
                }),
            ],
            schedules: [],
            requests: [],
        }

        const failRes = await withMockSupabaseFetch(failState, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-08T18:00:00+09:00'),
                stripeClient: failStripe,
            })
        )

        assert.equal(failRes.results[0].status, 'error')
        assert.ok(
            failLog.some((c) => c.api === 'invoices.del' && c.args[0] === 'in_mock_draft_0035'),
            'finalizeInvoice失敗時にdraftInvoiceが削除されること'
        )
        assert.equal(
            failLog.some((c) => c.api === 'invoiceItems.del'),
            false,
            'finalizeInvoice失敗時に旧保留InvoiceItemは絶対に削除されないこと'
        )
        assert.equal(
            failLog.some((c) => c.api === 'invoices.pay'),
            false,
            'finalizeInvoice失敗時にpayは呼ばれないこと'
        )

        // 4-B. 正常時: create(invoice) -> create(item) -> finalizeInvoice -> del(oldPendingItem) -> pay の順序
        const { stripeClient: okStripe, callLog: okLog } = createMockStripeClient({
            subscriptionById: {
                [TEST_SUBSCRIPTION_ID]: {
                    id: TEST_SUBSCRIPTION_ID,
                    status: 'active',
                    items: { data: [{ price: { recurring: { interval: 'year' } } }] },
                },
            },
            invoiceItemsById: {
                ii_pending_replace_0035: {
                    id: 'ii_pending_replace_0035',
                    invoice: null,
                    amount: 10000,
                    currency: 'jpy',
                    description: '保留中の既存明細',
                    metadata: { schedule_id: 'sched_0035_replace' },
                },
            },
            finalizeResult: (id) => ({
                id,
                status: 'open',
                hosted_invoice_url: 'https://invoice.stripe.com/i/mock/ok',
                payments: { data: [] },
            }),
            payResult: (id) => ({
                id,
                status: 'paid',
                hosted_invoice_url: 'https://invoice.stripe.com/i/mock/ok',
                payments: { data: [{ payment: { payment_intent: 'pi_ok_seq_0035' } }] },
            }),
        })

        const okState: MockSupabaseState = {
            lessons: [
                makeTestLesson({
                    id: 'les_ok_seq',
                    stripe_invoice_item_id: 'ii_pending_replace_0035',
                }),
            ],
            schedules: [
                {
                    id: 'sched_0035_replace',
                    student_id: TEST_STUDENT_ID,
                    start_time: '2026-11-10T03:00:00.000Z',
                    is_overage: true,
                    stripe_invoice_id: null,
                    stripe_invoice_item_id: 'ii_pending_replace_0035',
                },
            ],
            requests: [],
        }

        const okRes = await withMockSupabaseFetch(okState, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-08T18:00:00+09:00'),
                stripeClient: okStripe,
            })
        )

        assert.equal(okRes.results[0].status, 'billed_paid')
        const idxCreateInv = okLog.findIndex((c) => c.api === 'invoices.create')
        const idxCreateItem = okLog.findIndex((c) => c.api === 'invoiceItems.create')
        const idxFinalize = okLog.findIndex((c) => c.api === 'invoices.finalizeInvoice')
        const idxDelOldItem = okLog.findIndex((c) => c.api === 'invoiceItems.del' && c.args[0] === 'ii_pending_replace_0035')
        const idxPay = okLog.findIndex((c) => c.api === 'invoices.pay')

        assert.ok(idxCreateInv !== -1 && idxCreateItem > idxCreateInv)
        assert.ok(idxFinalize > idxCreateItem, 'invoiceItems.create の後に finalizeInvoice が呼ばれること')
        assert.ok(idxDelOldItem > idxFinalize, 'finalizeInvoice 成功後に旧保留 InvoiceItem が削除されること')
        assert.ok(idxPay > idxDelOldItem, '旧保留 InvoiceItem 削除後に invoices.pay が呼ばれること')
        assert.equal(okLog[idxCreateInv].args[0].pending_invoice_items_behavior, 'exclude')
        assert.equal(
            okState.lessons[0].stripe_invoice_item_id,
            'ii_mock_new_1',
            '正常完了時に lessons.stripe_invoice_item_id が新InvoiceItem IDへ更新されること'
        )
    }

    // --------------------------------------------------------
    // 5. extraLessonIds 合算・重複排除・キャンセル/体験除外
    // --------------------------------------------------------
    {
        const { stripeClient } = createMockStripeClient({
            subscriptionById: {
                [TEST_SUBSCRIPTION_ID]: {
                    id: TEST_SUBSCRIPTION_ID,
                    status: 'active',
                    items: { data: [{ price: { recurring: { interval: 'year' } } }] },
                },
            },
            invoiceItemsById: {
                ii_oct_0035: { id: 'ii_oct_0035', invoice: null, amount: 10000, currency: 'jpy', description: '10月保留分' },
                ii_nov_0035: { id: 'ii_nov_0035', invoice: null, amount: 10000, currency: 'jpy', description: '11月保留分' },
            },
        })

        const otherStudentId = 'dummy-other-student'
        const stateExtra: MockSupabaseState = {
            lessons: [
                // 10月分（前月ウィンドウ外だが extraLessonIds で合算）
                makeTestLesson({
                    id: 'les_oct_extra',
                    lesson_date: '2026-10-13T03:00:00.000Z',
                    stripe_invoice_item_id: 'ii_oct_0035',
                }),
                // 11月分（前月ウィンドウ内かつ extraLessonIds にも重複指定）
                makeTestLesson({
                    id: 'les_nov_dup',
                    lesson_date: '2026-11-24T03:00:00.000Z',
                    stripe_invoice_item_id: 'ii_nov_0035',
                }),
                // status === 'cancelled' かつ cancel_penalty !== true（cancelled_at が null でも除外）
                makeTestLesson({
                    id: 'les_cancelled_free',
                    lesson_date: '2026-11-15T03:00:00.000Z',
                    status: 'cancelled',
                    cancelled_at: null,
                    cancel_penalty: false,
                }),
                // キャンセルペナルティ（請求対象）
                makeTestLesson({
                    id: 'les_cancelled_penalty',
                    lesson_date: '2026-11-16T03:00:00.000Z',
                    status: 'cancelled',
                    cancelled_at: '2026-11-16T01:00:00.000Z',
                    cancel_penalty: true,
                    price: 5000,
                    billing_price: 5000,
                    final_billing_amount: 5000,
                }),
                // 体験レッスン（除外）
                makeTestLesson({
                    id: 'les_trial',
                    lesson_date: '2026-11-17T03:00:00.000Z',
                    lesson_master: { name: '体験レッスン', is_trial: true },
                }),
                // 別生徒のレッスン（studentIds フィルタにより除外されるべき）
                makeTestLesson({
                    id: 'les_other_student_extra',
                    student_id: otherStudentId,
                    lesson_date: '2026-10-20T03:00:00.000Z',
                    student: {
                        id: otherStudentId,
                        full_name: '別生徒ダミー',
                        student_number: '9999',
                        status: 'active',
                        is_bank_transfer: false,
                        stripe_customer_id: 'cus_dummy_other',
                        stripe_subscription_id: TEST_SUBSCRIPTION_ID,
                        membership: { id: 'm1', name: '単発', fee: 3300 },
                    },
                }),
            ],
            schedules: [],
            requests: [],
        }

        const resExtra = await withMockSupabaseFetch(stateExtra, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-08T18:00:00+09:00'),
                studentIds: [TEST_STUDENT_ID],
                extraLessonIds: ['les_oct_extra', 'les_nov_dup', 'les_other_student_extra'],
                dryRun: true,
                stripeClient,
            })
        )

        assert.equal(resExtra.results.length, 1)
        assert.deepEqual(
            resExtra.results[0].lessonIds.sort(),
            ['les_cancelled_penalty', 'les_nov_dup', 'les_oct_extra'].sort(),
            '10月extra合算・11月重複排除・無料キャンセル/体験/他生徒除外がすべて機能すること'
        )
        assert.equal(resExtra.results[0].totalAmount, 25000)
    }

    // --------------------------------------------------------
    // 6. Stripe 2025-12-15.clover payment_intent_id 抽出・DB同期・warnings・但書・dryRun
    // --------------------------------------------------------
    {
        // 6-A. payments.data[0].payment.payment_intent (string / object) 両対応 + 優先一致/フォールバック + warnings + 但書
        const { stripeClient: piStrClient, callLog: piStrLog } = createMockStripeClient({
            subscriptionById: {
                [TEST_SUBSCRIPTION_ID]: {
                    id: TEST_SUBSCRIPTION_ID,
                    status: 'active',
                    items: { data: [{ price: { recurring: { interval: 'year' } } }] },
                },
            },
            invoiceItemsById: {
                ii_match_sched: {
                    id: 'ii_match_sched',
                    invoice: null,
                    amount: 10000,
                    currency: 'jpy',
                    description: '保留A',
                },
                ii_no_match_sched: {
                    id: 'ii_no_match_sched',
                    invoice: null,
                    amount: 10000,
                    currency: 'jpy',
                    description: '保留B',
                },
            },
            customerById: {
                [TEST_CUSTOMER_ID]: {
                    id: TEST_CUSTOMER_ID,
                    metadata: {}, // デフォルトテンプレート: {{month}}月分水泳レッスン費として
                    invoice_settings: { default_payment_method: null }, // 未設定 → 自動補完検証
                },
            },
            payResult: (id) => ({
                id,
                status: 'paid',
                hosted_invoice_url: 'https://invoice.stripe.com/i/mock/pi_str',
                payments: {
                    data: [{ payment: { payment_intent: 'pi_clover_string_0035' } }],
                },
            }),
        })

        const statePiStr: MockSupabaseState = {
            lessons: [
                // 1件目: oldPendingItemId で lesson_schedules に直接一致 ＋ lessons.update はエラー返却（warnings検証）
                makeTestLesson({
                    id: 'les_sync_warn',
                    lesson_date: '2026-11-10T03:00:00.000Z',
                    stripe_invoice_item_id: 'ii_match_sched',
                }),
                // 2件目: oldPendingItemId が schedule に無い → JST同日 + is_overage + stripe_invoice_id IS NULL でフォールバック一致
                makeTestLesson({
                    id: 'les_sync_fallback',
                    lesson_date: '2026-11-12T03:00:00.000Z',
                    stripe_invoice_item_id: 'ii_no_match_sched',
                }),
            ],
            schedules: [
                {
                    id: 'sched_direct_0035',
                    student_id: TEST_STUDENT_ID,
                    start_time: '2026-11-10T03:00:00.000Z',
                    is_overage: true,
                    stripe_invoice_id: null,
                    stripe_invoice_item_id: 'ii_match_sched',
                },
                {
                    id: 'sched_fallback_0035',
                    student_id: TEST_STUDENT_ID,
                    start_time: '2026-11-12T04:30:00.000Z',
                    is_overage: true,
                    stripe_invoice_id: null,
                    stripe_invoice_item_id: null,
                },
            ],
            failLessonsUpdateForIds: new Set(['les_sync_warn']),
            requests: [],
        }

        const resPiStr = await withMockSupabaseFetch(statePiStr, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-08T18:00:00+09:00'),
                stripeClient: piStrClient,
            })
        )

        assert.equal(resPiStr.results[0].status, 'billed_paid', 'lessons.update失敗でも決済済み結果はロールバックせず返却すること')
        assert.ok(
            Array.isArray(resPiStr.results[0].warnings) && resPiStr.results[0].warnings.length >= 1,
            'lessons.update失敗時に warnings が返却されること'
        )
        assert.equal(statePiStr.schedules[0].payment_intent_id, 'pi_clover_string_0035')
        assert.equal(statePiStr.schedules[0].billing_status, 'paid')
        assert.equal(statePiStr.schedules[1].payment_intent_id, 'pi_clover_string_0035')
        assert.equal(statePiStr.schedules[1].billing_status, 'paid')

        // expand: ['payments'] 確認
        const finalizeCall = piStrLog.find((c) => c.api === 'invoices.finalizeInvoice')
        const payCall = piStrLog.find((c) => c.api === 'invoices.pay')
        assert.deepEqual(finalizeCall?.args[1], { expand: ['payments'] })
        assert.deepEqual(payCall?.args[1], { expand: ['payments'] })

        // 前月分但書（12月実行時 → '11月分水泳レッスン費として'）確認
        const createInvCall = piStrLog.find((c) => c.api === 'invoices.create')
        assert.equal(createInvCall?.args[0].description, '11月分水泳レッスン費として')

        // default_payment_method 未設定時の補完確認
        assert.ok(
            piStrLog.some(
                (c) =>
                    c.api === 'customers.update' &&
                    c.args[1]?.invoice_settings?.default_payment_method === 'pm_mock_0035'
            )
        )

        // 6-B. payment_intent がオブジェクト { id: 'pi_...' } の場合も抽出できること
        const { stripeClient: piObjClient } = createMockStripeClient({
            subscriptionById: {
                [TEST_SUBSCRIPTION_ID]: {
                    id: TEST_SUBSCRIPTION_ID,
                    status: 'active',
                    items: { data: [{ price: { recurring: { interval: 'year' } } }] },
                },
            },
            payResult: (id) => ({
                id,
                status: 'paid',
                hosted_invoice_url: 'https://invoice.stripe.com/i/mock/pi_obj',
                payments: {
                    data: [{ payment: { payment_intent: { id: 'pi_clover_object_0035' } } }],
                },
            }),
        })

        const statePiObj: MockSupabaseState = {
            lessons: [makeTestLesson({ id: 'les_pi_obj', lesson_date: '2026-11-06T04:30:00.000Z' })],
            schedules: [
                {
                    id: 'sched_pi_obj',
                    student_id: TEST_STUDENT_ID,
                    start_time: '2026-11-06T04:30:00.000Z',
                    is_overage: true,
                    stripe_invoice_id: null,
                    stripe_invoice_item_id: null,
                },
            ],
            requests: [],
        }

        const resPiObj = await withMockSupabaseFetch(statePiObj, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-08T18:00:00+09:00'),
                stripeClient: piObjClient,
            })
        )
        assert.equal(resPiObj.results[0].status, 'billed_paid')
        assert.equal(resPiObj.results[0].warnings, undefined)
        assert.equal(statePiObj.schedules[0].payment_intent_id, 'pi_clover_object_0035')

        // 6-C. dryRun: true 時は Stripe / DB の書き込み系APIが一切呼ばれないこと
        const { stripeClient: dryClient, callLog: dryLog } = createMockStripeClient({
            subscriptionById: {
                [TEST_SUBSCRIPTION_ID]: {
                    id: TEST_SUBSCRIPTION_ID,
                    status: 'active',
                    items: { data: [{ price: { recurring: { interval: 'year' } } }] },
                },
            },
        })
        const stateDry: MockSupabaseState = {
            lessons: [makeTestLesson({ id: 'les_dry_run' })],
            schedules: [],
            requests: [],
        }

        const resDry = await withMockSupabaseFetch(stateDry, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-08T18:00:00+09:00'),
                dryRun: true,
                stripeClient: dryClient,
            })
        )

        assert.equal(resDry.results[0].status, 'dry_run')
        const writeStripeApis = new Set([
            'customers.update',
            'invoices.create',
            'invoiceItems.create',
            'invoiceItems.del',
            'invoices.finalizeInvoice',
            'invoices.pay',
            'invoices.del',
        ])
        assert.equal(
            dryLog.some((c) => writeStripeApis.has(c.api)),
            false,
            'dryRun時はStripe書き込み系APIを一切呼ばないこと'
        )
        assert.equal(
            stateDry.requests.some((r) => r.method !== 'GET'),
            false,
            'dryRun時はDB書き込み系リクエストを一切呼ばないこと'
        )
    }

    console.log('✅ All single-monthly-billing unit tests passed (6/6 assertion groups)!')
}

runTests().catch((err) => {
    console.error('❌ Test failed:', err)
    process.exit(1)
})
