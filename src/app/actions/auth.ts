'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { emailService } from '@/lib/email'
import { sanitizeEmail, isValidEmailFormat } from '@/lib/utils/emailValidation'
import {
    getAppBaseUrl,
    signPasswordResetToken,
    verifyPasswordResetTokenWithSupabase,
} from '@/lib/auth/password-reset-token'

export async function updatePassword(formData: FormData) {
    const password = formData.get('password') as string
    const confirmPassword = formData.get('confirmPassword') as string

    if (password !== confirmPassword) {
        return { error: 'パスワードが一致しません。' }
    }

    if (password.length < 6) {
        return { error: 'パスワードは6文字以上である必要があります。' }
    }

    const supabase = await createClient()

    // 1. Update Supabase Auth Password
    const { error: authError } = await supabase.auth.updateUser({
        password: password
    })

    if (authError) {
        return { error: `パスワード更新エラー: ${authError.message}` }
    }

    // 2. Update Profile flag
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
        const { error: profileError } = await supabase
            .from('profiles')
            .update({ must_change_password: false })
            .eq('id', user.id)

        if (profileError) {
            console.error('Profile flag update error:', profileError)
            // Continue anyway as password is changed
        }
    }

    // 3. Redirect to home
    redirect('/')
}

export async function resetPassword(formData: FormData) {
    const rawEmail = (formData.get('email') as string) || ''
    const sanitizedEmail = sanitizeEmail(rawEmail)

    if (!sanitizedEmail) {
        return { error: 'メールアドレスを入力してください。' }
    }

    if (!isValidEmailFormat(sanitizedEmail)) {
        return { error: '正しいメールアドレスの形式で入力してください。' }
    }

    try {
        const supabaseAdmin = createAdminClient()

        // 登録済みプロフィールを検索（大文字・小文字の揺れを許容）
        const { data: profile, error: profileError } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, email, role')
            .ilike('email', sanitizedEmail)
            .limit(1)
            .maybeSingle()

        if (profileError) {
            console.error('[auth.resetPassword] Profile lookup error:', profileError)
            return { error: '確認中にエラーが発生しました。時間をおいて再度お試しください。' }
        }

        // アカウントの存在有無を第三者に漏洩しないよう、未登録でも成功扱いにする
        if (!profile) {
            return { success: true }
        }

        const { data: authData, error: authUserError } = await supabaseAdmin.auth.admin.getUserById(profile.id)
        if (authUserError || !authData?.user || !authData.user.email) {
            console.error('[auth.resetPassword] Auth user lookup error:', authUserError)
            return { success: true }
        }

        const userUpdatedAt = authData.user.updated_at || authData.user.created_at || ''
        const token = signPasswordResetToken({
            userId: authData.user.id,
            email: authData.user.email,
            userUpdatedAt,
        })

        const baseUrl = getAppBaseUrl()
        const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(token)}`
        const displayName = profile.full_name?.trim() || 'コーチ'

        const sent = await emailService.sendEmail({
            to: authData.user.email,
            subject: '【Swim Partners】パスワード再設定のご案内',
            text: `${displayName} 様

Swim Partners のパスワード再設定リクエストを受け付けました。
下記のURLより、新しいパスワードを設定してください。

■ パスワード再設定URL（有効期限：60分）
${resetUrl}

※どのブラウザ・スマホアプリからでもそのまま開いて設定できます。
※コーチ専用ポータル・予定管理・レッスン報告フォーム共通のパスワードとなります。
※このメールに心当たりがない場合は、このまま破棄してください（パスワードは変更されません）。

--------------------------------------------------
Swim Partners 事務局
`,
        })

        if (!sent) {
            return {
                error: 'メールの送信に失敗しました。時間をおいて再度お試しいただくか、事務局へご連絡ください。',
            }
        }

        return { success: true }
    } catch (error) {
        console.error('[auth.resetPassword] Unexpected error:', error)
        return {
            error: 'メールの送信に失敗しました。時間をおいて再度お試しいただくか、事務局へご連絡ください。',
        }
    }
}

export interface CompletePasswordResetState {
    success?: boolean
    error?: string
    autoLoginFailed?: boolean
    redirectPath?: string
    email?: string
}

/**
 * 署名付きワンタイムトークンを検証し、新しいパスワードへの更新と自動ログインを行う
 */
export async function completePasswordResetWithToken(
    _prevState: CompletePasswordResetState,
    formData: FormData
): Promise<CompletePasswordResetState> {
    const token = (formData.get('token') as string) || ''
    const password = (formData.get('password') as string) || ''
    const confirmPassword = (formData.get('confirmPassword') as string) || ''

    if (!token) {
        return { error: '再設定リンクが無効です。再度パスワード再設定メールを送信してください。' }
    }

    if (password.length < 8) {
        return { error: 'パスワードは8文字以上で設定してください。' }
    }

    if (password !== confirmPassword) {
        return { error: '入力されたパスワードが一致しません。' }
    }

    const verification = await verifyPasswordResetTokenWithSupabase(token)
    if (!verification.valid || !verification.userId || !verification.email) {
        return { error: verification.error || '再設定リンクが無効または期限切れです。' }
    }

    try {
        const supabaseAdmin = createAdminClient()

        // 1. Auth ユーザーのパスワードを更新（updated_at が更新され、このトークンは自動的に無効化される）
        const { error: updateAuthError } = await supabaseAdmin.auth.admin.updateUserById(
            verification.userId,
            { password }
        )

        if (updateAuthError) {
            console.error('[auth.completePasswordResetWithToken] Auth update error:', updateAuthError)
            return { error: 'パスワードの更新に失敗しました。時間をおいて再度お試しください。' }
        }

        // 2. プロフィールの必須変更フラグを解除
        const { error: updateProfileError } = await supabaseAdmin
            .from('profiles')
            .update({ must_change_password: false })
            .eq('id', verification.userId)

        if (updateProfileError) {
            console.error('[auth.completePasswordResetWithToken] Profile update error:', updateProfileError)
        }

        // 3. ログイン状態を維持した状態で自動ログインを試行
        const redirectPath = verification.role === 'admin' ? '/admin' : '/coach'
        try {
            const userSupabase = await createClient(true)
            const { error: signInError } = await userSupabase.auth.signInWithPassword({
                email: verification.email,
                password,
            })

            if (signInError) {
                console.error('[auth.completePasswordResetWithToken] Auto login failed:', signInError)
                return {
                    success: true,
                    autoLoginFailed: true,
                    email: verification.email,
                }
            }

            revalidatePath('/coach', 'layout')
            revalidatePath('/admin', 'layout')
            return {
                success: true,
                redirectPath,
                email: verification.email,
            }
        } catch (loginErr) {
            console.error('[auth.completePasswordResetWithToken] Auto login exception:', loginErr)
            return {
                success: true,
                autoLoginFailed: true,
                email: verification.email,
            }
        }
    } catch (err) {
        console.error('[auth.completePasswordResetWithToken] Unexpected error:', err)
        return { error: '予期せぬエラーが発生しました。時間をおいて再度お試しください。' }
    }
}
