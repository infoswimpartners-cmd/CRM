'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { MessageSquare, Smartphone, Copy, Check, ExternalLink, Mail, Save, Loader2, CheckCircle2, AlertCircle, RotateCcw, Clock } from 'lucide-react'
import { toast } from 'sonner'
import {
    updateCoachGoogleChatJoinStatusByAdmin,
    updateCoachOnboardingLinksByAdmin,
} from '@/actions/coach-onboarding'
import {
    formatOnboardingDateTime,
    getGoogleChatJoinSourceLabel,
    type GoogleChatInviteState,
} from '@/lib/coach-onboarding'

interface CoachContactToolsCardProps {
    coachId?: string
    googleChatEmail?: string | null
    googleChatSpaceUrl?: string | null
    googleChatInvite?: GoogleChatInviteState
    loginEmail: string
    lineAdminInviteUrl?: string | null
    coachName: string
}

export function CoachContactToolsCard({
    coachId,
    googleChatEmail,
    googleChatSpaceUrl,
    googleChatInvite,
    loginEmail,
    lineAdminInviteUrl,
    coachName
}: CoachContactToolsCardProps) {
    const router = useRouter()
    const [copiedChat, setCopiedChat] = useState(false)
    const [copiedLine, setCopiedLine] = useState(false)
    const [lineInput, setLineInput] = useState(lineAdminInviteUrl || '')
    const [chatSpaceInput, setChatSpaceInput] = useState(googleChatSpaceUrl || '')
    const [savingLinks, setSavingLinks] = useState(false)
    const [updatingChatStatus, setUpdatingChatStatus] = useState(false)

    const handleCopyChatEmail = async () => {
        const target = googleChatEmail || loginEmail
        try {
            await navigator.clipboard.writeText(target)
            setCopiedChat(true)
            toast.success(`Googleチャット用Gmail（${target}）をコピーしました`)
            setTimeout(() => setCopiedChat(false), 2000)
        } catch {
            toast.error('クリップボードへのコピーに失敗しました')
        }
    }

    const handleCopyLineUrl = async () => {
        if (!lineInput) return
        try {
            await navigator.clipboard.writeText(lineInput)
            setCopiedLine(true)
            toast.success('公式LINE管理者招待URLをコピーしました')
            setTimeout(() => setCopiedLine(false), 2000)
        } catch {
            toast.error('クリップボードへのコピーに失敗しました')
        }
    }

    const handleSaveOnboardingLinks = async () => {
        if (!coachId) return
        setSavingLinks(true)
        try {
            const res = await updateCoachOnboardingLinksByAdmin(coachId, {
                lineAdminInviteUrl: lineInput,
                googleChatSpaceUrl: chatSpaceInput,
            })
            if (!res.success) {
                toast.error(res.error || 'リンクの保存に失敗しました')
                return
            }
            toast.success(`${coachName || 'コーチ'}のオンボーディング招待URL・Chatリンクを保存しました`)
            router.refresh()
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setSavingLinks(false)
        }
    }

    const handleUpdateChatJoinStatus = async (input: { joined?: boolean; markInvited?: boolean }) => {
        if (!coachId) return
        setUpdatingChatStatus(true)
        try {
            const res = await updateCoachGoogleChatJoinStatusByAdmin(coachId, input)
            if (!res.success) {
                toast.error(res.error || 'ステータスの更新に失敗しました')
                return
            }
            if (input.joined === true) {
                toast.success(
                    res.completedAll
                        ? 'Google Chat参加済みを記録し、全オンボーディングを完了確定しました'
                        : 'Google Chat参加済み（管理者手動確認）を記録しました'
                )
            } else if (input.joined === false) {
                toast.success('Google Chat参加ステータスを未参加に戻しました')
            } else if (input.markInvited) {
                toast.success('Google Chat招待済み日時を記録しました')
            }
            router.refresh()
        } catch (err: any) {
            toast.error('エラーが発生しました: ' + err.message)
        } finally {
            setUpdatingChatStatus(false)
        }
    }

    return (
        <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                    <CardTitle className="flex items-center gap-2 text-base font-bold text-slate-800">
                        <MessageSquare className="h-5 w-5 text-blue-600 shrink-0" />
                        <span>業務連絡ツール連携状況（Google Chat ＆ LINE）</span>
                    </CardTitle>
                    <div className="flex items-center gap-2">
                        {googleChatEmail ? (
                            <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">
                                Gmail登録済
                            </Badge>
                        ) : (
                            <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">
                                Gmail未確認
                            </Badge>
                        )}
                        {coachId && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={handleSaveOnboardingLinks}
                                disabled={savingLinks}
                                className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
                            >
                                {savingLinks ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                    <Save className="h-3.5 w-3.5" />
                                )}
                                招待リンクを保存
                            </Button>
                        )}
                    </div>
                </div>
                <CardDescription className="text-xs text-slate-500">
                    本部連絡用のGoogle Chatスペースリンクおよび生徒連絡用公式LINE管理者招待URLを登録すると、コーチのオンボーディング画面（STEP 5・6）のボタンが有効化されます。
                </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4 pt-1">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Googleチャット情報 */}
                    <div className="p-4 rounded-xl border border-blue-100 bg-blue-50/40 space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-bold text-xs text-blue-900 flex items-center gap-1.5">
                                <Mail className="h-4 w-4 text-blue-600" />
                                STEP 5: Google Chat（招待ステータス・スペースリンク）
                            </span>
                            {googleChatInvite?.status === 'joined' ? (
                                <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-[10px] gap-1">
                                    <CheckCircle2 className="h-3 w-3" />
                                    参加済
                                </Badge>
                            ) : googleChatInvite?.status === 'invited_pending' ? (
                                <Badge
                                    className={`text-[10px] gap-1 ${
                                        (googleChatInvite.unjoinedDays ?? 0) >= 3
                                            ? 'bg-red-600 hover:bg-red-600 text-white'
                                            : 'bg-amber-500 hover:bg-amber-500 text-white'
                                    }`}
                                >
                                    <AlertCircle className="h-3 w-3" />
                                    招待済・未参加
                                    {googleChatInvite.unjoinedDays !== null
                                        ? `（${googleChatInvite.unjoinedDays}日経過）`
                                        : ''}
                                </Badge>
                            ) : (
                                <Badge variant="outline" className="text-[10px] text-slate-600 bg-white border-slate-300">
                                    未招待
                                </Badge>
                            )}
                        </div>

                        {/* 招待・参加ステータス詳細＆手動確認 */}
                        {googleChatInvite && (
                            <div className="bg-white p-3 rounded-lg border border-blue-200/60 space-y-2.5">
                                <div className="grid grid-cols-2 gap-2 text-[11px]">
                                    <div>
                                        <span className="text-slate-500 block">招待済み日時</span>
                                        <span className="font-semibold text-slate-800">
                                            {googleChatInvite.invitedAt
                                                ? formatOnboardingDateTime(googleChatInvite.invitedAt)
                                                : '未記録'}
                                        </span>
                                    </div>
                                    <div>
                                        <span className="text-slate-500 block">
                                            {googleChatInvite.isJoined ? '参加確認日時' : '未参加経過日数'}
                                        </span>
                                        {googleChatInvite.isJoined ? (
                                            <span className="font-semibold text-emerald-700">
                                                {googleChatInvite.joinedAt
                                                    ? formatOnboardingDateTime(googleChatInvite.joinedAt)
                                                    : '参加済'}
                                                <span className="text-[10px] text-slate-500 font-normal ml-1">
                                                    ({getGoogleChatJoinSourceLabel(googleChatInvite.joinSource)})
                                                </span>
                                            </span>
                                        ) : googleChatInvite.isUnjoinedAfterInvite && googleChatInvite.unjoinedDays !== null ? (
                                            <span
                                                className={`font-bold inline-flex items-center gap-1 ${
                                                    googleChatInvite.unjoinedDays >= 3
                                                        ? 'text-red-600'
                                                        : 'text-amber-700'
                                                }`}
                                            >
                                                <Clock className="h-3 w-3" />
                                                {googleChatInvite.unjoinedDays}日
                                            </span>
                                        ) : (
                                            <span className="text-slate-400">-</span>
                                        )}
                                    </div>
                                </div>

                                {coachId && (
                                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                                        {googleChatInvite.isJoined ? (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                disabled={updatingChatStatus}
                                                onClick={() => handleUpdateChatJoinStatus({ joined: false })}
                                                className="h-7 text-[11px] border-slate-300 text-slate-600 hover:bg-slate-50 gap-1"
                                            >
                                                {updatingChatStatus ? (
                                                    <Loader2 className="h-3 w-3 animate-spin" />
                                                ) : (
                                                    <RotateCcw className="h-3 w-3" />
                                                )}
                                                未参加に戻す
                                            </Button>
                                        ) : (
                                            <>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    disabled={updatingChatStatus}
                                                    onClick={() => handleUpdateChatJoinStatus({ joined: true })}
                                                    className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                                                >
                                                    {updatingChatStatus ? (
                                                        <Loader2 className="h-3 w-3 animate-spin" />
                                                    ) : (
                                                        <Check className="h-3 w-3" />
                                                    )}
                                                    参加済みにする（手動確認）
                                                </Button>
                                                {googleChatInvite.status === 'not_invited' && (
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={updatingChatStatus}
                                                        onClick={() => handleUpdateChatJoinStatus({ markInvited: true })}
                                                        className="h-7 text-[11px] border-blue-300 text-blue-700 hover:bg-blue-50 gap-1"
                                                    >
                                                        招待済みを記録
                                                    </Button>
                                                )}
                                            </>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="bg-white p-3 rounded-lg border border-blue-200/60 space-y-2">
                            <div className="text-[11px] text-slate-500">招待対象Gmail</div>
                            <div className="text-xs font-mono font-semibold text-slate-800 break-all">
                                {googleChatEmail || (
                                    <span className="text-slate-400 italic">
                                        （未設定 - ログインメール: {loginEmail}）
                                    </span>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={handleCopyChatEmail}
                                    className="h-8 text-xs bg-white border-blue-300 hover:bg-blue-50 text-blue-700 gap-1.5 shadow-xs"
                                >
                                    {copiedChat ? (
                                        <>
                                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                                            コピー完了
                                        </>
                                    ) : (
                                        <>
                                            <Copy className="h-3.5 w-3.5" />
                                            Gmailをコピー
                                        </>
                                    )}
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    asChild
                                    className="h-8 text-xs text-slate-600 gap-1"
                                >
                                    <a href="https://mail.google.com/chat/u/0/" target="_blank" rel="noopener noreferrer">
                                        <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                                        Google Chatを開く
                                    </a>
                                </Button>
                            </div>
                        </div>

                        {coachId && (
                            <div className="space-y-1">
                                <label className="text-[11px] font-semibold text-blue-900">
                                    Google Chat スペース参加リンク
                                </label>
                                <Input
                                    value={chatSpaceInput}
                                    onChange={(e) => setChatSpaceInput(e.target.value)}
                                    placeholder="https://chat.google.com/room/..."
                                    className="h-9 text-xs font-mono bg-white"
                                />
                            </div>
                        )}
                    </div>

                    {/* 公式LINE情報 */}
                    <div className="p-4 rounded-xl border border-emerald-100 bg-emerald-50/40 space-y-3">
                        <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-emerald-900 flex items-center gap-1.5">
                                <Smartphone className="h-4 w-4 text-emerald-600" />
                                STEP 6: 公式LINE 管理者招待URL
                            </span>
                            {lineInput ? (
                                <Badge className="bg-emerald-600 text-white text-[10px]">
                                    招待URL設定済
                                </Badge>
                            ) : (
                                <span className="text-[11px] text-slate-400 font-medium">
                                    未設定
                                </span>
                            )}
                        </div>

                        {coachId ? (
                            <div className="space-y-2">
                                <Input
                                    value={lineInput}
                                    onChange={(e) => setLineInput(e.target.value)}
                                    placeholder="https://manager.line.biz/invitation/..."
                                    className="h-9 text-xs font-mono bg-white"
                                />
                                {lineInput && (
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={handleCopyLineUrl}
                                            className="h-8 text-xs bg-white border-emerald-300 hover:bg-emerald-50 text-emerald-800 gap-1.5 shadow-xs"
                                        >
                                            {copiedLine ? (
                                                <>
                                                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                                                    コピー完了
                                                </>
                                            ) : (
                                                <>
                                                    <Copy className="h-3.5 w-3.5" />
                                                    URLをコピー
                                                </>
                                            )}
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            asChild
                                            className="h-8 text-xs text-slate-600 gap-1"
                                        >
                                            <a href={lineInput} target="_blank" rel="noopener noreferrer">
                                                <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                                                招待を開く
                                            </a>
                                        </Button>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="bg-white p-3 rounded-lg border border-emerald-200/60 space-y-2">
                                <div className="text-xs font-mono text-slate-700 break-all truncate">
                                    {lineAdminInviteUrl || (
                                        <span className="text-slate-400 italic">
                                            URL未設定
                                        </span>
                                    )}
                                </div>
                            </div>
                        )}

                        <p className="text-[11px] text-slate-500 leading-relaxed">
                            💡 コーチ専用の公式LINE管理者招待URL（24時間有効）を登録すると、コーチのオンボーディングSTEP 4のボタンが有効になります。
                        </p>
                    </div>
                </div>
            </CardContent>
        </Card>
    )
}
