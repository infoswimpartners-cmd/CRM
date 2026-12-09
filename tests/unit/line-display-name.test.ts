import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
    OFFICIAL_LINE_BOT_BASIC_ID,
    OFFICIAL_LINE_BOT_USER_ID,
    buildLineDisplayName,
    evaluateDisplayNameSyncTrigger,
    extractCoachSurname,
    isConfirmedCustomerName,
    isValidOfficialLineUserId,
    mapLeadStatusToCategory,
    mapStudentStatusToCategory,
    type LineDisplayNameTaskRecord,
} from '../../src/lib/line-display-name'
import {
    enqueueLineDisplayNameTask,
    syncLineDisplayNameForLead,
    syncLineDisplayNameForStudent,
    type SupabaseClientLike,
    type SupabaseQueryResult,
    type SupabaseTableQuery,
} from '../../src/lib/line-display-name-service'

type MockRow = Record<string, unknown>

function createMockSupabase(options?: {
    coachBotIds?: string[]
    coaches?: Record<string, string>
    simulateInsertRace?: boolean
    simulateMissingTable?: boolean
}): { tasks: LineDisplayNameTaskRecord[]; client: SupabaseClientLike } {
    const tasks: LineDisplayNameTaskRecord[] = []
    let idSeq = 1
    let raceTriggered = false

    const makeBuilder = (table: string): SupabaseTableQuery => {
        const filters: Array<{ op: 'eq' | 'neq'; col: string; val: unknown }> = []
        let orderCol: string | null = null
        let orderAsc = true
        let limitVal: number | null = null
        let pendingOp: 'select' | 'insert' | 'update' = 'select'
        let payload: MockRow = {}

        const applyFilters = (rows: MockRow[]) =>
            rows.filter((row) =>
                filters.every((f) =>
                    f.op === 'eq' ? row[f.col] === f.val : row[f.col] !== f.val
                )
            )

        const execute = async (): Promise<SupabaseQueryResult<MockRow[]>> => {
            if (options?.simulateMissingTable && table === 'line_display_name_tasks') {
                return {
                    data: null,
                    error: {
                        code: '42P01',
                        message: 'relation "public.line_display_name_tasks" does not exist',
                    },
                }
            }

            if (table === 'line_bot_configs') {
                return {
                    data: (options?.coachBotIds || []).map((bot_id) => ({ bot_id })),
                    error: null,
                }
            }

            if (table === 'profiles') {
                const idFilter = filters.find((f) => f.col === 'id')?.val as string | undefined
                const fullName = idFilter ? options?.coaches?.[idFilter] : undefined
                return {
                    data: fullName ? [{ full_name: fullName }] : [],
                    error: null,
                }
            }

            if (table === 'line_display_name_tasks') {
                if (pendingOp === 'insert') {
                    if (options?.simulateInsertRace && !raceTriggered) {
                        raceTriggered = true
                        // 別リクエストが先行して pending 行を挿入済みだった状態を再現
                        tasks.push({
                            id: `task-race-${idSeq++}`,
                            student_id: (payload.student_id as string | null) ?? null,
                            lead_id: (payload.lead_id as string | null) ?? null,
                            line_user_id: String(payload.line_user_id || ''),
                            target_name: String(payload.target_name || ''),
                            target_display_name: 'レース前：未定',
                            status_category: (payload.status_category as LineDisplayNameTaskRecord['status_category']) ?? null,
                            trigger_reason: payload.trigger_reason as LineDisplayNameTaskRecord['trigger_reason'],
                            status: 'pending',
                            error_message: null,
                            created_at: String(payload.created_at || ''),
                            updated_at: String(payload.updated_at || ''),
                            processed_at: null,
                            processed_by: null,
                        })
                        return {
                            data: null,
                            error: {
                                code: '23505',
                                message: 'duplicate key value violates unique constraint "idx_line_display_name_tasks_pending_line_user"',
                            },
                        }
                    }

                    // 部分ユニーク制約の強制再現（pending は line_user_id ごとに1件のみ）
                    if (
                        payload.status === 'pending' &&
                        tasks.some(
                            (t) => t.line_user_id === payload.line_user_id && t.status === 'pending'
                        )
                    ) {
                        return {
                            data: null,
                            error: {
                                code: '23505',
                                message: 'duplicate key value violates unique constraint',
                            },
                        }
                    }

                    const newRow: LineDisplayNameTaskRecord = {
                        id: `task-${idSeq++}`,
                        student_id: (payload.student_id as string | null) ?? null,
                        lead_id: (payload.lead_id as string | null) ?? null,
                        line_user_id: String(payload.line_user_id || ''),
                        target_name: String(payload.target_name || ''),
                        target_display_name: String(payload.target_display_name || ''),
                        status_category: (payload.status_category as LineDisplayNameTaskRecord['status_category']) ?? null,
                        trigger_reason: payload.trigger_reason as LineDisplayNameTaskRecord['trigger_reason'],
                        status: payload.status as LineDisplayNameTaskRecord['status'],
                        error_message: (payload.error_message as string | null) ?? null,
                        created_at: String(payload.created_at || ''),
                        updated_at: String(payload.updated_at || ''),
                        processed_at: (payload.processed_at as string | null) ?? null,
                        processed_by: (payload.processed_by as string | null) ?? null,
                    }
                    tasks.push(newRow)
                    return { data: [newRow as unknown as MockRow], error: null }
                }

                if (pendingOp === 'update') {
                    const matched = applyFilters(tasks as unknown as MockRow[])
                    for (const row of matched) {
                        Object.assign(row, payload)
                    }
                    return { data: matched, error: null }
                }

                let rows = applyFilters([...(tasks as unknown as MockRow[])])
                if (orderCol) {
                    const col = orderCol
                    rows.sort((a, b) => {
                        const av = String(a[col] || '')
                        const bv = String(b[col] || '')
                        return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av)
                    })
                }
                if (limitVal !== null) {
                    rows = rows.slice(0, limitVal)
                }
                return { data: rows, error: null }
            }

            return { data: [], error: null }
        }

        const builder: SupabaseTableQuery = {
            select: () => builder,
            insert: (data: MockRow) => {
                pendingOp = 'insert'
                payload = data
                return builder
            },
            update: (data: MockRow) => {
                pendingOp = 'update'
                payload = data
                return builder
            },
            eq: (col: string, val: unknown) => {
                filters.push({ op: 'eq', col, val })
                return builder
            },
            neq: (col: string, val: unknown) => {
                filters.push({ op: 'neq', col, val })
                return builder
            },
            order: (col: string, opts?: { ascending?: boolean }) => {
                orderCol = col
                orderAsc = opts?.ascending !== false
                return builder
            },
            limit: (n: number) => {
                limitVal = n
                return builder
            },
            maybeSingle: async () => {
                const res = await execute()
                if (res.error) return { data: null, error: res.error }
                const first = Array.isArray(res.data) ? (res.data[0] ?? null) : res.data
                return { data: first, error: null }
            },
            then: (resolve, reject) => execute().then(resolve, reject),
        }
        return builder
    }

    return {
        tasks,
        client: {
            from: (table: string) => makeBuilder(table),
        },
    }
}

