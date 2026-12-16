'use client'

import { useState, useEffect, useMemo } from 'react'
import { useSearchParams, useRouter, usePathname } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { MoreHorizontal, Filter, Search, Check, X, RotateCcw, ChevronLeft, ChevronRight } from 'lucide-react'
import { Input } from '@/components/ui/input'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    DropdownMenuSeparator,
    DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { cn, calculateSchoolGrade } from '@/lib/utils'
import { StudentDetailModal } from '@/components/students/StudentDetailModal'

// SchoolHubデザインシステムに基づくパステル調アバタートークン
const AVATAR_PASTEL_COLORS = [
    'bg-sky-100 text-sky-700 border-sky-200/80',
    'bg-emerald-100 text-emerald-700 border-emerald-200/80',
    'bg-amber-100 text-amber-700 border-amber-200/80',
    'bg-indigo-100 text-indigo-700 border-indigo-200/80',
    'bg-rose-100 text-rose-700 border-rose-200/80',
    'bg-teal-100 text-teal-700 border-teal-200/80',
]

function getAvatarColorClass(name: string = ''): string {
    let hash = 0
    for (let i = 0; i < name.length; i++) {
        hash = name.charCodeAt(i) + ((hash << 5) - hash)
    }
    const index = Math.abs(hash) % AVATAR_PASTEL_COLORS.length
    return AVATAR_PASTEL_COLORS[index]
}

function getInitialLetter(name: string = ''): string {
    const trimmed = name.trim()
    return trimmed ? trimmed.charAt(0) : '生'
}

function getSchoolHubStatusColor(statusId: string | null, fallbackColor?: string | null): string {
    switch (statusId) {
        case 'active':
            return 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
        case 'trial_pending':
        case 'trial_billed':
        case 'trial_confirmed':
        case 'trial_done':
            return 'bg-amber-50 text-amber-700 border border-amber-200/80'
        case 'resting':
            return 'bg-indigo-50 text-indigo-700 border border-indigo-200/80'
        case 'withdrawn':
            return 'bg-slate-100 text-slate-600 border border-slate-200'
        case 'inquiry':
            return 'bg-sky-50 text-sky-700 border border-sky-200/80'
        default:
            return fallbackColor || 'bg-slate-50 text-slate-600 border border-slate-200'
    }
}

export interface StudentListItem {
    id: string
    full_name: string
    full_name_kana: string | null
    student_number: string | null
    status: string | null
    birth_date: string | null
    gender: string | null
    updated_at?: string | null
    created_at: string
    current_tickets: number | null
    notes: string | null
    second_student_name: string | null
    second_student_name_kana: string | null
    second_student_gender: string | null
    second_student_birth_date: string | null
    membership_types?:
        | { name: string; is_package?: boolean | null; ticket_count?: number | null }
        | { name: string; is_package?: boolean | null; ticket_count?: number | null }[]
        | null
}

export interface StudentStatusItem {
    id: string
    name: string
    color_class: string | null
}

interface StudentListClientProps {
    initialStudents: StudentListItem[]
    statuses: StudentStatusItem[]
}

type ViewportMode = 'unknown' | 'desktop' | 'mobile'

const PAGE_SIZE = 50

function getMembershipName(membershipTypes: StudentListItem['membership_types']): string {
    if (!membershipTypes) return '-'
    if (Array.isArray(membershipTypes)) {
        return membershipTypes[0]?.name || '-'
    }
    return membershipTypes.name || '-'
}

