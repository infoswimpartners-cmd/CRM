/**
 * エリアLP 実データ駆動＆継続自動最適化エンジン（area-lp-optimizer.ts）
 *
 * 1. これまでのCRM実データ（申込最寄駅・お悩み上位・年齢層・兄弟ペア比率）と
 *    Search Console / GA4 の検索・流入データを集計し、全24エリアLPの表示内容を最適化します。
 * 2. 生成・保存・参照のすべての段階で sanitizeConcretePoolNames / containsConcretePoolName を通し、
 *    具体的な公営プール施設名が公開画面へ出力されないよう二重防御を行います。
 */

import { createAdminClient } from '@/lib/supabase/admin';
import {
    AREA_SEO_AUDIT_DATA,
    containsConcretePoolName,
    sanitizeConcretePoolNames,
    sanitizeFalseVideoClaims,
    type AreaNearestStation,
    type AreaSeoAuditItem,
} from '@/lib/area-seo-audit';
import { fetchSearchConsoleAnalytics } from '@/lib/google-search-console';
import { fetchGA4Analytics } from '@/lib/google-analytics';

export const AREA_LP_OPTIMIZATION_CONFIG_KEY = 'area_lp_optimization_v1';

export type AudienceSegment = 'kids_focus' | 'adult_focus' | 'balanced';
export type CourseKey = 'kids' | 'junior' | 'adult';

export interface AreaConcernInsight {
    label: string;
    description: string;
    targetTag: string;
}

export interface AreaLpOptimizationProfile {
    slug: string;
    updatedAt: string;
    dataSourceSummary: string;
    audienceSegment: AudienceSegment;
    kidsRatioPercent: number;
    adultRatioPercent: number;
    pairRatioPercent: number;
    topConcerns: AreaConcernInsight[];
    featuredStations: AreaNearestStation[];
    heroLeadCopy: string;
    recommendedCourseKeys: CourseKey[];
    searchIntentKeywords: string[];
    extraFaqs: { question: string; answer: string }[];
}

export interface AreaLpOptimizationPayload {
    version: string;
    updatedAt: string;
    analyzedLeadsCount: number;
    gscConnected: boolean;
    ga4Connected: boolean;
    profiles: Record<string, AreaLpOptimizationProfile>;
}

export interface AreaOptimizationRunResult {
    success: boolean;
    updatedAreasCount: number;
    analyzedLeadsCount: number;
    gscConnected: boolean;
    ga4Connected: boolean;
    gscError?: string;
    ga4Error?: string;
    removedPoolMentionsCount: number;
    updatedAt: string;
}

/**
 * 共通の実測お悩み辞書（実申込データ 85件のお悩み上位傾向に基づく定義）
 */
const CONCERN_CATALOG: Record<string, AreaConcernInsight> = {
    crawl_breathing: {
        label: 'クロール・息継ぎのコツをつかみたい',
        description:
            'お申し込み相談の中で最も多いテーマです。頭を上げすぎない呼吸リズムと姿勢づくりを1対1で身につけます。',
        targetTag: 'crawl',
    },
    distance_25m_and_test: {
        label: '25m完泳・進級テストに合格したい',
        description:
            '集団スクールでの待ち時間をなくし、60分間ずっと泳ぎの癖をピンポイント修正して早期の合格・完泳を目指します。',
        targetTag: '25m-complete',
    },
    breaststroke_and_form: {
        label: '平泳ぎのキック・フォームを綺麗に直したい',
        description:
            '自己流になりやすい平泳ぎの足首の返しや、疲れにくい省エネフォームを実演やわかりやすい言語解説を交えて丁寧に指導します。',
        targetTag: 'form-improvement',
    },
    water_confidence_school: {
        label: '水慣れ・顔つけから学校のプール対策まで',
        description:
            '水が怖いお子様や初めての大人の方も無理強いゼロ。足がつく環境で安心感を作りながら段階的に進めます。',
        targetTag: 'water-phobia',
    },
    adult_swim_restart: {
        label: '人目を気にせず大人の泳ぎ直しを始めたい',
        description:
            '周囲のペースに合わせる必要がなく、水への恐怖心がある方でもご自身の体力と目的に合わせて着実に上達できます。',
        targetTag: 'adult',
    },
    pair_siblings: {
        label: 'ご兄弟・親子で2名同時に受講したい（2人目半額）',
        description:
            'お申し込み全体の約15%を占める人気スタイルです。お子様同士や親子で一緒に楽しく効率よく受講できます。',
        targetTag: 'private-lesson',
    },
};

