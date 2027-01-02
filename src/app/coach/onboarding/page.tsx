import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CoachOnboardingWizard } from '@/components/coach/CoachOnboardingWizard'
import { getCoachOnboardingData } from '@/actions/coach-onboarding'
import { isAdminOnboardingRole } from '@/lib/coach-onboarding'
import { normalizeOverrideCoachRank } from '@/lib/coach-contract-reward'

export const dynamic = 'force-dynamic'

interface PageProps {
    searchParams: Promise<{
        demo?: string
        view?: string
        demoRank?: string
    }>
}

export default async function CoachOnboardingPage({ searchParams }: PageProps) {
    const { demo, view, demoRank } = await searchParams
    const supabase = await createClient()

    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        redirect('/login')
    }

    const res = await getCoachOnboardingData()
    if (!res.success || !res.data) {
        return (
            <div className="min-h-screen py-8 px-4 bg-slate-50/70 font-sans flex items-center justify-center">
                <div className="max-w-md w-full p-6 rounded-2xl border border-red-200 bg-white shadow-xs space-y-4">
                    <div className="flex items-start gap-2.5 text-red-700 text-sm font-semibold">
                        <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
                        <span>{res.error || 'オンボーディング情報の取得に失敗しました。'}</span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                        画面を再読み込みしても改善しない場合は、ダッシュボードへ戻るか本部までご連絡ください。
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                        <Button asChild size="sm" variant="outline">
                            <Link href="/coach">ダッシュボードへ戻る</Link>
                        </Button>
                    </div>
                </div>
            </div>
        )
    }

    const { profile, bankInfo, taxInfo, availabilities, agreedRewardRate, summary } = res.data

    // デモモードは管理者ロール（admin / owner）のみ許可
    const isAdmin = isAdminOnboardingRole(profile.role)
    const isDemo = demo === 'true' && isAdmin
    const initialDemoRank =
        isDemo && demoRank !== undefined
            ? demoRank === 'auto'
                ? null
                : normalizeOverrideCoachRank(demoRank)
            : undefined

    // 既にオンボーディング完了済みで、デモでもガイド再閲覧でもない場合はダッシュボードへリダイレクト
    if (profile.onboarding_completed_at && !isDemo && view !== 'guide') {
        redirect(isAdmin ? '/admin/coaches/onboarding' : '/coach')
    }

    return (
        <div className="min-h-screen py-4 sm:py-8 px-3 sm:px-6 bg-slate-50/70 font-sans">
            <CoachOnboardingWizard
                isDemo={isDemo}
                initialDemoRank={initialDemoRank}
                profile={{
                    id: profile.id,
                    full_name: profile.full_name,
                    full_name_kana: profile.full_name_kana,
                    gender: profile.gender,
                    email: profile.email || user.email || '',
                    phone_number: profile.phone_number,
                    address: profile.address,
                    avatar_url: profile.avatar_url,
                    base_area: profile.base_area,
                    line_admin_invite_url: profile.line_admin_invite_url,
                    google_chat_email: profile.google_chat_email,
                    override_coach_rank: profile.override_coach_rank,
                }}
                initialBankInfo={bankInfo}
                initialTaxInfo={taxInfo}
                initialAvailabilities={availabilities}
                initialAgreedRewardRate={isDemo ? undefined : agreedRewardRate}
                initialSummary={isDemo ? undefined : summary}
            />
        </div>
    )
}
