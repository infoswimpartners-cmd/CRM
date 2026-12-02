import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { CreditCard } from 'lucide-react'
import StripePortalButton from '@/app/member/profile/StripePortalButton'
import MembershipBillingCard from '@/components/member/MembershipBillingCard'
import { DEFAULT_CANCEL_CONSENT_TEXT } from '@/lib/constants/pricing'

import { getCachedMemberData } from '@/lib/member-data'
import { getCachedActiveMembershipTypes, getCachedAppConfigs } from '@/lib/master-cache'

export default async function MemberBillingPage() {
    const { user, student } = await getCachedMemberData();

    if (!user) {
        redirect('/member/login')
    }

    if (!student) {
        console.error('Failed to fetch student profile')
        redirect('/member/dashboard')
    }

    // 会員区分がいずれも設定されていない（入会していない）場合はアクセス拒否
    if (!student.membership_type_id && !student.is_trio) {
        redirect('/member/dashboard')
    }

    const supabase = await createClient()

    // データの並列取得（会員区分・共通設定はサーバーキャッシュ経由で取得し、DB往復を最小化）
    const [pendingSchedulesRes, pendingRequestRes, cachedMembershipTypes, appConfigsMap] = await Promise.all([
        supabase
            .from('lesson_schedules')
            .select('id, start_time, title, price')
            .eq('student_id', student.id)
            .in('billing_status', ['future_billing', 'pending'])
            .order('start_time', { ascending: true }),
        supabase
            .from('membership_change_requests')
            .select('*, requested:membership_types!requested_membership_type_id(name)')
            .eq('student_id', student.id)
            .eq('status', 'pending')
            .limit(1),
        getCachedActiveMembershipTypes(),
        getCachedAppConfigs(['enroll_consent_terms', 'enroll_rules_terms', 'terms_of_service_trial']),
    ])

    const pendingSchedules = pendingSchedulesRes.data || []
    const activePlans = cachedMembershipTypes
        .filter((m) => !m.is_package && !m.name.toLowerCase().includes('trio'))
        .map((m) => ({
            id: m.id,
            name: m.name,
            fee: m.fee,
            active: m.active,
            is_package: Boolean(m.is_package),
            description: m.description ?? null,
            rules: m.rules ?? null,
        }))
    const pendingRequest = pendingRequestRes.data && pendingRequestRes.data.length > 0 ? pendingRequestRes.data[0] : null
    const trioPlan = cachedMembershipTypes.find((m) => m.name.toLowerCase().includes('trio')) || null

    const consentTerms = appConfigsMap['enroll_consent_terms'] || null
    const consentRules = appConfigsMap['enroll_rules_terms'] || null
    const termsOfService = appConfigsMap['terms_of_service_trial'] || null

    // デフォルトの同意事項 (フォールバック用)
    const defaultTerms = [
        {
            id: "billing-monthly",
            label: "クレジットカード決済の同意",
            text: "利用規約およびプライバシーポリシーに同意し、クレジットカード決済による毎月の月謝の自動引き落とし（継続課金）を承諾します。",
            target: "monthly"
        },
        {
            id: "cancel",
            label: "キャンセル規定の同意",
            text: DEFAULT_CANCEL_CONSENT_TEXT,
            target: "all"
        }
    ]

    const consentTermsJson = consentTerms || JSON.stringify(defaultTerms)
    const consentRulesJson = consentRules || '[]'
    const termsOfServiceText = termsOfService || '利用規約が設定されていません。'

    return (
        <div className="mx-auto max-w-4xl space-y-6 md:space-y-8 pb-6 min-w-0">
            <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-sky-500 shadow-md shadow-sky-100 flex items-center justify-center text-white sm:transform sm:rotate-3 shrink-0">
                    <CreditCard className="w-6 h-6 sm:w-7 sm:h-7 shrink-0" />
                </div>
                <div className="min-w-0 flex-1">
                    <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">ご契約・お支払い</h1>
                    <p className="text-xs sm:text-sm font-bold text-sky-600 mt-0.5 uppercase tracking-widest">Billing & Payments</p>
                </div>
            </div>

            <MembershipBillingCard
                student={student}
                activePlans={activePlans}
                pendingSchedules={pendingSchedules}
                pendingRequest={pendingRequest}
                trioPlanId={trioPlan?.id || null}
                consentTermsJson={consentTermsJson}
                consentRulesJson={consentRulesJson}
                termsOfServiceText={termsOfServiceText}
            />

            <Card className="rounded-3xl md:rounded-[2.5rem] border border-sky-100 shadow-sm bg-white overflow-hidden">
                <CardHeader className="bg-gradient-to-br from-sky-50/50 to-white border-b border-sky-50 p-5 sm:p-6 md:p-8 space-y-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <CreditCard className="w-5 h-5 text-sky-500 shrink-0" />
                        <CardTitle className="text-lg sm:text-xl font-black text-slate-800 tracking-tight">クレジットカード情報</CardTitle>
                    </div>
                    <CardDescription className="text-xs sm:text-sm text-slate-600 font-medium leading-relaxed">
                        お支払い用のクレジットカードの登録・変更・確認を<br className="sm:hidden" />安全に行えます。
                    </CardDescription>
                </CardHeader>
                <CardContent className="p-5 sm:p-6 md:p-8 flex justify-center">
                    <StripePortalButton />
                </CardContent>
            </Card>
        </div>
    )
}
