/**
 * 顧客向け 前日レッスンリマインド（LINE Flex Message・HTML/テキストメール）ビルダー
 * 体験確定・お支払い案内カード（line-trial-assigned-card.ts）と統一した水色調ミニマルデザイン
 */

import { formatCoachDisplayName } from '@/lib/coach-lesson-reminder-card'

export interface LessonReminderCustomerParams {
    studentName: string
    attendeeDisplayName?: string | null
    coachName: string
    dateStr: string
    timeStr: string
    location: string
    lessonTypeName?: string | null
    notes?: string | null
}

export interface LessonReminderEmailOptions {
    customSubjectTemplate?: string | null
    customBodyTemplate?: string | null
}

/**
 * 導入テキスト（1通目）＋ 水色調1枚完結 Flex カード（2通目）＋ 履歴保存用テキストを構築する
 */
export function buildLessonReminderLineMessages(params: LessonReminderCustomerParams): {
    messages: Record<string, any>[]
    historyText: string
} {
    const studentName = (params.studentName || 'お客様').trim() || 'お客様'
    const attendeeDisplayName = (params.attendeeDisplayName || '').trim()
    const formattedCoachName = formatCoachDisplayName(params.coachName)
    const dateStr = (params.dateStr || '').trim() || '日程調整中'
    const timeStr = (params.timeStr || '').trim()
    const dateTimeStr = timeStr ? `${dateStr} ${timeStr}` : dateStr
    const location = (params.location || '').trim() || 'ご指定のプール'

    // 体験案内カードと統一した水色調カラー設計
    const accentSky = '#0EA5E9'
    const textSky = '#0284C7'
    const headingSky = '#0C4A6E'
    const dividerColor = '#E0F2FE'

    // 1通目：絵文字や装飾罫線を排した落ち着いた日本語の導入テキスト
    const introText = `${studentName} 様

いつもご利用ありがとうございます。
明日予定しておりますレッスンのご案内をお送りいたします。

ご予約内容をご確認のうえ、当日はお気をつけてお越しください。
集合場所の確認やご変更・ご不明点がございましたら、こちらのトークへそのままご返信ください。`

    // 詳細情報行（スマホでも折り返し崩れしない1列表示）
    const infoRows: Record<string, any>[] = [
        createInfoRow('日時', dateTimeStr),
        createInfoRow('担当コーチ', formattedCoachName),
        createInfoRow('会場', location),
    ]

    if (attendeeDisplayName) {
        infoRows.push(createInfoRow('受講者', attendeeDisplayName))
    }

    const cardBubble: Record<string, any> = {
        type: 'bubble',
        size: 'mega',
        header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: accentSky,
            paddingAll: '3px',
            contents: [
                {
                    type: 'filler',
                },
            ],
        },
        body: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#FFFFFF',
            paddingTop: '20px',
            paddingBottom: '16px',
            paddingStart: '22px',
            paddingEnd: '22px',
            contents: [
                // ブランド・タイトルエリア
                {
                    type: 'text',
                    text: 'SWIM PARTNERS',
                    size: 'xxs',
                    color: textSky,
                    weight: 'bold',
                },
                {
                    type: 'text',
                    text: '明日のレッスンのご案内',
                    size: 'lg',
                    color: headingSky,
                    weight: 'bold',
                    margin: 'xs',
                },
                {
                    type: 'text',
                    text: 'ご予約内容をご確認ください',
                    size: 'xs',
                    color: '#64748B',
                    margin: 'xs',
                },
                {
                    type: 'separator',
                    color: dividerColor,
                    margin: 'lg',
                },
                // ご予約詳細
                {
                    type: 'box',
                    layout: 'vertical',
                    spacing: 'md',
                    margin: 'lg',
                    contents: infoRows,
                },
                {
                    type: 'separator',
                    color: dividerColor,
                    margin: 'lg',
                },
                // 当日のご案内
                {
                    type: 'box',
                    layout: 'vertical',
                    margin: 'lg',
                    spacing: 'xs',
                    contents: [
                        {
                            type: 'text',
                            text: '当日のご案内',
                            size: 'xxs',
                            color: textSky,
                            weight: 'bold',
                        },
                        {
                            type: 'text',
                            text: '水着・スイムキャップ・ゴーグル・タオルをご準備のうえ、開始時刻に余裕をもってお越しください。',
                            size: 'xs',
                            color: '#475569',
                            wrap: true,
                            lineSpacing: '4px',
                        },
                        {
                            type: 'text',
                            text: '※プールの一般利用が可能な日か、念のため事前に施設HPにてご確認ください。',
                            size: 'xxs',
                            color: '#64748B',
                            wrap: true,
                            margin: 'sm',
                            lineSpacing: '4px',
                        },
                        {
                            type: 'text',
                            text: '※当レッスンと施設は無関係のため、施設への直接のお問い合わせはお控えください。',
                            size: 'xxs',
                            color: '#64748B',
                            wrap: true,
                            margin: 'xs',
                            lineSpacing: '4px',
                        },
                    ],
                },
            ],
        },
        footer: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#FFFFFF',
            paddingTop: '4px',
            paddingBottom: '20px',
            paddingStart: '22px',
            paddingEnd: '22px',
            contents: [
                {
                    type: 'text',
                    text: '当日の遅れや体調不良、集合場所のご確認などは、こちらのトークへそのままご返信ください。',
                    size: 'xxs',
                    color: '#94A3B8',
                    wrap: true,
                    lineSpacing: '4px',
                },
            ],
        },
    }

    const flexMessage: Record<string, any> = {
        type: 'flex',
        altText: `明日のレッスンのご案内｜${dateTimeStr} ${location}（担当：${formattedCoachName}）`,
        contents: cardBubble,
    }

    // 管理画面チャット履歴保存用の要約テキスト
    const historyLines = [
        introText,
        '',
        '【ご予約内容】',
        `日時: ${dateTimeStr}`,
        `担当コーチ: ${formattedCoachName}`,
        `会場: ${location}`,
        attendeeDisplayName ? `受講者: ${attendeeDisplayName}` : null,
        '',
        '【当日のご案内】',
        '水着・スイムキャップ・ゴーグル・タオルをご準備のうえ、開始時刻に余裕をもってお越しください。',
        '※プールの一般利用が可能な日か、念のため事前に施設HPにてご確認ください。',
        '※当レッスンと施設は無関係のため、施設への直接のお問い合わせはお控えください。',
    ].filter((line): line is string => line !== null)

    return {
        messages: [
            { type: 'text', text: introText },
            flexMessage,
        ],
        historyText: historyLines.join('\n'),
    }
}

