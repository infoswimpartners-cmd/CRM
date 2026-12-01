'use client'

import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from '@/components/ui/button'
import { ChevronRight, User, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { CoachDeleteButton } from '@/components/admin/CoachDeleteButton'
import { CoachResendButton } from '@/components/admin/CoachResendButton'
import { CoachInviteLinkButton } from '@/components/admin/CoachInviteLinkButton'
import { AdminResetPasswordDialog } from '@/components/admin/AdminResetPasswordDialog'
import { AdminChangeCoachEmailDialog } from '@/components/admin/AdminChangeCoachEmailDialog'
import { CoachActivityStatusSelect } from '@/components/admin/CoachActivityStatusSelect'
import {
    CoachActivityStatus,
    normalizeCoachActivityStatus,
} from '@/lib/coach-activity-status'
import { useEffect, useState } from 'react'

interface Coach {
    id: string
    full_name: string
    email: string
    avatar_url: string | null
    role: string
    coach_number?: string | null
    status?: string // Added status
    activity_status?: CoachActivityStatus
    onboarding_completed_at?: string | null
    created_at?: string | null
}

interface CoachTableProps {
    coaches: Coach[]
    studentCounts: Record<string, number>
}

export function CoachTable({ coaches, studentCounts }: CoachTableProps) {
    const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null)
    const [activityFilter, setActivityFilter] = useState<'all' | 'active' | 'inactive'>('all')
    const [activityStatuses, setActivityStatuses] = useState<Record<string, CoachActivityStatus>>(() => {
        const initial: Record<string, CoachActivityStatus> = {}
        for (const coach of coaches) {
            initial[coach.id] = normalizeCoachActivityStatus(coach.activity_status)
        }
        return initial
    })

    // 親からの props 更新時にローカルの稼働ステータスを同期
    useEffect(() => {
        const next: Record<string, CoachActivityStatus> = {}
        for (const coach of coaches) {
            next[coach.id] = normalizeCoachActivityStatus(coach.activity_status)
        }
        setActivityStatuses(next)
    }, [coaches])

    const getActivityStatus = (coach: Coach): CoachActivityStatus => {
        return activityStatuses[coach.id] ?? normalizeCoachActivityStatus(coach.activity_status)
    }

    const activeCount = coaches.filter((c) => getActivityStatus(c) === 'active').length
    const inactiveCount = coaches.filter((c) => getActivityStatus(c) === 'inactive').length

    const handleSort = (key: string) => {
        let direction: 'asc' | 'desc' = 'asc'
        if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
            direction = 'desc'
        }
        setSortConfig({ key, direction })
    }

    const filteredCoaches = coaches.filter((coach) => {
        if (activityFilter === 'all') return true
        return getActivityStatus(coach) === activityFilter
    })

    const sortedCoaches = [...filteredCoaches].sort((a, b) => {
        if (!sortConfig) return 0

        const { key, direction } = sortConfig

        let valueA: any
        let valueB: any

        if (key === 'student_count') {
            valueA = studentCounts[a.id] || 0
            valueB = studentCounts[b.id] || 0
        } else if (key === 'activity_status') {
            valueA = getActivityStatus(a)
            valueB = getActivityStatus(b)
        } else {
            // @ts-ignore
            valueA = a[key]
            // @ts-ignore
            valueB = b[key]
        }

        if (valueA < valueB) {
            return direction === 'asc' ? -1 : 1
        }
        if (valueA > valueB) {
            return direction === 'asc' ? 1 : -1
        }
        return 0
    })

    const SortIcon = ({ column }: { column: string }) => {
        if (sortConfig?.key !== column) return <ArrowUpDown className="ml-2 h-4 w-4 text-slate-400" />
        if (sortConfig.direction === 'asc') return <ArrowUp className="ml-2 h-4 w-4 text-primary" />
        return <ArrowDown className="ml-2 h-4 w-4 text-primary" />
    }

    return (
        <div className="space-y-3">
            {/* 稼働状況フィルターバー */}
            <div className="flex flex-wrap items-center gap-2">
                <Button
                    type="button"
                    size="sm"
                    variant={activityFilter === 'all' ? 'default' : 'outline'}
                    onClick={() => setActivityFilter('all')}
                    className="h-8 text-xs whitespace-nowrap"
                >
                    すべて ({coaches.length})
                </Button>
                <Button
                    type="button"
                    size="sm"
                    variant={activityFilter === 'active' ? 'default' : 'outline'}
                    onClick={() => setActivityFilter('active')}
                    className={`h-8 text-xs whitespace-nowrap gap-1.5 ${
                        activityFilter === 'active'
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                    }`}
                >
                    <span
                        className={`h-2 w-2 rounded-full ${
                            activityFilter === 'active' ? 'bg-white' : 'bg-emerald-500'
                        }`}
                    />
                    稼働中 ({activeCount})
                </Button>
                <Button
                    type="button"
                    size="sm"
                    variant={activityFilter === 'inactive' ? 'default' : 'outline'}
                    onClick={() => setActivityFilter('inactive')}
                    className={`h-8 text-xs whitespace-nowrap gap-1.5 ${
                        activityFilter === 'inactive'
                            ? 'bg-slate-700 hover:bg-slate-800 text-white'
                            : 'text-slate-600 border-slate-300 hover:bg-slate-100'
                    }`}
                >
                    <span
                        className={`h-2 w-2 rounded-full ${
                            activityFilter === 'inactive' ? 'bg-white' : 'bg-slate-400'
                        }`}
                    />
                    非稼働 ({inactiveCount})
                </Button>
            </div>

            <div className="border rounded-md overflow-x-auto bg-white">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead
                                className="cursor-pointer hover:bg-slate-50 transition-colors whitespace-nowrap"
                                onClick={() => handleSort('status')}
                            >
                                <div className="flex items-center">
                                    状態
                                    <SortIcon column="status" />
                                </div>
                            </TableHead>
                            <TableHead
                                className="cursor-pointer hover:bg-slate-50 transition-colors whitespace-nowrap"
                                onClick={() => handleSort('activity_status')}
                            >
                                <div className="flex items-center">
                                    稼働状況
                                    <SortIcon column="activity_status" />
                                </div>
                            </TableHead>
                            <TableHead
                                className="cursor-pointer hover:bg-slate-50 transition-colors whitespace-nowrap"
                                onClick={() => handleSort('full_name')}
                            >
                                <div className="flex items-center">
                                    コーチ
                                    <SortIcon column="full_name" />
                                </div>
                            </TableHead>
                            <TableHead
                                className="cursor-pointer hover:bg-slate-50 transition-colors whitespace-nowrap"
                                onClick={() => handleSort('email')}
                            >
                                <div className="flex items-center">
                                    メールアドレス
                                    <SortIcon column="email" />
                                </div>
                            </TableHead>
                            <TableHead
                                className="cursor-pointer hover:bg-slate-50 transition-colors whitespace-nowrap"
                                onClick={() => handleSort('student_count')}
                            >
                                <div className="flex items-center">
                                    担当生徒数
                                    <SortIcon column="student_count" />
                                </div>
                            </TableHead>
                            <TableHead className="text-right whitespace-nowrap">詳細</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {sortedCoaches.map((coach) => {
                            const activityStatus = getActivityStatus(coach)
                            const isInactive = activityStatus === 'inactive'

                            return (
                                <TableRow
                                    key={coach.id}
                                    className={isInactive ? 'bg-slate-50/70' : undefined}
                                >
                                    <TableCell className="whitespace-nowrap">
                                        {coach.status === 'pending' ? (
                                            <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">招待中</Badge>
                                        ) : !coach.onboarding_completed_at && coach.role === 'coach' && (!coach.created_at || new Date(coach.created_at).getTime() >= new Date('2026-10-25T17:00:00+09:00').getTime()) ? (
                                            <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">設定・契約中</Badge>
                                        ) : (
                                            <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">有効</Badge>
                                        )}
                                    </TableCell>
                                    <TableCell>
                                        <CoachActivityStatusSelect
                                            coachId={coach.id}
                                            coachName={coach.full_name || '名称未設定'}
                                            value={activityStatus}
                                            onChanged={(nextStatus) =>
                                                setActivityStatuses((prev) => ({
                                                    ...prev,
                                                    [coach.id]: nextStatus,
                                                }))
                                            }
                                        />
                                    </TableCell>
                                    <TableCell className={`flex items-center gap-3 font-medium whitespace-nowrap ${isInactive ? 'text-slate-500' : ''}`}>
                                        <Avatar>
                                            <AvatarImage src={coach.avatar_url || undefined} />
                                            <AvatarFallback><User className="h-4 w-4" /></AvatarFallback>
                                        </Avatar>
                                        <span>{coach.full_name}</span>
                                        {coach.role === 'admin' && (
                                            <Badge className="bg-purple-100 text-purple-700 border-purple-200 hover:bg-purple-100 text-xs font-normal">
                                                管理者
                                            </Badge>
                                        )}
                                        {coach.coach_number && (
                                            <Badge variant="secondary" className="text-xs font-normal">
                                                {coach.coach_number}
                                            </Badge>
                                        )}
                                    </TableCell>
                                    <TableCell className={isInactive ? 'text-slate-500' : undefined}>
                                        {coach.email}
                                    </TableCell>
                                    <TableCell className="whitespace-nowrap">
                                        <span className="font-bold">{studentCounts[coach.id] || 0}</span> 名
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <div className="flex justify-end gap-2">
                                            {coach.status === 'pending' && (
                                                <>
                                                    <CoachInviteLinkButton coachId={coach.id} coachName={coach.full_name} />
                                                    <CoachResendButton coachId={coach.id} coachName={coach.full_name} />
                                                </>
                                            )}
                                            <Button variant="ghost" size="icon" asChild>
                                                <Link href={`/admin/coaches/${coach.id}`}>
                                                    <ChevronRight className="h-4 w-4" />
                                                </Link>
                                            </Button>
                                            <AdminChangeCoachEmailDialog
                                                coachId={coach.id}
                                                coachName={coach.full_name || '名称未設定'}
                                                currentEmail={coach.email || ''}
                                                triggerVariant="ghost"
                                                triggerSize="icon"
                                                showLabel={false}
                                            />
                                            <AdminResetPasswordDialog coachId={coach.id} coachName={coach.full_name || '名称未設定'} />
                                            <CoachDeleteButton coachId={coach.id} coachName={coach.full_name || '名称未設定'} />
                                        </div>
                                    </TableCell>
                                </TableRow>
                            )
                        })}
                        {sortedCoaches.length === 0 && (
                            <TableRow>
                                <TableCell colSpan={6} className="text-center py-8 text-gray-500">
                                    {coaches.length === 0 ? 'コーチ登録がありません' : '該当するコーチはいません'}
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>
        </div>
    )
}
