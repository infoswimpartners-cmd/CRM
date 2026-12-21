import { createAdminClient } from '@/lib/supabase/admin';
import { normalizeMembershipLimits } from '@/lib/membership-utils';
import { SWIM_SKILLS_MASTER, type SwimSkillItem } from '@/lib/swim-skills-master';
import {
    SWIM_STEPS_MASTER,
    findMatchedGuideSteps,
    resolveSchoolGradeBand,
    type SchoolGradeBand,
    type SwimStageNumber,
    type SwimStepItem,
} from '@/lib/swim-steps-master';
import {
    buildMemberRecommendationProfile,
    inferRecommendationStage,
    rankArticlesForMember,
    resolveArticleCategoryLabel,
    type PortalArticleCard,
    type RawGeneratedArticleRow,
} from '@/lib/member-article-recommender';
import {
    sanitizeArticleHtml,
    sanitizeFaqAnswer,
    stripRawCompetitorMarkdownSection,
} from '@/lib/site/cms';

export type { SwimSkillItem } from '@/lib/swim-skills-master';
export type { SchoolGradeBand, SwimStageNumber, SwimStepItem } from '@/lib/swim-steps-master';
export type { PortalArticleCard, RawGeneratedArticleRow } from '@/lib/member-article-recommender';

/** 担当コーチ情報 */
export interface PortalCoachInfo {
    id: string;
    fullName: string;
    title: string;
    bio: string | null;
    avatarUrl: string | null;
    lineUrl: string | null;
}

/** 今月の受講枠・請求サマリー */
export interface PortalQuotaSummary {
    planName: string;
    monthlyFee: number;
    isPackage: boolean;
    isSinglePlan: boolean;
    monthlyQuota: number;
    rolloverCount: number;
    effectiveQuota: number;
    usedSessions: number;
    remainingSessions: number;
    billingCycleEnd: string | null;
    pendingSchedules: Array<{
        id: string;
        start_time: string;
        title: string;
        price: number;
    }>;
    nextBillingAmount: number;
}

/** レッスン連絡・フィードバック記録（コーチ報告フォーム連動） */
export interface PortalLessonRecord {
    id: string;
    lessonDate: string;
    coachName: string;
    location: string;
    /** コーチ報告フォーム「お客様へのフィードバック（顧客への連絡ボックス）」 */
    coachMessage: string | null;
    hasCoachMessage: boolean;
    mediaCount: number;
}

/** フォーム動画・写真ライブラリ項目 */
export interface PortalFormVideo {
    id: string;
    lessonId: string;
    recordedDate: string;
    title: string;
    tag: 'before' | 'after' | 'progress';
    mediaType: 'youtube' | 'video' | 'image';
    videoUrl: string | null;
    youtubeVideoId: string | null;
    thumbnailUrl: string | null;
    coachNote: string | null;
    coachName: string;
    stepNumber: number | null;
}

/** 生徒ごとのステップ習得＆おうち練習状態 */
export interface StudentStepProgressItem {
    stepNumber: number;
    clearedAt: string | null;
    homePracticeDone: boolean;
    homePracticeDoneAt: string | null;
}

/** ホーム画面向けステップ進捗サマリー */
export interface PortalStepSummary {
    currentStep: number;
    currentStepTitle: string;
    stageNumber: SwimStageNumber;
    stageName: string;
    coachStepMemo: string | null;
    clearedCount: number;
    homePracticeDoneCount: number;
    totalSteps: number;
}

/** ステップ・練習ガイド画面向け集約データ */
export interface PortalStepsData {
    steps: SwimStepItem[];
    currentStep: number;
    coachStepMemo: string | null;
    progressMap: Record<number, StudentStepProgressItem>;
    videosByStep: Record<number, PortalFormVideo[]>;
    clearedCount: number;
    homePracticeDoneCount: number;
    studentGradeBand: SchoolGradeBand | null;
    matchedGuides: Array<{
        stepNumber: number;
        matchedKeywords: string[];
    }>;
}

/** 会員向けお知らせ項目 */
export interface PortalMemberAnnouncement {
    id: string;
    title: string;
    content: string;
    priority: 'normal' | 'high';
    category: 'notice' | 'campaign' | 'schedule' | 'important';
    publishedAt: string;
    isRead: boolean;
}

/** ホームページ連動お役立ち記事詳細 */
export interface PortalArticleDetail extends PortalArticleCard {
    contentMd: string;
    contentHtml: string;
    faqItems: Array<{ question: string; answer: string }>;
}

/** 会員ホーム画面に表示する関連練習ガイドリンク */
export interface PortalMatchedGuideLink {
    stepNumber: number;
    title: string;
    stageName: string;
    matchedKeywords: string[];
}

/** 会員ホーム画面集約データ */
export interface PortalHomeData {
    student: any;
    coach: PortalCoachInfo | null;
    quota: PortalQuotaSummary;
    latestRecord: PortalLessonRecord | null;
    latestVideos: PortalFormVideo[];
    stepSummary: PortalStepSummary;
    announcements: PortalMemberAnnouncement[];
    unreadAnnouncementCount: number;
    recommendedArticles: PortalArticleCard[];
    studentGradeBand: SchoolGradeBand | null;
    homeMatchedGuides: PortalMatchedGuideLink[];
    officeLineUrl: string;
}

/** メディア詳細項目（レッスン詳細画面用） */
export interface PortalLessonMediaItem {
    id: string;
    media_type: 'video' | 'image' | 'youtube';
    storage_path: string | null;
    youtube_video_id: string | null;
    caption: string | null;
    title: string | null;
    tag: 'before' | 'after' | 'progress';
    thumbnail_url: string | null;
    display_order: number;
}

const DEFAULT_OFFICE_LINE_URL = 'https://lin.ee/qBxQj0v';
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 事務局公式LINE URLを取得 */
function resolveOfficeLineUrl(): string {
    const configured =
        process.env.NEXT_PUBLIC_OFFICIAL_LINE_URL || process.env.OFFICIAL_LINE_URL || '';
    if (!configured || configured.includes('@swim_partners')) {
        return DEFAULT_OFFICE_LINE_URL;
    }
    return configured;
}

