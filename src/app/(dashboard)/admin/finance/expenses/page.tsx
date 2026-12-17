import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { format } from 'date-fns'
import { AdminExpensesClient } from '@/components/admin/AdminExpensesClient'
import type { CoachExpenseRecord } from '@/lib/expense-constants'

export const dynamic = 'force-dynamic'

export interface AdminExpenseRow extends CoachExpenseRecord {
    coach_name: string
    coach_avatar_url: string | null
    coach_number: string | null
}

export interface CoachOption {
    id: string
    full_name: string
    coach_number: string | null
    role: string
}

export default async function AdminExpensesPage() {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        redirect('/login')
    }

    const { data: myProfile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

    if (!myProfile || (myProfile.role !== 'admin' && myProfile.role !== 'owner')) {
        redirect('/coach')
    }

    const admin = createAdminClient()

    const [{ data: expensesRaw }, { data: coachesRaw }] = await Promise.all([
        admin
            .from('coach_expenses')
            .select('*')
            .order('created_at', { ascending: false }),
        admin
            .from('profiles')
            .select('id, full_name, avatar_url, coach_number, role')
            .in('role', ['coach', 'admin', 'owner'])
            .order('full_name', { ascending: true }),
    ])

    interface RawCoachRow {
        id: string
        full_name: string | null
        avatar_url: string | null
        coach_number: string | null
        role: string | null
    }

    const coachMap = new Map<string, RawCoachRow>()
    const coaches: CoachOption[] = ((coachesRaw || []) as RawCoachRow[]).map((c) => {
        coachMap.set(c.id, c)
        return {
            id: c.id,
            full_name: c.full_name || '名称未設定',
            coach_number: c.coach_number || null,
            role: c.role || 'coach',
        }
    })

    const initialExpenses: AdminExpenseRow[] = ((expensesRaw || []) as CoachExpenseRecord[]).map((e) => {
        const coach = coachMap.get(e.coach_id)
        return {
            ...e,
            coach_name: coach?.full_name || '不明なコーチ',
            coach_avatar_url: coach?.avatar_url || null,
            coach_number: coach?.coach_number || null,
        }
    })

    const currentMonth = format(new Date(), 'yyyy-MM')

    return (
        <AdminExpensesClient
            initialExpenses={initialExpenses}
            coaches={coaches}
            currentMonth={currentMonth}
        />
    )
}
