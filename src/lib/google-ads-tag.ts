/**
 * Google広告（AW-）タグおよび LINE 登録ボタンクリックコンバージョン計測用ヘルパー
 * React / Next.js ランタイムに依存しない純粋関数として定義し、単体テスト可能に保つ
 */

export const GA_MEASUREMENT_ID_PATTERN = /^(G|AW|GT)-[A-Z0-9]+$/i;
export const GOOGLE_ADS_ID_PATTERN = /^AW-[A-Z0-9]+$/i;
export const GOOGLE_ADS_LABEL_PATTERN = /^[A-Za-z0-9_-]+$/;

/** 自社ドメイン（/go/line 中継リンクの判定に使用） */
const OWN_SITE_HOSTNAMES = new Set([
    'swim-partners.com',
    'www.swim-partners.com',
    'manager.swim-partners.com',
]);

/**
 * 環境変数 NEXT_PUBLIC_GOOGLE_ADS_ID から Google 広告コンバージョンID（AW-XXXXXXXXXX）を解決する
 * 未設定または不正な形式の場合は null を返す
 */
export function resolveGoogleAdsId(
    env: Record<string, string | undefined> = process.env
): string | null {
    const rawId = env.NEXT_PUBLIC_GOOGLE_ADS_ID?.trim();
    if (!rawId || !GOOGLE_ADS_ID_PATTERN.test(rawId)) {
        return null;
    }
    return rawId;
}

/**
 * 環境変数 NEXT_PUBLIC_GOOGLE_ADS_LINE_LABEL から LINE 登録クリック用コンバージョンラベルを解決する
 * 未設定または不正な形式の場合は null を返す
 */
export function resolveGoogleAdsLineLabel(
    env: Record<string, string | undefined> = process.env
): string | null {
    const rawLabel = env.NEXT_PUBLIC_GOOGLE_ADS_LINE_LABEL?.trim();
    if (!rawLabel || !GOOGLE_ADS_LABEL_PATTERN.test(rawLabel)) {
        return null;
    }
    return rawLabel;
}

/**
 * Google広告の send_to パラメータ（AW-ID/LABEL）を組み立てる
 * ID またはラベルのいずれかが未設定・不正な場合は null を返す
 */
export function buildGoogleAdsSendTo(
    adsId: string | null | undefined,
    label: string | null | undefined
): string | null {
    const trimmedId = adsId?.trim();
    const trimmedLabel = label?.trim();
    if (
        !trimmedId ||
        !trimmedLabel ||
        !GOOGLE_ADS_ID_PATTERN.test(trimmedId) ||
        !GOOGLE_ADS_LABEL_PATTERN.test(trimmedLabel)
    ) {
        return null;
    }
    return `${trimmedId}/${trimmedLabel}`;
}

/**
 * gtag.js 初期化スクリプト文字列を生成する
 * - googleAdsId が未設定のときは従来の GA4 のみの初期化コードと同一になる
 * - GA4 と Google 広告の両方が設定されているときは同一 gtag 上で両方の config を送信する
 */
export function buildGtagInitScript(
    gaMeasurementId: string | null,
    googleAdsId: string | null
): string {
    const lines = [
        'window.dataLayer = window.dataLayer || [];',
        'function gtag(){window.dataLayer.push(arguments);}',
        'window.gtag = window.gtag || gtag;',
    ];

    if (gaMeasurementId) {
        lines.push(
            'if (!window.__spGa4Configured) {',
            '  window.__spGa4Configured = true;',
            "  window.gtag('js', new Date());",
            `  window.gtag('config', ${JSON.stringify(gaMeasurementId)});`,
            '}'
        );
    } else if (googleAdsId) {
        // GA4 未設定で Google 広告のみ有効な場合も js コマンドを一度だけ初期化する
        lines.push(
            'if (!window.__spGtagJsInitialized) {',
            '  window.__spGtagJsInitialized = true;',
            "  window.gtag('js', new Date());",
            '}'
        );
    }

    if (googleAdsId) {
        lines.push(
            'if (!window.__spGoogleAdsConfigured) {',
            '  window.__spGoogleAdsConfigured = true;',
            `  window.gtag('config', ${JSON.stringify(googleAdsId)});`,
            '}'
        );
    }

    return lines.join('\n');
}

/**
 * クリックされたリンクの href が LINE 登録ボタン（lin.ee 直接リンクまたは自社 /go/line 中継）かどうかを判定する
 */
export function isLineRegistrationHref(
    href: string | null | undefined,
    baseOrigin = 'https://swim-partners.com'
): boolean {
    const trimmed = href?.trim();
    if (!trimmed || trimmed.startsWith('#')) {
        return false;
    }

    let parsed: URL;
    try {
        parsed = new URL(trimmed, baseOrigin);
    } catch {
        return false;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return false;
    }

    const hostname = parsed.hostname.toLowerCase();
    // 直接 lin.ee（またはサブドメイン）を指すリンク
    if (hostname === 'lin.ee' || hostname.endsWith('.lin.ee')) {
        return true;
    }

    // 自社オリジンまたは公開ドメインの /go/line 中継リンク
    let normalizedBaseOrigin = '';
    try {
        normalizedBaseOrigin = new URL(baseOrigin).origin;
    } catch {
        normalizedBaseOrigin = '';
    }

    const isOwnOrigin =
        (normalizedBaseOrigin !== '' && parsed.origin === normalizedBaseOrigin) ||
        OWN_SITE_HOSTNAMES.has(hostname);

    if (
        isOwnOrigin &&
        (parsed.pathname === '/go/line' || parsed.pathname.startsWith('/go/line/'))
    ) {
        return true;
    }

    return false;
}

/**
 * Google広告の LINE 登録クリックコンバージョンイベントを gtag 経由で送信する
 * sendTo または gtagFn が利用不可の場合は送信せず false を返す
 */
export function fireGoogleAdsLineConversion(
    gtagFn: ((...args: unknown[]) => void) | undefined,
    sendTo: string | null | undefined
): boolean {
    if (typeof gtagFn !== 'function' || !sendTo) {
        return false;
    }

    const slashIndex = sendTo.indexOf('/');
    if (slashIndex <= 0) {
        return false;
    }

    const adsId = sendTo.slice(0, slashIndex);
    const label = sendTo.slice(slashIndex + 1);
    if (!GOOGLE_ADS_ID_PATTERN.test(adsId) || !GOOGLE_ADS_LABEL_PATTERN.test(label)) {
        return false;
    }

    gtagFn('event', 'conversion', { send_to: sendTo });
    return true;
}
