import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getCachedProfile } from '@/lib/auth-cache';
import {
    getPublishedPortalArticleRows,
    getSwimStepsMaster,
    type PortalFormVideo,
    type PortalHomeData,
    type PortalLessonRecord,
    type PortalMatchedGuideLink,
    type PortalMemberAnnouncement,
    type PortalStepsData,
} from '@/lib/member-portal-data';
import {
    buildMemberRecommendationProfile,
    inferRecommendationStage,
    rankArticlesForMember,
} from '@/lib/member-article-recommender';
import {
    SCHOOL_SWIMMING_GUIDELINES,
    findMatchedGuideSteps,
    resolveSchoolGradeBand,
    type SwimStageNumber,
} from '@/lib/swim-steps-master';
import MemberPersonalizationPreviewClient, {
    type PreviewPersonaBundle,
} from '@/components/admin/MemberPersonalizationPreviewClient';

export const dynamic = 'force-dynamic';

const AGE_GROUP_LABELS = {
    child: '小学生（child）',
    junior: '中高生（junior）',
    adult: '大人（adult）',
    unknown: '年齢未判定（unknown）',
} as const;

const THEME_LABELS: Record<SwimStageNumber, string> = {
    1: '水慣れ・基礎づくり',
    2: '浮く・姿勢づくり',
    3: 'クロール習得',
    4: '4泳法・フォーム改善',
};

/**
 * 管理者専用：架空サンプル会員3パターンによるマイページ・パーソナライズ確認ページ
 * 実顧客データには一切アクセスせず、本番公開記事と本番レコメンドロジックを用いて表示を確認する。
 */
