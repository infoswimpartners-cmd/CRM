'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { sanitizeEmail } from '@/lib/utils/emailValidation'
import { z } from 'zod'

const loginSchema = z.object({
    email: z.string().email('正しいメールアドレスの形式で入力してください。'),
    password: z.string().min(6, 'パスワードは6文字以上で入力してください。'),
})

export async function login(prevState: any, formData: FormData) {
    const remember = formData.get('remember') === 'true'
    const redirectTo = (formData.get('redirectTo') as string) || ''
    const supabase = await createClient(remember)

    // 入力値の取得とメールアドレスの正規化
    const email = sanitizeEmail((formData.get('email') as string) || '')
    const password = (formData.get('password') as string) || ''

    const validation = loginSchema.safeParse({ email, password })

    if (!validation.success) {
        return { error: validation.error.issues[0]?.message || 'メールアドレスとパスワードを正しく入力してください。' }
    }

    const { data: { user }, error } = await supabase.auth.signInWithPassword({
        email,
        password,
    })

    if (error) {
        const msg = error.message || ''
        if (msg.includes('Invalid login credentials')) {
            return {
                error: 'メールアドレスまたはパスワードが正しくありません。パスワードをお忘れ・分からない場合は、下の「パスワードをお忘れ・分からない方はこちら」から再設定できます。',
            }
        }
        if (msg.includes('Email not confirmed')) {
            return { error: 'メールアドレスの確認が完了していません。事務局へお問い合わせください。' }
        }
        if (msg.includes('Too many requests') || msg.includes('rate limit')) {
            return { error: 'ログイン試行回数が上限に達しました。しばらく時間をおいて再度お試しください。' }
        }
        return { error: 'ログインに失敗しました。入力内容をご確認のうえ再度お試しください。' }
    }

    if (!user) {
        return redirect('/login')
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    const role = profile?.role || 'coach'

    // ダッシュボードレイアウトのキャッシュを更新して最新のプロフィール情報を反映
    revalidatePath('/admin', 'layout')
    revalidatePath('/coach', 'layout')
    revalidatePath('/member', 'layout')

    let targetUrl = redirectTo
    if (!targetUrl || !targetUrl.startsWith('/') || targetUrl.startsWith('//')) {
        targetUrl = role === 'admin' ? '/admin' : '/coach'
    }

    redirect(targetUrl)
}
