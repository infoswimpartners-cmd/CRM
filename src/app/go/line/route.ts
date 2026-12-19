import { NextRequest, NextResponse } from 'next/server';
import { sendGA4ConversionEvent } from '@/lib/ga4-measurement-protocol';
import {
  SP_ATTRIBUTION_COOKIE_MAX_AGE,
  SP_ATTRIBUTION_COOKIE_NAME,
  buildGA4AttributionEventParams,
  extractAttributionFromCookieMap,
  extractAttributionFromSearchParams,
  extractLandingPagePath,
  extractUtmFromUrl,
  mergeAttribution,
  parseCookieHeader,
  sanitizeLandingPage,
  serializeAttributionCookie,
  type GA4AttributionData,
} from '@/lib/ga4-attribution';
import { recordAccessLog } from '@/lib/line-tracking-service';
import {
  isLikelyStealthBotNavigationRequest,
  isPrefetchOrBotRequest,
} from '@/lib/bot-detection';
import {
  inferAreaFromPagePath,
  recordLineClickLog,
} from '@/lib/line-follow-attribution';

export const dynamic = 'force-dynamic';

const LINE_REDIRECT_URLS: Record<string, string> = {
  apply: 'https://lin.ee/Va5wa9s',
  inquiry: 'https://lin.ee/j8yROYE',
  cases: 'https://lin.ee/qBxQj0v',
};

const DEFAULT_REDIRECT_URL = LINE_REDIRECT_URLS.apply;

const REDIRECT_RESPONSE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'X-Robots-Tag': 'noindex, nofollow',
} as const;

/**
 * クエリの type パラメータからリダイレクト先の公式LINE URL を解決する
 */
function resolveRedirectUrl(type: string, warnUnknown = false): string {
  if (type && LINE_REDIRECT_URLS[type]) {
    return LINE_REDIRECT_URLS[type];
  }
  if (type && warnUnknown) {
    console.warn(
      `[LINE Redirect] Unknown type="${type}", falling back to default (${DEFAULT_REDIRECT_URL})`
    );
  }
  return DEFAULT_REDIRECT_URL;
}

/**
 * HEAD /go/line
 * クローラーやリンクチェッカーの HEAD リクエストで GET 計測が発火しないよう、リダイレクトのみ返却する
 */
export async function HEAD(request: NextRequest) {
  const type = request.nextUrl.searchParams.get('type')?.trim() ?? '';
  const targetUrl = resolveRedirectUrl(type);
  return NextResponse.redirect(targetUrl, {
    status: 302,
    headers: REDIRECT_RESPONSE_HEADERS,
  });
}

/**
 * GET /go/line
 * LINE友だち追加ボタンのクリック計測＆リダイレクト中継エンドポイント
 *
 * クエリパラメータ:
 * - type: apply (申込) | inquiry (問合せ)
 * - pos: header | hero | bottom | sticky 等
 * - page / landing_page / lp: クリックされたページのパス・ランディングページ
 * - client_id / ga_client_id / cid: GA4 client_id（未指定時は _ga Cookie から自動取得）
 * - session_id / ga_session_id: GA4 session_id（未指定時は _ga_<ID> Cookie から自動取得）
 * - utm_source / utm_medium / utm_campaign / utm_term / utm_content: UTMパラメータ
 */
