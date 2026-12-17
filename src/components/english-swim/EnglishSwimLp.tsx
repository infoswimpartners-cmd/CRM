import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Check, MapPin, Calendar, Globe } from 'lucide-react';
import { BrandMarqueeBand } from '@/components/site/BrandMarqueeBand';
import {
  COMPARISON_ROWS,
  HOW_TO_START_STEPS,
  INSTRUCTOR_PROFILE,
  LESSON_PHRASES,
  TARGET_AREAS,
  WHY_REASONS,
  WORRIES_FOR_PARENTS,
} from './content';
import {
  InstructorPortraitFrame,
  ReasonEnglishIllustration,
  ReasonPrivateIllustration,
  ReasonSupportIllustration,
  TprImmersionIllustration,
} from './EditorialIllustrations';
import { EnglishSwimHeader } from './EnglishSwimHeader';
import { EnglishSwimHero } from './EnglishSwimHero';
import { AreaTrialLink, CtaButtonGroup } from './CtaLinks';
import {
  LpMotionProvider,
  ScrollReveal,
  StaggerContainer,
  StaggerItem,
  StepProgressTrack,
} from './MotionPrimitives';
import { PricingSection } from './PricingSection';
import { FaqAccordion } from './FaqAccordion';
import { StickyMobileCta } from './StickyMobileCta';

const REASON_ILLUSTRATIONS = [
  <ReasonEnglishIllustration key="en" />,
  <ReasonPrivateIllustration key="pr" />,
  <ReasonSupportIllustration key="sp" />,
];

interface SectionHeadingProps {
  eyebrow: string;
  children: React.ReactNode;
  lead?: React.ReactNode;
}

function SectionHeading({ eyebrow, children, lead }: SectionHeadingProps) {
  return (
    <div className="text-center max-w-2xl mx-auto space-y-3">
      <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
        {eyebrow}
      </p>
      <h2 className="text-2xl sm:text-3xl font-bold text-[#2D3748]">
        {children}
      </h2>
      {lead && (
        <p className="text-sm sm:text-base text-[#475569] leading-[1.85]">
          {lead}
        </p>
      )}
    </div>
  );
}

/**
 * 子ども初心者向け「英語 × マンツーマン水泳」LP
 * 公開トップページ（/site）と完全統一された水中背景・シネマティックFV・白ガラスカード構成
 */
