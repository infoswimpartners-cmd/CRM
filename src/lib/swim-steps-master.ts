/**
 * スイムパートナーズ 水泳練習ガイド（20項目・4カテゴリ制）＆学校体育の目安マスタ
 * 学校体育の目安は文部科学省『小学校学習指導要領（平成29年告示）解説 体育編』
 * 『中学校学習指導要領（平成29年告示）解説 保健体育編』およびスポーツ庁指導資料に準拠しています。
 * DB未適用時および取得失敗時のフォールバックとしても使用されます。
 */

export type SwimStageNumber = 1 | 2 | 3 | 4;

export type SchoolGradeBand =
    | 'low_elementary'
    | 'mid_elementary'
    | 'high_elementary'
    | 'junior_high';

export interface SwimStageMeta {
    stage_number: SwimStageNumber;
    stage_name: string;
    english_label: string;
}

export interface MextSourceRef {
    title: string;
    url: string;
    sectionNote?: string;
}

export interface SchoolSwimmingGuideline {
    id: SchoolGradeBand;
    gradeLabel: string;
    shortBadge: string;
    areaName: string;
    officialUnits: string[];
    summary: string;
    distanceOrTimeNote: string | null;
    relatedStageNumber: SwimStageNumber;
    sources: readonly MextSourceRef[];
}

export interface SwimStepItem {
    step_number: number;
    stage_number: SwimStageNumber;
    stage_name: string;
    title: string;
    why_important: string;
    goal_connection: string;
    pool_approaches: string[];
    home_practice_title: string | null;
    home_practice_desc: string | null;
    clear_criteria: string;
    school_grade_band?: SchoolGradeBand;
    school_grade_badge?: string;
    school_guideline_note?: string;
    match_keywords?: string[];
}

export const SWIM_STAGES: readonly SwimStageMeta[] = [
    { stage_number: 1, stage_name: '水慣れ', english_label: 'Stage 1' },
    { stage_number: 2, stage_name: '浮く・姿勢', english_label: 'Stage 2' },
    { stage_number: 3, stage_name: 'クロール', english_label: 'Stage 3' },
    { stage_number: 4, stage_name: '4泳法', english_label: 'Stage 4' },
] as const;

const MEXT_ELEMENTARY_PE_PDF =
    'https://www.mext.go.jp/content/20240918-mxt_kyoiku01-100002607.pdf';
const MEXT_ELEMENTARY_INDEX = 'https://www.mext.go.jp/a_menu/shotou/new-cs/1387014.htm';
const MEXT_JUNIOR_HIGH_PE_PDF =
    'https://www.mext.go.jp/content/20250213-mxt_kyoiku01-100002608_2.pdf';
const MEXT_JUNIOR_HIGH_INDEX = 'https://www.mext.go.jp/a_menu/shotou/new-cs/1387016.htm';
const MEXT_SWIM_HANDBOOK = 'https://www.mext.go.jp/a_menu/sports/jyujitsu/1348589.htm';

export const SCHOOL_SWIMMING_GUIDELINES: readonly SchoolSwimmingGuideline[] = [
    {
        id: 'low_elementary',
        gradeLabel: '小学校 低学年（1・2年生）',
        shortBadge: '小1・2',
        areaName: '領域：水遊び',
        officialUnits: ['水の中を移動する運動遊び', 'もぐる・浮く運動遊び'],
        summary:
            '水につかって歩く・走る、息を止めたり吐いたりしながらもぐる・浮く（だるま浮き・くらげ浮き等）など、水に慣れ親しむ動きを身につけます。',
        distanceOrTimeNote: null,
        relatedStageNumber: 1,
        sources: [
            {
                title: '文部科学省『【体育編】小学校学習指導要領（平成29年告示）解説』（PDF）',
                url: MEXT_ELEMENTARY_PE_PDF,
                sectionNote: '第2章 第1節 体育科の内容「第1学年及び第2学年 E 水遊び」',
            },
            {
                title: '文部科学省『学校体育実技指導資料第4集「水泳指導の手引（三訂版）」』',
                url: MEXT_SWIM_HANDBOOK,
                sectionNote: '水遊び・初歩の指導要点',
            },
        ],
    },
    {
        id: 'mid_elementary',
        gradeLabel: '小学校 中学年（3・4年生）',
        shortBadge: '小3・4',
        areaName: '領域：水泳運動',
        officialUnits: ['浮いて進む運動', 'もぐる・浮く運動'],
        summary:
            'けのび姿勢で真っすぐ進むことや、ビート板などの補助具も活用しながら呼吸を伴う初歩的な泳ぎ（バタ足など）で浮いて進む動きを学びます。',
        distanceOrTimeNote: null,
        relatedStageNumber: 2,
        sources: [
            {
                title: '文部科学省『【体育編】小学校学習指導要領（平成29年告示）解説』（PDF）',
                url: MEXT_ELEMENTARY_PE_PDF,
                sectionNote: '第2章 第2節 体育科の内容「第3学年及び第4学年 E 水泳運動」',
            },
            {
                title: '文部科学省『学校体育実技指導資料第4集「水泳指導の手引（三訂版）」』',
                url: MEXT_SWIM_HANDBOOK,
                sectionNote: '浮いて進む運動・初歩的な泳ぎ',
            },
        ],
    },
    {
        id: 'high_elementary',
        gradeLabel: '小学校 高学年（5・6年生）',
        shortBadge: '小5・6',
        areaName: '領域：水泳運動',
        officialUnits: ['クロール', '平泳ぎ', '安全確保につながる運動'],
        summary:
            'クロール・平泳ぎで手と足の動きに呼吸を合わせて続けて長く泳ぐこと、および万が一に備えて背浮きや浮き沈みでタイミングよく呼吸して長く浮くことを学びます。',
        distanceOrTimeNote:
            '泳距離の目安例：25m〜50m程度（クロール・平泳ぎ）／安全確保の背浮き：10〜20秒程度',
        relatedStageNumber: 3,
        sources: [
            {
                title: '文部科学省『【体育編】小学校学習指導要領（平成29年告示）解説』（PDF）',
                url: MEXT_ELEMENTARY_PE_PDF,
                sectionNote:
                    '第2章 第3節 体育科の内容「第5学年及び第6学年 E 水泳運動（クロール・平泳ぎ・安全確保につながる運動）」',
            },
            {
                title: '文部科学省『学校体育実技指導資料第4集「水泳指導の手引（三訂版）」』',
                url: MEXT_SWIM_HANDBOOK,
                sectionNote: '泳法指導の要点・水泳指導と安全',
            },
        ],
    },
    {
        id: 'junior_high',
        gradeLabel: '中学校（1〜3年生）',
        shortBadge: '中学',
        areaName: '領域：水泳',
        officialUnits: ['クロール', '平泳ぎ', '背泳ぎ', 'バタフライ'],
        summary:
            '第1・2学年はクロールまたは平泳ぎを含む2泳法を選択して技能を高め、第3学年は身に付けた複数の泳法で続けて長く泳いだり速く泳いだりすることに取り組みます。',
        distanceOrTimeNote:
            '平成29年告示の学習指導要領より「バタフライ」が明示されています',
        relatedStageNumber: 4,
        sources: [
            {
                title: '文部科学省『【保健体育編】中学校学習指導要領（平成29年告示）解説』（PDF）',
                url: MEXT_JUNIOR_HIGH_PE_PDF,
                sectionNote: '第2章 第2節 体育分野の内容「E 水泳（クロール・平泳ぎ・背泳ぎ・バタフライ）」',
            },
            {
                title: '文部科学省『学校体育実技指導資料第4集「水泳指導の手引（三訂版）」』',
                url: MEXT_SWIM_HANDBOOK,
                sectionNote: '中学校における泳法の系統的指導',
            },
        ],
    },
] as const;

