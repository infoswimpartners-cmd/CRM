'use client'

import * as React from 'react'
import {
    format,
    startOfMonth,
    endOfMonth,
    startOfWeek,
    endOfWeek,
    eachDayOfInterval,
    isSameMonth,
    isSameDay,
    addMonths,
    subMonths
} from 'date-fns'
import { ja } from 'date-fns/locale'
import { ChevronLeft, ChevronRight, MapPin, Clock, Plus, CalendarPlus, Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { createClient } from '@/lib/supabase/client'
import { AddScheduleDialog } from './AddScheduleDialog'
import { EditScheduleDialog } from './EditScheduleDialog'
import { CalendarSyncDialog } from './CalendarSyncDialog'
import { formatStudentNames } from '@/lib/utils'
import { downloadSingleEventIcs } from '@/lib/ical'


import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"

export interface Schedule {
    id: string
    title: string
    start_time: string
    end_time: string
    location?: string
    notes?: string
    status?: string
    students?: { 
        full_name: string, 
        second_student_name?: string | null,
        is_default_distant_option?: boolean,
        default_transport_option_fee?: number,
        membership_types?: { id: string, name: string, is_package: boolean } | null
    } | null // Joined data structure
    coach_id: string
    profiles?: { full_name: string, avatar_url: string } // Joined Coach data
    student_id?: string
    billing_status?: string
    is_overage?: boolean
    lesson_master?: { id: string, name: string, is_trial: boolean } | null
}

export interface InitialScheduleProfile {
    id: string
    full_name?: string | null
    avatar_url?: string | null
    role?: string | null
    is_google_linked?: boolean
    google_refresh_token?: string | null
}

interface ScheduleCalendarProps {
    adminView?: boolean
    initialProfile?: InitialScheduleProfile | null
    initialSchedules?: Schedule[]
    initialMonthKey?: string
}

const getStatusColor = (schedule: Schedule) => {
    // 体験レッスン (SchoolHub ゴールド/アンバー)
    const isTrial = schedule.lesson_master?.is_trial === true
    if (isTrial) {
        return 'bg-amber-500' // ゴールド/アンバー
    }

    // 単発レッスン (枠外超過、または会員プラン名に「単発」が含まれる、またはパッケージプラン: SchoolHub ペリウィンクル)
    const isSinglePlan = schedule.students?.membership_types?.name?.includes('単発') || 
                         schedule.students?.membership_types?.is_package === true
    const isSingle = schedule.is_overage === true || isSinglePlan

    if (isSingle) {
        return 'bg-indigo-500' // ペリウィンクル/インディゴ
    }

    // 定期レッスン (それ以外: SchoolHub スカイブルー)
    return 'bg-sky-600' // スカイブルー
}

const getStatusBorder = (schedule: Schedule) => {
    const isTrial = schedule.lesson_master?.is_trial === true
    if (isTrial) {
        return 'border-l-4 border-l-amber-400 bg-amber-50/20'
    }

    const isSinglePlan = schedule.students?.membership_types?.name?.includes('単発') || 
                         schedule.students?.membership_types?.is_package === true
    const isSingle = schedule.is_overage === true || isSinglePlan

    if (isSingle) {
        return 'border-l-4 border-l-indigo-400 bg-indigo-50/20'
    }

    return 'border-l-4 border-l-sky-500 bg-sky-50/15'
}


/** Googleカレンダーのイベント事前入力URLを生成（APIキー不要） */
function buildGoogleCalendarUrl(schedule: Schedule) {
    const fmt = (iso: string) =>
        iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '').replace('Z', 'Z')
    // タイトルを「〇〇様@レッスン実施場所　担当；〇〇コーチ」形式で生成
    const studentName = (schedule as any).students?.full_name as string | undefined
    const coachName = (schedule as any).profiles?.full_name as string | undefined
    let title = studentName ? `${studentName}様` : schedule.title
    if (schedule.location) title += `@${schedule.location}`
    if (coachName) title += `　担当；${coachName}コーチ`

    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: title,
        dates: `${fmt(schedule.start_time)}/${fmt(schedule.end_time)}`,
    })
    if (schedule.location) params.set('location', schedule.location)
    if (schedule.notes) params.set('details', schedule.notes)
    return `https://calendar.google.com/calendar/render?${params.toString()}`
}

