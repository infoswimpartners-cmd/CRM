import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

type DisplayMode = 'show' | 'mask' | 'hide'

interface SearchLeadDisplaySettings {
    name: DisplayMode
    full_name_kana: DisplayMode
    email: DisplayMode
    phone: DisplayMode
}

const DEFAULT_SEARCH_LEAD_SETTINGS: SearchLeadDisplaySettings = {
    name: 'mask',
    full_name_kana: 'mask',
    email: 'mask',
    phone: 'mask',
}

function normalizeMode(val: unknown, fallback: DisplayMode): DisplayMode {
    if (val === 'show' || val === 'mask' || val === 'hide') return val
    return fallback
}

function maskLeadName(name: string | null | undefined): string {
    if (!name) return '-'
    const trimmed = name.trim()
    if (!trimmed) return '-'
    return `${trimmed[0]}*`
}

function maskLeadPhone(phone: string | null | undefined): string {
    if (!phone) return '-'
    const p = phone.trim()
    if (p.length < 8) return '****'
    return `${p.substring(0, 3)}****${p.substring(p.length - 4)}`
}

function maskLeadEmail(email: string | null | undefined): string {
    if (!email) return '-'
    const e = email.trim()
    const parts = e.split('@')
    if (parts.length !== 2) return '****'
    const [local, domain] = parts
    if (local.length <= 2) {
        return `${local[0] || ''}***@${domain}`
    }
    return `${local.substring(0, 2)}***@${domain}`
}

interface SearchStudentRow {
    id: string
    full_name: string
    full_name_kana: string | null
    avatar_url: string | null
    student_number: string | null
    contact_email: string | null
    contact_phone: string | null
}

interface SearchCoachRow {
    id: string
    full_name: string
    avatar_url: string | null
    coach_number: string | null
}

interface SearchLeadRow {
    id: string
    name: string | null
    full_name_kana: string | null
    email: string | null
    phone: string | null
}

/**
 * グローバル検索（Cmd+K）用の遅延取得 API
 * ページ遷移ごとの不要な全件取得をなくし、検索モーダルを開いた時のみ認証・認可済みデータを並列取得する。
 */
