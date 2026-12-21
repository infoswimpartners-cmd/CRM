import { createClient } from '@/lib/supabase/server'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { DollarSign, Users, TrendingUp, ArrowLeft, Percent } from 'lucide-react'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { RevenueChart } from '@/components/dashboard/RevenueChart'
import { CoachMonthlyPerformance } from '@/components/admin/analytics/CoachMonthlyPerformance'
import { AnalyticsFilters } from '@/components/admin/analytics/AnalyticsFilters'
import { format, startOfMonth, endOfMonth, subMonths } from 'date-fns'
import { calculateCoachRate, calculateLessonReward, LessonData } from '@/lib/reward-system'
import { TargetSettingsCard } from '@/components/admin/analytics/TargetSettingsCard'
import { LessonCountChart } from '@/components/admin/analytics/LessonCountChart'
import { getCachedAppConfigs, getCachedCoaches } from '@/lib/master-cache'
import { CustomerSalesSummary } from '@/components/admin/analytics/CustomerSalesSummary'
import { WeeklySeoGrowthCard } from '@/components/admin/analytics/WeeklySeoGrowthCard'
import { WeeklyFunnelAnalyticsCard } from '@/components/admin/analytics/WeeklyFunnelAnalyticsCard'
import { FormDropoffAnalyticsCard } from '@/components/admin/analytics/FormDropoffAnalyticsCard'
import { BusinessExpansionAnalyticsCard } from '@/components/admin/analytics/BusinessExpansionAnalyticsCard'
import { AiAnalyticsHubCard } from '@/components/admin/analytics/AiAnalyticsHubCard'
import { PaidConversionRateCard } from '@/components/admin/analytics/PaidConversionRateCard'
import { calculatePaidConversionMetrics } from '@/lib/paid-conversion-analytics'
import { fetchGA4Analytics } from '@/lib/google-analytics'
import { buildAiAnalyticsHubPayload } from '@/lib/analytics/ai-analytics-hub'
import { getLatestWeeklySeoGrowthHistory } from '@/lib/site/weekly-seo-growth'
import { fetchWeeklyFunnelAnalytics } from '@/lib/site/weekly-funnel-analytics'
import { fetchFormDropoffAndCorporateAnalytics } from '@/lib/site/form-dropoff-analytics'
import {
    fetchBusinessExpansionAnalytics,
    getLatestWeeklyBusinessExpansionHistory,
} from '@/lib/site/business-expansion-analytics'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ coach_id?: string, year?: string }> }) {
    const { coach_id: selectedCoachId, year: selectedYearStr } = await searchParams
    const supabase = await createClient()

    const currentYear = new Date().getFullYear()
    const selectedYear = selectedYearStr ? parseInt(selectedYearStr) : currentYear

    // 対象年度の期間
    const yearStart = new Date(selectedYear, 0, 1)
    const yearEnd = new Date(selectedYear, 11, 31, 23, 59, 59)
    // ランク計算のために3ヶ月前からのデータを取得
    const fetchStart = subMonths(yearStart, 3)

    // 対象期間・対象コーチのレッスンデータ取得クエリ（報酬計算・コーチ別月次売上集計を1本に統合）
    let lessonsQuery = supabase
        .from('lessons')
        .select(`
            id,
            price,
            billing_price,
            stripe_invoice_item_id,
            coach_id,
            lesson_date,
            student_id,
            lesson_masters (id, unit_price, is_trial),
            profiles (id, role, distant_reward_fee, full_name, avatar_url),
            students (
                id,
                full_name,
                student_number,
                is_two_person_lesson,
                is_default_distant_option,
                membership_types!students_membership_type_id_fkey (
                    id,
                    name,
                    fee,
                    membership_type_lessons (lesson_master_id, reward_price)
                )
            )
        `)
        .gte('lesson_date', fetchStart.toISOString())
        .lte('lesson_date', yearEnd.toISOString())

    if (selectedCoachId) {
        lessonsQuery = lessonsQuery.eq('coach_id', selectedCoachId)
    }

    const targetsConfigKey = `analytics_targets_${selectedYear}`

    // 独立した全データ取得クエリを統合・並列化（設定・コーチ一覧はサーバーキャッシュを利用）
    const [
        appConfigsMap,
        { data: allLessonsRaw },
        { data: oldestLessonRows },
        cachedCoaches,
        { data: students },
        { data: trialLessonsRaw },
        { data: schedules },
        seoGrowthHistory,
        weeklyFunnelAnalytics,
        formDropoffAnalytics,
        businessExpansionAnalytics,
        businessExpansionHistory,
        ga4Traffic,
    ] = await Promise.all([
        // 報酬設定・目標値設定を一括キャッシュ取得
        getCachedAppConfigs(['reward_settings', targetsConfigKey]),
        // 対象期間・対象コーチのレッスンデータ取得
        lessonsQuery,
        // 利用可能な年度一覧算出のため最古の1件のみ取得（全件スキャンを排除）
        supabase
            .from('lessons')
            .select('lesson_date')
            .order('lesson_date', { ascending: true })
            .limit(1),
        // コーチ一覧（サーバーキャッシュを利用し、レート計算用とフィルター用を統合）
        getCachedCoaches(),
        // 顧客一覧（Stripe照合テーブルおよび有料転換率集計用）
        supabase
            .from('students')
            .select(`
                id,
                full_name,
                student_number,
                status,
                created_at,
                membership_started_at,
                membership_type_id,
                membership:membership_types!students_membership_type_id_fkey (
                    id,
                    name,
                    fee,
                    is_package,
                    monthly_lesson_limit
                )
            `)
            .order('student_number', { ascending: true }),
        // 全期間の体験レッスン実績（有料転換率の母数・体験月コホート算出用）
        supabase
            .from('lessons')
            .select(`
                id,
                student_id,
                lesson_date,
                lesson_masters!inner (
                    is_trial,
                    name
                )
            `)
            .eq('lesson_masters.is_trial', true),
        // スケジュールデータ（月謝会員の追加レッスン基本料金の集計用）
        supabase
            .from('lesson_schedules')
            .select('id, student_id, start_time, price, is_overage, is_reported, stripe_invoice_item_id')
            .gte('start_time', fetchStart.toISOString())
            .lte('start_time', yearEnd.toISOString()),
        getLatestWeeklySeoGrowthHistory(),
        fetchWeeklyFunnelAnalytics({ days: 7 }).catch(() => null),
        fetchFormDropoffAndCorporateAnalytics(14).catch(() => null),
        fetchBusinessExpansionAnalytics(30).catch(() => null),
        getLatestWeeklyBusinessExpansionHistory().catch(() => null),
        fetchGA4Analytics().catch(() => null),
    ])

    const coaches = cachedCoaches.map((c) => ({
        id: c.id,
        full_name: c.full_name || '名称未設定',
        override_coach_rank: c.override_coach_rank ?? null,
    }))
    const rawRewardSettings = appConfigsMap['reward_settings']
    const rewardSettings = rawRewardSettings ? JSON.parse(rawRewardSettings) : undefined
    const rawTargets = appConfigsMap[targetsConfigKey]
    
    // Supabaseの結合データをLessonData型に変換
    const allLessons: LessonData[] = (allLessonsRaw || []).map((rawL: any) => ({
        ...rawL,
        lesson_masters: Array.isArray(rawL.lesson_masters) ? rawL.lesson_masters[0] : rawL.lesson_masters,
        profiles: Array.isArray(rawL.profiles) ? rawL.profiles[0] : rawL.profiles,
        students: Array.isArray(rawL.students) ? rawL.students[0] : rawL.students,
    })).map((l: any) => {
        if (l.students && Array.isArray(l.students.membership_types)) {
            l.students.membership_types = l.students.membership_types[0]
        }
        return l
    })

    // 対象年度のみのレッスン（表示用）
    const yearLessons = allLessons.filter(l => new Date(l.lesson_date) >= yearStart)

    // ---- 新LTV計算式 ----
    // 総売上額：対象期間内の購入金額合計
    const totalRevenue = yearLessons.reduce((sum, l) => sum + (l.price || 0), 0)
    // 総注文件数（決済回数）：取引データの全件数
    const totalOrders = yearLessons.length
    // 累計ユニーク顧客数：購入した顧客の頭数（重複除去）
    const uniqueStudentIds = new Set(yearLessons.map(l => l.student_id).filter(Boolean))
    const uniqueCustomerCount = uniqueStudentIds.size

    // A: 平均購買単価 = 総売上額 ÷ 総注文件数
    const avgOrderValue = totalOrders > 0 ? Math.floor(totalRevenue / totalOrders) : 0
    // B: 平均購買回数 = 総注文件数 ÷ 累計ユニーク顧客数
    const avgPurchaseFrequency = uniqueCustomerCount > 0 ? totalOrders / uniqueCustomerCount : 0
    // LTV = A × B
    const ltv = Math.floor(avgOrderValue * avgPurchaseFrequency)
    // ----------------------

    // 有料転換率（(月会員＋単発入会) ÷ 体験者数）を集計
    const paidConversionAnalytics = calculatePaidConversionMetrics({
        students: (students || []) as any[],
        trialLessons: (trialLessonsRaw || []).map((row: any) => {
            const master = Array.isArray(row.lesson_masters) ? row.lesson_masters[0] : row.lesson_masters
            return {
                id: row.id,
                student_id: row.student_id,
                lesson_date: row.lesson_date,
                is_trial: master?.is_trial === true,
                lesson_master_name: master?.name || null,
            }
        }),
        selectedYear,
    })

    // 統合アナリティクス＆AI分析ハブ用ペイロードを構築（既存クエリ結果を再利用）
    const aiHubPayload = buildAiAnalyticsHubPayload({
        days: 30,
        revenue: {
            revenue_ytd_jpy: totalRevenue,
            ltv_jpy: ltv,
            unique_customers_ytd: uniqueCustomerCount,
        },
        ga4Traffic,
        businessExpansion: businessExpansionAnalytics,
        funnelAnalytics: weeklyFunnelAnalytics,
        seoGrowthSnapshot: seoGrowthHistory?.snapshots?.[0] ?? null,
    })

    // 利用可能な年度一覧（最古レコード1件から oldestYear .. currentYear を生成）
    const availableYearsSet = new Set<number>()
    availableYearsSet.add(currentYear)
    availableYearsSet.add(Math.max(currentYear + 1, 2027))
    availableYearsSet.add(selectedYear)
    const oldestLessonDate = oldestLessonRows?.[0]?.lesson_date
    if (oldestLessonDate) {
        const oldestYear = new Date(oldestLessonDate).getFullYear()
        if (!Number.isNaN(oldestYear)) {
            const maxYear = Math.max(currentYear, oldestYear)
            for (let y = oldestYear; y <= maxYear; y++) {
                availableYearsSet.add(y)
            }
        }
    }
    const availableYears = Array.from(availableYearsSet).sort((a, b) => b - a)

    // 月次売上・粗利グラフ用データ（対象年度）
    const monthlyRevenueMap = new Map<number, number>()
    const monthlyProfitMap = new Map<number, number>()
    for (let m = 1; m <= 12; m++) {
        monthlyRevenueMap.set(m, 0)
        monthlyProfitMap.set(m, 0)
    }

    // 月ごとの各コーチのレートを計算してキャッシュ
    const coachMonthlyRateCache = new Map<string, number>() // key: coachId_yearMonth

    for (let m = 1; m <= 12; m++) {
        const referenceDate = new Date(selectedYear, m - 1, 1)
        const monthKey = format(referenceDate, 'yyyy-MM')
        
        coaches?.forEach(coach => {
            const rate = calculateCoachRate(coach.id, allLessons, referenceDate, coach.override_coach_rank, rewardSettings)
            coachMonthlyRateCache.set(`${coach.id}_${monthKey}`, rate)
        })
    }

    // 月次レッスンコマ数集計
    const monthlyLessonsMap = new Map<number, number>()
    for (let m = 1; m <= 12; m++) {
        monthlyLessonsMap.set(m, 0)
    }

    yearLessons.forEach(l => {
        const date = new Date(l.lesson_date)
        const month = date.getMonth() + 1
        const monthKey = format(date, 'yyyy-MM')
        
        const price = l.price || 0
        const rate = coachMonthlyRateCache.get(`${l.coach_id}_${monthKey}`) || 0.5
        
        // 管理者・オーナーの場合は報酬原価を0（＝全額粗利）として扱う
        const isStaff = l.profiles?.role === 'admin' || l.profiles?.role === 'owner'
        const reward = isStaff ? 0 : calculateLessonReward(l, rate, rewardSettings)
        const profit = price - reward

        monthlyRevenueMap.set(month, (monthlyRevenueMap.get(month) || 0) + price)
        monthlyProfitMap.set(month, (monthlyProfitMap.get(month) || 0) + profit)
        monthlyLessonsMap.set(month, (monthlyLessonsMap.get(month) || 0) + 1)
    })

    // 目標値設定のパース
    const monthlyTargets: Record<number, number> = rawTargets ? JSON.parse(rawTargets) : {}

    // レッスン件数の伸び表示用データ
    const finalLessonGraphData = Array.from({ length: 12 }, (_, i) => {
        const month = i + 1
        return {
            name: `${month}月`,
            count: monthlyLessonsMap.get(month) || 0
        }
    })

    // 予測値の計算
    const today = new Date()
    const isCurrentYear = selectedYear === today.getFullYear()
    const currentMonth = today.getMonth() + 1
    const currentDay = today.getDate()
    const daysInCurrentMonth = new Date(today.getFullYear(), currentMonth, 0).getDate()

    // 直近3ヶ月の実績売上平均を計算（未来月の予測ベース用）
    const activeRevenues: number[] = []
    const checkEndMonth = isCurrentYear ? currentMonth : 12
    for (let m = 1; m <= checkEndMonth; m++) {
        activeRevenues.push(monthlyRevenueMap.get(m) || 0)
    }
    const last3Months = activeRevenues.slice(-3)
    const avgRecentRevenue = last3Months.length > 0 
        ? Math.floor(last3Months.reduce((sum, val) => sum + val, 0) / last3Months.length)
        : 0

    const finalGraphData = Array.from({ length: 12 }, (_, i) => {
        const month = i + 1
        const revenue = monthlyRevenueMap.get(month) || 0
        const grossProfit = Math.max(0, monthlyProfitMap.get(month) || 0)
        const target = monthlyTargets[month] || 0
        
        let forecast = revenue // デフォルトは実績

        if (selectedYear < today.getFullYear()) {
            // 過去年度は実績＝予測
            forecast = revenue
        } else if (selectedYear > today.getFullYear()) {
            // 未来年度は目標値があれば目標値、なければ0
            forecast = target || 0
        } else {
            // 現在の年度
            if (month === currentMonth) {
                // 当月は経過日数での日割り着地予測
                forecast = Math.floor((revenue / currentDay) * daysInCurrentMonth)
            } else if (month > currentMonth) {
                // 未来の月は直近3ヶ月の平均実績（実績がなければ目標値）
                forecast = avgRecentRevenue > 0 ? avgRecentRevenue : (target || 0)
            }
        }

        return {
            name: `${month}月`,
            revenue,
            grossProfit,
            forecast,
            target
        }
    })

    // コーチ別月次売上推移データ（取得済みの yearLessons から集計し重複DBクエリを排除）
    const coachLessonsMap = new Map<string, any[]>()
    yearLessons.forEach(lesson => {
        if (!lesson.coach_id) return
        const existing = coachLessonsMap.get(lesson.coach_id) || []
        existing.push(lesson)
        coachLessonsMap.set(lesson.coach_id, existing)
    })

    // シリアライズ可能なコーチ月次データ（Map → Record<string, number>）
    const coachMonthlyData = Array.from(coachLessonsMap.entries()).map(([coachId, lessons]) => {
        const profile = Array.isArray(lessons[0].profiles) ? lessons[0].profiles[0] : lessons[0].profiles
        const monthlyRevenue: Record<string, number> = {}
        lessons.forEach(l => {
            const key = format(new Date(l.lesson_date), 'yyyy-MM')
            monthlyRevenue[key] = (monthlyRevenue[key] || 0) + (l.price || 0)
        })
        return {
            coachId,
            coachName: profile?.full_name || '不明',
            avatarUrl: profile?.avatar_url ?? null,
            monthlyRevenue
        }
    })

    // コーチ一覧（フィルター用：取得済みの coaches を再利用）
    const filterCoaches = coaches || []

    return (
        <div className="space-y-8 pb-8">
            <div className="flex items-center gap-4">
                <Button variant="outline" size="icon" asChild>
                    <Link href="/admin">
                        <ArrowLeft className="h-4 w-4" />
                    </Link>
                </Button>
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">分析・集計</h1>
                    <p className="text-gray-500">事業全体の収益構造詳細分析と目標管理</p>
                </div>
            </div>

            {/* フィルターパネル（プルダウン） */}
            <AnalyticsFilters
                coaches={filterCoaches || []}
                selectedCoachId={selectedCoachId}
                selectedYear={selectedYear}
                availableYears={availableYears}
            />

            {/* 目標売上高設定カード（管理者のみ） */}
            <TargetSettingsCard 
                year={selectedYear}
                initialTargets={monthlyTargets}
            />

            {/* KPI カード */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <Card className="bg-white border-slate-200 shadow-sm">
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium text-slate-500">{selectedYear}年 総売上</CardTitle>
                        <DollarSign className="h-4 w-4 text-slate-400" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold tabular-nums">¥{totalRevenue.toLocaleString()}</div>
                        <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                            対象期間合計 / {totalOrders.toLocaleString()}件
                        </p>
                    </CardContent>
                </Card>
                <Card className="bg-white border-slate-200 shadow-sm">
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium text-slate-500">LTV（顧客生涯価値）</CardTitle>
                        <TrendingUp className="h-4 w-4 text-cyan-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold text-cyan-600 tabular-nums">¥{ltv.toLocaleString()}</div>
                        <div className="text-[10px] text-muted-foreground mt-1 leading-relaxed tabular-nums">
                            <div>平均購買単価(A)：¥{avgOrderValue.toLocaleString()}</div>
                            <div>平均購買回数(B)：{avgPurchaseFrequency.toFixed(2)}回</div>
                            <div className="text-slate-400 text-[9px]">LTV = A × B（{selectedYear}年データ）</div>
                        </div>
                    </CardContent>
                </Card>
                <Card className="bg-white border-slate-200 shadow-sm">
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium text-slate-500">ユニーク顧客数</CardTitle>
                        <Users className="h-4 w-4 text-slate-400" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold tabular-nums">{uniqueCustomerCount}名</div>
                        <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                            {selectedYear}年 購入顧客（延べ{totalOrders}件）
                        </p>
                    </CardContent>
                </Card>
                <Card className="bg-white border-slate-200 shadow-sm">
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium text-slate-500">有料転換率（{selectedYear}年）</CardTitle>
                        <Percent className="h-4 w-4 text-emerald-600" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold text-emerald-700 tabular-nums">
                            {paidConversionAnalytics.yearly.paidConversionRate.toFixed(1)}%
                        </div>
                        <div className="text-[10px] text-muted-foreground mt-1 leading-relaxed tabular-nums">
                            <div>
                                月会員 {paidConversionAnalytics.yearly.monthlyMemberCount}名 ＋ 単発 {paidConversionAnalytics.yearly.singleMemberCount}名 ／ 体験 {paidConversionAnalytics.yearly.trialCount}名
                            </div>
                            <div className="text-slate-400 text-[9px]">
                                全期間累計：{paidConversionAnalytics.cumulative.paidConversionRate.toFixed(1)}%（{paidConversionAnalytics.cumulative.paidTotalCount}/{paidConversionAnalytics.cumulative.trialCount}名）
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* 有料転換率（(月会員＋単発入会) / 体験者数）詳細分析カード */}
            <PaidConversionRateCard data={paidConversionAnalytics} />

            {/* 統合アナリティクス ＆ AI分析ハブ */}
            <AiAnalyticsHubCard initialPayload={aiHubPayload} />

            {/* 月次グラフエリア (売上予測とレッスン数) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* 月次売上・予測・目標グラフ */}
                <Card className="bg-white border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle>{selectedYear}年 月次売上推移・予測・目標</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="h-[400px]">
                            <RevenueChart data={finalGraphData} />
                        </div>
                    </CardContent>
                </Card>

                {/* レッスン数推移グラフ */}
                <Card className="bg-white border-slate-200 shadow-sm">
                    <CardHeader>
                        <CardTitle>{selectedYear}年 レッスンコマ数（本数）の推移</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="h-[400px]">
                            <LessonCountChart data={finalLessonGraphData} />
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* コーチ別月次売上推移 */}
            <CoachMonthlyPerformance data={coachMonthlyData} year={selectedYear} />

            {/* 顧客別売上・請求集計（Stripe突合テーブル） */}
            <CustomerSalesSummary 
                students={(students || []).map((s: any) => ({
                    id: s.id,
                    full_name: s.full_name,
                    student_number: s.student_number || '',
                    status: s.status || '',
                    membership_name: s.membership?.name || '単発プラン',
                    membership_fee: s.membership?.fee || 0
                }))}
                lessons={(yearLessons || []).map((l: any) => ({
                    id: l.id,
                    student_id: l.student_id,
                    lesson_date: l.lesson_date,
                    billing_price: l.billing_price || 0,
                    stripe_invoice_item_id: l.stripe_invoice_item_id || null
                }))}
                schedules={(schedules || []).map((s: any) => ({
                    id: s.id,
                    student_id: s.student_id,
                    start_time: s.start_time,
                    price: s.price || 0,
                    is_overage: !!s.is_overage,
                    is_reported: !!s.is_reported,
                    stripe_invoice_item_id: s.stripe_invoice_item_id || null
                }))}
                year={selectedYear}
            />

            {/* 週次SEO成長分析・改善アクション */}
            <WeeklySeoGrowthCard
                snapshot={seoGrowthHistory?.snapshots?.[0] ?? null}
                historyCount={seoGrowthHistory?.snapshots?.length ?? 0}
            />

            {/* 週次アクセス・導線ファネル分析（月曜会議用） */}
            <WeeklyFunnelAnalyticsCard analytics={weeklyFunnelAnalytics} />

            {/* フォーム離脱ポイント・法人業種関心分析 */}
            <FormDropoffAnalyticsCard analytics={formDropoffAnalytics} />

            {/* サイト別CVR・有望エリア発掘（事業拡大データ） */}
            <BusinessExpansionAnalyticsCard
                analytics={businessExpansionAnalytics}
                latestSnapshot={businessExpansionHistory?.snapshots?.[0] ?? null}
                historyCount={businessExpansionHistory?.snapshots?.length ?? 0}
            />
        </div>
    )
}
