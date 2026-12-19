import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/**
 * GET /api/line-click/script
 * 公式サイト・各種LP（CMS・フレームワーク不問）の <head> に1行貼るだけで動作する
 * LINEリンククリック自動計測スクリプトを配信する
 *
 * ※ 既存リンクURL（https://lin.ee/... 等）を書き換えず、preventDefault/stopPropagation も呼ばないため
 *    GA4・Google広告・GTM・LINE経路分析をそのまま維持した状態でクリック情報のみを記録する
 */
export async function GET(request: NextRequest) {
    const origin = request.nextUrl.origin || 'https://manager.swim-partners.com'
    const endpoint = `${origin}/api/line-click`

    const script = `(function () {
  if (window.__spLineClickTrackerLoaded) return;
  window.__spLineClickTrackerLoaded = true;

  var ENDPOINT = ${JSON.stringify(endpoint)};

  function isTargetLineHref(href) {
    if (!href) return false;
    var lower = String(href).toLowerCase();
    if (lower.indexOf('/go/line') !== -1) return false;
    try {
      var u = new URL(href, window.location.href);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
      var host = u.hostname.toLowerCase();
      return host === 'lin.ee' || host === 'line.me' || host.slice(-8) === '.line.me';
    } catch (e) {
      return false;
    }
  }

  function findClosestAnchor(target) {
    var el = target;
    while (el && el !== document) {
      if (el.tagName && el.tagName.toLowerCase() === 'a' && el.getAttribute('href')) {
        return el;
      }
      el = el.parentElement;
    }
    return null;
  }

  function getButtonLabel(anchor) {
    var explicit = anchor.getAttribute('data-line-label');
    if (explicit) return explicit.trim().slice(0, 60);

    var text = (anchor.innerText || anchor.textContent || '').replace(/\\s+/g, ' ').trim();
    if (text) return text.slice(0, 60);

    var aria = anchor.getAttribute('aria-label');
    if (aria) return aria.trim().slice(0, 60);

    var img = anchor.querySelector ? anchor.querySelector('img[alt]') : null;
    if (img && img.getAttribute('alt')) {
      return img.getAttribute('alt').trim().slice(0, 60);
    }
    return '';
  }

  function detectCtaType(anchor, href, label) {
    var explicit = anchor.getAttribute('data-line-type');
    if (explicit) return explicit.trim().slice(0, 50);

    if (href.indexOf('Va5wa9s') !== -1) return 'apply';
    if (href.indexOf('j8yROYE') !== -1) return 'inquiry';
    if (/相談|問合|質問/.test(label)) return 'inquiry';
    return 'apply';
  }

  function hasFixedOrStickyAncestor(el) {
    var node = el;
    var depth = 0;
    while (node && node !== document.body && node !== document && depth < 6) {
      try {
        var style = window.getComputedStyle(node);
        if (style && (style.position === 'fixed' || style.position === 'sticky')) {
          return true;
        }
      } catch (e) {}
      node = node.parentElement;
      depth += 1;
    }
    return false;
  }

  function detectCtaPosition(anchor) {
    var explicit = anchor.getAttribute('data-line-pos');
    if (explicit) return explicit.trim().slice(0, 80);

    if (anchor.closest) {
      if (anchor.closest('header, nav')) return 'header';
      if (anchor.closest('footer')) return 'footer';
    }
    if (hasFixedOrStickyAncestor(anchor)) return 'sticky';

    try {
      var rect = anchor.getBoundingClientRect();
      var scrollTop = window.pageYOffset || document.documentElement.scrollTop || 0;
      var absTop = rect.top + scrollTop;
      var docHeight = Math.max(
        document.body ? document.body.scrollHeight : 0,
        document.documentElement ? document.documentElement.scrollHeight : 0
      );
      if (absTop <= 900) return 'hero';
      if (docHeight > 0 && absTop >= docHeight * 0.75) return 'bottom';
    } catch (e) {}

    return 'body';
  }

  function sendPayload(payload) {
    var json = JSON.stringify(payload);
    try {
      if (navigator.sendBeacon && typeof Blob !== 'undefined') {
        var blob = new Blob([json], { type: 'text/plain;charset=UTF-8' });
        if (navigator.sendBeacon(ENDPOINT, blob)) {
          return;
        }
      }
    } catch (e) {}

    try {
      if (window.fetch) {
        window.fetch(ENDPOINT, {
          method: 'POST',
          mode: 'cors',
          keepalive: true,
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: json,
        })['catch'](function () {});
      }
    } catch (e) {}
  }

  document.addEventListener(
    'click',
    function (event) {
      try {
        var anchor = findClosestAnchor(event.target);
        if (!anchor) return;
        var rawHref = anchor.href || anchor.getAttribute('href') || '';
        if (!isTargetLineHref(rawHref)) return;

        var params = null;
        try {
          params = new URLSearchParams(window.location.search);
        } catch (e) {}

        var label = getButtonLabel(anchor);
        var payload = {
          targetUrl: rawHref,
          pagePath: window.location.pathname || '/',
          pageUrl: window.location.href || '',
          pageTitle: document.title || '',
          ctaType: detectCtaType(anchor, rawHref, label),
          ctaPosition: detectCtaPosition(anchor),
          buttonLabel: label,
          pageArea: (anchor.getAttribute('data-line-area') || '').trim(),
          utmSource: params ? params.get('utm_source') || '' : '',
          utmMedium: params ? params.get('utm_medium') || '' : '',
          utmCampaign: params ? params.get('utm_campaign') || '' : '',
        };

        sendPayload(payload);
      } catch (e) {}
    },
    true
  );
})();
`

    return new NextResponse(script, {
        status: 200,
        headers: {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'public, max-age=300, s-maxage=3600',
            'Access-Control-Allow-Origin': '*',
        },
    })
}
