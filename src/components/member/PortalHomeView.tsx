import Link from 'next/link';
import { ArrowRight, Bell, BookOpen, MessageSquareText, Play } from 'lucide-react';
import type { PortalFormVideo, PortalHomeData } from '@/lib/member-portal-data';
import { SCHOOL_SWIMMING_GUIDELINES } from '@/lib/swim-steps-master';
import CoachContactCard from './CoachContactCard';
import { VideoEmptyIllustration } from './MemberBrandLogo';

interface PortalHomeViewProps {
    /** 会員マイページホーム画面用データ */
    data: PortalHomeData;
    /** LINEアカウント連携直後かどうか */
    lineLinkedJustNow?: boolean;
}

/**
 * 日付文字列（YYYY-MM-DD または ISO文字列）を日本語表記（YYYY年M月D日）に整形する。
 * サーバー・クライアント間のタイムゾーン差異によるハイドレーション不一致を防ぐため、文字列ベース＋JST基準で処理する。
 */
function formatJapaneseDate(dateStr: string | null | undefined): string {
    if (!dateStr) return '未設定';

    const ymdMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymdMatch) {
        const year = Number(ymdMatch[1]);
        const month = Number(ymdMatch[2]);
        const day = Number(ymdMatch[3]);
        return `${year}年${month}月${day}日`;
    }

    const parsed = new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) return dateStr;

    return new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
    }).format(parsed);
}

/**
 * フォーム動画のタグ表記を変換するマッピング
 */
const VIDEO_TAG_LABELS: Record<PortalFormVideo['tag'], string> = {
    before: 'Before',
    after: 'After',
    progress: '経過',
};

/**
 * 動画プレビュー用サムネイルURLを解決する
 */
function resolveVideoThumbnail(video: PortalFormVideo): string | null {
    if (video.thumbnailUrl) return video.thumbnailUrl;
    if (video.mediaType === 'youtube' && video.youtubeVideoId) {
        return `https://img.youtube.com/vi/${video.youtubeVideoId}/hqdefault.jpg`;
    }
    if (video.mediaType === 'image' && video.videoUrl) {
        return video.videoUrl;
    }
    return null;
}

/**
 * コーチからのご連絡未登録時のクリーンな線画SVGアイコン（LP準拠3色）
 */
function EmptyMessageSvg() {
    return (
        <svg
            viewBox="0 0 64 48"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="w-14 h-11"
        >
            <rect
                x="10"
                y="6"
                width="44"
                height="32"
                rx="8"
                fill="#FFFFFF"
                stroke="#0277B6"
                strokeWidth="1.5"
            />
            <line
                x1="18"
                y1="17"
                x2="46"
                y2="17"
                stroke="#0277B6"
                strokeWidth="1.5"
                strokeLinecap="round"
            />
            <line
                x1="18"
                y1="25"
                x2="38"
                y2="25"
                stroke="#7DD3FC"
                strokeWidth="1.8"
                strokeLinecap="round"
            />
            <path
                d="M14 43C20 41 26 41 32 43C38 45 44 45 50 43"
                stroke="#7DD3FC"
                strokeWidth="1.8"
                strokeLinecap="round"
            />
        </svg>
    );
}

/**
 * 会員マイページ刷新版のホーム画面プレゼンテーションビュー（LP準拠デザイン）。
 * 今月の受講状況・現在のStep案内・担当コーチ・コーチ報告フォーム連絡欄と連動する。
 */
