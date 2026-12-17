'use client'

import { useState, useEffect, useMemo } from 'react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Plus, Search, ChevronLeft, ChevronRight, ArrowUpDown, X, RotateCcw } from 'lucide-react'
import Link from 'next/link'
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { StudentStatusSelect } from '@/components/customers/StudentStatusSelect'
import { StudentMultiCoachSelect } from '@/components/customers/StudentMultiCoachSelect'
import { ReceptionEmailButton } from '@/components/customers/ReceptionEmailButton'
import { calculateAge, cn } from '@/lib/utils'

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

export interface CustomerListStudent {
    id: string
    full_name: string
    full_name_kana: string | null
    gender: string | null
    created_at: string
    student_number: string | null
    status: string | null
    membership_type_id: string | null
    membership_started_at?: string | null
    withdrawn_at?: string | null
    membership_types?: { name: string } | { name: string }[] | null
    coach_id: string | null
    profiles?: { full_name: string } | { full_name: string }[] | null
    student_coaches?: {
        coach_id: string
        role: string
        option_reward_fee?: number | null
        option_reward_note?: string | null
    }[]
    contact_email?: string | null
    birth_date?: string | null
    is_two_person_lesson?: boolean | null
}

export interface CustomerStatusMaster {
    id: string
    name: string
    color_class: string | null
}

export interface CustomerCoachOption {
    id: string
    full_name: string
    avatar_url?: string | null
}

interface CustomerListClientProps {
    initialStudents: CustomerListStudent[]
    statuses: CustomerStatusMaster[]
    coaches: CustomerCoachOption[]
    isAdmin: boolean
}

type SortConfig = {
    key: keyof CustomerListStudent | 'age' | 'membership_name' | 'coach_name'
    direction: 'asc' | 'desc'
}

type ViewportMode = 'unknown' | 'desktop' | 'mobile'

const DEFAULT_PAGE_SIZE = 50

function getMembershipName(membershipTypes: CustomerListStudent['membership_types']): string {
    if (!membershipTypes) return ''
    return Array.isArray(membershipTypes) ? membershipTypes[0]?.name || '' : membershipTypes.name || ''
}

function getPrimaryCoachName(profiles: CustomerListStudent['profiles']): string {
    if (!profiles) return ''
    return Array.isArray(profiles) ? profiles[0]?.full_name || '' : profiles.full_name || ''
}

/**
 * 入会日時文字列をJST基準の「YYYY年M月」表記へ整形する
 */
function formatYearMonthJst(value?: string | null): string | null {
    if (!value) return null
    const parsed = new Date(value)
    if (Number.isNaN(parsed.getTime())) return null
    const parts = new Intl.DateTimeFormat('ja-JP', {
        timeZone: 'Asia/Tokyo',
        year: 'numeric',
        month: 'numeric',
    }).formatToParts(parsed)
    const year = parts.find((p) => p.type === 'year')?.value
    const month = parts.find((p) => p.type === 'month')?.value
    return year && month ? `${year}年${month}月` : null
}

