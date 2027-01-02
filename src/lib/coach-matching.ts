import { createAdminClient } from '@/lib/supabase/admin'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import { getCoachGoogleChatWebhookUrl } from '@/lib/coach-notifications'
import { notifyCoachLeadRecruitment } from '@/lib/coach-notification-dispatcher'
import { getCoachPersonalLineLink } from '@/lib/coach-notification-store'
import { computeAgeFromBirthDate } from '@/lib/quick-coach-links'
import { autoDetectLocationForLead } from '@/lib/location-matcher'
import { parseCandidateLocations } from '@/lib/lead-location-proposal'
import {
    OPEN_BROADCAST_DEFAULT_THRESHOLD,
    OPEN_BROADCAST_DEFAULT_WAIT_HOURS,
} from '@/lib/lead-schedule-proposal'
import {
    COACH_ACTIVITY_STATUS_PREFIX,
    normalizeCoachActivityStatus,
} from '@/lib/coach-activity-status'
import { buildCoachQuickProposeUrl } from '@/lib/proposal-token'
import { PREFECTURES } from '@/lib/constants/area-stations'

export interface MatchCandidate {
    coachId: string
    coachName: string
    coachEmail?: string | null
    webhookUrl: string
    score: number
    matchedReasons: string[]
    matchedStations: string[]
    matchedFacilities: string[]
    matchedDays: string[]
}

export interface CoachMatchingResult {
    leadId: string
    selectedCoaches: MatchCandidate[]
    allActiveCoachesCount: number
    mode: 'matched' | 'no_match'
    reason: string
}

// 曜日表記の正規化
const DAY_MAP: Record<string, string> = {
    '0': '日', '7': '日', 'sun': '日', 'sunday': '日', '日曜日': '日', '日': '日',
    '1': '月', 'mon': '月', 'monday': '月', '月曜日': '月', '月': '月',
    '2': '火', 'tue': '火', 'tuesday': '火', '火曜日': '火', '火': '火',
    '3': '水', 'wed': '水', 'wednesday': '水', '水曜日': '水', '水': '水',
    '4': '木', 'thu': '木', 'thursday': '木', '木曜日': '木', '木': '木',
    '5': '金', 'fri': '金', 'friday': '金', '金曜日': '金', '金': '金',
    '6': '土', 'sat': '土', 'saturday': '土', '土曜日': '土', '土': '土',
}

/**
 * 日時文字列から曜日（日〜土）を抽出
 */
function extractDaysFromDateStr(dateStr: string | null | undefined): string[] {
    if (!dateStr) return []
    const days: string[] = []

    // 1. (月), （火）などのカッコ内曜日
    const parenMatch = dateStr.match(/[（\(]([日月火水木金土])[）\)]/)
    if (parenMatch && parenMatch[1]) {
        days.push(parenMatch[1])
    }

    // 2. 日付からDateオブジェクトを生成して曜日を算出
    const fullDateMatch = dateStr.match(/(\d{4})[年\/\-](\d{1,2})[月\/\-](\d{1,2})/)
    if (fullDateMatch) {
        const y = parseInt(fullDateMatch[1], 10)
        const m = parseInt(fullDateMatch[2], 10) - 1
        const d = parseInt(fullDateMatch[3], 10)
        const dateObj = new Date(y, m, d)
        if (!isNaN(dateObj.getTime())) {
            const dayName = ['日', '月', '火', '水', '木', '金', '土'][dateObj.getDay()]
            if (!days.includes(dayName)) days.push(dayName)
        }
    } else {
        // 年省略: 10/25, 10月25日
        const shortMatch = dateStr.match(/(\d{1,2})[月\/\-](\d{1,2})/)
        if (shortMatch) {
            const now = new Date()
            const m = parseInt(shortMatch[1], 10) - 1
            const d = parseInt(shortMatch[2], 10)
            const dateObj = new Date(now.getFullYear(), m, d)
            if (!isNaN(dateObj.getTime())) {
                const dayName = ['日', '月', '火', '水', '木', '金', '土'][dateObj.getDay()]
                if (!days.includes(dayName)) days.push(dayName)
            }
        }
    }

    // 3. テキスト内の「月曜」「火曜」等のキーワード
    for (const [key, val] of Object.entries(DAY_MAP)) {
        if (dateStr.includes(key) && !days.includes(val)) {
            days.push(val)
        }
    }

    return days
}

const PLACEHOLDER_LOCATION_PATTERN = /近隣施設（生徒様と相談の上決定）|近隣公営プール（相談可能）/g

const RAILWAY_PREFIX_REGEX =
    /^(jr東日本|jr西日本|jr東海|jr|東急|京急|京浜急行|小田急|京王|西武|東武|東京メトロ|メトロ|都営地下鉄|都営|相鉄|京成|新京成|北総|ゆりかもめ|りんかい線|りんかい|つくばエクスプレス|tx|阪急|阪神|近鉄|南海|京阪|大阪メトロ|地下鉄)/

const AMBIGUOUS_WARDS = new Set([
    '中央区', '北区', '南区', '東区', '西区', '中区', '緑区', '港区',
    '中央', '北', '南', '東', '西', '中', '緑', '港',
])

/**
 * ゼロ幅文字の除去・全角英数の半角化・小文字化・空白正規化
 */
function normalizeRawText(str: string): string {
    return str
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
        .replace(/[\s　]+/g, '')
        .toLowerCase()
}

/**
 * 文字列の類似・部分一致判定用ヘルパー（鉄道会社名・接尾辞の除去や空白正規化）
 */
function cleanLocationKeyword(str: string): string {
    return normalizeRawText(str)
        .replace(RAILWAY_PREFIX_REGEX, '')
        .replace(/(駅|エリア|周辺|付近|方面|沿線|線)+$/g, '')
}

/**
 * カンマ・読点・空白・括弧などでエリア文字列をトークン分割
 */
function splitAreaTokens(raw: string): string[] {
    return raw
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .split(/[,、\/／\s　\n・()（）「」【】]+/)
        .map((s) => s.trim())
        .filter(Boolean)
}

// PREFECTURES から市区町村マスタおよび固有区名・短縮名逆引きマップを構築
const TOKYO_23_WARDS: string[] =
    PREFECTURES.find((p) => p.code === 'tokyo')?.groups?.find((g) => g.name === '東京23区')?.cities || []
const YOKOHAMA_WARDS: string[] =
    PREFECTURES.find((p) => p.code === 'kanagawa')?.groups?.find((g) => g.name === '横浜市')?.cities || []
const KAWASAKI_WARDS: string[] =
    PREFECTURES.find((p) => p.code === 'kanagawa')?.groups?.find((g) => g.name === '川崎市')?.cities || []
const CHIBA_CITIES: string[] = [
    ...(PREFECTURES.find((p) => p.code === 'chiba')?.cities || []),
    '大網白里市',
    '木更津市',
]
const SAITAMA_CITIES: string[] = PREFECTURES.find((p) => p.code === 'saitama')?.cities || []
const OSAKA_CITIES: string[] = [
    '大阪府', '大阪市', '箕面市', '吹田市', '豊中市', '池田市', '茨木市', '高槻市',
]
const EXTRA_KNOWN_CITIES: string[] = [
    '兵庫県伊丹市', '伊丹市', '習志野市', '大網白里市', '木更津市',
]

const ALL_KNOWN_CITIES = new Set<string>([
    ...PREFECTURES.flatMap((p) => p.cities),
    ...CHIBA_CITIES,
    ...OSAKA_CITIES,
    ...EXTRA_KNOWN_CITIES,
])

// 短縮表記（「渋谷」→「渋谷区」、「調布」→「調布市」等）および政令指定都市の固有区名（「中原区」→「川崎市中原区」等）の逆引き
const SHORT_CITY_MAP = new Map<string, string>()
for (const city of ALL_KNOWN_CITIES) {
    SHORT_CITY_MAP.set(city, city)
    // 政令指定都市の「〇〇市△△区」形式
    const seireiMatch = city.match(/^(.+市)(.+区)$/)
    if (seireiMatch) {
        const ward = seireiMatch[2]
        if (!AMBIGUOUS_WARDS.has(ward)) {
            SHORT_CITY_MAP.set(ward, city)
            const wardStem = ward.replace(/区$/, '')
            if (wardStem.length >= 2 && !AMBIGUOUS_WARDS.has(wardStem)) {
                SHORT_CITY_MAP.set(wardStem, city)
            }
        }
        continue
    }
    // 「兵庫県伊丹市」などの府県付き
    const prefCityMatch = city.match(/^(?:東京都|大阪府|兵庫県|神奈川県|千葉県|埼玉県)(.+[市区町村])$/)
    if (prefCityMatch) {
        SHORT_CITY_MAP.set(prefCityMatch[1], city)
        const stem = prefCityMatch[1].replace(/[市区町村]$/, '')
        if (stem.length >= 2) {
            SHORT_CITY_MAP.set(stem, city)
        }
        continue
    }
    // 一般の「〇〇区」「〇〇市」
    const stem = city.replace(/[市区町村]$/, '')
    if (stem.length >= 2 && !AMBIGUOUS_WARDS.has(stem)) {
        SHORT_CITY_MAP.set(stem, city)
    }
}
// 東京23区の「港区」「中央区」「北区」は単独表記なら東京23区として扱う
SHORT_CITY_MAP.set('港', '港区')
SHORT_CITY_MAP.set('港区', '港区')
SHORT_CITY_MAP.set('中央', '中央区')
SHORT_CITY_MAP.set('中央区', '中央区')
SHORT_CITY_MAP.set('北', '北区')
SHORT_CITY_MAP.set('北区', '北区')

