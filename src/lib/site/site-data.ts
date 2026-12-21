/**
 * 公開サイト（swim-partners.com）全体の単一データソース
 * 表記ゆれ防止のため、料金・体験時間・連絡先・コーチ・FAQ・お客様の声・特商法・旧記事フォールバックを一元管理
 */
import { TRIAL_REGULAR_PRICE, CANCEL_DEADLINE_LABEL } from '@/lib/constants/pricing';

export const SITE_CONFIG = {
    brandName: 'Swim Partners',
    brandNameJa: 'スイムパートナーズ',
    companyName: 'SWIM PARTNERS',
    representativeName: '新吉 航大',
    email: 'info.swimpartners@gmail.com',
    businessHours: '9:00〜20:00',
    siteUrl: 'https://swim-partners.com',
    managerUrl: 'https://manager.swim-partners.com',
    instagramUrl: 'https://www.instagram.com/swim_partners/',
    lineUrl: 'https://lin.ee/qBxQj0v',
    ogImagePath: '/images/site/hero/fv-hero-kickboard-wide.jpg',
    heroImageUrl:
        'https://storage.googleapis.com/studio-design-asset-files/projects/M3aALAnGqe/s-2816x1536_fbd4c52e-84d3-4080-a7b6-0b308f470e39.webp',
    representativeImageUrl:
        'https://storage.googleapis.com/studio-design-asset-files/projects/M3aALAnGqe/s-1600x2400_v-frms_webp_12b52169-64bd-47ae-a694-4891275fe7cb.webp',
    trialDurationMinutes: 60,
    trialDurationLabel: '60分（休憩・着替え込み）',
    trialOfferSummary: '体験 6,000円・60分（休憩・着替え込み）',
    bookingReceptionLabel: '24時間Web受付（通常1〜3日以内に確定連絡）',
    trialPrice: TRIAL_REGULAR_PRICE,
    cancelDeadlineLabel: CANCEL_DEADLINE_LABEL,
} as const;

/**
 * LINE導線URL生成（既存の /go/line 計測エンドポイントを経由）
 */
export function buildLineCtaHref(params: {
    type: 'apply' | 'inquiry';
    pos: string;
    page?: string;
}): string {
    const query = new URLSearchParams({
        type: params.type,
        pos: params.pos,
    });
    if (params.page) {
        query.set('page', params.page);
    }
    return `/go/line?${query.toString()}`;
}

export interface MonthlyPlanItem {
    id: string;
    durationLabel: string;
    frequencyLabel: string;
    monthlyPrice: number;
    perLessonPrice: number;
    extraLessonPrice: number;
    transferRule: string;
    isPopular?: boolean;
    description: string;
}

export interface SpotPlanItem {
    id: string;
    durationLabel: string;
    price: number;
    isPopular?: boolean;
    description: string;
}

export const PRICING_DATA = {
    trial: {
        title: '初回限定 体験レッスン',
        price: TRIAL_REGULAR_PRICE,
        durationMinutes: 60,
        subtitle: 'レベルチェック・目標設定・上達の設計図提案まですべて込み',
        features: [
            '公営プール・マンション共用プール・ホテルのプール等でのマンツーマン指導（60分・休憩・着替え込み）',
            'コーチ交通費・施設利用料込み（ご自身の入場料のみ別途）',
            '体験後の無理な勧誘は一切なし',
        ],
    },
    guaranteePackage: {
        title: '25m完泳パッケージ',
        badge: 'SPECIAL',
        price: 120000,
        lessonsCount: 12,
        perLessonPrice: 10000,
        guaranteeText:
            '12回で25m完泳が難しい場合、最終レッスンから1ヶ月以内に最大3回（30,000円相当）の補講を無償提供',
        conditionText:
            '※体験レッスン時の事前診断で「全12回＋補講3回」で完泳可能と判断した場合のみご案内する特別プランです。',
        afterNote: '終了後の特別継続優待プランもご用意しています。',
    },
    monthlyPlans: [
        {
            id: 'monthly-60-1',
            durationLabel: '60分コース',
            frequencyLabel: '月1回',
            monthlyPrice: 10000,
            perLessonPrice: 10000,
            extraLessonPrice: 10000,
            transferRule: '翌月末まで1回振替可',
            description: '月1回ペースで無理なく続けたい方向け（入会金・年会費0円／システム管理費なし）',
        },
        {
            id: 'monthly-60-2',
            durationLabel: '60分コース',
            frequencyLabel: '月2回',
            monthlyPrice: 19000,
            perLessonPrice: 9500,
            extraLessonPrice: 9500,
            transferRule: '翌月末まで1回振替可',
            description: '隔週ペースで無理なく基礎を定着させたい方向け',
        },
        {
            id: 'monthly-60-4',
            durationLabel: '60分コース',
            frequencyLabel: '月4回',
            monthlyPrice: 36000,
            perLessonPrice: 9000,
            extraLessonPrice: 9000,
            transferRule: '翌月末まで2回振替可',
            isPopular: true,
            description: '週1回ペースで進級・完泳を最短達成する一番人気プラン',
        },
        {
            id: 'monthly-90-2',
            durationLabel: '90分コース',
            frequencyLabel: '月2回',
            monthlyPrice: 27000,
            perLessonPrice: 13500,
            extraLessonPrice: 13500,
            transferRule: '翌月末まで1回振替可',
            description: '1回あたりじっくり練習時間を確保したい方向け',
        },
        {
            id: 'monthly-90-4',
            durationLabel: '90分コース',
            frequencyLabel: '月4回',
            monthlyPrice: 52000,
            perLessonPrice: 13000,
            extraLessonPrice: 13000,
            transferRule: '翌月末まで2回振替可',
            description: '競技力向上・4泳法習得を集中的に進めたい方向け',
        },
    ] as MonthlyPlanItem[],
    spotPlans: [
        {
            id: 'spot-60',
            durationLabel: '60分コース',
            price: 10000,
            isPopular: true,
            description: '進級テスト直前対策やワンポイント矯正に最適',
        },
        {
            id: 'spot-90',
            durationLabel: '90分コース',
            price: 14000,
            description: '複数泳法のチェックやじっくりフォーム修正に',
        },
        {
            id: 'spot-120',
            durationLabel: '120分コース',
            price: 18000,
            description: '長距離・トライアスロン・集中的な課題克服に',
        },
    ] as SpotPlanItem[],
    spotSystemFeeYearly: 3300,
    pairDiscountNote: '2名同時受講（兄弟・親子・ご友人）の場合、2人目の受講料が半額になります。',
    includedItems: [
        'マンツーマン指導料',
        '担当コーチの出張交通費',
        '担当コーチの施設利用料（※マンション共用プール・ホテルプール等でコーチ施設利用料が1,000円を超える場合は超過分または実費を別途申し受けます）',
    ],
    excludedItems: [
        '受講者ご自身の施設入場料（公営プールは300〜600円程度）',
        '単発会員のみシステム管理費（年額 3,300円・税込／※初回体験のみで終了される場合は不要、途中退会時の返金不可）',
    ],
    paymentRules: [
        'お支払い方法は各種クレジットカード決済のみ（オンライン決済／銀行振込には対応しておりません）。',
        '体験レッスンは日程・コーチ確定後に事前決済、月会費プランは毎月5日前後に自動決済、単発利用プランはご利用翌月の5日前後に決済いたします。',
        '月額プランの退会は最終受講月（退会希望月）の20日まで、休会・プラン変更は変更希望月の前月20日までにご連絡ください（最低契約期間の縛りや解約違約金はありません）。',
        `キャンセル・日時変更は${CANCEL_DEADLINE_LABEL}まで無料（振替対応）。それ以降のキャンセルは100%消化扱いとなります。`,
        '振替有効期限は翌月末まで（月1回・月2回プランは月1回まで、月4回プランは月2回まで）。振替確定後の再変更はできません（在籍中のみ有効）。',
    ],
    competitorComparison: [
        { item: '入会金', self: '0円', compA: '11,000円', compB: '5,500円', highlight: false },
        { item: 'コーチ交通費', self: '0円（込み）', compA: '1,400円/回〜', compB: '0円', highlight: false },
        { item: 'コーチ施設利用料', self: '0円（原則込み）', compA: '別途実費', compB: '0円', highlight: false },
        { item: '年会費・管理費', self: '0円（※単発のみ年3,300円）', compA: '0円', compB: '5,500円', highlight: false },
        { item: '初回総額（月4回・60分）', self: '36,000円', compA: '49,400円', compB: '40,700円', highlight: true },
    ] as { item: string; self: string; compA: string; compB: string; highlight?: boolean }[],
} as const;

