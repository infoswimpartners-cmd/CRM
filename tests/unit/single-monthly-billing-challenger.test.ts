import assert from 'node:assert/strict'
import type Stripe from 'stripe'

// オフライン検証用のダミー環境変数（実通信はモックfetchで遮断）
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mock-supabase.local'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-role-key'
process.env.STRIPE_SECRET_KEY_TEST = 'sk_test_mock_0035'

import {
    runSingleMemberMonthlyBilling,
    type SingleBillingLessonRecord,
} from '../../src/lib/single-monthly-billing'

// 顧客テスト制約遵守: 会員番号0035（テスト太郎）のみ使用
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
    is_reported?: boolean
    stripe_invoice_id: string | null
    stripe_invoice_item_id: string | null
    billing_status?: string | null
    payment_intent_id?: string | null
    notification_sent_at?: string | null
}

interface MockSupabaseState {
    lessons: SingleBillingLessonRecord[]
    schedules: MockScheduleRecord[]
}

async function withMockSupabaseFetch<T>(
    state: MockSupabaseState,
    fn: () => Promise<T>
): Promise<T> {
    const originalFetch = globalThis.fetch

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
        if (!rawUrl.startsWith('https://mock-supabase.local/rest/v1/')) {
            throw new Error(`予期しない外部通信を遮断: ${rawUrl}`)
        }

        const url = new URL(rawUrl)
        const table = url.pathname.replace('/rest/v1/', '')
        const method = (init?.method || 'GET').toUpperCase()
        const rawBody = typeof init?.body === 'string' ? JSON.parse(init.body) : null

        if (method === 'GET' && table === 'lessons') {
            let rows = [...state.lessons]

            for (const expr of url.searchParams.getAll('lesson_date')) {
                if (expr.startsWith('gte.')) {
                    const minMs = new Date(expr.slice(4)).getTime()
                    rows = rows.filter((r) => new Date(r.lesson_date).getTime() >= minMs)
                } else if (expr.startsWith('lte.')) {
                    const maxMs = new Date(expr.slice(4)).getTime()
                    rows = rows.filter((r) => new Date(r.lesson_date).getTime() <= maxMs)
                }
            }

            const studentFilter = url.searchParams.get('student_id')
            if (studentFilter?.startsWith('in.(') && studentFilter.endsWith(')')) {
                const allowed = new Set(studentFilter.slice(4, -1).split(',').filter(Boolean))
                rows = rows.filter((r) => r.student_id !== null && allowed.has(r.student_id))
            } else if (studentFilter?.startsWith('eq.')) {
                const target = studentFilter.slice(3)
                rows = rows.filter((r) => r.student_id === target)
            }

            const idFilter = url.searchParams.get('id')
            if (idFilter?.startsWith('in.(') && idFilter.endsWith(')')) {
                const allowed = new Set(idFilter.slice(4, -1).split(',').filter(Boolean))
                rows = rows.filter((r) => allowed.has(r.id))
            }

            rows.sort((a, b) => new Date(a.lesson_date).getTime() - new Date(b.lesson_date).getTime())
            return new Response(JSON.stringify(rows), {
                status: 200,
                headers: { 'content-type': 'application/json' },
            })
        }

        if (method === 'PATCH' && table === 'lessons') {
            const idFilter = url.searchParams.get('id')
            const targetId = idFilter?.startsWith('eq.') ? idFilter.slice(3) : null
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
            if (url.searchParams.get('is_overage') === 'eq.true') {
                matched = matched.filter((s) => s.is_overage === true)
            }
            if (url.searchParams.get('stripe_invoice_id') === 'is.null') {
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

        throw new Error(`未対応のモックリクエスト: ${method} ${table}`)
    }) as typeof fetch

    try {
        return await fn()
    } finally {
        globalThis.fetch = originalFetch
    }
}