export const MEXT_SWIMMING_SOURCES: readonly MextSourceRef[] = [
    {
        title: '文部科学省『【体育編】小学校学習指導要領（平成29年告示）解説』（PDF）',
        url: MEXT_ELEMENTARY_PE_PDF,
    },
    {
        title: '文部科学省「小学校学習指導要領解説」公式ページ',
        url: MEXT_ELEMENTARY_INDEX,
    },
    {
        title: '文部科学省『【保健体育編】中学校学習指導要領（平成29年告示）解説』（PDF）',
        url: MEXT_JUNIOR_HIGH_PE_PDF,
    },
    {
        title: '文部科学省「中学校学習指導要領解説」公式ページ',
        url: MEXT_JUNIOR_HIGH_INDEX,
    },
    {
        title: '文部科学省『学校体育実技指導資料第4集「水泳指導の手引（三訂版）」』',
        url: MEXT_SWIM_HANDBOOK,
    },
] as const;

/**
 * 学齢区分に応じた文部科学省の一次出典リソースを返す
 */
export function getSchoolGuidelineSourceForBand(band?: SchoolGradeBand): MextSourceRef {
    if (band === 'junior_high') {
        return {
            title: '文部科学省『【保健体育編】中学校学習指導要領（平成29年告示）解説』（PDF）',
            url: MEXT_JUNIOR_HIGH_PE_PDF,
        };
    }
    return {
        title: '文部科学省『【体育編】小学校学習指導要領（平成29年告示）解説』（PDF）',
        url: MEXT_ELEMENTARY_PE_PDF,
    };
}

/**
 * 生年月日から日本の学齢基準（4月2日〜翌年4月1日）で学校体育の学年帯を判定する
 */
export function resolveSchoolGradeBand(birthDate?: string | null): SchoolGradeBand | null {
    if (!birthDate) return null;
    const m = String(birthDate).match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    let bYear: number;
    let bMonth: number;
    let bDay: number;

    if (m) {
        bYear = Number(m[1]);
        bMonth = Number(m[2]);
        bDay = Number(m[3]);
    } else {
        const parsed = new Date(birthDate);
        if (Number.isNaN(parsed.getTime())) return null;
        bYear = parsed.getFullYear();
        bMonth = parsed.getMonth() + 1;
        bDay = parsed.getDate();
    }

    const nowJst = new Date(Date.now() + 9 * 60 * 60 * 1000);
    const nowYear = nowJst.getUTCFullYear();
    const nowMonth = nowJst.getUTCMonth() + 1;

    const fiscalYear = nowMonth >= 4 ? nowYear : nowYear - 1;
    const birthFiscalYear = bMonth > 4 || (bMonth === 4 && bDay >= 2) ? bYear : bYear - 1;
    const grade = fiscalYear - birthFiscalYear - 6;

    if (grade >= 1 && grade <= 2) return 'low_elementary';
    if (grade >= 3 && grade <= 4) return 'mid_elementary';
    if (grade >= 5 && grade <= 6) return 'high_elementary';
    if (grade >= 7 && grade <= 9) return 'junior_high';
    return null;
}

