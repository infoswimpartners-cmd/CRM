import { createClient } from '@/lib/supabase/server'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { type NextRequest } from 'next/server'
import { PORTAL_RETURN_COOKIE_NAME } from '@/lib/portal-switch'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
    const supabase = await createClient()
    const cookieStore = await cookies()

    // Check if we have a session
    const { data: { session } } = await supabase.auth.getSession()

    if (session) {
        await supabase.auth.signOut()
    }

    // 管理者復帰用 Cookie も確実に破棄する
    cookieStore.delete(PORTAL_RETURN_COOKIE_NAME)

    // Redirect to login page
    return redirect('/login')
}
