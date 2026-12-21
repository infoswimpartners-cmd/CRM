import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isBotUserAgent,
  isLikelyStealthBotNavigationRequest,
  isPrefetchOrBotRequest,
  isSuspectedSpoofedBotUserAgent,
} from '../../src/lib/bot-detection';
import { isNoiseAccessLog } from '../../src/lib/site/weekly-funnel-analytics';
import {
  isDisplayableTrackingLog,
  selectBestLineCtaClickForFollow,
} from '../../src/lib/line-tracking-service';

function runTests() {
  // 1. クローラー・ボット User-Agent 判定の検証
  const botAgents = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36 (compatible; meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36 (compatible; meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))',
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.8127.88 Mobile Safari/537.36 (compatible; GoogleOther)',
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.8127.88 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot) Chrome/119.0.6045.214 Safari/537.36',
    'Mozilla/5.0 (compatible; SemrushBot/7~bl; +http://www.semrush.com/bot.html)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
    'Mozilla/5.0 (compatible; GPTBot/1.0; +https://openai.com/gptbot)',
    'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
    'Mozilla/5.0 (compatible; mail-outreach-check/1.0)',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.7977.167 Safari/537.36 Antigravity/2.39.0',
    'Mozilla/5.0 (compatible; Line-Poker/1.0; +https://line.me)',
    'AteveSearchSourceUrlDiscovery/0.1',
    'curl/8.7.1',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/125.0.0.0 Safari/537.36',
  ];

  for (const ua of botAgents) {
    assert.equal(isBotUserAgent(ua), true, `ボットとして判定されること: ${ua}`);
  }

  // 2. 通常ブラウザ・LINE アプリ内ブラウザを誤除外しないことの検証
  const humanAgents = [
    '',
    '   ',
    null,
    undefined,
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.10.0',
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 LIFF',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0.8127.86 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 26_6_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/438.6.976963367 Mobile/15E148 Safari/604.1',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0',
  ];

  for (const ua of humanAgents) {
    assert.equal(isBotUserAgent(ua), false, `実ユーザーとして許可されること: ${String(ua)}`);
  }

  // 3. プリフェッチ・ボットヘッダ判定の検証
  assert.equal(
    isPrefetchOrBotRequest(new Headers({ 'user-agent': 'Mozilla/5.0', purpose: 'prefetch' })),
    true,
    'Purpose: prefetch は除外'
  );
  assert.equal(
    isPrefetchOrBotRequest(new Headers({ 'user-agent': 'Mozilla/5.0', 'sec-purpose': 'prefetch;prerender' })),
    true,
    'Sec-Purpose: prefetch は除外'
  );
  assert.equal(
    isPrefetchOrBotRequest(new Headers({ 'user-agent': 'Mozilla/5.0', 'next-router-prefetch': '1' })),
    true,
    'Next-Router-Prefetch: 1 は除外'
  );
  assert.equal(
    isPrefetchOrBotRequest(new Headers({ 'user-agent': 'Mozilla/5.0', 'x-middleware-prefetch': '1' })),
    true,
    'X-Middleware-Prefetch: 1 は除外'
  );
  assert.equal(
    isPrefetchOrBotRequest(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
      })
    ),
    false,
    '通常の Safari リクエストは通過'
  );

  // 4. 表示対象ログフィルタ（isDisplayableTrackingLog）の検証
  assert.equal(
    isDisplayableTrackingLog({
      form_type: 'line_cta',
      line_user_id: null,
      user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)',
      metadata: { step: 'cta_click' },
    }),
    false,
    '内部用の line_cta はアクセス分析履歴から除外'
  );
  assert.equal(
    isDisplayableTrackingLog({
      form_type: 'trial',
      line_user_id: null,
      user_agent: 'Mozilla/5.0 (compatible; meta-externalagent/1.1)',
      metadata: { step: 'view' },
    }),
    false,
    '未認証ボットの trial ログは除外'
  );
  assert.equal(
    isDisplayableTrackingLog({
      form_type: 'trial',
      line_user_id: 'U1234567890',
      user_agent: 'Mozilla/5.0',
      metadata: { step: 'field_focus:name' },
    }),
    false,
    'field_focus:* ステップは除外'
  );
  assert.equal(
    isDisplayableTrackingLog({
      form_type: 'trial',
      line_user_id: 'U1234567890',
      user_agent: 'Mozilla/5.0',
      metadata: { step: 'submit_error' },
    }),
    false,
    'submit_error ステップは除外'
  );
  assert.equal(
    isDisplayableTrackingLog({
      form_type: 'enroll',
      line_user_id: 'U1234567890',
      user_agent: 'Mozilla/5.0',
      metadata: { step: 'abandon' },
    }),
    false,
    'abandon ステップは除外'
  );
  assert.equal(
    isDisplayableTrackingLog({
      form_type: 'trial',
      line_user_id: 'U1234567890',
      user_agent: 'Mozilla/5.0',
      metadata: { step: 'view' },
    }),
    true,
    '認証済ユーザーの view ログは表示'
  );
  assert.equal(
    isDisplayableTrackingLog({
      form_type: 'trial_confirm',
      line_user_id: 'U1234567890',
      user_agent: 'Mozilla/5.0',
      metadata: { step: 'confirm' },
    }),
    true,
    '認証済ユーザーの confirm ログは表示'
  );
  assert.equal(
    isDisplayableTrackingLog({
      form_type: 'trial',
      line_user_id: null,
      user_agent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
      metadata: { step: 'view' },
    }),
    true,
    '通常ブラウザの Web 体験閲覧ログは表示'
  );

  // 5. ソース回帰検証（/go/line, /api/liff-tracking, robots.ts）
  const goLineSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/go/line/route.ts'),
    'utf8'
  );
  assert.ok(goLineSource.includes('export async function HEAD('), '/go/line に HEAD ハンドラが存在すること');
  assert.ok(goLineSource.includes('isPrefetchOrBotRequest'), '/go/line でボット・プリフェッチ除外を行うこと');
  assert.ok(goLineSource.includes("'X-Robots-Tag': 'noindex, nofollow'"), '/go/line に X-Robots-Tag を返すこと');

  const liffTrackingSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/api/liff-tracking/route.ts'),
    'utf8'
  );
  assert.ok(
    liffTrackingSource.includes('isPrefetchOrBotRequest'),
    '/api/liff-tracking で未認証ボット除外を行うこと'
  );

  const robotsSource = fs.readFileSync(
    path.resolve(__dirname, '../../src/app/robots.ts'),
    'utf8'
  );
  assert.ok(robotsSource.includes("'/go'"), 'robots.ts で /go をクロール除外すること');

  // 6. ステルスボット（UA偽装）判定の検証
  assert.equal(
    isLikelyStealthBotNavigationRequest(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
        'sec-fetch-mode': 'navigate',
        'sec-fetch-dest': 'document',
        'sec-fetch-site': 'same-site',
        referer: 'https://swim-partners.com/',
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      })
    ),
    false,
    'Fetch Metadata および自社遷移整合性のある実 Chrome ナビゲーションは許可'
  );
  assert.equal(
    isLikelyStealthBotNavigationRequest(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
        'sec-fetch-mode': 'navigate',
        'sec-fetch-dest': 'document',
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      })
    ),
    true,
    'Cookie・UTM・自社リファラ・same-origin/same-site のいずれも欠如するデスクトップ直接叩きは除外'
  );
  assert.equal(
    isLikelyStealthBotNavigationRequest(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36',
        'sec-fetch-mode': 'navigate',
        'sec-fetch-dest': 'document',
        'sec-fetch-site': 'same-site',
        referer: 'https://swim-partners.com/',
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      })
    ),
    true,
    '非実在の将来Chrome/157偽装UA（Cookie/UTMなし）は除外'
  );
  assert.equal(
    isSuspectedSpoofedBotUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36'
    ),
    true,
    'Chrome/156+ は偽装ボット疑いUAとして検知'
  );
  assert.equal(
    isSuspectedSpoofedBotUserAgent(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'
    ),
    false,
    '通常Chrome/142は偽装ボット疑いUAではない'
  );
  assert.equal(
    isLikelyStealthBotNavigationRequest(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
        'sec-fetch-mode': 'navigate',
        'sec-fetch-dest': 'document',
      }),
      { hasUtm: true }
    ),
    false,
    'UTM付きのデスクトップ広告/検索遷移は許可'
  );
  assert.equal(
    isNoiseAccessLog({
      id: 'noise-ateve',
      created_at: '2026-12-20T00:00:00Z',
      form_type: 'line_cta',
      user_agent: 'AteveSearchSourceUrlDiscovery/0.1',
      metadata: {},
    }),
    true,
    'AteveSearchSourceUrlDiscovery の line_cta はノイズ除外'
  );
  assert.equal(
    isNoiseAccessLog({
      id: 'noise-chrome157',
      created_at: '2026-12-20T00:00:00Z',
      form_type: 'line_cta',
      user_agent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36',
      metadata: {},
    }),
    true,
    '識別情報なしの Chrome/157 line_cta はノイズ除外'
  );
  assert.equal(
    isNoiseAccessLog({
      id: 'real-chrome157-with-cid',
      created_at: '2026-12-20T00:00:00Z',
      form_type: 'line_cta',
      user_agent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36',
      metadata: { ga_client_id: '123456.1733300000' },
    }),
    false,
    'ga_client_id 付きの line_cta はノイズ除外しない'
  );
  assert.equal(
    isLikelyStealthBotNavigationRequest(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
      })
    ),
    false,
    '通常の iOS Safari は許可'
  );
  assert.equal(
    isLikelyStealthBotNavigationRequest(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.10.0',
      })
    ),
    false,
    'LINE アプリ内ブラウザは許可'
  );
  assert.equal(
    isLikelyStealthBotNavigationRequest(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
      }),
      { hasGaClientId: true }
    ),
    false,
    '_ga Cookie（gaClientId）が取得できている場合は許可'
  );
  assert.equal(
    isLikelyStealthBotNavigationRequest(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
      })
    ),
    true,
    '偽装 Chrome 145 で Sec-Fetch-* が欠落し Cookie もない場合はステルスボット除外'
  );
  assert.equal(
    isLikelyStealthBotNavigationRequest(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
        'sec-fetch-mode': 'cors',
        'sec-fetch-dest': 'empty',
      })
    ),
    true,
    'sec-fetch-mode: cors のアクセスはステルスボット除外'
  );
  assert.equal(
    isLikelyStealthBotNavigationRequest(new Headers({})),
    true,
    'User-Agent が空のリクエストは除外'
  );
  assert.equal(
    isLikelyStealthBotNavigationRequest(
      new Headers({
        'user-agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 13_2_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0.3 Mobile/15E148 Safari/604.1',
      })
    ),
    true,
    '既知エミュレータ旧 iOS 13_2_3 UA で自社リファラなしは除外'
  );

  // 7. follow 紐付け候補の優先選択（ga_client_id 保持ログ優先）検証
  {
    const best = selectBestLineCtaClickForFollow([
      {
        id: 'latest-empty',
        user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/145.0.0.0',
        ga_client_id: null,
        metadata: {},
      },
      {
        id: 'bot-with-cid',
        user_agent: 'Mozilla/5.0 (compatible; Googlebot/2.1)',
        ga_client_id: '999999.1700000000',
        metadata: {},
      },
      {
        id: 'human-with-cid',
        user_agent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
        ga_client_id: '123456.1733300000',
        metadata: { ga_client_id: '123456.1733300000' },
      },
    ]);
    assert.equal(best?.id, 'human-with-cid', '最新が空行でも非ボットかつ ga_client_id あり行を優先選択すること');
  }

  console.log('✅ All line-tracking bot filter & noise exclusion tests passed!');
}

runTests();