/**
 * エリア特性と実データ傾向に応じたベースライン最適化プロファイルを生成する
 * （DB接続不可時や初回デプロイ直後でも、最新実データ傾向を反映したページを出力するため）
 */
export function buildBaselineAreaProfile(area: AreaSeoAuditItem): AreaLpOptimizationProfile {
    const cleanAreaName = area.areaName.split('（')[0];
    const focus = area.demandFocus || 'balanced';
    const topStationNames = area.nearestStations
        .slice(0, 3)
        .map((s) => s.stationName.split('・')[0])
        .join('・');

    // 実申込全体比率（子ども78% / 大人22% / ペア15%）をベースにエリア特性へ調整
    let kidsRatioPercent = 78;
    let adultRatioPercent = 22;
    let pairRatioPercent = 15;
    let audienceSegment: AudienceSegment = 'balanced';
    let recommendedCourseKeys: CourseKey[] = ['junior', 'kids', 'adult'];
    let topConcerns: AreaConcernInsight[] = [
        CONCERN_CATALOG.crawl_breathing,
        CONCERN_CATALOG.distance_25m_and_test,
        CONCERN_CATALOG.breaststroke_and_form,
        CONCERN_CATALOG.water_confidence_school,
    ];
    let heroLeadCopy = `${topStationNames}周辺のお近くの公営温水プールやマンション共用プール・ホテルのプール等へ専任プロコーチが出張指導。クロール・息継ぎの習得や25m完泳・進級テスト対策から、大人初心者の泳ぎ直しまで1対1で徹底サポートいたします。`;

    if (focus === 'adult_beginner') {
        kidsRatioPercent = 58;
        adultRatioPercent = 42;
        pairRatioPercent = 12;
        audienceSegment = 'adult_focus';
        recommendedCourseKeys = ['adult', 'kids', 'junior'];
        topConcerns = [
            CONCERN_CATALOG.adult_swim_restart,
            CONCERN_CATALOG.crawl_breathing,
            CONCERN_CATALOG.breaststroke_and_form,
            CONCERN_CATALOG.water_confidence_school,
        ];
        heroLeadCopy = `${topStationNames}周辺で人目を気にせず泳げる1対1の水泳個人レッスン。大人初心者の息継ぎ改善・フォーム見直しからお子様の水慣れ・進級対策まで、お近くの公営プールやマンション共用プール・ホテルのプール等へ専任コーチが出張します。`;
    } else if (focus === 'family_wangan') {
        kidsRatioPercent = 84;
        adultRatioPercent = 16;
        pairRatioPercent = 22;
        audienceSegment = 'kids_focus';
        recommendedCourseKeys = ['junior', 'kids', 'adult'];
        topConcerns = [
            CONCERN_CATALOG.distance_25m_and_test,
            CONCERN_CATALOG.crawl_breathing,
            CONCERN_CATALOG.pair_siblings,
            CONCERN_CATALOG.water_confidence_school,
        ];
        heroLeadCopy = `${topStationNames}周辺の子育てファミリーから選ばれている完全マンツーマン出張指導。お近くの公営プールやマンション共用プール・ホテルのプール等にて、25m完泳・進級対策やご兄弟・親子での2名同時受講（2人目半額）にも対応しています。`;
    } else if (focus === 'kids_progress') {
        kidsRatioPercent = 82;
        adultRatioPercent = 18;
        pairRatioPercent = 16;
        audienceSegment = 'kids_focus';
        recommendedCourseKeys = ['junior', 'kids', 'adult'];
        topConcerns = [
            CONCERN_CATALOG.crawl_breathing,
            CONCERN_CATALOG.distance_25m_and_test,
            CONCERN_CATALOG.breaststroke_and_form,
            CONCERN_CATALOG.water_confidence_school,
        ];
        heroLeadCopy = `${topStationNames}周辺のお近くの公営温水プールやマンション共用プール・ホテルのプール等へプロコーチが出張。「クロールの息継ぎが続かない」「進級テストに合格したい」といったお悩みを1対1の丁寧な指導で解決へ導きます。`;
    }

    const extraFaqs: { question: string; answer: string }[] = [
        {
            question: `${cleanAreaName}では兄弟や親子で一緒にレッスンを受けられますか？`,
            answer:
                'はい、2名同時受講（ご兄弟・親子ペア）に対応しており、お二人目の受講料は半額となります。お申し込み全体の約15%がペアでのご受講で、送迎の手間を減らしつつ楽しく上達できると好評です。',
        },
        {
            question: `${cleanAreaName}で具体的なプール施設が決まっていなくても相談できますか？`,
            answer: `はい、大丈夫です。具体的な施設名がお決まりでなくても、${topStationNames}などご希望の最寄駅をお知らせいただければ、施設の規約・マナーに配慮したうえで通いやすいお近くの公営プールや、規約上ご利用可能なマンション共用プール・ホテルのプール等をご案内・ご相談いただけます。`,
        },
    ];

    const searchIntentKeywords = Array.from(
        new Set([
            area.primaryKeyword,
            `水泳 個人レッスン ${cleanAreaName}`,
            `水泳 マンツーマン ${area.nearestStations[0]?.stationName || cleanAreaName}`,
            'クロール 息継ぎ 個人指導',
            '子ども 水泳 25m完泳',
        ])
    );

    return sanitizeProfile({
        slug: area.slug,
        updatedAt: new Date().toISOString().split('T')[0],
        dataSourceSummary: 'ご利用相談傾向・エリア特性反映済み',
        audienceSegment,
        kidsRatioPercent,
        adultRatioPercent,
        pairRatioPercent,
        topConcerns,
        featuredStations: area.nearestStations,
        heroLeadCopy,
        recommendedCourseKeys,
        searchIntentKeywords,
        extraFaqs,
    });
}

