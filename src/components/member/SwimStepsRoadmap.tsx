'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
    ArrowRight,
    BookOpen,
    ExternalLink,
    GraduationCap,
    Home,
    MessageSquareText,
    Play,
    Search,
    Sparkles,
    X,
} from 'lucide-react';
import {
    MEXT_SWIMMING_SOURCES,
    SCHOOL_SWIMMING_GUIDELINES,
    SWIM_STAGES,
    getSchoolGuidelineSourceForBand,
    type SchoolGradeBand,
    type SwimStageNumber,
    type SwimStepItem,
} from '@/lib/swim-steps-master';
import type { PortalFormVideo, PortalStepsData } from '@/lib/member-portal-data';

type StageFilter = 'all' | SwimStageNumber;

const STAGE_TABS: ReadonlyArray<{ value: StageFilter; label: string }> = [
    { value: 'all', label: 'すべて' },
    ...SWIM_STAGES.map((stage) => ({
        value: stage.stage_number as StageFilter,
        label: stage.stage_name,
    })),
];

interface SwimStepsRoadmapProps {
    /** 水泳練習ガイド・学校体育目安・連動メニュー・動画データ */
    data: PortalStepsData;
    /** URLクエリ（?guide=N）で直接開くメニュー番号 */
    initialOpenStepNumber?: number | null;
}

/**
 * 開閉状態に応じて + から × へ45度回転するクリーンな線画SVGアイコン
 */
