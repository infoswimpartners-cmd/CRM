/**
 * LINE / LIFF アクセストラッキングおよびタグ管理サービス層
 * 
 * 責務:
 *   1. LIFFアクセス・クリックログの安全な記録（DBテーブル＋app_configsフォールバック）
 *   2. フォーム閲覧時（trial_form_viewed）および申込完了時（trial_applied）のタグ自動付与
 *   3. ログの集計（総アクセス数、ユニーク数、申込完了数、CVR）
 *   4. タグに基づくユーザー・生徒のセグメント抽出判定
 */

import { createAdminClient } from '@/lib/supabase/admin';
import {
    LineAccessLog,
    LineUserTag,
    TrackingKpiSummary,
    TagSummaryItem,
    RecordAccessParams,
    LineActivityType,
    LineUserActivity,
    ActivityKpiSummary,
} from '@/types/line-tracking';
import {
    GA4AttributionData,
    mergeAttribution,
    parseGaClientId,
    parseGaSessionId,
    parseGoogleAdsClickId,
    sanitizeLandingPage,
} from '@/lib/ga4-attribution';
import { isBotUserAgent } from '@/lib/bot-detection';

// 定数: デフォルト標準タグ
export const STANDARD_TAGS = {
    TRIAL_DONE: 'trial_done',              // 体験レッスン受講済
    FORM_VIEWED: 'trial_form_viewed',      // 体験申込フォーム閲覧
    FORM_CONFIRMED: 'trial_form_confirmed', // 体験申込フォーム確認画面閲覧（入力完了・未申込）
    FORM_APPLIED: 'trial_applied',         // 体験申込完了
    FRIEND_ONLY: 'friend_only',            // 友だち追加のみ
    INQUIRED: 'inquired',                  // 問い合わせ・相談中
    RICHMENU_CONSULT: 'richmenu_consult',  // リッチメニュー相談ボタンタップ
    RICHMENU_CONSULT_FOLLOWUP_SENT: 'richmenu_consult_followup_sent', // 相談ボタン未返信フォロー送信済
    REFERRAL: 'referral_lead',             // お友達紹介キャンペーン経由
    CART_RECOVERY_SENT: 'cart_recovery_sent', // カゴ落ちフォロー送信済
    CONFIRM_ABANDON_RECOVERY_SENT: 'confirm_abandon_recovery_sent', // フォーム確認後未申込の即時フォロー送信済
    CONFIRM_30M_FOLLOWUP_SENT: 'confirm_30m_followup_sent', // フォーム確認後30分フォロー送信済
    INACTIVE_FOLLOW_RECOVERY_SENT: 'inactive_follow_recovery_sent', // 友だち追加1時間後未アクションフォロー送信済
    TRIAL_FOLLOWUP_SENT: 'trial_followup_sent', // 体験レッスン終了後フォロー送信済
    AUDIENCE_KIDS: 'audience:kids',        // 対象: キッズ/ジュニア
    AUDIENCE_ADULT: 'audience:adult',      // 対象: 大人/マスターズ
} as const;

export const TAG_LABELS: Record<string, { label: string; category: string; description: string }> = {
    [STANDARD_TAGS.TRIAL_DONE]: {
        label: '体験受講後',
        category: 'status',
        description: '体験レッスンを受講完了した生徒'
    },
    [STANDARD_TAGS.FORM_VIEWED]: {
        label: '体験フォーム閲覧',
        category: 'behavior',
        description: 'リッチメニュー等から体験予約フォーム（LIFF）を開いたユーザー'
    },
    [STANDARD_TAGS.FORM_CONFIRMED]: {
        label: 'フォーム確認済未申込',
        category: 'behavior',
        description: '体験予約フォームで全項目を入力し、確認画面まで進んだが最終申込を完了していないユーザー'
    },
    [STANDARD_TAGS.FORM_APPLIED]: {
        label: '体験申込完了',
        category: 'status',
        description: '体験予約フォームから正式にレッスン申込を完了したユーザー'
    },
    [STANDARD_TAGS.REFERRAL]: {
        label: 'お友達紹介経由',
        category: 'campaign',
        description: 'ご紹介者様のお名前を入力して申し込んだ、または紹介導線から訪問したユーザー'
    },
    [STANDARD_TAGS.FRIEND_ONLY]: {
        label: '友だち追加のみ',
        category: 'status',
        description: '公式LINEを追加したがまだ申込をしていないユーザー'
    },
    [STANDARD_TAGS.INQUIRED]: {
        label: '問い合わせ・相談中',
        category: 'status',
        description: '公式LINEから相談・問い合わせメッセージを送信したユーザー'
    },
    [STANDARD_TAGS.RICHMENU_CONSULT]: {
        label: 'リッチメニュー相談ボタン',
        category: 'behavior',
        description: '公式LINEリッチメニューの相談ボタン（定型文）をタップしたユーザー'
    },
    [STANDARD_TAGS.RICHMENU_CONSULT_FOLLOWUP_SENT]: {
        label: '相談ボタン未返信フォロー済',
        category: 'automation',
        description: 'リッチメニュー相談ボタン押下後に2通目の返信がないユーザーへ確認フォローを送信済み'
    },
    [STANDARD_TAGS.CART_RECOVERY_SENT]: {
        label: 'カゴ落ちフォロー送信済',
        category: 'automation',
        description: 'フォーム閲覧後未完了者への自動リマインドを送信完了したユーザー'
    },
    [STANDARD_TAGS.CONFIRM_ABANDON_RECOVERY_SENT]: {
        label: '確認後即時フォロー送信済',
        category: 'automation',
        description: 'フォーム確認後未申込の離脱者へ即時フォローメッセージを送信完了したユーザー'
    },
    [STANDARD_TAGS.CONFIRM_30M_FOLLOWUP_SENT]: {
        label: '確認後30分フォロー送信済',
        category: 'automation',
        description: 'フォーム確認画面到達から30分経過した未申込の離脱者へ再開リマインドを送信完了したユーザー'
    },
    [STANDARD_TAGS.INACTIVE_FOLLOW_RECOVERY_SENT]: {
        label: '追加1時間フォロー送信済',
        category: 'automation',
        description: '友だち追加後1時間未アクションのユーザーへ自動フォローメッセージを送信完了したユーザー'
    },
    [STANDARD_TAGS.TRIAL_FOLLOWUP_SENT]: {
        label: '体験後フォロー送信済',
        category: 'automation',
        description: '体験レッスン報告完了後のアンケート・入会案内メッセージを送信完了したユーザー'
    },
    [STANDARD_TAGS.AUDIENCE_KIDS]: {
        label: '対象: キッズ/ジュニア',
        category: 'audience',
        description: 'お子様向けのレッスンを希望・受講されているユーザー'
    },
    [STANDARD_TAGS.AUDIENCE_ADULT]: {
        label: '対象: 大人/マスターズ',
        category: 'audience',
        description: '大人向けのレッスンやフォーム改善を希望・受講されているユーザー'
    }
};

