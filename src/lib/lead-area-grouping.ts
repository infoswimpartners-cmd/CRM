/**
 * 案件（leads）のエリア分類・正規化・グルーピング用純粋関数モジュール
 *
 * UI/DB/React に依存せず、表記揺れ・同音異字・同名地名の衝突回避を含めて
 * 案件の広域エリア（LeadRegionKey）および大阪・関西内サブエリア（OsakaSubAreaKey）を
 * 決定論的に分類する。
 */

export type LeadRegionKey = 'tokyo' | 'osaka' | 'kanagawa' | 'chiba' | 'saitama' | 'other'
export type OsakaSubAreaKey = 'osaka_city' | 'osaka_hokusetsu' | 'osaka_other' | 'kansai_other'

export interface LeadAreaClassification {
    region: LeadRegionKey
    regionLabel: string
    regionShortLabel: string
    osakaSubArea: OsakaSubAreaKey | null
    osakaSubAreaLabel: string | null
    badgeLabel: string
    badgeClassName: string
    accentBarClassName: string
}

export interface LeadAreaInput {
    area?: string | null
    lesson_location?: string | null
    confirmed_location?: string | null
    candidateLocations?: string[]
}

export interface RegionGroup<T> {
    region: LeadRegionKey
    label: string
    shortLabel: string
    accentBarClassName: string
    badgeClassName: string
    items: T[]
}

export const LEAD_REGION_ORDER: readonly LeadRegionKey[] = [
    'tokyo',
    'osaka',
    'kanagawa',
    'chiba',
    'saitama',
    'other',
]

export const OSAKA_SUB_AREA_ORDER: readonly OsakaSubAreaKey[] = [
    'osaka_city',
    'osaka_hokusetsu',
    'osaka_other',
    'kansai_other',
]

export interface RegionVisualMeta {
    label: string
    shortLabel: string
    badgeClassName: string
    accentBarClassName: string
    dotClassName: string
}

/** 地域ごとの表示メタ情報（WCAG AA 4.5:1以上準拠の配色トークン） */
export const LEAD_REGION_META: Record<LeadRegionKey, RegionVisualMeta> = {
    osaka: {
        label: '大阪・関西',
        shortLabel: '大阪・関西',
        badgeClassName: 'bg-teal-50 text-teal-800 border-teal-200',
        accentBarClassName: 'bg-teal-600',
        dotClassName: 'bg-teal-600',
    },
    tokyo: {
        label: '東京',
        shortLabel: '東京',
        badgeClassName: 'bg-sky-50 text-sky-800 border-sky-200',
        accentBarClassName: 'bg-sky-600',
        dotClassName: 'bg-sky-600',
    },
    kanagawa: {
        label: '神奈川',
        shortLabel: '神奈川',
        badgeClassName: 'bg-indigo-50 text-indigo-800 border-indigo-200',
        accentBarClassName: 'bg-indigo-600',
        dotClassName: 'bg-indigo-600',
    },
    chiba: {
        label: '千葉',
        shortLabel: '千葉',
        badgeClassName: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        accentBarClassName: 'bg-emerald-600',
        dotClassName: 'bg-emerald-600',
    },
    saitama: {
        label: '埼玉',
        shortLabel: '埼玉',
        badgeClassName: 'bg-amber-50 text-amber-800 border-amber-200',
        accentBarClassName: 'bg-amber-600',
        dotClassName: 'bg-amber-600',
    },
    other: {
        label: 'その他・未指定',
        shortLabel: 'その他',
        badgeClassName: 'bg-slate-100 text-slate-700 border-slate-200',
        accentBarClassName: 'bg-slate-500',
        dotClassName: 'bg-slate-500',
    },
}

/** 大阪・関西内サブエリアの表示ラベル */
export const OSAKA_SUB_AREA_LABELS: Record<OsakaSubAreaKey, string> = {
    osaka_city: '大阪市',
    osaka_hokusetsu: '北摂',
    osaka_other: '堺・東大阪・府内他',
    kansai_other: '兵庫・京都・他関西',
}

/**
 * テキストの前処理（NFKC正規化・ゼロ幅文字除去・小文字化・連続空白整理）
 */
export function normalizeAreaText(raw: string | null | undefined): string {
    if (!raw) return ''
    return raw
        .normalize('NFKC')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim()
}

const PLACEHOLDER_REGEX =
    /近隣施設\s*\(生徒様と相談の上決定\)|近隣公営プール\s*\(相談可能\)|生徒様と相談の上決定|相談の上決定|相談可能|未設定|未定|特になし|不明/g

/**
 * プレースホルダおよびPIIマスク文字列（***等）を除外して有効テキストのみ残す
 */
