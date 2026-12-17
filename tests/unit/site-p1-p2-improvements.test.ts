import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { resolveLegacyStudioRedirect } from '../../src/lib/site/legacy-redirects';

function runTests() {
  // 1. 旧 /personal_swim 404 をトップページへ 301 正規化すること（エリアLPは維持）
  assert.equal(
    resolveLegacyStudioRedirect('/personal_swim'),
    '/',
    '/personal_swim はトップへリダイレクトすること'
  );
  assert.equal(
    resolveLegacyStudioRedirect('/personal_swim/'),
    '/',
    '/personal_swim/（末尾スラッシュ付き）もトップへリダイレクトすること'
  );
  assert.equal(
    resolveLegacyStudioRedirect('/personal_swim/chiba'),
    null,
    '/personal_swim/chiba などのエリアLPはリダイレクトしないこと'
  );
  assert.equal(
    resolveLegacyStudioRedirect('/zUHb45xV/swimming_tips_up'),
    '/articles/swimming_tips_up',
    '旧 /zUHb45xV/* 記事パスは /articles/* へ 301 統合すること'
  );

  // 2. /course-price ファーストビューCTAの回帰確認
  const coursePriceSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/site/course-price/page.tsx'),
    'utf8'
  );
  assert.ok(
    coursePriceSource.includes('/trial?pos=price_hero'),
    '/course-price のファーストビューに体験予約CTAが存在すること'
  );
  assert.ok(
    coursePriceSource.includes("pos: 'hero'") && coursePriceSource.includes("page: '/course-price'"),
    '/course-price のファーストビューにLINE相談CTAが存在すること'
  );

  // 3. /swimmingcoach ファーストビューCTAの回帰確認
  const coachSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/site/swimmingcoach/page.tsx'),
    'utf8'
  );
  assert.ok(
    coachSource.includes('/trial?pos=coach_hero'),
    '/swimmingcoach のファーストビューに体験予約CTAが存在すること'
  );
  assert.ok(
    coachSource.includes("pos: 'hero'") && coachSource.includes("page: '/swimmingcoach'"),
    '/swimmingcoach のファーストビューにLINE相談CTAが存在すること'
  );

  // 4. 記事詳細ページ内のエリアLP・大人LP・体験予約送客カード回帰確認
  const articleDetailSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/site/articles/[slug]/page.tsx'),
    'utf8'
  );
  assert.ok(
    articleDetailSource.includes('/personal_swim/tokyo'),
    '記事詳細ページにエリア別LPへのクイックリンクが存在すること'
  );
  assert.ok(
    articleDetailSource.includes('/adult/tokyo-minato-shibuya-shinagawa-meguro'),
    '記事詳細ページに大人向けLPへの誘導が存在すること'
  );
  assert.ok(
    articleDetailSource.includes('/trial?pos=article_inline'),
    '記事詳細ページに記事内体験予約CTAが存在すること'
  );

  console.log('✅ All P1/P2 site optimization & redirect tests passed!');
}

runTests();
