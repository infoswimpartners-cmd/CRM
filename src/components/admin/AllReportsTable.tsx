import { createClient } from '@/lib/supabase/server'
import { getCachedProfile } from '@/lib/auth-cache'
import { getCachedLessonMasters } from '@/lib/master-cache'
import { AllReportsTableClient } from './AllReportsTableClient'

export async function AllReportsTable() {
    // リクエスト内キャッシュから認証ユーザーとプロフィールを取得し、Supabaseクライアント生成と並列化
    const [{ user, profile }, supabase] = await Promise.all([
        getCachedProfile(),
        createClient(),
    ])
    const isCoach = profile?.role === 'coach'

    // レッスンマスタはサーバーキャッシュから並列取得を開始
    const lessonMastersPromise = getCachedLessonMasters()

    // コーチの場合は担当生徒IDも取得して対象報告を表示
    let assignedStudentIds: string[] = []
    if (isCoach && user) {
        const { data: assigned } = await supabase
            .from('student_coaches')
            .select('student_id')
            .eq('coach_id', user.id)
        if (assigned) {
            assignedStudentIds = assigned.map(a => a.student_id)
        }
    }

    let query = supabase
        .from('lessons')
        .select(`
            *,
            profiles (
                full_name,
                email,
                avatar_url,
                role
            ),
            lesson_masters (
                name,
                is_trial,
                unit_price,
                pair_unit_price
            ),
            students (
                id,
                full_name,
                second_student_name,
                is_two_person_lesson,
                apply_pair_pricing,
                membership_types!students_membership_type_id_fkey (
                    id,
                    name,
                    fee,
                    is_package
                )
            )
        `)

    if (isCoach && user) {
        if (assignedStudentIds.length > 0) {
            query = query.or(`coach_id.eq.${user.id},student_id.in.(${assignedStudentIds.join(',')})`)
        } else {
            query = query.eq('coach_id', user.id)
        }
    }

    // レッスン報告一覧とレッスンマスタ（サーバーキャッシュ）を並列取得
    const [
        { data: reports },
        cachedLessonMasters,
    ] = await Promise.all([
        query
            .order('lesson_date', { ascending: false })
            .limit(200),
        lessonMastersPromise,
    ])

    const lessonMasters = cachedLessonMasters
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, 'ja'))

    if (!reports) return <div>データがありません</div>

    return (
        <AllReportsTableClient 
            initialReports={reports} 
            lessonMasters={lessonMasters} 
        />
    )
}

