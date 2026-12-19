import assert from 'node:assert/strict';
import {
    classifyAudience,
    selectRelatedArticles,
    type RelatedArticleCandidate,
} from '../../src/lib/site/related-articles';

const sampleArticles: RelatedArticleCandidate[] = [
    {
        slug: 'swimming_tips_up',
        title: 'スイミングでセンスのある子・進級が早い子の共通点5選｜上達するサポート法',
        categorySlug: 'blog',
        tags: ['private-lesson', 'elementary', '25m-complete', 'junior', 'breaststroke'],
        thumbnailUrl: '/images/site/articles/junior-level-up.png',
        publishedAt: '2025-09-07T09:00:00+00:00',
    },
    {
        slug: 'tokyo-english-swimming-kids-guide',
        title: '英語×水泳マンツーマン指導ガイド（東京・横浜）',
        categorySlug: 'guide',
        tags: ['english-swim', 'elementary', 'junior'],
        thumbnailUrl: '/images/site/articles/en-1.png',
        publishedAt: '2026-12-16T09:00:00+09:00',
    },
    {
        slug: 'english-swim-beginners-tpr-guide',
        title: '子ども英語水泳のTPR指導とは',
        categorySlug: 'guide',
        tags: ['english-swim', 'beginner', 'elementary'],
        thumbnailUrl: '/images/site/articles/en-2.png',
        publishedAt: '2026-12-16T08:30:00+09:00',
    },
    {
        slug: 'adult-swimming-breathing-tips',
        title: '大人のクロール息継ぎのコツ｜沈まず楽に吸える3つのステップ',
        categorySlug: 'blog',
        tags: ['private-lesson', 'adult', 'beginner', '25m-complete', 'form-improvement'],
        thumbnailUrl: '/images/site/articles/adult-private-swim.png',
        publishedAt: '2026-12-02T19:47:48+00:00',
    },
    {
        slug: 'adult-private-swimming',
        title: '【大人初心者】泳げない・水が怖い方の水泳個人レッスン',
        categorySlug: 'blog',
        tags: ['private-lesson', 'adult', 'beginner', '25m-complete', 'breaststroke'],
        thumbnailUrl: '/images/site/articles/adult-2.png',
        publishedAt: '2026-01-20T09:00:00+00:00',
    },
    {
        slug: 'adult-water-phobia-beginner-class',
        title: '大人のカナヅチ・水恐怖症でも安心｜泳げるようになる始め方',
        categorySlug: 'blog',
        tags: ['private-lesson', 'adult', 'beginner', 'elementary', '25m-complete'],
        thumbnailUrl: '/images/site/articles/adult-3.png',
        publishedAt: '2026-11-06T19:47:51+00:00',
    },
    {
        slug: 'swim-school-level-test-stuck',
        title: 'スイミング進級テストに受からない理由と合格への解決策',
        categorySlug: 'blog',
        tags: ['private-lesson', 'elementary', 'school-pool', 'crawl', 'form-improvement'],
        thumbnailUrl: '/images/site/articles/kids-test-stuck.png',
        publishedAt: '2026-04-19T09:00:00+00:00',
    },
    {
        slug: 'junior-swimming-progress-plateau',
        title: '小学生のスイミング伸び悩み解消法｜同じ級で止まる原因と対策',
        categorySlug: 'blog',
        tags: ['private-lesson', 'beginner', 'elementary', 'junior', 'crawl'],
        thumbnailUrl: '/images/site/articles/kids-plateau.png',
        publishedAt: '2026-10-29T19:47:51+00:00',
    },
    {
        slug: 'kids-swim-guarantee-package',
        title: '小学生向け「クロール25m完泳・完全保証パーソナルパッケージ」',
        categorySlug: 'news',
        tags: ['private-lesson', 'elementary', 'school-pool', '25m-complete', 'crawl'],
        thumbnailUrl: '/images/site/articles/kids-25m.png',
        publishedAt: '2026-03-12T09:00:00+00:00',
    },
    {
        slug: 'duplicate-thumb-kids-article',
        title: '小学生の進級テスト直前チェックポイント',
        categorySlug: 'blog',
        tags: ['private-lesson', 'elementary', 'junior', '25m-complete', 'breaststroke'],
        thumbnailUrl: '/images/site/articles/junior-level-up.png', // swimming_tips_up と同じサムネイル
        publishedAt: '2026-12-01T09:00:00+00:00',
    },
    {
        slug: 'duplicate-thumb-second',
        title: '小学生の進級に効く自宅イメージ練習法',
        categorySlug: 'blog',
        tags: ['private-lesson', 'elementary', 'junior', '25m-complete'],
        thumbnailUrl: '/images/site/articles/kids-test-stuck.png', // swim-school-level-test-stuck と同じサムネイル
        publishedAt: '2026-11-28T09:00:00+00:00',
    },
];

// 1. ターゲット分類テスト
assert.equal(classifyAudience(sampleArticles[0]), 'kids');
assert.equal(classifyAudience(sampleArticles[1]), 'english');
assert.equal(classifyAudience(sampleArticles[3]), 'adult');
assert.equal(classifyAudience(sampleArticles[5]), 'adult'); // elementaryタグ混入でもタイトル「大人」を優先

// 2. 子ども進級記事（swimming_tips_up）には英語水泳・大人記事が混ざらず、同一サムネイルが回避されること
const tipsCurrent = sampleArticles[0];
const tipsRelated = selectRelatedArticles(tipsCurrent, sampleArticles, 3);
assert.equal(tipsRelated.length, 3);
for (const rel of tipsRelated) {
    assert.notEqual(rel.slug, tipsCurrent.slug);
    assert.equal(classifyAudience(rel), 'kids', `子ども記事以外に ${rel.slug} が選出された`);
    assert.notEqual(rel.thumbnailUrl, tipsCurrent.thumbnailUrl, '現在記事と同一サムネイルが重複している');
}
const tipsThumbs = new Set(tipsRelated.map((r) => r.thumbnailUrl));
assert.equal(tipsThumbs.size, 3, '選出された3記事のサムネイルが重複している');
assert.ok(
    !tipsRelated.some((r) => r.slug === 'duplicate-thumb-kids-article'),
    '現在記事と同一サムネイルの記事が第1パスで除外されること'
);

// 3. 大人記事には大人向け記事が優先されること
const adultCurrent = sampleArticles[4];
const adultRelated = selectRelatedArticles(adultCurrent, sampleArticles, 2);
assert.equal(adultRelated.length, 2);
assert.ok(adultRelated.every((r) => classifyAudience(r) === 'adult'));

// 4. 英語水泳記事には英語水泳記事が優先されること
const engCurrent = sampleArticles[1];
const engRelated = selectRelatedArticles(engCurrent, sampleArticles, 1);
assert.equal(engRelated[0]?.slug, 'english-swim-beginners-tpr-guide');

console.log('✅ All related-articles unit tests passed!');
