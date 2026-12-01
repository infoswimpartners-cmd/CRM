export default function DashboardLoading() {
    return (
        <div className="space-y-6 min-w-0 animate-pulse" role="status" aria-label="画面を読み込み中">
            <span className="sr-only">画面を読み込み中です...</span>

            {/* ページヘッダースケルトン */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-2 min-w-0">
                    <div className="h-7 w-44 sm:w-56 bg-slate-200/80 rounded-lg" />
                    <div className="h-4 w-32 sm:w-48 bg-slate-200/50 rounded-md" />
                </div>
                <div className="h-10 w-full sm:w-36 bg-slate-200/70 rounded-xl shrink-0" />
            </div>

            {/* KPI カードスケルトン（SchoolHub カード構成） */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5">
                {[...Array(3)].map((_, i) => (
                    <div
                        key={i}
                        className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs space-y-3.5"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <div className="h-3.5 w-24 bg-slate-200/70 rounded-md" />
                            <div className="h-9 w-9 bg-sky-50 border border-sky-100 rounded-xl shrink-0" />
                        </div>
                        <div className="h-8 w-28 bg-slate-200/80 rounded-lg" />
                        <div className="h-3 w-36 bg-slate-100 rounded-md" />
                    </div>
                ))}
            </div>

            {/* メイン2カラムコンテンツスケルトン */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 md:gap-6">
                <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                        <div className="h-5 w-36 bg-slate-200/80 rounded-md" />
                        <div className="h-7 w-20 bg-slate-100 rounded-lg shrink-0" />
                    </div>
                    <div className="p-5 space-y-4">
                        {[...Array(4)].map((_, i) => (
                            <div key={i} className="flex items-center gap-3.5">
                                <div className="h-10 w-10 rounded-xl bg-slate-100 shrink-0" />
                                <div className="flex-1 min-w-0 space-y-2">
                                    <div className="h-4 w-3/5 bg-slate-200/70 rounded-md" />
                                    <div className="h-3 w-2/5 bg-slate-100 rounded-md" />
                                </div>
                                <div className="h-6 w-16 bg-slate-100 rounded-full shrink-0" />
                            </div>
                        ))}
                    </div>
                </div>

                <div className="lg:col-span-1 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                        <div className="h-5 w-28 bg-slate-200/80 rounded-md" />
                        <div className="h-5 w-12 bg-sky-50 rounded-full shrink-0" />
                    </div>
                    <div className="p-5 space-y-4">
                        {[...Array(3)].map((_, i) => (
                            <div key={i} className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-100 space-y-2">
                                <div className="h-3.5 w-2/3 bg-slate-200/70 rounded-md" />
                                <div className="h-3 w-1/2 bg-slate-200/50 rounded-md" />
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    )
}
