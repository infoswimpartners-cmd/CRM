import type { SchoolGradeBand, SwimStageNumber } from '@/lib/swim-steps-master';

export type MemberAgeGroup = 'child' | 'junior' | 'adult' | 'unknown';

export type MemberArticleTheme =
    | 'water_comfort'
    | 'crawl'
    | 'four_strokes'
    | 'case_and_news';

export interface MemberRecommendationProfile {
    ageGroup: MemberAgeGroup;
    currentStep: number;
    stageNumber: SwimStageNumber | null;
    isTwoPersonLesson: boolean;
    recentCoachMessages?: string[];
}

export interface RawGeneratedArticleRow {
    id: string;
    title: string;
    slug: string;
    category_slug: string | null;
    excerpt: string | null;
    meta_description: string | null;
    tags: string[] | null;
    thumbnail_url: string | null;
    published_at: string | null;
    created_at: string | null;
    author_name: string | null;
    show_in_member_portal?: boolean | null;
    target_stages?: number[] | null;
    target_age_groups?: string[] | null;
}

export interface PortalArticleCard {
    id: string;
    slug: string;
    title: string;
    summary: string;
    categorySlug: string;
    categoryLabel: string;
    tags: string[];
    thumbnailUrl: string | null;
    publishedAt: string | null;
    authorName: string;
    theme: MemberArticleTheme;
    score: number;
    isRecommended: boolean;
    recommendReason: string | null;
}

const STAGE_LABEL_MAP: Record<SwimStageNumber, string> = {
    1: '水慣れ・基礎づくり',
    2: '浮く・姿勢づくり',
    3: 'クロール習得',
    4: '4泳法・フォーム改善',
};

const COACH_CONTEXT_KEYWORDS = [
    'クロール',
    '息継ぎ',
    'バタ足',
    'けのび',
    '背浮き',
    '平泳ぎ',
    'かえる足',
    '背泳ぎ',
    'バタフライ',
    '顔つけ',
    'ブクブク',
    '25m',
    '50m',
    'ローリング',
    'ドルフィン',
] as const;

const ACQUISITION_COMPARISON_SLUGS = new Set([
    'swimming-school-vs-private-lesson',
    'private-swim-lesson-price-comparison',
    'shinagawa-swim-personal-lesson',
    'VriTJmvD',
    'adult-swimming-lessons-tokyo-one-on-one',
]);

/**
 * 直近のコーチ連絡から抽出されたテーマおよび学齢帯から、記事推薦用のテーマ段階を動的に推定する。
 * 手掛かりがない場合は無理に Stage 1 へ固定せず null を返す。
 */
export function inferRecommendationStage(
    matchedStageNumbers: SwimStageNumber[],
    gradeBand: SchoolGradeBand | null
): SwimStageNumber | null {
    if (matchedStageNumbers.length > 0) {
        return matchedStageNumbers[0];
    }
    if (gradeBand === 'low_elementary') return 1;
    if (gradeBand === 'mid_elementary') return 2;
    if (gradeBand === 'high_elementary') return 3;
    if (gradeBand === 'junior_high') return 4;
    return null;
}

/**
 * 生徒情報からパーソナライズ用の年齢層・属性プロフィールを算出する
 */
export function buildMemberRecommendationProfile(
    student: any,
    currentStep: number,
    stageNumber: SwimStageNumber | null,
    recentCoachMessages?: string[]
): MemberRecommendationProfile {
    let ageGroup: MemberAgeGroup = 'unknown';

    if (student?.birth_date) {
        const parsed = new Date(student.birth_date);
        if (!Number.isNaN(parsed.getTime())) {
            const now = new Date();
            let age = now.getFullYear() - parsed.getFullYear();
            const mDiff = now.getMonth() - parsed.getMonth();
            if (mDiff < 0 || (mDiff === 0 && now.getDate() < parsed.getDate())) {
                age -= 1;
            }
            if (age <= 12) {
                ageGroup = 'child';
            } else if (age <= 17) {
                ageGroup = 'junior';
            } else {
                ageGroup = 'adult';
            }
        }
    }

    return {
        ageGroup,
        currentStep,
        stageNumber,
        isTwoPersonLesson: Boolean(student?.is_two_person_lesson || student?.apply_pair_pricing),
        recentCoachMessages,
    };
}

