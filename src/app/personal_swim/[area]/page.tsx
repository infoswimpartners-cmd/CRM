import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import heroKickboardPhoto from '../../../../public/images/site/hero/fv-hero-kickboard-wide.jpg';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import {
    CheckCircle2,
    MapPin,
    ArrowRight,
    Waves,
    ChevronRight,
    Check,
    Star,
    TrainFront,
} from 'lucide-react';
import {
    AREA_SEO_AUDIT_DATA,
    getAreaBySlugOrId,
    getAllAreaStaticParams,
    getOfficialMunicipalityNames,
    containsConcretePoolName,
} from '@/lib/area-seo-audit';
import { getPublishedArticles, getPublishedVoices } from '@/lib/site/cms';
import { getOptimizedAreaProfile, type CourseKey } from '@/lib/site/area-lp-optimizer';
import { PRICING_DATA, SITE_CONFIG, buildLineCtaHref } from '@/lib/site/site-data';
import { FaqAccordion } from '@/components/site/FaqAccordion';
import { CtaSection } from '@/components/site/CtaSection';
import { LineIcon } from '@/components/site/SiteMotion';

export const revalidate = 3600;

interface PageProps {
    params: Promise<{
        area: string;
    }>;
}

/**
 * 静的生成対象のパラメータ一覧を生成（全商圏スラッグ・ID対応）
 */
export async function generateStaticParams() {
    return getAllAreaStaticParams();
}

/**
 * 最寄駅ベースのSEO最適化メタデータを生成（具体的プール施設名は非掲載）
 */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { area } = await params;
    const areaData = getAreaBySlugOrId(area);

    if (!areaData) {
        return {
            title: '水泳個人レッスン・マンツーマン指導｜スイムパートナーズ',
            description: 'お近くの公営温水プールやご指定の施設への出張専門・水泳個人レッスン指導のスイムパートナーズ。',
        };
    }

    const cleanAreaName = areaData.areaName.split('（')[0];
    const topStationsText = areaData.nearestStations
        .slice(0, 3)
        .map((s) => s.stationName.split('・')[0])
        .join('・');

    const title = `${cleanAreaName}（${topStationsText}）の水泳個人レッスン・マンツーマン指導｜スイムパートナーズ`;
    const description = `${cleanAreaName}（${topStationsText}周辺）のお近くの公営プール・マンション共用プール・ホテルのプール等へ出張する1対1の水泳個人レッスン。体験6,000円・入会金0円・交通費込み。クロール・息継ぎ・25m完泳・進級対策から大人初心者までLINEで簡単予約。`;

    const canonicalPath = `/personal_swim/${areaData.slug}`;

    return {
        title,
        description,
        keywords: [
            `水泳 個人レッスン ${cleanAreaName}`,
            `水泳 マンツーマン ${cleanAreaName}`,
            `スイミング 個人指導 ${cleanAreaName}`,
            `マンションプール 出張 水泳 ${cleanAreaName}`,
            'ホテルプール 水泳 個人レッスン',
            ...areaData.nearestStations.map((s) => `水泳 個人レッスン ${s.stationName.split('・')[0]}`),
            'スイムパートナーズ',
            'Swim Partners',
        ],
        alternates: {
            canonical: `${SITE_CONFIG.siteUrl}${canonicalPath}`,
        },
        openGraph: {
            title,
            description,
            url: `${SITE_CONFIG.siteUrl}${canonicalPath}`,
            siteName: 'Swim Partners (スイムパートナーズ)',
            locale: 'ja_JP',
            type: 'website',
            images: [
                {
                    url: `${SITE_CONFIG.siteUrl}${SITE_CONFIG.ogImagePath}`,
                    width: 1152,
                    height: 864,
                    alt: title,
                },
            ],
        },
        twitter: {
            card: 'summary_large_image',
            title,
            description,
            images: [`${SITE_CONFIG.siteUrl}${SITE_CONFIG.ogImagePath}`],
        },
    };
}

/**
 * エリア専用LP（実データ最適化・最寄駅ベースコンプライアンス準拠）
 */
