import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth/next';
import { Settings } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { authOptions } from '@/lib/auth';
import { getCachedMemberData } from '@/lib/member-data';
import { getMemberHomeData } from '@/lib/member-portal-data';
import { linkStudentData, syncLineId, memberSignOut } from '@/actions/member/auth';
import ClearNextAuthSession from '@/components/member/ClearNextAuthSession';
import PortalHomeView from '@/components/member/PortalHomeView';

/**
 * 会員マイページ ホーム画面（Server Component）
 * 認証・生徒データ自動紐付け・LINE連携同期を処理した上で、PortalHomeViewを描画する。
 */
export default async function MemberDashboard({
    searchParams,
}: {
    searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
    const sp = await searchParams;
    const isLinkingLine = sp?.action === 'link_line';

    const { user, student: initialStudent } = await getCachedMemberData();

    if (!user) {
        redirect('/member/login');
    }

    let student = initialStudent;
    const supabase = await createClient();

    // 1. 生徒データがまだ紐付いていない場合は自動リンクを試行
    if (!student) {
        const linkResult = await linkStudentData();
        if (linkResult.success) {
            const { student: refreshedStudent } = await getCachedMemberData();
            student = refreshedStudent;
        }
    }

    // 2. LINE連携同期（Supabase Identity連携用）
    if (student && !student.line_user_id) {
        const syncResult = await syncLineId();
        if (syncResult.success) {
            const { student: refreshedStudent } = await getCachedMemberData();
            student = refreshedStudent;
        }
    }

    // 3. NextAuth経由でのLINEアカウント連携（連携アクション時のみ）
    let lineLinkedJustNow = false;
    if (isLinkingLine && student && !student.line_user_id) {
        const nextAuthSession = await getServerSession(authOptions);
        if (nextAuthSession?.user) {
            const lineUserId = (nextAuthSession.user as { id?: string }).id;
            if (lineUserId) {
                const { error: updateError } = await supabase
                    .from('students')
                    .update({ line_user_id: lineUserId })
                    .eq('id', student.id);

                if (!updateError) {
                    student.line_user_id = lineUserId;
                    lineLinkedJustNow = true;
                }
            }
        }
    }

    // 生徒データが紐付けられなかった場合の案内画面
    if (!student) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] py-8 px-4">
                <div className="bg-white p-6 sm:p-8 rounded-2xl border border-[#CFE7F5] max-w-md w-full text-center">
                    <div className="w-12 h-12 rounded-2xl bg-[#E8F6FD] border border-[#CFE7F5] text-[#0277B6] flex items-center justify-center mx-auto mb-5">
                        <Settings className="w-6 h-6" />
                    </div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#0369A1] mb-1">
                        Account Check
                    </p>
                    <h1 className="member-heading text-xl font-bold text-[#0F2940] mb-3">
                        会員データの確認中です
                    </h1>
                    <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#4A657C] mb-6">
                        会員情報との紐付けが完了していません。ご登録のメールアドレス
                        {user.email ? `（${user.email}）` : ''}
                        とログイン情報が一致しているかご確認ください。
                    </p>
                    <form action={memberSignOut} className="w-full">
                        <button
                            type="submit"
                            className="w-full min-h-[48px] px-5 py-3 rounded-full bg-[#0277B6] hover:bg-[#036096] active:scale-[0.98] text-white text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center transition-all duration-300"
                        >
                            ログイン画面に戻る
                        </button>
                    </form>
                </div>
            </div>
        );
    }

    // ホーム画面用データを集計取得
    const homeData = await getMemberHomeData(student);

    return (
        <>
            {isLinkingLine && <ClearNextAuthSession />}
            <PortalHomeView data={homeData} lineLinkedJustNow={lineLinkedJustNow} />
        </>
    );
}
