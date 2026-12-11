import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { authenticateMuseOrAdmin } from '@/lib/muse-api-auth'
import {
    provisionCoachGoogleChatSpaces,
    provisionCoachLineAccount,
    updateCoachRankByProvisioning,
} from '@/lib/coach-provisioning'

/**
 * POST /api/admin/coaches/[id]/provision
 * 【管理者・ミュース専用】コーチの初期セットアップ（報酬ランク・Google Chat 2スペース・LINE 3項目＆自動通知）を一括実行する
 */
export async function POST(
    req: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await authenticateMuseOrAdmin(req)
    if (!auth.authorized || !auth.actorType) {
        return NextResponse.json(
            { success: false, error: auth.error || 'Unauthorized' },
            { status: auth.statusCode || 401 }
        )
    }

    const { id: coachId } = await context.params
    if (!coachId || !/^[0-9a-f-]{32,40}$/i.test(coachId)) {
        return NextResponse.json({ success: false, error: 'コーチIDが不正です。' }, { status: 400 })
    }

    let body: any
    try {
        body = await req.json()
    } catch {
        return NextResponse.json({ success: false, error: 'JSONボディが不正です。' }, { status: 400 })
    }

    const results: Record<string, unknown> = {}
    let hasAnyAction = false
    let hasError = false

    // 1. 報酬ランク設定
    if (body && Object.prototype.hasOwnProperty.call(body, 'overrideCoachRank')) {
        hasAnyAction = true
        const rankRes = await updateCoachRankByProvisioning({
            coachId,
            overrideCoachRank: body.overrideCoachRank,
            actorType: auth.actorType,
            actorId: auth.actorId,
        })
        results.rank = rankRes
        if (!rankRes.success) hasError = true
    }

    // 2. Google Chat 2スペース自動作成＆招待
    if (body?.googleChat && typeof body.googleChat === 'object') {
        hasAnyAction = true
        const gchat = body.googleChat
        if (gchat.createSpace !== false || gchat.approveGlobalInvite === true) {
            const chatRes = await provisionCoachGoogleChatSpaces({
                coachId,
                actorType: auth.actorType,
                actorId: auth.actorId,
                googleChatEmailOverride:
                    typeof gchat.googleChatEmail === 'string' ? gchat.googleChatEmail : null,
                approveGlobalInvite: gchat.approveGlobalInvite === true,
            })
            results.googleChat = chatRes
            if (!chatRes.success) hasError = true
        }
    }

    // 3. LINE 3項目登録（Bot情報自動取得・Webhook設定＆検証・Chat紐付け・自動通知）
    if (body?.line && typeof body.line === 'object') {
        hasAnyAction = true
        const line = body.line
        const lineRes = await provisionCoachLineAccount({
            coachId,
            channelId: typeof line.channelId === 'string' ? line.channelId : null,
            channelAccessToken:
                typeof line.channelAccessToken === 'string' ? line.channelAccessToken : null,
            lineFriendUrl: typeof line.lineFriendUrl === 'string' ? line.lineFriendUrl : '',
            lineAdminInviteUrl:
                typeof line.lineAdminInviteUrl === 'string' ? line.lineAdminInviteUrl : '',
            channelSecret: typeof line.channelSecret === 'string' ? line.channelSecret : null,
            actorType: auth.actorType,
            actorId: auth.actorId,
            sendCoachNotification: line.sendCoachNotification !== false,
        })
        results.line = {
            success: lineRes.success,
            botId: lineRes.botId,
            botName: lineRes.botName,
            basicId: lineRes.basicId,
            authMode: lineRes.authMode,
            webhookConfigured: lineRes.webhookConfigured,
            webhookTestPassed: lineRes.webhookTestPassed,
            webhookTestWarning: lineRes.webhookTestWarning,
            gchatWebhookId: lineRes.gchatWebhookId,
            notifiedViaChat: lineRes.notifiedViaChat,
            notifiedViaEmail: lineRes.notifiedViaEmail,
            error: lineRes.error,
        }
        if (!lineRes.success) hasError = true
    }

    if (!hasAnyAction) {
        return NextResponse.json(
            {
                success: false,
                error: 'overrideCoachRank / googleChat / line のいずれか1つ以上を指定してください。',
            },
            { status: 400 }
        )
    }

    revalidatePath('/admin/coaches')
    revalidatePath('/admin/coaches/onboarding')
    revalidatePath(`/admin/coaches/${coachId}`)
    revalidatePath('/coach/onboarding')
    revalidatePath('/admin/line-monitoring')

    return NextResponse.json(
        {
            success: !hasError,
            coachId,
            results,
        },
        { status: hasError ? 400 : 200 }
    )
}
