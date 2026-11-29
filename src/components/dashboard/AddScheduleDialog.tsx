'use client'
// Force reload: 2026-05-09T10:20:00

import { useState, useEffect, useRef } from 'react'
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
import { CalendarIcon, Loader2, ExternalLink as ExternalLinkIcon, Ticket, Trash2, PlusCircle, Download } from 'lucide-react'
import { downloadSingleEventIcs } from '@/lib/ical'
import { format } from 'date-fns'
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
    SelectGroup,
    SelectLabel,
} from "@/components/ui/select"
import { toast } from 'sonner'
import Link from 'next/link'
import { getStudentsForCoach, getLessonMasters as fetchMasters } from '@/actions/schedule'
import { createLessonSchedule } from '@/actions/lesson_schedule'
import { Checkbox } from '@/components/ui/checkbox'
import { LocationSelect } from '@/components/forms/LocationSelect'

interface Student {
    id: string
    full_name: string
    second_student_name?: string | null
    status?: string
    default_master_id?: string
    is_default_distant_option?: boolean
    default_transport_option_fee?: number
}

interface AddScheduleDialogProps {
    onSuccess?: () => void
    open: boolean
    onOpenChange: (open: boolean) => void
    initialDate?: Date
    initialStudentId?: string  // 生徒詳細ページから開く際に指定する初期選択生徒ID
}