export const SWIM_STEPS_MASTER: SwimStepItem[] = [
    {
        step_number: 1,
        stage_number: 1,
        stage_name: '水慣れ',
        title: 'プールへの入水と水しぶきに慣れる',
        why_important:
            '水を怖がらずに「プールは安全で楽しい場所」と感じることが、すべての泳法習得の出発点になります。自分のペースで水に触れ、顔や体に水がかかる感覚に心身を慣らしていきます。',
        goal_connection:
            '水への緊張がほぐれることで、学校水泳の授業でも落ち着いて先生の話を聞けるようになり、次の顔つけ練習へスムーズに進めます。',
        pool_approaches: [
            '階段・プールサイドからの安全な入水練習',
            '両手での水しぶきキャッチ遊び',
            '肩まで浸かってのリラックス歩行',
        ],
        home_practice_title: 'お風呂で肩まで浸かって「1・2・3」カウント',
        home_practice_desc:
            '保護者の方と一緒に湯船へ肩までゆっくり浸かり、手のひらで水面をやさしく叩いて水しぶきに慣れる遊びを1分間行います。',
        clear_criteria:
            'コーチと一緒に落ち着いて入水し、肩まで水に浸かりながら水しぶきを怖がらずに受け入れられること。',
        school_grade_band: 'low_elementary',
        school_grade_badge: '小1・2 水遊び目安',
        school_guideline_note:
            '小学校 低学年の領域「水遊び（水の中を移動する運動遊び）」の基礎にあたります。',
        match_keywords: ['入水', '水慣れ', '水しぶき', 'シャワー', '水中歩き', 'カニ歩き'],
    },
    {
        step_number: 2,
        stage_number: 1,
        stage_name: '水慣れ',
        title: '口・鼻のブクブク呼吸と顔洗い',
        why_important:
            '水中で息を止めるのではなく「口や鼻から息を吐き出す」感覚を覚えることで、水を飲んでしまう不安が減り、呼吸への抵抗感がなくなります。',
        goal_connection:
            '水中で安定して息を吐く習慣は、クロールの横向き呼吸や平泳ぎの息継ぎなど、すべての泳ぎにおける呼吸リズムの土台になります。',
        pool_approaches: [
            '両手ですくった水での顔洗い',
            '水面へ口元をつけてのブクブク発声',
            '鼻からゆっくり空気を出すハミング練習',
        ],
        home_practice_title: '洗面器や湯船でブクブク10回チャレンジ',
        home_practice_desc:
            '両手ですくったお湯で顔を洗ったあと、口元を水面につけて「ブクブクパッ」と連続して息を吐き出す練習を行います。',
        clear_criteria:
            '慌てて顔を拭わずに水を受け入れ、口元を水面につけて連続でブクブクと息を吐き続けられること。',
        school_grade_band: 'low_elementary',
        school_grade_badge: '小1・2 水遊び目安',
        school_guideline_note:
            '小学校 低学年の「もぐる・浮く運動遊び」に向けた呼吸の基礎練習です。',
        match_keywords: ['ブクブク', 'ぶくぶく', '息を吐く', '鼻から', '顔洗い', 'バブリング'],
    },
    {
        step_number: 3,
        stage_number: 1,
        stage_name: '水慣れ',
        title: '顔つけ・水中開眼（3秒〜5秒）',
        why_important:
            'おでこまでしっかり水につけ、水中で目を開けることで「水の中でも周りがよく見える」という安心感が生まれ、姿勢を崩さず前を向けるようになります。',
        goal_connection:
            '水中での視界と方向感覚が安定することで、壁を蹴って真っすぐ進む「けのび」や25m完泳に向けたコース取りが正確になります。',
        pool_approaches: [
            'あご・口・鼻・おでこまでの段階的な顔つけ',
            '水中でのジャンケン・指の本数当てゲーム',
            '顔を上げたあとの呼吸リセット練習',
        ],
        home_practice_title: 'お風呂の湯面で3秒おでこまで顔つけ',
        home_practice_desc:
            'お風呂で息を軽く吸ってから「1・2・3」と心の中で数えながら顔をお湯につけ、ゆっくり顔を上げて息を整えます（ゴーグル可）。',
        clear_criteria:
            'おでこまで顔全体を3秒〜5秒水につけ、水中で目を開けてコーチの手や水底を確認できること。',
        school_grade_band: 'low_elementary',
        school_grade_badge: '小1・2 水遊び目安',
        school_guideline_note:
            '小学校 低学年の「もぐる・浮く運動遊び」に含まれる基本的な内容です。',
        match_keywords: ['顔つけ', '顔付け', 'もぐる', '潜る', '目を開け', '水中開眼'],
    },
    {
        step_number: 4,
        stage_number: 1,
        stage_name: '水慣れ',
        title: 'ボビング（リズミカルな呼吸と水中ジャンプ）',
        why_important:
            '「水上で吸って、水中で吐く」という水泳特有の呼吸切り替えを、上下のジャンプ動作と連動させて体に覚えさせます。足がつかない深さへの不安も和らぎます。',
        goal_connection:
            '連続した呼吸リズムが身につくことで、学校水泳の安全指導や長い距離を息継ぎしながら泳ぎ切る持久力の基礎が整います。',
        pool_approaches: [
            '壁につかまってのゆっくり上下ボビング',
            '水中で息を吐き切るリズムジャンプ',
            '足が離れても床を蹴って戻る安心練習',
        ],
        home_practice_title: 'お風呂で「しゃがんでブク・立ってパッ」',
        home_practice_desc:
            '浴槽に座った状態から軽くかがんで口元まで浸かり、水中で息を吐き出してから上体を起こして口で吸うリズムを5回くり返します。',
        clear_criteria:
            '頭まで潜って水中で息を吐き切り、水面に出た瞬間に自然に吸う動作を5回以上リズムよく連続で行えること。',
        school_grade_band: 'low_elementary',
        school_grade_badge: '小1・2 水遊び目安',
        school_guideline_note:
            '小学校 低学年の水遊びから高学年の「浮き沈み（安全確保）」にもつながる呼吸スキルです。',
        match_keywords: ['ボビング', 'ジャンプ', '息継ぎリズム', '浮き沈み', 'パッ'],
    },
    {
        step_number: 5,
        stage_number: 1,
        stage_name: '水慣れ',
        title: '水中バランスと安全な立ち上がり動作',
        why_important:
            '前に傾いたり浮き上がったりしたあと、自分のタイミングで足を下ろして安全に立ち上がれるようになることで、「いつでも立てる」という精神的な余裕が生まれます。',
        goal_connection:
            '水中での姿勢コントロールが身につくことで、次の「脱力して浮く」練習へ不安なく移行できます。',
        pool_approaches: [
            '前かがみ姿勢から膝を胸に引き寄せての立ち上がり',
            '水中での方向転換・バランス遊び',
            '深い場所を想定した落ち着きコントロール',
        ],
        home_practice_title: 'リビングで「おひざ抱え・すとん立ち」確認',
        home_practice_desc:
            'プールに入る前のイメージトレーニングとして、おへそを見る姿勢から膝を引き寄せて両足をしっかり床につく流れを確認します。',
        clear_criteria:
            '顔をつけたり前傾姿勢になったりした状態から、慌てずに膝を引き寄せて両足で安定して立ち上がれること。',
        school_grade_band: 'low_elementary',
        school_grade_badge: '小1・2 水遊び目安',
        school_guideline_note:
            '小学校 低学年の「もぐる・浮く運動遊び」における安全な体勢回復の基本です。',
        match_keywords: ['立ち上がり', '立つ動作', 'バランス', 'おへそを見る'],
    },
    {
        step_number: 6,
        stage_number: 2,
        stage_name: '浮く・姿勢',
        title: 'くらげ浮き・だるま浮き（脱力して浮く感覚）',
        why_important:
            '人間は息を吸って力を抜けば自然と水に浮きます。力んで手足をばたつかせるのではなく、水の浮力に体を預ける感覚を体感することが上達の近道です。',
        goal_connection:
            '無駄な力みが抜けることで、少ない体力で楽に長く進めるようになり、万が一の際にも落ち着いて浮いて待てる安全スキルにも繋がります。',
        pool_approaches: [
            '両膝を抱えるだるま浮きの脱力練習',
            '手足を垂らして背中を水面へ預けるくらげ浮き',
            '呼吸の吸い込み量による浮力変化の体感',
        ],
        home_practice_title: 'おふとんの上で全身脱力「ぐにゃぐにゃ確認」',
        home_practice_desc:
            '仰向けやうつ伏せで横になり、肩と首の力をふっと抜く感覚を保護者の方と一緒に1分間確認します。力まない姿勢づくりの練習です。',
        clear_criteria:
            '首や肩に過度な力を入れず、だるま浮きまたはくらげ浮きの姿勢で3秒以上浮いてから自分で立ち上がれること。',
        school_grade_band: 'low_elementary',
        school_grade_badge: '小1・2 水遊び目安',
        school_guideline_note:
            '小学校 低学年「もぐる・浮く運動遊び」・中学年「もぐる・浮く運動」の代表的な動きです。',
        match_keywords: ['くらげ浮き', 'だるま浮き', '伏し浮き', '脱力', '浮く感覚', '浮力'],
    },
    {
        step_number: 7,
        stage_number: 2,
        stage_name: '浮く・姿勢',
        title: 'けのび（ストリームライン・壁蹴り姿勢）',
        why_important:
            '頭の後ろで腕をまっすぐ組み、指先からつま先まで一直線にする「ストリームライン」は、水の抵抗を最小限に抑える水泳の基本姿勢です。',
        goal_connection:
            'きれいなけのび姿勢ができると、ひと蹴りでぐんと前に進む感覚を味わえ、25m完泳時に後半までスピードとフォームを保てるようになります。',
        pool_approaches: [
            '陸上での耳の後ろ腕挟みフォームチェック',
            '両足での力強い壁蹴りスタート',
            'あご引き＆真下視線でのロンググライド',
        ],
        home_practice_title: '壁に背中をつけて15秒ストリームライン',
        home_practice_desc:
            '家の壁にかかと・お尻・背中・後頭部をつけて立ち、両腕を耳の後ろにまっすぐ重ねて15秒キープし、一直線の姿勢を体に覚えさせます。',
        clear_criteria:
            '耳の後ろで両腕を挟み、あごを引いて視線を真下に向けた一直線姿勢のまま、壁を蹴って3m〜5m滑らかに進めること。',
        school_grade_band: 'mid_elementary',
        school_grade_badge: '小3・4 浮いて進む目安',
        school_guideline_note:
            '小学校 中学年の領域「水泳運動（浮いて進む運動）」の要となる基本姿勢です。',
        match_keywords: ['けのび', '蹴伸び', 'ストリームライン', '壁蹴り', '一直線', '伸び'],
    },
    {
        step_number: 8,
        stage_number: 2,
        stage_name: '浮く・姿勢',
        title: 'ビート板キック（7m〜12.5m）',
        why_important:
            'ビート板で上半身を安定させながら、膝を曲げすぎず股関節から大きくしなやかに足を動かす正しいバタ足の基礎を作ります。',
        goal_connection:
            '推進力を生む下半身のキックが安定することで、腕を回し始めたときに体が沈みにくくなり、クロール習得が格段に早まります。',
        pool_approaches: [
            'プールサイド腰掛けでの足首やわらかキック',
            '顔を上げてのビート板ストレートキック',
            '顔をつけて息吐きを組み合わせたキック推進',
        ],
        home_practice_title: 'お布団・イスに座って「やわらか足首バタ足」',
        home_practice_desc:
            '膝をピンと伸ばしすぎず太ももの付け根から大きく動かすイメージで、足首の力を抜いたバタ足を左右交互に20回行います。',
        clear_criteria:
            '太ももの付け根から大きく足を動かし、自転車こぎにならず水面を軽く叩くキックで7m〜12.5mを進み切れること。',
        school_grade_band: 'mid_elementary',
        school_grade_badge: '小3・4 浮いて進む目安',
        school_guideline_note:
            '小学校 中学年「浮いて進む運動（補助具を使った初歩的な泳ぎ）」に対応します。',
        match_keywords: ['ビート板', 'バタ足', 'ばた足', 'キック', '板キック'],
    },
    {
        step_number: 9,
        stage_number: 2,
        stage_name: '浮く・姿勢',
        title: 'ノーブレ・けのびキック（顔をつけたまま12.5m）',
        why_important:
            'ビート板を使わずにストリームラインを組んだままキックで進むことで、上半身のバランスと下半身のキックを一体化させます。',
        goal_connection:
            '腕を動かさなくても真っすぐ浮いて進める姿勢が完成するため、学校水泳で重視される12.5m・25mクロールへの準備が整います。',
        pool_approaches: [
            'ストリームラインからのスムーズなキック接続',
            '細かい息吐きを伴う水平姿勢維持',
            '12.5mラインを目指すバランス推進練習',
        ],
        home_practice_title: '立ち姿勢でストリームライン＋息吐き練習',
        home_practice_desc:
            '両腕を耳の後ろで組んだ姿勢のまま「スーッ」と細く長く5秒かけて息を吐く練習を3回行い、力まず姿勢を保つコツを掴みます。',
        clear_criteria:
            'ストリームラインを崩さずに腰・足を水面近くへ保ち、途中で立ち止まらず12.5mを真っすぐキックで進めること。',
        school_grade_band: 'mid_elementary',
        school_grade_badge: '小3・4 浮いて進む目安',
        school_guideline_note:
            '小学校 中学年「浮いて進む運動（けのびからのバタ足・面かぶり泳ぎ）」にあたります。',
        match_keywords: ['面かぶり', 'ノーブレ', 'けのびキック', '板なしキック', '水平姿勢'],
    },
    {
        step_number: 10,
        stage_number: 2,
        stage_name: '浮く・姿勢',
        title: '背浮きと背面キック（12.5m）',
        why_important:
            '仰向けの姿勢は常に顔が水面に出ているため呼吸がしやすい反面、後頭部まで水につけて腰を高く保つバランス感覚が必要です。安心して浮ける基礎を固めます。',
        goal_connection:
            '仰向けで落ち着いて浮く技術は、背泳ぎの上達だけでなく、万が一の際に命を守る安全スキルとしても一生役立つ大切な力です。',
        pool_approaches: [
            '耳まで水に預けるリラックス背浮き',
            'お腹を天井へ持ち上げる水平バランス調整',
            '膝が水面から出ないしなやかな背面キック',
        ],
        home_practice_title: 'お風呂やベッドで「耳まで預けて上向きリラックス」',
        home_practice_desc:
            'おうちのお布団で仰向けになり、あごを軽く引いて天井をまっすぐ見る頭の角度と、お腹をすっと伸ばす感覚を確認します。',
        clear_criteria:
            '耳が水に浸かる位置まで後頭部を預けて腰を落とさずに背浮きができ、しなやかな背面キックで12.5m進めること。',
        school_grade_band: 'high_elementary',
        school_grade_badge: '小5・6 安全確保目安',
        school_guideline_note:
            '小学校 高学年の新設内容「安全確保につながる運動（10〜20秒程度の背浮き）」に直結します。',
        match_keywords: ['背浮き', '仰向け', '背面キック', '背キック', '安全確保', '着衣泳'],
    },
    {
        step_number: 11,
        stage_number: 3,
        stage_name: 'クロール',
        title: '板なしキック＆片手クロール（基本のキャッチ動作）',
        why_important:
            '両腕を交互に回す前に、片手ずつ水をしっかり捉えて後ろへ押し出す「キャッチ・プル」の軌道と、体の軸を保つ感覚を養います。',
        goal_connection:
            '腕が水を空振りせず確実に前に進む感覚が掴めることで、少ないストローク数で楽に25mを進むきれいなクロールに繋がります。',
        pool_approaches: [
            '前伸ばし手の位置固定ドリル',
            '指先を自然に保った片手キャッチ・プル練習',
            '肘を軽く持ち上げるリカバリー動作',
        ],
        home_practice_title: '鏡の前で「片手ゆっくり大きく腕回し」',
        home_practice_desc:
            '立った姿勢で軽く前傾し、耳の横から太ももの横まで大きく水を押すイメージで片腕ずつ5回ずつゆっくり回します。',
        clear_criteria:
            '前に伸ばした手が下がらず体の中心線を保ったまま、水を後ろへ押す片手ストロークとバタ足を連動できること。',
        school_grade_band: 'high_elementary',
        school_grade_badge: '小5・6 クロール目安',
        school_guideline_note:
            '小学校 中学年の初歩的な泳ぎから高学年「クロール」の腕のかきへと橋渡しする基礎練習です。',
        match_keywords: ['片手クロール', 'キャッチ', 'プル', '腕回し', 'ストローク', 'リカバリー'],
    },
    {
        step_number: 12,
        stage_number: 3,
        stage_name: 'クロール',
        title: 'ローリングと横向き呼吸（息継ぎの基本動作）',
        why_important:
            'クロールで最もつまずきやすいのが息継ぎです。顔を正面に上げてしまうとお尻が沈むため、体ごと横に傾ける「ローリング」に合わせて片耳を水につけたまま呼吸する技術を身につけます。',
        goal_connection:
            '姿勢を崩さずスムーズに息継ぎができるようになると、苦しくなって途中で止まることがなくなり、25m以上の完泳が目前になります。',
        pool_approaches: [
            '腰と肩を連動させる気をつけローリング',
            '片耳を水につけたままの横向き呼吸キャッチ',
            '呼吸後に素早く真下へ顔を戻すテンポ練習',
        ],
        home_practice_title: 'リビングで「気をつけローリング＆横パッ呼吸」',
        home_practice_desc:
            'まっすぐ立って前を向き、体を少し横に傾けながら顎を肩へ寄せるように横を向いて「パッ」と息を吸う首の向きを確認します。',
        clear_criteria:
            '頭を上に持ち上げず片耳を残した横向き呼吸ができ、呼吸のあと素早く顔を真下向きに戻して姿勢を保てること。',
        school_grade_band: 'high_elementary',
        school_grade_badge: '小5・6 クロール目安',
        school_guideline_note:
            '小学校 高学年「クロール（肩のローリングを用いた横呼吸）」の重要ポイントです。',
        match_keywords: ['ローリング', '息継ぎ', '横呼吸', '横向き呼吸', '呼吸動作'],
    },
    {
        step_number: 13,
        stage_number: 3,
        stage_name: 'クロール',
        title: 'クロール12.5m（息継ぎあり・フォーム安定）',
        why_important:
            'キック・腕回し・横向き呼吸の3つを連動させ、一定のテンポで12.5mを泳ぎ切る段階です。呼吸のタイミングで足が止まらないようリズムを整えます。',
        goal_connection:
            '学校水泳の中間目標（12.5m）を自信を持って達成でき、残り半分を泳ぎ切るためのペース配分と持久力がつきます。',
        pool_approaches: [
            '2〜3ストロークに1回の規則的な息継ぎ練習',
            '呼吸の瞬間も止めない連続バタ足意識',
            '目線安定によるコース直進フォーム整理',
        ],
        home_practice_title: '「1・2・3・パッ」クロールリズム手拍子',
        home_practice_desc:
            '「イチ・ニ・サン（呼吸パッ）」の4拍子に合わせて、腕を回すタイミングと息を吸う瞬間を声に出しながら1分間イメージ練習します。',
        clear_criteria:
            '決まった呼吸リズムを保ち、息継ぎの瞬間にキックを止めず、コースから大きく逸れずに12.5mを泳ぎ切れること。',
        school_grade_band: 'high_elementary',
        school_grade_badge: '小5・6 クロール目安',
        school_guideline_note:
            '小学校 高学年「クロール（手・足・呼吸のコンビネーション）」の定着段階です。',
        match_keywords: ['クロール', 'コンビネーション', '12.5m', 'タイミング', '手足呼吸'],
    },
    {
        step_number: 14,
        stage_number: 3,
        stage_name: 'クロール',
        title: 'クロール25m完泳（リズミカルな呼吸と継続）',
        why_important:
            '小学生・ジュニア水泳における大きな目標である「25m完泳」を達成する練習です。スタートの壁蹴りからゴールタッチまで、呼吸と姿勢のバランスを維持して泳ぎ切ります。',
        goal_connection:
            '学校水泳の25m完泳はもちろん、「最後まで泳ぎ切れた」という大きな達成感が自信となり、次の4泳法挑戦への意欲に繋がります。',
        pool_approaches: [
            '壁蹴りストリームラインからの滑らかな泳ぎ出し',
            '後半のペース維持と水中での確実な息吐き',
            'ゴール壁までの姿勢保持と正確なタッチ',
        ],
        home_practice_title: '深呼吸リズム「4秒吐いて1秒吸う」練習',
        home_practice_desc:
            'おうちで「フーッ」と4秒間かけて息を吐き切り、「パッ」と1秒で素早く吸う呼吸サイクルを5セット練習し、後半の息切れを防ぎます。',
        clear_criteria:
            '途中で足を着いたり立ち止まったりせず、水中で息を吐く呼吸リズムと水平姿勢を保って25mを完泳できること。',
        school_grade_band: 'high_elementary',
        school_grade_badge: '小5・6 クロール目安',
        school_guideline_note:
            '小学校 高学年「クロールで続けて長く泳ぐ（25m〜50m程度の課題設定例）」の達成目標です。',
        match_keywords: ['25m', '完泳', 'クロール25', 'ペース配分', '後半', '持久力'],
    },
    {
        step_number: 15,
        stage_number: 3,
        stage_name: 'クロール',
        title: 'きれいなフォームでのクロール50m・ペース維持',
        why_important:
            '25mを泳ぎ切れるようになったあと、腕を大きく伸ばす「伸び」と一定ペースの呼吸を組み合わせることで、疲れにくくきれいなフォームで50m以上を余裕を持って泳げる力を養います。',
        goal_connection:
            '長い距離を楽に泳げるフォームが定着すると、記録会への挑戦や長距離泳、そして他泳法を学ぶ際の全身持久力の土台が完成します。',
        pool_approaches: [
            '入水後のひと伸びを意識したキャッチアップ練習',
            '折り返しタッチからのスムーズな再スタート',
            '50mを通したストロークテンポ安定練習',
        ],
        home_practice_title: '大きく前へ伸ばす「グライド肩伸ばし」ストレッチ',
        home_practice_desc:
            '両手を組んで頭の上へぐーっと背伸びし、左右交互に斜め上へ手を伸ばして肩甲骨周りの柔軟性を高めます。',
        clear_criteria:
            '前半から力みすぎず一定のリズムを保ち、腕を大きく使いながらきれいなフォームで50mを落ち着いて泳ぎ切れること。',
        school_grade_band: 'high_elementary',
        school_grade_badge: '小5・6〜中学 距離目安',
        school_guideline_note:
            '小学校 高学年（50m程度の連続泳）および中学校1・2年の「続けて長く泳ぐ」学習に該当します。',
        match_keywords: ['50m', 'キャッチアップ', '長距離', 'ペース維持', '折り返し'],
    },
    {
        step_number: 16,
        stage_number: 4,
        stage_name: '4泳法',
        title: '背泳ぎ25m完泳（ローリングと左右対称の腕回し）',
        why_important:
            '左右の肩を交互に軽く回すローリングを使いながら、小指から入水して親指から抜く背泳ぎ特有のストロークと安定した直線移動を身につけます。',
        goal_connection:
            'クロールとは異なる仰向けの全身連動を習得することで、水中でのボディコントロール力が高まり、25mを一定ペースで優雅に泳ぎ切れます。',
        pool_approaches: [
            '耳の横への小指入水＆手のひら外側セット',
            '体の横を最後まで押すフィニッシュ練習',
            '天井基準を保った左右対称ローリング',
        ],
        home_practice_title: '仰向けエア背泳ぎ（肩のローリング確認）',
        home_practice_desc:
            '立った姿勢または仰向けで、小指側から腕が頭の上へ上がる動きと肩を交互に軽く引く動きをゆっくり確認します。',
        clear_criteria:
            '耳の横から小指で入水して蛇行せずに真っすぐ進み、一定の呼吸とテンポで背泳ぎ25mをゴールタッチまで泳ぎ切れること。',
        school_grade_band: 'junior_high',
        school_grade_badge: '中学 4泳法目安',
        school_guideline_note:
            '中学校 保健体育「水泳（クロール・平泳ぎ・背泳ぎ・バタフライ）」の主要泳法のひとつです。',
        match_keywords: ['背泳ぎ', '小指入水', 'フィニッシュ', 'バック'],
    },
    {
        step_number: 17,
        stage_number: 4,
        stage_name: '4泳法',
        title: '平泳ぎのかえる足（あおり足防止とキック推進力）',
        why_important:
            '平泳ぎは他の泳法と異なり、足首を返して足の裏と内腿で水を挟み込む「かえる足（ウェッジキック）」が推進力の要です。左右のズレを防ぎ、しっかり進む足を育てます。',
        goal_connection:
            '正しいかえる足が身につくと、少ないエネルギーで長く進む平泳ぎの特徴を活かせるようになり、遠泳や学校水泳の長距離挑戦にも役立ちます。',
        pool_approaches: [
            'プールサイドでの足首返し＆つま先外向き確認',
            'ビート板持ちでの左右対称ウェッジキック',
            '蹴ったあとに2秒伸ばすグライド練習',
        ],
        home_practice_title: 'お布団でうつぶせ「かえる足首くるん」チェック',
        home_practice_desc:
            'うつぶせで膝を軽く曲げ、つま先を外側に向けて足首を90度に返す形と、かかとをくっつけて足を伸ばす動きを10回練習します。',
        clear_criteria:
            '左右対称にかかとを引きつけてつま先を外側へ返し、あおり足にならずに水を挟んで蹴り、伸びの時間を取れること。',
        school_grade_band: 'high_elementary',
        school_grade_badge: '小5・6 平泳ぎ目安',
        school_guideline_note:
            '小学校 高学年「平泳ぎ（足の裏全体で水を押し出すキックと伸び）」の基礎動作です。',
        match_keywords: ['かえる足', 'カエル足', '平泳ぎ', 'あおり足', '足首を返す', 'ウェッジキック'],
    },
    {
        step_number: 18,
        stage_number: 4,
        stage_name: '4泳法',
        title: '平泳ぎ25m完泳（腕と足のタイミング・グライド）',
        why_important:
            '平泳ぎは「手のかき・呼吸 → 足の引きつけ → キック → 伸び（グライド）」という順番のリズムがすべてです。手と足が同時に動いてしまわないよう、タイミングを整理して25mを泳ぎます。',
        goal_connection:
            'クロール・背泳ぎ・平泳ぎの3泳法を25mずつ完泳できるようになり、泳ぐ目的や疲れ具合に合わせて泳ぎ方を選べるようになります。',
        pool_approaches: [
            'プル・ブレス・キック・グライドの分解リズム練習',
            '呼吸で頭を上げすぎないあご引き動作',
            'ひと蹴りごとの「1・2」グライド推進',
        ],
        home_practice_title: '声に出して「パッ（手）・くるん（足）・スーッ（伸び）」',
        home_practice_desc:
            'おうちで平泳ぎの順番「手で丸を描いて息を吸い、足を引きつけて蹴ったら、手を伸ばして2秒スーッと伸びる」リズムを3回くり返します。',
        clear_criteria:
            '手のかきとキックの順番が崩れず、ひと蹴りごとの伸びを活かした正しいフォームで平泳ぎ25mを完泳できること。',
        school_grade_band: 'high_elementary',
        school_grade_badge: '小5・6 平泳ぎ目安',
        school_guideline_note:
            '小学校 高学年「平泳ぎ（手・足・呼吸のタイミング、25m〜50mの連続泳）」に対応します。',
        match_keywords: ['平泳ぎ', 'グライド', 'ひと蹴り', 'ブレス', '手と足のタイミング'],
    },
    {
        step_number: 19,
        stage_number: 4,
        stage_name: '4泳法',
        title: 'バタフライ（ドルフィンキックと2キック1プル・25m）',
        why_important:
            '体幹からのしなやかなうねりで両足を揃えて打つドルフィンキックと、「入水時」と「押し出し時」の2回のキックを腕に合わせるリズム（2キック1プル）を身につけます。',
        goal_connection:
            '競泳4泳法すべてを正しく泳ぎ切ることで、全身の連動性と体幹の強さが高まり、水泳に対する確かな技術的自信が得られます。',
        pool_approaches: [
            'けのび姿勢からの胸主導ドルフィンキック',
            '第1キック・第2キックのリズム分解練習',
            '前方への無理のない低い呼吸と両手タッチ',
        ],
        home_practice_title: '立って「お腹・腰の波打ちイルカ運動」',
        home_practice_desc:
            '両足を揃えて立ち、胸を軽く前へ出して腰を後ろへ引く小さな波の動きを10回行い、膝だけを使わない体幹のうねりを確認します。',
        clear_criteria:
            '2キック1プルのリズムと無理のない前方呼吸を保ったまま、両手同時タッチでバタフライ25mを完泳できること。',
        school_grade_band: 'junior_high',
        school_grade_badge: '中学 4泳法目安',
        school_guideline_note:
            '中学校 保健体育（平成29年告示より新設明記）の「バタフライ」に該当します。',
        match_keywords: ['バタフライ', 'ドルフィンキック', 'うねり', '2キック', '両手タッチ'],
    },
    {
        step_number: 20,
        stage_number: 4,
        stage_name: '4泳法',
        title: 'クイックターンと100m個人メドレー（4泳法の統合）',
        why_important:
            '壁での減速を抑えて素早く折り返すターン技術と、バタフライ・背泳ぎ・平泳ぎ・クロールの4泳法を各25mずつ正しいルールで泳ぎ切る、4泳法マスターの集大成です。',
        goal_connection:
            '4泳法とターン技術を自在に扱えるようになり、生涯スポーツとして長く安全に水泳を楽しみ続けられる確かな土台が完成します。',
        pool_approaches: [
            '壁際での前回り・タッチターン＆けのび接続',
            '種目ごとのルールに沿ったターン切り替え',
            '100m個人メドレーを通したペース配分',
        ],
        home_practice_title: '4泳法の順番イメージ「バタ・背・平・クロール」',
        home_practice_desc:
            'おうちで4泳法それぞれの呼吸のタイミングと折り返し壁タッチのルールを復習し、100m完泳のレースイメージを組み立てます。',
        clear_criteria:
            'バタフライ・背泳ぎ・平泳ぎ・クロールの各25mとターンを正しいルールで行い、余裕を持って100m個人メドレーを完泳できること。',
        school_grade_band: 'junior_high',
        school_grade_badge: '中学 複数泳法目安',
        school_guideline_note:
            '中学校 第3学年「身に付けた複数の泳法で続けて長く泳ぐ・速く泳ぐ」発展内容にあたります。',
        match_keywords: ['個人メドレー', 'クイックターン', 'タッチターン', '4泳法', 'メドレー', 'ターン'],
    },
];

