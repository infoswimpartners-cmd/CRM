import { createClient } from '@/lib/supabase/server'
import { getCachedProfile } from '@/lib/auth-cache'
import {
    CustomerListClient,
    type CustomerListStudent,
    type CustomerStatusMaster,
    type CustomerCoachOption,
} from '@/components/customers/CustomerListClient'

export const dynamic = 'force-dynamic'

export default async function StudentListPage() {
    const supabase = await createClient()

    // 認証プロフィール・ステータスマスタ・コーチ一覧・生徒一覧を並列取得
    const [profileResult, statusesRes, coachesRes, studentsRes] = await Promise.all([
        getCachedProfile(),
        supabase
            .from('student_statuses')
            .select('id, name, color_class')
            .order('display_order', { ascending: true }),
        supabase
            .from('profiles')
            .select('id, full_name, avatar_url')
            .in('role', ['coach', 'admin', 'owner'])
            .order('full_name', { ascending: true }),
        supabase
            .from('students')
            .select(`
                id,
                full_name,
                full_name_kana,
                gender,
                created_at,
                student_number,
                status,
                membership_type_id,
                coach_id,
                contact_email,
                birth_date,
                is_two_person_lesson,
                membership_types:membership_types!students_membership_type_id_fkey (
                    name
                ),
                profiles:coach_id (
                    full_name
                ),
                student_coaches (
                    coach_id,
                    role,
                    option_reward_fee,
                    option_reward_note
                )
            `)
            .neq('status', 'withdrawn')
            .order('created_at', { ascending: false }),
    ])

    if (studentsRes.error) {
        console.error('Error fetching students:', studentsRes.error)
    }

    const isAdmin = profileResult.profile?.role === 'admin'
    const statuses = (statusesRes.data || []) as CustomerStatusMaster[]
    const coaches = (coachesRes.data || []) as CustomerCoachOption[]
    const initialStudents = (studentsRes.data || []) as CustomerListStudent[]

    return (
        <CustomerListClient
            initialStudents={initialStudents}
            statuses={statuses}
            coaches={coaches}
            isAdmin={isAdmin}
        />
    )
}
