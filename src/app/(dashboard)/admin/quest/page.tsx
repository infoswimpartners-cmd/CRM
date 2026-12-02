import { Suspense } from 'react'
import { unstable_cache } from 'next/cache'
import { SwimPartnersQuestApp } from '@/components/quest/SwimPartnersQuestApp'
import { fetchQuestRealData } from '@/lib/quest-real-data'
import { getCachedProfile } from '@/lib/auth-cache'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

/**
 * SwimPartners Quest 実データ（GA4広告分析＋DB集計）を60秒間サーバーキャッシュする。
 * fetchQuestRealData は cookies() に依存しないため unstable_cache で安全に共有可能。
 */
const getCachedQuestRealData = unstable_cache(
    async () => fetchQuestRealData(),
    ['quest-real-data'],
    {
        revalidate: 60,
        tags: ['quest-real-data'],
    }
)

function QuestLoadingSkeleton() {
    return (
        <div className="space-y-6 animate-pulse pb-12">
            <div className="h-32 rounded-3xl bg-slate-900/10 border border-slate-200/70" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[...Array(4)].map((_, i) => (
                    <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200/80" />
                ))}
            </div>
            <div className="h-[480px] rounded-3xl bg-white border border-slate-200/80" />
        </div>
    )
}

async function QuestContent() {
    const realData = await getCachedQuestRealData()
    return <SwimPartnersQuestApp initialTab="command_center" initialRealData={realData} />
}

export default async function AdminSwimPartnersQuestPage() {
    const { user, profile } = await getCachedProfile()

    if (!user) {
        redirect('/login')
    }

    // コーチ等の非管理者ロールはアクセス不可とし、コーチダッシュボードへリダイレクト
    if (profile?.role !== 'admin') {
        redirect('/coach')
    }

    return (
        <div className="pb-12">
            <Suspense fallback={<QuestLoadingSkeleton />}>
                <QuestContent />
            </Suspense>
        </div>
    )
}
