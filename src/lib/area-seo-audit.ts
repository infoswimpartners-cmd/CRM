/**
 * 商圏エリア別 SEO対策状況・診断モジュール
 * 東京都23区、多摩・八王子、神奈川（横浜・八景・川崎）、千葉（浦安・市川・船橋・千葉市）、埼玉、大阪まで
 * 主要商圏ごとのSEO対策度（専用LP有無、検索順位、需要、最寄駅エリア、競合状況）を診断
 * ※公開コンプライアンス遵守のため、具体的な公営プール施設名は掲載せず最寄駅ベースの表現のみを保持します。
 */

export interface AreaPublicFacility {
    name: string;
    address: string;
    poolSpecs: string; // 例: 25m温水プール / 水深1.0〜1.2m
    features: string;
}

export interface AreaNearestStation {
    stationName: string; // 例: '目黒駅'
    lineInfo: string;    // 例: 'JR山手線・東急目黒線・南北線・三田線'
    areaNote: string;    // 例: '目黒・上大崎・白金台エリア周辺のお近くの温水プールへ出張対応'
    targetHint: string;  // 例: '小学生の進級対策・大人初心者の泳ぎ直しともにご相談多数'
}

export type AreaDemandFocus = 'kids_progress' | 'adult_beginner' | 'family_wangan' | 'balanced';

export type AreaSeoStatus =
    | 'completed'           // 1位獲得・専用LPあり・高CVR
    | 'needs_lp'            // 検索需要・アクセス大だが専用LPなし（最優先ボトルネック）
    | 'in_progress'         // 専用LPあり・順位上昇中
    | 'untapped_opportunity'; // 未開拓・競合皆無のブルーオーシャン（即LP作成推奨）

export interface AreaSeoAuditItem {
    id: string;
    slug: string;
    areaKey: string;
    areaName: string;
    prefecture: 'tokyo' | 'kanagawa' | 'chiba' | 'saitama' | 'osaka' | 'hyogo';
    prefectureJa: string;
    parentRegionLabel: string; // 例: '東京都23区', '神奈川エリア', '千葉エリア', '多摩・東京市部'

    // SEO診断指標
    seoScore: number; // 100点満点
    status: AreaSeoStatus;
    statusLabel: string;

    // キーワード & 専用ページ
    primaryKeyword: string;
    currentRank: number | null; // 順位（nullは圏外/未対策）
    targetRank: number;
    dedicatedLpPath: string | null; // 専用LPのURL（nullは専用LPなし）
    hasDedicatedLp: boolean;

    // 市場・需要分析
    monthlySearchVolume: number; // 月間推定検索数
    ga4RecentSessions: number;  // 直近実測セッション
    competitorDensity: 'Low' | 'Medium' | 'High'; // 競合の強さ
    cvrPotential: number; // 1.0〜5.0
    demandFocus?: AreaDemandFocus;

    // 最寄駅エリア（公開LP・SEO用）および後方互換用サマリ
    nearestStations: AreaNearestStation[];
    majorFacilities: AreaPublicFacility[];

    // 診断インサイト & 具体アクション
    diagnosisSummary: string;
    actionAdvice: string;
    recommendedAction: {
        actionType: 'create_lp' | 'optimize_lp' | 'meo_boost' | 'maintain';
        label: string;
        suggestedSlug: string;
    };

    // 登録URL & リアルタイム実測検証拡張フィールド
    customUrl?: string | null;
    lastAuditedAt?: string | null;
    auditStatus?: 'success' | 'not_found' | 'error' | 'pending';
    detectedTitle?: string | null;
    detectedH1?: string | null;
    detectedH2List?: string[];
    hasLdJson?: boolean;
    httpStatus?: number | null;
    auditFeedback?: string[];
}

export interface AreaRegionGroup {
    groupId: string;
    groupLabel: string;
    averageScore: number;
    areas: AreaSeoAuditItem[];
}

/**
 * 公開出力を禁止する具体的な公営・商業プール施設名パターン一覧
 * （規約上・施設側の規定により公開Webページ等での名指し記載を避けるべき施設名）
 */
export const CONCRETE_POOL_NAME_PATTERNS: readonly string[] = [
    '目黒区民センター屋内プール',
    '目黒区民センター温水プール',
    '目黒区民センタープール',
    '目黒区民センター',
    '港区スポーツセンタープール',
    '港区スポーツセンター',
    '品川健康センター温水プール',
    '品川健康センタープール',
    '品川健康センター',
    '日野学園温水プール',
    '日野学園プール',
    '日野学園',
    '荏原文化センター温水プール',
    '荏原文化センター',
    '戸越体育館温水プール',
    '戸越体育館',
    '世田谷区総合運動場温水プール',
    '世田谷区総合運動場',
    '渋谷区スポーツセンター温水プール',
    '渋谷区スポーツセンタープール',
    '渋谷区スポーツセンター',
    '渋谷区ひがし健康プラザ温水プール',
    '渋谷区ひがし健康プラザ',
    '新宿コズミックスポーツセンター',
    '横浜国際プール',
    '保土ケ谷プール',
    '都筑・港北・西スポーツセンター',
    '横浜プールセンター',
    '金沢スポーツセンター温水プール',
    '金沢スポーツセンター',
    '横須賀市温水プール（すこやかん）',
    '横須賀市温水プール',
    'すこやかん',
    '川崎市とどろきアリーナプール',
    'とどろきアリーナ',
    '中原市民館・高津スポーツセンター',
    '高津スポーツセンター',
    '八王子市富士森公園温水プール',
    '富士森公園温水プール',
    '富士森公園',
    '町田市立室内プール',
    '多摩市立温水プール（アクアブルー多摩）',
    'アクアブルー多摩',
    '千葉県国際総合水泳場',
    '千葉市みつわ台温水プール',
    'みつわ台温水プール',
    '美浜区中高層スポーツ施設プール',
    '船橋市運動公園プール',
    'グラスポ（法典公園プール）',
    'グラスポ',
    '法典公園プール',
    '市川市市民プール温水館',
    '市川市市民プール',
    '塩浜市民体育館温水プール',
    '塩浜市民体育館',
    '浦安市運動公園総合体育館プール',
    '浦安市運動公園プール',
    '浦安市運動公園',
    '浦安市中央武道館プール',
    '浦安市中央武道館',
    'さいたま市下落合プール',
    '下落合プール',
    '川口市青木町公園総合運動場プール',
    '青木町公園総合運動場プール',
    '青木町公園',
    '東京アクアティクスセンター',
    '杉並区上井草スポーツセンター温水プール',
    '上井草スポーツセンター',
    '杉並区高井戸温水プール',
    '高井戸温水プール',
    '江戸川区スポーツセンター温水プール',
    '江戸川区スポーツセンター',
    '江戸川区総合体育館温水プール',
    '江戸川区総合体育館',
    '江東区深川スポーツセンター温水プール',
    '深川スポーツセンター',
    '江東区有明スポーツセンター温水プール',
    '有明スポーツセンター',
    '羽村市スイミングセンター',
    '青梅市住友金属鉱山アリーナ青梅周辺施設',
    '住友金属鉱山アリーナ青梅',
    '大阪市中央屋内プール',
    '大阪市立北スポーツセンター・都島屋内プール',
    '大阪市立北スポーツセンター',
    '都島屋内プール',
    '摂津市立温水プール',
    '高槻市立芝生総合体育館・市民プール',
    '芝生総合体育館',
    '豊中市豊島温水プール',
    '豊島温水プール',
    'マリンフード豊中スイミングスタジアム',
    '池田市五月山体育館・周辺温水プール',
    '五月山体育館',
    '吹田市立片山市民プール',
    '片山市民プール',
    '吹田市立北千里市民プール',
    '北千里市民プール',
];

/**
 * テキスト内に具体的なプール施設名が含まれていないかを検査し、一致した施設名一覧を返す
 */
export function containsConcretePoolName(text: string): string[] {
    if (!text) return [];
    const found = new Set<string>();
    for (const pattern of CONCRETE_POOL_NAME_PATTERNS) {
        if (text.includes(pattern)) {
            found.add(pattern);
        }
    }
    return Array.from(found);
}

/**
 * テキスト内の具体的なプール施設名を安全な表現（「お近くの公営プール等」）へ置換して除去する
 */
export function sanitizeConcretePoolNames(text: string): string {
    if (!text) return text;
    let sanitized = text;
    // 長い語句から優先して置換する（部分一致による残りカス防止）
    const sorted = [...CONCRETE_POOL_NAME_PATTERNS].sort((a, b) => b.length - a.length);
    for (const pattern of sorted) {
        if (sanitized.includes(pattern)) {
            sanitized = sanitized.split(pattern).join('お近くの公営温水プール');
        }
    }
    return sanitized;
}

/**
 * 事実と異なる「動画カルテ・標準動画撮影送付」の訴求パターンを検出する
 */
export const FALSE_VIDEO_CLAIM_PATTERNS: readonly RegExp[] = [
    /動画カルテ/g,
    /アドバイス動画/g,
    /スマホ水中動画/g,
    /水中動画撮影/g,
    /水中動画分析/g,
    /動画撮影＆成長カルテ/g,
    /動画付き成長カルテ/g,
    /動画付き復習カルテ/g,
    /動画フィードバック/g,
    /指導カルテ/g,
];

export function containsFalseVideoClaims(text: string): string[] {
    if (!text) return [];
    const found = new Set<string>();
    for (const regex of FALSE_VIDEO_CLAIM_PATTERNS) {
        const cloned = new RegExp(regex.source, regex.flags);
        const matches = text.match(cloned);
        if (matches) {
            for (const m of matches) {
                found.add(m);
            }
        }
    }
    return Array.from(found);
}

/**
 * 事実と異なる動画カルテ・毎回の無料動画送付表現を正確な指導方針表現へサニタイズする
 * （通常の公営プールは撮影不可のため動画カルテは存在せず、撮影可能なプールをオプション利用した場合のみ動画対応可）
 */
export function sanitizeFalseVideoClaims(text: string): string {
    if (!text) return text;
    let out = text;
    const replacements: Array<[RegExp, string]> = [
        [/毎レッスン(?:の)?(?:水中[＆・]陸上|スマホ|水中)?「?動画カルテ」?(?:を)?(?:無料送付|送付|付き)?/g, '専任コーチによる個別フォーム解説（撮影可能プールのオプション利用時のみ動画対応可）'],
        [/毎回(?:の)?(?:水中[＆・]陸上|スマホ|水中)?「?動画カルテ」?(?:を)?(?:無料送付|送付|付き)?/g, '毎回の丁寧な個別フォーム解説'],
        [/水中[＆・]陸上からの(?:スマホ撮影動画によるフォーム分析カルテ|動画撮影＆成長カルテ)/g, '専任コーチの1対1によるフォーム分析・わかりやすい言語解説'],
        [/スマホや水中カメラで撮影した自身の泳ぎを客観視し、?/g, '専任コーチがその場でフォームの癖をわかりやすく言語化し、'],
        [/個別指導なら動画でその場で客観視し、/g, '個別指導なら専任コーチがすぐそばで客観的にフォームを確認し、'],
        [/動画でその場で客観視し、?/g, '専任コーチがすぐそばでフォームを客観的に確認し、'],
        [/【統合ドリル】動画フィードバックを活用したフォーム連動/g, '【統合ドリル】言語化フィードバックを活用したフォーム連動'],
        [/水中でスマートフォン動画を撮影してフォームの癖をその場でチェック。?/g, '専任コーチがすぐそばで泳ぎを確認し、フォームの癖をその場でわかりやすく言語化して解説。'],
        [/毎レッスン後にコーチから親御様へ動画付きの成長カルテをお送りし、改善ポイントをご報告します。/g, 'レッスン後には、良かった点やご家庭で意識できる改善ポイントを親御様へ丁寧にご報告します（※撮影可能なプールをオプションでご利用いただいた場合のみ動画での共有にも対応可）。'],
        [/(?:スマホ)?水中動画カルテ/g, '生体力学に基づく個別フォーム解説'],
        [/動画付きの?(?:成長|復習)カルテ/g, '丁寧なレッスン後フィードバック'],
        [/動画カルテ(?:DX|送付|共有|提供|付き|訴求)?/g, '専任コーチの個別フォーム解説'],
        [/アドバイス動画/g, '個別アドバイス（撮影可能なプールをオプション利用された場合の動画データを含む）'],
        [/指導カルテ/g, '指導記録'],
        [/動画撮影＆成長カルテ/g, '専任コーチによる個別フォーム解説'],
        [/動画フィードバック/g, '丁寧な言語フィードバック'],
        [/水中動画撮影/g, 'プロコーチによる客観的なフォーム確認'],
        [/水中動画分析/g, '生体力学に基づくフォーム分析'],
        [/スマホ水中動画/g, '1対1のフォーム確認'],
    ];
    for (const [pattern, replacement] of replacements) {
        out = out.replace(pattern, replacement);
    }
    return out;
}

/**
 * 全商圏エリアのSEO対策状況 実測＆最寄駅マッピングデータ
 */
