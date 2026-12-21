/**
 * 有料転換率（(月会員＋単発入会) ÷ 体験者数）集計ロジック
 *
 * 仕様:
 * - テスト会員（会員番号0035 または名前に「テスト」/「test」を含む）を除外
 * - 体験者数: 体験レッスン実施履歴がある生徒、status='trial_done'、または有料会員（体験後に入会した既存会員）
 * - 有料転換数: status が active / resting / withdrawn のいずれかで、月会員（月1回/月2回/月4回/パッケージ他）または単発入会に該当する生徒
 * - 有料転換率 = (月会員 + 単発入会) / 体験者数 × 100（小数点第1位まで）
 */

export interface PaidConversionMembershipInfo {
    id?: string | null
    name?: string | null
    fee?: number | null
    is_package?: boolean | null
    monthly_lesson_limit?: number | null
}

export interface PaidConversionStudentInput {
    id: string
    full_name?: string | null
    student_number?: string | null
    status?: string | null
    created_at?: string | null
    membership_started_at?: string | null
    membership_type_id?: string | null
    membership?: PaidConversionMembershipInfo | PaidConversionMembershipInfo[] | null
}

export interface PaidConversionTrialLessonInput {
    id?: string
    student_id?: string | null
    lesson_date: string
    is_trial?: boolean | null
    lesson_master_name?: string | null
}

export type PaidMembershipCategory =
    | 'monthly_1'
    | 'monthly_2'
    | 'monthly_4'
    | 'package_other'
    | 'single'
    | 'unconverted'

export interface ConversionPeriodSummary {
    trialCount: number
    paidTotalCount: number
    monthlyMemberCount: number
    monthly1Count: number
    monthly2Count: number
    monthly4Count: number
    packageOtherCount: number
    singleMemberCount: number
    unconvertedCount: number
    paidConversionRate: number
    monthlyConversionRate: number
    singleConversionRate: number
}

export interface MonthlyConversionTrendRow {
    month: number
    label: string
    trialCount: number
    monthlyMemberCount: number
    monthly1Count: number
    singleMemberCount: number
    paidTotalCount: number
    paidConversionRate: number
}

export interface ActiveMembershipBreakdown {
    totalActive: number
    monthlyMemberTotal: number
    monthly1Count: number
    monthly2Count: number
    monthly4Count: number
    packageOtherCount: number
    singleCount: number
    unassignedCount: number
    stockRatio: number
}

export interface PaidConversionAnalyticsResult {
    selectedYear: number
    cumulative: ConversionPeriodSummary
    yearly: ConversionPeriodSummary
    monthlyTrend: MonthlyConversionTrendRow[]
    activeBreakdown: ActiveMembershipBreakdown
    excludedTestStudentCount: number
}

const PAID_MEMBER_STATUSES = new Set(['active', 'resting', 'withdrawn'])

function roundOneDecimal(value: number): number {
    if (!Number.isFinite(value)) return 0
    return Math.round(value * 10) / 10
}

function calcRate(numerator: number, denominator: number): number {
    if (denominator <= 0) return 0
    return roundOneDecimal((numerator / denominator) * 100)
}

/**
 * テスト会員判定（会員番号0035・名前に「テスト」/「test」を含むアカウントを除外）
 */
export function isTestStudentForAnalytics(student: {
    student_number?: string | null
    full_name?: string | null
}): boolean {
    const num = (student.student_number || '').trim()
    if (num === '0035') return true
    const name = (student.full_name || '').trim()
    if (!name) return false
    return /テスト|test/i.test(name)
}

function normalizeMembershipInfo(
    membership: PaidConversionStudentInput['membership']
): PaidConversionMembershipInfo | null {
    if (!membership) return null
    return Array.isArray(membership) ? (membership[0] ?? null) : membership
}

/**
 * 会員区分を月1回 / 月2回 / 月4回 / パッケージ他 / 単発 / 未転換へ分類する
 */
