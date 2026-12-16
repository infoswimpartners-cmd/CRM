import { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isAdminOnboardingRole } from '@/lib/coach-onboarding'
import { safeTimingEqual } from '@/lib/secret-crypto'
import type { ProvisioningActorType } from '@/lib/coach-provisioning'

export interface MuseOrAdminAuthResult {
    authorized: boolean
    actorType?: ProvisioningActorType
    actorId?: string | null
    statusCode?: 401 | 403
    error?: string
}

const MIN_API_KEY_LENGTH = 32

/**
 * ミュース専用APIキー（MUSE_PROVISION_API_KEY）または管理者のログインセッションを検証する
 * ※CRON_SECRET とは意図的に分離し、32文字未満の弱いキーは受け付けない
 */
export async function authenticateMuseOrAdmin(req: NextRequest): Promise<MuseOrAdminAuthResult> {
    const authHeader = req.headers.get('authorization')?.trim() || ''
    const xApiKey = req.headers.get('x-muse-api-key')?.trim() || ''
    const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : ''
    const presentedKey = xApiKey || bearerToken

    if (presentedKey) {
        const expectedKey = process.env.MUSE_PROVISION_API_KEY?.trim() || ''
        if (!expectedKey || expectedKey.length < MIN_API_KEY_LENGTH) {
            console.error('[muse-api-auth] MUSE_PROVISION_API_KEY is missing or shorter than 32 chars.')
            return {
                authorized: false,
                statusCode: 401,
                error: 'サーバー側のAPIキー設定が無効です。',
            }
        }
        if (!safeTimingEqual(presentedKey, expectedKey)) {
            return {
                authorized: false,
                statusCode: 401,
                error: 'APIキー認証に失敗しました。',
            }
        }
        const actorLabel = req.headers.get('x-muse-actor')?.trim() || 'muse_api'
        return {
            authorized: true,
            actorType: 'muse_api',
            actorId: actorLabel.slice(0, 64),
        }
    }

    // APIキーがない場合は管理者ログインセッションを検証
    const supabase = await createClient()
    const {
        data: { user },
        error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
        return {
            authorized: false,
            statusCode: 401,
            error: '認証が必要です。',
        }
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle()

    if (!isAdminOnboardingRole(profile?.role)) {
        return {
            authorized: false,
            statusCode: 403,
            error: 'この操作には管理者権限が必要です。',
        }
    }

    return {
        authorized: true,
        actorType: 'admin',
        actorId: user.id,
    }
}