export interface CoachProfile {
    id: string;
    name: string;
    nameRomaji?: string;
    role: string;
    experience: string;
    bio: string;
    specialties: string[];
    areas: string[];
    imageUrl: string;
    isRepresentative?: boolean;
}

export const COACHES: CoachProfile[] = [
    {
        id: 'shinyoshi-kodai',
        name: '新吉 航大',
        nameRomaji: 'SHINYOSHI KODAI',
        role: '代表コーチ',
        experience: '水泳指導歴 10年',
        bio: 'ジュニア選手コースの指導から、オーシャンスイム・トライアスロン、水への恐怖心克服まで幅広いフィールドで指導経験を積む。「なぜ泳げないのか」を物理・生体力学的視点から分かりやすく言語化し、恐怖心や恥ずかしさを取り除きながら最短で上達へ導きます。',
        specialties: ['初心者・水恐怖症克服', 'ジュニア進級対策', '4泳法フォーム矯正', 'トライアスロン・OWS'],
        areas: ['東京都全域（品川・目黒・渋谷・世田谷・港区中心）', '神奈川県（川崎・横浜）', '千葉県（浦安・市川）'],
        imageUrl:
            'https://storage.googleapis.com/studio-design-asset-files/projects/M3aALAnGqe/s-1600x2400_v-frms_webp_12b52169-64bd-47ae-a694-4891275fe7cb.webp',
        isRepresentative: true,
    },
    {
        id: 'noguchi-takaaki',
        name: '野口 敬明',
        role: '専任シニアコーチ',
        experience: '水泳指導歴 34年',
        bio: '34年の豊富な指導経験を活かし、基本動作の徹底からお客様一人ひとりのご希望に沿ったカリキュラムまで幅広く指導。「楽しく、分かりやすく」をモットーに、お子様からシニアの方まで安心感のあるレッスンを提供します。',
        specialties: ['基礎水慣れ〜4泳法', 'シニアの健康水泳', 'ペースに合わせた丁寧指導'],
        areas: ['川崎市全域', '横浜市中区・西区・港北区など中心部', '世田谷区・目黒区・大田区・中野区・新宿区', '千葉県浦安市周辺'],
        imageUrl:
            'https://storage.googleapis.com/studio-design-asset-files/projects/M3aALAnGqe/s-5365x3017_v-frms_webp_f0889daa-bf66-4561-842a-8f79c28a4ff4.jpg',
    },
    {
        id: 'okano-kota',
        name: '岡野 洸太',
        role: '専任コーチ',
        experience: '水泳指導歴 10年',
        bio: '水が怖いお子様、スクールでの泳法指導に伸び悩んでいるお子様、大人になって初めて水泳を始める方まで幅広くサポート。一人ひとりの小さな成功体験を積み重ねながら、自信と泳力を引き出します。',
        specialties: ['水恐怖症克服', 'ジュニア4泳法・進級テスト', '大人の基礎クロール'],
        areas: ['府中市・調布市・小金井市', '世田谷区・目黒区・渋谷区・品川区', '北区・杉並区・練馬区・新宿区（※その他相談可）'],
        imageUrl:
            'https://storage.googleapis.com/studio-design-asset-files/projects/M3aALAnGqe/s-4383x2466_v-frms_webp_e9c7e80c-22bb-45d1-9938-e53e71454eb2.jpg',
    },
    {
        id: 'nishimura-arisa',
        name: '西村 アリサ',
        role: '専任コーチ',
        experience: '初心者・女性指導スペシャリスト',
        bio: '初心者の方、水に苦手意識がある方を全力でサポートいたします。「できるか不安…」という気持ちに寄り添い、お客様のペースに合わせて楽しく笑顔の絶えないレッスンをお届けします。',
        specialties: ['水慣れ・顔つけ', '女性・初心者サポート', 'お子様のはじめての水泳'],
        areas: ['品川区', '目黒区', '新宿区（※その他エリアは要相談）'],
        imageUrl:
            'https://storage.googleapis.com/studio-design-asset-files/projects/M3aALAnGqe/s-8641x4860_v-frms_webp_e8451a7a-eaf8-4d4c-82f1-0e8f7b7b45cd.jpg',
    },
    {
        id: 'murai-natsuki',
        name: '村井 夏記',
        role: '専任コーチ',
        experience: '成人後4泳法習得・ロジカル指導',
        bio: '21歳から本格的に水泳を始め、大人になってから4泳法を習得。自身も泳げない時期を経験しているからこそ、つまずくポイントに深く共感し、「なぜ泳げないのか」をロジカルに説明します。',
        specialties: ['大人の泳ぎ直し', 'ロジカルなフォーム分析', '呼吸・姿勢改善'],
        areas: ['目黒区・世田谷区・渋谷区・大田区', '横浜市', '川崎市'],
        imageUrl:
            'https://storage.googleapis.com/studio-design-asset-files/projects/M3aALAnGqe/s-4768x2682_v-frms_webp_76d7766e-bf87-4ade-8356-b47c5e412688.jpg',
    },
];

export interface FaqItem {
    question: string;
    answer: string;
}

export interface FaqCategoryGroup {
    id: string;
    label: string;
    items: FaqItem[];
}

