import { emailService } from '@/lib/email'
import { getAppBaseUrl } from '@/lib/auth/password-reset-token'

/**
 * コーチアカウント登録完了時にログイン情報（ID・各種URL・再設定方法）をメール送信する
 * 送信に失敗してもアカウント登録処理自体は止めない
 */
export async function sendCoachRegistrationWelcomeEmail(params: {
    email: string
    fullName: string
}): Promise<boolean> {
    try {
        const baseUrl = getAppBaseUrl()
        const displayName = params.fullName?.trim() || 'コーチ'

        const subject = '【Swim Partners】コーチアカウント登録完了・ログイン情報のご案内（保存推奨）'
        const text = `${displayName} 様

Swim Partners コーチアカウントのご登録ありがとうございます。
今後のログインに必要な情報をまとめましたので、大切に保管してください。

■ ログイン情報
・ログイン画面：${baseUrl}/login
・レッスン報告フォーム：${baseUrl}/coach/report
・ログイン用メールアドレス（ID）：${params.email}
・パスワード：ご登録時にご自身で設定されたパスワード
（※セキュリティ上、パスワードはメールには記載しておりません）

※コーチ専用ポータル・予定管理・レッスン報告フォームは、すべて上記の同じメールアドレスとパスワードでログインできます。

■ パスワードを忘れた・分からなくなった場合
以下のページから、登録メールアドレスを入力して再設定を行ってください。
${baseUrl}/forgot-password

--------------------------------------------------
Swim Partners 事務局
`

        const sent = await emailService.sendEmail({
            to: params.email,
            subject,
            text,
        })

        if (!sent) {
            console.warn('[coach-welcome-email] Failed to send welcome email to:', params.email)
        }
        return sent
    } catch (err) {
        console.error('[coach-welcome-email] Unexpected error sending welcome email:', err)
        return false
    }
}
