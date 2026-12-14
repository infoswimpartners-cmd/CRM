/**
 * 2027年7月必達KGI（月商220万円・年間所得1,000万円超）設定＆進捗計算ユーティリティ
 * およびオーナー専用 Google Chat 週次レポート通知先のバリデーション・マスク処理
 */

export const KGI_TARGET_MONTHLY_REVENUE_YEN = 2_200_000;
export const KGI_TARGET_ANNUAL_INCOME_YEN = 10_000_000;
export const KGI_TARGET_ACHIEVEMENT_YEAR = 2027;
export const KGI_TARGET_ACHIEVEMENT_MONTH = 7;

/** Stripe決済手数料3.6%＋固定費目安月10万円控除後に月84万円以上（年1,000万円超）を残す必要粗利率水準 */
export const KGI_TARGET_GROSS_MARGIN_PERCENT = 46.0;

/** 2027年7月・月商220万円達成に向けた週間必要体験申込数 */
export const KGI_WEEKLY_TARGET_TRIAL_LEADS = 7;

/** 月200レッスンで月商220万円に到達するための目標平均単価 */
export const KGI_TARGET_UNIT_PRICE_FOR_200_LESSONS_YEN = 11_000;

export const KGI_ESTIMATED_STRIPE_FEE_RATE = 0.036;
export const KGI_ESTIMATED_MONTHLY_FIXED_COST_YEN = 100_000;

export const SEO_WEEKLY_CHAT_CONFIG_KEY = 'seo_weekly_report_chat_config_v1';

export const DEFAULT_2027_MONTHLY_REVENUE_TARGETS: Record<number, number> = {
    1: 800_000,
    2: 950_000,
    3: 1_200_000,
    4: 1_450_000,
    5: 1_700_000,
    6: 1_950_000,
    7: 2_200_000,
    8: 2_200_000,
    9: 2_200_000,
    10: 2_200_000,
    11: 2_200_000,
    12: 2_200_000,
};

export interface KgiProgressSnapshot {
    targetMonthlyRevenueYen: number;
    targetAnnualIncomeYen: number;
    targetAchievementMonth: string;
    monthsRemainingToTarget: number;
    currentMonthTargetRevenueYen: number;
    trailing30dRevenueYen: number;
    trailing30dGrossProfitYen: number;
    trailing30dGrossMarginPercent: number;
    trailing30dLessonCount: number;
    trailing30dAverageUnitPriceYen: number;
    requiredGrossMarginPercent: number;
    grossMarginGapPercent: number;
    projectedAnnualIncomeYen: number;
    revenueGapToTargetYen: number;
    monthlyRevenuePacePercent: number;
    weeklyTargetTrialLeads: number;
    weeklyTrialLeadsGap: number;
    requiredMonthlyLessonsAtCurrentUnitPrice: number;
    targetUnitPriceFor200LessonsYen: number;
}

export interface SeoWeeklyChatConfigRecord {
    webhookUrl: string;
    spaceLabel: string;
    enabled: boolean;
    updatedAt: string;
    updatedBy?: string;
}

export interface SeoWeeklyChatConfigPublicSummary {
    configured: boolean;
    source: 'db' | 'env' | 'none';
    enabled: boolean;
    spaceLabel: string;
    maskedTarget: string | null;
    updatedAt: string | null;
}

function round1(value: number): number {
    return Math.round(value * 10) / 10;
}

/**
 * 直近30日実績・週間体験申込数・2027年目標マップからKGI進捗スナップショットを算出する
 */