// ==============================================================================
// 1. LIFFアクセスログの記録
// ==============================================================================

function isMissingColumnError(err: { code?: unknown; message?: unknown } | null | undefined): boolean {
    const code = String(err?.code || '');
    const msg = String(err?.message || '').toLowerCase();
    return code === 'PGRST204' || code === '42703' || msg.includes('column') || msg.includes('schema cache');
}

function asOptionalString(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
}

/**
 * LIFFやWebフォームへのアクセスを記録し、自動タグ付与を実行します
 */
export async function recordAccessLog(params: RecordAccessParams): Promise<LineAccessLog> {
    const supabase = createAdminClient();
    const now = new Date().toISOString();
    const logId = crypto.randomUUID();

    const mergedMetadata: Record<string, unknown> = {
        ...(params.step ? { step: params.step } : {}),
        ...(params.metadata || {}),
    };

    const resolvedGaClientId =
        parseGaClientId(
            asOptionalString(params.gaClientId) ||
            asOptionalString(mergedMetadata.ga_client_id) ||
            asOptionalString(mergedMetadata.client_id)
        ) || null;
    const resolvedGaSessionId =
        parseGaSessionId(
            asOptionalString(params.gaSessionId) ||
            asOptionalString(mergedMetadata.ga_session_id) ||
            asOptionalString(mergedMetadata.session_id)
        ) || null;
    const resolvedGclid =
        parseGoogleAdsClickId(asOptionalString(params.gclid) || asOptionalString(mergedMetadata.gclid)) || null;
    const resolvedWbraid =
        parseGoogleAdsClickId(asOptionalString(params.wbraid) || asOptionalString(mergedMetadata.wbraid)) || null;
    const resolvedGbraid =
        parseGoogleAdsClickId(asOptionalString(params.gbraid) || asOptionalString(mergedMetadata.gbraid)) || null;
    const resolvedUtmTerm =
        asOptionalString(params.utmTerm) || asOptionalString(mergedMetadata.utm_term) || null;
    const resolvedUtmContent =
        asOptionalString(params.utmContent) || asOptionalString(mergedMetadata.utm_content) || null;
    const resolvedLandingPage =
        sanitizeLandingPage(
            asOptionalString(params.landingPage) ||
            asOptionalString(mergedMetadata.landing_page) ||
            asOptionalString(mergedMetadata.page_path)
        ) || null;

    const baseAccessLog: LineAccessLog = {
        id: logId,
        created_at: now,
        line_user_id: params.lineUserId || null,
        display_name: params.displayName || null,
        form_type: params.formType || 'trial',
        referrer_name: params.referrerName || null,
        page_url: params.pageUrl || null,
        utm_source: params.utmSource || asOptionalString(mergedMetadata.utm_source) || null,
        utm_medium: params.utmMedium || asOptionalString(mergedMetadata.utm_medium) || null,
        utm_campaign: params.utmCampaign || asOptionalString(mergedMetadata.utm_campaign) || null,
        user_agent: params.userAgent || null,
        is_converted: false,
        metadata: mergedMetadata
    };

    const accessLog: LineAccessLog = {
        ...baseAccessLog,
        ga_client_id: resolvedGaClientId,
        ga_session_id: resolvedGaSessionId,
        gclid: resolvedGclid,
        wbraid: resolvedWbraid,
        gbraid: resolvedGbraid,
        utm_term: resolvedUtmTerm,
        utm_content: resolvedUtmContent,
        landing_page: resolvedLandingPage,
    };

    // 1. line_access_logs テーブルへの保存試行（拡張カラム未適用時はベースカラムへフォールバック）
    try {
        const { error } = await supabase
            .from('line_access_logs')
            .insert(accessLog);

        if (error) {
            if (isMissingColumnError(error)) {
                const { error: baseErr } = await supabase
                    .from('line_access_logs')
                    .insert(baseAccessLog);
                if (baseErr) {
                    await fallbackSaveAccessLog(accessLog);
                }
            } else {
                // テーブル未作成エラー等の場合はapp_configsへフォールバック
                await fallbackSaveAccessLog(accessLog);
            }
        }
    } catch {
        await fallbackSaveAccessLog(accessLog);
    }

    // 2. LINE User IDが存在する場合、体験フォームの通常ステップのみ閲覧/確認タグ付与・行動監視記録を実行
    const isTrialFlow = params.formType === 'trial' || params.formType === 'trial_confirm';
    const isStandardTrialStep = !params.step || params.step === 'view' || params.step === 'confirm';
    if (params.lineUserId && isTrialFlow && isStandardTrialStep) {
        try {
            await addTagToUser(params.lineUserId, STANDARD_TAGS.FORM_VIEWED, {
                category: 'behavior',
                displayName: params.displayName || undefined,
                metadata: {
                    first_viewed_at: now,
                    form_type: params.formType,
                    referrer_name: params.referrerName || null
                }
            });

            // フォーム確認画面到達（step === 'confirm' または formType === 'trial_confirm'）の場合
            if (params.step === 'confirm' || params.formType === 'trial_confirm') {
                await addTagToUser(params.lineUserId, STANDARD_TAGS.FORM_CONFIRMED, {
                    category: 'behavior',
                    displayName: params.displayName || undefined,
                    metadata: {
                        first_confirmed_at: now,
                        last_confirmed_at: now,
                        form_type: params.formType,
                        referrer_name: params.referrerName || null
                    }
                });
            }

            // 紹介者名がある場合は紹介タグも付与
            if (params.referrerName) {
                await addTagToUser(params.lineUserId, STANDARD_TAGS.REFERRAL, {
                    category: 'campaign',
                    displayName: params.displayName || undefined,
                    metadata: { referrer_name: params.referrerName }
                });
            }

            // 3. アクティビティログへの行動監視記録
            const isConfirm = params.step === 'confirm' || params.formType === 'trial_confirm';
            await recordUserActivity({
                lineUserId: params.lineUserId,
                displayName: params.displayName || undefined,
                activityType: isConfirm ? 'form_confirm' : 'form_view',
                activityTitle: isConfirm ? '体験申込フォーム確認画面を閲覧' : '体験申込フォームを閲覧 (LIFF)',
                activityDetail: params.pageUrl || `フォーム種別: ${params.formType}${params.referrerName ? ` (紹介者: ${params.referrerName})` : ''}`,
                metadata: {
                    form_type: params.formType,
                    referrer_name: params.referrerName || null,
                    page_url: params.pageUrl || null,
                    utm_source: params.utmSource || null,
                }
            });
        } catch (tagErr) {
            console.error('[LineTrackingService] Tag assign error on access:', tagErr);
        }
    }

    return accessLog;
}

