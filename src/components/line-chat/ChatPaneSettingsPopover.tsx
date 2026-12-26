'use client';

/**
 * LINEチャット・個別トーク用 サイドパネル展開＆サイズ設定ポップオーバー
 *
 * チャンネル切替バー（/line-chatのみ）・スレッド一覧・顧客カルテの表示/収納、
 * 幅プリセット/スライダー調整、狭い画面での自動収納を設定できます。
 */

import React from 'react';
import {
    EyeOff,
    PanelLeft,
    PanelLeftOpen,
    RotateCcw,
    SlidersHorizontal,
} from 'lucide-react';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import {
    CHAT_PANE_WIDTH_PRESETS,
    LINE_PANE_LIMITS,
    type LineChatChannelBarMode,
} from '@/lib/line-pane-layout';
import { cn } from '@/lib/utils';

interface ChatPaneSettingsPopoverProps {
    /** チャンネル切替バー制御（/line-chat 専用） */
    channelBarMode?: LineChatChannelBarMode;
    channelBarWidth?: number;
    onChannelBarModeChange?: (mode: LineChatChannelBarMode) => void;
    onChannelBarWidthChange?: (width: number) => void;
    /** スレッド一覧制御 */
    showThreadPane: boolean;
    threadPaneWidth: number;
    threadPaneMin?: number;
    threadPaneMax?: number;
    onShowThreadPaneChange: (show: boolean) => void;
    onThreadPaneWidthChange: (width: number) => void;
    /** 顧客カルテ制御 */
    showProfilePane: boolean;
    profilePaneWidth: number;
    onShowProfilePaneChange: (show: boolean) => void;
    onProfilePaneWidthChange: (width: number) => void;
    /** 狭い画面でカルテを自動でしまう */
    autoCollapseProfileOnNarrow: boolean;
    onAutoCollapseProfileOnNarrowChange: (enabled: boolean) => void;
    /** すべて既定レイアウトへ戻す */
    onResetLayout: () => void;
    /** 見た目バリアント */
    compact?: boolean;
    align?: 'start' | 'center' | 'end';
    className?: string;
}

