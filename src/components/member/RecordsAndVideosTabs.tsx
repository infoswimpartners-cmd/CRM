'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
    ArrowRight,
    Calendar,
    ChevronLeft,
    ChevronRight,
    ExternalLink,
    FileText,
    Film,
    Image as ImageIcon,
    MapPin,
    Play,
    User,
    X,
} from 'lucide-react';
import type { PortalFormVideo, PortalLessonRecord } from '@/lib/member-portal-data';
import { VideoEmptyIllustration } from './MemberBrandLogo';

interface RecordsAndVideosTabsProps {
    /** 3行レッスンカルテ一覧 */
    records: PortalLessonRecord[];
    /** フォーム動画・写真ライブラリ一覧 */
    videos: PortalFormVideo[];
    /** URLクエリに基づく初期アクティブタブ */
    initialTab?: 'records' | 'videos';
}

type ActiveTab = 'records' | 'videos';
type VideoTagFilter = 'all' | 'before' | 'after' | 'progress';

const VIDEO_FILTER_OPTIONS: ReadonlyArray<{ value: VideoTagFilter; label: string }> = [
    { value: 'all', label: 'すべて' },
    { value: 'before', label: 'Before' },
    { value: 'after', label: 'After' },
    { value: 'progress', label: '経過' },
];

const TAG_LABEL_MAP: Record<PortalFormVideo['tag'], string> = {
    before: 'Before',
    after: 'After',
    progress: '経過',
};

/**
 * 日付文字列をJST基準の日本語表記（YYYY年M月D日 (曜)）へ整形する
 */
function formatRecordDate(dateStr: string): string {
    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) return dateStr;

    return new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        weekday: 'short',
    }).format(date);
}

/**
 * カルテ未登録時用のクリーンな線画SVGプレースホルダー
 */
function RecordEmptyIllustration() {
    return (
        <svg
            viewBox="0 0 120 80"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="w-24 h-16 text-[#0E4D64] mx-auto"
        >
            <rect
                x="26"
                y="10"
                width="68"
                height="60"
                rx="6"
                fill="#F8FAFC"
                stroke="#CBD5E1"
                strokeWidth="1.5"
            />
            <line x1="38" y1="26" x2="82" y2="26" stroke="#0E4D64" strokeWidth="1.75" strokeLinecap="round" />
            <line x1="38" y1="38" x2="82" y2="38" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="38" y1="50" x2="66" y2="50" stroke="#94A3B8" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
    );
}

/**
 * 動画・写真サムネイルURLを解決する
 */
function resolveThumbnailUrl(video: PortalFormVideo): string | null {
    if (video.thumbnailUrl) return video.thumbnailUrl;
    if (video.mediaType === 'youtube' && video.youtubeVideoId) {
        return `https://img.youtube.com/vi/${video.youtubeVideoId}/mqdefault.jpg`;
    }
    if (video.mediaType === 'image' && video.videoUrl) {
        return video.videoUrl;
    }
    return null;
}

/**
 * 「3行レッスンカルテ」と「フォーム動画ライブラリ」の2タブ切り替え画面
 */
