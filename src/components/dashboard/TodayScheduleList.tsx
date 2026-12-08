'use client'

import { useState } from 'react'
// Card コンポーネントは使用しない（div ベースのレイアウトに変更済み）
import { Calendar, MapPin, Edit } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { format } from "date-fns"
import { ja } from "date-fns/locale"
import { ScheduleDetailModal } from './ScheduleDetailModal'
import { Badge } from "@/components/ui/badge"

interface Schedule {
    id: string
    start_time: string
    end_time: string
    location: string
    lesson_master_id: string
    students: {
        id: string
        full_name: string
    } | {
        id: string
        full_name: string
    }[]
}

export function TodayScheduleList({ schedules }: { schedules: Schedule[] }) {
    const [selectedStudent, setSelectedStudent] = useState<{ id: string, name: string } | null>(null)
    const [isModalOpen, setIsModalOpen] = useState(false)

    const handleStudentClick = (studentId: string, studentName: string) => {
        if (!studentId) return
        setSelectedStudent({ id: studentId, name: studentName })
        setIsModalOpen(true)
    }

    if (!schedules || schedules.length === 0) {
        return (
            <div className="bg-white rounded-2xl md:rounded-3xl p-4 sm:p-5 border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-100 flex items-center justify-center shrink-0">
                        <Calendar className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                        <p className="font-bold text-slate-800 text-sm truncate">本日の予定はありません</p>
                        <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">
                            予定表の確認や追加ができます
                        </p>
                    </div>
                </div>
                <Link
                    href="/coach/schedule"
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200/80 text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center transition-colors"
                >
                    予定を見る ➔
                </Link>
            </div>
        )
    }

    return (
        <>
            <div className="bg-white rounded-2xl md:rounded-3xl overflow-hidden border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col">
                <div className="bg-gradient-to-r from-cyan-600 to-blue-600 py-3 px-4 sm:py-4 sm:px-6 relative overflow-hidden flex items-center justify-between gap-2">
                    <div className="absolute right-0 top-0 w-48 h-48 bg-cyan-300/20 rounded-full blur-3xl -mr-16 -mt-16 pointer-events-none" />
                    <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2.5 text-white relative z-10 m-0 min-w-0 truncate">
                        <span className="w-8 h-8 rounded-lg bg-white/20 backdrop-blur-md border border-white/10 flex items-center justify-center shrink-0">
                            <Calendar className="h-4 w-4 text-cyan-50" aria-hidden="true" />
                        </span>
                        <span className="truncate">本日のスケジュール</span>
                    </h3>
                    <span className="text-[11px] sm:text-xs font-bold text-cyan-50 bg-white/20 px-2.5 py-1 rounded-full backdrop-blur-md border border-white/20 tracking-wide relative z-10 whitespace-nowrap shrink-0 tabular-nums">
                        {format(new Date(), 'M/d (E)', { locale: ja })} ・ {schedules.length}件
                    </span>
                </div>
                <div className="divide-y divide-slate-100">
                    {schedules.map((schedule) => {
                        const startTime = new Date(schedule.start_time)
                        const endTime = new Date(schedule.end_time)
                        const students: any = schedule.students
                        const student = Array.isArray(students) ? students[0] : students
                        const studentName = student?.full_name
                        const studentId = student?.id

                        return (
                            <div key={schedule.id} className="p-3.5 sm:p-4 lg:px-5 group hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 relative">
                                <div
                                    className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                                    onClick={() => handleStudentClick(studentId, studentName)}
                                >
                                    <div className="bg-slate-50 group-hover:bg-cyan-50/80 border border-slate-200/70 group-hover:border-cyan-200 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-center min-w-[72px] sm:min-w-[84px] shrink-0 font-mono tabular-nums transition-colors">
                                        <div className="font-extrabold text-sm sm:text-base text-slate-900 group-hover:text-cyan-700 leading-tight">{format(startTime, 'HH:mm')}</div>
                                        <div className="text-[10px] text-slate-500 leading-tight mt-0.5">↓ {format(endTime, 'HH:mm')}</div>
                                    </div>
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <h4 className="font-extrabold text-slate-900 text-sm sm:text-base group-hover:text-cyan-700 transition-colors truncate">
                                                {studentName || '生徒未設定'}
                                            </h4>
                                            {studentId && (
                                                <Badge variant="secondary" className="text-[10px] h-5 bg-cyan-50 text-cyan-700 font-bold border-none group-hover:bg-cyan-100 transition-colors px-2 rounded-full whitespace-nowrap shrink-0">
                                                    カルテ
                                                </Badge>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
                                            <MapPin className="h-3.5 w-3.5 text-cyan-600 shrink-0" aria-hidden="true" />
                                            <span className="font-medium text-slate-600 truncate" title={schedule.location || '場所未設定'}>{schedule.location || '場所未設定'}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="shrink-0 flex justify-end">
                                    <Button asChild size="sm" className="w-full sm:w-auto min-h-[38px] h-9 sm:h-10 px-3.5 bg-slate-900 hover:bg-cyan-600 text-white border-none shadow-xs hover:shadow-md transition-all rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer">
                                        <Link href={`/coach/report?scheduleId=${schedule.id}`}>
                                            <Edit className="mr-1.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                            報告を入力
                                        </Link>
                                    </Button>
                                </div>
                            </div>
                        )
                    })}
                </div>
            </div>

            <ScheduleDetailModal
                studentId={selectedStudent?.id || null}
                studentName={selectedStudent?.name || ''}
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
            />
        </>
    )
}