export function StudentListClient({
    initialStudents,
    statuses,
}: StudentListClientProps) {
    const searchParams = useSearchParams()
    const router = useRouter()
    const pathname = usePathname()
    const studentIdParam = searchParams.get('studentId')

    const [selectedStudent, setSelectedStudent] = useState<StudentListItem | null>(null)
    const [isModalOpen, setIsModalOpen] = useState(false)
    const [prevStudentIdParam, setPrevStudentIdParam] = useState<string | null>(studentIdParam)
    const [isDismissedFromParam, setIsDismissedFromParam] = useState(false)

    // URLクエリ（?studentId=...）が変化またはクリアされたときに閉じ状態をリセットし、同一生徒の2回目オープンを可能にする
    if (studentIdParam !== prevStudentIdParam) {
        setPrevStudentIdParam(studentIdParam)
        setIsDismissedFromParam(false)
    }

    // URLクエリ（?studentId=...）指定時はレンダー時の派生状態として該当生徒のモーダルを開く
    const queryTargetStudent = useMemo(() => {
        if (!studentIdParam || isDismissedFromParam) return null
        return initialStudents.find((s) => s.id === studentIdParam) || null
    }, [studentIdParam, isDismissedFromParam, initialStudents])

    const effectiveModalOpen = isModalOpen || Boolean(queryTargetStudent)
    const effectiveSelectedStudent = isModalOpen ? selectedStudent : queryTargetStudent

    const handleModalOpenChange = (open: boolean) => {
        setIsModalOpen(open)
        if (!open) {
            setSelectedStudent(null)
            if (studentIdParam) {
                setIsDismissedFromParam(true)
                const nextParams = new URLSearchParams(searchParams.toString())
                nextParams.delete('studentId')
                const nextQuery = nextParams.toString()
                router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false })
            }
        }
    }

    // 検索・絞り込み・ページネーション用ステート
    const [searchQuery, setSearchQuery] = useState('')
    const [selectedStatus, setSelectedStatus] = useState('all')
    const [currentPage, setCurrentPage] = useState(1)
    // PCテーブルとモバイルカードの同時マウントを抑制
    const [viewport, setViewport] = useState<ViewportMode>('unknown')

    useEffect(() => {
        const mediaQuery = window.matchMedia('(min-width: 768px)')
        const updateViewport = () => {
            setViewport(mediaQuery.matches ? 'desktop' : 'mobile')
        }
        updateViewport()
        mediaQuery.addEventListener('change', updateViewport)
        return () => mediaQuery.removeEventListener('change', updateViewport)
    }, [])

    const { statusLabels, statusColors } = useMemo(() => {
        const labels: Record<string, string> = {}
        const colors: Record<string, string> = {}
        for (const s of statuses) {
            labels[s.id] = s.name
            if (s.color_class) {
                colors[s.id] = s.color_class
            }
        }
        return { statusLabels: labels, statusColors: colors }
    }, [statuses])

    // ステータス別の生徒件数を1パスで集計
    const statusCounts = useMemo(() => {
        const counts: Record<string, number> = {}
        for (const student of initialStudents) {
            if (student.status) {
                counts[student.status] = (counts[student.status] || 0) + 1
            }
        }
        return counts
    }, [initialStudents])

    const handleRowClick = (student: StudentListItem) => {
        setSelectedStudent(student)
        setIsModalOpen(true)
    }

    const handleSearchChange = (value: string) => {
        setSearchQuery(value)
        setCurrentPage(1)
    }

    const handleStatusChange = (status: string) => {
        setSelectedStatus(status)
        setCurrentPage(1)
    }

    // 検索語・ステータス絞り込みを初期状態にリセット
    const hasActiveFilter = searchQuery.trim() !== '' || selectedStatus !== 'all'
    const handleResetFilters = () => {
        setSearchQuery('')
        setSelectedStatus('all')
        setCurrentPage(1)
    }

    // クライアントサイドでのリアルタイム検索・絞り込みフィルタ
    const filteredStudents = useMemo(() => {
        const normalizedQuery = searchQuery.toLowerCase()
        return initialStudents.filter((student) => {
            const matchesSearch =
                !normalizedQuery ||
                student.full_name?.toLowerCase().includes(normalizedQuery) ||
                student.full_name_kana?.toLowerCase().includes(normalizedQuery)

            const matchesStatus =
                selectedStatus === 'all' || student.status === selectedStatus

            return matchesSearch && matchesStatus
        })
    }, [initialStudents, searchQuery, selectedStatus])

    const totalCount = filteredStudents.length
    const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
    const safePage = Math.min(currentPage, totalPages)

    const displayedStudents = useMemo(() => {
        const startIndex = (safePage - 1) * PAGE_SIZE
        return filteredStudents.slice(startIndex, startIndex + PAGE_SIZE)
    }, [filteredStudents, safePage])

    const rangeStart = totalCount === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1
    const rangeEnd = Math.min(safePage * PAGE_SIZE, totalCount)

    return (
        <div className="space-y-3 animate-fade-in-up">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                    <h1 className="text-lg md:text-xl font-bold text-slate-900 tracking-wide truncate">
                        生徒一覧
                    </h1>
                    <p className="text-slate-400 text-xs mt-0.5 truncate">
                        生徒情報の確認・編集
                    </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                variant="outline"
                                size="sm"
                                className={cn(
                                    "h-8 bg-white border-slate-200 text-slate-600 hover:bg-slate-50 shadow-xs text-xs px-2.5 cursor-pointer whitespace-nowrap max-w-full",
                                    selectedStatus !== 'all' && "bg-sky-50 border-sky-300 text-sky-700 hover:bg-sky-100/70"
                                )}
                            >
                                <Filter className="w-3.5 h-3.5 mr-1 shrink-0" />
                                <span className="truncate">
                                    {selectedStatus === 'all' ? '絞り込み' : `絞り込み: ${statusLabels[selectedStatus] || selectedStatus}`}
                                </span>
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48 bg-white border border-slate-200 shadow-lg rounded-lg p-1">
                            <DropdownMenuLabel className="text-[10px] font-bold text-slate-400 px-2.5 py-1">ステータスで絞り込み</DropdownMenuLabel>
                            <DropdownMenuSeparator className="bg-slate-100 my-1" />
                            <DropdownMenuItem
                                onClick={() => handleStatusChange('all')}
                                className="flex items-center justify-between px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50 rounded cursor-pointer"
                            >
                                <span>すべて</span>
                                {selectedStatus === 'all' && <Check className="w-3.5 h-3.5 text-sky-600 shrink-0" />}
                            </DropdownMenuItem>
                            {statuses.map((s) => (
                                <DropdownMenuItem
                                    key={s.id}
                                    onClick={() => handleStatusChange(s.id)}
                                    className="flex items-center justify-between px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50 rounded cursor-pointer"
                                >
                                    <span className="truncate">{s.name}</span>
                                    {selectedStatus === s.id && <Check className="w-3.5 h-3.5 text-sky-600 shrink-0" />}
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>

            {/* ステータスフィルタボタン群（スマホ幅では横1行スクロール） */}
            {statuses.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                    <Button
                        type="button"
                        size="sm"
                        variant={selectedStatus === 'all' ? 'default' : 'outline'}
                        onClick={() => handleStatusChange('all')}
                        className={cn(
                            'h-7 px-2.5 text-xs rounded-full transition-all whitespace-nowrap shrink-0',
                            selectedStatus === 'all'
                                ? 'bg-slate-900 text-white hover:bg-slate-800 shadow-xs'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                        )}
                    >
                        <span>すべて</span>
                        <span
                            className={cn(
                                'ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums',
                                selectedStatus === 'all' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                            )}
                        >
                            {initialStudents.length}
                        </span>
                    </Button>
                    {statuses.map((s) => {
                        const count = statusCounts[s.id] || 0
                        const isSelected = selectedStatus === s.id
                        return (
                            <Button
                                key={s.id}
                                type="button"
                                size="sm"
                                variant={isSelected ? 'default' : 'outline'}
                                onClick={() => handleStatusChange(s.id)}
                                className={cn(
                                    'h-7 px-2.5 text-xs rounded-full transition-all whitespace-nowrap shrink-0',
                                    isSelected
                                        ? 'bg-slate-900 text-white hover:bg-slate-800 shadow-xs'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                                )}
                            >
                                <span>{s.name}</span>
                                <span
                                    className={cn(
                                        'ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums',
                                        isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                                    )}
                                >
                                    {count}
                                </span>
                            </Button>
                        )
                    })}
                </div>
            )}

            {/* Table Container */}
            <div className="bg-white border border-slate-200/80 rounded-xl shadow-sm overflow-hidden">
                <div className="p-2 px-3 border-b border-slate-100 flex items-center gap-2 bg-slate-50/50">
                    <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <Input
                        placeholder="名前・カナで検索..."
                        value={searchQuery}
                        onChange={(e) => handleSearchChange(e.target.value)}
                        className="bg-transparent border-none text-slate-900 placeholder:text-slate-400 focus-visible:ring-0 focus-visible:ring-offset-0 h-7 p-0 text-xs flex-1 min-w-0"
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => handleSearchChange('')}
                            aria-label="検索条件をクリア"
                            className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 transition-colors shrink-0"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    )}
                </div>

                <div className="overflow-x-auto">
                    {/* PC Table Layout (SSR時およびmd以上でマウント) */}
                    {viewport !== 'mobile' && (
                        <table className="w-full text-left text-xs md:text-sm text-slate-600 hidden md:table">
                            <thead className="bg-slate-50 text-[11px] uppercase font-bold text-slate-400 border-b border-slate-100">
                                <tr>
                                    <th className="px-4 py-2 font-semibold">生徒名</th>
                                    <th className="px-4 py-2 font-semibold">ステータス</th>
                                    <th className="px-4 py-2 font-semibold">会員種別</th>
                                    <th className="px-4 py-2 font-semibold">学年 / 性別</th>
                                    <th className="px-4 py-2 font-semibold">最終更新</th>
                                    <th className="px-4 py-2 font-semibold text-right">操作</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {displayedStudents.length > 0 ? (
                                    displayedStudents.map((student) => {
                                        const statusKey = student.status || ''
                                        return (
                                            <tr
                                                key={student.id}
                                                className="group hover:bg-slate-50/70 transition-colors cursor-pointer"
                                                onClick={() => handleRowClick(student)}
                                            >
                                                <td className="px-4 py-2">
                                                    <div className="flex items-center gap-2.5">
                                                        <Avatar className={cn("h-8 w-8 shrink-0 border shadow-2xs font-bold text-xs flex items-center justify-center rounded-full", getAvatarColorClass(student.full_name))}>
                                                            <AvatarFallback className="bg-transparent text-inherit font-bold text-xs">
                                                                {getInitialLetter(student.full_name)}
                                                            </AvatarFallback>
                                                        </Avatar>
                                                        <div>
                                                            <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                                                                <span>{student.full_name}</span>
                                                                {student.student_number && (
                                                                    <span className="text-[10px] font-mono font-bold text-sky-700 bg-sky-50 px-1.5 py-0.2 rounded border border-sky-200/80">
                                                                        #{student.student_number}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="text-[10px] text-slate-400">
                                                                {student.full_name_kana || '***'}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-2">
                                                    <Badge variant="secondary" className={cn("text-[10px] px-2 py-0.5 leading-none h-5 font-medium rounded-md shadow-2xs", getSchoolHubStatusColor(student.status, statusColors[statusKey]))}>
                                                        {statusLabels[statusKey] || student.status || '不明'}
                                                    </Badge>
                                                </td>
                                                <td className="px-4 py-2">
                                                    <Badge variant="outline" className="bg-white text-slate-500 border-slate-200/80 font-normal text-[10px] px-1.5 py-0 leading-none h-4.5">
                                                        {getMembershipName(student.membership_types)}
                                                    </Badge>
                                                </td>
                                                <td className="px-4 py-2">
                                                    <div className="flex items-center gap-1">
                                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] text-slate-500 border border-slate-200/60 leading-none">
                                                            {student.birth_date ? calculateSchoolGrade(new Date(student.birth_date)) : '-'}
                                                        </span>
                                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] text-slate-500 border border-slate-200/60 capitalize leading-none">
                                                            {student.gender || '-'}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-2 text-slate-400 text-xs">
                                                    {student.updated_at ? new Date(student.updated_at).toLocaleDateString('ja-JP') : '-'}
                                                </td>
                                                <td className="px-4 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-6 w-6 text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                                                        onClick={() => handleRowClick(student)}
                                                    >
                                                        <MoreHorizontal className="h-3.5 w-3.5" />
                                                    </Button>
                                                </td>
                                            </tr>
                                        )
                                    })
                                ) : (
                                    <tr>
                                        <td colSpan={6} className="px-4 py-8 text-center">
                                            <div className="flex flex-col items-center justify-center gap-2.5">
                                                <p className="text-slate-500 text-xs font-medium">
                                                    該当する生徒が見つかりませんでした。
                                                </p>
                                                {hasActiveFilter && initialStudents.length > 0 && (
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={handleResetFilters}
                                                        className="h-8 px-3 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap"
                                                    >
                                                        <RotateCcw className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                                                        検索条件をリセット
                                                    </Button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    )}

                    {/* モバイル向け初期プレースホルダー (SSR〜ハイドレーション直前の1フレームのみ) */}
                    {viewport === 'unknown' && (
                        <div className="md:hidden divide-y divide-slate-100" aria-hidden="true">
                            {[0, 1, 2].map((i) => (
                                <div key={i} className="p-2.5 space-y-2 animate-pulse">
                                    <div className="flex items-center gap-2.5">
                                        <div className="h-7 w-7 rounded-full bg-slate-100 shrink-0" />
                                        <div className="space-y-1 flex-1">
                                            <div className="h-3.5 w-28 bg-slate-100 rounded" />
                                            <div className="h-2.5 w-20 bg-slate-100 rounded" />
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Mobile Card Layout (md未満でのみマウント) */}
                    {viewport === 'mobile' && (
                        <div className="md:hidden divide-y divide-slate-100">
                            {displayedStudents.length > 0 ? (
                                displayedStudents.map((student) => {
                                    const statusKey = student.status || ''
                                    return (
                                        <div
                                            key={student.id}
                                            className="p-2 py-2 px-2.5 active:bg-slate-50 transition-colors"
                                            onClick={() => handleRowClick(student)}
                                        >
                                            <div className="flex items-center justify-between mb-1.5 gap-2">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <Avatar className={cn("h-7 w-7 shrink-0 border shadow-2xs font-bold text-[10px] flex items-center justify-center rounded-full", getAvatarColorClass(student.full_name))}>
                                                        <AvatarFallback className="bg-transparent text-inherit font-bold text-[10px]">
                                                            {getInitialLetter(student.full_name)}
                                                        </AvatarFallback>
                                                    </Avatar>
                                                    <div className="min-w-0">
                                                        <div className="text-xs font-bold text-slate-800 leading-tight flex items-center gap-1">
                                                            <span className="truncate">{student.full_name}</span>
                                                            {student.student_number && (
                                                                <span className="text-[9px] font-mono font-bold text-sky-700 bg-sky-50 px-1 py-0.2 rounded border border-sky-200/80 shrink-0">
                                                                    #{student.student_number}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="text-[9px] text-slate-400 leading-none mt-0.5 truncate">
                                                            {student.full_name_kana || '***'}
                                                        </div>
                                                    </div>
                                                </div>
                                                <Badge variant="secondary" className={cn("text-[9px] px-1.5 py-0.5 h-4.5 leading-none font-medium rounded shadow-2xs shrink-0", getSchoolHubStatusColor(student.status, statusColors[statusKey]))}>
                                                    {statusLabels[statusKey] || student.status || '不明'}
                                                </Badge>
                                            </div>

                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-1 min-w-0 flex-wrap">
                                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[9px] text-slate-500 border border-slate-200/50 leading-none">
                                                        {student.birth_date ? calculateSchoolGrade(new Date(student.birth_date)) : '-'}
                                                    </span>
                                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[9px] text-slate-500 border border-slate-200/50 capitalize leading-none">
                                                        {student.gender || '-'}
                                                    </span>
                                                    <span className="px-1.5 py-0.5 rounded bg-white text-[9px] text-slate-400 border border-slate-200/40 leading-none truncate max-w-[100px]">
                                                        {getMembershipName(student.membership_types)}
                                                    </span>
                                                </div>
                                                <div className="text-[10px] text-slate-400 flex items-center gap-0.5 leading-none shrink-0">
                                                    更新: {student.updated_at ? new Date(student.updated_at).toLocaleDateString('ja-JP') : '-'}
                                                    <MoreHorizontal className="h-3 w-3" />
                                                </div>
                                            </div>
                                        </div>
                                    )
                                })
                            ) : (
                                <div className="p-8 text-center flex flex-col items-center justify-center gap-3">
                                    <p className="text-slate-500 text-xs font-medium">
                                        該当する生徒が見つかりませんでした。
                                    </p>
                                    {hasActiveFilter && initialStudents.length > 0 && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={handleResetFilters}
                                            className="h-8 px-3.5 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap"
                                        >
                                            <RotateCcw className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                                            検索条件をリセット
                                        </Button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* ページネーションバー */}
                <div className="p-3 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <span className="text-xs text-slate-500 tabular-nums">
                        {totalCount === 0 ? (
                            <>
                                全 <span className="font-semibold text-slate-800">0</span> 件
                            </>
                        ) : (
                            <>
                                全 <span className="font-semibold text-slate-800">{totalCount}</span> 件中{' '}
                                <span className="font-semibold text-slate-800">{rangeStart}〜{rangeEnd}</span> 件を表示
                            </>
                        )}
                    </span>
                    <div className="flex items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 sm:h-8 bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs px-3 whitespace-nowrap shrink-0 flex-1 sm:flex-initial"
                            disabled={safePage <= 1}
                            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        >
                            <ChevronLeft className="h-3.5 w-3.5 mr-1 shrink-0" />
                            前へ
                        </Button>
                        <span className="text-xs font-semibold text-slate-600 px-2.5 whitespace-nowrap tabular-nums">
                            {safePage} / {totalPages}
                        </span>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 sm:h-8 bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 text-xs px-3 whitespace-nowrap shrink-0 flex-1 sm:flex-initial"
                            disabled={safePage >= totalPages}
                            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        >
                            次へ
                            <ChevronRight className="h-3.5 w-3.5 ml-1 shrink-0" />
                        </Button>
                    </div>
                </div>
            </div>

            <StudentDetailModal
                student={effectiveSelectedStudent}
                isOpen={effectiveModalOpen}
                onOpenChange={handleModalOpenChange}
            />
        </div>
    )
}
