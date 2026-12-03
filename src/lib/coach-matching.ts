import { createAdminClient } from '@/lib/supabase/admin'
import { getCoachGoogleChatWebhookUrl } from '@/lib/coach-notifications'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import { autoDetectLocationForLead } from '@/lib/location-matcher'
import { formatFlexibleLocationChatNotice } from '@/lib/lead-location-proposal'

export interface MatchCandidate {
    coachId: string
    coachName: string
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

// 年齢を計算するヘルパー関数
function calculateAge(birthDateString: string | null | undefined): number | null {
    if (!birthDateString) return null
    const birthDate = new Date(birthDateString)
    if (isNaN(birthDate.getTime())) return null
    const today = new Date()
    let age = today.getFullYear() - birthDate.getFullYear()
    const m = today.getMonth() - birthDate.getMonth()
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
        age--
    }
    return age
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

/**
 * 文字列の類似・部分一致判定用ヘルパー（駅名の「駅」除去や空白正規化）
 */
function cleanLocationKeyword(str: string): string {
    return str
        .replace(/駅$/g, '')
        .replace(/エリア$/g, '')
        .replace(/周辺$/g, '')
        .replace(/[\s　]+/g, '')
        .toLowerCase()
}

/**
 * テキスト群を区切り文字で分割し、案件テキストまたはエリア名と一致するトークンを抽出する
 */
function findMatchingAreaTokens(
    rawAreas: string[],
    combinedLeadText: string,
    leadAreaRaw: string
): string[] {
    const matched: string[] = []
    const cleanLeadArea = cleanLocationKeyword(leadAreaRaw)

    for (const areaStr of rawAreas) {
        const tokens = areaStr
            .split(/[,、\/／\s　\n]+/)
            .map((s) => s.trim())
            .filter(Boolean)

        for (const token of tokens) {
            const cleanToken = cleanLocationKeyword(token)
            if (
                cleanToken.length >= 2 &&
                (combinedLeadText.includes(cleanToken) ||
                    (cleanLeadArea.length >= 2 && cleanToken.includes(cleanLeadArea)))
            ) {
                if (!matched.includes(token)) {
                    matched.push(token)
                }
            }
        }
    }

    return matched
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
        .select('id, full_name, base_area, role')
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

    // 案件側の検索対象キーワードを統合
    const leadAreaRaw = (lead.area || '').trim()
    const leadLocationRaw = (lead.lesson_location || '').trim()
    const leadNotesRaw = (lead.notes || '').trim()
    const combinedLeadText = `${leadAreaRaw} ${leadLocationRaw} ${leadNotesRaw}`.toLowerCase()

    // 案件の希望曜日セットを抽出
    const targetDays = Array.from(new Set([
        ...extractDaysFromDateStr(lead.datetime1),
        ...extractDaysFromDateStr(lead.datetime2),
        ...extractDaysFromDateStr(lead.datetime3),
        ...extractDaysFromDateStr(lead.available_times),
    ]))

    // 各コーチの個別 Webhook URL を解決しながらマッチングスコアを計算
    const candidates: MatchCandidate[] = []
    const allValidCoachesWithWebhook: MatchCandidate[] = []

    for (const coach of coaches) {
        // コーチ専用の Google Chat Webhook を解決
        const { webhookUrl, coachName } = await getCoachGoogleChatWebhookUrl(supabaseAdmin, coach.id, coach.full_name)
        if (!webhookUrl) {
            // Webhook未設定のコーチは送信先がないためスキップ
            continue
        }

        const candidateBase: MatchCandidate = {
            coachId: coach.id,
            coachName: coachName || coach.full_name || 'コーチ',
            webhookUrl,
            score: 0,
            matchedReasons: [],
            matchedStations: [],
            matchedFacilities: [],
            matchedDays: [],
        }

        allValidCoachesWithWebhook.push(candidateBase)

        // コーチの最寄駅・プール・カスタム場所設定
        const locConfig = locationConfigMap.get(coach.id)
        const coachStations = locConfig?.stations || []
        const coachFacilityNames = (locConfig?.facilityIds || []).map(id => facilityMap.get(id) || '').filter(Boolean)
        const coachCustomLocations = locConfig?.customLocations || []

        // コーチの過去レッスン実績場所
        const pastLessonLocations = ((allLessons || []) as Array<{ coach_id: string; location: string | null }>)
            .filter((l: { coach_id: string; location: string | null }) => l.coach_id === coach.id && l.location && l.location.trim() && l.location !== 'キャンセル')
            .map((l: { coach_id: string; location: string | null }) => l.location!.trim())

        // コーチの登録稼働枠
        const coachAvails = ((allAvailabilities || []) as Array<{ coach_id: string; day_of_week: string; time_of_day: string; area: string }>)
            .filter((a: { coach_id: string }) => a.coach_id === coach.id)

        let isAreaMatched = false

        // --- A. エリア/最寄駅/プール マッチング ---
        // 1. 最寄駅との照合
        for (const st of coachStations) {
            const cleanSt = cleanLocationKeyword(st)
            if (cleanSt.length >= 2 && combinedLeadText.includes(cleanSt)) {
                if (!candidateBase.matchedStations.includes(st)) {
                    candidateBase.matchedStations.push(st)
                }
                isAreaMatched = true
            }
        }

        // 2. 登録プールとの照合
        for (const facName of [...coachFacilityNames, ...coachCustomLocations]) {
            const cleanFac = cleanLocationKeyword(facName)
            if (cleanFac.length >= 3 && (combinedLeadText.includes(cleanFac) || cleanFac.includes(cleanLocationKeyword(leadAreaRaw)))) {
                if (!candidateBase.matchedFacilities.includes(facName)) {
                    candidateBase.matchedFacilities.push(facName)
                }
                isAreaMatched = true
            }
        }

        // 3. 過去レッスン実績場所との照合（ユーザー要望: 実績がある場所の紐付け）
        for (const pastLoc of pastLessonLocations) {
            const cleanPast = cleanLocationKeyword(pastLoc)
            if (cleanPast.length >= 3 && (combinedLeadText.includes(cleanPast) || (leadAreaRaw && cleanPast.includes(cleanLocationKeyword(leadAreaRaw))))) {
                const label = `${pastLoc}(実績)`
                if (!candidateBase.matchedFacilities.includes(pastLoc) && !candidateBase.matchedFacilities.includes(label)) {
                    candidateBase.matchedFacilities.push(label)
                }
                isAreaMatched = true
            }
        }

        // 4. base_area との照合（区切り文字で分割し双方向で照合）
        const matchedBaseAreas = coach.base_area
            ? findMatchingAreaTokens([coach.base_area], combinedLeadText, leadAreaRaw)
            : []
        if (matchedBaseAreas.length > 0) {
            isAreaMatched = true
        }

        // 5. 稼働枠のエリア（coach_availabilities.area）との照合
        const availAreas = Array.from(new Set(
            coachAvails.map((a: { area?: string }) => (a.area || '').trim()).filter(Boolean)
        ))
        const matchedAvailAreas = availAreas.length > 0
            ? findMatchingAreaTokens(availAreas, combinedLeadText, leadAreaRaw)
            : []
        if (matchedAvailAreas.length > 0) {
            isAreaMatched = true
        }

        // --- B. 曜日・日程 マッチング ---
        if (targetDays.length > 0 && coachAvails.length > 0) {
            for (const day of targetDays) {
                const hasDay = coachAvails.some(a => a.day_of_week === day)
                if (hasDay) {
                    candidateBase.matchedDays.push(day)
                }
            }
        }

        // スコアリング
        let score = 0
        if (candidateBase.matchedStations.length > 0) {
            score += 40
            candidateBase.matchedReasons.push(`最寄駅一致 (${candidateBase.matchedStations.join('、')})`)
        }
        if (candidateBase.matchedFacilities.length > 0) {
            score += 40
            candidateBase.matchedReasons.push(`プール・実績一致 (${candidateBase.matchedFacilities.join('、')})`)
        }
        if (matchedAvailAreas.length > 0) {
            score += 35
            candidateBase.matchedReasons.push(`稼働枠エリア一致 (${matchedAvailAreas.join('、')})`)
        }
        if (matchedBaseAreas.length > 0) {
            score += 30
            candidateBase.matchedReasons.push(`基本エリア一致 (${matchedBaseAreas.join('、')})`)
        }
        if (candidateBase.matchedDays.length > 0) {
            score += 20
            candidateBase.matchedReasons.push(`希望曜日一致 (${candidateBase.matchedDays.join('、')})`)
        }

        candidateBase.score = score

        // 稼働可能エリアまたは過去レッスン実績に合致したコーチのみを候補に選定（該当しないコーチは除外）
        if (isAreaMatched) {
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
            allActiveCoachesCount: allValidCoachesWithWebhook.length,
            mode: 'matched',
            reason: `稼働可能エリア・過去レッスン実績に合致するコーチが ${candidates.length} 名見つかりました。`,
        }
    } else {
        return {
            leadId: lead.id,
            selectedCoaches: [],
            allActiveCoachesCount: allValidCoachesWithWebhook.length,
            mode: 'no_match',
            reason: '稼働可能エリアおよび過去のレッスン実績に合致するコーチが見つかりませんでした。',
        }
    }
}

/**
 * 新規案件を適格コーチの個別 Google Chat スペースへ自動送信する
 */
export async function dispatchNewLeadToMatchingCoaches(
    leadId: string,
    options?: { siteUrl?: string }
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

        // 2. マッチング実行
        const matchResult = await selectMatchingCoachesForLead(lead, supabaseAdmin)
        const targetCoaches = matchResult.selectedCoaches

        if (targetCoaches.length === 0) {
            console.warn(`[Dispatch Lead] No matching coaches with webhooks found for lead: ${leadId}`)
            return {
                success: true,
                sentCount: 0,
                mode: matchResult.mode,
                recipientCoaches: [],
                reason: matchResult.reason || '稼働可能エリア・過去実績に合致するコーチがいませんでした',
            }
        }

        const siteUrl = options?.siteUrl || process.env.NEXT_PUBLIC_SITE_URL || 'https://crm.swim-partners.com'
        const assignUrl = `${siteUrl}/coach/leads`

        // 2.5. レッスン予定場所の自動選定（未設定の場合、顧客エリアから自動検出）
        let candidateLocation = lead.lesson_location?.trim() || ''
        if (!candidateLocation) {
            candidateLocation = await autoDetectLocationForLead(supabaseAdmin, lead.area)
            // 自動選定した候補プールをリード情報に保存
            try {
                await supabaseAdmin
                    .from('leads')
                    .update({ lesson_location: candidateLocation })
                    .eq('id', lead.id)
            } catch (updateLocErr) {
                console.error('[Dispatch Lead] Failed to update auto detected location to lead:', updateLocErr)
            }
        }

        // 3. app_configs から「案件通知テンプレート（lead_notification_template）」を取得
        const { data: templateConfig } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', 'lead_notification_template')
            .maybeSingle()

        const defaultTemplate = `📢 *【新規レッスン案件のお知らせ】*
コーチの皆様、新規のレッスン案件が登録されました。
担当をご希望の方は、案件紹介ページよりアサインを行ってください。

*■ 案件詳細*
名前： {{name}}　様
性別： {{gender}}
年齢： {{age}}
レベル・目標： {{skill_level}}
希望エリア/最寄駅： {{area}}
予定プール（候補）： {{location}}
希望頻度： {{frequency}}
可能な曜日・時間帯： {{available_times}}
その他： {{notes}}

希望日時：
① {{datetime1}}
② {{datetime2}}
③ {{datetime3}}
{{second_student_info}}

※予定プールは生徒様の希望エリアから算出した推奨候補です。当日の実施場所はアサイン後に生徒様とご相談・変更可能です。

▼ 案件確認・アサインはこちら
{{assign_url}}`

        const baseTemplate = templateConfig?.value?.trim() || defaultTemplate

        const age = calculateAge(lead.birth_date)
        const ageStr = age !== null ? `${age}歳` : '未設定'

        let secondStudentInfo = ''
        if (lead.second_student_name) {
            const secondAge = calculateAge(lead.second_student_birth_date)
            const secondAgeStr = secondAge !== null ? `${secondAge}歳` : '未設定'
            secondStudentInfo = `\n\n【2人目の情報】\n名前： ${lead.second_student_name}\n性別： ${lead.second_student_gender || '未設定'}\n年齢： ${secondAgeStr}`
        }

        // 4. 各コーチ個別スペースへの送信メッセージ作成と送信
        const modeBadge = '🎯 *【新規案件・あなたへの優先ご案内】*'
        const reasonNote = '※ご登録の稼働可能エリア（最寄駅・プール・稼働枠）や過去のレッスン実績に基づき、対応可能なコーチとしてご案内しております。'

        const recipientNames: string[] = []
        let sentCount = 0

        for (const candidate of targetCoaches) {
            const personalReasons = candidate.matchedReasons.length > 0
                ? `\n・マッチ項目: ${candidate.matchedReasons.join(' / ')}`
                : ''

            // コーチ個別宛ての優先案内ヘッダー
            const personalizedHeader = [
                modeBadge,
                `${candidate.coachName} コーチ`,
                '',
                '新しい体験レッスンのお申し込みが入りました。',
                reasonNote,
                personalReasons,
                '',
                '────────────────',
            ].filter(Boolean).join('\n')

            // 案件通知テンプレートの変数置換
            const renderedTemplate = baseTemplate
                .replace(/\{\{coach_name\}\}/g, candidate.coachName)
                .replace(/\{\{area\}\}/g, lead.area || '未設定')
                .replace(/\{\{location\}\}/g, candidateLocation || lead.area || '近隣公営プール（相談可能）')
                .replace(/\{\{datetime1\}\}/g, lead.datetime1 || '未指定')
                .replace(/\{\{datetime2\}\}/g, lead.datetime2 || '未指定')
                .replace(/\{\{datetime3\}\}/g, lead.datetime3 || '未指定')
                .replace(/\{\{skill_level\}\}/g, lead.skill_level || lead.concern || '未設定')
                .replace(/\{\{frequency\}\}/g, lead.frequency || '未設定')
                .replace(/\{\{notes\}\}/g, lead.notes || 'なし')
                .replace(/\{\{assign_url\}\}/g, assignUrl)
                .replace(/\{\{name\}\}/g, lead.name || '未設定')
                .replace(/\{\{gender\}\}/g, lead.gender || '未設定')
                .replace(/\{\{age\}\}/g, ageStr)
                .replace(/\{\{second_student_info\}\}/g, secondStudentInfo)
                .replace(/\{\{available_times\}\}/g, lead.available_times || '未設定')

            // テンプレート自体に {{coach_name}} が書かれていない場合は、個別スペース宛てのヘッダーを上部に結合
            const flexibleNotice = formatFlexibleLocationChatNotice(lead)
            const message =
                (baseTemplate.includes('{{coach_name}}')
                    ? renderedTemplate
                    : `${personalizedHeader}\n\n${renderedTemplate}`) + flexibleNotice

            try {
                const sent = await sendGoogleChatMessage(candidate.webhookUrl, message)
                if (sent) {
                    sentCount++
                    recipientNames.push(candidate.coachName)
                    console.log(`[Dispatch Lead] Sent to coach individual space: ${candidate.coachName} (${candidate.coachId})`)
                } else {
                    console.warn(`[Dispatch Lead] Failed to send to coach space: ${candidate.coachName}`)
                }
            } catch (postErr) {
                console.error(`[Dispatch Lead] Error posting to webhook for coach ${candidate.coachName}:`, postErr)
            }
        }

        console.log(`[Dispatch Lead] Complete! Mode: ${matchResult.mode}, Sent: ${sentCount}/${targetCoaches.length} coaches.`)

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
