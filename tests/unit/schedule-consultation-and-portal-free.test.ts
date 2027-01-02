import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { ALLOWED_TEST_CUSTOMER, assertCustomerProtection } from '../e2e/helpers/mock-factory'
import {
    TRIAL_DATE_UNDECIDED_VALUE,
    TRIAL_START_TIMING_OPTIONS,
    formatTrialAvailableTimes,
    formatTrialDateTime,
    isUndecidedDateTime,
    validateTrialFormInput,
} from '../../src/lib/trial-form-utils'
import {
    LEAD_CONSULTATION_STATUS,
    isUndecidedScheduleLead,
    requiresConsultationAdminApproval,
} from '../../src/lib/lead-schedule-proposal'
import {
    buildCalendarEventIcsUrl,
    buildCoachBoardUrl,
    buildCoachCaseQuickUrl,
    buildCustomerScheduleSelectUrl,
    createCalendarEventIcsToken,
    createCoachBoardToken,
    createCoachCaseQuickToken,
    createCustomerScheduleSelectToken,
    createProposalQuickToken,
    verifyCalendarEventIcsToken,
    verifyCoachBoardToken,
    verifyCoachCaseQuickToken,
    verifyCustomerScheduleSelectToken,
    verifyProposalQuickToken,
} from '../../src/lib/proposal-token'
import { buildCalendarFeedIcs, buildSingleEventIcs } from '../../src/lib/ical'
import {
    buildCustomerConsultationAssignedLineMessages,
    buildTrialReceptionLineMessages,
} from '../../src/lib/line-trial-reception-card'

const PROJECT_ROOT = path.resolve(__dirname, '../..')

function readProjectFile(relativePath: string): string {
    const fullPath = path.resolve(PROJECT_ROOT, relativePath)
    assert.ok(fs.existsSync(fullPath), `対象ファイルが存在すること: ${relativePath}`)
    return fs.readFileSync(fullPath, 'utf-8')
}

function walkFiles(dirRelative: string, extFilter: (file: string) => boolean): string[] {
    const rootDir = path.resolve(PROJECT_ROOT, dirRelative)
    const results: string[] = []
    if (!fs.existsSync(rootDir)) return results

    const visit = (currentDir: string) => {
        for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
            const full = path.join(currentDir, entry.name)
            if (entry.isDirectory()) {
                visit(full)
            } else if (entry.isFile() && extFilter(entry.name)) {
                results.push(full)
            }
        }
    }
    visit(rootDir)
    return results
}

function collectFlexUriActions(node: unknown): Array<{ label?: string; uri: string; text?: string }> {
    const actions: Array<{ label?: string; uri: string; text?: string }> = []
    const visit = (cur: any) => {
        if (!cur || typeof cur !== 'object') return
        if (Array.isArray(cur)) {
            for (const item of cur) visit(item)
            return
        }
        if (cur.action && cur.action.type === 'uri' && typeof cur.action.uri === 'string') {
            const innerText = Array.isArray(cur.contents)
                ? cur.contents.find((c: any) => c?.type === 'text' && typeof c.text === 'string')?.text
                : undefined
            actions.push({
                label: cur.action.label,
                uri: cur.action.uri,
                text: innerText,
            })
        }
        for (const val of Object.values(cur)) {
            if (val && typeof val === 'object') visit(val)
        }
    }
    visit(node)
    return actions
}

const VALID_PROPOSAL_STATUSES = new Set([
    'none',
    'collecting',
    'dispatching',
    'pending_admin',
    'sent_to_customer',
    'customer_reproposed',
    'confirmed',
    'escalated',
])

