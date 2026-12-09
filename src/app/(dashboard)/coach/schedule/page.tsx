import { createClient } from '@/lib/supabase/server'
import { getCachedProfile } from '@/lib/auth-cache'
import { redirect } from 'next/navigation'
import { startOfMonth, endOfMonth, startOfWeek, endOfWeek } from 'date-fns'
import { ScheduleCalendar, type Schedule, type InitialScheduleProfile } from '@/components/dashboard/ScheduleCalendar'
import { CoachCalendarNoticeBanner } from '@/components/coach/CoachCalendarNoticeBanner'

export default async function CoachSchedulePage() {
    // 認証ユーザーとプロフィールをリクエスト内キャッシュ経由で取得
    const { user, profile } = await getCachedProfile()

    if (!user) {
        redirect('/login')
    }

    const supabase = await createClient()

    // 日本時間 (JST) 基準で当月キーとカレンダー表示範囲（前後週＋タイムゾーン境界バッファ）を算出
    const nowJst = new Date(Date.now() + 9 * 60 * 60 * 1000)
    const year = nowJst.getUTCFullYear()
    const month = nowJst.getUTCMonth()
    const initialMonthKey = `${year}-${String(month + 1).padStart(2, '0')}`
    const monthBaseDate = new Date(Date.UTC(year, month, 15))
    const rangeStart = startOfWeek(startOfMonth(monthBaseDate), { weekStartsOn: 0 })
    rangeStart.setUTCDate(rangeStart.getUTCDate() - 1)
    const rangeEnd = endOfWeek(endOfMonth(monthBaseDate), { weekStartsOn: 0 })
    rangeEnd.setUTCDate(rangeEnd.getUTCDate() + 1)

    // 当月（前後週含む）のスケジュールをサーバー側で初期取得し、初回クライアントフェッチを削減
    const { data: initialSchedules } = await supabase
        .from('lesson_schedules')
        .select(`
            *,
            students (
                full_name,
                second_student_name,
                is_default_distant_option,
                default_transport_option_fee,
                membership_types!students_membership_type_id_fkey (
                    id,
                    name,
                    is_package
                )
            ),
            profiles ( full_name, avatar_url ),
            lesson_master:lesson_masters (
                id,
                name,
                is_trial
            )
        `)
        .gte('start_time', rangeStart.toISOString())
        .lte('start_time', rangeEnd.toISOString())
        .not('student_id', 'is', null) // 空き枠はカレンダーに表示しない
        .eq('coach_id', user.id)

    // リフレッシュトークン本体はクライアントへ渡さず、連携有無フラグのみ渡す
    const initialProfile: InitialScheduleProfile | null = profile
        ? {
            id: profile.id,
            full_name: profile.full_name,
            avatar_url: profile.avatar_url,
            role: profile.role,
            is_google_linked: Boolean(profile.google_refresh_token),
        }
        : {
            id: user.id,
            is_google_linked: false,
        }

    return (
        <div className="space-y-4 sm:space-y-6 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
                <div className="min-w-0">
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">スケジュール</h1>
                    <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">今後のレッスンの確認・追加</p>
                </div>
            </div>

            <CoachCalendarNoticeBanner />

            <ScheduleCalendar
                initialProfile={initialProfile}
                initialSchedules={(initialSchedules as unknown as Schedule[]) || []}
                initialMonthKey={initialMonthKey}
            />
        </div>
    )
}
