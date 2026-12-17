import {
    TRIAL_REGULAR_PRICE,
    TRIAL_REFERRAL_PRICE,
    CANCEL_DEADLINE_LABEL,
    DEFAULT_CANCEL_CONSENT_TEXT,
} from '../constants/pricing';

/**
 * 品川エリア体験獲得キャンペーン（2026年冬〜春）共有定義モジュール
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

/** 品川エリアキャンペーン識別子 */
export const SHINAGAWA_CAMPAIGN_ID = 'shinagawa_winter_2026';

/** 公式サイトURL */
export const PUBLIC_OFFICIAL_SITE_URL = 'https://swim-partners.com';

/** 品川エリアの実測稼働・供給データ */
export const SHINAGAWA_AREA_STRENGTHS = {
    activeCoachCount: 9,
    lessonDurationMinutes: 60,
    cancelDeadlineLabel: CANCEL_DEADLINE_LABEL,
    headlineSummary:
        '品川エリア対応コーチが9名在籍。最寄駅近くの公営温水プールやマンション共用プール・ホテルプールへ入会金0円・交通費0円・指名料0円で出張いたします。',
} as const;

/** 品川エリア対応主要駅リスト（タップで該当駅を引き継いで /trial へ遷移） */
export const SHINAGAWA_MAJOR_STATIONS = [
    '大崎駅',
    '五反田駅',
    '大井町駅',
    '武蔵小山駅',
    '戸越銀座駅',
    '中延駅',
    '旗の台駅',
    '品川駅',
    '新馬場駅',
    '青物横丁駅',
    '天王洲アイル駅',
    '西大井駅',
] as const;

/** /trial フォームでワンタップ選択できる品川エリア最寄駅ベース選択肢（具体施設名非掲載） */
export interface ShinagawaQuickStationOption {
    label: string;
    stationValue: string;
    note: string;
}

export const SHINAGAWA_QUICK_STATION_OPTIONS: ShinagawaQuickStationOption[] = [
    {
        label: '大崎駅・五反田駅周辺',
        stationValue: '品川エリア（大崎駅・五反田駅周辺）',
        note: '小学生の進級テスト対策・クロール息継ぎのご相談が多いエリア',
    },
    {
        label: '大井町駅・新馬場駅周辺',
        stationValue: '品川エリア（大井町駅・新馬場駅周辺）',
        note: '水慣れ・顔つけから25m完泳まで段階的にサポート',
    },
    {
        label: '武蔵小山駅・戸越銀座駅周辺',
        stationValue: '品川エリア（武蔵小山駅・戸越銀座駅周辺）',
        note: '放課後や週末のお子様レッスン・2名同時受講も好評のエリア',
    },
    {
        label: '品川駅・天王洲アイル駅周辺',
        stationValue: '品川エリア（品川駅・天王洲アイル駅周辺）',
        note: 'マンション共用プールや近隣の温水施設での個別指導に対応',
    },
    {
        label: '品川エリア（最寄駅・プールは相談して決めたい）',
        stationValue: '品川エリア（最寄駅・プールは相談して決めたい）',
        note: 'ご自宅や学校から通いやすいお近くの温水プールを事務局がご提案',
    },
];

export interface BuildShinagawaTrialUrlOptions {
    station?: string;
    source?: string;
    medium?: string;
    content?: string;
}

/**
 * 品川エリア向け体験予約フォームURL（UTM・キャンペーンパラメータ付き）を生成する
 */
export function buildShinagawaTrialUrl(options: BuildShinagawaTrialUrlOptions = {}): string {
    const params = new URLSearchParams();
    params.set('area', 'shinagawa');

    if (options.station?.trim()) {
        params.set('station', options.station.trim());
    }

    params.set('campaign', SHINAGAWA_CAMPAIGN_ID);
    params.set('utm_source', options.source?.trim() || 'site');
    params.set('utm_medium', options.medium?.trim() || 'area_lp');
    params.set('utm_campaign', SHINAGAWA_CAMPAIGN_ID);

    if (options.content?.trim()) {
        params.set('utm_content', options.content.trim());
    }

    return `/trial?${params.toString()}`;
}

/**
 * LINEセグメント配信用の品川エリア体験予約完全URLを生成する
 */
export function buildShinagawaLineBroadcastTrialUrl(baseUrl?: string): string {
    const rawOrigin =
        baseUrl?.trim() ||
        process.env.NEXT_PUBLIC_APP_URL?.trim() ||
        process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
        'https://member.swim-partners.com';
    const origin = rawOrigin.replace(/\/+$/, '');
    const relativePath = buildShinagawaTrialUrl({
        source: 'line',
        medium: 'broadcast',
        content: 'shinagawa_segment',
    });
    return `${origin}${relativePath}`;
}

