'use client'

import React from 'react'
import { MapPin, RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
    LEAD_REGION_META,
    LEAD_REGION_ORDER,
    OSAKA_SUB_AREA_LABELS,
    OSAKA_SUB_AREA_ORDER,
    type LeadRegionKey,
    type OsakaSubAreaKey,
} from '@/lib/lead-area-grouping'

export interface LeadAreaFilterBarProps {
    regionFilter: 'all' | LeadRegionKey
    onRegionFilterChange: (next: 'all' | LeadRegionKey) => void
    osakaSubFilter: 'all' | OsakaSubAreaKey
    onOsakaSubFilterChange: (next: 'all' | OsakaSubAreaKey) => void
    regionCounts: Record<LeadRegionKey, number>
    osakaSubCounts: Record<OsakaSubAreaKey, number>
    totalCount: number
    /** 補助テキストや追加フィルタを右側に並べるスロット（任意） */
    extraControls?: React.ReactNode
    className?: string
}

/**
 * 案件一覧（/coach/leads, /admin/leads）で共通利用するエリア絞り込みバー
 *
 * - 第1階層：広域エリアピル（件数1件以上、または現在選択中の地域のみ表示）
 * - 第2階層：大阪・関西選択中かつ有効サブエリアが2種類以上のときのみサブエリアピルを表示
 * - すべての操作ピルで min-h-[44px] のタップ領域を確保
 */
