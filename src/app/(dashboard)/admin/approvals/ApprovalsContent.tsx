import { createAdminClient } from '@/lib/supabase/admin'
import { ApprovalsTabsClient } from './ApprovalsTabsClient'
import { getStripeInvoices, StripeInvoiceSummary } from '@/actions/stripe'
import { getSingleMemberPendingBillingPreview, type SingleMemberPendingBillingPreview } from '@/lib/single-monthly-billing'

interface ApprovalsContentProps {
    initialTab: string
    initialQuery: string
}

/**
 * 請求・決済履歴（Stripe API）とプラン変更申請（Supabase）を並列取得し、
 * Suspense 境界内でストリーミング描画する非同期 Server Component。
 */
export async function ApprovalsContent({ initialTab, initialQuery }: ApprovalsContentProps) {
    let initialInvoices: StripeInvoiceSummary[] = []
    let initialHasMore = false
    let pendingRequests: any[] = []
    let singlePendingPreview: SingleMemberPendingBillingPreview | null = null

    try {
        const supabase = createAdminClient()

        // Stripe 外部API取得・DB（プラン変更申請）・単発未請求プレビューを並列実行して直列ブロックを解消
        const [invoicesResult, planRequestsResult, singlePreviewResult] = await Promise.all([
            getStripeInvoices({ limit: 50 }).catch((err) => {
                console.error('ApprovalsContent getStripeInvoices error:', err)
                return { success: false as const, data: [] as StripeInvoiceSummary[], hasMore: false }
            }),
            supabase
                .from('membership_change_requests')
                .select(`
                    *,
                    student:students (
                        id,
                        full_name,
                        student_number,
                        membership_lock_until,
                        current_membership:membership_types!membership_type_id (
                            name
                        )
                    ),
                    requested:membership_types!requested_membership_type_id ( name )
                `)
                .eq('status', 'pending')
                .order('created_at', { ascending: false }),
            getSingleMemberPendingBillingPreview().catch((err) => {
                console.error('ApprovalsContent getSingleMemberPendingBillingPreview error:', err)
                return null
            }),
        ])

        singlePendingPreview = singlePreviewResult

        if (invoicesResult && invoicesResult.success) {
            initialInvoices = invoicesResult.data || []
            initialHasMore = Boolean(invoicesResult.hasMore)
        }

        if (planRequestsResult.error) {
            console.error('Error fetching plan approvals in approvals page:', planRequestsResult.error)
        } else if (planRequestsResult.data) {
            pendingRequests = planRequestsResult.data
        }
    } catch (e) {
        console.error('Unexpected error rendering ApprovalsContent:', e)
    }

    return (
        <ApprovalsTabsClient
            initialTab={initialTab}
            initialInvoices={initialInvoices}
            initialHasMore={initialHasMore}
            initialSearchQuery={initialQuery}
            pendingRequests={(pendingRequests as any) || []}
            singlePendingPreview={singlePendingPreview ? JSON.parse(JSON.stringify(singlePendingPreview)) : null}
        />
    )
}
