'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import {
    AlertCircle,
    Check,
    CheckCircle2,
    ChevronRight,
    Clock,
    Copy,
    ExternalLink,
    Link2,
    Loader2,
    MessageSquare,
    Search,
    Smartphone,
    Sparkles,
    User,
    Users,
} from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { toast } from 'sonner'
import {
    COACH_ONBOARDING_STEPS,
    formatOnboardingDateTime,
    getGoogleChatJoinSourceLabel,
    type AdminCoachOnboardingRow,
} from '@/lib/coach-onboarding'
import {
    quickSetupCoachLineByAdmin,
    triggerCoachGoogleChatProvisionByAdmin,
    updateCoachGoogleChatJoinStatusByAdmin,
    updateCoachOnboardingLinksByAdmin,
} from '@/actions/coach-onboarding'
import { buildCoachLineOnlyInviteMessage } from '@/lib/coach-line-guide'

interface CoachOnboardingAdminTableProps {
    rows: AdminCoachOnboardingRow[]
}

type FilterMode = 'all' | 'in_progress' | 'waiting_admin' | 'chat_unjoined' | 'completed'

export function CoachOnboardingAdminTable({ rows }: CoachOnboardingAdminTableProps) {
    const router = useRouter()
    const [filter, setFilter] = useState<FilterMode>('all')
    const [query, setQuery] = useState('')

    // リンク設定モーダル用
    const [editingRow, setEditingRow] = useState<AdminCoachOnboardingRow | null>(null)
    const [lineUrlInput, setLineUrlInput] = useState('')
    const [chatUrlInput, setChatUrlInput] = useState('')
    const [saving, setSaving] = useState(false)
    const [provisioningChat, setProvisioningChat] = useState(false)
    const [approvingGlobalChat, setApprovingGlobalChat] = useState(false)
    const [updatingChatJoin, setUpdatingChatJoin] = useState(false)
    const [copiedGmail, setCopiedGmail] = useState(false)
    const [copiedLineTemplate, setCopiedLineTemplate] = useState(false)
    // LINE クイック登録用（Channel ID + Channel Secret / 旧長期トークン互換）
    const [lineChannelIdInput, setLineChannelIdInput] = useState('')
    const [lineTokenInput, setLineTokenInput] = useState('')
    const [lineFriendUrlInput, setLineFriendUrlInput] = useState('')
    const [lineSecretInput, setLineSecretInput] = useState('')
    const [sendLineAutoNotice, setSendLineAutoNotice] = useState(true)
    const [quickSettingLine, setQuickSettingLine] = useState(false)

    // KPI集計（URL未登録だけでなく、別Gmail承認待ち pending_approval も本部対応待ちに含める）
    const inProgressRows = rows.filter((r) => !r.summary.isCompleted)
    const waitingAdminRows = rows.filter(
        (r) =>
            !r.summary.isCompleted &&
            (r.summary.waitingAdminStep !== null ||
                r.summary.globalChatInviteStatus === 'pending_approval')
    )
    const chatUnjoinedRows = rows.filter(
        (r) => r.summary.googleChatInvite.isUnjoinedAfterInvite
    )
    const stagnantRows = inProgressRows.filter((r) => r.summary.stagnantDays >= 3)
    const completedRows = rows.filter((r) => r.summary.isCompleted)

    // フィルタリング
    const filteredRows = rows.filter((row) => {
        if (filter === 'in_progress' && row.summary.isCompleted) return false
        if (
            filter === 'waiting_admin' &&
            (row.summary.isCompleted ||
                (row.summary.waitingAdminStep === null &&
                    row.summary.globalChatInviteStatus !== 'pending_approval'))
        ) {
            return false
        }
        if (filter === 'chat_unjoined' && !row.summary.googleChatInvite.isUnjoinedAfterInvite) {
            return false
        }
        if (filter === 'completed' && !row.summary.isCompleted) return false

        if (query.trim()) {
            const q = query.toLowerCase()
            const matchName = (row.fullName || '').toLowerCase().includes(q)
            const matchEmail = (row.email || '').toLowerCase().includes(q)
            if (!matchName && !matchEmail) return false
        }
        return true
    })

    const openEditDialog = (row: AdminCoachOnboardingRow) => {
        setEditingRow(row)
        setLineUrlInput(row.summary.effectiveLineAdminUrl || '')
        setChatUrlInput(row.summary.effectiveGoogleChatSpaceUrl || '')
        setLineChannelIdInput('')
        setLineTokenInput('')
        setLineFriendUrlInput('')
        setLineSecretInput('')
        setSendLineAutoNotice(true)
        setCopiedGmail(false)
        setCopiedLineTemplate(false)
    }

    const handleSaveLinks = async () => {
        if (!editingRow) return
        setSaving(true)
        try {
            const res = await updateCoachOnboardingLinksByAdmin(editingRow.coachId, {
                lineAdminInviteUrl: lineUrlInput,
                googleChatSpaceUrl: chatUrlInput,
            })
            if (!res.success) {
                toast.error(res.error || 'リンクの保存に失敗しました')
                return
            }
            toast.success(`${editingRow.fullName} コーチの招待URL・Chatリンクを更新しました`)
            setEditingRow(null)
            router.refresh()
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setSaving(false)
        }
    }

    const handleCopyGmail = async (email: string) => {
        try {
            await navigator.clipboard.writeText(email)
            setCopiedGmail(true)
            toast.success(`Gmail（${email}）をコピーしました`)
            setTimeout(() => setCopiedGmail(false), 2000)
        } catch {
            toast.error('コピーに失敗しました')
        }
    }

    const handleCopyLineTemplate = async () => {
        if (!editingRow || !lineUrlInput.trim()) return
        try {
            const message = buildCoachLineOnlyInviteMessage({
                coachName: editingRow.fullName,
                lineInviteUrl: lineUrlInput.trim(),
            })
            await navigator.clipboard.writeText(message)
            setCopiedLineTemplate(true)
            toast.success(`${editingRow.fullName} コーチへのLINE招待案内文をコピーしました`)
            setTimeout(() => setCopiedLineTemplate(false), 2500)
        } catch {
            toast.error('案内文のコピーに失敗しました')
        }
    }

    const handleAutoProvisionGoogleChat = async (approveGlobalInvite: boolean = false) => {
        if (!editingRow) return
        if (approveGlobalInvite) setApprovingGlobalChat(true)
        else setProvisioningChat(true)

        try {
            const res = await triggerCoachGoogleChatProvisionByAdmin(editingRow.coachId, {
                approveGlobalInvite,
            })
            if (!res.success) {
                toast.error(res.error || 'Google Chat自動作成に失敗しました')
                return
            }
            if ('spaceUrl' in res && res.spaceUrl) {
                setChatUrlInput(res.spaceUrl)
            }
            setEditingRow((prev) =>
                prev
                    ? {
                          ...prev,
                          summary: {
                              ...prev.summary,
                              effectiveGoogleChatSpaceUrl:
                                  ('spaceUrl' in res && res.spaceUrl) ||
                                  prev.summary.effectiveGoogleChatSpaceUrl,
                              globalChatInviteStatus:
                                  ('globalInviteStatus' in res && res.globalInviteStatus) ||
                                  prev.summary.globalChatInviteStatus,
                          },
                      }
                    : null
            )
            if ('globalInviteStatus' in res && res.globalInviteStatus === 'pending_approval') {
                toast.success('専用スペースを作成しました（別Gmailのため【全体】スペース招待は承認待ちです）')
            } else {
                toast.success('専用スペース作成と【全体】スペース招待が完了しました！')
            }
            router.refresh()
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setProvisioningChat(false)
            setApprovingGlobalChat(false)
        }
    }

    const handleQuickSetupLine = async () => {
        if (!editingRow) return
        const hasSecretPair = Boolean(lineChannelIdInput.trim() && lineSecretInput.trim())
        const hasLegacyToken = Boolean(lineTokenInput.trim())
        if ((!hasSecretPair && !hasLegacyToken) || !lineFriendUrlInput.trim() || !lineUrlInput.trim()) {
            toast.error('Channel ID・Channel Secret（またはアクセストークン）・友だち追加URL・管理者招待URLを入力してください')
            return
        }
        setQuickSettingLine(true)
        try {
            const res = await quickSetupCoachLineByAdmin(editingRow.coachId, {
                channelId: lineChannelIdInput.trim() || null,
                channelSecret: lineSecretInput.trim() || null,
                channelAccessToken: lineTokenInput.trim() || null,
                lineFriendUrl: lineFriendUrlInput.trim(),
                lineAdminInviteUrl: lineUrlInput.trim(),
                sendCoachNotification: sendLineAutoNotice,
            })
            if (!res.success) {
                toast.error(res.error || 'LINE一括セットアップに失敗しました')
                return
            }
            if ('webhookTestWarning' in res && res.webhookTestWarning) {
                toast.warning(
                    `LINE設定を保存しましたが、Webhook疎通に注意があります: ${res.webhookTestWarning}`
                )
            } else {
                const resolvedBotName = 'botName' in res ? res.botName : undefined
                toast.success(
                    `${resolvedBotName || editingRow.fullName} のLINE設定・Webhook検証${sendLineAutoNotice ? '・コーチ自動案内' : ''}が完了しました！`
                )
            }
            setLineChannelIdInput('')
            setLineTokenInput('')
            setLineSecretInput('')
            router.refresh()
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setQuickSettingLine(false)
        }
    }

    const handleToggleChatJoin = async (coachId: string, joined: boolean) => {
        setUpdatingChatJoin(true)
        try {
            const res = await updateCoachGoogleChatJoinStatusByAdmin(coachId, { joined })
            if (!res.success) {
                toast.error(res.error || 'Chat参加ステータスの更新に失敗しました')
                return
            }
            toast.success(
                joined
                    ? res.completedAll
                        ? 'Google Chat参加済みを記録し、全オンボーディングを完了確定しました'
                        : 'Google Chat参加済み（管理者手動確認）を記録しました'
                    : 'Google Chat参加ステータスを未参加に戻しました'
            )
            setEditingRow((prev) => {
                if (!prev || prev.coachId !== coachId) return prev
                const nowIso = new Date().toISOString()
                return {
                    ...prev,
                    summary: {
                        ...prev.summary,
                        googleChatInvite: {
                            ...prev.summary.googleChatInvite,
                            status: joined
                                ? 'joined'
                                : prev.summary.googleChatInvite.invitedAt ||
                                    prev.summary.googleChatInvite.spaceUrl
                                  ? 'invited_pending'
                                  : 'not_invited',
                            isJoined: joined,
                            isUnjoinedAfterInvite:
                                !joined &&
                                Boolean(
                                    prev.summary.googleChatInvite.invitedAt ||
                                        prev.summary.googleChatInvite.spaceUrl
                                ),
                            joinedAt: joined ? nowIso : null,
                            joinSource: joined ? 'admin_manual' : null,
                            unjoinedDays: joined ? null : 0,
                        },
                    },
                }
            })
            router.refresh()
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setUpdatingChatJoin(false)
        }
    }

    const formatDateTime = (iso?: string | null) => formatOnboardingDateTime(iso)

    return (
        <div className="space-y-6">
            {/* サマリーKPIカード */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <Card className="border-slate-200">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-slate-500">進行中</p>
                            <p className="text-2xl font-extrabold text-blue-600 mt-0.5">
                                {inProgressRows.length}
                                <span className="text-xs font-normal text-slate-500 ml-1">名</span>
                            </p>
                        </div>
                        <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600">
                            <Users className="h-5 w-5" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-amber-200 bg-amber-50/30">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-amber-800">⑤⑥準備・承認待ち</p>
                            <p className="text-2xl font-extrabold text-amber-600 mt-0.5">
                                {waitingAdminRows.length}
                                <span className="text-xs font-normal text-amber-700 ml-1">名</span>
                            </p>
                        </div>
                        <div className="p-2.5 rounded-xl bg-amber-100 text-amber-700">
                            <Link2 className="h-5 w-5" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-red-200 bg-red-50/20">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-red-700">3日以上滞留</p>
                            <p className="text-2xl font-extrabold text-red-600 mt-0.5">
                                {stagnantRows.length}
                                <span className="text-xs font-normal text-red-600 ml-1">名</span>
                            </p>
                        </div>
                        <div className="p-2.5 rounded-xl bg-red-100 text-red-600">
                            <Clock className="h-5 w-5" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-emerald-200 bg-emerald-50/20">
                    <CardContent className="p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-medium text-emerald-800">完了済</p>
                            <p className="text-2xl font-extrabold text-emerald-600 mt-0.5">
                                {completedRows.length}
                                <span className="text-xs font-normal text-emerald-700 ml-1">名</span>
                            </p>
                        </div>
                        <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-600">
                            <CheckCircle2 className="h-5 w-5" />
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* フィルタ＆検索バー */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap gap-1.5">
                    {(
                        [
                            { id: 'all', label: `すべて (${rows.length})` },
                            { id: 'in_progress', label: `進行中 (${inProgressRows.length})` },
                            { id: 'waiting_admin', label: `準備・承認待ち (${waitingAdminRows.length})` },
                            { id: 'chat_unjoined', label: `Chat未参加 (${chatUnjoinedRows.length})` },
                            { id: 'completed', label: `完了済 (${completedRows.length})` },
                        ] as const
                    ).map((tab) => (
                        <Button
                            key={tab.id}
                            type="button"
                            size="sm"
                            variant={filter === tab.id ? 'default' : 'outline'}
                            onClick={() => setFilter(tab.id)}
                            className={`h-8 text-xs font-semibold rounded-lg ${
                                tab.id === 'chat_unjoined' && filter !== 'chat_unjoined' && chatUnjoinedRows.length > 0
                                    ? 'border-amber-300 text-amber-800 bg-amber-50/60 hover:bg-amber-100'
                                    : ''
                            }`}
                        >
                            {tab.label}
                        </Button>
                    ))}
                </div>

                <div className="relative w-full sm:w-64">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="コーチ名・メールで検索"
                        className="pl-9 h-9 text-xs bg-white"
                    />
                </div>
            </div>

            {/* 進捗一覧テーブル */}
            <div className="border rounded-xl bg-white overflow-x-auto shadow-xs">
                <Table>
                    <TableHeader>
                        <TableRow className="bg-slate-50/80">
                            <TableHead className="min-w-[180px]">コーチ</TableHead>
                            <TableHead className="min-w-[210px]">現在ステップ・進捗</TableHead>
                            <TableHead className="w-[100px]">滞留日数</TableHead>
                            <TableHead className="min-w-[155px]">⑤ Google Chat招待</TableHead>
                            <TableHead className="min-w-[130px]">⑥ LINE招待URL</TableHead>
                            <TableHead className="text-right min-w-[180px]">操作</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {filteredRows.map((row) => {
                            const { summary } = row
                            const currentStepDef = COACH_ONBOARDING_STEPS.find(
                                (s) => s.step === summary.currentStep
                            )

                            return (
                                <TableRow key={row.coachId} className="hover:bg-slate-50/60">
                                    {/* コーチ */}
                                    <TableCell>
                                        <div className="flex items-center gap-2.5">
                                            <Avatar className="h-9 w-9 shrink-0">
                                                <AvatarImage src={row.avatarUrl || undefined} />
                                                <AvatarFallback>
                                                    <User className="h-4 w-4" />
                                                </AvatarFallback>
                                            </Avatar>
                                            <div className="min-w-0">
                                                <Link
                                                    href={`/admin/coaches/${row.coachId}`}
                                                    className="font-bold text-sm text-slate-900 hover:text-blue-600 hover:underline block truncate"
                                                >
                                                    {row.fullName}
                                                </Link>
                                                <span className="text-[11px] text-slate-500 font-mono block truncate">
                                                    {row.email}
                                                </span>
                                            </div>
                                        </div>
                                    </TableCell>

                                    {/* 現在ステップ・進捗 */}
                                    <TableCell>
                                        <div className="space-y-1.5">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                {summary.isCompleted ? (
                                                    <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-0 text-[11px]">
                                                        {summary.isManualOverride && !summary.googleChatInvite.isJoined
                                                            ? '手動完了（Chat未確認）'
                                                            : '全6ステップ完了'}
                                                    </Badge>
                                                ) : (
                                                    <>
                                                        <Badge
                                                            variant="outline"
                                                            className={`text-[11px] font-bold ${
                                                                summary.waitingAdminStep
                                                                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                                                                    : 'bg-blue-50 text-blue-700 border-blue-200'
                                                            }`}
                                                        >
                                                            STEP {summary.currentStep} / 6
                                                        </Badge>
                                                        <span className="text-xs font-semibold text-slate-800">
                                                            {currentStepDef?.shortTitle}
                                                        </span>
                                                    </>
                                                )}
                                            </div>

                                            {/* 6ステップ ミニ進捗ドット */}
                                            <div className="flex items-center gap-1">
                                                {summary.steps.map((s) => (
                                                    <div
                                                        key={s.step}
                                                        title={`STEP ${s.step}: ${s.title} (${s.status})`}
                                                        className={`h-2 flex-1 rounded-full ${
                                                            s.status === 'completed'
                                                                ? 'bg-emerald-500'
                                                                : s.status === 'waiting_admin'
                                                                    ? 'bg-amber-400'
                                                                    : s.status === 'in_progress'
                                                                        ? 'bg-blue-500'
                                                                        : 'bg-slate-200'
                                                        }`}
                                                    />
                                                ))}
                                                <span className="text-[10px] font-mono text-slate-500 ml-1">
                                                    {summary.completedCount}/6
                                                </span>
                                            </div>
                                        </div>
                                    </TableCell>

                                    {/* 滞留日数 */}
                                    <TableCell>
                                        {summary.isCompleted ? (
                                            <span className="text-xs text-slate-400">-</span>
                                        ) : summary.stagnantDays >= 3 ? (
                                            <Badge className="bg-red-100 text-red-700 hover:bg-red-100 border-0 text-xs font-bold gap-1">
                                                <AlertCircle className="h-3 w-3" />
                                                {summary.stagnantDays}日
                                            </Badge>
                                        ) : (
                                            <span className="text-xs font-semibold text-slate-700">
                                                {summary.stagnantDays}日
                                            </span>
                                        )}
                                    </TableCell>

                                    {/* ⑤ Google Chat招待ステータス */}
                                    <TableCell>
                                        {summary.googleChatInvite.status === 'joined' ? (
                                            <div className="space-y-0.5">
                                                <Badge
                                                    className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-0 text-[10px] gap-1"
                                                    title={getGoogleChatJoinSourceLabel(summary.googleChatInvite.joinSource)}
                                                >
                                                    <CheckCircle2 className="h-3 w-3" />
                                                    参加済
                                                </Badge>
                                                {summary.googleChatInvite.joinedAt && (
                                                    <div className="text-[10px] text-slate-400">
                                                        {formatDateTime(summary.googleChatInvite.joinedAt)}
                                                    </div>
                                                )}
                                                <div className="text-[10px] text-slate-400">
                                                    {getGoogleChatJoinSourceLabel(summary.googleChatInvite.joinSource)}
                                                </div>
                                            </div>
                                        ) : summary.googleChatInvite.status === 'invited_pending' ? (
                                            <div className="space-y-0.5">
                                                <Badge
                                                    className={`border-0 text-[10px] gap-1 ${
                                                        (summary.googleChatInvite.unjoinedDays ?? 0) >= 3
                                                            ? 'bg-red-100 text-red-700 hover:bg-red-100 font-bold'
                                                            : 'bg-amber-100 text-amber-800 hover:bg-amber-100 font-semibold'
                                                    }`}
                                                >
                                                    <AlertCircle className="h-3 w-3" />
                                                    未参加
                                                    {summary.googleChatInvite.unjoinedDays !== null
                                                        ? `（${summary.googleChatInvite.unjoinedDays}日）`
                                                        : ''}
                                                </Badge>
                                                {summary.globalChatInviteStatus === 'pending_approval' && (
                                                    <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 border-0 text-[10px] block w-fit">
                                                        全体招待承認待
                                                    </Badge>
                                                )}
                                                {summary.googleChatInvite.invitedAt && (
                                                    <div className="text-[10px] text-slate-500">
                                                        招待: {formatDateTime(summary.googleChatInvite.invitedAt)}
                                                    </div>
                                                )}
                                            </div>
                                        ) : (
                                            <Badge variant="outline" className="text-slate-500 border-slate-200 text-[10px]">
                                                未招待
                                            </Badge>
                                        )}
                                    </TableCell>

                                    {/* ⑥ LINE招待URL */}
                                    <TableCell>
                                        {summary.effectiveLineAdminUrl ? (
                                            <div className="space-y-0.5">
                                                {summary.isLineUrlExpired ? (
                                                    <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 border-0 text-[10px]">
                                                        24h経過・要再発行
                                                    </Badge>
                                                ) : (
                                                    <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100 border-0 text-[10px]">
                                                        有効化済
                                                    </Badge>
                                                )}
                                                {summary.lineUrlUpdatedAt && (
                                                    <div className="text-[10px] text-slate-400">
                                                        {formatDateTime(summary.lineUrlUpdatedAt)}
                                                    </div>
                                                )}
                                            </div>
                                        ) : (
                                            <Badge variant="outline" className="text-slate-500 border-slate-200 text-[10px]">
                                                未登録
                                            </Badge>
                                        )}
                                    </TableCell>

                                    {/* 操作 */}
                                    <TableCell className="text-right">
                                        <div className="flex items-center justify-end gap-1.5">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant={summary.waitingAdminStep ? 'default' : 'outline'}
                                                onClick={() => openEditDialog(row)}
                                                className={`h-8 text-xs font-semibold gap-1 ${
                                                    summary.waitingAdminStep
                                                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                                        : ''
                                                }`}
                                            >
                                                <Link2 className="h-3.5 w-3.5" />
                                                URL・リンク設定
                                            </Button>
                                            <Button variant="ghost" size="icon" asChild className="h-8 w-8">
                                                <Link href={`/admin/coaches/${row.coachId}`} title="コーチ詳細">
                                                    <ChevronRight className="h-4 w-4" />
                                                </Link>
                                            </Button>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            )
                        })}

                        {filteredRows.length === 0 && (
                            <TableRow>
                                <TableCell colSpan={6} className="text-center py-10 text-sm text-slate-500">
                                    該当するコーチが見つかりません。
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>

            {/* ⑤ Google Chatリンク & ⑥ LINE招待・一括セットアップダイアログ */}
            <Dialog open={!!editingRow} onOpenChange={(open) => !open && setEditingRow(null)}>
                <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
                            <Link2 className="h-5 w-5 text-blue-600" />
                            Chat自動作成・LINE 3項目クイック設定
                        </DialogTitle>
                        <DialogDescription className="text-xs sm:text-sm">
                            {editingRow?.fullName} コーチのSTEP 5（Google Chat）およびSTEP 6（公式LINE）を設定・自動実行します。
                        </DialogDescription>
                    </DialogHeader>

                    {editingRow && (
                        <div className="space-y-4 py-2">
                            {/* ⑤ Google Chatスペースリンク & 自動作成 */}
                            <div className="p-3.5 rounded-xl border border-blue-200 bg-blue-50/40 space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <Label
                                        htmlFor="admin_gchat_space_url"
                                        className="text-xs font-bold text-blue-950 flex items-center gap-1.5"
                                    >
                                        <MessageSquare className="h-4 w-4 text-blue-600" />
                                        STEP 5: Google Chat スペース設定
                                    </Label>
                                    {editingRow.summary.globalChatInviteStatus === 'invited' && (
                                        <Badge className="bg-blue-600 text-white border-0 text-[10px]">
                                            2スペース招待済
                                        </Badge>
                                    )}
                                    {editingRow.summary.globalChatInviteStatus === 'pending_approval' && (
                                        <Badge className="bg-amber-500 text-white border-0 text-[10px]">
                                            【全体】招待承認待ち
                                        </Badge>
                                    )}
                                </div>

                                <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white border border-blue-100 text-xs">
                                    <div className="min-w-0">
                                        <span className="text-[10px] text-slate-500 block">
                                            コーチのGoogle Chat用Gmail:
                                        </span>
                                        <span className="font-mono font-semibold text-slate-800 break-all">
                                            {editingRow.googleChatEmail || editingRow.email}
                                        </span>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() =>
                                            handleCopyGmail(editingRow.googleChatEmail || editingRow.email)
                                        }
                                        className="h-7 text-[11px] shrink-0 gap-1"
                                    >
                                        {copiedGmail ? (
                                            <>
                                                <Check className="h-3 w-3 text-emerald-600" />
                                                コピー済
                                            </>
                                        ) : (
                                            <>
                                                <Copy className="h-3 w-3" />
                                                コピー
                                            </>
                                        )}
                                    </Button>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={() => handleAutoProvisionGoogleChat(false)}
                                        disabled={provisioningChat || approvingGlobalChat}
                                        className="h-9 text-xs bg-blue-600 hover:bg-blue-700 text-white font-semibold gap-1.5"
                                    >
                                        {provisioningChat ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                                        ) : (
                                            <Sparkles className="h-3.5 w-3.5 shrink-0" />
                                        )}
                                        <span>Google Chatスペースを自動作成＆招待</span>
                                    </Button>

                                    {editingRow.summary.globalChatInviteStatus === 'pending_approval' && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={() => handleAutoProvisionGoogleChat(true)}
                                            disabled={provisioningChat || approvingGlobalChat}
                                            className="h-9 text-xs bg-amber-600 hover:bg-amber-700 text-white font-semibold gap-1.5"
                                        >
                                            {approvingGlobalChat ? (
                                                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                                            ) : (
                                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                            )}
                                            <span>【全体】スペース招待を承認して実行</span>
                                        </Button>
                                    )}
                                </div>

                                <Input
                                    id="admin_gchat_space_url"
                                    value={chatUrlInput}
                                    onChange={(e) => setChatUrlInput(e.target.value)}
                                    placeholder="https://chat.google.com/room/..."
                                    className="bg-white font-mono text-xs h-10"
                                />
                                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-white border border-blue-100 text-xs">
                                    <div className="space-y-0.5">
                                        <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                                            <span>参加ステータス:</span>
                                            {editingRow.summary.googleChatInvite.isJoined ? (
                                                <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-0 text-[10px]">
                                                    参加済（{getGoogleChatJoinSourceLabel(editingRow.summary.googleChatInvite.joinSource)}）
                                                </Badge>
                                            ) : editingRow.summary.googleChatInvite.isUnjoinedAfterInvite ? (
                                                <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 border-0 text-[10px]">
                                                    招待済・未参加
                                                    {editingRow.summary.googleChatInvite.unjoinedDays !== null
                                                        ? `（${editingRow.summary.googleChatInvite.unjoinedDays}日経過）`
                                                        : ''}
                                                </Badge>
                                            ) : (
                                                <Badge variant="outline" className="text-[10px] text-slate-500">
                                                    未招待
                                                </Badge>
                                            )}
                                        </div>
                                        {editingRow.summary.googleChatInvite.invitedAt && (
                                            <div className="text-[11px] text-slate-500">
                                                招待日時: {formatDateTime(editingRow.summary.googleChatInvite.invitedAt)}
                                            </div>
                                        )}
                                    </div>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant={editingRow.summary.googleChatInvite.isJoined ? 'outline' : 'default'}
                                        disabled={updatingChatJoin}
                                        onClick={() =>
                                            handleToggleChatJoin(
                                                editingRow.coachId,
                                                !editingRow.summary.googleChatInvite.isJoined
                                            )
                                        }
                                        className={`h-8 text-xs font-semibold gap-1 ${
                                            editingRow.summary.googleChatInvite.isJoined
                                                ? 'border-slate-300 text-slate-600'
                                                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                        }`}
                                    >
                                        {updatingChatJoin ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                            <CheckCircle2 className="h-3.5 w-3.5" />
                                        )}
                                        {editingRow.summary.googleChatInvite.isJoined
                                            ? '未参加に戻す'
                                            : '参加済みにする（手動確認）'}
                                    </Button>
                                </div>
                                <div className="flex items-center justify-between text-[11px] text-blue-800">
                                    <span>自動作成またはURL登録でSTEP 5が即有効になります。</span>
                                    <a
                                        href="https://mail.google.com/chat/u/0/"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 underline shrink-0 ml-2"
                                    >
                                        Chatを開く
                                        <ExternalLink className="h-3 w-3" />
                                    </a>
                                </div>
                            </div>

                            {/* ⑥ 公式LINE 3項目クイック登録＆自動セットアップ */}
                            <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2.5">
                                <Label
                                    htmlFor="admin_line_invite_url"
                                    className="text-xs font-bold text-emerald-950 flex items-center gap-1.5"
                                >
                                    <Smartphone className="h-4 w-4 text-emerald-600" />
                                    STEP 6: 公式LINE クイック登録（Bot取得・Webhook自動設定・案内送信）
                                </Label>

                                <div className="space-y-2">
                                    <div>
                                        <Label htmlFor="admin_line_channel_id" className="text-[11px] font-semibold text-slate-700">
                                            1. Messaging API Channel ID（15分自動発行用）
                                        </Label>
                                        <Input
                                            id="admin_line_channel_id"
                                            value={lineChannelIdInput}
                                            onChange={(e) => setLineChannelIdInput(e.target.value)}
                                            placeholder="数字の Channel ID（例: 2001234567）"
                                            className="bg-white font-mono text-xs h-9 mt-1"
                                        />
                                    </div>
                                    <div>
                                        <Label htmlFor="admin_line_secret" className="text-[11px] font-semibold text-slate-700">
                                            2. Channel Secret（AES-256-GCM暗号化保存・署名検証用）
                                        </Label>
                                        <Input
                                            id="admin_line_secret"
                                            type="password"
                                            autoComplete="new-password"
                                            value={lineSecretInput}
                                            onChange={(e) => setLineSecretInput(e.target.value)}
                                            placeholder="ボット固有の Channel Secret"
                                            className="bg-white font-mono text-xs h-9 mt-1"
                                        />
                                    </div>
                                    <div>
                                        <Label htmlFor="admin_line_friend_url" className="text-[11px] font-semibold text-slate-700">
                                            3. 友だち追加URL（お客様向け）
                                        </Label>
                                        <Input
                                            id="admin_line_friend_url"
                                            value={lineFriendUrlInput}
                                            onChange={(e) => setLineFriendUrlInput(e.target.value)}
                                            placeholder="https://lin.ee/..."
                                            className="bg-white font-mono text-xs h-9 mt-1"
                                        />
                                    </div>
                                    <div>
                                        <Label htmlFor="admin_line_invite_url" className="text-[11px] font-semibold text-slate-700">
                                            4. 公式LINE 管理者招待URL（24時間有効）
                                        </Label>
                                        <Input
                                            id="admin_line_invite_url"
                                            value={lineUrlInput}
                                            onChange={(e) => setLineUrlInput(e.target.value)}
                                            placeholder="https://manager.line.biz/invitation/..."
                                            className="bg-white font-mono text-xs h-9 mt-1"
                                        />
                                    </div>
                                    <div>
                                        <Label htmlFor="admin_line_token" className="text-[11px] font-semibold text-slate-500">
                                            （旧互換・任意）チャネルアクセストークン（長期）
                                        </Label>
                                        <Input
                                            id="admin_line_token"
                                            type="password"
                                            autoComplete="new-password"
                                            value={lineTokenInput}
                                            onChange={(e) => setLineTokenInput(e.target.value)}
                                            placeholder="Channel ID + Secret を使用するため通常は空欄"
                                            className="bg-white font-mono text-xs h-9 mt-1"
                                        />
                                    </div>
                                </div>

                                <div className="flex items-start gap-2 pt-1">
                                    <Checkbox
                                        id="send_line_auto_notice"
                                        checked={sendLineAutoNotice}
                                        onCheckedChange={(c) => setSendLineAutoNotice(c === true)}
                                        className="mt-0.5 shrink-0"
                                    />
                                    <Label htmlFor="send_line_auto_notice" className="text-[11px] text-emerald-950 leading-relaxed cursor-pointer">
                                        保存と同時に、専用Google Chat・メールへ「管理者招待URL＋登録手順」を自動送信する
                                    </Label>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={handleQuickSetupLine}
                                        disabled={
                                            quickSettingLine ||
                                            (!(lineChannelIdInput.trim() && lineSecretInput.trim()) && !lineTokenInput.trim()) ||
                                            !lineFriendUrlInput.trim() ||
                                            !lineUrlInput.trim()
                                        }
                                        className="h-9 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1.5"
                                    >
                                        {quickSettingLine ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                                        ) : (
                                            <Sparkles className="h-3.5 w-3.5 shrink-0" />
                                        )}
                                        <span>3項目を一括登録＆自動設定</span>
                                    </Button>

                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={handleCopyLineTemplate}
                                        disabled={!lineUrlInput.trim()}
                                        className="h-9 text-xs bg-white border-emerald-300 text-emerald-900 hover:bg-emerald-50 font-semibold gap-1.5"
                                    >
                                        {copiedLineTemplate ? (
                                            <>
                                                <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                                <span>案内文をコピー済</span>
                                            </>
                                        ) : (
                                            <>
                                                <Copy className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                                <span>案内文を手動コピー</span>
                                            </>
                                        )}
                                    </Button>
                                </div>

                                <p className="text-[11px] text-emerald-800 leading-relaxed">
                                    ※一括登録を実行すると、Bot名・Bot IDの自動取得、Webhook URL設定＆疎通確認、専用Google Chat紐付けまで自動で完了します（招待URLだけ更新したい場合は下の「URLリンクのみ保存」をご利用ください。※「URLリンクのみ保存」ではコーチへの自動送信は行われません）。
                                </p>
                            </div>
                        </div>
                    )}

                    <DialogFooter className="gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setEditingRow(null)}
                            disabled={saving || quickSettingLine || provisioningChat}
                        >
                            キャンセル
                        </Button>
                        <Button
                            type="button"
                            onClick={handleSaveLinks}
                            disabled={saving || quickSettingLine || provisioningChat}
                            className="bg-blue-600 hover:bg-blue-700 text-white font-bold"
                        >
                            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            URLリンクのみ保存
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
