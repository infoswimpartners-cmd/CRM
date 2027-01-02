import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { ALLOWED_TEST_CUSTOMER, assertCustomerProtection } from '../e2e/helpers/mock-factory'
import {
    buildCoachQuickProposeUrl,
    buildCustomerScheduleSelectUrl,
    createCoachQuickProposeToken,
    createCustomerScheduleSelectToken,
    verifyCoachQuickProposeToken,
    verifyCustomerScheduleSelectToken,
} from '../../src/lib/proposal-token'
import {
    buildProposalSlotTimes,
    detectScarceScheduleLead,
    formatCoachGenderLabel,
    formatCustomerFirstDisplayName,
    formatProposalPresetTagLabels,
    groupProposalsForCustomer,
    isNoScheduleLead,
    normalizeCoachGender,
    parseProposalAutomationSettings,
    sanitizeProposalPresetTags,
} from '../../src/lib/lead-schedule-proposal'
import {
    buildProposalCancelPostbackData,
    buildProposalConfirmPostbackData,
    buildProposalPickPostbackData,
    buildTrialProposalConfirmLineFlex,
    buildTrialProposalEmailContent,
    buildTrialProposalLineMessages,
    parseTrialProposalPostbackData,
} from '../../src/lib/line-trial-proposal-card'
import {
    evaluateLeadEscalationReason,
    shouldSendProposalReminder,
} from '../../src/lib/lead-proposal-dispatcher'

function readProjectFile(relativePath: string): string {
    const fullPath = path.resolve(__dirname, '../..', relativePath)
    assert.ok(fs.existsSync(fullPath), `対象ファイルが存在すること: ${relativePath}`)
    return fs.readFileSync(fullPath, 'utf-8')
}

