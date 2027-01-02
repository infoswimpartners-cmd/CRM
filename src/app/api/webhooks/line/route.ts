import { NextRequest, NextResponse, after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendGoogleChatMessage } from '@/lib/google-chat'
import { 
    handleOfficialLineFollow, 
    handleOfficialLineUnfollow, 
    handleOfficialLineMessage,
    getStepLeadState,
    stopStepReminderForUser,
    resolveOfficialLineGoogleChatWebhookUrl,
    sendLinkedLeadWelcomeCardToOfficialLine,
} from '@/lib/line-step-reminders'
import { scheduleLazyConfirm30MinFollowup, stopTrialStepProgressForUser } from '@/lib/line-marketing-service'
import { getOfficialLineAccessTokenSync } from '@/lib/line-official-token'
import {
    getCoachLineAccessTokenByBotConfigId,
    verifyIncomingLineWebhookWithDb,
} from '@/lib/line-token-service'
import {
    formatLineMonitoringMessageText,
    recordAndNotifyCoachLineMessage,
    type CoachMessageMonitoringDeps,
} from '@/lib/line-webhook-monitoring'
import { markProposalCustomerLineReplied } from '@/lib/lead-proposal-dispatcher'
import { handleTrialProposalLinePostback } from '@/lib/line-trial-proposal-postback'
import { isRichMenuConsultPhrase } from '@/lib/line-consult-guards'
import {
    buildCoachChannelKey,
    buildLineChatAppUrl,
    recordNormalizedLineMessage,
    upsertNormalizedLineContact,
} from '@/lib/line-channel-store'
import { lineService } from '@/lib/line'
import {
    consumeCoachLineLinkCode,
    consumeCustomerLineLinkCode,
    getCoachPersonalLineLink,
    markCoachNotificationRead,
} from '@/lib/coach-notification-store'
import { notifyCoachCustomerConsultationMessage } from '@/lib/coach-notification-dispatcher'
import { buildCoachBoardUrl } from '@/lib/proposal-token'

const COACH_LINE_LINK_TEXT_REGEX =
    /^\s*コーチ(?:通知)?連携\s*[:：]\s*([A-Za-z0-9Ａ-Ｚａ-ｚ０-９\-]{4,16})\s*$/

const CUSTOMER_LINE_LINK_TEXT_REGEX =
    /^\s*(?:申込確認|申し込み確認|予約連携|申込連携)\s*[:：]\s*([A-Za-z0-9Ａ-Ｚａ-ｚ０-９\-]{4,16})\s*$/

/**
 * LINEユーザーの表示名を取得する関数
 */
async function getLineUserProfile(userId: string, accessToken: string): Promise<string | null> {
    if (!userId || !accessToken) return null
    try {
        const response = await fetch(`https://api.line.me/v2/bot/profile/${userId}`, {
            headers: {
                'Authorization': `Bearer ${accessToken}`
            }
        })
        if (response.ok) {
            const data = await response.json()
            return data.displayName || null
        }
    } catch (e) {
        console.error('[LINE Webhook] Failed to fetch profile:', e)
    }
    return null
}

/**
 * replyToken が有効な場合は Reply API を優先使用し、失敗・不在時は Push API にフォールバックする
 */
