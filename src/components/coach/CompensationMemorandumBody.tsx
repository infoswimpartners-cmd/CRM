'use client'

import { COMPENSATION_MEMORANDUM } from '@/lib/constants/agreements'
import { buildCoachContractRewardTerms } from '@/lib/coach-contract-reward'

export interface CompensationMemorandumBodyProps {
    /** 覚書に反映する個別固定報酬率（profiles.override_coach_rank または契約同意時点の率。未設定/auto は null） */
    overrideCoachRank?: number | null
    /** 対象コーチ氏名（任意） */
    coachName?: string | null
    /** 個別報酬条件ボックスの見出し補足（例: あなたの適用条件 / 契約同意時の条件） */
    termsHeadingLabel?: string
    /** 旧形式同意ログ等、補足注意書きがある場合に表示 */
    termsFootnote?: string | null
    /** オンボーディング画面用のコンパクト文字サイズにするか */
    compact?: boolean
}

/**
 * 報酬に関する覚書（2026年6月改定）の本文コンポーネント。
 * オンボーディングSTEP 2と契約確認モーダル（控え）で共通利用し、
 * コーチ個別に設定された報酬率・体験レッスン報酬・交通費込みである旨を明記する。
 */
export function CompensationMemorandumBody({
    overrideCoachRank,
    coachName,
    termsHeadingLabel = '甲乙合意内容',
    termsFootnote,
    compact = false,
}: CompensationMemorandumBodyProps) {
    const terms = buildCoachContractRewardTerms(overrideCoachRank)
    const tableTextClass = compact ? 'text-[11px]' : 'text-xs'
    const cellPaddingClass = compact ? 'p-1.5' : 'p-2'

    return (
        <div className="space-y-3.5">
            <h3
                className={`font-bold text-center text-slate-900 border-b pb-2 ${
                    compact ? 'text-sm' : 'text-base'
                }`}
            >
                {COMPENSATION_MEMORANDUM.title}
            </h3>

            <p className="text-slate-600 leading-relaxed">{COMPENSATION_MEMORANDUM.preamble}</p>

            {/* 個別報酬条件サマリー（保存済みの率のみを表示し、未設定/auto時は勝手に数値を入れない） */}
            <div
                className={`rounded-xl border p-3 sm:p-3.5 space-y-2.5 ${
                    terms.mode === 'fixed'
                        ? 'border-blue-200 bg-blue-50/70'
                        : 'border-slate-200 bg-slate-50/90'
                }`}
                data-testid="memorandum-individual-terms"
            >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 border-b border-slate-200/80 pb-2">
                    <h4 className="font-bold text-slate-900 text-xs sm:text-sm">
                        個別報酬条件（{termsHeadingLabel}）
                    </h4>
                    {coachName && (
                        <span className="text-[11px] font-semibold text-slate-600 bg-white/90 border border-slate-200 px-2 py-0.5 rounded-full w-fit">
                            受託者（乙）: {coachName}
                        </span>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {/* 適用報酬率 */}
                    <div className="rounded-lg bg-white border border-slate-200/80 p-2.5 space-y-0.5 min-w-0">
                        <div className="text-[11px] font-medium text-slate-500">適用報酬率</div>
                        {terms.mode === 'fixed' && terms.ratePercent !== null ? (
                            <>
                                <div
                                    className="text-base sm:text-lg font-extrabold text-blue-700 leading-tight"
                                    data-testid="memorandum-reward-rate"
                                >
                                    {terms.ratePercent}%
                                </div>
                                <div className="text-[11px] text-slate-600 leading-snug">
                                    {terms.isSpecialTrial
                                        ? '個別合意（特例固定）'
                                        : '個別合意（固定報酬率）'}
                                </div>
                            </>
                        ) : (
                            <>
                                <div
                                    className="text-xs sm:text-sm font-bold text-slate-800 leading-snug"
                                    data-testid="memorandum-reward-rate"
                                >
                                    個別固定率 未設定
                                </div>
                                <div className="text-[11px] text-slate-600 leading-snug">
                                    自動判定（下記第2条のスライド制を適用）
                                </div>
                            </>
                        )}
                    </div>

                    {/* 体験レッスン報酬 */}
                    <div className="rounded-lg bg-white border border-slate-200/80 p-2.5 space-y-0.5 min-w-0">
                        <div className="text-[11px] font-medium text-slate-500">体験レッスン報酬</div>
                        <div
                            className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight"
                            data-testid="memorandum-trial-reward"
                        >
                            {terms.trialRewardAmountLabel}
                        </div>
                        <div className="text-[11px] text-slate-600 leading-snug">
                            {terms.trialRewardNote}
                        </div>
                    </div>

                    {/* 交通費・諸費用 */}
                    <div className="rounded-lg bg-white border border-slate-200/80 p-2.5 space-y-0.5 min-w-0">
                        <div className="text-[11px] font-medium text-slate-500">交通費・諸費用</div>
                        <div
                            className="text-sm sm:text-base font-extrabold text-emerald-700 leading-tight"
                            data-testid="memorandum-transportation"
                        >
                            {terms.transportationSummary}
                        </div>
                        <div className="text-[11px] text-slate-600 leading-snug">
                            原則として交通費・施設利用費込み
                        </div>
                    </div>
                </div>

                <div className="text-[11px] text-slate-700 leading-relaxed space-y-1 pt-0.5">
                    {terms.mode === 'fixed' && terms.ratePercent !== null ? (
                        <p>
                            ※ 本覚書第2条のスライド制にかかわらず、甲乙の個別合意に基づき乙の通常レッスン適用報酬率は{' '}
                            <strong className="text-blue-700">{terms.ratePercent}%</strong>{' '}
                            とします。
                        </p>
                    ) : (
                        <p>
                            ※ 個別の固定報酬率は設定されていません。下記第2条のスライド制（直近3ヶ月の1ヶ月あたり平均完遂レッスン数に応じた自動判定）が適用されます。
                        </p>
                    )}
                    <p>※ {terms.transportationDetail}</p>
                    {termsFootnote && (
                        <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-1">
                            {termsFootnote}
                        </p>
                    )}
                </div>
            </div>

            {/* 第1条 */}
            <div className="space-y-1">
                <h4 className="font-bold text-slate-900">{COMPENSATION_MEMORANDUM.articles[0].title}</h4>
                <div className="space-y-0.5 pl-2 text-slate-700">
                    {(COMPENSATION_MEMORANDUM.articles[0].content as string[]).map((c, i) => (
                        <p key={i}>{c}</p>
                    ))}
                </div>
            </div>

            {/* 第2条 */}
            <div className="space-y-2">
                <h4 className="font-bold text-slate-900">{COMPENSATION_MEMORANDUM.articles[1].title}</h4>
                <p className="pl-2 text-slate-700">{COMPENSATION_MEMORANDUM.articles[1].content as string}</p>
                <div className="overflow-x-auto">
                    <table className={`w-full border-collapse border border-slate-200 ${tableTextClass}`}>
                        <thead>
                            <tr className="bg-slate-100">
                                <th className={`border ${cellPaddingClass} text-left`}>平均件数</th>
                                <th className={`border ${cellPaddingClass} text-left`}>報酬率</th>
                                <th className={`border ${cellPaddingClass} text-left`}>ランク</th>
                            </tr>
                        </thead>
                        <tbody>
                            {COMPENSATION_MEMORANDUM.slideTiers.map((tier, i) => {
                                const isMatchedTier =
                                    terms.mode === 'fixed' &&
                                    terms.ratePercent !== null &&
                                    tier.rewardRate === `${terms.ratePercent}％`
                                return (
                                    <tr
                                        key={i}
                                        className={isMatchedTier ? 'bg-blue-50/80 font-semibold' : 'hover:bg-slate-50'}
                                    >
                                        <td className={`border ${cellPaddingClass}`}>{tier.monthlyAverage}</td>
                                        <td className={`border ${cellPaddingClass} font-bold text-blue-600`}>
                                            <span>{tier.rewardRate}</span>
                                            {isMatchedTier && (
                                                <span className="ml-1.5 inline-block text-[10px] font-bold bg-blue-600 text-white px-1.5 py-0.5 rounded">
                                                    個別適用
                                                </span>
                                            )}
                                        </td>
                                        <td className={`border ${cellPaddingClass}`}>{tier.rank}</td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* 第3条 */}
            <div className="space-y-2">
                <h4 className="font-bold text-slate-900">{COMPENSATION_MEMORANDUM.article3.title}</h4>
                <p className="pl-2 text-slate-700">{COMPENSATION_MEMORANDUM.article3.description}</p>
                {terms.mode === 'fixed' && terms.ratePercent !== null && (
                    <p className="pl-2 text-[11px] font-medium text-blue-800">
                        ※ 通常レッスン報酬は計算単価に個別適用報酬率（{terms.ratePercent}%）を乗じて算定します（下表の報酬額は50%基準時の参考表記です）。初回体験レッスンは{terms.trialRewardAmountLabel}です。
                    </p>
                )}
                <div className="overflow-x-auto">
                    <table className={`w-full border-collapse border border-slate-200 ${tableTextClass}`}>
                        <thead>
                            <tr className="bg-slate-100">
                                <th className={`border ${cellPaddingClass} text-left`}>プラン名</th>
                                <th className={`border ${cellPaddingClass} text-left`}>人数</th>
                                <th className={`border ${cellPaddingClass} text-left`}>計算単価</th>
                                <th className={`border ${cellPaddingClass} text-left`}>報酬額（50%基準時）</th>
                            </tr>
                        </thead>
                        <tbody>
                            {COMPENSATION_MEMORANDUM.article3.table.map((row, i) => (
                                <tr key={i} className="hover:bg-slate-50">
                                    <td className={`border ${cellPaddingClass} font-medium`}>{row.planName}</td>
                                    <td className={`border ${cellPaddingClass}`}>{row.attendees}</td>
                                    <td className={`border ${cellPaddingClass}`}>{row.basePrice}</td>
                                    <td className={`border ${cellPaddingClass} font-bold`}>
                                        {row.coachReward50}
                                        {row.note && (
                                            <span className="ml-1 text-[10px] text-amber-700 font-normal">
                                                {row.note}
                                            </span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* 第4条 */}
            <div className="space-y-1">
                <h4 className="font-bold text-slate-900">{COMPENSATION_MEMORANDUM.article4.title}</h4>
                <div className="space-y-1 pl-2 text-slate-700">
                    <p>
                        報酬には、原則として乙が本業務を遂行するために必要となる交通費および施設利用費を含むものとする（原契約第5条第3項）。
                    </p>
                    <p>{COMPENSATION_MEMORANDUM.article4.content}</p>
                </div>
            </div>
        </div>
    )
}
