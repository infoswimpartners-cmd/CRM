import { createClient } from '@/lib/supabase/server'
import { getCachedProfile } from '@/lib/auth-cache'
import { redirect } from 'next/navigation'
import { headers, cookies } from 'next/headers'
import { Suspense } from 'react'
import Link from 'next/link'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { MobileSidebar } from '@/components/layout/MobileSidebar'
import { DesktopSidebar } from '@/components/layout/DesktopSidebar'
import {
    DashboardLayoutShell,
    DashboardMainWrapper,
    DashboardHeaderSidebarTrigger,
} from '@/components/layout/DashboardLayoutShell'
import { GlobalSearchContainer } from '@/components/layout/GlobalSearchContainer'
import { NotificationBell } from '@/components/layout/NotificationBell'
import { CoachBottomNav } from '@/components/layout/CoachBottomNav'
import { CoachBottomNavWithBadge } from '@/components/layout/CoachBottomNavWithBadge'
import { PortalSwitchButton } from '@/components/layout/PortalSwitchButton'
import {
    PORTAL_RETURN_COOKIE_NAME,
    canSwitchToCoachPortal,
    verifyReturnToken,
} from '@/lib/portal-switch'

export const dynamic = 'force-dynamic'

export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const headersList = await headers()
    const pathname = headersList.get('x-pathname') || ''
    const fullPath = headersList.get('x-full-path') || pathname

    const { user, userError, profile } = await getCachedProfile()

    if (!user || userError) {
        const redirectUrl = fullPath ? `/login?redirectTo=${encodeURIComponent(fullPath)}` : '/login'
        redirect(redirectUrl)
    }

    if (!profile) {
        redirect('/')
    }

    if (profile.must_change_password && !pathname.includes('/change-password')) {
        redirect('/change-password')
    }

    // オンボーディング機能の適用開始日時（2026年10月25日 17:00 JST）
    // ユーザー作成日時（user.created_at）が機能リリース以前の既存コーチは締め出さず通常通りアクセスを許可
    const ONBOARDING_FEATURE_RELEASED_AT = new Date('2026-10-25T17:00:00+09:00').getTime()
    const profileCreatedAt = (profile as { created_at?: string | null }).created_at
    const userCreatedAt = user.created_at
        ? new Date(user.created_at).getTime()
        : profileCreatedAt
        ? new Date(profileCreatedAt).getTime()
        : 0
    const isExistingCoach = userCreatedAt > 0 && userCreatedAt < ONBOARDING_FEATURE_RELEASED_AT

    // 新規コーチ（リリース日時以降に登録）でオンボーディング未完了の場合のみオンボーディング画面へ誘導
    if (
        profile.role === 'coach' &&
        !profile.onboarding_completed_at &&
        !isExistingCoach &&
        !pathname.includes('/change-password')
    ) {
        redirect('/coach/onboarding')
    }

    const safeProfile = profile as { id: string; full_name: string | null; role: string; avatar_url: string | null; email: string; coach_number: string | null }

    const cookieStore = await cookies()
    const canSwitchToCoach = canSwitchToCoachPortal(safeProfile)
    const canReturnToAdmin = Boolean(
        verifyReturnToken(cookieStore.get(PORTAL_RETURN_COOKIE_NAME)?.value, user.id)
    )

    const signOut = async () => {
        'use server'
        try {
            const supabase = await createClient()
            await supabase.auth.signOut()
        } catch (e) {
            console.error('SignOut error in DashboardLayout:', e)
        }
        redirect('/login')
    }


    return (
        <DashboardLayoutShell>
            {/* モバイル用サイドバー＆ヘッダー */}
            <MobileSidebar
                userProfile={safeProfile}
                canSwitchToCoach={canSwitchToCoach}
                canReturnToAdmin={canReturnToAdmin}
            />

            {/* デスクトップ用サイドバー */}
            <DesktopSidebar
                role={safeProfile.role}
                canSwitchToCoach={canSwitchToCoach}
                canReturnToAdmin={canReturnToAdmin}
            />

            {/* メインコンテンツ領域 */}
            <DashboardMainWrapper>
                {/* フラットスティッキーヘッダー（すりガラス・上端接地） */}
                <header className="hidden md:block sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/85 backdrop-blur-xl px-6 py-3">
                    <div className="flex items-center justify-between gap-4 min-w-0">
                        <div className="flex items-center flex-1 min-w-0">
                            <DashboardHeaderSidebarTrigger />
                            <div className="flex-1 max-w-md min-w-0 relative">
                                <Suspense fallback={
                                    <div className="h-10 w-full max-w-md bg-slate-100/70 rounded-xl animate-pulse border border-slate-200/70" />
                                }>
                                    <GlobalSearchContainer isAdmin={safeProfile.role === 'admin' || safeProfile.role === 'owner'} />
                                </Suspense>
                            </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                            {(canReturnToAdmin || canSwitchToCoach) && (
                                <PortalSwitchButton
                                    mode={canReturnToAdmin ? 'to-admin' : 'to-coach'}
                                    variant="header-desktop"
                                />
                            )}

                            {/* 通知ベル */}
                            <Suspense>
                                <NotificationBell
                                    isAdmin={safeProfile.role === 'admin' || safeProfile.role === 'owner'}
                                    userId={safeProfile.id}
                                    role={safeProfile.role}
                                />
                            </Suspense>

                            <Link
                                href="/settings"
                                className="flex items-center gap-3 min-w-0 max-w-[260px] hover:bg-slate-100/90 p-1.5 pr-3 rounded-xl transition-colors border border-transparent hover:border-slate-200/80"
                            >
                                <Avatar className="h-8 w-8 shrink-0 ring-1 ring-slate-200">
                                    <AvatarImage src={safeProfile.avatar_url || undefined} />
                                    <AvatarFallback className="bg-sky-50 text-sky-700 font-semibold text-xs">
                                        {safeProfile.full_name?.slice(0, 1) || 'U'}
                                    </AvatarFallback>
                                </Avatar>
                                <div className="hidden md:block min-w-0 text-left">
                                    <p className="text-sm font-semibold text-slate-900 leading-tight truncate">{safeProfile.full_name}</p>
                                    <div className="flex items-center mt-0.5 gap-1.5 min-w-0">
                                        <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wider shrink-0">{safeProfile.role}</p>
                                        {safeProfile.role === 'coach' ? (
                                            <p className="text-[10px] font-bold text-sky-700 font-mono bg-sky-50 px-1.5 py-0.5 rounded inline-flex w-fit items-center border border-sky-200/80 whitespace-nowrap leading-none">
                                                ID: {safeProfile.coach_number || safeProfile.id.slice(0, 8)}
                                            </p>
                                        ) : (
                                            <p className="text-[10px] text-slate-400 font-mono whitespace-nowrap truncate">
                                                ID: {safeProfile.id.slice(0, 8)}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </Link>
                        </div>
                    </div>
                </header>

                {/* メイン領域：モバイル幅での横溢れ防止とコーチボトムナビ干渉回避 */}
                <main
                    className={`relative z-10 flex-1 min-w-0 w-full px-4 py-5 md:px-6 md:py-6 space-y-6 ${
                        safeProfile.role === 'coach'
                            ? 'pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-6'
                            : 'pb-8 md:pb-6'
                    }`}
                >
                    {canReturnToAdmin && (
                        <PortalSwitchButton mode="to-admin" variant="banner" />
                    )}
                    {children}
                </main>
                {safeProfile.role === 'coach' && (
                    <Suspense fallback={<CoachBottomNav />}>
                        <CoachBottomNavWithBadge userId={safeProfile.id} />
                    </Suspense>
                )}
            </DashboardMainWrapper>
        </DashboardLayoutShell>
    )
}