function makeLesson(overrides: Partial<SingleBillingLessonRecord> = {}): SingleBillingLessonRecord {
    return {
        id: 'les_0035_edge',
        student_id: TEST_STUDENT_ID,
        lesson_date: '2026-11-10T03:00:00.000Z',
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

/**
 * Stripe の 24時間 IdempotencyKey キャッシュ + draft削除挙動を忠実に再現するモック
 */
function createStripeLikeIdempotentMock(opts: {
    failSecondItemCreate?: boolean
    failPay?: boolean
}) {
    const invoices = new Map<string, any>()
    const invoiceItems = new Map<string, any>()
    const idempotencyCache = new Map<string, any>()
    const callLog: Array<{ api: string; args: any[] }> = []
    let invSeq = 0
    let itemSeq = 0
    let itemCreateAttempts = 0

    const client = {
        subscriptions: {
            retrieve: async (id: string) => ({
                id,
                status: 'active',
                items: { data: [{ price: { recurring: { interval: 'year' } } }] },
            }),
        },
        customers: {
            retrieve: async (id: string) => ({
                id,
                metadata: {},
                invoice_settings: { default_payment_method: 'pm_0035' },
            }),
            update: async (id: string, p: any) => ({ id, ...p }),
        },
        paymentMethods: {
            list: async () => ({ data: [{ id: 'pm_0035', type: 'card' }] }),
        },
        invoices: {
            list: async () => ({
                data: Array.from(invoices.values()).filter((i) => !i.deleted),
            }),
            listLineItems: async () => ({ data: [], has_more: false }),
            create: async (params: any, reqOpts?: { idempotencyKey?: string }) => {
                callLog.push({ api: 'invoices.create', args: [params, reqOpts] })
                const key = reqOpts?.idempotencyKey
                if (key && idempotencyCache.has(key)) {
                    // Stripe仕様: 24h以内の同一idempotencyKeyは過去のレスポンス（削除済みIDを含む）を返す
                    return idempotencyCache.get(key)
                }
                invSeq++
                const inv = { id: `in_edge_${invSeq}`, status: 'draft', deleted: false, ...params, lines: { data: [], has_more: false } }
                invoices.set(inv.id, inv)
                if (key) idempotencyCache.set(key, { ...inv })
                return inv
            },
            finalizeInvoice: async (id: string) => {
                callLog.push({ api: 'invoices.finalizeInvoice', args: [id] })
                const inv = invoices.get(id)
                if (!inv || inv.deleted) {
                    throw new Error(`No such invoice: ${id}`)
                }
                inv.status = 'open'
                return { ...inv, payments: { data: [] } }
            },
            pay: async (id: string) => {
                callLog.push({ api: 'invoices.pay', args: [id] })
                if (opts.failPay) {
                    throw new Error('Your card was declined.')
                }
                const inv = invoices.get(id)
                inv.status = 'paid'
                return {
                    ...inv,
                    payments: { data: [{ payment: { payment_intent: 'pi_edge_0035' } }] },
                }
            },
            del: async (id: string) => {
                callLog.push({ api: 'invoices.del', args: [id] })
                const inv = invoices.get(id)
                if (inv) inv.deleted = true
                return { id, deleted: true }
            },
        },
        invoiceItems: {
            retrieve: async (id: string) => {
                const it = invoiceItems.get(id)
                if (!it) {
                    const err: any = new Error(`No such invoiceitem: ${id}`)
                    err.statusCode = 404
                    throw err
                }
                return it
            },
            create: async (params: any, reqOpts?: { idempotencyKey?: string }) => {
                callLog.push({ api: 'invoiceItems.create', args: [params, reqOpts] })
                itemCreateAttempts++
                if (opts.failSecondItemCreate && itemCreateAttempts === 2) {
                    throw new Error('Simulated Stripe 500 on 2nd invoiceItem')
                }
                const inv = params.invoice ? invoices.get(params.invoice) : null
                if (params.invoice && (!inv || inv.deleted)) {
                    throw new Error(`Cannot attach invoice item to deleted/missing invoice: ${params.invoice}`)
                }
                const key = reqOpts?.idempotencyKey
                if (key && idempotencyCache.has(key)) {
                    return idempotencyCache.get(key)
                }
                itemSeq++
                const item = { id: `ii_edge_${itemSeq}`, ...params }
                invoiceItems.set(item.id, item)
                if (key) idempotencyCache.set(key, { ...item })
                return item
            },
            del: async (id: string) => {
                callLog.push({ api: 'invoiceItems.del', args: [id] })
                invoiceItems.delete(id)
                return { id, deleted: true }
            },
        },
    }

    return {
        stripeClient: client as unknown as Stripe,
        callLog,
        seedPendingItem: (item: any) => invoiceItems.set(item.id, item),
        getItem: (id: string) => invoiceItems.get(id),
    }
}

async function runChallengerProbes() {
    const failures: string[] = []

    // --------------------------------------------------------
    // Probe 1: invoiceItems.create 2件目失敗時のクリーンアップ & 同一日リトライ
    // --------------------------------------------------------
    {
        const mock = createStripeLikeIdempotentMock({ failSecondItemCreate: true })
        mock.seedPendingItem({ id: 'ii_pending_1', invoice: null, amount: 10000, currency: 'jpy', description: '1件目保留' })
        mock.seedPendingItem({ id: 'ii_pending_2', invoice: null, amount: 10000, currency: 'jpy', description: '2件目保留' })

        const state: MockSupabaseState = {
            lessons: [
                makeLesson({ id: 'les_1', lesson_date: '2026-11-10T03:00:00.000Z', stripe_invoice_item_id: 'ii_pending_1' }),
                makeLesson({ id: 'les_2', lesson_date: '2026-11-11T03:00:00.000Z', stripe_invoice_item_id: 'ii_pending_2' }),
            ],
            schedules: [],
        }

        // 1回目: 2件目作成失敗 -> draftInvoice削除・旧保留アイテム2件とも保護されるべき
        const res1 = await withMockSupabaseFetch(state, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-08T18:00:00+09:00'),
                stripeClient: mock.stripeClient,
            })
        )
        assert.equal(res1.results[0].status, 'error')
        assert.ok(mock.callLog.some((c) => c.api === 'invoices.del'), '2件目失敗時にdraftInvoiceが削除されること')
        assert.equal(mock.callLog.some((c) => c.api === 'invoiceItems.del'), false, '失敗時に旧保留アイテムは削除されないこと')
        assert.ok(mock.getItem('ii_pending_1'), '1件目旧保留アイテムが残存すること')
        assert.ok(mock.getItem('ii_pending_2'), '2件目旧保留アイテムが残存すること')

        // 2回目（同日リトライ）: 同じ idempotencyKey を再利用すると、Stripe が削除済み draftInvoice を返してしまい復旧不能になる
        const res2 = await withMockSupabaseFetch(state, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-08T18:00:00+09:00'),
                stripeClient: mock.stripeClient,
            })
        )
        if (res2.results[0].status !== 'billed_paid') {
            failures.push(
                `[BUG-1] invoiceItems.create/finalizeInvoice失敗でdraftInvoice削除後、24時間以内のリトライが同一idempotencyKeyにより削除済みdraftInvoiceを再利用し失敗ループする (status=${res2.results[0].status}, error=${res2.results[0].error})`
            )
        }
    }

    // --------------------------------------------------------
    // Probe 2: finalizeInvoice 直後に pay がカード決済失敗した場合のリトライ挙動
    // --------------------------------------------------------
    {
        const mock = createStripeLikeIdempotentMock({ failPay: true })
        const state: MockSupabaseState = {
            lessons: [makeLesson({ id: 'les_pay_fail' })],
            schedules: [
                {
                    id: 'sched_pay_fail',
                    student_id: TEST_STUDENT_ID,
                    start_time: '2026-11-10T03:00:00.000Z',
                    is_overage: true,
                    stripe_invoice_id: null,
                    stripe_invoice_item_id: null,
                },
            ],
        }

        const resPayFail = await withMockSupabaseFetch(state, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-08T18:00:00+09:00'),
                stripeClient: mock.stripeClient,
            })
        )
        assert.equal(resPayFail.results[0].status, 'billed_open')
        assert.equal(state.schedules[0].billing_status, 'awaiting_payment')

        // 翌日Cron再実行時は Guard 1 (open な single_monthly_batch 存在) により二重請求されない
        const resRetry = await withMockSupabaseFetch(state, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-09T18:00:00+09:00'),
                stripeClient: mock.stripeClient,
            })
        )
        assert.equal(resRetry.results[0].status, 'skipped')
        assert.equal(resRetry.results[0].reason, 'already_billed_for_month')
    }

    // --------------------------------------------------------
    // Probe 3: studentIds: []（空配列）指定時の挙動
    // --------------------------------------------------------
    {
        const mock = createStripeLikeIdempotentMock({})
        const state: MockSupabaseState = {
            lessons: [makeLesson({ id: 'les_empty_student_ids' })],
            schedules: [],
        }
        const resEmptyFilter = await withMockSupabaseFetch(state, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-08T18:00:00+09:00'),
                studentIds: [],
                dryRun: true,
                stripeClient: mock.stripeClient,
            })
        )
        if (resEmptyFilter.results.length > 0) {
            failures.push(
                `[BUG-2] studentIds: []（空配列）を渡すとフィルタが無視され全対象生徒が抽出される (results=${resEmptyFilter.results.length})`
            )
        }
    }

    // --------------------------------------------------------
    // Probe 4: lesson_schedules JST同日フォールバック時の複数予約競合
    // --------------------------------------------------------
    {
        const mock = createStripeLikeIdempotentMock({})
        const state: MockSupabaseState = {
            lessons: [
                makeLesson({
                    id: 'les_same_day_1',
                    lesson_date: '2026-11-10T01:00:00.000Z', // JST 10:00（報告済み）
                    stripe_invoice_item_id: null,
                }),
            ],
            schedules: [
                {
                    id: 'sched_reported_10am',
                    student_id: TEST_STUDENT_ID,
                    start_time: '2026-11-10T01:00:00.000Z', // JST 10:00
                    is_overage: true,
                    is_reported: true,
                    stripe_invoice_id: null,
                    stripe_invoice_item_id: null,
                    billing_status: 'ready_to_invoice',
                },
                {
                    id: 'sched_unreported_15pm',
                    student_id: TEST_STUDENT_ID,
                    start_time: '2026-11-10T06:00:00.000Z', // 同日 JST 15:00（未報告予約！）
                    is_overage: true,
                    is_reported: false,
                    stripe_invoice_id: null,
                    stripe_invoice_item_id: null,
                    billing_status: 'pending',
                },
            ],
        }

        const resSameDay = await withMockSupabaseFetch(state, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-08T18:00:00+09:00'),
                stripeClient: mock.stripeClient,
            })
        )
        assert.equal(resSameDay.results[0].status, 'billed_paid')
        if (state.schedules[1].billing_status === 'paid') {
            failures.push(
                `[BUG-3] lesson_schedules の JST同日フォールバック更新に件数上限や時刻一致がなく、同日の未報告予約(sched_unreported_15pm)まで billing_status='paid' に上書きされる`
            )
        }
    }

    // --------------------------------------------------------
    // Probe 5: cancelled_at が undefined（省略時）の挙動
    // --------------------------------------------------------
    {
        const mock = createStripeLikeIdempotentMock({})
        const lessonWithoutCancelledAt = makeLesson({ id: 'les_undef_cancelled' })
        delete (lessonWithoutCancelledAt as any).cancelled_at

        const state: MockSupabaseState = {
            lessons: [lessonWithoutCancelledAt],
            schedules: [],
        }

        const resUndef = await withMockSupabaseFetch(state, () =>
            runSingleMemberMonthlyBilling({
                now: new Date('2026-12-08T18:00:00+09:00'),
                dryRun: true,
                stripeClient: mock.stripeClient,
            })
        )
        if (resUndef.results.length === 0) {
            failures.push(
                `[BUG-4] cancelled_at が undefined の場合、lesson.cancelled_at !== null が true となり通常レッスンが無料キャンセル扱いとして誤除外される`
            )
        }
    }

    console.log('=== Challenger Edge Case Probe Summary ===')
    if (failures.length === 0) {
        console.log('✅ No edge-case bugs reproduced.')
    } else {
        for (const f of failures) {
            console.error('❌', f)
        }
        process.exitCode = 1
    }
}

runChallengerProbes().catch((err) => {
    console.error('❌ Unexpected challenger error:', err)
    process.exit(1)
})