export const FAQ_CATEGORIES: FaqCategoryGroup[] = [
    {
        id: 'kids',
        label: 'お子様のレッスンについて',
        items: [
            {
                question: '子どもは何歳から受講できますか？',
                answer: 'おおむね3歳〜4歳頃（おむつが外れ、公営プールの利用規定を満たすお子様）から高校生まで幅広く対応しています。年齢や発達段階に合わせて無理のない目標からスタートします。',
            },
            {
                question: '集団のスイミングスクールを嫌がって泣いてしまいます。大丈夫ですか？',
                answer: 'はい、そういったお子様こそマンツーマン指導が最適です。集団の騒がしさや待ち時間への不安がなく、専任コーチが1対1でペースを合わせるため、初回体験から笑顔で水に入れるようになるケースが多数あります。',
            },
            {
                question: '同じ級で何か月も進級テストに落ち続けています。対策できますか？',
                answer: 'はい、進級テスト不合格の原因（息継ぎ時の頭の上がり、キック時の膝の曲がりなど）をピンポイントで特定し修正します。集団スクールと併用して単発・短期で苦手項目だけを克服されるお子様も多くいらっしゃいます。',
            },
            {
                question: '水が怖くて顔つけや潜ることができません。',
                answer: '無理に顔をつけさせることは一切いたしません。肩まで浸かる練習や口での息吐き遊びなど、お子様が「できた！」と感じられるスモールステップで恐怖心を取り除きます。',
            },
            {
                question: 'コーチとの相性が合わなかった場合、交代は可能ですか？',
                answer: '可能です。事務局へLINEでお知らせいただければ、お子様の性格や目的に合った別コーチへの変更・調整を迅速に行います。',
            },
            {
                question: '親の見学や、自宅（お風呂など）での練習方法も教えてもらえますか？',
                answer: 'はい、公営プールの観覧席からのご見学が可能です（施設規定に準じます）。レッスン後には、ご家庭のお風呂でできる呼吸練習や陸上での簡単な復習ポイントもお伝えしています。',
            },
            {
                question: '全くの初心者からでも個人レッスンを受けてよいのでしょうか？',
                answer: 'もちろんです。変な癖がつく前の初心者段階からマンツーマンで正しい姿勢と呼吸を身につけることで、その後の上達スピードが格段に早くなります。',
            },
            {
                question: '私立・国立小学校のプール授業や体育対策にも対応していますか？',
                answer: 'はい、学校ごとの水泳授業カリキュラムや検定基準（平泳ぎ25m・50m、飛び込み、着衣泳の基礎など）に合わせたオーダーメイド指導を行っています。',
            },
            {
                question: '兄弟・姉妹やお友達と一緒に2名で受講できますか？',
                answer: 'はい、2名同時受講に対応しています。2人目のレッスン料が半額になるため、ご兄弟でのご利用に大変好評です（安全面から水慣れ状況に応じてご案内します）。',
            },
            {
                question: '発達障害の傾向やグレーゾーンがあり、集団での指示が通りにくいです。',
                answer: '1対1の静かなコミュニケーション環境で、視覚的な見本や短い言葉かけを使いながらその子のペースに合わせて指導します。事前のヒアリングで配慮事項をお聞かせください。',
            },
            {
                question: '選手コースや育成コース向けのフォーム矯正・タイム短縮にも対応していますか？',
                answer: '対応可能です。競技経験・選手指導経験を持つコーチが、キャッチやリカバリー、ターン・スタートの細かなフォーム改善をサポートします。',
            },
            {
                question: 'スイミングで「センスのある子」や上達が早い子にはどんな特徴がありますか？運動が苦手でも泳げるようになりますか？',
                answer: '水泳の上達が早いお子様には「水中で力を抜いて浮く感覚（脱力・ストリームライン）」「鼻や口から自然に息を吐く習慣」「コーチのアドバイスを1つずつ試す集中力」といった共通点があります。これらは生まれつきの才能ではなく正しい順序で誰でも身につけられる技術のため、運動が苦手なお子様でも1対1でつまずきを分解すれば着実に25m完泳へ近づけます。',
            },
            {
                question: '大手スイミングスクール（イトマン等）で進級が早い子との違いは何ですか？進級テスト対策だけのスポット受講も可能ですか？',
                answer: '大手スクールでスムーズに進級するお子様は、テストの合格基準（姿勢の水平維持・息継ぎ時の頭の高さ・キックの軌道など）を的確に捉えて反復できている点が共通しています。集団レッスンでは1人あたりの指導時間が限られるため、進級テスト前の単発・短期マンツーマン併用で不合格原因をピンポイントに修正し、一気に合格をつかむお子様が多くいらっしゃいます。',
            },
        ],
    },
    {
        id: 'adult',
        label: '大人のレッスンについて',
        items: [
            {
                question: 'ジムの集団レッスンは周りの目が恥ずかしくて行きづらいのですが…',
                answer: '公営プールの一般コース（または個人利用レーン）を使い、コーチと1対1で落ち着いて練習できるため、周囲の視線を気にせずご自身の課題に集中できます。20代〜70代の「泳ぎ直し」「全くの初心者」の方も多く通われています。',
            },
            {
                question: '膝や腰に持病・痛みがあるのですが受講できますか？',
                answer: '事前に痛みのある部位や医師からの留意事項をお伺いしたうえで、関節に負担をかけない水中ウォーキングや脱力重視のフォームをご提案します。無理な負荷は一切かけません。',
            },
            {
                question: 'トライアスロンやオープンウォータースイミング（OWS）の対策もできますか？',
                answer: 'はい。代表コーチをはじめ競技経験豊富なスタッフが、長距離でも疲れにくい省エネクロール、ヘッドアップ呼吸、ペース配分などを実践的に指導いたします。',
            },
            {
                question: '大人になってから水泳を始めましたが、バタ足が全く進みません。何が原因で、どうやって改善できますか？',
                answer: '大人のバタ足が進まない最大の原因は「膝が深く曲がって自転車こぎになっている」「足首が硬く足の甲で水を押せていない」「上半身に力が入り腰が沈んでいる」の3点です。マンツーマン指導では、股関節からムチのように動かすキック動作と水面近くで水平姿勢を保つ呼吸バランスを60分で段階的に修正し、力を抜いてもスッと前に進む感覚を体感いただけます。',
            },
            {
                question: '平泳ぎの「あおり足」が直りません。マンツーマンレッスンで矯正できますか？',
                answer: 'はい、矯正可能です。あおり足（片足だけ外や横へ蹴り出してしまい、左右非対称になる動き）は、股関節の硬さや足首を反らすタイミングのズレ、横向きになる体の癖が原因で起こります。壁キックや片足ずつのドリルで「足首を曲げて足の裏と内側で水を挟み込む」正しい軌道を1対1で確認することで、大人・お子様ともに短期間でスムーズな平泳ぎキックへ改善できます。',
            },
            {
                question: '平泳ぎのキックを打っても前に進まず、その場で止まってしまいます。コツはありますか？',
                answer: '平泳ぎのキックで前に進まない場合、①膝を胸の方へ引きつけすぎて水の抵抗を大きくしている、②足首が伸びたまま蹴ってしまい水を後ろへ押せていない、③蹴り終わった後に両足を揃えて伸びる（グライド）時間がない、のいずれかが原因であるケースがほとんどです。かかとをお尻へ引きつける引き足と「蹴って→揃えて→伸びる」リズムを個別指導で整えることで、一蹴りでしっかり進むようになります。',
            },
        ],
    },
    {
        id: 'system',
        label: 'システム・お支払いについて',
        items: [
            {
                question: '支払い方法と引き落としのタイミングを教えてください。',
                answer: '各種クレジットカード決済のみに対応しております（銀行振込不可）。体験レッスンは日程・コーチ確定後に事前決済、月会費プランは毎月5日前後に自動決済、単発プランはご利用翌月の5日前後に決済されます。',
            },
            {
                question: '退会・休会・プラン変更や、単発会員のシステム管理費について教えてください。',
                answer: '月額プランの退会は最終受講月（退会希望月）の20日まで、休会・プラン変更は変更希望月の前月20日までに退会フォーム・公式LINEまたはメールでご連絡ください（21日以降のお申し出は翌月末退会／翌々月からの適用となります。最低契約期間の縛りや解約違約金はありません）。単発利用プランのみ年額3,300円（税込）のシステム管理費がかかりますが、初回体験のみで終了される場合は不要です（途中退会時の返金不可）。',
            },
            {
                question: '急な仕事や体調不良でキャンセル・日程変更したい場合はどうなりますか？',
                answer: `レッスン開始の${CANCEL_DEADLINE_LABEL}まではキャンセル料無料で振替が可能です。それ以降のキャンセルは原則1回分消化（キャンセル料100%）となりますが、急病等やむを得ない場合は個別にご相談ください。`,
            },
            {
                question: '入会金・事務手数料・コーチの交通費は本当にかかりませんか？',
                answer: '入会金・年会費は0円です。コーチの出張交通費および通常の施設利用料もレッスン料金に含まれています（※コーチ施設利用料が1,000円を超える施設のみ別途、また単発会員のみ年額3,300円のシステム管理費がかかります）。',
            },
        ],
    },
    {
        id: 'safety',
        label: '安全・環境・場所について',
        items: [
            {
                question: '指定のプールはありますか？どのプールを使えますか？',
                answer: '特定の指定施設はなく、東京・神奈川・千葉・埼玉・大阪・兵庫のお近くの公営温水プールをはじめ、ご自宅のマンション共用プールやホテルのプール、ご利用可能なスポーツ施設へコーチが出張します（※管理規約・施設規定で外部コーチの同伴指導が可能な施設に限ります）。ご希望の最寄駅や施設を公式LINEでご相談ください。',
            },
            {
                question: '万が一のケガや事故に対する保険には加入していますか？',
                answer: 'はい。指導中の不測の事態に備え、賠償責任保険・指導者保険に加入するとともに、安全確認と無理のない指導徹底を最優先としています。',
            },
            {
                question: '自宅マンションの共用プールやホテルのプール、契約ジムへの出張は可能ですか？',
                answer: 'はい、マンション管理規約やホテル・施設の規定で「外部コーチの同伴利用・指導」が許可されている施設であれば出張可能です。事前に施設側へ同伴利用の可否とビジター利用料をご確認のうえ、公式LINEよりご相談ください（※コーチ施設利用料が1,000円を超える場合は超過分または実費を別途申し受けます）。',
            },
            {
                question: '公営プールの「営利指導禁止」ルールに抵触しませんか？',
                answer: '施設によって個人指導や同行指導の可否・利用申請ルールが異なります。Swim Partnersでは各自治体の規定や許可施設（事前申請を含む）を確認のうえ、ルールを遵守して運営しています。',
            },
            {
                question: 'レッスン中の動画撮影や動画カルテの送付はありますか？',
                answer: '通常の公営プールでのレッスンでは、施設規約上カメラ・スマートフォンでの撮影が禁止されているため、動画カルテの標準付帯はありません。専任コーチが1対1で実演とわかりやすい言語解説によりフォーム改善を行います。なお、撮影可能なプール施設をオプションとしてご利用いただく場合に限り、動画撮影によるフォーム確認に対応可能です（ご希望の方は事前に公式LINEよりご相談ください）。',
            },
        ],
    },
];

