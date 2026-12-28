import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from '@/components/ui/button'
import { ChevronLeft, Mail, User } from 'lucide-react'
import Link from 'next/link'
import { AssignedStudentsTable } from '@/components/admin/AssignedStudentsTable'
import { notFound } from 'next/navigation'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CoachBankInfoForm } from '@/components/admin/CoachBankInfoForm'
import { CoachTaxSettingsForm } from '@/components/admin/CoachTaxSettingsForm'
import { CoachRewardSettingsForm } from '@/components/admin/CoachRewardSettingsForm'
import { CoachLineSettingsForm } from '@/components/admin/CoachLineSettingsForm'
import { sanitizeLineBotConfigForClient } from '@/lib/line-bot-config-sanitizer'
import { getCoachLineCredentialsSummaryMap } from '@/lib/line-token-service'
import { CoachAvailabilitySettings } from '@/components/admin/CoachAvailabilitySettings'
import { CoachContractCard } from '@/components/admin/CoachContractCard'
import { CoachContactToolsCard } from '@/components/admin/CoachContactToolsCard'
import { CoachOnboardingGuideDialog } from '@/components/admin/CoachOnboardingGuideDialog'
import { AdminChangeCoachEmailDialog } from '@/components/admin/AdminChangeCoachEmailDialog'
import { CoachActivityStatusSelect } from '@/components/admin/CoachActivityStatusSelect'
import {
    COACH_ACTIVITY_STATUS_PREFIX,
    normalizeCoachActivityStatus,
} from '@/lib/coach-activity-status'
import {
    computeGoogleChatInviteState,
    parseOnboardingProgress,
} from '@/lib/coach-onboarding'
import {
    buildCoachContractRewardTerms,
    hasRewardRateDifference,
    normalizeOverrideCoachRank,
    resolveAgreedContractRate,
} from '@/lib/coach-contract-reward'

export const dynamic = 'force-dynamic'

interface PageProps {
    params: Promise<{
        id: string
    }>
}