/**
 * フォーム確認画面到達を明示的に記録し、trial_form_confirmed タグを付与します
 */
export async function recordConfirmStep(params: RecordAccessParams): Promise<LineAccessLog> {
    return recordAccessLog({
        ...params,
        step: 'confirm',
        formType: params.formType || 'trial_confirm',
        metadata: {
            ...params.metadata,
            confirmed_at: new Date().toISOString(),
        }
    });
}

/**
 * フォーム確認画面からの離脱ビーコンを記録します
 */
export async function recordConfirmAbandon(params: {
    lineUserId?: string | null;
    displayName?: string | null;
    pageUrl?: string | null;
}): Promise<boolean> {
    if (!params.lineUserId) return false;
    const now = new Date().toISOString();

    try {
        await addTagToUser(params.lineUserId, STANDARD_TAGS.FORM_CONFIRMED, {
            category: 'behavior',
            displayName: params.displayName || undefined,
            metadata: {
                abandoned_at: now,
                page_url: params.pageUrl || null,
            }
        });
        return true;
    } catch (err) {
        console.error('[LineTrackingService] Failed to record confirm abandon:', err);
        return false;
    }
}

// ==============================================================================
// 2. 申込完了（コンバージョン）の記録
// ==============================================================================

/**
 * ユーザーの体験申込完了を記録し、アクセスログをCV済に更新し、タグを付与します
 */
export async function markConversionForUser(
    lineUserId: string,
    studentId?: string,
    referrerName?: string
): Promise<boolean> {
    if (!lineUserId) return false;
    const supabase = createAdminClient();
    const now = new Date().toISOString();

    // 1. 直近のアクセスログを更新
    try {
        const { error } = await supabase
            .from('line_access_logs')
            .update({
                is_converted: true,
                converted_at: now,
                student_id: studentId || null
            })
            .eq('line_user_id', lineUserId)
            .order('created_at', { ascending: false })
            .limit(1);

        if (error) {
            await fallbackMarkConversion(lineUserId, studentId, now);
        }
    } catch {
        await fallbackMarkConversion(lineUserId, studentId, now);
    }

    // 2. trial_applied タグを付与
    try {
        await addTagToUser(lineUserId, STANDARD_TAGS.FORM_APPLIED, {
            category: 'status',
            studentId,
            metadata: {
                applied_at: now,
                referrer_name: referrerName || null
            }
        });

        if (referrerName) {
            await addTagToUser(lineUserId, STANDARD_TAGS.REFERRAL, {
                category: 'campaign',
                studentId,
                metadata: { referrer_name: referrerName }
            });
        }

        // 3. アクティビティログへの行動監視記録
        await recordUserActivity({
            lineUserId,
            activityType: 'form_apply',
            activityTitle: '体験レッスンの申込を完了 (CV)',
            activityDetail: referrerName ? `ご紹介者様: ${referrerName}` : '体験予約フォームより正式申込完了',
            metadata: { student_id: studentId || null, referrer_name: referrerName || null }
        });
    } catch (tagErr) {
        console.error('[LineTrackingService] Failed to assign trial_applied tag:', tagErr);
    }

    return true;
}

/**
 * 非LIFF一般Webセッションの体験申込完了をアクセスログに反映する
 */
export async function markConversionForWebSession(
    webSessionId: string,
    studentId?: string
): Promise<boolean> {
    const trimmedSessionId = (webSessionId || '').trim();
    if (!trimmedSessionId) return false;

    const supabase = createAdminClient();
    const now = new Date().toISOString();

    try {
        const { data: latestLogs, error: searchError } = await supabase
            .from('line_access_logs')
            .select('id')
            .in('form_type', ['trial', 'trial_confirm'])
            .filter('metadata->>web_session_id', 'eq', trimmedSessionId)
            .order('created_at', { ascending: false })
            .limit(1);

        if (searchError || !latestLogs || latestLogs.length === 0) {
            return false;
        }

        const { error: updateError } = await supabase
            .from('line_access_logs')
            .update({
                is_converted: true,
                converted_at: now,
                student_id: studentId || null,
            })
            .eq('id', latestLogs[0].id);

        if (updateError) {
            console.warn('[LineTrackingService] Failed to update web session conversion:', updateError.message);
            return false;
        }
        return true;
    } catch (err) {
        console.warn('[LineTrackingService] Web session conversion update exception:', err);
        return false;
    }
}

// ==============================================================================
// 3. ユーザータグの付与・削除・取得
// ==============================================================================

/**
 * ユーザーへタグを付与（重複時はメタデータをマージ）
 */
