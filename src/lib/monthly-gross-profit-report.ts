import {
    formatDateTimeJst,
    resolveSpreadsheetId,
    type NormalizedSucceededPayment,
    type NormalizedSucceededRefund,
    type SheetsClientLike,
    type SheetWriteResult,
} from './weekly-sales-report'
import {
    calculateLessonReward,
    DEFAULT_REWARD_SETTINGS,
    type LessonData,
    type RewardSettings,
} from './reward-system'

export const DEFAULT_SALES_REPORT_SPREADSHEET_ID =
    '1JqQphNAOdYLLIfsefbsBSixUwSaLq87PTYbG4Qodzxk'

export const MONTHLY_GROSS_PROFIT_SHEET_TITLE = '月次粗利'

export const MONTHLY_GROSS_PROFIT_HEADERS = [
    '月',
    '確定売上合計',
    'コーチ報酬合計',
    '粗利',
    '粗利率',
    '生成日時',
] as const

const JST_OFFSET_MS = 9 * 60 * 60 * 1000

export interface MonthDateRangeJst {
    /** YYYY-MM */
    yearMonth: string
    year: number
    /** 1..12 */
    month: number
    /** YYYY-MM-01 */
    monthStartDate: string
    /** YYYY-MM-DD */
    monthEndDate: string
    /** UTC Date corresponding to 1st day 00:00:00.000 JST */
    startUtc: Date
    /** UTC Date corresponding to last day 23:59:59.999 JST */
    endUtc: Date
    /** Unix timestamp (seconds) for 1st day 00:00:00 JST */
    startUnix: number
    /** Unix timestamp (seconds) for last day 23:59:59 JST */
    endUnix: number
}

export interface CoachProfileForReward {
    id: string
    full_name?: string | null
    email?: string | null
    role?: string | null
    override_coach_rank?: number | null
    distant_reward_fee?: number | null
}

export interface LessonMasterJoinRecord {
    id: string
    name?: string | null
    unit_price?: number | null
    pair_unit_price?: number | null
    is_trial?: boolean | null
}

export interface MembershipTypeLessonJoinRecord {
    lesson_master_id: string
    reward_price: number | null
}

export interface StudentJoinRecord {
    id?: string | null
    full_name?: string | null
    is_two_person_lesson?: boolean | null
    is_default_distant_option?: boolean | null
    membership_types?:
        | {
              id: string
              membership_type_lessons?:
                  | MembershipTypeLessonJoinRecord[]
                  | MembershipTypeLessonJoinRecord
                  | null
          }
        | Array<{
              id: string
              membership_type_lessons?:
                  | MembershipTypeLessonJoinRecord[]
                  | MembershipTypeLessonJoinRecord
                  | null
          }>
        | null
    student_coaches?:
        | Array<{
              coach_id: string
              option_reward_fee?: number | null
              option_reward_note?: string | null
          }>
        | {
              coach_id: string
              option_reward_fee?: number | null
              option_reward_note?: string | null
          }
        | null
}

export interface ProfileJoinRecord {
    id?: string | null
    full_name?: string | null
    email?: string | null
    role?: string | null
    override_coach_rank?: number | null
    distant_reward_fee?: number | null
}

export interface LessonRecordForReward {
    id: string
    lesson_date: string
    price?: number | null
    base_price?: number | null
    base_reward?: number | null
    final_reward_amount?: number | null
    facility_fee?: number | null
    expense_reimbursement?: number | null
    coach_id: string
    attendance_type?: string | null
    student_id?: string | null
    location?: string | null
    status?: string | null
    lesson_masters?: LessonMasterJoinRecord | LessonMasterJoinRecord[] | null
    profiles?: ProfileJoinRecord | ProfileJoinRecord[] | null
    students?: StudentJoinRecord | StudentJoinRecord[] | null
}

export interface CoachRewardBreakdownItem {
    coachId: string
    coachName: string
    role: string
    isOwnerZeroCost: boolean
    appliedRate: number
    lessonCount: number
    rewardTotal: number
}

