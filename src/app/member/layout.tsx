import { ReactNode } from 'react';
import { Plus_Jakarta_Sans, Zen_Kaku_Gothic_New } from 'next/font/google';
import MemberHeader from '@/components/layout/MemberHeader';
import MemberBottomNav from '@/components/layout/MemberBottomNav';
import MemberDesktopSidebar from '@/components/layout/MemberDesktopSidebar';
import { PortalSidebarProvider } from '@/components/layout/PortalSidebarContext';
import { GoogleTagManager } from '@/components/analytics/GoogleTagManager';
import { getCachedMemberData } from '@/lib/member-data';
import { getMemberUnreadAnnouncementCount } from '@/lib/member-portal-data';
import './member-portal.css';

// 会員マイページ専用Googleフォント設定
const plusJakartaSans = Plus_Jakarta_Sans({
    subsets: ['latin'],
    weight: ['400', '500', '600', '700'],
    variable: '--font-plus-jakarta',
    display: 'swap',
});

const zenKakuGothicNew = Zen_Kaku_Gothic_New({
    subsets: ['latin'],
    weight: ['400', '500', '700'],
    variable: '--font-zen-kaku',
    display: 'swap',
});

export default async function MembersLayout({ children }: { children: ReactNode }) {
    const { user, student, isTrioMember, isPersonalMember } = await getCachedMemberData();

    let studentName = '';
    let planName = '';
    let unreadAnnouncementCount = 0;

    if (user && student) {
        studentName = student.full_name || '';
        planName = student.membership_types?.name || '';
        unreadAnnouncementCount = await getMemberUnreadAnnouncementCount(student.id);
    }

    const isMember = isPersonalMember || isTrioMember;

    return (
        <PortalSidebarProvider storageKey="sp_member_sidebar_settings">
            <GoogleTagManager />
            <div
                className={`${plusJakartaSans.variable} ${zenKakuGothicNew.variable} member-portal-root min-h-screen flex w-full bg-[#F3FAFE] text-[#0F2940] selection:bg-[#0277B6]/15 selection:text-[#0277B6]`}
            >
                <MemberDesktopSidebar
                    studentName={studentName}
                    planName={planName}
                    isMember={isMember}
                />
                <div className="flex-1 flex flex-col min-w-0">
                    <MemberHeader
                        studentName={studentName}
                        planName={planName}
                        isMember={isMember}
                        unreadAnnouncementCount={unreadAnnouncementCount}
                    />
                    <main className="member-portal-main flex-1 w-full max-w-5xl mx-auto px-3.5 sm:px-6 pt-4 sm:pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:py-8">
                        {children}
                    </main>
                    <MemberBottomNav isMember={isMember} />
                </div>
            </div>
        </PortalSidebarProvider>
    );
}