export async function addTagToUser(
    lineUserId: string,
    tagName: string,
    options?: {
        category?: 'behavior' | 'status' | 'campaign' | 'automation' | 'audience' | 'custom';
        displayName?: string;
        studentId?: string;
        metadata?: Record<string, any>;
    }
): Promise<LineUserTag> {
    const supabase = createAdminClient();
    const now = new Date().toISOString();
    const tagRecord: LineUserTag = {
        id: crypto.randomUUID(),
        created_at: now,
        line_user_id: lineUserId,
        tag_name: tagName,
        tag_category: options?.category || 'behavior',
        display_name: options?.displayName || null,
        student_id: options?.studentId || null,
        metadata: options?.metadata || {}
    };

    try {
        const { data, error } = await supabase
            .from('line_user_tags')
            .upsert(
                {
                    line_user_id: lineUserId,
                    tag_name: tagName,
                    tag_category: options?.category || 'behavior',
                    display_name: options?.displayName || null,
                    student_id: options?.studentId || null,
                    metadata: options?.metadata || {}
                },
                { onConflict: 'line_user_id,tag_name' }
            )
            .select()
            .maybeSingle();

        if (error || !data) {
            return await fallbackAddUserTag(tagRecord);
        }
        return data as LineUserTag;
    } catch {
        return await fallbackAddUserTag(tagRecord);
    } finally {
        // タグ更新時は全ユーザータグマップの短期キャッシュを即座に破棄
        invalidateUserTagsMapCache();
    }
}

/**
 * ユーザーからタグを削除
 */
export async function removeTagFromUser(lineUserId: string, tagName: string): Promise<boolean> {
    const supabase = createAdminClient();
    try {
        const { error } = await supabase
            .from('line_user_tags')
            .delete()
            .eq('line_user_id', lineUserId)
            .eq('tag_name', tagName);

        if (error) {
            await fallbackRemoveUserTag(lineUserId, tagName);
        }
        return true;
    } catch {
        await fallbackRemoveUserTag(lineUserId, tagName);
        return true;
    } finally {
        // タグ削除時は全ユーザータグマップの短期キャッシュを即座に破棄
        invalidateUserTagsMapCache();
    }
}

/**
 * 特定のLINEユーザーが持っているタグ一覧を取得
 */
export async function getUserTags(lineUserId: string): Promise<string[]> {
    if (!lineUserId) return [];
    const supabase = createAdminClient();

    try {
        const { data, error } = await supabase
            .from('line_user_tags')
            .select('tag_name')
            .eq('line_user_id', lineUserId);

        if (error || !data) {
            return await fallbackGetUserTags(lineUserId);
        }
        return data.map((t: any) => t.tag_name);
    } catch {
        return await fallbackGetUserTags(lineUserId);
    }
}

/**
 * 全タグの一覧および各タグの保有ユーザー数を集計
 */
export async function getTagsSummary(): Promise<TagSummaryItem[]> {
    const supabase = createAdminClient();
    const tagCountMap = new Map<string, number>();

    try {
        const { data, error } = await supabase
            .from('line_user_tags')
            .select('tag_name');

        if (error || !data) {
            const fallbackTags = await fallbackGetAllUserTags();
            fallbackTags.forEach(t => {
                tagCountMap.set(t.tag_name, (tagCountMap.get(t.tag_name) || 0) + 1);
            });
        } else {
            data.forEach((row: any) => {
                tagCountMap.set(row.tag_name, (tagCountMap.get(row.tag_name) || 0) + 1);
            });
        }
    } catch {
        const fallbackTags = await fallbackGetAllUserTags();
        fallbackTags.forEach(t => {
            tagCountMap.set(t.tag_name, (tagCountMap.get(t.tag_name) || 0) + 1);
        });
    }

    // 標準タグをベースにマージして返却
    const result: TagSummaryItem[] = [];
    const standardKeys = Object.values(STANDARD_TAGS);

    for (const key of standardKeys) {
        const info = TAG_LABELS[key] || { label: key, category: 'behavior', description: '' };
        result.push({
            tagName: key,
            tagLabel: info.label,
            tagCategory: info.category,
            userCount: tagCountMap.get(key) || 0,
            description: info.description
        });
    }

    // 標準外のカスタムタグを追加
    for (const [tag, count] of tagCountMap.entries()) {
        if (!standardKeys.includes(tag as any)) {
            result.push({
                tagName: tag,
                tagLabel: tag,
                tagCategory: 'custom',
                userCount: count,
                description: 'カスタム付与タグ'
            });
        }
    }

    return result;
}

// ==============================================================================
// 4. アクセス集計・KPI
// ==============================================================================

/**
 * LIFF アクセス分析・履歴一覧に表示対象とすべきログか判定する
 * - 内部アトリビューション連携用の `line_cta` は除外
 * - 未認証かつボット UA のノイズログは除外
 * - `field_focus:*` / `submit_error` / `abandon` 等の細粒度ステップは除外（view / confirm / 未指定のみ対象）
 */
export function isDisplayableTrackingLog(
    log: Pick<LineAccessLog, 'form_type' | 'user_agent' | 'line_user_id' | 'metadata'>
): boolean {
    if (log.form_type === 'line_cta') {
        return false;
    }

    if (!log.line_user_id && isBotUserAgent(log.user_agent)) {
        return false;
    }

    const step = typeof log.metadata?.step === 'string' ? log.metadata.step : undefined;
    if (step && step !== 'view' && step !== 'confirm') {
        return false;
    }

    return true;
}

/**
 * アクセスログのKPI（総PV、UU、CV、CVR）および直近ログを取得
 */
export async function getTrackingKpiSummary(limit = 100): Promise<TrackingKpiSummary> {
    const supabase = createAdminClient();

    try {
        const { data: logs, error } = await supabase
            .from('line_access_logs')
            .select('*')
            .neq('form_type', 'line_cta')
            .order('created_at', { ascending: false })
            .limit(Math.max(limit * 3, 300));

        if (error || !logs) {
            return await fallbackGetTrackingKpiSummary(limit);
        }

        const filteredLogs = (logs as LineAccessLog[])
            .filter(isDisplayableTrackingLog)
            .slice(0, limit);

        const totalViews = filteredLogs.length;
        const uniqueUserIds = new Set(
            filteredLogs.map(l => l.line_user_id).filter(Boolean)
        );
        const uniqueUsers = uniqueUserIds.size;
        const totalConverted = filteredLogs.filter(l => l.is_converted).length;
        const conversionRate = totalViews > 0
            ? Math.round((totalConverted / totalViews) * 1000) / 10
            : 0;

        return {
            totalViews,
            uniqueUsers,
            totalConverted,
            conversionRate,
            recentLogs: filteredLogs
        };
    } catch {
        return await fallbackGetTrackingKpiSummary(limit);
    }
}

