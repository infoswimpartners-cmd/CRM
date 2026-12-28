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
    customerSelectUrl?: string | null
}

function isValidHttpUrl(url: string | null | undefined): url is string {
    if (!url || typeof url !== 'string') return false
    const trimmed = url.trim()
    return trimmed.startsWith('https://') || trimmed.startsWith('http://')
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
    const resolvedCustomerSelectUrl = isValidHttpUrl(params.customerSelectUrl)
        ? params.customerSelectUrl.trim()
        : null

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
ご希望の曜日・時間帯の追記やご不明点などがございましたら、下記のボタンまたはこのままLINE返信にてお知らせください。`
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
            isDateUndecided
                ? '担当コーチ決定後、LINEまたは専用画面にて日程をご相談いただけます'
                : '最大3日以内に公式LINEより確定をご案内します',
            textSky
        ),
        createStepRow(
            '02',
            'コーチLINE追加・体験料のお支払い',
            '日程確定後のご案内よりお手続きをお願いいたします',
            textSky
        ),
        createStepRow(
            '03',
            '体験レッスン当日',
            '担当コーチと集合場所を確認のうえ実施します',
            textSky
        ),
    ]

    const footerContents: Record<string, any>[] = []

    if (resolvedCustomerSelectUrl) {
        footerContents.push({
            type: 'box',
            layout: 'vertical',
            backgroundColor: accentSky,
            cornerRadius: '8px',
            paddingAll: '13px',
            action: {
                type: 'uri',
                label: '希望曜日・相談内容を追記する',
                uri: resolvedCustomerSelectUrl,
            },
            contents: [
                {
                    type: 'text',
                    text: isDateUndecided
                        ? '希望曜日・相談内容の追記はこちら'
                        : '希望条件の追記・進行状況を確認する',
                    color: '#FFFFFF',
                    size: 'sm',
                    weight: 'bold',
                    align: 'center',
                    wrap: true,
                },
            ],
        })
    }

    footerContents.push(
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
        }
    )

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
            contents: footerContents,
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
        resolvedCustomerSelectUrl
            ? `ご希望条件の追記・進行状況: ${resolvedCustomerSelectUrl}`
            : null,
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

/**
 * 顧客向け「担当コーチ決定・日程ご相談カード」（案A：コーチ公式LINE先行開示＋Web相談導線）のLINEメッセージ配列を構築する
 * ※ Client Component バンドルからも安全にツリーシェイクできるよう Node 依存ゼロの純粋ビルダーとして定義
 */
export function buildCustomerConsultationAssignedLineMessages(params: {
    customerName: string
    coachName: string
    coachTitle?: string | null
    coachLineFriendUrl?: string | null
    requestedArea?: string | null
    candidatePool?: string | null
    customerSelectUrl?: string | null
}): { messages: Record<string, any>[]; historyText: string } {
    const customerName = (params.customerName || '').trim() || 'お客様'
    const cleanCoachName = ((params.coachName || '').trim() || '担当').replace(/\s*コーチ$/, '')
    const coachTitle = (params.coachTitle || '').trim() || null
    const coachLineUrl = isValidHttpUrl(params.coachLineFriendUrl)
        ? params.coachLineFriendUrl.trim()
        : null
    const selectUrl = isValidHttpUrl(params.customerSelectUrl)
        ? params.customerSelectUrl.trim()
        : null
    const area = (params.requestedArea || '').trim() || null
    const rawPool = (params.candidatePool || '').trim()
    const pool =
        rawPool &&
        !rawPool.includes('相談') &&
        !rawPool.includes('未定') &&
        !rawPool.includes('未設定')
            ? rawPool
            : null

    const accentSky = '#0EA5E9'
    const textSky = '#0284C7'
    const headingSky = '#0C4A6E'
    const dividerColor = '#E0F2FE'

    const introText = coachLineUrl
        ? `${customerName} 様\n\n体験レッスンの担当コーチが「${cleanCoachName} コーチ」に決定いたしました。\n\nご希望の日時や実施プールにつきまして、担当コーチと直接LINEでご相談いただけます。\n下記の緑色のボタンより担当コーチのLINEを追加のうえ、「お名前（フルネーム）」と「ご都合のよい曜日・時間帯」を1通お送りください。\n\n※体験日時が決まるまで料金は発生いたしません。日時が確定しましたら、改めてご予約確定とお支払いのご案内をお送りいたします。`
        : `${customerName} 様\n\n体験レッスンの担当コーチが「${cleanCoachName} コーチ」に決定いたしました。\n現在、ご希望エリア・時間帯に合わせて候補日程を準備しております。下記の専用ページよりご希望日時の追記やメッセージ送信が可能です。`

    const infoRows: Record<string, any>[] = [
        createInfoRow(
            '担当コーチ',
            `${cleanCoachName} コーチ${coachTitle ? `（${coachTitle}）` : ''}`
        ),
    ]
    if (area) {
        infoRows.push(createInfoRow('ご希望エリア', area))
    }
    if (pool) {
        infoRows.push(createInfoRow('候補プール', pool))
    }
    infoRows.push(
        createInfoRow(
            'お支払いについて',
            '体験日時が確定するまで料金は発生いたしません（確定後にご案内します）'
        )
    )

    const footerButtons: Record<string, any>[] = []
    if (coachLineUrl) {
        footerButtons.push({
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#05A847',
            cornerRadius: '999px',
            paddingAll: '13px',
            action: {
                type: 'uri',
                label: '担当コーチのLINEを追加して相談',
                uri: coachLineUrl,
            },
            contents: [
                {
                    type: 'text',
                    text: '担当コーチの公式LINEを追加して相談する',
                    color: '#FFFFFF',
                    size: 'sm',
                    weight: 'bold',
                    align: 'center',
                    wrap: true,
                },
            ],
        })
    }
    if (selectUrl) {
        footerButtons.push({
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#F3F9FB',
            borderColor: '#0E4D64',
            borderWidth: '1px',
            cornerRadius: '999px',
            paddingAll: '12px',
            action: {
                type: 'uri',
                label: 'Web画面で希望条件・候補を見る',
                uri: selectUrl,
            },
            contents: [
                {
                    type: 'text',
                    text: 'Web画面で希望条件を送る・候補を見る',
                    color: '#0E4D64',
                    size: 'xs',
                    weight: 'bold',
                    align: 'center',
                    wrap: true,
                },
            ],
        })
    }
    footerButtons.push({
        type: 'text',
        text: coachLineUrl
            ? '担当コーチのLINE追加後、お名前（フルネーム）を1通お送りいただくとスムーズです。'
            : 'ご不明な点がございましたら、こちらのトークへそのままご返信ください。',
        size: 'xxs',
        color: '#64748B',
        wrap: true,
        margin: 'xs',
    })

    const flexMessage: Record<string, any> = {
        type: 'flex',
        altText: `担当コーチ決定（${cleanCoachName}コーチ）｜日程ご相談のご案内`,
        contents: {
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
                paddingAll: '22px',
                contents: [
                    {
                        type: 'text',
                        text: 'SWIM PARTNERS',
                        size: 'xxs',
                        color: textSky,
                        weight: 'bold',
                    },
                    {
                        type: 'text',
                        text: '担当コーチ決定・日程のご相談',
                        size: 'lg',
                        color: headingSky,
                        weight: 'bold',
                        margin: 'xs',
                        wrap: true,
                    },
                    {
                        type: 'text',
                        text: '担当コーチと直接日程・プールをご相談いただけます',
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
                        spacing: 'md',
                        margin: 'lg',
                        contents: infoRows,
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
                contents: footerButtons,
            },
        },
    }

    const historyText = [
        introText,
        '',
        `担当コーチ: ${cleanCoachName} コーチ`,
        coachLineUrl ? `担当コーチLINE: ${coachLineUrl}` : null,
        selectUrl ? `日程調整ページ: ${selectUrl}` : null,
    ]
        .filter(Boolean)
        .join('\n')

    return {
        messages: [{ type: 'text', text: introText }, flexMessage],
        historyText,
    }
}

