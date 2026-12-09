import { getCoachLeadsData } from '@/lib/coach-leads'
import { CoachBottomNav } from '@/components/layout/CoachBottomNav'

interface CoachBottomNavWithBadgeProps {
    userId: string
}

/**
 * ボトムナビ「案件」アイコン用の非ブロッキング件数バッジラッパー（Server Component）。
 * Suspense でラップすることで、他ページ（/students, /finance 等）の初期 TTFB をブロックしない。
 */
export async function CoachBottomNavWithBadge({ userId }: CoachBottomNavWithBadgeProps) {
    let badgeCount = 0

    try {
        const data = await getCoachLeadsData(userId)
        badgeCount = data.matchingCount + data.pendingAssignedCount
    } catch (error) {
        console.error('[CoachBottomNavWithBadge] Failed to fetch badge count:', error)
        badgeCount = 0
    }

    return <CoachBottomNav leadsBadgeCount={badgeCount} />
}