/**
 * 駅名・地名キーワード → 市区町村マッピング（誤爆を防ぐため具体的キーワードで定義）
 */
const STATION_AND_AREA_TO_CITIES: { city: string; keywords: string[] }[] = [
    // 川崎市
    { city: '川崎市中原区', keywords: ['中原', '武蔵中原', '武蔵小杉', '新丸子', '元住吉', '向河原', '平間'] },
    { city: '川崎市高津区', keywords: ['溝の口', '武蔵溝ノ口', '高津', '二子新地', '梶が谷', '津田山', '久地'] },
    { city: '川崎市幸区', keywords: ['鹿島田', '新川崎', '矢向'] },
    { city: '川崎市川崎区', keywords: ['京急川崎', '川崎駅', '川崎区', '八丁畷', '川崎大師'] },
    { city: '川崎市多摩区', keywords: ['登戸', '向ヶ丘遊園', '生田', '読売ランド前', '稲田堤', '中野島', '宿河原'] },
    { city: '川崎市宮前区', keywords: ['鷺沼', '宮前平', '宮崎台'] },
    { city: '川崎市麻生区', keywords: ['新百合ヶ丘', '百合ヶ丘', '柿生', '栗平', '若葉台'] },
    // 横浜市
    { city: '横浜市青葉区', keywords: ['青葉台', 'たまプラーザ', 'あざみ野', '市が尾', '藤が丘', '江田', '田奈', 'こどもの国'] },
    { city: '横浜市緑区', keywords: ['長津田', '中山', '鴨居', '十日市場'] },
    { city: '横浜市港北区', keywords: ['日吉', '綱島', '大倉山', '菊名', '妙蓮寺', '新横浜', '小机', '高田', '新羽', '北新横浜'] },
    { city: '横浜市都筑区', keywords: ['センター北', 'センター南', '仲町台', '北山田', '東山田', '中川'] },
    { city: '横浜市西区', keywords: ['横浜駅', 'みなとみらい', '桜木町', '高島町', '平沼橋'] },
    { city: '横浜市中区', keywords: ['関内', '元町', '中華街', '石川町', '山手'] },
    // 東京23区
    { city: '目黒区', keywords: ['目黒', '中目黒', 'なかめぐ', '祐天寺', '学芸大学', '都立大学', '自由が丘', '五本木', '駒場東大前', '洗足', '不動前', '碑文谷', '碑小学校'] },
    { city: '渋谷区', keywords: ['渋谷', '恵比寿', '広尾', '代官山', '原宿', '表参道', '代々木', '笹塚', '幡ヶ谷', '千駄ヶ谷', '参宮橋', '初台'] },
    { city: '世田谷区', keywords: ['世田谷', '三軒茶屋', '池尻大橋', '二子玉川', '成城', '成城学園前', '下北沢', '桜新町', '用賀', '駒沢', '経堂', '千歳烏山', '千歳船橋', '祖師ヶ谷大蔵', '明大前', '尾山台', '等々力', '上野毛'] },
    { city: '品川区', keywords: ['品川', '大崎', '五反田', '大井町', '武蔵小山', '目黒本町', '西小山', '戸越', '中延', '旗の台', '青物横丁', '天王洲アイル'] },
    { city: '港区', keywords: ['港区', '田町', '三田', '白金', '白金高輪', '麻布', '六本木', '赤坂', '高輪', '芝浦', '浜松町', '新橋', '虎ノ門', '青山', '乃木坂', '汐留', 'お台場'] },
    { city: '大田区', keywords: ['大田区', '蒲田', '大森', '矢口', '羽田', '平和島', '池上', '雪が谷大塚', '田園調布', '多摩川', '馬込', '雑色', '六郷土手', '長原', '洗足池'] },
    { city: '中央区', keywords: ['中央区', '日本橋', '銀座', '八重洲', '勝どき', '月島', '築地', '晴海', '東京駅', '人形町', '水天宮前', '茅場町', '八丁堀', '馬喰町'] },
    { city: '千代田区', keywords: ['千代田', '神田', '秋葉原', '御茶ノ水', '九段下', '飯田橋', '半蔵門', '麹町', '大手町', '有楽町', '市ヶ谷', '市ケ谷', '四ツ谷', '水道橋', '神保町', '永田町', '霞ヶ関'] },
    { city: '新宿区', keywords: ['新宿', '高田馬場', '早稲田', '神楽坂', '四谷', '大久保', '落合', '中井', '曙橋', '牛込'] },
    { city: '江東区', keywords: ['江東', '豊洲', '有明', '東雲', '門前仲町', '木場', '清澄白河', '東陽町', '亀戸', '辰巳', '新木場', '住吉', '森下', '大島', '南砂町', '西大島'] },
    { city: '墨田区', keywords: ['墨田', '錦糸町', '押上', '両国', '曳舟', '菊川', '本所吾妻橋', '鐘ヶ淵'] },
    { city: '江戸川区', keywords: ['江戸川', '西葛西', '葛西', '船堀', '一之江', '瑞江', '小岩', '平井', '篠崎'] },
    { city: '杉並区', keywords: ['杉並', '荻窪', '高円寺', '阿佐ヶ谷', '阿佐ケ谷', '西荻窪', '高井戸', '永福町', '浜田山', '方南町', '久我山', '井荻', '上井草'] },
    { city: '練馬区', keywords: ['練馬', '光が丘', '石神井公園', '大泉学園', '江古田', '氷川台', '平和台', '中村橋', '富士見台', '上石神井'] },
    { city: '中野区', keywords: ['中野', '東中野', '新中野', '中野坂上', '野方', '鷺ノ宮', '新井薬師前'] },
    { city: '豊島区', keywords: ['豊島', '池袋', '大塚', '巣鴨', '駒込', '目白', '要町', '千川', '椎名町', '東長崎'] },
    { city: '文京区', keywords: ['文京', '本郷', '後楽園', '茗荷谷', '新大塚', '護国寺', '千駄木', '根津', '白山', '千石', '湯島'] },
    { city: '台東区', keywords: ['台東', '上野', '浅草', '御徒町', '鶯谷', '浅草橋', '蔵前', '田原町', '入谷', '三ノ輪'] },
    { city: '北区', keywords: ['北区', '赤羽', '王子', '田端', '十条', '東十条', '板橋駅', '浮間舟渡'] },
    { city: '荒川区', keywords: ['荒川', '日暮里', '西日暮里', '南千住', '町屋', '三河島'] },
    { city: '板橋区', keywords: ['板橋', '成増', '高島平', '志村', 'ときわ台', '大山駅', '中板橋', '上板橋'] },
    { city: '足立区', keywords: ['足立', '北千住', '綾瀬', '西新井', '竹ノ塚', '五反野', '梅島', '北綾瀬'] },
    { city: '葛飾区', keywords: ['葛飾', '亀有', '金町', '新小岩', '青砥', '京成立石', '柴又', '堀切菖蒲園', 'お花茶屋'] },
    // 多摩エリア
    { city: '武蔵野市', keywords: ['武蔵野', '吉祥寺', '武蔵境'] },
    { city: '三鷹市', keywords: ['三鷹'] },
    { city: '調布市', keywords: ['調布', '仙川', 'つつじヶ丘', '国領', '布田', '西調布', '飛田給'] },
    { city: '国分寺市', keywords: ['国分寺', '西国分寺'] },
    { city: '小金井市', keywords: ['小金井', '武蔵小金井', '東小金井'] },
    { city: '小平市', keywords: ['小平', '花小金井', '一橋学園'] },
    { city: '町田市', keywords: ['町田', '成瀬', '南町田', '鶴川', '玉川学園前'] },
    // 千葉県
    { city: '船橋市', keywords: ['船橋', '西船橋', '東船橋', '南船橋', '新船橋', '北習志野', '津田沼', '下総中山'] },
    { city: '市川市', keywords: ['市川', '本八幡', '行徳', '妙典', '南行徳', '市川塩浜'] },
    { city: '浦安市', keywords: ['浦安', '新浦安', '舞浜'] },
    { city: '松戸市', keywords: ['松戸', '新松戸', '北松戸', '馬橋', '五香', '八柱', '東松戸'] },
    { city: '柏市', keywords: ['柏市', '柏駅', '南柏', '北柏', '柏の葉', '新柏', '豊四季'] },
    { city: '八千代市', keywords: ['八千代', '八千代台', '勝田台', '村上'] },
    { city: '千葉市美浜区', keywords: ['海浜幕張', '幕張', '検見川浜', '稲毛海岸', '美浜'] },
    { city: '千葉市中央区', keywords: ['千葉駅', '千葉みなと', '蘇我', '西千葉', '本千葉'] },
    { city: '千葉市稲毛区', keywords: ['稲毛'] },
    { city: '大網白里市', keywords: ['大網'] },
    // 関西
    { city: '高槻市', keywords: ['高槻', '摂津富田', '富田'] },
    { city: '吹田市', keywords: ['吹田', '江坂', '千里山', '南千里', '北千里', '山田'] },
    { city: '豊中市', keywords: ['豊中', '千里中央', '庄内', '服部天神', '曽根', '岡町', '蛍池'] },
    { city: '箕面市', keywords: ['箕面', '箕面萱野', '箕面船場阪大前', '牧落', '桜井'] },
    { city: '池田市', keywords: ['池田', '石橋阪大前'] },
    { city: '茨木市', keywords: ['茨木', '南茨木', '総持寺'] },
    { city: '兵庫県伊丹市', keywords: ['伊丹', '新伊丹'] },
]

