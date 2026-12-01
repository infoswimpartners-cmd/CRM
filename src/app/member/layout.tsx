import { ReactNode, Suspense } from "react";
import MemberHeader from "@/components/layout/MemberHeader";
import MemberHeaderWithUnread from "@/components/layout/MemberHeaderWithUnread";
import MemberBottomNav from "@/components/layout/MemberBottomNav";
import MemberDesktopSidebar from "@/components/layout/MemberDesktopSidebar";
import { getCachedMemberData } from "@/lib/member-data";

export default async function MembersLayout({ children }: { children: ReactNode }) {
    const { user, student, isTrioMember, isPersonalMember } = await getCachedMemberData();

    const studentId = user && student ? student.id : null;
    const studentName = user && student ? (student.full_name || "") : "";
    const planName = user && student ? (student.membership_types?.name || "") : "";

    // トリオグループレッスン機能は現在全体で非表示
    const showTrio = false;
    const isMember = isPersonalMember || isTrioMember;

    return (
        <div className="min-h-screen flex w-full bg-blue-50/20 text-slate-900 selection:bg-sky-100 selection:text-sky-900">
            <MemberDesktopSidebar
                studentName={studentName}
                planName={planName}
                isTrioMember={showTrio}
                isMember={isMember}
            />
            <div className="flex-1 flex flex-col min-w-0">
                {/* 未読通知数の取得を Suspense で分離し、フォールバック時は unreadCount=0 のヘッダーを即座に表示 */}
                <Suspense
                    fallback={
                        <MemberHeader
                            unreadCount={0}
                            studentName={studentName}
                            planName={planName}
                            isTrioMember={showTrio}
                            isMember={isMember}
                        />
                    }
                >
                    <MemberHeaderWithUnread
                        studentId={studentId}
                        studentName={studentName}
                        planName={planName}
                        isTrioMember={showTrio}
                        isMember={isMember}
                    />
                </Suspense>
                {/* モバイルでは下部固定ナビ（MemberBottomNav）と重ならないよう十分な下部パディングを確保 */}
                <main className="flex-1 w-full container mx-auto px-4 py-5 pb-24 md:py-8 md:pb-8 max-w-5xl min-w-0">
                    {children}
                </main>
                <MemberBottomNav isTrioMember={showTrio} isMember={isMember} />
            </div>
        </div>
    );
}
