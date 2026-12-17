/**
 * 体験レッスンお支払い完了案内用 LINE Flex Message（ミニマル・領収＆予約確定カード）ビルダー
 * 体験受付カード・体験確定カードと統一した水色調＋ティール基調デザイン
 */

export interface TrialPaymentCompletedCardParams {
    customerName: string
    lessonDate?: string | null
    location?: string | null
    coachName?: string | null
    amountStr?: string | null
    planTitle?: string | null
    guideUrl?: string | null
}

function isValidHttpUrl(url: string | null | undefined): url is string {
    if (!url) return false
    const trimmed = url.trim()
    return trimmed.startsWith('https://') || trimmed.startsWith('http://')
}

function formatCoachDisplayName(coachName: string | null | undefined): string {
    const trimmed = (coachName || '').trim()
    if (!trimmed || trimmed === '未定') return '未定'
    if (trimmed.endsWith('コーチ')) return trimmed
    return `${trimmed} コーチ`
}

function formatAmountNumber(amountStr: string | null | undefined): string {
    const raw = (amountStr || '').trim()
    if (!raw) return '6,000'
    const cleaned = raw.replace(/[¥￥円（税込）()\s]/g, '')
    return cleaned || '6,000'
}

/**
 * 導入テキスト（1通目）＋ お支払い完了Flexカード（2通目）＋ 履歴保存用テキストを構築する
 */
