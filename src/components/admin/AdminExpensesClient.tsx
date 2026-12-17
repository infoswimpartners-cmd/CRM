'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import { format } from 'date-fns'
import {
    Receipt,
    Plus,
    Download,
    Search,
    CheckCircle2,
    XCircle,
    Clock,
    FileImage,
    ExternalLink,
    Loader2,
    ArrowLeft,
    CreditCard,
    Trash2,
    Upload,
    ShieldCheck,
} from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import {
    EXPENSE_CATEGORIES,
    EXPENSE_STATUS_META,
    CoachExpenseRecord,
    ExpenseCategory,
    getExpenseCategoryMeta,
} from '@/lib/expense-constants'
import {
    createAdminExpenseOnBehalf,
    reviewCoachExpense,
    deleteCoachExpense,
    getReceiptSignedUrl,
} from '@/actions/expenses'
import type { AdminExpenseRow, CoachOption } from '@/app/(dashboard)/admin/finance/expenses/page'

interface AdminExpensesClientProps {
    initialExpenses: AdminExpenseRow[]
    coaches: CoachOption[]
    currentMonth: string
}

function escapeCsvCell(val: unknown): string {
    const str = String(val ?? '').replace(/\r?\n/g, ' ')
    const safe = /^[=+\-@]/.test(str) ? `'${str}` : str
    if (safe.includes(',') || safe.includes('"')) {
        return `"${safe.replace(/"/g, '""')}"`
    }
    return safe
}

