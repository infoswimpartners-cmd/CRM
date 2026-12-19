/**
 * 公式LINE 友だち追加の流入帰属・エリア推定・1タップエリア選択モジュール
 *
 * 責務:
 *   1. /go/line リダイレクト時のクリック情報（ページ・ボタン位置・種別・ラベル・エリア・IP地域・UTM）を記録
 *   2. follow イベント受信時に直近の未マッチクリックと時間照合し、推定流入元・推定エリアを算出
 *   3. 友だち追加直後の「1タップ・エリア選択」QuickReply メッセージ生成および postback 解析
 *   4. line_click_logs テーブル未適用環境でも動作する app_configs フォールバック機構
 */

import crypto from 'crypto'

const FALLBACK_CLICK_LOGS_KEY = 'line_click_logs_v1'
const FALLBACK_MAX_LOGS = 300

export interface LineClickLog {
    id: string
    created_at: string
    cta_type: string | null
    cta_position: string | null
    page_path: string | null
    page_url: string | null
    button_label: string | null
    page_area: string | null
    ip_country: string | null
    ip_region: string | null
    ip_city: string | null
    utm_source: string | null
    utm_medium: string | null
    utm_campaign: string | null
    user_agent: string | null
    matched_line_user_id: string | null
    matched_at: string | null
    metadata?: Record<string, any>
}

export interface RecordLineClickLogInput {
    ctaType?: string | null
    ctaPosition?: string | null
    pagePath?: string | null
    pageUrl?: string | null
    buttonLabel?: string | null
    pageArea?: string | null
    ipCountry?: string | null
    ipRegion?: string | null
    ipCity?: string | null
    utmSource?: string | null
    utmMedium?: string | null
    utmCampaign?: string | null
    userAgent?: string | null
    metadata?: Record<string, any>
}

export interface FollowAttributionResult {
    matched: boolean
    confidence: 'high' | 'ambiguous' | 'none'
    click: LineClickLog | null
    candidateCount: number
    estimatedArea: string | null
    areaSource: 'page' | 'ip' | 'both' | 'none'
    sourceSummary: string
}

export interface AreaPromptChoice {
    label: string
    areaValue: string
}

// ==============================================================================
// 1. ジオロケーション・エリア変換マスタ
// ==============================================================================

const JP_PREFECTURE_BY_CODE: Record<string, string> = {
    '01': '北海道', '02': '青森県', '03': '岩手県', '04': '宮城県', '05': '秋田県',
    '06': '山形県', '07': '福島県', '08': '茨城県', '09': '栃木県', '10': '群馬県',
    '11': '埼玉県', '12': '千葉県', '13': '東京都', '14': '神奈川県', '15': '新潟県',
    '16': '富山県', '17': '石川県', '18': '福井県', '19': '山梨県', '20': '長野県',
    '21': '岐阜県', '22': '静岡県', '23': '愛知県', '24': '三重県', '25': '滋賀県',
    '26': '京都府', '27': '大阪府', '28': '兵庫県', '29': '奈良県', '30': '和歌山県',
    '31': '鳥取県', '32': '島根県', '33': '岡山県', '34': '広島県', '35': '山口県',
    '36': '徳島県', '37': '香川県', '38': '愛媛県', '39': '高知県', '40': '福岡県',
    '41': '佐賀県', '42': '長崎県', '43': '熊本県', '44': '大分県', '45': '宮崎県',
    '46': '鹿児島県', '47': '沖縄県',
}