export const AREA_SEO_AUDIT_DATA: AreaSeoAuditItem[] = [
    // --- 1. 東京都23区 ---
    {
        id: 'area_tokyo_meguro',
        slug: 'meguro',
        areaKey: 'meguro',
        areaName: '目黒区（目黒・中目黒・学芸大学・自由が丘）',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '東京都23区（都心・城南）',
        seoScore: 93,
        status: 'completed',
        statusLabel: '対策完了（1〜2位維持）',
        primaryKeyword: 'スイミング マンツーマン 目黒',
        currentRank: 2,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/meguro',
        hasDedicatedLp: true,
        monthlySearchVolume: 880,
        ga4RecentSessions: 32,
        competitorDensity: 'High',
        cvrPotential: 4.9,
        demandFocus: 'balanced',
        nearestStations: [
            {
                stationName: '目黒駅・不動前駅',
                lineInfo: 'JR山手線・東急目黒線・東京メトロ南北線・都営三田線',
                areaNote: '目黒・下目黒・上大崎周辺のお近くの公営温水プールやマンション共用プール・ホテルプールへ出張対応',
                targetHint: '大人初心者の泳ぎ直しから小学生のクロール25m完泳までご相談多数',
            },
            {
                stationName: '中目黒駅・祐天寺駅・学芸大学駅',
                lineInfo: '東急東横線・東京メトロ日比谷線',
                areaNote: '中目黒・駒沢通り沿い周辺のお近くの温水プールやご指定施設へ出張対応',
                targetHint: '放課後キッズの進級対策や平日日中の大人マンツーマンに選ばれるエリア',
            },
            {
                stationName: '自由が丘駅・都立大学駅・洗足駅',
                lineInfo: '東急東横線・東急大井町線・東急目黒線',
                areaNote: '八雲・碑文谷・自由が丘エリア周辺のお近くの公営温水プールをご案内',
                targetHint: 'ご兄弟ペア受講（2人目半額）や水慣れ・顔つけ克服のご相談が豊富',
            },
        ],
        majorFacilities: [
            { name: '目黒駅・不動前駅周辺エリア', address: '目黒区下目黒・上大崎周辺', poolSpecs: '25m温水プール等', features: '個人指導のご相談実績が豊富な都心エリア' },
            { name: '中目黒駅・学芸大学駅周辺エリア', address: '目黒区中目黒・中央町周辺', poolSpecs: '25m温水プール等', features: '東横線沿線から通いやすい好立地' },
            { name: '自由が丘駅・都立大学駅周辺エリア', address: '目黒区八雲・自由が丘周辺', poolSpecs: '25m温水プール等', features: 'お子様・初心者も安心して取り組める環境' },
        ],
        diagnosisSummary: '目黒区特化LP（/personal_swim/meguro）が稼働中。目黒駅・中目黒駅・学芸大学駅・自由が丘駅周辺の需要を捉え検索2位を維持し1位を狙う。',
        actionAdvice: '目黒区内の各最寄駅周辺への出張実績を前面に押し出し、大人初心者と進級対策キッズの両軸で体験導線を強化。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '目黒区LPを1位へ最適化',
            suggestedSlug: '/personal_swim/meguro',
        },
    },
    {
        id: 'area_tokyo_minato',
        slug: 'minato',
        areaKey: 'minato',
        areaName: '港区（田町・白金高輪・麻布十番・赤坂）',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '東京都23区（都心・城南）',
        seoScore: 93,
        status: 'completed',
        statusLabel: '対策完了（専用LP稼働中・高適合）',
        primaryKeyword: '水泳 個人レッスン 港区',
        currentRank: null,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/minato',
        hasDedicatedLp: true,
        monthlySearchVolume: 720,
        ga4RecentSessions: 24,
        competitorDensity: 'High',
        cvrPotential: 5.0,
        demandFocus: 'balanced',
        nearestStations: [
            {
                stationName: '田町駅・浜松町駅',
                lineInfo: 'JR山手線・京浜東北線・都営浅草線・三田線',
                areaNote: '芝浦・港南・三田エリアのお近くの公営温水プールやマンション共用プール・ホテルプールへ出張対応',
                targetHint: '平日午前の大人マンツーマンや湾岸タワマンのお子様レッスンに人気',
            },
            {
                stationName: '白金高輪駅・品川駅（高輪口）',
                lineInfo: '東京メトロ南北線・都営三田線・JR各線',
                areaNote: '高輪・白金・三田周辺のお近くの温水プールやご自宅マンション共用プールへ出張対応',
                targetHint: '幼児・小学生の水慣れから進級対策・大人初心者までご相談多数',
            },
            {
                stationName: '麻布十番駅・六本木駅・赤坂駅',
                lineInfo: '東京メトロ南北線・日比谷線・千代田線・都営大江戸線',
                areaNote: '麻布・青山・赤坂エリアのホテルプールやご指定施設・近隣温水プールで落ち着いた1対1指導',
                targetHint: '人目を気にせず受けたい大人初心者・親子レッスンに選ばれるエリア',
            },
        ],
        majorFacilities: [
            { name: '田町駅・芝浦・港南周辺エリア', address: '港区芝浦・港南周辺', poolSpecs: '25m温水プール・マンション共用施設等', features: 'ベイエリア・タワマン居住世帯からのご依頼多数' },
            { name: '白金高輪駅・高輪周辺エリア', address: '港区白金・高輪周辺', poolSpecs: '25m温水プール等', features: 'お子様の進級対策・水慣れに好アクセス' },
            { name: '麻布十番駅・赤坂・六本木周辺エリア', address: '港区麻布・赤坂周辺', poolSpecs: '温水プール・ホテルプール等', features: '大人の泳ぎ直し・初心者指導にも最適' },
        ],
        diagnosisSummary: '港区専用LP（/personal_swim/minato）が新設稼働中。田町・白金高輪・麻布十番・赤坂周辺の公営プール・マンション・ホテル出張に対応。',
        actionAdvice: '港区特有のタワマン共用プール・ホテルプール出張ニーズと最寄駅周辺公営プールの両軸で検索1位を獲得。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '港区LPを最適化',
            suggestedSlug: '/personal_swim/minato',
        },
    },
    {
        id: 'area_tokyo_chuo',
        slug: 'chuo',
        areaKey: 'chuo',
        areaName: '中央区（勝どき・晴海・月島・日本橋）',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '東京都23区（湾岸・都心）',
        seoScore: 92,
        status: 'completed',
        statusLabel: '対策完了（専用LP稼働中・高適合）',
        primaryKeyword: '水泳 個人レッスン 中央区 勝どき',
        currentRank: null,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/chuo',
        hasDedicatedLp: true,
        monthlySearchVolume: 680,
        ga4RecentSessions: 9,
        competitorDensity: 'Medium',
        cvrPotential: 5.0,
        demandFocus: 'family_wangan',
        nearestStations: [
            {
                stationName: '勝どき駅・月島駅・晴海エリア',
                lineInfo: '都営大江戸線・東京メトロ有楽町線・東京BRT',
                areaNote: '勝どき・晴海・月島周辺のマンション共用プールや近隣の屋内温水プールへ出張対応',
                targetHint: '小学生の25m完泳・進級テスト対策やご兄弟・お友達ペア受講が好評のエリア',
            },
            {
                stationName: '日本橋駅・水天宮前駅・人形町駅',
                lineInfo: '東京メトロ銀座線・東西線・半蔵門線・日比谷線・都営浅草線',
                areaNote: '日本橋・人形町・浜町周辺のお近くの公営温水プールやご指定施設へ出張対応',
                targetHint: '放課後のキッズ指導から大人の初心者・泳ぎ直しまで幅広く対応',
            },
            {
                stationName: '銀座駅・築地駅・八丁堀駅・茅場町駅',
                lineInfo: '東京メトロ日比谷線・丸ノ内線・JR京葉線',
                areaNote: '銀座・築地・八丁堀周辺のホテルプールや近隣温水プールで周囲を気にせず1対1指導',
                targetHint: '忙しい大人の平日午前・夜間の泳ぎ直しや短期集中レッスンに人気',
            },
        ],
        majorFacilities: [
            { name: '勝どき駅・晴海・月島駅周辺エリア', address: '中央区勝どき・晴海・月島周辺', poolSpecs: '25m温水プール・マンション共用施設等', features: '湾岸ファミリー層・25m完泳＆兄弟ペア指導が人気' },
            { name: '日本橋駅・水天宮前駅・人形町駅周辺エリア', address: '中央区日本橋・人形町周辺', poolSpecs: '25m温水プール等', features: '都心アクセス良好・小学生の進級対策に最適' },
            { name: '銀座駅・築地駅・八丁堀駅周辺エリア', address: '中央区銀座・築地・八丁堀周辺', poolSpecs: '温水プール・ホテルプール等', features: '大人の泳ぎ直し・初心者指導にも好評' },
        ],
        diagnosisSummary: '中央区専用LP（/personal_swim/chuo）が稼働中。勝どき・晴海・月島・日本橋・銀座周辺のマンション共用プール・ホテルプール・近隣温水プール出張に対応。',
        actionAdvice: '勝どき・晴海・月島の湾岸タワマン層と日本橋・銀座の大人需要を両軸で獲得し、25m完泳・ペア受講・英語水泳へ接続。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '中央区LPを最適化',
            suggestedSlug: '/personal_swim/chuo',
        },
    },
    {
        id: 'area_tokyo_shinagawa',
        slug: 'shinagawa',
        areaKey: 'shinagawa',
        areaName: '品川エリア（大崎・大井町・五反田・武蔵小山）',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '東京都23区（城南・タワマン密集）',
        seoScore: 95,
        status: 'completed',
        statusLabel: '対策完了（専用LP稼働中・高適合）',
        primaryKeyword: '水泳 個人レッスン 品川',
        currentRank: 5,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/shinagawa',
        hasDedicatedLp: true,
        monthlySearchVolume: 740,
        ga4RecentSessions: 18,
        competitorDensity: 'Medium',
        cvrPotential: 4.9,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '大崎駅・五反田駅',
                lineInfo: 'JR山手線・湘南新宿ライン・りんかい線・東急池上線',
                areaNote: '大崎・東五反田周辺のお近くの公営プールやマンション共用施設等へ出張対応',
                targetHint: '小学生の進級テスト対策・クロール息継ぎのご相談が多いエリア',
            },
            {
                stationName: '新馬場駅・大井町駅',
                lineInfo: '京急本線・JR京浜東北線・東急大井町線',
                areaNote: '北品川・大井町エリア周辺から通いやすい温水プールをご提案',
                targetHint: '水が苦手なお子様の顔つけから25m完泳まで段階的にサポート',
            },
            {
                stationName: '武蔵小山駅・戸越駅',
                lineInfo: '東急目黒線・東急池上線・都営浅草線',
                areaNote: '武蔵小山・荏原中延・戸越銀座周辺のご指定プールへ出張可能',
                targetHint: 'ご兄弟2名での同時受講（2人目半額）も好評の住宅エリア',
            },
        ],
        majorFacilities: [
            { name: '大崎駅・五反田駅周辺エリア', address: '品川区大崎・五反田周辺', poolSpecs: '25m温水プール等', features: 'ファミリー層からのご依頼多数' },
            { name: '新馬場駅・大井町駅周辺エリア', address: '品川区北品川・大井町周辺', poolSpecs: '25m温水プール等', features: 'アクセス良好・初心者安心環境' },
            { name: '武蔵小山駅・戸越駅周辺エリア', address: '品川区中延・戸越周辺', poolSpecs: '25m温水プール等', features: '放課後や土日のキッズ指導に最適' },
        ],
        diagnosisSummary: '品川専用LP（/personal_swim/shinagawa）が稼働。大崎・五反田・大井町・武蔵小山の主要駅周辺を網羅し高CVR体制を確立。',
        actionAdvice: '品川エリア各駅からの出張実績とLINE・Web予約フォームのスムーズな導線で地域検索1位を狙撃。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '品川専用LPを最適化',
            suggestedSlug: '/personal_swim/shinagawa',
        },
    },
    {
        id: 'area_tokyo_setagaya_shibuya',
        slug: 'setagaya',
        areaKey: 'setagaya',
        areaName: '世田谷区（二子玉川・三軒茶屋・祖師ヶ谷大蔵）',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '東京都23区（城西エリア）',
        seoScore: 94,
        status: 'completed',
        statusLabel: '対策完了（専用LP稼働中・高適合）',
        primaryKeyword: '水泳 個人レッスン 世田谷',
        currentRank: 8,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/setagaya',
        hasDedicatedLp: true,
        monthlySearchVolume: 1400,
        ga4RecentSessions: 89,
        competitorDensity: 'High',
        cvrPotential: 4.8,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '二子玉川駅・等々力駅・用賀駅',
                lineInfo: '東急田園都市線・東急大井町線',
                areaNote: '玉川・等々力・瀬田エリア周辺のお近くの公営温水プールやマンション共用プールへ出張対応',
                targetHint: '東急沿線の小学生・大人初心者双方からのお問い合わせが多数',
            },
            {
                stationName: '三軒茶屋駅・駒沢大学駅・桜新町駅',
                lineInfo: '東急田園都市線・東急世田谷線',
                areaNote: '三軒茶屋・駒沢・弦巻エリアのお近くの温水プールやご指定施設へ出張対応',
                targetHint: '集団スクールの進級対策やご兄弟・親子同時受講が人気のエリア',
            },
            {
                stationName: '祖師ヶ谷大蔵駅・千歳船橋駅・成城学園前駅',
                lineInfo: '小田急小田原線・京王線周辺',
                areaNote: '砧・祖師谷・上北沢エリア周辺から通いやすい近隣温水プールをご案内',
                targetHint: '学校のプール授業対策や4泳法フォーム改善のニーズが高いエリア',
            },
        ],
        majorFacilities: [
            { name: '二子玉川駅・等々力駅・用賀駅周辺', address: '世田谷区玉川・等々力・用賀周辺', poolSpecs: '25m/50m温水プール等', features: '東急沿線ファミリー層のご利用多数' },
            { name: '三軒茶屋駅・駒沢大学駅周辺', address: '世田谷区駒沢・三軒茶屋周辺', poolSpecs: '25m温水プール等', features: 'キッズ進級と大人初心者の両立' },
            { name: '祖師ヶ谷大蔵駅・千歳船橋駅周辺', address: '世田谷区砧・祖師谷周辺', poolSpecs: '屋内温水プール等', features: '小田急・京王沿線から通いやすい拠点' },
        ],
        diagnosisSummary: '世田谷区特化LP（/personal_swim/setagaya）が稼働中。二子玉川・等々力・三軒茶屋・祖師ヶ谷大蔵等の最寄駅ニーズに対応。',
        actionAdvice: '世田谷区内の沿線最寄駅別の即応導線を強化し、体験予約の成約率を最大化。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '世田谷区専用LPを最適化',
            suggestedSlug: '/personal_swim/setagaya',
        },
    },

    // --- 2. 神奈川エリア（横浜、八景など） ---
    {
        id: 'area_kanagawa_yokohama',
        slug: 'yokohama',
        areaKey: 'yokohama',
        areaName: '横浜エリア（都筑・港北・西区・青葉）',
        prefecture: 'kanagawa',
        prefectureJa: '神奈川県',
        parentRegionLabel: '神奈川エリア',
        seoScore: 96,
        status: 'completed',
        statusLabel: '対策完了（専用LP稼働中・高適合）',
        primaryKeyword: '水泳 マンツーマン 横浜',
        currentRank: 2,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/yokohama',
        hasDedicatedLp: true,
        monthlySearchVolume: 1200,
        ga4RecentSessions: 45,
        competitorDensity: 'Medium',
        cvrPotential: 5.0,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '横浜駅・桜木町駅・保土ケ谷駅',
                lineInfo: 'JR各線・東急東横線・相鉄線・横浜市営地下鉄',
                areaNote: '西区・中区・保土ケ谷区周辺のお近くの公営温水プールへ出張対応',
                targetHint: '大人の泳ぎ直しからジュニアの水慣れ・クロール習得まで対応',
            },
            {
                stationName: 'センター北駅・北山田駅・新横浜駅',
                lineInfo: '横浜市営地下鉄ブルーライン・グリーンライン・JR横浜線',
                areaNote: '都筑区・港北区エリア周辺のご指定温水プールへ出張指導',
                targetHint: '子育て世帯の進級テスト対策・25m完泳コースご相談多数',
            },
            {
                stationName: 'あざみ野駅・たまプラーザ駅・青葉台駅',
                lineInfo: '東急田園都市線・横浜市営地下鉄ブルーライン',
                areaNote: '青葉区周辺からアクセスしやすい近隣温水プールをご案内',
                targetHint: 'ご兄弟同時レッスンや短期集中フォーム矯正の人気エリア',
            },
        ],
        majorFacilities: [
            { name: '北山田駅・センター北駅周辺エリア', address: '横浜市都筑区・港北区周辺', poolSpecs: '25m/50m温水プール等', features: '港北ニュータウン周辺の人気エリア' },
            { name: '横浜駅・保土ケ谷駅周辺エリア', address: '横浜市西区・保土ケ谷区周辺', poolSpecs: '25m温水プール等', features: '初心者向け・落ち着いた練習環境' },
            { name: 'あざみ野駅・青葉台駅周辺エリア', address: '横浜市青葉区周辺', poolSpecs: '各25m温水プール等', features: '田園都市線沿線の送迎しやすい周辺施設' },
        ],
        diagnosisSummary: '「水泳 マンツーマン 横浜」向け専用LP（/personal_swim/yokohama）が稼働。横浜駅・北山田駅・あざみ野駅等の主要駅導線で高CVRを維持。',
        actionAdvice: '都筑・港北・西区・青葉区の各駅周辺での出張実績を活かし、体験予約への転換率をさらに高める。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '横浜専用LPを最適化',
            suggestedSlug: '/personal_swim/yokohama',
        },
    },
    {
        id: 'area_kanagawa_hakkei',
        slug: 'hakkei',
        areaKey: 'hakkei_kanazawa',
        areaName: '八景・金沢・磯子・横須賀エリア',
        prefecture: 'kanagawa',
        prefectureJa: '神奈川県',
        parentRegionLabel: '神奈川エリア（南部・ベイサイド）',
        seoScore: 88,
        status: 'in_progress',
        statusLabel: '対策完了（専用LP稼働中）',
        primaryKeyword: '水泳 個人レッスン 金沢八景 横浜',
        currentRank: 1,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/hakkei',
        hasDedicatedLp: true,
        monthlySearchVolume: 350,
        ga4RecentSessions: 8,
        competitorDensity: 'Low',
        cvrPotential: 4.8,
        demandFocus: 'balanced',
        nearestStations: [
            {
                stationName: '金沢八景駅・金沢文庫駅',
                lineInfo: '京急本線・逗子線・シーサイドライン',
                areaNote: '金沢区・泥亀周辺のお近くの公営温水プールへ出張対応',
                targetHint: 'お子様の進級対策や大人の基礎泳力アップが中心',
            },
            {
                stationName: '磯子駅・新杉田駅・本牧周辺',
                lineInfo: 'JR根岸線・シーサイドライン',
                areaNote: '磯子区・中区南部周辺のご指定施設へ出張可能',
                targetHint: '水慣れ〜4泳法までマンツーマンで無理なく習得',
            },
            {
                stationName: '横須賀中央駅・逸見駅',
                lineInfo: '京急本線・JR横須賀線',
                areaNote: '横須賀市周辺のお近くの屋内温水プールをご案内',
                targetHint: 'シニア・大人の方の健康維持や息継ぎ練習のご相談も増加中',
            },
        ],
        majorFacilities: [
            { name: '金沢八景駅・金沢文庫駅周辺エリア', address: '横浜市金沢区周辺', poolSpecs: '25m温水プール等', features: '京急沿線から通いやすい出張エリア' },
            { name: '磯子駅・新杉田駅周辺エリア', address: '横浜市磯子区・中区周辺', poolSpecs: '屋内温水プール等', features: '横浜南部エリアの拠点周辺' },
            { name: '逸見駅・横須賀中央駅周辺エリア', address: '横須賀市周辺', poolSpecs: '25m温水プール等', features: 'シニア・大人の健康志向レッスンに対応' },
        ],
        diagnosisSummary: '競合が少ない八景・金沢・横須賀エリア専用LP（/personal_swim/hakkei）が稼働。京急沿線の出張マンツーマン指導として安定首位。',
        actionAdvice: '金沢八景・磯子・横須賀の各駅周辺の利便性をアピールし、安定した集客基盤を維持。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '八景専用LPを最適化',
            suggestedSlug: '/personal_swim/hakkei',
        },
    },
    {
        id: 'area_kanagawa_kawasaki',
        slug: 'kawasaki',
        areaKey: 'kawasaki_kosugi',
        areaName: '川崎・武蔵小杉・中原区',
        prefecture: 'kanagawa',
        prefectureJa: '神奈川県',
        parentRegionLabel: '神奈川エリア（多摩川沿い）',
        seoScore: 90,
        status: 'in_progress',
        statusLabel: '対策完了（専用LP稼働中）',
        primaryKeyword: '水泳 個人レッスン 武蔵小杉 川崎',
        currentRank: 3,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/kawasaki',
        hasDedicatedLp: true,
        monthlySearchVolume: 790,
        ga4RecentSessions: 14,
        competitorDensity: 'Medium',
        cvrPotential: 4.9,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '武蔵小杉駅・武蔵中原駅',
                lineInfo: '東急東横線・目黒線・JR南武線・横須賀線',
                areaNote: '中原区・等々力周辺のお近くの公営温水プールへ出張対応',
                targetHint: '子育てファミリー層からの進級テスト合格・25m完泳対策が人気',
            },
            {
                stationName: '久地駅・溝の口駅・高津駅',
                lineInfo: 'JR南武線・東急田園都市線・大井町線',
                areaNote: '高津区・多摩区エリア周辺の温水プール等をご案内',
                targetHint: '学校授業前の短期集中やクロール・平泳ぎフォーム矯正のご相談多数',
            },
            {
                stationName: '川崎駅・京急川崎駅',
                lineInfo: 'JR東海道線・京浜東北線・京急線',
                areaNote: '川崎区・幸区周辺の通いやすい公営プールへ出張指導',
                targetHint: '大人の方の平日朝・夕方マンツーマン指導にも対応',
            },
        ],
        majorFacilities: [
            { name: '武蔵小杉駅・武蔵中原駅周辺エリア', address: '川崎市中原区周辺', poolSpecs: '25m温水プール等', features: 'ファミリー層のご相談が集中する人気エリア' },
            { name: '久地駅・溝の口駅・高津駅周辺エリア', address: '川崎市高津区周辺', poolSpecs: '25m温水プール等', features: '南武線・田園都市線からアクセス良好' },
            { name: '川崎駅周辺エリア', address: '川崎市川崎区・幸区周辺', poolSpecs: '25m温水プール等', features: '仕事帰りや週末の個人指導に便利' },
        ],
        diagnosisSummary: '武蔵小杉・久地・川崎周辺の子育てファミリー・成人向け専用LP（/personal_swim/kawasaki）が稼働。進級テスト対策需要を捕捉。',
        actionAdvice: '武蔵小杉・溝の口・久地など沿線駅ごとの通いやすさを訴求し、地域検索1位を奪取。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '川崎専用LPを最適化',
            suggestedSlug: '/personal_swim/kawasaki',
        },
    },

    // --- 3. 多摩・東京市部（八王子など） ---
    {
        id: 'area_tokyo_hachioji',
        slug: 'hachioji',
        areaKey: 'hachioji_machida',
        areaName: '八王子・町田・多摩エリア',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '多摩・東京市部',
        seoScore: 88,
        status: 'in_progress',
        statusLabel: '対策完了（専用LP稼働中）',
        primaryKeyword: '水泳 個人レッスン 八王子',
        currentRank: 2,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/hachioji',
        hasDedicatedLp: true,
        monthlySearchVolume: 650,
        ga4RecentSessions: 11,
        competitorDensity: 'Low',
        cvrPotential: 4.7,
        demandFocus: 'balanced',
        nearestStations: [
            {
                stationName: '八王子駅・西八王子駅',
                lineInfo: 'JR中央線・横浜線・八高線',
                areaNote: '八王子市台町・中心部周辺のお近くの公営温水プール等へ出張対応',
                targetHint: '水深調整のあるプール環境等を活かした水慣れ・基礎指導にも対応',
            },
            {
                stationName: '町田駅・多摩センター駅',
                lineInfo: '小田急線・JR横浜線・京王相模原線',
                areaNote: '町田市・多摩市周辺の温水プール施設へ出張可能',
                targetHint: '水が怖いお子様の克服から大人のクロール完泳まで幅広く対応',
            },
        ],
        majorFacilities: [
            { name: '西八王子駅・八王子駅周辺エリア', address: '八王子市中心部周辺', poolSpecs: '25m温水プール等', features: '水慣れ〜25m完泳まで多摩西部の主要対応圏' },
            { name: '町田駅・多摩センター駅周辺エリア', address: '町田市・多摩市周辺', poolSpecs: '25m/50m温水プール等', features: '初心者向けレーンを備えた近隣施設をご案内' },
        ],
        diagnosisSummary: '多摩最大商圏の八王子・町田・多摩エリア専用LP（/personal_swim/hachioji）が稼働。最寄駅案内でキャンセル待ち多発の大手からの転換を促進。',
        actionAdvice: '八王子・町田・多摩センター駅周辺での出張実績をアピールし、多摩地区の独占シェアを獲得。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '八王子専用LPを最適化',
            suggestedSlug: '/personal_swim/hachioji',
        },
    },

    // --- 4. 千葉エリア（浦安、市川、船橋、千葉市） ---
    {
        id: 'area_chiba_city',
        slug: 'chiba',
        areaKey: 'chiba_city',
        areaName: '千葉市エリア（美浜・中央・稲毛）',
        prefecture: 'chiba',
        prefectureJa: '千葉県',
        parentRegionLabel: '千葉エリア',
        seoScore: 92,
        status: 'completed',
        statusLabel: '対策完了（1位狙撃・専用LP稼働）',
        primaryKeyword: '水泳個人レッスン 千葉',
        currentRank: 4,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/chiba',
        hasDedicatedLp: true,
        monthlySearchVolume: 920,
        ga4RecentSessions: 26,
        competitorDensity: 'Medium',
        cvrPotential: 4.9,
        demandFocus: 'balanced',
        nearestStations: [
            {
                stationName: '新習志野駅・海浜幕張駅・検見川浜駅',
                lineInfo: 'JR京葉線',
                areaNote: '習志野市・美浜区ベイエリア周辺のお近くの公営温水プールへ出張対応',
                targetHint: '習志野・美浜ファミリーからの25m完泳・進級相談が急増中',
            },
            {
                stationName: '千葉駅・稲毛駅・みつわ台駅',
                lineInfo: 'JR総武線・千葉都市モノレール',
                areaNote: '中央区・稲毛区・若葉区周辺の温水プールへ柔軟に出張指導',
                targetHint: '小学生のクロール習得から大人初心者の健康水泳まで幅広く対応',
            },
        ],
        majorFacilities: [
            { name: '新習志野駅・海浜幕張駅周辺エリア', address: '習志野市・千葉市美浜区周辺', poolSpecs: '25m/50m温水プール等', features: '京葉線沿線ファミリーのご利用多数' },
            { name: '千葉駅・みつわ台駅・稲毛駅周辺', address: '千葉市中央区・若葉区・稲毛区周辺', poolSpecs: '25m温水プール等', features: '住宅街から通いやすい近隣施設をご案内' },
        ],
        diagnosisSummary: '専用LP（/personal_swim/chiba）が稼働し高適合。新習志野・千葉・稲毛等の最寄駅訴求により検索4位から1位を狙う。',
        actionAdvice: '千葉市・習志野エリアの最寄駅周辺での柔軟な出張対応を明記し、体験予約フォームへの遷移率を最大化。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '千葉LPを1位へ最適化',
            suggestedSlug: '/personal_swim/chiba',
        },
    },
    {
        id: 'area_chiba_funabashi',
        slug: 'funabashi',
        areaKey: 'funabashi',
        areaName: '船橋市エリア',
        prefecture: 'chiba',
        prefectureJa: '千葉県',
        parentRegionLabel: '千葉エリア',
        seoScore: 92,
        status: 'completed',
        statusLabel: '対策完了（専用LP稼働中・高適合）',
        primaryKeyword: '水泳 個人レッスン 船橋',
        currentRank: 3,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/funabashi',
        hasDedicatedLp: true,
        monthlySearchVolume: 710,
        ga4RecentSessions: 23,
        competitorDensity: 'Medium',
        cvrPotential: 4.8,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '船橋駅・西船橋駅・船橋法典駅',
                lineInfo: 'JR総武線・武蔵野線・東武アーバンパークライン・京成本線',
                areaNote: '船橋市中心部・夏見・藤原エリア周辺のお近くの温水プール等へ出張対応',
                targetHint: '小学生のクロール・平泳ぎ進級対策やテスト前短期指導が人気',
            },
            {
                stationName: '船橋日大前駅・北習志野駅',
                lineInfo: '東葉高速線・新京成線',
                areaNote: '坪井・習志野台周辺から通いやすい近隣温水プールをご案内',
                targetHint: '実際の申込実績も多い船橋北東部の主要対応駅',
            },
        ],
        majorFacilities: [
            { name: '船橋駅・西船橋駅周辺エリア', address: '船橋市夏見・西船周辺', poolSpecs: '25m温水プール等', features: '複数路線からアクセスしやすい主要エリア' },
            { name: '船橋法典駅・船橋日大前駅周辺', address: '船橋市藤原・坪井周辺', poolSpecs: '25m温水プール等', features: '実申込実績のある住宅地周辺エリア' },
        ],
        diagnosisSummary: '船橋市専用LP（/personal_swim/funabashi）が稼働。船橋駅・船橋日大前駅等の実申込傾向を反映し高成約率を維持。',
        actionAdvice: '船橋市内・沿線駅からのアクセス利便性を訴求し、地域検索1位を確実に獲得。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '船橋専用LPを最適化',
            suggestedSlug: '/personal_swim/funabashi',
        },
    },
    {
        id: 'area_chiba_ichikawa',
        slug: 'ichikawa',
        areaKey: 'ichikawa',
        areaName: '市川市エリア（本八幡・行徳）',
        prefecture: 'chiba',
        prefectureJa: '千葉県',
        parentRegionLabel: '千葉エリア',
        seoScore: 90,
        status: 'completed',
        statusLabel: '対策完了（専用LP稼働中）',
        primaryKeyword: '水泳 マンツーマン 市川市',
        currentRank: 4,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/ichikawa',
        hasDedicatedLp: true,
        monthlySearchVolume: 580,
        ga4RecentSessions: 9,
        competitorDensity: 'Low',
        cvrPotential: 4.7,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '本八幡駅・下総中山駅・市川駅',
                lineInfo: 'JR総武線・都営新宿線・京成本線',
                areaNote: '市川市北部・北方エリア周辺のお近くの公営温水プールへ出張対応',
                targetHint: '進級テストで伸び悩む小学生の1対1フォーム修正が好評',
            },
            {
                stationName: '行徳駅・南行徳駅・妙典駅',
                lineInfo: '東京メトロ東西線',
                areaNote: '行徳・塩浜・湾岸周辺から通いやすい近隣温水プールをご案内',
                targetHint: '都内勤務のご家族やお子様の放課後・週末レッスン多数',
            },
        ],
        majorFacilities: [
            { name: '本八幡駅・下総中山駅周辺エリア', address: '市川市北方・本八幡周辺', poolSpecs: '25m温水プール等', features: '総武線・都営新宿線から通いやすい環境' },
            { name: '行徳駅・南行徳駅周辺エリア', address: '市川市行徳・塩浜周辺', poolSpecs: '25m温水プール等', features: '東西線沿線ファミリーに好評のエリア' },
        ],
        diagnosisSummary: '市川市専用LP（/personal_swim/ichikawa）が稼働。本八幡・下総中山・行徳の東西線・総武線沿線需要を確実に獲得。',
        actionAdvice: '本八幡・行徳エリアの通いやすい最寄駅案内を強調し、地域内1位の成約率を達成。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '市川専用LPを最適化',
            suggestedSlug: '/personal_swim/ichikawa',
        },
    },
    {
        id: 'area_chiba_urayasu',
        slug: 'urayasu',
        areaKey: 'urayasu',
        areaName: '浦安市エリア（新浦安・舞浜）',
        prefecture: 'chiba',
        prefectureJa: '千葉県',
        parentRegionLabel: '千葉エリア（ベイサイド富裕層）',
        seoScore: 94,
        status: 'completed',
        statusLabel: '対策完了（専用LP稼働中・高適合）',
        primaryKeyword: '水泳 個人レッスン 浦安 新浦安',
        currentRank: 2,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/urayasu',
        hasDedicatedLp: true,
        monthlySearchVolume: 620,
        ga4RecentSessions: 6,
        competitorDensity: 'Low',
        cvrPotential: 5.0,
        demandFocus: 'family_wangan',
        nearestStations: [
            {
                stationName: '新浦安駅',
                lineInfo: 'JR京葉線・武蔵野線',
                areaNote: '日の出・明海・高洲・美浜周辺のお近くの公営プールやご指定施設へ出張対応',
                targetHint: '実申込最多クラスの人気駅。小学校授業対策・25m完泳・兄弟同時受講が多数',
            },
            {
                stationName: '舞浜駅',
                lineInfo: 'JR京葉線・武蔵野線',
                areaNote: '舞浜・富士見エリア周辺の充実した公営温水プール環境をご案内',
                targetHint: '初めての水慣れから4泳法タイム短縮まで丁寧にマンツーマン指導',
            },
            {
                stationName: '浦安駅',
                lineInfo: '東京メトロ東西線',
                areaNote: '猫実・北栄・元町エリア周辺のお近くの施設へ柔軟に出張指導',
                targetHint: '東西線沿線の大人初心者・お子様レッスンともにご相談多数',
            },
        ],
        majorFacilities: [
            { name: '舞浜駅・新浦安駅周辺エリア', address: '浦安市舞浜・新浦安周辺', poolSpecs: '25m/50m温水プール等', features: '実績最多のベイサイド人気エリア' },
            { name: '浦安駅（元町）周辺エリア', address: '浦安市猫実・北栄周辺', poolSpecs: '25m温水プール等', features: '東西線沿線から通いやすい拠点周辺' },
        ],
        diagnosisSummary: '実申込件数トップクラスの新浦安・浦安専用LP（/personal_swim/urayasu）が稼働。新浦安・舞浜・浦安各駅で子育て・兄弟ペア需要を捕捉。',
        actionAdvice: '新浦安駅・浦安駅周辺のファミリー需要（25m完泳・進級テスト・兄弟半額）を前面に出して1位を獲得。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '浦安専用LPを最適化',
            suggestedSlug: '/personal_swim/urayasu',
        },
    },

    // --- 5. 提案エリア: 埼玉・城北 ---
    {
        id: 'area_saitama_central',
        slug: 'saitama',
        areaKey: 'saitama_kawaguchi',
        areaName: 'さいたま市・川口市エリア',
        prefecture: 'saitama',
        prefectureJa: '埼玉県',
        parentRegionLabel: '提案エリア（埼玉・京浜東北線）',
        seoScore: 88,
        status: 'in_progress',
        statusLabel: '対策完了（専用LP稼働中）',
        primaryKeyword: '水泳 個人レッスン さいたま市 川口',
        currentRank: 3,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/saitama',
        hasDedicatedLp: true,
        monthlySearchVolume: 840,
        ga4RecentSessions: 16,
        competitorDensity: 'Low',
        cvrPotential: 4.6,
        demandFocus: 'balanced',
        nearestStations: [
            {
                stationName: '与野駅・大宮駅・浦和駅',
                lineInfo: 'JR京浜東北線・宇都宮線・高崎線・埼京線',
                areaNote: 'さいたま市中央区・大宮区・浦和区周辺のお近くの公営温水プールへ出張対応',
                targetHint: '小学生の進級テスト対策から大人の初心者レッスンまで幅広く対応',
            },
            {
                stationName: '西川口駅・川口駅',
                lineInfo: 'JR京浜東北線',
                areaNote: '川口市中心部・西青木周辺のご指定プールへ出張可能',
                targetHint: '都内通勤前後の大人マンツーマンや放課後キッズ指導に便利',
            },
        ],
        majorFacilities: [
            { name: '与野駅・大宮駅・浦和駅周辺エリア', address: 'さいたま市中央区・大宮区周辺', poolSpecs: '25m温水プール等', features: '京浜東北線・埼京線沿線から好アクセス' },
            { name: '西川口駅・川口駅周辺エリア', address: '川口市周辺', poolSpecs: '25m/50m温水プール等', features: '川口・戸田エリア周辺から通いやすい環境' },
        ],
        diagnosisSummary: '埼玉・京浜東北線エリア専用LP（/personal_swim/saitama）が稼働。川口・浦和・大宮の最寄駅周辺への出張体制を整え需要を獲得。',
        actionAdvice: '大宮・浦和・川口駅周辺の出張対応を明記し、都内隣接エリアからの体験申込を促進。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '埼玉専用LPを最適化',
            suggestedSlug: '/personal_swim/saitama',
        },
    },

    // --- 6. Studio移行追加エリア（東京・大阪） ---
    {
        id: 'area_tokyo_all',
        slug: 'tokyo',
        areaKey: 'tokyo',
        areaName: '東京都内全域（23区・多摩エリア）',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '東京都全域',
        seoScore: 90,
        status: 'in_progress',
        statusLabel: '専用LP稼働中',
        primaryKeyword: '水泳 個人レッスン 東京',
        currentRank: 4,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/tokyo',
        hasDedicatedLp: true,
        monthlySearchVolume: 2400,
        ga4RecentSessions: 65,
        competitorDensity: 'High',
        cvrPotential: 4.8,
        demandFocus: 'balanced',
        nearestStations: [
            {
                stationName: '東京駅・水天宮前駅・人形町駅',
                lineInfo: 'JR各線・東京メトロ半蔵門線・日比谷線・都営浅草線',
                areaNote: '都心・中央区周辺のお近くの温水プールやご指定施設へ出張対応',
                targetHint: '仕事帰りの大人レッスンや都心在住ファミリーからご相談多数',
            },
            {
                stationName: '目黒駅・渋谷駅・田町駅',
                lineInfo: 'JR山手線・東急線・東京メトロ各線',
                areaNote: '城南・都心エリア周辺の公営温水プールへ幅広く出張指導',
                targetHint: 'クロール・息継ぎ改善とキッズ進級対策の二大需要をカバー',
            },
            {
                stationName: '新宿駅・目白駅・池袋駅',
                lineInfo: 'JR山手線・中央線・副都心線・丸ノ内線',
                areaNote: '城西・新宿エリア周辺のアクセスしやすい温水プールをご案内',
                targetHint: '初心者の水慣れからトライアスロン対策まで対応可能',
            },
        ],
        majorFacilities: [
            { name: '辰巳駅・豊洲駅周辺エリア', address: '江東区湾岸周辺', poolSpecs: '25m/50m温水プール等', features: '広域からアクセスしやすい都内エリア' },
            { name: '田町駅・目黒駅・新宿駅周辺エリア', address: '都心・山手線沿線周辺', poolSpecs: '25m温水プール等', features: '駅近で仕事帰り・通学帰りにも便利' },
        ],
        diagnosisSummary: '東京都内の広域検索に対応する総合エリアLP。実申込の多い山手線・中央線・湾岸最寄駅を網羅。',
        actionAdvice: '都内主要区・駅エリアへの内部リンクと初心者〜進級実績で広域需要をカバー。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '東京総合LPを最適化',
            suggestedSlug: '/personal_swim/tokyo',
        },
    },
    {
        id: 'area_tokyo_shibuya',
        slug: 'shibuya',
        areaKey: 'shibuya',
        areaName: '渋谷区（恵比寿・代々木・千駄ヶ谷）',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '東京都23区（都心・城南）',
        seoScore: 86,
        status: 'in_progress',
        statusLabel: '専用LP稼働中',
        primaryKeyword: '水泳 個人レッスン 渋谷',
        currentRank: 4,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/shibuya',
        hasDedicatedLp: true,
        monthlySearchVolume: 640,
        ga4RecentSessions: 22,
        competitorDensity: 'High',
        cvrPotential: 4.7,
        demandFocus: 'adult_beginner',
        nearestStations: [
            {
                stationName: '恵比寿駅・渋谷駅',
                lineInfo: 'JR山手線・埼京線・東京メトロ日比谷線・銀座線・東急東横線',
                areaNote: '恵比寿・渋谷・広尾エリア周辺のお近くの公営温水プールへ出張対応',
                targetHint: '大人の泳ぎ直し・人目を気にしない平日レッスン需要が高いエリア',
            },
            {
                stationName: '幡ヶ谷駅・代々木公園駅・初台駅',
                lineInfo: '京王新線・東京メトロ千代田線・小田急線',
                areaNote: '西原・富ヶ谷・千駄ヶ谷周辺のお近くの温水プールをご案内',
                targetHint: '近隣ファミリーのお子様指導・25m完泳コースも多数受講中',
            },
        ],
        majorFacilities: [
            { name: '恵比寿駅・渋谷駅周辺エリア', address: '渋谷区東・渋谷周辺', poolSpecs: '25m温水プール等', features: '恵比寿・渋谷から通いやすい駅近圏' },
            { name: '幡ヶ谷駅・初台駅周辺エリア', address: '渋谷区西原・初台周辺', poolSpecs: '25m温水プール等', features: '大人も子どもも通いやすい周辺環境' },
        ],
        diagnosisSummary: '渋谷・恵比寿・幡ヶ谷エリアの大人およびジュニア個人指導に対応。大人初心者比率が高く訴求を最適化。',
        actionAdvice: '平日朝活・仕事帰りの大人マンツーマン需要とキッズ水慣れの両軸で強化。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '渋谷LPを最適化',
            suggestedSlug: '/personal_swim/shibuya',
        },
    },
    {
        id: 'area_tokyo_shinjuku',
        slug: 'shinjuku',
        areaKey: 'shinjuku',
        areaName: '新宿区（高田馬場・四ツ谷・神楽坂・落合）',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '東京都23区（城西・都心）',
        seoScore: 92,
        status: 'completed',
        statusLabel: '対策完了（専用LP稼働中・高適合）',
        primaryKeyword: '水泳 個人レッスン 新宿区',
        currentRank: null,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/shinjuku',
        hasDedicatedLp: true,
        monthlySearchVolume: 880,
        ga4RecentSessions: 22,
        competitorDensity: 'High',
        cvrPotential: 4.8,
        demandFocus: 'balanced',
        nearestStations: [
            {
                stationName: '新宿駅・西新宿駅・初台駅',
                lineInfo: 'JR各線・東京メトロ丸ノ内線・都営大江戸線・京王新線',
                areaNote: '西新宿・代々木周辺のお近くの公営温水プールやホテルプール・マンション共用プールへ出張対応',
                targetHint: '仕事帰りや平日昼間の大人初心者・泳ぎ直しレッスンに人気',
            },
            {
                stationName: '高田馬場駅・早稲田駅・落合駅',
                lineInfo: 'JR山手線・東京メトロ東西線・西武新宿線',
                areaNote: '高田馬場・早稲田・中井エリアの通いやすい近隣温水プールへ出張対応',
                targetHint: '小学生の25m完泳・進級テスト対策からご兄弟ペア受講までご相談多数',
            },
            {
                stationName: '四ツ谷駅・市ヶ谷駅・神楽坂駅',
                lineInfo: 'JR中央線・総武線・東京メトロ南北線・東西線・有楽町線',
                areaNote: '四谷・市ヶ谷・神楽坂エリアのお近くの公営プールやご指定施設で1対1指導',
                targetHint: '水慣れ・クロール息継ぎから大人のフォーム改善まで幅広く対応',
            },
        ],
        majorFacilities: [
            { name: '新宿駅・西新宿駅周辺エリア', address: '新宿区西新宿・新宿周辺', poolSpecs: '25m温水プール・ホテルプール等', features: 'ビジネス・都心居住層の大人マンツーマン需要が高い拠点' },
            { name: '高田馬場駅・早稲田駅周辺エリア', address: '新宿区高田馬場・戸山周辺', poolSpecs: '25m温水プール等', features: 'キッズ進級対策と学校プール対策のご相談が豊富' },
            { name: '四ツ谷駅・神楽坂駅周辺エリア', address: '新宿区四谷・神楽坂周辺', poolSpecs: '25m温水プール等', features: 'JR・メトロ複数路線から好アクセス' },
        ],
        diagnosisSummary: '新宿区専用LP（/personal_swim/shinjuku）が新設稼働中。新宿・高田馬場・四ツ谷・神楽坂周辺での出張個人指導に対応。',
        actionAdvice: '大人初心者の仕事帰り・平日受講と住宅エリアのキッズ進級対策の両軸で検索1位を獲得。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '新宿区LPを最適化',
            suggestedSlug: '/personal_swim/shinjuku',
        },
    },
    {
        id: 'area_tokyo_suginami',
        slug: 'suginami',
        areaKey: 'suginami',
        areaName: '杉並区（荻窪・阿佐ヶ谷・高井戸）',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '東京都23区（城西エリア）',
        seoScore: 85,
        status: 'in_progress',
        statusLabel: '専用LP稼働中',
        primaryKeyword: '水泳 個人レッスン 杉並区',
        currentRank: 4,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/suginami',
        hasDedicatedLp: true,
        monthlySearchVolume: 520,
        ga4RecentSessions: 18,
        competitorDensity: 'Medium',
        cvrPotential: 4.6,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '上井草駅・荻窪駅・阿佐ヶ谷駅',
                lineInfo: '西武新宿線・JR中央線・東京メトロ丸ノ内線',
                areaNote: '上井草・荻窪・阿佐ヶ谷周辺のお近くの公営温水プール等へ出張対応',
                targetHint: '小学生の水慣れ・進級テスト合格サポートのご依頼が多いエリア',
            },
            {
                stationName: '高井戸駅・浜田山駅・永福町駅',
                lineInfo: '京王井の頭線',
                areaNote: '高井戸・浜田山エリア周辺から通いやすい近隣温水プールをご案内',
                targetHint: '親子・ご兄弟での2名同時受講も選ばれる落ち着いた住宅エリア',
            },
        ],
        majorFacilities: [
            { name: '上井草駅・荻窪駅周辺エリア', address: '杉並区上井草・荻窪周辺', poolSpecs: '25m温水プール等', features: '西武新宿線・中央線沿線から好アクセス' },
            { name: '高井戸駅・浜田山駅周辺エリア', address: '杉並区高井戸・永福周辺', poolSpecs: '25m温水プール等', features: '井の頭線沿線の住宅街周辺エリア' },
        ],
        diagnosisSummary: '杉並区・中央線/井の頭線/西武新宿線沿線のジュニア・大人向け専用LP。',
        actionAdvice: '上井草・荻窪・高井戸周辺の駅アクセスと親子向け指導事例を充実。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '杉並LPを最適化',
            suggestedSlug: '/personal_swim/suginami',
        },
    },
    {
        id: 'area_tokyo_edogawa',
        slug: 'edogawa',
        areaKey: 'edogawa',
        areaName: '江戸川区（葛西・小岩・船堀）',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '東京都23区（城東エリア）',
        seoScore: 84,
        status: 'in_progress',
        statusLabel: '専用LP稼働中',
        primaryKeyword: '水泳 個人レッスン 江戸川区',
        currentRank: 5,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/edogawa',
        hasDedicatedLp: true,
        monthlySearchVolume: 480,
        ga4RecentSessions: 14,
        competitorDensity: 'Low',
        cvrPotential: 4.5,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '西葛西駅・葛西駅',
                lineInfo: '東京メトロ東西線',
                areaNote: '葛西・西葛西エリア周辺のお近くの公営温水プールへ出張対応',
                targetHint: '東西線沿線の子育て世帯からクロール・バタ足のご相談多数',
            },
            {
                stationName: '船堀駅・新小岩駅・小岩駅',
                lineInfo: '都営新宿線・JR総武線',
                areaNote: '船堀・松本・小岩エリア周辺のご指定プールへ柔軟に出張指導',
                targetHint: '初めての顔つけや学校のプール授業に向けた基礎練習に最適',
            },
        ],
        majorFacilities: [
            { name: '西葛西駅・葛西駅周辺エリア', address: '江戸川区西葛西周辺', poolSpecs: '25m温水プール等', features: 'ご家族でのご利用相談が多いエリア' },
            { name: '船堀駅・新小岩駅周辺エリア', address: '江戸川区船堀・松本周辺', poolSpecs: '25m温水プール等', features: '基礎練習から進級対策まで幅広く対応' },
        ],
        diagnosisSummary: '江戸川区・東西線/都営新宿線沿線のファミリー需要をカバー。浦安・市川・江東エリアとの連携を最適化。',
        actionAdvice: '隣接する浦安・江東エリアとの相互導線と実申込の多い小学生25m完泳訴求を強化。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '江戸川LPを最適化',
            suggestedSlug: '/personal_swim/edogawa',
        },
    },
    {
        id: 'area_tokyo_koto',
        slug: 'koto',
        areaKey: 'koto',
        areaName: '江東区（豊洲・有明・門前仲町・清澄白河）',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '東京都23区（湾岸・城東）',
        seoScore: 92,
        status: 'in_progress',
        statusLabel: '専用LP稼働中（12駅対応強化）',
        primaryKeyword: '水泳 個人レッスン 江東区 豊洲',
        currentRank: 3,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/koto',
        hasDedicatedLp: true,
        monthlySearchVolume: 720,
        ga4RecentSessions: 24,
        competitorDensity: 'Medium',
        cvrPotential: 4.9,
        demandFocus: 'family_wangan',
        nearestStations: [
            {
                stationName: '豊洲駅・有明駅・東雲駅・国際展示場駅',
                lineInfo: '東京メトロ有楽町線・ゆりかもめ・りんかい線',
                areaNote: '豊洲・有明・東雲湾岸エリアのお近くの公営温水プールやマンション共用プールへ出張対応',
                targetHint: '小学生の進級テスト突破・25m完泳・兄弟やお友達ペア指導のご相談が特に多いエリア',
            },
            {
                stationName: '門前仲町駅・清澄白河駅・木場駅・越中島駅',
                lineInfo: '東京メトロ東西線・半蔵門線・都営大江戸線・JR京葉線',
                areaNote: '深川・清澄白河・木場エリア周辺から通いやすい近隣温水プールをご案内',
                targetHint: '大人の平日午前・週末の泳ぎ直しやクロール息継ぎ習得にも好評',
            },
            {
                stationName: '東陽町駅・亀戸駅・住吉駅・森下駅',
                lineInfo: '東京メトロ東西線・JR総武線・都営新宿線・半蔵門線',
                areaNote: '江東区東部・城東エリアの身近な温水プールへ交通費0円で出張指導',
                targetHint: '水が苦手なお子様の水慣れ・顔つけから4泳法フォーム改善まで対応',
            },
        ],
        majorFacilities: [
            { name: '豊洲駅・有明駅・東雲駅周辺エリア', address: '江東区豊洲・有明・東雲周辺', poolSpecs: '25m温水プール・マンション共用施設等', features: '湾岸ファミリー層からのお問い合わせ多数' },
            { name: '門前仲町駅・清澄白河駅・木場駅周辺エリア', address: '江東区門前仲町・清澄白河・木場周辺', poolSpecs: '25m温水プール等', features: '東西線・大江戸線沿線から至近のエリア' },
            { name: '東陽町駅・亀戸駅・住吉駅周辺エリア', address: '江東区東陽町・亀戸・住吉周辺', poolSpecs: '25m温水プール等', features: '大人の平日レッスンやキッズ基礎固めに最適' },
        ],
        diagnosisSummary: '豊洲・有明・門前仲町・清澄白河エリアの湾岸ファミリー層および大人初心者に強い需要。12主要駅ワンタップ導線・マンション共用プール・兄弟ペア特典でCVRを向上。',
        actionAdvice: '豊洲・有明の進級・25m完泳・ペア需要と、門前仲町・東陽町の大人初心者・平日利用の両軸で検索1ページ目を獲得。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '江東LPを最適化',
            suggestedSlug: '/personal_swim/koto',
        },
    },
    {
        id: 'area_tokyo_ome_hamura',
        slug: 'ome-hamura',
        areaKey: 'ome_hamura',
        areaName: '青梅市・羽村市エリア',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '多摩・東京市部',
        seoScore: 82,
        status: 'in_progress',
        statusLabel: '専用LP稼働中',
        primaryKeyword: '水泳 個人レッスン 青梅 羽村',
        currentRank: 3,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/ome-hamura',
        hasDedicatedLp: true,
        monthlySearchVolume: 260,
        ga4RecentSessions: 9,
        competitorDensity: 'Low',
        cvrPotential: 4.4,
        demandFocus: 'balanced',
        nearestStations: [
            {
                stationName: '羽村駅・小作駅',
                lineInfo: 'JR青梅線',
                areaNote: '羽村市羽加美・小作周辺のお近くの公営温水プール等へ出張対応',
                targetHint: 'お子様の水慣れから大人の健康水泳まで丁寧に伴走',
            },
            {
                stationName: '河辺駅・青梅駅',
                lineInfo: 'JR青梅線',
                areaNote: '青梅市河辺町周辺のご指定屋内温水プールへ出張指導',
                targetHint: '地域密着で無理のないペースの個人指導を実施',
            },
        ],
        majorFacilities: [
            { name: '羽村駅・小作駅周辺エリア', address: '羽村市羽加美周辺', poolSpecs: '25m温水プール等', features: '初心者・お子様指導に適した周辺環境' },
            { name: '河辺駅・青梅駅周辺エリア', address: '青梅市河辺町周辺', poolSpecs: '屋内温水プール等', features: '青梅線沿線密着での出張指導' },
        ],
        diagnosisSummary: '青梅・羽村エリアの希少なマンツーマン出張指導LP。駅案内で安心感を訴求。',
        actionAdvice: '競合が少ないブルーオーシャン商圏として地域1位を維持。',
        recommendedAction: {
            actionType: 'maintain',
            label: '青梅・羽村LPを維持',
            suggestedSlug: '/personal_swim/ome-hamura',
        },
    },
    {
        id: 'area_osaka_central',
        slug: 'osaka',
        areaKey: 'osaka',
        areaName: '大阪市・大阪エリア',
        prefecture: 'osaka',
        prefectureJa: '大阪府',
        parentRegionLabel: '関西（大阪エリア）',
        seoScore: 85,
        status: 'in_progress',
        statusLabel: '専用LP稼働中',
        primaryKeyword: '水泳 個人レッスン 大阪',
        currentRank: 4,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/osaka',
        hasDedicatedLp: true,
        monthlySearchVolume: 1400,
        ga4RecentSessions: 28,
        competitorDensity: 'Medium',
        cvrPotential: 4.7,
        demandFocus: 'balanced',
        nearestStations: [
            {
                stationName: 'なんば駅・長堀橋駅・心斎橋駅',
                lineInfo: 'Osaka Metro 御堂筋線・堺筋線・長堀鶴見緑地線',
                areaNote: '大阪市中央区・島之内周辺のお近くの屋内温水プール等へ出張対応',
                targetHint: 'お仕事帰りの大人マンツーマンからお子様までご相談多数',
            },
            {
                stationName: '天満橋駅・都島駅・大阪駅',
                lineInfo: 'Osaka Metro 谷町線・JR大阪環状線',
                areaNote: '北区・都島区周辺の通いやすい公営温水プールをご案内',
                targetHint: '水苦手克服〜4泳法の美しいフォーム習得に対応',
            },
        ],
        majorFacilities: [
            { name: '長堀橋駅・なんば駅周辺エリア', address: '大阪市中央区周辺', poolSpecs: '25m温水プール等', features: '市内中心部でアクセス良好な周辺エリア' },
            { name: '都島駅・大阪駅周辺エリア', address: '大阪市北区・都島区周辺', poolSpecs: '25m温水プール等', features: '子ども〜大人まで対応する主要商圏' },
        ],
        diagnosisSummary: '大阪エリアの総合LP。市内主要駅および北摂エリア各市へのハブとして機能。',
        actionAdvice: '吹田・豊中・高槻など北摂エリアの最寄駅情報と連携し地域シェアを拡大。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '大阪総合LPを最適化',
            suggestedSlug: '/personal_swim/osaka',
        },
    },
    {
        id: 'area_osaka_settsu',
        slug: 'settsu',
        areaKey: 'settsu',
        areaName: '摂津市エリア',
        prefecture: 'osaka',
        prefectureJa: '大阪府',
        parentRegionLabel: '関西（大阪エリア）',
        seoScore: 80,
        status: 'in_progress',
        statusLabel: '専用LP稼働中',
        primaryKeyword: '水泳 個人レッスン 摂津市',
        currentRank: 3,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/settsu',
        hasDedicatedLp: true,
        monthlySearchVolume: 210,
        ga4RecentSessions: 8,
        competitorDensity: 'Low',
        cvrPotential: 4.3,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '摂津駅・摂津市駅・千里丘駅',
                lineInfo: '大阪モノレール・阪急京都線・JR京都線',
                areaNote: '摂津市三島・千里丘周辺のお近くの公営温水プール等へ出張対応',
                targetHint: '地域密着で初めてのお子様も安心して通える指導を実施',
            },
        ],
        majorFacilities: [
            { name: '摂津駅・千里丘駅周辺エリア', address: '摂津市三島・千里丘周辺', poolSpecs: '25m温水プール等', features: '地域密着・初心者安心の周辺環境' },
        ],
        diagnosisSummary: '摂津市の主要駅周辺のお近くの公営温水プールに出張対応する専用LP。',
        actionAdvice: '吹田・高槻と合わせた北摂エリア導線を維持。',
        recommendedAction: {
            actionType: 'maintain',
            label: '摂津LPを維持',
            suggestedSlug: '/personal_swim/settsu',
        },
    },
    {
        id: 'area_osaka_takatsuki',
        slug: 'takatsuki',
        areaKey: 'takatsuki',
        areaName: '高槻市エリア',
        prefecture: 'osaka',
        prefectureJa: '大阪府',
        parentRegionLabel: '関西（大阪エリア）',
        seoScore: 82,
        status: 'in_progress',
        statusLabel: '専用LP稼働中',
        primaryKeyword: '水泳 個人レッスン 高槻市',
        currentRank: 3,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/takatsuki',
        hasDedicatedLp: true,
        monthlySearchVolume: 360,
        ga4RecentSessions: 12,
        competitorDensity: 'Low',
        cvrPotential: 4.5,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '高槻駅・高槻市駅・富田駅',
                lineInfo: 'JR京都線・阪急京都線',
                areaNote: '高槻市中心部・芝生周辺のお近くの公営温水プール等へ出張対応',
                targetHint: '小学生の進級対策から大人初心者のクロールまで対応',
            },
        ],
        majorFacilities: [
            { name: '高槻駅・高槻市駅周辺エリア', address: '高槻市芝生町・中心部周辺', poolSpecs: '25m温水プール等', features: 'ファミリー層のご相談が活発なエリア' },
        ],
        diagnosisSummary: '高槻市エリアの小学生進級・大人レッスン向け専用LP。',
        actionAdvice: '高槻駅・高槻市駅周辺の最寄駅訴求で地域1位を狙う。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '高槻LPを最適化',
            suggestedSlug: '/personal_swim/takatsuki',
        },
    },
    {
        id: 'area_osaka_toyonaka',
        slug: 'toyonaka',
        areaKey: 'toyonaka',
        areaName: '豊中市エリア',
        prefecture: 'osaka',
        prefectureJa: '大阪府',
        parentRegionLabel: '関西（大阪エリア）',
        seoScore: 84,
        status: 'in_progress',
        statusLabel: '専用LP稼働中',
        primaryKeyword: '水泳 個人レッスン 豊中市',
        currentRank: 3,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/toyonaka',
        hasDedicatedLp: true,
        monthlySearchVolume: 480,
        ga4RecentSessions: 15,
        competitorDensity: 'Medium',
        cvrPotential: 4.6,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '服部天神駅・曽根駅・豊中駅',
                lineInfo: '阪急宝塚線',
                areaNote: '豊中市服部・曽根周辺のお近くの公営温水プール等へ出張対応',
                targetHint: '25m完泳・進級テスト対策・大人の泳ぎ直しまで幅広くご相談多数',
            },
            {
                stationName: '千里中央駅・緑地公園駅',
                lineInfo: '北大阪急行線・大阪モノレール',
                areaNote: '千里エリア周辺の温水プール施設へも柔軟に出張指導',
                targetHint: 'ご兄弟・親子での2名同時受講も好評のエリア',
            },
        ],
        majorFacilities: [
            { name: '服部天神駅・曽根駅周辺エリア', address: '豊中市服部周辺', poolSpecs: '25m/50m温水プール等', features: '阪急宝塚線沿線から好アクセス' },
            { name: '豊中駅・千里中央駅周辺エリア', address: '豊中市北部周辺', poolSpecs: '25m温水プール等', features: '教育熱心なファミリー層に人気' },
        ],
        diagnosisSummary: '豊中市のファミリー・成人向け専用LP。阪急・北急沿線の最寄駅案内で最適化。',
        actionAdvice: '25m完泳・進級テスト対策の実績訴求を強化。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '豊中LPを最適化',
            suggestedSlug: '/personal_swim/toyonaka',
        },
    },
    {
        id: 'area_osaka_ikeda',
        slug: 'ikeda',
        areaKey: 'ikeda',
        areaName: '池田市エリア',
        prefecture: 'osaka',
        prefectureJa: '大阪府',
        parentRegionLabel: '関西（大阪エリア）',
        seoScore: 80,
        status: 'in_progress',
        statusLabel: '専用LP稼働中',
        primaryKeyword: '水泳 個人レッスン 池田市',
        currentRank: 3,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/ikeda',
        hasDedicatedLp: true,
        monthlySearchVolume: 240,
        ga4RecentSessions: 8,
        competitorDensity: 'Low',
        cvrPotential: 4.4,
        demandFocus: 'balanced',
        nearestStations: [
            {
                stationName: '池田駅・石橋阪大前駅',
                lineInfo: '阪急宝塚線・箕面線',
                areaNote: '池田市綾羽・石橋周辺のお近くの屋内温水プール等へ出張対応',
                targetHint: '落ち着いた環境で水慣れから4泳法までマンツーマン指導',
            },
        ],
        majorFacilities: [
            { name: '池田駅・石橋阪大前駅周辺エリア', address: '池田市綾羽周辺', poolSpecs: '屋内温水プール等', features: '落ち着いた指導環境周辺' },
        ],
        diagnosisSummary: '池田市・北摂エリアの出張指導専用LP。',
        actionAdvice: '豊中・吹田との連携で北摂エリアの信頼性を訴求。',
        recommendedAction: {
            actionType: 'maintain',
            label: '池田LPを維持',
            suggestedSlug: '/personal_swim/ikeda',
        },
    },
    {
        id: 'area_osaka_suita',
        slug: 'suita',
        areaKey: 'suita',
        areaName: '吹田市（江坂・千里山・万博エリア）',
        prefecture: 'osaka',
        prefectureJa: '大阪府',
        parentRegionLabel: '関西（大阪エリア）',
        seoScore: 84,
        status: 'in_progress',
        statusLabel: '専用LP稼働中',
        primaryKeyword: '水泳 個人レッスン 吹田市',
        currentRank: 3,
        targetRank: 1,
        dedicatedLpPath: '/personal_swim/suita',
        hasDedicatedLp: true,
        monthlySearchVolume: 510,
        ga4RecentSessions: 17,
        competitorDensity: 'Medium',
        cvrPotential: 4.7,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '吹田駅・江坂駅・豊津駅',
                lineInfo: 'JR京都線・Osaka Metro 御堂筋線・阪急千里線',
                areaNote: '吹田市出口町・江坂周辺のお近くの公営温水プールへ出張対応',
                targetHint: '通年で受講しやすく、小学生の進級・クロール習得のご相談多数',
            },
            {
                stationName: '北千里駅・山田駅・千里山駅',
                lineInfo: '阪急千里線・大阪モノレール',
                areaNote: '千里ニュータウン・万博周辺エリアの温水プールをご案内',
                targetHint: '親子・兄弟ペアでの受講や大人初心者コースも人気',
            },
        ],
        majorFacilities: [
            { name: '吹田駅・江坂駅周辺エリア', address: '吹田市出口町・江坂周辺', poolSpecs: '25m温水プール等', features: '年間通じて利用しやすいファミリー人気圏' },
            { name: '北千里駅・山田駅周辺エリア', address: '吹田市藤白台・千里山周辺', poolSpecs: '25m温水プール等', features: '千里線・モノレール沿線から至近' },
        ],
        diagnosisSummary: '吹田・江坂・千里ニュータウンエリアの専用LP。最寄駅案内と完全マンツーマン・明朗会計訴求で最適化。',
        actionAdvice: '江坂・北千里・吹田駅周辺への出張対応を前面アピール。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '吹田LPを最適化',
            suggestedSlug: '/personal_swim/suita',
        },
    },
    // --- 7. コーチ在籍・未開拓重点5商圏（ACT-05 追加） ---
    {
        id: 'area_tokyo_chiyoda',
        slug: 'chiyoda',
        areaKey: 'chiyoda',
        areaName: '千代田区（麹町・九段下・飯田橋・神田）',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '東京都23区（都心・城南）',
        seoScore: 76,
        status: 'in_progress',
        statusLabel: '新規LP公開（コーチ在籍重点商圏）',
        primaryKeyword: '水泳 個人レッスン 千代田区',
        currentRank: null,
        targetRank: 3,
        dedicatedLpPath: '/personal_swim/chiyoda',
        hasDedicatedLp: true,
        monthlySearchVolume: 480,
        ga4RecentSessions: 12,
        competitorDensity: 'Medium',
        cvrPotential: 4.5,
        demandFocus: 'balanced',
        nearestStations: [
            {
                stationName: '麹町駅・半蔵門駅・市ヶ谷駅',
                lineInfo: '東京メトロ有楽町線・半蔵門線・JR中央線総武線・都営新宿線',
                areaNote: '麹町・番町・市ヶ谷周辺のお近くの公営温水プールやマンション共用プール・ホテルプールへ出張対応',
                targetHint: '仕事帰りの大人マンツーマンや放課後キッズの泳力向上に人気の都心エリア',
            },
            {
                stationName: '九段下駅・飯田橋駅・水道橋駅',
                lineInfo: '東京メトロ東西線・半蔵門線・有楽町線・南北線・JR中央線総武線',
                areaNote: '九段・飯田橋・富士見周辺のお近くの温水プールをご案内',
                targetHint: '複数路線が交差し、お仕事・学校帰りの受講相談がしやすいエリア',
            },
            {
                stationName: '神田駅・大手町駅・秋葉原駅',
                lineInfo: 'JR山手線・中央線・京浜東北線・東京メトロ銀座線・丸ノ内線・千代田線',
                areaNote: '神田・内神田・大手町周辺のご指定施設や近隣温水プールへ出張対応',
                targetHint: '大人のフォーム改善・健康維持・初心者泳ぎ直しのご相談が中心',
            },
        ],
        majorFacilities: [
            { name: '麹町駅・市ヶ谷駅周辺エリア', address: '千代田区麹町・番町・九段南周辺', poolSpecs: '25m温水プール等', features: '都心アクセス良好で平日夜・土日とも相談しやすいエリア' },
            { name: '九段下駅・飯田橋駅周辺エリア', address: '千代田区飯田橋・富士見周辺', poolSpecs: '25m温水プール等', features: '複数路線利用可のファミリー・ビジネス両対応圏' },
            { name: '神田駅・大手町駅周辺エリア', address: '千代田区内神田・大手町周辺', poolSpecs: '25m温水プール等', features: '大人の仕事帰り個別指導ニーズが高いエリア' },
        ],
        diagnosisSummary: 'コーチ在籍が確認されている都心未開拓商圏。麹町・飯田橋・神田周辺を網羅する専用LPで検索流入を直接体験予約へ接続する。',
        actionAdvice: '大人初心者のフォーム改善と番町・九段周辺のキッズ進級対策を両軸で訴求し、日程未定からの体験予約導線を強化。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '千代田区LPを強化',
            suggestedSlug: '/personal_swim/chiyoda',
        },
    },
    {
        id: 'area_tokyo_arakawa',
        slug: 'arakawa',
        areaKey: 'arakawa',
        areaName: '荒川区（日暮里・西日暮里・町屋・南千住）',
        prefecture: 'tokyo',
        prefectureJa: '東京都',
        parentRegionLabel: '東京都23区（都心・城東）',
        seoScore: 74,
        status: 'in_progress',
        statusLabel: '新規LP公開（コーチ在籍重点商圏）',
        primaryKeyword: '水泳 個人レッスン 荒川区',
        currentRank: null,
        targetRank: 3,
        dedicatedLpPath: '/personal_swim/arakawa',
        hasDedicatedLp: true,
        monthlySearchVolume: 390,
        ga4RecentSessions: 8,
        competitorDensity: 'Low',
        cvrPotential: 4.4,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '日暮里駅・西日暮里駅',
                lineInfo: 'JR山手線・京浜東北線・常磐線・東京メトロ千代田線・京成本線',
                areaNote: '日暮里・西日暮里周辺のお近くの公営温水プールやご指定施設へ出張対応',
                targetHint: '小学生のクロール息継ぎ・進級テスト対策のご相談が多いエリア',
            },
            {
                stationName: '町屋駅・荒川区役所前駅',
                lineInfo: '東京メトロ千代田線・京成本線・東京さくらトラム',
                areaNote: '町屋・荒川周辺のお近くの公営温水プールをご案内',
                targetHint: '水慣れ・顔つけやご兄弟ペア受講のニーズが高い地域',
            },
            {
                stationName: '南千住駅・三ノ輪橋駅',
                lineInfo: 'JR常磐線・東京メトロ日比谷線・つくばエクスプレス',
                areaNote: '南千住・汐入周辺のお近くの温水プールやマンション共用プールへ出張対応',
                targetHint: 'ファミリー層が多く、週末午前の体験レッスン需要が安定',
            },
        ],
        majorFacilities: [
            { name: '日暮里駅・西日暮里駅周辺エリア', address: '荒川区東日暮里・西日暮里周辺', poolSpecs: '25m温水プール等', features: 'JR・千代田線沿線から通いやすいエリア' },
            { name: '町屋駅周辺エリア', address: '荒川区町屋・荒川周辺', poolSpecs: '25m温水プール等', features: 'お子様の水泳教室代替・進級サポート向け' },
            { name: '南千住駅周辺エリア', address: '荒川区南千住・汐入周辺', poolSpecs: '25m温水プール等', features: 'ファミリーマンションが多くペア受講も人気' },
        ],
        diagnosisSummary: 'コーチ在籍と申込実績が確認されている競合少なめの未開拓エリア。最寄駅ベースの専用LPで地域検索の上位獲得を狙う。',
        actionAdvice: 'キッズ進級対策・水慣れとご兄弟ペア受講（2人目お得）を前面に打ち出し、城東エリアの体験申込を受け止める。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '荒川区LPを強化',
            suggestedSlug: '/personal_swim/arakawa',
        },
    },
    {
        id: 'area_chiba_matsudo',
        slug: 'matsudo',
        areaKey: 'matsudo',
        areaName: '松戸市（松戸・新松戸・北松戸・東松戸）',
        prefecture: 'chiba',
        prefectureJa: '千葉県',
        parentRegionLabel: '千葉エリア（浦安・市川・船橋・松戸・千葉市）',
        seoScore: 73,
        status: 'in_progress',
        statusLabel: '新規LP公開（コーチ在籍重点商圏）',
        primaryKeyword: '水泳 個人レッスン 松戸',
        currentRank: null,
        targetRank: 3,
        dedicatedLpPath: '/personal_swim/matsudo',
        hasDedicatedLp: true,
        monthlySearchVolume: 420,
        ga4RecentSessions: 7,
        competitorDensity: 'Low',
        cvrPotential: 4.3,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: '松戸駅・北松戸駅',
                lineInfo: 'JR常磐線・新京成線',
                areaNote: '松戸・上本郷・北松戸周辺のお近くの公営温水プールやご指定施設へ出張対応',
                targetHint: '小学生の進級テスト対策・25m完泳指導のご相談に対応',
            },
            {
                stationName: '新松戸駅・馬橋駅',
                lineInfo: 'JR常磐線・武蔵野線・流鉄流山線',
                areaNote: '新松戸・馬橋周辺のお近くの温水プールをご案内',
                targetHint: '平日夕方・土日午前のキッズ・親子ペア指導が相談しやすいエリア',
            },
            {
                stationName: '東松戸駅・八柱駅',
                lineInfo: 'JR武蔵野線・北総線・新京成線',
                areaNote: '東松戸・五香・常盤平周辺のお近くの公営温水プールへ出張対応',
                targetHint: 'ご兄弟ペア受講や大人の運動不足解消ニーズにも対応',
            },
        ],
        majorFacilities: [
            { name: '松戸駅・北松戸駅周辺エリア', address: '松戸市松戸・根本・上本郷周辺', poolSpecs: '25m温水プール等', features: '常磐線・新京成線からアクセスしやすい中心圏' },
            { name: '新松戸駅・馬橋駅周辺エリア', address: '松戸市新松戸・馬橋周辺', poolSpecs: '25m温水プール等', features: 'ファミリー層が多く個別指導ニーズが安定' },
            { name: '東松戸駅・八柱駅周辺エリア', address: '松戸市東松戸・日暮周辺', poolSpecs: '25m温水プール等', features: '武蔵野線・北総線沿線の幅広い需要に対応' },
        ],
        diagnosisSummary: '千葉エリアで申込実績と対応コーチが確認されている松戸市の専用LP。競合が少なく早期の上位表示と体験獲得が期待できる。',
        actionAdvice: '市川・船橋LPとの相互内部リンクを整えつつ、お子様の進級対策・クロール息継ぎ克服を中心に訴求する。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '松戸市LPを強化',
            suggestedSlug: '/personal_swim/matsudo',
        },
    },
    {
        id: 'area_osaka_ibaraki',
        slug: 'ibaraki',
        areaKey: 'ibaraki',
        areaName: '茨木市（JR茨木・茨木市・南茨木・彩都西）',
        prefecture: 'osaka',
        prefectureJa: '大阪府',
        parentRegionLabel: '関西エリア（大阪・北摂・神戸）',
        seoScore: 73,
        status: 'in_progress',
        statusLabel: '新規LP公開（コーチ在籍重点商圏）',
        primaryKeyword: '水泳 個人レッスン 茨木',
        currentRank: null,
        targetRank: 3,
        dedicatedLpPath: '/personal_swim/ibaraki',
        hasDedicatedLp: true,
        monthlySearchVolume: 360,
        ga4RecentSessions: 4,
        competitorDensity: 'Low',
        cvrPotential: 4.3,
        demandFocus: 'kids_progress',
        nearestStations: [
            {
                stationName: 'JR茨木駅・阪急茨木市駅',
                lineInfo: 'JR京都線・阪急京都線',
                areaNote: '茨木市中心部（駅前・春日・双葉町周辺）のお近くの公営温水プールへ出張対応',
                targetHint: '小学生の進級テスト対策・学校水泳サポートのご相談に最適',
            },
            {
                stationName: '南茨木駅・宇野辺駅',
                lineInfo: '阪急京都線・大阪モノレール',
                areaNote: '南茨木・沢良宜・宇野辺周辺のお近くの温水プールをご案内',
                targetHint: '吹田・摂津エリアからのアクセスも良く週末予約が人気',
            },
            {
                stationName: '総持寺駅・彩都西駅',
                lineInfo: 'JR京都線・阪急京都線・大阪モノレール彩都線',
                areaNote: '総持寺・彩都周辺のお近くの温水プールやご指定施設へ出張対応',
                targetHint: 'ファミリー層が多くご兄弟ペア受講のご相談も歓迎',
            },
        ],
        majorFacilities: [
            { name: 'JR茨木駅・阪急茨木市駅周辺エリア', address: '茨木市駅前・春日・永代町周辺', poolSpecs: '25m温水プール等', features: '北摂の中心圏でJR・阪急両沿線に対応' },
            { name: '南茨木駅・宇野辺駅周辺エリア', address: '茨木市東奈良・宇野辺周辺', poolSpecs: '25m温水プール等', features: '吹田・摂津と連携してコーチ派遣しやすいエリア' },
            { name: '総持寺駅・彩都西駅周辺エリア', address: '茨木市総持寺・彩都周辺', poolSpecs: '25m温水プール等', features: '子育て世帯が多くマンツーマン指導ニーズが高い' },
        ],
        diagnosisSummary: '北摂エリアでコーチ在籍・申込実績が確認されている茨木市の専用LP。高槻・吹田・摂津と連動し関西の受け皿を拡張する。',
        actionAdvice: 'お子様の進級壁突破・25m完泳を中心に、北摂周辺駅からの出張対応のしやすさを明示する。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '茨木市LPを強化',
            suggestedSlug: '/personal_swim/ibaraki',
        },
    },
    {
        id: 'area_hyogo_kobe',
        slug: 'kobe',
        areaKey: 'kobe',
        areaName: '神戸市（三宮・元町・六甲道・岡本・住吉）',
        prefecture: 'hyogo',
        prefectureJa: '兵庫県',
        parentRegionLabel: '関西エリア（大阪・北摂・神戸）',
        seoScore: 75,
        status: 'in_progress',
        statusLabel: '新規LP公開（コーチ在籍重点商圏）',
        primaryKeyword: '水泳 個人レッスン 神戸',
        currentRank: null,
        targetRank: 3,
        dedicatedLpPath: '/personal_swim/kobe',
        hasDedicatedLp: true,
        monthlySearchVolume: 720,
        ga4RecentSessions: 10,
        competitorDensity: 'Low',
        cvrPotential: 4.5,
        demandFocus: 'balanced',
        nearestStations: [
            {
                stationName: '三宮駅・元町駅・神戸駅',
                lineInfo: 'JR神戸線・阪急神戸線・阪神本線・地下鉄西神山手線',
                areaNote: '中央区（三宮・元町・神戸駅周辺）のお近くの公営温水プールやホテルプール等へ出張対応',
                targetHint: '大人の初心者泳ぎ直し・仕事帰りレッスンからキッズ指導まで幅広く対応',
            },
            {
                stationName: '六甲道駅・住吉駅・摂津本山駅・岡本駅',
                lineInfo: 'JR神戸線・阪急神戸線・六甲ライナー',
                areaNote: '灘区・東灘区周辺のお近くの温水プールやマンション共用プールをご案内',
                targetHint: '教育熱心なファミリー層が多く、お子様の個別指導・ペア受講が人気',
            },
            {
                stationName: '新長田駅・名谷駅・西神中央駅',
                lineInfo: 'JR神戸線・地下鉄西神山手線',
                areaNote: '長田・須磨・西区周辺のお近くの公営温水プールへ出張対応',
                targetHint: '水慣れ・進級対策から大人の健康維持まで丁寧にサポート',
            },
        ],
        majorFacilities: [
            { name: '三宮駅・元町駅周辺エリア', address: '神戸市中央区三宮町・元町通周辺', poolSpecs: '25m温水プール等', features: '各路線が集中し大人・キッズ双方から相談しやすい中心圏' },
            { name: '六甲道駅・住吉駅・岡本駅周辺エリア', address: '神戸市灘区・東灘区周辺', poolSpecs: '25m温水プール等', features: 'お子様の水泳個人指導ニーズが高い文教エリア' },
            { name: '新長田駅・名谷駅周辺エリア', address: '神戸市長田区・須磨区周辺', poolSpecs: '25m温水プール等', features: '駐車場・駅近の施設を選びやすくファミリーにも好評' },
        ],
        diagnosisSummary: '関西エリアでGA4アクセスと在籍コーチが確認されている兵庫県・神戸市の専用LP。大阪圏に続く関西第二の集客柱として立ち上げる。',
        actionAdvice: '三宮・岡本・六甲道など主要駅を網羅しつつ、大人初心者・キッズ進級の2軸で体験予約導線へ接続する。',
        recommendedAction: {
            actionType: 'optimize_lp',
            label: '神戸市LPを強化',
            suggestedSlug: '/personal_swim/kobe',
        },
    },
];

