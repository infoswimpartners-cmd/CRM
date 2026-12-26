import assert from 'node:assert/strict'
import {
    LEAD_REGION_ORDER,
    OSAKA_SUB_AREA_ORDER,
    classifyLeadArea,
    countLeadsByRegion,
    countOsakaSubAreas,
    filterLeadsByRegion,
    groupLeadsByRegion,
    normalizeAreaText,
    type LeadAreaInput,
} from '../../src/lib/lead-area-grouping'
import { ALLOWED_TEST_CUSTOMER, assertCustomerProtection } from '../e2e/helpers/mock-factory'

interface MockLeadItem extends LeadAreaInput {
    id: string
    studentName: string
    studentNumber: string
}

function makeLead(id: string, input: LeadAreaInput): MockLeadItem {
    return {
        id,
        studentName: ALLOWED_TEST_CUSTOMER.full_name,
        studentNumber: ALLOWED_TEST_CUSTOMER.student_number,
        ...input,
    }
}

function runTests() {
    // テスト顧客保護ガード: 会員番号 0035 / テスト太郎 のみ使用
    assertCustomerProtection(ALLOWED_TEST_CUSTOMER)

    // =========================================================================
    // 1. 前処理・正規化（normalizeAreaText）
    // =========================================================================
    {
        assert.equal(normalizeAreaText('　ＳＨＩＢＵＹＡ\u200B　駅  '), 'shibuya 駅')
        assert.equal(normalizeAreaText(null), '')
        assert.equal(normalizeAreaText(undefined), '')
    }

    // =========================================================================
    // 2. 大阪・関西エリアとサブエリア分類
    // =========================================================================
    {
        // 2-1. 大阪市（osaka_city）
        const osakaCityCases = [
            'なんば',
            '難波駅',
            '梅田',
            '天王寺',
            '心斎橋',
            '大阪市・大阪エリア',
            '大阪市（なんば駅周辺）',
            '大阪市中央区',
            '大阪メトロ 御堂筋線 本町',
        ]
        for (const area of osakaCityCases) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'osaka', `region=osaka: ${area}`)
            assert.equal(res.osakaSubArea, 'osaka_city', `osakaSubArea=osaka_city: ${area}`)
            assert.equal(res.badgeLabel, '大阪・大阪市', `badgeLabel=大阪・大阪市: ${area}`)
        }

        // 2-2. 北摂（osaka_hokusetsu）
        const hokusetsuCases = [
            '吹田市',
            '江坂',
            '豊中市エリア',
            '大阪府豊中市',
            '千里中央',
            '高槻市エリア',
            '摂津富田',
            '茨木市',
            '池田市エリア',
            '石橋阪大前',
            '摂津市エリア',
            '千里丘',
            '箕面市',
            '箕面萱野',
        ]
        for (const area of hokusetsuCases) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'osaka', `region=osaka: ${area}`)
            assert.equal(res.osakaSubArea, 'osaka_hokusetsu', `osakaSubArea=osaka_hokusetsu: ${area}`)
            assert.equal(res.badgeLabel, '大阪・北摂', `badgeLabel=大阪・北摂: ${area}`)
        }

        // 2-3. 堺・東大阪・府内他（osaka_other）
        const osakaOtherCases = [
            '堺市なかもず',
            '中百舌鳥',
            '東大阪市',
            '東大阪',
            '布施',
            '大阪狭山市',
            '枚方市',
            '樟葉',
            '八尾市',
            '寝屋川市',
            '岸和田市',
            '大阪府',
            '大阪エリア',
            '大阪',
        ]
        for (const area of osakaOtherCases) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'osaka', `region=osaka: ${area}`)
            assert.equal(res.osakaSubArea, 'osaka_other', `osakaSubArea=osaka_other: ${area}`)
            assert.equal(res.badgeLabel, '大阪・堺・東大阪・府内他', `badgeLabel: ${area}`)
        }

        // 2-4. 兵庫・京都・他関西（kansai_other）
        const kansaiOtherCases = [
            '神戸市',
            '三宮',
            '西宮市',
            '夙川',
            '芦屋市',
            '尼崎市',
            '兵庫県伊丹市',
            '京都市',
            '烏丸',
            '奈良市',
            '生駒',
            '滋賀県大津市',
            '和歌山市',
        ]
        for (const area of kansaiOtherCases) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'osaka', `region=osaka: ${area}`)
            assert.equal(res.osakaSubArea, 'kansai_other', `osakaSubArea=kansai_other: ${area}`)
            assert.equal(res.badgeLabel, '大阪・兵庫・京都・他関西', `badgeLabel: ${area}`)
        }

        // 2-5. 大阪サブエリア最長一致評価順序（新大阪・東大阪・大阪狭山・大阪市 > 汎用大阪）
        assert.equal(
            classifyLeadArea({ area: '新大阪' }).osakaSubArea,
            'osaka_city',
            '新大阪が汎用大阪に吸われて osaka_other にならないこと'
        )
        assert.equal(
            classifyLeadArea({ area: '新大阪駅周辺' }).osakaSubArea,
            'osaka_city',
            '新大阪駅周辺が osaka_city になること'
        )
        assert.equal(
            classifyLeadArea({ area: '東大阪' }).osakaSubArea,
            'osaka_other',
            '東大阪が osaka_other になること'
        )
        assert.equal(
            classifyLeadArea({ area: '大阪狭山' }).osakaSubArea,
            'osaka_other',
            '大阪狭山が osaka_other になること'
        )
        assert.equal(
            classifyLeadArea({ area: '大阪市' }).osakaSubArea,
            'osaka_city',
            '大阪市が osaka_city になること'
        )
        assert.equal(
            classifyLeadArea({ area: '東大阪市' }).osakaSubArea,
            'osaka_other',
            '東大阪市が部分文字列「大阪市」に吸われて osaka_city にならないこと'
        )
        assert.equal(
            classifyLeadArea({ area: '東大阪市布施' }).osakaSubArea,
            'osaka_other',
            '東大阪市布施が osaka_other になること'
        )
        assert.equal(
            classifyLeadArea({ area: '泉大津市' }).osakaSubArea,
            'osaka_other',
            '泉大津市が「大津市」に吸われず osaka_other になること'
        )

        // 2-6. 部分文字列衝突・路線名ノイズによるサブエリア誤爆の回避
        assert.equal(classifyLeadArea({ area: '東淀川' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: '西淀川' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: 'JR京都線 東淀川' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: '阪急神戸線 十三' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: '近鉄奈良線 鶴橋' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: 'JR京都線 高槻' }).osakaSubArea, 'osaka_hokusetsu')
        assert.equal(classifyLeadArea({ area: 'JR京都線 京都駅' }).osakaSubArea, 'kansai_other')
        assert.equal(classifyLeadArea({ area: '近鉄奈良線 生駒' }).osakaSubArea, 'kansai_other')
        assert.equal(classifyLeadArea({ area: '島本町' }).osakaSubArea, 'osaka_hokusetsu')
        assert.equal(classifyLeadArea({ area: '摂津本山' }).osakaSubArea, 'kansai_other')
        assert.equal(classifyLeadArea({ area: '住吉大社' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '住吉大社' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: '新福島' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '新福島' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: '新大宮' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '新大宮' }).osakaSubArea, 'kansai_other')
    }

    // =========================================================================
    // 3. 関東4都県の分類
    // =========================================================================
    {
        // 東京
        for (const area of [
            '東京都渋谷区',
            '目黒駅',
            '二子玉川',
            '勝どき',
            '豊洲',
            '吉祥寺',
            '八王子市',
            '東京23区',
        ]) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'tokyo', `region=tokyo: ${area}`)
            assert.equal(res.osakaSubArea, null)
            assert.equal(res.badgeLabel, '東京')
        }

        // 神奈川
        for (const area of [
            '横浜市青葉区',
            'たまプラーザ',
            '武蔵小杉',
            '川崎市',
            '横須賀市',
            '藤沢',
            '相模原市',
            '西スポーツセンター',
        ]) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'kanagawa', `region=kanagawa: ${area}`)
            assert.equal(res.osakaSubArea, null)
            assert.equal(res.badgeLabel, '神奈川')
        }

        // 千葉
        for (const area of [
            '新浦安',
            '船橋市',
            '本八幡',
            '松戸市',
            '柏駅',
            '海浜幕張',
            '大網白里市',
            '木更津',
        ]) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'chiba', `region=chiba: ${area}`)
            assert.equal(res.osakaSubArea, null)
            assert.equal(res.badgeLabel, '千葉')
        }

        // 埼玉
        for (const area of [
            'さいたま市浦和区',
            '川口市',
            '戸田公園',
            '蕨',
            '草加',
            '和光市',
            '所沢',
            '越谷レイクタウン',
        ]) {
            const res = classifyLeadArea({ area })
            assert.equal(res.region, 'saitama', `region=saitama: ${area}`)
            assert.equal(res.osakaSubArea, null)
            assert.equal(res.badgeLabel, '埼玉')
        }
    }

    // =========================================================================
    // 4. 同音異字・同名地名の衝突回避ルール（全件必須検証）
    // =========================================================================
    {
        // 4-1. 「茨木」vs「茨城」
        assert.equal(classifyLeadArea({ area: '茨木' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '茨木市' }).osakaSubArea, 'osaka_hokusetsu')
        assert.equal(classifyLeadArea({ area: '茨城' }).region, 'other')
        assert.equal(classifyLeadArea({ area: '茨城県水戸市' }).region, 'other')
        assert.equal(classifyLeadArea({ area: '茨城県つくば市' }).region, 'other')

        // 4-2. 東京実在の同名7語（日本橋, 京橋, 住吉, 長原, 港区, 中央区, 北区）
        for (const word of ['日本橋', '京橋', '住吉', '長原', '港区', '中央区', '北区']) {
            assert.equal(
                classifyLeadArea({ area: word }).region,
                'tokyo',
                `単独「${word}」は東京デフォルトであること`
            )
        }

        // 関西シグナル付きの上記7語
        assert.equal(classifyLeadArea({ area: '大阪 日本橋' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '大阪 日本橋' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: '大阪メトロ 日本橋' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '京橋（大阪）' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '京阪 京橋' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '大阪市住吉区' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '大阪市住吉区' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: '住吉区' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '神戸 住吉' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '神戸 住吉' }).osakaSubArea, 'kansai_other')
        assert.equal(classifyLeadArea({ area: '大阪メトロ 長原' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '大阪市港区' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '大阪市中央区' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '大阪市北区' }).region, 'osaka')

        // 政令指定都市付き他県（神奈川・千葉・埼玉・京都・堺）
        assert.equal(classifyLeadArea({ area: '横浜市西区' }).region, 'kanagawa')
        assert.equal(classifyLeadArea({ area: '横浜市中区' }).region, 'kanagawa')
        assert.equal(classifyLeadArea({ area: '横浜市南区' }).region, 'kanagawa')
        assert.equal(classifyLeadArea({ area: '横浜市北区' }).region, 'kanagawa')
        assert.equal(classifyLeadArea({ area: '川崎市川崎区' }).region, 'kanagawa')
        assert.equal(classifyLeadArea({ area: '千葉市中央区' }).region, 'chiba')
        assert.equal(classifyLeadArea({ area: 'さいたま市中央区' }).region, 'saitama')
        assert.equal(classifyLeadArea({ area: 'さいたま市北区' }).region, 'saitama')
        assert.equal(classifyLeadArea({ area: '京都市北区' }).osakaSubArea, 'kansai_other')
        assert.equal(classifyLeadArea({ area: '堺市北区' }).osakaSubArea, 'osaka_other')

        // 4-3. 東京23区に存在しない区名・大阪地名（東区, 南区, 西区, 大正, 福島, 桜川）
        for (const nonTokyo of ['東区', '南区', '西区', '大正', '福島', '桜川']) {
            assert.equal(
                classifyLeadArea({ area: nonTokyo }).region,
                'other',
                `文脈なし「${nonTokyo}」は絶対に東京へフォールバックせず other になること`
            )
        }
        assert.equal(classifyLeadArea({ area: '大阪市福島区' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '大阪市福島区' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: '大阪市大正区' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '大阪市大正区' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: '大阪市西区' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '大阪市西区' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: '桜川（大阪）' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '桜川（大阪）' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: '堺市東区' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '堺市東区' }).osakaSubArea, 'osaka_other')
        assert.equal(classifyLeadArea({ area: '堺市南区' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '堺市南区' }).osakaSubArea, 'osaka_other')
        assert.equal(classifyLeadArea({ area: '板橋区上板橋 桜川' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '東武東上線 桜川' }).region, 'tokyo')

        // 4-4. 関東・関西で衝突する固有地名
        // 淡路
        assert.equal(classifyLeadArea({ area: '淡路町' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '淡路駅' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '淡路駅' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: '淡路' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '淡路島' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '淡路島' }).osakaSubArea, 'kansai_other')

        // 野田
        assert.equal(classifyLeadArea({ area: '野田市' }).region, 'chiba')
        assert.equal(classifyLeadArea({ area: '野田阪神' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '野田阪神' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: 'JR野田（大阪）' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '野田' }).region, 'other')

        // 和泉
        assert.equal(classifyLeadArea({ area: '和泉多摩川' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '和泉市' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '和泉市' }).osakaSubArea, 'osaka_other')
        assert.equal(classifyLeadArea({ area: '和泉中央' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '和泉府中' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '和泉' }).region, 'other')

        // 松原
        assert.equal(classifyLeadArea({ area: '世田谷区松原' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '東松原' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '松原市' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '松原市' }).osakaSubArea, 'osaka_other')
        assert.equal(classifyLeadArea({ area: '河内松原' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '松原' }).region, 'other')

        // 豊島
        assert.equal(classifyLeadArea({ area: '豊島温水プール' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '豊島温水プール' }).osakaSubArea, 'osaka_hokusetsu')
        assert.equal(classifyLeadArea({ area: '豊中市豊島' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '豊中市豊島' }).osakaSubArea, 'osaka_hokusetsu')
        assert.equal(classifyLeadArea({ area: '豊島区' }).region, 'tokyo')

        // 大宮
        assert.equal(classifyLeadArea({ area: '大宮' }).region, 'saitama')
        assert.equal(classifyLeadArea({ area: '大宮駅' }).region, 'saitama')
        assert.equal(classifyLeadArea({ area: '四条大宮' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '四条大宮' }).osakaSubArea, 'kansai_other')

        // 池田
        assert.equal(classifyLeadArea({ area: '池田市' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '池田市' }).osakaSubArea, 'osaka_hokusetsu')
        assert.equal(classifyLeadArea({ area: '池田駅' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '川崎市川崎区池上新町' }).region, 'kanagawa')
        assert.equal(classifyLeadArea({ area: '大田区池上' }).region, 'tokyo')

        // 三田
        assert.equal(classifyLeadArea({ area: '三田' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '兵庫県三田' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '兵庫県三田' }).osakaSubArea, 'kansai_other')
        assert.equal(classifyLeadArea({ area: '三田市' }).region, 'osaka')

        // 千歳
        assert.equal(classifyLeadArea({ area: '千歳烏山' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '千歳船橋' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '世田谷区千歳' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '千歳' }).region, 'other')

        // 鶴見
        assert.equal(classifyLeadArea({ area: '横浜市鶴見区' }).region, 'kanagawa')
        assert.equal(classifyLeadArea({ area: '鶴見駅' }).region, 'kanagawa')
        assert.equal(classifyLeadArea({ area: '大阪市鶴見区' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '大阪市鶴見区' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: '鶴見緑地' }).region, 'osaka')

        // 4-5. 最長一致による部分文字列衝突回避（本町・谷町・学園前・住吉・中野・春日・落合・旭区等）
        assert.equal(classifyLeadArea({ area: '目黒本町' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '吉祥寺本町' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '板橋本町' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '日本橋本町' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '神谷町' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '玉川学園前' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '東大和市' }).region, 'tokyo')
        assert.equal(classifyLeadArea({ area: '元住吉' }).region, 'kanagawa')
        assert.equal(classifyLeadArea({ area: '中野島' }).region, 'kanagawa')
        assert.equal(classifyLeadArea({ area: '二俣川 旭区' }).region, 'kanagawa')
        assert.equal(classifyLeadArea({ area: '船橋本町' }).region, 'chiba')
        assert.equal(classifyLeadArea({ area: '春日部' }).region, 'saitama')
        assert.equal(classifyLeadArea({ area: '下落合プール' }).region, 'saitama')
        assert.equal(classifyLeadArea({ area: '本町' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: '本町' }).osakaSubArea, 'osaka_city')

        // 4-6. 対象外政令指定都市の重複区名・自治体名の誤分類回避
        for (const outOfScope of [
            '札幌市中央区',
            '福岡市中央区',
            '仙台市青葉区',
            '仙台市泉区',
            '名古屋市北区',
            '名古屋市港区',
            '岡山市北区',
            '熊本市中央区',
            '浜松市中央区',
            '茨城県常陸大宮市',
        ]) {
            assert.equal(
                classifyLeadArea({ area: outOfScope }).region,
                'other',
                `対象外都市「${outOfScope}」が重複区名等で東京・神奈川・埼玉等に誤分類されないこと`
            )
        }
        assert.equal(classifyLeadArea({ area: '横浜市青葉区' }).region, 'kanagawa')
        assert.equal(classifyLeadArea({ area: '青葉区' }).region, 'kanagawa')

        // 4-7. NFKC正規化後の英語表記（osaka / umeda）判定と部分一致誤爆防止
        assert.equal(classifyLeadArea({ area: 'Ｏｓａｋａ' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: 'Ｏｓａｋａ' }).osakaSubArea, 'osaka_other')
        assert.equal(classifyLeadArea({ area: 'Osaka' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: 'Ｏｓａｋａ　Ｕｍｅｄａ' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: 'Ｏｓａｋａ　Ｕｍｅｄａ' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: 'Osaka Umeda' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: 'osaka-shi' }).osakaSubArea, 'osaka_city')
        assert.equal(classifyLeadArea({ area: 'osaka 港区' }).region, 'osaka')
        assert.equal(classifyLeadArea({ area: 'kurosaka' }).region, 'other')
    }

    // =========================================================================
    // 5. プレースホルダ・PIIマスク値・入力優先度フォールバック
    // =========================================================================
    {
        const fallbackCases: LeadAreaInput[] = [
            {},
            { area: null, lesson_location: null, confirmed_location: null },
            { area: '', lesson_location: '   ' },
            { area: '***', lesson_location: '***' },
            { area: '未設定', lesson_location: '未定' },
            {
                area: null,
                lesson_location: '近隣施設（生徒様と相談の上決定）',
                candidateLocations: ['近隣公営プール（相談可能）'],
            },
        ]
        for (const input of fallbackCases) {
            const res = classifyLeadArea(input)
            assert.equal(res.region, 'other', `PIIマスク・プレースホルダは other になること: ${JSON.stringify(input)}`)
            assert.equal(res.osakaSubArea, null)
            assert.equal(res.regionLabel, 'その他・未指定')
        }

        // area が大阪で lesson_location がプレースホルダでも osaka 確定
        assert.equal(
            classifyLeadArea({
                area: 'なんば',
                lesson_location: '近隣施設（生徒様と相談の上決定）',
            }).region,
            'osaka'
        )

        // primaryText（area）が未定でも lesson_location / candidateLocations で解決可能
        assert.equal(
            classifyLeadArea({
                area: '未定',
                lesson_location: '目黒区民センター屋内プール',
            }).region,
            'tokyo'
        )
        assert.equal(
            classifyLeadArea({
                area: null,
                candidateLocations: ['マリンフード豊中スイミングスタジアム'],
            }).region,
            'osaka'
        )

        // 曖昧語（港区）に対して secondaryText に関西プールがある場合は大阪へ解決
        assert.equal(
            classifyLeadArea({
                area: '港区',
                lesson_location: '大阪市立プール',
            }).region,
            'osaka'
        )
    }

    // =========================================================================
    // 6. 集計・グルーピング・フィルタ関数
    // =========================================================================
    {
        const leads: MockLeadItem[] = [
            makeLead('l1', { area: '東京都目黒区' }),
            makeLead('l2', { area: 'なんば' }),
            makeLead('l3', { area: '吹田市江坂' }),
            makeLead('l4', { area: '東大阪市' }),
            makeLead('l5', { area: '神戸市三宮' }),
            makeLead('l6', { area: '横浜市青葉区' }),
            makeLead('l7', { area: '新浦安' }),
            makeLead('l8', { area: '***' }),
        ]

        // countLeadsByRegion
        const regionCounts = countLeadsByRegion(leads, (l) => l)
        assert.deepEqual(regionCounts, {
            tokyo: 1,
            osaka: 4,
            kanagawa: 1,
            chiba: 1,
            saitama: 0,
            other: 1,
        })

        // countOsakaSubAreas
        const subCounts = countOsakaSubAreas(leads, (l) => l)
        assert.deepEqual(subCounts, {
            osaka_city: 1,
            osaka_hokusetsu: 1,
            osaka_other: 1,
            kansai_other: 1,
        })

        // groupLeadsByRegion（0件の saitama が自動除外され、順序が LEAD_REGION_ORDER に一致）
        const groups = groupLeadsByRegion(leads, (l) => l)
        assert.deepEqual(
            groups.map((g) => g.region),
            ['tokyo', 'osaka', 'kanagawa', 'chiba', 'other']
        )
        assert.equal(groups.find((g) => g.region === 'saitama'), undefined)
        assert.deepEqual(
            groups.find((g) => g.region === 'osaka')?.items.map((i) => i.id),
            ['l2', 'l3', 'l4', 'l5']
        )

        // カスタム並び順のテスト
        const customGroups = groupLeadsByRegion(leads, (l) => l, ['osaka', 'tokyo'])
        assert.equal(customGroups[0].region, 'osaka')
        assert.equal(customGroups[1].region, 'tokyo')
        assert.equal(customGroups.length, 5)

        // filterLeadsByRegion
        assert.equal(filterLeadsByRegion(leads, (l) => l, 'all').length, 8)
        assert.deepEqual(
            filterLeadsByRegion(leads, (l) => l, 'osaka').map((l) => l.id),
            ['l2', 'l3', 'l4', 'l5']
        )
        assert.deepEqual(
            filterLeadsByRegion(leads, (l) => l, 'osaka', 'osaka_hokusetsu').map((l) => l.id),
            ['l3']
        )
        assert.deepEqual(
            filterLeadsByRegion(leads, (l) => l, 'osaka', 'kansai_other').map((l) => l.id),
            ['l5']
        )

        // 有効サブエリアが2未満のとき osakaSubFilter があっても0件固着しないこと
        const singleSubAreaLeads: MockLeadItem[] = [
            makeLead('s1', { area: '東京都渋谷区' }),
            makeLead('s2', { area: '吹田市' }),
        ]
        assert.deepEqual(
            filterLeadsByRegion(singleSubAreaLeads, (l) => l, 'osaka', 'osaka_city').map((l) => l.id),
            ['s2'],
            '有効サブエリアが1種類しかない場合、osakaSubFilter は自動的に all として扱われること'
        )

        // 定数配列の不変確認
        assert.deepEqual([...LEAD_REGION_ORDER], ['tokyo', 'osaka', 'kanagawa', 'chiba', 'saitama', 'other'])
        assert.deepEqual([...OSAKA_SUB_AREA_ORDER], ['osaka_city', 'osaka_hokusetsu', 'osaka_other', 'kansai_other'])
    }

    console.log('✅ lead-area-grouping.test.ts: 全テストケースがパスしました')
}

runTests()