/**
 * 記事のカテゴリコードを日本語ラベルへ変換する
 */
export function resolveArticleCategoryLabel(categorySlug: string | null | undefined): string {
    switch (categorySlug) {
        case 'blog':
            return '上達コラム';
        case 'guide':
            return '練習ガイド';
        case 'casestudy':
            return '上達事例';
        case 'news':
            return 'キャンペーン・ご案内';
        default:
            return 'お役立ち記事';
    }
}

/**
 * 記事のテーマ分類を判定する
 */
export function resolveArticleTheme(
    categorySlug: string,
    tags: string[],
    title: string
): MemberArticleTheme {
    if (categorySlug === 'casestudy' || categorySlug === 'news') {
        return 'case_and_news';
    }
    const t = title.toLowerCase();
    if (
        tags.includes('breaststroke') ||
        t.includes('平泳ぎ') ||
        t.includes('背泳ぎ') ||
        t.includes('バタフライ') ||
        t.includes('かえる足') ||
        t.includes('あおり足')
    ) {
        return 'four_strokes';
    }
    if (
        tags.includes('crawl') ||
        t.includes('クロール') ||
        t.includes('息継ぎ') ||
        t.includes('バタ足') ||
        t.includes('25m')
    ) {
        return 'crawl';
    }
    return 'water_comfort';
}

/**
 * 記事一覧を顧客の年齢層・現在のスイムステージに応じてスコアリングし推薦順に並べる
 */
