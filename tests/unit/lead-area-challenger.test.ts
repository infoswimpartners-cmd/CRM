import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
    LEAD_REGION_ORDER,
    OSAKA_SUB_AREA_ORDER,
    classifyLeadArea,
    countLeadsByRegion,
    countOsakaSubAreas,
    filterLeadsByRegion,
    groupLeadsByRegion,
    type LeadAreaInput,
    type OsakaSubAreaKey,
} from '../../src/lib/lead-area-grouping'
import { ALLOWED_TEST_CUSTOMER, assertCustomerProtection } from '../e2e/helpers/mock-factory'

/**
 * Gate 2 実証チャレンジャー回帰テスト（lead-area-challenger）
 *
 * - ORIGINAL_REQUEST.md / SPEC.md に照らし、曖昧地名・最長一致・PIIマスク・NFKC・
 *   集計不変条件・サブエリア自動無効化境界・UI/ディープリンク構造契約を検証する。
 * - テスト顧客データは会員番号 0035 / テスト太郎 のみを使用する。
 */

interface ChallengerLeadFixture extends LeadAreaInput {
    id: string
    studentName: string
    studentNumber: string
    seq: number
}

function makeLead(id: string, seq: number, input: LeadAreaInput): ChallengerLeadFixture {
    return {
        id,
        seq,
        studentName: ALLOWED_TEST_CUSTOMER.full_name,
        studentNumber: ALLOWED_TEST_CUSTOMER.student_number,
        ...input,
    }
}

function readProjectFile(relativePath: string): string {
    const fullPath = path.resolve(__dirname, '../..', relativePath)
    assert.ok(fs.existsSync(fullPath), `対象ファイルが存在すること: ${relativePath}`)
    return fs.readFileSync(fullPath, 'utf-8')
}

