/**
 * 体験後LINE案内用 パーソナライズ提案＆4プラン比較Flexカルーセル生成モジュール
 *
 * 方針:
 * - 案内プランは「月2回継続プラン」「月1回・60分プラン」「単発プラン」「月4回継続プラン」の4種類
 *   （基本提示順：月2回 → 月1回 → 単発 → 月4回／25m完泳パッケージはLINE自動案内には含めない）
 * - 水慣れ・初心者〜25m完泳目標の方には「月2回ペース × 約1年（全24回）」の
 *   段階的ロードマップを軸として無理なく確実な達成をご案内する
 */

export const DEFAULT_ENROLL_LIFF_URL = 'https://liff.line.me/2009159689-Ugq1NLXe';

export type EnrollmentPlanId = 'monthly-2' | 'monthly-1' | 'monthly-4' | 'single';

export type RecommendedDuration = '60' | '90';

export type GoalCategory =
    | 'beginner_25m'
    | 'form_improvement'
    | 'stroke_acquisition'
    | 'competition'
    | 'adult_fitness';

export type StudentAgeGroup = 'child' | 'adult' | 'unknown';

export interface EnrollmentPlanDefinition {
    id: EnrollmentPlanId;
    name: string;
    name90: string;
    shortName: string;
    priceHeadline: string;
    price90Headline: string;
    unitPriceSummary: string;
    unitPrice90Summary: string;
    durationOptionsNote: string;
    highlights: string[];
    buttonLabel: string;
    enrollUrl: string;
    enrollUrl60: string;
    enrollUrl90: string;
}

export interface StudentRecommendationContext {
    studentName?: string | null;
    birthDate?: string | null;
    notes?: string | null;
    skillLevel?: string | null;
    concern?: string | null;
    frequency?: string | null;
    trialMenuDescription?: string | null;
    coachComment?: string | null;
    feedbackNext?: string | null;
    nextGoal?: string | null;
    isTwoPersonLesson?: boolean | null;
    secondStudentName?: string | null;
}

export interface ParsedApplicationNotes {
    skillLevel: string;
    concern: string;
    frequency: string;
    extraNotes: string;
}

export interface EnrollmentRecommendationResult {
    goalCategory: GoalCategory;
    ageGroup: StudentAgeGroup;
    recommendedPlanId: EnrollmentPlanId;
    secondaryPlanId: EnrollmentPlanId;
    recommendedDuration: RecommendedDuration;
    durationRecommendationReason: string;
    recommendedPlanName: string;
    studentGoal: string;
    recommendedLessonGuide: string;
    recommendedPlanGuide: string;
    planComparison: string;
    enrollUrl: string;
    recommendedEnrollUrl: string;
    carouselBadgeReason: string;
}

/**
 * 4プランの基本定義を生成する（LIFF URLを差し替え可能）
 */
export function getEnrollmentPlanDefinitions(
    enrollBaseUrl: string = DEFAULT_ENROLL_LIFF_URL
): Record<EnrollmentPlanId, EnrollmentPlanDefinition> {
    const cleanBaseUrl = (enrollBaseUrl || DEFAULT_ENROLL_LIFF_URL).trim();
    const separator = cleanBaseUrl.includes('?') ? '&' : '?';

    return {
        'monthly-2': {
            id: 'monthly-2',
            name: '月2回継続プラン（60分）',
            name90: '月2回継続プラン（90分）',
            shortName: '月2回継続プラン',
            priceHeadline: '月額 ¥19,000（60分）',
            price90Headline: '月額 ¥27,000（90分）',
            unitPriceSummary: '60分 ¥19,000/月（1回 ¥9,500）',
            unitPrice90Summary: '90分 ¥27,000/月（1回 ¥13,500）',
            durationOptionsNote: '120分 ¥35,000/月も選択可・入会金0円',
            highlights: [
                '振替の有効期間は【2ヶ月間】で予定変更も安心',
                'コーチの交通費・施設利用料がすべて込み',
                '入会金・年会費0円（最低2ヶ月以上のご継続）',
            ],
            buttonLabel: '月2回プランで申し込む',
            enrollUrl: `${cleanBaseUrl}${separator}plan=monthly-2`,
            enrollUrl60: `${cleanBaseUrl}${separator}plan=monthly-2&duration=60`,
            enrollUrl90: `${cleanBaseUrl}${separator}plan=monthly-2&duration=90`,
        },
        'monthly-1': {
            id: 'monthly-1',
            name: '月1回・60分プラン',
            name90: '月1回・60分プラン',
            shortName: '月1回・60分プラン',
            priceHeadline: '月1回・60分 ¥10,000/月',
            price90Headline: '月1回・60分 ¥10,000/月',
            unitPriceSummary: '月1回・60分 ¥10,000/月',
            unitPrice90Summary: '月1回・60分 ¥10,000/月',
            durationOptionsNote: '60分コース固定・入会金＆年会費0円（システム管理費なし）',
            highlights: [
                '入会金・年会費・システム管理費 0円',
                '振替は翌月末まで1回OKで予定変更も安心',
                'コーチの交通費・通常施設利用料込み',
            ],
            buttonLabel: '月1回・60分で申し込む',
            enrollUrl: `${cleanBaseUrl}${separator}plan=monthly-1&duration=60`,
            enrollUrl60: `${cleanBaseUrl}${separator}plan=monthly-1&duration=60`,
            enrollUrl90: `${cleanBaseUrl}${separator}plan=monthly-1&duration=60`,
        },
        'monthly-4': {
            id: 'monthly-4',
            name: '月4回継続プラン（60分）',
            name90: '月4回継続プラン（90分）',
            shortName: '月4回継続プラン',
            priceHeadline: '月額 ¥36,000（60分）',
            price90Headline: '月額 ¥52,000（90分）',
            unitPriceSummary: '60分 ¥36,000/月（1回 ¥9,000）',
            unitPrice90Summary: '90分 ¥52,000/月（1回 ¥13,000）',
            durationOptionsNote: '120分 ¥68,000/月も選択可・入会金0円',
            highlights: [
                '週1ペースで感覚を切らさず最短上達を目指せる',
                '振替2ヶ月有効・交通費＆施設利用料すべて込み',
                '入会金・年会費0円（最低2ヶ月以上のご継続）',
            ],
            buttonLabel: '月4回プランで申し込む',
            enrollUrl: `${cleanBaseUrl}${separator}plan=monthly-4`,
            enrollUrl60: `${cleanBaseUrl}${separator}plan=monthly-4&duration=60`,
            enrollUrl90: `${cleanBaseUrl}${separator}plan=monthly-4&duration=90`,
        },
        single: {
            id: 'single',
            name: '単発プラン',
            name90: '単発プラン（90分）',
            shortName: '単発プラン',
            priceHeadline: '年額 ¥3,300 ＋ 都度払い',
            price90Headline: '60分 ¥10,000 / 90分 ¥14,000',
            unitPriceSummary: '60分 ¥10,000 / 90分 ¥14,000',
            unitPrice90Summary: '90分 ¥14,000（＋4,000円で1.5倍）',
            durationOptionsNote: '120分 ¥18,000も可・受講分のみ次月5日決済',
            highlights: [
                '不定期・大会前など好きなタイミングで受講可能',
                'コーチの交通費・施設利用料がすべて込み',
                'システム管理料 ¥3,300/年（初回手続き時決済）',
            ],
            buttonLabel: '単発プランで申し込む',
            enrollUrl: `${cleanBaseUrl}${separator}plan=single`,
            enrollUrl60: `${cleanBaseUrl}${separator}plan=single`,
            enrollUrl90: `${cleanBaseUrl}${separator}plan=single`,
        },
    };
}