// ==============================================================================
// 5. タグによる生徒フィルタリング判定ヘルパー
// ==============================================================================

/**
 * 生徒一覧に対して、タグ条件（含むタグ、除外タグ、閲覧未申込）を適用して抽出
 */
export async function filterStudentsWithTags<T extends { line_user_id?: string | null; lineUserId?: string | null }>(
    students: T[],
    options: {
        includeTags?: string[];
        excludeTags?: string[];
        viewedFormNotApplied?: boolean; // フォーム閲覧済かつ申込未完了
        confirmedFormNotApplied?: boolean; // フォーム確認済かつ申込未完了（ホット離脱者）
    }
): Promise<T[]> {
    const { includeTags, excludeTags, viewedFormNotApplied, confirmedFormNotApplied } = options;

    const needsTagCheck = (includeTags && includeTags.length > 0) ||
                          (excludeTags && excludeTags.length > 0) ||
                          viewedFormNotApplied ||
                          confirmedFormNotApplied;

    if (!needsTagCheck) {
        return students;
    }

    // 全ユーザーのタグをマップ化
    const allUserTags = await getAllUserTagsMap();

    return students.filter(student => {
        const lineId = student.lineUserId || student.line_user_id;
        const tags = lineId ? (allUserTags.get(lineId) || []) : [];

        // フォーム閲覧後未申込フィルター: trial_form_viewed あり かつ trial_applied なし
        if (viewedFormNotApplied) {
            const hasViewed = tags.includes(STANDARD_TAGS.FORM_VIEWED);
            const hasApplied = tags.includes(STANDARD_TAGS.FORM_APPLIED);
            if (!hasViewed || hasApplied) {
                return false;
            }
        }

        // フォーム確認後未申込フィルター: trial_form_confirmed あり かつ trial_applied なし
        if (confirmedFormNotApplied) {
            const hasConfirmed = tags.includes(STANDARD_TAGS.FORM_CONFIRMED);
            const hasApplied = tags.includes(STANDARD_TAGS.FORM_APPLIED);
            if (!hasConfirmed || hasApplied) {
                return false;
            }
        }

        // 含むタグの判定 (すべて含む)
        if (includeTags && includeTags.length > 0) {
            const hasAllIncludes = includeTags.every(t => tags.includes(t));
            if (!hasAllIncludes) return false;
        }

        // 除外タグの判定 (いずれかを含んでいたら除外)
        if (excludeTags && excludeTags.length > 0) {
            const hasAnyExclude = excludeTags.some(t => tags.includes(t));
            if (hasAnyExclude) return false;
        }

        return true;
    });
}

// 全ユーザータグマップの短期インメモリTTLキャッシュ（30秒）
const USER_TAGS_MAP_CACHE_TTL_MS = 30_000;
let userTagsMapCache: { data: Map<string, string[]>; expiresAt: number } | null = null;
let userTagsMapInFlight: Promise<Map<string, string[]>> | null = null;
let userTagsMapCacheVersion = 0;

function invalidateUserTagsMapCache(): void {
    userTagsMapCache = null;
    userTagsMapInFlight = null;
    userTagsMapCacheVersion += 1;
}

/**
 * 全てのLINEユーザーIDごとの保有タグ配列マップを取得
 * 短期インメモリTTLキャッシュ（30秒）＋同時リクエスト合流でDB/巨大JSONの重複読込を削減する。
 */
export async function getAllUserTagsMap(): Promise<Map<string, string[]>> {
    const now = Date.now();
    if (userTagsMapCache && userTagsMapCache.expiresAt > now) {
        return userTagsMapCache.data;
    }

    if (userTagsMapInFlight) {
        return userTagsMapInFlight;
    }

    const requestVersion = userTagsMapCacheVersion;
    const loader = (async () => {
        const supabase = createAdminClient();
        const tagMap = new Map<string, string[]>();

        try {
            const { data, error } = await supabase
                .from('line_user_tags')
                .select('line_user_id, tag_name');

            if (error || !data) {
                const fallbackTags = await fallbackGetAllUserTags();
                fallbackTags.forEach(t => {
                    const list = tagMap.get(t.line_user_id) || [];
                    list.push(t.tag_name);
                    tagMap.set(t.line_user_id, list);
                });
            } else {
                data.forEach((row: any) => {
                    const list = tagMap.get(row.line_user_id) || [];
                    list.push(row.tag_name);
                    tagMap.set(row.line_user_id, list);
                });
            }
        } catch {
            const fallbackTags = await fallbackGetAllUserTags();
            fallbackTags.forEach(t => {
                const list = tagMap.get(t.line_user_id) || [];
                list.push(t.tag_name);
                tagMap.set(t.line_user_id, list);
            });
        }

        // 取得途中でタグ更新によるinvalidateが発生していなければキャッシュ保存
        if (userTagsMapCacheVersion === requestVersion) {
            userTagsMapCache = {
                data: tagMap,
                expiresAt: Date.now() + USER_TAGS_MAP_CACHE_TTL_MS,
            };
        }
        return tagMap;
    })();

    userTagsMapInFlight = loader;
    try {
        return await loader;
    } finally {
        if (userTagsMapInFlight === loader) {
            userTagsMapInFlight = null;
        }
    }
}

/**
 * 全てのLINEユーザータグレコード一覧を取得（DB + フォールバック）
 */
export async function getAllUserTags(): Promise<LineUserTag[]> {
    const supabase = createAdminClient();
    try {
        const { data, error } = await supabase
            .from('line_user_tags')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(2000);

        if (error || !data) {
            return await fallbackGetAllUserTags();
        }
        return data as LineUserTag[];
    } catch {
        return await fallbackGetAllUserTags();
    }
}

