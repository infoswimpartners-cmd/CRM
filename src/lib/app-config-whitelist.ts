/**
 * 公開 Server Action `getAppConfig()` で取得を許可するキーの厳格なホワイトリスト定義。
 * 未認証またはクライアント側から任意の app_configs キーが読み取られることを防ぐ。
 */

/** 完全一致で公開を許可するキー */
export const PUBLIC_APP_CONFIG_EXACT_KEYS: ReadonlySet<string> = new Set([
    'enroll_consent_terms',
    'enroll_rules_terms',
    'enroll_show_single_prices',
    'trio_facilities',
    'terms_of_service_trial',
])

/** 接頭辞一致で公開を許可するキー */
export const PUBLIC_APP_CONFIG_PREFIXES = ['trio_access_'] as const

/** DB（app_configs）での保存・取得を明示的に禁止するキー */
export const FORBIDDEN_APP_CONFIG_KEYS: ReadonlySet<string> = new Set([
    'line_channel_access_token',
])

/**
 * 公開 `getAppConfig()` で参照可能なキーかどうかを判定する。
 * 前後の空白を含む不正なキーや、接頭辞のみで識別子が空のキーは拒否する。
 */
export function isPublicAppConfigKey(key: string): boolean {
    if (!key || typeof key !== 'string' || key !== key.trim()) {
        return false
    }

    if (PUBLIC_APP_CONFIG_EXACT_KEYS.has(key)) {
        return true
    }

    for (const prefix of PUBLIC_APP_CONFIG_PREFIXES) {
        if (key.startsWith(prefix) && key.slice(prefix.length).trim().length > 0) {
            return true
        }
    }

    return false
}

/**
 * DB保存が禁止された機密キーかどうかを判定する。
 */
export function isForbiddenAppConfigKey(key: string): boolean {
    if (!key || typeof key !== 'string') {
        return false
    }
    return FORBIDDEN_APP_CONFIG_KEYS.has(key.trim())
}
