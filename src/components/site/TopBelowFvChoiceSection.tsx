import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { PRICING_DATA, SITE_CONFIG } from '@/lib/site/site-data';
import { LineIcon } from '@/components/site/SiteMotion';

export interface TopBelowFvChoiceSectionProps {
    /** 体験申込フォームへのリンクURL */
    trialHref: string;
    /** 公式LINE相談へのリンクURL */
    lineHref: string;
    /** GA4 cta_click の設置場所ID（体験申込側） */
    trialCtaPos?: string;
    /** GA4 cta_click の設置場所ID（LINE相談側） */
    lineCtaPos?: string;
}

/**
 * トップページのファーストビュー直下に設置する「体験申込」と「LINE相談」の2択ブロック。
 * 初めて訪れたユーザーが迷わず次のアクションを選べるように、条件と役割を明確に分けて提示する。
 */
export function TopBelowFvChoiceSection({
    trialHref,
    lineHref,
    trialCtaPos = 'top_below_fv_trial',
    lineCtaPos = 'top_below_fv_line',
}: TopBelowFvChoiceSectionProps) {
    const formattedPrice = `¥${PRICING_DATA.trial.price.toLocaleString()}`;

    return (
        <section
            aria-label="体験申込・LINE相談のご案内"
            className="relative z-10 py-8 sm:py-12 bg-white/75 backdrop-blur-[2px] border-b border-[#CBE6F0]/80"
        >
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4 sm:space-y-5">
                <div className="text-center space-y-1">
                    <p className="text-[11px] font-bold tracking-widest uppercase text-[#0E4D64]">
                        Start Here
                    </p>
                    <h2 className="text-lg sm:text-xl font-bold text-[#2D3748] leading-[1.45]">
                        ご希望に合わせて、
                        <br className="sm:hidden" />
                        2つの窓口からお選びください
                    </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                    {/* 選択肢1: 体験申込（Webフォーム） */}
                    <div className="bg-white/95 rounded-2xl border border-[#0E4D64]/35 hover:border-[#0E4D64] p-5 sm:p-6 flex flex-col justify-between gap-4 transition-colors duration-200">
                        <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="px-3 py-1 rounded-full bg-[#0E4D64] text-white text-[11px] font-bold whitespace-nowrap">
                                    まずは体験してみたい方
                                </span>
                                <span className="sp-num text-xs font-bold text-[#0E4D64] whitespace-nowrap">
                                    初回 {formattedPrice}・{SITE_CONFIG.trialDurationMinutes}分
                                </span>
                            </div>

                            <div className="space-y-1.5">
                                <h3 className="text-base sm:text-lg font-bold text-[#2D3748] leading-snug">
                                    Webフォームから体験申込
                                </h3>
                                <p className="text-xs sm:text-sm text-[#475569] leading-[1.75]">
                                    ご希望エリアと目的を選ぶだけで24時間受付。日程が決まっていなくてもお申し込みいただけます。
                                </p>
                            </div>

                            <ul className="flex flex-wrap gap-1.5">
                                {[`体験 ${formattedPrice}・${SITE_CONFIG.trialDurationMinutes}分`, '入会金0円', '日程未定でもOK'].map(
                                    (item) => (
                                        <li
                                            key={item}
                                            className="sp-num inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F3F9FB] border border-[#D6EAF2] text-[11px] font-bold text-[#0E4D64] whitespace-nowrap"
                                        >
                                            <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                                            <span>{item}</span>
                                        </li>
                                    )
                                )}
                            </ul>
                        </div>

                        <Link
                            href={trialHref}
                            data-cta-pos={trialCtaPos}
                            className="group w-full min-h-[48px] px-5 py-3.5 rounded-full bg-[#0E4D64] hover:bg-[#0B394F] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                        >
                            <span>体験レッスンを申し込む</span>
                            <ArrowRight
                                className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </Link>
                    </div>

                    {/* 選択肢2: LINE相談 */}
                    <div className="bg-white/95 rounded-2xl border border-[#D6EAF2] hover:border-[#05A847] p-5 sm:p-6 flex flex-col justify-between gap-4 transition-colors duration-200">
                        <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="px-3 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-[11px] font-bold whitespace-nowrap">
                                    申込前に質問したい方
                                </span>
                                <span className="text-xs font-bold text-[#05A847] whitespace-nowrap">
                                    相談無料
                                </span>
                            </div>

                            <div className="space-y-1.5">
                                <h3 className="text-base sm:text-lg font-bold text-[#2D3748] leading-snug">
                                    LINEで無料相談する
                                </h3>
                                <p className="text-xs sm:text-sm text-[#475569] leading-[1.75]">
                                    対応プールの確認や女性コーチのご希望、お子様の年齢・レベル相談など、トークでお気軽にどうぞ。
                                </p>
                            </div>

                            <ul className="flex flex-wrap gap-1.5">
                                {['プール選びの相談OK', '空き状況の確認OK', '強引な勧誘なし'].map(
                                    (item) => (
                                        <li
                                            key={item}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F3F9FB] border border-[#D6EAF2] text-[11px] font-bold text-[#475569] whitespace-nowrap"
                                        >
                                            <Check className="w-3 h-3 shrink-0 text-[#05A847]" aria-hidden="true" />
                                            <span>{item}</span>
                                        </li>
                                    )
                                )}
                            </ul>
                        </div>

                        <a
                            href={lineHref}
                            data-cta-pos={lineCtaPos}
                            target="_blank"
                            rel="nofollow noopener noreferrer"
                            className="group w-full min-h-[48px] px-5 py-3.5 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                        >
                            <LineIcon className="w-4 h-4 shrink-0" />
                            <span>LINEで無料相談する</span>
                            <ArrowRight
                                className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </a>
                    </div>
                </div>
            </div>
        </section>
    );
}