export interface MonthlyGrossProfitReportRow {
    /** YYYY-MM */
    month: string
    confirmedTotalSales: number
    coachRewardTotal: number
    grossProfit: number
    grossProfitRatePercent: number | null
    grossProfitRateDisplay: string
    generatedAt: string
    meta: {
        grossPaidSales: number
        refundAmount: number
        paymentCount: number
        refundCount: number
        totalLessonCount: number
        ownerLessonCount: number
        nonOwnerLessonCount: number
        coachBreakdowns: CoachRewardBreakdownItem[]
    }
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | undefined {
    if (Array.isArray(value)) {
        return value[0]
    }
    return value ?? undefined
}

/**
 * Computes exact JST month boundaries (1st 00:00:00.000 JST .. last day 23:59:59.999 JST)
 * independent of host timezone.
 */
export function getMonthRangeJst(year: number, month: number): MonthDateRangeJst {
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
        throw new Error(`Invalid year/month for JST range: ${year}-${month}`)
    }

    const monthPadded = String(month).padStart(2, '0')
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
    const lastDayPadded = String(lastDay).padStart(2, '0')

    const startJstWall = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0))
    const endJstWall = new Date(Date.UTC(year, month - 1, lastDay, 23, 59, 59, 999))

    const startUtc = new Date(startJstWall.getTime() - JST_OFFSET_MS)
    const endUtc = new Date(endJstWall.getTime() - JST_OFFSET_MS)

    const yearMonth = `${year}-${monthPadded}`

    return {
        yearMonth,
        year,
        month,
        monthStartDate: `${yearMonth}-01`,
        monthEndDate: `${yearMonth}-${lastDayPadded}`,
        startUtc,
        endUtc,
        startUnix: Math.floor(startUtc.getTime() / 1000),
        endUnix: Math.floor(endUtc.getTime() / 1000),
    }
}

/**
 * Computes the previous calendar month in JST relative to a given reference Date.
 */
export function getPreviousMonthRangeJst(referenceDate: Date = new Date()): MonthDateRangeJst {
    const refJst = new Date(referenceDate.getTime() + JST_OFFSET_MS)
    const year = refJst.getUTCFullYear()
    const month = refJst.getUTCMonth() + 1 // 1..12

    if (month === 1) {
        return getMonthRangeJst(year - 1, 12)
    }
    return getMonthRangeJst(year, month - 1)
}

/**
 * Parses a 'YYYY-MM' query parameter strictly into a MonthDateRangeJst, or null if invalid.
 */
export function parseYearMonthParam(input: string): MonthDateRangeJst | null {
    const match = input.trim().match(/^(\d{4})-(0[1-9]|1[0-2])$/)
    if (!match) return null
    const year = Number(match[1])
    const month = Number(match[2])
    return getMonthRangeJst(year, month)
}

/**
 * Computes the 3-month lookback period [M-3 00:00 JST .. M-1 23:59:59.999 JST]
 * used to determine a coach's monthly reward rank rate.
 */
export function getRankLookbackRangeJst(targetMonth: MonthDateRangeJst): {
    startUtc: Date
    endUtc: Date
} {
    const targetIdx = targetMonth.year * 12 + (targetMonth.month - 1)
    const startIdx = targetIdx - 3
    const endIdx = targetIdx - 1

    const startRange = getMonthRangeJst(Math.floor(startIdx / 12), (startIdx % 12) + 1)
    const endRange = getMonthRangeJst(Math.floor(endIdx / 12), (endIdx % 12) + 1)

    return {
        startUtc: startRange.startUtc,
        endUtc: endRange.endUtc,
    }
}

/**
 * Owner Decision (案A):
 * Representative (新吉) / admin / owner lessons carry 0 JPY cost (no deemed cost).
 */
export function isOwnerZeroCostCoach(
    profile?: Pick<CoachProfileForReward, 'role' | 'full_name' | 'email'> | null
): boolean {
    if (!profile) return false
    if (profile.role === 'admin' || profile.role === 'owner') {
        return true
    }
    const cleanName = (profile.full_name || '').replace(/[\s　]+/g, '')
    return cleanName.includes('新吉')
}

/**
 * Identifies member-cancelled lesson records that were not conducted.
 * Note: Coach late-cancel reports (location = 'キャンセル', status = 'scheduled') are NOT excluded.
 */
export function isCancelledLesson(lesson: Pick<LessonRecordForReward, 'status'>): boolean {
    const normalized = (lesson.status || '').trim().toLowerCase()
    return normalized === 'cancelled' || normalized === 'canceled'
}

/**
 * Calculates a coach's applicable reward rate for a target JST month using the
 * previous 3 full JST months' non-cancelled lesson count.
 */
