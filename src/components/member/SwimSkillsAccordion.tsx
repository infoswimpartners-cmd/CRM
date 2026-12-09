'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { SwimSkillItem } from '@/lib/member-portal-data';

const SKILL_CATEGORIES = [
    'すべて',
    '水慣れ',
    '呼吸・姿勢',
    'クロール',
    '背泳ぎ・平泳ぎ',
    '4泳法・発展',
] as const;

type SkillCategoryFilter = (typeof SKILL_CATEGORIES)[number];

interface SwimSkillsAccordionProps {
    /** 水泳スキル解説マスタデータ */
    skills: SwimSkillItem[];
}

/**
 * 開閉状態に応じて + から × へ45度回転するクリーンな線画SVGアイコン
 */
function AccordionPlusIcon({ isOpen }: { isOpen: boolean }) {
    return (
        <span
            aria-hidden="true"
            className={`inline-flex items-center justify-center w-8 h-8 rounded-full border border-[#E6E2DC] bg-[#FAF9F6] text-[#0E4D64] shrink-0 transition-transform duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                isOpen ? 'rotate-45' : 'rotate-0'
            }`}
        >
            <svg
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                className="w-4 h-4"
            >
                <line x1="10" y1="4" x2="10" y2="16" />
                <line x1="4" y1="10" x2="16" y2="10" />
            </svg>
        </span>
    );
}

/**
 * 水泳スキルをカテゴリ別タブとアコーディオンで閲覧できるコンポーネント。
 * レベル番号・達成状況などのラベルは表示せず、カテゴリとスキル内容のみを丁寧に案内する。
 */