export default async function AreaPersonalSwimPage({ params }: PageProps) {
    const { area } = await params;
    const areaData = getAreaBySlugOrId(area);

    if (!areaData) {
        notFound();
    }

    const [profile, voices, allArticles] = await Promise.all([
        getOptimizedAreaProfile(areaData),
        getPublishedVoices(),
        getPublishedArticles({ limit: 16 }),
    ]);

    const cleanAreaName = areaData.areaName.split('（')[0];
    const stationSummaryText = profile.featuredStations
        .slice(0, 4)
        .map((s) => s.stationName.split('・')[0])
        .join('・');
    const primaryStation = profile.featuredStations[0]?.stationName.split('・')[0] || cleanAreaName;
    const primaryStationsShort = profile.featuredStations
        .slice(0, 2)
        .map((s) => s.stationName.split('・')[0])
        .join('・');
    const marqueeWords = Array.from({ length: 8 });

    const buildTrialHref = (stationLabel?: string) => {
        const q = new URLSearchParams({
            area: areaData.slug,
            ...(stationLabel ? { station: stationLabel } : {}),
            utm_source: 'site',
            utm_medium: 'area_lp',
            utm_campaign: areaData.slug,
        });
        return `/trial?${q.toString()}`;
    };

    const trialBookingUrl = buildTrialHref(primaryStation);
    const lineHeroHref = buildLineCtaHref({
        type: 'apply',
        pos: 'hero',
        page: `/personal_swim/${areaData.slug}`,
    });

    // エリアの傾向（大人重視 vs キッズ進級重視）に合わせて体験談を優先選出
    const sortedVoices = [...voices]
        .sort((a, b) => {
            if (profile.audienceSegment === 'adult_focus') {
                return (b.category === 'adult' ? 1 : 0) - (a.category === 'adult' ? 1 : 0);
            }
            return (b.category === 'junior' ? 1 : 0) - (a.category === 'junior' ? 1 : 0);
        })
        .slice(0, 3);

    // エリアの主要お悩みタグに合う関連記事を最大3件選出（具体施設名ゼロを保証）
    const concernTags = new Set(profile.topConcerns.map((c) => c.targetTag));
    const relatedArticles = allArticles
        .filter((art) => containsConcretePoolName(`${art.title} ${art.excerpt}`).length === 0)
        .sort((a, b) => {
            const aMatch = a.tags.some((t) => concernTags.has(t)) ? 1 : 0;
            const bMatch = b.tags.some((t) => concernTags.has(t)) ? 1 : 0;
            return bMatch - aMatch;
        })
        .slice(0, 3);

    // エリア向けFAQ（ページ表示とJSON-LDを100%一致させる）
    const areaFaqItems = [
        {
            question: `${cleanAreaName}ではどのプールでレッスンを受講できますか？`,
            answer: `${stationSummaryText}など、ご自宅や職場から通いやすい最寄駅周辺のお近くの公営温水プールに加え、管理規約・施設規定で外部コーチの同伴利用が許可されているマンション共用プールやホテルのプールへの出張にも対応しています（※コーチ施設利用料が1,000円を超える場合は超過分実費）。施設ごとの利用規約や周囲の利用者様へのマナーを厳守し、安全にレッスンを実施しています（※具体的な公営施設名は施設規定への配慮から公開Webページ上では非掲載とし、お申し込み・ご相談時に個別にご案内しております）。`,
        },
        {
            question: '顔つけが苦手で水が怖い子どもや、全く泳げない大人でも大丈夫でしょうか？',
            answer:
                'はい、水慣れから大歓迎です。水恐怖症の克服や大人の初心者指導を得意とする専任コーチが、足がつく安心な環境で無理強いせず、お一人おひとりのペースに寄り添ってステップバイステップで伴走します。',
        },
        {
            question: 'レッスン料金以外にコーチの交通費や高額な追加費用はかかりますか？',
            answer: `いいえ、入会金・年会費は0円（単発スポット会員のみシステム管理費 年3,300円）で、担当コーチの出張交通費および通常の施設利用料も原則レッスン料に含まれています。ご自身のプール入場料（公営プールの場合 300〜600円程度）のみ窓口にてご負担ください。`,
        },
        {
            question: '大手スイミングスクールで進級テストに合格できず悩んでいます。',
            answer:
                '1対1の60分間集中指導により、最短1〜数回での進級テスト合格・25m完泳も十分可能です。集団スクールでは順番待ちで実際に泳ぐ時間が数分になりがちですが、マンツーマンなら改善点だけをピンポイントで反復修正できます。',
        },
        {
            question: '予約後の日程変更やキャンセルはできますか？',
            answer:
                'はい、前日正午（12:00）までのご連絡であれば手数料無料で翌月末までの別日へ振替が可能です。お子様の急な発熱やご予定の変更にも柔軟に対応いたします。',
        },
        {
            question: 'レッスン中の動画撮影や動画カルテの送付はありますか？',
            answer:
                '通常の公営プールでのレッスンでは、施設規約上カメラ・スマートフォンでの撮影が禁止されているため、動画カルテの標準付帯はありません。専任コーチが1対1で実演とわかりやすい言語解説によりフォーム改善を行います。なお、撮影可能なプール施設をオプションとしてご利用いただく場合に限り、動画撮影によるフォーム確認に対応可能です（ご希望の方は事前に公式LINEよりご相談ください）。',
        },
        ...profile.extraFaqs,
    ];

    // 構造化データ（JSON-LD）用の正式自治体名＆最寄駅エリアリスト
    const officialMunicipalities = getOfficialMunicipalityNames(areaData);
    const structuredAreaServed = [
        ...officialMunicipalities.map((name) => ({
            '@type': 'AdministrativeArea',
            name,
        })),
        ...profile.featuredStations.map((st) => ({
            '@type': 'Place',
            name: `${st.stationName}周辺`,
        })),
    ];

    // 構造化データ（JSON-LD）: SportsClub + Service + FAQPage + BreadcrumbList
    const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'SportsClub',
                '@id': `${SITE_CONFIG.siteUrl}/personal_swim/${areaData.slug}#club`,
                name: `スイムパートナーズ（Swim Partners）${cleanAreaName} 出張水泳個人レッスン`,
                description: `${cleanAreaName}（${stationSummaryText}周辺）のお近くの公営温水プール・マンション共用プール・ホテルのプール等へ出張する完全マンツーマン水泳個人指導スクール。`,
                url: `${SITE_CONFIG.siteUrl}/personal_swim/${areaData.slug}`,
                logo: `${SITE_CONFIG.siteUrl}/logo_wide.png`,
                image: `${SITE_CONFIG.siteUrl}${SITE_CONFIG.ogImagePath}`,
                priceRange: '¥6,000〜',
                sameAs: [SITE_CONFIG.instagramUrl, SITE_CONFIG.lineUrl],
                address: {
                    '@type': 'PostalAddress',
                    addressRegion: areaData.prefectureJa,
                    addressLocality: officialMunicipalities[0] || cleanAreaName,
                    addressCountry: 'JP',
                },
                areaServed: structuredAreaServed,
            },
            {
                '@type': 'Service',
                '@id': `${SITE_CONFIG.siteUrl}/personal_swim/${areaData.slug}#service`,
                name: `${cleanAreaName}の出張水泳個人レッスン（マンツーマン指導）`,
                serviceType: '出張型マンツーマン水泳個人レッスン（公営温水プール・マンション共用プール・ホテルプール対応）',
                description: `${cleanAreaName}（${stationSummaryText}周辺）へ専任プロコーチが出張する1対1の水泳個人レッスン。公営プール・マンション共用プール・ホテルのプールに対応（3歳〜大人・初心者歓迎）。`,
                provider: {
                    '@id': `${SITE_CONFIG.siteUrl}/personal_swim/${areaData.slug}#club`,
                },
                areaServed: structuredAreaServed,
                offers: [
                    {
                        '@type': 'Offer',
                        name: '初回限定 体験レッスン（60分）',
                        price: 6000,
                        priceCurrency: 'JPY',
                    },
                    {
                        '@type': 'Offer',
                        name: '通常単発レッスン（60分）',
                        price: 10000,
                        priceCurrency: 'JPY',
                    },
                    {
                        '@type': 'Offer',
                        name: '月4回プラン（60分）',
                        price: 36000,
                        priceCurrency: 'JPY',
                    },
                ],
            },
            {
                '@type': 'FAQPage',
                '@id': `${SITE_CONFIG.siteUrl}/personal_swim/${areaData.slug}#faq`,
                mainEntity: areaFaqItems.map((item) => ({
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
                itemListElement: [
                    {
                        '@type': 'ListItem',
                        position: 1,
                        name: 'ホーム',
                        item: `${SITE_CONFIG.siteUrl}/`,
                    },
                    {
                        '@type': 'ListItem',
                        position: 2,
                        name: `${cleanAreaName}の水泳個人レッスン`,
                        item: `${SITE_CONFIG.siteUrl}/personal_swim/${areaData.slug}`,
                    },
                ],
            },
        ],
    };

    const courseDefinitions: Record<
        CourseKey,
        {
            eyebrow: string;
            title: string;
            badge?: string;
            desc: string;
            bullets: string[];
            ctaLabel: string;
            highlighted?: boolean;
        }
    > = {
        kids: {
            eyebrow: 'Kids & Elementary',
            title: '幼児・小学生（水慣れ〜25m完泳）',
            desc: '顔つけや水が怖いお子様も安心。恐怖心を優しく解きほぐしながら、正しいキック・呼吸法・クロール25m完泳までを最短ルートで導きます。',
            bullets: ['顔つけ・バブリング・浮き身', 'バタ足・板キック・呼吸動作', 'クロール・背泳ぎ25m完泳'],
            ctaLabel: '水慣れ・25m体験を申し込む',
        },
        junior: {
            eyebrow: 'Junior Improvement',
            title: 'スイミング進級対策（4泳法・フォーム改善）',
            badge: '一番人気',
            desc: '集団スクールで同じ級で止まってしまう原因を60分間マンツーマンで解明。平泳ぎ・バタフライの習得や進級テスト合格を後押しします。',
            bullets: ['スクールの進級テスト合格対策', '平泳ぎのキック・あおり足矯正', 'ご兄弟・親子2名同時（2人目半額）対応'],
            ctaLabel: '進級対策の体験を申し込む',
            highlighted: true,
        },
        adult: {
            eyebrow: 'Adult & Beginners',
            title: '大人・シニア水泳（初心者・泳ぎ直し）',
            desc: '「グループレッスンは恥ずかしい」「息継ぎが続かず25m泳げない」大人の方へ。周囲の目を気にせず基礎から楽に泳げるフォームを身につけます。',
            bullets: ['水への恐怖心解消・足がつく安心指導', '息切れしないクロール息継ぎ習得', '肩・腰に負担をかけない省エネ泳法'],
            ctaLabel: '大人向け体験を申し込む',
        },
    };

    return (
        <>
            {/* 構造化データ（JSON-LD） */}
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />

            {/* 1. ファーストビュー：トップページ準拠・全面写真シネマティック構成＋分かりやすい体験申込CTA（単一H1・スマホ最優先） */}
            <section className="relative min-h-[680px] h-[100svh] max-h-[940px] w-full overflow-hidden flex flex-col justify-between border-b border-[#D6EAF2] bg-[#0B394F]">
                {/* フルブリード背景写真（静的インポート＋LCP最優先プリロード） */}
                <div className="absolute inset-0 pointer-events-none select-none">
                    <Image
                        src={heroKickboardPhoto}
                        alt={`${cleanAreaName}の水泳個人レッスンイメージ（ビート板を持って笑顔で泳ぐ子ども）`}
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
                        {/* Block A：純白モノクロ版公式ロゴ＋エリア・主要駅属性（PC左） */}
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
                            <p className="pt-0.5 text-[11px] sm:text-xs font-medium tracking-[0.1em] text-white/90 leading-relaxed">
                                <span className="inline-flex items-center gap-1 align-middle">
                                    <MapPin className="w-3.5 h-3.5 shrink-0 text-[#A5D8E8]" aria-hidden="true" />
                                    <span>{cleanAreaName} 出張マンツーマン</span>
                                </span>
                                <span className="block mt-0.5 text-[10.5px] sm:text-[11px] text-white/80">
                                    {primaryStationsShort}周辺のお近くのプールへ出張
                                </span>
                            </p>
                        </div>

                        {/* Block B：主役日本語キャッチコピー＋リード文（PC右：中央4列は子どもの笑顔用に空ける） */}
                        <div className="lg:col-span-4 lg:col-start-9 text-center lg:text-left space-y-2.5 drop-shadow-[0_2px_14px_rgba(4,22,34,0.52)]">
                            <h1 className="text-[21px] sm:text-[26px] lg:text-[24px] xl:text-[28px] font-bold leading-[1.52] tracking-[0.04em] text-white">
                                <span className="block text-[15px] sm:text-[18px] lg:text-[16px] xl:text-[18px] font-bold text-[#CBEFF9] tracking-[0.06em] mb-0.5">
                                    {cleanAreaName}の
                                </span>
                                水泳個人レッスン・
                                <br />
                                マンツーマン指導
                                <span className="sr-only">
                                    ｜スイムパートナーズ（{stationSummaryText}周辺）
                                </span>
                            </h1>
                            <p className="text-[12.5px] sm:text-sm text-white/95 leading-[1.75] tracking-[0.04em]">
                                水が苦手でも、自分のペースで。
                                <br />
                                お近くのプールへ専任コーチが伺います。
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
                                    <span>LINEで体験予約・相談</span>
                                    <ArrowRight
                                        className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200"
                                        aria-hidden="true"
                                    />
                                </a>

                                <Link
                                    href={trialBookingUrl}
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

            {/* 1.5. AIO要点サマリー (bg-transparent) */}
            <section aria-label={`${cleanAreaName}のサービス要点`} className="py-6 sm:py-8 bg-transparent border-b border-[#CBE6F0]/80">
                <div className="max-w-5xl mx-auto px-4">
                    <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-7 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#D6EAF2]">
                            <span className="text-[11px] font-bold tracking-widest uppercase text-[#0E4D64]">
                                Area Summary
                            </span>
                            <span className="text-xs font-bold text-[#2D3748]">
                                {cleanAreaName} 出張レッスン概要
                            </span>
                        </div>
                        <p className="text-xs sm:text-[13px] text-[#475569] leading-relaxed">
                            {profile.heroLeadCopy}
                        </p>
                        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 text-xs sm:text-[13px] leading-relaxed">
                            <div className="space-y-1">
                                <dt className="font-bold text-[#0E4D64]">対応形態</dt>
                                <dd className="text-[#475569]">
                                    3歳のお子様から大人・初心者まで対応する完全1対1の出張水泳レッスン（2名同時受講は2人目半額）
                                </dd>
                            </div>
                            <div className="space-y-1 sm:border-l sm:border-[#D6EAF2] sm:pl-5">
                                <dt className="font-bold text-[#0E4D64]">主な対応最寄駅・施設</dt>
                                <dd className="text-[#475569]">
                                    {stationSummaryText}周辺のお近くの公営温水プールや、マンション共用プール・ホテルのプール等のご指定施設（※規約上同伴許可のある施設）
                                </dd>
                            </div>
                            <div className="space-y-1 lg:border-l lg:border-[#D6EAF2] lg:pl-5">
                                <dt className="font-bold text-[#0E4D64]">料金体系</dt>
                                <dd className="sp-num text-[#475569]">
                                    体験6,000円／通常単発10,000円／月4回プラン 1回9,000円〜。入会金0円・交通費込み（※単発のみ年額3,300円）
                                </dd>
                            </div>
                            <div className="space-y-1 sm:border-l sm:border-[#D6EAF2] sm:pl-5">
                                <dt className="font-bold text-[#0E4D64]">ご予約・ご相談</dt>
                                <dd className="text-[#475569]">
                                    公式LINEまたはWeb申込フォームで最寄駅と希望日時を送るだけ
                                </dd>
                            </div>
                        </dl>
                    </div>
                </div>
            </section>

            {/* 2. 出張対応の最寄駅エリアセクション（具体プール名は非掲載） */}
            <section id="stations" className="py-14 sm:py-20 bg-white/50 border-b border-[#E2EFF4] scroll-mt-20">
                <div className="max-w-5xl mx-auto px-4">
                    <div className="text-center max-w-3xl mx-auto mb-10 space-y-3">
                        <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                            Nearest Stations
                        </p>
                        <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                            {cleanAreaName}内の出張対応 最寄駅エリア
                        </h2>
                        <p className="text-sm sm:text-base text-[#475569] leading-[1.85]">
                            ご自宅や学校・職場から通いやすい駅周辺のお近くの公営プールや、マンション共用プール・ホテルのプール等のご指定施設へ伺います。
                            <br className="hidden sm:inline" />
                            ご希望の最寄駅を選んでそのまま体験レッスンをご予約いただけます。
                        </p>
                    </div>

                    {/* 最寄駅カードグリッド */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 mb-8">
                        {profile.featuredStations.map((station, idx) => {
                            const primaryName = station.stationName.split('・')[0];
                            return (
                                <div
                                    key={idx}
                                    className="p-6 rounded-2xl bg-white/94 border border-[#D6EAF2] hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col justify-between gap-4"
                                >
                                    <div className="space-y-3">
                                        <div className="flex items-start justify-between gap-2">
                                            <h3 className="text-base sm:text-lg font-bold text-[#2D3748] flex items-center gap-1.5">
                                                <TrainFront className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                                                <span>{station.stationName}</span>
                                            </h3>
                                            <span className="shrink-0 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#E6F4F9] text-[#0E4D64] border border-[#CBE6F0]">
                                                出張対応
                                            </span>
                                        </div>
                                        <p className="text-[11px] font-medium text-[#0E4D64]">
                                            {station.lineInfo}
                                        </p>
                                        <div className="space-y-1.5 text-xs text-[#475569] bg-[#F4FAFC] p-3.5 rounded-xl border border-[#D6EAF2]">
                                            <p className="leading-relaxed">
                                                <strong className="text-[#2D3748]">対応周辺：</strong>
                                                {station.areaNote}
                                            </p>
                                            <p className="leading-relaxed">
                                                <strong className="text-[#2D3748]">ご相談傾向：</strong>
                                                {station.targetHint}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="pt-3 border-t border-[#D6EAF2] flex items-center justify-between gap-2">
                                        <Link
                                            href={buildTrialHref(primaryName)}
                                            className="inline-flex items-center text-xs sm:text-sm font-bold text-[#0E4D64] hover:text-[#2D3748]"
                                        >
                                            <span>{primaryName}周辺で体験申込</span>
                                            <ChevronRight className="w-4 h-4 ml-0.5 shrink-0" aria-hidden="true" />
                                        </Link>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <div className="p-4 sm:p-5 rounded-2xl bg-[#E6F4F9]/92 border border-[#CBE6F0] text-center text-xs sm:text-sm text-[#2D3748] leading-relaxed">
                        具体的な公営プール施設名は、施設側の規約および周囲の利用者様への配慮からWeb上では掲載しておりません。
                        <br className="hidden sm:inline" />
                        また、管理規約・施設規定で外部コーチの同伴利用が許可されているマンション共用プールやホテルのプールへの出張にも対応しております。
                        <br className="hidden sm:inline" />
                        「{primaryStation}以外でも、家の最寄駅近くや自宅マンションで受けたい」というご相談も公式LINE・体験申込フォームにて承っております。
                    </div>
                </div>
            </section>

            {/* 3. 実データに基づく「このエリアでよくあるご相談」セクション (bg-transparent) */}
            <section className="py-14 sm:py-20 bg-transparent border-b border-[#CBE6F0]/80">
                <div className="max-w-5xl mx-auto px-4">
                    <div className="text-center max-w-3xl mx-auto mb-10 space-y-3">
                        <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                            Top Needs &amp; Features
                        </p>
                        <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                            {cleanAreaName}で多く寄せられるお悩みと選ばれる理由
                        </h2>
                        <p className="text-sm sm:text-base text-[#475569] leading-[1.85]">
                            スイムパートナーズの実際のお申し込みデータをもとに、特にご要望の多いテーマに寄り添ったカリキュラムを組んでいます。
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {profile.topConcerns.map((concern, idx) => (
                            <div
                                key={concern.label}
                                className="p-6 sm:p-7 rounded-2xl bg-white/94 border border-[#D6EAF2] space-y-3"
                            >
                                <span className="sp-num inline-flex items-center px-3 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] font-bold text-xs tracking-wider">
                                    NEED 0{idx + 1}
                                </span>
                                <h3 className="text-lg font-bold text-[#2D3748]">
                                    {concern.label}
                                </h3>
                                <p className="text-sm text-[#475569] leading-[1.85]">
                                    {concern.description}
                                </p>
                            </div>
                        ))}
                    </div>

                    <div className="mt-10 text-center">
                        <Link
                            href={trialBookingUrl}
                            className="group w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] px-5 sm:px-7 py-3.5 rounded-full text-xs sm:text-sm font-bold text-white bg-[#0E4D64] hover:bg-[#0b3e50] whitespace-nowrap transition-colors duration-200"
                        >
                            <span>
                                <span className="hidden sm:inline">{cleanAreaName}での</span>
                                体験レッスンを申し込む
                            </span>
                            <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform duration-200" aria-hidden="true" />
                        </Link>
                    </div>
                </div>
            </section>

            {/* 4. 他社スクール徹底比較表 (bg-white/50) */}
            {(() => {
                const comparisonRows = [
                    {
                        label: '指導体制',
                        self: '完全専任マンツーマン（1対1）',
                        selfMobile: '専任マンツーマン（1対1）',
                        dispatch: '都度コーチが変わる',
                        group: '1対10〜15人の集団',
                        badge: false,
                    },
                    {
                        label: '出張交通費',
                        self: '追加0円（原則込み）',
                        dispatch: '毎回 +1,000円〜実費',
                        group: '指定施設に通学',
                        badge: true,
                    },
                    {
                        label: '入会金・指名料',
                        self: '0円（無料）',
                        dispatch: '入会金・指名料加算',
                        group: '入会金・登録料あり',
                        badge: true,
                    },
                    {
                        label: '兄弟・親子ペア',
                        self: '2名同時で2人目半額',
                        dispatch: '人数分そのまま加算',
                        group: '割引なしのことが多い',
                        badge: false,
                    },
                    {
                        label: '実質練習時間',
                        self: '60分間みっちり泳げる',
                        dispatch: '60分間マンツーマン',
                        group: '順番待ちで実質10分前後',
                        badge: false,
                    },
                ];

                return (
                    <section className="py-14 sm:py-20 bg-white/50 border-b border-[#E2EFF4]">
                        <div className="max-w-5xl mx-auto px-4">
                            <div className="text-center max-w-2xl mx-auto mb-10 space-y-3">
                                <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                                    Comparison
                                </p>
                                <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                                    他社スイミングスクール・都度払い個人指導との違い
                                </h2>
                                <p className="text-sm sm:text-base text-[#475569]">
                                    集団スクールや一般的な個人レッスン派遣と比較して、スイムパートナーズが選ばれる理由をご確認ください。
                                </p>
                            </div>

                            {/* スマホ・タブレット用：1列横長比較カード（語中改行・2行折り返しを防止） */}
                            <div className="lg:hidden space-y-3">
                                {comparisonRows.map((row) => (
                                    <div
                                        key={row.label}
                                        className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-4 space-y-2"
                                    >
                                        <div className="text-xs font-bold text-[#2D3748] border-b border-[#D6EAF2] pb-2">
                                            {row.label}
                                        </div>
                                        <div className="rounded-xl bg-[#E6F4F9] border border-[#CBE6F0] px-3 py-2.5 flex items-center justify-between gap-2">
                                            <span className="text-[11px] font-bold text-[#0E4D64] shrink-0 whitespace-nowrap">
                                                スイムパートナーズ
                                            </span>
                                            <span className="sp-num text-[11px] sm:text-sm font-bold text-[#0E4D64] text-right min-w-0 sm:whitespace-nowrap">
                                                {'selfMobile' in row && row.selfMobile ? row.selfMobile : row.self}
                                            </span>
                                        </div>
                                        <div className="rounded-xl bg-[#F4FAFC] border border-[#D6EAF2] px-3 py-2 flex items-center justify-between gap-2">
                                            <span className="text-[11px] font-medium text-[#64748B] shrink-0 whitespace-nowrap">
                                                一般的な個人派遣
                                            </span>
                                            <span className="sp-num text-[11px] sm:text-xs text-[#475569] text-right min-w-0 sm:whitespace-nowrap">
                                                {row.dispatch}
                                            </span>
                                        </div>
                                        <div className="rounded-xl bg-[#F4FAFC] border border-[#D6EAF2] px-3 py-2 flex items-center justify-between gap-2">
                                            <span className="text-[11px] font-medium text-[#64748B] shrink-0 whitespace-nowrap">
                                                大手集団スクール
                                            </span>
                                            <span className="sp-num text-[11px] sm:text-xs text-[#475569] text-right min-w-0 sm:whitespace-nowrap">
                                                {row.group}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* PC用：全セル1行揃い比較テーブル */}
                            <div className="hidden lg:block overflow-x-auto rounded-2xl border border-[#D6EAF2] bg-white/94">
                                <table className="w-full border-collapse text-left text-sm">
                                    <thead>
                                        <tr className="bg-[#F4FAFC] border-b border-[#D6EAF2]">
                                            <th className="py-4 px-5 text-[#2D3748] font-bold whitespace-nowrap">
                                                比較項目
                                            </th>
                                            <th className="py-4 px-5 bg-[#E6F4F9] text-[#0E4D64] font-bold border-x border-[#CBE6F0] whitespace-nowrap">
                                                スイムパートナーズ
                                            </th>
                                            <th className="py-4 px-5 text-[#475569] font-bold whitespace-nowrap">
                                                一般的な個人派遣
                                            </th>
                                            <th className="py-4 px-5 text-[#475569] font-bold whitespace-nowrap">
                                                大手集団スクール
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#D6EAF2]">
                                        {comparisonRows.map((row) => (
                                            <tr key={row.label}>
                                                <td className="py-4 px-5 font-bold text-[#2D3748] whitespace-nowrap">
                                                    {row.label}
                                                </td>
                                                <td className="py-4 px-5 bg-[#F4FAFC] text-[#0E4D64] font-bold border-x border-[#CBE6F0] whitespace-nowrap">
                                                    {row.badge ? (
                                                        <span className="inline-block px-3 py-1 rounded-full bg-white border border-[#CBE6F0] text-[#0E4D64] text-xs font-bold whitespace-nowrap">
                                                            {row.self}
                                                        </span>
                                                    ) : (
                                                        row.self
                                                    )}
                                                </td>
                                                <td className="py-4 px-5 text-[#475569] whitespace-nowrap">
                                                    {row.dispatch}
                                                </td>
                                                <td className="py-4 px-5 text-[#475569] whitespace-nowrap">
                                                    {row.group}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </section>
                );
            })()}

            {/* 5. お悩み・レベル別の選べる個別指導コース (bg-transparent) */}
            <section className="py-14 sm:py-20 bg-transparent border-b border-[#CBE6F0]/80">
                <div className="max-w-5xl mx-auto px-4">
                    <div className="text-center max-w-2xl mx-auto mb-12 space-y-3">
                        <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                            Courses
                        </p>
                        <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                            お悩み・レベル別の選べる個別指導コース
                        </h2>
                        <p className="text-sm sm:text-base text-[#475569]">
                            {cleanAreaName}のニーズに合わせて、年齢・泳力を問わずオーダーメイドで指導します。
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        {profile.recommendedCourseKeys.map((courseKey) => {
                            const course = courseDefinitions[courseKey];
                            return (
                                <div
                                    key={courseKey}
                                    className={`p-6 rounded-2xl bg-white/94 border flex flex-col justify-between ${
                                        course.highlighted ? 'border-[#0E4D64]' : 'border-[#D6EAF2]'
                                    }`}
                                >
                                    <div>
                                        {course.badge && (
                                            <div className="inline-flex px-3 py-1 rounded-full bg-[#0E4D64] text-white text-[11px] font-bold mb-3">
                                                {course.badge}
                                            </div>
                                        )}
                                        <div className="text-xs font-bold text-[#0E4D64] uppercase mb-1">
                                            {course.eyebrow}
                                        </div>
                                        <h3 className="text-lg font-bold text-[#2D3748] mb-3">
                                            {course.title}
                                        </h3>
                                        <p className="text-xs sm:text-sm text-[#475569] leading-relaxed mb-4">
                                            {course.desc}
                                        </p>
                                        <ul className="space-y-2 text-xs text-[#2D3748] mb-6">
                                            {course.bullets.map((bullet) => (
                                                <li key={bullet} className="flex items-center gap-1.5">
                                                    <Check className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                                                    <span>{bullet}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                    <Link
                                        href={trialBookingUrl}
                                        className={`w-full inline-flex items-center justify-center min-h-[44px] py-3 px-4 rounded-full font-bold text-xs sm:text-sm transition-colors ${
                                            course.highlighted
                                                ? 'bg-[#0E4D64] text-white hover:bg-[#0b3e50]'
                                                : 'bg-[#E6F4F9] text-[#0E4D64] hover:bg-[#0E4D64] hover:text-white'
                                        }`}
                                    >
                                        {course.ctaLabel}
                                    </Link>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </section>

            {/* 6. 受講された方の声 (bg-white/50) */}
            {sortedVoices.length > 0 && (
                <section className="py-14 sm:py-20 bg-white/50 border-b border-[#E2EFF4]">
                    <div className="max-w-5xl mx-auto px-4 space-y-8">
                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                            <div className="space-y-2">
                                <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                                    Voice
                                </p>
                                <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                                    レッスンを受講された方の声
                                </h2>
                            </div>
                            <Link
                                href="/voices"
                                className="inline-flex items-center gap-1 text-sm font-bold text-[#0E4D64] hover:text-[#2D3748] shrink-0"
                            >
                                <span>利用者の声一覧を見る</span>
                                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                            </Link>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            {sortedVoices.map((voice) => (
                                <Link
                                    key={voice.slug}
                                    href={`/voices/${voice.slug}`}
                                    className="group bg-white/94 rounded-2xl border border-[#D6EAF2] p-6 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col justify-between gap-4"
                                >
                                    <div className="space-y-3">
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                            <span className="px-2.5 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-[11px] font-bold">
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
                                        <h3 className="text-base font-bold text-[#2D3748] group-hover:text-[#0E4D64] transition-colors leading-snug">
                                            「{voice.title}」
                                        </h3>
                                        <p className="text-xs sm:text-sm text-[#475569] leading-relaxed line-clamp-3">
                                            {voice.summary}
                                        </p>
                                    </div>
                                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0E4D64] pt-3 border-t border-[#D6EAF2]">
                                        <span>体験談を詳しく読む</span>
                                        <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    </span>
                                </Link>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* 7. 明朗な料金体系セクション (bg-transparent) */}
            <section className="py-14 sm:py-20 bg-transparent border-b border-[#CBE6F0]/80">
                <div className="max-w-4xl mx-auto px-4">
                    <div className="text-center max-w-2xl mx-auto mb-10 space-y-3">
                        <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                            Pricing
                        </p>
                        <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                            明朗な料金体系（入会金・年会費 0円）
                        </h2>
                        <p className="text-sm sm:text-base text-[#475569]">
                            コーチ交通費や通常の施設利用料も含めた明朗価格。不透明な追加費用はいただきません。
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-3xl mx-auto mb-8">
                        {/* 体験レッスン */}
                        <div className="p-6 sm:p-7 rounded-2xl bg-[#E6F4F9]/92 border border-[#0E4D64] flex flex-col justify-between">
                            <div>
                                <div className="inline-block text-xs font-bold px-3 py-1 rounded-full bg-[#0E4D64] text-white mb-3">
                                    初回限定
                                </div>
                                <h3 className="text-xl font-bold text-[#2D3748] mb-2">
                                    マンツーマン体験レッスン（60分）
                                </h3>
                                <div className="sp-num text-3xl font-bold text-[#0E4D64] mb-4">
                                    ¥{SITE_CONFIG.trialPrice.toLocaleString()}
                                    <span className="text-base font-normal text-[#475569] ml-1">（税込）</span>
                                </div>
                                <ul className="space-y-2 text-xs sm:text-sm text-[#2D3748] mb-6">
                                    {PRICING_DATA.trial.features.map((feat) => (
                                        <li key={feat} className="flex items-center gap-2">
                                            <CheckCircle2 className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                                            <span>{feat}</span>
                                        </li>
                                    ))}
                                    <li className="flex items-center gap-2">
                                        <CheckCircle2 className="w-4 h-4 text-[#0E4D64] shrink-0" aria-hidden="true" />
                                        <span>入会金・年会費は一切かかりません</span>
                                    </li>
                                </ul>
                            </div>
                            <Link
                                href={trialBookingUrl}
                                className="w-full inline-flex items-center justify-center gap-1.5 py-3 px-5 rounded-full text-sm font-bold text-white bg-[#05A847] hover:bg-[#04913D] transition-colors"
                            >
                                <span>体験レッスンを予約する</span>
                                <ArrowRight className="w-4 h-4" aria-hidden="true" />
                            </Link>
                        </div>

                        {/* 継続レッスン */}
                        <div className="p-6 sm:p-7 rounded-2xl bg-white/94 border border-[#D6EAF2] flex flex-col justify-between">
                            <div>
                                <div className="inline-block text-xs font-bold px-3 py-1 rounded-full bg-[#F4FAFC] border border-[#D6EAF2] text-[#0E4D64] mb-3">
                                    継続プラン
                                </div>
                                <h3 className="text-xl font-bold text-[#2D3748] mb-2">
                                    月会費プラン / 単発スポット
                                </h3>
                                <div className="sp-num text-2xl font-bold text-[#2D3748] mb-4">
                                    ¥9,000〜
                                    <span className="text-base font-normal text-[#475569] ml-1">/ 回（税込・月4回時）</span>
                                </div>
                                <p className="text-xs sm:text-sm text-[#475569] leading-relaxed mb-4">
                                    月2回（¥19,000）・月4回（¥36,000）などの定期プラン、または必要な時だけの単発スポット（1回 ¥10,000）から選べます。
                                </p>
                                <div className="p-3.5 bg-[#F4FAFC] border border-[#D6EAF2] rounded-xl text-xs text-[#475569] space-y-1.5">
                                    <p>・コーチ交通費・通常施設利用料込み</p>
                                    <p>・前日正午までのご連絡で翌月末まで振替無料</p>
                                    <p>・兄弟・親子ペア（2名同時）は2人目半額</p>
                                </div>
                            </div>
                            <div className="pt-4 border-t border-[#D6EAF2] mt-4 text-center">
                                <Link
                                    href="/course-price"
                                    className="inline-flex items-center gap-1 text-xs font-bold text-[#0E4D64] hover:text-[#2D3748]"
                                >
                                    <span>全コースの詳細料金を見る</span>
                                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* 8. よくある質問（FAQ）セクション (bg-white/50) */}
            <section className="py-14 sm:py-20 bg-white/50 border-b border-[#E2EFF4]">
                <div className="max-w-3xl mx-auto px-4">
                    <div className="text-center max-w-2xl mx-auto mb-10 space-y-3">
                        <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                            FAQ
                        </p>
                        <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                            {cleanAreaName}の水泳個人レッスンに関するよくある質問
                        </h2>
                        <p className="text-sm sm:text-base text-[#475569]">
                            初めて水泳マンツーマン指導を受講される方からよくいただくご質問にお答えします。
                        </p>
                    </div>

                    <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] px-4 sm:px-6">
                        <FaqAccordion items={areaFaqItems} idPrefix={`area-faq-${areaData.slug}`} />
                    </div>
                </div>
            </section>

            {/* 9. 関連お役立ち記事 (bg-transparent) */}
            {relatedArticles.length > 0 && (
                <section className="py-14 sm:py-20 bg-transparent border-b border-[#CBE6F0]/80">
                    <div className="max-w-5xl mx-auto px-4 space-y-8">
                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                            <div className="space-y-2">
                                <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                                    Articles
                                </p>
                                <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
                                    {cleanAreaName}のお悩みに関連するお役立ち記事
                                </h2>
                            </div>
                            <Link
                                href="/articles"
                                className="inline-flex items-center gap-1 text-sm font-bold text-[#0E4D64] hover:text-[#2D3748] shrink-0"
                            >
                                <span>すべての記事を見る</span>
                                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                            </Link>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            {relatedArticles.map((art) => (
                                <Link
                                    key={art.slug}
                                    href={`/articles/${art.slug}`}
                                    className="group bg-white/94 rounded-2xl border border-[#D6EAF2] overflow-hidden hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex flex-col justify-between"
                                >
                                    <div>
                                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F4FAFC] border-b border-[#D6EAF2]">
                                            <Image
                                                src={art.thumbnailUrl}
                                                alt={art.title}
                                                fill
                                                sizes="(max-width: 768px) 100vw, 33vw"
                                                className="object-cover group-hover:scale-[1.03] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                            />
                                        </div>
                                        <div className="p-4 space-y-1.5">
                                            <span className="text-[11px] font-bold text-[#0E4D64]">
                                                {art.categoryLabel}
                                            </span>
                                            <h3 className="text-sm sm:text-base font-bold text-[#2D3748] group-hover:text-[#0E4D64] line-clamp-2">
                                                {art.title}
                                            </h3>
                                        </div>
                                    </div>
                                    <div className="px-4 pb-4">
                                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0E4D64]">
                                            <span>記事を読む</span>
                                            <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                        </span>
                                    </div>
                                </Link>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* 10. 最終CTAセクション（トップページ共通） */}
            <CtaSection
                pagePath={`/personal_swim/${areaData.slug}`}
                title={`${cleanAreaName}での体験レッスンを、まずは60分お試しください`}
                description={`「${primaryStation}の近くで受けたい」「うちの子でも集中できる？」そんなご相談もお気軽にどうぞ。強引な勧誘は一切ございません。`}
            />

            {/* 11. 近隣エリアリンク一覧（内部リンクSEO） */}
            <section className="py-12 bg-white/50 border-t border-[#E2EFF4] text-xs">
                <div className="max-w-5xl mx-auto px-4 space-y-3">
                    <div className="flex items-center gap-1.5 text-[#0E4D64] font-bold">
                        <Waves className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>他の出張対応エリア:</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {AREA_SEO_AUDIT_DATA.map((item) => (
                            <Link
                                key={item.id}
                                href={`/personal_swim/${item.slug}`}
                                className={`inline-flex items-center min-h-[40px] px-3.5 py-2 rounded-full border transition-colors ${
                                    item.slug === areaData.slug
                                        ? 'bg-[#0E4D64] text-white border-[#0E4D64] font-bold'
                                        : 'bg-white/94 text-[#475569] border-[#D6EAF2] hover:border-[#0E4D64] hover:text-[#0E4D64]'
                                }`}
                            >
                                {item.areaName.split('（')[0]}
                            </Link>
                        ))}
                    </div>
                    <div className="pt-3 border-t border-[#D6EAF2] flex flex-wrap gap-3 text-xs font-bold text-[#0E4D64]">
                        <Link href="/" className="hover:underline">
                            トップページ（全エリア総合・水泳個人レッスン）
                        </Link>
                        <Link href="/course-price" className="hover:underline">
                            料金プラン・25m完泳保証パッケージ
                        </Link>
                        <Link
                            href="/adult/tokyo-minato-shibuya-shinagawa-meguro"
                            className="hover:underline"
                        >
                            東京の大人向けマンツーマン水泳レッスン
                        </Link>
                    </div>
                </div>
            </section>
        </>
    );
}