/**
 * 地域グループ別の集計データを算出（引数でカスタムリストも受付可能）
 */
export function getAreaRegionGroups(customList?: AreaSeoAuditItem[]): AreaRegionGroup[] {
    const list = customList || AREA_SEO_AUDIT_DATA;
    const groupMap: Record<string, { label: string; areas: AreaSeoAuditItem[] }> = {
        tokyo_23: { label: '東京都23区（都心・城南・城西）', areas: [] },
        kanagawa: { label: '神奈川エリア（横浜・八景・川崎）', areas: [] },
        chiba: { label: '千葉エリア（浦安・市川・船橋・千葉市）', areas: [] },
        tokyo_tama: { label: '多摩・東京市部（八王子・町田）', areas: [] },
        saitama: { label: '提案エリア（さいたま・川口）', areas: [] },
        osaka: { label: '関西エリア（大阪・北摂・神戸）', areas: [] },
    };

    for (const item of list) {
        if (item.areaKey === 'hachioji_machida' || item.areaKey === 'ome_hamura') {
            groupMap.tokyo_tama.areas.push(item);
        } else if (item.prefecture === 'tokyo') {
            groupMap.tokyo_23.areas.push(item);
        } else if (item.prefecture === 'kanagawa') {
            groupMap.kanagawa.areas.push(item);
        } else if (item.prefecture === 'chiba') {
            groupMap.chiba.areas.push(item);
        } else if (item.prefecture === 'saitama') {
            groupMap.saitama.areas.push(item);
        } else if (item.prefecture === 'osaka' || item.prefecture === 'hyogo') {
            groupMap.osaka.areas.push(item);
        }
    }

    return Object.entries(groupMap).map(([groupId, data]) => {
        const total = data.areas.reduce((acc, curr) => acc + curr.seoScore, 0);
        const avg = data.areas.length > 0 ? Math.round(total / data.areas.length) : 0;
        return {
            groupId,
            groupLabel: data.label,
            averageScore: avg,
            areas: data.areas,
        };
    });
}

