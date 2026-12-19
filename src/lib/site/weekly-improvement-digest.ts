/**
 * 週次改善サマリー（CTA設置場所別クリック・/trial離脱ポイント・/corporate業種別関心）を生成し、
 * Google Chat へ自動通知するバッチ処理ロジック。
 */
import { createAdminClient } from '@/lib/supabase/admin';
import { sendGoogleChatMessage } from '@/lib/google-chat';
import {
    buildFormDropoffAndCorporateAnalytics,
    type FormDropoffRawLog,
} from '@/lib/site/form-dropoff-analytics';

export interface WeeklyImprovementDigestResult {
    dryRun: boolean;
    periodDays: number;
    notified: boolean;
    message: string;
}

/**
 * 週次改善サマリーメッセージを生成する純粋関数
 */
export function formatWeeklyImprovementDigestMessage(params: {
    logs: FormDropoffRawLog[];
    periodDays?: number;
}): string {
    const periodDays = params.periodDays ?? 7;
    const analytics = buildFormDropoffAndCorporateAnalytics(params.logs, periodDays);

    // cta_position 別クリック集計（line_access_logs の cta_click）
    const ctaPosMap = new Map<string, number>();
    for (const row of params.logs) {
        const meta = (row.metadata || {}) as Record<string, unknown>;
        if (meta.step === 'cta_click' && typeof meta.cta_position === 'string' && meta.cta_position.trim()) {
            const pos = meta.cta_position.trim();
            ctaPosMap.set(pos, (ctaPosMap.get(pos) || 0) + 1);
        }
    }
    const topCtaPositions = Array.from(ctaPosMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6);

    const { trial, corporate } = analytics;
    const startRate =
        trial.totalSessions > 0 ? Math.round((trial.startedInput / trial.totalSessions) * 100) : 0;
    const completeRate =
        trial.totalSessions > 0 ? Math.round((trial.completed / trial.totalSessions) * 100) : 0;

    const lines: string[] = [
        `【週次サイト改善サマリー（過去${periodDays}日間）】`,
        '',
        '■ 1. 体験申込フォーム（/trial）ファネル',
        `・フォーム到達: ${trial.totalSessions}件 / 未入力離脱: ${trial.viewOnly}件`,
        `・入力開始: ${trial.startedInput}件（着手率 ${startRate}%） / エラー遭遇: ${trial.hadSubmitError}件`,
        `・確認到達: ${trial.reachedConfirm}件 / 申込完了: ${trial.completed}件（完了率 ${completeRate}%）`,
    ];

    if (trial.stopPointCounts.length > 0) {
        lines.push('・主な停止ポイント:');
        for (const item of trial.stopPointCounts.slice(0, 3)) {
            lines.push(`  - ${item.label}: ${item.count}件`);
        }
    }
    if (trial.errorFieldCounts.length > 0) {
        lines.push('・入力エラーが多い項目:');
        for (const item of trial.errorFieldCounts.slice(0, 3)) {
            lines.push(`  - ${item.label}: ${item.count}回`);
        }
    }

    lines.push(
        '',
        '■ 2. 法人ページ（/corporate）業種別関心・フォーム',
        `・ページ到達: ${corporate.pageViews}件 / フォーム表示: ${corporate.formViews}件 / 入力開始: ${corporate.formStarts}件 / 完了: ${corporate.completed}件`
    );
    if (corporate.segmentCounts.length > 0) {
        lines.push('・選択された法人種別:');
        for (const seg of corporate.segmentCounts) {
            lines.push(`  - ${seg.label}: ${seg.count}件`);
        }
    } else {
        lines.push('・選択された法人種別: まだ記録なし');
    }

    if (topCtaPositions.length > 0) {
        lines.push('', '■ 3. LINE CTA設置場所別クリック上位');
        for (const [pos, cnt] of topCtaPositions) {
            lines.push(`  - ${pos}: ${cnt}回`);
        }
    }

    lines.push('', '詳細: https://manager.swim-partners.com/admin/analytics');
    return lines.join('\n');
}

export async function runWeeklyImprovementDigestBatch(options?: {
    dryRun?: boolean;
    periodDays?: number;
}): Promise<WeeklyImprovementDigestResult> {
    const dryRun = Boolean(options?.dryRun);
    const periodDays = options?.periodDays ?? 7;
    const supabase = createAdminClient();
    const sinceIso = new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000).toISOString();

    const { data, error } = await supabase
        .from('line_access_logs')
        .select(
            'id, created_at, line_user_id, display_name, form_type, page_url, user_agent, ip_address, is_converted, ga_session_id, metadata'
        )
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .limit(1500);

    if (error) {
        throw new Error(`Failed to fetch logs for weekly digest: ${error.message}`);
    }

    const message = formatWeeklyImprovementDigestMessage({
        logs: (data || []) as FormDropoffRawLog[],
        periodDays,
    });

    if (dryRun) {
        return { dryRun: true, periodDays, notified: false, message };
    }

    const webhookUrl = process.env.GOOGLE_CHAT_WEBHOOK_URL || null;
    if (!webhookUrl) {
        return { dryRun: false, periodDays, notified: false, message };
    }

    await sendGoogleChatMessage(webhookUrl, message);
    return { dryRun: false, periodDays, notified: true, message };
}