/**
 * プロファイル内の全テキストから具体的プール施設名を確実に除外する
 */
function sanitizeProfile(profile: AreaLpOptimizationProfile): AreaLpOptimizationProfile {
    const cleanText = (text: string) => sanitizeFalseVideoClaims(sanitizeConcretePoolNames(text));
    return {
        ...profile,
        dataSourceSummary: cleanText(profile.dataSourceSummary),
        heroLeadCopy: cleanText(profile.heroLeadCopy),
        topConcerns: profile.topConcerns.map((c) => ({
            ...c,
            label: cleanText(c.label),
            description: cleanText(c.description),
        })),
        featuredStations: profile.featuredStations.map((s) => ({
            stationName: cleanText(s.stationName),
            lineInfo: cleanText(s.lineInfo),
            areaNote: cleanText(s.areaNote),
            targetHint: cleanText(s.targetHint),
        })),
        searchIntentKeywords: profile.searchIntentKeywords.filter(
            (kw) => containsConcretePoolName(kw).length === 0
        ),
        extraFaqs: profile.extraFaqs.map((f) => ({
            question: cleanText(f.question),
            answer: cleanText(f.answer),
        })),
    };
}

/**
 * エリアLPの最新最適化プロファイルを取得する
 * （app_configs の area_lp_optimization_v1 を参照し、未保存時はベースラインへフォールバック）
 */