export default function SwimSkillsAccordion({ skills }: SwimSkillsAccordionProps) {
    const sortedSkills = [...skills].sort((a, b) => a.level - b.level);
    const firstSkillId = sortedSkills[0]?.level ?? null;

    const [activeCategory, setActiveCategory] = useState<SkillCategoryFilter>('すべて');
    const [openSkillIds, setOpenSkillIds] = useState<number[]>(() =>
        firstSkillId !== null ? [firstSkillId] : []
    );

    const tabContainerRef = useRef<HTMLDivElement | null>(null);
    const tabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
    const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
        left: 0,
        width: 0,
        ready: false,
    });

    /**
     * アクティブタブの下線スライドインジケーター位置・幅を計測して更新する
     */
    const updateIndicator = useCallback(() => {
        const activeButton = tabButtonRefs.current[activeCategory];
        if (!activeButton) return;

        setIndicator({
            left: activeButton.offsetLeft,
            width: activeButton.offsetWidth,
            ready: true,
        });
    }, [activeCategory]);

    useEffect(() => {
        updateIndicator();

        const container = tabContainerRef.current;
        if (!container || typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', updateIndicator);
            return () => window.removeEventListener('resize', updateIndicator);
        }

        const observer = new ResizeObserver(() => {
            updateIndicator();
        });
        observer.observe(container);

        return () => {
            observer.disconnect();
        };
    }, [updateIndicator]);

    /**
     * タブ選択時にカテゴリを切り替え、必要に応じてタブを視界内にスクロールする
     */
    const handleSelectCategory = (category: SkillCategoryFilter) => {
        setActiveCategory(category);
        const targetButton = tabButtonRefs.current[category];
        if (targetButton) {
            const prefersReduced =
                typeof window !== 'undefined' &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            targetButton.scrollIntoView({
                behavior: prefersReduced ? 'auto' : 'smooth',
                inline: 'center',
                block: 'nearest',
            });
        }
    };

    /**
     * 指定スキルのアコーディオン開閉を切り替える
     */
    const toggleSkill = (skillId: number) => {
        setOpenSkillIds((prev) =>
            prev.includes(skillId) ? prev.filter((item) => item !== skillId) : [...prev, skillId]
        );
    };

    const filteredSkills =
        activeCategory === 'すべて'
            ? sortedSkills
            : sortedSkills.filter((skill) => skill.category === activeCategory);

    return (
        <div className="space-y-4">
            {/* カテゴリ切替タブ（横1行スクロール＋スライドインジケーター） */}
            <div className="bg-white border border-[#E6E2DC] rounded-2xl px-3 sm:px-5">
                <div
                    ref={tabContainerRef}
                    role="tablist"
                    aria-label="スキルカテゴリ切り替え"
                    className="relative flex items-center gap-1 overflow-x-auto pb-0.5"
                >
                    {SKILL_CATEGORIES.map((category) => {
                        const isActive = activeCategory === category;
                        return (
                            <button
                                key={category}
                                ref={(el) => {
                                    tabButtonRefs.current[category] = el;
                                }}
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                onClick={() => handleSelectCategory(category)}
                                className={`whitespace-nowrap shrink-0 px-3.5 py-3.5 text-sm font-semibold transition-colors duration-300 ${
                                    isActive
                                        ? 'text-[#0E4D64]'
                                        : 'text-[#64748B] hover:text-[#2D3748]'
                                }`}
                            >
                                {category}
                            </button>
                        );
                    })}

                    {/* アクティブスライドインジケーターバー */}
                    {indicator.ready && (
                        <span
                            aria-hidden="true"
                            style={{
                                transform: `translateX(${indicator.left}px)`,
                                width: `${indicator.width}px`,
                                transitionProperty: 'transform, width',
                                transitionDuration: '450ms',
                                transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                            }}
                            className="pointer-events-none absolute bottom-0 left-0 h-0.5 bg-[#0E4D64] rounded-full motion-reduce:transition-none"
                        />
                    )}
                </div>
            </div>

            {/* スキル解説アコーディオンリスト（レベル表記なし） */}
            <div className="space-y-3">
                {filteredSkills.map((skill) => {
                    const isOpen = openSkillIds.includes(skill.level);
                    const panelId = `skill-panel-${skill.level}`;
                    const triggerId = `skill-trigger-${skill.level}`;

                    return (
                        <article
                            key={skill.level}
                            className={`bg-white border rounded-2xl overflow-hidden transition-colors duration-300 ${
                                isOpen ? 'border-[#0E4D64]' : 'border-[#E6E2DC]'
                            }`}
                        >
                            <button
                                id={triggerId}
                                type="button"
                                aria-expanded={isOpen}
                                aria-controls={panelId}
                                onClick={() => toggleSkill(skill.level)}
                                className="w-full text-left p-4 sm:p-5 flex items-center justify-between gap-3 hover:bg-[#FAF9F6] transition-colors duration-200"
                            >
                                <div className="min-w-0 flex-1 space-y-1.5">
                                    <span className="inline-block px-3 py-0.5 rounded-full bg-[#F3EFEA] border border-[#E6E2DC] text-xs font-semibold text-[#0E4D64]">
                                        {skill.category}
                                    </span>

                                    <h2 className="member-heading text-base sm:text-lg font-bold text-[#2D3748]">
                                        {skill.title}
                                    </h2>
                                </div>

                                <AccordionPlusIcon isOpen={isOpen} />
                            </button>

                            {/* CSS grid-rows トランジションによるアコーディオン開閉 */}
                            <div
                                id={panelId}
                                role="region"
                                aria-labelledby={triggerId}
                                className={`grid transition-[grid-template-rows] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                                    isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                                }`}
                            >
                                <div className="overflow-hidden">
                                    <div className="px-4 pb-5 pt-4 sm:px-6 sm:pb-6 border-t border-[#E6E2DC] bg-white space-y-4">
                                        <div className="bg-[#FAF9F6] border border-[#E6E2DC] rounded-xl p-4">
                                            <h3 className="text-xs font-bold tracking-wider text-[#0E4D64]">
                                                なぜこの練習が必要なのか
                                            </h3>
                                            <p className="mt-1.5 text-[15px] leading-[1.85] tracking-[0.02em] text-[#2D3748]">
                                                {skill.why_important}
                                            </p>
                                        </div>

                                        <div className="bg-[#F3EFEA] border border-[#E6E2DC] rounded-xl p-4">
                                            <h3 className="text-xs font-bold tracking-wider text-[#0E4D64]">
                                                学校水泳や25m完泳にどう繋がるか
                                            </h3>
                                            <p className="mt-1.5 text-[15px] leading-[1.85] tracking-[0.02em] text-[#2D3748]">
                                                {skill.goal_connection}
                                            </p>
                                        </div>

                                        <div className="border border-[#E6E2DC] rounded-xl p-4 bg-white">
                                            <h3 className="text-xs font-bold tracking-wider text-[#0E4D64]">
                                                習得の目安
                                            </h3>
                                            <ul className="mt-2.5 space-y-2">
                                                {skill.check_points.map((point, index) => (
                                                    <li
                                                        key={index}
                                                        className="flex items-start gap-2.5 text-[15px] leading-[1.85] tracking-[0.02em] text-[#64748B]"
                                                    >
                                                        <span
                                                            aria-hidden="true"
                                                            className="mt-1.5 w-4 h-4 rounded-full bg-[#F3EFEA] border border-[#E6E2DC] text-[#0E4D64] flex items-center justify-center shrink-0"
                                                        >
                                                            <Check className="w-3 h-3" />
                                                        </span>
                                                        <span className="min-w-0 flex-1">{point}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </article>
                    );
                })}
            </div>
        </div>
    );
}