export function EnglishSwimLp() {
  return (
    <LpMotionProvider>
      <EnglishSwimHeader />

      <main className="relative z-10 flex-1">
        {/* 1. ファーストビュー（全面写真シネマティックFV・トップページ統一） */}
        <EnglishSwimHero />

        {/* 1.5 FV直下セクション区切り：SWIM PARTNERS 無限ループマーキー帯 */}
        <BrandMarqueeBand />

        {/* 1.8 サービス要点サマリー枠（SiteSummaryBox 統一デザイン） */}
        <section
          aria-label="Swim Partners English Swim 要点サマリー"
          className="relative z-10 py-6 sm:py-9 bg-transparent border-b border-[#CBE6F0]/80"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#D6EAF2]">
                <span className="text-[11px] font-bold tracking-widest uppercase text-[#0E4D64]">
                  Summary
                </span>
                <span className="text-xs font-bold text-[#2D3748]">
                  英語 × マンツーマン水泳 サービス概要
                </span>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 text-xs sm:text-[13px] leading-relaxed">
                <div className="space-y-1">
                  <dt className="font-bold text-[#0E4D64]">レッスン形式</dt>
                  <dd className="text-[#475569]">
                    専任英語対応インストラクターによるオールイングリッシュの完全1対1（または2名ペア）水泳レッスン（3歳〜小学6年生初心者対象／大人も相談可）
                  </dd>
                </div>
                <div className="space-y-1 sm:border-l sm:border-[#D6EAF2] sm:pl-5">
                  <dt className="font-bold text-[#0E4D64]">出張エリア・曜日</dt>
                  <dd className="text-[#475569]">
                    東京都内全域（品川・目黒・港・世田谷・渋谷・湾岸エリア等）＆横浜エリアのご希望プールへ出張。ご希望の曜日・時間帯に合わせて柔軟調整
                  </dd>
                </div>
                <div className="space-y-1 lg:border-l lg:border-[#D6EAF2] lg:pl-5">
                  <dt className="font-bold text-[#0E4D64]">料金・モニター体験</dt>
                  <dd className="sp-num text-[#475569]">
                    モニター体験 8,000円（税込）／ペア体験 6,000円/名（2名合計 12,000円）。月4回 48,000円、単発 14,000円、入会金・年会費・コーチ指名料 0円
                  </dd>
                </div>
                <div className="space-y-1 sm:border-l sm:border-[#D6EAF2] sm:pl-5">
                  <dt className="font-bold text-[#0E4D64]">日本語サポート</dt>
                  <dd className="text-[#475569]">
                    予約・ヒアリング・日程調整はすべて日本語で事務局が全面対応。24時間Web受付のうえ確定連絡（送信時決済なし）
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        {/* 2. 共感・お悩み提示（For Parents）: bg-white/50 */}
        <section className="py-14 sm:py-24 lg:py-32 bg-white/50 border-b border-[#E2EFF4]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-14">
            <ScrollReveal>
              <SectionHeading
                eyebrow="For Parents"
                lead={
                  <>
                    お子さまの将来のために
                    <br className="sm:hidden" />
                    「英語」も「水泳」も大切にしたい。
                    <br className="hidden sm:inline" />
                    だからこそ生まれる、日々の迷いに寄り添います。
                  </>
                }
              >
                習い事選びで、
                <br className="sm:hidden" />
                こんなお悩みはありませんか？
              </SectionHeading>
            </ScrollReveal>

            <StaggerContainer className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
              {WORRIES_FOR_PARENTS.map((worry) => (
                <StaggerItem key={worry.number}>
                  <div className="h-full rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-8 space-y-3 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
                    <span className="sp-num inline-flex items-center px-3 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-xs font-bold tracking-wider">
                      CASE {worry.number}
                    </span>
                    <h3 className="text-base sm:text-lg font-bold text-[#2D3748] leading-snug">
                      {worry.title}
                    </h3>
                    <p className="text-sm text-[#475569] leading-[1.85]">
                      {worry.description}
                    </p>
                  </div>
                </StaggerItem>
              ))}
            </StaggerContainer>
          </div>
        </section>

        {/* 3. 選ばれる3つの理由（Why Swim Partners）: bg-transparent（トップページ Features と同構造） */}
        <section
          id="why"
          className="py-14 sm:py-24 lg:py-32 bg-transparent border-b border-[#CBE6F0]/80 scroll-mt-20"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-16">
            <ScrollReveal>
              <SectionHeading
                eyebrow="Why Swim Partners"
                lead={
                  <>
                    一般の集団スイミングでも、
                    <br className="sm:hidden" />
                    机上の英会話でもない。
                    <br />
                    「体で覚える英語」と
                    <br className="sm:hidden" />
                    「1対1の丁寧な指導」を両立した
                    <br className="sm:hidden" />
                    新しい選択肢です。
                  </>
                }
              >
                Swim Partners が選ばれる
                <br className="sm:hidden" />
                3つの理由
              </SectionHeading>
            </ScrollReveal>

            <div className="space-y-6 sm:space-y-14">
              {WHY_REASONS.map((reason, idx) => {
                const isReversed = idx % 2 === 1;
                return (
                  <ScrollReveal key={reason.number} delay={idx * 0.08}>
                    <article className="grid grid-cols-1 md:grid-cols-12 gap-5 lg:gap-12 items-center bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-10">
                      <div
                        className={`md:col-span-5 flex items-center justify-center bg-[#F3F9FB] rounded-2xl border border-[#CBE6F0] p-4 sm:p-6 ${
                          isReversed ? 'md:order-2' : ''
                        }`}
                      >
                        {REASON_ILLUSTRATIONS[idx]}
                      </div>

                      <div
                        className={`md:col-span-7 space-y-3.5 ${
                          isReversed ? 'md:order-1' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="sp-num px-3 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-xs font-bold tracking-wider">
                            REASON {reason.number}
                          </span>
                          <span className="text-[11px] font-semibold tracking-widest uppercase text-[#475569]">
                            {reason.eyebrow}
                          </span>
                        </div>
                        <h3 className="text-lg sm:text-[21px] font-bold text-[#2D3748] leading-snug">
                          {reason.title}
                        </h3>
                        <p className="sp-body text-[#475569]">
                          {reason.description}
                        </p>
                        <ul className="space-y-2 pt-1">
                          {reason.points.map((point) => (
                            <li
                              key={point}
                              className="flex items-start gap-2.5 text-xs sm:text-sm text-[#2D3748] leading-relaxed"
                            >
                              <Check
                                className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                              <span>{point}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </article>
                  </ScrollReveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. 一般的な英語水泳スクールとの違い（Comparison）: bg-white/50 */}
        <section className="py-14 sm:py-24 lg:py-32 bg-white/50 border-b border-[#E2EFF4]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-12">
            <ScrollReveal>
              <SectionHeading
                eyebrow="Comparison"
                lead={
                  <>
                    通いやすさ・英語の純度・
                    <br className="sm:hidden" />
                    保護者さまの負担まで、
                    <br />
                    一般的なバイリンガル水泳教室との違いを
                    <br className="sm:hidden" />
                    整理しました。
                  </>
                }
              >
                一般的なバイリンガル
                <br className="sm:hidden" />
                水泳教室との違い
              </SectionHeading>
            </ScrollReveal>

            <ScrollReveal delay={0.08}>
              {/* PC向け 清潔な2列比較テーブル */}
              <div className="hidden md:block overflow-hidden rounded-2xl border border-[#D6EAF2] bg-white/94">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#D6EAF2]">
                      <th className="w-44 bg-[#F4FAFC] px-6 py-4 text-xs font-bold tracking-wider text-[#475569]">
                        比較項目
                      </th>
                      <th className="bg-[#F4FAFC] px-6 py-4 text-sm font-bold text-[#475569]">
                        一般的なバイリンガル水泳教室
                      </th>
                      <th className="bg-[#E6F4F9] px-6 py-4 text-sm font-bold text-[#0E4D64] border-l-2 border-[#0E4D64]">
                        Swim Partners English Swim
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6EAF2]">
                    {COMPARISON_ROWS.map((row) => (
                      <tr key={row.item}>
                        <th className="bg-white px-6 py-4 text-sm font-bold text-[#2D3748] align-top">
                          {row.item}
                        </th>
                        <td className="bg-white px-6 py-4 text-sm text-[#475569] leading-relaxed align-top">
                          {row.general}
                        </td>
                        <td className="bg-[#E6F4F9]/55 px-6 py-4 text-sm font-bold text-[#0E4D64] leading-relaxed align-top border-l-2 border-[#0E4D64]">
                          <span className="inline-flex items-start gap-2">
                            <Check
                              className="w-4 h-4 text-[#0E4D64] shrink-0 mt-1"
                              aria-hidden="true"
                            />
                            <span className="sp-num">{row.ours}</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* SP向け 360px幅でもはみ出さない対比カード */}
              <div className="md:hidden space-y-3">
                {COMPARISON_ROWS.map((row) => (
                  <div
                    key={row.item}
                    className="rounded-2xl border border-[#D6EAF2] overflow-hidden bg-white/94"
                  >
                    <div className="bg-[#F4FAFC] px-4 py-2.5 border-b border-[#D6EAF2] text-xs font-bold text-[#2D3748]">
                      {row.item}
                    </div>
                    <div className="grid grid-cols-1 divide-y divide-[#D6EAF2]">
                      <div className="px-4 py-3 space-y-1">
                        <p className="text-[11px] font-medium text-[#475569]">
                          一般的な教室
                        </p>
                        <p className="text-xs text-[#475569] leading-relaxed">
                          {row.general}
                        </p>
                      </div>
                      <div className="px-4 py-3.5 bg-[#E6F4F9]/70 border-l-2 border-[#0E4D64] space-y-1">
                        <p className="text-[11px] font-bold text-[#0E4D64]">
                          Swim Partners
                        </p>
                        <p className="text-xs font-bold text-[#0E4D64] leading-relaxed flex items-start gap-1.5">
                          <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                          <span className="sp-num">{row.ours}</span>
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* 5. 英語ゼロ・水泳ゼロでも楽しめる理由（Lesson Style）: bg-transparent */}
        <section
          id="lesson-style"
          className="py-14 sm:py-24 lg:py-32 bg-transparent border-b border-[#CBE6F0]/80 scroll-mt-20"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-14">
            <ScrollReveal>
              <SectionHeading
                eyebrow="Lesson Style"
                lead={
                  <>
                    「英語がわからなくて泣いてしまわない？」
                    <br className="sm:hidden" />
                    というご不安に。
                    <br />
                    身振り・実演と反復フレーズで、
                    <br className="sm:hidden" />
                    日本語に訳さず直感で理解できる設計です。
                  </>
                }
              >
                英語ゼロ・水泳ゼロでも
                <br className="sm:hidden" />
                安心して楽しめる理由
              </SectionHeading>
            </ScrollReveal>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              <ScrollReveal className="lg:col-span-6">
                <TprImmersionIllustration />
              </ScrollReveal>

              <div className="lg:col-span-6 space-y-4">
                <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
                  IN-POOL PHRASE EXAMPLES
                </p>
                <div className="space-y-3">
                  {LESSON_PHRASES.map((item) => (
                    <div
                      key={item.phrase}
                      className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-5 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1.5">
                        <span className="text-base sm:text-lg font-bold text-[#0E4D64]">
                          {item.phrase}
                        </span>
                        <span className="text-xs font-bold text-[#0E4D64] bg-[#E6F4F9] px-3 py-0.5 rounded-full">
                          {item.meaning}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                        {item.gestureNote}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <ScrollReveal delay={0.1}>
              <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-6 sm:p-8 space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-bold text-[#0E4D64]">
                  <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>保護者さまとの窓口は100%日本語対応</span>
                </div>
                <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                  事前のヒアリング・ご予約・日程変更・レッスン後のご要望共有まで、すべて Swim Partners 事務局が日本語でサポートします。主な対象は3歳〜小学6年生の初心者ですが、大人初心者の受講も別途ご相談いただけます。
                </p>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* 6. 対応エリア（Supported Areas）: bg-white/50 */}
        <section
          id="areas"
          className="py-14 sm:py-24 lg:py-32 bg-white/50 border-b border-[#E2EFF4] scroll-mt-20"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-14">
            <ScrollReveal>
              <SectionHeading
                eyebrow="Supported Areas"
                lead={
                  <>
                    固定校舎への遠方送迎や
                    <br className="sm:hidden" />
                    キャンセル待ちは不要です。
                    <br />
                    品川・目黒・港・世田谷・湾岸・横浜など
                    <br className="sm:hidden" />
                    身近なプールへ出張します。
                  </>
                }
              >
                東京都内全域・横浜エリアの
                <br className="sm:hidden" />
                ご希望プールへ出張
              </SectionHeading>
            </ScrollReveal>

            <StaggerContainer className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
              {TARGET_AREAS.map((area) => (
                <StaggerItem key={area.slug} className="flex">
                  <article className="w-full rounded-2xl border border-[#D6EAF2] bg-white/94 p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
                    <div className="space-y-2.5">
                      <div className="space-y-1.5">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-[11px] font-bold whitespace-nowrap">
                          {area.badge}
                        </span>
                        <h3 className="text-base sm:text-lg font-bold text-[#2D3748]">
                          {area.title}
                        </h3>
                      </div>
                      <p className="flex items-start gap-1.5 text-xs font-bold text-[#0E4D64] leading-relaxed">
                        <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{area.stations}</span>
                      </p>
                      <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                        {area.appeal}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[#D6EAF2]">
                      <AreaTrialLink areaSlug={area.slug} areaTitle={area.title} />
                    </div>
                  </article>
                </StaggerItem>
              ))}
            </StaggerContainer>

            <ScrollReveal delay={0.08}>
              <div className="rounded-2xl border border-[#CBE6F0] bg-[#F3F9FB] p-5 sm:p-7 space-y-2 text-xs sm:text-sm text-[#475569] leading-relaxed">
                <p className="font-bold text-[#0E4D64]">
                  新宿・杉並・文京・中央・多摩エリアなど、その他東京都内全域も幅広く対応しています
                </p>
                <p>
                  最寄駅周辺の公営温水プールに加え、管理規約・施設規定で外部コーチの同伴利用が許可されているマンション共用プールやホテルプールへの出張も可能です（※具体的な公営施設名は施設規定への配慮から公開ページ上では非掲載とし、体験のご相談時に個別にご案内しております）。
                </p>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* 7. 担当講師のご紹介（Instructor）: bg-transparent（トップページ Coach 枠と統一） */}
        <section
          id="instructor"
          className="py-14 sm:py-24 lg:py-32 bg-transparent border-b border-[#CBE6F0]/80 scroll-mt-20"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-12">
            <ScrollReveal>
              <SectionHeading
                eyebrow="Instructor"
                lead="英語での分かりやすい指導経験を持つインストラクターと、Swim Partners 監修の水泳指導メソッドを掛け合わせてサポートします。"
              >
                担当講師のご紹介
              </SectionHeading>
            </ScrollReveal>

            <ScrollReveal delay={0.08}>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 lg:gap-12 items-center bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-10">
                <div className="md:col-span-5">
                  <InstructorPortraitFrame
                    name={INSTRUCTOR_PROFILE.name}
                    initials={INSTRUCTOR_PROFILE.initials}
                    photoUrl={INSTRUCTOR_PROFILE.photoUrl}
                  />
                </div>

                <div className="md:col-span-7 space-y-5">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E6F4F9] border border-[#CBE6F0] text-[#0E4D64] text-xs font-bold whitespace-nowrap">
                        モニター体験受付中
                      </span>
                      <span className="text-xs font-bold text-[#0E4D64]">
                        {INSTRUCTOR_PROFILE.role}
                      </span>
                    </div>
                    <h3 className="text-xl sm:text-2xl lg:text-3xl font-bold text-[#2D3748]">
                      {INSTRUCTOR_PROFILE.name}
                      {INSTRUCTOR_PROFILE.nameJa && (
                        <span className="block sm:inline sm:ml-3 text-sm font-medium tracking-wider text-[#475569] mt-1 sm:mt-0">
                          （{INSTRUCTOR_PROFILE.nameJa}）
                        </span>
                      )}
                    </h3>
                    {INSTRUCTOR_PROFILE.originCountry && (
                      <p className="text-xs text-[#475569]">
                        出身：{INSTRUCTOR_PROFILE.originCountry}
                      </p>
                    )}
                  </div>

                  <ul className="space-y-2.5">
                    {INSTRUCTOR_PROFILE.facts.map((fact) => (
                      <li
                        key={fact}
                        className="flex items-start gap-2.5 text-xs sm:text-sm text-[#2D3748] leading-relaxed"
                      >
                        <Check
                          className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{fact}</span>
                      </li>
                    ))}
                  </ul>

                  {INSTRUCTOR_PROFILE.personalMessage && (
                    <blockquote className="rounded-xl border border-[#D6EAF2] bg-[#F4FAFC] p-4 text-xs sm:text-sm text-[#2D3748] leading-relaxed">
                      {INSTRUCTOR_PROFILE.personalMessage}
                    </blockquote>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="rounded-xl border border-[#D6EAF2] bg-[#F4FAFC] p-3.5 space-y-1">
                      <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#0E4D64]">
                        <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>対応エリア</span>
                      </p>
                      <p className="text-xs text-[#475569] leading-relaxed">
                        {INSTRUCTOR_PROFILE.areas}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[#D6EAF2] bg-[#F4FAFC] p-3.5 space-y-1">
                      <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#0E4D64]">
                        <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>稼働目安</span>
                      </p>
                      <p className="text-xs text-[#475569] leading-relaxed">
                        {INSTRUCTOR_PROFILE.schedule}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* 8. 体験〜スタートの流れ（How to Start）: bg-white/50 */}
        <section
          id="how-to-start"
          className="py-14 sm:py-24 lg:py-32 bg-white/50 border-b border-[#E2EFF4] scroll-mt-20"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-16">
            <ScrollReveal>
              <SectionHeading
                eyebrow="How to Start"
                lead={
                  <>
                    24時間Web受付のうえ、
                    <br className="sm:hidden" />
                    事務局にて講師と日程を調整して確定をご連絡いたします。
                  </>
                }
              >
                体験からスタートまでの流れ
              </SectionHeading>
            </ScrollReveal>

            <StepProgressTrack>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 pl-10 md:pl-0">
                {HOW_TO_START_STEPS.map((item, idx) => (
                  <ScrollReveal
                    key={item.step}
                    delay={idx * 0.09}
                    className="relative flex"
                  >
                    {/* モバイル左ライン上のノード */}
                    <span
                      aria-hidden="true"
                      className="md:hidden absolute -left-[30px] top-6 w-3 h-3 rounded-full bg-white border-2 border-[#0E4D64]"
                    />

                    {/* PC上ライン上のステップ番号 */}
                    <span
                      aria-hidden="true"
                      className="hidden md:flex absolute left-1/2 -translate-x-1/2 -top-2 w-12 h-12 rounded-full bg-white border-2 border-[#0E4D64] items-center justify-center sp-num text-sm font-bold text-[#0E4D64] z-10"
                    >
                      {idx + 1}
                    </span>

                    <article className="w-full md:mt-14 bg-white rounded-2xl border border-[#D6EAF2] p-6 sm:p-7 flex flex-col gap-4 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="sp-num inline-flex items-center px-3.5 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-xs font-bold tracking-wider">
                          {item.step}
                        </span>
                        <span className="sp-num text-[11px] font-bold text-[#0E4D64]">
                          {item.note}
                        </span>
                      </div>

                      <div className="space-y-2">
                        <h3 className="text-base sm:text-lg font-bold text-[#2D3748] leading-snug">
                          {item.title}
                        </h3>
                        <p className="text-sm text-[#475569] leading-[1.85]">
                          {item.description}
                        </p>
                      </div>
                    </article>
                  </ScrollReveal>
                ))}
              </div>
            </StepProgressTrack>
          </div>
        </section>

        {/* 9. 料金・コース案内（Pricing）: bg-transparent */}
        <section
          id="pricing"
          className="py-14 sm:py-24 lg:py-32 bg-transparent border-b border-[#CBE6F0]/80 scroll-mt-20"
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 sm:space-y-10">
            <ScrollReveal>
              <SectionHeading
                eyebrow="Pricing"
                lead={
                  <>
                    月額プランは入会金・年会費・
                    <br className="sm:hidden" />
                    コーチ指名料すべて 0円。
                    <br />
                    まずはモニター体験レッスンで、
                    <br className="sm:hidden" />
                    お子さまの反応をお確かめください。
                  </>
                }
              >
                料金・コースのご案内
              </SectionHeading>
            </ScrollReveal>

            <PricingSection />
          </div>
        </section>

        {/* 10. よくあるご質問（FAQ）: bg-white/50 */}
        <section
          id="faq"
          className="py-14 sm:py-24 lg:py-32 bg-white/50 border-b border-[#E2EFF4] scroll-mt-20"
        >
          <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-8">
            <ScrollReveal>
              <SectionHeading
                eyebrow="FAQ"
                lead="英語レベルやプール・キャンセル規定など、保護者さまからよくいただくご質問にお答えします。"
              >
                よくあるご質問
              </SectionHeading>
            </ScrollReveal>

            <FaqAccordion />
          </div>
        </section>

        {/* 10. クロージングCTA（トップページ CtaSection と同スタイル） */}
        <section className="relative overflow-hidden py-14 sm:py-24 lg:py-28 bg-[#D5ECF5]/35 backdrop-blur-[1px] border-t border-[#B5DCEA]/70">
          <div className="relative z-10 max-w-3xl mx-auto px-4 sm:px-6 text-center space-y-5 sm:space-y-6">
            <p className="sp-num text-xs font-bold tracking-wider text-[#0E4D64]">
              モニター体験受付中｜8,000円（税込）／ ペア 6,000円・お一人（2名合計 12,000円）
            </p>

            <h2 className="text-[20px] sm:text-3xl font-bold text-[#2D3748] leading-[1.45]">
              まずは60分のモニター体験から、
              <br />
              お子さまの笑顔を。
            </h2>

            <p className="text-sm sm:text-base text-[#475569] leading-[1.85] max-w-2xl mx-auto">
              フォーム送信時点での決済はなく、体験後の無理な勧誘も一切ありません。品川・目黒・港・世田谷ほか都内全域・横浜のご希望日時やプールのご相談など、日本語でお気軽にお問い合わせください。
            </p>

            <div className="pt-2 space-y-3">
              <CtaButtonGroup pos="closing" align="center" />

              <p className="sp-num text-xs text-[#475569] leading-relaxed">
                24時間Web受付・事務局にて講師と日程調整のうえ確定ご連絡 ／ 入会金・年会費0円 ／ 勧誘なし
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* フッター（トップページ SiteFooter と完全同デザイン） */}
      <footer className="relative z-10 bg-white/86 backdrop-blur-[3px] text-[#475569] border-t border-[#CBE6F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <Link href="/english-swim" className="inline-block">
                <Image
                  src="/logo_wide.png"
                  alt="SWIM PARTNERS"
                  width={150}
                  height={36}
                  className="h-7 w-auto object-contain"
                />
              </Link>
              <p className="text-xs font-bold text-[#0E4D64]">
                Swim Partners English Swim（東京都内全域・横浜エリア出張対応）
              </p>
            </div>

            <nav
              aria-label="関連ページ・法的表記"
              className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#475569]"
            >
              <Link
                href="/trial?course=english_swim&pos=footer"
                className="hover:text-[#0E4D64] transition-colors"
              >
                モニター体験お申し込み
              </Link>
              <Link href="/terms" className="hover:text-[#0E4D64] transition-colors">
                利用規約
              </Link>
              <Link href="/privacy" className="hover:text-[#0E4D64] transition-colors">
                プライバシーポリシー
              </Link>
            </nav>
          </div>

          <div className="mt-8 pt-6 border-t border-[#D6EAF2] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#475569]">
            <p>予約・相談・日程調整はすべて日本語で事務局がサポートいたします。</p>
            <p>© 2026 SWIM PARTNERS. All rights reserved.</p>
          </div>
        </div>
      </footer>

      <StickyMobileCta />
    </LpMotionProvider>
  );
}