export async function getOptimizedAreaProfile(
    area: AreaSeoAuditItem
): Promise<AreaLpOptimizationProfile> {
    const baseline = buildBaselineAreaProfile(area);

    try {
        const supabase = createAdminClient();
        if (!supabase) {
            return baseline;
        }

        const { data, error } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', AREA_LP_OPTIMIZATION_CONFIG_KEY)
            .maybeSingle();

        if (error || !data?.value) {
            return baseline;
        }

        const parsed = JSON.parse(data.value) as Partial<AreaLpOptimizationPayload>;
        const storedProfile = parsed.profiles?.[area.slug];
        if (!storedProfile) {
            return baseline;
        }

        return sanitizeProfile({
            ...baseline,
            ...storedProfile,
            featuredStations:
                Array.isArray(storedProfile.featuredStations) && storedProfile.featuredStations.length > 0
                    ? storedProfile.featuredStations
                    : baseline.featuredStations,
            topConcerns:
                Array.isArray(storedProfile.topConcerns) && storedProfile.topConcerns.length > 0
                    ? storedProfile.topConcerns
                    : baseline.topConcerns,
            extraFaqs:
                Array.isArray(storedProfile.extraFaqs) && storedProfile.extraFaqs.length > 0
                    ? storedProfile.extraFaqs
                    : baseline.extraFaqs,
        });
    } catch {
        return baseline;
    }
}

/**
 * リードの文字列が該当エリアに属するかを判定するヘルパー
 */
function doesLeadMatchArea(
    leadAreaText: string,
    utmCampaign: string,
    area: AreaSeoAuditItem
): boolean {
    if (utmCampaign && utmCampaign.toLowerCase() === area.slug.toLowerCase()) {
        return true;
    }
    if (!leadAreaText) return false;
    const normalized = leadAreaText.toLowerCase();

    const areaTokens = [
        area.areaName.split('（')[0],
        ...area.nearestStations.flatMap((s) =>
            s.stationName.split('・').map((p) => p.replace(/駅$/, '').trim())
        ),
    ].filter((t) => t.length >= 2);

    return areaTokens.some((tok) => normalized.includes(tok.toLowerCase()));
}

/**
 * お悩みテキストからカテゴリスコアを集計する
 */
function countConcernsFromText(text: string, counter: Record<string, number>) {
    if (!text) return;
    if (text.includes('クロール') || text.includes('息継ぎ')) {
        counter.crawl_breathing = (counter.crawl_breathing || 0) + 1;
    }
    if (text.includes('25m') || text.includes('進級') || text.includes('テスト')) {
        counter.distance_25m_and_test = (counter.distance_25m_and_test || 0) + 1;
    }
    if (text.includes('平泳ぎ') || text.includes('フォーム') || text.includes('バタ足')) {
        counter.breaststroke_and_form = (counter.breaststroke_and_form || 0) + 1;
    }
    if (text.includes('水慣れ') || text.includes('顔つけ') || text.includes('もぐる') || text.includes('学校')) {
        counter.water_confidence_school = (counter.water_confidence_school || 0) + 1;
    }
    if (text.includes('大人') || text.includes('初心者') || text.includes('健康')) {
        counter.adult_swim_restart = (counter.adult_swim_restart || 0) + 1;
    }
}

/**
 * 継続自動最適化パイプライン:
 * 過去180日分の匿名申込集計データ（leads）・Search Console・GA4を集約して全24エリアの最適化プロファイルを再算出し、
 * app_configs（area_lp_optimization_v1）へ保存する。
 */
