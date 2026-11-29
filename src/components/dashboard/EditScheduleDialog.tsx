'use client'
// Force reload: 2026-05-09T10:20:00

import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogFooter
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { CalendarIcon, Loader2, Trash2, ExternalLink as ExternalLinkIcon, MapPin, Download } from 'lucide-react'
import { downloadSingleEventIcs } from '@/lib/ical'
import { format } from 'date-fns'
import { ja } from 'date-fns/locale'
import { cn } from '@/lib/utils'
import { Calendar } from '@/components/ui/calendar'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'

import { approveSchedule, getStudentsForCoach } from '@/actions/schedule'
import { LocationSelect } from '@/components/forms/LocationSelect'

interface Schedule {
    id: string
    title: string
    start_time: string
    end_time: string
    location?: string
    notes?: string
    status?: string
    student?: { full_name: string, second_student_name?: string | null }
    student_id?: string
    coach_id?: string
    attendance_type?: string
}

interface EditScheduleDialogProps {
    schedule: Schedule | null
    open: boolean
    onOpenChange: (open: boolean) => void
    onSuccess?: () => void
}

interface Student {
    id: string
    full_name: string
    second_student_name?: string | null
    is_default_distant_option?: boolean
    default_transport_option_fee?: number
}

export function EditScheduleDialog({ schedule, open, onOpenChange, onSuccess }: EditScheduleDialogProps) {
    const [loading, setLoading] = useState(false)
    const [isDeleting, setIsDeleting] = useState(false)
    const [showDeleteAlert, setShowDeleteAlert] = useState(false)
    const [students, setStudents] = useState<Student[]>([])
    const [isGoogleLinked, setIsGoogleLinked] = useState(false)
    const router = useRouter()

    // Admin & Coach State
    const [isAdmin, setIsAdmin] = useState(false)
    const [coaches, setCoaches] = useState<{ id: string, full_name: string | null }[]>([])
    const [selectedCoachId, setSelectedCoachId] = useState<string>('')
    const [currentUser, setCurrentUser] = useState<any>(null)


    // Form State
    const [studentId, setStudentId] = useState<string>('none')
    const [date, setDate] = useState<Date | undefined>(new Date())
    const [startTime, setStartTime] = useState('10:00')
    const [endTime, setEndTime] = useState('11:00')
    const [location, setLocation] = useState('')
    const [notes, setNotes] = useState('')
    const [title, setTitle] = useState('')
    const [duration, setDuration] = useState(60)
    const [attendanceType, setAttendanceType] = useState('both')

    // Initial Data Fetch (User Role, Coaches)
    useEffect(() => {
        if (!open) return
        const init = async () => {
            const supabase = createClient()
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) return

            setCurrentUser(user)

            // Initial selected coach depends on schedule if exists
            // But we will handle that in the schedule-loading effect.
            // Here we just check role.

            // Check Role
            const { data: profile } = await supabase
                .from('profiles')
                .select('role, google_refresh_token')
                .eq('id', user.id)
                .single()

            if (profile?.role === 'admin') {
                setIsAdmin(true)
                // Fetch All Coaches
                const { data: allCoaches } = await supabase
                    .from('profiles')
                    .select('id, full_name')

                if (allCoaches) setCoaches(allCoaches)

                if (profile?.google_refresh_token) {
                    setIsGoogleLinked(true)
                }
            }
        }
        init()
    }, [open])

    // Load Schedule Data
    useEffect(() => {
        if (open && schedule) {
            const start = new Date(schedule.start_time)
            const end = new Date(schedule.end_time)

            setDate(start)
            setStartTime(format(start, 'HH:mm'))
            setEndTime(format(end, 'HH:mm'))
            setDuration(Math.round((end.getTime() - start.getTime()) / 60000))
            setTitle(schedule.title)
            setLocation(schedule.location || '')
            setNotes(schedule.notes || '')
            setStudentId(schedule.student_id || 'none')
            setAttendanceType((schedule as any).attendance_type || 'both')

            // Set initial selected coach from schedule. 
            // Note: schedule object needs to contain coach_id. The interface defined above doesn't have it explicitly yet?
            // Actually supabase query usually returns all columns or we need to check how it passed.
            // Let's assume it might not be in the passed prop.
            // If not passed, we might default to self, but better safe.
            // Wait, standard `schedule` prop interface in this file:
            /*
            interface Schedule {
                id: string
                title: string
                start_time: string
                end_time: string
                location?: string
                notes?: string
                student?: { full_name: string }
                student_id?: string
            }
            */
            // It is missing coach_id. We should update Interface or fetch it? 
            // Fetching single schedule detail is safer if prop is incomplete.
            // However, let's update the interface right now as well (I will do this via multiple replacements or just cast it)
            // For now let's assume `(schedule as any).coach_id`.
            if ((schedule as any).coach_id) {
                setSelectedCoachId((schedule as any).coach_id)
            } else {
                // Default to current user if not present (unlikely if created correctly)
                // set via other effect if needed
            }

            // Reset states
            setIsDeleting(false)
            setShowDeleteAlert(false)
        }
    }, [open, schedule])

    // Ensure selectedCoachId is set if schedule didn't have it (e.g. initial load logic overlap)
    useEffect(() => {
        if (open && !selectedCoachId && currentUser) {
            setSelectedCoachId(currentUser.id)
        }
    }, [open, currentUser, selectedCoachId])


    // Fetch Students (Depends on Selected Coach)
    useEffect(() => {
        if (!open || !selectedCoachId) return
        const fetchStudents = async () => {
            // If isAdmin and we want to allow selecting ANY student, or we need to keep currently selected student
            // For now, let's stick to "Students assigned to the selected coach (Main + Sub)"
            // But we can use 'all' if we want the same flexibility as AddScheduleDialog for admins
            const targetId = (isAdmin && studentId !== 'none' && studentId === schedule?.student_id) ? 'all' : selectedCoachId

            const res = await getStudentsForCoach(targetId)
            if (res.success && res.data) {
                setStudents(res.data)
            } else {
                setStudents([])
            }
        }
        fetchStudents()
    }, [open, selectedCoachId, isAdmin, studentId, schedule?.student_id])


    // Auto-generate title
    useEffect(() => {
        if (!open) return
        if (title === '') {
            if (studentId && studentId !== 'none') {
                const student = students.find(s => s.id === studentId)
                if (student) {
                    let displayName = student.full_name
                    if (student.second_student_name) {
                        if (attendanceType === 'both') {
                            displayName = `${student.full_name} & ${student.second_student_name}`
                        } else if (attendanceType === 'student2') {
                            displayName = student.second_student_name
                        }
                    }
                    setTitle(`${displayName}様 レッスン`)
                }
            }
        }
    }, [studentId, students, title, open, attendanceType])


    const handleApprove = async () => {
        if (!schedule) return
        setLoading(true)
        try {
            const result = await approveSchedule(schedule.id)
            if (!result.success) throw new Error(result.error)

            toast.success('予約を確定しました')
            if (onSuccess) onSuccess()
            router.refresh()
            onOpenChange(false)
        } catch (error: any) {
            console.error('Approve Error:', error)
            toast.error(error.message || '確定に失敗しました')
        } finally {
            setLoading(false)
        }
    }

    const handleStartTimeChange = (newStartTime: string) => {
        setStartTime(newStartTime)
        if (date) {
            const [sh, sm] = newStartTime.split(':').map(Number)
            const startD = new Date(date)
            startD.setHours(sh, sm, 0)
            const endD = new Date(startD.getTime() + duration * 60000)

            const eh = endD.getHours().toString().padStart(2, '0')
            const em = endD.getMinutes().toString().padStart(2, '0')
            setEndTime(`${eh}:${em}`)
        }
    }

    const handleEndTimeChange = (newEndTime: string) => {
        setEndTime(newEndTime)
        if (date && startTime) {
            const [sh, sm] = startTime.split(':').map(Number)
            const [eh, em] = newEndTime.split(':').map(Number)
            let diff = (eh * 60 + em) - (sh * 60 + sm)
            if (diff < 0) diff += 24 * 60
            setDuration(diff)
        }
    }

    const generateGoogleCalendarUrl = () => {
        if (!date) return '#'
        const startDateTime = new Date(date)
        const [sh, sm] = startTime.split(':').map(Number)
        startDateTime.setHours(sh, sm, 0)

        const endDateTime = new Date(date)
        const [eh, em] = endTime.split(':').map(Number)
        endDateTime.setHours(eh, em, 0)

        const toGCalString = (d: Date) => {
            return d.toISOString().replace(/-|:|\./g, '').substring(0, 15) + 'Z'
        }

        const dates = `${toGCalString(startDateTime)}/${toGCalString(endDateTime)}`
        const details = encodeURIComponent(notes || '')
        const txt = encodeURIComponent(title)
        const loc = encodeURIComponent(location)

        return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${txt}&dates=${dates}&details=${details}&location=${loc}`
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!schedule) return

        setLoading(true)
        const supabase = createClient()

        try {
            if (!date) {
                toast.error('日付を選択してください')
                return
            }

            const startDateTime = new Date(date)
            const [sh, sm] = startTime.split(':').map(Number)
            startDateTime.setHours(sh, sm, 0)

            const endDateTime = new Date(date)
            const [eh, em] = endTime.split(':').map(Number)
            endDateTime.setHours(eh, em, 0)

            const { updateScheduleWithCalendar } = await import('@/actions/schedule')

            const result = await updateScheduleWithCalendar({
                scheduleId: schedule.id,
                title: title,
                startTime: startDateTime.toISOString(),
                endTime: endDateTime.toISOString(),
                location: location,
                notes: notes,
                studentId: studentId === 'none' ? null : studentId,
                coachId: isAdmin && selectedCoachId ? selectedCoachId : undefined,
                attendance_type: attendanceType
            })

            if (!result.success) throw new Error(result.error)

            toast.success('スケジュールを更新しました')
            if (onSuccess) onSuccess()
            router.refresh()
            onOpenChange(false)

        } catch (error: any) {
            console.error('Schedule Update Error:', error)
            toast.error(`更新に失敗しました: ${error.message || '不明なエラー'}`)
        } finally {
            setLoading(false)
        }
    }

    const handleDelete = async () => {
        // ... (unchanged)
        if (!schedule) return
        setIsDeleting(true)
        try {
            const { cancelSchedule } = await import('@/actions/schedule')
            const result = await cancelSchedule(schedule.id)
            if (!result.success) throw new Error(result.error)

            toast.success('スケジュールを削除しました')
            if (onSuccess) onSuccess()
            router.refresh()
            setShowDeleteAlert(false)
            onOpenChange(false)
        } catch (error: any) {
            console.error('Delete Error:', error)
            toast.error(error.message || '削除に失敗しました')
            setIsDeleting(false)
        }
    }

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="sm:max-w-[425px] max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>スケジュールの編集</DialogTitle>
                        <DialogDescription>
                            予定の内容を変更または削除します。
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleSubmit} className="space-y-4 py-4">

                        {/* Admin: Coach Selector */}
                        {isAdmin && (
                            <div className="grid gap-2 p-3 bg-slate-50 border rounded-md">
                                <Label className="text-slate-700 font-bold">担当コーチ (管理者機能)</Label>
                                <Select value={selectedCoachId} onValueChange={setSelectedCoachId}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="コーチを選択" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {coaches.map(c => (
                                            <SelectItem key={c.id} value={c.id}>{c.full_name || '未設定'}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        {/* カレンダーアプリに追加（Google / Apple・Outlook） */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 border rounded-lg bg-slate-50">
                            <div className="flex items-center gap-2">
                                <CalendarIcon className="w-4 h-4 text-blue-500 shrink-0" />
                                <span className="text-xs font-bold text-slate-700">カレンダーアプリに追加</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button variant="outline" size="sm" asChild className="h-8 text-xs gap-1 bg-white">
                                    <a href={generateGoogleCalendarUrl()} target="_blank" rel="noopener noreferrer">
                                        Google
                                        <ExternalLinkIcon className="w-3 h-3 text-slate-400" />
                                    </a>
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-xs gap-1 bg-white"
                                    onClick={() => {
                                        if (!schedule || !date) return
                                        const startDt = new Date(date)
                                        const [sh, sm] = startTime.split(':').map(Number)
                                        startDt.setHours(sh, sm, 0)
                                        const endDt = new Date(date)
                                        const [eh, em] = endTime.split(':').map(Number)
                                        endDt.setHours(eh, em, 0)
                                        downloadSingleEventIcs({
                                            id: schedule.id,
                                            summary: title,
                                            location: location || '',
                                            description: notes || '',
                                            startTime: startDt,
                                            endTime: endDt,
                                        })
                                    }}
                                >
                                    <Download className="w-3 h-3 text-sky-600" />
                                    Apple / Outlook (.ics)
                                </Button>
                            </div>
                        </div>

                        <div className="grid gap-2">
                            <Label>生徒</Label>
                            {/* 生徒の表示改善: 2人目の氏名も表示 */}
                            <div className="flex flex-col gap-1">
                                <Input
                                    value={(() => {
                                        const s = students.find(st => st.id === studentId) || (schedule as any)?.student;
                                        if (s) {
                                            return s.second_student_name ? `${s.full_name} & ${s.second_student_name}` : s.full_name;
                                        }
                                        return (schedule as any)?.student_name || '選択なし';
                                    })()}
                                    readOnly
                                    disabled
                                    className="bg-slate-50 text-slate-700 cursor-not-allowed font-medium"
                                />
                                {(() => {
                                    const s = students.find(st => st.id === studentId) || (schedule as any)?.student;
                                    if (s?.is_default_distant_option || (schedule as any)?.students?.is_default_distant_option) {
                                        const fee = s?.default_transport_option_fee || (schedule as any)?.students?.default_transport_option_fee || 3000;
                                        return (
                                            <div className="flex items-center gap-1.5 mt-1 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md w-fit">
                                                <MapPin className="w-3.5 h-3.5 text-amber-600" />
                                                <span>遠方オプション適用生徒 (+¥{fee.toLocaleString()})</span>
                                            </div>
                                        );
                                    }
                                    return null;
                                })()}
                                {studentId !== 'none' && (students.find(s => s.id === studentId)?.second_student_name || (schedule as any)?.student?.second_student_name) && (
                                    <div className="grid gap-2 mt-2 p-3 bg-blue-50 border border-blue-100 rounded-md">
                                        <Label className="text-blue-800 font-bold text-xs">受講形式</Label>
                                        <Select value={attendanceType} onValueChange={setAttendanceType}>
                                            <SelectTrigger className="bg-white">
                                                <SelectValue placeholder="形式を選択" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="both">ペア受講（2名同時）</SelectItem>
                                                <SelectItem value="student1">個人受講（1人目のみ）</SelectItem>
                                                <SelectItem value="student2">個人受講（2人目のみ）</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <p className="text-[10px] text-blue-600">※個人受講を選択した場合は通常単価が適用されます。</p>
                                    </div>
                                )}
                            </div>
                            <input type="hidden" name="studentId" value={studentId} />
                        </div>

                        <div className="grid gap-2">
                            <Label>件名</Label>
                            <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="例: 水泳レッスン" required />
                        </div>

                        <div className="grid gap-2">
                            <Label>日付</Label>
                            <Popover>
                                <PopoverTrigger asChild>
                                    <Button
                                        variant={"outline"}
                                        className={cn(
                                            "w-full justify-start text-left font-normal",
                                            !date && "text-muted-foreground"
                                        )}
                                    >
                                        <CalendarIcon className="mr-2 h-4 w-4" />
                                        {date ? format(date, "yyyy年M月d日 (E)", { locale: ja }) : <span>日付を選択</span>}
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0">
                                    <Calendar
                                        mode="single"
                                        selected={date}
                                        onSelect={setDate}
                                        initialFocus
                                    />
                                </PopoverContent>
                            </Popover>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="grid gap-2">
                                <Label>開始時間</Label>
                                <div className="flex gap-2 items-center">
                                    <Select
                                        value={startTime.split(':')[0]}
                                        onValueChange={(h) => handleStartTimeChange(`${h}:${startTime.split(':')[1]}`)}
                                    >
                                        <SelectTrigger className="w-full sm:w-[80px]">
                                            <SelectValue placeholder="時" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {Array.from({ length: 24 }).map((_, i) => {
                                                const h = i.toString().padStart(2, '0')
                                                return <SelectItem key={h} value={h}>{h}</SelectItem>
                                            })}
                                        </SelectContent>
                                    </Select>
                                    <span className="text-sm font-bold">:</span>
                                    <Select
                                        value={startTime.split(':')[1]}
                                        onValueChange={(m) => handleStartTimeChange(`${startTime.split(':')[0]}:${m}`)}
                                    >
                                        <SelectTrigger className="w-full sm:w-[80px]">
                                            <SelectValue placeholder="分" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {Array.from({ length: 12 }).map((_, i) => {
                                                const m = (i * 5).toString().padStart(2, '0')
                                                return <SelectItem key={m} value={m}>{m}</SelectItem>
                                            })}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <div className="grid gap-2">
                                <Label>終了時間</Label>
                                <div className="flex gap-2 items-center">
                                    <Select
                                        value={endTime.split(':')[0]}
                                        onValueChange={(h) => handleEndTimeChange(`${h}:${endTime.split(':')[1]}`)}
                                    >
                                        <SelectTrigger className="w-full sm:w-[80px]">
                                            <SelectValue placeholder="時" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {Array.from({ length: 24 }).map((_, i) => {
                                                const h = i.toString().padStart(2, '0')
                                                return <SelectItem key={h} value={h}>{h}</SelectItem>
                                            })}
                                        </SelectContent>
                                    </Select>
                                    <span className="text-sm font-bold">:</span>
                                    <Select
                                        value={endTime.split(':')[1]}
                                        onValueChange={(m) => handleEndTimeChange(`${endTime.split(':')[0]}:${m}`)}
                                    >
                                        <SelectTrigger className="w-full sm:w-[80px]">
                                            <SelectValue placeholder="分" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {Array.from({ length: 12 }).map((_, i) => {
                                                const m = (i * 5).toString().padStart(2, '0')
                                                return <SelectItem key={m} value={m}>{m}</SelectItem>
                                            })}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                        </div>

                        <div className="grid gap-2">
                            <Label>場所</Label>
                            {/* 施設マスタと連動したプルダウン */}
                            <LocationSelect
                                value={location}
                                onChange={setLocation}
                            />
                        </div>

                        <div className="grid gap-2">
                            <Label>メモ</Label>
                            <Textarea
                                value={notes}
                                onChange={e => setNotes(e.target.value)}
                                placeholder="練習内容の予定など"
                            />
                        </div>

                        <DialogFooter className="flex items-center justify-between sm:justify-between w-full">
                            <Button
                                type="button"
                                variant="destructive"
                                size="icon"
                                onClick={() => setShowDeleteAlert(true)}
                                className="mr-auto"
                            >
                                <Trash2 className="h-4 w-4" />
                            </Button>
                            <div className="flex gap-2">
                                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                                    キャンセル
                                </Button>
                                {schedule?.status === 'requested' && (
                                    <Button type="button" onClick={handleApprove} disabled={loading} className="bg-orange-500 hover:bg-orange-600">
                                        {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                        予約を確定
                                    </Button>
                                )}
                                <Button type="submit" disabled={loading}>
                                    {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                    更新
                                </Button>
                            </div>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <AlertDialog open={showDeleteAlert} onOpenChange={setShowDeleteAlert}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>本当に削除しますか？</AlertDialogTitle>
                        <AlertDialogDescription>
                            この操作は取り消せません。予定が完全に削除されます。
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>キャンセル</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleDelete}
                            className="bg-red-600 hover:bg-red-700 focus:ring-red-600"
                            disabled={isDeleting}
                        >
                            {isDeleting ? '削除中...' : '削除する'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    )
}