// ==============================================================================
// 6. app_configs テーブルを活用した安全なフォールバック機構
// ==============================================================================

const FALLBACK_LOGS_KEY = 'line_tracking_logs_v1';
const FALLBACK_TAGS_KEY = 'line_user_tags_v1';

async function fallbackSaveAccessLog(log: LineAccessLog): Promise<void> {
    const supabase = createAdminClient();
    try {
        const { data } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', FALLBACK_LOGS_KEY)
            .maybeSingle();

        let logs: LineAccessLog[] = [];
        if (data?.value) {
            logs = JSON.parse(data.value);
        }
        logs.unshift(log);
        // 最大1000件保持
        if (logs.length > 1000) logs = logs.slice(0, 1000);

        await supabase.from('app_configs').upsert({
            key: FALLBACK_LOGS_KEY,
            value: JSON.stringify(logs),
            description: 'LIFFアクセストラッキングログ（フォールバック）',
            updated_at: new Date().toISOString()
        });
    } catch (e) {
        console.error('[LineTrackingService] Fallback save access log error:', e);
    }
}

async function fallbackMarkConversion(lineUserId: string, studentId?: string, convertedAt?: string): Promise<void> {
    const supabase = createAdminClient();
    try {
        const { data } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', FALLBACK_LOGS_KEY)
            .maybeSingle();

        if (data?.value) {
            const logs: LineAccessLog[] = JSON.parse(data.value);
            const target = logs.find(l => l.line_user_id === lineUserId);
            if (target) {
                target.is_converted = true;
                target.converted_at = convertedAt || new Date().toISOString();
                if (studentId) target.student_id = studentId;

                await supabase.from('app_configs').upsert({
                    key: FALLBACK_LOGS_KEY,
                    value: JSON.stringify(logs),
                    updated_at: new Date().toISOString()
                });
            }
        }
    } catch (e) {
        console.error('[LineTrackingService] Fallback mark conversion error:', e);
    }
}

async function fallbackAddUserTag(tag: LineUserTag): Promise<LineUserTag> {
    const supabase = createAdminClient();
    try {
        const { data } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', FALLBACK_TAGS_KEY)
            .maybeSingle();

        let tags: LineUserTag[] = [];
        if (data?.value) {
            tags = JSON.parse(data.value);
        }

        const existingIdx = tags.findIndex(
            t => t.line_user_id === tag.line_user_id && t.tag_name === tag.tag_name
        );
        if (existingIdx >= 0) {
            tags[existingIdx] = {
                ...tags[existingIdx],
                ...tag,
                metadata: { ...tags[existingIdx].metadata, ...tag.metadata }
            };
        } else {
            tags.push(tag);
        }

        await supabase.from('app_configs').upsert({
            key: FALLBACK_TAGS_KEY,
            value: JSON.stringify(tags),
            description: 'LINEユーザータグ管理（フォールバック）',
            updated_at: new Date().toISOString()
        });
    } catch (e) {
        console.error('[LineTrackingService] Fallback add user tag error:', e);
    }
    return tag;
}

async function fallbackRemoveUserTag(lineUserId: string, tagName: string): Promise<void> {
    const supabase = createAdminClient();
    try {
        const { data } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', FALLBACK_TAGS_KEY)
            .maybeSingle();

        if (data?.value) {
            let tags: LineUserTag[] = JSON.parse(data.value);
            tags = tags.filter(t => !(t.line_user_id === lineUserId && t.tag_name === tagName));

            await supabase.from('app_configs').upsert({
                key: FALLBACK_TAGS_KEY,
                value: JSON.stringify(tags),
                updated_at: new Date().toISOString()
            });
        }
    } catch (e) {
        console.error('[LineTrackingService] Fallback remove user tag error:', e);
    }
}

async function fallbackGetUserTags(lineUserId: string): Promise<string[]> {
    const tags = await fallbackGetAllUserTags();
    return tags
        .filter(t => t.line_user_id === lineUserId)
        .map(t => t.tag_name);
}

async function fallbackGetAllUserTags(): Promise<LineUserTag[]> {
    const supabase = createAdminClient();
    try {
        const { data } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', FALLBACK_TAGS_KEY)
            .maybeSingle();

        if (data?.value) {
            return JSON.parse(data.value);
        }
    } catch (e) {
        console.error('[LineTrackingService] Fallback get all tags error:', e);
    }
    return [];
}

async function fallbackGetTrackingKpiSummary(limit: number): Promise<TrackingKpiSummary> {
    const supabase = createAdminClient();
    try {
        const { data } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', FALLBACK_LOGS_KEY)
            .maybeSingle();

        const rawLogs: LineAccessLog[] = data?.value ? JSON.parse(data.value) : [];
        const logs = rawLogs.filter(isDisplayableTrackingLog);
        const totalViews = logs.length;
        const uniqueUserIds = new Set(logs.map(l => l.line_user_id).filter(Boolean));
        const uniqueUsers = uniqueUserIds.size;
        const totalConverted = logs.filter(l => l.is_converted).length;
        const conversionRate = totalViews > 0
            ? Math.round((totalConverted / totalViews) * 1000) / 10
            : 0;

        return {
            totalViews,
            uniqueUsers,
            totalConverted,
            conversionRate,
            recentLogs: logs.slice(0, limit)
        };
    } catch {
        return {
            totalViews: 0,
            uniqueUsers: 0,
            totalConverted: 0,
            conversionRate: 0,
            recentLogs: []
        };
    }
}

// ==============================================================================
// 7. LINE友だち追加後の行動・アクティビティ全監視システム
// ==============================================================================

const FALLBACK_ACTIVITIES_KEY = 'line_user_activities_v1';
const MAX_GLOBAL_ACTIVITIES = 1000;
const MAX_USER_ACTIVITIES = 50;

/**
 * LINE友だちのアクション（友だち追加、メッセージ、スタンプ、ボタンタップ、フォーム閲覧等）を記録
 */