export function CustomerListClient({
    initialStudents,
    statuses,
    coaches,
    isAdmin,
}: CustomerListClientProps) {
    const [search, setSearch] = useState('')
    // デフォルトは「会員（入会済み: active）」でフィルタリング
    const [statusFilter, setStatusFilter] = useState<string>('active')
    const [sortConfig, setSortConfig] = useState<SortConfig>({ key: 'created_at', direction: 'desc' })
    const [currentPage, setCurrentPage] = useState(1)
    const [showAll, setShowAll] = useState(false)
    // SSRとハイドレーション整合を保ちつつ、PCテーブルとモバイルカードの同時マウントを防止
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

    // ステータス別件数を1パスで集計
    const statusCounts = useMemo(() => {
        const counts: Record<string, number> = {}
        for (const student of initialStudents) {
            if (student.status) {
                counts[student.status] = (counts[student.status] || 0) + 1
            }
        }
        return counts
    }, [initialStudents])

    const visibleStatuses = useMemo(
        () => statuses.filter((s) => s.id !== 'withdrawn'),
        [statuses]
    )

    const handleSort = (key: SortConfig['key']) => {
        setSortConfig((current) => ({
            key,
            direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
        }))
        setCurrentPage(1)
    }

    const handleSearchChange = (value: string) => {
        setSearch(value)
        setCurrentPage(1)
    }

    const handleStatusFilterChange = (nextStatus: string) => {
        setStatusFilter(nextStatus)
        setCurrentPage(1)
    }

    // 検索語・ステータス絞り込みをすべて解除する
    const hasActiveFilter = search.trim() !== '' || statusFilter !== 'all'
    const handleResetFilters = () => {
        setSearch('')
        setStatusFilter('all')
        setCurrentPage(1)
    }

    const filteredStudents = useMemo(() => {
        return initialStudents
            .filter((s) => {
                const matchesSearch =
                    s.full_name.includes(search) ||
                    (!!s.full_name_kana && s.full_name_kana.includes(search))

                if (statusFilter === 'all') return matchesSearch
                return matchesSearch && s.status === statusFilter
            })
            .sort((a, b) => {
                const { key, direction } = sortConfig
                let aValue: string | number
                let bValue: string | number

                // カスタムソートロジック
                if (key === 'membership_name') {
                    aValue = getMembershipName(a.membership_types)
                    bValue = getMembershipName(b.membership_types)
                } else if (key === 'coach_name') {
                    aValue = getPrimaryCoachName(a.profiles)
                    bValue = getPrimaryCoachName(b.profiles)
                } else if (key === 'age') {
                    aValue = a.birth_date ? calculateAge(new Date(a.birth_date)) : -1
                    bValue = b.birth_date ? calculateAge(new Date(b.birth_date)) : -1
                } else {
                    const rawA = a[key as keyof CustomerListStudent]
                    const rawB = b[key as keyof CustomerListStudent]
                    aValue = typeof rawA === 'string' || typeof rawA === 'number' ? rawA : ''
                    bValue = typeof rawB === 'string' || typeof rawB === 'number' ? rawB : ''
                }

                if (aValue < bValue) return direction === 'asc' ? -1 : 1
                if (aValue > bValue) return direction === 'asc' ? 1 : -1
                return 0
            })
    }, [initialStudents, search, statusFilter, sortConfig])

    const totalCount = filteredStudents.length
    const totalPages = Math.max(1, Math.ceil(totalCount / DEFAULT_PAGE_SIZE))
    const safePage = Math.min(currentPage, totalPages)

    const displayedStudents = useMemo(() => {
        if (showAll) return filteredStudents
        const startIndex = (safePage - 1) * DEFAULT_PAGE_SIZE
        return filteredStudents.slice(startIndex, startIndex + DEFAULT_PAGE_SIZE)
    }, [filteredStudents, safePage, showAll])

    const rangeStart = totalCount === 0 ? 0 : showAll ? 1 : (safePage - 1) * DEFAULT_PAGE_SIZE + 1
    const rangeEnd = showAll ? totalCount : Math.min(safePage * DEFAULT_PAGE_SIZE, totalCount)

    return (
        <div className="space-y-5 sm:space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                    <Button variant="ghost" size="icon" asChild className="shrink-0">
                        <Link href="/admin" aria-label="管理画面へ戻る">
                            <ChevronLeft className="h-4 w-4 shrink-0" />
                        </Link>
                    </Button>
                    <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight truncate">顧客管理</h1>
                        <p className="text-slate-500 text-xs sm:text-sm truncate">生徒情報の検索・管理</p>
                    </div>
                </div>
                {isAdmin && (
                    <div className="sm:ml-auto grid grid-cols-2 sm:flex sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0">
                        <Button variant="outline" asChild className="px-3 sm:px-4 text-xs sm:text-sm whitespace-nowrap">
                            <Link href="/customers/withdrawn">
                                退会者リスト
                            </Link>
                        </Button>
                        <Button asChild className="px-3 sm:px-4 text-xs sm:text-sm whitespace-nowrap">
                            <Link href="/customers/new">
                                <Plus className="mr-1.5 h-4 w-4 shrink-0" /> 新規生徒登録
                            </Link>
                        </Button>
                    </div>
                )}
            </div>

            <div className="flex flex-col gap-3 py-2 sm:py-3">
                <div className="flex items-center gap-3">
                    <div className="relative w-full max-w-sm">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                        <Input
                            placeholder="名前・カナで検索..."
                            className="pl-8 pr-8 bg-white"
                            value={search}
                            onChange={(e) => handleSearchChange(e.target.value)}
                        />
                        {search && (
                            <button
                                type="button"
                                onClick={() => handleSearchChange('')}
                                aria-label="検索条件をクリア"
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                            >
                                <X className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>
                </div>
                {/* ステータスごとのフィルタリングボタン（スマホ幅では横1行スクロール） */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
                    {visibleStatuses.map((s) => {
                        const count = statusCounts[s.id] || 0
                        const isSelected = statusFilter === s.id
                        const displayLabel = s.id === 'active' ? '会員（入会済み）' : s.name
                        return (
                            <Button
                                key={s.id}
                                type="button"
                                size="sm"
                                variant={isSelected ? 'default' : 'outline'}
                                onClick={() => handleStatusFilterChange(s.id)}
                                className={cn(
                                    'h-8 px-3 text-xs rounded-full transition-all whitespace-nowrap shrink-0',
                                    isSelected
                                        ? 'bg-slate-900 text-white hover:bg-slate-800 shadow-xs'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                                )}
                            >
                                <span>{displayLabel}</span>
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
                    <Button
                        type="button"
                        size="sm"
                        variant={statusFilter === 'all' ? 'default' : 'outline'}
                        onClick={() => handleStatusFilterChange('all')}
                        className={cn(
                            'h-8 px-3 text-xs rounded-full transition-all whitespace-nowrap shrink-0',
                            statusFilter === 'all'
                                ? 'bg-slate-900 text-white hover:bg-slate-800 shadow-xs'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                        )}
                    >
                        <span>全て表示</span>
                        <span
                            className={cn(
                                'ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums',
                                statusFilter === 'all' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                            )}
                        >
                            {initialStudents.length}
                        </span>
                    </Button>
                </div>
            </div>

            {/* PC向けテーブルビュー (SSR時およびmd以上でマウント) */}
            {viewport !== 'mobile' && (
                <div className="hidden md:block border border-slate-200/80 rounded-2xl bg-white shadow-xs overflow-x-auto">
                    <Table>
                        <TableHeader className="bg-slate-50/75 border-b border-slate-200/70">
                            <TableRow className="hover:bg-transparent">
                                <TableHead className="cursor-pointer hover:text-slate-900 transition-colors py-3.5 pl-6 font-bold text-xs text-slate-500 uppercase tracking-wider" onClick={() => handleSort('full_name')}>
                                    <div className="flex items-center gap-1.5">
                                        氏名・生徒情報 <ArrowUpDown className="h-3 w-3 text-slate-400" />
                                    </div>
                                </TableHead>
                                <TableHead className="cursor-pointer hover:text-slate-900 transition-colors py-3.5 font-bold text-xs text-slate-500 uppercase tracking-wider" onClick={() => handleSort('status')}>
                                    <div className="flex items-center gap-1.5">
                                        ステータス <ArrowUpDown className="h-3 w-3 text-slate-400" />
                                    </div>
                                </TableHead>
                                <TableHead className="cursor-pointer hover:text-slate-900 transition-colors py-3.5 font-bold text-xs text-slate-500 uppercase tracking-wider" onClick={() => handleSort('membership_name')}>
                                    <div className="flex items-center gap-1.5">
                                        会員区分・プラン <ArrowUpDown className="h-3 w-3 text-slate-400" />
                                    </div>
                                </TableHead>
                                <TableHead className="cursor-pointer hover:text-slate-900 transition-colors py-3.5 font-bold text-xs text-slate-500 uppercase tracking-wider" onClick={() => handleSort('coach_name')}>
                                    <div className="flex items-center gap-1.5">
                                        担当コーチ <ArrowUpDown className="h-3 w-3 text-slate-400" />
                                    </div>
                                </TableHead>
                                <TableHead className="cursor-pointer hover:text-slate-900 transition-colors py-3.5 font-bold text-xs text-slate-500 uppercase tracking-wider" onClick={() => handleSort('age')}>
                                    <div className="flex items-center gap-1.5">
                                        年齢 / 性別 <ArrowUpDown className="h-3 w-3 text-slate-400" />
                                    </div>
                                </TableHead>
                                <TableHead className="py-3.5 pr-6 text-right font-bold text-xs text-slate-500 uppercase tracking-wider">アクション</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody className="divide-y divide-slate-100">
                            {displayedStudents.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={6} className="py-10 text-center">
                                        <div className="flex flex-col items-center justify-center gap-2.5 text-slate-400">
                                            <p className="text-xs font-medium text-slate-500">
                                                該当する生徒が見つかりません
                                            </p>
                                            {hasActiveFilter && initialStudents.length > 0 && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={handleResetFilters}
                                                    className="h-8 px-3 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap"
                                                >
                                                    <RotateCcw className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                                    検索条件をリセット
                                                </Button>
                                            )}
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ) : (
                                displayedStudents.map((student) => (
                                    <TableRow key={student.id} className="hover:bg-slate-50/60 transition-colors">
                                        <TableCell className="font-medium py-3.5 pl-6">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <Avatar className={cn("h-9 w-9 shrink-0 border shadow-2xs font-bold text-xs flex items-center justify-center rounded-full", getAvatarColorClass(student.full_name))}>
                                                    <AvatarFallback className="bg-transparent text-inherit font-bold text-sm">
                                                        {getInitialLetter(student.full_name)}
                                                    </AvatarFallback>
                                                </Avatar>
                                                <div className="flex flex-col min-w-0">
                                                    <div className="flex items-center gap-1.5 mb-0.5">
                                                        <Link href={`/customers/${student.id}`} className="font-bold text-slate-900 text-sm hover:text-sky-600 transition-colors truncate">
                                                            {student.full_name}
                                                        </Link>
                                                        {student.student_number ? (
                                                            <Badge variant="outline" className="text-[11px] font-mono font-bold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-md border border-sky-200/80 inline-flex items-center shadow-2xs">
                                                                #{student.student_number}
                                                            </Badge>
                                                        ) : (
                                                            <span className="text-[10px] text-slate-400 font-normal bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200/60">
                                                                未設定
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-[11px] text-slate-400 truncate break-words">
                                                        {student.full_name_kana || 'カナ未登録'}
                                                    </div>
                                                </div>
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-3.5">
                                            <div onClick={(e) => e.stopPropagation()}>
                                                <StudentStatusSelect
                                                    key={`status-${student.id}`}
                                                    studentId={student.id}
                                                    initialStatus={student.status}
                                                    statuses={statuses}
                                                />
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-3.5">
                                            <div className="flex flex-col gap-1">
                                                <div className="inline-flex items-center gap-1.5">
                                                    <Badge variant="outline" className="bg-slate-50 text-slate-700 border border-slate-200/80 font-medium text-xs px-2.5 py-1 rounded-lg shadow-2xs truncate max-w-[200px]">
                                                        {getMembershipName(student.membership_types) || 'コース未定'}
                                                    </Badge>
                                                    {student.is_two_person_lesson && (
                                                        <span className="bg-violet-50 text-violet-700 border border-violet-200/80 text-[10px] font-bold px-1.5 py-0.5 rounded shadow-2xs">
                                                            ペア
                                                        </span>
                                                    )}
                                                </div>
                                                {formatYearMonthJst(student.membership_started_at) && (
                                                    <span className="text-[11px] text-slate-400 tabular-nums pl-0.5">
                                                        入会: {formatYearMonthJst(student.membership_started_at)}
                                                    </span>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-3.5">
                                            <div onClick={(e) => e.stopPropagation()}>
                                                <StudentMultiCoachSelect
                                                    key={`coach-${student.id}`}
                                                    studentId={student.id}
                                                    initialAssignedCoaches={student.student_coaches || []}
                                                    initialMainCoachId={student.coach_id}
                                                    coaches={coaches}
                                                />
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-3.5 text-xs text-slate-600">
                                            <div className="flex items-center gap-2">
                                                {student.birth_date ? (
                                                    <span className="font-semibold text-slate-700 bg-slate-100/80 px-2 py-0.5 rounded-md text-xs border border-slate-200/60">
                                                        {calculateAge(new Date(student.birth_date))}歳
                                                    </span>
                                                ) : (
                                                    <span className="text-gray-400">-</span>
                                                )}
                                                <span className="text-slate-300">/</span>
                                                <span className="text-slate-600 font-medium">{student.gender || '-'}</span>
                                            </div>
                                        </TableCell>
                                        <TableCell className="py-3.5 pr-6 text-right">
                                            <div className="flex justify-end gap-2 items-center">
                                                <ReceptionEmailButton
                                                    studentId={student.id}
                                                    studentName={student.full_name}
                                                    status={student.status}
                                                    email={student.contact_email}
                                                />
                                                <Button variant="ghost" size="sm" asChild className="hover:bg-sky-50 hover:text-sky-700 font-semibold text-xs rounded-lg transition-colors border border-slate-200/70 shadow-2xs">
                                                    <Link href={`/customers/${student.id}`}>詳細</Link>
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                        </TableBody>
                    </Table>
                </div>
            )}

            {/* モバイル向け初期プレースホルダー (SSR〜ハイドレーション直前の1フレームのみ表示) */}
            {viewport === 'unknown' && (
                <div className="md:hidden space-y-3" aria-hidden="true">
                    {[0, 1, 2].map((i) => (
                        <div key={i} className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-xs space-y-3 animate-pulse">
                            <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-full bg-slate-100 shrink-0" />
                                <div className="space-y-1.5 flex-1">
                                    <div className="h-4 w-32 bg-slate-100 rounded" />
                                    <div className="h-3 w-20 bg-slate-100 rounded" />
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* モバイル向けカードビュー (md未満でのみマウントし、PC時の重複レンダリングを抑制) */}
            {viewport === 'mobile' && (
                <div className="md:hidden space-y-3">
                    {displayedStudents.length === 0 ? (
                        <div className="p-8 text-center bg-white border border-slate-200/80 rounded-2xl shadow-xs flex flex-col items-center justify-center gap-3">
                            <p className="text-xs font-medium text-slate-500">
                                該当する生徒が見つかりません
                            </p>
                            {hasActiveFilter && initialStudents.length > 0 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={handleResetFilters}
                                    className="h-8 px-3.5 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap"
                                >
                                    <RotateCcw className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                                    検索条件をリセット
                                </Button>
                            )}
                        </div>
                    ) : (
                        displayedStudents.map((student) => (
                            <div
                                key={`mobile-${student.id}`}
                                className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-xs space-y-3 min-w-0 overflow-hidden"
                            >
                                {/* 上段: アバター、氏名、カナ、会員番号、ステータス */}
                                <div className="flex items-start justify-between gap-2 min-w-0">
                                    <div className="flex items-center gap-3 min-w-0 flex-1">
                                        <Avatar className={cn("h-10 w-10 shrink-0 border shadow-2xs font-bold text-xs flex items-center justify-center rounded-full", getAvatarColorClass(student.full_name))}>
                                            <AvatarFallback className="bg-transparent text-inherit font-bold text-sm">
                                                {getInitialLetter(student.full_name)}
                                            </AvatarFallback>
                                        </Avatar>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <Link
                                                    href={`/customers/${student.id}`}
                                                    className="font-bold text-slate-900 text-sm hover:text-sky-600 transition-colors truncate break-words"
                                                >
                                                    {student.full_name}
                                                </Link>
                                                {student.student_number ? (
                                                    <Badge variant="outline" className="text-[10px] font-mono font-bold text-sky-700 bg-sky-50 px-1.5 py-0.2 rounded border border-sky-200/80 shadow-2xs">
                                                        #{student.student_number}
                                                    </Badge>
                                                ) : (
                                                    <span className="text-[9px] text-slate-400 bg-slate-50 px-1 py-0.2 rounded border border-slate-200/60">
                                                        未設定
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-[10px] text-slate-400 truncate break-words mt-0.5">
                                                {student.full_name_kana || 'カナ未登録'}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                                        <StudentStatusSelect
                                            key={`mobile-status-${student.id}`}
                                            studentId={student.id}
                                            initialStatus={student.status}
                                            statuses={statuses}
                                            compact
                                        />
                                    </div>
                                </div>

                                {/* 中段: コースバッジ、年齢/性別、コーチ */}
                                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs flex-wrap">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                        <Badge variant="outline" className="bg-slate-50 text-slate-700 border border-slate-200/80 font-medium text-[11px] px-2 py-0.5 rounded-md shadow-2xs truncate max-w-[140px]">
                                            {getMembershipName(student.membership_types) || 'コース未定'}
                                        </Badge>
                                        {student.is_two_person_lesson && (
                                            <span className="bg-violet-50 text-violet-700 border border-violet-200/80 text-[9px] font-bold px-1.5 py-0.2 rounded">
                                                ペア
                                            </span>
                                        )}
                                        {student.birth_date && (
                                            <span className="text-slate-600 font-medium bg-slate-100/80 px-1.5 py-0.5 rounded text-[11px] border border-slate-200/60">
                                                {calculateAge(new Date(student.birth_date))}歳
                                            </span>
                                        )}
                                        {student.gender && (
                                            <span className="text-slate-400 text-[11px] font-normal">
                                                ({student.gender})
                                            </span>
                                        )}
                                    </div>

                                    <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                                        <StudentMultiCoachSelect
                                            key={`mobile-coach-${student.id}`}
                                            studentId={student.id}
                                            initialAssignedCoaches={student.student_coaches || []}
                                            initialMainCoachId={student.coach_id}
                                            coaches={coaches}
                                        />
                                    </div>
                                </div>

                                {/* 下段: アクションボタン */}
                                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                                    <ReceptionEmailButton
                                        studentId={student.id}
                                        studentName={student.full_name}
                                        status={student.status}
                                        email={student.contact_email}
                                    />
                                    <Button variant="ghost" size="sm" asChild className="w-full hover:bg-sky-50 hover:text-sky-700 font-semibold text-xs rounded-xl transition-colors border border-slate-200/80 shadow-2xs h-8">
                                        <Link href={`/customers/${student.id}`}>
                                            カルテ詳細を見る
                                        </Link>
                                    </Button>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            )}

            {/* ページネーション・表示件数切替バー */}
            {totalCount > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-white border border-slate-200/80 rounded-2xl shadow-xs">
                    <div className="text-xs text-slate-500 tabular-nums">
                        全 <span className="font-semibold text-slate-800">{totalCount}</span> 件中{' '}
                        <span className="font-semibold text-slate-800">{rangeStart}〜{rangeEnd}</span> 件を表示
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                        {totalCount > DEFAULT_PAGE_SIZE && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    setShowAll((prev) => !prev)
                                    setCurrentPage(1)
                                }}
                                className="h-9 sm:h-8 text-xs px-3 whitespace-nowrap shrink-0 w-full sm:w-auto tabular-nums"
                            >
                                {showAll ? `${DEFAULT_PAGE_SIZE}件ずつ表示` : `全${totalCount}件を表示`}
                            </Button>
                        )}
                        {!showAll && totalPages > 1 && (
                            <div className="flex items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={safePage <= 1}
                                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                    className="h-9 sm:h-8 px-3 text-xs whitespace-nowrap shrink-0 flex-1 sm:flex-initial"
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
                                    disabled={safePage >= totalPages}
                                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                                    className="h-9 sm:h-8 px-3 text-xs whitespace-nowrap shrink-0 flex-1 sm:flex-initial"
                                >
                                    次へ
                                    <ChevronRight className="h-3.5 w-3.5 ml-1 shrink-0" />
                                </Button>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}