export function calculateCoachRateForMonthJst(
    coachId: string,
    allLessons: LessonRecordForReward[],
    targetMonth: MonthDateRangeJst,
    overrideRate?: number | null,
    settings: RewardSettings = DEFAULT_REWARD_SETTINGS
): number {
    if (typeof overrideRate === 'number' && Number.isFinite(overrideRate) && overrideRate > 0) {
        return overrideRate
    }

    const lookback = getRankLookbackRangeJst(targetMonth)
    const startMs = lookback.startUtc.getTime()
    const endMs = lookback.endUtc.getTime()

    let pastCount = 0
    for (const lesson of allLessons) {
        if (lesson.coach_id !== coachId) continue
        if (isCancelledLesson(lesson)) continue
        const lessonMs = Date.parse(lesson.lesson_date)
        if (!Number.isFinite(lessonMs)) continue
        if (lessonMs >= startMs && lessonMs <= endMs) {
            pastCount += 1
        }
    }

    const average = pastCount / 3
    const sortedThresholds = [...settings.rank_thresholds].sort((a, b) => b.average - a.average)
    for (const threshold of sortedThresholds) {
        if (average >= threshold.average) {
            return threshold.rate
        }
    }

    return 0.5
}

/**
 * Normalizes a lesson record into the strict LessonData shape expected by reward-system.ts.
 */
function normalizeLessonForRewardCalculation(
    raw: LessonRecordForReward,
    resolvedCoachProfile?: CoachProfileForReward
): LessonData {
    const rawMaster = unwrapSingle(raw.lesson_masters)
    const rawProfile = unwrapSingle(raw.profiles)
    const rawStudent = unwrapSingle(raw.students)

    const rawMembership = rawStudent ? unwrapSingle(rawStudent.membership_types) : undefined
    const rawMembershipLessons = rawMembership?.membership_type_lessons
    const normalizedMembershipLessons = rawMembershipLessons
        ? Array.isArray(rawMembershipLessons)
            ? rawMembershipLessons
            : [rawMembershipLessons]
        : undefined

    const distantFee =
        resolvedCoachProfile?.distant_reward_fee ?? rawProfile?.distant_reward_fee ?? undefined
    const effectiveRole =
        resolvedCoachProfile?.role ?? rawProfile?.role ?? 'coach'

    return {
        id: raw.id,
        lesson_date: raw.lesson_date,
        price: raw.price ?? 0,
        base_price: raw.base_price ?? undefined,
        base_reward: raw.base_reward ?? undefined,
        final_reward_amount: raw.final_reward_amount ?? undefined,
        expense_reimbursement: raw.expense_reimbursement ?? undefined,
        coach_id: raw.coach_id,
        attendance_type: raw.attendance_type ?? undefined,
        student_id: raw.student_id ?? undefined,
        lesson_masters: rawMaster
            ? {
                  id: rawMaster.id,
                  name: rawMaster.name ?? undefined,
                  unit_price: rawMaster.unit_price ?? 0,
                  pair_unit_price: rawMaster.pair_unit_price ?? null,
                  is_trial: Boolean(rawMaster.is_trial),
              }
            : undefined,
        students: rawStudent
            ? {
                  id: rawStudent.id ?? undefined,
                  full_name: rawStudent.full_name ?? undefined,
                  is_two_person_lesson: rawStudent.is_two_person_lesson ?? undefined,
                  is_default_distant_option: rawStudent.is_default_distant_option ?? undefined,
                  membership_types: rawMembership
                      ? {
                            id: rawMembership.id,
                            membership_type_lessons: normalizedMembershipLessons,
                        }
                      : undefined,
                  student_coaches: rawStudent.student_coaches ?? undefined,
              }
            : undefined,
        profiles: {
            distant_reward_fee: distantFee,
            role: effectiveRole,
        },
    }
}

/**
 * Aggregates Stripe succeeded payments minus succeeded refunds within the target JST month.
 */
