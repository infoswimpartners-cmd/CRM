import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import NextLessonCard from '@/components/member/NextLessonCard';
import LastReportCard from '@/components/member/LastReportCard';
import LessonHistoryWidget from '@/components/member/LessonHistoryWidget';
import MemberAnnouncementsCard from '@/components/member/MemberAnnouncementsCard';
import { StudentScheduleSection } from '@/components/customers/StudentScheduleSection';
import { linkStudentData, syncLineId, memberSignOut } from '@/actions/member/auth';
import { MessageCircle, BellRing, Calendar, Crown, Sparkles, ArrowRight, LogOut, Settings } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import LineLinkButton from '@/components/member/LineLinkButton';
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import ClearNextAuthSession from '@/components/member/ClearNextAuthSession';

import { getCachedMemberData } from '@/lib/member-data';

export default async function MemberDashboard({
    searchParams
}: {
    searchParams?: Promise<{ [key: string]: string | string[] | undefined }>
}) {
    const sp = await searchParams;
    const isLinkingLine = sp?.action === 'link_line';

    const { user, student: initialStudent } = await getCachedMemberData();

    if (!user) {
        redirect('/member/login');
    }

    let student = initialStudent;
    let nextLesson = null;
    let lastReport = null;
    let historyLessons: any[] = [];
    let schedules: any[] = [];
    let unreadCount = 0;
    let notifications: any[] = [];
    let membershipType = initialStudent?.membership_types || null;

    const supabase = await createClient();
    const supabaseAdmin = createAdminClient();

    // 1. 生徒データがまだない場合は自動リンクを試行
    if (!student) {
        const linkResult = await linkStudentData();
        if (linkResult.success) {
            // 再取得
            const { student: refreshedStudent } = await getCachedMemberData();
            student = refreshedStudent;
        }
    }

    // 2. LINE連携同期（Supabase Auth の identities / app_metadata に LINE プロバイダが存在する場合のみ実行し、無駄なDB更新・再フェッチを防止）
    const hasSupabaseLineIdentity = Boolean(
        user?.identities?.some((identity: { provider?: string }) => identity.provider === 'line') ||
        (user?.app_metadata?.provider === 'line' && user?.user_metadata?.sub)
    );
    if (student && !student.line_user_id && hasSupabaseLineIdentity) {
        const syncResult = await syncLineId();
        if (syncResult.success) {
            const { student: refreshedStudent } = await getCachedMemberData();
            student = refreshedStudent;
        }
    }

    // 3. NextAuth経由でのLINEアカウント連携
    // LINEと連携するボタンからNextAuthログインが行われた場合、ここにセッションが入ります
    let lineLinkedJustNow = false;

    // 今回が連携アクションの場合のみ、NextAuthのセッションからIDを取得する
    if (isLinkingLine && student && !student.line_user_id) {
        const nextAuthSession = await getServerSession(authOptions);
        if (nextAuthSession?.user) {
            const lineUserId = (nextAuthSession.user as any).id;
            if (lineUserId) {
                const { error: updateError } = await supabase
                    .from('students')
                    .update({ line_user_id: lineUserId })
                    .eq('id', student.id);

                if (!updateError) {
                    const { syncLineDisplayNameForStudent } = await import('@/lib/line-display-name-service');
                    await syncLineDisplayNameForStudent({
                        studentId: student.id,
                        prev: {
                            name: student.full_name,
                            lineUserId: null,
                            status: student.status,
                            coachId: student.coach_id || null,
                        },
                        next: {
                            name: student.full_name,
                            lineUserId,
                            status: student.status,
                            coachId: student.coach_id || null,
                        },
                    });
                    student.line_user_id = lineUserId;
                    lineLinkedJustNow = true;
                }
            }
        }
    }

    // 3. メインデータの並列取得（高速化の肝：各カードで実際に使うカラムのみ取得）
    if (student) {
        const now = new Date().toISOString();

        const [nextLessonRes, pastLessonsRes, schedulesRes] = await Promise.all([
            // 次回のレッスン（NextLessonCard で使用するカラムのみ取得）
            supabase
                .from('lessons')
                .select('id, lesson_date, location, status, profiles:coach_id(full_name)')
                .eq('student_id', student.id)
                .neq('status', 'cancelled')
                .gte('lesson_date', now)
                .order('lesson_date', { ascending: true })
                .limit(1)
                .single(),

            // 過去のレッスン（LastReportCard で使用する最新1件のカラムのみ取得）
            supabase
                .from('lessons')
                .select('id, lesson_date, coach_comment, feedback_good, menu_description, profiles:coach_id(full_name)')
                .eq('student_id', student.id)
                .lt('lesson_date', now)
                .order('lesson_date', { ascending: false })
                .limit(1),

            // 登録された予定 (lesson_schedules)
            supabaseAdmin
                .from('lesson_schedules')
                .select(`
                    id,
                    title,
                    start_time,
                    end_time,
                    location,
                    status:billing_status,
                    notes,
                    student_id,
                    coach_id,
                    profiles (
                        full_name
                    )
                `)
                .eq('student_id', student.id)
                .order('start_time', { ascending: false })
                .limit(50)
        ]);
        
        nextLesson = nextLessonRes.data;
        historyLessons = pastLessonsRes.data || [];
        lastReport = historyLessons.length > 0 ? historyLessons[0] : null;
        // 現行DBに public.notifications テーブルが未作成のため空配列を維持（不要な空振りクエリを停止）
        notifications = [];
        schedules = schedulesRes?.data || [];
        unreadCount = 0;
    }

    if (!student) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[60vh] px-1 py-6 sm:p-6 text-center">
                <div className="bg-white p-6 sm:p-8 rounded-3xl shadow-xl border border-red-100 max-w-md w-full overflow-hidden">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-5 sm:mb-6">
                        <Settings className="w-7 h-7 sm:w-8 sm:h-8" />
                    </div>
                    <h1 className="text-xl sm:text-2xl font-black text-slate-800 mb-3 sm:mb-4">アカウント設定中</h1>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mb-6 break-words">
                        会員データの紐付けが完了していません。<br />
                        管理画面で登録されているメールアドレスと、<br className="hidden sm:inline" />
                        ログイン中のメールアドレス（{user.email}）が一致しているかご確認ください。
                    </p>
                    <form action={memberSignOut} className="w-full">
                        <Button type="submit" className="w-full bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl h-12 sm:h-14 font-bold text-sm whitespace-nowrap">
                            ログイン画面に戻る
                        </Button>
                    </form>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-8 md:space-y-12 pb-6 md:pb-12 animate-fade-in-up min-w-0">
            {/* NextAuthログインセッションの一掃用 */}
            {isLinkingLine && <ClearNextAuthSession />}
            
            {/* 挨拶とクイックアクセス */}
            <div className="flex items-center justify-between px-1 sm:px-2 pt-1 sm:pt-3 min-w-0">
                <div className="space-y-1.5 min-w-0">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-sky-50 border border-sky-100 rounded-full">
                        <Sparkles className="w-3 h-3 text-sky-500 animate-pulse shrink-0" />
                        <span className="text-[10px] text-sky-600 font-black uppercase tracking-[0.2em] whitespace-nowrap">Member Dashboard</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl md:text-4xl font-black text-slate-900 tracking-tight leading-snug pt-1 break-words">
                        {student.full_name} <span className="text-slate-400 font-medium text-xl sm:text-2xl md:text-3xl">様</span>
                    </h2>
                </div>
            </div>

            {/* 次回のレッスン */}
            {student.membership_type_id && (
                <div className="space-y-4 md:space-y-6 min-w-0">
                    <div className="flex items-center gap-3.5 sm:gap-5 px-1 sm:px-2 min-w-0">
                        <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-white border border-sky-100 shadow-[0_8px_30px_rgba(56,189,248,0.06)] flex items-center justify-center shrink-0">
                            <Calendar className="w-5 h-5 sm:w-6 sm:h-6 text-sky-500 shrink-0" />
                        </div>
                        <div className="space-y-0.5 min-w-0 flex-1">
                            <h3 className="text-lg sm:text-2xl font-black text-slate-800 tracking-tight">次回のレッスン</h3>
                            <p className="text-[10px] text-slate-400 font-black uppercase tracking-[0.25em]">Next Lesson</p>
                        </div>
                    </div>
                    <NextLessonCard 
                        lesson={nextLesson} 
                        isMember={!!student.membership_type_id} 
                    />
                </div>
            )}

            {/* お知らせ・レポートの並列グリッド */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8 min-w-0">
                {/* お知らせ */}
                <div className="space-y-3.5 sm:space-y-5 min-w-0">
                    <div className="flex items-center gap-3 px-1 sm:px-2 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center shrink-0">
                            <BellRing className="w-5 h-5 text-amber-500 shrink-0" />
                        </div>
                        <h3 className="text-base sm:text-lg font-black text-slate-800 tracking-tight truncate">重要なお知らせ</h3>
                    </div>
                    <MemberAnnouncementsCard notifications={notifications} />
                </div>

                {/* 最新のフィードバック */}
                <div className="space-y-3.5 sm:space-y-5 min-w-0">
                    <div className="flex items-center gap-3 px-1 sm:px-2 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center shrink-0">
                            <MessageCircle className="w-5 h-5 text-sky-500 shrink-0" />
                        </div>
                        <h3 className="text-base sm:text-lg font-black text-slate-800 tracking-tight truncate">前回のフィードバック</h3>
                    </div>
                    <LastReportCard report={lastReport} />
                </div>
            </div>

            {/* 登録された予定一覧（スマホ幅では角丸と余白を適正化して表示領域を確保） */}
            {student.membership_type_id && (
                <div className="space-y-4 md:space-y-6 min-w-0">
                    <div className="flex items-center gap-3.5 sm:gap-5 px-1 sm:px-2 min-w-0">
                        <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-white border border-sky-100 shadow-[0_8px_30px_rgba(56,189,248,0.06)] flex items-center justify-center shrink-0">
                            <div className="w-2 h-5 sm:h-6 bg-sky-500 rounded-full" />
                        </div>
                        <div className="space-y-0.5 min-w-0 flex-1">
                            <h3 className="text-lg sm:text-2xl font-black text-slate-800 tracking-tight">全スケジュール履歴</h3>
                            <p className="text-[10px] text-slate-400 font-black uppercase tracking-[0.25em]">Full History</p>
                        </div>
                    </div>
                    <div className="bg-white/90 backdrop-blur-3xl border border-sky-100/70 rounded-3xl md:rounded-[2.5rem] p-4 sm:p-6 md:p-8 shadow-[0_20px_60px_rgba(56,189,248,0.05)] overflow-hidden">
                        <StudentScheduleSection schedules={
                            schedules.map((s: any) => ({
                                ...s,
                                coach_full_name: Array.isArray(s.profiles) ? s.profiles[0]?.full_name : s.profiles?.full_name,
                            }))
                        } />
                    </div>
                </div>
            )}

            {/* フッターアクション */}
            <div className="pt-10 md:pt-16 pb-6 md:pb-8 text-center flex flex-col items-center gap-6 md:gap-8">
                <div className="h-px w-24 bg-gradient-to-r from-transparent via-sky-200/80 to-transparent" />
                <form action="/api/auth/signout" method="POST">
                    <button type="submit" className="group inline-flex items-center justify-center gap-3 px-7 sm:px-10 py-3.5 sm:py-4 rounded-full bg-white border border-slate-200/80 text-xs font-bold text-slate-600 hover:text-slate-900 hover:border-sky-200 hover:shadow-[0_16px_40px_rgba(56,189,248,0.1)] transition-all tracking-[0.2em] active:scale-95 shadow-xs whitespace-nowrap">
                        <LogOut className="w-4 h-4 shrink-0 group-hover:-translate-x-1 transition-transform" />
                        <span>ログアウト</span>
                    </button>
                </form>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.35em]">Swim Partners Portal v2.0</p>
            </div>
        </div>
    );
}
