import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { PRICING_DATA, SITE_CONFIG } from '@/lib/site/site-data';
import { LineIcon } from '@/components/site/SiteMotion';

export interface ArticleTrialCtaBlockProps {
    /** 設置位置バリアント: 本文中(mid) / 本文末尾(end) */
    variant: 'mid' | 'end';
    /** 体験申込フォームへのリンクURL */
    trialHref: string;
    /** GA4 cta_click の cta_position に送る体験ボタン設置場所ID */
    trialCtaPos: string;
    /** 任意：LINE相談URL（本文末尾でのみ副次表示する場合） */
    lineHref?: string;
    /** 任意：GA4 cta_click の cta_position に送るLINEボタン設置場所ID */
    lineCtaPos?: string;
    /** 任意：体験料金（未指定時は通常の PRICING_DATA.trial.price を使用） */
    trialPrice?: number;
    /** 任意：体験時間ラベル（未指定時は SITE_CONFIG.trialDurationMinutes 分） */
    durationMinutes?: number;
    /** 任意：本文末尾に追加する補助コンテンツ（エリアリンク等） */
    footerSlot?: React.ReactNode;
}

/**
 * 記事本文中・記事本文末尾に設置する体験レッスン誘導ブロック。
 * 料金・条件は SITE_CONFIG / PRICING_DATA の公式値のみを使用し、創作を行わない。
 */
export function ArticleTrialCtaBlock({
    variant,
    trialHref,
    trialCtaPos,
    lineHref,
    lineCtaPos,
    trialPrice = PRICING_DATA.trial.price,
    durationMinutes = SITE_CONFIG.trialDurationMinutes,
    footerSlot,
}: ArticleTrialCtaBlockProps) {
    const formattedPrice = `¥${trialPrice.toLocaleString()}`;
    const isMid = variant === 'mid';

    const conditionBadges = [
        `体験 ${formattedPrice}・${durationMinutes}分`,
        '入会金0円',
        '日程未定でもOK',
    ];

    if (isMid) {
        return (
            <aside
                aria-label="体験レッスンのご案内（記事途中）"
                className="not-prose my-7 sm:my-9 rounded-2xl border border-[#CBE6F0] bg-[#F4FAFC] p-4 sm:p-6 space-y-3.5"
            >
                <div className="space-y-1.5">
                    <p className="text-[11px] font-bold tracking-widest uppercase text-[#0E4D64]">
                        Trial Lesson
                    </p>
                    <h2 className="text-base sm:text-lg font-bold text-[#2D3748] leading-[1.45]">
                        自己流でつまずく前に、
                        <br className="sm:hidden" />
                        1対1の体験で原因をチェック
                    </h2>
                    <p className="text-xs sm:text-sm text-[#475569] leading-[1.75]">
                        お近くの公営プール等へ専任コーチが出張します。日程がまだ決まっていなくても、ご希望エリアだけでお申し込みいただけます。
                    </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                    {conditionBadges.map((badge) => (
                        <span
                            key={badge}
                            className="sp-num inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#D6EAF2] text-[11px] sm:text-xs font-bold text-[#0E4D64] whitespace-nowrap"
                        >
                            <Check className="w-3 h-3 shrink-0 text-[#0E4D64]" aria-hidden="true" />
                            <span>{badge}</span>
                        </span>
                    ))}
                </div>

                <div className="pt-0.5">
                    <Link
                        href={trialHref}
                        data-cta-pos={trialCtaPos}
                        className="group w-full sm:w-auto min-h-[48px] px-5 sm:px-7 py-3 rounded-full bg-[#0E4D64] hover:bg-[#0B394F] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                    >
                        <span className="sp-num">体験レッスンを申し込む（{formattedPrice}）</span>
                        <ArrowRight
                            className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                            aria-hidden="true"
                        />
                    </Link>
                </div>
            </aside>
        );
    }

    return (
        <section
            aria-label="体験レッスンのご案内（記事末尾）"
            className="rounded-2xl border border-[#CBE6F0] bg-[#F4FAFC]/95 p-5 sm:p-7 space-y-4"
        >
            <div className="space-y-2">
                <p className="text-[11px] font-bold tracking-widest uppercase text-[#0E4D64]">
                    Trial Lesson
                </p>
                <h2 className="text-lg sm:text-xl font-bold text-[#2D3748] leading-[1.45]">
                    お近くのプールで始める
                    <br className="sm:hidden" />
                    1対1の体験レッスン
                </h2>
                <p className="text-xs sm:text-sm text-[#475569] leading-[1.8]">
                    東京・神奈川・千葉・埼玉・大阪の公営・共用プールに出張対応しています。現在の泳ぎの課題をプロコーチが丁寧に診断します。日程が未定でもそのままお申し込みいただけます。
                </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
                {conditionBadges.map((badge) => (
                    <span
                        key={badge}
                        className="sp-num inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white border border-[#D6EAF2] text-xs font-bold text-[#0E4D64] whitespace-nowrap"
                    >
                        <Check className="w-3.5 h-3.5 shrink-0 text-[#0E4D64]" aria-hidden="true" />
                        <span>{badge}</span>
                    </span>
                ))}
            </div>

            <div className="grid grid-cols-1 sm:flex sm:flex-row items-stretch sm:items-center gap-2.5 pt-1 w-full sm:w-auto">
                <Link
                    href={trialHref}
                    data-cta-pos={trialCtaPos}
                    className="group w-full sm:w-auto min-h-[48px] px-5 sm:px-7 py-3.5 rounded-full bg-[#0E4D64] hover:bg-[#0B394F] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors duration-200 whitespace-nowrap"
                >
                    <span className="sp-num">体験レッスンを申し込む（{formattedPrice}）</span>
                    <ArrowRight
                        className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                        aria-hidden="true"
                    />
                </Link>
                {lineHref && (
                    <a
                        href={lineHref}
                        data-cta-pos={lineCtaPos}
                        target="_blank"
                        rel="nofollow noopener noreferrer"
                        className="group w-full sm:w-auto min-h-[48px] px-5 sm:px-6 py-3.5 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors duration-200 whitespace-nowrap"
                    >
                        <LineIcon className="w-4 h-4 shrink-0" />
                        <span>LINEで無料相談する</span>
                        <ArrowRight
                            className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                            aria-hidden="true"
                        />
                    </a>
                )}
            </div>

            <p className="sp-num text-[11px] sm:text-xs text-[#64748B] leading-relaxed">
                {SITE_CONFIG.bookingReceptionLabel} ／ 強引な勧誘なし
            </p>

            {footerSlot && (
                <div className="pt-3 border-t border-[#D6EAF2] space-y-3">
                    {footerSlot}
                </div>
            )}
        </section>
    );
}
