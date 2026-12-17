
import { SupabaseClient } from '@supabase/supabase-js'
import { startOfMonth, subMonths, format, endOfMonth } from 'date-fns'
import { calculateCoachRate, calculateLessonReward, calculateWithholdingTax, LessonData } from './reward-system'
import { ExpenseReimbursementDetail, getExpenseCategoryMeta } from './expense-constants'

// Types for calculation
export interface MonthlyRewardStats {
    month: string
    totalSales: number
    totalReward: number
    baseAmount: number // 税付（現在の仕様では総報酬額と同じ）
    consumptionTax: number // 消費税
    withholdingTax: number // 源泉徴収
    systemFee: number // システム手数料
    transferFee: number // 振込手数料
    expenseReimbursement?: number // 立替経費精算（源泉対象外）
    expenseDetails?: ExpenseReimbursementDetail[] // 立替経費精算明細
    finalAmount: number // 手取り
    rate: number // 適用レート
    lessonCount: number
    details: LessonRewardDetail[]
    status: 'paid' | 'processing'
    paymentDate: string
    invoiceRegistered: boolean
}

interface LessonRewardDetail {
    date: string
    title: string
    studentName: string
    price: number
    reward: number
    expenseReimbursement?: number
}

// Constants
const RATE_WITHHOLDING = 0.1021
const SYSTEM_FEE_RATE = 0
const TRANSFER_FEE = 0

