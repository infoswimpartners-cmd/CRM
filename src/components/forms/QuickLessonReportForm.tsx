'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import * as z from 'zod'
import { format, parse } from 'date-fns'
import { ja } from 'date-fns/locale'
import {
    CalendarIcon,
    CheckCircle2,
    Loader2,
    MapPin,
    Package,
    Ticket,
    User,
    Video,
    Clock,
    LogIn,
} from 'lucide-react'

import { submitQuickLessonReport } from '@/actions/report'
import type { QuickReportInitialData } from '@/lib/quick-report'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Badge } from '@/components/ui/badge'
import {
    Form,
    FormControl,
    FormDescription,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from '@/components/ui/form'
import { Textarea } from '@/components/ui/textarea'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import { LocationSelect } from './LocationSelect'

const quickFormSchema = z.object({
    lesson_date: z.date({
        message: 'レッスン日時は必須です',
    }),
    lesson_master_id: z.string().min(1, 'レッスンの種類を選択してください'),
    location: z.string().min(1, '場所は必須です'),
    attendance_type: z.enum(['both', 'student1', 'student2']),
    menu_description: z.string().optional(),
    coach_comment: z.string().optional(),
})

type QuickFormValues = z.infer<typeof quickFormSchema>

interface QuickLessonReportFormProps {
    initialData: QuickReportInitialData
}

/**
 * ISO日時を日本時間（JST）の表示文字列に整形
 */
function formatScheduleDateTimeJst(startIso: string, endIso: string | null): string {
    try {
        const start = new Date(startIso)
        if (isNaN(start.getTime())) return ''
        const dateFormatter = new Intl.DateTimeFormat('ja-JP', {
            timeZone: 'Asia/Tokyo',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            weekday: 'short',
        })
        const timeFormatter = new Intl.DateTimeFormat('ja-JP', {
            timeZone: 'Asia/Tokyo',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        })
        const datePart = dateFormatter.format(start)
        const startPart = timeFormatter.format(start)
        if (endIso) {
            const end = new Date(endIso)
            if (!isNaN(end.getTime())) {
                return `${datePart} ${startPart}〜${timeFormatter.format(end)}`
            }
        }
        return `${datePart} ${startPart}`
    } catch {
        return ''
    }
}

export function QuickLessonReportForm({ initialData }: QuickLessonReportFormProps) {
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [isCancellation, setIsCancellation] = useState(false)
    const [submittedResult, setSubmittedResult] = useState<{
        status: 'submitted' | 'already_reported'
        lessonId?: string
        studentName: string
        lessonDateText: string
        location: string
        lessonTypeName: string
    } | null>(null)

    const initialDateObj = useMemo(
        () => parse(initialData.lessonDateStr, 'yyyy-MM-dd', new Date()),
        [initialData.lessonDateStr]
    )

    // 前日にリンクを開いた際もスケジュール予定日を選択可能にするための上限日
    const maxSelectableDate = useMemo(() => {
        const todayEnd = new Date()
        todayEnd.setHours(23, 59, 59, 999)
        const schedEnd = new Date(initialDateObj)
        schedEnd.setHours(23, 59, 59, 999)
        return todayEnd.getTime() >= schedEnd.getTime() ? todayEnd : schedEnd
    }, [initialDateObj])

    const form = useForm<QuickFormValues>({
        resolver: zodResolver(quickFormSchema) as any,
        defaultValues: {
            lesson_date: initialDateObj,
            lesson_master_id: initialData.initialLessonMasterId || '',
            location: initialData.location || '',
            attendance_type: initialData.attendanceType || 'both',
            menu_description: '',
            coach_comment: '',
        },
    })

    const displayMasters = useMemo(() => {
        if (initialData.restrictedLessonIds && initialData.restrictedLessonIds.length > 0) {
            return initialData.lessonMasters.filter((m) =>
                initialData.restrictedLessonIds!.includes(m.id)
            )
        }
        return initialData.lessonMasters
    }, [initialData.lessonMasters, initialData.restrictedLessonIds])

    const attendanceType = form.watch('attendance_type')
    const currentStudentDisplayName = useMemo(() => {
        const { fullName, secondStudentName } = initialData.student
        if (!secondStudentName) return fullName
        if (attendanceType === 'student2') return secondStudentName
        if (attendanceType === 'student1') return fullName
        return `${fullName} & ${secondStudentName}`
    }, [initialData.student, attendanceType])

    const scheduleDateTimeText = useMemo(
        () => formatScheduleDateTimeJst(initialData.startTime, initialData.endTime),
        [initialData.startTime, initialData.endTime]
    )

    const handleToggleCancellation = () => {
        const next = !isCancellation
        setIsCancellation(next)
        if (next) {
            form.setValue('location', 'キャンセル', { shouldValidate: true })
            form.setValue('menu_description', '前日12時以降のキャンセル')
            form.setValue('coach_comment', '')
            if (!form.getValues('lesson_date')) {
                form.setValue('lesson_date', initialDateObj)
            }
        } else {
            form.setValue('location', initialData.location || '', { shouldValidate: true })
            form.setValue('menu_description', '')
            form.setValue('coach_comment', '')
        }
    }

    async function onSubmit(values: QuickFormValues) {
        setIsSubmitting(true)
        try {
            const lessonDateStr = format(values.lesson_date, 'yyyy-MM-dd')
            const result = await submitQuickLessonReport({
                token: initialData.token,
                lesson_date: lessonDateStr,
                lesson_master_id: values.lesson_master_id,
                location: values.location,
                attendance_type: values.attendance_type,
                menu_description: values.menu_description,
                coach_comment: values.coach_comment,
                is_cancellation: isCancellation,
            })

            const masterName =
                initialData.lessonMasters.find((m) => m.id === values.lesson_master_id)?.name ||
                'レッスン'

            if (result.alreadyReported) {
                toast.info('このレッスンはすでに報告済みです。')
                setSubmittedResult({
                    status: 'already_reported',
                    studentName: currentStudentDisplayName,
                    lessonDateText: format(values.lesson_date, 'yyyy年M月d日(E)', { locale: ja }),
                    location: isCancellation ? 'キャンセル' : values.location,
                    lessonTypeName: masterName,
                })
                return
            }

            if (!result.success) {
                throw new Error(result.error || '送信に失敗しました')
            }

            toast.success('レッスン報告を送信しました！')
            setSubmittedResult({
                status: 'submitted',
                lessonId: result.lessonId,
                studentName: currentStudentDisplayName,
                lessonDateText: format(values.lesson_date, 'yyyy年M月d日(E)', { locale: ja }),
                location: isCancellation ? 'キャンセル' : values.location,
                lessonTypeName: masterName,
            })
            window.scrollTo({ top: 0, behavior: 'smooth' })
        } catch (error: any) {
            console.error('[QuickLessonReportForm] Submit error:', error)
            toast.error(error?.message || '送信に失敗しました。もう一度お試しください。')
        } finally {
            setIsSubmitting(false)
        }
    }

    if (submittedResult) {
        const isAlready = submittedResult.status === 'already_reported'
        return (
            <div className="space-y-6 py-2">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 text-center space-y-3 overflow-hidden">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100">
                        <CheckCircle2 className="h-7 w-7 text-emerald-600 shrink-0" />
                    </div>
                    <div className="space-y-1">
                        <h2 className="text-lg font-bold text-emerald-950">
                            {isAlready ? 'すでに報告済みです' : 'レッスン報告が完了しました'}
                        </h2>
                        <p className="text-xs sm:text-sm text-emerald-800 leading-relaxed">
                            {isAlready
                                ? 'このレッスンはすでに登録済みのため、重複登録は行われていません。'
                                : 'ご報告ありがとうございます。コーチ専用チャットにも受付控えを送信しました。'}
                        </p>
                    </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2.5 text-sm overflow-hidden">
                    <p className="text-xs font-bold text-slate-500">報告内容サマリー</p>
                    <div className="space-y-1.5 text-slate-700">
                        <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                            <span className="text-xs text-slate-500">生徒名</span>
                            <span className="font-semibold break-words">{submittedResult.studentName} 様</span>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                            <span className="text-xs text-slate-500">日時</span>
                            <span className="font-medium">{submittedResult.lessonDateText}</span>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                            <span className="text-xs text-slate-500">場所</span>
                            <span className="font-medium break-words">{submittedResult.location}</span>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:justify-between gap-0.5">
                            <span className="text-xs text-slate-500">種別</span>
                            <span className="font-medium break-words">{submittedResult.lessonTypeName}</span>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                    {submittedResult.lessonId && (
                        <Button asChild variant="outline" className="w-full h-11 text-xs sm:text-sm">
                            <Link href={`/coach/lessons/${submittedResult.lessonId}/media`}>
                                <Video className="mr-2 h-4 w-4 shrink-0" />
                                動画・写真を追加する（要ログイン）
                            </Link>
                        </Button>
                    )}
                    <Button asChild variant="ghost" className="w-full h-11 text-xs sm:text-sm text-slate-600">
                        <Link href="/login">
                            <LogIn className="mr-2 h-4 w-4 shrink-0" />
                            管理画面にログインする
                        </Link>
                    </Button>
                </div>
            </div>
        )
    }

    const usage = initialData.usageStatus

    return (
        <div className="space-y-6">
            {/* 対象レッスン確認カード */}
            <div className="rounded-xl border border-cyan-200/80 bg-cyan-50/50 p-4 space-y-3 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-cyan-900">対象レッスン（自動入力済み）</span>
                    <Badge
                        variant="outline"
                        className="bg-white text-cyan-800 border-cyan-200 text-[11px] font-semibold"
                    >
                        担当: {initialData.coachName}
                    </Badge>
                </div>

                <div className="space-y-2 text-sm text-slate-800">
                    <div className="flex items-start gap-2 min-w-0">
                        <User className="h-4 w-4 text-cyan-700 mt-0.5 shrink-0" />
                        <div className="min-w-0 flex-1">
                            <span className="text-xs text-slate-500 block">生徒名</span>
                            <span className="font-bold text-base break-words">
                                {currentStudentDisplayName} 様
                            </span>
                        </div>
                    </div>

                    {scheduleDateTimeText && (
                        <div className="flex items-start gap-2 min-w-0">
                            <Clock className="h-4 w-4 text-cyan-700 mt-0.5 shrink-0" />
                            <div className="min-w-0 flex-1">
                                <span className="text-xs text-slate-500 block">予定日時</span>
                                <span className="font-medium break-words">{scheduleDateTimeText}</span>
                            </div>
                        </div>
                    )}

                    {initialData.location && (
                        <div className="flex items-start gap-2 min-w-0">
                            <MapPin className="h-4 w-4 text-cyan-700 mt-0.5 shrink-0" />
                            <div className="min-w-0 flex-1">
                                <span className="text-xs text-slate-500 block">予定場所</span>
                                <span className="font-medium break-words">{initialData.location}</span>
                            </div>
                        </div>
                    )}
                </div>

                {/* 受講状況カード */}
                {usage?.isPackage ? (
                    <div className="p-3 bg-indigo-50/90 border border-indigo-200 rounded-lg space-y-1.5 overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                                <Package className="w-4 h-4 text-indigo-600 shrink-0" />
                                パッケージ受講状況
                            </span>
                            <Badge
                                variant="outline"
                                className="border-indigo-300 text-indigo-700 bg-white text-[10px] font-semibold"
                            >
                                全 {usage.packageTotalCount || 12} 回
                            </Badge>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="text-[11px] text-indigo-700 font-medium min-w-0 flex-1 truncate">
                                {usage.membershipName || 'パッケージプラン'}
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                                <div className="text-right">
                                    <span className="text-[10px] text-slate-500 block leading-none font-semibold">
                                        消化済
                                    </span>
                                    <span className="text-sm font-bold text-slate-800">
                                        {usage.packageUsedCount}
                                        <span className="text-[10px] text-slate-500">
                                            /{usage.packageTotalCount}回
                                        </span>
                                    </span>
                                </div>
                                <div className="text-right pl-3 border-l border-indigo-200">
                                    <span className="text-[10px] text-emerald-700 block leading-none font-bold">
                                        残り
                                    </span>
                                    <span className="text-base font-black text-emerald-700">
                                        {usage.packageRemainingCount}
                                        <span className="text-[10px] font-bold">回</span>
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                ) : usage && !usage.isPackage && usage.limit && usage.limit > 0 ? (
                    <div className="p-2.5 bg-blue-50/90 border border-blue-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs overflow-hidden">
                        <div className="space-y-0.5 min-w-0 flex-1">
                            <div className="font-bold text-blue-900 text-xs truncate">
                                {usage.membershipName}
                            </div>
                            <div className="text-[11px] text-blue-700">
                                今月の利用状況: {usage.count} / {usage.limit} 回
                            </div>
                        </div>
                        {usage.currentTickets && usage.currentTickets > 0 ? (
                            <Badge
                                variant="outline"
                                className="text-emerald-700 bg-white border-emerald-200 text-[10px] font-bold shrink-0"
                            >
                                <Ticket className="w-3 h-3 mr-1 shrink-0" />
                                振替残: {usage.currentTickets}回
                            </Badge>
                        ) : null}
                    </div>
                ) : null}
            </div>

            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                    {/* 2名レッスンの場合のみ出席区分 */}
                    {initialData.student.isTwoPersonLesson && (
                        <FormField
                            control={form.control as any}
                            name="attendance_type"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>出席区分</FormLabel>
                                    <Select onValueChange={field.onChange} value={field.value}>
                                        <FormControl>
                                            <SelectTrigger className="w-full h-12 text-base md:text-sm">
                                                <SelectValue placeholder="出席区分を選択" />
                                            </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                            <SelectItem value="both">2名とも出席 (ペア)</SelectItem>
                                            <SelectItem value="student1">
                                                {initialData.student.fullName || '1人目'} のみ出席 (単体)
                                            </SelectItem>
                                            <SelectItem value="student2">
                                                {initialData.student.secondStudentName || '2人目'} のみ出席 (単体)
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                    )}

                    {/* レッスンの種類 */}
                    <FormField
                        control={form.control as any}
                        name="lesson_master_id"
                        render={({ field }) => (
                            <FormItem>
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                                    <FormLabel>レッスンの種類</FormLabel>
                                    {displayMasters.length === 1 && (
                                        <span className="text-[10px] font-normal text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded w-fit">
                                            プランに合わせて自動選択済み
                                        </span>
                                    )}
                                </div>
                                <Select onValueChange={field.onChange} value={field.value}>
                                    <FormControl>
                                        <SelectTrigger className="w-full h-12 text-base md:text-sm overflow-hidden">
                                            <div className="truncate w-full text-left">
                                                <SelectValue placeholder="レッスンを選択" />
                                            </div>
                                        </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                        {displayMasters.map((master) => (
                                            <SelectItem
                                                key={master.id}
                                                value={master.id}
                                                className="py-3 text-base md:text-sm"
                                            >
                                                {master.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                        )}
                    />

                    {/* キャンセル報告トグル */}
                    <div className="py-2 border-y border-slate-100">
                        <div className="flex flex-col gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                className={cn(
                                    'w-full sm:w-auto px-4 py-3 h-auto min-h-11 font-bold text-xs sm:text-sm leading-snug whitespace-normal text-center transition-colors',
                                    isCancellation
                                        ? 'bg-red-50 text-red-600 border-red-200 hover:bg-red-100 hover:text-red-700'
                                        : 'text-slate-600 hover:bg-slate-100'
                                )}
                                onClick={handleToggleCancellation}
                            >
                                {isCancellation
                                    ? 'キャンセル報告モード（クリックで解除）'
                                    : 'キャンセルの報告（入力項目の免除）'}
                            </Button>
                            <p className="text-xs sm:text-sm font-bold text-red-500">
                                ※注意事項：前日12時以降のキャンセルのみ適応
                            </p>
                        </div>
                    </div>

                    {/* 詳細入力欄（キャンセル時は非表示） */}
                    <div className={cn('space-y-6', isCancellation && 'hidden')}>
                        <FormField
                            control={form.control as any}
                            name="lesson_date"
                            render={({ field }) => (
                                <FormItem className="flex flex-col">
                                    <FormLabel>日時</FormLabel>
                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <FormControl>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    className={cn(
                                                        'w-full pl-3 text-left font-normal h-12 text-base md:text-sm',
                                                        !field.value && 'text-muted-foreground'
                                                    )}
                                                >
                                                    {field.value ? (
                                                        format(field.value, 'PPP', { locale: ja })
                                                    ) : (
                                                        <span>日付を選択</span>
                                                    )}
                                                    <CalendarIcon className="ml-auto h-4 w-4 opacity-50 shrink-0" />
                                                </Button>
                                            </FormControl>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-auto p-0" align="start">
                                            <Calendar
                                                mode="single"
                                                selected={field.value}
                                                onSelect={field.onChange}
                                                disabled={(date) =>
                                                    date > maxSelectableDate ||
                                                    date < new Date('1900-01-01')
                                                }
                                                initialFocus
                                                locale={ja}
                                            />
                                        </PopoverContent>
                                    </Popover>
                                    <FormDescription className="text-xs">
                                        レッスン実施日を確認・選択してください。
                                    </FormDescription>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />

                        <FormField
                            control={form.control as any}
                            name="location"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>場所</FormLabel>
                                    <FormControl>
                                        <LocationSelect
                                            value={field.value}
                                            onChange={field.onChange}
                                            initialFacilities={initialData.facilities}
                                        />
                                    </FormControl>
                                    <FormDescription className="text-xs">
                                        登録済みの施設マスタから場所を選択してください。
                                    </FormDescription>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />

                        {/* レッスン内容（社内記録） */}
                        <FormField
                            control={form.control as any}
                            name="menu_description"
                            render={({ field }) => (
                                <FormItem>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <FormLabel className="font-bold text-slate-800">
                                            レッスン内容
                                        </FormLabel>
                                        <Badge
                                            variant="outline"
                                            className="text-[10px] bg-slate-50 text-slate-600 border-slate-200 font-semibold"
                                        >
                                            カルテ用・社内記録（生徒非公開）
                                        </Badge>
                                    </div>
                                    <FormControl>
                                        <Textarea
                                            placeholder={`【カルテ記入例】\n・水慣れ、けのび、バタ足 5m×4本\n・クロールの呼吸・腕回しのフォーム確認\n・呼吸時に右肩が下がる傾向あり。次回重点指導。`}
                                            className="resize-none min-h-[130px] leading-relaxed text-base md:text-sm placeholder:text-slate-400"
                                            {...field}
                                        />
                                    </FormControl>
                                    <FormDescription className="text-xs text-slate-400">
                                        ※ コーチ・管理者のみが確認できるカルテ・受講履歴に記録されます（生徒様には表示されません）。
                                    </FormDescription>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />

                        {/* お客様へのフィードバック（任意・LINE自動送信） */}
                        <FormField
                            control={form.control as any}
                            name="coach_comment"
                            render={({ field }) => (
                                <FormItem>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <FormLabel className="font-bold text-slate-800">
                                            お客様へのフィードバック
                                        </FormLabel>
                                        <span className="text-xs text-slate-400 font-normal">（任意）</span>
                                        <Badge
                                            variant="secondary"
                                            className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold"
                                        >
                                            カルテ反映・LINE自動送信
                                        </Badge>
                                    </div>
                                    <FormControl>
                                        <Textarea
                                            placeholder={`【お客様へのフィードバック記入例】\n本日はレッスンへのご参加ありがとうございました！\n息継ぎの際に頭が上がりすぎず、とても綺麗な姿勢をキープして泳げるようになりました！\n次回はこの調子でキックのリズムを保ちながら楽しく練習していきましょう！`}
                                            className="resize-none min-h-[150px] leading-relaxed text-base md:text-sm placeholder:text-slate-400"
                                            {...field}
                                        />
                                    </FormControl>
                                    <FormDescription className="text-xs text-slate-400">
                                        ※ 任意項目です。入力した場合のみ、カルテに記録されLINE連携済みの生徒・保護者様へメッセージとして自動送信されます（未入力でも送信可能です）。
                                    </FormDescription>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                    </div>

                    <Button
                        type="submit"
                        className="w-full h-12 px-4 text-sm sm:text-base font-bold"
                        disabled={isSubmitting}
                    >
                        {isSubmitting ? (
                            <>
                                <Loader2 className="mr-2 h-4 w-4 animate-spin shrink-0" />
                                送信中...
                            </>
                        ) : (
                            'レッスン報告を送信する'
                        )}
                    </Button>
                </form>
            </Form>
        </div>
    )
}
