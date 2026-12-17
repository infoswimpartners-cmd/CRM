'use client';

import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check } from 'lucide-react';
import {
  ONE_ON_ONE_PLANS,
  PAIR_PLANS,
  TRANSPARENCY_RULES,
  PlanItem,
} from './content';
import { CtaButtonGroup, TrialCtaButton } from './CtaLinks';
import { EASE_SMOOTH } from './MotionPrimitives';

type PlanCategory = 'one_on_one' | 'pair';

const TAB_ITEMS: Array<{ id: PlanCategory; label: string }> = [
  { id: 'one_on_one', label: 'マンツーマン（1対1）' },
  { id: 'pair', label: '兄弟・お友達ペア（2名）' },
];

/**
 * 料金プランカード（通貨記号重複なし「8,000円（税込）」統一表記）
 */
function PlanCard({ plan }: { plan: PlanItem }) {
  return (
    <div
      className={`group rounded-2xl border p-5 sm:p-8 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:border-[#0E4D64] flex flex-col justify-between ${
        plan.isRecommended
          ? 'border-[#0E4D64] bg-[#F4FAFC]'
          : 'border-[#D6EAF2] bg-white/94'
      }`}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-base sm:text-lg font-bold text-[#2D3748] leading-snug">
            {plan.name}
          </h3>
          {plan.badge && (
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold whitespace-nowrap ${
                plan.isRecommended
                  ? 'bg-[#0E4D64] text-white'
                  : 'bg-[#E6F4F9] text-[#0E4D64] border border-[#CBE6F0]'
              }`}
            >
              {plan.badge}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-baseline gap-1.5 pb-4 mb-4 border-b border-[#D6EAF2]">
          <span className="sp-num text-3xl sm:text-4xl font-bold tracking-tight text-[#0E4D64]">
            {plan.priceMain}
          </span>
          <span className="text-xs sm:text-sm font-medium text-[#475569]">
            {plan.priceUnit}
          </span>
        </div>

        <p className="sp-num text-xs sm:text-sm font-bold text-[#0E4D64] mb-2">
          {plan.perLessonNote}
        </p>

        {plan.subDetail && (
          <p className="sp-num text-[11px] sm:text-xs text-[#475569] leading-relaxed mb-3">
            {plan.subDetail}
          </p>
        )}

        <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
          {plan.description}
        </p>
      </div>
    </div>
  );
}

/**
 * 料金・コース案内セクション（トップページ SitePricingSection + PricingTabsSection と完全統一）
 */
export function PricingSection() {
  const [activeTab, setActiveTab] = useState<PlanCategory>('one_on_one');
  const prefersReduced = useReducedMotion();

  const activePlans =
    activeTab === 'one_on_one' ? ONE_ON_ONE_PLANS : PAIR_PLANS;

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const nextIndex =
        e.key === 'ArrowRight'
          ? (index + 1) % TAB_ITEMS.length
          : (index - 1 + TAB_ITEMS.length) % TAB_ITEMS.length;
      setActiveTab(TAB_ITEMS[nextIndex].id);
    }
  };

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* 初回モニター体験バナー枠（トップページ SitePricingSection と同一の淡い水色バナー） */}
      <div className="bg-[#E6F4F9]/92 rounded-2xl border border-[#CBE6F0] p-5 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6">
        <div className="space-y-2">
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-white border border-[#CBE6F0] text-[#0E4D64] text-xs font-bold">
            モニター体験受付中
          </span>
          <h3 className="text-lg sm:text-2xl font-bold text-[#2D3748] leading-snug">
            初回限定 モニター体験レッスン
            <span className="block sm:inline sm:ml-2 text-sm sm:text-lg font-bold text-[#0E4D64] sp-num">
              60分・オールイングリッシュ
            </span>
          </h3>
          <p className="sp-num text-xs sm:text-sm text-[#475569] leading-relaxed">
            マンツーマン 8,000円（税込）
            <br className="sm:hidden" />
            <span className="hidden sm:inline"> ／ </span>
            ペア 6,000円/名（2名合計 12,000円・税込）
          </p>
          <p className="text-[11px] sm:text-xs font-medium text-[#0E4D64] leading-relaxed">
            24時間Web受付・事務局にて日程調整のうえ確定連絡
            <br className="sm:hidden" />
            （フォーム送信時点の決済なし）
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 shrink-0">
          <div className="md:text-right">
            <span className="sp-num text-3xl sm:text-4xl font-bold text-[#0E4D64]">
              8,000
            </span>
            <span className="text-xs sm:text-sm font-medium text-[#475569] ml-1">
              円（税込）
            </span>
          </div>
          <TrialCtaButton pos="pricing_banner" label="モニター体験を申し込む" />
        </div>
      </div>

      {/* タブ切替（360px幅でも横スクロールなし・均等2分割ピル＋白Sliding Indicator） */}
      <div className="flex flex-col items-center">
        <div
          role="tablist"
          aria-label="受講形態別の料金プラン"
          className="w-full max-w-md sm:w-auto sm:max-w-full grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 sm:p-1.5 rounded-full bg-[#EEF7FA] border border-[#D6EAF2]"
        >
          {TAB_ITEMS.map((tab, index) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleKeyDown(e, index)}
                className={`relative z-10 rounded-full px-2 sm:px-6 py-2.5 text-[11px] sm:text-sm font-bold whitespace-nowrap flex items-center justify-center gap-1.5 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E4D64] ${
                  isSelected
                    ? 'text-[#0E4D64]'
                    : 'text-[#475569] hover:text-[#2D3748]'
                }`}
              >
                {isSelected &&
                  (prefersReduced ? (
                    <span
                      className="absolute inset-0 -z-10 rounded-full bg-white border border-[#D6EAF2]"
                      aria-hidden="true"
                    />
                  ) : (
                    <motion.span
                      layoutId="english-pricing-pill"
                      transition={{ duration: 0.35, ease: EASE_SMOOTH }}
                      className="absolute inset-0 -z-10 rounded-full bg-white border border-[#D6EAF2]"
                      aria-hidden="true"
                    />
                  ))}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-[#475569] text-center leading-relaxed">
          月額プランはすべて{' '}
          <span className="sp-num font-bold text-[#0E4D64] whitespace-nowrap">
            入会金 0円・年会費 0円
          </span>
          <br className="sm:hidden" />
          <span className="hidden sm:inline">・</span>
          <span className="sp-num font-bold text-[#0E4D64] whitespace-nowrap">
            コーチ指名料 0円
          </span>
          （すべて1回60分・税込）
        </p>
      </div>

      {/* タブパネル：料金プラン一覧 */}
      <div
        role="tabpanel"
        aria-labelledby={`tab-${activeTab}`}
        tabIndex={0}
        className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6"
      >
        {activePlans.map((plan) => (
          <PlanCard key={plan.id} plan={plan} />
        ))}
      </div>

      {/* コスト比較カード（英会話＋パーソナル水泳を別々に通う場合との比較） */}
      <div className="rounded-2xl border border-[#D6EAF2] bg-white/94 p-5 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <p className="text-xs font-bold tracking-widest uppercase text-[#0E4D64]">
              VALUE COMPARISON
            </p>
            <h3 className="text-lg sm:text-xl font-bold text-[#2D3748] leading-snug">
              英語と水泳を別々に通うより、
              <br className="sm:hidden" />
              費用も送迎もスマートに両立。
            </h3>
            <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
              マンツーマン英会話とパーソナル水泳を別々のスクールで受講する場合と比べ、月4回レギュラープランなら1回の送迎で英語のインプットと水泳指導を同時に受けられます。
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full lg:w-auto lg:min-w-[420px]">
            <div className="rounded-xl border border-[#D6EAF2] bg-[#F4FAFC] p-4 space-y-1.5">
              <p className="text-xs font-bold text-[#475569]">
                別々に通う場合（目安）
              </p>
              <p className="sp-num text-xs text-[#475569]">
                英会話 月2〜2.8万円＋水泳 月3.2〜3.4万円
              </p>
              <p className="sp-num text-lg font-bold text-[#2D3748]">
                合計 月5〜6万円
              </p>
              <p className="text-xs text-[#475569]">＋ 週2回の送迎が必要</p>
            </div>

            <div className="rounded-xl border border-[#0E4D64] bg-[#E6F4F9] p-4 space-y-1.5">
              <p className="text-xs font-bold text-[#0E4D64]">
                Swim Partners（月4回）
              </p>
              <p className="text-xs text-[#2D3748]">
                オールイングリッシュ × 1対1水泳
              </p>
              <p className="sp-num text-lg font-bold text-[#0E4D64]">
                月額 48,000円（税込）
              </p>
              <p className="text-xs font-bold text-[#0E4D64]">
                送迎1回でどちらも完結
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 透明性ボックス（トップページ SitePricingSection の実費注釈と同スタイル） */}
      <div className="bg-white/94 rounded-2xl border border-[#D6EAF2] p-5 sm:p-7 space-y-3 text-xs sm:text-sm text-[#475569]">
        <p className="font-bold text-[#2D3748]">
          追加費用・キャンセル規定についての大切なご案内
        </p>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {TRANSPARENCY_RULES.map((rule) => (
            <li
              key={rule}
              className="flex items-start gap-2.5 text-xs sm:text-sm text-[#2D3748] leading-relaxed"
            >
              <Check
                className="w-4 h-4 text-[#0E4D64] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span className="sp-num">{rule}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* CTAグループ */}
      <div className="flex flex-col items-center gap-3 pt-1">
        <CtaButtonGroup pos="pricing" align="center" />
        <p className="text-xs text-[#475569] text-center leading-relaxed">
          ※フォーム送信時点での決済はありません。
          <br className="sm:hidden" />
          24時間Web受付のうえ、事務局にて講師と日程調整し確定をご連絡いたします。
        </p>
      </div>
    </div>
  );
}
