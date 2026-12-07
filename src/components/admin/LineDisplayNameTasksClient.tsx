'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
    AlertCircle,
    Check,
    CheckCircle2,
    Clock,
    Copy,
    ExternalLink,
    Loader2,
    RefreshCw,
    RotateCcw,
    Search,
    UserCog,
    XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table'
import {
    LINE_DISPLAY_NAME_TASK_STATUS_LABELS,
    LINE_DISPLAY_NAME_TRIGGER_LABELS,
    LINE_STATUS_CATEGORY_LABELS,
    OFFICIAL_LINE_BOT_BASIC_ID,
    type LineDisplayNameTaskRecord,
    type LineDisplayNameTaskStatus,
    type LineStatusCategory,
} from '@/lib/line-display-name'
import {
    bulkCompleteLineDisplayNameTasksAction,
    getLineDisplayNameTasksAction,
    markLineDisplayNameTaskCompletedAction,
    markLineDisplayNameTaskFailedAction,
    reopenLineDisplayNameTaskAction,
    type LineDisplayNameTaskCounts,
} from '@/actions/line-display-name'

export type DisplayNameFilterStatus = LineDisplayNameTaskStatus | 'all'

interface LineDisplayNameTasksClientProps {
    initialTasks: LineDisplayNameTaskRecord[]
    initialCounts: LineDisplayNameTaskCounts
    initialError?: string
    migrationRequired?: boolean
}

const CATEGORY_BADGE_CLASSES: Record<LineStatusCategory, string> = {
    trial: 'bg-sky-50 text-sky-700 border-sky-200',
    trial_done: 'bg-purple-50 text-purple-700 border-purple-200',
    member: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    withdrawn: 'bg-rose-50 text-rose-700 border-rose-200',
}

const STATUS_BADGE_CLASSES: Record<LineDisplayNameTaskStatus, string> = {
    pending: 'bg-amber-50 text-amber-800 border-amber-200',
    completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    failed: 'bg-rose-50 text-rose-700 border-rose-200',
}

