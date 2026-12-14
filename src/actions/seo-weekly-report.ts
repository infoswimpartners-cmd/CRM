'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { MASTER_CACHE_TAGS } from '@/lib/master-cache';
import { sendGoogleChatMessage } from '@/lib/google-chat';
import {
    SEO_WEEKLY_CHAT_CONFIG_KEY,
    validateSeoChatWebhookTarget,
    type SeoWeeklyChatConfigPublicSummary,
    type SeoWeeklyChatConfigRecord,
} from '@/lib/kgi-config';
import {
    formatWeeklySeoGrowthChatMessage,
    getLatestWeeklySeoGrowthHistory,
    getSeoWeeklyChatConfigSummary,
    resolveSeoWeeklyChatDestination,
    runWeeklySeoGrowthPipeline,
} from '@/lib/site/weekly-seo-growth';

/**
 * 管理者（admin / owner）認証を検証し、実行ユーザーIDを返す
 */
async function requireAdminUser(): Promise<{
    authorized: boolean;
    userId?: string;
    error?: string;
}> {
    const { createClient } = await import('@/lib/supabase/server');
    const supabase = await createClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
        return { authorized: false, error: 'ログインが必要です。' };
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();

    if (profile?.role !== 'admin' && profile?.role !== 'owner') {
        return { authorized: false, error: '管理者権限が必要です。' };
    }

    return { authorized: true, userId: user.id };
}

function parseExistingRecord(rawValue: unknown): SeoWeeklyChatConfigRecord | null {
    if (!rawValue) return null;
    try {
        const parsed = typeof rawValue === 'string' ? JSON.parse(rawValue) : rawValue;
        if (parsed && typeof parsed === 'object' && typeof parsed.webhookUrl === 'string') {
            return parsed as SeoWeeklyChatConfigRecord;
        }
    } catch {
        // 無効なJSONは無視
    }
    return null;
}

/**
 * オーナー専用 Google Chat 週次SEO・KGIレポート通知先を保存する
 */
export async function saveSeoWeeklyReportChatConfig(input: {
    webhookUrl?: string;
    spaceLabel?: string;
    enabled: boolean;
}): Promise<{
    success: boolean;
    error?: string;
    summary?: SeoWeeklyChatConfigPublicSummary;
}> {
    try {
        const auth = await requireAdminUser();
        if (!auth.authorized) {
            return { success: false, error: auth.error };
        }

        const supabaseAdmin = createAdminClient();
        if (!supabaseAdmin) {
            return { success: false, error: 'データベース接続に失敗しました。' };
        }

        const { data: existingRow } = await supabaseAdmin
            .from('app_configs')
            .select('value')
            .eq('key', SEO_WEEKLY_CHAT_CONFIG_KEY)
            .maybeSingle();
        const existingRecord = parseExistingRecord(existingRow?.value);

        const rawInputUrl = String(input.webhookUrl || '').trim();
        let targetWebhookUrl = '';

        if (rawInputUrl) {
            const validated = validateSeoChatWebhookTarget(rawInputUrl);
            if (!validated.valid || !validated.normalized) {
                return {
                    success: false,
                    error: validated.error || 'Webhook URL の形式が正しくありません。',
                };
            }
            targetWebhookUrl = validated.normalized;
        } else if (existingRecord?.webhookUrl) {
            const validatedExisting = validateSeoChatWebhookTarget(
                existingRecord.webhookUrl
            );
            if (validatedExisting.valid && validatedExisting.normalized) {
                targetWebhookUrl = validatedExisting.normalized;
            }
        }

        if (!targetWebhookUrl) {
            return {
                success: false,
                error:
                    'Google Chat Webhook URL（またはスペースID）を入力してください。',
            };
        }

        const spaceLabel =
            String(input.spaceLabel || '').trim() ||
            existingRecord?.spaceLabel ||
            'オーナー専用 経営・SEOレポート';

        const nextRecord: SeoWeeklyChatConfigRecord = {
            webhookUrl: targetWebhookUrl,
            spaceLabel,
            enabled: Boolean(input.enabled),
            updatedAt: new Date().toISOString(),
            updatedBy: auth.userId,
        };

        const { error } = await supabaseAdmin.from('app_configs').upsert(
            {
                key: SEO_WEEKLY_CHAT_CONFIG_KEY,
                value: JSON.stringify(nextRecord),
                description:
                    '週次SEO・KGIレポート オーナー専用Google Chat通知先設定',
                updated_at: nextRecord.updatedAt,
            },
            { onConflict: 'key' }
        );

        if (error) {
            console.error('[saveSeoWeeklyReportChatConfig] upsert error:', error);
            return { success: false, error: '設定の保存に失敗しました。' };
        }

        revalidateTag(MASTER_CACHE_TAGS.APP_CONFIGS, { expire: 0 });
        revalidatePath('/admin/analytics');

        const summary = await getSeoWeeklyChatConfigSummary();
        return { success: true, summary };
    } catch (err) {
        console.error('[saveSeoWeeklyReportChatConfig] Exception:', err);
        return { success: false, error: '設定の保存中にエラーが発生しました。' };
    }
}