function stripPlaceholders(raw: string | null | undefined): string {
    const normalized = normalizeAreaText(raw)
    if (!normalized) return ''
    const cleaned = normalized
        .replace(PLACEHOLDER_REGEX, ' ')
        .replace(/\*+/g, ' ')
        .replace(/[,、/／|]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()

    // 「なし」単独、または記号のみの場合は無効値とみなす
    if (!cleaned || cleaned === 'なし' || cleaned === '-' || cleaned === 'ー') {
        return ''
    }
    return cleaned
}

/**
 * 検索用のコンパクトテキスト（空白除去版）と元テキストの双方でキーワード照合を行うヘルパー
 */
interface NormalizedTarget {
    text: string
    compact: string
}

function buildTarget(text: string): NormalizedTarget {
    return {
        text,
        compact: text.replace(/\s+/g, ''),
    }
}

function hasAny(target: NormalizedTarget, keywords: readonly string[]): boolean {
    for (const kw of keywords) {
        const normKw = kw.normalize('NFKC').toLowerCase()
        if (target.text.includes(normKw) || target.compact.includes(normKw.replace(/\s+/g, ''))) {
            return true
        }
    }
    return false
}

/**
 * ASCII英単語境界での一致判定（例: osaka / umeda の部分一致誤爆を防止）
 */
function hasAsciiWord(text: string, word: string): boolean {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`)
    return regex.test(text)
}

/**
 * キーワード群の中で最も長く一致したキーワードの長さ（空白除去後）を返す（不一致時は 0）
 * ※ 部分文字列包含による短い一般語（例: 本町, 谷町, 春日, 落合, 大宮, 大阪市）の誤爆を防止するため使用
 */
function maxMatchLength(target: NormalizedTarget, keywords: readonly string[]): number {
    let maxLen = 0
    for (const kw of keywords) {
        const normKw = kw.normalize('NFKC').toLowerCase()
        const compactKw = normKw.replace(/\s+/g, '')
        if (target.text.includes(normKw) || target.compact.includes(compactKw)) {
            if (compactKw.length > maxLen) {
                maxLen = compactKw.length
            }
        }
    }
    return maxLen
}

// ============================================================================
// 地域・路線・衝突回避キーワード定義
// ============================================================================

/** 明示的な大阪・関西の都道府県・自治体名（曖昧さなし） */
const EXPLICIT_OSAKA_PREFECTURE_OR_CITIES = [
    '大阪府', '大阪市', '堺市', '東大阪市', '吹田市', '豊中市', '高槻市', '茨木市',
    '池田市', '摂津市', '箕面市', '枚方市', '寝屋川市', '守口市', '門真市', '大東市',
    '四條畷市', '四条畷市', '交野市', '八尾市', '柏原市', '松原市', '藤井寺市', '羽曳野市',
    '富田林市', '河内長野市', '大阪狭山市', '高石市', '泉大津市', '和泉市', '岸和田市',
    '貝塚市', '泉佐野市', '泉南市', '阪南市', '島本町', '豊能町', '能勢町', '忠岡町',
    '熊取町', '田尻町', '岬町', '太子町', '河南町', '千早赤阪村',
]

const EXPLICIT_KANSAI_OTHER_PREFECTURE_OR_CITIES = [
    '兵庫県', '神戸市', '西宮市', '芦屋市', '尼崎市', '伊丹市', '宝塚市', '川西市',
    '明石市', '姫路市', '三田市', '加古川市', '淡路市', '南あわじ市', '洲本市', '猪名川町',
    '京都府', '京都市', '宇治市', '長岡京市', '向日市', '亀岡市', '城陽市', '京田辺市',
    '木津川市', '八幡市',
    '奈良県', '奈良市', '生駒市', '橿原市', '大和郡山市', '天理市', '香芝市', '王寺町',
    '滋賀県', '大津市', '草津市', '守山市', '栗東市', '彦根市', '長浜市', '近江八幡市',
    '和歌山県', '和歌山市',
]

/** 明示的な東京都・23区・多摩市部（曖昧な中央区・港区・北区は東京都付きのみ） */
const EXPLICIT_TOKYO_CITIES = [
    '東京都', '東京23区', '23区', '東京都中央区', '東京都港区', '東京都北区',
    '千代田区', '新宿区', '文京区', '台東区', '墨田区', '江東区', '品川区', '目黒区',
    '大田区', '世田谷区', '渋谷区', '中野区', '杉並区', '豊島区', '荒川区', '板橋区',
    '練馬区', '足立区', '葛飾区', '江戸川区',
    '武蔵野市', '三鷹市', '調布市', '府中市', '小金井市', '国分寺市', '国立市',
    '狛江市', '西東京市', '小平市', '東村山市', '立川市', '八王子市', '町田市',
    '日野市', '多摩市', '稲城市', '昭島市', '東大和市', '清瀬市', '東久留米市',
    '武蔵村山市', '福生市', '羽村市', '青梅市', 'あきる野市', '瑞穂町',
]

/** 明示的な神奈川県・自治体（横浜/川崎の固有区名は他府県政令指定都市との衝突ガード付きで別管理） */
const EXPLICIT_KANAGAWA_MUNICIPALITIES = [
    '神奈川県', '横浜市', '川崎市', '相模原市', '横須賀市', '藤沢市', '茅ヶ崎市',
    '鎌倉市', '逗子市', '平塚市', '大和市', '海老名市', '座間市', '厚木市', '小田原市',
    '秦野市', '伊勢原市', '綾瀬市', '三浦市', '葉山町', '寒川町', '大磯町',
]

/** 横浜市・川崎市の固有区名（鶴見区・西区・中区・南区・北区・緑区は同名衝突するため除外。対象外政令市併記時は無効化） */
const KANAGAWA_EXPLICIT_WARDS = [
    '青葉区', '都筑区', '港北区', '港南区', '戸塚区', '保土ケ谷区', '保土ヶ谷区',
    '磯子区', '金沢区', '神奈川区', '瀬谷区', '栄区', '泉区',
    '中原区', '高津区', '宮前区', '麻生区', '幸区', '川崎区',
]

/** 明示的な千葉県・自治体 */
const EXPLICIT_CHIBA_MUNICIPALITIES = [
    '千葉県', '千葉市', '浦安市', '市川市', '船橋市', '習志野市', '松戸市', '柏市',
    '流山市', '八千代市', '鎌ケ谷市', '鎌ヶ谷市', '我孫子市', '市原市', '佐倉市',
    '成田市', '木更津市', '大網白里市', '野田市', '印西市', '白井市', '四街道市',
    '袖ケ浦市', '君津市', '茂原市', '東金市',
]

/** 千葉市の固有区名 */
const CHIBA_EXPLICIT_WARDS = [
    '美浜区', '花見川区', '稲毛区', '若葉区',
]

/** 明示的な埼玉県・自治体 */
const EXPLICIT_SAITAMA_MUNICIPALITIES = [
    '埼玉県', 'さいたま市', '川口市', '戸田市', '蕨市', '草加市', '和光市', '朝霞市',
    '志木市', '新座市', '富士見市', 'ふじみ野市', '所沢市', '川越市', '越谷市',
    '三郷市', '八潮市', '春日部市', '上尾市', '入間市', '狭山市', '飯能市', '鴻巣市',
    '桶川市', '北本市', '久喜市', '蓮田市', '幸手市', '吉川市', '坂戸市', '鶴ヶ島市', '熊谷市',
]

/** さいたま市の固有区名 */
const SAITAMA_EXPLICIT_WARDS = [
    '大宮区', '浦和区', '見沼区', '岩槻区',
]

/** 対象エリア外の明示都道府県・都市（茨城や対象外政令指定都市の重複区名による誤分類防止用） */
const EXPLICIT_OUT_OF_SCOPE_REGIONS = [
    '茨城県', '茨城', '水戸市', 'つくば市', '土浦市', '日立市', '取手市', '守谷市',
    '栃木県', '宇都宮市', '小山市',
    '群馬県', '前橋市', '高崎市',
    '北海道', '札幌市', '宮城県', '仙台市', '福島県', '福島市',
    '新潟県', '新潟市', '長野県', '静岡県', '静岡市', '浜松市',
    '愛知県', '名古屋市', '岡山県', '岡山市', '広島県', '広島市',
    '福岡県', '福岡市', '北九州市', '熊本県', '熊本市', '沖縄県', '那覇市',
]

/** 関西固有の鉄道・路線・エリアシグナル（文脈判定用） */
const KANSAI_SIGNAL_KEYWORDS = [
    '大阪メトロ', 'osaka metro', 'osakametro', '阪急', '阪神', '南海', '京阪', '近鉄',
    '北大阪急行', '北急', '大阪モノレール', '大阪環状線', '御堂筋線', '谷町線',
    '四つ橋線', '堺筋線', '千日前線', '長堀鶴見緑地', '今里筋線', '泉北高速', '阪堺',
    '阪神なんば', 'jr京都線', 'jr神戸線', '阪和線', '大和路線', 'jr東西線', '学研都市線',
    '関西', '京阪神', '阪神間', '北摂', '南大阪', '泉州', '河内',
    '大阪', '兵庫', '神戸', '京都', '奈良', '滋賀', '和歌山',
    '新大阪', '梅田', '難波', 'なんば', '天王寺', '阿倍野', '心斎橋', '淀屋橋',
    '弁天町', '鶴橋', '玉造', '森ノ宮', '都島', '淀川', '東淀川', '西淀川', '生野',
    '住之江', '浪速', '此花', '住吉大社', '新福島',
    '都島区', '福島区', '此花区', '大正区', '天王寺区', '浪速区', '西淀川区', '東淀川区',
    '東成区', '生野区', '大阪市旭区', '城東区', '阿倍野区', '住吉区', '東住吉区', '西成区',
    '淀川区', '住之江区', '平野区',
    '吹田', '江坂', '豊中', '千里中央', '千里山', '北千里',
    '南千里', '高槻', '茨木', '箕面', '摂津', '枚方', '寝屋川', '守口', '門真', '八尾',
    '堺', 'なかもず', '中百舌鳥', '東大阪', '布施', '三宮', '三ノ宮', '夙川', '甲子園',
    '西宮', '芦屋', '尼崎', '伊丹', '宝塚', '河原町', '烏丸', '嵐山', '淡路島',
]

/** 関東固有の鉄道・路線・エリアシグナル（文脈判定用） */
const KANTO_SIGNAL_KEYWORDS = [
    '東京メトロ', '都営', '都電', '東京さくらトラム', '東急', '小田急', '京王', '井の頭線',
    '西武', '東武', '東上線', 'スカイツリーライン', 'アーバンパークライン', '東武野田線',
    '相鉄', '京急', '京浜急行', 'ゆりかもめ', 'りんかい線', 'つくばエクスプレス', '山手線',
    '京浜東北', '京葉線', '総武線', '南武線', '武蔵野線', '埼京線', '湘南新宿ライン',
    '高崎線', '宇都宮線', '常磐線', '青梅線', '五日市線', '横浜線', '根岸線', '横須賀線',
    '江ノ電', 'みなとみらい線', '横浜市営地下鉄', 'シーサイドライン', '京成', '新京成',
    '北総', '東葉高速', '埼玉高速鉄道', '日暮里・舎人ライナー', '日暮里舎人ライナー',
    '多摩モノレール', '関東', '東京都', '都内', '23区', '神奈川', '横浜', '川崎', '千葉', '埼玉',
]

/** 東京固有文脈シグナル */
const TOKYO_CONTEXT_KEYWORDS = [
    '東京', '23区', '都内', '都営', '東京メトロ', '山手線', '丸ノ内線', '銀座線',
    '半蔵門線', '日比谷線', '千代田線', '南北線', '大江戸線', '浅草線', '三田線',
    '都電', '多摩', '世田谷', '渋谷', '新宿', '目黒', '品川', '杉並', '練馬', '板橋',
    '豊島区', '千代田', '文京', '台東', '墨田', '江東', '大田', '中野', '荒川', '足立',
    '葛飾', '江戸川', '上板橋', '東武東上線', '小田急', '京王', '井の頭', '田園都市',
]

/** 神奈川固有文脈シグナル */
const KANAGAWA_CONTEXT_KEYWORDS = [
    '神奈川', '横浜', '川崎', '湘南', '相模原', '横須賀', '藤沢', '鎌倉', '小田原',
    '相鉄', 'みなとみらい', '横浜市営', 'シーサイドライン', '江ノ電', '南武線',
]

/** 千葉固有文脈シグナル */
const CHIBA_CONTEXT_KEYWORDS = [
    '千葉', '浦安', '市川', '船橋', '松戸', '柏', '習志野', '流山', '八千代',
    '新京成', '北総', '東葉高速', '京葉線', '総武線', 'アーバンパークライン', '東武野田線',
]

/** 埼玉固有文脈シグナル */
const SAITAMA_CONTEXT_KEYWORDS = [
    '埼玉', 'さいたま', '大宮', '浦和', '川口', '戸田', '蕨', '草加', '和光', '朝霞',
    '所沢', '川越', '越谷', '埼京線', '埼玉高速', '東武東上線',
]

// ============================================================================
// 汎用駅名・施設名・エリア名辞書（衝突解決後に評価）
// ============================================================================

const OSAKA_CITY_KEYWORDS = [
    '新大阪', '大阪市', '梅田', '東梅田', '西梅田', '大阪駅', '大阪梅田', '北新地',
    '中津', '茶屋町', '堂島', '中之島', '淀屋橋', '肥後橋', '本町', '堺筋本町',
    '阿波座', '九条', 'ドーム前', '心斎橋', '四ツ橋', '長堀橋', '松屋町', '難波',
    'なんば', 'jr難波', '大阪難波', '大国町', '恵美須町', '新今宮', '動物園前',
    '天王寺', '大阪阿部野橋', '阿倍野', '文の里', '昭和町', '西田辺', '長居',
    'あびこ', '住吉大社', '住之江', '住之江公園', '北加賀屋', '玉出', '天下茶屋',
    '岸里', '弁天町', '朝潮橋', '大阪港', 'コスモスクエア', '南港',
    'ユニバーサルシティ', '西九条', '野田阪神', '阪神野田', 'jr野田', '新福島',
    '天満', '天神橋筋', '南森町', '大阪天満宮', '天満橋', '北浜', '谷町四丁目',
    '谷町六丁目', '谷町九丁目', '谷町', '大阪上本町', '上本町', '鶴橋', '玉造',
    '森ノ宮', '大阪城公園', '大阪ビジネスパーク', '都島', '野江', '関目',
    '蒲生四丁目', '今福鶴見', '横堤', '鶴見緑地', '緑橋', '深江橋', '今里',
    '新深江', '小路', '北巽', '南巽', '桃谷', '寺田町', '美章園', '東部市場前',
    '喜連瓜破', '出戸', '針中野', '駒川中野', '矢田', '十三', '南方', '西中島南方',
    '崇禅寺', '上新庄', '相川', '神崎川', '塚本', '御幣島', '千林大宮',
    '太子橋今市', '新森古市', '真田山', '扇町', '中崎町', '千日前', '西長堀',
    '汐見橋', '東淀川', '西淀川', '淀川', '此花', '浪速', '東成', '生野',
    '都島区', '福島区', '此花区', '大正区', '天王寺区', '浪速区',
    '西淀川区', '東淀川区', '東成区', '生野区', '旭区', '城東区', '阿倍野区',
    '住吉区', '東住吉区', '西成区', '淀川区', '住之江区', '平野区',
    '大阪市中央屋内プール', '大阪市立北スポーツセンター', '都島屋内プール',
    '大阪プール', 'なみはや',
]

const OSAKA_HOKUSETSU_KEYWORDS = [
    '北摂', '吹田市', '豊中市', '高槻市', '茨木市', '池田市', '摂津市', '箕面市',
    '島本町', '豊能町', '能勢町', '吹田', '江坂', '千里山', '南千里', '北千里',
    '万博記念公園', '万博', '岸辺', '正雀', '関大前', '豊津', '桃山台', '豊中',
    '千里中央', '緑地公園', '服部天神', '曽根', '岡町', '庄内', '蛍池', '少路',
    '柴原', '大阪空港', '伊丹空港', 'マリンフード豊中', '豊島温水プール',
    '高槻', '摂津富田', '上牧', '茨木', '南茨木', '総持寺', '彩都西', '宇野辺',
    '沢良宜', '石橋阪大前', '石橋阪大', '五月山', '摂津', '千里丘', '箕面',
    '箕面萱野', '箕面船場阪大前', '箕面船場', '牧落', '水無瀬', '島本',
    '摂津市立温水プール', '芝生総合体育館', '片山市民プール', '北千里市民プール',
    '山田駅',
]

const OSAKA_OTHER_KEYWORDS = [
    '東大阪市', '東大阪', '大阪狭山市', '大阪狭山', '堺市', '枚方市', '寝屋川市',
    '守口市', '門真市', '大東市', '四條畷市', '四条畷市', '交野市', '八尾市',
    '柏原市', '松原市', '藤井寺市', '羽曳野市', '富田林市', '河内長野市', '高石市',
    '泉大津市', '和泉市', '岸和田市', '貝塚市', '泉佐野市', '泉南市', '阪南市',
    '堺駅', '堺東', 'なかもず', '中百舌鳥', '三国ヶ丘', '深井', '鳳', '北花田',
    '新金岡', '泉ヶ丘', '栂・美木多', '光明池', '美原区', '布施', '小阪', '河内小阪',
    '八戸ノ里', '荒本', '瓢箪山', '東花園', '河内永和', '高井田', '徳庵',
    '鴻池新田', '枚方', '樟葉', 'くずは', '光善寺', '香里園', '寝屋川', '萱島',
    '守口', '大日', '門真', '古川橋', '住道', '四条畷', '四條畷', '忍ヶ丘',
    '交野', '河内磐船', '八尾', '久宝寺', '志紀', '柏原', '河内松原', '藤井寺',
    '古市', '羽曳野', '恵我ノ荘', '富田林', '金剛', '河内長野', '高石', '羽衣',
    '泉大津', '和泉中央', '和泉府中', '岸和田', '貝塚', '泉佐野', 'りんくうタウン',
    '泉南', '阪南', '南河内', '北河内', '中河内', '泉州', '南大阪', 'ラクタブドーム',
]

const KANSAI_OTHER_KEYWORDS = [
    '兵庫県', '神戸市', '神戸', '三宮', '三ノ宮', '新長田', '名谷', '西神中央',
    '六甲道', '六甲', '摂津本山', '御影', '魚崎', '垂水', '舞子', '須磨', '板宿',
    'ハーバーランド', '西宮', '甲子園', '夙川', '苦楽園口', '鳴尾', '芦屋', '打出',
    '尼崎', '塚口', '武庫之荘', '立花', '園田', '杭瀬', '出屋敷', '伊丹', '新伊丹',
    '稲野', '宝塚', '逆瀬川', '仁川', '売布神社', '中山観音', '川西能勢口',
    '川西池田', '明石', '西明石', '姫路', '三田市', '新三田', '加古川', '猪名川',
    '淡路島', '淡路市', '南あわじ', '洲本',
    '京都府', '京都市', '京都', '烏丸', '河原町', '四条大宮', '祇園四条', '出町柳',
    '北大路', '松ヶ崎', '国際会館', '二条', '円町', '太秦', '嵐山', '嵯峨嵐山',
    '桂川', '洛西口', '西院', '西京極', '向日町', '東向日', '西向日', '長岡京',
    '長岡天神', '山科', '伏見', '桃山', '丹波橋', '中書島', '宇治', '城陽',
    '京田辺', '松井山手', '亀岡', '木津川', '八幡市',
    '奈良県', '奈良市', '奈良', '近鉄奈良', '新大宮', '大和西大寺', '西大寺',
    '学園前', '富雄', '生駒', '東生駒', '王寺', '橿原', '大和八木', '大和郡山',
    '天理', '香芝', '五位堂', '法隆寺',
    '滋賀県', '大津市', '大津駅', '大津京', '膳所', '石山', '瀬田', '草津市', '草津駅', '南草津',
    '守山', '栗東', '野洲', '近江八幡', '彦根', '長浜', '堅田', '比叡山坂本',
    '和歌山県', '和歌山市', '和歌山', '海南', '岩出',
]

const TOKYO_KEYWORDS = [
    // 東京23区・多摩主要駅・地名
    '渋谷', '恵比寿', '広尾', '代官山', '原宿', '表参道', '外苑前', '青山',
    '代々木', '笹塚', '幡ヶ谷', '千駄ヶ谷', '参宮橋', '初台', '代田橋',
    '目黒', '中目黒', 'なかめぐ', '祐天寺', '学芸大学', '都立大学', '自由が丘',
    '五本木', '駒場東大前', '駒場', '洗足', '不動前', '碑文谷', '下目黒', '上大崎',
    '世田谷', '三軒茶屋', '池尻大橋', '二子玉川', '成城', '下北沢', '桜新町',
    '用賀', '駒沢', '経堂', '千歳烏山', '千歳船橋', '祖師ヶ谷', '明大前', '尾山台',
    '等々力', '上野毛', '豪徳寺', '梅ヶ丘', '喜多見', '奥沢', '松陰神社',
    '品川', '大崎', '五反田', '大井町', '武蔵小山', '目黒本町', '西小山', '戸越',
    '中延', '旗の台', '青物横丁', '天王洲アイル', '北品川', '新馬場', '鮫洲',
    '立会川', '品川シーサイド', '西大井', '荏原',
    '田町', '白金', '麻布', '六本木', '赤坂', '高輪', '芝浦', '浜松町', '新橋',
    '虎ノ門', '乃木坂', '汐留', 'お台場', '神谷町', '赤羽橋', '大門', '港南',
    '蒲田', '大森', '矢口', '羽田', '平和島', '池上', '雪が谷大塚', '雪谷',
    '田園調布', '多摩川', '馬込', '雑色', '六郷土手', '洗足池', '大岡山',
    '銀座', '八重洲', '勝どき', '月島', '築地', '晴海', '東京駅', '人形町',
    '水天宮', '茅場町', '八丁堀', '馬喰町', '新富町', '東日本橋', '浜町', '三越前',
    '小伝馬町',
    '千代田', '神田', '秋葉原', '御茶ノ水', '新御茶ノ水', '九段下', '飯田橋',
    '半蔵門', '麹町', '大手町', '有楽町', '市ヶ谷', '市ケ谷', '四ツ谷', '水道橋',
    '神保町', '永田町', '霞ヶ関', '霞ケ関', '溜池山王', '国会議事堂前', '末広町',
    '新宿', '高田馬場', '早稲田', '神楽坂', '四谷', '大久保', '新大久保', '落合',
    '中井', '曙橋', '牛込', '信濃町',
    '江東', '豊洲', '有明', '東雲', '門前仲町', '木場', '清澄白河', '東陽町',
    '亀戸', '辰巳', '新木場', '森下', '南砂町', '西大島', '越中島', '国際展示場',
    '墨田', '錦糸町', '押上', '両国', '曳舟', '菊川', '本所吾妻橋', '鐘ヶ淵',
    '江戸川', '西葛西', '葛西', '船堀', '一之江', '瑞江', '小岩', '平井', '篠崎',
    '杉並', '荻窪', '高円寺', '新高円寺', '東高円寺', '阿佐ヶ谷', '阿佐ケ谷',
    '西荻窪', '高井戸', '永福町', '西永福', '浜田山', '方南町', '久我山', '井荻',
    '上井草', '八幡山', '富士見ヶ丘',
    '練馬', '光が丘', '石神井', '大泉学園', '江古田', '氷川台', '平和台', '中村橋',
    '富士見台', '上石神井', '新江古田', '落合南長崎',
    '中野', '東中野', '新中野', '中野坂上', '野方', '鷺ノ宮', '鷺ノ宮', '新井薬師前',
    '池袋', '大塚', '巣鴨', '駒込', '目白', '要町', '千川', '椎名町', '東長崎', '新大塚',
    '文京', '本郷', '後楽園', '茗荷谷', '護国寺', '千駄木', '根津', '白山', '千石',
    '湯島', '春日', '東大前', '本駒込',
    '台東', '上野', '浅草', '御徒町', '鶯谷', '浅草橋', '蔵前', '田原町', '入谷',
    '三ノ輪', '稲荷町',
    '赤羽', '王子', '田端', '十条', '東十条', '浮間舟渡', '西ケ原', '志茂',
    '荒川', '日暮里', '西日暮里', '南千住', '町屋', '三河島', '三ノ輪橋',
    '板橋', '成増', '高島平', '志村', 'ときわ台', '大山駅', '中板橋', '上板橋', '板橋本町',
    '足立', '北千住', '綾瀬', '北綾瀬', '西新井', '竹ノ塚', '五反野', '梅島', '大師前',
    '葛飾', '亀有', '金町', '新小岩', '青砥', '京成立石', '柴又', '堀切菖蒲園', 'お花茶屋',
    // 多摩・東京市部
    '武蔵野', '吉祥寺', '武蔵境', '井の頭公園', '三鷹', '調布', '仙川', 'つつじヶ丘',
    '国領', '布田', '飛田給', '柴崎', '府中', '分倍河原', '聖蹟桜ヶ丘', '国分寺',
    '西国分寺', '小金井', '武蔵小金井', '東小金井', '小平', '花小金井', '一橋学園',
    '町田', '成瀬', '南町田', '鶴川', '玉川学園前', '八王子', '高尾', '南大沢',
    '立川', '多摩センター', '西東京', '田無', 'ひばりヶ丘', '東村山', '青梅',
    '河辺', '羽村', '小作', '狛江', '和泉多摩川', '稲城', '昭島', '日野', '国立',
    // 登録施設名（東京）
    'ひがし健康プラザ', '代官山スポーツプラザ', '上原中学校', '東京体育館',
    '南部地区プール', '西部地区プール', '五本木小学校', '駒場体育館', '日野学園',
    '品川学園', '品川健康センター', '荏原文化センター', '戸越体育館',
    'ワールドシティータワーズ', '港南プール', '三田中学校', '御成門中学校',
    '高松中学校', '本村小学校', '城東小学校', '日本橋小学校', '晴海西小学校',
    '晴美西小学校', '中央区立総合スポーツセンター', '麹町小学校', '有明スポーツセンター',
    '深川北スポーツセンター', '深川スポーツセンター', '江東区スポーツ会館',
    '東京アクアティクスセンター', 'bumb', 'ひがしんアリーナ', '矢口区民センター',
    '太子堂中学校', '玉川中学校温水プール', '高井戸温水プール', '上井草スポーツセンター',
    '杉並第十小学校', 'コズミックスポーツセンター', '富士森公園', 'アクアブルー多摩',
    '住友金属鉱山アリーナ',
]

const KANAGAWA_KEYWORDS = [
    // 川崎
    '川崎', '武蔵中原', '中原', '武蔵小杉', '新丸子', '元住吉', '向河原', '平間',
    '溝の口', '武蔵溝ノ口', '高津', '二子新地', '梶が谷', '津田山', '久地',
    '鹿島田', '新川崎', '矢向', '八丁畷', '川崎大師', '登戸', '向ヶ丘遊園',
    '生田', '読売ランド前', '稲田堤', '中野島', '宿河原', '鷺沼', '宮前平',
    '宮崎台', '新百合ヶ丘', '百合ヶ丘', '柿生', '栗平', '若葉台',
    // 横浜
    '横浜', '青葉台', 'たまプラーザ', 'あざみ野', '市が尾', '藤が丘', '江田',
    '田奈', 'こどもの国', '長津田', '鴨居', '十日市場', '日吉', '綱島', '大倉山',
    '菊名', '妙蓮寺', '新横浜', '小机', '新羽', '北新横浜', 'センター北', 'センター南',
    '仲町台', '北山田', '東山田', 'みなとみらい', '桜木町', '高島町', '平沼橋',
    '関内', '中華街', '石川町', '保土ケ谷', '保土ヶ谷', '金沢八景', '金沢文庫',
    '磯子', '新杉田', '本牧', '泥亀', '東神奈川', '反町', '白楽', '戸塚', '上大岡',
    '東戸塚', '二俣川', '三ツ境', '天王町',
    // その他神奈川
    '横須賀', '追浜', '久里浜', '逸見', '藤沢', '湘南台', '辻堂', '江ノ島', '鎌倉',
    '大船', '逗子', '茅ヶ崎', '平塚', '相模原', '橋本', '相模大野', '中央林間',
    '海老名', '本厚木', '厚木', '小田原', '湘南', 'つくし野', 'すずかけ台', 'つきみ野',
    // 登録施設名（神奈川）
    '横浜国際プール', '西スポーツセンター', 'すこやかん', 'とどろきアリーナ',
    '中原市民館', '高津スポーツセンター',
]

const CHIBA_KEYWORDS = [
    '船橋', '西船橋', '東船橋', '南船橋', '新船橋', '北習志野', '津田沼', '下総中山',
    '船橋法典', '船橋日大前', '市川', '本八幡', '行徳', '妙典', '南行徳', '浦安',
    '新浦安', '舞浜', '松戸', '新松戸', '北松戸', '馬橋', '五香', '八柱', '東松戸',
    '柏市', '柏駅', '南柏', '北柏', '柏の葉', '新柏', '豊四季', '八千代', '八千代台',
    '勝田台', '習志野', '新習志野', '流山', 'おおたかの森', '海浜幕張', '幕張',
    '検見川浜', '稲毛', '稲毛海岸', '千葉駅', '千葉みなと', '蘇我', '西千葉', '本千葉',
    'みつわ台', '大網', '木更津', '鎌ケ谷', '鎌ヶ谷', '我孫子', '佐倉', '成田', '印西',
    // 登録施設名（千葉）
    '千葉国際水泳場', '千葉県国際総合水泳場', '千葉公園', 'グランドニッコー東京ベイ',
    'リフレッシュプラザ柏', 'グラスポ', '法典公園', '塩浜市民体育館', 'バルドラール浦安',
]

const SAITAMA_KEYWORDS = [
    'さいたま', '大宮', '浦和', '与野', '南浦和', '武蔵浦和', '北浦和', '東浦和',
    '西浦和', '中浦和', '川口', '西川口', '東川口', '鳩ヶ谷', '戸田', '戸田公園',
    '北戸田', '蕨', '草加', '獨協大学前', '谷塚', '新田', '和光', '朝霞', '志木',
    '新座', '富士見', 'ふじみ野', '上福岡', '所沢', '新所沢', '小手指', '航空公園',
    '川越', '本川越', '越谷', '南越谷', '新越谷', 'レイクタウン', 'せんげん台',
    '三郷', '八潮', '春日部', '上尾', '入間', '狭山ヶ丘', '狭山市', '飯能', '熊谷',
    // 登録施設名（埼玉）
    'わぴあ', '広沢複合施設', '下落合プール', '青木町公園',
]

/** 東京23区実在の同名7語（関西シグナルがなければ東京デフォルト） */
const TOKYO_AMBIGUOUS_SEVEN = [
    '日本橋', '京橋', '住吉', '長原', '港区', '中央区', '北区',
]

/** 東京23区に存在しない区名・大阪地名（東京へは絶対にフォールバックしない） */
const NON_TOKYO_AMBIGUOUS_SIX = [
    '東区', '南区', '西区', '大正', '福島', '桜川',
]

/**
 * 地域判定の内部結果（曖昧デフォルトによる仮決定か、明確確定かを区別する）
 */
interface RegionResolution {
    region: LeadRegionKey
    isTentativeAmbiguous: boolean
}

/**
 * 単一テキスト（正規化・プレースホルダ除去済み）から広域エリアを判定する
 */
function resolveRegionFromText(cleanText: string): RegionResolution {
    if (!cleanText) {
        return { region: 'other', isTentativeAmbiguous: false }
    }

    const target = buildTarget(cleanText)
    const hasOsakaEnglish = hasAsciiWord(target.text, 'osaka')
    const hasUmedaEnglish = hasAsciiWord(target.text, 'umeda')
    const hasKansaiSignal =
        hasAny(target, KANSAI_SIGNAL_KEYWORDS) || hasOsakaEnglish || hasUmedaEnglish
    const hasKantoSignal = hasAny(target, KANTO_SIGNAL_KEYWORDS)
    const hasTokyoCtx = hasAny(target, TOKYO_CONTEXT_KEYWORDS)
    const hasKanagawaCtx = hasAny(target, KANAGAWA_CONTEXT_KEYWORDS)
    const hasChibaCtx = hasAny(target, CHIBA_CONTEXT_KEYWORDS)
    const hasSaitamaCtx = hasAny(target, SAITAMA_CONTEXT_KEYWORDS)

    // ------------------------------------------------------------------------
    // 手順3: 明示的な都道府県名・政令指定都市名・固有区市の最優先判定（最長一致比較）
    // ------------------------------------------------------------------------
    const outOfScopeScore = maxMatchLength(target, EXPLICIT_OUT_OF_SCOPE_REGIONS)
    const hasOutOfScope = outOfScopeScore > 0

    // 対象外都道府県・政令指定都市が併記されている場合は、単独区名（仙台市青葉区等）の誤爆を防ぐため区名リストを無効化
    const explicitCandidates: Array<{ region: LeadRegionKey; score: number }> = [
        {
            region: 'osaka',
            score: Math.max(
                maxMatchLength(target, EXPLICIT_OSAKA_PREFECTURE_OR_CITIES),
                maxMatchLength(target, EXPLICIT_KANSAI_OTHER_PREFECTURE_OR_CITIES)
            ),
        },
        { region: 'tokyo', score: maxMatchLength(target, EXPLICIT_TOKYO_CITIES) },
        {
            region: 'kanagawa',
            score: Math.max(
                maxMatchLength(target, EXPLICIT_KANAGAWA_MUNICIPALITIES),
                hasOutOfScope ? 0 : maxMatchLength(target, KANAGAWA_EXPLICIT_WARDS)
            ),
        },
        {
            region: 'chiba',
            score: Math.max(
                maxMatchLength(target, EXPLICIT_CHIBA_MUNICIPALITIES),
                hasOutOfScope ? 0 : maxMatchLength(target, CHIBA_EXPLICIT_WARDS)
            ),
        },
        {
            region: 'saitama',
            score: Math.max(
                maxMatchLength(target, EXPLICIT_SAITAMA_MUNICIPALITIES),
                hasOutOfScope ? 0 : maxMatchLength(target, SAITAMA_EXPLICIT_WARDS)
            ),
        },
    ]
    const bestExplicit = explicitCandidates.reduce((best, cur) =>
        cur.score > best.score ? cur : best
    )
    if (bestExplicit.score > 0 && bestExplicit.score >= outOfScopeScore) {
        return { region: bestExplicit.region, isTentativeAmbiguous: false }
    }

    // 対象外都道府県・政令指定都市が明示され、対象5地域の明示自治体がない場合は重複区名（中央区/北区/港区/青葉区等）を含めて other とする
    if (hasOutOfScope) {
        return { region: 'other', isTentativeAmbiguous: false }
    }

    // 茨木 vs 茨城
    if (hasAny(target, ['茨木'])) {
        return { region: 'osaka', isTentativeAmbiguous: false }
    }

    // ------------------------------------------------------------------------
    // 手順5: 同音異字・同名地名の衝突回避ルール（固有地名・曖昧語を辞書より先に評価）
    // ------------------------------------------------------------------------

    // 5-1. 「和泉」（和泉多摩川 vs 和泉市・和泉中央・和泉府中）
    if (hasAny(target, ['和泉'])) {
        if (hasAny(target, ['和泉多摩川']) || hasTokyoCtx) {
            return { region: 'tokyo', isTentativeAmbiguous: false }
        }
        if (hasAny(target, ['和泉中央', '和泉府中', '和泉大宮', '光明池', '北信太']) || hasKansaiSignal) {
            return { region: 'osaka', isTentativeAmbiguous: false }
        }
        // 文脈のない「和泉」単独は誤爆防止のため他キーワードへ委ねる（一致なければ other）
    }

    // 5-2. 「松原」（世田谷区松原・東松原 vs 松原市・河内松原）
    if (hasAny(target, ['松原'])) {
        if (hasAny(target, ['世田谷区松原', '東松原']) || hasTokyoCtx) {
            return { region: 'tokyo', isTentativeAmbiguous: false }
        }
        if (hasAny(target, ['河内松原', '布忍', '高見ノ里']) || hasKansaiSignal) {
            return { region: 'osaka', isTentativeAmbiguous: false }
        }
    }

    // 5-3. 「豊島」（豊島温水プール・豊中文脈 vs 豊島区）
    if (hasAny(target, ['豊島'])) {
        if (hasAny(target, ['豊島温水プール']) || hasKansaiSignal) {
            return { region: 'osaka', isTentativeAmbiguous: false }
        }
        if (hasTokyoCtx) {
            return { region: 'tokyo', isTentativeAmbiguous: false }
        }
        return { region: 'tokyo', isTentativeAmbiguous: true }
    }

    // 5-4. 「淡路」（淡路町/東京 vs 淡路島/兵庫 vs 淡路駅/大阪）
    if (hasAny(target, ['淡路'])) {
        if (hasAny(target, ['淡路町']) || hasTokyoCtx) {
            return { region: 'tokyo', isTentativeAmbiguous: false }
        }
        if (hasAny(target, ['淡路島', '南あわじ', '洲本'])) {
            return { region: 'osaka', isTentativeAmbiguous: false }
        }
        // 「淡路駅」または単独「淡路」は関西主要駅として大阪分類
        return { region: 'osaka', isTentativeAmbiguous: !hasKansaiSignal && !hasAny(target, ['淡路駅']) }
    }

    // 5-5. 「野田」（野田市/千葉 vs 野田阪神/JR野田/大阪 vs 単独）
    if (hasAny(target, ['野田'])) {
        if (hasAny(target, ['東武野田線', 'アーバンパークライン']) || hasChibaCtx) {
            return { region: 'chiba', isTentativeAmbiguous: false }
        }
        if (hasAny(target, ['野田阪神', '阪神野田', 'jr野田']) || hasKansaiSignal) {
            return { region: 'osaka', isTentativeAmbiguous: false }
        }
        // 文脈なしの単独「野田」は other（誤分類防止）
        if (target.compact === '野田' || target.compact === '野田駅') {
            return { region: 'other', isTentativeAmbiguous: false }
        }
    }

    // 5-6. 「大宮」（四条大宮/千林大宮/新大宮 vs 大宮/埼玉）
    if (hasAny(target, ['大宮'])) {
        if (hasAny(target, ['四条大宮', '千林大宮', '新大宮']) || hasKansaiSignal) {
            return { region: 'osaka', isTentativeAmbiguous: false }
        }
        return { region: 'saitama', isTentativeAmbiguous: false }
    }

    // 5-7. 「池田」（池田市・石橋阪大・北摂 vs 対象外）
    if (hasAny(target, ['池田'])) {
        if (hasAny(target, ['北海道'])) {
            return { region: 'other', isTentativeAmbiguous: false }
        }
        return { region: 'osaka', isTentativeAmbiguous: false }
    }

    // 5-8. 「三田」（兵庫県三田・三田市 vs 東京都港区三田）
    if (hasAny(target, ['三田'])) {
        if (hasAny(target, ['新三田', 'ウッディタウン', 'フラワータウン']) || hasKansaiSignal) {
            return { region: 'osaka', isTentativeAmbiguous: false }
        }
        if (hasTokyoCtx) {
            return { region: 'tokyo', isTentativeAmbiguous: false }
        }
        return { region: 'tokyo', isTentativeAmbiguous: true }
    }

    // 5-9. 「千歳」（千歳烏山・千歳船橋・世田谷区千歳 vs 単独/北海道）
    if (hasAny(target, ['千歳'])) {
        if (hasAny(target, ['千歳烏山', '千歳船橋', '千歳台', '千歳温水プール']) || hasTokyoCtx) {
            return { region: 'tokyo', isTentativeAmbiguous: false }
        }
        return { region: 'other', isTentativeAmbiguous: false }
    }

    // 5-10. 「鶴見」（横浜市鶴見区・鶴見駅 vs 大阪市鶴見区・鶴見緑地）
    if (hasAny(target, ['鶴見'])) {
        if (hasAny(target, ['鶴見緑地', '今福鶴見']) || hasKansaiSignal) {
            return { region: 'osaka', isTentativeAmbiguous: false }
        }
        if (hasAny(target, ['鶴見区', '鶴見駅', '京急鶴見']) || hasKanagawaCtx || !hasKansaiSignal) {
            return { region: 'kanagawa', isTentativeAmbiguous: !hasKanagawaCtx && !hasAny(target, ['鶴見区', '鶴見駅']) }
        }
    }

    // 5-11. 「元町」（横浜 vs 神戸）
    if (hasAny(target, ['元町']) && !hasAny(target, ['元町・中華街'])) {
        if (hasKanagawaCtx) {
            return { region: 'kanagawa', isTentativeAmbiguous: false }
        }
        if (hasKansaiSignal) {
            return { region: 'osaka', isTentativeAmbiguous: false }
        }
        if (target.compact === '元町' || target.compact === '元町駅') {
            return { region: 'other', isTentativeAmbiguous: false }
        }
    }

    // 5-12. 「桜川」（東京板橋区上板橋・東武東上線文脈 vs 大阪文脈 vs 単独）
    if (hasAny(target, ['桜川'])) {
        if (hasAny(target, ['上板橋', '東武東上線', '板橋']) || hasTokyoCtx) {
            return { region: 'tokyo', isTentativeAmbiguous: false }
        }
        if (hasKansaiSignal) {
            return { region: 'osaka', isTentativeAmbiguous: false }
        }
        // 文脈のない単独「桜川」は絶対に東京へフォールバックしない
        if (target.compact === '桜川' || target.compact === '桜川駅') {
            return { region: 'other', isTentativeAmbiguous: false }
        }
    }

    // 5-13. 東京23区に存在しない区名・大阪地名（東区・南区・西区・大正・福島）
    // ※ 絶対に 'tokyo' にフォールバックしない（ただし「新福島」は大阪固有駅名として手順5-13の対象外）
    if (hasAny(target, ['東区', '南区', '西区', '大正', '福島']) && !hasAny(target, ['新福島'])) {
        if (hasKansaiSignal) {
            return { region: 'osaka', isTentativeAmbiguous: false }
        }
        if (hasKanagawaCtx || hasAny(target, ['西スポーツセンター'])) {
            return { region: 'kanagawa', isTentativeAmbiguous: false }
        }
        if (hasSaitamaCtx) {
            return { region: 'saitama', isTentativeAmbiguous: false }
        }
        // 他の明確な関東・関西キーワード（例：渋谷等）が併記されていなければ other
        if (!hasKantoSignal) {
            return { region: 'other', isTentativeAmbiguous: false }
        }
    }

    // 5-14. 東京実在の同名7語（日本橋・京橋・住吉・長原・港区・中央区・北区）
    // ※ 「元住吉」(神奈川)や「住吉大社」(大阪)など、より長い固有名詞を含む場合は単独「住吉」扱いしない
    if (hasAny(target, ['住吉大社'])) {
        return { region: 'osaka', isTentativeAmbiguous: false }
    }
    if (hasAny(target, ['元住吉'])) {
        return { region: 'kanagawa', isTentativeAmbiguous: false }
    }
    if (hasAny(target, TOKYO_AMBIGUOUS_SEVEN)) {
        if (hasKansaiSignal) {
            return { region: 'osaka', isTentativeAmbiguous: false }
        }
        // 他地域（横浜/千葉/埼玉）の文脈が明示されている場合を先に除外（政令指定都市付きは手順3で解決済み）
        if (hasKanagawaCtx) {
            return { region: 'kanagawa', isTentativeAmbiguous: false }
        }
        if (hasChibaCtx) {
            return { region: 'chiba', isTentativeAmbiguous: false }
        }
        if (hasSaitamaCtx) {
            return { region: 'saitama', isTentativeAmbiguous: false }
        }
        return { region: 'tokyo', isTentativeAmbiguous: !hasTokyoCtx }
    }

    // ------------------------------------------------------------------------
    // 手順6: 一般市区町村・駅名・登録施設名辞書による最長一致解決
    // ------------------------------------------------------------------------
    // 「本町」は全国に存在する一般町名のため、単独または関西シグナル併用時以外はスコアを下げて他地域を優先する
    const osakaDictWithoutGenericHommachi = OSAKA_CITY_KEYWORDS.filter((kw) => kw !== '本町')
    const rawOsakaScore = Math.max(
        maxMatchLength(target, osakaDictWithoutGenericHommachi),
        maxMatchLength(target, OSAKA_HOKUSETSU_KEYWORDS),
        maxMatchLength(target, OSAKA_OTHER_KEYWORDS),
        maxMatchLength(target, KANSAI_OTHER_KEYWORDS),
        maxMatchLength(target, KANSAI_SIGNAL_KEYWORDS),
        hasOsakaEnglish ? 5 : 0,
        hasUmedaEnglish ? 5 : 0
    )
    const osakaScore =
        rawOsakaScore > 0
            ? rawOsakaScore + (hasKansaiSignal ? 0.5 : 0)
            : hasAny(target, ['本町'])
              ? 1.5
              : 0

    const tokyoDictScore = maxMatchLength(target, TOKYO_KEYWORDS)
    const kanagawaDictScore = maxMatchLength(target, KANAGAWA_KEYWORDS)
    const chibaDictScore = maxMatchLength(target, CHIBA_KEYWORDS)
    const saitamaDictScore = maxMatchLength(target, SAITAMA_KEYWORDS)

    // 同文字数タイブレーク用に地域文脈シグナルがあれば +0.5 を加算（1文字以上の差は覆さない）
    const regionScores: Array<{ region: LeadRegionKey; score: number }> = [
        { region: 'osaka', score: osakaScore },
        { region: 'tokyo', score: tokyoDictScore > 0 ? tokyoDictScore + (hasTokyoCtx ? 0.5 : 0) : 0 },
        {
            region: 'kanagawa',
            score: kanagawaDictScore > 0 ? kanagawaDictScore + (hasKanagawaCtx ? 0.5 : 0) : 0,
        },
        { region: 'chiba', score: chibaDictScore > 0 ? chibaDictScore + (hasChibaCtx ? 0.5 : 0) : 0 },
        {
            region: 'saitama',
            score: saitamaDictScore > 0 ? saitamaDictScore + (hasSaitamaCtx ? 0.5 : 0) : 0,
        },
    ]
    const bestDictMatch = regionScores.reduce((best, cur) =>
        cur.score > best.score ? cur : best
    )
    if (bestDictMatch.score > 0) {
        return { region: bestDictMatch.region, isTentativeAmbiguous: false }
    }

    // 関西・関東固有路線シグナルのみが残っている場合のフォールバック
    if (hasTokyoCtx && !hasOutOfScope) {
        return { region: 'tokyo', isTentativeAmbiguous: false }
    }
    if (hasKanagawaCtx && !hasOutOfScope) {
        return { region: 'kanagawa', isTentativeAmbiguous: false }
    }
    if (hasChibaCtx && !hasOutOfScope) {
        return { region: 'chiba', isTentativeAmbiguous: false }
    }
    if (hasSaitamaCtx && !hasOutOfScope) {
        return { region: 'saitama', isTentativeAmbiguous: false }
    }

    // 東京23区に存在しない6語が、万が一ここまで素通りしても絶対に東京へは落とさない
    if (hasAny(target, NON_TOKYO_AMBIGUOUS_SIX)) {
        return { region: 'other', isTentativeAmbiguous: false }
    }

    return { region: 'other', isTentativeAmbiguous: false }
}

/**
 * 路線名に含まれる他府県・他都市名（JR京都線・阪急神戸線・近鉄奈良線 等）を除去するヘルパー
 * ※ サブエリア判定時に沿線の大阪・北摂駅が他府県扱いされる誤爆を防ぐ
 */
const LINE_NAME_STRIP_REGEX =
    /(?:jr|阪急|阪神|近鉄|京阪|南海|大阪メトロ)?(?:京都線|神戸線|宝塚線|奈良線|大阪線|なんば線)/gi

/**
 * 大阪・関西（region === 'osaka'）確定後のサブエリア判定
 *
 * 評価順序制約（最長一致優先）：
 * 1. 「新大阪」（osaka_city）および「東大阪」「東大阪市」「大阪狭山」「大阪狭山市」（osaka_other）を「大阪市」より先に評価
 * 2. 「大阪市」（osaka_city）を評価（東大阪市が大阪市に吸われるのを防ぐ）
 * 3. 路線名由来の他府県名ノイズを除去した上で、衝突回避ケース（淡路・堺市各区・他府県文脈）を考慮しつつ、
 *    4サブエリア辞書の最長一致（Longest Match）で判定
 * 4. 汎用的な「大阪府」「大阪エリア」「大阪」単独表記は最後に osaka_other へフォールバック
 */
function resolveOsakaSubArea(cleanText: string): OsakaSubAreaKey {
    const target = buildTarget(cleanText)
    const strippedForSubArea = cleanText
        .replace(LINE_NAME_STRIP_REGEX, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    const subTarget = buildTarget(strippedForSubArea || cleanText)

    // 1. 「新大阪」および「東大阪」「大阪狭山」を必ず「大阪市」および汎用「大阪」より先に評価
    if (hasAny(target, ['新大阪'])) {
        return 'osaka_city'
    }
    if (hasAny(target, ['東大阪市', '東大阪', '大阪狭山市', '大阪狭山'])) {
        return 'osaka_other'
    }
    // 2. 「大阪市」は東大阪市を除外した後に評価
    if (hasAny(target, ['大阪市'])) {
        return 'osaka_city'
    }

    // 3. 衝突回避が必要な大阪市内ケース（淡路駅/淡路、千林大宮、鶴見緑地、大阪市鶴見区）
    if (
        hasAny(subTarget, ['淡路駅', '阪急淡路', 'jr淡路', '千林大宮', '鶴見緑地', '今福鶴見', '大阪市鶴見区']) ||
        (hasAny(subTarget, ['淡路']) && !hasAny(subTarget, ['淡路島', '淡路市', '南あわじ', '洲本', '兵庫']))
    ) {
        return 'osaka_city'
    }

    // 4. 他府県（兵庫・京都・奈良・滋賀・和歌山）明示文脈および堺市各区コンテキスト判定
    // ※ 「泉大津市」が「大津市」に部分一致しないよう最長一致スコアで判定する
    const kansaiOtherContextWords = [
        ...EXPLICIT_KANSAI_OTHER_PREFECTURE_OR_CITIES,
        '神戸', '兵庫', '六甲', '岡本', '三宮', '三ノ宮', '西神', '垂水', '須磨',
        '京都', '奈良', '滋賀', '和歌山',
    ]
    const kansaiOtherCtxScore = maxMatchLength(subTarget, kansaiOtherContextWords)
    const osakaOtherExplicitScore = maxMatchLength(subTarget, EXPLICIT_OSAKA_PREFECTURE_OR_CITIES)
    const isKansaiOtherContext =
        kansaiOtherCtxScore > 0 && kansaiOtherCtxScore > osakaOtherExplicitScore

    const isSakaiWard = hasAny(subTarget, ['堺市', '堺区', 'なかもず', '中百舌鳥'])

    // 5. 4サブエリアの辞書を最長一致で比較（島本町 vs 本町、摂津本山 vs 摂津、泉大津市 vs 大津市 等を解決）
    const cityAmbiguousOrSpecific = [
        ...OSAKA_CITY_KEYWORDS,
        '大阪市北区', '大阪市中央区', '大阪市西区', '大阪市港区', '大阪市住吉区', '大阪市東淀川区',
        '大正', '桜川', '福島', '日本橋', '京橋', '長原', '住吉', '西区', '港区', '中央区', '北区',
    ]
    const englishOsakaCityWords = ['umeda', 'namba', 'nanba', 'tennoji', 'shinsaibashi', 'osaka city', 'osaka-shi']
    const hasEnglishOsakaCity = englishOsakaCityWords.some((word) =>
        hasAsciiWord(subTarget.text, word)
    )
    const cityScore =
        !isKansaiOtherContext && !isSakaiWard
            ? Math.max(
                  maxMatchLength(subTarget, cityAmbiguousOrSpecific),
                  hasEnglishOsakaCity ? 5 : 0
              )
            : 0
    const hokusetsuScore = maxMatchLength(subTarget, [...OSAKA_HOKUSETSU_KEYWORDS, '豊島'])
    const osakaOtherScore = maxMatchLength(subTarget, [
        ...OSAKA_OTHER_KEYWORDS,
        '堺市東区', '堺市南区', '堺市西区', '堺市北区', '堺市中区', '東区', '南区', '和泉', '松原',
    ])
    const kansaiOtherScore = maxMatchLength(subTarget, [
        ...EXPLICIT_KANSAI_OTHER_PREFECTURE_OR_CITIES,
        ...KANSAI_OTHER_KEYWORDS,
        '四条大宮', '兵庫県三田',
    ])

    const subAreaCandidates: Array<{ subArea: OsakaSubAreaKey; score: number }> = [
        { subArea: 'osaka_city', score: cityScore },
        { subArea: 'osaka_hokusetsu', score: hokusetsuScore },
        { subArea: 'osaka_other', score: osakaOtherScore },
        { subArea: 'kansai_other', score: kansaiOtherScore },
    ]
    const bestSubArea = subAreaCandidates.reduce((best, cur) =>
        cur.score > best.score ? cur : best
    )
    if (bestSubArea.score > 0) {
        return bestSubArea.subArea
    }

    // 6. 汎用的な「大阪府」「大阪エリア」「大阪」単独表記等
    return 'osaka_other'
}

/**
 * 案件入力情報から広域エリアおよび大阪サブエリアを分類する純粋関数
 */
export function classifyLeadArea(input: LeadAreaInput): LeadAreaClassification {
    const primaryParts = [
        stripPlaceholders(input.confirmed_location),
        stripPlaceholders(input.area),
    ].filter(Boolean)
    const secondaryParts = [
        stripPlaceholders(input.lesson_location),
        ...(input.candidateLocations || []).map((loc) => stripPlaceholders(loc)),
    ].filter(Boolean)

    const primaryText = primaryParts.join(' ').trim()
    const secondaryText = secondaryParts.join(' ').trim()
    const combinedText = [primaryText, secondaryText].filter(Boolean).join(' ').trim()

    let resolvedRegion: LeadRegionKey = 'other'
    let textForSubArea = primaryText

    if (primaryText) {
        const primaryResolution = resolveRegionFromText(primaryText)
        if (primaryResolution.region !== 'other' && !primaryResolution.isTentativeAmbiguous) {
            // primaryText で明確に確定できた場合は即採用
            resolvedRegion = primaryResolution.region
            textForSubArea = combinedText || primaryText
        } else if (primaryResolution.isTentativeAmbiguous && secondaryText) {
            // 曖昧語（日本橋・港区・豊島・三田等）のみで仮決定された場合、secondaryText を結合して再判定
            const combinedResolution = resolveRegionFromText(combinedText)
            resolvedRegion = combinedResolution.region
            textForSubArea = combinedText
        } else if (primaryResolution.region !== 'other') {
            resolvedRegion = primaryResolution.region
            textForSubArea = primaryText
        } else if (secondaryText) {
            // primaryText で未確定（'other'）の場合は secondaryText も加味
            const combinedResolution = resolveRegionFromText(combinedText)
            resolvedRegion = combinedResolution.region
            textForSubArea = combinedText
        }
    } else if (secondaryText) {
        const secondaryResolution = resolveRegionFromText(secondaryText)
        resolvedRegion = secondaryResolution.region
        textForSubArea = secondaryText
    }

    const meta = LEAD_REGION_META[resolvedRegion]
    let osakaSubArea: OsakaSubAreaKey | null = null
    let osakaSubAreaLabel: string | null = null

    if (resolvedRegion === 'osaka') {
        osakaSubArea = resolveOsakaSubArea(textForSubArea)
        osakaSubAreaLabel = OSAKA_SUB_AREA_LABELS[osakaSubArea]
    }

    const badgeLabel =
        resolvedRegion === 'osaka' && osakaSubAreaLabel
            ? `大阪・${osakaSubAreaLabel}`
            : meta.label

    return {
        region: resolvedRegion,
        regionLabel: meta.label,
        regionShortLabel: meta.shortLabel,
        osakaSubArea,
        osakaSubAreaLabel,
        badgeLabel,
        badgeClassName: meta.badgeClassName,
        accentBarClassName: meta.accentBarClassName,
    }
}

/**
 * 案件配列を広域エリアごとに集計する
 */
export function countLeadsByRegion<T>(
    items: readonly T[],
    getInput: (item: T) => LeadAreaInput
): Record<LeadRegionKey, number> {
    const counts: Record<LeadRegionKey, number> = {
        tokyo: 0,
        osaka: 0,
        kanagawa: 0,
        chiba: 0,
        saitama: 0,
        other: 0,
    }
    for (const item of items) {
        const { region } = classifyLeadArea(getInput(item))
        counts[region] += 1
    }
    return counts
}

/**
 * 大阪・関西エリア内のサブエリア別件数を集計する
 */
export function countOsakaSubAreas<T>(
    items: readonly T[],
    getInput: (item: T) => LeadAreaInput
): Record<OsakaSubAreaKey, number> {
    const counts: Record<OsakaSubAreaKey, number> = {
        osaka_city: 0,
        osaka_hokusetsu: 0,
        osaka_other: 0,
        kansai_other: 0,
    }
    for (const item of items) {
        const { region, osakaSubArea } = classifyLeadArea(getInput(item))
        if (region === 'osaka' && osakaSubArea) {
            counts[osakaSubArea] += 1
        }
    }
    return counts
}

/**
 * 案件配列を広域エリアごとにグループ化する（0件グループは自動除外）
 */
export function groupLeadsByRegion<T>(
    items: readonly T[],
    getInput: (item: T) => LeadAreaInput,
    regionOrder: readonly LeadRegionKey[] = LEAD_REGION_ORDER
): RegionGroup<T>[] {
    const buckets: Record<LeadRegionKey, T[]> = {
        tokyo: [],
        osaka: [],
        kanagawa: [],
        chiba: [],
        saitama: [],
        other: [],
    }

    for (const item of items) {
        const { region } = classifyLeadArea(getInput(item))
        buckets[region].push(item)
    }

    const seen = new Set<LeadRegionKey>()
    const orderedKeys: LeadRegionKey[] = []
    for (const key of regionOrder) {
        if (!seen.has(key)) {
            seen.add(key)
            orderedKeys.push(key)
        }
    }
    for (const key of LEAD_REGION_ORDER) {
        if (!seen.has(key)) {
            seen.add(key)
            orderedKeys.push(key)
        }
    }

    const groups: RegionGroup<T>[] = []
    for (const key of orderedKeys) {
        const regionItems = buckets[key]
        if (regionItems.length === 0) continue
        const meta = LEAD_REGION_META[key]
        groups.push({
            region: key,
            label: meta.label,
            shortLabel: meta.shortLabel,
            accentBarClassName: meta.accentBarClassName,
            badgeClassName: meta.badgeClassName,
            items: regionItems,
        })
    }

    return groups
}

/**
 * 選択中の広域エリア・大阪サブエリアで案件配列を絞り込む
 *
 * ※ 大阪選択時、有効サブエリア（件数1以上）が2種類未満でサブエリアバーが非表示となる場合は、
 * 見えないサブエリア条件による意図しない0件固着を防ぐため、osakaSubFilter を 'all' として扱う。
 */
export function filterLeadsByRegion<T>(
    items: readonly T[],
    getInput: (item: T) => LeadAreaInput,
    regionFilter: 'all' | LeadRegionKey,
    osakaSubFilter: 'all' | OsakaSubAreaKey = 'all'
): T[] {
    if (regionFilter === 'all') {
        return [...items]
    }

    const classified = items.map((item) => ({
        item,
        classification: classifyLeadArea(getInput(item)),
    }))

    const regionMatched = classified.filter(
        (entry) => entry.classification.region === regionFilter
    )

    if (regionFilter !== 'osaka' || osakaSubFilter === 'all') {
        return regionMatched.map((entry) => entry.item)
    }

    const activeSubAreas = new Set<OsakaSubAreaKey>()
    for (const entry of regionMatched) {
        if (entry.classification.osakaSubArea) {
            activeSubAreas.add(entry.classification.osakaSubArea)
        }
    }

    // 有効サブエリアが2種類未満のときはサブフィルタを自動無効化（0件固着防止）
    if (activeSubAreas.size < 2) {
        return regionMatched.map((entry) => entry.item)
    }

    return regionMatched
        .filter((entry) => entry.classification.osakaSubArea === osakaSubFilter)
        .map((entry) => entry.item)
}
