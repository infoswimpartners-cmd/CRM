import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import heroKickboardPhoto from '../../../../../public/images/site/hero/fv-hero-kickboard-wide.jpg';
import { ArrowRight } from 'lucide-react';
import { COACHES, FAQ_CATEGORIES, SITE_CONFIG, buildLineCtaHref } from '@/lib/site/site-data';
import { getPublishedVoices } from '@/lib/site/cms';
import { FaqAccordion } from '@/components/site/FaqAccordion';
import { CtaSection } from '@/components/site/CtaSection';
import { EnrollmentStepsSection, LineIcon } from '@/components/site/SiteMotion';

export const revalidate = 300;

export const metadata: Metadata = {
    title: '【東京・港区/渋谷他】大人の水泳個人レッスン｜平日午前特化',
    description:
        '渋谷・品川・目黒・世田谷・港区エリア限定。平日午前中にお近くの公営プールやマンション共用プール・ホテルのプールでプロコーチを独り占めできる「大人の泳ぎ直し」マンツーマン水泳個人レッスン。初心者・マスターズ・フィットネス会員様にも最適です。',
    alternates: {
        canonical: `${SITE_CONFIG.siteUrl}/adult/tokyo-minato-shibuya-shinagawa-meguro`,
    },
};

export default async function AdultTokyoLpPage() {
    const voices = await getPublishedVoices();
    const adultVoices = voices.filter((v) => v.category === 'adult').slice(0, 2);
    const adultFaqs = FAQ_CATEGORIES.find((c) => c.id === 'adult')?.items || [];
    const targetAreas = [
        { slug: 'minato', label: '港区' },
        { slug: 'meguro', label: '目黒区' },
        { slug: 'shinagawa', label: '品川区' },
        { slug: 'shibuya', label: '渋谷区' },
        { slug: 'setagaya', label: '世田谷区' },
    ];

    const pagePath = '/adult/tokyo-minato-shibuya-shinagawa-meguro';
    const marqueeWords = Array.from({ length: 8 });
    const lineHeroHref = buildLineCtaHref({ type: 'apply', pos: 'hero', page: pagePath });
    const pageUrl = `${SITE_CONFIG.siteUrl}${pagePath}`;

    const adultStructuredDataJsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Service',
                '@id': `${pageUrl}#service`,
                name: '大人向け平日午前・出張マンツーマン水泳個人レッスン（都心5区限定）',
                serviceType: '水泳個人レッスン・大人の泳ぎ直し指導',
                provider: {
                    '@id': `${SITE_CONFIG.siteUrl}/#organization`,
                },
                areaServed: ['渋谷区', '品川区', '目黒区', '世田谷区', '港区'],
                offers: [
                    {
                        '@type': 'Offer',
                        name: '初回体験レッスン（60分）',
                        price: 6000,
                        priceCurrency: 'JPY',
                    },
                    {
                        '@type': 'Offer',
                        name: '月1回・60分',
                        price: 10000,
                        priceCurrency: 'JPY',
                    },
                    {
                        '@type': 'Offer',
                        name: '月2回プラン（60分）',
                        price: 19000,
                        priceCurrency: 'JPY',
                    },
                    {
                        '@type': 'Offer',
                        name: '月4回プラン（60分）',
                        price: 36000,
                        priceCurrency: 'JPY',
                    },
                    {
                        '@type': 'Offer',
                        name: '単発レッスン（60分）',
                        price: 10000,
                        priceCurrency: 'JPY',
                    },
                ],
            },
            ...(adultFaqs.length > 0
                ? [
                      {
                          '@type': 'FAQPage',
                          '@id': `${pageUrl}#faq`,
                          mainEntity: adultFaqs.map((item) => ({
                              '@type': 'Question',
                              name: item.question,
                              acceptedAnswer: {
                                  '@type': 'Answer',
                                  text: item.answer,
                              },
                          })),
                      },
                  ]
                : []),
            {
                '@type': 'BreadcrumbList',
                '@id': `${pageUrl}#breadcrumb`,
                itemListElement: [
                    {
                        '@type': 'ListItem',
                        position: 1,
                        name: 'スイムパートナーズ ホーム',
                        item: `${SITE_CONFIG.siteUrl}/`,
                    },
                    {
                        '@type': 'ListItem',
                        position: 2,
                        name: '大人の水泳個人レッスン（都心・城南5区）',
                        item: pageUrl,
                    },
                ],
            },
        ],
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(adultStructuredDataJsonLd) }}
            />
            {/* 1. ファーストビュー：トップページ準拠・全面写真シネマティック構成 */}
            <section className="relative min-h-[680px] h-[100svh] max-h-[940px] w-full overflow-hidden flex flex-col justify-between border-b border-[#D6EAF2] bg-[#0B394F]">
                {/* フルブリード背景写真（静的インポート＋LCP最優先プリロード） */}
                <div className="absolute inset-0 pointer-events-none select-none">
                    <Image
                        src={heroKickboardPhoto}
                        alt="渋谷・品川・目黒・世田谷・港区の大人向け水泳個人レッスンイメージ"
                        fill
                        priority
                        fetchPriority="high"
                        quality={85}
                        placeholder="blur"
                        sizes="100vw"
                        className="object-cover object-[50%_40%] lg:object-[50%_44%]"
                    />
                    {/* 水色シネマティックベール：上下引き締め＋中央を明るく残す放射ベール */}
                    <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-b from-[#072B3E]/55 via-[#093247]/28 to-[#062231]/68"
                    />
                    <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_44%,rgba(8,42,58,0.08)_0%,rgba(5,28,40,0.48)_100%)]"
                    />
                </div>

                {/* 中央メインコンテンツ（モバイル縦積み／PCは左右に配置し中央を空ける） */}
                <div className="relative z-10 flex-1 flex items-center w-full max-w-6xl mx-auto px-5 sm:px-8 pt-20 sm:pt-24 lg:pt-24 pb-4">
                    <div className="w-full grid grid-cols-1 lg:grid-cols-12 items-center gap-y-4 lg:gap-y-0">
                        {/* Block A：純白モノクロ版公式ロゴ＋エリア属性（PC左） */}
                        <div className="lg:col-span-4 lg:col-start-1 text-center lg:text-left space-y-2 drop-shadow-[0_2px_12px_rgba(4,22,34,0.48)]">
                            <p className="text-[10px] sm:text-[11px] font-semibold tracking-[0.26em] text-white/90 uppercase">
                                ADULT PERSONAL SWIMMING
                            </p>
                            <div className="py-1 flex justify-center lg:justify-start">
                                <Image
                                    src="/logo_wide_hero.png"
                                    alt="Swim Partners（スイムパートナーズ）"
                                    width={1024}
                                    height={245}
                                    priority
                                    className="h-10 sm:h-11 lg:h-12 xl:h-[52px] w-auto object-contain"
                                />
                            </div>
                            <p className="pt-0.5 text-[11px] sm:text-xs font-medium tracking-[0.1em] text-white/90 leading-relaxed">
                                渋谷・品川・目黒・世田谷・港区 限定
                                <span className="block mt-0.5 text-[10.5px] sm:text-[11px] text-white/80">
                                    平日午前特化 出張マンツーマン
                                </span>
                            </p>
                        </div>

                        {/* Block B：主役日本語キャッチコピー＋リード文（PC右：中央4列は空ける） */}
                        <div className="lg:col-span-4 lg:col-start-9 text-center lg:text-left space-y-2.5 drop-shadow-[0_2px_14px_rgba(4,22,34,0.52)]">
                            <h1 className="text-[22px] sm:text-[28px] lg:text-[26px] xl:text-[30px] font-bold leading-[1.55] tracking-[0.04em] text-white">
                                平日午前中、
                                <br />
                                プロを独り占め。
                                <span className="block text-[15px] sm:text-[18px] lg:text-[16px] xl:text-[19px] font-bold text-[#CBEFF9] mt-1">
                                    『大人の泳ぎ直し』始めませんか？
                                </span>
                                <span className="sr-only">
                                    ｜東京・港区・渋谷区・品川区・目黒区・世田谷区の大人向け水泳個人レッスン
                                </span>
                            </h1>
                            <p className="text-[12.5px] sm:text-sm text-white/95 leading-[1.75] tracking-[0.04em]">
                                周囲の目を気にせず自分のペースで泳げる、大人のための水泳プライベートレッスン。
                                <br className="hidden sm:inline" />
                                公営・マンション・ホテルのプールへ出張します。
                            </p>
                        </div>

                        {/* Block C：分かりやすい2大体験申込ボタン＋安心マイクロコピー */}
                        <div className="lg:col-span-12 mt-4 sm:mt-7 lg:mt-14 flex flex-col items-center text-center">
                            <div className="w-full max-w-[340px] sm:max-w-none flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4">
                                <a
                                    href={lineHeroHref}
                                    target="_blank"
                                    rel="nofollow noopener noreferrer"
                                    className="group w-full sm:w-auto min-h-[54px] px-7 sm:px-8 py-3.5 rounded-full bg-[#06C755] hover:bg-[#05B34C] active:scale-[0.99] text-white text-sm sm:text-[15px] font-bold whitespace-nowrap inline-flex items-center justify-center gap-2.5 ring-2 ring-white/45 shadow-[0_10px_28px_rgba(6,199,85,0.4)] transition-all duration-200"
                                >
                                    <LineIcon className="w-4 h-4 shrink-0" />
                                    <span>LINEで空き状況を相談</span>
                                    <ArrowRight
                                        className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                        aria-hidden="true"
                                    />
                                </a>

                                <Link
                                    href="/trial?category=adult"
                                    className="group w-full sm:w-auto min-h-[50px] sm:min-h-[54px] px-6 sm:px-7 py-3 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/65 text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(5,24,36,0.22)] transition-all duration-200"
                                >
                                    <span>Webフォームから体験申込</span>
                                    <ArrowRight
                                        className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                        aria-hidden="true"
                                    />
                                </Link>
                            </div>

                            <p className="sp-num mt-3 text-[11px] sm:text-xs font-medium tracking-[0.06em] text-white/95 drop-shadow-[0_1px_6px_rgba(4,22,34,0.55)]">
                                初回体験 6,000円（60分）／入会金0円
                                <span className="hidden sm:inline">／</span>
                                <br className="sm:hidden" />
                                交通費込み・強引な勧誘なし
                            </p>
                        </div>
                    </div>
                </div>

                {/* 下部中央 SCROLL DOWN インジケーター */}
                <div className="relative z-10 flex flex-col items-center justify-end pb-0 pointer-events-none select-none">
                    <span className="text-[10px] font-semibold tracking-[0.26em] text-white/90 uppercase drop-shadow-[0_1px_6px_rgba(4,22,34,0.5)]">
                        SCROLL DOWN
                    </span>
                    <div className="relative mt-2 w-px h-8 sm:h-12 bg-white/35 overflow-hidden">
                        <span className="sp-scroll-line-pulse absolute inset-x-0 top-0 h-5 bg-white" />
                    </div>
                </div>
            </section>

            {/* 1.2 FV直下セクション区切り：SWIM PARTNERS 無限ループマーキー帯 */}
            <div className="relative z-10 bg-white/78 backdrop-blur-[2px] border-b border-[#D6EAF2] py-3.5 sm:py-4 overflow-hidden select-none">
                <div className="sp-marquee-track">
                    <div className="flex items-center gap-8 sm:gap-12 pr-8 sm:pr-12">
                        {marqueeWords.map((_, idx) => (
                            <span
                                key={`mq-a-${idx}`}
                                className="inline-flex items-center gap-8 sm:gap-12 text-[11px] sm:text-xs font-bold tracking-[0.28em] text-[#0E4D64]/75 uppercase whitespace-nowrap"
                            >
                                <span>SWIM PARTNERS</span>
                                <span className="w-1.5 h-1.5 rounded-full bg-[#A5D8E8]" aria-hidden="true" />
                            </span>
                        ))}
                    </div>
                    <div className="flex items-center gap-8 sm:gap-12 pr-8 sm:pr-12" aria-hidden="true">
                        {marqueeWords.map((_, idx) => (
                            <span
                                key={`mq-b-${idx}`}
                                className="inline-flex items-center gap-8 sm:gap-12 text-[11px] sm:text-xs font-bold tracking-[0.28em] text-[#0E4D64]/75 uppercase whitespace-nowrap"
                            >
                                <span>SWIM PARTNERS</span>
                                <span className="w-1.5 h-1.5 rounded-full bg-[#A5D8E8]" />
                            </span>
                        ))}
                    </div>
                </div>
            </div>

            <section className="bg-transparent border-b border-[#CBE6F0]/80 py-16 sm:py-24">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-10">
                    <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                        こんな大人の方に選ばれています
                    </h2>
                    <div className="divide-y divide-[#D6EAF2] border border-[#D6EAF2] bg-white/94 rounded-2xl px-6">
                        {[
                            {
                                no: '01',
                                title: '全く泳げない初心者・泳ぎ直し',
                                desc: '水への不安を取り除き、力を抜いて楽に浮く姿勢から丁寧に習得できます。',
                            },
                            {
                                no: '02',
                                title: 'フィットネス・ジム会員様',
                                desc: '普段通っているプールで自己流の癖を直し、25m〜50mを呼吸苦なく泳ぎたい方に。',
                            },
                            {
                                no: '03',
                                title: 'マスターズ・トライアスロン出場者',
                                desc: '長距離でも疲れない省エネクロールや、タイム短縮のための細かいキャッチ動作を指導。',
                            },
                        ].map((card) => (
                            <div key={card.title} className="py-6 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6 items-baseline">
                                <span className="sp-num sm:col-span-2 text-base font-bold text-[#0E4D64]">
                                    {card.no}
                                </span>
                                <div className="sm:col-span-10 space-y-1">
                                    <h3 className="text-base font-bold text-[#2D3748]">{card.title}</h3>
                                    <p className="text-sm text-[#475569] leading-relaxed">{card.desc}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <div className="bg-white/50">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 py-16 sm:py-24 space-y-14">
                    <section className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-8 space-y-4">
                        <h2 className="text-lg font-bold text-[#2D3748]">
                            重点対応エリア（都心・城南エリア）
                        </h2>
                        <p className="text-sm text-[#475569] leading-relaxed">
                            渋谷区・品川区・目黒区・世田谷区・港区の主要駅周辺にて、初心者の方の泳ぎ直しからフォーム改善まで対応する水泳の個人レッスン・マンツーマンレッスンを実施しています。
                        </p>
                        <div className="flex flex-wrap gap-2.5">
                            {targetAreas.map((a) => (
                                <Link
                                    key={a.slug}
                                    href={`/personal_swim/${a.slug}`}
                                    className="inline-flex items-center min-h-[44px] px-4 py-2.5 rounded-full bg-[#F4FAFC] border border-[#D6EAF2] hover:border-[#0E4D64] hover:bg-[#E6F4F9] text-xs sm:text-sm font-bold text-[#2D3748] hover:text-[#0E4D64] transition-colors"
                                >
                                    {a.label}の対応最寄駅・詳細を見る
                                </Link>
                            ))}
                        </div>
                    </section>

                    {adultVoices.length > 0 && (
                        <section className="space-y-5">
                            <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                                大人の受講事例
                            </h2>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                {adultVoices.map((v) => (
                                    <Link
                                        key={v.slug}
                                        href={`/voices/${v.slug}`}
                                        className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] space-y-2.5"
                                    >
                                        <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F4F9] text-xs font-bold text-[#0E4D64]">
                                            {v.customerLabel}
                                        </span>
                                        <h3 className="text-base font-bold text-[#2D3748]">
                                            「{v.title}」
                                        </h3>
                                        <p className="text-sm text-[#475569] leading-relaxed">{v.summary}</p>
                                    </Link>
                                ))}
                            </div>
                        </section>
                    )}

                    <section className="space-y-4">
                        <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                            大人レッスンに関するよくあるご質問
                        </h2>
                        <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] px-4 sm:px-6">
                            <FaqAccordion items={adultFaqs} idPrefix="adult-faq" />
                        </div>
                    </section>

                    <p className="rounded-2xl border border-[#CBE6F0] bg-[#E6F4F9]/92 p-5 sm:p-6 text-sm text-[#2D3748] leading-relaxed">
                        代表コーチ（{COACHES[0].name}）をはじめ、成人指導経験豊富な専任コーチが担当します。入会金0円・体験6,000円（60分）でお試しいただけます。
                    </p>
                </div>
            </div>

            <EnrollmentStepsSection variant="transparent" />

            <CtaSection pagePath={pagePath} />
        </>
    );
}
