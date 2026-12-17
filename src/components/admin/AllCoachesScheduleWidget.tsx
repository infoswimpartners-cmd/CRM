import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Calendar as CalendarIcon, Clock, Plus, MapPin, Edit2 } from 'lucide-react'
import { format } from 'date-fns'
import { ja } from 'date-fns/locale'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import Link from 'next/link'
import { ScheduleDetailModal } from '@/components/dashboard/ScheduleDetailModal'
import { Button } from '@/components/ui/button'
import { EditScheduleDialog } from '@/components/dashboard/EditScheduleDialog'
import { cn } from '@/lib/utils'

export interface ScheduleItem {
    id: string
    title: string
    start_time: string
    end_time: string
    location?: string
    student_name?: string
    student_id?: string
    student?: {
        id?: string
        full_name: string
        second_student_name?: string | null
        is_default_distant_option?: boolean
        default_transport_option_fee?: number
    }
    students?: {
        id?: string
        full_name: string
        second_student_name?: string | null
        is_default_distant_option?: boolean
        default_transport_option_fee?: number
    }
    coach: {
        full_name: string
        avatar_url?: string | null
    }
    notes?: string
    status?: string
    coach_id?: string
    attendance_type?: string
}

interface AllCoachesScheduleWidgetProps {
    schedules: ScheduleItem[]
    title?: string
    hideCard?: boolean
    coachId?: string
    onCountChange?: (count: number) => void
}

interface RawScheduleRow {
    id: string
    title: string | null
    start_time: string
    end_time: string
    location?: string
    notes?: string
    status?: string
    coach_id?: string
    student_id?: string
    attendance_type?: string
    students?:
        | {
              id?: string
              full_name: string
              second_student_name?: string | null
              is_default_distant_option?: boolean
              default_transport_option_fee?: number
          }
        | Array<{
              id?: string
              full_name: string
              second_student_name?: string | null
              is_default_distant_option?: boolean
              default_transport_option_fee?: number
          }>
        | null
    profiles?:
        | {
              full_name: string
              avatar_url?: string | null
          }
        | Array<{
              full_name: string
              avatar_url?: string | null
          }>
        | null
}

function ScheduleCardWrapper({
    hideCard,
    children,
}: {
    hideCard: boolean
    children: React.ReactNode
}) {
    if (hideCard) return <div className="flex flex-col h-full">{children}</div>
    return (
        <Card className="bg-white rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-200 ring-1 ring-slate-200/50 flex flex-col overflow-hidden">
            {children}
        </Card>
    )
}

/** JST固定で月（M月）・日（d）・時刻（HH:mm）をフォーマットする */
function formatJstParts(isoString: string) {
    const d = new Date(isoString)
    if (isNaN(d.getTime())) {
        return { month: '-', day: '-', time: '--:--' }
    }
    const month = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        month: 'short',
    }).format(d)
    const day = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        day: 'numeric',
    }).format(d)
    const time = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(d)
    return { month, day, time }
}

