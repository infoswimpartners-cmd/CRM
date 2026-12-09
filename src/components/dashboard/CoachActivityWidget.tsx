'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AllCoachesScheduleWidget, type ScheduleItem } from '@/components/admin/AllCoachesScheduleWidget'
import { RecentReportsWidget, type RecentReport } from '@/components/admin/RecentReportsWidget'

interface CoachActivityWidgetProps {
    schedules: ScheduleItem[]
    reports: RecentReport[]
    coachId?: string
}

export function CoachActivityWidget({ schedules, reports, coachId }: CoachActivityWidgetProps) {
    const [realtimeScheduleCount, setRealtimeScheduleCount] = useState<number | null>(null)
    const [realtimeReportCount, setRealtimeReportCount] = useState<number | null>(null)

    const scheduleCount = realtimeScheduleCount ?? schedules.length
    const reportCount = realtimeReportCount ?? reports.length

    return (
        <div className="bg-white rounded-2xl md:rounded-3xl p-4 sm:p-5 md:p-6 border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col overflow-hidden">
            <Tabs defaultValue="schedule" className="h-full flex flex-col">
                <div className="flex items-center justify-between mb-3 sm:mb-4">
                    <TabsList className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex bg-slate-100/80 p-1 rounded-xl border border-slate-200/50 h-auto">
                        <TabsTrigger
                            value="schedule"
                            className="rounded-lg data-[state=active]:bg-white data-[state=active]:text-blue-600 data-[state=active]:shadow-sm px-3 sm:px-4 py-2 min-h-[44px] text-xs font-bold transition-all whitespace-nowrap cursor-pointer"
                        >
                            今後の予定 ({scheduleCount})
                        </TabsTrigger>
                        <TabsTrigger
                            value="report"
                            className="rounded-lg data-[state=active]:bg-white data-[state=active]:text-orange-600 data-[state=active]:shadow-sm px-3 sm:px-4 py-2 min-h-[44px] text-xs font-bold transition-all whitespace-nowrap cursor-pointer"
                        >
                            最新のメモ ({reportCount})
                        </TabsTrigger>
                    </TabsList>
                </div>

                <div className="flex-1 overflow-hidden">
                    <TabsContent value="schedule" className="h-full mt-0 focus-visible:outline-none space-y-3">
                        <AllCoachesScheduleWidget
                            schedules={schedules}
                            title="今後の予定"
                            hideCard
                            coachId={coachId}
                            onCountChange={setRealtimeScheduleCount}
                        />
                        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-end">
                            <Link
                                href="/coach/schedule"
                                className="min-h-[44px] px-2 text-xs font-bold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 whitespace-nowrap"
                            >
                                予定を追加・確認
                                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            </Link>
                        </div>
                    </TabsContent>

                    <TabsContent value="report" className="h-full mt-0 focus-visible:outline-none space-y-3">
                        <RecentReportsWidget
                            reports={reports}
                            coachId={coachId}
                            hideCard
                            onCountChange={setRealtimeReportCount}
                        />
                        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-end">
                            <Link
                                href="/coach/history"
                                className="min-h-[44px] px-2 text-xs font-bold text-orange-600 hover:text-orange-700 inline-flex items-center gap-1 whitespace-nowrap"
                            >
                                すべての履歴を見る
                                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            </Link>
                        </div>
                    </TabsContent>
                </div>
            </Tabs>
        </div>
    )
}
