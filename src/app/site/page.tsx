import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import heroKickboardPhoto from '../../../public/images/site/hero/fv-hero-kickboard-wide.jpg';
import { ArrowRight, Check, Plus, Star } from 'lucide-react';
import {
    AREA_SEO_AUDIT_DATA,
    getAllStructuredAreaServedNames,
} from '@/lib/area-seo-audit';
import { getPublishedArticles, getPublishedVoices } from '@/lib/site/cms';
import {
    COACHES,
    FAQ_CATEGORIES,
    SITE_CONFIG,
    buildLineCtaHref,
    type FaqItem,
} from '@/lib/site/site-data';
import { FaqAccordion } from '@/components/site/FaqAccordion';
import { CtaSection } from '@/components/site/CtaSection';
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
    PricingTabsSection,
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
    description:
        '東京・神奈川・千葉・埼玉・大阪のお近くの公営プール・マンション共用プール・ホテルのプールへ出張する水泳個人レッスン（1対1マンツーマン指導）。体験6,000円・入会金0円・交通費込み。子ども（3歳〜）の水苦手克服から大人初心者の泳ぎ直しまで、LINEで簡単予約。',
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

    // SNSのリアルな不安を先回り解消するFAQ（全7問・冒頭1〜2文を結論ファースト化）
    const featuredFaqs: FaqItem[] = [
        {
            question: '水が怖い・集団レッスンを嫌がる子どもや、全く泳げない初心者でも大丈夫ですか？',
            answer:
                'はい、全く問題ございません。スイムパートナーズは完全1対1の初心者専門レッスンのため、無理に顔をつけさせたり厳しく追い込んだりすることは一切ありません。まずは水に慣れるスモールステップから、お子様や大人のペースに寄り添って伴走します。',
        },
        {
            question: '担当コーチの性別や人柄が不安です。女性コーチの希望や交代相談はできますか？',
            answer:
                'はい、女性コーチのご希望や万が一のコーチ交代のご相談も承っております。在籍コーチは「穏やかで論理的・丁寧な指導」を徹底しており、公式LINEから事前のご希望や受講後の変更相談もいつでも可能です。',
        },
        {
            question: 'レッスン料金以外に追加費用（交通費・入会金・年会費）はかかりますか？',
            answer:
                '入会金・年会費は0円で、担当コーチの出張交通費および通常の施設利用料もレッスン料金に含まれています。受講者様ご自身のプール入場料（300〜600円程度）と、単発スポット会員のみシステム管理費（年額3,300円・税込）を別途ご負担いただく明朗会計です（※コーチ施設利用料が1,000円を超える施設のみ超過分実費）。',
        },
        {
            question: '公共のプールで個人レッスンを受けてもマナーやルール上問題ありませんか？',
            answer:
                'はい、各施設のルールを遵守し安全とマナーに配慮して実施しております。お近くの公営プールやご指定の施設ごとに定められた個人指導・同伴利用の許可基準を確認したうえで、周囲の利用者様の妨げにならないよう配慮して指導を行います。また、ご自宅のマンション共用プールやホテルのプールへの出張も、管理規約・施設規定で外部コーチの同伴利用が許可されている範囲にて対応しております。',
        },
        {
            question: '体験レッスン当日の持ち物は何が必要ですか？',
            answer:
                '水着・スイムキャップ・ゴーグル・タオル、およびご自身のプール入場料をご持参ください。お近くの公営プールの多くでスイムキャップ着用が必須となっておりますので、お忘れのないようご準備ください。',
        },
        {
            question: '体験レッスン後に強引な勧誘や営業はありませんか？',
            answer:
                '体験後の強引な勧誘や営業は一切行っておりません。まずは60分の体験レッスンでコーチとの相性や指導の分かりやすさをお確かめいただき、ご納得いただけた場合のみ継続プランをご案内いたします。',
        },
        {
            question: '急な予定変更や体調不良でキャンセル・振替できますか？',
            answer: `はい、${FAQ_CATEGORIES[2].items[1].answer}`,
        },
    ];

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
                        name: '初回限定 体験レッスン（60分）',
                        price: 6000,
                        priceCurrency: 'JPY',
                    },
                    {
                        '@type': 'Offer',
                        name: '単発スポットレッスン（60分）',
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
        pos: 'hero',
        page: '/',
    });
    const lineApplyServiceHref = buildLineCtaHref({
        type: 'apply',
        pos: 'service',
        page: '/',
    });
    const lineApplyPricingHref = buildLineCtaHref({
        type: 'apply',
        pos: 'pricing',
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
            desc: '入会金・年会費は0円。体験前のエリア相談や日程調整、キャンセル・振替のご連絡まで、すべて普段お使いの公式LINEだけで完結します。体験後の強引な勧誘も一切ありません。',
            illustration: <FeatureLineIllustration className="w-full max-w-[260px] h-auto" />,
        },
    ];

    const marqueeWords = Array.from({ length: 8 });

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredDataJsonLd) }}
            />
            <OpeningDiveIntro />

            {/* 1. ファーストビュー：全面写真シネマティック構成＋分かりやすい体験申込CTA（単一H1・スマホ最優先） */}
            <section className="relative min-h-[680px] h-[100svh] max-h-[940px] w-full overflow-hidden flex flex-col justify-between border-b border-[#D6EAF2] bg-[#0B394F]">
                {/* フルブリード背景写真（静的インポート＋LCP最優先プリロード） */}
                <div className="absolute inset-0 pointer-events-none select-none">
                    <Image
                        src={heroKickboardPhoto}
                        alt="ビート板を持ってプールで笑顔で泳ぐ子ども（スイムパートナーズの水泳個人レッスンイメージ）"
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
                <div className="relative z-10 flex-1 flex items-center w-full max-w-6xl mx-auto px-5 sm:px-8 pt-20 sm:pt-24 lg:pt-24 pb-4">
                    <div className="w-full grid grid-cols-1 lg:grid-cols-12 items-center gap-y-4 lg:gap-y-0">
                        {/* Block A：純白モノクロ版公式ロゴ＋サービス属性（PC左） */}
                        <div className="lg:col-span-4 lg:col-start-1 text-center lg:text-left space-y-2 drop-shadow-[0_2px_12px_rgba(4,22,34,0.48)]">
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
                                    className="h-10 sm:h-11 lg:h-12 xl:h-[52px] w-auto object-contain"
                                />
                            </div>
                            <p className="pt-0.5 text-[11px] sm:text-xs font-medium tracking-[0.12em] text-white/90">
                                東京・関東・大阪 出張マンツーマン
                            </p>
                        </div>

                        {/* Block B：主役日本語キャッチコピー＋リード文（PC右：中央4列は子どもの笑顔用に空ける） */}
                        <div className="lg:col-span-4 lg:col-start-9 text-center lg:text-left space-y-2.5 drop-shadow-[0_2px_14px_rgba(4,22,34,0.52)]">
                            <h1 className="text-[24px] sm:text-[30px] lg:text-[30px] xl:text-[34px] font-bold leading-[1.58] tracking-[0.06em] text-white">
                                「泳げる楽しさ」が、
                                <br />
                                ここから始まる。
                                <span className="sr-only">
                                    ｜東京・関東・大阪の初心者専門・出張マンツーマン水泳個人レッスン「スイムパートナーズ」
                                </span>
                            </h1>
                            <p className="text-[12.5px] sm:text-sm text-white/95 leading-[1.75] tracking-[0.04em]">
                                水が苦手でも、自分のペースで。
                                <br className="hidden sm:inline" />
                                お近くのプールへ専任コーチが伺います。
                            </p>
                        </div>

                        {/* Block C：分かりやすい2大体験申込ボタン＋安心マイクロコピー */}
                        <div className="lg:col-span-12 mt-4 sm:mt-7 lg:mt-14 flex flex-col items-center text-center">
                            <div className="w-full max-w-[340px] sm:max-w-none flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4">
                                <a
                                    href={lineApplyHeroHref}
                                    target="_blank"
                                    rel="nofollow noopener noreferrer"
                                    className="group w-full sm:w-auto min-h-[54px] px-7 sm:px-8 py-3.5 rounded-full bg-[#06C755] hover:bg-[#05B34C] active:scale-[0.99] text-white text-sm sm:text-[15px] font-bold whitespace-nowrap inline-flex items-center justify-center gap-2.5 ring-2 ring-white/45 shadow-[0_10px_28px_rgba(6,199,85,0.4)] transition-all duration-200"
                                >
                                    <LineIcon className="w-4 h-4 shrink-0" />
                                    <span>LINEで体験予約・相談</span>
                                    <ArrowRight
                                        className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                        aria-hidden="true"
                                    />
                                </a>

                                <Link
                                    href="/trial"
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
                                初回体験 6,000円（60分）／入会金0円／強引な勧誘なし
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

            {/* 1.5 FV直下セクション区切り：SWIM PARTNERS 無限ループマーキー帯 */}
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

            {/* 1.8 AIO向け 要点サマリー（既存カードデザインに馴染ませた事実要約） */}
            <section
                aria-label="スイムパートナーズ 要点サマリー"
                className="relative z-10 py-6 sm:py-9 bg-transparent border-b border-[#CBE6F0]/80"
            >
                <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                    <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-7 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#D6EAF2]">
                            <span className="text-[11px] font-bold tracking-widest uppercase text-[#0E4D64]">
                                Summary
                            </span>
                            <span className="text-xs font-bold text-[#2D3748]">
                                スイムパートナーズ サービス概要
                            </span>
                        </div>
                        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 text-xs sm:text-[13px] leading-relaxed">
                            <div className="space-y-1">
                                <dt className="font-bold text-[#0E4D64]">サービス概要</dt>
                                <dd className="text-[#475569]">
                                    ご自宅・職場から通いやすいお近くの公営プール・マンション共用プール・ホテルのプール等（※施設規約の範囲内）へプロコーチが出張する1対1の水泳個人レッスン（3歳〜大人まで対応）
                                </dd>
                            </div>
                            <div className="space-y-1 sm:border-l sm:border-[#D6EAF2] sm:pl-5">
                                <dt className="font-bold text-[#0E4D64]">対応エリア</dt>
                                <dd className="text-[#475569]">
                                    東京・神奈川・千葉・埼玉・大阪（全{AREA_SEO_AUDIT_DATA.length}エリアへ出張対応）
                                </dd>
                            </div>
                            <div className="space-y-1 lg:border-l lg:border-[#D6EAF2] lg:pl-5">
                                <dt className="font-bold text-[#0E4D64]">料金</dt>
                                <dd className="sp-num text-[#475569]">
                                    体験レッスン6,000円／通常単発10,000円／月4回プラン9,000円（月36,000円）。コーチ交通費・通常施設利用料込み、入会金・年会費0円（※単発会員のみシステム管理費 年3,300円）
                                </dd>
                            </div>
                            <div className="space-y-1 sm:border-l sm:border-[#D6EAF2] sm:pl-5">
                                <dt className="font-bold text-[#0E4D64]">受講の流れ</dt>
                                <dd className="text-[#475569]">
                                    公式LINEで希望エリアと日時を送るだけ。体験後の強引な勧誘なし
                                </dd>
                            </div>
                        </dl>

                        {/* ファーストビュー直下の対応エリア・クイック確認アコーディオン */}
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
                    </div>
                </div>
            </section>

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

                    <div className="text-center pt-2 space-y-2.5">
                        <a
                            href={lineApplyServiceHref}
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

            {/* 5. 利用者の声 Voice (bg-transparent)：信頼証明を料金前に配置・モバイル操作ドット付き */}
            <section id="voice" className="py-14 sm:py-24 lg:py-32 bg-transparent border-b border-[#CBE6F0]/80 scroll-mt-20">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 sm:space-y-10">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                        <ScrollReveal className="space-y-2">
                            <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                                Voice
                            </p>
                            <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                                レッスンを受講された方の声
                            </h2>
                            <p className="text-xs sm:text-sm text-[#475569]">
                                実際にご受講いただいたお客様からお寄せいただいた感想です。
                            </p>
                        </ScrollReveal>
                        <Link
                            href="/voices"
                            className="group inline-flex items-center gap-1.5 py-1 text-sm font-bold text-[#0E4D64] hover:text-[#2D3748] shrink-0"
                        >
                            <span>利用者の声一覧を見る</span>
                            <ArrowRight
                                className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </Link>
                    </div>

                    <SwipeCarousel
                        itemCount={topVoices.length}
                        label="利用者の声"
                        desktopGridClassName="md:grid-cols-3 md:gap-6"
                        swipeHint="左右にスワイプ、または矢印・ドットで他の感想をご覧いただけます"
                    >
                        {topVoices.map((voice) => (
                            <Link
                                key={voice.slug}
                                href={`/voices/${voice.slug}`}
                                className="group snap-center shrink-0 w-[85vw] max-w-[330px] md:w-auto md:max-w-none bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-7 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col justify-between gap-5"
                            >
                                <div className="space-y-3.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <span className="px-2.5 sm:px-3 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-[11px] sm:text-xs font-bold whitespace-nowrap">
                                            {voice.customerLabel}
                                        </span>
                                        <div
                                            className="flex items-center gap-0.5 text-[#0E4D64]"
                                            aria-label={`評価 ${voice.rating} / 5`}
                                        >
                                            {Array.from({ length: voice.rating }).map((_, idx) => (
                                                <Star key={idx} className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                                            ))}
                                        </div>
                                    </div>
                                    <h3 className="text-base sm:text-lg font-bold text-[#2D3748] group-hover:text-[#0E4D64] transition-colors leading-snug">
                                        「{voice.title}」
                                    </h3>
                                    <p className="text-xs sm:text-sm text-[#475569] leading-relaxed line-clamp-4">
                                        {voice.summary}
                                    </p>
                                </div>
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0E4D64] pt-3 border-t border-[#D6EAF2]">
                                    <span>体験談を詳しく読む</span>
                                    <ArrowRight
                                        className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                        aria-hidden="true"
                                    />
                                </span>
                            </Link>
                        ))}
                    </SwipeCarousel>
                </div>
            </section>

            {/* 6. 料金プラン Pricing (bg-white/50) */}
            <section id="pricing" className="py-14 sm:py-24 lg:py-32 bg-white/50 border-b border-[#E2EFF4] scroll-mt-20">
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
                                <h3 className="text-lg sm:text-2xl font-bold text-[#2D3748]">
                                    初回限定 体験レッスン
                                    <span className="whitespace-nowrap">
                                        （<span className="sp-num">60</span>分）
                                    </span>
                                </h3>
                                <p className="text-xs sm:text-sm text-[#475569]">
                                    レベルチェック・目標設定・フォーム指導すべて込み ／ コーチ交通費込み
                                </p>
                            </div>
                            <div className="flex flex-col sm:flex-row sm:items-center gap-4 shrink-0">
                                <div className="md:text-right">
                                    <span className="sp-num text-3xl sm:text-4xl font-bold text-[#0E4D64]">
                                        ¥{SITE_CONFIG.trialPrice.toLocaleString()}
                                    </span>
                                    <span className="text-xs text-[#475569] ml-1">（税込）</span>
                                </div>
                                <a
                                    href={lineApplyPricingHref}
                                    target="_blank"
                                    rel="nofollow noopener noreferrer"
                                    className="group px-6 py-3.5 rounded-full bg-[#05A847] hover:bg-[#04913D] text-white text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors duration-200"
                                >
                                    <LineIcon className="w-4 h-4" />
                                    <span>体験を相談・予約</span>
                                    <ArrowRight
                                        className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                        aria-hidden="true"
                                    />
                                </a>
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
                                入会金・年会費は<strong className="text-[#2D3748]">0円</strong>です（※単発スポット会員のみ、システム管理費として年額<span className="sp-num">3,300</span>円を別途申し受けます）。
                            </li>
                            <li>
                                受講者様ご自身のプール入場料（公営プールの場合 <span className="sp-num">300〜600</span>円程度）は施設窓口にて別途ご負担ください。
                            </li>
                            <li>
                                担当コーチの出張交通費および通常の施設利用料は原則レッスン料に含まれています（※施設利用料が<span className="sp-num">1,000</span>円を超える施設のみ超過分実費）。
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
                            難しい手続きや事前の入会契約は不要。LINEひとつで体験当日の待ち合わせまでスムーズにご案内します。
                        </p>
                    </ScrollReveal>

                    <EnrollmentStepsFlow />
                </div>
            </section>

            {/* 8. よくあるご質問 FAQ (bg-white/50) */}
            <section id="faq" className="py-14 sm:py-24 lg:py-32 bg-white/50 border-b border-[#E2EFF4] scroll-mt-20">
                <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-8">
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                        <ScrollReveal className="space-y-2">
                            <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                                FAQ
                            </p>
                            <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                                よくあるご質問
                            </h2>
                        </ScrollReveal>
                        <Link
                            href="/faq"
                            className="group inline-flex items-center gap-1.5 text-sm font-bold text-[#0E4D64] hover:text-[#2D3748] shrink-0"
                        >
                            <span className="sp-num">
                                全{FAQ_CATEGORIES.reduce((s, c) => s + c.items.length, 0)}件のQ&amp;Aを見る
                            </span>
                            <ArrowRight
                                className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                aria-hidden="true"
                            />
                        </Link>
                    </div>

                    <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] px-4 sm:px-6">
                        <FaqAccordion items={featuredFaqs} idPrefix="home-faq" />
                    </div>
                </div>
            </section>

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
            <CtaSection pagePath="/" />
        </>
    );
}
