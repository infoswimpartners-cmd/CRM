import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { authenticateAdminSessionOnly } from '@/lib/google-chat-user-send-auth'
import {
    configureCoachGoogleChatSpace,
    configureGoogleChatTestSpace,
    createSupabaseGoogleChatUserSendStore,
    getGoogleChatUserSendConnectionStatus,
} from '@/lib/google-chat-user-send'
import { redactGoogleChatSecrets } from '@/lib/google-chat-secret-crypto'

/**
 * GET /api/admin/google-chat/user-send/spaces
 * 【管理者専用】OAuth接続状態・テスト送信先スペース・コーチ別 spaces/{space} 設定状態一覧・直近ログを取得
 */
export async function GET() {
    const auth = await authenticateAdminSessionOnly()
    if (!auth.authorized) {
        return NextResponse.json(
            {
                success: false,
                errorCode: auth.errorCode || 'unauthenticated',
                error: auth.error || '管理者権限が必要です。',
            },
            {
                status: auth.statusCode || 401,
                headers: { 'Cache-Control': 'no-store' },
            }
        )
    }

    const store = createSupabaseGoogleChatUserSendStore()
    const [connection, testSpace, coaches, mappings, recentLogs] = await Promise.all([
        getGoogleChatUserSendConnectionStatus({ store }),
        store.getTestSpaceConfig(),
        store.listCoaches(),
        store.listAllCoachSpaceMappings(),
        store.listRecentSendLogs(30),
    ])

    const mappingByCoach = new Map(mappings.map((m) => [m.coachId, m]))
    const coachRows = coaches.map((c) => {
        const mapping = mappingByCoach.get(c.id) ?? null
        return {
            coachId: c.id,
            fullName: c.fullName || '名称未設定',
            email: c.email,
            googleChatEmail: c.googleChatEmail,
            role: c.role,
            spaceName: mapping?.spaceName ?? null,
            spaceDisplayName: mapping?.spaceDisplayName ?? null,
            isEnabled: mapping ? mapping.isEnabled : false,
            configured: Boolean(mapping?.spaceName),
            updatedAt: mapping?.updatedAt ?? null,
        }
    })

    return NextResponse.json(
        {
            success: true,
            connection,
            testSpace,
            coaches: coachRows,
            recentLogs,
        },
        {
            status: 200,
            headers: { 'Cache-Control': 'no-store' },
        }
    )
}

/**
 * PUT /api/admin/google-chat/user-send/spaces
 * 【管理者専用】コーチ別の Google Chat space (`spaces/{space}`) またはオーナーテスト用スペースを登録・更新
 * ※ Webhook URL（key/token等を含むURL）は厳格拒否し、保存・表示・流用しない
 */
