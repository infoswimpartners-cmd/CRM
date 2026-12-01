import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { AddCoachDialog } from '@/components/admin/AddCoachDialog'
import { CoachGenericInviteButton } from '@/components/admin/CoachGenericInviteButton'
import { CoachTable } from '@/components/admin/CoachTable'
import { CoachOnboardingGuideDialog } from '@/components/admin/CoachOnboardingGuideDialog'
import {
    COACH_ACTIVITY_STATUS_PREFIX,
    CoachActivityStatus,
    normalizeCoachActivityStatus,
} from '@/lib/coach-activity-status'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { ChevronLeft, Bell, Sparkles, ListChecks } from 'lucide-react'

export const dynamic = 'force-dynamic'

export default async function CoachListPage() {
    const supabase = await createClient()

    // コーチ一覧と担当生徒一覧を並列取得（必要カラムのみ指定）
    const [
        { data: coaches, error },
        { data: students },
    ] = await Promise.all([
        supabase
            .from('profiles')
            .select('id, full_name, email, avatar_url, role, coach_number, status, onboarding_completed_at')
            .in('role', ['coach', 'admin'])
            .order('full_name'),
        supabase
            .from('students')
            .select('coach_id'),
    ])

    if (error) {
        console.error(error)
        return <div>Error loading coaches</div>
    }

    const studentCounts = (students || []).reduce((acc, s) => {
        if (s.coach_id) {
            acc[s.coach_id] = (acc[s.coach_id] || 0) + 1
        }
        return acc
    }, {} as Record<string, number>)

    // app_configs から各コーチの稼働ステータスを取得
    const supabaseAdmin = createAdminClient()
    const { data: activityConfigs } = await supabaseAdmin
        .from('app_configs')
        .select('key, value')
        .like('key', `${COACH_ACTIVITY_STATUS_PREFIX}%`)

    const activityStatusMap = new Map<string, CoachActivityStatus>()
    for (const cfg of activityConfigs || []) {
        const coachId = cfg.key.slice(COACH_ACTIVITY_STATUS_PREFIX.length)
        if (coachId) {
            activityStatusMap.set(coachId, normalizeCoachActivityStatus(cfg.value))
        }
    }

    const coachesWithActivityStatus = (coaches || []).map((coach: any) => ({
        ...coach,
        activity_status:
            activityStatusMap.get(coach.id) ??
            normalizeCoachActivityStatus(coach.activity_status),
    }))

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <Button variant="ghost" size="icon" asChild>
                        <Link href="/admin">
                            <ChevronLeft className="h-4 w-4" />
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">コーチ管理</h1>
                        <p className="text-gray-500 text-sm">コーチ一覧と担当生徒の確認・引き継ぎ</p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" asChild className="gap-1.5 border-amber-200 text-amber-800 bg-amber-50/70 hover:bg-amber-100 font-semibold shadow-sm">
                        <Link href="/admin/coaches/onboarding">
                            <ListChecks className="h-4 w-4 text-amber-700" />
                            オンボーディング進捗管理
                        </Link>
                    </Button>
                    <CoachOnboardingGuideDialog />
                    <Button variant="outline" asChild className="gap-1.5 border-blue-200 text-blue-700 bg-blue-50/50 hover:bg-blue-100 font-semibold shadow-sm">
                        <Link href="/coach/onboarding?demo=true" target="_blank">
                            <Sparkles className="h-4 w-4 text-blue-600" />
                            オンボーディング体験デモ
                        </Link>
                    </Button>
                    <Button variant="outline" asChild className="gap-1.5 border-indigo-200 text-indigo-700 hover:bg-indigo-50">
                        <Link href="/admin/webhooks">
                            <Bell className="h-4 w-4 text-indigo-600" />
                            Webhook設定
                        </Link>
                    </Button>
                    <CoachGenericInviteButton />
                    <AddCoachDialog />
                </div>
            </div>

            {/* @ts-ignore */}
            <CoachTable coaches={coachesWithActivityStatus} studentCounts={studentCounts} />
        </div>
    )
}
