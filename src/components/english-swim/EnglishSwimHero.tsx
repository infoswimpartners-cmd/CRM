import React from 'react';
import Image from 'next/image';
import heroKickboardPhoto from '../../../public/images/site/hero/fv-hero-kickboard-wide.jpg';
import { LineCtaButton, TrialCtaButton } from './CtaLinks';

/**
 * トップページ（SiteHeroSection）と完全同一構成のシネマティックファーストビュー
 * 短画面スマホ（360×667等）でも上下圧迫・見切れが起きないよう min-h-[100svh] h-auto（PCは固定高さ）で設計
 */
export function EnglishSwimHero() {
  return (
    <section className="relative min-h-[100svh] h-auto lg:min-h-[680px] lg:h-[100svh] lg:max-h-[940px] w-full overflow-hidden flex flex-col justify-between border-b border-[#D6EAF2] bg-[#0B394F]">
      {/* フルブリード背景写真（トップページ公式写真・LCP最優先プリロード） */}
      <div className="absolute inset-0 pointer-events-none select-none">
        <Image
          src={heroKickboardPhoto}
          alt="ビート板を持ってプールで笑顔で泳ぐ子ども（Swim Partners English Swim のイメージ）"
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
          className="absolute inset-0 bg-gradient-to-b from-[#072B3E]/58 via-[#093247]/30 to-[#062231]/72"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_44%,rgba(8,42,58,0.1)_0%,rgba(5,28,40,0.52)_100%)]"
        />
      </div>

      {/* 中央メインコンテンツ（モバイル縦積み／PCは左右に配置し中央の笑顔を主役に） */}
      <div className="relative z-10 flex-1 flex items-center w-full max-w-6xl mx-auto px-4 sm:px-8 pt-16 sm:pt-24 pb-4">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 items-center gap-y-3 sm:gap-y-4 lg:gap-y-0">
          {/* Block A：純白モノクロ版公式ロゴ＋英語水泳属性（PC左） */}
          <div className="lg:col-span-4 lg:col-start-1 text-center lg:text-left space-y-1.5 sm:space-y-2 drop-shadow-[0_2px_12px_rgba(4,22,34,0.48)]">
            <p className="text-[10px] sm:text-[11px] font-semibold tracking-[0.22em] text-white/90 uppercase">
              ENGLISH × 1-ON-1 SWIMMING
            </p>
            <div className="py-0.5 sm:py-1 flex justify-center lg:justify-start">
              <Image
                src="/logo_wide_hero.png"
                alt="Swim Partners（スイムパートナーズ）"
                width={1024}
                height={245}
                priority
                className="h-8 sm:h-11 lg:h-12 xl:h-[52px] w-auto object-contain"
              />
            </div>
            <p className="pt-0.5 text-[11px] sm:text-xs font-medium tracking-[0.04em] text-white/95 leading-relaxed">
              東京都内全域・横浜対応｜子ども初心者向け
              <br />
              英語 × マンツーマン水泳
            </p>
            <div className="pt-0.5 sm:pt-1 flex justify-center lg:justify-start">
              <span className="sp-num inline-flex items-center px-3 py-1 rounded-full bg-white/15 backdrop-blur-sm border border-white/40 text-[11px] font-semibold text-white whitespace-nowrap">
                モニター体験 8,000円・60分・入会金0円
              </span>
            </div>
          </div>

          {/* Block B：主役日本語キャッチコピー＋リード文（PC右：中央3列は子どもの笑顔用に空ける） */}
          <div className="lg:col-span-5 lg:col-start-8 text-center lg:text-left space-y-1.5 sm:space-y-2.5 drop-shadow-[0_2px_14px_rgba(4,22,34,0.52)]">
            <h1 className="text-[22px] sm:text-[30px] lg:text-[26px] xl:text-[30px] font-bold leading-[1.42] sm:leading-[1.5] tracking-[0.01em] text-white">
              日本語に逃げない
              <br className="sm:hidden" />
              英語環境を、
              <br />
              1対1の水泳レッスンで。
            </h1>
            <p className="text-[12px] sm:text-sm text-white/95 leading-[1.7] sm:leading-[1.75] tracking-[0.02em]">
              専任講師によるオールイングリッシュ指導。
              <br className="sm:hidden" />
              1回の送迎・60分で、生きた英語と泳力を同時に。
            </p>
          </div>

          {/* Block C：2大体験申込ピル型CTA＋安心マイクロコピー */}
          <div className="lg:col-span-12 mt-2 sm:mt-7 lg:mt-14 flex flex-col items-center text-center">
            <div className="w-full max-w-[340px] sm:max-w-none flex flex-col sm:flex-row items-center justify-center gap-2.5 sm:gap-4">
              <TrialCtaButton
                pos="hero"
                label="モニター体験を申し込む（8,000円）"
                variant="hero"
              />
              <LineCtaButton
                pos="hero"
                label="日本語でLINE相談する"
                variant="hero"
              />
            </div>

            <div className="sp-num mt-2.5 sm:mt-3 space-y-0.5 text-[11px] sm:text-xs font-medium tracking-[0.02em] text-white/95 leading-relaxed drop-shadow-[0_1px_6px_rgba(4,22,34,0.55)]">
              <p>品川・目黒・港・世田谷・湾岸・横浜へ出張</p>
              <p className="text-white/85">
                24時間Web受付・事務局は日本語対応
                <br className="sm:hidden" />
                （フォーム送信時点の決済なし）
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 下部中央 SCROLL DOWN インジケーター */}
      <div className="relative z-10 flex flex-col items-center justify-end pt-1 pb-0 pointer-events-none select-none">
        <span className="text-[10px] font-semibold tracking-[0.26em] text-white/90 uppercase drop-shadow-[0_1px_6px_rgba(4,22,34,0.5)]">
          SCROLL DOWN
        </span>
        <div className="relative mt-1.5 sm:mt-2 w-px h-5 sm:h-12 bg-white/35 overflow-hidden">
          <span className="sp-scroll-line-pulse absolute inset-x-0 top-0 h-4 sm:h-5 bg-white" />
        </div>
      </div>
    </section>
  );
}