/**
 * トップページ・地域ページ共通の主要FAQ（全7問）
 * 体験時間（60分・休憩・着替え込み）・予約受付（24時間Web受付・通常1〜3日以内に確定連絡）・施設名非掲載を統一管理
 */
export const COMMON_FEATURED_FAQS: FaqItem[] = [
    {
        question: '水が怖い・集団レッスンを嫌がる子どもや、全く泳げない初心者でも大丈夫ですか？',
        answer:
            'はい、全く問題ございません。スイムパートナーズは完全1対1の初心者専門レッスンのため、無理に顔をつけさせたり厳しく追い込んだりすることは一切ありません。まずは水に慣れるスモールステップから、お子様や大人のペースに寄り添って伴走します。',
    },
    {
        question: '担当コーチの性別や人柄が不安です。女性コーチの希望や交代相談はできますか？',
        answer:
            'はい、女性コーチのご希望や万が一のコーチ交代のご相談も承っております。在籍コーチは「穏やかで論理的・丁寧な指導」を徹底しており、公式LINEから事前のご希望や受講後の変更相談もいつでも可能です。',
    },
    {
        question: 'レッスン料金以外に追加費用（交通費・入会金・年会費）はかかりますか？',
        answer:
            '入会金・年会費は0円で、担当コーチの出張交通費および通常の施設利用料もレッスン料金に含まれています。受講者様ご自身のプール入場料（300〜600円程度）と、単発スポット会員のみシステム管理費（年額3,300円・税込）を別途ご負担いただく明朗会計です（※コーチ施設利用料が1,000円を超える施設のみ超過分実費）。',
    },
    {
        question: '公共のプールで個人レッスンを受けてもマナーやルール上問題ありませんか？',
        answer:
            'はい、各施設のルールを遵守し安全とマナーに配慮して実施しております。お近くの公営プールやご指定の施設ごとに定められた個人指導・同伴利用の許可基準を確認したうえで、周囲の利用者様の妨げにならないよう配慮して指導を行います。また、ご自宅のマンション共用プールやホテルのプールへの出張も、管理規約・施設規定で外部コーチの同伴利用が許可されている範囲にて対応しております。',
    },
    {
        question: '体験レッスン当日の持ち物は何が必要ですか？',
        answer:
            '水着・スイムキャップ・ゴーグル・タオル、およびご自身のプール入場料をご持参ください。お近くの公営プールの多くでスイムキャップ着用が必須となっておりますので、お忘れのないようご準備ください。',
    },
    {
        question: '体験レッスン後に強引な勧誘や営業はありませんか？',
        answer: `体験後の強引な勧誘や営業は一切行っておりません。まずは${SITE_CONFIG.trialPrice.toLocaleString()}円・${SITE_CONFIG.trialDurationLabel}の体験レッスンでコーチとの相性や指導の分かりやすさをお確かめいただき、ご納得いただけた場合のみ継続プランをご案内いたします。ご予約は${SITE_CONFIG.bookingReceptionLabel}にて承っております。`,
    },
    {
        question: '急な予定変更や体調不良でキャンセル・振替できますか？',
        answer: `はい、${FAQ_CATEGORIES[2].items[2].answer}`,
    },
];

export interface SiteVoiceItem {
    id: string;
    slug: string;
    legacyStudioPath: string;
    customerLabel: string;
    category: 'junior' | 'adult';
    rating: number;
    title: string;
    summary: string;
    bodyMd: string;
    areaLabel: string;
}

export const DEFAULT_SITE_VOICES: SiteVoiceItem[] = [
    {
        id: 'voice_1',
        slug: 'EIvuAl6c',
        legacyStudioPath: '/zUHb45xV-1/EIvuAl6c',
        customerLabel: '30代女性（大人レッスン）',
        category: 'adult',
        rating: 5,
        title: '２回のレッスンでクロールが泳げました。',
        summary:
            '分かりやすい指導と温かいフィードバックで2回でクロールを習得。自宅近くの公営プールで受けられ、クレジットカード決済にも対応していてとても助かりました。',
        bodyMd: `## ご受講のきっかけ
自己流でプールに通っていましたが、息継ぎのたびに水が口に入ってしまい、10mも続かない状態でした。ジムのグループレッスンは周囲の目が気になり、思い切ってマンツーマンに申し込みました。

## レッスンを受けてみて
初回の体験レッスンで「息を吐ききれていないこと」と「頭を上げすぎていること」を的確に指摘してもらい、その場で楽に浮く感覚が分かりました。2回目のレッスンが終わる頃には、力まずに25mクロールを完泳できて感動しました。

## これから始める方へ
自宅近くの公営プールまで来ていただけるうえ、LINEでの日程調整やクレジットカード決済もスムーズで、忙しい社会人でも無理なく続けられます。`,
        areaLabel: '東京都（品川・目黒エリア）',
    },
    {
        id: 'voice_2',
        slug: 'wREE5FEm',
        legacyStudioPath: '/zUHb45xV-1/wREE5FEm',
        customerLabel: '20代男性（大人レッスン）',
        category: 'adult',
        rating: 5,
        title: '自分に合わせて適切な指導をしていただけた',
        summary:
            '60分×4回を受講。事務局・コーチのレスポンスが早く丁寧で日程調整も柔軟。自分のペースに合わせた指導で、クロールと平泳ぎが少しずつ泳げるようになりました。',
        bodyMd: `## ご受講のきっかけ
大人になってから基礎から泳げるようになりたくて受講しました。仕事のシフトが不規則なため、固定曜日のスクールに通えないのが悩みでした。

## レッスンを受けてみて
60分×4回のコースで受講しました。LINEでのレスポンスがとても早く、都合に合わせて柔軟に日程とプールを調整していただけたのが大きな決め手です。レッスン中も自分の体力と理解度に合わせて段階的に教えてくださり、クロールと平泳ぎの基礎がしっかり身につきました。`,
        areaLabel: '東京都23区',
    },
    {
        id: 'voice_3',
        slug: 'QgoCiazh',
        legacyStudioPath: '/zUHb45xV-1/QgoCiazh',
        customerLabel: '小学生のお子様（保護者様）',
        category: 'junior',
        rating: 5,
        title: '自信がついたようで本当にお願いしてよかった',
        summary:
            '集団スクールでは幼児クラスからのスタートになるところ個別指導を選択。体験時は息継ぎができませんでしたが泳げるようになり、終始笑顔の指導で子どもに自信がつきました。',
        bodyMd: `## ご受講のきっかけ
小学生になってから集団スイミングに入ろうとしましたが、経験不足のため幼児クラスと同じスタートになると言われ、本人も恥ずかしがったため個別指導を探しました。

## レッスンを受けてみて
体験の時点では顔を上げる息継ぎが全くできませんでしたが、コーチが終始笑顔で優しく声をかけてくださったおかげで、楽しみながらコツを掴み、自分で泳げるようになりました。何より「ぼくも泳げる！」と子ども自身に自信がついたのが一番の収穫です。`,
        areaLabel: '東京都・神奈川県エリア',
    },
    {
        id: 'voice_4',
        slug: 'fbi7NyEJ',
        legacyStudioPath: '/zUHb45xV-1/fbi7NyEJ',
        customerLabel: '小学生のお子様（進級対策）',
        category: 'junior',
        rating: 5,
        title: '半年止まっていた進級テストに一発で合格できました',
        summary:
            '大手スクールで6ヶ月間同じ級で足踏みしていましたが、個人レッスンでキックと呼吸のタイミングを直してもらった直後のテストで無事に合格できました。',
        bodyMd: `## ご受講のきっかけ
毎月テストのたびに悔し泣きをしており、親としてもどう声をかけてよいか分からず、1回だけでもプロに見てほしいと思い体験を申し込みました。

## レッスンを受けてみて
普段の集団レッスンでは気づけなかった「呼吸の瞬間に足が止まっている癖」をその場で見抜いてもらい、意識するポイントを1つに絞って練習しました。その週の進級テストで見事合格でき、本人も大喜びでした。`,
        areaLabel: '世田谷・杉並エリア',
    },
    {
        id: 'voice_5',
        slug: 'SgVLtefx',
        legacyStudioPath: '/zUHb45xV-1/SgVLtefx',
        customerLabel: '40代男性（トライアスロン準備）',
        category: 'adult',
        rating: 5,
        title: '50mで息が上がっていたのが、楽に連続泳ができるように',
        summary:
            '力任せに泳いでいたフォームを見直し、腕を伸ばして体重を乗せるグライドの感覚を習得。心拍数が安定し、長距離がぐっと楽になりました。',
        bodyMd: `## ご受講のきっかけ
トライアスロン挑戦に向けてスイムの練習を始めましたが、力みすぎてすぐ息が苦しくなっていました。

## レッスンを受けてみて
腕を速く回すことではなく、ストリームラインとローリングのタイミングを整えるだけで驚くほど楽に進むようになりました。的確なフォーム分析と言語フィードバックのおかげで自主練の質も上がりました。`,
        areaLabel: '横浜・川崎エリア',
    },
];