export async function runAreaLpOptimizationPipeline(): Promise<AreaOptimizationRunResult> {
    const nowIso = new Date().toISOString();
    const todayDate = nowIso.split('T')[0];
    let analyzedLeadsCount = 0;
    let gscConnected = false;
    let ga4Connected = false;
    let removedPoolMentionsCount = 0;

    let leadRows: Array<{
        area: string | null;
        concern: string | null;
        skill_level: string | null;
        age_group: string | null;
        birth_date: string | null;
        second_student_name: string | null;
        utm_campaign: string | null;
    }> = [];

    const supabase = createAdminClient();
    if (supabase) {
        try {
            const since = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString();
            const { data } = await supabase
                .from('leads')
                .select('area, concern, skill_level, age_group, birth_date, second_student_name, utm_campaign')
                .gte('created_at', since)
                .limit(1000);
            if (Array.isArray(data)) {
                leadRows = data;
                analyzedLeadsCount = data.length;
            }
        } catch (err) {
            console.warn('[AreaLpOptimizer] leads fetch skipped:', err);
        }
    }

    // 全体のお悩み集計（サンプル数が少ないエリアの補強ベースに使用）
    const globalConcerns: Record<string, number> = {};
    let globalKids = 0;
    let globalAdults = 0;
    let globalPairs = 0;
    const currentYear = new Date().getFullYear();

    for (const l of leadRows) {
        countConcernsFromText(`${l.concern || ''} ${l.skill_level || ''}`, globalConcerns);
        if (l.second_student_name) globalPairs++;
        if (l.birth_date) {
            const by = parseInt(String(l.birth_date).slice(0, 4), 10);
            if (by > 1920 && by <= currentYear) {
                if (currentYear - by < 18) globalKids++;
                else globalAdults++;
            }
        } else if (l.age_group && (l.age_group.includes('小') || l.age_group.includes('幼'))) {
            globalKids++;
        } else if (l.age_group && (l.age_group.includes('大人') || l.age_group.includes('代'))) {
            globalAdults++;
        }
    }

    // GSC・GA4 データの取得（接続済みの場合のみ反映・エラー時は原因を可視化）
    let gscError: string | undefined;
    let ga4Error: string | undefined;
    const [gscData, ga4Data] = await Promise.all([
        fetchSearchConsoleAnalytics().catch((err) => {
            gscError = err instanceof Error ? err.message : String(err);
            console.error('[AreaLpOptimizer] GSC fetch error:', gscError);
            return null;
        }),
        fetchGA4Analytics().catch((err) => {
            ga4Error = err instanceof Error ? err.message : String(err);
            console.error('[AreaLpOptimizer] GA4 fetch error:', ga4Error);
            return null;
        }),
    ]);
    gscConnected = Boolean(gscData && gscData.keywordPages.length > 0);
    ga4Connected = Boolean(ga4Data && ga4Data.totalSessions > 0);
    if (!gscConnected && !gscError && !gscData) {
        gscError = 'GSC認証情報またはデータ取得結果が空です（SEARCH_CONSOLE_SITE_URL / GOOGLE_SERVICE_ACCOUNT_KEY を確認）';
    }
    if (!ga4Connected && !ga4Error && !ga4Data) {
        ga4Error = 'GA4認証情報またはデータ取得結果が空です（GA4_PROPERTY_ID / GOOGLE_SERVICE_ACCOUNT_KEY を確認）';
    }

    const profiles: Record<string, AreaLpOptimizationProfile> = {};

    for (const area of AREA_SEO_AUDIT_DATA) {
        const baseline = buildBaselineAreaProfile(area);
        const matchedLeads = leadRows.filter((l) =>
            doesLeadMatchArea(l.area || '', l.utm_campaign || '', area)
        );

        let kidsCount = 0;
        let adultsCount = 0;
        let pairsCount = 0;
        const areaConcerns: Record<string, number> = {};

        for (const l of matchedLeads) {
            countConcernsFromText(`${l.concern || ''} ${l.skill_level || ''}`, areaConcerns);
            if (l.second_student_name) pairsCount++;
            if (l.birth_date) {
                const by = parseInt(String(l.birth_date).slice(0, 4), 10);
                if (by > 1920 && by <= currentYear) {
                    if (currentYear - by < 18) kidsCount++;
                    else adultsCount++;
                }
            }
        }

        // エリア内のサンプルが3件以上あればエリア固有比率を採用、それ未満は全体実績とブレンド
        const ageTotal = kidsCount + adultsCount;
        const globalAgeTotal = globalKids + globalAdults;
        const kidsRatioPercent =
            ageTotal >= 3
                ? Math.round((kidsCount / ageTotal) * 100)
                : globalAgeTotal > 0
                ? Math.round(((kidsCount + globalKids * 0.4) / (ageTotal + globalAgeTotal * 0.4)) * 100)
                : baseline.kidsRatioPercent;
        const adultRatioPercent = Math.max(0, 100 - kidsRatioPercent);
        const pairRatioPercent =
            matchedLeads.length >= 3
                ? Math.round((pairsCount / matchedLeads.length) * 100)
                : leadRows.length > 0
                ? Math.max(baseline.pairRatioPercent, Math.round((globalPairs / leadRows.length) * 100))
                : baseline.pairRatioPercent;

        const audienceSegment: AudienceSegment =
            adultRatioPercent >= 40 ? 'adult_focus' : kidsRatioPercent >= 75 ? 'kids_focus' : 'balanced';

        const recommendedCourseKeys: CourseKey[] =
            audienceSegment === 'adult_focus' ? ['adult', 'kids', 'junior'] : ['junior', 'kids', 'adult'];

        // エリア＋全体の実お悩み件数でランキング
        const mergedConcernScore = Object.entries(CONCERN_CATALOG).map(([key, insight]) => ({
            key,
            insight,
            score: (areaConcerns[key] || 0) * 3 + (globalConcerns[key] || 0),
        }));
        if (pairRatioPercent >= 18) {
            const pairRow = mergedConcernScore.find((r) => r.key === 'pair_siblings');
            if (pairRow) pairRow.score += 12;
        }
        mergedConcernScore.sort((a, b) => b.score - a.score);

        const topConcerns =
            matchedLeads.length > 0 || leadRows.length > 0
                ? mergedConcernScore.slice(0, 4).map((r) => r.insight)
                : baseline.topConcerns;

        // GSC から該当エリアLPの検索意図キーワードを取得（具体プール名を自動除外）
        const gscAreaKeywords: string[] = [];
        if (gscData?.keywordPages) {
            for (const row of gscData.keywordPages) {
                if (row.pageUrl.includes(`/personal_swim/${area.slug}`)) {
                    const hits = containsConcretePoolName(row.keyword);
                    if (hits.length > 0) {
                        removedPoolMentionsCount += hits.length;
                    } else {
                        gscAreaKeywords.push(row.keyword);
                    }
                }
            }
        }

        const mergedKeywords = Array.from(
            new Set([...gscAreaKeywords, ...baseline.searchIntentKeywords])
        ).slice(0, 8);

        const dataParts: string[] = [];
        if (analyzedLeadsCount > 0) {
            dataParts.push(`直近のお申し込み傾向(${analyzedLeadsCount}件集計)`);
        }
        if (gscConnected) {
            dataParts.push('検索トレンド');
        }
        if (ga4Connected) {
            dataParts.push('地域アクセス傾向');
        }
        const dataSourceSummary =
            dataParts.length > 0
                ? `${dataParts.join('・')}を反映（${todayDate}更新）`
                : baseline.dataSourceSummary;

        // 最終テキストにも具体プール名が残らないことを検査・サニタイズ
        const rawCandidate: AreaLpOptimizationProfile = {
            ...baseline,
            updatedAt: todayDate,
            dataSourceSummary,
            audienceSegment,
            kidsRatioPercent,
            adultRatioPercent,
            pairRatioPercent,
            topConcerns,
            recommendedCourseKeys,
            searchIntentKeywords: mergedKeywords,
        };

        const beforeJson = JSON.stringify(rawCandidate);
        const preHits = containsConcretePoolName(beforeJson);
        if (preHits.length > 0) {
            removedPoolMentionsCount += preHits.length;
        }

        profiles[area.slug] = sanitizeProfile(rawCandidate);
    }

    const payload: AreaLpOptimizationPayload = {
        version: '1.0.0',
        updatedAt: nowIso,
        analyzedLeadsCount,
        gscConnected,
        ga4Connected,
        profiles,
    };

    if (supabase) {
        const { error } = await supabase.from('app_configs').upsert(
            {
                key: AREA_LP_OPTIMIZATION_CONFIG_KEY,
                value: JSON.stringify(payload),
                description: 'エリアLP自動最適化プロファイル（CRM/GSC/GA4連携・最寄駅コンプライアンス保護）',
                updated_at: nowIso,
            },
            { onConflict: 'key' }
        );
        if (error) {
            console.warn('[AreaLpOptimizer] app_configs upsert warning:', error.message);
        }
    }

    return {
        success: true,
        updatedAreasCount: Object.keys(profiles).length,
        analyzedLeadsCount,
        gscConnected,
        ga4Connected,
        ...(gscError ? { gscError } : {}),
        ...(ga4Error ? { ga4Error } : {}),
        removedPoolMentionsCount,
        updatedAt: nowIso,
    };
}