export async function calculateHistoricalPayments(
    supabase: SupabaseClient,
    coachId: string,
    monthsToLookBack: number = 12
): Promise<MonthlyRewardStats[]> {
    // 1. Fetch Profile for created_at, override rank, etc.
    const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', coachId)
        .single()

    const coachCreatedAt = profile?.created_at ? new Date(profile.created_at) : null
    const overrideRate = profile?.override_coach_rank
    const isInvoiceRegistered = true // デフォルトでインボイス登録ありとして扱う（旧仕様との互換性）

    // 1.5 Fetch Tax Settings
    const { data: taxConfig } = await supabase
        .from('app_configs')
        .select('value')
        .eq('key', `coach_tax:${coachId}`)
        .maybeSingle()

    let taxEnabled = true // Default to true
    if (taxConfig) {
        try {
            const taxInfo = JSON.parse(taxConfig.value)
            if (taxInfo.enabled === false) taxEnabled = false
        } catch { }
    }

    // 1.6 Fetch Reward Settings for correct historical calculation
    const { data: rewardConfig } = await supabase
        .from('app_configs')
        .select('value')
        .eq('key', 'reward_settings')
        .single()
    
    let rewardSettings = undefined
    if (rewardConfig) {
        try {
            rewardSettings = JSON.parse(rewardConfig.value)
        } catch { }
    }

    // 2. Fetch Lessons with all necessary fields for correct reward calculation
    const startDate = startOfMonth(subMonths(new Date(), monthsToLookBack + 3))

    let { data: allLessons, error } = await supabase
        .from('lessons')
        .select(`
            id, price, lesson_date, coach_id, attendance_type, base_reward, final_reward_amount, expense_reimbursement,
            lesson_masters (id, name, unit_price, is_trial),
            profiles ( distant_reward_fee, role ),
            students (
                id,
                full_name,
                is_two_person_lesson,
                is_default_distant_option,
                student_coaches ( coach_id, option_reward_fee, option_reward_note ),
                membership_types!students_membership_type_id_fkey (
                    id,
                    membership_type_lessons (lesson_master_id, reward_price)
                )
            )
        `)
        .gte('lesson_date', startDate.toISOString())
        .eq('coach_id', coachId)

    // マイグレーション未適用時のフォールバック
    if (error) {
        const fallbackRes = await supabase
            .from('lessons')
            .select(`
                id, price, lesson_date, coach_id, attendance_type, base_reward, final_reward_amount,
                lesson_masters (id, name, unit_price, is_trial),
                profiles ( distant_reward_fee, role ),
                students (
                    id,
                    full_name,
                    is_two_person_lesson,
                    is_default_distant_option,
                    student_coaches ( coach_id, option_reward_fee, option_reward_note ),
                    membership_types!students_membership_type_id_fkey (
                        id,
                        membership_type_lessons (lesson_master_id, reward_price)
                    )
                )
            `)
            .gte('lesson_date', startDate.toISOString())
            .eq('coach_id', coachId)
        allLessons = fallbackRes.data as typeof allLessons
        error = fallbackRes.error
    }

    if (error) {
        console.error('Error fetching lessons:', error)
        return []
    }

    const { data: payouts } = await supabase
        .from('payouts')
        .select('target_month, status')
        .eq('coach_id', coachId)

    // 承認済みの立替経費申請を取得（未マイグレーション環境でもエラーにしない）
    let approvedExpenses: any[] = []
    const { data: expenseRows, error: expenseErr } = await supabase
        .from('coach_expenses')
        .select('id, expense_date, target_month, category, amount, vendor_name, description')
        .eq('coach_id', coachId)
        .eq('status', 'approved')
        .gte('target_month', format(startDate, 'yyyy-MM'))
        .order('expense_date', { ascending: true })

    if (!expenseErr && expenseRows) {
        approvedExpenses = expenseRows
    }

    const history: MonthlyRewardStats[] = []
    const today = new Date()

    for (let i = 0; i < monthsToLookBack; i++) {
        const d = subMonths(today, i)
        const monthStart = startOfMonth(d)

        if (coachCreatedAt && monthStart < startOfMonth(coachCreatedAt)) {
            continue
        }

        const monthEnd = endOfMonth(d)
        const monthKey = format(d, 'yyyy-MM')
        const displayMonth = `${format(d, 'yyyy')}年${format(d, 'M')}月分`

        // 1. Calculate Rate (Using reward-system.ts logic)
        const rate = calculateCoachRate(coachId, (allLessons as any) as LessonData[] || [], d, overrideRate, rewardSettings)

        // 2. Filter lessons & approved expenses for this month
        const monthLessons = (allLessons || []).filter(l => {
            const ld = new Date(l.lesson_date)
            return ld >= monthStart && ld <= monthEnd
        })

        const monthExpenses = approvedExpenses.filter(e => e.target_month === monthKey)

        if (monthLessons.length === 0 && monthExpenses.length === 0 && i > 0) continue

        // 3. Calculate Stats using correct lesson reward logic
        let totalSales = 0
        let totalReward = 0
        let totalExpenseReimbursement = 0
        const details: LessonRewardDetail[] = []
        const expenseDetails: ExpenseReimbursementDetail[] = []

        monthLessons.forEach((rawL: any) => {
            // Fix Supabase array-like join result to single objects
            const l = {
                ...rawL,
                lesson_masters: Array.isArray(rawL.lesson_masters) ? rawL.lesson_masters[0] : rawL.lesson_masters,
                students: Array.isArray(rawL.students) ? rawL.students[0] : rawL.students,
                profiles: Array.isArray(rawL.profiles) ? rawL.profiles[0] : rawL.profiles
            }

            // Also ensure membership_types inside students is handled if it's an array
            if (l.students && Array.isArray(l.students.membership_types)) {
                l.students.membership_types = l.students.membership_types[0]
            }

            const price = l.price || 0
            const reward = (l.final_reward_amount !== null && l.final_reward_amount !== undefined)
                ? l.final_reward_amount
                : calculateLessonReward(l, rate, rewardSettings)
            const expense = l.expense_reimbursement || 0

            let title = l.lesson_masters?.is_trial ? '体験レッスン' : '通常レッスン'
            if (l.lesson_masters && price > l.lesson_masters.unit_price) {
                title += ' (施設利用料込)'
            }
            if (l.students?.is_default_distant_option) {
                title += ' (遠方対応)'
            }

            totalSales += price
            totalReward += reward
            totalExpenseReimbursement += expense
            details.push({
                date: l.lesson_date,
                title: title,
                studentName: l.students?.full_name || '',
                price: price,
                reward: reward,
                expenseReimbursement: expense
            })

            if (expense > 0) {
                expenseDetails.push({
                    id: `lesson-${l.id}`,
                    date: l.lesson_date,
                    categoryLabel: '施設利用料（レッスン連動）',
                    title: `${l.students?.full_name || '生徒'}様レッスン施設立替`,
                    amount: expense,
                    source: 'lesson_facility',
                })
            }
        })

        monthExpenses.forEach((exp: any) => {
            const meta = getExpenseCategoryMeta(exp.category)
            const amount = exp.amount || 0
            totalExpenseReimbursement += amount
            expenseDetails.push({
                id: exp.id,
                date: exp.expense_date,
                categoryLabel: meta.label,
                title: exp.description ? `${exp.vendor_name}（${exp.description}）` : exp.vendor_name,
                vendorName: exp.vendor_name,
                amount,
                source: 'expense_claim',
            })
        })

        expenseDetails.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())

        // 4. Tax Calculation (Synced with Admin View)
        const totalTaxIncluded = totalReward
        const nonTaxableAmount = 0
        const taxableAmountIncluded = totalTaxIncluded - nonTaxableAmount

        // Logic Change: Taxable Base is now the full amount (no division by 1.1)
        const taxableBase = taxableAmountIncluded
        const consumptionTax = 0 // Admin view separates this as 0 when using gross as base

        const withholdingTax = calculateWithholdingTax(taxableBase, taxEnabled)
        const systemFee = Math.floor(totalTaxIncluded * SYSTEM_FEE_RATE)
        const transferFee = totalTaxIncluded > 0 ? TRANSFER_FEE : 0

        // 立替経費（源泉対象外）は源泉徴収控除後の手取り額に直接加算する
        const finalAmount = totalTaxIncluded - withholdingTax - systemFee - transferFee + totalExpenseReimbursement

        // 5. Payment Date and Status
        const nextMonth = new Date(d.getFullYear(), d.getMonth() + 1, 25)
        const paymentDateStr = format(nextMonth, 'yyyy/MM/dd')

        // Fetch actual status from payouts table if it exists
        const payoutRecord = payouts?.find(p => p.target_month === monthKey)
        const status = payoutRecord?.status === 'paid' ? 'paid' : (today >= nextMonth ? 'paid' : 'processing')

        history.push({
            month: displayMonth,
            totalSales,
            totalReward,
            baseAmount: taxableBase,
            consumptionTax,
            withholdingTax,
            systemFee,
            transferFee,
            expenseReimbursement: totalExpenseReimbursement,
            expenseDetails,
            finalAmount,
            rate,
            lessonCount: monthLessons.length,
            details,
            status: status as 'paid' | 'processing',
            paymentDate: payoutRecord?.status === 'paid' ? paymentDateStr : paymentDateStr, // Keep date as estimated for now
            invoiceRegistered: isInvoiceRegistered
        })
    }

    return history
}