/**
 * 登録URLのLiveAudit実測データ（最新HTML）からAreaSeoAuditItemを再診断・更新
 * （最寄駅キーワードの網羅状況と、具体的プール施設名の非掲載コンプライアンスを厳格評価）
 */
export function evaluateAreaItemWithLiveAudit(
    baseItem: AreaSeoAuditItem,
    targetUrl: string,
    auditData: {
        httpStatus?: number;
        liveTitle?: string;
        liveDescription?: string;
        h1?: string;
        h2List?: string[];
        hasLdJson?: boolean;
        isDeletedPage?: boolean;
        fetchedAt?: string;
    }
): AreaSeoAuditItem {
    const updated = { ...baseItem };
    const nowJst = auditData.fetchedAt || new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
    updated.lastAuditedAt = nowJst;
    updated.customUrl = targetUrl;
    updated.httpStatus = auditData.httpStatus || 200;
    updated.detectedTitle = auditData.liveTitle || null;
    updated.detectedH1 = auditData.h1 || null;
    updated.detectedH2List = auditData.h2List || [];
    updated.hasLdJson = Boolean(auditData.hasLdJson);

    const feedback: string[] = [];

    // 1. ページ未検出（404）の場合の判定
    if (auditData.httpStatus === 404 || auditData.isDeletedPage) {
        updated.hasDedicatedLp = false;
        updated.auditStatus = 'not_found';
        updated.seoScore = Math.min(baseItem.seoScore, 35);
        updated.status = baseItem.monthlySearchVolume > 500 ? 'needs_lp' : 'untapped_opportunity';
        updated.statusLabel = '要改善（登録URLが404未検出）';
        updated.diagnosisSummary = `登録URL「${targetUrl}」を検証した結果、HTTP 404（ページ未検出）でした。CMSでページを公開するか、正しいURLを登録してください。`;
        updated.actionAdvice = `登録URL「${targetUrl}」が存在しません。エリア専用LPの公開状態を確認してください。`;
        updated.auditFeedback = ['⚠️ HTTP 404: 登録されたURLが存在しません'];
        return updated;
    }

    // 2. 正常取得（HTTP 200）時の精密スコアリング
    updated.hasDedicatedLp = true;
    updated.dedicatedLpPath = targetUrl.startsWith('http') ? new URL(targetUrl).pathname : targetUrl;
    updated.auditStatus = 'success';

    let calculatedScore = 50; // ベース点（公開ページあり）

    const title = (auditData.liveTitle || '').toLowerCase();
    const desc = (auditData.liveDescription || '').toLowerCase();
    const h1 = (auditData.h1 || '').toLowerCase();
    const allH2 = (auditData.h2List || []).join(' ').toLowerCase();
    const combinedContent = `${title} ${desc} ${h1} ${allH2}`;
    const rawCombined = `${auditData.liveTitle || ''} ${auditData.liveDescription || ''} ${auditData.h1 || ''} ${(auditData.h2List || []).join(' ')}`;

    // エリア名の出現確認
    const areaKeywords = [
        baseItem.areaName.split('（')[0],
        ...baseItem.primaryKeyword.split(/[\s　]+/),
    ].filter((w) => w.length >= 2);

    const matchedAreaKw = areaKeywords.filter(
        (kw) => title.includes(kw.toLowerCase()) || combinedContent.includes(kw.toLowerCase())
    );
    if (matchedAreaKw.length > 0) {
        calculatedScore += 25;
        feedback.push(`✅ エリア・キーワード適合（${matchedAreaKw.slice(0, 3).join('・')}が含まれています）`);
    } else {
        feedback.push(`⚠️ タイトルまたは見出しに対象エリア名「${baseItem.areaName}」が明記されていません`);
    }

    // 主要最寄駅キーワードの言及確認（具体プール名ではなく駅名で評価）
    const stationTokens = baseItem.nearestStations.flatMap((s) =>
        s.stationName.split('・').map((part) => part.replace(/周辺$/, '').trim())
    );
    const matchedStations = stationTokens.filter((st) =>
        combinedContent.includes(st.replace(/駅$/, '').toLowerCase())
    );
    if (matchedStations.length > 0) {
        calculatedScore += 15;
        feedback.push(`✅ 主要最寄駅（${Array.from(new Set(matchedStations)).slice(0, 3).join('・')}）の記載を確認`);
    } else {
        feedback.push(`💡 最寄駅（${baseItem.nearestStations[0]?.stationName || '周辺駅'}等）を明記すると検索適合度と安心感が向上します`);
    }

    // コンプライアンス検査：具体的プール施設名の漏洩チェック
    const concretePoolMatches = containsConcretePoolName(rawCombined);
    if (concretePoolMatches.length > 0) {
        calculatedScore -= 20;
        feedback.push(
            `⚠️ コンプライアンス警告：具体的プール施設名（${concretePoolMatches.slice(0, 2).join('、')}等）が検出されました。最寄駅表現へ置換してください`
        );
    }

    // 構造化データの有無
    if (auditData.hasLdJson) {
        calculatedScore += 10;
        feedback.push('✅ Service/FAQ/BreadcrumbList等の構造化データ（JSON-LD）が検出されました');
    } else {
        feedback.push('💡 FAQ等の構造化データ（JSON-LD）を追加することでGoogleリッチリザルト獲得が期待できます');
    }

    updated.seoScore = Math.min(100, Math.max(calculatedScore, 40));
    updated.auditFeedback = feedback;

    // ステータス判定
    if (concretePoolMatches.length > 0) {
        updated.status = 'in_progress';
        updated.statusLabel = '要修正（具体的施設名の記載検出）';
        updated.diagnosisSummary = `登録URL「${targetUrl}」に具体的プール施設名が含まれています。規約配慮のため最寄駅表現のみに統一してください。`;
    } else if (updated.seoScore >= 85) {
        updated.status = 'completed';
        updated.statusLabel = '対策完了（高適合・上位獲得体制）';
        updated.diagnosisSummary = `登録URL「${targetUrl}」を検証完了（HTTP 200）。タイトル「${auditData.liveTitle || ''}」および主要最寄駅が網羅され、最高水準のSEO・コンプライアンス状態が確認されました。`;
    } else if (updated.seoScore >= 60) {
        updated.status = 'in_progress';
        updated.statusLabel = '対策進行中（専用ページ確認済み）';
        updated.diagnosisSummary = `登録URL「${targetUrl}」を検証完了（HTTP 200）。専用ページが稼働中ですが、最寄駅案内や構造化データの充実で1位奪取が狙えます。`;
    } else {
        updated.status = 'needs_lp';
        updated.statusLabel = '要強化（コンテンツ適合度向上推奨）';
        updated.diagnosisSummary = `登録URL「${targetUrl}」を検証完了（HTTP 200）。ページは存在しますが、対象エリア「${baseItem.areaName}」の最寄駅に特化した見出し強化が推奨されます。`;
    }

    return updated;
}

