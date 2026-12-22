/**
 * Phase 1 LINEチャット正規テーブル（line_channels / line_contacts / line_messages）
 * 冪等バックフィルスクリプト
 *
 * 使用例:
 *   npx tsx scripts/backfill_line_channels_phase1.ts --dry-run
 *   npx tsx scripts/backfill_line_channels_phase1.ts
 *
 * 注意:
 *   - 何度実行しても legacy_source_key により重複登録されない冪等設計。
 *   - 既存の app_configs / line_monitoring_logs は一切変更・削除しない。
 */

import dotenv from 'dotenv'
import path from 'node:path'
import fs from 'node:fs'
import { createAdminClient } from '../src/lib/supabase/admin'
import {
    OFFICIAL_CHANNEL_KEY,
    isLegacyCoachMessageRecord,
    normalizeMonitoringLogText,
} from '../src/lib/line-channel-store'

const envFile = process.env.ENV_FILE || path.resolve(process.cwd(), '.env.local')
if (fs.existsSync(envFile)) {
    dotenv.config({ path: envFile })
} else {
    dotenv.config()
}

const VALID_MESSAGE_TYPES = new Set([
    'text', 'sticker', 'image', 'video', 'audio', 'file', 'location', 'flex',
    'direct_chat', 'broadcast', 'step_message', 'cart_recovery',
    'confirm_30m_followup', 'richmenu_consult_followup', 'test_preview', 'system',
])

const VALID_SENDER_TYPES = new Set(['user', 'admin', 'coach', 'system_auto'])
const VALID_STATUSES = new Set(['received', 'sent', 'failed', 'skipped'])

function normalizeMessageType(raw: unknown): string {
    const s = typeof raw === 'string' ? raw.trim() : ''
    return VALID_MESSAGE_TYPES.has(s) ? s : 'text'
}

function normalizeSenderType(raw: unknown, direction: 'inbound' | 'outbound'): string {
    const s = typeof raw === 'string' ? raw.trim() : ''
    if (VALID_SENDER_TYPES.has(s)) return s
    return direction === 'inbound' ? 'user' : 'system_auto'
}

function normalizeStatus(raw: unknown, direction: 'inbound' | 'outbound'): string {
    const s = typeof raw === 'string' ? raw.trim() : ''
    if (VALID_STATUSES.has(s)) return s
    return direction === 'inbound' ? 'received' : 'sent'
}

