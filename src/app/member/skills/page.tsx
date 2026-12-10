import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getCachedMemberData } from '@/lib/member-data';
import { getMemberStepsData } from '@/lib/member-portal-data';
import SwimStepsRoadmap from '@/components/member/SwimStepsRoadmap';

/**
 * 会員マイページ 水泳練習ガイド・学校体育の目安ページ
 * クリア管理を設けず、練習の意味・おうちでの1分練習・文部科学省学習指導要領に基づく学校体育の目安を案内する。
 */
export default async function MemberSkillsPage({
    searchParams,
}: {
    searchParams: Promise<{ guide?: string }>;
}) {
    const { user, student } = await getCachedMemberData();

    if (!user) {
        redirect('/member/login');
    }

    if (!student) {
        redirect('/member/dashboard');
    }

    const params = await searchParams;
    const rawGuide = params?.guide ? Number(params.guide) : NaN;
    const initialGuideNumber =
        Number.isInteger(rawGuide) && rawGuide >= 1 && rawGuide <= 20 ? rawGuide : null;

    const stepsData = await getMemberStepsData(student.id, student.birth_date);

    return (
        <div className="space-y-6 pb-8">
            {/* ページヘッダー（水色コンセプト・スマホ最適化） */}
            <section
                aria-labelledby="swim-steps-heading"
                className="bg-white border border-[#CFE7F5] rounded-2xl p-4 sm:p-7 overflow-hidden"
            >
                <Link
                    href="/member/dashboard"
                    className="inline-flex items-center gap-1.5 min-h-[44px] -my-2 text-xs sm:text-sm font-semibold text-[#4A657C] hover:text-[#0369A1] transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                    <span>ホームへ戻る</span>
                </Link>

                <p className="mt-3 text-xs font-semibold tracking-widest uppercase text-[#0369A1]">
                    SWIMMING GUIDE
                </p>
                <h1
                    id="swim-steps-heading"
                    className="member-heading text-lg sm:text-2xl font-bold text-[#0F2940] mt-1"
                >
                    水泳練習ガイド・学校体育の目安
                </h1>
                <p className="mt-2 text-[14px] sm:text-[15px] leading-[1.8] tracking-[0.02em] text-[#4A657C]">
                    各練習の意味やおうちでできる1分プチ練習をいつでも調べられるガイドと、文部科学省の学習指導要領に基づく学校体育の目安をまとめています。
                </p>
            </section>

            {/* 学校体育の目安＆水泳練習ガイド（辞書型メニュー） */}
            <SwimStepsRoadmap data={stepsData} initialOpenStepNumber={initialGuideNumber} />
        </div>
    );
}