export async function GET(request: NextRequest) {
  let targetUrl = DEFAULT_REDIRECT_URL;
  let resolvedAttribution: GA4AttributionData = {};

  try {
    const { searchParams } = request.nextUrl;
    const type = searchParams.get('type')?.trim() ?? '';
    const pos = searchParams.get('pos')?.trim() ?? '';
    const page = searchParams.get('page')?.trim() ?? '';
    const debugMode =
      searchParams.get('debug_mode') === '1' ||
      searchParams.get('debug') === '1';

    targetUrl = resolveRedirectUrl(type, true);

    // クローラー・ボット・プリフェッチの場合は計測（GA4・DB・Cookie）を行わずリダイレクトのみ返却
    if (isPrefetchOrBotRequest(request.headers)) {
      return NextResponse.redirect(targetUrl, {
        status: 302,
        headers: REDIRECT_RESPONSE_HEADERS,
      });
    }

    // クエリ・Cookie・Referer から GA4 client_id / session_id / UTM / LP を抽出・統合
    const refererHeader = request.headers.get('referer');
    const cookieMap = parseCookieHeader(request.headers.get('cookie'));
    const fromQuery = extractAttributionFromSearchParams(searchParams, page || undefined);
    const fromCookies = extractAttributionFromCookieMap(
      cookieMap,
      process.env.GA4_MEASUREMENT_ID
    );
    const fromReferer: GA4AttributionData = {
      ...extractUtmFromUrl(refererHeader),
      landingPage: sanitizeLandingPage(refererHeader),
    };

    resolvedAttribution = mergeAttribution(fromQuery, fromCookies, fromReferer);
    resolvedAttribution.capturedAt = new Date().toISOString();

    // UA偽装ステルスボット／リンクチェッカーの場合は GA4・DB・Cookie 記録を行わずリダイレクトのみ返却
    if (
      isLikelyStealthBotNavigationRequest(request.headers, {
        hasGaClientId: Boolean(resolvedAttribution.gaClientId),
        hasAttributionCookie: Boolean(cookieMap.get(SP_ATTRIBUTION_COOKIE_NAME)),
      })
    ) {
      return NextResponse.redirect(targetUrl, {
        status: 302,
        headers: REDIRECT_RESPONSE_HEADERS,
      });
    }

    const safePagePath = extractLandingPagePath(page || resolvedAttribution.landingPage) || '';

    // サーバーログへの記録（個人特定情報は含めない）
    console.log(
      `[LINE Redirect] cta_line_click: type="${type}", pos="${pos}", page="${safePagePath}", clientId="${
        resolvedAttribution.gaClientId || 'none'
      }", utm_source="${resolvedAttribution.utmSource || ''}" -> ${targetUrl}`
    );

    // 処理1（計測）：実ブラウザ由来の client_id がある場合のみ GA4 Measurement Protocol へ送信（ランダム mp.xxx 捏造による汚染を防止）
    if (resolvedAttribution.gaClientId || debugMode) {
      try {
        const attributionParams = buildGA4AttributionEventParams(resolvedAttribution, {
          fallbackPath: safePagePath || '/',
        });
        await sendGA4ConversionEvent({
          eventName: 'cta_line_click',
          clientId: resolvedAttribution.gaClientId,
          sessionId: resolvedAttribution.gaSessionId,
          debugMode,
          params: {
            cta_type: type,
            cta_position: pos,
            page_path: safePagePath,
            ...attributionParams,
          },
        });
      } catch (ga4Error) {
        console.warn(
          '[LINE Redirect] GA4 Measurement Protocol failed (non-blocking):',
          ga4Error
        );
      }
    } else {
      console.log(
        `[LINE Redirect] GA4 MP スキップ: client_id 未取得のため cta_line_click 送信を抑止 (page="${safePagePath}")`
      );
    }

    // 処理1.5（保持）：LINE アプリ遷移後に reserve_complete へ引き継ぐためアクセスログへ非ブロッキング保存
    try {
      await recordAccessLog({
        formType: 'line_cta',
        step: 'cta_click',
        pageUrl: resolvedAttribution.landingPage || safePagePath || null,
        utmSource: resolvedAttribution.utmSource || null,
        utmMedium: resolvedAttribution.utmMedium || null,
        utmCampaign: resolvedAttribution.utmCampaign || null,
        gaClientId: resolvedAttribution.gaClientId || null,
        gaSessionId: resolvedAttribution.gaSessionId || null,
        gclid: resolvedAttribution.gclid || null,
        wbraid: resolvedAttribution.wbraid || null,
        gbraid: resolvedAttribution.gbraid || null,
        utmTerm: resolvedAttribution.utmTerm || null,
        utmContent: resolvedAttribution.utmContent || null,
        landingPage: resolvedAttribution.landingPage || null,
        userAgent: request.headers.get('user-agent') || null,
        metadata: {
          cta_type: type || null,
          cta_position: pos || null,
          page_path: safePagePath || null,
          landing_page: resolvedAttribution.landingPage || null,
          ga_client_id: resolvedAttribution.gaClientId || null,
          ga_session_id: resolvedAttribution.gaSessionId || null,
          gclid: resolvedAttribution.gclid || null,
          wbraid: resolvedAttribution.wbraid || null,
          gbraid: resolvedAttribution.gbraid || null,
          utm_source: resolvedAttribution.utmSource || null,
          utm_medium: resolvedAttribution.utmMedium || null,
          utm_campaign: resolvedAttribution.utmCampaign || null,
          utm_term: resolvedAttribution.utmTerm || null,
          utm_content: resolvedAttribution.utmContent || null,
        },
      });
    } catch (logErr) {
      console.warn('[LINE Redirect] Failed to persist attribution log (non-blocking):', logErr);
    }

    // 処理1.6（友だち追加通知照合用）：実ユーザー（ボット除外済）のクリック情報とエリア推定を保存
    try {
      const areaParam = searchParams.get('area')?.trim() ?? '';
      const buttonLabel =
        searchParams.get('label')?.trim() || searchParams.get('btn')?.trim() || '';
      const resolvedPageArea =
        areaParam ||
        inferAreaFromPagePath(safePagePath || resolvedAttribution.landingPage) ||
        null;

      await recordLineClickLog({
        ctaType: type || null,
        ctaPosition: pos || null,
        pagePath: safePagePath || null,
        pageUrl: resolvedAttribution.landingPage || refererHeader || null,
        buttonLabel: buttonLabel || null,
        pageArea: resolvedPageArea,
        ipCountry: request.headers.get('x-vercel-ip-country')?.trim() || null,
        ipRegion: request.headers.get('x-vercel-ip-country-region')?.trim() || null,
        ipCity: request.headers.get('x-vercel-ip-city')?.trim() || null,
        utmSource: resolvedAttribution.utmSource || null,
        utmMedium: resolvedAttribution.utmMedium || null,
        utmCampaign: resolvedAttribution.utmCampaign || null,
        userAgent: request.headers.get('user-agent') || null,
        metadata: {
          capture_mode: 'go_line_redirect',
          target_url: targetUrl,
          area_source: areaParam ? 'query' : resolvedPageArea ? 'path' : null,
        },
      });
    } catch (clickLogErr) {
      console.warn('[LINE Redirect] Failed to persist line click log (non-blocking):', clickLogErr);
    }
  } catch (err) {
    console.error('[LINE Redirect] Unexpected error before redirect:', err);
  }

  // 処理2（転送）：302 リダイレクト（計測成否に関わらず必ず実行）
  const response = NextResponse.redirect(targetUrl, {
    status: 302,
    headers: REDIRECT_RESPONSE_HEADERS,
  });

  // 同一ブラウザで /trial へ戻った際にも client_id / gclid / UTM / LP を引き継げるよう Cookie に保持
  try {
    if (
      resolvedAttribution.gaClientId ||
      resolvedAttribution.gclid ||
      resolvedAttribution.wbraid ||
      resolvedAttribution.gbraid ||
      resolvedAttribution.utmSource ||
      resolvedAttribution.landingPage
    ) {
      const host = request.headers.get('host')?.split(':')[0]?.toLowerCase() || '';
      const isSwimPartnersDomain =
        host === 'swim-partners.com' || host.endsWith('.swim-partners.com');

      response.cookies.set(
        SP_ATTRIBUTION_COOKIE_NAME,
        serializeAttributionCookie(resolvedAttribution),
        {
          path: '/',
          maxAge: SP_ATTRIBUTION_COOKIE_MAX_AGE,
          sameSite: 'lax',
          secure: request.nextUrl.protocol === 'https:',
          httpOnly: false,
          ...(isSwimPartnersDomain ? { domain: '.swim-partners.com' } : {}),
        }
      );
    }
  } catch (cookieErr) {
    console.warn('[LINE Redirect] Failed to set attribution cookie (non-blocking):', cookieErr);
  }

  return response;
}