export default async function AdminMemberPreviewPage() {
    const { user, profile } = await getCachedProfile();

    if (!user || !profile || (profile.role !== 'admin' && profile.role !== 'owner')) {
        redirect('/');
    }

    const [steps, articleRows] = await Promise.all([
        getSwimStepsMaster(),
        getPublishedPortalArticleRows(),
    ]);

    const stepMetaByNumber = new Map(steps.map((s) => [s.step_number, s]));
    const nowYear = new Date().getFullYear();

    const sampleDefs = [
        {
            id: 'elem_low' as const,
            label: '小2・水慣れ（初心者サンプル）',
            description:
                '8歳（小2）・直近連絡に「顔つけ」「ブクブク」「だるま浮き」を含む場合',
            fullName: 'デモ 健太',
            birthDate: `${nowYear - 8}-06-10`,
            planName: '月4回プラン【60分】',
            monthlyFee: 32000,
            monthlyQuota: 4,
            usedSessions: 2,
            remainingSessions: 2,
            coachName: '佐藤 健',
            coachTitle: '競泳指導歴8年 / 水慣れ・初心者専門',
            coachMessage:
                '今日はプールへの入水から顔つけ・口と鼻のブクブク呼吸、だるま浮きまで落ち着いてできました。お風呂でもブクブクを楽しく続けてみてください。',
            location: '都内契約プール A',
            videos: [] as PortalFormVideo[],
            announcements: [
                {
                    id: 'demo-ann-low-1',
                    title: '年末年始の営業日程と事務局対応について',
                    content:
                        '12月30日〜1月3日は事務局窓口をお休みいたします。期間中の緊急ご連絡は公式LINEまでお送りください。',
                    priority: 'normal' as const,
                    category: 'schedule' as const,
                    publishedAt: '2026-12-08T09:00:00Z',
                    isRead: false,
                },
            ] satisfies PortalMemberAnnouncement[],
        },
        {
            id: 'elem_high' as const,
            label: '小5・クロール＆動画あり',
            description:
                '11歳（小5）・直近連絡に「けのび」「バタ足」「クロール」「息継ぎ」「25m」を含む場合',
            fullName: 'デモ 陽菜',
            birthDate: `${nowYear - 11}-05-20`,
            planName: '月4回プラン【60分】',
            monthlyFee: 32000,
            monthlyQuota: 4,
            usedSessions: 1,
            remainingSessions: 3,
            coachName: '高橋 遥',
            coachTitle: '元実業団選手 / フォーム指導・25m完泳専任',
            coachMessage:
                'けのびからのバタ足が安定し、クロールのローリング横向き呼吸で息継ぎがスムーズになりました。次回は25m完泳を目指しましょう。',
            location: '品川区営プール',
            videos: [
                {
                    id: 'demo-vid-1',
                    lessonId: 'demo-lesson-high',
                    recordedDate: '2026-12-09',
                    title: 'クロール息継ぎ・ローリング（After）',
                    tag: 'after',
                    mediaType: 'video',
                    videoUrl: null,
                    youtubeVideoId: null,
                    thumbnailUrl: null,
                    coachNote: '片耳を残した呼吸ができています。',
                    coachName: '高橋 遥',
                    stepNumber: 12,
                },
                {
                    id: 'demo-vid-2',
                    lessonId: 'demo-lesson-high',
                    recordedDate: '2026-11-25',
                    title: 'けのび〜バタ足（Before）',
                    tag: 'before',
                    mediaType: 'video',
                    videoUrl: null,
                    youtubeVideoId: null,
                    thumbnailUrl: null,
                    coachNote: '目線を真下に向ける意識で改善しました。',
                    coachName: '高橋 遥',
                    stepNumber: 7,
                },
            ] satisfies PortalFormVideo[],
            announcements: [
                {
                    id: 'demo-ann-high-1',
                    title: '【重要】年末年始のレッスン日程調整はお早めにお願いいたします',
                    content:
                        '12月下旬〜1月上旬は施設休館日がございます。担当コーチ公式LINEにてご希望日時をお早めにご相談ください。',
                    priority: 'high' as const,
                    category: 'important' as const,
                    publishedAt: '2026-12-09T09:00:00Z',
                    isRead: false,
                },
                {
                    id: 'demo-ann-high-2',
                    title: '会員マイページに「学校体育の目安」機能を追加しました',
                    content:
                        '文部科学省の学習指導要領に基づく学年別目安を練習ガイドページからご確認いただけます。',
                    priority: 'normal' as const,
                    category: 'notice' as const,
                    publishedAt: '2026-12-05T09:00:00Z',
                    isRead: true,
                },
            ] satisfies PortalMemberAnnouncement[],
        },
        {
            id: 'adult' as const,
            label: '大人・平泳ぎフォーム改善',
            description:
                '35歳（大人）・直近連絡に「平泳ぎ」「かえる足」「グライド」「25m」を含む場合',
            fullName: 'デモ 美咲',
            birthDate: '1991-06-15',
            planName: '月2回プラン【60分】',
            monthlyFee: 17400,
            monthlyQuota: 2,
            usedSessions: 1,
            remainingSessions: 1,
            coachName: '中村 翔太',
            coachTitle: '大人向け4泳法・リカバリー指導担当',
            coachMessage:
                '平泳ぎのかえる足の足首返しと、ひと蹴りごとのグライドの伸びを意識して25mを楽に泳ぐフォームを整理しました。',
            location: '渋谷区スポーツセンター',
            videos: [
                {
                    id: 'demo-vid-adult-1',
                    lessonId: 'demo-lesson-adult',
                    recordedDate: '2026-12-07',
                    title: '平泳ぎ グライドとタイミング確認',
                    tag: 'progress',
                    mediaType: 'video',
                    videoUrl: null,
                    youtubeVideoId: null,
                    thumbnailUrl: null,
                    coachNote: '蹴り終わり後の2秒の伸びがとても綺麗です。',
                    coachName: '中村 翔太',
                    stepNumber: 18,
                },
            ] satisfies PortalFormVideo[],
            announcements: [
                {
                    id: 'demo-ann-adult-1',
                    title: '年末年始の営業日程と事務局対応について',
                    content:
                        '12月30日〜1月3日は事務局窓口をお休みいたします。期間中の緊急ご連絡は公式LINEまでお送りください。',
                    priority: 'normal' as const,
                    category: 'schedule' as const,
                    publishedAt: '2026-12-08T09:00:00Z',
                    isRead: true,
                },
            ] satisfies PortalMemberAnnouncement[],
        },
    ];

    const personas: PreviewPersonaBundle[] = sampleDefs.map((sample) => {
        const fakeStudent = {
            id: `preview-${sample.id}`,
            full_name: sample.fullName,
            birth_date: sample.birthDate,
            is_two_person_lesson: false,
            apply_pair_pricing: false,
        };

        const studentGradeBand = resolveSchoolGradeBand(sample.birthDate);
        const matchedSteps = findMatchedGuideSteps([sample.coachMessage], steps, 3);
        const matchedGuides = matchedSteps.map((item) => ({
            stepNumber: item.step.step_number,
            matchedKeywords: item.matchedKeywords,
        }));
        const matchedStageNumbers = matchedSteps.map((item) => item.step.stage_number);
        const inferredStage = inferRecommendationStage(matchedStageNumbers, studentGradeBand);

        const recProfile = buildMemberRecommendationProfile(
            fakeStudent,
            1,
            inferredStage,
            [sample.coachMessage]
        );
        const rankedArticles = rankArticlesForMember(articleRows, recProfile);

        const homeMatchedGuides: PortalMatchedGuideLink[] = matchedSteps
            .slice(0, 2)
            .map((entry) => ({
                stepNumber: entry.step.step_number,
                title: entry.step.title,
                stageName: entry.step.stage_name,
                matchedKeywords: entry.matchedKeywords,
            }));

        const latestRecord: PortalLessonRecord = {
            id: `demo-lesson-${sample.id}`,
            lessonDate: '2026-12-09',
            coachName: sample.coachName,
            location: sample.location,
            coachMessage: sample.coachMessage,
            hasCoachMessage: true,
            mediaCount: sample.videos.length,
        };

        const videosByStep: Record<number, PortalFormVideo[]> = {};
        for (const v of sample.videos) {
            if (!v.stepNumber) continue;
            if (!videosByStep[v.stepNumber]) videosByStep[v.stepNumber] = [];
            videosByStep[v.stepNumber].push(v);
        }

        const homeData: PortalHomeData = {
            student: fakeStudent,
            coach: {
                id: `demo-coach-${sample.id}`,
                fullName: sample.coachName,
                title: sample.coachTitle,
                bio: '丁寧なフォーム解説と、無理なく続けられる練習メニューの提案を大切にしています。',
                avatarUrl: null,
                lineUrl: 'https://lin.ee/qBxQj0v',
            },
            quota: {
                planName: sample.planName,
                monthlyFee: sample.monthlyFee,
                isPackage: false,
                isSinglePlan: false,
                monthlyQuota: sample.monthlyQuota,
                rolloverCount: 0,
                effectiveQuota: sample.monthlyQuota,
                usedSessions: sample.usedSessions,
                remainingSessions: sample.remainingSessions,
                billingCycleEnd: '2026-12-31',
                pendingSchedules: [],
                nextBillingAmount: sample.monthlyFee,
            },
            latestRecord,
            latestVideos: sample.videos,
            stepSummary: {
                currentStep: 1,
                currentStepTitle: '',
                stageNumber: inferredStage ?? 1,
                stageName: '',
                coachStepMemo: null,
                clearedCount: 0,
                homePracticeDoneCount: 0,
                totalSteps: steps.length,
            },
            announcements: sample.announcements.slice(0, 2),
            unreadAnnouncementCount: sample.announcements.filter((a) => !a.isRead).length,
            recommendedArticles: rankedArticles.slice(0, 3),
            studentGradeBand,
            homeMatchedGuides,
            officeLineUrl: 'https://lin.ee/qBxQj0v',
        };

        const stepsData: PortalStepsData = {
            steps,
            currentStep: 1,
            coachStepMemo: null,
            progressMap: {},
            videosByStep,
            clearedCount: 0,
            homePracticeDoneCount: 0,
            studentGradeBand,
            matchedGuides,
        };

        const gradeMeta = studentGradeBand
            ? SCHOOL_SWIMMING_GUIDELINES.find((g) => g.id === studentGradeBand)
            : null;

        return {
            id: sample.id,
            label: sample.label,
            description: sample.description,
            diagnostics: {
                ageGroupLabel: AGE_GROUP_LABELS[recProfile.ageGroup],
                gradeBandLabel: gradeMeta ? gradeMeta.gradeLabel : '学校体育の該当なし（大人・未就学等）',
                inferredThemeLabel: inferredStage
                    ? THEME_LABELS[inferredStage]
                    : '指定なし（年齢・連絡キーワード基準）',
                matchedGuideTitles: matchedSteps.map(
                    (m) =>
                        `${stepMetaByNumber.get(m.step.step_number)?.title || ''} (${m.matchedKeywords.slice(0, 2).join('・')})`
                ),
                topArticles: rankedArticles.slice(0, 3).map((a) => ({
                    title: a.title,
                    score: a.score,
                    reason: a.recommendReason,
                })),
            },
            homeData,
            stepsData,
            records: [latestRecord],
            videos: sample.videos,
            announcements: sample.announcements,
            articles: rankedArticles,
        };
    });

    return (
        <div className="space-y-6 pb-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <Link
                        href="/admin/announcements"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-sky-700 mb-2"
                    >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>管理画面へ戻る</span>
                    </Link>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                        会員マイページ パーソナライズ確認デモ
                    </h1>
                    <p className="text-sm text-slate-600 mt-1">
                        本番のパーソナライズロジックが顧客タイプごとに正しく出し分けられるかを確認する管理者専用画面です。
                    </p>
                </div>
            </div>

            <MemberPersonalizationPreviewClient personas={personas} />
        </div>
    );
}
