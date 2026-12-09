import { ReactNode } from 'react';
import { Plus_Jakarta_Sans, Zen_Kaku_Gothic_New } from 'next/font/google';
import MemberHeader from '@/components/layout/MemberHeader';
import MemberBottomNav from '@/components/layout/MemberBottomNav';
import MemberDesktopSidebar from '@/components/layout/MemberDesktopSidebar';
import { getCachedMemberData } from '@/lib/member-data';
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

    if (user && student) {
        studentName = student.full_name || '';
        planName = student.membership_types?.name || '';
    }

    const isMember = isPersonalMember || isTrioMember;

    return (
        <div
            className={`${plusJakartaSans.variable} ${zenKakuGothicNew.variable} member-portal-root min-h-screen flex w-full bg-[#F8FAFC] text-[#0F172A] selection:bg-[#0E4D64]/10 selection:text-[#0E4D64]`}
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
                />
                <main className="member-portal-main flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-24 lg:py-8">
                    {children}
                </main>
                <MemberBottomNav isMember={isMember} />
            </div>
        </div>
    );
}
