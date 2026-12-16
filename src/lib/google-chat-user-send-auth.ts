import { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isAdminOnboardingRole } from '@/lib/coach-onboarding'
import { safeTimingEqual } from '@/lib/secret-crypto'

export type GoogleChatSendActorType = 'admin' | 'muse_api'

export interface GoogleChatSendAuthResult {
    authorized: boolean
    actorType?: GoogleChatSendActorType
    actorId?: string | null
    statusCode?: 401 | 403
    errorCode?: 'unauthenticated' | 'forbidden' | 'server_api_key_misconfigured'
    error?: string
}

const MIN_API_KEY_LENGTH = 32

export interface AuthenticateGoogleChatSendDeps {
    resolveAdminSession?: () => Promise<{
        userId: string | null
        role: string | null
    }>
}

/**
 * Muse専用サーバー間APIキーを解決する。
 * - 専用キー `MUSE_GOOGLE_CHAT_API_KEY` が設定されている場合はそれを必須採用する（最小権限分離）
 * - 未設定時は既存の `MUSE_PROVISION_API_KEY` を利用する
 * - `CRON_SECRET` は用途が異なるため一切受け付けない
 */
export function resolveExpectedMuseGoogleChatApiKey(): string {
    const dedicated = process.env.MUSE_GOOGLE_CHAT_API_KEY?.trim()
    if (dedicated) {
        return dedicated
    }
    return process.env.MUSE_PROVISION_API_KEY?.trim() || ''
}

/**
 * Google Chat ユーザー認証送信APIの呼び出し元を認証する。
 * 1. `x-muse-api-key` または `Authorization: Bearer <key>` が提示された場合は、
 *    32文字以上の Muse 専用APIキーと定数時間比較（safeTimingEqual）を行う。
 *    不正キー提示時はセッションへフォールバックせず即 401 で拒否する。
 * 2. APIキーヘッダーが無い場合は、Supabase ログインセッション＋管理者ロール（admin / owner）を検証する。
 */
export async function authenticateGoogleChatSendOrAdmin(
    req: NextRequest,
    deps: AuthenticateGoogleChatSendDeps = {}
): Promise<GoogleChatSendAuthResult> {
    const authHeader = req.headers.get('authorization')?.trim() || ''
    const xApiKey = req.headers.get('x-muse-api-key')?.trim() || ''
    const hasAuthHeader = authHeader.length > 0
    const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : ''

    if (xApiKey || hasAuthHeader) {
        const presentedKey = xApiKey || bearerToken
        if (!presentedKey) {
            return {
                authorized: false,
                statusCode: 401,
                errorCode: 'unauthenticated',
                error: '認証ヘッダーの形式が不正です。',
            }
        }

        const expectedKey = resolveExpectedMuseGoogleChatApiKey()
        if (!expectedKey || expectedKey.length < MIN_API_KEY_LENGTH) {
            console.error(
                '[google-chat-user-send-auth] MUSE_GOOGLE_CHAT_API_KEY / MUSE_PROVISION_API_KEY is missing or shorter than 32 chars.'
            )
            return {
                authorized: false,
                statusCode: 401,
                errorCode: 'server_api_key_misconfigured',
                error: 'サーバー側のAPIキー設定が無効です。',
            }
        }

        if (!safeTimingEqual(presentedKey, expectedKey)) {
            return {
                authorized: false,
                statusCode: 401,
                errorCode: 'unauthenticated',
                error: 'APIキー認証に失敗しました。',
            }
        }

        const actorLabel = req.headers.get('x-muse-actor')?.trim() || 'muse_api'
        return {
            authorized: true,
            actorType: 'muse_api',
            actorId: actorLabel.replace(/[^\w.:@-]/g, '_').slice(0, 64) || 'muse_api',
        }
    }

    // APIキー未提示時は管理者セッションを検証
    let sessionInfo: { userId: string | null; role: string | null }
    if (deps.resolveAdminSession) {
        sessionInfo = await deps.resolveAdminSession()
    } else {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            sessionInfo = { userId: null, role: null }
        } else {
            const { data: profile } = await supabase
                .from('profiles')
                .select('role')
                .eq('id', user.id)
                .maybeSingle()
            sessionInfo = {
                userId: user.id,
                role: typeof profile?.role === 'string' ? profile.role : null,
            }
        }
    }

    if (!sessionInfo.userId) {
        return {
            authorized: false,
            statusCode: 401,
            errorCode: 'unauthenticated',
            error: '認証が必要です。',
        }
    }

    if (!isAdminOnboardingRole(sessionInfo.role)) {
        return {
            authorized: false,
            statusCode: 403,
            errorCode: 'forbidden',
            error: 'この操作には管理者権限が必要です。',
        }
    }

    return {
        authorized: true,
        actorType: 'admin',
        actorId: sessionInfo.userId,
    }
}

/**
 * 管理者ブラウザセッションのみを許可する（OAuth開始・コールバック・切断・テスト送信・space設定変更用）
 */
export async function authenticateAdminSessionOnly(
    deps: AuthenticateGoogleChatSendDeps = {}
): Promise<{
    authorized: boolean
    userId?: string
    role?: string
    statusCode?: 401 | 403
    errorCode?: 'unauthenticated' | 'forbidden'
    error?: string
}> {
    let sessionInfo: { userId: string | null; role: string | null }
    if (deps.resolveAdminSession) {
        sessionInfo = await deps.resolveAdminSession()
    } else {
        const supabase = await createClient()
        const {
            data: { user },
            error: authError,
        } = await supabase.auth.getUser()

        if (authError || !user) {
            sessionInfo = { userId: null, role: null }
        } else {
            const { data: profile } = await supabase
                .from('profiles')
                .select('role')
                .eq('id', user.id)
                .maybeSingle()
            sessionInfo = {
                userId: user.id,
                role: typeof profile?.role === 'string' ? profile.role : null,
            }
        }
    }

    if (!sessionInfo.userId) {
        return {
            authorized: false,
            statusCode: 401,
            errorCode: 'unauthenticated',
            error: '管理者ログインが必要です。',
        }
    }

    if (!isAdminOnboardingRole(sessionInfo.role)) {
        return {
            authorized: false,
            statusCode: 403,
            errorCode: 'forbidden',
            error: 'この操作には管理者権限が必要です。',
        }
    }

    return {
        authorized: true,
        userId: sessionInfo.userId,
        role: sessionInfo.role || 'admin',
    }
}
