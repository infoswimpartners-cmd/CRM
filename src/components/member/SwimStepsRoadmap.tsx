'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
    ArrowRight,
    Check,
    CheckCircle2,
    Home,
    Loader2,
    MessageSquareText,
    Play,
    Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { toggleHomePracticeDone } from '@/actions/member/steps';
import {
    SWIM_STAGES,
    type SwimStageNumber,
    type SwimStepItem,
} from '@/lib/swim-steps-master';
import type {
    PortalFormVideo,
    PortalStepsData,
    StudentStepProgressItem,
} from '@/lib/member-portal-data';

type StageFilter = 'all' | SwimStageNumber;

const STAGE_TABS: ReadonlyArray<{ value: StageFilter; label: string }> = [
    { value: 'all', label: 'すべて' },
    ...SWIM_STAGES.map((stage) => ({
        value: stage.stage_number as StageFilter,
        label: `${stage.english_label} ${stage.stage_name}`,
    })),
];

interface SwimStepsRoadmapProps {
    /** ステップ一覧・進捗・おうち練習・紐づけ動画データ */
    data: PortalStepsData;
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
 * 日付文字列（YYYY-MM-DD）を日本語表記へ整形する
 */
function formatClearedDate(dateStr: string | null | undefined): string | null {
    if (!dateStr) return null;
    const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
        return `${Number(m[1])}年${Number(m[2])}月${Number(m[3])}日`;
    }
    const parsed = new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) return null;
    return new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
    }).format(parsed);
}

/**
 * Step 1〜20（4ステージ制・縦型進捗ライン・おうち練習「やってみた！」）ロードマップ
 */
