'use client'

import { useState } from 'react'
import { CoachSelect } from './CoachSelect'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import { updateStudentCoachAction } from '@/actions/student'

interface StudentCoachAssignerProps {
    studentId: string
    currentCoachId?: string | null
}

export function StudentCoachAssigner({ studentId, currentCoachId }: StudentCoachAssignerProps) {
    const [coachId, setCoachId] = useState(currentCoachId || '')
    const [loading, setLoading] = useState(false)
    const router = useRouter()

    const handleSave = async (newCoachId: string) => {
        if (loading) return
        setLoading(true)
        try {
            const normalizedCoachId =
                !newCoachId || newCoachId === 'unassigned' ? null : newCoachId
            const res = await updateStudentCoachAction(studentId, normalizedCoachId)
            if (!res.success) {
                throw new Error(res.error || '更新に失敗しました')
            }

            setCoachId(normalizedCoachId || '')
            toast.success(
                normalizedCoachId
                    ? '担当コーチを更新し、コーチへ通知しました'
                    : '担当コーチを解除し、前担当コーチへ通知しました'
            )
            router.refresh()
        } catch (error: any) {
            console.error(error)
            toast.error(error?.message || '更新に失敗しました')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div className="flex items-center gap-2">
            <CoachSelect
                value={coachId}
                onValueChange={handleSave}
                placeholder="担当コーチなし"
            />
        </div>
    )
}
