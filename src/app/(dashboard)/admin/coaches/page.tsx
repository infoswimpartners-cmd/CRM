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
import {
    ONBOARDING_CONFIG_PREFIX,
    computeGoogleChatInviteState,
    parseOnboardingProgress,
    type GoogleChatInviteState,
} from '@/lib/coach-onboarding'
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
            .select('id, full_name, email, avatar_url, gender, role, coach_number, status, onboarding_completed_at')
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

    // app_configs から各コーチの稼働ステータスおよびGoogle Chat招待ステータスを並列取得
    const supabaseAdmin = createAdminClient()
    const [
        { data: activityConfigs },
        { data: onboardingConfigs },
    ] = await Promise.all([
        supabaseAdmin
            .from('app_configs')
            .select('key, value')
            .like('key', `${COACH_ACTIVITY_STATUS_PREFIX}%`),
        supabaseAdmin
            .from('app_configs')
            .select('key, value')
            .like('key', `${ONBOARDING_CONFIG_PREFIX}%`),
    ])

    const activityStatusMap = new Map<string, CoachActivityStatus>()
    for (const cfg of activityConfigs || []) {
        const coachId = cfg.key.slice(COACH_ACTIVITY_STATUS_PREFIX.length)
        if (coachId) {
            activityStatusMap.set(coachId, normalizeCoachActivityStatus(cfg.value))
        }
    }

    const now = new Date()
    const googleChatInviteMap = new Map<string, GoogleChatInviteState>()
    for (const cfg of onboardingConfigs || []) {
        const coachId = cfg.key.slice(ONBOARDING_CONFIG_PREFIX.length)
        if (!coachId) continue
        const parsed = parseOnboardingProgress(cfg.value)
        googleChatInviteMap.set(coachId, computeGoogleChatInviteState(parsed, now))
    }

    const emptyInviteState = computeGoogleChatInviteState(null, now)
    const coachesWithActivityStatus = (coaches || []).map((coach: any) => ({
        ...coach,
        activity_status:
            activityStatusMap.get(coach.id) ??
            normalizeCoachActivityStatus(coach.activity_status),
        google_chat_invite: googleChatInviteMap.get(coach.id) ?? emptyInviteState,
    }))

    return (
        <div className="space-y-5 md:space-y-6 pb-10 overflow-x-hidden">
            {/* ヘッダー行（見出し ＋ コーチ登録・招待の主要アクション） */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                    <Button variant="ghost" size="icon" asChild className="shrink-0 mt-0.5 sm:mt-0 rounded-xl">
                        <Link href="/admin" aria-label="ダッシュボードに戻る">
                            <ChevronLeft className="h-4 w-4 shrink-0" />
                        </Link>
                    </Button>
                    <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 leading-tight">
                                コーチ管理
                            </h1>
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100 whitespace-nowrap shrink-0 tabular-nums">
                                全 {coachesWithActivityStatus.length.toLocaleString()} 名
                            </span>
                        </div>
                        <p className="text-slate-500 text-xs sm:text-sm leading-relaxed">
                            <span className="inline-block">コーチ一覧と担当生徒の確認・</span>
                            <span className="inline-block">引き継ぎを行います</span>
                        </p>
                    </div>
                </div>

                {/* 主要アクション（招待リンク発行・コーチ追加）: スマホ幅では1列フル幅で整列 */}
                <div className="grid grid-cols-1 sm:flex sm:flex-row sm:items-center gap-2 w-full lg:w-auto shrink-0 [&>button]:w-full sm:[&>button]:w-auto [&>button]:justify-center [&>button]:whitespace-nowrap">
                    <CoachGenericInviteButton />
                    <AddCoachDialog />
                </div>
            </div>

            {/* 運用・オンボーディング・連携ツールバー（スマホ幅でも乱雑に折り返されないよう1列/折り返し整列） */}
            <div className="bg-white rounded-2xl p-3 sm:p-4 border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                        オンボーディング・外部連携ツール
                    </span>
                </div>
                <div className="grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center gap-2 [&>a]:w-full sm:[&>a]:w-auto [&>button]:w-full sm:[&>button]:w-auto [&>a]:justify-center [&>button]:justify-center [&>a]:whitespace-nowrap [&>button]:whitespace-nowrap">
                    <Button
                        variant="outline"
                        asChild
                        className="gap-1.5 border-amber-200 text-amber-800 bg-amber-50/70 hover:bg-amber-100 font-semibold shadow-sm text-xs sm:text-sm"
                    >
                        <Link href="/admin/coaches/onboarding">
                            <ListChecks className="h-4 w-4 text-amber-700 shrink-0" />
                            オンボーディング進捗管理
                        </Link>
                    </Button>
                    <CoachOnboardingGuideDialog />
                    <Button
                        variant="outline"
                        asChild
                        className="gap-1.5 border-blue-200 text-blue-700 bg-blue-50/50 hover:bg-blue-100 font-semibold shadow-sm text-xs sm:text-sm"
                    >
                        <Link href="/coach/onboarding?demo=true" target="_blank">
                            <Sparkles className="h-4 w-4 text-blue-600 shrink-0" />
                            オンボーディング体験デモ
                        </Link>
                    </Button>
                    <Button
                        variant="outline"
                        asChild
                        className="gap-1.5 border-indigo-200 text-indigo-700 hover:bg-indigo-50 font-semibold text-xs sm:text-sm"
                    >
                        <Link href="/admin/webhooks">
                            <Bell className="h-4 w-4 text-indigo-600 shrink-0" />
                            Webhook設定
                        </Link>
                    </Button>
                    <Button
                        variant="outline"
                        asChild
                        className="gap-1.5 border-emerald-200 text-emerald-800 bg-emerald-50/50 hover:bg-emerald-100 font-semibold text-xs sm:text-sm"
                    >
                        <Link href="/admin/google-chat-user-send">
                            <Sparkles className="h-4 w-4 text-emerald-600 shrink-0" />
                            Chat本人送信・Space設定
                        </Link>
                    </Button>
                </div>
            </div>

            {/* @ts-ignore */}
            <CoachTable coaches={coachesWithActivityStatus} studentCounts={studentCounts} />
        </div>
    )
}