export function aggregateMonthlyConfirmedSales(params: {
    monthRange: MonthDateRangeJst
    payments: NormalizedSucceededPayment[]
    refunds: NormalizedSucceededRefund[]
}): {
    grossPaidSales: number
    refundAmount: number
    confirmedTotalSales: number
    paymentCount: number
    refundCount: number
} {
    const { monthRange, payments, refunds } = params

    let grossPaidSales = 0
    let paymentCount = 0
    const seenPaymentIds = new Set<string>()

    for (const payment of payments) {
        if (!payment || payment.amount <= 0) continue
        if (payment.paidAtUnix < monthRange.startUnix || payment.paidAtUnix > monthRange.endUnix) {
            continue
        }
        if (seenPaymentIds.has(payment.id)) continue
        seenPaymentIds.add(payment.id)

        grossPaidSales += payment.amount
        paymentCount += 1
    }

    let refundAmount = 0
    let refundCount = 0
    const seenRefundIds = new Set<string>()

    for (const refund of refunds) {
        if (!refund || refund.amount <= 0) continue
        if (refund.status !== 'succeeded') continue
        if (refund.createdUnix < monthRange.startUnix || refund.createdUnix > monthRange.endUnix) {
            continue
        }
        if (seenRefundIds.has(refund.id)) continue
        seenRefundIds.add(refund.id)

        refundAmount += refund.amount
        refundCount += 1
    }

    return {
        grossPaidSales,
        refundAmount,
        confirmedTotalSales: grossPaidSales - refundAmount,
        paymentCount,
        refundCount,
    }
}

/**
 * Aggregates conducted coach rewards (gross, implementation basis) within the target JST month.
 * Representative (新吉) / admin / owner lessons have 0 JPY cost per Owner Decision (案A).
 */
export function aggregateMonthlyCoachRewards(params: {
    monthRange: MonthDateRangeJst
    lessons: LessonRecordForReward[]
    coaches?: CoachProfileForReward[]
    rewardSettings?: RewardSettings
}): {
    coachRewardTotal: number
    totalLessonCount: number
    ownerLessonCount: number
    nonOwnerLessonCount: number
    coachBreakdowns: CoachRewardBreakdownItem[]
} {
    const {
        monthRange,
        lessons,
        coaches = [],
        rewardSettings = DEFAULT_REWARD_SETTINGS,
    } = params

    // Deduplicate lessons by ID while preserving input order
    const seenLessonIds = new Set<string>()
    const uniqueLessons: LessonRecordForReward[] = []
    for (const lesson of lessons) {
        if (!lesson || !lesson.id) continue
        if (seenLessonIds.has(lesson.id)) continue
        seenLessonIds.add(lesson.id)
        uniqueLessons.push(lesson)
    }

    // Build merged coach profile map (explicit profiles + joined lesson.profiles)
    const coachMap = new Map<string, CoachProfileForReward>()
    for (const c of coaches) {
        coachMap.set(c.id, c)
    }
    for (const lesson of uniqueLessons) {
        if (!lesson.coach_id) continue
        const joinedProfile = unwrapSingle(lesson.profiles)
        if (!joinedProfile) continue
        const existing = coachMap.get(lesson.coach_id)
        if (!existing) {
            coachMap.set(lesson.coach_id, {
                id: lesson.coach_id,
                full_name: joinedProfile.full_name,
                email: joinedProfile.email,
                role: joinedProfile.role,
                override_coach_rank: joinedProfile.override_coach_rank,
                distant_reward_fee: joinedProfile.distant_reward_fee,
            })
        } else {
            coachMap.set(lesson.coach_id, {
                ...existing,
                full_name: existing.full_name ?? joinedProfile.full_name,
                email: existing.email ?? joinedProfile.email,
                role: existing.role ?? joinedProfile.role,
                override_coach_rank:
                    existing.override_coach_rank ?? joinedProfile.override_coach_rank,
                distant_reward_fee:
                    existing.distant_reward_fee ?? joinedProfile.distant_reward_fee,
            })
        }
    }

    const startMs = monthRange.startUtc.getTime()
    const endMs = monthRange.endUtc.getTime()

    const coachRateCache = new Map<string, number>()
    const breakdownMap = new Map<string, CoachRewardBreakdownItem>()

    let coachRewardTotal = 0
    let totalLessonCount = 0
    let ownerLessonCount = 0
    let nonOwnerLessonCount = 0

    for (const lesson of uniqueLessons) {
        if (isCancelledLesson(lesson)) continue
        const lessonMs = Date.parse(lesson.lesson_date)
        if (!Number.isFinite(lessonMs) || lessonMs < startMs || lessonMs > endMs) {
            continue
        }

        totalLessonCount += 1

        const coachProfile = coachMap.get(lesson.coach_id)
        const ownerZero = isOwnerZeroCostCoach(coachProfile)

        let rate = 0
        let reward = 0

        if (ownerZero) {
            // Owner Decision (案A): 代表（新吉）自身のレッスンは原価0円。見なし原価も計上しない
            ownerLessonCount += 1
            reward = 0
            rate = 0
        } else {
            nonOwnerLessonCount += 1
            if (coachRateCache.has(lesson.coach_id)) {
                rate = coachRateCache.get(lesson.coach_id)!
            } else {
                rate = calculateCoachRateForMonthJst(
                    lesson.coach_id,
                    uniqueLessons,
                    monthRange,
                    coachProfile?.override_coach_rank,
                    rewardSettings
                )
                coachRateCache.set(lesson.coach_id, rate)
            }

            if (
                lesson.final_reward_amount !== null &&
                lesson.final_reward_amount !== undefined
            ) {
                reward = lesson.final_reward_amount
            } else {
                const normalizedLesson = normalizeLessonForRewardCalculation(lesson, coachProfile)
                reward = calculateLessonReward(normalizedLesson, rate, rewardSettings)
            }

            coachRewardTotal += reward
        }

        const existingBreakdown = breakdownMap.get(lesson.coach_id)
        if (existingBreakdown) {
            existingBreakdown.lessonCount += 1
            existingBreakdown.rewardTotal += reward
        } else {
            breakdownMap.set(lesson.coach_id, {
                coachId: lesson.coach_id,
                coachName: coachProfile?.full_name || '名称未設定',
                role: coachProfile?.role || 'coach',
                isOwnerZeroCost: ownerZero,
                appliedRate: rate,
                lessonCount: 1,
                rewardTotal: reward,
            })
        }
    }

    return {
        coachRewardTotal,
        totalLessonCount,
        ownerLessonCount,
        nonOwnerLessonCount,
        coachBreakdowns: Array.from(breakdownMap.values()),
    }
}

