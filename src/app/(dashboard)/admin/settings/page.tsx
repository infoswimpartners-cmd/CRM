import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Calendar, Bell, ArrowRight, Database, Building2, MessageSquare, CheckCircle2, AlertCircle } from 'lucide-react'
import Link from 'next/link'
import { CompanySettingsForm } from "@/components/admin/CompanySettingsForm"
import { PaymentSlipTemplateForm } from "@/components/admin/PaymentSlipTemplateForm"
import { TermsSettingsForm } from "@/components/admin/TermsSettingsForm"
import { ShinkichiCalendarSettingsForm } from "@/components/admin/ShinkichiCalendarSettingsForm"
import { getGoogleChatAdminConnectionStatus } from '@/lib/google-chat-api'
import {
    createSupabaseGoogleChatUserSendStore,
    getGoogleChatUserSendConnectionStatus,
} from '@/lib/google-chat-user-send'
import { isAdminOnboardingRole } from '@/lib/coach-onboarding'

export default async function SettingsPage(props: {
    searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
    const resolvedSearchParams = props.searchParams ? await props.searchParams : {}
    const gchatSuccess = typeof resolvedSearchParams.gchat_success === 'string' ? resolvedSearchParams.gchat_success : null
    const gchatError = typeof resolvedSearchParams.gchat_error === 'string' ? resolvedSearchParams.gchat_error : null
    const gchatEmailParam = typeof resolvedSearchParams.gchat_email === 'string' ? resolvedSearchParams.gchat_email : null
    const supabase = await createClient()

    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        redirect('/login')
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single()

    if (!profile) {
        return <div>Profile not found</div>
    }

    // 新吉コーチの登録先Googleカレンダー設定を取得
    const { data: shinkichiCalConfig } = await supabase
        .from('app_configs')
        .select('value')
        .eq('key', 'shinkichi_calendar_id')
        .maybeSingle()
    const shinkichiCalendarId = shinkichiCalConfig?.value || ''

    const isAdmin = isAdminOnboardingRole(profile.role)
    const gchatStatus = isAdmin ? await getGoogleChatAdminConnectionStatus() : null
    const userSendStore = isAdmin ? createSupabaseGoogleChatUserSendStore() : null
    const [userSendStatus, userSendTestSpace, userSendMappings] =
        isAdmin && userSendStore
            ? await Promise.all([
                  getGoogleChatUserSendConnectionStatus({ store: userSendStore }),
                  userSendStore.getTestSpaceConfig(),
                  userSendStore.listAllCoachSpaceMappings(),
              ])
            : [null, null, []]
    const activeConfiguredCoachSpaceCount = userSendMappings.filter((m) => m.isEnabled).length

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-bold tracking-tight">システム設定</h1>
                <p className="text-gray-500">アプリケーションの環境設定</p>
            </div>

            <Card className="border-blue-200 bg-blue-50/20">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-slate-800">
                        <Database className="h-5 w-5 text-blue-600" />
                        マスタ設定（施設・レッスン種類・会員区分・報酬設定）
                    </CardTitle>
                    <CardDescription>
                        プール施設情報、レッスン種別・料金、会員種別、顧客ステータス、コーチ報酬率を一元管理できます。
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="flex items-center justify-between p-4 bg-white border border-slate-200 rounded-lg shadow-xs hover:border-blue-300 transition-colors">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
                                    <Building2 className="h-5 w-5" />
                                </div>
                                <div>
                                    <div className="font-semibold text-slate-900 text-sm">施設管理マスタ</div>
                                    <div className="text-xs text-slate-500">プール施設・利用料設定・所在地</div>
                                </div>
                            </div>
                            <Button asChild size="sm" className="bg-blue-600 hover:bg-blue-700">
                                <Link href="/admin/masters/facilities">
                                    施設を開く <ArrowRight className="h-3.5 w-3.5 ml-1" />
                                </Link>
                            </Button>
                        </div>

                        <div className="flex items-center justify-between p-4 bg-white border border-slate-200 rounded-lg shadow-xs hover:border-blue-300 transition-colors">
                            <div className="flex items-center gap-3">
                                <div className="p-2 bg-slate-100 text-slate-600 rounded-lg">
                                    <Database className="h-5 w-5" />
                                </div>
                                <div>
                                    <div className="font-semibold text-slate-900 text-sm">マスタ管理全体</div>
                                    <div className="text-xs text-slate-500">レッスン種類・会員区分・ステータス・報酬</div>
                                </div>
                            </div>
                            <Button asChild size="sm" variant="outline">
                                <Link href="/admin/masters">
                                    一覧へ <ArrowRight className="h-3.5 w-3.5 ml-1" />
                                </Link>
                            </Button>
                        </div>
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>全体スケジュール - Googleカレンダー連携</CardTitle>
                    <CardDescription>
                        スクール全体のレッスンスケジュールや体験申し込みをGoogleカレンダー（メインカレンダー）と同期します。
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="flex items-center justify-between p-4 border rounded-lg">
                        <div className="flex items-center gap-4">
                            <div className="p-2 bg-blue-50 rounded-full">
                                <Calendar className="h-6 w-6 text-blue-500" />
                            </div>
                            <div>
                                <div className="font-medium">Googleカレンダーステータス</div>
                                {profile.google_refresh_token ? (
                                    <div className="flex items-center gap-2 text-sm text-green-600 mt-1">
                                        <div className="w-2 h-2 bg-green-500 rounded-full" />
                                        連携済み
                                    </div>
                                ) : (
                                    <div className="text-sm text-gray-500 mt-1">未連携</div>
                                )}
                            </div>
                        </div>
                        {profile.google_refresh_token ? (
                            <Button variant="outline" disabled className="text-green-600 border-green-200 bg-green-50">
                                連携中
                            </Button>
                        ) : (
                            <Button asChild>
                                <a href="/api/google/auth">連携する</a>
                            </Button>
                        )}
                    </div>

                    <ShinkichiCalendarSettingsForm initialCalendarId={shinkichiCalendarId} />
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>利用規約設定</CardTitle>
                    <CardDescription>
                        体験申し込みフォームに表示される利用規約を編集します。
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <TermsSettingsForm />
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <Bell className="h-5 w-5 text-indigo-600" />
                        Google Chat Webhook設定（コーチ通知・お知らせ配信）
                    </CardTitle>
                    <CardDescription>
                        コーチへの前日レッスンリマインドやLINE日程調整検知、全体お知らせで使用するGoogle Chatスペースを管理します。
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="flex items-center justify-between p-4 border rounded-lg bg-indigo-50/30">
                        <div>
                            <div className="font-semibold text-slate-800">連携Webhookスペースの登録・編集</div>
                            <p className="text-xs text-slate-500 mt-1">
                                Google Chatの各スペースで発行したWebhook URLを一元管理できます。
                            </p>
                        </div>
                        <Button asChild className="gap-1.5 bg-indigo-600 hover:bg-indigo-700">
                            <Link href="/admin/webhooks">
                                Webhook管理を開く <ArrowRight className="h-4 w-4" />
                            </Link>
                        </Button>
                    </div>
                </CardContent>
            </Card>

            {isAdmin && gchatStatus && (
                <Card className="border-emerald-200 bg-emerald-50/20">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-slate-800">
                            <MessageSquare className="h-5 w-5 text-emerald-600" />
                            コーチ専用Google Chat 自動作成連携（info@swim-partners.com）
                        </CardTitle>
                        <CardDescription>
                            新規コーチのオンボーディングSTEP 4完了時に、専用スペースの作成・外部Gmail招待・【全体】業務連絡スペース招待を自動実行するための管理者OAuth連携です。
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        {gchatSuccess === 'connected' && (
                            <div className="p-3 rounded-lg bg-emerald-100/80 border border-emerald-300 text-xs text-emerald-900 flex items-center gap-2">
                                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                                <span>Google Chat自動作成用の管理者連携が完了しました。</span>
                            </div>
                        )}
                        {gchatError && (
                            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                                <span>
                                    連携エラー（{gchatError}）
                                    {gchatError === 'unauthorized_google_account' && gchatEmailParam
                                        ? `: ${gchatEmailParam} ではなく info@swim-partners.com でログインして認可してください。`
                                        : '。再度「連携する」ボタンから info@swim-partners.com でお試しください。'}
                                </span>
                            </div>
                        )}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border rounded-lg bg-white">
                            <div>
                                <div className="font-semibold text-sm text-slate-800">
                                    Google Chat API 管理者トークン状態
                                </div>
                                {gchatStatus.connected ? (
                                    <div className="flex items-center gap-2 text-xs text-emerald-700 mt-1">
                                        <div className="w-2 h-2 bg-emerald-500 rounded-full" />
                                        <span>
                                            連携中（{gchatStatus.authorizedEmail || 'info@swim-partners.com'} / 保存先: {gchatStatus.source === 'system_secrets' ? '暗号化DB' : '環境変数'}）
                                        </span>
                                    </div>
                                ) : (
                                    <div className="text-xs text-amber-700 mt-1">
                                        未連携（info@swim-partners.com で1回だけ認可すると自動作成が有効になります）
                                    </div>
                                )}
                            </div>
                            <Button asChild variant={gchatStatus.connected ? 'outline' : 'default'} className="shrink-0">
                                <a href="/api/admin/google-chat/auth">
                                    {gchatStatus.connected ? '再連携する' : 'info@swim-partners.com で連携する'}
                                </a>
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            )}

            {isAdmin && userSendStatus && (
                <Card className="border-teal-200 bg-teal-50/20">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-slate-800">
                            <MessageSquare className="h-5 w-5 text-teal-600" />
                            Google Chat ユーザー認証送信基盤（本人表示: info@swim-partners.com）
                        </CardTitle>
                        <CardDescription>
                            コーチへの Google Chat 連絡を Webhook／アプリ表示ではなく、info@swim-partners.com の本人表示でテキスト送信する専用基盤です（内部通知用 Webhook とは分離）。
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 border rounded-lg bg-white">
                            <div className="space-y-1">
                                <div className="font-semibold text-sm text-slate-800">
                                    接続・コーチ別 Space 設定・テスト送信先ステータス
                                </div>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                                    {userSendStatus.connectionState === 'connected' ? (
                                        <span className="text-emerald-700 font-medium flex items-center gap-1.5">
                                            <span className="w-2 h-2 bg-emerald-500 rounded-full" />
                                            接続済（{userSendStatus.authorizedEmail}）
                                        </span>
                                    ) : userSendStatus.connectionState === 'token_expired' ? (
                                        <span className="text-red-700 font-medium">
                                            トークン失効（要再接続）
                                        </span>
                                    ) : (
                                        <span className="text-amber-700 font-medium">
                                            未接続（info@swim-partners.com のみ接続可）
                                        </span>
                                    )}
                                    <span className="text-slate-600">
                                        コーチ別Space設定済: <strong>{activeConfiguredCoachSpaceCount}</strong> 名
                                    </span>
                                    <span className="text-slate-600">
                                        テスト送信先:{' '}
                                        <code className="font-mono">
                                            {userSendTestSpace?.spaceName || '未設定'}
                                        </code>
                                    </span>
                                </div>
                            </div>
                            <Button asChild className="shrink-0 gap-1.5 bg-teal-600 hover:bg-teal-700 text-white">
                                <Link href="/admin/google-chat-user-send">
                                    本人送信・Space管理を開く <ArrowRight className="h-4 w-4" />
                                </Link>
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            )}

            <Card>
                <CardHeader>
                    <CardTitle>会社情報・支払通知書設定</CardTitle>
                </CardHeader>
                <CardContent>
                    <CompanySettingsForm />
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>通知書テンプレート設定</CardTitle>
                </CardHeader>
                <CardContent>
                    <PaymentSlipTemplateForm />
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>各種設定</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="bg-blue-50 p-4 rounded-lg text-blue-800">
                        <p className="font-bold">お知らせ</p>
                        <p>前日リマインドや各種通知の設定は「メッセージ設定」メニューに統合されました。</p>
                        <a href="/admin/email-templates" className="text-blue-600 underline mt-2 inline-block">メッセージ設定へ移動</a>
                    </div>
                </CardContent>
            </Card>
        </div>
    )
}
