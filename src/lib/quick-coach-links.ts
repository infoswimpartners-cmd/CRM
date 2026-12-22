import {
    createCoachReportToken,
    createCoachStudentViewToken,
    hasReportTokenSecret,
} from '@/lib/report-token'

/**
 * 前日連絡・報告リンク用のアプリベースURLを取得
 */
export function getReminderAppUrl(): string {
    return (
        process.env.NEXT_PUBLIC_SITE_URL ||
        process.env.NEXT_PUBLIC_APP_URL ||
        'https://manager.swim-partners.com'
    )
        .trim()
        .replace(/\/$/, '')
}

/**
 * コーチ用レッスン報告フォームのURLを生成
 * coachId と署名シークレットがある場合はログイン不要の署名付きワンクリックURL（/report/quick）を返す
 */
export function buildCoachReportUrl(scheduleId: string, coachId?: string | null): string {
    const appUrl = getReminderAppUrl()
    if (coachId && hasReportTokenSecret()) {
        const token = createCoachReportToken(scheduleId, coachId)
        return `${appUrl}/report/quick?t=${token}`
    }
    return `${appUrl}/coach/report?scheduleId=${scheduleId}`
}

/**
 * 対象レッスン日時からカルテ閲覧トークンの有効期限（秒）を算出
 * 原則「レッスン開始から24時間後」まで、送信時点から最低24時間・最大72時間の範囲に収める
 */
export function computeStudentViewTokenTtlSeconds(lessonStartTimeIso?: string | null): number {
    const MIN_TTL = 24 * 60 * 60 // 24時間
    const MAX_TTL = 72 * 60 * 60 // 72時間
    if (!lessonStartTimeIso) {
        return MAX_TTL
    }
    const startMs = new Date(lessonStartTimeIso).getTime()
    if (!Number.isFinite(startMs)) {
        return MAX_TTL
    }
    const expiresAtMs = startMs + 24 * 60 * 60 * 1000
    const diffSec = Math.floor((expiresAtMs - Date.now()) / 1000)
    return Math.min(MAX_TTL, Math.max(MIN_TTL, diffSec))
}

/**
 * コーチ用 生徒カルテ・レッスン履歴のURLを生成（対象生徒1名限定・最大72時間の短寿命トークン）
 */
export function buildCoachStudentUrl(
    scheduleId: string,
    coachId?: string | null,
    studentId?: string | null,
    tab?: 'chart' | 'history',
    lessonStartTimeIso?: string | null
): string {
    const appUrl = getReminderAppUrl()
    if (scheduleId && coachId && studentId && hasReportTokenSecret()) {
        const ttlSeconds = computeStudentViewTokenTtlSeconds(lessonStartTimeIso)
        const token = createCoachStudentViewToken(scheduleId, coachId, ttlSeconds)
        const tabQuery = tab === 'history' ? '&tab=history' : ''
        return `${appUrl}/report/quick/student?t=${token}${tabQuery}`
    }
    return studentId ? `${appUrl}/customers/${studentId}` : `${appUrl}/coach/schedule`
}

/**
 * コーチ用 スケジュール確認のURLを生成
 * ※ 他生徒の予定・個人情報への横断アクセスを防ぐため、全体スケジュールはログイン必須のコーチ画面へ遷移させる
 */
export function buildCoachScheduleUrl(): string {
    const appUrl = getReminderAppUrl()
    return `${appUrl}/coach/schedule`
}

/**
 * 自由記述（カルテ備考・予定メモ・カウンセリング・指導記録）から
 * システム管理行（案件ID）および意図せず混入した連絡先・住所PIIを自動除去・マスクする
 */
