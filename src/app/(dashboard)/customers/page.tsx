import { createClient } from '@/lib/supabase/server'
import { getCachedProfile } from '@/lib/auth-cache'
import { getCachedCoaches, getCachedStudentStatuses } from '@/lib/master-cache'
import {
    CustomerListClient,
    type CustomerListStudent,
    type CustomerStatusMaster,
    type CustomerCoachOption,
} from '@/components/customers/CustomerListClient'

export const dynamic = 'force-dynamic'

export default async function StudentListPage() {
    const supabase = await createClient()

    // 認証プロフィール・キャッシュ済みマスタ群・生徒一覧を並列取得
    const [profileResult, cachedStatuses, cachedCoaches, studentsRes] = await Promise.all([
        getCachedProfile(),
        getCachedStudentStatuses(),
        getCachedCoaches(),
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
                membership_started_at,
                withdrawn_at,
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
    const statuses: CustomerStatusMaster[] = cachedStatuses.map((s) => ({
        id: s.id,
        name: s.name,
        color_class: s.color_class ?? null,
    }))
    const coaches: CustomerCoachOption[] = cachedCoaches.map((c) => ({
        id: c.id,
        full_name: c.full_name || '名称未設定',
        avatar_url: c.avatar_url ?? null,
    }))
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
