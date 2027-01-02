/**
 * 体験レッスン（案件）お申し込み時の Google Chat 承認通知用 Card v2 ビルダー
 * テキストとカードの二重送信を防ぎ、1枚完結のボックスUIを構築する
 */

import { isUndecidedDateTime } from '@/lib/trial-form-utils'

export interface TrialBookingGChatCardParams {
    leadId?: string | null
    customerName: string
    customerKana?: string | null
    gender?: string | null
    ageText?: string | null
    referrer?: string | null
    phone?: string | null
    email?: string | null
    secondStudentName?: string | null
    secondStudentGender?: string | null
    secondStudentAgeText?: string | null
    station?: string | null
    autoCandidateLocation?: string | null
    datetime1?: string | null
    datetime2?: string | null
    datetime3?: string | null
    availableTimes?: string | null
    frequency?: string | null
    skillLevel?: string | null
    notes?: string | null
    approveUrl?: string | null
    /** 日程未定案件用：場所を決めて全コーチへ日程提案募集を開くURL */
    proposeBroadcastUrl?: string | null
    adjustUrl: string
    source?: string | null
    isLineLinked?: boolean
    isTest?: boolean
    testSpaceName?: string | null
}

/**
 * ご要望欄に女性コーチ希望または指名が含まれているか判定する
 */
export function hasFemaleOrNominationRequest(notes: string | null | undefined): boolean {
    return /女性|女の方|女性コーチ|指名/i.test(notes || '')
}

/**
 * 体験レッスンお申し込み・承認リクエスト用 Google Chat Card v2 を構築する
 */
