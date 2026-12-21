import assert from 'node:assert/strict'
import {
    buildEnrollmentPlanCarouselMessage,
    buildEnrollmentRecommendation,
    DEFAULT_ENROLL_LIFF_URL,
    parseApplicationNotes,
    RecommendedDuration,
} from '../../src/lib/line-enrollment-recommendation'
import {
    buildIntroTextForFollowupCard,
    DEFAULT_TRIAL_FOLLOWUP_TEMPLATE,
} from '../../src/lib/line-trial-followup'

function validateFlexCarousel(
    carousel: Record<string, any>,
    expectedFirstPlanId: string,
    expectedDuration: RecommendedDuration
) {
    assert.equal(carousel.type, 'flex')
    assert.ok(carousel.altText && carousel.altText.trim().length > 0)
    assert.equal(carousel.contents.type, 'carousel')

    const bubbles: any[] = carousel.contents.contents
    assert.equal(bubbles.length, 4, 'Flexカルーセルは常に4プラン（月2回/月1回/単発/月4回）であること')

    const firstActionUri: string = bubbles[0]?.footer?.contents?.[0]?.action?.uri || ''
    assert.ok(
        firstActionUri.includes(`plan=${expectedFirstPlanId}`),
        `1枚目のカードが推奨プラン (${expectedFirstPlanId}) であること: ${firstActionUri}`
    )

    const validPlans = ['monthly-2', 'monthly-1', 'single', 'monthly-4']
    const foundPlans = new Set<string>()

    for (const bubble of bubbles) {
        assert.equal(bubble.size, 'mega', 'スマホで文字切れしにくいmegaサイズであること')
        const serialized = JSON.stringify(bubble)
        assert.ok(!serialized.includes('パッケージ'), '25m完泳パッケージがLINE案内に含まれないこと')
        assert.ok(!serialized.includes('120,000'), '120,000円がLINE案内に含まれないこと')

        const footerItems: any[] = bubble.footer?.contents || []
        const buttons = footerItems.filter((item) => item.type === 'button')
        assert.ok(buttons.length >= 1, 'フッターに1つ以上のボタンがあること')

        for (const button of buttons) {
            assert.equal(button.style, 'primary', '高コントラスト白文字のためprimaryスタイルであること')
            const label: string = button.action?.label || ''
            assert.ok(
                label.length > 0 && label.length <= 20,
                `ボタンラベル20文字以内であること (${label.length}文字): ${label}`
            )
            assert.ok(
                (button.action?.uri || '').startsWith(`${DEFAULT_ENROLL_LIFF_URL}?plan=`),
                `LIFFプラン直結URLであること: ${button.action?.uri}`
            )
        }

        const primaryUri: string = buttons[0].action.uri
        const matchedPlan = validPlans.find((p) => primaryUri.includes(`plan=${p}`))
        assert.ok(matchedPlan, `有効なプランIDを含むこと: ${primaryUri}`)
        foundPlans.add(matchedPlan)

        if (matchedPlan === 'single') {
            assert.ok(serialized.includes('＋30分たっぷり練習'), '単発カードに90分の＋30分メリットが含まれること')
            assert.equal(buttons.length, 1, '単発カードはボタン1つ＋補足テキスト構成であること')
        } else if (matchedPlan === 'monthly-1') {
            assert.ok(serialized.includes('¥10,000/月'), '月1回カードに¥10,000/月が含まれること')
            assert.ok(serialized.includes('翌月末まで1回'), '月1回カードに振替ルールが含まれること')
            assert.equal(buttons.length, 1, '月1回カードは60分固定のためボタン1つ構成であること')
            assert.equal(buttons[0].action.label, '月1回・60分で申し込む')
            assert.ok(buttons[0].action.uri.includes('plan=monthly-1&duration=60'))
        } else {
            assert.ok(serialized.includes('＋30分たっぷり練習'), '月2回/月4回カードに90分の＋30分メリットが含まれること')
            assert.equal(buttons.length, 2, '月2回/月4回カードは60分・90分の2ボタン構成であること')
            if (expectedDuration === '90') {
                assert.equal(buttons[0].action.label, '90分で申し込む（おすすめ）')
                assert.ok(buttons[0].action.uri.includes('duration=90'))
                assert.equal(buttons[1].action.label, '60分で申し込む')
                assert.ok(buttons[1].action.uri.includes('duration=60'))
            } else {
                assert.equal(buttons[0].action.label, '60分で申し込む')
                assert.ok(buttons[0].action.uri.includes('duration=60'))
                assert.equal(buttons[1].action.label, '90分で申し込む（時間1.5倍）')
                assert.equal(buttons[1].color, '#0284C7', '60分基本時も90分ボタンが高視認性ブルーであること')
                assert.ok(buttons[1].action.uri.includes('duration=90'))
            }
        }

        // 全textノードが空文字でないことを再帰チェック
        const checkTexts = (node: any) => {
            if (!node || typeof node !== 'object') return
            if (node.type === 'text') {
                assert.equal(typeof node.text, 'string')
                assert.ok(node.text.trim().length > 0, 'LINE Flexのtextが空文字でないこと')
            }
            if (Array.isArray(node.contents)) {
                node.contents.forEach(checkTexts)
            }
        }
        checkTexts(bubble.header)
        checkTexts(bubble.body)
        checkTexts(bubble.footer)
    }

    assert.equal(foundPlans.size, 4, '4プランすべてが重複なく含まれていること')
}

