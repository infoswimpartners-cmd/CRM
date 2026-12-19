import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { SITE_CONFIG, buildLineCtaHref } from '@/lib/site/site-data';
import { LineIcon } from '@/components/site/SiteMotion';

interface CtaSectionProps {
    pagePath?: string;
    trialHref?: string;
    ctaPosPrefix?: string;
    title?: string;
    description?: string;
}

export function CtaSection({
    pagePath = '/',
    trialHref = '/trial',
    ctaPosPrefix = 'bottom',
    title,
    description = 'ご希望のエリアと日時をLINEまたはWebフォームで送るだけ。水が苦手な方も、お子様のペースに合わせて進めたい方も安心してご相談いただけます。',
}: CtaSectionProps) {
    const lineApplyHref = buildLineCtaHref({
        type: 'apply',
        pos: `${ctaPosPrefix}_line`,
        page: pagePath,
    });
    const lineInquiryHref = buildLineCtaHref({
        type: 'inquiry',
        pos: `${ctaPosPrefix}_inquiry_line`,
        page: pagePath,
    });

    return (
        <section className="relative overflow-hidden py-14 sm:py-24 lg:py-28 bg-[#D5ECF5]/35 backdrop-blur-[1px] border-t border-[#B5DCEA]/70">
            <div className="relative z-10 max-w-3xl mx-auto px-4 sm:px-6 text-center space-y-5 sm:space-y-6">
                <p className="sp-num text-xs font-bold tracking-wider text-[#0E4D64]">
                    初回限定 {SITE_CONFIG.trialOfferSummary}
                </p>

                <h2 className="text-[20px] sm:text-3xl font-bold text-[#2D3748] leading-[1.45]">
                    {title ?? (
                        <>
                            まずは60分の体験レッスンから、
                            <br />
                            気軽に始めてみませんか？
                        </>
                    )}
                </h2>

                <p className="text-sm sm:text-base text-[#475569] leading-[1.85] max-w-2xl mx-auto">
                    {description}
                </p>

                <div className="pt-2 space-y-3">
                    <div className="grid grid-cols-1 sm:flex sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full sm:w-auto">
                        <a
                            href={lineApplyHref}
                            data-cta-pos={`${ctaPosPrefix}_line`}
                            target="_blank"
                            rel="nofollow noopener noreferrer"
                            className="group w-full sm:w-auto px-6 sm:px-8 py-4 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                        >
                            <LineIcon className="w-4 h-4" />
                            <span>LINEで体験予約・相談</span>
                            <ArrowRight
                                className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </a>
                        <Link
                            href={trialHref}
                            data-cta-pos={`${ctaPosPrefix}_trial`}
                            className="group w-full sm:w-auto px-6 sm:px-8 py-4 rounded-full border border-[#0E4D64] bg-white hover:bg-[#0E4D64] text-[#0E4D64] hover:text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                        >
                            <span>Webフォームから体験申込</span>
                            <ArrowRight
                                className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </Link>
                    </div>

                    <p className="sp-num text-xs text-[#475569] leading-relaxed">
                        {SITE_CONFIG.bookingReceptionLabel} ／ 入会金・年会費0円 ／ 強引な勧誘なし
                    </p>
                </div>

                <p className="text-xs text-[#475569] pt-1">
                    空き状況やプール選びのご相談だけでも{' '}
                    <a
                        href={lineInquiryHref}
                        data-cta-pos={`${ctaPosPrefix}_inquiry_line`}
                        target="_blank"
                        rel="nofollow noopener noreferrer"
                        className="text-[#0E4D64] font-bold underline underline-offset-4 hover:text-[#2D3748]"
                    >
                        公式LINEの無料相談
                    </a>{' '}
                    からお気軽にどうぞ。
                </p>
            </div>
        </section>
    );
}
