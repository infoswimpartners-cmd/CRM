import Link from 'next/link';
import { ArrowRight, Play } from 'lucide-react';
import type { PortalFormVideo, PortalHomeData } from '@/lib/member-portal-data';
import LevelProgressBar from './LevelProgressBar';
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
 * レッスンカルテ未登録時のクリーンな線画SVGアイコン
 */
function EmptyNotebookSvg() {
    return (
        <svg
            viewBox="0 0 48 48"
            fill="none"
            stroke="#0E4D64"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="w-10 h-10"
        >
            <rect x="10" y="7" width="28" height="34" rx="3" />
            <line x1="16" y1="16" x2="32" y2="16" />
            <line x1="16" y1="23" x2="32" y2="23" />
            <line x1="16" y1="30" x2="25" y2="30" />
        </svg>
    );
}

/**
 * 会員マイページ刷新版のホーム画面クライアント/プレゼンテーションビュー。
 */
export default function PortalHomeView({ data, lineLinkedJustNow = false }: PortalHomeViewProps) {
    const {
        student,
        currentLevel,
        currentSkill,
        nextSkill,
        coach,
        quota,
        latestRecord,
        latestVideos,
        officeLineUrl,
    } = data;

    const progressPercent = Math.round((Math.min(Math.max(currentLevel, 1), 20) / 20) * 100);

    return (
        <div className="space-y-6 pb-8">
            {lineLinkedJustNow && (
                <div
                    role="status"
                    className="bg-white border border-[#0E4D64] rounded-md px-4 py-3 text-[15px] leading-[1.85] tracking-[0.02em] text-[#0E4D64]"
                >
                    LINEアカウントとの連携が完了しました。
                </div>
            )}

            {/* 1. 生徒ヘッダー＆現在レベルカード */}
            <section
                aria-labelledby="student-level-heading"
                className="bg-white border border-slate-200 rounded-md p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold tracking-[0.04em] text-[#475569]">
                            現在の習得状況
                        </p>
                        <h1
                            id="student-level-heading"
                            className="member-heading text-xl sm:text-2xl font-bold text-[#0F172A] mt-1"
                        >
                            {student.full_name}
                            <span className="text-sm sm:text-base font-normal text-[#475569] ml-1.5">
                                さん
                            </span>
                        </h1>
                    </div>

                    <div className="inline-flex items-baseline gap-1.5 self-start sm:self-auto bg-[#F8FAFC] border border-slate-200 rounded-md px-4 py-2 shrink-0">
                        <span className="text-xs font-semibold text-[#475569]">現在レベル</span>
                        <span className="text-2xl font-bold text-[#0E4D64] tabular-nums ml-1">
                            Lv.{currentLevel}
                        </span>
                        <span className="text-xs font-medium text-[#475569] tabular-nums">
                            / 20
                        </span>
                    </div>
                </div>

                <div className="mt-5 pt-5 border-t border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-block px-2.5 py-0.5 rounded bg-[#F1F5F9] border border-slate-200 text-xs font-semibold text-[#0E4D64]">
                            {currentSkill.category}
                        </span>
                        <span className="text-xs font-medium text-[#475569] tabular-nums">
                            全体進捗 {progressPercent}%
                        </span>
                    </div>

                    <p className="member-heading text-lg font-bold text-[#0F172A] mt-2.5">
                        {currentSkill.title}
                    </p>

                    <LevelProgressBar currentLevel={currentLevel} className="mt-3" />

                    <div className="mt-2 flex items-center justify-between text-xs text-[#475569] tabular-nums">
                        <span>Lv.1 水慣れ</span>
                        <span>Lv.20 4泳法・発展</span>
                    </div>

                    <div className="mt-4 p-4 bg-[#F8FAFC] border border-slate-200 rounded-md">
                        <p className="text-xs font-semibold text-[#475569]">次のステップ目標</p>
                        {nextSkill ? (
                            <p className="mt-1 text-[15px] leading-[1.85] tracking-[0.02em] text-[#0F172A] font-medium tabular-nums">
                                Lv.{nextSkill.level} {nextSkill.title}
                            </p>
                        ) : (
                            <p className="mt-1 text-[15px] leading-[1.85] tracking-[0.02em] text-[#0F172A] font-medium">
                                全20段階のカリキュラムに到達しています。フォームの安定と記録向上に取り組んでいます。
                            </p>
                        )}
                    </div>

                    <div className="mt-4 flex justify-end">
                        <Link
                            href="/member/skills"
                            className="w-full sm:w-auto px-5 py-3 rounded-md bg-[#0E4D64] hover:bg-[#0B3D50] text-white text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                        >
                            <span>全20段階のスキルを見る</span>
                            <ArrowRight className="w-4 h-4 shrink-0" />
                        </Link>
                    </div>
                </div>
            </section>

            {/* 2. 今月の受講状況カード */}
            <section
                aria-labelledby="monthly-quota-heading"
                className="bg-white border border-slate-200 rounded-md p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200">
                    <h2
                        id="monthly-quota-heading"
                        className="member-heading text-base sm:text-lg font-bold text-[#0F172A]"
                    >
                        今月の受講状況
                    </h2>
                    <span className="inline-flex items-center self-start sm:self-auto px-3 py-1 rounded bg-[#F1F5F9] border border-slate-200 text-xs font-semibold text-[#0E4D64] whitespace-nowrap">
                        {quota.planName}
                    </span>
                </div>

                <div className="mt-5 bg-[#F8FAFC] border border-slate-200 rounded-md p-4 flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[#0F172A]">今月の残回数</p>
                        <p className="text-xs text-[#475569] mt-0.5 tabular-nums">
                            {quota.isSinglePlan
                                ? '都度お支払いプラン'
                                : `今月の利用可能枠 ${quota.effectiveQuota}回`}
                        </p>
                    </div>
                    <div className="text-right shrink-0">
                        <span className="text-3xl sm:text-4xl font-bold text-[#0E4D64] tabular-nums">
                            {quota.remainingSessions}
                        </span>
                        <span className="text-sm font-semibold text-[#0F172A] ml-1">回</span>
                    </div>
                </div>

                <dl className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                    <div className="border border-slate-200 rounded-md p-3.5 bg-white">
                        <dt className="text-xs text-[#475569]">消化回数</dt>
                        <dd className="mt-1 text-base sm:text-lg font-bold text-[#0F172A] tabular-nums">
                            {quota.usedSessions} 回
                        </dd>
                    </div>

                    <div className="border border-slate-200 rounded-md p-3.5 bg-white">
                        <dt className="text-xs text-[#475569]">繰越枠</dt>
                        <dd className="mt-1 text-base sm:text-lg font-bold text-[#0F172A] tabular-nums">
                            {quota.rolloverCount} 回
                        </dd>
                    </div>

                    <div className="col-span-2 sm:col-span-1 border border-slate-200 rounded-md p-3.5 bg-white">
                        <dt className="text-xs text-[#475569]">次回更新日</dt>
                        <dd className="mt-1 text-base sm:text-lg font-bold text-[#0F172A] tabular-nums">
                            {formatJapaneseDate(quota.billingCycleEnd)}
                        </dd>
                    </div>
                </dl>

                <div className="mt-4 flex justify-end">
                    <Link
                        href="/member/billing"
                        className="w-full sm:w-auto px-5 py-3 rounded-md border border-slate-200 bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#0F172A] text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                    >
                        <span>ご契約・決済手続き</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                    </Link>
                </div>
            </section>

            {/* 3. 担当コーチ＆公式LINEカード */}
            <CoachContactCard coach={coach} officeLineUrl={officeLineUrl} />

            {/* 4. 最新の3行レッスンカルテ */}
            <section
                aria-labelledby="latest-report-heading"
                className="bg-white border border-slate-200 rounded-md p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200">
                    <h2
                        id="latest-report-heading"
                        className="member-heading text-base sm:text-lg font-bold text-[#0F172A]"
                    >
                        最新の3行レッスンカルテ
                    </h2>
                    {latestRecord && (
                        <p className="text-xs sm:text-sm text-[#475569] tabular-nums">
                            {formatJapaneseDate(latestRecord.lessonDate)} ／ {latestRecord.coachName}
                        </p>
                    )}
                </div>

                {latestRecord ? (
                    <div className="mt-4 space-y-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                            {latestRecord.location && (
                                <span className="px-2.5 py-0.5 rounded bg-[#F1F5F9] border border-slate-200 text-[#475569]">
                                    場所: {latestRecord.location}
                                </span>
                            )}
                            {latestRecord.achievedLevel !== null && (
                                <span className="px-2.5 py-0.5 rounded bg-[#0E4D64] text-white font-semibold tabular-nums">
                                    Lv.{latestRecord.achievedLevel} クリア
                                </span>
                            )}
                        </div>

                        <div className="space-y-3 pt-1">
                            <div className="bg-[#F8FAFC] border border-slate-200 border-l-2 border-l-[#0E4D64] rounded-md p-4">
                                <p className="text-xs font-bold text-[#0E4D64]">今日できたこと</p>
                                <p className="mt-1 text-[15px] leading-[1.85] tracking-[0.02em] text-[#0F172A]">
                                    {latestRecord.achievedToday || '記録を整理しています。'}
                                </p>
                            </div>

                            <div className="bg-[#F8FAFC] border border-slate-200 rounded-md p-4">
                                <p className="text-xs font-bold text-[#475569]">次回の目標</p>
                                <p className="mt-1 text-[15px] leading-[1.85] tracking-[0.02em] text-[#0F172A]">
                                    {latestRecord.nextGoal || '次回レッスン時にコーチよりご案内いたします。'}
                                </p>
                            </div>

                            <div className="bg-[#F8FAFC] border border-slate-200 rounded-md p-4">
                                <p className="text-xs font-bold text-[#475569]">褒めポイント</p>
                                <p className="mt-1 text-[15px] leading-[1.85] tracking-[0.02em] text-[#0F172A]">
                                    {latestRecord.praisePoint || '最後まで丁寧に取り組みました。'}
                                </p>
                            </div>
                        </div>

                        <div className="pt-2 grid grid-cols-1 sm:flex sm:flex-row sm:justify-end items-stretch sm:items-center gap-2.5">
                            <Link
                                href={`/member/reports/${latestRecord.id}`}
                                className="w-full sm:w-auto px-4 py-2.5 rounded-md border border-slate-200 bg-white hover:bg-[#F8FAFC] text-[#0F172A] text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                            >
                                <span>この記録の詳細を見る</span>
                            </Link>
                            <Link
                                href="/member/reports"
                                className="w-full sm:w-auto px-5 py-2.5 rounded-md border border-[#0E4D64] text-[#0E4D64] hover:bg-[#0E4D64] hover:text-white text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                            >
                                <span>すべての記録・動画を見る</span>
                                <ArrowRight className="w-4 h-4 shrink-0" />
                            </Link>
                        </div>
                    </div>
                ) : (
                    <div className="mt-4 py-8 px-4 bg-[#F8FAFC] border border-slate-200 rounded-md flex flex-col items-center text-center">
                        <EmptyNotebookSvg />
                        <p className="mt-3 text-[15px] font-semibold text-[#0F172A]">
                            レッスンカルテはまだ登録されていません
                        </p>
                        <p className="mt-1.5 text-[15px] leading-[1.85] tracking-[0.02em] text-[#475569] max-w-md">
                            レッスン受講後、担当コーチがまとめた「今日できたこと」「次回の目標」「褒めポイント」がこちらに届きます。
                        </p>
                        <div className="mt-4 w-full sm:w-auto">
                            <Link
                                href="/member/reports"
                                className="w-full sm:w-auto px-5 py-2.5 rounded-md border border-slate-200 bg-white hover:bg-[#F1F5F9] text-[#0F172A] text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                            >
                                <span>すべての記録・動画を見る</span>
                                <ArrowRight className="w-4 h-4 shrink-0" />
                            </Link>
                        </div>
                    </div>
                )}
            </section>

            {/* 5. 最新のフォーム動画プレビュー */}
            <section
                aria-labelledby="latest-videos-heading"
                className="bg-white border border-slate-200 rounded-md p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200">
                    <h2
                        id="latest-videos-heading"
                        className="member-heading text-base sm:text-lg font-bold text-[#0F172A]"
                    >
                        最新のフォーム動画
                    </h2>
                    <Link
                        href="/member/reports?tab=videos"
                        className="text-sm font-semibold text-[#0E4D64] hover:underline whitespace-nowrap inline-flex items-center gap-1 self-start sm:self-auto"
                    >
                        <span>動画ライブラリへ</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                    </Link>
                </div>

                {latestVideos.length > 0 ? (
                    <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {latestVideos.slice(0, 2).map((video) => {
                            const thumbSrc = resolveVideoThumbnail(video);
                            const tagLabel = VIDEO_TAG_LABELS[video.tag] || '経過';

                            return (
                                <Link
                                    key={video.id}
                                    href="/member/reports?tab=videos"
                                    className="group block border border-slate-200 rounded-md overflow-hidden bg-[#F8FAFC] hover:border-[#0E4D64] transition-colors duration-300"
                                >
                                    <div className="relative aspect-video bg-[#F1F5F9] border-b border-slate-200 overflow-hidden flex items-center justify-center">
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
                                                className="absolute inset-0 flex items-center justify-center bg-[#0F172A]/15 group-hover:bg-[#0F172A]/25 transition-colors duration-300"
                                            >
                                                <span className="w-10 h-10 rounded-md bg-white border border-slate-200 flex items-center justify-center text-[#0E4D64]">
                                                    <Play className="w-4 h-4 fill-[#0E4D64]" />
                                                </span>
                                            </div>
                                        )}
                                    </div>

                                    <div className="p-3.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="inline-block px-2 py-0.5 rounded bg-white border border-slate-200 text-xs font-semibold text-[#0E4D64]">
                                                {tagLabel}
                                            </span>
                                            <span className="text-xs text-[#475569] tabular-nums">
                                                {formatJapaneseDate(video.recordedDate)}
                                            </span>
                                        </div>
                                        <p className="mt-2 text-[15px] font-semibold text-[#0F172A] line-clamp-2">
                                            {video.title}
                                        </p>
                                    </div>
                                </Link>
                            );
                        })}
                    </div>
                ) : (
                    <div className="mt-4 py-8 px-4 bg-[#F8FAFC] border border-slate-200 rounded-md flex flex-col items-center text-center">
                        <VideoEmptyIllustration />
                        <p className="mt-3 text-[15px] font-semibold text-[#0F172A]">
                            フォーム動画はまだ登録されていません
                        </p>
                        <p className="mt-1.5 text-[15px] leading-[1.85] tracking-[0.02em] text-[#475569] max-w-md">
                            レッスン中に撮影した泳ぎの動画やビフォー・アフターの記録が、こちらに追加されます。
                        </p>
                        <div className="mt-4 w-full sm:w-auto">
                            <Link
                                href="/member/reports?tab=videos"
                                className="w-full sm:w-auto px-5 py-2.5 rounded-md border border-slate-200 bg-white hover:bg-[#F1F5F9] text-[#0F172A] text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-300"
                            >
                                <span>フォーム動画一覧を見る</span>
                                <ArrowRight className="w-4 h-4 shrink-0" />
                            </Link>
                        </div>
                    </div>
                )}
            </section>
        </div>
    );
}
