import type { CustomerVisibleProposalSlot } from '@/lib/lead-schedule-proposal'

/**
 * 体験レッスン日程候補のご案内用 LINE Flex Message（水色ミニマル統一デザイン）
 * ＆ メール案内ビルダー
 * - 絵文字・煽り表現を使わず、丁寧で温かみのある日本語トーンに統一
 * - 確定前でも安心できるよう「この時点で料金は発生しない」「LINE返信でも相談可」を明記
 */

export interface TrialProposalCardParams {
    customerName: string
    requestedArea?: string | null
    requestedDate1?: string | null
    slots: CustomerVisibleProposalSlot[]
    selectUrl: string
    /** 事務局が添える任意の個別メッセージ（空時はデフォルトのお詫び・丁寧文言） */
    adminMessage?: string | null
    /** 期限前リマインド送信時は true */
    isReminder?: boolean
}

export function buildTrialProposalLineMessages(params: TrialProposalCardParams): {
    messages: Record<string, any>[]
    historyText: string
} {
    const customerName = (params.customerName || 'お客様').trim()
    const isReminder = Boolean(params.isReminder)
    const customAdminMsg = (params.adminMessage || '').trim()
    const totalCount = params.slots.length
    const previewSlots = params.slots.slice(0, 3)
    const remainingCount = Math.max(0, totalCount - previewSlots.length)
    const earliestDeadline = params.slots[0]?.expiresAtLabel || ''

    const accentSky = '#0EA5E9'
    const textSky = '#0284C7'
    const headingSky = '#0C4A6E'
    const dividerColor = '#E0F2FE'

    // 1通目：丁寧で温かみのある導入テキスト
    const defaultIntro = isReminder
        ? `${customerName} 様\n\n先ほどお送りいたしました体験レッスンの候補日程につきまして、ご確認はお済みでしょうか。\nご都合のよい日時がございましたら、下記のボタンよりお選びいただけます。\n\n別の曜日や時間帯をご希望の場合やご質問がある場合は、このままLINEでご返信いただいても大丈夫です。`
        : `${customerName} 様\n\n体験レッスンへのお申し込みありがとうございます。\n担当コーチのスケジュールを確認し、ご案内可能な候補日程をご用意いたしました。\n\n下記よりご都合のよい日時をお選びいただくと、ご予約がスムーズに確定いたします（この時点で料金は発生いたしません）。\nもしご都合が合わない場合やご相談がある場合は、画面内の「別の日程を希望する」またはこちらのLINEトークへそのままご返信ください。`

    const introText = customAdminMsg
        ? `${customerName} 様\n\n${customAdminMsg}`
        : defaultIntro

    // 候補枠プレビュー行（スマホ幅で折り返し崩れしない1列構成）
    const slotRows: Record<string, any>[] = previewSlots.map((slot, index) => ({
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#F4FAFC',
        borderColor: '#CBE6F0',
        borderWidth: '1px',
        cornerRadius: '10px',
        paddingAll: '12px',
        spacing: 'xs',
        contents: [
            {
                type: 'text',
                text: `候補 ${index + 1}`,
                size: 'xxs',
                color: textSky,
                weight: 'bold',
            },
            {
                type: 'text',
                text: `${slot.displayDateLabel} ${slot.displayTimeRange}`,
                size: 'sm',
                color: '#0F172A',
                weight: 'bold',
                wrap: true,
            },
            {
                type: 'text',
                text: `会場：${slot.location}`,
                size: 'xs',
                color: '#475569',
                wrap: true,
            },
        ],
    }))

    if (remainingCount > 0) {
        slotRows.push({
            type: 'text',
            text: `ほか ${remainingCount} 件の候補日程があります（下のボタンから一覧をご確認いただけます）`,
            size: 'xxs',
            color: '#64748B',
            wrap: true,
        })
    }

    const bodyContents: Record<string, any>[] = [
        {
            type: 'text',
            text: 'SWIM PARTNERS',
            size: 'xxs',
            color: textSky,
            weight: 'bold',
        },
        {
            type: 'text',
            text: isReminder ? '体験レッスン候補日程の再確認' : '体験レッスン日程のご提案',
            size: 'lg',
            color: headingSky,
            weight: 'bold',
            margin: 'xs',
            wrap: true,
        },
        {
            type: 'text',
            text: isReminder
                ? '回答期限が近づいております。ご都合の良い枠をお選びください'
                : 'ご案内可能な候補日程をご用意いたしました',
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
        {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            margin: 'lg',
            contents: slotRows,
        },
    ]

    if (earliestDeadline) {
        bodyContents.push(
            {
                type: 'separator',
                color: dividerColor,
                margin: 'lg',
            },
            {
                type: 'box',
                layout: 'vertical',
                margin: 'md',
                spacing: 'none',
                contents: [
                    {
                        type: 'text',
                        text: 'ご回答目安期限',
                        size: 'xxs',
                        color: '#64748B',
                    },
                    {
                        type: 'text',
                        text: earliestDeadline,
                        size: 'xs',
                        color: headingSky,
                        weight: 'bold',
                        margin: 'xs',
                    },
                ],
            }
        )
    }

    const cardBubble: Record<string, any> = {
        type: 'bubble',
        size: 'mega',
        header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: accentSky,
            paddingAll: '3px',
            contents: [{ type: 'filler' }],
        },
        body: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#FFFFFF',
            paddingTop: '20px',
            paddingBottom: '16px',
            paddingStart: '22px',
            paddingEnd: '22px',
            contents: bodyContents,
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
                    backgroundColor: '#0E4D64',
                    cornerRadius: '999px',
                    paddingAll: '13px',
                    action: {
                        type: 'uri',
                        label: '日程を選んで予約を確定する',
                        uri: params.selectUrl,
                    },
                    contents: [
                        {
                            type: 'text',
                            text: '日程を選んで予約を確定する',
                            color: '#FFFFFF',
                            size: 'sm',
                            weight: 'bold',
                            align: 'center',
                        },
                    ],
                },
                {
                    type: 'text',
                    text: 'ログイン不要で1分ほどでお選びいただけます。ご都合が合わない場合も、画面内またはこのLINEへのご返信でご相談いただけます。',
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
        altText: isReminder
            ? `体験レッスン候補日程のご確認（${totalCount}件）`
            : `体験レッスン日程のご提案（${totalCount}件の候補）`,
        contents: cardBubble,
    }

    const historyLines = [
        introText,
        '',
        '【ご提案した候補日程】',
        ...params.slots.map(
            (slot, idx) =>
                `候補${idx + 1}: ${slot.displayDateLabel} ${slot.displayTimeRange} / ${slot.location}（期限: ${slot.expiresAtLabel}）`
        ),
        '',
        `日程選択URL: ${params.selectUrl}`,
    ]

    return {
        messages: [{ type: 'text', text: introText }, flexMessage],
        historyText: historyLines.join('\n'),
    }
}

