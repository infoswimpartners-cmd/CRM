/**
 * Google Analytics 4 (GA4) Measurement Protocol 送信ユーティリティ
 * 
 * LINE内ブラウザ（LIFF）等のブラウザ側Cookie制限（ITP）やリダイレクトによる
 * 計測漏れを防止し、サーバーサイドから100%確実にコンバージョンをGA4へ送信します。
 */

import {
  parseGaClientId,
  parseGaSessionId,
  stripPiiAndEmptyParams,
} from '@/lib/ga4-attribution';

interface GA4EventParams {
  [key: string]: string | number | boolean | undefined | null;
}

export interface SendGA4EventOptions {
  eventName?: string;
  clientId?: string;
  sessionId?: string;
  userId?: string;
  params?: GA4EventParams;
  debugMode?: boolean;
  useDebugEndpoint?: boolean;
}

export interface SendGA4EventResult {
  success: boolean;
  clientId?: string;
  sessionId?: string;
  validationMessages?: unknown[];
  error?: string;
}

/**
 * GA4 Measurement Protocol にイベントを送信する
 */
export async function sendGA4ConversionEvent({
  eventName = 'generate_lead',
  clientId,
  sessionId,
  userId,
  params = {},
  debugMode = false,
  useDebugEndpoint = false,
}: SendGA4EventOptions = {}): Promise<SendGA4EventResult> {
  const measurementId = process.env.GA4_MEASUREMENT_ID?.trim();
  const apiSecret = process.env.GA4_API_SECRET?.trim();

  if (!measurementId || !apiSecret) {
    console.warn('[GA4 Measurement Protocol] スキップ: GA4_MEASUREMENT_ID または GA4_API_SECRET が未設定です');
    return { success: false, error: 'Measurement ID or API Secret is missing' };
  }

  // client_id の解決（必須パラメータ）:
  // 1. 実ブラウザの GA4 client_id（_ga Cookie 等から正規化）
  // 2. 指定された生の clientId（フォールバック識別子等）
  // 3. userId または擬似ID
  const normalizedClientId = parseGaClientId(clientId);
  const effectiveClientId =
    normalizedClientId ||
    clientId?.trim() ||
    (userId ? `line.${userId.replace(/^U/, '')}` : `mp.${Date.now()}.${Math.floor(Math.random() * 1000000)}`);

  const normalizedSessionId = parseGaSessionId(sessionId);
  const isDebugMode = debugMode || process.env.GA4_DEBUG_MODE === 'true';

  const safeParams = stripPiiAndEmptyParams({
    engagement_time_msec: 100,
    ...params,
    ...(normalizedSessionId ? { session_id: Number(normalizedSessionId) } : {}),
    ...(isDebugMode ? { debug_mode: 1 } : {}),
  });

  const payload: {
    client_id: string;
    user_id?: string;
    events: Array<{ name: string; params: Record<string, string | number | boolean> }>;
  } = {
    client_id: effectiveClientId,
    events: [
      {
        name: eventName,
        params: safeParams,
      },
    ],
  };

  if (userId?.trim()) {
    payload.user_id = userId.trim();
  }

  const endpointPath = useDebugEndpoint ? '/debug/mp/collect' : '/mp/collect';
  const endpoint = `https://www.google-analytics.com${endpointPath}?measurement_id=${encodeURIComponent(
    measurementId
  )}&api_secret=${encodeURIComponent(apiSecret)}`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      let validationMessages: unknown[] | undefined;
      if (useDebugEndpoint) {
        const debugJson = await res.json().catch(() => null);
        if (debugJson && Array.isArray(debugJson.validationMessages)) {
          validationMessages = debugJson.validationMessages;
        }
      }
      console.log(
        `[GA4 Measurement Protocol] 送信成功: イベント=${eventName}, clientId=${effectiveClientId}${
          normalizedSessionId ? `, sessionId=${normalizedSessionId}` : ''
        }${isDebugMode ? ' [debug_mode]' : ''}`
      );
      return {
        success: true,
        clientId: effectiveClientId,
        sessionId: normalizedSessionId,
        ...(validationMessages ? { validationMessages } : {}),
      };
    } else {
      const errorText = await res.text().catch(() => '');
      console.error(`[GA4 Measurement Protocol] 送信失敗 (Status ${res.status}):`, errorText);
      return { success: false, clientId: effectiveClientId, sessionId: normalizedSessionId, error: errorText };
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[GA4 Measurement Protocol] 通信エラー:', err);
    return { success: false, clientId: effectiveClientId, sessionId: normalizedSessionId, error: message };
  }
}
