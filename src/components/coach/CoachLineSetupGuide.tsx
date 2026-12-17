'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
    CheckCircle2,
    ChevronDown,
    ExternalLink,
    HelpCircle,
    KeyRound,
    Mail,
    ShieldCheck,
    Smartphone,
} from 'lucide-react'
import {
    COACH_LINE_FAQ_ITEMS,
    LINE_OA_APP_ANDROID_URL,
    LINE_OA_APP_IOS_URL,
} from '@/lib/coach-line-guide'

interface CoachLineSetupGuideProps {
    variant?: 'onboarding' | 'manual'
}

/**
 * コーチ向け「公式LINE 管理者参加（承認）かんたん手順＆FAQ」コンポーネント
 * オンボーディングSTEP4およびコーチマニュアルで共通利用する。
 */
export function CoachLineSetupGuide({ variant = 'onboarding' }: CoachLineSetupGuideProps) {
    // よくある誤解（新規開設の要否・個人LINE非連携）は初期状態で開いて即確認できるようにする
    const [openFaqIds, setOpenFaqIds] = useState<Record<string, boolean>>({
        'no-new-account': true,
        'no-personal-line': true,
    })

    const toggleFaq = (id: string) => {
        setOpenFaqIds((prev) => ({
            ...prev,
            [id]: !prev[id],
        }))
    }

    return (
        <div className="space-y-4">
            {/* 1. 冒頭の安心バナー：新規アカウント開設は不要であることを強調 */}
            <div className="p-3.5 sm:p-4 rounded-xl border border-emerald-200 bg-emerald-50/70 space-y-1.5">
                <div className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1 space-y-1">
                        <div className="font-bold text-xs sm:text-sm text-emerald-950 leading-snug">
                            公式アカウントは本部で作成済みです（新規開設は不要）
                        </div>
                        <p className="text-xs text-emerald-900/90 leading-relaxed">
                            ご自身で新しく公式アカウント（ページ）を開設する必要はありません。
                            {variant === 'onboarding'
                                ? '上の招待URLから「管理者として参加（承認）」するだけで設定が完了します。'
                                : '本部から届いた招待URLから「管理者として参加（承認）」するだけで利用を開始できます。'}
                        </p>
                    </div>
                </div>
            </div>

            {/* 2. かんたん3ステップ手順 */}
            <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="font-bold text-xs sm:text-sm text-slate-900 flex items-center gap-1.5 min-w-0">
                        <Smartphone className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span>かんたん3ステップ設定ガイド</span>
                    </div>
                    <Badge
                        variant="outline"
                        className="bg-white text-slate-600 border-slate-200 text-[10px] font-medium shrink-0"
                    >
                        個人LINEなしでもOK
                    </Badge>
                </div>

                {/* 手順1：管理アプリのダウンロード */}
                <div className="p-3 rounded-xl bg-white border border-slate-200/80 space-y-2.5">
                    <div className="flex items-start gap-2.5">
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600 text-white font-bold text-[11px] shrink-0 mt-0.5">
                            1
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                            <div className="font-bold text-xs sm:text-sm text-slate-900 leading-snug">
                                管理アプリ「LINE Official Account」をダウンロード
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed">
                                普段お使いのLINEとは別の公式管理専用アプリです。まずこちらをスマホに入れておきます。
                            </p>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            asChild
                            className="bg-white text-xs h-10 w-full whitespace-nowrap justify-center gap-1.5 border-slate-300 hover:bg-emerald-50 hover:border-emerald-300"
                        >
                            <a href={LINE_OA_APP_IOS_URL} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                <span>iPhone (App Store)</span>
                            </a>
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            asChild
                            className="bg-white text-xs h-10 w-full whitespace-nowrap justify-center gap-1.5 border-slate-300 hover:bg-emerald-50 hover:border-emerald-300"
                        >
                            <a href={LINE_OA_APP_ANDROID_URL} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                <span>Android (Google Play)</span>
                            </a>
                        </Button>
                    </div>
                </div>

                {/* 手順2：招待URLからログイン＆承認（案1：2つのログイン方法を並記） */}
                <div className="p-3 rounded-xl bg-white border border-slate-200/80 space-y-3">
                    <div className="flex items-start gap-2.5">
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600 text-white font-bold text-[11px] shrink-0 mt-0.5">
                            2
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                            <div className="font-bold text-xs sm:text-sm text-slate-900 leading-snug">
                                招待URLを開いてログインし「承認」をタップ
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed">
                                ログイン方法は、ご自身の希望に合わせて以下の<strong>どちらか一方</strong>を選べます。
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {/* 方法A：個人LINEと紐付けたくない方 */}
                        <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/50 space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <Badge className="bg-blue-600 hover:bg-blue-600 text-white border-0 text-[10px] shrink-0">
                                    方法A
                                </Badge>
                                <span className="font-bold text-xs text-blue-950 flex items-center gap-1 min-w-0">
                                    <Mail className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                                    <span>個人LINEに紐付けない</span>
                                </span>
                            </div>
                            <ol className="list-decimal list-inside text-[11px] sm:text-xs text-slate-700 space-y-1 leading-relaxed">
                                <li>
                                    画面下の<strong>「アカウントを作成」</strong>をタップ
                                </li>
                                <li>
                                    <strong>「ビジネスアカウント（メールアドレスで登録）」</strong>を選択
                                </li>
                                <li>
                                    メールアドレス・パスワードを設定し、そのまま招待を<strong>「承認」</strong>
                                </li>
                            </ol>
                            <p className="text-[11px] text-blue-800 font-medium pt-0.5 leading-relaxed">
                                → 個人LINEを一切使わずに管理できます。
                            </p>
                        </div>

                        {/* 方法B：手間なくログインしたい方 */}
                        <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white border-0 text-[10px] shrink-0">
                                    方法B
                                </Badge>
                                <span className="font-bold text-xs text-emerald-950 flex items-center gap-1 min-w-0">
                                    <KeyRound className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                    <span>かんたんログイン</span>
                                </span>
                            </div>
                            <ol className="list-decimal list-inside text-[11px] sm:text-xs text-slate-700 space-y-1 leading-relaxed">
                                <li>
                                    <strong>「LINEアカウントでログイン」</strong>をタップ
                                </li>
                                <li>
                                    認証後、表示された招待画面で<strong>「承認」</strong>をタップ
                                </li>
                            </ol>
                            <div className="flex items-start gap-1 text-[11px] text-emerald-800 font-medium pt-0.5 leading-relaxed">
                                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                                <span>
                                    個人LINEはログインの鍵として使うだけで、お客様に個人名やアイコン・IDが見えることは一切ありません。
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* 手順3：管理アプリにログインして確認 */}
                <div className="p-3 rounded-xl bg-white border border-slate-200/80 space-y-1.5">
                    <div className="flex items-start gap-2.5">
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600 text-white font-bold text-[11px] shrink-0 mt-0.5">
                            3
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                            <div className="font-bold text-xs sm:text-sm text-slate-900 leading-snug">
                                「LINE Official Account」アプリにログインして完了
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed">
                                手順1のアプリを開き、手順2で承認に使ったID（方法Aのメールアドレス、または方法Bの個人LINE）でログインしてください。自動的に専用公式アカウントが表示され、お客様とチャットできるようになります。
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            {/* 3. よくある質問（FAQアコーディオン） */}
            <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-white space-y-2.5">
                <div className="flex items-center gap-1.5 font-bold text-xs sm:text-sm text-slate-900">
                    <HelpCircle className="h-4 w-4 text-blue-600 shrink-0" />
                    <span>よくある質問（FAQ）</span>
                </div>

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                    {COACH_LINE_FAQ_ITEMS.map((item) => {
                        const isOpen = !!openFaqIds[item.id]
                        return (
                            <div key={item.id} className="bg-white">
                                <button
                                    type="button"
                                    onClick={() => toggleFaq(item.id)}
                                    aria-expanded={isOpen}
                                    className="flex items-start justify-between gap-2 w-full p-3 text-left hover:bg-slate-50 transition-colors"
                                >
                                    <span className="min-w-0 flex-1 text-xs font-semibold text-slate-800 leading-relaxed">
                                        Q. {item.question}
                                    </span>
                                    <ChevronDown
                                        className={`h-4 w-4 text-slate-400 shrink-0 mt-0.5 transition-transform duration-200 ${
                                            isOpen ? 'rotate-180 text-blue-600' : ''
                                        }`}
                                    />
                                </button>
                                {isOpen && (
                                    <div className="px-3 pb-3 pt-0.5 text-xs text-slate-600 leading-relaxed bg-slate-50/50 border-t border-slate-100">
                                        <span className="font-bold text-blue-700 mr-1">A.</span>
                                        {item.answer}
                                    </div>
                                )}
                            </div>
                        )
                    })}
                </div>
            </div>
        </div>
    )
}
