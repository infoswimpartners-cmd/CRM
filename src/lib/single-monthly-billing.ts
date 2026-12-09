import { createHash, randomBytes } from 'crypto'
import type Stripe from 'stripe'
import { stripe } from '@/lib/stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { resolveInvoiceMemo } from '@/lib/billing-memo'

export interface JstBillingWindow {
    jstYear: number
    jstMonth: number
    jstDay: number
    isEligibleDay: boolean
    prevYear: number
    prevMonth: number
    billingYearMonth: string
    prevMonthStartIso: string
    prevMonthEndIso: string
    currentMonthStartIso: string
    prevMonthDate: Date
}

export interface SingleBillingLessonRecord {
    id: string
    student_id: string | null
    lesson_date: string
    location: string | null
    price: number | null
    billing_price: number | null
    final_billing_amount: number | null
    stripe_invoice_item_id: string | null
    status: string | null
    cancelled_at: string | null
    cancel_penalty: boolean | null
    lesson_master?:
        | { name?: string | null; is_trial?: boolean | null }
        | { name?: string | null; is_trial?: boolean | null }[]
        | null
    student?: {
        id: string
        full_name: string | null
        student_number: string | null
        status: string | null
        is_bank_transfer: boolean | null
        stripe_customer_id: string | null
        stripe_subscription_id: string | null
        membership?:
            | { id?: string; name?: string | null; fee?: number | null }
            | { id?: string; name?: string | null; fee?: number | null }[]
            | null
    } | null
}

export interface SingleBillingStudentResult {
    studentId: string
    studentName: string
    studentNumber: string | null
    status: 'billed_paid' | 'billed_open' | 'dry_run' | 'skipped' | 'error'
    reason?: string
    invoiceId?: string
    invoiceStatus?: string | null
    hostedInvoiceUrl?: string | null
    totalAmount: number
    lessonIds: string[]
    error?: string
    warnings?: string[]
}

export interface SingleMonthlyBillingRunResult {
    success: boolean
    skippedReason?: string
    window: JstBillingWindow
    processedStudents: number
    results: SingleBillingStudentResult[]
}

export interface SingleMemberPreviewLessonItem {
    id: string
    lessonDate: string
    location: string
    lessonName: string
    amount: number
    stripeInvoiceItemId: string | null
    statusNote?: string
}

export interface SingleMemberPreviewStudent {
    studentId: string
    studentName: string
    studentNumber: string | null
    studentStatus: string | null
    membershipName: string
    stripeCustomerId: string | null
    stripeSubscriptionId: string | null
    isBankTransfer: boolean
    canBill: boolean
    skipReason?: string
    totalAmount: number
    lessons: SingleMemberPreviewLessonItem[]
}

export interface SingleMemberPendingBillingPreview {
    window: JstBillingWindow
    prevMonthBillableStudents: SingleMemberPreviewStudent[]
    prevMonthAlreadyBilledStudents: SingleMemberPreviewStudent[]
    currentMonthReportedStudents: SingleMemberPreviewStudent[]
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000

function unwrapSingle<T>(val: T | T[] | null | undefined): T | null {
    if (!val) return null
    return Array.isArray(val) ? val[0] ?? null : val
}

/**
 * サーバーのタイムゾーンに依存せず、JST（UTC+9）基準で毎月5日請求の判定ウィンドウを計算する
 */
export function getJstBillingWindow(now: Date = new Date()): JstBillingWindow {
    const jstDate = new Date(now.getTime() + JST_OFFSET_MS)

    const jstYear = jstDate.getUTCFullYear()
    const jstMonth = jstDate.getUTCMonth() + 1 // 1..12
    const jstDay = jstDate.getUTCDate() // 1..31

    // 毎月5日〜末日の日次Cronで実行対象（5日に障害があっても6日以降に自動リカバリ）
    const isEligibleDay = jstDay >= 5

    const prevYear = jstMonth === 1 ? jstYear - 1 : jstYear
    const prevMonth = jstMonth === 1 ? 12 : jstMonth - 1
    const billingYearMonth = `${prevYear}-${String(prevMonth).padStart(2, '0')}`

    // 前月1日 00:00:00.000 JST（UTC変換）
    const prevMonthStartUtcMs = Date.UTC(prevYear, prevMonth - 1, 1, 0, 0, 0) - JST_OFFSET_MS
    // 当月1日 00:00:00.000 JST（UTC変換）
    const currentMonthStartUtcMs = Date.UTC(jstYear, jstMonth - 1, 1, 0, 0, 0) - JST_OFFSET_MS

    const prevMonthStartIso = new Date(prevMonthStartUtcMs).toISOString()
    const prevMonthEndIso = new Date(currentMonthStartUtcMs - 1).toISOString()
    const currentMonthStartIso = new Date(currentMonthStartUtcMs).toISOString()

    // 領収書但書の月テンプレート展開用（前月15日 12:00 JST）
    const prevMonthDate = new Date(Date.UTC(prevYear, prevMonth - 1, 15, 3, 0, 0))

    return {
        jstYear,
        jstMonth,
        jstDay,
        isEligibleDay,
        prevYear,
        prevMonth,
        billingYearMonth,
        prevMonthStartIso,
        prevMonthEndIso,
        currentMonthStartIso,
        prevMonthDate,
    }
}

/**
 * JST基準の「YYYY年M月D日」表記を生成する（既存請求書明細のテキスト照合用）
 */
export function formatJstYearMonthDay(dateInput: string | Date): string {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput
    const jst = new Date(d.getTime() + JST_OFFSET_MS)
    return `${jst.getUTCFullYear()}年${jst.getUTCMonth() + 1}月${jst.getUTCDate()}日`
}

/**
 * レッスン実績の請求額を解決する（final_billing_amount -> billing_price -> price）
 */
export function resolveLessonBillingAmount(lesson: {
    final_billing_amount?: number | null
    billing_price?: number | null
    price?: number | null
}): number {
    if (typeof lesson.final_billing_amount === 'number' && lesson.final_billing_amount > 0) {
        return lesson.final_billing_amount
    }
    if (typeof lesson.billing_price === 'number' && lesson.billing_price > 0) {
        return lesson.billing_price
    }
    if (typeof lesson.price === 'number' && lesson.price > 0) {
        return lesson.price
    }
    return 0
}

/**
 * 新しい「単発会員（年額サブスクが有効な会員）」であるかを Stripe 実データで厳密に判定する
 * - 未入会・期限切れ・キャンセル済み・旧月額¥0単発・月謝会員・非サブスク会員はすべて false（対象外）
 * - APIエラー時も誤請求防止のため false を返す
 */
export async function isAnnualSingleSubscriptionStudent(
    student: {
        stripe_subscription_id?: string | null
    },
    stripeClient: Stripe = stripe
): Promise<boolean> {
    if (!student.stripe_subscription_id) {
        return false
    }

    try {
        const sub = await stripeClient.subscriptions.retrieve(student.stripe_subscription_id)
        const isActiveStatus = ['active', 'trialing', 'past_due'].includes(sub.status)
        const hasAnnualItem = sub.items?.data?.some(
            (item) => item.price?.recurring?.interval === 'year'
        )
        return Boolean(isActiveStatus && hasAnnualItem)
    } catch (error) {
        console.warn(
            `[SingleMonthlyBilling] Failed to retrieve subscription ${student.stripe_subscription_id} (treating as ineligible):`,
            error
        )
        return false
    }
}

/**
 * 単発レッスン実績の Stripe 明細タイトルを構築する（JST基準）
 */
export function buildSingleLessonItemDescription(lesson: {
    lesson_date: string
    lesson_master?: { name?: string | null } | { name?: string | null }[] | null
}): string {
    const startDate = new Date(lesson.lesson_date)
    const dateStr = startDate.toLocaleDateString('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        weekday: 'short',
    })
    const lessonMaster = unwrapSingle(lesson.lesson_master)
    const lessonTypeName = lessonMaster?.name || '単発レッスン'
    return `${lessonTypeName} [受講日: ${dateStr}]`
}