export function LeadAreaFilterBar({
    regionFilter,
    onRegionFilterChange,
    osakaSubFilter,
    onOsakaSubFilterChange,
    regionCounts,
    osakaSubCounts,
    totalCount,
    extraControls,
    className,
}: LeadAreaFilterBarProps) {
    // 件数がある地域、または現在選択中の地域のみ表示してノイズを抑える
    const visibleRegions = LEAD_REGION_ORDER.filter(
        (key) => regionCounts[key] > 0 || regionFilter === key
    )

    // 有効な大阪サブエリア（件数1以上）を抽出
    const activeOsakaSubAreas = OSAKA_SUB_AREA_ORDER.filter(
        (subKey) => osakaSubCounts[subKey] > 0
    )
    const showOsakaSubBar = regionFilter === 'osaka' && activeOsakaSubAreas.length >= 2

    // 現在選択中の地域が他条件により0件になった場合でも「すべて」へ戻しやすくする
    const selectedRegionCount =
        regionFilter === 'all' ? totalCount : regionCounts[regionFilter] ?? 0

    const handleSelectRegion = (next: 'all' | LeadRegionKey) => {
        onRegionFilterChange(next)
        if (next !== 'osaka') {
            onOsakaSubFilterChange('all')
        }
    }

    return (
        <section
            aria-label="エリア別絞り込み"
            className={cn(
                'space-y-2.5 rounded-2xl bg-white border border-slate-200/80 p-3 sm:p-4 shadow-2xs min-w-0',
                className
            )}
        >
            {/* 上段ヘッダー行：見出し + 追加スロット（スマホ幅は縦積みで衝突回避） */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                    <MapPin className="h-4 w-4 text-sky-600 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-bold text-slate-700 whitespace-nowrap">
                        エリアで絞り込み
                    </span>
                    {regionFilter !== 'all' && selectedRegionCount === 0 && totalCount > 0 && (
                        <button
                            type="button"
                            onClick={() => handleSelectRegion('all')}
                            className="ml-1 inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-full text-xs font-semibold text-sky-700 hover:bg-sky-50 transition-colors whitespace-nowrap shrink-0"
                        >
                            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>すべてに戻す</span>
                        </button>
                    )}
                </div>
                {extraControls && (
                    <div className="min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar">
                        {extraControls}
                    </div>
                )}
            </div>

            {/* 第1階層：広域エリアピル群（横1行スクロール） */}
            <div
                role="group"
                aria-label="広域エリア選択"
                className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
            >
                <button
                    type="button"
                    aria-pressed={regionFilter === 'all'}
                    onClick={() => handleSelectRegion('all')}
                    className={cn(
                        'min-h-[44px] px-3.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5',
                        regionFilter === 'all'
                            ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    )}
                >
                    <span>すべて</span>
                    <span
                        className={cn(
                            'tabular-nums text-[11px] font-bold',
                            regionFilter === 'all' ? 'text-slate-200' : 'text-slate-500'
                        )}
                    >
                        ({totalCount})
                    </span>
                </button>

                {visibleRegions.map((key) => {
                    const meta = LEAD_REGION_META[key]
                    const isSelected = regionFilter === key
                    const count = regionCounts[key] ?? 0
                    return (
                        <button
                            key={key}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => handleSelectRegion(key)}
                            className={cn(
                                'min-h-[44px] px-3.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5',
                                isSelected
                                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            )}
                        >
                            <span
                                className={cn(
                                    'h-2 w-2 rounded-full shrink-0',
                                    isSelected ? 'bg-white' : meta.dotClassName
                                )}
                                aria-hidden="true"
                            />
                            <span>{meta.shortLabel}</span>
                            <span
                                className={cn(
                                    'tabular-nums text-[11px] font-bold',
                                    isSelected ? 'text-slate-200' : 'text-slate-500'
                                )}
                            >
                                ({count})
                            </span>
                        </button>
                    )
                })}
            </div>

            {/* 第2階層：大阪・関西内の詳細サブエリアピル群（2種以上のサブエリアがあるときのみ表示） */}
            {showOsakaSubBar && (
                <div
                    role="group"
                    aria-label="大阪・関西の詳細エリア選択"
                    className="bg-teal-50/50 border border-teal-100 rounded-xl p-2 space-y-1.5 min-w-0"
                >
                    <div className="text-[11px] font-semibold text-teal-800 px-1">
                        大阪・関西の詳細エリア
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        <button
                            type="button"
                            aria-pressed={osakaSubFilter === 'all'}
                            onClick={() => onOsakaSubFilterChange('all')}
                            className={cn(
                                'min-h-[44px] px-3 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5',
                                osakaSubFilter === 'all'
                                    ? 'bg-teal-700 text-white border-teal-700 shadow-2xs'
                                    : 'bg-white text-teal-900 border-teal-200 hover:bg-teal-50'
                            )}
                        >
                            <span>大阪・関西すべて</span>
                            <span
                                className={cn(
                                    'tabular-nums text-[11px] font-bold',
                                    osakaSubFilter === 'all' ? 'text-teal-100' : 'text-teal-700'
                                )}
                            >
                                ({regionCounts.osaka})
                            </span>
                        </button>

                        {OSAKA_SUB_AREA_ORDER.filter(
                            (subKey) => osakaSubCounts[subKey] > 0 || osakaSubFilter === subKey
                        ).map((subKey) => {
                            const isSelected = osakaSubFilter === subKey
                            const count = osakaSubCounts[subKey] ?? 0
                            return (
                                <button
                                    key={subKey}
                                    type="button"
                                    aria-pressed={isSelected}
                                    onClick={() => onOsakaSubFilterChange(subKey)}
                                    className={cn(
                                        'min-h-[44px] px-3 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5',
                                        isSelected
                                            ? 'bg-teal-700 text-white border-teal-700 shadow-2xs'
                                            : 'bg-white text-teal-900 border-teal-200 hover:bg-teal-50'
                                    )}
                                >
                                    <span>{OSAKA_SUB_AREA_LABELS[subKey]}</span>
                                    <span
                                        className={cn(
                                            'tabular-nums text-[11px] font-bold',
                                            isSelected ? 'text-teal-100' : 'text-teal-700'
                                        )}
                                    >
                                        ({count})
                                    </span>
                                </button>
                            )
                        })}
                    </div>
                </div>
            )}
        </section>
    )
}