const JP_PREFECTURE_BY_NAME: Record<string, string> = {
    hokkaido: '北海道', aomori: '青森県', iwate: '岩手県', miyagi: '宮城県', akita: '秋田県',
    yamagata: '山形県', fukushima: '福島県', ibaraki: '茨城県', tochigi: '栃木県', gunma: '群馬県',
    saitama: '埼玉県', chiba: '千葉県', tokyo: '東京都', kanagawa: '神奈川県', niigata: '新潟県',
    toyama: '富山県', ishikawa: '石川県', fukui: '福井県', yamanashi: '山梨県', nagano: '長野県',
    gifu: '岐阜県', shizuoka: '静岡県', aichi: '愛知県', mie: '三重県', shiga: '滋賀県',
    kyoto: '京都府', osaka: '大阪府', hyogo: '兵庫県', nara: '奈良県', wakayama: '和歌山県',
    tottori: '鳥取県', shimane: '島根県', okayama: '岡山県', hiroshima: '広島県', yamaguchi: '山口県',
    tokushima: '徳島県', kagawa: '香川県', ehime: '愛媛県', kochi: '高知県', fukuoka: '福岡県',
    saga: '佐賀県', nagasaki: '長崎県', kumamoto: '熊本県', oita: '大分県', miyazaki: '宮崎県',
    kagoshima: '鹿児島県', okinawa: '沖縄県',
}

const CITY_NAME_JA_MAP: Record<string, string> = {
    // 東京都23区
    chiyoda: '千代田区',
    chuo: '中央区',
    minato: '港区',
    shinjuku: '新宿区',
    bunkyo: '文京区',
    taito: '台東区',
    sumida: '墨田区',
    koto: '江東区',
    shinagawa: '品川区',
    meguro: '目黒区',
    ota: '大田区',
    setagaya: '世田谷区',
    shibuya: '渋谷区',
    nakano: '中野区',
    suginami: '杉並区',
    toshima: '豊島区',
    kita: '北区',
    arakawa: '荒川区',
    itabashi: '板橋区',
    nerima: '練馬区',
    adachi: '足立区',
    katsushika: '葛飾区',
    edogawa: '江戸川区',
    tokyo: '東京',
    // 東京都多摩・市部
    musashino: '武蔵野市',
    mitaka: '三鷹市',
    chofu: '調布市',
    fuchu: '府中市',
    koganei: '小金井市',
    kokubunji: '国分寺市',
    kunitachi: '国立市',
    komae: '狛江市',
    nishitokyo: '西東京市',
    kodaira: '小平市',
    tachikawa: '立川市',
    hachioji: '八王子市',
    machida: '町田市',
    hino: '日野市',
    tama: '多摩市',
    inagi: '稲城市',
    // 神奈川県
    yokohama: '横浜市',
    kawasaki: '川崎市',
    fujisawa: '藤沢市',
    chigasaki: '茅ヶ崎市',
    kamakura: '鎌倉市',
    zushi: '逗子市',
    hiratsuka: '平塚市',
    sagamihara: '相模原市',
    yamato: '大和市',
    ebina: '海老名市',
    atsugi: '厚木市',
    yokosuka: '横須賀市',
    // 埼玉県
    saitama: 'さいたま市',
    kawaguchi: '川口市',
    toda: '戸田市',
    warabi: '蕨市',
    soka: '草加市',
    wako: '和光市',
    asaka: '朝霞市',
    shiki: '志木市',
    niiza: '新座市',
    tokorozawa: '所沢市',
    kawagoe: '川越市',
    koshigaya: '越谷市',
    // 千葉県
    chiba: '千葉市',
    urayasu: '浦安市',
    ichikawa: '市川市',
    funabashi: '船橋市',
    narashino: '習志野市',
    matsudo: '松戸市',
    kashiwa: '柏市',
    nagareyama: '流山市',
    yachiyo: '八千代市',
    // 大阪府
    osaka: '大阪市',
    sakai: '堺市',
    suita: '吹田市',
    toyonaka: '豊中市',
}

