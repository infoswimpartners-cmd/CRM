import Script from 'next/script';

const CLARITY_PROJECT_ID_PATTERN = /^[a-z0-9]{6,20}$/i;

/**
 * Microsoft Clarity のプロジェクトIDを環境変数から解決する
 * 公開用の NEXT_PUBLIC_CLARITY_PROJECT_ID を優先し、未設定時はサーバー環境変数 CLARITY_PROJECT_ID を参照する
 */
export function resolveClarityProjectId(
    env: Record<string, string | undefined> = process.env
): string | null {
    const rawId =
        env.NEXT_PUBLIC_CLARITY_PROJECT_ID?.trim() ||
        env.CLARITY_PROJECT_ID?.trim();

    if (!rawId || !CLARITY_PROJECT_ID_PATTERN.test(rawId)) {
        return null;
    }

    return rawId;
}

interface MicrosoftClarityProps {
    projectId?: string | null;
}

/**
 * 公開サイト向け Microsoft Clarity 読み込みコンポーネント（Server Component）
 * 環境変数が未設定の場合は何も出力せず、設定時のみ window.__spClarityConfigured ガード付きで初期化する
 */
export function MicrosoftClarity({ projectId }: MicrosoftClarityProps = {}) {
    const candidate = projectId !== undefined ? projectId?.trim() : resolveClarityProjectId();
    const resolvedId = candidate && CLARITY_PROJECT_ID_PATTERN.test(candidate) ? candidate : null;

    if (!resolvedId) {
        return null;
    }

    return (
        <Script id="microsoft-clarity-init" strategy="afterInteractive">
            {`(function(c,l,a,r,i,t,y){
  if (c.__spClarityConfigured) return;
  c.__spClarityConfigured = true;
  c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
  t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
  y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
})(window, document, "clarity", "script", ${JSON.stringify(resolvedId)});`}
        </Script>
    );
}