/**
 * students.notes 内の【体験申込時の入力情報】ブロックを解析する
 */
export function parseApplicationNotes(notes?: string | null): ParsedApplicationNotes {
    const empty: ParsedApplicationNotes = {
        skillLevel: '',
        concern: '',
        frequency: '',
        extraNotes: '',
    };
    if (!notes || typeof notes !== 'string') return empty;

    const extractLine = (label: string): string => {
        const regex = new RegExp(`・?${label}\\s*[:：]\\s*([^\\n]+)`, 'i');
        const match = notes.match(regex);
        return match?.[1]?.trim() || '';
    };

    return {
        skillLevel: extractLine('泳力レベル・目標'),
        concern: extractLine('お悩み・課題'),
        frequency: extractLine('希望頻度'),
        extraNotes: extractLine('ご要望・備考'),
    };
}

/**
 * テスト用の意味のない短文（例: "d"）や内部疎通テスト文言等を除外して表示用目標文字列を整形する
 */
function sanitizeGoalText(rawText: string): string {
    const trimmed = rawText.replace(/\s+/g, ' ').trim();
    if (!trimmed) return '';
    // 2文字以下の英数字や記号のみの入力は表示用目標として使わない
    if (/^[a-zA-Z0-9._-]{1,2}$/.test(trimmed)) return '';
    // 内部の疎通テスト用ダミー入力は目標文言として表示しない
    if (/^【[^】]*テスト[^】]*】|本番疎通テスト|動作確認/.test(trimmed)) return '';
    if (trimmed.length > 70) {
        return `${trimmed.slice(0, 67)}...`;
    }
    return trimmed;
}

/**
 * 生年月日から満年齢を算出する（不正値・未設定は null）
 */
