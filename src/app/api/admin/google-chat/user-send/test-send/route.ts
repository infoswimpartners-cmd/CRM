import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { authenticateAdminSessionOnly } from '@/lib/google-chat-user-send-auth'
import { sendGoogleChatTestMessageToOwnerSpace } from '@/lib/google-chat-user-send'
import { redactGoogleChatSecrets } from '@/lib/google-chat-secret-crypto'

/**
 * POST /api/admin/google-chat/user-send/test-send
 * 【管理者ブラウザセッション専用】
 * オーナーが指定したテスト用スペースだけを対象に本人表示確認のテスト送信を行う。
 * 実コーチのスペースや全体スペースには絶対に送信しない。
 */
export async function POST(req: NextRequest) {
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

    let rawBody: unknown = {}
    try {
        const text = await req.text()
        rawBody = text.trim() ? JSON.parse(text) : {}
    } catch {
        return NextResponse.json(
            {
                success: false,
                status: 'failed',
                idempotentReplay: false,
                errorCode: 'invalid_payload',
                error: 'JSONボディが不正です。',
            },
            {
                status: 400,
                headers: { 'Cache-Control': 'no-store' },
            }
        )
    }

    try {
        const result = await sendGoogleChatTestMessageToOwnerSpace({
            rawBody,
            adminUserId: auth.userId,
        })

        revalidatePath('/admin/google-chat-user-send')

        const { httpStatus, ...publicPayload } = result
        if (publicPayload.error) {
            publicPayload.error = redactGoogleChatSecrets(publicPayload.error)
        }

        return NextResponse.json(publicPayload, {
            status: httpStatus,
            headers: { 'Cache-Control': 'no-store' },
        })
    } catch (err: any) {
        return NextResponse.json(
            {
                success: false,
                status: 'failed',
                idempotentReplay: false,
                errorCode: 'internal_error',
                error: redactGoogleChatSecrets(
                    err?.message || 'テスト送信処理中にエラーが発生しました。'
                ),
            },
            {
                status: 500,
                headers: { 'Cache-Control': 'no-store' },
            }
        )
    }
}
