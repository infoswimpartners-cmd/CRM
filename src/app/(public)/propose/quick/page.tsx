import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { AlertCircle, Clock, LogIn } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    buildCalendarEventIcsUrl,
    buildCoachBoardUrl,
    createCoachCaseQuickToken,
    createCoachQuickProposeToken,
    verifyCoachCaseQuickToken,
    verifyCoachQuickProposeToken,
} from '@/lib/proposal-token'
import {
    listCoachNotifications,
    markCoachNotificationRead,
} from '@/lib/coach-notification-store'
import {
    listConsultationThreadCore,
    listPendingConsultationClaimsCore,
} from '@/lib/lead-assignment-core'
import {
    buildCoachReportUrl,
    buildCoachStudentUrl,
    computeAgeFromBirthDate,
    computeGradeLabelFromBirthDate,
    sanitizeCoachVisibleNotes,
} from '@/lib/quick-coach-links'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { isNinetyMinuteLead } from '@/lib/lead-datetime'
import {
    detectFlexibleLocationLead,
    isPlaceholderLocation,
    parseCandidateLocations,
} from '@/lib/lead-location-proposal'
import {
    LEAD_CONSULTATION_STATUS,
    detectScarceScheduleLead,
    groupProposalsForCustomer,
    isUndecidedScheduleLead,
    normalizeCoachGender,
    requiresConsultationAdminApproval,
} from '@/lib/lead-schedule-proposal'
import {
    QuickCoachCasePortalClient,
    type QuickCaseAssignedDetail,
    type QuickCaseCancelSummary,
    type QuickCaseInitialMode,
    type QuickCaseStateKind,
} from '@/components/forms/QuickCoachCasePortalClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
    title: '案件詳細・クイック回答｜Swim Partners',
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

function buildGoogleCalendarTemplateUrl(params: {
    title: string
    startTimeIso: string
    endTimeIso: string | null
    location: string | null
    details: string
}): string | null {
    const startUtc = formatGoogleCalUtc(params.startTimeIso)
    if (!startUtc) return null
    const fallbackEndIso =
        params.endTimeIso ||
        new Date(new Date(params.startTimeIso).getTime() + 60 * 60 * 1000).toISOString()
    const endUtc = formatGoogleCalUtc(fallbackEndIso)
    if (!endUtc) return null

    const qs = new URLSearchParams({
        action: 'TEMPLATE',
        text: params.title,
        dates: `${startUtc}/${endUtc}`,
        location: params.location || '',
        details: params.details,
    })
    return `https://calendar.google.com/calendar/render?${qs.toString()}`
}

/**
 * コーチ専用・ログイン不要クイック案件確認＆アサイン／日程相談／提案／キャンセルページ (/propose/quick?t=...)
 */
