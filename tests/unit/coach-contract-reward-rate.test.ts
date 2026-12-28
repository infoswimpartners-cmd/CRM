import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
    SPECIAL_TRIAL_COACH_RANK,
    areOverrideCoachRanksEqual,
    buildAgreedRateSnapshot,
    buildCoachContractRewardTerms,
    formatRewardRatePercent,
    hasRewardRateDifference,
    isMissingContractRateColumnError,
    normalizeOverrideCoachRank,
    parseContractRateSnapshots,
    resolveAgreedContractRate,
    type CoachContractRateSnapshot,
} from '../../src/lib/coach-contract-reward'
import { persistCoachContractAgreementCore } from '../../src/lib/coach-contract-agreement'
import { parseOnboardingProgress } from '../../src/lib/coach-onboarding'
import { CompensationMemorandumBody } from '../../src/components/coach/CompensationMemorandumBody'
import { CoachContractCard } from '../../src/components/admin/CoachContractCard'

async function runTests() {
    // =========================================================================
    // 1. テストコーチ（報酬率60%設定）および全許可ランクの報酬条件生成検証
    // =========================================================================
    const terms60 = buildCoachContractRewardTerms(0.6)
    assert.equal(terms60.mode, 'fixed')
    assert.equal(terms60.rawRate, 0.6)
    assert.equal(terms60.ratePercent, 60)
    assert.equal(terms60.isSpecialTrial, false)
    assert.equal(terms60.shortRateLabel, '60%（個別固定）')
    assert.equal(terms60.trialRewardAmountLabel, '¥4,500/回')
    assert.equal(terms60.transportationSummary, '交通費込み')

    // 浮動小数点誤差（0.55 * 100 = 55.00000000000001 等）が出ないこと
    for (const [raw, expectedPct] of [
        [0.5, 50],
        [0.55, 55],
        [0.6, 60],
        [0.65, 65],
        [0.7, 70],
        [SPECIAL_TRIAL_COACH_RANK, 70],
    ] as const) {
        assert.equal(formatRewardRatePercent(raw), expectedPct, `${raw} が整数 ${expectedPct}% になること`)
        const terms = buildCoachContractRewardTerms(raw)
        assert.equal(terms.mode, 'fixed')
        assert.equal(terms.ratePercent, expectedPct)
        if (raw === SPECIAL_TRIAL_COACH_RANK) {
            assert.equal(terms.isSpecialTrial, true)
            assert.ok(terms.trialRewardAmountLabel.includes('¥5,000/回'))
        } else {
            assert.equal(terms.isSpecialTrial, false)
            assert.equal(terms.trialRewardAmountLabel, '¥4,500/回')
        }
    }

    // 0.7 と 0.7000001（特例）が厳密に区別されること
    assert.equal(areOverrideCoachRanksEqual(0.7, SPECIAL_TRIAL_COACH_RANK), false)
    assert.equal(areOverrideCoachRanksEqual(0.6, 0.6), true)
    assert.equal(areOverrideCoachRanksEqual(null, null), true)
    assert.equal(areOverrideCoachRanksEqual(0.6, null), false)

    // =========================================================================
    // 2. 報酬率未設定（auto / null）時に勝手に数値を入れないことの検証
    // =========================================================================
    for (const unsetValue of [null, undefined, '', 'auto'] as unknown[]) {
        assert.equal(normalizeOverrideCoachRank(unsetValue), null)
    }
    const termsAuto = buildCoachContractRewardTerms(null)
    assert.equal(termsAuto.mode, 'auto')
    assert.equal(termsAuto.rawRate, null)
    assert.equal(termsAuto.ratePercent, null, 'auto時に勝手なパーセント数値を持たないこと')
    assert.equal(termsAuto.rankLabel, null)
    assert.equal(termsAuto.shortRateLabel, '自動判定（未設定）')
    assert.equal(termsAuto.trialRewardAmountLabel, '¥4,500/回')
    assert.equal(termsAuto.transportationSummary, '交通費込み')

    // =========================================================================
    // 3. 報酬覚書コンポーネント（CompensationMemorandumBody）実レンダリング検証
    // =========================================================================
    const html60 = renderToStaticMarkup(
        React.createElement(CompensationMemorandumBody, {
            overrideCoachRank: 0.6,
            coachName: 'テストコーチ（検証用）',
            termsHeadingLabel: 'あなたの適用条件',
            compact: true,
        })
    )
    assert.ok(html60.includes('60%'), 'テストコーチ60%の報酬覚書に 60% が表示されること')
    assert.ok(html60.includes('個別合意（固定報酬率）'), '個別合意（固定報酬率）が明記されること')
    assert.ok(html60.includes('¥4,500/回'), '体験レッスン報酬（¥4,500/回）が明記されること')
    assert.ok(html60.includes('交通費込み'), '交通費込みである旨が明記されること')
    assert.ok(html60.includes('テストコーチ（検証用）'), '対象コーチ氏名が表示されること')
    assert.ok(html60.includes('個別適用'), 'スライド表の該当行（60%）が強調表示されること')
    // 既存料金テーブルの数値が推測変更されていないこと
    assert.ok(html60.includes('10,000円') && html60.includes('14,000円') && html60.includes('18,000円'))
    assert.ok(html60.includes('4,500円'))

    const htmlAuto = renderToStaticMarkup(
        React.createElement(CompensationMemorandumBody, {
            overrideCoachRank: null,
            coachName: 'テストコーチ（auto検証）',
            termsHeadingLabel: 'あなたの適用条件',
            compact: true,
        })
    )
    assert.ok(htmlAuto.includes('個別固定率 未設定'), 'auto時は「個別固定率 未設定」と表示されること')
    assert.ok(htmlAuto.includes('自動判定（下記第2条のスライド制を適用）'), 'スライド制適用が明記されること')
    assert.ok(htmlAuto.includes('¥4,500/回'), 'auto時でも体験レッスン報酬 ¥4,500/回 が明記されること')
    assert.ok(htmlAuto.includes('交通費込み'), 'auto時でも交通費込みが明記されること')
    assert.equal(htmlAuto.includes('個別適用'), false, 'auto時は特定パーセント行に個別適用バッジを付けないこと')
    assert.equal(htmlAuto.includes('個別合意（固定報酬率）'), false, 'auto時に勝手な固定率ラベルを出さないこと')

    // =========================================================================
    // 4. 契約同意記録（persistCoachContractAgreementCore）への同意時点報酬率保存検証
    // =========================================================================
    const fakeCoachId = 'test-coach-0035-uuid'
    let dbOverrideCoachRank: number | null = 0.6
    const insertedContractRows: Record<string, unknown>[] = []
    const savedFallbackSnapshots: CoachContractRateSnapshot[] = []
    const agreedAtIso = '2026-12-28T04:00:00.000Z'

    // 4-A. マイグレーション適用済みDB・60%設定で同意実行
    const agreeRes60 = await persistCoachContractAgreementCore({
        coachId: fakeCoachId,
        signerName: 'テスト コーチ',
        signerAddress: '東京都渋谷区テスト1-2-3',
        includeNda: true,
        ipAddress: '127.0.0.1',
        userAgent: 'unit-test-agent',
        agreedAt: agreedAtIso,
        version: '2026-06',
        expectedOverrideCoachRank: 0.6,
        fetchCoachOverrideRank: async () => ({ overrideCoachRank: dbOverrideCoachRank }),
        insertContracts: async (rows) => {
            insertedContractRows.push(...rows)
            return { error: null }
        },
        appendFallbackRateSnapshot: async (snap) => {
            savedFallbackSnapshots.push(snap)
            return { error: null }
        },
    })

    assert.equal(agreeRes60.success, true, '60%設定コーチの同意処理が成功すること')
    assert.equal(agreeRes60.agreedRewardRate, 0.6)
    assert.equal(agreeRes60.agreedRateMode, 'fixed')
    assert.equal(agreeRes60.usedFallbackSnapshot, false)
    assert.equal(insertedContractRows.length, 3, '基本契約・覚書・NDAの3行がINSERTされること')
    assert.equal(savedFallbackSnapshots.length, 0, '主系INSERT成功時は不要なフォールバック書込を行わないこと')

    // PostgREST PGRST102 対策: バルク INSERT の全行でキー集合が完全一致すること
    const keySets = insertedContractRows.map((r) => Object.keys(r).sort().join(','))
    assert.equal(new Set(keySets).size, 1, '全INSERT行のキー集合が統一されていること')

    const basicRow = insertedContractRows.find((r) => r.contract_type === 'basic_agreement')!
    const memoRow = insertedContractRows.find((r) => r.contract_type === 'compensation_memorandum')!
    const ndaRow = insertedContractRows.find((r) => r.contract_type === 'nda')!

    assert.equal(memoRow.agreed_reward_rate, 0.6, '報酬覚書の同意記録に 0.6 が保存されること')
    assert.equal(memoRow.agreed_rate_mode, 'fixed', '報酬覚書の同意記録に fixed が保存されること')
    assert.equal(basicRow.agreed_reward_rate, null)
    assert.equal(basicRow.agreed_rate_mode, null)
    assert.equal(ndaRow.agreed_reward_rate, null)
    assert.equal(ndaRow.agreed_rate_mode, null)

    // 4-B. 後からコーチの報酬率を 60% → 65% に変更しても、同意記録の 60% が追えること
    dbOverrideCoachRank = 0.65
    const resolvedAfterChange = resolveAgreedContractRate({
        agreed_at: String(memoRow.agreed_at),
        agreed_reward_rate: memoRow.agreed_reward_rate as number,
        agreed_rate_mode: memoRow.agreed_rate_mode as string,
    })
    assert.equal(resolvedAfterChange.recorded, true)
    assert.equal(resolvedAfterChange.ratePercent, 60, '後から65%に変わっても同意時の60%が追えること')
    assert.equal(resolvedAfterChange.label, '60%（個別固定）')
    assert.equal(resolvedAfterChange.source, 'coach_contracts')
    assert.equal(
        hasRewardRateDifference(dbOverrideCoachRank, resolvedAfterChange),
        true,
        '設定中(65%)と同意時(60%)の差異が検知されること'
    )
    assert.equal(
        hasRewardRateDifference(0.6, resolvedAfterChange),
        false,
        '一致している場合は差異なしになること'
    )

    // 4-C. auto（未設定）コーチの同意実行 → 勝手に0.5等を入れず agreed_rate_mode='auto', agreed_reward_rate=null
    const autoRows: Record<string, unknown>[] = []
    const agreeResAuto = await persistCoachContractAgreementCore({
        coachId: 'test-coach-auto',
        signerName: 'テスト 自動コーチ',
        signerAddress: '東京都渋谷区テスト2-3-4',
        includeNda: true,
        ipAddress: '127.0.0.1',
        userAgent: 'unit-test-agent',
        agreedAt: agreedAtIso,
        version: '2026-06',
        expectedOverrideCoachRank: null,
        fetchCoachOverrideRank: async () => ({ overrideCoachRank: null }),
        insertContracts: async (rows) => {
            autoRows.push(...rows)
            return { error: null }
        },
        appendFallbackRateSnapshot: async () => ({ error: null }),
    })
    assert.equal(agreeResAuto.success, true)
    assert.equal(agreeResAuto.agreedRewardRate, null)
    assert.equal(agreeResAuto.agreedRateMode, 'auto')
    const autoMemoRow = autoRows.find((r) => r.contract_type === 'compensation_memorandum')!
    assert.equal(autoMemoRow.agreed_reward_rate, null)
    assert.equal(autoMemoRow.agreed_rate_mode, 'auto')

    // 4-D. 画面表示時と同意実行時で報酬率が変更されていた場合の TOCTOU 防御
    let mismatchInsertCalled = false
    const mismatchRes = await persistCoachContractAgreementCore({
        coachId: fakeCoachId,
        signerName: 'テスト コーチ',
        signerAddress: '東京都渋谷区テスト1-2-3',
        includeNda: true,
        ipAddress: '127.0.0.1',
        userAgent: 'unit-test-agent',
        agreedAt: agreedAtIso,
        version: '2026-06',
        expectedOverrideCoachRank: 0.6,
        fetchCoachOverrideRank: async () => ({ overrideCoachRank: 0.55 }),
        insertContracts: async () => {
            mismatchInsertCalled = true
            return { error: null }
        },
        appendFallbackRateSnapshot: async () => ({ error: null }),
    })
    assert.equal(mismatchRes.success, false)
    assert.equal(mismatchRes.code, 'RATE_MISMATCH')
    assert.equal(mismatchInsertCalled, false, 'レート不整合時はINSERTしないこと')

    // 4-E. DBマイグレーション未適用時のゼロダウンタイムフォールバック検証
    const fallbackRows: Record<string, unknown>[] = []
    const fallbackSnaps: CoachContractRateSnapshot[] = []
    let insertAttempt = 0
    const fallbackRes = await persistCoachContractAgreementCore({
        coachId: 'test-coach-unmigrated',
        signerName: 'テスト 未移行コーチ',
        signerAddress: '東京都渋谷区テスト3-4-5',
        includeNda: true,
        ipAddress: '127.0.0.1',
        userAgent: 'unit-test-agent',
        agreedAt: agreedAtIso,
        version: '2026-06',
        expectedOverrideCoachRank: 0.6,
        fetchCoachOverrideRank: async () => ({ overrideCoachRank: 0.6 }),
        insertContracts: async (rows) => {
            insertAttempt += 1
            if (insertAttempt === 1) {
                return {
                    error: {
                        code: 'PGRST204',
                        message: "Could not find the 'agreed_reward_rate' column of 'coach_contracts' in the schema cache",
                    },
                }
            }
            fallbackRows.push(...rows)
            return { error: null }
        },
        appendFallbackRateSnapshot: async (snap) => {
            fallbackSnaps.push(snap)
            return { error: null }
        },
    })
    assert.equal(fallbackRes.success, true)
    assert.equal(fallbackRes.usedFallbackSnapshot, true)
    assert.equal(insertAttempt, 2, '列未存在エラー時に基本列でリトライされること')
    assert.equal(fallbackRows.length, 3)
    assert.equal('agreed_reward_rate' in fallbackRows[0], false)
    assert.equal(fallbackSnaps.length, 1)
    assert.equal(fallbackSnaps[0].agreed_reward_rate, 0.6)
    assert.equal(fallbackSnaps[0].agreed_rate_mode, 'fixed')

    // coach_onboarding JSON ラウンドトリップ＋フォールバック復元検証
    const parsedProgress = parseOnboardingProgress(
        JSON.stringify({
            schema_version: 2,
            started_at: agreedAtIso,
            updated_at: agreedAtIso,
            current_step: 3,
            completed_steps: [1, 2],
            step_completed_at: { '2': agreedAtIso },
            contract_rate_snapshots: fallbackSnaps,
        })
    )
    assert.ok(parsedProgress?.contract_rate_snapshots?.length === 1)
    const resolvedFromFallback = resolveAgreedContractRate(
        { agreed_at: agreedAtIso, agreed_reward_rate: null, agreed_rate_mode: null },
        parsedProgress?.contract_rate_snapshots
    )
    assert.equal(resolvedFromFallback.recorded, true)
    assert.equal(resolvedFromFallback.ratePercent, 60)
    assert.equal(resolvedFromFallback.source, 'onboarding_snapshot')

    // エラー判定ユーティリティの負例チェック
    assert.equal(
        isMissingContractRateColumnError({ code: '23505', message: 'duplicate key value' }),
        false
    )
    assert.deepEqual(buildAgreedRateSnapshot(0.6), {
        agreed_reward_rate: 0.6,
        agreed_rate_mode: 'fixed',
    })
    assert.deepEqual(buildAgreedRateSnapshot(null), {
        agreed_reward_rate: null,
        agreed_rate_mode: 'auto',
    })
    assert.equal(parseContractRateSnapshots([{ agreed_at: agreedAtIso, agreed_rate_mode: 'fixed', agreed_reward_rate: null }]).length, 0)

    // =========================================================================
    // 5. 既存コーチの旧形式同意ログ（書き換え禁止）の互換性検証
    // =========================================================================
    const legacyResolved = resolveAgreedContractRate(
        { agreed_at: '2026-10-26T00:00:00.000Z', agreed_reward_rate: null, agreed_rate_mode: null },
        null
    )
    assert.equal(legacyResolved.recorded, false)
    assert.equal(legacyResolved.label, '記録なし（旧形式）')
    assert.equal(hasRewardRateDifference(0.6, legacyResolved), false, '旧形式ログでは差異警告を出さないこと')

    // マイグレーションSQL（コメント除去後）が既存レコードを一切 UPDATE / DELETE しないことの静的検証
    const migrationPath = path.resolve(
        __dirname,
        '../../supabase/migrations/20261228130000_add_agreed_reward_rate_to_coach_contracts.sql'
    )
    const migrationSql = fs.readFileSync(migrationPath, 'utf8')
    const migrationSqlNoComments = migrationSql.replace(/--.*$/gm, '')
    assert.equal(
        /\b(UPDATE|DELETE|TRUNCATE)\b/i.test(migrationSqlNoComments),
        false,
        'マイグレーションSQLに既存データ書き換え文が含まれないこと'
    )
    assert.ok(migrationSql.includes('agreed_reward_rate'), 'agreed_reward_rate 列追加が含まれること')
    assert.ok(migrationSql.includes('agreed_rate_mode'), 'agreed_rate_mode 列追加が含まれること')

    // オンボーディング画面・管理画面の配線確認（override_coach_rank が覚書・同意アクションへ伝播していること）
    const wizardSrc = fs.readFileSync(
        path.resolve(__dirname, '../../src/components/coach/CoachOnboardingWizard.tsx'),
        'utf8'
    )
    assert.ok(wizardSrc.includes('CompensationMemorandumBody'), 'CoachOnboardingWizard が共通報酬覚書コンポーネントを使用していること')
    assert.ok(wizardSrc.includes('expectedOverrideCoachRank: profile.override_coach_rank ?? null'), '同意アクションへ表示時点の報酬率を渡していること')

    const onboardingPageSrc = fs.readFileSync(
        path.resolve(__dirname, '../../src/app/coach/onboarding/page.tsx'),
        'utf8'
    )
    assert.ok(onboardingPageSrc.includes('override_coach_rank: profile.override_coach_rank'), 'onboarding page が override_coach_rank をウィザードへ渡していること')

    const adminDetailSrc = fs.readFileSync(
        path.resolve(__dirname, '../../src/app/(dashboard)/admin/coaches/[id]/page.tsx'),
        'utf8'
    )
    assert.ok(adminDetailSrc.includes('admin-detail-current-rate'), '管理画面コーチ詳細に設定中の報酬率表示があること')
    assert.ok(adminDetailSrc.includes('admin-detail-agreed-rate'), '管理画面コーチ詳細に契約同意時の報酬率表示があること')

    // =========================================================================
    // 6. 管理画面コーチ詳細（CoachContractCard）実レンダリング検証
    // =========================================================================
    const cardHtmlSame = renderToStaticMarkup(
        React.createElement(CoachContractCard, {
            contracts: [
                {
                    id: 'c-basic',
                    contract_type: 'basic_agreement',
                    version: '2026-06',
                    signer_name: 'テスト コーチ',
                    signer_address: '東京都渋谷区テスト1-2-3',
                    ip_address: '127.0.0.1',
                    user_agent: 'test',
                    agreed_at: agreedAtIso,
                },
                {
                    id: 'c-memo',
                    contract_type: 'compensation_memorandum',
                    version: '2026-06',
                    signer_name: 'テスト コーチ',
                    signer_address: '東京都渋谷区テスト1-2-3',
                    ip_address: '127.0.0.1',
                    user_agent: 'test',
                    agreed_at: agreedAtIso,
                    agreed_reward_rate: 0.6,
                    agreed_rate_mode: 'fixed',
                },
            ],
            onboardingCompletedAt: null,
            coachId: fakeCoachId,
            currentOverrideCoachRank: 0.6,
        })
    )
    assert.ok(cardHtmlSame.includes('同意時の報酬率'), '管理画面カードに同意時の報酬率ラベルが表示されること')
    assert.ok(cardHtmlSame.includes('60%（個別固定）'), '同意時の報酬率 60%（個別固定）が表示されること')
    assert.equal(cardHtmlSame.includes('差異あり'), false, '現在設定と一致時は差異警告が出ないこと')

    const cardHtmlChanged = renderToStaticMarkup(
        React.createElement(CoachContractCard, {
            contracts: [
                {
                    id: 'c-memo',
                    contract_type: 'compensation_memorandum',
                    version: '2026-06',
                    signer_name: 'テスト コーチ',
                    signer_address: '東京都渋谷区テスト1-2-3',
                    ip_address: '127.0.0.1',
                    user_agent: 'test',
                    agreed_at: agreedAtIso,
                    agreed_reward_rate: 0.6,
                    agreed_rate_mode: 'fixed',
                },
            ],
            onboardingCompletedAt: agreedAtIso,
            coachId: fakeCoachId,
            currentOverrideCoachRank: 0.65,
        })
    )
    assert.ok(cardHtmlChanged.includes('60%（個別固定）'), '変更後も同意時の60%が表示され続けること')
    assert.ok(cardHtmlChanged.includes('現在設定（65%（個別固定））と差異あり'), '現在設定との差異が明示されること')

    console.log('✅ All coach-contract-reward-rate unit, rendering & persistence tests passed!')
}

runTests().catch((err) => {
    console.error('❌ coach-contract-reward-rate tests failed:', err)
    process.exit(1)
})
