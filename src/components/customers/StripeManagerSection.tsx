import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CreditCard } from 'lucide-react'
import { StripeManager } from '@/components/admin/students/StripeManager'
import { getStripeCustomerStatus } from '@/actions/stripe'

interface StripeManagerSectionProps {
    studentId: string
    stripeCustomerId: string | null
}

/**
 * Stripe API への外部通信を独立した Async Server Component に分離し、
 * Suspense 境界でラップすることで顧客詳細ページ本体の初期表示をブロックしないようにする。
 */
export async function StripeManagerSection({
    studentId,
    stripeCustomerId,
}: StripeManagerSectionProps) {
    let paymentMethodStatus = null

    if (stripeCustomerId) {
        try {
            paymentMethodStatus = await getStripeCustomerStatus(stripeCustomerId)
        } catch (error) {
            console.error('[StripeManagerSection] Failed to fetch Stripe customer status:', error)
        }
    }

    return (
        <StripeManager
            studentId={studentId}
            stripeCustomerId={stripeCustomerId}
            paymentMethodStatus={paymentMethodStatus}
        />
    )
}

/**
 * Stripe 情報取得中に表示する軽量スケルトン（実画面レイアウトに合わせた構成でCLSを抑制）
 */
export function StripeManagerSkeleton() {
    return (
        <Card
            role="status"
            aria-busy="true"
            aria-label="Stripe決済情報を読み込み中"
            className="bg-white border-slate-200/80 shadow-xs overflow-hidden"
        >
            <CardHeader className="pb-2">
                <CardTitle className="text-base sm:text-lg font-bold flex items-center justify-between gap-2 text-slate-700">
                    <span className="flex items-center gap-2 min-w-0">
                        <CreditCard className="w-5 h-5 text-indigo-600 shrink-0" />
                        <span className="truncate">決済情報 (Stripe)</span>
                    </span>
                    <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0">
                        読込中...
                    </span>
                </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 animate-pulse">
                {/* ステータス行スケルトン */}
                <div className="flex items-center justify-between gap-2 p-3 bg-slate-50 rounded-lg border border-slate-100">
                    <div className="h-4 w-16 rounded bg-slate-200/80" />
                    <div className="h-5 w-28 rounded-full bg-slate-200/80" />
                </div>

                {/* カード登録リンク行スケルトン */}
                <div className="space-y-1.5">
                    <div className="h-9 w-full rounded-md bg-slate-100 border border-slate-200/60" />
                    <div className="h-3 w-4/5 rounded bg-slate-100" />
                </div>

                {/* Stripe Customer ID ボックススケルトン */}
                <div className="p-3 bg-slate-50/70 border border-slate-100 rounded-xl space-y-2.5">
                    <div className="h-3 w-28 rounded bg-slate-200/70" />
                    <div className="flex items-center justify-between gap-2">
                        <div className="h-4 w-36 rounded bg-slate-200/80" />
                        <div className="flex items-center gap-1.5 shrink-0">
                            <div className="h-7 w-7 rounded-md bg-slate-200/70" />
                            <div className="h-7 w-7 rounded-md bg-slate-200/70" />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                        <div className="h-8 rounded-md bg-slate-200/60" />
                        <div className="h-8 rounded-md bg-slate-200/60" />
                    </div>
                </div>

                {/* 請求書・領収書設定ブロックの簡易スケルトン */}
                <div className="p-3.5 bg-slate-50/60 border border-slate-100 rounded-xl space-y-2.5">
                    <div className="h-3.5 w-44 rounded bg-slate-200/80" />
                    <div className="h-8 w-full rounded-md bg-white border border-slate-200/60" />
                    <div className="h-12 w-full rounded-md bg-white border border-slate-200/60" />
                </div>
                <span className="sr-only">Stripe決済情報を読み込んでいます</span>
            </CardContent>
        </Card>
    )
}
