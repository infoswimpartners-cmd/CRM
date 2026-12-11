import { redirect } from 'next/navigation'
import { getCachedProfile } from '@/lib/auth-cache'

export const dynamic = 'force-dynamic'

/**
 * /admin/* 配下すべてにサーバー側の管理者・オーナーロール検証を適用するレイアウト。
 * 未認証ユーザーは /login、一般コーチは /coach、その他は / へリダイレクトする。
 */
export default async function AdminLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const { user, userError, profile } = await getCachedProfile()

    if (!user || userError) {
        redirect('/login')
    }

    if (profile?.role !== 'admin' && profile?.role !== 'owner') {
        if (profile?.role === 'coach') {
            redirect('/coach')
        }
        redirect('/')
    }

    return <>{children}</>
}