/**
 * 既存請求書明細のテキストが「システム管理料・年会費・体験」ではなく実際の単発レッスン請求であるかを判定
 */
export function isLessonLineDescriptionMatch(description: string | null | undefined, jstYmd: string): boolean {
    if (!description) return false
    if (!description.includes(jstYmd)) return false
    if (
        description.includes('システム管理料') ||
        description.includes('年会費') ||
        description.includes('体験')
    ) {
        return false
    }
    return true
}

/**
 * Stripe API 2025-12-15.clover 以降の Invoice.payments 構造から PaymentIntent ID を抽出する
 * 旧APIのトップレベル payment_intent へのフォールバックも維持する
 */
export function extractInvoicePaymentIntentId(invoice: Stripe.Invoice | null | undefined): string | null {
    if (!invoice) return null

    const firstPaymentIntent = invoice.payments?.data?.[0]?.payment?.payment_intent
    if (typeof firstPaymentIntent === 'string' && firstPaymentIntent) {
        return firstPaymentIntent
    }
    if (
        firstPaymentIntent &&
        typeof firstPaymentIntent === 'object' &&
        'id' in firstPaymentIntent &&
        firstPaymentIntent.id
    ) {
        return firstPaymentIntent.id
    }

    const legacyPi = (invoice as any).payment_intent
    if (typeof legacyPi === 'string' && legacyPi) {
        return legacyPi
    }
    if (legacyPi && typeof legacyPi === 'object' && 'id' in legacyPi && legacyPi.id) {
        return legacyPi.id
    }

    return null
}

export interface CustomerInvoiceInspection {
    alreadyBilledForMonth: boolean
    invoicedLessonIds: Set<string>
    invoicedDateStrings: Set<string>
}

/**
 * 顧客の既存 Stripe 請求書（直近100件）を検査し、同月バッチ重複・既請求明細を抽出する
 */
export async function inspectCustomerExistingInvoices(
    customerId: string,
    billingYearMonth: string,
    stripeClient: Stripe = stripe
): Promise<CustomerInvoiceInspection> {
    const invoices = await stripeClient.invoices.list({
        customer: customerId,
        limit: 100,
    })

    let alreadyBilledForMonth = false
    const invoicedLessonIds = new Set<string>()
    const invoicedDateStrings = new Set<string>()

    for (const inv of invoices.data) {
        // 確定相当ステータス（paid / open / uncollectible）の同月バッチのみ重複とみなす（draft / void は除外）
        if (inv.status === 'paid' || inv.status === 'open' || inv.status === 'uncollectible') {
            if (
                inv.metadata?.type === 'single_monthly_batch' &&
                inv.metadata?.billing_month === billingYearMonth
            ) {
                alreadyBilledForMonth = true
            }
        }

        if (inv.status === 'paid' || inv.status === 'open') {
            const lines: Stripe.InvoiceLineItem[] = [...(inv.lines?.data || [])]
            // 明細がページ分割されている場合は listLineItems で全明細を取得して検査する
            if (inv.lines?.has_more === true) {
                let extraPage = await stripeClient.invoices.listLineItems(inv.id, {
                    limit: 100,
                })
                if (extraPage.data.length > 0) {
                    lines.push(...extraPage.data)
                }
                while (extraPage.has_more && extraPage.data.length > 0) {
                    const lastId = extraPage.data[extraPage.data.length - 1]?.id
                    if (!lastId) break
                    extraPage = await stripeClient.invoices.listLineItems(inv.id, {
                        limit: 100,
                        starting_after: lastId,
                    })
                    if (extraPage.data.length > 0) {
                        lines.push(...extraPage.data)
                    }
                }
            }

            for (const line of lines) {
                if (line.metadata?.lesson_id) {
                    invoicedLessonIds.add(line.metadata.lesson_id)
                }
                const desc = line.description || ''
                if (
                    desc &&
                    !desc.includes('システム管理料') &&
                    !desc.includes('年会費') &&
                    !desc.includes('体験')
                ) {
                    const ymdMatch = desc.match(/(\d{4}年\d{1,2}月\d{1,2}日)/)
                    if (ymdMatch) {
                        invoicedDateStrings.add(ymdMatch[1])
                    }
                }
            }
        }
    }

    return {
        alreadyBilledForMonth,
        invoicedLessonIds,
        invoicedDateStrings,
    }
}

