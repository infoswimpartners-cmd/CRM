import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { AlertCircle, BookOpen, Calendar, CheckCircle2, Clock, MessageCircle } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { verifyCustomerScheduleSelectToken } from '@/lib/proposal-token'
import {
    LEAD_CONSULTATION_STATUS,
    formatCustomerFirstDisplayName,
    groupProposalsForCustomer,
    normalizeCoachGender,
} from '@/lib/lead-schedule-proposal'
import {
    getProposalCoachCommentsCore,
    listConsultationThreadCore,
} from '@/lib/lead-assignment-core'
import { createCustomerLineLinkCode } from '@/lib/coach-notification-store'
import { buildLineCtaHref } from '@/lib/site/site-data'
import {
    CustomerScheduleSelectClient,
    type CustomerConsultationCoachSummary,
    type CustomerVisibleProposalSlotWithComment,
} from '@/components/forms/CustomerScheduleSelectClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
    title: '体験レッスン日程のご確認・ご相談｜Swim Partners',
    description: '体験レッスンの候補日程ご選択および担当コーチとの日程相談ページです。',
    robots: {
        index: false,
        follow: false,
    },
}

/**
 * お客様専用・体験レッスン日程選択＆日程相談ページ (/trial/select?t=...)
 * - ログイン不要（HMAC-SHA256 署名付きトークンで検証）
 * - status = '体験確定': 予約確定内容・担当コーチLINE・事前決済リンクを表示
 * - status = '日程相談中': 担当コーチ決定バナー＋担当コーチ公式LINE（案A）＋候補枠＋Web相談フォームを表示
 * - status = '新規' / '募集開始' 等: 候補枠（あれば）＋希望曜日・相談内容追記フォーム＋公式LINEワンタップ連携を表示
 */
