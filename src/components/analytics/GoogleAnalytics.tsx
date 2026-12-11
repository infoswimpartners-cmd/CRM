import Script from 'next/script';

const GA_MEASUREMENT_ID_PATTERN = /^(G|AW|GT)-[A-Z0-9]+$/i;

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
}

/**
 * 公開サイト向け GA4 (gtag.js) 読み込みコンポーネント（Server Component）
 * 二重計測を防ぐため、初回ページビュー計測とSPA遷移計測は gtag('config') の標準挙動に委ね、
 * レイアウト跨ぎ遷移時の再初期化は window.__spGa4Configured フラグで抑止する
 */
export function GoogleAnalytics({ measurementId }: GoogleAnalyticsProps = {}) {
    const candidate = measurementId !== undefined ? measurementId?.trim() : resolveGaMeasurementId();
    const resolvedId = candidate && GA_MEASUREMENT_ID_PATTERN.test(candidate) ? candidate : null;

    if (!resolvedId) {
        return null;
    }

    return (
        <>
            <Script
                id="ga4-gtag-src"
                src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(resolvedId)}`}
                strategy="afterInteractive"
            />
            <Script id="ga4-gtag-init" strategy="afterInteractive">
                {`window.dataLayer = window.dataLayer || [];
function gtag(){window.dataLayer.push(arguments);}
window.gtag = window.gtag || gtag;
if (!window.__spGa4Configured) {
  window.__spGa4Configured = true;
  window.gtag('js', new Date());
  window.gtag('config', ${JSON.stringify(resolvedId)});
}`}
            </Script>
        </>
    );
}
