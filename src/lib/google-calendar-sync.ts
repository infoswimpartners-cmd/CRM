import { randomBytes } from 'crypto'
import { getAdminRefreshToken, getCoachRefreshToken, refreshAccessToken } from '@/lib/google-calendar'
import { stripe } from '@/lib/stripe'

const LEGACY_ADMIN_SYNC_TOKEN_KEY = 'gcal_admin_sync_token'
const LEGACY_ADMIN_WATCH_CHANNEL_KEY = 'gcal_admin_watch_channel'
const LEGACY_ADMIN_WATCH_SECRET_KEY = 'gcal_admin_watch_secret'
const LEGACY_ADMIN_LAST_SYNC_KEY = 'gcal_admin_last_sync'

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
    userId?: string
}

function getUserSyncKeys(userId: string) {
    return {
        syncTokenKey: `gcal_sync_token:${userId}`,
        watchChannelKey: `gcal_watch_channel:${userId}`,
        watchSecretKey: `gcal_watch_secret:${userId}`,
        lastSyncKey: `gcal_last_sync:${userId}`,
    }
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
 * 指定ユーザー（コーチまたは管理者）のGoogleカレンダーの変更をポータル（lesson_schedules）へ同期する
 *
 * 【安全ルール】
 * 1. 報告済み(is_reported=true) または 決済済み(billing_status='paid') の予定は上書き・削除しない
 * 2. 一般コーチの場合、Googleカレンダー上の削除(cancelled)はポータルへ反映せず保護する（キャンセルはポータルから実施）
 * 3. 一般コーチの場合、自身の担当スケジュール(coach_id=userId)のみ変更対象とする
 * 4. Googleカレンダー上で新規作成された予定は、生徒名(〇〇様)または[レッスン]を含む場合のみ取り込み、私用予定を除外する
 */
export async function syncUserGoogleCalendarToPortal(
    supabaseAdmin: any,
    userId: string,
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
        const { data: userProfile } = await supabaseAdmin
            .from('profiles')
            .select('id, role, full_name, google_refresh_token')
            .eq('id', userId)
            .maybeSingle()

        if (!userProfile?.google_refresh_token) {
            return { ...result, error: 'Googleカレンダーが連携されていません' }
        }

        const isAdmin = userProfile.role === 'admin'
        const tokenData = await refreshAccessToken(userProfile.google_refresh_token)
        const accessToken = tokenData.access_token
        if (!accessToken) {
            return { ...result, error: 'Googleアクセストークンの更新に失敗しました' }
        }

        const keys = getUserSyncKeys(userId)

        // 保存済みの syncToken を取得（管理者の場合は旧キーもフォールバック参照）
        let syncToken: string | null = null
        if (!options?.fullResync) {
            const { data: tokenRow } = await supabaseAdmin
                .from('app_configs')
                .select('value')
                .eq('key', keys.syncTokenKey)
                .maybeSingle()

            syncToken = tokenRow?.value || null

            if (!syncToken && isAdmin) {
                const { data: legacyRow } = await supabaseAdmin
                    .from('app_configs')
                    .select('value')
                    .eq('key', LEGACY_ADMIN_SYNC_TOKEN_KEY)
                    .maybeSingle()
                syncToken = legacyRow?.value || null
            }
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
                const thirtyDaysAgo = new Date()
                thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)
                url.searchParams.set('timeMin', thirtyDaysAgo.toISOString())
                url.searchParams.set('showDeleted', 'true')
            }

            if (pToken) {
                url.searchParams.set('pageToken', pToken)
            }

            return fetch(url.toString(), {
                headers: { Authorization: `Bearer ${accessToken}` },
            })
        }

        let retriedWithoutSyncToken = false
        do {
            const res = await fetchEventsPage(syncToken, pageToken)

            if (res.status === 410 && syncToken && !retriedWithoutSyncToken) {
                console.log(`[GCal Sync] syncToken expired (410) for user ${userId}, performing full resync`)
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

        // 既存スケジュールを1クエリで一括取得してMap化（N+1クエリを排除）
        let schedQuery = supabaseAdmin
            .from('lesson_schedules')
            .select('id, coach_id, google_event_id, title, start_time, end_time, location, notes, billing_status, is_reported, stripe_invoice_item_id')
            .not('google_event_id', 'is', null)

        // 一般コーチの場合は自分の担当スケジュールのみに制限
        if (!isAdmin) {
            schedQuery = schedQuery.eq('coach_id', userId)
        }

        const { data: existingSchedulesList } = await schedQuery
        const scheduleByEventId = new Map<string, any>()
        for (const row of existingSchedulesList || []) {
            if (row.google_event_id) {
                scheduleByEventId.set(row.google_event_id, row)
            }
        }

        // 新規イベント取り込み用のマスタキャッシュ
        let coachesCache: { id: string; full_name: string }[] | null = null
        let studentsCache: { id: string; full_name: string; coach_id: string | null }[] | null = null

        const ensureMasters = async () => {
            if (!coachesCache && isAdmin) {
                const { data } = await supabaseAdmin
                    .from('profiles')
                    .select('id, full_name')
                    .in('role', ['coach', 'admin'])
                coachesCache = data || []
            }
            if (!studentsCache) {
                let stQuery = supabaseAdmin
                    .from('students')
                    .select('id, full_name, coach_id')
                if (!isAdmin) {
                    stQuery = stQuery.eq('coach_id', userId)
                }
                const { data } = await stQuery
                studentsCache = data || []
            }
        }

        for (const ev of events) {
            if (!ev.id) continue

            const existingSched = scheduleByEventId.get(ev.id)

            if (ev.status === 'cancelled') {
                if (existingSched) {
                    // 安全ルール：コーチによるGoogleカレンダー側からの削除はポータルへ反映せず保護
                    if (!isAdmin) {
                        result.skippedCount++
                        continue
                    }

                    // 管理者であっても、決済済み・報告済みの場合は保護
                    if (existingSched.billing_status === 'paid' || existingSched.is_reported) {
                        result.skippedCount++
                        continue
                    }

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
                // 安全ルール：報告済み・決済済みのスケジュールは上書きしない
                if (existingSched.is_reported || existingSched.billing_status === 'paid') {
                    result.skippedCount++
                    continue
                }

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
                // 私用予定を誤って取り込まないための安全フィルタ
                await ensureMasters()

                const coachesList: { id: string; full_name: string }[] = coachesCache || []
                const studentsList: { id: string; full_name: string; coach_id: string | null }[] = studentsCache || []

                const matchedStudent = studentsList.find((s) => {
                    const clean = (s.full_name || '').replace(/[\s　]+/g, '')
                    return clean.length >= 2 && (evSummary.includes(clean) || evSummary.includes(s.full_name))
                })

                const isExplicitLesson = isAdmin
                    ? (evSummary.includes('[レッスン]') || evSummary.includes('担当') || !!matchedStudent)
                    : (evSummary.includes('[レッスン]') || (evSummary.includes('様') && !!matchedStudent))

                if (!isExplicitLesson) {
                    result.skippedCount++
                    continue
                }

                let targetCoachId = userId
                if (isAdmin) {
                    const matchedCoach = coachesList.find((c) => {
                        const clean = (c.full_name || '').replace(/[\s　]+/g, '')
                        return clean.length >= 2 && (evSummary.includes(clean) || evDescription.includes(clean) || evSummary.includes(c.full_name))
                    })
                    targetCoachId = matchedCoach?.id || matchedStudent?.coach_id || userId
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

        if (nextSyncToken) {
            await supabaseAdmin
                .from('app_configs')
                .upsert({
                    key: keys.syncTokenKey,
                    value: nextSyncToken,
                    description: `Google Calendar 双方向同期 syncToken (${userProfile.full_name || userId})`,
                    updated_at: new Date().toISOString(),
                }, { onConflict: 'key' })
        }

        await supabaseAdmin
            .from('app_configs')
            .upsert({
                key: keys.lastSyncKey,
                value: JSON.stringify({
                    syncedAt: new Date().toISOString(),
                    updatedCount: result.updatedCount,
                    deletedCount: result.deletedCount,
                    createdCount: result.createdCount,
                }),
                description: `Google Calendar 最終双方向同期結果 (${userProfile.full_name || userId})`,
                updated_at: new Date().toISOString(),
            }, { onConflict: 'key' })

        return { ...result, success: true }
    } catch (error: any) {
        console.error(`[syncUserGoogleCalendarToPortal] Error for user ${userId}:`, error)
        return { ...result, error: error.message || '同期中にエラーが発生しました' }
    }
}

/**
 * 指定ユーザー（コーチまたは管理者）のGoogle Calendar Push通知（events.watch）を登録
 */
export async function registerUserCalendarWatch(
    supabaseAdmin: any,
    userId: string
): Promise<{
    success: boolean
    channel?: WatchChannelInfo
    error?: string
}> {
    try {
        const refreshToken = await getCoachRefreshToken(supabaseAdmin, userId)
        if (!refreshToken) {
            return { success: false, error: 'Googleカレンダーが連携されていません' }
        }
        const { access_token: accessToken } = await refreshAccessToken(refreshToken)
        if (!accessToken) {
            return { success: false, error: 'アクセストークンの取得に失敗しました' }
        }

        const appUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://manager.swim-partners.com').replace(/\/$/, '')
        const webhookAddress = `${appUrl}/api/google/calendar-webhook`

        if (!webhookAddress.startsWith('https://')) {
            return { success: false, error: 'Webhook URLはHTTPS環境でのみ登録可能です' }
        }

        const keys = getUserSyncKeys(userId)

        let secret = ''
        const { data: secretRow } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', keys.watchSecretKey)
            .maybeSingle()

        if (secretRow?.value) {
            secret = secretRow.value
        } else {
            secret = randomBytes(24).toString('hex')
            await supabaseAdmin
                .from('app_configs')
                .upsert({
                    key: keys.watchSecretKey,
                    value: secret,
                    description: `Google Calendar Webhook 検証トークン (${userId})`,
                    updated_at: new Date().toISOString(),
                }, { onConflict: 'key' })
        }

        await stopUserCalendarWatch(supabaseAdmin, userId).catch(() => {})

        // channelId に userId を埋め込み、Webhook受信時に即座にユーザーを特定できるようにする
        const channelId = `sp-cal-${userId}-${randomBytes(4).toString('hex')}`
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
            console.error('[registerUserCalendarWatch] API Error:', data)
            return { success: false, error: data?.error?.message || 'Watch登録に失敗しました' }
        }

        const channelInfo: WatchChannelInfo = {
            channelId: data.id,
            resourceId: data.resourceId,
            expiration: Number(data.expiration || Date.now() + 7 * 24 * 60 * 60 * 1000),
            address: webhookAddress,
            userId,
        }

        await supabaseAdmin
            .from('app_configs')
            .upsert({
                key: keys.watchChannelKey,
                value: JSON.stringify(channelInfo),
                description: `Google Calendar Push通知チャンネル情報 (${userId})`,
                updated_at: new Date().toISOString(),
            }, { onConflict: 'key' })

        // ベースライン syncToken 確立
        await syncUserGoogleCalendarToPortal(supabaseAdmin, userId)

        return { success: true, channel: channelInfo }
    } catch (error: any) {
        console.error(`[registerUserCalendarWatch] Error for user ${userId}:`, error)
        return { success: false, error: error.message || 'Watch登録エラー' }
    }
}

/**
 * 指定ユーザーのGoogle Calendar Push通知チャンネルを停止
 */
export async function stopUserCalendarWatch(supabaseAdmin: any, userId: string): Promise<boolean> {
    try {
        const keys = getUserSyncKeys(userId)
        const { data: row } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', keys.watchChannelKey)
            .maybeSingle()

        if (!row?.value) return true

        const channel: WatchChannelInfo = JSON.parse(row.value)
        const refreshToken = await getCoachRefreshToken(supabaseAdmin, userId)
        if (refreshToken && channel.channelId && channel.resourceId) {
            const { access_token: accessToken } = await refreshAccessToken(refreshToken)
            if (accessToken) {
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
        }

        await supabaseAdmin
            .from('app_configs')
            .delete()
            .eq('key', keys.watchChannelKey)

        return true
    } catch (e) {
        console.error(`[stopUserCalendarWatch] Error for user ${userId}:`, e)
        return false
    }
}

/**
 * 指定ユーザーの双方向同期ステータスを取得
 */
export async function getUserCalendarSyncStatus(supabaseAdmin: any, userId: string): Promise<{
    watchActive: boolean
    watchExpiration: number | null
    lastSync: {
        syncedAt: string
        updatedCount: number
        deletedCount: number
        createdCount: number
    } | null
}> {
    const keys = getUserSyncKeys(userId)
    const [{ data: watchRow }, { data: syncRow }, { data: legacyWatch }, { data: legacySync }] = await Promise.all([
        supabaseAdmin.from('app_configs').select('value').eq('key', keys.watchChannelKey).maybeSingle(),
        supabaseAdmin.from('app_configs').select('value').eq('key', keys.lastSyncKey).maybeSingle(),
        supabaseAdmin.from('app_configs').select('value').eq('key', LEGACY_ADMIN_WATCH_CHANNEL_KEY).maybeSingle(),
        supabaseAdmin.from('app_configs').select('value').eq('key', LEGACY_ADMIN_LAST_SYNC_KEY).maybeSingle(),
    ])

    let watchActive = false
    let watchExpiration: number | null = null
    const rawWatch = watchRow?.value || legacyWatch?.value
    if (rawWatch) {
        try {
            const parsed: WatchChannelInfo = JSON.parse(rawWatch)
            if (!parsed.userId || parsed.userId === userId) {
                watchExpiration = parsed.expiration || null
                watchActive = !!(watchExpiration && watchExpiration > Date.now())
            }
        } catch {}
    }

    let lastSync = null
    const rawSync = syncRow?.value || (!watchRow?.value ? legacySync?.value : null)
    if (rawSync) {
        try {
            lastSync = JSON.parse(rawSync)
        } catch {}
    }

    return {
        watchActive,
        watchExpiration,
        lastSync,
    }
}

// ─── 後方互換用（管理者専用ラッパー） ──────────────────────────────────────────

async function getPrimaryAdminUserId(supabaseAdmin: any): Promise<string | null> {
    const { data } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('role', 'admin')
        .not('google_refresh_token', 'is', null)
        .limit(1)
        .maybeSingle()
    return data?.id || null
}

export async function syncAdminGoogleCalendarToPortal(
    supabaseAdmin: any,
    options?: { fullResync?: boolean }
): Promise<CalendarSyncResult> {
    const adminId = await getPrimaryAdminUserId(supabaseAdmin)
    if (!adminId) {
        return {
            success: false,
            updatedCount: 0,
            deletedCount: 0,
            createdCount: 0,
            skippedCount: 0,
            error: '管理者のGoogleカレンダーが連携されていません',
        }
    }
    return syncUserGoogleCalendarToPortal(supabaseAdmin, adminId, options)
}

export async function registerAdminCalendarWatch(supabaseAdmin: any) {
    const adminId = await getPrimaryAdminUserId(supabaseAdmin)
    if (!adminId) {
        return { success: false, error: '管理者のGoogleカレンダーが連携されていません' }
    }
    return registerUserCalendarWatch(supabaseAdmin, adminId)
}

export async function stopAdminCalendarWatch(supabaseAdmin: any) {
    const adminId = await getPrimaryAdminUserId(supabaseAdmin)
    if (!adminId) return false
    return stopUserCalendarWatch(supabaseAdmin, adminId)
}

export async function getAdminCalendarSyncStatus(supabaseAdmin: any) {
    const adminId = await getPrimaryAdminUserId(supabaseAdmin)
    if (!adminId) {
        return { watchActive: false, watchExpiration: null, lastSync: null }
    }
    return getUserCalendarSyncStatus(supabaseAdmin, adminId)
}
