import { Suspense } from 'react'
import { ChevronRight, Home, CreditCard } from 'lucide-react'
import Link from 'next/link'
import { ApprovalsContent } from './ApprovalsContent'

export const dynamic = 'force-dynamic'

interface ApprovalsPageProps {
    searchParams: Promise<{ tab?: string; q?: string }>
}

/**
 * 請求・承認センターのローディング用スケルトン（SchoolHub トーン統一）
 */
function ApprovalsContentSkeleton() {
    return (
        <div className="space-y-6 animate-pulse">
            <div className="border-b border-slate-200/80 pb-3">
                <div className="h-11 w-full sm:w-96 max-w-full bg-slate-100 rounded-xl" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[...Array(4)].map((_, i) => (
                    <div
                        key={i}
                        className="bg-white rounded-2xl p-4 h-24 border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)]"
                    >
                        <div className="h-3 w-24 bg-slate-100 rounded mb-3" />
                        <div className="h-7 w-28 bg-slate-100 rounded" />
                    </div>
                ))}
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] h-96" />
        </div>
    )
}

export default async function ApprovalsPage({ searchParams }: ApprovalsPageProps) {
    const resolvedSearchParams = await searchParams
    const initialTab =
        resolvedSearchParams?.tab === 'plans'
            ? 'plans'
            : resolvedSearchParams?.tab === 'single'
                ? 'single'
                : 'billing'
    const initialQuery = resolvedSearchParams?.q || ''

    return (
        <div className="space-y-5 md:space-y-6 pb-10 overflow-x-hidden">
            {/* パンくずリスト */}
            <nav
                aria-label="パンくずリスト"
                className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-400"
            >
                <Link
                    href="/admin"
                    className="hover:text-slate-600 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                >
                    <Home className="w-3.5 h-3.5 shrink-0" />
                    ダッシュボード
                </Link>
                <ChevronRight className="w-3 h-3 text-slate-300 shrink-0" />
                <span className="text-slate-600 whitespace-nowrap">請求・決済履歴管理</span>
            </nav>

            {/* ヘッダーエリア */}
            <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                    <span className="h-1.5 w-8 bg-blue-600 rounded-full shrink-0" />
                    <span className="text-xs font-black text-blue-600 tracking-widest uppercase whitespace-nowrap">
                        Billing &amp; Approvals
                    </span>
                </div>
                <h1 className="text-2xl md:text-3xl font-black tracking-tight text-slate-900 flex items-center gap-2.5 leading-tight">
                    <CreditCard className="h-6 w-6 md:h-7 md:w-7 text-blue-600 shrink-0" />
                    <span className="min-w-0">請求・決済管理</span>
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                    <span className="inline-block">Stripeで請求を行った履歴</span>
                    <span className="inline-block">（インボイス履歴・決済状況）の確認・閲覧、</span>
                    <span className="inline-block">および生徒からのプラン変更・解約申請を管理します。</span>
                </p>
            </div>

            {/* タブ統合コンテンツ（Stripe API / DB を並列取得し Suspense でストリーミング表示） */}
            <Suspense fallback={<ApprovalsContentSkeleton />}>
                <ApprovalsContent
                    initialTab={initialTab}
                    initialQuery={initialQuery}
                />
            </Suspense>
        </div>
    )
}

