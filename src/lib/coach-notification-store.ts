import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { OFFICIAL_BOT_BASIC_ID } from '@/lib/line-channel-store'

export type CoachNotificationType =
    | 'lead_recruiting'
    | 'assignment_confirmed'
    | 'assignment_cancelled'
    | 'assignment_reassigned_away'
    | 'proposal_hold_released'
    | 'student_coach_assigned'
    | 'student_coach_unassigned'

export type NotificationChannelDeliveryStatus = 'sent' | 'skipped' | 'failed'

export interface CoachNotificationChannels {
    gchat: NotificationChannelDeliveryStatus
    email: NotificationChannelDeliveryStatus
    line: NotificationChannelDeliveryStatus
}

export interface CoachNotificationRecord {
    id: string
    coachId: string
    leadId?: string | null
    studentId?: string | null
    scheduleId?: string | null
    type: CoachNotificationType
    title: string
    summary: string
    details: Record<string, any>
    channels: CoachNotificationChannels
    quickUrl?: string | null
    readAt?: string | null
    createdAt: string
}

export interface LeadCoachNotificationSummaryItem {
    id: string
    type: CoachNotificationType
    coachId: string
    coachName?: string | null
    createdAt: string
    readAt?: string | null
    channels: CoachNotificationChannels
}

const MAX_NOTIFICATIONS_PER_COACH = 50
const MAX_SUMMARIES_PER_LEAD = 50
const LINE_LINK_CODE_TTL_MS = 30 * 60 * 1000 // 30分有効
const LINK_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function coachNotificationsKey(coachId: string): string {
    return `coach_notifications:${coachId.trim()}`
}

function leadNotificationsKey(leadId: string): string {
    return `lead_coach_notifications:${leadId.trim()}`
}

function coachPersonalLineKey(coachId: string): string {
    return `coach_personal_line:${coachId.trim()}`
}

function coachLineLinkCodeKey(code: string): string {
    return `coach_line_link_code:${code.trim().toUpperCase()}`
}

function scheduleCalendarEventsKey(scheduleId: string): string {
    return `schedule_calendar_events:${scheduleId.trim()}`
}

