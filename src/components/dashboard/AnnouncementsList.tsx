'use client'

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCheck, Info, Megaphone } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useSearchParams } from "next/navigation";

const ANNOUNCEMENTS_READ_AT_KEY = 'sp_coach_announcements_read_at';

type WindowWithAnnouncements = Window & {
    __spAnnouncementsUnreadCount?: number;
};

/** JST固定で日付（yyyy/MM/dd）をフォーマットする */
function formatJstDate(isoString: string): string {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '----/--/--';
    return new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(d);
}

/** JST固定で日時（yyyy年MM月dd日 HH:mm）をフォーマットする */
function formatJstDateTime(isoString: string): string {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(d);
}

type Announcement = {
    id: string
    title: string
    content: string
    priority: 'normal' | 'high'
    published_at: string
}

function isAnnouncementUnread(publishedAt: string, readAt: string | null): boolean {
    const pubMs = new Date(publishedAt).getTime();
    if (isNaN(pubMs)) return false;
    if (!readAt) return true;
    const readMs = new Date(readAt).getTime();
    if (isNaN(readMs)) return true;
    return pubMs > readMs;
}

export function AnnouncementsList({ announcements }: { announcements: Announcement[] }) {
    const [selectedAnnouncement, setSelectedAnnouncement] = useState<Announcement | null>(null);
    const [readAt, setReadAt] = useState<string | null>(null);
    const [isHydrated, setIsHydrated] = useState(false);
    const searchParams = useSearchParams();

    // 初回マウント時に localStorage から最終閲覧日時を読み込む
    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            const saved = window.localStorage.getItem(ANNOUNCEMENTS_READ_AT_KEY);
            if (saved) {
                setReadAt(saved);
            }
        } catch {
            // localStorage 不可時は無視
        } finally {
            setIsHydrated(true);
        }
    }, []);

    const unreadCount = useMemo(() => {
        if (!isHydrated) return 0;
        return announcements.filter((a) => isAnnouncementUnread(a.published_at, readAt)).length;
    }, [announcements, readAt, isHydrated]);

    // 未読件数の変化を他コンポーネント（ダッシュボードの連絡タブ等）へ通知
    useEffect(() => {
        if (!isHydrated || typeof window === 'undefined') return;
        (window as WindowWithAnnouncements).__spAnnouncementsUnreadCount = unreadCount;
        window.dispatchEvent(
            new CustomEvent('sp-announcements-updated', {
                detail: { unreadCount },
            })
        );
    }, [unreadCount, isHydrated]);

    const updateReadAt = useCallback((targetIso: string) => {
        if (typeof window === 'undefined') return;
        const targetMs = new Date(targetIso).getTime();
        if (isNaN(targetMs)) return;

        setReadAt((prev) => {
            const prevMs = prev ? new Date(prev).getTime() : 0;
            const nextIso = targetMs > prevMs ? targetIso : prev || targetIso;
            try {
                window.localStorage.setItem(ANNOUNCEMENTS_READ_AT_KEY, nextIso);
            } catch {
                // localStorage 書き込み失敗時は状態のみ更新
            }
            return nextIso;
        });
    }, []);

    const markAllAsRead = useCallback(() => {
        if (announcements.length === 0) return;
        const latestIso = announcements.reduce((latest, item) => {
            return new Date(item.published_at).getTime() > new Date(latest).getTime()
                ? item.published_at
                : latest;
        }, announcements[0].published_at);
        updateReadAt(latestIso);
    }, [announcements, updateReadAt]);

    useEffect(() => {
        const announcementId = searchParams.get('announcementId');
        if (announcementId) {
            const found = announcements.find(a => a.id === announcementId);
            if (found) {
                setSelectedAnnouncement(found);
                updateReadAt(found.published_at);
            }
        }
    }, [searchParams, announcements, updateReadAt]);

    const handleOpenChange = (open: boolean, item: Announcement) => {
        if (open) {
            setSelectedAnnouncement(item);
            updateReadAt(item.published_at);
        } else {
            setSelectedAnnouncement(null);
            if (typeof window !== 'undefined') {
                const url = new URL(window.location.href);
                if (url.searchParams.has('announcementId')) {
                    url.searchParams.delete('announcementId');
                    window.history.replaceState({}, '', url.pathname + url.search);
                }
            }
        }
    };

    return (
        <Card className="bg-white rounded-2xl md:rounded-3xl border border-slate-200/70 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden w-full">
            <CardHeader className="bg-slate-50/70 border-b border-slate-100 px-4 py-3 sm:px-5 sm:py-3.5 flex flex-row items-center justify-between gap-2 space-y-0">
                <CardTitle className="text-sm sm:text-base font-extrabold flex items-center gap-2 text-slate-900 min-w-0 truncate">
                    <Megaphone className="h-4 w-4 text-blue-600 shrink-0" aria-hidden="true" />
                    <span className="truncate">事務局からのお知らせ</span>
                </CardTitle>
                <div className="flex items-center gap-1.5 shrink-0">
                    {isHydrated && unreadCount > 0 && (
                        <button
                            type="button"
                            onClick={markAllAsRead}
                            className="min-h-[44px] px-3 py-1 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
                            title="すべて既読にする"
                        >
                            <CheckCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>既読にする</span>
                        </button>
                    )}
                    <span className="text-[11px] font-bold text-slate-600 bg-white border border-slate-200/80 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 tabular-nums">
                        {announcements.length}件
                    </span>
                </div>
            </CardHeader>
            <CardContent className="p-0 max-h-[340px] overflow-y-auto">
                {announcements.length === 0 ? (
                    <div className="p-6 text-center text-xs sm:text-sm text-slate-500">
                        現在、お知らせはありません。
                    </div>
                ) : (
                    <div className="divide-y divide-slate-100">
                        {announcements.map((item) => {
                            const isUnread = isHydrated && isAnnouncementUnread(item.published_at, readAt);

                            return (
                                <Dialog key={item.id} open={selectedAnnouncement?.id === item.id} onOpenChange={(open) => handleOpenChange(open, item)}>
                                    <DialogTrigger asChild>
                                        <button
                                            type="button"
                                            className="w-full text-left p-3 sm:p-4 hover:bg-slate-50 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 min-h-[44px]"
                                        >
                                            <div className="flex items-start gap-3">
                                                <div className="mt-1 shrink-0">
                                                    <Info className={`h-4 w-4 ${item.priority === 'high' ? 'text-red-500' : 'text-blue-500'}`} aria-hidden="true" />
                                                </div>
                                                <div className="flex-1 space-y-1 min-w-0">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span className="text-xs text-slate-500 shrink-0 tabular-nums">
                                                            {formatJstDate(item.published_at)}
                                                        </span>
                                                        {isUnread && (
                                                            <span className="text-[11px] bg-blue-600 text-white px-1.5 py-0.5 rounded font-bold leading-none shrink-0">
                                                                NEW
                                                            </span>
                                                        )}
                                                        {item.priority === 'high' && (
                                                            <span className="text-[11px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded border border-red-200 font-bold leading-none shrink-0">
                                                                重要
                                                            </span>
                                                        )}
                                                    </div>
                                                    <h4 className="text-sm font-bold text-slate-800 group-hover:text-blue-600 transition-colors line-clamp-2">
                                                        {item.title}
                                                    </h4>
                                                    <p className="text-xs text-slate-500 line-clamp-1 mt-0.5 truncate">
                                                        {item.content}
                                                    </p>
                                                </div>
                                            </div>
                                        </button>
                                    </DialogTrigger>
                                    <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-[460px] rounded-2xl p-5 sm:p-6">
                                        <DialogHeader className="text-left pr-6">
                                            <DialogTitle className="flex items-start gap-2 flex-wrap text-base sm:text-lg leading-snug">
                                                {item.priority === 'high' && (
                                                    <span className="text-red-600 text-xs border border-red-200 bg-red-50 px-2 py-0.5 rounded-md font-bold shrink-0">
                                                        重要
                                                    </span>
                                                )}
                                                <span className="break-words">{item.title}</span>
                                            </DialogTitle>
                                            <DialogDescription className="text-xs text-slate-500 pt-1">
                                                {formatJstDateTime(item.published_at)}
                                            </DialogDescription>
                                        </DialogHeader>
                                        <div className="mt-3 text-sm text-slate-700 whitespace-pre-wrap leading-relaxed max-h-[60vh] overflow-y-auto p-1">
                                            {item.content}
                                        </div>
                                    </DialogContent>
                                </Dialog>
                            );
                        })}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