const PAGE_PATH_AREA_RULES: Array<{ slug: string; area: string }> = [
    // 東京都23区
    { slug: 'shinagawa', area: '品川区' },
    { slug: 'meguro', area: '目黒区' },
    { slug: 'setagaya', area: '世田谷区' },
    { slug: 'minato', area: '港区' },
    { slug: 'shibuya', area: '渋谷区' },
    { slug: 'ota', area: '大田区' },
    { slug: 'ohta', area: '大田区' },
    { slug: 'chuo', area: '中央区' },
    { slug: 'koto', area: '江東区' },
    { slug: 'chiyoda', area: '千代田区' },
    { slug: 'shinjuku', area: '新宿区' },
    { slug: 'bunkyo', area: '文京区' },
    { slug: 'taito', area: '台東区' },
    { slug: 'sumida', area: '墨田区' },
    { slug: 'nakano', area: '中野区' },
    { slug: 'suginami', area: '杉並区' },
    { slug: 'toshima', area: '豊島区' },
    { slug: 'nerima', area: '練馬区' },
    { slug: 'itabashi', area: '板橋区' },
    { slug: 'arakawa', area: '荒川区' },
    { slug: 'adachi', area: '足立区' },
    { slug: 'katsushika', area: '葛飾区' },
    { slug: 'edogawa', area: '江戸川区' },
    // 多摩・神奈川・埼玉・千葉
    { slug: 'musashino', area: '武蔵野市' },
    { slug: 'mitaka', area: '三鷹市' },
    { slug: 'chofu', area: '調布市' },
    { slug: 'fuchu', area: '府中市' },
    { slug: 'machida', area: '町田市' },
    { slug: 'tachikawa', area: '立川市' },
    { slug: 'hachioji', area: '八王子市' },
    { slug: 'yokohama', area: '横浜市' },
    { slug: 'kawasaki', area: '川崎市' },
    { slug: 'fujisawa', area: '藤沢市' },
    { slug: 'kamakura', area: '鎌倉市' },
    { slug: 'sagamihara', area: '相模原市' },
    { slug: 'kawaguchi', area: '川口市' },
    { slug: 'toda', area: '戸田市' },
    { slug: 'urawa', area: 'さいたま市（浦和）' },
    { slug: 'omiya', area: 'さいたま市（大宮）' },
    { slug: 'saitama', area: '埼玉県' },
    { slug: 'funabashi', area: '船橋市' },
    { slug: 'urayasu', area: '浦安市' },
    { slug: 'ichikawa', area: '市川市' },
    { slug: 'matsudo', area: '松戸市' },
    { slug: 'kashiwa', area: '柏市' },
    { slug: 'chiba', area: '千葉県' },
    { slug: 'osaka', area: '大阪府' },
    { slug: 'kanagawa', area: '神奈川県' },
    { slug: 'tokyo', area: '東京都' },
]

const CTA_TYPE_LABELS: Record<string, string> = {
    apply: '申込',
    inquiry: '相談・問合せ',
    cases: '事例・相談',
}

const CTA_POSITION_LABELS: Record<string, string> = {
    header: 'ヘッダー(header)',
    hero: 'ファーストビュー(hero)',
    bottom: 'ページ下部(bottom)',
    sticky: '追従ボタン(sticky)',
    footer: 'フッター(footer)',
    trial_form: '体験フォーム内(trial_form)',
    swim_step_form: 'スイムステップフォーム内(swim_step_form)',
    swim_step_success: 'スイムステップ完了画面(swim_step_success)',
    payment_cancel: '決済キャンセル画面(payment_cancel)',
    terms: '利用規約(terms)',
    privacy: 'プライバシーポリシー(privacy)',
}

// ==============================================================================
// 2. 1タップ・エリア選択 QuickReply 定義（全label 20文字以内・10項目）
// ==============================================================================

export const AREA_PROMPT_CHOICES: AreaPromptChoice[] = [
    { label: '東京23区(南・西)', areaValue: '東京23区（品川・目黒・世田谷・港・渋谷など）' },
    { label: '東京23区(中央・東・北)', areaValue: '東京23区（中央・江東・新宿・文京など）' },
    { label: '東京（多摩エリア）', areaValue: '東京（多摩エリア）' },
    { label: '神奈川（横浜市）', areaValue: '神奈川（横浜市）' },
    { label: '神奈川（川崎市）', areaValue: '神奈川（川崎市）' },
    { label: '神奈川（その他）', areaValue: '神奈川（湘南・その他）' },
    { label: '埼玉県', areaValue: '埼玉県' },
    { label: '千葉県', areaValue: '千葉県' },
    { label: '大阪府・関西', areaValue: '大阪府・関西' },
    { label: 'その他のエリア', areaValue: 'その他' },
]

