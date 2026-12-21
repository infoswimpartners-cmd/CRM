import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import {
    ArrowRight,
    Waves,
    ChevronRight,
    Check,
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
import {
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
import { EnrollmentStepsSection } from '@/components/site/SiteMotion';
import { ShinagawaCampaignBand } from '@/components/personal-swim/ShinagawaCampaignSections';
import { SHINAGAWA_CAMPAIGN_ID } from '@/lib/campaigns/shinagawa-campaign';
import { ChuoKotoCampaignBand } from '@/components/personal-swim/ChuoKotoCampaignSections';
import { CHUO_CAMPAIGN_ID, KOTO_CAMPAIGN_ID } from '@/lib/campaigns/chuo-koto-campaign';
import { TRIAL_REGULAR_PRICE } from '@/lib/constants/pricing';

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
    const description = `${cleanAreaName}（${topStationsText}周辺）のお近くの公営プール・マンション共用プール・ホテルのプール等へ出張する1対1の水泳個人レッスン。${SITE_CONFIG.trialOfferSummary}・入会金0円・交通費込み。${SITE_CONFIG.bookingReceptionLabel}。`;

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
 * エリア専用LP（実データ最適化・最寄駅ベースコンプライアンス準拠・トップページ統一構成）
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

    const buildTrialHref = (stationLabel?: string) => {
        const campaignId =
            areaData.slug === 'shinagawa'
                ? SHINAGAWA_CAMPAIGN_ID
                : areaData.slug === 'chuo'
                  ? CHUO_CAMPAIGN_ID
                  : areaData.slug === 'koto'
                    ? KOTO_CAMPAIGN_ID
                    : null;
        const q = new URLSearchParams({
            area: areaData.slug,
            ...(stationLabel ? { station: stationLabel } : {}),
            ...(campaignId ? { campaign: campaignId } : {}),
            utm_source: 'site',
            utm_medium: 'area_lp',
            utm_campaign: campaignId || areaData.slug,
        });
        return `/trial?${q.toString()}`;
    };

    const trialBookingUrl = buildTrialHref(primaryStation);
    const pagePath = `/personal_swim/${areaData.slug}`;
    const lineHeroHref = buildLineCtaHref({
        type: 'apply',
        pos: 'hero',
        page: pagePath,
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

    // 地域固有FAQ＋トップページ共通FAQを統合（ページ表示とJSON-LDを100%一致させる）
    const areaFaqItems = [
        {
            question: `${cleanAreaName}ではどのプールでレッスンを受講できますか？`,
            answer: `${stationSummaryText}など、ご自宅や職場から通いやすい最寄駅周辺のお近くの公営温水プールに加え、管理規約・施設規定で外部コーチの同伴利用が許可されているマンション共用プールやホテルのプールへの出張にも対応しています（※コーチ施設利用料が1,000円を超える場合は超過分実費）。施設ごとの利用規約や周囲の利用者様へのマナーを厳守し、安全にレッスンを実施しています（※具体的な公営施設名は施設規定への配慮から公開Webページ上では非掲載とし、お申し込み・ご相談時に個別にご案内しております）。`,
        },
        // トップ共通FAQのうち、公共プールマナー（上の地域固有FAQに統合済み）以外の全項目を統一表示
        ...COMMON_FEATURED_FAQS.filter(
            (faq) => !faq.question.includes('公共のプールで個人レッスン')
        ),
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
                '@id': `${SITE_CONFIG.siteUrl}${pagePath}#club`,
                name: `スイムパートナーズ（Swim Partners）${cleanAreaName} 出張水泳個人レッスン`,
                description: `${cleanAreaName}（${stationSummaryText}周辺）のお近くの公営温水プール・マンション共用プール・ホテルのプール等へ出張する完全マンツーマン水泳個人指導スクール。`,
                url: `${SITE_CONFIG.siteUrl}${pagePath}`,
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
                makesOffer: {
                    '@type': 'Offer',
                    name: `${cleanAreaName} 体験レッスン（60分）`,
                    price: TRIAL_REGULAR_PRICE,
                    priceCurrency: 'JPY',
                    url: `${SITE_CONFIG.siteUrl}/trial?area=${encodeURIComponent(areaData.slug)}`,
                    availability: 'https://schema.org/InStock',
                },
                potentialAction: {
                    '@type': 'ReserveAction',
                    name: `${cleanAreaName}の体験レッスンを申し込む`,
                    target: {
                        '@type': 'EntryPoint',
                        urlTemplate: `${SITE_CONFIG.siteUrl}/trial?area=${encodeURIComponent(areaData.slug)}`,
                        actionPlatform: [
                            'http://schema.org/DesktopWebPlatform',
                            'http://schema.org/MobileWebPlatform',
                        ],
                    },
                    result: {
                        '@type': 'Reservation',
                        name: `${cleanAreaName} 体験レッスン予約受付`,
                    },
                },
            },
            {
                '@type': 'Service',
                '@id': `${SITE_CONFIG.siteUrl}${pagePath}#service`,
                name: `${cleanAreaName}の出張水泳個人レッスン（マンツーマン指導）`,
                serviceType: '出張型マンツーマン水泳個人レッスン（公営温水プール・マンション共用プール・ホテルプール対応）',
                description: `${cleanAreaName}（${stationSummaryText}周辺）へ専任プロコーチが出張する1対1の水泳個人レッスン。公営プール・マンション共用プール・ホテルのプールに対応（3歳〜大人・初心者歓迎）。`,
                provider: {
                    '@id': `${SITE_CONFIG.siteUrl}${pagePath}#club`,
                },
                areaServed: structuredAreaServed,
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
                        name: '月4回プラン（60分）',
                        price: 36000,
                        priceCurrency: 'JPY',
                    },
                    {
                        '@type': 'Offer',
                        name: '通常単発レッスン（60分）',
                        price: 10000,
                        priceCurrency: 'JPY',
                    },
                ],
            },
            {
                '@type': 'FAQPage',
                '@id': `${SITE_CONFIG.siteUrl}${pagePath}#faq`,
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
                        item: `${SITE_CONFIG.siteUrl}${pagePath}`,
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

            {/* 1. ファーストビュー：トップページ統一の全面写真シネマティック構成＋地域固有コピー */}
            <SiteHeroSection
                areaLabel={`${cleanAreaName} 出張マンツーマン`}
                areaSubLabel={`${primaryStationsShort}周辺のお近くのプールへ出張`}
                heading={
                    <>
                        {cleanAreaName}の
                        <br />
                        水泳個人レッスン
                    </>
                }
                srOnlySuffix={`・マンツーマン指導｜スイムパートナーズ（${stationSummaryText}周辺）`}
                leadCopy={
                    <>
                        {primaryStationsShort}など最寄駅周辺のプールへ専任コーチが出張。
                        <br className="hidden sm:inline" />
                        水が苦手でも、自分のペースで上達できます。
                    </>
                }
                lineHref={lineHeroHref}
                trialHref={trialBookingUrl}
                lineCtaPos="area_hero_line"
                trialCtaPos="area_hero_trial"
                photoAlt={`${cleanAreaName}の水泳個人レッスンイメージ（ビート板を持ってプールで笑顔で泳ぐ子ども）`}
            />

            {/* 1.2 FV直下セクション区切り：SWIM PARTNERS 無限ループマーキー帯 */}
            <BrandMarqueeBand />

            {/* 1.3 FV直下 2択誘導ブロック（体験申込 / LINE相談） */}
            <TopBelowFvChoiceSection
                trialHref={trialBookingUrl}
                lineHref={lineHeroHref}
                trialCtaPos="area_below_fv_trial"
                lineCtaPos="area_below_fv_line"
            />

            {/* 1.5. AIO要点サマリー（トップページ共通コンポーネント＋地域固有の最寄駅情報・リード文） */}
            <SiteSummaryBox
                ariaLabel={`${cleanAreaName}のサービス要点`}
                subtitle={`${cleanAreaName} 出張レッスン概要`}
                leadCopy={profile.heroLeadCopy}
                areaLabel="主な対応最寄駅・施設"
                areaDescription={`${cleanAreaName}（${stationSummaryText}周辺）のお近くの公営温水プールや、マンション共用プール・ホテルのプール等のご指定施設（※施設規約の範囲内）`}
            />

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
                            ご自宅や学校・職場から通いやすい駅周辺のお近くの公営プールや、マンション共用プール・ホテルのプール等のご指定施設へ伺う出張プライベートレッスンです。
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

            {areaData.slug === 'shinagawa' && <ShinagawaCampaignBand />}
            {(areaData.slug === 'chuo' || areaData.slug === 'koto') && (
                <ChuoKotoCampaignBand areaSlug={areaData.slug} />
            )}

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
                            {cleanAreaName}のニーズに合わせて、年齢・泳力を問わずオーダーメイドで指導するマンツーマンレッスンです。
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

            {/* 6. 受講された方の声（トップページ共通コンポーネント・エリア傾向優先選出） */}
            <SiteVoicesSection
                voices={sortedVoices}
                sectionBgClassName="bg-white/50 border-b border-[#E2EFF4]"
            />

            {/* 7. 料金プラン（トップページ共通コンポーネント） */}
            <SitePricingSection
                pagePath={pagePath}
                trialHref={trialBookingUrl}
                sectionBgClassName="bg-transparent border-b border-[#CBE6F0]/80"
            />

            {/* 8. よくある質問（FAQ）セクション（トップページ共通コンポーネント＋地域固有FAQ統合） */}
            <SiteFaqSection
                items={areaFaqItems}
                idPrefix={`area-faq-${areaData.slug}`}
                heading={`${cleanAreaName}の水泳個人レッスンに関するよくある質問`}
                description="初めて水泳マンツーマン指導を受講される方からよくいただくご質問にお答えします。"
                sectionBgClassName="bg-white/50 border-b border-[#E2EFF4]"
            />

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

            <EnrollmentStepsSection variant="white" />

            {/* 10. 最終CTAセクション（トップページ共通） */}
            <CtaSection
                pagePath={pagePath}
                trialHref={trialBookingUrl}
                title={`${cleanAreaName}での体験レッスンを、まずは60分お試しください`}
                description={`「${primaryStation}の近くで受けたい」「うちの子でも集中できる？」そんなご相談もお気軽にどうぞ。強引な勧誘は一切ございません。`}
            />

            {/* 11. 近隣エリアリンク一覧（内部リンクSEO）＋ 東京・横浜向け英語水泳導線 */}
            <section className="py-12 bg-white/50 border-t border-[#E2EFF4] text-xs">
                <div className="max-w-5xl mx-auto px-4 space-y-5">
                    {(areaData.prefecture === 'tokyo' || areaData.slug === 'yokohama') && (
                        <Link
                            href="/english-swim"
                            className="group block rounded-2xl border border-[#CBE6F0] bg-[#E6F4F9]/80 p-4 sm:p-5 hover:border-[#0E4D64] transition-colors"
                        >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="space-y-1">
                                    <p className="text-[11px] font-bold text-[#0E4D64]">
                                        NEW・モニター体験受付中｜子ども初心者向け（3歳〜小学6年生）
                                    </p>
                                    <p className="text-sm sm:text-base font-bold text-[#2D3748] group-hover:text-[#0E4D64] transition-colors">
                                        {cleanAreaName}で「英語 × マンツーマン水泳」もご受講いただけます
                                    </p>
                                    <p className="sp-num text-xs text-[#475569] leading-relaxed">
                                        英語対応の専任講師が{primaryStation}周辺のご希望プールへ出張（完全1対1・入会金0円・モニター体験 8,000円・保護者窓口は日本語対応）。
                                    </p>
                                </div>
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0E4D64] shrink-0 whitespace-nowrap">
                                    <span>詳細を見る</span>
                                    <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-1 transition-transform duration-200" aria-hidden="true" />
                                </span>
                            </div>
                        </Link>
                    )}

                    <div className="space-y-3">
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
                        <Link href="/english-swim" className="hover:underline">
                            子ども初心者向け 英語×マンツーマン水泳（東京・横浜）
                        </Link>
                    </div>
                </div>
                </div>
            </section>
        </>
    );
}