async function replyOrPushOfficialLine(params: {
    replyToken?: string | null
    lineUserId: string
    messages: Record<string, any>[]
    accessToken: string
}): Promise<boolean> {
    const cleanReplyToken = (params.replyToken || '').trim()
    if (
        cleanReplyToken &&
        cleanReplyToken !== '00000000000000000000000000000000' &&
        cleanReplyToken !== 'ffffffffffffffffffffffffffffffff'
    ) {
        try {
            const res = await fetch('https://api.line.me/v2/bot/message/reply', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${params.accessToken}`,
                },
                body: JSON.stringify({
                    replyToken: cleanReplyToken,
                    messages: params.messages.slice(0, 5),
                }),
            })
            if (res.ok) return true
        } catch (err) {
            console.warn('[LINE Webhook] Reply API failed, falling back to Push:', err)
        }
    }
    return lineService.pushMessages(params.lineUserId, params.messages, params.accessToken)
}

/**
 * 進行中リード（新規 / 募集開始 / 日程相談中）を持つ顧客からの公式LINEメッセージを相談スレッドに記録し、日程相談中の担当コーチへ即時転送する
 */
async function syncOfficialLineActiveLeadConsultationMessage(params: {
    supabase: ReturnType<typeof createAdminClient>
    lineUserId: string
    messageText: string
    displayName?: string | null
}): Promise<void> {
    if (isRichMenuConsultPhrase(params.messageText)) return
    try {
        const { data: activeLead } = await params.supabase
            .from('leads')
            .select('*')
            .eq('line_user_id', params.lineUserId)
            .in('status', ['新規', '募集開始', '日程相談中'])
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()

        if (!activeLead?.id) return

        await params.supabase
            .from('lead_proposal_events')
            .insert({
                lead_id: activeLead.id,
                actor_type: 'customer',
                actor_id: params.lineUserId,
                event_type: 'consultation_message',
                payload: {
                    sender_role: 'customer',
                    sender_name: activeLead.name || params.displayName || 'お客様',
                    message: params.messageText,
                    source: 'official_line',
                },
            })
            .then(
                () => {},
                (evErr: unknown) =>
                    console.warn(
                        '[LINE Webhook] Failed to record consultation_message event:',
                        evErr
                    )
            )

        if (activeLead.status === '日程相談中' && activeLead.assigned_coach_id) {
            await notifyCoachCustomerConsultationMessage({
                coachId: String(activeLead.assigned_coach_id),
                lead: activeLead,
                message: params.messageText,
                isBroadcastUpdate: false,
            }).catch((fwdErr) => {
                console.warn(
                    '[LINE Webhook] Failed to forward Official LINE message to assigned coach:',
                    fwdErr
                )
            })
        }
    } catch (leadSyncErr) {
        console.warn('[LINE Webhook] Active lead consultation sync warning:', leadSyncErr)
    }
}

export async function POST(req: NextRequest) {
    try {
        const rawBody = await req.text()
        const signature = req.headers.get('x-line-signature') || ''
        let body: any
        try {
            body = JSON.parse(rawBody)
        } catch {
            return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 })
        }
        const events = body.events || []
        const destination = body.destination || '' // LINE BotのボットID

        // 管理者特権Supabaseクライアント作成
        const supabase = createAdminClient()

        // コーチボット宛てメッセージの全件記録・全件Google Chat通知用依存オブジェクト
        const monitoringDeps: CoachMessageMonitoringDeps = {
            insertMonitoringLog: async (record) => {
                const { error: insertError } = await supabase
                    .from('line_monitoring_logs')
                    .insert(record)
                if (insertError) {
                    throw new Error(insertError.message)
                }
            },
            cleanupOldMonitoringLogs: async (beforeIso) => {
                const { error: deleteError } = await supabase
                    .from('line_monitoring_logs')
                    .delete()
                    .lt('detected_at', beforeIso)
                if (deleteError) {
                    throw new Error(deleteError.message)
                }
            },
            resolveGoogleChatTarget: async () => {
                let webhookUrl: string | null = null
                let enabled = true

                const { data: adminTrigger } = await supabase
                    .from('email_triggers')
                    .select('google_chat_webhook_url, google_chat_enabled')
                    .eq('id', 'line_schedule_detected')
                    .maybeSingle()

                if (adminTrigger) {
                    webhookUrl = adminTrigger.google_chat_webhook_url
                    enabled = adminTrigger.google_chat_enabled !== false
                }

                if (!webhookUrl) {
                    const { data: defaultWebhook } = await supabase
                        .from('google_chat_webhooks')
                        .select('webhook_url')
                        .ilike('space_name', '%日程調整%')
                        .eq('active', true)
                        .limit(1)
                        .maybeSingle()

                    if (defaultWebhook) {
                        webhookUrl = defaultWebhook.webhook_url
                    }
                }

                return { webhookUrl, enabled }
            },
            resolveCoachName: async (targetCoachId) => {
                if (!targetCoachId) return '不明なコーチ'
                const { data: coachProfile } = await supabase
                    .from('profiles')
                    .select('full_name')
                    .eq('id', targetCoachId)
                    .single()
                return coachProfile?.full_name || '不明なコーチ'
            },
            sendGoogleChat: async (webhookUrl, message) => {
                await sendGoogleChatMessage(webhookUrl, message)
            },
        }

        // 1. 署名検証（即時 Fail-Closed・共有シークレット廃止・コーチ別暗号化シークレットで定数時間比較）
        const officialChannelSecret = process.env.LINE_CHANNEL_SECRET?.trim() || ''
        const verification = await verifyIncomingLineWebhookWithDb({
            rawBody,
            signature,
            destination,
            officialChannelSecret,
        })
        if (!verification.ok) {
            console.error('[LINE Webhook] Signature verification failed:', verification.reason)
            return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
        }

        // 案B: LINE Webhook受信のついでに、前回チェックから3分以上経過していれば
        // Next.js after() で確認画面離脱30分後フォローをバックグラウンド消化（Webhookレスポンス速度を維持）
        scheduleLazyConfirm30MinFollowup({}, after)

        if (events.length === 0) {
            return NextResponse.json({ message: 'No events' })
        }

        // 2. 署名検証済みボット情報＆15分ステートレストークン（未移行時は既存長期トークン併用）を解決
        const isOfficialBot = verification.isOfficial
        let coachId: string | null = null
        let botConfigId: string | null = null
        let botName = isOfficialBot ? '公式LINE' : 'LINEボット'
        let gchatWebhookId: string | null = null
        let coachAccessToken: string | null = null

        if (!isOfficialBot && verification.bot) {
            coachId = verification.bot.coachId
            botConfigId = verification.bot.botConfigId
            botName = verification.bot.botName
            gchatWebhookId = verification.bot.gchatWebhookId
            try {
                const resolvedToken = await getCoachLineAccessTokenByBotConfigId(verification.bot.botConfigId)
                coachAccessToken = resolvedToken?.accessToken || null
            } catch (tokenErr) {
                console.error('[LINE Webhook] Failed to resolve coach access token:', tokenErr)
            }
        }

        for (const event of events) {
            const lineUserId = event.source?.userId

            // A. 友だち追加イベント (follow)
            if (event.type === 'follow' && lineUserId) {
                console.log(`[LINE Webhook] Follow event received from user: ${lineUserId}, destination: ${destination}`)
                try {
                    const activeAccessToken = coachAccessToken || getOfficialLineAccessTokenSync()
                    const displayName = await getLineUserProfile(lineUserId, activeAccessToken)
                    
                    // 1. 行動アクティビティログへ記録
                    const {
                        recordUserActivity,
                        addTagToUser,
                        linkRecentLineCtaClickToUser,
                        STANDARD_TAGS,
                    } = await import('@/lib/line-tracking-service')
                    await recordUserActivity({
                        lineUserId,
                        displayName,
                        activityType: 'follow',
                        activityTitle: '公式LINEを友だち追加しました',
                        activityDetail: `ボット: ${botName} (${destination || '公式'})`,
                        metadata: { destination, bot_name: botName }
                    })

                    // 1.5. 直前の /go/line クリック（GA4 client_id / UTM / LP）をこの LINE ユーザーに紐付け（非ブロッキング）
                    await linkRecentLineCtaClickToUser(lineUserId).catch((linkErr) => {
                        console.warn('[LINE Webhook] Failed to link recent line_cta attribution:', linkErr)
                    })

                    // 2. 友だち追加のみタグ (friend_only) を付与
                    await addTagToUser(lineUserId, STANDARD_TAGS.FRIEND_ONLY, {
                        category: 'status',
                        displayName: displayName || undefined,
                        metadata: { followed_at: new Date().toISOString() }
                    })

                    // 3. 個別チャット履歴へシステムメッセージとして記録
                    const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                    await recordLineChatMessage({
                        lineUserId,
                        displayName,
                        direction: 'inbound',
                        senderType: 'system_auto',
                        messageType: 'text',
                        messageText: '【公式LINEを友だち追加しました】',
                        senderLabel: displayName ? `${displayName} (友だち追加)` : '公式LINE友だち追加',
                        isRead: true,
                        status: 'received',
                    })

                    if (isOfficialBot) {
                        await handleOfficialLineFollow(lineUserId, displayName)
                    }

                    // Phase 1 デュアルライト: 正規テーブルへフォロー状態とシステムメッセージを保存（非ブロッキング）
                    await upsertNormalizedLineContact({
                        isOfficialBot,
                        botConfigId,
                        coachId,
                        destination,
                        botName,
                        lineUserId,
                        displayName,
                        followStatus: 'following',
                    })
                    if (!isOfficialBot) {
                        await recordNormalizedLineMessage({
                            isOfficialBot: false,
                            botConfigId,
                            coachId,
                            destination,
                            botName,
                            lineUserId,
                            displayName,
                            direction: 'inbound',
                            senderType: 'system_auto',
                            messageType: 'system',
                            messageText: '【公式LINEを友だち追加しました】',
                            senderLabel: displayName ? `${displayName} (友だち追加)` : '友だち追加',
                            isRead: true,
                            status: 'received',
                        })
                    }
                } catch (followErr) {
                    console.error('[LINE Webhook] Error in follow monitoring handler:', followErr)
                }
                continue
            }

            // B. ブロック（友だち解除）イベント (unfollow)
            if (event.type === 'unfollow' && lineUserId) {
                console.log(`[LINE Webhook] Unfollow event received from user: ${lineUserId}`)
                try {
                    // 1. 行動アクティビティログへ記録
                    const { recordUserActivity } = await import('@/lib/line-tracking-service')
                    await recordUserActivity({
                        lineUserId,
                        activityType: 'unfollow',
                        activityTitle: '公式LINEをブロック（友だち解除）しました',
                        activityDetail: `ボット: ${botName}`,
                        metadata: { destination, bot_name: botName }
                    })

                    // 2. 個別チャット履歴へシステムメッセージとして記録
                    const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                    await recordLineChatMessage({
                        lineUserId,
                        direction: 'inbound',
                        senderType: 'system_auto',
                        messageType: 'text',
                        messageText: '【公式LINEをブロック（友だち解除）しました】',
                        senderLabel: 'ブロック検知',
                        isRead: true,
                        status: 'received',
                    })

                    if (isOfficialBot) {
                        await handleOfficialLineUnfollow(lineUserId)
                    }

                    // Phase 1 デュアルライト: 正規テーブルのフォロー解除状態を更新（非ブロッキング）
                    await upsertNormalizedLineContact({
                        isOfficialBot,
                        botConfigId,
                        coachId,
                        destination,
                        botName,
                        lineUserId,
                        followStatus: 'unfollowed',
                    })
                } catch (unfollowErr) {
                    console.error('[LINE Webhook] Error in unfollow monitoring handler:', unfollowErr)
                }
                continue
            }

            // B-2. リッチメニュー・ボタン等のタップイベント (postback)
            if (event.type === 'postback' && lineUserId) {
                try {
                    const postbackData = event.postback?.data || ''
                    const postbackParams = event.postback?.params || null
                    const activeAccessToken = coachAccessToken || getOfficialLineAccessTokenSync()

                    // 公式LINE上のコーチ個人通知「確認済みにする」ポストバック処理
                    if (isOfficialBot && postbackData.includes('action=coach_notif_ack')) {
                        const qs = new URLSearchParams(postbackData)
                        if (qs.get('action') === 'coach_notif_ack') {
                            const nid = (qs.get('nid') || '').trim()
                            const cid = (qs.get('cid') || '').trim()
                            if (nid && cid) {
                                const linked = await getCoachPersonalLineLink(cid)
                                if (linked?.lineUserId === lineUserId) {
                                    await markCoachNotificationRead(cid, nid)
                                    await replyOrPushOfficialLine({
                                        replyToken: event.replyToken,
                                        lineUserId,
                                        accessToken: activeAccessToken,
                                        messages: [
                                            {
                                                type: 'text',
                                                text: '✅ 通知を確認済みにしました',
                                            },
                                        ],
                                    })
                                    continue
                                }
                            }
                        }
                    }

                    const displayName = await getLineUserProfile(lineUserId, activeAccessToken)

                    console.log(`[LINE Webhook] Postback event: ${postbackData} from ${lineUserId}`)

                    // 体験レッスン日程候補のLINE画面上選択（選択→確認→確定／選び直し）
                    if (isOfficialBot && postbackData.startsWith('lp_')) {
                        const pbRes = await handleTrialProposalLinePostback({
                            postbackData,
                            lineUserId,
                            replyToken: event.replyToken || null,
                            displayName,
                            supabaseAdmin: supabase,
                        })
                        if (pbRes.handled) {
                            const { recordUserActivity } = await import('@/lib/line-tracking-service')
                            await recordUserActivity({
                                lineUserId,
                                displayName,
                                activityType: 'postback',
                                activityTitle: 'LINE画面上で体験日程を選択しました',
                                activityDetail: pbRes.summaryText || '体験日程候補操作',
                                metadata: {
                                    action: pbRes.action,
                                    bot_name: botName,
                                },
                            })
                            const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                            await recordLineChatMessage({
                                lineUserId,
                                displayName,
                                direction: 'inbound',
                                senderType: 'user',
                                messageType: 'text',
                                messageText: `【LINE日程選択操作】${pbRes.summaryText || pbRes.action || '操作'}`,
                                senderLabel: displayName ? `${displayName} (操作)` : 'LINE日程選択',
                                isRead: pbRes.action === 'confirm' || pbRes.action === 'pick',
                                status: 'received',
                            })
                            continue
                        }
                    }

                    // 1. 行動アクティビティログへ記録
                    const { recordUserActivity } = await import('@/lib/line-tracking-service')
                    await recordUserActivity({
                        lineUserId,
                        displayName,
                        activityType: 'postback',
                        activityTitle: 'リッチメニュー・ボタンをタップしました',
                        activityDetail: postbackData || 'ボタンタップ（パラメータなし）',
                        metadata: {
                            data: postbackData,
                            params: postbackParams,
                            bot_name: botName
                        }
                    })

                    // 2. 個別チャット履歴へシステムメッセージとして記録
                    const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                    await recordLineChatMessage({
                        lineUserId,
                        displayName,
                        direction: 'inbound',
                        senderType: 'user',
                        messageType: 'text',
                        messageText: `【ボタンタップ】${postbackData}`,
                        senderLabel: displayName ? `${displayName} (操作)` : 'ボタンタップ',
                        isRead: false,
                        status: 'received',
                    })
                } catch (postbackErr) {
                    console.error('[LINE Webhook] Error in postback monitoring handler:', postbackErr)
                }
                continue
            }

            // C-0. スタンプ・画像等の非テキストメッセージも1対1チャット履歴および行動監視ログに記録
            if (event.type === 'message' && event.message && event.message.type !== 'text' && lineUserId) {
                const activeAccessToken = coachAccessToken || getOfficialLineAccessTokenSync()
                let nonTextDisplayName: string | null = null
                const labelText = formatLineMonitoringMessageText(event.message)
                try {
                    nonTextDisplayName = await getLineUserProfile(lineUserId, activeAccessToken)
                    const msgType = event.message.type === 'sticker' ? 'sticker' : event.message.type === 'image' ? 'image' : 'text'
                    const nonTextSenderLabel = isOfficialBot
                        ? (nonTextDisplayName || '公式LINEユーザー')
                        : (nonTextDisplayName ? `${nonTextDisplayName} (${botName})` : `顧客 (${botName})`)

                    // 行動監視アクティビティログへ記録
                    const { recordUserActivity } = await import('@/lib/line-tracking-service')
                    await recordUserActivity({
                        lineUserId,
                        displayName: nonTextDisplayName,
                        activityType: event.message.type === 'sticker' ? 'message_sticker' : 'message_media',
                        activityTitle: event.message.type === 'sticker' ? 'スタンプを送信しました' : `${event.message.type}を送信しました`,
                        activityDetail: labelText,
                        metadata: { messageType: event.message.type, messageId: event.message.id }
                    })

                    const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                    await recordLineChatMessage({
                        lineUserId,
                        displayName: nonTextDisplayName,
                        direction: 'inbound',
                        senderType: 'user',
                        messageType: msgType,
                        messageText: labelText,
                        senderLabel: nonTextSenderLabel,
                        isRead: false,
                        status: 'received',
                        metadata: {
                            is_official_bot: isOfficialBot,
                            bot_name: botName,
                            messageType: event.message.type,
                        },
                    })

                    // 公式LINE宛にスタンプ・画像等が送られた場合もやり取り開始とみなしステップ配信および日程提案リマインドを即時停止する
                    if (isOfficialBot) {
                        try {
                            await markProposalCustomerLineReplied(lineUserId, supabase)
                        } catch (propStopErr) {
                            console.warn('[LINE Webhook] Failed to stop proposal reminder on non-text message:', propStopErr)
                        }
                        try {
                            await stopTrialStepProgressForUser({
                                lineUserId,
                                reason: 'stopped_by_user_reply',
                            })
                        } catch (trialStopErr) {
                            console.warn('[LINE Webhook] Failed to stop trial step progress on non-text message:', trialStopErr)
                        }
                        try {
                            const stepState = await getStepLeadState(lineUserId)
                            if (stepState && (stepState.step_stage >= 0 || stepState.status === 'friend_only')) {
                                await stopStepReminderForUser(lineUserId, 'inquired')
                            }
                        } catch (leadStopErr) {
                            console.warn('[LINE Webhook] Failed to stop lead step reminder on non-text message:', leadStopErr)
                        }
                    }
                } catch (nonTextErr) {
                    console.warn('[LINE Webhook] Non-text chat history record warning:', nonTextErr)
                }

                // コーチボット宛ての非テキストメッセージは監視ログ記録＋Google Chat通知＋正規テーブルへデュアルライト
                if (!isOfficialBot) {
                    const nonTextDirection = event.source?.type === 'user' ? 'customer_to_coach' : 'coach_to_customer'
                    await recordNormalizedLineMessage({
                        isOfficialBot: false,
                        botConfigId,
                        coachId,
                        destination,
                        botName,
                        lineUserId,
                        displayName: nonTextDisplayName,
                        lineMessageId: event.message.id || null,
                        direction: nonTextDirection === 'customer_to_coach' ? 'inbound' : 'outbound',
                        senderType: nonTextDirection === 'customer_to_coach' ? 'user' : 'coach',
                        messageType: event.message.type || 'text',
                        messageText: labelText,
                        senderLabel: nonTextDisplayName || '顧客メッセージ',
                        isRead: false,
                        status: 'received',
                        rawPayload: {
                            messageType: event.message.type,
                            messageId: event.message.id || null,
                        },
                    })
                    await recordAndNotifyCoachLineMessage(
                        {
                            isOfficialBot,
                            coachId,
                            botName,
                            lineUserId,
                            displayName: nonTextDisplayName,
                            direction: nonTextDirection,
                            message: event.message,
                            chatUrl: buildLineChatAppUrl({
                                channel: botConfigId ? buildCoachChannelKey(botConfigId) : undefined,
                                user: lineUserId || undefined,
                            }),
                        },
                        monitoringDeps
                    )
                }
            }

            // C. テキストメッセージイベント
            if (event.type === 'message' && event.message && event.message.type === 'text') {
                const messageText = event.message.text
                const direction = event.source.type === 'user' ? 'customer_to_coach' : 'coach_to_customer'
                const activeAccessToken = coachAccessToken || getOfficialLineAccessTokenSync()
                const displayName = lineUserId ? await getLineUserProfile(lineUserId, activeAccessToken) : null

                // 事務局公式LINE宛ての「コーチ通知連携:<code>」（または「コーチ連携:<code>」）コマンド処理
                if (isOfficialBot && lineUserId && direction === 'customer_to_coach') {
                    const linkMatch = COACH_LINE_LINK_TEXT_REGEX.exec(messageText || '')
                    if (linkMatch && linkMatch[1]) {
                        try {
                            const linkResult = await consumeCoachLineLinkCode(
                                linkMatch[1],
                                lineUserId,
                                displayName
                            )
                            if (linkResult.ok && linkResult.coachId) {
                                const boardUrl = buildCoachBoardUrl({
                                    coachId: linkResult.coachId,
                                })
                                const coachLabel = linkResult.coachName || 'コーチ'
                                const confirmFlex: Record<string, any> = {
                                    type: 'flex',
                                    altText: `✅ ${coachLabel} コーチの個人LINE通知連携が完了しました`,
                                    contents: {
                                        type: 'bubble',
                                        size: 'mega',
                                        header: {
                                            type: 'box',
                                            layout: 'vertical',
                                            backgroundColor: '#059669',
                                            paddingAll: '4px',
                                            contents: [{ type: 'filler' }],
                                        },
                                        body: {
                                            type: 'box',
                                            layout: 'vertical',
                                            paddingAll: '20px',
                                            contents: [
                                                {
                                                    type: 'text',
                                                    text: 'SWIM PARTNERS COACH',
                                                    size: 'xxs',
                                                    color: '#059669',
                                                    weight: 'bold',
                                                },
                                                {
                                                    type: 'text',
                                                    text: '✅ 個人LINE通知連携が完了しました',
                                                    size: 'md',
                                                    color: '#0F172A',
                                                    weight: 'bold',
                                                    margin: 'xs',
                                                    wrap: true,
                                                },
                                                {
                                                    type: 'text',
                                                    text: `${coachLabel} コーチ専用の案件・確定・キャンセル通知をこのLINEへお届けします（ポータルへのログイン不要で操作できます）。`,
                                                    size: 'xs',
                                                    color: '#475569',
                                                    margin: 'md',
                                                    wrap: true,
                                                },
                                            ],
                                        },
                                        footer: {
                                            type: 'box',
                                            layout: 'vertical',
                                            paddingTop: '0px',
                                            paddingBottom: '18px',
                                            paddingStart: '20px',
                                            paddingEnd: '20px',
                                            contents: [
                                                {
                                                    type: 'box',
                                                    layout: 'vertical',
                                                    backgroundColor: '#059669',
                                                    cornerRadius: '8px',
                                                    paddingAll: '12px',
                                                    action: {
                                                        type: 'uri',
                                                        label: '通知・案件ボードを開く',
                                                        uri: boardUrl,
                                                    },
                                                    contents: [
                                                        {
                                                            type: 'text',
                                                            text: '🗂 マイ通知・案件ボードを開く（ログイン不要）',
                                                            color: '#FFFFFF',
                                                            size: 'sm',
                                                            weight: 'bold',
                                                            align: 'center',
                                                            wrap: true,
                                                        },
                                                    ],
                                                },
                                            ],
                                        },
                                    },
                                }

                                await replyOrPushOfficialLine({
                                    replyToken: event.replyToken,
                                    lineUserId,
                                    accessToken: activeAccessToken,
                                    messages: [confirmFlex],
                                })
                            } else {
                                await replyOrPushOfficialLine({
                                    replyToken: event.replyToken,
                                    lineUserId,
                                    accessToken: activeAccessToken,
                                    messages: [
                                        {
                                            type: 'text',
                                            text: '⚠️ 連携コードが無効か、有効期限（30分）が切れています。\nお手数ですが、通知・案件ボード（またはコーチ画面）の「個人LINE通知連携」からもう一度連携ボタンを押してください。',
                                        },
                                    ],
                                })
                            }
                        } catch (linkErr) {
                            console.error('[LINE Webhook] Coach link code error:', linkErr)
                        }
                        continue
                    }

                    // 顧客のWeb直接申込→公式LINE 1タップ連携コマンド（「申込確認:<code>」）処理
                    const customerLinkMatch = CUSTOMER_LINE_LINK_TEXT_REGEX.exec(messageText || '')
                    if (customerLinkMatch && customerLinkMatch[1]) {
                        try {
                            const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                            await recordLineChatMessage({
                                lineUserId,
                                displayName,
                                direction: 'inbound',
                                senderType: 'user',
                                messageType: 'text',
                                messageText,
                                senderLabel: displayName || '公式LINEユーザー',
                                isRead: true,
                                status: 'received',
                                metadata: {
                                    is_official_bot: true,
                                    is_customer_link_command: true,
                                },
                            }).catch(() => {})

                            const linkRes = await consumeCustomerLineLinkCode(
                                customerLinkMatch[1],
                                lineUserId,
                                displayName
                            )
                            if (linkRes.ok && linkRes.leadId) {
                                try {
                                    const { addTagToUser, removeTagFromUser, STANDARD_TAGS } =
                                        await import('@/lib/line-tracking-service')
                                    await addTagToUser(lineUserId, STANDARD_TAGS.FORM_APPLIED, {
                                        category: 'status',
                                        displayName: displayName || undefined,
                                        studentId: linkRes.studentId || undefined,
                                    })
                                    await removeTagFromUser(lineUserId, STANDARD_TAGS.FRIEND_ONLY)
                                } catch {
                                    // タグ更新失敗は非ブロッキング
                                }

                                await sendLinkedLeadWelcomeCardToOfficialLine({
                                    leadId: linkRes.leadId,
                                    lineUserId,
                                    replyToken: event.replyToken || null,
                                })
                            } else {
                                await replyOrPushOfficialLine({
                                    replyToken: event.replyToken,
                                    lineUserId,
                                    accessToken: activeAccessToken,
                                    messages: [
                                        {
                                            type: 'text',
                                            text: 'お申し込み確認コードが見つからないか、有効期限が切れております。\nこのまま「お申し込み時のお名前（フルネーム）」を1通お送りいただくと、自動で体験予約と連携いたします。',
                                        },
                                    ],
                                })
                            }
                        } catch (custLinkErr) {
                            console.error('[LINE Webhook] Customer link code error:', custLinkErr)
                        }
                        continue
                    }
                }

                // 行動監視アクティビティログへ記録
                if (lineUserId && direction === 'customer_to_coach') {
                    try {
                        const { recordUserActivity } = await import('@/lib/line-tracking-service')
                        await recordUserActivity({
                            lineUserId,
                            displayName,
                            activityType: 'message_text',
                            activityTitle: 'メッセージを送信しました',
                            activityDetail: messageText,
                            metadata: {
                                messageId: event.message.id,
                                is_richmenu_consult: isOfficialBot && isRichMenuConsultPhrase(messageText),
                            }
                        })
                    } catch (actErr) {
                        console.warn('[LINE Webhook] Activity record error for message:', actErr)
                    }
                }

                // 事務局公式LINE宛てのメッセージの場合、ステップ配信および日程提案リマインドを即時停止＆管理者通知（内部でチャット履歴にも保存）
                if (isOfficialBot && lineUserId && direction === 'customer_to_coach') {
                    await markProposalCustomerLineReplied(lineUserId, supabase).catch((propStopErr) => {
                        console.warn('[LINE Webhook] Failed to stop proposal reminder on text message:', propStopErr)
                    })
                    const msgHandleRes = await handleOfficialLineMessage(
                        lineUserId,
                        messageText,
                        displayName,
                        {
                            skipGoogleChatNotify: true,
                            replyToken: event.replyToken || null,
                        }
                    )
                    const autoLinkedLeadId =
                        msgHandleRes && typeof msgHandleRes === 'object'
                            ? msgHandleRes.autoLinkedLeadId || null
                            : null

                    // キーワード自動返信（事務局公式LINEのみ・お名前自動連携で既にreplyTokenを使用した場合はスキップ）
                    let autoReplySent = Boolean(autoLinkedLeadId)
                    let autoReplyRuleName: string | undefined = autoLinkedLeadId
                        ? 'Web申込お名前自動連携'
                        : undefined
                    if (isOfficialBot && lineUserId && direction === 'customer_to_coach' && !autoLinkedLeadId) {
                        await syncOfficialLineActiveLeadConsultationMessage({
                            supabase,
                            lineUserId,
                            messageText,
                            displayName,
                        })
                        try {
                            const { processOfficialLineKeywordAutoReply } = await import('@/lib/line-auto-reply-service')
                            const autoReplyRes = await processOfficialLineKeywordAutoReply({
                                lineUserId,
                                messageText,
                                displayName,
                                replyToken: event.replyToken || null,
                            })
                            autoReplySent = Boolean(autoReplyRes.sent)
                            autoReplyRuleName = autoReplyRes.ruleName
                        } catch (autoReplyErr) {
                            console.warn('[LINE Webhook] Keyword auto-reply error:', autoReplyErr)
                        }
                    }

                    // バックグラウンドでAI返信下書きを事前作成し、Google Chatへ受信内容＋下書き＋承認ボタン付きカードを通知（無断自動送信なし）
                    const draftUserId = lineUserId
                    const draftText = messageText
                    const draftMessageId = event.message?.id || null
                    const draftDisplayName = displayName
                    const wasAutoReplySent = autoReplySent
                    const sentRuleName = autoReplyRuleName
                    after(async () => {
                        let createdDraft = null
                        if (!wasAutoReplySent) {
                            try {
                                const { preGenerateOfficialLineReplyDraft } = await import('@/lib/line-auto-reply-service')
                                createdDraft = await preGenerateOfficialLineReplyDraft({
                                    lineUserId: draftUserId,
                                    messageText: draftText,
                                    messageId: draftMessageId,
                                    displayName: draftDisplayName,
                                })
                            } catch (draftErr) {
                                console.warn('[LINE Webhook] Pre-generate reply draft error:', draftErr)
                            }
                        }

                        try {
                            const webhookUrl = await resolveOfficialLineGoogleChatWebhookUrl()
                            if (!webhookUrl) return

                            const { buildOfficialLineInquiryGChatCard } = await import('@/lib/line-reply-draft-gchat-card')
                            const { buildLineReplyDraftApprovalUrl } = await import('@/lib/line-reply-draft-token')

                            let approveUrl: string | null = null
                            let dismissUrl: string | null = null
                            if (createdDraft?.draftId) {
                                try {
                                    approveUrl = buildLineReplyDraftApprovalUrl({
                                        lineUserId: draftUserId,
                                        draftId: createdDraft.draftId,
                                        mode: 'approve',
                                    })
                                    dismissUrl = buildLineReplyDraftApprovalUrl({
                                        lineUserId: draftUserId,
                                        draftId: createdDraft.draftId,
                                        mode: 'dismiss',
                                    })
                                } catch (tokenErr) {
                                    console.warn('[LINE Webhook] Failed to sign reply draft approval URL:', tokenErr)
                                }
                            }

                            const statusNote = wasAutoReplySent
                                ? `自動ステップ配信を停止し、キーワード自動返信（${sentRuleName || '承認済みルール'}）で一次応答しました。`
                                : createdDraft
                                  ? '自動ステップ配信を停止し、ステータスを「問い合わせ・相談中」に更新しました。AI返信下書きは未送信です。'
                                  : '自動ステップ配信を停止し、ステータスを「問い合わせ・相談中」に更新しました。'

                            const cardsV2 = buildOfficialLineInquiryGChatCard({
                                customerName: draftDisplayName || createdDraft?.customerName || '公式LINEユーザー',
                                lineUserId: draftUserId,
                                messageText: draftText,
                                statusNote,
                                chatUrl: buildLineChatAppUrl({ channel: 'official', user: draftUserId }),
                                draft: createdDraft,
                                approveUrl,
                                dismissUrl,
                            })

                            await sendGoogleChatMessage(webhookUrl, undefined, undefined, cardsV2)
                        } catch (notifyErr) {
                            console.warn('[LINE Webhook] Google Chat inquiry card notify error:', notifyErr)
                        }
                    })
                } else if (lineUserId && direction === 'customer_to_coach') {
                    // 公式ボット以外の顧客メッセージも1対1チャット履歴へ保存
                    try {
                        const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                        await recordLineChatMessage({
                            lineUserId,
                            displayName,
                            direction: 'inbound',
                            senderType: 'user',
                            messageType: 'text',
                            messageText,
                            senderLabel: displayName ? `${displayName} (${botName})` : `顧客 (${botName})`,
                            isRead: false,
                            status: 'received',
                            metadata: {
                                is_official_bot: false,
                                bot_name: botName,
                            },
                        })
                    } catch (chatRecErr) {
                        console.warn('[LINE Webhook] Chat history record warning:', chatRecErr)
                    }
                }

                // 3. コーチボット宛てはキーワード条件・マージ抑制なしで全件記録＆Google Chat通知＋正規テーブルへデュアルライト
                // （事務局公式ボット宛ては handleOfficialLineMessage 側の通知・デュアルライトのみとし、二重処理を防止）
                if (!isOfficialBot) {
                    if (lineUserId) {
                        await recordNormalizedLineMessage({
                            isOfficialBot: false,
                            botConfigId,
                            coachId,
                            destination,
                            botName,
                            lineUserId,
                            displayName,
                            lineMessageId: event.message.id || null,
                            direction: direction === 'customer_to_coach' ? 'inbound' : 'outbound',
                            senderType: direction === 'customer_to_coach' ? 'user' : 'coach',
                            messageType: 'text',
                            messageText,
                            senderLabel: displayName || (direction === 'customer_to_coach' ? '顧客メッセージ' : '担当コーチLINE'),
                            isRead: false,
                            status: 'received',
                            rawPayload: {
                                messageId: event.message.id || null,
                            },
                        })
                    }
                    await recordAndNotifyCoachLineMessage(
                        {
                            isOfficialBot,
                            coachId,
                            botName,
                            lineUserId,
                            displayName,
                            direction,
                            message: event.message,
                            chatUrl: buildLineChatAppUrl({
                                channel: botConfigId ? buildCoachChannelKey(botConfigId) : undefined,
                                user: lineUserId || undefined,
                            }),
                        },
                        monitoringDeps
                    )
                }
            }
        }

        return NextResponse.json({ message: 'Success' })
    } catch (e: any) {
        console.error('[LINE Webhook] Internal server error:', e)
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
}