/**
 * Formats gross profit rate as 1 decimal place percentage string (e.g. '70.9%'),
 * or '-' when confirmedTotalSales <= 0 to avoid division by zero.
 */
export function formatGrossProfitRate(
    confirmedTotalSales: number,
    grossProfit: number
): { percent: number | null; display: string } {
    if (confirmedTotalSales <= 0) {
        return { percent: null, display: '-' }
    }
    const percent = Math.round((grossProfit / confirmedTotalSales) * 1000) / 10
    return {
        percent,
        display: `${percent.toFixed(1)}%`,
    }
}

/**
 * Aggregates monthly confirmed sales and coach rewards into a MonthlyGrossProfitReportRow.
 */
export function aggregateMonthlyGrossProfitReport(params: {
    monthRange: MonthDateRangeJst
    payments: NormalizedSucceededPayment[]
    refunds: NormalizedSucceededRefund[]
    lessons: LessonRecordForReward[]
    coaches?: CoachProfileForReward[]
    rewardSettings?: RewardSettings
    generatedAt?: Date
}): MonthlyGrossProfitReportRow {
    const {
        monthRange,
        payments,
        refunds,
        lessons,
        coaches,
        rewardSettings,
        generatedAt = new Date(),
    } = params

    const sales = aggregateMonthlyConfirmedSales({
        monthRange,
        payments,
        refunds,
    })

    const rewards = aggregateMonthlyCoachRewards({
        monthRange,
        lessons,
        coaches,
        rewardSettings,
    })

    const grossProfit = sales.confirmedTotalSales - rewards.coachRewardTotal
    const rate = formatGrossProfitRate(sales.confirmedTotalSales, grossProfit)

    return {
        month: monthRange.yearMonth,
        confirmedTotalSales: sales.confirmedTotalSales,
        coachRewardTotal: rewards.coachRewardTotal,
        grossProfit,
        grossProfitRatePercent: rate.percent,
        grossProfitRateDisplay: rate.display,
        generatedAt: formatDateTimeJst(generatedAt),
        meta: {
            grossPaidSales: sales.grossPaidSales,
            refundAmount: sales.refundAmount,
            paymentCount: sales.paymentCount,
            refundCount: sales.refundCount,
            totalLessonCount: rewards.totalLessonCount,
            ownerLessonCount: rewards.ownerLessonCount,
            nonOwnerLessonCount: rewards.nonOwnerLessonCount,
            coachBreakdowns: rewards.coachBreakdowns,
        },
    }
}

