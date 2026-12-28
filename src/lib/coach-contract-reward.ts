/**
 * コーチ契約書（報酬に関する覚書）および契約同意ログの報酬率表示・スナップショット解決ユーティリティ
 *
 * - profiles.override_coach_rank の保存値のみを表示根拠とし、未設定（auto / null）時に勝手な数値を補完しない
 * - 同意時点の報酬率は coach_contracts（agreed_reward_rate / agreed_rate_mode）に保存し、
 *   マイグレーション未適用環境でもフォールバック記録（coach_onboarding.contract_rate_snapshots）から安全に追跡できる
 */

export type AgreedRewardRateMode = 'fixed' | 'auto'

export const SPECIAL_TRIAL_COACH_RANK = 0.7000001
export const STANDARD_TRIAL_REWARD_TEXT = '¥4,500/回'
export const SPECIAL_TRIAL_REWARD_TEXT = '¥5,000/回（60分特例 / 90分は¥7,000/回）'

export interface CoachContractRateSnapshot {
    agreed_at: string
    version: string
    agreed_reward_rate: number | null
    agreed_rate_mode: AgreedRewardRateMode
    signer_name?: string | null
}

export interface CoachContractRewardTerms {
    /** 個別固定（fixed）か自動判定・未設定（auto）か */
    mode: AgreedRewardRateMode
    /** profiles.override_coach_rank に保存されている生値（未設定/auto時は null） */
    rawRate: number | null
    /** 表示用の整数パーセント（例: 60）。未設定/auto時は null（勝手に数値を入れない） */
    ratePercent: number | null
    /** 特例（0.7000001: 70% + 体験¥5,000 / 90分¥7,000）か */
    isSpecialTrial: boolean
    /** 対応するランク表示（未設定/auto時は null） */
    rankLabel: string | null
    /** 報酬覚書内の個別条件見出し向けラベル */
    rateDisplayLabel: string
    /** バッジ・管理画面向けの簡潔ラベル */
    shortRateLabel: string
    /** 体験レッスン報酬の表示額 */
    trialRewardAmountLabel: string
    /** 体験レッスン報酬の補足説明 */
    trialRewardNote: string
    /** 交通費込みの明記（要約） */
    transportationSummary: string
    /** 交通費込みの明記（詳細） */
    transportationDetail: string
}

export interface ResolvedAgreedContractRate {
    /** 同意時点の報酬率が記録されているか（本機能導入前の旧形式ログは false） */
    recorded: boolean
    /** 同意時点の適用区分（旧形式ログは null） */
    mode: AgreedRewardRateMode | null
    /** 同意時点の個別固定率（auto または旧形式ログは null） */
    rawRate: number | null
    /** 表示用パーセント整数（auto または旧形式ログは null） */
    ratePercent: number | null
    /** 特例（0.7000001）だったか */
    isSpecialTrial: boolean
    /** 画面表示用ラベル */
    label: string
    /** 読み出し元（coach_contracts 主系 / onboarding_snapshot フォールバック / 記録なし） */
    source: 'coach_contracts' | 'onboarding_snapshot' | 'none'
}

export interface ContractRateLikeRow {
    agreed_at?: string | null
    agreed_reward_rate?: number | null
    agreed_rate_mode?: string | null
}

/**
 * 特例ランク（0.7000001: 70% + 体験¥5,000 / 90分¥7,000）か判定する
 */
export function isSpecialTrialCoachRank(rate?: number | null): boolean {
    return typeof rate === 'number' && Number.isFinite(rate) && Math.abs(rate - SPECIAL_TRIAL_COACH_RANK) < 1e-8
}

/**
 * override_coach_rank の入力・DB値を正規化する（未設定 / auto / 無効値は null）
 */
export function normalizeOverrideCoachRank(value: unknown): number | null {
    if (value === null || value === undefined || value === '' || value === 'auto') {
        return null
    }
    const parsed = typeof value === 'number' ? value : Number(String(value).trim())
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 1.0) {
        return null
    }
    return parsed
}

/**
 * 報酬率（0.5〜1.0）を浮動小数誤差なしで整数パーセントに変換する（未設定時は null）
 */
export function formatRewardRatePercent(rate?: number | null): number | null {
    const normalized = normalizeOverrideCoachRank(rate)
    if (normalized === null) return null
    return Math.round(normalized * 100)
}

/**
 * 2つの override_coach_rank 値が同一か厳密比較する（0.7 と 0.7000001 を区別する）
 */
export function areOverrideCoachRanksEqual(
    a: number | null | undefined,
    b: number | null | undefined
): boolean {
    const normA = normalizeOverrideCoachRank(a)
    const normB = normalizeOverrideCoachRank(b)
    if (normA === null && normB === null) return true
    if (normA === null || normB === null) return false
    return Math.abs(normA - normB) < 1e-8
}

