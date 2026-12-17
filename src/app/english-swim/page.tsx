import React from 'react';
import type { Metadata } from 'next';
import { EnglishSwimLp } from '@/components/english-swim/EnglishSwimLp';
import { FAQ_ITEMS } from '@/components/english-swim/content';
import { SITE_CONFIG } from '@/lib/site/site-data';

const PAGE_URL = `${SITE_CONFIG.siteUrl}/english-swim`;
const PAGE_TITLE =
  '英語×マンツーマン水泳（東京・品川・目黒・港・中央・江東・世田谷・横浜）｜Swim Partners English Swim';
const PAGE_DESCRIPTION =
  '品川・目黒・港・中央（勝どき・晴海・月島・日本橋）・江東（豊洲・有明）・世田谷・渋谷ほか東京都内全域＆横浜のご希望プールへ出張。固定校舎の空き待ち不要、専任英語対応インストラクターによるオールイングリッシュ1対1＆ペア水泳指導（3歳〜小学6年生初心者対象）。入会金・交通費・エリア割増0円、モニター体験8,000円（税込）受付中。';

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  keywords: [
    '英語 水泳 マンツーマン 東京',
    'バイリンガル 水泳 個人レッスン 東京',
    '英語 スイミング 品川',
    '英語 スイミング 目黒',
    '英語 スイミング 世田谷',
    '英語 スイミング 港区',
    '英語 スイミング 中央区 勝どき',
    '英語 スイミング 晴海 月島',
    '英語 スイミング 渋谷',
    '英語 スイミング 豊洲 有明',
    '英語 スイミング 横浜',
    'オールイングリッシュ 水泳 子ども',
    'Swim Partners English Swim',
  ],
  alternates: {
    canonical: PAGE_URL,
  },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: PAGE_URL,
    siteName: 'Swim Partners English Swim',
    locale: 'ja_JP',
    type: 'website',
    images: [
      {
        url: SITE_CONFIG.ogImagePath,
        width: 1152,
        height: 864,
        alt: 'Swim Partners English Swim（東京・横浜 英語×マンツーマン水泳）',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    images: [SITE_CONFIG.ogImagePath],
  },
};

export default function EnglishSwimPage() {
  // 構造化データ（事実情報・展開商圏・FAQのみで構成し、架空の評価・口コミ数値は含めない）
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SportsActivityLocation',
        '@id': `${PAGE_URL}#service`,
        name: 'Swim Partners English Swim（スイムパートナーズ 英語 × マンツーマン水泳）',
        description: PAGE_DESCRIPTION,
        url: PAGE_URL,
        areaServed: [
          { '@type': 'AdministrativeArea', name: '東京都' },
          { '@type': 'AdministrativeArea', name: '東京都品川区' },
          { '@type': 'AdministrativeArea', name: '東京都目黒区' },
          { '@type': 'AdministrativeArea', name: '東京都港区' },
          { '@type': 'AdministrativeArea', name: '東京都世田谷区' },
          { '@type': 'AdministrativeArea', name: '東京都渋谷区' },
          { '@type': 'AdministrativeArea', name: '東京都江東区（有明・豊洲）' },
          { '@type': 'AdministrativeArea', name: '東京都中央区' },
          { '@type': 'AdministrativeArea', name: '東京都新宿区' },
          { '@type': 'AdministrativeArea', name: '神奈川県横浜市' },
        ],
        priceRange: '¥6,000〜¥72,000',
      },
      {
        '@type': 'Service',
        name: '英語 × マンツーマン水泳 モニター体験レッスン（60分）',
        provider: {
          '@type': 'Organization',
          name: 'Swim Partners',
          url: `${SITE_CONFIG.siteUrl}/`,
        },
        offers: [
          {
            '@type': 'Offer',
            name: 'マンツーマン モニター体験（1名・60分）',
            price: '8000',
            priceCurrency: 'JPY',
          },
          {
            '@type': 'Offer',
            name: '兄弟・お友達ペア モニター体験（2名同時・60分・お一人あたり）',
            price: '6000',
            priceCurrency: 'JPY',
          },
          {
            '@type': 'Offer',
            name: '月4回 レギュラープラン（1回60分）',
            price: '48000',
            priceCurrency: 'JPY',
          },
          {
            '@type': 'Offer',
            name: 'ペア 月4回プラン（2名同時・1回60分・2名合計）',
            price: '72000',
            priceCurrency: 'JPY',
          },
          {
            '@type': 'Offer',
            name: '単発・都度プラン（1名・60分）',
            price: '14000',
            priceCurrency: 'JPY',
          },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQ_ITEMS.map((item) => ({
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
        '@id': `${PAGE_URL}#breadcrumb`,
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
            name: '英語 × マンツーマン水泳（東京・横浜）',
            item: PAGE_URL,
          },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <EnglishSwimLp />
    </>
  );
}
