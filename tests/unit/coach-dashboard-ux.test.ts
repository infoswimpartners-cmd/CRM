import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { ALLOWED_TEST_CUSTOMER, assertCustomerProtection } from '../e2e/helpers/mock-factory'

/**
 * プロジェクトルートからの相対パスでソースファイルを読み込むヘルパー
 */
function readProjectFile(relativePath: string): string {
    const fullPath = path.resolve(__dirname, '../..', relativePath)
    assert.ok(fs.existsSync(fullPath), `対象ファイルが存在すること: ${relativePath}`)
    return fs.readFileSync(fullPath, 'utf-8')
}

/**
 * 検証用: JST（UTC+9h）基準の当日開始・終了UTCと当月キーを算出する（SPEC.md UX-05 / UX-07 仕様）
 */
function computeJstDayAndMonthBounds(nowUtcMs: number) {
    const jstOffsetMs = 9 * 60 * 60 * 1000
    const nowJst = new Date(nowUtcMs + jstOffsetMs)
    const year = nowJst.getUTCFullYear()
    const monthIndex = nowJst.getUTCMonth()
    const day = nowJst.getUTCDate()

    const todayStartUtc = new Date(Date.UTC(year, monthIndex, day, 0, 0, 0, 0) - jstOffsetMs)
    const tomorrowStartUtc = new Date(todayStartUtc.getTime() + 24 * 60 * 60 * 1000)
    const monthKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}`

    return {
        startIso: todayStartUtc.toISOString(),
        endIso: tomorrowStartUtc.toISOString(),
        monthKey,
    }
}

async function runTests() {
    // R4 制約自己チェック: テスト内で使用する顧客データは会員番号 0035（テスト太郎）のみ
    assertCustomerProtection(ALLOWED_TEST_CUSTOMER)

    // =========================================================================
    // 0. 動的境界値テスト: JST 日付境界（UTC サーバーでの早朝 00:00〜08:59 JST）
    // =========================================================================
    {
        // JST 2026-12-01 00:30:00（UTC 2026-11-30 15:30:00）での月初境界
        const jstDec1EarlyMorningUtc = Date.UTC(2026, 10, 30, 15, 30, 0)
        const dec1Bounds = computeJstDayAndMonthBounds(jstDec1EarlyMorningUtc)
        assert.equal(dec1Bounds.monthKey, '2026-12', 'UTC前日15:30（JST 12/1 00:30）でも当月キーが 2026-12 になること')
        assert.equal(dec1Bounds.startIso, '2026-11-30T15:00:00.000Z', 'JST 12/1 00:00 の開始UTC時刻が正しいこと')
        assert.equal(dec1Bounds.endIso, '2026-12-01T15:00:00.000Z', 'JST 12/2 00:00 の終了UTC時刻が正しいこと')

        // 会員番号 0035（テスト太郎）の早朝レッスン（JST 2026-12-01 07:00 = UTC 2026-11-30 22:00）が当日範囲に含まれること
        const lesson0035Start = '2026-11-30T22:00:00.000Z'
        assert.ok(
            lesson0035Start >= dec1Bounds.startIso && lesson0035Start < dec1Bounds.endIso,
            `会員番号 ${ALLOWED_TEST_CUSTOMER.student_number}（${ALLOWED_TEST_CUSTOMER.full_name}）のJST早朝レッスンが当日範囲に含まれること`
        )
    }

    // =========================================================================
    // UX-01: /coach 4タブ構成・案件ウィジェット・ErrorBoundary・PC配置
    // =========================================================================
    {
        const coachPage = readProjectFile('src/app/(dashboard)/coach/page.tsx')
        const workspace = readProjectFile('src/components/dashboard/CoachDashboardWorkspace.tsx')
        const leadsWidget = readProjectFile('src/components/dashboard/CoachLeadsOverviewWidget.tsx')
        const errorBoundary = readProjectFile('src/components/dashboard/SectionErrorBoundary.tsx')

        assert.ok(
            coachPage.includes('leadsSlot={') &&
                coachPage.includes('<CoachLeadsSection userId={user.id} />') &&
                coachPage.includes('getCoachLeadsData(userId)'),
            'coach/page.tsx に独立 Suspense 化された leadsSlot と CoachLeadsSection が統合されていること'
        )
        assert.ok(
            (coachPage.match(/<SectionErrorBoundary\b/g) || []).length >= 6,
            'coach/page.tsx の各 Suspense セクションが SectionErrorBoundary で保護されていること'
        )
        assert.ok(
            errorBoundary.includes('role="alert"') &&
                errorBoundary.includes('window.location.reload()') &&
                errorBoundary.includes('min-h-[44px]'),
            'SectionErrorBoundary が alert ロールと再読み込みボタン（44px以上）を備えていること'
        )

        // スマホ4タブ構成（今日 / 案件 / 予定 / 連絡）と 360px幅収まり・クエリ連動
        assert.ok(
            workspace.includes("type CoachTabId = 'today' | 'cases' | 'activity' | 'news'") &&
                workspace.includes("label: '今日'") &&
                workspace.includes("label: '案件'") &&
                workspace.includes("label: '予定'") &&
                workspace.includes("label: '連絡'") &&
                workspace.includes('grid-cols-4'),
            'CoachDashboardWorkspace がスマホ用4タブ構成（今日/案件/予定/連絡、grid-cols-4）であること'
        )
        assert.ok(
            workspace.includes("searchParams.get('announcementId')") &&
                workspace.includes("searchParams.get('tab')") &&
                workspace.includes("onSelectTab('news')") &&
                workspace.includes("onSelectTab('cases')"),
            'CoachDashboardWorkspace が ?tab= および ?announcementId= クエリパラメータに連動すること'
        )
        assert.ok(
            workspace.includes('lg:col-span-5') && workspace.includes('{leadsSlot}'),
            'PC表示で右カラム（lg:col-span-5）に leadsSlot（CoachLeadsOverviewWidget）が常時配置されること'
        )
        assert.ok(
            workspace.includes('useIsomorphicLayoutEffect') &&
                workspace.includes('useLayoutEffect') &&
                workspace.includes('queueMicrotask'),
            'CoachDashboardWorkspace が useLayoutEffect と queueMicrotask で先行イベント・共有初期値を確実に同期すること'
        )
        assert.ok(
            workspace.includes('確認する') && workspace.includes("setActiveTab('cases')"),
            'スマホ「今日」タブ最上部に案件サマリーアラート（1タップで案件タブへ切替）があること'
        )

        // CoachLeadsOverviewWidget（募集中／担当確定のサブタブ、未報告優先、すべて見る導線）
        assert.ok(
            leadsWidget.includes('案件・体験対応') &&
                leadsWidget.includes('募集中') &&
                leadsWidget.includes('担当確定') &&
                leadsWidget.includes('/coach/leads?tab=open&leadId=') &&
                leadsWidget.includes('/coach/leads?tab=assigned&leadId=') &&
                leadsWidget.includes('/coach/report?scheduleId='),
            'CoachLeadsOverviewWidget が募集中/担当確定サブタブと案件一覧・報告直結リンクを持つこと'
        )
    }

    // =========================================================================
    // UX-03: CoachBottomNav 5枠化 & CoachBottomNavWithBadge 非ブロッキング Suspense
    // =========================================================================
    {
        const bottomNav = readProjectFile('src/components/layout/CoachBottomNav.tsx')
        const withBadge = readProjectFile('src/components/layout/CoachBottomNavWithBadge.tsx')
        const layout = readProjectFile('src/app/(dashboard)/layout.tsx')

        assert.ok(
            bottomNav.includes("label: 'ホーム'") &&
                bottomNav.includes("label: '案件'") &&
                bottomNav.includes("href: '/coach/leads'") &&
                bottomNav.includes("label: '報告'") &&
                bottomNav.includes("label: '予定'") &&
                bottomNav.includes("label: '生徒'") &&
                bottomNav.includes('grid-cols-5'),
            'CoachBottomNav が5枠構成（ホーム/案件/報告/予定/生徒、grid-cols-5）であること'
        )
        assert.ok(
            bottomNav.includes('px-1 sm:px-2.5') &&
                bottomNav.includes('text-[10px] sm:text-[11px]') &&
                bottomNav.includes("leadsBadgeCount > 9 ? '9+'"),
            '360px幅向けにパディング・文字サイズ調整と 9+ バッジ上限が設定されていること'
        )
        assert.ok(
            withBadge.includes('getCoachLeadsData(userId)') &&
                withBadge.includes('data.matchingCount + data.pendingAssignedCount') &&
                withBadge.includes('<CoachBottomNav leadsBadgeCount={badgeCount} />'),
            'CoachBottomNavWithBadge が適合募集＋未報告担当案件数を非同期取得して CoachBottomNav へ渡すこと'
        )
        assert.ok(
            layout.includes('<Suspense fallback={<CoachBottomNav />}>') &&
                layout.includes('<CoachBottomNavWithBadge userId={safeProfile.id} />'),
            'DashboardLayout で CoachBottomNavWithBadge が Suspense でラップされ他ルートの TTFB をブロックしないこと'
        )
    }

    // =========================================================================
    // UX-04: AllCoachesScheduleWidget バグ修正・RecentReportsWidget・CoachActivityWidget
    // =========================================================================
    {
        const coachPage = readProjectFile('src/app/(dashboard)/coach/page.tsx')
        const allSched = readProjectFile('src/components/admin/AllCoachesScheduleWidget.tsx')
        const recentRep = readProjectFile('src/components/admin/RecentReportsWidget.tsx')
        const activity = readProjectFile('src/components/dashboard/CoachActivityWidget.tsx')

        // coach/page.tsx が EditScheduleDialog 必要フィールドと空枠除外を含むこと
        assert.ok(
            coachPage.includes('student_id, coach_id, notes, status, attendance_type') &&
                coachPage.includes('is_default_distant_option') &&
                coachPage.includes('default_transport_option_fee') &&
                coachPage.includes(".not('student_id', 'is', null)"),
            'coach/page.tsx の upcomingSchedules クエリが EditScheduleDialog 必要項目と空枠除外を含むこと'
        )

        // AllCoachesScheduleWidget: coachId指定時は初回無条件フェッチ抑止・coach_idフィルタ・/admin互換維持
        assert.ok(
            allSched.includes('if (!coachId)') &&
                allSched.includes(".eq('coach_id', coachId)") &&
                allSched.includes(".not('student_id', 'is', null)") &&
                allSched.includes('filter: `coach_id=eq.${coachId}`'),
            'AllCoachesScheduleWidget が coachId 指定時の初回フェッチ抑止・Realtime/再取得フィルタ、未指定時の管理者互換を維持すること'
        )
        assert.equal(
            allSched.includes('group-hover:opacity-100'),
            false,
            'AllCoachesScheduleWidget の編集ボタンがホバー依存で隠れないこと（常時視認可能）'
        )
        assert.ok(
            allSched.includes('min-h-[44px] min-w-[44px]'),
            'AllCoachesScheduleWidget の編集ボタンが 44px 以上のタップ領域を持つこと'
        )

        // RecentReportsWidget: coachId指定時は lesson_date desc 統一・初回再フェッチ抑止・代行コーチバッジ・text-[9px]廃止
        assert.ok(
            recentRep.includes("coachId ? 'lesson_date' : 'created_at'") &&
                recentRep.includes('if (!coachId)') &&
                recentRep.includes('代行: {coachName}'),
            'RecentReportsWidget が coachId 指定時に lesson_date 降順統一・初回再フェッチ抑止・代行報告バッジ表示を行うこと'
        )
        assert.equal(
            recentRep.includes('text-[9px]'),
            false,
            'RecentReportsWidget から視認性の低い text-[9px] が完全に排除されていること'
        )

        // CoachActivityWidget: onCountChange でタブ件数同期・44pxタブ
        assert.ok(
            activity.includes('onCountChange={setRealtimeScheduleCount}') &&
                activity.includes('onCountChange={setRealtimeReportCount}') &&
                activity.includes('min-h-[44px]'),
            'CoachActivityWidget が onCountChange でタブ件数を同期し 44px 以上を確保していること'
        )
    }

    // =========================================================================
    // UX-05: TodayScheduleWidget JST日付境界 & 体験・報告ステータス可視化
    // =========================================================================
    {
        const todayWidget = readProjectFile('src/components/dashboard/TodayScheduleWidget.tsx')
        const todayList = readProjectFile('src/components/dashboard/TodayScheduleList.tsx')

        assert.ok(
            todayWidget.includes('getJstTodayRange') &&
                todayWidget.includes('9 * 60 * 60 * 1000') &&
                todayWidget.includes(".not('student_id', 'is', null)") &&
                todayWidget.includes('is_reported') &&
                todayWidget.includes('lesson_masters ( name, is_trial )') &&
                todayWidget.includes('second_student_name') &&
                todayWidget.includes('todayLabel={todayLabel}'),
            'TodayScheduleWidget が JST 基準範囲・空枠除外・is_reported・is_trial・second_student_name・todayLabel を取得/渡すこと'
        )

        assert.ok(
            todayList.includes('体験') &&
                todayList.includes('報告済み ✓') &&
                todayList.includes('編集/メディア') &&
                todayList.includes('報告を入力') &&
                todayList.includes('min-h-[44px]'),
            'TodayScheduleList が体験バッジ・報告済み✓バッジ・報告CTA・44pxタップ領域を持つこと'
        )
    }

    // =========================================================================
    // UX-06: 360pxヘッダー/確認バナー衝突解消・44px統一・ManualBanner・xs:未使用
    // =========================================================================
    {
        const mobileSidebar = readProjectFile('src/components/layout/MobileSidebar.tsx')
        const portalBtn = readProjectFile('src/components/layout/PortalSwitchButton.tsx')
        const manualBanner = readProjectFile('src/components/dashboard/ManualBanner.tsx')
        const bankBanner = readProjectFile('src/components/dashboard/BankAlertBanner.tsx')

        assert.ok(
            mobileSidebar.includes("canReturnToAdmin ? 'w-24 sm:w-32'") &&
                mobileSidebar.includes("canReturnToAdmin ? 'hidden min-[400px]:inline-flex'"),
            'MobileSidebar が確認モード時に 360px幅でロゴ縮小とコーチIDバッジ退避を行うこと'
        )
        assert.ok(
            portalBtn.includes('min-h-[44px]') &&
                portalBtn.includes('テスト新吉 (C0009)'),
            'PortalSwitchButton のモバイルヘッダー/バナーボタンが 44px以上で360px幅短縮ラベルを持つこと'
        )
        assert.equal(
            manualBanner.includes('target="_blank"'),
            false,
            'ManualBanner からアプリ内遷移を分断する target="_blank" が削除されていること'
        )
        assert.ok(
            manualBanner.includes('min-h-[48px]'),
            'ManualBanner が 48px 以上のタップ領域を確保していること'
        )
        assert.ok(
            bankBanner.includes('.maybeSingle()') && bankBanner.includes('min-h-[44px]'),
            'BankAlertBanner が .maybeSingle() と 44px ボタンを持つこと'
        )

        // Tailwind v4 非存在ブレークポイント xs: 未使用チェック
        const uxFiles = [
            'src/components/layout/MobileSidebar.tsx',
            'src/components/layout/PortalSwitchButton.tsx',
            'src/components/layout/CoachBottomNav.tsx',
            'src/components/dashboard/ManualBanner.tsx',
            'src/components/dashboard/BankAlertBanner.tsx',
            'src/components/dashboard/CoachDashboardWorkspace.tsx',
            'src/components/dashboard/CoachLeadsOverviewWidget.tsx',
            'src/components/dashboard/CoachKpiCards.tsx',
            'src/components/dashboard/TodayScheduleList.tsx',
        ]
        for (const f of uxFiles) {
            const src = readProjectFile(f)
            assert.equal(/\bxs:/.test(src), false, `${f} に Tailwind v4 未定義の xs: が含まれないこと`)
        }
    }

    // =========================================================================
    // UX-07: CoachKpiCards 全カードリンク化 & PCクイックアクション整合
    // =========================================================================
    {
        const kpiCards = readProjectFile('src/components/dashboard/CoachKpiCards.tsx')
        const coachPage = readProjectFile('src/app/(dashboard)/coach/page.tsx')
        const workspace = readProjectFile('src/components/dashboard/CoachDashboardWorkspace.tsx')

        assert.ok(
            coachPage.includes('getJstMonthKey') &&
                coachPage.includes('getJstMonthBounds') &&
                coachPage.includes('currentMonthKey={currentMonthKey}'),
            'coach/page.tsx が JST 基準の月境界（getJstMonthBounds）および currentMonthKey を使用していること'
        )
        assert.ok(
            kpiCards.includes('href="/finance"') &&
                kpiCards.includes('href={`/coach/history?month=${monthKey}`}') &&
                kpiCards.includes('href="/students"'),
            'CoachKpiCards の全3カードが /finance, /coach/history?month=YYYY-MM, /students へリンクしていること'
        )
        assert.ok(
            workspace.includes("title: '案件紹介・担当'") &&
                workspace.includes("desc: '募集応募・担当案件の確認'") &&
                workspace.includes("href: '/coach/leads'"),
            'PCクイックアクションのラベル・説明が実態（案件紹介・担当）と一致していること'
        )
    }

    // =========================================================================
    // UX-08: アクセシビリティ是正（<button>化、WAI-ARIA、text-[9px]排除）
    // =========================================================================
    {
        const todayList = readProjectFile('src/components/dashboard/TodayScheduleList.tsx')
        const recentRep = readProjectFile('src/components/admin/RecentReportsWidget.tsx')
        const announcements = readProjectFile('src/components/dashboard/AnnouncementsList.tsx')
        const workspace = readProjectFile('src/components/dashboard/CoachDashboardWorkspace.tsx')

        // <div onClick> が残っていないこと
        for (const [name, src] of [
            ['TodayScheduleList.tsx', todayList],
            ['RecentReportsWidget.tsx', recentRep],
            ['AnnouncementsList.tsx', announcements],
        ] as const) {
            assert.equal(
                /<div[^>]*onClick/.test(src),
                false,
                `${name} にキーボード操作不可の <div onClick> が残っていないこと`
            )
            assert.equal(
                src.includes('text-[9px]'),
                false,
                `${name} に極小文字 text-[9px] が残っていないこと`
            )
        }

        // TodayScheduleList: studentId がある行のみ <button>、無い行は <div> 維持
        assert.ok(
            todayList.includes('studentId ? (') &&
                todayList.includes('<button') &&
                todayList.includes('aria-label={`${displayName}のカルテを開く`}') &&
                todayList.includes(': (\n                                    <div className='),
            'TodayScheduleList が studentId 有無で <button> と <div> を適切に出し分けること'
        )

        // CoachDashboardWorkspace: tablist / tab / tabpanel / 矢印キー操作
        assert.ok(
            workspace.includes('role="tablist"') &&
                workspace.includes('role="tab"') &&
                workspace.includes('aria-controls={`coach-panel-${tab.id}`}') &&
                workspace.includes('role="tabpanel"') &&
                workspace.includes('aria-labelledby="coach-tab-today"') &&
                workspace.includes("e.key === 'ArrowRight'") &&
                workspace.includes("e.key === 'ArrowLeft'"),
            'CoachDashboardWorkspace に WAI-ARIA タブ契約と矢印キー操作が実装されていること'
        )
    }

    // =========================================================================
    // UX-09: GlobalSearch 404解消・検索マスク・StudentListClient連携・error/loading整合
    // =========================================================================
    {
        const globalSearch = readProjectFile('src/components/layout/GlobalSearch.tsx')
        const searchApi = readProjectFile('src/app/api/search-index/route.ts')
        const studentClient = readProjectFile('src/components/students/StudentListClient.tsx')
        const errorPage = readProjectFile('src/app/(dashboard)/error.tsx')
        const loadingPage = readProjectFile('src/app/(dashboard)/loading.tsx')

        assert.equal(
            globalSearch.includes('/students/${student.id}'),
            false,
            'GlobalSearch に404となる /students/${student.id} が残っていないこと'
        )
        assert.ok(
            globalSearch.includes('/students?studentId=${student.id}') &&
                globalSearch.includes('/coach/leads?tab=${tab}&leadId=${lead.id}') &&
                globalSearch.includes('/coach?announcementId=${announcement.id}'),
            'GlobalSearch が /students?studentId=, /coach/leads?tab=&leadId=, /coach?announcementId= へ遷移すること'
        )
        assert.ok(
            studentClient.includes("searchParams.get('studentId')") &&
                studentClient.includes('prevStudentIdParam') &&
                studentClient.includes('isDismissedFromParam') &&
                studentClient.includes('queryTargetStudent') &&
                studentClient.includes('effectiveModalOpen'),
            'StudentListClient が ?studentId= を受けてモーダルを自動オープンし、パラメータ変更/クリア時に閉じ状態をリセットすること'
        )
        assert.ok(
            searchApi.includes('lead_display_settings') &&
                searchApi.includes('maskLeadName') &&
                searchApi.includes('maskLeadEmail') &&
                searchApi.includes('maskLeadPhone') &&
                searchApi.includes(".eq('assigned_coach_id', user.id)") &&
                searchApi.includes('isAssigned: true') &&
                searchApi.includes('isAssigned: false'),
            '/api/search-index がコーチ向けに未アサインリードのマスク適用と担当確定リード検索を行うこと'
        )
        assert.ok(
            searchApi.includes("from('student_coaches')") &&
                searchApi.includes(".neq('status', 'withdrawn')") &&
                searchApi.includes('contact_email: null') &&
                searchApi.includes('contact_phone: null'),
            '/api/search-index がコーチ向け生徒検索を担当生徒（退会除外）に限定し連絡先PIIを返却しないこと'
        )
        assert.ok(
            errorPage.includes("pathname.startsWith('/coach')") &&
                errorPage.includes("const homeHref = isCoachRoute ? '/coach' : '/admin'") &&
                errorPage.includes('ホームへ戻る'),
            'error.tsx がコーチ系ルートで /coach（「ホームへ戻る」）へ復帰誘導すること'
        )
        assert.ok(
            loadingPage.includes('grid-cols-2 md:grid-cols-3') &&
                loadingPage.includes('grid-cols-4') &&
                loadingPage.includes('lg:grid-cols-12'),
            'loading.tsx が報酬全幅+2列KPI+4タブ+12列レイアウトの骨格に整合していること'
        )
    }

    // =========================================================================
    // UX-10 & UX-11: NotificationBell コーチ対応・お知らせ未読管理・マニュアル文言整合
    // =========================================================================
    {
        const bell = readProjectFile('src/components/layout/NotificationBell.tsx')
        const layout = readProjectFile('src/app/(dashboard)/layout.tsx')
        const announcements = readProjectFile('src/components/dashboard/AnnouncementsList.tsx')
        const manualPage = readProjectFile('src/app/(dashboard)/coach/manual/page.tsx')

        assert.ok(
            bell.includes("if (role !== 'coach' || !userId)") &&
                bell.includes('user.id !== userId') &&
                bell.includes('getCoachLeadsData(userId)') &&
                bell.includes(".eq('coach_id', userId)") &&
                bell.includes('assignedScheduleIds') &&
                bell.includes('!assignedScheduleIds.has(s.id)') &&
                bell.includes('エリア適合の募集案件') &&
                bell.includes('未報告の担当案件') &&
                bell.includes('未報告の過去レッスン') &&
                bell.includes('直近7日の重要お知らせ'),
            'NotificationBell がコーチ本人検証の上で重複計上を除外しつつ適合案件・未報告担当・未報告過去レッスン・重要お知らせを表示すること'
        )
        assert.ok(
            layout.includes('userId={safeProfile.id}') &&
                layout.includes('role={safeProfile.role}') &&
                layout.includes("isAdmin={safeProfile.role === 'admin' || safeProfile.role === 'owner'}"),
            'DashboardLayout のデスクトップヘッダーが owner 判定を含む isAdmin と NotificationBell 用 userId/role を渡していること'
        )
        assert.ok(
            announcements.includes('sp_coach_announcements_read_at') &&
                announcements.includes('localStorage') &&
                announcements.includes('NEW') &&
                announcements.includes('既読にする') &&
                announcements.includes('sp-announcements-updated'),
            'AnnouncementsList が localStorage ベースで既読日時管理・NEW表示・未読件数通知を行うこと'
        )
        assert.ok(
            manualPage.includes('スマホ上部の4タブ') &&
                manualPage.includes('スマホ下部の5枠ナビ') &&
                manualPage.includes('案件紹介・担当') &&
                manualPage.includes('報告済み ✓'),
            'coach/manual/page.tsx の文言が最新のコーチUI仕様と整合していること'
        )
    }

    console.log('✅ M2・M3（UX-01, UX-03〜UX-11）の全受け入れ・回帰テストに合格しました！')
}

runTests().catch((err) => {
    console.error('❌ coach-dashboard-ux テストが失敗しました:', err)
    process.exit(1)
})