/**
 * 保存されている報酬率から覚書ランク名を返す（未設定時は null）
 */
export function getMemorandumRankLabel(rate?: number | null): string | null {
    const normalized = normalizeOverrideCoachRank(rate)
    if (normalized === null) return null
    if (Math.abs(normalized - 1.0) < 1e-8) return '管理者'
    if (isSpecialTrialCoachRank(normalized)) return 'Platinum（特例）'
    const pct = Math.round(normalized * 100)
    switch (pct) {
        case 50:
            return 'Standard'
        case 55:
            return 'Bronze'
        case 60:
            return 'Silver'
        case 65:
            return 'Gold'
        case 70:
            return 'Platinum'
        default:
            return `${pct}%`
    }
}

/**
 * コーチの保存済み override_coach_rank から、報酬覚書に表示する個別報酬条件を組み立てる。
 * 未設定（auto / null）の場合は勝手に50%等の数値を入れず、自動判定（第2条スライド制適用）として返す。
 */
export function buildCoachContractRewardTerms(
    overrideCoachRank?: number | null
): CoachContractRewardTerms {
    const rawRate = normalizeOverrideCoachRank(overrideCoachRank)
    const isSpecialTrial = isSpecialTrialCoachRank(rawRate)
    const ratePercent = formatRewardRatePercent(rawRate)
    const rankLabel = getMemorandumRankLabel(rawRate)

    const transportationSummary = '交通費込み'
    const transportationDetail =
        '上記報酬には原則として交通費および施設利用費を含みます（施設利用料が1,000円を超える場合や遠方対応時は、原契約第5条第4項および本覚書第4条に基づき別途加算）。'

    if (rawRate !== null && ratePercent !== null) {
        const isAdminRate = Math.abs(rawRate - 1.0) < 1e-8
        return {
            mode: 'fixed',
            rawRate,
            ratePercent,
            isSpecialTrial,
            rankLabel,
            rateDisplayLabel: isSpecialTrial
                ? `${ratePercent}%（個別合意・特例固定）`
                : isAdminRate
                    ? `${ratePercent}%（管理者設定）`
                    : `${ratePercent}%（個別合意・固定）`,
            shortRateLabel: isSpecialTrial
                ? `${ratePercent}%（特例固定）`
                : isAdminRate
                    ? `${ratePercent}%（管理者）`
                    : `${ratePercent}%（個別固定）`,
            trialRewardAmountLabel: isSpecialTrial
                ? SPECIAL_TRIAL_REWARD_TEXT
                : STANDARD_TRIAL_REWARD_TEXT,
            trialRewardNote: isSpecialTrial
                ? '特例条件に基づき適用（通常は60分¥4,500/回）'
                : '報酬率にかかわらず一律（60分体験レッスン）',
            transportationSummary,
            transportationDetail,
        }
    }

    // 未設定（auto）の場合は勝手に数値を入れない
    return {
        mode: 'auto',
        rawRate: null,
        ratePercent: null,
        isSpecialTrial: false,
        rankLabel: null,
        rateDisplayLabel: '個別固定率 未設定（自動判定／第2条のスライド制を適用）',
        shortRateLabel: '自動判定（未設定）',
        trialRewardAmountLabel: STANDARD_TRIAL_REWARD_TEXT,
        trialRewardNote: '報酬率にかかわらず一律（60分体験レッスン）',
        transportationSummary,
        transportationDetail,
    }
}

/**
 * 同意時点の profiles.override_coach_rank から DB 保存用スナップショットを構築する
 */
export function buildAgreedRateSnapshot(overrideCoachRank?: number | null): {
    agreed_reward_rate: number | null
    agreed_rate_mode: AgreedRewardRateMode
} {
    const rawRate = normalizeOverrideCoachRank(overrideCoachRank)
    if (rawRate !== null) {
        return {
            agreed_reward_rate: rawRate,
            agreed_rate_mode: 'fixed',
        }
    }
    return {
        agreed_reward_rate: null,
        agreed_rate_mode: 'auto',
    }
}

/**
 * app_configs（coach_onboarding）にフォールバック保存されたスナップショット配列を安全に復元する
 */
export function parseContractRateSnapshots(raw: unknown): CoachContractRateSnapshot[] {
    if (!Array.isArray(raw)) return []
    const result: CoachContractRateSnapshot[] = []
    for (const item of raw) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue
        const rec = item as Record<string, unknown>
        if (typeof rec.agreed_at !== 'string' || !rec.agreed_at) continue
        const mode: AgreedRewardRateMode | null =
            rec.agreed_rate_mode === 'fixed' || rec.agreed_rate_mode === 'auto'
                ? rec.agreed_rate_mode
                : null
        if (!mode) continue
        const normalizedRate = normalizeOverrideCoachRank(rec.agreed_reward_rate)
        // fixed の場合は有効な数値が必須、auto の場合は必ず null に正規化
        if (mode === 'fixed' && normalizedRate === null) continue
        result.push({
            agreed_at: rec.agreed_at,
            version: typeof rec.version === 'string' && rec.version ? rec.version : '2026-06',
            agreed_reward_rate: mode === 'fixed' ? normalizedRate : null,
            agreed_rate_mode: mode,
            signer_name: typeof rec.signer_name === 'string' ? rec.signer_name : null,
        })
    }
    return result
}

