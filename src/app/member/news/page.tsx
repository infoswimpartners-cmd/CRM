import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getCachedMemberData } from '@/lib/member-data';
import {
    getMemberAnnouncements,
    getMemberRecordsAndVideos,
    getMemberStepsData,
    getRecommendedArticlesForMember,
} from '@/lib/member-portal-data';
import { inferRecommendationStage } from '@/lib/member-article-recommender';
import MemberNewsAndArticlesView from '@/components/member/MemberNewsAndArticlesView';
import type { SwimStageNumber } from '@/lib/swim-steps-master';

export default async function MemberNewsPage({
    searchParams,
}: {
    searchParams: Promise<{ tab?: string }>;
}) {
    const { user, student } = await getCachedMemberData();

    if (!user) {
        redirect('/member/login');
    }

    if (!student) {
        redirect('/member/dashboard');
    }

    const params = await searchParams;
    const initialTab = params?.tab === 'announcements' ? 'announcements' : 'articles';

    const [stepsData, announcementRes, recordsAndVideos] = await Promise.all([
        getMemberStepsData(student.id, student.birth_date),
        getMemberAnnouncements(student.id),
        getMemberRecordsAndVideos(student.id),
    ]);

    const stepMetaByNumber = new Map(stepsData.steps.map((s) => [s.step_number, s]));
    const matchedStageNumbers = stepsData.matchedGuides
        .map((g) => stepMetaByNumber.get(g.stepNumber)?.stage_number)
        .filter((s): s is SwimStageNumber => Boolean(s));
    const recommendationStage = inferRecommendationStage(
        matchedStageNumbers,
        stepsData.studentGradeBand
    );
    const recentCoachMessages = recordsAndVideos.records
        .slice(0, 5)
        .map((r) => r.coachMessage)
        .filter((msg): msg is string => Boolean(msg));

    const articles = await getRecommendedArticlesForMember(
        student,
        stepsData.currentStep,
        recommendationStage,
        recentCoachMessages
    );

    return (
        <div className="space-y-6 pb-8">
            <header className="space-y-3">
                <Link
                    href="/member/dashboard"
                    className="inline-flex items-center gap-1.5 min-h-[44px] -my-2 text-xs sm:text-sm font-medium text-[#4A657C] hover:text-[#0369A1] whitespace-nowrap transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>ホームへ戻る</span>
                </Link>

                <div className="space-y-1.5">
                    <p className="text-xs font-semibold tracking-widest uppercase text-[#0369A1]">
                        News & Articles
                    </p>
                    <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#0F2940]">
                        お知らせ・お役立ち記事
                    </h1>
                    <p className="text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#4A657C]">
                        お子様・ご本人のご年齢や練習内容に合わせた上達コラムと、事務局からのお知らせをご覧いただけます。
                    </p>
                </div>
            </header>

            <MemberNewsAndArticlesView
                announcements={announcementRes.announcements}
                articles={articles}
                initialTab={initialTab}
            />
        </div>
    );
}
