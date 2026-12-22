/**
 * コーチ向け 前日レッスンリマインド（Google Chat テキスト + Card v2）ビルダー
 */

export interface PreviousLessonSummary {
    dateStr: string
    menuDescription?: string | null
    coachComment?: string | null
    feedbackNext?: string | null
}

export interface CoachLessonReminderParams {
    scheduleId: string
    coachName: string
    studentId?: string | null
    studentDisplayName: string
    studentDisplayNamePlain: string
    dateStr: string
    timeStr: string
    location: string
    lessonTypeName?: string | null
    notes?: string | null
    previousLesson?: PreviousLessonSummary | null
    reportUrl: string
    studentUrl: string
    historyUrl?: string | null
    scheduleUrl: string
    customBodyTemplate?: string | null
}

export interface GoogleChatWebhookCandidate {
    id: string
    webhook_url: string
    space_name?: string | null
}

export const DEFAULT_COACH_REMINDER_BODY = `🏊‍♂️ *【明日のレッスン予定・前日リマインド】*
明日予定されているレッスンの詳細をお知らせします。

*■ レッスン基本情報*
・担当コーチ： {{coach_name}}
・生徒名： {{name}} 様
・日時： {{date}} {{time}}
・場所： {{location}}
{{lesson_type_line}}{{notes_line}}

*■ 前回のレッスン記録*
{{previous_lesson}}

▼ レッスン報告フォーム（レッスン終了後にご報告ください）
{{report_url}}`

/**
 * コーチ名の末尾「コーチ」重複を防止して整形する
 */
export function formatCoachDisplayName(coachName: string): string {
    const trimmed = (coachName || '').trim()
    if (!trimmed) {
        return '担当コーチ'
    }
    if (trimmed.endsWith('コーチ')) {
        return trimmed
    }
    return `${trimmed} コーチ`
}

/**
 * コーチ専用の Google Chat Webhook URL を解決する
 * 1. gchat_webhook_id による完全一致を優先
 * 2. 未設定・不一致の場合は space_name からコーチ名（フルネームまたは姓）で検索
 */
export function resolveCoachWebhookUrl(
    webhooks: GoogleChatWebhookCandidate[],
    gchatWebhookId?: string | null,
    coachName?: string | null
): string | null {
    if (!Array.isArray(webhooks) || webhooks.length === 0) {
        return null
    }

    // 1. line_bot_configs に紐付いた Webhook ID で一致確認
    if (gchatWebhookId) {
        const directMatch = webhooks.find((w) => w.id === gchatWebhookId && w.webhook_url)
        if (directMatch?.webhook_url) {
            return directMatch.webhook_url
        }
    }

    // 2. フォールバック：スペース名からコーチ名（フルネーム / 姓）で一致検索
    const cleanCoachName = (coachName || '').replace(/[\s　]+/g, '')
    if (cleanCoachName && cleanCoachName !== '担当コーチ') {
        const lastName = cleanCoachName.substring(0, 2)
        const nameMatch = webhooks.find(
            (w) =>
                w.space_name &&
                w.webhook_url &&
                (w.space_name.includes(cleanCoachName) ||
                    (lastName.length >= 2 && w.space_name.includes(lastName)))
        )
        if (nameMatch?.webhook_url) {
            return nameMatch.webhook_url
        }
    }

    return null
}

/**
 * 長文の練習記録などをリマインド通知向けに読みやすい長さへ省略する
 */
function truncateForReminder(value: string, maxLength: number, suffix = '…'): string {
    const normalized = (value || '').trim()
    if (!normalized || normalized.length <= maxLength) {
        return normalized
    }
    return `${normalized.slice(0, maxLength).trimEnd()}${suffix}`
}

/**
 * コーチ向け Google Chat リマインドメッセージ（整形テキスト + Card v2）を構築する
 */
