'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import {
  SCROLL_DEPTH_THRESHOLDS,
  classifyCtaTarget,
  classifyPageCategory,
  sanitizeEventLabel,
} from '@/lib/site/engagement-tracking';

/**
 * 公開サイト向けの行動計測クライアントコンポーネント
 * - スクロール深度（25 / 50 / 75 / 90%）
 * - 主要CTAクリック（LINE・体験予約・料金・エリアLP等）
 * - FAQアコーディオン展開（details/summary・aria-expanded）
 */
export function SiteEngagementTracker() {
  const pathname = usePathname() || '/';
  const reachedDepthsRef = useRef<Set<number>>(new Set());

  // ページ遷移ごとに到達済みスクロール深度をリセット
  useEffect(() => {
    reachedDepthsRef.current = new Set();
  }, [pathname]);

  // スクロール深度計測（rAFスロットル＋passiveリスナー）
  useEffect(() => {
    let rafId: number | null = null;
    const pageCategory = classifyPageCategory(pathname);

    const evaluateScrollDepth = () => {
      rafId = null;
      try {
        const docEl = document.documentElement;
        const scrollHeight = Math.max(
          docEl.scrollHeight || 0,
          document.body?.scrollHeight || 0
        );
        const viewportHeight = window.innerHeight || docEl.clientHeight || 0;
        if (scrollHeight <= 0) return;

        const scrollTop = window.scrollY || docEl.scrollTop || 0;
        const progress =
          scrollHeight <= viewportHeight
            ? 100
            : Math.min(100, Math.round(((scrollTop + viewportHeight) / scrollHeight) * 100));

        for (const threshold of SCROLL_DEPTH_THRESHOLDS) {
          if (progress >= threshold && !reachedDepthsRef.current.has(threshold)) {
            reachedDepthsRef.current.add(threshold);
            window.gtag?.('event', 'scroll_depth', {
              percent_scrolled: threshold,
              page_path: pathname,
              page_category: pageCategory,
            });
          }
        }
      } catch {
        // 計測失敗でスクロールを妨げない
      }
    };

    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(evaluateScrollDepth);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [pathname]);

  // CTAクリック・FAQ展開のイベント委譲計測
  useEffect(() => {
    const pageCategory = classifyPageCategory(pathname);

    const handleClick = (event: MouseEvent) => {
      try {
        if (event.button !== 0) return;
        const target = event.target;
        if (!(target instanceof Element)) return;

        // 1. 主要CTAリンククリック
        const anchor = target.closest('a[href]');
        if (anchor instanceof HTMLAnchorElement) {
          const rawHref = anchor.getAttribute('href');
          const cta = classifyCtaTarget(rawHref, window.location.origin);
          if (cta) {
            const explicitPos = anchor.getAttribute('data-cta-pos')?.trim();
            const ctaPosition = explicitPos || cta.posFromQuery || 'inline';
            window.gtag?.('event', 'cta_click', {
              cta_type: cta.ctaType,
              cta_destination: cta.destination,
              cta_position: ctaPosition,
              page_path: pathname,
              page_category: pageCategory,
            });
            // 万が一サイト内に lin.ee 等の直リンクが存在した場合のクリック記録補助（/go/line はサーバー側で記録するため除外）
            if (cta.ctaType === 'line' && cta.destination !== '/go/line') {
              try {
                const sp = new URLSearchParams(window.location.search);
                const payload = JSON.stringify({
                  targetUrl: anchor.href || rawHref || '',
                  pagePath: pathname,
                  pageUrl: window.location.href || '',
                  pageTitle: document.title || '',
                  ctaType: anchor.getAttribute('data-line-type')?.trim() || undefined,
                  ctaPosition:
                    anchor.getAttribute('data-line-pos')?.trim() || ctaPosition,
                  buttonLabel:
                    anchor.getAttribute('data-line-label')?.trim() ||
                    (anchor.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
                  pageArea: anchor.getAttribute('data-line-area')?.trim() || '',
                  utmSource: sp.get('utm_source') || '',
                  utmMedium: sp.get('utm_medium') || '',
                  utmCampaign: sp.get('utm_campaign') || '',
                });
                if (navigator.sendBeacon && typeof Blob !== 'undefined') {
                  navigator.sendBeacon(
                    '/api/line-click',
                    new Blob([payload], { type: 'text/plain;charset=UTF-8' })
                  );
                }
              } catch {
                // 補助計測の失敗でUI操作を妨げない
              }
            }
            return;
          }
        }

        // 2. FAQアコーディオン展開（<details><summary> 展開前または aria-expanded="false" ボタン）
        const summary = target.closest('summary');
        if (summary) {
          const details = summary.closest('details');
          // click時点では open はまだトグル前のため、!details.open ならこれから開く
          if (!details || !details.open) {
            const questionLabel = sanitizeEventLabel(
              summary.getAttribute('data-faq-question') || summary.textContent
            );
            window.gtag?.('event', 'faq_toggle', {
              page_path: pathname,
              page_category: pageCategory,
              question_label: questionLabel,
            });
          }
          return;
        }

        const faqTrigger = target.closest('[data-faq-question]');
        if (faqTrigger && !faqTrigger.closest('header, nav')) {
          const questionLabel = sanitizeEventLabel(
            faqTrigger.getAttribute('data-faq-question') || faqTrigger.textContent
          );
          if (questionLabel) {
            window.gtag?.('event', 'faq_toggle', {
              page_path: pathname,
              page_category: pageCategory,
              question_label: questionLabel,
            });
          }
        }
      } catch {
        // 計測失敗でUI操作を妨げない
      }
    };

    document.addEventListener('click', handleClick, false);
    return () => {
      document.removeEventListener('click', handleClick, false);
    };
  }, [pathname]);

  return null;
}