export function buildTrialPaymentCompletedLineMessages(
    params: TrialPaymentCompletedCardParams
): {
    messages: Record<string, any>[]
    historyText: string
} {
    const customerName = (params.customerName || 'お客様').trim() || 'お客様'
    const lessonDate = (params.lessonDate || '').trim() || '未定'
    const location = (params.location || '').trim() || '未定'
    const formattedCoachName = formatCoachDisplayName(params.coachName)
    const cleanAmount = formatAmountNumber(params.amountStr)
    const planTitle = (params.planTitle || '').trim() || '体験レッスン'

    const defaultAppUrl = (
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXT_PUBLIC_SITE_URL ||
        'https://manager.swim-partners.com'
    ).replace(/\/$/, '')
    const resolvedGuideUrl = isValidHttpUrl(params.guideUrl)
        ? params.guideUrl.trim()
        : `${defaultAppUrl}/for-firsttime`

    // 体験案内カードと統一した水色調カラー設計 + ガイド導線用ブランドティール
    const accentSky = '#0EA5E9'
    const textSky = '#0284C7'
    const headingSky = '#0C4A6E'
    const dividerColor = '#E0F2FE'
    const brandTeal = '#0E4D64'

    // 1通目：自然で落ち着いた導入テキスト
    const introText = `${customerName} 様

Swim Partners（スイムパートナーズ）でございます。
この度は体験レッスンのお申し込みおよびお支払いをいただき、誠にありがとうございます。

決済手続きが正常に完了いたしましたので、ご予約内容をご案内いたします。
レッスン前に、カード下部の「初めての方へガイド（持ち物・公営プールでのお願い）」を必ずご確認ください。`

    // 詳細情報行（スマホでも折り返し崩れしない1列表示）
    const infoRows: Record<string, any>[] = [
        createInfoRow('プラン名', planTitle),
        createInfoRow('日時', lessonDate),
        createInfoRow('会場', location),
        createInfoRow('担当コーチ', formattedCoachName),
        createInfoRow('お支払い方法', 'クレジットカード決済（完了）'),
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
                    text: 'お支払い完了のご案内',
                    size: 'lg',
                    color: headingSky,
                    weight: 'bold',
                    margin: 'xs',
                },
                {
                    type: 'text',
                    text: '決済手続きが完了し、ご予約が確定いたしました',
                    size: 'xs',
                    color: '#64748B',
                    margin: 'xs',
                    wrap: true,
                },
                {
                    type: 'separator',
                    color: dividerColor,
                    margin: 'lg',
                },
                // ご予約・決済詳細行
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
                // 決済金額行
                {
                    type: 'box',
                    layout: 'baseline',
                    margin: 'lg',
                    contents: [
                        {
                            type: 'text',
                            text: '決済金額（税込）',
                            size: 'xs',
                            color: '#64748B',
                            flex: 6,
                        },
                        {
                            type: 'text',
                            text: `¥${cleanAmount}`,
                            size: 'md',
                            color: textSky,
                            weight: 'bold',
                            align: 'end',
                            flex: 4,
                        },
                    ],
                },
                {
                    type: 'separator',
                    color: dividerColor,
                    margin: 'lg',
                },
                // 当日の持ち物ブロック
                {
                    type: 'box',
                    layout: 'vertical',
                    margin: 'lg',
                    spacing: 'xs',
                    contents: [
                        {
                            type: 'text',
                            text: '当日の持ち物',
                            size: 'xxs',
                            color: textSky,
                            weight: 'bold',
                        },
                        {
                            type: 'text',
                            text: '水着・スイムキャップ・ゴーグル・タオル・小銭（施設入場料・ロッカー代）',
                            size: 'xs',
                            color: '#334155',
                            wrap: true,
                            lineSpacing: '4px',
                        },
                    ],
                },
                // 公営プール利用時の大切なお願いボックス
                {
                    type: 'box',
                    layout: 'vertical',
                    backgroundColor: '#FFFBEB',
                    borderColor: '#FDE68A',
                    borderWidth: '1px',
                    cornerRadius: '8px',
                    paddingAll: '12px',
                    margin: 'lg',
                    contents: [
                        {
                            type: 'text',
                            text: '公営プール利用時の大切なお願い（必読）',
                            size: 'xxs',
                            color: '#92400E',
                            weight: 'bold',
                            wrap: true,
                        },
                        {
                            type: 'text',
                            text: '施設内では「先生・コーチ」と呼ばずお名前でお呼びください。施設への直接のお問い合わせは厳禁です。詳細は下のガイドをご確認ください。',
                            size: 'xxs',
                            color: '#78350F',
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
            paddingBottom: '22px',
            paddingStart: '22px',
            paddingEnd: '22px',
            spacing: 'sm',
            contents: [
                {
                    type: 'box',
                    layout: 'vertical',
                    backgroundColor: brandTeal,
                    cornerRadius: '8px',
                    paddingAll: '13px',
                    action: {
                        type: 'uri',
                        label: '初めての方へガイドを確認する',
                        uri: resolvedGuideUrl,
                    },
                    contents: [
                        {
                            type: 'text',
                            text: '初めての方へガイドを確認する',
                            color: '#FFFFFF',
                            size: 'sm',
                            weight: 'bold',
                            align: 'center',
                        },
                    ],
                },
                {
                    type: 'text',
                    text: '当日はレッスン開始の10分前までに指定の場所へお越しください。ご不明点や体調不良等のご連絡は、こちらのトークへそのままご返信ください。',
                    size: 'xxs',
                    color: '#94A3B8',
                    wrap: true,
                    margin: 'sm',
                    lineSpacing: '4px',
                },
            ],
        },
    }

    const flexMessage: Record<string, any> = {
        type: 'flex',
        altText: `お支払い完了のご案内｜${lessonDate} ${location}`,
        contents: cardBubble,
    }

    // 管理画面チャット履歴保存用の要約テキスト
    const historyLines = [
        introText,
        '',
        '【お支払い・ご予約内容】',
        `プラン名: ${planTitle}`,
        `決済金額（税込）: ¥${cleanAmount}`,
        'お支払い方法: クレジットカード決済（完了）',
        `日時: ${lessonDate}`,
        `会場: ${location}`,
        `担当コーチ: ${formattedCoachName}`,
        '当日の持ち物: 水着・スイムキャップ・ゴーグル・タオル・小銭（施設入場料・ロッカー代）',
        '',
        `初めての方へガイド: ${resolvedGuideUrl}`,
    ]

    return {
        messages: [
            { type: 'text', text: introText },
            flexMessage,
        ],
        historyText: historyLines.join('\n'),
    }
}

function createInfoRow(label: string, value: string): Record<string, any> {
    return {
        type: 'box',
        layout: 'vertical',
        spacing: 'none',
        contents: [
            {
                type: 'text',
                text: label,
                color: '#64748B',
                size: 'xxs',
            },
            {
                type: 'text',
                text: value,
                color: '#0F172A',
                size: 'sm',
                weight: 'bold',
                margin: 'xs',
                wrap: true,
            },
        ],
    }
}
