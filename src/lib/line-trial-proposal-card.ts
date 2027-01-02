import type { CustomerVisibleProposalSlot } from '@/lib/lead-schedule-proposal'

/**
 * 体験レッスン日程候補のご案内用 LINE Flex Message（水色ミニマル統一デザイン）
 * ＆ メール案内ビルダー
 * - 絵文字・煽り表現を使わず、丁寧で温かみのある日本語トーンに統一
 * - 確定前でも安心できるよう「この時点で料金は発生しない」「LINE返信でも相談可」を明記
 */

export interface TrialProposalCardParams {
    /** 対象リードID（指定時はLINE画面上で直接タップ選択できるPostbackボタンを表示） */
    leadId?: string | null
    customerName: string
    requestedArea?: string | null
    requestedDate1?: string | null
    /** 事務局が提案する予定会場（全コーチ一斉募集フロー用） */
    decidedLocation?: string | null
    /** 全コーチ一斉募集（日程未定・提案型）フローか */
    isOpenBroadcast?: boolean
    slots: CustomerVisibleProposalSlot[]
    selectUrl: string
    /** 事務局が添える任意の個別メッセージ（空時はデフォルトのお詫び・丁寧文言） */
    adminMessage?: string | null
    /** 期限前リマインド送信時は true */
    isReminder?: boolean
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** LINE Postback: 候補枠の1次選択（確認カードを表示） */
export function buildProposalPickPostbackData(leadId: string, proposalId: string): string {
    return `lp_pick:${leadId}:${proposalId}`
}

/** LINE Postback: 確認カードからの最終確定（原子的アサイン） */
export function buildProposalConfirmPostbackData(leadId: string, proposalId: string): string {
    return `lp_confirm:${leadId}:${proposalId}`
}

/** LINE Postback: 確認カードからの選び直し */
export function buildProposalCancelPostbackData(leadId: string): string {
    return `lp_cancel:${leadId}`
}

export type ParsedTrialProposalPostback =
    | { action: 'pick'; leadId: string; proposalId: string }
    | { action: 'confirm'; leadId: string; proposalId: string }
    | { action: 'cancel'; leadId: string }

/**
 * LINE Postback data を厳格にパースする（UUID形式検証付き）
 */
export function parseTrialProposalPostbackData(data: string | null | undefined): ParsedTrialProposalPostback | null {
    if (!data || typeof data !== 'string') return null
    const parts = data.trim().split(':')
    if (parts[0] === 'lp_pick' && parts.length === 3) {
        if (UUID_PATTERN.test(parts[1]) && UUID_PATTERN.test(parts[2])) {
            return { action: 'pick', leadId: parts[1], proposalId: parts[2] }
        }
        return null
    }
    if (parts[0] === 'lp_confirm' && parts.length === 3) {
        if (UUID_PATTERN.test(parts[1]) && UUID_PATTERN.test(parts[2])) {
            return { action: 'confirm', leadId: parts[1], proposalId: parts[2] }
        }
        return null
    }
    if (parts[0] === 'lp_cancel' && parts.length === 2) {
        if (UUID_PATTERN.test(parts[1])) {
            return { action: 'cancel', leadId: parts[1] }
        }
        return null
    }
    return null
}

/**
 * 候補の性別を簡潔な表示テキストへ整形する（コーチ氏名は絶対に出さない）
 */
function resolveSlotGenderDisplay(slot: CustomerVisibleProposalSlot): string {
    if (slot.coachGender === 'male') return '男性コーチ'
    if (slot.coachGender === 'female') return '女性コーチ'
    return slot.coachGenderLabel || '担当コーチ'
}

export function buildTrialProposalLineMessages(params: TrialProposalCardParams): {
    messages: Record<string, any>[]
    historyText: string
} {
    const customerName = (params.customerName || 'お客様').trim()
    const isReminder = Boolean(params.isReminder)
    const isOpenBroadcast = Boolean(params.isOpenBroadcast)
    const decidedLocation = (params.decidedLocation || '').trim()
    const customAdminMsg = (params.adminMessage || '').trim()
    const leadId = (params.leadId || '').trim()
    const enableInlinePostback = Boolean(leadId)
    const totalCount = params.slots.length
    const maxPreview = enableInlinePostback ? 5 : 3
    const previewSlots = params.slots.slice(0, maxPreview)
    const remainingCount = Math.max(0, totalCount - previewSlots.length)
    const earliestDeadline = params.slots[0]?.expiresAtLabel || ''

    const accentSky = '#0EA5E9'
    const textSky = '#0284C7'
    const headingSky = '#0C4A6E'
    const dividerColor = '#E0F2FE'

    // 1通目：丁寧で温かみのある導入テキスト（コーチ個人名は記載しない・予定会場表記）
    const locationLead = decidedLocation ? `${decidedLocation}（予定会場）にて、` : ''
    const defaultIntro = isReminder
        ? `${customerName} 様\n\n先ほどお送りいたしました体験レッスンの候補日程につきまして、ご確認はお済みでしょうか。\n${enableInlinePostback ? '下のカードから「この日程を選ぶ」ボタンを押すだけで、LINE画面上からそのままお選びいただけます。' : 'ご都合のよい日時・担当コーチの性別（男性・女性）をお選びいただけます。'}\n\n別の曜日や時間帯をご希望の場合やご質問がある場合は、このままLINEでご返信いただいても大丈夫です。`
        : isOpenBroadcast
          ? `${customerName} 様\n\n体験レッスンへのお申し込みありがとうございます。\n${locationLead}ご案内可能な日程をご用意いたしました。下記の日程でしたらご案内が可能です。\n\n${enableInlinePostback ? '各候補に担当コーチの性別（男性・女性）を明記しております。下のカードの「この日程を選ぶ」ボタンを押すだけで、LINE画面上からそのままお選びいただけます（この時点で料金は発生いたしません）。' : '各候補に担当コーチの性別（男性・女性）を明記しておりますので、ご都合とご希望に合う日時をお選びください（この時点で料金は発生いたしません）。'}\nもしご都合が合わない場合やご相談がある場合は、画面内の「別の日程を希望する」またはこちらのLINEトークへそのままご返信ください。`
          : `${customerName} 様\n\n体験レッスンへのお申し込みありがとうございます。\n${locationLead}ご案内可能な候補日程をご用意いたしました。下記の日程でしたらご案内が可能です。\n\n${enableInlinePostback ? '下のカードの「この日程を選ぶ」ボタンを押すだけで、LINE画面上からそのままお選びいただけます（この時点で料金は発生いたしません）。' : '下記よりご都合のよい日時（男性・女性コーチ）をお選びいただくと、ご予約がスムーズに確定いたします（この時点で料金は発生いたしません）。'}\nもしご都合が合わない場合やご相談がある場合は、画面内の「別の日程を希望する」またはこちらのLINEトークへそのままご返信ください。`

    const introText = customAdminMsg
        ? `${customerName} 様\n\n${customAdminMsg}`
        : defaultIntro

    // 候補枠プレビュー行（スマホ幅で折り返し崩れしない1列構成・コーチ名非公開／男女明記）
    const slotRows: Record<string, any>[] = previewSlots.map((slot, index) => {
        const genderLabel = resolveSlotGenderDisplay(slot)
        const genderBg =
            slot.coachGender === 'female'
                ? '#FDF2F8'
                : slot.coachGender === 'male'
                  ? '#E6F4F9'
                  : '#F1F5F9'
        const genderText =
            slot.coachGender === 'female'
                ? '#9D174D'
                : slot.coachGender === 'male'
                  ? '#0E4D64'
                  : '#475569'

        const cardContents: Record<string, any>[] = [
            {
                type: 'box',
                layout: 'horizontal',
                spacing: 'sm',
                alignItems: 'center',
                contents: [
                    {
                        type: 'text',
                        text: `候補 ${index + 1}`,
                        size: 'xxs',
                        color: textSky,
                        weight: 'bold',
                        flex: 0,
                    },
                    {
                        type: 'box',
                        layout: 'vertical',
                        backgroundColor: genderBg,
                        cornerRadius: '999px',
                        paddingStart: '8px',
                        paddingEnd: '8px',
                        paddingTop: '2px',
                        paddingBottom: '2px',
                        flex: 0,
                        contents: [
                            {
                                type: 'text',
                                text: genderLabel,
                                size: 'xxs',
                                color: genderText,
                                weight: 'bold',
                            },
                        ],
                    },
                ],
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
                text: `予定会場：${slot.location}`,
                size: 'xs',
                color: '#475569',
                wrap: true,
            },
        ]

        if (enableInlinePostback) {
            const displayText = `候補${index + 1}（${slot.displayDateLabel} ${slot.displayTimeRange}・${genderLabel}）を選択しました`.slice(0, 290)
            cardContents.push({
                type: 'box',
                layout: 'vertical',
                backgroundColor: '#0E4D64',
                cornerRadius: '999px',
                paddingTop: '9px',
                paddingBottom: '9px',
                paddingStart: '12px',
                paddingEnd: '12px',
                margin: 'sm',
                action: {
                    type: 'postback',
                    label: 'この日程を選ぶ',
                    data: buildProposalPickPostbackData(leadId, slot.proposalId),
                    displayText,
                },
                contents: [
                    {
                        type: 'text',
                        text: 'この日程を選ぶ',
                        color: '#FFFFFF',
                        size: 'xs',
                        weight: 'bold',
                        align: 'center',
                    },
                ],
            })
        }

        return {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#F4FAFC',
            borderColor: '#CBE6F0',
            borderWidth: '1px',
            cornerRadius: '10px',
            paddingAll: '12px',
            spacing: 'xs',
            contents: cardContents,
        }
    })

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
                    backgroundColor: enableInlinePostback ? '#FFFFFF' : '#0E4D64',
                    borderColor: '#0E4D64',
                    borderWidth: enableInlinePostback ? '1px' : '0px',
                    cornerRadius: '999px',
                    paddingAll: '12px',
                    action: {
                        type: 'uri',
                        label: enableInlinePostback
                            ? '別日程を希望・Webで見る'
                            : '日程を選んで予約を確定する',
                        uri: params.selectUrl,
                    },
                    contents: [
                        {
                            type: 'text',
                            text: enableInlinePostback
                                ? remainingCount > 0
                                    ? `ほか${remainingCount}件も見る・別日程を希望する`
                                    : '別の日程を希望する・Web画面で見る'
                                : '日程を選んで予約を確定する',
                            color: enableInlinePostback ? '#0E4D64' : '#FFFFFF',
                            size: 'xs',
                            weight: 'bold',
                            align: 'center',
                            wrap: true,
                        },
                    ],
                },
                {
                    type: 'text',
                    text: enableInlinePostback
                        ? 'ボタンを押すと確認メッセージが届きます（この時点ではまだ確定・課金されません）。'
                        : 'ログイン不要で1分ほどでお選びいただけます。ご都合が合わない場合も、画面内またはこのLINEへのご返信でご相談いただけます。',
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
                `候補${idx + 1}: ${slot.displayDateLabel} ${slot.displayTimeRange} / ${resolveSlotGenderDisplay(slot)} / 予定会場：${slot.location}（期限: ${slot.expiresAtLabel}）`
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
 * LINE画面上で候補をタップした直後に返信する「誤タップ防止・確定確認カード」を構築する
 * （コーチ名は非公開のまま、性別・日時・予定会場を表示）
 */
export function buildTrialProposalConfirmLineFlex(params: {
    leadId: string
    slot: CustomerVisibleProposalSlot
}): {
    message: Record<string, any>
    historyText: string
} {
    const genderLabel = resolveSlotGenderDisplay(params.slot)
    const genderBg =
        params.slot.coachGender === 'female'
            ? '#FDF2F8'
            : params.slot.coachGender === 'male'
              ? '#E6F4F9'
              : '#F1F5F9'
    const genderText =
        params.slot.coachGender === 'female'
            ? '#9D174D'
            : params.slot.coachGender === 'male'
              ? '#0E4D64'
              : '#475569'

    const bubble: Record<string, any> = {
        type: 'bubble',
        size: 'mega',
        header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#0E4D64',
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
            spacing: 'md',
            contents: [
                {
                    type: 'text',
                    text: 'CONFIRMATION',
                    size: 'xxs',
                    color: '#0284C7',
                    weight: 'bold',
                },
                {
                    type: 'text',
                    text: 'こちらの日程で確定してよろしいですか？',
                    size: 'md',
                    color: '#0C4A6E',
                    weight: 'bold',
                    wrap: true,
                },
                {
                    type: 'box',
                    layout: 'vertical',
                    backgroundColor: '#F4FAFC',
                    borderColor: '#CBE6F0',
                    borderWidth: '1px',
                    cornerRadius: '10px',
                    paddingAll: '14px',
                    spacing: 'sm',
                    contents: [
                        {
                            type: 'box',
                            layout: 'vertical',
                            spacing: 'xs',
                            contents: [
                                { type: 'text', text: '選択した日時', size: 'xxs', color: '#64748B' },
                                {
                                    type: 'text',
                                    text: `${params.slot.displayDateLabel} ${params.slot.displayTimeRange}`,
                                    size: 'sm',
                                    color: '#0E4D64',
                                    weight: 'bold',
                                    wrap: true,
                                },
                            ],
                        },
                        { type: 'separator', color: '#E2EFF4' },
                        {
                            type: 'box',
                            layout: 'vertical',
                            spacing: 'xs',
                            contents: [
                                { type: 'text', text: '予定会場', size: 'xxs', color: '#64748B' },
                                {
                                    type: 'text',
                                    text: params.slot.location,
                                    size: 'sm',
                                    color: '#0F172A',
                                    weight: 'bold',
                                    wrap: true,
                                },
                            ],
                        },
                        { type: 'separator', color: '#E2EFF4' },
                        {
                            type: 'box',
                            layout: 'horizontal',
                            alignItems: 'center',
                            spacing: 'sm',
                            contents: [
                                { type: 'text', text: '担当コーチ', size: 'xxs', color: '#64748B', flex: 0 },
                                {
                                    type: 'box',
                                    layout: 'vertical',
                                    backgroundColor: genderBg,
                                    cornerRadius: '999px',
                                    paddingStart: '8px',
                                    paddingEnd: '8px',
                                    paddingTop: '2px',
                                    paddingBottom: '2px',
                                    flex: 0,
                                    contents: [
                                        {
                                            type: 'text',
                                            text: genderLabel,
                                            size: 'xxs',
                                            color: genderText,
                                            weight: 'bold',
                                        },
                                    ],
                                },
                            ],
                        },
                        {
                            type: 'text',
                            text: '※担当コーチのお名前・連絡先は確定後にご案内いたします',
                            size: 'xxs',
                            color: '#64748B',
                            wrap: true,
                        },
                    ],
                },
                {
                    type: 'text',
                    text: 'この時点での課金はございません。確定後に決済・当日のご案内をお送りします。',
                    size: 'xxs',
                    color: '#64748B',
                    wrap: true,
                    lineSpacing: '4px',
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
                    backgroundColor: '#0E4D64',
                    cornerRadius: '999px',
                    paddingAll: '13px',
                    action: {
                        type: 'postback',
                        label: 'この日程で確定する',
                        data: buildProposalConfirmPostbackData(params.leadId, params.slot.proposalId),
                        displayText: 'この日程で確定します',
                    },
                    contents: [
                        {
                            type: 'text',
                            text: 'この日程で確定する',
                            color: '#FFFFFF',
                            size: 'sm',
                            weight: 'bold',
                            align: 'center',
                        },
                    ],
                },
                {
                    type: 'box',
                    layout: 'vertical',
                    backgroundColor: '#FFFFFF',
                    borderColor: '#CBD5E1',
                    borderWidth: '1px',
                    cornerRadius: '999px',
                    paddingAll: '11px',
                    action: {
                        type: 'postback',
                        label: '選び直す',
                        data: buildProposalCancelPostbackData(params.leadId),
                        displayText: '日程を選び直します',
                    },
                    contents: [
                        {
                            type: 'text',
                            text: '選び直す',
                            color: '#475569',
                            size: 'xs',
                            weight: 'bold',
                            align: 'center',
                        },
                    ],
                },
            ],
        },
    }

    return {
        message: {
            type: 'flex',
            altText: `確定確認：${params.slot.displayDateLabel} ${params.slot.displayTimeRange}（${genderLabel}）`,
            contents: bubble,
        },
        historyText: [
            '【日程確定の確認】',
            `日時: ${params.slot.displayDateLabel} ${params.slot.displayTimeRange}`,
            `予定会場: ${params.slot.location}`,
            `担当コーチ: ${genderLabel}（お名前は確定後に開示）`,
        ].join('\n'),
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
                `・候補${idx + 1}：${slot.displayDateLabel} ${slot.displayTimeRange}（担当：${resolveSlotGenderDisplay(slot)} / 予定会場：${slot.location} / 回答目安：${slot.expiresAtLabel}）`
        )
        .join('\n')

    const locationLead = (params.decidedLocation || '').trim()
        ? `${(params.decidedLocation || '').trim()}（予定会場）にて、`
        : ''

    const greeting = customAdminMsg
        ? `${customerName} 様\n\n${customAdminMsg}`
        : isReminder
          ? `${customerName} 様\n\n先ほどお送りいたしました体験レッスンの候補日程につきまして、ご確認はお済みでしょうか。\nご都合のよい日時・担当コーチの性別（男性・女性）を、下記の専用ページよりお選びいただけます。`
          : params.isOpenBroadcast
            ? `${customerName} 様\n\nこのたびは Swim Partners の体験レッスンにお申し込みいただき、誠にありがとうございます。\n${locationLead}ご案内可能な候補日程をご用意いたしました。下記の日程でしたらご案内が可能です。\n担当コーチの性別（男性・女性）もご確認のうえ、ご都合に合う日時をお選びください。`
            : `${customerName} 様\n\nこのたびは Swim Partners の体験レッスンにお申し込みいただき、誠にありがとうございます。\n${locationLead}ご案内可能な候補日程をご用意いたしました。下記の日程でしたらご案内が可能です。`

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
