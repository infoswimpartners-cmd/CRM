import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Check, Plus } from 'lucide-react';
import {
    AREA_SEO_AUDIT_DATA,
    getAllStructuredAreaServedNames,
} from '@/lib/area-seo-audit';
import { getPublishedArticles, getPublishedVoices } from '@/lib/site/cms';
import {
    COACHES,
    COMMON_FEATURED_FAQS,
    SITE_CONFIG,
    buildLineCtaHref,
} from '@/lib/site/site-data';
import { CtaSection } from '@/components/site/CtaSection';
import { SiteHeroSection } from '@/components/site/SiteHeroSection';
import { BrandMarqueeBand } from '@/components/site/BrandMarqueeBand';
import { TopBelowFvChoiceSection } from '@/components/site/TopBelowFvChoiceSection';
import { SiteSummaryBox } from '@/components/site/SiteSummaryBox';
import { SiteVoicesSection } from '@/components/site/SiteVoicesSection';
import { SitePricingSection } from '@/components/site/SitePricingSection';
import { SiteFaqSection } from '@/components/site/SiteFaqSection';
import {
    FeatureCoachIllustration,
    FeatureLineIllustration,
    FeaturePaceIllustration,
    ServiceAdultIllustration,
    ServiceKidsIllustration,
} from '@/components/site/EditorialIllustrations';
import {
    EnrollmentStepsFlow,
    LineIcon,
    ScrollReveal,
    StaggerItem,
    StaggerList,
} from '@/components/site/SiteMotion';
import { SwipeCarousel } from '@/components/site/SwipeCarousel';
import { OpeningDiveIntro } from '@/components/site/OpeningDiveIntro';

export const revalidate = 300;

export const metadata: Metadata = {
    title: {
        absolute: '水泳個人レッスン・出張マンツーマン指導｜スイムパートナーズ',
    },
    description: `東京・神奈川・千葉・埼玉・大阪のお近くの公営プール・マンション共用プール・ホテルのプールへ出張する水泳個人レッスン（1対1マンツーマン指導）。${SITE_CONFIG.trialOfferSummary}・入会金0円・交通費込み。${SITE_CONFIG.bookingReceptionLabel}。`,
    alternates: {
        canonical: `${SITE_CONFIG.siteUrl}/`,
    },
};