export function rankArticlesForMember(
    articles: RawGeneratedArticleRow[],
    profile: MemberRecommendationProfile
): PortalArticleCard[] {
    const scored: PortalArticleCard[] = [];
    const coachText = (profile.recentCoachMessages || [])
        .map((m) => (typeof m === 'string' ? m.trim() : ''))
        .filter(Boolean)
        .join('\n')
        .normalize('NFKC')
        .toLowerCase();
    const activeCoachKeywords = coachText
        ? COACH_CONTEXT_KEYWORDS.filter((kw) => coachText.includes(kw.toLowerCase()))
        : [];

    for (const row of articles) {
        if (row.show_in_member_portal === false) continue;
        if (!row.slug || row.slug.startsWith('personal-swim-')) continue;

        const tags = Array.isArray(row.tags) ? row.tags.map(String) : [];
        const categorySlug = row.category_slug || 'blog';
        const title = row.title || '';
        const titleText = title.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').trim();

        let score = 0;
        const reasons: string[] = [];

        // 1. DB上の明示的パーソナライズ設定による加点
        if (
            profile.stageNumber !== null &&
            Array.isArray(row.target_stages) &&
            row.target_stages.includes(profile.stageNumber)
        ) {
            score += 50;
            reasons.push(`${STAGE_LABEL_MAP[profile.stageNumber]}におすすめ`);
        }

        if (
            Array.isArray(row.target_age_groups) &&
            profile.ageGroup !== 'unknown' &&
            row.target_age_groups.includes(profile.ageGroup)
        ) {
            score += 40;
            if (profile.ageGroup === 'child') {
                reasons.push('お子様の練習サポートに');
            } else if (profile.ageGroup === 'adult') {
                reasons.push('大人の基礎・フォーム改善におすすめ');
            }
        }

        // 2. 年齢層マッチング
        const hasChildTag =
            tags.includes('elementary') ||
            tags.includes('junior') ||
            tags.includes('school-pool') ||
            tags.includes('school-exam') ||
            tags.includes('water-phobia');
        const hasAdultTag = tags.includes('adult') || tags.includes('diet');

        if (profile.ageGroup === 'child') {
            if (hasChildTag) {
                score += 40;
                if (reasons.length === 0) reasons.push('小学生・学校水泳のお悩みに');
            }
            if (hasAdultTag && !tags.includes('elementary')) {
                score -= 45;
            }
        } else if (profile.ageGroup === 'junior') {
            if (tags.includes('junior') || tags.includes('form-improvement') || tags.includes('25m-complete')) {
                score += 35;
                if (reasons.length === 0) reasons.push('フォーム改善・25m達成に向けて');
            }
            if (hasAdultTag && !tags.includes('junior') && !tags.includes('form-improvement')) {
                score -= 25;
            }
        } else if (profile.ageGroup === 'adult') {
            if (hasAdultTag || tags.includes('form-improvement') || titleText.includes('大人')) {
                score += 40;
                if (reasons.length === 0) reasons.push('大人の基礎・フォーム改善におすすめ');
            }
            if (
                (tags.includes('elementary') ||
                    tags.includes('school-pool') ||
                    tags.includes('school-exam') ||
                    tags.includes('water-phobia')) &&
                !tags.includes('adult')
            ) {
                score -= 45;
            }
        }

        // 2.5. 直近のコーチからのご連絡内容とのキーワード連動
        if (activeCoachKeywords.length > 0) {
            const articleSearchText = `${titleText} ${tags.join(' ')} ${row.excerpt || ''}`
                .normalize('NFKC')
                .toLowerCase();
            if (activeCoachKeywords.some((kw) => articleSearchText.includes(kw.toLowerCase()))) {
                score += 60;
                reasons.unshift('直近のレッスン内容に関連');
            }
        }

        // 3. 練習テーマ連動マッチング
        if (profile.stageNumber === 1) {
            if (
                tags.includes('water-phobia') ||
                tags.includes('beginner') ||
                titleText.includes('水嫌い') ||
                titleText.includes('怖い') ||
                titleText.includes('カナヅチ') ||
                titleText.includes('泣く')
            ) {
                score += 40;
                if (!reasons.includes('直近のレッスン内容に関連')) {
                    reasons.unshift(`${STAGE_LABEL_MAP[1]}におすすめ`);
                }
            }
        } else if (profile.stageNumber === 2) {
            if (
                tags.includes('beginner') ||
                tags.includes('form-improvement') ||
                tags.includes('25m-complete') ||
                titleText.includes('バタ足') ||
                titleText.includes('浮く') ||
                titleText.includes('沈む')
            ) {
                score += 40;
                if (!reasons.includes('直近のレッスン内容に関連')) {
                    reasons.unshift(`${STAGE_LABEL_MAP[2]}におすすめ`);
                }
            }
        } else if (profile.stageNumber === 3) {
            if (
                tags.includes('crawl') ||
                tags.includes('25m-complete') ||
                tags.includes('school-pool') ||
                titleText.includes('クロール') ||
                titleText.includes('息継ぎ') ||
                titleText.includes('25m')
            ) {
                score += 40;
                if (!reasons.includes('直近のレッスン内容に関連')) {
                    reasons.unshift(`${STAGE_LABEL_MAP[3]}におすすめ`);
                }
            }
        } else if (profile.stageNumber === 4) {
            if (
                tags.includes('breaststroke') ||
                tags.includes('form-improvement') ||
                titleText.includes('平泳ぎ') ||
                titleText.includes('背泳ぎ') ||
                titleText.includes('バタフライ') ||
                titleText.includes('かえる足') ||
                titleText.includes('あおり足')
            ) {
                score += 40;
                if (!reasons.includes('直近のレッスン内容に関連')) {
                    reasons.unshift(`${STAGE_LABEL_MAP[4]}におすすめ`);
                }
            }
        }

        // 4. 既存会員向けのノイズ抑制（新規入会比較・エリア記事等）
        if (ACQUISITION_COMPARISON_SLUGS.has(row.slug) || categorySlug === 'guide') {
            score -= 30;
        }

        // 5. 上達事例・キャンペーンへの軽い加点
        if (categorySlug === 'casestudy') {
            score += 10;
        }

        const summary =
            (row.excerpt || row.meta_description || '')
                .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
                .trim() || '担当コーチの指導ノウハウをわかりやすくまとめたお役立ちガイドです。';

        const theme = resolveArticleTheme(categorySlug, tags, titleText);

        scored.push({
            id: row.id,
            slug: row.slug,
            title: titleText,
            summary,
            categorySlug,
            categoryLabel: resolveArticleCategoryLabel(categorySlug),
            tags,
            thumbnailUrl: row.thumbnail_url || null,
            publishedAt: row.published_at || row.created_at || null,
            authorName: row.author_name || 'スイムパートナーズ編集部',
            theme,
            score,
            isRecommended: score >= 35,
            recommendReason: reasons[0] || (score >= 35 ? 'ご受講中の内容におすすめ' : null),
        });
    }

    scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        const da = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
        const db = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
        return db - da;
    });

    return scored;
}
