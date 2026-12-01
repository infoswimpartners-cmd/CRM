import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { CreditCard } from 'lucide-react'
import StripePortalButton from '@/app/member/profile/StripePortalButton'
import MembershipBillingCard from '@/components/member/MembershipBillingCard'

import { getCachedMemberData } from '@/lib/member-data'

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
    const supabaseAdmin = createAdminClient()

    // データの並列取得（app_configs 3件を .in() で1クエリに統合し、Trioプラン情報も含めて並列化）
    const [pendingSchedulesRes, activePlansRes, pendingRequestRes, appConfigsRes, trioPlanRes] = await Promise.all([
        supabase
            .from('lesson_schedules')
            .select('id, start_time, title, price')
            .eq('student_id', student.id)
            .in('billing_status', ['future_billing', 'pending'])
            .order('start_time', { ascending: true }),
        supabase
            .from('membership_types')
            .select('id, name, fee, active, is_package, description, rules')
            .eq('active', true)
            .eq('is_package', false)
            .not('name', 'ilike', '%trio%') // Trioプランは除外
            .order('display_order', { ascending: true }),
        supabase
            .from('membership_change_requests')
            .select('*, requested:membership_types!requested_membership_type_id(name)')
            .eq('student_id', student.id)
            .eq('status', 'pending')
            .limit(1),
        // app_configs はRLSで管理者のみ参照可能なため Admin クライアントで3キーを一括取得
        supabaseAdmin
            .from('app_configs')
            .select('key, value')
            .in('key', ['enroll_consent_terms', 'enroll_rules_terms', 'terms_of_service_trial']),
        // Trio（月2回）プランの情報（Trio追加申請時にIDが必要になるため並列取得）
        supabase
            .from('membership_types')
            .select('id, name, fee')
            .eq('active', true)
            .ilike('name', '%trio%')
            .limit(1)
            .maybeSingle()
    ])

    const pendingSchedules = pendingSchedulesRes.data || []
    const activePlans = activePlansRes.data || []
    const pendingRequest = pendingRequestRes.data && pendingRequestRes.data.length > 0 ? pendingRequestRes.data[0] : null
    const trioPlan = trioPlanRes.data

    const configMap = new Map<string, string | null>(
        (appConfigsRes.data || []).map((row: { key: string; value: string | null }) => [row.key, row.value])
    )
    const consentTerms = configMap.get('enroll_consent_terms') || null
    const consentRules = configMap.get('enroll_rules_terms') || null
    const termsOfService = configMap.get('terms_of_service_trial') || null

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
            text: "前日18:00以降のレッスンキャンセルについては、理由を問わず「受講1回分の消化（またはキャンセル料100%）」の取り扱いとなることを承諾します。",
            target: "all"
        }
    ]

    const consentTermsJson = consentTerms || JSON.stringify(defaultTerms)
    const consentRulesJson = consentRules || '[]'
    const termsOfServiceText = termsOfService || '利用規約が設定されていません。'

    return (
        <div className="container mx-auto px-4 py-8 pb-32 max-w-4xl min-h-screen">
            <div className="flex items-center gap-4 mb-8">
                <div className="w-14 h-14 rounded-2xl bg-sky-500 shadow-md shadow-sky-100 flex items-center justify-center text-white transform rotate-3">
                    <CreditCard className="w-7 h-7" />
                </div>
                <div>
                    <h1 className="text-3xl font-black text-slate-900 tracking-tight">ご契約・お支払い</h1>
                    <p className="text-sm font-bold text-sky-500 mt-1 uppercase tracking-widest">Billing & Payments</p>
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

            <Card className="rounded-[2.5rem] border border-sky-100 shadow-sm bg-white overflow-hidden mt-8">
                <CardHeader className="bg-gradient-to-br from-sky-50/50 to-white border-b border-sky-50 p-8">
                    <div className="flex items-center gap-3">
                        <CreditCard className="w-5 h-5 text-sky-500" />
                        <CardTitle className="text-xl font-black text-slate-800">クレジットカード情報</CardTitle>
                    </div>
                    <CardDescription className="text-slate-500 font-medium">
                        お支払い用のクレジットカードの登録・変更・確認を安全に行えます。
                    </CardDescription>
                </CardHeader>
                <CardContent className="p-8 md:p-10 flex justify-center">
                    <StripePortalButton />
                </CardContent>
            </Card>
        </div>
    )
}
