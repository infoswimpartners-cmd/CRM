/**
 * コーチの稼働ステータス（「稼働中」／「非稼働」）共通型・定数・ヘルパー
 */

export type CoachActivityStatus = 'active' | 'inactive'

export const COACH_ACTIVITY_STATUS_PREFIX = 'coach_activity_status:'

export const COACH_ACTIVITY_STATUS_LABELS: Record<CoachActivityStatus, string> = {
    active: '稼働中',
    inactive: '非稼働',
}

/**
 * 任意の文字列から有効なコーチ稼働ステータスに正規化する
 */
export function normalizeCoachActivityStatus(value?: string | null): CoachActivityStatus {
    return value === 'inactive' ? 'inactive' : 'active'
}
