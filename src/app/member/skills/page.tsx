import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getCachedMemberData } from '@/lib/member-data';
import { getMemberStepsData } from '@/lib/member-portal-data';
import SwimStepsRoadmap from '@/components/member/SwimStepsRoadmap';

/**
 * 会員マイページ スイムステップ（Step 1〜20）ページ
 * 4ステージ制の練習ステップ・意義・プール練習・おうち練習「やってみた！」を案内する。
 */
export default async function MemberSkillsPage() {
    const { user, student } = await getCachedMemberData();

    if (!user) {
        redirect('/member/login');
    }

    if (!student) {
        redirect('/member/dashboard');
    }

    const stepsData = await getMemberStepsData(student.id);

    return (
        <div className="space-y-6 pb-8">
            {/* ページヘッダー（水色コンセプト・スマホ最適化） */}
            <section
                aria-labelledby="swim-steps-heading"
                className="bg-white border border-[#CFE7F5] rounded-2xl p-5 sm:p-7"
            >
                <Link
                    href="/member/dashboard"
                    className="inline-flex items-center gap-1.5 min-h-[44px] -my-2 text-xs sm:text-sm font-semibold text-[#4A657C] hover:text-[#0369A1] transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                    <span>ホームへ戻る</span>
                </Link>

                <p className="mt-3 text-xs font-semibold tracking-widest uppercase text-[#0369A1]">
                    Swim Steps
                </p>
                <h1
                    id="swim-steps-heading"
                    className="member-heading text-xl sm:text-2xl font-bold text-[#0F2940] mt-1"
                >
                    スイムステップ（Step 1〜20）
                </h1>
                <p className="mt-2 text-[15px] leading-[1.85] tracking-[0.02em] text-[#4A657C]">
                    今のステップの目的や上達へのつながり、プールでの練習方法に加え、ご家庭で取り組める1分プチ練習をご確認いただけます。
                </p>
            </section>

            {/* Step 1〜20 ロードマップ＆おうち練習 */}
            <SwimStepsRoadmap data={stepsData} />
        </div>
    );
}