/** LINE管理画面用の品川エリア強化配信テンプレート（最寄駅ベース・コンプライアンス準拠） */
export const SHINAGAWA_LINE_BROADCAST_PRESET = {
    key: '品川エリア（温水プール体験）',
    title: '【品川エリア限定】最寄駅近くの温水プールで60分マンツーマン体験のご案内',
    body: [
        '{{name}} 様',
        '',
        'スイムパートナーズ事務局です。',
        '',
        '現在、品川エリア（大崎・五反田・大井町・武蔵小山・戸越・品川駅周辺）の屋内温水プールやマンション共用プールにて、体験レッスンのお申し込みを受け付けております。',
        '',
        '■ 受講しやすい安心ポイント',
        '・品川エリア対応コーチが9名在籍しており、ご希望日時に合わせて調整可能',
        '・最寄駅周辺のお近くの屋内温水プールをご案内（冬でも快適にご受講いただけます）',
        '・入会金0円／コーチ交通費0円／指名料0円（体験レッスン 6,000円・税込）',
        '',
        '「まずは自宅や学校の近くでどのプールが使えるか相談したい」という段階でも、このLINEトークからそのままお返事いただけます。',
        '',
        '▼ 品川エリアの対応駅・体験予約はこちら',
        '{{trial_url}}',
    ].join('\n'),
} as const;

export type ShinagawaLineBroadcastPatternKey =
    | 'area_preset'
    | 'past_single_reactivation'
    | 'referral_campaign';

export interface ShinagawaLineBroadcastPattern {
    key: ShinagawaLineBroadcastPatternKey;
    label: string;
    title: string;
    body: string;
}

/** 品川エリア向けLINEセグメント配信の3パターン定義（最寄駅ベース・コンプライアンス準拠） */
export const SHINAGAWA_LINE_BROADCAST_PATTERNS: Record<
    ShinagawaLineBroadcastPatternKey,
    ShinagawaLineBroadcastPattern
> = {
    area_preset: {
        key: 'area_preset',
        label: '港区・品川区クイックテンプレート（未申込友だち・エリア対象）',
        title: SHINAGAWA_LINE_BROADCAST_PRESET.title,
        body: SHINAGAWA_LINE_BROADCAST_PRESET.body,
    },
    past_single_reactivation: {
        key: 'past_single_reactivation',
        label: '品川エリア過去単発受講者向け（冬・新学期前の再受講案内）',
        title: '【品川エリア】冬でも快適な屋内温水プールでの継続・スポットレッスンご案内',
        body: [
            '{{name}} 様',
            '',
            'スイムパートナーズ事務局です。',
            '先日はレッスンをご受講いただきありがとうございました。',
            '',
            '冬の時期は「新学年や進級テストに向けて弱点だけ直したい」「25m完泳を目指したい」というご相談が増えるタイミングです。',
            '',
            '品川エリア（大崎・五反田・大井町・武蔵小山・戸越・品川駅周辺）には冬でも快適にご受講いただける屋内温水プールが複数あり、対応コーチのスケジュール枠にも現在空きがございます。',
            '',
            '再受講やスポットでのフォーム確認をご希望の際は、このLINEトークまたは下記フォームからお気軽にご相談ください。',
            '',
            '▼ 品川エリアの体験・ご相談フォームはこちら',
            '{{trial_url}}',
        ].join('\n'),
    },
    referral_campaign: {
        key: 'referral_campaign',
        label: 'お友達紹介3,500円キャンペーン案内',
        title: '【お友達紹介特典】品川エリア体験レッスン 特別優待3,500円のご案内',
        body: [
            '{{name}} 様',
            '',
            'いつもスイムパートナーズをご利用いただきありがとうございます。',
            '',
            '現在、お友達やごきょうだいが体験レッスン（通常6,000円）を【特別優待 3,500円（税込）】でご受講いただける「お友達紹介キャンペーン」を実施しております。',
            '',
            '品川区・目黒区・港区周辺の最寄駅近くで「水が苦手なお子様」や「進級テストでお悩みのお知り合い」がいらっしゃいましたら、ぜひ以下の体験案内ページをご共有ください。',
            '',
            '▼ お友達紹介での体験お申し込みはこちら',
            '{{trial_url}}',
        ].join('\n'),
    },
};
