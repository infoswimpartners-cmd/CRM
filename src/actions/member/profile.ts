'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedMemberData } from '@/lib/member-data'
import { getMemberPortalBaseUrl } from '@/lib/auth/password-reset-token'

/**
 * 会員本人の基本情報を更新（Supabase Auth / NextAuth LINE 両対応）
 */
export async function updateMemberProfile(prevState: any, formData: FormData) {
    try {
        // 1. 認証済みセッションと紐付く生徒レコードを取得
        const { user, student } = await getCachedMemberData()

        if (!user) {
            return { error: 'セッションが有効ではありません。再度ログインしてください。' }
        }

        if (!student?.id) {
            return { error: '生徒情報が見つかりません。' }
        }

        const fullName = ((formData.get('full_name') as string) || '').trim()
        if (!fullName) {
            return { error: '氏名を入力してください。' }
        }

        // 2. 更新フィールドを整形（ホワイトリストで本人の許可項目のみ更新）
        const updates = {
            full_name: fullName,
            full_name_kana: ((formData.get('full_name_kana') as string) || '').trim() || null,
            contact_phone: ((formData.get('contact_phone') as string) || '').trim() || null,
            gender: ((formData.get('gender') as string) || '').trim() || null,
            birth_date: (formData.get('birth_date') as string) || null,

            second_student_name: ((formData.get('second_student_name') as string) || '').trim() || null,
            second_student_name_kana: ((formData.get('second_student_name_kana') as string) || '').trim() || null,
            second_student_gender: ((formData.get('second_student_gender') as string) || '').trim() || null,
            second_student_birth_date: (formData.get('second_student_birth_date') as string) || null,
        }

        // 3. Adminクライアント経由で本人レコードのみを更新
        const supabaseAdmin = createAdminClient()
        const { error: updateError } = await supabaseAdmin
            .from('students')
            .update(updates)
            .eq('id', student.id)

        if (updateError) throw updateError

        revalidatePath('/member/profile')
        revalidatePath('/member/billing')
        revalidatePath('/member/dashboard')
        revalidatePath('/member/skills')
        revalidatePath('/member/news')

        return { success: '基本情報を更新しました。' }
    } catch (e: any) {
        console.error('Update profile error:', e)
        return { error: '更新に失敗しました: ' + (e.message || '不明なエラー') }
    }
}

/**
 * StripeカスタマーポータルへのURLを作成（Supabase Auth / NextAuth LINE 両対応）
 */
export async function createStripePortalSession() {
    try {
        const { stripe } = await import('@/lib/stripe')
        const { user, student } = await getCachedMemberData()

        if (!user) {
            return { error: 'セッションが有効ではありません。再度ログインしてください。' }
        }

        if (!student?.stripe_customer_id) {
            return { error: 'お支払い情報が登録されていません。' }
        }

        const memberPortalUrl = getMemberPortalBaseUrl()

        // ポータルセッションの作成（戻り先は契約・決済ページ）
        const portalSession = await stripe.billingPortal.sessions.create({
            customer: student.stripe_customer_id,
            return_url: `${memberPortalUrl}/member/billing`,
        })

        return { url: portalSession.url }
    } catch (err: any) {
        console.error('Stripe portal error:', err)
        return { error: 'お支払い画面の準備に失敗しました。' }
    }
}