export async function recordUserActivity(params: {
    lineUserId: string;
    displayName?: string | null;
    activityType: LineActivityType;
    activityTitle: string;
    activityDetail?: string | null;
    metadata?: Record<string, any>;
}): Promise<LineUserActivity> {
    const supabase = createAdminClient();
    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    const activity: LineUserActivity = {
        id,
        created_at: now,
        line_user_id: params.lineUserId,
        display_name: params.displayName || null,
        activity_type: params.activityType,
        activity_title: params.activityTitle,
        activity_detail: params.activityDetail || null,
        metadata: params.metadata || {},
    };

    try {
        // 1. 全体アクティビティログへの保存
        const { data } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', FALLBACK_ACTIVITIES_KEY)
            .maybeSingle();

        const activities: LineUserActivity[] = data?.value ? JSON.parse(data.value) : [];
        activities.unshift(activity);

        // 上限数でスライス
        const trimmed = activities.slice(0, MAX_GLOBAL_ACTIVITIES);

        await supabase
            .from('app_configs')
            .upsert({
                key: FALLBACK_ACTIVITIES_KEY,
                value: JSON.stringify(trimmed),
                description: 'LINE友だちの全行動・監視アクティビティログ（最新1000件）'
            }, { onConflict: 'key' });

        // 2. 個別ユーザー単位のインデックスにも保存（高速タイムライン用）
        const userKey = `line_user_activities:${params.lineUserId}`;
        const { data: userData } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', userKey)
            .maybeSingle();

        const userActs: LineUserActivity[] = userData?.value ? JSON.parse(userData.value) : [];
        userActs.unshift(activity);
        const userTrimmed = userActs.slice(0, MAX_USER_ACTIVITIES);

        await supabase
            .from('app_configs')
            .upsert({
                key: userKey,
                value: JSON.stringify(userTrimmed),
                description: `LINEユーザー ${params.lineUserId} の個別行動タイムライン`
            }, { onConflict: 'key' });

        console.log(`[LineActivity] Recorded: [${activity.activity_type}] ${activity.display_name || activity.line_user_id} - ${activity.activity_title}`);
    } catch (e) {
        console.error('[LineActivity] Failed to record user activity:', e);
    }

    return activity;
}

/**
 * 全ユーザーのアクティビティ履歴を取得
 */
export async function getUserActivities(
    limit = 100,
    filterType?: string
): Promise<LineUserActivity[]> {
    const supabase = createAdminClient();
    try {
        const { data } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', FALLBACK_ACTIVITIES_KEY)
            .maybeSingle();

        if (!data?.value) return [];
        let activities: LineUserActivity[] = JSON.parse(data.value);

        if (filterType && filterType !== 'all') {
            activities = activities.filter(a => a.activity_type === filterType);
        }

        return activities.slice(0, limit);
    } catch (e) {
        console.error('[LineActivity] Failed to get user activities:', e);
        return [];
    }
}

/**
 * 特定ユーザーの個別行動タイムラインを取得
 */
export async function getUserActivitiesByUserId(
    lineUserId: string,
    limit = 50
): Promise<LineUserActivity[]> {
    if (!lineUserId) return [];
    const supabase = createAdminClient();
    try {
        const userKey = `line_user_activities:${lineUserId}`;
        const { data } = await supabase
            .from('app_configs')
            .select('value')
            .eq('key', userKey)
            .maybeSingle();

        if (data?.value) {
            const list: LineUserActivity[] = JSON.parse(data.value);
            return list.slice(0, limit);
        }

        // 個別キーにない場合は全体からフィルタ
        const all = await getUserActivities(500);
        return all.filter(a => a.line_user_id === lineUserId).slice(0, limit);
    } catch (e) {
        console.error('[LineActivity] Failed to get user activities by userId:', e);
        return [];
    }
}

/**
 * アクティビティ集計KPIサマリーを取得
 */
export async function getActivityKpiSummary(): Promise<ActivityKpiSummary> {
    const all = await getUserActivities(MAX_GLOBAL_ACTIVITIES);
    const today = new Date().toISOString().split('T')[0];

    const todayActivities = all.filter(a => a.created_at.startsWith(today)).length;
    const followCount = all.filter(a => a.activity_type === 'follow').length;
    const messageCount = all.filter(a => a.activity_type.startsWith('message_')).length;
    const formViewCount = all.filter(a => a.activity_type === 'form_view' || a.activity_type === 'form_confirm').length;
    const postbackCount = all.filter(a => a.activity_type === 'postback').length;

    return {
        totalActivities: all.length,
        todayActivities,
        followCount,
        messageCount,
        formViewCount,
        postbackCount,
    };
}

// ==============================================================================
// GA4 client_id / UTM アトリビューション連携（/go/line → LINE follow → 予約完了）
// ==============================================================================

export interface LineCtaClickCandidate {
    id: string;
    user_agent?: string | null;
    ga_client_id?: string | null;
    gclid?: string | null;
    wbraid?: string | null;
    gbraid?: string | null;
    utm_source?: string | null;
    metadata?: Record<string, unknown> | null;
}

/**
 * 友だち追加直前の `/go/line` クリック候補から、最も信頼性の高い1件を選択する
 * （ボットを除外し、実ブラウザの ga_client_id 保持ログ > 広告/UTM保持ログ > 最新非ボット の順で優先）
 */
export function selectBestLineCtaClickForFollow<T extends LineCtaClickCandidate>(
    recentClicks: T[]
): T | null {
    const nonBotClicks = recentClicks.filter((row) => !isBotUserAgent(row.user_agent));
    if (nonBotClicks.length === 0) {
        return null;
    }

    const withGaClientId = nonBotClicks.find((row) => {
        const meta = (row.metadata && typeof row.metadata === 'object' ? row.metadata : {}) as Record<string, unknown>;
        return Boolean(
            parseGaClientId(
                row.ga_client_id ||
                asOptionalString(meta.ga_client_id) ||
                asOptionalString(meta.client_id)
            )
        );
    });
    if (withGaClientId) {
        return withGaClientId;
    }

    const withAdsOrUtm = nonBotClicks.find((row) => {
        const meta = (row.metadata && typeof row.metadata === 'object' ? row.metadata : {}) as Record<string, unknown>;
        return Boolean(
            parseGoogleAdsClickId(row.gclid || asOptionalString(meta.gclid)) ||
            parseGoogleAdsClickId(row.wbraid || asOptionalString(meta.wbraid)) ||
            parseGoogleAdsClickId(row.gbraid || asOptionalString(meta.gbraid)) ||
            asOptionalString(row.utm_source) ||
            asOptionalString(meta.utm_source)
        );
    });
    if (withAdsOrUtm) {
        return withAdsOrUtm;
    }

    return nonBotClicks[0];
}

