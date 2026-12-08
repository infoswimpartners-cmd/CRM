export default function DashboardLoading() {
    return (
        <div
            className="space-y-3 sm:space-y-4 md:space-y-6 min-w-0 animate-pulse"
            role="status"
            aria-label="画面を読み込み中"
        >
            <span className="sr-only">画面を読み込み中です...</span>

            {/* スリムバナースケルトン */}
            <div className="h-11 sm:h-12 w-full rounded-2xl bg-amber-100/70 border border-amber-200/60" />

            {/* KPI カードスケルトン（モバイル: 報酬全幅＋2列KPI / PC: 3列） */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 md:gap-4">
                <div className="col-span-2 md:col-span-1 h-[62px] md:h-[136px] rounded-2xl bg-sky-100/80 border border-sky-200/60 p-3.5 flex items-center justify-between md:flex-col md:items-start">
                    <div className="h-3.5 w-24 rounded-md bg-sky-200/80" />
                    <div className="h-6 md:h-8 w-28 rounded-lg bg-sky-200/90" />
                </div>
                <div className="h-[88px] md:h-[136px] rounded-2xl bg-white border border-slate-200/80 p-3.5 flex flex-col justify-between">
                    <div className="h-3.5 w-20 rounded-md bg-slate-200/70" />
                    <div className="h-7 w-16 rounded-lg bg-slate-200/80" />
                </div>
                <div className="h-[88px] md:h-[136px] rounded-2xl bg-white border border-slate-200/80 p-3.5 flex flex-col justify-between">
                    <div className="h-3.5 w-20 rounded-md bg-slate-200/70" />
                    <div className="h-7 w-16 rounded-lg bg-slate-200/80" />
                </div>
            </div>

            {/* モバイル Sticky タブバースケルトン（4タブ比率） */}
            <div className="lg:hidden -mx-4 px-4 py-2 border-b border-slate-200/70 bg-slate-50/80">
                <div className="grid grid-cols-4 gap-1 bg-slate-200/70 p-1 rounded-xl">
                    {[0, 1, 2, 3].map((idx) => (
                        <div
                            key={idx}
                            className={`h-11 rounded-lg ${idx === 0 ? 'bg-white shadow-2xs' : 'bg-transparent'}`}
                        />
                    ))}
                </div>
            </div>

            {/* メイン2カラム（PC: 左7列 + 右5列 / モバイル: 今日タブ比率） */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
                {/* 左カラム（7 cols） */}
                <div className="lg:col-span-7 space-y-4 lg:space-y-6 min-w-0">
                    {/* 本日の予定スケルトン */}
                    <div className="bg-white rounded-2xl md:rounded-3xl border border-slate-200/80 p-4 sm:p-5 space-y-3">
                        <div className="flex items-center justify-between gap-3">
                            <div className="h-5 w-36 rounded-lg bg-slate-200/80" />
                            <div className="h-6 w-20 rounded-full bg-sky-100/80" />
                        </div>
                        <div className="space-y-2.5">
                            <div className="h-16 w-full rounded-xl bg-slate-100/80" />
                            <div className="h-16 w-full rounded-xl bg-slate-100/60" />
                        </div>
                    </div>

                    {/* 予定・メモスケルトン（PC時のみ同時表示） */}
                    <div className="hidden lg:block bg-white rounded-3xl border border-slate-200/80 p-5 space-y-3">
                        <div className="h-10 w-64 rounded-xl bg-slate-100" />
                        <div className="space-y-2.5">
                            <div className="h-14 w-full rounded-2xl bg-slate-100/80" />
                            <div className="h-14 w-full rounded-2xl bg-slate-100/60" />
                            <div className="h-14 w-full rounded-2xl bg-slate-100/50" />
                        </div>
                    </div>
                </div>

                {/* 右カラム（5 cols、PC時のみ同時表示） */}
                <div className="hidden lg:block lg:col-span-5 space-y-6 min-w-0">
                    <div className="bg-white rounded-3xl border border-slate-200/80 p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <div className="h-5 w-36 rounded-lg bg-slate-200/80" />
                            <div className="h-5 w-14 rounded-full bg-sky-100/80" />
                        </div>
                        <div className="space-y-2.5">
                            <div className="h-14 w-full rounded-xl bg-slate-100/80" />
                            <div className="h-14 w-full rounded-xl bg-slate-100/60" />
                        </div>
                    </div>
                    <div className="bg-white rounded-3xl border border-slate-200/80 p-5 space-y-3">
                        <div className="h-5 w-32 rounded-lg bg-slate-200/80" />
                        <div className="space-y-2">
                            <div className="h-12 w-full rounded-xl bg-slate-100/80" />
                            <div className="h-12 w-full rounded-xl bg-slate-100/60" />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
