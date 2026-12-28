import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { AlertCircle, Clock, LogIn } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    buildCalendarEventIcsUrl,
    buildCoachBoardUrl,
    buildCoachCaseQuickUrl,
    createCoachBoardToken,
    resolveProposalAppUrl,
    verifyCoachBoardToken,
} from '@/lib/proposal-token'
import {
    getCoachPersonalLineLink,
    listCoachNotifications,
} from '@/lib/coach-notification-store'
import { getCoachLeadsData } from '@/lib/coach-leads'
import {
    buildCoachReportUrl,
    buildCoachStudentUrl,
    sanitizeCoachVisibleNotes,
} from '@/lib/quick-coach-links'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
    CoachPortalFreeBoardClient,
    type BoardAssignedLeadView,
    type BoardOpenLeadView,
    type CoachBoardTab,
} from '@/components/forms/CoachPortalFreeBoardClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
    title: 'マイ通知・担当案件ボード｜Swim Partners',
    robots: {
        index: false,
        follow: false,
    },
}

function formatJstRange(startIso: string, endIso: string | null): string {
    const start = new Date(startIso)
    if (isNaN(start.getTime())) return '-'
    const datePart = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        month: 'numeric',
        day: 'numeric',
        weekday: 'short',
    }).format(start)
    const startTime = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(start)
    if (!endIso) return `${datePart} ${startTime}`
    const end = new Date(endIso)
    if (isNaN(end.getTime())) return `${datePart} ${startTime}`
    const endTime = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(end)
    return `${datePart} ${startTime}〜${endTime}`
}

function formatGoogleCalUtc(iso: string): string | null {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return null
    const pad = (n: number) => String(n).padStart(2, '0')
    return (
        d.getUTCFullYear() +
        pad(d.getUTCMonth() + 1) +
        pad(d.getUTCDate()) +
        'T' +
        pad(d.getUTCHours()) +
        pad(d.getUTCMinutes()) +
        pad(d.getUTCSeconds()) +
        'Z'
    )
}

/**
 * コーチ専用・ログイン不要でブックマーク可能な通知履歴＆担当・募集案件ボード (/propose/board?t=...)
 */