export interface FilteredLessonDecision {
    billable: Array<{
        lesson: SingleBillingLessonRecord
        amount: number
        pendingInvoiceItem: Stripe.InvoiceItem | null
    }>
    alreadyInvoiced: Array<{
        lesson: SingleBillingLessonRecord
        amount: number
        reason: string
    }>
}

/**
 * 3重の二重請求防止ガードを通し、請求可能なレッスン実績と既請求済み実績を仕分ける
 */
export async function filterBillableLessonsForStudent(
    lessons: SingleBillingLessonRecord[],
    inspection: CustomerInvoiceInspection,
    stripeClient: Stripe = stripe
): Promise<FilteredLessonDecision> {
    const billable: FilteredLessonDecision['billable'] = []
    const alreadyInvoiced: FilteredLessonDecision['alreadyInvoiced'] = []

    for (const lesson of lessons) {
        const amount = resolveLessonBillingAmount(lesson)
        const jstYmd = formatJstYearMonthDay(lesson.lesson_date)

        // ガード1: 同月バッチが既に存在する場合
        if (inspection.alreadyBilledForMonth) {
            alreadyInvoiced.push({
                lesson,
                amount,
                reason: '当月分の一括請求書が既に発行済みです',
            })
            continue
        }

        // ガード2: 既存請求書（paid/open）の明細に lesson_id または受講日が既に含まれる場合
        if (inspection.invoicedLessonIds.has(lesson.id) || inspection.invoicedDateStrings.has(jstYmd)) {
            alreadyInvoiced.push({
                lesson,
                amount,
                reason: '既存のStripe請求書（決済済み／発行済み）に含まれています',
            })
            continue
        }

        // ガード3: lessons.stripe_invoice_item_id が設定済みの場合の厳密チェック
        if (lesson.stripe_invoice_item_id) {
            try {
                const existingItem = await stripeClient.invoiceItems.retrieve(lesson.stripe_invoice_item_id)
                if (existingItem.invoice) {
                    alreadyInvoiced.push({
                        lesson,
                        amount,
                        reason: `Stripe請求書（${typeof existingItem.invoice === 'string' ? existingItem.invoice : existingItem.invoice.id}）に紐づき済みです`,
                    })
                    continue
                }
                billable.push({
                    lesson,
                    amount,
                    pendingInvoiceItem: existingItem,
                })
            } catch (retrieveErr: any) {
                // 404（手動削除等）や取得失敗時は安全のため再作成せず除外する
                alreadyInvoiced.push({
                    lesson,
                    amount,
                    reason: `記録済みInvoiceItem（${lesson.stripe_invoice_item_id}）がStripe上で確認できないため安全上除外`,
                })
                continue
            }
        } else {
            billable.push({
                lesson,
                amount,
                pendingInvoiceItem: null,
            })
        }
    }

    return { billable, alreadyInvoiced }
}

/**
 * 共通ヘルパー：対象期間の報告済み単発対象候補レッスンを取得する
 */
async function fetchReportedLessonsInRange(options: {
    startIso: string
    endIso?: string
    studentIds?: string[]
}): Promise<SingleBillingLessonRecord[]> {
    // 空配列が明示指定された場合は対象生徒0名として即座に空配列を返す
    if (options.studentIds !== undefined && options.studentIds.length === 0) {
        return []
    }
    const supabase = createAdminClient()

    let query = supabase
        .from('lessons')
        .select(`
            id,
            student_id,
            lesson_date,
            location,
            price,
            billing_price,
            final_billing_amount,
            stripe_invoice_item_id,
            status,
            cancelled_at,
            cancel_penalty,
            lesson_master:lesson_masters (
                name,
                is_trial
            ),
            student:students (
                id,
                full_name,
                student_number,
                status,
                is_bank_transfer,
                stripe_customer_id,
                stripe_subscription_id,
                membership:membership_types!students_membership_type_id_fkey (
                    id,
                    name,
                    fee
                )
            )
        `)
        .gte('lesson_date', options.startIso)
        .order('lesson_date', { ascending: true })

    if (options.endIso) {
        query = query.lte('lesson_date', options.endIso)
    }
    if (options.studentIds && options.studentIds.length > 0) {
        query = query.in('student_id', options.studentIds)
    }

    const { data, error } = await query
    if (error) {
        throw new Error(`レッスン実績の取得に失敗しました: ${error.message}`)
    }

    return (data || []) as unknown as SingleBillingLessonRecord[]
}