export default function RecordsAndVideosTabs({
    records,
    videos,
    initialTab = 'records',
}: RecordsAndVideosTabsProps) {
    const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab);
    const [videoFilter, setVideoFilter] = useState<VideoTagFilter>('all');
    const [selectedVideoIndex, setSelectedVideoIndex] = useState<number | null>(null);

    // タブスライドインジケーター計測用
    const tabListRef = useRef<HTMLDivElement | null>(null);
    const recordsTabRef = useRef<HTMLButtonElement | null>(null);
    const videosTabRef = useRef<HTMLButtonElement | null>(null);
    const [indicatorStyle, setIndicatorStyle] = useState<{ left: number; width: number }>({
        left: 0,
        width: 0,
    });

    const updateIndicator = useCallback(() => {
        const target = activeTab === 'records' ? recordsTabRef.current : videosTabRef.current;
        if (!target) return;
        setIndicatorStyle({
            left: target.offsetLeft,
            width: target.offsetWidth,
        });
    }, [activeTab]);

    useEffect(() => {
        updateIndicator();
        const container = tabListRef.current;
        if (!container || typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', updateIndicator);
            return () => window.removeEventListener('resize', updateIndicator);
        }
        const observer = new ResizeObserver(() => updateIndicator());
        observer.observe(container);
        return () => observer.disconnect();
    }, [updateIndicator]);

    // 初期タブpropが変化した場合に追従する
    useEffect(() => {
        setActiveTab(initialTab);
    }, [initialTab]);

    const filteredVideos =
        videoFilter === 'all' ? videos : videos.filter((video) => video.tag === videoFilter);

    const selectedVideo =
        selectedVideoIndex !== null ? filteredVideos[selectedVideoIndex] ?? null : null;

    // モーダル表示中のキーボード操作（Escape / 左右キー）
    useEffect(() => {
        if (selectedVideoIndex === null) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setSelectedVideoIndex(null);
            } else if (event.key === 'ArrowLeft' && filteredVideos.length > 1) {
                setSelectedVideoIndex((prev) =>
                    prev === null ? null : (prev - 1 + filteredVideos.length) % filteredVideos.length
                );
            } else if (event.key === 'ArrowRight' && filteredVideos.length > 1) {
                setSelectedVideoIndex((prev) =>
                    prev === null ? null : (prev + 1) % filteredVideos.length
                );
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [selectedVideoIndex, filteredVideos.length]);

    const handleTabChange = (nextTab: ActiveTab) => {
        setActiveTab(nextTab);
        setSelectedVideoIndex(null);
        // URLクエリを履歴汚染なしで同期する
        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (nextTab === 'videos') {
                url.searchParams.set('tab', 'videos');
            } else {
                url.searchParams.delete('tab');
            }
            window.history.replaceState(null, '', url.toString());
        }
    };

    const handleFilterChange = (nextFilter: VideoTagFilter) => {
        setVideoFilter(nextFilter);
        setSelectedVideoIndex(null);
    };

    return (
        <div className="space-y-6">
            {/* タブ切り替えヘッダー（スライドインジケーター付き） */}
            <div className="bg-white border border-slate-200 rounded-md p-1">
                <div
                    ref={tabListRef}
                    role="tablist"
                    aria-label="記録と動画の切り替え"
                    className="relative grid grid-cols-2"
                >
                    {/* スライドインジケーターバー */}
                    {indicatorStyle.width > 0 && (
                        <span
                            aria-hidden="true"
                            className="member-tab-indicator pointer-events-none absolute bottom-0 left-0 h-[2.5px] bg-[#0E4D64] rounded"
                            style={{
                                width: `${indicatorStyle.width}px`,
                                transform: `translateX(${indicatorStyle.left}px)`,
                            }}
                        />
                    )}

                    <button
                        ref={recordsTabRef}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'records'}
                        id="tab-records"
                        aria-controls="panel-records"
                        onClick={() => handleTabChange('records')}
                        className={`min-w-0 overflow-hidden flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2.5 sm:py-3 px-2 sm:px-4 rounded transition-colors duration-300 ${
                            activeTab === 'records'
                                ? 'text-[#0E4D64] bg-[#F8FAFC]'
                                : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                    >
                        <span className="inline-flex items-center gap-1.5 sm:contents">
                            <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="sm:order-3 member-tabular tabular-nums text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569] border border-slate-200 leading-none shrink-0">
                                {records.length}
                            </span>
                        </span>
                        <span className="sm:order-2 text-[11px] sm:text-sm font-bold whitespace-nowrap leading-tight">
                            3行レッスンカルテ
                        </span>
                    </button>

                    <button
                        ref={videosTabRef}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'videos'}
                        id="tab-videos"
                        aria-controls="panel-videos"
                        onClick={() => handleTabChange('videos')}
                        className={`min-w-0 overflow-hidden flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2.5 sm:py-3 px-2 sm:px-4 rounded transition-colors duration-300 ${
                            activeTab === 'videos'
                                ? 'text-[#0E4D64] bg-[#F8FAFC]'
                                : 'text-[#475569] hover:text-[#0F172A]'
                        }`}
                    >
                        <span className="inline-flex items-center gap-1.5 sm:contents">
                            <Film className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="sm:order-3 member-tabular tabular-nums text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569] border border-slate-200 leading-none shrink-0">
                                {videos.length}
                            </span>
                        </span>
                        <span className="sm:order-2 text-[11px] sm:text-sm font-bold whitespace-nowrap leading-tight">
                            フォーム動画ライブラリ
                        </span>
                    </button>
                </div>
            </div>

            {/* 1. 3行レッスンカルテタブ */}
            {activeTab === 'records' && (
                <section
                    id="panel-records"
                    role="tabpanel"
                    aria-labelledby="tab-records"
                    className="space-y-4"
                >
                    {records.length > 0 ? (
                        records.map((record) => {
                            const hasAnyThreeLines = Boolean(
                                record.achievedToday || record.nextGoal || record.praisePoint
                            );

                            return (
                                <article
                                    key={record.id}
                                    className="bg-white border border-slate-200 rounded-md p-5 sm:p-6 space-y-4 transition-colors duration-300 hover:border-slate-300"
                                >
                                    {/* カード上部メタ情報 */}
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-200">
                                        <div className="min-w-0 flex-1 space-y-1.5">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="inline-flex items-center gap-1.5 text-sm sm:text-base font-bold text-[#0F172A] member-tabular tabular-nums">
                                                    <Calendar className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                                                    {formatRecordDate(record.lessonDate)}
                                                </span>
                                                {record.achievedLevel !== null && (
                                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded bg-[#0E4D64] text-white text-xs font-bold member-tabular tabular-nums whitespace-nowrap">
                                                        Lv.{record.achievedLevel} クリア
                                                    </span>
                                                )}
                                                {record.mediaCount > 0 && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F1F5F9] border border-slate-200 text-xs font-medium text-[#475569] member-tabular tabular-nums whitespace-nowrap">
                                                        <Play className="w-3 h-3 text-[#0E4D64] shrink-0" aria-hidden="true" />
                                                        動画・写真 {record.mediaCount}件
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-[#475569]">
                                                <span className="inline-flex items-center gap-1.5">
                                                    <User className="w-3.5 h-3.5 text-[#475569] shrink-0" aria-hidden="true" />
                                                    {record.coachName} コーチ
                                                </span>
                                                <span className="inline-flex items-center gap-1.5">
                                                    <MapPin className="w-3.5 h-3.5 text-[#475569] shrink-0" aria-hidden="true" />
                                                    {record.location}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* 3行カルテ本体 */}
                                    {hasAnyThreeLines ? (
                                        <dl className="grid grid-cols-1 gap-3">
                                            <div className="rounded-md bg-[#F8FAFC] border border-slate-200 p-3.5">
                                                <dt className="text-xs font-bold text-[#0E4D64]">
                                                    今日できたこと
                                                </dt>
                                                <dd className="mt-1 text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#0F172A] whitespace-pre-wrap">
                                                    {record.achievedToday || 'コーチ記録を確認してください'}
                                                </dd>
                                            </div>

                                            <div className="rounded-md bg-[#F8FAFC] border border-slate-200 p-3.5">
                                                <dt className="text-xs font-bold text-[#0E4D64]">
                                                    次回の目標
                                                </dt>
                                                <dd className="mt-1 text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#0F172A] whitespace-pre-wrap">
                                                    {record.nextGoal || '次回レッスンで目標を設定します'}
                                                </dd>
                                            </div>

                                            <div className="rounded-md bg-[#F8FAFC] border border-slate-200 p-3.5">
                                                <dt className="text-xs font-bold text-[#0E4D64]">
                                                    褒めポイント
                                                </dt>
                                                <dd className="mt-1 text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#0F172A] whitespace-pre-wrap">
                                                    {record.praisePoint || '丁寧に取り組めました'}
                                                </dd>
                                            </div>
                                        </dl>
                                    ) : (
                                        <p className="text-[15px] sm:text-base leading-[1.85] tracking-[0.02em] text-[#475569]">
                                            レッスン詳細ページから実施内容とメディアをご確認いただけます。
                                        </p>
                                    )}

                                    {/* 詳細ページへの導線 */}
                                    <div className="pt-1 flex justify-end">
                                        <Link
                                            href={`/member/reports/${record.id}`}
                                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md border border-slate-200 bg-white hover:bg-[#F1F5F9] text-xs sm:text-sm font-bold text-[#0E4D64] whitespace-nowrap transition-colors duration-300"
                                        >
                                            <span>カルテ詳細・動画を見る</span>
                                            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                                        </Link>
                                    </div>
                                </article>
                            );
                        })
                    ) : (
                        <div className="bg-white border border-slate-200 rounded-md p-8 sm:p-12 text-center space-y-4">
                            <RecordEmptyIllustration />
                            <div className="space-y-1.5">
                                <h2 className="member-heading text-lg font-bold text-[#0F172A]">
                                    まだレッスン記録はありません
                                </h2>
                                <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#475569]">
                                    レッスン終了後、担当コーチが3行レッスンカルテを作成します。
                                </p>
                            </div>
                        </div>
                    )}
                </section>
            )}

            {/* 2. フォーム動画ライブラリタブ */}
            {activeTab === 'videos' && (
                <section
                    id="panel-videos"
                    role="tabpanel"
                    aria-labelledby="tab-videos"
                    className="space-y-4"
                >
                    {/* タグフィルタ（スマホ横1行スクロール対応） */}
                    <div
                        role="group"
                        aria-label="フォーム動画タグフィルタ"
                        className="flex items-center gap-2 overflow-x-auto pb-1"
                    >
                        {VIDEO_FILTER_OPTIONS.map((option) => {
                            const isSelected = videoFilter === option.value;
                            const count =
                                option.value === 'all'
                                    ? videos.length
                                    : videos.filter((v) => v.tag === option.value).length;

                            return (
                                <button
                                    key={option.value}
                                    type="button"
                                    onClick={() => handleFilterChange(option.value)}
                                    aria-pressed={isSelected}
                                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors duration-300 ${
                                        isSelected
                                            ? 'bg-[#0E4D64] border-[#0E4D64] text-white'
                                            : 'bg-white border-slate-200 text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                                    }`}
                                >
                                    <span>{option.label}</span>
                                    <span
                                        className={`member-tabular tabular-nums text-[11px] px-1.5 py-0.5 rounded ${
                                            isSelected
                                                ? 'bg-white/15 text-white'
                                                : 'bg-[#F1F5F9] text-[#475569]'
                                        }`}
                                    >
                                        {count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {/* 動画・写真グリッド */}
                    {filteredVideos.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {filteredVideos.map((video, index) => {
                                const thumbUrl = resolveThumbnailUrl(video);
                                const isPlayableVideo =
                                    video.mediaType === 'youtube' || video.mediaType === 'video';

                                return (
                                    <article
                                        key={video.id}
                                        className="bg-white border border-slate-200 rounded-md overflow-hidden flex flex-col"
                                    >
                                        {/* サムネイルプレビューボタン */}
                                        <button
                                            type="button"
                                            onClick={() => setSelectedVideoIndex(index)}
                                            aria-label={`${video.title} を再生・拡大表示`}
                                            className="relative aspect-video w-full bg-[#0F172A] overflow-hidden group text-left"
                                        >
                                            {thumbUrl ? (
                                                <img
                                                    src={thumbUrl}
                                                    alt={video.title}
                                                    className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
                                                />
                                            ) : video.mediaType === 'video' && video.videoUrl ? (
                                                <video
                                                    src={video.videoUrl}
                                                    preload="metadata"
                                                    muted
                                                    playsInline
                                                    className="w-full h-full object-cover"
                                                />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center bg-[#F1F5F9] text-[#475569]">
                                                    <ImageIcon className="w-8 h-8 shrink-0" aria-hidden="true" />
                                                </div>
                                            )}

                                            {/* 再生アイコンオーバーレイ（動画系） */}
                                            {isPlayableVideo && (
                                                <div className="absolute inset-0 bg-slate-900/25 group-hover:bg-slate-900/15 transition-colors duration-300 flex items-center justify-center">
                                                    <span className="w-12 h-12 rounded-md bg-white border border-slate-200 flex items-center justify-center text-[#0E4D64]">
                                                        <Play className="w-5 h-5 fill-current ml-0.5 shrink-0" aria-hidden="true" />
                                                    </span>
                                                </div>
                                            )}

                                            {/* 左上タグバッジ */}
                                            <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded bg-white border border-slate-200 text-[11px] font-bold text-[#0E4D64] whitespace-nowrap">
                                                {TAG_LABEL_MAP[video.tag]}
                                            </span>
                                        </button>

                                        {/* メタ情報・コーチメモ */}
                                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                                            <div className="space-y-1.5 min-w-0">
                                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
                                                    <span className="member-tabular tabular-nums font-medium">
                                                        {formatRecordDate(video.recordedDate)}
                                                    </span>
                                                    <span>{video.coachName} コーチ</span>
                                                </div>

                                                <h3 className="member-heading text-base font-bold text-[#0F172A]">
                                                    {video.title}
                                                </h3>

                                                {video.coachNote && (
                                                    <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#475569] line-clamp-3">
                                                        {video.coachNote}
                                                    </p>
                                                )}
                                            </div>

                                            <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedVideoIndex(index)}
                                                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#0E4D64] hover:underline whitespace-nowrap"
                                                >
                                                    <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                                    <span>{isPlayableVideo ? '動画を再生' : '写真を拡大'}</span>
                                                </button>

                                                <Link
                                                    href={`/member/reports/${video.lessonId}`}
                                                    className="inline-flex items-center gap-1 text-xs text-[#475569] hover:text-[#0E4D64] whitespace-nowrap"
                                                >
                                                    <span>カルテを見る</span>
                                                    <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                                </Link>
                                            </div>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="bg-white border border-slate-200 rounded-md p-8 sm:p-12 text-center space-y-4">
                            <VideoEmptyIllustration className="mx-auto" />
                            <div className="space-y-1.5">
                                <h2 className="member-heading text-lg font-bold text-[#0F172A]">
                                    {videoFilter === 'all'
                                        ? 'まだフォーム動画はありません'
                                        : `「${VIDEO_FILTER_OPTIONS.find((o) => o.value === videoFilter)?.label}」の動画はありません`}
                                </h2>
                                <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#475569]">
                                    レッスン中に撮影したフォーム比較動画や写真が登録されると、ここに表示されます。
                                </p>
                            </div>
                        </div>
                    )}
                </section>
            )}

            {/* 動画・写真再生モーダル */}
            {selectedVideo && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={selectedVideo.title}
                    className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col"
                >
                    {/* 上部ヘッダー */}
                    <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 text-white">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <span className="px-2 py-0.5 rounded bg-white text-[#0E4D64] text-xs font-bold whitespace-nowrap shrink-0">
                                {TAG_LABEL_MAP[selectedVideo.tag]}
                            </span>
                            <span className="text-xs sm:text-sm text-slate-300 member-tabular tabular-nums whitespace-nowrap shrink-0">
                                {selectedVideoIndex! + 1} / {filteredVideos.length}
                            </span>
                            <span className="text-sm font-medium text-white truncate">
                                {selectedVideo.title}
                            </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            {selectedVideo.mediaType === 'youtube' && selectedVideo.youtubeVideoId && (
                                <a
                                    href={`https://www.youtube.com/watch?v=${selectedVideo.youtubeVideoId}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                                >
                                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span className="hidden sm:inline">YouTubeで開く</span>
                                </a>
                            )}
                            <button
                                type="button"
                                onClick={() => setSelectedVideoIndex(null)}
                                aria-label="再生画面を閉じる"
                                className="p-2 rounded-md border border-slate-700 text-white hover:bg-slate-800 transition-colors"
                            >
                                <X className="w-5 h-5 shrink-0" aria-hidden="true" />
                            </button>
                        </div>
                    </div>

                    {/* プレイヤー本体 */}
                    <div className="flex-1 flex items-center justify-center relative px-3 sm:px-14 py-4 overflow-y-auto">
                        {filteredVideos.length > 1 && (
                            <button
                                type="button"
                                onClick={() =>
                                    setSelectedVideoIndex(
                                        (selectedVideoIndex! - 1 + filteredVideos.length) %
                                            filteredVideos.length
                                    )
                                }
                                aria-label="前のメディアへ"
                                className="hidden sm:flex absolute left-3 p-2.5 rounded-md border border-slate-700 bg-slate-900/80 text-white hover:bg-slate-800 transition-colors"
                            >
                                <ChevronLeft className="w-6 h-6 shrink-0" aria-hidden="true" />
                            </button>
                        )}

                        <div className="w-full max-w-3xl space-y-4">
                            {selectedVideo.mediaType === 'youtube' && selectedVideo.youtubeVideoId ? (
                                <div className="aspect-video w-full rounded-md overflow-hidden bg-black border border-slate-800">
                                    <iframe
                                        src={`https://www.youtube.com/embed/${selectedVideo.youtubeVideoId}?autoplay=1&rel=0`}
                                        title={selectedVideo.title}
                                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                        allowFullScreen
                                        className="w-full h-full"
                                    />
                                </div>
                            ) : selectedVideo.mediaType === 'video' && selectedVideo.videoUrl ? (
                                <div className="aspect-video w-full rounded-md overflow-hidden bg-black border border-slate-800">
                                    <video
                                        src={selectedVideo.videoUrl}
                                        controls
                                        autoPlay
                                        playsInline
                                        className="w-full h-full"
                                    />
                                </div>
                            ) : selectedVideo.videoUrl || selectedVideo.thumbnailUrl ? (
                                <div className="w-full rounded-md overflow-hidden bg-black border border-slate-800 flex items-center justify-center">
                                    <img
                                        src={selectedVideo.videoUrl || selectedVideo.thumbnailUrl || ''}
                                        alt={selectedVideo.title}
                                        className="w-full max-h-[65vh] object-contain"
                                    />
                                </div>
                            ) : (
                                <div className="aspect-video w-full rounded-md bg-slate-900 border border-slate-800 flex items-center justify-center">
                                    <p className="text-sm text-slate-400">メディアを表示できません</p>
                                </div>
                            )}

                            {/* コーチメモ・撮影日 */}
                            <div className="rounded-md bg-slate-900 border border-slate-800 p-4 text-white space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                                    <span className="member-tabular tabular-nums">
                                        撮影日: {formatRecordDate(selectedVideo.recordedDate)}
                                    </span>
                                    <span>担当: {selectedVideo.coachName} コーチ</span>
                                </div>
                                {selectedVideo.coachNote && (
                                    <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-slate-100 whitespace-pre-wrap">
                                        {selectedVideo.coachNote}
                                    </p>
                                )}
                            </div>

                            {/* モバイル向け前後切り替えボタン */}
                            {filteredVideos.length > 1 && (
                                <div className="grid grid-cols-2 gap-2 sm:hidden">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setSelectedVideoIndex(
                                                (selectedVideoIndex! - 1 + filteredVideos.length) %
                                                    filteredVideos.length
                                            )
                                        }
                                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md border border-slate-700 bg-slate-900 text-xs font-bold text-white whitespace-nowrap"
                                    >
                                        <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                                        <span>前の動画</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setSelectedVideoIndex(
                                                (selectedVideoIndex! + 1) % filteredVideos.length
                                            )
                                        }
                                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md border border-slate-700 bg-slate-900 text-xs font-bold text-white whitespace-nowrap"
                                    >
                                        <span>次の動画</span>
                                        <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    </button>
                                </div>
                            )}
                        </div>

                        {filteredVideos.length > 1 && (
                            <button
                                type="button"
                                onClick={() =>
                                    setSelectedVideoIndex((selectedVideoIndex! + 1) % filteredVideos.length)
                                }
                                aria-label="次のメディアへ"
                                className="hidden sm:flex absolute right-3 p-2.5 rounded-md border border-slate-700 bg-slate-900/80 text-white hover:bg-slate-800 transition-colors"
                            >
                                <ChevronRight className="w-6 h-6 shrink-0" aria-hidden="true" />
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
