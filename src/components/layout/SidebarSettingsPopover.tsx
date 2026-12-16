'use client'

import { SlidersHorizontal, PanelLeft, EyeOff } from 'lucide-react'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { usePortalSidebar, type SidebarCollapseStyle } from './PortalSidebarContext'
import { cn } from '@/lib/utils'

interface SidebarSettingsPopoverProps {
    /** 展開表示かどうか（コンパクト表示時にラベルを隠すため） */
    compact?: boolean
    /** ポップオーバーの配置方向 */
    side?: 'right' | 'bottom' | 'top' | 'left'
    align?: 'start' | 'center' | 'end'
    /** テーマトーン（admin/coach用の slate 系 or 会員用の sky 系） */
    tone?: 'slate' | 'sky'
    className?: string
}

export function SidebarSettingsPopover({
    compact = false,
    side = 'right',
    align = 'start',
    tone = 'slate',
    className,
}: SidebarSettingsPopoverProps) {
    const {
        settings,
        updateSettings,
        isSettingsOpen,
        setIsSettingsOpen,
    } = usePortalSidebar()

    const activeToneClass =
        tone === 'sky'
            ? 'bg-sky-50 border-sky-300 text-sky-700'
            : 'bg-blue-50 border-blue-300 text-blue-700'

    return (
        <Popover open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    title="サイドパネル設定"
                    aria-label="サイドパネル設定"
                    className={cn(
                        'inline-flex items-center justify-center gap-2 rounded-lg transition-colors text-slate-500 hover:text-slate-800 hover:bg-slate-100/80',
                        compact ? 'h-8 w-8' : 'px-2.5 py-1.5 text-xs font-medium',
                        isSettingsOpen && 'bg-slate-100 text-slate-900',
                        className
                    )}
                >
                    <SlidersHorizontal className="h-4 w-4 shrink-0" />
                    {!compact && <span>パネル設定</span>}
                </button>
            </PopoverTrigger>
            <PopoverContent
                side={side}
                align={align}
                sideOffset={8}
                className="w-80 p-4 rounded-xl border-slate-200/90 bg-white/95 backdrop-blur-xl shadow-xl z-[70]"
            >
                <div className="space-y-4">
                    <div className="border-b border-slate-100 pb-2.5">
                        <h3 className="text-sm font-bold text-slate-900">サイドパネル設定</h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                            サイドパネルのしまい方や自動収納を設定します
                        </p>
                    </div>

                    {/* しまい方のスタイル */}
                    <div className="space-y-2">
                        <Label className="text-xs font-semibold text-slate-700">
                            しまった時の表示
                        </Label>
                        <div className="grid grid-cols-2 gap-2">
                            {(
                                [
                                    {
                                        value: 'mini',
                                        label: 'アイコンのみ',
                                        desc: '細く残して素早く移動',
                                        icon: PanelLeft,
                                    },
                                    {
                                        value: 'hidden',
                                        label: '完全に隠す',
                                        desc: '画面を最大限に広く',
                                        icon: EyeOff,
                                    },
                                ] as const
                            ).map((option) => {
                                const Icon = option.icon
                                const selected = settings.collapseStyle === option.value
                                return (
                                    <button
                                        key={option.value}
                                        type="button"
                                        onClick={() =>
                                            updateSettings({
                                                collapseStyle: option.value as SidebarCollapseStyle,
                                            })
                                        }
                                        className={cn(
                                            'flex flex-col items-start gap-1 p-2.5 rounded-lg border text-left transition-all',
                                            selected
                                                ? activeToneClass
                                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                        )}
                                    >
                                        <div className="flex items-center gap-1.5 font-semibold text-xs">
                                            <Icon className="h-3.5 w-3.5" />
                                            <span>{option.label}</span>
                                        </div>
                                        <span className="text-[10px] opacity-80 leading-tight">
                                            {option.desc}
                                        </span>
                                    </button>
                                )
                            })}
                        </div>
                    </div>

                    {/* 自動収納オプション */}
                    <div className="space-y-3 pt-1 border-t border-slate-100">
                        <div className="flex items-center justify-between gap-3">
                            <div className="space-y-0.5">
                                <Label
                                    htmlFor="sidebar-auto-hide"
                                    className="text-xs font-semibold text-slate-800 cursor-pointer"
                                >
                                    自動でしまう（ホバーで開く）
                                </Label>
                                <p className="text-[11px] text-slate-500 leading-snug">
                                    カーソルを離すと自動でしまい、左端に近づけると開きます
                                </p>
                            </div>
                            <Switch
                                id="sidebar-auto-hide"
                                checked={settings.autoHideOnLeave}
                                onCheckedChange={(checked) =>
                                    updateSettings({
                                        autoHideOnLeave: checked,
                                        isCollapsed: checked ? true : settings.isCollapsed,
                                    })
                                }
                            />
                        </div>

                        <div className="flex items-center justify-between gap-3">
                            <div className="space-y-0.5">
                                <Label
                                    htmlFor="sidebar-auto-nav"
                                    className="text-xs font-semibold text-slate-800 cursor-pointer"
                                >
                                    メニュー選択時に自動でしまう
                                </Label>
                                <p className="text-[11px] text-slate-500 leading-snug">
                                    ページを移動したタイミングで自動的にしまわれます
                                </p>
                            </div>
                            <Switch
                                id="sidebar-auto-nav"
                                checked={settings.autoCollapseOnNavigate}
                                onCheckedChange={(checked) =>
                                    updateSettings({ autoCollapseOnNavigate: checked })
                                }
                            />
                        </div>

                        <div className="flex items-center justify-between gap-3">
                            <div className="space-y-0.5">
                                <Label
                                    htmlFor="sidebar-auto-narrow"
                                    className="text-xs font-semibold text-slate-800 cursor-pointer"
                                >
                                    画面が狭い時は自動でしまう
                                </Label>
                                <p className="text-[11px] text-slate-500 leading-snug">
                                    ウィンドウ幅が狭い時（1280px未満）は自動で縮小します
                                </p>
                            </div>
                            <Switch
                                id="sidebar-auto-narrow"
                                checked={settings.autoCollapseOnNarrow}
                                onCheckedChange={(checked) =>
                                    updateSettings({ autoCollapseOnNarrow: checked })
                                }
                            />
                        </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                        <span>ショートカット</span>
                        <kbd className="px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded border border-slate-200 font-mono text-[10px]">
                            ⌘B / Ctrl+B
                        </kbd>
                    </div>
                </div>
            </PopoverContent>
        </Popover>
    )
}
