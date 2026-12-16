'use client'

import React, { useState } from 'react'
import { Award, Crown } from 'lucide-react'
import { CoachRankingTable } from '@/components/admin/analytics/CoachRankingTable'
import { CustomerRankingTable } from '@/components/admin/analytics/CustomerRankingTable'
import { cn } from '@/lib/utils'

interface CoachRankingItem {
    id: string
    full_name: string
    avatar_url?: string | null
    count: number
    totalSales: number
    withholdingTax: number
    totalReward: number
}

interface CustomerRankingItem {
    student: {
        id: string
        full_name: string
        avatar_url?: string | null
    }
    total: number
    count: number
}

export interface DashboardRankingsWidgetProps {
    coachRanking: CoachRankingItem[]
    topCustomers: CustomerRankingItem[]
}

/**
 * コーチ別・優良顧客ランキングウィジェット
 * モバイルではタブ切替で1カード分に集約し、タブレット/PCでは2列並列表示する。
 */
export function DashboardRankingsWidget({
    coachRanking,
    topCustomers,
}: DashboardRankingsWidgetProps) {
    const [activeRanking, setActiveRanking] = useState<'coach' | 'customer'>('coach')

    return (
        <div className="space-y-3 md:space-y-0">
            {/* モバイル専用ランキング切替タブ */}
            <div
                role="tablist"
                aria-label="ランキング表示切替"
                className="grid grid-cols-2 gap-1 bg-slate-200/70 p-1 rounded-xl md:hidden"
            >
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeRanking === 'coach'}
                    onClick={() => setActiveRanking('coach')}
                    className={cn(
                        'min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5 transition-all',
                        activeRanking === 'coach'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                    )}
                >
                    <Award className={cn('w-3.5 h-3.5 shrink-0', activeRanking === 'coach' ? 'text-amber-500' : 'text-slate-400')} aria-hidden="true" />
                    <span>コーチ別 TOP5</span>
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeRanking === 'customer'}
                    onClick={() => setActiveRanking('customer')}
                    className={cn(
                        'min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5 transition-all',
                        activeRanking === 'customer'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                    )}
                >
                    <Crown className={cn('w-3.5 h-3.5 shrink-0', activeRanking === 'customer' ? 'text-cyan-600' : 'text-slate-400')} aria-hidden="true" />
                    <span>優良顧客 TOP5</span>
                </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
                <div
                    className={cn(
                        'bg-white rounded-2xl md:rounded-3xl overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,0.03)] border border-slate-200/70',
                        activeRanking !== 'coach' && 'hidden md:block'
                    )}
                >
                    <CoachRankingTable data={coachRanking} limit={5} title="コーチ別売上ランキング (TOP5)" />
                </div>
                <div
                    className={cn(
                        'bg-white rounded-2xl md:rounded-3xl overflow-hidden shadow-[0_2px_12px_rgba(0,0,0,0.03)] border border-slate-200/70',
                        activeRanking !== 'customer' && 'hidden md:block'
                    )}
                >
                    <CustomerRankingTable data={topCustomers} limit={5} title="優良顧客ランキング (TOP5)" />
                </div>
            </div>
        </div>
    )
}
