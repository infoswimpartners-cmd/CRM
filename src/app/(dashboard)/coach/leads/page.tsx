import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { getCachedProfile } from '@/lib/auth-cache'
import { getCoachLeadsData } from '@/lib/coach-leads'
import { getCoachLocationsAction } from '@/actions/coach-locations'
import { CoachLeadsClient, CoachLeadsCardSkeleton } from './CoachLeadsClient'

export const dynamic = 'force-dynamic'

function CoachLeadsPageSkeleton() {
    return (
        <div className="space-y-4 sm:space-y-6 pb-8">
            <div className="flex items-start gap-3 animate-pulse">
                <div className="h-11 w-11 rounded-xl bg-slate-200/80 shrink-0" />
                <div className="space-y-2 flex-1">
                    <div className="h-7 w-48 rounded-lg bg-slate-200/80" />
                    <div className="h-4 w-64 rounded-md bg-slate-100" />
                </div>
            </div>
            <div className="h-13 w-full rounded-xl bg-slate-100 animate-pulse" />
            <CoachLeadsCardSkeleton />
        </div>
    )
}

export default async function CoachLeadsPage() {
    // サーバー側で認証・権限を厳格検証
    const { user, profile } = await getCachedProfile()

    if (!user) {
        redirect('/login')
    }

    if (!profile || !['coach', 'admin', 'owner'].includes(profile.role || '')) {
        redirect('/')
    }

    // 案件データとコーチ施設候補を並列取得
    const [leadsData, locRes] = await Promise.all([
        getCoachLeadsData(profile.id),
        getCoachLocationsAction(profile.id).catch(() => ({
            success: false as const,
            data: undefined,
        })),
    ])

    let coachFacilities: string[] = []
    let allFacilities: Array<{ id: string; name: string }> = []

    if (locRes.success && locRes.data) {
        const available = locRes.data.availableFacilities || []
        allFacilities = available
        const facilityNameById = new Map(available.map((f) => [f.id, f.name]))
        const resolvedNames = [
            ...(locRes.data.facilityIds || [])
                .map((id) => facilityNameById.get(id))
                .filter((n): n is string => Boolean(n)),
            ...(locRes.data.customLocations || []),
            ...(locRes.data.historicalLocations || []),
        ]
            .map((n) => n.trim())
            .filter(Boolean)
        coachFacilities = Array.from(new Set(resolvedNames))
    }

    return (
        <Suspense fallback={<CoachLeadsPageSkeleton />}>
            <CoachLeadsClient
                initialData={leadsData}
                coachFacilities={coachFacilities}
                allFacilities={allFacilities}
            />
        </Suspense>
    )
}