export default async function CoachQuickProposePage({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
    const params = await searchParams
    const rawToken = typeof params.t === 'string' ? params.t.trim() : ''
    const rawMode = typeof params.mode === 'string' ? params.mode.trim() : ''
    const rawNid = typeof params.nid === 'string' ? params.nid.trim() : ''

    const initialMode: QuickCaseInitialMode =
        rawMode === 'assign' ||
        rawMode === 'propose' ||
        rawMode === 'cancel' ||
        rawMode === 'consult' ||
        rawMode === 'finalize' ||
        rawMode === 'view'
            ? rawMode
            : 'view'

    let isValid = false
    let isExpired = false
    let leadId = ''
    let coachId = ''

    if (rawToken) {
        const verifiedCase = verifyCoachCaseQuickToken(rawToken)
        if (verifiedCase.ok) {
            isValid = true
            leadId = verifiedCase.leadId
            coachId = verifiedCase.coachId
        } else {
            const verifiedLegacy = verifyCoachQuickProposeToken(rawToken)
            if (verifiedLegacy.valid) {
                isValid = true
                leadId = verifiedLegacy.leadId
                coachId = verifiedLegacy.coachId
            } else {
                isExpired =
                    verifiedCase.reason === 'expired' || verifiedLegacy.reason === 'expired'
            }
        }
    }

    if (!isValid) {
        return (
            <CoachQuickShell>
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
                            {isExpired ? 'リンクの有効期限が切れています' : '無効なリンクです'}
                        </CardTitle>
                        <CardDescription className="text-xs sm:text-sm leading-relaxed">
                            最新の通知メッセージ内のリンクを開くか、コーチ管理画面へログインしてご確認ください。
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

    if (rawNid) {
        await markCoachNotificationRead(coachId, rawNid).catch(() => false)
    }

    const supabaseAdmin = createAdminClient()

    const [
        leadRes,
        coachRes,
        configsRes,
        facilitiesRes,
        coachLessonsRes,
        existingProposalsRes,
        allOpenProposalsRes,
        linkedSchedulesRes,
        notifications,
        consultationThread,
        pendingClaimsMap,
    ] = await Promise.all([
        supabaseAdmin.from('leads').select('*').eq('id', leadId).maybeSingle(),
        supabaseAdmin
            .from('profiles')
            .select('id, full_name, gender, google_refresh_token, line_friend_url')
            .eq('id', coachId)
            .maybeSingle(),
        supabaseAdmin
            .from('app_configs')
            .select('key, value')
            .in('key', ['lead_display_settings', `coach_locations:${coachId}`]),
        supabaseAdmin.from('facilities').select('id, name').order('name', { ascending: true }),
        supabaseAdmin
            .from('lessons')
            .select('location')
            .eq('coach_id', coachId)
            .not('location', 'is', null)
            .limit(200),
        supabaseAdmin
            .from('lead_schedule_proposals')
            .select(
                'id, formatted_datetime, location, status, expires_at, preset_tags, is_location_proposal'
            )
            .eq('lead_id', leadId)
            .eq('coach_id', coachId)
            .in('status', ['pending_admin', 'open'])
            .gt('expires_at', new Date().toISOString())
            .order('start_time', { ascending: true }),
        supabaseAdmin
            .from('lead_schedule_proposals')
            .select(
                'id, coach_id, coach_gender, start_time, end_time, duration_minutes, formatted_datetime, location, expires_at'
            )
            .eq('lead_id', leadId)
            .eq('status', 'open')
            .gt('expires_at', new Date().toISOString()),
        supabaseAdmin
            .from('lesson_schedules')
            .select(
                'id, title, start_time, end_time, location, billing_status, status, is_reported, attendance_type, student_id, notes'
            )
            .eq('coach_id', coachId)
            .ilike('notes', `%案件ID: ${leadId}%`)
            .order('start_time', { ascending: true }),
        listCoachNotifications(coachId, 50).catch(() => []),
        listConsultationThreadCore(leadId).catch(() => []),
        listPendingConsultationClaimsCore([leadId]).catch(
            () => ({} as Record<string, Array<{ coachId: string; coachName: string }>>)
        ),
    ])

    const lead = leadRes.data
    const coach = coachRes.data
    const boardUrl = buildCoachBoardUrl({ coachId })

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
                    <CardContent className="space-y-2">
                        <Button asChild className="w-full min-h-[44px]">
                            <a href={boardUrl}>マイ通知・担当ボード（ログイン不要）を開く</a>
                        </Button>
                    </CardContent>
                </Card>
            </CoachQuickShell>
        )
    }

    const leadNotifications = notifications.filter((n) => n.leadId === lead.id)
    const unreadLeadNotificationCount = leadNotifications.filter((n) => !n.readAt).length
    const targetNotif = rawNid ? notifications.find((n) => n.id === rawNid) : leadNotifications[0]
    const initialAcknowledged = targetNotif
        ? Boolean(targetNotif.readAt)
        : unreadLeadNotificationCount === 0

    const latestCancelNotif = leadNotifications.find(
        (n) => n.type === 'assignment_cancelled' || n.type === 'assignment_reassigned_away'
    )

    let cancelSummary: QuickCaseCancelSummary | null = null
    if (latestCancelNotif) {
        const d = latestCancelNotif.details || {}
        const cancelScheduleId =
            latestCancelNotif.scheduleId ||
            (typeof d.scheduleId === 'string' ? d.scheduleId : null)
        cancelSummary = {
            notificationId: latestCancelNotif.id,
            title: latestCancelNotif.title || 'アサイン解除（キャンセル）のお知らせ',
            reason:
                (typeof d.reason === 'string' && d.reason.trim()) ||
                latestCancelNotif.summary ||
                null,
            previousDatetime:
                (typeof d.previousDatetime === 'string' && d.previousDatetime) || null,
            previousLocation:
                (typeof d.previousLocation === 'string' && d.previousLocation) || null,
            isReassigned:
                latestCancelNotif.type === 'assignment_reassigned_away' ||
                Boolean(d.isReassigned),
            calendarRemoved: d.calendarRemoved !== false,
            cancelledAt: latestCancelNotif.createdAt,
            cancelIcsUrl: cancelScheduleId
                ? buildCalendarEventIcsUrl({
                      scheduleId: cancelScheduleId,
                      coachId,
                      method: 'CANCEL',
                  })
                : null,
        }
    }

    // ケース状態の判定（日程相談中 consultation_self と 体験確定 assigned_self を明確に区別）
    let caseState: QuickCaseStateKind = 'open'
    if (lead.status === 'キャンセル') {
        caseState = 'cancelled'
    } else if (lead.assigned_coach_id === coachId && lead.status === LEAD_CONSULTATION_STATUS) {
        caseState = 'consultation_self'
    } else if (lead.assigned_coach_id === coachId) {
        caseState = 'assigned_self'
    } else if (
        lead.assigned_coach_id ||
        lead.status === '体験確定' ||
        lead.status === LEAD_CONSULTATION_STATUS
    ) {
        caseState = 'assigned_other'
    }

    const isUndecided = isUndecidedScheduleLead(lead)
    const requiresConsultApproval = requiresConsultationAdminApproval(lead)
    const pendingClaims = pendingClaimsMap[lead.id] || []
    const hasPendingConsultationClaimByMe = pendingClaims.some((c) => c.coachId === coachId)

    // 表示設定（募集中時の個人情報マスク）をサーバー側で厳格適用
    const configMap = new Map<string, string | null>()
    for (const row of (configsRes.data || []) as Array<{ key: string; value: string | null }>) {
        configMap.set(row.key, row.value)
    }
    let displaySettings: Record<string, string> = {
        name: 'mask',
        age: 'show',
        gender: 'show',
        notes: 'show',
    }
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

    const ageVal = computeAgeFromBirthDate(lead.birth_date)
    const maskedAgeLabel =
        displaySettings.age === 'hide'
            ? null
            : ageVal === null
              ? null
              : displaySettings.age === 'mask'
                ? `${Math.floor(ageVal / 10) * 10}代`
                : `${ageVal}歳`

    const allFacilities = (facilitiesRes.data || []) as Array<{ id: string; name: string }>
    const facMap = new Map(allFacilities.map((f) => [f.id, f.name.trim()]))
    const coachFacilitySet = new Set<string>()
    try {
        const rawLoc = configMap.get(`coach_locations:${coachId}`)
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
    const activeTotalProposalCount = groupProposalsForCustomer(
        ((allOpenProposalsRes.data || []) as any[])
    ).length

    // 自己担当時（日程相談中 または 体験確定）のみ生氏名等を展開
    let assignedDetail: QuickCaseAssignedDetail | null = null
    if (caseState === 'assigned_self' || caseState === 'consultation_self') {
        const rawSchedules = ((linkedSchedulesRes.data || []) as Array<{
            id: string
            title: string | null
            start_time: string
            end_time: string | null
            location: string | null
            billing_status: string | null
            status?: string | null
            is_reported: boolean
            attendance_type: string | null
            student_id: string | null
            notes: string | null
        }>).filter((s) => s.status !== 'cancelled' && s.billing_status !== 'cancelled')

        let resolvedStudentId: string | null =
            rawSchedules.find((s) => Boolean(s.student_id))?.student_id || null

        if (!resolvedStudentId && (lead.line_user_id || lead.email || lead.phone)) {
            if (lead.line_user_id) {
                const { data: st } = await supabaseAdmin
                    .from('students')
                    .select('id')
                    .eq('line_user_id', lead.line_user_id)
                    .maybeSingle()
                if (st?.id) resolvedStudentId = st.id
            }
            if (!resolvedStudentId && lead.email) {
                const { data: st } = await supabaseAdmin
                    .from('students')
                    .select('id')
                    .ilike('contact_email', lead.email.trim())
                    .maybeSingle()
                if (st?.id) resolvedStudentId = st.id
            }
        }

        const proposalMatch = (lead.notes || '').match(/【コーチ提案会場】([^\n]+)/)
        const secondAge = computeAgeFromBirthDate(lead.second_student_birth_date)

        const schedules = rawSchedules.map((sch) => {
            const sid = sch.student_id || resolvedStudentId
            const reportUrl = buildCoachReportUrl(sch.id, coachId)
            const studentUrl = sid
                ? buildCoachStudentUrl(sch.id, coachId, sid, 'chart', sch.start_time)
                : null
            const calendarIcsUrl = buildCalendarEventIcsUrl({
                scheduleId: sch.id,
                coachId,
                method: 'PUBLISH',
            })
            const googleCalendarTemplateUrl = buildGoogleCalendarTemplateUrl({
                title: `体験レッスン（${lead.name || '生徒'}様）`,
                startTimeIso: sch.start_time,
                endTimeIso: sch.end_time,
                location: sch.location || lead.confirmed_location || lead.lesson_location || null,
                details: [
                    `生徒: ${lead.name || 'お客様'} 様`,
                    `会場: ${sch.location || lead.confirmed_location || lead.lesson_location || '未定'}`,
                    `レッスン報告(ログイン不要): ${reportUrl}`,
                    `マイ通知・担当ボード: ${boardUrl}`,
                ].join('\n'),
            })
            return {
                id: sch.id,
                title: sch.title,
                startTime: sch.start_time,
                endTime: sch.end_time,
                location: sch.location,
                billingStatus: sch.billing_status,
                isReported: Boolean(sch.is_reported),
                attendanceType: sch.attendance_type,
                calendarIcsUrl,
                googleCalendarTemplateUrl,
                reportUrl,
                studentUrl,
            }
        })

        const isAllReported =
            schedules.length > 0 && schedules.every((s) => s.isReported)

        assignedDetail = {
            studentFullName: lead.name || 'お客様',
            studentKana: lead.full_name_kana || null,
            gender: lead.gender || null,
            ageLabel: ageVal !== null ? `${ageVal}歳` : null,
            gradeLabel: computeGradeLabelFromBirthDate(lead.birth_date),
            area: lead.area || null,
            confirmedDatetime: lead.confirmed_datetime || null,
            confirmedLocation: lead.confirmed_location || lead.lesson_location || null,
            isLocationProposal: Boolean(proposalMatch),
            proposalNote: proposalMatch ? proposalMatch[1].trim() : null,
            skillLevel: lead.skill_level || null,
            concern: lead.concern || null,
            frequency: lead.frequency || null,
            availableTimes: lead.available_times || null,
            sanitizedNotes: sanitizeCoachVisibleNotes(lead.notes) || null,
            secondStudentName: lead.second_student_name || null,
            secondStudentGender: lead.second_student_gender || null,
            secondStudentAgeLabel: secondAge !== null ? `${secondAge}歳` : null,
            assignedAt: lead.assigned_at || null,
            studentId: resolvedStudentId,
            isAllReported,
            schedules,
        }
    }

    const activeCaseToken = createCoachCaseQuickToken({ leadId: lead.id, coachId })
    const activeProposalToken = createCoachQuickProposeToken(lead.id, coachId)

    return (
        <CoachQuickShell coachName={coach.full_name || 'コーチ'}>
            <QuickCoachCasePortalClient
                token={activeCaseToken}
                proposalToken={activeProposalToken}
                coachName={coach.full_name || 'コーチ'}
                coachGender={normalizeCoachGender((coach as { gender?: string | null }).gender)}
                coachHasLineFriendUrl={Boolean(coach.line_friend_url)}
                boardUrl={boardUrl}
                initialMode={initialMode}
                notificationId={rawNid || null}
                initialAcknowledged={initialAcknowledged}
                unreadLeadNotificationCount={unreadLeadNotificationCount}
                caseState={caseState}
                hasGoogleCalendarConnected={Boolean(coach.google_refresh_token)}
                isUndecidedSchedule={isUndecided}
                requiresConsultationApproval={requiresConsultApproval}
                hasPendingConsultationClaimByMe={hasPendingConsultationClaimByMe}
                initialConsultationThread={consultationThread}
                leadSummary={{
                    id: lead.id,
                    displayName,
                    gender: displaySettings.gender === 'hide' ? null : lead.gender || null,
                    ageLabel: maskedAgeLabel,
                    area: lead.area || null,
                    lessonLocation: lead.lesson_location || null,
                    datetime1: lead.datetime1 || null,
                    datetime2: lead.datetime2 || null,
                    datetime3: lead.datetime3 || null,
                    availableTimes: lead.available_times || null,
                    skillLevel: lead.skill_level || null,
                    concern: displaySettings.skill_level === 'hide' ? null : lead.concern || null,
                    notes:
                        displaySettings.notes === 'hide'
                            ? null
                            : sanitizeCoachVisibleNotes(lead.notes) || null,
                    isNinetyMinutes: isNinetyMinuteLead(lead.notes),
                    hasSecondStudent: Boolean(lead.second_student_name),
                    candidateLocations,
                    isFlexibleLocation: flexibleLocation.isFlexible,
                    scarceBadgeLabel: scarceSchedule.badgeLabel,
                    proposalMode: (lead.proposal_mode === 'open_broadcast' ? 'open_broadcast' : 'standard') as
                        | 'standard'
                        | 'open_broadcast',
                    proposalNotifyAfter: lead.proposal_notify_after || null,
                    proposalAutoSendThreshold: lead.proposal_auto_send_threshold || 3,
                    activeTotalProposalCount,
                }}
                assignedDetail={assignedDetail}
                cancelSummary={cancelSummary}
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
                            案件確認・クイック回答ポータル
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
                        コーチポータル画面（ログイン版）を開く
                    </Link>
                </div>
            </div>
        </div>
    )
}
