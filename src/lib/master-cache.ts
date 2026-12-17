import { unstable_cache, revalidateTag } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * マスタデータ・共通設定キャッシュ用タグ定数
 */
export const MASTER_CACHE_TAGS = {
    APP_CONFIGS: 'app_configs',
    STUDENT_STATUSES: 'student_statuses',
    LESSON_MASTERS: 'lesson_masters',
    MEMBERSHIP_TYPES: 'membership_types',
    COACHES: 'coaches',
} as const

export type MasterCacheTag = (typeof MASTER_CACHE_TAGS)[keyof typeof MASTER_CACHE_TAGS]

/** デフォルトの再検証間隔（秒） */
const DEFAULT_REVALIDATE_SECONDS = 300

export interface CachedStudentStatus {
    id: string
    name: string
    color_class: string
    display_order: number
    is_system?: boolean | null
}

export interface CachedLessonMaster {
    id: string
    name: string
    unit_price: number
    pair_unit_price?: number | null
    active: boolean
    is_trial?: boolean | null
    display_order?: number | null
    email_template_id?: string | null
    pricing_group?: string | null
    show_in_enroll?: boolean | null
}

export interface CachedMembershipType {
    id: string
    name: string
    fee: number
    stripe_price_id?: string | null
    active: boolean
    display_order?: number | null
    is_package?: boolean | null
    ticket_count?: number | null
    description?: string | null
    rules?: string | null
    show_in_enroll?: boolean | null
    default_lesson_master_id?: string | null
}

export interface CachedCoach {
    id: string
    full_name: string | null
    email: string | null
    avatar_url: string | null
    role: string | null
    coach_number?: string | null
    distant_reward_fee?: number | null
    override_coach_rank?: number | null
}

/**
 * 指定したマスタキャッシュタグを即時失効させる
 * ※ Next.js 16 の revalidateTag(tag, profile) 2引数シグネチャ準拠
 */
export function revalidateMasterCache(tag: MasterCacheTag) {
    revalidateTag(tag, { expire: 0 })
}

/**
 * 複数キーの app_configs を一括キャッシュ取得する内部関数
 * createAdminClient を使用し、リクエスト固有の cookies() に依存しない
 */
const fetchCachedAppConfigs = unstable_cache(
    async (sortedKeys: string[]): Promise<Record<string, string | null>> => {
        const result: Record<string, string | null> = {}
        for (const key of sortedKeys) {
            result[key] = null
        }

        const supabaseAdmin = createAdminClient()
        const { data, error } = await supabaseAdmin
            .from('app_configs')
            .select('key, value')
            .in('key', sortedKeys)

        if (error) {
            console.error(`getCachedAppConfigs error (${sortedKeys.join(',')}):`, error)
            return result
        }

        for (const row of data || []) {
            result[row.key] = row.value ?? null
        }

        return result
    },
    ['master-cache:app-configs'],
    {
        tags: [MASTER_CACHE_TAGS.APP_CONFIGS],
        revalidate: DEFAULT_REVALIDATE_SECONDS,
    }
)

/**
 * 複数キーの app_configs をキャッシュ経由で一括取得する
 * キー配列の順序違いによるキャッシュ分散を防ぐため、重複除去・ソートして問い合わせる
 */
export async function getCachedAppConfigs(keys: string[]): Promise<Record<string, string | null>> {
    const normalizedKeys = Array.from(new Set(keys.filter(Boolean))).sort()
    if (normalizedKeys.length === 0) {
        return {}
    }
    return fetchCachedAppConfigs(normalizedKeys)
}

/**
 * 単一キーの app_configs をキャッシュ取得する内部関数
 */
