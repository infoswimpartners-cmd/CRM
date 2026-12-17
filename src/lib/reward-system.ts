import { startOfMonth, endOfMonth, subMonths, format } from 'date-fns'

export type LessonData = {
    id: string
    lesson_date: string
    price: number
    base_price?: number
    base_reward?: number
    final_reward_amount?: number
    expense_reimbursement?: number
    coach_id: string
    attendance_type?: string
    student_id?: string
    lesson_masters?: {
        id: string
        name?: string
        unit_price: number
        pair_unit_price?: number | null
        is_trial: boolean
    }
    students?: {
        id?: string
        full_name?: string
        is_two_person_lesson?: boolean
        is_default_distant_option?: boolean
        membership_types?: {
            id: string
            // Junction table data, usually fetched as an array
            membership_type_lessons?: {
                lesson_master_id: string
                reward_price: number | null
            }[]
        }
        student_coaches?: {
            coach_id: string
            option_reward_fee?: number | null
            option_reward_note?: string | null
        }[] | {
            coach_id: string
            option_reward_fee?: number | null
            option_reward_note?: string | null
        }
    }
    profiles?: {
        distant_reward_fee?: number
        role?: string
    }
}

export type RewardSettings = {
    rank_thresholds: { average: number; rate: number }[];
    trial_standard: number;
    trial_special: number;
    special_rate: number;
    pair_bonus: number;
    facility_fee: number;
}

export const DEFAULT_REWARD_SETTINGS: RewardSettings = {
    rank_thresholds: [
        { average: 30, rate: 0.70 },
        { average: 25, rate: 0.65 },
        { average: 20, rate: 0.60 },
        { average: 15, rate: 0.55 },
    ],
    trial_standard: 4500,
    trial_special: 5000,
    special_rate: 0.7000001,
    pair_bonus: 1000,
    facility_fee: 1500,
}

export function calculateCoachRate(
    coachId: string, 
    allLessons: LessonData[], 
    referenceDate: Date, 
    overrideRate?: number | null,
    settings: RewardSettings = DEFAULT_REWARD_SETTINGS
): number {
    if (overrideRate) return overrideRate;

    const rankStart = startOfMonth(subMonths(referenceDate, 3))
    const rankEnd = endOfMonth(subMonths(referenceDate, 1))

    const pastLessons = allLessons.filter(l =>
        l.coach_id === coachId &&
        new Date(l.lesson_date) >= rankStart &&
        new Date(l.lesson_date) <= rankEnd
    )

    const average = pastLessons.length / 3

    // Sort thresholds descending to find the highest match
    const sortedThresholds = [...settings.rank_thresholds].sort((a, b) => b.average - a.average)
    for (const threshold of sortedThresholds) {
        if (average >= threshold.average) return threshold.rate
    }

    return 0.50 // Default fallback
}

export function calculateLessonReward(
    lesson: LessonData, 
    rate: number,
    settings: RewardSettings = DEFAULT_REWARD_SETTINGS
): number {
    // @ts-ignore
    const master = lesson.lesson_masters
    // @ts-ignore
    const membership = lesson.students?.membership_types

    // ADMIN EXCEPTION: If coach is admin/owner, reward = sales price
    if (lesson.profiles?.role === 'admin' || lesson.profiles?.role === 'owner') {
        return lesson.price || 0
    }

    if (!master) return 0

    // ペアレッスンか判定
    const isPair = !!lesson.students?.is_two_person_lesson && (!lesson.attendance_type || lesson.attendance_type === 'both')
    const expectedBasePrice = (isPair && master.pair_unit_price) ? master.pair_unit_price : master.unit_price

    let basePrice = expectedBasePrice

    let facilityFee = 0;
    if (typeof lesson.price === 'number' && lesson.price > expectedBasePrice) {
        // If master has fixed price but lesson record says more, we assume facility fee is the difference 
        // OR we use the predefined facility fee constant if it's a fixed amount system.
        // Current logic assumes the difference is the fee.
        facilityFee = lesson.price - expectedBasePrice;
    }

    // 会員区分設定によるカスタム報酬（プランのコーチ報酬）があるか確認
    const isSingleAttendance = !!lesson.attendance_type && lesson.attendance_type !== 'both'
    const isPairStudent = !!lesson.students?.is_two_person_lesson

    let planBaseRewardPrice: number | null = null

    if (membership?.membership_type_lessons) {
        const configs = Array.isArray(membership.membership_type_lessons)
            ? membership.membership_type_lessons
            : [membership.membership_type_lessons]

        const config = configs.find(
            (l: any) => l.lesson_master_id === master.id
        )
        if (config && config.reward_price !== null && config.reward_price !== undefined) {
            // プランに報酬単価が設定されている場合は、コーチレートを適用して計算する基本単価として扱う
            planBaseRewardPrice = config.reward_price
        }
    }

    // Add distant_reward_fee if applicable
    let distantFee = 0;
    if (lesson.students?.is_default_distant_option && lesson.profiles?.distant_reward_fee) {
        distantFee = lesson.profiles.distant_reward_fee;
    }

    // コーチx生徒ごとの個別のオプション手当を追加
    let coachOptionFee = 0;
    if (lesson.students?.student_coaches) {
        const coachRelations = Array.isArray(lesson.students.student_coaches)
            ? lesson.students.student_coaches
            : [lesson.students.student_coaches]
        const match = coachRelations.find((sc: any) => sc.coach_id === lesson.coach_id)
        if (match && match.option_reward_fee) {
            coachOptionFee = match.option_reward_fee
        }
    }

    // Calculate base reward
    let reward = 0
    if (master.is_trial) {
        // 体験レッスン（90分体験の判定）
        const is90Min = master.name?.includes('90') || (master.unit_price && master.unit_price >= 9000) || (lesson.base_price && lesson.base_price >= 9000) || (lesson.price && lesson.price >= 9000)
        // Admin Rate (100%) -> Return Full Price
        if (rate === 1.0) {
            reward = basePrice
        }
        else if (Math.abs(rate - settings.special_rate) < 0.00000001) {
            // 特別ランク: 60分は5,000円、90分は7,000円
            reward = is90Min ? 7000 : settings.trial_special
        } else {
            // 通常ランク: 60分は4,500円、90分は6,750円
            reward = is90Min ? 6750 : settings.trial_standard
        }
    } else if (planBaseRewardPrice !== null) {
        // プラン報酬設定額にコーチの報酬率を適用する
        reward = Math.floor(planBaseRewardPrice * rate)
    } else {
        reward = Math.floor(basePrice * rate)
    }

    // Add 2-person simultaneous lesson bonus
    // ペア会員であっても、出席区分が 'both' (または未指定) の場合のみペア手当を加算する
    if (lesson.students?.is_two_person_lesson && !master.is_trial && (!lesson.attendance_type || lesson.attendance_type === 'both')) {
        reward += settings.pair_bonus
    }

    return reward + facilityFee + distantFee + coachOptionFee
}

