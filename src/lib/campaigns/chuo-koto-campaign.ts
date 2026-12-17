import {
    TRIAL_REGULAR_PRICE,
    TRIAL_REFERRAL_PRICE,
    CANCEL_DEADLINE_LABEL,
    DEFAULT_CANCEL_CONSENT_TEXT,
} from '../constants/pricing';

/**
 * 中央区・江東区（湾岸富裕層エリア）体験獲得キャンペーン共有定義モジュール
 *
 * LP・体験フォーム・LINE管理画面・計測リンクが同一の料金・URLパラメータ・訴求データを参照するためのSSoT。
 * 公開画面・公開文面のコンプライアンス基準（具体的公営プール施設名非掲載・事実に基づかない動画訴求禁止）に準拠。
 */

export {
    TRIAL_REGULAR_PRICE,
    TRIAL_REFERRAL_PRICE,
    CANCEL_DEADLINE_LABEL,
    DEFAULT_CANCEL_CONSENT_TEXT,
};

/** 湾岸エリアキャンペーン識別子 */
export const CHUO_CAMPAIGN_ID = 'chuo_wangan_2026';
export const KOTO_CAMPAIGN_ID = 'koto_wangan_2026';

export type ChuoKotoAreaSlug = 'chuo' | 'koto';

/** 中央区・江東区の実測稼働・供給データ */
export const CHUO_KOTO_AREA_STRENGTHS = {
    activeCoachCount: 9,
    lessonDurationMinutes: 60,
    cancelDeadlineLabel: CANCEL_DEADLINE_LABEL,
    chuoHeadlineSummary:
        '中央区対応コーチが9名在籍。勝どき・晴海・月島・日本橋・銀座など最寄駅近くの公営温水プールやマンション共用プール・ホテルプールへ入会金0円・交通費0円・指名料0円で出張いたします。',
    kotoHeadlineSummary:
        '江東区対応コーチが9名在籍。豊洲・有明・東雲・門前仲町・清澄白河など最寄駅近くの公営温水プールやマンション共用プールへ入会金0円・交通費0円・指名料0円で出張いたします。',
} as const;

/** 中央区エリア対応12主要駅リスト（タップで該当駅を引き継いで /trial へ遷移） */
export const CHUO_MAJOR_STATIONS = [
    '勝どき駅',
    '月島駅',
    '晴海周辺（勝どき・月島）',
    '日本橋駅',
    '銀座駅',
    '築地駅',
    '水天宮前駅',
    '人形町駅',
    '八丁堀駅',
    '茅場町駅',
    '東日本橋駅',
    '新富町駅',
] as const;

/** 江東区エリア対応12主要駅リスト（タップで該当駅を引き継いで /trial へ遷移） */
export const KOTO_MAJOR_STATIONS = [
    '豊洲駅',
    '有明駅',
    '東雲駅',
    '門前仲町駅',
    '清澄白河駅',
    '木場駅',
    '東陽町駅',
    '亀戸駅',
    '辰巳駅',
    '越中島駅',
    '森下駅',
    '住吉駅',
] as const;

/** /trial フォームでワンタップ選択できる湾岸エリア最寄駅ベース選択肢（具体施設名非掲載） */
export interface ChuoKotoQuickStationOption {
    label: string;
    stationValue: string;
    note: string;
}

export const CHUO_QUICK_STATION_OPTIONS: ChuoKotoQuickStationOption[] = [
    {
        label: '勝どき・晴海・月島周辺',
        stationValue: '中央区エリア（勝どき駅・晴海・月島駅周辺）',
        note: '湾岸タワーマンションの共用プール・近隣温水プールでの25m完泳や兄弟ペア指導に人気',
    },
    {
        label: '日本橋・水天宮前・人形町周辺',
        stationValue: '中央区エリア（日本橋駅・水天宮前駅・人形町駅周辺）',
        note: '放課後の進級テスト対策から大人の初心者・泳ぎ直しまで幅広く対応',
    },
    {
        label: '銀座・築地・八丁堀周辺',
        stationValue: '中央区エリア（銀座駅・築地駅・八丁堀駅周辺）',
        note: '平日午前・夜間の大人マンツーマンやホテルプールでのレッスンにも好アクセス',
    },
    {
        label: '中央区マンション共用プール希望',
        stationValue: '中央区エリア（マンション共用プール希望）',
        note: '居住者専用プール（規約で同伴指導可の施設）へ移動時間ゼロで出張いたします',
    },
    {
        label: '中央区（最寄駅・プールは相談して決めたい）',
        stationValue: '中央区エリア（最寄駅・プールは相談して決めたい）',
        note: 'ご自宅や学校から通いやすいお近くの温水プールを事務局がご提案',
    },
];

