import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { AlertCircle, CheckCircle2, Clock, LogIn } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { verifyCoachQuickProposeToken } from '@/lib/proposal-token'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { isNinetyMinuteLead } from '@/lib/lead-datetime'
import {
    detectFlexibleLocationLead,
    isPlaceholderLocation,
    parseCandidateLocations,
} from '@/lib/lead-location-proposal'
import { detectScarceScheduleLead } from '@/lib/lead-schedule-proposal'
import { QuickScheduleProposalForm } from '@/components/forms/QuickScheduleProposalForm'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
    title: '体験レッスン別日程の提案｜Swim Partners',
    robots: {
        index: false,
        follow: false,
    },
}

function maskNameSimple(name: string | null | undefined): string {
    const t = (name || '').trim()
    if (!t) return '-'
    return `${t[0]}*`
}

function calculateAgeSimple(birthDateString: string | null | undefined): number | null {
    if (!birthDateString) return null
    const d = new Date(birthDateString)
    if (isNaN(d.getTime())) return null
    const today = new Date()
    let age = today.getFullYear() - d.getFullYear()
    const m = today.getMonth() - d.getMonth()
    if (m < 0 || (m === 0 && today.getDate() < d.getDate())) age--
    return age
}

/**
 * コーチ専用・ログイン不要クイック日程提案ページ (/propose/quick?t=...)
 * - HMAC-SHA256 署名付きトークンでコーチ本人・対象案件を検証
 * - lead_display_settings のマスク方針に準拠して個人情報漏洩を防止
 */
