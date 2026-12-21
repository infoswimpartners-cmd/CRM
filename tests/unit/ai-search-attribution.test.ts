/**
 * AI検索流入アトリビューション・ga4-attribution・robots.ts・llms.txt ユニットテスト
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  detectAiSearchProvider,
  resolveAcquisitionChannel,
} from '../../src/lib/ai-search-attribution';
import { inferSourceMediumFromReferrer } from '../../src/lib/ga4-attribution';
import robots from '../../src/app/robots';
import { TRIAL_REFERRAL_PRICE, TRIAL_REGULAR_PRICE } from '../../src/lib/constants/pricing';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✅ [PASS] ${name}`);
  } catch (err: unknown) {
    failed += 1;
    const message = err instanceof Error ? err.message : String(err);
    console.error(`  ❌ [FAIL] ${name}: ${message}`);
  }
}

async function run() {
  console.log('=== AI検索対応 ユニットテスト開始 ===\n');

  // 1. detectAiSearchProvider
  await test('utm_source=chatgpt.com で ChatGPT と判定される', () => {
    const res = detectAiSearchProvider({ utmSource: 'chatgpt.com' });
    assert.equal(res.isAiSearch, true);
    assert.equal(res.provider, 'ChatGPT');
    assert.equal(res.channelLabel, 'AI検索（ChatGPT）');
  });

  await test('主要AI検索リファラー9種を正しく判定する', () => {
    const cases: Array<[string, string]> = [
      ['https://chatgpt.com/', 'ChatGPT'],
      ['https://www.perplexity.ai/search?q=swim', 'Perplexity'],
      ['https://claude.ai/chat/abc', 'Claude'],
      ['https://gemini.google.com/app', 'Gemini'],
      ['https://copilot.microsoft.com/', 'Copilot'],
      ['https://www.genspark.ai/agents', 'Genspark'],
      ['https://felo.ai/search/123', 'Felo'],
      ['https://you.com/search?q=swim', 'You.com'],
      ['https://www.phind.com/search', 'Phind'],
    ];
    for (const [ref, expectedProvider] of cases) {
      const res = detectAiSearchProvider({ referrerUrl: ref });
      assert.equal(res.isAiSearch, true, `expected AI search for ${ref}`);
      assert.equal(res.provider, expectedProvider, `provider mismatch for ${ref}`);
      assert.equal(res.channelLabel, `AI検索（${expectedProvider}）`);
    }
  });

  await test('不正URLでも例外を投げず非AI検索と判定する', () => {
    const res = detectAiSearchProvider({ referrerUrl: 'not-a-valid-url' });
    assert.equal(res.isAiSearch, false);
    assert.equal(res.provider, null);
    assert.equal(res.channelLabel, null);
  });

  // 2. inferSourceMediumFromReferrer (ga4-attribution.ts)
  await test('inferSourceMediumFromReferrer が新規AI検索ドメインを ai_search として推論する', () => {
    const cases: Array<[string, string]> = [
      ['https://copilot.microsoft.com/', 'copilot'],
      ['https://www.genspark.ai/', 'genspark'],
      ['https://felo.ai/search/1', 'felo'],
      ['https://you.com/search', 'you.com'],
      ['https://www.phind.com/', 'phind'],
      ['https://chatgpt.com/', 'chatgpt'],
      ['https://www.perplexity.ai/', 'perplexity'],
      ['https://claude.ai/', 'claude'],
      ['https://gemini.google.com/', 'gemini'],
    ];
    for (const [ref, expectedSource] of cases) {
      const inferred = inferSourceMediumFromReferrer(ref, 'swim-partners.com');
      assert.equal(inferred.utmSource, expectedSource, `source mismatch for ${ref}`);
      assert.equal(inferred.utmMedium, 'ai_search', `medium mismatch for ${ref}`);
    }
  });

  // 3. resolveAcquisitionChannel
  await test('紹介者ありの場合は「ご紹介」が優先され、isAiSearchフラグは保持される', () => {
    const res = resolveAcquisitionChannel({
      referrerName: 'テスト太郎',
      utmSource: 'chatgpt.com',
    });
    assert.equal(res.channel, 'ご紹介');
    assert.equal(res.isAiSearch, true);
    assert.equal(res.aiProvider, 'ChatGPT');
  });

  await test('AI検索はLIFFフラグより優先し、非AI検索LIFFは「公式LINE（LIFF）」となる', () => {
    assert.equal(
      resolveAcquisitionChannel({ isLiff: true, utmSource: 'perplexity' }).channel,
      'AI検索（Perplexity）'
    );
    assert.equal(
      resolveAcquisitionChannel({ isLiff: true }).channel,
      '公式LINE（LIFF）'
    );
  });

  await test('通常検索・SNS・広告・デフォルト「WEB申込」の判定が正しい', () => {
    assert.equal(
      resolveAcquisitionChannel({ referrerUrl: 'https://www.google.co.jp/' }).channel,
      '自然検索（SEO）'
    );
    assert.equal(
      resolveAcquisitionChannel({ referrerUrl: 'https://www.instagram.com/' }).channel,
      'SNS経由'
    );
    assert.equal(
      resolveAcquisitionChannel({ utmSource: 'google', utmMedium: 'cpc' }).channel,
      'Web広告（google）'
    );
    assert.equal(resolveAcquisitionChannel({}).channel, 'WEB申込');
  });

  // 4. robots.ts
  await test('robots.ts が * および主要AI検索クローラーを明示許可し非公開パスを拒否する', () => {
    const config = robots();
    assert.ok(Array.isArray(config.rules));
    const rules = config.rules as Array<{
      userAgent?: string | string[];
      allow?: string | string[];
      disallow?: string | string[];
    }>;
    assert.equal(rules.length, 2);

    assert.equal(rules[0].userAgent, '*');
    assert.equal(rules[0].allow, '/');
    assert.ok(Array.isArray(rules[0].disallow) && rules[0].disallow.includes('/admin'));
    assert.ok(Array.isArray(rules[0].disallow) && rules[0].disallow.includes('/api'));

    const aiBots = rules[1].userAgent;
    assert.ok(Array.isArray(aiBots));
    for (const bot of [
      'OAI-SearchBot',
      'ChatGPT-User',
      'GPTBot',
      'PerplexityBot',
      'ClaudeBot',
      'Claude-Web',
      'Google-Extended',
    ]) {
      assert.ok(aiBots.includes(bot), `missing bot ${bot}`);
    }
    assert.equal(rules[1].allow, '/');
    assert.ok(typeof config.sitemap === 'string' && config.sitemap.endsWith('/sitemap.xml'));
  });

  // 5. public/llms.txt (origin/main既存ファイルの整合確認)
  await test('public/llms.txt に申込URL・体験料金・紹介料金が含まれている', () => {
    const llmsPath = path.resolve(__dirname, '../../public/llms.txt');
    assert.ok(fs.existsSync(llmsPath), 'public/llms.txt が存在しません');
    const content = fs.readFileSync(llmsPath, 'utf-8');

    assert.ok(content.includes('https://swim-partners.com/trial'));
    assert.ok(content.includes(`${TRIAL_REGULAR_PRICE.toLocaleString()}円`));
    assert.ok(content.includes(`${TRIAL_REFERRAL_PRICE.toLocaleString()}円`));
  });

  console.log(`\n結果: ${passed} PASS / ${failed} FAIL`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
