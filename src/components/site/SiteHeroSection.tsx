import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';
import heroKickboardPhoto from '../../../public/images/site/hero/fv-hero-kickboard-wide.jpg';
import { SITE_CONFIG } from '@/lib/site/site-data';
import { LineIcon } from '@/components/site/SiteMotion';

export interface SiteHeroSectionProps {
    /** Block A 下部の対応エリア表示（例：東京・関東・大阪 出張マンツーマン / 目黒区 出張マンツーマン） */
    areaLabel: string;
    /** 任意：地域ページ向けの最寄駅サブバッジ */
    areaSubLabel?: string;
    /** 主役 H1 見出し（1ページに1つ） */
    heading: React.ReactNode;
    /** スクリーンリーダー・SEO補足テキスト */
    srOnlySuffix?: string;
    /** H1 直下のリード文 */
    leadCopy: React.ReactNode;
    /** 公式LINE CTA URL */
    lineHref: string;
    /** Web体験申込フォーム URL（地域ページはエリア・最寄駅パラメータ付き） */
    trialHref: string;
    /** GA4 cta_click 用のLINEボタン設置場所ID */
    lineCtaPos?: string;
    /** GA4 cta_click 用の体験申込ボタン設置場所ID */
    trialCtaPos?: string;
    /** 背景写真のalt属性 */
    photoAlt?: string;
}

/**
 * 公開サイト共通ファーストビュー（全面写真シネマティック構成＋2大体験申込CTA）
 * トップページおよび /personal_swim/[area] 全地域ページで統一デザイン・統一表記を担保する。
 */