// ==============================================================================
// 3. 純粋関数（ジオ変換・エリア推定・照合・メッセージ構築）
// ==============================================================================

/**
 * Vercelの x-vercel-ip-country-region コード（ISO 3166-2:JP 等）を日本語の都道府県名へ変換する
 */
export function convertVercelRegionToJapanese(
    regionCode?: string | null,
    country?: string | null
): string | null {
    if (!regionCode) return null
    const raw = regionCode.trim()
    if (!raw) return null

    const upperCountry = country?.trim().toUpperCase() || null
    const isJpOrUnknown = !upperCountry || upperCountry === 'JP'

    if (isJpOrUnknown) {
        // 'JP-13' 形式にも対応
        const withoutPrefix = raw.toUpperCase().replace(/^JP-/, '')
        if (/^\d{1,2}$/.test(withoutPrefix)) {
            const padded = withoutPrefix.padStart(2, '0')
            if (JP_PREFECTURE_BY_CODE[padded]) {
                return JP_PREFECTURE_BY_CODE[padded]
            }
        }

        const normalizedName = raw.toLowerCase().replace(/\s*(prefecture|to|fu|ken)$/i, '').trim()
        if (JP_PREFECTURE_BY_NAME[normalizedName]) {
            return JP_PREFECTURE_BY_NAME[normalizedName]
        }
    }

    // 海外アクセスの場合など未変換値は国コードを添えて返す
    if (upperCountry && upperCountry !== 'JP') {
        return `${upperCountry} (${raw})`
    }

    return raw
}

/**
 * Vercelの x-vercel-ip-city ヘッダー値を安全にデコードし、日本語表記（「〜付近」）へ整形する
 */
export function formatVercelIpCity(rawCity?: string | null): string | null {
    if (!rawCity) return null
    const trimmed = rawCity.trim()
    if (!trimmed) return null

    let decoded = trimmed
    try {
        decoded = decodeURIComponent(trimmed)
    } catch {
        // 不正なパーセントエンコードの場合は生文字列を利用
        decoded = trimmed
    }

    const normalized = decoded
        .toLowerCase()
        .replace(/[\s_-]*(city|ward|ku|shi)$/i, '')
        .replace(/[\s_-]+/g, '')
        .trim()

    if (CITY_NAME_JA_MAP[normalized]) {
        return `${CITY_NAME_JA_MAP[normalized]}付近`
    }

    return `${decoded}付近`
}

/**
 * ページパスやURLに含まれるエリアスラッグからエリア名を推定する
 */