/**
 * Converts a MonthlyGrossProfitReportRow into the 6-column array matching MONTHLY_GROSS_PROFIT_HEADERS.
 */
export function formatMonthlyGrossProfitRowValues(
    row: MonthlyGrossProfitReportRow
): (string | number)[] {
    return [
        row.month,
        row.confirmedTotalSales,
        row.coachRewardTotal,
        row.grossProfit,
        row.grossProfitRateDisplay,
        row.generatedAt,
    ]
}

/**
 * Normalizes Column A month cell values (handles Google Sheets auto-parsed date/slash formats)
 * back to 'YYYY-MM' so idempotent overwrites work reliably.
 */
export function normalizeMonthCell(cellValue: unknown): string {
    if (cellValue === null || cellValue === undefined) return ''
    const raw = String(cellValue).normalize('NFKC').trim().replace(/^'+/, '')
    if (!raw) return ''

    const isoOrSlashMatch = raw.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/)
    if (isoOrSlashMatch) {
        return `${isoOrSlashMatch[1]}-${isoOrSlashMatch[2].padStart(2, '0')}`
    }

    const jpMatch = raw.match(/^(\d{4})年(\d{1,2})月(?:\d{1,2}日)?$/)
    if (jpMatch) {
        return `${jpMatch[1]}-${jpMatch[2].padStart(2, '0')}`
    }

    return raw
}

/**
 * Writes (or idempotently updates in place if month already exists) a MonthlyGrossProfitReportRow
 * to the '月次粗利' tab of the target Google Spreadsheet.
 */
export async function writeMonthlyGrossProfitReportToSheet(params: {
    report: MonthlyGrossProfitReportRow
    spreadsheetIdOrUrl?: string
    sheetTitle?: string
    sheetsClient?: SheetsClientLike
}): Promise<SheetWriteResult> {
    const rawId =
        params.spreadsheetIdOrUrl ||
        process.env.SALES_REPORT_SPREADSHEET_ID ||
        process.env.WEEKLY_SALES_REPORT_SPREADSHEET_ID ||
        DEFAULT_SALES_REPORT_SPREADSHEET_ID

    const spreadsheetId = resolveSpreadsheetId(rawId)
    if (!spreadsheetId) {
        throw new Error(
            '売上レポート出力先のスプレッドシートID（SALES_REPORT_SPREADSHEET_ID）が設定されていません。'
        )
    }

    const sheetTitle = params.sheetTitle || MONTHLY_GROSS_PROFIT_SHEET_TITLE

    let sheets: SheetsClientLike
    if (params.sheetsClient) {
        sheets = params.sheetsClient
    } else {
        const [{ google }, { getGoogleAuthClient, getGoogleAuthClientAsync }] = await Promise.all([
            import('googleapis'),
            import('@/lib/google-analytics'),
        ])
        const scopes = ['https://www.googleapis.com/auth/spreadsheets']
        const auth = getGoogleAuthClient(scopes) || (await getGoogleAuthClientAsync(scopes))
        if (!auth) {
            throw new Error(
                'Googleサービスアカウント認証情報（GOOGLE_SERVICE_ACCOUNT_KEY）が設定されていないか不正です。'
            )
        }
        sheets = google.sheets({ version: 'v4', auth }) as unknown as SheetsClientLike
    }

    // 1. Ensure target tab ('月次粗利') exists without touching existing tabs
    const metaRes = await sheets.spreadsheets.get({ spreadsheetId })
    const sheetExists = metaRes.data.sheets?.some(
        (s) => s.properties?.title === sheetTitle
    )

    if (!sheetExists) {
        await sheets.spreadsheets.batchUpdate({
            spreadsheetId,
            requestBody: {
                requests: [
                    {
                        addSheet: {
                            properties: {
                                title: sheetTitle,
                            },
                        },
                    },
                ],
            },
        })
    }

    // 2. Read existing values in A:F to check headers and existing month row
    const getRes = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `${sheetTitle}!A:F`,
    })
    let existingRows = getRes.data.values || []

    // Insert header row if the tab is completely empty
    if (existingRows.length === 0) {
        const headerRow = [...MONTHLY_GROSS_PROFIT_HEADERS]
        await sheets.spreadsheets.values.update({
            spreadsheetId,
            range: `${sheetTitle}!A1:F1`,
            valueInputOption: 'USER_ENTERED',
            requestBody: {
                values: [headerRow],
            },
        })
        existingRows = [headerRow]
    }

    const rowValues = formatMonthlyGrossProfitRowValues(params.report)

    // 3. Idempotency check: Find existing row with the same month in Column A
    let matchingRowIndex = -1
    for (let i = 0; i < existingRows.length; i++) {
        const cellA = normalizeMonthCell(existingRows[i]?.[0])
        if (cellA === params.report.month) {
            matchingRowIndex = i
            break
        }
    }

    if (matchingRowIndex !== -1) {
        const sheetRowNumber = matchingRowIndex + 1
        await sheets.spreadsheets.values.update({
            spreadsheetId,
            range: `${sheetTitle}!A${sheetRowNumber}:F${sheetRowNumber}`,
            valueInputOption: 'USER_ENTERED',
            requestBody: {
                values: [rowValues],
            },
        })
        return {
            action: 'updated',
            rowNumber: sheetRowNumber,
            spreadsheetId,
            sheetTitle,
        }
    }

    // 4. Append new row if month does not exist yet
    await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: `${sheetTitle}!A:F`,
        valueInputOption: 'USER_ENTERED',
        insertDataOption: 'INSERT_ROWS',
        requestBody: {
            values: [rowValues],
        },
    })

    return {
        action: 'appended',
        rowNumber: existingRows.length + 1,
        spreadsheetId,
        sheetTitle,
    }
}

