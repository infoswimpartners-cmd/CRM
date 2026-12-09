'use client';

import { useEffect, useState } from 'react';
import {
    ChevronLeft,
    ChevronRight,
    ExternalLink,
    Image as ImageIcon,
    Play,
    X,
} from 'lucide-react';
import type { PortalLessonMediaItem } from '@/lib/member-portal-data';

interface LessonMediaGalleryProps {
    mediaItems: PortalLessonMediaItem[];
}

const MEDIA_TAG_LABELS: Record<PortalLessonMediaItem['tag'], string> = {
    before: 'Before',
    after: 'After',
    progress: '経過',
};

/**
 * レッスン詳細ページの動画・写真ギャラリーコンポーネント
 */
export function LessonMediaGallery({ mediaItems }: LessonMediaGalleryProps) {
    const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

    const selectedItem = selectedIndex !== null ? mediaItems[selectedIndex] ?? null : null;

    const handlePrev = () => {
        if (selectedIndex === null) return;
        setSelectedIndex((selectedIndex - 1 + mediaItems.length) % mediaItems.length);
    };

    const handleNext = () => {
        if (selectedIndex === null) return;
        setSelectedIndex((selectedIndex + 1) % mediaItems.length);
    };

    // キーボード操作（Escape / 左右矢印）
    useEffect(() => {
        if (selectedIndex === null) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setSelectedIndex(null);
            } else if (event.key === 'ArrowLeft' && mediaItems.length > 1) {
                setSelectedIndex((prev) =>
                    prev === null ? null : (prev - 1 + mediaItems.length) % mediaItems.length
                );
            } else if (event.key === 'ArrowRight' && mediaItems.length > 1) {
                setSelectedIndex((prev) =>
                    prev === null ? null : (prev + 1) % mediaItems.length
                );
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [selectedIndex, mediaItems.length]);

    return (
        <>
            {/* メディア一覧グリッド */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {mediaItems.map((item, index) => {
                    const displayTitle =
                        item.title || item.caption || (item.media_type === 'image' ? 'レッスン写真' : 'レッスン動画');
                    const youtubeThumb =
                        item.media_type === 'youtube' && item.youtube_video_id
                            ? item.thumbnail_url || `https://img.youtube.com/vi/${item.youtube_video_id}/mqdefault.jpg`
                            : null;

                    return (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedIndex(index)}
                            aria-label={`${displayTitle} を開く`}
                            className="group text-left bg-white border border-slate-200 rounded-md overflow-hidden transition-colors duration-300 hover:border-[#0E4D64]"
                        >
                            <div className="aspect-video relative bg-[#0F172A] overflow-hidden">
                                {youtubeThumb ? (
                                    <>
                                        <img
                                            src={youtubeThumb}
                                            alt={displayTitle}
                                            className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
                                        />
                                        <div className="absolute inset-0 bg-slate-900/25 group-hover:bg-slate-900/15 transition-colors flex items-center justify-center">
                                            <span className="w-11 h-11 rounded-md bg-white border border-slate-200 flex items-center justify-center text-[#0E4D64]">
                                                <Play className="w-5 h-5 fill-current ml-0.5 shrink-0" aria-hidden="true" />
                                            </span>
                                        </div>
                                    </>
                                ) : item.media_type === 'video' ? (
                                    <>
                                        {item.thumbnail_url ? (
                                            <img
                                                src={item.thumbnail_url}
                                                alt={displayTitle}
                                                className="w-full h-full object-cover"
                                            />
                                        ) : item.storage_path ? (
                                            <video
                                                src={item.storage_path}
                                                preload="metadata"
                                                muted
                                                playsInline
                                                className="w-full h-full object-cover"
                                            />
                                        ) : null}
                                        <div className="absolute inset-0 bg-slate-900/30 group-hover:bg-slate-900/20 transition-colors flex items-center justify-center">
                                            <span className="w-11 h-11 rounded-md bg-white border border-slate-200 flex items-center justify-center text-[#0E4D64]">
                                                <Play className="w-5 h-5 fill-current ml-0.5 shrink-0" aria-hidden="true" />
                                            </span>
                                        </div>
                                    </>
                                ) : item.storage_path ? (
                                    <img
                                        src={item.storage_path}
                                        alt={displayTitle}
                                        className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
                                    />
                                ) : (
                                    <div className="w-full h-full flex items-center justify-center bg-[#F1F5F9]">
                                        <ImageIcon className="w-8 h-8 text-slate-400 shrink-0" aria-hidden="true" />
                                    </div>
                                )}

                                <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] font-bold text-[#0E4D64] whitespace-nowrap">
                                    {MEDIA_TAG_LABELS[item.tag]}
                                </span>
                            </div>

                            <div className="p-3.5 space-y-1">
                                <p className="text-sm font-bold text-[#0F172A] line-clamp-1">
                                    {displayTitle}
                                </p>
                                {item.caption && item.caption !== displayTitle && (
                                    <p className="text-xs text-[#475569] line-clamp-2 leading-relaxed">
                                        {item.caption}
                                    </p>
                                )}
                            </div>
                        </button>
                    );
                })}
            </div>

            {/* 拡大・再生モーダル */}
            {selectedItem && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={selectedItem.title || selectedItem.caption || 'レッスンメディア'}
                    className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col"
                >
                    <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 text-white">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <span className="px-2 py-0.5 rounded bg-white text-[#0E4D64] text-xs font-bold whitespace-nowrap shrink-0">
                                {MEDIA_TAG_LABELS[selectedItem.tag]}
                            </span>
                            <span className="text-xs sm:text-sm text-slate-300 member-tabular tabular-nums whitespace-nowrap shrink-0">
                                {selectedIndex! + 1} / {mediaItems.length}
                            </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            {selectedItem.media_type === 'youtube' && selectedItem.youtube_video_id && (
                                <a
                                    href={`https://www.youtube.com/watch?v=${selectedItem.youtube_video_id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700 text-xs text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                                >
                                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span>YouTubeで開く</span>
                                </a>
                            )}
                            <button
                                type="button"
                                onClick={() => setSelectedIndex(null)}
                                aria-label="閉じる"
                                className="p-2 rounded-md border border-slate-700 text-white hover:bg-slate-800 transition-colors"
                            >
                                <X className="w-5 h-5 shrink-0" aria-hidden="true" />
                            </button>
                        </div>
                    </div>

                    <div className="flex-1 flex items-center justify-center relative px-3 sm:px-14 py-4 overflow-y-auto">
                        {mediaItems.length > 1 && (
                            <button
                                type="button"
                                onClick={handlePrev}
                                aria-label="前のメディアへ"
                                className="hidden sm:flex absolute left-3 p-2.5 rounded-md border border-slate-700 bg-slate-900/80 text-white hover:bg-slate-800 transition-colors"
                            >
                                <ChevronLeft className="w-6 h-6 shrink-0" aria-hidden="true" />
                            </button>
                        )}

                        <div className="w-full max-w-3xl space-y-4">
                            {selectedItem.media_type === 'youtube' && selectedItem.youtube_video_id ? (
                                <div className="aspect-video w-full rounded-md overflow-hidden bg-black border border-slate-800">
                                    <iframe
                                        src={`https://www.youtube.com/embed/${selectedItem.youtube_video_id}?autoplay=1&rel=0`}
                                        title={selectedItem.title || selectedItem.caption || 'レッスン動画'}
                                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                        allowFullScreen
                                        className="w-full h-full"
                                    />
                                </div>
                            ) : selectedItem.media_type === 'video' && selectedItem.storage_path ? (
                                <div className="aspect-video w-full rounded-md overflow-hidden bg-black border border-slate-800">
                                    <video
                                        src={selectedItem.storage_path}
                                        controls
                                        autoPlay
                                        playsInline
                                        className="w-full h-full"
                                    />
                                </div>
                            ) : selectedItem.storage_path ? (
                                <div className="w-full rounded-md overflow-hidden bg-black border border-slate-800 flex items-center justify-center">
                                    <img
                                        src={selectedItem.storage_path}
                                        alt={selectedItem.title || selectedItem.caption || 'レッスン写真'}
                                        className="w-full max-h-[65vh] object-contain"
                                    />
                                </div>
                            ) : (
                                <div className="aspect-video w-full flex items-center justify-center bg-slate-900 border border-slate-800 rounded-md">
                                    <p className="text-slate-400 text-sm">メディアを表示できません</p>
                                </div>
                            )}

                            {(selectedItem.title || selectedItem.caption) && (
                                <div className="rounded-md bg-slate-900 border border-slate-800 p-4 text-white space-y-1">
                                    {selectedItem.title && (
                                        <p className="text-sm font-bold text-white">{selectedItem.title}</p>
                                    )}
                                    {selectedItem.caption && (
                                        <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-slate-200 whitespace-pre-wrap">
                                            {selectedItem.caption}
                                        </p>
                                    )}
                                </div>
                            )}

                            {mediaItems.length > 1 && (
                                <div className="grid grid-cols-2 gap-2 sm:hidden">
                                    <button
                                        type="button"
                                        onClick={handlePrev}
                                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md border border-slate-700 bg-slate-900 text-xs font-bold text-white whitespace-nowrap"
                                    >
                                        <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                                        <span>前へ</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleNext}
                                        className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md border border-slate-700 bg-slate-900 text-xs font-bold text-white whitespace-nowrap"
                                    >
                                        <span>次へ</span>
                                        <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    </button>
                                </div>
                            )}
                        </div>

                        {mediaItems.length > 1 && (
                            <button
                                type="button"
                                onClick={handleNext}
                                aria-label="次のメディアへ"
                                className="hidden sm:flex absolute right-3 p-2.5 rounded-md border border-slate-700 bg-slate-900/80 text-white hover:bg-slate-800 transition-colors"
                            >
                                <ChevronRight className="w-6 h-6 shrink-0" aria-hidden="true" />
                            </button>
                        )}
                    </div>
                </div>
            )}
        </>
    );
}