export default async function PublicTopPage() {
    const [recentArticles, voices] = await Promise.all([
        getPublishedArticles({ limit: 24 }),
        getPublishedVoices(),
    ]);

    // トップページのお役立ち記事6枠は各イラストが重複しないよう優先選択し、不足分を最新順で補う
    const pickedThumbnails = new Set<string>();
    const diverseArticles: typeof recentArticles = [];
    for (const art of recentArticles) {
        if (diverseArticles.length >= 6) break;
        if (!pickedThumbnails.has(art.thumbnailUrl)) {
            pickedThumbnails.add(art.thumbnailUrl);
            diverseArticles.push(art);
        }
    }
    for (const art of recentArticles) {
        if (diverseArticles.length >= 6) break;
        if (!diverseArticles.some((picked) => picked.slug === art.slug)) {
            diverseArticles.push(art);
        }
    }
    const latestArticles = diverseArticles;

    const representativeCoach = COACHES[0];
    const subCoaches = COACHES.slice(1);

    // 女性ユーザー・お母さん層が読みやすいよう、女性・保護者様の声を優先配置
    const prioritizedVoices = [...voices].sort((a, b) => {
        const score = (label: string) =>
            label.includes('女性') || label.includes('保護者') ? 0 : 1;
        return score(a.customerLabel) - score(b.customerLabel);
    });
    const topVoices = prioritizedVoices.slice(0, 3);

    const featuredFaqs = COMMON_FEATURED_FAQS;

    const tokyoAreas = AREA_SEO_AUDIT_DATA.filter((a) => a.prefecture === 'tokyo');
    const kanagawaAreas = AREA_SEO_AUDIT_DATA.filter((a) => a.prefecture === 'kanagawa');
    const chibaAreas = AREA_SEO_AUDIT_DATA.filter((a) => a.prefecture === 'chiba');
    const saitamaAreas = AREA_SEO_AUDIT_DATA.filter((a) => a.prefecture === 'saitama');
    const osakaAreas = AREA_SEO_AUDIT_DATA.filter((a) => a.prefecture === 'osaka');

    const structuredDataJsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Service',
                '@id': `${SITE_CONFIG.siteUrl}/#service`,
                name: 'スイムパートナーズ 出張型マンツーマン水泳個人レッスン',
                alternateName: 'SWIM PARTNERS',
                serviceType: '水泳個人レッスン・出張マンツーマン指導',
                description:
                    'ご自宅・職場から通いやすいお近くの公営プールやマンション共用プール・ホテルのプール・ご指定の施設へプロコーチが出張する、3歳〜大人まで対応の完全1対1水泳個人レッスン。',
                url: `${SITE_CONFIG.siteUrl}/`,
                provider: {
                    '@type': 'Organization',
                    name: 'スイムパートナーズ（SWIM PARTNERS）',
                    url: `${SITE_CONFIG.siteUrl}/`,
                    email: SITE_CONFIG.email,
                    sameAs: ['https://lin.ee/qBxQj0v'],
                },
                areaServed: getAllStructuredAreaServedNames(),
                offers: [
                    {
                        '@type': 'Offer',
                        name: `初回限定 体験レッスン ${SITE_CONFIG.trialDurationLabel}`,
                        price: SITE_CONFIG.trialPrice,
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
                        name: '月4回プラン（60分・1回あたり9,000円）',
                        price: 36000,
                        priceCurrency: 'JPY',
                    },
                    {
                        '@type': 'Offer',
                        name: '単発スポットレッスン（60分）',
                        price: 10000,
                        priceCurrency: 'JPY',
                    },
                ],
            },
            {
                '@type': 'FAQPage',
                '@id': `${SITE_CONFIG.siteUrl}/#faq`,
                mainEntity: featuredFaqs.map((item) => ({
                    '@type': 'Question',
                    name: item.question,
                    acceptedAnswer: {
                        '@type': 'Answer',
                        text: item.answer,
                    },
                })),
            },
            {
                '@type': 'BreadcrumbList',
                '@id': `${SITE_CONFIG.siteUrl}/#breadcrumb`,
                itemListElement: [
                    {
                        '@type': 'ListItem',
                        position: 1,
                        name: 'スイムパートナーズ ホーム',
                        item: `${SITE_CONFIG.siteUrl}/`,
                    },
                ],
            },
        ],
    };

    const lineApplyHeroHref = buildLineCtaHref({
        type: 'apply',
        pos: 'top_hero_line',
        page: '/',
    });
    const lineBelowFvInquiryHref = buildLineCtaHref({
        type: 'inquiry',
        pos: 'top_below_fv_line',
        page: '/',
    });
    const lineApplyServiceHref = buildLineCtaHref({
        type: 'apply',
        pos: 'top_service_line',
        page: '/',
    });

    const featuresList = [
        {
            no: '01',
            title: '初心者専門だから、人目を気にせず自分のペースで学べる',
            desc: '集団スクールの順番待ちの長さや、ジムでの周囲の視線に気後れする心配は不要です。お近くの公営プール・マンション共用プール・ホテルのプール等（※施設規約の範囲内）でコーチと完全1対1。「足がつかなくて怖い」「息継ぎが苦しい」といったお悩みも自分のペースで解消できます。',
            illustration: <FeaturePaceIllustration className="w-full max-w-[260px] h-auto" />,
        },
        {
            no: '02',
            title: '厳選された優しいコーチが、論理的かつ丁寧にサポート',
            desc: '厳しい指導への不安を抱くお子様から、女性コーチを希望される大人初心者の方まで対応。「なぜ進級テストに落ち続けるのか」「なぜ自己流で疲れるのか」を優しい言葉で紐解き、小さな「できた！」を積み重ねます。',
            illustration: <FeatureCoachIllustration className="w-full max-w-[260px] h-auto" />,
        },
        {
            no: '03',
            title: '入会金・年会費なし。LINEで予約から相談まで完結',
            desc: `入会金・年会費は0円。体験前のエリア相談や日程調整、キャンセル・振替のご連絡まで、${SITE_CONFIG.bookingReceptionLabel}および公式LINEでスムーズに完結します。体験後の強引な勧誘も一切ありません。`,
            illustration: <FeatureLineIllustration className="w-full max-w-[260px] h-auto" />,
        },
    ];

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredDataJsonLd) }}
            />
            <OpeningDiveIntro />

            {/* 1. ファーストビュー：共通全面写真シネマティック構成＋分かりやすい体験申込CTA（単一H1・スマホ最優先） */}
            <SiteHeroSection
                areaLabel="東京・関東・大阪 出張マンツーマン"
                heading={
                    <>
                        「泳げる楽しさ」が、
                        <br />
                        ここから始まる。
                    </>
                }
                srOnlySuffix="｜東京・関東・大阪の初心者専門・出張マンツーマン水泳個人レッスン「スイムパートナーズ」"
                leadCopy={
                    <>
                        水が苦手でも、自分のペースで。
                        <br className="hidden sm:inline" />
                        お近くのプールへ専任コーチが伺います。
                    </>
                }
                lineHref={lineApplyHeroHref}
                trialHref="/trial?pos=top_hero_trial"
                lineCtaPos="top_hero_line"
                trialCtaPos="top_hero_trial"
            />

            {/* 1.5 FV直下セクション区切り：SWIM PARTNERS 無限ループマーキー帯 */}
            <BrandMarqueeBand />

            {/* 1.6 FV直下 2択誘導ブロック（体験申込 / LINE相談） */}
            <TopBelowFvChoiceSection
                trialHref="/trial?pos=top_below_fv_trial"
                lineHref={lineBelowFvInquiryHref}
                trialCtaPos="top_below_fv_trial"
                lineCtaPos="top_below_fv_line"
            />

            {/* 1.8 AIO向け 要点サマリー（共通コンポーネント） */}
            <SiteSummaryBox
                ariaLabel="スイムパートナーズ 要点サマリー"
                subtitle="スイムパートナーズ サービス概要"
                areaDescription={`東京・神奈川・千葉・埼玉・大阪（全${AREA_SEO_AUDIT_DATA.length}エリアへ出張対応）`}
                footerSlot={
                    <details className="group pt-3 border-t border-[#D6EAF2]">
                        <summary className="flex items-center justify-between gap-2 cursor-pointer list-none min-h-[44px] py-1 text-xs font-bold text-[#0E4D64] hover:text-[#2D3748] rounded-xl focus-visible:outline-2 focus-visible:outline-[#0E4D64]">
                            <span>
                                対応エリアをすぐ確認する（東京・神奈川・千葉・埼玉・大阪 全{AREA_SEO_AUDIT_DATA.length}エリア）
                            </span>
                            <span
                                aria-hidden="true"
                                className="w-6 h-6 rounded-full bg-[#E6F4F9] flex items-center justify-center shrink-0 text-[#0E4D64]"
                            >
                                <Plus className="w-3.5 h-3.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-open:rotate-45" />
                            </span>
                        </summary>
                        <div className="pt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            {[
                                { title: '東京都', items: tokyoAreas },
                                { title: '神奈川県', items: kanagawaAreas },
                                { title: '千葉県・埼玉県', items: [...chibaAreas, ...saitamaAreas] },
                                { title: '大阪府（関西）', items: osakaAreas },
                            ].map((group) => (
                                <div key={group.title} className="space-y-1.5">
                                    <p className="text-[11px] font-bold text-[#2D3748]">
                                        {group.title}
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {group.items.map((area) => (
                                            <Link
                                                key={area.slug}
                                                href={`/personal_swim/${area.slug}`}
                                                className="px-2.5 py-1 rounded-full bg-[#F4FAFC] border border-[#D6EAF2] hover:border-[#0E4D64] hover:bg-[#EEF7FA] hover:text-[#0E4D64] text-[11px] font-medium text-[#475569] transition-colors"
                                            >
                                                {area.areaName.split('（')[0]}
                                            </Link>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </details>
                }
            />

            {/* 2. 特長 Features (bg-white/50) */}
            <section id="features" className="py-14 sm:py-24 lg:py-32 bg-white/50 border-b border-[#E2EFF4] scroll-mt-20">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-16">
                    <ScrollReveal className="text-center max-w-2xl mx-auto space-y-3">
                        <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                            Features
                        </p>
                        <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                            スイムパートナーズが
                            <br className="sm:hidden" />
                            選ばれる理由
                        </h2>
                        <p className="text-sm sm:text-base text-[#475569] leading-[1.85]">
                            「水が怖い」「周りの目が恥ずかしい」
                            <br className="sm:hidden" />
                            という気持ちに寄り添い、
                            <br className="sm:hidden" />
                            安心して続けられる仕組みを整えています。
                        </p>
                    </ScrollReveal>

                    <div className="space-y-6 sm:space-y-14">
                        {featuresList.map((item, idx) => {
                            const isReversed = idx % 2 === 1;
                            return (
                                <ScrollReveal key={item.no} delay={idx * 0.08}>
                                    <article className="grid grid-cols-1 md:grid-cols-12 gap-5 lg:gap-12 items-center bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-10">
                                        <div
                                            className={`md:col-span-5 flex items-center justify-center bg-[#F3F9FB] rounded-2xl border border-[#CBE6F0] p-4 sm:p-6 ${
                                                isReversed ? 'md:order-2' : ''
                                            }`}
                                        >
                                            {item.illustration}
                                        </div>

                                        <div
                                            className={`md:col-span-7 space-y-3.5 ${
                                                isReversed ? 'md:order-1' : ''
                                            }`}
                                        >
                                            <div className="inline-flex items-center gap-2.5">
                                                <span className="sp-num px-3 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-xs font-bold tracking-wider">
                                                    FEATURE {item.no}
                                                </span>
                                            </div>
                                            <h3 className="text-lg sm:text-[21px] font-bold text-[#2D3748] leading-snug">
                                                {item.title}
                                            </h3>
                                            <p className="sp-body text-[#475569]">
                                                {item.desc}
                                            </p>
                                        </div>
                                    </article>
                                </ScrollReveal>
                            );
                        })}
                    </div>
                </div>
            </section>

            {/* 3. レッスン内容 Service (bg-transparent)：背面の海深度と泡が透ける */}
            <section id="service" className="py-14 sm:py-24 lg:py-32 bg-transparent border-b border-[#CBE6F0]/80 scroll-mt-20">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-12">
                    <ScrollReveal className="text-center max-w-2xl mx-auto space-y-3">
                        <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                            Service
                        </p>
                        <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                            目的に合わせて選べる
                            <br className="sm:hidden" />
                            パーソナルレッスン
                        </h2>
                        <p className="text-sm sm:text-base text-[#475569] leading-[1.85]">
                            大人の方の初めての挑戦・泳ぎ直しから、お子様の進級・水慣れ対策まで、目的にぴったり合わせた指導を行います。
                        </p>
                    </ScrollReveal>

                    <StaggerList className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6 lg:gap-8">
                        {/* カード1: 大人向け初心者・初級者レッスン */}
                        <StaggerItem className="flex">
                            <article className="w-full bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-9 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col justify-between gap-5 sm:gap-6">
                                <div className="space-y-4 sm:space-y-5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="px-3 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-xs font-bold whitespace-nowrap">
                                            大人・女性に人気
                                        </span>
                                        <span className="text-xs text-[#475569] whitespace-nowrap">20代〜70代まで対応</span>
                                    </div>

                                    <div className="rounded-2xl border border-[#CBE6F0] bg-[#F3F9FB] p-4 flex items-center justify-center">
                                        <ServiceAdultIllustration className="w-full max-w-[280px] h-auto" />
                                    </div>

                                    <div className="space-y-2.5">
                                        <h3 className="text-lg sm:text-xl font-bold text-[#2D3748] leading-snug">
                                            大人向け 初心者・初級者
                                            <br className="sm:hidden" />
                                            レッスン
                                        </h3>
                                        <p className="text-sm sm:text-[15px] text-[#475569] leading-[1.85]">
                                            グループレッスンでの恥ずかしさや「足がつかない恐怖心」、自己流フォームでの伸び悩みや首・腰の負担も、1対1の丁寧な基礎指導で無理なく解消します。
                                        </p>
                                    </div>

                                    <ul className="space-y-2 text-[13px] sm:text-sm text-[#2D3748] pt-1">
                                        <li className="flex items-start gap-2.5">
                                            <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5 sm:mt-1" aria-hidden="true" />
                                            <span>足がつく安心環境での水慣れ・呼吸改善</span>
                                        </li>
                                        <li className="flex items-start gap-2.5">
                                            <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5 sm:mt-1" aria-hidden="true" />
                                            <span>疲れず25m泳げるクロール・平泳ぎフォーム矯正</span>
                                        </li>
                                        <li className="flex items-start gap-2.5">
                                            <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5 sm:mt-1" aria-hidden="true" />
                                            <span>女性コーチのご相談や平日午前の受講も可能</span>
                                        </li>
                                    </ul>
                                </div>

                                <div className="pt-4 border-t border-[#D6EAF2]">
                                    <Link
                                        href="/adult/tokyo-minato-shibuya-shinagawa-meguro"
                                        className="group inline-flex items-center gap-1.5 py-1 text-sm font-bold text-[#0E4D64] hover:text-[#2D3748]"
                                    >
                                        <span>大人向けレッスン詳細を見る</span>
                                        <ArrowRight
                                            className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                            aria-hidden="true"
                                        />
                                    </Link>
                                </div>
                            </article>
                        </StaggerItem>

                        {/* カード2: キッズ・親子レッスン */}
                        <StaggerItem className="flex">
                            <article className="w-full bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-9 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col justify-between gap-5 sm:gap-6">
                                <div className="space-y-4 sm:space-y-5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="px-3 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-xs font-bold whitespace-nowrap">
                                            3〜4歳から高校生まで
                                        </span>
                                        <span className="text-xs text-[#475569] whitespace-nowrap">兄弟2人目半額</span>
                                    </div>

                                    <div className="rounded-2xl border border-[#CBE6F0] bg-[#F3F9FB] p-4 flex items-center justify-center">
                                        <ServiceKidsIllustration className="w-full max-w-[280px] h-auto" />
                                    </div>

                                    <div className="space-y-2.5">
                                        <h3 className="text-lg sm:text-xl font-bold text-[#2D3748] leading-snug">
                                            キッズ・親子レッスン
                                        </h3>
                                        <p className="text-sm sm:text-[15px] text-[#475569] leading-[1.85]">
                                            「集団スクールで待ち時間が長い」「同じ級で進級テストに落ち続ける」「厳しい指導が苦手」なお子様に。1対1の優しい声かけで学校プールも楽しくなります。
                                        </p>
                                    </div>

                                    <ul className="space-y-2 text-[13px] sm:text-sm text-[#2D3748] pt-1">
                                        <li className="flex items-start gap-2.5">
                                            <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5 sm:mt-1" aria-hidden="true" />
                                            <span>無理な顔つけなしのスモールステップ水慣れ</span>
                                        </li>
                                        <li className="flex items-start gap-2.5">
                                            <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5 sm:mt-1" aria-hidden="true" />
                                            <span>進級テスト・25m完泳のピンポイント修正</span>
                                        </li>
                                        <li className="flex items-start gap-2.5">
                                            <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5 sm:mt-1" aria-hidden="true" />
                                            <span>ご兄弟・親子での2名同時受講（2人目半額）にも対応</span>
                                        </li>
                                    </ul>
                                </div>

                                <div className="pt-4 border-t border-[#D6EAF2]">
                                    <Link
                                        href="/course-price"
                                        className="group inline-flex items-center gap-1.5 py-1 text-sm font-bold text-[#0E4D64] hover:text-[#2D3748]"
                                    >
                                        <span>料金プラン・25m完泳コースを見る</span>
                                        <ArrowRight
                                            className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                            aria-hidden="true"
                                        />
                                    </Link>
                                </div>
                            </article>
                        </StaggerItem>
                    </StaggerList>

                    {/* 新コース導線：英語×マンツーマン水泳（既存流入からの初週オーガニック獲得・内部リンク強化） */}
                    <ScrollReveal>
                        <Link
                            href="/english-swim"
                            className="group block rounded-2xl border border-[#CBE6F0] bg-white/94 p-5 sm:p-7 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        >
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                <div className="space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="px-2.5 py-0.5 rounded-full bg-[#0E4D64] text-white text-[11px] font-bold tracking-wider">
                                            NEW・モニター体験受付中
                                        </span>
                                        <span className="text-xs font-bold text-[#0E4D64]">
                                            東京都内全域（品川・目黒・港・世田谷ほか）＆横浜エリア出張対応
                                        </span>
                                    </div>
                                    <h3 className="text-base sm:text-lg font-bold text-[#2D3748] group-hover:text-[#0E4D64] transition-colors">
                                        子ども初心者向け「英語 × マンツーマン水泳」コース
                                    </h3>
                                    <p className="sp-num text-xs sm:text-sm text-[#475569] leading-relaxed">
                                        専任講師によるオールイングリッシュ1対1指導。1回の送迎で英語と泳力を同時に育てます（モニター体験 8,000円・入会金0円・日本語サポート完備）。
                                    </p>
                                </div>
                                <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#0E4D64] shrink-0 whitespace-nowrap">
                                    <span>詳細・料金を見る</span>
                                    <ArrowRight
                                        className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                        aria-hidden="true"
                                    />
                                </span>
                            </div>
                        </Link>
                    </ScrollReveal>

                    <div className="text-center pt-2 space-y-2.5">
                        <a
                            href={lineApplyServiceHref}
                            data-cta-pos="top_service_line"
                            target="_blank"
                            rel="nofollow noopener noreferrer"
                            className="group w-full sm:w-auto px-8 py-4 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                        >
                            <LineIcon className="w-4 h-4" />
                            <span>LINEで体験予約・相談</span>
                            <ArrowRight
                                className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </a>
                        <p className="text-xs text-[#475569]">
                            どちらのレッスンが合うか迷われている方も、LINEでお気軽にご相談いただけます
                        </p>
                    </div>
                </div>
            </section>

            {/* 4. コーチ紹介 Coach (bg-white/50) */}
            <section id="coach" className="py-14 sm:py-24 lg:py-32 bg-white/50 border-b border-[#E2EFF4] scroll-mt-20">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-12">
                    <ScrollReveal className="text-center max-w-2xl mx-auto space-y-3">
                        <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                            Coach
                        </p>
                        <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                            専門のコーチが、あなたのペースに寄り添います
                        </h2>
                        <p className="text-sm sm:text-base text-[#475569] leading-[1.85]">
                            技術だけでなく安心感を大切にする専任コーチ陣。女性コーチへのご相談も可能です。
                        </p>
                    </ScrollReveal>

                    {/* 代表コーチ紹介 */}
                    <ScrollReveal>
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 lg:gap-12 items-center bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-10">
                            <div className="md:col-span-5">
                                <div className="relative aspect-[3/4] w-full max-w-[320px] mx-auto rounded-2xl overflow-hidden border border-[#D6EAF2] bg-white">
                                    <Image
                                        src={representativeCoach.imageUrl}
                                        alt={`${representativeCoach.name} 代表コーチ`}
                                        fill
                                        sizes="(max-width: 768px) 320px, 360px"
                                        className="object-cover object-top"
                                    />
                                </div>
                            </div>

                            <div className="md:col-span-7 space-y-5">
                                <div className="space-y-2">
                                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F4F9] border border-[#CBE6F0] text-[#0E4D64] text-xs font-bold">
                                        {representativeCoach.role} ／ {representativeCoach.experience}
                                    </span>
                                    <h3 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                                        {representativeCoach.name}
                                        {representativeCoach.nameRomaji && (
                                            <span className="block sm:inline sm:ml-3 text-xs font-medium tracking-wider text-[#475569] mt-1 sm:mt-0">
                                                {representativeCoach.nameRomaji}
                                            </span>
                                        )}
                                    </h3>
                                </div>

                                <p className="sp-body text-[#475569]">
                                    {representativeCoach.bio}
                                </p>

                                <div className="flex flex-wrap gap-2">
                                    {representativeCoach.specialties.map((tag) => (
                                        <span
                                            key={tag}
                                            className="px-3.5 py-1.5 rounded-full bg-white border border-[#D6EAF2] text-xs font-medium text-[#2D3748]"
                                        >
                                            {tag}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </ScrollReveal>

                    {/* 在籍コーチ（女性コーチ含む） */}
                    <div className="space-y-5">
                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-3">
                            <p className="text-sm font-bold text-[#2D3748]">
                                女性コーチ・経験豊富な専任コーチも在籍しています
                            </p>
                            <Link
                                href="/swimmingcoach"
                                className="group inline-flex items-center gap-1.5 py-1.5 text-xs sm:text-sm font-bold text-[#0E4D64] hover:text-[#2D3748]"
                            >
                                <span className="sm:hidden">在籍コーチ全5名のプロフィールを見る</span>
                                <span className="hidden sm:inline">在籍コーチ全5名のプロフィール・担当エリアを見る</span>
                                <ArrowRight
                                    className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                    aria-hidden="true"
                                />
                            </Link>
                        </div>

                        <SwipeCarousel
                            itemCount={subCoaches.length}
                            label="在籍コーチ"
                            desktopGridClassName="md:grid-cols-4"
                            swipeHint="左右にスワイプ、または矢印・ドットで他のコーチをご覧いただけます"
                        >
                            {subCoaches.map((coach) => (
                                <Link
                                    key={coach.id}
                                    href="/swimmingcoach"
                                    className="group snap-center shrink-0 w-[72vw] max-w-[260px] md:w-auto md:max-w-none bg-white/94 rounded-2xl border border-[#D6EAF2] p-4 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col gap-3"
                                >
                                    <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden border border-[#D6EAF2] bg-[#F4FAFC]">
                                        <Image
                                            src={coach.imageUrl}
                                            alt={`${coach.name} コーチ`}
                                            fill
                                            sizes="(max-width: 768px) 260px, 25vw"
                                            className="object-cover object-top"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <p className="text-[11px] font-bold text-[#0E4D64]">
                                            {coach.experience}
                                        </p>
                                        <h4 className="text-base font-bold text-[#2D3748] group-hover:text-[#0E4D64] transition-colors">
                                            {coach.name}
                                        </h4>
                                        <p className="text-xs text-[#475569] line-clamp-2 leading-relaxed">
                                            {coach.bio}
                                        </p>
                                    </div>
                                </Link>
                            ))}
                        </SwipeCarousel>
                    </div>
                </div>
            </section>

            {/* 5. 利用者の声 Voice (bg-transparent)：共通コンポーネント */}
            <SiteVoicesSection
                voices={topVoices}
                id="voice"
                sectionBgClassName="bg-transparent border-b border-[#CBE6F0]/80"
            />

            {/* 6. 料金プラン Pricing (bg-white/50)：共通コンポーネント */}
            <SitePricingSection
                pagePath="/"
                trialHref="/trial"
                id="pricing"
                sectionBgClassName="bg-white/50 border-b border-[#E2EFF4]"
            />

            {/* 7. 始め方3ステップ How to start (bg-transparent)：背面の海深度と泡が透ける */}
            <section id="how-to-start" className="relative overflow-hidden py-14 sm:py-24 lg:py-32 bg-transparent border-b border-[#CBE6F0]/80 scroll-mt-20">
                <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-12">
                    <ScrollReveal className="text-center max-w-2xl mx-auto space-y-3">
                        <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                            How to start
                        </p>
                        <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                            カンタン3ステップで始められます
                        </h2>
                        <p className="sp-body text-[#475569]">
                            難しい手続きや事前の入会契約は不要。LINEやWebフォームから体験当日の待ち合わせまでスムーズにご案内します。
                        </p>
                    </ScrollReveal>

                    <EnrollmentStepsFlow />
                </div>
            </section>

            {/* 8. よくあるご質問 FAQ (bg-white/50)：共通コンポーネント */}
            <SiteFaqSection
                items={featuredFaqs}
                idPrefix="home-faq"
                id="faq"
                sectionBgClassName="bg-white/50 border-b border-[#E2EFF4]"
            />

            {/* 9. 出張対応エリア Area (bg-transparent) */}
            <section className="relative overflow-hidden py-14 sm:py-20 bg-transparent border-b border-[#CBE6F0]/80">
                <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
                    <ScrollReveal className="max-w-2xl space-y-2">
                        <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                            Service Area
                        </p>
                        <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                            出張対応エリア一覧
                        </h2>
                        <p className="sp-body text-[#475569]">
                            各地域をクリックすると、対応している最寄駅エリアやレッスンの詳細をご確認いただけます。
                        </p>
                    </ScrollReveal>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <Link
                            href="/adult/tokyo-minato-shibuya-shinagawa-meguro"
                            className="rounded-xl border border-[#CBE6F0] bg-white/94 hover:border-[#0E4D64] p-4 flex items-center justify-between gap-2 transition-colors"
                        >
                            <div>
                                <span className="text-[11px] font-bold text-[#0E4D64] block">大人向け特集LP</span>
                                <span className="text-xs font-bold text-[#2D3748]">東京の大人・初心者個人指導</span>
                            </div>
                            <ArrowRight className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                        </Link>
                        <Link
                            href="/course-price"
                            className="rounded-xl border border-[#CBE6F0] bg-white/94 hover:border-[#0E4D64] p-4 flex items-center justify-between gap-2 transition-colors"
                        >
                            <div>
                                <span className="text-[11px] font-bold text-[#0E4D64] block">料金・25m完泳保証</span>
                                <span className="text-xs font-bold text-[#2D3748]">目的別プラン・料金詳細を見る</span>
                            </div>
                            <ArrowRight className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                        </Link>
                        <Link
                            href="/articles/swimming_tips_up"
                            className="rounded-xl border border-[#CBE6F0] bg-white/94 hover:border-[#0E4D64] p-4 flex items-center justify-between gap-2 transition-colors"
                        >
                            <div>
                                <span className="text-[11px] font-bold text-[#0E4D64] block">人気記事</span>
                                <span className="text-xs font-bold text-[#2D3748]">進級が早い子の共通点5選</span>
                            </div>
                            <ArrowRight className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                        </Link>
                        <Link
                            href="/articles/swim-school-level-test-stuck"
                            className="rounded-xl border border-[#CBE6F0] bg-white/94 hover:border-[#0E4D64] p-4 flex items-center justify-between gap-2 transition-colors"
                        >
                            <div>
                                <span className="text-[11px] font-bold text-[#0E4D64] block">進級対策ガイド</span>
                                <span className="text-xs font-bold text-[#2D3748]">進級テストに受からない理由</span>
                            </div>
                            <ArrowRight className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                        </Link>
                    </div>

                    <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] px-5 sm:px-8 divide-y divide-[#D6EAF2]">
                        {[
                            { title: '東京都', items: tokyoAreas },
                            { title: '神奈川県', items: kanagawaAreas },
                            { title: '千葉県・埼玉県', items: [...chibaAreas, ...saitamaAreas] },
                            { title: '大阪府（関西）', items: osakaAreas },
                        ].map((group) => {
                            const stationSummaryList = Array.from(
                                new Set(
                                    group.items.flatMap((a) =>
                                        a.nearestStations
                                            .slice(0, 2)
                                            .map((s) => s.stationName.split('・')[0])
                                    )
                                )
                            ).slice(0, 12);
                            return (
                                <div
                                    key={group.title}
                                    className="py-5 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-6 items-baseline"
                                >
                                    <h3 className="md:col-span-3 text-sm font-bold text-[#2D3748]">
                                        {group.title}
                                    </h3>
                                    <div className="md:col-span-9">
                                        <div className="flex flex-wrap gap-2">
                                            {group.items.map((area) => (
                                                <Link
                                                    key={area.slug}
                                                    href={`/personal_swim/${area.slug}`}
                                                    className="px-3.5 py-1.5 rounded-full bg-[#F4FAFC] border border-[#D6EAF2] hover:border-[#0E4D64] hover:bg-[#EEF7FA] hover:text-[#0E4D64] text-xs font-medium text-[#475569] transition-colors"
                                                >
                                                    {area.areaName.split('（')[0]}
                                                </Link>
                                            ))}
                                        </div>
                                        <p className="text-[11px] text-[#64748B] leading-relaxed mt-2">
                                            主な対応最寄駅：{stationSummaryList.join('・')} ほか周辺エリアの公営プール・マンション共用プール・ホテルプールに出張
                                        </p>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </section>

            {/* 10. お役立ち記事 Articles (bg-white/50)：統一モノラインイラスト付き */}
            <section className="py-14 sm:py-24 bg-white/50">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                        <ScrollReveal className="space-y-2">
                            <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                                Articles
                            </p>
                            <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                                水泳上達のお役立ち記事
                            </h2>
                        </ScrollReveal>
                        <Link
                            href="/articles"
                            className="group inline-flex items-center gap-1.5 text-sm font-bold text-[#0E4D64] hover:text-[#2D3748] shrink-0"
                        >
                            <span>すべての記事を見る</span>
                            <ArrowRight
                                className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </Link>
                    </div>

                    <StaggerList className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
                        {latestArticles.map((article) => (
                            <StaggerItem key={article.slug} className="flex">
                                <Link
                                    href={`/articles/${article.slug}`}
                                    className="group bg-white/94 rounded-2xl border border-[#D6EAF2] overflow-hidden hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col justify-between w-full"
                                >
                                    <div>
                                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F4FAFC] border-b border-[#D6EAF2]">
                                            <Image
                                                src={article.thumbnailUrl}
                                                alt={article.title}
                                                fill
                                                sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                                                className="object-cover group-hover:scale-[1.03] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                            />
                                            <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-white/95 border border-[#D6EAF2] text-[#0E4D64] text-[11px] font-bold tracking-wide">
                                                {article.categoryLabel}
                                            </span>
                                        </div>

                                        <div className="p-5 space-y-2">
                                            <time
                                                dateTime={article.publishedAt}
                                                className="sp-num block text-xs text-[#475569]"
                                            >
                                                {new Date(article.publishedAt).toLocaleDateString('ja-JP')}
                                            </time>
                                            <h3 className="text-base font-bold text-[#2D3748] group-hover:text-[#0E4D64] transition-colors leading-snug line-clamp-2">
                                                {article.title}
                                            </h3>
                                            <p className="text-xs sm:text-sm text-[#475569] leading-relaxed line-clamp-2">
                                                {article.excerpt}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="px-5 pb-4 pt-2 border-t border-[#D6EAF2] flex items-center justify-end">
                                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0E4D64]">
                                            <span>記事を読む</span>
                                            <ArrowRight
                                                className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                                aria-hidden="true"
                                            />
                                        </span>
                                    </div>
                                </Link>
                            </StaggerItem>
                        ))}
                    </StaggerList>
                </div>
            </section>

            {/* 11. 最終CTA (澄んだ海深度) */}
            <CtaSection
                pagePath="/"
                trialHref="/trial?pos=top_bottom_trial"
                ctaPosPrefix="top_bottom"
            />
        </>
    );
}