export function inferAreaFromPagePath(pagePathOrUrl?: string | null): string | null {
    if (!pagePathOrUrl) return null
    const raw = pagePathOrUrl.trim()
    if (!raw) return null

    let target = raw
    try {
        if (/^https?:\/\//i.test(raw)) {
            target = new URL(raw).pathname
        }
    } catch {
        target = raw
    }

    const lower = target.toLowerCase()
    // パス境界・ハイフン・アンダースコア・ドットで区切られたスラッグを優先判定
    const tokens = lower.split(/[/?#&_\-=.]+/).filter(Boolean)

    for (const rule of PAGE_PATH_AREA_RULES) {
        if (tokens.includes(rule.slug)) {
            return rule.area
        }
    }

    return null
}

// 日本語テキスト（ページタイトル等）からエリア名を検出するキーワード一覧（具体的な市区を都道府県より先に配置）
const JAPANESE_AREA_KEYWORDS: Array<{ keyword: string; area: string }> = [
    // 東京都23区
    { keyword: '千代田区', area: '千代田区' },
    { keyword: '中央区', area: '中央区' },
    { keyword: '港区', area: '港区' },
    { keyword: '新宿区', area: '新宿区' },
    { keyword: '文京区', area: '文京区' },
    { keyword: '台東区', area: '台東区' },
    { keyword: '墨田区', area: '墨田区' },
    { keyword: '江東区', area: '江東区' },
    { keyword: '品川区', area: '品川区' },
    { keyword: '目黒区', area: '目黒区' },
    { keyword: '大田区', area: '大田区' },
    { keyword: '世田谷区', area: '世田谷区' },
    { keyword: '渋谷区', area: '渋谷区' },
    { keyword: '中野区', area: '中野区' },
    { keyword: '杉並区', area: '杉並区' },
    { keyword: '豊島区', area: '豊島区' },
    { keyword: '北区', area: '北区' },
    { keyword: '荒川区', area: '荒川区' },
    { keyword: '板橋区', area: '板橋区' },
    { keyword: '練馬区', area: '練馬区' },
    { keyword: '足立区', area: '足立区' },
    { keyword: '葛飾区', area: '葛飾区' },
    { keyword: '江戸川区', area: '江戸川区' },
    // 東京都多摩・主要市部
    { keyword: '武蔵野市', area: '武蔵野市' },
    { keyword: '三鷹市', area: '三鷹市' },
    { keyword: '調布市', area: '調布市' },
    { keyword: '府中市', area: '府中市' },
    { keyword: '町田市', area: '町田市' },
    { keyword: '立川市', area: '立川市' },
    { keyword: '八王子市', area: '八王子市' },
    // 神奈川県主要市
    { keyword: '横浜市', area: '横浜市' },
    { keyword: '川崎市', area: '川崎市' },
    { keyword: '藤沢市', area: '藤沢市' },
    { keyword: '鎌倉市', area: '鎌倉市' },
    { keyword: '相模原市', area: '相模原市' },
    // 埼玉県主要市・エリア
    { keyword: 'さいたま市', area: 'さいたま市' },
    { keyword: '川口市', area: '川口市' },
    { keyword: '戸田市', area: '戸田市' },
    { keyword: '所沢市', area: '所沢市' },
    { keyword: '浦和', area: 'さいたま市（浦和）' },
    { keyword: '大宮', area: 'さいたま市（大宮）' },
    // 千葉県主要市
    { keyword: '浦安市', area: '浦安市' },
    { keyword: '市川市', area: '市川市' },
    { keyword: '船橋市', area: '船橋市' },
    { keyword: '松戸市', area: '松戸市' },
    { keyword: '柏市', area: '柏市' },
    { keyword: '千葉市', area: '千葉市' },
    // 大阪府主要市
    { keyword: '大阪市', area: '大阪市' },
    // 都道府県名
    { keyword: '東京都', area: '東京都' },
    { keyword: '神奈川県', area: '神奈川県' },
    { keyword: '埼玉県', area: '埼玉県' },
    { keyword: '千葉県', area: '千葉県' },
    { keyword: '大阪府', area: '大阪府' },
]

/**
 * ページタイトル等の日本語テキストから主要エリア名を推定する
 */
export function inferAreaFromText(text?: string | null): string | null {
    if (!text) return null
    const trimmed = text.trim()
    if (!trimmed) return null

    for (const rule of JAPANESE_AREA_KEYWORDS) {
        if (trimmed.includes(rule.keyword)) {
            return rule.area
        }
    }

    return null
}

/**
 * クリック先URLが許可されたLINE公式ドメイン（lin.ee / line.me / *.line.me）かどうかを検証する
 */
export function isAllowedLineTargetUrl(rawUrl?: string | null): boolean {
    if (!rawUrl || typeof rawUrl !== 'string') return false
    const trimmed = rawUrl.trim()
    if (!trimmed) return false

    try {
        const parsed = new URL(trimmed)
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            return false
        }
        const host = parsed.hostname.toLowerCase()
        return host === 'lin.ee' || host === 'line.me' || host.endsWith('.line.me')
    } catch {
        return false
    }
}

/**
 * Referer URL から安全に pathname を抽出する
 */
export function extractPagePathFromReferer(referer?: string | null): string | null {
    if (!referer) return null
    const trimmed = referer.trim()
    if (!trimmed) return null
    try {
        const parsed = new URL(trimmed)
        return parsed.pathname || '/'
    } catch {
        return null
    }
}

/**
 * 同一ページ・同一ボタン位置・同一種別・同一IP地域で短時間（既定30秒）に連続した重複クリックを1件にまとめる
 */
export function deduplicateClickCandidates(
    clicks: LineClickLog[],
    dedupWindowMs = 30_000
): LineClickLog[] {
    if (clicks.length <= 1) return [...clicks]

    // 新しい順に並べて代表レコード（最新）を採用
    const sorted = [...clicks].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )

    const result: LineClickLog[] = []

    for (const click of sorted) {
        const clickTime = new Date(click.created_at).getTime()
        const key = [
            click.page_path || '',
            click.cta_position || '',
            click.cta_type || '',
            click.ip_region || '',
            click.ip_city || '',
        ].join('|')

        const isDuplicate = result.some((kept) => {
            const keptKey = [
                kept.page_path || '',
                kept.cta_position || '',
                kept.cta_type || '',
                kept.ip_region || '',
                kept.ip_city || '',
            ].join('|')
            if (keptKey !== key) return false
            const keptTime = new Date(kept.created_at).getTime()
            return Math.abs(keptTime - clickTime) <= dedupWindowMs
        })

        if (!isDuplicate) {
            result.push(click)
        }
    }

    return result
}

