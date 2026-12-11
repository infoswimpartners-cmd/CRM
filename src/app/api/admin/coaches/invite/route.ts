import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { authenticateMuseOrAdmin } from '@/lib/muse-api-auth'
import { inviteCoachAccountCore } from '@/lib/coach-provisioning'

/**
 * POST /api/admin/coaches/invite
 * 【管理者・ミュース専用】新規コーチアカウント作成＋報酬ランク固定＋招待メール送信（＋任意LINE一括登録）
 */
export async function POST(req: NextRequest) {
    const auth = await authenticateMuseOrAdmin(req)
    if (!auth.authorized || !auth.actorType) {
        return NextResponse.json(
            { success: false, error: auth.error || 'Unauthorized' },
            { status: auth.statusCode || 401 }
        )
    }

    let body: any
    try {
        body = await req.json()
    } catch {
        return NextResponse.json({ success: false, error: 'JSONボディが不正です。' }, { status: 400 })
    }

    const lineBody = body?.line && typeof body.line === 'object' ? body.line : null
    const lineConfig =
        lineBody &&
        lineBody.channelAccessToken &&
        lineBody.lineFriendUrl &&
        lineBody.lineAdminInviteUrl
            ? {
                  channelAccessToken: String(lineBody.channelAccessToken),
                  lineFriendUrl: String(lineBody.lineFriendUrl),
                  lineAdminInviteUrl: String(lineBody.lineAdminInviteUrl),
                  channelSecret:
                      typeof lineBody.channelSecret === 'string' ? lineBody.channelSecret : null,
                  sendCoachNotification: lineBody.sendCoachNotification !== false,
              }
            : undefined

    const res = await inviteCoachAccountCore({
        email: typeof body?.email === 'string' ? body.email : '',
        fullName: typeof body?.fullName === 'string' ? body.fullName : '',
        overrideCoachRank: body?.overrideCoachRank,
        lineAdminInviteUrl:
            typeof body?.lineAdminInviteUrl === 'string' ? body.lineAdminInviteUrl : null,
        lineConfig,
        actorType: auth.actorType,
        actorId: auth.actorId,
    })

    if (!res.success) {
        return NextResponse.json({ success: false, error: res.error }, { status: 400 })
    }

    revalidatePath('/admin/coaches')
    revalidatePath('/admin/coaches/onboarding')

    return NextResponse.json({
        success: true,
        coachId: res.coachId,
        invitationUrl: res.invitationUrl,
        overrideCoachRank: res.overrideCoachRank,
        lineResult: res.lineResult
            ? {
                  success: res.lineResult.success,
                  botId: res.lineResult.botId,
                  botName: res.lineResult.botName,
                  basicId: res.lineResult.basicId,
                  webhookConfigured: res.lineResult.webhookConfigured,
                  webhookTestPassed: res.lineResult.webhookTestPassed,
                  webhookTestWarning: res.lineResult.webhookTestWarning,
                  notifiedViaChat: res.lineResult.notifiedViaChat,
                  notifiedViaEmail: res.lineResult.notifiedViaEmail,
                  error: res.lineResult.error,
              }
            : undefined,
    })
}
