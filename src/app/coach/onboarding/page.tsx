import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { CoachOnboardingWizard } from '@/components/coach/CoachOnboardingWizard'
import { getCoachOnboardingData } from '@/actions/coach-onboarding'

export const dynamic = 'force-dynamic'

interface PageProps {
    searchParams: Promise<{
        demo?: string
        view?: string
    }>
}

export default async function CoachOnboardingPage({ searchParams }: PageProps) {
    const { demo, view } = await searchParams
    const supabase = await createClient()

    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        redirect('/login')
    }

    const res = await getCoachOnboardingData()
    if (!res.success || !res.data) {
        redirect('/login')
    }

    const { profile, bankInfo, taxInfo, availabilities, summary } = res.data

    // デモモードは管理者ロール（admin）のみ許可
    const isDemo = demo === 'true' && profile.role === 'admin'

    // 既にオンボーディング完了済みで、デモでもガイド再閲覧でもない場合はダッシュボードへリダイレクト
    if (profile.onboarding_completed_at && !isDemo && view !== 'guide') {
        redirect(profile.role === 'admin' ? '/admin/coaches/onboarding' : '/coach')
    }

    return (
        <div className="min-h-screen py-4 sm:py-8 px-3 sm:px-6 bg-slate-50/70 font-sans">
            <CoachOnboardingWizard
                isDemo={isDemo}
                profile={{
                    id: profile.id,
                    full_name: profile.full_name,
                    full_name_kana: profile.full_name_kana,
                    email: profile.email || user.email || '',
                    phone_number: profile.phone_number,
                    address: profile.address,
                    avatar_url: profile.avatar_url,
                    base_area: profile.base_area,
                    line_admin_invite_url: profile.line_admin_invite_url,
                    google_chat_email: profile.google_chat_email,
                }}
                initialBankInfo={bankInfo}
                initialTaxInfo={taxInfo}
                initialAvailabilities={availabilities}
                initialSummary={isDemo ? undefined : summary}
            />
        </div>
    )
}
