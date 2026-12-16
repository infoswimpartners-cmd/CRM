import Script from 'next/script';
import {
    GA_MEASUREMENT_ID_PATTERN,
    GOOGLE_ADS_ID_PATTERN,
    GOOGLE_ADS_LABEL_PATTERN,
    buildGoogleAdsSendTo,
    buildGtagInitScript,
    resolveGoogleAdsId,
    resolveGoogleAdsLineLabel,
} from '@/lib/google-ads-tag';
import { GoogleAdsLineClickTracker } from '@/components/analytics/GoogleAdsLineClickTracker';
import { resolveGtmId } from '@/lib/gtm';

export { resolveGoogleAdsId, resolveGoogleAdsLineLabel };

/**
 * GA4 / Google タグの測定IDを環境変数から解決する
 * 公開用の NEXT_PUBLIC_GA_MEASUREMENT_ID を優先し、未設定時はサーバー環境変数 GA4_MEASUREMENT_ID を参照する
 */
export function resolveGaMeasurementId(): string | null {
    const rawId =
        process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() ||
        process.env.GA4_MEASUREMENT_ID?.trim();

    if (!rawId || !GA_MEASUREMENT_ID_PATTERN.test(rawId)) {
        return null;
    }

    return rawId;
}

interface GoogleAnalyticsProps {
    measurementId?: string | null;
    googleAdsId?: string | null;
    googleAdsLineLabel?: string | null;
}

/**
 * 公開サイト向け GA4 / Google 広告 (gtag.js) 読み込みコンポーネント（Server Component）
 * 二重計測を防ぐため、初回ページビュー計測とSPA遷移計測は gtag('config') の標準挙動に委ね、
 * レイアウト跨ぎ遷移時の再初期化は window.__spGa4Configured / window.__spGoogleAdsConfigured フラグで抑止する
 */
export function GoogleAnalytics({
    measurementId,
    googleAdsId,
    googleAdsLineLabel,
}: GoogleAnalyticsProps = {}) {
    // GTM が有効な場合は GTM 側から GA4 を配信するため、GA4 の直接 gtag('config') による二重計測を抑止する
    const gtmActive = measurementId === undefined && resolveGtmId() !== null;
    const candidate = gtmActive
        ? null
        : measurementId !== undefined
          ? measurementId?.trim()
          : resolveGaMeasurementId();
    const resolvedId = candidate && GA_MEASUREMENT_ID_PATTERN.test(candidate) ? candidate : null;

    const adsCandidate = googleAdsId !== undefined ? googleAdsId?.trim() : resolveGoogleAdsId();
    const resolvedAdsId = adsCandidate && GOOGLE_ADS_ID_PATTERN.test(adsCandidate) ? adsCandidate : null;

    const labelCandidate =
        googleAdsLineLabel !== undefined ? googleAdsLineLabel?.trim() : resolveGoogleAdsLineLabel();
    const resolvedLineLabel =
        labelCandidate && GOOGLE_ADS_LABEL_PATTERN.test(labelCandidate) ? labelCandidate : null;

    const primaryTagId = resolvedId ?? resolvedAdsId;
    if (!primaryTagId) {
        return null;
    }

    const initScript = buildGtagInitScript(resolvedId, resolvedAdsId);
    const lineConversionSendTo = buildGoogleAdsSendTo(resolvedAdsId, resolvedLineLabel);

    return (
        <>
            <Script
                id="ga4-gtag-src"
                src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(primaryTagId)}`}
                strategy="afterInteractive"
            />
            <Script id="ga4-gtag-init" strategy="afterInteractive">
                {initScript}
            </Script>
            {lineConversionSendTo ? (
                <GoogleAdsLineClickTracker sendTo={lineConversionSendTo} />
            ) : null}
        </>
    );
}
