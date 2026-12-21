import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { containsConcretePoolName } from '../../src/lib/area-seo-audit';
import { COMMON_FEATURED_FAQS, FAQ_CATEGORIES } from '../../src/lib/site/site-data';

function runTests() {
  // 1. public/llms.txt の最新化・直リンクゼロ・コンプライアンス検証
  const llmsPath = path.resolve(__dirname, '../../public/llms.txt');
  const llms = fs.readFileSync(llmsPath, 'utf8');

  assert.ok(llms.includes('全32エリア・6都府県'), 'llms.txt が全32エリア・6都府県へ更新されていること');
  assert.ok(llms.includes('兵庫県'), 'llms.txt に兵庫県が含まれること');
  for (const slug of ['chiyoda', 'arakawa', 'matsudo', 'ibaraki', 'kobe']) {
    assert.ok(llms.includes(`/personal_swim/${slug}`), `llms.txt に新規商圏 ${slug} が含まれること`);
  }
  assert.ok(
    llms.includes('https://swim-partners.com/go/line?type=inquiry&pos=llms_txt&page=/llms.txt'),
    'llms.txt の公式LINEリンクが /go/line 計測経由になっていること'
  );
  assert.equal(llms.includes('lin.ee'), false, 'llms.txt に lin.ee 直リンクが残っていないこと');
  assert.deepEqual(
    containsConcretePoolName(llms),
    [],
    'llms.txt に具体的な公営プール施設名が含まれないこと'
  );

  // 2. GSC機会クエリ5件に対応する FAQ 構造化データ補強の検証
  const allFaqs = FAQ_CATEGORIES.flatMap((c) => c.items);
  const allFaqText = allFaqs.map((f) => `${f.question} ${f.answer}`).join(' ');
  for (const keyword of ['センスのある子', 'イトマン', 'バタ足', 'あおり足', '平泳ぎのキック']) {
    assert.ok(
      allFaqText.includes(keyword),
      `FAQ_CATEGORIES に機会クエリ語句「${keyword}」が含まれていること`
    );
  }
  assert.deepEqual(
    containsConcretePoolName(allFaqText),
    [],
    '全FAQ項目に具体的な公営プール施設名が含まれないこと'
  );

  // 3. COMMON_FEATURED_FAQS の既存参照（FAQ_CATEGORIES[2].items[2]）が壊れていないこと
  assert.equal(COMMON_FEATURED_FAQS.length, 7, 'COMMON_FEATURED_FAQS は全7問を維持すること');
  assert.ok(
    COMMON_FEATURED_FAQS[6].answer.includes('キャンセル'),
    'COMMON_FEATURED_FAQS[6] がキャンセル規定の回答を参照し続けていること'
  );

  // 4. safety カテゴリの対応エリアに兵庫が同期されていること
  const safetyCat = FAQ_CATEGORIES.find((c) => c.id === 'safety');
  assert.ok(safetyCat?.items[0].answer.includes('兵庫'), 'safetyカテゴリ1問目に兵庫が含まれること');

  // 5. /faq ページが FAQ_CATEGORIES.flatMap で JSON-LD FAQPage を生成していること
  const faqPageSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/site/faq/page.tsx'),
    'utf8'
  );
  assert.ok(
    faqPageSource.includes("'@type': 'FAQPage'") && faqPageSource.includes('FAQ_CATEGORIES.flatMap'),
    '/faq が FAQ_CATEGORIES から FAQPage JSON-LD を自動出力していること'
  );

  console.log('✅ All AIO llms.txt & query FAQ tests passed!');
}

runTests();
