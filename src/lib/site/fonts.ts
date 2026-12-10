import { Plus_Jakarta_Sans, Zen_Kaku_Gothic_New } from 'next/font/google';

/**
 * 公開サイト・エリアLP 共通の見出し用Webフォント定義（方針A：見出しのみWebフォント、本文はシステムフォント）
 * next/font/google によるセルフホスティング＆unicode-rangeサブセット分割で外部CSS読み込みを廃止する。
 */
export const siteHeadingLatinFont = Plus_Jakarta_Sans({
    subsets: ['latin'],
    weight: ['700'],
    display: 'swap',
    variable: '--font-site-heading-latin',
    preload: true,
});

export const siteHeadingJaFont = Zen_Kaku_Gothic_New({
    subsets: ['latin'],
    weight: ['700'],
    display: 'swap',
    variable: '--font-site-heading-ja',
    preload: false,
});

export const SITE_FONT_VARIABLE_CLASSES = `${siteHeadingLatinFont.variable} ${siteHeadingJaFont.variable}`;
