import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import React, { useEffect, useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { evaluateLeadMatchForCoach } from '../../src/lib/coach-matching'
import { detectFlexibleLocationLead, isPlaceholderLocation } from '../../src/lib/lead-location-proposal'
import {
    ALLOWED_SWITCH_ADMIN_EMAIL,
    canSwitchToCoachPortal,
    createReturnToken,
    verifyReturnToken,
} from '../../src/lib/portal-switch'
import { ALLOWED_TEST_CUSTOMER, assertCustomerProtection } from '../e2e/helpers/mock-factory'

/**
 * Gate 2 チャレンジャー境界プローブ ＆ エッジケース回帰テスト（ポスト修正検証版）
 * - すべて日本語で記述し、顧客データは会員番号 0035（テスト太郎）のみを使用する。
 */

function readProjectFile(relativePath: string): string {
    const fullPath = path.resolve(__dirname, '../..', relativePath)
    assert.ok(fs.existsSync(fullPath), `対象ファイルが存在すること: ${relativePath}`)
    return fs.readFileSync(fullPath, 'utf-8')
}

/** TodayScheduleWidget.tsx の getJstTodayRange 相当ロジック */
function computeTodayRangeAtUtcMs(nowUtcMs: number) {
    const jstOffsetMs = 9 * 60 * 60 * 1000
    const nowJst = new Date(nowUtcMs + jstOffsetMs)
    const year = nowJst.getUTCFullYear()
    const month = nowJst.getUTCMonth()
    const day = nowJst.getUTCDate()

    const todayStartUtc = new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - jstOffsetMs)
    const tomorrowStartUtc = new Date(todayStartUtc.getTime() + 24 * 60 * 60 * 1000)

    const todayLabel = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        month: 'numeric',
        day: 'numeric',
        weekday: 'short',
    }).format(todayStartUtc)

    return {
        startIso: todayStartUtc.toISOString(),
        endIso: tomorrowStartUtc.toISOString(),
        todayLabel,
    }
}

/** coach/page.tsx の getJstMonthBounds 相当ロジック */
function computeJstMonthBounds(year: number, monthIndex: number) {
    const jstOffsetMs = 9 * 60 * 60 * 1000
    const startUtc = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0) - jstOffsetMs)
    const nextMonthStartUtc = new Date(Date.UTC(year, monthIndex + 1, 1, 0, 0, 0, 0) - jstOffsetMs)
    const endUtc = new Date(nextMonthStartUtc.getTime() - 1)
    const referenceDate = new Date(Date.UTC(year, monthIndex, 15, 0, 0, 0, 0))
    return { startUtc, endUtc, referenceDate }
}

/** NotificationBell.tsx の getCoachNotificationTimeBounds 相当ロジック */
function computeNotificationBoundsAtUtcMs(nowMs: number) {
    const nowJst = new Date(nowMs + 9 * 60 * 60 * 1000)
    const jstMonthStartIso = new Date(
        Date.UTC(nowJst.getUTCFullYear(), nowJst.getUTCMonth(), 1, -9, 0, 0)
    ).toISOString()
    return {
        jstMonthStartIso,
        nowIso: new Date(nowMs).toISOString(),
        sevenDaysAgoIso: new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString(),
    }
}

/** coach/page.tsx の getJstMonthKey 相当ロジック */
function computeJstMonthKeyAtUtcMs(nowMs: number): string {
    const nowJst = new Date(nowMs + 9 * 60 * 60 * 1000)
    const year = nowJst.getUTCFullYear()
    const month = String(nowJst.getUTCMonth() + 1).padStart(2, '0')
    return `${year}-${month}`
}

/** CoachLeadsClient.tsx の getJstTomorrowDateStr 相当ロジック */
function computeJstTomorrowDateStrAtUtcMs(nowMs: number): string {
    return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Tokyo',
    }).format(new Date(nowMs + 24 * 60 * 60 * 1000))
}

/**
 * React 19 実ランタイム上で CoachDashboardWorkspace（useLayoutEffect + __spCoachLeadsCounts）
 * と CoachLeadsOverviewWidget（useEffect dispatch）の同期が同一コミットでも失われないことを検証する
 */
