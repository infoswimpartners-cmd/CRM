'use client'

import { useState } from 'react'
import { ArrowLeftRight, ShieldCheck, Loader2, Waves } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

export interface PortalSwitchButtonProps {
    mode: 'to-coach' | 'to-admin'
    variant: 'sidebar-desktop' | 'sidebar-mobile' | 'header-desktop' | 'header-mobile' | 'banner'
    onBeforeSwitch?: () => void
}

/**
 * 管理者ポータル ⇔ コーチポータル ワンクリック切替ボタン／ステータスバナー
 */
export function PortalSwitchButton({
    mode,
    variant,
    onBeforeSwitch,
}: PortalSwitchButtonProps) {
    const [isLoading, setIsLoading] = useState(false)

    const isToCoach = mode === 'to-coach'

    const handleSwitch = async () => {
        if (isLoading) return
        setIsLoading(true)
        onBeforeSwitch?.()

        try {
            const res = await fetch('/api/auth/switch-portal', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ target: isToCoach ? 'coach' : 'admin' }),
            })

            const data = await res.json().catch(() => ({}))
            if (!res.ok || !data?.redirectTo) {
                throw new Error(data?.error || 'ポータルの切替に失敗しました')
            }

            // Client Router Cache やセッション状態を確実に更新するためフルナビゲーションを使用
            window.location.assign(data.redirectTo)
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'ポータルの切替に失敗しました'
            toast.error(message)
            setIsLoading(false)
        }
    }

    if (variant === 'banner') {
        return (
            <div
                role="status"
                aria-label="コーチ確認モード"
                className="bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 border border-amber-200/90 rounded-2xl px-3 py-1.5 sm:px-4 sm:py-2 flex items-center justify-between gap-2 shadow-2xs overflow-hidden"
            >
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                    <div className="hidden min-[400px]:flex w-7 h-7 rounded-xl bg-amber-100 text-amber-700 items-center justify-center shrink-0">
                        <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1 flex items-center gap-1.5 flex-nowrap">
                        <span className="text-[10px] font-black bg-amber-200/80 text-amber-900 px-1.5 sm:px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 leading-tight">
                            コーチ確認中
                        </span>
                        <span className="text-[11px] sm:text-xs font-bold text-amber-950 truncate min-w-0">
                            <span className="sm:hidden">テスト新吉 (C0009)</span>
                            <span className="hidden sm:inline">テスト新吉コーチ（C0009）で表示中</span>
                        </span>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={handleSwitch}
                    disabled={isLoading}
                    className="min-h-[44px] px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer touch-manipulation"
                >
                    {isLoading ? (
                        <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                            <span>切替中...</span>
                        </>
                    ) : (
                        <>
                            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>管理者へ戻る</span>
                        </>
                    )}
                </button>
            </div>
        )
    }

    if (variant === 'header-mobile') {
        return (
            <button
                type="button"
                onClick={handleSwitch}
                disabled={isLoading}
                aria-label={isToCoach ? 'コーチポータルへ切替' : '管理者ポータルへ戻る'}
                className={cn(
                    'min-h-[44px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1 border transition-colors cursor-pointer disabled:opacity-60 touch-manipulation',
                    isToCoach
                        ? 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200/90'
                        : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200/90'
                )}
            >
                {isLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                ) : isToCoach ? (
                    <Waves className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{isToCoach ? 'コーチ' : '管理者'}</span>
            </button>
        )
    }

    if (variant === 'header-desktop') {
        return (
            <button
                type="button"
                onClick={handleSwitch}
                disabled={isLoading}
                className={cn(
                    'h-9 px-3 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border transition-colors cursor-pointer disabled:opacity-60',
                    isToCoach
                        ? 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200/90'
                        : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200/90'
                )}
            >
                {isLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                    <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{isLoading ? '切替中...' : isToCoach ? 'コーチ画面へ' : '管理者へ戻る'}</span>
            </button>
        )
    }

    if (variant === 'sidebar-mobile') {
        return (
            <button
                type="button"
                onClick={handleSwitch}
                disabled={isLoading}
                className={cn(
                    'flex items-center justify-between gap-2 w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer disabled:opacity-60 touch-manipulation mb-1.5',
                    isToCoach
                        ? 'bg-sky-50/90 hover:bg-sky-100/90 text-sky-800 border-sky-200/80'
                        : 'bg-amber-50/90 hover:bg-amber-100/90 text-amber-900 border-amber-200/80'
                )}
            >
                <span className="flex items-center gap-2.5 min-w-0">
                    {isLoading ? (
                        <Loader2 className="w-4.5 h-4.5 animate-spin shrink-0" aria-hidden="true" />
                    ) : (
                        <ArrowLeftRight className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="text-sm font-bold truncate">
                        {isLoading ? '切替中...' : isToCoach ? 'コーチポータルへ切替' : '管理者ポータルへ戻る'}
                    </span>
                </span>
                {isToCoach && (
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-white/90 text-sky-700 border border-sky-200/80 whitespace-nowrap shrink-0">
                        C0009
                    </span>
                )}
            </button>
        )
    }

    // variant === 'sidebar-desktop'
    return (
        <button
            type="button"
            onClick={handleSwitch}
            disabled={isLoading}
            className={cn(
                'flex items-center justify-between gap-2 w-full px-3 py-2 rounded-lg border transition-colors cursor-pointer disabled:opacity-60 mb-1.5',
                isToCoach
                    ? 'bg-sky-50/90 hover:bg-sky-100/90 text-sky-800 border-sky-200/80'
                    : 'bg-amber-50/90 hover:bg-amber-100/90 text-amber-900 border-amber-200/80'
            )}
        >
            <span className="flex items-center gap-2 min-w-0">
                {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                    <ArrowLeftRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span className="text-xs font-bold truncate">
                    {isLoading ? '切替中...' : isToCoach ? 'コーチポータルへ切替' : '管理者ポータルへ戻る'}
                </span>
            </span>
            {isToCoach && (
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-white/90 text-sky-700 border border-sky-200/80 whitespace-nowrap shrink-0">
                    C0009
                </span>
            )}
        </button>
    )
}