export function calculateMonthlyStats(
    coachId: string, 
    monthLessons: LessonData[], 
    rate: number,
    settings: RewardSettings = DEFAULT_REWARD_SETTINGS
) {
    const stats = {
        totalSales: 0,
        totalReward: 0,
        expenseReimbursement: 0,
        lessonCount: 0,
        details: [] as { date: string, title: string, studentName: string, price: number, reward: number, expenseReimbursement?: number }[]
    }

    const myLessons = monthLessons.filter(l => l.coach_id === coachId)
    stats.lessonCount = myLessons.length

    myLessons.forEach((rawL: any) => {
        const l: any = {
            ...rawL,
            lesson_masters: Array.isArray(rawL.lesson_masters) ? rawL.lesson_masters[0] : rawL.lesson_masters,
            students: Array.isArray(rawL.students) ? rawL.students[0] : rawL.students,
            profiles: Array.isArray(rawL.profiles) ? rawL.profiles[0] : rawL.profiles,
        }
        if (l.students && Array.isArray(l.students.membership_types)) {
            l.students = { ...l.students, membership_types: l.students.membership_types[0] }
        }

        const price = l.price || 0
        const reward = (l.final_reward_amount !== null && l.final_reward_amount !== undefined)
            ? l.final_reward_amount
            : calculateLessonReward(l, rate, settings)
        const expense = l.expense_reimbursement || 0

        let title = l.lesson_masters?.is_trial ? '体験レッスン' : '通常レッスン';
        if (l.lesson_masters && price > l.lesson_masters.unit_price) {
            title += ' (施設利用料込)';
        }
        if (l.students?.is_default_distant_option) {
            title += ' (遠方対応)';
        }

        stats.totalSales += price
        stats.totalReward += reward
        stats.expenseReimbursement += expense
        stats.details.push({
            date: l.lesson_date,
            title: title,
            studentName: l.students?.full_name || '',
            price: price,
            reward: reward,
            expenseReimbursement: expense
        })
    })

    return stats
}

export function calculateHistoricalMonthlyRewards(
    coachId: string,
    allLessons: LessonData[],
    monthsToLookBack: number = 12,
    coachCreatedAt?: string,
    overrideRate?: number | null,
    settings: RewardSettings = DEFAULT_REWARD_SETTINGS
) {
    const today = new Date()
    const history = []
    const registrationDate = coachCreatedAt ? startOfMonth(new Date(coachCreatedAt)) : null

    for (let i = 0; i < monthsToLookBack; i++) {
        const d = subMonths(today, i)
        const monthStart = startOfMonth(d)

        if (registrationDate && monthStart < registrationDate) {
            continue
        }

        const monthEnd = endOfMonth(d)
        const monthKey = format(d, 'yyyy-MM')

        const historicalRate = calculateCoachRate(coachId, allLessons, d, overrideRate, settings)

        const monthLessons = allLessons.filter(l => {
            const ld = new Date(l.lesson_date)
            return ld >= monthStart && ld <= monthEnd
        })

        const stats = calculateMonthlyStats(coachId, monthLessons, historicalRate, settings)

        history.push({
            month: monthKey,
            yearMonth: format(d, 'yyyy年M月'),
            totalSales: stats.totalSales,
            totalReward: stats.totalReward,
            expenseReimbursement: stats.expenseReimbursement,
            rate: historicalRate,
            lessonCount: stats.lessonCount,
            details: stats.details
        })
    }

    return history
}

/**
 * 所得税法（204条・205条）に準拠した源泉徴収税額を計算する（1円未満切捨て）。
 * 立替経費（源泉対象外）は taxableBase に含めないこと。
 * - 100万円以下: 10.21%
 * - 100万円超: 100万円部分 10.21% + 超過部分 20.42%
 */
export function calculateWithholdingTax(
    taxableBase: number,
    taxEnabled: boolean = true
): number {
    if (!taxEnabled || taxableBase <= 0) {
        return 0
    }
    if (taxableBase <= 1_000_000) {
        return Math.floor(taxableBase * 0.1021)
    }
    return Math.floor(1_000_000 * 0.1021 + (taxableBase - 1_000_000) * 0.2042)
}