async function probeReactLayoutEffectWorkspaceSync(): Promise<{
    parentRegisteredFirst: boolean
    parentReceivedCount: number
    parentReceivedPending: number
}> {
    const listeners = new Map<string, Set<EventListener>>()
    const mockWindow: Record<string, unknown> = {
        HTMLIFrameElement: function () {},
        addEventListener: (type: string, fn: EventListener) => {
            if (!listeners.has(type)) listeners.set(type, new Set())
            listeners.get(type)!.add(fn)
        },
        removeEventListener: (type: string, fn: EventListener) => {
            listeners.get(type)?.delete(fn)
        },
        dispatchEvent: (ev: { type: string; detail?: unknown }) => {
            for (const fn of listeners.get(ev.type) || []) {
                fn(ev as unknown as Event)
            }
            return true
        },
    }

    const makeNode = (tag: string) => {
        const node: Record<string, unknown> = {
            nodeType: 1,
            tagName: tag.toUpperCase(),
            nodeName: tag.toUpperCase(),
            childNodes: [] as unknown[],
            children: [] as unknown[],
            style: {},
            ownerDocument: null,
            parentNode: null,
            appendChild(c: Record<string, unknown>) {
                c.parentNode = this
                ;(this.childNodes as unknown[]).push(c)
                return c
            },
            removeChild(c: Record<string, unknown>) {
                this.childNodes = (this.childNodes as unknown[]).filter((x) => x !== c)
                return c
            },
            insertBefore(c: Record<string, unknown>) {
                ;(this.childNodes as unknown[]).push(c)
                return c
            },
            setAttribute() {},
            removeAttribute() {},
            addEventListener() {},
            removeEventListener() {},
        }
        return node
    }

    const mockDoc: Record<string, unknown> = {
        nodeType: 9,
        defaultView: mockWindow,
        activeElement: null,
        createElement: (t: string) => {
            const n = makeNode(t)
            n.ownerDocument = mockDoc
            return n
        },
        createTextNode: (t: string) => ({ nodeType: 3, nodeValue: t, ownerDocument: mockDoc }),
        createComment: () => ({ nodeType: 8, ownerDocument: mockDoc }),
        documentElement: makeNode('html'),
        addEventListener() {},
        removeEventListener() {},
    }

    const g = globalThis as Record<string, unknown>
    const prevWindow = g.window
    const prevDocument = g.document
    const prevCustomEvent = g.CustomEvent

    g.window = mockWindow
    g.document = mockDoc
    g.CustomEvent = class {
        type: string
        detail: unknown
        constructor(type: string, init?: { detail?: unknown }) {
            this.type = type
            this.detail = init?.detail
        }
    }

    const order: string[] = []
    let latestMatching = 0
    let latestPending = 0

    try {
        function ProbeChild({ matchingCount, pendingAssignedCount }: { matchingCount: number; pendingAssignedCount: number }) {
            useEffect(() => {
                order.push('child-effect')
                const payload = { matchingCount, pendingAssignedCount }
                ;(globalThis as unknown as { window: Record<string, unknown> }).window.__spCoachLeadsCounts = payload
                ;(globalThis as unknown as { window: { dispatchEvent: (e: unknown) => void } }).window.dispatchEvent(
                    new CustomEvent('sp-coach-leads-counts', { detail: payload })
                )
            }, [matchingCount, pendingAssignedCount])
            return React.createElement('div', null, 'child')
        }

        function ProbeParent({ slot }: { slot: React.ReactNode }) {
            const [matchingCount, setMatchingCount] = useState(0)
            const [pendingAssignedCount, setPendingAssignedCount] = useState(0)
            latestMatching = matchingCount
            latestPending = pendingAssignedCount

            useLayoutEffect(() => {
                order.push('parent-layout')
                const handler = (e: Event) => {
                    const ce = e as CustomEvent<{ matchingCount?: number; pendingAssignedCount?: number }>
                    if (typeof ce.detail?.matchingCount === 'number') {
                        setMatchingCount(ce.detail.matchingCount)
                    }
                    if (typeof ce.detail?.pendingAssignedCount === 'number') {
                        setPendingAssignedCount(ce.detail.pendingAssignedCount)
                    }
                }
                const win = (globalThis as unknown as { window: Window & { __spCoachLeadsCounts?: { matchingCount?: number; pendingAssignedCount?: number } } }).window
                win.addEventListener('sp-coach-leads-counts', handler)
                queueMicrotask(() => {
                    if (win.__spCoachLeadsCounts) {
                        if (typeof win.__spCoachLeadsCounts.matchingCount === 'number') {
                            setMatchingCount(win.__spCoachLeadsCounts.matchingCount)
                        }
                        if (typeof win.__spCoachLeadsCounts.pendingAssignedCount === 'number') {
                            setPendingAssignedCount(win.__spCoachLeadsCounts.pendingAssignedCount)
                        }
                    }
                })
                return () => {
                    win.removeEventListener('sp-coach-leads-counts', handler)
                }
            }, [])

            return React.createElement('div', null, `${matchingCount}:${pendingAssignedCount}`, slot)
        }

        const container = (mockDoc.createElement as (t: string) => HTMLElement)('div')
        const root = createRoot(container)
        root.render(
            React.createElement(ProbeParent, {
                slot: React.createElement(ProbeChild, { matchingCount: 3, pendingAssignedCount: 2 }),
            })
        )

        await new Promise((r) => setTimeout(r, 80))
        root.unmount()
        await new Promise((r) => setTimeout(r, 40))
    } finally {
        g.window = prevWindow
        g.document = prevDocument
        g.CustomEvent = prevCustomEvent
    }

    return {
        parentRegisteredFirst: order[0] === 'parent-layout' && order[1] === 'child-effect',
        parentReceivedCount: latestMatching,
        parentReceivedPending: latestPending,
    }
}

