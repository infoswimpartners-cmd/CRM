'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { updateCoachActivityStatusAction } from '@/actions/coaches'
import {
    CoachActivityStatus,
    COACH_ACTIVITY_STATUS_LABELS,
} from '@/lib/coach-activity-status'

interface CoachActivityStatusSelectProps {
    coachId: string
    coachName: string
    value: CoachActivityStatus
    onChanged?: (nextStatus: CoachActivityStatus) => void
}

/**
 * コーチの稼働ステータス（「稼働中」／「非稼働」）を即時切り替えるバッジ風セレクト
 */
export function CoachActivityStatusSelect({
    coachId,
    coachName,
    value,
    onChanged,
}: CoachActivityStatusSelectProps) {
    const router = useRouter()
    const [loading, setLoading] = useState(false)
    const [currentValue, setCurrentValue] = useState<CoachActivityStatus>(value)

    useEffect(() => {
        setCurrentValue(value)
    }, [value])

    const handleValueChange = async (nextValue: string) => {
        const nextStatus: CoachActivityStatus =
            nextValue === 'inactive' ? 'inactive' : 'active'
        if (nextStatus === currentValue || loading) return

        const prevStatus = currentValue
        // オプティミスティック更新
        setCurrentValue(nextStatus)
        onChanged?.(nextStatus)
        setLoading(true)

        try {
            const res = await updateCoachActivityStatusAction(coachId, nextStatus)
            if (!res.success) {
                throw new Error(res.error || '稼働ステータスの更新に失敗しました')
            }

            toast.success(
                `${coachName || 'コーチ'}の稼働状況を「${COACH_ACTIVITY_STATUS_LABELS[nextStatus]}」に変更しました`
            )
            router.refresh()
        } catch (err: any) {
            // 失敗時は元のステータスへロールバック
            setCurrentValue(prevStatus)
            onChanged?.(prevStatus)
            toast.error(err?.message || '稼働ステータスの更新に失敗しました')
        } finally {
            setLoading(false)
        }
    }

    const isActive = currentValue === 'active'
    const triggerStyle = isActive
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100/70'
        : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200/70'

    return (
        <Select value={currentValue} onValueChange={handleValueChange} disabled={loading}>
            <SelectTrigger
                size="sm"
                className={`h-8 w-[112px] text-xs font-medium whitespace-nowrap transition-colors ${triggerStyle}`}
                aria-label={`${coachName || 'コーチ'}の稼働状況`}
            >
                <SelectValue>
                    <span className="flex items-center gap-1.5">
                        {loading ? (
                            <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                        ) : (
                            <span
                                className={`h-2 w-2 rounded-full shrink-0 ${
                                    isActive ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                            />
                        )}
                        <span>{COACH_ACTIVITY_STATUS_LABELS[currentValue]}</span>
                    </span>
                </SelectValue>
            </SelectTrigger>
            <SelectContent position="popper" align="start">
                <SelectItem value="active">
                    <span className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                        <span>稼働中</span>
                    </span>
                </SelectItem>
                <SelectItem value="inactive">
                    <span className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-slate-400 shrink-0" />
                        <span>非稼働（休止中）</span>
                    </span>
                </SelectItem>
            </SelectContent>
        </Select>
    )
}
