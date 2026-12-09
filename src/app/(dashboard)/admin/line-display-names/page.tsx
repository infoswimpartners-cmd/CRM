import Link from 'next/link'
import { AlertCircle, ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getCachedProfile } from '@/lib/auth-cache'
import { getLineDisplayNameTasksAction } from '@/actions/line-display-name'
import { LineDisplayNameTasksClient } from '@/components/admin/LineDisplayNameTasksClient'
import { OFFICIAL_LINE_BOT_BASIC_ID } from '@/lib/line-display-name'

export const dynamic = 'force-dynamic'

export default async function AdminLineDisplayNamesPage() {
    const { profile } = await getCachedProfile()

    if (!profile || (profile.role !== 'admin' && profile.role !== 'owner')) {
        return (
            <div className="p-6 rounded-xl border border-red-200 bg-red-50 text-red-700 flex items-center gap-2 text-sm">
                <AlertCircle className="h-5 w-5 shrink-0" />
                <span>この画面を表示するには管理者権限が必要です。</span>
            </div>
        )
    }

    const res = await getLineDisplayNameTasksAction({ status: 'pending' })

    return (
        <div className="space-y-6 max-w-7xl mx-auto pb-12">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <Button variant="ghost" size="icon" asChild>
                        <Link href="/admin/line-monitoring">
                            <ChevronLeft className="h-4 w-4" />
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                            公式LINE表示名 変更リスト
                        </h1>
                        <p className="text-slate-500 text-xs sm:text-sm mt-0.5">
                            本部公式LINE（{OFFICIAL_LINE_BOT_BASIC_ID}）の友だち表示名を「氏名：担当コーチ苗字」に統一するための変更タスク一覧です（完了分は既定で非表示）。
                        </p>
                    </div>
                </div>
            </div>

            <LineDisplayNameTasksClient
                initialTasks={res.tasks}
                initialCounts={res.counts}
                initialError={res.error}
                migrationRequired={res.migrationRequired}
            />
        </div>
    )
}