function AccordionPlusIcon({ isOpen }: { isOpen: boolean }) {
    return (
        <span
            aria-hidden="true"
            className={`inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#CFE7F5] bg-[#F3FAFE] text-[#0277B6] shrink-0 transition-transform duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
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
 * フォーム動画サムネイル解決
 */
function resolveStepVideoThumbnail(video: PortalFormVideo): string | null {
    if (video.thumbnailUrl) return video.thumbnailUrl;
    if (video.mediaType === 'youtube' && video.youtubeVideoId) {
        return `https://img.youtube.com/vi/${video.youtubeVideoId}/mqdefault.jpg`;
    }
    if (video.mediaType === 'image' && video.videoUrl) {
        return video.videoUrl;
    }
    return null;
}

/**
 * クリア管理・進捗表示のない「水泳練習ガイド（辞書）」＆「学校体育の目安（文科省準拠）」
 */
export default function SwimStepsRoadmap({
    data,
    initialOpenStepNumber = null,
}: SwimStepsRoadmapProps) {
    const sortedSteps = useMemo(
        () => [...data.steps].sort((a, b) => a.step_number - b.step_number),
        [data.steps]
    );

    const [activeGradeBand, setActiveGradeBand] = useState<SchoolGradeBand>(
        () => data.studentGradeBand ?? 'low_elementary'
    );
    const [activeStage, setActiveStage] = useState<StageFilter>('all');
    const [searchQuery, setSearchQuery] = useState<string>('');
    const [openSteps, setOpenSteps] = useState<number[]>(() => {
        if (
            typeof initialOpenStepNumber === 'number' &&
            initialOpenStepNumber >= 1 &&
            initialOpenStepNumber <= 20
        ) {
            return [initialOpenStepNumber];
        }
        if (data.matchedGuides && data.matchedGuides.length > 0) {
            return [data.matchedGuides[0].stepNumber];
        }
        return [];
    });

    const tabContainerRef = useRef<HTMLDivElement | null>(null);
    const tabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
    const dictionarySectionRef = useRef<HTMLDivElement | null>(null);
    const itemRefs = useRef<Record<number, HTMLElement | null>>({});
    const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
        left: 0,
        width: 0,
        ready: false,
    });

    const activeGuideline = useMemo(
        () =>
            SCHOOL_SWIMMING_GUIDELINES.find((g) => g.id === activeGradeBand) ??
            SCHOOL_SWIMMING_GUIDELINES[0],
        [activeGradeBand]
    );

    const stepMap = useMemo(() => {
        const map = new Map<number, SwimStepItem>();
        for (const s of sortedSteps) {
            map.set(s.step_number, s);
        }
        return map;
    }, [sortedSteps]);

    const updateIndicator = useCallback(() => {
        const key = String(activeStage);
        const activeButton = tabButtonRefs.current[key];
        if (!activeButton) return;
        setIndicator({
            left: activeButton.offsetLeft,
            width: activeButton.offsetWidth,
            ready: true,
        });
    }, [activeStage]);

    useEffect(() => {
        updateIndicator();
        const container = tabContainerRef.current;
        if (!container || typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', updateIndicator);
            return () => window.removeEventListener('resize', updateIndicator);
        }
        const observer = new ResizeObserver(() => updateIndicator());
        observer.observe(container);
        return () => observer.disconnect();
    }, [updateIndicator]);

    useEffect(() => {
        if (
            typeof initialOpenStepNumber !== 'number' ||
            initialOpenStepNumber < 1 ||
            initialOpenStepNumber > 20
        ) {
            return;
        }
        const timer = setTimeout(() => {
            const el = itemRefs.current[initialOpenStepNumber];
            if (!el) return;
            const prefersReduced =
                typeof window !== 'undefined' &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            el.scrollIntoView({
                behavior: prefersReduced ? 'auto' : 'smooth',
                block: 'center',
            });
        }, 100);
        return () => clearTimeout(timer);
    }, [initialOpenStepNumber]);

    const handleSelectStage = (stage: StageFilter) => {
        setActiveStage(stage);
        const targetButton = tabButtonRefs.current[String(stage)];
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

    const handleJumpToStageFromGuideline = (stageNumber: SwimStageNumber) => {
        setSearchQuery('');
        handleSelectStage(stageNumber);
        const target = dictionarySectionRef.current;
        if (target) {
            const prefersReduced =
                typeof window !== 'undefined' &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            target.scrollIntoView({
                behavior: prefersReduced ? 'auto' : 'smooth',
                block: 'start',
            });
        }
    };

    const handleOpenAndScrollToGuide = (stepNumber: number) => {
        setActiveStage('all');
        setSearchQuery('');
        setOpenSteps((prev) => (prev.includes(stepNumber) ? prev : [...prev, stepNumber]));

        setTimeout(() => {
            const el = itemRefs.current[stepNumber];
            if (!el) return;
            const prefersReduced =
                typeof window !== 'undefined' &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            el.scrollIntoView({
                behavior: prefersReduced ? 'auto' : 'smooth',
                block: 'center',
            });
        }, 60);
    };

    const toggleStepAccordion = (stepNumber: number) => {
        setOpenSteps((prev) =>
            prev.includes(stepNumber)
                ? prev.filter((item) => item !== stepNumber)
                : [...prev, stepNumber]
        );
    };

    const filteredSteps = useMemo(() => {
        const normalizedQuery = searchQuery.trim().normalize('NFKC').toLowerCase();

        return sortedSteps.filter((step) => {
            if (activeStage !== 'all' && step.stage_number !== activeStage) {
                return false;
            }
            if (!normalizedQuery) return true;

            const haystack = [
                step.title,
                step.stage_name,
                step.school_grade_badge || '',
                step.why_important,
                step.goal_connection,
                step.school_guideline_note || '',
                step.home_practice_title || '',
                ...step.pool_approaches,
                ...(step.match_keywords || []),
            ]
                .join(' ')
                .normalize('NFKC')
                .toLowerCase();

            return haystack.includes(normalizedQuery);
        });
    }, [sortedSteps, activeStage, searchQuery]);

    const matchedGuideItems = useMemo(() => {
        return (data.matchedGuides || [])
            .map((entry) => {
                const guide = stepMap.get(entry.stepNumber);
                if (!guide) return null;
                return { guide, matchedKeywords: entry.matchedKeywords };
            })
            .filter(
                (v): v is { guide: SwimStepItem; matchedKeywords: string[] } => Boolean(v)
            );
    }, [data.matchedGuides, stepMap]);

    return (
        <div className="space-y-6">
            {/* 1. 学校体育の目安（文部科学省 学習指導要領準拠） */}
            <section
                aria-labelledby="school-swimming-guidelines-heading"
                className="bg-white border border-[#CFE7F5] rounded-2xl p-4 sm:p-7 space-y-5 overflow-hidden"
            >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#CFE7F5]">
                    <div className="space-y-1 min-w-0">
                        <p className="text-[11px] font-semibold tracking-widest uppercase text-[#0369A1]">
                            SCHOOL STANDARDS
                        </p>
                        <h2
                            id="school-swimming-guidelines-heading"
                            className="member-heading text-lg sm:text-xl font-bold text-[#0F2940] flex items-center gap-2"
                        >
                            <GraduationCap
                                className="w-5 h-5 text-[#0277B6] shrink-0"
                                aria-hidden="true"
                            />
                            <span>学校体育の目安（学習指導要領より）</span>
                        </h2>
                    </div>

                    {data.studentGradeBand && (
                        <span className="inline-flex items-center self-start sm:self-auto px-3.5 py-1 rounded-full bg-[#E8F6FD] border border-[#7DD3FC] text-xs font-bold text-[#0369A1] whitespace-nowrap shrink-0">
                            お子様の学齢目安あり
                        </span>
                    )}
                </div>

                {/* 4区分（小1・2 / 小3・4 / 小5・6 / 中学）切替タブ */}
                <div
                    role="tablist"
                    aria-label="学校体育の学年帯切り替え"
                    className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                >
                    {SCHOOL_SWIMMING_GUIDELINES.map((item) => {
                        const isSelected = activeGradeBand === item.id;
                        const isStudentBand = data.studentGradeBand === item.id;
                        return (
                            <button
                                key={item.id}
                                type="button"
                                role="tab"
                                aria-selected={isSelected}
                                onClick={() => setActiveGradeBand(item.id)}
                                className={`min-h-[46px] px-3 py-2.5 rounded-xl border text-sm font-bold transition-colors duration-200 flex items-center justify-center gap-1.5 ${
                                    isSelected
                                        ? 'bg-[#0277B6] border-[#0277B6] text-white'
                                        : 'bg-[#F3FAFE] border-[#CFE7F5] text-[#0F2940] hover:bg-[#E8F6FD] active:bg-[#D9F0FC]'
                                }`}
                            >
                                <span className="whitespace-nowrap">{item.shortBadge}</span>
                                {isStudentBand && (
                                    <span
                                        className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                                            isSelected ? 'bg-white' : 'bg-[#0277B6]'
                                        }`}
                                        aria-label="お子様の該当学年帯"
                                    />
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* 選択中 学年帯の詳細カード */}
                <div
                    role="tabpanel"
                    className="rounded-xl bg-[#F3FAFE] border border-[#CFE7F5] p-3.5 sm:p-5 space-y-4 overflow-hidden"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-xs font-bold text-[#0369A1] whitespace-nowrap">
                                {activeGuideline.areaName}
                            </span>
                            {data.studentGradeBand === activeGuideline.id && (
                                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#0277B6] text-white text-[11px] font-bold whitespace-nowrap">
                                    現在の学齢目安
                                </span>
                            )}
                        </div>
                        <p className="text-sm sm:text-base font-bold text-[#0F2940]">
                            {activeGuideline.gradeLabel}
                        </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        {activeGuideline.officialUnits.map((unit) => (
                            <span
                                key={unit}
                                className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-white border border-[#CFE7F5] text-xs sm:text-sm font-semibold text-[#0F2940]"
                            >
                                {unit}
                            </span>
                        ))}
                    </div>

                    <p className="text-[14px] sm:text-[15px] leading-[1.8] tracking-[0.02em] text-[#0F2940]">
                        {activeGuideline.summary}
                    </p>

                    {activeGuideline.distanceOrTimeNote && (
                        <div className="member-accent-box bg-white border border-[#CFE7F5]">
                            <p className="text-xs sm:text-sm font-medium text-[#0369A1] leading-relaxed">
                                {activeGuideline.distanceOrTimeNote}
                            </p>
                        </div>
                    )}

                    {/* 学年帯ごとの公式根拠資料（リソース） */}
                    {activeGuideline.sources.length > 0 && (
                        <div className="rounded-xl bg-white border border-[#CFE7F5] p-3.5 sm:p-4 space-y-2">
                            <p className="text-[11px] font-bold tracking-wider uppercase text-[#0369A1]">
                                この目安の公式リソース（出典）
                            </p>
                            <ul className="space-y-2">
                                {activeGuideline.sources.map((src) => (
                                    <li key={`${activeGuideline.id}-${src.title}`} className="space-y-0.5">
                                        <a
                                            href={src.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-start gap-1.5 min-h-[36px] py-1 text-xs font-semibold text-[#0369A1] hover:text-[#0277B6] underline underline-offset-2 leading-relaxed"
                                        >
                                            <span>{src.title}</span>
                                            <ExternalLink
                                                className="w-3.5 h-3.5 shrink-0 mt-0.5"
                                                aria-hidden="true"
                                            />
                                        </a>
                                        {src.sectionNote && (
                                            <p className="text-[11px] text-[#4A657C] leading-relaxed">
                                                該当箇所：{src.sectionNote}
                                            </p>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    <div className="pt-1 flex justify-end">
                        <button
                            type="button"
                            onClick={() =>
                                handleJumpToStageFromGuideline(activeGuideline.relatedStageNumber)
                            }
                            className="group w-full sm:w-auto min-h-[46px] px-4 sm:px-6 py-3 rounded-full bg-white hover:bg-[#E8F6FD] active:bg-[#D9F0FC] border border-[#CFE7F5] text-xs sm:text-sm font-semibold leading-snug text-center text-[#0369A1] sm:whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors"
                        >
                            <span>関連する練習ガイドを見る</span>
                            <ArrowRight className="w-4 h-4 shrink-0 member-arrow-shift" />
                        </button>
                    </div>
                </div>

                {/* 正式出典・注釈 */}
                <div className="rounded-xl bg-[#F3FAFE] border border-[#CFE7F5] p-4 space-y-2.5">
                    <p className="text-xs font-bold text-[#0369A1]">
                        出典：文部科学省・スポーツ庁 公表資料（平成29年告示 学習指導要領）
                    </p>
                    <ul className="space-y-1.5">
                        {MEXT_SWIMMING_SOURCES.map((source) => (
                            <li key={source.url}>
                                <a
                                    href={source.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 min-h-[32px] text-xs text-[#4A657C] hover:text-[#0369A1] underline underline-offset-2 leading-relaxed"
                                >
                                    <span>{source.title}</span>
                                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                </a>
                            </li>
                        ))}
                    </ul>
                    <p className="text-[11px] text-[#4A657C] leading-relaxed">
                        ※ 実際の実施種目や距離・評価基準は、各学校の指導計画やプール環境・学年実態により異なります。
                    </p>
                </div>
            </section>

            {/* 2. 直近のレッスンに関連するメニュー（コーチ連絡キーワード一致時のみ表示） */}
            {matchedGuideItems.length > 0 && (
                <section
                    aria-labelledby="matched-guides-heading"
                    className="bg-white border border-[#CFE7F5] rounded-2xl p-4 sm:p-7 space-y-4 overflow-hidden"
                >
                    <div className="space-y-1">
                        <p className="text-[11px] font-semibold tracking-widest uppercase text-[#0369A1]">
                            PICKUP FROM COACH
                        </p>
                        <h2
                            id="matched-guides-heading"
                            className="member-heading text-lg font-bold text-[#0F2940] flex items-center gap-2"
                        >
                            <Sparkles
                                className="w-5 h-5 text-[#0277B6] shrink-0"
                                aria-hidden="true"
                            />
                            <span>直近のレッスンに関連するガイド</span>
                        </h2>
                        <p className="text-xs sm:text-sm text-[#4A657C] leading-relaxed">
                            担当コーチからのご連絡内容をもとに、おうちでも振り返りやすい項目をピックアップしています。
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {matchedGuideItems.map(({ guide, matchedKeywords }) => (
                            <button
                                key={guide.step_number}
                                type="button"
                                onClick={() => handleOpenAndScrollToGuide(guide.step_number)}
                                className="group text-left bg-[#F3FAFE] hover:bg-[#E8F6FD] active:bg-[#D9F0FC] border border-[#CFE7F5] rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
                            >
                                <div className="space-y-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-white border border-[#CFE7F5] text-[11px] font-semibold text-[#0369A1]">
                                            {guide.stage_name}
                                        </span>
                                        {guide.school_grade_badge && (
                                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-[11px] font-medium text-[#4A657C]">
                                                {guide.school_grade_badge}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-sm font-bold text-[#0F2940] leading-snug">
                                        {guide.title}
                                    </p>
                                    <p className="text-[11px] text-[#0369A1]">
                                        関連キーワード：{matchedKeywords.slice(0, 2).join('・')}
                                    </p>
                                </div>
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0369A1]">
                                    <span>詳しく見る</span>
                                    <ArrowRight className="w-3.5 h-3.5 member-arrow-shift" />
                                </span>
                            </button>
                        ))}
                    </div>
                </section>
            )}

            {/* 担当コーチからのひとこと（任意登録がある場合のみ表示） */}
            {data.coachStepMemo && (
                <section
                    aria-label="担当コーチからのメモ"
                    className="bg-white border border-[#CFE7F5] rounded-2xl p-5 sm:p-6"
                >
                    <div className="member-accent-box bg-[#F3FAFE] border border-[#CFE7F5] space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#0369A1]">
                            <MessageSquareText className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>担当コーチからの練習アドバイス</span>
                        </div>
                        <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#0F2940] whitespace-pre-wrap">
                            {data.coachStepMemo}
                        </p>
                    </div>
                </section>
            )}

            {/* 3. 水泳練習ガイド（辞書一覧：キーワード検索＋カテゴリ切替） */}
            <div ref={dictionarySectionRef} className="space-y-4 scroll-mt-20">
                <div className="bg-white border border-[#CFE7F5] rounded-2xl p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <BookOpen
                                className="w-4 h-4 text-[#0277B6] shrink-0"
                                aria-hidden="true"
                            />
                            <h2 className="member-heading text-base sm:text-lg font-bold text-[#0F2940]">
                                練習メニュー辞書（全20項目）
                            </h2>
                        </div>
                        <span className="text-xs font-medium text-[#4A657C] member-tabular tabular-nums">
                            {filteredSteps.length}件表示中
                        </span>
                    </div>

                    {/* キーワード検索入力 */}
                    <div className="relative">
                        <Search
                            className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#4A657C] pointer-events-none"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="例：息継ぎ、けのび、平泳ぎ、背浮き で検索"
                            aria-label="練習メニューをキーワードで検索"
                            className="w-full h-12 pl-10 pr-11 rounded-xl bg-[#F3FAFE] border border-[#CFE7F5] text-sm text-[#0F2940] placeholder:text-[#4A657C]/70 focus:outline-none focus:border-[#0277B6] focus:ring-2 focus:ring-[#0277B6]/20"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery('')}
                                aria-label="検索キーワードをクリア"
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-[#4A657C] hover:text-[#0F2940] active:bg-[#E8F6FD]"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        )}
                    </div>

                    {/* 4カテゴリ切替タブ（番号なしのシンプル辞書タブ） */}
                    <div
                        ref={tabContainerRef}
                        role="tablist"
                        aria-label="練習カテゴリ切り替え"
                        className="member-no-scrollbar relative flex items-center gap-1 overflow-x-auto border-t border-[#CFE7F5] pt-1 pb-0.5 pr-2"
                    >
                        {STAGE_TABS.map((tab) => {
                            const isActive = activeStage === tab.value;
                            return (
                                <button
                                    key={String(tab.value)}
                                    ref={(el) => {
                                        tabButtonRefs.current[String(tab.value)] = el;
                                    }}
                                    type="button"
                                    role="tab"
                                    aria-selected={isActive}
                                    onClick={() => handleSelectStage(tab.value)}
                                    className={`whitespace-nowrap shrink-0 min-h-[46px] px-4 py-3 text-sm font-semibold transition-colors duration-300 ${
                                        isActive
                                            ? 'text-[#0277B6]'
                                            : 'text-[#4A657C] hover:text-[#0F2940]'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            );
                        })}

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
                                className="pointer-events-none absolute bottom-0 left-0 h-0.5 bg-[#0277B6] rounded-full motion-reduce:transition-none"
                            />
                        )}
                    </div>
                </div>

                {/* 辞書アイテム一覧（アコーディオンカード・進捗ラインなし） */}
                {filteredSteps.length === 0 ? (
                    <div className="bg-white border border-[#CFE7F5] rounded-2xl p-6 sm:p-8 text-center space-y-4">
                        <p className="text-[15px] font-bold text-[#0F2940]">
                            該当する練習メニューが見つかりませんでした
                        </p>
                        <p className="text-sm text-[#4A657C]">
                            検索キーワードやカテゴリを変更してお試しください。
                        </p>
                        <button
                            type="button"
                            onClick={() => {
                                setSearchQuery('');
                                handleSelectStage('all');
                            }}
                            className="w-full sm:w-auto min-h-[46px] px-4 sm:px-6 py-3 rounded-full bg-[#0277B6] hover:bg-[#036096] active:scale-[0.98] text-white text-xs sm:text-sm font-semibold leading-snug text-center sm:whitespace-nowrap inline-flex items-center justify-center transition-all"
                        >
                            絞り込みを解除
                        </button>
                    </div>
                ) : (
                    <div className="space-y-3.5">
                        {filteredSteps.map((step) => {
                            const isOpen = openSteps.includes(step.step_number);
                            const stepVideos = data.videosByStep[step.step_number] || [];

                            const panelId = `guide-panel-${step.step_number}`;
                            const triggerId = `guide-trigger-${step.step_number}`;

                            return (
                                <article
                                    key={step.step_number}
                                    ref={(el) => {
                                        itemRefs.current[step.step_number] = el;
                                    }}
                                    className={`bg-white border rounded-2xl overflow-hidden transition-colors duration-300 ${
                                        isOpen ? 'border-[#0277B6]' : 'border-[#CFE7F5]'
                                    }`}
                                >
                                    <button
                                        id={triggerId}
                                        type="button"
                                        aria-expanded={isOpen}
                                        aria-controls={panelId}
                                        onClick={() => toggleStepAccordion(step.step_number)}
                                        className="w-full text-left p-4 sm:p-6 flex items-center justify-between gap-3 sm:gap-3.5 hover:bg-[#F3FAFE] active:bg-[#E8F6FD] transition-colors duration-200"
                                    >
                                        <div className="min-w-0 flex-1 space-y-2.5">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-xs font-bold text-[#0369A1] whitespace-nowrap">
                                                    {step.stage_name}
                                                </span>
                                                {step.school_grade_badge && (
                                                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#F3FAFE] border border-[#CFE7F5] text-xs font-medium text-[#4A657C] whitespace-nowrap">
                                                        {step.school_grade_badge}
                                                    </span>
                                                )}
                                            </div>

                                            <h3 className="member-heading text-base sm:text-lg font-bold text-[#0F2940]">
                                                {step.title}
                                            </h3>
                                        </div>

                                        <AccordionPlusIcon isOpen={isOpen} />
                                    </button>

                                    {/* CSS grid-rows アコーディオン開閉パネル */}
                                    <div
                                        id={panelId}
                                        role="region"
                                        aria-labelledby={triggerId}
                                        className={`grid transition-[grid-template-rows] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                                            isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                                        }`}
                                    >
                                        <div className="overflow-hidden">
                                            <div className="px-4 pb-5 pt-4 sm:px-6 sm:pb-6 border-t border-[#CFE7F5] bg-white space-y-4">
                                                {/* 1. この練習の意味 */}
                                                <div className="bg-[#F3FAFE] border border-[#CFE7F5] rounded-xl p-3.5 sm:p-5">
                                                    <h4 className="text-xs font-bold tracking-wider text-[#0369A1]">
                                                        この練習の意味
                                                    </h4>
                                                    <p className="mt-2 text-[14px] sm:text-[15px] leading-[1.8] tracking-[0.02em] text-[#0F2940]">
                                                        {step.why_important}
                                                    </p>
                                                </div>

                                                {/* 2. 上達・学校水泳へのつながり */}
                                                <div className="bg-[#E8F6FD] border border-[#CFE7F5] rounded-xl p-3.5 sm:p-5 space-y-2.5">
                                                    <h4 className="text-xs font-bold tracking-wider text-[#0369A1]">
                                                        上達・学校水泳へのつながり
                                                    </h4>
                                                    <p className="text-[14px] sm:text-[15px] leading-[1.8] tracking-[0.02em] text-[#0F2940]">
                                                        {step.goal_connection}
                                                    </p>
                                                    {step.school_guideline_note && (() => {
                                                        const primarySource = getSchoolGuidelineSourceForBand(
                                                            step.school_grade_band
                                                        );
                                                        return (
                                                            <div className="pt-2.5 border-t border-[#CFE7F5] space-y-1.5">
                                                                <p className="text-xs sm:text-sm font-medium text-[#0369A1] leading-relaxed">
                                                                    {step.school_guideline_note}
                                                                </p>
                                                                <a
                                                                    href={primarySource.url}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    className="inline-flex items-center gap-1.5 min-h-[32px] text-[11px] sm:text-xs font-medium text-[#4A657C] hover:text-[#0369A1] underline underline-offset-2 leading-relaxed"
                                                                >
                                                                    <span>出典：{primarySource.title}</span>
                                                                    <ExternalLink
                                                                        className="w-3 h-3 shrink-0"
                                                                        aria-hidden="true"
                                                                    />
                                                                </a>
                                                            </div>
                                                        );
                                                    })()}
                                                </div>

                                                {/* 3. プールでの練習バリエーション */}
                                                {step.pool_approaches.length > 0 && (
                                                    <div className="border border-[#CFE7F5] rounded-xl p-4 sm:p-5 bg-white space-y-3">
                                                        <h4 className="text-xs font-bold tracking-wider text-[#0369A1]">
                                                            プールでの練習バリエーション
                                                        </h4>
                                                        <div className="flex flex-wrap gap-2">
                                                            {step.pool_approaches.map((approach, idx) => (
                                                                <span
                                                                    key={idx}
                                                                    className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-[#F3FAFE] border border-[#CFE7F5] text-xs sm:text-sm font-medium text-[#0F2940]"
                                                                >
                                                                    {approach}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}

                                                {/* 4. おうち・お風呂でできる1分プチ練習（読み物のみ） */}
                                                {(step.home_practice_title || step.home_practice_desc) && (
                                                    <div className="border border-[#CFE7F5] bg-[#F3FAFE] rounded-xl p-4 sm:p-5 space-y-2.5">
                                                        <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#0369A1]">
                                                            <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
                                                            <span>おうち・お風呂でできる1分プチ練習</span>
                                                        </div>

                                                        {step.home_practice_title && (
                                                            <p className="text-[15px] sm:text-base font-bold text-[#0F2940]">
                                                                {step.home_practice_title}
                                                            </p>
                                                        )}

                                                        {step.home_practice_desc && (
                                                            <p className="text-[14px] sm:text-[15px] leading-[1.8] tracking-[0.02em] text-[#4A657C]">
                                                                {step.home_practice_desc}
                                                            </p>
                                                        )}
                                                    </div>
                                                )}

                                                {/* 5. この練習に関連するフォーム動画（登録済みの場合のみ） */}
                                                {stepVideos.length > 0 && (
                                                    <div className="border border-[#CFE7F5] rounded-xl p-4 sm:p-5 bg-white space-y-3">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <h4 className="text-xs font-bold tracking-wider text-[#0369A1]">
                                                                関連するフォーム動画
                                                            </h4>
                                                            <Link
                                                                href="/member/reports?tab=videos"
                                                                className="group inline-flex items-center gap-1 min-h-[40px] text-xs font-semibold text-[#0369A1] hover:underline"
                                                            >
                                                                <span>すべて見る</span>
                                                                <ArrowRight className="w-3.5 h-3.5 member-arrow-shift" />
                                                            </Link>
                                                        </div>
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                            {stepVideos.slice(0, 2).map((video) => {
                                                                const thumb = resolveStepVideoThumbnail(video);
                                                                return (
                                                                    <Link
                                                                        key={video.id}
                                                                        href={`/member/reports/${video.lessonId}`}
                                                                        className="group flex items-center gap-3 p-3 rounded-xl border border-[#CFE7F5] bg-[#F3FAFE] hover:border-[#0277B6] active:bg-[#E8F6FD] transition-colors"
                                                                    >
                                                                        <div className="relative w-16 h-11 rounded-lg overflow-hidden bg-[#E8F6FD] border border-[#CFE7F5] shrink-0 flex items-center justify-center">
                                                                            {thumb ? (
                                                                                <img
                                                                                    src={thumb}
                                                                                    alt={video.title}
                                                                                    className="w-full h-full object-cover"
                                                                                />
                                                                            ) : (
                                                                                <Play className="w-4 h-4 text-[#0277B6]" />
                                                                            )}
                                                                        </div>
                                                                        <div className="min-w-0 flex-1">
                                                                            <p className="text-xs font-bold text-[#0F2940] line-clamp-1">
                                                                                {video.title}
                                                                            </p>
                                                                            <p className="text-[11px] text-[#4A657C] member-tabular tabular-nums mt-0.5">
                                                                                {video.coachName} コーチ
                                                                            </p>
                                                                        </div>
                                                                        <ArrowRight className="w-3.5 h-3.5 text-[#0369A1] shrink-0 member-arrow-shift" />
                                                                    </Link>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