function calculateAgeYears(birthDate?: string | null): number | null {
    if (!birthDate) return null;
    const dob = new Date(birthDate);
    if (isNaN(dob.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
        age--;
    }
    return age >= 0 && age < 120 ? age : null;
}

/**
 * 生年月日・申込テキストから年齢区分を判定する
 */
export function detectAgeGroup(
    birthDate?: string | null,
    combinedText: string = ''
): StudentAgeGroup {
    const age = calculateAgeYears(birthDate);
    if (age !== null) {
        return age >= 18 ? 'adult' : 'child';
    }

    if (/大人|マスターズ|健康維持|ダイエット|ブランク|社会人|シニア/.test(combinedText)) {
        return 'adult';
    }
    if (/幼児|小学生|中学生|高校生|進級|学童|学校の?水泳|お子様|子供|子ども/.test(combinedText)) {
        return 'child';
    }
    return 'unknown';
}

/**
 * 属性・目標・受講形態からおすすめレッスン時間（60分 / 90分）を判定する
 */
export function detectRecommendedDuration(params: {
    ageYears: number | null;
    ageGroup: StudentAgeGroup;
    goalCategory: GoalCategory;
    recommendedPlanId: EnrollmentPlanId;
    isPair: boolean;
}): { recommendedDuration: RecommendedDuration; durationRecommendationReason: string } {
    const { ageYears, ageGroup, goalCategory, recommendedPlanId, isPair } = params;

    // 0. 月1回プランは60分固定（¥10,000/月）
    if (recommendedPlanId === 'monthly-1') {
        return {
            recommendedDuration: '60',
            durationRecommendationReason:
                '月1回プランは「月1回・60分 ¥10,000/月」で、入会金・年会費0円のまま無理なく続けられます（振替は翌月末まで1回）。',
        };
    }

    // 1. 2名ペア受講は1人あたり時間を確保するため90分を最優先推奨
    if (isPair) {
        return {
            recommendedDuration: '90',
            durationRecommendationReason:
                '2名様でのペア受講のため、お一人ずつしっかり指導時間を確保できる「90分コース（＋4,000円でレッスン時間1.5倍）」が最もおすすめです。',
        };
    }

    // 2. 大人・中学生以上（12歳以上）は90分を推奨
    if (ageGroup === 'adult' || (ageYears !== null && ageYears >= 12)) {
        return {
            recommendedDuration: '90',
            durationRecommendationReason:
                'ウォーミングアップ・フォーム修正・泳ぎ込みまで1回で完結できる「90分コース（＋4,000円/回で時間1.5倍）」が最も定着しやすくおすすめです。',
        };
    }

    // 3. 9歳以上または年齢不明で、フォーム改善・4泳法習得・競技強化の場合は90分を推奨
    if (
        (ageYears === null || ageYears >= 9) &&
        (goalCategory === 'competition' ||
            goalCategory === 'stroke_acquisition' ||
            goalCategory === 'form_improvement')
    ) {
        return {
            recommendedDuration: '90',
            durationRecommendationReason:
                '最初のアップや復習のあと、新しいフォームを定着させるメイン練習を＋30分たっぷり確保できる「90分コース（＋4,000円/回で時間1.5倍）」が人気です。',
        };
    }

    // 4. 9歳〜11歳で月2回・単発の場合は、1回の練習量確保として90分を推奨
    if (ageYears !== null && ageYears >= 9 && (recommendedPlanId === 'monthly-2' || recommendedPlanId === 'single')) {
        return {
            recommendedDuration: '90',
            durationRecommendationReason:
                '回数を増やさなくても1回を90分（＋4,000円/回で時間1.5倍）にするだけで、月3回分相当の練習量を確保でき上達スピードが大きく変わります。',
        };
    }

    // 5. 幼児・小学校低学年（〜8歳）単独、または年齢不明の水慣れ初心者は60分基本＋90分オプショナル訴求
    return {
        recommendedDuration: '60',
        durationRecommendationReason:
            'まずは集中力が続きやすい「60分」を基本にしつつ、体力に余裕がある方やしっかり泳ぎ込みたい方には、＋4,000円/回で練習時間が1.5倍（＋30分）になる「90分コース」も選ばれています。',
    };
}

/**
 * 目標カテゴリを判定する
 */
export function classifyGoalCategory(
    combinedText: string,
    ageGroup: StudentAgeGroup
): GoalCategory {
    if (/選手|育成|大会|タイム|メドレー|ターン|スタート|スプリント|ベスト|レコード|競技/.test(combinedText)) {
        return 'competition';
    }
    if (ageGroup === 'adult' || /大人|マスターズ|健康維持|ブランク|ダイエット/.test(combinedText)) {
        return 'adult_fitness';
    }
    if (
        /水慣れ|顔つけ|もぐる|潜る|バタ足|伏し浮き|浮く|恐怖|怖|25m|25ｍ|25メートル|泳げない|初心者|初めて|水が苦手/.test(
            combinedText
        )
    ) {
        return 'beginner_25m';
    }
    if (/平泳ぎ|背泳ぎ|バタフライ|4泳法|４泳法|四泳法/.test(combinedText)) {
        return 'stroke_acquisition';
    }
    return 'form_improvement';
}

/**
 * 希望頻度と目標カテゴリから第1・第2推奨プランを決定する
 */
function selectRecommendedPlans(
    frequencyText: string,
    goalCategory: GoalCategory,
    combinedText: string
): { recommendedPlanId: EnrollmentPlanId; secondaryPlanId: EnrollmentPlanId } {
    if (/月1回|月１回/.test(frequencyText)) {
        return { recommendedPlanId: 'monthly-1', secondaryPlanId: 'monthly-2' };
    }

    if (/不定期|都度|単発/.test(frequencyText)) {
        return { recommendedPlanId: 'single', secondaryPlanId: 'monthly-1' };
    }

    if (/毎週|週1|週１|週2|週２|月4|月４/.test(frequencyText)) {
        return { recommendedPlanId: 'monthly-4', secondaryPlanId: 'monthly-2' };
    }

    // 隔週 / まずは体験してから決めたい / 未指定
    if (goalCategory === 'competition' && /大会|試合|直前|ピンポイント/.test(combinedText)) {
        return { recommendedPlanId: 'single', secondaryPlanId: 'monthly-1' };
    }

    if (goalCategory === 'adult_fitness') {
        return { recommendedPlanId: 'monthly-2', secondaryPlanId: 'monthly-1' };
    }

    return { recommendedPlanId: 'monthly-2', secondaryPlanId: 'monthly-1' };
}

/**
 * 対象者に応じたおすすめのレッスン進め方（スマホで一目で読める箇条書き）を生成する
 */
function buildLessonGuideText(params: {
    goalCategory: GoalCategory;
    ageGroup: StudentAgeGroup;
    recommendedPlanId: EnrollmentPlanId;
    studentGoal: string;
    isPair: boolean;
}): string {
    const { goalCategory, ageGroup, recommendedPlanId, studentGoal, isPair } = params;

    const subjectPrefix =
        ageGroup === 'child'
            ? 'お子様の'
            : ageGroup === 'adult'
                ? 'ご自身の'
                : '';

    const goalIntro = studentGoal ? `目標「${studentGoal}」に向けて、\n` : '';
    const pairNote = isPair ? '\n※ 2名様でのペア受講にも対応可能です。' : '';

    if (goalCategory === 'beginner_25m') {
        const paceLead =
            recommendedPlanId === 'monthly-4'
                ? '週1回（月4回）なら約半年でスピード習得、じっくり進めるなら「月2回×約1年（全24回）」が確実です。'
                : '無理なく「月2回ペース × 約1年（全24回）」で確実に25m完泳を目指します。';

        return `${goalIntro}${paceLead}

【月2回×約1年（全24回）の目安】
・1〜3ヶ月目：水慣れ・顔つけ・浮く
・4〜6ヶ月目：バタ足・腕のかき・呼吸
・7〜9ヶ月目：息継ぎ連動・10〜15m
・10〜12ヶ月目：25m完泳・フォーム定着${pairNote}`;
    }

    if (goalCategory === 'form_improvement') {
        return `${goalIntro}${subjectPrefix}泳ぎの癖をマンツーマンで1つずつ修正し、感覚を定着させます（3〜6ヶ月目安）。

【おすすめのレッスン内容】
・呼吸タイミングと姿勢の安定
・推進力につながる腕とキックの連動
・楽に25m〜50m以上泳げるフォーム作り${pairNote}`;
    }

    if (goalCategory === 'stroke_acquisition') {
        return `${goalIntro}苦手種目の動作を分解して練習し、正しいフォームを効率よく身につけます。

【おすすめのレッスン内容】
・種目特有のキックと姿勢づくり
・腕と呼吸を合わせる段階ドリル
・その場での修正で最短フォーム定着${pairNote}`;
    }

    if (goalCategory === 'competition') {
        return `${goalIntro}目標レースやタイム短縮に向けて、フォームのロスを削る重点強化を行います。

【おすすめのレッスン内容】
・抵抗を減らす姿勢とキャッチ精度
・スタート・ターン・テンポ配分調整
・大会時期に合わせた課題別メニュー${pairNote}`;
    }

    // adult_fitness
    return `${goalIntro}力みを抜いて呼吸が苦しくならない姿勢を整え、楽に長く泳げるようサポートします。

【おすすめのレッスン内容】
・息苦しさをなくす呼吸と浮き方
・肩や腰に優しい効率的なフォーム
・体調や目的に合わせたメニュー調整${pairNote}`;
}

/**
 * プラン比較・おすすめ理由テキストを生成する（第1おすすめ＋60分/90分縦揃えに凝縮）
 */
function buildPlanGuideTexts(params: {
    plans: Record<EnrollmentPlanId, EnrollmentPlanDefinition>;
    recommendedPlanId: EnrollmentPlanId;
    secondaryPlanId: EnrollmentPlanId;
    recommendedDuration: RecommendedDuration;
    durationRecommendationReason: string;
    goalCategory: GoalCategory;
    ageGroup: StudentAgeGroup;
}): {
    recommendedPlanGuide: string;
    planComparison: string;
    carouselBadgeReason: string;
} {
    const {
        plans,
        recommendedPlanId,
        recommendedDuration,
        durationRecommendationReason,
        goalCategory,
    } = params;
    const primary = plans[recommendedPlanId];

    const planHeadline =
        primary.id === 'monthly-1'
            ? '【月1回・60分プラン】'
            : recommendedDuration === '90'
                ? `【${primary.shortName}（90分がおすすめ）】`
                : `【${primary.shortName}】`;

    let priceRows = '';
    if (primary.id === 'monthly-2') {
        priceRows =
            recommendedDuration === '90'
                ? '・90分：月額 27,000円（1回 13,500円）\n・60分：月額 19,000円（1回 9,500円）'
                : '・60分：月額 19,000円（1回 9,500円）\n・90分：月額 27,000円（1回 13,500円）';
    } else if (primary.id === 'monthly-1') {
        priceRows = '・月1回・60分：月額 10,000円（入会金・年会費0円）';
    } else if (primary.id === 'monthly-4') {
        priceRows =
            recommendedDuration === '90'
                ? '・90分：月額 52,000円（1回 13,000円）\n・60分：月額 36,000円（1回 9,000円）'
                : '・60分：月額 36,000円（1回 9,000円）\n・90分：月額 52,000円（1回 13,000円）';
    } else {
        priceRows =
            recommendedDuration === '90'
                ? '・年額 3,300円 ＋ 受講分後払い\n・90分：1回 14,000円\n・60分：1回 10,000円'
                : '・年額 3,300円 ＋ 受講分後払い\n・60分：1回 10,000円\n・90分：1回 14,000円';
    }

    const shortDurationTip =
        recommendedDuration === '90'
            ? durationRecommendationReason
            : '集中しやすい60分が基本ですが、アップ後の定着練習をたっぷり取れる90分コースも人気です。';

    const commonFootnote =
        primary.id === 'single'
            ? '※ 交通費・通常施設利用料込み（他プランは下のカードで比較できます）'
            : primary.id === 'monthly-1'
                ? '※ 交通費・通常施設利用料込み／キャンセル前日正午まで無料'
                : '※ 交通費・通常施設利用料込み／入会金0円・振替2ヶ月有効';

    const recommendedPlanGuide =
        primary.id === 'monthly-1'
            ? `${planHeadline}
${priceRows}

💡 振替は翌月末まで1回OK／システム管理費0円
まずは月1回ペースから無理なく継続でき、月2回・月4回へのステップアップも可能です。

${commonFootnote}`
            : `${planHeadline}
${priceRows}

💡 ＋4,000円/回で練習時間が1.5倍（＋30分）
${shortDurationTip}

${commonFootnote}`;

    // 提示順：月2回 → 月1回 → 単発（＋月4回補足）
    const planComparison = `① 月2回：60分 ¥19,000/月（90分 ¥27,000）
② 月1回・60分：¥10,000/月（管理費0円・翌月末1回振替）
③ 単発：年¥3,300＋60分 ¥10,000（90分 ¥14,000）
※ 週1の月4回（60分 ¥36,000/月）もあり／交通費込み`;

    const carouselBadgeReason =
        recommendedPlanId === 'monthly-1'
            ? '月1回・60分 ¥10,000で無理なく継続'
            : recommendedDuration === '90'
                ? recommendedPlanId === 'monthly-2'
                    ? '90分で定着UP・月2回でも効率上達'
                    : recommendedPlanId === 'monthly-4'
                        ? '90分×週1で最短で目標達成へ'
                        : '90分で集中調整・都度受講OK'
                : recommendedPlanId === 'monthly-2' && goalCategory === 'beginner_25m'
                    ? '月2回×約1年で確実に25m完泳へ'
                    : recommendedPlanId === 'monthly-4'
                        ? '週1ペースで最短目標達成（最安単価）'
                        : recommendedPlanId === 'single'
                            ? '受けたい時だけ柔軟に都度受講'
                            : '隔週ペースで無理なく着実に上達';

    return {
        recommendedPlanGuide,
        planComparison,
        carouselBadgeReason,
    };
}

/**
 * 生徒コンテキストからおすすめのレッスン＆プラン案内を生成する
 */
export function buildEnrollmentRecommendation(
    context: StudentRecommendationContext,
    enrollBaseUrl: string = DEFAULT_ENROLL_LIFF_URL
): EnrollmentRecommendationResult {
    const parsedNotes = parseApplicationNotes(context.notes);

    const cleanLeadSkill = sanitizeGoalText((context.skillLevel || '').trim());
    const cleanNotesSkill = sanitizeGoalText(parsedNotes.skillLevel);
    const cleanNextGoal = sanitizeGoalText((context.nextGoal || '').trim());
    const cleanLeadConcern = sanitizeGoalText((context.concern || '').trim());
    const cleanNotesConcern = sanitizeGoalText(parsedNotes.concern);

    const effectiveSkillOrGoal = cleanLeadSkill || cleanNotesSkill || cleanNextGoal || '';
    const effectiveConcern = cleanLeadConcern || cleanNotesConcern || '';
    const frequencyText = (context.frequency || '').trim() || parsedNotes.frequency || '';

    const combinedText = [
        effectiveSkillOrGoal,
        effectiveConcern,
        parsedNotes.extraNotes,
        context.trialMenuDescription || '',
        context.coachComment || '',
        context.feedbackNext || '',
        cleanNextGoal,
    ]
        .filter(Boolean)
        .join(' ');

    const ageYears = calculateAgeYears(context.birthDate);
    const ageGroup = detectAgeGroup(context.birthDate, combinedText);
    const goalCategory = classifyGoalCategory(combinedText, ageGroup);
    const { recommendedPlanId, secondaryPlanId } = selectRecommendedPlans(
        frequencyText,
        goalCategory,
        combinedText
    );

    const studentGoal = effectiveSkillOrGoal || effectiveConcern || '';

    const plans = getEnrollmentPlanDefinitions(enrollBaseUrl);
    const isPair = Boolean(context.isTwoPersonLesson || (context.secondStudentName && context.secondStudentName.trim()));

    const { recommendedDuration, durationRecommendationReason } = detectRecommendedDuration({
        ageYears,
        ageGroup,
        goalCategory,
        recommendedPlanId,
        isPair,
    });

    const recommendedLessonGuide = buildLessonGuideText({
        goalCategory,
        ageGroup,
        recommendedPlanId,
        studentGoal,
        isPair,
    });

    const { recommendedPlanGuide, planComparison, carouselBadgeReason } = buildPlanGuideTexts({
        plans,
        recommendedPlanId,
        secondaryPlanId,
        recommendedDuration,
        durationRecommendationReason,
        goalCategory,
        ageGroup,
    });

    const recommendedPlan = plans[recommendedPlanId];
    const resolvedPlanName =
        recommendedDuration === '90' ? recommendedPlan.name90 : recommendedPlan.name;
    const resolvedEnrollUrl =
        recommendedDuration === '90' ? recommendedPlan.enrollUrl90 : recommendedPlan.enrollUrl60;

    return {
        goalCategory,
        ageGroup,
        recommendedPlanId,
        secondaryPlanId,
        recommendedDuration,
        durationRecommendationReason,
        recommendedPlanName: resolvedPlanName,
        studentGoal,
        recommendedLessonGuide,
        recommendedPlanGuide,
        planComparison,
        enrollUrl: enrollBaseUrl || DEFAULT_ENROLL_LIFF_URL,
        recommendedEnrollUrl: resolvedEnrollUrl,
        carouselBadgeReason,
    };
}

/**
 * 4プラン比較 LINE Flex Message カルーセルを構築する
 * - 基本提示順：月2回 → 月1回 → 単発 → 月4回（推奨プランを先頭に配置）
 * - スマホで見やすい mega サイズ
 * - 60分／90分 左右整列の料金比較ボックス＋月1回・60分専用ボックス
 * - 高コントラスト（WCAG 4.5:1以上）のボタン構成
 */
export function buildEnrollmentPlanCarouselMessage(options: {
    recommendedPlanId?: EnrollmentPlanId;
    recommendedDuration?: RecommendedDuration;
    enrollBaseUrl?: string;
    recommendationReason?: string;
    goalCategory?: GoalCategory;
}): Record<string, any> {
    const recommendedPlanId: EnrollmentPlanId = options.recommendedPlanId || 'monthly-2';
    const recommendedDuration: RecommendedDuration = options.recommendedDuration || '60';
    const plans = getEnrollmentPlanDefinitions(options.enrollBaseUrl || DEFAULT_ENROLL_LIFF_URL);

    // 推奨プランを先頭（1枚目）にし、基本順「月2回 → 月1回 → 単発 → 月4回」で並べる
    const allOrder: EnrollmentPlanId[] = ['monthly-2', 'monthly-1', 'single', 'monthly-4'];
    const orderedIds: EnrollmentPlanId[] = [
        recommendedPlanId,
        ...allOrder.filter((id) => id !== recommendedPlanId),
    ];

    const bubbles = orderedIds.map((planId, idx) => {
        const plan = plans[planId];
        const isRecommended = idx === 0;
        const headerBg = isRecommended
            ? '#059669'
            : planId === 'monthly-4' || planId === 'monthly-2' || planId === 'monthly-1'
                ? '#0F766E'
                : '#334155';
        const badgeText = isRecommended ? '★ あなたにおすすめ' : 'その他のプラン';
        const badgeSubText = isRecommended
            ? (options.recommendationReason || '目標に合わせてご案内')
            : planId === 'monthly-2'
                ? options.goalCategory === 'beginner_25m'
                    ? '約1年（全24回）で25m完泳へ'
                    : '隔週ペースで無理なく上達'
                : planId === 'monthly-1'
                    ? '月1回・60分 ¥10,000で無理なく継続'
                    : planId === 'monthly-4'
                        ? '週1ペースで短期集中・最安単価'
                        : '好きな時に1回ずつ受講';

        // 60分・90分の料金データ（月謝・単発で同じ比較UIに統一）
        const price60Main =
            planId === 'monthly-2'
                ? '¥19,000/月'
                : planId === 'monthly-4'
                    ? '¥36,000/月'
                    : '¥10,000/回';
        const price60Sub =
            planId === 'monthly-2'
                ? '1回 ¥9,500'
                : planId === 'monthly-4'
                    ? '1回 ¥9,000（最安）'
                    : '都度払い（基本）';
        const price90Main =
            planId === 'monthly-2'
                ? '¥27,000/月'
                : planId === 'monthly-4'
                    ? '¥52,000/月'
                    : '¥14,000/回';
        const price90Sub =
            planId === 'monthly-2'
                ? '1回 ¥13,500'
                : planId === 'monthly-4'
                    ? '1回 ¥13,000'
                    : '都度払い（1.5倍）';

        const box60: Record<string, any> = {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#F8FAFC',
            cornerRadius: '8px',
            paddingAll: '10px',
            contents: [
                {
                    type: 'box',
                    layout: 'horizontal',
                    alignItems: 'center',
                    contents: [
                        {
                            type: 'box',
                            layout: 'vertical',
                            flex: 3,
                            contents: [
                                {
                                    type: 'text',
                                    text: '60分コース',
                                    size: 'xs',
                                    weight: 'bold',
                                    color: '#334155',
                                    wrap: true,
                                },
                                {
                                    type: 'text',
                                    text: price60Sub,
                                    size: 'xxs',
                                    color: '#64748B',
                                    wrap: true,
                                },
                            ],
                        },
                        {
                            type: 'text',
                            text: price60Main,
                            size: 'md',
                            weight: 'bold',
                            color: '#0F172A',
                            align: 'end',
                            flex: 2,
                        },
                    ],
                },
            ],
        };

        const box90: Record<string, any> = {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#ECFDF5',
            borderColor: '#6EE7B7',
            borderWidth: '1px',
            cornerRadius: '8px',
            paddingAll: '10px',
            spacing: 'xs',
            contents: [
                {
                    type: 'box',
                    layout: 'horizontal',
                    alignItems: 'center',
                    contents: [
                        {
                            type: 'box',
                            layout: 'vertical',
                            flex: 3,
                            contents: [
                                {
                                    type: 'text',
                                    text: recommendedDuration === '90' ? '90分（おすすめ）' : '90分（時間1.5倍）',
                                    size: 'xs',
                                    weight: 'bold',
                                    color: '#065F46',
                                    wrap: true,
                                },
                                {
                                    type: 'text',
                                    text: price90Sub,
                                    size: 'xxs',
                                    color: '#047857',
                                    wrap: true,
                                },
                            ],
                        },
                        {
                            type: 'text',
                            text: price90Main,
                            size: 'md',
                            weight: 'bold',
                            color: '#047857',
                            align: 'end',
                            flex: 2,
                        },
                    ],
                },
                {
                    type: 'text',
                    text:
                        planId === 'single'
                            ? '💡 ＋4,000円で＋30分たっぷり練習'
                            : '💡 ＋4,000円/回で＋30分たっぷり練習',
                    size: 'xxs',
                    weight: 'bold',
                    color: '#047857',
                    wrap: true,
                },
            ],
        };

        const monthly1Box: Record<string, any> = {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#ECFDF5',
            borderColor: '#6EE7B7',
            borderWidth: '1px',
            cornerRadius: '8px',
            paddingAll: '12px',
            spacing: 'xs',
            contents: [
                {
                    type: 'box',
                    layout: 'horizontal',
                    alignItems: 'center',
                    contents: [
                        {
                            type: 'box',
                            layout: 'vertical',
                            flex: 3,
                            contents: [
                                {
                                    type: 'text',
                                    text: '月1回・60分コース',
                                    size: 'xs',
                                    weight: 'bold',
                                    color: '#065F46',
                                    wrap: true,
                                },
                                {
                                    type: 'text',
                                    text: '振替：翌月末まで1回OK',
                                    size: 'xxs',
                                    color: '#047857',
                                    wrap: true,
                                },
                            ],
                        },
                        {
                            type: 'text',
                            text: '¥10,000/月',
                            size: 'md',
                            weight: 'bold',
                            color: '#047857',
                            align: 'end',
                            flex: 2,
                        },
                    ],
                },
                {
                    type: 'text',
                    text: '入会金・年会費・システム管理費すべて0円',
                    size: 'xxs',
                    weight: 'bold',
                    color: '#047857',
                    wrap: true,
                },
            ],
        };

        const priceBoxes =
            planId === 'monthly-1'
                ? [monthly1Box]
                : recommendedDuration === '90'
                    ? [box90, box60]
                    : [box60, box90];

        if (planId === 'single') {
            priceBoxes.push({
                type: 'text',
                text: '※ 別途システム管理料 ¥3,300/年',
                size: 'xxs',
                color: '#64748B',
                wrap: true,
            });
        }

        const shortBenefits =
            planId === 'monthly-2'
                ? ['入会金・年会費 0円', '交通費・通常施設利用料込み', '振替は2ヶ月間有効']
                : planId === 'monthly-1'
                    ? ['入会金・年会費・管理費 0円', '振替は翌月末まで1回OK', '交通費・通常施設利用料込み']
                    : planId === 'monthly-4'
                        ? ['1回9,000円〜で最安単価', '入会金・年会費 0円', '振替2ヶ月＆交通費込み']
                        : ['受講した分だけ後払い', '交通費・通常施設利用料込み', '120分コースも選択可'];

        const benefitRows = shortBenefits.map((text) => ({
            type: 'text',
            text: `✓ ${text}`,
            size: 'xs',
            color: '#475569',
            wrap: true,
        }));

        const primaryColor = isRecommended ? '#059669' : '#0F766E';
        const footerContents: Record<string, any>[] =
            planId === 'single'
                ? [
                    {
                        type: 'button',
                        style: 'primary',
                        color: isRecommended ? '#059669' : '#334155',
                        height: 'sm',
                        action: {
                            type: 'uri',
                            label: plan.buttonLabel,
                            uri: plan.enrollUrl,
                        },
                    },
                    {
                        type: 'text',
                        text: '受講時に60分・90分を選択できます',
                        size: 'xxs',
                        color: '#64748B',
                        align: 'center',
                        margin: 'sm',
                        wrap: true,
                    },
                ]
                : planId === 'monthly-1'
                    ? [
                        {
                            type: 'button',
                            style: 'primary',
                            color: primaryColor,
                            height: 'sm',
                            action: {
                                type: 'uri',
                                label: plan.buttonLabel,
                                uri: plan.enrollUrl60,
                            },
                        },
                        {
                            type: 'text',
                            text: '月1回・60分 ¥10,000／翌月末まで1回振替可',
                            size: 'xxs',
                            color: '#64748B',
                            align: 'center',
                            margin: 'sm',
                            wrap: true,
                        },
                    ]
                    : recommendedDuration === '90'
                    ? [
                        {
                            type: 'button',
                            style: 'primary',
                            color: primaryColor,
                            height: 'sm',
                            action: {
                                type: 'uri',
                                label: '90分で申し込む（おすすめ）',
                                uri: plan.enrollUrl90,
                            },
                        },
                        {
                            type: 'button',
                            style: 'primary',
                            color: '#475569',
                            height: 'sm',
                            margin: 'sm',
                            action: {
                                type: 'uri',
                                label: '60分で申し込む',
                                uri: plan.enrollUrl60,
                            },
                        },
                    ]
                    : [
                        {
                            type: 'button',
                            style: 'primary',
                            color: primaryColor,
                            height: 'sm',
                            action: {
                                type: 'uri',
                                label: '60分で申し込む',
                                uri: plan.enrollUrl60,
                            },
                        },
                        {
                            type: 'button',
                            style: 'primary',
                            color: '#0284C7',
                            height: 'sm',
                            margin: 'sm',
                            action: {
                                type: 'uri',
                                label: '90分で申し込む（時間1.5倍）',
                                uri: plan.enrollUrl90,
                            },
                        },
                    ];

        return {
            type: 'bubble',
            size: 'mega',
            header: {
                type: 'box',
                layout: 'vertical',
                backgroundColor: headerBg,
                paddingAll: '16px',
                spacing: 'xs',
                contents: [
                    {
                        type: 'text',
                        text: badgeText,
                        color: isRecommended ? '#FEF08A' : '#CBD5E1',
                        size: 'xs',
                        weight: 'bold',
                        wrap: true,
                    },
                    {
                        type: 'text',
                        text: plan.shortName,
                        color: '#FFFFFF',
                        size: 'lg',
                        weight: 'bold',
                        wrap: true,
                    },
                    {
                        type: 'text',
                        text: badgeSubText,
                        color: '#E2E8F0',
                        size: 'xs',
                        wrap: true,
                    },
                ],
            },
            body: {
                type: 'box',
                layout: 'vertical',
                paddingAll: '16px',
                spacing: 'sm',
                contents: [
                    ...priceBoxes,
                    {
                        type: 'separator',
                        margin: 'sm',
                        color: '#E2E8F0',
                    },
                    {
                        type: 'box',
                        layout: 'vertical',
                        spacing: 'xs',
                        margin: 'sm',
                        contents: benefitRows,
                    },
                ],
            },
            footer: {
                type: 'box',
                layout: 'vertical',
                paddingAll: '14px',
                contents: footerContents,
            },
        };
    });

    return {
        type: 'flex',
        altText: 'ご入会プラン比較・お手続きのご案内（月2回／月1回／単発／月4回）',
        contents: {
            type: 'carousel',
            contents: bubbles,
        },
    };
}

/**
 * DB（students / leads / lessons）から生徒のおすすめ提案生成用コンテキストを取得する
 */
export async function fetchStudentRecommendationContext(
    supabase: any,
    studentId: string,
    fallbackLessonDesc?: string | null
): Promise<StudentRecommendationContext> {
    const context: StudentRecommendationContext = {
        trialMenuDescription: fallbackLessonDesc || null,
    };

    try {
        const { data: student } = await supabase
            .from('students')
            .select(
                'id, full_name, birth_date, notes, is_two_person_lesson, second_student_name, line_user_id'
            )
            .eq('id', studentId)
            .maybeSingle();

        if (student) {
            context.studentName = student.full_name || null;
            context.birthDate = student.birth_date || null;
            context.notes = student.notes || null;
            context.isTwoPersonLesson = student.is_two_person_lesson || false;
            context.secondStudentName = student.second_student_name || null;

            // leads テーブルから申込時の目標・希望頻度を取得（line_user_id優先、なければ氏名一致）
            let leadRow: any = null;
            if (student.line_user_id) {
                const { data } = await supabase
                    .from('leads')
                    .select('skill_level, concern, frequency, notes')
                    .eq('line_user_id', student.line_user_id)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .maybeSingle();
                leadRow = data;
            }
            if (!leadRow && student.full_name) {
                const { data } = await supabase
                    .from('leads')
                    .select('skill_level, concern, frequency, notes')
                    .eq('name', student.full_name)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .maybeSingle();
                leadRow = data;
            }
            if (leadRow) {
                context.skillLevel = leadRow.skill_level || null;
                context.concern = leadRow.concern || null;
                context.frequency = leadRow.frequency || null;
            }
        }

        // 直近の体験レッスン報告（フィードバック等）を取得
        const { data: recentLessons } = await supabase
            .from('lessons')
            .select(
                'menu_description, coach_comment, feedback_next, next_goal, lesson_masters(is_trial, name)'
            )
            .eq('student_id', studentId)
            .order('lesson_date', { ascending: false })
            .limit(5);

        if (Array.isArray(recentLessons) && recentLessons.length > 0) {
            const trialLesson =
                recentLessons.find(
                    (l: any) =>
                        l.lesson_masters?.is_trial === true ||
                        String(l.lesson_masters?.name || '').includes('体験')
                ) || recentLessons[0];

            if (trialLesson) {
                context.trialMenuDescription =
                    context.trialMenuDescription || trialLesson.menu_description || null;
                context.coachComment = trialLesson.coach_comment || null;
                context.feedbackNext = trialLesson.feedback_next || null;
                context.nextGoal = trialLesson.next_goal || null;
            }
        }
    } catch (err) {
        console.warn('[LineEnrollmentRecommendation] Context fetch warning:', err);
    }

    return context;
}
