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
 * Stripe 情報取得中に表示する軽量スケルトン
 */
export function StripeManagerSkeleton() {
    return (
        <Card className="bg-white border-slate-200 shadow-sm">
            <CardHeader className="pb-2">
                <CardTitle className="text-lg font-bold flex items-center gap-2 text-slate-700">
                    <CreditCard className="w-5 h-5 text-indigo-600" />
                    決済情報 (Stripe)
                </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 animate-pulse">
                <div className="h-11 w-full rounded-md bg-slate-100" />
                <div className="h-9 w-full rounded-md bg-slate-100" />
                <div className="h-16 w-full rounded-xl bg-slate-100" />
            </CardContent>
        </Card>
    )
}
