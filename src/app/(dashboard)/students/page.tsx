import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getCachedProfile } from '@/lib/auth-cache'
import {
    StudentListClient,
    type StudentListItem,
    type StudentStatusItem,
} from '@/components/students/StudentListClient'

export const dynamic = 'force-dynamic'

// 一覧表示および StudentDetailModal / StudentChart に必要なカラムのみ取得
const STUDENT_LIST_SELECT = `
    id,
    full_name,
    full_name_kana,
    student_number,
    status,
    birth_date,
    gender,
    updated_at,
    created_at,
    current_tickets,
    notes,
    second_student_name,
    second_student_name_kana,
    second_student_gender,
    second_student_birth_date,
    membership_types:membership_types!students_membership_type_id_fkey (
        name,
        is_package,
        ticket_count
    )
`

export default async function StudentsPage() {
    const { user, profile } = await getCachedProfile()

    if (!user) {
        redirect('/login')
    }

    const isCoach = profile?.role === 'coach'
    const supabase = await createClient()

    const statusesPromise = supabase
        .from('student_statuses')
        .select('id, name, color_class')
        .order('display_order', { ascending: true })

    let statuses: StudentStatusItem[] = []
    let initialStudents: StudentListItem[] = []

    if (isCoach) {
        // コーチ権限時はステータスマスタと担当student_coachesを並列取得してから対象生徒を取得
        const [statusesRes, assignedRes] = await Promise.all([
            statusesPromise,
            supabase
                .from('student_coaches')
                .select('student_id')
                .eq('coach_id', user.id),
        ])

        statuses = (statusesRes.data || []) as StudentStatusItem[]
        const studentIds = (assignedRes.data || []).map((a) => a.student_id)

        let query = supabase
            .from('students')
            .select(STUDENT_LIST_SELECT)
            .neq('status', 'withdrawn')

        if (studentIds.length > 0) {
            query = query.or(`coach_id.eq.${user.id},id.in.(${studentIds.join(',')})`)
        } else {
            query = query.eq('coach_id', user.id)
        }

        const { data, error } = await query.order('created_at', { ascending: false })
        if (error) {
            console.error('[StudentsPage] Fetch Error:', error)
        }
        initialStudents = (data || []) as StudentListItem[]
    } else {
        // 管理者等はステータスマスタと生徒一覧を完全並列取得
        const [statusesRes, studentsRes] = await Promise.all([
            statusesPromise,
            supabase
                .from('students')
                .select(STUDENT_LIST_SELECT)
                .neq('status', 'withdrawn')
                .order('created_at', { ascending: false }),
        ])

        statuses = (statusesRes.data || []) as StudentStatusItem[]
        if (studentsRes.error) {
            console.error('[StudentsPage] Fetch Error:', studentsRes.error)
        }
        initialStudents = (studentsRes.data || []) as StudentListItem[]
    }

    return (
        <StudentListClient
            initialStudents={initialStudents}
            statuses={statuses}
        />
    )
}
