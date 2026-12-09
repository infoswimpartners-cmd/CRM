import { createAdminClient } from '@/lib/supabase/admin';
import { normalizeMembershipLimits } from '@/lib/membership-utils';
import { SWIM_SKILLS_MASTER, type SwimSkillItem } from '@/lib/swim-skills-master';

export type { SwimSkillItem } from '@/lib/swim-skills-master';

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

/** 3行レッスンカルテ */
export interface PortalLessonRecord {
    id: string;
    lessonDate: string;
    coachName: string;
    location: string;
    achievedToday: string;
    nextGoal: string;
    praisePoint: string;
    achievedLevel: number | null;
    rawCoachComment: string | null;
    rawMenuDescription: string | null;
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
}

/** 会員ホーム画面集約データ */
export interface PortalHomeData {
    student: any;
    currentLevel: number;
    currentSkill: SwimSkillItem;
    nextSkill: SwimSkillItem | null;
    coach: PortalCoachInfo | null;
    quota: PortalQuotaSummary;
    latestRecord: PortalLessonRecord | null;
    latestVideos: PortalFormVideo[];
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

const DEFAULT_OFFICE_LINE_URL = 'https://line.me/R/ti/p/@swim_partners';
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 事務局公式LINE URLを取得 */
function resolveOfficeLineUrl(): string {
    return (
        process.env.NEXT_PUBLIC_OFFICIAL_LINE_URL ||
        process.env.OFFICIAL_LINE_URL ||
        DEFAULT_OFFICE_LINE_URL
    );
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

/** 現在のレベルを 1〜20 の範囲に正規化 */
function normalizeLevel(rawLevel: unknown): number {
    const parsed = Number(rawLevel);
    if (!Number.isFinite(parsed)) return 1;
    return Math.min(20, Math.max(1, Math.trunc(parsed)));
}

/** タグ値を安全なリテラル型に正規化 */
function normalizeMediaTag(rawTag: unknown): 'before' | 'after' | 'progress' {
    if (rawTag === 'before' || rawTag === 'after' || rawTag === 'progress') {
        return rawTag;
    }
    return 'progress';
}

/** JST基準で現在月の月初・翌月初・前月初・当月末日（YYYY-MM-DD）を算出 */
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

/** DBのlessons行をPortalLessonRecordに変換（既存カラムからのフォールバック対応） */
function mapLessonToRecord(lesson: any): PortalLessonRecord {
    const profile = unwrapRelation(lesson.profiles);
    const mediaList = Array.isArray(lesson.lesson_media) ? lesson.lesson_media : [];

    const achievedToday =
        (typeof lesson.achieved_today === 'string' && lesson.achieved_today.trim()) ||
        (typeof lesson.menu_description === 'string' && lesson.menu_description.trim()) ||
        (typeof lesson.coach_comment === 'string' && lesson.coach_comment.trim()) ||
        '';

    const nextGoal =
        (typeof lesson.next_goal === 'string' && lesson.next_goal.trim()) ||
        (typeof lesson.feedback_next === 'string' && lesson.feedback_next.trim()) ||
        '';

    const praisePoint =
        (typeof lesson.praise_point === 'string' && lesson.praise_point.trim()) ||
        (typeof lesson.feedback_good === 'string' && lesson.feedback_good.trim()) ||
        '';

    const rawAchievedLevel = lesson.achieved_level;
    const achievedLevel =
        rawAchievedLevel !== null && rawAchievedLevel !== undefined && Number.isFinite(Number(rawAchievedLevel))
            ? normalizeLevel(rawAchievedLevel)
            : null;

    return {
        id: lesson.id,
        lessonDate: lesson.lesson_date,
        coachName: profile?.full_name || '担当コーチ',
        location: lesson.location || '場所未設定',
        achievedToday,
        nextGoal,
        praisePoint,
        achievedLevel,
        rawCoachComment: lesson.coach_comment || null,
        rawMenuDescription: lesson.menu_description || null,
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
 * Lv.1〜Lv.20の水泳スキル解説マスタを取得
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

        // 繰越枠の算出
        let appliedMaxRollover = maxRollover;
        if (monthlyQuota === 4) {
            appliedMaxRollover = maxRollover > 0 ? Math.min(maxRollover, 2) : 2;
        } else if (monthlyQuota === 2) {
            appliedMaxRollover = maxRollover > 0 ? Math.min(maxRollover, 1) : 1;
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
        .select('id, lesson_id, media_type, storage_path, youtube_video_id, caption, title, tag, thumbnail_url, display_order')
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

        // 1. lessons 本体のみを先に取得（lesson_media テーブル未適用環境でのリレーションエラーを防ぐため分離）
        const { data: lessonsWithNewCols, error: newColError } = await supabaseAdmin
            .from('lessons')
            .select(`
                id,
                lesson_date,
                location,
                status,
                coach_comment,
                menu_description,
                feedback_good,
                feedback_next,
                achieved_today,
                next_goal,
                praise_point,
                achieved_level,
                profiles:coach_id ( full_name )
            `)
            .eq('student_id', studentId)
            .lte('lesson_date', nowIso)
            .order('lesson_date', { ascending: false });

        let lessons = lessonsWithNewCols;

        if (newColError && isSchemaFallbackError(newColError)) {
            // 新カラム未適用環境向けフォールバック（既存カラムのみでリトライ）
            const { data: legacyLessons, error: legacyError } = await supabaseAdmin
                .from('lessons')
                .select(`
                    id,
                    lesson_date,
                    location,
                    status,
                    coach_comment,
                    menu_description,
                    feedback_good,
                    feedback_next,
                    profiles:coach_id ( full_name )
                `)
                .eq('student_id', studentId)
                .lte('lesson_date', nowIso)
                .order('lesson_date', { ascending: false });

            if (legacyError) {
                console.error('[member-portal-data] legacy lessons fetch error:', legacyError);
                return { records: [], videos: [] };
            }
            lessons = legacyLessons as any;
        } else if (newColError) {
            console.error('[member-portal-data] lessons fetch error:', newColError);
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

        // 所有者検証込みでレッスン本体を取得（新カラムエラー時は既存カラムへフォールバック）
        const { data: lessonWithNewCols, error: newColError } = await supabaseAdmin
            .from('lessons')
            .select(`
                id,
                student_id,
                lesson_date,
                location,
                status,
                coach_comment,
                menu_description,
                feedback_good,
                feedback_next,
                achieved_today,
                next_goal,
                praise_point,
                achieved_level,
                profiles:coach_id ( full_name )
            `)
            .eq('id', lessonId)
            .eq('student_id', studentId)
            .maybeSingle();

        let lesson: any = lessonWithNewCols;

        if (newColError && isSchemaFallbackError(newColError)) {
            const { data: legacyLesson, error: legacyError } = await supabaseAdmin
                .from('lessons')
                .select(`
                    id,
                    student_id,
                    lesson_date,
                    location,
                    status,
                    coach_comment,
                    menu_description,
                    feedback_good,
                    feedback_next,
                    profiles:coach_id ( full_name )
                `)
                .eq('id', lessonId)
                .eq('student_id', studentId)
                .maybeSingle();

            if (legacyError) {
                console.error('[member-portal-data] legacy record detail fetch error:', legacyError);
                return null;
            }
            lesson = legacyLesson;
        } else if (newColError) {
            console.error('[member-portal-data] record detail fetch error:', newColError);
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
 * 会員ホーム画面用の集約データを並列取得
 */
export async function getMemberHomeData(student: any): Promise<PortalHomeData> {
    const currentLevel = normalizeLevel(student?.current_level ?? 1);

    const [skillsMaster, coach, quota, recordsAndVideos] = await Promise.all([
        getSwimSkillsMaster(),
        getPortalCoachInfo(student),
        getPortalQuotaSummary(student),
        student?.id ? getMemberRecordsAndVideos(student.id) : Promise.resolve({ records: [], videos: [] }),
    ]);

    const currentSkill =
        skillsMaster.find((s) => s.level === currentLevel) ||
        SWIM_SKILLS_MASTER[currentLevel - 1] ||
        SWIM_SKILLS_MASTER[0];

    const nextSkill =
        currentLevel < 20
            ? skillsMaster.find((s) => s.level === currentLevel + 1) || SWIM_SKILLS_MASTER[currentLevel] || null
            : null;

    const latestRecord = recordsAndVideos.records[0] ?? null;
    const latestVideos = recordsAndVideos.videos.slice(0, 4);

    return {
        student,
        currentLevel,
        currentSkill,
        nextSkill,
        coach,
        quota,
        latestRecord,
        latestVideos,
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
