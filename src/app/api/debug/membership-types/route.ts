import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'

/**
 * デバッグ用プラン種別一覧（管理者・オーナー認証必須）
 */
export async function GET() {
    const supabase = await createClient()
    const {
        data: { user },
        error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const supabaseAdmin = createAdminClient()
    const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle()

    if (profile?.role !== 'admin' && profile?.role !== 'owner') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { data: types, error } = await supabaseAdmin
        .from('membership_types')
        .select('*')
        .order('id')

    return NextResponse.json({ types, error })
}
