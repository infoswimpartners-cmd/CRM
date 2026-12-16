import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { EmailService } from '@/lib/email';
import { sendGoogleChatMessage } from '@/lib/google-chat';
import { sendGA4ConversionEvent } from '@/lib/ga4-measurement-protocol';
import { SITE_CONFIG } from '@/lib/site/site-data';

export const maxDuration = 30;

const hiringDetailsSchema = z.object({
    fullNameKana: z.string().min(1, 'フリガナを入力してください').max(100),
    nearestStation: z.string().min(1, '最寄り駅を入力してください').max(100),
    careerSummary: z.string().min(1, '経歴・指導歴を入力してください').max(500),
    message: z.string().min(1, '質問事項・稼働希望エリアを入力してください').max(2000),
});

const corporateDetailsSchema = z.object({
    serviceType: z.enum(['指導受託', 'コーチ派遣', 'まずは相談したい']),
    message: z.string().max(2000).optional().default(''),
});

const inquiryPayloadSchema = z.discriminatedUnion('inquiryType', [
    z.object({
        inquiryType: z.literal('hiring'),
        contactName: z.string().min(1, '氏名を入力してください').max(100),
        email: z.string().email('有効なメールアドレスを入力してください'),
        sourcePath: z.string().optional(),
        website: z.string().optional(), // ハニーポット
        utm_source: z.string().optional(),
        utm_medium: z.string().optional(),
        utm_campaign: z.string().optional(),
        details: hiringDetailsSchema,
    }),
    z.object({
        inquiryType: z.literal('corporate'),
        contactName: z.string().min(1, 'ご担当者名を入力してください').max(100),
        organizationName: z.string().min(1, '貴校名・施設名を入力してください').max(200),
        email: z.string().email('有効なメールアドレスを入力してください'),
        phone: z.string().max(40).optional(),
        sourcePath: z.string().optional(),
        website: z.string().optional(), // ハニーポット
        utm_source: z.string().optional(),
        utm_medium: z.string().optional(),
        utm_campaign: z.string().optional(),
        details: corporateDetailsSchema,
    }),
]);