// 施設名に市区町村名が含まれない主要プール・施設 → 市区町村マッピング
const FACILITY_TO_CITIES: { pattern: string; cities: string[] }[] = [
    { pattern: 'ひがし健康プラザ', cities: ['渋谷区'] },
    { pattern: '代官山スポーツプラザ', cities: ['渋谷区'] },
    { pattern: '上原中学校', cities: ['渋谷区'] },
    { pattern: '東京体育館', cities: ['渋谷区'] },
    { pattern: '南部地区プール', cities: ['目黒区'] },
    { pattern: '五本木小学校', cities: ['目黒区'] },
    { pattern: '駒場体育館', cities: ['目黒区'] },
    { pattern: '日野学園', cities: ['品川区'] },
    { pattern: 'ワールドシティータワーズ', cities: ['品川区'] },
    { pattern: '港南プール', cities: ['港区'] },
    { pattern: '三田中学校', cities: ['港区'] },
    { pattern: '御成門中学校', cities: ['港区'] },
    { pattern: '高松中学校', cities: ['港区'] },
    { pattern: '本村小学校', cities: ['港区'] },
    { pattern: '城東小学校', cities: ['中央区'] },
    { pattern: '日本橋小学校', cities: ['中央区'] },
    { pattern: '晴美西小学校', cities: ['中央区'] },
    { pattern: '麹町小学校', cities: ['千代田区'] },
    { pattern: '有明スポーツセンター', cities: ['江東区'] },
    { pattern: '深川北スポーツセンター', cities: ['江東区'] },
    { pattern: '東京アクアティクスセンター', cities: ['江東区'] },
    { pattern: 'bumb', cities: ['江東区'] },
    { pattern: 'ひがしんアリーナ', cities: ['墨田区'] },
    { pattern: '矢口区民センター', cities: ['大田区'] },
    { pattern: '太子堂中学校', cities: ['世田谷区'] },
    { pattern: '高井戸温水プール', cities: ['杉並区'] },
    { pattern: '横浜国際プール', cities: ['横浜市都筑区', '横浜市港北区'] },
    { pattern: '西スポーツセンター', cities: ['横浜市西区'] },
    { pattern: '千葉国際水泳場', cities: ['習志野市'] },
    { pattern: '千葉公園', cities: ['千葉市中央区'] },
    { pattern: 'グランドニッコー東京ベイ', cities: ['浦安市'] },
    { pattern: '舞浜', cities: ['浦安市'] },
    { pattern: 'リフレッシュプラザ柏', cities: ['柏市'] },
]

/**
 * 施設名から対応する市区町村を逆引きする
 */
function inferCitiesFromFacilityName(facilityName: string): string[] {
    const cities = new Set<string>()
    const norm = normalizeRawText(facilityName)

    // 1. 施設名自体に既知の市区町村名が含まれているか確認
    for (const city of ALL_KNOWN_CITIES) {
        const cleanCity = normalizeRawText(city)
        if (cleanCity.length >= 2 && norm.includes(cleanCity)) {
            cities.add(city)
        }
    }

    // 2. 施設名に市区町村名を含まない主要施設の辞書照合
    for (const entry of FACILITY_TO_CITIES) {
        if (norm.includes(normalizeRawText(entry.pattern))) {
            entry.cities.forEach((c) => cities.add(c))
        }
    }

    // 3. 施設名の短縮市名（例: "船橋アリーナ", "木更津市健康増進センター"）
    const shortFacilityPrefixes: { prefix: string; city: string }[] = [
        { prefix: '船橋', city: '船橋市' },
        { prefix: '浦安', city: '浦安市' },
        { prefix: '市川', city: '市川市' },
        { prefix: '松戸', city: '松戸市' },
        { prefix: '木更津', city: '木更津市' },
        { prefix: '荒川', city: '荒川区' },
        { prefix: '品川', city: '品川区' },
        { prefix: '目黒', city: '目黒区' },
        { prefix: '渋谷', city: '渋谷区' },
        { prefix: '世田谷', city: '世田谷区' },
        { prefix: '江戸川', city: '江戸川区' },
        { prefix: '練馬', city: '練馬区' },
        { prefix: '杉並', city: '杉並区' },
        { prefix: '江東', city: '江東区' },
        { prefix: '武蔵野', city: '武蔵野市' },
        { prefix: '小金井', city: '小金井市' },
        { prefix: '小平', city: '小平市' },
        { prefix: '町田', city: '町田市' },
    ]
    for (const { prefix, city } of shortFacilityPrefixes) {
        if (norm.includes(prefix)) {
            cities.add(city)
        }
    }

    return Array.from(cities)
}

/**
 * コーチの登録エリア文字列群を正規化・展開する
 */
function expandCoachAreas(rawAreas: string[]): {
    expandedCities: Set<string>
    specificKeywords: Map<string, string> // cleanKeyword -> 表示ラベル
} {
    const expandedCities = new Set<string>()
    const specificKeywords = new Map<string, string>()

    for (const raw of rawAreas) {
        for (const token of splitAreaTokens(raw)) {
            const clean = cleanLocationKeyword(token)
            if (!clean) continue

            // 広域エリア展開
            if (clean === '東京23区' || clean === '23区') {
                TOKYO_23_WARDS.forEach((c) => expandedCities.add(c))
                continue
            }
            if (clean === '千葉' || clean === '千葉県') {
                CHIBA_CITIES.forEach((c) => expandedCities.add(c))
                continue
            }
            if (clean === '横浜' || clean === '横浜市') {
                YOKOHAMA_WARDS.forEach((c) => expandedCities.add(c))
                continue
            }
            if (clean === '川崎' || clean === '川崎市') {
                KAWASAKI_WARDS.forEach((c) => expandedCities.add(c))
                continue
            }
            if (clean === '埼玉' || clean === '埼玉県') {
                SAITAMA_CITIES.forEach((c) => expandedCities.add(c))
                continue
            }
            if (clean === '大阪' || clean === '大阪府') {
                OSAKA_CITIES.forEach((c) => expandedCities.add(c))
                continue
            }

            // 短縮市区町村・正式市区町村・固有区名への解決
            const resolvedCity = SHORT_CITY_MAP.get(token) || SHORT_CITY_MAP.get(clean)
            if (resolvedCity) {
                expandedCities.add(resolvedCity)
                // 政令指定都市の固有区名（例: 川崎市中原区 -> 中原）もキーワード登録
                const seireiMatch = resolvedCity.match(/^.+市(.+区)$/)
                if (seireiMatch && !AMBIGUOUS_WARDS.has(seireiMatch[1])) {
                    const wardStem = cleanLocationKeyword(seireiMatch[1])
                    if (wardStem.length >= 2) {
                        specificKeywords.set(wardStem, token)
                    }
                }
                continue
            }

            // 上記以外の具体地名・駅名トークン（2文字以上・汎用区名除外）
            if (clean.length >= 2 && !AMBIGUOUS_WARDS.has(token) && !AMBIGUOUS_WARDS.has(clean)) {
                specificKeywords.set(clean, token)
            }
        }
    }

    return { expandedCities, specificKeywords }
}