function runTests() {
    // R4 テスト顧客保護チェック: 会員番号 0035（テスト太郎）のみを使用
    assertCustomerProtection(ALLOWED_TEST_CUSTOMER)

    const prevSecret = process.env.PROPOSAL_TOKEN_SECRET
    const prevAppUrl = process.env.NEXT_PUBLIC_APP_URL

    try {
        process.env.PROPOSAL_TOKEN_SECRET = 'unit-test-secret-proposal-0035'
        process.env.NEXT_PUBLIC_APP_URL = 'https://manager.swim-partners.com/'

        // =====================================================================
        // 1. 署名付きトークン（ドメイン分離・改ざん検知・期限切れ検知）
        // =====================================================================
        {
            const leadId = 'lead-0035-proposal'
            const coachId = 'coach-0035-proposal'

            const coachToken = createCoachQuickProposeToken(leadId, coachId)
            const verifiedCoach = verifyCoachQuickProposeToken(coachToken)
            assert.equal(verifiedCoach.valid, true)
            if (verifiedCoach.valid) {
                assert.equal(verifiedCoach.leadId, leadId)
                assert.equal(verifiedCoach.coachId, coachId)
            }

            // ドメイン分離：コーチ用トークンを顧客用検証へ渡すと必ず拒否されること
            const crossVerify = verifyCustomerScheduleSelectToken(coachToken)
            assert.equal(crossVerify.valid, false)

            // 改ざん検知
            const tampered = `${coachToken.slice(0, -2)}xx`
            assert.equal(verifyCoachQuickProposeToken(tampered).valid, false)

            // 期限切れ検知
            const expiredToken = createCustomerScheduleSelectToken(leadId, 1, -10)
            const expiredRes = verifyCustomerScheduleSelectToken(expiredToken)
            assert.equal(expiredRes.valid, false)
            if (!expiredRes.valid) {
                assert.equal(expiredRes.reason, 'expired')
            }

            // URL生成
            const coachUrl = new URL(buildCoachQuickProposeUrl(leadId, coachId))
            assert.equal(coachUrl.pathname, '/propose/quick')
            assert.ok(coachUrl.searchParams.get('t'))

            const customerUrl = new URL(buildCustomerScheduleSelectUrl(leadId, 2))
            assert.equal(customerUrl.pathname, '/trial/select')
            const verifiedCust = verifyCustomerScheduleSelectToken(customerUrl.searchParams.get('t') || '')
            assert.equal(verifiedCust.valid, true)
            if (verifiedCust.valid) {
                assert.equal(verifiedCust.roundNo, 2)
            }
        }

        // =====================================================================
        // 2. 希望日程少・未定検知 & 定型タグホワイトリスト & スロット時刻・グルーピング
        // =====================================================================
        {
            const now = new Date('2026-12-21T12:00:00+09:00')

            const undecided = detectScarceScheduleLead(
                { datetime1: '日程未定（相談して決めたい）' },
                now
            )
            assert.equal(undecided.isScarce, true)
            assert.equal(undecided.isUndecided, true)

            const singleDate = detectScarceScheduleLead(
                { datetime1: '2026-12-28 16:00〜18:00', datetime2: null, datetime3: null },
                now
            )
            assert.equal(singleDate.isScarce, true)
            assert.equal(singleDate.validDateCount, 1)

            const plentyDates = detectScarceScheduleLead(
                {
                    datetime1: '2026-12-28 16:00〜18:00',
                    datetime2: '2026-12-29 10:00〜12:00',
                    datetime3: '2026-12-30 13:00〜17:00',
                },
                now
            )
            assert.equal(plentyDates.isScarce, false)
            assert.equal(plentyDates.validDateCount, 3)

            // 定型タグホワイトリスト（自由記述・未知値排除）
            const sanitizedTags = sanitizeProposalPresetTags([
                'indoor_heated',
                'free_text_injection',
                'parking_available',
                'indoor_heated',
            ])
            assert.deepEqual(sanitizedTags, ['indoor_heated', 'parking_available'])
            assert.deepEqual(formatProposalPresetTagLabels(sanitizedTags), [
                '屋内温水プール',
                '駐車場あり',
            ])

            // 提案枠の時刻＆有効期限計算（60分 / 90分 / 2名個別120分）
            const slot60 = buildProposalSlotTimes({
                dateStr: '2026-12-28',
                startHour: 16,
                startMinute: 0,
                baseDurationMinutes: 60,
                hasSecondStudent: false,
                splitIndividual: true,
                ttlHours: 36,
                nowDate: now,
            })
            assert.equal(slot60.durationMinutes, 60)
            assert.equal(slot60.formattedDatetime, '2026-12-28 16:00〜17:00')
            assert.ok(new Date(slot60.expiresAtIso).getTime() < new Date(slot60.startTimeIso).getTime())

            const slot2Students = buildProposalSlotTimes({
                dateStr: '2026-12-28',
                startHour: 14,
                startMinute: 30,
                baseDurationMinutes: 60,
                hasSecondStudent: true,
                splitIndividual: true,
                ttlHours: 36,
                nowDate: now,
            })
            assert.equal(slot2Students.durationMinutes, 120)
            assert.equal(slot2Students.formattedDatetime, '2026-12-28 14:30〜16:30')

            // 過去日時はエラー
            assert.throws(() =>
                buildProposalSlotTimes({
                    dateStr: '2026-12-20',
                    startHour: 10,
                    startMinute: 0,
                    baseDurationMinutes: 60,
                    hasSecondStudent: false,
                    splitIndividual: true,
                    nowDate: now,
                })
            )

            // 同一日時・同一会場のグルーピング（適合スコア最上位コーチを優先）
            const grouped = groupProposalsForCustomer(
                [
                    {
                        id: 'prop-low',
                        coach_id: 'coach-low',
                        start_time: '2026-12-28T07:00:00.000Z',
                        end_time: '2026-12-28T08:00:00.000Z',
                        duration_minutes: 60,
                        formatted_datetime: '2026-12-28 16:00〜17:00',
                        location: '代官山スポーツプラザ',
                        preset_tags: ['indoor_heated'],
                        expires_at: '2026-12-23T03:00:00.000Z',
                        coachScore: 30,
                    },
                    {
                        id: 'prop-high',
                        coach_id: 'coach-high',
                        start_time: '2026-12-28T07:00:00.000Z',
                        end_time: '2026-12-28T08:00:00.000Z',
                        duration_minutes: 60,
                        formatted_datetime: '2026-12-28 16:00〜17:00',
                        location: '代官山スポーツプラザ',
                        preset_tags: ['station_near'],
                        expires_at: '2026-12-23T06:00:00.000Z',
                        coachScore: 80,
                    },
                    {
                        id: 'prop-expired',
                        coach_id: 'coach-exp',
                        start_time: '2026-12-29T07:00:00.000Z',
                        end_time: '2026-12-29T08:00:00.000Z',
                        duration_minutes: 60,
                        formatted_datetime: '2026-12-29 16:00〜17:00',
                        location: '渋谷プール',
                        expires_at: '2026-12-20T00:00:00.000Z',
                        coachScore: 90,
                    },
                ],
                now
            )
            assert.equal(grouped.length, 1, '同一日時・会場が1枠へ統合され期限切れ枠が除外されること')
            assert.equal(grouped[0].proposalId, 'prop-high', '適合スコア最上位コーチ枠が代表に選ばれること')
            assert.deepEqual(grouped[0].mergedProposalIds, ['prop-high', 'prop-low'])
            assert.ok(grouped[0].presetTagLabels.includes('屋内温水プール'))
            assert.ok(grouped[0].presetTagLabels.includes('駅から徒歩圏内'))

            // 安全デフォルト設定の確認（自動送信はデフォルト OFF）
            const defaultSettings = parseProposalAutomationSettings([])
            assert.equal(defaultSettings.autoSendEnabled, false)
            assert.equal(defaultSettings.ttlHours, 36)

            // 公開表示用の苗字抽出
            assert.equal(formatCustomerFirstDisplayName('テスト 太郎'), 'テスト')
            assert.equal(formatCustomerFirstDisplayName('テスト　太郎'), 'テスト')
        }

        // =====================================================================
        // 3. LINE Flexカード & メールフォールバックビルダー
        // =====================================================================
        {
            const sampleSlots = groupProposalsForCustomer(
                [
                    {
                        id: 'p1',
                        coach_id: 'c1',
                        start_time: '2026-12-28T07:00:00.000Z',
                        end_time: '2026-12-28T08:00:00.000Z',
                        duration_minutes: 60,
                        formatted_datetime: '2026-12-28 16:00〜17:00',
                        location: '代官山スポーツプラザ',
                        expires_at: '2026-12-23T06:00:00.000Z',
                    },
                ],
                new Date('2026-12-21T12:00:00+09:00')
            )
            const selectUrl = 'https://manager.swim-partners.com/trial/select?t=sample'
            const built = buildTrialProposalLineMessages({
                customerName: ALLOWED_TEST_CUSTOMER.full_name,
                slots: sampleSlots,
                selectUrl,
            })
            assert.equal(built.messages.length, 2)
            assert.equal(built.messages[0].type, 'text')
            assert.equal(built.messages[1].type, 'flex')
            assert.ok(built.messages[0].text.includes('この時点で料金は発生いたしません'))
            assert.ok(built.historyText.includes(selectUrl))

            const mail = buildTrialProposalEmailContent({
                customerName: ALLOWED_TEST_CUSTOMER.full_name,
                slots: sampleSlots,
                selectUrl,
            })
            assert.ok(mail.subject.includes('体験レッスン日程のご提案'))
            assert.ok(mail.text.includes(selectUrl))
        }

        // =====================================================================
        // 4. 定期バッチ処理の安全判定（LINE返信時の誤リマインド完全停止・エスカレーション）
        // =====================================================================
        {
            const now = new Date('2026-12-23T12:00:00+09:00')

            // LINE返信済みの場合は絶対にリマインドしないこと
            assert.equal(
                shouldSendProposalReminder({
                    proposalStatus: 'sent_to_customer',
                    proposalLastSentAt: '2026-12-22T10:00:00+09:00',
                    proposalReminderSentAt: null,
                    proposalCustomerRepliedAt: '2026-12-22T15:00:00+09:00',
                    earliestSlotExpiresAt: '2026-12-24T00:00:00+09:00',
                    reminderHours: 24,
                    nowDate: now,
                }),
                false,
                '公式LINEへ返信済みの顧客には自動リマインドを送らないこと'
            )

            // 未返信かつ24時間経過時はリマインド対象になること
            assert.equal(
                shouldSendProposalReminder({
                    proposalStatus: 'sent_to_customer',
                    proposalLastSentAt: '2026-12-22T10:00:00+09:00',
                    proposalReminderSentAt: null,
                    proposalCustomerRepliedAt: null,
                    earliestSlotExpiresAt: '2026-12-24T00:00:00+09:00',
                    reminderHours: 24,
                    nowDate: now,
                }),
                true
            )

            // 既リマインド済みは二度送らないこと
            assert.equal(
                shouldSendProposalReminder({
                    proposalStatus: 'sent_to_customer',
                    proposalLastSentAt: '2026-12-22T10:00:00+09:00',
                    proposalReminderSentAt: '2026-12-23T10:00:00+09:00',
                    proposalCustomerRepliedAt: null,
                    earliestSlotExpiresAt: '2026-12-24T00:00:00+09:00',
                    reminderHours: 24,
                    nowDate: now,
                }),
                false
            )

            // エスカレーション判定：24h提案0件
            const noOffer = evaluateLeadEscalationReason({
                leadStatus: '募集開始',
                assignedCoachId: null,
                proposalStatus: 'none',
                proposalEscalatedAt: null,
                proposalLastSentAt: null,
                proposalCustomerRepliedAt: null,
                createdAt: '2026-12-22T10:00:00+09:00',
                activeProposalCount: 0,
                totalProposalCount: 0,
                noOfferEscalateHours: 24,
                nowDate: now,
            })
            assert.equal(noOffer.shouldEscalate, true)
            assert.equal(noOffer.reasonCode, 'no_offer_timeout')

            // エスカレーション判定：LINE返信済みなら48h無反応エスカレーションしない
            const repliedNoEsc = evaluateLeadEscalationReason({
                leadStatus: '募集開始',
                assignedCoachId: null,
                proposalStatus: 'sent_to_customer',
                proposalEscalatedAt: null,
                proposalLastSentAt: '2026-12-20T10:00:00+09:00',
                proposalCustomerRepliedAt: '2026-12-20T15:00:00+09:00',
                createdAt: '2026-12-19T10:00:00+09:00',
                activeProposalCount: 1,
                totalProposalCount: 1,
                noOfferEscalateHours: 24,
                nowDate: now,
            })
            assert.equal(repliedNoEsc.shouldEscalate, false)
        }

        // =====================================================================
        // 5. セキュリティ・デザイン・Cron統合の静的構造ガード
        // =====================================================================
        {
            const sql = readProjectFile(
                'supabase/migrations/20261221120000_create_lead_schedule_proposals.sql'
            )
            assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'))
            assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.accept_lead_schedule_proposal'))
            assert.ok(sql.includes('GRANT EXECUTE ON FUNCTION public.accept_lead_schedule_proposal'))
            assert.ok(sql.includes('FOR UPDATE'))

            const middleware = readProjectFile('src/lib/supabase/middleware.ts')
            assert.ok(middleware.includes('/propose/quick'))
            assert.ok(middleware.includes('/trial/select'))

            const vercelJson = readProjectFile('vercel.json')
            assert.ok(vercelJson.includes('/api/cron/lead-proposal-dispatcher'))

            const lineWebhook = readProjectFile('src/app/api/webhooks/line/route.ts')
            assert.ok(lineWebhook.includes('markProposalCustomerLineReplied'))
            assert.ok(lineWebhook.includes('handleTrialProposalLinePostback'))

            const customerUi = readProjectFile(
                'src/components/forms/CustomerScheduleSelectClient.tsx'
            )
            assert.ok(customerUi.includes('<dialog'), 'ネイティブ <dialog> を使用していること')
            assert.ok(
                customerUi.includes('担当コーチの性別で絞り込む'),
                '性別フィルターUIが存在すること'
            )
            assert.ok(
                !/[\u{1F300}-\u{1FAFF}]/u.test(customerUi),
                '公開顧客選択UIに絵文字が混入していないこと（swim-partners-web-design準拠）'
            )

            // コーチ名非公開ガード：/trial/select/page.tsx が確定前にコーチ氏名を select しないこと
            const trialSelectPage = readProjectFile('src/app/trial/select/page.tsx')
            const beforeConfirmIdx = Math.max(
                trialSelectPage.indexOf('const groupedSlots = groupProposalsForCustomer'),
                trialSelectPage.indexOf('const slots = groupProposalsForCustomer')
            )
            assert.ok(beforeConfirmIdx > 0)
            const genderSelectSnippet = trialSelectPage.slice(
                trialSelectPage.indexOf('coachIdsNeedingGender'),
                beforeConfirmIdx
            )
            assert.ok(genderSelectSnippet.includes(".select('id, gender')"))
            assert.ok(!genderSelectSnippet.includes('full_name'))

            // 新規マイグレーション静的検証
            const openBroadcastSql = readProjectFile(
                'supabase/migrations/20270102100000_add_open_proposal_broadcast_and_coach_gender.sql'
            )
            assert.ok(openBroadcastSql.includes('gender TEXT'))
            assert.ok(openBroadcastSql.includes('proposal_mode TEXT'))
            assert.ok(openBroadcastSql.includes("'dispatching'"))
            assert.ok(openBroadcastSql.includes('coach_gender TEXT'))
        }

        // =====================================================================
        // 6. 全コーチ一斉募集（無日程検知・性別正規化・異性同枠分離・48h待機TTL・コーチ名非公開）
        // =====================================================================
        {
            const now = new Date('2027-01-02T10:00:00+09:00')

            // 無日程判定
            assert.equal(isNoScheduleLead({ datetime1: '日程未定（相談して決めたい）' }), true)
            assert.equal(isNoScheduleLead({ datetime1: '', datetime2: null, datetime3: '' }), true)
            assert.equal(
                isNoScheduleLead({ datetime1: '2027-01-10 10:00〜12:00', datetime2: null }),
                false
            )

            // 性別正規化・表示ラベル
            assert.equal(normalizeCoachGender('男性'), 'male')
            assert.equal(normalizeCoachGender('male'), 'male')
            assert.equal(normalizeCoachGender('女'), 'female')
            assert.equal(normalizeCoachGender('female'), 'female')
            assert.equal(normalizeCoachGender('unknown'), null)
            assert.equal(formatCoachGenderLabel('male'), '男性コーチ')
            assert.equal(formatCoachGenderLabel('female'), '女性コーチ')
            assert.equal(formatCoachGenderLabel(null), '担当コーチ')

            // 同一日時・同一会場でも男性コーチと女性コーチは別選択肢として保持、同性同士は統合
            const mixedGenderGrouped = groupProposalsForCustomer(
                [
                    {
                        id: 'slot-male-1',
                        coach_id: 'coach-male-a',
                        coach_gender: 'male',
                        start_time: '2027-01-10T01:00:00.000Z',
                        end_time: '2027-01-10T02:00:00.000Z',
                        duration_minutes: 60,
                        formatted_datetime: '2027-01-10 10:00〜11:00',
                        location: '代官山スポーツプラザ',
                        expires_at: '2027-01-07T01:00:00.000Z',
                    },
                    {
                        id: 'slot-male-2',
                        coach_id: 'coach-male-b',
                        coach_gender: 'male',
                        start_time: '2027-01-10T01:00:00.000Z',
                        end_time: '2027-01-10T02:00:00.000Z',
                        duration_minutes: 60,
                        formatted_datetime: '2027-01-10 10:00〜11:00',
                        location: '代官山スポーツプラザ',
                        expires_at: '2027-01-07T02:00:00.000Z',
                    },
                    {
                        id: 'slot-female-1',
                        coach_id: 'coach-female-a',
                        coach_gender: 'female',
                        start_time: '2027-01-10T01:00:00.000Z',
                        end_time: '2027-01-10T02:00:00.000Z',
                        duration_minutes: 60,
                        formatted_datetime: '2027-01-10 10:00〜11:00',
                        location: '代官山スポーツプラザ',
                        expires_at: '2027-01-07T01:00:00.000Z',
                    },
                ],
                now
            )
            assert.equal(mixedGenderGrouped.length, 2, '異性コーチは同一日時・会場でも別選択肢になること')
            assert.equal(
                mixedGenderGrouped.some((s) => s.coachGender === 'male' && s.mergedProposalIds.length === 2),
                true,
                '同性（男性）同士は1枠に統合されること'
            )
            assert.equal(
                mixedGenderGrouped.some((s) => s.coachGender === 'female' && s.mergedProposalIds.length === 1),
                true
            )

            // 48時間待機中のTTL失効防止（minExpiresAtIso 尊重）
            const minExpIso = new Date('2027-01-06T10:00:00+09:00').toISOString()
            const longSlot = buildProposalSlotTimes({
                dateStr: '2027-01-12',
                startHour: 15,
                startMinute: 0,
                baseDurationMinutes: 60,
                hasSecondStudent: false,
                splitIndividual: true,
                ttlHours: 36,
                minExpiresAtIso: minExpIso,
                nowDate: now,
            })
            assert.ok(
                new Date(longSlot.expiresAtIso).getTime() >= new Date(minExpIso).getTime(),
                'minExpiresAtIso 指定時に48時間待機中に期限切れしないこと'
            )

            // LINE Flex & メール本文に性別が明記され、コーチ名が入っていないこと
            const selectUrl = 'https://manager.swim-partners.com/trial/select?t=open-broadcast'
            const lineCard = buildTrialProposalLineMessages({
                customerName: ALLOWED_TEST_CUSTOMER.full_name,
                decidedLocation: '代官山スポーツプラザ',
                isOpenBroadcast: true,
                slots: mixedGenderGrouped,
                selectUrl,
            })
            assert.ok(lineCard.historyText.includes('男性コーチ'))
            assert.ok(lineCard.historyText.includes('女性コーチ'))
            assert.ok(lineCard.messages[0].text.includes('代官山スポーツプラザ'))

            const mailContent = buildTrialProposalEmailContent({
                customerName: ALLOWED_TEST_CUSTOMER.full_name,
                decidedLocation: '代官山スポーツプラザ',
                isOpenBroadcast: true,
                slots: mixedGenderGrouped,
                selectUrl,
            })
            assert.ok(mailContent.text.includes('担当：男性コーチ'))
            assert.ok(mailContent.text.includes('担当：女性コーチ'))

            // 全コーチ一斉募集の待機期限内は24時間無提案エスカレーションで誤爆しないこと
            const withinWait = evaluateLeadEscalationReason({
                leadStatus: '募集開始',
                assignedCoachId: null,
                proposalStatus: 'collecting',
                proposalMode: 'open_broadcast',
                proposalNotifyAfter: '2027-01-04T10:00:00+09:00',
                proposalEscalatedAt: null,
                proposalLastSentAt: null,
                proposalCustomerRepliedAt: null,
                createdAt: '2027-01-01T00:00:00+09:00',
                activeProposalCount: 0,
                totalProposalCount: 0,
                noOfferEscalateHours: 24,
                nowDate: now,
            })
            assert.equal(withinWait.shouldEscalate, false)

            // Cron 15分間隔設定ガード
            const vercelConfig = JSON.parse(readProjectFile('vercel.json')) as {
                crons: Array<{ path: string; schedule: string }>
            }
            const dispatcherCron = vercelConfig.crons.find(
                (c) => c.path === '/api/cron/lead-proposal-dispatcher'
            )
            assert.ok(dispatcherCron, 'lead-proposal-dispatcher Cron が定義されていること')
            assert.equal(dispatcherCron.schedule, '*/15 * * * *', '15分間隔に設定されていること')

            // 初回登録3導線での必須性別選択・提案掲載案内の静的ガード
            for (const relPath of [
                'src/components/auth/CoachSignupForm.tsx',
                'src/components/auth/PasswordSetupForm.tsx',
                'src/components/coach/CoachOnboardingWizard.tsx',
            ]) {
                const src = readProjectFile(relPath)
                assert.ok(src.includes('日程提案に載ります'), `${relPath} に提案掲載の明示があること`)
                assert.ok(src.includes('男性コーチ'), `${relPath} に男性コーチ表記があること`)
                assert.ok(src.includes('女性コーチ'), `${relPath} に女性コーチ表記があること`)
            }

            // 提案フォームでのリアルタイム表示プレビュー静的ガード
            for (const relPath of [
                'src/components/forms/QuickScheduleProposalForm.tsx',
                'src/components/coach/CoachProposeScheduleDialog.tsx',
            ]) {
                const src = readProjectFile(relPath)
                assert.ok(
                    src.includes('表示プレビュー'),
                    `${relPath} に日程提案のリアルタイム表示プレビューがあること`
                )
            }

            // 「予定会場」表記統一ガード（決定会場・開催会場が残っていないこと）
            for (const relPath of [
                'src/components/admin/LeadProposalsPanel.tsx',
                'src/lib/coach-matching.ts',
                'src/lib/lead-proposal-dispatcher.ts',
                'src/components/forms/QuickScheduleProposalForm.tsx',
                'src/components/coach/CoachProposeScheduleDialog.tsx',
                'src/app/(dashboard)/coach/leads/CoachLeadsClient.tsx',
                'src/components/forms/CustomerScheduleSelectClient.tsx',
                'src/lib/line-trial-proposal-card.ts',
            ]) {
                const src = readProjectFile(relPath)
                assert.ok(!src.includes('決定会場'), `${relPath} に「決定会場」が残っていないこと`)
                assert.ok(!src.includes('開催会場'), `${relPath} に「開催会場」が残っていないこと`)
            }

            // LINE Postback データ往復検証・確認カード検証
            const sampleLeadId = '11111111-1111-4111-8111-111111111111'
            const samplePropId = '22222222-2222-4222-8222-222222222222'
            const pickData = buildProposalPickPostbackData(sampleLeadId, samplePropId)
            assert.deepEqual(parseTrialProposalPostbackData(pickData), {
                action: 'pick',
                leadId: sampleLeadId,
                proposalId: samplePropId,
            })
            const confirmData = buildProposalConfirmPostbackData(sampleLeadId, samplePropId)
            assert.deepEqual(parseTrialProposalPostbackData(confirmData), {
                action: 'confirm',
                leadId: sampleLeadId,
                proposalId: samplePropId,
            })
            const cancelData = buildProposalCancelPostbackData(sampleLeadId)
            assert.deepEqual(parseTrialProposalPostbackData(cancelData), {
                action: 'cancel',
                leadId: sampleLeadId,
            })
            assert.equal(parseTrialProposalPostbackData('lp_pick:bad:id'), null)
            assert.equal(parseTrialProposalPostbackData('other_event'), null)

            // LINE Flex カードに Postback「この日程を選ぶ」ボタンと「予定会場：」が含まれること
            const inlineLineCard = buildTrialProposalLineMessages({
                leadId: sampleLeadId,
                customerName: ALLOWED_TEST_CUSTOMER.full_name,
                decidedLocation: '代官山スポーツプラザ',
                isOpenBroadcast: true,
                slots: mixedGenderGrouped,
                selectUrl,
            })
            const flexJson = JSON.stringify(inlineLineCard.messages[1])
            assert.ok(flexJson.includes(`lp_pick:${sampleLeadId}:`))
            assert.ok(flexJson.includes('この日程を選ぶ'))
            assert.ok(flexJson.includes('予定会場：代官山スポーツプラザ'))

            const confirmFlex = buildTrialProposalConfirmLineFlex({
                leadId: sampleLeadId,
                slot: mixedGenderGrouped[0],
            })
            const confirmJson = JSON.stringify(confirmFlex.message)
            assert.ok(confirmJson.includes(`lp_confirm:${sampleLeadId}:`))
            assert.ok(confirmJson.includes(`lp_cancel:${sampleLeadId}`))
            assert.ok(confirmJson.includes('予定会場'))
            assert.ok(confirmJson.includes(mixedGenderGrouped[0].coachGenderLabel))
        }

        console.log('✅ lead-schedule-proposals unit tests passed!')
    } finally {
        if (prevSecret === undefined) delete process.env.PROPOSAL_TOKEN_SECRET
        else process.env.PROPOSAL_TOKEN_SECRET = prevSecret
        if (prevAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL
        else process.env.NEXT_PUBLIC_APP_URL = prevAppUrl
    }
}

runTests()
