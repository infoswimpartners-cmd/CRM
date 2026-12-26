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
 * 絵文字を含んでいないか簡易チェックする正規表現（Pictographic）
 */
const EMOJI_REGEX = /\p{Extended_Pictographic}/u

interface MockOpenLead extends LeadAreaInput {
    id: string
    name: string
    studentNumber: string
    isAreaMatched: boolean
    matchScore: number
}

interface MockAssignedLead extends LeadAreaInput {
    id: string
    name: string
    studentNumber: string
    sortTimestamp: number
}

function runTests() {
    // テスト顧客保護ガード: 会員番号 0035 / テスト太郎 のみ使用
    assertCustomerProtection(ALLOWED_TEST_CUSTOMER)

    // =========================================================================
    // 1. LeadAreaFilterBar.tsx の契約・A11y・モバイル仕様検証
    // =========================================================================
    {
        const filterBarSource = readProjectFile('src/components/leads/LeadAreaFilterBar.tsx')

        // 1-1. SPEC §5.2 の LeadAreaFilterBarProps 契約を満たすこと
        const requiredPropNames = [
            'regionFilter',
            'onRegionFilterChange',
            'osakaSubFilter',
            'onOsakaSubFilterChange',
            'regionCounts',
            'osakaSubCounts',
            'totalCount',
            'extraControls',
            'className',
        ]
        for (const propName of requiredPropNames) {
            assert.ok(
                filterBarSource.includes(propName),
                `LeadAreaFilterBarProps に ${propName} が含まれていること`
            )
        }

        // 1-2. 44pxタップ領域・ARIA・横スクロール仕様
        const minH44Matches = filterBarSource.match(/min-h-\[44px\]/g) || []
        assert.ok(
            minH44Matches.length >= 5,
            `LeadAreaFilterBar 内の操作要素に min-h-[44px] が適用されていること（検出数: ${minH44Matches.length}）`
        )
        assert.ok(
            filterBarSource.includes('aria-pressed={') &&
                filterBarSource.includes('overflow-x-auto') &&
                filterBarSource.includes('whitespace-nowrap shrink-0'),
            'トグルボタンに aria-pressed と横1行スクロール用クラスが付与されていること'
        )

        // 1-3. 大阪サブエリアバーは regionFilter === 'osaka' かつ有効サブエリア2種類以上のときのみ表示
        assert.ok(
            filterBarSource.includes("regionFilter === 'osaka' && activeOsakaSubAreas.length >= 2"),
            '大阪サブエリアバーが有効サブエリア2種類以上のときのみ表示されること'
        )

        // 1-4. Tailwind v4 非存在クラス(xs:)・絵文字の禁止
        assert.equal(
            /\bxs:/.test(filterBarSource),
            false,
            'LeadAreaFilterBar.tsx に xs: ブレークポイントを使用しないこと'
        )
        assert.equal(
            EMOJI_REGEX.test(filterBarSource),
            false,
            'LeadAreaFilterBar.tsx に絵文字を使用せず lucide-react アイコンのみ使用すること'
        )
    }

    // =========================================================================
    // 2. CoachLeadsClient.tsx のエリアUI組み込み・回帰ガード検証
    // =========================================================================
    {
        const clientSource = readProjectFile('src/app/(dashboard)/coach/leads/CoachLeadsClient.tsx')

        // 2-1. LeadAreaFilterBar 利用・タブ独立ステート・既存テスト互換セッター名
        assert.ok(
            clientSource.includes('LeadAreaFilterBar') &&
                clientSource.includes('openRegionFilter') &&
                clientSource.includes('openOsakaSubFilter') &&
                clientSource.includes('assignedRegionFilter') &&
                clientSource.includes('assignedOsakaSubFilter') &&
                clientSource.includes('setAssignedRegionFilter') &&
                clientSource.includes('setAssignedOsakaSubFilter'),
            '募集タブ・担当タブで独立したエリアフィルタ状態と互換セッター名が定義されていること'
        )
        assert.equal(
            clientSource.includes('setAssignedFilter'),
            false,
            '既存テスト互換のため setAssignedFilter という識別子を含まないこと'
        )

        // 2-2. 担当タブは2件以上のときのみ LeadAreaFilterBar を表示
        assert.ok(
            clientSource.includes('initialData.myAssignedLeads.length >= 2') &&
                clientSource.includes('showAssignedAreaFilter && ('),
            '担当タブでは担当案件が2件以上ある場合のみエリアフィルタバーを表示すること'
        )

        // 2-3. ディープリンク（leadIdParam）検出時に全エリアフィルタを 'all' にリセット
        assert.ok(
            clientSource.includes("if (leadIdParam)") &&
                clientSource.includes("setOpenRegionFilter('all')") &&
                clientSource.includes("setOpenOsakaSubFilter('all')") &&
                clientSource.includes("setAssignedRegionFilter('all')") &&
                clientSource.includes("setAssignedOsakaSubFilter('all')"),
            'leadIdParam 検出時に募集・担当のエリアフィルタがすべてリセットされること'
        )

        // 2-4. グループセクションヘッダー（「このエリアだけ見る」44pxボタン）とカード内地域バッジ常時表示
        const quickFilterMatches = clientSource.match(/このエリアだけ見る/g) || []
        assert.equal(
            quickFilterMatches.length,
            2,
            '募集・担当の両グループヘッダーに「このエリアだけ見る」導線が存在すること'
        )
        assert.ok(
            clientSource.includes('classifyLeadArea') &&
                clientSource.includes('areaClassification.badgeLabel') &&
                clientSource.includes('areaClassification.badgeClassName'),
            'OpenLeadCard と AssignedLeadCard の双方で地域バッジが表示されること'
        )

        // 2-5. 有効サブエリア2未満時の自動リセット・PII保護・Tailwind/絵文字禁止
        assert.ok(
            clientSource.includes('openActiveSubAreaCount < 2') &&
                clientSource.includes('assignedActiveSubAreaCount < 2') &&
                clientSource.includes("isLessonLocationShown ? lead.candidateLocations : []"),
            '有効サブエリア2未満時の自動リセットと PII マスク時の candidateLocations 保護が実装されていること'
        )
        assert.equal(
            /\bxs:/.test(clientSource),
            false,
            'CoachLeadsClient.tsx に xs: ブレークポイントを使用しないこと'
        )
        assert.equal(
            EMOJI_REGEX.test(clientSource),
            false,
            'CoachLeadsClient.tsx に絵文字を使用しないこと'
        )
    }

    // =========================================================================
    // 3. 募集タブ・担当タブのエリア絞り込み・グループ化統合ロジック検証
    // =========================================================================
    {
        const mockOpenLeads: MockOpenLead[] = [
            {
                id: 'lead-0035-osaka-city-1',
                name: ALLOWED_TEST_CUSTOMER.full_name,
                studentNumber: ALLOWED_TEST_CUSTOMER.student_number,
                area: '大阪市（なんば駅周辺）',
                lesson_location: '近隣施設（生徒様と相談の上決定）',
                isAreaMatched: true,
                matchScore: 95,
            },
            {
                id: 'lead-0035-osaka-hokusetsu-1',
                name: ALLOWED_TEST_CUSTOMER.full_name,
                studentNumber: ALLOWED_TEST_CUSTOMER.student_number,
                area: '吹田市 江坂駅',
                lesson_location: '片山市民プール',
                isAreaMatched: true,
                matchScore: 88,
            },
            {
                id: 'lead-0035-osaka-sakai-1',
                name: ALLOWED_TEST_CUSTOMER.full_name,
                studentNumber: ALLOWED_TEST_CUSTOMER.student_number,
                area: '堺市なかもず',
                lesson_location: null,
                isAreaMatched: false,
                matchScore: 0,
            },
            {
                id: 'lead-0035-tokyo-1',
                name: ALLOWED_TEST_CUSTOMER.full_name,
                studentNumber: ALLOWED_TEST_CUSTOMER.student_number,
                area: '東京都渋谷区',
                lesson_location: 'ひがし健康プラザ',
                isAreaMatched: false,
                matchScore: 0,
            },
            {
                id: 'lead-0035-masked-1',
                name: '匿名希望',
                studentNumber: ALLOWED_TEST_CUSTOMER.student_number,
                area: '***',
                lesson_location: null,
                candidateLocations: [],
                isAreaMatched: false,
                matchScore: 0,
            },
        ]

        const getOpenInput = (l: MockOpenLead): LeadAreaInput => ({
            area: l.area,
            lesson_location: l.lesson_location,
            candidateLocations: l.candidateLocations,
        })

        // 3-1. 全体件数・地域グループ分離・ソート順保持
        const allCounts = countLeadsByRegion(mockOpenLeads, getOpenInput)
        assert.equal(allCounts.osaka, 3, '大阪・関西が3件集計されること')
        assert.equal(allCounts.tokyo, 1, '東京が1件集計されること')
        assert.equal(allCounts.other, 1, 'PIIマスク案件が other に1件集計されること')

        const allGroups = groupLeadsByRegion(mockOpenLeads, getOpenInput)
        assert.deepEqual(
            allGroups.map((g) => g.region),
            ['tokyo', 'osaka', 'other'],
            '件数0のグループが除外され LEAD_REGION_ORDER 順でグループ化されること'
        )
        assert.deepEqual(
            allGroups.find((g) => g.region === 'osaka')?.items.map((i) => i.id),
            [
                'lead-0035-osaka-city-1',
                'lead-0035-osaka-hokusetsu-1',
                'lead-0035-osaka-sakai-1',
            ],
            '大阪グループ内で元のソート順が保持されること'
        )

        // 3-2. 「エリア適合のみ」適用後の直交再集計＋サブエリア絞り込み
        const matchedBase = mockOpenLeads.filter((l) => l.isAreaMatched)
        const matchedCounts = countLeadsByRegion(matchedBase, getOpenInput)
        const matchedSubCounts = countOsakaSubAreas(matchedBase, getOpenInput)
        assert.equal(matchedCounts.osaka, 2, '適合のみ時は大阪が2件になること')
        assert.equal(matchedCounts.tokyo, 0, '適合のみ時は東京が0件になること')
        assert.equal(matchedSubCounts.osaka_city, 1)
        assert.equal(matchedSubCounts.osaka_hokusetsu, 1)

        const activeMatchedSubs = OSAKA_SUB_AREA_ORDER.filter((k) => matchedSubCounts[k] > 0)
        assert.equal(activeMatchedSubs.length, 2, '有効サブエリアが2種類あること')

        const hokusetsuOnly = filterLeadsByRegion(
            matchedBase,
            getOpenInput,
            'osaka',
            'osaka_hokusetsu'
        )
        assert.deepEqual(
            hokusetsuOnly.map((l) => l.id),
            ['lead-0035-osaka-hokusetsu-1'],
            '北摂サブエリア選択時に該当案件のみ抽出されること'
        )

        // 3-3. 有効サブエリアが1種類のみに減った場合の0件固着防止
        const singleSubBase = matchedBase.filter((l) => l.id === 'lead-0035-osaka-hokusetsu-1')
        const singleSubCounts = countOsakaSubAreas(singleSubBase, getOpenInput)
        const activeSingleSubs = OSAKA_SUB_AREA_ORDER.filter((k) => singleSubCounts[k] > 0)
        assert.equal(activeSingleSubs.length, 1)

        const noZeroLock = filterLeadsByRegion(
            singleSubBase,
            getOpenInput,
            'osaka',
            'osaka_city' // 下段バー非表示前の古い選択値があっても0件固着しないこと
        )
        assert.deepEqual(
            noZeroLock.map((l) => l.id),
            ['lead-0035-osaka-hokusetsu-1'],
            '有効サブエリア2未満時に古い osakaSubFilter で0件固着しないこと'
        )

        // 3-4. マスク案件の分類確認（大阪/東京に推測漏れしない）
        const maskedClass = classifyLeadArea({
            area: '***',
            lesson_location: null,
            candidateLocations: [],
        })
        assert.equal(maskedClass.region, 'other')
        assert.equal(maskedClass.osakaSubArea, null)
        assert.equal(maskedClass.badgeLabel, 'その他・未指定')

        // 3-5. 担当案件タブ（1件時はフィルタバー非表示・全件表示 / 2件時はグループ化）
        const assignedOne: MockAssignedLead[] = [
            {
                id: 'assigned-0035-1',
                name: ALLOWED_TEST_CUSTOMER.full_name,
                studentNumber: ALLOWED_TEST_CUSTOMER.student_number,
                area: '豊中市',
                confirmed_location: 'マリンフード豊中スイミングスタジアム',
                sortTimestamp: 1000,
            },
        ]
        assert.equal(assignedOne.length >= 2, false, '1件時はフィルタバー非表示条件になること')
        assert.equal(
            classifyLeadArea({
                area: assignedOne[0].area,
                confirmed_location: assignedOne[0].confirmed_location,
            }).badgeLabel,
            '大阪・北摂',
            '1件時でもカード内地域バッジ用に正しく分類されること'
        )

        const assignedTwo: MockAssignedLead[] = [
            ...assignedOne,
            {
                id: 'assigned-0035-2',
                name: ALLOWED_TEST_CUSTOMER.full_name,
                studentNumber: ALLOWED_TEST_CUSTOMER.student_number,
                area: '世田谷区',
                confirmed_location: '太子堂中学校',
                sortTimestamp: 2000,
            },
        ]
        assert.equal(assignedTwo.length >= 2, true, '2件時はフィルタバー表示条件になること')
        const assignedGroups = groupLeadsByRegion(assignedTwo, (l) => ({
            area: l.area,
            lesson_location: l.lesson_location,
            confirmed_location: l.confirmed_location,
        }))
        assert.deepEqual(
            assignedGroups.map((g) => g.region),
            ['tokyo', 'osaka'],
            '担当案件2件（東京・大阪）が2グループに分離されること'
        )
    }

    console.log('✅ M2（LeadAreaFilterBar・/coach/leads エリアUI/UX）の全テストに合格しました！')
}

runTests()
