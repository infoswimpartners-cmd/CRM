'use client'

import { format, addMonths, subMonths, parseISO } from 'date-fns'
import { ja } from 'date-fns/locale'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useRouter, useSearchParams } from 'next/navigation'

interface MonthSelectorProps {
    currentMonth: string // YYYY-MM format
}

export function MonthSelector({ currentMonth }: MonthSelectorProps) {
    const router = useRouter()

    const date = new Date(currentMonth + '-01')

    const handlePrev = () => {
        const prev = subMonths(date, 1)
        const val = format(prev, 'yyyy-MM')
        router.push(`/admin?month=${val}`)
    }

    const handleNext = () => {
        const next = addMonths(date, 1)
        const val = format(next, 'yyyy-MM')
        router.push(`/admin?month=${val}`)
    }

    return (
        <div className="flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 bg-white rounded-xl sm:rounded-2xl border border-slate-200 shadow-[0_4px_20px_rgba(0,0,0,0.03)] ring-1 ring-slate-200/50">
            <Button
                variant="ghost"
                size="icon"
                onClick={handlePrev}
                aria-label="前月へ"
                className="h-9 w-9 sm:h-10 sm:w-10 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg sm:rounded-xl transition-all duration-300 cursor-pointer"
            >
                <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            </Button>

            <div className="flex flex-col items-center min-w-[84px] sm:min-w-[116px] px-1.5 sm:px-3">
                <span className="hidden md:block text-[10px] font-bold text-blue-600/60 uppercase tracking-widest mb-0.5">Report Period</span>
                <span className="text-xs sm:text-sm md:text-base font-black text-slate-800 tracking-tight whitespace-nowrap tabular-nums">
                    {format(date, 'yyyy年M月', { locale: ja })}
                </span>
            </div>

            <Button
                variant="ghost"
                size="icon"
                onClick={handleNext}
                aria-label="翌月へ"
                className="h-9 w-9 sm:h-10 sm:w-10 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg sm:rounded-xl transition-all duration-300 cursor-pointer"
            >
                <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            </Button>
        </div>
    )
}