/**
 * クリック情報から推定エリアとソース種別を組み立てる
 */
function buildEstimatedArea(click: LineClickLog): {
    estimatedArea: string | null
    areaSource: 'page' | 'ip' | 'both' | 'none'
} {
    const pageArea = click.page_area?.trim() || null
    const ipRegionJa = convertVercelRegionToJapanese(click.ip_region, click.ip_country)
    const ipCityJa = formatVercelIpCity(click.ip_city)

    const ipParts: string[] = []
    if (ipRegionJa) ipParts.push(ipRegionJa)
    if (ipCityJa) {
        // 「東京都 東京付近」のような冗長表現を避ける
        const isRedundantTokyo = ipRegionJa === '東京都' && ipCityJa === '東京付近'
        if (!isRedundantTokyo) {
            ipParts.push(ipCityJa)
        }
    }
    const ipArea = ipParts.length > 0 ? ipParts.join(' ') : null

    if (pageArea && ipArea) {
        return {
            estimatedArea: `${pageArea}（ページ由来） / IP推定: ${ipArea}`,
            areaSource: 'both',
        }
    }
    if (pageArea) {
        return {
            estimatedArea: `${pageArea}（ページ由来）`,
            areaSource: 'page',
        }
    }
    if (ipArea) {
        return {
            estimatedArea: `IP推定: ${ipArea}`,
            areaSource: 'ip',
        }
    }
    return {
        estimatedArea: null,
        areaSource: 'none',
    }
}

/**
 * クリック情報からGoogle Chat通知用の流入元サマリー文字列を組み立てる
 */
function buildSourceSummary(
    click: LineClickLog,
    confidence: 'high' | 'ambiguous',
    candidateCount: number
): string {
    const pageLabel = click.page_path || click.page_url || 'ページ不明'
    const typeLabel = click.cta_type ? (CTA_TYPE_LABELS[click.cta_type] || click.cta_type) : null
    const posLabel = click.cta_position ? (CTA_POSITION_LABELS[click.cta_position] || click.cta_position) : null
    const btnLabel = click.button_label?.trim() || null

    const details: string[] = []
    if (posLabel) details.push(posLabel)
    if (typeLabel) details.push(`種別:${typeLabel}`)
    if (btnLabel) details.push(`「${btnLabel}」`)

    let summary = details.length > 0 ? `${pageLabel} / ${details.join('・')}` : pageLabel

    if (confidence === 'ambiguous' && candidateCount > 1) {
        summary += `（※直近で計${candidateCount}件の別クリックあり・推定）`
    }

    return summary
}

/**
 * 候補クリック一覧から時間照合により流入帰属を判定する（純粋関数）
 */