// 隣接市区町村ペア定義（双方向で近隣エリアとして扱う）
const ADJACENCY_PAIRS: [string, string][] = [
    // 川崎市 ⇔ 東京・横浜・市内
    ['川崎市中原区', '大田区'],
    ['川崎市中原区', '世田谷区'],
    ['川崎市中原区', '川崎市高津区'],
    ['川崎市中原区', '川崎市幸区'],
    ['川崎市中原区', '横浜市港北区'],
    ['川崎市中原区', '横浜市都筑区'],
    ['川崎市川崎区', '大田区'],
    ['川崎市川崎区', '川崎市幸区'],
    ['川崎市川崎区', '横浜市鶴見区'],
    ['川崎市幸区', '大田区'],
    ['川崎市幸区', '横浜市鶴見区'],
    ['川崎市幸区', '横浜市港北区'],
    ['川崎市高津区', '世田谷区'],
    ['川崎市高津区', '川崎市宮前区'],
    ['川崎市高津区', '川崎市多摩区'],
    ['川崎市高津区', '横浜市港北区'],
    ['川崎市高津区', '横浜市都筑区'],
    ['川崎市宮前区', '横浜市都筑区'],
    ['川崎市宮前区', '横浜市青葉区'],
    ['川崎市宮前区', '川崎市多摩区'],
    ['川崎市宮前区', '川崎市麻生区'],
    ['川崎市多摩区', '世田谷区'],
    ['川崎市多摩区', '狛江市'],
    ['川崎市多摩区', '調布市'],
    ['川崎市多摩区', '稲城市'],
    ['川崎市多摩区', '川崎市麻生区'],
    ['川崎市麻生区', '横浜市青葉区'],
    ['川崎市麻生区', '町田市'],
    ['川崎市麻生区', '稲城市'],
    // 横浜市内
    ['横浜市青葉区', '横浜市都筑区'],
    ['横浜市青葉区', '横浜市緑区'],
    ['横浜市青葉区', '町田市'],
    ['横浜市緑区', '横浜市都筑区'],
    ['横浜市緑区', '横浜市港北区'],
    ['横浜市緑区', '横浜市旭区'],
    ['横浜市緑区', '町田市'],
    ['横浜市都筑区', '横浜市港北区'],
    ['横浜市港北区', '横浜市鶴見区'],
    ['横浜市港北区', '横浜市神奈川区'],
    ['横浜市西区', '横浜市神奈川区'],
    ['横浜市西区', '横浜市中区'],
    ['横浜市西区', '横浜市保土ケ谷区'],
    ['横浜市西区', '横浜市南区'],
    // 東京23区・多摩・千葉・埼玉
    ['目黒区', '渋谷区'],
    ['目黒区', '世田谷区'],
    ['目黒区', '品川区'],
    ['目黒区', '大田区'],
    ['渋谷区', '港区'],
    ['渋谷区', '新宿区'],
    ['渋谷区', '世田谷区'],
    ['渋谷区', '品川区'],
    ['渋谷区', '中野区'],
    ['世田谷区', '杉並区'],
    ['世田谷区', '大田区'],
    ['世田谷区', '狛江市'],
    ['世田谷区', '調布市'],
    ['世田谷区', '三鷹市'],
    ['品川区', '港区'],
    ['品川区', '大田区'],
    ['品川区', '江東区'],
    ['港区', '中央区'],
    ['港区', '千代田区'],
    ['港区', '新宿区'],
    ['港区', '江東区'],
    ['中央区', '千代田区'],
    ['中央区', '江東区'],
    ['中央区', '墨田区'],
    ['中央区', '台東区'],
    ['千代田区', '新宿区'],
    ['千代田区', '文京区'],
    ['千代田区', '台東区'],
    ['江東区', '墨田区'],
    ['江東区', '江戸川区'],
    ['江東区', '浦安市'],
    ['墨田区', '台東区'],
    ['墨田区', '葛飾区'],
    ['墨田区', '江戸川区'],
    ['墨田区', '荒川区'],
    ['墨田区', '足立区'],
    ['江戸川区', '葛飾区'],
    ['江戸川区', '浦安市'],
    ['江戸川区', '市川市'],
    ['江戸川区', '松戸市'],
    ['新宿区', '中野区'],
    ['新宿区', '豊島区'],
    ['新宿区', '文京区'],
    ['中野区', '杉並区'],
    ['中野区', '練馬区'],
    ['中野区', '豊島区'],
    ['杉並区', '練馬区'],
    ['杉並区', '武蔵野市'],
    ['杉並区', '三鷹市'],
    ['練馬区', '板橋区'],
    ['練馬区', '豊島区'],
    ['練馬区', '武蔵野市'],
    ['練馬区', '西東京市'],
    ['練馬区', '和光市'],
    ['練馬区', '朝霞市'],
    ['練馬区', '新座市'],
    ['豊島区', '文京区'],
    ['豊島区', '北区'],
    ['豊島区', '板橋区'],
    ['文京区', '台東区'],
    ['文京区', '北区'],
    ['文京区', '荒川区'],
    ['台東区', '荒川区'],
    ['北区', '板橋区'],
    ['北区', '荒川区'],
    ['北区', '足立区'],
    ['北区', '川口市'],
    ['板橋区', '和光市'],
    ['板橋区', '戸田市'],
    ['荒川区', '足立区'],
    ['足立区', '葛飾区'],
    ['足立区', '川口市'],
    ['足立区', '草加市'],
    ['足立区', '八潮市'],
    ['葛飾区', '松戸市'],
    ['葛飾区', '市川市'],
    ['葛飾区', '三郷市'],
    ['葛飾区', '八潮市'],
    ['武蔵野市', '三鷹市'],
    ['武蔵野市', '西東京市'],
    ['武蔵野市', '小金井市'],
    ['三鷹市', '調布市'],
    ['三鷹市', '小金井市'],
    ['三鷹市', '府中市'],
    ['調布市', '狛江市'],
    ['調布市', '府中市'],
    ['調布市', '小金井市'],
    ['調布市', '稲城市'],
    ['小金井市', '国分寺市'],
    ['小金井市', '小平市'],
    ['小金井市', '府中市'],
    ['小金井市', '西東京市'],
    ['国分寺市', '小平市'],
    ['国分寺市', '府中市'],
    ['国分寺市', '国立市'],
    ['国分寺市', '立川市'],
    ['小平市', '西東京市'],
    ['小平市', '東村山市'],
    ['小平市', '立川市'],
    ['浦安市', '市川市'],
    ['市川市', '船橋市'],
    ['市川市', '松戸市'],
    ['市川市', '鎌ケ谷市'],
    ['船橋市', '習志野市'],
    ['船橋市', '八千代市'],
    ['船橋市', '鎌ケ谷市'],
    ['船橋市', '千葉市花見川区'],
    ['習志野市', '千葉市美浜区'],
    ['習志野市', '千葉市花見川区'],
    ['習志野市', '八千代市'],
    ['松戸市', '柏市'],
    ['松戸市', '流山市'],
    ['松戸市', '鎌ケ谷市'],
    ['松戸市', '三郷市'],
    ['柏市', '流山市'],
    ['柏市', '我孫子市'],
    ['柏市', '鎌ケ谷市'],
    ['千葉市中央区', '千葉市美浜区'],
    ['千葉市中央区', '千葉市稲毛区'],
    ['千葉市中央区', '千葉市若葉区'],
    ['千葉市中央区', '千葉市緑区'],
    ['千葉市美浜区', '千葉市稲毛区'],
    ['千葉市美浜区', '千葉市花見川区'],
    ['千葉市稲毛区', '千葉市花見川区'],
    ['千葉市稲毛区', '千葉市若葉区'],
    // 関西主要隣接
    ['高槻市', '茨木市'],
    ['茨木市', '吹田市'],
    ['茨木市', '箕面市'],
    ['吹田市', '豊中市'],
    ['吹田市', '箕面市'],
    ['豊中市', '箕面市'],
    ['豊中市', '池田市'],
    ['豊中市', '兵庫県伊丹市'],
    ['池田市', '箕面市'],
    ['池田市', '兵庫県伊丹市'],
    ['吹田市', '大阪市'],
    ['豊中市', '大阪市'],
]

const ADJACENT_CITIES_MAP = new Map<string, Set<string>>()
for (const [a, b] of ADJACENCY_PAIRS) {
    if (!ADJACENT_CITIES_MAP.has(a)) ADJACENT_CITIES_MAP.set(a, new Set())
    if (!ADJACENT_CITIES_MAP.has(b)) ADJACENT_CITIES_MAP.set(b, new Set())
    ADJACENT_CITIES_MAP.get(a)!.add(b)
    ADJACENT_CITIES_MAP.get(b)!.add(a)
}

/**
 * 案件側の希望エリア・予定場所・備考から、クリーン済みキーワードと推定市区町村・隣接市区町村を抽出する
 */
