import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { evaluateLeadMatchForCoach } from '../../src/lib/coach-matching'
import { evaluateAssignedLeadReported } from '../../src/lib/coach-leads'
import { ALLOWED_TEST_CUSTOMER, assertCustomerProtection } from '../e2e/helpers/mock-factory'

/**
 * プロジェクトルートからの相対パスでソースファイルを読み込むヘルパー
 */
function readProjectFile(relativePath: string): string {
    const fullPath = path.resolve(__dirname, '../..', relativePath)
    assert.ok(fs.existsSync(fullPath), `対象ファイルが存在すること: ${relativePath}`)
    return fs.readFileSync(fullPath, 'utf-8')
}

async function runTests() {
    // R4 制約自己チェック: モックで使用する顧客データは会員番号 0035（テスト太郎）のみ
    assertCustomerProtection(ALLOWED_TEST_CUSTOMER)

    // =========================================================================
    // 1. evaluateLeadMatchForCoach 単体テスト（ブラックボックス適合判定）
    // =========================================================================
    {
        // 1-1. 最寄駅一致（鉄道会社名・接尾辞を吸収して一致判定されること）
        const stationMatch = evaluateLeadMatchForCoach(
            {
                id: 'lead-0035-station',
                area: '東急東横線 中目黒',
                lesson_location: null,
                datetime1: '2026年12月12日(土) 10:00',
            },
            {
                coachId: 'coach-test-c0009',
                stations: ['中目黒駅'],
            }
        )
        assert.equal(stationMatch.isAreaMatched, true, '最寄駅が一致する場合は isAreaMatched=true になること')
        assert.ok(stationMatch.matchedStations.includes('中目黒駅'), 'matchedStations に一致駅が含まれること')
        assert.ok(stationMatch.score >= 40, '駅一致スコア（40以上）が付与されること')
        assert.ok(
            stationMatch.matchedReasons.some((r) => r.includes('最寄駅一致')),
            '一致理由に最寄駅一致が含まれること'
        )

        // 1-2. 登録プールおよび所在市区町村の一致判定
        const facilityMatch = evaluateLeadMatchForCoach(
            {
                id: 'lead-0035-facility',
                area: '東京都渋谷区',
                lesson_location: '渋谷区内の公営プール',
            },
            {
                coachId: 'coach-test-c0009',
                facilityNames: ['代官山スポーツプラザ'],
            }
        )
        assert.equal(facilityMatch.isAreaMatched, true, '施設の所在市区町村（渋谷区）と案件エリアが一致すること')
        assert.ok(
            facilityMatch.matchedFacilities.includes('代官山スポーツプラザ'),
            'matchedFacilities に登録施設名が含まれること'
        )
        assert.ok(
            facilityMatch.matchedReasons.some((r) => r.includes('プール・実績一致')),
            '一致理由にプール・実績一致が含まれること'
        )

        // 1-3. 過去レッスン実績場所の一致判定（hasPastHistoryMatch フラグ）
        const pastHistoryMatch = evaluateLeadMatchForCoach(
            {
                id: 'lead-0035-past',
                area: '世田谷区',
                lesson_location: '駒沢公園周辺',
            },
            {
                coachId: 'coach-test-c0009',
                pastLessonLocations: ['世田谷区立総合運動場温水プール'],
            }
        )
        assert.equal(pastHistoryMatch.isAreaMatched, true, '過去実績エリアが一致すること')
        assert.equal(pastHistoryMatch.hasPastHistoryMatch, true, 'hasPastHistoryMatch が true になること')

        // 1-4. 基本エリア + 稼働枠曜日の一致判定
        const baseAndDayMatch = evaluateLeadMatchForCoach(
            {
                id: 'lead-0035-day',
                area: '目黒区',
                datetime1: '2026年12月12日（土） 10:00〜11:00',
                available_times: '土曜午前希望',
            },
            {
                coachId: 'coach-test-c0009',
                baseArea: '東京都目黒区',
                availabilities: [{ day_of_week: '土', time_of_day: '午前', area: '目黒区' }],
            }
        )
        assert.equal(baseAndDayMatch.isAreaMatched, true, 'baseArea と稼働枠エリアが一致すること')
        assert.ok(baseAndDayMatch.matchedDays.includes('土'), '土曜日の希望曜日一致が検出されること')
        assert.ok(
            baseAndDayMatch.matchedReasons.some((r) => r.includes('希望曜日一致')),
            '一致理由に希望曜日一致が含まれること'
        )

        // 1-5. 直接一致がない場合の隣接市区町村フォールバック（スコアは直接一致より低いこと）
        const adjacentMatch = evaluateLeadMatchForCoach(
            {
                id: 'lead-0035-adj',
                area: '渋谷区',
            },
            {
                coachId: 'coach-test-c0009',
                baseArea: '目黒区',
            }
        )
        assert.equal(adjacentMatch.isAreaMatched, true, '隣接市区町村（目黒区⇔渋谷区）は適合と判定されること')
        assert.ok(
            adjacentMatch.matchedReasons.some((r) => r.includes('隣接エリア一致')),
            '一致理由に隣接エリア一致が含まれること'
        )
        assert.ok(
            adjacentMatch.score < baseAndDayMatch.score,
            '隣接一致のスコアは直接一致より低く順位付けされること'
        )

        // 1-6. 遠方エリア不一致・空設定の境界ケース
        const mismatch = evaluateLeadMatchForCoach(
            {
                id: 'lead-0035-mismatch',
                area: '大阪府吹田市',
                lesson_location: '吹田市立片山市民プール',
            },
            {
                coachId: 'coach-test-c0009',
                baseArea: '千葉県船橋市',
                stations: ['船橋駅'],
                facilityNames: ['船橋アリーナ'],
            }
        )
        assert.equal(mismatch.isAreaMatched, false, '遠方エリア不一致時は isAreaMatched=false になること')
        assert.equal(mismatch.score, 0, '完全不一致時はスコア 0 になること')

        const emptyCoach = evaluateLeadMatchForCoach(
            {
                id: 'lead-0035-empty',
                area: '渋谷区',
            },
            {
                coachId: 'coach-empty',
            }
        )
        assert.equal(emptyCoach.isAreaMatched, false, 'コーチエリア未設定時は isAreaMatched=false になること')
        assert.equal(emptyCoach.score, 0, 'コーチエリア未設定時はスコア 0 になること')
    }

    // =========================================================================
    // 2. Server Component 化・認証境界・PII保護の回帰テスト (UX-02)
    // =========================================================================
    {
        const pageSource = readProjectFile('src/app/(dashboard)/coach/leads/page.tsx')
        const libSource = readProjectFile('src/lib/coach-leads.ts')
        const clientSource = readProjectFile('src/app/(dashboard)/coach/leads/CoachLeadsClient.tsx')

        // 2-1. page.tsx が Server Component であり、認証後に本人IDでデータ取得していること
        assert.equal(
            /['"]use client['"]/.test(pageSource),
            false,
            'src/app/(dashboard)/coach/leads/page.tsx は Server Component であること'
        )
        assert.ok(
            pageSource.includes('getCachedProfile()'),
            'page.tsx で getCachedProfile() による認証・ロール検証を行うこと'
        )
        assert.ok(
            pageSource.includes("redirect('/login')"),
            '未認証時は /login へリダイレクトすること'
        )
        assert.ok(
            pageSource.includes('getCoachLeadsData(profile.id)'),
            '検証済み profile.id を渡して getCoachLeadsData を呼び出すこと'
        )
        assert.ok(
            pageSource.includes('<Suspense fallback={<CoachLeadsPageSkeleton />}>'),
            'page.tsx に Suspense ローディング境界（CoachLeadsPageSkeleton）があること'
        )

        // 2-2. クライアント側から students / leads テーブルを直接生フェッチしていないこと（PII漏洩回帰防止）
        assert.equal(
            /\.from\(\s*['"]students['"]\s*\)/.test(clientSource),
            false,
            'CoachLeadsClient.tsx から students テーブルを直接参照しないこと（PII保護）'
        )
        assert.equal(
            /\.from\(\s*['"]leads['"]\s*\)/.test(clientSource),
            false,
            'CoachLeadsClient.tsx から leads テーブルを直接参照しないこと'
        )

        // 2-3. coach-leads.ts が React.cache を使い、本人境界・表示設定マスク・最小サマリーのみ返すこと
        assert.ok(
            libSource.includes('export const getCoachLeadsData = cache('),
            'getCoachLeadsData が React.cache でメモ化されていること'
        )
        assert.ok(
            libSource.includes(".eq('status', '募集開始')") &&
                libSource.includes(".is('assigned_coach_id', null)"),
            '募集案件クエリが status=募集開始 かつ assigned_coach_id IS NULL で限定されていること'
        )
        assert.ok(
            libSource.includes(".eq('assigned_coach_id', coachId)") &&
                libSource.includes(".eq('status', '体験確定')"),
            '担当案件クエリが assigned_coach_id = coachId かつ status = 体験確定 で本人限定されていること'
        )
        assert.ok(
            libSource.includes('lead_display_settings') &&
                libSource.includes("'匿名希望'") &&
                libSource.includes('maskName(') &&
                libSource.includes('maskEmail(') &&
                libSource.includes('maskPhone('),
            'サーバー側で lead_display_settings に基づくマスク・非表示処理が行われること'
        )
        assert.ok(
            libSource.includes('existingStudentSummary') &&
                !libSource.includes('contact_email: matchedStudent'),
            '既存顧客判定はサーバー側で完結し、最小サマリー（statusLabel/studentNumber/membershipName）のみ返すこと'
        )
        assert.ok(
            libSource.includes('shouldHideStudentNumber') &&
                libSource.includes("nameMode !== 'show' || emailMode !== 'show' || phoneMode !== 'show'"),
            '氏名・メール・電話が非公開/マスク設定時に studentNumber が null 化され個人特定を防ぐこと'
        )
        assert.ok(
            libSource.includes('sanitizeMatchReason') &&
                libSource.includes("locationMode === 'show' ? evaluation.matchedStations : []") &&
                libSource.includes("locationMode === 'show' ? evaluation.matchedFacilities : []") &&
                libSource.includes("datetimeMode === 'show' ? evaluation.matchedDays : []"),
            'hide/mask 設定時に matchReasons・matchedStations・matchedFacilities・matchedDays から生の非公開情報が除去されること'
        )
    }

    // =========================================================================
    // 3. 担当案件 1対多スケジュール集約・報告/決済判定・ソート仕様検証 (UX-02)
    // =========================================================================
    {
        const libSource = readProjectFile('src/lib/coach-leads.ts')

        // 3-1. 1案件に対して複数スケジュール（2名同時・個別分割）を schedules[] 配列として集約すること
        assert.ok(
            libSource.includes(".eq('coach_id', coachId)") &&
                libSource.includes(".ilike('notes', '%案件ID:%')"),
            'lesson_schedules を coach_id 本人限定かつ 案件ID タグで取得していること'
        )
        assert.ok(
            libSource.includes('notes || \'\').includes(`案件ID: ${lead.id}`)') ||
                libSource.includes('.includes(`案件ID: ${lead.id}`)'),
            '各案件の schedules[] を 案件ID: ${lead.id} で1対多集約していること'
        )

        // 3-2. 報告済み判定（スケジュール全件報告済み・lessons 実績・生徒完了ステータスによるフォールバック）
        assert.ok(
            libSource.includes('export function evaluateAssignedLeadReported(') &&
                libSource.includes('linkedSchedules.length > 0 && unreportedSchedules.length === 0') &&
                libSource.includes('matchedLessonsCount >= requiredCount') &&
                libSource.includes('COMPLETED_STUDENT_STATUSES.has(matchedStudent.status)'),
            'evaluateAssignedLeadReported でスケジュール全報告・lessons報告・完了ステータスの判定が行われること'
        )
        assert.ok(
            libSource.includes('.filter((l) => !l.isAllReported)') &&
                libSource.includes('const pendingAssignedCount = myAssignedLeads.length') &&
                libSource.includes('totalAssignedCount: myAssignedLeads.length'),
            '報告済み案件が myAssignedLeads から完全に除外されること（案A）'
        )

        // 3-3. 決済ステータス4状態（paid / partial / awaiting_payment / none）の集約
        assert.ok(
            libSource.includes("paymentStatus = 'paid'") &&
                libSource.includes("paymentStatus = 'partial'") &&
                libSource.includes("paymentStatus = 'awaiting_payment'") &&
                libSource.includes("let paymentStatus: AssignedPaymentStatus = 'none'"),
            '決済ステータスが paid / partial / awaiting_payment / none の4状態で集約されること'
        )

        // 3-4. ソート仕様（募集: エリア適合優先→スコア→新着 / 担当: 未報告のみ実施日時昇順）
        assert.ok(
            libSource.includes('if (a.isAreaMatched !== b.isAreaMatched)') &&
                libSource.includes('if (a.matchScore !== b.matchScore)'),
            'openLeads がエリア適合優先・スコア降順でソートされること'
        )
        assert.ok(
            libSource.includes('.sort((a, b) => a.sortTimestamp - b.sortTimestamp)'),
            'myAssignedLeads が実施日時昇順でソートされること'
        )

        // 3-5. evaluateAssignedLeadReported ブラックボックス単体テスト（顧客は会員番号 0035・テスト太郎のみ使用）
        const testStudentId = 'student-0035-test-taro'
        const testCustomerName = ALLOWED_TEST_CUSTOMER.full_name // 'テスト太郎'

        // ケース1: 紐付くスケジュールがすべて is_reported = true → isAllReported = true
        {
            const res = evaluateAssignedLeadReported({
                lead: {
                    id: 'lead-0035-case1',
                    name: testCustomerName,
                    assigned_at: '2026-11-01T01:00:00.000Z',
                    created_at: '2026-11-01T00:00:00.000Z',
                },
                linkedSchedules: [
                    {
                        id: 'sched-1',
                        title: `${testCustomerName}様`,
                        start_time: '2026-11-05T06:00:00.000Z',
                        end_time: '2026-11-05T07:00:00.000Z',
                        location: 'テストプール',
                        billing_status: 'paid',
                        is_reported: true,
                        attendance_type: 'single',
                        student_id: testStudentId,
                        price: 6000,
                    },
                ],
                matchedStudent: { id: testStudentId, status: 'trial_done' },
                coachLessons: [],
            })
            assert.equal(res.isAllReported, true, 'ケース1: 全スケジュール報告済みなら isAllReported=true')
            assert.equal(res.unreportedCount, 0)
            assert.equal(res.nextUnreportedScheduleId, null)
        }

        // ケース2: 紐付くスケジュールが is_reported = false かつ lessons 報告なし → isAllReported = false
        {
            const res = evaluateAssignedLeadReported({
                lead: {
                    id: 'lead-0035-case2',
                    name: testCustomerName,
                    assigned_at: '2026-12-10T01:00:00.000Z',
                    created_at: '2026-12-10T00:00:00.000Z',
                },
                linkedSchedules: [
                    {
                        id: 'sched-unreported-1',
                        title: `${testCustomerName}様`,
                        start_time: '2026-12-20T06:00:00.000Z',
                        end_time: '2026-12-20T07:00:00.000Z',
                        location: 'テストプール',
                        billing_status: 'paid',
                        is_reported: false,
                        attendance_type: 'single',
                        student_id: testStudentId,
                        price: 6000,
                    },
                ],
                matchedStudent: { id: testStudentId, status: 'trial_confirmed' },
                coachLessons: [],
            })
            assert.equal(res.isAllReported, false, 'ケース2: 未報告かつ報告実績なしなら isAllReported=false')
            assert.equal(res.unreportedCount, 1)
            assert.equal(res.nextUnreportedScheduleId, 'sched-unreported-1')
        }

        // ケース3: スケジュール未紐付け（linkedSchedules = []）だがアサイン日以降に lessons に同生徒の報告あり → isAllReported = true
        {
            const res = evaluateAssignedLeadReported({
                lead: {
                    id: 'lead-0035-case3',
                    name: testCustomerName,
                    assigned_at: '2026-09-19T07:48:21.254Z',
                    created_at: '2026-09-19T07:43:44.365Z',
                },
                linkedSchedules: [],
                matchedStudent: { id: testStudentId, status: 'trial_confirmed' },
                coachLessons: [
                    {
                        student_id: testStudentId,
                        student_name: `${testCustomerName}`,
                        lesson_date: '2026-09-24T00:00:00.000Z',
                    },
                ],
            })
            assert.equal(res.isAllReported, true, 'ケース3: スケジュール未紐付けでも lessons 報告があれば isAllReported=true')
            assert.equal(res.unreportedCount, 0)
            assert.equal(res.nextUnreportedScheduleId, null)
        }

        // ケース4: スケジュールが is_reported = false だが、同日に手動報告された lessons レコードあり → isAllReported = true
        {
            const res = evaluateAssignedLeadReported({
                lead: {
                    id: 'lead-0035-case4',
                    name: testCustomerName,
                    assigned_at: '2026-10-07T08:00:00.000Z', // JST: 2026-10-07 17:00
                    created_at: '2026-10-07T07:00:00.000Z',
                },
                linkedSchedules: [
                    {
                        id: 'sched-manual-1',
                        title: `${testCustomerName}様`,
                        start_time: '2026-10-07T09:40:00.000Z',
                        end_time: '2026-10-07T11:10:00.000Z',
                        location: 'テストプール',
                        billing_status: 'paid',
                        is_reported: false,
                        attendance_type: 'single',
                        student_id: testStudentId,
                        price: 6000,
                    },
                ],
                matchedStudent: { id: testStudentId, status: 'trial_done' },
                coachLessons: [
                    {
                        student_id: testStudentId,
                        student_name: testCustomerName,
                        lesson_date: '2026-10-07T00:00:00.000Z', // DB上の日付のみ保存形式
                    },
                ],
            })
            assert.equal(res.isAllReported, true, 'ケース4: スケジュール未報告フラグでも同日の手動報告があれば isAllReported=true')
            assert.equal(res.unreportedCount, 0)
        }

        // ケース5: 2枠分割スケジュール（2件）のうち1件だけ報告済み → isAllReported = false, unreportedCount = 1
        {
            const res = evaluateAssignedLeadReported({
                lead: {
                    id: 'lead-0035-case5',
                    name: testCustomerName,
                    second_student_name: 'テスト太郎2',
                    assigned_at: '2026-10-10T01:00:00.000Z',
                    created_at: '2026-10-10T00:00:00.000Z',
                },
                linkedSchedules: [
                    {
                        id: 'sched-split-1',
                        title: `${testCustomerName}様`,
                        start_time: '2026-10-11T06:00:00.000Z',
                        end_time: '2026-10-11T07:00:00.000Z',
                        location: 'テストプール',
                        billing_status: 'paid',
                        is_reported: true,
                        attendance_type: 'single',
                        student_id: testStudentId,
                        price: 6000,
                    },
                    {
                        id: 'sched-split-2',
                        title: 'テスト太郎2様',
                        start_time: '2026-10-11T07:00:00.000Z',
                        end_time: '2026-10-11T08:00:00.000Z',
                        location: 'テストプール',
                        billing_status: 'paid',
                        is_reported: false,
                        attendance_type: 'student2',
                        student_id: testStudentId,
                        price: 6000,
                    },
                ],
                matchedStudent: { id: testStudentId, status: 'trial_confirmed' },
                coachLessons: [
                    {
                        student_id: testStudentId,
                        student_name: testCustomerName,
                        lesson_date: '2026-10-11T00:00:00.000Z',
                    },
                ],
            })
            assert.equal(res.isAllReported, false, 'ケース5: 2枠のうち1枠のみ報告済みなら isAllReported=false')
            assert.equal(res.unreportedCount, 1)
            assert.equal(res.nextUnreportedScheduleId, 'sched-split-2')
        }

        // ケース6: スケジュール未紐付けかつ生徒ステータスが trial_done / active → isAllReported = true
        {
            const resTrialDone = evaluateAssignedLeadReported({
                lead: {
                    id: 'lead-0035-case6a',
                    name: testCustomerName,
                    assigned_at: '2026-08-01T01:00:00.000Z',
                    created_at: '2026-08-01T00:00:00.000Z',
                },
                linkedSchedules: [],
                matchedStudent: { id: testStudentId, status: 'trial_done' },
                coachLessons: [],
            })
            assert.equal(resTrialDone.isAllReported, true, 'ケース6a: 未紐付けかつ trial_done なら isAllReported=true')

            const resActive = evaluateAssignedLeadReported({
                lead: {
                    id: 'lead-0035-case6b',
                    name: testCustomerName,
                    assigned_at: '2026-08-01T01:00:00.000Z',
                    created_at: '2026-08-01T00:00:00.000Z',
                },
                linkedSchedules: [],
                matchedStudent: { id: testStudentId, status: 'active' },
                coachLessons: [],
            })
            assert.equal(resActive.isAllReported, true, 'ケース6b: 未紐付けかつ active なら isAllReported=true')
        }

        // ケース7: 既存顧客（status='active'、アサイン日より前の過去レッスン報告あり）が新規再アサインされ、未報告スケジュールが1件ありアサイン日以降の報告が0件 → isAllReported = false
        {
            const res = evaluateAssignedLeadReported({
                lead: {
                    id: 'lead-0035-case7',
                    name: testCustomerName,
                    assigned_at: '2026-12-15T01:00:00.000Z',
                    created_at: '2026-12-15T00:00:00.000Z',
                },
                linkedSchedules: [
                    {
                        id: 'sched-reassigned-1',
                        title: `${testCustomerName}様`,
                        start_time: '2026-12-25T06:00:00.000Z',
                        end_time: '2026-12-25T07:00:00.000Z',
                        location: 'テストプール',
                        billing_status: 'paid',
                        is_reported: false,
                        attendance_type: 'single',
                        student_id: testStudentId,
                        price: 6000,
                    },
                ],
                matchedStudent: { id: testStudentId, status: 'active' },
                coachLessons: [
                    {
                        student_id: testStudentId,
                        student_name: testCustomerName,
                        lesson_date: '2026-10-15T00:00:00.000Z', // アサイン日より前
                    },
                ],
            })
            assert.equal(res.isAllReported, false, 'ケース7: 既存顧客の再アサインでアサイン日以降の報告がなければ isAllReported=false')
            assert.equal(res.unreportedCount, 1)
            assert.equal(res.nextUnreportedScheduleId, 'sched-reassigned-1')
        }
    }

    // =========================================================================
    // 4. CoachLeadsClient UI・360pxスマホ最適化・44pxタップ領域・A11y検証 (UX-02)
    // =========================================================================
    {
        const clientSource = readProjectFile('src/app/(dashboard)/coach/leads/CoachLeadsClient.tsx')

        // 4-1. 2タブ構成・URLクエリ同期・A11yロール契約
        assert.ok(
            clientSource.includes('role="tablist"') &&
                clientSource.includes('id="tab-open-leads"') &&
                clientSource.includes('id="tab-assigned-leads"') &&
                clientSource.includes('aria-controls="panel-open-leads"') &&
                clientSource.includes('aria-controls="panel-assigned-leads"') &&
                clientSource.includes('role="tabpanel"'),
            '2タブ（募集中の案件／あなたの担当案件）に WAI-ARIA tablist/tab/tabpanel 属性が付与されていること'
        )
        assert.ok(
            clientSource.includes("searchParams.get('tab')") &&
                clientSource.includes("searchParams.get('leadId')"),
            '?tab= および ?leadId= のディープリンククエリに対応していること'
        )

        // 4-2. 募集タブ・担当タブのフィルタと重要バッジ・導線リンク
        assert.ok(
            clientSource.includes('エリア適合のみ') &&
                clientSource.includes('エリア一致') &&
                clientSource.includes('実績あり'),
            '募集タブにエリア適合フィルタと「エリア一致」「実績あり」バッジが存在すること'
        )
        assert.ok(
            clientSource.includes('未報告（対応中') &&
                !clientSource.includes('setAssignedFilter') &&
                clientSource.includes('href="/coach/history"') &&
                clientSource.includes('/students?studentId=${lead.studentId}') &&
                clientSource.includes('/coach/report?scheduleId=') &&
                clientSource.includes('href="/coach/schedule"'),
            '担当タブが未報告のみ表示し、レッスン履歴(/coach/history)・カルテ(/students?studentId=)・報告(/coach/report?scheduleId=)・予定導線があること'
        )

        // 4-3. 360pxモバイルレイアウト崩れ防止・日本語UI基準・Tailwind v4準拠
        assert.equal(
            /\bxs:/.test(clientSource),
            false,
            'Tailwind v4 に存在しない xs: ブレークポイントを使用していないこと'
        )
        assert.equal(
            clientSource.includes('text-3xl'),
            false,
            'スマホで過大な text-3xl 見出しを残していないこと（text-xl sm:text-2xl を使用）'
        )
        assert.ok(
            clientSource.includes('text-xl sm:text-2xl'),
            'レスポンシブ見出しサイズ（text-xl sm:text-2xl）が適用されていること'
        )
        assert.ok(
            clientSource.includes('grid-cols-1 sm:grid-cols-2 gap-3'),
            'カード内の情報グリッドがモバイル1列（grid-cols-1 sm:grid-cols-2）で文字切れを防止していること'
        )
        assert.ok(
            clientSource.includes('w-[calc(100vw-1.5rem)] max-w-[460px]'),
            'アサインモーダルが 360px 画面幅からはみ出さない幅指定を持つこと'
        )
        assert.ok(
            clientSource.includes('<span>候補から選択</span>') &&
                clientSource.includes('<span>別会場を提案</span>') &&
                clientSource.includes('推奨'),
            '場所モード切替タブが短いラベルと独立した推奨バッジで途中改行を防止していること'
        )

        // 4-4. タップ領域 44px 以上・スケルトン表示
        const minH44Matches = clientSource.match(/min-h-\[44px\]/g) || []
        assert.ok(
            minH44Matches.length >= 15,
            `主要ボタン・タブ・入力要素に min-h-[44px] が十分に適用されていること（検出数: ${minH44Matches.length}）`
        )
        assert.ok(
            clientSource.includes('CoachLeadsCardSkeleton') &&
                !clientSource.includes('>読み込み中...<'),
            'プレーンテキストではなくカード型 Skeleton（CoachLeadsCardSkeleton）を使用していること'
        )
        assert.ok(
            clientSource.includes('href="/coach/profile"'),
            'エリア・LINE URL 未設定時の設定導線（/coach/profile）が用意されていること'
        )
    }

    console.log('✅ M1（/coach/leads・マッチング・PII保護・360pxUI）の全受け入れ・回帰テストに合格しました！')
}

runTests().catch((err) => {
    console.error('❌ coach-leads-ux テストが失敗しました:', err)
    process.exit(1)
})
