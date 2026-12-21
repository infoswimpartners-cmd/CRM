'use client';

import React, { useRef, useState, type ReactNode } from 'react';
import {
    motion,
    useReducedMotion,
    useScroll,
    useTransform,
} from 'framer-motion';
import { Check } from 'lucide-react';
import { PRICING_DATA } from '@/lib/site/site-data';
import {
    StepLessonIllustration,
    StepLineIllustration,
    StepScheduleIllustration,
} from '@/components/site/EditorialIllustrations';

/** スイムパートナーズ共通イージング（水面のように滑らか） */
export const EASE_WATER = [0.22, 1, 0.36, 1] as const;

/**
 * LINE公式風吹き出しアイコン（CTAボタン添え用）
 */
export function LineIcon({ className = 'w-4 h-4' }: { className?: string }) {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
            className={`${className} shrink-0`}
        >
            <path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63h2.386c.349 0 .63.285.63.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63.349 0 .631.285.631.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.281.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314" />
        </svg>
    );
}

/**
 * スクロール連動フェードアップ（18px、0.6s）
 */
export function ScrollReveal({
    children,
    className = '',
    delay = 0,
}: {
    children: React.ReactNode;
    className?: string;
    delay?: number;
}) {
    const shouldReduceMotion = useReducedMotion();

    if (shouldReduceMotion) {
        return <div className={className}>{children}</div>;
    }

    return (
        <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.6, delay, ease: EASE_WATER }}
            className={className}
        >
            {children}
        </motion.div>
    );
}

/**
 * Stagger付きコンテナ（90ms間隔）
 */
export function StaggerList({
    children,
    className = '',
}: {
    children: React.ReactNode;
    className?: string;
}) {
    const shouldReduceMotion = useReducedMotion();

    if (shouldReduceMotion) {
        return <div className={className}>{children}</div>;
    }

    return (
        <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.1 }}
            variants={{
                hidden: {},
                visible: {
                    transition: {
                        staggerChildren: 0.09,
                    },
                },
            }}
            className={className}
        >
            {children}
        </motion.div>
    );
}

export function StaggerItem({
    children,
    className = '',
}: {
    children: React.ReactNode;
    className?: string;
}) {
    const shouldReduceMotion = useReducedMotion();

    if (shouldReduceMotion) {
        return <div className={className}>{children}</div>;
    }

    return (
        <motion.div
            variants={{
                hidden: { opacity: 0, y: 18 },
                visible: {
                    opacity: 1,
                    y: 0,
                    transition: { duration: 0.55, ease: EASE_WATER },
                },
            }}
            className={className}
        >
            {children}
        </motion.div>
    );
}

const HOW_TO_START_STEPS: {
    stepLabel: string;
    title: string;
    badge?: string;
    desc: string;
    renderIllustration: () => ReactNode;
}[] = [
    {
        stepLabel: 'STEP. 1',
        title: 'LINE友だち追加・Webから体験申込',
        badge: '24時間Web受付（通常1〜3日以内に確定連絡）',
        desc: '公式LINEまたはWeb申込フォームから「ご希望のエリア・プール（未定も可）」と「大まかな希望日時」をお送りください。',
        renderIllustration: () => <StepLineIllustration className="w-16 h-16 shrink-0" />,
    },
    {
        stepLabel: 'STEP. 2',
        title: 'コーチと日時・場所を確定',
        desc: '女性コーチのご希望や目的に合わせて専任コーチをご案内し、無理のない日程と待ち合わせ場所を公式LINEで確定します。',
        renderIllustration: () => <StepScheduleIllustration className="w-16 h-16 shrink-0" />,
    },
    {
        stepLabel: 'STEP. 3',
        title: '体験レッスン受講（60分・休憩・着替え込み）',
        desc: '当日は現地プールでコーチと合流。まずは現在の水慣れや目標を伺い、自分のペースで6,000円・60分（休憩・着替え込み）のマンツーマン体験を楽しみます。',
        renderIllustration: () => <StepLessonIllustration className="w-16 h-16 shrink-0" />,
    },
];