/**
 * 指定された lesson ID 群の報告済み単発対象候補レッスンを取得する（明示的オプトイン合算用）
 */
async function fetchReportedLessonsByIds(options: {
    lessonIds: string[]
    studentIds?: string[]
}): Promise<SingleBillingLessonRecord[]> {
    if (options.lessonIds.length === 0) return []
    // 空配列が明示指定された場合は対象生徒0名として即座に空配列を返す
    if (options.studentIds !== undefined && options.studentIds.length === 0) {
        return []
    }
    const supabase = createAdminClient()

    let query = supabase
        .from('lessons')
        .select(`
            id,
            student_id,
            lesson_date,
            location,
            price,
            billing_price,
            final_billing_amount,
            stripe_invoice_item_id,
            status,
            cancelled_at,
            cancel_penalty,
            lesson_master:lesson_masters (
                name,
                is_trial
            ),
            student:students (
                id,
                full_name,
                student_number,
                status,
                is_bank_transfer,
                stripe_customer_id,
                stripe_subscription_id,
                membership:membership_types!students_membership_type_id_fkey (
                    id,
                    name,
                    fee
                )
            )
        `)
        .in('id', options.lessonIds)
        .order('lesson_date', { ascending: true })

    if (options.studentIds && options.studentIds.length > 0) {
        query = query.in('student_id', options.studentIds)
    }

    const { data, error } = await query
    if (error) {
        throw new Error(`追加レッスン実績の取得に失敗しました: ${error.message}`)
    }

    return (data || []) as unknown as SingleBillingLessonRecord[]
}

/**
 * 単発会員（年額サブスク有効会員のみ）の前月1ヶ月分の報告済みレッスン実績を毎月5日にまとめて請求・自動決済する
 */