export const ARTICLE_CATEGORIES = [
    { slug: 'blog', label: 'ブログ・上達コラム' },
    { slug: 'casestudy', label: '指導事例・ビフォーアフター' },
    { slug: 'news', label: 'お知らせ' },
    { slug: 'guide', label: '初めての方・ガイド' },
] as const;

export const ARTICLE_TAGS = [
    { slug: 'adult', label: '大人向け' },
    { slug: 'beginner', label: '初心者' },
    { slug: 'elementary', label: '小学生向け' },
    { slug: 'school-pool', label: 'プール授業対策' },
    { slug: '25m-complete', label: '25m完泳' },
    { slug: 'junior', label: 'ジュニア' },
    { slug: 'breaststroke', label: '平泳ぎ' },
    { slug: 'crawl', label: 'クロール' },
    { slug: 'form-improvement', label: 'フォーム改善' },
    { slug: 'water-phobia', label: '水恐怖症克服' },
    { slug: 'private-lesson', label: '個人レッスン' },
    { slug: 'diet', label: 'ダイエット・健康' },
    { slug: 'school-exam', label: '進級・検定対策' },
    { slug: 'english-swim', label: '英語×水泳' },
] as const;

export interface LegacyArticleStub {
    slug: string;
    title: string;
    keyword: string;
    categorySlug: string;
    tags: string[];
    metaDescription: string;
    bodyMarkdown: string;
    publishedAt: string;
}

/**
 * Studioのサイトマップに存在していた全30記事スラッグのフォールバック定義
 * DBに同一スラッグの記事が存在する場合はDB側が優先される
 */