function inferLeadCitiesAndKeywords(lead: MatchingLeadInput): {
    combinedLeadText: string
    cleanLeadArea: string
    inferredCities: Set<string>
    adjacentCities: Set<string>
    leadTokensClean: string[]
} {
    const leadAreaRaw = (lead.area || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim()
    const leadLocationRaw = (lead.lesson_location || '')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(PLACEHOLDER_LOCATION_PATTERN, '')
        .trim()
    const leadNotesRaw = (lead.notes || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim()

    const combinedRaw = `${leadAreaRaw} ${leadLocationRaw} ${leadNotesRaw}`
    const combinedLeadText = normalizeRawText(combinedRaw)
    const cleanLeadArea = cleanLocationKeyword(leadAreaRaw)

    const inferredCities = new Set<string>()
    const leadTokensClean: string[] = []

    const rawTokens = splitAreaTokens(`${leadAreaRaw} ${leadLocationRaw}`)
    for (const token of rawTokens) {
        const cleanTok = cleanLocationKeyword(token)
        if (cleanTok.length >= 2) {
            leadTokensClean.push(cleanTok)
        }

        // トークンが市区町村名に直接一致する場合
        const directCity = SHORT_CITY_MAP.get(token) || SHORT_CITY_MAP.get(cleanTok)
        if (directCity) {
            inferredCities.add(directCity)
        }

        // 駅名・地名マッピングとの照合（クリーン済みトークンおよび生トークン）
        for (const entry of STATION_AND_AREA_TO_CITIES) {
            const hit = entry.keywords.some((kw) => {
                const normKw = normalizeRawText(kw)
                return cleanTok === normKw || cleanTok.includes(normKw) || normKw === normalizeRawText(token)
            })
            if (hit) {
                inferredCities.add(entry.city)
            }
        }

        // 予定施設名（lesson_location）から市区町村を逆引き
        for (const facCity of inferCitiesFromFacilityName(token)) {
            inferredCities.add(facCity)
        }
    }

    // 沿線指定の展開（例: 半蔵門線沿線）
    if (combinedLeadText.includes('半蔵門線')) {
        ;['渋谷区', '港区', '千代田区', '中央区', '江東区', '墨田区'].forEach((c) => inferredCities.add(c))
    }

    // notes 内の施設名・市区町村名も補助的にチェック
    if (leadNotesRaw) {
        for (const facCity of inferCitiesFromFacilityName(leadNotesRaw)) {
            inferredCities.add(facCity)
        }
    }

    // 隣接市区町村の展開（直接推定された市区町村自体は除外）
    const adjacentCities = new Set<string>()
    for (const city of inferredCities) {
        const neighbors = ADJACENT_CITIES_MAP.get(city)
        if (neighbors) {
            for (const n of neighbors) {
                if (!inferredCities.has(n)) {
                    adjacentCities.add(n)
                }
            }
        }
    }

    return { combinedLeadText, cleanLeadArea, inferredCities, adjacentCities, leadTokensClean }
}

/**
 * コーチのエリア定義（rawAreas）と案件情報（inferredCities / combinedLeadText）を照合し、
 * マッチした理由ラベルのリストを返す
 */
function findMatchedAreaLabels(
    rawAreas: string[],
    leadContext: ReturnType<typeof inferLeadCitiesAndKeywords>
): string[] {
    if (rawAreas.length === 0) return []
    const matchedLabels: string[] = []
    const { expandedCities, specificKeywords } = expandCoachAreas(rawAreas)

    // 1. 推定市区町村との厳密一致（最優先）
    for (const city of leadContext.inferredCities) {
        if (expandedCities.has(city) && !matchedLabels.includes(city)) {
            matchedLabels.push(city)
        }
    }

    // 2. 駅名・固有地名キーワードとの照合
    for (const [cleanKw, displayLabel] of specificKeywords.entries()) {
        const isHit =
            leadContext.leadTokensClean.some((lt) => lt === cleanKw || lt.includes(cleanKw) || cleanKw.includes(lt)) ||
            (leadContext.cleanLeadArea.length >= 2 &&
                (leadContext.cleanLeadArea.includes(cleanKw) || cleanKw.includes(leadContext.cleanLeadArea)))

        if (isHit && !matchedLabels.includes(displayLabel)) {
            matchedLabels.push(displayLabel)
        }
    }

    return matchedLabels
}

export interface MatchingLeadInput {
    id: string
    area?: string | null
    lesson_location?: string | null
    notes?: string | null
    datetime1?: string | null
    datetime2?: string | null
    datetime3?: string | null
    available_times?: string | null
}

/**
 * 単一コーチに対するリード適合判定用の入力プロフィール型
 */
export interface CoachMatchingProfileInput {
    coachId: string
    baseArea?: string | null
    stations?: string[]
    facilityNames?: string[]
    customLocations?: string[]
    pastLessonLocations?: string[]
    availabilities?: Array<{
        day_of_week: string
        time_of_day?: string | null
        area?: string | null
    }>
}

/**
 * 単一コーチ・単一リードの適合判定結果型
 */
export interface LeadMatchEvaluation {
    isAreaMatched: boolean
    score: number
    matchedReasons: string[]
    matchedStations: string[]
    matchedFacilities: string[]
    matchedDays: string[]
    hasPastHistoryMatch: boolean
}

/**
 * 事前計算済みのリードコンテキストを用いて、単一コーチの適合判定とスコアリングを行う内部ヘルパー
 */
function evaluateLeadMatchWithContext(
    leadContext: ReturnType<typeof inferLeadCitiesAndKeywords>,
    targetDays: string[],
    coach: CoachMatchingProfileInput
): LeadMatchEvaluation {
    const coachStations = coach.stations || []
    const coachFacilityNames = coach.facilityNames || []
    const coachCustomLocations = coach.customLocations || []
    const pastLessonLocations = coach.pastLessonLocations || []
    const coachAvails = coach.availabilities || []

    const matchedStations: string[] = []
    const matchedFacilities: string[] = []
    const matchedDays: string[] = []
    const matchedReasons: string[] = []

    let isAreaMatched = false
    let hasPastHistoryMatch = false

    // --- A. エリア/最寄駅/プール マッチング ---
    // 1. 最寄駅との照合（直接一致 ＋ 駅→市区町村一致）
    for (const st of coachStations) {
        const cleanSt = cleanLocationKeyword(st)
        if (cleanSt.length >= 2 && (
            leadContext.combinedLeadText.includes(cleanSt) ||
            leadContext.leadTokensClean.some((lt) => lt === cleanSt || lt.includes(cleanSt) || cleanSt.includes(lt))
        )) {
            if (!matchedStations.includes(st)) {
                matchedStations.push(st)
            }
            isAreaMatched = true
        }
    }

    // 2. 登録プールとの照合（施設名一致 ＋ 施設所在市区町村と案件推定市区町村の一致）
    for (const facName of [...coachFacilityNames, ...coachCustomLocations]) {
        const cleanFac = cleanLocationKeyword(facName)
        const directHit = cleanFac.length >= 3 && (
            leadContext.combinedLeadText.includes(cleanFac) ||
            (leadContext.cleanLeadArea.length >= 2 && cleanFac.includes(leadContext.cleanLeadArea))
        )
        const facCities = inferCitiesFromFacilityName(facName)
        const cityHit = facCities.some((c) => leadContext.inferredCities.has(c))

        if (directHit || cityHit) {
            if (!matchedFacilities.includes(facName)) {
                matchedFacilities.push(facName)
            }
            isAreaMatched = true
        }
    }

    // 3. 過去レッスン実績場所との照合（施設名直接一致 ＋ 実績施設の所在市区町村と案件推定市区町村の一致）
    let pastAreaHitCount = 0
    for (const pastLoc of pastLessonLocations) {
        const cleanPast = cleanLocationKeyword(pastLoc)
        const directHit = cleanPast.length >= 3 && (
            leadContext.combinedLeadText.includes(cleanPast) ||
            (leadContext.cleanLeadArea.length >= 2 && cleanPast.includes(leadContext.cleanLeadArea))
        )
        const pastCities = inferCitiesFromFacilityName(pastLoc)
        const cityHit = pastCities.some((c) => leadContext.inferredCities.has(c))

        if (directHit) {
            const label = `${pastLoc}(実績)`
            if (!matchedFacilities.includes(pastLoc) && !matchedFacilities.includes(label)) {
                matchedFacilities.push(label)
            }
            isAreaMatched = true
            hasPastHistoryMatch = true
        } else if (cityHit) {
            isAreaMatched = true
            hasPastHistoryMatch = true
            if (pastAreaHitCount < 3) {
                const label = `${pastLoc}(実績エリア一致)`
                if (!matchedFacilities.includes(label)) {
                    matchedFacilities.push(label)
                    pastAreaHitCount++
                }
            }
        }
    }

    // 4. base_area との照合（広域エリア展開・固有区名・市区町村・駅名対応）
    const matchedBaseAreas = coach.baseArea
        ? findMatchedAreaLabels([coach.baseArea], leadContext)
        : []
    if (matchedBaseAreas.length > 0) {
        isAreaMatched = true
    }

    // 5. 稼働枠のエリア（coach_availabilities.area）との照合
    const availAreas = Array.from(new Set(
        coachAvails.map((a) => (a.area || '').trim()).filter(Boolean)
    ))
    const matchedAvailAreas = availAreas.length > 0
        ? findMatchedAreaLabels(availAreas, leadContext)
        : []
    if (matchedAvailAreas.length > 0) {
        isAreaMatched = true
    }

    // 6. 直接一致がない場合、近隣（隣接市区町村）の稼働エリア・過去レッスン実績を照合
    const matchedAdjacentFacilities: string[] = []
    const matchedAdjacentAreas: string[] = []
    if (!isAreaMatched && leadContext.adjacentCities.size > 0) {
        // 6a. 登録プール・過去実績の所在市区町村が隣接エリアに該当するか
        const pastSet = new Set(pastLessonLocations)
        for (const facName of [...coachFacilityNames, ...coachCustomLocations, ...pastLessonLocations]) {
            const facCities = inferCitiesFromFacilityName(facName)
            if (facCities.some((c) => leadContext.adjacentCities.has(c))) {
                if (!matchedAdjacentFacilities.includes(facName) && matchedAdjacentFacilities.length < 3) {
                    matchedAdjacentFacilities.push(facName)
                }
                if (pastSet.has(facName)) {
                    hasPastHistoryMatch = true
                }
                isAreaMatched = true
            }
        }

        // 6b. コーチの基本エリア・稼働枠エリアが隣接エリアに該当するか
        const rawCoachAreas = [coach.baseArea || '', ...availAreas].filter(Boolean)
        if (rawCoachAreas.length > 0) {
            const { expandedCities } = expandCoachAreas(rawCoachAreas)
            for (const adjCity of leadContext.adjacentCities) {
                if (expandedCities.has(adjCity) && !matchedAdjacentAreas.includes(adjCity)) {
                    if (matchedAdjacentAreas.length < 3) {
                        matchedAdjacentAreas.push(adjCity)
                    }
                    isAreaMatched = true
                }
            }
        }
    }

    // --- B. 曜日・日程 マッチング ---
    if (targetDays.length > 0 && coachAvails.length > 0) {
        for (const day of targetDays) {
            const hasDay = coachAvails.some((a) => a.day_of_week === day)
            if (hasDay) {
                matchedDays.push(day)
            }
        }
    }

    // スコアリング
    let score = 0
    if (matchedStations.length > 0) {
        score += 40
        matchedReasons.push(`最寄駅一致 (${matchedStations.join('、')})`)
    }
    if (matchedFacilities.length > 0) {
        score += 40
        matchedReasons.push(`プール・実績一致 (${matchedFacilities.join('、')})`)
    }
    if (matchedAvailAreas.length > 0) {
        score += 35
        matchedReasons.push(`稼働枠エリア一致 (${matchedAvailAreas.join('、')})`)
    }
    if (matchedBaseAreas.length > 0) {
        score += 30
        matchedReasons.push(`基本エリア一致 (${matchedBaseAreas.join('、')})`)
    }
    if (matchedAdjacentFacilities.length > 0) {
        score += 20
        matchedReasons.push(`近隣エリア実績あり (${matchedAdjacentFacilities.join('、')})`)
    }
    if (matchedAdjacentAreas.length > 0) {
        score += 15
        matchedReasons.push(`隣接エリア一致 (${matchedAdjacentAreas.join('、')})`)
    }
    if (matchedDays.length > 0) {
        score += 20
        matchedReasons.push(`希望曜日一致 (${matchedDays.join('、')})`)
    }

    return {
        isAreaMatched,
        score,
        matchedReasons,
        matchedStations,
        matchedFacilities,
        matchedDays,
        hasPastHistoryMatch,
    }
}

/**
 * 単一コーチと単一リードの適合可否・適合理由・スコアを評価する純粋ヘルパー関数
 */
export function evaluateLeadMatchForCoach(
    lead: MatchingLeadInput,
    coach: CoachMatchingProfileInput
): LeadMatchEvaluation {
    const leadContext = inferLeadCitiesAndKeywords(lead)
    const targetDays = Array.from(new Set([
        ...extractDaysFromDateStr(lead.datetime1),
        ...extractDaysFromDateStr(lead.datetime2),
        ...extractDaysFromDateStr(lead.datetime3),
        ...extractDaysFromDateStr(lead.available_times),
    ]))
    return evaluateLeadMatchWithContext(leadContext, targetDays, coach)
}

/**
 * 案件データに対応可能なコーチを選定する（稼働可能エリア・過去レッスン実績で厳密に絞り込み）
 */
export async function selectMatchingCoachesForLead(
    lead: MatchingLeadInput,
    supabaseAdminParam?: ReturnType<typeof createAdminClient>
): Promise<CoachMatchingResult> {
    const supabaseAdmin = supabaseAdminParam || createAdminClient()

    // 1. アクティブな全コーチを取得
    const { data: coaches, error: coachError } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name, email, base_area, role')
        .in('role', ['coach', 'admin'])
        .eq('status', 'active')

    if (coachError || !coaches || coaches.length === 0) {
        return {
            leadId: lead.id,
            selectedCoaches: [],
            allActiveCoachesCount: 0,
            mode: 'no_match',
            reason: 'アクティブなコーチが見つかりませんでした',
        }
    }

    // 1.5 非稼働設定（coach_activity_status === 'inactive'）のコーチを除外
    const { data: activityConfigs } = await supabaseAdmin
        .from('app_configs')
        .select('key, value')
        .like('key', `${COACH_ACTIVITY_STATUS_PREFIX}%`)

    const inactiveCoachIds = new Set<string>()
    for (const row of activityConfigs || []) {
        const cid = String(row.key || '').replace(COACH_ACTIVITY_STATUS_PREFIX, '')
        if (cid && normalizeCoachActivityStatus(row.value) === 'inactive') {
            inactiveCoachIds.add(cid)
        }
    }

    // 2. 全コーチの稼働枠（coach_availabilities）を一括取得
    const { data: allAvailabilities } = await supabaseAdmin
        .from('coach_availabilities')
        .select('coach_id, day_of_week, time_of_day, area')

    // 3. 全コーチの過去レッスン実績（lessons）を一括取得
    const { data: allLessons } = await supabaseAdmin
        .from('lessons')
        .select('coach_id, location')
        .not('location', 'is', null)

    // 4. 全コーチの位置設定（app_configs）を一括取得
    const { data: locationConfigs } = await supabaseAdmin
        .from('app_configs')
        .select('key, value')
        .like('key', 'coach_locations:%')

    const locationConfigMap = new Map<string, { stations: string[]; facilityIds: string[]; customLocations: string[] }>()
    if (locationConfigs) {
        locationConfigs.forEach((c: { key: string; value: string }) => {
            const coachId = c.key.replace('coach_locations:', '')
            try {
                const parsed = JSON.parse(c.value)
                locationConfigMap.set(coachId, {
                    stations: Array.isArray(parsed.stations) ? parsed.stations : [],
                    facilityIds: Array.isArray(parsed.facilityIds) ? parsed.facilityIds : [],
                    customLocations: Array.isArray(parsed.customLocations) ? parsed.customLocations : [],
                })
            } catch {
                // JSONパース失敗時は無視
            }
        })
    }

    // 5. 施設マスター（facilities）を取得
    const { data: facilities } = await supabaseAdmin
        .from('facilities')
        .select('id, name')
    const facilityMap = new Map<string, string>()
    ;(facilities || []).forEach((f: { id: string; name: string }) => facilityMap.set(f.id, f.name.trim()))

    // 案件側の検索対象キーワード・推定市区町村を抽出
    const leadContext = inferLeadCitiesAndKeywords(lead)

    // 案件の希望曜日セットを抽出
    const targetDays = Array.from(new Set([
        ...extractDaysFromDateStr(lead.datetime1),
        ...extractDaysFromDateStr(lead.datetime2),
        ...extractDaysFromDateStr(lead.datetime3),
        ...extractDaysFromDateStr(lead.available_times),
    ]))

    // 各コーチの送信先（Google Chat / Email / 個人LINE）を解決しながらマッチングスコアを計算
    const candidates: MatchCandidate[] = []
    const allValidReachableCoaches: MatchCandidate[] = []

    for (const coach of coaches as Array<{
        id: string
        full_name: string | null
        email?: string | null
        base_area: string | null
        role: string | null
    }>) {
        if (inactiveCoachIds.has(coach.id)) continue

        const [{ webhookUrl, coachName }, personalLine] = await Promise.all([
            getCoachGoogleChatWebhookUrl(supabaseAdmin, coach.id, coach.full_name || undefined),
            getCoachPersonalLineLink(coach.id).catch(() => null),
        ])

        const coachEmail = coach.email?.trim() || null
        if (!webhookUrl && !coachEmail && !personalLine?.lineUserId) {
            // いずれの通知チャネル（Google Chat・メール・個人LINE）も未登録の場合のみスキップ
            continue
        }

        // コーチの最寄駅・プール・カスタム場所設定
        const locConfig = locationConfigMap.get(coach.id)
        const coachStations = locConfig?.stations || []
        const coachFacilityNames = (locConfig?.facilityIds || []).map(id => facilityMap.get(id) || '').filter(Boolean)
        const coachCustomLocations = locConfig?.customLocations || []

        // コーチの過去レッスン実績場所（重複除外）
        const pastLessonLocations = Array.from(new Set(
            ((allLessons || []) as Array<{ coach_id: string; location: string | null }>)
                .filter((l: { coach_id: string; location: string | null }) => l.coach_id === coach.id && l.location && l.location.trim() && l.location !== 'キャンセル')
                .map((l: { coach_id: string; location: string | null }) => l.location!.trim())
        ))

        // コーチの登録稼働枠
        const coachAvails = ((allAvailabilities || []) as Array<{ coach_id: string; day_of_week: string; time_of_day: string; area: string }>)
            .filter((a: { coach_id: string }) => a.coach_id === coach.id)

        const evaluation = evaluateLeadMatchWithContext(leadContext, targetDays, {
            coachId: coach.id,
            baseArea: coach.base_area,
            stations: coachStations,
            facilityNames: coachFacilityNames,
            customLocations: coachCustomLocations,
            pastLessonLocations,
            availabilities: coachAvails,
        })

        const candidateBase: MatchCandidate = {
            coachId: coach.id,
            coachName: coachName || coach.full_name || 'コーチ',
            coachEmail,
            webhookUrl: webhookUrl || '',
            score: evaluation.score,
            matchedReasons: evaluation.matchedReasons,
            matchedStations: evaluation.matchedStations,
            matchedFacilities: evaluation.matchedFacilities,
            matchedDays: evaluation.matchedDays,
        }

        allValidReachableCoaches.push(candidateBase)

        // 稼働可能エリアまたは過去レッスン実績に合致したコーチのみを候補に選定（該当しないコーチは除外）
        if (evaluation.isAreaMatched) {
            candidates.push(candidateBase)
        }
    }

    // スコア降順にソート
    candidates.sort((a, b) => b.score - a.score)

    // 条件（稼働可能エリア・過去レッスン実績）に合致したコーチのみに限定して返す（全員送信フォールバックは行わない）
    if (candidates.length > 0) {
        return {
            leadId: lead.id,
            selectedCoaches: candidates,
            allActiveCoachesCount: allValidReachableCoaches.length,
            mode: 'matched',
            reason: `稼働可能エリア・過去レッスン実績に合致するコーチが ${candidates.length} 名見つかりました。`,
        }
    } else {
        return {
            leadId: lead.id,
            selectedCoaches: [],
            allActiveCoachesCount: allValidReachableCoaches.length,
            mode: 'no_match',
            reason: '稼働可能エリアおよび過去のレッスン実績に合致するコーチが見つかりませんでした。',
        }
    }
}

/**
 * 新規案件を適格コーチへマルチチャネル（Google Chat Card v2 ＋ HTML/テキストメール ＋ 個人LINE Flex）で自動配信＆履歴記録する
 */
export async function dispatchNewLeadToMatchingCoaches(
    leadId: string,
    options?: { siteUrl?: string; isAdminCuratedLocation?: boolean }
): Promise<{
    success: boolean
    sentCount: number
    mode: 'matched' | 'no_match'
    recipientCoaches: string[]
    reason: string
    error?: string
}> {
    try {
        const supabaseAdmin = createAdminClient()

        // 1. リード情報の取得
        const { data: lead, error: leadError } = await supabaseAdmin
            .from('leads')
            .select('*')
            .eq('id', leadId)
            .single()

        if (leadError || !lead) {
            return {
                success: false,
                sentCount: 0,
                mode: 'no_match',
                recipientCoaches: [],
                reason: 'リードが見つかりません',
                error: 'Lead not found',
            }
        }

        // 2. レッスン予定場所の自動選定（未設定の場合、顧客エリアから自動検出してマッチングにも反映）
        let candidateLocation = lead.lesson_location?.trim() || ''
        const hadExplicitLocation = Boolean(candidateLocation)
        if (!candidateLocation) {
            candidateLocation = await autoDetectLocationForLead(supabaseAdmin, lead.area)
            try {
                await supabaseAdmin
                    .from('leads')
                    .update({ lesson_location: candidateLocation })
                    .eq('id', lead.id)
            } catch (updateLocErr) {
                console.error('[Dispatch Lead] Failed to update auto detected location to lead:', updateLocErr)
            }
        }

        const candidateLocations = parseCandidateLocations(candidateLocation)
        const isAdminCuratedLocation =
            options?.isAdminCuratedLocation !== undefined
                ? Boolean(options.isAdminCuratedLocation)
                : hadExplicitLocation

        // 3. マッチング実行
        const enrichedLead = { ...lead, lesson_location: candidateLocation }
        const matchResult = await selectMatchingCoachesForLead(enrichedLead, supabaseAdmin)
        const targetCoaches = matchResult.selectedCoaches

        if (targetCoaches.length === 0) {
            console.warn(`[Dispatch Lead] No matching coaches found for lead: ${leadId}`)
            return {
                success: true,
                sentCount: 0,
                mode: matchResult.mode,
                recipientCoaches: [],
                reason: matchResult.reason || '稼働可能エリア・過去実績に合致するコーチがいませんでした',
            }
        }

        // 4. 各適格コーチへポータルログイン不要のリッチ通知（Google Chat + メール + 個人LINE）を配信
        const recipientNames: string[] = []
        let sentCount = 0

        for (const candidate of targetCoaches) {
            try {
                const dispatchRes = await notifyCoachLeadRecruitment({
                    coachId: candidate.coachId,
                    coachName: candidate.coachName,
                    coachEmail: candidate.coachEmail,
                    lead: enrichedLead,
                    candidateLocations:
                        candidateLocations.length > 0
                            ? candidateLocations
                            : candidateLocation
                              ? [candidateLocation]
                              : [],
                    isAdminCuratedLocation,
                    matchReasons: candidate.matchedReasons,
                })

                if (dispatchRes.gchatSent || dispatchRes.emailSent || dispatchRes.lineSent) {
                    sentCount++
                    recipientNames.push(candidate.coachName)
                    console.log(
                        `[Dispatch Lead] Sent recruitment notification to ${candidate.coachName} (${candidate.coachId}) [gchat=${dispatchRes.gchatSent}, email=${dispatchRes.emailSent}, line=${dispatchRes.lineSent}]`
                    )
                } else {
                    console.warn(
                        `[Dispatch Lead] All channels skipped/failed for coach: ${candidate.coachName} (${candidate.coachId})`
                    )
                }
            } catch (postErr) {
                console.error(
                    `[Dispatch Lead] Error dispatching recruitment notification for coach ${candidate.coachName}:`,
                    postErr
                )
            }
        }

        console.log(
            `[Dispatch Lead] Complete! Mode: ${matchResult.mode}, Sent: ${sentCount}/${targetCoaches.length} coaches.`
        )

        return {
            success: true,
            sentCount,
            mode: matchResult.mode,
            recipientCoaches: recipientNames,
            reason: matchResult.reason,
        }
    } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : '送信中にエラーが発生しました'
        console.error('[Dispatch Lead] Exception in dispatchNewLeadToMatchingCoaches:', err)
        return {
            success: false,
            sentCount: 0,
            mode: 'no_match',
            recipientCoaches: [],
            reason: errMsg,
            error: errMsg,
        }
    }
}

export interface OpenProposalBroadcastResult {
    success: boolean
    sentCount: number
    totalActiveCoaches: number
    recipientCoaches: string[]
    skippedNoWebhookCount: number
    error?: string
}

/**
 * 日程未定・提案型案件について、事務局で決定した会場を指定し
 * 全アクティブコーチ（非稼働除外・エリアフィルタなし）へ一斉に日程提案募集を送る
 */
export async function dispatchOpenProposalBroadcastToAllCoaches(
    leadId: string,
    options?: {
        siteUrl?: string
        location?: string
        waitHours?: number
        threshold?: number
    }
): Promise<OpenProposalBroadcastResult> {
    try {
        const supabaseAdmin = createAdminClient()

        // 1. リード取得
        const { data: lead, error: leadError } = await supabaseAdmin
            .from('leads')
            .select('*')
            .eq('id', leadId)
            .single()

        if (leadError || !lead) {
            return {
                success: false,
                sentCount: 0,
                totalActiveCoaches: 0,
                recipientCoaches: [],
                skippedNoWebhookCount: 0,
                error: '対象の案件（リード）が見つかりません',
            }
        }

        const decidedLocation = options?.location?.trim() || lead.lesson_location?.trim() || ''
        if (!decidedLocation) {
            return {
                success: false,
                sentCount: 0,
                totalActiveCoaches: 0,
                recipientCoaches: [],
                skippedNoWebhookCount: 0,
                error: '予定会場（プール）が指定されていません',
            }
        }

        const waitHours = options?.waitHours ?? lead.proposal_wait_hours ?? OPEN_BROADCAST_DEFAULT_WAIT_HOURS
        const threshold =
            options?.threshold ?? lead.proposal_auto_send_threshold ?? OPEN_BROADCAST_DEFAULT_THRESHOLD
        const waitDaysLabel =
            waitHours % 24 === 0 ? `${waitHours / 24}日間（${waitHours}時間）` : `${waitHours}時間`

        // 2. アクティブな全コーチと稼働ステータス設定を並列取得（エリア絞り込みなし）
        const [coachesRes, activityConfigsRes] = await Promise.all([
            supabaseAdmin
                .from('profiles')
                .select('id, full_name, role, status')
                .in('role', ['coach', 'admin'])
                .eq('status', 'active'),
            supabaseAdmin
                .from('app_configs')
                .select('key, value')
                .like('key', `${COACH_ACTIVITY_STATUS_PREFIX}%`),
        ])

        if (coachesRes.error || !coachesRes.data || coachesRes.data.length === 0) {
            return {
                success: false,
                sentCount: 0,
                totalActiveCoaches: 0,
                recipientCoaches: [],
                skippedNoWebhookCount: 0,
                error: 'アクティブなコーチが見つかりませんでした',
            }
        }

        const inactiveCoachIds = new Set<string>()
        for (const cfg of (activityConfigsRes.data || []) as Array<{ key: string; value: string | null }>) {
            const cId = cfg.key.slice(COACH_ACTIVITY_STATUS_PREFIX.length)
            if (cId && normalizeCoachActivityStatus(cfg.value) === 'inactive') {
                inactiveCoachIds.add(cId)
            }
        }

        const activeCoaches = (coachesRes.data as Array<{ id: string; full_name: string | null }>).filter(
            (c) => !inactiveCoachIds.has(c.id)
        )

        if (activeCoaches.length === 0) {
            return {
                success: true,
                sentCount: 0,
                totalActiveCoaches: 0,
                recipientCoaches: [],
                skippedNoWebhookCount: 0,
            }
        }

        // 3. 年齢・2人目情報の整形（表示設定は既存の個人情報保護方針に準拠）
        const { data: displayCfg } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_display_settings')
            .maybeSingle()

        let nameMode = 'mask'
        let ageMode = 'show'
        let genderMode = 'show'
        let notesMode = 'show'
        if (displayCfg?.value) {
            try {
                const parsed = JSON.parse(displayCfg.value) as Record<string, string>
                if (parsed.name) nameMode = parsed.name
                if (parsed.age) ageMode = parsed.age
                if (parsed.gender) genderMode = parsed.gender
                if (parsed.notes) notesMode = parsed.notes
            } catch {
                // デフォルト値を維持
            }
        }

        const rawName = (lead.name || '').trim()
        const displayName =
            nameMode === 'hide'
                ? '匿名希望'
                : nameMode === 'mask'
                  ? rawName
                      ? `${rawName[0]}* 様`
                      : 'お客様'
                  : `${rawName || 'お客様'} 様`

        const age = computeAgeFromBirthDate(lead.birth_date)
        const ageStr =
            ageMode === 'hide'
                ? '非表示'
                : age === null
                  ? '未設定'
                  : ageMode === 'mask'
                    ? `${Math.floor(age / 10) * 10}代`
                    : `${age}歳`

        const genderStr = genderMode === 'hide' ? '非表示' : lead.gender || '未設定'
        const notesStr = notesMode === 'hide' ? '（管理画面で確認）' : lead.notes || 'なし'

        let secondStudentInfo = ''
        if (lead.second_student_name) {
            const secondAge = computeAgeFromBirthDate(lead.second_student_birth_date)
            const secondAgeStr =
                ageMode === 'hide'
                    ? '非表示'
                    : secondAge === null
                      ? '未設定'
                      : ageMode === 'mask'
                        ? `${Math.floor(secondAge / 10) * 10}代`
                        : `${secondAge}歳`
            const secondNameDisplay =
                nameMode === 'hide'
                    ? '匿名希望'
                    : nameMode === 'mask'
                      ? `${lead.second_student_name.trim()[0] || ''}* 様`
                      : `${lead.second_student_name} 様`
            secondStudentInfo = `\n\n【2人目の情報】\n名前： ${secondNameDisplay}\n性別： ${genderMode === 'hide' ? '非表示' : lead.second_student_gender || '未設定'}\n年齢： ${secondAgeStr}`
        }

        const siteUrl = (
            options?.siteUrl ||
            process.env.NEXT_PUBLIC_APP_URL ||
            process.env.NEXT_PUBLIC_SITE_URL ||
            'https://manager.swim-partners.com'
        )
            .trim()
            .replace(/\/$/, '')
        const assignUrl = `${siteUrl}/coach/leads`

        // 4. 6件ずつのバッチ並列で各コーチ個別Google Chatへ送信
        const recipientNames: string[] = []
        let sentCount = 0
        let skippedNoWebhookCount = 0
        const BATCH_SIZE = 6

        for (let i = 0; i < activeCoaches.length; i += BATCH_SIZE) {
            const batch = activeCoaches.slice(i, i + BATCH_SIZE)
            const results = await Promise.allSettled(
                batch.map(async (coach) => {
                    const { webhookUrl, coachName } = await getCoachGoogleChatWebhookUrl(
                        supabaseAdmin,
                        coach.id,
                        coach.full_name || undefined
                    )
                    if (!webhookUrl) {
                        return { status: 'no_webhook' as const, name: coachName || coach.full_name || 'コーチ' }
                    }

                    const quickProposeUrl = buildCoachQuickProposeUrl(lead.id, coach.id, siteUrl)
                    const message = [
                        '📢 *【日程提案募集・全コーチ一斉案内】*',
                        `お客様のご希望日程が未定のため、全コーチへ日程提案を募集しています。`,
                        `対応可能な日時を下記よりご提案ください（最大${waitDaysLabel}待機／候補が${threshold}件集まり次第すぐにお客様へご案内します）。`,
                        '',
                        `※ ご提案いただいた日程と性別（男性コーチ／女性コーチ）が、そのままお客様への日程提案に載ります（コーチのお名前は確定まで非公開です）。`,
                        '',
                        '*■ 募集案件詳細*',
                        `予定会場： *${decidedLocation}*`,
                        `名前： ${displayName}`,
                        `性別： ${genderStr}`,
                        `年齢： ${ageStr}`,
                        `希望エリア/最寄駅： ${lead.area || '未設定'}`,
                        `レベル・目標： ${lead.skill_level || lead.concern || '未設定'}`,
                        `希望頻度： ${lead.frequency || '未設定'}`,
                        `可能な曜日・時間帯： ${lead.available_times || '未設定'}`,
                        `その他： ${notesStr}${secondStudentInfo}`,
                        '',
                        '📅 *対応可能な日程を提案する（ログイン不要・10秒入力）*',
                        quickProposeUrl,
                        '',
                        `▼ コーチ案件管理画面を開く`,
                        assignUrl,
                    ].join('\n')

                    const ok = await sendGoogleChatMessage(webhookUrl, message)
                    return {
                        status: ok ? ('sent' as const) : ('failed' as const),
                        name: coachName || coach.full_name || 'コーチ',
                    }
                })
            )

            for (const r of results) {
                if (r.status === 'fulfilled') {
                    if (r.value.status === 'sent') {
                        sentCount++
                        recipientNames.push(r.value.name)
                    } else if (r.value.status === 'no_webhook') {
                        skippedNoWebhookCount++
                    }
                }
            }
        }

        console.log(
            `[Open Proposal Broadcast] lead=${leadId} sent=${sentCount}/${activeCoaches.length} (skippedNoWebhook=${skippedNoWebhookCount})`
        )

        return {
            success: true,
            sentCount,
            totalActiveCoaches: activeCoaches.length,
            recipientCoaches: recipientNames,
            skippedNoWebhookCount,
        }
    } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : '全コーチ一斉募集の送信中にエラーが発生しました'
        console.error('[Open Proposal Broadcast] Error:', err)
        return {
            success: false,
            sentCount: 0,
            totalActiveCoaches: 0,
            recipientCoaches: [],
            skippedNoWebhookCount: 0,
            error: errMsg,
        }
    }
}
