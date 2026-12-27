import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { stripe } from '@/lib/stripe'
import { getCachedMemberData } from '@/lib/member-data'
import { getMemberPortalBaseUrl } from '@/lib/auth/password-reset-token'

export const dynamic = 'force-dynamic'

/**
 * Stripe Billing Portal セッションを作成して返却する共通ヘルパー
 */
async function createPortalResponse(stripeCustomerId: string, studentName: string) {
    const memberPortalUrl = getMemberPortalBaseUrl()
    const returnUrl = `${memberPortalUrl}/member/billing`

    const portalSession = await stripe.billingPortal.sessions.create({
        customer: stripeCustomerId,
        return_url: returnUrl,
    })

    return NextResponse.json({
        success: true,
        url: portalSession.url,
        studentName,
    })
}

/**
 * LIFF IDトークンを LINE 公式検証エンドポイントで検証し、署名済み sub（LINE User ID）を返す
 */
async function verifyLiffIdToken(idToken: string): Promise<string | null> {
    const channelCandidates = Array.from(
        new Set(
            [
                process.env.LINE_LOGIN_CHANNEL_ID,
                process.env.NEXT_PUBLIC_LIFF_ID?.split('-')[0],
                process.env.NEXT_PUBLIC_TRIAL_LIFF_ID?.split('-')[0],
            ]
                .map((v) => v?.trim())
                .filter((v): v is string => Boolean(v && /^\d+$/.test(v)))
        )
    )

    if (channelCandidates.length === 0) {
        return null
    }

    for (const clientId of channelCandidates) {
        try {
            const body = new URLSearchParams({
                id_token: idToken,
                client_id: clientId,
            })
            const verifyRes = await fetch('https://api.line.me/oauth2/v2.1/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: body.toString(),
                cache: 'no-store',
            })

            if (!verifyRes.ok) continue

            const verified = await verifyRes.json()
            if (typeof verified?.sub === 'string' && /^U[0-9a-f]{32}$/i.test(verified.sub)) {
                return verified.sub
            }
        } catch (err) {
            console.warn('[API /member/stripe-portal] LINE ID token verify error:', err)
        }
    }

    return null
}

/**
 * Stripe Billing Portal（カード変更・支払い情報画面）セッションURLを発行（GET: ログインセッション必須）
 */
export async function GET() {
    try {
        const { user, student } = await getCachedMemberData()
        if (!user) {
            return NextResponse.json(
                { error: 'ログインが必要です。会員ログイン後に再度お試しください。' },
                { status: 401 }
            )
        }

        if (!student?.stripe_customer_id) {
            return NextResponse.json(
                { error: 'お支払い情報が見つかりませんでした。事務局までお問い合わせください。' },
                { status: 404 }
            )
        }

        return await createPortalResponse(student.stripe_customer_id, student.full_name || '')
    } catch (err: any) {
        console.error('[API /member/stripe-portal GET] Error:', err)
        return NextResponse.json(
            { error: err?.message || 'お支払い画面の発行に失敗しました。' },
            { status: 500 }
        )
    }
}

/**
 * Stripe Billing Portal（LIFF 経路用：セッションまたは署名済み LINE IDトークン検証必須）
 */
export async function POST(request: NextRequest) {
    try {
        // 1. まず認証済みセッションを優先
        try {
            const { user, student } = await getCachedMemberData()
            if (user && student?.stripe_customer_id) {
                return await createPortalResponse(student.stripe_customer_id, student.full_name || '')
            }
        } catch {
            // セッション未確立時は LIFF IDトークン検証へ
        }

        const payload = await request.json().catch(() => ({}))
        const idToken = typeof payload?.idToken === 'string' ? payload.idToken.trim() : ''
        if (!idToken) {
            return NextResponse.json(
                { error: '認証情報が見つかりませんでした。会員ログインまたはLINE内から再度お試しください。' },
                { status: 401 }
            )
        }

        // 2. LINE 公式 API で IDトークン署名を検証
        const verifiedLineUserId = await verifyLiffIdToken(idToken)
        if (!verifiedLineUserId) {
            return NextResponse.json(
                { error: 'LINE認証の確認に失敗しました。再度画面を開き直してください。' },
                { status: 401 }
            )
        }

        const supabaseAdmin = createAdminClient()
        const { data: student } = await supabaseAdmin
            .from('students')
            .select('id, full_name, stripe_customer_id')
            .eq('line_user_id', verifiedLineUserId)
            .maybeSingle()

        if (!student?.stripe_customer_id) {
            return NextResponse.json(
                { error: '該当する生徒のStripeお支払い情報が見つかりませんでした。会員ログインをお試しいただくか、事務局までお問い合わせください。' },
                { status: 404 }
            )
        }

        return await createPortalResponse(student.stripe_customer_id, student.full_name || '')
    } catch (err: any) {
        console.error('[API /member/stripe-portal POST] Error:', err)
        return NextResponse.json(
            { error: err?.message || 'お支払い画面の発行に失敗しました。' },
            { status: 500 }
        )
    }
}
