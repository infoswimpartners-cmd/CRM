'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { MASTER_CACHE_TAGS, revalidateMasterCache } from '@/lib/master-cache'
import { emailService } from '@/lib/email'
import { randomUUID } from 'crypto'
import { addHours } from 'date-fns'
import { inviteCoachAccountCore } from '@/lib/coach-provisioning'
import { buildCoachAccountInviteEmailText } from '@/lib/coach-line-guide'
import { isAdminOnboardingRole } from '@/lib/coach-onboarding'

interface CreateCoachState {
    success?: boolean
    error?: string
    invitationUrl?: string
}

/**
 * 管理者・オーナーセッション検証ヘルパー（Server Action 入口の認可統一）
 */
async function requireAdminSession(): Promise<{ actorId?: string; error?: string }> {
    try {
        const supabaseSession = await createClient()
        const {
            data: { user },
        } = await supabaseSession.auth.getUser()
        if (!user) {
            return { error: '認証エラーが発生しました。' }
        }
        const { data: adminProfile } = await supabaseSession
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .maybeSingle()
        if (!isAdminOnboardingRole(adminProfile?.role)) {
            return { error: 'この操作には管理者権限が必要です。' }
        }
        return { actorId: user.id }
    } catch {
        return { error: '認証確認に失敗しました。' }
    }
}

export async function createCoach(prevState: CreateCoachState, formData: FormData): Promise<CreateCoachState> {
    const rawEmail = (formData.get('email') as string) || ''
    const fullName = (formData.get('fullName') as string)?.trim() || ''
    const lineAdminInviteUrl = (formData.get('lineAdminInviteUrl') as string)?.trim() || null
    const overrideCoachRank = formData.get('overrideCoachRank')

    const auth = await requireAdminSession()
    if (auth.error || !auth.actorId) {
        return { error: auth.error || '認証エラーが発生しました。' }
    }

    const res = await inviteCoachAccountCore({
        email: rawEmail,
        fullName,
        overrideCoachRank,
        lineAdminInviteUrl,
        actorType: 'admin',
        actorId: auth.actorId,
    })

    if (!res.success) {
        return { error: res.error || 'コーチの作成に失敗しました。' }
    }

    revalidatePath('/admin/coaches')
    revalidatePath('/admin/coaches/onboarding')
    revalidateMasterCache(MASTER_CACHE_TAGS.COACHES)
    return { success: true, invitationUrl: res.invitationUrl }
}

export async function resendInvitation(coachId: string): Promise<{ success?: boolean; error?: string }> {
    const auth = await requireAdminSession()
    if (auth.error) {
        return { error: auth.error }
    }

    try {
        const supabase = createAdminClient()

        // Fetch current profile
        const { data: profile, error: fetchError } = await supabase
            .from('profiles')
            .select('email, full_name, status')
            .eq('id', coachId)
            .single()

        if (fetchError || !profile) {
            return { error: 'コーチ情報が見つかりません。' }
        }

        if (profile.status === 'active') {
            return { error: 'このコーチは既に登録完了しています。' }
        }

        // Generate new token
        const newToken = randomUUID()
        const newExpiresAt = addHours(new Date(), 24).toISOString()

        // Update Profile
        const { error: updateError } = await supabase
            .from('profiles')
            .update({
                invitation_token: newToken,
                invitation_expires_at: newExpiresAt
            })
            .eq('id', coachId)

        if (updateError) {
            return { error: 'トークンの更新に失敗しました。' }
        }

        // Send Email
        await sendInvitationEmail(profile.email, profile.full_name || '', newToken)

        revalidatePath('/admin/coaches')
        revalidateMasterCache(MASTER_CACHE_TAGS.COACHES)
        return { success: true }

    } catch (err: any) {
        console.error('Resend error:', err)
        return { error: '再招待の送信に失敗しました。' }
    }
}

async function sendInvitationEmail(email: string, name: string, token: string) {
    const inviteUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'https://manager.swim-partners.com'}/auth/invite?token=${token}`

    await emailService.sendEmail({
        to: email,
        subject: '【スイムパートナーズ】コーチアカウント招待のお知らせ',
        text: buildCoachAccountInviteEmailText({
            coachName: name,
            inviteUrl,
        }),
    })
}

export async function deleteCoach(coachId: string): Promise<{ success?: boolean; error?: string }> {
    const auth = await requireAdminSession()
    if (auth.error) {
        return { error: auth.error }
    }

    const supabase = createAdminClient() // Use Admin Client to delete from Auth as well

    try {
        // 1. Delete from Profiles (This logic is same as before, check foreign keys)
        // Actually, if we use Admin Client, we can delete user from Auth, and CASCADE handles profile?
        // But our `profiles` table might not ideally cascade on delete user in Supabase if RLS is tricky.
        // Let's stick to deleting profile first to check constraints.

        const { error } = await supabase
            .from('profiles')
            .delete()
            .eq('id', coachId)

        if (error) {
            console.error('Delete Error:', error)
            if (error.code === '23503') { // Foreign Key Violation
                return { error: 'このコーチはレッスン履歴や担当生徒が存在するため削除できません。' }
            }
            return { error: `削除に失敗しました: ${error.message}` }
        }

        // 2. Delete from Auth (Cleanup)
        // If profile delete succeeded, we should cleanup the auth user too.
        const { error: authDeleteError } = await supabase.auth.admin.deleteUser(coachId)
        if (authDeleteError) {
            console.error('Auth Delete Warning:', authDeleteError)
            // Non-fatal, profile is gone.
        }

        revalidatePath('/admin/coaches')
        revalidateMasterCache(MASTER_CACHE_TAGS.COACHES)
        return { success: true }
    } catch (err: any) {
        return { error: '予期せぬエラーが発生しました。' }
    }
}

export async function getInvitationUrl(coachId: string): Promise<{ success?: boolean; url?: string; error?: string }> {
    const auth = await requireAdminSession()
    if (auth.error) {
        return { error: auth.error }
    }

    try {
        const supabase = createAdminClient()

        // Fetch current profile
        const { data: profile, error: fetchError } = await supabase
            .from('profiles')
            .select('invitation_token, status, invitation_expires_at')
            .eq('id', coachId)
            .single()

        if (fetchError || !profile) {
            return { error: 'コーチ情報が見つかりません。' }
        }

        if (profile.status === 'active') {
            return { error: 'このコーチは既に登録完了しています。' }
        }

        // Check expiration
        if (new Date(profile.invitation_expires_at) < new Date()) {
            return { error: '有効期限が切れています。「再招待」を行ってください。' }
        }

        const inviteUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'https://manager.swim-partners.com'}/auth/invite?token=${profile.invitation_token}`

        return { success: true, url: inviteUrl }

    } catch (err) {
        console.error('getInvitationUrl error:', err)
        return { error: 'URLの取得に失敗しました。' }
    }
}