function runChallengerProbes() {
    // テスト顧客保護ガード: 会員番号 0035 / テスト太郎 のみ使用
    assertCustomerProtection(ALLOWED_TEST_CUSTOMER)

    const failures: string[] = []
    const check = (label: string, fn: () => void) => {
        try {
            fn()
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err)
            failures.push(`[${label}] ${message}`)
        }
    }

    // =========================================================================
    // 1. 曖昧地名・同音異字・最長一致順序の境界検証
    // =========================================================================
    check('1-1: 茨木市 vs 茨城県', () => {
        const ibarakiOsaka = classifyLeadArea({ area: '茨木市' })
        assert.equal(ibarakiOsaka.region, 'osaka')
        assert.equal(ibarakiOsaka.osakaSubArea, 'osaka_hokusetsu')

        const ibarakiPref = classifyLeadArea({ area: '茨城県' })
        assert.equal(ibarakiPref.region, 'other')
        assert.equal(ibarakiPref.osakaSubArea, null)
    })

    check('1-2: 東京実在の同名7語（日本橋・京橋・住吉・長原・港区・中央区・北区）', () => {
        const standaloneTokyo = ['日本橋', '京橋', '住吉', '長原', '港区', '中央区', '北区']
        for (const area of standaloneTokyo) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'tokyo', `関西シグナルなしの単独「${area}」は tokyo になること`)
        }

        const kansaiCases: Array<[string, OsakaSubAreaKey]> = [
            ['大阪メトロ日本橋', 'osaka_city'],
            ['大阪市中央区', 'osaka_city'],
            ['京阪京橋', 'osaka_city'],
            ['大阪市住吉区', 'osaka_city'],
            ['大阪メトロ長原', 'osaka_city'],
            ['大阪市港区', 'osaka_city'],
            ['大阪市北区', 'osaka_city'],
        ]
        for (const [area, expectedSub] of kansaiCases) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'osaka', `関西シグナル付き「${area}」は osaka になること`)
            assert.equal(
                res.osakaSubArea,
                expectedSub,
                `関西シグナル付き「${area}」のサブエリアが ${expectedSub} になること`
            )
        }
    })

    check('1-3: 非東京6語（東区・南区・西区・大正・福島・桜川）の単独非東京保証と大阪判定', () => {
        const standaloneNonTokyo = ['東区', '南区', '西区', '大正', '福島', '桜川']
        for (const area of standaloneNonTokyo) {
            const res = classifyLeadArea({ area })
            assert.notEqual(
                res.region,
                'tokyo',
                `単独「${area}」は絶対に tokyo に誤分類されないこと`
            )
            assert.equal(res.region, 'other', `文脈なし単独「${area}」は other になること`)
        }

        const osakaCases: Array<[string, OsakaSubAreaKey]> = [
            ['大阪市大正区', 'osaka_city'],
            ['大阪市福島区', 'osaka_city'],
            ['堺市南区', 'osaka_other'],
            ['大阪市西区', 'osaka_city'],
            ['大阪桜川', 'osaka_city'],
        ]
        for (const [area, expectedSub] of osakaCases) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'osaka', `「${area}」は osaka に分類されること`)
            assert.equal(res.osakaSubArea, expectedSub, `「${area}」のサブエリアが ${expectedSub} になること`)
        }
    })

    check('1-4: 淡路（淡路町 vs 淡路駅 vs 淡路島）', () => {
        assert.equal(classifyLeadArea({ area: '淡路町' }).region, 'tokyo')

        const awajiStation = classifyLeadArea({ area: '淡路駅' })
        assert.equal(awajiStation.region, 'osaka')
        assert.equal(awajiStation.osakaSubArea, 'osaka_city')

        const awajiIsland = classifyLeadArea({ area: '淡路島' })
        assert.equal(awajiIsland.region, 'osaka')
        assert.equal(awajiIsland.osakaSubArea, 'kansai_other')
    })

    check('1-5: 野田（野田市 vs 野田阪神・阪神野田・JR野田 vs 単独野田）', () => {
        assert.equal(classifyLeadArea({ area: '野田市' }).region, 'chiba')

        for (const area of ['野田阪神', '阪神野田', 'JR野田']) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'osaka', `${area} -> osaka`)
            assert.equal(res.osakaSubArea, 'osaka_city', `${area} -> osaka_city`)
        }

        assert.equal(classifyLeadArea({ area: '野田' }).region, 'other')
    })

    check('1-6: 和泉（和泉多摩川 vs 和泉市・和泉中央）', () => {
        assert.equal(classifyLeadArea({ area: '和泉多摩川' }).region, 'tokyo')

        for (const area of ['和泉市', '和泉中央']) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'osaka', `${area} -> osaka`)
            assert.equal(res.osakaSubArea, 'osaka_other', `${area} -> osaka_other`)
        }
    })

    check('1-7: 松原（世田谷区松原・東松原 vs 松原市・河内松原）', () => {
        assert.equal(classifyLeadArea({ area: '世田谷区松原' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '東松原' }).region, 'tokyo')

        for (const area of ['松原市', '河内松原']) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'osaka', `${area} -> osaka`)
            assert.equal(res.osakaSubArea, 'osaka_other', `${area} -> osaka_other`)
        }
    })

    check('1-8: 豊島（豊島区 vs 豊島温水プール・豊中市豊島）', () => {
        assert.equal(classifyLeadArea({ area: '豊島区' }).region, 'tokyo')

        for (const area of ['豊島温水プール', '豊中市豊島']) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'osaka', `${area} -> osaka`)
            assert.equal(res.osakaSubArea, 'osaka_hokusetsu', `${area} -> osaka_hokusetsu`)
        }
    })

    check('1-9: 鶴見（横浜市鶴見区 vs 大阪市鶴見区・鶴見緑地）', () => {
        assert.equal(classifyLeadArea({ area: '横浜市鶴見区' }).region, 'kanagawa')

        for (const area of ['大阪市鶴見区', '鶴見緑地']) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'osaka', `${area} -> osaka`)
            assert.equal(res.osakaSubArea, 'osaka_city', `${area} -> osaka_city`)
        }
    })

    check('1-10: 三田（三田 vs 兵庫県三田・三田市）', () => {
        assert.equal(classifyLeadArea({ area: '三田' }).region, 'tokyo')

        for (const area of ['兵庫県三田', '三田市']) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'osaka', `${area} -> osaka`)
            assert.equal(res.osakaSubArea, 'kansai_other', `${area} -> kansai_other`)
        }
    })

    check('1-11: 大阪サブエリアの最長一致順序（新大阪・東大阪・大阪狭山・大阪市 vs 汎用大阪）', () => {
        const expected: Array<[string, OsakaSubAreaKey]> = [
            ['新大阪', 'osaka_city'],
            ['東大阪', 'osaka_other'],
            ['大阪狭山', 'osaka_other'],
            ['大阪市', 'osaka_city'],
            ['大阪府', 'osaka_other'],
            ['大阪エリア', 'osaka_other'],
        ]
        for (const [area, sub] of expected) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'osaka', `${area} -> osaka`)
            assert.equal(res.osakaSubArea, sub, `${area} -> ${sub}`)
        }
    })

    check('1-12: 対象外政令指定都市の重複区名（札幌市中央区・福岡市中央区・仙台市青葉区・名古屋市北区）', () => {
        const outOfScopeCities = [
            '札幌市中央区',
            '福岡市中央区',
            '仙台市青葉区',
            '名古屋市北区',
            '名古屋市港区',
        ]
        const bad: string[] = []
        for (const area of outOfScopeCities) {
            const res = classifyLeadArea({ area })
            if (res.region !== 'other') {
                bad.push(`${area} => ${res.region}`)
            }
        }
        assert.deepEqual(
            bad,
            [],
            `対象外都市が東京・神奈川等に誤分類されず other になること（誤分類: ${bad.join(', ')}）`
        )
    })

    // =========================================================================
    // 2. PIIマスク・プレースホルダ・NFKC正規化・入力優先順位検証
    // =========================================================================
    check('2-1: PIIマスク・プレースホルダ・空文字入力が other になること', () => {
        const edgeInputs: Array<string | null | undefined> = [
            '***',
            null,
            undefined,
            '',
            '   ',
            '近隣施設（生徒様と相談の上決定）',
        ]
        for (const val of edgeInputs) {
            const res = classifyLeadArea({ area: val })
            assert.equal(
                res.region,
                'other',
                `無効/マスク値 ${JSON.stringify(val)} は other になること`
            )
            assert.equal(res.osakaSubArea, null)
        }
    })

    check('2-2: 全角英数・全角スペースの NFKC 正規化（Ｏｓａｋａ, 大阪市　北区　梅田）', () => {
        const osakaFullSpace = classifyLeadArea({ area: '大阪市　北区　梅田' })
        assert.equal(osakaFullSpace.region, 'osaka')
        assert.equal(osakaFullSpace.osakaSubArea, 'osaka_city')

        const osakaZen = classifyLeadArea({ area: 'Ｏｓａｋａ' })
        assert.equal(
            osakaZen.region,
            'osaka',
            `全角英字「Ｏｓａｋａ」が NFKC 正規化後に osaka と判定されること（実際: ${osakaZen.region}）`
        )
    })

    check('2-3: 一次情報（confirmed_location / area）と二次情報（lesson_location）の優先順位', () => {
        // confirmed_location / area が明確に確定できる場合はノイズのある lesson_location に引きずられない
        const primaryWinsConfirmed = classifyLeadArea({
            confirmed_location: '大阪市立中央屋内プール',
            area: '渋谷',
            lesson_location: '横浜国際プール',
        })
        assert.equal(primaryWinsConfirmed.region, 'osaka')
        assert.equal(primaryWinsConfirmed.osakaSubArea, 'osaka_city')

        const primaryWinsArea = classifyLeadArea({
            area: '豊中市',
            lesson_location: '近隣施設（生徒様と相談の上決定）',
        })
        assert.equal(primaryWinsArea.region, 'osaka')
        assert.equal(primaryWinsArea.osakaSubArea, 'osaka_hokusetsu')

        const primaryTokyoBeatsOsakaLesson = classifyLeadArea({
            area: '東京都世田谷区',
            lesson_location: '大阪プール',
        })
        assert.equal(primaryTokyoBeatsOsakaLesson.region, 'tokyo')

        // 一次情報が曖昧仮決定（日本橋等）の場合は二次情報を併用して解決する
        const tentativeResolvedBySecondary = classifyLeadArea({
            area: '日本橋',
            lesson_location: '大阪メトロ日本橋駅周辺プール',
        })
        assert.equal(tentativeResolvedBySecondary.region, 'osaka')
        assert.equal(tentativeResolvedBySecondary.osakaSubArea, 'osaka_city')

        // 一次情報がプレースホルダのみの場合は二次情報（candidateLocations含む）へフォールバック
        const placeholderFallback = classifyLeadArea({
            area: '未定',
            lesson_location: '近隣施設（生徒様と相談の上決定）',
            candidateLocations: ['片山市民プール'],
        })
        assert.equal(placeholderFallback.region, 'osaka')
        assert.equal(placeholderFallback.osakaSubArea, 'osaka_hokusetsu')
    })

    // =========================================================================
    // 3. 集計・グルーピング・サブエリアフィルタ境界検証
    // =========================================================================
    check('3-1: countLeadsByRegion / countOsakaSubAreas / groupLeadsByRegion の数学的整合性', () => {
        const fixtures: ChallengerLeadFixture[] = [
            makeLead('l1', 1, { area: '大阪市北区梅田' }),
            makeLead('l2', 2, { area: '吹田市江坂' }),
            makeLead('l3', 3, { area: '堺市南区' }),
            makeLead('l4', 4, { area: '神戸市三宮' }),
            makeLead('l5', 5, { area: '東京都渋谷区' }),
            makeLead('l6', 6, { area: '横浜市青葉区' }),
            makeLead('l7', 7, { area: '東京都港区' }),
            makeLead('l8', 8, { area: '***' }),
            makeLead('l9', 9, { area: '茨木市' }),
            makeLead('l10', 10, { area: '浦安市' }),
        ]

        const regionCounts = countLeadsByRegion(fixtures, (l) => l)
        const regionSum = LEAD_REGION_ORDER.reduce((acc, k) => acc + regionCounts[k], 0)
        assert.equal(regionSum, fixtures.length, '地域別件数の総和が全件数と一致すること')

        const subCounts = countOsakaSubAreas(fixtures, (l) => l)
        const subSum = OSAKA_SUB_AREA_ORDER.reduce((acc, k) => acc + subCounts[k], 0)
        assert.equal(
            subSum,
            regionCounts.osaka,
            '大阪サブエリア件数の総和が regionCounts.osaka と一致すること'
        )

        const groups = groupLeadsByRegion(fixtures, (l) => l)
        assert.ok(
            groups.every((g) => g.items.length > 0),
            '0件のグループが返却されないこと'
        )
        const groupedTotal = groups.reduce((acc, g) => acc + g.items.length, 0)
        assert.equal(groupedTotal, fixtures.length, 'グループ内アイテム合計が全件数と一致すること')

        // グループ内の元の相対順序が保持されていること
        for (const group of groups) {
            for (let i = 1; i < group.items.length; i++) {
                assert.ok(
                    group.items[i - 1].seq < group.items[i].seq,
                    `グループ ${group.region} 内で元の並び順が維持されていること`
                )
            }
        }

        // カスタム regionOrder に部分指定や重複があっても欠落なく返却されること
        const customGroups = groupLeadsByRegion(fixtures, (l) => l, ['osaka', 'osaka', 'tokyo'])
        assert.equal(customGroups[0].region, 'osaka')
        assert.equal(customGroups[1].region, 'tokyo')
        assert.equal(
            customGroups.reduce((acc, g) => acc + g.items.length, 0),
            fixtures.length
        )
    })

    check('3-2: osakaSubFilter 指定時に大阪サブエリアが2種類未満のとき自動無効化されること', () => {
        // ケースA: 大阪案件が1件（1種類）のみで osakaSubFilter='osaka_city' を指定しても0件に固着しない
        const singleSubArea = [
            makeLead('s1', 1, { area: '吹田市' }), // osaka_hokusetsu
            makeLead('t1', 2, { area: '新宿区' }),
        ]
        const resSingle = filterLeadsByRegion(singleSubArea, (l) => l, 'osaka', 'osaka_city')
        assert.equal(resSingle.length, 1)
        assert.equal(resSingle[0].id, 's1')

        // ケースB: 大阪案件が2件あるが同一サブエリア（1種類のみ）の場合も自動無効化される
        const twoSameSubArea = [
            makeLead('h1', 1, { area: '吹田市' }), // osaka_hokusetsu
            makeLead('h2', 2, { area: '茨木市' }), // osaka_hokusetsu
        ]
        const resTwoSame = filterLeadsByRegion(twoSameSubArea, (l) => l, 'osaka', 'osaka_city')
        assert.equal(resTwoSame.length, 2)

        // ケースC: 大阪サブエリアが2種類以上ある場合は指定されたサブエリアで厳密絞り込みされる
        const twoDistinctSubAreas = [
            makeLead('h1', 1, { area: '吹田市' }), // osaka_hokusetsu
            makeLead('o1', 2, { area: '東大阪市' }), // osaka_other
        ]
        const resDistinct = filterLeadsByRegion(twoDistinctSubAreas, (l) => l, 'osaka', 'osaka_city')
        assert.equal(resDistinct.length, 0)
    })

    check('3-3: 大量データ（5,000件）処理時の計算量・メモリ安定性検証', () => {
        const sampleAreas = [
            '大阪市北区梅田',
            '吹田市江坂',
            '堺市南区',
            '神戸市三宮',
            '東京都渋谷区',
            '横浜市青葉区',
            '浦安市',
            'さいたま市大宮区',
            '***',
        ]
        const bulk: ChallengerLeadFixture[] = []
        for (let i = 0; i < 5000; i++) {
            bulk.push(makeLead(`bulk-${i}`, i, { area: sampleAreas[i % sampleAreas.length] }))
        }

        const start = performance.now()
        const counts = countLeadsByRegion(bulk, (l) => l)
        const subCounts = countOsakaSubAreas(bulk, (l) => l)
        const groups = groupLeadsByRegion(bulk, (l) => l)
        const filtered = filterLeadsByRegion(bulk, (l) => l, 'osaka', 'osaka_hokusetsu')
        const elapsedMs = performance.now() - start

        const total = Object.values(counts).reduce((a, b) => a + b, 0)
        assert.equal(total, 5000)
        assert.equal(
            Object.values(subCounts).reduce((a, b) => a + b, 0),
            counts.osaka
        )
        assert.equal(
            groups.reduce((a, g) => accCount(a, g.items.length), 0),
            5000
        )
        assert.equal(filtered.length, subCounts.osaka_hokusetsu)
        assert.ok(elapsedMs < 2000, `5,000件処理が 2000ms 以内に完了すること（実測: ${elapsedMs.toFixed(1)}ms）`)
    })

    // =========================================================================
    // 4. UI・回帰構造契約の静的検証
    // =========================================================================
    check('4-1: CoachLeadsClient.tsx に setAssignedFilter が含まれないこと', () => {
        const coachClient = readProjectFile('src/app/(dashboard)/coach/leads/CoachLeadsClient.tsx')
        assert.equal(
            coachClient.includes('setAssignedFilter'),
            false,
            '既存回帰ガード（!includes("setAssignedFilter")）に違反する識別子を含めないこと'
        )
    })

    check('4-2: M1〜M4 全対象コンポーネントに無効な xs: クラスが含まれないこと', () => {
        const m1ToM4Files = [
            'src/components/leads/LeadAreaFilterBar.tsx',
            'src/app/(dashboard)/coach/leads/CoachLeadsClient.tsx',
            'src/app/(dashboard)/admin/leads/page.tsx',
            'src/components/admin/leads/AdminLeadsDesktopTable.tsx',
            'src/components/admin/leads/AdminLeadsMobileCard.tsx',
            'src/components/dashboard/CoachLeadsOverviewWidget.tsx',
            'src/components/admin/dashboard/NewLeadsWidget.tsx',
        ]
        for (const file of m1ToM4Files) {
            const src = readProjectFile(file)
            assert.equal(
                /\bxs:/.test(src),
                false,
                `${file} に Tailwind v4 非存在の xs: クラスが含まれていないこと`
            )
        }
    })

    check('4-3: LeadAreaFilterBar / AdminLeadsMobileCard / CoachLeadsClient の 44px タップ領域・折り返し防止', () => {
        const targetFiles = [
            'src/components/leads/LeadAreaFilterBar.tsx',
            'src/components/admin/leads/AdminLeadsMobileCard.tsx',
            'src/app/(dashboard)/coach/leads/CoachLeadsClient.tsx',
        ]
        for (const file of targetFiles) {
            const src = readProjectFile(file)
            assert.ok(
                src.includes('min-h-[44px]'),
                `${file} に min-h-[44px] タップ領域が確保されていること`
            )
            assert.ok(
                src.includes('whitespace-nowrap'),
                `${file} に文字切れ・途中改行防止の whitespace-nowrap が含まれていること`
            )
        }
    })

    check('4-4: ディープリンク（leadId / id / search / adjust_lead / proposal_lead）時のエリア絞り込みリセット契約', () => {
        const coachClient = readProjectFile('src/app/(dashboard)/coach/leads/CoachLeadsClient.tsx')
        assert.ok(
            coachClient.includes("searchParams.get('leadId')") &&
                coachClient.includes('if (leadIdParam)') &&
                coachClient.includes("setOpenRegionFilter('all')") &&
                coachClient.includes("setOpenOsakaSubFilter('all')") &&
                coachClient.includes("setAssignedRegionFilter('all')") &&
                coachClient.includes("setAssignedOsakaSubFilter('all')"),
            'CoachLeadsClient.tsx で ?leadId= 検出時に全エリアフィルタがリセットされること'
        )

        const adminPage = readProjectFile('src/app/(dashboard)/admin/leads/page.tsx')
        assert.ok(
            adminPage.includes("searchParams.get('id')") &&
                adminPage.includes("searchParams.get('search')") &&
                adminPage.includes("searchParams.get('adjust_lead')") &&
                adminPage.includes("searchParams.get('proposal_lead')") &&
                adminPage.includes("setRegionFilter('all')") &&
                adminPage.includes("setOsakaSubFilter('all')"),
            'admin/leads/page.tsx で id / search / adjust_lead / proposal_lead 検出時にエリア絞り込みがリセットされること'
        )
    })

    if (failures.length > 0) {
        console.error('❌ Gate 2 実証チャレンジャー検証で以下の不具合を検出しました:')
        for (const f of failures) {
            console.error(`  - ${f}`)
        }
        assert.fail(`Gate 2 challenger probes failed (${failures.length}件):\n${failures.join('\n')}`)
    }

    console.log('✅ lead-area-challenger: 全チャレンジャープローブにパスしました。')
}

function accCount(acc: number, cur: number): number {
    return acc + cur
}

runChallengerProbes()
