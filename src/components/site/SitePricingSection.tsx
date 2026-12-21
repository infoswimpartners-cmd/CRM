import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { SITE_CONFIG, buildLineCtaHref } from '@/lib/site/site-data';
import { LineIcon, PricingTabsSection, ScrollReveal } from '@/components/site/SiteMotion';

export interface SitePricingSectionProps {
    /** 計測用のページパス（例：'/' または '/personal_swim/meguro'） */
    pagePath: string;
    /** Web体験申込フォームURL（地域ページはエリア・最寄駅プリセット付き） */
    trialHref?: string;
    /** セクション背景クラス（交互背景の調整用） */
    sectionBgClassName?: string;
    /** セクションID（トップページのアンカーリンク用） */
    id?: string;
}

/**
 * 料金プラン共通セクション（トップページ・地域ページ統一）
 * 初回体験バナー（6,000円・60分（休憩・着替え込み）＋24時間Web受付表記）＋PricingTabsSection＋誠実な実費注釈を統一提供。
 */
export function SitePricingSection({
    pagePath,
    trialHref = '/trial',
    sectionBgClassName = 'bg-white/50 border-b border-[#E2EFF4]',
    id,
}: SitePricingSectionProps) {
    const lineApplyPricingHref = buildLineCtaHref({
        type: 'apply',
        pos: 'pricing',
        page: pagePath,
    });

    return (
        <section
            id={id}
            className={`py-14 sm:py-24 lg:py-28 ${sectionBgClassName} scroll-mt-20`}
        >
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 sm:space-y-10">
                <ScrollReveal className="text-center max-w-2xl mx-auto space-y-3">
                    <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                        Pricing
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                        始めやすく、続けやすい料金設定
                    </h2>
                    <p className="text-sm sm:text-base text-[#475569] leading-[1.85]">
                        まずは初回体験でコーチとの相性をお試しください。交通費や通常施設利用料も含めた明朗価格です。
                    </p>
                </ScrollReveal>

                {/* 初回体験バナー枠（淡い水色背景） */}
                <ScrollReveal>
                    <div className="bg-[#E6F4F9]/92 rounded-2xl border border-[#CBE6F0] p-5 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6">
                        <div className="space-y-2">
                            <span className="inline-flex items-center px-3 py-1 rounded-full bg-white border border-[#CBE6F0] text-[#0E4D64] text-xs font-bold">
                                まずはここから
                            </span>
                            <h3 className="text-lg sm:text-2xl font-bold text-[#2D3748] leading-snug">
                                初回限定 体験レッスン
                                <span className="block sm:inline sm:ml-2 text-sm sm:text-lg font-bold text-[#0E4D64] sp-num">
                                    {SITE_CONFIG.trialDurationLabel}
                                </span>
                            </h3>
                            <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                                レベルチェック・目標設定・フォーム指導すべて込み ／ コーチ交通費込み
                            </p>
                            <p className="text-[11px] sm:text-xs font-medium text-[#0E4D64]">
                                {SITE_CONFIG.bookingReceptionLabel}
                            </p>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 shrink-0">
                            <div className="md:text-right">
                                <span className="sp-num text-3xl sm:text-4xl font-bold text-[#0E4D64]">
                                    ¥{SITE_CONFIG.trialPrice.toLocaleString()}
                                </span>
                                <span className="text-xs text-[#475569] ml-1">（税込）</span>
                            </div>
                            <div className="flex flex-col gap-2 w-full sm:w-auto">
                                <a
                                    href={lineApplyPricingHref}
                                    target="_blank"
                                    rel="nofollow noopener noreferrer"
                                    className="group w-full sm:w-auto px-6 py-3.5 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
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
                                    className="text-center text-xs font-bold text-[#0E4D64] hover:text-[#2D3748] underline underline-offset-4 py-1"
                                >
                                    Webフォームから体験申込
                                </Link>
                            </div>
                        </div>
                    </div>
                </ScrollReveal>

                <PricingTabsSection />

                {/* 実費・システムに関する誠実な注釈 */}
                <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-7 space-y-3 text-xs sm:text-sm text-[#475569]">
                    <p className="font-bold text-[#2D3748]">
                        入会金・年会費・実費についての大切なご案内
                    </p>
                    <ul className="space-y-1.5 list-disc pl-5 leading-relaxed">
                        <li>
                            入会金・年会費は<strong className="text-[#2D3748]">0円</strong>です（月1回・月2回・月4回の月会費プランはシステム管理費なし。単発スポット会員のみシステム管理費として年額<span className="sp-num">3,300</span>円を別途申し受けます）。
                        </li>
                        <li>
                            受講者様ご自身のプール入場料（公営プールの場合 <span className="sp-num">300〜600</span>円程度）は施設窓口にて別途ご負担ください。
                        </li>
                        <li>
                            担当コーチの出張交通費および通常の施設利用料は原則レッスン料に含まれています（※施設利用料が<span className="sp-num">1,000</span>円を超える施設のみ超過分実費）。キャンセル・日時変更は前日正午（<span className="sp-num">12:00</span>）まで無料です。
                        </li>
                        <li>
                            体験レッスンは<strong className="text-[#2D3748] sp-num">{SITE_CONFIG.trialPrice.toLocaleString()}円・{SITE_CONFIG.trialDurationLabel}</strong>、ご予約は<strong className="text-[#2D3748]">{SITE_CONFIG.bookingReceptionLabel}</strong>にて承っております。
                        </li>
                    </ul>
                    <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-[#D6EAF2]">
                        <Link
                            href="/course-price"
                            className="group inline-flex items-center gap-1.5 text-sm font-bold text-[#0E4D64] hover:text-[#2D3748]"
                        >
                            <span>料金詳細・25m完泳保証・支払い規定を詳しく見る</span>
                            <ArrowRight
                                className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </Link>
                        <a
                            href={lineApplyPricingHref}
                            target="_blank"
                            rel="nofollow noopener noreferrer"
                            className="group w-full sm:w-auto px-6 py-3 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                        >
                            <LineIcon className="w-4 h-4" />
                            <span>LINEで体験予約・相談</span>
                            <ArrowRight
                                className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </a>
                    </div>
                </div>
            </div>
        </section>
    );
}