export function AllCoachesScheduleWidget({
    schedules: initialSchedules,
    title = '全コーチの今後の予定',
    hideCard = false,
    coachId,
    onCountChange,
}: AllCoachesScheduleWidgetProps) {
    const [realtimeSchedules, setRealtimeSchedules] = useState<ScheduleItem[] | null>(null)
    const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null)
    const [selectedStudentName, setSelectedStudentName] = useState<string | null>(null)
    const [isModalOpen, setIsModalOpen] = useState(false)

    // Edit Dialog State
    const [selectedSchedule, setSelectedSchedule] = useState<ScheduleItem | null>(null)
    const [isEditOpen, setIsEditOpen] = useState(false)

    const supabase = createClient()
    const schedules = realtimeSchedules ?? initialSchedules

    // 件数変更コールバック通知
    useEffect(() => {
        if (onCountChange) {
            onCountChange(coachId ? Math.min(schedules.length, 5) : schedules.length)
        }
    }, [schedules.length, coachId, onCountChange])

    const fetchSchedules = useCallback(async () => {
        let query = supabase
            .from('lesson_schedules')
            .select(`
                *,
                students (
                    id,
                    full_name,
                    second_student_name,
                    is_default_distant_option,
                    default_transport_option_fee
                ),
                profiles ( full_name, avatar_url )
            `)
            .gte('start_time', new Date().toISOString())
            .order('start_time', { ascending: true })

        if (coachId) {
            query = query
                .eq('coach_id', coachId)
                .not('student_id', 'is', null)
                .limit(5)
        } else {
            query = query.limit(20)
        }

        const { data, error } = await query

        if (error) {
            console.error('Error fetching schedules:', error)
            return
        }

        if (data) {
            const rows = data as RawScheduleRow[]
            const formatted: ScheduleItem[] = rows.map((s) => {
                const profile = Array.isArray(s.profiles) ? s.profiles[0] : s.profiles
                const student = Array.isArray(s.students) ? s.students[0] : s.students
                const displayStudentName = student?.second_student_name
                    ? s.attendance_type === 'student2'
                        ? student.second_student_name
                        : s.attendance_type === 'student1'
                        ? student.full_name
                        : `${student.full_name} & ${student.second_student_name}`
                    : student?.full_name

                return {
                    id: s.id,
                    title: s.title || 'レッスン',
                    start_time: s.start_time,
                    end_time: s.end_time,
                    location: s.location,
                    notes: s.notes,
                    status: s.status,
                    coach_id: s.coach_id,
                    attendance_type: s.attendance_type,
                    coach: profile || { full_name: '不明' },
                    student_name: displayStudentName,
                    student_id: student?.id || s.student_id,
                    student: student || undefined,
                    students: student || undefined,
                }
            })
            setRealtimeSchedules(formatted)
        }
    }, [supabase, coachId])

    useEffect(() => {
        // 管理者ビュー（coachId未指定）のみ既存どおり初回クライアントフェッチを維持。
        // コーチ個人ビュー（coachId指定）はサーバー側の初期データを信頼し、Realtime更新時のみ再取得する。
        if (!coachId) {
            const timerId = window.setTimeout(() => {
                void fetchSchedules()
            }, 0)
            const channel = supabase
                .channel('public:lesson_schedules')
                .on(
                    'postgres_changes',
                    {
                        event: '*',
                        schema: 'public',
                        table: 'lesson_schedules',
                    },
                    () => {
                        void fetchSchedules()
                    }
                )
                .subscribe((status) => {
                    if (status === 'SUBSCRIBED') {
                        console.log('Successfully subscribed to lesson_schedules changes')
                    }
                })

            return () => {
                window.clearTimeout(timerId)
                supabase.removeChannel(channel)
            }
        }

        const channel = supabase
            .channel(`public:lesson_schedules:${coachId}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'lesson_schedules',
                    filter: `coach_id=eq.${coachId}`,
                },
                () => {
                    void fetchSchedules()
                }
            )
            .subscribe((status) => {
                if (status === 'SUBSCRIBED') {
                    console.log('Successfully subscribed to lesson_schedules changes')
                }
            })

        return () => {
            supabase.removeChannel(channel)
        }
    }, [supabase, coachId, fetchSchedules])

    const handleStudentClick = (studentId: string, studentName: string) => {
        setSelectedStudentId(studentId)
        setSelectedStudentName(studentName)
        setIsModalOpen(true)
    }

    const handleEditClick = (schedule: ScheduleItem) => {
        setSelectedSchedule({
            ...schedule,
            student_id: schedule.student_id,
            student: schedule.student || schedule.students,
        })
        setIsEditOpen(true)
    }

    return (
        <>
            <ScheduleCardWrapper hideCard={hideCard}>
                {!hideCard && (
                    <CardHeader className="pb-3 border-b border-slate-100 px-6">
                        <div className="flex items-center justify-between gap-2">
                            <CardTitle className="flex items-center gap-2 text-slate-900 text-lg whitespace-nowrap min-w-0">
                                <CalendarIcon className="h-5 w-5 text-indigo-600 shrink-0" />
                                <span className="truncate">{title}</span>
                            </CardTitle>
                            <Button variant="outline" size="sm" className="h-8 gap-1 text-indigo-600 border-indigo-200 hover:bg-indigo-50 text-xs shrink-0" asChild>
                                <Link href="/coach/schedule">
                                    <Plus className="h-4 w-4" />
                                    追加
                                </Link>
                            </Button>
                        </div>
                    </CardHeader>
                )}
                <CardContent className={`flex flex-col ${hideCard ? 'p-0' : 'p-6'}`}>
                    {schedules.length > 0 ? (
                        <div className="space-y-3">
                            {schedules.slice(0, 5).map((schedule) => {
                                const startParts = formatJstParts(schedule.start_time)
                                const endParts = schedule.end_time ? formatJstParts(schedule.end_time) : null

                                return (
                                    <div
                                        key={schedule.id}
                                        className="group relative flex items-center gap-3 p-3 rounded-2xl bg-white hover:bg-slate-50 border border-slate-100 hover:border-blue-200 transition-all duration-300"
                                    >
                                        {/* Date Column */}
                                        <div className="flex flex-col items-center justify-center w-12 h-12 rounded-xl bg-slate-50 border border-slate-100 group-hover:bg-blue-50 group-hover:border-blue-100 transition-colors shrink-0">
                                            <span className="text-[11px] font-black text-blue-600 tracking-tight">
                                                {coachId ? startParts.month : format(new Date(schedule.start_time), 'MMM', { locale: ja })}
                                            </span>
                                            <span className="text-base font-black text-slate-900 leading-none mt-0.5 tabular-nums">
                                                {coachId ? startParts.day : format(new Date(schedule.start_time), 'd')}
                                            </span>
                                        </div>

                                        {/* Info Column */}
                                        <div className="flex-1 min-w-0 py-0.5 space-y-1">
                                            {coachId ? (
                                                <div className="flex items-center gap-1.5 text-slate-500">
                                                    <Clock className="w-3.5 h-3.5 text-blue-500 shrink-0" aria-hidden="true" />
                                                    <span className="text-xs font-bold tabular-nums text-slate-700">
                                                        {startParts.time}
                                                        {endParts ? `〜${endParts.time}` : ''}
                                                    </span>
                                                </div>
                                            ) : (
                                                <div className="flex items-center gap-2 mb-1">
                                                    <div className="flex items-center gap-1 min-w-0 shrink">
                                                        <Avatar className="h-4 w-4 ring-1 ring-slate-100 shrink-0">
                                                            <AvatarImage src={schedule.coach.avatar_url || undefined} />
                                                            <AvatarFallback className="text-[10px] bg-slate-50 text-slate-400 font-black">
                                                                {schedule.coach.full_name[0]}
                                                            </AvatarFallback>
                                                        </Avatar>
                                                        <span className="text-[11px] text-slate-500 font-bold truncate tracking-tight">
                                                            {schedule.coach.full_name}
                                                        </span>
                                                    </div>
                                                    <div className="h-1 w-1 bg-slate-200 rounded-full shrink-0" />
                                                    <div className="flex items-center gap-1 shrink-0 text-slate-400">
                                                        <Clock className="w-3 h-3" aria-hidden="true" />
                                                        <span className="text-[11px] font-bold tabular-nums">
                                                            {format(new Date(schedule.start_time), 'HH:mm')}
                                                        </span>
                                                    </div>
                                                </div>
                                            )}

                                            <h4 className="font-black text-slate-800 text-sm leading-tight text-left line-clamp-1">
                                                {schedule.student_id ? (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            handleStudentClick(
                                                                schedule.student_id!,
                                                                schedule.student_name || '生徒'
                                                            )
                                                        }
                                                        className="hover:text-blue-600 transition-colors text-left truncate max-w-full cursor-pointer focus-visible:outline-none focus-visible:underline"
                                                    >
                                                        {schedule.student_name}
                                                    </button>
                                                ) : (
                                                    <span className="truncate">{schedule.student_name || schedule.title}</span>
                                                )}
                                            </h4>

                                            {schedule.location && (
                                                <p className="text-xs font-medium text-slate-500 truncate flex items-center gap-1">
                                                    <MapPin className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                                                    <span className="truncate">{schedule.location}</span>
                                                </p>
                                            )}
                                        </div>

                                        {/* Edit Button: 常時視認可能 & 44px以上 */}
                                        <div className="shrink-0">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                aria-label={`${schedule.student_name || schedule.title}の予定を編集`}
                                                className={cn(
                                                    'min-h-[44px] min-w-[44px] text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors rounded-xl cursor-pointer',
                                                    !coachId && 'text-slate-400'
                                                )}
                                                onClick={() => handleEditClick(schedule)}
                                            >
                                                <Edit2 className="h-4 w-4" aria-hidden="true" />
                                            </Button>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    ) : (
                        <div className="flex-1 flex flex-col items-center justify-center text-sm text-slate-400 py-10 gap-3">
                            <div className="w-12 h-12 bg-slate-50 rounded-full flex items-center justify-center">
                                <CalendarIcon className="h-6 w-6 text-slate-200" aria-hidden="true" />
                            </div>
                            <p className="font-medium">今後の予定はありません</p>
                        </div>
                    )}
                </CardContent>
            </ScheduleCardWrapper>

            <ScheduleDetailModal
                studentId={selectedStudentId}
                studentName={selectedStudentName || ''}
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
            />

            <EditScheduleDialog
                schedule={selectedSchedule}
                open={isEditOpen}
                onOpenChange={setIsEditOpen}
                onSuccess={coachId ? fetchSchedules : undefined}
            />
        </>
    )
}
