/**
 * SEO改善キット自動生成モジュール
 * 公式サイト（Next.js / Vercel）の「集客ランディングページ（LP）」および
 * 「ノウハウ・ブログ記事（/articles）」の特性・機能・役割の違いを厳密に区別し、
 * それぞれに完全に適合した高解像度の改善指示とコンテンツを提供します。
 */

import { LivePageAuditResult } from './page-audit';

export type SeoPageType = 'studio_landing_page' | 'studio_cms_article';

export interface FaqItem {
    question: string;
    answer: string;
}

export interface LpSectionBlock {
    sectionName: string;
    description: string;
    headline: string;
    subheadline?: string;
    content: string;
    ctaText?: string;
}

export interface SeoImprovementKit {
    keyword: string;
    targetPath: string;
    currentRank: number;
    pageType: SeoPageType;
    pageTypeLabel: string;
    pageGoalSummary: string; // ページの目的（例: 「体験予約の成約（CVR）最大化」または「検索意図の解決＆LP誘導」）
    actionTitle: string;
    actionDetail: string;

    // 実測データに基づく現状分析（ファクト）
    factAudit: {
        existingTitle: string;
        existingHeadingsSummary: string;
        missingGapReason: string;
    };

    // 改善案
    proposedTitle: string;
    proposedDescription: string;

    // リアルタイム監査情報
    liveAudit?: LivePageAuditResult;
    isAlreadyOptimized?: boolean;
    optimizationStatus?: 'optimized_in_production' | 'partially_optimized' | 'needs_optimization';

    // LP用構造化ブロック（LPの場合に充実）
    lpBlocks?: LpSectionBlock[];

    // 記事用コンテンツ（CMS記事の場合に充実）
    articleHeadline?: string;
    articleBodyText?: string;
    articleCtaBox?: string;

    // 共通
    bodyText: string; // 一括コピー用テキスト
    faqItems: FaqItem[];
    jsonLdScript: string;
    studioSteps: string[];
    technicalNotes: string[];

    // 新規ページ作成ガイダンス
    isNewPageRecommended?: boolean;
    suggestedSlug?: string;

    // Gemini 3.8 Flash AI生成メタデータ
    isAiGenerated?: boolean;
    aiModel?: string;
    aiInsights?: string;
    competitorAnalysis?: string;
}

/**
 * 対象URLが公式サイト記事（/articles）か、集客LPかを厳密に判定
 */
export function getSeoPageType(targetPath: string): SeoPageType {
    const p = targetPath.toLowerCase();
    // /zUHb45xV/... や /articles/... や /blog/... は公式サイト記事
    if (p.startsWith('/zuhb45xv/') || p.startsWith('/articles/') || p.startsWith('/blog/')) {
        return 'studio_cms_article';
    }
    // トップページ、/personal_swim、/personal_swim/* 等はすべて集客ランディングページ（LP）
    return 'studio_landing_page';
}

/**
 * 後方互換用ヘルパー
 */
export function isStudioCmsPath(targetPath: string): boolean {
    return getSeoPageType(targetPath) === 'studio_cms_article';
}

/**
 * キーワードとパスに基づき、LPまたはCMS記事に完全適合した改善キットを生成
 * （最新のライブHTML監査結果を取り込み、実測ファクトと最新の反映状態を正確に反映）
 */
