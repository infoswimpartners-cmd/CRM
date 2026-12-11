'use client'

import { useState, useEffect } from 'react'
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Loader2, Bot, Link as LinkIcon, Bell, KeyRound, Plus, ExternalLink, Send, CheckCircle2, AlertCircle } from "lucide-react"
import { toast } from "sonner"
import { updateCoachLineFriendUrlAction } from "@/actions/coaches"
import {
    saveLineBotConfigAction,
    verifyCoachLineCredentialsAction,
    verifySavedCoachLineTokenAction,
    verifyCoachGChatWebhookAction,
} from "@/actions/line-monitoring"
import { getChatWebhooksAction } from "@/actions/gchat_webhook"
import { WebhookFormDialog } from "@/components/admin/announcements/WebhookFormDialog"
import Link from 'next/link'
import { formatErrorToastMessage, sanitizeErrorMessage } from '@/lib/error-formatter'

interface CoachLineSettingsFormProps {
    coachId: string
    initialLineFriendUrl: string
    initialBotConfig?: {
        id?: string
        bot_id: string
        bot_name: string
        gchat_webhook_id?: string | null
        has_token?: boolean
        channel_id?: string | null
        has_secret?: boolean
        auth_mode?: 'stateless' | 'legacy_token'
    } | null
    chatWebhooks?: { id: string; space_name: string; webhook_url?: string }[]
}