/** スキーマ未反映（新カラム・新テーブル不在・リレーション未定義）エラーか判定 */
function isSchemaFallbackError(error: any): boolean {
    if (!error) return false;
    const code = String(error.code || '');
    const message = String(error.message || '').toLowerCase();
    return (
        code === '42703' ||
        code === '42P01' ||
        code === 'PGRST200' ||
        code === 'PGRST204' ||
        code === 'PGRST205' ||
        message.includes('column') ||
        message.includes('does not exist') ||
        message.includes('schema cache') ||
        message.includes('relationship')
    );
}

/** 配列/単一オブジェクトで返るリレーションを安全に取り出す */
function unwrapRelation<T = any>(rel: T | T[] | null | undefined): T | null {
    if (!rel) return null;
    return Array.isArray(rel) ? (rel[0] ?? null) : rel;
}

/** メディアタグを安全な列挙値へ正規化 */
function normalizeMediaTag(rawTag: unknown): 'before' | 'after' | 'progress' {
    if (rawTag === 'before' || rawTag === 'after' || rawTag === 'progress') {
        return rawTag;
    }
    return 'progress';
}

/** JST基準で当月・前月・翌月の境界ISO文字列を算出 */
function getJstMonthBoundaries(baseDate: Date = new Date()) {
    const jstNow = new Date(baseDate.getTime() + JST_OFFSET_MS);
    const year = jstNow.getUTCFullYear();
    const month = jstNow.getUTCMonth();

    const monthStartIso = new Date(Date.UTC(year, month, 1, -9, 0, 0)).toISOString();
    const nextMonthStartIso = new Date(Date.UTC(year, month + 1, 1, -9, 0, 0)).toISOString();
    const prevMonthStartIso = new Date(Date.UTC(year, month - 1, 1, -9, 0, 0)).toISOString();

    // 当月末日（YYYY-MM-DD）
    const endOfMonthDate = new Date(Date.UTC(year, month + 1, 0));
    const yyyy = endOfMonthDate.getUTCFullYear();
    const mm = String(endOfMonthDate.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(endOfMonthDate.getUTCDate()).padStart(2, '0');
    const monthEndYmd = `${yyyy}-${mm}-${dd}`;

    return {
        year,
        month,
        monthStartIso,
        nextMonthStartIso,
        prevMonthStartIso,
        monthEndYmd,
    };
}

/** DBのlessons行をPortalLessonRecordに変換（コーチ報告フォームの顧客への連絡ボックス連動・社内記録は非公開） */
function mapLessonToRecord(lesson: any): PortalLessonRecord {
    const profile = unwrapRelation(lesson.profiles);
    const mediaList = Array.isArray(lesson.lesson_media) ? lesson.lesson_media : [];

    // コーチ報告フォームの「お客様へのフィードバック (coach_comment)」を最優先で使用（menu_descriptionは社内非公開のため絶対に出さない）
    const primaryComment =
        typeof lesson.coach_comment === 'string' && lesson.coach_comment.trim()
            ? lesson.coach_comment.trim()
            : '';

    let coachMessage: string | null = primaryComment || null;

    if (!coachMessage) {
        const legacyParts = [
            typeof lesson.feedback_good === 'string' ? lesson.feedback_good.trim() : '',
            typeof lesson.feedback_next === 'string' ? lesson.feedback_next.trim() : '',
        ].filter(Boolean);
        if (legacyParts.length > 0) {
            coachMessage = legacyParts.join('\n\n');
        }
    }

    return {
        id: lesson.id,
        lessonDate: lesson.lesson_date,
        coachName: profile?.full_name || '担当コーチ',
        location: lesson.location || '場所未設定',
        coachMessage,
        hasCoachMessage: Boolean(coachMessage),
        mediaCount: mediaList.length,
    };
}

/** DBのlesson_media行をPortalFormVideoに変換 */
function mapMediaToFormVideo(media: any, lesson: any): PortalFormVideo {
    const profile = unwrapRelation(lesson.profiles);
    const mediaType: 'youtube' | 'video' | 'image' =
        media.media_type === 'youtube' || media.media_type === 'video' || media.media_type === 'image'
            ? media.media_type
            : 'video';

    const youtubeVideoId = media.youtube_video_id || null;
    const storagePath = media.storage_path || null;

    const defaultThumbnail =
        mediaType === 'youtube' && youtubeVideoId
            ? `https://img.youtube.com/vi/${youtubeVideoId}/mqdefault.jpg`
            : mediaType === 'image'
                ? storagePath
                : null;

    const fallbackTitle =
        mediaType === 'image' ? 'レッスン写真' : 'フォーム動画';

    return {
        id: media.id,
        lessonId: lesson.id,
        recordedDate: lesson.lesson_date,
        title: (typeof media.title === 'string' && media.title.trim()) || (typeof media.caption === 'string' && media.caption.trim()) || fallbackTitle,
        tag: normalizeMediaTag(media.tag),
        mediaType,
        videoUrl: storagePath,
        youtubeVideoId,
        thumbnailUrl: media.thumbnail_url || defaultThumbnail,
        coachNote: media.caption || null,
        coachName: profile?.full_name || '担当コーチ',
        stepNumber:
            typeof media.step_number === 'number' &&
            media.step_number >= 1 &&
            media.step_number <= 20
                ? media.step_number
                : null,
    };
}

/** DBのlesson_media行を詳細表示用メディアアイテムに変換 */
function mapMediaToDetailItem(media: any): PortalLessonMediaItem {
    const mediaType: 'youtube' | 'video' | 'image' =
        media.media_type === 'youtube' || media.media_type === 'video' || media.media_type === 'image'
            ? media.media_type
            : 'video';

    return {
        id: media.id,
        media_type: mediaType,
        storage_path: media.storage_path || null,
        youtube_video_id: media.youtube_video_id || null,
        caption: media.caption || null,
        title: media.title || null,
        tag: normalizeMediaTag(media.tag),
        thumbnail_url: media.thumbnail_url || null,
        display_order: typeof media.display_order === 'number' ? media.display_order : 0,
    };
}

/**
 * 水泳スキル解説マスタを取得
 * DBにswim_skillsが存在しない・取得エラー時は静的マスタへ安全にフォールバックします。
 */
export async function getSwimSkillsMaster(): Promise<SwimSkillItem[]> {
    try {
        const supabaseAdmin = createAdminClient();
        const { data, error } = await supabaseAdmin
            .from('swim_skills')
            .select('level, category, title, why_important, goal_connection, check_points')
            .order('level', { ascending: true });

        if (error || !data || data.length === 0) {
            if (error && !isSchemaFallbackError(error)) {
                console.warn('[member-portal-data] swim_skills fetch fallback:', error.message);
            }
            return SWIM_SKILLS_MASTER;
        }

        // 20件揃っていない場合はマスターで補完して1〜20を保証
        const dbMap = new Map<number, SwimSkillItem>();
        for (const row of data) {
            dbMap.set(Number(row.level), {
                level: Number(row.level),
                category: String(row.category || ''),
                title: String(row.title || ''),
                why_important: String(row.why_important || ''),
                goal_connection: String(row.goal_connection || ''),
                check_points: Array.isArray(row.check_points) ? row.check_points.map(String) : [],
            });
        }

        return SWIM_SKILLS_MASTER.map((fallback) => dbMap.get(fallback.level) ?? fallback);
    } catch (err) {
        console.warn('[member-portal-data] getSwimSkillsMaster exception fallback:', err);
        return SWIM_SKILLS_MASTER;
    }
}

/**
 * Step 1〜20（4ステージ制）スイムステップマスタを取得
 * DB未適用・取得エラー時は静的マスタへ安全にフォールバックします。
 */
export async function getSwimStepsMaster(): Promise<SwimStepItem[]> {
    try {
        const supabaseAdmin = createAdminClient();
        const { data, error } = await supabaseAdmin
            .from('swim_steps')
            .select(
                'step_number, stage_number, stage_name, title, why_important, goal_connection, pool_approaches, home_practice_title, home_practice_desc, clear_criteria'
            )
            .order('step_number', { ascending: true });

        if (error || !data || data.length === 0) {
            if (error && !isSchemaFallbackError(error)) {
                console.warn('[member-portal-data] swim_steps fetch fallback:', error.message);
            }
            return SWIM_STEPS_MASTER;
        }

        const masterMap = new Map<number, SwimStepItem>(
            SWIM_STEPS_MASTER.map((item) => [item.step_number, item])
        );
        const dbMap = new Map<number, SwimStepItem>();
        for (const row of data) {
            const stepNum = Number(row.step_number);
            const rawStage = Number(row.stage_number);
            const stageNum: SwimStageNumber =
                rawStage === 1 || rawStage === 2 || rawStage === 3 || rawStage === 4
                    ? rawStage
                    : 1;
            const masterMeta = masterMap.get(stepNum);
            dbMap.set(stepNum, {
                step_number: stepNum,
                stage_number: stageNum,
                stage_name: String(row.stage_name || ''),
                title: String(row.title || ''),
                why_important: String(row.why_important || ''),
                goal_connection: String(row.goal_connection || ''),
                pool_approaches: Array.isArray(row.pool_approaches)
                    ? row.pool_approaches.map(String)
                    : [],
                home_practice_title: row.home_practice_title ? String(row.home_practice_title) : null,
                home_practice_desc: row.home_practice_desc ? String(row.home_practice_desc) : null,
                clear_criteria: String(row.clear_criteria || ''),
                school_grade_band: masterMeta?.school_grade_band,
                school_grade_badge: masterMeta?.school_grade_badge,
                school_guideline_note: masterMeta?.school_guideline_note,
                match_keywords: masterMeta?.match_keywords,
            });
        }

        return SWIM_STEPS_MASTER.map((fallback) => dbMap.get(fallback.step_number) ?? fallback);
    } catch (err) {
        console.warn('[member-portal-data] getSwimStepsMaster exception fallback:', err);
        return SWIM_STEPS_MASTER;
    }
}

/**
 * 生徒別のステップ進捗（現在ステップ・おうち練習「やってみた！」・紐づけ動画）を取得
 */
export async function getMemberStepsData(
    studentId: string,
    fallbackBirthDate?: string | null
): Promise<PortalStepsData> {
    const steps = await getSwimStepsMaster();
    const fallbackGradeBand = resolveSchoolGradeBand(fallbackBirthDate);
    const defaultData: PortalStepsData = {
        steps,
        currentStep: 1,
        coachStepMemo: null,
        progressMap: {},
        videosByStep: {},
        clearedCount: 0,
        homePracticeDoneCount: 0,
        studentGradeBand: fallbackGradeBand,
        matchedGuides: [],
    };

    if (!studentId) return defaultData;

    try {
        const supabaseAdmin = createAdminClient();

        const [studentStepRes, progressRes, recordsAndVideos] = await Promise.all([
            supabaseAdmin
                .from('students')
                .select('current_step, coach_step_memo, birth_date')
                .eq('id', studentId)
                .maybeSingle(),
            supabaseAdmin
                .from('student_step_progress')
                .select('step_number, cleared_at, home_practice_done, home_practice_done_at')
                .eq('student_id', studentId),
            getMemberRecordsAndVideos(studentId),
        ]);

        let currentStep = 1;
        let coachStepMemo: string | null = null;
        let studentBirthDate: string | null = fallbackBirthDate ?? null;

        if (!studentStepRes.error && studentStepRes.data) {
            const rawStep = Number(studentStepRes.data.current_step);
            if (Number.isInteger(rawStep) && rawStep >= 1 && rawStep <= 20) {
                currentStep = rawStep;
            }
            if (
                typeof studentStepRes.data.coach_step_memo === 'string' &&
                studentStepRes.data.coach_step_memo.trim()
            ) {
                coachStepMemo = studentStepRes.data.coach_step_memo.trim();
            }
            if (studentStepRes.data.birth_date) {
                studentBirthDate = String(studentStepRes.data.birth_date);
            }
        } else if (studentStepRes.error && isSchemaFallbackError(studentStepRes.error) && !studentBirthDate) {
            const { data: birthOnly } = await supabaseAdmin
                .from('students')
                .select('birth_date')
                .eq('id', studentId)
                .maybeSingle();
            if (birthOnly?.birth_date) {
                studentBirthDate = String(birthOnly.birth_date);
            }
        }

        const progressMap: Record<number, StudentStepProgressItem> = {};
        if (!progressRes.error && Array.isArray(progressRes.data)) {
            for (const row of progressRes.data) {
                const sn = Number(row.step_number);
                if (!Number.isInteger(sn) || sn < 1 || sn > 20) continue;
                progressMap[sn] = {
                    stepNumber: sn,
                    clearedAt: row.cleared_at ? String(row.cleared_at) : null,
                    homePracticeDone: Boolean(row.home_practice_done),
                    homePracticeDoneAt: row.home_practice_done_at
                        ? String(row.home_practice_done_at)
                        : null,
                };
            }
        } else if (progressRes.error && !isSchemaFallbackError(progressRes.error)) {
            console.warn('[member-portal-data] student_step_progress fetch error:', progressRes.error);
        }

        const videosByStep: Record<number, PortalFormVideo[]> = {};
        for (const video of recordsAndVideos.videos) {
            if (!video.stepNumber) continue;
            if (!videosByStep[video.stepNumber]) {
                videosByStep[video.stepNumber] = [];
            }
            videosByStep[video.stepNumber].push(video);
        }

        const progressItems = Object.values(progressMap);
        const clearedCount = progressItems.filter((item) => Boolean(item.clearedAt)).length;
        const homePracticeDoneCount = progressItems.filter((item) => item.homePracticeDone).length;

        const studentGradeBand = resolveSchoolGradeBand(studentBirthDate);
        const recentMessages = recordsAndVideos.records
            .slice(0, 5)
            .map((r) => r.coachMessage)
            .filter((msg): msg is string => Boolean(msg));
        const matchedGuides = findMatchedGuideSteps(recentMessages, steps, 3).map((item) => ({
            stepNumber: item.step.step_number,
            matchedKeywords: item.matchedKeywords,
        }));

        return {
            steps,
            currentStep,
            coachStepMemo,
            progressMap,
            videosByStep,
            clearedCount,
            homePracticeDoneCount,
            studentGradeBand,
            matchedGuides,
        };
    } catch (err) {
        console.warn('[member-portal-data] getMemberStepsData fallback:', err);
        return defaultData;
    }
}

/**
 * 担当コーチ情報を取得（student.coach_id または student_coaches テーブルを参照）
 */
async function getPortalCoachInfo(student: any): Promise<PortalCoachInfo | null> {
    if (!student?.id) return null;

    try {
        const supabaseAdmin = createAdminClient();

        // student_coaches からメイン担当を優先取得
        let coachId: string | null = null;
        const { data: coachRelations } = await supabaseAdmin
            .from('student_coaches')
            .select('coach_id, role')
            .eq('student_id', student.id);

        if (coachRelations && coachRelations.length > 0) {
            const mainRel = coachRelations.find((r: any) => r.role === 'main');
            coachId = mainRel?.coach_id || student.coach_id || coachRelations[0]?.coach_id || null;
        } else {
            coachId = student.coach_id || null;
        }

        if (!coachId) return null;

        // 新カラム（coach_title, coach_bio）を含めて取得を試行し、失敗時は既存カラムのみでリトライ
        let profile: any = null;
        const { data: profileWithNewCols, error: newColError } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, avatar_url, line_friend_url, coach_title, coach_bio')
            .eq('id', coachId)
            .maybeSingle();

        if (newColError && isSchemaFallbackError(newColError)) {
            const { data: profileLegacy } = await supabaseAdmin
                .from('profiles')
                .select('id, full_name, avatar_url, line_friend_url')
                .eq('id', coachId)
                .maybeSingle();
            profile = profileLegacy;
        } else {
            profile = profileWithNewCols;
        }

        if (!profile) return null;

        return {
            id: profile.id,
            fullName: profile.full_name || '担当コーチ',
            title: profile.coach_title || 'スイムパートナーズ 専属コーチ',
            bio: profile.coach_bio || null,
            avatarUrl: profile.avatar_url || null,
            lineUrl: profile.line_friend_url || null,
        };
    } catch (err) {
        console.warn('[member-portal-data] getPortalCoachInfo error:', err);
        return null;
    }
}

/**
 * 今月の利用可能枠・消化回数・繰越枠・残回数・未請求追加レッスンを算出
 */
async function getPortalQuotaSummary(student: any): Promise<PortalQuotaSummary> {
    const supabaseAdmin = createAdminClient();
    const { year: jstYear, month: jstMonth, monthStartIso, nextMonthStartIso, prevMonthStartIso, monthEndYmd } =
        getJstMonthBoundaries();

    // membership_types が student に含まれていない場合は補完取得
    let membership = unwrapRelation(student?.membership_types);
    if (!membership && student?.membership_type_id) {
        const { data: mt } = await supabaseAdmin
            .from('membership_types')
            .select('id, name, monthly_lesson_limit, max_rollover_limit, fee, is_package')
            .eq('id', student.membership_type_id)
            .maybeSingle();
        membership = mt;
    }

    const planName = membership?.name || '未契約';
    const monthlyFee = Number(membership?.fee || 0);
    const isPackage = Boolean(membership?.is_package);
    const { limit, maxRollover } = normalizeMembershipLimits(membership);
    const normalizedName = String(membership?.name || '').normalize('NFKC');
    const isSinglePlan = !membership || limit === 0 || normalizedName.includes('単発') || isPackage;

    let monthlyQuota = isSinglePlan ? 0 : limit;
    let rolloverCount = 0;
    let usedSessions = 0;

    // 請求サイクル終了日（未設定時は当月末日 YYYY-MM-DD）
    const rawBillingCycleEnd = student?.billing_cycle_end;
    const billingCycleEnd = rawBillingCycleEnd
        ? String(rawBillingCycleEnd).split('T')[0]
        : monthEndYmd;

    if (student?.id) {
        // 入会月判定（JST）
        const currentMonthCode = jstYear * 100 + jstMonth;
        let isBeforeMembershipStart = false;
        let canHaveRollover = false;

        if (student.membership_started_at) {
            const startJst = new Date(new Date(student.membership_started_at).getTime() + JST_OFFSET_MS);
            const startMonthCode = startJst.getUTCFullYear() * 100 + startJst.getUTCMonth();
            if (currentMonthCode < startMonthCode) {
                isBeforeMembershipStart = true;
            }
        }

        if (isBeforeMembershipStart) {
            monthlyQuota = 0;
        }

        const refStartDate = student.membership_started_at || student.created_at;
        if (!isBeforeMembershipStart && refStartDate) {
            const refJst = new Date(new Date(refStartDate).getTime() + JST_OFFSET_MS);
            const refMonthCode = refJst.getUTCFullYear() * 100 + refJst.getUTCMonth();
            if (refMonthCode < currentMonthCode) {
                canHaveRollover = true;
            }
        }

        // 今月のレッスン予定と未請求追加スケジュールを並列取得
        const [currentSchedulesRes, pendingSchedulesRes] = await Promise.all([
            supabaseAdmin
                .from('lesson_schedules')
                .select(`
                    id,
                    billing_status,
                    lesson_master:lesson_masters (
                        is_trial
                    )
                `)
                .eq('student_id', student.id)
                .gte('start_time', monthStartIso)
                .lt('start_time', nextMonthStartIso),
            supabaseAdmin
                .from('lesson_schedules')
                .select('id, start_time, title, price, billing_status')
                .eq('student_id', student.id)
                .in('billing_status', ['ready_to_invoice', 'awaiting_payment', 'future_billing', 'pending'])
                .order('start_time', { ascending: true }),
        ]);

        // 今月の消化回数（体験レッスン・キャンセル除外）
        const currentSchedules = currentSchedulesRes.data || [];
        usedSessions = currentSchedules.filter((s: any) => {
            if (s.billing_status === 'cancelled') return false;
            const lm = unwrapRelation(s.lesson_master);
            return lm?.is_trial !== true;
        }).length;

        // 繰越枠の算出（月1回・月2回は翌月末まで最大1回、月4回は最大2回）
        let appliedMaxRollover = maxRollover;
        if (monthlyQuota === 4) {
            appliedMaxRollover = maxRollover > 0 ? Math.min(maxRollover, 2) : 2;
        } else if (monthlyQuota === 2) {
            appliedMaxRollover = maxRollover > 0 ? Math.min(maxRollover, 1) : 1;
        } else if (monthlyQuota === 1) {
            appliedMaxRollover = maxRollover > 0 ? Math.min(maxRollover, 1) : 0;
        }

        if (!isSinglePlan && monthlyQuota > 0 && appliedMaxRollover > 0 && canHaveRollover) {
            const [prevSchedRes, prevLessonRes] = await Promise.all([
                supabaseAdmin
                    .from('lesson_schedules')
                    .select(`
                        id,
                        lesson_master_id,
                        billing_status,
                        lesson_master:lesson_masters (
                            is_trial
                        )
                    `)
                    .eq('student_id', student.id)
                    .eq('is_reported', true)
                    .gte('start_time', prevMonthStartIso)
                    .lt('start_time', monthStartIso),
                supabaseAdmin
                    .from('lessons')
                    .select(`
                        id,
                        status,
                        lesson_master_id,
                        lesson_master:lesson_masters (
                            is_trial
                        )
                    `)
                    .eq('student_id', student.id)
                    .gte('lesson_date', prevMonthStartIso)
                    .lt('lesson_date', monthStartIso),
            ]);

            const prevNonTrialSchedules = (prevSchedRes.data || []).filter((s: any) => {
                if (s.billing_status === 'cancelled') return false;
                const lm = unwrapRelation(s.lesson_master);
                return lm?.is_trial !== true;
            });

            const prevNonTrialLessons = (prevLessonRes.data || []).filter((l: any) => {
                if (l.status === 'cancelled') return false;
                const lm = unwrapRelation(l.lesson_master);
                return lm?.is_trial !== true;
            });

            // 前月のプラン上限（プラン変更前後の差を補正）
            let prevMonthlyLimit = monthlyQuota;
            const lmIds = [
                ...prevNonTrialSchedules.map((s: any) => s.lesson_master_id),
                ...prevNonTrialLessons.map((l: any) => l.lesson_master_id),
            ].filter(Boolean) as string[];

            if (lmIds.length > 0) {
                const counts = lmIds.reduce((acc, id) => {
                    acc[id] = (acc[id] || 0) + 1;
                    return acc;
                }, {} as Record<string, number>);
                const primaryMasterId = Object.keys(counts).reduce((a, b) => (counts[a] > counts[b] ? a : b));

                const { data: prevMt } = await supabaseAdmin
                    .from('membership_types')
                    .select('monthly_lesson_limit, max_rollover_limit, name, is_package')
                    .eq('default_lesson_master_id', primaryMasterId)
                    .maybeSingle();

                if (prevMt) {
                    const { limit: normLimit } = normalizeMembershipLimits(prevMt);
                    if (normLimit > 0) {
                        prevMonthlyLimit = normLimit;
                    } else if (prevMt.monthly_lesson_limit !== null && prevMt.monthly_lesson_limit !== undefined) {
                        prevMonthlyLimit = prevMt.monthly_lesson_limit;
                    }
                }
            }

            const prevTotal = Math.max(prevNonTrialSchedules.length, prevNonTrialLessons.length);
            const unused = Math.max(0, prevMonthlyLimit - prevTotal);
            rolloverCount = Math.min(unused, appliedMaxRollover);
        }

        // 未請求追加レッスン明細（金額が設定されているもの）
        const pendingSchedules: PortalQuotaSummary['pendingSchedules'] = (pendingSchedulesRes.data || [])
            .filter((s: any) => Number(s.price || 0) > 0)
            .map((s: any) => ({
                id: String(s.id),
                start_time: String(s.start_time),
                title: String(s.title || '追加レッスン'),
                price: Number(s.price || 0),
            }));

        const effectiveQuota = isSinglePlan ? 0 : monthlyQuota + rolloverCount;
        const remainingSessions = isSinglePlan ? 0 : Math.max(0, effectiveQuota - usedSessions);
        const pendingTotal = pendingSchedules.reduce((sum, s) => sum + s.price, 0);
        const nextBillingAmount = (isSinglePlan || isPackage ? 0 : monthlyFee) + pendingTotal;

        return {
            planName,
            monthlyFee,
            isPackage,
            isSinglePlan,
            monthlyQuota,
            rolloverCount,
            effectiveQuota,
            usedSessions,
            remainingSessions,
            billingCycleEnd,
            pendingSchedules,
            nextBillingAmount,
        };
    }

    return {
        planName,
        monthlyFee,
        isPackage,
        isSinglePlan,
        monthlyQuota: 0,
        rolloverCount: 0,
        effectiveQuota: 0,
        usedSessions: 0,
        remainingSessions: 0,
        billingCycleEnd,
        pendingSchedules: [],
        nextBillingAmount: isSinglePlan || isPackage ? 0 : monthlyFee,
    };
}

/**
 * 指定レッスンID群の lesson_media を別クエリで取得
 * テーブル自体が未作成（PGRST205 / 42P01）または新カラム未追加（42703 / PGRST204）時も安全にフォールバックします。
 */
async function fetchLessonMediaByLessonIds(
    supabaseAdmin: any,
    lessonIds: string[]
): Promise<any[]> {
    if (lessonIds.length === 0) return [];

    const { data: mediaWithNewCols, error: newColError } = await supabaseAdmin
        .from('lesson_media')
        .select('id, lesson_id, media_type, storage_path, youtube_video_id, caption, title, tag, thumbnail_url, display_order, step_number')
        .in('lesson_id', lessonIds)
        .order('display_order', { ascending: true });

    if (!newColError) {
        return mediaWithNewCols || [];
    }

    if (!isSchemaFallbackError(newColError)) {
        console.warn('[member-portal-data] lesson_media fetch error:', newColError);
        return [];
    }

    // 新カラム未適用またはテーブル未適用時のフォールバック（既存カラムのみでリトライ）
    const { data: legacyMedia, error: legacyError } = await supabaseAdmin
        .from('lesson_media')
        .select('id, lesson_id, media_type, storage_path, youtube_video_id, caption, display_order')
        .in('lesson_id', lessonIds)
        .order('display_order', { ascending: true });

    if (legacyError) {
        if (!isSchemaFallbackError(legacyError)) {
            console.warn('[member-portal-data] legacy lesson_media fetch error:', legacyError);
        }
        return [];
    }

    return legacyMedia || [];
}

/**
 * 生徒の過去レッスン記録（3行カルテ）とフォーム動画一覧を取得
 * マイグレーション未適用環境（新カラム不在・lesson_mediaテーブル未作成）でも既存カラムのみへ自動フォールバックします。
 */
export async function getMemberRecordsAndVideos(
    studentId: string
): Promise<{ records: PortalLessonRecord[]; videos: PortalFormVideo[] }> {
    if (!studentId) {
        return { records: [], videos: [] };
    }

    try {
        const supabaseAdmin = createAdminClient();
        const nowIso = new Date().toISOString();

        // 1. lessons 本体のみを先に取得（社内非公開のmenu_descriptionは取得しない）
        const { data: lessons, error: lessonsError } = await supabaseAdmin
            .from('lessons')
            .select(`
                id,
                lesson_date,
                location,
                status,
                coach_comment,
                feedback_good,
                feedback_next,
                profiles:coach_id ( full_name )
            `)
            .eq('student_id', studentId)
            .lte('lesson_date', nowIso)
            .order('lesson_date', { ascending: false });

        if (lessonsError) {
            console.error('[member-portal-data] lessons fetch error:', lessonsError);
            return { records: [], videos: [] };
        }

        const activeLessons = (lessons || []).filter((l: any) => l.status !== 'cancelled');
        const lessonIds = activeLessons.map((l: any) => l.id).filter(Boolean);

        // 2. lesson_media を別クエリで取得（テーブル未適用時は空配列にフォールバック）
        const allMedia = await fetchLessonMediaByLessonIds(supabaseAdmin, lessonIds);
        const mediaByLessonId = new Map<string, any[]>();
        for (const media of allMedia) {
            const lid = media.lesson_id;
            if (!lid) continue;
            const list = mediaByLessonId.get(lid) || [];
            list.push(media);
            mediaByLessonId.set(lid, list);
        }

        const records: PortalLessonRecord[] = activeLessons.map((lesson: any) =>
            mapLessonToRecord({
                ...lesson,
                lesson_media: mediaByLessonId.get(lesson.id) || [],
            })
        );
        const videos: PortalFormVideo[] = [];

        for (const lesson of activeLessons) {
            const mediaList = [...(mediaByLessonId.get(lesson.id) || [])];
            mediaList.sort((a: any, b: any) => (a.display_order ?? 0) - (b.display_order ?? 0));
            for (const media of mediaList) {
                videos.push(mapMediaToFormVideo(media, lesson));
            }
        }

        return { records, videos };
    } catch (err) {
        console.error('[member-portal-data] getMemberRecordsAndVideos error:', err);
        return { records: [], videos: [] };
    }
}

/**
 * 生徒本人の単一レッスンカルテ＆メディア詳細を取得
 * studentId と lessonId の両方で絞り込むことで他生徒データへの不正アクセスを防止します。
 */
export async function getMemberRecordDetail(
    studentId: string,
    lessonId: string
): Promise<{
    record: PortalLessonRecord;
    mediaItems: PortalLessonMediaItem[];
} | null> {
    if (!studentId || !lessonId) return null;

    try {
        const supabaseAdmin = createAdminClient();

        // 所有者検証込みでレッスン本体を取得（社内非公開のmenu_descriptionは取得しない）
        const { data: lesson, error: lessonError } = await supabaseAdmin
            .from('lessons')
            .select(`
                id,
                student_id,
                lesson_date,
                location,
                status,
                coach_comment,
                feedback_good,
                feedback_next,
                profiles:coach_id ( full_name )
            `)
            .eq('id', lessonId)
            .eq('student_id', studentId)
            .maybeSingle();

        if (lessonError) {
            console.error('[member-portal-data] record detail fetch error:', lessonError);
            return null;
        }

        if (!lesson || lesson.status === 'cancelled') {
            return null;
        }

        // メディアを取得（テーブル・新カラム未適用時は安全に空配列へフォールバック）
        const rawMediaList = await fetchLessonMediaByLessonIds(supabaseAdmin, [lessonId]);
        const mediaItems = rawMediaList.map(mapMediaToDetailItem);
        const record = mapLessonToRecord({ ...lesson, lesson_media: mediaItems });

        return { record, mediaItems };
    } catch (err) {
        console.error('[member-portal-data] getMemberRecordDetail error:', err);
        return null;
    }
}

/**
 * 会員向けお知らせ一覧と未読件数を取得（audience が member / all のみ対象）
 */
export async function getMemberAnnouncements(
    studentId: string,
    limit?: number
): Promise<{ announcements: PortalMemberAnnouncement[]; unreadCount: number }> {
    if (!studentId) return { announcements: [], unreadCount: 0 };

    try {
        const supabaseAdmin = createAdminClient();
        const nowIso = new Date().toISOString();

        const [annRes, readsRes] = await Promise.all([
            supabaseAdmin
                .from('announcements')
                .select('id, title, content, priority, category, published_at, created_at, audience')
                .in('audience', ['member', 'all'])
                .lte('published_at', nowIso)
                .order('published_at', { ascending: false }),
            supabaseAdmin
                .from('member_announcement_reads')
                .select('announcement_id')
                .eq('student_id', studentId),
        ]);

        if (annRes.error) {
            if (!isSchemaFallbackError(annRes.error)) {
                console.warn('[member-portal-data] getMemberAnnouncements error:', annRes.error);
            }
            return { announcements: [], unreadCount: 0 };
        }

        const readIds = new Set<string>(
            !readsRes.error && Array.isArray(readsRes.data)
                ? readsRes.data.map((r: any) => String(r.announcement_id))
                : []
        );

        const allItems: PortalMemberAnnouncement[] = (annRes.data || []).map((row: any) => {
            const rawCat = row.category;
            const category: PortalMemberAnnouncement['category'] =
                rawCat === 'campaign' || rawCat === 'schedule' || rawCat === 'important'
                    ? rawCat
                    : 'notice';

            return {
                id: String(row.id),
                title: String(row.title || ''),
                content: String(row.content || ''),
                priority: row.priority === 'high' ? 'high' : 'normal',
                category,
                publishedAt: String(row.published_at || row.created_at || ''),
                isRead: readIds.has(String(row.id)),
            };
        });

        const unreadCount = allItems.filter((item) => !item.isRead).length;
        const sliced = typeof limit === 'number' && limit > 0 ? allItems.slice(0, limit) : allItems;

        return { announcements: sliced, unreadCount };
    } catch (err) {
        console.warn('[member-portal-data] getMemberAnnouncements exception:', err);
        return { announcements: [], unreadCount: 0 };
    }
}

/**
 * ヘッダーベルアイコン用の未読お知らせ件数を軽量取得
 */
export async function getMemberUnreadAnnouncementCount(studentId: string): Promise<number> {
    if (!studentId) return 0;
    const { unreadCount } = await getMemberAnnouncements(studentId);
    return unreadCount;
}

/**
 * 会員ポータル表示対象の公開済みお役立ち記事（生レコード）を取得する
 */
export async function getPublishedPortalArticleRows(): Promise<RawGeneratedArticleRow[]> {
    try {
        const supabaseAdmin = createAdminClient();
        const selectWithPersonalization =
            'id, title, slug, category_slug, excerpt, meta_description, tags, thumbnail_url, published_at, created_at, author_name, show_in_member_portal, target_stages, target_age_groups';

        const { data, error } = await supabaseAdmin
            .from('generated_articles')
            .select(selectWithPersonalization)
            .eq('status', 'published')
            .eq('show_in_member_portal', true)
            .order('published_at', { ascending: false });

        if (!error && Array.isArray(data)) {
            return data as RawGeneratedArticleRow[];
        }
        if (error && isSchemaFallbackError(error)) {
            const { data: fallbackData, error: fallbackError } = await supabaseAdmin
                .from('generated_articles')
                .select(
                    'id, title, slug, category_slug, excerpt, meta_description, tags, thumbnail_url, published_at, created_at, author_name'
                )
                .eq('status', 'published')
                .order('published_at', { ascending: false });
            if (!fallbackError && Array.isArray(fallbackData)) {
                return fallbackData as RawGeneratedArticleRow[];
            }
        } else if (error) {
            console.warn('[member-portal-data] getPublishedPortalArticleRows error:', error);
        }
        return [];
    } catch (err) {
        console.warn('[member-portal-data] getPublishedPortalArticleRows exception:', err);
        return [];
    }
}

/**
 * ホームページ連動記事（generated_articles）を取得し、顧客情報に合わせておすすめ順に並べて返却
 */
export async function getRecommendedArticlesForMember(
    student: any,
    currentStep: number,
    stageNumber: SwimStageNumber | null,
    recentCoachMessages?: string[]
): Promise<PortalArticleCard[]> {
    try {
        const rows = await getPublishedPortalArticleRows();
        const profile = buildMemberRecommendationProfile(
            student,
            currentStep,
            stageNumber,
            recentCoachMessages
        );
        return rankArticlesForMember(rows, profile);
    } catch (err) {
        console.warn('[member-portal-data] getRecommendedArticlesForMember exception:', err);
        return [];
    }
}

/**
 * マイページ内記事詳細（/member/articles/[slug]）および関連おすすめ記事3件を取得
 */
export async function getMemberArticleDetail(
    slug: string,
    student: any,
    currentStep: number,
    stageNumber: SwimStageNumber | null,
    recentCoachMessages?: string[]
): Promise<{
    article: PortalArticleDetail;
    relatedArticles: PortalArticleCard[];
} | null> {
    if (!slug) return null;

    try {
        const supabaseAdmin = createAdminClient();
        const { data: row, error } = await supabaseAdmin
            .from('generated_articles')
            .select(
                'id, title, slug, category_slug, excerpt, meta_description, content_md, content_html, faq_items, tags, thumbnail_url, published_at, created_at, author_name, show_in_member_portal, target_stages, target_age_groups'
            )
            .eq('slug', slug)
            .eq('status', 'published')
            .maybeSingle();

        if (error || !row) {
            if (error && !isSchemaFallbackError(error)) {
                console.warn('[member-portal-data] getMemberArticleDetail error:', error);
            }
            return null;
        }

        const profile = buildMemberRecommendationProfile(
            student,
            currentStep,
            stageNumber,
            recentCoachMessages
        );
        const rankedThis = rankArticlesForMember(
            [{ ...(row as RawGeneratedArticleRow), show_in_member_portal: true }],
            profile
        )[0];

        const faqList = Array.isArray((row as any).faq_items)
            ? (row as any).faq_items
                  .filter((f: any) => f && (f.question || f.answer))
                  .map((f: any) => ({
                      question: String(f.question || ''),
                      answer: sanitizeFaqAnswer(String(f.answer || '')),
                  }))
            : [];

        const cleanContentMd = stripRawCompetitorMarkdownSection(
            String((row as any).content_md || '')
        );
        const cleanContentHtml = sanitizeArticleHtml(
            String((row as any).content_html || '')
        );

        const article: PortalArticleDetail = rankedThis
            ? {
                  ...rankedThis,
                  contentMd: cleanContentMd,
                  contentHtml: cleanContentHtml,
                  faqItems: faqList,
              }
            : {
                  id: String(row.id),
                  slug: String(row.slug),
                  title: String(row.title || ''),
                  summary: String(row.excerpt || row.meta_description || ''),
                  categorySlug: String(row.category_slug || 'blog'),
                  categoryLabel: resolveArticleCategoryLabel(row.category_slug),
                  tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
                  thumbnailUrl: row.thumbnail_url || null,
                  publishedAt: row.published_at || row.created_at || null,
                  authorName: row.author_name || 'スイムパートナーズ編集部',
                  theme: 'water_comfort',
                  score: 0,
                  isRecommended: false,
                  recommendReason: null,
                  contentMd: cleanContentMd,
                  contentHtml: cleanContentHtml,
                  faqItems: faqList,
              };

        const allRanked = await getRecommendedArticlesForMember(
            student,
            currentStep,
            stageNumber,
            recentCoachMessages
        );
        const relatedArticles = allRanked.filter((a) => a.slug !== slug).slice(0, 3);

        return { article, relatedArticles };
    } catch (err) {
        console.warn('[member-portal-data] getMemberArticleDetail exception:', err);
        return null;
    }
}

/**
 * 会員ホーム画面用の集約データを並列取得
 */
export async function getMemberHomeData(student: any): Promise<PortalHomeData> {
    const [coach, quota, recordsAndVideos, stepsData, announcementRes] = await Promise.all([
        getPortalCoachInfo(student),
        getPortalQuotaSummary(student),
        student?.id ? getMemberRecordsAndVideos(student.id) : Promise.resolve({ records: [], videos: [] }),
        getMemberStepsData(student?.id || '', student?.birth_date),
        student?.id
            ? getMemberAnnouncements(student.id, 2)
            : Promise.resolve({ announcements: [], unreadCount: 0 }),
    ]);

    const currentStepMeta =
        stepsData.steps.find((s) => s.step_number === stepsData.currentStep) ??
        stepsData.steps[0];

    const stepMetaByNumber = new Map(stepsData.steps.map((s) => [s.step_number, s]));
    const studentGradeBand = stepsData.studentGradeBand ?? resolveSchoolGradeBand(student?.birth_date);
    const matchedStageNumbers = stepsData.matchedGuides
        .map((g) => stepMetaByNumber.get(g.stepNumber)?.stage_number)
        .filter((s): s is SwimStageNumber => Boolean(s));
    const stageNumber: SwimStageNumber = currentStepMeta?.stage_number ?? 1;
    const recommendationStage = inferRecommendationStage(matchedStageNumbers, studentGradeBand);
    const recentCoachMessages = recordsAndVideos.records
        .slice(0, 5)
        .map((r) => r.coachMessage)
        .filter((msg): msg is string => Boolean(msg));

    const allArticles = await getRecommendedArticlesForMember(
        student,
        stepsData.currentStep,
        recommendationStage,
        recentCoachMessages
    );

    const stepSummary: PortalStepSummary = {
        currentStep: stepsData.currentStep,
        currentStepTitle: currentStepMeta?.title || 'プールへの入水と水しぶきに慣れる',
        stageNumber,
        stageName: currentStepMeta?.stage_name || '水慣れ',
        coachStepMemo: stepsData.coachStepMemo,
        clearedCount: stepsData.clearedCount,
        homePracticeDoneCount: stepsData.homePracticeDoneCount,
        totalSteps: stepsData.steps.length || 20,
    };

    const latestRecord = recordsAndVideos.records[0] ?? null;
    const latestVideos = recordsAndVideos.videos.slice(0, 4);

    const homeMatchedGuides: PortalMatchedGuideLink[] = stepsData.matchedGuides
        .slice(0, 2)
        .map((entry) => {
            const meta = stepMetaByNumber.get(entry.stepNumber);
            if (!meta) return null;
            return {
                stepNumber: entry.stepNumber,
                title: meta.title,
                stageName: meta.stage_name,
                matchedKeywords: entry.matchedKeywords,
            };
        })
        .filter((item): item is PortalMatchedGuideLink => Boolean(item));

    return {
        student,
        coach,
        quota,
        latestRecord,
        latestVideos,
        stepSummary,
        announcements: announcementRes.announcements,
        unreadAnnouncementCount: announcementRes.unreadCount,
        recommendedArticles: allArticles.slice(0, 3),
        studentGradeBand,
        homeMatchedGuides,
        officeLineUrl: resolveOfficeLineUrl(),
    };
}

/**
 * ご契約・お支払い画面用データを並列取得
 */
export async function getMemberBillingData(student: any): Promise<{
    quota: PortalQuotaSummary;
    coach: PortalCoachInfo | null;
    hasStripeCustomer: boolean;
    officeLineUrl: string;
}> {
    const [quota, coach] = await Promise.all([
        getPortalQuotaSummary(student),
        getPortalCoachInfo(student),
    ]);

    return {
        quota,
        coach,
        hasStripeCustomer: Boolean(student?.stripe_customer_id),
        officeLineUrl: resolveOfficeLineUrl(),
    };
}
