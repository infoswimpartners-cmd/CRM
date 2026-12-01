import { randomBytes } from 'crypto'
import { getAdminRefreshToken, refreshAccessToken } from '@/lib/google-calendar'
import { stripe } from '@/lib/stripe'

const SYNC_TOKEN_KEY = 'gcal_admin_sync_token'
const WATCH_CHANNEL_KEY = 'gcal_admin_watch_channel'
const WATCH_SECRET_KEY = 'gcal_admin_watch_secret'
const LAST_SYNC_KEY = 'gcal_admin_last_sync'

export interface CalendarSyncResult {
    success: boolean
    updatedCount: number
    deletedCount: number
    createdCount: number
    skippedCount: number
    error?: string
}

export interface WatchChannelInfo {
    channelId: string
    resourceId: string
    expiration: number // Unix ms
    address: string
}

async function getValidAdminAccessToken(supabaseAdmin: any): Promise<string | null> {
    const refreshToken = await getAdminRefreshToken(supabaseAdmin)
    if (!refreshToken) return null
    const data = await refreshAccessToken(refreshToken)
    return data.access_token || null
}

/**
 * ISO日時文字列を比較用に正規化（ミリ秒差を無視）
 */
function isSameDateTime(isoA: string | null | undefined, isoB: string | null | undefined): boolean {
    if (!isoA || !isoB) return false
    const tA = new Date(isoA).getTime()
    const tB = new Date(isoB).getTime()
    if (isNaN(tA) || isNaN(tB)) return false
    return Math.abs(tA - tB) < 1000
}

/**
 * 管理者のGoogleカレンダー（primary）の変更をポータル（lesson_schedules）へ同期する
 */
