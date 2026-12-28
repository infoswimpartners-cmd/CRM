/**
 * Web直接申込後に公式LINEへ未連携（line_user_id IS NULL）のまま経過した体験リードに対し、
 * 重複送信を防止しつつ公式LINE友だち追加リマインドメールを自動送信するバッチ処理ロジック。
 */
import { createAdminClient } from '@/lib/supabase/admin';
import { emailService } from '@/lib/email';
import { sendGoogleChatMessage } from '@/lib/google-chat';
import { SITE_CONFIG } from '@/lib/site/site-data';
import { createCustomerLineLinkCode } from '@/lib/coach-notification-store';
import { buildCustomerScheduleSelectUrl } from '@/lib/proposal-token';

export const LINE_REMIND_MARKER = '[LINE_REMIND_SENT';

export const UNLINKED_REMINDER_ELIGIBLE_STATUSES = [
    '新規',
    '連絡中',
    '調整中',
    '募集開始',
    '日程相談中',
] as const;

export interface UnlinkedLeadCandidate {
    id: string;
    name: string | null;
    email: string | null;
    status: string | null;
    proposal_round?: number | null;
    line_user_id: string | null;
    notes: string | null;
    created_at: string;
}

function escapeHtml(raw: string): string {
    return (raw || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * リマインド送信対象かどうかの純粋判定関数
 * - line_user_id が未連携
 * - ステータスが 新規 / 連絡中 / 調整中 / 募集開始 / 日程相談中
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
    if (!(UNLINKED_REMINDER_ELIGIBLE_STATUSES as readonly string[]).includes(status)) {
        return false;
    }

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
        .select('id, name, email, status, proposal_round, line_user_id, notes, created_at')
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
        const isCoachAssignedConsulting = (lead.status || '').trim() === '日程相談中';

        let lineLinkUrl: string = SITE_CONFIG.lineUrl;
        try {
            const issued = await createCustomerLineLinkCode({
                leadId: lead.id,
                customerName: displayName,
            });
            if (issued.lineDeepLinkUrl) {
                lineLinkUrl = issued.lineDeepLinkUrl;
            }
        } catch (codeErr) {
            console.warn('[UnlinkedLeadReminder] Failed to create customer LINE link code:', codeErr);
        }

        const selectUrl = buildCustomerScheduleSelectUrl(
            lead.id,
            lead.proposal_round || 1
        );
        const hasValidSelectUrl =
            selectUrl.startsWith('https://') || selectUrl.startsWith('http://');

        const subject = isCoachAssignedConsulting
            ? '【スイムパートナーズ】担当コーチ決定・公式LINE連携のご案内'
            : '【スイムパートナーズ】体験レッスンの日程調整（公式LINE連携のご案内）';

        const text = [
            `${displayName} 様`,
            '',
            'このたびはスイムパートナーズの体験レッスンにお申し込みいただき、誠にありがとうございます。',
            isCoachAssignedConsulting
                ? '担当コーチが決定し、体験レッスンの日程・会場のご相談準備が整っております。'
                : '現在、ご希望エリアに合わせて担当コーチおよび日程の調整を進めております。',
            '',
            '下記リンクをタップして送信ボタンを押していただくと、1タップで公式LINEとお申し込み情報が連携され、担当コーチからのご案内をLINEでお受け取りいただけます。',
            '',
            '▼ 公式LINEとお申し込みを連携する（1タップ完了）',
            lineLinkUrl,
            ...(hasValidSelectUrl
                ? [
                      '',
                      '▼ Web画面でご希望条件の追記・進行状況を確認する（ログイン不要）',
                      selectUrl,
                  ]
                : []),
            '',
            '※すでに友だち追加・ご連絡がお済みの場合は、行き違いとなり恐れ入りますが本メールはご放念ください。',
            '※LINEをご利用でない場合は、上記のWeb画面または本メールへのご返信でも日程調整が可能です。',
            '',
            '━━━━━━━━━━━━━━━━━━',
            'Swim Partners（スイムパートナーズ）事務局',
            `Web: ${SITE_CONFIG.siteUrl}`,
            '━━━━━━━━━━━━━━━━━━',
        ].join('\n');

        const html = `<!DOCTYPE html>
<html lang="ja">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:16px;background:#F2F9FC;font-family:-apple-system,BlinkMacSystemFont,'Hiragino Sans','Noto Sans JP',sans-serif;color:#2D3748;">
    <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #D6EAF2;">
        <div style="background:#05A847;height:5px;"></div>
        <div style="padding:24px 22px;">
            <div style="font-size:11px;font-weight:700;color:#0E4D64;letter-spacing:0.06em;">SWIM PARTNERS</div>
            <h1 style="margin:6px 0 12px 0;font-size:18px;color:#0C4A6E;line-height:1.4;">${
                isCoachAssignedConsulting
                    ? '担当コーチが決定しました（公式LINE連携のご案内）'
                    : '体験レッスンの日程調整（公式LINE連携のご案内）'
            }</h1>
            <p style="margin:0 0 14px 0;font-size:14px;line-height:1.7;">${escapeHtml(displayName)} 様<br><br>体験レッスンへのお申し込みありがとうございます。${
                isCoachAssignedConsulting
                    ? '担当コーチが決定いたしました。下のボタンから公式LINEを開いて送信していただくと、担当コーチのLINEご案内カードがすぐに届きます。'
                    : '下のボタンから公式LINEを開いて送信していただくと、1タップでお申し込み情報と連携され、担当コーチ・日程のご案内をスムーズにお受け取りいただけます。'
            }</p>
            <div style="margin-top:16px;">
                <a href="${escapeHtml(lineLinkUrl)}" target="_blank" rel="noopener noreferrer" style="display:block;text-align:center;text-decoration:none;padding:14px 18px;border-radius:999px;font-size:14px;font-weight:700;background:#05A847;color:#FFFFFF;">📱 公式LINEとお申し込みを連携する（1タップ完了）</a>
            </div>
            ${
                hasValidSelectUrl
                    ? `<div style="margin-top:10px;"><a href="${escapeHtml(selectUrl)}" target="_blank" rel="noopener noreferrer" style="display:block;text-align:center;text-decoration:none;padding:13px 18px;border-radius:999px;font-size:13px;font-weight:700;background:#F3F9FB;color:#0E4D64;border:1px solid #0E4D64;">📅 Web画面で希望条件の追記・進行状況を見る</a></div>`
                    : ''
            }
            <p style="margin:16px 0 0 0;font-size:12px;color:#64748B;line-height:1.6;">※すでにご連絡がお済みの場合は本メールはご放念ください。LINEをご利用でない場合は上記Web画面または本メールへのご返信でも調整可能です。</p>
        </div>
    </div>
</body>
</html>`;

        try {
            const ok = await emailService.sendEmail({ to: email, subject, text, html });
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
                `【自動リマインド】Web申込後12時間以上LINE未連携の体験リード ${sentCount}件へ、公式LINE 1タップ連携のご案内メールを送信しました（失敗: ${failedCount}件）。`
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