export function sanitizeCoachVisibleNotes(notes: string | null | undefined): string {
    if (!notes) return ''
    return notes
        .split('\n')
        .filter((line) => !line.match(/案件ID\s*[:：]/i))
        .map((line) => {
            // 住所ラベル行は丸ごとマスク
            if (/^\s*[・\-*]?\s*(?:ご)?住所\s*[:：]/.test(line)) {
                return '・住所: [住所非表示]'
            }
            return line
                // メールアドレスをマスク
                .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[メールアドレス非表示]')
                // 郵便番号（〒123-4567）をマスク
                .replace(/〒\s*\d{3}-?\d{4}[^\n]*/g, '[住所非表示]')
                // 電話番号（ハイフン・括弧・スペース区切り／0始まりの10〜11桁固定・携帯・IP電話）をマスク
                .replace(/(?<!\d)0(?:[789]0|50|[1-9]\d{0,3})[-\s()（）]?\d{1,4}[-\s()（）]?\d{3,4}(?!\d)/g, (match) => {
                    const digits = match.replace(/\D/g, '')
                    return digits.length === 10 || digits.length === 11 ? '[電話番号非表示]' : match
                })
        })
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
}

/**
 * 生年月日文字列（YYYY-MM-DD 等）から現在の満年齢を JST 基準で算出する
 */
export function computeAgeFromBirthDate(birthDateStr: string | null | undefined): number | null {
    if (!birthDateStr) return null
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDateStr.trim())
    if (!match) return null

    const birthYear = Number(match[1])
    const birthMonth = Number(match[2])
    const birthDay = Number(match[3])
    if (!Number.isFinite(birthYear) || !Number.isFinite(birthMonth) || !Number.isFinite(birthDay)) {
        return null
    }

    const nowJst = new Date(Date.now() + 9 * 60 * 60 * 1000)
    const curYear = nowJst.getUTCFullYear()
    const curMonth = nowJst.getUTCMonth() + 1
    const curDay = nowJst.getUTCDate()

    let age = curYear - birthYear
    if (curMonth < birthMonth || (curMonth === birthMonth && curDay < birthDay)) {
        age -= 1
    }
    return age >= 0 && age < 150 ? age : null
}

/**
 * 生年月日文字列（YYYY-MM-DD 等）から日本の学年目安を JST 基準で算出する（指導上の目安用・生年月日は非公開）
 */
export function computeGradeLabelFromBirthDate(birthDateStr: string | null | undefined): string | null {
    if (!birthDateStr) return null
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDateStr.trim())
    if (!match) return null

    const birthYear = Number(match[1])
    const birthMonth = Number(match[2])
    const birthDay = Number(match[3])
    if (!Number.isFinite(birthYear) || !Number.isFinite(birthMonth) || !Number.isFinite(birthDay)) {
        return null
    }

    const nowJst = new Date(Date.now() + 9 * 60 * 60 * 1000)
    const curYear = nowJst.getUTCFullYear()
    const curMonth = nowJst.getUTCMonth() + 1
    const curDay = nowJst.getUTCDate()

    let currentAcademicYear = curYear
    if (curMonth < 4 || (curMonth === 4 && curDay < 2)) {
        currentAcademicYear -= 1
    }

    let birthAcademicYear = birthYear
    if (birthMonth < 4 || (birthMonth === 4 && birthDay < 2)) {
        birthAcademicYear -= 1
    }

    const gradeScore = currentAcademicYear - birthAcademicYear - 6
    if (gradeScore < -2) return '未就学児'
    if (gradeScore === -2) return '年少'
    if (gradeScore === -1) return '年中'
    if (gradeScore === 0) return '年長'
    if (gradeScore <= 6) return `小学${gradeScore}年生`
    if (gradeScore <= 9) return `中学${gradeScore - 6}年生`
    if (gradeScore <= 12) return `高校${gradeScore - 9}年生`
    return null
}

/**
 * 2名生徒対応の表示名を組み立てる
 */
export function formatQuickStudentDisplayName(params: {
    fullName: string | null | undefined
    secondStudentName?: string | null
    attendanceType?: string | null
}): string {
    const primary = (params.fullName || '').trim() || '生徒'
    const second = (params.secondStudentName || '').trim()
    if (!second) return primary
    if (params.attendanceType === 'student2') return second
    if (params.attendanceType === 'student1') return primary
    return `${primary}・${second}`
}