export function CoachLineSettingsForm({ 
    coachId, 
    initialLineFriendUrl,
    initialBotConfig,
    chatWebhooks = []
}: CoachLineSettingsFormProps) {
    const [saving, setSaving] = useState(false)
    const [testingWebhook, setTestingWebhook] = useState(false)
    const [verifyingToken, setVerifyingToken] = useState(false)
    const [hasSecret, setHasSecret] = useState(Boolean(initialBotConfig?.has_secret))
    const [hasLegacyToken, setHasLegacyToken] = useState(Boolean(initialBotConfig?.has_token))
    const [authMode, setAuthMode] = useState<'stateless' | 'legacy_token'>(
        initialBotConfig?.auth_mode === 'stateless' || initialBotConfig?.has_secret
            ? 'stateless'
            : 'legacy_token'
    )
    const isConfigured = hasSecret || hasLegacyToken
    const [tokenStatus, setTokenStatus] = useState<'idle' | 'valid' | 'invalid'>(
        isConfigured ? 'valid' : 'idle'
    )
    const [tokenInfo, setTokenInfo] = useState<{ displayName?: string; basicId?: string } | null>(null)
    const [webhookStatus, setWebhookStatus] = useState<'idle' | 'valid' | 'invalid'>(initialBotConfig?.gchat_webhook_id ? 'valid' : 'idle')

    const [url, setUrl] = useState(initialLineFriendUrl || '')
    const [botId, setBotId] = useState(initialBotConfig?.bot_id || '')
    const [botName, setBotName] = useState(initialBotConfig?.bot_name || '')
    const [channelId, setChannelId] = useState(initialBotConfig?.channel_id || '')
    // Write-Only入力のためチャネルシークレット初期値は常に空（保存済みシークレットはクライアントに返却しない）
    const [channelSecret, setChannelSecret] = useState<string>('')
    
    // Webhook関連の状態
    const [webhookList, setWebhookList] = useState<{ id: string; space_name: string; webhook_url?: string }[]>(chatWebhooks)
    const [selectedWebhookId, setSelectedWebhookId] = useState<string>(initialBotConfig?.gchat_webhook_id || 'none')
    const [webhookUrl, setWebhookUrl] = useState('')
    const [spaceName, setSpaceName] = useState('')
    const [isDialogOpen, setIsDialogOpen] = useState(false)

    // 初期化時に選択中のWebhookのURLと名前をセット
    useEffect(() => {
        if (selectedWebhookId && selectedWebhookId !== 'none' && selectedWebhookId !== 'custom') {
            const found = webhookList.find(w => w.id === selectedWebhookId)
            if (found) {
                setWebhookUrl(found.webhook_url || '')
                setSpaceName(found.space_name || '')
            }
        }
    }, [selectedWebhookId, webhookList])

    const handleSelectSpace = (val: string) => {
        setSelectedWebhookId(val)
        setWebhookStatus('idle')
        if (val === 'none') {
            setWebhookUrl('')
            setSpaceName('')
        } else if (val === 'custom') {
            // 直接入力モード
        } else {
            const found = webhookList.find(w => w.id === val)
            if (found) {
                setWebhookUrl(found.webhook_url || '')
                setSpaceName(found.space_name || '')
            }
        }
    }

    const handleWebhookUrlChange = (val: string) => {
        setWebhookUrl(val)
        setWebhookStatus('idle')
        const matched = webhookList.find(w => w.webhook_url === val.trim())
        if (matched) {
            setSelectedWebhookId(matched.id)
            setSpaceName(matched.space_name)
        } else {
            setSelectedWebhookId('custom')
        }
    }

    const refreshWebhooks = async () => {
        try {
            const res = await getChatWebhooksAction()
            if (res.success) {
                setWebhookList(res.data.filter((w: any) => w.active))
            }
        } catch (e) {
            console.error('Failed to refresh webhooks', e)
        }
    }

    // LINE認証情報の検証（チャネルID+シークレット新規入力時は15分トークン発行テスト、未入力時は保存済み認証情報で検証）
    const handleVerifyToken = async () => {
        const trimmedId = channelId.trim()
        const trimmedSecret = channelSecret.trim()
        if ((trimmedId || trimmedSecret) && (!trimmedId || !trimmedSecret)) {
            toast.error('チャネルIDとチャネルシークレットの両方を入力してください')
            return
        }
        if (!trimmedId && !trimmedSecret && !((hasSecret || hasLegacyToken) && initialBotConfig?.id)) {
            toast.error('チャネルIDとチャネルシークレットを入力してください')
            return
        }

        setVerifyingToken(true)
        try {
            const res =
                trimmedId && trimmedSecret
                    ? await verifyCoachLineCredentialsAction(trimmedId, trimmedSecret)
                    : await verifySavedCoachLineTokenAction(initialBotConfig!.id!)
            if (res.success && res.botInfo) {
                setTokenStatus('valid')
                setTokenInfo({
                    displayName: res.botInfo.displayName,
                    basicId: res.botInfo.basicId
                })
                // ボットID・ボット名が未入力または自動補完可能な場合は補完
                if (res.botInfo.userId) setBotId(res.botInfo.userId)
                if (!botName && res.botInfo.displayName) setBotName(res.botInfo.displayName)
                toast.success(`LINE接続確認OK（15分自動発行）: ${res.botInfo.displayName} (${res.botInfo.basicId || ''})`)
            } else {
                setTokenStatus('invalid')
                toast.error(sanitizeErrorMessage(res.success ? undefined : res.error, 'LINE認証情報の検証に失敗しました'))
            }
        } catch (e: any) {
            setTokenStatus('invalid')
            toast.error(formatErrorToastMessage(e))
        } finally {
            setVerifyingToken(false)
        }
    }

    // Webhookテスト送信
    const handleTestWebhook = async () => {
        if (!webhookUrl.trim()) {
            toast.error('テスト送信するWebhook URLを入力してください')
            return
        }
        if (!webhookUrl.startsWith('https://chat.googleapis.com/')) {
            toast.error('Google Chatの有効なWebhook URLを入力してください (https://chat.googleapis.com/...)')
            return
        }

        setTestingWebhook(true)
        try {
            const res = await verifyCoachGChatWebhookAction(webhookUrl.trim(), botName || 'コーチ')
            if (res.success) {
                setWebhookStatus('valid')
                toast.success('Google Chatスペースへ接続確認通知を送信しました')
            } else {
                setWebhookStatus('invalid')
                toast.error(sanitizeErrorMessage(res.error, '送信に失敗しました'))
            }
        } catch (e: any) {
            setWebhookStatus('invalid')
            console.error('Test Webhook Error:', e)
            toast.error(formatErrorToastMessage(e, 'テスト送信中にエラーが発生しました: '))
        } finally {
            setTestingWebhook(false)
        }
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setSaving(true)
        try {
            const trimmedChannelId = channelId.trim()
            const trimmedSecret = channelSecret.trim()
            let resolvedBotId = botId.trim()
            let resolvedBotName = botName.trim()

            if (trimmedSecret && !trimmedChannelId) {
                throw new Error('チャネルシークレットを登録する場合は「チャネルID」も入力してください。')
            }

            // 1. チャネルID + シークレット入力時は 15分トークン発行＆Bot情報自動補完
            if (trimmedChannelId && trimmedSecret) {
                const tokenRes = await verifyCoachLineCredentialsAction(trimmedChannelId, trimmedSecret)
                if (!tokenRes.success) {
                    setTokenStatus('invalid')
                    throw new Error(`【LINE認証エラー】${tokenRes.error}`)
                }
                setTokenStatus('valid')
                if (tokenRes.botInfo) {
                    setTokenInfo({
                        displayName: tokenRes.botInfo.displayName,
                        basicId: tokenRes.botInfo.basicId
                    })
                    if (tokenRes.botInfo.userId) {
                        resolvedBotId = tokenRes.botInfo.userId
                        setBotId(tokenRes.botInfo.userId)
                    }
                    if (!resolvedBotName && tokenRes.botInfo.displayName) {
                        resolvedBotName = tokenRes.botInfo.displayName
                        setBotName(tokenRes.botInfo.displayName)
                    }
                }
            }

            // 2. Webhook URLが入力されている場合、自動でGoogle Chat接続テストを実行
            if (webhookUrl.trim()) {
                const chatRes = await verifyCoachGChatWebhookAction(webhookUrl.trim(), resolvedBotName || 'コーチ')
                if (!chatRes.success) {
                    setWebhookStatus('invalid')
                    throw new Error(`【Google Chat設定エラー】${chatRes.error}`)
                }
                setWebhookStatus('valid')
            }

            // 3. LINE友達追加URLの更新
            const result = await updateCoachLineFriendUrlAction(coachId, url.trim())
            if (!result.success) throw new Error(result.error)

            // 4. ボット設定の更新
            if (resolvedBotId || resolvedBotName || webhookUrl.trim() || (trimmedChannelId && trimmedSecret)) {
                if (!resolvedBotId || !resolvedBotName) {
                    throw new Error('公式LINE連携や通知設定を行う場合は「ボット表示名」と「ボットID / ベーシックID」を入力してください（チャネルID＋シークレット入力時は自動取得されます）。')
                }

                const botResult = await saveLineBotConfigAction({
                    id: initialBotConfig?.id,
                    coach_id: coachId,
                    bot_id: resolvedBotId,
                    bot_name: resolvedBotName,
                    gchat_webhook_id: selectedWebhookId === 'none' ? null : (selectedWebhookId === 'custom' ? null : selectedWebhookId),
                    custom_webhook_url: webhookUrl.trim() || null,
                    custom_space_name: spaceName.trim() || null,
                    channel_id: trimmedChannelId || undefined,
                    channel_secret: trimmedSecret || undefined,
                })

                if (!botResult.success) {
                    throw new Error(botResult.error)
                }

                if (trimmedChannelId && trimmedSecret) {
                    setHasSecret(true)
                    setAuthMode('stateless')
                    setHasLegacyToken(false)
                    setChannelSecret('')
                }
            }

            toast.success('LINE・Google Chatの接続確認が完了し、暗号化設定を保存しました')
        } catch (error: any) {
            console.error(error)
            toast.error(sanitizeErrorMessage(error, '更新に失敗しました'))
        } finally {
            setSaving(false)
        }
    }

    return (
        <>
            <form onSubmit={handleSubmit} className="space-y-5">
                {/* 1. LINE友達追加URL */}
                <div className="space-y-2">
                    <Label htmlFor="line_friend_url" className="flex items-center gap-1.5 font-semibold text-slate-700">
                        <LinkIcon className="h-4 w-4 text-emerald-600" />
                        LINE友達追加URL
                    </Label>
                    <Input
                        id="line_friend_url"
                        type="url"
                        value={url}
                        onChange={e => setUrl(e.target.value)}
                        placeholder="例: https://line.me/ti/p/..."
                    />
                    <p className="text-xs text-slate-400">
                        ※アサイン確定時の通知メッセージに挿入される、コーチ個人のLINE友達追加URLです。
                    </p>
                </div>

                <div className="border-t border-slate-100 pt-4 space-y-4">
                    <div className="flex items-center gap-2">
                        <Bot className="h-4 w-4 text-indigo-600" />
                        <h4 className="text-sm font-bold text-slate-800">公式LINE日程調整監視＆自動連絡設定</h4>
                    </div>

                    {/* 2. ボット表示名 */}
                    <div className="space-y-2">
                        <Label htmlFor="bot_name" className="text-xs font-medium text-slate-600">ボット表示名</Label>
                        <Input
                            id="bot_name"
                            value={botName}
                            onChange={e => setBotName(e.target.value)}
                            placeholder="例: 岡野コーチ公式LINE"
                        />
                    </div>

                    {/* 3. ボットID / ベーシックID */}
                    <div className="space-y-2">
                        <Label htmlFor="bot_id" className="text-xs font-medium text-slate-600">
                            ボットID または ベーシックID
                        </Label>
                        <Input
                            id="bot_id"
                            value={botId}
                            onChange={e => setBotId(e.target.value)}
                            placeholder="例: @766pzpvi または U12345..."
                        />
                        <p className="text-xs text-slate-400">
                            ※LINE管理画面のベーシックID（@...）またはLINE DevelopersのボットユーザーID（U...）を入力します。
                        </p>
                    </div>

                    {/* 4. LINE Messaging API 認証情報（チャネルID ＋ チャネルシークレット Write-Only 暗号化保存） */}
                    <div className="space-y-3 p-3.5 rounded-xl border border-indigo-100 bg-indigo-50/30">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <Label className="flex items-center gap-1 text-xs font-bold text-slate-700">
                                <KeyRound className="h-3.5 w-3.5 text-indigo-600" />
                                LINE Messaging API 認証情報（15分トークン自動発行）
                            </Label>
                            <div className="flex items-center gap-1.5 flex-wrap">
                                {authMode === 'stateless' && hasSecret ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] text-indigo-700 font-medium bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-200">
                                        15分自動発行（AES-256-GCM暗号化済）
                                    </span>
                                ) : hasLegacyToken ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] text-amber-800 font-medium bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                        旧長期トークン稼働中（チャネルシークレット登録推奨）
                                    </span>
                                ) : null}
                                {tokenStatus === 'valid' && (
                                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                        <CheckCircle2 className="h-3 w-3" />
                                        接続確認済み {tokenInfo?.displayName ? `(${tokenInfo.displayName})` : ''}
                                    </span>
                                )}
                                {tokenStatus === 'invalid' && (
                                    <span className="inline-flex items-center gap-1 text-[11px] text-rose-700 font-medium bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                                        <AlertCircle className="h-3 w-3" />
                                        認証エラー
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="line_channel_id" className="text-xs font-medium text-slate-600">
                                チャネルID（Channel ID）
                            </Label>
                            <Input
                                id="line_channel_id"
                                value={channelId}
                                onChange={e => setChannelId(e.target.value)}
                                placeholder="例: 2001234567（LINE Developers「チャネル基本設定」からコピー）"
                                className="font-mono text-xs bg-white"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="line_channel_secret" className="text-xs font-medium text-slate-600">
                                チャネルシークレット（Channel Secret・変更時のみ入力）
                            </Label>
                            <div className="flex gap-2">
                                <Input
                                    id="line_channel_secret"
                                    type="password"
                                    autoComplete="new-password"
                                    value={channelSecret}
                                    onChange={e => {
                                        setChannelSecret(e.target.value)
                                        setTokenStatus(
                                            e.target.value.trim()
                                                ? 'idle'
                                                : (hasSecret || hasLegacyToken ? 'valid' : 'idle')
                                        )
                                    }}
                                    placeholder={
                                        hasSecret
                                            ? '設定済み（変更する場合のみ新しい Channel Secret を入力）'
                                            : 'LINE Developers「チャネル基本設定」の Channel Secret を貼り付け'
                                    }
                                    className="font-mono text-xs flex-1 bg-white"
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={handleVerifyToken}
                                    disabled={
                                        verifyingToken ||
                                        (!channelSecret.trim() && !((hasSecret || hasLegacyToken) && initialBotConfig?.id))
                                    }
                                    className="h-9 text-xs gap-1 flex-none border-slate-200 bg-white"
                                >
                                    {verifyingToken ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                                    接続確認
                                </Button>
                            </div>
                        </div>
                        <p className="text-xs text-slate-500 leading-relaxed">
                            ※チャネルシークレットは AES-256-GCM で暗号化保存され、画面やDB平文には一切残りません。送信時は15分有効のステートレストークンが自動発行され、Webhook署名検証にも使用されます。
                        </p>
                    </div>

                    {/* 5. コーチ専用 Google Chat Webhook設定 */}
                    <div className="bg-slate-50/70 p-3.5 rounded-xl border border-slate-200/80 space-y-3">
                        <div className="flex items-center justify-between">
                            <Label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                                <Bell className="h-4 w-4 text-indigo-600" />
                                コーチ連絡用 Google Chat Webhook 設定
                            </Label>
                            <div className="flex items-center gap-2">
                                {webhookStatus === 'valid' && (
                                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                        <CheckCircle2 className="h-3 w-3" />
                                        送信確認済み
                                    </span>
                                )}
                                {webhookStatus === 'invalid' && (
                                    <span className="inline-flex items-center gap-1 text-[11px] text-rose-700 font-medium bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                                        <AlertCircle className="h-3 w-3" />
                                        送信エラー
                                    </span>
                                )}
                                <Link
                                    href="/admin/webhooks"
                                    target="_blank"
                                    className="text-[11px] text-indigo-600 hover:text-indigo-800 flex items-center gap-0.5"
                                >
                                    Webhookマスタ管理 <ExternalLink className="h-2.5 w-2.5" />
                                </Link>
                            </div>
                        </div>

                        {/* 登録済みスペースからの選択（任意） */}
                        <div className="space-y-1">
                            <Label className="text-[11px] text-slate-500 font-medium">登録済みスペースから選択（任意）</Label>
                            <Select value={selectedWebhookId} onValueChange={handleSelectSpace}>
                                <SelectTrigger className="bg-white h-8 text-xs">
                                    <SelectValue placeholder="登録済みスペースから選択" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">指定なし (未設定)</SelectItem>
                                    {selectedWebhookId === 'custom' && (
                                        <SelectItem value="custom">直接入力されたURLを使用中</SelectItem>
                                    )}
                                    {webhookList.map(webhook => (
                                        <SelectItem key={webhook.id} value={webhook.id}>
                                            {webhook.space_name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Webhook URL 直接入力 */}
                        <div className="space-y-1.5">
                            <Label htmlFor="coach_webhook_url" className="text-[11px] font-semibold text-slate-700">
                                Webhook URL（このコーチ専用の通知先URL）
                            </Label>
                            <Input
                                id="coach_webhook_url"
                                type="url"
                                value={webhookUrl}
                                onChange={e => handleWebhookUrlChange(e.target.value)}
                                placeholder="https://chat.googleapis.com/v1/spaces/..."
                                className="bg-white font-mono text-xs h-9"
                            />
                            <p className="text-[10px] text-slate-400">
                                ※Google Chatのスペース設定 ＞ 「アプリと統合」 ＞ 「Webhook」から生成されたURLを貼り付けます。
                            </p>
                        </div>

                        {/* スペース表示名 */}
                        {webhookUrl && (
                            <div className="space-y-1.5 pt-1">
                                <Label htmlFor="coach_space_name" className="text-[11px] font-semibold text-slate-700">
                                    スペース表示名（マスタ登録用）
                                </Label>
                                <div className="flex gap-2">
                                    <Input
                                        id="coach_space_name"
                                        value={spaceName}
                                        onChange={e => setSpaceName(e.target.value)}
                                        placeholder="例: 岡野コーチ連絡用スペース"
                                        className="bg-white text-xs h-8 flex-1"
                                    />
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={handleTestWebhook}
                                        disabled={testingWebhook || !webhookUrl}
                                        className="h-8 text-xs gap-1 border-indigo-200 text-indigo-700 hover:bg-indigo-50"
                                    >
                                        {testingWebhook ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                                        テスト送信
                                    </Button>
                                </div>
                            </div>
                        )}

                        <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
                            ※前日のレッスン予定リマインド（前日Cron）時に、このスペースへ担当レッスン予定と前回の練習内容が自動通知されます。（※公式LINEの日程調整検知は管理者専用スペースへ自動集約されるため、各コーチでの設定は不要です）
                        </p>
                    </div>
                </div>

                <div className="flex justify-end pt-2">
                    <Button type="submit" disabled={saving} className="bg-indigo-600 hover:bg-indigo-500 text-white">
                        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        LINE・通知設定を保存
                    </Button>
                </div>
            </form>

            <WebhookFormDialog
                webhook={null}
                open={isDialogOpen}
                onOpenChange={setIsDialogOpen}
                onSuccess={refreshWebhooks}
            />
        </>
    )
}