export async function PUT(req: NextRequest) {
    const auth = await authenticateAdminSessionOnly()
    if (!auth.authorized || !auth.userId) {
        return NextResponse.json(
            {
                success: false,
                errorCode: auth.errorCode || 'unauthenticated',
                error: auth.error || '管理者権限が必要です。',
            },
            {
                status: auth.statusCode || 401,
                headers: { 'Cache-Control': 'no-store' },
            }
        )
    }

    let body: any
    try {
        body = await req.json()
    } catch {
        return NextResponse.json(
            {
                success: false,
                errorCode: 'invalid_payload',
                error: 'JSONボディが不正です。',
            },
            { status: 400, headers: { 'Cache-Control': 'no-store' } }
        )
    }

    try {
        if (body?.target === 'test_space') {
            const res = await configureGoogleChatTestSpace({
                spaceName: body.space_name,
                spaceDisplayName: body.space_display_name,
                adminUserId: auth.userId,
            })

            if (!res.success) {
                return NextResponse.json(
                    {
                        success: false,
                        errorCode: res.errorCode,
                        error: redactGoogleChatSecrets(res.error),
                    },
                    { status: 400, headers: { 'Cache-Control': 'no-store' } }
                )
            }

            revalidatePath('/admin/google-chat-user-send')
            revalidatePath('/admin/settings')
            return NextResponse.json(
                {
                    success: true,
                    testSpace: res.config,
                },
                { status: 200, headers: { 'Cache-Control': 'no-store' } }
            )
        }

        const coachId = typeof body?.coach_id === 'string' ? body.coach_id.trim() : ''
        const res = await configureCoachGoogleChatSpace({
            coachId,
            spaceName: body?.space_name,
            spaceDisplayName: body?.space_display_name,
            isEnabled: body?.is_enabled !== false,
            adminUserId: auth.userId,
        })

        if (!res.success) {
            const status = res.errorCode === 'coach_not_found' ? 404 : 400
            return NextResponse.json(
                {
                    success: false,
                    errorCode: res.errorCode,
                    error: redactGoogleChatSecrets(res.error),
                },
                { status, headers: { 'Cache-Control': 'no-store' } }
            )
        }

        revalidatePath('/admin/google-chat-user-send')
        revalidatePath('/admin/coaches')
        revalidatePath(`/admin/coaches/${coachId}`)
        revalidatePath('/admin/settings')

        return NextResponse.json(
            {
                success: true,
                mapping: res.mapping,
            },
            { status: 200, headers: { 'Cache-Control': 'no-store' } }
        )
    } catch (err: any) {
        return NextResponse.json(
            {
                success: false,
                errorCode: 'space_save_failed',
                error: redactGoogleChatSecrets(err?.message || 'スペース設定の保存に失敗しました。'),
            },
            { status: 500, headers: { 'Cache-Control': 'no-store' } }
        )
    }
}

/**
 * DELETE /api/admin/google-chat/user-send/spaces
 * 【管理者専用】コーチ別 space 設定またはテスト用スペース設定を解除する
 */
export async function DELETE(req: NextRequest) {
    const auth = await authenticateAdminSessionOnly()
    if (!auth.authorized || !auth.userId) {
        return NextResponse.json(
            {
                success: false,
                errorCode: auth.errorCode || 'unauthenticated',
                error: auth.error || '管理者権限が必要です。',
            },
            {
                status: auth.statusCode || 401,
                headers: { 'Cache-Control': 'no-store' },
            }
        )
    }

    const target = req.nextUrl.searchParams.get('target') || ''
    const coachId = req.nextUrl.searchParams.get('coach_id') || ''
    const store = createSupabaseGoogleChatUserSendStore()

    try {
        if (target === 'test_space') {
            await store.saveTestSpaceConfig(null)
            revalidatePath('/admin/google-chat-user-send')
            revalidatePath('/admin/settings')
            return NextResponse.json(
                { success: true },
                { status: 200, headers: { 'Cache-Control': 'no-store' } }
            )
        }

        if (!coachId || !/^[0-9a-f-]{32,40}$/i.test(coachId)) {
            return NextResponse.json(
                {
                    success: false,
                    errorCode: 'invalid_payload',
                    error: '削除対象の coach_id が不正です。',
                },
                { status: 400, headers: { 'Cache-Control': 'no-store' } }
            )
        }

        await store.deleteCoachSpaceMapping(coachId)
        revalidatePath('/admin/google-chat-user-send')
        revalidatePath('/admin/coaches')
        revalidatePath(`/admin/coaches/${coachId}`)
        revalidatePath('/admin/settings')

        return NextResponse.json(
            { success: true },
            { status: 200, headers: { 'Cache-Control': 'no-store' } }
        )
    } catch (err: any) {
        return NextResponse.json(
            {
                success: false,
                errorCode: 'space_delete_failed',
                error: redactGoogleChatSecrets(err?.message || 'スペース設定の解除に失敗しました。'),
            },
            { status: 500, headers: { 'Cache-Control': 'no-store' } }
        )
    }
}