export async function runSingleMemberMonthlyBilling(options?: {
    now?: Date
    force?: boolean
    studentIds?: string[]
    extraLessonIds?: string[]
    dryRun?: boolean
    maxStudents?: number
    stripeClient?: Stripe
}): Promise<SingleMonthlyBillingRunResult> {
    const stripeClient = options?.stripeClient || stripe
    const window = getJstBillingWindow(options?.now)

    if (!options?.force && !window.isEligibleDay) {
        return {
            success: true,
            skippedReason: 'before_billing_day',
            window,
            processedStudents: 0,
            results: [],
        }
    }

    // studentIds に空配列が指定された場合は全件取得に化けないよう即座に空結果で終了する
    if (options?.studentIds !== undefined && options.studentIds.length === 0) {
        return {
            success: true,
            window,
            processedStudents: 0,
            results: [],
        }
    }

    // 1. 参照元は報告されたレッスン実績（lessonsテーブル）かつ前月1日〜前月末日の1ヶ月分のみ
    const rawLessons = await fetchReportedLessonsInRange({
        startIso: window.prevMonthStartIso,
        endIso: window.prevMonthEndIso,
        studentIds: options?.studentIds,
    })

    // 明示的に extraLessonIds が指定された場合のみ追加取得し、lesson.id で重複排除して合算する
    const mergedLessonsMap = new Map<string, SingleBillingLessonRecord>()
    for (const lesson of rawLessons) {
        mergedLessonsMap.set(lesson.id, lesson)
    }

    if (options?.extraLessonIds && options.extraLessonIds.length > 0) {
        const extraLessons = await fetchReportedLessonsByIds({
            lessonIds: options.extraLessonIds,
            studentIds: options?.studentIds,
        })
        for (const lesson of extraLessons) {
            if (!mergedLessonsMap.has(lesson.id)) {
                mergedLessonsMap.set(lesson.id, lesson)
            }
        }
    }

    const candidateLessons = Array.from(mergedLessonsMap.values())

    if (candidateLessons.length === 0) {
        return {
            success: true,
            window,
            processedStudents: 0,
            results: [],
        }
    }

    // 2. 体験・無料キャンセル・0円を除外して生徒単位でグルーピング
    const grouped = new Map<
        string,
        {
            student: NonNullable<SingleBillingLessonRecord['student']>
            lessons: SingleBillingLessonRecord[]
        }
    >()

    for (const lesson of candidateLessons) {
        const master = unwrapSingle(lesson.lesson_master)
        if (master?.is_trial === true) continue
        // 無料キャンセル（status === 'cancelled' または cancelled_at != null で cancel_penalty !== true）を除外
        if ((lesson.status === 'cancelled' || lesson.cancelled_at != null) && lesson.cancel_penalty !== true) {
            continue
        }
        if (resolveLessonBillingAmount(lesson) <= 0) continue
        if (!lesson.student || !lesson.student_id) continue

        if (!grouped.has(lesson.student_id)) {
            grouped.set(lesson.student_id, {
                student: lesson.student,
                lessons: [],
            })
        }
        grouped.get(lesson.student_id)!.lessons.push(lesson)
    }

    const supabase = createAdminClient()
    const maxStudents = options?.maxStudents ?? 20
    const results: SingleBillingStudentResult[] = []
    let processedCount = 0

    for (const [studentId, entry] of grouped.entries()) {
        const { student, lessons: studentLessons } = entry
        const studentName = student.full_name || '不明'
        const rawLessonIds = studentLessons.map((l) => l.id)
        const rawTotalAmount = studentLessons.reduce((sum, l) => sum + resolveLessonBillingAmount(l), 0)

        // 銀行振込は対象外
        if (student.is_bank_transfer === true) {
            results.push({
                studentId,
                studentName,
                studentNumber: student.student_number,
                status: 'skipped',
                reason: 'bank_transfer',
                totalAmount: rawTotalAmount,
                lessonIds: rawLessonIds,
            })
            continue
        }

        // Stripe顧客未連携は対象外
        if (!student.stripe_customer_id) {
            results.push({
                studentId,
                studentName,
                studentNumber: student.student_number,
                status: 'skipped',
                reason: 'no_stripe_customer',
                totalAmount: rawTotalAmount,
                lessonIds: rawLessonIds,
            })
            continue
        }

        // 新しい単発会員（年額サブスクが有効）のみを対象とする
        const isAnnualSingle = await isAnnualSingleSubscriptionStudent(student, stripeClient)
        if (!isAnnualSingle) {
            results.push({
                studentId,
                studentName,
                studentNumber: student.student_number,
                status: 'skipped',
                reason: 'not_active_annual_single_subscription',
                totalAmount: rawTotalAmount,
                lessonIds: rawLessonIds,
            })
            continue
        }

        const customerId = student.stripe_customer_id

        // 3重の二重請求防止ガードを適用
        const inspection = await inspectCustomerExistingInvoices(
            customerId,
            window.billingYearMonth,
            stripeClient
        )
        if (inspection.alreadyBilledForMonth) {
            results.push({
                studentId,
                studentName,
                studentNumber: student.student_number,
                status: 'skipped',
                reason: 'already_billed_for_month',
                totalAmount: 0,
                lessonIds: rawLessonIds,
            })
            continue
        }

        const filtered = await filterBillableLessonsForStudent(studentLessons, inspection, stripeClient)
        if (filtered.billable.length === 0) {
            results.push({
                studentId,
                studentName,
                studentNumber: student.student_number,
                status: 'skipped',
                reason: 'already_invoiced',
                totalAmount: 0,
                lessonIds: rawLessonIds,
            })
            continue
        }

        if (processedCount >= maxStudents) {
            results.push({
                studentId,
                studentName,
                studentNumber: student.student_number,
                status: 'skipped',
                reason: 'max_students_limit_reached',
                totalAmount: filtered.billable.reduce((s, x) => s + x.amount, 0),
                lessonIds: filtered.billable.map((x) => x.lesson.id),
            })
            continue
        }

        processedCount++

        const billableIds = filtered.billable.map((x) => x.lesson.id)
        const billableAmount = filtered.billable.reduce((s, x) => s + x.amount, 0)

        // ドライラン時はDB・Stripeへの書き込みを一切行わずに返却
        if (options?.dryRun) {
            results.push({
                studentId,
                studentName,
                studentNumber: student.student_number,
                status: 'dry_run',
                totalAmount: billableAmount,
                lessonIds: billableIds,
            })
            continue
        }

        try {
            const customer = await stripeClient.customers.retrieve(customerId)
            if (!customer || ('deleted' in customer && customer.deleted)) {
                results.push({
                    studentId,
                    studentName,
                    studentNumber: student.student_number,
                    status: 'error',
                    totalAmount: billableAmount,
                    lessonIds: billableIds,
                    error: 'Stripe上に有効な顧客データが存在しません',
                })
                continue
            }

            // カード登録状況の確認とデフォルト支払い方法の補完
            const paymentMethods = await stripeClient.paymentMethods.list({
                customer: customerId,
                type: 'card',
                limit: 1,
            })
            const hasCard = paymentMethods.data.length > 0

            if (hasCard && !customer.invoice_settings?.default_payment_method) {
                await stripeClient.customers.update(customerId, {
                    invoice_settings: {
                        default_payment_method: paymentMethods.data[0].id,
                    },
                })
            }

            // 領収書メモ（但書）を「前月分」で生成
            const receiptMemo = resolveInvoiceMemo(customer.metadata, {
                isTrial: false,
                date: window.prevMonthDate,
            })

            const idHash = createHash('sha256')
                .update([...billableIds].sort().join(','))
                .digest('hex')
                .slice(0, 16)
            // 同一試行内のSDK自動リトライはべき等に保ちつつ、draft削除後の別試行リトライ時に24hキャッシュ衝突を防ぐノンス
            const attemptNonce = randomBytes(4).toString('hex')

            // 下書き請求書を作成（既存保留アイテムを勝手に混ぜないよう exclude を指定）
            const draftInvoice = await stripeClient.invoices.create(
                {
                    customer: customerId,
                    collection_method: hasCard ? 'charge_automatically' : 'send_invoice',
                    ...(hasCard ? {} : { days_until_due: 7 }),
                    auto_advance: false,
                    pending_invoice_items_behavior: 'exclude',
                    ...(receiptMemo ? { description: receiptMemo } : {}),
                    metadata: {
                        type: 'single_monthly_batch',
                        billing_month: window.billingYearMonth,
                        student_id: studentId,
                    },
                },
                {
                    idempotencyKey: `single-monthly-${studentId}-${window.billingYearMonth}-${idHash}-${attemptNonce}`,
                }
            )

            const linkedLessons: Array<{
                lesson: SingleBillingLessonRecord
                amount: number
                itemId: string
                oldPendingItemId: string | null
            }> = []

            let finalized: Stripe.Invoice
            try {
                for (const item of filtered.billable) {
                    const { lesson, amount, pendingInvoiceItem } = item
                    const description =
                        pendingInvoiceItem?.description || buildSingleLessonItemDescription(lesson)

                    // 下書き請求書へ紐づくアイテムを作成（旧保留アイテムは finalizeInvoice 成功後に削除する）
                    const createdItem = await stripeClient.invoiceItems.create(
                        {
                            customer: customerId,
                            invoice: draftInvoice.id,
                            amount: pendingInvoiceItem?.amount || amount,
                            currency: pendingInvoiceItem?.currency || 'jpy',
                            description,
                            metadata: {
                                ...(pendingInvoiceItem?.metadata || {}),
                                lesson_id: lesson.id,
                                type: 'deferred_overage',
                            },
                        },
                        {
                            idempotencyKey: `single-lesson-item-${lesson.id}-${idHash}-${attemptNonce}`,
                        }
                    )

                    linkedLessons.push({
                        lesson,
                        amount,
                        itemId: createdItem.id,
                        oldPendingItemId: pendingInvoiceItem?.id || null,
                    })
                }

                if (linkedLessons.length === 0) {
                    await stripeClient.invoices.del(draftInvoice.id).catch(() => {})
                    results.push({
                        studentId,
                        studentName,
                        studentNumber: student.student_number,
                        status: 'skipped',
                        reason: 'no_attachable_items',
                        totalAmount: 0,
                        lessonIds: billableIds,
                    })
                    continue
                }

                // 請求書確定（2025-12-15.clover 対応のため payments を展開取得）
                finalized = await stripeClient.invoices.finalizeInvoice(draftInvoice.id, {
                    expand: ['payments'],
                })
            } catch (finalizeOrItemErr) {
                // 明細作成または確定に失敗した場合は未確定ドラフトを削除し、旧保留アイテムを保護する
                await stripeClient.invoices.del(draftInvoice.id).catch(() => {})
                throw finalizeOrItemErr
            }

            const warnings: string[] = []

            // 請求書確定成功直後（決済実行前）に旧保留アイテムを削除する
            for (const linked of linkedLessons) {
                if (!linked.oldPendingItemId) continue
                try {
                    await stripeClient.invoiceItems.del(linked.oldPendingItemId)
                } catch (delErr: any) {
                    const warnMsg = `旧保留アイテム(${linked.oldPendingItemId})の削除に失敗しました: ${delErr?.message || '不明なエラー'}`
                    console.warn(`[SingleMonthlyBilling] ${warnMsg}`)
                    warnings.push(warnMsg)
                }
            }

            let payErrorMsg: string | undefined

            if (hasCard && finalized.status === 'open') {
                try {
                    finalized = await stripeClient.invoices.pay(finalized.id, {
                        expand: ['payments'],
                    })
                } catch (payErr: any) {
                    payErrorMsg = payErr?.message || '自動決済に失敗しました'
                    console.warn(
                        `[SingleMonthlyBilling] Auto-pay failed for student ${studentId} (invoice ${finalized.id}):`,
                        payErrorMsg
                    )
                }
            }

            const isPaid = finalized.status === 'paid'
            const newScheduleStatus = isPaid ? 'paid' : 'awaiting_payment'
            const paymentIntentId = extractInvoicePaymentIntentId(finalized)
            const nowIso = new Date().toISOString()

            // lessons と対応する lesson_schedules を更新（DB同期失敗時は Stripe 決済を巻き戻さず warnings に記録）
            for (const linked of linkedLessons) {
                const { error: lessonUpdateError } = await supabase
                    .from('lessons')
                    .update({ stripe_invoice_item_id: linked.itemId })
                    .eq('id', linked.lesson.id)

                if (lessonUpdateError) {
                    const warnMsg = `lessons(${linked.lesson.id})のstripe_invoice_item_id更新に失敗しました: ${lessonUpdateError.message}`
                    console.warn(`[SingleMonthlyBilling] ${warnMsg}`)
                    warnings.push(warnMsg)
                }

                try {
                    const scheduleUpdatePayload = {
                        billing_status: newScheduleStatus,
                        stripe_invoice_id: finalized.id,
                        stripe_invoice_item_id: linked.itemId,
                        payment_intent_id: paymentIntentId,
                        notification_sent_at: isPaid ? null : nowIso,
                    }

                    // 旧保留アイテムIDがある場合は一致更新を優先し、0件または未保持時は JST 同日条件で補完する
                    let matchedByOldItem = false
                    if (linked.oldPendingItemId) {
                        const { data: updatedByItem, error: itemSyncError } = await supabase
                            .from('lesson_schedules')
                            .update(scheduleUpdatePayload)
                            .eq('stripe_invoice_item_id', linked.oldPendingItemId)
                            .select('id')

                        if (itemSyncError) {
                            const warnMsg = `lesson_schedules(oldPendingItemId=${linked.oldPendingItemId})の更新に失敗しました: ${itemSyncError.message}`
                            console.warn(`[SingleMonthlyBilling] ${warnMsg}`)
                            warnings.push(warnMsg)
                        } else if (updatedByItem && updatedByItem.length > 0) {
                            matchedByOldItem = true
                        }
                    }

                    if (!matchedByOldItem) {
                        let matchedFallback = false
                        const exactIso = new Date(linked.lesson.lesson_date).toISOString()

                        // 段階1: start_time 厳密一致で更新（澤登 ゆい 0270 等の未報告・同時刻予約にも対応し、別時刻の未報告予約を保護）
                        const { data: exactMatched, error: exactSyncError } = await supabase
                            .from('lesson_schedules')
                            .update(scheduleUpdatePayload)
                            .eq('student_id', studentId)
                            .eq('is_overage', true)
                            .is('stripe_invoice_id', null)
                            .gte('start_time', exactIso)
                            .lte('start_time', exactIso)
                            .select('id')

                        if (exactSyncError) {
                            const warnMsg = `lesson_schedules(lesson=${linked.lesson.id})の厳密時刻一致更新に失敗しました: ${exactSyncError.message}`
                            console.warn(`[SingleMonthlyBilling] ${warnMsg}`)
                            warnings.push(warnMsg)
                        } else if (exactMatched && exactMatched.length > 0) {
                            matchedFallback = true
                        }

                        if (!matchedFallback) {
                            const jstDateStr = new Date(
                                new Date(linked.lesson.lesson_date).getTime() + JST_OFFSET_MS
                            )
                                .toISOString()
                                .slice(0, 10)
                            const dayStartIso = new Date(`${jstDateStr}T00:00:00+09:00`).toISOString()
                            const dayEndIso = new Date(`${jstDateStr}T23:59:59.999+09:00`).toISOString()

                            // 段階2: JST同日 + is_reported = true で報告済みスケジュール一致を試みる
                            const { data: reportedMatched, error: reportedSyncError } = await supabase
                                .from('lesson_schedules')
                                .update(scheduleUpdatePayload)
                                .eq('student_id', studentId)
                                .eq('is_overage', true)
                                .eq('is_reported', true)
                                .is('stripe_invoice_id', null)
                                .gte('start_time', dayStartIso)
                                .lte('start_time', dayEndIso)
                                .select('id')

                            if (reportedSyncError) {
                                const warnMsg = `lesson_schedules(lesson=${linked.lesson.id})の報告済み同日一致更新に失敗しました: ${reportedSyncError.message}`
                                console.warn(`[SingleMonthlyBilling] ${warnMsg}`)
                                warnings.push(warnMsg)
                            } else if (reportedMatched && reportedMatched.length > 0) {
                                matchedFallback = true
                            }

                            // 段階3: 0件の場合のみ、従来の JST同日フォールバック（is_reported 条件なし）を実行
                            if (!matchedFallback) {
                                const { error: fallbackSyncError } = await supabase
                                    .from('lesson_schedules')
                                    .update(scheduleUpdatePayload)
                                    .eq('student_id', studentId)
                                    .eq('is_overage', true)
                                    .is('stripe_invoice_id', null)
                                    .gte('start_time', dayStartIso)
                                    .lte('start_time', dayEndIso)

                                if (fallbackSyncError) {
                                    const warnMsg = `lesson_schedules(lesson=${linked.lesson.id})のフォールバック更新に失敗しました: ${fallbackSyncError.message}`
                                    console.warn(`[SingleMonthlyBilling] ${warnMsg}`)
                                    warnings.push(warnMsg)
                                }
                            }
                        }
                    }
                } catch (schedSyncErr: any) {
                    const warnMsg = `lesson_schedules(lesson=${linked.lesson.id})の同期中に例外が発生しました: ${schedSyncErr?.message || '不明なエラー'}`
                    console.warn(`[SingleMonthlyBilling] ${warnMsg}`, schedSyncErr)
                    warnings.push(warnMsg)
                }
            }

            results.push({
                studentId,
                studentName,
                studentNumber: student.student_number,
                status: isPaid ? 'billed_paid' : 'billed_open',
                invoiceId: finalized.id,
                invoiceStatus: finalized.status,
                hostedInvoiceUrl: finalized.hosted_invoice_url || null,
                totalAmount: linkedLessons.reduce((s, x) => s + x.amount, 0),
                lessonIds: linkedLessons.map((x) => x.lesson.id),
                ...(payErrorMsg ? { error: payErrorMsg } : {}),
                ...(warnings.length > 0 ? { warnings } : {}),
            })
        } catch (err: any) {
            console.error(`[SingleMonthlyBilling] Error billing student ${studentId}:`, err)
            results.push({
                studentId,
                studentName,
                studentNumber: student.student_number,
                status: 'error',
                totalAmount: billableAmount,
                lessonIds: billableIds,
                error: err?.message || '請求処理に失敗しました',
            })
        }
    }

    return {
        success: true,
        window,
        processedStudents: processedCount,
        results,
    }
}

