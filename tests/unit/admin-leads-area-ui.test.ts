import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
    OSAKA_SUB_AREA_ORDER,
    classifyLeadArea,
    countLeadsByRegion,
    countOsakaSubAreas,
    filterLeadsByRegion,
    groupLeadsByRegion,
    type LeadAreaInput,
} from '../../src/lib/lead-area-grouping'
import type { AdminLeadRecord } from '../../src/components/admin/leads/AdminLeadsDesktopTable'
import { ALLOWED_TEST_CUSTOMER, assertCustomerProtection } from '../e2e/helpers/mock-factory'

/**
 * プロジェクトルート基準でファイルを読み込むヘルパー
 */
function readProjectFile(relativePath: string): string {
    const fullPath = path.resolve(__dirname, '../..', relativePath)
    assert.ok(fs.existsSync(fullPath), `対象ファイルが存在すること: ${relativePath}`)
    return fs.readFileSync(fullPath, 'utf-8')
}

/**
 * 絵文字（Extended Pictographic）を検出する正規表現
 */
const EMOJI_REGEX = /\p{Extended_Pictographic}/u

/**
 * 管理者ページの検索ロジックと等価な正規化・キーワード一致関数
 */
function normalizeSearchText(raw: string | null | undefined): string {
    if (!raw) return ''
    return raw.normalize('NFKC').toLowerCase().trim()
}

function filterAdminLeadsByStatusAndSearch(
    leads: readonly AdminLeadRecord[],
    statusFilter: 'unassigned' | 'assigned' | 'all',
    searchQuery: string
): AdminLeadRecord[] {
    const statusFiltered = leads.filter((lead) => {
        if (statusFilter === 'unassigned') return !lead.assigned_coach_id
        if (statusFilter === 'assigned') return !!lead.assigned_coach_id
        return true
    })

    const normalizedQuery = normalizeSearchText(searchQuery)
    if (!normalizedQuery) return statusFiltered
    const compactQuery = normalizedQuery.replace(/[\s\-()（）]/g, '')

    return statusFiltered.filter((lead) => {
        const targets = [
            lead.name,
            lead.full_name_kana,
            lead.area,
            lead.lesson_location,
            lead.confirmed_location,
            lead.phone,
        ]
        return targets.some((val) => {
            const normVal = normalizeSearchText(val)
            if (!normVal) return false
            if (normVal.includes(normalizedQuery)) return true
            if (compactQuery) {
                return normVal.replace(/[\s\-()（）]/g, '').includes(compactQuery)
            }
            return false
        })
    })
}

function createMockLead(overrides: Partial<AdminLeadRecord> & { id: string }): AdminLeadRecord {
    return {
        name: ALLOWED_TEST_CUSTOMER.full_name,
        full_name_kana: ALLOWED_TEST_CUSTOMER.full_name_kana,
        gender: '男',
        birth_date: '2015-05-01',
        email: 'test-0035@example.com',
        phone: '090-0035-0000',
        area: '大阪市（なんば駅周辺）',
        datetime1: '5月10日(日) 10:00〜11:00',
        datetime2: null,
        datetime3: null,
        available_times: '土日午前',
        frequency: '月2回',
        skill_level: 'クロール25m',
        notes: null,
        status: '新規',
        lesson_location: null,
        assigned_coach_id: null,
        assigned_at: null,
        confirmed_datetime: null,
        confirmed_location: null,
        created_at: '2026-04-01T00:00:00.000Z',
        ...overrides,
    }
}

