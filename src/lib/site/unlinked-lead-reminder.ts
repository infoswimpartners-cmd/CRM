/**
 * Web直接申込後に公式LINEへ未連携（line_user_id IS NULL）のまま経過した体験リードに対し、
 * 重複送信を防止しつつ公式LINE友だち追加リマインドメールを自動送信するバッチ処理ロジック。
 */
import { createAdminClient } from '@/lib/supabase/admin';
import { emailService } from '@/lib/email';
import { sendGoogleChatMessage } from '@/lib/google-chat';
import { SITE_CONFIG } from '@/lib/site/site-data';

export const LINE_REMIND_MARKER = '[LINE_REMIND_SENT';

export interface UnlinkedLeadCandidate {
    id: string;
    name: string | null;
    email: string | null;
    status: string | null;
    line_user_id: string | null;
    notes: string | null;
    created_at: string;
}

/**
 * リマインド送信対象かどうかの純粋判定関数
 * - line_user_id が未連携
 * - ステータスが 新規 / 連絡中 / 調整中
 * - メールアドレスあり
 * - 送信済みマーカー（[LINE_REMIND_SENT）なし
 * - テスト顧客（テスト太郎）を除外
 * - 作成から 12時間〜72時間 の安全ウィンドウ内
 */
export function isEligibleForUnlinkedLineReminder(
    lead: UnlinkedLeadCandidate,
    now: Date = new Date()
): boolean {
    if (lead.line_user_id && lead.line_user_id.trim()) return false;
    const email = (lead.email || '').trim();
    if (!email || !email.includes('@')) return false;
    const name = (lead.name || '').trim();
    if (name.includes('テスト太郎')) return false;

    const status = (lead.status || '').trim();
    if (!['新規', '連絡中', '調整中'].includes(status)) return false;

    if ((lead.notes || '').includes(LINE_REMIND_MARKER)) return false;

    const createdMs = new Date(lead.created_at).getTime();
    if (!Number.isFinite(createdMs)) return false;
    const elapsedHours = (now.getTime() - createdMs) / (1000 * 60 * 60);
    return elapsedHours >= 12 && elapsedHours <= 72;
}

export interface UnlinkedLeadReminderResult {
    dryRun: boolean;
    checkedCount: number;
    eligibleCount: number;
    sentCount: number;
    failedCount: number;
    leadIds: string[];
}

export async function runUnlinkedTrialLeadReminderBatch(options?: {
    dryRun?: boolean;
    now?: Date;
}): Promise<UnlinkedLeadReminderResult> {
    const dryRun = Boolean(options?.dryRun);
    const now = options?.now ?? new Date();
    const supabase = createAdminClient();

    const windowStartIso = new Date(now.getTime() - 72 * 60 * 60 * 1000).toISOString();
    const { data: rows, error } = await supabase
        .from('leads')
        .select('id, name, email, status, line_user_id, notes, created_at')
        .is('line_user_id', null)
        .gte('created_at', windowStartIso)
        .order('created_at', { ascending: true })
        .limit(100);

    if (error) {
        throw new Error(`Failed to fetch unlinked leads: ${error.message}`);
    }

    const candidates = (rows || []) as UnlinkedLeadCandidate[];
    const eligible = candidates.filter((lead) => isEligibleForUnlinkedLineReminder(lead, now));

    if (dryRun || eligible.length === 0) {
        return {
            dryRun,
            checkedCount: candidates.length,
            eligibleCount: eligible.length,
            sentCount: 0,
            failedCount: 0,
            leadIds: eligible.map((l) => l.id),
        };
    }

    let sentCount = 0;
    let failedCount = 0;
    const sentIds: string[] = [];
    const dateStamp = now.toISOString().slice(0, 10);

    for (const lead of eligible) {
        const displayName = (lead.name || 'お客様').trim();
        const email = (lead.email || '').trim();
        const subject = '【スイムパートナーズ】体験レッスンの日程調整（公式LINE追加のご案内）';
        const text = [
            `${displayName} 様`,
            '',
            'このたびはスイムパートナーズの体験レッスンにお申し込みいただき、誠にありがとうございます。',
            '',
            '体験レッスンの日程調整や担当コーチからのご案内は、すべて公式LINEにて行っております。',
            'まだ公式LINEのご登録がお済みでない場合は、下記リンクより友だち追加のうえ、',
            `トーク画面にて「${displayName}」とお名前を1通お送りください。`,
            '',
            '▼ 公式LINE 友だち追加はこちら',
            SITE_CONFIG.lineUrl,
            '',
            '※すでに友だち追加・ご連絡がお済みの場合は、行き違いとなり恐れ入りますが本メールはご放念ください。',
            '※本メールへの返信でもご相談いただけます。',
            '',
            '━━━━━━━━━━━━━━━━━━',
            'Swim Partners（スイムパートナーズ）事務局',
            `Web: ${SITE_CONFIG.siteUrl}`,
            '━━━━━━━━━━━━━━━━━━',
        ].join('\n');

        try {
            const ok = await emailService.sendEmail({ to: email, subject, text });
            if (ok) {
                const updatedNotes = [
                    (lead.notes || '').trim(),
                    `${LINE_REMIND_MARKER}: ${dateStamp}]`,
                ]
                    .filter(Boolean)
                    .join('\n');

                await supabase
                    .from('leads')
                    .update({ notes: updatedNotes })
                    .eq('id', lead.id);

                sentCount += 1;
                sentIds.push(lead.id);
            } else {
                failedCount += 1;
            }
        } catch (err) {
            console.error('[UnlinkedLeadReminder] Failed for lead:', lead.id, err);
            failedCount += 1;
        }
    }

    // 送信実績があればGoogle Chatへサマリー通知
    if (sentCount > 0 && process.env.GOOGLE_CHAT_WEBHOOK_URL) {
        try {
            await sendGoogleChatMessage(
                process.env.GOOGLE_CHAT_WEBHOOK_URL,
                `【自動リマインド】Web申込後12時間以上LINE未連携の体験リード ${sentCount}件へ、公式LINE友だち追加のご案内メールを送信しました（失敗: ${failedCount}件）。`
            );
        } catch (chatErr) {
            console.warn('[UnlinkedLeadReminder] Google Chat notify failed:', chatErr);
        }
    }

    return {
        dryRun: false,
        checkedCount: candidates.length,
        eligibleCount: eligible.length,
        sentCount,
        failedCount,
        leadIds: sentIds,
    };
}