/**
 * 管理画面表示用：新しい単発会員（年額サブスク有効）の報告済みレッスン実績プレビュー（読み取り専用）
 */
export async function getSingleMemberPendingBillingPreview(options?: {
    now?: Date
    stripeClient?: Stripe
}): Promise<SingleMemberPendingBillingPreview> {
    const stripeClient = options?.stripeClient || stripe
    const window = getJstBillingWindow(options?.now)

    // 前月1日以降の報告済みレッスン実績のみ取得
    const rawLessons = await fetchReportedLessonsInRange({
        startIso: window.prevMonthStartIso,
    })

    const annualSubCache = new Map<string, boolean>()
    const prevGrouped = new Map<
        string,
        {
            student: NonNullable<SingleBillingLessonRecord['student']>
            lessons: SingleBillingLessonRecord[]
        }
    >()
    const currentMap = new Map<string, SingleMemberPreviewStudent>()

    const prevEndMs = new Date(window.prevMonthEndIso).getTime()
    const currStartMs = new Date(window.currentMonthStartIso).getTime()

    for (const lesson of rawLessons) {
        const master = unwrapSingle(lesson.lesson_master)
        if (master?.is_trial === true) continue
        if ((lesson.status === 'cancelled' || lesson.cancelled_at != null) && lesson.cancel_penalty !== true) {
            continue
        }
        const amount = resolveLessonBillingAmount(lesson)
        if (amount <= 0) continue
        if (!lesson.student || !lesson.student_id) continue

        const student = lesson.student
        let isAnnualSingle = annualSubCache.get(student.id)
        if (isAnnualSingle === undefined) {
            isAnnualSingle = await isAnnualSingleSubscriptionStudent(student, stripeClient)
            annualSubCache.set(student.id, isAnnualSingle)
        }
        if (!isAnnualSingle) continue

        const lessonMs = new Date(lesson.lesson_date).getTime()
        if (lessonMs <= prevEndMs) {
            if (!prevGrouped.has(student.id)) {
                prevGrouped.set(student.id, { student, lessons: [] })
            }
            prevGrouped.get(student.id)!.lessons.push(lesson)
        } else if (lessonMs >= currStartMs) {
            const membership = unwrapSingle(student.membership)
            if (!currentMap.has(student.id)) {
                currentMap.set(student.id, {
                    studentId: student.id,
                    studentName: student.full_name || '不明',
                    studentNumber: student.student_number,
                    studentStatus: student.status,
                    membershipName: membership?.name || '単発',
                    stripeCustomerId: student.stripe_customer_id,
                    stripeSubscriptionId: student.stripe_subscription_id,
                    isBankTransfer: Boolean(student.is_bank_transfer),
                    canBill: !student.is_bank_transfer && Boolean(student.stripe_customer_id),
                    totalAmount: 0,
                    lessons: [],
                })
            }
            const bucket = currentMap.get(student.id)!
            bucket.totalAmount += amount
            bucket.lessons.push({
                id: lesson.id,
                lessonDate: lesson.lesson_date,
                location: lesson.location || '-',
                lessonName: master?.name || '単発レッスン',
                amount,
                stripeInvoiceItemId: lesson.stripe_invoice_item_id,
            })
        }
    }

    const prevMonthBillableStudents: SingleMemberPreviewStudent[] = []
    const prevMonthAlreadyBilledStudents: SingleMemberPreviewStudent[] = []

    for (const [studentId, entry] of prevGrouped.entries()) {
        const { student, lessons: studentLessons } = entry
        const membership = unwrapSingle(student.membership)
        const membershipName = membership?.name || '単発'

        let skipReason: string | undefined
        if (student.is_bank_transfer) {
            skipReason = '銀行振込のため自動決済対象外'
        } else if (!student.stripe_customer_id) {
            skipReason = 'Stripe顧客未連携'
        }

        if (!student.stripe_customer_id) {
            prevMonthBillableStudents.push({
                studentId,
                studentName: student.full_name || '不明',
                studentNumber: student.student_number,
                studentStatus: student.status,
                membershipName,
                stripeCustomerId: null,
                stripeSubscriptionId: student.stripe_subscription_id,
                isBankTransfer: Boolean(student.is_bank_transfer),
                canBill: false,
                skipReason,
                totalAmount: studentLessons.reduce((s, l) => s + resolveLessonBillingAmount(l), 0),
                lessons: studentLessons.map((l) => ({
                    id: l.id,
                    lessonDate: l.lesson_date,
                    location: l.location || '-',
                    lessonName: unwrapSingle(l.lesson_master)?.name || '単発レッスン',
                    amount: resolveLessonBillingAmount(l),
                    stripeInvoiceItemId: l.stripe_invoice_item_id,
                })),
            })
            continue
        }

        const inspection = await inspectCustomerExistingInvoices(
            student.stripe_customer_id,
            window.billingYearMonth,
            stripeClient
        )
        const filtered = await filterBillableLessonsForStudent(
            studentLessons,
            inspection,
            stripeClient
        )

        if (filtered.billable.length > 0) {
            prevMonthBillableStudents.push({
                studentId,
                studentName: student.full_name || '不明',
                studentNumber: student.student_number,
                studentStatus: student.status,
                membershipName,
                stripeCustomerId: student.stripe_customer_id,
                stripeSubscriptionId: student.stripe_subscription_id,
                isBankTransfer: Boolean(student.is_bank_transfer),
                canBill: !skipReason,
                ...(skipReason ? { skipReason } : {}),
                totalAmount: filtered.billable.reduce((s, x) => s + x.amount, 0),
                lessons: filtered.billable.map((x) => ({
                    id: x.lesson.id,
                    lessonDate: x.lesson.lesson_date,
                    location: x.lesson.location || '-',
                    lessonName: unwrapSingle(x.lesson.lesson_master)?.name || '単発レッスン',
                    amount: x.amount,
                    stripeInvoiceItemId: x.lesson.stripe_invoice_item_id,
                    statusNote: x.pendingInvoiceItem ? '既存保留アイテム移行' : '未請求実績',
                })),
            })
        }

        if (filtered.alreadyInvoiced.length > 0) {
            prevMonthAlreadyBilledStudents.push({
                studentId,
                studentName: student.full_name || '不明',
                studentNumber: student.student_number,
                studentStatus: student.status,
                membershipName,
                stripeCustomerId: student.stripe_customer_id,
                stripeSubscriptionId: student.stripe_subscription_id,
                isBankTransfer: Boolean(student.is_bank_transfer),
                canBill: false,
                totalAmount: filtered.alreadyInvoiced.reduce((s, x) => s + x.amount, 0),
                lessons: filtered.alreadyInvoiced.map((x) => ({
                    id: x.lesson.id,
                    lessonDate: x.lesson.lesson_date,
                    location: x.lesson.location || '-',
                    lessonName: unwrapSingle(x.lesson.lesson_master)?.name || '単発レッスン',
                    amount: x.amount,
                    stripeInvoiceItemId: x.lesson.stripe_invoice_item_id,
                    statusNote: x.reason,
                })),
            })
        }
    }

    return {
        window,
        prevMonthBillableStudents,
        prevMonthAlreadyBilledStudents,
        currentMonthReportedStudents: Array.from(currentMap.values()),
    }
}