function runTests() {
    // テスト顧客保護ガード: 会員番号 0035 / テスト太郎 のみ使用
    assertCustomerProtection(ALLOWED_TEST_CUSTOMER)

    // =========================================================================
    // 1. admin/leads/page.tsx のレイアウト・タブ・検索・ディープリンク契約検証
    // =========================================================================
    {
        const pageSource = readProjectFile('src/app/(dashboard)/admin/leads/page.tsx')

        // 1-1. ルートコンテナ・戻るボタン44px・見出しレスポンシブクラス
        assert.ok(
            pageSource.includes('className="space-y-6 min-w-0"'),
            'ルートコンテナに min-w-0 が設定されていること'
        )
        assert.ok(
            pageSource.includes('h-11 w-11 min-h-[44px] min-w-[44px] shrink-0'),
            '戻るボタンに 44px 以上・shrink-0 が設定されていること'
        )
        assert.ok(
            pageSource.includes('text-2xl sm:text-3xl font-bold'),
            'ページ見出しが text-2xl sm:text-3xl font-bold に調整されていること'
        )

        // 1-2. 上部5タブ TabsList / TabsTrigger のモバイル横スクロール対応
        assert.ok(
            pageSource.includes(
                'flex w-full max-w-[950px] h-auto justify-start overflow-x-auto no-scrollbar mb-6 bg-gray-100/80 p-1 rounded-lg gap-1'
            ),
            'TabsList にスマホ幅横スクロール対応のクラスが付与されていること'
        )
        const triggerClassMatches =
            pageSource.match(
                /shrink-0 whitespace-nowrap min-h-\[44px\] sm:min-h-\[36px\] px-3/g
            ) || []
        assert.equal(
            triggerClassMatches.length,
            5,
            '5つの TabsTrigger すべてに shrink-0 whitespace-nowrap min-h-[44px] sm:min-h-[36px] px-3 が設定されていること'
        )

        // 1-3. 既存5タブの維持
        for (const tabVal of ['leads', 'webhooks', 'template', 'settings', 'line']) {
            assert.ok(
                pageSource.includes(`value="${tabVal}"`),
                `既存タブ value="${tabVal}" が維持されていること`
            )
        }

        // 1-4. statusFilter 件数バッジ・キーワード検索・LeadAreaFilterBar・自動リセット
        assert.ok(
            pageSource.includes('statusCounts.unassigned') &&
                pageSource.includes('statusCounts.assigned') &&
                pageSource.includes('statusCounts.all'),
            'statusFilter の3ボタンに件数バッジが表示されていること'
        )
        assert.ok(
            pageSource.includes('searchQuery') &&
                pageSource.includes('検索キーワードをクリア') &&
                pageSource.includes('LeadAreaFilterBar') &&
                pageSource.includes('totalCount={statusAndSearchLeads.length}'),
            'キーワード検索と statusFilter+検索後配列を基準とした LeadAreaFilterBar が組み込まれていること'
        )
        assert.ok(
            pageSource.includes('activeOsakaSubAreaCount < 2') &&
                pageSource.includes("setOsakaSubFilter('all')"),
            '大阪の有効サブエリア数が2未満のときの自動リセットが組み込まれていること'
        )

        // 1-5. ディープリンク互換性（?id=, ?search=, ?adjust_lead=, ?proposal_lead=）
        assert.ok(
            pageSource.includes("searchParams.get('id')") &&
                pageSource.includes("searchParams.get('search')") &&
                pageSource.includes("searchParams.get('adjust_lead')") &&
                pageSource.includes("searchParams.get('proposal_lead')") &&
                pageSource.includes("setRegionFilter('all')") &&
                pageSource.includes("setOsakaSubFilter('all')") &&
                pageSource.includes('setSearchQuery(searchParam)') &&
                pageSource.includes("setStatusFilter('all')") &&
                pageSource.includes('setHighlightedLeadId(idParam)'),
            'ディープリンク4種（id / search / adjust_lead / proposal_lead）の絞り込みリセットと表示同期が実装されていること'
        )
        assert.ok(
            pageSource.includes('<Suspense') &&
                pageSource.includes('<AdminLeadsDesktopTable') &&
                pageSource.includes('<AdminLeadsMobileCard'),
            'Suspense 境界とデスクトップ・モバイル切り出しコンポーネントが組み込まれていること'
        )

        // 1-6. Tailwind v4 非存在の xs: 禁止
        assert.equal(
            /\bxs:/.test(pageSource),
            false,
            'admin/leads/page.tsx に xs: ブレークポイントを使用しないこと'
        )
    }

    // =========================================================================
    // 2. AdminLeadsDesktopTable.tsx & AdminLeadsMobileCard.tsx の契約・品質検証
    // =========================================================================
    {
        const desktopSource = readProjectFile(
            'src/components/admin/leads/AdminLeadsDesktopTable.tsx'
        )
        const mobileSource = readProjectFile(
            'src/components/admin/leads/AdminLeadsMobileCard.tsx'
        )

        // 2-1. レスポンシブ表示切り替えクラス
        assert.ok(
            desktopSource.includes('hidden md:block'),
            'AdminLeadsDesktopTable に hidden md:block が設定されていること'
        )
        assert.ok(
            mobileSource.includes('md:hidden'),
            'AdminLeadsMobileCard に md:hidden が設定されていること'
        )

        // 2-2. モバイルカード360px幅安全ガード・タップ領域
        const mobileMinH44Matches = mobileSource.match(/min-h-\[44px\]/g) || []
        assert.ok(
            mobileMinH44Matches.length >= 10,
            `AdminLeadsMobileCard 内の操作要素に min-h-[44px] が十分適用されていること（検出数: ${mobileMinH44Matches.length}）`
        )
        assert.ok(
            mobileSource.includes('min-w-0') &&
                mobileSource.includes('break-words') &&
                mobileSource.includes('overflow-hidden'),
            'AdminLeadsMobileCard に横はみ出し防止クラス（min-w-0, break-words, overflow-hidden）が含まれること'
        )

        // 2-3. 地域グループ見出し・地域バッジ・全アクション維持（両コンポーネント共通）
        const requiredSharedTokens = [
            'classifyLeadArea',
            'areaClassification.badgeLabel',
            'areaClassification.badgeClassName',
            'groupLeadsByRegion',
            "regionFilter === 'all' && regionGroups.length >= 2",
            'このエリアのみ表示',
            'min-h-[44px]',
            '90分希望として承認',
            '承認して案内',
            'コーチへ再案内',
            '手動完了',
            '決済URLコピー',
            '決済URL',
            '再アサイン',
            'アサインする',
            '解除',
            '提案確認(',
            '要介入・提案',
            '回答待ち(',
            '日程提案管理',
            '紹介',
            '車移動OK',
            '場所相談可',
            '日程未定',
        ]
        for (const [label, src] of [
            ['AdminLeadsDesktopTable', desktopSource],
            ['AdminLeadsMobileCard', mobileSource],
        ] as const) {
            for (const token of requiredSharedTokens) {
                assert.ok(src.includes(token), `${label} に "${token}" が含まれていること`)
            }
            assert.equal(
                /\bxs:/.test(src),
                false,
                `${label} に xs: ブレークポイントを使用しないこと`
            )
            assert.equal(
                EMOJI_REGEX.test(src),
                false,
                `${label} に絵文字を使用せず lucide-react アイコンのみ使用すること`
            )
        }
    }

    // =========================================================================
    // 3. 検索・ステータス・エリア絞り込み・グループ化・ディープリンク統合ロジック検証
    // =========================================================================
    {
        const mockLeads: AdminLeadRecord[] = [
            createMockLead({
                id: 'lead-0035-osaka-city',
                area: '大阪市（なんば駅周辺）',
                lesson_location: '大阪市立北スポーツセンター',
                phone: '090-0035-0001',
                assigned_coach_id: null,
            }),
            createMockLead({
                id: 'lead-0035-osaka-hokusetsu',
                area: '豊中市 千里中央',
                lesson_location: 'マリンフード豊中スイミングスタジアム',
                phone: '090-0035-0002',
                assigned_coach_id: null,
            }),
            createMockLead({
                id: 'lead-0035-osaka-sakai',
                area: '堺市なかもず',
                lesson_location: '近隣施設（生徒様と相談の上決定）',
                phone: '090-0035-0003',
                assigned_coach_id: 'coach-1',
                confirmed_location: '堺市内プール',
                status: '体験確定',
            }),
            createMockLead({
                id: 'lead-0035-tokyo',
                area: '東京都世田谷区',
                lesson_location: '太子堂中学校',
                phone: '090-0035-0004',
                assigned_coach_id: null,
            }),
            createMockLead({
                id: 'lead-0035-kanagawa',
                area: '横浜市青葉区',
                lesson_location: '横浜国際プール',
                phone: '090-0035-0005',
                assigned_coach_id: 'coach-2',
                confirmed_location: '横浜国際プール',
                status: '体験確定',
            }),
        ]

        const getInput = (lead: AdminLeadRecord): LeadAreaInput => ({
            area: lead.area,
            lesson_location: lead.lesson_location,
            confirmed_location: lead.confirmed_location,
        })

        // 3-1. 未アサイン時の地域別件数と2地域以上でのグループ分離
        const unassignedLeads = filterAdminLeadsByStatusAndSearch(mockLeads, 'unassigned', '')
        assert.equal(unassignedLeads.length, 3, '未アサインが3件であること')

        const unassignedRegionCounts = countLeadsByRegion(unassignedLeads, getInput)
        assert.equal(unassignedRegionCounts.osaka, 2, '未アサインで大阪・関西が2件であること')
        assert.equal(unassignedRegionCounts.tokyo, 1, '未アサインで東京が1件であること')
        assert.equal(unassignedRegionCounts.kanagawa, 0, '未アサインで神奈川が0件であること')

        const unassignedGroups = groupLeadsByRegion(unassignedLeads, getInput)
        assert.deepEqual(
            unassignedGroups.map((g) => g.region),
            ['tokyo', 'osaka'],
            '未アサイン一覧が東京・大阪の2グループに分離されること'
        )

        // 3-2. キーワード検索（全角半角・電話番号ハイフン無し・予定プール・エリア）後の基準件数算出
        const byLocation = filterAdminLeadsByStatusAndSearch(mockLeads, 'all', 'マリンフード')
        assert.deepEqual(
            byLocation.map((l) => l.id),
            ['lead-0035-osaka-hokusetsu'],
            '予定プール名で絞り込めること'
        )
        const byPhoneCompact = filterAdminLeadsByStatusAndSearch(mockLeads, 'all', '09000350005')
        assert.deepEqual(
            byPhoneCompact.map((l) => l.id),
            ['lead-0035-kanagawa'],
            'ハイフンなし電話番号でも検索ヒットすること'
        )
        const byKanaFullWidth = filterAdminLeadsByStatusAndSearch(mockLeads, 'all', 'ﾃｽﾄﾀﾛｳ')
        assert.equal(
            byKanaFullWidth.length,
            5,
            'NFKC正規化により半角カナ検索でもフリガナに一致すること'
        )

        // 3-3. 大阪サブエリア集計と有効サブエリア2未満時の0件固着防止
        const osakaSubCounts = countOsakaSubAreas(unassignedLeads, getInput)
        assert.equal(osakaSubCounts.osaka_city, 1)
        assert.equal(osakaSubCounts.osaka_hokusetsu, 1)
        const activeSubCount = OSAKA_SUB_AREA_ORDER.filter((k) => osakaSubCounts[k] > 0).length
        assert.equal(activeSubCount, 2, '未アサイン大阪に2サブエリアが存在すること')

        const hokusetsuOnly = filterLeadsByRegion(
            unassignedLeads,
            getInput,
            'osaka',
            'osaka_hokusetsu'
        )
        assert.deepEqual(
            hokusetsuOnly.map((l) => l.id),
            ['lead-0035-osaka-hokusetsu'],
            '北摂サブエリア絞り込みで該当1件が返ること'
        )

        // キーワード「なんば」で大阪が1サブエリア（osaka_city）のみになった場合、古い osaka_hokusetsu が残っていても0件固着しない
        const afterSearchSingleSub = filterAdminLeadsByStatusAndSearch(
            mockLeads,
            'unassigned',
            'なんば'
        )
        const singleSubResult = filterLeadsByRegion(
            afterSearchSingleSub,
            getInput,
            'osaka',
            'osaka_hokusetsu'
        )
        assert.deepEqual(
            singleSubResult.map((l) => l.id),
            ['lead-0035-osaka-city'],
            '有効サブエリア2未満時は古いサブフィルタで0件固着しないこと'
        )

        // 3-4. ディープリンク ?id=（アサイン済みリード）時は statusFilter='all', regionFilter='all' で確実に表示対象に含まれる
        const deepLinkTarget = filterAdminLeadsByStatusAndSearch(mockLeads, 'all', '')
        const deepLinkVisible = filterLeadsByRegion(deepLinkTarget, getInput, 'all', 'all')
        assert.ok(
            deepLinkVisible.some((l) => l.id === 'lead-0035-osaka-sakai'),
            'アサイン済み大阪リードも statusFilter=all かつ regionFilter=all で確実に表示対象に含まれること'
        )

        // 3-5. 地域バッジラベル検証
        assert.equal(classifyLeadArea(getInput(mockLeads[0])).badgeLabel, '大阪・大阪市')
        assert.equal(classifyLeadArea(getInput(mockLeads[1])).badgeLabel, '大阪・北摂')
        assert.equal(classifyLeadArea(getInput(mockLeads[2])).badgeLabel, '大阪・堺・東大阪・府内他')
        assert.equal(classifyLeadArea(getInput(mockLeads[3])).badgeLabel, '東京')
        assert.equal(classifyLeadArea(getInput(mockLeads[4])).badgeLabel, '神奈川')
    }

    console.log('✅ M3（/admin/leads エリアUI/UX & モバイル対応）の全テストに合格しました！')
}

runTests()
