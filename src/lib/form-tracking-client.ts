'use client';

import { pushFormStepEvent } from '@/lib/gtm';
import { captureAndPersistClientAttribution } from '@/lib/ga4-attribution';
import { resolveAcquisitionChannel } from '@/lib/ai-search-attribution';

export const FORM_WEB_SESSION_KEY = 'swim_partners_web_session_id';

/**
 * ブラウザセッション単位の匿名計測用セッションIDを取得または生成する
 */
export function getOrCreateFormWebSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const existing = sessionStorage.getItem(FORM_WEB_SESSION_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `web_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(FORM_WEB_SESSION_KEY, generated);
    return generated;
  } catch {
    return null;
  }
}

export interface FormTrackingEventParams {
  formType: string;
  step: string;
  lineUserId?: string | null;
  displayName?: string | null;
  metadata?: Record<string, unknown>;
  useBeacon?: boolean;
}

/**
 * 各申し込みフォーム共通の計測イベント送信ヘルパー（エラー時は握り潰してUIを止めない）
 */
export function sendFormTrackingEvent(params: FormTrackingEventParams): void {
  if (typeof window === 'undefined') return;
  try {
    // GTM dataLayer へもフォーム進捗・離脱イベントを連携（PII は含めない）
    pushFormStepEvent({
      formType: params.formType,
      step: params.step,
      isLiff: Boolean(params.lineUserId),
    });

    const sessionId = getOrCreateFormWebSessionId();
    const attribution = captureAndPersistClientAttribution();
    const resolvedChannel = resolveAcquisitionChannel({
      utmSource: attribution.utmSource || null,
      utmMedium: attribution.utmMedium || null,
      isLiff: Boolean(params.lineUserId),
    });
    const mergedMetadata = {
      ...(attribution.utmSource || resolvedChannel.isAiSearch
        ? {
            acquisition_channel: resolvedChannel.channel,
            ai_search_provider: resolvedChannel.aiProvider,
          }
        : {}),
      ...(params.metadata || {}),
    };
    const payload = JSON.stringify({
      userId: params.lineUserId || undefined,
      sessionId: sessionId || undefined,
      formType: params.formType,
      step: params.step,
      displayName: params.displayName || undefined,
      pageUrl: window.location.href,
      utmSource: attribution.utmSource || undefined,
      utmMedium: attribution.utmMedium || undefined,
      utmCampaign: attribution.utmCampaign || undefined,
      metadata: Object.keys(mergedMetadata).length > 0 ? mergedMetadata : undefined,
    });

    if (params.useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const sent = navigator.sendBeacon(
        '/api/liff-tracking',
        new Blob([payload], { type: 'application/json' })
      );
      if (sent) return;
    }

    fetch('/api/liff-tracking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: Boolean(params.useBeacon),
    }).catch(() => {});
  } catch {
    // トラッキング失敗でフォーム操作を妨げない
  }
}
