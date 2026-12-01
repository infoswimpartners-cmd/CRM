import { Suspense } from 'react'
import { ChevronRight, Home, CreditCard } from 'lucide-react'
import Link from 'next/link'
import { ApprovalsContent } from './ApprovalsContent'

export const dynamic = 'force-dynamic'

interface ApprovalsPageProps {
    searchParams: Promise<{ tab?: string; q?: string }>
}

function ApprovalsContentSkeleton() {
    return (
        <div className="space-y-6 animate-pulse">
            <div className="border-b border-slate-200/80 pb-3">
                <div className="h-11 w-80 bg-slate-100 rounded-xl" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[...Array(4)].map((_, i) => (
                    <div key={i} className="bg-white rounded-xl p-4 h-24 border border-slate-200">
                        <div className="h-3 w-24 bg-slate-100 rounded mb-3" />
                        <div className="h-7 w-28 bg-slate-100 rounded" />
                    </div>
                ))}
            </div>
            <div className="bg-white rounded-xl border border-slate-200 h-96" />
        </div>
    )
}

export default async function ApprovalsPage({ searchParams }: ApprovalsPageProps) {
    const resolvedSearchParams = await searchParams
    const initialTab = resolvedSearchParams?.tab === 'plans' ? 'plans' : 'billing'
    const initialQuery = resolvedSearchParams?.q || ''

    return (
        <div className="space-y-6">
            {/* パンくずリスト */}
            <nav className="flex items-center gap-2 text-xs font-semibold text-slate-400">
                <Link href="/admin" className="hover:text-slate-600 flex items-center gap-1 transition-colors">
                    <Home className="w-3.5 h-3.5" />
                    ダッシュボード
                </Link>
                <ChevronRight className="w-3 h-3 text-slate-300" />
                <span className="text-slate-600">請求・決済履歴管理</span>
            </nav>

            {/* ヘッダーエリア */}
            <div className="flex flex-col gap-1">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
                    <CreditCard className="h-7 w-7 text-blue-600" />
                    請求・決済管理
                </h1>
                <p className="text-sm text-slate-500">
                    Stripeで請求を行った履歴（インボイス履歴・決済状況）の確認・閲覧、および生徒からのプラン変更・解約申請を管理します。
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

