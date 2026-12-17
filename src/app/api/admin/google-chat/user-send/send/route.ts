import { NextRequest, NextResponse } from 'next/server'
import { authenticateGoogleChatSendOrAdmin } from '@/lib/google-chat-user-send-auth'
import { sendApprovedGoogleChatMessageToCoach } from '@/lib/google-chat-user-send'
import { redactGoogleChatSecrets } from '@/lib/google-chat-secret-crypto'

/**
 * POST /api/admin/google-chat/user-send/send
 * 【管理者セッション または Muse専用APIキー必須】
 * 承認済みテキストを info@swim-partners.com のユーザー認証（spaces.messages.create）でコーチ専用スペースへ送信する。
 * - Webhook／アプリ認証へフォールバックしない
 * - テキストのみ許可（cardsV2 等は拒否）
 * - idempotency_key 必須（再送時は二重送信せず既存結果を返却）
 * - タイムアウト等で成否不明の場合は自動再送せず status='unknown' で停止
 */
export async function POST(req: NextRequest) {
    const auth = await authenticateGoogleChatSendOrAdmin(req)
    if (!auth.authorized || !auth.actorType) {
        return NextResponse.json(
            {
                success: false,
                errorCode: auth.errorCode || 'unauthenticated',
                error: auth.error || '認証が必要です。',
            },
            {
                status: auth.statusCode || 401,
                headers: { 'Cache-Control': 'no-store' },
            }
        )
    }

    let rawBody: unknown
    try {
        rawBody = await req.json()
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
        const result = await sendApprovedGoogleChatMessageToCoach({
            rawBody,
            actorType: auth.actorType,
            actorId: auth.actorId ?? null,
        })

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
                error: redactGoogleChatSecrets(err?.message || '送信処理中に予期しないエラーが発生しました。'),
            },
            {
                status: 500,
                headers: { 'Cache-Control': 'no-store' },
            }
        )
    }
}