const fetchCachedAppConfig = unstable_cache(
    async (key: string): Promise<string | null> => {
        const supabaseAdmin = createAdminClient()
        const { data, error } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', key)
            .maybeSingle()

        if (error) {
            console.error(`getCachedAppConfig error (${key}):`, error)
            return null
        }

        return data?.value ?? null
    },
    ['master-cache:app-config'],
    {
        tags: [MASTER_CACHE_TAGS.APP_CONFIGS],
        revalidate: DEFAULT_REVALIDATE_SECONDS,
    }
)

/**
 * 単一キーの app_configs をキャッシュ経由で取得する
 */
export async function getCachedAppConfig(key: string): Promise<string | null> {
    if (!key) return null
    return fetchCachedAppConfig(key)
}

/**
 * 顧客ステータスマスタ一覧をキャッシュ経由で取得する
 */
export const getCachedStudentStatuses = unstable_cache(
    async (): Promise<CachedStudentStatus[]> => {
        const supabaseAdmin = createAdminClient()
        const { data, error } = await supabaseAdmin
            .from('student_statuses')
            .select('id, name, color_class, display_order, is_system')
            .order('display_order', { ascending: true })

        if (error) {
            console.error('getCachedStudentStatuses error:', error)
            return []
        }

        return (data || []) as CachedStudentStatus[]
    },
    ['master-cache:student-statuses'],
    {
        tags: [MASTER_CACHE_TAGS.STUDENT_STATUSES],
        revalidate: DEFAULT_REVALIDATE_SECONDS,
    }
)

/**
 * レッスンマスタ一覧をキャッシュ経由で取得する
 */
export const getCachedLessonMasters = unstable_cache(
    async (): Promise<CachedLessonMaster[]> => {
        const supabaseAdmin = createAdminClient()
        const { data, error } = await supabaseAdmin
            .from('lesson_masters')
            .select(
                'id, name, unit_price, pair_unit_price, active, is_trial, display_order, email_template_id, pricing_group, show_in_enroll'
            )
            .order('display_order', { ascending: true })

        if (error) {
            console.error('getCachedLessonMasters error:', error)
            return []
        }

        return (data || []) as CachedLessonMaster[]
    },
    ['master-cache:lesson-masters'],
    {
        tags: [MASTER_CACHE_TAGS.LESSON_MASTERS],
        revalidate: DEFAULT_REVALIDATE_SECONDS,
    }
)

/**
 * 有効な会員区分マスタ一覧をキャッシュ経由で取得する
 */
export const getCachedActiveMembershipTypes = unstable_cache(
    async (): Promise<CachedMembershipType[]> => {
        const supabaseAdmin = createAdminClient()
        const { data, error } = await supabaseAdmin
            .from('membership_types')
            .select(
                'id, name, fee, stripe_price_id, active, display_order, is_package, ticket_count, description, rules, show_in_enroll, default_lesson_master_id'
            )
            .eq('active', true)
            .order('display_order', { ascending: true })

        if (error) {
            console.error('getCachedActiveMembershipTypes error:', error)
            return []
        }

        return (data || []) as CachedMembershipType[]
    },
    ['master-cache:active-membership-types'],
    {
        tags: [MASTER_CACHE_TAGS.MEMBERSHIP_TYPES],
        revalidate: DEFAULT_REVALIDATE_SECONDS,
    }
)

/**
 * コーチ・管理者プロフィール一覧をキャッシュ経由で取得する
 */
export const getCachedCoaches = unstable_cache(
    async (): Promise<CachedCoach[]> => {
        const supabaseAdmin = createAdminClient()
        const { data, error } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, email, avatar_url, role, coach_number, distant_reward_fee, override_coach_rank')
            .in('role', ['coach', 'admin', 'owner'])
            .order('full_name', { ascending: true })

        if (error) {
            console.error('getCachedCoaches error:', error)
            return []
        }

        return (data || []) as CachedCoach[]
    },
    ['master-cache:coaches'],
    {
        tags: [MASTER_CACHE_TAGS.COACHES],
        revalidate: DEFAULT_REVALIDATE_SECONDS,
    }
)