function normalizeLinkCodeInput(raw: string): string {
    return (raw || '')
        .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
        .replace(/[\s　「」『』【】()（）"'`]+/g, '')
        .trim()
        .toUpperCase()
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
    if (!raw || typeof raw !== 'string') return fallback
    try {
        const parsed = JSON.parse(raw)
        return (parsed ?? fallback) as T
    } catch {
        return fallback
    }
}

function normalizeChannels(raw: any): CoachNotificationChannels {
    const norm = (v: any): NotificationChannelDeliveryStatus =>
        v === 'sent' || v === 'failed' || v === 'skipped' ? v : 'skipped'
    return {
        gchat: norm(raw?.gchat),
        email: norm(raw?.email),
        line: norm(raw?.line),
    }
}

function mapSqlRowToNotificationRecord(row: any): CoachNotificationRecord | null {
    if (!row?.id || !row?.coach_id) return null
    return {
        id: String(row.id),
        coachId: String(row.coach_id),
        leadId: row.lead_id ? String(row.lead_id) : null,
        studentId: row.student_id ? String(row.student_id) : null,
        scheduleId: row.schedule_id ? String(row.schedule_id) : null,
        type: row.notification_type as CoachNotificationType,
        title: String(row.title || ''),
        summary: String(row.summary || ''),
        details: row.details && typeof row.details === 'object' ? row.details : {},
        channels: normalizeChannels(row.channels),
        quickUrl: typeof row.quick_url === 'string' ? row.quick_url : null,
        readAt: typeof row.read_at === 'string' ? row.read_at : null,
        createdAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    }
}

async function readCoachNotificationsFromAppConfig(
    supabaseAdmin: ReturnType<typeof createAdminClient>,
    coachId: string
): Promise<CoachNotificationRecord[]> {
    const { data } = await supabaseAdmin
        .from('app_configs')
        .select('value')
        .eq('key', coachNotificationsKey(coachId))
        .maybeSingle()

    const list = safeParseJson<CoachNotificationRecord[]>(data?.value, [])
    return Array.isArray(list) ? list : []
}

async function writeCoachNotificationsToAppConfig(
    supabaseAdmin: ReturnType<typeof createAdminClient>,
    coachId: string,
    records: CoachNotificationRecord[]
): Promise<void> {
    const trimmed = records
        .slice()
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, MAX_NOTIFICATIONS_PER_COACH)

    await supabaseAdmin.from('app_configs').upsert(
        {
            key: coachNotificationsKey(coachId),
            value: JSON.stringify(trimmed),
            description: `コーチ通知履歴 (${coachId})`,
            updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
    )
}

async function readLeadSummariesFromAppConfig(
    supabaseAdmin: ReturnType<typeof createAdminClient>,
    leadId: string
): Promise<LeadCoachNotificationSummaryItem[]> {
    const { data } = await supabaseAdmin
        .from('app_configs')
        .select('value')
        .eq('key', leadNotificationsKey(leadId))
        .maybeSingle()

    const list = safeParseJson<LeadCoachNotificationSummaryItem[]>(data?.value, [])
    return Array.isArray(list) ? list : []
}

async function writeLeadSummariesToAppConfig(
    supabaseAdmin: ReturnType<typeof createAdminClient>,
    leadId: string,
    summaries: LeadCoachNotificationSummaryItem[]
): Promise<void> {
    const trimmed = summaries
        .slice()
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, MAX_SUMMARIES_PER_LEAD)

    await supabaseAdmin.from('app_configs').upsert(
        {
            key: leadNotificationsKey(leadId),
            value: JSON.stringify(trimmed),
            description: `案件別コーチ通知サマリー (${leadId})`,
            updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
    )
}

/**
 * コーチ向け通知履歴を保存し、案件別通知サマリーおよび（マイグレーション適用済みの場合は）coach_notification_logs へデュアルライトする
 */
export async function recordCoachNotification(
    record: Omit<CoachNotificationRecord, 'id' | 'createdAt'> & {
        id?: string
        createdAt?: string
    }
): Promise<CoachNotificationRecord> {
    const supabaseAdmin = createAdminClient()
    const nowIso = record.createdAt || new Date().toISOString()
    const id = record.id || crypto.randomUUID()

    const normalized: CoachNotificationRecord = {
        id,
        coachId: record.coachId,
        leadId: record.leadId || null,
        studentId: record.studentId || null,
        scheduleId: record.scheduleId || null,
        type: record.type,
        title: record.title,
        summary: record.summary,
        details: record.details || {},
        channels: normalizeChannels(record.channels),
        quickUrl: record.quickUrl || null,
        readAt: record.readAt || null,
        createdAt: nowIso,
    }

    // 1. app_configs: コーチ別通知履歴を更新（最新50件保持）
    try {
        const existing = await readCoachNotificationsFromAppConfig(supabaseAdmin, normalized.coachId)
        const deduped = [normalized, ...existing.filter((item) => item.id !== normalized.id)]
        await writeCoachNotificationsToAppConfig(supabaseAdmin, normalized.coachId, deduped)
    } catch (err) {
        console.warn('[CoachNotificationStore] Failed to write coach_notifications app_config:', err)
    }

    // 2. app_configs: 案件別通知サマリーを更新（最新50件保持）
    if (normalized.leadId) {
        try {
            let coachName: string | null =
                typeof normalized.details?.coachName === 'string' && normalized.details.coachName.trim()
                    ? normalized.details.coachName.trim()
                    : null

            if (!coachName) {
                const { data: coachProfile } = await supabaseAdmin
                    .from('profiles')
                    .select('full_name')
                    .eq('id', normalized.coachId)
                    .maybeSingle()
                coachName = coachProfile?.full_name || null
            }

            const summaryItem: LeadCoachNotificationSummaryItem = {
                id: normalized.id,
                type: normalized.type,
                coachId: normalized.coachId,
                coachName,
                createdAt: normalized.createdAt,
                readAt: normalized.readAt || null,
                channels: normalized.channels,
            }
            const existingLeadList = await readLeadSummariesFromAppConfig(
                supabaseAdmin,
                normalized.leadId
            )
            const dedupedLeadList = [
                summaryItem,
                ...existingLeadList.filter((item) => item.id !== normalized.id),
            ]
            await writeLeadSummariesToAppConfig(supabaseAdmin, normalized.leadId, dedupedLeadList)
        } catch (err) {
            console.warn('[CoachNotificationStore] Failed to write lead_coach_notifications app_config:', err)
        }
    }

    // 3. SQLテーブル coach_notification_logs へのベストエフォート・デュアルライト（未マイグレーション環境でもエラーにしない）
    try {
        await supabaseAdmin.from('coach_notification_logs').upsert(
            {
                id: normalized.id,
                coach_id: normalized.coachId,
                lead_id: normalized.leadId,
                student_id: normalized.studentId,
                schedule_id: normalized.scheduleId,
                notification_type: normalized.type,
                title: normalized.title,
                summary: normalized.summary,
                details: normalized.details,
                channels: normalized.channels,
                quick_url: normalized.quickUrl,
                read_at: normalized.readAt,
                created_at: normalized.createdAt,
            },
            { onConflict: 'id' }
        )
    } catch {
        // テーブル未作成環境では app_configs を正として継続
    }

    return normalized
}

/**
 * 指定コーチの通知履歴一覧を新しい順に取得する（デフォルト最大50件）
 */
export async function listCoachNotifications(
    coachId: string,
    limit: number = MAX_NOTIFICATIONS_PER_COACH
): Promise<CoachNotificationRecord[]> {
    if (!coachId?.trim()) return []
    const safeLimit = Math.min(Math.max(1, limit), 100)
    const supabaseAdmin = createAdminClient()

    const mergedById = new Map<string, CoachNotificationRecord>()

    try {
        const fromConfig = await readCoachNotificationsFromAppConfig(supabaseAdmin, coachId)
        for (const item of fromConfig) {
            if (item?.id) {
                mergedById.set(item.id, {
                    ...item,
                    channels: normalizeChannels(item.channels),
                })
            }
        }
    } catch (err) {
        console.warn('[CoachNotificationStore] listCoachNotifications app_configs warning:', err)
    }

    try {
        const { data: sqlRows, error } = await supabaseAdmin
            .from('coach_notification_logs')
            .select('*')
            .eq('coach_id', coachId)
            .order('created_at', { ascending: false })
            .limit(safeLimit)

        if (!error && Array.isArray(sqlRows)) {
            for (const row of sqlRows) {
                const mapped = mapSqlRowToNotificationRecord(row)
                if (!mapped) continue
                const existing = mergedById.get(mapped.id)
                if (!existing) {
                    mergedById.set(mapped.id, mapped)
                } else if (!existing.readAt && mapped.readAt) {
                    mergedById.set(mapped.id, { ...existing, readAt: mapped.readAt })
                }
            }
        }
    } catch {
        // SQLテーブル未適用環境では無視
    }

    return Array.from(mergedById.values())
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, safeLimit)
}

/**
 * 複数案件IDに対するコーチ通知送信・既読サマリーを一括取得する（管理画面バッジ表示用）
 */
export async function getLeadNotificationSummaries(
    leadIds: string[]
): Promise<Record<string, LeadCoachNotificationSummaryItem[]>> {
    const uniqueLeadIds = Array.from(
        new Set((leadIds || []).map((id) => (id || '').trim()).filter(Boolean))
    )
    const result: Record<string, LeadCoachNotificationSummaryItem[]> = {}
    if (uniqueLeadIds.length === 0) return result

    for (const lid of uniqueLeadIds) {
        result[lid] = []
    }

    const supabaseAdmin = createAdminClient()
    const keys = uniqueLeadIds.map((lid) => leadNotificationsKey(lid))

    try {
        const { data } = await supabaseAdmin
            .from('app_configs')
            .select('key, value')
            .in('key', keys)

        for (const row of data || []) {
            const leadId = String(row.key || '').replace(/^lead_coach_notifications:/, '')
            if (!leadId) continue
            const parsed = safeParseJson<LeadCoachNotificationSummaryItem[]>(row.value, [])
            if (Array.isArray(parsed)) {
                result[leadId] = parsed.map((item) => ({
                    ...item,
                    channels: normalizeChannels(item.channels),
                }))
            }
        }
    } catch (err) {
        console.warn('[CoachNotificationStore] getLeadNotificationSummaries app_configs warning:', err)
    }

    // SQLテーブルからも補完（存在する環境のみ）
    try {
        const { data: sqlRows, error } = await supabaseAdmin
            .from('coach_notification_logs')
            .select('id, lead_id, coach_id, notification_type, details, channels, read_at, created_at')
            .in('lead_id', uniqueLeadIds)
            .order('created_at', { ascending: false })

        if (!error && Array.isArray(sqlRows)) {
            for (const row of sqlRows) {
                const lid = row.lead_id ? String(row.lead_id) : ''
                if (!lid) continue
                const list = result[lid] || []
                const existingIdx = list.findIndex((item) => item.id === String(row.id))
                if (existingIdx === -1) {
                    list.push({
                        id: String(row.id),
                        type: row.notification_type as CoachNotificationType,
                        coachId: String(row.coach_id),
                        coachName:
                            typeof row.details?.coachName === 'string'
                                ? row.details.coachName
                                : null,
                        createdAt: String(row.created_at),
                        readAt: row.read_at ? String(row.read_at) : null,
                        channels: normalizeChannels(row.channels),
                    })
                    result[lid] = list
                } else if (!list[existingIdx].readAt && row.read_at) {
                    list[existingIdx] = {
                        ...list[existingIdx],
                        readAt: String(row.read_at),
                    }
                }
            }
        }
    } catch {
        // 未適用環境では無視
    }

    // coachName が欠けている項目を一括補完
    const missingCoachIds = new Set<string>()
    for (const items of Object.values(result)) {
        for (const item of items) {
            if (!item.coachName && item.coachId) {
                missingCoachIds.add(item.coachId)
            }
        }
    }

    if (missingCoachIds.size > 0) {
        try {
            const { data: profiles } = await supabaseAdmin
                .from('profiles')
                .select('id, full_name')
                .in('id', Array.from(missingCoachIds))

            const coachNameMap = new Map<string, string>()
            for (const p of profiles || []) {
                if (p.id && p.full_name) {
                    coachNameMap.set(String(p.id), String(p.full_name))
                }
            }

            for (const lid of Object.keys(result)) {
                result[lid] = result[lid]
                    .map((item) => ({
                        ...item,
                        coachName: item.coachName || coachNameMap.get(item.coachId) || null,
                    }))
                    .sort(
                        (a, b) =>
                            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
                    )
            }
        } catch {
            // 名前補完失敗時はそのまま返却
        }
    } else {
        for (const lid of Object.keys(result)) {
            result[lid].sort(
                (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            )
        }
    }

    return result
}

/**
 * 単一のコーチ通知を既読（確認済み）にする
 */
export async function markCoachNotificationRead(
    coachId: string,
    notificationId: string
): Promise<boolean> {
    if (!coachId?.trim() || !notificationId?.trim()) return false
    const supabaseAdmin = createAdminClient()
    const nowIso = new Date().toISOString()

    let found = false
    let targetLeadId: string | null = null

    try {
        const list = await readCoachNotificationsFromAppConfig(supabaseAdmin, coachId)
        let changed = false
        const updated = list.map((item) => {
            if (item.id === notificationId) {
                found = true
                targetLeadId = item.leadId || null
                if (!item.readAt) {
                    changed = true
                    return { ...item, readAt: nowIso }
                }
            }
            return item
        })

        if (changed) {
            await writeCoachNotificationsToAppConfig(supabaseAdmin, coachId, updated)
        }
    } catch (err) {
        console.warn('[CoachNotificationStore] markCoachNotificationRead app_configs warning:', err)
    }

    if (targetLeadId) {
        try {
            const leadList = await readLeadSummariesFromAppConfig(supabaseAdmin, targetLeadId)
            let leadChanged = false
            const updatedLeadList = leadList.map((item) => {
                if (item.id === notificationId && !item.readAt) {
                    leadChanged = true
                    return { ...item, readAt: nowIso }
                }
                return item
            })
            if (leadChanged) {
                await writeLeadSummariesToAppConfig(supabaseAdmin, targetLeadId, updatedLeadList)
            }
        } catch (err) {
            console.warn('[CoachNotificationStore] Failed to sync lead readAt:', err)
        }
    }

    try {
        const { data: sqlUpdated } = await supabaseAdmin
            .from('coach_notification_logs')
            .update({ read_at: nowIso })
            .eq('id', notificationId)
            .eq('coach_id', coachId)
            .select('id, lead_id')

        if (Array.isArray(sqlUpdated) && sqlUpdated.length > 0) {
            found = true
            const sqlLeadId = sqlUpdated[0]?.lead_id ? String(sqlUpdated[0].lead_id) : null
            if (sqlLeadId && sqlLeadId !== targetLeadId) {
                const leadList = await readLeadSummariesFromAppConfig(supabaseAdmin, sqlLeadId)
                const updatedLeadList = leadList.map((item) =>
                    item.id === notificationId && !item.readAt ? { ...item, readAt: nowIso } : item
                )
                await writeLeadSummariesToAppConfig(supabaseAdmin, sqlLeadId, updatedLeadList)
            }
        }
    } catch {
        // 未適用環境では無視
    }

    return found
}

/**
 * 指定コーチ・指定案件に紐づく未読通知を一括で既読にする
 */
export async function markCoachLeadNotificationsRead(
    coachId: string,
    leadId: string
): Promise<number> {
    if (!coachId?.trim() || !leadId?.trim()) return 0
    const supabaseAdmin = createAdminClient()
    const nowIso = new Date().toISOString()
    let markedCount = 0

    try {
        const list = await readCoachNotificationsFromAppConfig(supabaseAdmin, coachId)
        const updated = list.map((item) => {
            if (item.leadId === leadId && !item.readAt) {
                markedCount++
                return { ...item, readAt: nowIso }
            }
            return item
        })
        if (markedCount > 0) {
            await writeCoachNotificationsToAppConfig(supabaseAdmin, coachId, updated)
        }
    } catch (err) {
        console.warn('[CoachNotificationStore] markCoachLeadNotificationsRead warning:', err)
    }

    try {
        const leadList = await readLeadSummariesFromAppConfig(supabaseAdmin, leadId)
        let leadChanged = false
        const updatedLeadList = leadList.map((item) => {
            if (item.coachId === coachId && !item.readAt) {
                leadChanged = true
                return { ...item, readAt: nowIso }
            }
            return item
        })
        if (leadChanged) {
            await writeLeadSummariesToAppConfig(supabaseAdmin, leadId, updatedLeadList)
        }
    } catch (err) {
        console.warn('[CoachNotificationStore] markCoachLeadNotificationsRead lead summary warning:', err)
    }

    try {
        await supabaseAdmin
            .from('coach_notification_logs')
            .update({ read_at: nowIso })
            .eq('coach_id', coachId)
            .eq('lead_id', leadId)
            .is('read_at', null)
    } catch {
        // 未適用環境では無視
    }

    return markedCount
}

/**
 * 指定コーチの未読通知をすべて既読にする
 */
export async function markAllCoachNotificationsRead(coachId: string): Promise<number> {
    if (!coachId?.trim()) return 0
    const supabaseAdmin = createAdminClient()
    const nowIso = new Date().toISOString()
    let markedCount = 0
    const affectedLeadIds = new Set<string>()

    try {
        const list = await readCoachNotificationsFromAppConfig(supabaseAdmin, coachId)
        const updated = list.map((item) => {
            if (!item.readAt) {
                markedCount++
                if (item.leadId) affectedLeadIds.add(item.leadId)
                return { ...item, readAt: nowIso }
            }
            return item
        })
        if (markedCount > 0) {
            await writeCoachNotificationsToAppConfig(supabaseAdmin, coachId, updated)
        }
    } catch (err) {
        console.warn('[CoachNotificationStore] markAllCoachNotificationsRead warning:', err)
    }

    if (affectedLeadIds.size > 0) {
        await Promise.allSettled(
            Array.from(affectedLeadIds).map(async (leadId) => {
                const leadList = await readLeadSummariesFromAppConfig(supabaseAdmin, leadId)
                let changed = false
                const updatedLeadList = leadList.map((item) => {
                    if (item.coachId === coachId && !item.readAt) {
                        changed = true
                        return { ...item, readAt: nowIso }
                    }
                    return item
                })
                if (changed) {
                    await writeLeadSummariesToAppConfig(supabaseAdmin, leadId, updatedLeadList)
                }
            })
        )
    }

    try {
        await supabaseAdmin
            .from('coach_notification_logs')
            .update({ read_at: nowIso })
            .eq('coach_id', coachId)
            .is('read_at', null)
    } catch {
        // 未適用環境では無視
    }

    return markedCount
}

/**
 * コーチの個人LINE通知連携状態を取得する
 */
export async function getCoachPersonalLineLink(
    coachId: string
): Promise<{ lineUserId: string; displayName?: string | null; linkedAt: string } | null> {
    if (!coachId?.trim()) return null
    const supabaseAdmin = createAdminClient()

    try {
        const { data } = await supabaseAdmin
            .from('app_configs')
            .select('value, updated_at')
            .eq('key', coachPersonalLineKey(coachId))
            .maybeSingle()

        if (data?.value) {
            const parsed = safeParseJson<{
                lineUserId?: string
                displayName?: string | null
                linkedAt?: string
            } | null>(data.value, null)

            if (parsed?.lineUserId && typeof parsed.lineUserId === 'string') {
                return {
                    lineUserId: parsed.lineUserId.trim(),
                    displayName: parsed.displayName || null,
                    linkedAt: parsed.linkedAt || String(data.updated_at || new Date().toISOString()),
                }
            }
        }
    } catch (err) {
        console.warn('[CoachNotificationStore] getCoachPersonalLineLink warning:', err)
    }

    // profiles.coach_line_user_id カラムからのフォールバック（マイグレーション適用済み環境）
    try {
        const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('coach_line_user_id, updated_at')
            .eq('id', coachId)
            .maybeSingle()

        const lineUid = (profile as any)?.coach_line_user_id
        if (typeof lineUid === 'string' && lineUid.trim()) {
            return {
                lineUserId: lineUid.trim(),
                displayName: null,
                linkedAt: String((profile as any)?.updated_at || new Date().toISOString()),
            }
        }
    } catch {
        // カラム未追加環境では無視
    }

    return null
}

/**
 * コーチの個人LINE通知連携用ワンタイムコード（30分有効）と1タップ起動URLを発行する
 */
export async function createCoachLineLinkCode(
    coachId: string
): Promise<{ code: string; expiresAt: string; lineDeepLinkUrl: string }> {
    if (!coachId?.trim()) {
        throw new Error('coachId は必須です')
    }

    const supabaseAdmin = createAdminClient()
    const bytes = crypto.randomBytes(6)
    let code = ''
    for (let i = 0; i < 6; i++) {
        code += LINK_CODE_ALPHABET[bytes[i] % LINK_CODE_ALPHABET.length]
    }

    const now = Date.now()
    const createdAt = new Date(now).toISOString()
    const expiresAt = new Date(now + LINE_LINK_CODE_TTL_MS).toISOString()

    await supabaseAdmin.from('app_configs').upsert(
        {
            key: coachLineLinkCodeKey(code),
            value: JSON.stringify({
                coachId: coachId.trim(),
                createdAt,
                expiresAt,
            }),
            description: `コーチ個人LINE通知連携ワンタイムコード (${coachId.trim()})`,
            updated_at: createdAt,
        },
        { onConflict: 'key' }
    )

    const officialBasicId =
        process.env.NEXT_PUBLIC_LINE_OFFICIAL_BASIC_ID?.trim() || OFFICIAL_BOT_BASIC_ID
    const normalizedBasicId = officialBasicId.startsWith('@')
        ? officialBasicId
        : `@${officialBasicId}`
    const prefilledMessage = `コーチ通知連携:${code}`
    const lineDeepLinkUrl = `https://line.me/R/oaMessage/${encodeURIComponent(normalizedBasicId)}/?${encodeURIComponent(prefilledMessage)}`

    return {
        code,
        expiresAt,
        lineDeepLinkUrl,
    }
}

/**
 * 公式LINEで受信したワンタイム連携コードを検証・消費し、コーチと個人LINE User IDを紐付ける
 */
export async function consumeCoachLineLinkCode(
    code: string,
    lineUserId: string,
    displayName?: string | null
): Promise<{ ok: boolean; coachId?: string; coachName?: string }> {
    const cleanCode = normalizeLinkCodeInput(code)
    const cleanLineUserId = (lineUserId || '').trim()
    if (!cleanCode || cleanCode.length < 4 || !cleanLineUserId) {
        return { ok: false }
    }

    const supabaseAdmin = createAdminClient()
    const codeKey = coachLineLinkCodeKey(cleanCode)

    try {
        const { data: codeRow } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', codeKey)
            .maybeSingle()

        if (!codeRow?.value) {
            return { ok: false }
        }

        const parsed = safeParseJson<{
            coachId?: string
            expiresAt?: string
        } | null>(codeRow.value, null)

        // 再利用防止のため先にワンタイムコードを削除
        await supabaseAdmin.from('app_configs').delete().eq('key', codeKey)

        if (!parsed?.coachId || !parsed?.expiresAt) {
            return { ok: false }
        }

        const expMs = new Date(parsed.expiresAt).getTime()
        if (!Number.isFinite(expMs) || expMs < Date.now()) {
            return { ok: false }
        }

        const coachId = parsed.coachId.trim()
        const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, role')
            .eq('id', coachId)
            .maybeSingle()

        if (!profile?.id || !['coach', 'admin', 'owner'].includes(String(profile.role || ''))) {
            return { ok: false }
        }

        const nowIso = new Date().toISOString()
        await supabaseAdmin.from('app_configs').upsert(
            {
                key: coachPersonalLineKey(coachId),
                value: JSON.stringify({
                    lineUserId: cleanLineUserId,
                    displayName: displayName?.trim() || null,
                    linkedAt: nowIso,
                }),
                description: `コーチ個人LINE通知連携 (${profile.full_name || coachId})`,
                updated_at: nowIso,
            },
            { onConflict: 'key' }
        )

        // マイグレーション適用済み環境向けに profiles.coach_line_user_id も更新
        try {
            await supabaseAdmin
                .from('profiles')
                .update({ coach_line_user_id: cleanLineUserId } as any)
                .eq('id', coachId)
        } catch {
            // カラム未追加環境では無視
        }

        return {
            ok: true,
            coachId,
            coachName: profile.full_name || 'コーチ',
        }
    } catch (err) {
        console.error('[CoachNotificationStore] consumeCoachLineLinkCode error:', err)
        return { ok: false }
    }
}

/**
 * コーチの個人LINE通知連携を解除する
 */
export async function unlinkCoachPersonalLine(coachId: string): Promise<void> {
    if (!coachId?.trim()) return
    const supabaseAdmin = createAdminClient()

    await supabaseAdmin
        .from('app_configs')
        .delete()
        .eq('key', coachPersonalLineKey(coachId))

    try {
        await supabaseAdmin
            .from('profiles')
            .update({ coach_line_user_id: null } as any)
            .eq('id', coachId.trim())
    } catch {
        // カラム未追加環境では無視
    }
}

/**
 * レッスンスケジュールに紐づく「本部GoogleカレンダーイベントID」と「コーチ個人GoogleカレンダーイベントID」を分離保存する
 */
export async function saveScheduleCalendarEventIds(
    scheduleId: string,
    ids: {
        adminEventId?: string | null
        coachEventId?: string | null
        coachId?: string | null
    }
): Promise<void> {
    const cleanScheduleId = (scheduleId || '').trim()
    if (!cleanScheduleId) return

    const supabaseAdmin = createAdminClient()
    const key = scheduleCalendarEventsKey(cleanScheduleId)
    const nowIso = new Date().toISOString()

    try {
        const existing = await getScheduleCalendarEventIds(cleanScheduleId)
        const payload = {
            adminEventId:
                ids.adminEventId !== undefined
                    ? ids.adminEventId
                    : existing?.adminEventId ?? null,
            coachEventId:
                ids.coachEventId !== undefined
                    ? ids.coachEventId
                    : existing?.coachEventId ?? null,
            coachId:
                ids.coachId !== undefined ? ids.coachId : existing?.coachId ?? null,
            updatedAt: nowIso,
        }

        await supabaseAdmin.from('app_configs').upsert(
            {
                key,
                value: JSON.stringify(payload),
                description: `スケジュール別GoogleカレンダーEvent ID (${cleanScheduleId})`,
                updated_at: nowIso,
            },
            { onConflict: 'key' }
        )

        // lesson_schedules 側もマイグレーション適用済みなら同期
        const schedPatch: Record<string, any> = {}
        if (ids.adminEventId !== undefined && ids.adminEventId) {
            schedPatch.google_event_id = ids.adminEventId
        }
        if (ids.coachEventId !== undefined) {
            schedPatch.coach_google_event_id = ids.coachEventId
        }
        if (Object.keys(schedPatch).length > 0) {
            try {
                await supabaseAdmin
                    .from('lesson_schedules')
                    .update(schedPatch)
                    .eq('id', cleanScheduleId)
            } catch {
                // coach_google_event_id 未適用時は google_event_id のみ更新
                if (schedPatch.google_event_id) {
                    await supabaseAdmin
                        .from('lesson_schedules')
                        .update({ google_event_id: schedPatch.google_event_id })
                        .eq('id', cleanScheduleId)
                }
            }
        }
    } catch (err) {
        console.warn('[CoachNotificationStore] saveScheduleCalendarEventIds warning:', err)
    }
}

/**
 * レッスンスケジュールに紐づく本部＆コーチ双方のGoogleカレンダーイベントIDを取得する
 */
export async function getScheduleCalendarEventIds(
    scheduleId: string
): Promise<{
    adminEventId?: string | null
    coachEventId?: string | null
    coachId?: string | null
} | null> {
    const cleanScheduleId = (scheduleId || '').trim()
    if (!cleanScheduleId) return null

    const supabaseAdmin = createAdminClient()

    try {
        const { data } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', scheduleCalendarEventsKey(cleanScheduleId))
            .maybeSingle()

        if (data?.value) {
            const parsed = safeParseJson<{
                adminEventId?: string | null
                coachEventId?: string | null
                coachId?: string | null
            } | null>(data.value, null)

            if (parsed) {
                return {
                    adminEventId: parsed.adminEventId || null,
                    coachEventId: parsed.coachEventId || null,
                    coachId: parsed.coachId || null,
                }
            }
        }
    } catch (err) {
        console.warn('[CoachNotificationStore] getScheduleCalendarEventIds app_configs warning:', err)
    }

    // app_configs 未記録の過去スケジュール向けフォールバック
    try {
        const { data: sched } = await supabaseAdmin
            .from('lesson_schedules')
            .select('*')
            .eq('id', cleanScheduleId)
            .maybeSingle()

        if (sched) {
            return {
                adminEventId: (sched as any).google_event_id || null,
                coachEventId: (sched as any).coach_google_event_id || null,
                coachId: (sched as any).coach_id || null,
            }
        }
    } catch {
        // 取得失敗時は null
    }

    return null
}