/**
 * スラッグ、エリアID、またはエリアキーから該当するAreaSeoAuditItemを検索
 */
export function getAreaBySlugOrId(identifier: string): AreaSeoAuditItem | undefined {
    if (!identifier) return undefined;
    const rawNorm = identifier.toLowerCase().trim();
    // Studio旧スペル（hachiouji）から標準スラッグ（hachioji）へのエイリアス解決
    const norm = rawNorm === 'hachiouji' ? 'hachioji' : rawNorm;
    return AREA_SEO_AUDIT_DATA.find(
        (item) =>
            item.id.toLowerCase() === norm ||
            item.slug.toLowerCase() === norm ||
            item.areaKey.toLowerCase() === norm ||
            item.dedicatedLpPath?.toLowerCase() === `/personal_swim/${norm}` ||
            item.dedicatedLpPath?.toLowerCase().endsWith(`/${norm}`)
    );
}

/**
 * generateStaticParams 用に事前生成対象の全パラメータを返却
 * 主要スラッグおよびIDを両方網羅
 */
export function getAllAreaStaticParams(): { area: string }[] {
    const paramSet = new Set<string>();
    for (const item of AREA_SEO_AUDIT_DATA) {
        if (item.slug) paramSet.add(item.slug);
        if (item.id) paramSet.add(item.id);
    }
    return Array.from(paramSet).map((area) => ({ area }));
}