export function buildKgiProgressSnapshot(input: {
    now?: Date;
    trailing30dRevenueYen: number;
    trailing30dGrossProfitYen: number;
    trailing30dLessonCount: number;
    weeklyTrialLeads: number;
    monthlyTargets2027?: Record<number, number> | null;
}): KgiProgressSnapshot {
    const now = input.now ?? new Date();
    const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
    const currentYear = jst.getUTCFullYear();
    const currentMonth = jst.getUTCMonth() + 1;

    const monthsDiff =
        (KGI_TARGET_ACHIEVEMENT_YEAR - currentYear) * 12 +
        (KGI_TARGET_ACHIEVEMENT_MONTH - currentMonth);
    const monthsRemainingToTarget = Math.max(0, monthsDiff);

    let currentMonthTargetRevenueYen = KGI_TARGET_MONTHLY_REVENUE_YEN;
    if (currentYear < KGI_TARGET_ACHIEVEMENT_YEAR) {
        currentMonthTargetRevenueYen = 700_000;
    } else if (currentYear === KGI_TARGET_ACHIEVEMENT_YEAR) {
        const customTarget = input.monthlyTargets2027?.[currentMonth];
        currentMonthTargetRevenueYen =
            typeof customTarget === 'number' && customTarget > 0
                ? customTarget
                : DEFAULT_2027_MONTHLY_REVENUE_TARGETS[currentMonth] ??
                  KGI_TARGET_MONTHLY_REVENUE_YEN;
    }

    const trailing30dRevenueYen = Math.max(0, Math.round(input.trailing30dRevenueYen || 0));
    const trailing30dGrossProfitYen = Math.max(
        0,
        Math.round(input.trailing30dGrossProfitYen || 0)
    );
    const trailing30dLessonCount = Math.max(0, Math.round(input.trailing30dLessonCount || 0));
    const weeklyTrialLeads = Math.max(0, Math.round(input.weeklyTrialLeads || 0));

    const trailing30dGrossMarginPercent =
        trailing30dRevenueYen > 0
            ? round1((trailing30dGrossProfitYen / trailing30dRevenueYen) * 100)
            : 0;
    const trailing30dAverageUnitPriceYen =
        trailing30dLessonCount > 0
            ? Math.round(trailing30dRevenueYen / trailing30dLessonCount)
            : 0;
    const grossMarginGapPercent = Math.max(
        0,
        round1(KGI_TARGET_GROSS_MARGIN_PERCENT - trailing30dGrossMarginPercent)
    );

    const projectedMonthlyNetIncomeYen = Math.max(
        0,
        trailing30dGrossProfitYen -
            trailing30dRevenueYen * KGI_ESTIMATED_STRIPE_FEE_RATE -
            KGI_ESTIMATED_MONTHLY_FIXED_COST_YEN
    );
    const projectedAnnualIncomeYen = Math.round(projectedMonthlyNetIncomeYen * 12);

    const revenueGapToTargetYen = Math.max(
        0,
        KGI_TARGET_MONTHLY_REVENUE_YEN - trailing30dRevenueYen
    );
    const monthlyRevenuePacePercent = round1(
        (trailing30dRevenueYen / KGI_TARGET_MONTHLY_REVENUE_YEN) * 100
    );
    const weeklyTrialLeadsGap = Math.max(
        0,
        KGI_WEEKLY_TARGET_TRIAL_LEADS - weeklyTrialLeads
    );
    const requiredMonthlyLessonsAtCurrentUnitPrice =
        trailing30dAverageUnitPriceYen > 0
            ? Math.ceil(KGI_TARGET_MONTHLY_REVENUE_YEN / trailing30dAverageUnitPriceYen)
            : 0;

    return {
        targetMonthlyRevenueYen: KGI_TARGET_MONTHLY_REVENUE_YEN,
        targetAnnualIncomeYen: KGI_TARGET_ANNUAL_INCOME_YEN,
        targetAchievementMonth: `${KGI_TARGET_ACHIEVEMENT_YEAR}-${String(
            KGI_TARGET_ACHIEVEMENT_MONTH
        ).padStart(2, '0')}`,
        monthsRemainingToTarget,
        currentMonthTargetRevenueYen,
        trailing30dRevenueYen,
        trailing30dGrossProfitYen,
        trailing30dGrossMarginPercent,
        trailing30dLessonCount,
        trailing30dAverageUnitPriceYen,
        requiredGrossMarginPercent: KGI_TARGET_GROSS_MARGIN_PERCENT,
        grossMarginGapPercent,
        projectedAnnualIncomeYen,
        revenueGapToTargetYen,
        monthlyRevenuePacePercent,
        weeklyTargetTrialLeads: KGI_WEEKLY_TARGET_TRIAL_LEADS,
        weeklyTrialLeadsGap,
        requiredMonthlyLessonsAtCurrentUnitPrice,
        targetUnitPriceFor200LessonsYen: KGI_TARGET_UNIT_PRICE_FOR_200_LESSONS_YEN,
    };
}

/**
 * Google Chat 送信先（Incoming Webhook URL または spaces/XXXX 形式）を厳格検証する（SSRF防止）
 */
export function validateSeoChatWebhookTarget(raw: string): {
    valid: boolean;
    normalized?: string;
    error?: string;
} {
    const trimmed = String(raw || '').trim();
    if (!trimmed) {
        return { valid: false, error: 'Google Chat Webhook URL を入力してください。' };
    }

    if (/^spaces\/[A-Za-z0-9_-]{4,64}$/.test(trimmed)) {
        return { valid: true, normalized: trimmed };
    }

    try {
        const parsed = new URL(trimmed);
        if (
            parsed.protocol !== 'https:' ||
            parsed.hostname !== 'chat.googleapis.com' ||
            !parsed.pathname.startsWith('/v1/spaces/')
        ) {
            return {
                valid: false,
                error:
                    'Google Chat の公式Webhook URL（https://chat.googleapis.com/v1/spaces/...）またはスペースID（spaces/...）のみ指定できます。',
            };
        }
        if (!parsed.searchParams.get('key') || !parsed.searchParams.get('token')) {
            return {
                valid: false,
                error: 'Google Chat Webhook URL の形式が完全ではありません（key・tokenパラメータが必要です）。',
            };
        }
        return { valid: true, normalized: parsed.toString() };
    } catch {
        return {
            valid: false,
            error: '有効な Google Chat Webhook URL ではありません。',
        };
    }
}

/**
 * クライアント表示用に Webhook URL の機密パラメータ（key・token）を完全に伏せる
 */
export function maskWebhookTarget(raw: string): string {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (/^spaces\/[A-Za-z0-9_-]{4,64}$/.test(trimmed)) {
        return trimmed;
    }
    try {
        const parsed = new URL(trimmed);
        const spaceMatch = parsed.pathname.match(/^\/v1\/spaces\/([A-Za-z0-9_-]+)/);
        const spaceId = spaceMatch?.[1] || '****';
        return `https://chat.googleapis.com/v1/spaces/${spaceId}/...（設定済み）`;
    } catch {
        return '（設定済み・マスク表示）';
    }
}
