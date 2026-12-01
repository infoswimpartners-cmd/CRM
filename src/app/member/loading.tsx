/**
 * 会員ポータル用の軽量スケルトンローディングUI
 * 外部ライブラリを使用せず、画面遷移時の体感速度とレイアウト安定性を高める
 */
export default function MemberLoading() {
    return (
        <div className="space-y-7 md:space-y-10 pb-6 animate-pulse min-w-0" aria-busy="true" aria-label="読み込み中">
            {/* 挨拶・ページヘッダースケルトン */}
            <div className="space-y-2.5 px-1 sm:px-2 pt-1 sm:pt-3">
                <div className="h-6 w-36 rounded-full bg-sky-100/80" />
                <div className="h-8 sm:h-10 w-48 sm:w-56 rounded-xl bg-slate-200/80" />
            </div>

            {/* メインカード（次回レッスン等）スケルトン */}
            <div className="space-y-4 md:space-y-6">
                <div className="flex items-center gap-3.5 sm:gap-5 px-1 sm:px-2">
                    <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-sky-100/70 shrink-0" />
                    <div className="space-y-2 min-w-0">
                        <div className="h-5 sm:h-6 w-36 sm:w-44 rounded-lg bg-slate-200/80" />
                        <div className="h-3 w-24 rounded bg-slate-200/60" />
                    </div>
                </div>
                <div className="bg-white/90 border border-sky-100/70 rounded-3xl md:rounded-[2.5rem] p-5 sm:p-6 md:p-8 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="h-6 w-40 sm:w-48 rounded-lg bg-slate-200/80" />
                        <div className="h-7 w-24 rounded-full bg-sky-100/80" />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div className="h-12 rounded-2xl bg-slate-100/90" />
                        <div className="h-12 rounded-2xl bg-slate-100/70" />
                    </div>
                </div>
            </div>

            {/* 2カラムグリッド（お知らせ・フィードバック等）スケルトン */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                {[0, 1].map((idx) => (
                    <div key={idx} className="space-y-3.5">
                        <div className="flex items-center gap-3 px-1 sm:px-2">
                            <div className="w-10 h-10 rounded-xl bg-sky-100/70 shrink-0" />
                            <div className="h-5 w-36 rounded-lg bg-slate-200/80" />
                        </div>
                        <div className="bg-white/90 border border-sky-100/70 rounded-3xl md:rounded-[2rem] p-5 sm:p-6 shadow-xs space-y-3">
                            <div className="h-4 w-full rounded bg-slate-100" />
                            <div className="h-4 w-5/6 rounded bg-slate-100" />
                            <div className="h-4 w-2/3 rounded bg-slate-100" />
                        </div>
                    </div>
                ))}
            </div>

            {/* リスト・履歴エリアスケルトン */}
            <div className="bg-white/90 border border-sky-100/70 rounded-3xl md:rounded-[2.5rem] p-5 sm:p-6 md:p-8 shadow-xs space-y-4">
                <div className="h-5 w-40 rounded-lg bg-slate-200/80" />
                <div className="space-y-3">
                    {[0, 1, 2].map((idx) => (
                        <div key={idx} className="h-14 w-full rounded-2xl bg-slate-100/80" />
                    ))}
                </div>
            </div>
        </div>
    )
}