/**
 * エリア別の正式自治体名マッピング（構造化データ areaServed・AIOエンティティ強化用）
 */
const AREA_MUNICIPALITY_MAP: Record<string, string[]> = {
    meguro: ['東京都目黒区'],
    minato: ['東京都港区'],
    chuo: ['東京都中央区'],
    shinagawa: ['東京都品川区'],
    setagaya: ['東京都世田谷区'],
    shinjuku: ['東京都新宿区'],
    yokohama: ['神奈川県横浜市', '横浜市都筑区', '横浜市港北区', '横浜市西区', '横浜市青葉区'],
    hakkei: ['神奈川県横浜市金沢区', '神奈川県横浜市磯子区', '神奈川県横須賀市'],
    kawasaki: ['神奈川県川崎市', '川崎市中原区', '川崎市高津区'],
    hachioji: ['東京都八王子市', '東京都町田市', '東京都多摩市'],
    chiba: ['千葉県千葉市', '千葉市美浜区', '千葉市中央区', '千葉市稲毛区'],
    funabashi: ['千葉県船橋市'],
    ichikawa: ['千葉県市川市'],
    urayasu: ['千葉県浦安市'],
    saitama: ['埼玉県さいたま市', '埼玉県川口市'],
    tokyo: ['東京都23区', '東京都多摩地域'],
    shibuya: ['東京都渋谷区'],
    suginami: ['東京都杉並区'],
    edogawa: ['東京都江戸川区'],
    koto: ['東京都江東区'],
    'ome-hamura': ['東京都青梅市', '東京都羽村市'],
    osaka: ['大阪府大阪市'],
    settsu: ['大阪府摂津市'],
    takatsuki: ['大阪府高槻市'],
    toyonaka: ['大阪府豊中市'],
    ikeda: ['大阪府池田市'],
    suita: ['大阪府吹田市'],
    chiyoda: ['東京都千代田区'],
    arakawa: ['東京都荒川区'],
    matsudo: ['千葉県松戸市'],
    ibaraki: ['大阪府茨木市'],
    kobe: ['兵庫県神戸市', '神戸市中央区', '神戸市東灘区', '神戸市灘区'],
};

/**
 * 指定エリアに対応する正式な自治体名配列を取得する
 */
export function getOfficialMunicipalityNames(area: AreaSeoAuditItem): string[] {
    const mapped = AREA_MUNICIPALITY_MAP[area.slug];
    if (mapped && mapped.length > 0) {
        return mapped;
    }
    const baseName = area.areaName.split('（')[0].trim();
    return [`${area.prefectureJa}${baseName}`];
}

/**
 * トップページの Service JSON-LD 用に、5都府県および全24商圏の正式自治体名を重複排除して返却する
 */
export function getAllStructuredAreaServedNames(): string[] {
    const set = new Set<string>(['東京都', '神奈川県', '千葉県', '埼玉県', '大阪府', '兵庫県']);
    for (const area of AREA_SEO_AUDIT_DATA) {
        for (const name of getOfficialMunicipalityNames(area)) {
            set.add(name);
        }
    }
    return Array.from(set);
}