export function buildCoachLessonReminderGChatPayload(params: CoachLessonReminderParams): {
    text: string
    cardsV2: Record<string, any>[]
} {
    const formattedCoachName = formatCoachDisplayName(params.coachName)
    const studentDisplayName = (params.studentDisplayName || '生徒 様').trim() || '生徒 様'
    const studentDisplayNamePlain = (params.studentDisplayNamePlain || '生徒').trim() || '生徒'
    const dateStr = (params.dateStr || '').trim() || '日程未設定'
    const timeStr = (params.timeStr || '').trim()
    const dateTimeStr = timeStr ? `${dateStr} ${timeStr}` : dateStr
    const location = (params.location || '').trim() || 'ご指定のプール'
    const lessonTypeName = (params.lessonTypeName || '').trim()
    const cleanNotes = (params.notes || '').trim()

    // 前回レッスン記録の整形（テキスト用・カード用）
    let previousLessonText = '※前回の練習記録なし'
    let previousLessonCardText = '前回の練習記録なし（初回または未記録）'

    if (params.previousLesson) {
        const prevParts: string[] = []
        const menu = params.previousLesson.menuDescription?.trim()
        const memo = params.previousLesson.coachComment?.trim()
        const nextTask = params.previousLesson.feedbackNext?.trim()

        if (menu) prevParts.push(`メニュー: ${menu}`)
        if (memo) prevParts.push(`指導メモ: ${memo}`)
        if (nextTask) prevParts.push(`次回課題: ${nextTask}`)

        const prevDetailsText =
            prevParts.length > 0 ? truncateForReminder(prevParts.join(' / '), 200, '…') : '（特記事項なし）'
        previousLessonText = `・前回の練習 (${params.previousLesson.dateStr}): ${prevDetailsText}`
        previousLessonCardText =
            prevParts.length > 0
                ? truncateForReminder(
                      prevParts.join('\n'),
                      240,
                      '…（続きは生徒カルテをご確認ください）'
                  )
                : '（特記事項なし）'
    }

    // オプション行の整形
    const lessonTypeLine = lessonTypeName ? `・レッスン種別： ${lessonTypeName}\n` : ''
    const notesStr = cleanNotes ? `・連絡事項: 「${cleanNotes}」` : ''
    const notesLine = cleanNotes ? `・連絡事項： ${cleanNotes}\n` : ''

    // テキスト本文の組み立て（カスタムテンプレート優先、未設定時はデフォルトテンプレート）
    const hasCustomTemplate = !!(params.customBodyTemplate && params.customBodyTemplate.trim())
    const bodyTemplate = hasCustomTemplate ? params.customBodyTemplate!.trim() : DEFAULT_COACH_REMINDER_BODY

    let text = bodyTemplate
        .replace(/{{name}}\s*様/g, studentDisplayName)
        .replace(/{{student_name}}\s*様/g, studentDisplayName)
        .replace(/{{name}}/g, studentDisplayNamePlain)
        .replace(/{{student_name}}/g, studentDisplayNamePlain)
        .replace(/{{lesson_date}}/g, dateTimeStr)
        .replace(/{{date}}/g, dateStr)
        .replace(/{{time}}/g, timeStr)
        .replace(/{{coach_name}}/g, formattedCoachName)
        .replace(/{{location}}/g, location)
        .replace(/{{lesson_type_line}}/g, lessonTypeLine)
        .replace(/{{lesson_type}}/g, lessonTypeName)
        .replace(/{{notes_line}}/g, notesLine)
        .replace(/{{notes}}/g, notesStr)
        .replace(/{{previous_lesson}}/g, previousLessonText)
        .replace(/{{student_url}}/g, params.studentUrl)
        .replace(/{{history_url}}/g, params.historyUrl || params.studentUrl)
        .replace(/{{schedule_url}}/g, params.scheduleUrl)

    // レッスン報告フォームURLの置換または自動追記
    if (text.includes('{{report_url}}')) {
        text = text.replace(/{{report_url}}/g, params.reportUrl)
    } else {
        text = `${text.trimEnd()}\n\n▼レッスン報告フォーム（レッスン終了後にこちらからご報告ください）\n${params.reportUrl}`
    }

    // 3連続以上の改行を2つに圧縮して余分な空行を除去
    text = text.replace(/\n{3,}/g, '\n\n').trim()

    // Card v2 セクションの構築（アサイン確定時 sendCoachDetailNotification と統一したデザイン）
    const basicInfoWidgets: Record<string, any>[] = [
        { decoratedText: { topLabel: '日時', text: dateTimeStr } },
        { decoratedText: { topLabel: '場所', text: location, wrapText: true } },
        { decoratedText: { topLabel: '担当コーチ', text: formattedCoachName } },
    ]
    if (lessonTypeName) {
        basicInfoWidgets.push({
            decoratedText: { topLabel: 'レッスン種別', text: lessonTypeName, wrapText: true },
        })
    }
    basicInfoWidgets.push({
        decoratedText: { topLabel: '生徒名', text: studentDisplayName, wrapText: true },
    })

    const noteAndPrevWidgets: Record<string, any>[] = []
    if (cleanNotes) {
        noteAndPrevWidgets.push({
            decoratedText: { topLabel: '連絡事項・メモ', text: cleanNotes, wrapText: true },
        })
    }
    noteAndPrevWidgets.push({
        decoratedText: {
            topLabel: params.previousLesson
                ? `前回の練習（${params.previousLesson.dateStr}）`
                : '前回の練習記録',
            text: previousLessonCardText,
            wrapText: true,
        },
    })

    // アクションボタン（レッスン報告フォーム・生徒カルテ・レッスン履歴・スケジュール確認）
    const actionButtons: Record<string, any>[] = [
        {
            text: 'レッスン報告フォーム',
            onClick: { openLink: { url: params.reportUrl } },
        },
    ]
    if (params.studentId) {
        actionButtons.push({
            text: '生徒カルテを開く',
            onClick: { openLink: { url: params.studentUrl } },
        })
        if (params.historyUrl) {
            actionButtons.push({
                text: 'レッスン履歴を見る',
                onClick: { openLink: { url: params.historyUrl } },
            })
        }
    }
    actionButtons.push({
        text: 'スケジュール確認',
        onClick: { openLink: { url: params.scheduleUrl } },
    })

    const cardsV2: Record<string, any>[] = [
        {
            cardId: `lesson_reminder_${params.scheduleId || Date.now()}`,
            card: {
                header: {
                    title: '🏊‍♂️ 明日のレッスン予定（前日リマインド）',
                    subtitle: `${studentDisplayName} ｜ ${dateTimeStr}`,
                },
                sections: [
                    {
                        header: 'レッスン基本情報',
                        widgets: basicInfoWidgets,
                    },
                    {
                        header: '連絡事項・前回の練習記録',
                        widgets: noteAndPrevWidgets,
                    },
                    {
                        widgets: [
                            {
                                buttonList: {
                                    buttons: actionButtons,
                                },
                            },
                        ],
                    },
                ],
            },
        },
    ]

    return {
        text,
        cardsV2,
    }
}
