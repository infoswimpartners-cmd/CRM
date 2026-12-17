import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { authenticateAdminSessionOnly } from '@/lib/google-chat-user-send-auth'
import { disconnectGoogleChatUserSend } from '@/lib/google-chat-user-send'

/**
 * POST /api/admin/google-chat/user-send/disconnect
 * 【管理者専用】保存済みの info@swim-partners.com リフレッシュトークンを削除して切断する
 */
export async function POST() {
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

    try {
        await disconnectGoogleChatUserSend()
        revalidatePath('/admin/google-chat-user-send')
        revalidatePath('/admin/settings')

        return NextResponse.json(
            {
                success: true,
                disconnected: true,
            },
            {
                status: 200,
                headers: { 'Cache-Control': 'no-store' },
            }
        )
    } catch {
        return NextResponse.json(
            {
                success: false,
                errorCode: 'disconnect_failed',
                error: '保存トークンの削除処理に失敗しました。',
            },
            {
                status: 500,
                headers: { 'Cache-Control': 'no-store' },
            }
        )
    }
}