export function buildTrialBookingApprovalGChatCard(
    params: TrialBookingGChatCardParams
): Record<string, any>[] {
    const isTest = Boolean(params.isTest)
    const name = (params.customerName || '').trim() || 'お客様'
    const kana = (params.customerKana || '').trim()
    const gender = (params.gender || '').trim() || '未選択'
    const ageText = (params.ageText || '').trim() || '未入力'
    const referrer = (params.referrer || '').trim()
    const phone = (params.phone || '').trim()
    const email = (params.email || '').trim()
    const secondStudentName = (params.secondStudentName || '').trim()
    const secondStudentGender = (params.secondStudentGender || '').trim() || '未選択'
    const secondStudentAgeText = (params.secondStudentAgeText || '').trim() || '未入力'
    const station = (params.station || '').trim() || 'エリア未指定'
    const autoCandidateLocation = (params.autoCandidateLocation || '').trim() || '近隣施設より選定'
    const dt1 = (params.datetime1 || '').trim() || '未指定'
    const dt2 = (params.datetime2 || '').trim()
    const dt3 = (params.datetime3 || '').trim()
    const availableTimes = (params.availableTimes || '').trim()
    const frequency = (params.frequency || '').trim()
    const skillLevel = (params.skillLevel || '').trim() || '未入力'
    const notesContent = (params.notes || '').trim() || '特になし'
    const approveUrl = (params.approveUrl || '').trim()
    const proposeBroadcastUrl = (params.proposeBroadcastUrl || '').trim()
    const adjustUrl = (params.adjustUrl || '').trim()
    const testSpaceName = (params.testSpaceName || '').trim() || '承認通知先スペース'

    const hasFemaleCoachRequest = hasFemaleOrNominationRequest(notesContent)
    const isDateUndecided = isUndecidedDateTime(dt1)

    // ヘッダータイトルとサブタイトル
    const headerTitle = isTest
        ? '🏊‍♂️ 体験レッスンお申し込み（接続テスト）'
        : hasFemaleCoachRequest
          ? '🚨 体験レッスンお申し込み（要確認）'
          : '🏊‍♂️ 体験レッスンお申し込み'

    const headerSubtitle = isTest
        ? `${testSpaceName} ｜ ${name} 様（サンプル）`
        : `${name} 様 ｜ ${station} / ${autoCandidateLocation}`

    const sections: Record<string, any>[] = []

    // 接続テスト用ステータスセクション
    if (isTest) {
        sections.push({
            header: '接続テスト',
            widgets: [
                {
                    decoratedText: {
                        topLabel: 'ステータス',
                        text: '✅ 承認通知先スペースとして正常に接続されています',
                        wrapText: true,
                    },
                },
            ],
        })
    }

    // Web直接申込（LINE未連携）アラートセクション
    if (params.isLineLinked === false) {
        sections.push({
            header: '⚠️ Web直接申込（公式LINE未連携）',
            widgets: [
                {
                    textParagraph: {
                        text: 'LINE未経由のWebフォームからのお申し込みです（完了画面・自動返信メールにて公式LINE登録をご案内済み）。<br><b>友だち追加後のメッセージ確認、またはメール／お電話でのLINE登録フォロー</b>をお願いします。',
                    },
                },
            ],
        })
    }

    // 日程未定（相談して決めたい）検知セクション
    if (isDateUndecided) {
        sections.push({
            header: '📅 日程未定（相談して決めたい）',
            widgets: [
                {
                    textParagraph: {
                        text: 'お客様は<b>日程未定（相談して決めたい）</b>でお申し込みされました。<br>ご希望エリア・時間帯をもとに、日程候補のご提案・調整をお願いします。',
                    },
                },
            ],
        })
    }

    // 女性コーチ希望・指名検知アラートセクション
    if (hasFemaleCoachRequest) {
        sections.push({
            header: '🚨 要確認（女性コーチ・指名希望あり）',
            widgets: [
                {
                    textParagraph: {
                        text: 'ご要望に<b>「女性コーチ」または「指名」</b>が含まれています。<br>全コーチへの一括配信ではなく、個別アサイン（条件確認・調整）を推奨します。',
                    },
                },
            ],
        })
    }

    // 顧客基本情報セクション
    const customerWidgets: Record<string, any>[] = [
        {
            decoratedText: {
                topLabel: 'お名前',
                text: kana ? `${name} 様（${kana}）` : `${name} 様`,
                wrapText: true,
            },
        },
        {
            decoratedText: {
                topLabel: '性別 / 年齢',
                text: `${gender} / ${ageText}`,
            },
        },
    ]

    if (referrer) {
        customerWidgets.push({
            decoratedText: {
                topLabel: '🎁 ご紹介者様（お友達紹介 3,500円適用）',
                text: `${referrer} 様`,
                wrapText: true,
            },
        })
    }
    if (phone) {
        customerWidgets.push({
            decoratedText: {
                topLabel: '電話番号',
                text: phone,
            },
        })
    }
    if (email) {
        customerWidgets.push({
            decoratedText: {
                topLabel: 'メールアドレス',
                text: email,
                wrapText: true,
            },
        })
    }
    if (secondStudentName) {
        customerWidgets.push({
            decoratedText: {
                topLabel: '2人目生徒',
                text: `${secondStudentName} 様（${secondStudentGender} / ${secondStudentAgeText}）`,
                wrapText: true,
            },
        })
    }

    if (params.isLineLinked === false) {
        const sourceLabel = (params.source || '').trim() || 'Web体験予約フォーム'
        customerWidgets.push({
            decoratedText: {
                topLabel: '申込経路 / LINE連携',
                text: `${sourceLabel}（⚠️ LINE未連携）`,
                wrapText: true,
            },
        })
    }

    sections.push({
        header: '顧客基本情報',
        widgets: customerWidgets,
    })

    // 希望レッスン条件セクション
    const datetimeLines = [`第1希望: ${dt1}`]
    if (dt2) datetimeLines.push(`第2希望: ${dt2}`)
    if (dt3) datetimeLines.push(`第3希望: ${dt3}`)

    const conditionWidgets: Record<string, any>[] = [
        {
            decoratedText: {
                topLabel: '希望エリア / 最寄駅',
                text: (params.station || '').trim() || '未指定',
                wrapText: true,
            },
        },
        {
            decoratedText: {
                topLabel: '予定プール（自動選定候補）',
                text: autoCandidateLocation,
                wrapText: true,
            },
        },
        {
            decoratedText: {
                topLabel: '希望日時',
                text: datetimeLines.join('\n'),
                wrapText: true,
            },
        },
    ]

    if (availableTimes) {
        conditionWidgets.push({
            decoratedText: {
                topLabel: '可能な曜日・時間帯',
                text: availableTimes,
                wrapText: true,
            },
        })
    }
    if (frequency) {
        conditionWidgets.push({
            decoratedText: {
                topLabel: '希望頻度',
                text: frequency,
                wrapText: true,
            },
        })
    }

    sections.push({
        header: '希望レッスン条件',
        widgets: conditionWidgets,
    })

    // 泳力・目標・ご要望セクション
    sections.push({
        header: '泳力・目標・ご要望',
        widgets: [
            {
                decoratedText: {
                    topLabel: '泳力・目標',
                    text: skillLevel,
                    wrapText: true,
                },
            },
            {
                decoratedText: {
                    topLabel: '備考・ご要望',
                    text: notesContent,
                    wrapText: true,
                },
            },
        ],
    })

    // アクションボタンセクション
    const buttons: Record<string, any>[] = []
    if (isDateUndecided && proposeBroadcastUrl) {
        buttons.push({
            text: '📍 場所を決めて全コーチ募集',
            onClick: {
                openLink: {
                    url: proposeBroadcastUrl,
                },
            },
        })
    }
    if (approveUrl) {
        buttons.push({
            text: isTest ? '✅ ワンクリック承認（動作確認）' : '✅ ワンクリック承認して配信',
            onClick: {
                openLink: {
                    url: approveUrl,
                },
            },
        })
    }
    buttons.push({
        text: '🔍 条件確認・直接アサイン',
        onClick: {
            openLink: {
                url: adjustUrl,
            },
        },
    })

    sections.push({
        widgets: [
            {
                buttonList: {
                    buttons,
                },
            },
        ],
    })

    return [
        {
            cardId: isTest ? `trial-lead-test-${Date.now()}` : `trial-lead-${params.leadId || 'new'}`,
            card: {
                header: {
                    title: headerTitle,
                    subtitle: headerSubtitle,
                },
                sections,
            },
        },
    ]
}
