import { createClient } from '@/lib/supabase/server'
import { startOfMonth, subMonths, format } from 'date-fns'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { calculateHistoricalMonthlyRewards, calculateWithholdingTax } from '@/lib/reward-system'
import { ExpenseReimbursementDetail, getExpenseCategoryMeta } from '@/lib/expense-constants'
import { PayoutDashboard } from '@/components/finance/PayoutDashboard'
import { Receipt } from 'lucide-react'

export const dynamic = 'force-dynamic'

type PayoutStatus = {
    coach_id: string
    full_name: string
    avatar_url: string
    target_month: string
    total_sales: number
    total_reward: number
    paid_amount: number
    unpaid_amount: number
    pending_amount: number
    status: 'paid' | 'partial' | 'unpaid'
    rate: number
    details: any[]
    payouts: any[]
    baseAmount: number
    consumptionTax: number
    withholdingTax: number
    systemFee: number
    transferFee: number
    expenseReimbursement: number
    expenseDetails: ExpenseReimbursementDetail[]
    finalAmount: number
}

export default async function PayoutsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
    const supabase = await createClient()

    // Default to last month (most common payout scenario)
    const resolvedParams = await searchParams
    const today = new Date()
    const lastMonth = subMonths(today, 1) // default target
    const targetMonthStr = resolvedParams.month || format(lastMonth, 'yyyy-MM')

    // 1. Fetch Coaches
    const { data: coaches } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, role, override_coach_rank')
        .in('role', ['coach', 'admin'])

    // 2. Fetch Lessons needed for calculation (Last 12 months for safety/history)
    // We'll calculate historical for say 12 months back, then filter for the selected month.
    // Optimization: fetching only relevant lessons would be better but reusing logic is safer.
    const twelveMonthsAgo = subMonths(today, 12)
    let { data: allLessons, error: lessonsError } = await supabase
        .from('lessons')
        .select(`
            id, price, base_price, base_reward, final_reward_amount, expense_reimbursement, lesson_date, coach_id, attendance_type,
            lesson_masters (id, name, unit_price, is_trial),
            profiles ( distant_reward_fee ),
            students (full_name, is_two_person_lesson, is_default_distant_option, student_coaches ( coach_id, option_reward_fee, option_reward_note ), membership_types!students_membership_type_id_fkey (id, membership_type_lessons (lesson_master_id, reward_price)))
        `)
        .gte('lesson_date', twelveMonthsAgo.toISOString())

    // マイグレーション未適用時のフォールバック
    if (lessonsError) {
        const fallbackRes = await supabase
            .from('lessons')
            .select(`
                id, price, base_price, base_reward, final_reward_amount, lesson_date, coach_id, attendance_type,
                lesson_masters (id, name, unit_price, is_trial),
                profiles ( distant_reward_fee ),
                students (full_name, is_two_person_lesson, is_default_distant_option, student_coaches ( coach_id, option_reward_fee, option_reward_note ), membership_types!students_membership_type_id_fkey (id, membership_type_lessons (lesson_master_id, reward_price)))
            `)
            .gte('lesson_date', twelveMonthsAgo.toISOString())
        allLessons = fallbackRes.data as typeof allLessons
    }

    // 3. Fetch Payouts for this target month
    const { data: payouts } = await supabase
        .from('payouts')
        .select('*')
        .eq('target_month', targetMonthStr)

    // 3.2 Fetch Approved Coach Expenses for this target month & pending count
    let approvedClaimExpenses: any[] = []
    let pendingExpensesCount = 0
    const { data: expData, error: expError } = await supabase
        .from('coach_expenses')
        .select('id, coach_id, expense_date, target_month, category, amount, vendor_name, description')
        .eq('target_month', targetMonthStr)
        .eq('status', 'approved')
        .order('expense_date', { ascending: true })

    if (!expError && expData) {
        approvedClaimExpenses = expData
        const { count: pendingCount } = await supabase
            .from('coach_expenses')
            .select('*', { count: 'exact', head: true })
            .eq('status', 'pending')
        pendingExpensesCount = pendingCount || 0
    }

    // 4. Calculate Status for Each Coach
    const payoutStatuses: PayoutStatus[] = []

    // Cache lessons by coach
    const coachLessonsMap = new Map<string, any[]>()
    allLessons?.forEach(l => {
        const list = coachLessonsMap.get(l.coach_id) || []
        list.push(l)
        coachLessonsMap.set(l.coach_id, list)
    })

    // 3.5 Fetch Tax Settings AND Company Info
    const { data: appConfigs } = await supabase
        .from('app_configs')
        .select('key, value')
        .or('key.like.coach_tax:%,key.in.(company_name,company_address,invoice_registration_number,contact_email,company_payment_bank_name,company_info)')

    const taxMap = new Map<string, boolean>()

    // Initialize with empty object
    let companyInfo: Record<string, string> = {}

    appConfigs?.forEach(c => {
        if (c.key === 'company_info') {
            // Legacy support: if company_info JSON exists, use it as base
            try {
                const legacyInfo = JSON.parse(c.value)
                companyInfo = { ...companyInfo, ...legacyInfo }
            } catch { }
        } else if (['company_name', 'company_address', 'invoice_registration_number', 'contact_email', 'company_payment_bank_name'].includes(c.key)) {
            // Overwrite with individual keys (preferred)
            companyInfo[c.key] = c.value
        } else if (c.key.startsWith('coach_tax:')) {
            const coachId = c.key.replace('coach_tax:', '')
            try {
                const val = JSON.parse(c.value)
                taxMap.set(coachId, val.enabled !== false)
            } catch {
                taxMap.set(coachId, true)
            }
        }
    })

    if (coaches) {
        for (const coach of coaches) {
            const lessons = coachLessonsMap.get(coach.id) || []

            // Calculate History (we only need the specific month but function calculates all)
            // Ideally we'd have a specific function for one month but this works.
            const history = calculateHistoricalMonthlyRewards(coach.id, lessons, 12, undefined, coach.override_coach_rank)

            // Find the target month data
            const targetData = history.find(h => h.month === targetMonthStr)

            const totalReward = targetData?.totalReward || 0
            const lessonExpenseReimbursement = targetData?.expenseReimbursement || 0
            const totalSales = targetData?.totalSales || 0
            const rate = targetData?.rate || 0
            const details = targetData?.details || []

            const coachClaimExpenses = approvedClaimExpenses.filter(e => e.coach_id === coach.id)
            const claimExpenseTotal = coachClaimExpenses.reduce((sum, e) => sum + (e.amount || 0), 0)
            const expenseReimbursement = lessonExpenseReimbursement + claimExpenseTotal

            const expenseDetails: ExpenseReimbursementDetail[] = []
            details.forEach((d: any, idx: number) => {
                if (d.expenseReimbursement && d.expenseReimbursement > 0) {
                    expenseDetails.push({
                        id: `lesson-${coach.id}-${idx}`,
                        date: d.date,
                        categoryLabel: '施設利用料（レッスン連動）',
                        title: `${d.studentName || '生徒'}様レッスン施設立替`,
                        amount: d.expenseReimbursement,
                        source: 'lesson_facility',
                    })
                }
            })
            coachClaimExpenses.forEach((exp: any) => {
                const meta = getExpenseCategoryMeta(exp.category)
                expenseDetails.push({
                    id: exp.id,
                    date: exp.expense_date,
                    categoryLabel: meta.label,
                    title: exp.description ? `${exp.vendor_name}（${exp.description}）` : exp.vendor_name,
                    vendorName: exp.vendor_name,
                    amount: exp.amount || 0,
                    source: 'expense_claim',
                })
            })
            expenseDetails.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())

            // Calculate Final Amount with Tax/Withholding
            const taxEnabled = taxMap.has(coach.id) ? taxMap.get(coach.id) : true // Default true

            // Logic: Total Reward is Tax Inclusive
            const totalTaxIncluded = totalReward

            // 1. Separate Taxable and Non-Taxable
            const nonTaxableAmount = 0
            const taxableAmountIncluded = totalTaxIncluded - nonTaxableAmount

            // 2. Consumption Tax - User Request: Reward Amount = Gross Reward
            // The "baseAmount" displayed in the slip should be the Total Reward (Gross).
            // Taxable Base for Withholding is ALSO the Total Reward (Gross).
            const taxableBase = taxableAmountIncluded // No longer dividing by 1.1
            const consumptionTax = 0 // Not effectively used/displayed separately as "Consumption Tax" if base is gross



            const SYSTEM_FEE_RATE = 0
            const TRANSFER_FEE = 0

            // 3. Withholding Tax (On Taxable Base - 100万円超は20.42%段階計算)
            const withholdingTax = calculateWithholdingTax(taxableBase, taxEnabled)

            const systemFee = Math.floor(totalTaxIncluded * SYSTEM_FEE_RATE)
            const transferFee = totalTaxIncluded > 0 ? TRANSFER_FEE : 0

            // 立替経費（源泉対象外）は源泉徴収控除後の手取り額に直接加算する
            const finalAmount = totalTaxIncluded - withholdingTax - systemFee - transferFee + expenseReimbursement

            // Sum payouts
            const coachPayouts = payouts?.filter(p => p.coach_id === coach.id) || []
            const paidAmount = coachPayouts
                .filter(p => p.status === 'paid')
                .reduce((sum, p) => sum + p.amount, 0)
            const pendingAmount = coachPayouts
                .filter(p => p.status === 'pending')
                .reduce((sum, p) => sum + p.amount, 0)

            // Status Logic: Compare Paid Amount with Final Amount (Transfer Target)
            const unpaidAmount = finalAmount - paidAmount

            let status: PayoutStatus['status'] = 'unpaid'
            if (unpaidAmount <= 0 && finalAmount > 0) status = 'paid'
            else if (paidAmount > 0) status = 'partial'
            else if (unpaidAmount > 0 && (unpaidAmount - pendingAmount) <= 0) status = 'partial'
            else if (finalAmount === 0) status = 'paid'

            payoutStatuses.push({
                coach_id: coach.id,
                full_name: coach.full_name,
                avatar_url: coach.avatar_url,
                target_month: targetMonthStr,
                total_sales: totalSales,
                total_reward: finalAmount, // Update to show Transfer Target Amount (or maybe totalReward as base?)
                // User requirement: "Admin reward payment management page also updated"
                // Usually dashboard shows "Payout Amount", so finalAmount is more appropriate.
                // But previously it was totalReward. Let's use finalAmount and maybe rename field or keep as is?
                // Using finalAmount is safer for "Payout" context.
                // To be robust, let's pass all distinct values if PayoutStatus supports it.
                // But PayoutStatus interface only has total_reward.
                // I'll stick to putting finalAmount into total_reward for now, OR add base_reward field.
                // Better to use finalAmount (transfer target) for "total_reward" in Payout Dashboard context.

                paid_amount: paidAmount,
                pending_amount: pendingAmount,
                unpaid_amount: Math.max(0, unpaidAmount),
                status,
                rate,
                details: details.map(d => ({
                    ...d,
                    studentName: d.studentName || ''
                })),
                payouts: coachPayouts,

                // Add extra fields for the dialog which reads from this object?
                // The dashboard likely passes this object to the dialog. 
                // We need to ensure the dialog gets consumptionTax, withholdingTax etc.
                // But PayoutStatus type doesn't have them.
                // I need to update PayoutStatus type definition in page.tsx as well.
                baseAmount: taxableBase,
                consumptionTax,
                withholdingTax,
                systemFee,
                transferFee,
                expenseReimbursement,
                expenseDetails,
                finalAmount
            })
        }
    }

    // Sort: Unpaid > Partial > Paid
    payoutStatuses.sort((a, b) => {
        const score = (s: string) => s === 'unpaid' ? 3 : s === 'partial' ? 2 : 1
        return score(b.status) - score(a.status)
    })

    return (
        <div className="space-y-8 pb-8 p-4 md:p-8 animate-fade-in-up">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <Button variant="outline" size="icon" asChild className="shrink-0">
                        <Link href="/admin">
                            <ArrowLeft className="h-4 w-4" />
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">報酬支払管理</h1>
                        <p className="text-gray-500 text-sm">{targetMonthStr}の報酬・立替経費精算状況</p>
                    </div>
                </div>
                <Button variant="outline" asChild className="gap-2 w-full sm:w-auto justify-center whitespace-nowrap">
                    <Link href="/admin/finance/expenses">
                        <Receipt className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span>立替経費精算管理</span>
                        {pendingExpensesCount > 0 && (
                            <span className="ml-1 px-1.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-700">
                                承認待ち {pendingExpensesCount}件
                            </span>
                        )}
                    </Link>
                </Button>
            </div>

            <div className="flex gap-4 items-center">
                <Link href={`?month=${format(subMonths(new Date(targetMonthStr), 1), 'yyyy-MM')}`}>
                    <Button variant="outline">前月</Button>
                </Link>
                <span className="font-bold text-lg">{targetMonthStr}</span>
                <Link href={`?month=${format(subMonths(new Date(targetMonthStr), -1), 'yyyy-MM')}`}>
                    <Button variant="outline">翌月</Button>
                </Link>
            </div>

            <PayoutDashboard data={payoutStatuses} targetMonth={targetMonthStr} companyInfo={companyInfo} />
        </div>
    )
}