function formatJstDateTime(iso?: string | null): string {
    if (!iso) return '-'
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return '-'
    return date.toLocaleString('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    })
}

function getErrorMessage(err: unknown, fallback: string): string {
    if (err instanceof Error && err.message) return err.message
    return fallback
}

export function LineDisplayNameTasksClient({
    initialTasks,
    initialCounts,
    initialError,
    migrationRequired = false,
}: LineDisplayNameTasksClientProps) {
    const [tasks, setTasks] = useState<LineDisplayNameTaskRecord[]>(initialTasks)
    const [counts, setCounts] = useState<LineDisplayNameTaskCounts>(initialCounts)
    const [filterStatus, setFilterStatus] = useState<DisplayNameFilterStatus>('pending')
    const [searchQuery, setSearchQuery] = useState('')
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
    const [copiedId, setCopiedId] = useState<string | null>(null)
    const [loadingList, setLoadingList] = useState(false)
    const [processingIds, setProcessingIds] = useState<Set<string>>(new Set())
    const [bulkCompleting, setBulkCompleting] = useState(false)
    const [errorMessage, setErrorMessage] = useState<string | undefined>(initialError)
    const [isMigrationRequired, setIsMigrationRequired] = useState(migrationRequired)

    const filteredTasks = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        if (!q) return tasks
        return tasks.filter((t) => {
            return (
                (t.target_name || '').toLowerCase().includes(q) ||
                (t.target_display_name || '').toLowerCase().includes(q) ||
                (t.line_user_id || '').toLowerCase().includes(q) ||
                (t.student_number || '').toLowerCase().includes(q)
            )
        })
    }, [tasks, searchQuery])

    const pendingFilteredTasks = useMemo(
        () => filteredTasks.filter((t) => t.status === 'pending'),
        [filteredTasks]
    )

    const allPendingSelected =
        pendingFilteredTasks.length > 0 &&
        pendingFilteredTasks.every((t) => selectedIds.has(t.id))

    const loadTasks = async (targetStatus: DisplayNameFilterStatus = filterStatus) => {
        setLoadingList(true)
        try {
            const res = await getLineDisplayNameTasksAction({ status: targetStatus })
            if (res.success) {
                setTasks(res.tasks)
                setCounts(res.counts)
                setErrorMessage(undefined)
                setIsMigrationRequired(false)
                setSelectedIds(new Set())
            } else {
                setErrorMessage(res.error || '一覧の取得に失敗しました')
                setIsMigrationRequired(Boolean(res.migrationRequired))
                toast.error(res.error || '一覧の取得に失敗しました')
            }
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, '一覧の取得に失敗しました'))
        } finally {
            setLoadingList(false)
        }
    }

    const handleFilterChange = async (nextStatus: DisplayNameFilterStatus) => {
        setFilterStatus(nextStatus)
        await loadTasks(nextStatus)
    }

    const handleCopyDisplayName = async (task: LineDisplayNameTaskRecord) => {
        try {
            await navigator.clipboard.writeText(task.target_display_name)
            setCopiedId(task.id)
            toast.success(`「${task.target_display_name}」をコピーしました`)
            setTimeout(() => {
                setCopiedId((prev) => (prev === task.id ? null : prev))
            }, 1500)
        } catch {
            toast.error('クリップボードへのコピーに失敗しました')
        }
    }

    const toggleSelectAllPending = () => {
        if (allPendingSelected) {
            setSelectedIds(new Set())
        } else {
            setSelectedIds(new Set(pendingFilteredTasks.map((t) => t.id)))
        }
    }

    const toggleSelectRow = (taskId: string) => {
        setSelectedIds((prev) => {
            const next = new Set(prev)
            if (next.has(taskId)) next.delete(taskId)
            else next.add(taskId)
            return next
        })
    }

    const setRowProcessing = (taskId: string, active: boolean) => {
        setProcessingIds((prev) => {
            const next = new Set(prev)
            if (active) next.add(taskId)
            else next.delete(taskId)
            return next
        })
    }

    const handleCompleteTask = async (task: LineDisplayNameTaskRecord) => {
        setRowProcessing(task.id, true)
        try {
            const res = await markLineDisplayNameTaskCompletedAction(task.id)
            if (!res.success) {
                toast.error(res.error || '完了処理に失敗しました')
                return
            }
            toast.success(`「${task.target_display_name}」を完了にしました`)
            await loadTasks(filterStatus)
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, '完了処理に失敗しました'))
        } finally {
            setRowProcessing(task.id, false)
        }
    }

    const handleFailTask = async (task: LineDisplayNameTaskRecord) => {
        setRowProcessing(task.id, true)
        try {
            const res = await markLineDisplayNameTaskFailedAction(
                task.id,
                'マネージャー画面での変更作業に失敗（手動マーク）'
            )
            if (!res.success) {
                toast.error(res.error || '失敗状態の更新に失敗しました')
                return
            }
            toast.info(`「${task.target_display_name}」を失敗として記録しました`)
            await loadTasks(filterStatus)
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, '失敗状態の更新に失敗しました'))
        } finally {
            setRowProcessing(task.id, false)
        }
    }

    const handleReopenTask = async (task: LineDisplayNameTaskRecord) => {
        setRowProcessing(task.id, true)
        try {
            const res = await reopenLineDisplayNameTaskAction(task.id)
            if (!res.success) {
                toast.error(res.error || '未処理への差し戻しに失敗しました')
                return
            }
            toast.success(`「${task.target_display_name}」を未処理に戻しました`)
            await loadTasks(filterStatus)
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, '未処理への差し戻しに失敗しました'))
        } finally {
            setRowProcessing(task.id, false)
        }
    }

    const handleBulkComplete = async () => {
        if (selectedIds.size === 0) return
        setBulkCompleting(true)
        try {
            const res = await bulkCompleteLineDisplayNameTasksAction(Array.from(selectedIds))
            if (!res.success) {
                toast.error(res.error || '一括完了に失敗しました')
                return
            }
            toast.success(`${res.updatedCount}件のタスクを完了にしました`)
            await loadTasks(filterStatus)
        } catch (err: unknown) {
            toast.error(getErrorMessage(err, '一括完了に失敗しました'))
        } finally {
            setBulkCompleting(false)
        }
    }

    return (
        <div className="space-y-5">
            {/* マイグレーション未適用 / エラーバナー */}
            {(isMigrationRequired || errorMessage) && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-4 text-sm text-amber-900 flex items-start gap-3">
                    <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                        <p className="font-semibold">
                            {isMigrationRequired
                                ? 'データベースマイグレーションの適用が必要です'
                                : 'データの読み込み中にエラーが発生しました'}
                        </p>
                        <p className="text-xs text-amber-800">{errorMessage}</p>
                        {isMigrationRequired && (
                            <p className="text-xs font-mono text-amber-900/90">
                                supabase/migrations/20261207000000_create_line_display_name_tasks.sql
                            </p>
                        )}
                    </div>
                </div>
            )}

            {/* KPI サマリーカード */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Card className="border-amber-200/80 bg-amber-50/40">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-amber-800">未処理タスク</p>
                            <p className="text-2xl font-bold text-amber-950 mt-0.5">{counts.pending}</p>
                        </div>
                        <div className="h-9 w-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                            <Clock className="h-5 w-5" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-emerald-200/80 bg-emerald-50/30">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-emerald-800">完了済み</p>
                            <p className="text-2xl font-bold text-emerald-950 mt-0.5">{counts.completed}</p>
                        </div>
                        <div className="h-9 w-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                            <CheckCircle2 className="h-5 w-5" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-rose-200/80 bg-rose-50/30">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-rose-800">失敗 / 要再確認</p>
                            <p className="text-2xl font-bold text-rose-950 mt-0.5">{counts.failed}</p>
                        </div>
                        <div className="h-9 w-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center">
                            <XCircle className="h-5 w-5" />
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* フィルター・検索・更新ツールバー */}
            <Card>
                <CardContent className="p-4 space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            {(
                                [
                                    { key: 'pending', label: `未処理 (${counts.pending})` },
                                    { key: 'completed', label: `完了 (${counts.completed})` },
                                    { key: 'failed', label: `失敗 (${counts.failed})` },
                                    { key: 'all', label: `すべて (${counts.total})` },
                                ] as const
                            ).map((tab) => {
                                const isActive = filterStatus === tab.key
                                return (
                                    <Button
                                        key={tab.key}
                                        type="button"
                                        size="sm"
                                        variant={isActive ? 'default' : 'outline'}
                                        onClick={() => handleFilterChange(tab.key)}
                                        disabled={loadingList}
                                        className={
                                            isActive
                                                ? 'bg-sky-600 hover:bg-sky-700 text-white'
                                                : 'text-slate-600'
                                        }
                                    >
                                        {tab.label}
                                    </Button>
                                )
                            })}
                        </div>

                        <div className="flex items-center gap-2 w-full lg:w-auto">
                            <div className="relative flex-1 lg:w-72">
                                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <Input
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="対象者名・変更後表示名・LINE IDで検索"
                                    className="pl-9 h-9 text-sm"
                                />
                            </div>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => loadTasks(filterStatus)}
                                disabled={loadingList}
                                className="h-9 shrink-0"
                            >
                                {loadingList ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                    <RefreshCw className="h-4 w-4" />
                                )}
                                <span className="ml-1.5 hidden sm:inline">更新</span>
                            </Button>
                        </div>
                    </div>

                    {/* 一括完了バー */}
                    {selectedIds.size > 0 && (
                        <div className="flex items-center justify-between gap-3 rounded-lg bg-sky-50 border border-sky-200 px-3 py-2">
                            <span className="text-xs font-semibold text-sky-900">
                                {selectedIds.size} 件の未処理タスクを選択中
                            </span>
                            <Button
                                type="button"
                                size="sm"
                                onClick={handleBulkComplete}
                                disabled={bulkCompleting}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white h-8 text-xs"
                            >
                                {bulkCompleting ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                                ) : (
                                    <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                                )}
                                選択した {selectedIds.size} 件を完了にする
                            </Button>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* 空状態 */}
            {filteredTasks.length === 0 ? (
                <Card>
                    <CardContent className="py-12 px-4 text-center space-y-2">
                        <div className="mx-auto h-11 w-11 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center">
                            <UserCog className="h-5 w-5" />
                        </div>
                        <p className="text-sm font-semibold text-slate-800">
                            {filterStatus === 'pending'
                                ? '未処理の表示名変更タスクはありません'
                                : '該当する変更タスクはありません'}
                        </p>
                        <p className="text-xs text-slate-500 max-w-md mx-auto">
                            本部公式LINE（{OFFICIAL_LINE_BOT_BASIC_ID}）に紐づく顧客の氏名確認・ステータス区分変更・担当コーチ変更が発生すると自動的にここへ追加されます。
                        </p>
                    </CardContent>
                </Card>
            ) : (
                <>
                    {/* デスクトップテーブル */}
                    <Card className="hidden md:block overflow-hidden">
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow className="bg-slate-50/80">
                                        <TableHead className="w-10">
                                            {pendingFilteredTasks.length > 0 && (
                                                <Checkbox
                                                    checked={allPendingSelected}
                                                    onCheckedChange={toggleSelectAllPending}
                                                    aria-label="未処理タスクをすべて選択"
                                                />
                                            )}
                                        </TableHead>
                                        <TableHead>対象者名</TableHead>
                                        <TableHead>変更後表示名</TableHead>
                                        <TableHead>区分・トリガー</TableHead>
                                        <TableHead>状態</TableHead>
                                        <TableHead>作成日時</TableHead>
                                        <TableHead className="text-right">操作</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredTasks.map((task) => {
                                        const isProcessing = processingIds.has(task.id)
                                        const isPending = task.status === 'pending'
                                        const isCopied = copiedId === task.id
                                        return (
                                            <TableRow key={task.id} className="hover:bg-slate-50/60">
                                                <TableCell>
                                                    {isPending && (
                                                        <Checkbox
                                                            checked={selectedIds.has(task.id)}
                                                            onCheckedChange={() => toggleSelectRow(task.id)}
                                                            aria-label={`${task.target_name} を選択`}
                                                        />
                                                    )}
                                                </TableCell>
                                                <TableCell className="align-top">
                                                    <div className="space-y-1 min-w-0">
                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                            {task.student_id ? (
                                                                <Link
                                                                    href={`/customers/${task.student_id}`}
                                                                    className="font-semibold text-slate-900 hover:text-sky-700 inline-flex items-center gap-1"
                                                                >
                                                                    <span>{task.target_name}</span>
                                                                    <ExternalLink className="h-3 w-3 text-slate-400" />
                                                                </Link>
                                                            ) : (
                                                                <span className="font-semibold text-slate-900">
                                                                    {task.target_name}
                                                                </span>
                                                            )}
                                                            {task.student_number && (
                                                                <Badge
                                                                    variant="outline"
                                                                    className="text-[10px] font-mono bg-sky-50 text-sky-700 border-sky-200 px-1.5 py-0"
                                                                >
                                                                    #{task.student_number}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        <p className="text-[11px] font-mono text-slate-400 truncate max-w-[230px]">
                                                            {task.line_user_id}
                                                        </p>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="align-top">
                                                    <div className="flex items-center gap-2">
                                                        <code className="rounded-md bg-slate-100 border border-slate-200 px-2.5 py-1 text-sm font-semibold text-slate-900">
                                                            {task.target_display_name}
                                                        </code>
                                                        <Button
                                                            type="button"
                                                            size="icon"
                                                            variant="ghost"
                                                            className="h-8 w-8 text-slate-500 hover:text-slate-900"
                                                            onClick={() => handleCopyDisplayName(task)}
                                                            title="変更後表示名をコピー"
                                                        >
                                                            {isCopied ? (
                                                                <Check className="h-4 w-4 text-emerald-600" />
                                                            ) : (
                                                                <Copy className="h-4 w-4" />
                                                            )}
                                                        </Button>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="align-top">
                                                    <div className="flex flex-wrap gap-1.5">
                                                        {task.status_category && (
                                                            <Badge
                                                                variant="outline"
                                                                className={`text-[11px] ${CATEGORY_BADGE_CLASSES[task.status_category]}`}
                                                            >
                                                                {LINE_STATUS_CATEGORY_LABELS[task.status_category]}
                                                            </Badge>
                                                        )}
                                                        <Badge
                                                            variant="outline"
                                                            className="text-[11px] bg-slate-50 text-slate-700 border-slate-200"
                                                        >
                                                            {LINE_DISPLAY_NAME_TRIGGER_LABELS[task.trigger_reason] ||
                                                                task.trigger_reason}
                                                        </Badge>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="align-top">
                                                    <div className="space-y-1">
                                                        <Badge
                                                            variant="outline"
                                                            className={`text-[11px] ${STATUS_BADGE_CLASSES[task.status]}`}
                                                        >
                                                            {LINE_DISPLAY_NAME_TASK_STATUS_LABELS[task.status]}
                                                        </Badge>
                                                        {task.error_message && (
                                                            <p className="text-[11px] text-rose-600 max-w-[180px] break-words">
                                                                {task.error_message}
                                                            </p>
                                                        )}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="align-top text-xs text-slate-600 whitespace-nowrap">
                                                    <div>{formatJstDateTime(task.created_at)}</div>
                                                    {task.processed_at && (
                                                        <div className="text-[11px] text-slate-400 mt-0.5">
                                                            処理: {formatJstDateTime(task.processed_at)}
                                                        </div>
                                                    )}
                                                </TableCell>
                                                <TableCell className="align-top text-right">
                                                    <div className="inline-flex items-center justify-end gap-1.5">
                                                        {isPending ? (
                                                            <>
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    onClick={() => handleCompleteTask(task)}
                                                                    disabled={isProcessing}
                                                                    className="bg-emerald-600 hover:bg-emerald-700 text-white h-8 text-xs"
                                                                >
                                                                    {isProcessing ? (
                                                                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                                                                    ) : (
                                                                        <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                                                                    )}
                                                                    完了にする
                                                                </Button>
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    onClick={() => handleFailTask(task)}
                                                                    disabled={isProcessing}
                                                                    className="h-8 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                                                                >
                                                                    失敗
                                                                </Button>
                                                            </>
                                                        ) : (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                onClick={() => handleReopenTask(task)}
                                                                disabled={isProcessing}
                                                                className="h-8 text-xs text-slate-700"
                                                            >
                                                                {isProcessing ? (
                                                                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                                                                ) : (
                                                                    <RotateCcw className="h-3.5 w-3.5 mr-1" />
                                                                )}
                                                                未処理に戻す
                                                            </Button>
                                                        )}
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        )
                                    })}
                                </TableBody>
                            </Table>
                        </div>
                    </Card>

                    {/* モバイルカードビュー */}
                    <div className="space-y-3 md:hidden">
                        {filteredTasks.map((task) => {
                            const isProcessing = processingIds.has(task.id)
                            const isPending = task.status === 'pending'
                            const isCopied = copiedId === task.id
                            return (
                                <Card key={task.id} className="overflow-hidden">
                                    <CardContent className="p-4 space-y-3">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-start gap-2.5 min-w-0">
                                                {isPending && (
                                                    <Checkbox
                                                        checked={selectedIds.has(task.id)}
                                                        onCheckedChange={() => toggleSelectRow(task.id)}
                                                        className="mt-1"
                                                        aria-label={`${task.target_name} を選択`}
                                                    />
                                                )}
                                                <div className="min-w-0 space-y-1">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        {task.student_id ? (
                                                            <Link
                                                                href={`/customers/${task.student_id}`}
                                                                className="font-semibold text-slate-900 hover:text-sky-700 inline-flex items-center gap-1 break-words"
                                                            >
                                                                <span>{task.target_name}</span>
                                                                <ExternalLink className="h-3 w-3 text-slate-400 shrink-0" />
                                                            </Link>
                                                        ) : (
                                                            <span className="font-semibold text-slate-900 break-words">
                                                                {task.target_name}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-[11px] font-mono text-slate-400 truncate">
                                                        {task.line_user_id}
                                                    </p>
                                                </div>
                                            </div>
                                            <Badge
                                                variant="outline"
                                                className={`text-[11px] shrink-0 ${STATUS_BADGE_CLASSES[task.status]}`}
                                            >
                                                {LINE_DISPLAY_NAME_TASK_STATUS_LABELS[task.status]}
                                            </Badge>
                                        </div>

                                        <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                                            <span className="text-sm font-bold text-slate-900 break-words min-w-0">
                                                {task.target_display_name}
                                            </span>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                className="h-8 px-2 shrink-0 text-slate-600"
                                                onClick={() => handleCopyDisplayName(task)}
                                            >
                                                {isCopied ? (
                                                    <Check className="h-4 w-4 text-emerald-600" />
                                                ) : (
                                                    <Copy className="h-4 w-4" />
                                                )}
                                            </Button>
                                        </div>

                                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                                            <div className="flex flex-wrap gap-1.5">
                                                {task.status_category && (
                                                    <Badge
                                                        variant="outline"
                                                        className={`text-[11px] ${CATEGORY_BADGE_CLASSES[task.status_category]}`}
                                                    >
                                                        {LINE_STATUS_CATEGORY_LABELS[task.status_category]}
                                                    </Badge>
                                                )}
                                                <Badge
                                                    variant="outline"
                                                    className="text-[11px] bg-slate-50 text-slate-700 border-slate-200"
                                                >
                                                    {LINE_DISPLAY_NAME_TRIGGER_LABELS[task.trigger_reason] ||
                                                        task.trigger_reason}
                                                </Badge>
                                            </div>
                                            <span>{formatJstDateTime(task.created_at)}</span>
                                        </div>

                                        {task.error_message && (
                                            <p className="text-xs text-rose-600 break-words">
                                                {task.error_message}
                                            </p>
                                        )}

                                        <div className="flex items-center gap-2 pt-1">
                                            {isPending ? (
                                                <>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        onClick={() => handleCompleteTask(task)}
                                                        disabled={isProcessing}
                                                        className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white h-9 text-xs"
                                                    >
                                                        {isProcessing ? (
                                                            <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                                                        ) : (
                                                            <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                                                        )}
                                                        完了にする
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        onClick={() => handleFailTask(task)}
                                                        disabled={isProcessing}
                                                        className="h-9 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                                                    >
                                                        失敗
                                                    </Button>
                                                </>
                                            ) : (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => handleReopenTask(task)}
                                                    disabled={isProcessing}
                                                    className="w-full h-9 text-xs text-slate-700"
                                                >
                                                    {isProcessing ? (
                                                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                                                    ) : (
                                                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                                                    )}
                                                    未処理に戻す
                                                </Button>
                                            )}
                                        </div>
                                    </CardContent>
                                </Card>
                            )
                        })}
                    </div>
                </>
            )}
        </div>
    )
}