export function classifyPaidMembershipCategory(
    membership: PaidConversionMembershipInfo | null
): PaidMembershipCategory {
    if (!membership) return 'unconverted'
    const name = (membership.name || '').trim()
    const limit = typeof membership.monthly_lesson_limit === 'number' ? membership.monthly_lesson_limit : null

    if (membership.is_package || /パッケージ|25m/.test(name)) {
        return 'package_other'
    }
    if (/単発|スポット|ビジター/.test(name)) {
        return 'single'
    }
    if (limit === 1 || /(?:^|[^\d０-９])月[1１]回/.test(name)) {
        return 'monthly_1'
    }
    if (limit === 2 || /(?:^|[^\d０-９])月[2２]回/.test(name)) {
        return 'monthly_2'
    }
    if (limit === 4 || /(?:^|[^\d０-９])月[4４]回/.test(name)) {
        return 'monthly_4'
    }
    if (name && (/月[0-9０-９]+回|プラン|コース/.test(name) || (membership.fee ?? 0) > 0)) {
        return 'package_other'
    }
    return 'unconverted'
}

function isMonthlyCategory(category: PaidMembershipCategory): boolean {
    return (
        category === 'monthly_1' ||
        category === 'monthly_2' ||
        category === 'monthly_4' ||
        category === 'package_other'
    )
}

function createEmptyPeriodCounts() {
    return {
        trialCount: 0,
        monthly1Count: 0,
        monthly2Count: 0,
        monthly4Count: 0,
        packageOtherCount: 0,
        singleMemberCount: 0,
    }
}

function finalizePeriodSummary(counts: ReturnType<typeof createEmptyPeriodCounts>): ConversionPeriodSummary {
    const monthlyMemberCount =
        counts.monthly1Count +
        counts.monthly2Count +
        counts.monthly4Count +
        counts.packageOtherCount
    const paidTotalCount = monthlyMemberCount + counts.singleMemberCount
    const unconvertedCount = Math.max(0, counts.trialCount - paidTotalCount)

    return {
        trialCount: counts.trialCount,
        paidTotalCount,
        monthlyMemberCount,
        monthly1Count: counts.monthly1Count,
        monthly2Count: counts.monthly2Count,
        monthly4Count: counts.monthly4Count,
        packageOtherCount: counts.packageOtherCount,
        singleMemberCount: counts.singleMemberCount,
        unconvertedCount,
        paidConversionRate: calcRate(paidTotalCount, counts.trialCount),
        monthlyConversionRate: calcRate(monthlyMemberCount, counts.trialCount),
        singleConversionRate: calcRate(counts.singleMemberCount, counts.trialCount),
    }
}

function parseValidDate(dateStr?: string | null): Date | null {
    if (!dateStr) return null
    const d = new Date(dateStr)
    return Number.isNaN(d.getTime()) ? null : d
}

/**
 * 生徒一覧と体験レッスン履歴から有料転換率（累計・年次・月次推移・在籍構成）を算出する
 */