/**
 * 始め方3ステップ（STEP. 1〜3）
 * PCでは横方向に、モバイルでは縦方向にスクロール連動の接続ラインが滑らかに伸びる
 */
export function EnrollmentStepsFlow() {
    const containerRef = useRef<HTMLDivElement>(null);
    const shouldReduceMotion = useReducedMotion();

    const { scrollYProgress } = useScroll({
        target: containerRef,
        offset: ['start 80%', 'end 65%'],
    });
    const lineProgress = useTransform(scrollYProgress, [0, 1], [0, 1]);

    return (
        <div ref={containerRef} className="relative">
            {/* PC用: 3カードを貫通する水平接続ライン */}
            <div
                aria-hidden="true"
                className="hidden md:block absolute top-[34px] left-[16%] right-[16%] h-px bg-[#D6EAF2]"
            />
            {!shouldReduceMotion ? (
                <motion.div
                    aria-hidden="true"
                    style={{ scaleX: lineProgress, originX: 0 }}
                    className="hidden md:block absolute top-[33.5px] left-[16%] right-[16%] h-[2px] bg-[#0E4D64]"
                />
            ) : (
                <div
                    aria-hidden="true"
                    className="hidden md:block absolute top-[33.5px] left-[16%] right-[16%] h-[2px] bg-[#0E4D64]"
                />
            )}

            {/* モバイル用: 左側の垂直接続ライン */}
            <div
                aria-hidden="true"
                className="md:hidden absolute top-6 bottom-6 left-4 w-px bg-[#D6EAF2]"
            />
            {!shouldReduceMotion ? (
                <motion.div
                    aria-hidden="true"
                    style={{ scaleY: lineProgress, originY: 0 }}
                    className="md:hidden absolute top-6 bottom-6 left-[15.5px] w-[2px] bg-[#0E4D64]"
                />
            ) : (
                <div
                    aria-hidden="true"
                    className="md:hidden absolute top-6 bottom-6 left-[15.5px] w-[2px] bg-[#0E4D64]"
                />
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8 pl-10 md:pl-0">
                {HOW_TO_START_STEPS.map((step, idx) => (
                    <ScrollReveal key={step.stepLabel} delay={idx * 0.09} className="relative flex">
                        {/* モバイル左ライン上のノード */}
                        <span
                            aria-hidden="true"
                            className="md:hidden absolute -left-[30px] top-6 w-3 h-3 rounded-full bg-white border-2 border-[#0E4D64]"
                        />

                        <article className="w-full bg-white rounded-2xl border border-[#D6EAF2] p-6 sm:p-7 flex flex-col gap-5 hover:border-[#0E4D64] hover:-translate-y-0.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
                            <div className="flex items-center justify-between gap-3">
                                <span className="sp-num inline-flex items-center px-3.5 py-1 rounded-full bg-[#E6F4F9] text-[#0E4D64] text-xs font-bold tracking-wider">
                                    {step.stepLabel}
                                </span>
                                {step.renderIllustration()}
                            </div>

                            <div className="space-y-2.5">
                                <h3 className="text-base sm:text-lg font-bold text-[#2D3748] leading-snug">
                                    {step.title}
                                </h3>
                                {step.badge && (
                                    <p className="inline-flex items-center px-2.5 py-1 rounded-md bg-[#F4FAFC] border border-[#CBE6F0] text-[11px] font-bold text-[#0E4D64] leading-snug">
                                        {step.badge}
                                    </p>
                                )}
                                <p className="text-sm text-[#475569] leading-[1.85]">
                                    {step.desc}
                                </p>
                            </div>
                        </article>
                    </ScrollReveal>
                ))}
            </div>
        </div>
    );
}

interface EnrollmentStepsSectionProps {
    id?: string;
    variant?: 'transparent' | 'white';
}

/**
 * 公開サイト全ページ共通の受講の流れ（FLOW）セクション
 */
export function EnrollmentStepsSection({
    id,
    variant = 'white',
}: EnrollmentStepsSectionProps) {
    const bgClass =
        variant === 'transparent'
            ? 'bg-transparent border-b border-[#CBE6F0]/80'
            : 'bg-white/50 border-t border-b border-[#E2EFF4]';

    return (
        <section
            id={id}
            className={`relative overflow-hidden py-14 sm:py-20 lg:py-24 ${bgClass} ${id ? 'scroll-mt-20' : ''}`}
        >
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
    );
}

type PricingTabKey = 'monthly' | 'spot_special' | 'compare';

const PRICING_TABS: { key: PricingTabKey; label: string; mobileLabel: string }[] = [
    { key: 'monthly', label: '料金プラン比較', mobileLabel: '月額・比較' },
    { key: 'spot_special', label: '単発・25m完泳保証', mobileLabel: '単発・完泳' },
    { key: 'compare', label: '他社総額比較', mobileLabel: '他社比較' },
];

/**
 * ピル型 Sliding Indicator 付き料金プラン切り替えセクション
 * モバイル(360px~)では3分割ピルタブ＋縦積みカードUI、PC(md~)では1px水平罫線の明朗テーブル
 */
export function PricingTabsSection() {
    const [activeTab, setActiveTab] = useState<PricingTabKey>('monthly');
    const shouldReduceMotion = useReducedMotion();

    return (
        <div className="space-y-6 sm:space-y-8">
            {/* Sliding Indicator ピル型タブバー（360pxでも全3タブが見切れず収まる） */}
            <div className="flex justify-center">
                <div
                    role="tablist"
                    aria-label="料金プラン切り替え"
                    className="w-full sm:w-auto grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 sm:p-1.5 rounded-full bg-[#EEF7FA] border border-[#D6EAF2]"
                >
                    {PRICING_TABS.map((tab) => {
                        const isActive = activeTab === tab.key;
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                onClick={() => setActiveTab(tab.key)}
                                className={`relative z-10 px-1.5 sm:px-6 py-2.5 rounded-full text-[11px] sm:text-sm font-bold whitespace-nowrap text-center transition-colors duration-200 ${
                                    isActive
                                        ? 'text-[#0E4D64]'
                                        : 'text-[#475569] hover:text-[#2D3748]'
                                }`}
                            >
                                {isActive &&
                                    (shouldReduceMotion ? (
                                        <span className="absolute inset-0 -z-10 rounded-full bg-white border border-[#D6EAF2]" />
                                    ) : (
                                        <motion.span
                                            layoutId="pricing-pill-indicator"
                                            transition={{ duration: 0.35, ease: EASE_WATER }}
                                            className="absolute inset-0 -z-10 rounded-full bg-white border border-[#D6EAF2]"
                                        />
                                    ))}
                                <span className="sm:hidden">{tab.mobileLabel}</span>
                                <span className="hidden sm:inline">{tab.label}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* タブ1：2プラン比較カード ＋ 月会費コース一覧 */}
            {activeTab === 'monthly' && (
                <div className="space-y-6 sm:space-y-8">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                        {/* 継続月会費プラン */}
                        <div className="bg-white rounded-2xl border border-[#0E4D64] p-5 sm:p-8 flex flex-col justify-between gap-5 sm:gap-6">
                            <div className="space-y-3.5 sm:space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#0E4D64] text-white text-[11px] font-bold tracking-wider whitespace-nowrap">
                                        続けやすい定番
                                    </span>
                                    <span className="text-xs font-medium text-[#475569] whitespace-nowrap">
                                        入会金・年会費 0円
                                    </span>
                                </div>
                                <div>
                                    <h3 className="text-lg sm:text-xl font-bold text-[#2D3748]">
                                        月会費プラン（月1回 / 月2回 / 月4回）
                                    </h3>
                                    <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">
                                        月1回から無理なく習慣化でき、ペースに合わせて月2回・月4回へステップアップ可能。入会金・年会費0円（システム管理費なし）で翌月末までの振替にも対応しています。
                                    </p>
                                </div>
                                <div className="pt-2 border-t border-[#D6EAF2] flex flex-wrap items-baseline gap-x-2 gap-y-1">
                                    <span className="sp-num text-xs font-bold text-[#0E4D64]">月1回・60分</span>
                                    <span className="sp-num text-2xl sm:text-3xl font-bold text-[#0E4D64]">
                                        ¥10,000
                                    </span>
                                    <span className="text-xs text-[#475569]">/ 月〜（税込）</span>
                                </div>
                                <ul className="space-y-2.5 text-sm text-[#2D3748]">
                                    <li className="flex items-start gap-2.5">
                                        <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-1" aria-hidden="true" />
                                        <span className="sp-num">体験 ¥6,000 → 月1回 ¥10,000 → 月2回 ¥19,000 → 月4回 ¥36,000</span>
                                    </li>
                                    <li className="flex items-start gap-2.5">
                                        <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-1" aria-hidden="true" />
                                        <span>急な予定変更も前日正午まで振替無料（翌月末まで／月1回・月2回は1回、月4回は2回）</span>
                                    </li>
                                    <li className="flex items-start gap-2.5">
                                        <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-1" aria-hidden="true" />
                                        <span>コーチ出張交通費・通常施設利用料込み（1,000円超は超過分実費、本人入場料別途）</span>
                                    </li>
                                </ul>
                            </div>
                        </div>

                        {/* 単発スポットプラン */}
                        <div className="bg-[#F4FAFC] rounded-2xl border border-[#D6EAF2] p-5 sm:p-8 flex flex-col justify-between gap-5 sm:gap-6">
                            <div className="space-y-3.5 sm:space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-white border border-[#D6EAF2] text-[#0E4D64] text-[11px] font-bold tracking-wider whitespace-nowrap">
                                        好きな時に1回から
                                    </span>
                                    <span className="text-xs font-medium text-[#475569] whitespace-nowrap">
                                        入会金 0円
                                    </span>
                                </div>
                                <div>
                                    <h3 className="text-lg sm:text-xl font-bold text-[#2D3748]">
                                        単発スポットレッスン
                                    </h3>
                                    <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">
                                        不定期なスケジュールの方や、お子様のテスト前のワンポイント対策など、必要なときだけ受講したい方向けです。
                                    </p>
                                </div>
                                <div className="pt-2 border-t border-[#D6EAF2] flex flex-wrap items-baseline gap-x-2 gap-y-1">
                                    <span className="text-xs text-[#475569]">60分コース</span>
                                    <span className="sp-num text-2xl sm:text-3xl font-bold text-[#0E4D64]">
                                        ¥10,000
                                    </span>
                                    <span className="text-xs text-[#475569]">/ 回（税込）</span>
                                </div>
                                <ul className="space-y-2.5 text-sm text-[#2D3748]">
                                    <li className="flex items-start gap-2.5">
                                        <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-1" aria-hidden="true" />
                                        <span className="sp-num">60分・90分・120分から都度予約可能</span>
                                    </li>
                                    <li className="flex items-start gap-2.5">
                                        <Check className="w-4 h-4 text-[#0E4D64] shrink-0 mt-1" aria-hidden="true" />
                                        <span>お支払いはご利用翌月5日前後の後払い決済</span>
                                    </li>
                                    <li className="flex items-start gap-2.5">
                                        <Check className="w-4 h-4 text-[#475569] shrink-0 mt-1" aria-hidden="true" />
                                        <span className="sp-num text-[#475569]">
                                            単発会員のみ別途システム管理費 年額¥{PRICING_DATA.spotSystemFeeYearly.toLocaleString()}
                                        </span>
                                    </li>
                                </ul>
                            </div>
                        </div>
                    </div>

                    {/* 月会費プラン：モバイル専用カード一覧 (md未満) */}
                    <div className="md:hidden space-y-3">
                        {PRICING_DATA.monthlyPlans.map((plan) => (
                            <article
                                key={plan.id}
                                className={`rounded-2xl border p-4 space-y-2.5 ${
                                    plan.isPopular
                                        ? 'border-[#0E4D64] bg-[#F4FAFC]'
                                        : 'border-[#D6EAF2] bg-white'
                                }`}
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                        <h4 className="sp-num text-sm font-bold text-[#2D3748] whitespace-nowrap">
                                            {plan.frequencyLabel}・{plan.durationLabel.replace('コース', '')} ¥{plan.monthlyPrice.toLocaleString()}
                                        </h4>
                                        {plan.isPopular && (
                                            <span className="px-2 py-0.5 rounded-full bg-[#0E4D64] text-white text-[10px] font-bold whitespace-nowrap">
                                                一番人気
                                            </span>
                                        )}
                                    </div>
                                    <dl className="text-right shrink-0">
                                        <dt className="sr-only">月額（税込）</dt>
                                        <dd className="sp-num text-lg font-bold text-[#0E4D64] whitespace-nowrap">
                                            ¥{plan.monthlyPrice.toLocaleString()}
                                        </dd>
                                        <dd className="text-[10px] text-[#475569]" aria-hidden="true">月額（税込）</dd>
                                    </dl>
                                </div>
                                <p className="text-xs text-[#475569] leading-relaxed">
                                    {plan.description}
                                </p>
                                <dl className="pt-2 border-t border-[#D6EAF2] grid grid-cols-2 gap-2 text-xs">
                                    <div className="flex items-baseline gap-0.5">
                                        <dt className="text-[#475569]">1回あたり：</dt>
                                        <dd className="sp-num font-bold text-[#2D3748]">
                                            ¥{plan.perLessonPrice.toLocaleString()}
                                        </dd>
                                    </div>
                                    <div className="text-right text-[#475569]">
                                        <dt className="sr-only">振替規定</dt>
                                        <dd>{plan.transferRule}</dd>
                                    </div>
                                </dl>
                            </article>
                        ))}
                    </div>

                    {/* 月会費プラン：PCテーブル (md以上) */}
                    <div
                        tabIndex={0}
                        role="region"
                        aria-label="月会費プラン一覧"
                        className="hidden md:block overflow-x-auto bg-white border border-[#D6EAF2] rounded-2xl focus-visible:outline-2 focus-visible:outline-[#0E4D64]"
                    >
                        <table className="w-full text-left border-collapse text-sm">
                            <thead>
                                <tr className="border-b border-[#D6EAF2] bg-[#F4FAFC] text-[#475569]">
                                    <th scope="col" className="py-3.5 px-6 font-bold">コース・回数</th>
                                    <th scope="col" className="py-3.5 px-6 font-bold">月額（税込）</th>
                                    <th scope="col" className="py-3.5 px-6 font-bold">1回あたり</th>
                                    <th scope="col" className="py-3.5 px-6 font-bold">振替規定</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#D6EAF2]">
                                {PRICING_DATA.monthlyPlans.map((plan) => (
                                    <tr
                                        key={plan.id}
                                        className={plan.isPopular ? 'bg-[#F4FAFC]' : 'bg-white'}
                                    >
                                        <th scope="row" className="py-4 px-6 font-bold text-[#2D3748]">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="sp-num">
                                                    {plan.frequencyLabel}・{plan.durationLabel.replace('コース', '')} ¥{plan.monthlyPrice.toLocaleString()}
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
                                        </th>
                                        <td className="py-4 px-6 sp-num font-bold text-lg text-[#0E4D64] whitespace-nowrap">
                                            ¥{plan.monthlyPrice.toLocaleString()}
                                        </td>
                                        <td className="py-4 px-6 sp-num text-[#2D3748] whitespace-nowrap">
                                            ¥{plan.perLessonPrice.toLocaleString()}
                                        </td>
                                        <td className="py-4 px-6 text-[#475569]">
                                            {plan.transferRule}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* タブ2：単発・25m完泳保証 */}
            {activeTab === 'spot_special' && (
                <>
                    {/* モバイル専用カード一覧 (md未満) */}
                    <div className="md:hidden space-y-3">
                        <article className="rounded-2xl border border-[#D6EAF2] bg-white p-4 space-y-2">
                            <div className="flex items-start justify-between gap-3">
                                <h4 className="text-sm font-bold text-[#2D3748]">
                                    初回限定 体験レッスン（<span className="sp-num">60</span>分）
                                </h4>
                                <span className="sp-num text-lg font-bold text-[#0E4D64] whitespace-nowrap shrink-0">
                                    ¥{PRICING_DATA.trial.price.toLocaleString()}
                                </span>
                            </div>
                            <p className="text-xs text-[#475569] leading-relaxed">
                                {PRICING_DATA.trial.subtitle}
                            </p>
                        </article>

                        {PRICING_DATA.spotPlans.map((spot) => (
                            <article
                                key={spot.id}
                                className="rounded-2xl border border-[#D6EAF2] bg-white p-4 space-y-2"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <h4 className="text-sm font-bold text-[#2D3748]">
                                        単発スポット（<span className="sp-num">{spot.durationLabel}</span>）
                                    </h4>
                                    <span className="sp-num text-lg font-bold text-[#0E4D64] whitespace-nowrap shrink-0">
                                        ¥{spot.price.toLocaleString()}
                                    </span>
                                </div>
                                <p className="text-xs text-[#475569] leading-relaxed">
                                    {spot.description}（別途システム管理費 年額¥
                                    <span className="sp-num">{PRICING_DATA.spotSystemFeeYearly.toLocaleString()}</span>）
                                </p>
                            </article>
                        ))}

                        <article className="rounded-2xl border border-[#0E4D64] bg-[#F4FAFC] p-4 space-y-2">
                            <div className="flex items-start justify-between gap-3">
                                <h4 className="text-sm font-bold text-[#2D3748]">
                                    {PRICING_DATA.guaranteePackage.title}（全12回）
                                </h4>
                                <span className="sp-num text-lg font-bold text-[#0E4D64] whitespace-nowrap shrink-0">
                                    ¥{PRICING_DATA.guaranteePackage.price.toLocaleString()}
                                </span>
                            </div>
                            <p className="text-xs text-[#475569] leading-relaxed">
                                {PRICING_DATA.guaranteePackage.guaranteeText}
                            </p>
                        </article>
                    </div>

                    {/* PCテーブル (md以上) */}
                    <div className="hidden md:block overflow-x-auto bg-white border border-[#D6EAF2] rounded-2xl">
                        <table className="w-full text-left border-collapse text-sm">
                            <thead>
                                <tr className="border-b border-[#D6EAF2] bg-[#F4FAFC] text-[#475569]">
                                    <th className="py-3.5 px-6 font-bold">プラン名</th>
                                    <th className="py-3.5 px-6 font-bold">料金（税込）</th>
                                    <th className="py-3.5 px-6 font-bold">内容・条件</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#D6EAF2]">
                                <tr>
                                    <td className="py-4 px-6 font-bold text-[#2D3748]">
                                        初回限定 体験レッスン（60分）
                                    </td>
                                    <td className="py-4 px-6 sp-num font-bold text-lg text-[#0E4D64] whitespace-nowrap">
                                        ¥{PRICING_DATA.trial.price.toLocaleString()}
                                    </td>
                                    <td className="py-4 px-6 text-[#475569]">
                                        {PRICING_DATA.trial.subtitle}
                                    </td>
                                </tr>
                                {PRICING_DATA.spotPlans.map((spot) => (
                                    <tr key={spot.id}>
                                        <td className="py-4 px-6 font-bold text-[#2D3748]">
                                            単発スポット（<span className="sp-num">{spot.durationLabel}</span>）
                                        </td>
                                        <td className="py-4 px-6 sp-num font-bold text-lg text-[#0E4D64] whitespace-nowrap">
                                            ¥{spot.price.toLocaleString()}
                                        </td>
                                        <td className="py-4 px-6 text-[#475569]">
                                            {spot.description}（別途システム管理費 年額¥
                                            <span className="sp-num">{PRICING_DATA.spotSystemFeeYearly.toLocaleString()}</span>）
                                        </td>
                                    </tr>
                                ))}
                                <tr className="bg-[#F4FAFC]">
                                    <td className="py-4 px-6 font-bold text-[#2D3748]">
                                        {PRICING_DATA.guaranteePackage.title}（全12回）
                                    </td>
                                    <td className="py-4 px-6 sp-num font-bold text-lg text-[#0E4D64] whitespace-nowrap">
                                        ¥{PRICING_DATA.guaranteePackage.price.toLocaleString()}
                                    </td>
                                    <td className="py-4 px-6 text-[#475569]">
                                        {PRICING_DATA.guaranteePackage.guaranteeText}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </>
            )}

            {/* タブ3：他社総額比較 */}
            {activeTab === 'compare' && (
                <>
                    {/* モバイル専用比較カード一覧 (md未満) */}
                    <div className="md:hidden space-y-3">
                        {PRICING_DATA.competitorComparison.map((row) => (
                            <article
                                key={row.item}
                                className={`rounded-2xl border p-4 space-y-2.5 ${
                                    row.highlight
                                        ? 'border-[#0E4D64] bg-[#F4FAFC]'
                                        : 'border-[#D6EAF2] bg-white'
                                }`}
                            >
                                <div className="flex items-baseline justify-between gap-3">
                                    <h4 className="text-xs font-bold text-[#2D3748]">
                                        {row.item}
                                    </h4>
                                    <dl className="text-right shrink-0">
                                        <dt className="text-[10px] font-bold text-[#0E4D64]">
                                            Swim Partners
                                        </dt>
                                        <dd className="sp-num text-sm font-bold text-[#0E4D64]">
                                            {row.self}
                                        </dd>
                                    </dl>
                                </div>
                                <dl className="pt-2 border-t border-[#D6EAF2] grid grid-cols-2 gap-3 text-xs text-[#475569]">
                                    <div className="flex items-baseline gap-0.5">
                                        <dt>他社A：</dt>
                                        <dd className="sp-num font-medium">{row.compA}</dd>
                                    </div>
                                    <div className="flex items-baseline justify-end gap-0.5 text-right">
                                        <dt>他社B：</dt>
                                        <dd className="sp-num font-medium">{row.compB}</dd>
                                    </div>
                                </dl>
                            </article>
                        ))}
                    </div>

                    {/* PCテーブル (md以上) */}
                    <div className="hidden md:block overflow-x-auto bg-white border border-[#D6EAF2] rounded-2xl">
                        <table className="w-full text-left border-collapse text-sm">
                            <thead>
                                <tr className="border-b border-[#D6EAF2] bg-[#F4FAFC] text-[#475569]">
                                    <th className="py-3.5 px-6 font-bold">費用項目</th>
                                    <th className="py-3.5 px-6 font-bold text-[#0E4D64]">
                                        Swim Partners
                                    </th>
                                    <th className="py-3.5 px-6 font-bold">他社A</th>
                                    <th className="py-3.5 px-6 font-bold">他社B</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#D6EAF2]">
                                {PRICING_DATA.competitorComparison.map((row) => (
                                    <tr
                                        key={row.item}
                                        className={row.highlight ? 'bg-[#F4FAFC] font-bold' : 'bg-white'}
                                    >
                                        <td className="py-3.5 px-6 text-[#2D3748]">{row.item}</td>
                                        <td className="py-3.5 px-6 sp-num font-bold text-[#0E4D64]">
                                            {row.self}
                                        </td>
                                        <td className="py-3.5 px-6 sp-num text-[#475569]">
                                            {row.compA}
                                        </td>
                                        <td className="py-3.5 px-6 sp-num text-[#475569]">
                                            {row.compB}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </div>
    );
}