function runTests() {
    // R4 テスト顧客保護チェック: 会員番号 0035（テスト 太郎）のみ使用
    assertCustomerProtection(ALLOWED_TEST_CUSTOMER)

    const savedEnv = {
        PROPOSAL_TOKEN_SECRET: process.env.PROPOSAL_TOKEN_SECRET,
        REPORT_TOKEN_SECRET: process.env.REPORT_TOKEN_SECRET,
        SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
        NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
        NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
        NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    }

    let passedSections = 0
    let totalChecks = 0
    const step = (name: string, fn: () => void) => {
        fn()
        totalChecks++
        console.log(`  ✓ ${name}`)
    }

    try {
        process.env.PROPOSAL_TOKEN_SECRET = 'unit-test-secret-wave3-0035'
        process.env.NEXT_PUBLIC_APP_URL = 'https://manager.swim-partners.com/'

        console.log('=== 1. Trial Form Undecided Validation & Start Timing ===')

        step('TRIAL_DATE_UNDECIDED_VALUE detection & formatTrialDateTime compatibility', () => {
            assert.equal(TRIAL_DATE_UNDECIDED_VALUE, '日程未定（相談して決めたい）')
            assert.equal(isUndecidedDateTime(TRIAL_DATE_UNDECIDED_VALUE), true)
            assert.equal(isUndecidedDateTime('  日程未定  '), true)
            assert.equal(isUndecidedDateTime('コーチと相談して決めたい'), true)
            assert.equal(isUndecidedDateTime('2026-12-29 10:00〜11:00'), false)
            assert.equal(isUndecidedDateTime(''), false)
            assert.equal(isUndecidedDateTime(null), false)
            assert.equal(isUndecidedDateTime(undefined), false)

            assert.equal(
                formatTrialDateTime({ isUndecided: true, date: '2026-12-29', start: '10:00', end: '11:00' }),
                TRIAL_DATE_UNDECIDED_VALUE
            )
            assert.equal(
                formatTrialDateTime({ isUndecided: false, date: '2026-12-29', start: '10:00', end: '11:00' }),
                '2026-12-29 10:00〜11:00'
            )
        })

        step('Mandatory selectedTimeSlots validation when date1Undecided is checked (JA & EN)', () => {
            const baseInput = {
                station: '恵比寿駅',
                date1: '',
                date1Undecided: true,
                skillLevel: 'クロールの息継ぎ',
                name: ALLOWED_TEST_CUSTOMER.full_name,
                kana: 'テスト タロウ',
                showSecondStudent: false,
                kana2: '',
                email: 'test-taro-0035@example.com',
                phone: '090-0000-0035',
                referrerName: '',
                agreed: true,
            }

            // selectedTimeSlots が空配列の場合はエラーになること (日本語)
            const emptySlotsJa = validateTrialFormInput({
                ...baseInput,
                selectedTimeSlots: [],
            })
            assert.equal(emptySlotsJa.isValid, false)
            assert.equal(emptySlotsJa.errors.length, 1)
            assert.equal(emptySlotsJa.errors[0].field, 'date1')
            assert.equal(emptySlotsJa.errors[0].label, '調整しやすい曜日・時間帯')
            assert.ok(emptySlotsJa.fieldErrorMap.date1?.includes('調整しやすい曜日・時間帯'))

            // selectedTimeSlots が空配列の場合は英語ロケールでもエラーになること
            const emptySlotsEn = validateTrialFormInput(
                {
                    ...baseInput,
                    kana: 'TEST TARO',
                    selectedTimeSlots: [],
                },
                'en'
            )
            assert.equal(emptySlotsEn.isValid, false)
            assert.equal(emptySlotsEn.errors[0].field, 'date1')
            assert.equal(emptySlotsEn.errors[0].label, 'Flexible Days & Time Slots')
            assert.ok(emptySlotsEn.fieldErrorMap.date1?.includes('Undecided'))

            // selectedTimeSlots が1枠以上選択されていれば通過すること
            const withOneSlot = validateTrialFormInput({
                ...baseInput,
                selectedTimeSlots: ['土日午前（9:00〜12:00）'],
            })
            assert.equal(withOneSlot.isValid, true)
            assert.equal(withOneSlot.errors.length, 0)

            // 後方互換: selectedTimeSlots 未指定(undefined)時は既存呼び出しを壊さないこと
            const legacyUndecided = validateTrialFormInput(baseInput)
            assert.equal(legacyUndecided.isValid, true)
        })

        step('Concrete date selection ignores empty selectedTimeSlots & requires date1 when unchecked', () => {
            const concreteWithEmptySlots = validateTrialFormInput({
                station: '渋谷駅',
                date1: '2026-12-29',
                date1Undecided: false,
                selectedTimeSlots: [],
                skillLevel: '25mを完泳したい',
                name: ALLOWED_TEST_CUSTOMER.full_name,
                kana: 'テスト タロウ',
                showSecondStudent: false,
                kana2: '',
                email: 'test-taro-0035@example.com',
                phone: '090-0000-0035',
                referrerName: '',
                agreed: true,
            })
            assert.equal(concreteWithEmptySlots.isValid, true)

            const missingBoth = validateTrialFormInput({
                station: '渋谷駅',
                date1: '',
                date1Undecided: false,
                selectedTimeSlots: ['平日夜（17:00〜21:00）'],
                skillLevel: '25mを完泳したい',
                name: ALLOWED_TEST_CUSTOMER.full_name,
                kana: 'テスト タロウ',
                showSecondStudent: false,
                kana2: '',
                email: 'test-taro-0035@example.com',
                phone: '090-0000-0035',
                referrerName: '',
                agreed: true,
            })
            assert.equal(missingBoth.isValid, false)
            assert.equal(missingBoth.errors[0].field, 'date1')
        })

        step('TRIAL_START_TIMING_OPTIONS & formatTrialAvailableTimes formatting', () => {
            assert.equal(TRIAL_START_TIMING_OPTIONS.length, 3)
            assert.deepEqual(
                TRIAL_START_TIMING_OPTIONS.map((o) => o.value),
                ['なるべく早く（1〜2週間以内）', '今月中', '来月以降・いつでも']
            )
            for (const opt of TRIAL_START_TIMING_OPTIONS) {
                assert.ok(opt.ja.length > 0 && opt.en.length > 0)
            }

            const fullFormatted = formatTrialAvailableTimes({
                selectedTimeSlots: ['土日午前（9:00〜12:00）', '平日夜（18:00〜21:00）'],
                selectedStartTiming: TRIAL_START_TIMING_OPTIONS[0].value,
                freeText: '水曜と土曜が比較的調整しやすいです',
            })
            assert.equal(
                fullFormatted,
                [
                    '【希望時間帯】土日午前（9:00〜12:00）、平日夜（18:00〜21:00）',
                    '【希望時期】なるべく早く（1〜2週間以内）',
                    '水曜と土曜が比較的調整しやすいです',
                ].join('\n')
            )

            const slotsOnly = formatTrialAvailableTimes({
                selectedTimeSlots: ['  平日昼  ', ''],
                selectedStartTiming: '   ',
                freeText: null,
            })
            assert.equal(slotsOnly, '【希望時間帯】平日昼')

            assert.equal(formatTrialAvailableTimes({}), '')

            // /trial ページ本体で TRIAL_START_TIMING_OPTIONS / formatTrialAvailableTimes / selectedTimeSlots が結線されていること
            const trialPageSrc = readProjectFile('src/app/trial/page.tsx')
            assert.ok(trialPageSrc.includes('TRIAL_START_TIMING_OPTIONS'))
            assert.ok(trialPageSrc.includes('formatTrialAvailableTimes('))
            assert.ok(trialPageSrc.includes('selectedTimeSlots'))
        })
        passedSections++

        console.log('=== 2. Schedule Consultation & Sensitive Lead Classification ===')

        step('LEAD_CONSULTATION_STATUS constant equals 日程相談中', () => {
            assert.equal(LEAD_CONSULTATION_STATUS, '日程相談中')
        })

        step('isUndecidedScheduleLead across undecided strings, empty dates, and concrete dates', () => {
            assert.equal(
                isUndecidedScheduleLead({ datetime1: '日程未定（相談して決めたい）' }),
                true
            )
            assert.equal(
                isUndecidedScheduleLead({
                    datetime1: '日程未定（相談して決めたい）',
                    datetime2: null,
                    datetime3: '',
                }),
                true
            )
            assert.equal(
                isUndecidedScheduleLead({ datetime1: 'コーチと相談の上決定', datetime2: '未定' }),
                true
            )
            assert.equal(
                isUndecidedScheduleLead({ datetime1: null, datetime2: undefined, datetime3: '   ' }),
                true
            )
            assert.equal(isUndecidedScheduleLead({}), true)

            // 具体的な希望日時が1件でもあれば false
            assert.equal(
                isUndecidedScheduleLead({ datetime1: '2026-12-29 10:00〜11:00' }),
                false
            )
            assert.equal(
                isUndecidedScheduleLead({
                    datetime1: '日程未定（相談して決めたい）',
                    datetime2: '2026-12-30 14:00〜15:00',
                    datetime3: null,
                }),
                false
            )
            assert.equal(
                isUndecidedScheduleLead({
                    datetime1: null,
                    datetime2: null,
                    datetime3: '2026-12-31 土日午前（9:00〜12:00）',
                }),
                false
            )
        })

        step('requiresConsultationAdminApproval distinguishes female/nomination leads vs normal undecided leads (案A)', () => {
            // 女性コーチ希望・指名あり → true（本部承認制立候補）
            assert.equal(
                requiresConsultationAdminApproval({
                    datetime1: TRIAL_DATE_UNDECIDED_VALUE,
                    notes: '娘が人見知りのため女性コーチ希望です',
                }),
                true
            )
            assert.equal(
                requiresConsultationAdminApproval({
                    datetime1: TRIAL_DATE_UNDECIDED_VALUE,
                    concern: '女性の先生にお願いしたいです',
                }),
                true
            )
            assert.equal(
                requiresConsultationAdminApproval({
                    datetime1: TRIAL_DATE_UNDECIDED_VALUE,
                    notes: '佐藤コーチ指名で体験を希望します',
                }),
                true
            )
            assert.equal(
                requiresConsultationAdminApproval({
                    datetime1: TRIAL_DATE_UNDECIDED_VALUE,
                    skill_level: 'クロール25m（以前担当いただいたコーチ指名希望）',
                }),
                true
            )

            // 通常の日程未定案件 → false（案A: 合致コーチが1タップで先行担当確定可）
            assert.equal(
                requiresConsultationAdminApproval({
                    datetime1: TRIAL_DATE_UNDECIDED_VALUE,
                    notes: '土日の午前中で日程を相談して決めたいです',
                    concern: 'クロールの息継ぎができるようになりたい',
                    skill_level: '顔つけ・けのび',
                }),
                false
            )
            assert.equal(
                requiresConsultationAdminApproval({
                    datetime1: TRIAL_DATE_UNDECIDED_VALUE,
                    notes: null,
                    concern: null,
                    skill_level: null,
                }),
                false
            )
        })
        passedSections++

        console.log('=== 3. Portal-Free Stateless HMAC Tokens & URL Builders ===')

        step('CoachCaseQuickToken round-trip, tamper, TTL expiry, legacy cross-compat & all 6 URL modes + nid', () => {
            const leadId = 'lead-0035-case'
            const coachId = 'coach-0035-case'

            const token = createCoachCaseQuickToken({ leadId, coachId, ttlMs: 60_000 })
            const verified = verifyCoachCaseQuickToken(token)
            assert.equal(verified.ok, true)
            if (verified.ok) {
                assert.equal(verified.leadId, leadId)
                assert.equal(verified.coachId, coachId)
            }

            // 改ざん・不正形式検知
            const tampered = `${token.slice(0, -3)}xyz`
            const tamperedRes = verifyCoachCaseQuickToken(tampered)
            assert.equal(tamperedRes.ok, false)
            if (!tamperedRes.ok) {
                assert.equal(tamperedRes.reason, 'invalid_signature')
            }
            const malformedRes = verifyCoachCaseQuickToken('not-a-valid-token')
            assert.equal(malformedRes.ok, false)
            if (!malformedRes.ok) {
                assert.equal(malformedRes.reason, 'malformed')
            }

            // 有効期限切れ検知 (Date.now を +120秒進めて検証)
            const realDateNow = Date.now
            try {
                Date.now = () => realDateNow() + 120_000
                const expiredRes = verifyCoachCaseQuickToken(token)
                assert.equal(expiredRes.ok, false)
                if (!expiredRes.ok) {
                    assert.equal(expiredRes.reason, 'expired')
                }
            } finally {
                Date.now = realDateNow
            }

            // レガシー createProposalQuickToken との双方向互換性
            const legacyToken = createProposalQuickToken(leadId, coachId, 3600)
            const legacyAsCase = verifyCoachCaseQuickToken(legacyToken)
            assert.equal(legacyAsCase.ok, true)
            if (legacyAsCase.ok) {
                assert.equal(legacyAsCase.leadId, leadId)
                assert.equal(legacyAsCase.coachId, coachId)
            }
            const caseAsLegacy = verifyProposalQuickToken(token)
            assert.equal(caseAsLegacy.valid, true)
            if (caseAsLegacy.valid) {
                assert.equal(caseAsLegacy.leadId, leadId)
                assert.equal(caseAsLegacy.coachId, coachId)
            }

            const expiredLegacy = createProposalQuickToken(leadId, coachId, -15)
            const expiredLegacyAsCase = verifyCoachCaseQuickToken(expiredLegacy)
            assert.equal(expiredLegacyAsCase.ok, false)
            if (!expiredLegacyAsCase.ok) {
                assert.equal(expiredLegacyAsCase.reason, 'expired')
            }

            // 全6モード + nid 付き URL ビルダー検証
            const modes = ['view', 'assign', 'propose', 'cancel', 'consult', 'finalize'] as const
            for (const mode of modes) {
                const urlStr = buildCoachCaseQuickUrl({
                    leadId,
                    coachId,
                    mode,
                    nid: `notif-${mode}-0035`,
                })
                const parsed = new URL(urlStr)
                assert.equal(parsed.origin, 'https://manager.swim-partners.com')
                assert.equal(parsed.pathname, '/propose/quick')
                assert.equal(parsed.searchParams.get('mode'), mode)
                assert.equal(parsed.searchParams.get('nid'), `notif-${mode}-0035`)
                const embeddedToken = parsed.searchParams.get('t') || ''
                const check = verifyCoachCaseQuickToken(embeddedToken)
                assert.equal(check.ok, true)
            }
        })

        step('CoachBoardToken create / verify / domain separation / expiry / buildCoachBoardUrl', () => {
            const coachId = 'coach-0035-board'
            const boardToken = createCoachBoardToken({ coachId, ttlMs: 60_000 })
            const verified = verifyCoachBoardToken(boardToken)
            assert.equal(verified.ok, true)
            if (verified.ok) {
                assert.equal(verified.coachId, coachId)
            }

            // 他ドメインのトークンを拒否すること
            assert.equal(verifyCoachCaseQuickToken(boardToken).ok, false)
            assert.equal(verifyCustomerScheduleSelectToken(boardToken).valid, false)

            // 改ざん検知
            const tampered = `${boardToken.slice(0, -2)}AA`
            const tamperedRes = verifyCoachBoardToken(tampered)
            assert.equal(tamperedRes.ok, false)

            // 期限切れ検知
            const realDateNow = Date.now
            try {
                Date.now = () => realDateNow() + 120_000
                const expRes = verifyCoachBoardToken(boardToken)
                assert.equal(expRes.ok, false)
                if (!expRes.ok) {
                    assert.equal(expRes.reason, 'expired')
                }
            } finally {
                Date.now = realDateNow
            }

            for (const tab of ['notifications', 'assigned', 'open'] as const) {
                const url = new URL(buildCoachBoardUrl({ coachId, tab }))
                assert.equal(url.pathname, '/propose/board')
                assert.equal(url.searchParams.get('tab'), tab)
                const check = verifyCoachBoardToken(url.searchParams.get('t') || '')
                assert.equal(check.ok, true)
            }
        })

        step('CalendarEventIcsToken (PUBLISH & CANCEL) create / verify / expiry / buildCalendarEventIcsUrl', () => {
            const scheduleId = 'sched-0035-ics'
            const coachId = 'coach-0035-ics'

            for (const method of ['PUBLISH', 'CANCEL'] as const) {
                const icsToken = createCalendarEventIcsToken({
                    scheduleId,
                    coachId,
                    method,
                    ttlMs: 60_000,
                })
                const verified = verifyCalendarEventIcsToken(icsToken)
                assert.equal(verified.ok, true)
                if (verified.ok) {
                    assert.equal(verified.scheduleId, scheduleId)
                    assert.equal(verified.coachId, coachId)
                    assert.equal(verified.method, method)
                }

                // ドメイン分離
                assert.equal(verifyCoachBoardToken(icsToken).ok, false)
                assert.equal(verifyCoachCaseQuickToken(icsToken).ok, false)

                const url = new URL(buildCalendarEventIcsUrl({ scheduleId, coachId, method }))
                assert.equal(url.pathname, '/api/calendar/ics')
                const fromUrl = verifyCalendarEventIcsToken(url.searchParams.get('t') || '')
                assert.equal(fromUrl.ok, true)
                if (fromUrl.ok) {
                    assert.equal(fromUrl.method, method)
                }
            }

            const expToken = createCalendarEventIcsToken({
                scheduleId,
                coachId,
                method: 'PUBLISH',
                ttlMs: 60_000,
            })
            const realDateNow = Date.now
            try {
                Date.now = () => realDateNow() + 180_000
                const expRes = verifyCalendarEventIcsToken(expToken)
                assert.equal(expRes.ok, false)
                if (!expRes.ok) {
                    assert.equal(expRes.reason, 'expired')
                }
            } finally {
                Date.now = realDateNow
            }
        })

        step('CustomerScheduleSelectToken & safe secret-unset URL fallbacks', () => {
            const leadId = 'lead-0035-select'
            const tok = createCustomerScheduleSelectToken(leadId, 3, 3600)
            const verified = verifyCustomerScheduleSelectToken(tok)
            assert.equal(verified.valid, true)
            if (verified.valid) {
                assert.equal(verified.leadId, leadId)
                assert.equal(verified.roundNo, 3)
            }

            const expired = createCustomerScheduleSelectToken(leadId, 1, -5)
            const expRes = verifyCustomerScheduleSelectToken(expired)
            assert.equal(expRes.valid, false)
            if (!expRes.valid) {
                assert.equal(expRes.reason, 'expired')
            }

            const signedSelectUrl = new URL(buildCustomerScheduleSelectUrl(leadId, 2))
            assert.equal(signedSelectUrl.pathname, '/trial/select')
            assert.ok(signedSelectUrl.searchParams.get('t'))

            // 全トークンシークレット未設定時の安全なフォールバック検証（例外を投げないこと）
            delete process.env.PROPOSAL_TOKEN_SECRET
            delete process.env.REPORT_TOKEN_SECRET
            delete process.env.SUPABASE_SERVICE_ROLE_KEY
            delete process.env.NEXTAUTH_SECRET

            const fallbackSelectUrl = buildCustomerScheduleSelectUrl(leadId, 1)
            assert.equal(fallbackSelectUrl, 'https://manager.swim-partners.com/trial/select')

            const fallbackCaseUrl = buildCoachCaseQuickUrl({
                leadId,
                coachId: 'coach-0035',
                mode: 'consult',
            })
            assert.equal(
                fallbackCaseUrl,
                `https://manager.swim-partners.com/coach/leads?leadId=${encodeURIComponent(leadId)}`
            )

            const fallbackBoardUrl = buildCoachBoardUrl({ coachId: 'coach-0035' })
            assert.equal(fallbackBoardUrl, 'https://manager.swim-partners.com/coach/leads')

            const fallbackIcsUrl = buildCalendarEventIcsUrl({
                scheduleId: 'sched-0035',
                coachId: 'coach-0035',
            })
            assert.equal(fallbackIcsUrl, 'https://manager.swim-partners.com/coach/schedule')

            // シークレットを復元
            process.env.PROPOSAL_TOKEN_SECRET = 'unit-test-secret-wave3-0035'
        })
        passedSections++

        console.log('=== 4. Calendar .ics RFC 5545 Output (src/lib/ical.ts) ===')

        step('buildSingleEventIcs PUBLISH vs CANCEL (UID parity, SEQUENCE, STATUS, METHOD, 75-octet folding)', () => {
            const sampleEvent = {
                id: 'sched-0035-rfc5545',
                summary: `【体験レッスン】${ALLOWED_TEST_CUSTOMER.full_name} 様（クロール・息継ぎ基礎練習・個別指導コース）`,
                description: '持ち物: 水着, ゴーグル; スイムキャップ\n集合: 受付ロビー前（開始10分前）',
                location: '東京体育館 屋内50m温水プール（千駄ヶ谷駅前）',
                startTime: '2026-12-29T01:00:00.000Z',
                endTime: '2026-12-29T02:00:00.000Z',
                url: 'https://manager.swim-partners.com/propose/quick?t=sample',
                updatedAt: '2026-12-27T05:00:00.000Z',
            }

            const publishIcs = buildSingleEventIcs(sampleEvent, 'PUBLISH')
            const cancelIcs = buildSingleEventIcs(sampleEvent, 'CANCEL')

            // CRLF 改行および基本ラッパー
            assert.ok(publishIcs.startsWith('BEGIN:VCALENDAR\r\n'))
            assert.ok(publishIcs.endsWith('END:VCALENDAR\r\n'))

            // PUBLISH 検証
            assert.ok(publishIcs.includes('METHOD:PUBLISH\r\n'))
            assert.ok(publishIcs.includes('UID:sched-0035-rfc5545@swim-partners.com\r\n'))
            assert.ok(publishIcs.includes('DTSTART:20261229T010000Z\r\n'))
            assert.ok(publishIcs.includes('DTEND:20261229T020000Z\r\n'))
            assert.ok(publishIcs.includes('SEQUENCE:0\r\n'))
            assert.ok(publishIcs.includes('STATUS:CONFIRMED\r\n'))

            // CANCEL 検証（同一 UID・METHOD:CANCEL・STATUS:CANCELLED・SEQUENCE:1）
            assert.ok(cancelIcs.includes('METHOD:CANCEL\r\n'))
            assert.ok(cancelIcs.includes('UID:sched-0035-rfc5545@swim-partners.com\r\n'))
            assert.ok(cancelIcs.includes('SEQUENCE:1\r\n'))
            assert.ok(cancelIcs.includes('STATUS:CANCELLED\r\n'))

            // RFC 5545 75オクテット行折り返し検証（全物理行が75バイト以下かつUTF-8文字化けなし）
            const encoder = new TextEncoder()
            for (const rawLine of publishIcs.split('\r\n').filter(Boolean)) {
                assert.ok(
                    encoder.encode(rawLine).length <= 75,
                    `RFC 5545 75-octet limit exceeded (${encoder.encode(rawLine).length} bytes): ${rawLine}`
                )
                assert.ok(!rawLine.includes('\uFFFD'), 'マルチバイト文字の折り返し破損がないこと')
            }

            // 折り返し解除（unfold）後のエスケープ内容検証
            const unfoldedPublish = publishIcs.replace(/\r\n /g, '')
            assert.ok(unfoldedPublish.includes('水着\\, ゴーグル\\; スイムキャップ\\n集合:'))
        })

        step('buildCalendarFeedIcs multi-event feed structure', () => {
            const feedIcs = buildCalendarFeedIcs('テストコーチ レッスン予定', [
                {
                    id: 'ev-1',
                    summary: '体験レッスン1',
                    startTime: '2026-12-29T01:00:00.000Z',
                    endTime: '2026-12-29T02:00:00.000Z',
                },
                {
                    id: 'ev-2',
                    summary: '通常レッスン2',
                    startTime: '2026-12-30T04:00:00.000Z',
                    endTime: '2026-12-30T05:00:00.000Z',
                },
            ])
            assert.ok(feedIcs.includes('PRODID:-//Swim Partners//Coach Schedule//JP\r\n'))
            assert.ok(feedIcs.includes('X-WR-TIMEZONE:Asia/Tokyo\r\n'))
            assert.ok(feedIcs.includes('X-WR-CALNAME:テストコーチ レッスン予定\r\n'))
            assert.equal((feedIcs.match(/BEGIN:VEVENT/g) || []).length, 2)
            assert.ok(feedIcs.includes('UID:ev-1@swim-partners.com\r\n'))
            assert.ok(feedIcs.includes('UID:ev-2@swim-partners.com\r\n'))
        })
        passedSections++

        console.log('=== 5. Customer Consultation & Reception LINE Flex Cards ===')

        step('buildCustomerConsultationAssignedLineMessages primary Coach LINE CTA (案A), secondary /trial/select, no premature payment, and null fallback', () => {
            const coachLineUrl = 'https://lin.ee/testcoach0035'
            const selectUrl = 'https://manager.swim-partners.com/trial/select?t=tok0035'

            const withCoachLine = buildCustomerConsultationAssignedLineMessages({
                customerName: ALLOWED_TEST_CUSTOMER.full_name,
                coachName: '佐藤 健太 コーチ',
                coachTitle: 'ヘッドコーチ',
                coachLineFriendUrl: coachLineUrl,
                requestedArea: '恵比寿・代官山',
                candidatePool: '近隣施設（生徒様と相談の上決定）', // プレースホルダは候補プール行から除外されること
                customerSelectUrl: selectUrl,
            })

            assert.equal(withCoachLine.messages.length, 2)
            assert.equal(withCoachLine.messages[0].type, 'text')
            assert.equal(withCoachLine.messages[1].type, 'flex')

            // 導入文・カード内に「佐藤 健太 コーチ」重複敬称なし＆決済前安心文言が含まれること
            assert.ok(withCoachLine.messages[0].text.includes('「佐藤 健太 コーチ」'))
            assert.ok(!withCoachLine.messages[0].text.includes('コーチ コーチ'))
            assert.ok(withCoachLine.messages[0].text.includes('体験日時が決まるまで料金は発生いたしません'))

            const ctas = collectFlexUriActions(withCoachLine.messages[1].contents.footer)
            assert.equal(ctas.length, 2)
            // Primary CTA: 担当コーチ公式LINE (案A)
            assert.equal(ctas[0].uri, coachLineUrl)
            assert.ok(ctas[0].text?.includes('担当コーチの公式LINEを追加して相談する'))
            // Secondary CTA: /trial/select
            assert.equal(ctas[1].uri, selectUrl)
            assert.ok(ctas[1].text?.includes('Web画面で希望条件を送る・候補を見る'))

            // 事前決済リンク（Stripe checkout等）が一切混入していないこと
            const serialized = JSON.stringify(withCoachLine)
            assert.ok(!serialized.includes('checkout.stripe.com'))
            assert.ok(!serialized.includes('お支払い手続きへ'))
            assert.ok(!serialized.includes('近隣施設（生徒様と相談の上決定）'))
            assert.ok(withCoachLine.historyText.includes(coachLineUrl))
            assert.ok(withCoachLine.historyText.includes(selectUrl))

            // coachLineFriendUrl が null の場合のフォールバック検証
            const withoutCoachLine = buildCustomerConsultationAssignedLineMessages({
                customerName: ALLOWED_TEST_CUSTOMER.full_name,
                coachName: '鈴木 コーチ',
                coachLineFriendUrl: null,
                requestedArea: '品川駅',
                candidatePool: '品川区立総合体育館プール',
                customerSelectUrl: selectUrl,
            })
            const fallbackCtas = collectFlexUriActions(withoutCoachLine.messages[1].contents.footer)
            assert.equal(fallbackCtas.length, 1)
            assert.equal(fallbackCtas[0].uri, selectUrl)
            assert.ok(!withoutCoachLine.messages[0].text.includes('緑色のボタン'))
            assert.ok(JSON.stringify(withoutCoachLine.messages[1]).includes('品川区立総合体育館プール'))
        })

        step('buildTrialReceptionLineMessages includes customerSelectUrl CTA on undecided leads', () => {
            const selectUrl = 'https://manager.swim-partners.com/trial/select?t=reception0035'
            const built = buildTrialReceptionLineMessages({
                customerName: ALLOWED_TEST_CUSTOMER.full_name,
                datetime1: TRIAL_DATE_UNDECIDED_VALUE,
                station: '恵比寿駅',
                customerSelectUrl: selectUrl,
            })

            assert.equal(built.messages.length, 2)
            const footerActions = collectFlexUriActions(built.messages[1].contents.footer)
            assert.equal(footerActions.length, 2)
            assert.equal(footerActions[0].uri, selectUrl)
            assert.equal(footerActions[0].text, '希望曜日・相談内容の追記はこちら')
            assert.ok(built.historyText.includes(selectUrl))

            // customerSelectUrl が null の場合はガイドボタン1件のみ
            const withoutSelect = buildTrialReceptionLineMessages({
                customerName: ALLOWED_TEST_CUSTOMER.full_name,
                datetime1: TRIAL_DATE_UNDECIDED_VALUE,
                station: '恵比寿駅',
                customerSelectUrl: null,
            })
            const actionsWithout = collectFlexUriActions(withoutSelect.messages[1].contents.footer)
            assert.equal(actionsWithout.length, 1)
            assert.ok(actionsWithout[0].uri.endsWith('/for-firsttime'))
        })
        passedSections++

        console.log('=== 6. Static / Structural Safeguards Across Wave 2 & Wave 3 Files ===')

        step('Postgres CHECK compliance: proposal_status never writes 日程相談中 or invalid literals', () => {
            const srcFiles = walkFiles('src', (name) => name.endsWith('.ts') || name.endsWith('.tsx'))
            const sqlFiles = walkFiles('supabase/migrations', (name) => name.endsWith('.sql'))
            assert.ok(srcFiles.length > 50, 'src 配下のTS/TSXファイルを走査できていること')
            assert.ok(sqlFiles.length >= 2, 'supabase/migrations 配下のSQLを走査できていること')

            const tsAssignRegex = /\bproposal_status\s*:\s*['"`]([^'"`]+)['"`]/g
            const sqlAssignRegex = /\bproposal_status\s*=\s*'([^']+)'/g

            let checkedAssignments = 0
            for (const file of srcFiles) {
                const content = fs.readFileSync(file, 'utf-8')
                assert.ok(
                    !/proposal_status\s*[:=]\s*(['"`])日程相談中\1/.test(content),
                    `proposal_status に '日程相談中' を書き込まないこと: ${file}`
                )
                assert.ok(
                    !/proposal_status\s*:\s*LEAD_CONSULTATION_STATUS/.test(content),
                    `proposal_status に LEAD_CONSULTATION_STATUS を代入しないこと: ${file}`
                )
                for (const match of content.matchAll(tsAssignRegex)) {
                    const literal = match[1]
                    assert.ok(
                        VALID_PROPOSAL_STATUSES.has(literal),
                        `不正な proposal_status 値 "${literal}" が検出されました: ${file}`
                    )
                    checkedAssignments++
                }
            }

            for (const sqlFile of sqlFiles) {
                const sql = fs.readFileSync(sqlFile, 'utf-8')
                for (const match of sql.matchAll(sqlAssignRegex)) {
                    const literal = match[1]
                    assert.ok(
                        VALID_PROPOSAL_STATUSES.has(literal),
                        `SQL内で不正な proposal_status 値 "${literal}" が検出されました: ${sqlFile}`
                    )
                    checkedAssignments++
                }
            }
            assert.ok(checkedAssignments >= 8, '全 proposal_status 代入箇所が検査されていること')
        })

        step('acceptLeadScheduleProposalCore contains ALREADY_ASSIGNED -> 日程相談中 atomic fallback & SQL RPC migration', () => {
            const coreSrc = readProjectFile('src/lib/lead-assignment-core.ts')
            const fnStart = coreSrc.indexOf('export async function acceptLeadScheduleProposalCore')
            const fnEnd = coreSrc.indexOf('export async function createTrialScheduleCore', fnStart)
            assert.ok(fnStart !== -1 && fnEnd > fnStart)
            const acceptFnBody = coreSrc.slice(fnStart, fnEnd)

            assert.ok(
                acceptFnBody.includes("code === 'ALREADY_ASSIGNED' && isSameCoachConsulting"),
                '旧RPCが ALREADY_ASSIGNED を返した際の日程相談中フォールバック分岐が存在すること'
            )
            assert.ok(
                acceptFnBody.includes('.eq(\'status\', LEAD_CONSULTATION_STATUS)') &&
                    acceptFnBody.includes('.eq(\'assigned_coach_id\', proposal.coach_id)'),
                'フォールバック更新が status=日程相談中 かつ assigned_coach_id=proposal.coach_id の原子的条件付きであること'
            )

            const rpcMigration = readProjectFile(
                'supabase/migrations/20261227040000_consultation_mode_rpc.sql'
            )
            assert.ok(rpcMigration.includes("v_lead.status = '日程相談中'"))
            assert.ok(rpcMigration.includes('v_lead.assigned_coach_id::text = v_prop.coach_id::text'))
        })

        step('GET /api/leads/approve renders confirmation HTML without mutating or auto-dispatching on GET', () => {
            const approveRouteSrc = readProjectFile('src/app/api/leads/approve/route.ts')
            const getStart = approveRouteSrc.indexOf('export async function GET')
            const postStart = approveRouteSrc.indexOf('export async function POST')
            assert.ok(getStart !== -1 && postStart > getStart)

            const getHandlerBody = approveRouteSrc.slice(getStart, postStart)
            const postHandlerBody = approveRouteSrc.slice(
                postStart,
                approveRouteSrc.indexOf('function formatFacilityFeeLabel', postStart)
            )

            // GET では確認フォーム HTML を返すのみで approveAndDispatchLead や DB 更新を行わないこと
            assert.ok(getHandlerBody.includes('renderLocationConfirmFormHtml('))
            assert.ok(!getHandlerBody.includes('approveAndDispatchLead('))
            assert.ok(!getHandlerBody.includes('.update('))
            assert.ok(!getHandlerBody.includes('.insert('))
            assert.ok(!getHandlerBody.includes('.delete('))

            // POST でのみ approveAndDispatchLead を実行し、フォームが method="POST" であること
            assert.ok(postHandlerBody.includes('approveAndDispatchLead('))
            assert.ok(approveRouteSrc.includes('<form method="POST" action="/api/leads/approve"'))
        })

        step('Unagreed instant self-assign blocks exist across selfAssignLeadCore, coach-case-action, QuickCoachCasePortalClient, and /admin/leads', () => {
            // 1) selfAssignLeadCore
            const coreSrc = readProjectFile('src/lib/lead-assignment-core.ts')
            const selfStart = coreSrc.indexOf('export async function selfAssignLeadCore')
            const selfEnd = coreSrc.indexOf('export async function cancelLeadAssignmentCore', selfStart)
            assert.ok(selfStart !== -1 && selfEnd > selfStart)
            const selfBody = coreSrc.slice(selfStart, selfEnd)
            assert.ok(selfBody.includes('const leadIsUndecided = isUndecidedScheduleLead(lead)'))
            assert.ok(
                selfBody.includes('if (leadIsUndecided && !hasValidOverride && !hasExplicitCustomDateAndTime)')
            )

            // 2) /api/proposals/coach-case-action
            const caseActionSrc = readProjectFile('src/app/api/proposals/coach-case-action/route.ts')
            assert.ok(caseActionSrc.includes('isUndecidedScheduleLead(targetLead)'))
            assert.ok(
                caseActionSrc.includes('!body?.agreedWithCustomer || !customDate || !customStartTime')
            )

            // 3) QuickCoachCasePortalClient.tsx
            const quickClientSrc = readProjectFile(
                'src/components/forms/QuickCoachCasePortalClient.tsx'
            )
            assert.ok(quickClientSrc.includes("if (isUndecidedSchedule) {\n            return 'consult'\n        }"))
            assert.ok(quickClientSrc.includes('if (isUndecidedSchedule && !agreedWithCustomer)'))

            // 4) /admin/leads/page.tsx
            const adminLeadsSrc = readProjectFile('src/app/(dashboard)/admin/leads/page.tsx')
            assert.ok(
                adminLeadsSrc.includes("!lead.assigned_coach_id && leadIsUndecided\n                  ? 'consultation'")
            )
            assert.ok(adminLeadsSrc.includes('isUndecidedScheduleLead({ datetime1: trimmedDate })'))
        })
        passedSections++

        console.log(
            `\n✅ schedule-consultation-and-portal-free unit tests passed 100%! (${passedSections} sections, ${totalChecks} test cases)`
        )
    } finally {
        for (const [key, val] of Object.entries(savedEnv)) {
            if (val === undefined) delete process.env[key]
            else process.env[key] = val
        }
    }
}

runTests()