function runTests() {
    // 1. 幼児（6歳・水慣れ・25m完泳・未定）→ monthly-2 + 60分基本だが90分（27,000円・1.5倍・duration=90）も併記
    const sixYearsAgo = new Date()
    sixYearsAgo.setFullYear(sixYearsAgo.getFullYear() - 6)
    const child6Birth = sixYearsAgo.toISOString().slice(0, 10)

    const beginnerRec = buildEnrollmentRecommendation({
        birthDate: child6Birth,
        skillLevel: '水慣れ・顔つけ、25mを完泳したい',
        frequency: 'まずは体験してから決めたい',
    })
    assert.equal(beginnerRec.goalCategory, 'beginner_25m')
    assert.equal(beginnerRec.ageGroup, 'child')
    assert.equal(beginnerRec.recommendedPlanId, 'monthly-2')
    assert.equal(beginnerRec.recommendedDuration, '60')
    assert.ok(beginnerRec.recommendedLessonGuide.includes('約1年（全24回）'), '1年・全24回ロードマップが含まれること')
    assert.ok(beginnerRec.recommendedPlanGuide.includes('90分'), '60分推奨時も90分案内が含まれること')
    assert.ok(beginnerRec.recommendedPlanGuide.includes('27,000'), '90分料金27,000円が含まれること')
    assert.ok(beginnerRec.recommendedPlanGuide.includes('1.5倍'), '時間1.5倍訴求が含まれること')
    assert.ok(!beginnerRec.recommendedPlanGuide.includes('パッケージ'), 'パッケージ表記が含まれないこと')
    assert.ok(!beginnerRec.recommendedPlanGuide.includes('120,000'), '120,000円表記が含まれないこと')
    validateFlexCarousel(
        buildEnrollmentPlanCarouselMessage({
            recommendedPlanId: beginnerRec.recommendedPlanId,
            recommendedDuration: beginnerRec.recommendedDuration,
            recommendationReason: beginnerRec.carouselBadgeReason,
            goalCategory: beginnerRec.goalCategory,
        }),
        'monthly-2',
        '60'
    )

    // 2. ペア受講（isTwoPersonLesson: true）→ recommendedDuration === '90' & 先頭ボタンが90分おすすめ
    const pairRec = buildEnrollmentRecommendation({
        birthDate: child6Birth,
        isTwoPersonLesson: true,
        secondStudentName: '兄弟花子',
        skillLevel: '水慣れ・顔つけ、25mを完泳したい',
        frequency: '隔週',
    })
    assert.equal(pairRec.recommendedPlanId, 'monthly-2')
    assert.equal(pairRec.recommendedDuration, '90')
    assert.ok(pairRec.recommendedEnrollUrl.includes('plan=monthly-2&duration=90'))
    validateFlexCarousel(
        buildEnrollmentPlanCarouselMessage({
            recommendedPlanId: pairRec.recommendedPlanId,
            recommendedDuration: pairRec.recommendedDuration,
            recommendationReason: pairRec.carouselBadgeReason,
            goalCategory: pairRec.goalCategory,
        }),
        'monthly-2',
        '90'
    )

    // 3. 小学校高学年（10歳・クロール息継ぎ・フォーム改善）→ monthly-2 & 90分推奨
    const tenYearsAgo = new Date()
    tenYearsAgo.setFullYear(tenYearsAgo.getFullYear() - 10)
    const child10Birth = tenYearsAgo.toISOString().slice(0, 10)

    const formRec = buildEnrollmentRecommendation({
        birthDate: child10Birth,
        skillLevel: 'クロールの息継ぎ、フォーム改善・楽に泳ぐ',
        frequency: '隔週',
    })
    assert.equal(formRec.goalCategory, 'form_improvement')
    assert.equal(formRec.recommendedPlanId, 'monthly-2')
    assert.equal(formRec.recommendedDuration, '90')
    assert.ok(formRec.recommendedLessonGuide.includes('3〜6ヶ月'), '3〜6ヶ月目安が含まれること')
    validateFlexCarousel(
        buildEnrollmentPlanCarouselMessage({
            recommendedPlanId: formRec.recommendedPlanId,
            recommendedDuration: formRec.recommendedDuration,
            recommendationReason: formRec.carouselBadgeReason,
            goalCategory: formRec.goalCategory,
        }),
        'monthly-2',
        '90'
    )

    // 4. 選手育成（13歳・大会タイム短縮・不定期）→ single & 90分推奨
    const thirteenYearsAgo = new Date()
    thirteenYearsAgo.setFullYear(thirteenYearsAgo.getFullYear() - 13)
    const compRec = buildEnrollmentRecommendation({
        birthDate: thirteenYearsAgo.toISOString().slice(0, 10),
        skillLevel: '選手育成コース、大会に向けたタイム短縮とターン改善',
        frequency: '不定期',
    })
    assert.equal(compRec.goalCategory, 'competition')
    assert.equal(compRec.recommendedPlanId, 'single')
    assert.equal(compRec.recommendedDuration, '90')
    validateFlexCarousel(
        buildEnrollmentPlanCarouselMessage({
            recommendedPlanId: compRec.recommendedPlanId,
            recommendedDuration: compRec.recommendedDuration,
            recommendationReason: compRec.carouselBadgeReason,
            goalCategory: compRec.goalCategory,
        }),
        'single',
        '90'
    )

    // 5. 大人（18歳以上）→ monthly-2 & 90分推奨＆「お子様」を一切含まないこと
    const adultRec = buildEnrollmentRecommendation({
        birthDate: '1988-02-15',
        skillLevel: '健康維持のために楽に泳げるようになりたい',
        frequency: '隔週',
    })
    assert.equal(adultRec.ageGroup, 'adult')
    assert.equal(adultRec.goalCategory, 'adult_fitness')
    assert.equal(adultRec.recommendedPlanId, 'monthly-2')
    assert.equal(adultRec.recommendedDuration, '90')
    assert.ok(!adultRec.recommendedLessonGuide.includes('お子様'), '大人向けレッスン案内に「お子様」が含まれないこと')
    assert.ok(!adultRec.recommendedPlanGuide.includes('お子様'), '大人向けプラン案内に「お子様」が含まれないこと')
    validateFlexCarousel(
        buildEnrollmentPlanCarouselMessage({
            recommendedPlanId: adultRec.recommendedPlanId,
            recommendedDuration: adultRec.recommendedDuration,
            recommendationReason: adultRec.carouselBadgeReason,
            goalCategory: adultRec.goalCategory,
        }),
        'monthly-2',
        '90'
    )

    // 6. テスト太郎と同じnotes＋毎週指定 → monthly-4 第1推奨＋約1年（全24回）併記
    const testTaroNotes = `【体験申込時の入力情報】
・泳力レベル・目標: 水慣れ・顔つけ、クロールの息継ぎ、フォーム改善・楽に泳ぐ、25mを完泳したい
・希望エリア・最寄駅: 恵比寿
・希望頻度: 毎週
・希望日時・曜日: 土日午前`
    const parsedTaro = parseApplicationNotes(testTaroNotes)
    assert.equal(parsedTaro.frequency, '毎週')
    const weeklyBeginnerRec = buildEnrollmentRecommendation({
        birthDate: child10Birth,
        notes: testTaroNotes,
    })
    assert.equal(weeklyBeginnerRec.goalCategory, 'beginner_25m')
    assert.equal(weeklyBeginnerRec.recommendedPlanId, 'monthly-4')
    assert.equal(weeklyBeginnerRec.recommendedDuration, '60')
    assert.ok(weeklyBeginnerRec.recommendedLessonGuide.includes('月2回×約1年（全24回）'))

    // 7. 意味のない短文・内部疎通テスト文言の安全な除外と二重カッコ防止
    const junkRec = buildEnrollmentRecommendation({
        skillLevel: 'd',
        frequency: '',
    })
    assert.equal(junkRec.studentGoal, '')
    assert.equal(junkRec.recommendedPlanId, 'monthly-2')

    const testDummyFallbackRec = buildEnrollmentRecommendation({
        birthDate: child6Birth,
        skillLevel: '【本番疎通テスト】Web直接申込の動作確認（会員番号0035 テスト太郎）',
        notes: testTaroNotes,
    })
    assert.equal(
        testDummyFallbackRec.studentGoal,
        '水慣れ・顔つけ、クロールの息継ぎ、フォーム改善・楽に泳ぐ、25mを完泳したい'
    )
    assert.ok(
        !/（[^）]*（[^）]*）[^）]*）/.test(testDummyFallbackRec.recommendedPlanGuide),
        'プラン料金行に二重カッコが含まれないこと'
    )

    // 7.5. 月1回希望 → monthly-1 & 60分固定 & 基本提示順（月2回→月1回→単発）の検証
    const monthly1Rec = buildEnrollmentRecommendation({
        birthDate: '1988-02-15',
        skillLevel: '健康維持のためにマイペースに泳ぎたい',
        frequency: '月1回',
    })
    assert.equal(monthly1Rec.recommendedPlanId, 'monthly-1')
    assert.equal(monthly1Rec.recommendedDuration, '60')
    assert.ok(monthly1Rec.recommendedPlanGuide.includes('10,000円'))
    assert.ok(monthly1Rec.recommendedPlanGuide.includes('翌月末まで1回'))
    assert.ok(monthly1Rec.recommendedEnrollUrl.includes('plan=monthly-1&duration=60'))
    validateFlexCarousel(
        buildEnrollmentPlanCarouselMessage({
            recommendedPlanId: monthly1Rec.recommendedPlanId,
            recommendedDuration: monthly1Rec.recommendedDuration,
            recommendationReason: monthly1Rec.carouselBadgeReason,
            goalCategory: monthly1Rec.goalCategory,
        }),
        'monthly-1',
        '60'
    )

    // 基本カルーセル提示順が「月2回 → 月1回 → 単発 → 月4回」であること
    const defaultCarousel = buildEnrollmentPlanCarouselMessage({
        recommendedPlanId: 'monthly-2',
        recommendedDuration: '60',
    })
    const cardPlanOrder = (defaultCarousel.contents.contents as any[]).map(
        (b) => b.footer.contents[0].action.uri
    )
    assert.ok(cardPlanOrder[0].includes('plan=monthly-2'), '1枚目が月2回であること')
    assert.ok(cardPlanOrder[1].includes('plan=monthly-1'), '2枚目が月1回であること')
    assert.ok(cardPlanOrder[2].includes('plan=single'), '3枚目が単発であること')
    assert.ok(cardPlanOrder[3].includes('plan=monthly-4'), '4枚目が月4回であること')

    // プラン比較テキストの提示順が「月2回 → 月1回 → 単発」であること
    const idxM2 = beginnerRec.planComparison.indexOf('月2回')
    const idxM1 = beginnerRec.planComparison.indexOf('月1回')
    const idxSingle = beginnerRec.planComparison.indexOf('単発')
    assert.ok(idxM2 >= 0 && idxM1 > idxM2 && idxSingle > idxM1, 'planComparison の提示順が 月2回→月1回→単発 であること')

    // 8. buildIntroTextForFollowupCard の検証
    const renderedFollowup = DEFAULT_TRIAL_FOLLOWUP_TEMPLATE
        .replace(/\{\{name\}\}/g, 'テスト太郎')
        .replace(/\{\{coach_name\}\}/g, '担当コーチ')
        .replace(/\{\{coach_label\}\}/g, '担当コーチ')
        .replace(/\{\{recommended_lesson_guide\}\}/g, beginnerRec.recommendedLessonGuide)
        .replace(/\{\{recommended_plan_guide\}\}/g, beginnerRec.recommendedPlanGuide)
        .replace(/\{\{plan_comparison\}\}/g, beginnerRec.planComparison)
        .replace(/\{\{enroll_url\}\}/g, DEFAULT_ENROLL_LIFF_URL)

    const introOnly = buildIntroTextForFollowupCard(renderedFollowup)
    assert.ok(introOnly.length <= 700, `1通目テキストがスマホ向けに700文字以内に整理されていること (${introOnly.length}文字)`)
    assert.ok(introOnly.includes('■ おすすめのレッスン'))
    assert.ok(introOnly.includes('■ おすすめのプラン'))
    assert.ok(introOnly.includes('月1回・60分'))
    assert.ok(introOnly.includes('90分'))
    assert.ok(introOnly.includes('ご質問・ご相談'))
    assert.ok(!introOnly.includes('ご入会手続きのご案内'))
    assert.ok(!introOnly.includes('コーチ コーチ'))

    console.log('✅ All line-enrollment-recommendation (4 plans: M2/M1/Single/M4 & 90min) unit tests passed!')
}

runTests()
