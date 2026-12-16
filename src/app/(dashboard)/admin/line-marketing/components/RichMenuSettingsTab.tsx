'use client'

import React, { useState, useEffect } from 'react'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { toast } from 'sonner'
import {
    CreditCard,
    Menu,
    CheckCircle2,
    Copy,
    RefreshCw,
    ExternalLink,
    AlertCircle,
    Users,
    Unlink,
    Info,
    Sparkles,
    Check,
} from 'lucide-react'
import {
    getRichMenuSettingsAction,
    saveRichMenuSettingsAction,
    syncAllActiveMembersRichMenu,
    getOfficialLineRichMenuListAction,
} from '@/actions/line-richmenu'
import { unlinkAllUserRichMenusAction } from '@/actions/line-marketing'
import { getStaleLocalCache, setLocalCache } from '@/lib/local-cache'

const MEMBER_RICHMENU_CACHE_KEY = 'line_member_rich_menu_id'
const OFFICIAL_MENUS_CACHE_KEY = 'line_official_richmenus'

export function RichMenuSettingsTab() {
    const [memberRichMenuId, setMemberRichMenuId] = useState<string>(() => {
        return getStaleLocalCache<string>(MEMBER_RICHMENU_CACHE_KEY) || ''
    })
    const [availableRichMenus, setAvailableRichMenus] = useState<Array<{
        richMenuId: string;
        name: string;
        chatBarText: string;
        selected: boolean;
    }>>(() => {
        return getStaleLocalCache<any>(OFFICIAL_MENUS_CACHE_KEY) || []
    })
    const [isLoading, setIsLoading] = useState(() => !getStaleLocalCache(MEMBER_RICHMENU_CACHE_KEY))
    const [isLoadingMenus, setIsLoadingMenus] = useState(false)
    const [isSaving, setIsSaving] = useState(false)
    const [isSyncing, setIsSyncing] = useState(false)
    const [isUnlinking, setIsUnlinking] = useState(false)
    const [isUnlinkConfirmOpen, setIsUnlinkConfirmOpen] = useState(false)

    const portalUrl = typeof window !== 'undefined'
        ? `${window.location.origin}/member/billing/stripe-portal`
        : 'https://manager.swim-partners.com/member/billing/stripe-portal'

    const mypageBillingUrl = typeof window !== 'undefined'
        ? `${window.location.origin}/member/billing`
        : 'https://manager.swim-partners.com/member/billing'

    useEffect(() => {
        loadSettings()
        loadAvailableMenus()
    }, [])

    const loadSettings = async () => {
        if (!getStaleLocalCache(MEMBER_RICHMENU_CACHE_KEY)) {
            setIsLoading(true)
        }
        try {
            const settings = await getRichMenuSettingsAction()
            if (settings?.memberRichMenuId) {
                setMemberRichMenuId(settings.memberRichMenuId)
                setLocalCache(MEMBER_RICHMENU_CACHE_KEY, settings.memberRichMenuId)
            }
        } catch (e: any) {
            console.error('Failed to load rich menu settings:', e)
        } finally {
            setIsLoading(false)
        }
    }

    const loadAvailableMenus = async () => {
        setIsLoadingMenus(true)
        try {
            const res = await getOfficialLineRichMenuListAction()
            if (res.success && res.richmenus) {
                setAvailableRichMenus(res.richmenus)
                setLocalCache(OFFICIAL_MENUS_CACHE_KEY, res.richmenus)
            }
        } catch (e: any) {
            console.warn('Failed to fetch official LINE rich menu list:', e)
        } finally {
            setIsLoadingMenus(false)
        }
    }

    const handleSave = async () => {
        setIsSaving(true)
        try {
            const res = await saveRichMenuSettingsAction({
                memberRichMenuId: memberRichMenuId.trim(),
            })
            if (res.success) {
                toast.success('リッチメニュー設定を保存しました。')
            } else {
                toast.error('保存に失敗しました: ' + (res.error || '不明なエラー'))
            }
        } catch (e: any) {
            toast.error('保存処理中にエラーが発生しました。')
        } finally {
            setIsSaving(false)
        }
    }

    const handleSyncAllMembers = async () => {
        if (!memberRichMenuId.trim()) {
            toast.error('先に会員用リッチメニューIDを入力して保存してください。')
            return
        }

        setIsSyncing(true)
        try {
            const res = await syncAllActiveMembersRichMenu()
            if (res.success) {
                toast.success(
                    `一括反映が完了しました（有効会員 ${res.totalActiveWithLine} 名中 ${res.linkedCount} 件に適用）`
                )
            } else {
                toast.error('一括反映に失敗しました: ' + (res.error || '不明なエラー'))
            }
        } catch (e: any) {
            toast.error('一括反映処理中にエラーが発生しました。')
        } finally {
            setIsSyncing(false)
        }
    }

    const handleUnlinkAll = () => {
        setIsUnlinkConfirmOpen(true)
    }

    const handleConfirmUnlinkAll = async () => {
        setIsUnlinkConfirmOpen(false)
        setIsUnlinking(true)
        try {
            const res = await unlinkAllUserRichMenusAction()
            if (res.success) {
                toast.success(`全ユーザーの個別リッチメニューを解除しました（${res.unlinkedCount}件解除）`)
            } else {
                toast.error('解除に失敗しました: ' + (res.error || '不明なエラー'))
            }
        } catch (e: any) {
            toast.error('解除処理中にエラーが発生しました。')
        } finally {
            setIsUnlinking(false)
        }
    }

    const copyToClipboard = (text: string, label: string) => {
        navigator.clipboard.writeText(text)
        toast.success(`${label}をクリップボードにコピーしました`)
    }

    return (
        <div className="space-y-5 sm:space-y-6">
            {/* 1. リッチメニューID設定 & 自動切り替え */}
            <Card className="border-slate-200 shadow-sm">
                <CardHeader className="p-4 sm:p-6">
                    <div className="flex items-start sm:items-center gap-2.5">
                        <div className="p-2 bg-blue-50 text-blue-600 rounded-lg shrink-0">
                            <Menu className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                            <CardTitle className="text-base sm:text-lg font-bold text-slate-800">
                                会員用リッチメニュー自動切り替え設定
                            </CardTitle>
                            <CardDescription className="text-xs sm:text-sm mt-0.5">
                                顧客が入会（ステータスが「受講中・有効会員」）した際に、LINE公式アカウントのリッチメニューを自動で会員専用メニューへ切り替えます。
                            </CardDescription>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-4 sm:p-6 pt-0 space-y-5 sm:space-y-6">
                    <div className="bg-blue-50/60 border border-blue-200/80 rounded-xl p-3.5 sm:p-4 text-xs text-blue-900 leading-relaxed space-y-2">
                        <div className="flex items-center gap-1.5 font-bold text-sm text-blue-950">
                            <Sparkles className="h-4 w-4 text-blue-600 shrink-0" aria-hidden="true" />
                            <span>自動切り替えの仕組み</span>
                        </div>
                        <ul className="list-disc list-inside space-y-1 text-slate-700 pl-1">
                            <li><strong>入会時（自動）</strong>: 会員登録や初回決済が完了すると、対象のLINEユーザーに自動で「会員用リッチメニュー」が適用されます。</li>
                            <li><strong>退会時（自動）</strong>: 退会処理（ステータス: withdrawn）が行われると、個別の会員リッチメニューが解除され、初回の見込み客用リッチメニュー（デフォルト）へ自動で戻ります。</li>
                            <li><strong>既存会員への一括適用</strong>: 下記の「既存会員全員に一括適用」ボタンを押すと、現在受講中の会員全員に即座に会員用リッチメニューが適用されます。</li>
                        </ul>
                    </div>

                    <div className="space-y-3 max-w-xl">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <Label htmlFor="memberRichMenuId" className="text-sm font-bold text-slate-700">
                                会員用リッチメニューID <span className="text-rose-500">*</span>
                            </Label>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={loadAvailableMenus}
                                disabled={isLoadingMenus}
                                className="min-h-[36px] sm:h-7 text-xs text-blue-600 hover:text-blue-800 gap-1 whitespace-nowrap"
                            >
                                <RefreshCw className={`h-3 w-3 shrink-0 ${isLoadingMenus ? 'animate-spin' : ''}`} aria-hidden="true" />
                                公式メニューを再取得
                            </Button>
                        </div>

                        {/* LINE公式アカウントから取得したリッチメニュー一覧のクイック選択 */}
                        {availableRichMenus.length > 0 && (
                            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                                    <Menu className="h-3.5 w-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                                    公式LINEのリッチメニューからワンクリック選択:
                                </span>
                                <div className="grid grid-cols-1 gap-1.5 max-h-48 overflow-y-auto">
                                    {availableRichMenus.map((rm) => {
                                        const isSelected = memberRichMenuId.trim() === rm.richMenuId;
                                        return (
                                            <button
                                                key={rm.richMenuId}
                                                type="button"
                                                onClick={() => {
                                                    setMemberRichMenuId(rm.richMenuId);
                                                    toast.info(`「${rm.name}」を選択しました。「設定を保存」を押して確定してください。`);
                                                }}
                                                className={`text-left min-h-[44px] p-2.5 rounded-lg border text-xs flex items-center justify-between transition-all cursor-pointer ${
                                                    isSelected
                                                        ? 'bg-blue-50 border-blue-500 text-blue-900 font-bold'
                                                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                                }`}
                                            >
                                                <div className="min-w-0 flex-1">
                                                    <span className="font-semibold block truncate">{rm.name}</span>
                                                    <span className="text-[10px] text-slate-400 block font-mono truncate">{rm.richMenuId}</span>
                                                </div>
                                                {isSelected && <Check className="h-4 w-4 text-blue-600 shrink-0 ml-2" aria-hidden="true" />}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <div className="flex flex-col sm:flex-row gap-2">
                            <Input
                                id="memberRichMenuId"
                                placeholder="richmenu-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                                value={memberRichMenuId}
                                onChange={(e) => setMemberRichMenuId(e.target.value)}
                                disabled={isLoading || isSaving}
                                className="font-mono text-base sm:text-sm h-11 sm:h-10"
                            />
                            <Button
                                onClick={handleSave}
                                disabled={isSaving || isLoading}
                                className="w-full sm:w-auto min-h-[44px] sm:h-10 px-5 bg-slate-900 hover:bg-slate-800 text-white shrink-0 whitespace-nowrap"
                            >
                                {isSaving ? '保存中...' : '設定を保存'}
                            </Button>
                        </div>
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                            ※ LINE Official Account Manager（LINE公式管理画面）の「リッチメニュー」で作成した会員用メニューのIDを入力してください。
                        </p>
                    </div>

                    <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2.5">
                        <Button
                            onClick={handleSyncAllMembers}
                            disabled={isSyncing || !memberRichMenuId.trim()}
                            className="w-full sm:w-auto min-h-[44px] h-auto py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs sm:text-sm gap-2 shadow-xs"
                        >
                            <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{isSyncing ? '一括適用中...' : '既存会員全員に一括適用'}</span>
                        </Button>

                        <Button
                            onClick={handleUnlinkAll}
                            disabled={isUnlinking}
                            variant="outline"
                            className="w-full sm:w-auto min-h-[44px] h-auto py-2.5 px-4 text-slate-600 hover:text-rose-600 hover:border-rose-300 text-xs sm:text-sm gap-2"
                        >
                            <Unlink className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>{isUnlinking ? '解除中...' : '全ユーザーの個別設定を解除'}</span>
                        </Button>
                    </div>
                </CardContent>
            </Card>

            {/* 2. リッチメニューに設定するリンク（支払い・カード変更URL） */}
            <Card className="border-slate-200 shadow-sm">
                <CardHeader className="p-4 sm:p-6">
                    <div className="flex items-start sm:items-center gap-2.5">
                        <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg shrink-0">
                            <CreditCard className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                            <CardTitle className="text-base sm:text-lg font-bold text-slate-800">
                                リッチメニュー設定用 Stripe支払い変更リンク
                            </CardTitle>
                            <CardDescription className="text-xs sm:text-sm mt-0.5">
                                会員用リッチメニューの「お支払い・カード変更」ボタンのアクションURLとしてご設定ください。
                            </CardDescription>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-4 sm:p-6 pt-0 space-y-4">
                    <div className="space-y-4">
                        {/* URL 1: LIFFダイレクト遷移URL */}
                        <div className="p-3.5 sm:p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <span className="font-bold text-xs sm:text-sm text-slate-800 flex items-center gap-1.5 min-w-0">
                                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                                    <span>推奨: LINE内ダイレクト遷移URL（ボタンURL指定）</span>
                                </span>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => copyToClipboard(portalUrl, 'ダイレクト遷移URL')}
                                    className="self-end sm:self-auto shrink-0 min-h-[40px] sm:h-8 px-3 text-xs gap-1.5 text-slate-700 bg-white border border-slate-200 sm:bg-transparent sm:border-transparent hover:text-slate-900 whitespace-nowrap"
                                >
                                    <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> コピー
                                </Button>
                            </div>
                            <div className="bg-white p-2.5 rounded-lg border border-slate-200 font-mono text-xs text-slate-700 break-all select-all">
                                {portalUrl}
                            </div>
                            <p className="text-xs text-slate-500 leading-relaxed">
                                LINEアプリ内でタップすると、LINEユーザーIDを自動判定して<strong>パスワード入力不要で直接Stripeのカード変更画面</strong>を開きます。
                            </p>
                        </div>

                        {/* URL 2: 会員マイページURL */}
                        <div className="p-3.5 sm:p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <span className="font-bold text-xs sm:text-sm text-slate-800 flex items-center gap-1.5 min-w-0">
                                    <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0"></span>
                                    <span>通常案内用: 会員マイページ（お支払い画面）URL</span>
                                </span>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => copyToClipboard(mypageBillingUrl, 'マイページURL')}
                                    className="self-end sm:self-auto shrink-0 min-h-[40px] sm:h-8 px-3 text-xs gap-1.5 text-slate-700 bg-white border border-slate-200 sm:bg-transparent sm:border-transparent hover:text-slate-900 whitespace-nowrap"
                                >
                                    <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> コピー
                                </Button>
                            </div>
                            <div className="bg-white p-2.5 rounded-lg border border-slate-200 font-mono text-xs text-slate-700 break-all select-all">
                                {mypageBillingUrl}
                            </div>
                            <p className="text-xs text-slate-500 leading-relaxed">
                                通常ブラウザ（PCやSafari）からカード変更を行う場合や、メール・チャットで生徒に直接ご案内する際に使用できます。
                            </p>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* 個別設定解除確認ダイアログ */}
            <AlertDialog open={isUnlinkConfirmOpen} onOpenChange={setIsUnlinkConfirmOpen}>
                <AlertDialogContent className="max-w-md p-5 sm:p-6">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="text-base font-bold text-slate-900">
                            全ユーザーの個別リッチメニュー設定を解除しますか？
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-xs text-slate-600 leading-relaxed">
                            全ユーザーの個別リッチメニュー設定を解除し、初期（デフォルト）リッチメニューに戻します。必要に応じて後から「既存会員全員に一括適用」で再適用できます。
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter className="flex-col-reverse sm:flex-row gap-2 pt-2">
                        <AlertDialogCancel className="w-full sm:w-auto min-h-[44px] sm:h-9 text-xs">
                            キャンセル
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleConfirmUnlinkAll}
                            className="w-full sm:w-auto min-h-[44px] sm:h-9 text-xs bg-rose-600 hover:bg-rose-700 text-white"
                        >
                            個別設定を解除する
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}