/**
 * LINE 友だち追加（follow）直前の未紐付け `/go/line` クリックログに line_user_id を紐付ける
 * （ブラウザ → LINE アプリ遷移時に Cookie が切れるため、直近15分以内のクリックを関連付け）
 */
export async function linkRecentLineCtaClickToUser(
    lineUserId: string,
    windowMinutes = 15
): Promise<boolean> {
    if (!lineUserId) return false;
    const supabase = createAdminClient();
    const sinceIso = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();

    try {
        let recentClicks: LineCtaClickCandidate[] | null = null;
        const primaryRes = await supabase
            .from('line_access_logs')
            .select('id, user_agent, ga_client_id, gclid, wbraid, gbraid, utm_source, metadata')
            .eq('form_type', 'line_cta')
            .is('line_user_id', null)
            .gte('created_at', sinceIso)
            .order('created_at', { ascending: false })
            .limit(20);

        if (primaryRes.error && isMissingColumnError(primaryRes.error)) {
            const fallbackRes = await supabase
                .from('line_access_logs')
                .select('id, user_agent, metadata')
                .eq('form_type', 'line_cta')
                .is('line_user_id', null)
                .gte('created_at', sinceIso)
                .order('created_at', { ascending: false })
                .limit(20);
            if (fallbackRes.error || !fallbackRes.data) {
                return false;
            }
            recentClicks = fallbackRes.data;
        } else if (primaryRes.error || !primaryRes.data) {
            return false;
        } else {
            recentClicks = primaryRes.data;
        }

        if (!recentClicks || recentClicks.length === 0) {
            return false;
        }

        const target = selectBestLineCtaClickForFollow(recentClicks);
        if (!target) {
            return false;
        }
        const { error: updateErr } = await supabase
            .from('line_access_logs')
            .update({
                line_user_id: lineUserId,
                metadata: {
                    ...(target.metadata && typeof target.metadata === 'object' ? target.metadata : {}),
                    linked_on_follow_at: new Date().toISOString(),
                },
            })
            .eq('id', target.id);

        if (updateErr) {
            console.warn('[LineTrackingService] Failed to link line_cta click to user:', updateErr);
            return false;
        }

        return true;
    } catch (err) {
        console.warn('[LineTrackingService] Exception linking line_cta click:', err);
        return false;
    }
}

/**
 * LINE ユーザー ID に紐づく最新の GA4 アトリビューション情報（client_id / session_id / UTM / LP）を取得する
 * line_access_logs のカラムと metadata JSONB の両方から安全に復元する
 */
export async function getLatestAttributionForLineUser(
    lineUserId: string
): Promise<GA4AttributionData> {
    if (!lineUserId) return {};
    const supabase = createAdminClient();

    try {
        type AttributionLogRow = {
            created_at?: string | null;
            page_url?: string | null;
            utm_source?: string | null;
            utm_medium?: string | null;
            utm_campaign?: string | null;
            ga_client_id?: string | null;
            ga_session_id?: string | null;
            gclid?: string | null;
            wbraid?: string | null;
            gbraid?: string | null;
            utm_term?: string | null;
            utm_content?: string | null;
            landing_page?: string | null;
            metadata?: Record<string, unknown> | null;
        };

        let logs: AttributionLogRow[] | null = null;
        const primaryRes = await supabase
            .from('line_access_logs')
            .select(
                'created_at, form_type, page_url, utm_source, utm_medium, utm_campaign, ga_client_id, ga_session_id, gclid, wbraid, gbraid, utm_term, utm_content, landing_page, metadata'
            )
            .eq('line_user_id', lineUserId)
            .order('created_at', { ascending: false })
            .limit(20);

        if (primaryRes.error && isMissingColumnError(primaryRes.error)) {
            const fallbackRes = await supabase
                .from('line_access_logs')
                .select('created_at, form_type, page_url, utm_source, utm_medium, utm_campaign, metadata')
                .eq('line_user_id', lineUserId)
                .order('created_at', { ascending: false })
                .limit(20);
            if (fallbackRes.error || !fallbackRes.data) {
                return {};
            }
            logs = fallbackRes.data;
        } else if (primaryRes.error || !primaryRes.data) {
            return {};
        } else {
            logs = primaryRes.data;
        }

        if (!logs || logs.length === 0) {
            return {};
        }

        const extractedList: GA4AttributionData[] = logs.map((row) => {
            const meta = (row.metadata && typeof row.metadata === 'object' ? row.metadata : {}) as Record<string, string | undefined>;
            return {
                gaClientId: parseGaClientId(row.ga_client_id || meta.ga_client_id || meta.client_id),
                gaSessionId: parseGaSessionId(row.ga_session_id || meta.ga_session_id || meta.session_id),
                gclid: parseGoogleAdsClickId(row.gclid || meta.gclid),
                wbraid: parseGoogleAdsClickId(row.wbraid || meta.wbraid),
                gbraid: parseGoogleAdsClickId(row.gbraid || meta.gbraid),
                utmSource: row.utm_source || meta.utm_source || undefined,
                utmMedium: row.utm_medium || meta.utm_medium || undefined,
                utmCampaign: row.utm_campaign || meta.utm_campaign || undefined,
                utmTerm: row.utm_term || meta.utm_term || undefined,
                utmContent: row.utm_content || meta.utm_content || undefined,
                landingPage: sanitizeLandingPage(
                    row.landing_page || meta.landing_page || meta.page_path || row.page_url
                ),
                capturedAt: row.created_at || undefined,
            };
        });

        // 最新の値から優先して各フィールドを補完マージ
        return mergeAttribution(...extractedList);
    } catch (err) {
        console.warn('[LineTrackingService] Failed to fetch attribution for line user:', err);
        return {};
    }
}


