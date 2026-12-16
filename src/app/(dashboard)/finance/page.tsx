import { EarningsSummary } from "@/components/finance/EarningsSummary"
import { PaymentHistory } from "@/components/finance/PaymentHistory"
import { DollarSign } from "lucide-react"
import { createClient } from '@/lib/supabase/server'
import { getCachedProfile } from '@/lib/auth-cache'
import { redirect } from 'next/navigation'
import { startOfMonth, subMonths, endOfMonth, format } from 'date-fns'
import { calculateCoachRate, calculateMonthlyStats } from '@/lib/reward-system'
import { MonthlyFinancialsWidget } from '@/components/coach/MonthlyFinancialsWidget'

export default async function FinancePage() {
    // 認証ユーザーとプロフィールをリクエスト内キャッシュ経由で取得
    const { user, profile } = await getCachedProfile()

    if (!user) redirect('/login')

    const supabase = await createClient()
    const isAdmin = profile?.role === 'admin'

    // レッスン履歴・支払い履歴・源泉徴収設定を並列取得
    const today = new Date()
    const nineMonthsAgo = startOfMonth(subMonths(today, 9))

    const [
        { data: allLessons },
        { data: payouts },
        { data: taxConfig }
    ] = await Promise.all([
        supabase
            .from('lessons')
            .select(`
                *,
                lesson_masters ( id, name, is_trial, unit_price ),
                profiles ( distant_reward_fee ),
                students (
                    full_name,
                    is_two_person_lesson,
                    is_default_distant_option,
                    student_coaches ( coach_id, option_reward_fee, option_reward_note ),
                    membership_types!students_membership_type_id_fkey (
                        reward_master:lesson_masters!reward_master_id ( unit_price ),
                        membership_type_lessons ( lesson_master_id, reward_price )
                    )
                )
            `)
            .eq('coach_id', user.id)
            .gte('lesson_date', nineMonthsAgo.toISOString())
            .order('lesson_date', { ascending: false }),
        supabase
            .from('payouts')
            .select('target_month, status')
            .eq('coach_id', user.id),
        supabase
            .from('app_configs')
            .select('value')
            .eq('key', `coach_tax:${user.id}`)
            .maybeSingle()
    ])

    let taxEnabled = true
    if (taxConfig) {
        try {
            const taxInfo = JSON.parse(taxConfig.value)
            if (taxInfo.enabled === false) taxEnabled = false
        } catch { }
    }

    // Calculate Reports
    const monthlyReports = []
    for (let i = 0; i < 9; i++) { // Fetch 9 months for finance page
        const d = subMonths(today, i)
        const monthStart = startOfMonth(d)

        // Skip months before registration
        if (profile?.created_at && monthStart < startOfMonth(new Date(profile.created_at))) {
            continue
        }

        const monthEnd = endOfMonth(d)

        const monthRate = isAdmin ? 1.0 : calculateCoachRate(user.id, allLessons as any || [], d, profile?.override_coach_rank)

        const monthLessons = allLessons?.filter(l => {
            const date = new Date(l.lesson_date)
            return date >= monthStart && date <= monthEnd
        }) || []

        const stats = calculateMonthlyStats(user.id, monthLessons as any[], monthRate)

        // Sync with admin dashboard (Net Reward calculation)
        const withholdingTax = taxEnabled ? Math.floor(stats.totalReward * 0.1021) : 0
        const netReward = stats.totalReward - withholdingTax

        monthlyReports.push({
            monthKey: format(d, 'yyyy-MM'),
            sales: stats.totalSales,
            reward: netReward, // Show Net Reward to match admin/payments
            grossReward: stats.totalReward,
            count: stats.lessonCount,
            rate: monthRate,
            details: stats.details
        })
    }

    const currentMonthStats = monthlyReports[0] || { reward: 0 }

    const paidReports = monthlyReports.filter(report =>
        payouts?.some(p => p.target_month === report.monthKey && p.status === 'paid')
    )

    return (
        <div className="p-8 space-y-8 animate-fade-in-up">
            <div className="flex items-center gap-4 mb-4">
                <div className="bg-gradient-to-br from-cyan-400 to-blue-600 p-3 rounded-xl shadow-lg shadow-cyan-500/20 text-white">
                    <DollarSign className="h-6 w-6" />
                </div>
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">支払い通知書一覧</h1>
                    <p className="text-slate-500 text-sm">報酬額や支払い状況を確認できます</p>
                </div>
            </div>

            {/* Earnings Summary */}
            <section>
                <EarningsSummary
                    currentMonthReward={currentMonthStats.reward}
                // totalUnpaid and lastPayment require Payouts table logic which is separate
                />
            </section>

            {/* Monthly Reports (Migrated from Dashboard) */}
            <section>
                <h3 className="text-lg font-bold text-slate-900 mb-4">月次報酬履歴</h3>
                {paidReports.length > 0 ? (
                    <MonthlyFinancialsWidget reports={paidReports} />
                ) : (
                    <div className="text-slate-500 text-sm p-8 bg-slate-50 border border-slate-100 rounded-xl text-center">
                        支払い完了済みの月次報酬履歴はありません。
                    </div>
                )}
            </section>

            {/* Payment History (Mock) - Keep for now as Payout Slips */}
            <section>
                <h3 className="text-lg font-bold text-slate-900 mb-4">支払通知書</h3>
                <PaymentHistory />
            </section>
        </div>
    )
}