async function runProbes() {
    // R4 顧客データ保護ガード検証（会員番号 0035・テスト太郎のみ使用）
    assertCustomerProtection(ALLOWED_TEST_CUSTOMER)

    // =========================================================================
    // 1. JST 日付境界・年跨ぎ・うるう年・月境界プローブ（修正2 検証含む）
    // =========================================================================
    {
        // 1-1. 年跨ぎ: UTC 2026-12-31T15:30:00Z (= JST 2027-01-01 00:30)
        const newYearJstUtcMs = Date.UTC(2026, 11, 31, 15, 30, 0)
        const todayRange = computeTodayRangeAtUtcMs(newYearJstUtcMs)
        assert.equal(todayRange.startIso, '2026-12-31T15:00:00.000Z', '年跨ぎJST 1/1 00:00の開始UTCが正しいこと')
        assert.equal(todayRange.endIso, '2027-01-01T15:00:00.000Z', '年跨ぎJST 1/2 00:00の終了UTCが正しいこと')
        assert.ok(todayRange.todayLabel.includes('1/1'), `年跨ぎラベルが1/1を含むこと (${todayRange.todayLabel})`)
        assert.equal(computeJstMonthKeyAtUtcMs(newYearJstUtcMs), '2027-01', '年跨ぎ時の月キーが 2027-01 になること')

        // 1-2. coach/page.tsx getJstMonthBounds の年跨ぎ月境界検証
        const nowJst = new Date(newYearJstUtcMs + 9 * 60 * 60 * 1000)
        const jstYear = nowJst.getUTCFullYear()
        const jstMonth = nowJst.getUTCMonth()
        assert.equal(jstYear, 2027)
        assert.equal(jstMonth, 0)

        const thisMonth = computeJstMonthBounds(jstYear, jstMonth)
        const lastMonth = computeJstMonthBounds(jstYear, jstMonth - 1)
        const fourMonthsAgo = computeJstMonthBounds(jstYear, jstMonth - 4)

        assert.equal(thisMonth.startUtc.toISOString(), '2026-12-31T15:00:00.000Z', 'JST 2027年1月開始が UTC 2026-12-31T15:00Z になること')
        assert.equal(thisMonth.endUtc.toISOString(), '2027-01-31T14:59:59.999Z', 'JST 2027年1月終了が UTC 2027-01-31T14:59:59.999Z になること')
        assert.equal(lastMonth.startUtc.toISOString(), '2026-11-30T15:00:00.000Z', '先月(2026年12月)開始が UTC 2026-11-30T15:00Z になること')
        assert.equal(lastMonth.endUtc.toISOString(), '2026-12-31T14:59:59.999Z', '先月(2026年12月)終了が UTC 2026-12-31T14:59:59.999Z になること')
        assert.equal(fourMonthsAgo.startUtc.toISOString(), '2026-08-31T15:00:00.000Z', '4ヶ月前(2026年9月)開始が正しく年跨ぎ算出されること')

        // 会員番号 0035（テスト太郎）の元旦早朝レッスン（JST 2027-01-01 07:00 = UTC 2026-12-31T22:00:00Z）が
        // 当月（2027-01）に含まれ、先月（2026-12）には入らないこと
        const lesson0035Utc = new Date('2026-12-31T22:00:00.000Z')
        assert.ok(
            lesson0035Utc >= thisMonth.startUtc && lesson0035Utc <= thisMonth.endUtc,
            `会員番号 ${ALLOWED_TEST_CUSTOMER.student_number}（${ALLOWED_TEST_CUSTOMER.full_name}）のJST元旦07:00レッスンが2027-01月枠に入ること`
        )
        assert.equal(
            lesson0035Utc >= lastMonth.startUtc && lesson0035Utc <= lastMonth.endUtc,
            false,
            'JST元旦07:00レッスンが2026-12月枠に誤算入されないこと'
        )

        // coach/page.tsx 実コードが getJstMonthBounds を使用し、startOfMonth(new Date()) を除去済みであること
        const coachPageSrc = readProjectFile('src/app/(dashboard)/coach/page.tsx')
        assert.ok(
            coachPageSrc.includes('getJstMonthBounds') &&
                coachPageSrc.includes('const { startUtc: thisMonthStart, endUtc: thisMonthEnd, referenceDate: thisMonthRef }') &&
                !coachPageSrc.includes("from 'date-fns'"),
            'coach/page.tsx が date-fns ローカルTZ月計算を廃止し getJstMonthBounds によるJST月境界統一へ修正されていること'
        )

        // 1-3. NotificationBell JST 月初境界
        const bellBounds = computeNotificationBoundsAtUtcMs(newYearJstUtcMs)
        assert.equal(bellBounds.jstMonthStartIso, '2026-12-31T15:00:00.000Z')

        // 1-4. 年末直前・JST 09:15・うるう年
        const beforeNewYearMs = Date.UTC(2026, 11, 31, 14, 59, 59)
        assert.equal(computeJstMonthKeyAtUtcMs(beforeNewYearMs), '2026-12')

        const dec8MorningMs = Date.UTC(2026, 11, 8, 0, 15, 0)
        const dec8Range = computeTodayRangeAtUtcMs(dec8MorningMs)
        assert.equal(dec8Range.startIso, '2026-12-07T15:00:00.000Z')
        assert.equal(dec8Range.endIso, '2026-12-08T15:00:00.000Z')

        const leapDayMs = Date.UTC(2024, 1, 28, 15, 0, 0)
        const leapRange = computeTodayRangeAtUtcMs(leapDayMs)
        assert.equal(leapRange.startIso, '2024-02-28T15:00:00.000Z')
        assert.equal(leapRange.endIso, '2024-02-29T15:00:00.000Z')
        assert.ok(leapRange.todayLabel.includes('2/29'))

        // 1-5. CoachLeadsClient の getJstTomorrowDateStr が JST 00:30 (= UTC 前日 15:30) で正しい翌日を返すこと
        assert.equal(
            computeJstTomorrowDateStrAtUtcMs(newYearJstUtcMs),
            '2027-01-02',
            'JST 2027-01-01 00:30 時点の翌日が 2027-01-02 になること（UTC前日ズレなし）'
        )
        const leadsClientSrc = readProjectFile('src/app/(dashboard)/coach/leads/CoachLeadsClient.tsx')
        assert.ok(
            leadsClientSrc.includes('getJstTomorrowDateStr') &&
                !leadsClientSrc.includes("new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0]"),
            'CoachLeadsClient.tsx が getJstTomorrowDateStr を使用していること'
        )
    }

    // =========================================================================
    // 2. 修正1検証: React 19 useLayoutEffect + __spCoachLeadsCounts 同期プローブ
    // =========================================================================
    {
        const workspaceSrc = readProjectFile('src/components/dashboard/CoachDashboardWorkspace.tsx')
        const overviewSrc = readProjectFile('src/components/dashboard/CoachLeadsOverviewWidget.tsx')

        assert.ok(
            workspaceSrc.includes('useIsomorphicLayoutEffect') &&
                workspaceSrc.includes('useLayoutEffect') &&
                workspaceSrc.includes('__spCoachLeadsCounts'),
            'CoachDashboardWorkspace が useLayoutEffect と __spCoachLeadsCounts による先行登録・フォールバックを持つこと'
        )
        assert.ok(
            overviewSrc.includes('__spCoachLeadsCounts = counts') &&
                overviewSrc.includes("new CustomEvent('sp-coach-leads-counts'"),
            'CoachLeadsOverviewWidget が window.__spCoachLeadsCounts 保存と CustomEvent 発火を行うこと'
        )

        const syncResult = await probeReactLayoutEffectWorkspaceSync()
        assert.equal(syncResult.parentRegisteredFirst, true, '親の useLayoutEffect が子の useEffect より先に実行されること')
        assert.equal(syncResult.parentReceivedCount, 3, '同一コミットマウントでも親が matchingCount=3 を受信すること')
        assert.equal(syncResult.parentReceivedPending, 2, '同一コミットマウントでも親が pendingAssignedCount=2 を受信すること')
    }

    // =========================================================================
    // 3. Portal Switch 署名付きトークン・権限境界・layout owner整合プローブ
    // =========================================================================
    {
        if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
            process.env.SUPABASE_SERVICE_ROLE_KEY = 'challenger-test-dummy-signing-key-0035'
        }

        assert.equal(
            canSwitchToCoachPortal({ role: 'admin', email: `  ${ALLOWED_SWITCH_ADMIN_EMAIL.toUpperCase()}  ` }),
            true
        )
        assert.equal(
            canSwitchToCoachPortal({ role: 'coach', email: ALLOWED_SWITCH_ADMIN_EMAIL }),
            false
        )
        assert.equal(
            canSwitchToCoachPortal({ role: 'admin', email: 'other-admin@example.com' }),
            false
        )
        assert.equal(canSwitchToCoachPortal(null), false)

        const validCoachId = 'coach-c0009-uuid'
        const validToken = createReturnToken({
            adminEmail: ALLOWED_SWITCH_ADMIN_EMAIL,
            coachUserId: validCoachId,
            exp: Date.now() + 60_000,
        })
        assert.ok(verifyReturnToken(validToken, validCoachId) !== null)
        assert.equal(verifyReturnToken(validToken, 'other-coach-uuid'), null)

        const [payloadPart, sigPart] = validToken.split('.')
        const tamperedSig = (sigPart[0] === 'A' ? 'B' : 'A') + sigPart.slice(1)
        assert.equal(verifyReturnToken(`${payloadPart}.${tamperedSig}`, validCoachId), null)
        assert.equal(verifyReturnToken(`${payloadPart}.short`, validCoachId), null)

        const expiredToken = createReturnToken({
            adminEmail: ALLOWED_SWITCH_ADMIN_EMAIL,
            coachUserId: validCoachId,
            exp: Date.now() - 1,
        })
        assert.equal(verifyReturnToken(expiredToken, validCoachId), null)

        const layoutSrc = readProjectFile('src/app/(dashboard)/layout.tsx')
        assert.ok(
            layoutSrc.includes("isAdmin={safeProfile.role === 'admin' || safeProfile.role === 'owner'}"),
            'layout.tsx の GlobalSearchContainer と NotificationBell で admin/owner 判定が統一されていること'
        )
    }

    // =========================================================================
    // 4. lead-matching / lead-location-proposal 境界プローブ
    // =========================================================================
    {
        const zwsMatch = evaluateLeadMatchForCoach(
            {
                id: 'lead-0035-zws',
                area: '\u200BＪＲ\u200C恵比寿駅\uFEFF周辺',
                lesson_location: '近隣施設（生徒様と相談の上決定）',
            },
            {
                coachId: 'coach-c0009',
                stations: ['恵比寿'],
            }
        )
        assert.equal(zwsMatch.isAreaMatched, true, 'ゼロ幅文字・全角JR接頭辞を含んでも駅一致すること')

        const negFlex = detectFlexibleLocationLead({
            area: '目黒区',
            lesson_location: '渋谷区スポーツセンター',
            notes: '車なし・駐車場なしのため電車で移動します。ベビーカー利用。',
        })
        assert.equal(negFlex.isCarAvailable, false)
        assert.equal(negFlex.isFlexible, false)

        assert.equal(isPlaceholderLocation('近隣施設（生徒様と相談の上決定）'), true)
        assert.equal(isPlaceholderLocation('横浜国際プール'), false)
    }

    // =========================================================================
    // 5. 修正3・4・5のソース契約・PIIマスク・UI回帰検証
    // =========================================================================
    {
        const coachLeadsLibSrc = readProjectFile('src/lib/coach-leads.ts')
        const searchApiSrc = readProjectFile('src/app/api/search-index/route.ts')
        const bellSrc = readProjectFile('src/components/layout/NotificationBell.tsx')
        const bottomNavSrc = readProjectFile('src/components/layout/CoachBottomNav.tsx')
        const studentClientSrc = readProjectFile('src/components/students/StudentListClient.tsx')

        // 5-1. coach-leads.ts: displaySettings !== 'show' 時の matchReasons / stations / facilities / days / studentNumber 保護
        assert.ok(
            coachLeadsLibSrc.includes('const shouldHideStudentNumber =') &&
                coachLeadsLibSrc.includes("nameMode !== 'show' || emailMode !== 'show' || phoneMode !== 'show'") &&
                coachLeadsLibSrc.includes('shouldHideStudentNumber\n                        ? null\n                        : matchedStudent.student_number || null'),
            'coach-leads.ts で氏名/メール/電話が非公開時に studentNumber が null マスクされること'
        )
        assert.ok(
            coachLeadsLibSrc.includes('sanitizeMatchReason') &&
                coachLeadsLibSrc.includes("locationMode === 'show' ? evaluation.matchedStations : []") &&
                coachLeadsLibSrc.includes("locationMode === 'show' ? evaluation.matchedFacilities : []") &&
                coachLeadsLibSrc.includes("datetimeMode === 'show' ? evaluation.matchedDays : []"),
            'coach-leads.ts で displaySettings !== show の場合に一致理由の固有名詞・駅・施設・曜日がマスク/除外されること'
        )

        // 5-2. /api/search-index: コーチ時の students 担当限定＆連絡先PII除外＆リードマスク
        assert.ok(
            searchApiSrc.includes(".from('student_coaches')") &&
                searchApiSrc.includes(".neq('status', 'withdrawn')") &&
                searchApiSrc.includes('contact_email: null') &&
                searchApiSrc.includes('contact_phone: null') &&
                searchApiSrc.includes(".eq('assigned_coach_id', user.id)") &&
                searchApiSrc.includes(".eq('status', '募集開始')") &&
                searchApiSrc.includes(".is('assigned_coach_id', null)"),
            '/api/search-index がコーチ時に担当生徒のみに限定し contact_email/contact_phone を null 化すること'
        )

        // 5-3. NotificationBell: 未報告体験スケジュールの重複排除
        assert.ok(
            bellSrc.includes('assignedScheduleIds') &&
                bellSrc.includes('!assignedScheduleIds.has(s.id)'),
            'NotificationBell が担当確定案件に紐づく体験スケジュールIDを未報告過去レッスン件数から重複排除すること'
        )

        // 5-4. CoachBottomNav: text-[9px] 完全排除と text-[10px] 化
        assert.equal(
            bottomNavSrc.includes('text-[9px]'),
            false,
            'CoachBottomNav.tsx から text-[9px] が完全に排除されていること'
        )
        assert.ok(
            bottomNavSrc.includes('text-[10px]'),
            'CoachBottomNav.tsx のバッジが text-[10px] 以上になっていること'
        )

        // 5-5. StudentListClient: 同一生徒2回目オープン対応
        assert.ok(
            studentClientSrc.includes('prevStudentIdParam') &&
                studentClientSrc.includes('isDismissedFromParam') &&
                studentClientSrc.includes('setIsDismissedFromParam(false)'),
            'StudentListClient.tsx が URL クエリ変化時に閉じ状態をリセットし同一生徒の2回目オープンに対応していること'
        )
    }

    console.log('✅ Gate 2 ポスト修正再検証（境界プローブ＆回帰テスト）の全項目に合格しました！')
}

runProbes().catch((err) => {
    console.error('❌ coach-challenger-probes 再検証テストが失敗しました:', err)
    process.exit(1)
})
