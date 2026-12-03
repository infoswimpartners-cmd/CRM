/**
 * 申込情報（リード）の車移動・広域移動可否の自動検知および候補場所解析ヘルパー
 */

export interface FlexibleLocationDetection {
    /** 広域移動・車移動・場所相談可に該当するか */
    isFlexible: boolean
    /** 車・駐車場等の記載があるか */
    isCarAvailable: boolean
    /** 検知にヒットしたキーワード一覧 */
    matchedKeywords: string[]
    /** 画面表示用のラベル（非該当時は null） */
    badgeLabel: string | null
}

/** 実施設ではないプレースホルダ文字列 */
const PLACEHOLDER_LOCATIONS = [
    '近隣施設（生徒様と相談の上決定）',
    '近隣公営プール（相談可能）',
    '未設定',
    '相談の上決定',
    '相談可能',
    '未定',
]

/**
 * 候補文字列が実際の施設名ではなくプレースホルダ（未確定表現）かを判定する
 */
export function isPlaceholderLocation(loc: string): boolean {
    const trimmed = (loc || '').trim()
    if (!trimmed) return true
    if (PLACEHOLDER_LOCATIONS.includes(trimmed)) return true
    return trimmed.includes('相談の上決定') || trimmed.includes('相談可能')
}

/**
 * カンマ区切り等の lesson_location 文字列から候補施設名の配列を取り出す
 */
export function parseCandidateLocations(lessonLocation: string | null | undefined): string[] {
    if (!lessonLocation) return []
    return lessonLocation
        .split(/[,、]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0)
}

/**
 * リードのエリア・備考等から「車移動可能・広域移動可能・場所相談可」を自動検知する
 */
export function detectFlexibleLocationLead(lead: {
    area?: string | null
    lesson_location?: string | null
    notes?: string | null
    available_times?: string | null
    skill_level?: string | null
    concern?: string | null
}): FlexibleLocationDetection {
    const rawText = [
        lead.area,
        lead.lesson_location,
        lead.notes,
        lead.available_times,
        lead.skill_level,
        lead.concern,
    ]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .join(' ')

    // 誤検知防止のため、否定表現・別用途語（「車椅子」「電車」「自転車」「駐車場なし」等）を除去
    const sanitizedText = rawText
        .replace(/駐車場(が)?(なし|ない|無|不可)/g, ' ')
        .replace(/車(は|が)?(なし|ない|無|持って?いない|不可)/g, ' ')
        .replace(/(電車|自転車|車椅子|車いす|ベビーカー)/g, ' ')

    const matchedKeywords: string[] = []

    const carPattern = /(マイカー|自家用車|自動車|駐車場|パーキング|車)/g
    const carMatches = sanitizedText.match(carPattern)
    const isCarAvailable = !!(carMatches && carMatches.length > 0)
    if (carMatches) {
        for (const m of carMatches) {
            if (!matchedKeywords.includes(m)) matchedKeywords.push(m)
        }
    }

    const broadMobilityPattern =
        /((ある程度|多少|少し|広め|広範囲).{0,6}(動け|移動|行け|通え)|移動(でき|可能|OK|ok|可)|どこでも|遠方.{0,4}(可|OK|ok|大丈夫)|相談(の上|可能|して決め))/g
    const broadMatches = sanitizedText.match(broadMobilityPattern)
    const hasBroadKeyword = !!(broadMatches && broadMatches.length > 0)
    if (broadMatches) {
        for (const m of broadMatches) {
            if (!matchedKeywords.includes(m)) matchedKeywords.push(m)
        }
    }

    // 予定場所が空またはプレースホルダのみの場合も場所相談可とみなす
    const candidates = parseCandidateLocations(lead.lesson_location).filter(
        (loc) => !isPlaceholderLocation(loc)
    )
    const hasNoConcreteCandidate = candidates.length === 0

    const isBroadMobility = hasBroadKeyword || hasNoConcreteCandidate
    const isFlexible = isCarAvailable || isBroadMobility

    let badgeLabel: string | null = null
    if (isCarAvailable) {
        badgeLabel = '車移動OK・場所提案可'
    } else if (isFlexible) {
        badgeLabel = '広域移動・場所提案可'
    }

    return {
        isFlexible,
        isCarAvailable,
        matchedKeywords,
        badgeLabel,
    }
}

/**
 * 案件通知（Google Chat 等）の末尾に付与する場所提案案内の注記を返す
 */
export function formatFlexibleLocationChatNotice(lead: Parameters<typeof detectFlexibleLocationLead>[0]): string {
    const { isFlexible, isCarAvailable } = detectFlexibleLocationLead(lead)
    if (!isFlexible) return ''
    if (isCarAvailable) {
        return '\n\n🚗 *【車移動可能・場所提案OK】* お客様は車等で移動可能なため、案件紹介ページのアサイン画面から対応可能なプールを提案・指定してアサインできます。'
    }
    return '\n\n📍 *【場所相談可・提案OK】* 案件紹介ページのアサイン画面から対応可能なプールを提案・指定してアサインできます。'
}