export async function syncAdminGoogleCalendarToPortal(
    supabaseAdmin: any,
    options?: { fullResync?: boolean }
): Promise<CalendarSyncResult> {
    const result: CalendarSyncResult = {
        success: false,
        updatedCount: 0,
        deletedCount: 0,
        createdCount: 0,
        skippedCount: 0,
    }

    try {
        const accessToken = await getValidAdminAccessToken(supabaseAdmin)
        if (!accessToken) {
            return { ...result, error: '管理者のGoogleカレンダーが連携されていません' }
        }

        // 保存済みの syncToken を取得
        let syncToken: string | null = null
        if (!options?.fullResync) {
            const { data: tokenRow } = await supabaseAdmin
                .from('app_configs')
                .select('value')
                .eq('key', SYNC_TOKEN_KEY)
                .maybeSingle()
            syncToken = tokenRow?.value || null
        }

        const events: any[] = []
        let nextSyncToken: string | null = null
        let pageToken: string | null = null

        const fetchEventsPage = async (useSyncToken: string | null, pToken: string | null) => {
            const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events')
            // singleEvents=true を指定すると繰り返し予定が将来何年分も展開されてタイムアウトの原因になるため指定しない
            url.searchParams.set('maxResults', '2500')

            if (useSyncToken) {
                url.searchParams.set('syncToken', useSyncToken)
            } else {
                // 初回・フル再同期時は過去30日以降のイベントを対象（ベースラインsyncToken確立）
                const thirtyDaysAgo = new Date()
                thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)
                url.searchParams.set('timeMin', thirtyDaysAgo.toISOString())
                url.searchParams.set('showDeleted', 'true')
            }

            if (pToken) {
                url.searchParams.set('pageToken', pToken)
            }

            const res = await fetch(url.toString(), {
                headers: { Authorization: `Bearer ${accessToken}` },
            })
            return res
        }

        // ページネーションしながらイベント一覧を取得（410 Gone の場合は syncToken リセット）
        let retriedWithoutSyncToken = false
        do {
            const res = await fetchEventsPage(syncToken, pageToken)

            if (res.status === 410 && syncToken && !retriedWithoutSyncToken) {
                // syncToken 期限切れ時はリセットして全件取得やり直し
                console.log('[GCal Sync] syncToken expired (410), performing full resync')
                syncToken = null
                pageToken = null
                retriedWithoutSyncToken = true
                continue
            }

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}))
                throw new Error(errData?.error?.message || `Google Calendar API Error (${res.status})`)
            }

            const data = await res.json()
            if (Array.isArray(data.items)) {
                events.push(...data.items)
            }
            pageToken = data.nextPageToken || null
            if (data.nextSyncToken) {
                nextSyncToken = data.nextSyncToken
            }
        } while (pageToken)

        // 新規イベント取り込み用のコーチ・生徒マスタ（必要な場合のみ参照）
        let coachesCache: { id: string; full_name: string }[] | null = null
        let studentsCache: { id: string; full_name: string; coach_id: string | null }[] | null = null

        const ensureMasters = async () => {
            if (!coachesCache) {
                const { data } = await supabaseAdmin
                    .from('profiles')
                    .select('id, full_name')
                    .in('role', ['coach', 'admin'])
                coachesCache = data || []
            }
            if (!studentsCache) {
                const { data } = await supabaseAdmin
                    .from('students')
                    .select('id, full_name, coach_id')
                studentsCache = data || []
            }
        }

        // 既存スケジュールを1クエリで一括取得してMap化（N+1クエリを排除して高速化）
        const { data: existingSchedulesList } = await supabaseAdmin
            .from('lesson_schedules')
            .select('id, google_event_id, title, start_time, end_time, location, notes, billing_status, is_reported, stripe_invoice_item_id')
            .not('google_event_id', 'is', null)

        const scheduleByEventId = new Map<string, any>()
        for (const row of existingSchedulesList || []) {
            if (row.google_event_id) {
                scheduleByEventId.set(row.google_event_id, row)
            }
        }

        // 取得したイベントを1件ずつポータルへ反映
        for (const ev of events) {
            if (!ev.id) continue

            // メモリ上のMapから既存スケジュールを即時参照
            const existingSched = scheduleByEventId.get(ev.id)

            if (ev.status === 'cancelled') {
                // Googleカレンダー側で削除された場合
                if (existingSched) {
                    // 決済済み・報告済みの場合は売上・実績保護のため削除しない
                    if (existingSched.billing_status === 'paid' || existingSched.is_reported) {
                        result.skippedCount++
                        continue
                    }

                    // 未請求のStripe Invoice Itemがあれば削除
                    if (existingSched.stripe_invoice_item_id) {
                        try {
                            await stripe.invoiceItems.del(existingSched.stripe_invoice_item_id)
                        } catch (stripeErr) {
                            console.error('[GCal Sync] Stripe item delete skipped:', stripeErr)
                        }
                    }

                    const { error: delErr } = await supabaseAdmin
                        .from('lesson_schedules')
                        .delete()
                        .eq('id', existingSched.id)

                    if (!delErr) {
                        result.deletedCount++
                    }
                }
                continue
            }

            // 終日イベント等（dateTimeがないもの）はレッスン枠対象外としてスキップ
            const evStart = ev.start?.dateTime
            const evEnd = ev.end?.dateTime
            if (!evStart || !evEnd) {
                result.skippedCount++
                continue
            }

            const evSummary = (ev.summary || '').trim()
            const evLocation = (ev.location || '').trim()
            const evDescription = (ev.description || '').trim()

            if (existingSched) {
                // 既存レッスンの変更チェック
                const startChanged = !isSameDateTime(existingSched.start_time, evStart)
                const endChanged = !isSameDateTime(existingSched.end_time, evEnd)
                const titleChanged = evSummary && (existingSched.title || '').trim() !== evSummary
                const locChanged = (existingSched.location || '').trim() !== evLocation
                const notesChanged = (existingSched.notes || '').trim() !== evDescription

                if (startChanged || endChanged || titleChanged || locChanged || notesChanged) {
                    const updateData: Record<string, any> = {}
                    if (startChanged) updateData.start_time = new Date(evStart).toISOString()
                    if (endChanged) updateData.end_time = new Date(evEnd).toISOString()
                    if (titleChanged) updateData.title = evSummary
                    if (locChanged) updateData.location = evLocation || null
                    if (notesChanged) updateData.notes = evDescription || null

                    const { error: updErr } = await supabaseAdmin
                        .from('lesson_schedules')
                        .update(updateData)
                        .eq('id', existingSched.id)

                    if (!updErr) {
                        result.updatedCount++
                    }
                } else {
                    result.skippedCount++
                }
            } else if (syncToken !== null) {
                // Googleカレンダーで新規作成されたイベント
                // ※管理者の個人用予定（昼食や会議など）を誤って取り込まないよう、
                //   タイトル/説明に「担当：」または登録済み生徒名（「〇〇様」）、または「[レッスン]」を含む場合のみ自動取り込み
                await ensureMasters()

                const coachesList: { id: string; full_name: string }[] = coachesCache || []
                const studentsList: { id: string; full_name: string; coach_id: string | null }[] = studentsCache || []

                const matchedCoach = coachesList.find((c) => {
                    const clean = (c.full_name || '').replace(/[\s　]+/g, '')
                    return clean.length >= 2 && (evSummary.includes(clean) || evDescription.includes(clean) || evSummary.includes(c.full_name))
                })

                const matchedStudent = studentsList.find((s) => {
                    const clean = (s.full_name || '').replace(/[\s　]+/g, '')
                    return clean.length >= 2 && (evSummary.includes(clean) || evSummary.includes(s.full_name))
                })

                const isExplicitLesson = evSummary.includes('[レッスン]') || evSummary.includes('担当') || !!matchedStudent

                if (!isExplicitLesson) {
                    result.skippedCount++
                    continue
                }

                // 担当コーチが特定できない場合は、管理者のIDを割り当て
                let targetCoachId = matchedCoach?.id || matchedStudent?.coach_id || null
                if (!targetCoachId) {
                    const { data: adminProfile } = await supabaseAdmin
                        .from('profiles')
                        .select('id')
                        .eq('role', 'admin')
                        .limit(1)
                        .maybeSingle()
                    targetCoachId = adminProfile?.id || null
                }

                if (!targetCoachId) {
                    result.skippedCount++
                    continue
                }

                const { error: insErr } = await supabaseAdmin
                    .from('lesson_schedules')
                    .insert({
                        coach_id: targetCoachId,
                        student_id: matchedStudent?.id || null,
                        title: evSummary || 'Googleカレンダー連携レッスン',
                        start_time: new Date(evStart).toISOString(),
                        end_time: new Date(evEnd).toISOString(),
                        location: evLocation || null,
                        notes: evDescription || null,
                        google_event_id: ev.id,
                        billing_status: 'pending',
                        is_overage: false,
                    })

                if (!insErr) {
                    result.createdCount++
                }
            }
        }

        // 新しい nextSyncToken を保存
        if (nextSyncToken) {
            await supabaseAdmin
                .from('app_configs')
                .upsert({
                    key: SYNC_TOKEN_KEY,
                    value: nextSyncToken,
                    description: 'Google Calendar API 双方向同期用 syncToken',
                    updated_at: new Date().toISOString(),
                }, { onConflict: 'key' })
        }

        // 最終同期ログ保存
        await supabaseAdmin
            .from('app_configs')
            .upsert({
                key: LAST_SYNC_KEY,
                value: JSON.stringify({
                    syncedAt: new Date().toISOString(),
                    updatedCount: result.updatedCount,
                    deletedCount: result.deletedCount,
                    createdCount: result.createdCount,
                }),
                description: 'Google Calendar 最終双方向同期結果',
                updated_at: new Date().toISOString(),
            }, { onConflict: 'key' })

        return { ...result, success: true }
    } catch (error: any) {
        console.error('[syncAdminGoogleCalendarToPortal] Error:', error)
        return { ...result, error: error.message || '同期中にエラーが発生しました' }
    }
}