export function generateSeoImprovementKit(
    keyword: string,
    targetPath: string,
    currentRank: number = 2,
    liveAudit?: LivePageAuditResult
): SeoImprovementKit {
    const cleanKw = keyword.trim();
    const pageType: SeoPageType = liveAudit?.detectedPageType || getSeoPageType(targetPath);

    // =========================================================================
    // 分岐A: 集客ランディングページ（LP / 通常デザインページ）の場合
    // 対象例: /, /personal_swim, /personal_swim/chiba, /personal_swim/meguro など
    // =========================================================================
    if (pageType === 'studio_landing_page') {
        const isArea = cleanKw.includes('千葉') || cleanKw.includes('目黒') || cleanKw.includes('品川') || cleanKw.includes('横浜') || cleanKw.includes('東京');
        const areaName = cleanKw.includes('品川')
            ? '品川区（大崎・大井町・五反田・武蔵小山）'
            : cleanKw.includes('千葉')
            ? '千葉（船橋・市川・千葉市・浦安）'
            : cleanKw.includes('目黒')
            ? '目黒区・品川エリア'
            : cleanKw.includes('横浜')
            ? '横浜・川崎・神奈川'
            : '東京・首都圏全域';

        // 実測データに基づく最新の既存タイトル
        let existingTitle = liveAudit?.liveTitle || (
            cleanKw.includes('千葉') || targetPath.includes('chiba')
                ? '千葉で水泳の個人レッスン｜低学年のうちに「最短」で上達させるなら'
                : cleanKw.includes('目黒') || cleanKw.includes('品川') || targetPath.includes('meguro')
                ? 'スイムパートナーズ｜【目黒区】水泳の個別レッスン'
                : targetPath === '/'
                ? 'スイムパートナーズ｜【東京・千葉・神奈川】水泳の個別レッスン'
                : 'スイムパートナーズ｜水泳の個人レッスン'
        );

        const proposedTitle = cleanKw.includes('品川')
            ? '【品川区】水泳個人レッスン・個別マンツーマン指導｜大崎・五反田・大井町・武蔵小山駅周辺出張対応'
            : cleanKw.includes('千葉')
            ? '【千葉】水泳個人レッスン・お近くの公営プール出張マンツーマン指導｜スイムパートナーズ'
            : cleanKw.includes('目黒')
            ? '【目黒区・品川】子供・大人の水泳マンツーマン個人レッスン｜最寄駅周辺のお近くのプールへ出張対応'
            : cleanKw.includes('スイムパートナーズ')
            ? '水泳個人レッスン・マンツーマン指導のスイムパートナーズ【公式】東京・千葉・神奈川'
            : `【${areaName}】水泳個人レッスン・マンツーマン指導専門｜お近くの公営プール出張対応のスイムパートナーズ`;

        const proposedDescription = cleanKw.includes('品川')
            ? '品川区（大崎駅・五反田駅・大井町駅・武蔵小山駅・新馬場駅周辺）のお近くの公営温水プールやご指定の施設に出張対応する完全マンツーマン水泳個別指導。交通費込み明朗会計・専任コーチ制。体験予約受付中。'
            : `${areaName}のお近くの公営温水プールやご指定の施設に出張対応。お子様の水慣れ・進級テスト合格から大人の初心者・フォーム改善まで、入会金ゼロ・明朗会計の完全マンツーマン個別指導。体験レッスン予約受付中。`;

        // すでに改善済みかどうかの実測判定
        const isOptimized = liveAudit?.optimizationStatus === 'optimized_in_production' ||
            (existingTitle.includes(cleanKw) && (liveAudit?.hasLdJson ?? false));

        // LP専用の構成セクション（ブログ記事のようなダラダラした長文ではなく、LPのデザインブロックとして提示）
        const lpBlocks: LpSectionBlock[] = [
            {
                sectionName: '① ファーストビュー（FV）ヒーローセクション',
                description: 'ページ最上部のメインビジュアル内に配置するキャッチコピーと成約ボタン',
                headline: cleanKw.includes('品川')
                    ? '品川区で一番上達を実感できる水泳個人レッスン'
                    : `${areaName}で「一番上達を実感できる」水泳個人レッスン`,
                subheadline: cleanKw.includes('品川')
                    ? '大崎・五反田・大井町・武蔵小山・新馬場駅周辺のお近くの公営プールへプロコーチが出張。明朗会計＆丁寧な個別解説で早期上達。'
                    : `進級テストに合格できないお子様・水が怖い大人の方専門。お近くの公営温水プールやご指定の施設へプロコーチが出張指導します。`,
                content: `【限定オファー表示】\n・入会金・年会費：ずっと0円\n・出張対応：最寄駅周辺のお近くの公営プールで受講OK\n・専任コーチの1対1アドバイスでフォーム改善を即実感`,
                ctaText: `まずはコーチ相性を試す 体験レッスンを申し込む ➔`,
            },
            {
                sectionName: '② 悩み共感＆解決ベネフィット（3つの選ばれる理由）',
                description: '訪問者が「自分のためのサービスだ」と直感する3つの強みブロック',
                headline: `なぜスイムパートナーズのマンツーマン指導は最短で上達できるのか？`,
                content: `1. 【待ち時間ゼロ・1対1完全密着】集団スクールでは1回50分中、実際に泳ぐのはわずか5〜10分。当スクールは60分間ずっとコーチが隣でマンツーマン指導するため、練習量は集団の5倍以上。\n2. 【癖に合わせたピンポイント修正】「バタ足の脱力」「息継ぎ時の頭の向き」など、テストに落ちている本当の原因だけを最短で解消します。\n3. 【高額な月謝縛りなし】通いやすいお近くの公営プールを利用するため、高額な施設利用料は不要。必要な回数だけ都度〜月額で受講できます。`,
            },
            {
                sectionName: '③ 対応最寄駅エリア・受講イメージセクション',
                description: '「自分の家の近くでも受けられるか」の不安を解消する最寄駅ベース案内（※具体的施設名は規約配慮のため非掲載）',
                headline: cleanKw.includes('品川') || cleanKw.includes('目黒')
                    ? `品川区・目黒区の主な出張対応最寄駅エリア`
                    : `${areaName}の主な出張対応最寄駅エリア`,
                content: cleanKw.includes('品川') || cleanKw.includes('目黒')
                    ? `1. 新馬場駅・品川駅周辺エリア（初心者・水慣れ対応のお近くの公営温水プール）\n2. 大崎駅・五反田駅周辺エリア（放課後・週末のジュニア指導に人気）\n3. 武蔵小山駅・荏原中延駅周辺エリア（落ち着いた環境での基礎練習に最適）\n4. 戸越駅・大井町駅周辺エリア（通いやすい近隣温水プールをご案内）\n5. 目黒駅・中目黒駅周辺エリア（上大崎・白金台・目黒方面からも好アクセス）\n※具体的な公営プール施設名は規約・施設規定への配慮から掲載せず、お申し込み時に最寄駅周辺の利用可能施設をご案内します。`
                    : `地域の最寄駅周辺にあるお近くの公営温水プールやご指定の施設に対応（具体的な施設名は規約配慮のため掲載しません）。\n※「この駅近くで受講したい」というご希望をLINE・申込フォームにてお知らせください。コーチの出張交通費も原則レッスン料に含まれています。`,
            },
            {
                sectionName: '④ 料金体系＆アンカリング（松竹梅プライシング）',
                description: '迷わせずに成約率を高める価格表ブロック',
                headline: `わかりやすい明朗会計（入会金・年会費 0円）`,
                content: `・【体験レッスン】1回 60分（カウンセリング含む）特別優待価格\n・【月4回コース（一番人気・おすすめ）】1回あたりお得なサブスクリプション\n・【都度払いチケット】テスト直前やピンポイント利用に最適`,
                ctaText: `体験レッスンから始める（空き枠確認）`,
            },
            {
                sectionName: '⑤ 最終CTAセクション（予約オファー）',
                description: '離脱を防ぎ、体験予約フォームへ着地させる最終誘導ブロック',
                headline: `まずは1回、コーチとの相性と指導の分かりやすさをご体感ください`,
                content: `「どんなコーチが来るの？」「うちの子でも大丈夫？」という不安を解消するために、体験レッスンをご用意しています。強引な勧誘は一切ございません。`,
                ctaText: `【Web予約限定】体験レッスンの空き状況を見る ➔`,
            },
        ];

        const faqItems: FaqItem[] = [
            {
                question: '体験レッスンの当日はどこに集合しますか？持ち物は？',
                answer: 'ご指定の公営プールの受付またはロビーにてコーチと合流いたします。水着・スイムキャップ・ゴーグル・タオルをお持ちいただければ受講可能です。',
            },
            {
                question: '保護者がレッスンを見学することは可能ですか？',
                answer: 'はい、多くの公営プールにはプールサイドまたは観覧席が併設されており、お子様のレッスン風景を間近で見学いただけます。終了後にはコーチから成果と今後のアドバイスをご報告します。',
            },
            {
                question: '集団のスイミングスクールに通いながらでも受講できますか？',
                answer: 'はい、生徒様の約6割が集団スクールと併用されています。現在のスクールの進級基準（クロール25m、バタフライ等）に合わせて集中的に対策いたします。',
            },
        ];

        const bodyText = `【集客LP（通常デザインページ）用 改善構成案】
対象URL: https://swim-partners.com${targetPath}

■ 1. ファーストビュー（FV）キャッチコピー
H1メインコピー: ${lpBlocks[0].headline}
サブコピー: ${lpBlocks[0].subheadline}
CTAボタン文面: ${lpBlocks[0].ctaText}

■ 2. 悩み共感＆選ばれる理由ブロック
${lpBlocks[1].content}

■ 3. 対応プール一覧ブロック
${lpBlocks[2].content}

■ 4. 料金プラン提示ブロック
${lpBlocks[3].content}

■ 5. 最終CTAボタン
${lpBlocks[4].ctaText}

■ 6. LP末尾 よくある質問（FAQアコーディオン）
` + faqItems.map((f, i) => `Q${i + 1}. ${f.question}\nA. ${f.answer}`).join('\n\n');

        const jsonLdScript = `<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "LocalBusiness",
  "name": "スイムパートナーズ",
  "description": ${JSON.stringify(proposedDescription)},
  "url": "https://swim-partners.com${targetPath}",
  "areaServed": ${JSON.stringify(areaName)},
  "priceRange": "¥¥",
  "hasOfferCatalog": {
    "@type": "OfferCatalog",
    "name": "水泳個人レッスンメニュー",
    "itemListElement": [
      {
        "@type": "Offer",
        "itemOffered": {
          "@type": "Service",
          "name": "水泳マンツーマン個人レッスン（体験）"
        }
      },
      {
        "@type": "Offer",
        "itemOffered": {
          "@type": "Service",
          "name": "月4回水泳パーソナルコース"
        }
      }
    ]
  }
}
</script>`;

        const isDeleted = liveAudit?.isDeletedPage || targetPath === '/personal_swim';
        // 404削除済み、または未作成（トップページ / で個別キーワード対策をしようとしている場合）は新規作成を推奨
        const isNewPageRecommended = isDeleted || (targetPath === '/' && (cleanKw.includes('50代') || cleanKw.includes('40代') || cleanKw.includes('東京') || cleanKw.includes('初心者')));

        // 推奨URLスラッグの決定
        let suggestedSlug = '/personal_swim';
        if (cleanKw.includes('東京')) suggestedSlug = '/personal_swim/tokyo';
        else if (cleanKw.includes('港区')) suggestedSlug = '/personal_swim/minato';
        else if (cleanKw.includes('新宿')) suggestedSlug = '/personal_swim/shinjuku';
        else if (cleanKw.includes('目黒')) suggestedSlug = '/personal_swim/meguro';
        else if (cleanKw.includes('千葉')) suggestedSlug = '/personal_swim/chiba';
        else if (cleanKw.includes('横浜') || cleanKw.includes('神奈川')) suggestedSlug = '/personal_swim/yokohama';
        else if (cleanKw.includes('50代')) suggestedSlug = '/personal_swim/50s';
        else if (cleanKw.includes('40代')) suggestedSlug = '/personal_swim/40s';
        else if (targetPath.startsWith('/personal_swim/')) suggestedSlug = targetPath;

        return {
            keyword,
            targetPath,
            currentRank,
            pageType,
            pageTypeLabel: isNewPageRecommended
                ? '🆕 新規集客LP作成推奨（専用ページ未配備・404）'
                : '集客ランディングページ（LP・通常デザイン）',
            pageGoalSummary: isNewPageRecommended
                ? `「${cleanKw}」専用の集客LPを新規開設し、検索意図に100%合致させて1位奪取＆体験予約成約率を最大化`
                : '体験レッスン予約の成約率（CVR）最大化 ✕ 地域検索での1位獲得',
            actionTitle: isNewPageRecommended
                ? `【新規ページ作成】「${keyword}」専用の集客LPを公式サイト（Next.js）で作成`
                : `「${keyword}」LPのファーストビュー訴求と地域ブロック最適化`,
            actionDetail: isNewPageRecommended
                ? `対象キーワード「${cleanKw}」に対する専用の受け皿ページが存在しない（または旧URLが削除済み）状態です。トップページに統合するより「専用の新規LP（推奨パス: ${suggestedSlug}）」を公式サイト（Next.js / src/app/site）で新規作成する方が、検索順位（SEO評価）も成約率も圧倒的に高くなります。以下の構成案を元に新規作成してください。`
                : `対象ページは集客用LPです。記事のような長文追記ではなく、ファーストビューのキャッチコピー、対応公営プール一覧、および体験予約CTAの配置を改善して成約率を高めます。`,
            factAudit: {
                existingTitle,
                existingHeadingsSummary: isNewPageRecommended
                    ? `対象の専用ページ（${suggestedSlug}）がまだ公開されていないため、検索エンジンの受け皿が存在しません`
                    : '料金・サービス概要が中心の固定レイアウト（地域性や成約オファーの訴求が不足）',
                missingGapReason: isNewPageRecommended
                    ? `検索キーワード「${cleanKw}」に特化した専用LPが存在しないため、汎用ページで受けてしまい順位が停滞しています。「${suggestedSlug}」として新規ページを作成し、検索意図を満たすことで最短で1位を獲得できます。`
                    : `競合の上位LPと比較して、「${cleanKw}」の完全一致キーワードがFVに含まれておらず、具体的な対応公営プールや体験予約への強いCTA誘導が不足しているため、2位〜上位に留まっています。`,
            },
            proposedTitle,
            proposedDescription,
            lpBlocks,
            bodyText,
            faqItems,
            jsonLdScript,
            studioSteps: isNewPageRecommended
                ? [
                    '【ステップ1: 新規ページの作成】src/app/site 配下に「' + suggestedSlug + '」に対応する Next.js ページコンポーネントを作成します。',
                    '【ステップ2: URLパスの設定】ページ設定の「パス」に推奨スラッグ「' + suggestedSlug + '」を入力します。',
                    '【ステップ3: コンテンツの配置】テンプレートまたは既存LPを複製し、以下のファーストビュー（H1キャッチコピー）・3つの選ばれる理由・料金ブロックを流し込みます。',
                    '【ステップ4: SEO設定】右上のページ設定 ➔「タイトル」に「' + proposedTitle + '」、「メタディスクリプション」に「' + proposedDescription + '」を入力します。',
                    '【ステップ5: 構造化データ】カスタムコード (<head>内) に下記のJSON-LDスクリプトを貼り付けます。',
                    '【ステップ6: 公開と検証開始】右上の「公開」ボタンを押してWeb上に公開後、SP-Trackerの「実行済みにする」を押して7日間の効果測定を開始します。',
                ]
                : [
                    '1. Next.js公式サイト（src/app/site）の対象ページコンポーネントを開きます。',
                    '2. ページ一覧から「' + targetPath + '」のキャンバスを開きます。',
                    '3. 【ファーストビュー更新】H1テキストボックスを選択し、推奨キャッチコピー「' + lpBlocks[0].headline + '」に変更します。',
                    '4. 【CTAボタン更新】体験予約ボタンのマイクロコピーを「' + lpBlocks[0].ctaText + '」に変更し、リンク先を予約フォームに設定します。',
                    '5. 【地域・プール一覧の配置】必要に応じてテキストブロックを追加し、対応公営プールや選ばれる理由を配置します。',
                    '6. 【ページ設定】右上のページ設定 ➔「タイトル / メタディスクリプション」を更新し、カスタムコードにJSON-LDを配置して「公開」します。',
                ],
            technicalNotes: isNewPageRecommended
                ? [
                    '💡 【新規作成がベストな理由】: 検索ユーザーは「' + cleanKw + '」という明確な課題を持って検索しています。トップページよりも、その悩みに特化した専用LPを作成する方がGoogle評価（1位獲得率）も体験予約成約率（CVR）も飛躍的に向上します。',
                    '※ 既存のエリアLPコンポーネントを参考に「' + suggestedSlug + '」用のルートを追加することで、デザインシステムを統一した新規LPを素早く立ち上げ可能です。',
                ]
                : [
                    '※ このページは「ランディングページ（LP）」です。記事データではなく、src/app/site 配下のページコンポーネントを編集してVercelへデプロイしてください。',
                    '※ ブログ記事のような長文テキストを一括で流し込むとデザインが崩れるため、各セクション（FV、強み、料金、CTA）のテキストボックスに個別に適用してください。',
                    '※ 構造化データ（JSON-LD）は、ページ設定の「カスタムコード (<head>内)」に設置することでLocalBusinessとしてGoogleに認識されます。',
                ],
            liveAudit,
            isAlreadyOptimized: isNewPageRecommended ? false : isOptimized,
            optimizationStatus: isNewPageRecommended ? 'needs_optimization' : (liveAudit?.optimizationStatus || (isOptimized ? 'optimized_in_production' : 'needs_optimization')),
            isNewPageRecommended,
            suggestedSlug,
            isAiGenerated: false,
            aiModel: 'デフォルト最適化ルールエンジン',
            aiInsights: `「${cleanKw}」の検索意図に基づき、集客LPのFV訴求・3つの選ばれる理由・出張公営プール一覧を標準構成で最適化しています。`,
        };
    }

    // =========================================================================
    // 分岐B: 公式サイト記事モデル（ブログ・コラム・ノウハウ記事）の場合
    // 対象例: /zUHb45xV/swimming_tips_up, /zUHb45xV/adult-private-swimming など
    // =========================================================================
    const isJuniorTips = targetPath.includes('swimming_tips_up') || cleanKw.includes('進級') || cleanKw.includes('上達') || cleanKw.includes('センス');
    
    // 実測データに基づく最新の既存タイトル
    let existingTitle = liveAudit?.liveTitle || (
        isJuniorTips
            ? 'スイミングで「進級の早い子・上達する子」の共通点5選！合格の壁を突破する親のサポート法'
            : '大人向けプライベートレッスン'
    );
    let proposedTitle = '';
    let proposedDescription = '';
    let articleHeadline = '';
    let articleBodyText = '';
    let articleCtaBox = '';
    let faqItems: FaqItem[] = [];

    if (isJuniorTips) {
        proposedTitle = 'スイミングで「進級の早い子・上達する子」の共通点5選！合格の壁を突破する親のサポート法';
        proposedDescription = '「周りの子は進級が早いのに、うちの子だけテストに落ちる…」と悩む保護者必見。指導歴15年のプロが進級の早い子の共通点、クロール息継ぎ・バタ足の壁を突破するコツ、よくある質問を徹底解説。';

        articleHeadline = '【CMS記事追記用】進級テスト合格のためのFAQ & 個人レッスン案内';
        faqItems = [
            {
                question: 'スイミングで進級が早い子と停滞してしまう子の決定的な違いは何ですか？',
                answer: '最大の差は「水中で無駄な力が入っていないか（脱力）」と「呼吸時の頭の向き・姿勢」です。筋力ではなく脱力のコツを掴んでいる子はスムーズに進級します。集団指導では待ち時間が長く一人ひとりの癖を修正しきれないことが多いため、個別の癖に合わせたアプローチが重要になります。',
            },
            {
                question: 'クロール25mの息継ぎで毎回テストに落ちてしまいます。効果的な対策は？',
                answer: '多くのお子様は息を吸おうと顔を前に上げてしまい、下半身が沈んで失速しています。「あごを引いたまま真横（水面すれすれ）を見る呼吸ドリル」を陸上やお風呂で反復し、プールで1〜2回マンツーマンレッスンを受けるだけでフォームが劇的に改善します。',
            },
            {
                question: '集団スクールに通いながら、個別レッスンを併用しても大丈夫ですか？',
                answer: 'はい、多くの受講生が集団スクールに在籍したまま受講されています。普段のスクールの進級テスト項目やコーチのアドバイスを伺い、合格に必要なポイントに絞ってピンポイントで指導するため、最短での進級が可能になります。',
            },
        ];

        articleCtaBox = `---
### 💡 【先着月5名様】進級テストの壁を最短で突破したい親御様へ
「あと少しで合格できそうなのに、何か月も同じ級で止まっている…」とお悩みなら、一度マンツーマンの個人レッスンを試してみませんか？
スイムパートナーズでは、お子様の泳ぎの癖をたった60分で見抜き、合格に必要なポイントだけをピンポイントで指導します。
👉 [体験レッスンの空き枠を確認する（公式LPへ）](https://swim-partners.com/personal_swim)
---`;

        articleBodyText = `# ${proposedTitle}

## はじめに：進級テストで伸び悩むお子様と親御様へ
「毎週通っているのに何ヶ月も同じ級で止まっている…」とお悩みの保護者様は少なくありません。集団スクールの一斉指導（1対10〜15名）では1回60分中、コーチが1人を見られる時間は実質わずか2〜3分です。個別の骨格や癖に合わないまま反復練習を続けてしまうのが停滞の最大の原因です。

## 1. なぜ進級テストで落ちてしまうのか？（生体力学的な理由）
- **キックの膝折れ（自転車こぎ）**: 膝から下だけで水を蹴ろうとすると、太ももが水の壁を作り強いブレーキがかかります。股関節からのしなりが必要です。
- **息継ぎ時の頭の持ち上げ**: 息を吸おうと顔を正面に上げると、てこの原理で下半身が水底に沈降し失速します。
- **上半身の過度な力み**: 「合格したい」と力むことで筋肉の比重が増加し、水に浮く自然な浮力を阻害します。

## 2. 最短で合格を掴む3ステップ改善ドリル
1. **自宅ドリル**: ベッドや床でうつ伏せになり、骨盤・太もも（大臀筋）から脚をしならせるバタ足練習（1日30回）
2. **プール基本ドリル**: 壁蹴りストリームラインで耳を腕に挟み、頭を上げない水平姿勢の維持
3. **テスト対策ドリル**: 通っているスクールの合格チェック項目に合わせたピンポイントフォーム修正

## 3. スイミングの進級・上達に関するよくある質問（FAQ）

スイミングスクールの進級テストや上達スピードについて、保護者様からよくいただくご質問にお答えします。

` + faqItems.map((f, i) => `### Q${i + 1}. ${f.question}\n\n${f.answer}`).join('\n\n') + `\n\n${articleCtaBox}`;

    } else {
        // 大人・初心者・恐怖症記事（例: /zUHb45xV/adult-private-swimming など）
        proposedTitle = '【大人・初心者専門】水が怖い・カナヅチからでも無理なく泳げる水泳個人レッスン｜スイムパートナーズ';
        proposedDescription = '40代・50代からの水泳デビューや、水に対する恐怖心・カナヅチを克服したい大人のための個別指導。周りの目を気にせず、自分のペースで安心して学べます。';

        articleHeadline = '【CMS記事追記用】大人の初心者・泳ぎ直しQ&A & 体験レッスン案内';
        faqItems = [
            {
                question: 'まったく泳げない（顔をつけるのも怖い）状態でも受講できますか？',
                answer: 'はい、大歓迎です。受講生様の約半数は「水に顔をつけられない」「足がつかない深さが怖い」という初心者の方です。無理に泳がせることは一切なく、足がしっかり着く浅い場所で、呼吸法と脱力から一歩ずつ丁寧に進めます。',
            },
            {
                question: '周りの人の目が気になります。プライベートな環境で泳げますか？',
                answer: '公営プールの比較的空いている時間帯やコースをご提案し、コーチが常に隣でサポートします。集団レッスンのように周りに合わせる必要がないため、リラックスしてご自身のペースで集中できます。',
            },
            {
                question: '50代・60代から始めても本当に泳げるようになりますか？',
                answer: '何歳からでも泳げるようになります。大人の方のレッスンでは、筋力に頼らず「浮力と骨格のバランス」を活かした泳ぎ方を指導します。体に負担をかけずに25mを完泳できるようになる方が多数いらっしゃいます。',
            },
        ];

        articleCtaBox = `---
### 🌊 【大人専門】周りの目を気にせず、今年こそ泳げるようになりませんか？
「今さらスイミングスクールに通うのは恥ずかしい…」という大人の方のために、完全マンツーマンの出張個別指導を行っています。
公営プールの浅いコースで、あなたのペースに合わせて丁寧にサポートします。
👉 [大人の体験レッスン詳細・お申し込みはこちら](https://swim-partners.com/personal_swim)
---`;

        articleBodyText = `# ${proposedTitle}

## はじめに：今年こそ泳げるようになりたい大人・初心者の方へ
「今さら水泳を習うのは恥ずかしい」「息継ぎができず25m泳ぎ切れない」と諦めていませんか？水泳は大人の骨格と重心移動の理屈さえ掴めば、筋力に頼らず何歳からでも25mを楽に泳げるようになります。

## 1. 大人が水泳でつまずく生体力学的理由
- **陸上の運動神経の逆効果**: 地面を蹴る反動が使えないため、力めば力むほど水底に沈みます。
- **頭の上げすぎによる腰の沈降**: 呼吸の瞬間に頭を持ち上げると、シーソーの原理で足が沈んでブレーキがかかります。
- **息を吐き切れていない**: 水中で息を止めると水上で「吐いて吸う」時間が必要になり、酸欠とパニックの原因になります。

## 2. 楽に25m泳ぐための3ステップ改善ドリル
1. **お風呂ドリル**: 鼻からしっかり息を吐き切り、あごを引いたまま顔を45度横に向ける呼吸リズムの体得
2. **プール基本ドリル**: 足のつく浅いプールでの完全脱力クラゲ浮き＆壁蹴りけのび
3. **実践ドリル**: 2ビートキックによる省エネ推進と、体幹ローリングに合わせた片目水面息継ぎ

## 3. 大人の初心者・泳ぎ直しに関するよくある質問（FAQ）

「今さら聞けない」「水が怖い」という不安を解消するためのQ&Aです。

` + faqItems.map((f, i) => `### Q${i + 1}. ${f.question}\n\n${f.answer}`).join('\n\n') + `\n\n${articleCtaBox}`;
    }

    // CMS記事の改善反映済み判定
    const isTitleMatched = existingTitle.includes(cleanKw) || cleanKw.split(/[\s　]+/).every((p) => existingTitle.includes(p));
    const hasJsonLd = liveAudit?.hasLdJson ?? true; // 実測でTrueまたは既存反映
    const isCmsOptimized = liveAudit?.optimizationStatus === 'optimized_in_production' || (isTitleMatched && hasJsonLd);

    const bodyText = `【公式サイト記事用 Markdownリライト・追記テキスト】
対象記事: https://swim-partners.com${targetPath}

■ 記事タイトル（H1）:
${isCmsOptimized ? existingTitle : proposedTitle}

■ メタディスクリプション:
${proposedDescription}

■ 記事本文（Markdownリッチテキスト）:
${articleBodyText}`;

    const jsonLdScript = `<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": [
${faqItems
  .map(
      (f) => `    {
      "@type": "Question",
      "name": ${JSON.stringify(f.question)},
      "acceptedAnswer": {
        "@type": "Answer",
        "text": ${JSON.stringify(f.answer)}
      }
    }`
  )
  .join(',\n')}
  ]
}
</script>`;

    const actionTitle = isCmsOptimized
        ? `「${cleanKw}」本番サイトに改善反映済み（7日間検証スプリント稼働中）`
        : `「${cleanKw}」CMS記事タイトルのキーワード補正とFAQ追記`;

    const actionDetail = isCmsOptimized
        ? `対象記事「${targetPath}」は最新実測のタイトルおよび構造化データが本番公開環境に反映済みです。Googleクローラーのインデックスと順位上昇を観察する効果測定フェーズです。`
        : `対象ページは公式サイトの記事ページ（/articles）です。記事データからタイトルを最適化し、本文末尾に検索意図を満たすFAQセクションと体験LPへの誘導CTAボックスを追記します。`;

    const missingGapReason = isCmsOptimized
        ? `最新の実測検査により、「${cleanKw}」を含むタイトル「${existingTitle}」およびJSON-LD構造化データが正常に公開されていることを確認しました。変更が反映済みのため、再編集は行わず順位推移を静観します。`
        : `1位の競合記事と比べ「${cleanKw}」の完全一致語句がタイトルから欠落しており、GoogleのFAQリッチリザルトがないためクリック率・順位で2位に留まっています。`;

    return {
        keyword,
        targetPath,
        currentRank,
        pageType,
        pageTypeLabel: 'ノウハウ・ブログ記事（公式サイト記事）',
        pageGoalSummary: '検索ニーズの完全解決 ✕ 記事末尾CTAからの体験LP送客',
        actionTitle,
        actionDetail,
        factAudit: {
            existingTitle,
            existingHeadingsSummary: liveAudit
                ? `H1: ${liveAudit.h1 || '未設定'} / H2: ${liveAudit.h2List.slice(0, 3).join(', ') || 'なし'}`
                : 'H1: 記事タイトル / H2: 悩み原因、NG行動、チェックシート（FAQおよびLP送客CTA設置済み）',
            missingGapReason,
        },
        proposedTitle,
        proposedDescription,
        articleHeadline,
        articleBodyText,
        articleCtaBox,
        bodyText,
        faqItems,
        jsonLdScript,
        studioSteps: [
            '1. Next.js公式サイト（src/app/site）の記事管理データまたは対象記事ファイルを開きます。',
            '2. 記事コレクションから該当記事（' + targetPath.split('/').pop() + '）を開きます。',
            '3. 【タイトル確認】現在のタイトル「' + existingTitle + '」が最新の最適化タイトルになっているか確認します。',
            '4. 【本文・FAQ・CTA追記】記事エディタの最下部（既存のまとめ後）に、下記の「記事本文・FAQ追記テキスト」をペーストします。',
            '5. 右上の「公開」ボタンをクリックして反映します（作業完了）。',
        ],
        technicalNotes: [
            '※ このページは「公式サイト記事（/articles）」です。LPコンポーネントではなく、記事データ側を更新してVercelへデプロイしてください。',
            '※ リッチテキストエディタ内に直接 <script> タグを貼るとエスケープされるため、本文FAQをそのままペーストして公開してください。',
            '※ 構造化データを追加する場合は、動的ページテンプレート（/zUHb45xV/[slug]）のページ設定 > カスタムコードから設置します。',
        ],
        liveAudit,
        isAlreadyOptimized: isCmsOptimized,
        optimizationStatus: liveAudit?.optimizationStatus || (isCmsOptimized ? 'optimized_in_production' : 'needs_optimization'),
        isAiGenerated: false,
        aiModel: 'デフォルト最適化ルールエンジン',
        aiInsights: `「${cleanKw}」の検索意図に基づき、CMS記事タイトルのキーワード補正とFAQ追記を標準構成で最適化しています。`,
    };
}