/**
 * 顧客向けメール（件名・プレーンテキスト・水色調HTMLメール）を構築する
 */
export function buildLessonReminderEmailContent(
    params: LessonReminderCustomerParams,
    options?: LessonReminderEmailOptions
): {
    subject: string
    text: string
    html: string
} {
    const studentName = (params.studentName || 'お客様').trim() || 'お客様'
    const attendeeDisplayName = (params.attendeeDisplayName || '').trim()
    const formattedCoachName = formatCoachDisplayName(params.coachName)
    const dateStr = (params.dateStr || '').trim() || '日程調整中'
    const timeStr = (params.timeStr || '').trim()
    const dateTimeStr = timeStr ? `${dateStr} ${timeStr}` : dateStr
    const location = (params.location || '').trim() || 'ご指定のプール'

    const replaceEmailVars = (template: string): string =>
        template
            .replace(/{{name}}/g, studentName)
            .replace(/{{student_name}}/g, studentName)
            .replace(/{{lesson_date}}/g, dateTimeStr)
            .replace(/{{date}}/g, dateStr)
            .replace(/{{time}}/g, timeStr)
            .replace(/{{coach_name}}/g, formattedCoachName)
            .replace(/{{location}}/g, location)
            .replace(/{{lesson_type}}/g, '')
            .replace(/{{notes}}/g, '')

    // 件名
    const customSubject = options?.customSubjectTemplate?.trim()
    const subject = customSubject
        ? replaceEmailVars(customSubject)
        : `【Swim Partners】明日のレッスンのご案内（${dateTimeStr}）`

    // プレーンテキスト本文
    const customBody = options?.customBodyTemplate?.trim()
    let text: string
    if (customBody) {
        text = replaceEmailVars(customBody).replace(/\n{3,}/g, '\n\n').trim()
    } else {
        const detailLines = [
            `・日時: ${dateTimeStr}`,
            `・担当コーチ: ${formattedCoachName}`,
            `・会場: ${location}`,
            attendeeDisplayName ? `・受講者: ${attendeeDisplayName}` : null,
        ].filter((line): line is string => line !== null)

        text = `${studentName} 様

いつもSwim Partnersをご利用いただき、誠にありがとうございます。
明日予定しておりますレッスンのご案内をお送りいたします。

【ご予約内容】
${detailLines.join('\n')}

【当日のご案内】
水着・スイムキャップ・ゴーグル・タオルをご準備のうえ、開始時刻に余裕をもってお越しください。
※プールの一般利用が可能な日か、念のため事前に施設HPにてご確認ください。
※当レッスンと施設は無関係のため、施設への直接のお問い合わせはお控えください。
当日の遅れや体調不良、集合場所のご確認などがございましたら、お気軽にご連絡ください。

明日お会いできますことを楽しみにしております。

────────────────────────
Swim Partners 事務局`
    }

    // HTMLメール（LINE Flex カードとデザインシステムを統一）
    const detailRows: Array<{ label: string; value: string }> = [
        { label: '日時', value: dateTimeStr },
        { label: '担当コーチ', value: formattedCoachName },
        { label: '会場', value: location },
    ]
    if (attendeeDisplayName) {
        detailRows.push({ label: '受講者', value: attendeeDisplayName })
    }

    const detailRowsHtml = detailRows
        .map(
            (row, idx) => `
                                <tr>
                                    <td style="padding:${idx === 0 ? '0 0 12px 0' : '10px 0 12px 0'};border-bottom:1px solid #F1F5F9;">
                                        <div style="font-size:11px;line-height:1.4;color:#64748B;margin-bottom:3px;">${escapeHtml(row.label)}</div>
                                        <div style="font-size:14px;line-height:1.5;color:#0F172A;font-weight:700;">${escapeHtmlWithBreaks(row.value)}</div>
                                    </td>
                                </tr>`
        )
        .join('')

    const html = `<!DOCTYPE html>
<html lang="ja">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Hiragino Sans','Hiragino Kaku Gothic ProN','Yu Gothic',Meiryo,sans-serif;color:#0F172A;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F8FAFC;padding:24px 12px;">
        <tr>
            <td align="center">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#FFFFFF;border-radius:12px;overflow:hidden;border:1px solid #E0F2FE;">
                    <tr>
                        <td style="background-color:#0EA5E9;height:4px;line-height:4px;font-size:0;">&nbsp;</td>
                    </tr>
                    <tr>
                        <td style="padding:24px 24px 18px 24px;">
                            <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:#0284C7;margin-bottom:6px;">SWIM PARTNERS</div>
                            <h1 style="margin:0 0 6px 0;font-size:20px;line-height:1.4;color:#0C4A6E;font-weight:700;">明日のレッスンのご案内</h1>
                            <p style="margin:0;font-size:13px;line-height:1.6;color:#64748B;">${escapeHtml(studentName)} 様、いつもご利用ありがとうございます。明日のご予約内容をご案内いたします。</p>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:0 24px;">
                            <div style="height:1px;background-color:#E0F2FE;font-size:0;line-height:0;">&nbsp;</div>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:18px 24px 8px 24px;">
                            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                                ${detailRowsHtml}
                            </table>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:12px 24px 20px 24px;">
                            <div style="background-color:#F0F9FF;border:1px solid #E0F2FE;border-radius:8px;padding:14px 16px;">
                                <div style="font-size:11px;font-weight:700;color:#0284C7;margin-bottom:4px;">当日のご案内</div>
                                <div style="font-size:13px;line-height:1.6;color:#475569;">水着・スイムキャップ・ゴーグル・タオルをご準備のうえ、開始時刻に余裕をもってお越しください。</div>
                                <div style="font-size:11px;line-height:1.6;color:#64748B;margin-top:8px;">
                                    ※プールの一般利用が可能な日か、念のため事前に施設HPにてご確認ください。<br />
                                    ※当レッスンと施設は無関係のため、施設への直接のお問い合わせはお控えください。
                                </div>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:0 24px 24px 24px;">
                            <p style="margin:0;font-size:12px;line-height:1.6;color:#94A3B8;">当日の遅れや体調不良、集合場所のご確認などがございましたら、本メールへご返信または公式LINEよりご連絡ください。</p>
                        </td>
                    </tr>
                </table>
                <div style="max-width:560px;margin:14px auto 0 auto;font-size:11px;color:#94A3B8;text-align:center;">Swim Partners 事務局</div>
            </td>
        </tr>
    </table>
</body>
</html>`

    return {
        subject,
        text,
        html,
    }
}

/**
 * LINE Flex Message の1列情報行を生成する（空文字による API エラーを防止）
 */
function createInfoRow(label: string, value: string): Record<string, any> {
    const safeLabel = (label || '').trim() || '-'
    const safeValue = (value || '').trim() || '-'

    return {
        type: 'box',
        layout: 'vertical',
        spacing: 'none',
        contents: [
            {
                type: 'text',
                text: safeLabel,
                color: '#64748B',
                size: 'xxs',
            },
            {
                type: 'text',
                text: safeValue,
                color: '#0F172A',
                size: 'sm',
                weight: 'bold',
                margin: 'xs',
                wrap: true,
            },
        ],
    }
}

/**
 * HTML 特殊文字をエスケープする
 */
function escapeHtml(value: string): string {
    return (value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

/**
 * HTML エスケープ後に改行文字を <br /> に変換する
 */
function escapeHtmlWithBreaks(value: string): string {
    return escapeHtml(value).replace(/\r\n|\r|\n/g, '<br />')
}