export const KOTO_QUICK_STATION_OPTIONS: ChuoKotoQuickStationOption[] = [
    {
        label: '豊洲・有明・東雲周辺',
        stationValue: '江東区エリア（豊洲駅・有明駅・東雲周辺）',
        note: '湾岸ファミリーの進級対策・25m完泳・兄弟やお友達ペア受講のご相談が多数',
    },
    {
        label: '門前仲町・清澄白河・木場周辺',
        stationValue: '江東区エリア（門前仲町駅・清澄白河駅・木場駅周辺）',
        note: '水慣れ・顔つけから大人の平日午前・週末泳ぎ直しまで柔軟に対応',
    },
    {
        label: '東陽町・亀戸・住吉周辺',
        stationValue: '江東区エリア（東陽町駅・亀戸駅・住吉駅周辺）',
        note: '最寄駅周辺の屋内温水プールで周囲を気にせず60分集中指導',
    },
    {
        label: '江東区マンション共用プール希望',
        stationValue: '江東区エリア（マンション共用プール希望）',
        note: '豊洲・有明などの共用プール（規約で同伴指導可の施設）へ移動ゼロで出張',
    },
    {
        label: '江東区（最寄駅・プールは相談して決めたい）',
        stationValue: '江東区エリア（最寄駅・プールは相談して決めたい）',
        note: 'ご自宅や通学経路に合わせて通いやすい近隣温水プールを事務局がご提案',
    },
];

export interface BuildChuoKotoTrialUrlOptions {
    station?: string;
    source?: string;
    medium?: string;
    content?: string;
}

/**
 * 中央区・江東区エリア向け体験予約フォームURL（UTM・キャンペーンパラメータ付き）を生成する
 */
export function buildChuoKotoTrialUrl(
    area: ChuoKotoAreaSlug,
    options: BuildChuoKotoTrialUrlOptions = {}
): string {
    const campaignId = area === 'chuo' ? CHUO_CAMPAIGN_ID : KOTO_CAMPAIGN_ID;
    const params = new URLSearchParams();
    params.set('area', area);

    if (options.station?.trim()) {
        params.set('station', options.station.trim());
    }

    params.set('campaign', campaignId);
    params.set('utm_source', options.source?.trim() || 'site');
    params.set('utm_medium', options.medium?.trim() || 'area_lp');
    params.set('utm_campaign', campaignId);

    if (options.content?.trim()) {
        params.set('utm_content', options.content.trim());
    }

    return `/trial?${params.toString()}`;
}

/**
 * LINEセグメント配信用の中央区・江東区体験予約完全URLを生成する
 */
export function buildChuoKotoLineBroadcastTrialUrl(
    area: ChuoKotoAreaSlug = 'chuo',
    baseUrl?: string
): string {
    const rawOrigin =
        baseUrl?.trim() ||
        process.env.NEXT_PUBLIC_APP_URL?.trim() ||
        process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
        'https://member.swim-partners.com';
    const origin = rawOrigin.replace(/\/+$/, '');
    const relativePath = buildChuoKotoTrialUrl(area, {
        source: 'line',
        medium: 'broadcast',
        content: `${area}_wangan_segment`,
    });
    return `${origin}${relativePath}`;
}

/** LINE管理画面用の中央区・江東区（湾岸エリア）強化配信テンプレート（最寄駅ベース・コンプライアンス準拠） */
export const CHUO_KOTO_LINE_BROADCAST_PRESET = {
    key: '中央区・江東区',
    title: '【中央区・江東区限定】勝どき・晴海・豊洲・日本橋周辺の温水＆共用プール体験のご案内',
    body: [
        '{{name}} 様',
        '',
        'スイムパートナーズ事務局です。',
        '',
        '現在、中央区（勝どき・晴海・月島・日本橋・銀座）および江東区（豊洲・有明・東雲・門前仲町・清澄白河）周辺にて、体験レッスンのご案内枠を拡充しております。',
        '',
        '■ 湾岸・都心エリアで選ばれる理由',
        '・中央区・江東区対応コーチが9名在籍しており、ご希望日時に合わせて調整可能',
        '・最寄駅周辺の屋内温水プールほか、マンション共用プール（同伴指導可の場合）やホテルプールへも出張対応',
        '・ご兄弟やお友達との2名ペア受講（2人目半額：体験9,000円／税込）や英語×水泳コースも受付中',
        '・入会金0円／コーチ交通費0円／指名料0円（体験レッスン 6,000円・税込／60分）',
        '',
        '「自宅マンションの共用プールで受けられるか相談したい」「25m完泳や進級テストに向けて短期集中で進めたい」なども、このLINEトークからそのままお尋ねいただけます。',
        '',
        '▼ 中央区・江東区の対応駅・体験予約はこちら',
        '{{trial_url}}',
    ].join('\n'),
} as const;