/**
 * Web直接申込（LINE未連携）またはLINE送信フォールバック用の案内メール本文を構築する
 */
export function buildTrialProposalEmailContent(params: TrialProposalCardParams): {
    subject: string
    text: string
} {
    const customerName = (params.customerName || 'お客様').trim()
    const isReminder = Boolean(params.isReminder)
    const customAdminMsg = (params.adminMessage || '').trim()

    const subject = isReminder
        ? '【Swim Partners】体験レッスン候補日程のご確認'
        : '【Swim Partners】体験レッスン日程のご提案'

    const slotLines = params.slots
        .map(
            (slot, idx) =>
                `・候補${idx + 1}：${slot.displayDateLabel} ${slot.displayTimeRange}（会場：${slot.location} / 回答目安：${slot.expiresAtLabel}）`
        )
        .join('\n')

    const greeting = customAdminMsg
        ? `${customerName} 様\n\n${customAdminMsg}`
        : isReminder
          ? `${customerName} 様\n\n先ほどお送りいたしました体験レッスンの候補日程につきまして、ご確認はお済みでしょうか。\nご都合のよい日時がございましたら、下記の専用ページよりお選びいただけます。`
          : `${customerName} 様\n\nこのたびは Swim Partners の体験レッスンにお申し込みいただき、誠にありがとうございます。\n担当コーチのスケジュールを確認し、ご案内可能な候補日程をご用意いたしました。`

    const text = [
        greeting,
        '',
        '■ ご案内可能な候補日程',
        slotLines,
        '',
        '▼ 日程の確認・選択はこちら（ログイン不要）',
        params.selectUrl,
        '',
        '※上記ページからご希望の日時をお選びいただくとご予約が確定します（この時点で料金は発生いたしません）。',
        '※ご都合が合わない場合は、同じページ内の「別の日程を希望する」よりご希望の曜日・時間帯をお知らせください。',
        '',
        '────────────────────',
        'Swim Partners（スイムパートナーズ）事務局',
        'https://swim-partners.com/',
    ].join('\n')

    return { subject, text }
}
