'use client'

import { useState } from 'react'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { FileText, ShieldCheck } from 'lucide-react'
import {
    BASIC_AGREEMENT,
    NDA_AGREEMENT,
    COMPANY_INFO
} from '@/lib/constants/agreements'
import { CompensationMemorandumBody } from '@/components/coach/CompensationMemorandumBody'
import type { ResolvedAgreedContractRate } from '@/lib/coach-contract-reward'

interface CoachContractModalProps {
    agreedAt?: string | null
    overrideCoachRank?: number | null
    agreedContractRate?: ResolvedAgreedContractRate | null
    coachName?: string | null
    buttonVariant?: 'outline' | 'default' | 'ghost'
    className?: string
}

export function CoachContractModal({
    agreedAt,
    overrideCoachRank,
    agreedContractRate,
    coachName,
    buttonVariant = 'outline',
    className,
}: CoachContractModalProps) {
    const [open, setOpen] = useState(false)

    // 同意時点の報酬率が記録されている場合はその率を控えとして表示し、
    // 旧形式同意ログ（記録なし）の場合は現在の設定値であることを明示して表示する
    const hasRecordedAgreedRate = Boolean(agreedContractRate?.recorded)
    const displayRate = hasRecordedAgreedRate
        ? agreedContractRate?.rawRate ?? null
        : overrideCoachRank ?? null
    const termsHeadingLabel = hasRecordedAgreedRate
        ? '契約同意時の条件'
        : agreedAt
            ? '現在の設定条件'
            : '甲乙合意内容'
    const termsFootnote =
        !hasRecordedAgreedRate && agreedAt
            ? '※ 同意時点の報酬率記録機能の導入前に締結された契約のため、現在設定されている報酬条件を表示しています。'
            : null

    const formatDate = (isoString?: string | null) => {
        if (!isoString) return null
        try {
            return new Date(isoString).toLocaleString('ja-JP', {
                year: 'numeric',
                month: '2-digit',
                day: '2-digit'
            })
        } catch {
            return isoString
        }
    }

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button variant={buttonVariant} size="sm" className={`gap-1.5 ${className}`}>
                    <FileText className="h-4 w-4 text-blue-600" />
                    <span>業務委託契約書・覚書・NDAを確認</span>
                </Button>
            </DialogTrigger>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-hidden flex flex-col p-6">
                <DialogHeader className="border-b pb-3">
                    <div className="flex items-center justify-between">
                        <DialogTitle className="text-lg font-bold flex items-center gap-2">
                            <ShieldCheck className="h-5 w-5 text-blue-600" />
                            契約内容の確認（控え）
                        </DialogTitle>
                        {agreedAt && (
                            <span className="text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-full font-medium">
                                同意済 ({formatDate(agreedAt)})
                            </span>
                        )}
                    </div>
                    <DialogDescription className="text-xs text-slate-500">
                        Swim Partnersとの間で電磁的に合意された業務委託基本契約・報酬覚書・秘密保持契約（NDA）の内容です。
                    </DialogDescription>
                </DialogHeader>

                <Tabs defaultValue="basic" className="flex-1 overflow-hidden flex flex-col mt-2">
                    <TabsList className="grid grid-cols-3 bg-slate-100 h-10">
                        <TabsTrigger value="basic" className="text-xs font-semibold">
                            業務委託契約書
                        </TabsTrigger>
                        <TabsTrigger value="memo" className="text-xs font-semibold">
                            報酬に関する覚書
                        </TabsTrigger>
                        <TabsTrigger value="nda" className="text-xs font-semibold">
                            秘密保持契約(NDA)
                        </TabsTrigger>
                    </TabsList>

                    {/* 基本契約書 */}
                    <TabsContent value="basic" className="flex-1 overflow-y-auto mt-3 p-4 border rounded-xl bg-slate-50/40 text-xs sm:text-sm space-y-4">
                        <div className="text-center font-bold text-base text-slate-900 border-b pb-2">
                            {BASIC_AGREEMENT.title}
                        </div>
                        <p className="text-slate-600 leading-relaxed">{BASIC_AGREEMENT.preamble}</p>

                        {BASIC_AGREEMENT.articles.map((art, idx) => (
                            <div key={idx} className="space-y-1">
                                <h4 className="font-bold text-slate-900">{art.title}</h4>
                                {Array.isArray(art.content) ? (
                                    <div className="space-y-0.5 pl-2 text-slate-700">
                                        {art.content.map((c, i) => (
                                            <p key={i}>{c}</p>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="pl-2 text-slate-700">{art.content}</p>
                                )}
                            </div>
                        ))}

                        <div className="pt-4 border-t space-y-1 text-xs text-slate-600">
                            <div>【甲】名称: {COMPANY_INFO.name} / 代表者: {COMPANY_INFO.representative}</div>
                            <div>所在地: 〒{COMPANY_INFO.postalCode} {COMPANY_INFO.address}</div>
                        </div>
                    </TabsContent>

                    {/* 覚書 */}
                    <TabsContent value="memo" className="flex-1 overflow-y-auto mt-3 p-4 border rounded-xl bg-slate-50/40 text-xs sm:text-sm space-y-4">
                        <CompensationMemorandumBody
                            overrideCoachRank={displayRate}
                            coachName={coachName}
                            termsHeadingLabel={termsHeadingLabel}
                            termsFootnote={termsFootnote}
                        />
                    </TabsContent>

                    {/* NDA */}
                    <TabsContent value="nda" className="flex-1 overflow-y-auto mt-3 p-4 border rounded-xl bg-slate-50/40 text-xs sm:text-sm space-y-4">
                        <div className="text-center font-bold text-base text-slate-900 border-b pb-2">
                            {NDA_AGREEMENT.title}
                        </div>
                        <p className="text-slate-600 leading-relaxed">{NDA_AGREEMENT.preamble}</p>

                        {NDA_AGREEMENT.articles.map((art, idx) => (
                            <div key={idx} className="space-y-1">
                                <h4 className="font-bold text-slate-900">{art.title}</h4>
                                {Array.isArray(art.content) ? (
                                    <div className="space-y-0.5 pl-2 text-slate-700">
                                        {art.content.map((c, i) => (
                                            <p key={i}>{c}</p>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="pl-2 text-slate-700">{art.content}</p>
                                )}
                            </div>
                        ))}
                    </TabsContent>
                </Tabs>
            </DialogContent>
        </Dialog>
    )
}
