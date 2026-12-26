
import nodemailer from 'nodemailer'
import { createAdminClient } from '@/lib/supabase/admin'
import { sendGoogleChatMessage, replaceVariables } from '@/lib/google-chat'
import { lineService } from '@/lib/line'

export interface EmailIcalEventOption {
    filename?: string
    method?: string
    content: string
}

export interface EmailOptions {
    to: string
    subject: string
    text: string
    html?: string
    bcc?: string
    requireApproval?: boolean
    icalEvent?: EmailIcalEventOption
}

export class EmailService {
    private transporter: nodemailer.Transporter

    constructor() {
        const smtpHost = process.env.SMTP_HOST
        const smtpPort = parseInt(process.env.SMTP_PORT || '587', 10)
        const smtpUser = process.env.SMTP_USER
        const smtpPass = process.env.SMTP_PASS

        if (!smtpHost || !smtpUser || !smtpPass) {
            console.warn('SMTP Environment variables are missing (SMTP_HOST, SMTP_USER, SMTP_PASS)')
        }

        this.transporter = nodemailer.createTransport({
            host: smtpHost,
            port: smtpPort,
            secure: smtpPort === 465, // true for 465, false for other ports
            auth: {
                user: smtpUser,
                pass: smtpPass,
            },
        })
    }

    async _sendInternalEmail({ to, subject, text, html, bcc, icalEvent }: EmailOptions): Promise<boolean> {
        if (!process.env.SMTP_USER) {
            console.error('Cannot send email: SMTP configuration missing')
            return false
        }

        try {
            const mailOptions: nodemailer.SendMailOptions = {
                from: process.env.SMTP_FROM || process.env.SMTP_USER, // Check generic FROM or default to USER
                to,
                bcc,
                subject,
                text,
                html,
            }

            if (icalEvent?.content) {
                mailOptions.icalEvent = {
                    filename: icalEvent.filename || 'lesson-schedule.ics',
                    method: (icalEvent.method || 'PUBLISH').toUpperCase(),
                    content: icalEvent.content,
                }
            }

            const info = await this.transporter.sendMail(mailOptions)

            console.log('Internal Message sent: %s', info.messageId)
            return true
        } catch (error) {
            console.error('Error sending internal email:', error)
            return false
        }
    }

    async sendEmail({ to, subject, text, html, bcc, icalEvent }: EmailOptions): Promise<boolean> {
        // 承認フローは不要のため、常に直接即時送信します
        return this._sendInternalEmail({ to, subject, text, html, bcc, icalEvent })
    }