export default function SwimStepsRoadmap({ data }: SwimStepsRoadmapProps) {
    const sortedSteps = useMemo(
        () => [...data.steps].sort((a, b) => a.step_number - b.step_number),
        [data.steps]
    );

    const [activeStage, setActiveStage] = useState<StageFilter>('all');
    const [openSteps, setOpenSteps] = useState<number[]>(() => [data.currentStep || 1]);
    const [progressMap, setProgressMap] = useState<Record<number, StudentStepProgressItem>>(
        data.progressMap
    );
    const [savingStep, setSavingStep] = useState<number | null>(null);

    const tabContainerRef = useRef<HTMLDivElement | null>(null);
    const tabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
    const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
        left: 0,
        width: 0,
        ready: false,
    });

    const currentStepMeta: SwimStepItem | undefined =
        sortedSteps.find((s) => s.step_number === data.currentStep) ?? sortedSteps[0];

    const homePracticeDoneCount = useMemo(
        () => Object.values(progressMap).filter((item) => item.homePracticeDone).length,
        [progressMap]
    );

    const clearedCount = useMemo(() => {
        const explicitCleared = Object.values(progressMap).filter((item) => Boolean(item.clearedAt)).length;
        const impliedCleared = Math.max(0, (data.currentStep || 1) - 1);
        return Math.max(explicitCleared, impliedCleared);
    }, [progressMap, data.currentStep]);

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

    const toggleStepAccordion = (stepNumber: number) => {
        setOpenSteps((prev) =>
            prev.includes(stepNumber)
                ? prev.filter((item) => item !== stepNumber)
                : [...prev, stepNumber]
        );
    };

    const handleToggleHomePractice = async (stepNumber: number) => {
        if (savingStep === stepNumber) return;

        const prevItem = progressMap[stepNumber] ?? {
            stepNumber,
            clearedAt: null,
            homePracticeDone: false,
            homePracticeDoneAt: null,
        };
        const nextDone = !prevItem.homePracticeDone;

        // 楽観的更新
        setSavingStep(stepNumber);
        setProgressMap((prev) => ({
            ...prev,
            [stepNumber]: {
                ...prevItem,
                homePracticeDone: nextDone,
                homePracticeDoneAt: nextDone ? new Date().toISOString() : null,
            },
        }));

        const result = await toggleHomePracticeDone(stepNumber, nextDone);
        setSavingStep(null);

        if (result.error) {
            // ロールバック
            setProgressMap((prev) => ({
                ...prev,
                [stepNumber]: prevItem,
            }));
            toast.error(result.error);
            return;
        }

        setProgressMap((prev) => ({
            ...prev,
            [stepNumber]: {
                ...prevItem,
                homePracticeDone: Boolean(result.homePracticeDone),
                homePracticeDoneAt: result.homePracticeDoneAt ?? null,
            },
        }));

        if (nextDone) {
            toast.success(`Step ${stepNumber} のおうち練習を記録しました。`);
        } else {
            toast.info(`Step ${stepNumber} のおうち練習の記録を取り消しました。`);
        }
    };

    const filteredSteps =
        activeStage === 'all'
            ? sortedSteps
            : sortedSteps.filter((step) => step.stage_number === activeStage);

    // 縦型進捗ラインの伸長率算出
    const reachedInFiltered = useMemo(() => {
        if (filteredSteps.length <= 1) return 0;
        let lastReachedIdx = -1;
        filteredSteps.forEach((step, idx) => {
            const p = progressMap[step.step_number];
            const isCleared = Boolean(p?.clearedAt) || step.step_number < data.currentStep;
            const isCurrent = step.step_number === data.currentStep;
            if (isCleared || isCurrent) {
                lastReachedIdx = idx;
            }
        });
        if (lastReachedIdx <= 0) return 0;
        return Math.round((lastReachedIdx / (filteredSteps.length - 1)) * 100);
    }, [filteredSteps, progressMap, data.currentStep]);

    return (
        <div className="space-y-5">
            {/* 現在ステップ＆担当コーチひとことメモ サマリーカード */}
            <section
                aria-labelledby="current-step-summary-heading"
                className="bg-white border border-[#CFE7F5] rounded-2xl p-5 sm:p-7 space-y-5"
            >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-[#0277B6] text-white text-xs font-bold member-tabular tabular-nums whitespace-nowrap">
                                Step {data.currentStep}
                            </span>
                            {currentStepMeta && (
                                <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-xs font-semibold text-[#0369A1] whitespace-nowrap">
                                    Stage {currentStepMeta.stage_number}：{currentStepMeta.stage_name}
                                </span>
                            )}
                        </div>
                        <p className="text-[11px] font-semibold tracking-widest uppercase text-[#0369A1]">
                            Current Step
                        </p>
                        <h2
                            id="current-step-summary-heading"
                            className="member-heading text-lg sm:text-xl font-bold text-[#0F2940]"
                        >
                            {currentStepMeta?.title || 'プールへの入水と水しぶきに慣れる'}
                        </h2>
                    </div>

                    <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 shrink-0">
                        <div className="rounded-xl bg-[#F3FAFE] border border-[#CFE7F5] px-4 py-3 text-center">
                            <p className="text-[11px] font-medium text-[#4A657C] whitespace-nowrap">
                                クリア済み
                            </p>
                            <p className="mt-0.5 text-base font-bold text-[#0277B6] member-tabular tabular-nums whitespace-nowrap">
                                {clearedCount} / {sortedSteps.length}
                            </p>
                        </div>
                        <div className="rounded-xl bg-[#E8F6FD] border border-[#CFE7F5] px-4 py-3 text-center">
                            <p className="text-[11px] font-medium text-[#4A657C] whitespace-nowrap">
                                おうち練習
                            </p>
                            <p className="mt-0.5 text-base font-bold text-[#0277B6] member-tabular tabular-nums whitespace-nowrap">
                                {homePracticeDoneCount} 件
                            </p>
                        </div>
                    </div>
                </div>

                {data.coachStepMemo && (
                    <div className="member-accent-box bg-[#F3FAFE] border border-[#CFE7F5] space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#0369A1]">
                            <MessageSquareText className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>担当コーチからの今のステップへのひとこと</span>
                        </div>
                        <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#0F2940] whitespace-pre-wrap">
                            {data.coachStepMemo}
                        </p>
                    </div>
                )}
            </section>

            {/* 4ステージ切替タブ（横1行スクロール＋スライドインジケーター） */}
            <div className="bg-white border border-[#CFE7F5] rounded-2xl px-3 sm:px-5">
                <div
                    ref={tabContainerRef}
                    role="tablist"
                    aria-label="ステージ切り替え"
                    className="member-no-scrollbar relative flex items-center gap-1 overflow-x-auto pb-0.5 pr-2"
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

            {/* 縦型進捗ライン付き Step 1〜20 ロードマップ */}
            <div className="relative pl-8 sm:pl-11 space-y-4">
                {filteredSteps.length > 1 && (
                    <>
                        {/* 背景トラックライン */}
                        <div
                            aria-hidden="true"
                            className="pointer-events-none absolute left-[11px] sm:left-[15px] top-7 bottom-7 w-[2px] bg-[#CFE7F5] rounded-full"
                        />
                        {/* 進捗ライン（伸長アニメーション） */}
                        <div
                            aria-hidden="true"
                            style={{
                                height: `calc((100% - 3.5rem) * ${reachedInFiltered / 100})`,
                            }}
                            className="member-step-line-fill pointer-events-none absolute left-[11px] sm:left-[15px] top-7 w-[2px] bg-[#0277B6] rounded-full motion-reduce:transition-none"
                        />
                    </>
                )}

                {filteredSteps.map((step) => {
                    const isOpen = openSteps.includes(step.step_number);
                    const progress = progressMap[step.step_number];
                    const isExplicitCleared = Boolean(progress?.clearedAt);
                    const isCleared = isExplicitCleared || step.step_number < data.currentStep;
                    const isCurrent = step.step_number === data.currentStep;
                    const homePracticeDone = Boolean(progress?.homePracticeDone);
                    const clearedLabel = formatClearedDate(progress?.clearedAt);
                    const stepVideos = data.videosByStep[step.step_number] || [];

                    const panelId = `step-panel-${step.step_number}`;
                    const triggerId = `step-trigger-${step.step_number}`;

                    return (
                        <div key={step.step_number} className="relative">
                            {/* 縦型進捗ノード */}
                            <span
                                aria-hidden="true"
                                className={`absolute -left-8 sm:-left-11 top-5 w-6 h-6 sm:w-8 sm:h-8 rounded-full flex items-center justify-center z-10 transition-colors duration-300 ${
                                    isCleared
                                        ? 'bg-[#0277B6] text-white border border-[#0277B6]'
                                        : isCurrent
                                          ? 'bg-white border-2 border-[#0277B6] text-[#0277B6]'
                                          : 'bg-[#F3FAFE] border border-[#CFE7F5] text-[#4A657C]'
                                }`}
                            >
                                {isCleared ? (
                                    <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                ) : isCurrent ? (
                                    <span className="w-2.5 h-2.5 rounded-full bg-[#0277B6]" />
                                ) : (
                                    <span className="text-[11px] font-bold member-tabular tabular-nums">
                                        {step.step_number}
                                    </span>
                                )}
                            </span>

                            <article
                                className={`bg-white border rounded-2xl overflow-hidden transition-colors duration-300 ${
                                    isOpen || isCurrent
                                        ? 'border-[#0277B6]'
                                        : 'border-[#CFE7F5]'
                                }`}
                            >
                                <button
                                    id={triggerId}
                                    type="button"
                                    aria-expanded={isOpen}
                                    aria-controls={panelId}
                                    onClick={() => toggleStepAccordion(step.step_number)}
                                    className="w-full text-left p-5 sm:p-6 flex items-center justify-between gap-3.5 hover:bg-[#F3FAFE] active:bg-[#E8F6FD] transition-colors duration-200"
                                >
                                    <div className="min-w-0 flex-1 space-y-2.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span
                                                className={`inline-flex items-center px-3.5 py-1 rounded-full text-xs font-bold member-tabular tabular-nums whitespace-nowrap ${
                                                    isCurrent
                                                        ? 'bg-[#0277B6] text-white'
                                                        : 'bg-[#E8F6FD] border border-[#CFE7F5] text-[#0369A1]'
                                                }`}
                                            >
                                                Step {step.step_number}
                                            </span>
                                            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#F3FAFE] border border-[#CFE7F5] text-xs font-medium text-[#4A657C] whitespace-nowrap">
                                                {step.stage_name}
                                            </span>
                                            {isCleared && (
                                                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#0277B6] text-white text-[11px] font-bold whitespace-nowrap">
                                                    <Check className="w-3 h-3 shrink-0" />
                                                    <span>
                                                        {clearedLabel
                                                            ? `クリア (${clearedLabel})`
                                                            : 'クリア済み'}
                                                    </span>
                                                </span>
                                            )}
                                            {!isCleared && isCurrent && (
                                                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E8F6FD] border border-[#7DD3FC] text-[#0369A1] text-[11px] font-bold whitespace-nowrap">
                                                    取り組み中
                                                </span>
                                            )}
                                            {homePracticeDone && (
                                                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-[#0369A1] text-[11px] font-semibold whitespace-nowrap">
                                                    <Home className="w-3 h-3 shrink-0" />
                                                    <span>おうち練習済</span>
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
                                        <div className="px-5 pb-6 pt-5 sm:px-6 sm:pb-6 border-t border-[#CFE7F5] bg-white space-y-4">
                                            {/* 1. なぜこの練習が必要なのか */}
                                            <div className="bg-[#F3FAFE] border border-[#CFE7F5] rounded-xl p-4 sm:p-5">
                                                <h4 className="text-xs font-bold tracking-wider text-[#0369A1]">
                                                    なぜこの練習が必要なのか
                                                </h4>
                                                <p className="mt-2 text-[15px] leading-[1.85] tracking-[0.02em] text-[#0F2940]">
                                                    {step.why_important}
                                                </p>
                                            </div>

                                            {/* 2. 上達・学校水泳へのつながり */}
                                            <div className="bg-[#E8F6FD] border border-[#CFE7F5] rounded-xl p-4 sm:p-5">
                                                <h4 className="text-xs font-bold tracking-wider text-[#0369A1]">
                                                    上達・学校水泳へのつながり
                                                </h4>
                                                <p className="mt-2 text-[15px] leading-[1.85] tracking-[0.02em] text-[#0F2940]">
                                                    {step.goal_connection}
                                                </p>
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

                                            {/* 4. おうち・お風呂でできる1分プチ練習 + やってみたボタン */}
                                            {(step.home_practice_title || step.home_practice_desc) && (
                                                <div className="border border-[#CFE7F5] bg-[#F3FAFE] rounded-xl p-4 sm:p-5 space-y-3">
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
                                                        <p className="text-[15px] leading-[1.85] tracking-[0.02em] text-[#4A657C]">
                                                            {step.home_practice_desc}
                                                        </p>
                                                    )}

                                                    <div className="pt-1">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleToggleHomePractice(step.step_number)}
                                                            disabled={savingStep === step.step_number}
                                                            aria-pressed={homePracticeDone}
                                                            className={`w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-sm font-bold whitespace-nowrap transition-colors duration-300 ${
                                                                homePracticeDone
                                                                    ? 'bg-[#0277B6] text-white border border-[#0277B6] hover:bg-[#036096] active:opacity-90'
                                                                    : 'bg-white text-[#0369A1] border border-[#0277B6] hover:bg-[#E8F6FD] active:bg-[#D9F0FC]'
                                                            }`}
                                                        >
                                                            {savingStep === step.step_number ? (
                                                                <>
                                                                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                                                    <span>保存中...</span>
                                                                </>
                                                            ) : homePracticeDone ? (
                                                                <>
                                                                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                                                                    <span>おうちでやってみた！（記録済み）</span>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Sparkles className="w-4 h-4 shrink-0" />
                                                                    <span>おうちでやってみた！</span>
                                                                </>
                                                            )}
                                                        </button>
                                                    </div>
                                                </div>
                                            )}

                                            {/* 5. クリアの目安 */}
                                            <div className="border border-[#CFE7F5] rounded-xl p-4 sm:p-5 bg-white space-y-2">
                                                <h4 className="text-xs font-bold tracking-wider text-[#0369A1]">
                                                    クリアの目安
                                                </h4>
                                                <div className="flex items-start gap-2.5 text-[15px] leading-[1.85] tracking-[0.02em] text-[#0F2940]">
                                                    <span
                                                        aria-hidden="true"
                                                        className="mt-1.5 w-4 h-4 rounded-full bg-[#E8F6FD] border border-[#CFE7F5] text-[#0277B6] flex items-center justify-center shrink-0"
                                                    >
                                                        <Check className="w-3 h-3" />
                                                    </span>
                                                    <span className="min-w-0 flex-1">{step.clear_criteria}</span>
                                                </div>
                                            </div>

                                            {/* 6. 紐づくフォーム動画（登録済みの場合のみ） */}
                                            {stepVideos.length > 0 && (
                                                <div className="border border-[#CFE7F5] rounded-xl p-4 sm:p-5 bg-white space-y-3">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <h4 className="text-xs font-bold tracking-wider text-[#0369A1]">
                                                            このステップのフォーム動画
                                                        </h4>
                                                        <Link
                                                            href="/member/reports?tab=videos"
                                                            className="group inline-flex items-center gap-1 text-xs font-semibold text-[#0369A1] hover:underline"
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
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