export function AddScheduleDialog({ onSuccess, open, onOpenChange, initialDate, initialStudentId }: AddScheduleDialogProps) {
    const [loading, setLoading] = useState(false)
    const [students, setStudents] = useState<Student[]>([])

    // Admin & Coach State
    const [isAdmin, setIsAdmin] = useState(false)
    const [coaches, setCoaches] = useState<{ id: string, full_name: string | null }[]>([])
    const [selectedCoachId, setSelectedCoachId] = useState<string>('')
    const [currentUser, setCurrentUser] = useState<any>(null)
    const [currentUserName, setCurrentUserName] = useState<string>('')

    // Form State
    const [studentId, setStudentId] = useState<string>('none')
    const [slots, setSlots] = useState<{ date: Date | undefined; startTime: string; endTime: string }[]>([
        { date: initialDate || new Date(), startTime: '10:00', endTime: '11:00' }
    ])
    const [location, setLocation] = useState('')
    const [notes, setNotes] = useState('')
    const [title, setTitle] = useState('')
    const [attendanceType, setAttendanceType] = useState('both') // both, student1, student2

    // Trial Logic
    const [isTrialMode, setIsTrialMode] = useState(false)
    // const [sendTrialInvoice, setSendTrialInvoice] = useState(false) // Removed

    // Google Calendar Link State
    const [createdEventUrl, setCreatedEventUrl] = useState<string | null>(null)

    // Update date when initialDate changes or dialog opens
    useEffect(() => {
        if (open && initialDate) {
            setSlots(prev => {
                const newSlots = [...prev]
                newSlots[0].date = initialDate
                return newSlots
            })
        }
    }, [open, initialDate])

    // 初期生徒IDが指定されている場合、ダイアログを開いたときに自動選択する
    useEffect(() => {
        if (open && initialStudentId) {
            setStudentId(initialStudentId)
        } else if (!open) {
            // ダイアログが閉じるときはリセットしない（handleCloseで管理）
        }
    }, [open, initialStudentId])

    // Initial Data Fetch (User Role, Coaches)
    // Lesson Masters and Status State
    const [lessonMasters, setLessonMasters] = useState<{ id: string, name: string, is_single_ticket?: boolean }[]>([])
    const [selectedMasterId, setSelectedMasterId] = useState<string>('default')
    const [isOverage, setIsOverage] = useState(false)
    const [membershipName, setMembershipName] = useState<string | null>(null)
    const [availableLessons, setAvailableLessons] = useState<any[]>([])
    const [lessonSelectorOpen, setLessonSelectorOpen] = useState(false)
    const [monthlyLimit, setMonthlyLimit] = useState<number | null>(null)
    const [currentCount, setCurrentCount] = useState<number>(0)
    const [rolloverCount, setRolloverCount] = useState<number>(0)
    const [currentTickets, setCurrentTickets] = useState<number>(0)
    const [isPackage, setIsPackage] = useState(false)
    const [packageTotalCount, setPackageTotalCount] = useState(0)
    const [packageUsedCount, setPackageUsedCount] = useState(0)
    const [packageRemainingCount, setPackageRemainingCount] = useState(0)
    const [isGoogleLinked, setIsGoogleLinked] = useState(false)
    const [checkingStatus, setCheckingStatus] = useState(false)
    const [statusError, setStatusError] = useState<string | null>(null)
    const lastCheckedRef = useRef<{ studentId: string; date: string; attendanceType: string } | null>(null)

    // ダイアログを閉じた時にキャッシュとプラン表示状態をリセット（プラン変更後に旧プランが一瞬表示されるのを防止）
    useEffect(() => {
        if (!open) {
            lastCheckedRef.current = null
            setMembershipName(null)
            setIsPackage(false)
            setPackageTotalCount(0)
            setPackageUsedCount(0)
            setPackageRemainingCount(0)
            setMonthlyLimit(null)
            setCurrentCount(0)
            setRolloverCount(0)
            setCurrentTickets(0)
            setIsOverage(false)
        }
    }, [open])

    // Initial Data Fetch (User Role, Coaches, Lesson Masters)
    useEffect(() => {
        if (!open) return
        const init = async () => {
            const supabase = createClient()
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) return

            setCurrentUser(user)
            setSelectedCoachId(user.id) // Default to self

            // Check Role
            const { data: profile } = await supabase
                .from('profiles')
                .select('role, full_name, google_refresh_token')
                .eq('id', user.id)
                .single()

            if (profile?.full_name) {
                setCurrentUserName(profile.full_name)
            }

            if (profile?.role === 'admin') {
                setIsAdmin(true)
                if (profile?.google_refresh_token) {
                    setIsGoogleLinked(true)
                }

                // 顧客詳細ページからの遷移などで、初期生徒ID（initialStudentId）が指定されている場合
                if (initialStudentId) {
                    try {
                        const { data: assigned, error } = await supabase
                            .from('student_coaches')
                            .select(`
                                role,
                                coach_id,
                                profiles (
                                    id,
                                    full_name
                                )
                            `)
                            .eq('student_id', initialStudentId)

                        if (error) throw error

                        if (assigned && assigned.length > 0) {
                            const formatted = assigned
                                .map((ac: any) => {
                                    const prof = Array.isArray(ac.profiles) ? ac.profiles[0] : ac.profiles
                                    return {
                                        id: prof?.id || ac.coach_id,
                                        full_name: prof?.full_name || '未設定'
                                    }
                                })
                                .filter((c: any) => !!c.id)

                            setCoaches(formatted)

                            // メインコーチを自動選択
                            const main = assigned.find((ac: any) => ac.role === 'main')
                            if (main) {
                                const prof = Array.isArray(main.profiles) ? main.profiles[0] : main.profiles
                                setSelectedCoachId(prof?.id || main.coach_id)
                            } else if (formatted.length > 0) {
                                setSelectedCoachId(formatted[0].id)
                            }
                        } else {
                            // 担当コーチが登録されていない場合は、全コーチを表示する（フォールバック）
                            const { data: allCoaches } = await supabase
                                .from('profiles')
                                .select('id, full_name')
                                .in('role', ['coach', 'admin'])
                                .order('full_name')

                            if (allCoaches) setCoaches(allCoaches as any)
                        }
                    } catch (err) {
                        console.error('Failed to fetch assigned coaches:', err)
                        // エラー発生時は全コーチを表示（フォールバック）
                        const { data: allCoaches } = await supabase
                            .from('profiles')
                            .select('id, full_name')
                            .in('role', ['coach', 'admin'])
                            .order('full_name')

                        if (allCoaches) setCoaches(allCoaches as any)
                    }
                } else {
                    // 通常の挙動（全コーチを表示）
                    const { data: allCoaches } = await supabase
                        .from('profiles')
                        .select('id, full_name')
                        .in('role', ['coach', 'admin'])
                        .order('full_name')

                    if (allCoaches) setCoaches(allCoaches as any)
                }
            }

            // Fetch Masters (Static Import)
            try {
                const res = await fetchMasters()
                if (res.success && res.data) {
                    setLessonMasters(res.data)
                    console.log('Loaded Lesson Masters:', res.data)
                } else {
                    console.error('Failed to load lesson masters:', res.error)
                }
            } catch (err) {
                console.error('fetchMasters execution error:', err)
            }
        }
        init()
    }, [open])

    // Fetch Students (Server Action)
    useEffect(() => {
        if (!open || !selectedCoachId) return
        const fetchStudents = async () => {
            console.log(`[AddScheduleDialog] Fetching students for coachId: ${selectedCoachId}`)
            try {
                // If isAdmin and selectedCoachId is 'all', get all students. 
                // Or if we specifically want to keep the current student, we might need 'all' students 
                // to avoid the list jumping when coach is changed.
                const targetId = (isAdmin && studentId !== 'none') ? 'all' : selectedCoachId
                const res = await getStudentsForCoach(targetId)
                if (res.success && res.data) {
                    console.log(`[AddScheduleDialog] Students fetched: ${res.data.length}`)
                    setStudents(res.data)
                } else {
                    console.error('Failed to fetch students:', res.error)
                    setStudents([])
                }
            } catch (error) {
                console.error('Fetch Students Error:', error)
                setStudents([])
            }
        }
        fetchStudents()
    }, [open, selectedCoachId, isAdmin, studentId])


    // Check Student Status when Student & Date selected (Preview for first slot)
    useEffect(() => {
        if (!open) return
        const firstSlotDate = slots[0]?.date
        if (studentId && studentId !== 'none' && firstSlotDate) {
            const dateStr = firstSlotDate.toISOString()

            // 重複チェックを防止するガードロジック
            const isSameCheck = lastCheckedRef.current &&
                lastCheckedRef.current.studentId === studentId &&
                lastCheckedRef.current.date === dateStr &&
                lastCheckedRef.current.attendanceType === attendanceType

            if (!isSameCheck) {
                lastCheckedRef.current = { studentId, date: dateStr, attendanceType }

                const check = async () => {
                    setCheckingStatus(true)
                    setStatusError(null)
                    try {
                        const { checkStudentLessonStatus } = await import('@/actions/lesson_schedule')
                        const res = await checkStudentLessonStatus(studentId, dateStr, attendanceType)

                        if (res.success) {
                            setIsOverage(!!res.isOverage)
                            setMembershipName(res.membershipName)
                            setMonthlyLimit(res.limit || 0)
                            setCurrentCount(res.count || 0)
                            setRolloverCount(res.rollover || 0)
                            setCurrentTickets(res.currentTickets || 0)
                            setIsPackage(!!res.isPackage)
                            setPackageTotalCount(res.packageTotalCount || 0)
                            setPackageUsedCount(res.packageUsedCount || 0)
                            setPackageRemainingCount(res.packageRemainingCount || 0)
                            setAvailableLessons(res.availableLessons || [])

                            const lessons = res.availableLessons || []

                            // Auto-select logic: 基本的に60分レッスンを最優先で自動選択
                            if (lessons.length > 0) {
                                let targetId = 'default'

                                // 1. プランの標準レッスン（新単発は10,000円、旧単発は9,000円）を最優先で選択
                                const defaultMatch = res.defaultLessonId ? lessons.find((l: any) => l.id === res.defaultLessonId) : null
                                if (defaultMatch) {
                                    targetId = defaultMatch.id
                                } else {
                                    // 2. 標準レッスンが未設定の場合は、単価10,000円の単発（60分）または60分レッスンを優先
                                    const singleTenThousand = lessons.find((l: any) => l.name?.includes('60') && (l.unit_price === 10000 || l.id === 'd5c6f390-ad26-43b8-a4e3-72431df304a0'))
                                    const sixtyMin = singleTenThousand || lessons.find((l: any) => l.name?.includes('60'))
                                    if (sixtyMin) {
                                        targetId = sixtyMin.id
                                    }
                                }

                                // 3. Fallback to first item if still default
                                if (targetId === 'default') {
                                    targetId = lessons[0].id
                                }

                                console.log('[AutoSelect] Selected:', targetId)
                                // Use setTimeout to ensure availableLessons state update is processed by Select component
                                setTimeout(() => setSelectedMasterId(targetId), 0)
                            } else {
                                setSelectedMasterId('default')
                            }
                        } else {
                            console.error('[CheckStatus Failed]:', res.error)
                            setStatusError(res.error || '生徒情報の取得に失敗しました')
                            setAvailableLessons([])
                        }
                    } catch (err: any) {
                        console.error('[CheckStatus Error]:', err)
                        setStatusError(err?.message || '通信エラーが発生しました')
                        setAvailableLessons([])
                    } finally {
                        setCheckingStatus(false)
                    }
                }
                check()
            }

            // Title Auto-generation
            const student = students.find(s => s.id === studentId)
            if (student) {
                const coachName = coaches.find(c => c.id === selectedCoachId)?.full_name || currentUserName || '担当コーチ'
                
                let displayName = student.full_name
                if (student.second_student_name) {
                    if (attendanceType === 'both') {
                        displayName = `${student.full_name} & ${student.second_student_name}`
                    } else if (attendanceType === 'student2') {
                        displayName = student.second_student_name
                    }
                }
                
                setTitle(`${displayName}様　担当：${coachName}`)
                // Trial check ...
                if (student.status === 'trial_pending' || student.status === 'trial_confirmed' || student.status === 'trial_billed' || student.status === 'applied') {
                    setIsTrialMode(true)
                } else {
                    setIsTrialMode(false)
                    // setSendTrialInvoice(false)
                }
            }
        } else {
            setIsOverage(false)
            setMembershipName(null)
            if (studentId === 'none') {
                setTitle('水泳レッスン')
                setIsTrialMode(false)
            }
        }
    }, [open, studentId, slots[0]?.date, students, lessonMasters, attendanceType, selectedCoachId])

    const generateGoogleCalendarUrl = (
        eventTitle: string,
        eventLocation: string,
        eventNotes: string,
        eventDate: Date,
        sTime: string,
        eTime: string
    ) => {
        // Format dates for Google Calendar API (YYYYMMDDTHHMMSSZ)
        const startDateTime = new Date(eventDate)
        const [sh, sm] = sTime.split(':').map(Number)
        startDateTime.setHours(sh, sm, 0)

        const endDateTime = new Date(eventDate)
        const [eh, em] = eTime.split(':').map(Number)
        endDateTime.setHours(eh, em, 0)

        const toGCalString = (d: Date) => {
            return d.toISOString().replace(/-|:|\./g, '').substring(0, 15) + 'Z'
        }

        const dates = `${toGCalString(startDateTime)}/${toGCalString(endDateTime)}`
        const details = encodeURIComponent(eventNotes || '')
        const text = encodeURIComponent(eventTitle)
        const loc = encodeURIComponent(eventLocation)

        return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&dates=${dates}&details=${details}&location=${loc}`
    }

    // Auto-Calculate End Time for each slot
    useEffect(() => {
        let duration = 60 // Default 60 min

        if (selectedMasterId && selectedMasterId !== 'default') {
            const master = (availableLessons || []).find((m: any) => m.id === selectedMasterId) || lessonMasters.find(m => m.id === selectedMasterId)
            if (master) {
                const match = master.name?.match(/(\d+)分/)
                if (match && match[1]) {
                    duration = parseInt(match[1])
                }
                if (master.name?.includes('体験')) {
                    setIsTrialMode(true)
                }
            }
        } else if (studentId !== 'none') {
            if (membershipName && membershipName.includes('90')) {
                duration = 90
            }
        }

        setSlots(prev => {
            let hasChanges = false
            const newSlots = prev.map(slot => {
                if (!slot.startTime || !slot.date) return slot
                const [sh, sm] = slot.startTime.split(':').map(Number)
                const startD = new Date(slot.date)
                startD.setHours(sh, sm, 0)
                const endD = new Date(startD.getTime() + duration * 60000)
                const eh = endD.getHours().toString().padStart(2, '0')
                const em = endD.getMinutes().toString().padStart(2, '0')
                const newEndTime = `${eh}:${em}`
                
                if (slot.endTime !== newEndTime) {
                    hasChanges = true
                    return { ...slot, endTime: newEndTime }
                }
                return slot
            })
            return hasChanges ? newSlots : prev
        })
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedMasterId, isOverage, membershipName, lessonMasters, studentId, JSON.stringify(slots.map(s => s.startTime))])


    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setLoading(true)
        const supabase = createClient()

        try {
            if (!currentUser) throw new Error('Not authenticated')

            if (studentId === 'none') {
                toast.error('生徒を選択してください')
                setLoading(false)
                return
            }

            if (slots.some(s => !s.date)) {
                toast.error('すべての日付を選択してください')
                setLoading(false)
                return
            }

            // Start Trial Workflow (Approval based)
            if (studentId !== 'none') {
                const student = students.find(s => s.id === studentId)
                if (student?.status === 'trial_pending') {
                    await supabase.from('students').update({ status: 'trial_confirmed' }).eq('id', studentId)
                }
            }

            let successCount = 0
            let lastResult: any = null

            for (const slot of slots) {
                if (!slot.date) continue

                // Combine Date and Times
                const startDateTime = new Date(slot.date)
                const [sh, sm] = slot.startTime.split(':').map(Number)
                startDateTime.setHours(sh, sm, 0)

                const endDateTime = new Date(slot.date)
                const [eh, em] = slot.endTime.split(':').map(Number)
                endDateTime.setHours(eh, em, 0)

                if (eh < sh) {
                    endDateTime.setDate(endDateTime.getDate() + 1)
                }

                // Use Server Action
                // @ts-ignore
                const result = await createLessonSchedule({
                    coach_id: selectedCoachId,
                    student_id: studentId === 'none' ? null : studentId,
                    lesson_master_id: (isOverage && selectedMasterId !== 'default') ? selectedMasterId : null,
                    start_time: startDateTime.toISOString(),
                    end_time: endDateTime.toISOString(),
                    title: title,
                    location: location,
                    notes: notes,
                    attendance_type: attendanceType
                })

                if (result && result.success) {
                    successCount++
                    lastResult = result
                } else {
                    console.error('Schedule Save Error for slot:', slot, result?.error)
                    toast.error(`一部の保存に失敗しました: ${result?.error || '不明なエラー'}`)
                }
            }

            if (successCount > 0) {
                if (successCount === slots.length) {
                    toast.success(`${successCount}件のスケジュールを追加しました`)
                } else {
                    toast.warning(`${successCount}件のスケジュールを追加しましたが、一部失敗しました`)
                }

                if (lastResult) {
                    const firstSlot = slots[0]
                    if (firstSlot && firstSlot.date) {
                        const gCalUrl = generateGoogleCalendarUrl(title, location, notes, firstSlot.date, firstSlot.startTime, firstSlot.endTime)
                        setCreatedEventUrl(gCalUrl)
                    } else {
                        // Generic success state to show completion view
                        setCreatedEventUrl('success')
                    }
                }
            }

        } catch (error: any) {
            console.error('Schedule Save Error:', error)
            toast.error(`保存に失敗しました: ${error.message || '不明なエラー'}`)
        } finally {
            setLoading(false)
        }
    }

    const handleClose = () => {
        // If we have a success state (url), refresh parent on close
        if (createdEventUrl && onSuccess) {
            onSuccess()
        }

        onOpenChange(false)
        setCreatedEventUrl(null)
        setStudentId('none')
        setSlots([{ date: initialDate || new Date(), startTime: '10:00', endTime: '11:00' }])
        setLocation('')
        setNotes('')
        setTitle('')
        setAttendanceType('both')
        setIsTrialMode(false)
        setIsOverage(false)
        setMembershipName(null)
        setAvailableLessons([])
        setSelectedMasterId('default')
        setStatusError(null)
        if (currentUser) setSelectedCoachId(currentUser.id)
    }

    return (
        <Dialog open={open} onOpenChange={(v) => {
            if (!v) handleClose()
            else onOpenChange(v)
        }}>
            <DialogContent className="sm:max-w-[425px] max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>レッスンスケジュール登録</DialogTitle>
                    <DialogDescription>
                        新しいレッスンの予定を登録します。
                    </DialogDescription>
                </DialogHeader>

                {!createdEventUrl ? (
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
                                        <SelectItem value="all">全コーチ (生徒から検索)</SelectItem>
                                        {coaches.map(c => (
                                            <SelectItem key={c.id} value={c.id}>{c.full_name || '未設定'}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        {/* Google Calendar Sync Status (Admin only) */}
                        {isAdmin && !isGoogleLinked && (
                            <div className="p-3 bg-amber-50 border border-amber-200 rounded-md flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-amber-700">
                                    <CalendarIcon className="w-4 h-4" />
                                    <span className="text-xs font-bold">Googleカレンダー未連携</span>
                                </div>
                                <Button variant="ghost" size="sm" asChild className="h-7 text-xs text-amber-700 hover:text-amber-800 hover:bg-amber-100 p-0 px-2">
                                    <Link href={`/api/google/auth?state=${encodeURIComponent('/coach/schedule')}`}>
                                        設定する <ExternalLinkIcon className="w-3 h-3 ml-1" />
                                    </Link>
                                </Button>
                            </div>
                        )}

                        <div className="grid gap-2">
                            <Label>生徒 <span className="text-red-500">*</span></Label>
                            <Select value={studentId} onValueChange={(val) => {
                                setStudentId(val)
                                // Auto-select coach if in 'all' mode or nothing selected
                                if (val !== 'none') {
                                    const s = students.find(st => st.id === val)
                                    // Only auto-switch if coach is currently 'all' or not set, 
                                    // and we have an assigned coach for the student.
                                    // This prevents the "jumping" behavior when editing.
                                    if (s && (s as any).coach_id && (selectedCoachId === 'all' || !selectedCoachId)) {
                                        console.log(`[AutoSelectCoach] Switching from ${selectedCoachId} to assigned coach: ${(s as any).coach_id}`)
                                        setSelectedCoachId((s as any).coach_id)
                                    }
                                }
                            }} required>
                                <SelectTrigger>
                                    <SelectValue placeholder="生徒を選択" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none" disabled>生徒を選択してください</SelectItem>
                                    {students.map(s => (
                                        <SelectItem key={s.id} value={s.id}>
                                            <div className="flex flex-wrap items-center gap-2 py-0.5">
                                                <span className="font-medium">
                                                    {s.full_name}
                                                    {s.second_student_name && <span className="text-slate-400 ml-1">& {s.second_student_name}</span>}
                                                    {s.status === 'trial_pending' && <span className="text-orange-600 ml-1 font-normal">(体験予定)</span>}
                                                    {s.status === 'trial_confirmed' && <span className="text-green-600 ml-1 font-normal">(体験確定)</span>}
                                                </span>
                                                <div className="flex flex-wrap gap-1">
                                                    {/* Show Membership Name */}
                                                    {(s as any).membership_name && (
                                                        <span className="text-[10px] sm:text-xs text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded whitespace-nowrap">
                                                            {(s as any).membership_name}
                                                        </span>
                                                    )}
                                                    {s.is_default_distant_option && (
                                                        <span className="text-[10px] sm:text-xs text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded whitespace-nowrap">
                                                            遠方 (+¥{(s.default_transport_option_fee || 3000).toLocaleString()})
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            {/* 受講形式選択 (ペアの場合のみ) */}
                            {studentId !== 'none' && students.find(s => s.id === studentId)?.second_student_name && (
                                <div className="grid gap-2 mt-4 p-3 bg-blue-50 border border-blue-100 rounded-md">
                                    <Label className="text-blue-800 font-bold text-xs">受講形式</Label>
                                    <Select value={attendanceType} onValueChange={setAttendanceType}>
                                        <SelectTrigger className="bg-white">
                                            <SelectValue placeholder="形式を選択" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="both">ペア受講（2名同時）</SelectItem>
                                            <SelectItem value="student1">個人受講（1人目：{students.find(s => s.id === studentId)?.full_name}のみ）</SelectItem>
                                            <SelectItem value="student2">個人受講（2人目：{students.find(s => s.id === studentId)?.second_student_name}のみ）</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <p className="text-[10px] text-blue-600">※個人受講を選択した場合は通常単価が適用されます。</p>
                                </div>
                            )}
                            {/* Membership Status Display (Separate Line) */}
                            {studentId !== 'none' && (
                                <div className="text-xs text-blue-600 flex flex-wrap items-center gap-2 pt-1 leading-relaxed">
                                    {checkingStatus ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                        <>
                                            {membershipName ? `会員種別: ${membershipName}` : '会員種別: 未設定 (単発扱い)'}

                                            {/* 遠方オプションバッジ */}
                                            {(() => {
                                                const s = students.find(st => st.id === studentId);
                                                if (s?.is_default_distant_option) {
                                                    return (
                                                        <span className="bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded text-xs whitespace-nowrap font-bold flex items-center gap-1">
                                                            遠方オプション適用 (+¥{(s.default_transport_option_fee || 3000).toLocaleString()})
                                                        </span>
                                                    );
                                                }
                                                return null;
                                            })()}

                                            {/* Package Usage Display */}
                                            {isPackage ? (
                                                <span className="bg-indigo-100 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded text-xs whitespace-nowrap font-bold flex items-center gap-1">
                                                    パッケージ受講: {packageUsedCount} / {packageTotalCount} 回 (残り {packageRemainingCount}回)
                                                </span>
                                            ) : (
                                                <>
                                                    {/* Usage Count Display */}
                                                    {monthlyLimit !== null && monthlyLimit > 0 && (!membershipName || !membershipName.includes('単発')) && (
                                                        <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded text-xs whitespace-nowrap">
                                                            利用状況: {currentCount} / {monthlyLimit} 回
                                                            {rolloverCount > 0 && <span className="ml-1 text-[10px]">(繰越 {rolloverCount}回含)</span>}
                                                        </span>
                                                    )}

                                                    {/* Ticket (Transfer) Display */}
                                                    {currentTickets > 0 && (
                                                        <span className="bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded text-xs whitespace-nowrap flex items-center gap-1">
                                                            <Ticket className="w-3 h-3" /> 振替残: {currentTickets}枚
                                                        </span>
                                                    )}
                                                </>
                                            )}

                                            {/* Message Logic */}
                                            {isOverage && (
                                                (!membershipName || (membershipName && membershipName.includes('単発'))) ? (
                                                    <span className="text-red-600 font-bold block sm:inline w-full sm:w-auto mt-1 sm:mt-0">
                                                        ※レッスン種別を選択してください
                                                    </span>
                                                ) : (membershipName && membershipName.includes('パッケージ')) ? (
                                                    <span className="text-red-600 font-bold block sm:inline w-full sm:w-auto mt-1 sm:mt-0">
                                                        ※チケット残数不足 (単発扱い)
                                                    </span>
                                                ) : (
                                                    <span className="text-red-600 font-bold block sm:inline w-full sm:w-auto mt-1 sm:mt-0">
                                                        ※月上限超過 (単発扱い)
                                                    </span>
                                                )
                                            )}
                                        </>
                                    )}
                                </div>
                            )}
                            {/* Lesson Selector (Always visible, defaulting to Membership Default) */}
                            <div className="grid gap-2 mt-4 bg-slate-50 p-3 rounded-md border border-slate-200">
                                <Label className="text-slate-800 font-bold flex items-center justify-between">
                                    <span>レッスン種別</span>
                                    {studentId !== 'none' && !checkingStatus && availableLessons.length === 1 && (
                                        <span className="text-[10px] font-normal text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                            プランに合わせて自動選択済み
                                        </span>
                                    )}
                                </Label>
                                <Select
                                    value={selectedMasterId}
                                    onValueChange={setSelectedMasterId}
                                    disabled={studentId === 'none' || checkingStatus}
                                >
                                    <SelectTrigger>
                                        <SelectValue
                                            placeholder={
                                                studentId === 'none'
                                                    ? "先に生徒を選択してください"
                                                    : checkingStatus
                                                        ? "読み込み中..."
                                                        : "レッスンを選択"
                                            }
                                        />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {studentId === 'none' ? (
                                            <div className="p-2 text-xs text-gray-500 text-center">
                                                先に生徒を選択してください
                                            </div>
                                        ) : checkingStatus ? (
                                            <div className="p-2 text-xs text-gray-500 text-center flex items-center justify-center gap-1.5">
                                                <Loader2 className="w-3 h-3 animate-spin" /> 読み込み中...
                                            </div>
                                        ) : statusError ? (
                                            <div className="p-2 text-xs text-red-500 text-center">
                                                取得エラー: {statusError}
                                            </div>
                                        ) : availableLessons.length > 0 ? (
                                            availableLessons.map((l: any) => (
                                                <SelectItem key={l.id} value={l.id}>
                                                    {l.name}
                                                    {isOverage && l.unit_price > 0 && (
                                                        <span className="ml-2 text-xs text-slate-500">
                                                            (¥{l.unit_price.toLocaleString()})
                                                        </span>
                                                    )}
                                                </SelectItem>
                                            ))
                                        ) : (
                                            <div className="p-2 text-xs text-gray-500 text-center">
                                                選択可能なレッスンがありません
                                            </div>
                                        )}
                                    </SelectContent>
                                </Select>
                                {statusError && (
                                    <p className="text-xs text-red-600 mt-1">
                                        ※レッスン種別の取得に失敗しました。生徒を再選択するかページを再読み込みしてください。
                                    </p>
                                )}
                            </div>
                        </div>


                        {/* Trial Info UI (Modified: No Checkbox, just info) */}
                        {isTrialMode && (
                            <div className="p-4 border-2 border-orange-200 bg-orange-50 rounded-lg space-y-3">
                                <div className="flex items-center gap-2">
                                    <span className="text-orange-600 font-bold text-sm">体験レッスン (承認制)</span>
                                </div>
                                <p className="text-xs text-orange-700">
                                    体験レッスンとして登録します。登録後、管理画面の「請求管理」から承認を行うことで、請求メールが送信されます。
                                </p>
                            </div>
                        )}

                        <div className="grid gap-2">
                            <Label>件名</Label>
                            <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="例: 水泳レッスン" required />
                        </div>

                        {/* Slots Selection */}
                        <div className="space-y-4 border-t pt-4">
                            <div className="flex items-center justify-between">
                                <Label className="text-sm font-bold text-slate-700">レッスン日時 (最大4つ)</Label>
                                {slots.length < 4 && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setSlots([...slots, { date: slots[slots.length - 1]?.date || new Date(), startTime: '10:00', endTime: '11:00' }])}
                                        className="h-8 text-blue-600 border-blue-200 hover:bg-blue-50"
                                    >
                                        <PlusCircle className="w-3.5 h-3.5 mr-1" />
                                        枠を追加
                                    </Button>
                                )}
                            </div>

                            {slots.map((slot, index) => (
                                <div key={index} className="p-3 bg-slate-50 rounded-lg border border-slate-200 relative space-y-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-bold text-slate-500">枠 {index + 1}</span>
                                        {slots.length > 1 && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                onClick={() => setSlots(slots.filter((_, i) => i !== index))}
                                                className="h-6 w-6 text-red-400 hover:text-red-600 hover:bg-red-50"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </Button>
                                        )}
                                    </div>

                                    <div className="grid gap-2">
                                        <Label className="text-xs">日付</Label>
                                        <Popover>
                                            <PopoverTrigger asChild>
                                                <Button
                                                    variant={"outline"}
                                                    className={cn(
                                                        "w-full justify-start text-left font-normal bg-white h-9 text-sm",
                                                        !slot.date && "text-muted-foreground"
                                                    )}
                                                >
                                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                                    {slot.date ? format(slot.date, "yyyy年M月d日") : <span>日付を選択</span>}
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent className="w-auto p-0">
                                                <Calendar
                                                    mode="single"
                                                    selected={slot.date}
                                                    onSelect={(d) => setSlots(slots.map((s, i) => i === index ? { ...s, date: d } : s))}
                                                    initialFocus
                                                />
                                            </PopoverContent>
                                        </Popover>
                                    </div>

                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="grid gap-2">
                                            <Label className="text-xs">開始時間</Label>
                                            <div className="flex gap-1 items-center">
                                                <Select
                                                    value={slot.startTime.split(':')[0]}
                                                    onValueChange={(h) => setSlots(slots.map((s, i) => i === index ? { ...s, startTime: `${h}:${s.startTime.split(':')[1]}` } : s))}
                                                >
                                                    <SelectTrigger className="h-9 bg-white text-sm">
                                                        <SelectValue placeholder="時" />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {Array.from({ length: 24 }).map((_, i) => {
                                                            const h = i.toString().padStart(2, '0')
                                                            return <SelectItem key={h} value={h}>{h}</SelectItem>
                                                        })}
                                                    </SelectContent>
                                                </Select>
                                                <span className="text-xs font-bold">:</span>
                                                <Select
                                                    value={slot.startTime.split(':')[1]}
                                                    onValueChange={(m) => setSlots(slots.map((s, i) => i === index ? { ...s, startTime: `${s.startTime.split(':')[0]}:${m}` } : s))}
                                                >
                                                    <SelectTrigger className="h-9 bg-white text-sm">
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
                                            <Label className="text-xs">終了時間 (自動)</Label>
                                            <div className="flex h-9 w-full rounded-md border border-input bg-gray-100 px-3 py-2 text-sm shadow-sm items-center text-gray-500">
                                                {slot.endTime}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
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

                        <DialogFooter>
                            <Button type="submit" disabled={loading || checkingStatus}>
                                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                保存
                            </Button>
                        </DialogFooter>
                    </form>
                ) : (
                    <div className="py-6 space-y-6">
                        {/* Success View */}
                        <div className="bg-green-50 p-4 rounded-lg text-center space-y-2">
                            <div className="text-green-600 font-bold text-lg">登録完了</div>
                            <p className="text-sm text-green-700">
                                {isTrialMode
                                    ? '体験レッスンを登録しました。請求管理から承認を行ってください。'
                                    : (isGoogleLinked 
                                        ? 'スケジュールを保存し、Googleカレンダーに自動同期しました。'
                                        : 'スケジュールを保存しました。')}
                            </p>
                        </div>

                        {/* カレンダーアプリ手動追加ボタン（Google / Apple・Outlook） */}
                        {createdEventUrl && createdEventUrl !== 'success' && (
                            <div className="flex flex-col items-center gap-2.5 p-4 border rounded-xl bg-slate-50">
                                <p className="text-xs text-slate-500 font-medium">ご自身のカレンダーアプリに追加する</p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                                    <Button asChild className="w-full bg-white text-slate-700 border hover:bg-slate-50 shadow-sm gap-2 text-xs">
                                        <a href={createdEventUrl} target="_blank" rel="noopener noreferrer">
                                            <CalendarIcon className="w-4 h-4 text-blue-500 shrink-0" />
                                            Googleカレンダー
                                            <ExternalLinkIcon className="w-3 h-3 text-slate-400 shrink-0" />
                                        </a>
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="w-full bg-white text-slate-700 border hover:bg-slate-50 shadow-sm gap-2 text-xs"
                                        onClick={() => {
                                            const firstSlot = slots[0]
                                            if (!firstSlot || !firstSlot.date) return
                                            const startDt = new Date(firstSlot.date)
                                            const [sh, sm] = firstSlot.startTime.split(':').map(Number)
                                            startDt.setHours(sh, sm, 0)
                                            const endDt = new Date(firstSlot.date)
                                            const [eh, em] = firstSlot.endTime.split(':').map(Number)
                                            endDt.setHours(eh, em, 0)
                                            downloadSingleEventIcs({
                                                id: `new-${Date.now()}`,
                                                summary: title,
                                                location: location || '',
                                                description: notes || '',
                                                startTime: startDt,
                                                endTime: endDt,
                                            })
                                        }}
                                    >
                                        <Download className="w-4 h-4 text-sky-600 shrink-0" />
                                        Apple / Outlook (.ics)
                                    </Button>
                                </div>
                            </div>
                        )}

                        <div className="pt-4 flex justify-center">
                            <Button variant="outline" onClick={handleClose}>
                                閉じる
                            </Button>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog >
    )
}
