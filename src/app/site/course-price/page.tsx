import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { PRICING_DATA, SITE_CONFIG, buildLineCtaHref } from '@/lib/site/site-data';
import { CtaSection } from '@/components/site/CtaSection';
import { EnrollmentStepsSection, LineIcon, ScrollReveal } from '@/components/site/SiteMotion';

export const metadata: Metadata = {
    title: '料金プラン・システム',
    description:
        'Swim Partners（スイムパートナーズ）の料金プラン一覧。入会金・年会費0円、初回体験6,000円（60分）、月会費プラン・単発スポット・25m完泳保証パッケージ・2名同時受講半額の明朗会計をご案内します。',
    alternates: {
        canonical: `${SITE_CONFIG.siteUrl}/course-price`,
    },
};

export default function CoursePricePage() {
    const lineHeroInquiryHref = buildLineCtaHref({
        type: 'inquiry',
        pos: 'hero',
        page: '/course-price',
    });
    const lineApplyHref = buildLineCtaHref({
        type: 'apply',
        pos: 'body',
        page: '/course-price',
    });
    const linePackageHref = buildLineCtaHref({
        type: 'apply',
        pos: 'guarantee_package',
        page: '/course-price',
    });

    const structuredDataJsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'Service',
                '@id': `${SITE_CONFIG.siteUrl}/course-price#service`,
                name: 'スイムパートナーズ 水泳個人レッスン料金プラン',
                url: `${SITE_CONFIG.siteUrl}/course-price`,
                provider: {
                    '@type': 'Organization',
                    name: 'Swim Partners（スイムパートナーズ）',
                    url: SITE_CONFIG.siteUrl,
                },
                areaServed: ['東京都', '神奈川県', '千葉県', '埼玉県', '大阪府'],
                offers: [
                    {
                        '@type': 'Offer',
                        name: PRICING_DATA.trial.title,
                        price: PRICING_DATA.trial.price,
                        priceCurrency: 'JPY',
                        url: `${SITE_CONFIG.siteUrl}/trial`,
                    },
                    {
                        '@type': 'Offer',
                        name: PRICING_DATA.guaranteePackage.title,
                        price: PRICING_DATA.guaranteePackage.price,
                        priceCurrency: 'JPY',
                        url: `${SITE_CONFIG.siteUrl}/course-price`,
                    },
                    {
                        '@type': 'Offer',
                        name: '月4回コース（60分）',
                        price: 36000,
                        priceCurrency: 'JPY',
                        url: `${SITE_CONFIG.siteUrl}/course-price`,
                    },
                ],
            },
            {
                '@type': 'FAQPage',
                mainEntity: [
                    {
                        '@type': 'Question',
                        name: 'レッスン料金以外に入会金やコーチ交通費はかかりますか？',
                        acceptedAnswer: {
                            '@type': 'Answer',
                            text: '入会金・年会費は0円です。担当コーチの出張交通費および通常の施設利用料もレッスン料金に含まれております（受講者様ご自身のプール入場料および単発スポット会員のみの年額システム管理費3,300円は別途、コーチ施設利用料が1,000円を超える場合は超過分実費となります）。',
                        },
                    },
                    {
                        '@type': 'Question',
                        name: '25m完泳保証パッケージとはどのようなプランですか？',
                        acceptedAnswer: {
                            '@type': 'Answer',
                            text: '全12回・120,000円（税込）の一括プログラムで、万が一12回で達成できない場合でも、最終レッスンから1ヶ月以内に最大3回（30,000円相当）の補講を無償提供する保証付きプランです。まずは初回体験（6,000円）にて現在のお悩みや目標を確認したうえでご案内いたします。',
                        },
                    },
                    {
                        '@type': 'Question',
                        name: '兄弟や親子・友人で2名同時に受講すると料金はどうなりますか？',
                        acceptedAnswer: {
                            '@type': 'Answer',
                            text: '2名同時（ペア）受講の場合、2人目の受講料が半額になります。お子様同士の進級対策や親子での練習など、1枠の時間を有効活用したい方にご好評いただいております。',
                        },
                    },
                    {
                        '@type': 'Question',
                        name: '60分コースと90分コースはどちらがおすすめですか？',
                        acceptedAnswer: {
                            '@type': 'Answer',
                            text: 'お子様の基礎水慣れ・1種目の進級テスト対策には60分コースが人気です。複数泳法の同時改善、大人の方の泳ぎ直し、または2名同時ペア受講では練習量をしっかり確保できる90分コースをおすすめしています。',
                        },
                    },
                    {
                        '@type': 'Question',
                        name: '日程変更やキャンセルはいつまで無料ですか？',
                        acceptedAnswer: {
                            '@type': 'Answer',
                            text: 'キャンセルおよび日時変更はレッスン前日の12:00まで無料で振替対応いたします。それ以降のキャンセルは1回分消化となります。',
                        },
                    },
                ],
            },
        ],
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredDataJsonLd) }}
            />

            {/* 1. ヘッダー (海中透過・水彩ヘッダー) */}
            <section className="bg-white/60 backdrop-blur-[2px] border-b border-[#CBE6F0]/80 py-14 sm:py-20">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-4">
                    <p className="text-xs font-bold tracking-[0.2em] text-[#0E4D64] uppercase">
                        COURSE &amp; PRICING
                    </p>
                    <h1 className="text-3xl sm:text-4xl font-bold text-[#2D3748]">
                        料金プラン・
                        <br className="sm:hidden" />
                        受講システム
                    </h1>
                    <p className="sp-body text-[#475569] max-w-2xl">
                        表示価格はすべて税込です。入会金・年会費は0円（単発会員のみシステム管理費 年<span className="sp-num">3,300</span>円）。コーチ交通費も込みのシンプルで分かりやすい料金体系です。
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="sp-num inline-flex items-center px-3 py-1 rounded-full bg-[#E6F4F9] border border-[#CBE6F0] text-xs font-bold text-[#0E4D64] whitespace-nowrap">
                            初回体験60分 ¥{PRICING_DATA.trial.price.toLocaleString()}（税込）
                        </span>
                        <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/94 border border-[#D6EAF2] text-xs font-medium text-[#2D3748] whitespace-nowrap">
                            入会金・年会費 0円
                        </span>
                        <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/94 border border-[#D6EAF2] text-xs font-medium text-[#475569] whitespace-nowrap">
                            東京・神奈川・千葉・埼玉・大阪の近隣プール出張
                        </span>
                    </div>
                    <div className="grid grid-cols-1 sm:flex sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 w-full sm:w-auto">
                        <Link
                            href="/trial?pos=price_hero"
                            className="w-full sm:w-auto px-5 sm:px-7 py-3.5 rounded-full bg-[#0E4D64] hover:bg-[#093647] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                        >
                            <span>体験レッスンを予約する</span>
                            <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                        </Link>
                        <a
                            href={lineHeroInquiryHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full sm:w-auto px-5 sm:px-7 py-3.5 rounded-full bg-[#06C755] hover:bg-[#05b34c] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                        >
                            <LineIcon className="w-4 h-4 shrink-0" />
                            <span>LINEで空き枠・料金を相談</span>
                        </a>
                    </div>
                </div>
            </section>

            {/* 1.5 目的別おすすめプラン3選（選び方ガイド） */}
            <section className="bg-[#F4FAFC]/90 border-b border-[#D6EAF2] py-12 sm:py-16">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-6">
                    <ScrollReveal className="space-y-2">
                        <p className="text-xs font-bold tracking-[0.16em] text-[#0E4D64] uppercase">
                            PLAN GUIDE
                        </p>
                        <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                            目的別・失敗しないプランの選び方
                        </h2>
                        <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                            まずは初回体験レッスン（¥{PRICING_DATA.trial.price.toLocaleString()}）でお子様やご自身の現状を確認し、目標に最適な継続プランをご提案いたします。
                        </p>
                    </ScrollReveal>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
                        <div className="rounded-2xl border-2 border-[#0E4D64] bg-white p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-sm">
                            <div className="space-y-2.5">
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#0E4D64] text-white text-[11px] font-bold whitespace-nowrap">
                                    目標達成保証付き
                                </span>
                                <h3 className="text-base sm:text-lg font-bold text-[#2D3748] leading-snug">
                                    最短で25mを泳ぎ切りたい
                                </h3>
                                <p className="sp-num text-sm font-bold text-[#0E4D64]">
                                    25m完泳パッケージ（全{PRICING_DATA.guaranteePackage.lessonsCount}回・¥{PRICING_DATA.guaranteePackage.price.toLocaleString()}）
                                </p>
                                <p className="text-xs text-[#475569] leading-relaxed">
                                    1回あたり¥{PRICING_DATA.guaranteePackage.perLessonPrice.toLocaleString()}。万が一12回で達成できなくても、最終レッスンから1ヶ月以内に最大3回（30,000円相当）の補講を無償提供します。
                                </p>
                            </div>
                            <Link
                                href="/trial"
                                className="w-full py-2.5 px-4 rounded-full bg-[#0E4D64] hover:bg-[#093647] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                                <span>まずは体験で現状診断</span>
                                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            </Link>
                        </div>

                        <div className="rounded-2xl border border-[#CBE6F0] bg-white p-5 sm:p-6 flex flex-col justify-between gap-4">
                            <div className="space-y-2.5">
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-[11px] font-bold whitespace-nowrap">
                                    進級・大人の泳ぎ直しに
                                </span>
                                <h3 className="text-base sm:text-lg font-bold text-[#2D3748] leading-snug">
                                    着実にフォームを定着させたい
                                </h3>
                                <p className="sp-num text-sm font-bold text-[#0E4D64]">
                                    月4回・60分（¥36,000） / 90分・月2回（¥27,000）
                                </p>
                                <p className="text-xs text-[#475569] leading-relaxed">
                                    定期的な習慣化には月4回（60分）、複数泳法や大人の本格修正には1回の練習量をしっかり取れる90分コースが選ばれています。
                                </p>
                            </div>
                            <Link
                                href="/trial"
                                className="w-full py-2.5 px-4 rounded-full border border-[#0E4D64] text-[#0E4D64] hover:bg-[#0E4D64] hover:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                                <span>体験レッスンを申し込む</span>
                                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            </Link>
                        </div>

                        <div className="rounded-2xl border border-[#CBE6F0] bg-white p-5 sm:p-6 flex flex-col justify-between gap-4">
                            <div className="space-y-2.5">
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-[11px] font-bold whitespace-nowrap">
                                    2人目半額特典
                                </span>
                                <h3 className="text-base sm:text-lg font-bold text-[#2D3748] leading-snug">
                                    兄弟・親子で一緒に上達したい
                                </h3>
                                <p className="sp-num text-sm font-bold text-[#0E4D64]">
                                    2名同時ペア受講（90分コース推奨）
                                </p>
                                <p className="text-xs text-[#475569] leading-relaxed">
                                    2人目の受講料が半額になるため、1人あたりの負担を抑えつつ密度の高い少人数指導が受けられます。
                                </p>
                            </div>
                            <a
                                href={lineApplyHref}
                                target="_blank"
                                rel="nofollow noopener noreferrer"
                                className="w-full py-2.5 px-4 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                                <LineIcon className="w-3.5 h-3.5" />
                                <span>LINEでペア受講を相談</span>
                            </a>
                        </div>
                    </div>
                </div>
            </section>

            {/* 2. 初回体験＆25m完泳パッケージ (bg-white/50) */}
            <section className="bg-white/50 border-b border-[#E2EFF4] py-16 sm:py-24">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-14">
                    {/* 初回体験レッスン */}
                    <ScrollReveal className="space-y-5">
                        <div className="border-b border-[#D6EAF2] pb-3">
                            <p className="sp-num text-xs font-bold tracking-[0.16em] text-[#0E4D64]">
                                01｜TRIAL
                            </p>
                            <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748] mt-1">
                                {PRICING_DATA.trial.title}
                            </h2>
                        </div>

                        <div className="rounded-2xl border border-[#CBE6F0] bg-[#E6F4F9]/92 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
                            <div className="space-y-3 flex-1">
                                <span className="inline-flex items-center px-3 py-1 rounded-full bg-white border border-[#CBE6F0] text-xs font-bold text-[#0E4D64]">
                                    まずは1回お試し
                                </span>
                                <div className="flex flex-wrap items-baseline gap-2">
                                    <span className="sp-num text-3xl sm:text-4xl font-bold text-[#0E4D64]">
                                        ¥{PRICING_DATA.trial.price.toLocaleString()}
                                    </span>
                                    <span className="sp-num text-xs sm:text-sm text-[#475569]">
                                        （税込 / {PRICING_DATA.trial.durationMinutes}分マンツーマン指導）
                                    </span>
                                </div>
                                <p className="text-sm text-[#2D3748] font-bold">
                                    {PRICING_DATA.trial.subtitle}
                                </p>
                                <ul className="space-y-1.5 text-xs sm:text-sm text-[#475569] pt-1">
                                    {PRICING_DATA.trial.features.map((f) => (
                                        <li key={f} className="flex items-start gap-2">
                                            <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                                            <span>{f}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            <div className="flex flex-col gap-2.5 shrink-0 w-full md:w-auto">
                                <a
                                    href={lineApplyHref}
                                    target="_blank"
                                    rel="nofollow noopener noreferrer"
                                    className="group w-full md:w-auto px-6 py-3.5 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                                >
                                    <LineIcon className="w-4 h-4" />
                                    <span>LINEで体験を予約</span>
                                    <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200" aria-hidden="true" />
                                </a>
                                <Link
                                    href="/trial"
                                    className="group w-full md:w-auto px-6 py-3 rounded-full border border-[#0E4D64] bg-white text-[#0E4D64] hover:bg-[#0E4D64] hover:text-white text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                                >
                                    <span>Webフォームで申込</span>
                                    <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200" aria-hidden="true" />
                                </Link>
                            </div>
                        </div>
                    </ScrollReveal>

                    {/* 25m完泳パッケージ */}
                    <ScrollReveal className="space-y-5">
                        <div className="border-b border-[#D6EAF2] pb-3">
                            <p className="sp-num text-xs font-bold tracking-[0.16em] text-[#0E4D64]">
                                02｜SPECIAL
                            </p>
                            <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748] mt-1">
                                {PRICING_DATA.guaranteePackage.title}（完泳保証付き）
                            </h2>
                        </div>

                        <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-8 space-y-4">
                            <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#D6EAF2] pb-4">
                                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F4F9] text-xs font-bold tracking-wider text-[#0E4D64] uppercase">
                                    {PRICING_DATA.guaranteePackage.badge} PACKAGE
                                </span>
                                <div className="sp-num text-2xl sm:text-3xl font-bold text-[#0E4D64]">
                                    ¥{PRICING_DATA.guaranteePackage.price.toLocaleString()}
                                    <span className="text-xs sm:text-sm font-normal text-[#475569] ml-1.5">
                                        （税込 / 全{PRICING_DATA.guaranteePackage.lessonsCount}回・1回あたり¥
                                        {PRICING_DATA.guaranteePackage.perLessonPrice.toLocaleString()}）
                                    </span>
                                </div>
                            </div>
                            <p className="text-sm sm:text-base font-bold text-[#2D3748]">
                                {PRICING_DATA.guaranteePackage.guaranteeText}
                            </p>
                            <div className="text-xs sm:text-sm text-[#475569] space-y-1">
                                <p>{PRICING_DATA.guaranteePackage.conditionText}</p>
                                <p>{PRICING_DATA.guaranteePackage.afterNote}</p>
                                <p className="text-xs text-[#64748B] pt-1">
                                    ※一括契約の性質上、お客様都合による途中解約・返金は原則不可（詳細は利用規約・特定商取引法に基づく表記をご確認ください）。
                                </p>
                            </div>
                            <div className="pt-3 border-t border-[#D6EAF2] flex flex-col sm:flex-row gap-2.5">
                                <a
                                    href={linePackageHref}
                                    target="_blank"
                                    rel="nofollow noopener noreferrer"
                                    className="group w-full sm:w-auto px-5 py-3 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                                >
                                    <LineIcon className="w-4 h-4" />
                                    <span>LINEで25m完泳パッケージを相談</span>
                                    <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200" aria-hidden="true" />
                                </a>
                                <Link
                                    href="/trial"
                                    className="group w-full sm:w-auto px-5 py-3 rounded-full border border-[#0E4D64] bg-white text-[#0E4D64] hover:bg-[#0E4D64] hover:text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                                >
                                    <span>まずは初回体験（¥6,000）から試す</span>
                                    <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200" aria-hidden="true" />
                                </Link>
                            </div>
                        </div>
                    </ScrollReveal>
                </div>
            </section>

            {/* 3. 月会費プラン (bg-transparent)：背面の海深度・泡が透ける */}
            <section className="bg-transparent border-b border-[#CBE6F0]/80 py-16 sm:py-24">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-6">
                    <ScrollReveal className="border-b border-[#D6EAF2] pb-3">
                        <p className="sp-num text-xs font-bold tracking-[0.16em] text-[#0E4D64]">
                            03｜MONTHLY
                        </p>
                        <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748] mt-1">
                            月会費プラン（定期レッスン）
                        </h2>
                    </ScrollReveal>

                    {/* スマホ用：積み上げ型料金カード */}
                    <div className="md:hidden space-y-4">
                        {PRICING_DATA.monthlyPlans.map((plan) => (
                            <div
                                key={plan.id}
                                className={`rounded-2xl border p-5 space-y-3.5 ${
                                    plan.isPopular
                                        ? 'bg-[#F4FAFC] border-[#0E4D64]'
                                        : 'bg-white/94 border-[#D6EAF2]'
                                }`}
                            >
                                <div className="flex items-start justify-between gap-2 border-b border-[#D6EAF2] pb-3">
                                    <div className="space-y-1 min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-base font-bold text-[#2D3748]">
                                                {plan.durationLabel}・{plan.frequencyLabel}
                                            </span>
                                            {plan.isPopular && (
                                                <span className="px-2.5 py-0.5 rounded-full bg-[#0E4D64] text-white text-[10px] font-bold whitespace-nowrap">
                                                    一番人気
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-xs text-[#475569] leading-relaxed">
                                            {plan.description}
                                        </p>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <span className="text-[10px] font-bold text-[#475569] block">
                                            月額（税込）
                                        </span>
                                        <span className="sp-num text-xl font-bold text-[#0E4D64] whitespace-nowrap">
                                            ¥{plan.monthlyPrice.toLocaleString()}
                                        </span>
                                    </div>
                                </div>
                                <dl className="grid grid-cols-2 gap-3 text-xs">
                                    <div className="bg-white/80 rounded-xl border border-[#D6EAF2] p-3 space-y-0.5">
                                        <dt className="text-[#475569]">1回・追加単価</dt>
                                        <dd className="sp-num font-bold text-sm text-[#2D3748] whitespace-nowrap">
                                            ¥{plan.extraLessonPrice.toLocaleString()}
                                        </dd>
                                    </div>
                                    <div className="bg-white/80 rounded-xl border border-[#D6EAF2] p-3 space-y-0.5">
                                        <dt className="text-[#475569]">振替規定</dt>
                                        <dd className="font-bold text-[#2D3748] leading-snug">
                                            {plan.transferRule}
                                        </dd>
                                    </div>
                                </dl>
                            </div>
                        ))}
                    </div>

                    {/* PC・タブレット用：一覧比較テーブル */}
                    <div className="hidden md:block overflow-x-auto bg-white/94 border border-[#D6EAF2] rounded-2xl">
                        <table className="w-full text-left border-collapse text-xs sm:text-sm">
                            <thead>
                                <tr className="border-b border-[#D6EAF2] bg-[#F4FAFC] text-[#475569]">
                                    <th className="py-3.5 px-4 sm:px-6 font-bold">コース・回数</th>
                                    <th className="py-3.5 px-4 sm:px-6 font-bold">月額（税込）</th>
                                    <th className="py-3.5 px-4 sm:px-6 font-bold">1回・追加単価</th>
                                    <th className="py-3.5 px-4 sm:px-6 font-bold">振替規定</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#D6EAF2]">
                                {PRICING_DATA.monthlyPlans.map((plan) => (
                                    <tr
                                        key={plan.id}
                                        className={plan.isPopular ? 'bg-[#F4FAFC]' : 'bg-white/94'}
                                    >
                                        <td className="py-4 px-4 sm:px-6 font-bold text-[#2D3748]">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span>
                                                    {plan.durationLabel}・{plan.frequencyLabel}
                                                </span>
                                                {plan.isPopular && (
                                                    <span className="px-2.5 py-0.5 rounded-full bg-[#0E4D64] text-white text-[10px] font-bold">
                                                        一番人気
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs font-normal text-[#475569] mt-0.5">
                                                {plan.description}
                                            </p>
                                        </td>
                                        <td className="py-4 px-4 sm:px-6 sp-num font-bold text-base sm:text-lg text-[#0E4D64] whitespace-nowrap">
                                            ¥{plan.monthlyPrice.toLocaleString()}
                                        </td>
                                        <td className="py-4 px-4 sm:px-6 sp-num text-[#2D3748] whitespace-nowrap">
                                            ¥{plan.extraLessonPrice.toLocaleString()}
                                        </td>
                                        <td className="py-4 px-4 sm:px-6 text-[#475569]">
                                            {plan.transferRule}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="rounded-2xl border border-[#CBE6F0] bg-[#E6F4F9]/80 p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
                        <div className="space-y-1">
                            <p className="font-bold text-[#0E4D64]">60分コースがおすすめの方</p>
                            <p className="text-[#475569] leading-relaxed">
                                お子様の水慣れ・1種目の進級テスト合格など、集中力が持続する時間内で基礎をテンポよく身につけたい場合に適しています。
                            </p>
                        </div>
                        <div className="space-y-1">
                            <p className="font-bold text-[#0E4D64]">90分コースがおすすめの方</p>
                            <p className="text-[#475569] leading-relaxed">
                                大人の泳ぎ直し、複数泳法（クロール＋平泳ぎ等）の同時矯正、2名同時ペア受講など、ウォームアップから反復練習まで余裕を持って進めたい方におすすめです。
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* 4. 単発スポットプラン (bg-white/50) */}
            <section className="bg-white/50 border-b border-[#E2EFF4] py-16 sm:py-24">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-6">
                    <ScrollReveal className="border-b border-[#D6EAF2] pb-3 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                        <div>
                            <p className="sp-num text-xs font-bold tracking-[0.16em] text-[#0E4D64]">
                                04｜SPOT
                            </p>
                            <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748] mt-1">
                                単発スポット（都度利用プラン）
                            </h2>
                        </div>
                        <span className="sp-num text-xs font-medium text-[#475569]">
                            ※単発会員のみシステム管理費 年額¥{PRICING_DATA.spotSystemFeeYearly.toLocaleString()}（税込）
                        </span>
                    </ScrollReveal>

                    {/* スマホ用：単発スポットカード */}
                    <div className="md:hidden space-y-3">
                        {PRICING_DATA.spotPlans.map((spot) => (
                            <div
                                key={spot.id}
                                className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-5 space-y-2.5"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span className="sp-num text-base font-bold text-[#2D3748] whitespace-nowrap">
                                            {spot.durationLabel}
                                        </span>
                                        {spot.isPopular && (
                                            <span className="px-2.5 py-0.5 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-[10px] font-bold whitespace-nowrap">
                                                人気
                                            </span>
                                        )}
                                    </div>
                                    <div className="sp-num text-xl font-bold text-[#0E4D64] whitespace-nowrap shrink-0">
                                        ¥{spot.price.toLocaleString()}
                                        <span className="text-[11px] font-normal text-[#475569] ml-0.5">
                                            （税込）
                                        </span>
                                    </div>
                                </div>
                                <p className="text-xs text-[#475569] leading-relaxed border-t border-[#D6EAF2] pt-2.5">
                                    {spot.description}
                                </p>
                            </div>
                        ))}
                    </div>

                    {/* PC・タブレット用：単発スポットテーブル */}
                    <div className="hidden md:block overflow-x-auto bg-white/94 border border-[#D6EAF2] rounded-2xl">
                        <table className="w-full text-left border-collapse text-xs sm:text-sm">
                            <thead>
                                <tr className="border-b border-[#D6EAF2] bg-[#F4FAFC] text-[#475569]">
                                    <th className="py-3.5 px-4 sm:px-6 font-bold">コース時間</th>
                                    <th className="py-3.5 px-4 sm:px-6 font-bold">1回料金（税込）</th>
                                    <th className="py-3.5 px-4 sm:px-6 font-bold">おすすめの用途</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#D6EAF2]">
                                {PRICING_DATA.spotPlans.map((spot) => (
                                    <tr key={spot.id}>
                                        <td className="py-4 px-4 sm:px-6 font-bold text-[#2D3748]">
                                            <div className="flex items-center gap-2">
                                                <span className="sp-num">{spot.durationLabel}</span>
                                                {spot.isPopular && (
                                                    <span className="px-2.5 py-0.5 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-[10px] font-bold">
                                                        人気
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="py-4 px-4 sm:px-6 sp-num font-bold text-base sm:text-lg text-[#0E4D64] whitespace-nowrap">
                                            ¥{spot.price.toLocaleString()}
                                        </td>
                                        <td className="py-4 px-4 sm:px-6 text-[#475569]">
                                            {spot.description}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="rounded-2xl border border-[#CBE6F0] bg-[#E6F4F9]/80 p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm">
                        <div className="space-y-1">
                            <p className="font-bold text-[#0E4D64]">60分コースがおすすめの方</p>
                            <p className="text-[#475569] leading-relaxed">
                                お子様の水慣れ・1種目の進級テスト合格など、集中力が持続する時間内で基礎をテンポよく身につけたい場合に適しています。
                            </p>
                        </div>
                        <div className="space-y-1">
                            <p className="font-bold text-[#0E4D64]">90分コースがおすすめの方</p>
                            <p className="text-[#475569] leading-relaxed">
                                大人の泳ぎ直し、複数泳法（クロール＋平泳ぎ等）の同時矯正、2名同時ペア受講など、ウォームアップから反復練習まで余裕を持って進めたい方におすすめです。
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* 5. 他社総額比較＆費用内訳・規定 (bg-transparent) */}
            <section className="bg-transparent py-16 sm:py-24">
                <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-12">
                    {/* 他社比較 */}
                    <ScrollReveal className="space-y-4">
                        <h2 className="text-xl sm:text-2xl font-bold text-[#2D3748]">
                            他社出張スクールとの「実質総額」比較
                        </h2>
                        {/* スマホ用：他社実質総額比較カード */}
                        <div className="md:hidden space-y-3">
                            {PRICING_DATA.competitorComparison.map((row) => (
                                <div
                                    key={row.item}
                                    className={`rounded-2xl border p-4 space-y-2.5 ${
                                        row.highlight
                                            ? 'bg-[#F4FAFC] border-[#0E4D64]'
                                            : 'bg-white/94 border-[#D6EAF2]'
                                    }`}
                                >
                                    <div className="text-xs font-bold text-[#2D3748] border-b border-[#D6EAF2] pb-2">
                                        {row.item}
                                    </div>
                                    <div className="rounded-xl bg-[#E6F4F9] border border-[#CBE6F0] px-3.5 py-2.5 flex items-center justify-between gap-2">
                                        <span className="text-xs font-bold text-[#0E4D64]">
                                            Swim Partners
                                        </span>
                                        <span className="sp-num text-sm font-bold text-[#0E4D64] text-right">
                                            {row.self}
                                        </span>
                                    </div>
                                    <dl className="grid grid-cols-2 gap-2 text-xs">
                                        <div className="rounded-xl bg-white border border-[#D6EAF2] px-3 py-2 space-y-0.5">
                                            <dt className="text-[11px] text-[#64748B]">他社A</dt>
                                            <dd className="sp-num font-medium text-[#475569]">
                                                {row.compA}
                                            </dd>
                                        </div>
                                        <div className="rounded-xl bg-white border border-[#D6EAF2] px-3 py-2 space-y-0.5">
                                            <dt className="text-[11px] text-[#64748B]">他社B</dt>
                                            <dd className="sp-num font-medium text-[#475569]">
                                                {row.compB}
                                            </dd>
                                        </div>
                                    </dl>
                                </div>
                            ))}
                        </div>

                        {/* PC・タブレット用：他社比較テーブル */}
                        <div className="hidden md:block overflow-x-auto bg-white/94 border border-[#D6EAF2] rounded-2xl">
                            <table className="w-full text-left border-collapse text-xs sm:text-sm">
                                <thead>
                                    <tr className="border-b border-[#D6EAF2] bg-[#F4FAFC] text-[#475569]">
                                        <th className="py-3.5 px-4 sm:px-6 font-bold">費用項目</th>
                                        <th className="py-3.5 px-4 sm:px-6 font-bold text-[#0E4D64]">
                                            Swim Partners
                                        </th>
                                        <th className="py-3.5 px-4 sm:px-6 font-bold">他社A</th>
                                        <th className="py-3.5 px-4 sm:px-6 font-bold">他社B</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[#D6EAF2]">
                                    {PRICING_DATA.competitorComparison.map((row) => (
                                        <tr
                                            key={row.item}
                                            className={row.highlight ? 'bg-[#F4FAFC] font-bold' : ''}
                                        >
                                            <td className="py-3.5 px-4 sm:px-6 text-[#2D3748]">{row.item}</td>
                                            <td className="py-3.5 px-4 sm:px-6 sp-num font-bold text-[#0E4D64]">
                                                {row.self}
                                            </td>
                                            <td className="py-3.5 px-4 sm:px-6 sp-num text-[#475569]">
                                                {row.compA}
                                            </td>
                                            <td className="py-3.5 px-4 sm:px-6 sp-num text-[#475569]">
                                                {row.compB}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <p className="text-[11px] sm:text-xs text-[#64748B] leading-relaxed">
                            ※2026年時点の公開情報をもとにした当社調べ（一般的な関東圏の出張型水泳個人レッスン主要サービスを基準とした目安比較であり、コース・時期・施設条件により変動します）。
                        </p>
                    </ScrollReveal>

                    {/* 内訳と規定 */}
                    <div className="grid grid-cols-1 md:grid-cols-2 border border-[#D6EAF2] md:divide-x divide-[#D6EAF2] bg-white/94 rounded-2xl overflow-hidden">
                        <div className="p-6 sm:p-8 space-y-4">
                            <h3 className="text-lg font-bold text-[#2D3748]">
                                料金に含まれるもの・別途費用
                            </h3>
                            <div className="space-y-3 text-xs sm:text-sm text-[#475569]">
                                <div>
                                    <p className="font-bold text-[#2D3748] mb-1">【受講料に含まれる費用】</p>
                                    <ul className="list-disc pl-5 space-y-1">
                                        {PRICING_DATA.includedItems.map((item) => (
                                            <li key={item}>{item}</li>
                                        ))}
                                    </ul>
                                </div>
                                <div>
                                    <p className="font-bold text-[#2D3748] mb-1">【別途ご負担いただく費用】</p>
                                    <ul className="list-disc pl-5 space-y-1">
                                        {PRICING_DATA.excludedItems.map((item) => (
                                            <li key={item}>{item}</li>
                                        ))}
                                    </ul>
                                </div>
                                <p className="pt-3 border-t border-[#D6EAF2] font-bold text-[#0E4D64]">
                                    兄弟・ペア特典：{PRICING_DATA.pairDiscountNote}
                                </p>
                            </div>
                        </div>

                        <div className="p-6 sm:p-8 border-t md:border-t-0 border-[#D6EAF2] space-y-4">
                            <h3 className="text-lg font-bold text-[#2D3748]">
                                お支払い・キャンセル・振替規定
                            </h3>
                            <ul className="space-y-2.5 text-xs sm:text-sm text-[#475569] leading-relaxed">
                                {PRICING_DATA.paymentRules.map((rule) => (
                                    <li key={rule} className="flex items-start gap-2">
                                        <span className="text-[#0E4D64] font-bold">•</span>
                                        <span>{rule}</span>
                                    </li>
                                ))}
                                <li className="text-xs text-[#475569] pt-1">
                                    ※レッスン時間には施設の休憩時間・入退水準備時間も含まれます。
                                </li>
                            </ul>
                        </div>
                    </div>

                    {/* 正直比較：向いている人／向いていない人 */}
                    <ScrollReveal className="space-y-6 pt-4">
                        <div className="space-y-2">
                            <p className="text-xs font-bold tracking-[0.2em] text-[#0E4D64] uppercase">
                                FIT &amp; HONEST GUIDE
                            </p>
                            <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                                正直にお伝えします：スイムパートナーズに向いている人・向いていない人
                            </h2>
                            <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                                マンツーマン指導がすべての方に最適とは限りません。お申し込み後のミスマッチを防ぐため、他社・別手段が向いているケースも正直にご案内しています。
                            </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                            <div className="bg-white/94 border border-[#D6EAF2] rounded-2xl p-6 sm:p-8 space-y-4">
                                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-xs font-bold">
                                    スイムパートナーズが向いている方
                                </span>
                                <ul className="space-y-3 text-xs sm:text-sm text-[#475569] leading-relaxed">
                                    <li className="flex items-start gap-2.5">
                                        <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                                        <span>集団スクールで同じ級のまま停滞しているお子様</span>
                                    </li>
                                    <li className="flex items-start gap-2.5">
                                        <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                                        <span>水が怖く、ゼロから優しいペースで始めたい方</span>
                                    </li>
                                    <li className="flex items-start gap-2.5">
                                        <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                                        <span>人目を気にせず息継ぎや25m完泳を目指したい大人初心者の方</span>
                                    </li>
                                    <li className="flex items-start gap-2.5">
                                        <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5" aria-hidden="true" />
                                        <span>入会金・交通費・指名料なしの明朗会計で続けたい方</span>
                                    </li>
                                </ul>
                            </div>

                            <div className="bg-white/94 border border-[#D6EAF2] rounded-2xl p-6 sm:p-8 space-y-4">
                                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#F3F9FB] text-[#475569] border border-[#D6EAF2] text-xs font-bold">
                                    他社・別手段が向いている方
                                </span>
                                <ul className="space-y-3 text-xs sm:text-sm text-[#475569] leading-relaxed">
                                    <li className="flex items-start gap-2.5">
                                        <span className="text-[#64748B] font-bold shrink-0 mt-0.5">•</span>
                                        <span>選手コースや全国大会レベルの競技タイム短縮が最優先の方（競技専門チーム等をご検討ください）</span>
                                    </li>
                                    <li className="flex items-start gap-2.5">
                                        <span className="text-[#64748B] font-bold shrink-0 mt-0.5">•</span>
                                        <span>月額7,000〜8,000円台の集団スクール最安価格を重視される方（大手集団スクールの方が月額費用は抑えられます）</span>
                                    </li>
                                    <li className="flex items-start gap-2.5">
                                        <span className="text-[#64748B] font-bold shrink-0 mt-0.5">•</span>
                                        <span>常設の専用プール・完全貸切レーンでの受講が必須の方（公営温水プール等の活用で明朗会計を実現しています）</span>
                                    </li>
                                </ul>
                            </div>
                        </div>
                    </ScrollReveal>
                </div>
            </section>

            <EnrollmentStepsSection variant="white" />

            <CtaSection pagePath="/course-price" />
        </>
    );
}