export function resolveAttributionFromCandidates(
    clicks: LineClickLog[],
    nowMs: number,
    windowMinutes = 5
): FollowAttributionResult {
    const windowMs = windowMinutes * 60 * 1000

    const validClicks = clicks.filter((c) => {
        if (!c || c.matched_line_user_id) return false
        const t = new Date(c.created_at).getTime()
        if (Number.isNaN(t)) return false
        const diff = nowMs - t
        return diff >= -60_000 && diff <= windowMs
    })

    if (validClicks.length === 0) {
        return {
            matched: false,
            confidence: 'none',
            click: null,
            candidateCount: 0,
            estimatedArea: null,
            areaSource: 'none',
            sourceSummary: '直接追加・QR・検索等（計測リンク外）',
        }
    }

    const deduped = deduplicateClickCandidates(validClicks)
    const primaryClick = deduped[0]
    const confidence: 'high' | 'ambiguous' = deduped.length === 1 ? 'high' : 'ambiguous'
    const { estimatedArea, areaSource } = buildEstimatedArea(primaryClick)
    const sourceSummary = buildSourceSummary(primaryClick, confidence, deduped.length)

    return {
        matched: true,
        confidence,
        click: primaryClick,
        candidateCount: deduped.length,
        estimatedArea,
        areaSource,
        sourceSummary,
    }
}

/**
 * 友だち追加直後に送信する「1タップ・エリア選択」QuickReply付きメッセージを生成する
 */
export function buildAreaPromptMessage(displayName?: string | null): Record<string, any> {
    const greetingName = displayName?.trim() ? `${displayName.trim()} 様、` : ''
    const text =
        `${greetingName}Swim Partners公式LINEへのご登録ありがとうございます！🏊‍♂️\n\n` +
        `お近くの出張対応プールや空き枠をご案内するため、よろしければご希望のエリアを下から1タップで教えてください👇`

    return {
        type: 'text',
        text,
        quickReply: {
            items: AREA_PROMPT_CHOICES.map((choice) => ({
                type: 'action',
                action: {
                    type: 'postback',
                    label: choice.label,
                    data: `action=select_area&area=${encodeURIComponent(choice.areaValue)}`,
                    displayText: `希望エリア：${choice.label}`,
                },
            })),
        },
    }
}

/**
 * postbackデータからエリア選択回答を安全にパースする
 */
export function parseAreaSelectionPostback(postbackData?: string | null): {
    isAreaSelection: boolean
    area: string | null
} {
    if (!postbackData || typeof postbackData !== 'string') {
        return { isAreaSelection: false, area: null }
    }
    try {
        const params = new URLSearchParams(postbackData)
        if (params.get('action') !== 'select_area') {
            return { isAreaSelection: false, area: null }
        }
        const area = params.get('area')?.trim() || null
        return { isAreaSelection: true, area }
    } catch {
        return { isAreaSelection: false, area: null }
    }
}

/**
 * エリア選択回答の直後に返すお礼＆体験予約案内メッセージを生成する
 */
export function buildAreaSelectedReplyMessage(area: string, trialUrl: string): Record<string, any> {
    return {
        type: 'text',
        text:
            `「${area}」でのご回答ありがとうございます！😊\n\n` +
            `最寄り駅やご希望のプール名・曜日などがお決まりでしたら、このままチャットに送っていただければ事務局でお調べいたします。\n\n` +
            `▼空き状況・体験レッスンのお申し込みはこちら\n` +
            `${trialUrl}`,
    }
}

// ==============================================================================
// 4. DB永続化・フォールバック（app_configs: line_click_logs_v1）
// ==============================================================================

async function loadFallbackClickLogs(supabase: any): Promise<LineClickLog[]> {
    try {
        const { data } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', FALLBACK_CLICK_LOGS_KEY)
            .maybeSingle()
        if (!data?.value) return []
        const parsed = JSON.parse(data.value)
        return Array.isArray(parsed) ? parsed : []
    } catch {
        return []
    }
}

