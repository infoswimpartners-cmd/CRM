import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { stripe } from '@/lib/stripe'
import { getCachedMemberData } from '@/lib/member-data'

export const dynamic = 'force-dynamic'

/**
 * Stripe Billing Portal（カード変更・支払い情報画面）セッションURLを発行
 * - セキュリティ対策: 無検証の studentId クエリによる参照（IDOR）を排除し、
 *   ログインセッション（Supabase Auth / NextAuth LINE）優先、または LIFF の lineUserId 経路のみ許可
 */
export async function GET(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams
    const lineUserId = searchParams.get('lineUserId')?.trim()

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://manager.swim-partners.com'
    const returnUrl = `${appUrl}/member/billing`

    const supabaseAdmin = createAdminClient()
    let stripeCustomerId: string | null = null
    let studentName = ''

    // 1. 認証済みログインセッション（Supabase Auth / NextAuth LINE）から優先取得
    try {
        const { student } = await getCachedMemberData()
        if (student?.stripe_customer_id) {
            stripeCustomerId = student.stripe_customer_id
            studentName = student.full_name || ''
        }
    } catch {
        // セッション未確立時は LIFF 経路へフォールバック
    }

    // 2. セッション未確立の場合のみ、LIFF 経由の lineUserId（形式検証済み）を許可
    if (!stripeCustomerId && lineUserId && /^U[0-9a-f]{32}$/i.test(lineUserId)) {
        const { data: student } = await supabaseAdmin
            .from('students')
            .select('id, full_name, stripe_customer_id')
            .eq('line_user_id', lineUserId)
            .maybeSingle()

        if (student?.stripe_customer_id) {
            stripeCustomerId = student.stripe_customer_id
            studentName = student.full_name || ''
        }
    }

    if (!stripeCustomerId) {
        return NextResponse.json(
            { error: '該当する生徒のStripeお支払い情報が見つかりませんでした。会員ログインを行っていただくか、事務局までお問い合わせください。' },
            { status: 404 }
        )
    }

    try {
        const portalSession = await stripe.billingPortal.sessions.create({
            customer: stripeCustomerId,
            return_url: returnUrl,
        })

        return NextResponse.json({
            success: true,
            url: portalSession.url,
            studentName,
        })
    } catch (err: any) {
        console.error('[API /member/stripe-portal] Error creating Stripe Portal session:', err)
        return NextResponse.json(
            { error: err.message || 'お支払い画面の発行に失敗しました。' },
            { status: 500 }
        )
    }
}