async function runTests() {
    const VALID_UID = 'U1234567890abcdef1234567890abcdef'
    const COACH_BOT_UID = 'Uaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    const coachBotIds = new Set([COACH_BOT_UID])

    // 1. 担当コーチ苗字抽出テスト
    {
        assert.equal(extractCoachSurname('山田 太郎'), '山田')
        assert.equal(extractCoachSurname('山田　太郎'), '山田')
        assert.equal(extractCoachSurname('佐藤コーチ'), '佐藤')
        assert.equal(extractCoachSurname('鈴木 健太 コーチ'), '鈴木')
        assert.equal(extractCoachSurname('高橋先生'), '高橋')
        assert.equal(extractCoachSurname('高橋'), '高橋')
        assert.equal(extractCoachSurname(null), '未定')
        assert.equal(extractCoachSurname(''), '未定')
        assert.equal(extractCoachSurname('   '), '未定')
    }

    // 2. 表示名フォーマットテスト（【ステータス】氏名：担当コーチ苗字 / 【ステータス】氏名：未定）
    {
        // 4区分（体験 / 体験済 / 会員 / 退会）× 担当あり・担当なし
        assert.equal(buildLineDisplayName('田中 花子', '山田 太郎', 'trial'), '【体験】田中 花子：山田')
        assert.equal(buildLineDisplayName('田中 花子', null, 'trial'), '【体験】田中 花子：未定')

        assert.equal(buildLineDisplayName('田中 花子', '山田 太郎', 'trial_done'), '【体験済】田中 花子：山田')
        assert.equal(buildLineDisplayName('田中 花子', null, 'trial_done'), '【体験済】田中 花子：未定')

        assert.equal(buildLineDisplayName('田中 花子', '山田 太郎', 'member'), '【会員】田中 花子：山田')
        assert.equal(buildLineDisplayName(' 田中 花子 ', null, 'member'), '【会員】田中 花子：未定')

        assert.equal(buildLineDisplayName('田中 花子', '山田 太郎', 'withdrawn'), '【退会】田中 花子：山田')
        assert.equal(buildLineDisplayName('田中 花子', '', 'withdrawn'), '【退会】田中 花子：未定')

        // ステータス未指定・null時はプレフィックスなしへフォールバック
        assert.equal(buildLineDisplayName('田中 花子', '山田 太郎', null), '田中 花子：山田')
        assert.equal(buildLineDisplayName('田中 花子', ''), '田中 花子：未定')
    }

    // 3. ステータス区分（体験 / 体験済 / 会員 / 退会）対応表テスト
    {
        assert.equal(mapStudentStatusToCategory('applied'), 'trial')
        assert.equal(mapStudentStatusToCategory('trial_pending'), 'trial')
        assert.equal(mapStudentStatusToCategory('trial_billed'), 'trial')
        assert.equal(mapStudentStatusToCategory('trial_confirmed'), 'trial')
        assert.equal(mapStudentStatusToCategory('trial_scheduled'), 'trial')
        assert.equal(mapStudentStatusToCategory('trial_done'), 'trial_done')
        assert.equal(mapStudentStatusToCategory('active'), 'member')
        assert.equal(mapStudentStatusToCategory('resting'), 'member')
        assert.equal(mapStudentStatusToCategory('withdrawn'), 'withdrawn')
        assert.equal(mapStudentStatusToCategory('friend_only'), null)
        assert.equal(mapStudentStatusToCategory('inquiry'), null)
        assert.equal(mapStudentStatusToCategory('inquired'), null)

        assert.equal(mapLeadStatusToCategory('新規'), 'trial')
        assert.equal(mapLeadStatusToCategory('連絡中'), 'trial')
        assert.equal(mapLeadStatusToCategory('調整中'), 'trial')
        assert.equal(mapLeadStatusToCategory('募集開始'), 'trial')
        assert.equal(mapLeadStatusToCategory('体験確定'), 'trial')
        assert.equal(mapLeadStatusToCategory('体験予約済'), 'trial')
        assert.equal(mapLeadStatusToCategory('成約（入会）'), 'member')
        assert.equal(mapLeadStatusToCategory('手動完了'), null)
        assert.equal(mapLeadStatusToCategory('キャンセル'), null)
        assert.equal(mapLeadStatusToCategory('失注'), null)
        assert.equal(mapLeadStatusToCategory('ヒアリング中'), null)
    }

    // 4. 本部アカウント（@607ekntf）line_user_id 検証テスト
    {
        assert.equal(OFFICIAL_LINE_BOT_BASIC_ID, '@607ekntf')
        assert.equal(isValidOfficialLineUserId(VALID_UID, coachBotIds), true)
        assert.equal(isValidOfficialLineUserId('', coachBotIds), false)
        assert.equal(isValidOfficialLineUserId(null, coachBotIds), false)
        assert.equal(isValidOfficialLineUserId('invalid-id', coachBotIds), false)
        assert.equal(isValidOfficialLineUserId('@607ekntf', coachBotIds), false)
        assert.equal(isValidOfficialLineUserId(OFFICIAL_LINE_BOT_USER_ID, coachBotIds), false)
        assert.equal(isValidOfficialLineUserId(COACH_BOT_UID, coachBotIds), false)
    }

    // 5. 氏名確認判定テスト
    {
        for (const placeholder of [
            '',
            '   ',
            '未入力',
            '公式LINE友だち',
            'LINE友だち',
            '公式LINEユーザー',
            'LINEユーザー',
            '新規LINEユーザー',
            '公式LINE受講生',
            'お客様',
            'Webhook ParseError',
            'Webhook ValidationError',
            '-',
            '—',
            '不明',
        ]) {
            assert.equal(
                isConfirmedCustomerName(placeholder, 'applied'),
                false,
                `プレースホルダ "${placeholder}" は未確認と判定されること`
            )
        }
        assert.equal(isConfirmedCustomerName('花子Nick', 'friend_only'), false)
        assert.equal(
            isConfirmedCustomerName('田中 花子', 'friend_only', { allowFriendOnly: true }),
            true
        )
        assert.equal(isConfirmedCustomerName('田中 花子', 'applied'), true)
    }

    // 6. 生成トリガー①②③ & 非発火ガードテスト
    {
        // トリガー①: friend_only -> applied（本名確定）
        const t1a = evaluateDisplayNameSyncTrigger({
            prev: {
                source: 'student',
                name: 'LINEニックネーム',
                lineUserId: VALID_UID,
                status: 'friend_only',
                coachId: null,
            },
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'applied',
                coachId: null,
            },
            explicitNameConfirmed: true,
            coachBotIds,
        })
        assert.equal(t1a.shouldEnqueue, true)
        assert.equal(t1a.triggerReason, 'name_confirmed')
        assert.equal(t1a.targetDisplayName, '【体験】田中 花子：未定')
        assert.equal(t1a.statusCategory, 'trial')

        // トリガー①: 既存生徒へ後から line_user_id が連携された時点
        const t1b = evaluateDisplayNameSyncTrigger({
            prev: {
                source: 'student',
                name: '田中 花子',
                lineUserId: null,
                status: 'active',
                coachId: 'coach-1',
            },
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'active',
                coachId: 'coach-1',
                coachName: '山田 太郎',
            },
            coachBotIds,
        })
        assert.equal(t1b.shouldEnqueue, true)
        assert.equal(t1b.triggerReason, 'name_confirmed')
        assert.equal(t1b.targetDisplayName, '【会員】田中 花子：山田')
        assert.equal(t1b.statusCategory, 'member')

        // トリガー①: CRM上で氏名修正
        const t1c = evaluateDisplayNameSyncTrigger({
            prev: {
                source: 'student',
                name: '田中 華子',
                lineUserId: VALID_UID,
                status: 'active',
                coachId: 'coach-1',
                coachName: '山田 太郎',
            },
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'active',
                coachId: 'coach-1',
                coachName: '山田 太郎',
            },
            coachBotIds,
        })
        assert.equal(t1c.shouldEnqueue, true)
        assert.equal(t1c.triggerReason, 'name_confirmed')
        assert.equal(t1c.targetDisplayName, '【会員】田中 花子：山田')

        // トリガー②: 体験 -> 体験済 -> 会員 -> 退会 -> 会員
        const t2a = evaluateDisplayNameSyncTrigger({
            prev: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'trial_confirmed',
                coachId: 'coach-1',
            },
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'trial_done',
                coachId: 'coach-1',
                coachName: '山田 太郎',
            },
            coachBotIds,
        })
        assert.equal(t2a.shouldEnqueue, true)
        assert.equal(t2a.triggerReason, 'status_changed')
        assert.equal(t2a.statusCategory, 'trial_done')
        assert.equal(t2a.targetDisplayName, '【体験済】田中 花子：山田')

        const t2b = evaluateDisplayNameSyncTrigger({
            prev: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'trial_done',
                coachId: 'coach-1',
            },
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'active',
                coachId: 'coach-1',
                coachName: '山田 太郎',
            },
            coachBotIds,
        })
        assert.equal(t2b.shouldEnqueue, true)
        assert.equal(t2b.triggerReason, 'status_changed')
        assert.equal(t2b.statusCategory, 'member')
        assert.equal(t2b.targetDisplayName, '【会員】田中 花子：山田')

        const t2c = evaluateDisplayNameSyncTrigger({
            prev: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'active',
                coachId: 'coach-1',
            },
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'withdrawn',
                coachId: 'coach-1',
                coachName: '山田 太郎',
            },
            coachBotIds,
        })
        assert.equal(t2c.shouldEnqueue, true)
        assert.equal(t2c.triggerReason, 'status_changed')
        assert.equal(t2c.statusCategory, 'withdrawn')
        assert.equal(t2c.targetDisplayName, '【退会】田中 花子：山田')

        const t2d = evaluateDisplayNameSyncTrigger({
            prev: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'withdrawn',
                coachId: 'coach-1',
            },
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'active',
                coachId: 'coach-1',
                coachName: '山田 太郎',
            },
            coachBotIds,
        })
        assert.equal(t2d.shouldEnqueue, true)
        assert.equal(t2d.triggerReason, 'status_changed')
        assert.equal(t2d.statusCategory, 'member')
        assert.equal(t2d.targetDisplayName, '【会員】田中 花子：山田')

        // トリガー③: コーチ割当 / 変更 / 解除
        const t3a = evaluateDisplayNameSyncTrigger({
            prev: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'trial_pending',
                coachId: null,
            },
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'trial_billed',
                coachId: 'coach-a',
                coachName: '佐藤 健',
            },
            coachBotIds,
        })
        assert.equal(t3a.shouldEnqueue, true)
        assert.equal(t3a.triggerReason, 'coach_changed')
        assert.equal(t3a.targetDisplayName, '【体験】田中 花子：佐藤')

        const t3b = evaluateDisplayNameSyncTrigger({
            prev: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'active',
                coachId: 'coach-a',
            },
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'active',
                coachId: 'coach-b',
                coachName: '高橋 誠',
            },
            coachBotIds,
        })
        assert.equal(t3b.shouldEnqueue, true)
        assert.equal(t3b.triggerReason, 'coach_changed')
        assert.equal(t3b.targetDisplayName, '【会員】田中 花子：高橋')

        const t3c = evaluateDisplayNameSyncTrigger({
            prev: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'trial_billed',
                coachId: 'coach-a',
            },
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'trial_pending',
                coachId: null,
                coachName: null,
            },
            coachBotIds,
        })
        assert.equal(t3c.shouldEnqueue, true)
        assert.equal(t3c.triggerReason, 'coach_changed')
        assert.equal(t3c.targetDisplayName, '【体験】田中 花子：未定')

        // 非発火ケース: 同一区分内の遷移（trial_pending -> trial_billed、コーチ不変 / active -> resting）
        const sameCategoryTrial = evaluateDisplayNameSyncTrigger({
            prev: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'trial_pending',
                coachId: 'coach-a',
            },
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'trial_billed',
                coachId: 'coach-a',
                coachName: '佐藤 健',
            },
            coachBotIds,
        })
        assert.equal(sameCategoryTrial.shouldEnqueue, false)

        const sameCategoryMember = evaluateDisplayNameSyncTrigger({
            prev: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'active',
                coachId: 'coach-a',
            },
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'resting',
                coachId: 'coach-a',
                coachName: '佐藤 健',
            },
            coachBotIds,
        })
        assert.equal(sameCategoryMember.shouldEnqueue, false)

        // 非発火ケース: メモのみ変更 / コーチボットID / 未確認 friend_only
        const notesOnly = evaluateDisplayNameSyncTrigger({
            prev: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'active',
                coachId: 'coach-a',
            },
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: VALID_UID,
                status: 'active',
                coachId: 'coach-a',
                coachName: '佐藤 健',
            },
            coachBotIds,
        })
        assert.equal(notesOnly.shouldEnqueue, false)

        const coachBotRejected = evaluateDisplayNameSyncTrigger({
            prev: null,
            next: {
                source: 'student',
                name: '田中 花子',
                lineUserId: COACH_BOT_UID,
                status: 'applied',
                coachId: null,
            },
            coachBotIds,
        })
        assert.equal(coachBotRejected.shouldEnqueue, false)

        const friendOnlyFollowRejected = evaluateDisplayNameSyncTrigger({
            prev: null,
            next: {
                source: 'student',
                name: 'LINEニックネーム',
                lineUserId: VALID_UID,
                status: 'friend_only',
                coachId: null,
            },
            coachBotIds,
        })
        assert.equal(friendOnlyFollowRejected.shouldEnqueue, false)
    }

    // 7. enqueueLineDisplayNameTask の重複上書き・完了後新規作成・競合23505・安全ガードテスト
    {
        const mock = createMockSupabase({
            coachBotIds: [COACH_BOT_UID],
            coaches: { 'coach-1': '山田 太郎', 'coach-2': '鈴木 一郎' },
        })

        // 初回登録（コーチ未定）
        const r1 = await enqueueLineDisplayNameTask(
            {
                studentId: 'stu-1',
                lineUserId: VALID_UID,
                targetName: '田中 花子',
                targetDisplayName: '【体験】田中 花子：未定',
                statusCategory: 'trial',
                triggerReason: 'name_confirmed',
            },
            { supabase: mock.client }
        )
        assert.equal(r1.success, true)
        assert.equal(r1.action, 'created')
        assert.equal(mock.tasks.length, 1)
        assert.equal(mock.tasks[0].target_display_name, '【体験】田中 花子：未定')

        // 同一人物に未処理タスクがある状態でコーチ確定 → 重複作成せず上書き
        const r2 = await enqueueLineDisplayNameTask(
            {
                studentId: 'stu-1',
                leadId: 'lead-1',
                lineUserId: VALID_UID,
                targetName: '田中 花子',
                targetDisplayName: '【体験】田中 花子：山田',
                statusCategory: 'trial',
                triggerReason: 'coach_changed',
            },
            { supabase: mock.client }
        )
        assert.equal(r2.success, true)
        assert.equal(r2.action, 'updated')
        assert.equal(mock.tasks.length, 1, '未処理タスクが重複作成されないこと')
        assert.equal(mock.tasks[0].target_display_name, '【体験】田中 花子：山田')
        assert.equal(mock.tasks[0].trigger_reason, 'coach_changed')
        assert.equal(mock.tasks[0].lead_id, 'lead-1')

        // 完了済みにしてから次のステータス変更が発生 → 履歴を残して新規未処理タスクを作成
        mock.tasks[0].status = 'completed'
        mock.tasks[0].processed_at = new Date().toISOString()

        const r3 = await syncLineDisplayNameForStudent(
            {
                studentId: 'stu-1',
                prev: {
                    name: '田中 花子',
                    lineUserId: VALID_UID,
                    status: 'trial_confirmed',
                    coachId: 'coach-1',
                },
                next: {
                    name: '田中 花子',
                    lineUserId: VALID_UID,
                    status: 'trial_done',
                    coachId: 'coach-2',
                },
            },
            { supabase: mock.client }
        )
        assert.equal(r3.success, true)
        assert.equal(r3.action, 'created')
        assert.equal(mock.tasks.length, 2)
        assert.equal(mock.tasks.filter((t) => t.status === 'pending').length, 1)
        assert.equal(mock.tasks[1].target_display_name, '【体験済】田中 花子：鈴木')
        assert.equal(mock.tasks[1].status_category, 'trial_done')

        // コーチ個別ボットIDは拒否されること
        const rejected = await enqueueLineDisplayNameTask(
            {
                studentId: 'stu-2',
                lineUserId: COACH_BOT_UID,
                targetName: '佐藤 健太',
                targetDisplayName: '【体験】佐藤 健太：未定',
                statusCategory: 'trial',
                triggerReason: 'name_confirmed',
            },
            { supabase: mock.client }
        )
        assert.equal(rejected.success, false)
        assert.equal(rejected.action, 'skipped')
        assert.equal(mock.tasks.length, 2)

        // 手動完了リード（completeLeadManuallyAction 相当）はスキップされること
        const manualLeadSkipped = await syncLineDisplayNameForLead(
            {
                leadId: 'lead-manual',
                prev: {
                    name: '佐藤 健太',
                    lineUserId: VALID_UID,
                    status: '新規',
                    coachId: null,
                },
                next: {
                    name: '佐藤 健太',
                    lineUserId: VALID_UID,
                    status: '手動完了',
                    coachId: 'admin-user-id',
                },
            },
            { supabase: mock.client }
        )
        assert.equal(manualLeadSkipped.action, 'skipped')
    }

    // 7.1. サービス層（syncLineDisplayNameForStudent / syncLineDisplayNameForLead / enqueueLineDisplayNameTask）の4区分プレフィックス保存テスト
    {
        const serviceMock = createMockSupabase({
            coaches: { 'coach-1': '山田 太郎' },
        })

        // 体験（担当なし）
        await syncLineDisplayNameForStudent(
            {
                studentId: 'stu-cat-trial',
                prev: null,
                next: {
                    name: '田中 花子',
                    lineUserId: 'U11111111111111111111111111111111',
                    status: 'applied',
                    coachId: null,
                },
            },
            { supabase: serviceMock.client }
        )
        assert.equal(
            serviceMock.tasks[0].target_display_name,
            '【体験】田中 花子：未定'
        )
        assert.equal(serviceMock.tasks[0].status_category, 'trial')

        // 体験済（担当あり）
        await syncLineDisplayNameForStudent(
            {
                studentId: 'stu-cat-trial-done',
                prev: null,
                next: {
                    name: '田中 花子',
                    lineUserId: 'U22222222222222222222222222222222',
                    status: 'trial_done',
                    coachId: 'coach-1',
                },
            },
            { supabase: serviceMock.client }
        )
        assert.equal(
            serviceMock.tasks[1].target_display_name,
            '【体験済】田中 花子：山田'
        )
        assert.equal(serviceMock.tasks[1].status_category, 'trial_done')

        // 会員（担当あり）
        await syncLineDisplayNameForStudent(
            {
                studentId: 'stu-cat-member',
                prev: null,
                next: {
                    name: '田中 花子',
                    lineUserId: 'U33333333333333333333333333333333',
                    status: 'active',
                    coachId: 'coach-1',
                },
            },
            { supabase: serviceMock.client }
        )
        assert.equal(
            serviceMock.tasks[2].target_display_name,
            '【会員】田中 花子：山田'
        )
        assert.equal(serviceMock.tasks[2].status_category, 'member')

        // 退会（担当あり）
        await syncLineDisplayNameForStudent(
            {
                studentId: 'stu-cat-withdrawn',
                prev: null,
                next: {
                    name: '田中 花子',
                    lineUserId: 'U44444444444444444444444444444444',
                    status: 'withdrawn',
                    coachId: 'coach-1',
                },
            },
            { supabase: serviceMock.client }
        )
        assert.equal(
            serviceMock.tasks[3].target_display_name,
            '【退会】田中 花子：山田'
        )
        assert.equal(serviceMock.tasks[3].status_category, 'withdrawn')

        // リード連携（新規・担当なし）
        await syncLineDisplayNameForLead(
            {
                leadId: 'lead-cat-trial',
                prev: null,
                next: {
                    name: '佐藤 健太',
                    lineUserId: 'U55555555555555555555555555555555',
                    status: '新規',
                    coachId: null,
                },
            },
            { supabase: serviceMock.client }
        )
        assert.equal(
            serviceMock.tasks[4].target_display_name,
            '【体験】佐藤 健太：未定'
        )
        assert.equal(serviceMock.tasks[4].status_category, 'trial')

        // enqueueLineDisplayNameTask 直接呼び出し時のプレフィックス補完と冪等性
        const uidNormalize = 'U66666666666666666666666666666666'
        await enqueueLineDisplayNameTask(
            {
                studentId: 'stu-normalize',
                lineUserId: uidNormalize,
                targetName: '田中 花子',
                targetDisplayName: '田中 花子：山田',
                statusCategory: 'member',
                triggerReason: 'manual',
            },
            { supabase: serviceMock.client }
        )
        assert.equal(
            serviceMock.tasks[5].target_display_name,
            '【会員】田中 花子：山田'
        )

        // 既にプレフィックス付きでも二重付与されないこと（未処理タスク上書き更新時）
        await enqueueLineDisplayNameTask(
            {
                studentId: 'stu-normalize',
                lineUserId: uidNormalize,
                targetName: '田中 花子',
                targetDisplayName: '【会員】田中 花子：山田',
                statusCategory: 'member',
                triggerReason: 'manual',
            },
            { supabase: serviceMock.client }
        )
        assert.equal(serviceMock.tasks.length, 6)
        assert.equal(
            serviceMock.tasks[5].target_display_name,
            '【会員】田中 花子：山田'
        )
    }

    // 7.5. 並行挿入競合（23505）時に既存 pending を上書き更新するリカバリテスト
    {
        const raceMock = createMockSupabase({ simulateInsertRace: true })
        const res = await enqueueLineDisplayNameTask(
            {
                studentId: 'stu-race',
                lineUserId: VALID_UID,
                targetName: '競合 テスト',
                targetDisplayName: '【体験】競合 テスト：田中',
                statusCategory: 'trial',
                triggerReason: 'coach_changed',
            },
            { supabase: raceMock.client }
        )
        assert.equal(res.success, true)
        assert.equal(res.action, 'updated')
        assert.equal(raceMock.tasks.length, 1)
        assert.equal(raceMock.tasks[0].target_display_name, '【体験】競合 テスト：田中')
    }

    // 7.6. テーブル未マイグレーション（42P01）時も例外を投げず安全にスキップすること
    {
        const missingMock = createMockSupabase({ simulateMissingTable: true })
        const res = await syncLineDisplayNameForStudent(
            {
                studentId: 'stu-missing',
                prev: null,
                next: {
                    name: 'テスト 太郎',
                    lineUserId: VALID_UID,
                    status: 'applied',
                    coachId: null,
                },
            },
            { supabase: missingMock.client }
        )
        assert.equal(res.success, false)
        assert.equal(res.action, 'skipped')
    }

    // 8. マイグレーション・管理画面・ナビゲーション・非発火箇所の構造検証
    {
        const repoRoot = path.resolve(__dirname, '../..')

        const migrationPath = path.join(
            repoRoot,
            'supabase/migrations/20261207000000_create_line_display_name_tasks.sql'
        )
        assert.ok(fs.existsSync(migrationPath), 'マイグレーションSQLファイルが存在すること')
        const migrationSql = fs.readFileSync(migrationPath, 'utf-8')
        assert.ok(
            migrationSql.includes('idx_line_display_name_tasks_pending_line_user') &&
                migrationSql.includes("WHERE status = 'pending'"),
            '未処理タスク重複防止の部分ユニークインデックスが定義されていること'
        )

        const pagePath = path.join(
            repoRoot,
            'src/app/(dashboard)/admin/line-display-names/page.tsx'
        )
        assert.ok(fs.existsSync(pagePath), '管理画面ページ /admin/line-display-names が存在すること')
        const pageSrc = fs.readFileSync(pagePath, 'utf-8')
        assert.ok(
            pageSrc.includes("getLineDisplayNameTasksAction({ status: 'pending' })"),
            '管理画面が既定で未処理(pending)のみを読み込むこと'
        )

        const clientPath = path.join(
            repoRoot,
            'src/components/admin/LineDisplayNameTasksClient.tsx'
        )
        assert.ok(fs.existsSync(clientPath), '管理画面クライアントコンポーネントが存在すること')
        const clientSrc = fs.readFileSync(clientPath, 'utf-8')
        assert.ok(
            clientSrc.includes("useState<DisplayNameFilterStatus>('pending')"),
            '完了分が既定で非表示（初期フィルター pending）であること'
        )
        assert.ok(clientSrc.includes('完了にする'), '「完了にする」操作が含まれていること')

        const navSrc = fs.readFileSync(path.join(repoRoot, 'src/config/navigation.ts'), 'utf-8')
        assert.ok(
            navSrc.includes("href: '/admin/line-display-names'"),
            'ナビゲーションに /admin/line-display-names リンクが追加されていること'
        )

        const stepRemindersSrc = fs.readFileSync(
            path.join(repoRoot, 'src/lib/line-step-reminders.ts'),
            'utf-8'
        )
        assert.ok(
            !stepRemindersSrc.includes('syncLineDisplayName'),
            '友だち追加(friend_only)処理では表示名タスクを発火しないこと'
        )

        const leadsSrc = fs.readFileSync(path.join(repoRoot, 'src/actions/leads.ts'), 'utf-8')
        const manualCompleteMatch = leadsSrc.match(
            /export async function completeLeadManuallyAction[\s\S]*?export async function createLeadManuallyAction/
        )
        assert.ok(manualCompleteMatch, 'completeLeadManuallyAction が存在すること')
        assert.ok(
            !manualCompleteMatch[0].includes('syncLineDisplayName'),
            'completeLeadManuallyAction で管理者IDがコーチ苗字としてキュー登録されないこと'
        )
    }

    console.log('✅ All line-display-name unit tests passed!')
}

runTests().catch((err) => {
    console.error(err)
    process.exit(1)
})
