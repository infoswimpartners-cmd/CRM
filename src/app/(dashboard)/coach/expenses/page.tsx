import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { subDays, format } from 'date-fns'
import { CoachExpensesClient } from '@/components/coach/CoachExpensesClient'
import type { CoachExpenseRecord } from '@/lib/expense-constants'

export const dynamic = 'force-dynamic'

export default async function CoachExpensesPage() {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        redirect('/login')
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('id, full_name, role')
        .eq('id', user.id)
        .single()

    if (!profile) {
        redirect('/')
    }

    const sinceDate = subDays(new Date(), 45).toISOString()

    const [{ data: expensesRaw }, { data: recentLessonsRaw }] = await Promise.all([
        supabase
            .from('coach_expenses')
            .select('*')
            .eq('coach_id', user.id)
            .order('expense_date', { ascending: false })
            .order('created_at', { ascending: false }),
        supabase
            .from('lessons')
            .select('id, lesson_date, location, students ( full_name )')
            .eq('coach_id', user.id)
            .gte('lesson_date', sinceDate)
            .order('lesson_date', { ascending: false })
            .limit(40),
    ])

    interface RawLessonRow {
        id: string
        lesson_date: string
        location: string | null
        students: { full_name: string | null } | { full_name: string | null }[] | null
    }

    const expenses = (expensesRaw || []) as CoachExpenseRecord[]
    const recentLessons = ((recentLessonsRaw || []) as RawLessonRow[]).map((l) => {
        const studentObj = Array.isArray(l.students) ? l.students[0] : l.students
        return {
            id: l.id,
            lesson_date: l.lesson_date,
            location: l.location || '',
            student_name: studentObj?.full_name || '生徒',
        }
    })

    const currentMonth = format(new Date(), 'yyyy-MM')

    return (
        <CoachExpensesClient
            initialExpenses={expenses}
            recentLessons={recentLessons}
            currentMonth={currentMonth}
        />
    )
}
