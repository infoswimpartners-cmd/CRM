import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { ChevronLeft, Sparkles, AlertCircle } from 'lucide-react'
import { getAdminCoachesOnboardingList } from '@/actions/coach-onboarding'
import { CoachOnboardingAdminTable } from '@/components/admin/CoachOnboardingAdminTable'
import { CoachOnboardingGuideDialog } from '@/components/admin/CoachOnboardingGuideDialog'

export const dynamic = 'force-dynamic'

export default async function AdminCoachesOnboardingPage() {
    const res = await getAdminCoachesOnboardingList()

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <Button variant="ghost" size="icon" asChild>
                        <Link href="/admin/coaches">
                            <ChevronLeft className="h-4 w-4" />
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                            コーチ・オンボーディング進捗管理
                        </h1>
                        <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
                            各コーチの6ステップ進捗・滞留日数の確認と、④LINE管理者招待URL・⑤Google Chatスペースリンクの登録を行います。
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <CoachOnboardingGuideDialog />
                    <Button
                        variant="outline"
                        asChild
                        className="gap-1.5 border-blue-200 text-blue-700 bg-blue-50/50 hover:bg-blue-100 font-semibold shadow-xs"
                    >
                        <Link href="/coach/onboarding?demo=true" target="_blank">
                            <Sparkles className="h-4 w-4 text-blue-600" />
                            オンボーディング体験デモ
                        </Link>
                    </Button>
                </div>
            </div>

            {!res.success ? (
                <div className="p-6 rounded-xl border border-red-200 bg-red-50 text-red-700 flex items-center gap-2 text-sm">
                    <AlertCircle className="h-5 w-5 shrink-0" />
                    <span>{res.error || 'データの取得に失敗しました。'}</span>
                </div>
            ) : (
                <CoachOnboardingAdminTable rows={res.rows || []} />
            )}
        </div>
    )
}