export default async function CoachPortalFreeBoardPage({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
    const params = await searchParams
    const rawToken = typeof params.t === 'string' ? params.t.trim() : ''
    const rawTab = typeof params.tab === 'string' ? params.tab.trim() : ''

    const verified = rawToken
        ? verifyCoachBoardToken(rawToken)
        : ({ ok: false, reason: 'malformed' } as const)

    if (!verified.ok) {
        const isExpired = verified.reason === 'expired'
        return (
            <BoardShell>
                <Card className="overflow-hidden">
                    <CardHeader className="text-center space-y-3">
                        <div
                            className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${
                                isExpired
                                    ? 'bg-amber-100 text-amber-700'
                                    : 'bg-rose-100 text-rose-700'
                            }`}
                        >
                            {isExpired ? (
                                <Clock className="h-6 w-6 shrink-0" />
                            ) : (
                                <AlertCircle className="h-6 w-6 shrink-0" />
                            )}
                        </div>
                        <CardTitle className="text-lg">
                            {isExpired
                                ? 'ボードURLの有効期限が切れています'
                                : '無効なボードURLです'}
                        </CardTitle>
                        <CardDescription className="text-xs sm:text-sm leading-relaxed">
                            最新の通知内リンクから開くか、コーチ画面へ一度ログインして新しいボードURLを取得してください。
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
            </BoardShell>
        )
    }

    const coachId = verified.coachId
    const supabaseAdmin = createAdminClient()

    const [coachRes, leadsData, notifications, personalLine, icalRowRes] = await Promise.all([
        supabaseAdmin.from('profiles').select('id, full_name').eq('id', coachId).maybeSingle(),
        getCoachLeadsData(coachId),
        listCoachNotifications(coachId, 50).catch(() => []),
        getCoachPersonalLineLink(coachId).catch(() => null),
        supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', `coach_ical_token:${coachId}`)
            .maybeSingle(),
    ])

    const coach = coachRes.data
    if (!coach) {
        return (
            <BoardShell>
                <Card>
                    <CardHeader className="text-center">
                        <CardTitle className="text-lg">コーチ情報が見つかりません</CardTitle>
                    </CardHeader>
                </Card>
            </BoardShell>
        )
    }

    const initialTab: CoachBoardTab =
        rawTab === 'assigned' || rawTab === 'open' || rawTab === 'notifications'
            ? rawTab
            : 'notifications'

    const freshBoardToken = createCoachBoardToken({ coachId })
    const boardUrl = buildCoachBoardUrl({ coachId })
    const appUrl = resolveProposalAppUrl()

    const icalToken = icalRowRes.data?.value?.trim() || ''
    const initialIcalUrls = icalToken
        ? {
              httpsUrl: `${appUrl}/api/calendar/feed/${icalToken}.ics`,
              webcalUrl: `${appUrl}/api/calendar/feed/${icalToken}.ics`.replace(
                  /^https?:\/\//i,
                  'webcal://'
              ),
          }
        : null

    const enrichedNotifications = notifications.map((n) => ({
        ...n,
        resolvedQuickUrl:
            n.quickUrl ||
            (n.leadId
                ? buildCoachCaseQuickUrl({
                      leadId: n.leadId,
                      coachId,
                      nid: n.id,
                  })
                : null),
    }))

    const assignedLeadsView: BoardAssignedLeadView[] = leadsData.myAssignedLeads.map((lead) => ({
        id: lead.id,
        name: lead.name,
        fullNameKana: lead.full_name_kana,
        gender: lead.gender,
        ageLabel: lead.ageLabel,
        area: lead.area,
        isConsultationMode: lead.isConsultationMode,
        availableTimes: lead.available_times,
        confirmedDatetime: lead.confirmed_datetime,
        confirmedLocation: lead.confirmed_location || lead.lesson_location,
        isLocationProposal: lead.isLocationProposal,
        proposalNote: lead.proposalNote,
        skillLevel: lead.skill_level,
        concern: lead.concern,
        sanitizedNotes: sanitizeCoachVisibleNotes(lead.notes) || null,
        secondStudentName: lead.second_student_name,
        secondStudentGender: lead.second_student_gender,
        secondStudentAgeLabel: lead.second_student_ageLabel,
        paymentStatus: lead.paymentStatus,
        isAllReported: lead.isAllReported,
        quickCaseUrl: buildCoachCaseQuickUrl({
            leadId: lead.id,
            coachId,
            mode: 'view',
        }),
        quickFinalizeUrl: buildCoachCaseQuickUrl({
            leadId: lead.id,
            coachId,
            mode: 'finalize',
        }),
        quickConsultUrl: buildCoachCaseQuickUrl({
            leadId: lead.id,
            coachId,
            mode: 'consult',
        }),
        schedules: lead.schedules.map((sch) => {
            const startUtc = formatGoogleCalUtc(sch.start_time)
            const endUtc = formatGoogleCalUtc(
                sch.end_time ||
                    new Date(new Date(sch.start_time).getTime() + 60 * 60 * 1000).toISOString()
            )
            const reportUrl = buildCoachReportUrl(sch.id, coachId)
            const gcalQs =
                startUtc && endUtc
                    ? new URLSearchParams({
                          action: 'TEMPLATE',
                          text: `体験レッスン（${lead.name}様）`,
                          dates: `${startUtc}/${endUtc}`,
                          location: sch.location || lead.confirmed_location || '',
                          details: `生徒: ${lead.name} 様\n報告URL: ${reportUrl}`,
                      })
                    : null
            return {
                id: sch.id,
                rangeLabel: formatJstRange(sch.start_time, sch.end_time),
                billingStatus: sch.billing_status,
                isReported: sch.is_reported,
                attendanceType: sch.attendance_type,
                calendarIcsUrl: buildCalendarEventIcsUrl({
                    scheduleId: sch.id,
                    coachId,
                    method: 'PUBLISH',
                }),
                googleCalendarTemplateUrl: gcalQs
                    ? `https://calendar.google.com/calendar/render?${gcalQs.toString()}`
                    : null,
                reportUrl,
                studentUrl:
                    (sch.student_id || lead.studentId)
                        ? buildCoachStudentUrl(
                              sch.id,
                              coachId,
                              sch.student_id || lead.studentId,
                              'chart',
                              sch.start_time
                          )
                        : null,
            }
        }),
    }))

    const openLeadsView: BoardOpenLeadView[] = leadsData.openLeads.map((lead) => ({
        id: lead.id,
        displayName: lead.isNameHidden
            ? '匿名希望'
            : lead.isNameMasked
              ? `${lead.name} 氏`
              : `${lead.name} 様`,
        gender: lead.gender,
        ageLabel: lead.ageLabel,
        area: lead.area,
        lessonLocation: lead.lesson_location,
        candidateLocations: lead.candidateLocations,
        datetime1: lead.datetime1,
        datetime2: lead.datetime2,
        datetime3: lead.datetime3,
        availableTimes: lead.available_times,
        skillLevel: lead.skill_level,
        isNinetyMinutes: lead.isNinetyMinutes,
        isUndecidedSchedule: lead.isUndecidedSchedule,
        requiresConsultationApproval: lead.requiresConsultationApproval,
        hasSecondStudent: Boolean(lead.second_student_name),
        isAreaMatched: lead.isAreaMatched,
        matchReasons: lead.matchReasons,
        isFlexibleLocation: lead.flexibleLocation.isFlexible,
        activeProposalCount: lead.myActiveProposals.length,
        quickAssignUrl: buildCoachCaseQuickUrl({
            leadId: lead.id,
            coachId,
            mode: 'assign',
        }),
        quickConsultClaimUrl: buildCoachCaseQuickUrl({
            leadId: lead.id,
            coachId,
            mode: 'consult',
        }),
        quickProposeUrl: buildCoachCaseQuickUrl({
            leadId: lead.id,
            coachId,
            mode: 'propose',
        }),
    }))

    return (
        <BoardShell coachName={coach.full_name || 'コーチ'}>
            <CoachPortalFreeBoardClient
                boardToken={freshBoardToken}
                boardUrl={boardUrl}
                coachName={coach.full_name || 'コーチ'}
                initialTab={initialTab}
                initialNotifications={enrichedNotifications}
                assignedLeads={assignedLeadsView}
                openLeads={openLeadsView}
                matchingOpenCount={leadsData.matchingCount}
                initialPersonalLine={personalLine}
                initialIcalUrls={initialIcalUrls}
            />
        </BoardShell>
    )
}

function BoardShell({
    children,
    coachName,
}: {
    children: React.ReactNode
    coachName?: string
}) {
    return (
        <div className="min-h-screen bg-slate-50 py-6 md:py-8 px-4 sm:px-6">
            <div className="max-w-2xl mx-auto space-y-4">
                <div className="flex flex-col items-center text-center space-y-2">
                    <div className="relative h-10 w-48">
                        <Image
                            src="/logo_wide.png"
                            alt="Swim Partners"
                            fill
                            className="object-contain"
                            priority
                        />
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                        <h1 className="text-base sm:text-lg font-bold text-slate-900">
                            マイ通知・担当案件ボード
                        </h1>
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
                <div className="text-center text-xs pt-3 pb-4">
                    <Link href="/coach/leads" className="text-sky-700 hover:underline font-medium">
                        コーチポータル画面（フル機能・ログイン版）を開く
                    </Link>
                </div>
            </div>
        </div>
    )
}