/**
 * Google Calendar API Push通知（events.watch）を登録してリアルタイム検知を有効化
 */
export async function registerAdminCalendarWatch(supabaseAdmin: any): Promise<{
    success: boolean
    channel?: WatchChannelInfo
    error?: string
}> {
    try {
        const accessToken = await getValidAdminAccessToken(supabaseAdmin)
        if (!accessToken) {
            return { success: false, error: '管理者のGoogleカレンダーが連携されていません' }
        }

        const appUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://manager.swim-partners.com').replace(/\/$/, '')
        const webhookAddress = `${appUrl}/api/google/calendar-webhook`

        // ローカル環境等ではGoogleがWebhookを受け付けないためチェック
        if (!webhookAddress.startsWith('https://')) {
            return { success: false, error: 'Webhook URLはHTTPS環境でのみ登録可能です' }
        }

        // 検証用シークレットトークン取得または生成
        let secret = ''
        const { data: secretRow } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', WATCH_SECRET_KEY)
            .maybeSingle()

        if (secretRow?.value) {
            secret = secretRow.value
        } else {
            secret = randomBytes(24).toString('hex')
            await supabaseAdmin
                .from('app_configs')
                .upsert({
                    key: WATCH_SECRET_KEY,
                    value: secret,
                    description: 'Google Calendar Webhook 検証トークン',
                    updated_at: new Date().toISOString(),
                }, { onConflict: 'key' })
        }

        // 既存チャンネルがあれば停止を試みる
        await stopAdminCalendarWatch(supabaseAdmin).catch(() => {})

        const channelId = `sp-admin-cal-${randomBytes(8).toString('hex')}`
        const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events/watch', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                id: channelId,
                type: 'web_hook',
                address: webhookAddress,
                token: secret,
            }),
        })

        const data = await res.json()
        if (!res.ok) {
            console.error('[registerAdminCalendarWatch] API Error:', data)
            return { success: false, error: data?.error?.message || 'Watch登録に失敗しました' }
        }

        const channelInfo: WatchChannelInfo = {
            channelId: data.id,
            resourceId: data.resourceId,
            expiration: Number(data.expiration || Date.now() + 7 * 24 * 60 * 60 * 1000),
            address: webhookAddress,
        }

        await supabaseAdmin
            .from('app_configs')
            .upsert({
                key: WATCH_CHANNEL_KEY,
                value: JSON.stringify(channelInfo),
                description: 'Google Calendar Push通知チャンネル情報',
                updated_at: new Date().toISOString(),
            }, { onConflict: 'key' })

        // 初回 syncToken を確立するため同期を1回走らせる
        await syncAdminGoogleCalendarToPortal(supabaseAdmin)

        return { success: true, channel: channelInfo }
    } catch (error: any) {
        console.error('[registerAdminCalendarWatch] Error:', error)
        return { success: false, error: error.message || 'Watch登録エラー' }
    }
}