export function calculatePaidConversionMetrics(params: {
    students: PaidConversionStudentInput[]
    trialLessons: PaidConversionTrialLessonInput[]
    selectedYear: number
}): PaidConversionAnalyticsResult {
    const { students, trialLessons, selectedYear } = params

    // 1. 生徒ごとの最古の体験レッスン日時をマップ化
    const earliestTrialDateByStudent = new Map<string, Date>()
    for (const lesson of trialLessons) {
        if (!lesson.student_id) continue
        const isTrialLesson =
            lesson.is_trial === true ||
            (lesson.is_trial === undefined && String(lesson.lesson_master_name || '').includes('体験'))
        if (!isTrialLesson) continue

        const d = parseValidDate(lesson.lesson_date)
        if (!d) continue

        const current = earliestTrialDateByStudent.get(lesson.student_id)
        if (!current || d.getTime() < current.getTime()) {
            earliestTrialDateByStudent.set(lesson.student_id, d)
        }
    }

    const cumulativeCounts = createEmptyPeriodCounts()
    const yearlyCounts = createEmptyPeriodCounts()
    const monthlyBuckets = Array.from({ length: 12 }, (_, idx) => ({
        month: idx + 1,
        label: `${idx + 1}月`,
        ...createEmptyPeriodCounts(),
    }))

    const activeBreakdown = {
        totalActive: 0,
        monthlyMemberTotal: 0,
        monthly1Count: 0,
        monthly2Count: 0,
        monthly4Count: 0,
        packageOtherCount: 0,
        singleCount: 0,
        unassignedCount: 0,
        stockRatio: 0,
    }

    let excludedTestStudentCount = 0

    for (const student of students) {
        if (isTestStudentForAnalytics(student)) {
            excludedTestStudentCount++
            continue
        }

        const status = (student.status || '').trim()
        const membership = normalizeMembershipInfo(student.membership)
        const category = classifyPaidMembershipCategory(membership)
        const isPaidConverted = PAID_MEMBER_STATUSES.has(status) && category !== 'unconverted'

        // 在籍中（active）会員の構成内訳を集計
        if (status === 'active') {
            activeBreakdown.totalActive++
            if (category === 'monthly_1') {
                activeBreakdown.monthly1Count++
                activeBreakdown.monthlyMemberTotal++
            } else if (category === 'monthly_2') {
                activeBreakdown.monthly2Count++
                activeBreakdown.monthlyMemberTotal++
            } else if (category === 'monthly_4') {
                activeBreakdown.monthly4Count++
                activeBreakdown.monthlyMemberTotal++
            } else if (category === 'package_other') {
                activeBreakdown.packageOtherCount++
                activeBreakdown.monthlyMemberTotal++
            } else if (category === 'single') {
                activeBreakdown.singleCount++
            } else {
                activeBreakdown.unassignedCount++
            }
        }

        const trialDate = earliestTrialDateByStudent.get(student.id) || null
        const isTrialCohortMember = Boolean(trialDate) || status === 'trial_done' || isPaidConverted
        if (!isTrialCohortMember) {
            continue
        }

        const applyCounts = (target: ReturnType<typeof createEmptyPeriodCounts>) => {
            target.trialCount++
            if (!isPaidConverted) return
            if (category === 'monthly_1') target.monthly1Count++
            else if (category === 'monthly_2') target.monthly2Count++
            else if (category === 'monthly_4') target.monthly4Count++
            else if (category === 'package_other') target.packageOtherCount++
            else if (category === 'single') target.singleMemberCount++
        }

        // 累計へ加算
        applyCounts(cumulativeCounts)

        // 年次・月次コホート基準日（体験実施日を最優先、未記録の旧データは入会日または登録日）
        const cohortDate =
            trialDate ||
            parseValidDate(student.membership_started_at) ||
            parseValidDate(student.created_at)

        if (cohortDate && cohortDate.getFullYear() === selectedYear) {
            applyCounts(yearlyCounts)
            const monthIdx = cohortDate.getMonth()
            if (monthIdx >= 0 && monthIdx < 12) {
                applyCounts(monthlyBuckets[monthIdx])
            }
        }
    }

    activeBreakdown.stockRatio = calcRate(activeBreakdown.monthlyMemberTotal, activeBreakdown.totalActive)

    const monthlyTrend: MonthlyConversionTrendRow[] = monthlyBuckets.map((b) => {
        const monthlyMemberCount =
            b.monthly1Count + b.monthly2Count + b.monthly4Count + b.packageOtherCount
        const paidTotalCount = monthlyMemberCount + b.singleMemberCount
        return {
            month: b.month,
            label: b.label,
            trialCount: b.trialCount,
            monthlyMemberCount,
            monthly1Count: b.monthly1Count,
            singleMemberCount: b.singleMemberCount,
            paidTotalCount,
            paidConversionRate: calcRate(paidTotalCount, b.trialCount),
        }
    })

    return {
        selectedYear,
        cumulative: finalizePeriodSummary(cumulativeCounts),
        yearly: finalizePeriodSummary(yearlyCounts),
        monthlyTrend,
        activeBreakdown,
        excludedTestStudentCount,
    }
}

export { isMonthlyCategory }