export function ChatPaneSettingsPopover({
    channelBarMode,
    channelBarWidth,
    onChannelBarModeChange,
    onChannelBarWidthChange,
    showThreadPane,
    threadPaneWidth,
    threadPaneMin = LINE_PANE_LIMITS.threadPane.min,
    threadPaneMax = LINE_PANE_LIMITS.threadPane.max,
    onShowThreadPaneChange,
    onThreadPaneWidthChange,
    showProfilePane,
    profilePaneWidth,
    onShowProfilePaneChange,
    onProfilePaneWidthChange,
    autoCollapseProfileOnNarrow,
    onAutoCollapseProfileOnNarrowChange,
    onResetLayout,
    compact = false,
    align = 'end',
    className,
}: ChatPaneSettingsPopoverProps) {
    const hasChannelBar =
        channelBarMode !== undefined &&
        channelBarWidth !== undefined &&
        typeof onChannelBarModeChange === 'function' &&
        typeof onChannelBarWidthChange === 'function';

    return (
        <Popover>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    title="パネルの表示・サイズ設定"
                    aria-label="パネルの表示・サイズ設定"
                    className={cn(
                        'hidden md:inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors shrink-0',
                        compact ? 'h-8 w-8' : 'h-8 px-2.5 text-xs font-semibold whitespace-nowrap',
                        className
                    )}
                >
                    <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {!compact && <span>パネル設定</span>}
                </button>
            </PopoverTrigger>
            <PopoverContent
                side="bottom"
                align={align}
                sideOffset={8}
                className="w-80 p-4 rounded-xl border-slate-200/90 bg-white/95 backdrop-blur-xl shadow-xl z-[70]"
            >
                <div className="space-y-4">
                    <div className="border-b border-slate-100 pb-2.5">
                        <h3 className="text-sm font-bold text-slate-900">
                            パネル表示・サイズ設定
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            各パネルの境界線をドラッグしても幅を自由に調整できます
                        </p>
                    </div>

                    {/* チャンネル切替バー（/line-chat 専用） */}
                    {hasChannelBar && (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <Label className="text-xs font-semibold text-slate-700">
                                    チャンネルバー
                                </Label>
                                {channelBarMode === 'expanded' && (
                                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                                        {channelBarWidth}px
                                    </span>
                                )}
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                                {(
                                    [
                                        { value: 'expanded', label: '展開', icon: PanelLeftOpen },
                                        { value: 'mini', label: 'アイコン', icon: PanelLeft },
                                        { value: 'hidden', label: '隠す', icon: EyeOff },
                                    ] as const
                                ).map((opt) => {
                                    const Icon = opt.icon;
                                    const active = channelBarMode === opt.value;
                                    return (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            onClick={() => onChannelBarModeChange(opt.value)}
                                            className={cn(
                                                'flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap',
                                                active
                                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                            )}
                                        >
                                            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                            <span>{opt.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                            {channelBarMode === 'expanded' && (
                                <div className="space-y-1.5 pt-1">
                                    <input
                                        type="range"
                                        min={LINE_PANE_LIMITS.channelBar.min}
                                        max={LINE_PANE_LIMITS.channelBar.max}
                                        step={4}
                                        value={channelBarWidth}
                                        onChange={(e) => onChannelBarWidthChange(Number(e.target.value))}
                                        aria-label="チャンネルバーの幅"
                                        className="w-full h-1.5 rounded-lg appearance-none bg-slate-200 accent-emerald-600 cursor-pointer"
                                    />
                                    <div className="grid grid-cols-3 gap-1">
                                        {CHAT_PANE_WIDTH_PRESETS.channelBar.map((preset) => (
                                            <button
                                                key={preset.id}
                                                type="button"
                                                onClick={() => onChannelBarWidthChange(preset.width)}
                                                className={cn(
                                                    'rounded-md border py-1 text-[10px] font-medium transition-colors',
                                                    Math.abs(channelBarWidth - preset.width) <= 4
                                                        ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                                        : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                                                )}
                                            >
                                                {preset.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* スレッド一覧パネル */}
                    <div className={cn('space-y-2', hasChannelBar && 'pt-3 border-t border-slate-100')}>
                        <div className="flex items-center justify-between gap-2">
                            <Label
                                htmlFor="chat-pane-show-thread"
                                className="text-xs font-semibold text-slate-700 cursor-pointer"
                            >
                                トーク一覧を表示
                            </Label>
                            <div className="flex items-center gap-2">
                                {showThreadPane && (
                                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                                        {threadPaneWidth}px
                                    </span>
                                )}
                                <Switch
                                    id="chat-pane-show-thread"
                                    checked={showThreadPane}
                                    onCheckedChange={onShowThreadPaneChange}
                                />
                            </div>
                        </div>
                        {showThreadPane && (
                            <div className="space-y-1.5">
                                <input
                                    type="range"
                                    min={threadPaneMin}
                                    max={threadPaneMax}
                                    step={4}
                                    value={threadPaneWidth}
                                    onChange={(e) => onThreadPaneWidthChange(Number(e.target.value))}
                                    aria-label="トーク一覧の幅"
                                    className="w-full h-1.5 rounded-lg appearance-none bg-slate-200 accent-emerald-600 cursor-pointer"
                                />
                                <div className="grid grid-cols-3 gap-1">
                                    {CHAT_PANE_WIDTH_PRESETS.threadPane.map((preset) => (
                                        <button
                                            key={preset.id}
                                            type="button"
                                            onClick={() => onThreadPaneWidthChange(preset.width)}
                                            className={cn(
                                                'rounded-md border py-1 text-[10px] font-medium transition-colors',
                                                Math.abs(threadPaneWidth - preset.width) <= 4
                                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                                    : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                                            )}
                                        >
                                            {preset.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* 顧客カルテパネル */}
                    <div className="space-y-2 pt-3 border-t border-slate-100">
                        <div className="flex items-center justify-between gap-2">
                            <Label
                                htmlFor="chat-pane-show-profile"
                                className="text-xs font-semibold text-slate-700 cursor-pointer"
                            >
                                顧客カルテを表示
                            </Label>
                            <div className="flex items-center gap-2">
                                {showProfilePane && (
                                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                                        {profilePaneWidth}px
                                    </span>
                                )}
                                <Switch
                                    id="chat-pane-show-profile"
                                    checked={showProfilePane}
                                    onCheckedChange={onShowProfilePaneChange}
                                />
                            </div>
                        </div>
                        {showProfilePane && (
                            <div className="space-y-1.5">
                                <input
                                    type="range"
                                    min={LINE_PANE_LIMITS.profilePane.min}
                                    max={LINE_PANE_LIMITS.profilePane.max}
                                    step={4}
                                    value={profilePaneWidth}
                                    onChange={(e) => onProfilePaneWidthChange(Number(e.target.value))}
                                    aria-label="顧客カルテの幅"
                                    className="w-full h-1.5 rounded-lg appearance-none bg-slate-200 accent-emerald-600 cursor-pointer"
                                />
                                <div className="grid grid-cols-3 gap-1">
                                    {CHAT_PANE_WIDTH_PRESETS.profilePane.map((preset) => (
                                        <button
                                            key={preset.id}
                                            type="button"
                                            onClick={() => onProfilePaneWidthChange(preset.width)}
                                            className={cn(
                                                'rounded-md border py-1 text-[10px] font-medium transition-colors',
                                                Math.abs(profilePaneWidth - preset.width) <= 4
                                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                                                    : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                                            )}
                                        >
                                            {preset.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* 狭い画面時の自動収納 */}
                    <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                        <div className="space-y-0.5 min-w-0">
                            <Label
                                htmlFor="chat-pane-auto-narrow"
                                className="text-xs font-semibold text-slate-800 cursor-pointer"
                            >
                                狭い画面でカルテを自動収納
                            </Label>
                            <p className="text-[11px] text-slate-500 leading-snug">
                                1280px未満では会話領域を優先します
                            </p>
                        </div>
                        <Switch
                            id="chat-pane-auto-narrow"
                            checked={autoCollapseProfileOnNarrow}
                            onCheckedChange={onAutoCollapseProfileOnNarrowChange}
                        />
                    </div>

                    <div className="pt-2 border-t border-slate-100">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={onResetLayout}
                            className="w-full h-8 text-xs text-slate-600 hover:text-slate-900"
                        >
                            <RotateCcw className="h-3.5 w-3.5 mr-1.5 shrink-0" aria-hidden="true" />
                            既定レイアウトに戻す
                        </Button>
                    </div>
                </div>
            </PopoverContent>
        </Popover>
    );
}