export async function GET() {
    try {
        const supabase = await createClient()
        const { data: { user }, error: userError } = await supabase.auth.getUser()

        if (!user || userError) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        // 権限チェックは必ずサーバー側で profiles から判定する
        const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single()

        if (!profile) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
        }

        const isAdmin = profile.role === 'admin' || profile.role === 'owner'
        const supabaseAdmin = createAdminClient()

        // コーチ時は自分の担当生徒のみに限定（退会済み除外・連絡先PIIは返却しない）
        const studentsPromise: Promise<{ data: SearchStudentRow[] | null }> = isAdmin
            ? Promise.resolve(
                supabase
                    .from('students')
                    .select('id, full_name, full_name_kana, avatar_url, student_number, contact_email, contact_phone')
                    .order('full_name')
            ).then((res) => ({ data: (res.data as SearchStudentRow[] | null) || null }))
            : (async () => {
                const { data: assignedRes } = await supabase
                    .from('student_coaches')
                    .select('student_id')
                    .eq('coach_id', user.id)

                const studentIds = (assignedRes || []).map((a: { student_id: string }) => a.student_id)
                let query = supabase
                    .from('students')
                    .select('id, full_name, full_name_kana, avatar_url, student_number')
                    .neq('status', 'withdrawn')

                if (studentIds.length > 0) {
                    query = query.or(`coach_id.eq.${user.id},id.in.(${studentIds.join(',')})`)
                } else {
                    query = query.eq('coach_id', user.id)
                }

                const { data } = await query.order('full_name')
                const sanitized: SearchStudentRow[] = (data || []).map((s) => ({
                    id: s.id,
                    full_name: s.full_name,
                    full_name_kana: s.full_name_kana ?? null,
                    avatar_url: s.avatar_url ?? null,
                    student_number: s.student_number ?? null,
                    contact_email: null,
                    contact_phone: null,
                }))
                return { data: sanitized }
            })()

        const coachesPromise = isAdmin
            ? supabase
                .from('profiles')
                .select('id, full_name, avatar_url, coach_number')
                .in('role', ['coach', 'admin', 'owner'])
                .order('full_name')
            : Promise.resolve({ data: [] as SearchCoachRow[] })

        const adminLeadsPromise = isAdmin
            ? supabase
                .from('leads')
                .select('id, name, full_name_kana, email, phone')
                .order('created_at', { ascending: false })
            : Promise.resolve({ data: [] as SearchLeadRow[] })

        // コーチ時は未アサイン募集リード（表示設定マスク適用）＋自分の担当確定リード（実名検索可）を取得
        const coachOpenLeadsPromise = !isAdmin
            ? supabaseAdmin
                .from('leads')
                .select('id, name, full_name_kana, email, phone')
                .eq('status', '募集開始')
                .is('assigned_coach_id', null)
                .order('created_at', { ascending: false })
            : Promise.resolve({ data: [] as SearchLeadRow[] })

        const coachAssignedLeadsPromise = !isAdmin
            ? supabaseAdmin
                .from('leads')
                .select('id, name, full_name_kana, email, phone')
                .eq('assigned_coach_id', user.id)
                .eq('status', '体験確定')
                .order('assigned_at', { ascending: false })
            : Promise.resolve({ data: [] as SearchLeadRow[] })

        const displaySettingsPromise = !isAdmin
            ? supabaseAdmin
                .from('app_configs')
                .select('value')
                .eq('key', 'lead_display_settings')
                .maybeSingle()
            : Promise.resolve({ data: null })

        const announcementsPromise = supabase
            .from('announcements')
            .select('id, title, content, published_at')
            .order('published_at', { ascending: false })
            .limit(100)

        const [
            { data: students },
            { data: coaches },
            { data: adminLeads },
            { data: coachOpenLeads },
            { data: coachAssignedLeads },
            { data: displaySettingsConfig },
            { data: announcements },
        ] = await Promise.all([
            studentsPromise,
            coachesPromise,
            adminLeadsPromise,
            coachOpenLeadsPromise,
            coachAssignedLeadsPromise,
            displaySettingsPromise,
            announcementsPromise,
        ])

        let leadsResult: Array<{
            id: string
            name: string | null
            full_name_kana: string | null
            email: string | null
            phone: string | null
            isAssigned?: boolean
        }> = []

        if (isAdmin) {
            leadsResult = (adminLeads as SearchLeadRow[] | null) || []
        } else {
            let settings: SearchLeadDisplaySettings = { ...DEFAULT_SEARCH_LEAD_SETTINGS }
            if (displaySettingsConfig?.value) {
                try {
                    const parsed = JSON.parse(displaySettingsConfig.value) as Record<string, unknown>
                    settings = {
                        name: normalizeMode(parsed.name, DEFAULT_SEARCH_LEAD_SETTINGS.name),
                        full_name_kana: normalizeMode(parsed.full_name_kana, DEFAULT_SEARCH_LEAD_SETTINGS.full_name_kana),
                        email: normalizeMode(parsed.email, DEFAULT_SEARCH_LEAD_SETTINGS.email),
                        phone: normalizeMode(parsed.phone, DEFAULT_SEARCH_LEAD_SETTINGS.phone),
                    }
                } catch {
                    settings = { ...DEFAULT_SEARCH_LEAD_SETTINGS }
                }
            }

            // 自分の担当確定リードは実名検索可能（isAssigned: true）
            const assignedMapped = ((coachAssignedLeads as SearchLeadRow[] | null) || []).map((lead) => ({
                id: lead.id,
                name: lead.name || 'お客様',
                full_name_kana: lead.full_name_kana ?? null,
                email: lead.email ?? null,
                phone: lead.phone ?? null,
                isAssigned: true,
            }))

            // 未アサイン募集リードはサーバー側で表示設定に従ってマスク/除外（生PIIを返さない）
            const openMapped = ((coachOpenLeads as SearchLeadRow[] | null) || []).map((lead) => {
                const maskedName =
                    settings.name === 'hide'
                        ? '匿名希望'
                        : settings.name === 'mask'
                            ? maskLeadName(lead.name)
                            : (lead.name || '名称未設定')

                const maskedKana =
                    settings.full_name_kana === 'hide'
                        ? null
                        : settings.full_name_kana === 'mask'
                            ? lead.full_name_kana
                                ? maskLeadName(lead.full_name_kana)
                                : null
                            : (lead.full_name_kana ?? null)

                const maskedEmail =
                    settings.email === 'hide'
                        ? null
                        : settings.email === 'mask'
                            ? lead.email
                                ? maskLeadEmail(lead.email)
                                : null
                            : (lead.email ?? null)

                const maskedPhone =
                    settings.phone === 'hide'
                        ? null
                        : settings.phone === 'mask'
                            ? lead.phone
                                ? maskLeadPhone(lead.phone)
                                : null
                            : (lead.phone ?? null)

                return {
                    id: lead.id,
                    name: maskedName,
                    full_name_kana: maskedKana,
                    email: maskedEmail,
                    phone: maskedPhone,
                    isAssigned: false,
                }
            })

            leadsResult = [...assignedMapped, ...openMapped]
        }

        return NextResponse.json({
            students: students || [],
            coaches: coaches || [],
            leads: leadsResult,
            announcements: announcements || [],
        })
    } catch (error) {
        console.error('[search-index] Error fetching search data:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