async function main() {
    const dryRun = process.argv.includes('--dry-run')
    const supabase = createAdminClient()

    console.log(`[Backfill Phase 1] 開始 (dryRun=${dryRun})`)

    // 1. チャンネル一覧を取得
    const { data: channels, error: chErr } = await supabase
        .from('line_channels')
        .select('id, channel_type, channel_key, coach_id, display_name')
    if (chErr || !channels) {
        throw new Error(`line_channels 取得失敗: ${chErr?.message || 'empty'}`)
    }

    const officialChannel = channels.find((c) => c.channel_key === OFFICIAL_CHANNEL_KEY)
    if (!officialChannel) {
        throw new Error('official チャンネルが見つかりません。先にマイグレーションを適用してください。')
    }

    const coachChannelByCoachId = new Map<string, string>()
    for (const c of channels) {
        if (c.channel_type === 'coach' && c.coach_id) {
            coachChannelByCoachId.set(c.coach_id, c.id)
        }
    }

    // 2. app_configs: line_chat_history:* とスレッドインデックスを取得
    const [{ data: historyRows }, { data: indexRow }, { data: monitoringRows }] = await Promise.all([
        supabase
            .from('app_configs')
            .select('key, value')
            .like('key', 'line_chat_history:%'),
        supabase
            .from('app_configs')
            .select('value')
            .eq('key', 'line_chat_threads_index_v1')
            .maybeSingle(),
        supabase
            .from('line_monitoring_logs')
            .select('id, coach_id, line_user_id, line_display_name, message_text, direction, status, detected_at')
            .order('detected_at', { ascending: true }),
    ])

    let threadIndex: Record<string, any> = {}
    if (indexRow?.value) {
        try {
            threadIndex = JSON.parse(indexRow.value)
        } catch {}
    }

    let officialCandidateCount = 0
    let officialExcludedCoachCount = 0
    let officialInsertedCount = 0

    for (const row of historyRows || []) {
        const lineUserId = row.key.replace(/^line_chat_history:/, '').trim()
        if (!lineUserId || !row.value) continue
        let items: any[] = []
        try {
            const parsed = JSON.parse(row.value)
            if (Array.isArray(parsed)) items = parsed
        } catch {
            continue
        }

        const idxEntry = threadIndex[lineUserId] || {}
        const officialItems = items.filter((m) => {
            if (!m || !m.id || !m.message_text) return false
            if (isLegacyCoachMessageRecord(m)) {
                officialExcludedCoachCount++
                return false
            }
            return true
        })

        if (officialItems.length === 0) continue
        officialCandidateCount += officialItems.length

        if (dryRun) continue

        // コンタクト UPSERT
        const latestDisplayName =
            idxEntry.displayName ||
            [...officialItems].reverse().find((m) => m.display_name)?.display_name ||
            null

        const { data: contact, error: contactErr } = await supabase
            .from('line_contacts')
            .upsert(
                {
                    channel_id: officialChannel.id,
                    line_user_id: lineUserId,
                    display_name: latestDisplayName,
                    unread_count: Math.max(0, Number(idxEntry.unreadCount || 0)),
                    needs_reply: Boolean(idxEntry.needsReply),
                    custom_status: idxEntry.customStatus ?? null,
                    custom_notes: idxEntry.customNotes ?? null,
                },
                { onConflict: 'channel_id,line_user_id' }
            )
            .select('id')
            .single()

        if (contactErr || !contact) {
            console.warn(`[Backfill] official contact upsert 失敗 (${lineUserId}):`, contactErr?.message)
            continue
        }

        const msgRows = officialItems.map((m) => {
            const direction: 'inbound' | 'outbound' = m.direction === 'outbound' ? 'outbound' : 'inbound'
            return {
                channel_id: officialChannel.id,
                contact_id: contact.id,
                line_user_id: lineUserId,
                legacy_source_key: `legacy_chat:${m.id}`,
                direction,
                sender_type: normalizeSenderType(m.sender_type, direction),
                sender_label: m.sender_label || null,
                message_type: normalizeMessageType(m.message_type),
                message_text: String(m.message_text),
                raw_payload: m.metadata && typeof m.metadata === 'object' ? m.metadata : {},
                status: normalizeStatus(m.status, direction),
                is_read: Boolean(m.is_read),
                sent_at: m.created_at || new Date().toISOString(),
            }
        })

        const { error: msgErr } = await supabase
            .from('line_messages')
            .upsert(msgRows, { onConflict: 'legacy_source_key', ignoreDuplicates: true })

        if (msgErr) {
            console.warn(`[Backfill] official messages upsert 失敗 (${lineUserId}):`, msgErr.message)
        } else {
            officialInsertedCount += msgRows.length
        }
    }

    let coachCandidateCount = 0
    let coachSkippedOrphanCount = 0
    let coachInsertedCount = 0

    for (const mlog of monitoringRows || []) {
        const channelId = mlog.coach_id ? coachChannelByCoachId.get(mlog.coach_id) : undefined
        if (!channelId || !mlog.line_user_id || !mlog.message_text) {
            coachSkippedOrphanCount++
            continue
        }
        coachCandidateCount++
        if (dryRun) continue

        const direction: 'inbound' | 'outbound' =
            mlog.direction === 'coach_to_customer' ? 'outbound' : 'inbound'

        const { data: contact, error: contactErr } = await supabase
            .from('line_contacts')
            .upsert(
                {
                    channel_id: channelId,
                    line_user_id: mlog.line_user_id,
                    display_name: mlog.line_display_name || null,
                },
                { onConflict: 'channel_id,line_user_id' }
            )
            .select('id')
            .single()

        if (contactErr || !contact) continue

        const { error: msgErr } = await supabase
            .from('line_messages')
            .upsert(
                {
                    channel_id: channelId,
                    contact_id: contact.id,
                    line_user_id: mlog.line_user_id,
                    legacy_source_key: `legacy_mlog:${mlog.id}`,
                    direction,
                    sender_type: direction === 'inbound' ? 'user' : 'coach',
                    sender_label:
                        direction === 'inbound'
                            ? mlog.line_display_name || '顧客メッセージ'
                            : '担当コーチLINE',
                    message_type: 'text',
                    message_text: normalizeMonitoringLogText(mlog.message_text),
                    raw_payload: {
                        from_monitoring_log: true,
                        legacy_status: mlog.status,
                    },
                    status: 'received',
                    is_read: mlog.status === 'checked',
                    sent_at: mlog.detected_at,
                },
                { onConflict: 'legacy_source_key', ignoreDuplicates: true }
            )

        if (!msgErr) coachInsertedCount++
    }

    console.log(
        JSON.stringify(
            {
                dryRun,
                officialCandidateCount,
                officialExcludedCoachCount,
                officialInsertedCount,
                coachCandidateCount,
                coachSkippedOrphanCount,
                coachInsertedCount,
            },
            null,
            2
        )
    )
}

main().catch((err) => {
    console.error('[Backfill Phase 1] ERROR:', err)
    process.exit(1)
})
