'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { CreditCard, FileCheck } from 'lucide-react'
import { StripeInvoiceList } from '@/components/admin/StripeInvoiceList'
import PlanApprovalsList from '@/components/admin/PlanApprovalsList'
import { StripeInvoiceSummary } from '@/actions/stripe'

interface ApprovalsTabsClientProps {
    initialTab: string
    initialInvoices: StripeInvoiceSummary[]
    initialHasMore?: boolean
    initialSearchQuery?: string
    pendingRequests: any[]
    unpaidSchedules?: any[]
    paidSchedules?: any[]
    unpaidRegularSchedules?: any[]
    paidRegularSchedules?: any[]
}

export function ApprovalsTabsClient({
    initialTab,
    initialInvoices,
    initialHasMore = false,
    initialSearchQuery = '',
    pendingRequests,
}: ApprovalsTabsClientProps) {
    const router = useRouter()
    const searchParams = useSearchParams()

    const activeTab = searchParams.get('tab') || initialTab || 'billing'

    const handleTabChange = (value: string) => {
        router.push(`/admin/approvals?tab=${value}`, { scroll: false })
    }

    const pendingPlansCount = pendingRequests?.length || 0
    const invoicesCount = initialInvoices?.length || 0

    return (
        <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full min-w-0 space-y-5 md:space-y-6">
            {/* タブ切替バー（スマホ幅では横1行スクロールにしてはみ出し・改行崩れを防止） */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 pb-3">
                <div className="w-full sm:w-auto overflow-x-auto pb-0.5">
                    <TabsList className="inline-flex w-max sm:w-auto bg-slate-100/80 p-1 rounded-xl h-auto min-h-11 border border-slate-200/60 gap-1">
                        <TabsTrigger
                            value="billing"
                            className="gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 data-[state=active]:bg-white data-[state=active]:text-blue-700 data-[state=active]:shadow-xs transition-all"
                        >
                            <CreditCard className="h-4 w-4 shrink-0" />
                            <span>Stripe請求・決済履歴</span>
                        </TabsTrigger>
                        <TabsTrigger
                            value="plans"
                            className="gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 data-[state=active]:bg-white data-[state=active]:text-blue-700 data-[state=active]:shadow-xs transition-all"
                        >
                            <FileCheck className="h-4 w-4 shrink-0" />
                            <span>プラン変更・解約申請</span>
                            {pendingPlansCount > 0 && (
                                <span className="ml-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 tabular-nums whitespace-nowrap shrink-0">
                                    {pendingPlansCount.toLocaleString()}
                                </span>
                            )}
                        </TabsTrigger>
                    </TabsList>
                </div>

                {/* 現在の取得件数サマリーピル */}
                <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold whitespace-nowrap tabular-nums">
                        請求表示 <strong className="text-slate-900">{invoicesCount.toLocaleString()}</strong>件
                    </span>
                    <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold whitespace-nowrap tabular-nums ${
                            pendingPlansCount > 0
                                ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200/80'
                                : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                        }`}
                    >
                        承認待ち <strong>{pendingPlansCount.toLocaleString()}</strong>件
                    </span>
                </div>
            </div>

            <TabsContent value="billing" className="min-w-0 space-y-4 focus-visible:outline-none mt-0">
                <StripeInvoiceList
                    initialInvoices={initialInvoices}
                    initialHasMore={initialHasMore}
                    initialSearchQuery={initialSearchQuery}
                />
            </TabsContent>

            <TabsContent value="plans" className="min-w-0 space-y-4 focus-visible:outline-none mt-0">
                <PlanApprovalsList requests={pendingRequests} />
            </TabsContent>
        </Tabs>
    )
}