export default async function CustomerScheduleSelectPage({
    searchParams,
}: {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
    const params = await searchParams
    const token = typeof params.t === 'string' ? params.t.trim() : ''
    const lineConsultHref = buildLineCtaHref({
        type: 'apply',
        pos: 'trial_schedule_select',
        page: '/trial/select',
    })

    const verified = token
        ? verifyCustomerScheduleSelectToken(token)
        : ({ valid: false, reason: 'invalid' } as const)

    if (!verified.valid) {
        const isExpired = verified.reason === 'expired'
        return (
            <PageShell>
                <section className="bg-white/94 border border-[#D6EAF2] rounded-2xl p-6 sm:p-8 text-center space-y-5">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E6F4F9] text-[#0E4D64]">
                        {isExpired ? (
                            <Clock className="h-6 w-6 shrink-0" aria-hidden="true" />
                        ) : (
                            <AlertCircle className="h-6 w-6 shrink-0" aria-hidden="true" />
                        )}
                    </div>
                    <div className="space-y-2">
                        <h1 className="text-lg sm:text-xl font-bold text-[#2D3748] tracking-tight">
                            {isExpired
                                ? 'リンクの有効期限が切れています'
                                : '日程選択リンクを確認できませんでした'}
                        </h1>
                        <p className="text-sm text-[#475569] leading-relaxed">
                            {isExpired
                                ? 'お手数をおかけいたしますが、公式LINEよりご希望の曜日・時間帯をお知らせください。改めて候補日程をご案内いたします。'
                                : 'URLが途中で切れている可能性がございます。公式LINEまたはメールに記載されたリンクから再度お開きください。'}
                        </p>
                    </div>
                    <div className="pt-1 flex flex-col gap-3">
                        <a
                            href={lineConsultHref}
                            target="_blank"
                            rel="nofollow noopener noreferrer"
                            className="w-full min-h-[48px] px-5 py-3 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                        >
                            <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>公式LINEで相談する</span>
                        </a>
                        <Link
                            href="/for-firsttime"
                            className="w-full min-h-[48px] px-5 py-3 rounded-full bg-white border border-[#0E4D64] text-[#0E4D64] hover:bg-[#E6F4F9] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                        >
                            <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>初めての方へガイドを見る</span>
                        </Link>
                    </div>
                </section>
            </PageShell>
        )
    }

    const supabaseAdmin = createAdminClient()
    const { data: lead } = await supabaseAdmin
        .from('leads')
        .select(
            'id, name, area, lesson_location, datetime1, available_times, line_user_id, status, assigned_coach_id, confirmed_datetime, confirmed_location, proposal_mode, proposal_status, proposal_round, proposal_admin_message, second_student_name'
        )
        .eq('id', verified.leadId)
        .maybeSingle()

    if (!lead) {
        return (
            <PageShell>
                <section className="bg-white/94 border border-[#D6EAF2] rounded-2xl p-6 sm:p-8 text-center space-y-5">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E6F4F9] text-[#0E4D64]">
                        <AlertCircle className="h-6 w-6 shrink-0" aria-hidden="true" />
                    </div>
                    <div className="space-y-2">
                        <h1 className="text-lg sm:text-xl font-bold text-[#2D3748]">
                            お申し込み情報が見つかりませんでした
                        </h1>
                        <p className="text-sm text-[#475569] leading-relaxed">
                            ご不明点がございましたら、公式LINEよりお気軽にお問い合わせください。
                        </p>
                    </div>
                    <a
                        href={lineConsultHref}
                        target="_blank"
                        rel="nofollow noopener noreferrer"
                        className="w-full min-h-[48px] px-5 py-3 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                        <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>公式LINEで相談する</span>
                    </a>
                </section>
            </PageShell>
        )
    }

    const customerDisplayName = formatCustomerFirstDisplayName(lead.name)
    const isConsultationMode = lead.status === LEAD_CONSULTATION_STATUS
    const isConfirmedReservation =
        lead.status === '体験確定' ||
        (Boolean(lead.assigned_coach_id) &&
            !isConsultationMode &&
            Boolean(lead.confirmed_datetime))

    // すでに日時本確定済みの場合は確定内容＋事前決済導線を表示
    if (isConfirmedReservation) {
        let coachName = '担当コーチ'
        let coachLineUrl: string | null = null
        let paymentLink: string | null = null

        if (lead.assigned_coach_id) {
            const { data: coachProfile } = await supabaseAdmin
                .from('profiles')
                .select('full_name, line_friend_url')
                .eq('id', lead.assigned_coach_id)
                .maybeSingle()
            if (coachProfile?.full_name) coachName = coachProfile.full_name
            if (coachProfile?.line_friend_url) coachLineUrl = coachProfile.line_friend_url
        }

        const { data: linkedSchedule } = await supabaseAdmin
            .from('lesson_schedules')
            .select('id, billing_status')
            .ilike('notes', `%案件ID: ${lead.id}%`)
            .order('start_time', { ascending: true })
            .limit(1)
            .maybeSingle()

        if (linkedSchedule?.id && linkedSchedule.billing_status !== 'paid') {
            paymentLink = `/pay/trial/${linkedSchedule.id}`
        }

        return (
            <PageShell>
                <section className="bg-white/94 border border-[#D6EAF2] rounded-2xl overflow-hidden">
                    <div className="bg-[#0E4D64] p-6 text-white text-center space-y-2">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-white/15 border border-white/25">
                            <CheckCircle2 className="h-7 w-7 text-white shrink-0" aria-hidden="true" />
                        </div>
                        <p className="text-[11px] font-bold tracking-widest uppercase text-[#A5D8E8]">
                            RESERVATION CONFIRMED
                        </p>
                        <h1 className="text-xl sm:text-2xl font-bold">
                            体験レッスンの日程が確定しています
                        </h1>
                        <p className="text-xs sm:text-sm text-[#E6F4F9] leading-relaxed">
                            {customerDisplayName} 様のご予約内容は以下の通りです。
                        </p>
                    </div>
                    <div className="p-6 sm:p-8 space-y-5">
                        <div className="rounded-xl bg-[#F4FAFC] border border-[#CBE6F0] p-4 space-y-3 text-sm">
                            <div className="space-y-0.5">
                                <span className="text-xs text-[#64748B] block">担当コーチ</span>
                                <span className="font-bold text-[#2D3748]">{coachName} コーチ</span>
                            </div>
                            <div className="space-y-0.5 border-t border-[#E2EFF4] pt-2.5">
                                <span className="text-xs text-[#64748B] block">確定日時</span>
                                <span className="font-bold text-[#0E4D64] tabular-nums">
                                    {lead.confirmed_datetime || '調整済み'}
                                </span>
                            </div>
                            <div className="space-y-0.5 border-t border-[#E2EFF4] pt-2.5">
                                <span className="text-xs text-[#64748B] block">会場</span>
                                <span className="font-bold text-[#2D3748] break-words">
                                    {lead.confirmed_location || '担当コーチよりご案内'}
                                </span>
                            </div>
                        </div>

                        <div className="flex flex-col gap-3">
                            {coachLineUrl && (
                                <a
                                    href={coachLineUrl}
                                    target="_blank"
                                    rel="nofollow noopener noreferrer"
                                    className="w-full min-h-[48px] px-5 py-3 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                                >
                                    <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span>担当コーチのLINEを追加する</span>
                                </a>
                            )}
                            {paymentLink && (
                                <Link
                                    href={paymentLink}
                                    className="w-full min-h-[48px] px-5 py-3 rounded-full bg-[#0E4D64] hover:bg-[#0B394F] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                                >
                                    <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
                                    <span>体験料の事前決済へ進む</span>
                                </Link>
                            )}
                            <Link
                                href="/for-firsttime"
                                className="w-full min-h-[48px] px-5 py-3 rounded-full bg-white border border-[#0E4D64] text-[#0E4D64] hover:bg-[#E6F4F9] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                            >
                                <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>初めての方へガイド（持ち物・注意事項）</span>
                            </Link>
                        </div>
                    </div>
                </section>
            </PageShell>
        )
    }

    // 有効な open 候補枠、担当コーチ情報（日程相談中時）、相談スレッド、提案コメント、未連携時LINEコードを並列取得
    // ※確定前の候補枠に関しては coach_id の full_name は一切取得せず gender のみを参照する
    const [
        proposalsRes,
        coachProfileRes,
        consultationThread,
        proposalCoachComments,
        officialLineLinkRes,
    ] = await Promise.all([
        supabaseAdmin
            .from('lead_schedule_proposals')
            .select(
                'id, coach_id, coach_gender, start_time, end_time, duration_minutes, formatted_datetime, location, is_location_proposal, location_proposal_note, split_individual, preset_tags, expires_at'
            )
            .eq('lead_id', lead.id)
            .eq('status', 'open')
            .gt('expires_at', new Date().toISOString())
            .order('start_time', { ascending: true }),
        isConsultationMode && lead.assigned_coach_id
            ? (async () => {
                  const fullRes = await supabaseAdmin
                      .from('profiles')
                      .select('id, full_name, line_friend_url, coach_title, coach_bio')
                      .eq('id', lead.assigned_coach_id)
                      .maybeSingle()
                  if (!fullRes.error) return fullRes
                  return supabaseAdmin
                      .from('profiles')
                      .select('id, full_name, line_friend_url')
                      .eq('id', lead.assigned_coach_id)
                      .maybeSingle()
              })()
            : Promise.resolve({ data: null, error: null }),
        listConsultationThreadCore(lead.id).catch(() => []),
        getProposalCoachCommentsCore(lead.id).catch(() => ({} as Record<string, string>)),
        !lead.line_user_id
            ? createCustomerLineLinkCode({
                  leadId: lead.id,
                  customerName: lead.name || null,
              }).catch(() => null)
            : Promise.resolve(null),
    ])

    const rawProposals = (proposalsRes.data || []) as Array<any>
    const coachByProposalId = new Map<string, string>()
    for (const p of rawProposals) {
        if (p?.id && p?.coach_id) {
            coachByProposalId.set(String(p.id), String(p.coach_id))
        }
    }

    // 性別が枠に未保存の場合のみ profiles から id, gender のみを取得（full_name は取得しない）
    const coachIdsNeedingGender = Array.from(
        new Set(rawProposals.filter((p) => !p.coach_gender).map((p) => p.coach_id).filter(Boolean))
    )
    const genderMap = new Map<string, string | null>()
    if (coachIdsNeedingGender.length > 0) {
        const { data: genderRows } = await supabaseAdmin
            .from('profiles')
            .select('id, gender')
            .in('id', coachIdsNeedingGender)
        for (const row of (genderRows || []) as Array<{ id: string; gender: string | null }>) {
            genderMap.set(row.id, row.gender)
        }
    }

    const groupedSlots = groupProposalsForCustomer(
        rawProposals.map((p) => ({
            ...p,
            coach_gender: normalizeCoachGender(p.coach_gender || genderMap.get(p.coach_id)),
        }))
    )
    const slots: CustomerVisibleProposalSlotWithComment[] = groupedSlots.map((slot) => {
        const slotCoachId = coachByProposalId.get(slot.proposalId) || ''
        const coachComment =
            proposalCoachComments[slot.proposalId] ||
            (slotCoachId ? proposalCoachComments[slotCoachId] : undefined) ||
            null
        return {
            ...slot,
            coachComment,
        }
    })

    let assignedCoach: CustomerConsultationCoachSummary | null = null
    if (isConsultationMode && coachProfileRes?.data) {
        const cp = coachProfileRes.data as {
            full_name?: string | null
            line_friend_url?: string | null
            coach_title?: string | null
            coach_bio?: string | null
        }
        assignedCoach = {
            name: cp.full_name || '担当',
            title: cp.coach_title || null,
            bio: cp.coach_bio || null,
            lineFriendUrl: cp.line_friend_url || null,
        }
    }

    return (
        <PageShell>
            <CustomerScheduleSelectClient
                token={token}
                customerDisplayName={customerDisplayName}
                requestedArea={lead.area || null}
                decidedLocation={lead.lesson_location || null}
                isOpenBroadcast={lead.proposal_mode === 'open_broadcast'}
                hasSecondStudent={Boolean(lead.second_student_name)}
                adminMessage={lead.proposal_admin_message || null}
                slots={slots}
                lineConsultHref={lineConsultHref}
                leadStatus={lead.status || null}
                isConsultationMode={isConsultationMode}
                assignedCoach={assignedCoach}
                currentAvailableTimes={lead.available_times || null}
                initialConsultationThread={consultationThread}
                officialLineDeepLinkUrl={officialLineLinkRes?.lineDeepLinkUrl || null}
            />
        </PageShell>
    )
}

function PageShell({ children }: { children: React.ReactNode }) {
    return (
        <main className="min-h-screen py-6 sm:py-10 px-4 sm:px-6 font-sans text-[#2D3748]">
            <div className="max-w-xl mx-auto space-y-6">
                <header className="flex flex-col items-center text-center space-y-2">
                    <div className="relative h-10 w-48 sm:h-11 sm:w-52">
                        <Image
                            src="/logo_wide.png"
                            alt="Swim Partners"
                            fill
                            className="object-contain"
                            priority
                        />
                    </div>
                    <p className="text-[11px] font-bold tracking-widest uppercase text-[#0E4D64]">
                        TRIAL SCHEDULE &amp; CONSULTATION
                    </p>
                </header>
                {children}
            </div>
        </main>
    )
}