export function SiteHeroSection({
    areaLabel,
    areaSubLabel,
    heading,
    srOnlySuffix,
    leadCopy,
    lineHref,
    trialHref,
    lineCtaPos = 'hero_line',
    trialCtaPos = 'hero_trial',
    photoAlt = 'ビート板を持ってプールで笑顔で泳ぐ子ども（スイムパートナーズの水泳個人レッスンイメージ）',
}: SiteHeroSectionProps) {
    return (
        <section className="relative min-h-[680px] h-[100svh] max-h-[940px] w-full overflow-hidden flex flex-col justify-between border-b border-[#D6EAF2] bg-[#0B394F]">
            {/* フルブリード背景写真（静的インポート＋LCP最優先プリロード） */}
            <div className="absolute inset-0 pointer-events-none select-none">
                <Image
                    src={heroKickboardPhoto}
                    alt={photoAlt}
                    fill
                    priority
                    fetchPriority="high"
                    quality={85}
                    placeholder="blur"
                    sizes="100vw"
                    className="object-cover object-[50%_40%] lg:object-[50%_44%]"
                />
                {/* 水色シネマティックベール：上下引き締め＋中央の笑顔を明るく残す放射ベール */}
                <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-b from-[#072B3E]/55 via-[#093247]/28 to-[#062231]/68"
                />
                <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_44%,rgba(8,42,58,0.08)_0%,rgba(5,28,40,0.48)_100%)]"
                />
            </div>

            {/* 中央メインコンテンツ（モバイル縦積み／PCは左右に配置し中央の笑顔を主役に） */}
            <div className="relative z-10 flex-1 flex items-center w-full max-w-6xl mx-auto px-4 sm:px-8 pt-20 sm:pt-24 lg:pt-24 pb-4">
                <div className="w-full grid grid-cols-1 lg:grid-cols-12 items-center gap-y-4 lg:gap-y-0">
                    {/* Block A：純白モノクロ版公式ロゴ＋サービス属性（PC左） */}
                    <div className="lg:col-span-4 lg:col-start-1 text-center lg:text-left space-y-1.5 sm:space-y-2 drop-shadow-[0_2px_12px_rgba(4,22,34,0.48)]">
                        <p className="text-[10px] sm:text-[11px] font-semibold tracking-[0.26em] text-white/90 uppercase">
                            PERSONAL SWIMMING LESSON
                        </p>
                        <div className="py-1 flex justify-center lg:justify-start">
                            <Image
                                src="/logo_wide_hero.png"
                                alt="Swim Partners（スイムパートナーズ）"
                                width={1024}
                                height={245}
                                priority
                                className="h-9 sm:h-11 lg:h-12 xl:h-[52px] w-auto object-contain"
                            />
                        </div>
                        <p className="pt-0.5 text-[11px] sm:text-xs font-medium tracking-[0.1em] text-white/95">
                            {areaLabel}
                        </p>
                        {areaSubLabel && (
                            <p className="text-[11px] font-medium tracking-[0.04em] text-white/85">
                                {areaSubLabel}
                            </p>
                        )}
                    </div>

                    {/* Block B：主役日本語キャッチコピー＋リード文（PC右：中央4列は子どもの笑顔用に空ける） */}
                    <div className="lg:col-span-4 lg:col-start-9 text-center lg:text-left space-y-2 sm:space-y-2.5 drop-shadow-[0_2px_14px_rgba(4,22,34,0.52)]">
                        <h1 className="text-[22px] sm:text-[30px] lg:text-[28px] xl:text-[34px] font-bold leading-[1.5] sm:leading-[1.58] tracking-[0.05em] text-white">
                            {heading}
                            {srOnlySuffix && <span className="sr-only">{srOnlySuffix}</span>}
                        </h1>
                        <p className="text-[12px] sm:text-sm text-white/95 leading-[1.75] tracking-[0.03em]">
                            {leadCopy}
                        </p>
                    </div>

                    {/* Block C：分かりやすい2大体験申込ボタン＋統一マイクロコピー */}
                    <div className="lg:col-span-12 mt-3 sm:mt-7 lg:mt-14 flex flex-col items-center text-center">
                        <div className="w-full max-w-[340px] sm:max-w-none flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-4">
                            <a
                                href={lineHref}
                                data-cta-pos={lineCtaPos}
                                target="_blank"
                                rel="nofollow noopener noreferrer"
                                className="group w-full sm:w-auto min-h-[52px] sm:min-h-[54px] px-6 sm:px-8 py-3.5 rounded-full bg-[#06C755] hover:bg-[#05B34C] active:scale-[0.99] text-white text-sm sm:text-[15px] font-bold whitespace-nowrap inline-flex items-center justify-center gap-2.5 ring-2 ring-white/45 shadow-[0_10px_28px_rgba(6,199,85,0.4)] transition-all duration-200"
                            >
                                <LineIcon className="w-4 h-4 shrink-0" />
                                <span>LINEで体験予約・相談</span>
                                <ArrowRight
                                    className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                    aria-hidden="true"
                                />
                            </a>

                            <Link
                                href={trialHref}
                                data-cta-pos={trialCtaPos}
                                className="group w-full sm:w-auto min-h-[48px] sm:min-h-[54px] px-6 sm:px-7 py-3 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/65 text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(5,24,36,0.22)] transition-all duration-200"
                            >
                                <span>Webフォームから体験申込</span>
                                <ArrowRight
                                    className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                    aria-hidden="true"
                                />
                            </Link>
                        </div>

                        <div className="sp-num mt-3 space-y-0.5 text-[11px] sm:text-xs font-medium tracking-[0.04em] text-white/95 leading-relaxed drop-shadow-[0_1px_6px_rgba(4,22,34,0.55)]">
                            <p>
                                初回{SITE_CONFIG.trialOfferSummary}／入会金0円／強引な勧誘なし
                            </p>
                            <p className="text-white/90">
                                {SITE_CONFIG.bookingReceptionLabel}
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            {/* 下部中央 SCROLL DOWN インジケーター */}
            <div className="relative z-10 flex flex-col items-center justify-end pb-0 pointer-events-none select-none">
                <span className="text-[10px] font-semibold tracking-[0.26em] text-white/90 uppercase drop-shadow-[0_1px_6px_rgba(4,22,34,0.5)]">
                    SCROLL DOWN
                </span>
                <div className="relative mt-2 w-px h-7 sm:h-12 bg-white/35 overflow-hidden">
                    <span className="sp-scroll-line-pulse absolute inset-x-0 top-0 h-5 bg-white" />
                </div>
            </div>
        </section>
    );
}
