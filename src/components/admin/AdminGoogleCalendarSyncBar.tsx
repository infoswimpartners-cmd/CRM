'use client'

import React, { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { RefreshCw, CheckCircle2, Radio, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'
import {
    triggerAdminCalendarSyncAction,
    enableAdminCalendarWatchAction,
    getAdminCalendarSyncStatusAction,
} from '@/actions/google-calendar-sync'

/**
 * 管理者全体スケジュール画面用のGoogleカレンダー双方向同期コントロールバー
 */
export function AdminGoogleCalendarSyncBar() {
    const router = useRouter()
    const [syncing, setSyncing] = useState(false)
    const [enablingWatch, setEnablingWatch] = useState(false)
    const [watchActive, setWatchActive] = useState(false)
    const [lastSyncAt, setLastSyncAt] = useState<string | null>(null)
    const [loaded, setLoaded] = useState(false)

    const loadStatus = async () => {
        try {
            const res = await getAdminCalendarSyncStatusAction()
            if (res.success) {
                setWatchActive(res.watchActive)
                setLastSyncAt(res.lastSync?.syncedAt || null)
            }
        } catch {}
        setLoaded(true)
    }

    useEffect(() => {
        loadStatus()
    }, [])

    const handleManualSync = async () => {
        setSyncing(true)
        try {
            const res = await triggerAdminCalendarSyncAction()
            if (res.success) {
                const total = res.updatedCount + res.deletedCount + res.createdCount
                if (total > 0) {
                    toast.success(
                        `Googleカレンダーから同期しました（更新:${res.updatedCount}件 / 追加:${res.createdCount}件 / 削除:${res.deletedCount}件）`
                    )
                    router.refresh()
                } else {
                    toast.success('Googleカレンダーは最新の状態です（変更なし）')
                }
                await loadStatus()
            } else {
                toast.error(res.error || '同期に失敗しました')
            }
        } catch (err: any) {
            toast.error('同期中にエラーが発生しました: ' + err.message)
        } finally {
            setSyncing(false)
        }
    }

    const handleEnableWatch = async () => {
        setEnablingWatch(true)
        try {
            const res = await enableAdminCalendarWatchAction()
            if (res.success) {
                toast.success('Googleカレンダーのリアルタイム双方向同期を有効化しました')
                await loadStatus()
            } else {
                toast.error(res.error || 'リアルタイム同期の有効化に失敗しました')
            }
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setEnablingWatch(false)
        }
    }

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/80">
            <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Radio className={`h-4 w-4 ${watchActive ? 'text-emerald-600 animate-pulse' : 'text-slate-400'}`} />
                    <span>Googleカレンダー双方向同期</span>
                </div>

                {loaded && (
                    watchActive ? (
                        <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[11px] gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            リアルタイム同期稼働中
                        </Badge>
                    ) : (
                        <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 text-[11px] gap-1">
                            <AlertCircle className="h-3 w-3" />
                            リアルタイム同期未有効
                        </Badge>
                    )
                )}

                {lastSyncAt && (
                    <span className="text-[11px] text-slate-500">
                        最終同期: {new Date(lastSyncAt).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
                {loaded && !watchActive && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleEnableWatch}
                        disabled={enablingWatch}
                        className="h-8 text-xs font-semibold border-emerald-200 text-emerald-700 bg-emerald-50/50 hover:bg-emerald-100"
                    >
                        {enablingWatch ? (
                            <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                        ) : (
                            <Radio className="h-3.5 w-3.5 mr-1.5" />
                        )}
                        リアルタイム同期を有効化
                    </Button>
                )}

                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleManualSync}
                    disabled={syncing}
                    className="h-8 text-xs font-semibold bg-white hover:bg-slate-100"
                >
                    <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${syncing ? 'animate-spin' : ''}`} />
                    {syncing ? '同期中...' : 'Googleカレンダーから今すぐ同期'}
                </Button>
            </div>
        </div>
    )
}