export async function POST(request: NextRequest) {
    try {
        const body = await request.json();
        const parsed = inquiryPayloadSchema.safeParse(body);

        if (!parsed.success) {
            const firstError = parsed.error.issues[0]?.message || '入力内容に不備があります。';
            return NextResponse.json(
                { success: false, error: firstError },
                { status: 400 }
            );
        }

        const data = parsed.data;

        // ハニーポットに値が入っている場合はスパムボットとみなし、保存・通知せず成功応答を返す
        if (data.website && data.website.trim().length > 0) {
            return NextResponse.json({ success: true });
        }

        // 1. Supabase site_inquiries へ保存（失敗時は 500 を返してサイレント失敗を防止）
        let dbSaved = false;
        const supabase = createAdminClient();
        try {
            if (supabase) {
                const { error } = await supabase.from('site_inquiries').insert({
                    inquiry_type: data.inquiryType,
                    contact_name: data.contactName,
                    organization_name:
                        data.inquiryType === 'corporate' ? data.organizationName : null,
                    email: data.email,
                    phone: data.inquiryType === 'corporate' ? data.phone || null : null,
                    payload: data.details,
                    status: 'new',
                    source_path: data.sourcePath || `/${data.inquiryType}`,
                    utm_source: data.utm_source || null,
                    utm_medium: data.utm_medium || null,
                    utm_campaign: data.utm_campaign || null,
                });
                if (error) {
                    console.error('[Site Inquiry] Supabase insert error:', error.message);
                } else {
                    dbSaved = true;
                }
            } else {
                console.error('[Site Inquiry] Supabase admin client unavailable');
            }
        } catch (dbErr) {
            console.error('[Site Inquiry] Supabase insert exception:', dbErr);
        }

        if (!dbSaved) {
            return NextResponse.json(
                { success: false, error: 'お問い合わせの保存に失敗しました。時間をおいて再度お試しください。' },
                { status: 500 }
            );
        }

        const skipExternalNotifications =
            process.env.NODE_ENV !== 'production' && process.env.SKIP_EXTERNAL_NOTIFICATIONS === 'true';

        const subject =
            data.inquiryType === 'hiring'
                ? `【コーチ応募】${data.contactName} 様より`
                : `【法人・学校問い合わせ】${data.organizationName}（${data.contactName} 様）`;

        const textLines =
            data.inquiryType === 'hiring'
                ? [
                      '公開サイト（/hiring）よりコーチ応募がありました。',
                      '',
                      `氏名（漢字）: ${data.contactName}`,
                      `氏名（フリガナ）: ${data.details.fullNameKana}`,
                      `メールアドレス: ${data.email}`,
                      `最寄り駅: ${data.details.nearestStation}`,
                      `経歴・指導歴: ${data.details.careerSummary}`,
                      `その他・希望エリア:\n${data.details.message}`,
                  ]
                : [
                      '公開サイト（/corporate）より法人・学校お問い合わせがありました。',
                      '',
                      `貴校名・施設名: ${data.organizationName}`,
                      `ご担当者名: ${data.contactName}`,
                      `メールアドレス: ${data.email}`,
                      `電話番号: ${data.phone || '未入力'}`,
                      `ご希望サービス: ${data.details.serviceType}`,
                      `ご相談内容:\n${data.details.message || '未入力'}`,
                  ];

        // 2. 事務局宛てメール通知・Google Chat通知・GA4計測を並列実行
        await Promise.allSettled([
            // 2.1. 事務局宛て通知メール送信（SMTP未設定でもAPI失敗にはしない）
            (async () => {
                if (skipExternalNotifications) return;
                try {
                    const notifyTo = process.env.ADMIN_NOTIFY_EMAIL || SITE_CONFIG.email;
                    const emailService = new EmailService();
                    await emailService.sendEmail({
                        to: notifyTo,
                        subject,
                        text: textLines.join('\n'),
                    });
                } catch (mailErr) {
                    console.warn('[Site Inquiry] Admin notification email skipped:', mailErr);
                }
            })(),

            // 2.2. Google Chat 承認通知スペースへの問い合わせ通知（非ブロッキング）
            (async () => {
                if (skipExternalNotifications) return;
                try {
                    let gchatWebhookUrl: string | null = null;

                    if (supabase) {
                        const { data: approvalConfig } = await supabase
                            .from('app_configs')
                            .select('value')
                            .eq('key', 'lead_approval_webhook_id')
                            .maybeSingle();

                        if (approvalConfig?.value) {
                            const { data: targetWebhook } = await supabase
                                .from('google_chat_webhooks')
                                .select('webhook_url')
                                .eq('id', approvalConfig.value)
                                .maybeSingle();

                            if (targetWebhook?.webhook_url) {
                                gchatWebhookUrl = targetWebhook.webhook_url;
                            }
                        }
                    }

                    if (!gchatWebhookUrl) {
                        gchatWebhookUrl = process.env.GOOGLE_CHAT_WEBHOOK_URL || null;
                    }

                    if (gchatWebhookUrl) {
                        const chatMessage = `📩 *${subject}*\n\n${textLines.join('\n')}`;
                        await sendGoogleChatMessage(gchatWebhookUrl, chatMessage);
                    }
                } catch (chatErr) {
                    console.warn('[Site Inquiry] Google Chat notification skipped:', chatErr);
                }
            })(),

            // 2.3. GA4 Measurement Protocol コンバージョン送信（非ブロッキング）
            (async () => {
                if (skipExternalNotifications) return;
                try {
                    await sendGA4ConversionEvent({
                        eventName: 'generate_lead',
                        params: {
                            lead_type: data.inquiryType,
                            page_path: data.sourcePath || `/${data.inquiryType}`,
                        },
                    });
                } catch (ga4Err) {
                    console.warn('[Site Inquiry] GA4 event skipped:', ga4Err);
                }
            })(),
        ]);

        return NextResponse.json({ success: true });
    } catch (err) {
        console.error('[Site Inquiry] Unexpected error:', err);
        return NextResponse.json(
            { success: false, error: 'サーバーエラーが発生しました。時間をおいて再度お試しください。' },
            { status: 500 }
        );
    }
}
