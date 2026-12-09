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

    return (
        <div className="space-y-6 pb-8">
            {/* 戻る導線・タイトルヘッダー */}
            <header className="space-y-3">
                <Link
                    href="/member/reports"
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#64748B] hover:text-[#0E4D64] whitespace-nowrap transition-colors"
                >
                    <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>記録・動画一覧へ戻る</span>
                </Link>

                <div className="space-y-1.5">
                    <p className="text-xs font-semibold tracking-widest uppercase text-[#0E4D64]">
                        Lesson Report
                    </p>
                    <h1 className="member-heading text-xl sm:text-2xl font-bold text-[#2D3748] member-tabular tabular-nums">
                        {dateLabel} のレッスン記録
                    </h1>
                    <p className="text-sm text-[#64748B]">
                        担当: {record.coachName} コーチ
                    </p>
                </div>
            </header>

            {/* レッスン基本情報 */}
            <section
                aria-label="レッスン基本情報"
                className="bg-white border border-[#E6E2DC] rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4"
            >
                <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#F3EFEA] border border-[#E6E2DC] flex items-center justify-center shrink-0 text-[#0E4D64]">
                        <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-[#64748B]">実施日時</p>
                        <p className="text-sm font-bold text-[#2D3748] member-tabular tabular-nums">
                            {dateLabel}
                        </p>
                        {timeLabel && (
                            <p className="text-xs text-[#64748B] member-tabular tabular-nums inline-flex items-center gap-1 mt-0.5">
                                <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                {timeLabel}
                            </p>
                        )}
                    </div>
                </div>

                <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#F3EFEA] border border-[#E6E2DC] flex items-center justify-center shrink-0 text-[#0E4D64]">
                        <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-[#64748B]">レッスン場所</p>
                        <p className="text-sm font-bold text-[#2D3748]">
                            {record.location}
                        </p>
                    </div>
                </div>

                <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#F3EFEA] border border-[#E6E2DC] flex items-center justify-center shrink-0 text-[#0E4D64]">
                        <User className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-[#64748B]">担当コーチ</p>
                        <p className="text-sm font-bold text-[#2D3748]">
                            {record.coachName} コーチ
                        </p>
                    </div>
                </div>
            </section>

            {/* コーチからのご連絡（フォーム「お客様へのフィードバック」連動） */}
            <section
                aria-labelledby="coach-message-heading"
                className="bg-white border border-[#E6E2DC] rounded-2xl p-5 sm:p-6 space-y-4"
            >
                <div className="flex items-center gap-2.5 pb-3 border-b border-[#E6E2DC]">
                    <div className="w-8 h-8 rounded-xl bg-[#F3EFEA] border border-[#E6E2DC] flex items-center justify-center shrink-0 text-[#0E4D64]">
                        <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </div>
                    <div>
                        <p className="text-[11px] font-semibold tracking-widest uppercase text-[#0E4D64]">
                            Feedback
                        </p>
                        <h2
                            id="coach-message-heading"
                            className="member-heading text-base sm:text-lg font-bold text-[#2D3748]"
                        >
                            コーチからのご連絡
                        </h2>
                    </div>
                </div>

                {record.hasCoachMessage ? (
                    <div className="rounded-xl bg-[#FAF9F6] border border-[#E6E2DC] border-l-4 border-l-[#0E4D64] p-4 sm:p-5 text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#2D3748] whitespace-pre-wrap">
                        {record.coachMessage}
                    </div>
                ) : (
                    <div className="rounded-xl bg-[#FAF9F6] border border-[#E6E2DC] p-4 text-[15px] leading-[1.85] tracking-[0.02em] text-[#64748B]">
                        担当コーチからのご連絡はまだありません。
                    </div>
                )}
            </section>

            {/* レッスン動画・写真ギャラリー */}
            {mediaItems.length > 0 && (
                <section
                    aria-labelledby="lesson-media-heading"
                    className="bg-white border border-[#E6E2DC] rounded-2xl p-5 sm:p-6 space-y-4"
                >
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E6E2DC]">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-[#F3EFEA] border border-[#E6E2DC] flex items-center justify-center shrink-0 text-[#0E4D64]">
                                <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold tracking-widest uppercase text-[#0E4D64]">
                                    Form Media
                                </p>
                                <h2
                                    id="lesson-media-heading"
                                    className="member-heading text-base sm:text-lg font-bold text-[#2D3748]"
                                >
                                    フォーム動画・写真
                                </h2>
                            </div>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#F3EFEA] border border-[#E6E2DC] text-xs font-medium text-[#64748B] member-tabular tabular-nums whitespace-nowrap shrink-0">
                            {mediaItems.length}件
                        </span>
                    </div>

                    <LessonMediaGallery mediaItems={mediaItems} />
                </section>
            )}
        </div>
    );
}