    async sendTemplateEmail(key: string, to: string, variables: Record<string, string>): Promise<boolean> {
        try {
            const supabase = createAdminClient()
            const { data: template, error } = await supabase
                .from('email_templates')
                .select('*')
                .eq('key', key)
                .single()

            if (error || !template) {
                console.error(`Email Template '${key}' not found: `, error?.message)
                return false
            }

            if (template.is_auto_send_enabled === false) {
                console.log(`[Auto-Send Disabled] Skipping email template '${key}' to ${to}`);
                return true; // Return true to indicate it was intentionally skipped and not an error
            }

            let subject = template.subject
            let body = template.body

            // Replace variables
            for (const [k, v] of Object.entries(variables)) {
                // Match {{ key }}
                const regex = new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'g')
                subject = subject.replace(regex, v)
                body = body.replace(regex, v)
            }

            return this.sendEmail({
                to,
                subject,
                text: body,
                requireApproval: template.is_approval_required ?? false,
            })
        } catch (e) {
            console.error('Error in sendTemplateEmail:', e)
            return false
        }
    }
    async sendTriggerEmail(
        triggerId: string, 
        to: string, 
        variables: Record<string, string>, 
        overrideTemplate?: {
            subject?: string,
            body?: string,
            forceEmail?: boolean,
            studentId?: string,
            appendFooterIfMissing?: { marker: string; text: string }
        },
        options?: {
            forceEmail?: boolean,
            studentId?: string,
            appendFooterIfMissing?: { marker: string; text: string }
        }
    ): Promise<boolean> {
        try {
            const supabase = createAdminClient()

            // 第4引数・第5引数の柔軟な解決（overrideTemplateが省略されてoptionsが渡された場合に対応）
            const isFourthArgOptions = overrideTemplate && ('forceEmail' in overrideTemplate || 'studentId' in overrideTemplate || 'appendFooterIfMissing' in overrideTemplate) && !('subject' in overrideTemplate && 'body' in overrideTemplate)
            const actualOptions = isFourthArgOptions ? overrideTemplate : options
            const actualOverrideTemplate = isFourthArgOptions ? undefined : (overrideTemplate?.subject && overrideTemplate?.body ? { subject: overrideTemplate.subject, body: overrideTemplate.body } : undefined)

            // 変数の相互互換補完
            const mergedVariables = { ...variables }
            if (mergedVariables.payment_link && !mergedVariables.payment_url) {
                mergedVariables.payment_url = mergedVariables.payment_link
            } else if (mergedVariables.payment_url && !mergedVariables.payment_link) {
                mergedVariables.payment_link = mergedVariables.payment_url
            }
            if (mergedVariables.lesson_date && !mergedVariables.trial_date) {
                mergedVariables.trial_date = mergedVariables.lesson_date
            } else if (mergedVariables.trial_date && !mergedVariables.lesson_date) {
                mergedVariables.lesson_date = mergedVariables.trial_date
            }
            if (['trial_payment_completed', 'reception_completed', 'trial_lesson_reserved'].includes(triggerId) && !mergedVariables.guide_url) {
                const appUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://manager.swim-partners.com').replace(/\/$/, '')
                mergedVariables.guide_url = `${appUrl}/for-firsttime`
            }

            // 1. LINE連携および生徒情報の事前確認（同一メールアドレスの重複登録に対応）
            let student = null
            if (actualOptions?.studentId) {
                const { data: s } = await supabase
                    .from('students')
                    .select('id, line_user_id, coach_id, full_name')
                    .eq('id', actualOptions.studentId)
                    .maybeSingle()
                student = s
            }
            if (!student) {
                const { data: students } = await supabase
                    .from('students')
                    .select('id, line_user_id, coach_id, full_name')
                    .ilike('contact_email', to.trim())

                student = (students || []).find(s => s.line_user_id) || (students || [])[0] || null
            }
            const hasLineLinked = !!student?.line_user_id

            const { data: trigger, error: triggerError } = await supabase
                .from('email_triggers')
                .select('template_id, is_enabled, google_chat_webhook_url, google_chat_enabled, google_chat_message_template')
                .eq('id', triggerId)
                .single()

            if (triggerError || !trigger) {
                console.error(`Email Trigger '${triggerId}' not found: `, triggerError?.message)
                return false
            }

            if (!trigger.is_enabled) {
                console.log(`[Trigger Disabled] Skipping trigger '${triggerId}'`)
                return true
            }

            // --- メールテンプレートを先に取得・レンダリング ---
            let renderedSubject = ''
            let renderedBody = ''
            let isApprovalRequired = false

            if (actualOverrideTemplate) {
                renderedSubject = actualOverrideTemplate.subject
                renderedBody = actualOverrideTemplate.body

                // 変数を置換
                for (const [k, v] of Object.entries(mergedVariables)) {
                    const regex = new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'g')
                    renderedSubject = renderedSubject.replace(regex, v)
                    renderedBody = renderedBody.replace(regex, v)
                }
            } else if (trigger.template_id) {
                const { data: template, error: templateError } = await supabase
                    .from('email_templates')
                    .select('*')
                    .eq('id', trigger.template_id)
                    .single()

                if (templateError || !template) {
                    console.error(`Email Template ID '${trigger.template_id}' not found for trigger '${triggerId}': `, templateError?.message)
                    return false
                }

                if (template.is_auto_send_enabled === false) {
                    console.log(`[Auto-Send Disabled] Skipping email template '${template.key}' to ${to}`)
                    return true
                }

                renderedSubject = template.subject
                renderedBody = template.body
                isApprovalRequired = template.is_approval_required ?? false

                // 変数を置換
                for (const [k, v] of Object.entries(mergedVariables)) {
                    const regex = new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'g')
                    renderedSubject = renderedSubject.replace(regex, v)
                    renderedBody = renderedBody.replace(regex, v)
                }
            }

            // 【決済リンクの自動付加フォールバック】
            // 決済リンクが渡されているのに本文に含まれていない場合、手動時と同様に確実に追記する
            const payUrl = mergedVariables.payment_link || mergedVariables.payment_url
            if (payUrl && !renderedBody.includes(payUrl)) {
                if (renderedBody.includes('【1. お支払いのお願い】') || renderedBody.includes('【お支払いのお願い】') || renderedBody.includes('お支払いについて')) {
                    renderedBody = renderedBody.replace(/(【1\. お支払いのお願い】|【お支払いのお願い】|[■\d\.\s]*お支払いについて[^\n]*)/, `$1\n▼ 体験レッスン事前決済URL\n${payUrl}`)
                } else if (renderedBody.includes('【実際の決済URLがここに挿入されます】')) {
                    renderedBody = renderedBody.replace('【実際の決済URLがここに挿入されます】', payUrl)
                } else {
                    renderedBody += `\n\n【体験レッスン事前決済URL】\n${payUrl}`
                }
            }

            // 【任意フッター追記フォールバック】必須の公式LINE URL等が本文に未記載の場合のみ末尾へ補完
            const footerSpec = actualOptions?.appendFooterIfMissing
            if (footerSpec && renderedBody && !renderedBody.includes(footerSpec.marker)) {
                renderedBody = `${renderedBody.trimEnd()}\n\n${footerSpec.text}`
            }

            // 2. LINE連携されており、かつLINE送信対象のトリガーである場合はLINEにのみ送信（forceEmailが指定されていない場合）
            const isLineTargetTrigger = ['trial_lesson_reserved', 'trial_payment_completed', 'trio_trial_payment_completed', 'payment_success', 'enrollment_completed'].includes(triggerId)
            const shouldSendToLine = !actualOptions?.forceEmail && hasLineLinked && isLineTargetTrigger && student?.line_user_id

            if (shouldSendToLine) {
                console.log(`[Notification] Student has LINE linked (${student.line_user_id}). Sending to LINE instead of email for trigger '${triggerId}'.`)
                try {
                    if (triggerId === 'trial_payment_completed') {
                        const { buildTrialPaymentCompletedLineMessages } = await import('@/lib/line-trial-payment-completed-card')
                        const linePayload = buildTrialPaymentCompletedLineMessages({
                            customerName: mergedVariables.full_name || mergedVariables.name || student.full_name || 'お客様',
                            lessonDate: mergedVariables.lesson_date,
                            location: mergedVariables.location,
                            coachName: mergedVariables.coach_name,
                            amountStr: mergedVariables.amount,
                            planTitle: mergedVariables.title,
                            guideUrl: mergedVariables.guide_url,
                        })

                        const success = await lineService.pushMessages(student.line_user_id, linePayload.messages)
                        if (success) {
                            console.log(`[LINE] Successfully sent Flex card to ${student.line_user_id} for trigger ${triggerId}`)
                            try {
                                const { recordLineChatMessage } = await import('@/lib/line-chat-service')
                                await recordLineChatMessage({
                                    lineUserId: student.line_user_id,
                                    studentId: student.id || null,
                                    displayName: student.full_name || mergedVariables.full_name || mergedVariables.name || 'お客様',
                                    direction: 'outbound',
                                    senderType: 'system_auto',
                                    messageType: 'direct_chat',
                                    messageText: linePayload.historyText,
                                    senderLabel: '体験お支払い完了案内',
                                    status: 'sent',
                                    metadata: {
                                        source: 'trial_payment_completed_card',
                                        trigger_id: triggerId,
                                    },
                                })
                            } catch (chatLogErr) {
                                console.error('[LINE] Failed to record trial payment completed card to chat history:', chatLogErr)
                            }
                        } else {
                            console.error(`[LINE] Failed to send Flex card to ${student.line_user_id} for trigger ${triggerId}`)
                        }
                    } else {
                        // ユーザー設定のメッセージ本文そのものを送信（余計な絵文字やヘッダーを追加しない）
                        const lineMessage = renderedBody

                        const success = await lineService.pushMessage(student.line_user_id, lineMessage)
                        if (success) {
                            console.log(`[LINE] Successfully sent LINE message to ${student.line_user_id} for trigger ${triggerId}`)
                        } else {
                            console.error(`[LINE] Failed to send LINE message to ${student.line_user_id}`)
                        }
                    }
                } catch (lineErr) {
                    console.error('[LINE] Error sending LINE message:', lineErr)
                }
            } else {
                // LINE未連携、またはLINE対象外のトリガーの場合は通常通りメールを送信 (フォールバック)
                // ※ lesson_report_sent（レッスン報告の通知）はメールへの送信を行わない（Google Chat通知のみ実施）
                if (triggerId === 'lesson_report_sent') {
                    console.log(`[Notification] Skipping email for '${triggerId}' (email notification disabled per request).`)
                } else if (actualOverrideTemplate) {
                    await this.sendEmail({
                        to,
                        subject: renderedSubject,
                        text: renderedBody,
                        requireApproval: false,
                    })
                } else if (trigger.template_id && (renderedSubject || renderedBody)) {
                    await this.sendEmail({
                        to,
                        subject: renderedSubject,
                        text: renderedBody,
                        requireApproval: false,
                    })
                } else {
                    console.log(`[Trigger No Template] Skipping email for '${triggerId}'`)
                }
            }

            // --- Google Chat 送信 (Chatは配信チャネル切り替えの影響を受けず、常に動く) ---
            if (trigger.google_chat_enabled && trigger.google_chat_webhook_url) {
                try {
                    let message: string

                    if (trigger.google_chat_message_template) {
                        message = replaceVariables(trigger.google_chat_message_template, { ...variables, to, trigger_id: triggerId })
                    } else if (renderedSubject || renderedBody) {
                        message = `📧 *${renderedSubject}*\n\n${renderedBody}`
                    } else {
                        message = `🔔 *${triggerId}* が発火しました\n対象: ${to}`
                    }

                    await sendGoogleChatMessage(trigger.google_chat_webhook_url, message)
                } catch (chatErr) {
                    console.error('[GoogleChat] Non-fatal error in trigger:', chatErr)
                }
            }

            // --- 担当コーチ専用 Google Chat 送信（入会完了時） ---
            if (triggerId === 'enrollment_completed') {
                try {
                    const { notifyCoachEnrollmentCompleted } = await import('@/lib/coach-notifications')
                    await notifyCoachEnrollmentCompleted(supabase, {
                        studentId: actualOptions?.studentId || student?.id,
                        studentName: mergedVariables.name || student?.full_name || '生徒',
                        planName: mergedVariables.plan_name || '入会プラン',
                        startDate: mergedVariables.start_date || '翌月1日',
                        contactEmail: to,
                        lineUserId: student?.line_user_id,
                        coachId: student?.coach_id
                    })
                } catch (coachNotifyErr) {
                    console.error('[GoogleChat Coach] Non-fatal error in coach enrollment notification:', coachNotifyErr)
                }
            }

            return true
        } catch (e: any) {
            console.error('Error in sendTriggerEmail:', e)
            return false
        }
    }
}

export const emailService = new EmailService()
