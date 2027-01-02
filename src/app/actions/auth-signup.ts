'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { randomUUID } from 'crypto'
import { addDays } from 'date-fns'
import { revalidatePath } from 'next/cache'
import { sanitizeEmail, isValidEmailFormat } from '@/lib/utils/emailValidation'
import { sendCoachRegistrationWelcomeEmail } from '@/lib/auth/coach-welcome-email'
import { normalizeCoachGender } from '@/lib/lead-schedule-proposal'

/**
 * Generates a generic invitation token for self-registration.
 */
export async function createGenericInvitation(lineAdminInviteUrl?: string): Promise<{ success?: boolean; url?: string; error?: string }> {
    try {
        const userClient = await createClient()
        const { data: { user }, error: authError } = await userClient.auth.getUser()
        if (authError || !user) {
            return { error: '認証が必要です。再度ログインしてください。' }
        }

        const { data: profile } = await userClient
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        if (profile?.role !== 'admin') {
            return { error: '管理者権限が必要です。' }
        }

        const supabase = createAdminClient()
        const token = randomUUID()
        // Expires in 3 days
        const expiresAt = addDays(new Date(), 3).toISOString()

        const trimmedLineUrl = lineAdminInviteUrl?.trim() || null

        const { error } = await supabase
            .from('coach_invitations')
            .insert({
                token: token,
                expires_at: expiresAt,
                is_used: false,
                line_admin_invite_url: trimmedLineUrl
            })

        if (error) {
            console.error('Invite Creation Error:', error)
            return { error: '招待リンクの作成に失敗しました。' }
        }

        const signupUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'https://manager.swim-partners.com'}/auth/signup?token=${token}`
        return { success: true, url: signupUrl }

    } catch (err) {
        console.error(err)
        return { error: '予期せぬエラーが発生しました。' }
    }
}

/**
 * Verifies if a signup token is valid.
 */
export async function verifySignupToken(token: string): Promise<{ valid: boolean; isUsed?: boolean; lineAdminInviteUrl?: string | null; error?: string }> {
    if (!token) return { valid: false, error: 'トークンがありません。' }

    const supabase = createAdminClient()
    const { data, error } = await supabase
        .from('coach_invitations')
        .select('expires_at, is_used, line_admin_invite_url')
        .eq('token', token)
        .single()

    if (error || !data) {
        return { valid: false, error: '無効な招待リンクです。' }
    }

    if (data.is_used) {
        return { valid: false, isUsed: true, error: 'このリンクは既に使用されています。' }
    }

    if (new Date(data.expires_at) < new Date()) {
        return { valid: false, error: 'リンクの有効期限が切れています。' }
    }

    return { valid: true, lineAdminInviteUrl: data.line_admin_invite_url }
}

/**
 * Registers a coach using a generic invitation token.
 */
export async function registerCoachWithToken(prevState: any, formData: FormData): Promise<{ success?: boolean; error?: string; autoLoginFailed?: boolean; registeredEmail?: string }> {
    const token = formData.get('token') as string
    const fullName = (formData.get('fullName') as string)?.trim() || ''
    const rawEmail = (formData.get('email') as string) || ''
    const rawConfirmEmail = (formData.get('confirmEmail') as string) || ''
    const password = formData.get('password') as string
    const confirmPassword = formData.get('confirmPassword') as string
    const resolvedGender = normalizeCoachGender(formData.get('gender') as string | null)

    if (!token || !fullName || !rawEmail || !password) {
        return { error: '必須項目が未入力です。' }
    }

    if (!resolvedGender) {
        return { error: 'お客様への日程提案に載せるため、性別（男性／女性）を選択してください。' }
    }

    // メールアドレスのサニタイズ（全角英数・スペース除去、小文字化）
    const sanitizedEmail = sanitizeEmail(rawEmail)
    const sanitizedConfirmEmail = sanitizeEmail(rawConfirmEmail)

    if (rawConfirmEmail && sanitizedEmail !== sanitizedConfirmEmail) {
        return { error: '入力されたメールアドレスが一致しません。' }
    }

    if (!isValidEmailFormat(sanitizedEmail)) {
        return { error: '正しいメールアドレスの形式で入力してください。' }
    }

    if (password !== confirmPassword) {
        return { error: 'パスワードが一致しません。' }
    }

    if (password.length < 8) {
        return { error: 'パスワードは8文字以上で設定してください。' }
    }

    const supabase = createAdminClient()

    // 1. Verify Token Again
    const { valid, lineAdminInviteUrl, error: tokenError } = await verifySignupToken(token)
    if (!valid) return { error: tokenError }

    try {
        // 2. Create Auth User
        const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
            email: sanitizedEmail,
            password: password,
            email_confirm: true,
            user_metadata: { full_name: fullName }
        })

        if (authError) {
            return { error: `ユーザー登録エラー: ${authError.message}` }
        }

        if (!authUser.user) return { error: 'ユーザー作成に失敗しました。' }

        // 3. Create / Upsert Profile（トリガーによる重複エラーを防ぐためupsertを使用）
        const { error: profileError } = await supabase
            .from('profiles')
            .upsert({
                id: authUser.user.id,
                email: sanitizedEmail,
                full_name: fullName,
                gender: resolvedGender,
                role: 'coach',
                status: 'active', // Active immediately
                must_change_password: false,
                line_admin_invite_url: lineAdminInviteUrl || null
            }, { onConflict: 'id' })

        if (profileError) {
            // プロフィール作成に失敗した場合は孤立防止のためAuthユーザーをロールバック
            console.error('Profile creation failed:', profileError)
            try {
                await supabase.auth.admin.deleteUser(authUser.user.id)
            } catch (cleanupErr) {
                console.error('Failed to cleanup auth user:', cleanupErr)
            }
            return { error: 'プロフィールの保存に失敗しました。お手数ですが再度お試しいただくか、管理者に問い合わせてください。' }
        }

        // 4. Mark Token as Used
        await supabase
            .from('coach_invitations')
            .update({ is_used: true })
            .eq('token', token)

        // 4-2. 登録完了案内メールを送信（非ブロッキング：失敗しても登録完了扱い）
        await sendCoachRegistrationWelcomeEmail({
            email: sanitizedEmail,
            fullName,
        })

        // 5. Auto Login
        try {
            const userSupabase = await createClient()
            const { error: signInError } = await userSupabase.auth.signInWithPassword({
                email: sanitizedEmail,
                password
            })
            if (signInError) {
                console.error('Auto login failed:', signInError)
                return { success: true, autoLoginFailed: true, registeredEmail: sanitizedEmail }
            }
            
            revalidatePath('/coach', 'layout')
            return { success: true, registeredEmail: sanitizedEmail }
        } catch (loginErr) {
            console.error('Auto login exception:', loginErr)
            return { success: true, autoLoginFailed: true, registeredEmail: sanitizedEmail }
        }

    } catch (err: any) {
        console.error('Registration Error:', err)
        return { error: '予期せぬエラーが発生しました。' }
    }
}
