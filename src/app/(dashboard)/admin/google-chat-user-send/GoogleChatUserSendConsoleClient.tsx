'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { toast } from 'sonner'
import {
    AlertCircle,
    AlertTriangle,
    Check,
    CheckCircle2,
    ChevronLeft,
    Copy,
    FlaskConical,
    KeyRound,
    Link2,
    Loader2,
    MessageSquareText,
    RefreshCw,
    Search,
    Send,
    Settings2,
    ShieldAlert,
    ShieldCheck,
    Trash2,
    Unplug,
    Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import type {
    GoogleChatSendLogRecord,
    GoogleChatTestSpaceConfig,
    GoogleChatUserSendConnectionStatus,
} from '@/lib/google-chat-user-send'

export interface AdminCoachSpaceRow {
    coachId: string
    fullName: string
    email: string | null
    googleChatEmail: string | null
    role: string | null
    spaceName: string | null
    spaceDisplayName: string | null
    isEnabled: boolean
    configured: boolean
    updatedAt: string | null
}

interface GoogleChatUserSendConsoleClientProps {
    initialConnection: GoogleChatUserSendConnectionStatus
    initialTestSpace: GoogleChatTestSpaceConfig | null
    initialCoaches: AdminCoachSpaceRow[]
    initialLogs: GoogleChatSendLogRecord[]
    oauthSuccess: string | null
    oauthError: string | null
    rejectedEmail: string | null
}

function formatJstTimestamp(iso: string | null | undefined): string {
    if (!iso) return '-'
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return iso
    return d.toLocaleString('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    })
}

function describeOAuthError(errorCode: string, rejectedEmail: string | null): string {
    switch (errorCode) {
        case 'unauthorized_google_account':
            return rejectedEmail
                ? `許可されていないアカウント（${rejectedEmail}）でログインされました。トークンは保存されていません。必ず info@swim-partners.com で認可してください。`
                : 'info@swim-partners.com 以外のアカウントは接続できません。トークンは保存されませんでした。'
        case 'invalid_state':
            return 'OAuth state 検証（CSRF対策）に失敗したか、認可セッションの有効期限（10分）が切れました。もう一度「接続する」から実行してください。'
        case 'missing_required_scope':
            return 'Google同意画面でメッセージ送信権限（chat.messages.create）が付与されませんでした。権限にチェックを入れて再度接続してください。'
        case 'no_refresh_token':
            return 'refresh_token が取得できませんでした。再度「接続する」ボタンを押して同意画面を完了してください。'
        case 'oauth_denied':
            return 'Googleの認可画面でキャンセルされました。'
        case 'oauth_config_missing':
            return 'Google OAuth クライアント環境変数またはトークン暗号化キーが未設定です。docs/google-chat-user-send.md の手順をご確認ください。'
        case 'forbidden':
        case 'unauthenticated':
            return '管理者アカウントでのログインが必要です。'
        default:
            return `OAuth接続処理でエラーが発生しました（コード: ${errorCode}）。`
    }
}

function looksLikeUrlOrWebhook(value: string): boolean {
    const trimmed = value.trim()
    return (
        /^https?:\/\//i.test(trimmed) ||
        trimmed.includes('chat.googleapis.com') ||
        trimmed.includes('chat.google.com') ||
        trimmed.includes('?') ||
        trimmed.includes('&') ||
        /\b(?:key|token)=/i.test(trimmed) ||
        trimmed.includes('/messages')
    )
}

export function GoogleChatUserSendConsoleClient({
    initialConnection,
    initialTestSpace,
    initialCoaches,
    initialLogs,
    oauthSuccess,
    oauthError,
    rejectedEmail,
}: GoogleChatUserSendConsoleClientProps) {
    const router = useRouter()

    const [connection, setConnection] = useState(initialConnection)
    const [testSpace, setTestSpace] = useState<GoogleChatTestSpaceConfig | null>(initialTestSpace)
    const [coaches, setCoaches] = useState<AdminCoachSpaceRow[]>(initialCoaches)
    const [logs, setLogs] = useState<GoogleChatSendLogRecord[]>(initialLogs)
    const [refreshing, setRefreshing] = useState(false)

    // OAuth操作状態
    const [copiedRedirect, setCopiedRedirect] = useState(false)
    const [disconnectDialogOpen, setDisconnectDialogOpen] = useState(false)
    const [disconnecting, setDisconnecting] = useState(false)

    // テストスペース編集＆テスト送信状態
    const [testSpaceInput, setTestSpaceInput] = useState(initialTestSpace?.spaceName || '')
    const [testSpaceMemoInput, setTestSpaceMemoInput] = useState(
        initialTestSpace?.spaceDisplayName || ''
    )
    const [savingTestSpace, setSavingTestSpace] = useState(false)
    const [testMessageText, setTestMessageText] = useState(
        '[テスト送信] Google Chat ユーザー認証送信（info@swim-partners.com 本人表示）の疎通確認テストです。'
    )
    const [sendingTest, setSendingTest] = useState(false)
    const [lastTestResult, setLastTestResult] = useState<{
        status: string
        messageName?: string | null
        errorCode?: string | null
        error?: string | null
        timestamp: string
    } | null>(null)

    // コーチ別スペース検索・編集モーダル状態
    const [searchQuery, setSearchQuery] = useState('')
    const [editingCoach, setEditingCoach] = useState<AdminCoachSpaceRow | null>(null)
    const [coachSpaceInput, setCoachSpaceInput] = useState('')
    const [coachSpaceMemoInput, setCoachSpaceMemoInput] = useState('')
    const [coachSpaceEnabled, setCoachSpaceEnabled] = useState(true)
    const [savingCoachSpace, setSavingCoachSpace] = useState(false)

    const coachNameMap = useMemo(() => {
        const m = new Map<string, string>()
        for (const c of coaches) {
            m.set(c.coachId, c.fullName)
        }
        return m
    }, [coaches])

    const stats = useMemo(() => {
        let enabledCount = 0
        let disabledCount = 0
        let unconfiguredCount = 0
        for (const c of coaches) {
            if (!c.configured) {
                unconfiguredCount++
            } else if (c.isEnabled) {
                enabledCount++
            } else {
                disabledCount++
            }
        }
        return { enabledCount, disabledCount, unconfiguredCount, total: coaches.length }
    }, [coaches])

    const filteredCoaches = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        if (!q) return coaches
        return coaches.filter(
            (c) =>
                c.fullName.toLowerCase().includes(q) ||
                (c.email || '').toLowerCase().includes(q) ||
                (c.googleChatEmail || '').toLowerCase().includes(q) ||
                (c.spaceName || '').toLowerCase().includes(q) ||
                (c.spaceDisplayName || '').toLowerCase().includes(q)
        )
    }, [coaches, searchQuery])

    const reloadAllData = async () => {
        setRefreshing(true)
        try {
            const res = await fetch('/api/admin/google-chat/user-send/spaces', {
                method: 'GET',
                cache: 'no-store',
            })
            const data = await res.json()
            if (res.ok && data.success) {
                setConnection(data.connection)
                setTestSpace(data.testSpace)
                setTestSpaceInput(data.testSpace?.spaceName || '')
                setTestSpaceMemoInput(data.testSpace?.spaceDisplayName || '')
                setCoaches(data.coaches)
                setLogs(data.recentLogs)
            } else {
                toast.error(data.error || '最新状態の取得に失敗しました')
            }
        } catch {
            toast.error('通信エラーが発生しました')
        } finally {
            setRefreshing(false)
        }
    }

    const handleCopyRedirectUri = async () => {
        try {
            await navigator.clipboard.writeText(connection.redirectUri)
            setCopiedRedirect(true)
            toast.success('リダイレクトURIをコピーしました')
            setTimeout(() => setCopiedRedirect(false), 2000)
        } catch {
            toast.error('コピーに失敗しました')
        }
    }

    const handleDisconnect = async () => {
        setDisconnecting(true)
        try {
            const res = await fetch('/api/admin/google-chat/user-send/disconnect', {
                method: 'POST',
            })
            const data = await res.json()
            if (!res.ok || !data.success) {
                toast.error(data.error || '切断に失敗しました')
                return
            }
            toast.success('保存済みのOAuthトークンを削除し、切断しました')
            setDisconnectDialogOpen(false)
            await reloadAllData()
            router.refresh()
        } catch {
            toast.error('切断処理中に通信エラーが発生しました')
        } finally {
            setDisconnecting(false)
        }
    }

    const handleSaveTestSpace = async () => {
        const trimmed = testSpaceInput.trim()
        if (!trimmed) {
            toast.error('テスト用スペースのリソース名（spaces/{space}）を入力してください')
            return
        }
        if (looksLikeUrlOrWebhook(trimmed)) {
            setTestSpaceInput('')
            toast.error(
                'Webhook URLやURL形式は入力できません。key等を含まない spaces/{space} 形式で入力してください。'
            )
            return
        }

        setSavingTestSpace(true)
        try {
            const res = await fetch('/api/admin/google-chat/user-send/spaces', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    target: 'test_space',
                    space_name: trimmed,
                    space_display_name: testSpaceMemoInput.trim() || null,
                }),
            })
            const data = await res.json()
            if (!res.ok || !data.success) {
                toast.error(data.error || 'テスト送信先スペースの保存に失敗しました')
                return
            }
            toast.success('テスト送信先スペースを保存しました')
            await reloadAllData()
        } catch {
            toast.error('保存中に通信エラーが発生しました')
        } finally {
            setSavingTestSpace(false)
        }
    }

    const handleClearTestSpace = async () => {
        if (!confirm('テスト送信先スペースの設定を解除しますか？')) return
        setSavingTestSpace(true)
        try {
            const res = await fetch(
                '/api/admin/google-chat/user-send/spaces?target=test_space',
                { method: 'DELETE' }
            )
            const data = await res.json()
            if (!res.ok || !data.success) {
                toast.error(data.error || '解除に失敗しました')
                return
            }
            toast.success('テスト送信先スペースを解除しました')
            setTestSpace(null)
            setTestSpaceInput('')
            setTestSpaceMemoInput('')
            await reloadAllData()
        } catch {
            toast.error('解除中に通信エラーが発生しました')
        } finally {
            setSavingTestSpace(false)
        }
    }

    const handleRunTestSend = async () => {
        if (!testSpace?.spaceName) {
            toast.error('先にテスト専用スペース（spaces/{space}）を保存してください')
            return
        }
        setSendingTest(true)
        setLastTestResult(null)
        try {
            const res = await fetch('/api/admin/google-chat/user-send/test-send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    text: testMessageText,
                }),
            })
            const data = await res.json()
            const nowStr = formatJstTimestamp(new Date().toISOString())
            if (res.ok && data.success) {
                setLastTestResult({
                    status: data.status,
                    messageName: data.messageName,
                    timestamp: nowStr,
                })
                toast.success(
                    `テスト専用スペース（${testSpace.spaceName}）へ info@swim-partners.com 本人認証で送信しました`
                )
            } else {
                setLastTestResult({
                    status: data.status || 'failed',
                    errorCode: data.errorCode,
                    error: data.error,
                    timestamp: nowStr,
                })
                toast.error(data.error || 'テスト送信に失敗しました')
            }
            await reloadAllData()
        } catch {
            toast.error('テスト送信中に通信エラーが発生しました')
        } finally {
            setSendingTest(false)
        }
    }

    const openEditCoachModal = (row: AdminCoachSpaceRow) => {
        setEditingCoach(row)
        setCoachSpaceInput(row.spaceName || '')
        setCoachSpaceMemoInput(row.spaceDisplayName || '')
        setCoachSpaceEnabled(row.configured ? row.isEnabled : true)
    }

    const handleSaveCoachSpace = async () => {
        if (!editingCoach) return
        const trimmed = coachSpaceInput.trim()
        if (!trimmed) {
            toast.error('spaces/{space} 形式でスペースリソース名を入力してください')
            return
        }
        if (looksLikeUrlOrWebhook(trimmed)) {
            setCoachSpaceInput('')
            toast.error(
                'Webhook URLやURL形式は入力禁止です。key等を含まない spaces/{space} 形式で指定してください。'
            )
            return
        }

        setSavingCoachSpace(true)
        try {
            const res = await fetch('/api/admin/google-chat/user-send/spaces', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    coach_id: editingCoach.coachId,
                    space_name: trimmed,
                    space_display_name: coachSpaceMemoInput.trim() || null,
                    is_enabled: coachSpaceEnabled,
                }),
            })
            const data = await res.json()
            if (!res.ok || !data.success) {
                toast.error(data.error || 'コーチ別スペース設定の保存に失敗しました')
                return
            }
            toast.success(`${editingCoach.fullName} の送信先スペースを保存しました`)
            setEditingCoach(null)
            await reloadAllData()
        } catch {
            toast.error('保存中に通信エラーが発生しました')
        } finally {
            setSavingCoachSpace(false)
        }
    }

    const handleDeleteCoachSpace = async (row: AdminCoachSpaceRow) => {
        if (
            !confirm(
                `${row.fullName} の Google Chat 送信先設定（${row.spaceName}）を解除しますか？\n解除後は再設定するまでこのコーチへのユーザー認証送信は拒否されます。`
            )
        ) {
            return
        }

        try {
            const res = await fetch(
                `/api/admin/google-chat/user-send/spaces?coach_id=${encodeURIComponent(row.coachId)}`,
                { method: 'DELETE' }
            )
            const data = await res.json()
            if (!res.ok || !data.success) {
                toast.error(data.error || '解除に失敗しました')
                return
            }
            toast.success(`${row.fullName} のスペース設定を解除しました`)
            await reloadAllData()
        } catch {
            toast.error('解除処理中に通信エラーが発生しました')
        }
    }

    return (
        <div className="space-y-6 max-w-6xl mx-auto pb-12">
            {/* ヘッダー */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Button variant="ghost" size="sm" className="pl-0 gap-1 h-7" asChild>
                            <Link href="/admin/settings">
                                <ChevronLeft className="h-4 w-4" /> システム設定
                            </Link>
                        </Button>
                        <span>|</span>
                        <Button variant="ghost" size="sm" className="pl-0 gap-1 h-7" asChild>
                            <Link href="/admin/coaches">コーチ管理</Link>
                        </Button>
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2.5">
                        <MessageSquareText className="h-7 w-7 text-emerald-600 shrink-0" />
                        Google Chat ユーザー認証送信基盤（本人表示）
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-500">
                        コーチへの Google Chat 連絡を Webhook／アプリ名義ではなく、
                        <span className="font-mono font-semibold text-slate-700 mx-1">
                            info@swim-partners.com
                        </span>
                        のユーザー認証（本人表示）でテキスト送信するための管理コンソールです。既存の内部通知用 Webhook は維持されます。
                    </p>
                </div>

                <Button
                    variant="outline"
                    size="sm"
                    onClick={reloadAllData}
                    disabled={refreshing}
                    className="gap-1.5 self-start sm:self-center"
                >
                    <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                    状態を最新化
                </Button>
            </div>

            {/* OAuth コールバック通知バナー */}
            {oauthSuccess === 'connected' && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-start gap-3">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                        <div className="font-bold">
                            info@swim-partners.com の Google OAuth 接続が完了しました
                        </div>
                        <p className="text-xs text-emerald-800 mt-0.5">
                            リフレッシュトークンは AES-256-GCM で暗号化して DB（system_secrets）に保存されました。アクセストークンは永続保存されません。
                        </p>
                    </div>
                </div>
            )}

            {oauthError && (
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-3">
                    <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                    <div>
                        <div className="font-bold">Google OAuth 接続エラー（{oauthError}）</div>
                        <p className="text-xs text-red-800 mt-0.5">
                            {describeOAuthError(oauthError, rejectedEmail)}
                        </p>
                    </div>
                </div>
            )}

            {/* 1. Google OAuth 接続アカウント・接続状態管理 */}
            <Card className="border-emerald-200 shadow-sm">
                <CardHeader className="bg-emerald-50/40 border-b border-emerald-100">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                            <CardTitle className="text-lg flex items-center gap-2 text-slate-900">
                                <KeyRound className="h-5 w-5 text-emerald-600" />
                                1. Google OAuth 接続状態（送信アカウント管理）
                            </CardTitle>
                            <CardDescription className="text-xs mt-1">
                                接続可能アカウントは <code className="font-mono font-semibold">info@swim-partners.com</code> のみです。別アカウントでの認可は保存せず拒否します。
                            </CardDescription>
                        </div>

                        <div>
                            {connection.connectionState === 'connected' && (
                                <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white gap-1 px-3 py-1">
                                    <CheckCircle2 className="h-3.5 w-3.5" /> 接続済み（有効）
                                </Badge>
                            )}
                            {connection.connectionState === 'token_expired' && (
                                <Badge variant="destructive" className="gap-1 px-3 py-1">
                                    <AlertTriangle className="h-3.5 w-3.5" /> トークン失効（要再接続）
                                </Badge>
                            )}
                            {connection.connectionState === 'decryption_error' && (
                                <Badge variant="destructive" className="gap-1 px-3 py-1">
                                    <ShieldAlert className="h-3.5 w-3.5" /> 復号エラー（要再接続）
                                </Badge>
                            )}
                            {connection.connectionState === 'disconnected' && (
                                <Badge
                                    variant="outline"
                                    className="bg-amber-50 text-amber-800 border-amber-300 gap-1 px-3 py-1"
                                >
                                    <Unplug className="h-3.5 w-3.5" /> 未接続
                                </Badge>
                            )}
                        </div>
                    </div>
                </CardHeader>

                <CardContent className="pt-5 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                        <div className="p-3.5 rounded-lg border bg-slate-50/60 space-y-1">
                            <div className="text-slate-500 font-medium">許可・接続アカウント</div>
                            <div className="font-mono font-bold text-slate-900 text-sm">
                                {connection.authorizedEmail || connection.allowedEmail}
                            </div>
                            <div className="text-[11px] text-slate-500">
                                {connection.connected
                                    ? `最終更新: ${formatJstTimestamp(connection.updatedAt || connection.connectedAt)}`
                                    : '未接続（または切断・失効状態）'}
                            </div>
                        </div>

                        <div className="p-3.5 rounded-lg border bg-slate-50/60 space-y-1.5">
                            <div className="text-slate-500 font-medium">サーバー環境変数チェック</div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <Badge
                                    variant="outline"
                                    className={
                                        connection.oauthClientConfigured
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : 'bg-red-50 text-red-700 border-red-200'
                                    }
                                >
                                    OAuth Client: {connection.oauthClientConfigured ? '設定済' : '未設定'}
                                </Badge>
                                <Badge
                                    variant="outline"
                                    className={
                                        connection.encryptionKeyConfigured
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : 'bg-red-50 text-red-700 border-red-200'
                                    }
                                >
                                    AES-256暗号鍵: {connection.encryptionKeyConfigured ? '設定済' : '未設定'}
                                </Badge>
                            </div>
                            <div className="text-[11px] text-slate-500">
                                要求スコープ: <code className="font-mono">chat.messages.create</code>,{' '}
                                <code className="font-mono">userinfo.email</code>
                            </div>
                        </div>

                        <div className="p-3.5 rounded-lg border bg-slate-50/60 space-y-1.5">
                            <div className="text-slate-500 font-medium">OAuth リダイレクトURI</div>
                            <div className="font-mono text-[11px] text-slate-700 break-all">
                                {connection.redirectUri}
                            </div>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={handleCopyRedirectUri}
                                className="h-7 px-2 text-xs text-blue-700 hover:bg-blue-50 gap-1"
                            >
                                {copiedRedirect ? (
                                    <>
                                        <Check className="h-3.5 w-3.5 text-emerald-600" /> コピー済
                                    </>
                                ) : (
                                    <>
                                        <Copy className="h-3.5 w-3.5" /> URIをコピー
                                    </>
                                )}
                            </Button>
                        </div>
                    </div>

                    {connection.lastErrorCode && (
                        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
                            <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                            <span>
                                直近トークンエラー: <code className="font-mono font-bold">{connection.lastErrorCode}</code>
                                {connection.lastErrorAt ? `（${formatJstTimestamp(connection.lastErrorAt)}）` : ''}
                                — 「再接続する」から info@swim-partners.com で再認可してください。
                            </span>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="text-xs text-slate-500 flex items-center gap-1.5">
                            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                            <span>
                                トークン実値は画面・APIレスポンス・ログへ一切出力されません。Webhook／アプリ認証への自動フォールバックも行いません。
                            </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Button
                                asChild
                                className={
                                    connection.connected
                                        ? 'bg-slate-800 hover:bg-slate-900 text-white'
                                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                }
                            >
                                <a href="/api/admin/google-chat/user-send/auth">
                                    {connection.connectionState === 'disconnected'
                                        ? 'info@swim-partners.com で接続する'
                                        : '再接続する（トークン更新）'}
                                </a>
                            </Button>

                            {connection.connectionState !== 'disconnected' && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setDisconnectDialogOpen(true)}
                                    className="border-red-200 text-red-700 hover:bg-red-50 gap-1.5"
                                >
                                    <Unplug className="h-4 w-4" />
                                    切断（保存トークン削除）
                                </Button>
                            )}
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* 2. テスト送信先スペース確認＆テスト送信（実コーチ誤送信防止） */}
            <Card className="border-blue-200 shadow-sm">
                <CardHeader className="bg-blue-50/40 border-b border-blue-100">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                            <CardTitle className="text-lg flex items-center gap-2 text-slate-900">
                                <FlaskConical className="h-5 w-5 text-blue-600" />
                                2. テスト送信先スペース設定＆本人表示テスト送信
                            </CardTitle>
                            <CardDescription className="text-xs mt-1">
                                テスト送信はオーナーが指定した<strong>テスト専用スペース</strong>だけを対象とします。実コーチのスペースおよび【全体】業務連絡スペース（<code className="font-mono">spaces/AAQApUyscrc</code>）は登録・送信ともシステムでブロックされます。
                            </CardDescription>
                        </div>
                        {testSpace?.spaceName ? (
                            <Badge className="bg-blue-600 hover:bg-blue-600 text-white font-mono text-xs">
                                設定済: {testSpace.spaceName}
                            </Badge>
                        ) : (
                            <Badge variant="outline" className="bg-slate-100 text-slate-600">
                                テストスペース未設定
                            </Badge>
                        )}
                    </div>
                </CardHeader>

                <CardContent className="pt-5 space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                        <div className="md:col-span-5 space-y-1.5">
                            <Label htmlFor="testSpaceName" className="text-xs font-bold text-slate-700">
                                テスト専用 Space Resource Name（必須）
                            </Label>
                            <Input
                                id="testSpaceName"
                                value={testSpaceInput}
                                onChange={(e) => setTestSpaceInput(e.target.value)}
                                placeholder="spaces/AAAAxxxxxxx（Webhook URL禁止）"
                                className="font-mono text-xs"
                            />
                        </div>
                        <div className="md:col-span-4 space-y-1.5">
                            <Label htmlFor="testSpaceMemo" className="text-xs font-bold text-slate-700">
                                管理メモ表示名（任意）
                            </Label>
                            <Input
                                id="testSpaceMemo"
                                value={testSpaceMemoInput}
                                onChange={(e) => setTestSpaceMemoInput(e.target.value)}
                                placeholder="例: オーナー本人表示テスト用スペース"
                                className="text-xs"
                            />
                        </div>
                        <div className="md:col-span-3 flex items-center gap-2">
                            <Button
                                type="button"
                                onClick={handleSaveTestSpace}
                                disabled={savingTestSpace}
                                className="bg-blue-600 hover:bg-blue-700 text-white text-xs flex-1"
                            >
                                {savingTestSpace ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                    'テスト先を保存'
                                )}
                            </Button>
                            {testSpace && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={handleClearTestSpace}
                                    disabled={savingTestSpace}
                                    className="text-xs text-slate-600"
                                >
                                    解除
                                </Button>
                            )}
                        </div>
                    </div>

                    <div className="p-4 rounded-xl border border-blue-100 bg-slate-50/70 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="text-xs font-bold text-slate-800">
                                テスト専用スペースへの送信確認（送信対象:{' '}
                                <code className="font-mono text-blue-700">
                                    {testSpace?.spaceName || '未設定'}
                                </code>
                                ）
                            </div>
                            <span className="text-[11px] text-slate-500">
                                ※ 事前に <code className="font-mono">info@swim-partners.com</code> が該当テストスペースへ参加している必要があります
                            </span>
                        </div>

                        <Textarea
                            value={testMessageText}
                            onChange={(e) => setTestMessageText(e.target.value)}
                            rows={2}
                            className="text-xs bg-white"
                            placeholder="テスト送信するテキストを入力..."
                        />

                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="text-[11px] text-slate-500">
                                実コーチへの送信は一切行われません（<code className="font-mono">is_test=true</code> として送信ログに記録されます）。
                            </div>
                            <Button
                                type="button"
                                onClick={handleRunTestSend}
                                disabled={!connection.connected || !testSpace?.spaceName || sendingTest}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 text-xs"
                            >
                                {sendingTest ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                    <Send className="h-3.5 w-3.5" />
                                )}
                                テスト専用スペースへ送信する
                            </Button>
                        </div>

                        {lastTestResult && (
                            <div
                                className={`p-3 rounded-lg border text-xs ${
                                    lastTestResult.status === 'sent'
                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                        : 'bg-red-50 border-red-200 text-red-900'
                                }`}
                            >
                                {lastTestResult.status === 'sent' ? (
                                    <div className="space-y-0.5">
                                        <div className="font-bold">
                                            テスト送信成功（{lastTestResult.timestamp}）
                                        </div>
                                        <div className="font-mono text-[11px]">
                                            Google Chat Message Resource: {lastTestResult.messageName}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="space-y-0.5">
                                        <div className="font-bold">
                                            テスト送信停止（状態: {lastTestResult.status} / コード:{' '}
                                            {lastTestResult.errorCode || '-'}）
                                        </div>
                                        <div>{lastTestResult.error}</div>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </CardContent>
            </Card>

            {/* 3. コーチ別 Google Chat space (spaces/{space}) 設定状態一覧 */}
            <Card className="border-slate-200 shadow-sm">
                <CardHeader className="border-b border-slate-100 bg-slate-50/50">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div>
                            <CardTitle className="text-lg flex items-center gap-2 text-slate-900">
                                <Users className="h-5 w-5 text-indigo-600" />
                                3. コーチ別 Google Chat Space（<code className="font-mono text-base">spaces/&#123;space&#125;</code>）設定状態
                            </CardTitle>
                            <CardDescription className="text-xs mt-1">
                                表示名での自動一致や Webhook URL からの流用は行いません。ここで明示的に <code className="font-mono">spaces/&#123;space&#125;</code> が有効設定されているコーチのみ API 送信対象になります。
                            </CardDescription>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <Badge className="bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-50">
                                設定済（有効）: {stats.enabledCount} 名
                            </Badge>
                            {stats.disabledCount > 0 && (
                                <Badge variant="outline" className="bg-slate-100 text-slate-700">
                                    一時停止: {stats.disabledCount} 名
                                </Badge>
                            )}
                            <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200">
                                未設定: {stats.unconfiguredCount} 名
                            </Badge>
                        </div>
                    </div>
                </CardHeader>

                <CardContent className="pt-4 space-y-4">
                    <div className="relative max-w-md">
                        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <Input
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="コーチ名・メール・spaces/ID で検索..."
                            className="pl-9 text-xs"
                        />
                    </div>

                    <div className="border rounded-xl overflow-x-auto">
                        <table className="w-full text-xs text-left">
                            <thead className="bg-slate-50 border-b text-slate-600 font-semibold">
                                <tr>
                                    <th className="py-3 px-4">コーチ</th>
                                    <th className="py-3 px-4">招待/登録 Gmail</th>
                                    <th className="py-3 px-4">設定状態</th>
                                    <th className="py-3 px-4">明示 Space Resource Name</th>
                                    <th className="py-3 px-4">最終更新</th>
                                    <th className="py-3 px-4 text-right">操作</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {filteredCoaches.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="py-10 text-center text-slate-400">
                                            該当するコーチが見つかりません
                                        </td>
                                    </tr>
                                ) : (
                                    filteredCoaches.map((row) => (
                                        <tr key={row.coachId} className="hover:bg-slate-50/70">
                                            <td className="py-3 px-4">
                                                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                                    <Link
                                                        href={`/admin/coaches/${row.coachId}`}
                                                        className="hover:underline text-indigo-700"
                                                    >
                                                        {row.fullName}
                                                    </Link>
                                                    {row.role === 'admin' && (
                                                        <Badge
                                                            variant="outline"
                                                            className="text-[10px] py-0 px-1.5 bg-purple-50 text-purple-700 border-purple-200"
                                                        >
                                                            管理者
                                                        </Badge>
                                                    )}
                                                </div>
                                                <div className="text-[11px] text-slate-400 font-mono">
                                                    {row.email || '-'}
                                                </div>
                                            </td>
                                            <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                                                {row.googleChatEmail || (
                                                    <span className="text-slate-400">未登録</span>
                                                )}
                                            </td>
                                            <td className="py-3 px-4">
                                                {!row.configured ? (
                                                    <Badge
                                                        variant="outline"
                                                        className="bg-amber-50 text-amber-800 border-amber-200 text-[11px]"
                                                    >
                                                        未設定（送信拒否）
                                                    </Badge>
                                                ) : row.isEnabled ? (
                                                    <Badge className="bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-50 text-[11px]">
                                                        設定済（有効）
                                                    </Badge>
                                                ) : (
                                                    <Badge
                                                        variant="outline"
                                                        className="bg-slate-100 text-slate-600 text-[11px]"
                                                    >
                                                        一時停止（送信拒否）
                                                    </Badge>
                                                )}
                                            </td>
                                            <td className="py-3 px-4">
                                                {row.spaceName ? (
                                                    <div>
                                                        <code className="font-mono font-semibold text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded">
                                                            {row.spaceName}
                                                        </code>
                                                        {row.spaceDisplayName && (
                                                            <div className="text-[11px] text-slate-500 mt-0.5">
                                                                メモ: {row.spaceDisplayName}
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className="text-slate-400">-</span>
                                                )}
                                            </td>
                                            <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                                                {formatJstTimestamp(row.updatedAt)}
                                            </td>
                                            <td className="py-3 px-4 text-right whitespace-nowrap">
                                                <div className="inline-flex items-center gap-1.5">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => openEditCoachModal(row)}
                                                        className="h-7 text-xs gap-1"
                                                    >
                                                        <Settings2 className="h-3.5 w-3.5" />
                                                        {row.configured ? '編集' : 'Space登録'}
                                                    </Button>
                                                    {row.configured && (
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => handleDeleteCoachSpace(row)}
                                                            className="h-7 text-xs text-red-600 hover:bg-red-50"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </Button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </CardContent>
            </Card>

            {/* 4. 直近の送信監査ログ（秘密情報・平文本文なし） */}
            <Card className="border-slate-200 shadow-sm">
                <CardHeader className="border-b border-slate-100 bg-slate-50/50">
                    <CardTitle className="text-lg flex items-center gap-2 text-slate-900">
                        <Link2 className="h-5 w-5 text-slate-600" />
                        4. 直近のユーザー認証送信ログ（最新30件）
                    </CardTitle>
                    <CardDescription className="text-xs">
                        idempotency_key・対象コーチ・space・本文SHA-256ハッシュ・承認情報・Google Chat message resource name・エラー種別を記録しています（秘密情報は保存しません）。
                    </CardDescription>
                </CardHeader>
                <CardContent className="pt-4">
                    <div className="border rounded-xl overflow-x-auto">
                        <table className="w-full text-xs text-left">
                            <thead className="bg-slate-50 border-b text-slate-600 font-semibold">
                                <tr>
                                    <th className="py-2.5 px-3">時刻</th>
                                    <th className="py-2.5 px-3">種別</th>
                                    <th className="py-2.5 px-3">対象 / Space</th>
                                    <th className="py-2.5 px-3">状態</th>
                                    <th className="py-2.5 px-3">Message Resource / エラー種別</th>
                                    <th className="py-2.5 px-3">承認者 / 本文SHA-256</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {logs.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="py-8 text-center text-slate-400">
                                            送信ログはまだありません
                                        </td>
                                    </tr>
                                ) : (
                                    logs.map((log) => (
                                        <tr key={log.id} className="hover:bg-slate-50/60">
                                            <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                                                {formatJstTimestamp(log.createdAt)}
                                            </td>
                                            <td className="py-2.5 px-3 whitespace-nowrap">
                                                {log.isTest ? (
                                                    <Badge
                                                        variant="outline"
                                                        className="bg-blue-50 text-blue-700 border-blue-200 text-[10px]"
                                                    >
                                                        テスト
                                                    </Badge>
                                                ) : (
                                                    <Badge
                                                        variant="outline"
                                                        className="bg-slate-100 text-slate-700 text-[10px]"
                                                    >
                                                        本番API
                                                    </Badge>
                                                )}
                                            </td>
                                            <td className="py-2.5 px-3">
                                                <div className="font-semibold text-slate-800">
                                                    {log.isTest
                                                        ? 'オーナーテストスペース'
                                                        : (log.coachId && coachNameMap.get(log.coachId)) ||
                                                          log.coachId ||
                                                          '-'}
                                                </div>
                                                <div className="font-mono text-[11px] text-slate-500">
                                                    {log.spaceName || '(space未解決)'}
                                                </div>
                                            </td>
                                            <td className="py-2.5 px-3 whitespace-nowrap">
                                                {log.status === 'sent' && (
                                                    <Badge className="bg-emerald-600 text-white text-[10px]">
                                                        sent
                                                    </Badge>
                                                )}
                                                {log.status === 'unknown' && (
                                                    <Badge className="bg-amber-500 text-white text-[10px]">
                                                        unknown（再送停止）
                                                    </Badge>
                                                )}
                                                {log.status === 'failed' && (
                                                    <Badge variant="destructive" className="text-[10px]">
                                                        failed
                                                    </Badge>
                                                )}
                                                {log.status === 'in_progress' && (
                                                    <Badge variant="outline" className="text-[10px]">
                                                        in_progress
                                                    </Badge>
                                                )}
                                            </td>
                                            <td className="py-2.5 px-3 font-mono text-[11px]">
                                                {log.googleChatMessageName ? (
                                                    <span className="text-emerald-800">
                                                        {log.googleChatMessageName}
                                                    </span>
                                                ) : (
                                                    <span className="text-red-700">
                                                        {log.errorCode || '-'}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-2.5 px-3 text-[11px] text-slate-500">
                                                <div>承認: {log.approvalInfo.approved_by || '-'}</div>
                                                <div className="font-mono">
                                                    sha256:{log.textSha256.slice(0, 16)}… ({log.textLength}字)
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </CardContent>
            </Card>

            {/* コーチ別 Space 編集モーダル */}
            <Dialog
                open={Boolean(editingCoach)}
                onOpenChange={(open) => {
                    if (!open) setEditingCoach(null)
                }}
            >
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>
                            {editingCoach?.fullName} の Google Chat Space 設定
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Google Chat スペースのURL（<code className="font-mono">https://chat.google.com/room/AAAAxxxx</code> 等）の末尾IDを確認し、
                            <code className="font-mono font-semibold">spaces/AAAAxxxx</code> 形式で入力してください。Webhook URL（key/token付き）は入力禁止です。
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="coachSpaceName" className="text-xs font-bold">
                                Space Resource Name（必須）
                            </Label>
                            <Input
                                id="coachSpaceName"
                                value={coachSpaceInput}
                                onChange={(e) => setCoachSpaceInput(e.target.value)}
                                placeholder="spaces/AAAAxxxxxxx"
                                className="font-mono text-xs"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="coachSpaceMemo" className="text-xs font-bold">
                                管理メモ表示名（任意・送信先判定には使用されません）
                            </Label>
                            <Input
                                id="coachSpaceMemo"
                                value={coachSpaceMemoInput}
                                onChange={(e) => setCoachSpaceMemoInput(e.target.value)}
                                placeholder={`例: ${editingCoach?.fullName || ''}コーチ連絡スペース`}
                                className="text-xs"
                            />
                        </div>

                        <div className="flex items-center justify-between p-3 rounded-lg border bg-slate-50">
                            <div>
                                <div className="text-xs font-bold text-slate-800">
                                    このコーチへのユーザー認証送信を有効にする
                                </div>
                                <div className="text-[11px] text-slate-500">
                                    OFF にすると登録を維持したまま送信APIを拒否（一時停止）できます
                                </div>
                            </div>
                            <Switch
                                checked={coachSpaceEnabled}
                                onCheckedChange={setCoachSpaceEnabled}
                            />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setEditingCoach(null)}
                            disabled={savingCoachSpace}
                        >
                            キャンセル
                        </Button>
                        <Button
                            type="button"
                            onClick={handleSaveCoachSpace}
                            disabled={savingCoachSpace}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white"
                        >
                            {savingCoachSpace ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                '保存する'
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* 切断確認モーダル */}
            <Dialog open={disconnectDialogOpen} onOpenChange={setDisconnectDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Google OAuth 接続を切断しますか？</DialogTitle>
                        <DialogDescription className="text-xs leading-relaxed">
                            DB（<code className="font-mono">system_secrets</code>）に暗号化保存されている{' '}
                            <code className="font-mono">info@swim-partners.com</code> のリフレッシュトークンを完全に削除します。
                            切断後は再接続するまでユーザー認証送信APIはすべて未接続エラーで停止します（既存の内部通知用Webhookには影響しません）。
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDisconnectDialogOpen(false)}
                            disabled={disconnecting}
                        >
                            キャンセル
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={handleDisconnect}
                            disabled={disconnecting}
                        >
                            {disconnecting ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                '保存トークンを削除して切断'
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
