'use client'

import React from 'react'
import Link from 'next/link'
import { format, parseISO } from 'date-fns'
import { UserPlus, MapPin, Calendar, ArrowRight, Clock, ChevronDown } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { classifyLeadArea } from '@/lib/lead-area-grouping'

export interface LeadItem {
    id: string
    name: string
    area?: string | null
    lesson_location?: string | null
    created_at: string
    status?: string | null
    assigned_coach_id?: string | null
    available_times?: string | null
    email?: string | null
    phone?: string | null
}

export interface NewLeadsWidgetProps {
    leads?: LeadItem[] | null
    collapsibleWhenEmpty?: boolean
}

/**
 * 新着体験申込リードウィジェット
 * 新規顧客からの体験レッスン申込（売上・成約に直結する重要タスク）を素早く把握しアサイン
 */
export function NewLeadsWidget({ leads, collapsibleWhenEmpty = false }: NewLeadsWidgetProps) {
    const safeLeads = Array.isArray(leads) ? leads : []
    const pendingLeads = safeLeads.filter(l => !l.assigned_coach_id || l.status === '新規' || l.status === 'pending')
    const displayLeads = safeLeads.slice(0, 5)

    const bodyContent = (
        <>
            {/* リード一覧 */}
            {displayLeads.length === 0 ? (
                <div className="py-5 sm:py-7 px-2 text-center space-y-2">
                    <div className="w-10 h-10 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-center justify-center mx-auto">
                        <Clock className="w-5 h-5 text-slate-300 stroke-[1.75] shrink-0" aria-hidden="true" />
                    </div>
                    <div className="space-y-1">
                        <p className="text-xs font-bold text-slate-700">現在、新着の体験申込はありません</p>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                            <span className="inline-block">新しい体験申込が入ると</span>
                            <span className="inline-block">ここに通知されます</span>
                        </p>
                    </div>
                </div>
            ) : (
                <div className="mt-3 space-y-1.5">
                    {displayLeads.map((lead) => {
                        const isPending = !lead.assigned_coach_id || lead.status === '新規' || lead.status === 'pending'
                        // 管理者リード一覧画面と同一ロジックで広域エリア・大阪サブエリアを分類
                        const areaClassification = classifyLeadArea({
                            area: lead.area,
                            lesson_location: lead.lesson_location,
                        })
                        let formattedDate = ''
                        try {
                            formattedDate = format(parseISO(lead.created_at), 'M/d HH:mm')
                        } catch {
                            formattedDate = lead.created_at
                        }

                        return (
                            <Link
                                key={lead.id}
                                href={`/admin/leads?id=${lead.id}`}
                                className="block p-2.5 -mx-2 rounded-xl border border-transparent hover:border-slate-200/70 hover:bg-slate-50/80 transition-all group"
                            >
                                <div className="flex items-start justify-between gap-2.5">
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <h4 className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                                                {lead.name} 様
                                            </h4>
                                            <Badge
                                                variant="outline"
                                                className={cn(
                                                    "text-[10px] font-bold px-1.5 py-0 whitespace-nowrap shrink-0",
                                                    isPending
                                                        ? "bg-amber-50 text-amber-700 border-amber-200"
                                                        : "bg-slate-50 text-slate-600 border-slate-200"
                                                )}
                                            >
                                                {isPending ? '未アサイン' : '対応中'}
                                            </Badge>
                                            {/* 地域識別バッジ（AAコントラスト配色＋MapPinアイコン併記） */}
                                            <Badge
                                                variant="outline"
                                                className={cn(
                                                    "text-[10px] font-bold px-1.5 py-0 gap-1 whitespace-nowrap shrink-0 [&>svg]:size-2.5",
                                                    areaClassification.badgeClassName
                                                )}
                                            >
                                                <MapPin className="shrink-0" aria-hidden="true" />
                                                <span>{areaClassification.badgeLabel}</span>
                                            </Badge>
                                        </div>

                                        <div className="mt-1 space-y-0.5 text-xs text-slate-500">
                                            {(lead.area || lead.lesson_location) && (
                                                <div className="flex items-center gap-1 text-[11px] text-slate-400 min-w-0">
                                                    <MapPin className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                                                    <span className="truncate">{lead.area || lead.lesson_location}</span>
                                                </div>
                                            )}
                                            {lead.available_times && (
                                                <div className="flex items-center gap-1 text-[11px] text-slate-400 min-w-0">
                                                    <Calendar className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                                                    <span className="truncate">{lead.available_times}</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="text-right shrink-0">
                                        <span className="text-[10px] text-slate-400 font-mono tabular-nums whitespace-nowrap block">
                                            {formattedDate}
                                        </span>
                                        <span className="mt-1 inline-flex items-center text-[11px] font-bold text-blue-600 group-hover:text-blue-700 group-hover:translate-x-0.5 transition-all whitespace-nowrap">
                                            アサイン ➔
                                        </span>
                                    </div>
                                </div>
                            </Link>
                        )
                    })}
                </div>
            )}

            {/* フッター導線 */}
            <div className="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-400 min-w-0 truncate">体験申込一覧</span>
                <Link
                    href="/admin/leads"
                    className="text-xs font-bold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 group whitespace-nowrap shrink-0"
                >
                    すべてのリードを見る
                    <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                </Link>
            </div>
        </>
    )

    // 未対応が0件かつ折りたたみ許可時はコンパクトな1行アコーディオンで表示
    if (collapsibleWhenEmpty && pendingLeads.length === 0) {
        return (
            <details className="admin-collapsible group bg-white rounded-2xl md:rounded-3xl border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
                <summary className="min-h-[52px] px-4 py-3 sm:px-5 cursor-pointer list-none flex items-center justify-between gap-2 select-none hover:bg-slate-50/70 transition-colors">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-100 flex items-center justify-center shrink-0">
                            <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                        </div>
                        <span className="text-sm font-extrabold text-slate-900 truncate">
                            新着体験申込
                        </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full ring-1 ring-emerald-200 whitespace-nowrap">
                            対応完了
                        </span>
                        <ChevronDown className="w-4 h-4 text-slate-400 transition-transform duration-200 group-open:rotate-180 shrink-0" aria-hidden="true" />
                    </div>
                </summary>
                <div className="px-4 pb-4 sm:px-5 sm:pb-5 border-t border-slate-100">
                    {bodyContent}
                </div>
            </details>
        )
    }

    return (
        <div className="bg-white rounded-2xl md:rounded-3xl p-4 sm:p-5 md:p-6 border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col justify-between overflow-hidden">
            <div>
                {/* ヘッダー（スマホ幅での左右衝突を防ぐため flex-wrap ＋ min-w-0 flex-1） */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 sm:pb-4 border-b border-slate-100">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-100 flex items-center justify-center shrink-0">
                            <UserPlus className="w-5 h-5 shrink-0" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight truncate">
                                新着体験申込
                            </h3>
                            <p className="text-[11px] text-slate-400 font-medium truncate">
                                体験レッスン新規リード
                            </p>
                        </div>
                    </div>
                    {pendingLeads.length > 0 ? (
                        <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full ring-1 ring-amber-200 animate-pulse whitespace-nowrap shrink-0 tabular-nums">
                            未対応 {pendingLeads.length.toLocaleString()}件
                        </span>
                    ) : (
                        <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full ring-1 ring-emerald-200 whitespace-nowrap shrink-0">
                            対応完了
                        </span>
                    )}
                </div>

                {bodyContent}
            </div>
        </div>
    )
}
