'use client'

import { useState, useRef, type KeyboardEvent } from 'react'
import {
    Calendar,
    CheckCircle2,
    Clock,
    FileText,
    History,
    MapPin,
    MessageCircle,
    ShieldAlert,
    Sparkles,
    User,
    User2,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { QuickStudentChartData } from '@/lib/quick-coach-view'
import { cn } from '@/lib/utils'

type StudentChartTab = 'chart' | 'history'

interface QuickStudentChartViewProps {
    data: QuickStudentChartData
    initialTab?: StudentChartTab
}

/**
 * ISO日時を日本時間（JST）の日付＋時間帯表示へ整形
 */
function formatDateTimeRangeJst(startIso: string, endIso: string | null): string {
    try {
        const start = new Date(startIso)
        if (isNaN(start.getTime())) return ''
        const datePart = new Intl.DateTimeFormat('ja-JP', {
            timeZone: 'Asia/Tokyo',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            weekday: 'short',
        }).format(start)
        const timeFormatter = new Intl.DateTimeFormat('ja-JP', {
            timeZone: 'Asia/Tokyo',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        })
        const startTimePart = timeFormatter.format(start)
        if (endIso) {
            const end = new Date(endIso)
            if (!isNaN(end.getTime())) {
                return `${datePart} ${startTimePart}〜${timeFormatter.format(end)}`
            }
        }
        return `${datePart} ${startTimePart}`
    } catch {
        return ''
    }
}

/**
 * ISO日時を日本時間（JST）の日付のみへ整形
 */
function formatDateJst(dateInput: string): string {
    try {
        const d = new Date(dateInput)
        if (isNaN(d.getTime())) return dateInput
        return new Intl.DateTimeFormat('ja-JP', {
            timeZone: 'Asia/Tokyo',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            weekday: 'short',
        }).format(d)
    } catch {
        return dateInput
    }
}

function formatAgeAndGrade(age: number | null, gradeLabel: string | null): string | null {
    if (age === null && !gradeLabel) return null
    if (age !== null && gradeLabel) return `${age}歳（${gradeLabel}）`
    if (age !== null) return `${age}歳`
    return gradeLabel
}

export function QuickStudentChartView({ data, initialTab = 'chart' }: QuickStudentChartViewProps) {
    const [activeTab, setActiveTab] = useState<StudentChartTab>(initialTab)
    const chartTabRef = useRef<HTMLButtonElement>(null)
    const historyTabRef = useRef<HTMLButtonElement>(null)

    const { student, targetSchedule, counseling, lessons, upcomingOwnSchedules } = data

    const primaryAgeGrade = formatAgeAndGrade(student.age, student.gradeLabel)
    const secondAgeGrade = formatAgeAndGrade(student.secondStudentAge, student.secondStudentGradeLabel)

    const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
            e.preventDefault()
            const nextTab: StudentChartTab =
                e.key === 'Home'
                    ? 'chart'
                    : e.key === 'End'
                      ? 'history'
                      : activeTab === 'chart'
                        ? 'history'
                        : 'chart'
            setActiveTab(nextTab)
            if (nextTab === 'chart') {
                chartTabRef.current?.focus()
            } else {
                historyTabRef.current?.focus()
            }
        }
    }

    return (
        <div className="space-y-4 sm:space-y-5 min-w-0">
            {/* 対象レッスン予定サマリー */}
            <Card className="overflow-hidden border-sky-200/80 bg-gradient-to-br from-sky-50/80 via-white to-white shadow-xs">
                <CardHeader className="p-4 sm:p-5 pb-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-sky-100 text-sky-700 shrink-0">
                                <Calendar className="h-4 w-4 shrink-0" />
                            </span>
                            <CardTitle className="text-sm sm:text-base font-bold text-slate-900 truncate">
                                対象レッスン予定
                            </CardTitle>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {targetSchedule.isReported ? (
                                <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-100 text-[11px] whitespace-nowrap">
                                    <CheckCircle2 className="mr-1 h-3 w-3 shrink-0" />
                                    報告済み
                                </Badge>
                            ) : (
                                <Badge variant="outline" className="bg-white text-sky-700 border-sky-200 text-[11px] whitespace-nowrap">
                                    レッスン予定
                                </Badge>
                            )}
                            {targetSchedule.lessonTypeName && (
                                <Badge
                                    variant="outline"
                                    className="bg-white text-slate-700 border-slate-200 text-[11px] max-w-full whitespace-normal sm:whitespace-nowrap break-words"
                                >
                                    {targetSchedule.lessonTypeName}
                                </Badge>
                            )}
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-4 sm:p-5 pt-0">
                    <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-2 text-xs sm:text-sm">
                        <div className="flex items-start gap-2 text-slate-800 min-w-0">
                            <Clock className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
                            <span className="font-semibold tabular-nums break-words">
                                {formatDateTimeRangeJst(targetSchedule.startTime, targetSchedule.endTime)}
                            </span>
                        </div>
                        <div className="flex items-start gap-2 text-slate-700 min-w-0">
                            <MapPin className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
                            <span className="break-words">{targetSchedule.location}</span>
                        </div>
                        <div className="flex items-start gap-2 text-slate-700 min-w-0">
                            <User className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
                            <span className="break-words">
                                受講：{targetSchedule.attendeeDisplayName} 様（担当：{data.coachName}）
                            </span>
                        </div>
                        {targetSchedule.notes && (
                            <div className="pt-2 mt-2 border-t border-slate-100">
                                <p className="text-[11px] font-bold text-slate-500 mb-1">連絡事項・予定メモ</p>
                                <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap break-words leading-relaxed">
                                    {targetSchedule.notes}
                                </p>
                            </div>
                        )}
                    </div>
                </CardContent>
            </Card>

            {/* 生徒プロフィール（指導に必要な最小情報のみ・生年月日／連絡先／契約詳細は非表示） */}
            <Card className="overflow-hidden border-slate-200/80 shadow-xs">
                <CardContent className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <Badge
                            variant="outline"
                            className={cn(
                                'text-[11px] font-semibold whitespace-nowrap shrink-0',
                                student.isTrial
                                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                                    : 'border-sky-200 bg-sky-50 text-sky-800'
                            )}
                        >
                            {student.isTrial ? '体験レッスン' : '継続会員'}
                        </Badge>
                        {student.isTwoPersonLesson && (
                            <Badge className="bg-blue-600 text-white border-none text-[11px] whitespace-nowrap shrink-0">
                                2人同時レッスン
                            </Badge>
                        )}
                    </div>

                    <div className={cn('grid gap-3', student.secondStudentName ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
                        {/* 1人目 */}
                        <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 space-y-2 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                                {student.secondStudentName && (
                                    <Badge variant="outline" className="bg-white text-slate-600 border-slate-200 text-[11px] whitespace-nowrap shrink-0">
                                        1人目
                                    </Badge>
                                )}
                                <div className="min-w-0 flex-1">
                                    <h1 className="text-lg sm:text-xl font-bold text-slate-900 break-words leading-tight">
                                        {student.fullName} 様
                                    </h1>
                                    {student.fullNameKana && (
                                        <p className="text-xs text-slate-500 mt-0.5 break-words">{student.fullNameKana}</p>
                                    )}
                                </div>
                            </div>
                            {(student.gender || primaryAgeGrade) && (
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
                                    {student.gender && (
                                        <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                            <User2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                            {student.gender}
                                        </span>
                                    )}
                                    {primaryAgeGrade && (
                                        <span className="font-medium text-slate-700 whitespace-nowrap tabular-nums">
                                            {primaryAgeGrade}
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* 2人目 */}
                        {student.secondStudentName && (
                            <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-3.5 space-y-2 min-w-0">
                                <div className="flex items-center gap-2 min-w-0">
                                    <Badge variant="outline" className="bg-white text-blue-700 border-blue-200 text-[11px] whitespace-nowrap shrink-0">
                                        2人目
                                    </Badge>
                                    <div className="min-w-0 flex-1">
                                        <h2 className="text-lg sm:text-xl font-bold text-slate-900 break-words leading-tight">
                                            {student.secondStudentName} 様
                                        </h2>
                                        {student.secondStudentNameKana && (
                                            <p className="text-xs text-slate-500 mt-0.5 break-words">
                                                {student.secondStudentNameKana}
                                            </p>
                                        )}
                                    </div>
                                </div>
                                {(student.secondStudentGender || secondAgeGrade) && (
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
                                        {student.secondStudentGender && (
                                            <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                                <User2 className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                                                {student.secondStudentGender}
                                            </span>
                                        )}
                                        {secondAgeGrade && (
                                            <span className="font-medium text-slate-700 whitespace-nowrap tabular-nums">
                                                {secondAgeGrade}
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </CardContent>
            </Card>

            {/* タブ切り替え（カルテ・メモ / レッスン履歴） */}
            <div className="space-y-4">
                <div
                    role="tablist"
                    aria-label="生徒カルテとレッスン履歴の切り替え"
                    onKeyDown={handleTabKeyDown}
                    className="grid grid-cols-2 rounded-xl bg-slate-200/70 p-1 gap-1"
                >
                    <button
                        ref={chartTabRef}
                        type="button"
                        role="tab"
                        id="quick-tab-chart"
                        aria-selected={activeTab === 'chart'}
                        tabIndex={activeTab === 'chart' ? 0 : -1}
                        onClick={() => setActiveTab('chart')}
                        className={cn(
                            'relative flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600',
                            activeTab === 'chart'
                                ? 'bg-white text-sky-700 shadow-xs after:content-[""] after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-sky-600'
                                : 'text-slate-600 hover:text-slate-900'
                        )}
                    >
                        <FileText className="h-4 w-4 shrink-0" />
                        <span>カルテ・メモ</span>
                    </button>
                    <button
                        ref={historyTabRef}
                        type="button"
                        role="tab"
                        id="quick-tab-history"
                        aria-selected={activeTab === 'history'}
                        tabIndex={activeTab === 'history' ? 0 : -1}
                        onClick={() => setActiveTab('history')}
                        className={cn(
                            'relative flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600',
                            activeTab === 'history'
                                ? 'bg-white text-sky-700 shadow-xs after:content-[""] after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-sky-600'
                                : 'text-slate-600 hover:text-slate-900'
                        )}
                    >
                        <History className="h-4 w-4 shrink-0" />
                        <span>レッスン履歴</span>
                        <span className="ml-0.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                            {lessons.length}
                        </span>
                    </button>
                </div>

                {/* タブパネル1: カルテ・カウンセリング */}
                <div
                    role="tabpanel"
                    aria-labelledby="quick-tab-chart"
                    hidden={activeTab !== 'chart'}
                    tabIndex={activeTab === 'chart' ? 0 : -1}
                >
                    <div className="space-y-4">
                        {/* カウンセリング内容 */}
                        <Card className="overflow-hidden border-slate-200/80 shadow-xs">
                            <CardHeader className="p-4 sm:p-5 pb-2">
                                <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2 text-slate-900">
                                    <span className="w-1.5 h-5 bg-cyan-500 rounded-full shrink-0" />
                                    カウンセリング内容
                                </CardTitle>
                                <CardDescription className="text-xs">
                                    初回ヒアリング・水泳経験・目標・安全配慮事項
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="p-4 sm:p-5 pt-2 space-y-3">
                                <div className="space-y-1">
                                    <p className="text-xs font-bold text-slate-500">水泳経験</p>
                                    <div className="rounded-lg border border-slate-200/70 bg-slate-50/70 p-3 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                                        {counseling.swimmingExperience || (
                                            <span className="text-slate-400 italic">未登録</span>
                                        )}
                                    </div>
                                </div>
                                <div className="space-y-1">
                                    <p className="text-xs font-bold text-slate-500">目標</p>
                                    <div className="rounded-lg border border-slate-200/70 bg-slate-50/70 p-3 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                                        {counseling.goals || (
                                            <span className="text-slate-400 italic">未登録</span>
                                        )}
                                    </div>
                                </div>
                                <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <p className="text-xs font-bold text-slate-500">既往歴・健康状態</p>
                                        <span className="inline-flex items-center gap-1 rounded bg-rose-50 border border-rose-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 whitespace-nowrap">
                                            <ShieldAlert className="h-3 w-3 shrink-0" />
                                            安全配慮情報・社外秘
                                        </span>
                                    </div>
                                    <div className="rounded-lg border border-rose-100 bg-rose-50/30 p-3 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                                        {counseling.healthConditions || (
                                            <span className="text-slate-400 italic">未登録</span>
                                        )}
                                    </div>
                                </div>
                            </CardContent>
                        </Card>

                        {/* カルテ・指導メモ */}
                        <Card className="overflow-hidden border-slate-200/80 shadow-xs">
                            <CardHeader className="p-4 sm:p-5 pb-2">
                                <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2 text-slate-900">
                                    <span className="w-1.5 h-5 bg-blue-500 rounded-full shrink-0" />
                                    カルテ・備考
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="p-4 sm:p-5 pt-2">
                                <div className="rounded-lg border border-slate-200/70 bg-slate-50/70 p-3.5 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed min-h-[72px]">
                                    {student.notes || (
                                        <span className="text-slate-400 italic">カルテ・備考は登録されていません。</span>
                                    )}
                                </div>
                            </CardContent>
                        </Card>

                        {/* 直近の前回レッスン記録ハイライト */}
                        {lessons.length > 0 && (
                            <Card className="overflow-hidden border-slate-200/80 shadow-xs">
                                <CardHeader className="p-4 sm:p-5 pb-2">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                        <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2 text-slate-900">
                                            <span className="w-1.5 h-5 bg-emerald-500 rounded-full shrink-0" />
                                            最新のレッスン記録
                                        </CardTitle>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => setActiveTab('history')}
                                            className="self-start sm:self-auto h-8 px-2.5 text-xs font-semibold text-sky-700 hover:text-sky-800 hover:bg-sky-50 whitespace-nowrap"
                                        >
                                            全{lessons.length}件の履歴を見る
                                        </Button>
                                    </div>
                                </CardHeader>
                                <CardContent className="p-4 sm:p-5 pt-2">
                                    <LessonHistoryRecordCard lesson={lessons[0]} />
                                </CardContent>
                            </Card>
                        )}

                        {/* 自分の担当する今後の予定のみ */}
                        {upcomingOwnSchedules.length > 0 && (
                            <Card className="overflow-hidden border-slate-200/80 shadow-xs">
                                <CardHeader className="p-4 sm:p-5 pb-2">
                                    <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2 text-slate-900">
                                        <span className="w-1.5 h-5 bg-purple-500 rounded-full shrink-0" />
                                        今後の担当予定（{upcomingOwnSchedules.length}件）
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="p-4 sm:p-5 pt-2 space-y-2.5">
                                    {upcomingOwnSchedules.map((sched) => (
                                        <div
                                            key={sched.id}
                                            className={cn(
                                                'rounded-xl border p-3 space-y-1.5 text-xs sm:text-sm',
                                                sched.isTargetSchedule
                                                    ? 'border-sky-300 bg-sky-50/60'
                                                    : 'border-slate-200/80 bg-white'
                                            )}
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                                                <span className="font-bold text-slate-900 tabular-nums">
                                                    {formatDateTimeRangeJst(sched.startTime, sched.endTime)}
                                                </span>
                                                {sched.isTargetSchedule && (
                                                    <Badge className="bg-sky-600 text-white border-none text-[10px] whitespace-nowrap">
                                                        今回の予定
                                                    </Badge>
                                                )}
                                            </div>
                                            {sched.location && (
                                                <div className="text-xs text-slate-600 inline-flex items-center gap-1">
                                                    <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                                    <span className="break-words">{sched.location}</span>
                                                </div>
                                            )}
                                            {sched.notes && (
                                                <p className="text-xs text-slate-600 bg-slate-50 rounded-md p-2 whitespace-pre-wrap break-words">
                                                    {sched.notes}
                                                </p>
                                            )}
                                        </div>
                                    ))}
                                </CardContent>
                            </Card>
                        )}
                    </div>
                </div>

                {/* タブパネル2: レッスン履歴一覧 */}
                <div
                    role="tabpanel"
                    aria-labelledby="quick-tab-history"
                    hidden={activeTab !== 'history'}
                    tabIndex={activeTab === 'history' ? 0 : -1}
                >
                    <Card className="overflow-hidden border-slate-200/80 shadow-xs">
                        <CardHeader className="p-4 sm:p-5 pb-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2 text-slate-900">
                                    <span className="w-1.5 h-5 bg-sky-500 rounded-full shrink-0" />
                                    レッスン履歴
                                </CardTitle>
                                <span className="text-xs text-slate-500 font-medium tabular-nums">
                                    全 {lessons.length} 件（新しい順）
                                </span>
                            </div>
                            <CardDescription className="text-xs">
                                過去の練習メニュー・指導メモ・次回課題を確認できます
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="p-4 sm:p-5 pt-0">
                            {lessons.length === 0 ? (
                                <div className="text-center py-10 px-4 text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                                    <FileText className="h-9 w-9 mx-auto text-slate-300 mb-2.5" />
                                    <p className="text-sm font-medium text-slate-700">まだレッスン履歴がありません</p>
                                    <p className="text-xs text-slate-400 mt-1">
                                        初回レッスンまたは未報告のため、履歴は登録されていません。
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {lessons.map((lesson) => (
                                        <LessonHistoryRecordCard key={lesson.id} lesson={lesson} />
                                    ))}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white/80 p-3 text-[11px] text-slate-500 leading-relaxed text-center">
                本ページは担当コーチ専用の閲覧画面（社外秘・有効期限付き）です。
                <br className="hidden sm:inline" />
                URLの第三者への転送やスクリーンショットの外部共有はお控えください。
            </div>
        </div>
    )
}

function LessonHistoryRecordCard({ lesson }: { lesson: QuickStudentChartData['lessons'][number] }) {
    const hasDetails = Boolean(
        lesson.menuDescription?.trim() ||
            lesson.coachComment?.trim() ||
            lesson.feedbackGood?.trim() ||
            lesson.feedbackNext?.trim()
    )

    return (
        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 sm:p-4 space-y-3 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-sm sm:text-base font-bold text-slate-900 tabular-nums">
                        {formatDateJst(lesson.lessonDate)}
                    </span>
                    <Badge
                        variant="outline"
                        className="bg-slate-50 text-slate-700 border-slate-200 text-[11px] font-medium max-w-full whitespace-normal sm:whitespace-nowrap break-words"
                    >
                        {lesson.lessonName}
                    </Badge>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1">
                    <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>担当: {lesson.coachName}</span>
                </span>
                {lesson.location && (
                    <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span className="break-words">{lesson.location}</span>
                    </span>
                )}
            </div>

            {hasDetails ? (
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                    {lesson.menuDescription?.trim() && (
                        <div className="space-y-1">
                            <p className="text-[11px] font-bold text-slate-500">練習メニュー・カルテメモ</p>
                            <div className="rounded-lg bg-slate-50 border border-slate-100 p-2.5 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                                {lesson.menuDescription.trim()}
                            </div>
                        </div>
                    )}
                    {lesson.coachComment?.trim() && (
                        <div className="space-y-1">
                            <p className="text-[11px] font-bold text-sky-700 flex items-center gap-1">
                                <MessageCircle className="h-3 w-3 shrink-0" />
                                生徒・保護者様へのコメント
                            </p>
                            <div className="rounded-lg bg-sky-50/60 border border-sky-100 p-2.5 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                                {lesson.coachComment.trim()}
                            </div>
                        </div>
                    )}
                    {lesson.feedbackGood?.trim() && (
                        <div className="space-y-1">
                            <p className="text-[11px] font-bold text-amber-700 flex items-center gap-1">
                                <Sparkles className="h-3 w-3 shrink-0" />
                                できたこと・良かった点
                            </p>
                            <div className="rounded-lg bg-amber-50/60 border border-amber-100 p-2.5 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                                {lesson.feedbackGood.trim()}
                            </div>
                        </div>
                    )}
                    {lesson.feedbackNext?.trim() && (
                        <div className="space-y-1">
                            <p className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                                <Sparkles className="h-3 w-3 shrink-0" />
                                次回の課題・ポイント
                            </p>
                            <div className="rounded-lg bg-emerald-50/60 border border-emerald-100 p-2.5 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                                {lesson.feedbackNext.trim()}
                            </div>
                        </div>
                    )}
                </div>
            ) : (
                <p className="text-xs text-slate-400 italic pt-1 border-t border-slate-100">
                    詳細な指導記録は未記入です。
                </p>
            )}
        </div>
    )
}