export const LEGACY_STUDIO_ARTICLE_STUBS: LegacyArticleStub[] = [
    {
        slug: 'breaststroke-kick',
        title: '【平泳ぎのキックが進まない人へ】あおり足を直してひと蹴りで伸びる3つのコツ',
        keyword: '平泳ぎ キック コツ',
        categorySlug: 'blog',
        tags: ['breaststroke', 'beginner', 'form-improvement'],
        metaDescription: '平泳ぎのキックで進まない原因の多くは「足首の返し」と「膝の開きすぎ」にあります。個人指導コーチが即効で直せる3つの練習法を解説します。',
        bodyMarkdown: `## 平泳ぎで進まない最大の原因は「あおり足」\n\n平泳ぎのキックは、足先だけで水を蹴ろうとすると膝が外に開きすぎたり、左右非対称の「あおり足」になって水の抵抗が大きくなります。\n\n### 1. 足首を90度に曲げて「足の裏」で水を捉える\n引きつけたあとに足首を横に返す（フレックス）ことで、足の裏と内ふくらはぎ全体で後ろに水を押し出せます。\n\n### 2. 膝の幅は肩幅より狭く保つ\n太ももをお腹側に引きすぎず、かかとをお尻に近づける意識を持つと、蹴り出しの抵抗が激減します。\n\n### 3. 蹴ったあとは2秒間ストリームラインで伸びる\n連続して足を動かさず、蹴り終わったあとに体を一直線にしてグライド（伸び）の時間を確保することがスピードアップの近道です。`,
        publishedAt: '2026-08-15T09:00:00.000Z',
    },
    {
        slug: 'crawl-breathing',
        title: 'クロールの息継ぎで水を飲んでしまう原因と、楽に呼吸できるフォームの作り方',
        keyword: 'クロール 息継ぎ コツ',
        categorySlug: 'blog',
        tags: ['crawl', 'beginner', 'adult'],
        metaDescription: 'クロールの息継ぎで苦しくなる・沈んでしまう方へ。顔を上げずに「片目だけ水面に出す」呼吸テクニックと水中での息の吐き方を徹底解説。',
        bodyMarkdown: `## 息継ぎで苦しくなる理由は「吸いすぎ」と「頭の上げすぎ」\n\nクロールの呼吸で水を飲んでしまう方のほとんどが、水中で息を吐ききれておらず、水面で前を向いて大きく息を吸おうとしています。\n\n### 1. 水中で鼻と口からゆっくり息を吐ききる\n顔が水面を向いた瞬間に「パッ」と吸えるよう、水中では常に一定のペースで息を吐き続けます。\n\n### 2. 前に伸ばした腕の肩に「こめかみ」を乗せる\n頭を持ち上げると腰と足が沈みます。伸ばした腕に耳をつけたまま体ごと横を向くローリングを意識しましょう。`,
        publishedAt: '2026-08-20T09:00:00.000Z',
    },
    {
        slug: 't7wMePE8',
        title: '子どもの水慣れは「お風呂の3分」で変わる！顔つけを克服する親子遊びステップ',
        keyword: '子ども 水慣れ 顔つけ',
        categorySlug: 'blog',
        tags: ['junior', 'water-phobia', 'beginner'],
        metaDescription: 'プールを怖がるお子様向けに、ご自宅のお風呂で無理なく取り組める水慣れ・ブクブクパーの段階的練習メニューをご紹介します。',
        bodyMarkdown: `## 無理な顔つけは逆効果\n\n水が苦手なお子様にいきなり潜る練習をさせると恐怖心が強まります。まずは温かいお風呂の中で「水と仲良くなる遊び」から始めましょう。\n\n### ステップ1：口だけで水面を吹く（アヒルさん遊び）\n### ステップ2：あご・口まで浸かって「ブクブク」\n### ステップ3：目の高さまで近づけて1秒チャレンジ`,
        publishedAt: '2026-06-10T09:00:00.000Z',
    },
    {
        slug: 'shinagawa-swim-personal-lesson',
        title: '【品川区】駅近くで受けられる水泳個人レッスン・最寄駅対応ガイド',
        keyword: '品川区 水泳 個人レッスン',
        categorySlug: 'guide',
        tags: ['private-lesson', 'elementary', 'adult'],
        metaDescription: '大崎駅・五反田駅・大井町駅・武蔵小山駅・新馬場駅など、品川区内のお近くの公営プールやご指定の施設に出張対応するマンツーマン水泳指導の特徴と料金をご案内します。',
        bodyMarkdown: `## 品川区は各駅周辺に通いやすい公営温水プールが充実\n\n大崎・大井町・五反田・武蔵小山・新馬場エリアにお住まいの方は、最寄駅周辺のお近くの公営温水プールやご指定の施設を活用して気軽に個人レッスンを受講できます。\n\n- **新馬場駅・品川駅周辺**（初心者向けの水慣れからフォーム改善まで人気）\n- **大崎駅・五反田駅周辺**（放課後・週末のジュニア進級対策が多数）\n- **武蔵小山駅・荏原中延駅周辺**（落ち着いた環境での基礎練習に最適）\n- **戸越銀座駅・大井町駅周辺**（仕事帰り・週末のレッスンにも対応）\n\n※具体的な施設名は施設ルールへの配慮からWeb上では非掲載としております。お申し込み時にご希望の最寄駅をお知らせいただければ、利用可能な近隣プールをご案内いたします。`,
        publishedAt: '2026-09-01T09:00:00.000Z',
    },
    {
        slug: 'articlescrawl-25m-plateau-solution',
        title: 'クロール25mが泳げない原因と解決法｜15mで息切れ・失速する癖を直す練習ドリル',
        keyword: 'クロール 25m 泳げない',
        categorySlug: 'blog',
        tags: ['crawl', '25m-complete', 'form-improvement'],
        metaDescription: 'クロールで10〜15mで苦しくなり25m泳ぎ切れない原因は体力不足ではなく「バタ足の打ちすぎ・呼吸時の力み」にあります。小学生から大人まで、脱力して25mをラクに完泳するためのチェックリストと練習法をプロコーチが解説します。',
        bodyMarkdown: `## 12.5mで疲れてしまう3つの典型パターン\n\n1. **バタ足を最初から全力で打ちすぎている**\n2. **呼吸のたびに前を見て腰が落ちている**\n3. **リカバリー（腕を戻す動作）で肩に力が入っている**\n\n25mを泳ぎ切るためには、速く泳ぐことよりも「力を抜いて長く伸びる時間」を増やすことが重要です。`,
        publishedAt: '2026-09-05T09:00:00.000Z',
    },
    {
        slug: 'GuSjskVc',
        title: 'バタ足が進まない子の共通点「自転車こぎキック」を15分で直す練習ドリル',
        keyword: 'バタ足 進まない 子ども',
        categorySlug: 'blog',
        tags: ['elementary', 'beginner', 'form-improvement'],
        metaDescription: '一生懸命バタ足をしているのに前に進まないお子様必見。膝が曲がってしまう原因と、股関節からしなやかに蹴るための簡単ドリルをご紹介。',
        bodyMarkdown: `## 膝ではなく「太ももの付け根」から動かす\n\n水中で膝が90度近く曲がってしまう「自転車こぎキック」になると、太ももの前面がブレーキになって前に進みません。\n\n### 改善ドリル：プールサイド座りキック＆ビート板なし気をつけキック`,
        publishedAt: '2026-07-12T09:00:00.000Z',
    },
    {
        slug: 'ydhiM3pG',
        title: '背泳ぎでまっすぐ泳げない・鼻に水が入る時の対策ポイント',
        keyword: '背泳ぎ まっすぐ 鼻に水',
        categorySlug: 'blog',
        tags: ['junior', 'form-improvement', 'school-exam'],
        metaDescription: '背泳ぎでコースロープにぶつかってしまう、顔に水がかかるお悩みを解消する視線と小指入水のコツを解説します。',
        bodyMarkdown: `## 天井の一点を見ながら、あごを引きすぎない\n\n頭が起き上がると腰が沈み、顔に水がかかりやすくなります。耳を水面につけ、天井の真上を見ながら一定のピッチで腕を回しましょう。`,
        publishedAt: '2026-07-20T09:00:00.000Z',
    },
    {
        slug: 'adult-swimming-lessons-tokyo-one-on-one',
        title: '東京で大人の水泳個人レッスンを選ぶ基準｜ジム・グループレッスンとの違い',
        keyword: '大人 水泳 個人レッスン 東京',
        categorySlug: 'guide',
        tags: ['adult', 'private-lesson', 'beginner'],
        metaDescription: '東京都内でマンツーマンの水泳個人指導を検討中の大人の方へ。費用相場・通いやすさ・上達スピードの観点から失敗しない選び方を解説します。',
        bodyMarkdown: `## 大人の水泳上達は「環境選び」で8割決まる\n\n仕事や家事と両立しながら最短で泳げるようになるには、決まった曜日に拘束されず、周囲の目も気にならない公営プール出張型のマンツーマン指導が効率的です。`,
        publishedAt: '2026-09-10T09:00:00.000Z',
    },
    {
        slug: 'swim-school-level-test-stuck',
        title: 'スイミングスクールの進級テストに合格できない理由と突破のための短期集中法',
        keyword: 'スイミング 進級テスト 落ちる',
        categorySlug: 'blog',
        tags: ['elementary', 'school-exam', 'private-lesson'],
        metaDescription: '何ヶ月も同じ級に留まっているお子様へ。テスト基準に照らし合わせた弱点の特定と、1〜2回の個人指導で合格を掴むステップを紹介。',
        bodyMarkdown: `## テスト本番で実力が出せない2つの理由\n\n1. **自分のフォームのどこが減点されているか本人が分かっていない**\n2. **緊張で呼吸が浅くなり体が硬直する**\n\n個別レッスンでは、テスト項目を1つずつチェックしながら確実にクリアできるフォームを定着させます。`,
        publishedAt: '2026-09-12T09:00:00.000Z',
    },
    {
        slug: '3mrnbb6d',
        title: '【事例紹介】小学3年生・水への恐怖心を克服し3ヶ月で25mクロール完泳',
        keyword: '水泳 個人指導 事例',
        categorySlug: 'casestudy',
        tags: ['junior', 'water-phobia', '25m-complete'],
        metaDescription: '顔に水がかかるのを極端に嫌がっていたお子様が、専任コーチとのマンツーマンレッスンで自信をつけ25mを泳ぎ切った実例をご紹介します。',
        bodyMarkdown: `## 受講前の課題\n小学校のプール授業で水が鼻に入って以来、顔を水につけることができなくなっていました。\n\n## 指導アプローチと成果\n最初の2回は呼吸遊びとけのびを中心に「水は怖くない」感覚を養い、その後ビート板を使った息継ぎを経て、3ヶ月目で25mクロールを笑顔で完泳できました。`,
        publishedAt: '2026-08-01T09:00:00.000Z',
    },
    {
        slug: 'kids-swim-guarantee-package',
        title: '25m完泳保証パッケージのご案内｜全12回でクロール25mを確実に達成',
        keyword: '25m完泳 保証 水泳',
        categorySlug: 'news',
        tags: ['elementary', '25m-complete', 'private-lesson'],
        metaDescription: 'Swim Partnersの「25m完泳パッケージ（全12回・補講保証付き）」のカリキュラム概要と対象条件をご案内します。',
        bodyMarkdown: `## 25m完泳パッケージの特徴\n\n水慣れ〜クロール25m完泳までを全12回の体系的プログラムで習得する特別コースです。万が一12回で完泳に至らない場合も、最大3回分の補講を無償提供します（体験時の事前診断あり）。`,
        publishedAt: '2026-09-18T09:00:00.000Z',
    },
    {
        slug: 'new-school-year-swimming-preparation',
        title: '新学年・夏のプール授業に向けた準備ガイド｜今のうちに押さえたい3つの基礎',
        keyword: '小学校 プール授業 対策',
        categorySlug: 'blog',
        tags: ['elementary', 'school-pool', 'beginner'],
        metaDescription: '学校のプール授業が始まる前に身につけておきたい「水慣れ・けのび・呼吸」の3大基礎と、春から始めるメリットを解説します。',
        bodyMarkdown: `## 学校のプール授業は回数が限られている\n\n学校の授業だけでは1人あたりに割り当てられる指導時間が短いため、事前に公営温水プールで基礎を固めておくと、本番の授業が楽しみになります。`,
        publishedAt: '2026-04-10T09:00:00.000Z',
    },
    {
        slug: 'adult-swimming-diet-tips-winter',
        title: '冬こそプールが効果的！温水プールを活用した大人の脂肪燃焼・体力づくり',
        keyword: '冬 水泳 ダイエット 大人',
        categorySlug: 'blog',
        tags: ['adult', 'diet'],
        metaDescription: '寒い冬でも快適な屋内温水プールでの水泳が、関節に優しく効率的にエネルギーを消費できる理由とおすすめメニューを解説します。',
        bodyMarkdown: `## 温水プールは一年中快適で消費カロリーが高い\n\n水圧と水温による体温維持効果により、陸上運動に比べて関節への負担を抑えつつ高い運動効果が得られます。`,
        publishedAt: '2026-10-05T09:00:00.000Z',
    },
    {
        slug: 'adult-swimming-diet-form-winter',
        title: 'ダイエット目的でも「正しいフォーム」が必須な理由｜疲れず長く泳ぐコツ',
        keyword: '水泳 ダイエット フォーム',
        categorySlug: 'blog',
        tags: ['adult', 'diet', 'form-improvement'],
        metaDescription: '毎回25mで息が切れてしまう泳ぎ方では有酸素運動になりません。20分以上ラクに泳ぎ続けるための省エネフォーム習得法を解説。',
        bodyMarkdown: `## 脂肪燃焼の鍵は「心拍数を保ったまま15〜20分泳ぐこと」\n\n無駄な力みを抜いた正しいフォームを身につけることで、息切れせずに長距離を心地よく泳げるようになります。`,
        publishedAt: '2026-10-12T09:00:00.000Z',
    },
    {
        slug: 'adult-private-swimming',
        title: '【大人初心者】泳げない・水が怖い方の水泳個人レッスン｜人目を気にせず最短上達',
        keyword: '大人 水泳 マンツーマン',
        categorySlug: 'blog',
        tags: ['adult', 'private-lesson', 'beginner'],
        metaDescription: '「大人になってから水泳スクールは恥ずかしい」「まったく泳げない」という初心者の方へ。公営プール出張型の1対1マンツーマンなら周囲を気にせず自分のペースで25m完泳を目指せます。40代・50代からの泳ぎ直しにも最適な理由と料金を解説。',
        bodyMarkdown: `## 自分のペース・自分の課題だけに100%集中できる\n\n大人になってからの水泳習得は、理論を理解して体に落とし込めるため、マンツーマン指導との相性が非常に高いのが特徴です。`,
        publishedAt: '2026-09-20T09:00:00.000Z',
    },
    {
        slug: '2HTqQN-v',
        title: '飛び込み・スタートの恐怖心をなくす段階的練習ステップ',
        keyword: '水泳 飛び込み コツ',
        categorySlug: 'blog',
        tags: ['junior', 'school-exam', 'form-improvement'],
        metaDescription: '水泳の授業や記録会で壁になりやすいスタート・入水動作を安全に習得するための練習順序をご紹介します（※施設の安全規定に準じて実施）。',
        bodyMarkdown: `## まずは座った姿勢・低い位置からの入水感覚を掴む\n\n※公営プールでは飛び込み禁止の施設が多いため、許可された施設や授業対策としての陸上姿勢確認を中心に指導しています。`,
        publishedAt: '2026-06-25T09:00:00.000Z',
    },
    {
        slug: 'swimming_tips_NG',
        title: '【要注意】上達を遅らせる水泳練習のNG習慣5選｜自己流の罠を解説',
        keyword: '水泳 練習 NG 自己流',
        categorySlug: 'blog',
        tags: ['beginner', 'form-improvement', 'adult'],
        metaDescription: '毎日泳いでいるのに速くならない・楽にならない方に共通するNG練習パターンを5つ厳選し、正しい改善方法をお伝えします。',
        bodyMarkdown: `## 量より「1本ごとの質」を意識する\n\n1. 苦しいフォームのまま距離だけを伸ばそうとする\n2. 息を止めたまま泳ぐ\n3. 視線が常に前を向いている\n4. キックとプルのタイミングが合っていない\n5. 毎回同じ練習だけで客観的なフィードバックがない`,
        publishedAt: '2026-05-18T09:00:00.000Z',
    },
    {
        slug: 'A-QisU1o',
        title: '【事例紹介】50代から始めた水泳！週1回の個人レッスンで4泳法をマスター',
        keyword: '50代 水泳 初心者 事例',
        categorySlug: 'casestudy',
        tags: ['adult', 'beginner', 'private-lesson'],
        metaDescription: '全く泳げなかった50代のお客様が、健康維持のためにマンツーマンレッスンを始め、半年でクロール・背泳ぎ・平泳ぎ・バタフライを習得した実例です。',
        bodyMarkdown: `## 受講前の状態\n25mの半分も泳げず、水に浮く感覚に不安がありました。\n\n## 変化のプロセス\n呼吸とけのびの基礎を丁寧に行った結果、無理のないリズムで4泳法すべてを楽しめるようになりました。`,
        publishedAt: '2026-07-05T09:00:00.000Z',
    },
    {
        slug: 'q22vi3lU',
        title: 'バタフライのうねりが硬い人へ｜第1キック・第2キックのリズムを掴む練習法',
        keyword: 'バタフライ コツ リズム',
        categorySlug: 'blog',
        tags: ['form-improvement', 'adult', 'junior'],
        metaDescription: 'バタフライで体が重く沈んでしまう原因は、腰だけで無理にうねろうとすることにあります。胸の体重移動から生まれる自然なリズムを解説。',
        bodyMarkdown: `## うねりは腰ではなく「胸の押し込み」から始まる\n\n入水時に胸を少し水中に沈める動きが、自然と下半身のしなやかな第1キックへとつながります。`,
        publishedAt: '2026-07-28T09:00:00.000Z',
    },
    {
        slug: 'VriTJmvD',
        title: '水泳の個人レッスンにかかる料金相場と失敗しない選び方（東京・神奈川・千葉）',
        keyword: '水泳 個人レッスン 料金 相場',
        categorySlug: 'guide',
        tags: ['private-lesson', 'beginner'],
        metaDescription: 'パーソナル水泳指導の料金相場（入会金・交通費・施設利用料を含めた実質総額）を比較し、コスパよく続けられるスクールの見分け方を解説します。',
        bodyMarkdown: `## 表示価格だけでなく「初期費用＋交通費」の総額で比較しよう\n\n1回あたりの指導料が安く見えても、入会金や毎回のコーチ交通費が別途かかると総額は高くなります。Swim Partnersは入会金0円・交通費込みの明朗会計です。`,
        publishedAt: '2026-08-25T09:00:00.000Z',
    },
    {
        slug: 'nbIMZv3u',
        title: '公営プールを利用する際の持ち物・マナー・レーン選び完全ガイド',
        keyword: '公営プール マナー 持ち物',
        categorySlug: 'guide',
        tags: ['beginner', 'private-lesson'],
        metaDescription: '初めて公営温水プールで個人レッスンを受講される方向けに、水着・キャップ・ゴーグルの選び方から施設利用の流れまでわかりやすくまとめました。',
        bodyMarkdown: `## 必須の持ち物チェックリスト\n\n- 水着・スイミングキャップ（公営プールは着用必須がほとんどです）\n- ゴーグル・タオル・水分補給用ドリンク（蓋付き）\n- ロッカー用の小銭（100円玉リターン式が多いです）\n- ご自身の入場券代`,
        publishedAt: '2026-06-01T09:00:00.000Z',
    },
    {
        slug: 'x6QV4d8T',
        title: '【事例紹介】中学受験・体育実技に向けた短期集中5回コースでのフォーム改善',
        keyword: '水泳 短期集中 事例',
        categorySlug: 'casestudy',
        tags: ['elementary', 'school-exam', '25m-complete'],
        metaDescription: '夏の学校検定に間に合わせるため、90分×5回の集中受講で平泳ぎ25mとクロール50mを達成したお子様の事例です。',
        bodyMarkdown: `## 限られた期間でも1対1なら集中的に伸ばせる\n\n1回のレッスン密度を高め、毎回レッスン後に良かった点・次回までの課題を丁寧に共有することで、5回という短期間で検定基準を余裕をもってクリアしました。`,
        publishedAt: '2026-07-18T09:00:00.000Z',
    },
    {
        slug: 'swimming_tips3',
        title: 'けのびで10m以上スッと進むための「ストリームライン」完璧チェックポイント',
        keyword: 'けのび コツ ストリームライン',
        categorySlug: 'blog',
        tags: ['beginner', 'form-improvement', 'elementary'],
        metaDescription: 'すべての泳法の基本である「けのび」の距離を伸ばすために、指先・耳の位置・お腹の引き締め方の3点を詳しく解説します。',
        bodyMarkdown: `## けのびが上手い人は4泳法すべてが速い\n\n壁を蹴る前に両腕で耳をしっかり挟み、おへそを背中に近づけるように体幹を一直線に保ちましょう。`,
        publishedAt: '2026-05-05T09:00:00.000Z',
    },
    {
        slug: '8xsJcVEK',
        title: '公式Webサイト・体験予約システムのリニューアルとLINE連携のご案内',
        keyword: 'Swim Partners お知らせ',
        categorySlug: 'news',
        tags: ['private-lesson'],
        metaDescription: 'よりスムーズな体験レッスン予約・LINE相談・会員マイページ連携に向けたシステムアップデートのお知らせです。',
        bodyMarkdown: `## より使いやすく、スムーズなご予約体験へ\n\n公式LINEからのご相談・Webからの体験レッスンお申し込みがこれまで以上にスムーズになりました。東京・神奈川・千葉・埼玉・大阪の公営プールで皆様のご参加をお待ちしております。`,
        publishedAt: '2026-09-25T09:00:00.000Z',
    },
    {
        slug: 'j4I1LmgL',
        title: 'ゴーグルが曇る・水が入る悩みを解消！正しい選び方と装着テクニック',
        keyword: '水泳 ゴーグル 曇り止め 付け方',
        categorySlug: 'blog',
        tags: ['beginner', 'junior', 'adult'],
        metaDescription: '泳いでいる最中にゴーグルに水が入ると集中力が途切れてしまいます。顔の形に合う選び方とストラップの適正な位置を解説します。',
        bodyMarkdown: `## ストラップは「耳の少し上」の後頭部に通す\n\n下すぎるとズレやすく、締めすぎると目の周りが痛くなります。レンズを軽く押し当てて吸盤のようにフィットするサイズを選びましょう。`,
        publishedAt: '2026-05-22T09:00:00.000Z',
    },
    {
        slug: '-JLAR9QH',
        title: '【事例紹介】姉妹2名同時受講！お互いを応援しながら楽しく4泳法に挑戦',
        keyword: '兄弟 水泳 個人レッスン 事例',
        categorySlug: 'casestudy',
        tags: ['elementary', 'junior', 'private-lesson'],
        metaDescription: '2人目半額プランを利用してご姉妹で受講されたご家族の体験談。待ち時間を最小限に抑えながら、交互に楽しく上達された様子をご紹介します。',
        bodyMarkdown: `## ご姉妹それぞれの課題に合わせて同時指導\n\nお姉ちゃんは平泳ぎのキック、妹さんはクロールの呼吸と、レベルが違っても1名ずつ的確にポイントを変えながら指導できるため、送り迎えも1回で済み大変ご好評いただいています。`,
        publishedAt: '2026-08-08T09:00:00.000Z',
    },
    {
        slug: 'buAt_B3d',
        title: '水中での「脱力」が浮力を生む！沈みやすい人のためのボディポジション講座',
        keyword: '水泳 浮く コツ 脱力',
        categorySlug: 'blog',
        tags: ['beginner', 'water-phobia', 'adult'],
        metaDescription: '足が沈んでしまうのは筋肉質だからではなく「胸と頭のバランス」が原因です。力を抜いて楽に水に浮くための重心コントロールを解説。',
        bodyMarkdown: `## 肺を浮き輪にして重心を整える\n\n息を大きく吸って胸を少し水中に預けると、シーソーの原理で沈みやすい下半身が自然と水面に上がってきます。`,
        publishedAt: '2026-06-18T09:00:00.000Z',
    },
    {
        slug: 'swimming_tips_up',
        title: '【水泳個人レッスン指導員が直伝】スイミングで進級が早い子の3大特徴と親ができる家庭練習サポート法',
        keyword: 'スイミング 進級の 早い子',
        categorySlug: 'blog',
        tags: ['elementary', 'school-exam', 'junior'],
        metaDescription: 'スイミングスクールでどんどん進級する子と停滞する子の違いとは？マンツーマン指導の現場から進級の秘訣と家庭練習法を解説します。',
        bodyMarkdown: `## スイミングで進級が早い子の3つの共通点\n\n1. **水中での脱力（リラックス）ができている**\n2. **コーチのアドバイスを1つずつ忠実に意識している**\n3. **お風呂や陸上でのイメージトレーニングを日常化している**\n\nグループレッスンで停滞している時は、1〜2回のマンツーマン体験で癖をリセットするのが効果的です。`,
        publishedAt: '2026-09-15T09:00:00.000Z',
    },
    {
        slug: 'yhCGMmjW',
        title: 'トライアスロン・OWS初心者向け｜プール練習から海へつなぐ3つのトレーニング',
        keyword: 'トライアスロン スイム 練習',
        categorySlug: 'blog',
        tags: ['adult', 'crawl', 'form-improvement'],
        metaDescription: 'プールでは泳げるのに海（オープンウォーター）になると不安になる方へ。ヘッドアップや集団泳への順応ドリルを解説します。',
        bodyMarkdown: `## 海でパニックにならないための呼吸と視界確保\n\nクロールの呼吸3〜4回に1回、前方を素早く確認する「ヘッドアップ（ワニ目呼吸）」をプール練習の段階から組み込んでおきましょう。`,
        publishedAt: '2026-08-30T09:00:00.000Z',
    },
];