export function parseRewardSettings(rawValue?: string | null): RewardSettings {
    if (!rawValue) return DEFAULT_REWARD_SETTINGS
    try {
        const parsed = JSON.parse(rawValue) as Partial<RewardSettings> | null
        if (!parsed || typeof parsed !== 'object') return DEFAULT_REWARD_SETTINGS
        return {
            rank_thresholds:
                Array.isArray(parsed.rank_thresholds) && parsed.rank_thresholds.length > 0
                    ? parsed.rank_thresholds
                    : DEFAULT_REWARD_SETTINGS.rank_thresholds,
            trial_standard:
                typeof parsed.trial_standard === 'number'
                    ? parsed.trial_standard
                    : DEFAULT_REWARD_SETTINGS.trial_standard,
            trial_special:
                typeof parsed.trial_special === 'number'
                    ? parsed.trial_special
                    : DEFAULT_REWARD_SETTINGS.trial_special,
            special_rate:
                typeof parsed.special_rate === 'number'
                    ? parsed.special_rate
                    : DEFAULT_REWARD_SETTINGS.special_rate,
            pair_bonus:
                typeof parsed.pair_bonus === 'number'
                    ? parsed.pair_bonus
                    : DEFAULT_REWARD_SETTINGS.pair_bonus,
            facility_fee:
                typeof parsed.facility_fee === 'number'
                    ? parsed.facility_fee
                    : DEFAULT_REWARD_SETTINGS.facility_fee,
        }
    } catch {
        return DEFAULT_REWARD_SETTINGS
    }
}

const LESSONS_SELECT_FULL = `
    id, lesson_date, price, base_price, base_reward, final_reward_amount,
    expense_reimbursement, coach_id, attendance_type, student_id, location, status,
    lesson_masters (id, name, unit_price, pair_unit_price, is_trial),
    profiles (id, full_name, email, role, override_coach_rank, distant_reward_fee),
    students (
        id,
        full_name,
        is_two_person_lesson,
        is_default_distant_option,
        student_coaches (coach_id, option_reward_fee, option_reward_note),
        membership_types!students_membership_type_id_fkey (
            id,
            membership_type_lessons (lesson_master_id, reward_price)
        )
    )
`

const LESSONS_SELECT_FALLBACK = `
    id, lesson_date, price, base_price, base_reward, final_reward_amount,
    coach_id, attendance_type, student_id, location,
    lesson_masters (id, name, unit_price, is_trial),
    profiles (id, full_name, email, role, override_coach_rank, distant_reward_fee),
    students (
        id,
        full_name,
        is_two_person_lesson,
        is_default_distant_option,
        student_coaches (coach_id, option_reward_fee, option_reward_note),
        membership_types!students_membership_type_id_fkey (
            id,
            membership_type_lessons (lesson_master_id, reward_price)
        )
    )
`

