'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { toast } from 'sonner';

interface BeforeInstallPromptEvent extends Event {
    readonly platforms?: string[];
    readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
    prompt: () => Promise<void>;
}

interface LineChatPwaContextValue {
    /** すでにインストール済み（スタンドアロン起動中）か */
    isStandalone: boolean;
    /** Android Chrome等のネイティブインストールダイアログを即起動可能か */
    canPromptInstall: boolean;
    /** インストール実行または手順ガイド表示 */
    triggerInstall: () => Promise<void>;
}

const LineChatPwaContext = createContext<LineChatPwaContextValue>({
    isStandalone: false,
    canPromptInstall: false,
    triggerInstall: async () => {},
});

export function useLineChatPwaInstall(): LineChatPwaContextValue {
    return useContext(LineChatPwaContext);
}

function detectStandaloneMode(): boolean {
    if (typeof window === 'undefined') return false;
    const matchStandalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
    const iosStandalone = Boolean((window.navigator as { standalone?: boolean }).standalone);
    return matchStandalone || iosStandalone;
}

function detectPlatformHint(): 'android' | 'ios' | 'desktop' {
    if (typeof navigator === 'undefined') return 'android';
    const ua = navigator.userAgent.toLowerCase();
    if (/android/.test(ua)) return 'android';
    if (/iphone|ipad|ipod/.test(ua)) return 'ios';
    return 'desktop';
}

/**
 * LINEチャット専用アプリの Service Worker 登録と
 * Android Chrome のインストールプロンプト（beforeinstallprompt）を管理するプロバイダー
 */
export function LineChatPwaProvider({ children }: { children: React.ReactNode }) {
    const [isStandalone, setIsStandalone] = useState(false);
    const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
    const [showGuideModal, setShowGuideModal] = useState(false);
    const [platformHint, setPlatformHint] = useState<'android' | 'ios' | 'desktop'>('android');

    useEffect(() => {
        setIsStandalone(detectStandaloneMode());
        setPlatformHint(detectPlatformHint());

        // Service Worker 登録（Android Chrome の WebAPK インストール要件を満たす）
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker
                .register('/line-chat-sw.js', { scope: '/' })
                .catch((err) => {
                    console.warn('[LINE Chat PWA] Service Worker registration failed:', err);
                });
        }

        const handleBeforeInstallPrompt = (event: Event) => {
            event.preventDefault();
            setDeferredPrompt(event as BeforeInstallPromptEvent);
        };

        const handleAppInstalled = () => {
            setDeferredPrompt(null);
            setIsStandalone(true);
            setShowGuideModal(false);
            toast.success('LINEチャットアプリをインストールしました');
        };

        const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
        const handleDisplayModeChange = (event: MediaQueryListEvent) => {
            if (event.matches) {
                setIsStandalone(true);
                setDeferredPrompt(null);
            }
        };

        window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
        window.addEventListener('appinstalled', handleAppInstalled);
        mediaQuery?.addEventListener?.('change', handleDisplayModeChange);

        return () => {
            window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
            window.removeEventListener('appinstalled', handleAppInstalled);
            mediaQuery?.removeEventListener?.('change', handleDisplayModeChange);
        };
    }, []);

    const triggerInstall = useCallback(async () => {
        if (deferredPrompt) {
            try {
                await deferredPrompt.prompt();
                const choice = await deferredPrompt.userChoice;
                if (choice.outcome === 'accepted') {
                    setDeferredPrompt(null);
                }
            } catch {
                setShowGuideModal(true);
            }
            return;
        }
        setShowGuideModal(true);
    }, [deferredPrompt]);

    return (
        <LineChatPwaContext.Provider
            value={{
                isStandalone,
                canPromptInstall: Boolean(deferredPrompt),
                triggerInstall,
            }}
        >
            {children}

            {showGuideModal && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="line-chat-pwa-guide-title"
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
                    onClick={() => setShowGuideModal(false)}
                >
                    <div
                        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-slate-200 text-slate-900"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#06C755]/15 text-[#059640] shrink-0">
                                    <Smartphone className="h-5 w-5" aria-hidden="true" />
                                </span>
                                <div className="min-w-0">
                                    <h2
                                        id="line-chat-pwa-guide-title"
                                        className="text-sm font-bold text-slate-900 leading-snug"
                                    >
                                        ホーム画面にアプリを追加
                                    </h2>
                                    <p className="text-[11px] text-slate-500">
                                        Swim Partners LINEチャット
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowGuideModal(false)}
                                aria-label="閉じる"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 shrink-0"
                            >
                                <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                        </div>

                        <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700">
                            {platformHint === 'ios' ? (
                                <ol className="list-decimal pl-5 space-y-1.5">
                                    <li>Safari下部の「共有」ボタンをタップします。</li>
                                    <li>「ホーム画面に追加」を選択します。</li>
                                    <li>右上の「追加」をタップするとアプリとして起動できます。</li>
                                </ol>
                            ) : (
                                <ol className="list-decimal pl-5 space-y-1.5">
                                    <li>
                                        Androidの <strong>Chrome</strong> でこの画面を開きます。
                                    </li>
                                    <li>
                                        右上のメニュー（<strong>︙</strong>）をタップします。
                                    </li>
                                    <li>
                                        <strong>「アプリをインストール」</strong>（または「ホーム画面に追加」）をタップします。
                                    </li>
                                </ol>
                            )}
                            <p className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
                                ※ すでにインストール済みの場合は、ホーム画面の「SP LINE」アイコンから直接起動できます。
                            </p>
                        </div>

                        <div className="mt-4 flex justify-end">
                            <button
                                type="button"
                                onClick={() => setShowGuideModal(false)}
                                className="inline-flex items-center justify-center rounded-lg bg-[#06C755] px-4 py-2 text-xs font-bold text-white hover:bg-[#05b34c] whitespace-nowrap"
                            >
                                閉じる
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </LineChatPwaContext.Provider>
    );
}

interface LineChatPwaInstallButtonProps {
    variant: 'sidebar' | 'compact';
    mini?: boolean;
}

/**
 * 未インストール時のみ表示される「アプリをインストール」ボタン
 */
export function LineChatPwaInstallButton({
    variant,
    mini = false,
}: LineChatPwaInstallButtonProps) {
    const { isStandalone, canPromptInstall, triggerInstall } = useLineChatPwaInstall();

    if (isStandalone) {
        return null;
    }

    if (variant === 'compact') {
        return (
            <button
                type="button"
                onClick={() => void triggerInstall()}
                title={canPromptInstall ? 'アプリをインストール' : 'ホーム画面に追加する方法'}
                className="inline-flex md:hidden items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 whitespace-nowrap shrink-0"
            >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>アプリ追加</span>
            </button>
        );
    }

    return (
        <button
            type="button"
            onClick={() => void triggerInstall()}
            title="Android / スマホにアプリとしてインストール"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-600/30 whitespace-nowrap transition-colors"
        >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {!mini && <span>アプリをインストール</span>}
        </button>
    );
}