export function AdminExpensesClient({
    initialExpenses,
    coaches,
    currentMonth,
}: AdminExpensesClientProps) {
    const [expenses, setExpenses] = useState<AdminExpenseRow[]>(initialExpenses)
    const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all')
    const [monthFilter, setMonthFilter] = useState<string>('all')
    const [searchQuery, setSearchQuery] = useState('')

    // 行ごとの承認月調整マップ
    const [monthOverrides, setMonthOverrides] = useState<Record<string, string>>({})
    const [processingId, setProcessingId] = useState<string | null>(null)

    // 差戻しダイアログ
    const [rejectTarget, setRejectTarget] = useState<AdminExpenseRow | null>(null)
    const [rejectReason, setRejectReason] = useState('')
    const [rejectSubmitting, setRejectSubmitting] = useState(false)

    // 領収書プレビュー
    const [viewerOpen, setViewerOpen] = useState(false)
    const [viewerLoading, setViewerLoading] = useState(false)
    const [viewerData, setViewerData] = useState<{
        url: string
        fileName: string
        mimeType: string
    } | null>(null)

    // 管理者代理登録モーダル
    const [proxyOpen, setProxyOpen] = useState(false)
    const [proxySubmitting, setProxySubmitting] = useState(false)
    const todayStr = format(new Date(), 'yyyy-MM-dd')
    const [proxyCoachId, setProxyCoachId] = useState<string>(coaches[0]?.id || '')
    const [proxyCategory, setProxyCategory] = useState<ExpenseCategory>('emergency_taxi')
    const [proxyDate, setProxyDate] = useState(todayStr)
    const [proxyTargetMonth, setProxyTargetMonth] = useState(currentMonth)
    const [proxyAmount, setProxyAmount] = useState('')
    const [proxyVendor, setProxyVendor] = useState('')
    const [proxyDescription, setProxyDescription] = useState('')
    const [proxyInvoiceNumber, setProxyInvoiceNumber] = useState('')
    const [proxyStatus, setProxyStatus] = useState<'approved' | 'pending'>('approved')
    const [proxyFile, setProxyFile] = useState<File | null>(null)
    const [proxyPreviewUrl, setProxyPreviewUrl] = useState<string | null>(null)

    const proxyCatMeta = useMemo(() => getExpenseCategoryMeta(proxyCategory), [proxyCategory])

    // 存在する精算対象月一覧
    const availableMonths = useMemo(() => {
        const set = new Set<string>([currentMonth])
        expenses.forEach((e) => set.add(e.target_month))
        return Array.from(set).sort((a, b) => b.localeCompare(a))
    }, [expenses, currentMonth])

    // KPI集計
    const summary = useMemo(() => {
        const pendingList = expenses.filter((e) => e.status === 'pending')
        const targetMonthForApproved = monthFilter === 'all' ? currentMonth : monthFilter
        const approvedSum = expenses
            .filter((e) => e.status === 'approved' && e.target_month === targetMonthForApproved)
            .reduce((sum, e) => sum + e.amount, 0)
        const rejectedCount = expenses.filter((e) => e.status === 'rejected').length

        return {
            pendingCount: pendingList.length,
            pendingAmount: pendingList.reduce((sum, e) => sum + e.amount, 0),
            approvedMonthLabel: targetMonthForApproved,
            approvedSum,
            rejectedCount,
        }
    }, [expenses, monthFilter, currentMonth])

    // フィルタ済み一覧
    const filteredExpenses = useMemo(() => {
        const q = searchQuery.trim().toLowerCase()
        return expenses.filter((item) => {
            if (statusFilter !== 'all' && item.status !== statusFilter) return false
            if (monthFilter !== 'all' && item.target_month !== monthFilter) return false
            if (q) {
                const hay = `${item.coach_name} ${item.vendor_name} ${item.description}`.toLowerCase()
                if (!hay.includes(q)) return false
            }
            return true
        })
    }, [expenses, statusFilter, monthFilter, searchQuery])

    const handleApprove = async (exp: AdminExpenseRow) => {
        const targetMonth = monthOverrides[exp.id] || exp.target_month
        setProcessingId(exp.id)
        try {
            const res = await reviewCoachExpense({
                id: exp.id,
                action: 'approve',
                target_month: targetMonth,
            })
            if (!res.success || !res.expense) {
                toast.error(res.error || '承認に失敗しました')
                return
            }
            setExpenses((prev) =>
                prev.map((row) =>
                    row.id === exp.id
                        ? {
                              ...row,
                              ...(res.expense as CoachExpenseRecord),
                          }
                        : row
                )
            )
            toast.success(`${exp.coach_name}コーチの経費（¥${exp.amount.toLocaleString()}）を ${targetMonth} 分として承認しました`)
        } finally {
            setProcessingId(null)
        }
    }

    const openRejectModal = (exp: AdminExpenseRow) => {
        setRejectTarget(exp)
        setRejectReason('')
    }

    const handleRejectSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!rejectTarget) return
        setRejectSubmitting(true)
        try {
            const res = await reviewCoachExpense({
                id: rejectTarget.id,
                action: 'reject',
                rejection_reason: rejectReason,
            })
            if (!res.success || !res.expense) {
                toast.error(res.error || '差戻しに失敗しました')
                return
            }
            setExpenses((prev) =>
                prev.map((row) =>
                    row.id === rejectTarget.id ? { ...row, ...(res.expense as CoachExpenseRecord) } : row
                )
            )
            toast.success('申請を差戻しました')
            setRejectTarget(null)
        } finally {
            setRejectSubmitting(false)
        }
    }

    const handleDelete = async (exp: AdminExpenseRow) => {
        if (!confirm(`${exp.coach_name}コーチの申請（¥${exp.amount.toLocaleString()}）を削除しますか？`)) {
            return
        }
        setProcessingId(exp.id)
        try {
            const res = await deleteCoachExpense(exp.id)
            if (!res.success) {
                toast.error(res.error || '削除に失敗しました')
                return
            }
            setExpenses((prev) => prev.filter((row) => row.id !== exp.id))
            toast.success('経費レコードを削除しました')
        } finally {
            setProcessingId(null)
        }
    }

    const handleViewReceipt = async (expenseId: string) => {
        setViewerOpen(true)
        setViewerLoading(true)
        setViewerData(null)
        try {
            const res = await getReceiptSignedUrl(expenseId)
            if (!res.success || !res.url) {
                toast.error(res.error || '領収書の読み込みに失敗しました')
                setViewerOpen(false)
                return
            }
            setViewerData({
                url: res.url,
                fileName: res.fileName || 'receipt',
                mimeType: res.mimeType || 'image/jpeg',
            })
        } catch {
            toast.error('領収書の取得に失敗しました')
            setViewerOpen(false)
        } finally {
            setViewerLoading(false)
        }
    }

    const handleProxyFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0] || null
        setProxyFile(file)
        if (proxyPreviewUrl) URL.revokeObjectURL(proxyPreviewUrl)
        if (file && file.type.startsWith('image/')) {
            setProxyPreviewUrl(URL.createObjectURL(file))
        } else {
            setProxyPreviewUrl(null)
        }
    }

    const openProxyModal = () => {
        setProxyCoachId(coaches[0]?.id || '')
        setProxyCategory('emergency_taxi')
        setProxyDate(todayStr)
        setProxyTargetMonth(currentMonth)
        setProxyAmount('')
        setProxyVendor('')
        setProxyDescription('')
        setProxyInvoiceNumber('')
        setProxyStatus('approved')
        setProxyFile(null)
        setProxyPreviewUrl(null)
        setProxyOpen(true)
    }

    const handleProxySubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setProxySubmitting(true)
        try {
            const fd = new FormData()
            fd.append('coach_id', proxyCoachId)
            fd.append('category', proxyCategory)
            fd.append('expense_date', proxyDate)
            fd.append('target_month', proxyTargetMonth)
            fd.append('amount', proxyAmount)
            fd.append('vendor_name', proxyVendor)
            fd.append('description', proxyDescription)
            fd.append('invoice_number', proxyInvoiceNumber)
            fd.append('status', proxyStatus)
            if (proxyFile) {
                fd.append('receipt', proxyFile)
            }

            const res = await createAdminExpenseOnBehalf(fd)
            if (!res.success || !res.expense) {
                toast.error(res.error || '代理登録に失敗しました')
                return
            }

            const coach = coaches.find((c) => c.id === proxyCoachId)
            const newRow: AdminExpenseRow = {
                ...(res.expense as CoachExpenseRecord),
                coach_name: coach?.full_name || 'コーチ',
                coach_avatar_url: null,
                coach_number: coach?.coach_number || null,
            }
            setExpenses((prev) => [newRow, ...prev])
            toast.success('立替経費を代理登録しました')
            setProxyOpen(false)
        } finally {
            setProxySubmitting(false)
        }
    }

    const handleExportCsv = () => {
        const headers = [
            '利用日',
            '精算対象月',
            'コーチ名',
            'コーチID',
            '勘定科目',
            'カテゴリ',
            '金額(税込・源泉対象外)',
            '支払先・区間',
            '理由・詳細',
            '適格請求書番号',
            'ステータス',
            '承認日時',
        ]
        const rows = filteredExpenses.map((e) => {
            const meta = getExpenseCategoryMeta(e.category)
            const st = EXPENSE_STATUS_META[e.status].label
            return [
                e.expense_date,
                e.target_month,
                e.coach_name,
                e.coach_number || e.coach_id.slice(0, 8),
                meta.accountTitle,
                meta.label,
                e.amount,
                e.vendor_name,
                e.description,
                e.invoice_number || '',
                st,
                e.reviewed_at ? e.reviewed_at.slice(0, 19).replace('T', ' ') : '',
            ].map(escapeCsvCell)
        })

        const csv = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n')
        const blob = new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), csv], {
            type: 'text/csv;charset=utf-8;',
        })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `coach_expenses_${monthFilter === 'all' ? 'all' : monthFilter}.csv`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        URL.revokeObjectURL(url)
    }

    return (
        <div className="space-y-6 pb-10 p-4 md:p-8 animate-fade-in-up min-w-0">
            {/* ヘッダー */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                    <Button variant="outline" size="icon" asChild className="shrink-0">
                        <Link href="/admin">
                            <ArrowLeft className="h-4 w-4" />
                        </Link>
                    </Button>
                    <div className="min-w-0">
                        <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                            <Receipt className="h-6 w-6 text-emerald-600 shrink-0" />
                            <span>立替経費精算管理</span>
                        </h1>
                        <p className="text-xs md:text-sm text-slate-500 mt-0.5">
                            領収書確認・承認／差戻し・管理者代理登録（承認分は源泉対象外として月次支払に自動合算）
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2">
                    <Button variant="outline" asChild className="gap-2 whitespace-nowrap">
                        <Link href="/admin/finance/payouts">
                            <CreditCard className="h-4 w-4 shrink-0 text-cyan-600" />
                            <span>報酬支払管理へ</span>
                        </Link>
                    </Button>
                    <Button variant="outline" onClick={handleExportCsv} className="gap-2 whitespace-nowrap">
                        <Download className="h-4 w-4 shrink-0" />
                        <span>経理用CSV出力</span>
                    </Button>
                    <Button
                        onClick={openProxyModal}
                        className="gap-2 whitespace-nowrap bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                        <Plus className="h-4 w-4 shrink-0" />
                        <span>管理者代理登録</span>
                    </Button>
                </div>
            </div>

            {/* コンプラ注記 */}
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-emerald-900">
                <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                <p>
                    承認済の立替経費は、指定した「精算対象月」の報酬支払管理（<Link href="/admin/finance/payouts" className="underline font-semibold">/admin/finance/payouts</Link>）および支払通知書に<strong>源泉徴収対象外（100%満額返金）</strong>として自動合算されます。
                </p>
            </div>

            {/* KPI カード */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card className="bg-white border-slate-200 shadow-xs">
                    <CardContent className="p-5">
                        <p className="text-xs font-medium text-slate-500">承認待ち</p>
                        <p className="text-2xl font-bold text-amber-600 mt-1 tabular-nums">
                            {summary.pendingCount}件
                            <span className="text-sm font-medium text-slate-500 ml-2">
                                (¥{summary.pendingAmount.toLocaleString()})
                            </span>
                        </p>
                    </CardContent>
                </Card>
                <Card className="bg-white border-slate-200 shadow-xs">
                    <CardContent className="p-5">
                        <p className="text-xs font-medium text-slate-500">
                            {summary.approvedMonthLabel} 承認済合計（振込合算額）
                        </p>
                        <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                            ¥{summary.approvedSum.toLocaleString()}
                        </p>
                    </CardContent>
                </Card>
                <Card className="bg-white border-slate-200 shadow-xs">
                    <CardContent className="p-5">
                        <p className="text-xs font-medium text-slate-500">差戻し中</p>
                        <p className="text-2xl font-bold text-rose-600 mt-1 tabular-nums">
                            {summary.rejectedCount}件
                        </p>
                    </CardContent>
                </Card>
            </div>

            {/* フィルタバー */}
            <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
                <div className="flex flex-col sm:flex-row gap-3 flex-1">
                    <div className="relative flex-1 max-w-sm">
                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                        <Input
                            placeholder="コーチ名・支払先・理由で検索..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="pl-9 bg-slate-50 border-slate-200"
                        />
                    </div>
                    <Select value={monthFilter} onValueChange={setMonthFilter}>
                        <SelectTrigger className="w-full sm:w-[160px]">
                            <SelectValue placeholder="精算対象月" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">すべての月</SelectItem>
                            {availableMonths.map((m) => (
                                <SelectItem key={m} value={m}>
                                    {m}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as 'all' | 'pending' | 'approved' | 'rejected')}>
                        <SelectTrigger className="w-full sm:w-[160px]">
                            <SelectValue placeholder="ステータス" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">すべて</SelectItem>
                            <SelectItem value="pending">承認待ち</SelectItem>
                            <SelectItem value="approved">承認済</SelectItem>
                            <SelectItem value="rejected">差戻し</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
                <span className="text-xs text-slate-500 whitespace-nowrap">
                    表示中: {filteredExpenses.length}件
                </span>
            </div>

            {/* 申請一覧 */}
            <Card className="bg-white border-slate-200 shadow-xs overflow-hidden">
                <CardHeader className="pb-3 border-b border-slate-100">
                    <CardTitle className="text-base font-bold text-slate-800">経費申請一覧</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                    {filteredExpenses.length === 0 ? (
                        <div className="p-12 text-center text-slate-400 text-sm">
                            該当する立替経費の申請はありません。
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {filteredExpenses.map((exp) => {
                                const catMeta = getExpenseCategoryMeta(exp.category)
                                const statusMeta = EXPENSE_STATUS_META[exp.status]
                                const selectedMonth = monthOverrides[exp.id] ?? exp.target_month
                                const isBusy = processingId === exp.id

                                return (
                                    <div key={exp.id} className="p-4 md:p-5 space-y-3 hover:bg-slate-50/40 transition-colors">
                                        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                                            {/* 左: コーチ & 経費内容 */}
                                            <div className="space-y-2 min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <div className="flex items-center gap-2">
                                                        <Avatar className="h-7 w-7">
                                                            <AvatarImage src={exp.coach_avatar_url || undefined} />
                                                            <AvatarFallback className="text-xs">
                                                                {exp.coach_name.slice(0, 1)}
                                                            </AvatarFallback>
                                                        </Avatar>
                                                        <span className="font-bold text-sm text-slate-900">
                                                            {exp.coach_name}
                                                        </span>
                                                    </div>
                                                    <Badge variant="outline" className={`text-[11px] ${statusMeta.badgeClass}`}>
                                                        {exp.status === 'pending' && <Clock className="w-3 h-3 mr-1" />}
                                                        {exp.status === 'approved' && <CheckCircle2 className="w-3 h-3 mr-1" />}
                                                        {exp.status === 'rejected' && <XCircle className="w-3 h-3 mr-1" />}
                                                        {statusMeta.label}
                                                    </Badge>
                                                    <Badge variant="outline" className="text-[11px] bg-slate-50 text-slate-700">
                                                        {catMeta.label}（{catMeta.accountTitle}）
                                                    </Badge>
                                                    <span className="text-xs text-slate-500">
                                                        利用日: {exp.expense_date}
                                                    </span>
                                                </div>

                                                <div className="space-y-1">
                                                    <p className="font-semibold text-slate-900 text-sm md:text-base">
                                                        {exp.vendor_name}
                                                    </p>
                                                    {exp.description && (
                                                        <p className="text-xs md:text-sm text-slate-600">
                                                            {exp.description}
                                                        </p>
                                                    )}
                                                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">
                                                        <span>精算対象月: <strong className="text-cyan-700">{exp.target_month}</strong></span>
                                                        {exp.invoice_number && (
                                                            <span className="font-mono">登録番号: {exp.invoice_number}</span>
                                                        )}
                                                        {!exp.receipt_path && (
                                                            <span className="text-amber-600 font-medium">※領収書未添付</span>
                                                        )}
                                                    </div>
                                                    {exp.status === 'rejected' && exp.rejection_reason && (
                                                        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5 mt-1">
                                                            差戻し理由: {exp.rejection_reason}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>

                                            {/* 右: 金額 & アクション */}
                                            <div className="flex flex-col sm:flex-row lg:flex-col lg:items-end justify-between gap-3 shrink-0">
                                                <div className="lg:text-right">
                                                    <p className="text-xl font-bold text-slate-900 tabular-nums">
                                                        ¥{exp.amount.toLocaleString()}
                                                    </p>
                                                    <p className="text-[11px] text-emerald-600 font-medium">
                                                        源泉徴収対象外
                                                    </p>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-2">
                                                    {exp.receipt_path && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            onClick={() => handleViewReceipt(exp.id)}
                                                            className="gap-1.5 text-xs whitespace-nowrap"
                                                        >
                                                            <FileImage className="h-3.5 w-3.5 text-cyan-600" />
                                                            <span>領収書確認</span>
                                                        </Button>
                                                    )}

                                                    {exp.status !== 'approved' && (
                                                        <div className="flex items-center gap-1.5">
                                                            <Input
                                                                type="month"
                                                                value={selectedMonth}
                                                                onChange={(e) =>
                                                                    setMonthOverrides((prev) => ({
                                                                        ...prev,
                                                                        [exp.id]: e.target.value,
                                                                    }))
                                                                }
                                                                aria-label="精算対象月"
                                                                className="h-8 w-[140px] text-xs"
                                                            />
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                disabled={isBusy}
                                                                onClick={() => handleApprove(exp)}
                                                                className="gap-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
                                                            >
                                                                {isBusy ? (
                                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                                ) : (
                                                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                                                )}
                                                                <span>承認</span>
                                                            </Button>
                                                        </div>
                                                    )}

                                                    {exp.status === 'pending' && (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            disabled={isBusy}
                                                            onClick={() => openRejectModal(exp)}
                                                            className="gap-1 text-xs text-rose-600 border-rose-200 hover:bg-rose-50 whitespace-nowrap"
                                                        >
                                                            <XCircle className="h-3.5 w-3.5" />
                                                            <span>差戻し</span>
                                                        </Button>
                                                    )}

                                                    <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        disabled={isBusy}
                                                        onClick={() => handleDelete(exp)}
                                                        title="削除"
                                                        className="h-8 w-8 text-slate-400 hover:text-rose-600"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </Button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* 管理者代理登録モーダル */}
            <Dialog open={proxyOpen} onOpenChange={setProxyOpen}>
                <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>立替経費の管理者代理登録</DialogTitle>
                        <DialogDescription>
                            LINE等で緊急連絡を受けたタクシー代や立替費を代理で登録します。
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleProxySubmit} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label>対象コーチ <span className="text-rose-500">*</span></Label>
                            <Select value={proxyCoachId} onValueChange={setProxyCoachId}>
                                <SelectTrigger>
                                    <SelectValue placeholder="コーチを選択" />
                                </SelectTrigger>
                                <SelectContent>
                                    {coaches.map((c) => (
                                        <SelectItem key={c.id} value={c.id}>
                                            {c.full_name} {c.coach_number ? `(${c.coach_number})` : ''}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-1.5">
                            <Label>経費カテゴリ <span className="text-rose-500">*</span></Label>
                            <Select
                                value={proxyCategory}
                                onValueChange={(v) => setProxyCategory(v as ExpenseCategory)}
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {EXPENSE_CATEGORIES.map((c) => (
                                        <SelectItem key={c.value} value={c.value}>
                                            {c.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="proxy_date">利用日 <span className="text-rose-500">*</span></Label>
                                <Input
                                    id="proxy_date"
                                    type="date"
                                    required
                                    value={proxyDate}
                                    onChange={(e) => {
                                        setProxyDate(e.target.value)
                                        if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
                                            setProxyTargetMonth(e.target.value.slice(0, 7))
                                        }
                                    }}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="proxy_month">精算対象月 <span className="text-rose-500">*</span></Label>
                                <Input
                                    id="proxy_month"
                                    type="month"
                                    required
                                    value={proxyTargetMonth}
                                    onChange={(e) => setProxyTargetMonth(e.target.value)}
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="proxy_amount">金額（税込実費・円） <span className="text-rose-500">*</span></Label>
                            <Input
                                id="proxy_amount"
                                type="number"
                                min={1}
                                max={1000000}
                                required
                                placeholder="例：3500"
                                value={proxyAmount}
                                onChange={(e) => setProxyAmount(e.target.value)}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="proxy_vendor">支払先・区間 <span className="text-rose-500">*</span></Label>
                            <Input
                                id="proxy_vendor"
                                type="text"
                                required
                                placeholder={proxyCatMeta.vendorPlaceholder}
                                value={proxyVendor}
                                onChange={(e) => setProxyVendor(e.target.value)}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="proxy_desc">
                                利用理由・詳細 {proxyCatMeta.reasonRequired && <span className="text-rose-500">*</span>}
                            </Label>
                            <Textarea
                                id="proxy_desc"
                                rows={3}
                                required={proxyCatMeta.reasonRequired}
                                placeholder={proxyCatMeta.descriptionPlaceholder}
                                value={proxyDescription}
                                onChange={(e) => setProxyDescription(e.target.value)}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label>登録時ステータス</Label>
                            <Select
                                value={proxyStatus}
                                onValueChange={(v) => setProxyStatus(v as 'approved' | 'pending')}
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="approved">承認済として即時反映</SelectItem>
                                    <SelectItem value="pending">承認待ちとして登録</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="proxy_receipt">領収書画像・PDF（推奨）</Label>
                            <label
                                htmlFor="proxy_receipt"
                                className="flex flex-col items-center justify-center border-2 border-dashed border-slate-200 rounded-xl p-3 cursor-pointer hover:border-emerald-400 text-center"
                            >
                                <Upload className="h-4 w-4 text-slate-400 mb-1" />
                                <span className="text-xs text-slate-600">
                                    {proxyFile ? proxyFile.name : '領収書ファイルを選択（任意）'}
                                </span>
                                <input
                                    id="proxy_receipt"
                                    type="file"
                                    accept="image/*,application/pdf"
                                    className="hidden"
                                    onChange={handleProxyFileChange}
                                />
                            </label>
                            {proxyPreviewUrl && (
                                <img
                                    src={proxyPreviewUrl}
                                    alt="プレビュー"
                                    className="max-h-40 mx-auto rounded border border-slate-200 object-contain"
                                />
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="proxy_invoice">適格請求書登録番号（任意）</Label>
                            <Input
                                id="proxy_invoice"
                                type="text"
                                placeholder="例：T1234567890123"
                                value={proxyInvoiceNumber}
                                onChange={(e) => setProxyInvoiceNumber(e.target.value)}
                            />
                        </div>

                        <DialogFooter className="gap-2 pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setProxyOpen(false)}
                                disabled={proxySubmitting}
                            >
                                キャンセル
                            </Button>
                            <Button
                                type="submit"
                                disabled={proxySubmitting}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
                            >
                                {proxySubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                                <span>登録する</span>
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* 差戻し理由モーダル */}
            <Dialog open={!!rejectTarget} onOpenChange={(open) => !open && setRejectTarget(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>経費申請の差戻し</DialogTitle>
                        <DialogDescription>
                            {rejectTarget?.coach_name}コーチへ伝える差戻し理由を入力してください。
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleRejectSubmit} className="space-y-4">
                        <Textarea
                            rows={3}
                            required
                            placeholder="例：領収書の日付と金額が見切れているため、全体が写る写真で再提出をお願いします。"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                        />
                        <DialogFooter className="gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setRejectTarget(null)}
                                disabled={rejectSubmitting}
                            >
                                キャンセル
                            </Button>
                            <Button
                                type="submit"
                                variant="destructive"
                                disabled={rejectSubmitting}
                                className="gap-2"
                            >
                                {rejectSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                                <span>差戻しを確定</span>
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* 領収書ビューアモーダル */}
            <Dialog open={viewerOpen} onOpenChange={setViewerOpen}>
                <DialogContent className="max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>領収書プレビュー</DialogTitle>
                        <DialogDescription>{viewerData?.fileName || '読み込み中...'}</DialogDescription>
                    </DialogHeader>
                    <div className="min-h-[240px] flex items-center justify-center bg-slate-50 rounded-xl border border-slate-200 p-4">
                        {viewerLoading ? (
                            <div className="flex flex-col items-center gap-2 text-slate-500 text-sm">
                                <Loader2 className="h-6 w-6 animate-spin" />
                                <span>領収書を読み込み中...</span>
                            </div>
                        ) : viewerData ? (
                            viewerData.mimeType === 'application/pdf' ? (
                                <div className="text-center space-y-3">
                                    <p className="text-sm text-slate-600">PDF形式の領収書です。</p>
                                    <Button asChild variant="outline" className="gap-2">
                                        <a href={viewerData.url} target="_blank" rel="noopener noreferrer">
                                            <ExternalLink className="h-4 w-4" />
                                            新しいタブでPDFを開く
                                        </a>
                                    </Button>
                                </div>
                            ) : (
                                <img
                                    src={viewerData.url}
                                    alt="領収書"
                                    className="max-h-[65vh] w-auto object-contain rounded"
                                />
                            )
                        ) : null}
                    </div>
                    <DialogFooter>
                        {viewerData && (
                            <Button asChild variant="outline" className="gap-2">
                                <a href={viewerData.url} target="_blank" rel="noopener noreferrer">
                                    <ExternalLink className="h-4 w-4" />
                                    別タブで拡大表示
                                </a>
                            </Button>
                        )}
                        <Button onClick={() => setViewerOpen(false)}>閉じる</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