/**
 * coach_contracts の行と任意のフォールバック記録から、契約同意時点の報酬率を解決する
 */
export function resolveAgreedContractRate(
    contractRow?: ContractRateLikeRow | null,
    fallbackSnapshots?: CoachContractRateSnapshot[] | null
): ResolvedAgreedContractRate {
    const formatResolved = (
        mode: AgreedRewardRateMode,
        rawRate: number | null,
        source: 'coach_contracts' | 'onboarding_snapshot'
    ): ResolvedAgreedContractRate => {
        if (mode === 'fixed' && rawRate !== null) {
            const pct = formatRewardRatePercent(rawRate)
            const isSpecialTrial = isSpecialTrialCoachRank(rawRate)
            const isAdminRate = Math.abs(rawRate - 1.0) < 1e-8
            return {
                recorded: true,
                mode: 'fixed',
                rawRate,
                ratePercent: pct,
                isSpecialTrial,
                label: isSpecialTrial
                    ? `${pct}%（特例固定）`
                    : isAdminRate
                        ? `${pct}%（管理者）`
                        : `${pct}%（個別固定）`,
                source,
            }
        }
        return {
            recorded: true,
            mode: 'auto',
            rawRate: null,
            ratePercent: null,
            isSpecialTrial: false,
            label: '自動判定（未設定／スライド制）',
            source,
        }
    }

    if (contractRow) {
        const rawMode =
            contractRow.agreed_rate_mode === 'fixed' || contractRow.agreed_rate_mode === 'auto'
                ? contractRow.agreed_rate_mode
                : null
        const rawRate = normalizeOverrideCoachRank(contractRow.agreed_reward_rate)

        if (rawMode === 'fixed' && rawRate !== null) {
            return formatResolved('fixed', rawRate, 'coach_contracts')
        }
        if (rawMode === 'auto') {
            return formatResolved('auto', null, 'coach_contracts')
        }
        if (rawMode === null && rawRate !== null) {
            return formatResolved('fixed', rawRate, 'coach_contracts')
        }

        // DBマイグレーション未適用時のフォールバック: 同一 agreed_at のスナップショットを検索
        if (Array.isArray(fallbackSnapshots) && fallbackSnapshots.length > 0 && contractRow.agreed_at) {
            const targetTime = new Date(contractRow.agreed_at).getTime()
            const matched = fallbackSnapshots.find((s) => {
                if (s.agreed_at === contractRow.agreed_at) return true
                const snapTime = new Date(s.agreed_at).getTime()
                return Number.isFinite(targetTime) && Number.isFinite(snapTime) && Math.abs(snapTime - targetTime) <= 5000
            })
            if (matched) {
                return formatResolved(matched.agreed_rate_mode, matched.agreed_reward_rate, 'onboarding_snapshot')
            }
        }
    }

    return {
        recorded: false,
        mode: null,
        rawRate: null,
        ratePercent: null,
        isSpecialTrial: false,
        label: '記録なし（旧形式）',
        source: 'none',
    }
}

/**
 * 現在設定中の override_coach_rank と契約同意時の報酬率に差異があるか判定する
 * （旧形式の同意ログで記録なしの場合は誤検知防止のため false を返す）
 */
export function hasRewardRateDifference(
    currentOverrideCoachRank: number | null | undefined,
    agreed: ResolvedAgreedContractRate
): boolean {
    if (!agreed.recorded) return false
    const currentSnapshot = buildAgreedRateSnapshot(currentOverrideCoachRank)
    if (currentSnapshot.agreed_rate_mode !== agreed.mode) return true
    return !areOverrideCoachRanksEqual(currentSnapshot.agreed_reward_rate, agreed.rawRate)
}

/**
 * coach_contracts への新カラム挿入が「マイグレーション未適用（列未存在）」エラーか判定する
 */
export function isMissingContractRateColumnError(
    error?: { code?: string | null; message?: string | null; details?: string | null } | null
): boolean {
    if (!error) return false
    const code = (error.code || '').toUpperCase()
    const combined = `${error.message || ''} ${error.details || ''}`.toLowerCase()
    const mentionsColumn =
        combined.includes('agreed_reward_rate') || combined.includes('agreed_rate_mode')
    if (!mentionsColumn) return false
    return code === '42703' || code === 'PGRST204' || combined.includes('column') || combined.includes('schema cache')
}