/**
 * Fetches Stripe payments/refunds and CRM lessons/coaches/reward_settings for the target JST month
 * (plus prior 3 months of lessons for rank lookback) and computes MonthlyGrossProfitReportRow.
 */
export async function fetchAndBuildMonthlyGrossProfitReport(
    monthRange: MonthDateRangeJst,
    generatedAt: Date = new Date()
): Promise<MonthlyGrossProfitReportRow> {
    const [{ createAdminClient }, { stripe }] = await Promise.all([
        import('@/lib/supabase/admin'),
        import('@/lib/stripe'),
    ])

    const supabase = createAdminClient()
    const lookbackRange = getRankLookbackRangeJst(monthRange)

    // 1. Fetch Stripe succeeded charges & refunds in [startUnix, endUnix]
    const payments: NormalizedSucceededPayment[] = []
    for await (const charge of stripe.charges.list({
        created: { gte: monthRange.startUnix, lte: monthRange.endUnix },
        limit: 100,
    })) {
        if (charge.status === 'succeeded' && charge.paid && charge.amount > 0) {
            const piId =
                typeof charge.payment_intent === 'string'
                    ? charge.payment_intent
                    : charge.payment_intent?.id || null
            payments.push({
                id: charge.id,
                amount: charge.amount,
                paidAtUnix: charge.created,
                paymentIntentId: piId,
                description: charge.description || null,
                metadata: charge.metadata || {},
            })
        }
    }

    const refunds: NormalizedSucceededRefund[] = []
    for await (const refund of stripe.refunds.list({
        created: { gte: monthRange.startUnix, lte: monthRange.endUnix },
        limit: 100,
    })) {
        if (refund.status === 'succeeded' && refund.amount > 0) {
            refunds.push({
                id: refund.id,
                amount: refund.amount,
                createdUnix: refund.created,
                status: refund.status,
                chargeId:
                    typeof refund.charge === 'string' ? refund.charge : refund.charge?.id || null,
                paymentIntentId:
                    typeof refund.payment_intent === 'string'
                        ? refund.payment_intent
                        : refund.payment_intent?.id || null,
            })
        }
    }

    // 2. Fetch reward_settings and profiles in parallel
    const [
        { data: rewardConfigRow, error: configErr },
        { data: profilesData, error: profilesErr },
    ] = await Promise.all([
        supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'reward_settings')
            .maybeSingle(),
        supabase
            .from('profiles')
            .select('id, full_name, email, role, override_coach_rank, distant_reward_fee'),
    ])

    if (configErr) {
        console.warn('[MonthlyGrossProfitReport] Failed to load reward_settings:', configErr.message)
    }
    if (profilesErr) {
        throw new Error(`profiles取得エラー: ${profilesErr.message}`)
    }

    const rewardSettings = parseRewardSettings(rewardConfigRow?.value)
    const coaches = (profilesData || []) as CoachProfileForReward[]

    // 3. Fetch lessons across [lookbackStart, monthEnd] with stable keyset/range pagination
    const batchSize = 1000
    const lessons: LessonRecordForReward[] = []
    let useFallbackSelect = false
    let offset = 0

    while (true) {
        const selectClause = useFallbackSelect ? LESSONS_SELECT_FALLBACK : LESSONS_SELECT_FULL
        const res = await supabase
            .from('lessons')
            .select(selectClause)
            .gte('lesson_date', lookbackRange.startUtc.toISOString())
            .lte('lesson_date', monthRange.endUtc.toISOString())
            .order('id', { ascending: true })
            .range(offset, offset + batchSize - 1)

        if (res.error) {
            if (
                !useFallbackSelect &&
                (res.error.code === '42703' ||
                    res.error.code === 'PGRST204' ||
                    res.error.message?.includes('expense_reimbursement') ||
                    res.error.message?.includes('pair_unit_price') ||
                    res.error.message?.includes('status'))
            ) {
                useFallbackSelect = true
                continue
            }
            throw new Error(`lessons取得エラー: ${res.error.message}`)
        }

        const batch = (res.data ?? []) as unknown as LessonRecordForReward[]
        lessons.push(...batch)
        if (batch.length < batchSize) {
            break
        }
        offset += batchSize
    }

    return aggregateMonthlyGrossProfitReport({
        monthRange,
        payments,
        refunds,
        lessons,
        coaches,
        rewardSettings,
        generatedAt,
    })
}
