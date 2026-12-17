/**
 * 体験レッスン確定・お支払い案内用 LINE Flex Message（ミニマル・予約確認票スタイル）ビルダー
 */

export interface TrialAssignedCardParams {
    customerName: string
    coachName: string
    confirmedDate: string
    confirmedLocation: string
    amountStr: string
    coachLineUrl?: string | null
    paymentLink?: string | null
    secondStudentSummary?: string | null
    isReassign?: boolean
    isLocationProposal?: boolean
    locationProposalNote?: string | null
    guideUrl?: string | null
}

function isValidHttpUrl(url: string | null | undefined): url is string {
    if (!url) return false
    const trimmed = url.trim()
    return trimmed.startsWith('https://') || trimmed.startsWith('http://')
}

/**
 * 導入テキスト（1通目）＋ 洗練デザインの1枚完結Flexカード（2通目）＋ 履歴保存用テキストを構築する
 */
export function buildTrialAssignedLineMessages(params: TrialAssignedCardParams): {
    messages: Record<string, any>[]
    historyText: string
} {
    const customerName = (params.customerName || 'お客様').trim()
    const coachName = (params.coachName || '担当コーチ').trim()
    const confirmedDate = (params.confirmedDate || '調整中').trim()
    const confirmedLocation = (params.confirmedLocation || '指定会場').trim()
    const amountStr = (params.amountStr || '6,000').trim()
    const hasCoachLineUrl = isValidHttpUrl(params.coachLineUrl)
    const hasPaymentLink = isValidHttpUrl(params.paymentLink)
    const isReassign = Boolean(params.isReassign)
    const isLocationProposal = Boolean(params.isLocationProposal)
    const proposalNote = (params.locationProposalNote || '').trim()
    const defaultAppUrl = (
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXT_PUBLIC_SITE_URL ||
        'https://manager.swim-partners.com'
    ).replace(/\/$/, '')
    const resolvedGuideUrl = isValidHttpUrl(params.guideUrl)
        ? params.guideUrl.trim()
        : `${defaultAppUrl}/for-firsttime`

    const accentSky = '#0EA5E9'
    const textSky = '#0284C7'
    const headingSky = '#0C4A6E'
    const dividerColor = '#E0F2FE'

    // 1通目：落ち着いた自然な日本語の導入テキスト
    const actionGuide =
        hasCoachLineUrl && hasPaymentLink
            ? '当日までに下記より担当コーチのLINE追加と、体験料の事前決済をお済ませください。'
            : hasPaymentLink
              ? '当日までに下記より体験料の事前決済をお済ませください。担当コーチより別途ご連絡いたします。'
              : hasCoachLineUrl
                ? '当日の集合場所確認のため、下記より担当コーチのLINE追加をお願いいたします。'
                : '詳細は下記のご予約内容をご確認ください。'

    const proposalGuide = isLocationProposal
        ? `\n\n会場につきましては、ご希望エリアやご移動手段を踏まえて担当コーチよりおすすめ施設をご提案させていただきました。${proposalNote ? `（${proposalNote}）` : ''}ご都合に合わない場合は担当コーチまたはこちらのトークにてお気軽にご相談ください。`
        : ''

    const introText = isReassign
        ? `${customerName} 様\n\n体験レッスンの担当コーチ・日程の変更が確定いたしましたので、改めてご案内いたします。\n\n${actionGuide}${proposalGuide}\nご不明点がございましたら、こちらのトークへそのままご返信ください。`
        : `${customerName} 様\n\nお申し込みありがとうございます。\n体験レッスンの担当コーチと日程が確定いたしましたので、ご案内いたします。\n\n${actionGuide}${proposalGuide}\nご不明点がございましたら、こちらのトークへそのままご返信ください。`

    // 詳細行（左ラベル・右値）
    const infoRows: Record<string, any>[] = [
        createInfoRow('担当コーチ', `${coachName} コーチ`),
        createInfoRow('日時', confirmedDate),
        createInfoRow(isLocationProposal ? '会場（コーチ提案）' : '会場', confirmedLocation),
    ]

    if (isLocationProposal && proposalNote) {
        infoRows.push(createInfoRow('会場メモ', proposalNote))
    }

    if (params.secondStudentSummary && params.secondStudentSummary.trim()) {
        infoRows.push(createInfoRow('2人目', params.secondStudentSummary.trim()))
    }

    // フッターのカスタムボタン（box型：色味・角丸・枠線を自然に統一）
    const footerContents: Record<string, any>[] = []

    if (hasCoachLineUrl) {
        footerContents.push({
            type: 'box',
            layout: 'vertical',
            backgroundColor: accentSky,
            cornerRadius: '8px',
            paddingAll: '13px',
            action: {
                type: 'uri',
                label: '担当コーチのLINEを追加する',
                uri: params.coachLineUrl!.trim(),
            },
            contents: [
                {
                    type: 'text',
                    text: '担当コーチのLINEを追加する',
                    color: '#FFFFFF',
                    size: 'sm',
                    weight: 'bold',
                    align: 'center',
                },
            ],
        })
    }

    if (hasPaymentLink) {
        // コーチLINE追加ボタンがある場合は淡い水色背景・水色枠、決済単体の場合は水色塗りつぶし
        const isPrimaryPayment = !hasCoachLineUrl
        footerContents.push({
            type: 'box',
            layout: 'vertical',
            backgroundColor: isPrimaryPayment ? accentSky : '#F0F9FF',
            borderColor: accentSky,
            borderWidth: '1px',
            cornerRadius: '8px',
            paddingAll: isPrimaryPayment ? '13px' : '12px',
            action: {
                type: 'uri',
                label: '体験料の決済へ進む',
                uri: params.paymentLink!.trim(),
            },
            contents: [
                {
                    type: 'text',
                    text: `体験料の決済へ進む（¥${amountStr}）`,
                    color: isPrimaryPayment ? '#FFFFFF' : textSky,
                    size: 'sm',
                    weight: 'bold',
                    align: 'center',
                },
            ],
        })
    }

    footerContents.push({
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
    })

    const noteLines: string[] = []
    if (hasCoachLineUrl) {
        noteLines.push('集合場所のご案内をお送りするため、LINE追加後にフルネームをご送信ください。')
    } else {
        noteLines.push('当日の集合場所等については、担当コーチまたは事務局より別途ご連絡いたします。')
    }
    if (hasPaymentLink) {
        noteLines.push('体験料はレッスン前日までにクレジットカードにてお支払いをお願いいたします。')
    }

    footerContents.push({
        type: 'text',
        text: noteLines.join('\n'),
        size: 'xxs',
        color: '#94A3B8',
        wrap: true,
        margin: 'sm',
        lineSpacing: '4px',
    })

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
                    text: isReassign ? '体験レッスン変更のご案内' : '体験レッスンのご案内',
                    size: 'lg',
                    color: headingSky,
                    weight: 'bold',
                    margin: 'xs',
                },
                {
                    type: 'text',
                    text: isReassign ? '変更後のご予約内容をご確認ください' : 'ご予約内容が確定いたしました',
                    size: 'xs',
                    color: '#64748B',
                    margin: 'xs',
                },
                {
                    type: 'separator',
                    color: dividerColor,
                    margin: 'lg',
                },
                // 詳細情報セクション（スマホでも折り返し・上下ズレしない1列表示）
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
                // 料金行
                {
                    type: 'box',
                    layout: 'baseline',
                    margin: 'lg',
                    contents: [
                        {
                            type: 'text',
                            text: '体験レッスン料（税込）',
                            size: 'xs',
                            color: '#64748B',
                            flex: 6,
                        },
                        {
                            type: 'text',
                            text: `¥${amountStr}`,
                            size: 'md',
                            color: textSky,
                            weight: 'bold',
                            align: 'end',
                            flex: 4,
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
            contents: footerContents,
        },
    }

    const flexMessage: Record<string, any> = {
        type: 'flex',
        altText: isReassign
            ? `体験レッスン変更のご案内｜${confirmedDate} ${confirmedLocation}（担当：${coachName}）`
            : `体験レッスンのご案内｜${confirmedDate} ${confirmedLocation}（担当：${coachName}）`,
        contents: cardBubble,
    }

    // 管理画面チャット履歴保存用の要約テキスト
    const historyLines = [
        introText,
        '',
        '【ご予約内容】',
        `担当コーチ: ${coachName} コーチ`,
        `日時: ${confirmedDate}`,
        `${isLocationProposal ? '会場（コーチ提案）' : '会場'}: ${confirmedLocation}`,
        isLocationProposal && proposalNote ? `会場メモ: ${proposalNote}` : null,
        params.secondStudentSummary ? `2人目: ${params.secondStudentSummary}` : null,
        `体験レッスン料（税込）: ¥${amountStr}`,
        hasCoachLineUrl ? `担当コーチLINE: ${params.coachLineUrl!.trim()}` : null,
        hasPaymentLink ? `事前決済URL: ${params.paymentLink!.trim()}` : null,
        `初めての方へガイド: ${resolvedGuideUrl}`,
    ].filter((l) => l !== null)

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