export function ScheduleCalendar({
    adminView = false,
    initialProfile,
    initialSchedules,
    initialMonthKey,
}: ScheduleCalendarProps) {
    const [currentMonth, setCurrentMonth] = React.useState(() => new Date())
    const initialMonthRef = React.useRef(currentMonth)
    const [refreshKey, setRefreshKey] = React.useState(0)
    const [selectedDate, setSelectedDate] = React.useState<Date>(() => new Date())
    const [schedules, setSchedules] = React.useState<Schedule[]>(() => initialSchedules ?? [])
    const [loading, setLoading] = React.useState(false)

    // Admin Filter State
    const [selectedCoachFilter, setSelectedCoachFilter] = React.useState<string>('all')
    const [coaches, setCoaches] = React.useState<{ id: string, full_name: string, role?: string }[]>([])
    const [isGoogleLinked, setIsGoogleLinked] = React.useState(
        Boolean(initialProfile?.is_google_linked ?? initialProfile?.google_refresh_token)
    )
    const [currentUserProfile, setCurrentUserProfile] = React.useState<any>(initialProfile ?? null)
    const userIdRef = React.useRef<string | undefined>(initialProfile?.id)

    // View Mode State
    const [viewMode, setViewMode] = React.useState<'calendar' | 'list'>('calendar')
    const [listSchedules, setListSchedules] = React.useState<Schedule[]>([])

    // Edit Dialog State
    const [selectedSchedule, setSelectedSchedule] = React.useState<Schedule | null>(null)
    const [isEditOpen, setIsEditOpen] = React.useState(false)

    const handleScheduleClick = (schedule: Schedule) => {
        setSelectedSchedule(schedule)
        setIsEditOpen(true)
    }

    // Fetch Current User Profile & Link Status
    React.useEffect(() => {
        // サーバー側から初期プロフィールが渡されている場合は初回クライアントフェッチをスキップ
        if (initialProfile) return

        const fetchProfile = async () => {
            const supabase = createClient()
            const { data: { user } } = await supabase.auth.getUser()
            if (user) {
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', user.id)
                    .single()
                
                if (profile) {
                    userIdRef.current = profile.id
                    setCurrentUserProfile(profile)
                    setIsGoogleLinked(!!profile.google_refresh_token)
                }
            }
        }
        fetchProfile()
    }, [initialProfile])

    // Fetch Coaches (Admin Only)
    React.useEffect(() => {
        if (!adminView) return
        const fetchCoaches = async () => {
            const supabase = createClient()
            const { data } = await supabase
                .from('profiles')
                .select('id, full_name, role')
                .in('role', ['coach', 'admin'])
                .order('full_name', { ascending: true })
            if (data) setCoaches(data as any)
        }
        fetchCoaches()
    }, [adminView])

    // Fetch schedules for the displayed month (Calendar Mode)
    React.useEffect(() => {
        if (viewMode !== 'calendar') return

        // サーバー側から当月の初期スケジュールが渡されている場合、初回マウント時のフェッチをスキップ
        const isInitialMountWithServerData =
            initialSchedules !== undefined &&
            refreshKey === 0 &&
            selectedCoachFilter === 'all' &&
            currentMonth === initialMonthRef.current &&
            (!initialMonthKey || format(currentMonth, 'yyyy-MM') === initialMonthKey)

        if (isInitialMountWithServerData) return

        const fetchSchedules = async () => {
            setLoading(true)
            const supabase = createClient()
            let userId = userIdRef.current
            if (!userId) {
                const { data: { user } } = await supabase.auth.getUser()
                if (!user) {
                    setLoading(false)
                    return
                }
                userId = user.id
                userIdRef.current = user.id
            }

            const start = startOfWeek(startOfMonth(currentMonth)).toISOString()
            const end = endOfWeek(endOfMonth(currentMonth)).toISOString()

            let query = supabase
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
                .gte('start_time', start)
                .lte('start_time', end)
                .not('student_id', 'is', null) // 空き枠はカレンダーに表示しない

            // Apply Filters
            if (adminView) {
                // Admin Mode
                if (selectedCoachFilter !== 'all') {
                    query = query.eq('coach_id', selectedCoachFilter)
                }
            } else {
                // Coach Mode (Restrict to self)
                query = query.eq('coach_id', userId)
            }

            const { data } = await query

            if (data) {
                setSchedules(data as any)
            }
            setLoading(false)
        }
        fetchSchedules()
    }, [currentMonth, viewMode, adminView, selectedCoachFilter, refreshKey, initialSchedules, initialMonthKey])

    // Fetch ALL upcoming schedules (List Mode)
    React.useEffect(() => {
        if (viewMode !== 'list') return

        const fetchListSchedules = async () => {
            setLoading(true)
            const supabase = createClient()
            let userId = userIdRef.current
            if (!userId) {
                const { data: { user } } = await supabase.auth.getUser()
                if (!user) {
                    setLoading(false)
                    return
                }
                userId = user.id
                userIdRef.current = user.id
            }

            const now = new Date().toISOString()

            let query = supabase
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
                .gte('start_time', now)
                .not('student_id', 'is', null) // 空き枠はリストに表示しない
                .order('start_time', { ascending: true })
                .limit(50)

            // Apply Filters
            if (adminView) {
                // Admin Mode
                if (selectedCoachFilter !== 'all') {
                    query = query.eq('coach_id', selectedCoachFilter)
                }
            } else {
                // Coach Mode (Restrict to self)
                query = query.eq('coach_id', userId)
            }

            const { data } = await query

            if (data) {
                setListSchedules(data as any)
            }
            setLoading(false)
        }
        fetchListSchedules()
    }, [viewMode, adminView, selectedCoachFilter, refreshKey])

    const nextMonth = () => setCurrentMonth(addMonths(currentMonth, 1))
    const prevMonth = () => setCurrentMonth(subMonths(currentMonth, 1))

    // Generate calendar grid
    const days = eachDayOfInterval({
        start: startOfWeek(startOfMonth(currentMonth), { weekStartsOn: 0 }), // Sunday start
        end: endOfWeek(endOfMonth(currentMonth), { weekStartsOn: 0 })
    })

    const selectedDaySchedules = schedules.filter(s => isSameDay(new Date(s.start_time), selectedDate))
        .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())

    // 現在の月の登録レッスン本数（open以外＝生徒あり）を集計
    const monthLessonsCount = React.useMemo(() => {
        return schedules.filter(s =>
            isSameMonth(new Date(s.start_time), currentMonth) &&
            !!s.student_id
        ).length
    }, [schedules, currentMonth])

    // Add Dialog State
    const [isAddOpen, setIsAddOpen] = React.useState(false)
    const [addDialogDate, setAddDialogDate] = React.useState<Date | undefined>(new Date())

    const handleDateDoubleClick = (date: Date) => {
        setAddDialogDate(date)
        setIsAddOpen(true)
    }

    // Success handler for Add / Edit Dialog (refresh data)
    const handleSuccess = () => {
        setIsAddOpen(false)
        // 追加・更新・削除後は初期SSRデータであっても必ず最新スケジュールを再取得する
        setRefreshKey(prev => prev + 1)
    }

    const ScheduleCard = ({ schedule }: { schedule: Schedule }) => (
        <Card
            key={schedule.id}
            className={cn(
                "cursor-pointer hover:shadow-md transition-shadow",
                getStatusBorder(schedule)
            )}
            onClick={() => handleScheduleClick(schedule)}
        >
            <CardContent className="p-4 flex gap-4">
                <div className="flex flex-col items-center justify-center min-w-[60px] border-r pr-4">
                    <span className="text-sm font-bold text-gray-900">
                        {viewMode === 'list' ? (
                            <>
                                <span className="text-xs text-gray-500">{format(new Date(schedule.start_time), 'M/d')}</span>
                                <span className="text-lg text-blue-600">{format(new Date(schedule.start_time), 'E', { locale: ja })}</span>
                            </>
                        ) : (
                            <>
                                <span className="text-sm font-bold text-gray-900">{format(new Date(schedule.start_time), 'HH:mm')}</span>
                                <span className="text-xs text-gray-500">{format(new Date(schedule.end_time), 'HH:mm')}</span>
                            </>
                        )}
                    </span>
                    {viewMode === 'list' && (
                        <span className="text-xs text-gray-500 mt-1">
                            {format(new Date(schedule.start_time), 'HH:mm')}
                        </span>
                    )}
                </div>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                        <h4 className="font-bold truncate">{schedule.title}</h4>
                    </div>
                    <div className="space-y-1.5 text-sm text-gray-600">
                        {schedule.location && (
                            <div className="flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5" />
                                {schedule.location}
                            </div>
                        )}
                        {(schedule as any).students?.full_name && (
                            <div className="flex items-center gap-1.5 text-blue-600">
                                <div className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                                {formatStudentNames((schedule as any).students)}
                            </div>
                        )}
                        {/* 遠方オプションバッジ */}
                        {(schedule as any).students?.is_default_distant_option && (
                            <div className="flex items-center gap-1 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md w-fit">
                                <MapPin className="w-3 h-3 text-amber-600" />
                                <span>遠方オプション適用 ({((schedule as any).students?.default_transport_option_fee ? `+¥${(schedule as any).students.default_transport_option_fee.toLocaleString()}` : '+¥3,000')})</span>
                            </div>
                        )}
                        {/* Admin View: Show Coach Name */}
                        {adminView && (schedule as any).profiles?.full_name && (
                            <div className="flex items-center gap-1.5 text-xs text-orange-600 bg-orange-50 px-1.5 py-0.5 rounded w-fit mt-1">
                                <span className="font-bold">担当:</span> {(schedule as any).profiles.full_name}
                            </div>
                        )}
                    </div>
                </div>
                {/* カレンダーアプリに追加ボタン（Google / Apple・Outlook等） */}
                <div className="flex flex-col sm:flex-row items-center gap-1">
                    <a
                        href={buildGoogleCalendarUrl(schedule)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title="Googleカレンダーに追加"
                        className="p-1.5 rounded-md text-gray-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                    >
                        <CalendarPlus className="w-4 h-4" />
                    </a>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation()
                            const studentName = (schedule as any).students?.full_name as string | undefined
                            const coachName = (schedule as any).profiles?.full_name as string | undefined
                            let summary = studentName ? `${studentName}様` : schedule.title
                            if (schedule.location) summary += `@${schedule.location}`
                            if (coachName) summary += `　担当：${coachName}コーチ`
                            downloadSingleEventIcs({
                                id: schedule.id,
                                summary,
                                location: schedule.location || '',
                                description: schedule.notes || '',
                                startTime: schedule.start_time,
                                endTime: schedule.end_time,
                            })
                        }}
                        title="Appleカレンダー・Outlook等に追加 (.ics)"
                        className="p-1.5 rounded-md text-gray-400 hover:text-sky-700 hover:bg-sky-50 transition-colors"
                    >
                        <Download className="w-4 h-4" />
                    </button>
                </div>
            </CardContent>
        </Card>
    )

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 md:gap-4">
                {/* View Toggle */}
                <div className="flex bg-gray-100 p-1 rounded-xl w-full sm:w-auto">
                    <button
                        onClick={() => setViewMode('calendar')}
                        className={cn(
                            "flex-1 sm:flex-none px-4 py-1.5 text-xs md:text-sm font-bold rounded-lg transition-all",
                            viewMode === 'calendar' ? "bg-white shadow-sm text-blue-600" : "text-gray-500 hover:text-gray-900"
                        )}
                    >
                        カレンダー
                    </button>
                    <button
                        onClick={() => setViewMode('list')}
                        className={cn(
                            "flex-1 sm:flex-none px-4 py-1.5 text-xs md:text-sm font-bold rounded-lg transition-all",
                            viewMode === 'list' ? "bg-white shadow-sm text-blue-600" : "text-gray-500 hover:text-gray-900"
                        )}
                    >
                        リスト (今後)
                    </button>
                </div>

                {/* カレンダーアプリ連携ボタン（コーチ向け：Apple / Google / Outlook対応） */}
                {!adminView && (
                    <div className="flex flex-wrap items-center gap-2">
                        <CalendarSyncDialog isGoogleLinked={isGoogleLinked} />
                        {!isGoogleLinked && (
                            <Button
                                variant="outline"
                                className="h-10 sm:h-11 rounded-xl bg-gradient-to-r from-amber-50 to-orange-50 border-amber-200 text-amber-700 font-bold hover:from-amber-100 hover:to-orange-100 shadow-sm text-xs sm:text-sm"
                                asChild
                            >
                                <a href={`/api/google/auth?state=${encodeURIComponent('/coach/schedule')}`}>
                                    <CalendarPlus className="mr-1.5 h-4 w-4 shrink-0" />
                                    Google自動同期を有効にする
                                </a>
                            </Button>
                        )}
                    </div>
                )}

                <div className="flex items-center gap-2 w-full sm:w-auto">
                    {/* Admin: Coach Filter */}
                    {adminView && (
                        <div className="flex-1 sm:w-[180px]">
                            <Select value={selectedCoachFilter} onValueChange={setSelectedCoachFilter}>
                                <SelectTrigger className="h-10 rounded-xl">
                                    <SelectValue placeholder="コーチ絞り込み" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">全員を表示</SelectItem>
                                    {coaches.map(c => (
                                        <SelectItem key={c.id} value={c.id}>
                                            {c.full_name}{c.role === 'admin' ? '（管理者）' : ''}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                </div>
            </div>

            {viewMode === 'calendar' ? (
                <>
                    <div className="flex flex-col space-y-4">
                        {/* Header */}
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <h2 className="text-xl font-bold">
                                    {format(currentMonth, 'yyyy年 M月', { locale: ja })}
                                </h2>
                                <Badge variant="outline" className="bg-sky-50 text-sky-700 border-sky-200/80 font-bold px-3 py-1 rounded-full text-sm shadow-2xs">
                                    月間登録: {monthLessonsCount}本
                                </Badge>
                            </div>
                            {/* ... */}
                            <div className="flex items-center gap-1">
                                <Button variant="outline" size="icon" onClick={prevMonth}>
                                    <ChevronLeft className="h-4 w-4" />
                                </Button>
                                <Button variant="outline" size="icon" onClick={nextMonth}>
                                    <ChevronRight className="h-4 w-4" />
                                </Button>
                            </div>
                        </div>

                        {/* Calendar Grid */}
                        <div className="grid grid-cols-7 gap-px bg-gray-200 rounded-lg overflow-hidden border">
                            {['日', '月', '火', '水', '木', '金', '土'].map((day, i) => (
                                <div key={day} className={cn(
                                    "bg-gray-50 p-2 text-center text-xs font-semibold text-gray-500",
                                    i === 0 && "text-red-500",
                                    i === 6 && "text-blue-500"
                                )}>

                                    {day}
                                </div>
                            ))}
                            {days.map((day, dayIdx) => {
                                const isSelected = isSameDay(day, selectedDate)
                                const isCurrentMonth = isSameMonth(day, currentMonth)

                                return (
                                    <button
                                        key={day.toString()}
                                        onClick={() => setSelectedDate(day)}
                                        onDoubleClick={() => handleDateDoubleClick(day)}
                                        className={cn(
                                            "relative bg-white min-h-[50px] md:min-h-[60px] p-0.5 md:p-1 flex flex-col items-center justify-start hover:bg-gray-50 transition-colors",
                                            !isCurrentMonth && "bg-gray-50/50 text-gray-400",
                                            isSelected && "ring-2 ring-inset ring-sky-500 z-10"
                                        )}
                                    >
                                        <span className={cn(
                                            "text-xs md:text-sm w-6 h-6 md:w-7 md:h-7 flex items-center justify-center rounded-full",
                                            isSameDay(day, new Date()) && "bg-sky-600 text-white font-bold",
                                            !isSameDay(day, new Date()) && isSelected && "bg-sky-100 text-sky-700 font-bold"
                                        )}>
                                            {format(day, 'd')}
                                        </span>


                                        <div className="mt-0.5 md:mt-1 flex flex-wrap gap-0.5 justify-center">
                                            {/* Dots for events */}
                                            {schedules.filter(s => isSameDay(new Date(s.start_time), day)).map((s, i) => (
                                                <div key={s.id} className={cn(
                                                    "w-1 h-1 md:w-1.5 md:h-1.5 rounded-full",
                                                    getStatusColor(s)
                                                )} />
                                            ))}
                                        </div>
                                    </button>
                                )
                            })}
                        </div>
                    </div>


                    {/* Selected Date Details */}
                    <div className="space-y-4">
                        <h3 className="font-bold flex items-center gap-2 border-b pb-2">
                            {format(selectedDate, 'M月d日 (E)', { locale: ja })} の予定
                            <Badge variant="secondary">{selectedDaySchedules.length}件</Badge>
                        </h3>

                        <div className="space-y-3">
                            {selectedDaySchedules.length > 0 ? (
                                selectedDaySchedules.map(schedule => (
                                    <ScheduleCard key={schedule.id} schedule={schedule} />
                                ))
                            ) : (
                                <div className="text-center py-8 text-gray-500 bg-gray-50 rounded-lg border border-dashed">
                                    予定はありません
                                </div>
                            )}
                        </div>
                    </div>
                </>
            ) : (
                /* List View */
                <div className="space-y-4">
                    <h3 className="font-bold flex items-center gap-2 border-b pb-2">
                        今後の予定 (直近順)
                        <Badge variant="secondary">{listSchedules.length}件</Badge>
                    </h3>

                    <div className="space-y-3">
                        {listSchedules.length > 0 ? (
                            listSchedules.map(schedule => (
                                <ScheduleCard key={schedule.id} schedule={schedule} />
                            ))
                        ) : (
                            <div className="text-center py-12 text-gray-500 bg-gray-50 rounded-lg border border-dashed">
                                今後の予定はありません
                            </div>
                        )}
                    </div>
                </div>
            )}

            <AddScheduleDialog
                open={isAddOpen}
                onOpenChange={setIsAddOpen}
                onSuccess={handleSuccess}
                initialDate={addDialogDate}
            />

            <EditScheduleDialog
                schedule={selectedSchedule}
                open={isEditOpen}
                onOpenChange={setIsEditOpen}
                onSuccess={handleSuccess}
            />
        </div>
    )
}