export default async function CoachDetailPage({ params }: PageProps) {
    const { id } = await params
    const supabase = await createClient()

    // Fetch coach profile
    const { data: coach } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', id)
        .single()

    if (!coach) {
        notFound()
    }

    // Fetch assigned students
    const { data: students } = await supabase
        .from('students')
        .select('*')
        .eq('coach_id', id)
        .order('created_at', { ascending: false })

    // Fetch coach availabilities
    const { data: availabilities } = await supabase
        .from('coach_availabilities')
        .select('*')
        .eq('coach_id', id)
        .order('created_at', { ascending: true })

    // Fetch line bot config for this coach (RSCへ平文トークン・シークレットを渡さない)
    const { data: lineBotConfigRow } = await supabase
        .from('line_bot_configs')
        .select('id, coach_id, bot_id, bot_name, gchat_webhook_id, channel_access_token, auth_mode, secret_updated_at, created_at')
        .eq('coach_id', id)
        .maybeSingle()

    const credSummaryMap = lineBotConfigRow?.id
        ? await getCoachLineCredentialsSummaryMap([lineBotConfigRow.id])
        : new Map()
    const credSummary = lineBotConfigRow?.id ? credSummaryMap.get(lineBotConfigRow.id) : undefined

    const sanitizedLineBotConfig = lineBotConfigRow
        ? sanitizeLineBotConfigForClient(lineBotConfigRow, {
              channel_id: credSummary?.channel_id ?? null,
              has_secret: credSummary?.has_secret ?? false,
          })
        : null

    // Fetch active Google Chat webhooks
    const { data: webhooks } = await supabase
        .from('google_chat_webhooks')
        .select('id, space_name, webhook_url')
        .eq('active', true)
        .order('space_name', { ascending: true })

    // Fetch coach contract logs
    const { data: coachContracts } = await supabase
        .from('coach_contracts')
        .select('*')
        .eq('coach_id', id)
        .order('agreed_at', { ascending: false })

    // Fetch coach onboarding config for Google Chat space URL & invite status
    const supabaseAdmin = createAdminClient()
    const [{ data: onboardingCfg }, { data: activityCfg }] = await Promise.all([
        supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', `coach_onboarding:${id}`)
            .maybeSingle(),
        supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', `${COACH_ACTIVITY_STATUS_PREFIX}${id}`)
            .maybeSingle(),
    ])

    const parsedOnboarding = parseOnboardingProgress(onboardingCfg?.value)
    const googleChatInvite = computeGoogleChatInviteState(parsedOnboarding)
    const onboardingGoogleChatSpaceUrl: string | null = googleChatInvite.spaceUrl
    const onboardingLineUrl: string | null = parsedOnboarding?.line_admin_invite_url || null
    const isManualOverride = Boolean(parsedOnboarding?.onboarding_manual_override_at)

    const currentOverrideCoachRank = normalizeOverrideCoachRank(coach.override_coach_rank)
    const currentRewardTerms = buildCoachContractRewardTerms(currentOverrideCoachRank)
    const latestMemoContract =
        (coachContracts || []).find((c: { contract_type?: string }) => c.contract_type === 'compensation_memorandum') ??
        null
    const agreedRewardRate = resolveAgreedContractRate(
        latestMemoContract,
        parsedOnboarding?.contract_rate_snapshots
    )
    const hasRateDiff = hasRewardRateDifference(currentOverrideCoachRank, agreedRewardRate)
    const agreedDateLabel = latestMemoContract?.agreed_at
        ? new Date(latestMemoContract.agreed_at).toLocaleString('ja-JP', {
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
          })
        : null

    const activityStatus = normalizeCoachActivityStatus(
        activityCfg?.value ?? coach.activity_status
    )

    const { data: explicitChatSpaceRow } = await supabaseAdmin
        .from('coach_google_chat_spaces')
        .select('space_name, space_display_name, is_enabled, updated_at')
        .eq('coach_id', id)
        .maybeSingle()

    return (
        <div className="space-y-8">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <Button variant="ghost" size="icon" asChild>
                        <Link href="/admin/coaches">
                            <ChevronLeft className="h-4 w-4" />
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-2xl font-bold">コーチ詳細</h1>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <AdminChangeCoachEmailDialog
                        coachId={coach.id}
                        coachName={coach.full_name || ''}
                        currentEmail={coach.email || ''}
                    />
                    <CoachOnboardingGuideDialog defaultCoachName={coach.full_name || ''} />
                    <Button variant="outline" asChild>
                        <Link href={`/admin/coaches/${id}/edit`}>
                            編集
                        </Link>
                    </Button>
                </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 border rounded-lg bg-white shadow-sm">
                <div className="flex items-center gap-6">
                    <Avatar className="h-20 w-20">
                        <AvatarImage src={coach.avatar_url} />
                        <AvatarFallback><User className="h-10 w-10" /></AvatarFallback>
                    </Avatar>
                    <div className="space-y-1">
                        <h2 className="text-2xl font-bold">{coach.full_name}</h2>
                        <div className="flex items-center text-gray-500 gap-2 flex-wrap">
                            <Mail className="h-4 w-4 shrink-0" />
                            <span className="font-mono">{coach.email}</span>
                            <AdminChangeCoachEmailDialog
                                coachId={coach.id}
                                coachName={coach.full_name || ''}
                                currentEmail={coach.email || ''}
                                triggerVariant="ghost"
                                triggerSize="sm"
                                showLabel={true}
                            />
                        </div>
                        {coach.role === 'admin' && (
                            <div className="mt-2">
                                <Badge className="bg-purple-100 text-purple-700 border-purple-200 hover:bg-purple-100">
                                    管理者 (Master)
                                </Badge>
                            </div>
                        )}
                        {coach.username && (
                            <div className="text-sm text-gray-400">@{coach.username}</div>
                        )}
                    </div>
                </div>
                <div className="flex items-center gap-2 sm:flex-col sm:items-end shrink-0">
                    <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
                        稼働状況
                    </span>
                    <CoachActivityStatusSelect
                        coachId={coach.id}
                        coachName={coach.full_name || '名称未設定'}
                        value={activityStatus}
                    />
                </div>
            </div>

            <CoachContactToolsCard
                coachId={coach.id}
                googleChatEmail={coach.google_chat_email}
                googleChatSpaceUrl={onboardingGoogleChatSpaceUrl}
                googleChatInvite={googleChatInvite}
                loginEmail={coach.email}
                lineAdminInviteUrl={onboardingLineUrl || coach.line_admin_invite_url}
                coachName={coach.full_name || ''}
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-emerald-200 bg-emerald-50/30">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-800">
                            Google Chat 本人表示送信（info@swim-partners.com）送信先 Space
                        </span>
                        {!explicitChatSpaceRow?.space_name ? (
                            <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200 text-xs">
                                未設定（送信拒否）
                            </Badge>
                        ) : explicitChatSpaceRow.is_enabled !== false ? (
                            <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-xs">
                                設定済（有効）
                            </Badge>
                        ) : (
                            <Badge variant="outline" className="bg-slate-100 text-slate-600 text-xs">
                                一時停止
                            </Badge>
                        )}
                    </div>
                    <div className="text-xs text-slate-600">
                        {explicitChatSpaceRow?.space_name ? (
                            <span>
                                明示設定: <code className="font-mono font-semibold bg-white px-1.5 py-0.5 rounded border">{explicitChatSpaceRow.space_name}</code>
                                {explicitChatSpaceRow.space_display_name ? `（${explicitChatSpaceRow.space_display_name}）` : ''}
                            </span>
                        ) : (
                            <span>
                                Webhook URL や表示名自動一致は使用されません。本人表示送信を有効にするには spaces/&#123;space&#125; を明示登録してください。
                            </span>
                        )}
                    </div>
                </div>
                <Button variant="outline" size="sm" asChild className="shrink-0 border-emerald-300 text-emerald-800 bg-white hover:bg-emerald-50">
                    <Link href="/admin/google-chat-user-send">
                        Space設定・接続確認を開く
                    </Link>
                </Button>
            </div>

            <CoachContractCard
                contracts={coachContracts || []}
                onboardingCompletedAt={coach.onboarding_completed_at}
                coachId={coach.id}
                googleChatJoined={googleChatInvite.isJoined}
                isManualOverride={isManualOverride}
                currentOverrideCoachRank={currentOverrideCoachRank}
                fallbackRateSnapshots={parsedOnboarding?.contract_rate_snapshots ?? null}
            />

            <div className="grid gap-6 md:grid-cols-2">
                <Card>
                    <CardHeader>
                        <CardTitle>振込先口座情報</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <CoachBankInfoForm coachId={coach.id} />
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>税務設定</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <CoachTaxSettingsForm coachId={coach.id} />
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <CardTitle>報酬設定</CardTitle>
                            <Button variant="outline" size="sm" asChild className="h-7 text-xs whitespace-nowrap shrink-0">
                                <Link href={`/admin/coaches/${coach.id}/edit`}>
                                    報酬率を変更
                                </Link>
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-medium text-slate-600">設定中の報酬率</span>
                                <Badge
                                    variant="outline"
                                    className={
                                        currentRewardTerms.mode === 'fixed'
                                            ? 'bg-blue-50 text-blue-700 border-blue-200 font-bold text-xs'
                                            : 'bg-white text-slate-700 border-slate-300 font-semibold text-xs'
                                    }
                                    data-testid="admin-detail-current-rate"
                                >
                                    {currentRewardTerms.shortRateLabel}
                                </Badge>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2">
                                <div className="min-w-0">
                                    <span className="text-xs font-medium text-slate-600">契約同意時の報酬率</span>
                                    {agreedDateLabel && (
                                        <span className="ml-1.5 text-[11px] text-slate-400">
                                            ({agreedDateLabel})
                                        </span>
                                    )}
                                </div>
                                {latestMemoContract ? (
                                    <Badge
                                        variant="outline"
                                        className={
                                            agreedRewardRate.mode === 'fixed'
                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 font-bold text-xs'
                                                : 'bg-white text-slate-600 border-slate-200 font-medium text-xs'
                                        }
                                        data-testid="admin-detail-agreed-rate"
                                    >
                                        {agreedRewardRate.label}
                                    </Badge>
                                ) : (
                                    <span className="text-xs text-slate-400">未同意</span>
                                )}
                            </div>
                            {hasRateDiff && (
                                <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 leading-relaxed">
                                    契約同意時の率（{agreedRewardRate.label}）から現在設定（{currentRewardTerms.shortRateLabel}）へ変更されています。
                                </div>
                            )}
                        </div>
                        <div className="border-t pt-4">
                            <CoachRewardSettingsForm
                                coachId={coach.id}
                                initialDistantRewardFee={coach.distant_reward_fee || 4000}
                            />
                        </div>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <CardTitle>LINE設定</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <CoachLineSettingsForm
                            coachId={coach.id}
                            initialLineFriendUrl={coach.line_friend_url || ''}
                            initialBotConfig={sanitizedLineBotConfig}
                            chatWebhooks={webhooks || []}
                        />
                    </CardContent>
                </Card>
            </div>

            <CoachAvailabilitySettings
                coachId={coach.id}
                initialAvailabilities={availabilities || []}
                baseArea={coach.base_area || null}
            />

            <AssignedStudentsTable
                coachId={coach.id}
                students={students || []}
            />
        </div >
    )
}