async function saveFallbackClickLogs(supabase: any, logs: LineClickLog[]): Promise<void> {
    try {
        const trimmed = logs.slice(0, FALLBACK_MAX_LOGS)
        await supabase.from('app_configs').upsert({
            key: FALLBACK_CLICK_LOGS_KEY,
            value: JSON.stringify(trimmed),
            description: '/go/line 友だち追加ボタンクリックログ（フォールバック）',
            updated_at: new Date().toISOString(),
        })
    } catch (err) {
        console.error('[LineFollowAttribution] Failed to save fallback click logs:', err)
    }
}

/**
 * /go/line のクリックログを DB（line_click_logs）へ保存する
 * テーブル未作成やエラー時は app_configs フォールバックへ保存し、決して例外を投げない
 */
export async function recordLineClickLog(input: RecordLineClickLogInput): Promise<LineClickLog | null> {
    const clickLog: LineClickLog = {
        id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
        cta_type: input.ctaType || null,
        cta_position: input.ctaPosition || null,
        page_path: input.pagePath || null,
        page_url: input.pageUrl || null,
        button_label: input.buttonLabel || null,
        page_area: input.pageArea || null,
        ip_country: input.ipCountry || null,
        ip_region: input.ipRegion || null,
        ip_city: input.ipCity || null,
        utm_source: input.utmSource || null,
        utm_medium: input.utmMedium || null,
        utm_campaign: input.utmCampaign || null,
        user_agent: input.userAgent || null,
        matched_line_user_id: null,
        matched_at: null,
        metadata: input.metadata || {},
    }

    try {
        const { createAdminClient } = await import('@/lib/supabase/admin')
        const supabase = createAdminClient()

        const { error } = await supabase
            .from('line_click_logs')
            .insert(clickLog)

        if (error) {
            console.warn('[LineFollowAttribution] line_click_logs insert failed, using app_configs fallback:', error.message)
            const logs = await loadFallbackClickLogs(supabase)
            logs.unshift(clickLog)
            await saveFallbackClickLogs(supabase, logs)
        }
        return clickLog
    } catch (err) {
        console.error('[LineFollowAttribution] Unexpected error recording click log:', err)
        return null
    }
}

/**
 * follow イベント発生時に直近の未マッチクリックと時間照合し、マッチした1件を消費済みとして記録する
 */
export async function matchRecentLineClickForFollow(
    lineUserId: string,
    windowMinutes = 5
): Promise<FollowAttributionResult> {
    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString()
    const sinceIso = new Date(nowMs - windowMinutes * 60 * 1000).toISOString()

    try {
        const { createAdminClient } = await import('@/lib/supabase/admin')
        const supabase = createAdminClient()

        let candidates: LineClickLog[] = []
        let usingFallback = false

        const { data, error } = await supabase
            .from('line_click_logs')
            .select('*')
            .is('matched_line_user_id', null)
            .gte('created_at', sinceIso)
            .order('created_at', { ascending: false })
            .limit(20)

        if (error || !data) {
            usingFallback = true
            candidates = await loadFallbackClickLogs(supabase)
        } else {
            candidates = data as LineClickLog[]
        }

        const result = resolveAttributionFromCandidates(candidates, nowMs, windowMinutes)

        if (result.matched && result.click) {
            if (!usingFallback) {
                const { error: updateError } = await supabase
                    .from('line_click_logs')
                    .update({
                        matched_line_user_id: lineUserId,
                        matched_at: nowIso,
                    })
                    .eq('id', result.click.id)

                if (updateError) {
                    console.warn('[LineFollowAttribution] Failed to mark click as matched:', updateError.message)
                }
            } else {
                const logs = await loadFallbackClickLogs(supabase)
                const idx = logs.findIndex((l) => l.id === result.click!.id)
                if (idx >= 0) {
                    logs[idx] = {
                        ...logs[idx],
                        matched_line_user_id: lineUserId,
                        matched_at: nowIso,
                    }
                    await saveFallbackClickLogs(supabase, logs)
                }
            }
        }

        return result
    } catch (err) {
        console.error('[LineFollowAttribution] Unexpected error matching click for follow:', err)
        return resolveAttributionFromCandidates([], nowMs, windowMinutes)
    }
}
