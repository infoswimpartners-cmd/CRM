/**
 * 体験レッスンお申し込み受付時 LINE Flex Message（水色調・ミニマル・スマホ1列表示）ビルダー
 */

import { isUndecidedDateTime } from '@/lib/trial-form-utils'

export interface TrialReceptionCardParams {
    customerName: string
    datetime1?: string | null
    datetime2?: string | null
    datetime3?: string | null
    station?: string | null
    secondStudentName?: string | null
    guideUrl?: string | null
}

/**
 * 導入テキスト（1通目）＋ 受付確認Flexカード（2通目）＋ 履歴保存用テキストを構築する
 */
export function buildTrialReceptionLineMessages(params: TrialReceptionCardParams): {
    messages: Record<string, any>[]
    historyText: string
} {
    const customerName = (params.customerName || 'お客様').trim() || 'お客様'
    const dt1 = (params.datetime1 || '').trim() || '未指定'
    const dt2 = (params.datetime2 || '').trim()
    const dt3 = (params.datetime3 || '').trim()
    const station = (params.station || '').trim()
    const secondStudentName = (params.secondStudentName || '').trim()
    const defaultAppUrl = (
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXT_PUBLIC_SITE_URL ||
        'https://manager.swim-partners.com'
    ).replace(/\/$/, '')
    const resolvedGuideUrl = (params.guideUrl || `${defaultAppUrl}/for-firsttime`).trim()

    // 体験確定・お支払い案内カードと統一した水色調カラー設計
    const accentSky = '#0EA5E9'
    const textSky = '#0284C7'
    const headingSky = '#0C4A6E'
    const dividerColor = '#E0F2FE'

    const isDateUndecided = isUndecidedDateTime(dt1)

    // 1通目：絵文字や装飾罫線を排した自然で落ち着いた日本語の導入テキスト
    const introText = isDateUndecided
        ? `${customerName} 様

体験レッスンへのお申し込みありがとうございます。
ご希望内容を確認いたしましたので、日程は担当コーチとご相談のうえ調整してまいります。

ご案内まで最大3日以内に、こちらのLINEより改めてご連絡いたします。
ご希望の曜日・時間帯の追記やご不明点などがございましたら、このままご返信ください。`
        : `${customerName} 様

体験レッスンへのお申し込みありがとうございます。
ご希望日程を承りましたので、担当コーチと日程の調整を進めてまいります。

確定次第（最大3日以内）、こちらのLINEより改めてご案内いたします。
ご不明点や日程のご変更などがございましたら、このままご返信ください。`

    // ご希望内容（スマホでも上下ズレ・折り返し崩れしない1列表示）
    const infoRows: Record<string, any>[] = [
        createInfoRow('第1希望', dt1),
    ]

    if (dt2) {
        infoRows.push(createInfoRow('第2希望', dt2))
    }
    if (dt3) {
        infoRows.push(createInfoRow('第3希望', dt3))
    }
    if (station) {
        infoRows.push(createInfoRow('ご希望エリア', station))
    }
    if (secondStudentName) {
        infoRows.push(createInfoRow('2人目', `${secondStudentName} 様`))
    }

    // 今後の流れ（3ステップ）
    const flowSteps: Record<string, any>[] = [
        createStepRow(
            '01',
            '担当コーチ・日程の調整',
            '最大3日以内に公式LINEより確定をご案内します',
            textSky
        ),
        createStepRow(
            '02',
            'コーチLINE追加・体験料のお支払い',
            '確定案内よりお手続きをお願いいたします',
            textSky
        ),
        createStepRow(
            '03',
            '体験レッスン当日',
            '担当コーチと集合場所を確認のうえ実施します',
            textSky
        ),
    ]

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
                // タイトルエリア
                {
                    type: 'text',
                    text: 'SWIM PARTNERS',
                    size: 'xxs',
                    color: textSky,
                    weight: 'bold',
                },
                {
                    type: 'text',
                    text: '体験レッスンお申し込み受付',
                    size: 'lg',
                    color: headingSky,
                    weight: 'bold',
                    margin: 'xs',
                },
                {
                    type: 'text',
                    text: 'ご希望内容を確認いたしました',
                    size: 'xs',
                    color: '#64748B',
                    margin: 'xs',
                },
                {
                    type: 'separator',
                    color: dividerColor,
                    margin: 'lg',
                },
                // ご希望内容エリア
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
                // 今後の流れエリア
                {
                    type: 'box',
                    layout: 'vertical',
                    margin: 'lg',
                    spacing: 'md',
                    contents: [
                        {
                            type: 'text',
                            text: '今後の流れ',
                            size: 'xxs',
                            color: textSky,
                            weight: 'bold',
                        },
                        ...flowSteps,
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
            spacing: 'sm',
            contents: [
                {
                    type: 'box',
                    layout: 'vertical',
                    backgroundColor: '#F3F9FB',
                    borderColor: '#0E4D64',
                    borderWidth: '1px',
                    cornerRadius: '8px',
                    paddingAll: '12px',
                    action: {
                        type: 'uri',
                        label: '初めての方へガイドを確認する',
                        uri: resolvedGuideUrl,
                    },
                    contents: [
                        {
                            type: 'text',
                            text: '初めての方へガイド（持ち物・注意事項）',
                            color: '#0E4D64',
                            size: 'sm',
                            weight: 'bold',
                            align: 'center',
                        },
                    ],
                },
                {
                    type: 'text',
                    text: '日程のご変更やご質問がございましたら、こちらのトークへそのままご返信ください。',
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
        altText: `体験レッスンお申し込み受付｜第1希望：${dt1}`,
        contents: cardBubble,
    }

    // 管理画面チャット履歴保存用の要約テキスト
    const historyLines = [
        introText,
        '',
        '【ご希望内容】',
        `第1希望: ${dt1}`,
        dt2 ? `第2希望: ${dt2}` : null,
        dt3 ? `第3希望: ${dt3}` : null,
        station ? `ご希望エリア: ${station}` : null,
        secondStudentName ? `2人目: ${secondStudentName} 様` : null,
        '',
        '【今後の流れ】',
        '01. 担当コーチ・日程の調整（最大3日以内に公式LINEより確定をご案内します）',
        '02. コーチLINE追加・体験料のお支払い（確定案内よりお手続きをお願いいたします）',
        '03. 体験レッスン当日（担当コーチと集合場所を確認のうえ実施します）',
        '',
        `初めての方へガイド: ${resolvedGuideUrl}`,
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
 * 1列表示の情報行を生成する（空文字対策としてフォールバック値を使用）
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
 * 今後の流れステップ行を生成する（左に固定幅ボックス、右に縦積みテキストボックス）
 */
function createStepRow(
    stepNumber: string,
    title: string,
    description: string,
    accentColor: string
): Record<string, any> {
    return {
        type: 'box',
        layout: 'horizontal',
        spacing: 'sm',
        alignItems: 'flex-start',
        contents: [
            {
                type: 'box',
                layout: 'vertical',
                width: '24px',
                flex: 0,
                paddingTop: '2px',
                contents: [
                    {
                        type: 'text',
                        text: stepNumber,
                        size: 'xs',
                        color: accentColor,
                        weight: 'bold',
                    },
                ],
            },
            {
                type: 'box',
                layout: 'vertical',
                flex: 1,
                spacing: 'none',
                contents: [
                    {
                        type: 'text',
                        text: title,
                        size: 'xs',
                        color: '#0F172A',
                        weight: 'bold',
                        wrap: true,
                    },
                    {
                        type: 'text',
                        text: description,
                        size: 'xxs',
                        color: '#64748B',
                        margin: 'xs',
                        wrap: true,
                    },
                ],
            },
        ],
    }
}