/**
 * コーチからの直近の連絡テキストに含まれるキーワードをもとに、関連する練習ガイドを最大 maxCount 件抽出する
 */
export function findMatchedGuideSteps(
    recentMessages: string[],
    steps: SwimStepItem[],
    maxCount = 3
): Array<{ step: SwimStepItem; matchedKeywords: string[] }> {
    const combinedText = recentMessages
        .map((m) => (typeof m === 'string' ? m.trim() : ''))
        .filter(Boolean)
        .join('\n')
        .normalize('NFKC')
        .toLowerCase();

    if (!combinedText) return [];

    const scored: Array<{ step: SwimStepItem; matchedKeywords: string[] }> = [];

    for (const step of steps) {
        const keywords = step.match_keywords ?? [];
        const hits: string[] = [];
        for (const kw of keywords) {
            const normKw = kw.normalize('NFKC').toLowerCase();
            if (normKw && combinedText.includes(normKw)) {
                hits.push(kw);
            }
        }
        if (hits.length > 0) {
            scored.push({ step, matchedKeywords: hits });
        }
    }

    scored.sort((a, b) => {
        if (b.matchedKeywords.length !== a.matchedKeywords.length) {
            return b.matchedKeywords.length - a.matchedKeywords.length;
        }
        return a.step.step_number - b.step.step_number;
    });

    return scored.slice(0, maxCount);
}
