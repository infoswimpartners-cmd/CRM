import {
    areOverrideCoachRanksEqual,
    buildAgreedRateSnapshot,
    isMissingContractRateColumnError,
    type AgreedRewardRateMode,
    type CoachContractRateSnapshot,
} from '@/lib/coach-contract-reward'

export interface PersistCoachContractAgreementParams {
    coachId: string
    signerName: string
    signerAddress: string
    includeNda: boolean
    ipAddress: string
    userAgent: string
    agreedAt: string
    version: string
    /** 画面表示時点の override_coach_rank（指定時はサーバー保存値と突合し途中変更を検知） */
    expectedOverrideCoachRank?: number | null
    /** サーバー側から最新の profiles.override_coach_rank を取得する関数 */
    fetchCoachOverrideRank: (coachId: string) => Promise<{
        overrideCoachRank: number | null
        error?: string | null
    }>
    /** coach_contracts への INSERT を実行する関数 */
    insertContracts: (rows: Record<string, unknown>[]) => Promise<{
        error?: { code?: string | null; message?: string | null; details?: string | null } | null
    }>
    /** マイグレーション未適用フォールバック時に同意時点スナップショットを追記保存する関数 */
    appendFallbackRateSnapshot: (snapshot: CoachContractRateSnapshot) => Promise<{
        error?: string | null
    }>
}

export interface PersistCoachContractAgreementResult {
    success: boolean
    error?: string
    code?: 'PROFILE_FETCH_ERROR' | 'RATE_MISMATCH' | 'INSERT_ERROR'
    agreedAt?: string
    agreedRewardRate?: number | null
    agreedRateMode?: AgreedRewardRateMode
    usedFallbackSnapshot?: boolean
}

/**
 * 契約同意ログ（基本契約・報酬覚書・NDA）へ同意時点の報酬率を含めて不変保存するコア処理。
 * - 報酬率は必ずサーバー側の profiles.override_coach_rank を正とし、クライアント偽装を許さない
 * - 既存コーチの契約同意レコードは一切 UPDATE / 書き換えしない（新規 INSERT のみ）
 * - PostgREST のバルク INSERT 制約（PGRST102）を満たすため、全行でキー構造を統一する
 * - DBマイグレーション未適用環境でもクラッシュせずフォールバック記録へ同意時点レートを保全する
 */
export async function persistCoachContractAgreementCore(
    params: PersistCoachContractAgreementParams
): Promise<PersistCoachContractAgreementResult> {
    const profileRes = await params.fetchCoachOverrideRank(params.coachId)
    if (profileRes.error) {
        return {
            success: false,
            code: 'PROFILE_FETCH_ERROR',
            error: '報酬条件の確認に失敗しました。時間をおいて再度お試しください。',
        }
    }

    const rateSnapshot = buildAgreedRateSnapshot(profileRes.overrideCoachRank)

    // 画面表示時と同意実行時で報酬率が変更されていた場合は再確認を促す
    if (
        params.expectedOverrideCoachRank !== undefined &&
        !areOverrideCoachRanksEqual(params.expectedOverrideCoachRank, rateSnapshot.agreed_reward_rate)
    ) {
        return {
            success: false,
            code: 'RATE_MISMATCH',
            error: '報酬条件が更新されました。画面を再読み込みして最新の報酬覚書をご確認の上、再度ご同意ください。',
        }
    }

    const baseRows: Record<string, unknown>[] = [
        {
            coach_id: params.coachId,
            contract_type: 'basic_agreement',
            version: params.version,
            signer_name: params.signerName,
            signer_address: params.signerAddress,
            ip_address: params.ipAddress,
            user_agent: params.userAgent,
            agreed_at: params.agreedAt,
        },
        {
            coach_id: params.coachId,
            contract_type: 'compensation_memorandum',
            version: params.version,
            signer_name: params.signerName,
            signer_address: params.signerAddress,
            ip_address: params.ipAddress,
            user_agent: params.userAgent,
            agreed_at: params.agreedAt,
        },
        ...(params.includeNda
            ? [
                  {
                      coach_id: params.coachId,
                      contract_type: 'nda',
                      version: params.version,
                      signer_name: params.signerName,
                      signer_address: params.signerAddress,
                      ip_address: params.ipAddress,
                      user_agent: params.userAgent,
                      agreed_at: params.agreedAt,
                  },
              ]
            : []),
    ]

    // PostgREST のバルク INSERT は全オブジェクトで同一キーが必須のため、
    // 報酬覚書行のみ同意時点の率・モードを設定し、他行には明示的に null を付与する
    const rowsWithRate: Record<string, unknown>[] = baseRows.map((row) =>
        row.contract_type === 'compensation_memorandum'
            ? {
                  ...row,
                  agreed_reward_rate: rateSnapshot.agreed_reward_rate,
                  agreed_rate_mode: rateSnapshot.agreed_rate_mode,
              }
            : {
                  ...row,
                  agreed_reward_rate: null,
                  agreed_rate_mode: null,
              }
    )

    const primaryRes = await params.insertContracts(rowsWithRate)
    if (!primaryRes.error) {
        return {
            success: true,
            agreedAt: params.agreedAt,
            agreedRewardRate: rateSnapshot.agreed_reward_rate,
            agreedRateMode: rateSnapshot.agreed_rate_mode,
            usedFallbackSnapshot: false,
        }
    }

    // DBマイグレーション未適用時のみ、基本列INSERT＋coach_onboardingスナップショットへフォールバック
    if (isMissingContractRateColumnError(primaryRes.error)) {
        const fallbackInsertRes = await params.insertContracts(baseRows)
        if (fallbackInsertRes.error) {
            return {
                success: false,
                code: 'INSERT_ERROR',
                error: '契約同意ログの保存に失敗しました。管理者に連絡してください。',
            }
        }

        const snapshotRes = await params.appendFallbackRateSnapshot({
            agreed_at: params.agreedAt,
            version: params.version,
            agreed_reward_rate: rateSnapshot.agreed_reward_rate,
            agreed_rate_mode: rateSnapshot.agreed_rate_mode,
            signer_name: params.signerName,
        })
        if (snapshotRes.error) {
            console.warn(
                '[coach-contract] fallback rate snapshot save warning:',
                snapshotRes.error
            )
        }

        return {
            success: true,
            agreedAt: params.agreedAt,
            agreedRewardRate: rateSnapshot.agreed_reward_rate,
            agreedRateMode: rateSnapshot.agreed_rate_mode,
            usedFallbackSnapshot: true,
        }
    }

    return {
        success: false,
        code: 'INSERT_ERROR',
        error: '契約同意ログの保存に失敗しました。管理者に連絡してください。',
    }
}