export default function PortalHomeView({ data, lineLinkedJustNow = false }: PortalHomeViewProps) {
    const {
        student,
        coach,
        quota,
        latestRecord,
        latestVideos,
        stepSummary,
        studentGradeBand,
        homeMatchedGuides,
        announcements,
        unreadAnnouncementCount,
        recommendedArticles,
        officeLineUrl,
    } = data;

    const studentSchoolGuideline = studentGradeBand
        ? SCHOOL_SWIMMING_GUIDELINES.find((g) => g.id === studentGradeBand) ?? null
        : null;

    return (
        <div className="space-y-5 sm:space-y-6 pb-8">
            {lineLinkedJustNow && (
                <div
                    role="status"
                    className="bg-white border border-[#0277B6] rounded-2xl px-5 py-4 text-[15px] leading-[1.85] tracking-[0.02em] text-[#0369A1]"
                >
                    LINEアカウントとの連携が完了しました。
                </div>
            )}

            {/* 1. ウェルカムヘッダー＋水泳練習ガイド案内 */}
            <section
                aria-labelledby="member-welcome-heading"
                className="bg-white border border-[#CFE7F5] rounded-2xl p-4 sm:p-7 overflow-hidden"
            >
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold tracking-widest uppercase text-[#0369A1]">
                            Member Home
                        </p>
                        <h1
                            id="member-welcome-heading"
                            className="member-heading text-xl sm:text-2xl font-bold text-[#0F2940] mt-1"
                        >
                            {student.full_name}
                            <span className="text-sm sm:text-base font-normal text-[#4A657C] ml-1.5">
                                様
                            </span>
                        </h1>
                        <p className="mt-1.5 text-[14px] sm:text-[15px] leading-[1.8] tracking-[0.02em] text-[#4A657C]">
                            レッスンのご受講状況やコーチからのご連絡をいつでもご確認いただけます。
                        </p>
                    </div>

                    <span className="inline-flex items-center self-start sm:self-auto px-3.5 sm:px-4 py-1.5 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-xs font-semibold text-[#0369A1] whitespace-nowrap shrink-0">
                        {quota.planName}
                    </span>
                </div>

                {/* 水泳練習ガイド・学校体育の目安 案内ボックス */}
                <div className="mt-4 sm:mt-5 rounded-xl bg-[#F3FAFE] border border-[#CFE7F5] p-3.5 sm:p-5 space-y-3.5 overflow-hidden">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                        <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0277B6] text-white text-xs font-bold whitespace-nowrap">
                                    <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span>水泳練習ガイド</span>
                                </span>
                                {studentSchoolGuideline ? (
                                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-xs font-semibold text-[#0369A1] whitespace-nowrap">
                                        {studentSchoolGuideline.shortBadge} 体育目安
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-xs font-semibold text-[#0369A1] whitespace-nowrap">
                                        学校体育の目安掲載
                                    </span>
                                )}
                            </div>
                            <p className="text-[14px] sm:text-base font-bold text-[#0F2940] leading-snug">
                                {studentSchoolGuideline
                                    ? `${studentSchoolGuideline.gradeLabel}の目安：${studentSchoolGuideline.officialUnits.join('・')}`
                                    : '練習の意味・おうちでの1分練習・学校体育の目安'}
                            </p>
                            <p className="text-[11px] sm:text-xs text-[#4A657C] leading-relaxed">
                                出典：文部科学省 学習指導要領（平成29年告示）解説
                            </p>
                        </div>

                        <Link
                            href="/member/skills"
                            className="group w-full sm:w-auto min-h-[46px] px-4 sm:px-6 py-3 rounded-full bg-white hover:bg-[#E8F6FD] active:bg-[#D9F0FC] border border-[#CFE7F5] text-[#0369A1] text-xs sm:text-sm font-semibold leading-snug text-center sm:whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300 shrink-0"
                        >
                            <span>練習ガイドを見る</span>
                            <ArrowRight className="w-4 h-4 shrink-0 member-arrow-shift" />
                        </Link>
                    </div>

                    {homeMatchedGuides.length > 0 && (
                        <div className="pt-3.5 border-t border-[#CFE7F5] space-y-2.5">
                            <p className="text-xs font-bold text-[#0369A1]">
                                直近のレッスンに関連する練習
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {homeMatchedGuides.map((guide) => (
                                    <Link
                                        key={guide.stepNumber}
                                        href={`/member/skills?guide=${guide.stepNumber}`}
                                        className="group flex items-center justify-between gap-2.5 min-h-[48px] rounded-xl bg-white hover:bg-[#E8F6FD] active:bg-[#D9F0FC] border border-[#CFE7F5] px-3.5 py-3 sm:px-4 transition-colors"
                                    >
                                        <div className="min-w-0 flex-1 space-y-1">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-[11px] font-semibold text-[#0369A1]">
                                                    {guide.stageName}
                                                </span>
                                                {guide.matchedKeywords.length > 0 && (
                                                    <span className="text-[11px] text-[#4A657C] truncate">
                                                        {guide.matchedKeywords.slice(0, 2).join('・')}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs sm:text-sm font-bold text-[#0F2940] leading-snug line-clamp-2">
                                                {guide.title}
                                            </p>
                                        </div>
                                        <ArrowRight className="w-4 h-4 text-[#0369A1] shrink-0 member-arrow-shift" />
                                    </Link>
                                ))}
                            </div>
                        </div>
                    )}

                    {stepSummary.coachStepMemo && (
                        <div className="pt-3 border-t border-[#CFE7F5] text-sm text-[#0F2940] leading-[1.8]">
                            <span className="text-xs font-bold text-[#0369A1] mr-2">
                                コーチのひとこと:
                            </span>
                            <span>{stepSummary.coachStepMemo}</span>
                        </div>
                    )}
                </div>
            </section>

            {/* 1.5. 会員向けお知らせ（公開中のお知らせがある場合のみ表示） */}
            {announcements.length > 0 && (
                <section
                    aria-labelledby="home-announcements-heading"
                    className="bg-white border border-[#CFE7F5] rounded-2xl p-4 sm:p-6 space-y-3.5 overflow-hidden"
                >
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#CFE7F5]">
                        <div className="flex items-center gap-2 min-w-0">
                            <Bell className="w-4 h-4 text-[#0277B6] shrink-0" aria-hidden="true" />
                            <h2
                                id="home-announcements-heading"
                                className="member-heading text-sm sm:text-base font-bold text-[#0F2940]"
                            >
                                事務局からのお知らせ
                            </h2>
                            {unreadAnnouncementCount > 0 && (
                                <span className="px-2.5 py-0.5 rounded-full bg-[#0277B6] text-white text-[11px] font-bold member-tabular tabular-nums whitespace-nowrap">
                                    未読 {unreadAnnouncementCount}
                                </span>
                            )}
                        </div>
                        <Link
                            href="/member/news?tab=announcements"
                            className="group inline-flex items-center gap-1 min-h-[44px] -my-2 px-1 text-xs sm:text-sm font-semibold text-[#0369A1] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
                        >
                            <span>すべて見る</span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0 member-arrow-shift" />
                        </Link>
                    </div>

                    <div className="space-y-2.5">
                        {announcements.slice(0, 2).map((item) => (
                            <Link
                                key={item.id}
                                href="/member/news?tab=announcements"
                                className="flex items-center justify-between gap-3 rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] hover:border-[#0277B6] active:bg-[#E8F6FD] px-4 py-3.5 min-h-[48px] transition-colors"
                            >
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    {!item.isRead && (
                                        <span
                                            aria-label="未読"
                                            className="w-2.5 h-2.5 rounded-full bg-[#0277B6] shrink-0"
                                        />
                                    )}
                                    {item.priority === 'high' && (
                                        <span className="px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold whitespace-nowrap shrink-0">
                                            重要
                                        </span>
                                    )}
                                    <p className="text-sm font-semibold text-[#0F2940] truncate">
                                        {item.title}
                                    </p>
                                </div>
                                <span className="text-xs text-[#4A657C] member-tabular tabular-nums whitespace-nowrap shrink-0">
                                    {formatJapaneseDate(item.publishedAt)}
                                </span>
                            </Link>
                        ))}
                    </div>
                </section>
            )}

            {/* 2. 今月の受講状況カード */}
            <section
                aria-labelledby="monthly-quota-heading"
                className="bg-white border border-[#CFE7F5] rounded-2xl p-4 sm:p-7 overflow-hidden"
            >
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[#CFE7F5]">
                    <div>
                        <p className="text-xs font-semibold tracking-widest uppercase text-[#0369A1]">
                            Monthly Plan
                        </p>
                        <h2
                            id="monthly-quota-heading"
                            className="member-heading text-base sm:text-lg font-bold text-[#0F2940] mt-1"
                        >
                            今月の受講状況
                        </h2>
                    </div>
                    <span className="inline-flex items-center self-start sm:self-auto px-3.5 py-1 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-xs font-semibold text-[#0369A1] whitespace-nowrap">
                        {quota.planName}
                    </span>
                </div>

                <div className="mt-4 sm:mt-5 bg-[#F3FAFE] border border-[#CFE7F5] rounded-xl p-4 sm:p-5 flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-[#0F2940]">今月の残回数</p>
                        <p className="text-xs text-[#4A657C] mt-0.5 tabular-nums">
                            {quota.isSinglePlan
                                ? '都度お支払いプラン'
                                : `今月の利用可能枠 ${quota.effectiveQuota}回`}
                        </p>
                    </div>
                    <div className="text-right shrink-0">
                        <span className="text-3xl sm:text-4xl font-bold text-[#0277B6] tabular-nums">
                            {quota.remainingSessions}
                        </span>
                        <span className="text-sm font-semibold text-[#0F2940] ml-1">回</span>
                    </div>
                </div>

                <dl className="mt-3.5 grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                    <div className="border border-[#CFE7F5] rounded-xl px-3.5 py-3 sm:px-4 sm:py-3.5 bg-white">
                        <dt className="text-xs text-[#4A657C]">消化回数</dt>
                        <dd className="mt-1 text-base sm:text-lg font-bold text-[#0F2940] tabular-nums">
                            {quota.usedSessions} 回
                        </dd>
                    </div>

                    <div className="border border-[#CFE7F5] rounded-xl px-3.5 py-3 sm:px-4 sm:py-3.5 bg-white">
                        <dt className="text-xs text-[#4A657C]">繰越枠</dt>
                        <dd className="mt-1 text-base sm:text-lg font-bold text-[#0F2940] tabular-nums">
                            {quota.rolloverCount} 回
                        </dd>
                    </div>

                    <div className="col-span-2 sm:col-span-1 border border-[#CFE7F5] rounded-xl px-3.5 py-3 sm:px-4 sm:py-3.5 bg-white">
                        <dt className="text-xs text-[#4A657C]">次回更新日</dt>
                        <dd className="mt-1 text-base sm:text-lg font-bold text-[#0F2940] tabular-nums">
                            {formatJapaneseDate(quota.billingCycleEnd)}
                        </dd>
                    </div>
                </dl>

                <div className="mt-4 sm:mt-5 flex justify-end">
                    <Link
                        href="/member/billing"
                        className="group w-full sm:w-auto min-h-[46px] px-4 sm:px-6 py-3 rounded-full border border-[#CFE7F5] bg-[#F3FAFE] hover:bg-[#E8F6FD] active:bg-[#D9F0FC] text-[#0F2940] text-xs sm:text-sm font-semibold leading-snug text-center sm:whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                    >
                        <span>ご契約・決済手続き</span>
                        <ArrowRight className="w-4 h-4 shrink-0 member-arrow-shift" />
                    </Link>
                </div>
            </section>

            {/* 3. 担当コーチ＆公式LINEカード */}
            <CoachContactCard coach={coach} officeLineUrl={officeLineUrl} />

            {/* 4. コーチからのご連絡（コーチ報告フォーム連動） */}
            <section
                aria-labelledby="latest-report-heading"
                className="bg-white border border-[#CFE7F5] rounded-2xl p-4 sm:p-7 overflow-hidden"
            >
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[#CFE7F5]">
                    <div>
                        <p className="text-xs font-semibold tracking-widest uppercase text-[#0369A1]">
                            Feedback
                        </p>
                        <h2
                            id="latest-report-heading"
                            className="member-heading text-base sm:text-lg font-bold text-[#0F2940] mt-1"
                        >
                            コーチからのご連絡
                        </h2>
                    </div>
                    {latestRecord && (
                        <p className="text-xs sm:text-sm text-[#4A657C] tabular-nums">
                            {formatJapaneseDate(latestRecord.lessonDate)} ／ {latestRecord.coachName}
                        </p>
                    )}
                </div>

                {latestRecord ? (
                    <div className="mt-5 space-y-4">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#4A657C]">
                            {latestRecord.location && (
                                <span className="px-3.5 py-1 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-[#0F2940]">
                                    場所: {latestRecord.location}
                                </span>
                            )}
                            {latestRecord.mediaCount > 0 && (
                                <span className="px-3.5 py-1 rounded-full bg-[#F3FAFE] border border-[#CFE7F5] text-[#0369A1] font-semibold tabular-nums">
                                    動画・写真 {latestRecord.mediaCount}件
                                </span>
                            )}
                        </div>

                        <div className="member-accent-box bg-[#F3FAFE] border border-[#CFE7F5]">
                            <div className="flex items-center gap-2 text-xs font-bold text-[#0369A1] mb-2">
                                <MessageSquareText className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>お客様へのフィードバック</span>
                            </div>
                            {latestRecord.coachMessage ? (
                                <p className="whitespace-pre-wrap text-[14px] sm:text-[15px] leading-[1.8] tracking-[0.02em] text-[#0F2940]">
                                    {latestRecord.coachMessage}
                                </p>
                            ) : (
                                <p className="text-[14px] sm:text-[15px] leading-[1.8] tracking-[0.02em] text-[#4A657C]">
                                    このレッスンの受講記録が登録されています。詳細は下のボタンからご確認いただけます。
                                </p>
                            )}
                        </div>

                        <div className="pt-1 grid grid-cols-1 sm:flex sm:flex-row sm:justify-end items-stretch sm:items-center gap-2.5">
                            <Link
                                href={`/member/reports/${latestRecord.id}`}
                                className="w-full sm:w-auto min-h-[46px] px-4 sm:px-5 py-3 rounded-full border border-[#CFE7F5] bg-white hover:bg-[#F3FAFE] active:bg-[#E8F6FD] text-[#0F2940] text-xs sm:text-sm font-semibold leading-snug text-center sm:whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                            >
                                <span>この記録の詳細を見る</span>
                            </Link>
                            <Link
                                href="/member/reports"
                                className="group w-full sm:w-auto min-h-[46px] px-4 sm:px-6 py-3 rounded-full bg-[#0277B6] hover:bg-[#036096] active:opacity-90 text-white text-xs sm:text-sm font-semibold leading-snug text-center sm:whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                            >
                                <span>すべての記録・動画を見る</span>
                                <ArrowRight className="w-4 h-4 shrink-0 member-arrow-shift" />
                            </Link>
                        </div>
                    </div>
                ) : (
                    <div className="mt-4 sm:mt-5 py-7 px-4 sm:py-8 sm:px-5 bg-[#F3FAFE] border border-[#CFE7F5] rounded-xl flex flex-col items-center text-center">
                        <EmptyMessageSvg />
                        <p className="mt-3 text-[15px] font-semibold text-[#0F2940]">
                            コーチからのご連絡はまだ届いていません
                        </p>
                        <p className="mt-1.5 text-[14px] sm:text-[15px] leading-[1.8] tracking-[0.02em] text-[#4A657C] max-w-md">
                            レッスン終了後、担当コーチがフォームから入力したお客様向けメッセージがこちらに表示されます。
                        </p>
                        <div className="mt-4 w-full sm:w-auto">
                            <Link
                                href="/member/reports"
                                className="group w-full sm:w-auto min-h-[46px] px-4 sm:px-6 py-3 rounded-full border border-[#CFE7F5] bg-white hover:bg-[#E8F6FD] active:bg-[#D9F0FC] text-[#0F2940] text-xs sm:text-sm font-semibold leading-snug text-center sm:whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                            >
                                <span>記録・動画一覧を見る</span>
                                <ArrowRight className="w-4 h-4 shrink-0 member-arrow-shift" />
                            </Link>
                        </div>
                    </div>
                )}
            </section>

            {/* 5. 最新のフォーム動画プレビュー */}
            <section
                aria-labelledby="latest-videos-heading"
                className="bg-white border border-[#CFE7F5] rounded-2xl p-4 sm:p-7 overflow-hidden"
            >
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[#CFE7F5]">
                    <div>
                        <p className="text-xs font-semibold tracking-widest uppercase text-[#0369A1]">
                            Form Videos
                        </p>
                        <h2
                            id="latest-videos-heading"
                            className="member-heading text-base sm:text-lg font-bold text-[#0F2940] mt-1"
                        >
                            最新のフォーム動画
                        </h2>
                    </div>
                    <Link
                        href="/member/reports?tab=videos"
                        className="group text-sm font-semibold text-[#0369A1] hover:underline underline-offset-4 whitespace-nowrap inline-flex items-center gap-1 self-start sm:self-auto min-h-[44px] -my-2"
                    >
                        <span>動画ライブラリへ</span>
                        <ArrowRight className="w-4 h-4 shrink-0 member-arrow-shift" />
                    </Link>
                </div>

                {latestVideos.length > 0 ? (
                    <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {latestVideos.slice(0, 2).map((video) => {
                            const thumbSrc = resolveVideoThumbnail(video);
                            const tagLabel = VIDEO_TAG_LABELS[video.tag] || '経過';

                            return (
                                <Link
                                    key={video.id}
                                    href="/member/reports?tab=videos"
                                    className="member-card-hover group block border border-[#CFE7F5] rounded-2xl overflow-hidden bg-[#F3FAFE]"
                                >
                                    <div className="relative aspect-video bg-[#E8F6FD] border-b border-[#CFE7F5] overflow-hidden flex items-center justify-center">
                                        {thumbSrc ? (
                                            <img
                                                src={thumbSrc}
                                                alt={video.title}
                                                className="w-full h-full object-cover"
                                            />
                                        ) : (
                                            <VideoEmptyIllustration />
                                        )}

                                        {video.mediaType !== 'image' && (
                                            <div
                                                aria-hidden="true"
                                                className="absolute inset-0 flex items-center justify-center bg-[#0F2940]/15 group-hover:bg-[#0F2940]/25 transition-colors duration-300"
                                            >
                                                <span className="w-12 h-12 rounded-full bg-white border border-[#CFE7F5] flex items-center justify-center text-[#0277B6]">
                                                    <Play className="w-4 h-4 fill-[#0277B6]" />
                                                </span>
                                            </div>
                                        )}
                                    </div>

                                    <div className="p-4 sm:p-5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="inline-block px-3.5 py-1 rounded-full bg-white border border-[#CFE7F5] text-xs font-semibold text-[#0369A1]">
                                                {tagLabel}
                                            </span>
                                            <span className="text-xs text-[#4A657C] tabular-nums">
                                                {formatJapaneseDate(video.recordedDate)}
                                            </span>
                                        </div>
                                        <p className="mt-2.5 text-[15px] font-semibold text-[#0F2940] line-clamp-2">
                                            {video.title}
                                        </p>
                                    </div>
                                </Link>
                            );
                        })}
                    </div>
                ) : (
                    <div className="mt-4 sm:mt-5 py-7 px-4 sm:py-8 sm:px-5 bg-[#F3FAFE] border border-[#CFE7F5] rounded-xl flex flex-col items-center text-center">
                        <VideoEmptyIllustration />
                        <p className="mt-3 text-[15px] font-semibold text-[#0F2940]">
                            フォーム動画はまだ登録されていません
                        </p>
                        <p className="mt-1.5 text-[14px] sm:text-[15px] leading-[1.8] tracking-[0.02em] text-[#4A657C] max-w-md">
                            レッスン中に撮影した泳ぎの動画やビフォー・アフターの記録が、こちらに追加されます。
                        </p>
                        <div className="mt-4 w-full sm:w-auto">
                            <Link
                                href="/member/reports?tab=videos"
                                className="group w-full sm:w-auto min-h-[46px] px-4 sm:px-6 py-3 rounded-full border border-[#CFE7F5] bg-white hover:bg-[#E8F6FD] active:bg-[#D9F0FC] text-[#0F2940] text-xs sm:text-sm font-semibold leading-snug text-center sm:whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                            >
                                <span>フォーム動画一覧を見る</span>
                                <ArrowRight className="w-4 h-4 shrink-0 member-arrow-shift" />
                            </Link>
                        </div>
                    </div>
                )}
            </section>

            {/* 6. あなたへのおすすめ記事（ホームページ連動・顧客属性パーソナライズ） */}
            {recommendedArticles.length > 0 && (
                <section
                    aria-labelledby="recommended-articles-heading"
                    className="bg-white border border-[#CFE7F5] rounded-2xl p-4 sm:p-7 space-y-5 overflow-hidden"
                >
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[#CFE7F5]">
                        <div>
                            <p className="text-xs font-semibold tracking-widest uppercase text-[#0369A1]">
                                Recommended Articles
                            </p>
                            <h2
                                id="recommended-articles-heading"
                                className="member-heading text-base sm:text-lg font-bold text-[#0F2940] mt-1"
                            >
                                あなたへのおすすめ記事
                            </h2>
                        </div>
                        <Link
                            href="/member/news"
                            className="group text-sm font-semibold text-[#0369A1] hover:underline underline-offset-4 whitespace-nowrap inline-flex items-center gap-1 self-start sm:self-auto min-h-[44px] -my-2"
                        >
                            <span>すべての記事を見る</span>
                            <ArrowRight className="w-4 h-4 shrink-0 member-arrow-shift" />
                        </Link>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        {recommendedArticles.slice(0, 3).map((article) => (
                            <Link
                                key={article.id}
                                href={`/member/articles/${article.slug}`}
                                className="member-card-hover group rounded-2xl border border-[#CFE7F5] bg-[#F3FAFE] p-5 flex flex-col justify-between gap-3.5"
                            >
                                <div className="space-y-2.5">
                                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#CFE7F5] text-[11px] font-semibold text-[#0369A1]">
                                        <BookOpen className="w-3 h-3 shrink-0" aria-hidden="true" />
                                        <span>{article.recommendReason || article.categoryLabel}</span>
                                    </span>
                                    <h3 className="member-heading text-sm font-bold text-[#0F2940] line-clamp-3 leading-relaxed">
                                        {article.title}
                                    </h3>
                                </div>

                                <div className="pt-2.5 border-t border-[#CFE7F5] flex items-center justify-between gap-2 text-xs font-semibold text-[#0369A1]">
                                    <span>記事を読む</span>
                                    <ArrowRight className="w-3.5 h-3.5 shrink-0 member-arrow-shift" />
                                </div>
                            </Link>
                        ))}
                    </div>
                </section>
            )}
        </div>
    );
}
