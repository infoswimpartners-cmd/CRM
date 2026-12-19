import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { splitArticleHtmlForMidCta } from '../../src/lib/site/article-html';
import { classifyCtaTarget } from '../../src/lib/site/engagement-tracking';

function runTests() {
    // 1. 記事HTML分割ヘルパー: H2が2つ以上ある場合は中間H2直前で分割し、結合で原文と完全一致すること
    const h2Html =
        '<h2>1. 息継ぎの基礎</h2><p>本文1</p><h2>2. 実践ドリル</h2><p>本文2</p><h2>3. まとめ</h2><p>本文3</p>';
    const h2Split = splitArticleHtmlForMidCta(h2Html);
    assert.ok(h2Split.secondHalfHtml !== null, 'H2が複数ある記事は前後分割されること');
    assert.equal(
        h2Split.firstHalfHtml + h2Split.secondHalfHtml,
        h2Html,
        '分割後の結合結果が元の記事HTMLと1文字も違わず一致すること'
    );
    assert.ok(
        h2Split.secondHalfHtml.startsWith('<h2>2. 実践ドリル</h2>'),
        '中間H2の直前で分割されること'
    );

    // 2. H2が1つ・H3が複数の場合（例: クロール息継ぎ記事）
    const h3Html =
        '<h2>息継ぎで苦しくなる理由</h2><p>導入文</p><h3>1. 水中で吐ききる</h3><p>解説1</p><h3>2. こめかみを乗せる</h3><p>解説2</p>';
    const h3Split = splitArticleHtmlForMidCta(h3Html);
    assert.ok(h3Split.secondHalfHtml !== null, 'H2が1つでもH3が2つ以上あれば分割されること');
    assert.equal(
        h3Split.firstHalfHtml + h3Split.secondHalfHtml,
        h3Html,
        'H3分割後も元の記事HTMLと完全一致すること'
    );
    assert.ok(
        h3Split.secondHalfHtml.startsWith('<h3>2. こめかみを乗せる</h3>'),
        '2つ目のH3直前で分割されること'
    );

    // 3. 外側に <div class="article-content space-y-5"> ラッパーがあるDB記事HTMLでもタグバランスを崩さず分割すること
    const wrappedHtml =
        '<div class="article-content space-y-5"><h2>結論</h2><p>導入</p><h2>練習法</h2><p>詳細</p></div>';
    const wrappedSplit = splitArticleHtmlForMidCta(wrappedHtml);
    assert.ok(wrappedSplit.secondHalfHtml !== null, 'ラッパー付き記事HTMLも分割されること');
    assert.equal(
        wrappedSplit.firstHalfHtml,
        '<div class="article-content space-y-5"><h2>結論</h2><p>導入</p></div>',
        '前半HTMLが正しく閉じタグで完結していること'
    );
    assert.equal(
        wrappedSplit.secondHalfHtml,
        '<div class="article-content space-y-5"><h2>練習法</h2><p>詳細</p></div>',
        '後半HTMLも同一ラッパーで完結していること'
    );

    // 4. 極端に短い記事（段落1つ）は分割しないこと
    const shortHtml = '<p>短いお知らせのみです。</p>';
    const shortSplit = splitArticleHtmlForMidCta(shortHtml);
    assert.equal(shortSplit.firstHalfHtml, shortHtml);
    assert.equal(shortSplit.secondHalfHtml, null);

    // 4. GA4 cta_click 用の classifyCtaTarget が /trial の pos クエリを抽出すること
    const trialMid = classifyCtaTarget('/trial?pos=article_mid_trial&from=crawl-breathing');
    assert.deepEqual(trialMid, {
        ctaType: 'trial_form',
        destination: '/trial',
        posFromQuery: 'article_mid_trial',
    });

    const lineBelowFv = classifyCtaTarget('/go/line?type=inquiry&pos=top_below_fv_line&page=%2F');
    assert.deepEqual(lineBelowFv, {
        ctaType: 'line',
        destination: '/go/line',
        posFromQuery: 'top_below_fv_line',
    });

    // 5. トップページ・記事ページに必須の設置場所ID・要件文言が含まれること
    const topPageSrc = fs.readFileSync(
        path.resolve(__dirname, '../../src/app/site/page.tsx'),
        'utf8'
    );
    assert.ok(topPageSrc.includes('TopBelowFvChoiceSection'), 'トップFV直下に2択ブロックがあること');
    assert.ok(topPageSrc.includes('top_below_fv_trial'), 'トップFV直下の体験申込posがあること');
    assert.ok(topPageSrc.includes('top_below_fv_line'), 'トップFV直下のLINE相談posがあること');
    assert.ok(topPageSrc.includes('top_hero_trial'), 'トップFV内の体験申込posがあること');

    const articlePageSrc = fs.readFileSync(
        path.resolve(__dirname, '../../src/app/site/articles/[slug]/page.tsx'),
        'utf8'
    );
    assert.ok(articlePageSrc.includes('article_mid_trial'), '記事本文中の体験誘導posがあること');
    assert.ok(articlePageSrc.includes('article_end_trial'), '記事本文末尾の体験誘導posがあること');
    assert.ok(articlePageSrc.includes('article_bottom'), '記事最下部CTAのposプレフィックスがあること');

    const articleBlockSrc = fs.readFileSync(
        path.resolve(__dirname, '../../src/components/site/ArticleTrialCtaBlock.tsx'),
        'utf8'
    );
    assert.ok(articleBlockSrc.includes('入会金0円'), '入会金0円が明記されていること');
    assert.ok(articleBlockSrc.includes('日程未定でもOK'), '日程未定可が明記されていること');

    console.log('✅ All article-top-trial-cta unit tests passed!');
}

runTests();