/**
 * 既存のGoogle Calendar Push通知チャンネルを停止
 */
export async function stopAdminCalendarWatch(supabaseAdmin: any): Promise<boolean> {
    try {
        const { data: row } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', WATCH_CHANNEL_KEY)
            .maybeSingle()

        if (!row?.value) return true

        const channel: WatchChannelInfo = JSON.parse(row.value)
        const accessToken = await getValidAdminAccessToken(supabaseAdmin)
        if (accessToken && channel.channelId && channel.resourceId) {
            await fetch('https://www.googleapis.com/calendar/v3/channels/stop', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    id: channel.channelId,
                    resourceId: channel.resourceId,
                }),
            })
        }

        await supabaseAdmin
            .from('app_configs')
            .delete()
            .eq('key', WATCH_CHANNEL_KEY)

        return true
    } catch (e) {
        console.error('[stopAdminCalendarWatch] Error:', e)
        return false
    }
}

/**
 * 管理者の双方向同期ステータスを取得
 */
export async function getAdminCalendarSyncStatus(supabaseAdmin: any): Promise<{
    watchActive: boolean
    watchExpiration: number | null
    lastSync: {
        syncedAt: string
        updatedCount: number
        deletedCount: number
        createdCount: number
    } | null
}> {
    const [{ data: watchRow }, { data: syncRow }] = await Promise.all([
        supabaseAdmin.from('app_configs').select('value').eq('key', WATCH_CHANNEL_KEY).maybeSingle(),
        supabaseAdmin.from('app_configs').select('value').eq('key', LAST_SYNC_KEY).maybeSingle(),
    ])

    let watchActive = false
    let watchExpiration: number | null = null
    if (watchRow?.value) {
        try {
            const parsed: WatchChannelInfo = JSON.parse(watchRow.value)
            watchExpiration = parsed.expiration || null
            watchActive = !!(watchExpiration && watchExpiration > Date.now())
        } catch {}
    }

    let lastSync = null
    if (syncRow?.value) {
        try {
            lastSync = JSON.parse(syncRow.value)
        } catch {}
    }

    return {
        watchActive,
        watchExpiration,
        lastSync,
    }
}
