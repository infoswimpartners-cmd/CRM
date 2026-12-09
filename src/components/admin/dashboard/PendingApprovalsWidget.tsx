'use client'

import React from 'react'
import Link from 'next/link'
import { format, parseISO } from 'date-fns'
import { AlertCircle, CheckCircle2, ArrowRight, ChevronDown } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export interface PendingRequestItem {
    id: string
    created_at: string
    request_type: string
    requested_is_trio?: boolean
    note?: string | null
    student?: {
        id: string
        full_name: string
        student_number: string
    } | null
    requested?: {
        name: string
    } | null
}

export interface PendingApprovalsWidgetProps {
    pendingRequests?: PendingRequestItem[] | null
    collapsibleWhenEmpty?: boolean
}

/**
 * 未承認請求・確認事項ウィジェット
 * プラン変更・THE TRIO追加・解約申請など、管理者が確認・承認すべき重要タスクをリストアップ
 */
export function PendingApprovalsWidget({ pendingRequests, collapsibleWhenEmpty = false }: PendingApprovalsWidgetProps) {
    const safeRequests = Array.isArray(pendingRequests) ? pendingRequests : []
    const displayRequests = safeRequests.slice(0, 5)

    const bodyContent = (
        <>
            {/* リクエスト一覧 */}
            {displayRequests.length === 0 ? (
                <div className="py-5 sm:py-7 px-2 text-center space-y-2">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center mx-auto">
                        <CheckCircle2 className="w-5 h-5 text-emerald-500 stroke-[1.75] shrink-0" aria-hidden="true" />
                    </div>
                    <div className="space-y-1">
                        <p className="text-xs font-bold text-slate-700">承認待ちの申請はありません</p>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                            <span className="inline-block">すべてのプラン変更・解約申請は</span>
                            <span className="inline-block">処理済みです</span>
                        </p>
                    </div>
                </div>
            ) : (
                <div className="mt-3 space-y-1.5">
                    {displayRequests.map((req) => {
                        let typeLabel = 'プラン変更'
                        let typeColor = 'bg-blue-50 text-blue-700 border-blue-200'
                        let detail = `希望プラン: ${req.requested?.name || '解約'}`

                        if (req.request_type === 'add_plan' && req.requested_is_trio === true) {
                            typeLabel = 'Trio追加'
                            typeColor = 'bg-amber-50 text-amber-700 border-amber-200'
                            detail = 'THE TRIOプランの追加'
                        } else if (req.request_type === 'cancel_plan' && req.requested_is_trio === false) {
                            typeLabel = 'Trio解約'
                            typeColor = 'bg-red-50 text-red-700 border-red-200'
                            detail = 'THE TRIOプランの解約'
                        } else if (req.request_type === 'add_plan') {
                            typeLabel = 'プラン追加'
                            typeColor = 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            detail = `追加プラン: ${req.requested?.name || ''}`
                        }

                        let formattedDate = ''
                        try {
                            formattedDate = format(parseISO(req.created_at), 'M/d')
                        } catch {
                            formattedDate = req.created_at
                        }

                        return (
                            <Link
                                key={req.id}
                                href={req.student?.id ? `/customers/${req.student.id}` : '/admin/approvals?tab=plans'}
                                className="block p-2.5 -mx-2 rounded-xl border border-transparent hover:border-slate-200/70 hover:bg-slate-50/80 transition-all group"
                            >
                                <div className="flex items-start justify-between gap-2.5">
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <Badge
                                                variant="outline"
                                                className={cn("text-[10px] font-bold px-1.5 py-0 whitespace-nowrap shrink-0", typeColor)}
                                            >
                                                {typeLabel}
                                            </Badge>
                                            <span className="text-xs font-bold text-slate-800 group-hover:text-blue-600 transition-colors truncate">
                                                {req.student?.full_name || '生徒未指定'}
                                            </span>
                                            {req.student?.student_number && (
                                                <span className="text-[10px] text-slate-400 font-mono tabular-nums whitespace-nowrap shrink-0">
                                                    #{req.student.student_number}
                                                </span>
                                            )}
                                        </div>

                                        <p className="text-[11px] text-slate-500 mt-1 truncate">
                                            {detail}
                                        </p>
                                        {req.note && (
                                            <p className="text-[10px] text-slate-400 italic truncate mt-0.5">
                                                「{req.note}」
                                            </p>
                                        )}
                                    </div>

                                    <div className="text-right shrink-0">
                                        <span className="text-[10px] text-slate-400 font-mono tabular-nums whitespace-nowrap block">
                                            {formattedDate}
                                        </span>
                                        <span className="mt-1 inline-flex items-center text-[11px] font-bold text-indigo-600 group-hover:translate-x-0.5 transition-transform whitespace-nowrap">
                                            承認へ ➔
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
                <span className="text-xs text-slate-400 min-w-0 truncate">申請管理</span>
                <Link
                    href="/admin/approvals?tab=plans"
                    className="text-xs font-bold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 group whitespace-nowrap shrink-0"
                >
                    承認センターを開く
                    <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                </Link>
            </div>
        </>
    )

    // 未承認が0件かつ折りたたみ許可時はコンパクトな1行アコーディオンで表示
    if (collapsibleWhenEmpty && safeRequests.length === 0) {
        return (
            <details className="admin-collapsible group bg-white rounded-2xl md:rounded-3xl border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
                <summary className="min-h-[52px] px-4 py-3 sm:px-5 cursor-pointer list-none flex items-center justify-between gap-2 select-none hover:bg-slate-50/70 transition-colors">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-100 flex items-center justify-center shrink-0">
                            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                        </div>
                        <span className="text-sm font-extrabold text-slate-900 truncate">
                            未承認・確認事項
                        </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full ring-1 ring-emerald-200 whitespace-nowrap">
                            未承認なし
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
                        <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-100 flex items-center justify-center shrink-0">
                            <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight truncate">
                                未承認・確認事項
                            </h3>
                            <p className="text-[11px] text-slate-400 font-medium truncate">
                                プラン変更・解約申請
                            </p>
                        </div>
                    </div>
                    {safeRequests.length > 0 ? (
                        <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full ring-1 ring-amber-200 animate-pulse whitespace-nowrap shrink-0 tabular-nums">
                            要対応 {safeRequests.length.toLocaleString()}件
                        </span>
                    ) : (
                        <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full ring-1 ring-emerald-200 whitespace-nowrap shrink-0">
                            未承認なし
                        </span>
                    )}
                </div>

                {bodyContent}
            </div>
        </div>
    )
}