export default async function CoachQuickProposePage({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
    const params = await searchParams
    const token = typeof params.t === 'string' ? params.t.trim() : ''
    const verified = token
        ? verifyCoachQuickProposeToken(token)
        : ({ valid: false, reason: 'invalid' } as const)

    if (!verified.valid) {
        const isExpired = verified.reason === 'expired'
        return (
            <CoachQuickShell>
                <Card className="overflow-hidden">
                    <CardHeader className="text-center space-y-3">
                        <div
                            className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${
                                isExpired ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'
                            }`}
                        >
                            {isExpired ? (
                                <Clock className="h-6 w-6 shrink-0" />
                            ) : (
                                <AlertCircle className="h-6 w-6 shrink-0" />
                            )}
                        </div>
                        <CardTitle className="text-lg">
                            {isExpired ? '提案リンクの有効期限が切れています' : '無効な提案リンクです'}
                        </CardTitle>
                        <CardDescription className="text-xs sm:text-sm leading-relaxed">
                            お手数ですが、コーチ管理画面へログインして案件一覧からご提案ください。
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button asChild className="w-full min-h-[44px] text-xs sm:text-sm">
                            <Link href="/login?redirectTo=%2Fcoach%2Fleads">
                                <LogIn className="mr-2 h-4 w-4 shrink-0" />
                                コーチ画面へログインする
                            </Link>
                        </Button>
                    </CardContent>
                </Card>
            </CoachQuickShell>
        )
    }

    const supabaseAdmin = createAdminClient()

    const [leadRes, coachRes, configsRes, facilitiesRes, coachLessonsRes, existingProposalsRes] =
        await Promise.all([
            supabaseAdmin.from('leads').select('*').eq('id', verified.leadId).maybeSingle(),
            supabaseAdmin
                .from('profiles')
                .select('id, full_name, google_refresh_token')
                .eq('id', verified.coachId)
                .maybeSingle(),
            supabaseAdmin
                .from('app_configs')
                .select('key, value')
                .in('key', ['lead_display_settings', `coach_locations:${verified.coachId}`]),
            supabaseAdmin.from('facilities').select('id, name').order('name', { ascending: true }),
            supabaseAdmin
                .from('lessons')
                .select('location')
                .eq('coach_id', verified.coachId)
                .not('location', 'is', null)
                .limit(200),
            supabaseAdmin
                .from('lead_schedule_proposals')
                .select(
                    'id, formatted_datetime, location, status, expires_at, preset_tags, is_location_proposal'
                )
                .eq('lead_id', verified.leadId)
                .eq('coach_id', verified.coachId)
                .in('status', ['pending_admin', 'open'])
                .gt('expires_at', new Date().toISOString())
                .order('start_time', { ascending: true }),
        ])

    const lead = leadRes.data
    const coach = coachRes.data

    if (!lead || !coach) {
        return (
            <CoachQuickShell>
                <Card className="overflow-hidden">
                    <CardHeader className="text-center space-y-2">
                        <CardTitle className="text-lg">対象案件が見つかりませんでした</CardTitle>
                        <CardDescription className="text-xs sm:text-sm">
                            案件が削除されたか、リンクが正しくありません。
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button asChild className="w-full min-h-[44px]">
                            <Link href="/coach/leads">案件一覧を開く</Link>
                        </Button>
                    </CardContent>
                </Card>
            </CoachQuickShell>
        )
    }

    // すでに別コーチ含め確定済みの場合
    if (lead.assigned_coach_id || lead.status === '体験確定') {
        const isSelfWinner = lead.assigned_coach_id === verified.coachId
        return (
            <CoachQuickShell>
                <Card className="overflow-hidden">
                    <CardHeader className="text-center space-y-3">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                            <CheckCircle2 className="h-7 w-7 shrink-0" />
                        </div>
                        <CardTitle className="text-lg">
                            {isSelfWinner
                                ? 'あなたの担当で日程が確定しています'
                                : 'この案件は募集が終了しました'}
                        </CardTitle>
                        <CardDescription className="text-xs sm:text-sm leading-relaxed">
                            {isSelfWinner
                                ? `確定日時：${lead.confirmed_datetime || '-'} ／ 会場：${lead.confirmed_location || '-'}`
                                : '他日程にて担当コーチが確定いたしました。ご確認ありがとうございました。'}
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button asChild className="w-full min-h-[44px]">
                            <Link href="/coach/leads">コーチ案件管理へ進む</Link>
                        </Button>
                    </CardContent>
                </Card>
            </CoachQuickShell>
        )
    }

    // 表示設定（個人情報マスク）をサーバー側で厳格適用
    const configMap = new Map<string, string | null>()
    for (const row of (configsRes.data || []) as Array<{ key: string; value: string | null }>) {
        configMap.set(row.key, row.value)
    }
    let displaySettings: Record<string, string> = { name: 'mask', age: 'show', gender: 'show' }
    try {
        const rawSettings = configMap.get('lead_display_settings')
        if (rawSettings) displaySettings = { ...displaySettings, ...JSON.parse(rawSettings) }
    } catch {
        // デフォルト維持
    }

    const nameMode = displaySettings.name || 'mask'
    const displayName =
        nameMode === 'hide'
            ? '匿名希望'
            : nameMode === 'mask'
              ? `${maskNameSimple(lead.name)} 氏`
              : `${lead.name || 'お客様'} 様`

    const ageVal = calculateAgeSimple(lead.birth_date)
    const ageLabel =
        displaySettings.age === 'hide'
            ? null
            : ageVal === null
              ? null
              : displaySettings.age === 'mask'
                ? `${Math.floor(ageVal / 10) * 10}代`
                : `${ageVal}歳`

    // コーチの実績・対応可能プール一覧を解決
    const allFacilities = (facilitiesRes.data || []) as Array<{ id: string; name: string }>
    const facMap = new Map(allFacilities.map((f) => [f.id, f.name.trim()]))
    const coachFacilitySet = new Set<string>()
    try {
        const rawLoc = configMap.get(`coach_locations:${verified.coachId}`)
        if (rawLoc) {
            const parsed = JSON.parse(rawLoc)
            for (const fid of Array.isArray(parsed.facilityIds) ? parsed.facilityIds : []) {
                const name = facMap.get(fid)
                if (name) coachFacilitySet.add(name)
            }
            for (const cl of Array.isArray(parsed.customLocations) ? parsed.customLocations : []) {
                if (typeof cl === 'string' && cl.trim()) coachFacilitySet.add(cl.trim())
            }
        }
    } catch {
        // 無視
    }
    for (const l of (coachLessonsRes.data || []) as Array<{ location: string | null }>) {
        const loc = (l.location || '').trim()
        if (loc && loc !== 'キャンセル' && loc !== '未定') {
            coachFacilitySet.add(loc)
        }
    }

    const candidateLocations = parseCandidateLocations(lead.lesson_location).filter(
        (loc) => !isPlaceholderLocation(loc)
    )
    const flexibleLocation = detectFlexibleLocationLead(lead)
    const scarceSchedule = detectScarceScheduleLead(lead)

    return (
        <CoachQuickShell coachName={coach.full_name || 'コーチ'}>
            <QuickScheduleProposalForm
                token={token}
                coachName={coach.full_name || 'コーチ'}
                hasGoogleCalendarConnected={Boolean(coach.google_refresh_token)}
                leadSummary={{
                    id: lead.id,
                    displayName,
                    gender: displaySettings.gender === 'hide' ? null : lead.gender || null,
                    ageLabel,
                    area: lead.area || null,
                    lessonLocation: lead.lesson_location || null,
                    datetime1: lead.datetime1 || null,
                    datetime2: lead.datetime2 || null,
                    datetime3: lead.datetime3 || null,
                    availableTimes: lead.available_times || null,
                    skillLevel: lead.skill_level || null,
                    notes: displaySettings.notes === 'hide' ? null : lead.notes || null,
                    isNinetyMinutes: isNinetyMinuteLead(lead.notes),
                    hasSecondStudent: Boolean(lead.second_student_name),
                    candidateLocations,
                    isFlexibleLocation: flexibleLocation.isFlexible,
                    scarceBadgeLabel: scarceSchedule.badgeLabel,
                }}
                coachFacilities={Array.from(coachFacilitySet)}
                allFacilities={allFacilities}
                existingProposals={(existingProposalsRes.data || []) as any[]}
            />
        </CoachQuickShell>
    )
}

function CoachQuickShell({
    children,
    coachName,
}: {
    children: React.ReactNode
    coachName?: string
}) {
    return (
        <div className="min-h-screen bg-slate-50 py-6 md:py-10 px-4 sm:px-6">
            <div className="max-w-xl mx-auto space-y-5">
                <div className="flex flex-col items-center text-center space-y-2">
                    <div className="relative h-11 w-52">
                        <Image
                            src="/logo_wide.png"
                            alt="Swim Partners"
                            fill
                            className="object-contain"
                            priority
                        />
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                        <p className="text-sm font-bold text-slate-800">
                            体験レッスン 別日程の提案フォーム
                        </p>
                        <Badge
                            variant="secondary"
                            className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px]"
                        >
                            ログイン不要
                        </Badge>
                    </div>
                    {coachName && (
                        <p className="text-xs text-slate-500">担当コーチ：{coachName} 様</p>
                    )}
                </div>
                {children}
                <div className="text-center text-xs pt-2">
                    <Link href="/coach/leads" className="text-sky-700 hover:underline font-medium">
                        コーチ案件一覧画面（ログイン）を開く
                    </Link>
                </div>
            </div>
        </div>
    )
}