/**
 * オーナー専用 Google Chat 週次SEO・KGIレポート通知先設定を削除する
 */
export async function deleteSeoWeeklyReportChatConfig(): Promise<{
    success: boolean;
    error?: string;
    summary?: SeoWeeklyChatConfigPublicSummary;
}> {
    try {
        const auth = await requireAdminUser();
        if (!auth.authorized) {
            return { success: false, error: auth.error };
        }

        const supabaseAdmin = createAdminClient();
        if (!supabaseAdmin) {
            return { success: false, error: 'データベース接続に失敗しました。' };
        }

        const { error } = await supabaseAdmin
            .from('app_configs')
            .delete()
            .eq('key', SEO_WEEKLY_CHAT_CONFIG_KEY);

        if (error) {
            console.error('[deleteSeoWeeklyReportChatConfig] delete error:', error);
            return { success: false, error: '設定の削除に失敗しました。' };
        }

        revalidateTag(MASTER_CACHE_TAGS.APP_CONFIGS, { expire: 0 });
        revalidatePath('/admin/analytics');

        const summary = await getSeoWeeklyChatConfigSummary();
        return { success: true, summary };
    } catch (err) {
        console.error('[deleteSeoWeeklyReportChatConfig] Exception:', err);
        return { success: false, error: '設定の解除中にエラーが発生しました。' };
    }
}

/**
 * 設定済みのオーナー専用 Google Chat スペースへテストレポートを送信する
 */
export async function sendTestSeoWeeklyReportChat(): Promise<{
    success: boolean;
    error?: string;
    spaceLabel?: string;
}> {
    try {
        const auth = await requireAdminUser();
        if (!auth.authorized) {
            return { success: false, error: auth.error };
        }

        const supabaseAdmin = createAdminClient();
        const destination = await resolveSeoWeeklyChatDestination(supabaseAdmin);

        if (!destination) {
            return {
                success: false,
                error:
                    '有効な通知先が設定されていません。Webhook URLを入力し「週次自動通知を有効にする」にチェックを入れて保存してください。',
            };
        }

        const history = await getLatestWeeklySeoGrowthHistory();
        let snapshot = history?.snapshots?.[0] ?? null;

        if (!snapshot || !snapshot.kgiProgress) {
            const refreshed = await runWeeklySeoGrowthPipeline({
                skipNotification: true,
            });
            snapshot = refreshed.snapshot;
        }

        const message = formatWeeklySeoGrowthChatMessage(snapshot, {
            isTest: true,
        });
        const sent = await sendGoogleChatMessage(destination.webhookUrl, message);

        if (!sent) {
            return {
                success: false,
                error:
                    'Google Chat への送信に失敗しました。Webhook URL が有効かご確認ください。',
            };
        }

        revalidatePath('/admin/analytics');
        return { success: true, spaceLabel: destination.spaceLabel };
    } catch (err) {
        console.error('[sendTestSeoWeeklyReportChat] Exception:', err);
        return {
            success: false,
            error: 'テスト送信中にエラーが発生しました。',
        };
    }
}
