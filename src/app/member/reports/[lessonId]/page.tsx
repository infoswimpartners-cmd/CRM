import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Calendar, Clock, FileText, MapPin, Play, User } from 'lucide-react';
import { getCachedMemberData } from '@/lib/member-data';
import { getMemberRecordDetail } from '@/lib/member-portal-data';
import { LessonMediaGallery } from './_components/LessonMediaGallery';

/**
 * JST基準でレッスン日時を整形する
 */
function formatLessonDateTime(isoStr: string): { dateLabel: string; timeLabel: string } {
    const date = new Date(isoStr);
    if (Number.isNaN(date.getTime())) {
        return { dateLabel: isoStr, timeLabel: '' };
    }

    const dateLabel = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        weekday: 'short',
    }).format(date);

    const timeLabel = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(date);

    return { dateLabel, timeLabel };
}

export default async function ReportDetailPage({
    params,
}: {
    params: Promise<{ lessonId: string }>;
}) {
    // 1. 必ずログインセッションと会員情報を取得する
    const { user, student } = await getCachedMemberData();

    if (!user) {
        redirect('/member/login');
    }

    if (!student) {
        notFound();
    }

    // 2. student.id と lessonId で所有者検証を行い、他生徒のレポートは404拒否する
    const { lessonId } = await params;
    const detail = await getMemberRecordDetail(student.id, lessonId);

    if (!detail) {
        notFound();
    }

    const { record, mediaItems } = detail;
    const { dateLabel, timeLabel } = formatLessonDateTime(record.lessonDate);

    // 補足コメントや実施メニューのうち、3行カルテに重複しない内容のみ補足表示する
    const showMenuSection = Boolean(
        record.rawMenuDescription && record.rawMenuDescription.trim() !== record.achievedToday.trim()
    );
    const showCoachCommentSection = Boolean(
        record.rawCoachComment &&
            record.rawCoachComment.trim() !== record.achievedToday.trim() &&
            record.rawCoachComment.trim() !== (record.rawMenuDescription || '').trim()
    );

    return (
        <div className="space-y-6 pb-8">
            {/* 戻る導線・タイトルヘッダー */}
            <header className="space-y-3">
                <Link
                    href="/member/reports"
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#475569] hover:text-[#0E4D64] whitespace-nowrap transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>記録・動画一覧へ戻る</span>
                </Link>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                        <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#0F172A] member-tabular tabular-nums">
                            {dateLabel} のレッスンカルテ
                        </h1>
                        <p className="text-sm text-[#475569] mt-1">
                            担当: {record.coachName} コーチ
                        </p>
                    </div>

                    {record.achievedLevel !== null && (
                        <span className="self-start sm:self-auto inline-flex items-center px-3 py-1 rounded bg-[#0E4D64] text-white text-xs sm:text-sm font-bold member-tabular tabular-nums whitespace-nowrap shrink-0">
                            Lv.{record.achievedLevel} クリア
                        </span>
                    )}
                </div>
            </header>

            {/* レッスン基本情報 */}
            <section
                aria-label="レッスン基本情報"
                className="bg-white border border-slate-200 rounded-md p-5 grid grid-cols-1 sm:grid-cols-3 gap-4"
            >
                <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-md bg-[#F8FAFC] border border-slate-200 flex items-center justify-center shrink-0 text-[#0E4D64]">
                        <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-[#475569]">実施日時</p>
                        <p className="text-sm font-bold text-[#0F172A] member-tabular tabular-nums">
                            {dateLabel}
                        </p>
                        {timeLabel && (
                            <p className="text-xs text-[#475569] member-tabular tabular-nums inline-flex items-center gap-1 mt-0.5">
                                <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                {timeLabel}
                            </p>
                        )}
                    </div>
                </div>

                <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-md bg-[#F8FAFC] border border-slate-200 flex items-center justify-center shrink-0 text-[#0E4D64]">
                        <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-[#475569]">レッスン場所</p>
                        <p className="text-sm font-bold text-[#0F172A]">
                            {record.location}
                        </p>
                    </div>
                </div>

                <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-md bg-[#F8FAFC] border border-slate-200 flex items-center justify-center shrink-0 text-[#0E4D64]">
                        <User className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-[#475569]">担当コーチ</p>
                        <p className="text-sm font-bold text-[#0F172A]">
                            {record.coachName} コーチ
                        </p>
                    </div>
                </div>
            </section>

            {/* 3行レッスンカルテ */}
            <section
                aria-labelledby="three-line-karte-heading"
                className="bg-white border border-slate-200 rounded-md p-5 sm:p-6 space-y-4"
            >
                <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
                    <FileText className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                    <h2
                        id="three-line-karte-heading"
                        className="member-heading text-base sm:text-lg font-bold text-[#0F172A]"
                    >
                        3行レッスンカルテ
                    </h2>
                </div>

                <dl className="space-y-3">
                    <div className="rounded-md bg-[#F8FAFC] border border-slate-200 p-4">
                        <dt className="text-xs font-bold text-[#0E4D64]">今日できたこと</dt>
                        <dd className="mt-1.5 text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#0F172A] whitespace-pre-wrap">
                            {record.achievedToday || 'まだ記録はありません。'}
                        </dd>
                    </div>

                    <div className="rounded-md bg-[#F8FAFC] border border-slate-200 p-4">
                        <dt className="text-xs font-bold text-[#0E4D64]">次回の目標</dt>
                        <dd className="mt-1.5 text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#0F172A] whitespace-pre-wrap">
                            {record.nextGoal || 'まだ記録はありません。'}
                        </dd>
                    </div>

                    <div className="rounded-md bg-[#F8FAFC] border border-slate-200 p-4">
                        <dt className="text-xs font-bold text-[#0E4D64]">褒めポイント</dt>
                        <dd className="mt-1.5 text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#0F172A] whitespace-pre-wrap">
                            {record.praisePoint || 'まだ記録はありません。'}
                        </dd>
                    </div>
                </dl>

                {/* 実施メニュー（補足） */}
                {showMenuSection && (
                    <div className="pt-4 border-t border-slate-200 space-y-2">
                        <h3 className="text-xs font-bold text-[#475569]">実施メニュー</h3>
                        <div className="rounded-md bg-[#F1F5F9] border border-slate-200 p-4 text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#0F172A] whitespace-pre-wrap">
                            {record.rawMenuDescription}
                        </div>
                    </div>
                )}

                {/* コーチコメント（補足） */}
                {showCoachCommentSection && (
                    <div className="pt-4 border-t border-slate-200 space-y-2">
                        <h3 className="text-xs font-bold text-[#475569]">コーチからのコメント</h3>
                        <div className="rounded-md bg-[#F1F5F9] border border-slate-200 p-4 text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#0F172A] whitespace-pre-wrap">
                            {record.rawCoachComment}
                        </div>
                    </div>
                )}
            </section>

            {/* レッスン動画・写真ギャラリー */}
            {mediaItems.length > 0 && (
                <section
                    aria-labelledby="lesson-media-heading"
                    className="bg-white border border-slate-200 rounded-md p-5 sm:p-6 space-y-4"
                >
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
                        <div className="flex items-center gap-2 min-w-0">
                            <Play className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                            <h2
                                id="lesson-media-heading"
                                className="member-heading text-base sm:text-lg font-bold text-[#0F172A]"
                            >
                                フォーム動画・写真
                            </h2>
                        </div>
                        <span className="text-xs font-medium text-[#475569] member-tabular tabular-nums whitespace-nowrap shrink-0">
                            {mediaItems.length}件
                        </span>
                    </div>

                    <LessonMediaGallery mediaItems={mediaItems} />
                </section>
            )}
        </div>
    );
}
