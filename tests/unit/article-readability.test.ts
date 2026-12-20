import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
    prepareArticleForReading,
    splitArticleHtmlForMidCta,
} from '../../src/lib/site/article-html';

function runTests() {
    // 1. H2見出しへの id 自動付与・TOC抽出・HTMLエンティティデコード・.not-prose除外
    const headingHtml = [
        '<p>導入文です。</p>',
        '<h2><span>Q&amp;A</span> &lt;基礎&gt; &quot;練習&quot;&#39;s&nbsp;コツ</h2>',
        '<p>解説1</p>',
        '<div class="not-prose bg-slate-50"><h2>CTA内の見出しは除外</h2></div>',
        '<h2 id="old-id">次のステップ</h2>',
        '<p>解説2</p>',
    ].join('');
    const headingResult = prepareArticleForReading(headingHtml);
    assert.deepEqual(headingResult.tocItems, [
        { id: 'sec-1', text: 'Q&A <基礎> "練習"\'s コツ' },
        { id: 'sec-2', text: '次のステップ' },
    ]);
    assert.ok(
        headingResult.html.includes('<h2 id="sec-1">'),
        '1つ目のH2に id="sec-1" が付与されること'
    );
    assert.ok(
        headingResult.html.includes('<h2 id="sec-2">次のステップ</h2>'),
        '既存id属性があっても id="sec-2" に統一されること'
    );
    assert.ok(
        !headingResult.html.includes('id="old-id"'),
        '既存id属性が置換されていること'
    );
    assert.ok(
        headingResult.html.includes('<div class="not-prose bg-slate-50"><h2>CTA内の見出しは除外</h2></div>'),
        '.not-prose 内のH2はid付与・TOC抽出の対象外であること'
    );

    // 2. 重複静的目次の除去（リンクなしは除去、リンクありは維持）
    const staticTocHtml = [
        '<p>この記事の概要です。</p>',
        '<p><strong>目次</strong></p>',
        '<ul><li>1. 基礎</li><li>2. 実践</li></ul>',
        '<h2>1. 基礎</h2><p>本文1</p>',
        '<h2>2. 実践</h2><p>本文2</p>',
    ].join('');
    const staticTocResult = prepareArticleForReading(staticTocHtml);
    assert.ok(
        !staticTocResult.html.includes('<strong>目次</strong>'),
        'リンクなしの静的目次が除去されること'
    );
    assert.ok(
        staticTocResult.html.includes('この記事の概要です。'),
        '静的目次より前の導入文は維持されること'
    );
    assert.equal(staticTocResult.tocItems.length, 2);

    const linkedTocHtml = [
        '<p><strong>目次</strong></p>',
        '<ul><li><a href="#custom">カスタム項目</a></li></ul>',
        '<h2>見出し1</h2><p>本文</p>',
    ].join('');
    const linkedTocResult = prepareArticleForReading(linkedTocHtml);
    assert.ok(
        linkedTocResult.html.includes('href="#custom"'),
        'リンク付き目次は安全のため維持されること'
    );

    // 3. 重複FAQ本文の除去（hasStructuredFaq=true かつ末尾のみ）
    const trailingFaqHtml = [
        '<h2>1. 息継ぎの基礎</h2><p>解説</p>',
        '<h2>よくある質問</h2>',
        '<h3>Q. 息が苦しいです</h3><p>A. 水中で吐ききりましょう。</p>',
    ].join('');
    const faqRemoved = prepareArticleForReading(trailingFaqHtml, { hasStructuredFaq: true });
    assert.ok(!faqRemoved.html.includes('よくある質問'), '末尾の重複FAQ見出しが除去されること');
    assert.ok(!faqRemoved.html.includes('息が苦しいです'), '末尾の重複FAQ本文が除去されること');
    assert.deepEqual(faqRemoved.tocItems, [{ id: 'sec-1', text: '1. 息継ぎの基礎' }]);

    const faqKeptWhenNoStructured = prepareArticleForReading(trailingFaqHtml, {
        hasStructuredFaq: false,
    });
    assert.ok(
        faqKeptWhenNoStructured.html.includes('よくある質問'),
        'hasStructuredFaq=false の場合はFAQ本文が残ること'
    );

    const faqH3Html = [
        '<h2>1. 練習方法</h2><p>解説</p>',
        '<h3>よくあるご質問（FAQ）</h3>',
        '<p>Q. 泳げなくても大丈夫ですか？ A. はい、大丈夫です。</p>',
    ].join('');
    const faqH3Removed = prepareArticleForReading(faqH3Html, { hasStructuredFaq: true });
    assert.ok(!faqH3Removed.html.includes('よくあるご質問'), 'H3の末尾重複FAQも除去されること');

    const middleFaqHtml = [
        '<h2>1. 導入</h2><p>解説</p>',
        '<h2>よくある質問（FAQ）</h2><h3>Q1. 質問1</h3><p>A1. 回答1</p>',
        '<h2>まとめ：原因がわかれば、息継ぎは少しずつ安定していきます</h2><p>最後のまとめ</p>',
    ].join('');
    const middleFaqResult = prepareArticleForReading(middleFaqHtml, { hasStructuredFaq: true });
    assert.ok(
        !middleFaqResult.html.includes('よくある質問（FAQ）') &&
            !middleFaqResult.html.includes('Q1. 質問1'),
        '後ろに同レベルのまとめ見出しが続く場合もFAQセクションのみ除去されること'
    );
    assert.ok(
        middleFaqResult.html.includes('1. 導入') &&
            middleFaqResult.html.includes('まとめ：原因がわかれば、息継ぎは少しずつ安定していきます') &&
            middleFaqResult.html.includes('最後のまとめ'),
        'FAQより前の本文と後続のまとめセクションは保持されること'
    );
    assert.deepEqual(middleFaqResult.tocItems, [
        { id: 'sec-1', text: '1. 導入' },
        { id: 'sec-2', text: 'まとめ：原因がわかれば、息継ぎは少しずつ安定していきます' },
    ]);

    const faqBeforeNotProseHtml = [
        '<h2>1. 導入</h2><p>解説</p>',
        '<h2>よくある質問</h2><p>Q. 重複テキスト</p>',
        '<div class="not-prose"><a href="/trial?pos=article_end">体験申込</a></div>',
    ].join('');
    const faqBeforeNotProseResult = prepareArticleForReading(faqBeforeNotProseHtml, {
        hasStructuredFaq: true,
    });
    assert.ok(!faqBeforeNotProseResult.html.includes('重複テキスト'), '重複FAQだけ除去されること');
    assert.ok(
        faqBeforeNotProseResult.html.includes('class="not-prose"'),
        '後続の .not-prose ブロックは保持されること'
    );

    // 4. 裸 <table> のラップ＆既存 overflow-x-auto へのクラス付与＆二重ラップ防止
    const tableHtml = [
        '<h2>比較表</h2>',
        '<table><thead><tr><th>項目</th><th>内容</th></tr></thead><tbody><tr><td>料金</td><td>0円</td></tr></tbody></table>',
        '<div class="overflow-x-auto my-5"><table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table></div>',
        '<div class="sp-table-scroll"><table><thead><tr><th>B</th></tr></thead><tbody><tr><td>2</td></tr></tbody></table></div>',
        '<div class="not-prose"><table><tbody><tr><td>除外</td></tr></tbody></table></div>',
        '<div class="overflow-x-auto"><button>横スクロールタブ</button></div>',
    ].join('');
    const tableResult = prepareArticleForReading(tableHtml);
    assert.ok(
        tableResult.html.includes('<div class="sp-table-scroll"><table><thead><tr><th>項目</th>'),
        '裸tableが <div class="sp-table-scroll"> でラップされること'
    );
    assert.ok(
        tableResult.html.includes('<div class="overflow-x-auto my-5 sp-table-scroll"><table>'),
        '既存 overflow-x-auto テーブルラッパーに sp-table-scroll クラスが追加されること'
    );
    assert.equal(
        (tableResult.html.match(/sp-table-scroll/g) ?? []).length,
        3,
        '裸table・既存overflow-x-auto・既存sp-table-scrollの3箇所のみ付与され二重ラップや非tableへの誤付与がないこと'
    );
    assert.ok(
        tableResult.html.includes('<div class="not-prose"><table><tbody><tr><td>除外</td></tr></tbody></table></div>'),
        '.not-prose 内のtableはラップされないこと'
    );

    // 5. 読了目安時間 calculation（HTMLタグ除去後 ÷ 500 切り上げ、最小1分）
    assert.equal(prepareArticleForReading('').readingMinutes, 1, '空文字でも最小1分になること');
    const exact500 = `<p><strong>${'あ'.repeat(500)}</strong></p>`;
    assert.equal(prepareArticleForReading(exact500).readingMinutes, 1, '500文字は1分になること');
    const over500 = `<p>${'あ'.repeat(501)}</p>`;
    assert.equal(prepareArticleForReading(over500).readingMinutes, 2, '501文字は2分になること');
    const tagHeavy = `<div class="${'x'.repeat(2000)}"><p>短い本文</p></div>`;
    assert.equal(
        prepareArticleForReading(tagHeavy).readingMinutes,
        1,
        'HTMLタグ・属性長は読了時間に含めないこと'
    );

    // 6. hasInlineMidCta 判定
    assert.equal(
        prepareArticleForReading('<p>通常記事</p>').hasInlineMidCta,
        false,
        'pos=article_mid を含まない場合は false になること'
    );
    assert.equal(
        prepareArticleForReading('<p>記事</p><a href="/trial?pos=article_mid_trial">体験</a>').hasInlineMidCta,
        true,
        'pos=article_mid を含む場合は true になること'
    );

    // 7. 外側単一ラッパー付きHTMLでの整合性と splitArticleHtmlForMidCta 連携
    const wrappedHtml = [
        '<div class="article-content space-y-5">',
        '<p><strong>目次</strong></p><ul><li>A</li><li>B</li></ul>',
        '<h2>A</h2><p>本文A</p>',
        '<h2>B</h2><p>本文B</p>',
        '</div>',
    ].join('');
    const wrappedPrepared = prepareArticleForReading(wrappedHtml);
    assert.equal(wrappedPrepared.tocItems.length, 2);
    assert.ok(wrappedPrepared.html.startsWith('<div class="article-content space-y-5">'));
    assert.ok(wrappedPrepared.html.endsWith('</div>'));
    const wrappedSplit = splitArticleHtmlForMidCta(wrappedPrepared.html);
    assert.ok(wrappedSplit.secondHalfHtml !== null, '整形後HTMLも安全に前後分割できること');
    assert.ok(wrappedSplit.firstHalfHtml.includes('id="sec-1"'));
    assert.ok(wrappedSplit.secondHalfHtml.includes('id="sec-2"'));

    // 8. ページ・コンポーネント統合の静的チェック
    const pageSrc = fs.readFileSync(
        path.resolve(__dirname, '../../src/app/site/articles/[slug]/page.tsx'),
        'utf8'
    );
    assert.ok(pageSrc.includes('sp-article-prose'), '記事本文に sp-article-prose クラスが使われていること');
    assert.ok(!pageSrc.includes('prose prose-slate'), '無効だった prose prose-slate が除去されていること');
    assert.ok(pageSrc.includes('ArticleToc'), 'ArticleToc が組み込まれていること');
    assert.ok(pageSrc.includes('ReadingProgressBar'), 'ReadingProgressBar が組み込まれていること');
    assert.ok(pageSrc.includes('prepareArticleForReading'), 'prepareArticleForReading が呼ばれていること');
    assert.ok(pageSrc.includes('showAutoMidCta'), '中盤CTAの二重表示抑止があること');

    console.log('✅ All article-readability unit tests passed!');
}

runTests();