export const TOKUSHOHO_ITEMS: { label: string; value: string }[] = [
    { label: '事業者名', value: 'SWIM PARTNERS' },
    { label: '代表者', value: '新吉 航大' },
    { label: '所在地', value: '請求があったら遅滞なく開示いたします（開示請求先：info.swimpartners@gmail.com）。' },
    { label: '電話番号', value: '請求があったら遅滞なく開示いたします（開示請求先：info.swimpartners@gmail.com）。' },
    { label: 'メールアドレス', value: 'info.swimpartners@gmail.com' },
    { label: '営業時間', value: '9:00〜20:00' },
    { label: 'ホームページURL', value: 'https://swim-partners.com/' },
    {
        label: '販売価格',
        value: '初回体験 6,000円 / 月会費プラン 10,000円〜52,000円 / 単発スポット 10,000円〜18,000円 / 25m完泳パッケージ 120,000円（すべて税込・詳細は料金プランページ /course-price をご参照ください）。',
    },
    {
        label: '役務の提供時期',
        value: 'ご予約・日時確定したレッスン日時にサービスを提供いたします。',
    },
    {
        label: '追加手数料などの追加料金',
        value: '通常エリア内のコーチ交通費・施設利用料（1,000円以下）は受講料に含まれます。コーチの施設利用料が1,000円を超える場合（マンション共用プール・ホテルプール等を含む）や遠方出張時は、超過分または実費を別途申し受ける場合があります。受講者ご自身の施設入場料は現地にてご負担ください。単発会員のみシステム管理費（年額3,300円・税込／初回体験のみで終了時は不要・途中退会時の返金不可）がかかります。',
    },
    { label: 'お支払い方法', value: '各種クレジットカード決済のみ（オンライン決済／銀行振込には対応しておりません）' },
    {
        label: '決済時期',
        value: '体験レッスンは日程・コーチ確定後に事前決済、月会費プランは毎月5日前後に自動決済、単発利用プランはご利用翌月の5日前後に決済いたします（パッケージプランは契約成立後に指定期日まで一括クレジットカード決済）。',
    },
    {
        label: '継続課金（月額プラン）の解約・退会',
        value: '月額プランの退会は最終受講月（退会希望月）の20日まで、休会・プラン変更は変更希望月の前月20日までに退会フォーム・公式LINEまたはメールにてご連絡ください。期日を過ぎた場合は翌月末での退会（変更は翌々月からの適用）となり、翌月分の月額料金は決済され返金いたしかねます（最低契約期間の縛りや解約違約金はありません）。',
    },
    {
        label: '25m完泳パッケージ（120,000円・全12回）の特則',
        value: '事前の体験レッスン診断にて適合と判断した場合のみご契約いただけます。目標達成の定義はフォームを問わず足をつかずに25mを泳ぎ切ることとし、12回で未達の場合は最終レッスンから1ヶ月以内に最大3回の無料補講を提供します。一括契約の性質上、お客様都合による途中解約・返金は原則不可ですが、当方都合や重大な傷病等により継続が客観的に困難な場合は未受講分を精算いたします。',
    },
    {
        label: 'キャンセル・返金ポリシー',
        value: `1. キャンセル期限：レッスン開始の${CANCEL_DEADLINE_LABEL}までにお知らせください。期限内のキャンセルは無料（振替対応）です。\n2. 期限後・当日キャンセル：${CANCEL_DEADLINE_LABEL}以降のキャンセルは、レッスン料金の全額（100%消化）を請求いたします（急病等やむを得ない事情は個別にご相談ください）。\n3. 施設事情による中止・当方都合の中止：全額返金または振替調整にて対応いたします。\n4. 受付方法：公式LINEまたはメールにてご連絡ください。`,
    },
];
